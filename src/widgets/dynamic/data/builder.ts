import type { Conn, DnsRecord, Effect, EventClass, HandleInfo, HttpTx, ModuleInfo, PmEvent, ProcInfo, RegChange, RegType, SimStep, StepKind, TagTruth } from "./types";
import type { Rng } from "./rng";
import { MS, groupDigits, hex32, hex64 } from "./rng";
import { VM, mod } from "./system";

/** A running thread of a process, as events refer to it */
export interface P {
  name: string;
  pid: number;
  tid: number;
}

export type RawEvent = Omit<PmEvent, "id">;

export interface StepDef {
  id: string;
  kind: StepKind;
  pid: number;
  title: string;
  plain: string;
  api: string;
  why: string;
  notProof: string;
  seenIn: string[];
  finding?: string;
}

export function classOf(op: string): EventClass {
  if (op.startsWith("Reg")) return "Registry";
  if (op.startsWith("TCP") || op.startsWith("UDP")) return "Network";
  if (op.startsWith("Process") || op.startsWith("Thread") || op === "Load Image") return "Process";
  if (op === "Thread Profiling" || op === "Process Profiling") return "Profiling";
  return "File System";
}

/** UTF-16 byte length including the terminating zero, like RegSetValueExW's cbData */
export const regSzLength = (s: string) => (s.length + 1) * 2;

export function regDetail(type: RegType, data: string): string {
  switch (type) {
    case "REG_DWORD": return `Type: REG_DWORD, Length: 4, Data: ${Number(data)}`;
    case "REG_QWORD": return `Type: REG_QWORD, Length: 8, Data: ${Number(data)}`;
    case "REG_BINARY": {
      const bytes = data.split(" ").filter(Boolean);
      return `Type: REG_BINARY, Length: ${bytes.length}, Data: ${bytes.slice(0, 16).join(" ")}`;
    }
    default: return `Type: ${type}, Length: ${regSzLength(data)}, Data: ${data}`;
  }
}

export interface FileOpen {
  access?: string;
  disposition?: "Open" | "Create" | "OpenIf" | "OverwriteIf" | "Overwrite";
  options?: string;
  attributes?: string;
  share?: string;
  openResult?: "Opened" | "Created" | "Overwritten";
  result?: string;
}

export interface TcpOpts {
  sendLen?: number;
  recvLen?: number;
  durationMs?: number;
  http?: HttpTx;
  sni?: string;
  label: string;
  note?: string;
}

const SYSTEM_PATH = /^C:\\Windows\\/i;

export class Story {
  events: RawEvent[] = [];
  steps: SimStep[] = [];
  procs = new Map<number, ProcInfo>();
  conns: Omit<Conn, "id">[] = [];
  dns: DnsRecord[] = [];
  regChanges: { change: RegChange; tag: TagTruth }[] = [];
  createdFiles: { path: string; t: number; size: number }[] = [];
  now: number;
  /** when set, emitted events and flows are background noise */
  noise: string | null = null;
  /** when true, sample events are recorded but are not part of a finding (routine work inside a step) */
  routine = false;
  private cur: SimStep | null = null;
  private localPort = 49702;
  private udpPort = 55004;
  readonly dnsCache = new Map<string, string | null>();

  constructor(public rng: Rng, start: number) {
    this.now = start;
  }

  at(t: number) { this.now = t; this.cur = null; }
  wait(ms: number) { this.now += Math.round(ms * MS); }

  step(def: StepDef) {
    const s: SimStep = { ...def, t: this.now, effects: [], eventIds: [] };
    this.steps.push(s);
    this.cur = s;
  }

  endStep() { this.cur = null; }

  effect(e: Effect) { if (this.cur && !this.noise) this.cur.effects.push(e); }

  proc(pid: number): ProcInfo {
    const p = this.procs.get(pid);
    if (!p) throw new Error(`unknown pid ${pid}`);
    return p;
  }

