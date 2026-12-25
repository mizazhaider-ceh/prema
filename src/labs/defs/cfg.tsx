import { useMemo, useState } from "react";
import { assemble, type Instr, type Program } from "../../engine/x86";
import { AsmRunBlock } from "../../widgets/cpu";
import { runC } from "../../widgets/cpu/MemoryViz";
import { lazy, numEq } from "../shared/check";
import { runAll } from "../shared/cpu";
import { defineLab } from "../shared/define";
import type { EnvProps } from "../shared/spec";

export const cfgSource = (x: number) => `main:
  push ${x}             ; the argument x (change it)
  call classify
  add esp, 4
  hlt
classify:             ; one function, no symbols: what does it do?
  push ebp
  mov ebp, esp
  mov eax, [ebp+8]
  cmp eax, 0
  jl negative
  cmp eax, 100
  jg big
  mov eax, 1
  jmp done
negative:
  mov eax, -1
  jmp done
big:
  mov eax, 2
done:
  pop ebp
  ret`;

export interface Block {
  name: string;
  start: number;
  instrs: Instr[];
  /** successors: [address, kind] where kind t = jump taken, f = fall through on a jcc, u = unconditional */
  succ: { to: number; kind: "t" | "f" | "u" }[];
}

/** Splits the function `classify` into basic blocks with the usual leader rules. */
export function buildCfg(p: Program, fn = "classify"): Block[] {
  const start = p.labels.get(fn)!;
  const body = p.instructions.filter((i) => i.addr >= start);
  const leaders = new Set<number>([start]);
  body.forEach((ins, k) => {
    if (ins.op === "jcc" || ins.op === "jmp") {
      const t = ins.operands.find((o) => o.kind === "target");
      if (t && t.kind === "target") leaders.add(t.addr);
      if (body[k + 1]) leaders.add(body[k + 1].addr);
    }
  });
  const blocks: Block[] = [];
  for (const ins of body) {
    if (leaders.has(ins.addr) || !blocks.length) blocks.push({ name: "", start: ins.addr, instrs: [], succ: [] });
    blocks[blocks.length - 1].instrs.push(ins);
  }
  blocks.forEach((b, k) => {
    b.name = String.fromCharCode(65 + k);
    const last = b.instrs[b.instrs.length - 1];
    const next = blocks[k + 1]?.start;
    const t = last.operands.find((o) => o.kind === "target");
    if (last.op === "jcc" && t && t.kind === "target") b.succ = [{ to: t.addr, kind: "t" }, ...(next !== undefined ? [{ to: next, kind: "f" as const }] : [])];
    else if (last.op === "jmp" && t && t.kind === "target") b.succ = [{ to: t.addr, kind: "u" }];
    else if (last.op !== "ret" && next !== undefined) b.succ = [{ to: next, kind: "u" }];
  });
  return blocks;
}

const BASE = lazy(() => buildCfg(assemble(cfgSource(0))));
export const BLOCK_NAMES = () => BASE().map((b) => b.name);

/** Runs classify(x) on the CPU: the result in EAX and the blocks it went through, in order. */
export function trace(x: number): { eax: number; path: number[] } {
  const r = runAll(cfgSource(x));
  const blocks = buildCfg(r.program);
  const path: number[] = [];
  for (const a of r.path) {
    const k = blocks.findIndex((b) => b.start === a);
    if (k >= 0) path.push(k);
  }
  return { eax: r.regs.eax | 0, path };
}

const CANDIDATES = [
  "if (x < 0) return -1;\nif (x > 100) return 2;\nreturn 1;",
  "if (x <= 0) return -1;\nif (x >= 100) return 2;\nreturn 1;",
  "if (x < 0) return 2;\nif (x > 100) return -1;\nreturn 1;",
];
const TEST_X = [-50, -1, 0, 1, 50, 99, 100, 101, 1000];
/** Runs every candidate in the C interpreter and compares with the CPU, input by input. */
export const matchingCandidate = lazy(() => {
  const cpu = TEST_X.map((x) => trace(x).eax);
  return CANDIDATES.findIndex((body) => {
    const prog = `#include <stdio.h>\nint classify(int x) {\n${body}\n}\nint main(void) {\n${TEST_X.map((x) => `  printf("%d\\n", classify(${x}));`).join("\n")}\n  return 0;\n}`;
    const r = runC(prog);
    if (r.error) return false;
    const got = r.out.trim().split("\n").map(Number);
    return got.length === cpu.length && got.every((v, i) => v === cpu[i]);
  });
});

