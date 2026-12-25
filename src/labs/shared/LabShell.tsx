// The lab page: objective, knowledge, scenario, environment, numbered tasks with hints, checks and explanations,
// the solution walkthrough and ideas to go further. Every lab is a LabSpec rendered by this one component.
import { Fragment, useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Icon } from "../../ui/Icon";
import { LESSON_BY_ID } from "../../lib/content";
import { choiceOptions, correctValue, matchRows, validate, type Verdict } from "./check";
import { scoreOf, useLabProgress, newProgress } from "./progress";
import type { LabCtx, LabEvent, LabSpec, TaskSpec, TaskValue, Text } from "./spec";

export const txt = (t: Text, ctx: LabCtx): string => (typeof t === "function" ? t(ctx) : t);
import "../labs.css";

/** Inline text: `code` and **bold**. */
export function Rich({ text }: { text: string }) {
  const parts = text.split(/(`[^`]+`|\*\*[^*]+\*\*)/g);
  return (
    <>
      {parts.map((p, i) =>
        p.startsWith("`") && p.endsWith("`") && p.length > 1 ? (
          <code key={i}>{p.slice(1, -1)}</code>
        ) : p.startsWith("**") && p.endsWith("**") && p.length > 3 ? (
          <strong key={i}>{p.slice(2, -2)}</strong>
        ) : (
          <Fragment key={i}>{p}</Fragment>
        ),
      )}
    </>
  );
}

const LEVEL_LABEL = { beginner: "Beginner", intermediate: "Intermediate", advanced: "Advanced" } as const;

export interface LabShellProps {
  spec: LabSpec;
  onComplete: (score?: number) => void;
  completed: boolean;
}

export function LabShell({ spec, onComplete, completed }: LabShellProps) {
  const [p, update, reset] = useLabProgress(spec.id);
  const ctx: LabCtx = useMemo(() => ({ seed: p.seed }), [p.seed]);
  const ids = useMemo(() => spec.tasks.map((t) => t.id), [spec]);
  const passedCount = ids.filter((id) => id in p.passed).length;
  const allPassed = passedCount === ids.length;
  const score = scoreOf(p, ids);
  const [eventNote, setEventNote] = useState<Record<string, string>>({});

  // onComplete once, when every task has passed
  const onCompleteRef = useRef(onComplete);
  onCompleteRef.current = onComplete;
  useEffect(() => {
    if (allPassed && !p.reported) {
      update((s) => ({ ...s, reported: true, score, solutionOpen: true }));
      onCompleteRef.current(score);
    }
  }, [allPassed, p.reported, score, update]);

  // events from the environment complete event tasks
  const pRef = useRef(p);
  pRef.current = p;
  const ctxRef = useRef(ctx);
  ctxRef.current = ctx;
  const emit = useCallback(
    (e: LabEvent) => {
      const cur = pRef.current;
      const notes: Record<string, string> = {};
      const newly: string[] = [];
      for (const t of spec.tasks) {
        if (t.kind !== "event" || t.id in cur.passed) continue;
        const v = validate(t, e, ctxRef.current);
        if (v.ok) newly.push(t.id);
        else if (v.msg) notes[t.id] = v.msg;
      }
      if (Object.keys(notes).length) setEventNote((n) => ({ ...n, ...notes }));
      if (newly.length) {
        update((s) => {
          const passed = { ...s.passed };
          for (const id of newly) passed[id] = { type: e.type };
          return { ...s, passed };
        });
      }
    },
    [spec, update],
  );

  const setDraft = (id: string, v: TaskValue) => update((s) => ({ ...s, drafts: { ...s.drafts, [id]: v } }));
  const [verdicts, setVerdicts] = useState<Record<string, Verdict>>({});
  const submit = (t: TaskSpec) => {
    const value = p.drafts[t.id] ?? null;
    const v = validate(t, value, ctx);
    setVerdicts((x) => ({ ...x, [t.id]: v }));
    update((s) =>
      v.ok
        ? { ...s, passed: { ...s.passed, [t.id]: value } }
        : { ...s, wrong: { ...s.wrong, [t.id]: (s.wrong[t.id] ?? 0) + 1 } },
    );
  };
  const hint = (t: TaskSpec) => update((s) => ({ ...s, hints: { ...s.hints, [t.id]: Math.min(t.hints.length, (s.hints[t.id] ?? 0) + 1) } }));
  const reveal = (t: TaskSpec) =>
    update((s) => ({
      ...s,
      revealed: s.revealed.includes(t.id) ? s.revealed : [...s.revealed, t.id],
      drafts: t.kind === "event" ? s.drafts : { ...s.drafts, [t.id]: correctValue(t, ctx) },
      hints: t.kind === "event" ? { ...s.hints, [t.id]: t.hints.length } : s.hints,
    }));

  const Env = spec.Environment;
  const nextId = ids.find((id) => !(id in p.passed));

  return (
    <div className="lab" data-lab={spec.id}>
      <section className="lab-brief" aria-label="About this lab">
        <div className="lab-objective">
          <h2 className="lab-h">Objective</h2>
          <p className="lab-objective-text">
            <Rich text={spec.objective} />
          </p>
          <div className="lab-meta">
            <span className={`badge lab-level-${spec.level}`}>{LEVEL_LABEL[spec.level]}</span>
            <span className="badge">{spec.tasks.length} tasks</span>
            <span className="badge">
              <Icon name="clock" size={13} /> {spec.minutes} min
            </span>
          </div>
        </div>
        <div className="lab-scenario">
          <h2 className="lab-h">Scenario</h2>
          <p className="lab-file">
            <Icon name="note" size={15} /> <span className="mono">{spec.scenario.file}</span>
            <span className="sim-label">Training file</span>
          </p>
          {spec.scenario.story.map((s, i) => (
            <p key={i} className="lab-story">
              <Rich text={s} />
            </p>
          ))}
        </div>
        <div className="lab-knowledge">
          <h2 className="lab-h">You need to know</h2>
          <ul className="lab-know-list">
            {spec.knowledge.map((k) => (
              <li key={k.lesson}>
                <a href={`#/lesson/${k.lesson}`}>{lessonTitle(k.lesson)}</a>
                <span className="muted"> <Rich text={k.why} /></span>
              </li>
            ))}
          </ul>
        </div>
      </section>

      <div className={`lab-work ${spec.layout === "split" ? "is-split" : "is-stack"}`}>
        <section className="lab-env" aria-label="Lab environment">
          <h2 className="lab-h lab-env-h">Environment</h2>
          <Env emit={emit} ctx={ctx} />
        </section>

        <section className="lab-tasks" aria-labelledby={`${spec.id}-tasks`}>
          <div className="lab-tasks-head">
            <h2 className="lab-h" id={`${spec.id}-tasks`}>
              Tasks
            </h2>
            <span className="lab-count tnum" aria-live="polite">
              {passedCount} of {ids.length} done{passedCount ? `, score ${score}` : ""}
            </span>
          </div>
          <div className="lab-bar" role="progressbar" aria-label="Tasks done" aria-valuemin={0} aria-valuemax={ids.length} aria-valuenow={passedCount}>
            <span style={{ width: `${(100 * passedCount) / ids.length}%` }} />
          </div>
          {spec.seeded ? (
            <p className="lab-seed muted">
              Your numbers are generated for you.{" "}
              <button type="button" className="btn btn-sm btn-ghost" onClick={() => update(() => newProgress())}>
                New numbers
              </button>
            </p>
          ) : null}
          <ol className="lab-task-list">
            {spec.tasks.map((t, i) => (
              <TaskCard
                key={t.id}
                n={i + 1}
                task={t}
                labId={spec.id}
                ctx={ctx}
                passed={t.id in p.passed}
                current={t.id === nextId}
                draft={p.drafts[t.id] ?? null}
                passedValue={p.passed[t.id] ?? null}
                hints={p.hints[t.id] ?? 0}
                revealed={p.revealed.includes(t.id)}
                verdict={verdicts[t.id]}
                eventNote={eventNote[t.id]}
                onDraft={(v) => setDraft(t.id, v)}
                onSubmit={() => submit(t)}
                onHint={() => hint(t)}
                onReveal={() => reveal(t)}
              />
            ))}
          </ol>
          {allPassed ? (
            <p className="note note-ok lab-done" role="status">
              <Icon name="check" size={15} /> All tasks pass. Score {p.score ?? score} of 100.{completed ? " The lab is marked as done." : ""}
            </p>
          ) : null}
        </section>
      </div>

      <section className="lab-solution" aria-labelledby={`${spec.id}-sol`}>
        <div className="lab-sol-head">
          <h2 className="lab-h" id={`${spec.id}-sol`}>
            Solution walkthrough
          </h2>
          {!p.solutionOpen ? (
            <button type="button" className="btn btn-sm" onClick={() => update((s) => ({ ...s, solutionOpen: true }))}>
              {allPassed ? "Show the walkthrough" : "Show it now (spoils the tasks)"}
            </button>
          ) : (
            <button type="button" className="btn btn-sm btn-ghost" onClick={() => update((s) => ({ ...s, solutionOpen: false }))}>
              Hide
            </button>
          )}
        </div>
        {p.solutionOpen ? (
          <ol className="lab-sol-list">
            {spec.solution(ctx).map((s, i) => (
              <li key={i}>
                <Rich text={s} />
              </li>
            ))}
          </ol>
        ) : (
          <p className="muted lab-sol-closed">It opens by itself when every task passes.</p>
        )}
      </section>

      <section className="lab-explore" aria-labelledby={`${spec.id}-more`}>
        <h2 className="lab-h" id={`${spec.id}-more`}>
          Go further
        </h2>
        <ul>
          {spec.explore.map((s, i) => (
            <li key={i}>
              <Rich text={s} />
            </li>
          ))}
        </ul>
        <div className="lab-reset">
          <ResetButton onReset={reset} />
        </div>
      </section>
    </div>
  );
}

