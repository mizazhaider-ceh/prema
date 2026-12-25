/** Curriculum tree: groups, tracks and lessons, with done marks. A drawer on small screens. */
import { useEffect, useRef } from "react";
import { lessonsOfTrack } from "../lib/content";
import { GROUPS, trackMeta } from "../lib/tracks";
import { isDone, trackCompletion, useProgress } from "../lib/progress";
import { Icon } from "../ui/Icon";

export function Sidebar({ lessonId, trackId, open, onClose }: { lessonId?: string; trackId?: string; open: boolean; onClose: () => void }) {
  const [state] = useProgress();
  const ref = useRef<HTMLElement>(null);
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    document.addEventListener("keydown", onKey);
    window.setTimeout(() => (ref.current?.querySelector<HTMLElement>("[aria-current='page']") ?? ref.current?.querySelector<HTMLElement>("a"))?.focus(), 0);
    return () => document.removeEventListener("keydown", onKey);
  }, [open, onClose]);
  // keep the current lesson in view inside the tree
  useEffect(() => {
    const el = ref.current?.querySelector<HTMLElement>("[aria-current='page']");
    if (el && ref.current && typeof el.scrollIntoView === "function") {
      const box = ref.current.getBoundingClientRect();
      const r = el.getBoundingClientRect();
      if (r.top < box.top || r.bottom > box.bottom) el.scrollIntoView({ block: "center" });
    }
  }, [lessonId]);

  return (
    <>
      {open ? <div className="drawer-scrim" onClick={onClose} aria-hidden="true" /> : null}
      <aside ref={ref} className={"sidebar" + (open ? " is-open" : "")} aria-label="Curriculum">
        <div className="sidebar-head">
          <a href="#/learn" className="sidebar-title">Curriculum</a>
          <button type="button" className="btn btn-ghost btn-icon sidebar-close" onClick={onClose} aria-label="Close the curriculum">
            <Icon name="close" />
          </button>
        </div>
        <nav className="tree">
          {GROUPS.map((g) => (
            <div className="tree-group" key={g.id}>
              <div className="tree-group-title">{g.title}</div>
              {g.tracks.map((tid) => {
                const t = trackMeta(tid);
                const ls = lessonsOfTrack(tid);
                if (!ls.length) return null;
                const c = trackCompletion(state, tid);
                const isOpen = tid === trackId || ls.some((l) => l.id === lessonId);
                return (
                  <details className="tree-track" key={tid} open={isOpen} style={{ ["--tc" as string]: t.color }}>
                    <summary>
                      <span className="tree-track-bar" aria-hidden="true" />
                      <span className="tree-track-name">{t.title}</span>
                      <span className="tree-track-count tnum">{c.done}/{c.total}</span>
                    </summary>
                    <ol className="tree-lessons">
                      <li>
                        <a href={`#/track/${tid}`} className="tree-overview" aria-current={tid === trackId && !lessonId ? "page" : undefined}>Track overview</a>
                      </li>
                      {ls.map((l) => {
                        const done = isDone(state, l.id);
                        const cur = l.id === lessonId;
                        return (
                          <li key={l.id}>
                            <a href={`#/lesson/${l.id}`} className={"tree-lesson" + (done ? " is-done" : "")} aria-current={cur ? "page" : undefined}>
                              <span className="tree-check" aria-hidden="true">{done ? <Icon name="check" size={12} /> : null}</span>
                              <span className="tree-lesson-title">{l.title}</span>
                              {done ? <span className="sr-only"> (complete)</span> : null}
                            </a>
                          </li>
                        );
                      })}
                    </ol>
                  </details>
                );
              })}
            </div>
          ))}
        </nav>
      </aside>
    </>
  );
}
