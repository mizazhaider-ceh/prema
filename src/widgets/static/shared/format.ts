/** Small formatting and byte-reading helpers shared by the static-analysis widgets. */

export const hx = (n: number | bigint, digits = 0): string => '0x' + n.toString(16).toUpperCase().padStart(digits, '0');
export const hxl = (n: number | bigint, digits = 0): string => n.toString(16).toUpperCase().padStart(digits, '0');
export const b2 = (b: number): string => (b & 0xff).toString(16).toUpperCase().padStart(2, '0');

export function bytesHex(bytes: Uint8Array | number[], sep = ' '): string {
  let s = '';
  for (let i = 0; i < bytes.length; i++) s += (i ? sep : '') + b2(bytes[i]);
  return s;
}

/** Thousands separators with a thin, fixed format ("57,856"). */
export const num = (n: number): string => n.toLocaleString('en-US');

export function fmtSize(n: number): string {
  if (n < 1024) return `${num(n)} bytes`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB (${num(n)} bytes)`;
  return `${(n / 1024 / 1024).toFixed(2)} MB (${num(n)} bytes)`;
}

/**
 * Parses an address typed by a learner. "0x3C", "3C", "3ch" and "h3C" are hex.
 * "#60" or "60d" is decimal. Plain digits are read as hex (hex editors work in hex)
 * unless `defaultBase` is 10.
 */
export function parseAddress(text: string, defaultBase: 16 | 10 = 16): number | null {
  let t = text.trim().replace(/[_\s`']/g, '');
  if (!t) return null;
  let base: number = defaultBase;
  if (/^0x/i.test(t)) { base = 16; t = t.slice(2); }
  else if (/^#/.test(t)) { base = 10; t = t.slice(1); }
  else if (/^[0-9a-f]+h$/i.test(t)) { base = 16; t = t.slice(0, -1); }
  else if (/^[0-9]+d$/i.test(t)) { base = 10; t = t.slice(0, -1); }
  if (!t) return null;
  if (base === 16 && !/^[0-9a-f]+$/i.test(t)) return null;
  if (base === 10 && !/^[0-9]+$/.test(t)) return null;
  const v = parseInt(t, base);
  return Number.isFinite(v) && v <= Number.MAX_SAFE_INTEGER ? v : null;
}

/** Same as parseAddress but returns a bigint (for 64-bit VAs). */
export function parseBigAddress(text: string): bigint | null {
  let t = text.trim().replace(/[_\s`']/g, '');
  if (!t) return null;
  if (/^0x/i.test(t)) t = t.slice(2);
  else if (/^[0-9a-f]+h$/i.test(t)) t = t.slice(0, -1);
  if (!/^[0-9a-f]{1,16}$/i.test(t)) return null;
  return BigInt('0x' + t);
}

export function readUint(d: Uint8Array, off: number, size: number, le = true): bigint | null {
  if (off < 0 || off + size > d.length) return null;
  let v = 0n;
  for (let i = 0; i < size; i++) {
    const b = BigInt(d[le ? off + size - 1 - i : off + i]);
    v = (v << 8n) | b;
  }
  return v;
}

export function toSignedBig(v: bigint, bits: number): bigint {
  const top = 1n << BigInt(bits - 1);
  return v >= top ? v - (1n << BigInt(bits)) : v;
}

/** u32 seconds since 1970 as an ISO UTC string, or null if outside 1980..2100. */
export function unixTime(v: number): string | null {
  if (v < 315532800 || v > 4102444800) return null;
  return new Date(v * 1000).toISOString().replace('.000Z', 'Z');
}

/** Windows FILETIME (100 ns ticks since 1601) as ISO, or null when implausible. */
export function fileTime(v: bigint): string | null {
  const ms = Number(v / 10000n) - 11644473600000;
  if (ms < 315532800000 || ms > 4102444800000) return null;
  return new Date(ms).toISOString();
}

export function float32(d: Uint8Array, off: number, le = true): number | null {
  if (off + 4 > d.length) return null;
  return new DataView(d.buffer, d.byteOffset + off, 4).getFloat32(0, le);
}
export function float64(d: Uint8Array, off: number, le = true): number | null {
  if (off + 8 > d.length) return null;
  return new DataView(d.buffer, d.byteOffset + off, 8).getFloat64(0, le);
}

export const printable = (b: number): string => (b >= 0x20 && b <= 0x7e ? String.fromCharCode(b) : '.');

/** Copies text to the clipboard where the browser allows it. Resolves false if it could not. */
export async function copyText(text: string): Promise<boolean> {
  try {
    if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch { /* fall through */ }
  try {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.setAttribute('readonly', '');
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    const ok = document.execCommand?.('copy') ?? false;
    ta.remove();
    return ok;
  } catch {
    return false;
  }
}

/** Saves a blob through a temporary link. Works from file:// pages. */
export function downloadBlob(data: BlobPart, name: string, type = 'application/octet-stream'): void {
  if (typeof URL === 'undefined' || !URL.createObjectURL) return;
  const url = URL.createObjectURL(new Blob([data], { type }));
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** Lets the browser paint before a long synchronous step. */
export const yieldToBrowser = (): Promise<void> => new Promise((r) => setTimeout(r, 0));

export function clamp(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}
