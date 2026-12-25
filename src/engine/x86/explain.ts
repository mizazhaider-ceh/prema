// Plain English, one-line explanations of what an instruction just did.

import { CC_NAMES, FlagName, Instr, Size, hex, signExtend } from './types';

export type Flags6 = Record<FlagName, number>;

/** What an instruction did, recorded by the CPU for the explanation. */
export type Effect =
  | { kind: 'mov'; dst: string; src: string; value: number; size: Size; dstIsMem: boolean }
  | { kind: 'movx'; signed: boolean; dst: string; src: string; srcValue: number; value: number; srcSize: Size; size: Size }
  | { kind: 'lea'; dst: string; expr: string; value: number }
  | { kind: 'xchg'; a: string; b: string; va: number; vb: number; size: Size }
  | { kind: 'alu'; op: string; dst: string; src: string; a: number; b: number; res: number; size: Size; carryIn?: number; srcImm: boolean }
  | { kind: 'incdec'; op: 'inc' | 'dec'; dst: string; a: number; res: number; size: Size }
  | { kind: 'neg'; dst: string; a: number; res: number; size: Size }
  | { kind: 'not'; dst: string; a: number; res: number; size: Size }
  | { kind: 'shift'; op: string; dst: string; a: number; count: number; res: number; size: Size }
  | { kind: 'mul'; signed: boolean; src: string; a: number; b: number; hi: number; lo: number; size: Size }
  | { kind: 'imul'; dst: string; a: number; b: number; res: number; size: Size; srcText: string; immText?: string }
  | { kind: 'div'; signed: boolean; src: string; dividendHi: number; dividendLo: number; divisor: number; q: number; r: number; size: Size }
  | { kind: 'push'; value: number; src: string; espBefore: number; espAfter: number; size: Size }
  | { kind: 'pop'; value: number; dst: string; espBefore: number; espAfter: number; size: Size }
  | { kind: 'call'; target: number; name?: string; ret: number; espAfter: number }
  | { kind: 'ret'; to: number; extra: number; espAfter: number }
  | { kind: 'jmp'; target: number; name?: string }
  | { kind: 'jcc'; cc: number; mnemonic: string; taken: boolean; target: number; name?: string; flagsText: string }
  | { kind: 'loop'; ecx: number; taken: boolean; target: number; name?: string }
  | { kind: 'jecxz'; ecx: number; taken: boolean; target: number; name?: string }
  | { kind: 'setcc'; cc: number; mnemonic: string; dst: string; value: number; flagsText: string }
  | { kind: 'leave'; esp: number; ebp: number }
  | { kind: 'cdq'; op: string; value: number; from: number }
  | { kind: 'flag'; op: string; cf: number }
  | { kind: 'nop' }
  | { kind: 'hlt' }
  | { kind: 'int3' }
  | { kind: 'import'; name: string; ret: number; pop: number; log?: string; retAddr: number }
  | { kind: 'ret-empty' }
  | { kind: 'end' };

export function hx(v: number, size: Size): string {
  return hex(v, size * 2);
}

/** Short hex for immediates: 0x10, 0xFFFFFFFC. */
export function hs(v: number): string {
  return '0x' + (v >>> 0).toString(16).toUpperCase();
}

function zfNote(res: number): string {
  return res === 0 ? 'ZF=1 because the result is zero.' : 'ZF=0 because the result is not zero.';
}

function sfNote(f: Flags6): string {
  return f.SF ? ' SF=1 because the top bit of the result is 1 (negative if signed).' : '';
}

function ofNote(f: Flags6): string {
  return f.OF ? ' OF=1 because the signed result overflowed.' : '';
}

const ALU_VERB: Record<string, [string, string]> = {
  add: ['Added', '+'],
  adc: ['Added with carry', '+'],
  sub: ['Subtracted', '-'],
  sbb: ['Subtracted with borrow', '-'],
  and: ['ANDed', 'AND'],
  or: ['ORed', 'OR'],
  xor: ['XORed', 'XOR'],
};

const CC_TEXT = [
  'OF=1', 'OF=0', 'CF=1', 'CF=0', 'ZF=1', 'ZF=0', 'CF=1 or ZF=1', 'CF=0 and ZF=0',
  'SF=1', 'SF=0', 'PF=1', 'PF=0', 'SF != OF', 'SF = OF', 'ZF=1 or SF != OF', 'ZF=0 and SF = OF',
];

