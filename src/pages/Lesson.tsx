import { useEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { LESSON_BY_ID, TOOL_BY_ID, lessonDoc, nextLesson, prevLesson, questionsForLesson, type Lesson } from "../lib/content";
import { collectToc, type Level } from "../lib/markdown";
import { trackMeta, humanize } from "../lib/tracks";
import { conceptLabel } from "../lib/graph";
import {
  isDone, isMastered, lessonQuizScore, setLessonDone, setNote, toggleBookmark, useProgress, visitLesson,
} from "../lib/progress";
import { LABS } from "../labs";
import { AnchorBase, scrollToAnchor } from "../ui/Markdown";
import { InShortCard, Objectives, OnThisPage, SectionList, splitLesson, useToc } from "../ui/LessonBody";
import { LevelSwitch } from "../ui/LevelSwitch";
import { LessonQuiz } from "../ui/Quiz";
import { Crumbs, TrackIcon, useTitle } from "../ui/bits";
import { Icon } from "../ui/Icon";
import { NotFound } from "./NotFound";

function useLessonVisit(id: string) {
  const [, update] = useProgress();
  useEffect(() => { update((s) => visitLesson(s, id)); }, [id, update]);
}

/** Shows every level while printing, so a printed lesson is complete. */
function usePrintAll(): boolean {
  const [printing, setPrinting] = useState(false);
  useEffect(() => {
    const before = () => flushSync(() => setPrinting(true));
    const after = () => setPrinting(false);
    window.addEventListener("beforeprint", before);
    window.addEventListener("afterprint", after);
    return () => { window.removeEventListener("beforeprint", before); window.removeEventListener("afterprint", after); };
  }, []);
  return printing;
}

export function LessonPage({ id, at }: { id: string; at?: string | null }) {
  const lesson = LESSON_BY_ID[id];
  if (!lesson) return <NotFound what="lesson" id={id} />;
  return <LessonView key={lesson.id} lesson={lesson} at={at ?? null} />;
}

function LessonView({ lesson, at }: { lesson: Lesson; at: string | null }) {
  const [state, update] = useProgress();
  useTitle(lesson.title);
  useLessonVisit(lesson.id);
  const printing = usePrintAll();
  const [override, setOverride] = useState<Level | null>(null);
  const level: Level | "all" = printing ? "all" : override ?? state.settings.level;
  const doc = lessonDoc(lesson);
  const parts = splitLesson(doc);
  const toc = useToc(doc, level);
  const track = trackMeta(lesson.track);
  const questions = questionsForLesson(lesson.id);
  const done = isDone(state, lesson.id);
  const mastered = isMastered(state, lesson.id);
  const bookmarked = state.bookmarks.lessons.includes(lesson.id);
  const prev = prevLesson(lesson.id);
  const next = nextLesson(lesson.id);
  const score = lessonQuizScore(state, lesson.id);
  const base = `#/lesson/${lesson.id}`;

  // a stored level choice wins again once the learner changes it
  const lastSetting = useRef(state.settings.level);
  useEffect(() => {
    if (lastSetting.current !== state.settings.level) { lastSetting.current = state.settings.level; setOverride(null); }
  }, [state.settings.level]);

  // deep links (?at=heading): show the level that holds the heading, then scroll to it
  useEffect(() => {
    if (!at) return;
    if (!document.getElementById(at)) {
      const entry = collectToc(doc.blocks).find((t) => t.id === at);
      if (entry?.level && entry.level !== level) { setOverride(entry.level); return; }
    }
    const t = window.setTimeout(() => scrollToAnchor(at), 30);
    return () => window.clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [at, override]);

  const extra = [
    ...(parts.objectives && parts.objectiveItems.length ? [{ id: parts.objectives.heading!.id, text: "You should now be able to" }] : []),
    ...(questions.length ? [{ id: "quiz-title", text: "Check yourself" }] : []),
    { id: "lesson-notes", text: "Your notes" },
  ];
  const tocEntries = toc.filter((t) => t.id !== parts.objectives?.heading?.id);

  const ticked = (state.objectives[lesson.id] ?? []).filter((i) => i < parts.objectiveItems.length).length;

  const markButton = (
    <button
      type="button"
      className={"btn " + (done ? "" : "btn-primary")}
      onClick={() => update((s) => setLessonDone(s, lesson.id, !done))}
      aria-pressed={done}
    >
      <Icon name="check" size={16} />
      {done ? "Completed" : "Mark as complete"}
    </button>
  );
  const bookmarkButton = (
    <button
      type="button"
      className={"btn btn-ghost" + (bookmarked ? " is-on" : "")}
      onClick={() => update((s) => toggleBookmark(s, "lessons", lesson.id))}
      aria-pressed={bookmarked}
    >
      <Icon name="bookmark" size={16} />
      {bookmarked ? "Bookmarked" : "Bookmark"}
    </button>
  );

  return (
    <AnchorBase.Provider value={base}>
      <div className="lesson-layout" style={{ ["--tc" as string]: track.color }}>
        <article className="lesson" aria-labelledby="lesson-title">
          <header className="lesson-head">
            <Crumbs items={[{ label: "Learn", href: "#/learn" }, { label: track.title, href: `#/track/${track.id}` }, { label: lesson.title }]} />
            <div className="lesson-kicker">
              <TrackIcon track={track.id} size={16} />
              <span>{track.title}</span>
              <span className="lesson-kicker-sep" aria-hidden="true" />
              <span>Lesson {lesson.order} of {lessonsInTrack(lesson.track)}</span>
            </div>
            <h1 id="lesson-title" tabIndex={-1} className="lesson-title">{lesson.title}</h1>
            {lesson.summary ? <p className="lesson-summary">{lesson.summary}</p> : null}
            <div className="lesson-meta">
              <span className="meta-item"><Icon name="clock" size={15} /> {lesson.minutes} min</span>
              {questions.length ? <span className="meta-item"><Icon name="exam" size={15} /> {questions.length} {questions.length === 1 ? "question" : "questions"}</span> : null}
              {mastered ? <span className="badge badge-green">Mastered</span> : done ? <span className="badge badge-accent">Complete</span> : null}
            </div>
            <div className="lesson-controls no-print">
              <LevelSwitch />
              {override ? (
                <p className="note note-info lvl-override">
                  Showing the {override} level for the linked section.{" "}
                  <button type="button" className="linklike" onClick={() => setOverride(null)}>Back to your level</button>
                </p>
              ) : null}
            </div>
            {lesson.prereqs.length ? (
              <div className="lesson-prereqs">
                <span className="mini-label">Before this</span>
                <ul className="chips">
                  {lesson.prereqs.map((p) => {
                    const pl = LESSON_BY_ID[p];
                    const d = isDone(state, p);
                    return (
                      <li key={p}>
                        <a className={"chip chip-link" + (d ? " is-done" : "")} href={`#/lesson/${p}`}>
                          {d ? <Icon name="check" size={13} /> : <span className="chip-dot" aria-hidden="true" />}
                          {pl?.title ?? humanize(p)}
                          <span className="sr-only">{d ? " (complete)" : " (not complete yet)"}</span>
                        </a>
                      </li>
                    );
                  })}
                </ul>
              </div>
            ) : null}
            {lesson.concepts.length ? (
              <div className="lesson-concepts">
                <span className="mini-label">Concepts</span>
                <ul className="chips">
                  {lesson.concepts.map((c) => <li key={c}><a className="chip chip-concept" href={`#/concept/${c}`}>{conceptLabel(c)}</a></li>)}
                </ul>
              </div>
            ) : null}
          </header>

          {parts.inShort ? <InShortCard section={parts.inShort} level={level} /> : null}

          <div className={"lesson-body prose" + (level === "all" ? " show-levels" : "")} data-level={level}>
            <SectionList sections={parts.body} level={level} />
            {parts.objectives ? <Objectives lessonId={lesson.id} section={parts.objectives} items={parts.objectiveItems} /> : null}
          </div>

          <RelatedForLesson lesson={lesson} />

          {questions.length ? <LessonQuiz lessonId={lesson.id} questions={questions} /> : null}

          <section className="lesson-finish no-print" aria-label="Finish this lesson">
            <div className="lesson-finish-text">
              <p className="lesson-finish-title">{done ? "You finished this lesson." : "Done with this lesson?"}</p>
              <p className="muted">
                {questions.length ? <>Quiz: <span className="tnum">{score.correct} of {score.total}</span> right. </> : null}
                {parts.objectiveItems.length ? <>Skills ticked: <span className="tnum">{ticked} of {parts.objectiveItems.length}</span>.</> : null}
              </p>
            </div>
            <div className="btn-group">{markButton}{bookmarkButton}</div>
          </section>

          <Notes lessonId={lesson.id} />

          <nav className="pager no-print" aria-label="Previous and next lesson">
            {prev ? (
              <a className="pager-link pager-prev" href={`#/lesson/${prev.id}`} rel="prev">
                <span className="pager-dir"><Icon name="arrow-left" size={15} /> Previous</span>
                <span className="pager-title">{prev.title}</span>
              </a>
            ) : <span />}
            {next ? (
              <a className="pager-link pager-next" href={`#/lesson/${next.id}`} rel="next">
                <span className="pager-dir">Next <Icon name="arrow-right" size={15} /></span>
                <span className="pager-title">{next.title}</span>
              </a>
            ) : <span />}
          </nav>
        </article>

        <aside className="rail no-print" aria-label="Lesson tools">
          <div className="rail-inner">
            <OnThisPage entries={tocEntries} base={base} extra={extra} />
            <div className="rail-card">
              <div className="rail-progress">
                <span className="rail-progress-label">This lesson</span>
                <span className="tnum">{done ? "Complete" : "In progress"}</span>
              </div>
              {parts.objectiveItems.length ? <p className="rail-line"><span>Skills ticked</span><span className="tnum">{ticked}/{parts.objectiveItems.length}</span></p> : null}
              {questions.length ? <p className="rail-line"><span>Quiz right</span><span className="tnum">{score.correct}/{score.total}</span></p> : null}
              <div className="rail-actions">{markButton}{bookmarkButton}</div>
            </div>
          </div>
        </aside>
      </div>
    </AnchorBase.Provider>
  );
}

const trackCounts = new Map<string, number>();
function lessonsInTrack(track: string): number {
  let n = trackCounts.get(track);
  if (n === undefined) { n = Object.values(LESSON_BY_ID).filter((l) => l.track === track).length; trackCounts.set(track, n); }
  return n;
}

function RelatedForLesson({ lesson }: { lesson: Lesson }) {
  const [state] = useProgress();
  const tools = lesson.tools.map((t) => TOOL_BY_ID[t]).filter(Boolean);
  if (!tools.length && !lesson.labs.length) return null;
  return (
    <section className="related no-print" aria-labelledby="related-title">
      <h2 id="related-title" className="related-title">Practise it with</h2>
      <div className="related-grid">
        {lesson.labs.map((id) => {
          const lab = LABS[id];
          const done = state.labs[id]?.done;
          return (
            <a key={id} className="related-item" href={`#/labs/${id}`}>
              <span className="related-icon"><Icon name="lab" size={18} /></span>
              <span className="related-text">
                <span className="related-name">{lab?.title ?? humanize(id)}</span>
                <span className="related-sub">{lab ? `${capital(lab.level)} lab, ${lab.minutes} min` : "Lab"}{done ? ", done" : ""}</span>
              </span>
              {done ? <Icon name="check" size={16} className="related-done" /> : null}
            </a>
          );
        })}
        {tools.map((t) => (
          <a key={t.id} className="related-item" href={`#/tools/${t.id}`}>
            <span className="related-icon"><Icon name="tool" size={18} /></span>
            <span className="related-text">
              <span className="related-name">{t.name}</span>
              <span className="related-sub">{t.summary}</span>
            </span>
          </a>
        ))}
      </div>
    </section>
  );
}

const capital = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

function Notes({ lessonId }: { lessonId: string }) {
  const [state, update] = useProgress();
  const saved = state.notes[lessonId] ?? "";
  const [text, setText] = useState(saved);
  const [status, setStatus] = useState<"idle" | "typing" | "saved">("idle");
  const timer = useRef<number | undefined>(undefined);
  useEffect(() => () => window.clearTimeout(timer.current), []);
  const onChange = (v: string) => {
    setText(v);
    setStatus("typing");
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => { update((s) => setNote(s, lessonId, v)); setStatus("saved"); }, 500);
  };
  return (
    <section className="notes" aria-labelledby="lesson-notes">
      <div className="notes-head">
        <h2 id="lesson-notes" className="notes-title"><Icon name="note" size={17} /> Your notes</h2>
        <span className="muted notes-status" role="status" aria-live="polite">
          {status === "typing" ? "Saving..." : status === "saved" ? "Saved in this browser" : saved ? "Saved in this browser" : ""}
        </span>
      </div>
      <label className="sr-only" htmlFor={`notes-${lessonId}`}>Notes for this lesson</label>
      <textarea
        id={`notes-${lessonId}`}
        className="textarea notes-area"
        value={text}
        onChange={(e) => onChange(e.target.value)}
        onBlur={() => { if (status === "typing") { window.clearTimeout(timer.current); update((s) => setNote(s, lessonId, text)); setStatus("saved"); } }}
        placeholder="Write what you want to remember: offsets, commands, a question to check later."
        rows={4}
      />
    </section>
  );
}
