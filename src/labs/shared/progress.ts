// Saved progress inside one lab (localStorage key per lab). Pure functions plus a small React hook.
import { useCallback, useEffect, useState } from "react";
import type { TaskValue } from "./spec";

export const LAB_KEY_PREFIX = "mihx01.lab.";
export const labKey = (id: string) => LAB_KEY_PREFIX + id;

export interface LabProgress {
  v: 1;
  seed: number;
  /** task id -> the value that passed */
  passed: Record<string, TaskValue>;
  /** task id -> what is typed or picked now (not yet passed) */
  drafts: Record<string, TaskValue>;
  /** task id -> hints shown */
  hints: Record<string, number>;
  /** task id -> wrong attempts */
  wrong: Record<string, number>;
  /** tasks whose answer was revealed before they passed */
  revealed: string[];
  solutionOpen: boolean;
  /** onComplete was already called for this run */
  reported: boolean;
  score?: number;
}

export function newProgress(seed = (Math.random() * 0x7fffffff) | 0): LabProgress {
  return { v: 1, seed, passed: {}, drafts: {}, hints: {}, wrong: {}, revealed: [], solutionOpen: false, reported: false };
}

const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);
const numMap = (v: unknown): Record<string, number> =>
  isObj(v) ? Object.fromEntries(Object.entries(v).filter(([, n]) => typeof n === "number" && Number.isFinite(n) && n >= 0)) as Record<string, number> : {};
const valMap = (v: unknown): Record<string, TaskValue> => (isObj(v) ? (v as Record<string, TaskValue>) : {});

/** Safe parse: any broken or foreign data gives a fresh state. */
export function parseProgress(text: string | null): LabProgress | null {
  if (!text) return null;
  try {
    const raw = JSON.parse(text) as unknown;
    if (!isObj(raw) || raw.v !== 1) return null;
    const p = newProgress(typeof raw.seed === "number" ? raw.seed | 0 : 1);
    p.passed = valMap(raw.passed);
    p.drafts = valMap(raw.drafts);
    p.hints = numMap(raw.hints);
    p.wrong = numMap(raw.wrong);
    p.revealed = Array.isArray(raw.revealed) ? raw.revealed.filter((x): x is string => typeof x === "string") : [];
    p.solutionOpen = raw.solutionOpen === true;
    p.reported = raw.reported === true;
    if (typeof raw.score === "number") p.score = raw.score;
    return p;
  } catch {
    return null;
  }
}

export function loadProgress(id: string): LabProgress | null {
  try {
    return parseProgress(localStorage.getItem(labKey(id)));
  } catch {
    return null;
  }
}

export function saveProgress(id: string, p: LabProgress): void {
  try {
    localStorage.setItem(labKey(id), JSON.stringify(p));
  } catch {
    /* storage full or blocked: progress just is not kept */
  }
}

/**
 * Score out of 100: each task is worth an equal share. A hint costs 10% of that share, a wrong try 5%,
 * a revealed answer 60%. A task never scores below 20% of its share once passed.
 */
export function scoreOf(p: LabProgress, taskIds: string[]): number {
  if (!taskIds.length) return 100;
  let total = 0;
  for (const id of taskIds) {
    if (!(id in p.passed)) continue;
    let s = 1 - 0.1 * (p.hints[id] ?? 0) - 0.05 * (p.wrong[id] ?? 0) - (p.revealed.includes(id) ? 0.6 : 0);
    total += Math.max(0.2, Math.min(1, s));
  }
  return Math.round((100 * total) / taskIds.length);
}

/** Lab progress in React state, saved on every change. */
export function useLabProgress(id: string): [LabProgress, (fn: (p: LabProgress) => LabProgress) => void, () => void] {
  const [p, setP] = useState<LabProgress>(() => loadProgress(id) ?? newProgress());
  // saved on every change, and on the first visit so a generated seed stays the same after a reload
  useEffect(() => saveProgress(id, p), [id, p]);
  const update = useCallback((fn: (p: LabProgress) => LabProgress) => setP((prev) => fn(prev)), []);
  const reset = useCallback(() => setP(newProgress()), []);
  return [p, update, reset];
}