// ---------------------------------------------------------------- the graph view

const W = 210;
const LINE = 14;
function layout(blocks: Block[]) {
  const idx = new Map(blocks.map((b, k) => [b.start, k]));
  const depth = blocks.map(() => 0);
  for (let pass = 0; pass < blocks.length; pass++)
    blocks.forEach((b, k) => b.succ.forEach((s) => {
      const j = idx.get(s.to)!;
      if (j > k) depth[j] = Math.max(depth[j], depth[k] + 1);
    }));
  const rows = new Map<number, number[]>();
  depth.forEach((d, k) => rows.set(d, [...(rows.get(d) ?? []), k]));
  const h = (b: Block) => 22 + LINE * b.instrs.length;
  const rowH = new Map<number, number>();
  rows.forEach((ks, d) => rowH.set(d, Math.max(...ks.map((k) => h(blocks[k])))));
  const maxCols = Math.max(...[...rows.values()].map((r) => r.length));
  const width = maxCols * (W + 40) + 60;
  const pos = blocks.map(() => ({ x: 0, y: 0, h: 0 }));
  let y = 10;
  [...rows.keys()].sort((a, b) => a - b).forEach((d) => {
    const ks = rows.get(d)!;
    const total = ks.length * W + (ks.length - 1) * 40;
    ks.forEach((k, i) => (pos[k] = { x: (width - total) / 2 + i * (W + 40), y, h: h(blocks[k]) }));
    y += rowH.get(d)! + 46;
  });
  return { pos, width, height: y - 20, idx, depth };
}

function CfgView({ blocks, on }: { blocks: Block[]; on: Set<number> }) {
  const { pos, width, height, idx, depth } = useMemo(() => layout(blocks), [blocks]);
  return (
    <svg className="lab-cfg-svg" viewBox={`0 0 ${width} ${height}`} role="img" aria-label={`Control-flow graph with ${blocks.length} blocks named ${blocks.map((b) => b.name).join(", ")}`}>
      <defs>
        <marker id="cfg-arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
          <path d="M0 0 L10 5 L0 10 z" />
        </marker>
      </defs>
      {blocks.flatMap((b, k) =>
        b.succ.map((s, n) => {
          const j = idx.get(s.to)!;
          const a = pos[k];
          const c = pos[j];
          const x1 = a.x + W / 2 + (b.succ.length > 1 ? (n === 0 ? 30 : -30) : 0);
          const y1 = a.y + a.h;
          const x2 = c.x + W / 2;
          const y2 = c.y;
          const mid = (y1 + y2) / 2;
          // an edge that skips a row goes around the outside, so it never runs under another block
          const skip = depth[j] - depth[k] > 1;
          const side = a.x + W / 2 > width / 2 ? a.x + W + 22 : a.x - 22;
          const d = skip
            ? `M${x1} ${y1} C${x1} ${y1 + 30} ${side} ${y1 + 20} ${side} ${mid} S${x2} ${y2 - 40} ${x2} ${y2 - 2}`
            : `M${x1} ${y1} C${x1} ${mid} ${x2} ${mid} ${x2} ${y2 - 2}`;
          return (
            <g key={`${k}-${n}`}>
              <path className={`edge ${s.kind}`} d={d} markerEnd="url(#cfg-arrow)" />
              {s.kind !== "u" ? (
                <text className="elabel" x={(x1 + x2) / 2 + 4} y={mid - 2}>
                  {s.kind === "t" ? "taken" : "not taken"}
                </text>
              ) : null}
            </g>
          );
        }),
      )}
      {blocks.map((b, k) => (
        <g key={b.start} className={"blk" + (on.has(k) ? " on" : "")} transform={`translate(${pos[k].x} ${pos[k].y})`}>
          <rect width={W} height={pos[k].h} rx="6" />
          <text className="bname" x="8" y="15">
            {b.name}
          </text>
          {b.instrs.map((ins, i) => (
            <text key={ins.addr} x="24" y={15 + i * LINE}>
              {ins.text.replace(/dword ptr /, "")}
            </text>
          ))}
        </g>
      ))}
    </svg>
  );
}