  ev(p: P, op: string, path: string, result: string, detail: string, opts: { key?: boolean; stack?: string[]; gapUs?: number } = {}) {
    const inNoise = this.noise !== null;
    this.events.push({
      t: this.now,
      process: p.name,
      pid: p.pid,
      tid: p.tid,
      op,
      path,
      result,
      detail,
      cls: classOf(op),
      origin: inNoise ? "noise" : "sample",
      step: inNoise ? undefined : this.cur?.id,
      key: inNoise || this.routine ? false : opts.key ?? !!this.cur?.finding,
      note: inNoise ? this.noise ?? undefined : undefined,
      stack: opts.stack,
    });
    const gap = opts.gapUs ?? this.rng.int(18, 420);
    this.now += gap * 10;
  }

  // ---------- processes ----------

  addProc(info: ProcInfo) { this.procs.set(info.pid, info); }

  /** parent logs Process Create, child logs Process Start, Thread Create and its first image loads */
  spawn(parent: P, child: ProcInfo, childTid: number, stack?: string[]): P {
    this.addProc(child);
    child.start = this.now;
    this.ev(parent, "Process Create", child.image, "SUCCESS", `PID: ${child.pid}, Command line: ${child.cmdline}`, { stack });
    const c: P = { name: child.name, pid: child.pid, tid: childTid };
    this.wait(0.3);
    this.ev(c, "Process Start", "", "SUCCESS", `Parent PID: ${child.ppid}, Command line: ${child.cmdline}, Current directory: ${child.cwd}, Environment: =::=::\\; ALLUSERSPROFILE=C:\\ProgramData; APPDATA=${VM.appData}; ...`);
    this.ev(c, "Thread Create", "", "SUCCESS", `Thread ID: ${childTid}`);
    this.effect({ type: "procStart", pid: child.pid });
    return c;
  }

  loadImages(p: P, mods: ModuleInfo[], gapUs = 160) {
    const info = this.proc(p.pid);
    for (const m of mods) {
      this.ev(p, "Load Image", m.path, "SUCCESS", `Image Base: ${m.base > 0xffffffff ? hex64(m.base) : hex32(m.base)}, Image Size: ${hex32(m.size)}`, { gapUs: gapUs + this.rng.int(0, 120) });
      if (!info.modules.some((x) => x.path === m.path)) info.modules.push(m);
      this.effect({ type: "module", pid: p.pid, name: m.name, path: m.path });
    }
  }

  threadCreate(p: P, newTid: number) {
    this.ev(p, "Thread Create", "", "SUCCESS", `Thread ID: ${newTid}`);
  }

  exit(p: P, code: number, priv = 1_236_992) {
    const info = this.proc(p.pid);
    this.ev(p, "Thread Exit", "", "SUCCESS", `Thread ID: ${p.tid}, User Time: 0.0000000, Kernel Time: 0.0156250`);
    this.ev(p, "Process Exit", "", "SUCCESS", `Exit Status: ${code}, User Time: 0.0156250 seconds, Kernel Time: 0.0312500 seconds, Private Bytes: ${groupDigits(priv)}, Peak Private Bytes: ${groupDigits(priv + 241_664)}, Working Set: ${groupDigits(priv * 3.1)}, Peak Working Set: ${groupDigits(priv * 3.4)}`);
    info.end = this.now;
    info.exitCode = code;
    this.effect({ type: "procExit", pid: p.pid, code });
  }

  /** an open handle the process keeps (Procmon does not log mutexes or events, Process Explorer shows them) */
  handle(pid: number, type: HandleInfo["type"], name: string, access?: string) {
    const info = this.proc(pid);
    if (!info.handles.some((h) => h.type === type && h.name === name)) info.handles.push({ type, name, access });
    this.effect({ type: "handle", pid, handleType: type, name });
  }

  /** a private memory allocation (VirtualAlloc); no Procmon event exists for it */
  alloc(pid: number, baseAddr: number, size: number, protect: string, purpose: string) {
    this.effect({ type: "alloc", pid, base: baseAddr, size, protect, purpose });
  }

  protect(pid: number, baseAddr: number, protect: string) {
    this.effect({ type: "protect", pid, base: baseAddr, protect });
  }

  // ---------- registry ----------

  regOpen(p: P, key: string, result = "SUCCESS", access = "Read") {
    this.ev(p, "RegOpenKey", key, result, `Desired Access: ${access}`);
    if (result !== "SUCCESS") this.effect({ type: "reg", pid: p.pid, path: key, action: "not found" });
  }