const CC_MEANING = [
  'signed overflow', 'no signed overflow', 'below (unsigned)', 'above or equal (unsigned)', 'equal / zero', 'not equal / not zero',
  'below or equal (unsigned)', 'above (unsigned)', 'negative', 'not negative', 'parity even', 'parity odd',
  'less (signed)', 'greater or equal (signed)', 'less or equal (signed)', 'greater (signed)',
];

export function ccDescription(cc: number): string {
  return `${CC_TEXT[cc]} (${CC_MEANING[cc]})`;
}

function where(target: number, name?: string): string {
  return name ? `${name} (${hex(target)})` : hex(target);
}

export function explain(e: Effect, instr: Instr | null, f: Flags6): string {
  switch (e.kind) {
    case 'mov':
      if (e.dstIsMem) return `Wrote ${e.src} to ${e.dst}; it now holds ${hx(e.value, e.size)}.`;
      return `Copied ${e.src} into ${e.dst}: ${e.dst} = ${hx(e.value, e.size)}.`;
    case 'movx':
      return `Copied ${e.src} (${hx(e.srcValue, e.srcSize)}) into ${e.dst}, filling the upper bits with ${e.signed ? `copies of the sign bit (${(e.srcValue >>> (e.srcSize * 8 - 1)) & 1})` : 'zeros'}: ${e.dst} = ${hx(e.value, e.size)}.`;
    case 'lea':
      return `Computed the address ${e.expr} = ${hex(e.value)} and put it in ${e.dst} (lea does not read memory).`;
    case 'xchg':
      return `Swapped ${e.a} and ${e.b}: ${e.a} = ${hx(e.vb, e.size)}, ${e.b} = ${hx(e.va, e.size)}.`;
    case 'alu': {
      const B = e.srcImm ? hs(e.b) : hx(e.b, e.size);
      if (e.op === 'cmp') {
        const rel = e.a === e.b ? 'they are equal' : 'they are not equal';
        let s = `Compared ${e.dst} (${hx(e.a, e.size)}) with ${e.src} by computing ${hx(e.a, e.size)} - ${B} = ${hx(e.res, e.size)} (the result is thrown away; only flags change). ZF=${f.ZF} because ${rel}.`;
        s += f.CF ? ` CF=1 because ${hx(e.a, e.size)} is below ${B} as unsigned numbers.` : ' CF=0 because it is not below as unsigned numbers.';
        if (f.SF !== f.OF) s += ' SF != OF, so it is less as signed numbers.';
        return s;
      }
      if (e.op === 'test') {
        return `Tested ${e.dst} AND ${e.src}: ${hx(e.a, e.size)} AND ${B} = ${hx(e.res, e.size)} (the result is thrown away; only flags change). ${zfNote(e.res)}${sfNote(f)} CF and OF are cleared.`;
      }
      if (e.op === 'xor' && e.dst === e.src) {
        return `XOR of ${e.dst} with itself is always 0, so ${e.dst} = ${hx(0, e.size)}. ZF=1 because the result is zero; CF and OF are cleared.`;
      }
      const [verb, sym] = ALU_VERB[e.op];
      let s: string;
      if (e.op === 'and' || e.op === 'or' || e.op === 'xor') {
        s = `${verb} ${e.dst} with ${e.src}: ${hx(e.a, e.size)} ${sym} ${B} = ${hx(e.res, e.size)}. ${zfNote(e.res)}${sfNote(f)} CF and OF are cleared.`;
        return s;
      }
      const carry = e.carryIn !== undefined ? ` ${sym} CF(${e.carryIn})` : '';
      const fromTo = e.op === 'sub' || e.op === 'sbb' ? `${verb} ${e.src} from ${e.dst}` : `${verb} ${e.src} to ${e.dst}`;
      s = `${fromTo}: ${hx(e.a, e.size)} ${sym} ${B}${carry} = ${hx(e.res, e.size)}. ${zfNote(e.res)}`;
      if (f.CF) s += e.op === 'add' || e.op === 'adc' ? ' CF=1 because the unsigned result did not fit (carry out).' : ' CF=1 because a borrow was needed (the first value was smaller as unsigned).';
      s += sfNote(f) + ofNote(f);
      return s;
    }
    case 'incdec': {
      const verb = e.op === 'inc' ? 'Added 1 to' : 'Subtracted 1 from';
      return `${verb} ${e.dst}: ${hx(e.a, e.size)} ${e.op === 'inc' ? '+' : '-'} 1 = ${hx(e.res, e.size)}. ${zfNote(e.res)}${sfNote(f)}${ofNote(f)} CF is not changed by ${e.op}.`;
    }
    case 'neg':
      return `Negated ${e.dst} (two's complement, 0 - value): 0 - ${hx(e.a, e.size)} = ${hx(e.res, e.size)}. ${zfNote(e.res)} CF=${f.CF} because the value was ${e.a === 0 ? 'zero' : 'not zero'}.${ofNote(f)}`;
    case 'not':
      return `Flipped every bit of ${e.dst}: ${hx(e.a, e.size)} becomes ${hx(e.res, e.size)}. No flags change.`;
    case 'shift': {
      if (e.count === 0) return `Shift count is 0, so ${e.dst} and the flags do not change.`;
      const names: Record<string, string> = { shl: 'Shifted', shr: 'Shifted', sar: 'Arithmetic-shifted', rol: 'Rotated', ror: 'Rotated', rcl: 'Rotated through carry', rcr: 'Rotated through carry' };
      const dir = e.op === 'shl' || e.op === 'rol' || e.op === 'rcl' ? 'left' : 'right';
      let s = `${names[e.op]} ${e.dst} ${dir} by ${e.count} bit${e.count === 1 ? '' : 's'}: ${hx(e.a, e.size)} becomes ${hx(e.res, e.size)}.`;
      if (e.op === 'shl' && e.count < e.size * 8) s += ` (Same as multiplying by ${2 ** e.count}, keeping the low ${e.size * 8} bits.)`;
      if (e.op === 'shr' && e.count < e.size * 8) s += ` (Same as unsigned division by ${2 ** e.count}.)`;
      if (e.op === 'sar') s += ' The sign bit is copied into the bits that come in on the left.';
      if (e.op === 'rol' || e.op === 'ror') s += ` Bits that fall off one end come back in on the other.`;
      s += ` CF=${f.CF} is the last bit ${e.op.startsWith('r') ? 'rotated' : 'shifted out'}.`;
      if (!e.op.startsWith('r')) s += ' ' + zfNote(e.res);
      return s;
    }
    case 'mul': {
      const names: Record<number, [string, string, string]> = { 1: ['AL', 'AH', 'AX'], 2: ['AX', 'DX', 'DX:AX'], 4: ['EAX', 'EDX', 'EDX:EAX'] };
      const [lowR, hiR, pair] = names[e.size];
      return `Multiplied ${lowR} (${hx(e.a, e.size)}) by ${e.src} (${hx(e.b, e.size)}) as ${e.signed ? 'signed' : 'unsigned'} numbers: ${pair} = ${hx(e.hi, e.size)}:${hx(e.lo, e.size)}. CF=OF=${f.CF} because the high half (${hiR}) ${f.CF ? 'is needed to hold the result' : (e.signed ? 'is only a sign extension' : 'is zero')}.`;
    }
    case 'imul':
      return `Multiplied ${e.srcText} (${hx(e.a, e.size)}) by ${e.immText ?? hx(e.b, e.size)} as signed numbers and kept the low ${e.size * 8} bits: ${e.dst} = ${hx(e.res, e.size)}. CF=OF=${f.CF} because the full result ${f.CF ? 'did not fit' : 'fits'} in ${e.size * 8} bits.`;
    case 'div': {
      const names: Record<number, [string, string, string]> = { 1: ['AX', 'AL', 'AH'], 2: ['DX:AX', 'AX', 'DX'], 4: ['EDX:EAX', 'EAX', 'EDX'] };
      const [dd, qr, rr] = names[e.size];
      const dividend = e.size === 1 ? hx(e.dividendLo, 2) : `${hx(e.dividendHi, e.size)}:${hx(e.dividendLo, e.size)}`;
      const sq = e.signed ? signExtend(e.q, e.size) : e.q >>> 0;
      const sr = e.signed ? signExtend(e.r, e.size) : e.r >>> 0;
      return `Divided ${dd} (${dividend}) by ${e.src} (${hx(e.divisor, e.size)}) as ${e.signed ? 'signed' : 'unsigned'} numbers: quotient ${qr} = ${hx(e.q, e.size)} (${sq}), remainder ${rr} = ${hx(e.r, e.size)} (${sr}). The flags are undefined after ${e.signed ? 'idiv' : 'div'}.`;
    }
    case 'push':
      return `Pushed ${e.src}${e.src.startsWith('0x') ? '' : ` (${hx(e.value, e.size)})`}: ESP went down from ${hex(e.espBefore)} to ${hex(e.espAfter)} and the value was written at ${hex(e.espAfter)}.`;
    case 'pop':
      return `Popped the ${e.size === 4 ? 'dword' : 'word'} at ${hex(e.espBefore)} (${hx(e.value, e.size)}) into ${e.dst}; ESP went up to ${hex(e.espAfter)}.`;
    case 'call':
      return `Called ${where(e.target, e.name)}: pushed the return address ${hex(e.ret)} (ESP = ${hex(e.espAfter)}) and jumped to the function.`;
    case 'ret':
      return `Returned to ${hex(e.to)}: popped the return address from the stack${e.extra ? ` and removed ${e.extra} more bytes of arguments` : ''}; ESP = ${hex(e.espAfter)}.`;
    case 'jmp':
      return `Jumped to ${where(e.target, e.name)} (always).`;
    case 'jcc':
      return `${e.mnemonic.toUpperCase()} jumps when ${ccDescription(e.cc)}. Now ${e.flagsText}, so ${e.taken ? `the jump was taken to ${where(e.target, e.name)}` : 'the jump was not taken; execution continues with the next instruction'}.`;
    case 'loop':
      return `Decremented ECX to ${hex(e.ecx)}; ${e.taken ? `ECX is not zero, so it jumped back to ${where(e.target, e.name)}` : 'ECX is zero, so the loop ends and execution continues below'}. (loop does not change flags.)`;
    case 'jecxz':
      return `ECX is ${hex(e.ecx)}, so ${e.taken ? `jecxz jumped to ${where(e.target, e.name)}` : 'jecxz did not jump'}.`;
    case 'setcc':
      return `${e.mnemonic.toUpperCase()} stores 1 when ${ccDescription(e.cc)}, otherwise 0. Now ${e.flagsText}, so ${e.dst} = ${e.value}.`;
    case 'leave':
      return `leave = mov esp, ebp then pop ebp: the local variables are dropped (ESP = ${hex(e.esp)}) and EBP is restored to the caller's frame (${hex(e.ebp)}).`;
    case 'cdq': {
      if (e.op === 'cdq') return `Copied the sign bit of EAX (${hex(e.from)}) into every bit of EDX: EDX = ${hex(e.value)} (EAX is ${e.value ? 'negative' : 'not negative'}). EDX:EAX is now a 64-bit version of EAX, ready for idiv.`;
      if (e.op === 'cwd') return `Copied the sign bit of AX into every bit of DX: DX = ${hx(e.value, 2)}.`;
      if (e.op === 'cwde') return `Sign-extended AX (${hx(e.from, 2)}) to EAX = ${hex(e.value)}.`;
      return `Sign-extended AL (${hx(e.from, 1)}) to AX = ${hx(e.value, 2)}.`;
    }
    case 'flag':
      return e.op === 'clc' ? 'Cleared the carry flag: CF=0.' : e.op === 'stc' ? 'Set the carry flag: CF=1.' : `Flipped the carry flag: CF=${e.cf}.`;
    case 'nop':
      return 'No operation: nothing changes except EIP, which moves to the next instruction.';
    case 'hlt':
      return 'hlt stops the CPU. The program is finished.';
    case 'int3':
      return 'int3 is a software breakpoint: a debugger stops here. Continue to run the next instruction.';
    case 'import':
      return `Called the simulated API ${e.name}: it returned ${hex(e.ret)} in EAX${e.pop ? ` and removed ${e.pop} bytes of arguments (stdcall)` : ''}; execution continues at ${hex(e.retAddr)}.${e.log ? ` Output: ${e.log}` : ''}`;
    case 'ret-empty':
      return `ret with an empty call stack: the program returns to whoever started it, so the simulation stops here.`;
    case 'end':
      return 'EIP reached the end of the code, so the program is finished.';
  }
  void instr;
  return '';
}

export function ccName(cc: number): string {
  return CC_NAMES[cc];
}
