import { useRef, useState } from "react";
import { GLOSSARY, LESSONS, LESSON_BY_ID, TOOL_BY_ID, termSlug } from "../lib/content";
import { TRACKS, humanize } from "../lib/tracks";
import { conceptLabel } from "../lib/graph";
import {
  exportState, isDone, isMastered, overallCompletion, recommendations, reviewQuestions, topicStats, trackCompletion, useProgress, validateImport, weakTopics, type ProgressState,
} from "../lib/progress";
import { LABS } from "../labs";
import { MdInline } from "../ui/Markdown";
import { Bar, PageHead, ProgressRing, fmtDate, useTitle } from "../ui/bits";
import { Icon } from "../ui/Icon";

export function ProgressPage() {
  useTitle("Your progress");
  const [state, , store] = useProgress();
  const all = overallCompletion(state);
  const mastered = LESSONS.filter((l) => isMastered(state, l.id));
  const weak = weakTopics(state);
  const review = reviewQuestions(state);
  const stats = topicStats(state);
  const attempts = Object.values(state.quiz).reduce((s, r) => s + r.attempts, 0);
  const correct = Object.values(state.quiz).reduce((s, r) => s + r.correct, 0);
  const labsDone = Object.entries(state.labs).filter(([, v]) => v.done);
  const recs = recommendations(state, 3);

  return (
    <div className="page progress-page">
      <PageHead title="Your progress" lead="Everything here is stored only in this browser. Export it to keep a copy or move it to another computer." />

      <section className="pg-overview" aria-label="Summary">
        <div className="pg-ring">
          <ProgressRing percent={all.percent} size={96} stroke={7} label={`${all.percent}% of lessons complete`} />
          <span className="pg-ring-num tnum">{all.percent}%</span>
        </div>
        <dl className="pg-stats">
          <div><dt>Lessons complete</dt><dd className="tnum">{all.done} / {all.total}</dd></div>
          <div><dt>Mastered</dt><dd className="tnum">{mastered.length}</dd></div>
          <div><dt>Answers checked</dt><dd className="tnum">{attempts}</dd></div>
          <div><dt>Accuracy</dt><dd className="tnum">{attempts ? Math.round((correct / attempts) * 100) + "%" : "none yet"}</dd></div>
          <div><dt>Labs done</dt><dd className="tnum">{labsDone.length}</dd></div>
          <div><dt>On review list</dt><dd className="tnum">{review.length}</dd></div>
        </dl>
      </section>

      <div className="pg-grid">
        <section className="pg-block" aria-labelledby="pg-tracks">
          <h2 id="pg-tracks" className="block-title">Tracks</h2>
          <ul className="pg-tracks">
            {TRACKS.map((t) => {
              const c = trackCompletion(state, t.id);
              if (!c.total) return null;
              const m = LESSONS.filter((l) => l.track === t.id && isMastered(state, l.id)).length;
              return (
                <li key={t.id}>
                  <a href={`#/track/${t.id}`} className="pg-track-name">{t.title}</a>
                  <span className="muted tnum pg-track-num">{c.done}/{c.total}{m ? `, ${m} mastered` : ""}</span>
                  <Bar percent={c.percent} color={t.color} label={`${t.title}: ${c.percent}% complete`} />
                </li>
              );
            })}
          </ul>
        </section>

        <section className="pg-block" aria-labelledby="pg-weak">
          <h2 id="pg-weak" className="block-title">Weak topics</h2>
          {weak.length ? (
            <ul className="pg-weak">
              {weak.map((w) => (
                <li key={w.tag}>
                  <a href={`#/concept/${w.tag}`}>{conceptLabel(w.tag)}</a>
                  <span className="tnum pg-acc">{Math.round(w.accuracy * 100)}% of {w.attempts}</span>
                  <a className="btn btn-sm" href={`#/practice?tag=${encodeURIComponent(w.tag)}`}>Practise</a>
                </li>
              ))}
            </ul>
          ) : (
            <p className="muted">{stats.length ? "No weak topics. A topic counts as weak below 70% right after 3 or more tries." : "Answer some quiz questions and your weak topics show here."}</p>
          )}
          {recs.length ? (
            <>
              <h3 className="mini-label pg-sub">Recommended</h3>
              <ul className="link-list">{recs.map((r) => <li key={r.lesson.id}><a href={`#/lesson/${r.lesson.id}`}>{r.lesson.title}</a> <span className="muted">{r.reason === "weak" ? `for ${conceptLabel(r.topic!)}` : "next in order"}</span></li>)}</ul>
            </>
          ) : null}
        </section>

        <section className="pg-block" aria-labelledby="pg-review">
          <h2 id="pg-review" className="block-title">Review list <span className="kg-count tnum">{review.length}</span></h2>
          {review.length ? (
            <>
              <p className="muted">Questions you got wrong and have not answered right since.</p>
              <ul className="pg-review">
                {review.slice(0, 8).map((q) => <li key={q.id}><MdInline text={q.prompt.split("\n")[0].slice(0, 140)} /> <span className="muted">({LESSON_BY_ID[q.lesson]?.title ?? q.lesson.replace(/^tool:/, "")})</span></li>)}
              </ul>
              {review.length > 8 ? <p className="muted">and {review.length - 8} more.</p> : null}
              <a className="btn btn-primary" href="#/practice?set=review">Practise the review list</a>
            </>
          ) : <p className="muted">Empty. Wrong answers land here until you get them right.</p>}
        </section>

        <section className="pg-block" aria-labelledby="pg-mastery">
          <h2 id="pg-mastery" className="block-title">Mastered lessons <span className="kg-count tnum">{mastered.length}</span></h2>
          <p className="muted">A lesson is mastered when it is complete and its quiz is at 80% or more.</p>
          {mastered.length ? <ul className="link-list">{mastered.map((l) => <li key={l.id}><a href={`#/lesson/${l.id}`}>{l.title}</a></li>)}</ul> : null}
          {labsDone.length ? (
            <>
              <h3 className="mini-label pg-sub">Labs done</h3>
              <ul className="link-list">{labsDone.map(([id, v]) => <li key={id}><a href={`#/labs/${id}`}>{LABS[id]?.title ?? humanize(id)}</a> <span className="muted">{fmtDate(v.ts)}</span></li>)}</ul>
            </>
          ) : null}
        </section>

        <Bookmarks state={state} />
        <NotesList state={state} />
      </div>

      <DataControls state={state} replace={store.replace} reset={store.reset} />
    </div>
  );
}

