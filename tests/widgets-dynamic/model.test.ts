import { describe, expect, test } from "vitest";
import type { PmEvent, FilterRule } from "../../src/widgets/dynamic/model";
import {
  DEFAULT_FILTERS, applyFilters, baselineKeys, checkMarks, compareSnapshots, diffCounts, explainEvent, getScenario, parseDisplayFilter,
  passesFilters, procIndex, processTree, regshotReport, relationMatches, resolveScenarioId, seenByPolling, simState, tagFor, tagIsRight,
} from "../../src/widgets/dynamic/model";
import { explorerView } from "../../src/widgets/dynamic/ProcessTree";

const ev = (over: Partial<PmEvent>): PmEvent => ({ id: 0, t: 0, process: "a.exe", pid: 1, tid: 2, op: "RegSetValue", path: "HKCU\\X", result: "SUCCESS", detail: "", cls: "Registry", origin: "noise", ...over });
const r = (column: FilterRule["column"], relation: FilterRule["relation"], value: string, action: FilterRule["action"] = "include"): FilterRule => ({ column, relation, value, action });

describe("Procmon filter semantics", () => {
  const events = [
    ev({ id: 0, process: "a.exe", op: "RegSetValue" }),
    ev({ id: 1, process: "b.exe", op: "RegSetValue" }),
    ev({ id: 2, process: "a.exe", op: "WriteFile", cls: "File System", path: "C:\\x.txt" }),
    ev({ id: 3, process: "c.exe", op: "WriteFile", cls: "File System", path: "C:\\y.log" }),
  ];
  const ids = (rules: FilterRule[]) => applyFilters(events, rules).map((e) => e.id);

  test("no rules shows everything", () => expect(ids([])).toEqual([0, 1, 2, 3]));
  test("same column is OR", () => expect(ids([r("Process Name", "is", "a.exe"), r("Process Name", "is", "b.exe")])).toEqual([0, 1, 2]));
  test("different columns are AND", () => expect(ids([r("Process Name", "is", "a.exe"), r("Operation", "is", "RegSetValue")])).toEqual([0]));
  test("OR inside a column, AND across columns", () => expect(ids([r("Process Name", "is", "a.exe"), r("Process Name", "is", "c.exe"), r("Operation", "is", "WriteFile")])).toEqual([2, 3]));
  test("exclude wins over include", () => {
    expect(ids([r("Process Name", "is", "a.exe"), r("Operation", "is", "WriteFile", "exclude")])).toEqual([0]);
    expect(ids([r("Process Name", "is", "a.exe"), r("Process Name", "is", "a.exe", "exclude")])).toEqual([]);
  });
  test("only excludes hide matches and keep the rest", () => expect(ids([r("Path", "ends with", ".log", "exclude")])).toEqual([0, 1, 2]));
  test("disabled rules are ignored", () => expect(ids([{ ...r("Process Name", "is", "zzz"), enabled: false }])).toEqual([0, 1, 2, 3]));
  test("relations, without case", () => {
    expect(relationMatches("NOTES_SYNC.exe", "is", "notes_sync.EXE")).toBe(true);
    expect(relationMatches("HKCU\\Software\\Run", "contains", "\\software\\")).toBe(true);
    expect(relationMatches("HKCU\\Software\\Run", "excludes", "run")).toBe(false);
    expect(relationMatches("C:\\a\\settings.ini", "ends with", ".INI")).toBe(true);
    expect(relationMatches("TCP Send", "begins with", "tcp")).toBe(true);
    expect(relationMatches("abc", "is not", "abd")).toBe(true);
    expect(relationMatches("900", "less than", "1000")).toBe(true);
    expect(relationMatches("2944", "more than", "1000")).toBe(true);
  });
  test("process columns come from the process list", () => {
    const s = getScenario("notes-sync");
    const idx = procIndex(s);
    const kids = applyFilters(s.events, [r("Parent PID", "is", String(s.samplePid))], idx);
    expect(new Set(kids.map((e) => e.process))).toEqual(new Set(["notes_helper.exe"]));
    const cl = applyFilters(s.events, [r("Command Line", "contains", "--check-update")], idx);
    expect(cl.length).toBeGreaterThan(0);
    expect(cl.every((e) => e.pid === 5120)).toBe(true);
  });
  test("default filters hide Procmon, System, FASTIO and profiling but no sample event", () => {
    const s = getScenario("notes-sync");
    const shown = applyFilters(s.events, DEFAULT_FILTERS, procIndex(s));
    expect(shown.length).toBeLessThan(s.events.length);
    expect(shown.some((e) => ["Procmon64.exe", "procexp64.exe", "System"].includes(e.process) || e.op.startsWith("FASTIO_") || e.cls === "Profiling")).toBe(false);
    expect(s.events.filter((e) => e.origin === "sample").every((e) => passesFilters(e, DEFAULT_FILTERS))).toBe(true);
  });
});

