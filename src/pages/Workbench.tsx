import { LESSON_BY_ID, TOOL_BY_ID } from "../lib/content";
import { TRACKS, trackMeta } from "../lib/tracks";
import { lessonsUsingWidget, toolsUsingWidget } from "../lib/usage";
import { WIDGETS } from "../widgets";
import { WidgetBlock } from "../ui/Markdown";
import { FallbackCard } from "../ui/ErrorBoundary";
import { Crumbs, PageHead, TrackIcon, useTitle } from "../ui/bits";
import { humanize } from "../lib/tracks";

const usedIn = (n: number) => (n === 0 ? "Not used in a lesson yet" : n === 1 ? "Used in 1 lesson" : `Used in ${n} lessons`);

export function WorkbenchIndex() {
  useTitle("Workbench");
  const list = Object.values(WIDGETS);
  const order = new Map(TRACKS.map((t, i) => [t.id, i]));
  const tracks = [...new Set(list.map((w) => w.track))].sort((a, b) => (order.get(a) ?? 99) - (order.get(b) ?? 99));
  return (
    <div className="page">
      <PageHead title="Workbench" lead="Every interactive tool from the lessons, on its own page. Static tools read real bytes in your browser. Dynamic views use synthetic, clearly labelled data." />
      {!list.length ? <p className="note">The workbench tools are still being built. They will appear here.</p> : null}
      {tracks.map((tid) => (
        <section key={tid} className="wb-section" aria-labelledby={`wb-${tid}`}>
          <h2 id={`wb-${tid}`} className="wb-section-title"><TrackIcon track={tid} size={18} /> {trackMeta(tid).title}</h2>
          <div className="grid-3">
            {list.filter((w) => w.track === tid).map((w) => (
              <a key={w.id} href={`#/workbench/${w.id}`} className="card wb-card" style={{ ["--tc" as string]: trackMeta(tid).color }}>
                <span className="wb-card-title">{w.title}</span>
                <span className="wb-card-desc">{w.description}</span>
                <span className="wb-card-meta muted">{usedIn(lessonsUsingWidget(w.id).length)}</span>
              </a>
            ))}
          </div>
        </section>
      ))}
    </div>
  );
}

export function WorkbenchTool({ id }: { id: string }) {
  const w = WIDGETS[id];
  useTitle(w ? w.title : humanize(id));
  const lessons = lessonsUsingWidget(id).map((l) => LESSON_BY_ID[l]).filter(Boolean);
  const tools = toolsUsingWidget(id).map((t) => TOOL_BY_ID[t]).filter(Boolean);
  return (
    <div className="page page-wide">
      <Crumbs items={[{ label: "Workbench", href: "#/workbench" }, { label: w?.title ?? humanize(id) }]} />
      <PageHead title={w?.title ?? humanize(id)} lead={w?.description} />
      <h2 className="sr-only">The tool</h2>
      {w ? <WidgetBlock id={id} standalone /> : <FallbackCard kind="Interactive tool" id={id} note="This tool is not in this build yet." />}
      {lessons.length || tools.length ? (
        <section className="wb-used" aria-labelledby="wb-used">
          <h2 id="wb-used" className="block-title">Learn with it</h2>
          <ul className="link-list">
            {lessons.map((l) => <li key={l.id}><a href={`#/lesson/${l.id}`}>{l.title}</a> <span className="muted">{trackMeta(l.track).title}</span></li>)}
            {tools.map((t) => <li key={t.id}><a href={`#/tools/${t.id}`}>{t.name}</a> <span className="muted">Tool guide</span></li>)}
          </ul>
        </section>
      ) : null}
    </div>
  );
}
