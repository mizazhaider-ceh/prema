import { describe, expect, test } from "vitest";
import { SCENARIO_IDS, buildScenario, getScenario } from "../../src/widgets/dynamic/data";
import { classOf } from "../../src/widgets/dynamic/data/builder";
import { applyFilters, procIndex } from "../../src/widgets/dynamic/model";
import type { FilterRule, Scenario } from "../../src/widgets/dynamic/model";

const OPS = new Set([
  "Process Start", "Process Create", "Process Exit", "Thread Create", "Thread Exit", "Load Image",
  "CreateFile", "ReadFile", "WriteFile", "CloseFile", "QueryStandardInformationFile", "QueryBasicInformationFile", "QueryDirectory", "SetDispositionInformationFile",
  "RegOpenKey", "RegQueryValue", "RegSetValue", "RegCreateKey", "RegCloseKey", "RegDeleteValue", "RegDeleteKey",
  "TCP Connect", "TCP Send", "TCP Receive", "TCP Disconnect", "UDP Send", "UDP Receive",
  "Thread Profiling", "FASTIO_NETWORK_QUERY_OPEN", "IRP_MJ_CLOSE",
]);
const RESULTS = new Set(["SUCCESS", "NAME NOT FOUND", "PATH NOT FOUND", "BUFFER OVERFLOW", "ACCESS DENIED", "REPARSE", "NO MORE ENTRIES", "FAST IO DISALLOWED"]);
const NOISE_PROCS = ["explorer.exe", "svchost.exe", "SearchIndexer.exe", "MsMpEng.exe", "System", "RuntimeBroker.exe", "conhost.exe"];

const inc = (column: FilterRule["column"], relation: FilterRule["relation"], value: string): FilterRule => ({ column, relation, value, action: "include" });

/** every IPv4 address and every host name that appears anywhere in the scenario's text */
function scanAddresses(s: Scenario) {
  const text = JSON.stringify({ e: s.events.map((e) => [e.path, e.detail]), d: s.dns, c: s.conns, p: s.packets, f: s.fakenet, st: s.steps, story: s.story, notes: s.netNotes, cond: s.conditions, procs: s.processes.map((p) => [p.cmdline, p.strings]) });
  const ips = new Set(text.match(/\b\d{1,3}\.\d{1,3}\.\d{1,3}\.\d{1,3}\b/g) ?? []);
  const hosts = new Set([...s.dns.map((d) => d.qname), ...s.conns.flatMap((c) => [c.http?.host, c.sni].filter(Boolean) as string[]), ...s.packets.flatMap((p) => [p.dns?.qname, p.http?.host, p.tls?.sni].filter(Boolean) as string[])]);
  return { ips, hosts, text };
}
const okIp = (ip: string) => /^(192\.0\.2|198\.51\.100|203\.0\.113)\.\d{1,3}$/.test(ip);
const okHost = (h: string) => h === "example.com" || h.endsWith(".example") || h.endsWith(".invalid") || h.endsWith(".example.com");

