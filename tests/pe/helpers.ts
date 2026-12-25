import { execFileSync } from 'node:child_process';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { SAMPLES, sampleBytes } from '../../src/samples/samples';

export const ORACLE = join(dirname(fileURLToPath(import.meta.url)), 'oracle.py');
const dir = mkdtempSync(join(tmpdir(), 'mihx01-pe-'));

/** Writes bytes to a temp file and returns its path. */
export function tempFile(name: string, bytes: Uint8Array): string {
  const p = join(dir, name);
  writeFileSync(p, bytes);
  return p;
}

export interface SampleOnDisk {
  name: string;
  bytes: Uint8Array;
  path: string;
}

export function samplesOnDisk(): SampleOnDisk[] {
  return SAMPLES.map((s) => {
    const bytes = sampleBytes(s);
    return { name: s.name, bytes, path: tempFile(s.name, bytes) };
  });
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type OracleResult = any;

export function runOracle(path: string, rvas: number[] = [], offsets: number[] = []): OracleResult {
  const out = execFileSync('python3', [ORACLE], {
    input: JSON.stringify({ file: path, rvas, offsets }),
    maxBuffer: 64 * 1024 * 1024,
  });
  return JSON.parse(out.toString('utf8'));
}

export function runText(cmd: string, args: string[]): string {
  return execFileSync(cmd, args, { maxBuffer: 64 * 1024 * 1024 }).toString('latin1');
}

/** Small deterministic PRNG (mulberry32) so failures are reproducible. */
export function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
