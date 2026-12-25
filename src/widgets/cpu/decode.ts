// A small IA-32 decoder for the patch lab. It covers the instruction forms the
// patch lab programs use (and the bytes a learner is likely to type there):
// jumps, calls, nop, ret, push/pop, mov, the ALU group, test, inc/dec, movzx.
// Text uses the same Intel syntax as the assembler, with plain addresses.
import type { Reg32 } from "../../engine/x86";

const R32: Reg32[] = ["eax", "ecx", "edx", "ebx", "esp", "ebp", "esi", "edi"];
const R8 = ["al", "cl", "dl", "bl", "ah", "ch", "dh", "bh"];
const CC = ["jo", "jno", "jb", "jae", "je", "jne", "jbe", "ja", "js", "jns", "jp", "jnp", "jl", "jge", "jle", "jg"];
const ALU = ["add", "or", "adc", "sbb", "and", "sub", "xor", "cmp"];

export interface Decoded {
  addr: number;
  size: number;
  bytes: number[];
  /** Intel text with plain hex addresses, e.g. "jz 0x00401010" */
  text: string;
  /** branch info for jumps and calls with a relative target */
  branch?: { kind: "jcc" | "jmp" | "call"; cc?: number; target: number; rel: number; relSize: 1 | 4; short: boolean };
  /** true when the bytes could not be decoded */
  unknown?: boolean;
  /** true when the bytes run past the end of the code */
  truncated?: boolean;
}

function hx(v: number): string {
  return "0x" + (v >>> 0).toString(16).toUpperCase().padStart(8, "0");
}
function hs(v: number): string {
  return "0x" + (v >>> 0).toString(16).toUpperCase();
}
function sx8(b: number): number {
  return (b << 24) >> 24;
}

class Reader {
  constructor(public bytes: ArrayLike<number>, public pos: number, public end: number) {}
  u8(): number {
    if (this.pos >= this.end) throw new RangeError("past end");
    return this.bytes[this.pos++];
  }
  u16(): number {
    return this.u8() | (this.u8() << 8);
  }
  u32(): number {
    return (this.u8() | (this.u8() << 8) | (this.u8() << 16) | (this.u8() << 24)) >>> 0;
  }
}

function memText(r: Reader, mod: number, rm: number): string {
  let base: string | undefined;
  let index: string | undefined;
  let scale = 1;
  let disp = 0;
  if (rm === 4) {
    const sib = r.u8();
    const ss = sib >> 6;
    const idx = (sib >> 3) & 7;
    const b = sib & 7;
    scale = 1 << ss;
    if (idx !== 4) index = R32[idx];
    if (b === 5 && mod === 0) disp = r.u32() | 0;
    else base = R32[b];
  } else if (rm === 5 && mod === 0) {
    disp = r.u32() | 0;
  } else base = R32[rm];
  if (mod === 1) disp = sx8(r.u8());
  else if (mod === 2) disp = r.u32() | 0;
  const parts: string[] = [];
  if (base) parts.push(base);
  if (index) parts.push(scale > 1 ? `${index}*${scale}` : index);
  let s = parts.join("+");
  if (!parts.length) s = hx(disp);
  else if (disp > 0) s += "+" + hs(disp);
  else if (disp < 0) s += "-" + hs(-disp);
  return `[${s}]`;
}

/** Decode a ModRM operand. size 1/4 picks register names and the ptr word. */
function modrm(r: Reader, size: 1 | 2 | 4): { reg: number; rm: string; rmIsReg: boolean } {
  const b = r.u8();
  const mod = b >> 6;
  const reg = (b >> 3) & 7;
  const rmv = b & 7;
  if (mod === 3) return { reg, rm: size === 1 ? R8[rmv] : R32[rmv], rmIsReg: true };
  const ptr = size === 1 ? "byte ptr " : size === 2 ? "word ptr " : "dword ptr ";
  return { reg, rm: ptr + memText(r, mod, rmv), rmIsReg: false };
}