describe.each(SCENARIO_IDS)("scenario %s", (id) => {
  const s = getScenario(id);

  test("is deterministic", () => {
    const again = buildScenario(id);
    expect(again.events).toEqual(s.events);
    expect(again.dns).toEqual(s.dns);
    expect(again.conns).toEqual(s.conns);
    expect(again.packets.map((p) => p.info)).toEqual(s.packets.map((p) => p.info));
    expect(again.steps.map((x) => [x.id, x.t, x.eventIds])).toEqual(s.steps.map((x) => [x.id, x.t, x.eventIds]));
    expect([...again.regshot.after.values.entries()]).toEqual([...s.regshot.after.values.entries()]);
  });

  test("has several hundred to a few thousand events with background noise", () => {
    expect(s.events.length).toBeGreaterThan(500);
    expect(s.events.length).toBeLessThan(5000);
    const noise = s.events.filter((e) => e.origin === "noise");
    expect(noise.length).toBeGreaterThan(s.events.length * 0.7);
    const procs = new Set(noise.map((e) => e.process));
    for (const p of NOISE_PROCS) expect(procs.has(p), p).toBe(true);
    const results = new Set(s.events.map((e) => e.result));
    for (const r of ["SUCCESS", "NAME NOT FOUND", "BUFFER OVERFLOW", "ACCESS DENIED", "REPARSE"]) expect(results.has(r), r).toBe(true);
  });

  test("events have valid fields", () => {
    const pids = new Set(s.processes.map((p) => p.pid));
    s.events.forEach((e, i) => {
      expect(e.id).toBe(i);
      if (i > 0) expect(e.t).toBeGreaterThanOrEqual(s.events[i - 1].t);
      expect(e.t).toBeGreaterThanOrEqual(s.start);
      expect(e.t).toBeLessThanOrEqual(s.end + 10_000_000);
      expect(OPS.has(e.op), e.op).toBe(true);
      expect(RESULTS.has(e.result), e.result).toBe(true);
      expect(e.cls).toBe(classOf(e.op));
      expect(pids.has(e.pid), `pid ${e.pid}`).toBe(true);
      expect(s.processes.find((p) => p.pid === e.pid)!.name).toBe(e.process);
      if (e.op.startsWith("Reg")) expect(e.path).toMatch(/^(HKLM|HKCU|HKCR|HKU)\\/);
      if (e.cls === "File System") expect(e.path).toMatch(/^C:\\/);
      if (e.op === "RegSetValue") expect(e.detail).toMatch(/^Type: REG_/);
      if (e.op === "WriteFile" || e.op === "ReadFile") expect(e.detail).toMatch(/^Offset: [\d,]+, Length: [\d,]+/);
      if (e.key) expect(e.origin).toBe("sample");
    });
  });

  test("uses only reserved domains and addresses", () => {
    const { ips, hosts } = scanAddresses(s);
    for (const ip of ips) {
      // versions such as 4.18.24090.11 are not addresses
      if (/^4\.18\./.test(ip)) continue;
      expect(okIp(ip), ip).toBe(true);
    }
    for (const h of hosts) expect(okHost(h), h).toBe(true);
    for (const c of s.conns) expect(okIp(c.remote), c.remote).toBe(true);
  });

  test("process tree parent links are consistent", () => {
    const byPid = new Map(s.processes.map((p) => [p.pid, p]));
    expect(byPid.size).toBe(s.processes.length);
    for (const pid of s.family) {
      const p = byPid.get(pid)!;
      const parent = byPid.get(p.ppid);
      expect(parent, `${p.name} parent`).toBeDefined();
      expect(parent!.start).toBeLessThanOrEqual(p.start);
      if (p.end !== undefined) expect(p.end).toBeGreaterThan(p.start);
      expect(p.origin).toBe("sample");
    }
    expect(s.family[0]).toBe(s.samplePid);
    for (const p of s.processes) {
      if (byPid.has(p.ppid) && p.ppid !== p.pid) expect(byPid.get(p.ppid)!.start, p.name).toBeLessThanOrEqual(p.start);
      else expect(p.origin === "sample", `${p.name} is an orphan`).toBe(false);
    }
    // Process Create in the parent matches Process Start in the child
    for (const pid of s.family) {
      const start = s.events.find((e) => e.pid === pid && e.op === "Process Start")!;
      const p = byPid.get(pid)!;
      expect(start.detail).toContain(`Parent PID: ${p.ppid}`);
      expect(s.events.some((e) => e.pid === p.ppid && e.op === "Process Create" && e.detail.startsWith(`PID: ${pid},`))).toBe(true);
    }
  });

  test("every procmon finding is found by its lesson filters", () => {
    const idx = procIndex(s);
    for (const f of s.findings) {
      expect(f.eventIds.length, f.id).toBeGreaterThan(0);
      if (!f.where.includes("procmon")) continue;
      const shown = new Set(applyFilters(s.events, f.filters, idx).map((e) => e.id));
      expect(f.eventIds.some((x) => shown.has(x)), f.id).toBe(true);
    }
  });

  test("steps are in time order and reference their events", () => {
    for (let i = 1; i < s.steps.length; i++) expect(s.steps[i].t).toBeGreaterThanOrEqual(s.steps[i - 1].t);
    for (const st of s.steps) for (const eid of st.eventIds) expect(s.events[eid].step).toBe(st.id);
  });
});

