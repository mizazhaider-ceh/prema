// The MIHx01 teaching CPU: executes assembled Programs with exact IA-32 flag
// semantics, change tracking, history (step back), breakpoints and call stack.

import { Effect, Flags6, explain, hs } from './explain';
import { memText } from './format';
import {
  CpuFault,
  FLAG_NAMES,
  FaultInfo,
  FlagName,
  Instr,
  MemOperand,
  Operand,
  Program,
  REGS,
  RegName,
  Size,
  hex,
  maskOf,
  signExtend,
} from './types';

export const STACK_BASE = 0x00190000;
export const STACK_END = 0x001a0000;
export const DEFAULT_ESP = 0x0019ff80;
export const PAGE = 0x1000;

export type HaltReason = 'end' | 'hlt' | 'ret-empty' | 'fault' | 'max-steps';

export interface ImportResult {
  ret: number;
  /** Bytes of arguments the callee removes (stdcall). Default 0 (cdecl). */
  pop?: number;
  log?: string;
}
export type ImportFn = (m: Machine) => ImportResult;

export interface MachineOptions {
  esp?: number;
  /** Total steps after which the machine halts with 'max-steps'. Default 100000. */
  maxSteps?: number;
  imports?: Record<string, ImportFn>;
  /** Number of steps kept for stepBack(). Default 100000. */
  historyLimit?: number;
}

export interface Registers {
  eax: number;
  ebx: number;
  ecx: number;
  edx: number;
  esi: number;
  edi: number;
  ebp: number;
  esp: number;
  eip: number;
}

export interface FlagsView extends Flags6 {
  DF: 0;
}

export interface RegChange {
  name: keyof Registers;
  before: number;
  after: number;
}
export interface FlagChange {
  name: FlagName;
  before: number;
  after: number;
}
export interface MemChange {
  addr: number;
  size: number;
  before: number;
  after: number;
}

export interface CallFrame {
  callSite: number;
  target: number;
  returnAddress: number;
  /** ESP right after the return address was pushed. */
  esp: number;
  /** Label name of the target, when known. */
  name?: string;
}

export interface StepResult {
  instr: Instr | null;
  changes: { regs: RegChange[]; flags: FlagChange[]; mem: MemChange[] };
  halted: boolean;
  haltReason?: HaltReason;
  fault?: FaultInfo;
  explanation: string;
  /** Flags that this instruction left undefined (Intel: "undefined"). */
  undefinedFlags: FlagName[];
  /** Flags this instruction read while they were undefined. */
  readsUndefined?: FlagName[];
  branch?: { taken: boolean; target: number };
  importCall?: { name: string; ret: number; pop: number; log?: string };
  trap?: 'int3';
  /** Total steps executed after this one. */
  step: number;
}

export interface RunResult {
  steps: number;
  last: StepResult | null;
  halted: boolean;
  haltReason?: HaltReason;
  /** Why run stopped while the machine is not halted. */
  stopReason?: 'breakpoint' | 'trap' | 'limit' | 'returned';
}

export interface MemoryRegion {
  name: 'code' | 'iat' | 'data' | 'stack';
  start: number;
  end: number;
  readable: boolean;
  writable: boolean;
  executable: boolean;
  bytes: Uint8Array;
}

export interface Snapshot {
  r: number[];
  eip: number;
  f: Flags6;
  undef: FlagName[];
  callStack: CallFrame[];
  halted: boolean;
  haltReason?: HaltReason;
  fault?: FaultInfo;
  steps: number;
  mem: { name: string; bytes: Uint8Array }[];
  output: string[];
}

interface HistoryEntry {
  r: number[];
  eip: number;
  f: Flags6;
  undef: FlagName[];
  callStack: CallFrame[];
  halted: boolean;
  haltReason?: HaltReason;
  fault?: FaultInfo;
  steps: number;
  journal: { addr: number; before: number[] }[];
  outputLen: number;
}

const PARITY = new Uint8Array(256);
for (let i = 0; i < 256; i++) {
  let b = i;
  let c = 0;
  while (b) {
    c += b & 1;
    b >>= 1;
  }
  PARITY[i] = c % 2 === 0 ? 1 : 0;
}

const R_EAX = 0;
const R_ECX = 1;
const R_EDX = 2;
const R_ESP = 4;
const R_EBP = 5;

const REG_ORDER: (keyof Registers)[] = ['eax', 'ebx', 'ecx', 'edx', 'esi', 'edi', 'ebp', 'esp', 'eip'];

/** Flags each condition code reads. */
const CC_FLAGS: FlagName[][] = [
  ['OF'], ['OF'], ['CF'], ['CF'], ['ZF'], ['ZF'], ['CF', 'ZF'], ['CF', 'ZF'],
  ['SF'], ['SF'], ['PF'], ['PF'], ['SF', 'OF'], ['SF', 'OF'], ['ZF', 'SF', 'OF'], ['ZF', 'SF', 'OF'],
];

function roundUp(v: number): number {
  return Math.ceil(v / PAGE) * PAGE;
}

export class Machine {
  readonly program: Program;
  readonly options: MachineOptions;
  breakpoints = new Set<number>();
  /** Text written by simulated API functions (their `log`). */
  output: string[] = [];

  private r = new Uint32Array(8);
  private eipV = 0;
  private f: Flags6 = { CF: 0, PF: 0, AF: 0, ZF: 0, SF: 0, OF: 0 };
  private undef = new Set<FlagName>();
  private regions: MemoryRegion[] = [];
  private frames: CallFrame[] = [];
  private haltedV = false;
  private haltReasonV?: HaltReason;
  private faultV?: FaultInfo;
  private stepsV = 0;
  private hist: HistoryEntry[] = [];
  private journal: { addr: number; before: number[] }[] | null = null;
  private memLog: MemChange[] = [];
  private thunks = new Map<number, string>();
  private labelAt = new Map<number, string>();

  // per-step scratch
  private defined: FlagName[] = [];
  private undefNow: FlagName[] = [];
  private readUndef: FlagName[] = [];
  private curDesc: string[] = [];

  constructor(program: Program, opts: MachineOptions = {}) {
    this.program = program;
    this.options = opts;
    for (const imp of program.imports) this.thunks.set(imp.thunk >>> 0, imp.name);
    for (const [name, addr] of program.labels) if (!this.labelAt.has(addr) && !name.includes('.')) this.labelAt.set(addr, name);
    for (const [name, addr] of program.labels) if (!this.labelAt.has(addr)) this.labelAt.set(addr, name);
    this.reset();
  }

  // ------------------------------------------------------------------ state

