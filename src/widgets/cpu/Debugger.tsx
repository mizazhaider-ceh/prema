// debugger: a conceptual user-mode debugger CPU view (x32dbg style) on the
// teaching CPU, with guided scenarios. Everything here is simulated.
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent } from "react";
import { REGS, isRegName, type Instr } from "../../engine/x86";
import type { WidgetProps } from "../types";
import { API_INFO } from "./apis";
import { a8, bytesText, h8, parseNum } from "./fmt";
import { FlagPanel, HexDump, RegPanel, StackView, useSession } from "./parts";
import { DEBUGGER_SCENARIOS, ScenarioRun, createScenarioSession, type Scenario } from "./scenarios";
import type { DebugEvent, Session } from "./session";

export interface DebuggerProps extends WidgetProps {
  /** scenario id (also accepted as config.scenario) */
  scenario?: string;
  onEvent?: (e: { type: string; detail?: unknown }) => void;
}

const useIso = typeof window === "undefined" ? useEffect : useLayoutEffect;

/** Source comments by line, so the disassembly can show them. */
function sourceComments(src: string): Map<number, string> {
  const out = new Map<number, string>();
  src.split("\n").forEach((l, i) => {
    const k = l.indexOf(";");
    if (k >= 0 && l.slice(0, k).trim()) out.set(i + 1, l.slice(k + 1).trim());
  });
  return out;
}

function autoComment(s: Session, ins: Instr, atEip: boolean): string {
  const parts: string[] = [];
  for (const o of ins.operands) {
    if (o.kind === "import") {
      const info = API_INFO[o.name];
      parts.push(`<&${o.name}>${info ? ` ${info.conv}` : ""}`);
    } else if (o.kind === "target") {
      const nm = s.nameOf(o.addr);
      if (nm) parts.push(`<${s.module.replace(/\.exe$/, "")}.${nm}>`);
    } else if (o.kind === "imm" && o.value >= s.program.dataBase && o.value < s.program.dataBase + s.program.data.length) {
      try {
        const str = s.m.readCString(o.value, 48);
        if (str.length >= 2 && /^[\x20-\x7e]+$/.test(str)) parts.push(`"${str}"`);
        else parts.push(s.nameOf(o.value) ?? "");
      } catch {
        /* ignore */
      }
    }
  }
  if (atEip && !s.m.halted) {
    const p = s.predict(ins);
    if (p !== undefined) parts.push(p ? "jump is taken" : "jump is not taken");
  }
  return parts.filter(Boolean).join("  ");
}

/** Resolve the dump "Go to" text: hex, a label, a register name or [esp+4]. */
function resolveAddr(s: Session, text: string): number | null {
  const t = text.trim().toLowerCase();
  if (!t) return null;
  const lab = s.program.labels.get(text.trim());
  if (lab !== undefined) return lab;
  if (isRegName(t) && REGS[t].size === 4) return s.m.getReg(t);
  if (t === "eip") return s.eip;
  const mem = /^\[\s*(e[a-z]{2})\s*([+-]\s*(?:0x)?[0-9a-f]+)?\s*\]$/.exec(t);
  if (mem && isRegName(mem[1])) {
    const off = mem[2] ? parseNum(mem[2].replace(/\s/g, "").replace(/^\+/, "")) : 0;
    const base = s.m.getReg(mem[1]);
    try {
      return s.m.read32((base + ((off ?? 0) | 0)) >>> 0);
    } catch {
      return null;
    }
  }
  return parseNum(t, true);
}

function stringLen(s: Session, addr: number): number {
  let n = 0;
  try {
    while (n < 64 && s.m.read8(addr + n) !== 0) n++;
  } catch {
    /* unmapped */
  }
  return Math.max(n, 1);
}

