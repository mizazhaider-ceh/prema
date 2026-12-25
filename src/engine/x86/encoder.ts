// Real IA-32 machine code encoder for the MIHx01 subset.
// Encoding choices follow nasm 2.16 (bits 32, default -Ox optimisation)
// so that the bytes are identical to `nasm -f bin`.

import { MemOperand, Operand, REGS, Size, maskOf } from './types';

export class EncodeError extends Error {}

export interface EncodeOptions {
  /** Use the near (rel32) form for jmp / jcc. */
  longJump: boolean;
}

export const ALU_OPS: Record<string, number> = { add: 0, or: 1, adc: 2, sbb: 3, and: 4, sub: 5, xor: 6, cmp: 7 };
export const SHIFT_OPS: Record<string, number> = { rol: 0, ror: 1, rcl: 2, rcr: 3, shl: 4, sal: 4, shr: 5, sar: 7 };
export const UNARY_OPS: Record<string, number> = { not: 2, neg: 3, mul: 4, imul1: 5, div: 6, idiv: 7 };

const REG_ESP = 4;
const REG_EBP = 5;

function regCode(op: Operand): number {
  if (op.kind !== 'reg') throw new EncodeError('internal: expected register');
  return REGS[op.reg].code;
}

export function fitsInt8(v: number): boolean {
  const s = v | 0;
  return s >= -128 && s <= 127;
}

/** True when the value, seen as an operand of `size`, equals a sign-extended imm8. */
export function immFits8(v: number, size: Size): boolean {
  const m = (v >>> 0) & maskOf(size);
  const se = ((m << 24) >> 24) & maskOf(size);
  return (se >>> 0) === m >>> 0;
}

function le(v: number, n: number): number[] {
  const out: number[] = [];
  for (let i = 0; i < n; i++) out.push((v >>> (8 * i)) & 0xff);
  return out;
}

/** ModRM (+SIB +disp) for a memory operand. */
export function encodeMem(regField: number, m: MemOperand): number[] {
  let base = m.base !== undefined ? REGS[m.base].code : -1;
  let index = m.index !== undefined ? REGS[m.index].code : -1;
  let scale: number = m.scale;
  const disp = m.disp | 0;

  // nasm splitting: [r*1] -> [r], [r*2] -> [r+r]
  if (index >= 0 && base < 0) {
    if (scale === 1) {
      base = index;
      index = -1;
    } else if (scale === 2) {
      base = index;
      scale = 1;
    }
  }
  if (index === REG_ESP) {
    if (scale !== 1 || base === REG_ESP) throw new EncodeError('esp cannot be used as an index register');
    const t = base;
    base = index;
    index = t;
  }

  const out: number[] = [];
  if (base < 0 && index < 0) {
    out.push((0 << 6) | (regField << 3) | 5);
    out.push(...le(disp, 4));
    return out;
  }
  const ss = scale === 8 ? 3 : scale === 4 ? 2 : scale === 2 ? 1 : 0;
  if (base < 0) {
    // index only: mod=00 rm=100, SIB base=101 means disp32 with no base
    out.push((0 << 6) | (regField << 3) | 4);
    out.push((ss << 6) | (index << 3) | 5);
    out.push(...le(disp, 4));
    return out;
  }
  let mod: number;
  if (disp === 0 && base !== REG_EBP) mod = 0;
  else if (fitsInt8(disp)) mod = 1;
  else mod = 2;
  if (index < 0 && base !== REG_ESP) {
    out.push((mod << 6) | (regField << 3) | base);
  } else {
    out.push((mod << 6) | (regField << 3) | 4);
    out.push((ss << 6) | ((index < 0 ? 4 : index) << 3) | base);
  }
  if (mod === 1) out.push(disp & 0xff);
  else if (mod === 2) out.push(...le(disp, 4));
  return out;
}

function modrm(regField: number, rm: Operand): number[] {
  if (rm.kind === 'reg') return [0xc0 | (regField << 3) | REGS[rm.reg].code];
  if (rm.kind === 'mem') return encodeMem(regField, rm);
  throw new EncodeError('internal: expected register or memory operand');
}

function prefix(size: number): number[] {
  return size === 2 ? [0x66] : [];
}

function immBytes(v: number, size: number): number[] {
  return le(v >>> 0, size);
}

function isAbsMem(op: Operand): op is MemOperand {
  return op.kind === 'mem' && op.base === undefined && op.index === undefined;
}

function relTarget(op: Operand): number {
  if (op.kind !== 'target') throw new EncodeError('internal: expected a jump target');
  return op.addr >>> 0;
}

