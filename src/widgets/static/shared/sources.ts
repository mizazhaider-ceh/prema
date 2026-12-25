/**
 * Where the bytes come from: a built-in training sample or a file the learner opened.
 * User files live only in this page's memory (shared between widgets on the page) and are
 * never uploaded, saved or executed.
 */
import { useMemo, useState, useSyncExternalStore } from 'react';
import { SAMPLES, sampleBytes, type SampleFile } from '../../../samples/samples';
import { parsePE, type PEFile } from '../../../engine/pe';

export const MAX_FILE_BYTES = 64 * 1024 * 1024;

export interface UserFile {
  id: string;
  name: string;
  bytes: Uint8Array;
  addedAt: number;
}

export interface Source {
  key: string;
  name: string;
  kind: 'sample' | 'user';
  bytes: Uint8Array;
  sample?: SampleFile;
}

// ---------------------------------------------------------------- sample bytes cache
const sampleCache = new Map<string, Uint8Array>();
export function getSampleBytes(name: string): Uint8Array | null {
  const s = SAMPLES.find((x) => x.name === name);
  if (!s) return null;
  let b = sampleCache.get(name);
  if (!b) {
    b = sampleBytes(s);
    sampleCache.set(name, b);
  }
  return b;
}

// ---------------------------------------------------------------- parsed PE cache
const peCache = new WeakMap<Uint8Array, PEFile>();
/** parsePE with a per-buffer cache (parsePE never throws). */
export function getPE(bytes: Uint8Array): PEFile {
  let pe = peCache.get(bytes);
  if (!pe) {
    pe = parsePE(bytes);
    peCache.set(bytes, pe);
  }
  return pe;
}

// ---------------------------------------------------------------- user file store
let userFiles: UserFile[] = [];
const listeners = new Set<() => void>();
let counter = 0;

function emit(): void {
  for (const l of listeners) l();
}

export const fileStore = {
  list: (): UserFile[] => userFiles,
  get: (id: string): UserFile | undefined => userFiles.find((f) => f.id === id),
  add(name: string, bytes: Uint8Array): UserFile {
    const f: UserFile = { id: `u${++counter}`, name, bytes, addedAt: Date.now() };
    userFiles = [...userFiles, f];
    emit();
    return f;
  },
  remove(id: string): void {
    userFiles = userFiles.filter((f) => f.id !== id);
    emit();
  },
  subscribe(l: () => void): () => void {
    listeners.add(l);
    return () => listeners.delete(l);
  },
};

export function useUserFiles(): UserFile[] {
  return useSyncExternalStore(fileStore.subscribe, fileStore.list, fileStore.list);
}

export function sampleKey(name: string): string {
  return `sample:${name}`;
}

export function resolveSource(key: string): Source | null {
  if (key.startsWith('sample:')) {
    const name = key.slice(7);
    const bytes = getSampleBytes(name);
    if (!bytes) return null;
    return { key, name, kind: 'sample', bytes, sample: SAMPLES.find((s) => s.name === name) };
  }
  if (key.startsWith('user:')) {
    const f = fileStore.get(key.slice(5));
    if (!f) return null;
    return { key, name: f.name, kind: 'user', bytes: f.bytes };
  }
  return null;
}

/** Reads a File into memory, refusing files over the size limit. */
export function readUserFile(file: File, limit = MAX_FILE_BYTES): Promise<UserFile> {
  return new Promise((resolve, reject) => {
    if (file.size > limit) {
      reject(new Error(`${file.name} is ${(file.size / 1048576).toFixed(1)} MB. The limit is ${limit / 1048576} MB, so the page stays responsive.`));
      return;
    }
    const r = new FileReader();
    r.onerror = () => reject(new Error(`The browser could not read ${file.name}.`));
    r.onload = () => {
      const buf = r.result as ArrayBuffer;
      resolve(fileStore.add(file.name, new Uint8Array(buf)));
    };
    r.readAsArrayBuffer(file);
  });
}

/**
 * Source selection state for a widget. `initial` is a sample name from the lesson config;
 * unknown names fall back to `fallback`.
 */
export function useSource(initial: string | undefined, fallback = 'trainer01.exe'): {
  source: Source;
  sourceKey: string;
  setSourceKey: (k: string) => void;
} {
  const start = initial && getSampleBytes(initial) ? initial : fallback;
  const [sourceKey, setSourceKey] = useState(sampleKey(start));
  const files = useUserFiles();
  const source = useMemo(
    () => resolveSource(sourceKey) ?? resolveSource(sampleKey(fallback))!,
    // files: a removed user file falls back to the sample
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [sourceKey, files],
  );
  return { source, sourceKey: source.key, setSourceKey };
}
