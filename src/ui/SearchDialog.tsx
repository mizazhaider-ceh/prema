import { useEffect, useMemo, useRef, useState } from "react";
import { groupHits, search, snippet, TYPE_LABELS, type Hit } from "../lib/search";
import { navigate } from "../app/router";
import { Icon } from "./Icon";

export function Snippet({ text, terms }: { text: string; terms: string[] }) {
  return <>{snippet(text, terms).map((p, i) => (p.hit ? <mark key={i}>{p.text}</mark> : <span key={i}>{p.text}</span>))}</>;
}

export function HitRow({ hit, active, id, onPick }: { hit: Hit; active?: boolean; id?: string; onPick?: () => void }) {
  const d = hit.doc;
  return (
    <a
      id={id}
      href={d.url}
      className={"hit" + (active ? " is-active" : "")}
      role="option"
      aria-selected={active ? true : false}
      onClick={onPick}
      tabIndex={-1}
    >
      <span className="hit-title">
        {d.title}
        {d.heading ? <span className="hit-heading"> / {d.heading}</span> : null}
      </span>
      {d.meta ? <span className="hit-meta">{d.meta}</span> : null}
      {d.text ? <span className="hit-snippet"><Snippet text={d.text} terms={hit.terms} /></span> : null}
    </a>
  );
}

export function SearchDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [q, setQ] = useState("");
  const [active, setActive] = useState(0);
  const input = useRef<HTMLInputElement>(null);
  const dialog = useRef<HTMLDivElement>(null);
  const lastFocus = useRef<Element | null>(null);

  const groups = useMemo(() => (open && q.trim() ? groupHits(search(q, 80), 5) : []), [q, open]);
  const flat = groups.flatMap((g) => g.hits);

  useEffect(() => {
    if (open) {
      lastFocus.current = document.activeElement;
      setActive(0);
      window.setTimeout(() => input.current?.focus(), 0);
    } else if (lastFocus.current instanceof HTMLElement) {
      lastFocus.current.focus();
    }
  }, [open]);
  useEffect(() => setActive(0), [q]);
  useEffect(() => {
    document.getElementById(`sr-${active}`)?.scrollIntoView({ block: "nearest" });
  }, [active]);

  if (!open) return null;

  const pick = (h?: Hit) => {
    if (!h) { if (q.trim()) { navigate(`/search?q=${encodeURIComponent(q.trim())}`); onClose(); } return; }
    window.location.hash = h.doc.url.slice(1);
    onClose();
  };

  const onKey = (e: React.KeyboardEvent) => {
    if (e.key === "Escape") { e.preventDefault(); onClose(); }
    else if (e.key === "ArrowDown") { e.preventDefault(); setActive((a) => Math.min(flat.length - 1, a + 1)); }
    else if (e.key === "ArrowUp") { e.preventDefault(); setActive((a) => Math.max(0, a - 1)); }
    else if (e.key === "Enter") { e.preventDefault(); pick(flat[active]); }
    else if (e.key === "Tab") {
      // keep focus inside the dialog
      const f = dialog.current?.querySelectorAll<HTMLElement>("input, button");
      if (f && f.length) {
        const first = f[0], last = f[f.length - 1];
        if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
        else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
      }
    }
  };

  let n = -1;
  return (
    <div className="modal-backdrop" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="search-dialog" role="dialog" aria-modal="true" aria-label="Search PREMA" ref={dialog} onKeyDown={onKey}>
        <div className="search-bar">
          <Icon name="search" size={18} />
          <input
            ref={input}
            className="search-input"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Search lessons, tools, APIs, instructions..."
            aria-label="Search"
            role="combobox"
            aria-expanded={flat.length > 0}
            aria-controls="search-results"
            aria-activedescendant={flat.length ? `sr-${active}` : undefined}
            autoComplete="off"
            spellCheck={false}
          />
          <button type="button" className="btn btn-ghost btn-sm" onClick={onClose}>Close <span className="kbd">Esc</span></button>
        </div>
        <div className="search-results" id="search-results" role="listbox" aria-label="Results">
          {!q.trim() ? (
            <div className="search-hint">
              <p>Try <button type="button" className="chip" onClick={() => setQ("EAX")}>EAX</button> <button type="button" className="chip" onClick={() => setQ("VirtualAlloc")}>VirtualAlloc</button> <button type="button" className="chip" onClick={() => setQ("RVA")}>RVA</button> <button type="button" className="chip" onClick={() => setQ("Process Monitor")}>Process Monitor</button></p>
              <p className="muted">Use the arrow keys to move, Enter to open.</p>
            </div>
          ) : flat.length === 0 ? (
            <div className="search-hint"><p>Nothing found for "{q}". Try a shorter word.</p></div>
          ) : (
            groups.map((g) => (
              <div key={g.type} className="hit-group" role="group" aria-label={TYPE_LABELS[g.type]}>
                <div className="hit-group-head">{TYPE_LABELS[g.type]}</div>
                {g.hits.map((h) => {
                  n++;
                  const idx = n;
                  return (
                    <div key={h.doc.id} onMouseMove={() => setActive(idx)}>
                      <HitRow hit={h} active={idx === active} id={`sr-${idx}`} onPick={onClose} />
                    </div>
                  );
                })}
              </div>
            ))
          )}
        </div>
        {q.trim() ? (
          <div className="search-foot">
            <a href={`#/search?q=${encodeURIComponent(q.trim())}`} onClick={onClose}>See all results for "{q.trim()}"</a>
          </div>
        ) : null}
      </div>
    </div>
  );
}
