/** Learner progress, kept only in this browser (localStorage). Versioned, safe to parse, migration-safe. */
import { useSyncExternalStore } from "react";
import { LESSONS, LESSON_BY_ID, QUESTIONS, QUESTION_BY_ID, questionsForLesson, type Lesson } from "./content";

export const STORAGE_KEY = "mihx01.progress";
export const VERSION = 1;

export type LevelSetting = "beginner" | "intermediate" | "advanced" | "all";
export type Theme = "dark" | "light";
export type BookmarkKind = "lessons" | "tools" | "terms" | "concepts";

export interface QuizRecord { last: boolean; attempts: number; correct: number; ts: number; tags: string[]; lesson: string }
export interface HistoryItem { kind: "lesson" | "quiz" | "lab"; id: string; ok?: boolean; ts: number }

export interface ProgressState {
  version: number;
  lessons: Record<string, { done: boolean; doneAt?: number; visitedAt?: number }>;
  objectives: Record<string, number[]>;
  quiz: Record<string, QuizRecord>;
  labs: Record<string, { done: boolean; score?: number; ts: number }>;
  bookmarks: Record<BookmarkKind, string[]>;
  notes: Record<string, string>;
  review: string[];
  history: HistoryItem[];
  settings: { level: LevelSetting; theme: Theme };
  lastLesson?: string;
}

const HISTORY_MAX = 300;

export function emptyState(): ProgressState {
  return {
    version: VERSION,
    lessons: {},
    objectives: {},
    quiz: {},
    labs: {},
    bookmarks: { lessons: [], tools: [], terms: [], concepts: [] },
    notes: {},
    review: [],
    history: [],
    settings: { level: "beginner", theme: "dark" },
  };
}

const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);
const strArr = (v: unknown): string[] => (Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : []);
const numOr = (v: unknown, d: number) => (typeof v === "number" && Number.isFinite(v) ? v : d);

/** Turns any parsed JSON into a valid state. Unknown keys are dropped, bad values are skipped. */
export function sanitize(raw: unknown): ProgressState {
  const s = emptyState();
  if (!isObj(raw)) return s;
  if (isObj(raw.lessons)) for (const [k, v] of Object.entries(raw.lessons)) {
    if (!isObj(v)) continue;
    const e: ProgressState["lessons"][string] = { done: v.done === true };
    if (typeof v.doneAt === "number") e.doneAt = v.doneAt;
    if (typeof v.visitedAt === "number") e.visitedAt = v.visitedAt;
    s.lessons[k] = e;
  }
  if (isObj(raw.objectives)) for (const [k, v] of Object.entries(raw.objectives)) {
    if (Array.isArray(v)) s.objectives[k] = [...new Set(v.filter((n): n is number => Number.isInteger(n) && n >= 0))];
  }
  if (isObj(raw.quiz)) for (const [k, v] of Object.entries(raw.quiz)) {
    if (!isObj(v)) continue;
    const attempts = Math.max(0, Math.floor(numOr(v.attempts, 0)));
    s.quiz[k] = {
      last: v.last === true,
      attempts,
      correct: Math.min(attempts, Math.max(0, Math.floor(numOr(v.correct, 0)))),
      ts: numOr(v.ts, 0),
      tags: strArr(v.tags),
      lesson: typeof v.lesson === "string" ? v.lesson : "",
    };
  }
  if (isObj(raw.labs)) for (const [k, v] of Object.entries(raw.labs)) {
    if (!isObj(v)) continue;
    const e: ProgressState["labs"][string] = { done: v.done === true, ts: numOr(v.ts, 0) };
    if (typeof v.score === "number") e.score = v.score;
    s.labs[k] = e;
  }
  if (isObj(raw.bookmarks)) for (const kind of ["lessons", "tools", "terms", "concepts"] as BookmarkKind[]) {
    s.bookmarks[kind] = [...new Set(strArr(raw.bookmarks[kind]))];
  }
  if (isObj(raw.notes)) for (const [k, v] of Object.entries(raw.notes)) if (typeof v === "string" && v) s.notes[k] = v.slice(0, 50_000);
  s.review = [...new Set(strArr(raw.review))];
  if (Array.isArray(raw.history)) {
    s.history = raw.history
      .filter(isObj)
      .filter((h) => (h.kind === "lesson" || h.kind === "quiz" || h.kind === "lab") && typeof h.id === "string")
      .map((h) => {
        const item: HistoryItem = { kind: h.kind as HistoryItem["kind"], id: h.id as string, ts: numOr(h.ts, 0) };
        if (typeof h.ok === "boolean") item.ok = h.ok;
        return item;
      })
      .slice(-HISTORY_MAX);
  }
  if (isObj(raw.settings)) {
    const lv = raw.settings.level;
    if (lv === "beginner" || lv === "intermediate" || lv === "advanced" || lv === "all") s.settings.level = lv;
    if (raw.settings.theme === "light" || raw.settings.theme === "dark") s.settings.theme = raw.settings.theme;
  }
  if (typeof raw.lastLesson === "string") s.lastLesson = raw.lastLesson;
  return s;
}

