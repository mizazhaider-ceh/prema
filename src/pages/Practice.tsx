import { useEffect, useMemo, useRef, useState } from "react";
import { LESSON_BY_ID, QUESTIONS, type Question } from "../lib/content";
import { TRACKS, trackMeta } from "../lib/tracks";
import { checkAnswer, scorePercent, shuffle, type Response } from "../lib/quiz";
import { recordAttempt, reviewQuestions, useProgress, weakTopics, type ProgressState } from "../lib/progress";
import { conceptLabel } from "../lib/graph";
import { navigate, type Route } from "../app/router";
import { QuestionCard } from "../ui/Quiz";
import { Bar, PageHead, useTitle } from "../ui/bits";
import { Icon } from "../ui/Icon";

type Source = "track" | "tag" | "weak" | "review" | "all";
type Mode = "practice" | "exam";

export interface PracticeConfig { source: Source; track: string; tag: string; count: number; mode: Mode; perQuestion: number }

/** Track of a question: from its lesson, or "tools" for tool questions. */
export function questionTrack(q: Question): string {
  return LESSON_BY_ID[q.lesson]?.track ?? (q.lesson.startsWith("tool:") ? "tools" : q.file);
}

export function selectQuestions(s: ProgressState, c: PracticeConfig, all: Question[] = QUESTIONS): Question[] {
  switch (c.source) {
    case "track": return all.filter((q) => questionTrack(q) === c.track);
    case "tag": return all.filter((q) => q.tags.includes(c.tag));
    case "weak": {
      const tags = new Set(weakTopics(s).map((w) => w.tag));
      return all.filter((q) => q.tags.some((t) => tags.has(t)));
    }
    case "review": return reviewQuestions(s);
    default: return all;
  }
}

const TAG_COUNTS = (() => {
  const m = new Map<string, number>();
  for (const q of QUESTIONS) for (const t of q.tags) m.set(t, (m.get(t) ?? 0) + 1);
  return [...m.entries()].sort((a, b) => b[1] - a[1]);
})();

function configFromRoute(route: Route): PracticeConfig {
  const q = route.query;
  const track = q.get("track") ?? "";
  const tag = q.get("tag") ?? "";
  const set = q.get("set");
  const source: Source = track ? "track" : tag ? "tag" : set === "weak" ? "weak" : set === "review" ? "review" : set === "all" ? "all" : "track";
  return { source, track: track || TRACKS[0].id, tag: tag || TAG_COUNTS[0]?.[0] || "", count: 10, mode: q.get("mode") === "exam" ? "exam" : "practice", perQuestion: 1.5 };
}

interface Session { config: PracticeConfig; questions: Question[]; startedAt: number }

export function Practice({ route }: { route: Route }) {
  useTitle("Practice");
  const [session, setSession] = useState<Session | null>(null);
  const routeKey = route.raw;
  useEffect(() => setSession(null), [routeKey]);
  if (session) {
    return session.config.mode === "exam"
      ? <ExamRun session={session} onExit={() => setSession(null)} />
      : <PracticeRun session={session} onExit={() => setSession(null)} />;
  }
  return <Setup key={routeKey} initial={configFromRoute(route)} onStart={setSession} />;
}