describe("ground truth with the lesson filters", () => {
  test("A: Operation is RegSetValue + Process Name is notes_sync.exe finds the Run key", () => {
    const s = getScenario("notes-sync");
    const shown = applyFilters(s.events, [inc("Operation", "is", "RegSetValue"), inc("Process Name", "is", "notes_sync.exe")], procIndex(s));
    expect(shown.length).toBeLessThan(10);
    const run = shown.find((e) => e.path === "HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Run\\NotesSync");
    expect(run).toBeDefined();
    expect(run!.detail).toContain("REG_SZ");
    expect(run!.detail).toContain("notes_sync.exe");
    expect(run!.stack?.some((f) => f.includes("notes_sync.exe + 0x1a41"))).toBe(true);
    expect(s.findings.find((f) => f.id === "a-run")!.eventIds).toContain(run!.id);
  });

  test("A: the helper is short-lived, the beacon repeats about every 60 s", () => {
    const s = getScenario("notes-sync");
    const h = s.processes.find((p) => p.name === "notes_helper.exe")!;
    expect(h.end! - h.start).toBeLessThan(10_000_000);
    const http = s.conns.filter((c) => c.process === "notes_sync.exe" && c.http);
    expect(http.length).toBe(4);
    for (const c of http) { expect(c.remote).toBe("203.0.113.25"); expect(c.remotePort).toBe(80); expect(c.http!.uri).toBe("/api/v1/check"); }
    for (let i = 1; i < http.length; i++) { const g = (http[i].t - http[i - 1].t) / 10_000_000; expect(g).toBeGreaterThan(59); expect(g).toBeLessThan(61.5); }
    const d = s.dns.find((x) => x.qname === "sync.notes-cloud.example" && !x.cached)!;
    expect(d.answer).toBe("192.0.2.123");
    expect(s.fakenet.some((l) => l.text.includes("/api/v1/check"))).toBe(true);
  });

  test("B: dropped file, child, TaskCache key, VM checks and NXDOMAIN", () => {
    const s = getScenario("invoice-viewer");
    const idx = procIndex(s);
    const writes = applyFilters(s.events, [inc("Operation", "is", "WriteFile"), inc("Process Name", "is", "invoice_viewer.exe")], idx);
    expect(writes.every((e) => e.path.endsWith("\\Temp\\svc_update.exe"))).toBe(true);
    expect(writes.reduce((n, e) => n + Number(/Length: ([\d,]+)/.exec(e.detail)![1].replace(/,/g, "")), 0)).toBe(106_496);
    const su = s.processes.find((p) => p.name === "svc_update.exe")!;
    expect(su.sha256).toMatch(/^[0-9a-f]{64}$/);
    const tc = applyFilters(s.events, [inc("Path", "contains", "\\Schedule\\TaskCache"), inc("Process Name", "is", "svc_update.exe")], idx);
    expect(tc.some((e) => e.op === "RegCreateKey" && e.path.includes("\\TaskCache\\Tasks\\{"))).toBe(true);
    const nf = applyFilters(s.events, [inc("Result", "is", "NAME NOT FOUND"), inc("Process Name", "is", "svc_update.exe")], idx);
    expect(nf.some((e) => e.path.includes("VMware"))).toBe(true);
    const nx = s.dns.find((d) => d.qname === "kq3v9x0tz1m.invalid")!;
    expect(nx.rcode).toBe("NXDOMAIN");
    expect(s.packets.some((p) => p.dns?.response && p.dns.rcode === 3)).toBe(true);
  });

  test("C: baseline has no persistence, no child and no network use by the sample", () => {
    const s = getScenario("trainer01");
    expect(s.family).toEqual([s.samplePid]);
    expect(s.events.some((e) => e.process === "trainer01.exe" && (e.op === "RegSetValue" || e.cls === "Network"))).toBe(false);
    expect(s.conns.every((c) => c.origin === "noise")).toBe(true);
    const log = s.events.find((e) => e.process === "trainer01.exe" && e.op === "WriteFile")!;
    expect(log.path).toBe("C:\\Users\\lab\\Desktop\\samples\\notes_sync.log");
    const q = s.events.filter((e) => e.process === "trainer01.exe" && e.op === "RegQueryValue" && e.path.startsWith("HKCU\\Software\\MIHx01\\Trainer"));
    expect(q.map((e) => e.result)).toEqual(["BUFFER OVERFLOW", "SUCCESS", "SUCCESS", "NAME NOT FOUND"]);
  });
});
