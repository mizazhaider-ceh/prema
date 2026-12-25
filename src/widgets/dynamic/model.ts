/**
 * Helpers shared by the dynamic analysis widgets: scenario loading, Procmon filter semantics,
 * ground truth checks, process trees, step-by-step state, Regshot diffs and a small display filter.
 * Everything here works on synthetic training data.
 */
import type {
  Effect, FilterColumn, FilterRelation, FilterRule, Finding, FindingTag, HandleInfo, ModuleInfo, Packet, PmEvent,
  ProcInfo, RegValue, RegshotData, Scenario, ScenarioId, Snapshot, TagTruth,
} from "./data/types";
import { SCENARIO_IDS, buildScenario, getScenario } from "./data";
import { formatTime } from "./data/rng";

export type { Scenario, ScenarioId, PmEvent, FilterRule, FilterColumn, FilterRelation, Finding, ProcInfo, Packet };
export { SCENARIO_IDS, getScenario, buildScenario };

// ---------------------------------------------------------------- scenarios

const ALIASES: Record<string, ScenarioId> = {
  a: "notes-sync", "notes-sync": "notes-sync", notes_sync: "notes-sync", "notes_sync.exe": "notes-sync", notessync: "notes-sync",
  b: "invoice-viewer", "invoice-viewer": "invoice-viewer", invoice_viewer: "invoice-viewer", "invoice_viewer.exe": "invoice-viewer", invoice: "invoice-viewer",
  c: "trainer01", trainer01: "trainer01", "trainer01.exe": "trainer01", baseline: "trainer01",
};

/** Turns a lesson config value ("notes-sync", "B", "trainer01.exe") into a scenario id. Unknown values give the default. */
export function resolveScenarioId(value: string | undefined, fallback: ScenarioId = "notes-sync"): ScenarioId {
  if (!value) return fallback;
  return ALIASES[value.trim().toLowerCase()] ?? fallback;
}

export function loadScenario(value?: string, fallback?: ScenarioId): Scenario {
  return getScenario(resolveScenarioId(value, fallback));
}

export const SCENARIO_LABELS: Record<ScenarioId, string> = {
  "notes-sync": "A: notes_sync.exe",
  "invoice-viewer": "B: invoice_viewer.exe",
  trainer01: "C: trainer01.exe (baseline)",
};

// ---------------------------------------------------------------- widget events

export type DynamicEventType = "filter-changed" | "event-marked" | "finding-tagged" | "check-passed";
export interface DynamicEvent { type: DynamicEventType; detail?: unknown }
export interface DynamicWidgetProps {
  config?: Record<string, string>;
  standalone?: boolean;
  scenario?: string;
  onEvent?: (e: DynamicEvent) => void;
}

// ---------------------------------------------------------------- Procmon filters

export const FILTER_COLUMNS: FilterColumn[] = ["Process Name", "PID", "Parent PID", "Operation", "Path", "Result", "Detail", "Event Class", "TID", "Image Path", "Command Line"];
export const FILTER_RELATIONS: FilterRelation[] = ["is", "is not", "contains", "excludes", "begins with", "ends with", "less than", "more than"];

export interface ProcIndex { byPid: Map<number, ProcInfo> }

export function procIndex(s: Scenario): ProcIndex {
  return { byPid: new Map(s.processes.map((p) => [p.pid, p])) };
}

export function columnValue(e: PmEvent, col: FilterColumn, idx?: ProcIndex): string {
  switch (col) {
    case "Process Name": return e.process;
    case "PID": return String(e.pid);
    case "TID": return String(e.tid);
    case "Parent PID": return String(idx?.byPid.get(e.pid)?.ppid ?? "");
    case "Operation": return e.op;
    case "Path": return e.path;
    case "Result": return e.result;
    case "Detail": return e.detail;
    case "Event Class": return e.cls;
    case "Image Path": return idx?.byPid.get(e.pid)?.image ?? "";
    case "Command Line": return idx?.byPid.get(e.pid)?.cmdline ?? "";
  }
}