function Setup({ initial, onStart }: { initial: PracticeConfig; onStart: (s: Session) => void }) {
  const [state] = useProgress();
  const [c, setC] = useState<PracticeConfig>(initial);
  const set = (p: Partial<PracticeConfig>) => setC((x) => ({ ...x, ...p }));
  const pool = useMemo(() => selectQuestions(state, c), [state, c]);
  const weak = weakTopics(state);
  const count = c.count === 0 ? pool.length : Math.min(c.count, pool.length);
  const trackCounts = useMemo(() => {
    const m = new Map<string, number>();
    for (const q of QUESTIONS) { const t = questionTrack(q); m.set(t, (m.get(t) ?? 0) + 1); }
    return m;
  }, []);
  const start = () => {
    if (!pool.length) return;
    const qs = shuffle(pool, Date.now() & 0xffffffff).slice(0, count);
    onStart({ config: c, questions: qs, startedAt: Date.now() });
  };
  const sources: { id: Source; label: string }[] = [
    { id: "track", label: "By track" },
    { id: "tag", label: "By topic" },
    { id: "weak", label: `Weak topics (${weak.length})` },
    { id: "review", label: `Review list (${state.review.length})` },
    { id: "all", label: "Everything" },
  ];
  return (
    <div className="page page-narrow practice">
      <PageHead title="Practice" lead={`Build a question set from ${QUESTIONS.length} questions. Practice mode explains each answer at once. Exam mode is timed and shows feedback at the end.`} />
      <form className="practice-form" onSubmit={(e) => { e.preventDefault(); start(); }}>
        <fieldset className="pf-group">
          <legend className="pf-legend">Questions from</legend>
          <div className="segmented pf-seg">
            {sources.map((s) => <button key={s.id} type="button" aria-pressed={c.source === s.id} onClick={() => set({ source: s.id })}>{s.label}</button>)}
          </div>
          {c.source === "track" ? (
            <div className="field pf-field">
              <label className="label" htmlFor="pf-track">Track</label>
              <select id="pf-track" className="select" value={c.track} onChange={(e) => set({ track: e.target.value })}>
                {[...TRACKS.map((t) => t.id), ...(trackCounts.has("tools") ? ["tools"] : [])].map((t) => (
                  <option key={t} value={t}>{t === "tools" ? "Tool guides" : trackMeta(t).title} ({trackCounts.get(t) ?? 0})</option>
                ))}
              </select>
            </div>
          ) : null}
          {c.source === "tag" ? (
            <div className="field pf-field">
              <label className="label" htmlFor="pf-tag">Topic tag</label>
              <input id="pf-tag" className="input mono" list="pf-tags" value={c.tag} onChange={(e) => set({ tag: e.target.value.trim().toLowerCase() })} autoComplete="off" />
              <datalist id="pf-tags">{TAG_COUNTS.map(([t]) => <option key={t} value={t} />)}</datalist>
              <ul className="chips pf-tagchips">
                {TAG_COUNTS.slice(0, 18).map(([t, n]) => (
                  <li key={t}><button type="button" className={"chip" + (c.tag === t ? " is-on" : "")} aria-pressed={c.tag === t} onClick={() => set({ tag: t })}>{conceptLabel(t)} <span className="muted tnum">{n}</span></button></li>
                ))}
              </ul>
            </div>
          ) : null}
          {c.source === "weak" ? (
            weak.length ? (
              <p className="muted pf-field">Topics under 70% after 3 or more tries: {weak.map((w) => `${conceptLabel(w.tag)} (${Math.round(w.accuracy * 100)}%)`).join(", ")}.</p>
            ) : <p className="note pf-field">No weak topics yet. A topic counts as weak below 70% right after 3 or more tries.</p>
          ) : null}
          {c.source === "review" && !state.review.length ? <p className="note pf-field">Your review list is empty. Questions you get wrong land here until you get them right.</p> : null}
        </fieldset>

        <fieldset className="pf-group">
          <legend className="pf-legend">How many</legend>
          <div className="segmented">
            {[5, 10, 20, 0].map((n) => <button key={n} type="button" aria-pressed={c.count === n} onClick={() => set({ count: n })}>{n === 0 ? "All" : n}</button>)}
          </div>
        </fieldset>

        <fieldset className="pf-group">
          <legend className="pf-legend">Mode</legend>
          <div className="pf-modes">
            <label className={"pf-mode" + (c.mode === "practice" ? " is-on" : "")}>
              <input type="radio" name="pf-mode" checked={c.mode === "practice"} onChange={() => set({ mode: "practice" })} />
              <span className="pf-mode-title">Practice</span>
              <span className="pf-mode-sub">Feedback after each question. No clock.</span>
            </label>
            <label className={"pf-mode" + (c.mode === "exam" ? " is-on" : "")}>
              <input type="radio" name="pf-mode" checked={c.mode === "exam"} onChange={() => set({ mode: "exam" })} />
              <span className="pf-mode-title">Exam</span>
              <span className="pf-mode-sub">Timed. Answers and explanations at the end.</span>
            </label>
          </div>
          {c.mode === "exam" ? (
            <div className="field pf-field">
              <label className="label" htmlFor="pf-time">Time per question</label>
              <select id="pf-time" className="select" value={c.perQuestion} onChange={(e) => set({ perQuestion: Number(e.target.value) })}>
                <option value={1}>1 minute</option>
                <option value={1.5}>1.5 minutes</option>
                <option value={2}>2 minutes</option>
                <option value={3}>3 minutes</option>
              </select>
            </div>
          ) : null}
        </fieldset>

        <div className="pf-start">
          <p className="muted" role="status">
            {pool.length ? <>{count} of {pool.length} matching questions{c.mode === "exam" ? `, ${Math.ceil(count * c.perQuestion)} minutes` : ""}.</> : "No questions match this choice."}
          </p>
          <button type="submit" className="btn btn-primary btn-lg" disabled={!pool.length}><Icon name="play" size={16} /> Start {c.mode === "exam" ? "the exam" : "practice"}</button>
        </div>
      </form>
    </div>
  );
}

