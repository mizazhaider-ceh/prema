/**
 * Shared timeline model for the dynamic analysis explorers.
 * Synthetic training data: every scenario is invented, harmless and generated in code.
 */

export type ScenarioId = "notes-sync" | "invoice-viewer" | "trainer01";

/** 100 ns units since local midnight on the lab VM, like Procmon's clock. */
export type Ticks = number;

export type EventClass = "Registry" | "File System" | "Network" | "Process" | "Profiling";

export type Origin = "sample" | "noise";

export interface PmEvent {
  /** position in time order (0 based), stable for a scenario */
  id: number;
  t: Ticks;
  process: string;
  pid: number;
  tid: number;
  op: string;
  path: string;
  result: string;
  detail: string;
  cls: EventClass;
  /** sample family (the sample and its children) or everything else */
  origin: Origin;
  /** story step this event belongs to, only for the sample family */
  step?: string;
  /** part of a ground-truth finding */
  key?: boolean;
  /** why a background event happens (used in feedback only) */
  note?: string;
  /** synthetic call stack, top frame first */
  stack?: string[];
}

export interface ModuleInfo {
  name: string;
  path: string;
  base: number;
  size: number;
  description: string;
  company: string;
  signed: boolean;
}

export interface HandleInfo {
  type: "File" | "Key" | "Mutant" | "Event" | "Section" | "Thread" | "Process" | "Directory" | "Token" | "ALPC Port";
  name: string;
  access?: string;
}

export interface ProcInfo {
  pid: number;
  ppid: number;
  name: string;
  image: string;
  cmdline: string;
  cwd: string;
  description: string;
  company: string;
  /** signature state as the simulated Verify would show it */
  signed: boolean;
  signer?: string;
  integrity: "System" | "High" | "Medium" | "Low";
  user: string;
  arch: "32-bit" | "64-bit";
  /** start time; processes running before the capture start earlier */
  start: Ticks;
  end?: Ticks;
  exitCode?: number;
  origin: Origin | "analyst";
  service?: string;
  sha256?: string;
  modules: ModuleInfo[];
  handles: HandleInfo[];
  strings?: { image: string[]; memory: string[] };
}

export type StepKind = "process" | "module" | "file" | "registry" | "network" | "memory" | "check" | "wait";

export type Effect =
  | { type: "procStart"; pid: number }
  | { type: "procExit"; pid: number; code: number }
  | { type: "file"; pid: number; path: string; action: "read" | "created" | "written" | "opened" | "not found" | "deleted"; bytes?: number }
  | { type: "reg"; pid: number; path: string; action: "read" | "set" | "created" | "not found" | "deleted"; data?: string }
  | { type: "net"; pid: number; proto: "DNS" | "TCP" | "HTTP" | "UDP"; summary: string }
  | { type: "alloc"; pid: number; base: number; size: number; protect: string; purpose: string }
  | { type: "protect"; pid: number; base: number; protect: string }
  | { type: "module"; pid: number; name: string; path: string }
  | { type: "handle"; pid: number; handleType: HandleInfo["type"]; name: string };

export interface SimStep {
  id: string;
  t: Ticks;
  kind: StepKind;
  pid: number;
  title: string;
  /** what happened, plain English */
  plain: string;
  /** the API that most likely caused it */
  api: string;
  /** why an analyst cares */
  why: string;
  /** what this observation does NOT prove */
  notProof: string;
  /** tools where you would see this */
  seenIn: string[];
  effects: Effect[];
  /** event ids in the Procmon capture for this step (filled when the scenario is built) */
  eventIds: number[];
  /** finding this step belongs to, if any */
  finding?: string;
}

export interface FilterRule {
  column: FilterColumn;
  relation: FilterRelation;
  value: string;
  action: "include" | "exclude";
  enabled?: boolean;
}

export type FilterColumn =
  | "Process Name"
  | "PID"
  | "Parent PID"
  | "Operation"
  | "Path"
  | "Result"
  | "Detail"
  | "Event Class"
  | "TID"
  | "Image Path"
  | "Command Line";

export type FilterRelation = "is" | "is not" | "contains" | "excludes" | "begins with" | "ends with" | "less than" | "more than";

export type FindingKind = "process" | "file" | "registry" | "persistence" | "network" | "anti-analysis" | "memory";

export interface Finding {
  id: string;
  title: string;
  kind: FindingKind;
  /** why an analyst records it */
  why: string;
  /** what it does not prove */
  limits: string;
  /** filters taught in the lessons that bring these events into view */
  filters: FilterRule[];
  steps: string[];
  /** filled when built */
  eventIds: number[];
  /** tools where this finding shows best */
  where: ("procmon" | "network" | "regshot" | "tree" | "sim")[];
}

