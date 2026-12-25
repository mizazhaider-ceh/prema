// Runs small programs on the teaching CPU so lab answers come from the engine, not from hand-typed numbers.
import { assemble, Machine, type Program, type Registers } from "../../engine/x86";

export interface CpuState {
  regs: Registers;
  flags: { CF: number; PF: number; AF: number; ZF: number; SF: number; OF: number };
  /** 32-bit value at an address, or null when unmapped */
  mem: (addr: number) => number | null;
  halted: boolean;
}

function capture(m: Machine): CpuState {
  const regs = { ...m.regs };
  const f = m.flags;
  // the machine is not stepped again after capture, so memory reads see this moment
  return {
    regs,
    flags: { CF: f.CF, PF: f.PF, AF: f.AF, ZF: f.ZF, SF: f.SF, OF: f.OF },
    mem: (addr: number) => {
      try {
        return m.read32(addr);
      } catch {
        return null;
      }
    },
    halted: m.halted,
  };
}

/** Executes the program until the instruction on 1-based source line `line` has run (its first execution). */
export function afterLine(src: string, line: number, opts: { imports?: string[] } = {}): CpuState {
  const p = assemble(src, { imports: opts.imports });
  const m = new Machine(p, { maxSteps: 20000 });
  for (let guard = 0; guard < 20000 && !m.halted; guard++) {
    const ins = m.currentInstr;
    m.step();
    if (ins && ins.line === line) return capture(m);
  }
  throw new Error(`line ${line} never ran`);
}

/** Executes the program before the nth execution (0-based) of the instruction on `line`. */
export function beforeLine(src: string, line: number, nth = 0): CpuState {
  const p = assemble(src);
  const m = new Machine(p, { maxSteps: 20000 });
  let seen = 0;
  for (let guard = 0; guard < 20000 && !m.halted; guard++) {
    const ins = m.currentInstr;
    if (ins && ins.line === line && seen++ === nth) return capture(m);
    m.step();
  }
  throw new Error(`line ${line} never reached`);
}

/** Runs to the end. */
export function runAll(src: string): CpuState & { program: Program; path: number[] } {
  const p = assemble(src);
  const m = new Machine(p, { maxSteps: 20000 });
  const path: number[] = [];
  while (!m.halted) {
    const ins = m.currentInstr;
    if (ins) path.push(ins.addr);
    m.step();
  }
  return { ...capture(m), program: p, path };
}

/** 1-based line number of the first source line that contains `needle` (after trimming comments). */
export function lineOf(src: string, needle: string, nth = 0): number {
  const lines = src.split("\n");
  let n = 0;
  for (let i = 0; i < lines.length; i++) {
    const code = lines[i].split(";")[0];
    if (code.includes(needle) && n++ === nth) return i + 1;
  }
  throw new Error(`no line with ${needle}`);
}