function decodeOne(r: Reader, addr: number): Omit<Decoded, "addr" | "size" | "bytes"> {
  const op = r.u8();
  const rel = (n: number, relSize: 1 | 4, kind: "jcc" | "jmp" | "call", cc?: number) => {
    const next = (addr + (r.pos - startPos)) >>> 0;
    const target = (next + n) >>> 0;
    const mn = kind === "jcc" ? CC[cc as number] : kind;
    return { text: `${mn} ${hx(target)}`, branch: { kind, cc, target, rel: n, relSize, short: relSize === 1 } };
  };
  const startPos = r.pos - 1;
  if (op >= 0x70 && op <= 0x7f) return rel(sx8(r.u8()), 1, "jcc", op - 0x70);
  switch (op) {
    case 0xeb: return rel(sx8(r.u8()), 1, "jmp");
    case 0xe9: return rel(r.u32() | 0, 4, "jmp");
    case 0xe8: return rel(r.u32() | 0, 4, "call");
    case 0x0f: {
      const op2 = r.u8();
      if (op2 >= 0x80 && op2 <= 0x8f) return rel(r.u32() | 0, 4, "jcc", op2 - 0x80);
      if (op2 === 0xb6 || op2 === 0xbe) {
        const m = modrm(r, 1);
        return { text: `${op2 === 0xb6 ? "movzx" : "movsx"} ${R32[m.reg]}, ${m.rm}` };
      }
      return { text: "", unknown: true };
    }
    case 0x90: return { text: "nop" };
    case 0xc3: return { text: "ret" };
    case 0xc2: return { text: `ret ${hs(r.u16())}` };
    case 0xcc: return { text: "int3" };
    case 0xf4: return { text: "hlt" };
    case 0xc9: return { text: "leave" };
    case 0x99: return { text: "cdq" };
    case 0x6a: return { text: `push ${hs(sx8(r.u8()) >>> 0)}` };
    case 0x68: return { text: `push ${hs(r.u32())}` };
    case 0xa0: return { text: `mov al, byte ptr [${hx(r.u32())}]` };
    case 0xa1: return { text: `mov eax, dword ptr [${hx(r.u32())}]` };
    case 0xa2: return { text: `mov byte ptr [${hx(r.u32())}], al` };
    case 0xa3: return { text: `mov dword ptr [${hx(r.u32())}], eax` };
    case 0xa8: return { text: `test al, ${hs(r.u8())}` };
    case 0xa9: return { text: `test eax, ${hs(r.u32())}` };
    case 0x85: case 0x84: {
      const sz = op === 0x85 ? 4 : 1;
      const m = modrm(r, sz);
      return { text: `test ${m.rm}, ${sz === 4 ? R32[m.reg] : R8[m.reg]}` };
    }
    case 0x89: case 0x88: case 0x8b: case 0x8a: {
      const sz = op & 1 ? 4 : 1;
      const m = modrm(r, sz);
      const reg = sz === 4 ? R32[m.reg] : R8[m.reg];
      return { text: op & 2 ? `mov ${reg}, ${m.rm}` : `mov ${m.rm}, ${reg}` };
    }
    case 0x8d: {
      const m = modrm(r, 4);
      if (m.rmIsReg) return { text: "", unknown: true };
      return { text: `lea ${R32[m.reg]}, ${m.rm.replace("dword ptr ", "")}` };
    }
    case 0xc7: case 0xc6: {
      const sz = op === 0xc7 ? 4 : 1;
      const m = modrm(r, sz);
      if (m.reg !== 0) return { text: "", unknown: true };
      const imm = sz === 4 ? r.u32() : r.u8();
      return { text: `mov ${m.rm}, ${hs(imm)}` };
    }
    case 0x80: case 0x81: case 0x83: {
      const sz = op === 0x80 ? 1 : 4;
      const m = modrm(r, sz);
      const imm = op === 0x81 ? r.u32() : op === 0x83 ? sx8(r.u8()) >>> 0 : r.u8();
      return { text: `${ALU[m.reg]} ${m.rm}, ${hs(imm)}` };
    }
    case 0xff: {
      const m = modrm(r, 4);
      if (m.reg === 0) return { text: `inc ${m.rm}` };
      if (m.reg === 1) return { text: `dec ${m.rm}` };
      if (m.reg === 6) return { text: `push ${m.rm}` };
      return { text: "", unknown: true };
    }
  }
  if (op >= 0x50 && op <= 0x57) return { text: `push ${R32[op - 0x50]}` };
  if (op >= 0x58 && op <= 0x5f) return { text: `pop ${R32[op - 0x58]}` };
  if (op >= 0x40 && op <= 0x47) return { text: `inc ${R32[op - 0x40]}` };
  if (op >= 0x48 && op <= 0x4f) return { text: `dec ${R32[op - 0x48]}` };
  if (op >= 0xb8 && op <= 0xbf) return { text: `mov ${R32[op - 0xb8]}, ${hs(r.u32())}` };
  if (op >= 0xb0 && op <= 0xb7) return { text: `mov ${R8[op - 0xb0]}, ${hs(r.u8())}` };
  if (op < 0x40 && (op & 7) < 6) {
    // classic ALU block: 00-3F (add, or, adc, sbb, and, sub, xor, cmp)
    const name = ALU[op >> 3];
    const form = op & 7;
    if (form === 4) return { text: `${name} al, ${hs(r.u8())}` };
    if (form === 5) return { text: `${name} eax, ${hs(r.u32())}` };
    const sz = form & 1 ? 4 : 1;
    const m = modrm(r, sz);
    const reg = sz === 4 ? R32[m.reg] : R8[m.reg];
    return { text: form & 2 ? `${name} ${reg}, ${m.rm}` : `${name} ${m.rm}, ${reg}` };
  }
  return { text: "", unknown: true };
}

