/** The curriculum drawn as a hex dump: one row per track, one byte per lesson. Filled bytes are done. */
import { LESSONS, type Lesson } from "../lib/content";
import { TRACKS } from "../lib/tracks";
import { isDone, isMastered, useProgress } from "../lib/progress";

const hex2 = (n: number) => n.toString(16).toUpperCase().padStart(2, "0");
const hex8 = (n: number) => n.toString(16).toUpperCase().padStart(8, "0");

export function ByteMap({ highlight, caption = true }: { highlight?: string; caption?: boolean }) {
  const [state] = useProgress();
  const next = LESSONS.find((l) => !isDone(state, l.id));
  const rows = TRACKS.map((t) => ({ t, lessons: LESSONS.filter((l) => l.track === t.id) })).filter((r) => r.lessons.length);
  const cellState = (l: Lesson) => (isMastered(state, l.id) ? "mastered" : isDone(state, l.id) ? "done" : next?.id === l.id ? "next" : "todo");
  const stateText = { mastered: "mastered", done: "complete", next: "up next", todo: "not started" } as const;
  return (
    <figure className="bytemap">
      <div className="bytemap-grid" role="list" aria-label="Every lesson, one cell each">
        {rows.map(({ t, lessons }) => (
          <div className="bytemap-row" role="listitem" key={t.id} style={{ ["--tc" as string]: t.color }}>
            <span className="bytemap-off" aria-hidden="true">{hex8(lessons[0].index)}</span>
            <span className="bytemap-cells">
              {lessons.map((l) => {
                const st = cellState(l);
                return (
                  <a
                    key={l.id}
                    href={`#/lesson/${l.id}`}
                    className={`bytemap-cell is-${st}` + (highlight === l.id ? " is-here" : "")}
                    aria-label={`${l.title}, ${t.title}, ${stateText[st]}`}
                    title={`${l.title} (${stateText[st]})`}
                  >
                    {hex2(l.index)}
                  </a>
                );
              })}
            </span>
            <a className="bytemap-name" href={`#/track/${t.id}`}>{t.short}</a>
          </div>
        ))}
      </div>
      {caption ? (
        <figcaption className="bytemap-legend">
          <span><i className="lg lg-todo" aria-hidden="true" /> Not started</span>
          <span><i className="lg lg-next" aria-hidden="true" /> Up next</span>
          <span><i className="lg lg-done" aria-hidden="true" /> Complete</span>
          <span><i className="lg lg-mastered" aria-hidden="true" /> Mastered (quiz 80% or more)</span>
        </figcaption>
      ) : null}
    </figure>
  );
}