/** Procmon compares text without case. */
export function relationMatches(actual: string, rel: FilterRelation, value: string): boolean {
  const a = actual.toLowerCase();
  const v = value.toLowerCase();
  switch (rel) {
    case "is": return a === v;
    case "is not": return a !== v;
    case "contains": return a.includes(v);
    case "excludes": return !a.includes(v);
    case "begins with": return a.startsWith(v);
    case "ends with": return a.endsWith(v);
    case "less than":
    case "more than": {
      const na = Number(actual), nv = Number(value);
      const cmp = Number.isFinite(na) && Number.isFinite(nv) && actual.trim() !== "" ? na - nv : a.localeCompare(v);
      return rel === "less than" ? cmp < 0 : cmp > 0;
    }
  }
}

export function ruleMatches(e: PmEvent, r: FilterRule, idx?: ProcIndex): boolean {
  return relationMatches(columnValue(e, r.column, idx), r.relation, r.value);
}

/**
 * Procmon's rules: Include filters on the same column are joined with OR, different columns with AND,
 * and any matching Exclude filter hides the event (exclude wins).
 */
export function passesFilters(e: PmEvent, rules: FilterRule[], idx?: ProcIndex): boolean {
  const active = rules.filter((r) => r.enabled !== false);
  for (const r of active) if (r.action === "exclude" && ruleMatches(e, r, idx)) return false;
  const byCol = new Map<FilterColumn, FilterRule[]>();
  for (const r of active) if (r.action === "include") byCol.set(r.column, [...(byCol.get(r.column) ?? []), r]);
  for (const group of byCol.values()) if (!group.some((r) => ruleMatches(e, r, idx))) return false;
  return true;
}

export function applyFilters(events: PmEvent[], rules: FilterRule[], idx?: ProcIndex): PmEvent[] {
  return events.filter((e) => passesFilters(e, rules, idx));
}

/** Procmon's own default filters: its own process, Process Explorer, System, NTFS metadata, IRP_MJ_/FASTIO_ and profiling. */
export const DEFAULT_FILTERS: FilterRule[] = [
  ...["Procmon.exe", "Procmon64.exe", "Procexp.exe", "procexp64.exe", "Autoruns.exe", "System"].map((v): FilterRule => ({ column: "Process Name", relation: "is", value: v, action: "exclude" })),
  { column: "Operation", relation: "begins with", value: "IRP_MJ_", action: "exclude" },
  { column: "Operation", relation: "begins with", value: "FASTIO_", action: "exclude" },
  { column: "Result", relation: "begins with", value: "FAST IO", action: "exclude" },
  ...["pagefile.sys", "$Mft", "$MftMirr", "$LogFile", "$Volume", "$AttrDef", "$Root", "$Bitmap", "$Boot", "$BadClus", "$Secure", "$UpCase"].map((v): FilterRule => ({ column: "Path", relation: "ends with", value: v, action: "exclude" })),
  { column: "Path", relation: "contains", value: "\\$Extend", action: "exclude" },
  { column: "Event Class", relation: "is", value: "Profiling", action: "exclude" },
];

export function describeRule(r: FilterRule): string {
  return `${r.column} ${r.relation} ${r.value} then ${r.action === "include" ? "Include" : "Exclude"}`;
}

export function sameRule(a: FilterRule, b: FilterRule): boolean {
  return a.column === b.column && a.relation === b.relation && a.value.toLowerCase() === b.value.toLowerCase() && a.action === b.action;
}

// ---------------------------------------------------------------- ground truth

export interface GroundTruth {
  findings: Finding[];
  /** event id -> finding id */
  keyOf: Map<number, string>;
}

const gtCache = new WeakMap<Scenario, GroundTruth>();

export function groundTruth(s: Scenario): GroundTruth {
  let g = gtCache.get(s);
  if (!g) {
    const keyOf = new Map<number, string>();
    for (const f of s.findings) for (const id of f.eventIds) keyOf.set(id, f.id);
    g = { findings: s.findings, keyOf };
    gtCache.set(s, g);
  }
  return g;
}