export function Debugger({ config, scenario, onEvent }: DebuggerProps) {
  const wanted = scenario ?? config?.scenario;
  const initial = DEBUGGER_SCENARIOS.find((x) => x.id === wanted) ?? DEBUGGER_SCENARIOS[0];
  const [scId, setScId] = useState(initial.id);
  const sc: Scenario = DEBUGGER_SCENARIOS.find((x) => x.id === scId) ?? initial;
  const session = useMemo(() => createScenarioSession(sc), [sc]);
  const run = useMemo(() => new ScenarioRun(sc, session, () => {}, false), [sc, session]);
  useSession(session);
  const evRef = useRef(onEvent);
  evRef.current = onEvent;

  useEffect(() => {
    run.setEmit((e) => evRef.current?.(e));
    const offEval = run.attach();
    const offFwd = session.on((e: DebugEvent) => evRef.current?.(e));
    return () => {
      offEval();
      offFwd();
    };
  }, [run, session]);

  const s = session;
  const m = s.m;
  const comments = useMemo(() => sourceComments(sc.source), [sc]);
  const [sel, setSel] = useState<number>(s.program.codeBase);
  const [tab, setTab] = useState<"bps" | "calls" | "log">("log");
  const [goto, setGoto] = useState("");
  const [gotoErr, setGotoErr] = useState("");
  const [showHint, setShowHint] = useState(false);
  const [answer, setAnswer] = useState("");
  const [dumpHl, setDumpHl] = useState<[number, number] | undefined>(undefined);
  const disRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setSel(s.program.codeBase);
    setShowHint(false);
    setAnswer("");
    setDumpHl(undefined);
  }, [s]);
  useEffect(() => {
    setShowHint(false);
    setAnswer("");
  }, [run.index]);

  // keep the EIP row visible
  useIso(() => {
    const box = disRef.current;
    const row = box?.querySelector<HTMLElement>(".cv-dis-row.eip");
    if (!box || !row) return;
    const top = row.offsetTop - box.offsetTop;
    if (top < box.scrollTop || top + row.offsetHeight > box.scrollTop + box.clientHeight) box.scrollTop = Math.max(0, top - box.clientHeight / 3);
  }, [s.version]);

  const eip = s.eip;
  const halted = m.halted;
  const fault = m.haltReason === "fault" ? m.fault : undefined;

  const follow = (addr: number) => {
    s.gotoDump(addr);
    setDumpHl([addr, addr + stringLen(s, addr)]);
    setGotoErr("");
  };

  const cmd = {
    run: () => s.run(),
    into: () => s.stepInto(),
    over: () => s.stepOver(),
    out: () => s.stepOut(),
    cursor: () => s.runTo(sel),
    restart: () => s.restart(),
    back: () => s.back(),
    bp: () => s.toggleBp(sel),
  };

  const onKey = (e: KeyboardEvent<HTMLElement>) => {
    const tag = (e.target as HTMLElement).tagName;
    if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;
    const k = e.key;
    let done = true;
    if (k === "F9" && e.ctrlKey) cmd.out();
    else if (k === "F9") cmd.run();
    else if (k === "F7") cmd.into();
    else if (k === "F8") cmd.over();
    else if (k === "F4") cmd.cursor();
    else if (k === "F2") cmd.bp();
    else done = false;
    if (done) e.preventDefault();
  };

  const instrs = s.program.instructions;
  const onDisKey = (e: KeyboardEvent<HTMLDivElement>) => {
    const i = instrs.findIndex((x) => x.addr === sel);
    if (e.key === "ArrowDown" && i < instrs.length - 1) {
      setSel(instrs[i + 1].addr);
      e.preventDefault();
    } else if (e.key === "ArrowUp" && i > 0) {
      setSel(instrs[i - 1].addr);
      e.preventDefault();
    } else if (e.key === "Home") {
      setSel(eip);
      e.preventDefault();
    }
  };

  const task = run.task;
  const bpList = [...s.bps.entries()];
  const frames = m.callStack;
  const log = s.log;

  return (
    <section className="widget cv cv-dbg" aria-label="Debugger simulation" onKeyDown={onKey}>
      <header className="widget-head">
        <div className="cv-headtext">
          <h3 className="widget-title">Debugger</h3>
          <span className="widget-sub">
            {s.module}: a user-mode debugger CPU view, like x32dbg.
          </span>
        </div>
        <div className="row cv-headctl">
          <select className="select cv-select" value={scId} onChange={(e) => setScId(e.target.value)} aria-label="Scenario">
            {DEBUGGER_SCENARIOS.map((x) => (
              <option key={x.id} value={x.id}>
                {x.title}
              </option>
            ))}
          </select>
          <span className="sim-label">Simulated debugger</span>
        </div>
      </header>
      <div className="widget-body cv-dbg-body">
      <div className="cv-toolbar" role="toolbar" aria-label="Debugger commands">
        <button type="button" className="btn btn-sm btn-primary" disabled={halted} onClick={cmd.run} title="Run until a breakpoint, an exception or the end (F9)">
          Run <span className="kbd">F9</span>
        </button>
        <button type="button" className="btn btn-sm" disabled={halted} onClick={cmd.into} title="Run one instruction, enter calls (F7)">
          Step into <span className="kbd">F7</span>
        </button>
        <button type="button" className="btn btn-sm" disabled={halted} onClick={cmd.over} title="Run one instruction, run calls completely (F8)">
          Step over <span className="kbd">F8</span>
        </button>
        <button type="button" className="btn btn-sm" disabled={halted} onClick={cmd.out} title="Run until the ret of the current function (Ctrl+F9)">
          Till return <span className="kbd">Ctrl+F9</span>
        </button>
        <button type="button" className="btn btn-sm" disabled={halted} onClick={cmd.cursor} title="Run until EIP reaches the selected line (F4)">
          Run to cursor <span className="kbd">F4</span>
        </button>
        <button type="button" className="btn btn-sm" onClick={cmd.restart} title="Start the program again. Breakpoints stay.">
          Restart
        </button>
        <button type="button" className="btn btn-sm btn-ghost" disabled={!m.canStepBack} onClick={cmd.back} title="Undo one instruction. Real debuggers cannot do this.">
          Back <span className="cv-extra">teaching extra</span>
        </button>
      </div>

      <p className={"cv-explain cv-dbg-status" + (fault ? " bad" : "")} aria-live="polite">
        {fault ? <strong>Exception: </strong> : null}
        {s.status}
      </p>

      <div className="cv-dbg-grid">
        <div className="cv-pane cv-area-dis">
          <div className="cv-pane-h">
            CPU <span className="muted cv-hint">click the dot (or F2) for a breakpoint, arrows move the cursor</span>
          </div>
          <div className="cv-dis cv-dis-scroll" ref={disRef} role="grid" aria-label="Disassembly" tabIndex={0} onKeyDown={onDisKey}>
            {instrs.map((ins) => {
              const isEip = ins.addr === eip;
              const bp = s.bps.get(ins.addr);
              const isSel = ins.addr === sel;
              const c = autoComment(s, ins, isEip);
              const src = comments.get(ins.line);
              return (
                <div key={ins.addr}>
                  {ins.labels.filter((l) => !l.startsWith(".")).map((l) => (
                    <div key={l} className="cv-dis-labelrow mono" aria-hidden="true">
                      {l}:
                    </div>
                  ))}
                  <div
                    role="row"
                    aria-selected={isSel}
                    aria-current={isEip ? "step" : undefined}
                    className={"cv-dis-row cv-dis-dbg" + (isEip ? " eip" : "") + (isSel ? " sel" : "") + (bp !== undefined ? (bp ? " bp" : " bp-off") : "") + (isEip && fault ? " fault" : "")}
                    onClick={() => setSel(ins.addr)}
                    onDoubleClick={() => s.toggleBp(ins.addr)}
                  >
                    <span role="gridcell" className="cv-gut">
                      <button
                        type="button"
                        className="cv-bpdot"
                        tabIndex={-1}
                        aria-label={`${bp ? "Remove" : "Set"} breakpoint at ${h8(ins.addr)}`}
                        onClick={(e) => {
                          e.stopPropagation();
                          setSel(ins.addr);
                          s.toggleBp(ins.addr);
                        }}
                      />
                      <span className="cv-eipmark" aria-hidden="true">{isEip ? "EIP \u25B6" : ""}</span>
                    </span>
                    <span role="gridcell" className="mono cv-dis-addr">{a8(ins.addr)}</span>
                    <span role="gridcell" className="mono cv-dis-bytes muted">{bytesText(ins.bytes)}</span>
                    <span role="gridcell" className="mono cv-dis-text">{ins.disasm}</span>
                    <span role="gridcell" className="cv-dis-cmt">
                      {c ? <span className="cv-auto">{c}</span> : null}
                      {src ? <span className="muted"> {src}</span> : null}
                    </span>
                  </div>
                </div>
              );
            })}
            <div className={"cv-dis-row cv-dis-dbg cv-dis-end" + (eip === s.program.codeEnd ? " eip" : "")} role="row">
              <span role="gridcell" className="cv-gut">
                <span className="cv-eipmark">{eip === s.program.codeEnd ? "EIP \u25B6" : ""}</span>
              </span>
              <span role="gridcell" className="mono cv-dis-addr">{a8(s.program.codeEnd)}</span>
              <span role="gridcell" className="muted">end of code</span>
            </div>
          </div>
          <div className="cv-dis-foot">
            <span className="muted cv-small">
              Selected <span className="mono">{h8(sel)}</span>
            </span>
            <button type="button" className="btn btn-sm btn-ghost" onClick={() => s.setEip(sel)} disabled={halted || sel === eip} title="Set EIP to the selected line (Set new origin here)">
              Set EIP here
            </button>
            <button type="button" className="btn btn-sm btn-ghost" onClick={() => s.toggleBp(sel)}>
              Toggle breakpoint <span className="kbd">F2</span>
            </button>
          </div>
        </div>

        <div className="cv-pane cv-area-regs">
          <div className="cv-pane-h">
            Registers <span className="muted cv-hint">double click a value to change it</span>
          </div>
          <RegPanel regs={m.regs} changed={s.changed.regs as Set<string>} onEdit={(r, v) => s.setReg(r, v)} onFollow={follow} />
          <div className="cv-pane-h cv-subhead">
            Flags <span className="muted cv-hint">double click (or Enter) to flip</span>
          </div>
          <FlagPanel flags={m.flags} undef={m.undefinedFlags} changed={s.changed.flags as Set<string>} onFlip={(f) => s.setFlag(f, m.flags[f] ? 0 : 1)} />
        </div>

        <div className="cv-pane cv-area-dump">
          <div className="cv-pane-h">Dump</div>
          <form
            className="cv-goto"
            onSubmit={(e) => {
              e.preventDefault();
              const a = resolveAddr(s, goto);
              if (a === null) setGotoErr("Type an address (0040300C), a label (buffer), a register (esi) or [esp+4].");
              else follow(a);
            }}
          >
            <input className="input mono" value={goto} onChange={(e) => setGoto(e.target.value)} aria-label="Go to address" placeholder="Go to: 00403000, buffer, esi, [esp+4]" />
            <button type="submit" className="btn btn-sm">
              Go
            </button>
            <button type="button" className="btn btn-sm btn-ghost" title="Stop right after an instruction writes these 4 bytes (hardware breakpoint)" onClick={() => s.addWatch(s.dumpAddr, 4)}>
              Break on write
            </button>
          </form>
          {gotoErr ? <p className="note note-bad cv-mt">{gotoErr}</p> : null}
          <HexDump s={s} start={s.dumpAddr} rows={8} highlight={dumpHl} />
        </div>

        <div className="cv-pane cv-area-stack">
          <div className="cv-pane-h">
            Stack <span className="muted cv-hint">click a value to follow it in the dump</span>
          </div>
          <StackView s={s} count={10} before={1} onFollow={follow} />
        </div>

        <div className="cv-pane cv-area-tabs">
          <div className="tabs" role="tablist" aria-label="More panes">
            {(
              [
                ["log", `Log (${log.length})`],
                ["bps", `Breakpoints (${bpList.length + s.watches.length})`],
                ["calls", `Call stack (${frames.length})`],
              ] as const
            ).map(([k, label]) => (
              <button key={k} type="button" role="tab" className="tab" aria-selected={tab === k} onClick={() => setTab(k)}>
                {label}
              </button>
            ))}
          </div>
          <div className="cv-tabbody" role="tabpanel">
            {tab === "log" ? (
              <ol className="cv-log" aria-label="Log">
                {log.map((l, i) => (
                  <li key={i} className={"mono " + (l.kind === "out" ? "out" : "api")}>
                    <span className="cv-log-k">{l.kind === "out" ? "output" : "api"}</span> {l.text}
                  </li>
                ))}
                {fault ? (
                  <li className="mono fault">
                    <span className="cv-log-k">exception</span> EXCEPTION_ACCESS_VIOLATION at {h8(fault.eip)}: {fault.message}
                  </li>
                ) : null}
                {m.halted && !fault ? (
                  <li className="mono muted">
                    <span className="cv-log-k">debugger</span> process finished ({m.haltReason})
                  </li>
                ) : null}
                {!log.length && !m.halted ? <li className="muted">No output yet. Simulated API calls (printf, strcmp, MessageBoxA ...) are logged here.</li> : null}
              </ol>
            ) : tab === "bps" ? (
              <div className="cv-bps">
                {!bpList.length && !s.watches.length ? <p className="muted">No breakpoints. Select a line and press F2, or click its dot.</p> : null}
                {bpList.map(([addr, on]) => {
                  const ins = s.instrAt(addr);
                  return (
                    <div key={addr} className="cv-bprow">
                      <label className="check">
                        <input type="checkbox" checked={on} onChange={(e) => s.setBpEnabled(addr, e.target.checked)} /> <span className="mono">{a8(addr)}</span>
                      </label>
                      <span className="mono muted">{ins?.disasm}</span>
                      <span className="muted">{s.nameOf(addr) ?? ""}</span>
                      <span className="muted cv-small">software (int3)</span>
                      <button type="button" className="btn btn-sm btn-ghost" onClick={() => s.toggleBp(addr)}>
                        Remove
                      </button>
                    </div>
                  );
                })}
                {s.watches.map((w, i) => (
                  <div key={"w" + i} className="cv-bprow">
                    <label className="check">
                      <input type="checkbox" checked={w.enabled} onChange={() => s.toggleWatch(i)} /> <span className="mono">{a8(w.addr)}</span>
                    </label>
                    <span className="muted">{s.nameOf(w.addr) ?? ""}</span>
                    <span className="muted cv-small">hardware, write, {w.size} bytes</span>
                    <button type="button" className="btn btn-sm btn-ghost" onClick={() => s.removeWatch(i)}>
                      Remove
                    </button>
                  </div>
                ))}
              </div>
            ) : (
              <ol className="cv-calls" aria-label="Call stack">
                {[...frames].reverse().map((f, i) => (
                  <li key={i} className="mono">
                    {f.name ?? h8(f.target)} <span className="muted">called from {a8(f.callSite)}, returns to {a8(f.returnAddress)}</span>
                  </li>
                ))}
                <li className="mono muted">main (entry point {a8(s.program.codeBase)})</li>
              </ol>
            )}
          </div>
        </div>
      </div>

      <div className="cv-guide" aria-label="Scenario guide">
        <div className="cv-guide-head">
          <h4 className="cv-guide-title">{sc.title}</h4>
          <span className="mono muted cv-small">
            {Math.min(run.index, sc.tasks.length)} / {sc.tasks.length} tasks
          </span>
        </div>
        <p className="cv-goal">{sc.objective}</p>
        <ol className="cv-tasks">
          {sc.tasks.map((t, i) => (
            <li key={t.id} className={i < run.index ? "done" : i === run.index ? "cur" : "todo"} aria-current={i === run.index ? "step" : undefined}>
              <span className="cv-task-mark" aria-hidden="true">{i < run.index ? "\u2713" : i + 1}</span>
              <span>{t.text}</span>
            </li>
          ))}
        </ol>
        {task ? (
          <div className="cv-task-now">
            {task.question ? (
              <form
                className="cv-question"
                onSubmit={(e) => {
                  e.preventDefault();
                  run.answer(answer);
                }}
              >
                {task.question.kind === "choice" ? (
                  <fieldset className="cv-choices">
                    <legend className="label">{task.question.label}</legend>
                    {task.question.options?.map((o, i) => (
                      <label key={i} className="check cv-choice">
                        <input type="radio" name={`q-${sc.id}-${task.id}`} value={String(i)} checked={answer === String(i)} onChange={() => setAnswer(String(i))} /> {o}
                      </label>
                    ))}
                  </fieldset>
                ) : (
                  <label className="field">
                    <span className="label">{task.question.label}</span>
                    <input className="input mono" value={answer} onChange={(e) => setAnswer(e.target.value)} />
                  </label>
                )}
                <button type="submit" className="btn btn-sm btn-primary" disabled={!answer.trim()}>
                  Check
                </button>
              </form>
            ) : null}
            <div className="btn-group">
              <button type="button" className="btn btn-sm btn-ghost" aria-expanded={showHint} onClick={() => setShowHint((x) => !x)}>
                {showHint ? "Hide hint" : "Hint"}
              </button>
              <button type="button" className="btn btn-sm btn-ghost" onClick={() => run.showMe()} title={task.question ? "Fill in the answer" : "Do this step for me"}>
                {task.question ? "Show the answer" : "Show me"}
              </button>
            </div>
            {showHint ? <p className="note note-info">{task.hint}</p> : null}
          </div>
        ) : (
          <p className="note note-ok">
            <strong>Scenario complete.</strong> {sc.summary}
          </p>
        )}
        {run.feedback && task?.id !== run.feedback.taskId ? <p className="note note-ok" aria-live="polite">{run.feedback.text}</p> : null}
        {run.feedback && !run.feedback.ok && task?.id === run.feedback.taskId ? <p className="note note-bad" aria-live="polite">{run.feedback.text}</p> : null}
      </div>
      </div>
    </section>
  );
}
