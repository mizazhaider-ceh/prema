/** Lesson body: "In short" card, level-filtered sections, objectives checklist and the "On this page" rail. */
import { useEffect, useMemo, useState } from "react";
import { collectToc, listItems, sectionize, stripInline, type Block, type Level, type ParsedDoc, type Section, type TocEntry } from "../lib/markdown";
import { toggleObjective, useProgress } from "../lib/progress";
import { Blocks, Heading, MdInline, scrollToAnchor } from "./Markdown";
import { Icon } from "./Icon";

export const IN_SHORT_RE = /^in short$/i;
export const OBJECTIVES_RE = /^you should now be able to$/i;

export interface LessonParts {
  inShort: Section | null;
  objectives: Section | null;
  objectiveItems: string[];
  body: Section[];
}

export function splitLesson(doc: ParsedDoc): LessonParts {
  const sections = sectionize(doc.blocks);
  const text = (s: Section) => stripInline(s.heading?.text ?? "").trim();
  const inShort = sections.find((s) => s.heading && IN_SHORT_RE.test(text(s))) ?? null;
  const objectives = sections.find((s) => s.heading && OBJECTIVES_RE.test(text(s))) ?? null;
  return {
    inShort,
    objectives,
    objectiveItems: objectives ? listItems(objectives.blocks) : [],
    body: sections.filter((s) => s !== inShort && s !== objectives),
  };
}

/** True when a block list holds something visible at this level. */
function hasVisible(blocks: Block[], level: Level | "all"): boolean {
  return blocks.some((b) => b.type !== "level" || level === "all" || b.level === level);
}

export function InShortCard({ section, level }: { section: Section; level: Level | "all" }) {
  return (
    <section className="inshort" aria-labelledby={section.heading!.id}>
      <h2 id={section.heading!.id} className="inshort-title">In short</h2>
      <div className="inshort-body"><Blocks blocks={section.blocks} level={level} /></div>
    </section>
  );
}

export function SectionList({ sections, level }: { sections: Section[]; level: Level | "all" }) {
  return (
    <>
      {sections.map((s, i) => {
        if (s.heading && !hasVisible(s.blocks, level) && level !== "all") {
          // a section written only for other levels: show the closest level instead of an empty part
          const order: Record<Level, Level[]> = {
            beginner: ["intermediate", "advanced"],
            intermediate: ["beginner", "advanced"],
            advanced: ["intermediate", "beginner"],
          };
          const near = order[level as Level].find((l) => hasVisible(s.blocks, l));
          return (
            <section key={s.heading.id} className="doc-section">
              <Heading depth={s.heading.depth} id={s.heading.id} text={s.heading.text} />
              {near ? (
                <>
                  <p className="muted lvl-empty">This part is written at the {near} level only, so it is shown here.</p>
                  <Blocks blocks={s.blocks} level={near} />
                </>
              ) : null}
            </section>
          );
        }
        return (
          <section key={s.heading?.id ?? `pre-${i}`} className="doc-section">
            {s.heading ? <Heading depth={s.heading.depth} id={s.heading.id} text={s.heading.text} /> : null}
            <Blocks blocks={s.blocks} level={level} />
          </section>
        );
      })}
    </>
  );
}

export function Objectives({ lessonId, section, items }: { lessonId: string; section: Section; items: string[] }) {
  const [state, update] = useProgress();
  const ticked = new Set(state.objectives[lessonId] ?? []);
  if (!items.length) return null;
  return (
    <section className="objectives" aria-labelledby={section.heading!.id}>
      <div className="objectives-head">
        <Heading depth={2} id={section.heading!.id} text={section.heading!.text} />
        <span className="objectives-count tnum">{[...ticked].filter((i) => i < items.length).length} of {items.length}</span>
      </div>
      <p className="muted objectives-lead">Tick each skill when you can do it without looking back.</p>
      <ul className="objectives-list">
        {items.map((it, i) => (
          <li key={i}>
            <label className={"objective" + (ticked.has(i) ? " is-ticked" : "")}>
              <input type="checkbox" checked={ticked.has(i)} onChange={() => update((s) => toggleObjective(s, lessonId, i))} />
              <span className="objective-box" aria-hidden="true"><Icon name="check" size={13} /></span>
              <span className="objective-text"><MdInline text={it} /></span>
            </label>
          </li>
        ))}
      </ul>
    </section>
  );
}

export function visibleToc(toc: TocEntry[], level: Level | "all"): TocEntry[] {
  return toc.filter((t) => level === "all" || t.level === null || t.level === level);
}

export function useToc(doc: ParsedDoc, level: Level | "all") {
  return useMemo(() => visibleToc(collectToc(doc.blocks), level).filter((t) => !IN_SHORT_RE.test(t.text)), [doc, level]);
}

/** Tracks which heading is at the top of the viewport. */
export function useActiveHeading(ids: string[]): string | null {
  const [active, setActive] = useState<string | null>(null);
  const key = ids.join("|");
  useEffect(() => {
    if (typeof window === "undefined" || typeof IntersectionObserver === "undefined" || !ids.length) return;
    const els = ids.map((id) => document.getElementById(id)).filter((e): e is HTMLElement => !!e);
    const seen = new Map<string, boolean>();
    const io = new IntersectionObserver((entries) => {
      for (const e of entries) seen.set(e.target.id, e.isIntersecting);
      const firstVisible = ids.find((id) => seen.get(id));
      if (firstVisible) setActive(firstVisible);
      else {
        // above the first visible heading: the last heading that scrolled past
        let last: string | null = null;
        for (const el of els) if (el.getBoundingClientRect().top < 120) last = el.id;
        if (last) setActive(last);
      }
    }, { rootMargin: "-64px 0px -65% 0px" });
    els.forEach((el) => io.observe(el));
    return () => io.disconnect();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  return active;
}

export function OnThisPage({ entries, base, extra = [] }: { entries: TocEntry[]; base: string; extra?: { id: string; text: string }[] }) {
  const all = [...entries, ...extra.map((e) => ({ ...e, depth: 2, level: null }))];
  const active = useActiveHeading(all.map((e) => e.id));
  if (!all.length) return null;
  return (
    <nav className="toc" aria-label="On this page">
      <p className="toc-title">On this page</p>
      <ol>
        {all.map((e) => (
          <li key={e.id} className={"toc-d" + e.depth}>
            <a
              href={`${base}?at=${e.id}`}
              className={active === e.id ? "is-active" : undefined}
              aria-current={active === e.id ? "location" : undefined}
              onClick={(ev) => { ev.preventDefault(); scrollToAnchor(e.id, true); document.getElementById(e.id)?.focus?.({ preventScroll: true }); }}
            >
              {e.text}
            </a>
          </li>
        ))}
      </ol>
    </nav>
  );
}