describe("ground truth checks", () => {
  test("marking one event per finding passes; noise fails", () => {
    const s = getScenario("notes-sync");
    const marks = s.findings.filter((f) => f.where.includes("procmon")).map((f) => f.eventIds[0]);
    expect(checkMarks(s, marks).passed).toBe(true);
    const noise = s.events.find((e) => e.origin === "noise")!;
    const res = checkMarks(s, [...marks, noise.id]);
    expect(res.passed).toBe(false);
    expect(res.noise).toEqual([noise.id]);
    expect(checkMarks(s, [marks[0]]).missed.length).toBeGreaterThan(0);
    expect(explainEvent(s, noise).kind).toBe("noise");
    const routine = s.events.find((e) => e.origin === "sample" && e.op === "Load Image")!;
    expect(explainEvent(s, routine).kind).toBe("routine");
    expect(checkMarks(s, [...marks, routine.id]).passed).toBe(true);
  });
});

describe("Regshot diff", () => {
  test("A: computed from the snapshots, with the Run value, config and noise", () => {
    const s = getScenario("notes-sync");
    const lines = compareSnapshots(s.regshot.before, s.regshot.after);
    const run = lines.find((l) => l.section === "Values added" && l.key.endsWith("\\Software\\Microsoft\\Windows\\CurrentVersion\\Run\\NotesSync"))!;
    expect(run.key.startsWith("HKU\\S-1-5-21-")).toBe(true);
    expect(run.text).toContain('C:\\Users\\lab\\Desktop\\samples\\notes_sync.exe" /background');
    expect(tagFor(s.regshot, run.key).tag).toBe("persistence");
    expect(lines.some((l) => l.section === "Keys added" && l.key.endsWith("\\Software\\NotesSync"))).toBe(true);
    expect(lines.some((l) => l.section === "Files added" && l.key.endsWith("\\NotesSync\\settings.ini"))).toBe(true);
    expect(lines.some((l) => l.section === "Folders added" && l.key.endsWith("\\Roaming\\NotesSync"))).toBe(true);
    const seed = lines.find((l) => l.section === "Values modified" && l.key.endsWith("RNG\\Seed"))!;
    expect(seed.text2).toBeDefined();
    expect(tagFor(s.regshot, seed.key).tag).toBe("noise");
    expect(lines.some((l) => l.section === "Keys deleted")).toBe(true);
    expect(lines.some((l) => l.section === "Files deleted")).toBe(true);
    // the baseline run without the sample shares the noise but not the sample's changes
    const base = baselineKeys(s.regshot);
    expect(base.has(`${seed.section}|${seed.key}`)).toBe(true);
    expect(base.has(`${run.section}|${run.key}`)).toBe(false);
    const report = regshotReport(s, lines);
    expect(report).toContain("Values added: ");
    expect(report).toContain("Total changes: " + lines.length);
    const c = diffCounts(lines);
    expect(Object.values(c).reduce((a, b) => a + b, 0)).toBe(lines.length);
  });

  test("B: TaskCache keys are persistence, the dropped file is an artefact", () => {
    const s = getScenario("invoice-viewer");
    const lines = compareSnapshots(s.regshot.before, s.regshot.after);
    const task = lines.filter((l) => l.key.includes("\\Schedule\\TaskCache\\"));
    expect(task.filter((l) => l.section === "Keys added").length).toBe(2);
    expect(task.every((l) => tagFor(s.regshot, l.key).tag === "persistence")).toBe(true);
    const drop = lines.find((l) => l.section === "Files added" && l.key.endsWith("\\Temp\\svc_update.exe"))!;
    expect(tagFor(s.regshot, drop.key).tag).toBe("artefact");
    expect(lines.some((l) => l.key.includes("MuiCache") && l.key.includes("invoice_viewer.exe"))).toBe(true);
  });

  test("C: only noise and the log file", () => {
    const s = getScenario("trainer01");
    const lines = compareSnapshots(s.regshot.before, s.regshot.after);
    const notNoise = lines.filter((l) => tagFor(s.regshot, l.key).tag !== "noise");
    expect(notNoise.map((l) => l.key)).toEqual(["C:\\Users\\lab\\Desktop\\samples\\notes_sync.log"]);
    expect(tagIsRight(tagFor(s.regshot, notNoise[0].key), "configuration")).toBe(true);
    expect(tagIsRight(tagFor(s.regshot, notNoise[0].key), "persistence")).toBe(false);
  });

  test("a diff of a snapshot with itself is empty", () => {
    const s = getScenario("trainer01");
    expect(compareSnapshots(s.regshot.before, s.regshot.before)).toEqual([]);
  });
});

