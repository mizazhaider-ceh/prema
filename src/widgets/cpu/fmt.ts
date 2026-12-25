// Small formatting and parsing helpers shared by the CPU widgets.
import type { FlagName } from "../../engine/x86";

/** 0x0040101A style, 8 digits. */
export function h8(v: number): string {
  return "0x" + (v >>> 0).toString(16).toUpperCase().padStart(8, "0");
}
/** 0040101A style, without the 0x (debugger panes). */
export function a8(v: number): string {
  return (v >>> 0).toString(16).toUpperCase().padStart(8, "0");
}
export function h2(v: number): string {
  return (v & 0xff).toString(16).toUpperCase().padStart(2, "0");
}
export function hN(v: number, digits: number): string {
  return (v >>> 0).toString(16).toUpperCase().padStart(digits, "0");
}
/** Short hex: 0x1F */
export function hs(v: number): string {
  return "0x" + (v >>> 0).toString(16).toUpperCase();
}
export function signed(v: number, bytes: 1 | 2 | 4 = 4): number {
  if (bytes === 4) return v | 0;
  if (bytes === 2) return (v << 16) >> 16;
  return (v << 24) >> 24;
}
/** Tooltip text: unsigned and signed decimal of a value. */
export function decTip(v: number, bytes: 1 | 2 | 4 = 4): string {
  const mask = bytes === 4 ? 0xffffffff : bytes === 2 ? 0xffff : 0xff;
  const u = (v & mask) >>> 0;
  const s = signed(u, bytes);
  return s === u ? `decimal ${u}` : `unsigned ${u}, signed ${s}`;
}
export function bytesText(bytes: number[]): string {
  return bytes.map(h2).join(" ");
}
export function printable(b: number): string {
  return b >= 0x20 && b < 0x7f ? String.fromCharCode(b) : ".";
}

/**
 * Parse a number the way a learner might type it: 42, -5, 0x2A, 2Ah, 0040101A (8 hex digits),
 * 'A'. `hexDefault` treats bare digits as hex (debugger style address boxes).
 */
export function parseNum(text: string, hexDefault = false): number | null {
  let t = text.trim().replace(/_/g, "");
  if (!t) return null;
  const chr = /^'(.)'$/.exec(t);
  if (chr) return chr[1].charCodeAt(0);
  let neg = false;
  if (t.startsWith("-")) {
    neg = true;
    t = t.slice(1).trim();
  }
  let v: number;
  if (/^0x[0-9a-f]+$/i.test(t)) v = parseInt(t.slice(2), 16);
  else if (/^[0-9a-f]+h$/i.test(t)) v = parseInt(t.slice(0, -1), 16);
  else if (hexDefault && /^[0-9a-f]+$/i.test(t)) v = parseInt(t, 16);
  else if (/^[0-9]+$/.test(t)) v = parseInt(t, 10);
  else if (/^[0-9a-f]+$/i.test(t) && /[a-f]/i.test(t)) v = parseInt(t, 16);
  else return null;
  if (!Number.isFinite(v) || v > 0xffffffff) return null;
  return neg ? (-v) >>> 0 : v >>> 0;
}

/** Answer check: does the typed text name this number (hex with/without 0x, h suffix, decimal, signed)? */
export function answerIsNumber(text: string, value: number): boolean {
  const t = text.trim();
  if (!t) return false;
  const want = value >>> 0;
  const asHex = parseNum(t, true);
  const asDec = parseNum(t, false);
  return asHex === want || asDec === want;
}

export type Flags6 = Record<FlagName, number>;

export const CC_LIST = ["o", "no", "b", "ae", "e", "ne", "be", "a", "s", "ns", "p", "np", "l", "ge", "le", "g"] as const;

/** Evaluate condition code 0-15 against flags (Intel table). */
export function evalCC(cc: number, f: Flags6): boolean {
  switch (cc) {
    case 0: return f.OF === 1;
    case 1: return f.OF === 0;
    case 2: return f.CF === 1;
    case 3: return f.CF === 0;
    case 4: return f.ZF === 1;
    case 5: return f.ZF === 0;
    case 6: return f.CF === 1 || f.ZF === 1;
    case 7: return f.CF === 0 && f.ZF === 0;
    case 8: return f.SF === 1;
    case 9: return f.SF === 0;
    case 10: return f.PF === 1;
    case 11: return f.PF === 0;
    case 12: return f.SF !== f.OF;
    case 13: return f.SF === f.OF;
    case 14: return f.ZF === 1 || f.SF !== f.OF;
    case 15: return f.ZF === 0 && f.SF === f.OF;
  }
  return false;
}

export const FLAG_HELP: Record<FlagName, string> = {
  CF: "Carry flag: unsigned overflow or borrow (1 when an unsigned result did not fit).",
  PF: "Parity flag: 1 when the low byte of the result has an even number of 1 bits.",
  AF: "Adjust flag: carry out of bit 3 (used by BCD maths, rarely read).",
  ZF: "Zero flag: 1 when the result is zero (after cmp: the two values were equal).",
  SF: "Sign flag: copy of the top bit of the result (1 = negative if read as signed).",
  OF: "Overflow flag: signed overflow (1 when a signed result did not fit).",
};

/** Escape bytes of a C string for display. */
export function cEscape(s: string): string {
  let o = "";
  for (const ch of s) {
    const c = ch.charCodeAt(0);
    if (c === 10) o += "\\n";
    else if (c === 9) o += "\\t";
    else if (c < 0x20 || c >= 0x7f) o += "\\x" + h2(c);
    else o += ch;
  }
  return o;
}
