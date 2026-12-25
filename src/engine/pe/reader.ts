/** Bounds-checked little-endian reader. Every read returns null instead of throwing. */

import type { Field, FieldValue } from './types';

export class Reader {
  readonly d: Uint8Array;
  readonly length: number;
  private dv: DataView;

  constructor(d: Uint8Array) {
    this.d = d;
    this.length = d.length;
    this.dv = new DataView(d.buffer, d.byteOffset, d.byteLength);
  }

  has(off: number, n: number): boolean {
    return Number.isInteger(off) && off >= 0 && n >= 0 && off + n <= this.length;
  }
  u8(off: number): number | null {
    return this.has(off, 1) ? this.d[off] : null;
  }
  u16(off: number): number | null {
    return this.has(off, 2) ? this.dv.getUint16(off, true) : null;
  }
  u32(off: number): number | null {
    return this.has(off, 4) ? this.dv.getUint32(off, true) : null;
  }
  u64(off: number): bigint | null {
    return this.has(off, 8) ? this.dv.getBigUint64(off, true) : null;
  }
  /** Bytes [off, off+n) clipped to the file. */
  slice(off: number, n: number): Uint8Array {
    if (!Number.isFinite(off) || off < 0 || off >= this.length || n <= 0) return new Uint8Array(0);
    return this.d.subarray(off, Math.min(this.length, off + n));
  }
  /** NUL-terminated byte string (Latin-1 decoding), at most `max` bytes. */
  cstr(off: number, max = 256): string | null {
    if (!this.has(off, 1)) return null;
    let s = '';
    for (let i = off; i < this.length && i < off + max; i++) {
      const c = this.d[i];
      if (c === 0) break;
      s += String.fromCharCode(c);
    }
    return s;
  }
  /** `count` UTF-16LE code units. */
  utf16(off: number, count: number): string | null {
    if (!this.has(off, count * 2)) return null;
    let s = '';
    for (let i = 0; i < count; i++) s += String.fromCharCode(this.dv.getUint16(off + i * 2, true));
    return s;
  }
  /** NUL-terminated UTF-16LE string, at most `maxChars`. */
  utf16z(off: number, maxChars = 1024, end = this.length): string | null {
    if (!this.has(off, 2)) return null;
    let s = '';
    for (let i = 0; i < maxChars; i++) {
      const p = off + i * 2;
      if (p + 2 > end || p + 2 > this.length) break;
      const c = this.dv.getUint16(p, true);
      if (c === 0) break;
      s += String.fromCharCode(c);
    }
    return s;
  }
}

export function hexOf(v: FieldValue, size: number): string {
  if (typeof v === 'string') return v;
  return '0x' + v.toString(16).padStart(size * 2, '0');
}

/**
 * Reads a numeric field (1, 2, 4 or 8 bytes) or a byte array (other sizes,
 * value = hex bytes). Returns null if the field is not fully inside the file.
 */
export function readField(r: Reader, name: string, offset: number, size: number, meaning: string, decoded?: string): Field | null {
  if (!r.has(offset, size)) return null;
  let value: FieldValue;
  if (size === 1) value = r.u8(offset) as number;
  else if (size === 2) value = r.u16(offset) as number;
  else if (size === 4) value = r.u32(offset) as number;
  else if (size === 8) value = r.u64(offset) as bigint;
  else value = Array.from(r.slice(offset, size), (b) => b.toString(16).padStart(2, '0')).join(' ');
  const f: Field = { name, offset, size, value, hex: hexOf(value, size), meaning };
  if (decoded !== undefined) f.decoded = decoded;
  return f;
}

export function num(f: Field | null | undefined): number {
  if (!f) return 0;
  return typeof f.value === 'number' ? f.value : typeof f.value === 'bigint' ? Number(f.value) : 0;
}

export function big(f: Field | null | undefined): bigint {
  if (!f) return 0n;
  return typeof f.value === 'bigint' ? f.value : typeof f.value === 'number' ? BigInt(f.value) : 0n;
}
