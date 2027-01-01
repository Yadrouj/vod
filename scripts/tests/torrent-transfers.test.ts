import test from "node:test";
import assert from "node:assert/strict";
import { createHash, createHmac } from "node:crypto";
import { mkdtemp, readFile, readdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { downloadPayload, parsePayload } from "../../lib/torrent-payload";
import { telegramRecipient, sendTorrentFile } from "../../lib/torrent-telegram";
import { TorrentTransfers } from "../../lib/torrent-transfers";
import { POST } from "../../app/api/torrents/telegram/route";

const url = "https://archive.org/download/";
const tracker = "http://bt1.archive.org:6969/announce";
const content = Buffer.from("dataHELLOend");
const hash = (b: Buffer) => createHash("sha1").update(b).digest();
function fixture(names = ["before.txt","wanted.txt","after.txt"], seed = url, announce = tracker) {
  const item = (name:string, i:number) => "d6:lengthi" + [4,5,3][i] + "e4:pathl" + name.length + ":" + name + "ee";
  return Buffer.concat([Buffer.from("d8:announce" + announce.length + ":" + announce + "4:infod5:filesl" + names.map(item).join("") +
    "e4:name3:box12:piece lengthi16384e6:pieces20:"), hash(content), Buffer.from("e8:url-list" + seed.length + ":" + seed + "e")]);
}

test("login signature, mini app recipient, expiry, tamper, replayed fields and invalid date", () => {
  const token = "test", now = 100000;
  const widget = { id: 432, auth_date: now, hash: createHmac("sha256", createHash("sha256").update(token).digest())
    .update("auth_date=100000\nid=432").digest("hex") };
  assert.equal(telegramRecipient(widget, token, now), 432);
  assert.equal(telegramRecipient({...widget,id:1}, token, now), undefined);
  assert.equal(telegramRecipient(widget, token, now + 901), undefined);
  assert.equal(telegramRecipient(widget, token, now - 60), undefined);
  const user = JSON.stringify({ id: 234, first_name: "Test" });
  const mac = createHmac("sha256",createHmac("sha256","WebAppData").update(token).digest())
    .update("auth_date=100000\nuser=" + user).digest("hex");
  const mini = new URLSearchParams({ user, auth_date:"100000", hash:mac }).toString();
  assert.equal(telegramRecipient(mini,token,now),234);
  assert.equal(telegramRecipient(mini + "&user=" + user,token,now),undefined);
  assert.equal(telegramRecipient(mini,"",now),undefined);
});

test("reject malformed paths, protected audio and unsupported endpoints before download", () => {
  for (const name of ["..","p/file","b.mp3","c.flac","x%2ftest","a\\b","x\u0000y"]) {
    assert.throws(() => parsePayload(fixture([name,"video.mp4","b.txt"])));
  }
  assert.throws(() => parsePayload(fixture(undefined,"https://127.0.0.1/","http://localhost/")));
  const plan = parsePayload(fixture(undefined,"https://archive.org@evil.test/"));
  assert.deepEqual(plan.seeds,[]);
  assert.equal(plan.total,12);
});

test("BEP 19 reads adjacent files, verifies whole pieces and stores only selected bytes", async t => {
  const dir = await mkdtemp(join(tmpdir(),"transfer-test-"));
  t.after(() => rm(dir,{recursive:true,force:true}));
  const parts = ["data","HELLO","end"];
  t.mock.method(globalThis,"fetch",async (address: URL) => {
    assert.equal(address.hostname,"archive.org");
    return new Response(parts.shift());
  });
  const dest = join(dir,"out");
  await downloadPayload(parsePayload(fixture()),1,dest,AbortSignal.timeout(1000),()=>{});
  assert.equal((await readFile(dest)).toString(),"HELLO");
  assert.deepEqual(parts,[]);
});

test("bad web seed falls back to verified peer range and never publishes corrupt data",async t=>{
  const dir = await mkdtemp(join(tmpdir(),"transfer-test-"));
  t.after(() => rm(dir,{recursive:true,force:true}));
  t.mock.method(globalThis,"fetch",async () => Response.redirect("https://127.0.0.1/file"));
  const plan = parsePayload(fixture());
  const dest = join(dir,"file");
  await downloadPayload(plan,1,dest,AbortSignal.timeout(1000),()=>{},async function*(input) {
    assert.equal(input.firstPiece,0);
    yield content;
  });
  assert.equal((await readFile(dest)).toString(),"HELLO");
  await assert.rejects(downloadPayload(plan,1,dest+"2",AbortSignal.timeout(1000),()=>{},async function*(){
    yield Buffer.alloc(12);
  }),/no_peers/);
  assert.equal((await readFile(dest+"2")).length,0);
});

test("multipart private delivery joins losslessly and never retries ambiguous responses", async t => {
  const dir = await mkdtemp(join(tmpdir(),"transfer-test-"));
  const prev = process.env.BOT_API_TOKEN;
  process.env.BOT_API_TOKEN = "test-only";
  t.after(async () => {
    if (prev === undefined) delete process.env.BOT_API_TOKEN; else process.env.BOT_API_TOKEN = prev;
    await rm(dir,{recursive:true,force:true});
  });
  const dest = join(dir,"file");
  await writeFile(dest,content);
  const parts: Buffer[] = [];
  let sent = 0;
  await sendTorrentFile(45,dest,"a/film.txt",AbortSignal.timeout(5000),n=>{sent=n;},8,async (_,options)=>{
    const form = options!.body as FormData;
    assert.equal(form.get("chat_id"),"45");
    const file = form.get("document") as File;
    assert.equal(file.name,"film.txt.00"+(parts.length+1));
    parts.push(Buffer.from(await file.arrayBuffer()));
    return Response.json({ok:true,result:{message_id:7,chat:{id:45},document:{file_id:"abc"}}});
  });
  assert.equal(sent,2);
  assert.deepEqual(Buffer.concat(parts),content);
  let count=0;
  await assert.rejects(sendTorrentFile(45,dest,"film.txt",AbortSignal.timeout(1000),()=>{},128,async ()=>{
    count++; throw Error("connection lost");
  }),/unknown/);
  assert.equal(count,1);
});

test("single-flight queue cleans on success, failed upload, cancellation and rejects duplicate starts", async t=>{
  const dir = await mkdtemp(join(tmpdir(),"transfer-test-"));
  t.after(() => rm(dir,{recursive:true,force:true}));
  let calls = 0;
  const queue = new TorrentTransfers({
    makeTransferDirectory: () => mkdtemp(join(dir,"work-")),
    removeTransferDirectory: async d => rm(d,{recursive:true,force:true}),
    downloadPayload: async (_plan,_index,path,signal,progress)=>{
      await writeFile(path,"HELLO"); progress(5);
      if (calls === 2) await new Promise<void>((_,reject)=>{
        signal.throwIfAborted(); signal.addEventListener("abort",()=>reject(Error("abort")));
      });
    },
    sendTorrentFile: async (_id,_path,_name,_signal,confirm)=>{
      if (++calls === 2) throw Error("upload_failed");
      confirm(1);
    },
  });
  const start = (id:number) => queue.enqueue(id,queue.inspect(fixture()).ticket,1).job;
  const ticket = queue.inspect(fixture()).ticket;
  const a = queue.enqueue(1,ticket,1).job;
  assert.throws(()=>queue.enqueue(1,ticket,1),/expired/);
  assert.throws(()=>start(1),/busy/);
  const b = start(2), c = start(3), d = start(4);
  assert.equal(queue.status(d,true).state,"cancelled");
  for(let n=0;n<100 && queue.status(c).state!=="downloading";n++) await new Promise(r=>setTimeout(r,10));
  assert.equal(queue.status(a).state,"sent");
  assert.equal(queue.status(b).error,"upload_failed");
  queue.status(c,true);
  for(let n=0;n<100 && queue.status(c).state!=="cancelled";n++) await new Promise(r=>setTimeout(r,10));
  assert.equal(queue.status(c).state,"cancelled");
  assert.deepEqual(await readdir(dir),[]);
});

test("Telegram handoff is single use, restricted to one file and recipient and never auto-starts", async t=>{
  const queue = new TorrentTransfers();
  const { ticket } = queue.inspect(fixture());
  assert.throws(() => queue.pair(ticket, -1), /invalid/);
  const previous = queue.pair(ticket, 0);
  const { code, expiresAt } = queue.pair(ticket, 1);
  assert.match(code, /^[A-HJ-NP-Z2-9]{5}-[A-HJ-NP-Z2-9]{5}$/);
  assert.throws(() => queue.redeem(23, previous.code), /expired/);
  assert.throws(() => queue.redeem(23, "x"), /invalid/);
  const redeemed = queue.redeem(23, code.toLowerCase().replace("-", " "));
  assert.deepEqual(redeemed.files, [{ name: "box/wanted.txt", index: 1, size: 5 }]);
  assert.notEqual(ticket, redeemed.ticket);
  assert.throws(() => queue.redeem(23, code), /expired/);
  assert.throws(() => queue.enqueue(23, ticket, 1), /expired/);
  assert.throws(() => queue.enqueue(23, redeemed.ticket, 0), /invalid/);
  assert.throws(() => queue.enqueue(24, redeemed.ticket, 1), /invalid/);
  assert.throws(() => queue.pair(redeemed.ticket, 1), /invalid/);
  const other = queue.pair(queue.inspect(fixture()).ticket, 0);
  t.mock.method(Date, "now", () => expiresAt + 5000);
  assert.throws(() => queue.redeem(23, other.code), /expired/);
});

test("private Mini App pairing validates Telegram before returning the selected file", async t => {
  const old = process.env.BOT_API_TOKEN;
  const token = "test-only";
  process.env.BOT_API_TOKEN = token;
  t.after(() => { if (old === undefined) delete process.env.BOT_API_TOKEN; else process.env.BOT_API_TOKEN = old; });
  t.mock.method(globalThis, "fetch", async () => { throw Error("unexpected network"); });
  const post = (body: object) => POST(new Request("https://sarvnema.ir/api/torrents/telegram", {
    method: "POST", headers: { "Content-Type": Buffer.isBuffer(body) ? "application/x-bittorrent" : "application/json" },
    body: Buffer.isBuffer(body) ? new Uint8Array(body) : JSON.stringify(body),
  }));
  const preview = await (await post(fixture())).json();
  const response = await post({ action: "pair", ticket: preview.ticket, index: 1 });
  assert.equal(response.status, 200);
  assert.match(response.headers.get("cache-control") || "", /no-store/);
  const { code } = await response.json();
  const user = JSON.stringify({ id: 8723 });
  const auth_date = String(Math.floor(Date.now() / 1000));
  const hash = createHmac("sha256", createHmac("sha256", "WebAppData").update(token).digest())
    .update("auth_date=" + auth_date + "\nuser=" + user).digest("hex");
  const auth = new URLSearchParams({ user, auth_date, hash }).toString();
  const action = "redeem";
  assert.equal((await post({ action, code, auth: auth + "&id=1" })).status, 401);
  assert.equal((await post({ action, code, auth: {id: 8723} })).status, 401);
  const selected = await (await post({ action, code, auth })).json();
  assert.deepEqual(selected.files, [preview.files[1]]);
  assert.equal((await post({ action, code, auth })).status, 410);
  assert.equal((await post({action:"start",ticket:selected.ticket,auth,index:1})).status,400);
});

test("API preview never starts a transfer or trusts a browser recipient", async t=>{
  t.mock.method(globalThis,"fetch",async()=>{ throw Error("unexpected network"); });
  const post = (body:object) => POST(new Request("https://sarvnema.ir/api/torrents/telegram",{
    method:"POST",headers:{"Content-Type": Buffer.isBuffer(body)?"application/x-bittorrent":"application/json"},
    body:Buffer.isBuffer(body)?new Uint8Array(body):JSON.stringify(body),
  }));
  const preview=await (await post(fixture())).json();
  assert.equal(preview.files[1].size,5);
  assert.equal((await post({action:"start",ticket:preview.ticket,chatId:432,index:1,authorized:true})).status,401);
  assert.equal((await post({action:"inspect",url:"https://evil.test/p.torrent"})).status,400);
  const magnet = "magnet:?xt=urn:btih:" + "a".repeat(40);
  assert.equal((await post({action:"inspect",magnet})).status,400);
  assert.equal((await post({action:"inspect",magnet:magnet+"&tr=https://example.org/private",publicLookup:true})).status,400);
  assert.equal((await post({action:"cancel",job:"unknown"})).status,410);
});
