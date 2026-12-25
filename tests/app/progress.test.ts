import { describe, expect, it } from "vitest";
import {
  createStore, emptyState, exportState, isMastered, lessonQuizScore, overallCompletion, parseState, recommendations, recordAttempt,
  sanitize, setLessonDone, setNote, STORAGE_KEY, toggleBookmark, toggleObjective, trackCompletion, validateImport, weakTopics, VERSION,
} from "../../src/lib/progress";
import { LESSONS, questionsForLesson } from "../../src/lib/content";

function memory() {
  const m = new Map<string, string>();
  return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), removeItem: (k: string) => void m.delete(k), m };
}

describe("progress state", () => {
  it("parses garbage safely", () => {
    expect(parseState("{not json")).toEqual(emptyState());
    expect(parseState(null)).toEqual(emptyState());
    const s = sanitize({ lessons: { a: { done: true }, b: 5 }, quiz: { q: { attempts: 3, correct: 9, last: true } }, settings: { level: "huge", theme: "light" }, review: ["x", "x", 3] });
    expect(s.lessons.a.done).toBe(true);
    expect(s.lessons.b).toBeUndefined();
    expect(s.quiz.q.correct).toBe(3);
    expect(s.settings).toEqual({ level: "beginner", theme: "light" });
    expect(s.review).toEqual(["x"]);
  });

  it("records attempts and keeps the review list", () => {
    const q = { id: "q1", tags: ["eax"], lesson: "registers" };
    let s = recordAttempt(emptyState(), q, false, 1);
    expect(s.review).toEqual(["q1"]);
    s = recordAttempt(s, q, false, 2);
    expect(s.review).toEqual(["q1"]);
    expect(s.quiz.q1).toMatchObject({ attempts: 2, correct: 0, last: false });
    s = recordAttempt(s, q, true, 3);
    expect(s.review).toEqual([]);
    expect(s.quiz.q1).toMatchObject({ attempts: 3, correct: 1, last: true });
  });

  it("finds weak topics (<70% over >= 3 attempts)", () => {
    let s = emptyState();
    for (let i = 0; i < 3; i++) s = recordAttempt(s, { id: "a" + i, tags: ["rva"], lesson: "rva-va-offsets" }, i === 0);
    s = recordAttempt(s, { id: "b", tags: ["hex"], lesson: "bits-bytes-hex" }, false);
    const w = weakTopics(s);
    expect(w.map((x) => x.tag)).toEqual(["rva"]);
    expect(Math.round(w[0].accuracy * 100)).toBe(33);
    const rec = recommendations(s, 4);
    expect(rec[0].reason).toBe("next");
    expect(rec.some((r) => r.reason === "weak" && r.topic === "rva")).toBe(true);
  });

  it("derives completion and mastery", () => {
    const l = LESSONS.find((x) => questionsForLesson(x.id).length > 0)!;
    let s = setLessonDone(emptyState(), l.id, true);
    expect(overallCompletion(s).done).toBe(1);
    expect(trackCompletion(s, l.track).done).toBe(1);
    expect(isMastered(s, l.id)).toBe(false);
    for (const q of questionsForLesson(l.id)) s = recordAttempt(s, q, true);
    expect(lessonQuizScore(s, l.id).percent).toBe(100);
    expect(isMastered(s, l.id)).toBe(true);
    s = setLessonDone(s, l.id, false);
    expect(isMastered(s, l.id)).toBe(false);
  });

  it("first recommendation is the first lesson whose prereqs are done", () => {
    expect(recommendations(emptyState(), 1)[0].lesson.id).toBe(LESSONS.find((l) => l.prereqs.length === 0)!.id);
  });

  it("toggles objectives, bookmarks and notes", () => {
    let s = toggleObjective(emptyState(), "x", 2);
    s = toggleObjective(s, "x", 0);
    expect(s.objectives.x).toEqual([0, 2]);
    s = toggleObjective(s, "x", 2);
    expect(s.objectives.x).toEqual([0]);
    s = toggleBookmark(s, "lessons", "x");
    expect(s.bookmarks.lessons).toEqual(["x"]);
    s = toggleBookmark(s, "lessons", "x");
    expect(s.bookmarks.lessons).toEqual([]);
    s = setNote(s, "x", "hello");
    expect(s.notes.x).toBe("hello");
    s = setNote(s, "x", "   ");
    expect(s.notes.x).toBeUndefined();
  });

  it("exports and imports", () => {
    const s = setLessonDone(emptyState(), "registers", true, 5);
    const text = exportState(s);
    const r = validateImport(text);
    expect(r.ok).toBe(true);
    expect(r.state!.lessons.registers.done).toBe(true);
    expect(validateImport("[]").ok).toBe(false);
    expect(validateImport("nope").ok).toBe(false);
    expect(validateImport(JSON.stringify({ app: "MIHx01", progress: { version: VERSION + 1, lessons: {}, quiz: {} } })).ok).toBe(false);
  });

  it("store saves, survives bad storage and resets but keeps settings", () => {
    const st = memory();
    st.setItem(STORAGE_KEY, "{broken");
    const store = createStore(st);
    expect(store.get()).toEqual(emptyState());
    let calls = 0;
    store.subscribe(() => calls++);
    store.update((s) => ({ ...setLessonDone(s, "registers", true), settings: { level: "advanced", theme: "light" } }));
    expect(calls).toBe(1);
    expect(JSON.parse(st.m.get(STORAGE_KEY)!).lessons.registers.done).toBe(true);
    store.reset();
    expect(store.get().lessons).toEqual({});
    expect(store.get().settings.level).toBe("advanced");
    expect(createStore(st).get().settings.theme).toBe("light");
  });
});