export interface DnsRecord {
  t: Ticks;
  /** process that wanted the name (by timing and the connection that followed) */
  requester: string;
  requesterPid: number;
  /** process that sent the packet (the DNS Client service on Windows) */
  sender: string;
  senderPid: number;
  qname: string;
  qtype: "A" | "AAAA";
  rcode: "NOERROR" | "NXDOMAIN";
  answer: string | null;
  ttl: number;
  origin: Origin;
  /** served from the DNS Client cache: no packet on the wire */
  cached?: boolean;
  /** UDP source port and transaction id of the query on the wire */
  srcPort?: number;
  txid?: number;
}

export interface HttpTx {
  method: "GET" | "POST";
  uri: string;
  host: string;
  headers: [string, string][];
  status: number;
  reason: string;
  respHeaders: [string, string][];
  respBody: string;
  body?: string;
}

export interface Conn {
  id: number;
  t: Ticks;
  tEnd: Ticks;
  proto: "TCP" | "UDP";
  process: string;
  pid: number;
  localPort: number;
  remote: string;
  remotePort: number;
  bytesOut: number;
  bytesIn: number;
  origin: Origin;
  http?: HttpTx;
  /** TLS server name if the client sent a Client Hello */
  sni?: string;
  label: string;
}

export interface Packet {
  no: number;
  t: Ticks;
  src: string;
  dst: string;
  sport: number;
  dport: number;
  /** highest decoded layer */
  proto: "DNS" | "TCP" | "HTTP" | "TLS" | "NTP" | "UDP";
  transport: "TCP" | "UDP";
  len: number;
  info: string;
  origin: Origin;
  pid: number;
  process: string;
  flags?: { syn?: boolean; ack?: boolean; fin?: boolean; psh?: boolean; rst?: boolean };
  dns?: { qname: string; response: boolean; rcode: number; answer?: string | null; id: number };
  http?: { request: boolean; method?: string; uri?: string; host?: string; ua?: string; status?: number; text: string };
  tls?: { sni?: string };
  connId?: number;
}

export interface FakeNetLine {
  t: Ticks;
  source: string;
  text: string;
  origin: Origin;
}

export type RegType = "REG_SZ" | "REG_EXPAND_SZ" | "REG_DWORD" | "REG_QWORD" | "REG_BINARY" | "REG_MULTI_SZ";

export interface RegValue {
  type: RegType;
  /** REG_SZ: text, REG_DWORD/QWORD: number as decimal string, REG_BINARY: hex bytes "3F A1 ..." */
  data: string;
}

export interface FileEntry {
  size: number;
  /** last write, ISO-like text */
  mtime: string;
  dir?: boolean;
}

export interface Snapshot {
  label: string;
  time: string;
  keys: Set<string>;
  values: Map<string, RegValue>;
  files: Map<string, FileEntry>;
}

export type RegChange =
  | { kind: "key"; path: string }
  | { kind: "value"; path: string; name: string; value: RegValue }
  | { kind: "delValue"; path: string; name: string }
  | { kind: "delKey"; path: string }
  | { kind: "file"; path: string; size: number; dir?: boolean }
  | { kind: "delFile"; path: string };

export type FindingTag = "persistence" | "configuration" | "artefact" | "noise";

export interface TagTruth {
  tag: FindingTag;
  why: string;
  /** other tags that are also a fair answer */
  alsoOk?: FindingTag[];
}

export interface RegshotData {
  comment: string;
  scanDirs: string[];
  before: Snapshot;
  after: Snapshot;
  /** a second, no-sample run on the same VM: what plain Windows changes */
  baselineAfter: Snapshot;
  /** expected tag per diff line, keyed by the diff line key (see model.diffKey) */
  tags: Record<string, TagTruth>;
}

export interface Scenario {
  id: ScenarioId;
  title: string;
  sample: string;
  samplePid: number;
  /** one line for the scenario picker */
  blurb: string;
  conditions: string[];
  commandLine: string;
  consoleOutput: string[];
  start: Ticks;
  end: Ticks;
  processes: ProcInfo[];
  events: PmEvent[];
  steps: SimStep[];
  findings: Finding[];
  dns: DnsRecord[];
  conns: Conn[];
  packets: Packet[];
  fakenet: FakeNetLine[];
  regshot: RegshotData;
  vmIp: string;
  dnsServer: string;
  fakeAnswer: string;
  /** PIDs of the sample and every process it started */
  family: number[];
  /** a short, evidence-based summary an analyst could write after this run */
  story: string[];
  /** settings of the simulated network tools for this run */
  netNotes: string[];
}
