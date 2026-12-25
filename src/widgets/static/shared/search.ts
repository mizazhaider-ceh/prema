/** Byte pattern search for the hex viewer. */
import { parseHexInput, textToBytes } from '../../../engine/bytes';

export type SearchKind = 'hex' | 'ascii' | 'utf16';

export function makeNeedle(text: string, kind: SearchKind): { bytes: Uint8Array; error: string | null } {
  if (kind === 'hex') {
    const r = parseHexInput(text);
    return { bytes: r.bytes, error: r.error };
  }
  if (!text) return { bytes: new Uint8Array(0), error: null };
  const r = textToBytes(text, kind === 'ascii' ? 'ascii' : 'utf-16le');
  return { bytes: r.bytes, error: r.replaced ? 'Some characters are not ASCII; they were searched as "?".' : null };
}

const lower = (b: number) => (b >= 0x41 && b <= 0x5a ? b | 0x20 : b);

/** All start offsets of `needle` in `data` (overlapping), up to `max`. */
export function findAll(data: Uint8Array, needle: Uint8Array, opts: { ignoreCase?: boolean; max?: number } = {}): { hits: number[]; capped: boolean } {
  const max = opts.max ?? 5000;
  const hits: number[] = [];
  const n = needle.length;
  if (!n || n > data.length) return { hits, capped: false };
  const ic = !!opts.ignoreCase;
  const nd = ic ? needle.map(lower) : needle;
  const first = nd[0];
  outer: for (let i = 0; i + n <= data.length; i++) {
    const b = ic ? lower(data[i]) : data[i];
    if (b !== first) continue;
    for (let j = 1; j < n; j++) {
      const c = ic ? lower(data[i + j]) : data[i + j];
      if (c !== nd[j]) continue outer;
    }
    hits.push(i);
    if (hits.length >= max) return { hits, capped: true };
  }
  return { hits, capped: false };
}
