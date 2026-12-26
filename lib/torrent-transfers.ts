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
const createId = () => randomBytes(24).toString("base64url");
const dependencies = { makeTransferDirectory, downloadPayload, sendTorrentFile, removeTransferDirectory };

// One process per app. Only the active task has a file on disk. Neither a
// recipient nor a list of transfers is returned by the browser API.
export class TorrentTransfers {
  private readonly tickets = new TtlLruCache<string, TorrentPayload>(16, 10 * 60000);
  private readonly history = new TtlLruCache<string, Status>(100, 30 * 60000);
  private readonly pending: Task[] = [];
  private active?: Task;
  constructor(private readonly io = dependencies) {}

  inspect(bytes: Buffer) {
    const payload = parsePayload(bytes);
    const files = payload.files.filter(f => f.size > 0).map(({ index, size, name }) => ({ index, name, size }));
    const ticket = createId();
    this.tickets.set(ticket, payload);
    return { ticket, files };
  }

  enqueue(chat: number, ticket: string, index: number) {
    const payload = this.tickets.get(ticket);
    if (!payload) throw Error("expired");
    const file = payload.files[index];
    if (!Number.isInteger(index) || !file?.size) throw Error("invalid");
    if (file.size > maxPayload) throw Error("too_large");
    if (this.active?.chat === chat || this.pending.some(t => t.chat === chat) || this.pending.length >= 3) throw Error("busy");
    if (!checkRateLimit("torrent-chat:" + chat, 4, 3600000).allowed ||
        !checkRateLimit("torrent-transfers", 15, 3600000).allowed) throw Error("limit");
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
