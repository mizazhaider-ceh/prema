// Text formatting of instructions (canonical Intel syntax).

import { MemOperand, Operand, Size } from './types';

export function hexLower(v: number): string {
  return '0x' + (v >>> 0).toString(16);
}

export function addrText(v: number): string {
  return '0x' + (v >>> 0).toString(16).padStart(8, '0');
}

export function sizePtr(size: Size): string {
  return size === 1 ? 'byte ptr ' : size === 2 ? 'word ptr ' : 'dword ptr ';
}

export function memText(m: MemOperand, withSymbols: boolean, withSize = true): string {
  const parts: string[] = [];
  const sym = withSymbols && m.symbol !== undefined;
  if (sym && m.base === undefined) parts.push(m.symbol as string);
  if (m.base) parts.push(m.base);
  if (m.index) parts.push(m.scale === 1 ? m.index : `${m.index}*${m.scale}`);
  let s = parts.join('+');
  if (sym && m.base !== undefined) s += '+' + m.symbol;
  else if (!sym) {
    const d = m.disp | 0;
    if (parts.length === 0) s = addrText(d);
    else if (d > 0) s += '+' + hexLower(d);
    else if (d < 0) s += '-' + hexLower(-d);
  }
  return (withSize ? sizePtr(m.size) : '') + '[' + s + ']';
}

export function operandText(op: Operand, withSymbols: boolean, isLea = false): string {
  switch (op.kind) {
    case 'reg':
      return op.reg;
    case 'imm':
      return withSymbols && op.symbol !== undefined ? op.symbol : hexLower(op.value);
    case 'mem':
      return memText(op, withSymbols, !isLea);
    case 'target':
      return withSymbols && op.label !== undefined ? op.label : addrText(op.addr);
    case 'import':
      return withSymbols ? `dword ptr [<&${op.name}>]` : `dword ptr [${addrText(op.slot)}]`;
  }
}

export function instrText(mnemonic: string, ops: Operand[], withSymbols: boolean): string {
  if (ops.length === 0) return mnemonic;
  const isLea = mnemonic === 'lea';
  return mnemonic + ' ' + ops.map((o) => operandText(o, withSymbols, isLea)).join(', ');
}