function Environment({ emit }: EnvProps) {
  const blocks = BASE();
  const [x, setX] = useState("150");
  const [res, setRes] = useState<{ x: number; eax: number; path: number[] } | null>(null);
  const [err, setErr] = useState("");
  const run = () => {
    const n = Number(x.trim());
    if (!Number.isInteger(n) || n < -100000 || n > 100000) {
      setErr("Type a whole number between -100000 and 100000.");
      return;
    }
    setErr("");
    const t = trace(n);
    setRes({ x: n, ...t });
    emit({ type: "cfg-run", detail: { x: n, eax: t.eax, path: t.path } });
  };
  return (
    <>
      <section className="widget lab-panel" aria-label="Control-flow graph">
        <header className="widget-head">
          <div>
            <h3 className="widget-title">classify: control-flow graph</h3>
            <span className="widget-sub">Basic blocks A to {blocks[blocks.length - 1].name}, built from the assembled code.</span>
          </div>
          <span className="sim-label">Training program</span>
        </header>
        <div className="widget-body stack">
          <div className="lab-cfg-legend">
            <span className="t">jump taken</span>
            <span className="f">not taken (falls through)</span>
            <span className="u">always</span>
          </div>
          <CfgView blocks={blocks} on={new Set(res?.path ?? [])} />
          <form
            className="row"
            onSubmit={(e) => {
              e.preventDefault();
              run();
            }}
          >
            <label className="label" htmlFor="cfg-x">
              x =
            </label>
            <input id="cfg-x" className="input mono" style={{ maxWidth: 120 }} value={x} onChange={(e) => setX(e.target.value)} />
            <button type="submit" className="btn btn-sm btn-primary">
              Run on the CPU
            </button>
            {err ? <span className="muted" role="alert">{err}</span> : null}
          </form>
          {res ? (
            <p className="note note-info" aria-live="polite">
              classify({res.x}): blocks {res.path.map((k) => blocks[k].name).join(", ")}. EAX = {res.eax}.
            </p>
          ) : null}
        </div>
      </section>
      <AsmRunBlock code={cfgSource(150)} title="The same code, step by step" />
    </>
  );
}

const pathOf = (x: number) => trace(x).path;
const names = (p: number[]) => p.map((k) => BLOCK_NAMES()[k]).join(", ");