/** Older or newer versions: keep what we understand. */
export function migrate(raw: unknown): ProgressState {
  return sanitize(raw);
}

export function parseState(text: string | null | undefined): ProgressState {
  if (!text) return emptyState();
  try { return migrate(JSON.parse(text)); } catch { return emptyState(); }
}

export interface ImportResult { ok: boolean; state?: ProgressState; error?: string }

/** Validates an exported file before it replaces the current progress. */
export function validateImport(text: string): ImportResult {
  let raw: unknown;
  try { raw = JSON.parse(text); } catch { return { ok: false, error: "This file is not valid JSON." }; }
  if (!isObj(raw)) return { ok: false, error: "This file does not hold PREMA progress." };
  const ours = raw.app === "PREMA" || raw.app === "MIHx01";
  if (!ours && !("lessons" in raw && "quiz" in raw)) return { ok: false, error: "This file does not hold PREMA progress." };
  const data = ours ? raw.progress : raw;
  if (!isObj(data)) return { ok: false, error: "The progress part of the file is missing." };
  if (typeof data.version === "number" && data.version > VERSION) return { ok: false, error: "This file comes from a newer version of PREMA." };
  return { ok: true, state: sanitize(data) };
}

export function exportState(s: ProgressState): string {
  return JSON.stringify({ app: "PREMA", exportedAt: new Date().toISOString(), progress: s }, null, 2);
}

// ---------------- pure updates ----------------

const pushHistory = (s: ProgressState, item: HistoryItem) => [...s.history, item].slice(-HISTORY_MAX);

export function setLessonDone(s: ProgressState, id: string, done: boolean, now = Date.now()): ProgressState {
  const prev = s.lessons[id] ?? { done: false };
  const lessons = { ...s.lessons, [id]: { ...prev, done, doneAt: done ? now : undefined } };
  if (!done) delete lessons[id].doneAt;
  return { ...s, lessons, history: done ? pushHistory(s, { kind: "lesson", id, ts: now }) : s.history };
}

export function visitLesson(s: ProgressState, id: string, now = Date.now()): ProgressState {
  const prev = s.lessons[id] ?? { done: false };
  return { ...s, lastLesson: id, lessons: { ...s.lessons, [id]: { ...prev, visitedAt: now } } };
}

export function toggleObjective(s: ProgressState, lesson: string, index: number): ProgressState {
  const cur = new Set(s.objectives[lesson] ?? []);
  if (cur.has(index)) cur.delete(index); else cur.add(index);
  return { ...s, objectives: { ...s.objectives, [lesson]: [...cur].sort((a, b) => a - b) } };
}

