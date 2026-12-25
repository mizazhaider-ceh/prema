import { TOOLS, lessonsOfTrack, questionsForLesson } from "../lib/content";
import { TRACK_BY_ID, humanize } from "../lib/tracks";
import { isDone, isMastered, lessonQuizScore, trackCompletion, useProgress } from "../lib/progress";
import { LABS } from "../labs";
import { WIDGETS } from "../widgets";
import { Bar, Crumbs, useTitle } from "../ui/bits";
import { TRACK_ART, artAlt } from "../lib/trackArt";
import { Icon } from "../ui/Icon";
import { NotFound } from "./NotFound";

export function TrackPage({ id }: { id: string }) {
  const t = TRACK_BY_ID[id];
  const [state] = useProgress();
  useTitle(t ? t.title : "Track not found");
  if (!t) return <NotFound what="track" id={id} />;
  const ls = lessonsOfTrack(id);
  const c = trackCompletion(state, id);
  const next = ls.find((l) => !isDone(state, l.id));
  const toolIds = new Set(ls.flatMap((l) => l.tools));
  const tools = TOOLS.filter((x) => toolIds.has(x.id));
  const labIds = [...new Set([...ls.flatMap((l) => l.labs), ...Object.values(LABS).filter((l) => l.track === id).map((l) => l.id)])];
  const widgets = Object.values(WIDGETS).filter((w) => w.track === id);
  const minutes = ls.reduce((s, l) => s + l.minutes, 0);
  const qCount = ls.reduce((s, l) => s + questionsForLesson(l.id).length, 0);

  return (
    <div className="page track-page" style={{ ["--tc" as string]: t.color, ["--glow" as string]: TRACK_ART[id]?.glow ?? t.color }}>
      <Crumbs items={[{ label: "Learn", href: "#/learn" }, { label: t.title }]} />
      <header className="th">
        {TRACK_ART[id] ? (
          <figure className="th-art">
            <img src={TRACK_ART[id].src} alt={artAlt(id, t.title)} width={1280} height={720} decoding="async" draggable={false} />
          </figure>
        ) : null}
        <div className="th-row">
          <div className="th-text">
            <p className="th-kicker">Track {TRACK_ART[id]?.num ?? String(t.order).padStart(2, "0")} of 09</p>
            <h1 tabIndex={-1} className="page-title">{t.title}</h1>
            <p className="page-lead">{t.description}</p>
            <p className="muted th-facts">{ls.length} lessons, about {Math.round(minutes / 6) / 10} hours, {qCount} questions.</p>
          </div>
          <div className="th-progress">
            <div className="th-pct"><span className="tnum">{c.percent}</span><span className="th-pct-unit">%</span></div>
            <Bar percent={c.percent} color="var(--glow)" label={`${t.title}: ${c.percent}% complete`} />
            <span className="muted tnum">{c.done} of {c.total} lessons complete</span>
            <div className="btn-group">
              {next ? <a className="btn btn-primary" href={`#/lesson/${next.id}`}><Icon name="play" size={15} /> {c.done ? "Continue" : "Start"}</a> : null}
              {qCount ? <a className="btn" href={`#/practice?track=${id}`}>Practice this track</a> : null}
            </div>
          </div>
        </div>
      </header>

      <ol className="track-lessons">
        {ls.map((l) => {
          const done = isDone(state, l.id);
          const m = isMastered(state, l.id);
          const sc = lessonQuizScore(state, l.id);
          return (
            <li key={l.id}>
              <a href={`#/lesson/${l.id}`} className={"track-lesson" + (done ? " is-done" : "")}>
                <span className="track-lesson-num tnum" aria-hidden="true">{done ? <Icon name="check" size={14} /> : String(l.order).padStart(2, "0")}</span>
                <span className="track-lesson-text">
                  <span className="track-lesson-title">{l.title}</span>
                  <span className="track-lesson-sum">{l.summary}</span>
                </span>
                <span className="track-lesson-meta">
                  <span className="tnum">{l.minutes} min</span>
                  {m ? <span className="badge badge-green">Mastered</span> : done ? <span className="badge badge-accent">Complete</span> : sc.answered ? <span className="badge tnum">Quiz {sc.percent}%</span> : null}
                </span>
              </a>
            </li>
          );
        })}
      </ol>

      {tools.length || labIds.length || widgets.length ? (
        <div className="track-extras">
          {labIds.length ? (
            <section aria-labelledby="tl-labs">
              <h2 id="tl-labs" className="block-title">Labs</h2>
              <ul className="link-list">
                {labIds.map((lid) => (
                  <li key={lid}><a href={`#/labs/${lid}`}>{LABS[lid]?.title ?? humanize(lid)}</a>{state.labs[lid]?.done ? <span className="badge badge-green">Done</span> : null}</li>
                ))}
              </ul>
            </section>
          ) : null}
          {tools.length ? (
            <section aria-labelledby="tl-tools">
              <h2 id="tl-tools" className="block-title">Tools used</h2>
              <ul className="link-list">
                {tools.map((x) => <li key={x.id}><a href={`#/tools/${x.id}`}>{x.name}</a></li>)}
              </ul>
            </section>
          ) : null}
          {widgets.length ? (
            <section aria-labelledby="tl-wb">
              <h2 id="tl-wb" className="block-title">Workbench</h2>
              <ul className="link-list">
                {widgets.map((w) => <li key={w.id}><a href={`#/workbench/${w.id}`}>{w.title}</a></li>)}
              </ul>
            </section>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
