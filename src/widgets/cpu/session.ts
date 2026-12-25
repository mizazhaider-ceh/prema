// A debugging session around the engine's Machine: stepping commands with real
// debugger semantics, breakpoints, a write watch (hardware breakpoint), an
// execution trace, change tracking for the UI and an event stream for labs.
// Pure TypeScript (no React) so it can be tested directly.
import {
  AsmError,
  FLAG_NAMES,
  Machine,
  assemble,
  type FlagName,
  type ImportFn,
  type Instr,
  type Program,
  type Registers,
  type StepResult,
} from "../../engine/x86";
import { evalCC, h8, hs } from "./fmt";

export type StepKind = "into" | "over" | "out" | "run" | "cursor" | "back" | "restart";

export interface TraceEntry {
  /** step number after this instruction ran */
  n: number;
  addr: number;
  text: string;
  explanation: string;
  /** Machine history length after this step (used to undo the trace on Back) */
  hist: number;
}

export interface Changed {
  regs: Set<keyof Registers>;
  flags: Set<FlagName>;
  mem: Set<number>;
}

export interface Watch {
  addr: number;
  size: number;
  enabled: boolean;
}

export interface ActionInfo {
  kind: StepKind;
  fromEip: number;
  steps: number;
  stop: "done" | "breakpoint" | "watch" | "halted" | "limit" | "trap" | "ret" | "noop";
}

export interface DebugEvent {
  type: string;
  detail?: unknown;
}

export type BuildResult = { program: Program; error?: undefined } | { program?: undefined; error: { line: number; message: string } };

export function build(source: string, imports: string[] = []): BuildResult {
  try {
    return { program: assemble(source, { imports }) };
  } catch (e) {
    if (e instanceof AsmError) return { error: { line: e.line, message: e.message } };
    return { error: { line: 0, message: e instanceof Error ? e.message : String(e) } };
  }
}

const emptyChanged = (): Changed => ({ regs: new Set(), flags: new Set(), mem: new Set() });

const HALT_TEXT: Record<string, string> = {
  end: "EIP reached the end of the code, so the program is finished.",
  hlt: "A hlt instruction stopped the CPU. The program is finished.",
  "ret-empty": "The top-level code ran ret with nothing left on the call stack, so the program is finished.",
  "max-steps": "The simulator stopped the program because it ran too many steps.",
};

export interface SessionOptions {
  imports?: Record<string, ImportFn>;
  /** steps allowed per Run / Execute till return / Run to cursor (default 2000) */
  limit?: number;
  /** module name shown in the log (debugger only) */
  module?: string;
}

export class Session {
  readonly program: Program;
  readonly m: Machine;
  readonly limit: number;
  readonly module: string;
  bps = new Map<number, boolean>();
  watches: Watch[] = [];
  trace: TraceEntry[] = [];
  changed: Changed = emptyChanged();
  last: StepResult | null = null;
  lastAction: ActionInfo | null = null;
  status = "";
  /** first address of the memory dump pane */
  dumpAddr: number;
  /** bumps on every change; React keys off it */
  version = 0;
  private listeners = new Set<(e: DebugEvent) => void>();
  private changeListeners = new Set<() => void>();

  constructor(program: Program, opts: SessionOptions = {}) {
    this.program = program;
    this.m = new Machine(program, { imports: opts.imports, maxSteps: 200000 });
    this.limit = opts.limit ?? 2000;
    this.module = opts.module ?? "program.exe";
    this.dumpAddr = program.data.length ? program.dataBase : program.codeBase;
    this.status = `Paused at the entry point ${h8(program.codeBase)}. Press Step to run the first instruction.`;
  }