describe("display filter subset", () => {
  const s = getScenario("notes-sync");
  const count = (f: string) => { const p = parseDisplayFilter(f); if (!p.ok) throw new Error(p.error); return s.packets.filter(p.test).length; };
  test("protocols", () => {
    expect(count("")).toBe(s.packets.length);
    expect(count("dns")).toBe(s.packets.filter((p) => p.proto === "DNS").length);
    expect(count("http")).toBeGreaterThanOrEqual(8);
    expect(count("http.request")).toBe(count("http") / 2);
    expect(count("udp")).toBe(s.packets.filter((p) => p.transport === "UDP").length);
  });
  test("fields and logic", () => {
    expect(count("tcp.port == 80")).toBe(s.packets.filter((p) => p.transport === "TCP" && (p.sport === 80 || p.dport === 80)).length);
    expect(count("ip.addr == 203.0.113.25")).toBe(s.packets.filter((p) => p.src === "203.0.113.25" || p.dst === "203.0.113.25").length);
    expect(count("ip.addr == 203.0.113.25 && http")).toBe(8);
    expect(count("dns || http")).toBe(count("dns") + count("http"));
    expect(count("!dns")).toBe(s.packets.length - count("dns"));
    expect(count("not (dns or tcp)")).toBe(count("udp") - count("dns"));
    expect(count('dns.qry.name contains "notes-cloud"')).toBe(2);
    expect(count("tcp.flags.syn == 1")).toBeGreaterThan(0);
  });
  test("errors are explained", () => {
    for (const bad of ["tcp.port == ", "foo.bar == 1", "(dns", "ip.addr == notanip", "tcp.port contains 80", "dns &&"]) {
      const p = parseDisplayFilter(bad);
      expect(p.ok, bad).toBe(false);
      if (!p.ok) expect(p.error.length).toBeGreaterThan(5);
    }
  });
  test("B: NXDOMAIN with rcode 3", () => {
    const b = getScenario("invoice-viewer");
    const p = parseDisplayFilter("dns.flags.rcode == 3");
    expect(p.ok && b.packets.filter(p.test).map((x) => x.dns!.qname)).toEqual(["kq3v9x0tz1m.invalid"]);
  });
});

describe("process helpers", () => {
  test("tree puts children under parents", () => {
    const s = getScenario("notes-sync");
    const rows = processTree(s.processes);
    const i = rows.findIndex((r) => r.proc.name === "notes_sync.exe");
    const cmd = rows.findIndex((r) => r.proc.pid === 4980);
    expect(rows[i].depth).toBe(rows[cmd].depth + 1);
    expect(rows[i + 1].proc.name).toBe("notes_helper.exe");
    expect(rows[i + 1].depth).toBe(rows[i].depth + 1);
    expect(rows.length).toBe(s.processes.length);
  });
  test("polling can miss a short-lived process; Procmon does not", () => {
    const s = getScenario("notes-sync");
    const h = s.processes.find((p) => p.name === "notes_helper.exe")!;
    const sec = 10_000_000;
    const seen = seenByPolling(h, h.start, h.end!, sec);
    const pollInside = Math.ceil(h.start / sec) * sec < h.end!;
    expect(seen).toBe(pollInside);
    expect(s.events.some((e) => e.pid === h.pid && e.op === "Process Exit")).toBe(true);
    const at = explorerView(s, h.start + 1, { interval: sec, highlight: sec, polling: false });
    expect(at.find((v) => v.proc.pid === h.pid)?.state).toBe("new");
    const after = explorerView(s, h.end! + 1000, { interval: sec, highlight: sec, polling: false });
    expect(after.find((v) => v.proc.pid === h.pid)?.state).toBe("exiting");
    const later = explorerView(s, h.end! + 3 * sec, { interval: sec, highlight: sec, polling: false });
    expect(later.some((v) => v.proc.pid === h.pid)).toBe(false);
  });
  test("simState accumulates effects step by step", () => {
    const s = getScenario("notes-sync");
    expect(simState(s, -1).procs.map((p) => p.name)).toEqual(["cmd.exe"]);
    const runIdx = s.steps.findIndex((x) => x.id === "runkey");
    const st = simState(s, runIdx);
    expect(st.registry.some((x) => x.path.endsWith("\\Run\\NotesSync") && x.action === "set")).toBe(true);
    expect(st.changed.has("reg:HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Run\\NotesSync")).toBe(true);
    expect(st.allocs[0]).toMatchObject({ protect: "PAGE_READWRITE", size: 0x10000 });
    const end = simState(s, s.steps.length - 1);
    expect(end.procs.find((p) => p.name === "notes_helper.exe")?.state).toBe("exited");
    expect(end.procs.find((p) => p.name === "notes_sync.exe")?.state).toBe("running");
    expect(end.network.filter((n) => n.proto === "HTTP").length).toBe(4);
  });
  test("scenario ids resolve from lesson config", () => {
    expect(resolveScenarioId("B")).toBe("invoice-viewer");
    expect(resolveScenarioId("trainer01.exe")).toBe("trainer01");
    expect(resolveScenarioId("nope")).toBe("notes-sync");
    expect(resolveScenarioId(undefined, "trainer01")).toBe("trainer01");
  });
});