  regClose(p: P, key: string) { this.ev(p, "RegCloseKey", key, "SUCCESS", ""); }

  regQuery(p: P, path: string, type: RegType | null, data = "", opts: { twoStep?: boolean; result?: string } = {}) {
    if (type === null) {
      this.ev(p, "RegQueryValue", path, opts.result ?? "NAME NOT FOUND", "Length: 16");
      this.effect({ type: "reg", pid: p.pid, path, action: "not found" });
      return;
    }
    if (opts.twoStep) this.ev(p, "RegQueryValue", path, "BUFFER OVERFLOW", "Length: 12");
    this.ev(p, "RegQueryValue", path, "SUCCESS", regDetail(type, data));
    this.effect({ type: "reg", pid: p.pid, path, action: "read", data: type === "REG_BINARY" ? undefined : data });
  }

  /** open key, query, close: the everyday read pattern */
  regRead(p: P, key: string, name: string, type: RegType | null, data = "", twoStep = false) {
    this.regOpen(p, key);
    this.regQuery(p, `${key}\\${name}`, type, data, { twoStep });
    this.regClose(p, key);
  }

  regCreate(p: P, key: string, created: boolean, tag?: TagTruth) {
    this.ev(p, "RegCreateKey", key, "SUCCESS", `Desired Access: All Access, Disposition: ${created ? "REG_CREATED_NEW_KEY" : "REG_OPENED_EXISTING_KEY"}`);
    if (created) {
      this.effect({ type: "reg", pid: p.pid, path: key, action: "created" });
      if (tag) this.regChanges.push({ change: { kind: "key", path: key }, tag });
    }
  }

  regSet(p: P, key: string, name: string, type: RegType, data: string, tag?: TagTruth, stack?: string[]) {
    const path = `${key}\\${name}`;
    this.ev(p, "RegSetValue", path, "SUCCESS", regDetail(type, data), { stack });
    this.effect({ type: "reg", pid: p.pid, path, action: "set", data: type === "REG_BINARY" ? `${data.split(" ").length} bytes` : data });
    if (tag) this.regChanges.push({ change: { kind: "value", path: key, name, value: { type, data } }, tag });
  }

  // ---------- files ----------

  fileCreate(p: P, path: string, o: FileOpen = {}) {
    const result = o.result ?? "SUCCESS";
    const detail = result === "SUCCESS"
      ? `Desired Access: ${o.access ?? "Generic Read"}, Disposition: ${o.disposition ?? "Open"}, Options: ${o.options ?? "Synchronous IO Non-Alert, Non-Directory File"}, Attributes: ${o.attributes ?? "n/a"}, ShareMode: ${o.share ?? "Read"}, AllocationSize: ${o.openResult === "Created" ? 0 : "n/a"}, OpenResult: ${o.openResult ?? "Opened"}`
      : `Desired Access: ${o.access ?? "Generic Read"}, Disposition: ${o.disposition ?? "Open"}, Options: ${o.options ?? "Synchronous IO Non-Alert, Non-Directory File"}, Attributes: n/a, ShareMode: ${o.share ?? "Read"}, AllocationSize: n/a`;
    this.ev(p, "CreateFile", path, result, detail);
    const action = result !== "SUCCESS" ? "not found" : o.openResult === "Created" ? "created" : "opened";
    if (!SYSTEM_PATH.test(path) || result !== "SUCCESS") this.effect({ type: "file", pid: p.pid, path, action });
  }

  fileRead(p: P, path: string, offset: number, len: number, result = "SUCCESS") {
    this.ev(p, "ReadFile", path, result, `Offset: ${groupDigits(offset)}, Length: ${groupDigits(len)}, Priority: Normal`);
    if (!SYSTEM_PATH.test(path)) this.effect({ type: "file", pid: p.pid, path, action: "read", bytes: len });
  }

  fileWrite(p: P, path: string, offset: number, len: number, stack?: string[]) {
    this.ev(p, "WriteFile", path, "SUCCESS", `Offset: ${groupDigits(offset)}, Length: ${groupDigits(len)}, Priority: Normal`, { stack });
    this.effect({ type: "file", pid: p.pid, path, action: "written", bytes: len });
  }

  fileClose(p: P, path: string) { this.ev(p, "CloseFile", path, "SUCCESS", ""); }

