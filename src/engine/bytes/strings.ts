/**
 * String extraction, matching GNU `strings -a` rules:
 *
 * - ASCII: a character is "printable" when it is 0x20..0x7E or TAB (0x09),
 *   exactly like GNU strings' default 7-bit mode. A run of at least
 *   `minLength` such bytes is a string. Newline, CR and other control bytes
 *   end a string.
 * - UTF-16LE: each character is two bytes, low byte printable (same rule) and
 *   high byte 0x00 (`strings -el`). Only Latin-1-range ASCII text is found,
 *   like GNU strings.
 * - Scanning order follows GNU strings exactly: when a character fails, the next
 *   attempt starts one byte after the start of the failing character. For
 *   UTF-16 this means a string can start at an odd offset, as in GNU strings.
 *
 * Offsets are file offsets of the first byte of the string.
 */

export type StringEncoding = 'ascii' | 'utf-16le';

export interface ExtractedString {
  /** File offset of the first byte. */
  offset: number;
  encoding: StringEncoding;
  text: string;
  /** Length in bytes in the file. */
  byteLength: number;
  /** PE section name, when a locator was given and the offset is in a section. */
  section?: string | null;
  /** RVA of the first byte, when a locator was given and the offset is mapped. */
  rva?: number | null;
}

/** Maps a file offset to its PE section and RVA (see pe/address.ts `peLocator`). */
export type OffsetLocator = (offset: number) => { section: string | null; rva: number | null } | null;

export interface StringOptions {
  /** Minimum length in characters (default 4, like GNU strings). */
  minLength?: number;
  /** Which encodings to scan (default both). */
  encodings?: StringEncoding[];
  /** Treat TAB as printable (default true, matches GNU strings). */
  includeTab?: boolean;
  /** Stop after this many strings in total (default 200000). */
  maxStrings?: number;
  /** Optional PE locator to attach section and RVA. */
  locate?: OffsetLocator;
}

function isPrintable(c: number, tab: boolean): boolean {
  return (c >= 0x20 && c <= 0x7e) || (tab && c === 0x09);
}

function scan(
  data: Uint8Array,
  width: 1 | 2,
  enc: StringEncoding,
  min: number,
  tab: boolean,
  out: ExtractedString[],
  limit: number,
): void {
  const n = data.length;
  let pos = 0;
  const readChar = (p: number): number => {
    if (p + width > n) return -1; // EOF
    if (width === 1) return data[p];
    return data[p] | (data[p + 1] << 8);
  };
  const ok = (c: number) => c >= 0 && c <= 0xff && isPrintable(c, tab);
  while (pos + width <= n && out.length < limit) {
    const start = pos;
    let count = 0;
    let p = pos;
    let failedAt = -1;
    // try to read `min` printable characters
    while (count < min) {
      const c = readChar(p);
      if (c < 0) return; // EOF inside a short run: GNU prints nothing
      if (!ok(c)) { failedAt = p; break; }
      p += width;
      count++;
    }
    if (failedAt >= 0) {
      pos = failedAt + 1;
      continue;
    }
    // extend the run
    for (;;) {
      const c = readChar(p);
      if (c < 0) break;
      if (!ok(c)) { failedAt = p; break; }
      p += width;
      count++;
    }
    let text = '';
    for (let q = start; q < p; q += width) text += String.fromCharCode(data[q]);
    out.push({ offset: start, encoding: enc, text, byteLength: p - start });
    pos = failedAt >= 0 ? failedAt + 1 : p;
    if (failedAt < 0) return; // reached EOF
  }
}

/** Extracts ASCII and/or UTF-16LE strings, sorted by offset then encoding. */
export function extractStrings(data: Uint8Array, options: StringOptions = {}): ExtractedString[] {
  const min = Math.max(1, Math.floor(options.minLength ?? 4));
  const encs = options.encodings ?? ['ascii', 'utf-16le'];
  const tab = options.includeTab ?? true;
  const limit = options.maxStrings ?? 200000;
  const out: ExtractedString[] = [];
  if (encs.includes('ascii')) scan(data, 1, 'ascii', min, tab, out, limit);
  if (encs.includes('utf-16le')) scan(data, 2, 'utf-16le', min, tab, out, limit);
  out.sort((a, b) => a.offset - b.offset || (a.encoding < b.encoding ? -1 : a.encoding > b.encoding ? 1 : 0));
  if (options.locate) {
    for (const s of out) {
      const loc = options.locate(s.offset);
      s.section = loc ? loc.section : null;
      s.rva = loc ? loc.rva : null;
    }
  }
  return out;
}

/** Formats like `strings -t d`: offset right-aligned in 7 columns, a space, the text. */
export function formatGnuStyle(list: ExtractedString[]): string {
  return list.map((s) => `${String(s.offset).padStart(7, ' ')} ${s.text}`).join('\n');
}

/** Simple filter helper for the UI: case-insensitive substring or RegExp. */
export function filterStrings(list: ExtractedString[], query: string | RegExp): ExtractedString[] {
  if (typeof query === 'string') {
    const q = query.toLowerCase();
    return list.filter((s) => s.text.toLowerCase().includes(q));
  }
  return list.filter((s) => query.test(s.text));
}
