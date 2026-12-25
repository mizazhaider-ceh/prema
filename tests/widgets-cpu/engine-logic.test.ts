import { describe, expect, test } from "vitest";
import { assemble, Machine } from "../../src/engine/x86";
import CVM from "../../src/vendor/cvm.js";
import { CPU_PRESETS } from "../../src/widgets/cpu/presets";
import { STACK_PRESETS } from "../../src/widgets/cpu/StackLab";
import { PATCH_PRESETS, rebuild, runProgram } from "../../src/widgets/cpu/patch";
import { decodeAll } from "../../src/widgets/cpu/decode";
import { flagsFor } from "../../src/widgets/cpu/JccTable";
import { evalCC } from "../../src/widgets/cpu/fmt";
import { C_PRESETS, classifyError } from "../../src/widgets/cpu/cpresets";
import { build, Session } from "../../src/widgets/cpu/session";

const REQUIRED_TOPICS = ["mov-add", "subregs", "logic", "shifts", "cmp-flags", "signed-unsigned", "loop-ecx", "array-sum", "strlen", "push-pop", "call-ret", "stack-frame", "cdecl-stdcall", "mul-div", "password-check"];

describe("cpu-sim presets", () => {
  test("at least 14 presets with unique ids covering the brief", () => {
    expect(CPU_PRESETS.length).toBeGreaterThanOrEqual(14);
    expect(new Set(CPU_PRESETS.map((p) => p.id)).size).toBe(CPU_PRESETS.length);
    for (const id of REQUIRED_TOPICS) expect(CPU_PRESETS.map((p) => p.id)).toContain(id);
  });
  for (const p of CPU_PRESETS) {
    test(`${p.id} assembles and reaches its expected end state`, () => {
      const prog = assemble(p.code);
      const m = new Machine(prog, { maxSteps: 2000 });
      m.run(2000);
      expect(m.halted).toBe(true);
      expect(m.haltReason).toBe(p.expect.halt ?? "end");
      for (const [r, v] of Object.entries(p.expect.regs ?? {})) expect(m.regs[r as keyof typeof m.regs] >>> 0, `${p.id} ${r}`).toBe((v as number) >>> 0);
      for (const [f, v] of Object.entries(p.expect.flags ?? {})) expect(m.flags[f as "ZF"], `${p.id} ${f}`).toBe(v);
      for (const [l, v] of Object.entries(p.expect.mem ?? {})) expect(m.read32(prog.labels.get(l)!) >>> 0, `${p.id} [${l}]`).toBe((v as number) >>> 0);
    });
  }
});

describe("stack lab", () => {
  test("presets run to hlt/end and keep the stack balanced", () => {
    for (const p of STACK_PRESETS) {
      const m = new Machine(assemble(p.code), { maxSteps: 2000 });
      m.run(2000);
      expect(["hlt", "end"]).toContain(m.haltReason);
      expect(m.regs.esp, p.id).toBe(0x0019ff80);
    }
  });
  test("ret 8 removes the arguments (stdcall)", () => {
    const s = new Session(build(STACK_PRESETS.find((p) => p.id === "ret-n")!.code).program!);
    while (s.current?.op !== "ret") s.stepInto();
    const before = s.m.regs.esp;
    s.stepInto();
    expect(s.m.regs.esp).toBe(before + 12);
  });
});

describe("jcc table", () => {
  test("signed vs unsigned: 5 vs -3", () => {
    const f = flagsFor("cmp", 5, -3 >>> 0, 4);
    expect(evalCC(7, f)).toBe(false); // ja: 5 is below 0xFFFFFFFD
    expect(evalCC(2, f)).toBe(true); // jb
    expect(evalCC(15, f)).toBe(true); // jg
    expect(evalCC(12, f)).toBe(false); // jl
  });
  test("equal values set ZF; 8-bit overflow sets OF", () => {
    expect(flagsFor("cmp", 7, 7, 4).ZF).toBe(1);
    const f = flagsFor("cmp", 0x80, 1, 1);
    expect(f.OF).toBe(1);
    expect(flagsFor("test", 0xf0, 0x0f, 1).ZF).toBe(1);
  });
});