/** Decode `bytes` (code starting at `base`) into a linear list, like a disassembler's listing. */
export function decodeAll(bytes: ArrayLike<number>, base: number): Decoded[] {
  const out: Decoded[] = [];
  let pos = 0;
  while (pos < bytes.length) {
    const r = new Reader(bytes, pos, bytes.length);
    const addr = (base + pos) >>> 0;
    let d: Omit<Decoded, "addr" | "size" | "bytes">;
    try {
      d = decodeOne(r, addr);
    } catch {
      d = { text: "", unknown: true, truncated: true };
      r.pos = pos + 1;
    }
    if (d.unknown) {
      r.pos = pos + 1;
      d = { ...d, text: `db ${hs(bytes[pos])}` };
    }
    const size = r.pos - pos;
    out.push({ addr, size, bytes: Array.from({ length: size }, (_, i) => bytes[pos + i]), ...d });
    pos = r.pos;
  }
  return out;
}

/** Name of a condition code for explanations: 0x74 is je/jz "jump if equal (ZF = 1)". */
export const CC_MEANING = [
  "jump if overflow (OF = 1)",
  "jump if no overflow (OF = 0)",
  "jump if below, unsigned (CF = 1)",
  "jump if above or equal, unsigned (CF = 0)",
  "jump if equal / zero (ZF = 1)",
  "jump if not equal / not zero (ZF = 0)",
  "jump if below or equal, unsigned (CF = 1 or ZF = 1)",
  "jump if above, unsigned (CF = 0 and ZF = 0)",
  "jump if sign (SF = 1)",
  "jump if no sign (SF = 0)",
  "jump if parity even (PF = 1)",
  "jump if parity odd (PF = 0)",
  "jump if less, signed (SF != OF)",
  "jump if greater or equal, signed (SF = OF)",
  "jump if less or equal, signed (ZF = 1 or SF != OF)",
  "jump if greater, signed (ZF = 0 and SF = OF)",
];