  reset(): void {
    const p = this.program;
    this.regions = [];
    const codeEndPage = roundUp(Math.max(p.codeEnd, p.codeBase + 1));
    const others = [p.dataBase, p.imports.length ? p.iatBase : Infinity, STACK_BASE].filter((a) => a > p.codeBase);
    const codeLimit = Math.min(codeEndPage, ...others);
    const code = new Uint8Array(Math.max(codeLimit - p.codeBase, p.code.length));
    code.set(p.code);
    this.regions.push({ name: 'code', start: p.codeBase, end: p.codeBase + code.length, readable: true, writable: false, executable: true, bytes: code });
    if (p.imports.length) {
      const iat = new Uint8Array(PAGE);
      p.imports.forEach((imp, i) => {
        const v = imp.thunk >>> 0;
        for (let k = 0; k < 4; k++) iat[i * 4 + k] = (v >>> (8 * k)) & 0xff;
      });
      this.regions.push({ name: 'iat', start: p.iatBase, end: p.iatBase + PAGE, readable: true, writable: false, executable: false, bytes: iat });
    }
    const dataLen = Math.max(PAGE, roundUp(p.data.length));
    const data = new Uint8Array(dataLen);
    data.set(p.data);
    this.regions.push({ name: 'data', start: p.dataBase, end: p.dataBase + dataLen, readable: true, writable: true, executable: false, bytes: data });
    this.regions.push({ name: 'stack', start: STACK_BASE, end: STACK_END, readable: true, writable: true, executable: false, bytes: new Uint8Array(STACK_END - STACK_BASE) });

    this.r.fill(0);
    this.r[R_ESP] = (this.options.esp ?? DEFAULT_ESP) >>> 0;
    this.eipV = p.codeBase;
    this.f = { CF: 0, PF: 0, AF: 0, ZF: 0, SF: 0, OF: 0 };
    this.undef = new Set();
    this.frames = [];
    this.haltedV = false;
    this.haltReasonV = undefined;
    this.faultV = undefined;
    this.stepsV = 0;
    this.hist = [];
    this.output = [];
  }

  get regs(): Registers {
    const r = this.r;
    return { eax: r[0], ecx: r[1], edx: r[2], ebx: r[3], esp: r[4], ebp: r[5], esi: r[6], edi: r[7], eip: this.eipV };
  }

  get flags(): FlagsView {
    return { ...this.f, DF: 0 };
  }

  /** EFLAGS as a 32-bit value (bit 1 and IF are always set, like user mode Windows). */
  get eflags(): number {
    const f = this.f;
    return (f.CF | 2 | (f.PF << 2) | (f.AF << 4) | (f.ZF << 6) | (f.SF << 7) | 0x200 | (f.OF << 11)) >>> 0;
  }

  /** Flags whose current value is undefined (set by an instruction Intel documents as "undefined"). */
  get undefinedFlags(): ReadonlySet<FlagName> {
    return this.undef;
  }

  get callStack(): CallFrame[] {
    return this.frames.map((f) => ({ ...f }));
  }

  get halted(): boolean {
    return this.haltedV;
  }
  get haltReason(): HaltReason | undefined {
    return this.haltReasonV;
  }
  get fault(): FaultInfo | undefined {
    return this.faultV;
  }
  get steps(): number {
    return this.stepsV;
  }
  get history(): number {
    return this.hist.length;
  }
  get canStepBack(): boolean {
    return this.hist.length > 0;
  }

  /** The instruction EIP points at (null at the end of the code or outside the code). */
  get currentInstr(): Instr | null {
    const i = this.program.addrToInstr.get(this.eipV);
    return i === undefined ? null : this.program.instructions[i];
  }

  getReg(name: RegName | 'eip'): number {
    if (name === 'eip') return this.eipV;
    const ri = REGS[name];
    const v = this.r[ri.parent];
    if (ri.size === 4) return v >>> 0;
    if (ri.size === 2) return v & 0xffff;
    return (v >>> ri.shift) & 0xff;
  }

  /** Set a register (for setting up scenarios and tests). Writing AL keeps the upper 24 bits. */
  setReg(name: RegName | 'eip', value: number): void {
    if (name === 'eip') {
      this.eipV = value >>> 0;
      return;
    }
    this.writeReg(name, value);
  }

  setFlags(flags: Partial<Record<FlagName, number | boolean>>): void {
    for (const k of FLAG_NAMES) if (flags[k] !== undefined) {
      this.f[k] = flags[k] ? 1 : 0;
      this.undef.delete(k);
    }
  }

  setEflags(v: number): void {
    this.setFlags({ CF: v & 1, PF: (v >> 2) & 1, AF: (v >> 4) & 1, ZF: (v >> 6) & 1, SF: (v >> 7) & 1, OF: (v >> 11) & 1 });
  }

  memoryRegions(): MemoryRegion[] {
    return this.regions.map((r) => ({ ...r }));
  }

  /** Name of a label at the address, if any. */
  labelFor(addr: number): string | undefined {
    return this.labelAt.get(addr >>> 0);
  }

  // ------------------------------------------------------------------ memory

  private region(addr: number): MemoryRegion | undefined {
    for (const r of this.regions) if (addr >= r.start && addr < r.end) return r;
    return undefined;
  }

  private faultAt(kind: 'read' | 'write', addr: number): never {
    const verb = kind === 'read' ? 'reading' : 'writing';
    // step() fills in the faulting instruction and its address
    throw new CpuFault(kind, addr, `access violation ${verb} ${hex(addr)}`);
  }

  private readN(addr: number, n: number): number {
    addr >>>= 0;
    const reg = this.region(addr);
    if (reg && addr + n <= reg.end) {
      const o = addr - reg.start;
      const b = reg.bytes;
      if (n === 1) return b[o];
      if (n === 2) return b[o] | (b[o + 1] << 8);
      return (b[o] | (b[o + 1] << 8) | (b[o + 2] << 16) | (b[o + 3] << 24)) >>> 0;
    }
    let v = 0;
    for (let i = 0; i < n; i++) {
      const a = (addr + i) >>> 0;
      const rg = this.region(a);
      if (!rg || !rg.readable) this.faultAt('read', a);
      v += (rg as MemoryRegion).bytes[a - (rg as MemoryRegion).start] * 2 ** (8 * i);
    }
    return v >>> 0;
  }

