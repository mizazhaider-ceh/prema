// Answer parsing and the generic validators for every task kind. Pure functions, used by the lab page and the tests.
import type { CheckResult, LabCtx, LabEvent, TaskSpec, TaskValue } from "./spec";

export interface Verdict {
  ok: boolean;
  msg?: string;
}

const clean = (v: string) => v.trim().replace(/[\s_]+/g, "").replace(/,/g, "");

/** Parses hex: "0x1A", "1Ah", "1a", "0000001A". Returns null when it is not hex. */
export function parseHex(v: string): number | null {
  let t = clean(v).toLowerCase();
  if (t.startsWith("0x")) t = t.slice(2);
  else if (t.endsWith("h")) t = t.slice(0, -1);
  if (!/^[0-9a-f]{1,8}$/.test(t)) return null;
  return parseInt(t, 16) >>> 0;
}

/** Parses a decimal integer ("-5", "42"), or hex with an explicit 0x prefix / h suffix. */
export function parseNum(v: string): number | null {
  const t = clean(v).toLowerCase();
  if (/^-?\d+$/.test(t)) return Number(t);
  if (/^0x[0-9a-f]{1,8}$/.test(t) || /^[0-9][0-9a-f]{0,7}h$/.test(t)) return parseHex(t);
  return null;
}

const asU32 = (n: number) => n >>> 0;

/** A hex answer. A plain decimal that equals the value gets a helpful message instead of a pass. */
export function hexEq(v: string, expected: number): CheckResult {
  const n = parseHex(v);
  if (n === null) return { ok: false, msg: "Type a hex number, for example 0x1A or 1A." };
  if (n === asU32(expected)) return true;
  const t = clean(v);
  if (/^\d+$/.test(t) && Number(t) === expected) return { ok: false, msg: "That is the right number written in decimal. Type it in hex." };
  return false;
}

/** A decimal answer; 0x hex is also fine. Negative values also match their 32-bit pattern. */
export function numEq(v: string, expected: number): CheckResult {
  const n = parseNum(v);
  if (n === null) return { ok: false, msg: "Type a number, for example 42 or 0x2A." };
  if (n === expected || asU32(n) === asU32(expected)) return true;
  return false;
}

/** A register or memory value: hex by default (as debuggers show it), 0x hex, or decimal with a d suffix. */
export function valueEq(v: string, expected: number): CheckResult {
  const t = clean(v).toLowerCase();
  if (/^-\d+$/.test(t)) return asU32(Number(t)) === asU32(expected);
  if (/^\d+d$/.test(t)) return asU32(Number(t.slice(0, -1))) === asU32(expected);
  return hexEq(v, expected);
}

/** A number within a tolerance (decimals with a dot or comma). */
export function near(v: string, expected: number, tol: number): CheckResult {
  const n = Number(v.trim().replace(",", ".").replace(/\s*(s|sec|seconds|bits?)$/i, ""));
  if (!Number.isFinite(n) || v.trim() === "") return { ok: false, msg: "Type a number." };
  return Math.abs(n - expected) <= tol;
}

