// stack-lab: a visual stack for push, pop, call, ret, prologue/epilogue and ret N.
// Runs real code on the teaching CPU; slot meanings are tracked as the code runs.
import { useMemo, useRef, useState } from "react";
import { DEFAULT_ESP, Machine, type Instr, type Program } from "../../engine/x86";
import type { WidgetProps } from "../types";
import { a8, answerIsNumber, decTip, h8, hN } from "./fmt";
import { useSession } from "./parts";
import { build, Session } from "./session";

interface StackPreset {
  id: string;
  title: string;
  goal: string;
  code: string;
}

export const STACK_PRESETS: StackPreset[] = [
  {
    id: "push-pop",
    title: "push / pop",
    goal: "push makes ESP 4 smaller, then stores the value at [esp]. pop reads [esp], then makes ESP 4 bigger. The old value stays in memory.",
    code: `mov eax, 0x11111111
push eax          ; ESP - 4, then [esp] = EAX
push 0x22         ; ESP - 4, then [esp] = 0x22
pop ebx           ; EBX = [esp] = 0x22, then ESP + 4
pop ecx           ; ECX = 0x11111111, then ESP + 4`,
  },
  {
    id: "call-ret",
    title: "call / ret",
    goal: "call pushes the address of the next instruction (the return address) and jumps. ret pops it back into EIP.",
    code: `main:
  push 0x7          ; argument 1
  call double_it    ; push the return address, jump
  add esp, 4        ; the caller removes the argument
  hlt
double_it:
  mov eax, [esp+4]  ; argument 1 is just above the return address
  add eax, eax
  ret               ; EIP = [esp], then ESP + 4`,
  },
  {
    id: "frame",
    title: "prologue / epilogue",
    goal: "push ebp and mov ebp, esp build a frame. Arguments are at [ebp+8], [ebp+12]. Locals are at [ebp-4], [ebp-8]. mov esp, ebp and pop ebp undo it.",
    code: `main:
  push 0x30         ; argument 2
  push 0x12         ; argument 1
  call mix
  add esp, 8        ; cdecl: the caller cleans up
  hlt
mix:
  push ebp          ; save the caller's EBP
  mov ebp, esp      ; EBP = base of this frame
  sub esp, 8        ; room for two locals
  mov eax, [ebp+8]  ; argument 1
  mov [ebp-4], eax  ; local 1
  mov ecx, [ebp+12] ; argument 2
  mov [ebp-8], ecx  ; local 2
  add eax, ecx
  mov esp, ebp      ; free the locals
  pop ebp           ; restore the caller's EBP
  ret`,
  },
  {
    id: "ret-n",
    title: "ret N (stdcall)",
    goal: "With stdcall the function removes its own arguments: ret 8 pops the return address and then adds 8 to ESP. The caller has no add esp.",
    code: `main:
  push 0x2          ; argument 2
  push 0x1          ; argument 1
  call add_std
  hlt               ; no add esp here: the callee cleaned up
add_std:
  mov eax, [esp+4]
  add eax, [esp+8]
  ret 8             ; EIP = [esp], then ESP + 4 + 8`,
  },
];

/** Meaning of each stack slot, found by replaying the program up to the current step. */
function slotMeanings(p: Program, steps: number): Map<number, string> {
  const m = new Machine(p, { maxSteps: 5000 });
  const mean = new Map<number, string>();
  const opText = (ins: Instr) => ins.text.split(" ").slice(1).join(" ");
  for (let i = 0; i < steps && !m.halted; i++) {
    const ins = m.currentInstr;
    const before = m.regs;
    m.step();
    if (!ins) continue;
    const esp = m.regs.esp;
    if (ins.op === "push") {
      const src = opText(ins);
      mean.set(esp, src === "ebp" ? "saved EBP (the caller's frame)" : `pushed ${src}`);
    } else if (ins.op === "call") {
      mean.set(esp, `return address ${h8(ins.addr + ins.size)}`);
      for (let k = 1; k <= 4; k++) {
        const a = esp + 4 * k;
        const t = mean.get(a);
        if (!t || !t.startsWith("pushed")) break;
        mean.set(a, `argument ${k} (${t.slice(7)})`);
      }
    } else if (ins.op === "sub" && ins.operands[0]?.kind === "reg" && ins.operands[0].reg === "esp") {
      for (let a = esp; a < before.esp; a += 4) mean.set(a, "local (space only)");
    } else if (ins.op === "mov" && ins.operands[0]?.kind === "mem" && ins.operands[0].base === "ebp" && ins.operands[0].disp < 0) {
      mean.set((m.regs.ebp + ins.operands[0].disp) >>> 0, `local [ebp${ins.operands[0].disp}]`);
    }
  }
  return mean;
}

function ownProgram(lines: string[]): string {
  return lines.join("\n");
}