  fileQuery(p: P, path: string, op = "QueryBasicInformationFile", result = "SUCCESS") {
    const detail = op === "QueryStandardInformationFile"
      ? "AllocationSize: 4,096, EndOfFile: 412, NumberOfLinks: 1, DeletePending: False, Directory: False"
      : "CreationTime: 24/12/2026 13:58:02, LastAccessTime: 24/12/2026 13:58:02, LastWriteTime: 24/12/2026 13:58:02, ChangeTime: 24/12/2026 13:58:02, FileAttributes: A";
    this.ev(p, op, path, result, result === "SUCCESS" ? detail : "");
  }

  /** CreateFile Created, WriteFile chunks, CloseFile: how a new file looks in Procmon */
  dropFile(p: P, path: string, size: number, tag?: TagTruth, chunk = 4096, stack?: string[]) {
    this.fileCreate(p, path, { access: "Generic Write, Read Attributes", disposition: "OverwriteIf", attributes: "N", share: "None", openResult: "Created" });
    let off = 0;
    while (off < size) {
      const len = Math.min(chunk, size - off);
      this.fileWrite(p, path, off, len, off === 0 ? stack : undefined);
      off += len;
    }
    this.fileClose(p, path);
    this.createdFiles.push({ path, t: this.now, size });
    if (tag) this.regChanges.push({ change: { kind: "file", path, size }, tag });
  }

  makeDir(p: P, path: string, tag?: TagTruth) {
    this.fileCreate(p, path, { access: "Read Data/List Directory, Synchronize", disposition: "Create", options: "Directory, Synchronous IO Non-Alert, Open For Backup", attributes: "N", share: "Read, Write", openResult: "Created" });
    this.fileClose(p, path);
    if (tag) this.regChanges.push({ change: { kind: "file", path, size: 0, dir: true }, tag });
  }

  // ---------- network ----------

  /** Name resolution through the DNS Client service (svchost.exe, Dnscache). */
  dnsLookup(requester: P, qname: string, answer: string | null, opts: { ttl?: number } = {}) {
    const dnscache: P = { name: "svchost.exe", pid: 1208, tid: 1224 };
    const cached = this.dnsCache.has(qname);
    const rcode = answer === null ? "NXDOMAIN" : "NOERROR";
    const tq = this.now;
    const port = cached ? undefined : this.udpPort++;
    if (port !== undefined) {
      const qlen = 12 + qname.length + 2 + 4;
      const path = `${VM.ip}:${port} -> ${VM.dnsServer}:53`;
      this.ev(dnscache, "UDP Send", path, "SUCCESS", `Length: ${qlen}, seqnum: 0, connid: 0`, { gapUs: 1800 });
      this.wait(this.rng.int(2, 9));
      this.ev(dnscache, "UDP Receive", path, "SUCCESS", `Length: ${answer ? qlen + 16 : qlen}, seqnum: 0, connid: 0`, { gapUs: 900 });
      if (answer !== null) this.dnsCache.set(qname, answer);
    }
    this.dns.push({
      t: tq, requester: requester.name, requesterPid: requester.pid, sender: dnscache.name, senderPid: dnscache.pid,
      qname, qtype: "A", rcode, answer, ttl: opts.ttl ?? 300, origin: this.noise ? "noise" : "sample", cached,
      srcPort: port, txid: cached ? undefined : this.rng.int(0x1000, 0xfffe),
    });
    this.effect({ type: "net", pid: requester.pid, proto: "DNS", summary: cached ? `${qname} (answered from the DNS Client cache)` : `${qname} -> ${answer ?? "NXDOMAIN"}` });
  }

