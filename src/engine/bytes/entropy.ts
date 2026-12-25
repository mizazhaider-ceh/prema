/** Shannon entropy in bits per byte (0 = all bytes equal, 8 = perfectly random). */
export function shannonEntropy(data: Uint8Array, start = 0, end = data.length): number {
  const s = Math.max(0, Math.min(start, data.length));
  const e = Math.max(s, Math.min(end, data.length));
  const n = e - s;
  if (n === 0) return 0;
  const counts = new Uint32Array(256);
  for (let i = s; i < e; i++) counts[data[i]]++;
  let h = 0;
  for (let i = 0; i < 256; i++) {
    const c = counts[i];
    if (c) {
      const p = c / n;
      h -= p * Math.log2(p);
    }
  }
  return h;
}

export interface EntropyBlock {
  offset: number;
  size: number;
  entropy: number;
}

/** Entropy of consecutive fixed-size blocks (the last block may be shorter). */
export function blockEntropy(data: Uint8Array, blockSize = 256, start = 0, end = data.length): EntropyBlock[] {
  const size = Math.max(1, Math.floor(blockSize));
  const out: EntropyBlock[] = [];
  const e = Math.min(end, data.length);
  for (let off = Math.max(0, start); off < e; off += size) {
    const stop = Math.min(off + size, e);
    out.push({ offset: off, size: stop - off, entropy: shannonEntropy(data, off, stop) });
  }
  return out;
}

/** Plain-English band for an entropy value, for teaching. */
export function entropyLabel(h: number): string {
  if (h < 1) return 'very low: mostly one repeated byte (padding or zeros)';
  if (h < 4.5) return 'low: text, tables or sparse data';
  if (h < 6.5) return 'medium: normal machine code or mixed data';
  if (h < 7.2) return 'high: dense code or partly compressed data';
  return 'very high: compressed or encrypted data (packed?)';
}