/** Length of the short (rel8) and near forms of a branch. */
export function branchSizes(op: string): { short: number; near: number } {
  if (op === 'jmp') return { short: 2, near: 5 };
  if (op === 'jcc') return { short: 2, near: 6 };
  return { short: 2, near: 2 };
}

export function relFits(from: number, size: number, target: number): boolean {
  const rel = ((target >>> 0) - ((from + size) >>> 0)) | 0;
  return rel >= -128 && rel <= 127;
}

/**
 * Encode one instruction.
 * @param op normalised operation name (see assembler)
 * @param addr address of the instruction (for relative branches)
 */
export function encode(
  op: string,
  cc: number | undefined,
  opSize: number,
  ops: Operand[],
  addr: number,
  o: EncodeOptions,
): number[] {
  const p = prefix(opSize);
  const w = opSize === 1 ? 0 : 1;
  const [a, b, c] = ops;

  if (op in ALU_OPS) {
    const n = ALU_OPS[op];
    if (b.kind === 'imm') {
      if (opSize !== 1 && immFits8(b.value, opSize as Size)) return [...p, 0x83, ...modrm(n, a), b.value & 0xff];
      if (a.kind === 'reg' && REGS[a.reg].code === 0) return [...p, (n << 3) | (opSize === 1 ? 4 : 5), ...immBytes(b.value, opSize)];
      return [...p, opSize === 1 ? 0x80 : 0x81, ...modrm(n, a), ...immBytes(b.value, opSize)];
    }
    if (b.kind === 'reg') return [...p, (n << 3) | w, ...modrm(regCode(b), a)];
    // reg, mem
    return [...p, (n << 3) | 2 | w, ...modrm(regCode(a), b)];
  }

  switch (op) {
    case 'mov': {
      if (b.kind === 'imm') {
        if (a.kind === 'reg') return [...p, (opSize === 1 ? 0xb0 : 0xb8) + regCode(a), ...immBytes(b.value, opSize)];
        return [...p, opSize === 1 ? 0xc6 : 0xc7, ...modrm(0, a), ...immBytes(b.value, opSize)];
      }
      if (a.kind === 'reg' && REGS[a.reg].code === 0 && isAbsMem(b)) return [...p, 0xa0 | w, ...le(b.disp, 4)];
      if (b.kind === 'reg' && REGS[b.reg].code === 0 && isAbsMem(a)) return [...p, 0xa2 | w, ...le(a.disp, 4)];
      if (b.kind === 'reg') return [...p, 0x88 | w, ...modrm(regCode(b), a)];
      return [...p, 0x8a | w, ...modrm(regCode(a), b)];
    }
    case 'test': {
      if (b.kind === 'imm') {
        if (a.kind === 'reg' && REGS[a.reg].code === 0) return [...p, opSize === 1 ? 0xa8 : 0xa9, ...immBytes(b.value, opSize)];
        return [...p, opSize === 1 ? 0xf6 : 0xf7, ...modrm(0, a), ...immBytes(b.value, opSize)];
      }
      if (b.kind === 'reg') return [...p, 0x84 | w, ...modrm(regCode(b), a)];
      return [...p, 0x84 | w, ...modrm(regCode(a), b)];
    }
    case 'xchg': {
      if (opSize !== 1 && a.kind === 'reg' && b.kind === 'reg') {
        if (REGS[a.reg].code === 0) return [...p, 0x90 + regCode(b)];
        if (REGS[b.reg].code === 0) return [...p, 0x90 + regCode(a)];
      }
      if (a.kind === 'reg' && b.kind === 'reg') return [...p, 0x86 | w, ...modrm(regCode(a), b)];
      if (a.kind === 'reg') return [...p, 0x86 | w, ...modrm(regCode(a), b)];
      return [...p, 0x86 | w, ...modrm(regCode(b), a)];
    }
    case 'movzx':
    case 'movsx': {
      const srcSize = b.kind === 'reg' ? b.size : b.kind === 'mem' ? b.size : 1;
      const base = op === 'movzx' ? 0xb6 : 0xbe;
      return [...p, 0x0f, base + (srcSize === 2 ? 1 : 0), ...modrm(regCode(a), b)];
    }
    case 'lea':
      return [...p, 0x8d, ...modrm(regCode(a), b)];
    case 'inc':
    case 'dec': {
      const n = op === 'inc' ? 0 : 1;
      if (a.kind === 'reg' && opSize !== 1) return [...p, (op === 'inc' ? 0x40 : 0x48) + regCode(a)];
      return [...p, opSize === 1 ? 0xfe : 0xff, ...modrm(n, a)];
    }
    case 'not':
    case 'neg':
    case 'mul':
    case 'div':
    case 'idiv':
      return [...p, opSize === 1 ? 0xf6 : 0xf7, ...modrm(UNARY_OPS[op], a)];
    case 'imul': {
      if (ops.length === 1) return [...p, opSize === 1 ? 0xf6 : 0xf7, ...modrm(5, a)];
      if (ops.length === 2 && b.kind !== 'imm') return [...p, 0x0f, 0xaf, ...modrm(regCode(a), b)];
      const src = ops.length === 2 ? a : b;
      const imm = ops.length === 2 ? b : c;
      if (imm.kind !== 'imm') throw new EncodeError('internal: imul immediate');
      if (immFits8(imm.value, opSize as Size)) return [...p, 0x6b, ...modrm(regCode(a), src), imm.value & 0xff];
      return [...p, 0x69, ...modrm(regCode(a), src), ...immBytes(imm.value, opSize)];
    }
    case 'shl':
    case 'sal':
    case 'shr':
    case 'sar':
    case 'rol':
    case 'ror':
    case 'rcl':
    case 'rcr': {
      const n = SHIFT_OPS[op];
      if (b.kind === 'reg') return [...p, opSize === 1 ? 0xd2 : 0xd3, ...modrm(n, a)];
      if (b.kind !== 'imm') throw new EncodeError('internal: shift count');
      if ((b.value & 0xff) === 1) return [...p, opSize === 1 ? 0xd0 : 0xd1, ...modrm(n, a)];
      return [...p, opSize === 1 ? 0xc0 : 0xc1, ...modrm(n, a), b.value & 0xff];
    }
    case 'push': {
      if (a.kind === 'reg') return [...p, 0x50 + regCode(a)];
      if (a.kind === 'imm') {
        if (immFits8(a.value, opSize as Size)) return [...p, 0x6a, a.value & 0xff];
        return [...p, 0x68, ...immBytes(a.value, opSize)];
      }
      return [...p, 0xff, ...modrm(6, a)];
    }
    case 'pop':
      if (a.kind === 'reg') return [...p, 0x58 + regCode(a)];
      return [...p, 0x8f, ...modrm(0, a)];
    case 'call': {
      if (a.kind === 'target') return [0xe8, ...le(relTarget(a) - (addr + 5), 4)];
      if (a.kind === 'import') return [0xff, 0x15, ...le(a.slot, 4)];
      return [0xff, ...modrm(2, a)];
    }
    case 'jmp': {
      if (a.kind === 'import') return [0xff, 0x25, ...le(a.slot, 4)];
      if (a.kind !== 'target') return [0xff, ...modrm(4, a)];
      const t = relTarget(a);
      if (!o.longJump) return [0xeb, (t - (addr + 2)) & 0xff];
      return [0xe9, ...le(t - (addr + 5), 4)];
    }
    case 'jcc': {
      const t = relTarget(a);
      if (!o.longJump) return [0x70 | (cc as number), (t - (addr + 2)) & 0xff];
      return [0x0f, 0x80 | (cc as number), ...le(t - (addr + 6), 4)];
    }
    case 'loop':
    case 'jecxz': {
      const t = relTarget(a);
      if (!relFits(addr, 2, t)) throw new EncodeError(`${op} can only jump up to 128 bytes away; the target is too far`);
      return [op === 'loop' ? 0xe2 : 0xe3, (t - (addr + 2)) & 0xff];
    }
    case 'setcc':
      return [0x0f, 0x90 | (cc as number), ...modrm(0, a)];
    case 'ret':
      if (a && a.kind === 'imm') return [0xc2, ...le(a.value, 2)];
      return [0xc3];
    case 'leave':
      return [0xc9];
    case 'nop':
      return [0x90];
    case 'hlt':
      return [0xf4];
    case 'int3':
      return [0xcc];
    case 'int':
      return [0xcd, (a as { value: number }).value & 0xff];
    case 'cdq':
      return [0x99];
    case 'cwd':
      return [0x66, 0x99];
    case 'cwde':
      return [0x98];
    case 'cbw':
      return [0x66, 0x98];
    case 'clc':
      return [0xf8];
    case 'stc':
      return [0xf9];
    case 'cmc':
      return [0xf5];
  }
  throw new EncodeError(`internal: no encoding for ${op}`);
}
