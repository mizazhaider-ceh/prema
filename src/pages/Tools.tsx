import { TOOLS, TOOL_BY_ID, lessonsForTool, questionsForTool, toolDoc, type ToolGuide } from "../lib/content";
import { humanize, trackMeta } from "../lib/tracks";
import { toggleBookmark, useProgress } from "../lib/progress";
import { LABS } from "../labs";
import { AnchorBase } from "../ui/Markdown";
import { OnThisPage, SectionList, useToc } from "../ui/LessonBody";
import { sectionize } from "../lib/markdown";
import { QuestionCard } from "../ui/Quiz";
import { Crumbs, ExtLink, PageHead, useTitle } from "../ui/bits";
import { Icon } from "../ui/Icon";
import { NotFound } from "./NotFound";

export const TOOL_CATEGORIES: { id: string; title: string; blurb: string }[] = [
  { id: "static", title: "Static analysis", blurb: "Look at the file without running it." },
  { id: "disassembler", title: "Disassemblers and decompilers", blurb: "Turn machine code into readable code." },
  { id: "debugger", title: "Debuggers", blurb: "Run the program one step at a time." },
  { id: "dynamic", title: "Dynamic analysis", blurb: "Watch what a running sample changes." },
  { id: "network", title: "Network", blurb: "See and fake network traffic in the lab." },
  { id: "utility", title: "Utilities", blurb: "Small helpers used everywhere." },
];

export function ToolsIndex() {
  useTitle("Tools");
  const known = new Set(TOOL_CATEGORIES.map((c) => c.id));
  const cats = [...TOOL_CATEGORIES, ...[...new Set(TOOLS.map((t) => t.category))].filter((c) => !known.has(c)).map((c) => ({ id: c, title: humanize(c), blurb: "" }))];
  return (
    <div className="page">
      <PageHead title="Tool guides" lead={`${TOOLS.length} tools that analysts use every day: what each is for, how to set it up in the lab, and the workflow for a first look.`} />
      {cats.map((c) => {
        const ts = TOOLS.filter((t) => t.category === c.id);
        if (!ts.length) return null;
        return (
          <section key={c.id} className="tool-cat" aria-labelledby={`tc-${c.id}`}>
            <div className="section-head">
              <h2 id={`tc-${c.id}`}>{c.title}</h2>
              {c.blurb ? <p className="muted">{c.blurb}</p> : null}
            </div>
            <div className="grid-3">
              {ts.map((t) => (
                <a key={t.id} href={`#/tools/${t.id}`} className="card tool-card">
                  <span className="tool-card-name">{t.name}</span>
                  <span className="tool-card-sum">{t.summary}</span>
                  <span className="tool-card-meta muted">{t.platform}</span>
                </a>
              ))}
            </div>
          </section>
        );
      })}
    </div>
  );
}

export function ToolPage({ id }: { id: string }) {
  const t = TOOL_BY_ID[id];
  if (!t) return <NotFound what="tool guide" id={id} />;
  return <ToolView key={t.id} t={t} />;
}

function ToolView({ t }: { t: ToolGuide }) {
  const [state, update] = useProgress();
  useTitle(t.name);
  const doc = toolDoc(t);
  const sections = sectionize(doc.blocks);
  const toc = useToc(doc, "all");
  const lessons = lessonsForTool(t.id);
  const labIds = [...new Set([...t.labs])];
  const qs = questionsForTool(t.id);
  const marked = state.bookmarks.tools.includes(t.id);
  const base = `#/tools/${t.id}`;
  return (
    <AnchorBase.Provider value={base}>
      <div className="lesson-layout tool-layout">
        <article className="lesson">
          <header className="lesson-head">
            <Crumbs items={[{ label: "Tools", href: "#/tools" }, { label: t.name }]} />
            <h1 tabIndex={-1} className="lesson-title">{t.name}</h1>
            {t.summary ? <p className="lesson-summary">{t.summary}</p> : null}
            <dl className="facts">
              {t.platform ? <div><dt>Platform</dt><dd>{t.platform}</dd></div> : null}
              {t.license ? <div><dt>License</dt><dd>{t.license}</dd></div> : null}
              <div><dt>Kind</dt><dd>{TOOL_CATEGORIES.find((c) => c.id === t.category)?.title ?? humanize(t.category)}</dd></div>
            </dl>
            <div className="btn-group no-print">
              {t.website ? <a className="btn" href={t.website} target="_blank" rel="noopener noreferrer"><Icon name="external" size={15} /> Official site<span className="sr-only"> (opens a new tab)</span></a> : null}
              {t.docs ? <a className="btn" href={t.docs} target="_blank" rel="noopener noreferrer"><Icon name="book" size={15} /> Official docs<span className="sr-only"> (opens a new tab)</span></a> : null}
              <button type="button" className="btn btn-ghost" aria-pressed={marked} onClick={() => update((s) => toggleBookmark(s, "tools", t.id))}>
                <Icon name="bookmark" size={15} /> {marked ? "Bookmarked" : "Bookmark"}
              </button>
            </div>
          </header>
          <div className="lesson-body prose show-levels" data-level="all">
            <SectionList sections={sections} level="all" />
          </div>
          {lessons.length || labIds.length ? (
            <section className="related" aria-labelledby="tool-rel">
              <h2 id="tool-rel" className="related-title">Where you use it</h2>
              <div className="related-grid">
                {lessons.map((l) => (
                  <a key={l.id} className="related-item" href={`#/lesson/${l.id}`} style={{ ["--tc" as string]: trackMeta(l.track).color }}>
                    <span className="related-icon"><Icon name="book" size={18} /></span>
                    <span className="related-text"><span className="related-name">{l.title}</span><span className="related-sub">{trackMeta(l.track).title}</span></span>
                  </a>
                ))}
                {labIds.map((lid) => (
                  <a key={lid} className="related-item" href={`#/labs/${lid}`}>
                    <span className="related-icon"><Icon name="lab" size={18} /></span>
                    <span className="related-text"><span className="related-name">{LABS[lid]?.title ?? humanize(lid)}</span><span className="related-sub">Lab</span></span>
                  </a>
                ))}
              </div>
            </section>
          ) : null}
          {qs.length ? (
            <section className="lesson-quiz" aria-labelledby="quiz-title">
              <div className="lesson-quiz-head">
                <h2 id="quiz-title">Check yourself</h2>
                <p className="muted">{qs.length} questions about {t.name}.</p>
              </div>
              <div className="q-list">{qs.map((q, i) => <QuestionCard key={q.id} q={q} index={i} />)}</div>
            </section>
          ) : null}
        </article>
        <aside className="rail no-print" aria-label="Guide sections">
          <div className="rail-inner"><OnThisPage entries={toc} base={base} /></div>
        </aside>
      </div>
    </AnchorBase.Provider>
  );
}