export function StackLab({ config }: WidgetProps) {
  const first = STACK_PRESETS.find((p) => p.id === config?.program) ?? STACK_PRESETS[0];
  const [mode, setMode] = useState<string>(config?.program === "own" ? "own" : first.id);
  const preset = STACK_PRESETS.find((p) => p.id === mode);
  const [own, setOwn] = useState<string[]>([]);
  const [line, setLine] = useState("");
  const [ownErr, setOwnErr] = useState("");
  const [debugOrder, setDebugOrder] = useState(false);
  const [predict, setPredict] = useState(false);
  const [guess, setGuess] = useState("");
  const [verdict, setVerdict] = useState<{ ok: boolean; text: string } | null>(null);
  const [score, setScore] = useState({ right: 0, total: 0 });
  const guessRef = useRef<HTMLInputElement>(null);

  const source = preset ? preset.code : ownProgram(own);
  const built = useMemo(() => build(source || "nop"), [source]);
  const session = useMemo(() => {
    if (!built.program) return null;
    const s = new Session(built.program, { limit: 2000 });
    if (!preset) {
      // typed mode: everything typed so far has run
      s.run();
      s.status = own.length ? `Ran ${own.length} line${own.length === 1 ? "" : "s"}. ${s.last?.explanation ?? ""}` : "Type an instruction such as push 5, pop eax, mov eax, 3 or sub esp, 8.";
    }
    return s;
  }, [built.program, preset, own.length]);
  useSession(session);

  const s = session;
  const m = s?.m;
  const meanings = useMemo(() => (s ? slotMeanings(s.program, s.m.steps) : new Map<number, string>()), [s, s?.version]);

  if (!s || !m) return null;
  const esp = m.regs.esp;
  const ebp = m.regs.ebp;
  const minEsp = Math.min(esp, ...[...meanings.keys()]);
  const top = DEFAULT_ESP + 8;
  const bottom = Math.min(minEsp - 8, DEFAULT_ESP - 24);
  const rows: number[] = [];
  for (let a = top; a >= bottom; a -= 4) rows.push(a);
  if (debugOrder) rows.reverse();
  const cur = s.current;
  const halted = m.halted;

  const step = () => {
    if (predict && !halted) {
      const t = guess.trim();
      if (!t) {
        setVerdict({ ok: false, text: "Type your prediction for ESP first (hex like 0019FF7C), then press Step." });
        guessRef.current?.focus();
        return;
      }
      const before = esp;
      s.stepInto();
      const after = s.m.regs.esp;
      const ok = answerIsNumber(t, after);
      const diff = (after - before) | 0;
      setScore((x) => ({ right: x.right + (ok ? 1 : 0), total: x.total + 1 }));
      setVerdict({
        ok,
        text: `${ok ? "Correct." : "Not quite."} ESP went from ${h8(before)} to ${h8(after)} (${diff === 0 ? "no change" : diff > 0 ? `+${diff}` : diff}).`,
      });
      setGuess("");
      return;
    }
    s.stepInto();
  };

  const addOwn = () => {
    const t = line.trim();
    if (!t) return;
    const next = [...own, t];
    const b = build(ownProgram(next));
    if (b.error) {
      setOwnErr(b.error.message);
      return;
    }
    const mm = new Machine(b.program, { maxSteps: 2000 });
    mm.run(2000);
    if (mm.haltReason === "fault") {
      setOwnErr(`That line would crash: ${mm.fault?.message}.`);
      return;
    }
    setOwn(next);
    setLine("");
    setOwnErr("");
  };

  return (
    <section className="widget cv cv-stacklab" aria-label="Stack lab">
      <header className="widget-head">
        <div className="cv-headtext">
          <h3 className="widget-title">Stack lab</h3>
          <span className="widget-sub">The stack grows down: push makes ESP smaller.</span>
        </div>
        <span className="sim-label">Simulated CPU</span>
      </header>
      <div className="widget-body cv-stack-gap">
        <div className="segmented cv-seg" role="group" aria-label="Sequence">
          {STACK_PRESETS.map((p) => (
            <button key={p.id} type="button" aria-pressed={mode === p.id} onClick={() => setMode(p.id)}>
              {p.title}
            </button>
          ))}
          <button type="button" aria-pressed={mode === "own"} onClick={() => setMode("own")}>
            Type your own
          </button>
        </div>
        <p className="cv-goal">{preset ? preset.goal : "Type one instruction at a time. It runs at once and the stack updates. Try push 5, push eax, pop ebx, sub esp, 8."}</p>
        <div className="cv-sl-grid">
          <div className="cv-pane">
            <div className="cv-pane-h">Code</div>
            {preset ? (
              <ol className="cv-sl-code" aria-label="Program">
                {s.program.instructions.map((ins) => {
                  const isCur = !halted && cur?.addr === ins.addr;
                  return (
                    <li key={ins.addr} className={"mono" + (isCur ? " cur" : "")} aria-current={isCur ? "step" : undefined}>
                      <span className="cv-sl-mark" aria-hidden="true">{isCur ? "\u25B6" : ""}</span>
                      {ins.labels.length ? <span className="cv-dis-label">{ins.labels[0]}: </span> : null}
                      {ins.text}
                    </li>
                  );
                })}
              </ol>
            ) : (
              <>
                <ol className="cv-sl-code" aria-label="Lines you ran">
                  {own.map((l, i) => (
                    <li key={i} className="mono">
                      <span className="cv-sl-mark" aria-hidden="true" />
                      {l}
                    </li>
                  ))}
                  {!own.length ? <li className="muted">Nothing yet.</li> : null}
                </ol>
                <div className="cv-patchbar cv-mt">
                  <input
                    className="input mono"
                    value={line}
                    placeholder="push 5"
                    aria-label="Instruction to run"
                    onChange={(e) => setLine(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") addOwn();
                    }}
                  />
                  <button type="button" className="btn btn-sm btn-primary" onClick={addOwn}>
                    Run line
                  </button>
                  <button type="button" className="btn btn-sm btn-ghost" disabled={!own.length} onClick={() => setOwn([])}>
                    Clear
                  </button>
                </div>
                {ownErr ? <p className="note note-bad cv-mt" role="alert">{ownErr}</p> : null}
              </>
            )}
            <div className="cv-sl-regs">
              {(["esp", "ebp", "eax", "ebx", "ecx", "eip"] as const).map((r) => (
                <span key={r} className="cv-sl-reg">
                  <span className="muted">{r.toUpperCase()}</span>{" "}
                  <span className={"mono" + (s.changed.regs.has(r) ? " changed" : "")} title={decTip(m.regs[r])}>
                    {hN(m.regs[r], 8)}
                  </span>
                </span>
              ))}
            </div>
          </div>
          <div className="cv-pane">
            <div className="cv-pane-h">
              Stack
              <label className="check cv-hint">
                <input type="checkbox" checked={debugOrder} onChange={(e) => setDebugOrder(e.target.checked)} /> Debugger order (low addresses on top)
              </label>
            </div>
            <p className="muted cv-small">{debugOrder ? "Low addresses at the top, like the x32dbg stack pane." : "High addresses at the top. New values appear lower down."}</p>
            <div className="cv-sl-stack" role="table" aria-label="Stack slots">
              {rows.map((a) => {
                let v = 0;
                try {
                  v = m.read32(a);
                } catch {
                  v = 0;
                }
                const free = a < esp;
                const ch = [0, 1, 2, 3].some((k) => s.changed.mem.has(a + k));
                const mean = meanings.get(a);
                return (
                  <div key={a} role="row" className={"cv-sl-row" + (free ? " free" : "") + (a === esp ? " esp" : "") + (a === ebp && ebp ? " ebp" : "")}>
                    <span role="cell" className="cv-sl-ptrs">
                      {a === esp ? <span className="cv-tag esp">ESP</span> : null}
                      {a === ebp && ebp ? <span className="cv-tag ebp">EBP</span> : null}
                    </span>
                    <span role="cell" className="mono cv-saddr">
                      {a8(a)}
                      {ebp && !free && a !== ebp && Math.abs(a - ebp) <= 16 ? <span className="muted cv-off"> ebp{a > ebp ? "+" : "-"}{Math.abs(a - ebp)}</span> : null}
                    </span>
                    <span role="cell" className={"mono cv-sl-val" + (ch ? " changed" : "")} title={decTip(v)}>
                      {hN(v, 8)}
                    </span>
                    <span role="cell" className="cv-scomment">{free ? (mean ? `free (old value stays: ${mean})` : "") : (mean ?? (a >= DEFAULT_ESP ? "the caller's data" : ""))}</span>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
        <p className={"cv-explain" + (halted && m.haltReason === "fault" ? " bad" : "")} aria-live="polite">
          {s.status}
        </p>
        {preset && predict && !halted ? (
          <div className="cv-predict">
            <label className="field">
              <span className="label">
                Next: <span className="mono">{cur?.text ?? "end"}</span>. What will ESP be after it runs?
              </span>
              <input
                ref={guessRef}
                className="input mono"
                value={guess}
                placeholder={a8(esp)}
                aria-label="Predicted ESP in hex"
                onChange={(e) => setGuess(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") step();
                }}
              />
            </label>
          </div>
        ) : null}
        {verdict ? <p className={"note " + (verdict.ok ? "note-ok" : "note-bad")} aria-live="polite">{verdict.text}</p> : null}
      </div>
      <footer className="widget-foot cv-foot">
        {preset ? (
          <div className="btn-group">
            <button type="button" className="btn btn-sm btn-primary" disabled={halted} onClick={step}>
              Step
            </button>
            <button type="button" className="btn btn-sm" disabled={!m.canStepBack} onClick={() => s.back()}>
              Back
            </button>
            <button
              type="button"
              className="btn btn-sm"
              onClick={() => {
                s.restart();
                setVerdict(null);
              }}
            >
              Reset
            </button>
            <label className="check">
              <input
                type="checkbox"
                checked={predict}
                onChange={(e) => {
                  setPredict(e.target.checked);
                  setVerdict(null);
                }}
              />{" "}
              Predict ESP before each step
            </label>
          </div>
        ) : (
          <span className="muted cv-small">Each line runs on the simulated CPU as soon as you add it.</span>
        )}
        {score.total ? (
          <span className="mono cv-small">
            ESP predictions: {score.right} / {score.total}
          </span>
        ) : null}
      </footer>
    </section>
  );
}