  private writeN(addr: number, n: number, value: number, track: boolean): void {
    addr >>>= 0;
    // check all bytes first (no partial writes)
    for (let i = 0; i < n; i++) {
      const a = (addr + i) >>> 0;
      const rg = this.region(a);
      if (!rg || !rg.writable) this.faultAt('write', a);
    }
    const before: number[] = [];
    for (let i = 0; i < n; i++) {
      const a = (addr + i) >>> 0;
      const rg = this.region(a) as MemoryRegion;
      before.push(rg.bytes[a - rg.start]);
      rg.bytes[a - rg.start] = (value >>> (8 * i)) & 0xff;
    }
    if (track && this.journal) {
      this.journal.push({ addr, before });
      let bv = 0;
      for (let i = 0; i < n; i++) bv += before[i] * 2 ** (8 * i);
      this.memLog.push({ addr, size: n, before: bv >>> 0, after: (n === 4 ? value >>> 0 : value & (n === 2 ? 0xffff : 0xff)) });
    }
  }

  read8(addr: number): number {
    return this.readN(addr, 1);
  }
  read16(addr: number): number {
    return this.readN(addr, 2);
  }
  read32(addr: number): number {
    return this.readN(addr, 4);
  }
  /** Writes from outside the program (scenario setup). Code and IAT stay read-only. */
  write8(addr: number, v: number): void {
    this.writeN(addr, 1, v, false);
  }
  write16(addr: number, v: number): void {
    this.writeN(addr, 2, v, false);
  }
  write32(addr: number, v: number): void {
    this.writeN(addr, 4, v, false);
  }
  writeBytes(addr: number, bytes: ArrayLike<number>): void {
    for (let i = 0; i < bytes.length; i++) this.writeN(addr + i, 1, bytes[i], false);
  }
  readBytes(addr: number, n: number): number[] {
    const out: number[] = [];
    for (let i = 0; i < n; i++) out.push(this.readN(addr + i, 1));
    return out;
  }
  /** Read a zero-terminated ASCII string (at most `max` bytes). */
  readCString(addr: number, max = 4096): string {
    let s = '';
    for (let i = 0; i < max; i++) {
      const b = this.readN(addr + i, 1);
      if (b === 0) break;
      s += String.fromCharCode(b);
    }
    return s;
  }
  /** Stack argument n (0-based) of a stdcall/cdecl function when ESP points at the return address. */
  arg(n: number): number {
    return this.read32(this.r[R_ESP] + 4 + 4 * n);
  }

  // ------------------------------------------------------------------ registers & flags

  private writeReg(name: RegName, value: number): void {
    const ri = REGS[name];
    const p = ri.parent;
    if (ri.size === 4) this.r[p] = value >>> 0;
    else if (ri.size === 2) this.r[p] = ((this.r[p] & 0xffff0000) | (value & 0xffff)) >>> 0;
    else if (ri.shift === 0) this.r[p] = ((this.r[p] & 0xffffff00) | (value & 0xff)) >>> 0;
    else this.r[p] = ((this.r[p] & 0xffff00ff) | ((value & 0xff) << 8)) >>> 0;
  }

  private setF(name: FlagName, v: number | boolean): void {
    this.f[name] = v ? 1 : 0;
    this.defined.push(name);
  }

  private undefF(name: FlagName, v?: number | boolean): void {
    if (v !== undefined) this.f[name] = v ? 1 : 0;
    this.undefNow.push(name);
  }

  private readF(name: FlagName): number {
    if (this.undef.has(name) && !this.readUndef.includes(name)) this.readUndef.push(name);
    return this.f[name];
  }

  private szp(res: number, size: Size): void {
    this.setF('ZF', (res & maskOf(size)) === 0);
    this.setF('SF', (res >>> (size * 8 - 1)) & 1);
    this.setF('PF', PARITY[res & 0xff]);
  }

  private cond(cc: number): boolean {
    for (const f of CC_FLAGS[cc]) this.readF(f);
    const f = this.f;
    let v: boolean;
    switch (cc >> 1) {
      case 0: v = f.OF === 1; break;
      case 1: v = f.CF === 1; break;
      case 2: v = f.ZF === 1; break;
      case 3: v = f.CF === 1 || f.ZF === 1; break;
      case 4: v = f.SF === 1; break;
      case 5: v = f.PF === 1; break;
      case 6: v = f.SF !== f.OF; break;
      default: v = f.ZF === 1 || f.SF !== f.OF; break;
    }
    return cc & 1 ? !v : v;
  }

  private flagsText(cc: number): string {
    return CC_FLAGS[cc].map((n) => `${n}=${this.f[n]}`).join(', ');
  }

  // ------------------------------------------------------------------ operands

  ea(m: MemOperand): number {
    let a = m.disp | 0;
    if (m.base) a += this.r[REGS[m.base].code];
    if (m.index) a += this.r[REGS[m.index].code] * m.scale;
    return a >>> 0;
  }

  private rd(op: Operand, size: Size): number {
    switch (op.kind) {
      case 'reg':
        return this.getReg(op.reg);
      case 'imm':
        return op.value >>> 0;
      case 'mem':
        return this.readN(this.ea(op), size);
      default:
        throw new Error('internal: cannot read operand');
    }
  }

  /** A memory operand with its address computed now (no registers). */
  private fix(op: Operand): Operand {
    if (op.kind !== 'mem') return op;
    return { kind: 'mem', size: op.size, scale: 1, disp: this.ea(op) | 0 };
  }

  private wr(op: Operand, size: Size, v: number): void {
    if (op.kind === 'reg') this.writeReg(op.reg, v);
    else if (op.kind === 'mem') this.writeN(this.ea(op), size, v, true);
    else throw new Error('internal: cannot write operand');
  }

  /** Describes an operand for explanations, e.g. "EAX" or "the dword at 0x0019FF7C ([ebp-0x4])". */
  private desc(op: Operand): string {
    if (op.kind === 'reg') return op.reg.toUpperCase();
    if (op.kind === 'imm') return hs(op.value);
    if (op.kind === 'mem') {
      const what = op.size === 1 ? 'byte' : op.size === 2 ? 'word' : 'dword';
      return `the ${what} at ${hex(this.ea(op))} (${memText(op, true, false)})`;
    }
    return '';
  }

  private push(v: number, size: Size): void {
    const esp = (this.r[R_ESP] - size) >>> 0;
    this.writeN(esp, size, v, true);
    this.r[R_ESP] = esp;
  }

  private pop(size: Size): number {
    const esp = this.r[R_ESP];
    const v = this.readN(esp, size);
    this.r[R_ESP] = (esp + size) >>> 0;
    return v;
  }

  // ------------------------------------------------------------------ arithmetic cores

