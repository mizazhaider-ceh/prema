import { useEffect, useId, useRef, useState } from "react";
import type { GlossaryEntry } from "../lib/content";

/** Inline code that matches a glossary term: a button that opens a small definition popover. */
export function GlossaryTip({ entry, children }: { entry: GlossaryEntry; children: string }) {
  const [open, setOpen] = useState(false);
  const [alignRight, setAlignRight] = useState(false);
  const id = useId();
  const wrap = useRef<HTMLSpanElement>(null);
  const btn = useRef<HTMLButtonElement>(null);
  const hoverTimer = useRef<number | undefined>(undefined);

  useEffect(() => {
    if (!open) return;
    const r = btn.current?.getBoundingClientRect();
    if (r) setAlignRight(r.left + 300 > window.innerWidth - 12);
    const onDoc = (e: MouseEvent) => { if (wrap.current && !wrap.current.contains(e.target as Node)) setOpen(false); };
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") { setOpen(false); btn.current?.focus(); } };
    document.addEventListener("mousedown", onDoc);
    document.addEventListener("keydown", onKey);
    return () => { document.removeEventListener("mousedown", onDoc); document.removeEventListener("keydown", onKey); };
  }, [open]);

  const concept = entry.concepts[0];
  return (
    <span
      className="gl"
      ref={wrap}
      onMouseEnter={() => { window.clearTimeout(hoverTimer.current); hoverTimer.current = window.setTimeout(() => setOpen(true), 350); }}
      onMouseLeave={() => { window.clearTimeout(hoverTimer.current); hoverTimer.current = window.setTimeout(() => setOpen(false), 200); }}
    >
      <button
        ref={btn}
        type="button"
        className="gl-term"
        aria-expanded={open}
        aria-controls={id}
        onClick={() => setOpen((o) => !o)}
      >
        <code>{children}</code>
      </button>
      {open ? (
        <span className={"gl-pop" + (alignRight ? " is-right" : "")} id={id} role="dialog" aria-label={`Definition of ${entry.term}`}>
          <span className="gl-pop-term">{entry.term}</span>
          {entry.aka.length ? <span className="gl-pop-aka">Also called {entry.aka.join(", ")}</span> : null}
          <span className="gl-pop-def">{entry.def}</span>
          {concept ? <a className="gl-pop-link" href={`#/concept/${concept}`}>Everything about {entry.term}</a> : null}
        </span>
      ) : null}
    </span>
  );
}