describe("patch lab", () => {
  test("decoder round-trips the original code of every preset", () => {
    for (const p of PATCH_PRESETS) {
      const prog = assemble(p.source);
      const r = rebuild(prog, prog.code, p.source);
      expect(r.problem, p.id).toBeUndefined();
      expect(r.listing.length).toBe(prog.instructions.length);
    }
  });
  test("74 -> 75 changes the branch", () => {
    const p = PATCH_PRESETS.find((x) => x.id === "licence")!;
    const prog = assemble(p.source);
    expect(runProgram(prog, p).result).toContain("Trial");
    const jz = prog.instructions.find((i) => i.mnemonic === "jz")!;
    expect(jz.bytes[0]).toBe(0x74);
    const code = Array.from(prog.code);
    code[jz.addr - prog.codeBase] = 0x75;
    const r = rebuild(prog, code, p.source);
    expect(r.listing.find((d) => d.addr === jz.addr)!.text.startsWith("jne")).toBe(true);
    const run = runProgram(r.program!, p);
    expect(run.result).toContain("Full version");
  });
  test("every quick patch builds and runs", () => {
    for (const p of PATCH_PRESETS) {
      const prog = assemble(p.source);
      const orig = runProgram(prog, p).result;
      for (const q of p.quick) {
        const ins = prog.instructions.find((i) => i.mnemonic === q.instr)!;
        const code = Array.from(prog.code);
        q.bytes.forEach((b, k) => (code[ins.addr - prog.codeBase + q.offset + k] = b));
        const r = rebuild(prog, code, p.source);
        expect(r.problem, `${p.id} ${q.label}`).toBeUndefined();
        const res = runProgram(r.program!, p).result;
        if (q.bytes[0] !== 0xeb) expect(res, `${p.id} ${q.label}`).not.toBe(orig);
      }
    }
  });
  test("a jump into the middle of an instruction is refused", () => {
    const p = PATCH_PRESETS[0];
    const prog = assemble(p.source);
    const jz = prog.instructions.find((i) => i.mnemonic === "jz")!;
    const code = Array.from(prog.code);
    code[jz.addr - prog.codeBase + 1] = 0x01;
    expect(rebuild(prog, code, p.source).problem).toMatch(/middle of an instruction/);
  });
  test("decoder: near jumps and negative offsets", () => {
    const d = decodeAll([0x0f, 0x84, 0x10, 0, 0, 0, 0x75, 0xfb, 0x90], 0x401000);
    expect(d[0].text).toBe("je 0x00401016");
    expect(d[1].branch?.rel).toBe(-5);
    expect(d[1].text).toBe("jne 0x00401003");
    expect(d[2].text).toBe("nop");
  });
});

describe("memory-viz presets", () => {
  test("at least 10 presets", () => expect(C_PRESETS.length).toBeGreaterThanOrEqual(10));
  for (const p of C_PRESETS) {
    test(`${p.id} runs in CVM as expected`, () => {
      const r = CVM.run(p.code, { trace: true, maxSteps: 200000, maxSnaps: 3000 });
      expect(r.snaps.length).toBeGreaterThan(1);
      if (p.expect.error) {
        expect(r.error, p.id).not.toBeNull();
        expect(classifyError(r.error!.kind, r.error!.msg)).toBe(p.expect.error);
        expect(r.snaps.at(-1)!.why).toBe("error");
      } else {
        expect(r.error, p.id).toBeNull();
        if (p.expect.out) expect(r.out).toContain(p.expect.out);
        if (p.expect.leaks !== undefined) expect(r.leaks.length).toBe(p.expect.leaks);
      }
    });
  }
  test("recursion shows one frame per call", () => {
    const r = CVM.run(C_PRESETS.find((p) => p.id === "recursion")!.code, { trace: true });
    const max = Math.max(...r.snaps.map((s) => s.frames.length));
    expect(max).toBe(5); // main + fact(4..1)
    const deep = r.snaps.find((s) => s.frames.length === 5)!;
    expect(deep.frames[0].fn).toBe("main");
    expect(deep.frames[4].rows.some((row) => row.special === "ret")).toBe(true);
  });
});