function Bookmarks({ state }: { state: ProgressState }) {
  const b = state.bookmarks;
  const total = b.lessons.length + b.tools.length + b.terms.length + b.concepts.length;
  return (
    <section className="pg-block" aria-labelledby="pg-bm">
      <h2 id="pg-bm" className="block-title">Bookmarks <span className="kg-count tnum">{total}</span></h2>
      {!total ? <p className="muted">Use the Bookmark button on a lesson, tool guide or concept page.</p> : (
        <ul className="link-list">
          {b.lessons.map((id) => <li key={"l" + id}><a href={`#/lesson/${id}`}>{LESSON_BY_ID[id]?.title ?? humanize(id)}</a> <span className="muted">Lesson{isDone(state, id) ? ", complete" : ""}</span></li>)}
          {b.tools.map((id) => <li key={"t" + id}><a href={`#/tools/${id}`}>{TOOL_BY_ID[id]?.name ?? humanize(id)}</a> <span className="muted">Tool</span></li>)}
          {b.concepts.map((id) => <li key={"c" + id}><a href={`#/concept/${id}`}>{conceptLabel(id)}</a> <span className="muted">Concept</span></li>)}
          {b.terms.map((id) => {
            const g = GLOSSARY.find((x) => termSlug(x.term) === id);
            return <li key={"g" + id}><a href={`#/reference?tab=glossary&q=${encodeURIComponent(g?.term ?? id)}`}>{g?.term ?? id}</a> <span className="muted">Term</span></li>;
          })}
        </ul>
      )}
    </section>
  );
}