export type EventVerdict = { kind: "finding"; finding: Finding } | { kind: "routine"; text: string } | { kind: "noise"; text: string };

/** Why an event matters, or why it does not. Used only for feedback, never as an automatic label. */
export function explainEvent(s: Scenario, e: PmEvent): EventVerdict {
  const fid = groundTruth(s).keyOf.get(e.id);
  if (fid) return { kind: "finding", finding: s.findings.find((f) => f.id === fid)! };
  if (e.origin === "sample") {
    const step = s.steps.find((st) => st.id === e.step);
    if (e.op === "Load Image") return { kind: "routine", text: "The sample's own event, but routine: Windows loads DLLs for every program." };
    if (e.process === "svchost.exe") return { kind: "routine", text: "Sent by the DNS Client service on behalf of the sample. Read it in the DNS view." };
    return { kind: "routine", text: step ? `The sample's own event, part of "${step.title}". Routine, not a finding by itself.` : "The sample's own event, but routine work (library start-up, reads or log lines)." };
  }
  return { kind: "noise", text: e.note ?? "Background activity of Windows, not caused by the sample." };
}

export interface MarkCheck {
  found: Finding[];
  missed: Finding[];
  routine: number[];
  noise: number[];
  passed: boolean;
}

/** Compare the events a learner marked with the ground truth of the procmon findings. */
export function checkMarks(s: Scenario, marked: Iterable<number>): MarkCheck {
  const g = groundTruth(s);
  const set = new Set(marked);
  const relevant = s.findings.filter((f) => f.where.includes("procmon") && f.eventIds.length > 0);
  const found = relevant.filter((f) => f.eventIds.some((id) => set.has(id)));
  const missed = relevant.filter((f) => !found.includes(f));
  const routine: number[] = [];
  const noise: number[] = [];
  for (const id of set) {
    if (g.keyOf.has(id)) continue;
    const e = s.events[id];
    if (!e) continue;
    (e.origin === "sample" ? routine : noise).push(id);
  }
  return { found, missed, routine, noise, passed: missed.length === 0 && noise.length === 0 };
}

// ---------------------------------------------------------------- processes

export interface TreeRow { proc: ProcInfo; depth: number; hasChildren: boolean }

/**
 * Process Explorer's tree: children under parents that still exist, sorted by start time.
 * A process whose parent is not in the list (or exited before it started) sits at the left edge.
 */
export function processTree(procs: ProcInfo[], visible: (p: ProcInfo) => boolean = () => true): TreeRow[] {
  const shown = procs.filter(visible);
  const pids = new Set(shown.map((p) => p.pid));
  const parentOf = (p: ProcInfo) => {
    const par = shown.find((x) => x.pid === p.ppid && x.pid !== p.pid && x.start <= p.start);
    return par && pids.has(par.pid) ? par : undefined;
  };
  const kids = new Map<number, ProcInfo[]>();
  const roots: ProcInfo[] = [];
  for (const p of shown) {
    const par = parentOf(p);
    if (par) kids.set(par.pid, [...(kids.get(par.pid) ?? []), p]);
    else roots.push(p);
  }
  const order = (a: ProcInfo, b: ProcInfo) => a.start - b.start || a.pid - b.pid;
  const out: TreeRow[] = [];
  const walk = (p: ProcInfo, depth: number) => {
    const ch = (kids.get(p.pid) ?? []).sort(order);
    out.push({ proc: p, depth, hasChildren: ch.length > 0 });
    for (const c of ch) walk(c, depth + 1);
  };
  roots.sort(order).forEach((p) => walk(p, 0));
  return out;
}

export function aliveAt(p: ProcInfo, t: number): boolean {
  return p.start <= t && (p.end === undefined || p.end > t);
}