  // ---------------------------------------------------------------- events
  on(fn: (e: DebugEvent) => void): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }
  subscribe(fn: () => void): () => void {
    this.changeListeners.add(fn);
    return () => this.changeListeners.delete(fn);
  }
  emit(type: string, detail?: unknown): void {
    for (const l of [...this.listeners]) l({ type, detail });
  }
  touch(): void {
    this.version++;
    for (const l of [...this.changeListeners]) l();
  }

  // ---------------------------------------------------------------- helpers
  get eip(): number {
    return this.m.regs.eip;
  }
  get current(): Instr | null {
    return this.m.currentInstr;
  }
  instrAt(addr: number): Instr | undefined {
    const i = this.program.addrToInstr.get(addr >>> 0);
    return i === undefined ? undefined : this.program.instructions[i];
  }
  /** Label-relative name of a code address (main+0x5), or a data symbol name. */
  nameOf(addr: number): string | undefined {
    addr >>>= 0;
    const p = this.program;
    if (addr >= p.codeBase && addr < p.codeEnd) {
      let best: [string, number] | undefined;
      for (const [name, a] of p.labels) {
        if (name.includes(".") || a > addr || a < p.codeBase || a >= p.codeEnd) continue;
        if (!best || a > best[1]) best = [name, a];
      }
      if (best) return best[1] === addr ? best[0] : `${best[0]}+${hs(addr - best[1])}`;
      return undefined;
    }
    for (const s of p.dataSymbols) if (addr >= s.addr && addr < s.addr + Math.max(1, s.length)) return addr === s.addr ? s.name : `${s.name}+${hs(addr - s.addr)}`;
    const imp = p.imports.find((i) => i.thunk === addr || i.slot === addr);
    if (imp) return imp.thunk === addr ? imp.name : `&${imp.name}`;
    return undefined;
  }
  /** Will the current conditional jump be taken with the current flags? */
  predict(ins: Instr | null = this.current): boolean | undefined {
    if (!ins) return undefined;
    if (ins.op === "jcc" && ins.cc !== undefined) return evalCC(ins.cc, this.m.flags);
    if (ins.op === "loop") return ((this.m.regs.ecx - 1) >>> 0) !== 0;
    if (ins.op === "jecxz") return this.m.regs.ecx === 0;
    return undefined;
  }
  bpActive(addr: number): boolean {
    return this.bps.get(addr >>> 0) === true;
  }

  // ---------------------------------------------------------------- stepping
  private exec1(): StepResult {
    const before = this.m.steps;
    const r = this.m.step();
    if (this.m.steps > before && r.instr) {
      this.trace.push({ n: this.m.steps, addr: r.instr.addr, text: r.instr.text, explanation: r.explanation, hist: this.m.history });
      if (this.trace.length > 2000) this.trace.splice(0, this.trace.length - 2000);
    }
    this.last = r;
    return r;
  }

  private watchHit(r: StepResult): Watch | undefined {
    for (const w of this.watches) {
      if (!w.enabled) continue;
      for (const c of r.changes.mem) if (c.addr < w.addr + w.size && w.addr < c.addr + c.size) return w;
    }
    return undefined;
  }

  private loop(stopBefore: (n: number) => ActionInfo["stop"] | null, stopAfter: () => boolean, limit: number): { n: number; stop: ActionInfo["stop"]; watch?: Watch } {
    let n = 0;
    for (;;) {
      if (this.m.halted) return { n, stop: "halted" };
      if (n > 0 && this.bpActive(this.eip)) return { n, stop: "breakpoint" };
      const sb = stopBefore(n);
      if (sb) return { n, stop: sb };
      if (n >= limit) return { n, stop: "limit" };
      const r = this.exec1();
      n++;
      if (r.trap) return { n, stop: "trap" };
      const w = this.watchHit(r);
      if (w) return { n, stop: "watch", watch: w };
      if (this.m.halted) return { n, stop: "halted" };
      if (stopAfter()) return { n, stop: "done" };
    }
  }

  private snapState() {
    const regions = this.m.memoryRegions().filter((r) => r.writable);
    return { regs: this.m.regs, flags: this.m.flags, mem: regions.map((r) => ({ start: r.start, bytes: r.bytes.slice() })) };
  }

  private diff(before: ReturnType<Session["snapState"]>): void {
    const ch = emptyChanged();
    const now = this.m.regs;
    for (const k of Object.keys(now) as (keyof Registers)[]) if (now[k] !== before.regs[k]) ch.regs.add(k);
    const f = this.m.flags;
    for (const fl of FLAG_NAMES) if (f[fl] !== before.flags[fl]) ch.flags.add(fl);
    const regions = this.m.memoryRegions();
    for (const b of before.mem) {
      const r = regions.find((x) => x.start === b.start);
      if (!r) continue;
      const nb = r.bytes;
      for (let i = 0; i < b.bytes.length; i++) if (nb[i] !== b.bytes[i]) ch.mem.add(b.start + i);
    }
    this.changed = ch;
  }

  private act(kind: StepKind, fn: () => { n: number; stop: ActionInfo["stop"]; watch?: Watch }): ActionInfo {
    const fromEip = this.eip;
    const before = this.snapState();
    const res = fn();
    this.diff(before);
    const info: ActionInfo = { kind, fromEip, steps: res.n, stop: res.stop };
    this.lastAction = info;
    this.status = this.describe(info, res.watch);
    this.touch();
    this.emit("step", { kind, eip: this.eip, fromEip, steps: res.n, stop: res.stop });
    if (this.m.halted && res.n > 0) this.emit(this.m.haltReason === "fault" ? "fault" : "exit", { reason: this.m.haltReason });
    return info;
  }

  private describe(a: ActionInfo, w?: Watch): string {
    const m = this.m;
    const where = () => {
      const nm = this.nameOf(this.eip);
      return h8(this.eip) + (nm ? ` (${nm})` : "");
    };
    if (m.halted && m.haltReason === "fault") return this.last?.explanation ?? `The CPU raised an exception: ${m.fault?.message}.`;
    const lastExp = this.last?.explanation ?? "";
    if (a.kind === "into" || (a.kind === "over" && a.steps <= 1 && a.stop !== "breakpoint")) {
      if (a.steps === 0 && m.halted) return HALT_TEXT[m.haltReason ?? "end"] ?? "The program is finished.";
      if (m.halted && this.last && this.last.instr === null) return HALT_TEXT[m.haltReason ?? "end"];
      if (m.halted && m.haltReason === "ret-empty") return lastExp + " " + HALT_TEXT["ret-empty"];
      return lastExp;
    }
    const steps = `${a.steps} step${a.steps === 1 ? "" : "s"}`;
    switch (a.stop) {
      case "breakpoint":
        return `Breakpoint hit at ${where()} after ${steps}. The instruction there has not run yet.`;
      case "watch":
        return `Hardware breakpoint (write) hit: the instruction just before EIP wrote to ${h8(w?.addr ?? 0)} (${steps}). The debugger stops after the write.`;
      case "trap":
        return `int3 (software breakpoint instruction) reached after ${steps}. Execution paused at ${where()}.`;
      case "limit":
        return `Paused after ${steps} (the simulator's limit per command) at ${where()}. Press the same command again to continue.`;
      case "ret":
        return `Paused on the ret of the current function at ${where()} after ${steps}. Press F8 (step over) once to return to the caller.`;
      case "halted":
        return `${HALT_TEXT[m.haltReason ?? "end"] ?? "The program is finished."} (${steps})`;
      case "done":
        if (a.kind === "over") return `Stepped over the call: the whole function ran (${steps}). EAX = ${h8(m.regs.eax)} is its return value.`;
        if (a.kind === "cursor") return `Ran to the selected line ${where()} (${steps}).`;
        return lastExp;
      case "noop":
        return this.status;
    }
    return lastExp;
  }

  /** F7: run exactly one instruction (enters calls). */
  stepInto(): ActionInfo {
    return this.act("into", () => {
      const before = this.m.steps;
      const r = this.exec1();
      return { n: this.m.steps - before, stop: r.halted ? "halted" : "done" };
    });
  }

  /** F8: like step into, but a call runs completely and stops on the next line. */
  stepOver(): ActionInfo {
    const ins = this.current;
    if (!ins || ins.op !== "call" || this.m.halted) return this.act("over", () => {
      const before = this.m.steps;
      this.exec1();
      return { n: this.m.steps - before, stop: "done" };
    });
    const depth = this.m.callStack.length;
    const ret = ins.addr + ins.size;
    return this.act("over", () => this.loop(() => null, () => this.m.callStack.length <= depth && this.eip === ret, this.limit));
  }

  /** Ctrl+F9: run until the current function is about to execute its ret (stops ON the ret). */
  stepOut(): ActionInfo {
    const depth = this.m.callStack.length;
    const cur = this.current;
    if (cur && cur.op === "ret" && !this.m.halted) {
      this.status = "EIP is already on a ret. Press F8 (or F7) once to return to the caller.";
      this.lastAction = { kind: "out", fromEip: this.eip, steps: 0, stop: "noop" };
      this.touch();
      this.emit("step", { kind: "out", eip: this.eip, fromEip: this.eip, steps: 0, stop: "noop" });
      return this.lastAction;
    }
    return this.act("out", () =>
      this.loop(
        (n) => {
          const c = this.current;
          return n > 0 && c && c.op === "ret" && this.m.callStack.length === depth ? "ret" : null;
        },
        () => false,
        this.limit,
      ),
    );
  }

  /** F9: run until a breakpoint, an exception or the end. */
  run(limit = this.limit): ActionInfo {
    return this.act("run", () => this.loop(() => null, () => false, limit));
  }

  /** F4: run until EIP reaches addr. */
  runTo(addr: number): ActionInfo {
    addr >>>= 0;
    return this.act("cursor", () => this.loop(() => null, () => this.eip === addr, this.limit));
  }

  /** Time travel: undo the last executed instruction. */
  back(): boolean {
    const before = this.snapState();
    const fromEip = this.eip;
    const ok = this.m.stepBack();
    if (!ok) {
      this.status = "Nothing to go back to: this is the start of the program.";
      this.touch();
      return false;
    }
    while (this.trace.length && this.trace[this.trace.length - 1].hist > this.m.history) this.trace.pop();
    this.last = null;
    this.diff(before);
    const ins = this.current;
    this.status = `Went back one step. EIP = ${h8(this.eip)}${ins ? `: "${ins.text}" is next again` : ""}. (Time travel is a teaching extra: real debuggers cannot undo.)`;
    this.lastAction = { kind: "back", fromEip, steps: 1, stop: "done" };
    this.touch();
    this.emit("step", { kind: "back", eip: this.eip, fromEip, steps: 1, stop: "done" });
    return true;
  }

  restart(): void {
    this.m.reset();
    this.trace = [];
    this.last = null;
    this.changed = emptyChanged();
    this.lastAction = { kind: "restart", fromEip: this.eip, steps: 0, stop: "done" };
    this.status = `Restarted. Paused at the entry point ${h8(this.eip)}. Breakpoints are kept.`;
    this.touch();
    this.emit("restart");
  }

  // ---------------------------------------------------------------- editing state
  setReg(name: keyof Registers, value: number): void {
    const old = this.m.regs[name];
    this.m.setReg(name, value >>> 0);
    this.changed = { regs: new Set([name]), flags: new Set(), mem: new Set() };
    this.status = `You changed ${name.toUpperCase()} from ${h8(old)} to ${h8(value)}. The program will continue with the new value.`;
    this.touch();
    this.emit(name === "eip" ? "eip-set" : "reg-edit", { reg: name, value: value >>> 0, old });
  }

  setFlag(name: FlagName, value: 0 | 1): void {
    this.m.setFlags({ [name]: value });
    this.changed = { regs: new Set(), flags: new Set([name]), mem: new Set() };
    const ins = this.current;
    const pred = this.predict(ins);
    this.status = `You set ${name} to ${value}.` + (pred !== undefined && ins ? ` The ${ins.mnemonic} at EIP will now ${pred ? "jump" : "not jump"}.` : "");
    this.touch();
    this.emit("flag-edit", { flag: name, value });
  }

  setEip(addr: number): void {
    this.setReg("eip", addr);
    const ins = this.current;
    this.status = `EIP set to ${h8(addr)} ("Set new origin here"). The next step runs ${ins ? `"${ins.text}"` : "from this address"}. Nothing between the old and the new EIP runs.`;
    this.touch();
  }

  toggleBp(addr: number): void {
    addr >>>= 0;
    if (this.bps.has(addr)) {
      this.bps.delete(addr);
      this.status = `Breakpoint removed at ${h8(addr)}.`;
      this.touch();
      this.emit("breakpoint-removed", { addr });
    } else {
      this.bps.set(addr, true);
      this.status = `Software breakpoint set at ${h8(addr)}. A real debugger writes 0xCC (int3) over the first byte there; the program stops before that instruction runs.`;
      this.touch();
      this.emit("breakpoint-set", { addr });
    }
  }
  setBpEnabled(addr: number, on: boolean): void {
    if (!this.bps.has(addr >>> 0)) return;
    this.bps.set(addr >>> 0, on);
    this.status = `Breakpoint at ${h8(addr)} ${on ? "enabled" : "disabled"}.`;
    this.touch();
    this.emit(on ? "breakpoint-set" : "breakpoint-disabled", { addr });
  }
  addWatch(addr: number, size = 4): void {
    this.watches.push({ addr: addr >>> 0, size, enabled: true });
    this.status = `Hardware breakpoint (write, ${size} bytes) set on ${h8(addr)}. The program stops right after an instruction writes there.`;
    this.touch();
    this.emit("watch-set", { addr, size });
  }
  removeWatch(i: number): void {
    this.watches.splice(i, 1);
    this.touch();
  }
  toggleWatch(i: number): void {
    const w = this.watches[i];
    if (!w) return;
    w.enabled = !w.enabled;
    this.touch();
  }
  gotoDump(addr: number): void {
    this.dumpAddr = addr >>> 0;
    this.touch();
    this.emit("dump-goto", { addr: addr >>> 0 });
  }

  /** Output lines of simulated APIs (prefix "out:" console, "api:" trace). */
  get log(): { kind: "out" | "api"; text: string }[] {
    return this.m.output.map((l) => (l.startsWith("out:") ? { kind: "out" as const, text: l.slice(4) } : { kind: "api" as const, text: l.startsWith("api:") ? l.slice(4) : l }));
  }
}