  private add(a: number, b: number, c: number, size: Size): number {
    const m = maskOf(size);
    const full = a + b + c;
    const res = (full >>> 0) & m;
    const r = res >>> 0;
    const sign = 2 ** (size * 8 - 1);
    this.setF('CF', full > m);
    this.setF('OF', ((a ^ r) & (b ^ r) & sign) !== 0);
    this.setF('AF', ((a ^ b ^ r) & 0x10) !== 0);
    this.szp(r, size);
    return r;
  }

  private sub(a: number, b: number, c: number, size: Size): number {
    const m = maskOf(size);
    const r = ((a - b - c) >>> 0) & m;
    const res = r >>> 0;
    const sign = 2 ** (size * 8 - 1);
    this.setF('CF', a < b + c);
    this.setF('OF', ((a ^ b) & (a ^ res) & sign) !== 0);
    this.setF('AF', ((a ^ b ^ res) & 0x10) !== 0);
    this.szp(res, size);
    return res;
  }

  private logic(res: number, size: Size): number {
    const r = (res & maskOf(size)) >>> 0;
    this.setF('CF', 0);
    this.setF('OF', 0);
    this.undefF('AF', 0);
    this.szp(r, size);
    return r;
  }

  // ------------------------------------------------------------------ execution

  private exec(ins: Instr): Effect {
    const ops = ins.operands;
    const [a, b, c] = ops;
    const size = (ins.opSize || 4) as Size;
    const next = (ins.addr + ins.size) >>> 0;
    // describe operands before anything changes (addresses use the old registers)
    const D = ops.map((o) => this.desc(o));
    this.curDesc = D;
    this.eipV = next;
    switch (ins.op) {
      case 'mov': {
        const v = this.rd(b, size);
        this.wr(a, size, v);
        return { kind: 'mov', dstIsMem: a.kind === 'mem', dst: D[0], src: b.kind === 'imm' ? hs(v) : `${D[1]}${b.kind === 'mem' ? ` = ${hex(v, size * 2)}` : ` (${hex(v, size * 2)})`}`, value: v, size };
      }
      case 'movzx':
      case 'movsx': {
        const ss = (b as { size: Size }).size;
        const sv = this.rd(b, ss);
        const v = ins.op === 'movzx' ? sv : (signExtend(sv, ss) & maskOf(size)) >>> 0;
        this.wr(a, size, v);
        return { kind: 'movx', signed: ins.op === 'movsx', dst: D[0], src: D[1], srcValue: sv, value: v, srcSize: ss, size };
      }
      case 'lea': {
        const m = b as MemOperand;
        const v = (this.ea(m) & maskOf(size)) >>> 0;
        this.wr(a, size, v);
        return { kind: 'lea', dst: D[0], expr: memText(m, true, false), value: v };
      }
      case 'xchg': {
        // resolve memory addresses once: writing a register must not move the memory operand
        const fa = this.fix(a);
        const fb = this.fix(b);
        const va = this.rd(fa, size);
        const vb = this.rd(fb, size);
        this.wr(fa, size, vb);
        this.wr(fb, size, va);
        return { kind: 'xchg', a: D[0], b: D[1], va, vb, size };
      }
      case 'add':
      case 'adc':
      case 'sub':
      case 'sbb':
      case 'cmp':
      case 'and':
      case 'or':
      case 'xor':
      case 'test': {
        const va = this.rd(a, size);
        const vb = this.rd(b, size);
        let res: number;
        let carryIn: number | undefined;
        switch (ins.op) {
          case 'add': res = this.add(va, vb, 0, size); break;
          case 'adc': carryIn = this.readF('CF'); res = this.add(va, vb, carryIn, size); break;
          case 'sub': case 'cmp': res = this.sub(va, vb, 0, size); break;
          case 'sbb': carryIn = this.readF('CF'); res = this.sub(va, vb, carryIn, size); break;
          case 'and': case 'test': res = this.logic(va & vb, size); break;
          case 'or': res = this.logic(va | vb, size); break;
          default: res = this.logic(va ^ vb, size); break;
        }
        if (ins.op !== 'cmp' && ins.op !== 'test') this.wr(a, size, res);
        const sameReg = a.kind === 'reg' && b.kind === 'reg' && a.reg === b.reg;
        return { kind: 'alu', op: ins.op, dst: D[0], src: sameReg ? D[0] : D[1], a: va, b: vb, res, size, carryIn, srcImm: b.kind === 'imm' };
      }
      case 'inc':
      case 'dec': {
        const va = this.rd(a, size);
        const cf = this.f.CF;
        const res = ins.op === 'inc' ? this.add(va, 1, 0, size) : this.sub(va, 1, 0, size);
        // inc/dec do not touch CF
        this.f.CF = cf;
        this.defined = this.defined.filter((x) => x !== 'CF');
        this.wr(a, size, res);
        return { kind: 'incdec', op: ins.op, dst: D[0], a: va, res, size };
      }
      case 'neg': {
        const va = this.rd(a, size);
        const res = this.sub(0, va, 0, size);
        this.wr(a, size, res);
        return { kind: 'neg', dst: D[0], a: va, res, size };
      }
      case 'not': {
        const va = this.rd(a, size);
        const res = (~va & maskOf(size)) >>> 0;
        this.wr(a, size, res);
        return { kind: 'not', dst: D[0], a: va, res, size };
      }
      case 'shl':
      case 'shr':
      case 'sar':
      case 'rol':
      case 'ror':
      case 'rcl':
      case 'rcr':
        return this.shift(ins, a, b, size);
      case 'mul':
        return this.mul1(a, size, false);
      case 'imul':
        if (ops.length === 1) return this.mul1(a, size, true);
        return this.imulN(ins, a, ops.length === 2 ? a : b, ops.length === 2 ? b : c, size);
      case 'div':
      case 'idiv':
        return this.divide(ins, a, size, ins.op === 'idiv');
      case 'cdq': {
        const from = this.r[R_EAX];
        const v = from & 0x80000000 ? 0xffffffff : 0;
        this.r[R_EDX] = v;
        return { kind: 'cdq', op: 'cdq', value: v, from };
      }
      case 'cwd': {
        const from = this.getReg('ax');
        const v = from & 0x8000 ? 0xffff : 0;
        this.writeReg('dx', v);
        return { kind: 'cdq', op: 'cwd', value: v, from };
      }
      case 'cwde': {
        const from = this.getReg('ax');
        const v = signExtend(from, 2) >>> 0;
        this.r[R_EAX] = v;
        return { kind: 'cdq', op: 'cwde', value: v, from };
      }
      case 'cbw': {
        const from = this.getReg('al');
        const v = signExtend(from, 1) & 0xffff;
        this.writeReg('ax', v);
        return { kind: 'cdq', op: 'cbw', value: v, from };
      }
      case 'push': {
        const espBefore = this.r[R_ESP];
        const v = this.rd(a, size);
        this.push(v, size);
        return { kind: 'push', value: v, src: a.kind === 'imm' ? hs(v) : D[0], espBefore, espAfter: this.r[R_ESP], size };
      }
      case 'pop': {
        const espBefore = this.r[R_ESP];
        const v = this.pop(size);
        this.wr(a, size, v);
        return { kind: 'pop', value: v, dst: this.desc(a), espBefore, espAfter: this.r[R_ESP], size };
      }
      case 'call': {
        const target = this.branchTarget(a);
        this.push(next, 4);
        const name = this.nameFor(a, target);
        this.frames.push({ callSite: ins.addr, target, returnAddress: next, esp: this.r[R_ESP], name });
        this.eipV = target;
        return { kind: 'call', target, name, ret: next, espAfter: this.r[R_ESP] };
      }
      case 'ret': {
        if (this.frames.length === 0) {
          this.eipV = ins.addr;
          return { kind: 'ret-empty' };
        }
        const to = this.pop(4);
        const extra = a && a.kind === 'imm' ? a.value : 0;
        this.r[R_ESP] = (this.r[R_ESP] + extra) >>> 0;
        this.popFrame(to, true);
        this.eipV = to;
        return { kind: 'ret', to, extra, espAfter: this.r[R_ESP] };
      }
      case 'jmp': {
        const target = this.branchTarget(a);
        this.eipV = target;
        return { kind: 'jmp', target, name: this.nameFor(a, target) };
      }
      case 'jcc': {
        const target = (a as { addr: number }).addr;
        const taken = this.cond(ins.cc as number);
        if (taken) this.eipV = target;
        return { kind: 'jcc', cc: ins.cc as number, mnemonic: ins.mnemonic, taken, target, name: this.nameFor(a, target), flagsText: this.flagsText(ins.cc as number) };
      }
      case 'loop': {
        const target = (a as { addr: number }).addr;
        const ecx = (this.r[R_ECX] - 1) >>> 0;
        this.r[R_ECX] = ecx;
        const taken = ecx !== 0;
        if (taken) this.eipV = target;
        return { kind: 'loop', ecx, taken, target, name: this.nameFor(a, target) };
      }
      case 'jecxz': {
        const target = (a as { addr: number }).addr;
        const ecx = this.r[R_ECX];
        const taken = ecx === 0;
        if (taken) this.eipV = target;
        return { kind: 'jecxz', ecx, taken, target, name: this.nameFor(a, target) };
      }
      case 'setcc': {
        const v = this.cond(ins.cc as number) ? 1 : 0;
        this.wr(a, 1, v);
        return { kind: 'setcc', cc: ins.cc as number, mnemonic: ins.mnemonic, dst: D[0], value: v, flagsText: this.flagsText(ins.cc as number) };
      }
      case 'leave': {
        this.r[R_ESP] = this.r[R_EBP];
        const v = this.pop(4);
        this.r[R_EBP] = v;
        return { kind: 'leave', esp: this.r[R_ESP], ebp: v };
      }
      case 'clc':
        this.setF('CF', 0);
        return { kind: 'flag', op: 'clc', cf: 0 };
      case 'stc':
        this.setF('CF', 1);
        return { kind: 'flag', op: 'stc', cf: 1 };
      case 'cmc':
        this.setF('CF', this.readF('CF') ^ 1);
        return { kind: 'flag', op: 'cmc', cf: this.f.CF };
      case 'nop':
        return { kind: 'nop' };
      case 'hlt':
        return { kind: 'hlt' };
      case 'int3':
      case 'int':
        return { kind: 'int3' };
    }
    throw new Error(`internal: no implementation for ${ins.op}`);
  }