/** Process Explorer refreshes once per interval: a process is listed only if it is alive at a refresh. */
export function seenByPolling(p: ProcInfo, from: number, to: number, interval: number): boolean {
  const first = Math.ceil(from / interval) * interval;
  for (let t = first; t <= to; t += interval) if (aliveAt(p, t)) return true;
  return false;
}

export function childrenOf(s: Scenario, pid: number): ProcInfo[] {
  const parent = s.processes.find((p) => p.pid === pid);
  return s.processes.filter((p) => p.ppid === pid && p.pid !== pid && (!parent || p.start >= parent.start));
}

// ---------------------------------------------------------------- step-by-step state

export interface FileState { path: string; action: string; bytes: number; pid: number }
export interface RegState { path: string; action: string; data?: string; pid: number }
export interface NetState { proto: string; summary: string; pid: number }
export interface AllocState { pid: number; base: number; size: number; protect: string; purpose: string }
export interface ProcState { pid: number; name: string; ppid: number; state: "running" | "exited"; exitCode?: number }

export interface SimState {
  procs: ProcState[];
  files: FileState[];
  registry: RegState[];
  network: NetState[];
  allocs: AllocState[];
  modules: { pid: number; name: string; path: string }[];
  handles: { pid: number; type: HandleInfo["type"]; name: string }[];
  /** keys changed by the current step, to highlight */
  changed: Set<string>;
}

const FILE_RANK: Record<string, number> = { "not found": 0, opened: 1, read: 2, created: 3, written: 4, deleted: 5 };

/** The state after steps 0..index (inclusive). index -1 is before the run. */
export function simState(s: Scenario, index: number): SimState {
  const st: SimState = { procs: [], files: [], registry: [], network: [], allocs: [], modules: [], handles: [], changed: new Set() };
  const sampleRoot = s.processes.find((p) => p.pid === s.samplePid);
  const parent = sampleRoot ? s.processes.find((p) => p.pid === sampleRoot.ppid) : undefined;
  if (parent) st.procs.push({ pid: parent.pid, name: parent.name, ppid: parent.ppid, state: "running" });
  for (let i = 0; i <= index && i < s.steps.length; i++) {
    const current = i === index;
    for (const ef of s.steps[i].effects) applyEffect(s, st, ef, current);
  }
  return st;
}

function applyEffect(s: Scenario, st: SimState, ef: Effect, current: boolean) {
  const mark = (k: string) => { if (current) st.changed.add(k); };
  switch (ef.type) {
    case "procStart": {
      const p = s.processes.find((x) => x.pid === ef.pid)!;
      st.procs.push({ pid: p.pid, name: p.name, ppid: p.ppid, state: "running" });
      mark(`proc:${p.pid}`);
      break;
    }
    case "procExit": {
      const p = st.procs.find((x) => x.pid === ef.pid);
      if (p) { p.state = "exited"; p.exitCode = ef.code; }
      mark(`proc:${ef.pid}`);
      break;
    }
    case "file": {
      const f = st.files.find((x) => x.path.toLowerCase() === ef.path.toLowerCase());
      if (f) {
        if ((FILE_RANK[ef.action] ?? 0) >= (FILE_RANK[f.action] ?? 0)) f.action = ef.action;
        f.bytes += ef.bytes && (ef.action === "written") ? ef.bytes : 0;
      } else st.files.push({ path: ef.path, action: ef.action, bytes: ef.action === "written" ? ef.bytes ?? 0 : 0, pid: ef.pid });
      mark(`file:${ef.path.toLowerCase()}`);
      break;
    }
    case "reg": {
      const r = st.registry.find((x) => x.path === ef.path);
      if (r) { r.action = ef.action; r.data = ef.data ?? r.data; } else st.registry.push({ path: ef.path, action: ef.action, data: ef.data, pid: ef.pid });
      mark(`reg:${ef.path}`);
      break;
    }
    case "net": st.network.push({ proto: ef.proto, summary: ef.summary, pid: ef.pid }); mark(`net:${st.network.length - 1}`); break;
    case "alloc": st.allocs.push({ pid: ef.pid, base: ef.base, size: ef.size, protect: ef.protect, purpose: ef.purpose }); mark(`alloc:${ef.base}`); break;
    case "protect": { const a = st.allocs.find((x) => x.base === ef.base && x.pid === ef.pid); if (a) a.protect = ef.protect; mark(`alloc:${ef.base}`); break; }
    case "module": if (!st.modules.some((m) => m.pid === ef.pid && m.path === ef.path)) st.modules.push({ pid: ef.pid, name: ef.name, path: ef.path }); mark(`mod:${ef.pid}:${ef.name}`); break;
    case "handle": st.handles.push({ pid: ef.pid, type: ef.handleType, name: ef.name }); mark(`handle:${ef.name}`); break;
  }
}