function ResetButton({ onReset }: { onReset: () => void }) {
  const [ask, setAsk] = useState(false);
  if (!ask)
    return (
      <button type="button" className="btn btn-sm btn-ghost" onClick={() => setAsk(true)}>
        Reset this lab
      </button>
    );
  return (
    <span className="row">
      <span className="muted">Clear your answers in this lab?</span>
      <button type="button" className="btn btn-sm btn-danger" onClick={() => { onReset(); setAsk(false); }}>
        Clear answers
      </button>
      <button type="button" className="btn btn-sm btn-ghost" onClick={() => setAsk(false)}>
        Keep them
      </button>
    </span>
  );
}

function lessonTitle(id: string): string {
  return LESSON_BY_ID[id]?.title ?? id.replace(/-/g, " ").replace(/^./, (c) => c.toUpperCase());
}

// ---------------------------------------------------------------- one task

interface TaskCardProps {
  n: number;
  task: TaskSpec;
  labId: string;
  ctx: LabCtx;
  passed: boolean;
  current: boolean;
  draft: TaskValue;
  passedValue: TaskValue;
  hints: number;
  revealed: boolean;
  verdict?: Verdict;
  eventNote?: string;
  onDraft: (v: TaskValue) => void;
  onSubmit: () => void;
  onHint: () => void;
  onReveal: () => void;
}