  private nameFor(op: Operand, target: number): string | undefined {
    if (op.kind === 'target' && op.label) return op.label;
    if (op.kind === 'import') return op.name;
    const t = this.thunks.get(target);
    if (t) return t;
    return this.labelAt.get(target);
  }

  private branchTarget(op: Operand): number {
    if (op.kind === 'target') return op.addr >>> 0;
    if (op.kind === 'import') return this.readN(op.slot, 4);
    return this.rd(op, 4);
  }

  private popFrame(returnAddress: number, isRet: boolean): void {
    for (let i = this.frames.length - 1; i >= 0; i--) {
      if (this.frames[i].returnAddress === returnAddress) {
        this.frames.length = i;
        return;
      }
    }
    if (isRet) this.frames.pop();
  }

  private shift(ins: Instr, a: Operand, b: Operand, size: Size): Effect {
    const bits = size * 8;
    const m = maskOf(size);
    const raw = this.rd(b, 1);
    const count = raw & 0x1f;
    const va = this.rd(a, size);
    const msb = (v: number): number => (v >>> (bits - 1)) & 1;
    const eff: Effect = { kind: 'shift', op: ins.op, dst: this.curDesc[0], a: va, count, res: va, size };
    if (count === 0) return eff;
    let res = va;
    switch (ins.op) {
      case 'shl': {
        res = count >= bits ? 0 : ((va * 2 ** count) % 2 ** bits) >>> 0;
        const cf = count > bits ? 0 : (va >>> (bits - count)) & 1;
        if (count >= bits) this.undefF('CF', cf);
        else this.setF('CF', cf);
        if (count === 1) this.setF('OF', msb(res) ^ cf);
        else this.undefF('OF', msb(res) ^ cf);
        this.undefF('AF', 0);
        this.szp(res, size);
        break;
      }
      case 'shr': {
        res = count >= bits ? 0 : va >>> count;
        const cf = count > bits ? 0 : (va >>> (count - 1)) & 1;
        if (count >= bits) this.undefF('CF', cf);
        else this.setF('CF', cf);
        if (count === 1) this.setF('OF', msb(va));
        else this.undefF('OF', msb(va));
        this.undefF('AF', 0);
        this.szp(res, size);
        break;
      }
      case 'sar': {
        const s = signExtend(va, size);
        res = count >= bits ? (s < 0 ? m : 0) : (s >> count) & m;
        res >>>= 0;
        const cf = count >= bits ? (s < 0 ? 1 : 0) : (s >> (count - 1)) & 1;
        if (count >= bits) this.undefF('CF', cf);
        else this.setF('CF', cf);
        if (count === 1) this.setF('OF', 0);
        else this.undefF('OF', 0);
        this.undefF('AF', 0);
        this.szp(res, size);
        break;
      }
      case 'rol':
      case 'ror': {
        const n = count % bits;
        if (ins.op === 'rol') res = n === 0 ? va : (((va << n) | (va >>> (bits - n))) & m) >>> 0;
        else res = n === 0 ? va : (((va >>> n) | (va << (bits - n))) & m) >>> 0;
        const cf = ins.op === 'rol' ? res & 1 : msb(res);
        this.setF('CF', cf);
        const of = ins.op === 'rol' ? msb(res) ^ cf : msb(res) ^ ((res >>> (bits - 2)) & 1);
        if (count === 1) this.setF('OF', of);
        else this.undefF('OF', of);
        break;
      }
      case 'rcl':
      case 'rcr': {
        const n = size === 4 ? count : count % (bits + 1);
        let cf = this.readF('CF');
        let v = va;
        let of = 0;
        if (ins.op === 'rcr') of = msb(v) ^ cf;
        for (let i = 0; i < n; i++) {
          if (ins.op === 'rcl') {
            const t = msb(v);
            v = (((v << 1) | cf) & m) >>> 0;
            cf = t;
          } else {
            const t = v & 1;
            v = ((v >>> 1) | (cf << (bits - 1))) >>> 0;
            v = (v & m) >>> 0;
            cf = t;
          }
        }
        res = v;
        if (ins.op === 'rcl') of = msb(res) ^ cf;
        this.setF('CF', cf);
        if (count === 1) this.setF('OF', of);
        else this.undefF('OF', of);
        break;
      }
    }
    this.wr(a, size, res);
    return { ...eff, res };
  }