// ---------------------------------------------------------------- Regshot

export type DiffSection = "Keys deleted" | "Keys added" | "Values deleted" | "Values added" | "Values modified" | "Files added" | "Files deleted" | "Files [attributes?] modified" | "Folders added" | "Folders deleted";
export const DIFF_SECTIONS: DiffSection[] = ["Keys deleted", "Keys added", "Values deleted", "Values added", "Values modified", "Folders added", "Folders deleted", "Files added", "Files deleted", "Files [attributes?] modified"];

export interface DiffLine {
  section: DiffSection;
  /** full registry value path, key path or file path: the key into RegshotData.tags */
  key: string;
  text: string;
  /** second line for modified values (the new data) */
  text2?: string;
}

export function formatRegValue(v: RegValue): string {
  switch (v.type) {
    case "REG_DWORD": return "0x" + (Number(v.data) >>> 0).toString(16).toUpperCase().padStart(8, "0");
    case "REG_QWORD": return "0x" + Number(v.data).toString(16).toUpperCase().padStart(16, "0");
    case "REG_BINARY": return v.data;
    case "REG_MULTI_SZ": return `"${v.data}"`;
    default: return `"${v.data}"`;
  }
}

function sameValue(a: RegValue, b: RegValue) { return a.type === b.type && a.data === b.data; }

/** What changed between two snapshots. It says what changed, never who changed it. */
export function compareSnapshots(before: Snapshot, after: Snapshot): DiffLine[] {
  const out: DiffLine[] = [];
  const sorted = (xs: Iterable<string>) => [...xs].sort((a, b) => a.localeCompare(b));
  for (const k of sorted(before.keys)) if (!after.keys.has(k)) out.push({ section: "Keys deleted", key: k, text: k });
  for (const k of sorted(after.keys)) if (!before.keys.has(k)) out.push({ section: "Keys added", key: k, text: k });
  for (const k of sorted(before.values.keys())) if (!after.values.has(k)) out.push({ section: "Values deleted", key: k, text: `${k}: ${formatRegValue(before.values.get(k)!)}` });
  for (const k of sorted(after.values.keys())) {
    const nv = after.values.get(k)!;
    const ov = before.values.get(k);
    if (!ov) out.push({ section: "Values added", key: k, text: `${k}: ${formatRegValue(nv)}` });
    else if (!sameValue(ov, nv)) out.push({ section: "Values modified", key: k, text: `${k}: ${formatRegValue(ov)}`, text2: `${k}: ${formatRegValue(nv)}` });
  }
  for (const k of sorted(after.files.keys())) {
    const nf = after.files.get(k)!;
    const of = before.files.get(k);
    if (!of) out.push({ section: nf.dir ? "Folders added" : "Files added", key: k, text: k });
    else if (!nf.dir && (of.size !== nf.size || of.mtime !== nf.mtime)) out.push({ section: "Files [attributes?] modified", key: k, text: k });
  }
  for (const k of sorted(before.files.keys())) if (!after.files.has(k)) out.push({ section: before.files.get(k)!.dir ? "Folders deleted" : "Files deleted", key: k, text: k });
  return out;
}