/** Exact text, ignoring spaces at the ends and quotes around it. Case sensitive by default. */
export function textEq(v: string, expected: string, opts: { caseless?: boolean } = {}): CheckResult {
  // accept the text as typed, in quotes, or as a C wide literal L"..."
  let t = v.trim().replace(/^L(?=["'])/, "").replace(/^["'`]+|["'`]+$/g, "");
  let e = expected;
  if (opts.caseless) {
    t = t.toLowerCase();
    e = e.toLowerCase();
  }
  if (t === e) return true;
  if (!opts.caseless && t.toLowerCase() === e.toLowerCase()) return { ok: false, msg: "Almost: check upper and lower case. Flags and paths are copied exactly." };
  return false;
}

/** A path or key: backslashes and case do not matter, HKCU/HKU forms are compared as typed. */
export function pathEq(v: string, expected: string): CheckResult {
  const n = (s: string) => s.trim().replace(/^["']|["']$/g, "").replace(/\\+/g, "\\").replace(/\\$/, "").toLowerCase();
  return n(v) === n(expected);
}

/** A list of hex bytes such as "4D 5A" or "4d5a". */
export function bytesEq(v: string, expected: number[]): CheckResult {
  const t = v.trim().replace(/0x/gi, "").replace(/[\s,]+/g, "");
  if (!/^([0-9a-f]{2})+$/i.test(t)) return { ok: false, msg: "Type hex bytes, for example 4D 5A." };
  const got = t.match(/../g)!.map((b) => parseInt(b, 16));
  return got.length === expected.length && got.every((b, i) => b === expected[i]);
}

export const hex8 = (n: number) => "0x" + asU32(n).toString(16).toUpperCase().padStart(8, "0");
export const hexN = (n: number, digits = 0) => "0x" + asU32(n).toString(16).toUpperCase().padStart(digits, "0");
export const hexBytes = (b: ArrayLike<number>) => Array.from(b, (x) => x.toString(16).toUpperCase().padStart(2, "0")).join(" ");

/** The options of a choice task (they may be computed). */
export function choiceOptions(task: { options: string[] | ((ctx: LabCtx) => string[]) }, ctx: LabCtx): string[] {
  return typeof task.options === "function" ? task.options(ctx) : task.options;
}

/** The rows of a match task (they may be computed). */
export function matchRows(task: { rows: string[] | ((ctx: LabCtx) => string[]) }, ctx: LabCtx): string[] {
  return typeof task.rows === "function" ? task.rows(ctx) : task.rows;
}

function norm(r: CheckResult): Verdict {
  if (r === true) return { ok: true };
  if (r === false) return { ok: false };
  return { ok: false, msg: r.msg };
}

const sameSet = (a: number[], b: number[]) => a.length === b.length && [...a].sort().every((x, i) => x === [...b].sort()[i]);

/** Checks one task value. Never throws: a broken value is just wrong. */
export function validate(task: TaskSpec, value: TaskValue, ctx: LabCtx): Verdict {
  try {
    switch (task.kind) {
      case "text":
        return typeof value === "string" ? norm(task.check(value, ctx)) : { ok: false };
      case "fields": {
        if (!Array.isArray(value) || value.length !== task.fields.length) return { ok: false };
        const parts = task.fields.map((f, i) => norm(f.check(String(value[i] ?? ""), ctx)));
        const bad = parts.findIndex((p) => !p.ok);
        if (bad < 0) return { ok: true };
        const okCount = parts.filter((p) => p.ok).length;
        return { ok: false, msg: `${task.fields[bad].label}: ${parts[bad].msg ?? "not right yet."}${okCount ? ` (${okCount} of ${parts.length} right)` : ""}` };
      }
      case "choice":
        return { ok: typeof value === "string" && Number(value) === task.correct(ctx), msg: typeof value === "string" ? task.why?.[Number(value)] : undefined };
      case "multi": {
        if (!Array.isArray(value)) return { ok: false };
        const got = (value as (string | number)[]).map(Number);
        return { ok: sameSet(got, task.correct(ctx)) };
      }
      case "match": {
        const rows = matchRows(task, ctx);
        if (!Array.isArray(value) || value.length !== rows.length) return { ok: false };
        const corr = task.correct(ctx);
        const wrong = corr.reduce<number>((n, c, i) => {
          const v = Number((value as (string | number)[])[i]);
          const ok = Array.isArray(c) ? c.includes(v) : c === v;
          return n + (ok ? 0 : 1);
        }, 0);
        return wrong ? { ok: false, msg: `${wrong} of ${rows.length} rows are not right yet.` } : { ok: true };
      }
      case "sequence": {
        if (!Array.isArray(value)) return { ok: false };
        const want = task.correct(ctx);
        const got = (value as (string | number)[]).map(Number);
        if (got.length === want.length && got.every((x, i) => x === want[i])) return { ok: true };
        const same = got.findIndex((x, i) => x !== want[i]);
        return { ok: false, msg: got.length < want.length && same < 0 ? "Right so far, but the path is longer." : `The first ${Math.max(0, same)} step(s) are right.` };
      }
      case "event":
        return value && typeof value === "object" && !Array.isArray(value) ? norm(task.match(value as LabEvent, ctx)) : { ok: false };
      case "checklist": {
        if (!Array.isArray(value)) return { ok: false };
        const v = value as string[];
        const ticks = v.slice(0, task.items.length);
        if (!task.items.every((_, i) => ticks[i] === "1")) return { ok: false, msg: "Tick every point you have honestly checked." };
        if (task.notes) {
          const lines = String(v[task.items.length] ?? "").split("\n").filter((l) => l.trim().length >= 8);
          if (lines.length < task.notes.minLines) return { ok: false, msg: `Write at least ${task.notes.minLines} lines in ${task.notes.label.toLowerCase()} (one idea per line).` };
        }
        return { ok: true };
      }
    }
  } catch {
    return { ok: false };
  }
}

/** The correct value of a task (used by the solution reveal and the tests). */
export function correctValue(task: TaskSpec, ctx: LabCtx): TaskValue {
  switch (task.kind) {
    case "text":
      return task.answer(ctx);
    case "fields":
      return task.fields.map((f) => f.answer(ctx));
    case "choice":
      return String(task.correct(ctx));
    case "multi":
      return task.correct(ctx).map(String);
    case "match":
      return task.correct(ctx).map((c) => String(Array.isArray(c) ? c[0] : c));
    case "sequence":
      return task.correct(ctx);
    case "event":
      return task.sample(ctx);
    case "checklist":
      return [...task.items.map(() => "1"), ...(task.notes ? [Array.from({ length: task.notes.minLines }, (_, i) => `Hypothesis ${i + 1}: an idea written here`).join("\n")] : [])];
  }
}

/** A typical wrong value (tests). */
export function wrongValue(task: TaskSpec, ctx: LabCtx): TaskValue {
  switch (task.kind) {
    case "text":
      return task.wrong ?? "not the answer";
    case "fields":
      return task.fields.map((f) => f.wrong ?? "not the answer");
    case "choice":
      return String((task.correct(ctx) + 1) % choiceOptions(task, ctx).length);
    case "multi": {
      const c = task.correct(ctx);
      return c.length === task.options.length ? [] : task.options.map((_, i) => String(i));
    }
    case "match":
      return task.correct(ctx).map((c) => String(((Array.isArray(c) ? c[0] : c) + 1) % task.options.length)).map((v, i, a) => (i === 0 ? v : a[i]));
    case "sequence":
      return [...task.correct(ctx)].reverse().concat([0]);
    case "event":
      return { type: "nothing-happened" };
    case "checklist":
      return [];
  }
}

/** A small deterministic random generator (mulberry32). */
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

/** Memoise a zero-argument computation (engine work runs once, on first use). */
export function lazy<T>(fn: () => T): () => T {
  let done = false;
  let v: T;
  return () => {
    if (!done) {
      v = fn();
      done = true;
    }
    return v;
  };
}
