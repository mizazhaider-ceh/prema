/** Turns a finished Story into a Scenario: ids, packets, FakeNet log, Regshot snapshots and ground truth. */
import type { Finding, PmEvent, ProcInfo, RegshotData, Scenario, ScenarioId, TagTruth } from "./types";
import type { Story } from "./builder";
import type { TaggedChange } from "./registry";
import { applyChanges, baseSnapshot, changePath, windowsNoise } from "./registry";
import { buildFakeNetLog, buildPackets } from "./network";
import { createRng } from "./rng";
import { VM } from "./system";

export interface ScenarioMeta {
  id: ScenarioId;
  title: string;
  sample: string;
  samplePid: number;
  blurb: string;
  conditions: string[];
  commandLine: string;
  consoleOutput: string[];
  start: number;
  end: number;
  findings: Omit<Finding, "eventIds">[];
  story: string[];
  netNotes: string[];
  regshot: {
    comment: string;
    scanDirs: string[];
    shot1: string;
    shot2: string;
    stamp: string;
    /** programs that ran during the run (bam and prefetch noise) */
    images: string[];
    gui: string[];
    sampleFiles: { path: string; size: number }[];
    seed: number;
  };
}

/** every process started by `root`, and their children, plus `root` */
export function familyOf(procs: ProcInfo[], root: number): number[] {
  const out = [root];
  for (let i = 0; i < out.length; i++) for (const p of procs) if (p.ppid === out[i] && p.start >= (procs.find((x) => x.pid === out[i])?.start ?? 0) && !out.includes(p.pid)) out.push(p.pid);
  return out;
}

export function assemble(s: Story, meta: ScenarioMeta): Scenario {
  // events in time order; ties keep the order they were written in
  const order = s.events.map((e, i) => ({ e, i })).sort((a, b) => a.e.t - b.e.t || a.i - b.i);
  const events: PmEvent[] = order.map(({ e }, id) => ({ ...e, id }));

  const steps = s.steps.slice().sort((a, b) => a.t - b.t).map((st) => ({ ...st, eventIds: events.filter((e) => e.step === st.id).map((e) => e.id) }));
  const findings: Finding[] = meta.findings.map((f) => ({
    ...f,
    eventIds: events.filter((e) => e.key && e.step && f.steps.includes(e.step)).map((e) => e.id),
  }));

  const conns = s.conns.slice().sort((a, b) => a.t - b.t).map((c, id) => ({ ...c, id }));
  const dns = s.dns.slice().sort((a, b) => a.t - b.t);
  const packets = buildPackets(dns, conns);
  const fakenet = buildFakeNetLog(dns, conns, VM.fakeAnswer);

  const rs = meta.regshot;
  const r = createRng(rs.seed);
  const before = baseSnapshot(rs.sampleFiles, rs.shot1);
  const sampleChanges: TaggedChange[] = s.regChanges.map(({ change, tag }) => ({ change, tag, mtime: rs.stamp }));
  const noise = windowsNoise(r, rs.images, rs.gui, rs.stamp);
  const after = applyChanges(before, [...sampleChanges, ...noise], "2nd shot", rs.shot2);
  const baselineAfter = applyChanges(before, windowsNoise(createRng(rs.seed ^ 0x9e3779b9), [], [], rs.stamp), "2nd shot (no sample)", rs.shot2);
  const tags: Record<string, TagTruth> = {};
  for (const c of [...noise, ...sampleChanges]) tags[changePath(c.change)] = c.tag;
  const regshot: RegshotData = { comment: rs.comment, scanDirs: rs.scanDirs, before, after, baselineAfter, tags };

  const processes = [...s.procs.values()].sort((a, b) => a.start - b.start || a.pid - b.pid);
  const family = familyOf(processes, meta.samplePid);

  return {
    id: meta.id,
    title: meta.title,
    sample: meta.sample,
    samplePid: meta.samplePid,
    blurb: meta.blurb,
    conditions: meta.conditions,
    commandLine: meta.commandLine,
    consoleOutput: meta.consoleOutput,
    start: meta.start,
    end: meta.end,
    processes,
    events,
    steps,
    findings,
    dns,
    conns,
    packets,
    fakenet,
    regshot,
    vmIp: VM.ip,
    dnsServer: VM.dnsServer,
    fakeAnswer: VM.fakeAnswer,
    family,
    story: meta.story,
    netNotes: meta.netNotes,
  };
}