  private mul1(src: Operand, size: Size, signed: boolean): Effect {
    const vb = this.rd(src, size);
    let lo: number;
    let hi: number;
    let a: number;
    if (size === 1) {
      a = this.getReg('al');
      const p = signed ? signExtend(a, 1) * signExtend(vb, 1) : a * vb;
      const p16 = p & 0xffff;
      this.writeReg('ax', p16);
      lo = p16 & 0xff;
      hi = p16 >>> 8;
      const over = signed ? signExtend(p16, 2) !== signExtend(lo, 1) : hi !== 0;
      this.setF('CF', over);
      this.setF('OF', over);
    } else if (size === 2) {
      a = this.getReg('ax');
      const p = signed ? signExtend(a, 2) * signExtend(vb, 2) : a * vb;
      const p32 = p >>> 0;
      lo = p32 & 0xffff;
      hi = p32 >>> 16;
      this.writeReg('ax', lo);
      this.writeReg('dx', hi);
      const over = signed ? (p32 | 0) !== signExtend(lo, 2) : hi !== 0;
      this.setF('CF', over);
      this.setF('OF', over);
    } else {
      a = this.r[R_EAX];
      const p = signed ? BigInt(a | 0) * BigInt(vb | 0) : BigInt(a) * BigInt(vb);
      const u = BigInt.asUintN(64, p);
      lo = Number(u & 0xffffffffn) >>> 0;
      hi = Number(u >> 32n) >>> 0;
      this.r[R_EAX] = lo;
      this.r[R_EDX] = hi;
      const over = signed ? BigInt.asIntN(64, p) !== BigInt(lo | 0) : hi !== 0;
      this.setF('CF', over);
      this.setF('OF', over);
    }
    for (const fl of ['SF', 'ZF', 'AF', 'PF'] as FlagName[]) this.undefF(fl);
    return { kind: 'mul', signed, src: this.curDesc[0], a, b: vb, hi, lo, size };
  }

  private imulN(ins: Instr, dst: Operand, src: Operand, immOrSrc: Operand, size: Size): Effect {
    const va = this.rd(src, size);
    const vb = this.rd(immOrSrc, size);
    const full = BigInt(signExtend(va, size)) * BigInt(signExtend(vb, size));
    const res = Number(BigInt.asUintN(size * 8, full));
    const over = BigInt(signExtend(res, size)) !== full;
    this.setF('CF', over);
    this.setF('OF', over);
    for (const fl of ['SF', 'ZF', 'AF', 'PF'] as FlagName[]) this.undefF(fl);
    this.wr(dst, size, res);
    return {
      kind: 'imul',
      dst: this.curDesc[0],
      a: va,
      b: vb,
      res,
      size,
      srcText: ins.operands.length === 2 ? this.curDesc[0] : this.curDesc[1],
      immText: immOrSrc.kind === 'imm' ? hs(vb) : `${ins.operands.length === 2 ? this.curDesc[1] : this.curDesc[2]} (${hex(vb, size * 2)})`,
    };
  }

  private divide(ins: Instr, src: Operand, size: Size, signed: boolean): Effect {
    const d = this.rd(src, size);
    const de = (msg: string): never => {
      throw new CpuFault('divide', 0, `divide error: ${msg}`, ins.addr, ins);
    };
    if (d === 0) de('division by zero');
    let hiIn: number;
    let loIn: number;
    let q: number;
    let r: number;
    if (size === 4) {
      hiIn = this.r[R_EDX];
      loIn = this.r[R_EAX];
      const dividend = (BigInt(hiIn) << 32n) | BigInt(loIn);
      if (signed) {
        const n = BigInt.asIntN(64, dividend);
        const dv = BigInt(d | 0);
        const qq = n / dv;
        if (qq > 0x7fffffffn || qq < -0x80000000n) de('the quotient does not fit in EAX');
        q = Number(BigInt.asUintN(32, qq));
        r = Number(BigInt.asUintN(32, n % dv));
      } else {
        const qq = dividend / BigInt(d);
        if (qq > 0xffffffffn) de('the quotient does not fit in EAX');
        q = Number(qq);
        r = Number(dividend % BigInt(d));
      }
      this.r[R_EAX] = q >>> 0;
      this.r[R_EDX] = r >>> 0;
    } else {
      const bits = size * 8;
      if (size === 2) {
        hiIn = this.getReg('dx');
        loIn = this.getReg('ax');
      } else {
        hiIn = this.getReg('ah');
        loIn = this.getReg('ax');
      }
      const raw = size === 2 ? hiIn * 65536 + loIn : loIn;
      const m = maskOf(size);
      if (signed) {
        const n = size === 2 ? raw | 0 : signExtend(raw, 2);
        const dv = signExtend(d, size);
        const qq = Math.trunc(n / dv);
        const lim = 2 ** (bits - 1);
        if (qq >= lim || qq < -lim) de(`the quotient does not fit in ${size === 1 ? 'AL' : 'AX'}`);
        q = qq & m;
        r = (n - qq * dv) & m;
      } else {
        const qq = Math.floor(raw / d);
        if (qq > m) de(`the quotient does not fit in ${size === 1 ? 'AL' : 'AX'}`);
        q = qq;
        r = raw % d;
      }
      if (size === 1) this.writeReg('ax', ((r & 0xff) << 8) | (q & 0xff));
      else {
        this.writeReg('ax', q);
        this.writeReg('dx', r);
      }
    }
    for (const fl of FLAG_NAMES) this.undefF(fl);
    return { kind: 'div', signed, src: this.curDesc[0], dividendHi: hiIn, dividendLo: loIn, divisor: d, q: q >>> 0, r: r >>> 0, size };
  }

