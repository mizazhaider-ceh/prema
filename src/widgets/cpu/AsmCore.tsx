// The CPU simulator core used by ```asm-run blocks (compact) and the cpu-sim widget (large).
import { useEffect, useMemo, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { build, Session } from "./session";
import { bytesGutter, CodeEditor, DataView, FlagPanel, HexDump, RegPanel, StackView, useSession } from "./parts";
import { h8 } from "./fmt";

export interface AsmCoreProps {
  initialCode: string;
  title: string;
  variant: "block" | "sim";
  /** extra controls in the head (preset picker) */
  headExtra?: ReactNode;
  /** text shown above the editor (preset goal) */
  intro?: ReactNode;
  /** extra panel below (help) */
  after?: ReactNode;
  imports?: string[];
}

export function AsmCore({ initialCode, title, variant, headExtra, intro, after, imports = [] }: AsmCoreProps) {
  const original = useRef(initialCode.replace(/\s+$/, ""));
  const [code, setCode] = useState(original.current);
  const [showBytes, setShowBytes] = useState(variant === "sim");
  const importsKey = imports.join(",");
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const built = useMemo(() => build(code, importsKey ? importsKey.split(",") : []), [code, importsKey]);
  const session = useMemo(() => (built.program ? new Session(built.program, { limit: 2000 }) : null), [built.program]);
  useSession(session);
  const histRef = useRef<HTMLOListElement>(null);

  useEffect(() => {
    const el = histRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  });

  const s = session;
  const m = s?.m;
  const cur = s?.current ?? null;
  const halted = !!m?.halted;
  const edited = code !== original.current;
  const visited = useMemo(() => {
    const set = new Set<number>();
    if (s) for (const t of s.trace) {
      const i = s.program.addrToInstr.get(t.addr);
      if (i !== undefined) set.add(s.program.instructions[i].line);
    }
    return set;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [s, s?.version]);

  const onKey = (e: KeyboardEvent<HTMLDivElement>) => {
    if ((e.target as HTMLElement).tagName === "TEXTAREA" || !s) return;
    if (e.key === "F7") {
      e.preventDefault();
      s.stepInto();
    } else if (e.key === "F9") {
      e.preventDefault();
      s.run();
    }
  };

  const status = !s
    ? "Fix the error to run the program."
    : halted
      ? m?.haltReason === "fault"
        ? "Crashed"
        : "Finished"
      : `Next: ${cur ? cur.text : "end of code"}`;

  return (
    <section className={"widget cv cv-asm cv-" + variant} aria-label={title} onKeyDown={onKey}>
      <header className="widget-head">
        <div className="cv-headtext">
          <h3 className="widget-title">{title}</h3>
          <span className="widget-sub">Edit the code, then step through it one instruction at a time.</span>
        </div>
        <div className="row cv-headctl">
          {headExtra}
          <label className="check">
            <input type="checkbox" checked={showBytes} onChange={(e) => setShowBytes(e.target.checked)} /> Show bytes
          </label>
          <span className="sim-label">Simulated CPU</span>
        </div>
      </header>
      <div className="widget-body">
        {intro ? <div className="cv-intro">{intro}</div> : null}
        <div className="cv-asm-grid">
          <div className="cv-col-code">
            <CodeEditor
              value={code}
              onChange={setCode}
              lang="asm"
              label={`${title}: assembly code`}
              currentLine={!halted && cur ? cur.line : undefined}
              errorLine={built.error?.line}
              gutter={showBytes ? (ln) => bytesGutter(s, ln) : undefined}
              gutterWidth="26ch"
              visited={visited}
              maxHeight={variant === "sim" ? 520 : 380}
            />
            {built.error ? (
              <p className="note note-bad cv-err" role="alert">
                <strong>Line {built.error.line}:</strong> {built.error.message}
              </p>
            ) : null}
          </div>
          {s && m ? (
            <div className="cv-col-state">
              <div className="cv-pane">
                <div className="cv-pane-h">Registers</div>
                <RegPanel regs={m.regs} changed={s.changed.regs as Set<string>} compact={variant === "block"} />
              </div>
              <div className="cv-pane">
                <div className="cv-pane-h">Flags</div>
                <FlagPanel flags={m.flags} undef={m.undefinedFlags} changed={s.changed.flags as Set<string>} />
              </div>
              <div className="cv-pane">
                <div className="cv-pane-h">
                  Stack <span className="muted cv-hint">lower addresses at the top, like a debugger</span>
                </div>
                <StackView s={s} count={variant === "sim" ? 8 : 5} before={variant === "sim" ? 2 : 1} />
              </div>
              {s.program.data.length ? (
                <div className="cv-pane">
                  <div className="cv-pane-h">Data at {h8(s.program.dataBase)}</div>
                  <DataView s={s} />
                  {variant === "sim" ? <HexDump s={s} start={s.program.dataBase} rows={Math.min(4, Math.ceil(s.program.data.length / 16))} /> : null}
                </div>
              ) : null}
            </div>
          ) : null}
        </div>
        {s ? (
          <p className={"cv-explain" + (m?.halted && m.haltReason === "fault" ? " bad" : "")} aria-live="polite">
            {s.status}
          </p>
        ) : null}
        {s && s.trace.length ? (
          <details className="cv-history" open={variant === "sim"}>
            <summary>Execution history ({s.trace.length} step{s.trace.length === 1 ? "" : "s"})</summary>
            <ol ref={histRef} className="cv-hist-list">
              {s.trace.slice(-200).map((t) => (
                <li key={t.n}>
                  <span className="mono muted">{String(t.n).padStart(3, " ")}</span> <span className="mono">{t.text}</span>
                  <span className="cv-hist-exp">{t.explanation}</span>
                </li>
              ))}
            </ol>
          </details>
        ) : null}
        {after}
      </div>
      <footer className="widget-foot cv-foot">
        <div className="btn-group">
          <button type="button" className="btn btn-primary btn-sm" disabled={!s || halted} onClick={() => s?.stepInto()} title="Run one instruction (F7)">
            Step
          </button>
          <button type="button" className="btn btn-sm" disabled={!s || !m?.canStepBack} onClick={() => s?.back()} title="Undo the last instruction">
            Back
          </button>
          <button type="button" className="btn btn-sm" disabled={!s || halted} onClick={() => s?.run()} title="Run until the end (at most 2000 steps) (F9)">
            Run
          </button>
          <button type="button" className="btn btn-sm" disabled={!s} onClick={() => s?.restart()} title="Start again from the first instruction">
            Reset
          </button>
          {edited ? (
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => setCode(original.current)}>
              Restore original code
            </button>
          ) : null}
        </div>
        <span className="cv-status mono" aria-live="off">
          {s ? <span>step {m?.steps ?? 0}</span> : null}
          {s ? <span>EIP {h8(m?.regs.eip ?? 0)}</span> : null}
          <span className="muted">{status}</span>
        </span>
      </footer>
    </section>
  );
}