export function diffCounts(lines: DiffLine[]): Record<DiffSection, number> {
  const c = Object.fromEntries(DIFF_SECTIONS.map((s) => [s, 0])) as Record<DiffSection, number>;
  for (const l of lines) c[l.section]++;
  return c;
}

/** The expected tag for a diff line: an exact entry, else the closest tagged parent path, else noise. */
export function tagFor(rs: RegshotData, key: string): TagTruth {
  if (rs.tags[key]) return rs.tags[key];
  let best: string | null = null;
  for (const k of Object.keys(rs.tags)) if (key.startsWith(k + "\\") && (!best || k.length > best.length)) best = k;
  if (best) return rs.tags[best];
  for (const k of Object.keys(rs.tags)) if (k.startsWith(key + "\\")) return rs.tags[k];
  return { tag: "noise", why: "Windows changes this on its own. It also changes in a run without the sample." };
}

export function tagIsRight(truth: TagTruth, tag: FindingTag): boolean {
  return truth.tag === tag || !!truth.alsoOk?.includes(tag);
}

/** Lines that also change in a clean run with no sample. */
export function baselineKeys(rs: RegshotData): Set<string> {
  return new Set(compareSnapshots(rs.before, rs.baselineAfter).map((l) => `${l.section}|${l.key}`));
}

export function regshotReport(s: Scenario, lines: DiffLine[]): string {
  const rs = s.regshot;
  const out: string[] = [
    "Regshot 1.9.0 x64 Unicode (simulated)",
    `Comments: ${rs.comment}`,
    `Datetime: ${rs.before.time} , ${rs.after.time}`,
    "Computer: LAB-VM01 , LAB-VM01",
    "Username: lab , lab",
    "",
  ];
  const counts = diffCounts(lines);
  for (const sec of DIFF_SECTIONS) {
    const ls = lines.filter((l) => l.section === sec);
    if (!ls.length) continue;
    out.push("----------------------------------", `${sec}: ${ls.length}`, "----------------------------------");
    for (const l of ls) { out.push(l.text); if (l.text2) out.push(l.text2); }
    out.push("");
  }
  out.push("----------------------------------", `Total changes: ${Object.values(counts).reduce((a, b) => a + b, 0)}`, "----------------------------------");
  return out.join("\n");
}

// ---------------------------------------------------------------- display filter (a small, honest subset of Wireshark's)

export type PacketPredicate = (p: Packet) => boolean;
export type FilterParse = { ok: true; test: PacketPredicate } | { ok: false; error: string };

export const DISPLAY_FILTER_HELP = [
  "dns", "http", "http.request", "tcp", "udp", "tls",
  "tcp.port == 80", "udp.port == 53", "ip.addr == 192.0.2.123", "ip.src == 192.0.2.15", "ip.dst == 203.0.113.25",
  "dns.qry.name contains \"example\"", "dns.flags.rcode == 3", "tcp.flags.syn == 1",
  "combine with && || ! and ( )",
];

type Tok = { t: "id" | "op" | "str" | "num" | "lp" | "rp" | "and" | "or" | "not"; v: string };

function lex(src: string): Tok[] | string {
  const out: Tok[] = [];
  let i = 0;
  while (i < src.length) {
    const c = src[i];
    if (/\s/.test(c)) { i++; continue; }
    if (c === "(") { out.push({ t: "lp", v: c }); i++; continue; }
    if (c === ")") { out.push({ t: "rp", v: c }); i++; continue; }
    if (src.startsWith("&&", i)) { out.push({ t: "and", v: "&&" }); i += 2; continue; }
    if (src.startsWith("||", i)) { out.push({ t: "or", v: "||" }); i += 2; continue; }
    if (src.startsWith("==", i) || src.startsWith("!=", i)) { out.push({ t: "op", v: src.slice(i, i + 2) }); i += 2; continue; }
    if (c === "!") { out.push({ t: "not", v: "!" }); i++; continue; }
    if (c === '"') {
      const j = src.indexOf('"', i + 1);
      if (j < 0) return "A quote is not closed.";
      out.push({ t: "str", v: src.slice(i + 1, j) }); i = j + 1; continue;
    }
    const m = /^[A-Za-z0-9_.:\-]+/.exec(src.slice(i));
    if (!m) return `Unexpected character "${c}".`;
    const w = m[0];
    const lw = w.toLowerCase();
    if (lw === "and") out.push({ t: "and", v: w });
    else if (lw === "or") out.push({ t: "or", v: w });
    else if (lw === "not") out.push({ t: "not", v: w });
    else if (lw === "contains" || lw === "eq" || lw === "ne") out.push({ t: "op", v: lw === "eq" ? "==" : lw === "ne" ? "!=" : "contains" });
    else if (/^\d+$/.test(w)) out.push({ t: "num", v: w });
    else out.push({ t: "id", v: w });
    i += w.length;
  }
  return out;
}

