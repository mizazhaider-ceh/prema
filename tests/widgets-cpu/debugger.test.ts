import { describe, expect, test } from "vitest";
import { DEBUGGER_SCENARIOS, ScenarioRun, createScenarioSession, callTo } from "../../src/widgets/cpu/scenarios";

describe("debugger scenarios", () => {
  test("at least 6 scenarios, every task has a hint and a solver", () => {
    expect(DEBUGGER_SCENARIOS.length).toBeGreaterThanOrEqual(6);
    for (const sc of DEBUGGER_SCENARIOS) {
      expect(sc.tasks.length).toBeGreaterThan(2);
      for (const t of sc.tasks) {
        expect(t.hint.length, `${sc.id}/${t.id}`).toBeGreaterThan(5);
        expect(t.solve, `${sc.id}/${t.id} solver`).toBeTypeOf("function");
        expect(!!t.check || !!t.question, `${sc.id}/${t.id}`).toBe(true);
      }
    }
  });

  for (const sc of DEBUGGER_SCENARIOS) {
    test(`${sc.id}: assembles and every task completes programmatically`, () => {
      const s = createScenarioSession(sc);
      const events: string[] = [];
      const run = new ScenarioRun(sc, s, (e) => events.push(e.type + ":" + ((e.detail as { task?: string })?.task ?? "")));
      let guard = 0;
      while (!run.complete && guard++ < 50) {
        const before = run.index;
        expect(run.showMe(), `${sc.id}: show me for ${run.task?.id}`).toBe(true);
        expect(run.index, `${sc.id}: task ${sc.tasks[before].id} did not complete`).toBeGreaterThan(before);
      }
      expect(run.complete).toBe(true);
      expect(events.filter((e) => e.startsWith("task-complete")).length).toBe(sc.tasks.length);
      expect(events).toContain("scenario-complete:");
      run.dispose();
    });
  }

  test("question tasks reject a wrong answer and give the hint", () => {
    const sc = DEBUGGER_SCENARIOS.find((x) => x.id === "password")!;
    const s = createScenarioSession(sc);
    const run = new ScenarioRun(sc, s);
    while (!run.task?.question) run.showMe();
    expect(run.answer("hello123")).toBe(false);
    expect(run.feedback?.ok).toBe(false);
    expect(run.answer(" Blue-Falcon7 ")).toBe(true);
  });

  test("password scenario: strcmp arguments are on the stack at the breakpoint", () => {
    const sc = DEBUGGER_SCENARIOS.find((x) => x.id === "password")!;
    const s = createScenarioSession(sc);
    s.toggleBp(callTo(s, "strcmp").addr);
    const info = s.run();
    expect(info.stop).toBe("breakpoint");
    expect(s.m.readCString(s.m.read32(s.m.regs.esp))).toBe("hello123");
    expect(s.m.readCString(s.m.read32(s.m.regs.esp + 4))).toBe("Blue-Falcon7");
    s.run();
    expect(s.log.map((l) => l.text)).toContain("Wrong code.");
  });

  test("xor scenario decodes MIH{...} into memory", () => {
    const sc = DEBUGGER_SCENARIOS.find((x) => x.id === "xor-decode")!;
    const s = createScenarioSession(sc);
    s.run();
    expect(s.m.readCString(s.program.labels.get("buffer")!)).toBe("MIH{x0r_l00p_d3c0d3d}");
  });

  test("flip scenario: flipping ZF shows the success path but not the secret", () => {
    const sc = DEBUGGER_SCENARIOS.find((x) => x.id === "flip-branch")!;
    const s = createScenarioSession(sc);
    const jz = s.program.instructions.find((i) => i.mnemonic === "jz")!;
    s.runTo(jz.addr);
    expect(s.predict()).toBe(true);
    s.setFlag("ZF", 0);
    expect(s.predict()).toBe(false);
    s.run();
    const box = s.log.find((l) => l.kind === "out")!.text;
    expect(box).toContain("Licence");
    expect(box).not.toContain("MIH{");
  });

  test("crash scenario faults reading address 0 and Back revives it", () => {
    const sc = DEBUGGER_SCENARIOS.find((x) => x.id === "crash")!;
    const s = createScenarioSession(sc);
    s.run();
    expect(s.m.haltReason).toBe("fault");
    expect(s.m.fault?.address).toBe(0);
    expect(s.back()).toBe(true);
    expect(s.m.halted).toBe(false);
  });

  test("session emits breakpoint-set and step events", () => {
    const sc = DEBUGGER_SCENARIOS[0];
    const s = createScenarioSession(sc);
    const types: string[] = [];
    s.on((e) => types.push(e.type));
    s.toggleBp(s.program.codeBase + 1);
    s.stepInto();
    s.stepOver();
    expect(types).toContain("breakpoint-set");
    expect(types.filter((t) => t === "step").length).toBe(2);
  });
});
