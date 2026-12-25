import { useEffect, useState } from 'react';
import { hashAll, type FileHashes } from '../../../engine/bytes';

const cache = new WeakMap<Uint8Array, FileHashes>();

/** Hashes of a buffer. Small buffers are hashed at once; big ones after the browser paints. */
export function hashesNow(bytes: Uint8Array): FileHashes {
  let h = cache.get(bytes);
  if (!h) {
    h = hashAll(bytes);
    cache.set(bytes, h);
  }
  return h;
}

export function useHashes(bytes: Uint8Array): FileHashes | null {
  const cached = cache.get(bytes) ?? (bytes.length <= 1 << 20 ? hashesNow(bytes) : null);
  const [, force] = useState(0);
  useEffect(() => {
    if (cache.get(bytes)) return;
    const t = setTimeout(() => {
      hashesNow(bytes);
      force((x) => x + 1);
    }, 30);
    return () => clearTimeout(t);
  }, [bytes]);
  return cached;
}