  // ------------------------------------------------------------------ stepping

  private saveEntry(): HistoryEntry {
    return {
      r: Array.from(this.r),
      eip: this.eipV,
      f: { ...this.f },
      undef: [...this.undef],
      callStack: this.frames.map((f) => ({ ...f })),
      halted: this.haltedV,
      haltReason: this.haltReasonV,
      fault: this.faultV,
      steps: this.stepsV,
      journal: [],
      outputLen: this.output.length,
    };
  }

  private restoreEntry(h: HistoryEntry): void {
    for (let i = h.journal.length - 1; i >= 0; i--) {
      const j = h.journal[i];
      for (let k = 0; k < j.before.length; k++) {
        const a = (j.addr + k) >>> 0;
        const rg = this.region(a) as MemoryRegion;
        rg.bytes[a - rg.start] = j.before[k];
      }
    }
    this.r.set(h.r);
    this.eipV = h.eip;
    this.f = { ...h.f };
    this.undef = new Set(h.undef);
    this.frames = h.callStack.map((f) => ({ ...f }));
    this.haltedV = h.halted;
    this.haltReasonV = h.haltReason;
    this.faultV = h.fault;
    this.stepsV = h.steps;
    this.output.length = h.outputLen;
  }

  private haltedResult(): StepResult {
    const why: Record<HaltReason, string> = {
      end: 'The program has finished (EIP reached the end of the code).',
      hlt: 'The program has finished (hlt).',
      'ret-empty': 'The program has finished (ret with an empty call stack).',
      fault: `The program crashed: ${this.faultV?.message ?? 'fault'}.`,
      'max-steps': 'The step limit was reached, so the simulation stopped (is there an endless loop?).',
    };
    return {
      instr: this.currentInstr,
      changes: { regs: [], flags: [], mem: [] },
      halted: true,
      haltReason: this.haltReasonV,
      fault: this.faultV,
      explanation: why[this.haltReasonV ?? 'end'],
      undefinedFlags: [],
      step: this.stepsV,
    };
  }

  /** Execute one instruction. */
  step(): StepResult {
    if (this.haltedV) return this.haltedResult();
    const maxSteps = this.options.maxSteps ?? 100000;
    if (this.stepsV >= maxSteps) {
      this.hist.push(this.saveEntry());
      this.haltedV = true;
      this.haltReasonV = 'max-steps';
      return this.haltedResult();
    }
    const entry = this.saveEntry();
    const p = this.program;
    if (this.eipV === p.codeEnd && !p.addrToInstr.has(this.eipV)) {
      this.pushHistory(entry);
      this.haltedV = true;
      this.haltReasonV = 'end';
      const res = this.haltedResult();
      res.explanation = explain({ kind: 'end' }, null, this.f);
      return res;
    }
    const idx = p.addrToInstr.get(this.eipV);
    this.journal = entry.journal;
    this.memLog = [];
    this.defined = [];
    this.undefNow = [];
    this.readUndef = [];
    const fBefore = { ...this.f };
    let ins: Instr | null = null;
    let effect: Effect;
    let importCall: StepResult['importCall'];
    try {
      if (idx === undefined) {
        const inCode = this.eipV >= p.codeBase && this.eipV < p.codeEnd;
        throw new CpuFault(
          'execute',
          this.eipV,
          inCode
            ? `access violation executing ${hex(this.eipV)} (it is in the middle of an instruction)`
            : `access violation executing ${hex(this.eipV)}`,
          this.eipV,
        );
      }
      ins = p.instructions[idx];
      effect = this.exec(ins);
      if (effect.kind === 'ret-empty') {
        this.journal = null;
        this.pushHistory(entry);
        this.haltedV = true;
        this.haltReasonV = 'ret-empty';
        return {
          instr: ins,
          changes: { regs: [], flags: [], mem: [] },
          halted: true,
          haltReason: 'ret-empty',
          explanation: explain(effect, ins, this.f),
          undefinedFlags: [],
          step: this.stepsV,
        };
      }
      // arrived at a simulated API function?
      const imp = this.thunks.get(this.eipV);
      if (imp !== undefined) {
        importCall = this.runImport(imp, ins);
        effect = { kind: 'import', name: imp, ret: importCall.ret, pop: importCall.pop, log: importCall.log, retAddr: this.eipV };
      }
    } catch (e) {
      if (!(e instanceof CpuFault)) throw e;
      // precise fault: undo everything this instruction did
      this.restoreEntry({ ...entry, journal: [...(this.journal ?? [])] });
      this.journal = null;
      entry.journal = [];
      if (ins) e.instr = ins;
      if (ins) e.eip = ins.addr;
      const info = e.info();
      this.pushHistory(entry);
      this.haltedV = true;
      this.haltReasonV = 'fault';
      this.faultV = info;
      return {
        instr: ins,
        changes: { regs: [], flags: [], mem: [] },
        halted: true,
        haltReason: 'fault',
        fault: info,
        explanation: `The CPU raised an exception: ${info.message}${ins ? ` while running "${ins.text}"` : ''}. A real program would crash here.`,
        undefinedFlags: [],
        step: this.stepsV,
      };
    }
    this.journal = null;
    for (const fl of this.defined) this.undef.delete(fl);
    for (const fl of this.undefNow) this.undef.add(fl);
    this.stepsV++;
    this.pushHistory(entry);

    // changes
    const before = entry.r;
    const now = this.regs;
    const regChanges: RegChange[] = [];
    const idxOf: Record<string, number> = { eax: 0, ecx: 1, edx: 2, ebx: 3, esp: 4, ebp: 5, esi: 6, edi: 7 };
    for (const name of REG_ORDER) {
      const b = name === 'eip' ? entry.eip : before[idxOf[name]];
      const a = now[name];
      if (a !== b) regChanges.push({ name, before: b, after: a });
    }
    const flagChanges: FlagChange[] = [];
    for (const fl of FLAG_NAMES) if (fBefore[fl] !== this.f[fl]) flagChanges.push({ name: fl, before: fBefore[fl], after: this.f[fl] });

    const res: StepResult = {
      instr: ins,
      changes: { regs: regChanges, flags: flagChanges, mem: this.memLog },
      halted: false,
      explanation: explain(effect, ins, this.f),
      undefinedFlags: [...new Set(this.undefNow)],
      step: this.stepsV,
    };
    if (this.readUndef.length) {
      res.readsUndefined = [...this.readUndef];
      res.explanation += ` Warning: this instruction used ${this.readUndef.join(', ')} while ${this.readUndef.length > 1 ? 'they were' : 'it was'} undefined, so a real CPU may behave differently.`;
    }
    if (effect.kind === 'jcc' || effect.kind === 'loop' || effect.kind === 'jecxz') res.branch = { taken: effect.taken, target: effect.target };
    if (importCall) res.importCall = importCall;
    if (effect.kind === 'int3') res.trap = 'int3';
    if (effect.kind === 'hlt') {
      this.haltedV = true;
      this.haltReasonV = 'hlt';
    } else if (this.eipV === p.codeEnd && !p.addrToInstr.has(this.eipV)) {
      this.haltedV = true;
      this.haltReasonV = 'end';
    }
    if (this.haltedV) {
      res.halted = true;
      res.haltReason = this.haltReasonV;
      if (this.haltReasonV === 'end') res.explanation += ' EIP reached the end of the code, so the program is finished.';
    }
    return res;
  }

