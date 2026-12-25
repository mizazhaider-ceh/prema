import { useCallback } from "react";
import { LESSON_BY_ID, PLANNED_LABS, lessonsForLab } from "../lib/content";
import { humanize, trackMeta } from "../lib/tracks";
import { conceptLabel } from "../lib/graph";
import { setLabDone, useProgress } from "../lib/progress";
import { LABS, type LabEntry } from "../labs";
import { ErrorBoundary, FallbackCard } from "../ui/ErrorBoundary";
import { Crumbs, PageHead, TrackIcon, fmtDate, useTitle } from "../ui/bits";
import { Icon } from "../ui/Icon";

const LEVELS: LabEntry["level"][] = ["beginner", "intermediate", "advanced"];
const LEVEL_TITLE = { beginner: "Beginner labs", intermediate: "Intermediate labs", advanced: "Advanced labs" };

export function LabsIndex() {
  useTitle("Labs");
  const [state] = useProgress();
  const labs = Object.values(LABS);
  const planned = PLANNED_LABS.filter((id) => !LABS[id]);
  const done = labs.filter((l) => state.labs[l.id]?.done).length;
  return (
    <div className="page">
      <PageHead title="Labs" lead={labs.length ? `Guided tasks with a check at the end. ${done} of ${labs.length} done. Each lab names the lessons to read first.` : "Guided tasks with a check at the end. They are still being built."} />
      {LEVELS.map((lv) => {
        const ls = labs.filter((l) => l.level === lv);
        if (!ls.length) return null;
        return (
          <section key={lv} aria-labelledby={`lv-${lv}`} className="lab-level">
            <h2 id={`lv-${lv}`} className="block-title">{LEVEL_TITLE[lv]}</h2>
            <div className="grid-2">
              {ls.map((l) => {
                const st = state.labs[l.id];
                return (
                  <a key={l.id} href={`#/labs/${l.id}`} className={"card lab-card" + (st?.done ? " is-done" : "")} style={{ ["--tc" as string]: trackMeta(l.track).color }}>
                    <span className="lab-card-top"><TrackIcon track={l.track} size={16} /> {trackMeta(l.track).title}<span className="lab-card-min tnum">{l.minutes} min</span></span>
                    <span className="lab-card-title">{l.title}</span>
                    <span className="lab-card-sum">{l.summary}</span>
                    {st?.done ? <span className="badge badge-green"><Icon name="check" size={13} /> Done{typeof st.score === "number" ? `, score ${st.score}` : ""}</span> : null}
                  </a>
                );
              })}
            </div>
          </section>
        );
      })}
      {planned.length ? (
        <section aria-labelledby="lab-planned" className="lab-level">
          <h2 id="lab-planned" className="block-title">Being built</h2>
          <ul className="link-list">
            {planned.map((id) => (
              <li key={id}><a href={`#/labs/${id}`}>{humanize(id)}</a> <span className="muted">{lessonsForLab(id).map((l) => l.title).join(", ")}</span></li>
            ))}
          </ul>
        </section>
      ) : null}
    </div>
  );
}

export function LabPage({ id }: { id: string }) {
  const lab = LABS[id];
  const [state, update] = useProgress();
  useTitle(lab ? lab.title : humanize(id));
  const st = state.labs[id];
  const onComplete = useCallback((score?: number) => update((s) => setLabDone(s, id, score)), [id, update]);
  const lessons = [...new Set([...(lab?.lessons ?? []), ...lessonsForLab(id).map((l) => l.id)])].map((l) => LESSON_BY_ID[l]).filter(Boolean);
  if (!lab && !PLANNED_LABS.includes(id) && !lessons.length) {
    return (
      <div className="page page-narrow">
        <PageHead title="This lab does not exist" lead={<>There is no lab called <code>{id}</code>.</>} />
        <a className="btn" href="#/labs">See all labs</a>
      </div>
    );
  }
  const C = lab?.component;
  return (
    <div className="page page-wide">
      <Crumbs items={[{ label: "Labs", href: "#/labs" }, { label: lab?.title ?? humanize(id) }]} />
      <PageHead
        title={lab?.title ?? humanize(id)}
        lead={lab?.summary}
        eyebrow={lab ? <span className="lab-eyebrow"><TrackIcon track={lab.track} size={15} /> {trackMeta(lab.track).title}, {lab.level} lab, {lab.minutes} min</span> : undefined}
      >
        {st?.done ? <p className="note note-ok lab-status"><Icon name="check" size={15} /> You completed this lab{st.ts ? ` on ${fmtDate(st.ts)}` : ""}{typeof st.score === "number" ? ` with a score of ${st.score}` : ""}.</p> : null}
      </PageHead>
      {lessons.length ? (
        <div className="lab-before">
          <span className="mini-label">Read first</span>
          <ul className="chips">
            {lessons.map((l) => <li key={l.id}><a className="chip chip-link" href={`#/lesson/${l.id}`}>{l.title}</a></li>)}
          </ul>
        </div>
      ) : null}
      {C ? (
        <div className="lab-body">
          <ErrorBoundary label={`The lab "${lab!.title}"`}>
            <C onComplete={onComplete} completed={!!st?.done} />
          </ErrorBoundary>
        </div>
      ) : (
        <FallbackCard kind="Lab" id={id} note="This lab is still being built. The lessons above cover what it will test." />
      )}
      {lab?.concepts.length ? (
        <div className="lab-concepts">
          <span className="mini-label">Concepts</span>
          <ul className="chips">{lab.concepts.map((c) => <li key={c}><a className="chip chip-concept" href={`#/concept/${c}`}>{conceptLabel(c)}</a></li>)}</ul>
        </div>
      ) : null}
    </div>
  );
}