  tcpSession(p: P, remote: string, port: number, o: TcpOpts) {
    const lport = this.localPort++;
    const path = `${VM.ip}:${lport} -> ${remote}:${port}`;
    const t0 = this.now;
    const reqText = o.http ? httpRequestText(o.http) : "";
    const respText = o.http ? httpResponseText(o.http) : "";
    const sendLen = o.sendLen ?? (reqText.length || 517);
    const recvLen = o.recvLen ?? (respText.length || 0);
    this.ev(p, "TCP Connect", path, "SUCCESS", "Length: 0, mss: 1460, sackopt: 1, tsopt: 0, wsopt: 1, rcvwin: 65280, rcvwinscale: 8, sndwinscale: 8, seqnum: 0, connid: 0", { gapUs: 700 });
    this.ev(p, "TCP Send", path, "SUCCESS", `Length: ${sendLen}, startime: ${this.rng.int(3000, 9000)}, endtime: ${this.rng.int(9001, 9900)}, seqnum: 0, connid: 0`, { gapUs: 2400 });
    if (recvLen > 0) {
      this.wait(this.rng.int(3, 12));
      this.ev(p, "TCP Receive", path, "SUCCESS", `Length: ${recvLen}, seqnum: 0, connid: 0`, { gapUs: 600 });
    }
    this.wait(o.durationMs ?? this.rng.int(4, 20));
    this.ev(p, "TCP Disconnect", path, "SUCCESS", "Length: 0, seqnum: 0, connid: 0");
    this.conns.push({
      t: t0, tEnd: this.now, proto: "TCP", process: p.name, pid: p.pid, localPort: lport, remote, remotePort: port,
      bytesOut: sendLen, bytesIn: recvLen, origin: this.noise ? "noise" : "sample", http: o.http, sni: o.sni, label: o.label,
    });
    this.effect({ type: "net", pid: p.pid, proto: o.http ? "HTTP" : "TCP", summary: o.http ? `${o.http.method} http://${o.http.host}${o.http.uri} via ${remote}:${port} -> ${o.http.status}` : `${remote}:${port} ${o.label}` });
  }

  udpExchange(p: P, remote: string, port: number, sendLen: number, recvLen: number, label: string) {
    const lport = this.udpPort++;
    const path = `${VM.ip}:${lport} -> ${remote}:${port}`;
    const t0 = this.now;
    this.ev(p, "UDP Send", path, "SUCCESS", `Length: ${sendLen}, seqnum: 0, connid: 0`, { gapUs: 1500 });
    this.wait(this.rng.int(2, 8));
    this.ev(p, "UDP Receive", path, "SUCCESS", `Length: ${recvLen}, seqnum: 0, connid: 0`);
    this.conns.push({ t: t0, tEnd: this.now, proto: "UDP", process: p.name, pid: p.pid, localPort: lport, remote, remotePort: port, bytesOut: sendLen, bytesIn: recvLen, origin: this.noise ? "noise" : "sample", label });
  }
}

export function httpRequestText(h: HttpTx): string {
  const lines = [`${h.method} ${h.uri} HTTP/1.1`, ...h.headers.map(([k, v]) => `${k}: ${v}`)];
  return lines.join("\r\n") + "\r\n\r\n" + (h.body ?? "");
}

export function httpResponseText(h: HttpTx): string {
  const lines = [`HTTP/1.1 ${h.status} ${h.reason}`, ...h.respHeaders.map(([k, v]) => `${k}: ${v}`)];
  return lines.join("\r\n") + "\r\n\r\n" + h.respBody;
}

/** A synthetic Procmon call stack whose first user frame is inside the sample at `rva` (32-bit sample on 64-bit Windows). */
export function sampleStack(sample: string, rva: number, ntApi: string, winApi: string, winDll = "KernelBase.dll", wow = true): string[] {
  const h = (n: number) => "0x" + n.toString(16);
  return [
    `K  ntoskrnl.exe!${ntApi} + ${h(0x2f)}`,
    `K  ntoskrnl.exe!KiSystemServiceCopyEnd + ${h(0x25)}`,
    `U  ntdll.dll!${ntApi} + ${h(0x14)}`,
    ...(wow ? [`U  wow64.dll!Wow64SystemServiceEx + ${h(0x153)}`, `U  wow64cpu.dll!TurboDispatchJumpAddressEnd + ${h(0xb)}`] : []),
    `U  ${winDll}!${winApi} + ${h(0x5b)}`,
    `U  ${sample} + ${h(rva)}`,
    `U  ${sample} + ${h(rva - 0x1a4)}`,
    `U  kernel32.dll!BaseThreadInitThunk + ${h(0x19)}`,
    `U  ntdll.dll!RtlUserThreadStart + ${h(0x2f)}`,
  ];
}

export { mod };
