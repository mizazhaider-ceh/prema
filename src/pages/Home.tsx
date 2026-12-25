import { COUNTS, LESSON_BY_ID, LESSONS } from "../lib/content";
import { trackMeta } from "../lib/tracks";
import { ART_ORDER } from "../lib/trackArt";
import { TrackBannerCard } from "../ui/TrackShowcase";
import { HeroTrio } from "../ui/HeroTrio";
import { isDone, overallCompletion, recommendations, useProgress } from "../lib/progress";
import { WIDGETS } from "../widgets";
import { LABS } from "../labs";
import { ByteMap } from "../ui/ByteMap";
import { TrackIcon, useTitle } from "../ui/bits";
import { Icon } from "../ui/Icon";

const WORKBENCH_PICKS = ["pe-explorer", "address-converter", "cpu-sim", "debugger", "procmon", "hex-viewer", "triage", "jcc-table"];

export function Home() {
  useTitle("");
  const [state] = useProgress();
  const all = overallCompletion(state);
  const last = state.lastLesson ? LESSON_BY_ID[state.lastLesson] : undefined;
  const recs = recommendations(state, 4);
  const first = LESSONS[0];
  const started = all.done > 0 || !!last;
  const picks = WORKBENCH_PICKS.map((id) => WIDGETS[id]).filter(Boolean);
  const widgetList = picks.length ? picks : Object.values(WIDGETS).slice(0, 8);
  const hours = Math.round(COUNTS.minutes / 60);

  return (
    <div className="page home">
      <section className="hx" aria-labelledby="hero-title">
        <div className="hx-copy">
          <h1 id="hero-title" tabIndex={-1} className="hx-title">
            <span className="hx-name">PREMA</span>
            <span className="sr-only">: </span>
            <span className="hx-expand">Practical Reverse Engineering and Malware Analysis</span>
          </h1>
          <p className="hx-tag">Take Windows programs apart and learn what they do.</p>
          <div className="hx-actions">
            {last && !isDone(state, last.id) ? (
              <a className="btn btn-primary btn-lg" href={`#/lesson/${last.id}`}><Icon name="play" size={16} /> Continue: {last.title}</a>
            ) : recs[0] && started ? (
              <a className="btn btn-primary btn-lg" href={`#/lesson/${recs[0].lesson.id}`}><Icon name="play" size={16} /> Next: {recs[0].lesson.title}</a>
            ) : first ? (
              <a className="btn btn-primary btn-lg" href={`#/lesson/${first.id}`}><Icon name="play" size={16} /> Start learning</a>
            ) : null}
            <a className="btn btn-lg hx-second" href="#/learn">Learning path</a>
          </div>
        </div>
        <HeroTrio />
      </section>

      <section className="home-map" aria-labelledby="map-title">
        <div className="section-head">
          <h2 id="map-title">Your curriculum as a hex dump</h2>
          <p className="muted">One byte per lesson, one row per track. Filled bytes are lessons you completed. {all.done} of {all.total} done.</p>
        </div>
        <ByteMap highlight={last?.id} />
      </section>

      <div className="home-split">
        <section aria-labelledby="continue-title" className="home-block">
          <h2 id="continue-title" className="block-title">Continue</h2>
          {last ? (
            <a className="card continue-card" href={`#/lesson/${last.id}`} style={{ ["--tc" as string]: trackMeta(last.track).color }}>
              <span className="continue-track"><TrackIcon track={last.track} size={15} /> {trackMeta(last.track).title}</span>
              <span className="continue-title">{last.title}</span>
              <span className="muted continue-sub">{isDone(state, last.id) ? "Complete. Open it to review." : `${last.minutes} min lesson, not finished yet.`}</span>
            </a>
          ) : (
            <div className="card continue-card is-empty">
              <span className="continue-title">Nothing started yet</span>
              <span className="muted continue-sub">Open any lesson and it appears here, so you can pick up where you stopped.</span>
            </div>
          )}
        </section>
        <section aria-labelledby="rec-title" className="home-block">
          <h2 id="rec-title" className="block-title">Recommended next</h2>
          <ol className="rec-list">
            {recs.map((r) => (
              <li key={r.lesson.id}>
                <a href={`#/lesson/${r.lesson.id}`} className="rec-item">
                  <TrackIcon track={r.lesson.track} size={16} />
                  <span className="rec-text">
                    <span className="rec-title">{r.lesson.title}</span>
                    <span className="rec-why">{r.reason === "weak" ? `Strengthens a weak topic: ${r.topic}` : "Its prerequisites are done"}</span>
                  </span>
                  <span className="rec-min tnum">{r.lesson.minutes} min</span>
                </a>
              </li>
            ))}
            {!recs.length ? <li className="muted">Every lesson is complete. Try an exam in Practice.</li> : null}
          </ol>
        </section>
      </div>

      <section aria-labelledby="tracks-title" className="home-tracks">
        <div className="section-head">
          <h2 id="tracks-title">Nine tracks, in order</h2>
          <p className="muted">Follow them from 01 to 09, or jump to the area you need. {COUNTS.lessons} lessons, {Object.keys(LABS).length} labs and {COUNTS.questions} quiz questions, about {hours} hours in all.</p>
        </div>
        <div className="tbc-grid">
          {ART_ORDER.map((tid) => <TrackBannerCard key={tid} trackId={tid} state={state} />)}
        </div>
      </section>

      <section aria-labelledby="wb-title" className="home-workbench">
        <div className="section-head">
          <h2 id="wb-title">Workbench</h2>
          <p className="muted">The interactive tools from the lessons, each on its own page. {Object.keys(WIDGETS).length ? `${Object.keys(WIDGETS).length} tools, ${Object.keys(LABS).length} ${Object.keys(LABS).length === 1 ? "lab" : "labs"}.` : ""}</p>
        </div>
        {widgetList.length ? (
          <ul className="wb-strip">
            {widgetList.map((w) => (
              <li key={w.id}>
                <a href={`#/workbench/${w.id}`} className="wb-link">
                  <span className="wb-link-title">{w.title}</span>
                  <span className="wb-link-desc">{w.description}</span>
                </a>
              </li>
            ))}
          </ul>
        ) : (
          <p className="muted">The workbench tools are still being built.</p>
        )}
        <div className="btn-group">
          <a href="#/workbench" className="btn">Open the workbench</a>
          <a href="#/labs" className="btn btn-ghost">Labs</a>
          <a href="#/practice" className="btn btn-ghost">Practice and exams</a>
        </div>
      </section>
    </div>
  );
}