function NotesList({ state }: { state: ProgressState }) {
  const notes = Object.entries(state.notes).sort((a, b) => (LESSON_BY_ID[a[0]]?.index ?? 999) - (LESSON_BY_ID[b[0]]?.index ?? 999));
  return (
    <section className="pg-block" aria-labelledby="pg-notes">
      <h2 id="pg-notes" className="block-title">Notes <span className="kg-count tnum">{notes.length}</span></h2>
      {!notes.length ? <p className="muted">Notes you write at the end of a lesson appear here.</p> : (
        <ul className="pg-notes">
          {notes.map(([id, text]) => (
            <li key={id}>
              <a href={`#/lesson/${id}?at=lesson-notes`}>{LESSON_BY_ID[id]?.title ?? humanize(id)}</a>
              <p className="pg-note-text">{text.length > 220 ? text.slice(0, 217) + "..." : text}</p>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function DataControls({ state, replace, reset }: { state: ProgressState; replace: (s: ProgressState) => void; reset: () => void }) {
  const file = useRef<HTMLInputElement>(null);
  const [msg, setMsg] = useState<{ kind: "ok" | "bad"; text: string } | null>(null);
  const [pending, setPending] = useState<ProgressState | null>(null);
  const [confirmReset, setConfirmReset] = useState(false);

  const doExport = () => {
    const blob = new Blob([exportState(state)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `mihx01-progress-${new Date().toISOString().slice(0, 10)}.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 2000);
    setMsg({ kind: "ok", text: "Progress exported as a JSON file." });
  };
  const onFile = async (f: File | undefined) => {
    if (!f) return;
    const text = await f.text();
    const r = validateImport(text);
    if (!r.ok || !r.state) { setMsg({ kind: "bad", text: r.error ?? "This file could not be read." }); setPending(null); }
    else { setPending(r.state); setMsg(null); }
    if (file.current) file.current.value = "";
  };
  return (
    <section className="pg-data" aria-labelledby="pg-data">
      <h2 id="pg-data" className="block-title">Your data</h2>
      <p className="muted">Progress, notes and settings live in this browser's local storage. Nothing is sent anywhere.</p>
      <div className="btn-group">
        <button type="button" className="btn" onClick={doExport}><Icon name="download" size={15} /> Export progress</button>
        <button type="button" className="btn" onClick={() => file.current?.click()}><Icon name="upload" size={15} /> Import progress</button>
        <input ref={file} type="file" accept="application/json,.json" className="sr-only" tabIndex={-1} aria-hidden="true" onChange={(e) => onFile(e.target.files?.[0])} />
        <button type="button" className="btn btn-danger" onClick={() => setConfirmReset(true)}><Icon name="trash" size={15} /> Reset progress</button>
      </div>
      {msg ? <p className={"note " + (msg.kind === "ok" ? "note-ok" : "note-bad")} role="status">{msg.text}</p> : null}
      {pending ? (
        <div className="note note-warn" role="alertdialog" aria-label="Replace your progress?">
          <p>This file has {Object.values(pending.lessons).filter((l) => l.done).length} complete lessons and {Object.keys(pending.quiz).length} answered questions. Importing replaces your current progress.</p>
          <div className="btn-group">
            <button type="button" className="btn btn-primary" onClick={() => { replace(pending); setPending(null); setMsg({ kind: "ok", text: "Progress imported." }); }}>Replace my progress</button>
            <button type="button" className="btn" onClick={() => setPending(null)}>Cancel</button>
          </div>
        </div>
      ) : null}
      {confirmReset ? (
        <div className="note note-bad" role="alertdialog" aria-label="Reset all progress?">
          <p>This erases completed lessons, quiz answers, labs, bookmarks and notes in this browser. Your level and theme stay. Export first if you want a copy.</p>
          <div className="btn-group">
            <button type="button" className="btn btn-danger" onClick={() => { reset(); setConfirmReset(false); setMsg({ kind: "ok", text: "Progress reset." }); }}>Erase my progress</button>
            <button type="button" className="btn" onClick={() => setConfirmReset(false)} autoFocus>Cancel</button>
          </div>
        </div>
      ) : null}
    </section>
  );
}
