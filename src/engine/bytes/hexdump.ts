/** Hex view helpers. */

export interface HexRow {
  /** Offset of the first byte of the row (baseOffset added). */
  offset: number;
  /** Two-digit lowercase hex per byte; may be shorter than width on the last row. */
  hex: string[];
  /** Printable ASCII view, '.' for anything outside 0x20..0x7E. */
  ascii: string;
  bytes: Uint8Array;
}

export interface HexRowOptions {
  start?: number;
  length?: number;
  width?: number;
  /** Added to displayed offsets (for example a section's file offset or an RVA). */
  baseOffset?: number;
}

export function byteToHex(b: number): string {
  return (b & 0xff).toString(16).padStart(2, '0');
}

export function bytesToHexString(bytes: Uint8Array, sep = ' '): string {
  return Array.from(bytes, byteToHex).join(sep);
}

export function toPrintable(b: number): string {
  return b >= 0x20 && b <= 0x7e ? String.fromCharCode(b) : '.';
}

/** Splits a range of bytes into rows. Out-of-range requests are clamped. */
export function hexRows(data: Uint8Array, opts: HexRowOptions = {}): HexRow[] {
  const width = Math.max(1, Math.floor(opts.width ?? 16));
  const start = Math.max(0, Math.min(opts.start ?? 0, data.length));
  const end = Math.min(data.length, start + Math.max(0, opts.length ?? data.length - start));
  const base = opts.baseOffset ?? 0;
  const rows: HexRow[] = [];
  for (let off = start; off < end; off += width) {
    const slice = data.subarray(off, Math.min(off + width, end));
    rows.push({
      offset: base + off - start + (opts.baseOffset === undefined ? start : 0),
      hex: Array.from(slice, byteToHex),
      ascii: Array.from(slice, toPrintable).join(''),
      bytes: slice,
    });
  }
  return rows;
}

/** Classic text hexdump: "00000000  4d 5a 90 00 ...  |MZ..|". */
export function formatHexdump(data: Uint8Array, opts: HexRowOptions = {}): string {
  const width = Math.max(1, Math.floor(opts.width ?? 16));
  return hexRows(data, opts)
    .map((r) => {
      const hex = r.hex.join(' ').padEnd(width * 3 - 1, ' ');
      return `${r.offset.toString(16).padStart(8, '0')}  ${hex}  |${r.ascii}|`;
    })
    .join('\n');
}

/** Formats a number as 0x-prefixed uppercase-free hex with optional zero padding. */
export function hex(value: number | bigint, digits = 0): string {
  const s = value.toString(16);
  return '0x' + s.padStart(digits, '0');
}