function sourceLabel(c: PracticeConfig): string {
  if (c.source === "track") return c.track === "tools" ? "Tool guides" : trackMeta(c.track).title;
  if (c.source === "tag") return `Topic: ${conceptLabel(c.tag)}`;
  if (c.source === "weak") return "Weak topics";
  if (c.source === "review") return "Review list";
  return "All questions";
}

function PracticeRun({ session, onExit }: { session: Session; onExit: () => void }) {
  const [i, setI] = useState(0);
  const [results, setResults] = useState<Record<string, boolean>>({});
  const qs = session.questions;
  const q = qs[i];
  const answered = Object.keys(results).length;
  const right = Object.values(results).filter(Boolean).length;
  const finished = i >= qs.length;
  const head = useRef<HTMLHeadingElement>(null);
  useEffect(() => { head.current?.focus({ preventScroll: false }); }, [i]);
  return (
    <div className="page page-narrow practice-run">
      <header className="run-head">
        <h1 ref={head} tabIndex={-1} className="run-title">{finished ? "Practice finished" : `Question ${i + 1} of ${qs.length}`}</h1>
        <p className="muted">{sourceLabel(session.config)}. {right} right of {answered} checked.</p>
        <Bar percent={scorePercent(Math.min(i, qs.length), qs.length)} label="Questions done" />
      </header>
      {finished ? (
        <div className="run-result">
          <p className="run-score tnum">{scorePercent(right, qs.length)}%</p>
          <p>{right} of {qs.length} right on the first check. Wrong answers went to your review list.</p>
          <div className="btn-group">
            <button type="button" className="btn btn-primary" onClick={onExit}>New set</button>
            <a className="btn" href="#/progress">See your progress</a>
          </div>
        </div>
      ) : (
        <>
          <QuestionCard key={q.id} q={q} onChecked={(ok) => setResults((r) => (q.id in r ? r : { ...r, [q.id]: ok }))} />
          <p className="muted run-from">From <a href={LESSON_BY_ID[q.lesson] ? `#/lesson/${q.lesson}` : `#/tools/${q.lesson.replace(/^tool:/, "")}`}>{LESSON_BY_ID[q.lesson]?.title ?? q.lesson.replace(/^tool:/, "")}</a></p>
          <div className="run-nav">
            <button type="button" className="btn" disabled={i === 0} onClick={() => setI(i - 1)}><Icon name="arrow-left" size={15} /> Previous</button>
            <button type="button" className="btn btn-ghost" onClick={onExit}>Stop</button>
            <button type="button" className="btn btn-primary" onClick={() => setI(i + 1)}>{i === qs.length - 1 ? "Finish" : "Next"} <Icon name="arrow-right" size={15} /></button>
          </div>
        </>
      )}
    </div>
  );
}

