import { randomBytes } from "node:crypto";
import { join } from "node:path";
import { TtlLruCache, checkRateLimit } from "./runtime-cache";
import { downloadPayload, maxPayload, parsePayload, type TorrentPayload } from "./torrent-payload";
import { partBytes, sendTorrentFile } from "./torrent-telegram";
import { makeTransferDirectory, removeTransferDirectory } from "./torrent-temporary";

type Status = {
  job: string; state: "queued" | "downloading" | "uploading" | "sent" | "cancelled" | "failed";
  received: number; total: number; sent: number; parts: number; error?: string;
};
type Task = {
  status: Status; chat: number; index: number; payload: TorrentPayload; controller: AbortController;
};
type Ticket = {
  payload: TorrentPayload;
  code?: string;
  recipient?: { chat: number; index: number };
};
const pairLifetime = 5 * 60_000;
const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
const createCode = () => Array.from(randomBytes(10), b => alphabet[b & 31]).join("");
const createId = () => randomBytes(24).toString("base64url");
const dependencies = { makeTransferDirectory, downloadPayload, sendTorrentFile, removeTransferDirectory };

// One process per app. Only the active task has a file on disk. Neither a
// recipient nor a list of transfers is returned by the browser API.
export class TorrentTransfers {
  private readonly tickets = new TtlLruCache<string, Ticket>(16, 10 * 60000);
  private readonly codes = new TtlLruCache<string, { ticket: string; index: number }>(16, pairLifetime);
  private readonly history = new TtlLruCache<string, Status>(100, 30 * 60000);
  private readonly pending: Task[] = [];
  private active?: Task;
  constructor(private readonly io = dependencies) {}

  inspect(bytes: Buffer) {
    const payload = parsePayload(bytes);
    const files = payload.files.filter(f => f.size > 0).map(({ index, size, name }) => ({ index, name, size }));
    const ticket = createId();
    this.tickets.set(ticket, { payload });
    return { ticket, files };
  }

  private selection(ticket: string, index: number, chat?: number) {
    const record = this.tickets.get(ticket);
    if (!record) throw Error("expired");
    if (record.recipient && (record.recipient.chat !== chat || record.recipient.index !== index)) throw Error("invalid");
    const file = record.payload.files[index];
    if (!Number.isInteger(index) || !file?.size) throw Error("invalid");
    if (file.size > maxPayload) throw Error("too_large");
    return { record, file };
  }

  // No media, identity or Telegram credentials are stored in the handoff.
  // Reissuing the code invalidates the first one. Direct start still works
  // until redemption, where the browser ticket is replaced atomically.
  pair(ticket: string, index: number) {
    const { record } = this.selection(ticket, index);
    if (record.code) this.codes.delete(record.code);
    let code = createCode();
    while (this.codes.get(code)) code = createCode();
    record.code = code;
    this.tickets.set(ticket, record);
    this.codes.set(code, { ticket, index });
    return { code: code.slice(0, 5) + "-" + code.slice(5), expiresAt: Date.now() + pairLifetime };
  }

  redeem(chat: number, input: string) {
    const code = input.replace(/[ -]/g, "").replace(/[۰-۹٠-٩०-९]/g, digit =>
      String(digit.charCodeAt(0) - (digit >= "०" ? 0x966 : digit >= "۰" ? 0x6f0 : 0x660))).toUpperCase();
    if (!/^[A-HJ-NP-Z2-9]{10}$/.test(code)) throw Error("invalid");
    const pair = this.codes.get(code);
    if (!pair) throw Error("expired");
    const { record, file } = this.selection(pair.ticket, pair.index);
    if (record.code !== code) throw Error("expired");
    this.codes.delete(code);
    this.tickets.delete(pair.ticket);
    const ticket = createId();
    this.tickets.set(ticket, { payload: record.payload, recipient: { chat, index: pair.index } });
    return { ticket, files: [{ name: file.name, index: file.index, size: file.size }] };
  }

  enqueue(chat: number, ticket: string, index: number) {
    const { record, file } = this.selection(ticket, index, chat);
    const { payload } = record;
    if (this.active?.chat === chat || this.pending.some(t => t.chat === chat) || this.pending.length >= 3) throw Error("busy");
    if (!checkRateLimit("torrent-chat:" + chat, 4, 3600000).allowed ||
        !checkRateLimit("torrent-transfers", 15, 3600000).allowed) throw Error("limit");
    if (record.code) this.codes.delete(record.code);
    this.tickets.delete(ticket);
    const status: Status = {
      job: createId(), state: "queued", received: 0, total: file.size, parts: Math.ceil(file.size / partBytes), sent: 0,
    };
    this.pending.push({ chat, payload, index, status, controller: new AbortController() });
    this.advance();
    return { ...status };
  }

  status(job: string, cancel = false) {
    const task = this.active?.status.job === job ? this.active : this.pending.find(t => t.status.job === job);
    if (task && cancel && task.status.state !== "uploading") {
      task.controller.abort();
      if (task !== this.active) {
        this.pending.splice(this.pending.indexOf(task), 1);
        task.status.state = "cancelled";
        this.history.set(job, task.status);
      }
    }
    const status = task?.status ?? this.history.get(job);
    if (!status) throw Error("expired");
    return { ...status };
  }

  private advance() {
    if (this.active) return;
    const task = this.pending.shift();
    if (!task) return;
    this.active = task;
    void this.process(task).finally(() => {
      this.history.set(task.status.job, task.status);
      this.active = undefined;
      this.advance();
    });
  }

  private async process({ status, controller, chat, payload, index }: Task) {
    let directory: string | undefined;
    let state: Status["state"] = "failed";
    const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(45 * 60_000)]);
    try {
      directory = await this.io.makeTransferDirectory(status.total);
      const path = join(directory, "payload");
      signal.throwIfAborted();
      status.state = "downloading";
      await this.io.downloadPayload(payload, index, path, signal, n => { status.received = n; });
      signal.throwIfAborted();
      status.state = "uploading";
      await this.io.sendTorrentFile(chat, path, payload.files[index].name, signal, n => { status.sent = n; });
      if (status.sent !== status.parts) throw Error("unknown");
      state = "sent";
    } catch (error) {
      if (controller.signal.aborted) state = "cancelled";
      else if (status.state === "uploading") status.error = error instanceof Error && error.message === "upload_failed" ? "upload_failed" : "unknown";
      else status.error = error instanceof Error && error.message === "busy" ? "busy" : "no_peers";
    } finally {
      if (directory) {
        try { await this.io.removeTransferDirectory(directory); }
        catch {
          state = "failed";
          status.error = "cleanup";
          console.warn("Temporary torrent file cleanup failed. Scheduled for another sweep.");
        }
      }
      status.state = state;
    }
  }
}