const PROTOS: Record<string, PacketPredicate> = {
  dns: (p) => p.proto === "DNS",
  http: (p) => p.proto === "HTTP",
  "http.request": (p) => p.proto === "HTTP" && !!p.http?.request,
  "http.response": (p) => p.proto === "HTTP" && p.http?.request === false,
  tcp: (p) => p.transport === "TCP",
  udp: (p) => p.transport === "UDP",
  tls: (p) => p.proto === "TLS",
  ntp: (p) => p.proto === "NTP",
  ip: () => true,
};

type Field = (p: Packet) => (string | number)[];
const FIELDS: Record<string, { kind: "num" | "addr" | "str"; get: Field }> = {
  "tcp.port": { kind: "num", get: (p) => (p.transport === "TCP" ? [p.sport, p.dport] : []) },
  "tcp.srcport": { kind: "num", get: (p) => (p.transport === "TCP" ? [p.sport] : []) },
  "tcp.dstport": { kind: "num", get: (p) => (p.transport === "TCP" ? [p.dport] : []) },
  "udp.port": { kind: "num", get: (p) => (p.transport === "UDP" ? [p.sport, p.dport] : []) },
  "udp.srcport": { kind: "num", get: (p) => (p.transport === "UDP" ? [p.sport] : []) },
  "udp.dstport": { kind: "num", get: (p) => (p.transport === "UDP" ? [p.dport] : []) },
  "ip.addr": { kind: "addr", get: (p) => [p.src, p.dst] },
  "ip.src": { kind: "addr", get: (p) => [p.src] },
  "ip.dst": { kind: "addr", get: (p) => [p.dst] },
  "dns.qry.name": { kind: "str", get: (p) => (p.dns ? [p.dns.qname] : []) },
  "dns.flags.rcode": { kind: "num", get: (p) => (p.dns?.response ? [p.dns.rcode] : []) },
  "dns.flags.response": { kind: "num", get: (p) => (p.dns ? [p.dns.response ? 1 : 0] : []) },
  "http.host": { kind: "str", get: (p) => (p.http?.host ? [p.http.host] : []) },
  "http.request.uri": { kind: "str", get: (p) => (p.http?.uri ? [p.http.uri] : []) },
  "http.request.method": { kind: "str", get: (p) => (p.http?.method ? [p.http.method] : []) },
  "http.user_agent": { kind: "str", get: (p) => (p.http?.ua ? [p.http.ua] : []) },
  "http.response.code": { kind: "num", get: (p) => (p.http?.status ? [p.http.status] : []) },
  "tcp.flags.syn": { kind: "num", get: (p) => (p.transport === "TCP" ? [p.flags?.syn ? 1 : 0] : []) },
  "tcp.flags.ack": { kind: "num", get: (p) => (p.transport === "TCP" ? [p.flags?.ack ? 1 : 0] : []) },
  "tcp.flags.fin": { kind: "num", get: (p) => (p.transport === "TCP" ? [p.flags?.fin ? 1 : 0] : []) },
  "tls.handshake.extensions_server_name": { kind: "str", get: (p) => (p.tls?.sni ? [p.tls.sni] : []) },
  "frame.len": { kind: "num", get: (p) => [p.len] },
};