  private runImport(name: string, ins: Instr): { name: string; ret: number; pop: number; log?: string } {
    const fn = this.options.imports?.[name];
    if (!fn) throw new CpuFault('import', this.eipV, `call to ${name}: there is no simulated implementation of this API`, ins.addr, ins);
    const out = fn(this);
    const pop = out.pop ?? 0;
    const retAddr = this.read32(this.r[R_ESP]);
    this.r[R_ESP] = (this.r[R_ESP] + 4 + pop) >>> 0;
    this.r[R_EAX] = out.ret >>> 0;
    this.popFrame(retAddr, false);
    this.eipV = retAddr;
    if (out.log !== undefined) this.output.push(out.log);
    const r: { name: string; ret: number; pop: number; log?: string } = { name, ret: out.ret >>> 0, pop };
    if (out.log !== undefined) r.log = out.log;
    return r;
  }

  private pushHistory(e: HistoryEntry): void {
    this.hist.push(e);
    const lim = this.options.historyLimit ?? 100000;
    if (this.hist.length > lim) this.hist.splice(0, this.hist.length - lim);
  }

  /** Undo the last step. Returns false when there is nothing to undo. */
  stepBack(): boolean {
    const h = this.hist.pop();
    if (!h) return false;
    this.restoreEntry(h);
    return true;
  }

  /** Run up to maxSteps instructions, stopping at halt or int3. */
  run(maxSteps = 100000): RunResult {
    let last: StepResult | null = null;
    let n = 0;
    while (!this.haltedV && n < maxSteps) {
      last = this.step();
      n++;
      if (last.trap) return this.runResult(n, last, 'trap');
    }
    return this.runResult(n, last, this.haltedV ? undefined : 'limit');
  }

  /** Continue until an instruction with a breakpoint is about to run (the current one is not checked). */
  runUntilBreak(maxSteps = 100000): RunResult {
    let last: StepResult | null = null;
    let n = 0;
    while (!this.haltedV && n < maxSteps) {
      if (n > 0 && this.breakpoints.has(this.eipV)) return this.runResult(n, last, 'breakpoint');
      last = this.step();
      n++;
      if (last.trap) return this.runResult(n, last, 'trap');
    }
    return this.runResult(n, last, this.haltedV ? undefined : 'limit');
  }

  /** Like step(), but a call runs until it returns (or a breakpoint / halt). */
  stepOver(maxSteps = 100000): RunResult {
    const ins = this.currentInstr;
    if (this.haltedV || !ins || ins.op !== 'call') {
      const r = this.step();
      return this.runResult(1, r, undefined);
    }
    const depth = this.frames.length;
    const retAddr = ins.addr + ins.size;
    let last = this.step();
    let n = 1;
    while (!this.haltedV && n < maxSteps) {
      if (this.frames.length <= depth && this.eipV === retAddr) return this.runResult(n, last, 'returned');
      if (this.breakpoints.has(this.eipV)) return this.runResult(n, last, 'breakpoint');
      last = this.step();
      n++;
      if (last.trap) return this.runResult(n, last, 'trap');
    }
    if (!this.haltedV && this.frames.length <= depth && this.eipV === retAddr) return this.runResult(n, last, 'returned');
    return this.runResult(n, last, this.haltedV ? undefined : 'limit');
  }

  /** Run until the current function returns to its caller. */
  stepOut(maxSteps = 100000): RunResult {
    const depth = this.frames.length;
    let last: StepResult | null = null;
    let n = 0;
    while (!this.haltedV && n < maxSteps) {
      if (n > 0 && this.breakpoints.has(this.eipV)) return this.runResult(n, last, 'breakpoint');
      last = this.step();
      n++;
      if (last.trap) return this.runResult(n, last, 'trap');
      if (depth > 0 && this.frames.length < depth) return this.runResult(n, last, 'returned');
    }
    return this.runResult(n, last, this.haltedV ? undefined : 'limit');
  }

  private runResult(steps: number, last: StepResult | null, stop: RunResult['stopReason']): RunResult {
    const r: RunResult = { steps, last, halted: this.haltedV };
    if (this.haltReasonV) r.haltReason = this.haltReasonV;
    if (stop && !this.haltedV) r.stopReason = stop;
    return r;
  }

  snapshot(): Snapshot {
    return {
      r: Array.from(this.r),
      eip: this.eipV,
      f: { ...this.f },
      undef: [...this.undef],
      callStack: this.frames.map((f) => ({ ...f })),
      halted: this.haltedV,
      haltReason: this.haltReasonV,
      fault: this.faultV,
      steps: this.stepsV,
      mem: this.regions.filter((r) => r.writable).map((r) => ({ name: r.name, bytes: r.bytes.slice() })),
      output: [...this.output],
    };
  }

  restore(s: Snapshot): void {
    this.r.set(s.r);
    this.eipV = s.eip;
    this.f = { ...s.f };
    this.undef = new Set(s.undef);
    this.frames = s.callStack.map((f) => ({ ...f }));
    this.haltedV = s.halted;
    this.haltReasonV = s.haltReason;
    this.faultV = s.fault;
    this.stepsV = s.steps;
    for (const m of s.mem) {
      const rg = this.regions.find((r) => r.name === m.name);
      if (rg) rg.bytes.set(m.bytes);
    }
    this.output = [...s.output];
    this.hist = [];
  }
}