const mmss = (ms: number) => {
  const s = Math.max(0, Math.ceil(ms / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
};

function ExamRun({ session, onExit }: { session: Session; onExit: () => void }) {
  const [, update] = useProgress();
  const qs = session.questions;
  const limit = Math.ceil(qs.length * session.config.perQuestion) * 60_000;
  const [i, setI] = useState(0);
  const [answers, setAnswers] = useState<Record<string, Response | null>>({});
  const [now, setNow] = useState(Date.now());
  const [done, setDone] = useState<{ at: number; reason: "finished" | "time" } | null>(null);
  const [confirm, setConfirm] = useState(false);
  const left = session.startedAt + limit - now;
  const head = useRef<HTMLHeadingElement>(null);

  const finish = (reason: "finished" | "time") => {
    if (done) return;
    update((s) => qs.reduce((acc, q) => recordAttempt(acc, q, answers[q.id] != null && checkAnswer(q, answers[q.id]!)), s));
    setDone({ at: Date.now(), reason });
    window.scrollTo?.(0, 0);
  };
  useEffect(() => {
    if (done) return;
    const t = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(t);
  }, [done]);
  useEffect(() => { if (!done && left <= 0) finish("time"); });
  useEffect(() => { head.current?.focus(); }, [i, done]);

  const answeredCount = qs.filter((q) => answers[q.id] != null && answers[q.id] !== "").length;

  if (done) {
    const right = qs.filter((q) => answers[q.id] != null && checkAnswer(q, answers[q.id]!)).length;
    const pct = scorePercent(right, qs.length);
    const byTag = new Map<string, { a: number; c: number }>();
    for (const q of qs) for (const t of q.tags) {
      const e = byTag.get(t) ?? { a: 0, c: 0 };
      e.a++; if (answers[q.id] != null && checkAnswer(q, answers[q.id]!)) e.c++;
      byTag.set(t, e);
    }
    const tags = [...byTag.entries()].filter(([, e]) => e.a >= 2).sort((a, b) => a[1].c / a[1].a - b[1].c / b[1].a).slice(0, 8);
    return (
      <div className="page page-narrow practice-run">
        <header className="run-head">
          <h1 ref={head} tabIndex={-1} className="run-title">Exam results</h1>
          <p className="muted">{sourceLabel(session.config)}. {done.reason === "time" ? "Time ran out." : "You finished."} Time used: {mmss(Math.min(limit, done.at - session.startedAt))} of {mmss(limit)}.</p>
        </header>
        <div className="run-result">
          <p className={"run-score tnum" + (pct >= 80 ? " is-good" : pct < 50 ? " is-low" : "")}>{pct}%</p>
          <p>{right} of {qs.length} right. {qs.length - answeredCount ? `${qs.length - answeredCount} not answered. ` : ""}Every wrong or empty answer is now on your review list.</p>
          {tags.length ? (
            <div className="run-tags">
              <p className="mini-label">By topic</p>
              <ul className="run-tag-list">
                {tags.map(([t, e]) => (
                  <li key={t}><a href={`#/concept/${t}`}>{conceptLabel(t)}</a><span className="tnum">{e.c}/{e.a}</span></li>
                ))}
              </ul>
            </div>
          ) : null}
          <div className="btn-group">
            <button type="button" className="btn btn-primary" onClick={onExit}>New set</button>
            <button type="button" className="btn" onClick={() => navigate("/practice?set=review")}>Practise the review list</button>
          </div>
        </div>
        <h2 className="block-title run-review-title">Every question, with the answers</h2>
        <div className="q-list">
          {qs.map((q, n) => <QuestionCard key={q.id} q={q} index={n} mode="exam" revealed response={answers[q.id] ?? null} record={false} />)}
        </div>
      </div>
    );
  }

  const q = qs[i];
  const low = left < 60_000;
  return (
    <div className="page page-narrow practice-run exam-run">
      <header className="run-head exam-head">
        <div>
          <h1 ref={head} tabIndex={-1} className="run-title">Question {i + 1} of {qs.length}</h1>
          <p className="muted">{sourceLabel(session.config)}. {answeredCount} answered.</p>
        </div>
        <div className={"exam-clock tnum" + (low ? " is-low" : "")} role="timer" aria-label={`Time left ${mmss(left)}`}>
          <Icon name="clock" size={16} /> {mmss(left)}
        </div>
      </header>
      <nav className="exam-nav" aria-label="Questions">
        {qs.map((x, n) => {
          const has = answers[x.id] != null && answers[x.id] !== "" && !(Array.isArray(answers[x.id]) && (answers[x.id] as number[]).length === 0);
          return (
            <button key={x.id} type="button" className={"exam-dot" + (n === i ? " is-current" : "") + (has ? " is-answered" : "")} aria-current={n === i ? "step" : undefined} onClick={() => setI(n)} aria-label={`Question ${n + 1}${has ? ", answered" : ""}`}>
              {n + 1}
            </button>
          );
        })}
      </nav>
      <QuestionCard key={q.id} q={q} mode="exam" revealed={false} response={answers[q.id] ?? null} onResponse={(r) => setAnswers((a) => ({ ...a, [q.id]: r }))} record={false} />
      <div className="run-nav">
        <button type="button" className="btn" disabled={i === 0} onClick={() => setI(i - 1)}><Icon name="arrow-left" size={15} /> Previous</button>
        {i < qs.length - 1 ? <button type="button" className="btn btn-primary" onClick={() => setI(i + 1)}>Next <Icon name="arrow-right" size={15} /></button> : null}
        <button type="button" className={"btn" + (i === qs.length - 1 ? " btn-primary" : "")} onClick={() => (answeredCount < qs.length ? setConfirm(true) : finish("finished"))}>Finish the exam</button>
      </div>
      {confirm ? (
        <div className="note note-warn exam-confirm" role="alertdialog" aria-label="Finish with questions left?">
          <p>{qs.length - answeredCount} questions have no answer. They count as wrong.</p>
          <div className="btn-group">
            <button type="button" className="btn btn-primary" onClick={() => finish("finished")}>Finish now</button>
            <button type="button" className="btn" onClick={() => setConfirm(false)}>Keep going</button>
          </div>
        </div>
      ) : null}
    </div>
  );
}