function TaskCard(props: TaskCardProps) {
  const { n, task, passed, hints, verdict } = props;
  const uid = `${props.labId}-${task.id}`;
  const value = passed && task.kind !== "event" ? props.passedValue : props.draft;
  const showBad = !passed && verdict && !verdict.ok;
  return (
    <li className={"lab-task" + (passed ? " is-passed" : "") + (props.current ? " is-current" : "")} aria-labelledby={`${uid}-p`}>
      <div className="lab-task-top">
        <span className="lab-task-n tnum" aria-hidden="true">
          {passed ? <Icon name="check" size={14} /> : n}
        </span>
        <p className="lab-task-prompt" id={`${uid}-p`}>
          <span className="sr-only">Task {n}{passed ? ", done" : ""}: </span>
          <Rich text={txt(task.prompt, props.ctx)} />
        </p>
      </div>
      {task.code ? <pre className="lab-code">{txt(task.code, props.ctx)}</pre> : null}
      <form
        className="lab-task-form"
        onSubmit={(e) => {
          e.preventDefault();
          if (!passed) props.onSubmit();
        }}
      >
        <TaskInput task={task} uid={uid} ctx={props.ctx} value={value} disabled={passed} onChange={props.onDraft} />
        {task.kind === "event" ? (
          <p className={"lab-wait" + (passed ? " is-ok" : "")} aria-live="polite">
            {passed ? "Done in the environment." : <><span className="lab-wait-dot" aria-hidden="true" /> <Rich text={task.waiting} /></>}
          </p>
        ) : null}
        {!passed && props.eventNote ? <p className="note note-warn lab-msg">{props.eventNote}</p> : null}
        {!passed ? (
          <div className="lab-task-actions">
            {task.kind !== "event" ? (
              <button type="submit" className="btn btn-sm btn-primary">
                Check
              </button>
            ) : null}
            {hints < task.hints.length ? (
              <button type="button" className="btn btn-sm btn-ghost" onClick={props.onHint}>
                {hints === 0 ? "Show a hint" : `Next hint (${hints + 1} of ${task.hints.length})`}
              </button>
            ) : null}
            {task.kind !== "checklist" && !props.revealed && hints >= task.hints.length ? (
              <button type="button" className="btn btn-sm btn-ghost" onClick={props.onReveal}>
                {task.kind === "event" ? "Show me how" : "Fill in the answer"}
              </button>
            ) : null}
          </div>
        ) : null}
      </form>
      {!passed && hints > 0 ? (
        <ol className="lab-hints" aria-label="Hints">
          {task.hints.slice(0, hints).map((h, i) => (
            <li key={i}>
              <Rich text={txt(h, props.ctx)} />
            </li>
          ))}
        </ol>
      ) : null}
      {!passed && props.revealed && task.kind === "event" ? (
        <p className="note note-info lab-msg">Do what the last hint says in the environment. This task passes by itself when the environment reports it.</p>
      ) : null}
      {showBad ? (
        <p className="note note-bad lab-msg" role="alert">
          {verdict!.msg ? <Rich text={verdict!.msg} /> : "Not right yet. Look again, or open a hint."}
        </p>
      ) : null}
      {passed ? (
        <div className="note note-ok lab-explain">
          <Rich text={txt(task.explain, props.ctx)} />
        </div>
      ) : null}
    </li>
  );
}

