import { describe, expect, test } from "vitest";
import { readFileSync, readdirSync, statSync } from "fs";
import { join } from "path";
import { assemble, AsmError, Machine } from "../../src/engine/x86";
import CVM from "../../src/vendor/cvm.js";

const ROOT = join(__dirname, "../../src/content");
function walk(d: string): string[] {
  return readdirSync(d).flatMap((f) => {
    const p = join(d, f);
    return statSync(p).isDirectory() ? walk(p) : p.endsWith(".md") ? [p] : [];
  });
}
interface Block { file: string; line: number; lang: "asm-run" | "c-run"; code: string }
const blocks: Block[] = [];
for (const f of walk(ROOT)) {
  const lines = readFileSync(f, "utf8").split("\n");
  for (let i = 0; i < lines.length; i++) {
    const m = /^\s*```(asm-run|c-run)\b/.exec(lines[i]);
    if (!m) continue;
    let j = i + 1;
    const body: string[] = [];
    while (j < lines.length && !/^\s*```\s*$/.test(lines[j])) body.push(lines[j++]);
    blocks.push({ file: f.slice(ROOT.length + 1), line: i + 1, lang: m[1] as Block["lang"], code: body.join("\n") });
    i = j;
  }
}

describe("runnable lesson blocks", () => {
  test("blocks were found", () => {
    expect(blocks.filter((b) => b.lang === "asm-run").length).toBeGreaterThan(0);
    expect(blocks.filter((b) => b.lang === "c-run").length).toBeGreaterThan(0);
  });

  test("every ```asm-run assembles and halts within 2000 steps", () => {
    const failing: string[] = [];
    for (const b of blocks.filter((x) => x.lang === "asm-run")) {
      try {
        const m = new Machine(assemble(b.code), { maxSteps: 2000 });
        m.run(2000);
        if (!m.halted || m.haltReason === "max-steps" || m.haltReason === "fault") failing.push(`${b.file}:${b.line} ${m.haltReason ?? "not halted"} ${m.fault?.message ?? ""}`);
      } catch (e) {
        failing.push(`${b.file}:${b.line} assembly error${e instanceof AsmError ? ` at block line ${e.line}` : ""}: ${(e as Error).message}`);
      }
    }
    if (failing.length) console.log("FAILING asm-run blocks:\n" + failing.join("\n"));
    expect(failing).toEqual([]);
  });

  test("every ```c-run runs in CVM without a compile error", () => {
    const failing: string[] = [];
    for (const b of blocks.filter((x) => x.lang === "c-run")) {
      const r = CVM.run(b.code, { trace: false, maxSteps: 500000 });
      if (r.error && r.error.kind === "compile") failing.push(`${b.file}:${b.line} compile error at block line ${r.error.line}: ${r.error.msg}`);
    }
    if (failing.length) console.log("FAILING c-run blocks:\n" + failing.join("\n"));
    expect(failing).toEqual([]);
  });
});
