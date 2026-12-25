/** Small seeded PRNG (mulberry32). Same seed, same data, every time. */
export interface Rng {
  next(): number;
  int(min: number, max: number): number;
  pick<T>(items: readonly T[]): T;
  chance(p: number): boolean;
  weighted<T>(items: readonly (readonly [T, number])[]): T;
  hex(bytes: number): string;
}

export function createRng(seed: number): Rng {
  let a = seed >>> 0;
  const next = () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const int = (min: number, max: number) => min + Math.floor(next() * (max - min + 1));
  return {
    next,
    int,
    pick: (items) => items[Math.floor(next() * items.length)],
    chance: (p) => next() < p,
    weighted: (items) => {
      const total = items.reduce((s, [, w]) => s + w, 0);
      let r = next() * total;
      for (const [v, w] of items) {
        r -= w;
        if (r <= 0) return v;
      }
      return items[items.length - 1][0];
    },
    hex: (bytes) => {
      const out: string[] = [];
      for (let i = 0; i < bytes; i++) out.push(int(0, 255).toString(16).toUpperCase().padStart(2, "0"));
      return out.join(" ");
    },
  };
}

/** 100 ns ticks per unit */
export const MS = 10_000;
export const SEC = 10_000_000;

export function clock(h: number, m: number, s: number, ms = 0): number {
  return (h * 3600 + m * 60 + s) * SEC + Math.round(ms * MS);
}

/** Procmon style time of day: 14:02:11.4821305 */
export function formatTime(t: number): string {
  const totalSec = Math.floor(t / SEC);
  const frac = Math.floor(t - totalSec * SEC);
  const h = Math.floor(totalSec / 3600);
  const m = Math.floor((totalSec % 3600) / 60);
  const s = totalSec % 60;
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}.${String(frac).padStart(7, "0")}`;
}

/** Short clock: 14:02:11.482 */
export function formatShort(t: number): string {
  return formatTime(t).slice(0, 12);
}

/** Seconds as "60.2 s" */
export function formatSeconds(ticks: number, digits = 1): string {
  return `${(ticks / SEC).toFixed(digits)} s`;
}

export function hex32(n: number): string {
  return "0x" + (n >>> 0).toString(16).padStart(8, "0");
}

export function hex64(n: number): string {
  return "0x" + Math.floor(n).toString(16).padStart(12, "0");
}

/** "1,236,992" */
export function groupDigits(n: number): string {
  return String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, ",");
}
