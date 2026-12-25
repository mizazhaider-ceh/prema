// Every lab task: the correct value (computed from the engines and datasets) passes, a wrong value fails.
import { describe, expect, it } from "vitest";
import { LAB_LIST, LABS } from "../../src/labs";
import { correctValue, validate, wrongValue } from "../../src/labs/shared/check";
import { LESSON_BY_ID } from "../../src/lib/content";

const IDS: Record<string, "beginner" | "intermediate" | "advanced"> = {
  "lab-hex-ascii": "beginner", "lab-magic-bytes": "beginner", "lab-hashing": "beginner", "lab-strings": "beginner",
  "lab-pointers": "beginner", "lab-arrays": "beginner",
  "lab-pe-headers": "intermediate", "lab-pe-sections": "intermediate", "lab-rva": "intermediate", "lab-imports": "intermediate",
  "lab-registers": "intermediate", "lab-stack-frames": "intermediate", "lab-flags-branches": "intermediate", "lab-procmon": "intermediate",
  "lab-regshot": "intermediate", "lab-network": "intermediate", "lab-dll-flip": "intermediate",
  "lab-cfg": "advanced", "lab-debugger-password": "advanced", "lab-debugger-calls": "advanced", "lab-patch-jump": "advanced",
  "lab-triage-report": "advanced",
};
const SEEDS = [1, 42, 20261224, 987654321];

describe("lab registry", () => {
  it("has exactly the 22 labs with the right levels", () => {
    expect(Object.keys(LABS).sort()).toEqual(Object.keys(IDS).sort());
    for (const [id, lv] of Object.entries(IDS)) expect(LABS[id].level, id).toBe(lv);
  });
  it("each lab has every part of the page", () => {
    for (const l of LAB_LIST) {
      const s = l.spec;
      expect(s.objective.length, s.id).toBeGreaterThan(20);
      expect(s.knowledge.length, s.id).toBeGreaterThan(0);
      for (const k of s.knowledge) expect(LESSON_BY_ID[k.lesson], `${s.id} knows ${k.lesson}`).toBeTruthy();
      for (const k of s.lessons) expect(LESSON_BY_ID[k], `${s.id} lesson ${k}`).toBeTruthy();
      expect(s.scenario.story.length, s.id).toBeGreaterThan(0);
      expect(s.tasks.length, s.id).toBeGreaterThanOrEqual(4);
      expect(new Set(s.tasks.map((t) => t.id)).size, s.id).toBe(s.tasks.length);
      for (const t of s.tasks) expect(t.hints.length, `${s.id}/${t.id} hints`).toBeGreaterThan(0);
      expect(s.solution({ seed: 1 }).length, s.id).toBeGreaterThan(2);
      expect(s.explore.length, s.id).toBeGreaterThan(1);
    }
  });
});

describe("every task validator", () => {
  for (const l of LAB_LIST) {
    describe(l.id, () => {
      for (const t of l.spec.tasks) {
        it(t.id, () => {
          for (const seed of l.spec.seeded ? SEEDS : [1]) {
            const ctx = { seed };
            const good = correctValue(t, ctx);
            expect(validate(t, good, ctx), `${l.id}/${t.id} correct ${JSON.stringify(good)?.slice(0, 120)}`).toMatchObject({ ok: true });
            const bad = wrongValue(t, ctx);
            expect(validate(t, bad, ctx).ok, `${l.id}/${t.id} wrong ${JSON.stringify(bad)?.slice(0, 120)}`).toBe(false);
            expect(validate(t, null, ctx).ok).toBe(false);
            // text helpers render without throwing
            for (const x of [t.prompt, t.explain, ...t.hints]) expect(typeof (typeof x === "function" ? x(ctx) : x)).toBe("string");
          }
        });
      }
    });
  }
});