export default defineLab({
  id: "lab-cfg",
  title: "Rebuild C from a control-flow graph",
  level: "advanced",
  track: "advanced-static",
  minutes: 35,
  summary: "Follow a function's control-flow graph, order its blocks for given inputs, pick the C code it came from and predict its output, then confirm on the CPU.",
  lessons: ["control-flow-graphs", "c-to-assembly-patterns", "disassembler-workflow", "data-flow-reasoning"],
  concepts: ["control-flow-graph", "basic-block", "jcc", "function", "decompiler"],
  objective: "Read a function as a graph of blocks and turn it back into the C conditions that made it.",
  knowledge: [
    { lesson: "control-flow-graphs", why: "Basic blocks end at a jump; edges are taken and not-taken paths." },
    { lesson: "c-to-assembly-patterns", why: "An if becomes cmp + an inverted jcc." },
    { lesson: "flags-and-branches", why: "jl and jg are signed compares." },
  ],
  scenario: {
    file: "classify (no symbols)",
    story: [
      "A disassembler shows a small function with no name and no symbols. Its graph view splits it into blocks.",
      "Rebuild what it does before you trust any decompiler: follow the edges for a few inputs, then check yourself on the CPU.",
    ],
  },
  layout: "split",
  Environment,
  tasks: [
    {
      id: "path-150",
      kind: "sequence",
      prompt: "x = 150. In which order do the blocks run? Click them in order.",
      items: BLOCK_NAMES(),
      hints: ["A loads x from [ebp+8] and compares it with 0.", "150 is not below 0, so jl is not taken. Is 150 greater than 100?"],
      explain: () => `${names(pathOf(150))}: not negative, but greater than 100, so jg goes to the block that sets EAX = 2.`,
      correct: () => pathOf(150),
    },
    {
      id: "path-neg",
      kind: "sequence",
      prompt: "x = -7. In which order do the blocks run?",
      items: BLOCK_NAMES(),
      hints: ["-7 is below 0: jl is taken.", "The block it jumps to ends in jmp done."],
      explain: () => `${names(pathOf(-7))}: three blocks. The middle compare with 100 never runs for negative input.`,
      correct: () => pathOf(-7),
    },
    {
      id: "source",
      kind: "choice",
      prompt: "Which C body did this function come from?",
      options: CANDIDATES.map((c) => "`" + c.replace(/\n/g, " ") + "`"),
      hints: ["`jl` jumps when x < 0 (signed). `jg` jumps when x > 100.", "Check the edge cases: what does x = 0 return? x = 100?"],
      explain: "The jumps go to the special cases: jl (x < 0) to -1, jg (x > 100) to 2, and the fall-through sets 1. All three candidates were run in the C interpreter and compared with the CPU on nine inputs; only one matches every time.",
      correct: () => matchingCandidate(),
    },
    {
      id: "predict",
      kind: "fields",
      prompt: "Predict classify(x) for these inputs.",
      fields: [0, 100, 101].map((x) => ({
        label: `x = ${x}`,
        check: (v: string) => numEq(v, trace(x).eax),
        answer: () => String(trace(x).eax),
        wrong: String(trace(x).eax === 1 ? 2 : 1),
      })),
      hints: ["Edge values decide: is 0 < 0? Is 100 > 100?", "Both answers are no, so 0 and 100 take the fall-through path."],
      explain: () => `0 gives ${trace(0).eax}, 100 gives ${trace(100).eax}, 101 gives ${trace(101).eax}. Off-by-one questions like these are where < and <= get mixed up.`,
    },
    {
      id: "confirm",
      kind: "event",
      prompt: "Confirm an edge case on the CPU: run x = 100 with the Run on the CPU button.",
      waiting: "Waiting for a CPU run with x = 100.",
      hints: ["Type 100 in the x box under the graph and press Run on the CPU.", "The blocks it ran light up."],
      explain: () => `classify(100) ran ${names(pathOf(100))} and returned ${trace(100).eax}. Running the real code is the final proof of your reading.`,
      match: (e) => e.type === "cfg-run" && (e.detail as { x?: number } | undefined)?.x === 100,
      sample: () => ({ type: "cfg-run", detail: { x: 100, ...trace(100) } }),
    },
    {
      id: "signed",
      kind: "choice",
      prompt: "What do the jumps tell you about the type of x?",
      options: ["It is a signed int: jl and jg are signed compares.", "It is unsigned: cmp always works on unsigned values.", "Nothing: the jump does not depend on the type."],
      hints: ["Unsigned compares use jb and ja (below, above)."],
      explain: "The compiler picks jl/jg for signed and jb/ja for unsigned types. That is how a decompiler decides between int and unsigned int.",
      correct: () => 0,
    },
  ],
  solution: () => [
    `Blocks: ${BASE().map((b) => `${b.name} (${b.instrs.map((i) => i.text).join("; ")})`).join(" | ")}.`,
    `x = 150: ${names(pathOf(150))}, EAX = ${trace(150).eax}. x = -7: ${names(pathOf(-7))}, EAX = ${trace(-7).eax}.`,
    `C: ${CANDIDATES[matchingCandidate()].replace(/\n/g, " ")}`,
    `classify(0) = ${trace(0).eax}, classify(100) = ${trace(100).eax}, classify(101) = ${trace(101).eax}.`,
  ],
  explore: [
    "In the step-by-step block, change `jg big` to `jge big`. Which inputs change their result?",
    "Open the same kind of function in Ghidra's graph view and in its decompiler. Do the two show the same conditions?",
    "Draw the graph for a for loop. Which block has an edge that goes back up?",
  ],
});
