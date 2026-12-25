/** Number base and two's complement logic for the base converter (BigInt, exact for 64 bits). */

export type Width = 8 | 16 | 32 | 64;
export type Base = 2 | 8 | 10 | 16;

export const maskOf = (w: Width): bigint => (1n << BigInt(w)) - 1n;

export interface ParseResult {
  /** unsigned value, already cut to the width */
  value: bigint | null;
  error: string | null;
  /** true when the typed number did not fit and high bits were dropped */
  truncated: boolean;
}

/**
 * Parses text typed in one base. Decimal may be negative (stored as two's complement).
 * Hex accepts 0x, h suffix, spaces and underscores; binary accepts 0b and spaces.
 */
export function parseNumber(text: string, base: Base, width: Width): ParseResult {
  let t = text.trim().replace(/[\s_']/g, '');
  if (!t) return { value: null, error: 'Type a number.', truncated: false };
  let neg = false;
  if (t.startsWith('-')) {
    if (base !== 10) return { value: null, error: 'Only decimal numbers can have a minus sign here.', truncated: false };
    neg = true;
    t = t.slice(1);
  } else if (t.startsWith('+')) t = t.slice(1);
  if (base === 16) t = t.replace(/^0x/i, '').replace(/h$/i, '');
  if (base === 2) t = t.replace(/^0b/i, '');
  if (base === 8) t = t.replace(/^0o/i, '');
  const valid = { 2: /^[01]+$/, 8: /^[0-7]+$/, 10: /^[0-9]+$/, 16: /^[0-9a-f]+$/i }[base];
  if (!t || !valid.test(t)) {
    const what = { 2: 'only 0 and 1', 8: 'digits 0 to 7', 10: 'digits 0 to 9', 16: 'digits 0-9 and A-F' }[base];
    return { value: null, error: `Use ${what}.`, truncated: false };
  }
  let v = 0n;
  const B = BigInt(base);
  for (const ch of t.toLowerCase()) v = v * B + BigInt(parseInt(ch, 16));
  const m = maskOf(width);
  if (neg) {
    const min = 1n << BigInt(width - 1);
    if (v > min) return { value: (-v) & m, error: null, truncated: true };
    return { value: (-v) & m, error: null, truncated: false };
  }
  return { value: v & m, error: null, truncated: v > m };
}

export function toSigned(u: bigint, width: Width): bigint {
  const top = 1n << BigInt(width - 1);
  return u & top ? u - (1n << BigInt(width)) : u;
}

export interface Views {
  unsigned: string;
  signed: string;
  hex: string;
  bin: string;
  oct: string;
  /** memory order on a little-endian CPU (x86, x64, ARM in Windows) */
  bytesLE: number[];
  bytesBE: number[];
  negative: boolean;
}

export function views(u: bigint, width: Width): Views {
  const v = u & maskOf(width);
  const s = toSigned(v, width);
  const nbytes = width / 8;
  const be: number[] = [];
  for (let i = nbytes - 1; i >= 0; i--) be.push(Number((v >> BigInt(i * 8)) & 0xffn));
  const bin = v.toString(2).padStart(width, '0');
  return {
    unsigned: v.toString(10),
    signed: s.toString(10),
    hex: '0x' + v.toString(16).toUpperCase().padStart(width / 4, '0'),
    bin: bin.replace(/(.{4})(?=.)/g, '$1 '),
    oct: '0o' + v.toString(8),
    bytesBE: be,
    bytesLE: [...be].reverse(),
    negative: s < 0n,
  };
}

/** Plain-English explanation of the signed reading. */
export function signedExplanation(u: bigint, width: Width): string {
  const s = toSigned(u, width);
  if (s >= 0n) return `The top bit (bit ${width - 1}) is 0, so signed and unsigned readings are the same: ${s}.`;
  return `The top bit (bit ${width - 1}) is 1, so as a signed number it is negative: ${u} − 2^${width} = ${s}.`;
}