export function recordAttempt(s: ProgressState, q: { id: string; tags: string[]; lesson: string }, ok: boolean, now = Date.now()): ProgressState {
  const prev = s.quiz[q.id];
  const rec: QuizRecord = {
    last: ok,
    attempts: (prev?.attempts ?? 0) + 1,
    correct: (prev?.correct ?? 0) + (ok ? 1 : 0),
    ts: now,
    tags: q.tags,
    lesson: q.lesson,
  };
  const review = ok ? s.review.filter((x) => x !== q.id) : s.review.includes(q.id) ? s.review : [...s.review, q.id];
  return { ...s, quiz: { ...s.quiz, [q.id]: rec }, review, history: pushHistory(s, { kind: "quiz", id: q.id, ok, ts: now }) };
}

export function setLabDone(s: ProgressState, id: string, score?: number, now = Date.now()): ProgressState {
  const e: ProgressState["labs"][string] = { done: true, ts: now };
  if (typeof score === "number") e.score = score;
  return { ...s, labs: { ...s.labs, [id]: e }, history: pushHistory(s, { kind: "lab", id, ok: true, ts: now }) };
}

export function toggleBookmark(s: ProgressState, kind: BookmarkKind, id: string): ProgressState {
  const cur = s.bookmarks[kind];
  const next = cur.includes(id) ? cur.filter((x) => x !== id) : [...cur, id];
  return { ...s, bookmarks: { ...s.bookmarks, [kind]: next } };
}

export function setNote(s: ProgressState, lesson: string, text: string): ProgressState {
  const notes = { ...s.notes };
  if (text.trim()) notes[lesson] = text; else delete notes[lesson];
  return { ...s, notes };
}

export function setLevel(s: ProgressState, level: LevelSetting): ProgressState {
  return { ...s, settings: { ...s.settings, level } };
}
export function setTheme(s: ProgressState, theme: Theme): ProgressState {
  return { ...s, settings: { ...s.settings, theme } };
}

// ---------------- derived values ----------------

export function lessonQuizScore(s: ProgressState, lessonId: string): { correct: number; answered: number; total: number; percent: number } {
  const qs = questionsForLesson(lessonId);
  let correct = 0, answered = 0;
  for (const q of qs) {
    const r = s.quiz[q.id];
    if (!r) continue;
    answered++;
    if (r.last) correct++;
  }
  return { correct, answered, total: qs.length, percent: qs.length ? Math.round((correct / qs.length) * 100) : 0 };
}

export const isDone = (s: ProgressState, id: string) => s.lessons[id]?.done === true;

/** Complete, and the lesson quiz is at 80% or more (or the lesson has no quiz). */
export function isMastered(s: ProgressState, id: string): boolean {
  if (!isDone(s, id)) return false;
  const sc = lessonQuizScore(s, id);
  return sc.total === 0 || sc.percent >= 80;
}

export interface Completion { done: number; total: number; percent: number }
const pct = (d: number, t: number) => (t ? Math.round((d / t) * 100) : 0);

export function trackCompletion(s: ProgressState, track: string, lessons: Lesson[] = LESSONS): Completion {
  const ls = lessons.filter((l) => l.track === track);
  const done = ls.filter((l) => isDone(s, l.id)).length;
  return { done, total: ls.length, percent: pct(done, ls.length) };
}

export function overallCompletion(s: ProgressState, lessons: Lesson[] = LESSONS): Completion {
  const done = lessons.filter((l) => isDone(s, l.id)).length;
  return { done, total: lessons.length, percent: pct(done, lessons.length) };
}

export interface TopicStat { tag: string; attempts: number; correct: number; accuracy: number }

/** Accuracy per tag, from every recorded attempt. */
export function topicStats(s: ProgressState): TopicStat[] {
  const m = new Map<string, { a: number; c: number }>();
  for (const r of Object.values(s.quiz)) {
    for (const t of r.tags) {
      const e = m.get(t) ?? { a: 0, c: 0 };
      e.a += r.attempts; e.c += r.correct;
      m.set(t, e);
    }
  }
  return [...m.entries()].map(([tag, e]) => ({ tag, attempts: e.a, correct: e.c, accuracy: e.a ? e.c / e.a : 0 }));
}

