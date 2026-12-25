// Shared types for the MIHx01 x86 (32-bit) teaching engine.

export type Reg32 = 'eax' | 'ecx' | 'edx' | 'ebx' | 'esp' | 'ebp' | 'esi' | 'edi';
export type Reg16 = 'ax' | 'cx' | 'dx' | 'bx' | 'sp' | 'bp' | 'si' | 'di';
export type Reg8 = 'al' | 'cl' | 'dl' | 'bl' | 'ah' | 'ch' | 'dh' | 'bh';
export type RegName = Reg32 | Reg16 | Reg8;
export type Size = 1 | 2 | 4;
export type FlagName = 'CF' | 'PF' | 'AF' | 'ZF' | 'SF' | 'OF';

export const REG32: readonly Reg32[] = ['eax', 'ecx', 'edx', 'ebx', 'esp', 'ebp', 'esi', 'edi'];
export const REG16: readonly Reg16[] = ['ax', 'cx', 'dx', 'bx', 'sp', 'bp', 'si', 'di'];
export const REG8: readonly Reg8[] = ['al', 'cl', 'dl', 'bl', 'ah', 'ch', 'dh', 'bh'];
export const FLAG_NAMES: readonly FlagName[] = ['CF', 'PF', 'AF', 'ZF', 'SF', 'OF'];

export interface RegInfo {
  name: RegName;
  size: Size;
  /** Encoding number 0-7 used in ModRM / opcode+r. */
  code: number;
  /** Index (0-7) of the 32-bit register that holds it. */
  parent: number;
  /** Bit offset inside the parent (8 for ah/ch/dh/bh). */
  shift: number;
}

export const REGS: Record<string, RegInfo> = {};
REG32.forEach((n, i) => (REGS[n] = { name: n, size: 4, code: i, parent: i, shift: 0 }));
REG16.forEach((n, i) => (REGS[n] = { name: n, size: 2, code: i, parent: i, shift: 0 }));
REG8.forEach((n, i) => (REGS[n] = { name: n, size: 1, code: i, parent: i & 3, shift: i >= 4 ? 8 : 0 }));

export function isRegName(s: string): s is RegName {
  return Object.prototype.hasOwnProperty.call(REGS, s);
}

export interface RegOperand {
  kind: 'reg';
  reg: RegName;
  size: Size;
}

export interface ImmOperand {
  kind: 'imm';
  /** Value truncated to the operand size, unsigned. */
  value: number;
  size: Size;
  /** Source text of the expression when it used a label or constant name. */
  symbol?: string;
}

export interface MemOperand {
  kind: 'mem';
  size: Size;
  base?: Reg32;
  index?: Reg32;
  scale: 1 | 2 | 4 | 8;
  /** Signed 32-bit displacement. */
  disp: number;
  /** Source text of the displacement when it used a label or constant name. */
  symbol?: string;
}

export interface TargetOperand {
  kind: 'target';
  addr: number;
  label?: string;
}

export interface ImportOperand {
  kind: 'import';
  name: string;
  /** Address of the IAT slot that holds the function address. */
  slot: number;
}

export type Operand = RegOperand | ImmOperand | MemOperand | TargetOperand | ImportOperand;

/** Condition codes in hardware order (the low nibble of 0x70+cc). */
export const CC_NAMES = ['o', 'no', 'b', 'ae', 'e', 'ne', 'be', 'a', 's', 'ns', 'p', 'np', 'l', 'ge', 'le', 'g'] as const;

export interface Instr {
  index: number;
  addr: number;
  size: number;
  bytes: number[];
  /** Mnemonic as written (lower case), e.g. "jz", "sal", "mov". */
  mnemonic: string;
  /** Normalised operation used by the CPU, e.g. "jcc", "shl", "mov". */
  op: string;
  /** Condition code 0-15 for jcc/setcc. */
  cc?: number;
  /** Operand size of the operation (0 when it has no data operand). */
  opSize: 0 | Size;
  operands: Operand[];
  /** Canonical Intel text with label names kept, e.g. "mov eax, dword ptr [ebp-0x4]". */
  text: string;
  /** Debugger-style text with addresses instead of labels, e.g. "call 0x00401010". */
  disasm: string;
  /** 1-based source line. */
  line: number;
  /** Label(s) defined at this instruction's address. */
  labels: string[];
}

export interface ImportSlot {
  name: string;
  /** IAT slot address. */
  slot: number;
  /** Fake address of the function inside the simulated system DLL. */
  thunk: number;
}

export interface DataSymbol {
  name: string;
  addr: number;
  /** Unit size of the directive (1 db, 2 dw, 4 dd). */
  unit: Size;
  /** Number of bytes the directive line emitted. */
  length: number;
  line: number;
}

export interface Program {
  instructions: Instr[];
  labels: Map<string, number>;
  /** Constants defined with equ. */
  constants: Map<string, number>;
  data: Uint8Array;
  dataBase: number;
  codeBase: number;
  codeEnd: number;
  code: Uint8Array;
  lineToInstr: Map<number, number>;
  addrToInstr: Map<number, number>;
  dataSymbols: DataSymbol[];
  imports: ImportSlot[];
  iatBase: number;
  source: string;
}

export class AsmError extends Error {
  line: number;
  constructor(line: number, message: string) {
    super(`line ${line}: ${message}`);
    this.name = 'AsmError';
    this.line = line;
    // keep the plain message available
    Object.defineProperty(this, 'message', { value: message, enumerable: true, writable: true });
  }
  toString(): string {
    return `line ${this.line}: ${this.message}`;
  }
}

export type FaultKind = 'read' | 'write' | 'execute' | 'divide' | 'import' | 'stack';

export interface FaultInfo {
  kind: FaultKind;
  address: number;
  message: string;
  instr?: Instr;
  eip: number;
}

export class CpuFault extends Error {
  kind: FaultKind;
  address: number;
  instr?: Instr;
  eip: number;
  constructor(kind: FaultKind, address: number, message: string, eip = 0, instr?: Instr) {
    super(message);
    this.name = 'CpuFault';
    this.kind = kind;
    this.address = address >>> 0;
    this.eip = eip >>> 0;
    this.instr = instr;
  }
  info(): FaultInfo {
    return { kind: this.kind, address: this.address, message: this.message, instr: this.instr, eip: this.eip };
  }
}

export function hex(v: number, digits = 8): string {
  return '0x' + (v >>> 0).toString(16).toUpperCase().padStart(digits, '0');
}

export function maskOf(size: Size): number {
  return size === 4 ? 0xffffffff : size === 2 ? 0xffff : 0xff;
}

export function bitsOf(size: Size): number {
  return size * 8;
}

export function signExtend(v: number, size: Size): number {
  if (size === 4) return v | 0;
  if (size === 2) return (v << 16) >> 16;
  return (v << 24) >> 24;
}
