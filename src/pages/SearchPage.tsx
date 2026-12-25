import { useEffect, useMemo, useState } from "react";
import { groupHits, search, TYPE_LABELS, TYPE_ORDER, type DocType } from "../lib/search";
import { navigate, type Route } from "../app/router";
import { HitRow } from "../ui/SearchDialog";
import { PageHead, useTitle } from "../ui/bits";
import { Icon } from "../ui/Icon";

export function SearchPage({ route }: { route: Route }) {
  const q = route.query.get("q") ?? "";
  const [text, setText] = useState(q);
  const [type, setType] = useState<DocType | "all">("all");
  useEffect(() => setText(q), [q]);
  useTitle(q ? `Search: ${q}` : "Search");
  const hits = useMemo(() => (q.trim() ? search(q, 300) : []), [q]);
  const groups = useMemo(() => groupHits(hits, 1000), [hits]);
  const shown = type === "all" ? groups : groups.filter((g) => g.type === type);
  return (
    <div className="page page-narrow">
      <PageHead title="Search" lead="Lessons, tools, the glossary, Windows APIs, instructions, labs and concepts." />
      <form className="search-page-form" role="search" onSubmit={(e) => { e.preventDefault(); navigate(`/search?q=${encodeURIComponent(text.trim())}`, true); }}>
        <Icon name="search" size={18} />
        <label className="sr-only" htmlFor="sp-q">Search PREMA</label>
        <input id="sp-q" className="input" value={text} onChange={(e) => setText(e.target.value)} placeholder="For example EAX, VirtualAlloc, RVA" autoComplete="off" spellCheck={false} />
        <button type="submit" className="btn btn-primary">Search</button>
      </form>
      {q ? (
        <>
          <p className="muted search-count" role="status">{hits.length ? `${hits.length} results for "${q}".` : `Nothing found for "${q}". Try a shorter or different word.`}</p>
          {groups.length > 1 ? (
            <div className="chips search-filters" role="group" aria-label="Show only">
              <button type="button" className={"chip" + (type === "all" ? " is-on" : "")} aria-pressed={type === "all"} onClick={() => setType("all")}>All</button>
              {TYPE_ORDER.filter((t) => groups.some((g) => g.type === t)).map((t) => (
                <button key={t} type="button" className={"chip" + (type === t ? " is-on" : "")} aria-pressed={type === t} onClick={() => setType(t)}>
                  {TYPE_LABELS[t]} <span className="muted tnum">{groups.find((g) => g.type === t)!.total}</span>
                </button>
              ))}
            </div>
          ) : null}
          {shown.map((g) => (
            <section key={g.type} className="search-group" aria-labelledby={`sg-${g.type}`}>
              <h2 id={`sg-${g.type}`} className="hit-group-head">{TYPE_LABELS[g.type]} <span className="tnum">{g.total}</span></h2>
              <div className="search-group-list">
                {g.hits.map((h) => <HitRow key={h.doc.id} hit={h} />)}
              </div>
            </section>
          ))}
        </>
      ) : null}
    </div>
  );
}