/** Tags with accuracy below 70% over at least 3 attempts, weakest first. */
export function weakTopics(s: ProgressState, minAttempts = 3, threshold = 0.7): TopicStat[] {
  return topicStats(s)
    .filter((t) => t.attempts >= minAttempts && t.accuracy < threshold)
    .sort((a, b) => a.accuracy - b.accuracy || b.attempts - a.attempts);
}

export interface Recommendation { lesson: Lesson; reason: "next" | "weak"; topic?: string }

export function recommendations(s: ProgressState, max = 4, lessons: Lesson[] = LESSONS): Recommendation[] {
  const out: Recommendation[] = [];
  const seen = new Set<string>();
  const ready = lessons.filter((l) => !isDone(s, l.id) && l.prereqs.every((p) => !LESSON_BY_ID[p] || isDone(s, p)));
  if (ready[0]) { out.push({ lesson: ready[0], reason: "next" }); seen.add(ready[0].id); }
  for (const w of weakTopics(s)) {
    if (out.length >= max) break;
    const cand = lessons.find((l) => !seen.has(l.id) && l.concepts.includes(w.tag))
      ?? lessons.find((l) => !seen.has(l.id) && QUESTIONS.some((q) => q.lesson === l.id && q.tags.includes(w.tag)));
    if (cand) { out.push({ lesson: cand, reason: "weak", topic: w.tag }); seen.add(cand.id); }
  }
  for (const l of ready.slice(1)) {
    if (out.length >= max) break;
    if (!seen.has(l.id)) { out.push({ lesson: l, reason: "next" }); seen.add(l.id); }
  }
  return out;
}

export function reviewQuestions(s: ProgressState) {
  return s.review.map((id) => QUESTION_BY_ID[id]).filter(Boolean);
}

// ---------------- store ----------------

interface KV { getItem(k: string): string | null; setItem(k: string, v: string): void; removeItem(k: string): void }

function memoryStorage(): KV {
  const m = new Map<string, string>();
  return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => void m.set(k, v), removeItem: (k) => void m.delete(k) };
}

function defaultStorage(): KV {
  try {
    if (typeof localStorage !== "undefined") {
      const t = "__mihx01_test__";
      localStorage.setItem(t, "1");
      localStorage.removeItem(t);
      return localStorage;
    }
  } catch { /* private mode or file:// limits */ }
  return memoryStorage();
}

export function createStore(storage: KV = defaultStorage()) {
  let state = parseState(storage.getItem(STORAGE_KEY));
  const listeners = new Set<() => void>();
  const save = () => {
    try { storage.setItem(STORAGE_KEY, JSON.stringify(state)); } catch { /* quota: keep in memory */ }
  };
  return {
    get: () => state,
    subscribe(fn: () => void) { listeners.add(fn); return () => void listeners.delete(fn); },
    update(fn: (s: ProgressState) => ProgressState) {
      const next = fn(state);
      if (next === state) return;
      state = next;
      save();
      listeners.forEach((l) => l());
    },
    replace(next: ProgressState) { state = sanitize(next); save(); listeners.forEach((l) => l()); },
    reset() {
      const keep = state.settings;
      state = { ...emptyState(), settings: keep };
      save();
      listeners.forEach((l) => l());
    },
    /** pick up changes made in another tab */
    reload() { state = parseState(storage.getItem(STORAGE_KEY)); listeners.forEach((l) => l()); },
  };
}

export type Store = ReturnType<typeof createStore>;
export const progressStore: Store = createStore();

if (typeof window !== "undefined") {
  window.addEventListener("storage", (e) => { if (e.key === STORAGE_KEY) progressStore.reload(); });
}

export function useProgress(): [ProgressState, Store["update"], Store] {
  const s = useSyncExternalStore(progressStore.subscribe, progressStore.get, progressStore.get);
  return [s, progressStore.update, progressStore];
}
