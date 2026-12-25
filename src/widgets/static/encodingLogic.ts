/** Text encoding breakdowns for the encoding lab. Built on the engine's encoders. */
import { base64Encode, textToBytes, utf8Encode } from '../../engine/bytes';

export interface CharInfo {
  /** the character as typed (one code point) */
  char: string;
  codePoint: number;
  /** "U+00E9" */
  label: string;
  /** ASCII byte, or null when the character is not ASCII (an ASCII encoder writes '?' = 0x3F) */
  ascii: number | null;
  utf8: number[];
  utf16le: number[];
  utf16be: number[];
  /** true for the terminator added by the null toggle */
  terminator?: boolean;
}

export const cpLabel = (cp: number): string => 'U+' + cp.toString(16).toUpperCase().padStart(4, '0');

export function charBreakdown(text: string, nullTerminator = false): CharInfo[] {
  const out: CharInfo[] = [];
  for (const ch of text) {
    const cp = ch.codePointAt(0) ?? 0;
    const le = Array.from(textToBytes(ch, 'utf-16le').bytes);
    out.push({
      char: ch,
      codePoint: cp,
      label: cpLabel(cp),
      ascii: cp <= 0x7f ? cp : null,
      utf8: Array.from(utf8Encode(ch)),
      utf16le: le,
      utf16be: Array.from(textToBytes(ch, 'utf-16be').bytes),
    });
  }
  if (nullTerminator) {
    out.push({ char: '\0', codePoint: 0, label: 'U+0000', ascii: 0, utf8: [0], utf16le: [0, 0], utf16be: [0, 0], terminator: true });
  }
  return out;
}

export interface Encoded {
  ascii: Uint8Array;
  /** characters an ASCII encoder could not store */
  nonAscii: number;
  utf8: Uint8Array;
  utf16le: Uint8Array;
  utf16be: Uint8Array;
}

export function encodeAll(text: string, nullTerminator = false): Encoded {
  const a = textToBytes(text, 'ascii');
  const cat = (b: Uint8Array, n: number) => {
    if (!nullTerminator) return b;
    const o = new Uint8Array(b.length + n);
    o.set(b);
    return o;
  };
  return {
    ascii: cat(a.bytes, 1),
    nonAscii: a.replaced,
    utf8: cat(utf8Encode(text), 1),
    utf16le: cat(textToBytes(text, 'utf-16le').bytes, 2),
    utf16be: cat(textToBytes(text, 'utf-16be').bytes, 2),
  };
}

export interface B64Group {
  /** 1 to 3 input bytes */
  bytes: number[];
  /** 24 bits, '0'/'1', padded with '0' where bytes are missing */
  bits: string;
  /** 4 six-bit values; null where padding '=' is written */
  indices: (number | null)[];
  chars: string[];
}

const B64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';

/** Splits bytes into the 3-byte groups Base64 works on, with the 4 output characters of each. */
export function base64Groups(bytes: Uint8Array, max = 64): B64Group[] {
  const out: B64Group[] = [];
  for (let i = 0; i < bytes.length && out.length < max; i += 3) {
    const g = Array.from(bytes.subarray(i, i + 3));
    const n = ((g[0] ?? 0) << 16) | ((g[1] ?? 0) << 8) | (g[2] ?? 0);
    const bits = n.toString(2).padStart(24, '0');
    const idx: (number | null)[] = [(n >> 18) & 63, (n >> 12) & 63, (n >> 6) & 63, n & 63];
    if (g.length < 3) idx[3] = null;
    if (g.length < 2) idx[2] = null;
    out.push({ bytes: g, bits, indices: idx, chars: idx.map((x) => (x === null ? '=' : B64[x])) });
  }
  return out;
}

export function base64OfText(text: string): string {
  return base64Encode(utf8Encode(text));
}