// ---------------------------------------------------------------- inputs

function TaskInput({ task, uid, ctx, value, disabled, onChange }: { task: TaskSpec; uid: string; ctx: LabCtx; value: TaskValue; disabled: boolean; onChange: (v: TaskValue) => void }): ReactNode {
  switch (task.kind) {
    case "text":
      return (
        <div className="field lab-field">
          <label className="label" htmlFor={`${uid}-in`}>
            {task.label}
          </label>
          <input
            id={`${uid}-in`}
            className={"input" + (task.mono !== false ? " mono" : "")}
            value={typeof value === "string" ? value : ""}
            placeholder={task.placeholder}
            disabled={disabled}
            autoComplete="off"
            spellCheck={false}
            onChange={(e) => onChange(e.target.value)}
          />
        </div>
      );
    case "fields": {
      const arr = Array.isArray(value) ? (value as string[]) : [];
      return (
        <div className="lab-fields">
          {task.fields.map((f, i) => (
            <div key={i} className="field lab-field">
              <label className="label" htmlFor={`${uid}-f${i}`}>
                {f.label}
              </label>
              <input
                id={`${uid}-f${i}`}
                className={"input" + (f.mono !== false ? " mono" : "")}
                value={arr[i] ?? ""}
                placeholder={f.placeholder}
                disabled={disabled}
                autoComplete="off"
                spellCheck={false}
                onChange={(e) => {
                  const next = task.fields.map((_, k) => arr[k] ?? "");
                  next[i] = e.target.value;
                  onChange(next);
                }}
              />
            </div>
          ))}
        </div>
      );
    }
    case "choice":
      return (
        <fieldset className="lab-options" disabled={disabled}>
          <legend className="sr-only">Pick one answer</legend>
          {choiceOptions(task, ctx).map((o, i) => (
            <label key={i} className={"lab-opt" + (value === String(i) ? " is-picked" : "")}>
              <input type="radio" name={`${uid}-r`} value={i} checked={value === String(i)} onChange={() => onChange(String(i))} />
              <span>
                <Rich text={o} />
              </span>
            </label>
          ))}
        </fieldset>
      );
    case "multi": {
      const set = new Set(Array.isArray(value) ? (value as string[]).map(String) : []);
      return (
        <fieldset className="lab-options" disabled={disabled}>
          <legend className="sr-only">Pick every answer that is true</legend>
          {task.options.map((o, i) => (
            <label key={i} className={"lab-opt" + (set.has(String(i)) ? " is-picked" : "")}>
              <input
                type="checkbox"
                checked={set.has(String(i))}
                onChange={(e) => {
                  const next = new Set(set);
                  if (e.target.checked) next.add(String(i));
                  else next.delete(String(i));
                  onChange([...next].sort((a, b) => Number(a) - Number(b)));
                }}
              />
              <span>
                <Rich text={o} />
              </span>
            </label>
          ))}
        </fieldset>
      );
    }
    case "match": {
      const arr = Array.isArray(value) ? (value as string[]) : [];
      const rows = matchRows(task, ctx);
      return (
        <div className="lab-match" role="group" aria-label="Match each row">
          {rows.map((r, i) => (
            <div key={i} className="lab-match-row">
              <label className="lab-match-label" htmlFor={`${uid}-m${i}`}>
                <Rich text={r} />
              </label>
              <select
                id={`${uid}-m${i}`}
                className="select"
                value={arr[i] ?? ""}
                disabled={disabled}
                onChange={(e) => {
                  const next = rows.map((_, k) => arr[k] ?? "");
                  next[i] = e.target.value;
                  onChange(next);
                }}
              >
                <option value="">Choose</option>
                {task.options.map((o, k) => (
                  <option key={k} value={k}>
                    {o}
                  </option>
                ))}
              </select>
            </div>
          ))}
        </div>
      );
    }
    case "sequence": {
      const seq = Array.isArray(value) ? (value as number[]).map(Number) : [];
      return (
        <div className="lab-seq">
          <div className="lab-seq-now" aria-live="polite">
            <span className="label">Your order</span>
            <span className="lab-seq-path mono">
              {seq.length ? seq.map((k, i) => (
                <Fragment key={i}>
                  {i ? <span className="lab-seq-sep" aria-hidden="true">›</span> : null}
                  <span className="lab-seq-step">{task.items[k]}</span>
                </Fragment>
              )) : <span className="muted">empty: click the items below in order</span>}
            </span>
          </div>
          {!disabled ? (
            <div className="lab-seq-pick" role="group" aria-label="Add a step">
              {task.items.map((it, k) => (
                <button key={k} type="button" className="btn btn-sm mono" onClick={() => onChange([...seq, k])} aria-label={`Add ${it}`}>
                  {it}
                </button>
              ))}
              <button type="button" className="btn btn-sm btn-ghost" disabled={!seq.length} onClick={() => onChange(seq.slice(0, -1))}>
                Undo
              </button>
              <button type="button" className="btn btn-sm btn-ghost" disabled={!seq.length} onClick={() => onChange([])}>
                Clear
              </button>
            </div>
          ) : null}
        </div>
      );
    }
    case "event":
      return null;
    case "checklist": {
      const arr = Array.isArray(value) ? (value as string[]) : [];
      const set = (i: number, v: string) => {
        const len = task.items.length + (task.notes ? 1 : 0);
        const next = Array.from({ length: len }, (_, k) => arr[k] ?? (k < task.items.length ? "0" : ""));
        next[i] = v;
        onChange(next);
      };
      return (
        <div className="stack">
          {task.notes ? (
            <div className="field">
              <label className="label" htmlFor={`${uid}-notes`}>
                {task.notes.label}
              </label>
              <textarea
                id={`${uid}-notes`}
                className="textarea lab-notes"
                value={arr[task.items.length] ?? ""}
                placeholder={task.notes.placeholder}
                disabled={disabled}
                onChange={(e) => set(task.items.length, e.target.value)}
              />
            </div>
          ) : null}
          <fieldset className="lab-options" disabled={disabled}>
            <legend className="label">Check your own work</legend>
            {task.items.map((it, i) => (
              <label key={i} className={"lab-opt" + (arr[i] === "1" ? " is-picked" : "")}>
                <input type="checkbox" checked={arr[i] === "1"} onChange={(e) => set(i, e.target.checked ? "1" : "0")} />
                <span>
                  <Rich text={it} />
                </span>
              </label>
            ))}
          </fieldset>
        </div>
      );
    }
  }
}