/** Parse a Wireshark-style display filter. Only the fields listed in DISPLAY_FILTER_HELP are supported. */
export function parseDisplayFilter(text: string): FilterParse {
  const src = text.trim();
  if (!src) return { ok: true, test: () => true };
  const toks = lex(src);
  if (typeof toks === "string") return { ok: false, error: toks };
  let i = 0;
  const peek = () => toks[i];
  const fail = (msg: string): never => { throw new Error(msg); };
  const primary = (): PacketPredicate => {
    const t = peek();
    if (!t) return fail("The filter ends too early.");
    if (t.t === "not") { i++; const inner = primary(); return (p) => !inner(p); }
    if (t.t === "lp") { i++; const inner = orExpr(); if (peek()?.t !== "rp") fail("A bracket is not closed."); i++; return inner; }
    if (t.t !== "id") return fail(`Expected a field name, found "${t.v}".`);
    i++;
    const name = t.v.toLowerCase();
    const op = peek();
    if (op?.t === "op") {
      const f = FIELDS[name];
      if (!f) return fail(`"${t.v}" is not supported here. Try: ${Object.keys(FIELDS).slice(0, 6).join(", ")}.`);
      i++;
      const val = peek();
      if (!val || (val.t !== "num" && val.t !== "str" && val.t !== "id")) return fail("Expected a value after the operator.");
      i++;
      const v = val.v;
      if (op.v === "contains") {
        if (f.kind === "num") fail(`"contains" needs a text field, not ${t.v}.`);
        return (p) => f.get(p).some((x) => String(x).toLowerCase().includes(v.toLowerCase()));
      }
      if (f.kind === "num" && !/^\d+$/.test(v)) fail(`${t.v} needs a number.`);
      if (f.kind === "addr" && !/^\d{1,3}(\.\d{1,3}){3}$/.test(v)) fail(`${t.v} needs an IPv4 address such as 192.0.2.123.`);
      const eq = (x: string | number) => (f.kind === "num" ? Number(x) === Number(v) : String(x).toLowerCase() === v.toLowerCase());
      return op.v === "==" ? (p) => f.get(p).some(eq) : (p) => { const xs = f.get(p); return xs.length > 0 && !xs.some(eq); };
    }
    const proto = PROTOS[name];
    if (proto) return proto;
    if (FIELDS[name]) { const f = FIELDS[name]; return (p) => f.get(p).length > 0 && f.get(p).some((x) => x !== 0 && x !== ""); }
    return fail(`"${t.v}" is not a supported protocol or field.`);
  };
  const andExpr = (): PacketPredicate => {
    let left = primary();
    while (peek()?.t === "and") { i++; const l = left, r = primary(); left = (p) => l(p) && r(p); }
    return left;
  };
  const orExpr = (): PacketPredicate => {
    let left = andExpr();
    while (peek()?.t === "or") { i++; const l = left, r = andExpr(); left = (p) => l(p) || r(p); }
    return left;
  };
  try {
    const test = orExpr();
    if (i < toks.length) return { ok: false, error: `Unexpected "${toks[i].v}".` };
    return { ok: true, test };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}

// ---------------------------------------------------------------- small formatting helpers

export { formatTime };

export function relSeconds(s: Scenario, t: number): string {
  return ((t - s.start) / 10_000_000).toFixed(3);
}

export function moduleList(p: ProcInfo): ModuleInfo[] {
  return p.modules.slice().sort((a, b) => a.name.localeCompare(b.name));
}

/** Signature text as Process Explorer shows it, with the simulated marker. */
export function signatureText(p: { signed: boolean; signer?: string }): string {
  return p.signed ? `(Verified) ${p.signer ?? "Microsoft Windows"}` : "(No signature was present in the subject) Not verified";
}

export function isFamily(s: Scenario, pid: number): boolean {
  return s.family.includes(pid);
}
