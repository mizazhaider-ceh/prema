import { LESSON_BY_ID, lessonsOfTrack } from "../lib/content";
import { GROUPS, trackMeta } from "../lib/tracks";
import { isDone, isMastered, overallCompletion, trackCompletion, useProgress } from "../lib/progress";
import { ByteMap } from "../ui/ByteMap";
import { Bar, PageHead, useTitle } from "../ui/bits";
import { TRACK_ART } from "../lib/trackArt";
import { Icon } from "../ui/Icon";

export function Learn() {
  useTitle("Learning path");
  const [state] = useProgress();
  const all = overallCompletion(state);
  return (
    <div className="page">
      <PageHead
        title="The learning path"
        lead={<>Nine tracks in the order a new analyst should take them. {all.done} of {all.total} lessons complete. Each lesson lists what to read first.</>}
      />
      <ByteMap />
      <div className="path">
        {GROUPS.map((g) => (
          <section key={g.id} className="path-group" aria-labelledby={`pg-${g.id}`}>
            <header className="path-group-head">
              <h2 id={`pg-${g.id}`}>{g.title}</h2>
              <p className="muted">{g.blurb}</p>
            </header>
            {g.tracks.map((tid) => {
              const t = trackMeta(tid);
              const ls = lessonsOfTrack(tid);
              const c = trackCompletion(state, tid);
              return (
                <div key={tid} className="path-track" style={{ ["--tc" as string]: t.color, ["--glow" as string]: TRACK_ART[tid]?.glow ?? t.color }}>
                  <div className="path-track-head">
                    {TRACK_ART[tid] ? (
                      <a href={`#/track/${tid}`} className="path-thumb" tabIndex={-1} aria-hidden="true">
                        <img src={TRACK_ART[tid].src} alt="" width={128} height={72} loading="lazy" decoding="async" />
                      </a>
                    ) : null}
                    <h3><a href={`#/track/${tid}`}>{t.title}</a></h3>
                    <span className="muted tnum">{c.done}/{c.total}</span>
                    <div className="path-track-bar"><Bar percent={c.percent} color={t.color} label={`${t.title}: ${c.percent}% complete`} /></div>
                  </div>
                  <ol className="path-steps">
                    {ls.map((l) => {
                      const done = isDone(state, l.id);
                      const mastered = isMastered(state, l.id);
                      const missing = l.prereqs.filter((p) => LESSON_BY_ID[p] && !isDone(state, p));
                      return (
                        <li key={l.id} className={"path-step" + (done ? " is-done" : "") + (mastered ? " is-mastered" : "")}>
                          <span className="path-node" aria-hidden="true">{done ? <Icon name="check" size={12} /> : null}</span>
                          <a href={`#/lesson/${l.id}`} className="path-link">
                            <span className="path-title">{l.title}</span>
                            <span className="path-sub">
                              {l.minutes} min
                              {mastered ? ", mastered" : done ? ", complete" : missing.length ? `, read first: ${missing.map((p) => LESSON_BY_ID[p].title).join(", ")}` : ""}
                            </span>
                          </a>
                        </li>
                      );
                    })}
                  </ol>
                </div>
              );
            })}
          </section>
        ))}
      </div>
    </div>
  );
}
