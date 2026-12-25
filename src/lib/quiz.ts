/** Answer checking for the three question types. Pure functions, unit tested. */
import type { Question } from "./content";

export type Response = number | number[] | string;

export function normalizeHex(s: string): string | null {
  let t = s.trim().toLowerCase().replace(/[\s_]/g, "");
  if (t.startsWith("0x")) t = t.slice(2);
  else if (t.endsWith("h") && /^[0-9a-f]+h$/.test(t)) t = t.slice(0, -1);
  if (!t || !/^[0-9a-f]+$/.test(t)) return null;
  t = t.replace(/^0+(?=.)/, "");
  return t;
}

export function normalizeNumber(s: string): number | null {
  const t = s.trim().replace(/[\s_,]/g, "");
  if (!t) return null;
  if (/^[-+]?0x[0-9a-f]+$/i.test(t)) {
    const neg = t.startsWith("-");
    const v = parseInt(t.replace(/^[-+]/, ""), 16);
    return neg ? -v : v;
  }
  if (!/^[-+]?(\d+\.?\d*|\.\d+)(e[-+]?\d+)?$/i.test(t)) return null;
  return Number(t);
}

export function normalizeText(s: string): string {
  return s.trim().replace(/\s+/g, " ").toLowerCase();
}

export function checkInput(value: string, accept: string[], format: Question["format"] = "text"): boolean {
  if (!accept.length) return false;
  if (format === "hex") {
    const v = normalizeHex(value);
    return v !== null && accept.some((a) => normalizeHex(a) === v);
  }
  if (format === "number") {
    const v = normalizeNumber(value);
    return v !== null && accept.some((a) => normalizeNumber(a) === v);
  }
  const v = normalizeText(value);
  return v.length > 0 && accept.some((a) => normalizeText(a) === v);
}

export function sameSet(a: number[], b: number[]): boolean {
  const x = [...new Set(a)].sort((m, n) => m - n);
  const y = [...new Set(b)].sort((m, n) => m - n);
  return x.length === y.length && x.every((v, i) => v === y[i]);
}

export function checkAnswer(q: Pick<Question, "type" | "answer" | "accept" | "format">, r: Response): boolean {
  if (q.type === "mcq") return typeof r === "number" && r === q.answer;
  if (q.type === "multi") return Array.isArray(r) && Array.isArray(q.answer) && sameSet(r, q.answer);
  if (q.type === "input") return typeof r === "string" && checkInput(r, q.accept ?? [], q.format ?? "text");
  return false;
}

/** Indexes of the correct options of a choice question. */
export function correctIndexes(q: Pick<Question, "type" | "answer">): number[] {
  if (q.type === "mcq" && typeof q.answer === "number") return [q.answer];
  if (q.type === "multi" && Array.isArray(q.answer)) return q.answer;
  return [];
}

/** Score as a whole percent. */
export function scorePercent(correct: number, total: number): number {
  return total > 0 ? Math.round((correct / total) * 100) : 0;
}

/** Deterministic shuffle (seeded) so a practice set is stable while it is open. */
export function shuffle<T>(items: T[], seed: number): T[] {
  const a = items.slice();
  let s = seed >>> 0 || 1;
  for (let i = a.length - 1; i > 0; i--) {
    s = (s * 1664525 + 1013904223) >>> 0;
    const j = s % (i + 1);
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}
