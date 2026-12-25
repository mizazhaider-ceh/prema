/** Knowledge graph pages: #/concept/<id>, #/api/<name>, #/instruction/<mnemonic>. */
import { useState } from "react";
import { LESSON_BY_ID, QUESTIONS, QUESTION_BY_ID, TOOL_BY_ID, termSlug } from "../lib/content";
import { humanize, trackMeta } from "../lib/tracks";
import { apiConcepts, conceptLabel, getConcept, lessonsMentioning, CATEGORY_CONCEPTS } from "../lib/graph";
import { lessonsWithCodeWord } from "../lib/usage";
import { toggleBookmark, useProgress } from "../lib/progress";
import { API_KB, CATEGORY_LABELS, lookupApi, type ApiInfo } from "../engine/pe/capabilities";
import { INSTRUCTIONS, INSTRUCTION_BY_MNEMONIC, INSTRUCTION_CATEGORY_LABELS } from "../content/reference/instructions";
import { JCC } from "../content/reference/jcc";
import { DIAGRAMS } from "../diagrams";
import { LABS } from "../labs";
import { DiagramBlock, MdInline } from "../ui/Markdown";
import { CodeBlock } from "../ui/CodeBlock";
import { Crumbs, PageHead, TrackIcon, useTitle } from "../ui/bits";
import { Icon } from "../ui/Icon";

function LessonLinks({ ids, empty }: { ids: string[]; empty?: string }) {
  const [state] = useProgress();
  const ls = ids.map((i) => LESSON_BY_ID[i]).filter(Boolean).sort((a, b) => a.index - b.index);
  if (!ls.length) return empty ? <p className="muted">{empty}</p> : null;
  return (
    <ul className="kg-lessons">
      {ls.map((l) => (
        <li key={l.id}>
          <a href={`#/lesson/${l.id}`} className="kg-lesson" style={{ ["--tc" as string]: trackMeta(l.track).color }}>
            <TrackIcon track={l.track} size={15} />
            <span className="kg-lesson-title">{l.title}</span>
            <span className="kg-lesson-track muted">{trackMeta(l.track).short}</span>
            {state.lessons[l.id]?.done ? <Icon name="check" size={14} className="kg-done" /> : null}
          </a>
        </li>
      ))}
    </ul>
  );
}

function Block({ id, title, count, children }: { id: string; title: string; count?: number; children: React.ReactNode }) {
  return (
    <section className="kg-block" aria-labelledby={id}>
      <h2 id={id} className="kg-block-title">{title}{count !== undefined ? <span className="kg-count tnum">{count}</span> : null}</h2>
      {children}
    </section>
  );
}

function ApiChips({ apis, max = 18 }: { apis: ApiInfo[]; max?: number }) {
  const [all, setAll] = useState(false);
  const shown = all ? apis : apis.slice(0, max);
  return (
    <>
      <ul className="chips">
        {shown.map((a) => (
          <li key={a.name}><a className={"chip chip-api is-" + a.interest} href={`#/api/${a.name}`}><span className="mono">{a.name}</span></a></li>
        ))}
      </ul>
      {apis.length > max ? <button type="button" className="btn btn-ghost btn-sm" onClick={() => setAll((v) => !v)}>{all ? "Show fewer" : `Show all ${apis.length}`}</button> : null}
    </>
  );
}

export function ConceptPage({ id }: { id: string }) {
  const c = getConcept(id);
  const [state, update] = useProgress();
  useTitle(c ? c.title : humanize(id));
  if (!c) {
    const api = lookupApi(id);
    const ins = INSTRUCTION_BY_MNEMONIC[id.toLowerCase()];
    return (
      <div className="page page-narrow">
        <PageHead title={humanize(id)} lead="No lesson, term or question is tagged with this concept yet." />
        <div className="btn-group">
          {api ? <a className="btn btn-primary" href={`#/api/${api.name}`}>Open the API page for {api.name}</a> : null}
          {ins ? <a className="btn btn-primary" href={`#/instruction/${ins.mnemonic}`}>Open the {ins.mnemonic.toUpperCase()} instruction</a> : null}
          <a className="btn" href={`#/search?q=${encodeURIComponent(id.replace(/-/g, " "))}`}>Search for it</a>
        </div>
      </div>
    );
  }
  const marked = state.bookmarks.concepts.includes(c.id);
  const twinApi = Object.values(API_KB).find((x) => x.name.toLowerCase() === c.id);
  const twinIns = INSTRUCTION_BY_MNEMONIC[c.id];
  const lessonIds = c.lessons.length ? c.lessons : lessonsMentioning(c.title, []).slice(0, 8);
  const questions = c.questions.map((q) => QUESTION_BY_ID[q]).filter(Boolean);
  const done = questions.filter((q) => state.quiz[q.id]?.last).length;
  const diagrams = c.diagrams.map((d) => DIAGRAMS[d]).filter(Boolean);
  const tools = c.tools.map((t) => TOOL_BY_ID[t]).filter(Boolean);
  const labs = c.labs.map((l) => LABS[l]).filter(Boolean);
  const terms = c.terms;
  return (
    <div className="page kg-page">
      <Crumbs items={[{ label: "Reference", href: "#/reference" }, { label: "Concepts", href: "#/reference?tab=glossary" }, { label: c.title }]} />
      <PageHead title={c.title} eyebrow={<span className="kg-kind">Concept</span>} lead={c.def ? <MdInline text={c.def} /> : undefined}>
        <div className="kg-stats">
          <span><strong className="tnum">{c.lessons.length}</strong> {c.lessons.length === 1 ? "lesson" : "lessons"}</span>
          <span><strong className="tnum">{questions.length}</strong> {questions.length === 1 ? "question" : "questions"}</span>
          {c.instructions.length ? <span><strong className="tnum">{c.instructions.length}</strong> {c.instructions.length === 1 ? "instruction" : "instructions"}</span> : null}
          {c.apis.length ? <span><strong className="tnum">{c.apis.length}</strong> Windows APIs</span> : null}
          <button type="button" className="btn btn-ghost btn-sm" aria-pressed={marked} onClick={() => update((s) => toggleBookmark(s, "concepts", c.id))}>
            <Icon name="bookmark" size={14} /> {marked ? "Bookmarked" : "Bookmark"}
          </button>
        </div>
      </PageHead>

      {twinApi || twinIns ? (
        <p className="note note-info kg-twin">
          {twinApi ? <>The full reference is on the <a href={`#/api/${twinApi.name}`}>{twinApi.name} API page</a>.</> : <>The full reference is on the <a href={`#/instruction/${twinIns!.mnemonic}`}>{twinIns!.mnemonic.toUpperCase()} instruction page</a>.</>}
        </p>
      ) : null}
      <div className="kg-grid">
        <div className="kg-main">
          <Block id="kg-lessons" title={c.lessons.length ? "Lessons that teach it" : "Lessons that mention it"} count={lessonIds.length}>
            <LessonLinks ids={lessonIds} empty="No lesson covers this concept yet." />
          </Block>
          {c.instructions.length ? (
            <Block id="kg-ins" title="Instructions" count={c.instructions.length}>
              <ul className="kg-defs">
                {c.instructions.map((i) => (
                  <li key={i.mnemonic}>
                    <a href={`#/instruction/${i.mnemonic}`} className="kg-def-term mono">{i.mnemonic.toUpperCase()}</a>
                    <span className="kg-def-text">{i.name}. {i.what}</span>
                  </li>
                ))}
              </ul>
            </Block>
          ) : null}
          {terms.length ? (
            <Block id="kg-terms" title="Glossary" count={terms.length}>
              <dl className="kg-glossary">
                {terms.map((t) => (
                  <div key={t.term} id={`term-${termSlug(t.term)}`}>
                    <dt>{t.term}{t.aka.length ? <span className="muted"> (also {t.aka.join(", ")})</span> : null}</dt>
                    <dd><MdInline text={t.def} /></dd>
                  </div>
                ))}
              </dl>
            </Block>
          ) : null}
          {diagrams.length ? (
            <Block id="kg-diagrams" title="Diagrams" count={diagrams.length}>
              <DiagramBlock id={diagrams[0].id} />
              {diagrams.length > 1 ? (
                <ul className="link-list">
                  {diagrams.slice(1).map((d) => <li key={d.id}><span>{d.title}</span> <span className="muted">{d.caption}</span></li>)}
                </ul>
              ) : null}
            </Block>
          ) : null}
          {questions.length ? (
            <Block id="kg-q" title="Questions" count={questions.length}>
              <p className="muted">{done} of {questions.length} answered right on your last try.</p>
              <ul className="kg-qlist">
                {questions.slice(0, 4).map((q) => <li key={q.id}><MdInline text={firstLine(q.prompt)} /> <span className="muted">({LESSON_BY_ID[q.lesson]?.title ?? q.lesson.replace(/^tool:/, "")})</span></li>)}
              </ul>
              <a className="btn btn-primary" href={`#/practice?tag=${encodeURIComponent(c.id)}`}>Practise {questions.length} {questions.length === 1 ? "question" : "questions"}</a>
            </Block>
          ) : null}
        </div>
        <aside className="kg-side">
          {c.apis.length ? (
            <Block id="kg-apis" title="Windows APIs" count={c.apis.length}>
              <ApiChips apis={c.apis} />
            </Block>
          ) : null}
          {tools.length ? (
            <Block id="kg-tools" title="Tools">
              <ul className="link-list">{tools.map((t) => <li key={t.id}><a href={`#/tools/${t.id}`}>{t.name}</a></li>)}</ul>
            </Block>
          ) : null}
          {labs.length ? (
            <Block id="kg-labs" title="Labs">
              <ul className="link-list">{labs.map((l) => <li key={l.id}><a href={`#/labs/${l.id}`}>{l.title}</a></li>)}</ul>
            </Block>
          ) : null}
          {c.related.length ? (
            <Block id="kg-rel" title="Related concepts">
              <ul className="chips">{c.related.map((r) => <li key={r.id}><a className="chip chip-concept" href={`#/concept/${r.id}`}>{conceptLabel(r.id)}</a></li>)}</ul>
            </Block>
          ) : null}
        </aside>
      </div>
    </div>
  );
}

const firstLine = (s: string) => {
  const t = s.split("\n").find((l) => l.trim()) ?? s;
  return t.length > 160 ? t.slice(0, 157) + "..." : t;
};

const INTEREST = { high: "Often important on its own", medium: "Worth noting", low: "Common in normal programs" };

export function ApiPage({ name }: { name: string }) {
  const a = lookupApi(name);
  useTitle(a ? a.name : name);
  if (!a) {
    return (
      <div className="page page-narrow">
        <PageHead title={name} lead="This name is not in the PREMA API reference." />
        <div className="btn-group">
          <a className="btn" href="#/reference?tab=apis">Browse Windows APIs</a>
          <a className="btn btn-ghost" href={`#/search?q=${encodeURIComponent(name)}`}>Search for it</a>
        </div>
      </div>
    );
  }
  const twin = getConcept(a.name.toLowerCase());
  const lessons = [...new Set([...(twin?.lessons ?? []), ...lessonsMentioning(a.name, [], true)])];
  const qs = QUESTIONS.filter((q) => (twin?.questions.includes(q.id) ?? false) || new RegExp(`\\b${a.name}[AW]?\\b`).test(q.prompt + " " + (q.code ?? "") + " " + (q.explain ?? "")));
  const related = Object.values(API_KB).filter((x) => x.name !== a.name && x.categories.some((c) => a.categories.includes(c)))
    .sort((x, y) => ({ high: 0, medium: 1, low: 2 }[x.interest] - { high: 0, medium: 1, low: 2 }[y.interest]) || x.name.localeCompare(y.name));
  const concepts = apiConcepts(a).filter((c) => getConcept(c));
  return (
    <div className="page kg-page">
      <Crumbs items={[{ label: "Reference", href: "#/reference" }, { label: "Windows APIs", href: "#/reference?tab=apis" }, { label: a.name }]} />
      <PageHead title={<span className="mono">{a.name}</span>} eyebrow={<span className="kg-kind">Windows API, {a.dll}</span>} lead={a.description}>
        <div className="kg-stats">
          <span className={"badge " + (a.interest === "high" ? "badge-amber" : a.interest === "medium" ? "badge-accent" : "")}>{INTEREST[a.interest]}</span>
          {a.categories.map((c) => {
            const cid = CATEGORY_CONCEPTS[c]?.find((x) => getConcept(x));
            return cid ? <a key={c} className="chip chip-concept" href={`#/concept/${cid}`}>{CATEGORY_LABELS[c]}</a> : <span key={c} className="chip">{CATEGORY_LABELS[c]}</span>;
          })}
        </div>
      </PageHead>
      <div className="kg-grid">
        <div className="kg-main">
          <Block id="api-why" title="Why an analyst cares">
            <p className="kg-why">{a.whyCare}</p>
            <p className="note note-info">Imports show what a program can call, not what it does. Confirm with cross-references in a disassembler and with dynamic analysis.</p>
          </Block>
          <Block id="api-names" title="How it appears in an import table">
            <p>Look for <span className="mono">{a.name}</span> under <span className="mono">{a.dll}</span>. Functions that take text usually come in two forms: an <span className="mono">A</span> suffix for ANSI strings and a <span className="mono">W</span> suffix for UTF-16 strings. MIHx01 treats both forms as this entry.</p>
          </Block>
          {a.attack?.length ? (
            <Block id="api-attack" title="MITRE ATT&CK techniques">
              <div className="table-wrap">
                <table className="table">
                  <thead><tr><th>Technique</th><th>Name</th><th>How sure</th></tr></thead>
                  <tbody>
                    {a.attack.map((t) => (
                      <tr key={t.id}>
                        <td className="mono">{t.id}</td>
                        <td>{t.name}{t.note ? <span className="muted"> {t.note}</span> : null}</td>
                        <td>{t.confidence === "standard" ? "A standard mapping" : t.confidence === "possible" ? "One possible use" : "Only with specific arguments"}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </Block>
          ) : null}
          <Block id="api-lessons" title="Lessons that mention it" count={lessons.length}>
            <LessonLinks ids={lessons} empty="No lesson names this API yet. The related concepts below cover its category." />
          </Block>
          {qs.length ? (
            <Block id="api-q" title="Questions" count={qs.length}>
              <ul className="kg-qlist">{qs.slice(0, 5).map((q) => <li key={q.id}><MdInline text={firstLine(q.prompt)} /></li>)}</ul>
            </Block>
          ) : null}
        </div>
        <aside className="kg-side">
          {concepts.length ? (
            <Block id="api-concepts" title="Concepts">
              <ul className="chips">{concepts.map((c) => <li key={c}><a className="chip chip-concept" href={`#/concept/${c}`}>{conceptLabel(c)}</a></li>)}</ul>
            </Block>
          ) : null}
          {related.length ? (
            <Block id="api-rel" title="Related APIs" count={related.length}>
              <ApiChips apis={related} max={16} />
            </Block>
          ) : null}
        </aside>
      </div>
    </div>
  );
}

export function InstructionPage({ mnemonic }: { mnemonic: string }) {
  const ins = INSTRUCTION_BY_MNEMONIC[mnemonic.toLowerCase()];
  useTitle(ins ? ins.mnemonic.toUpperCase() : mnemonic.toUpperCase());
  if (!ins) {
    return (
      <div className="page page-narrow">
        <PageHead title={mnemonic.toUpperCase()} lead="This instruction is not in the PREMA subset." />
        <a className="btn" href="#/reference?tab=instructions">See the supported instructions</a>
      </div>
    );
  }
  const twin = getConcept(ins.mnemonic);
  const lessons = [...new Set([...(twin?.lessons ?? []), ...lessonsWithCodeWord(ins.mnemonic).map((l) => l.id)])];
  const same = INSTRUCTIONS.filter((i) => i.category === ins.category && i.mnemonic !== ins.mnemonic);
  const jcc = JCC.find((j) => j.mnemonic === ins.mnemonic || j.aliases.includes(ins.mnemonic));
  const qs = QUESTIONS.filter((q) => q.tags.includes(ins.mnemonic) || new RegExp(`(^|[^a-z])${ins.mnemonic}\\s`, "i").test(q.code ?? ""));
  return (
    <div className="page kg-page">
      <Crumbs items={[{ label: "Reference", href: "#/reference" }, { label: "Instructions", href: "#/reference?tab=instructions" }, { label: ins.mnemonic.toUpperCase() }]} />
      <PageHead title={<span className="mono">{ins.mnemonic.toUpperCase()}</span>} eyebrow={<span className="kg-kind">x86 instruction, {INSTRUCTION_CATEGORY_LABELS[ins.category]}</span>} lead={<>{ins.name}. {ins.what}</>}>
        {ins.aliases?.length ? <p className="muted">Same instruction: {ins.aliases.map((a) => <span key={a} className="mono">{a.toUpperCase()} </span>)}</p> : null}
      </PageHead>
      <div className="kg-grid">
        <div className="kg-main">
          <Block id="ins-forms" title="Forms">
            <ul className="ins-forms">{ins.forms.map((f) => <li key={f} className="mono">{f}</li>)}</ul>
          </Block>
          <Block id="ins-flags" title="Flags">
            <p>{ins.flags}</p>
            {jcc ? (
              <p className="note note-info">
                Jumps when <strong className="mono">{jcc.flags}</strong>. Opcode <span className="mono">{jcc.short}</span> (short){jcc.near !== "none" ? <>, <span className="mono">{jcc.near}</span> (near)</> : null}.
                {jcc.opposite ? <> The opposite jump is <a href={`#/instruction/${jcc.opposite}`} className="mono">{jcc.opposite.toUpperCase()}</a>.</> : null}
                {" "}<a href="#/reference?tab=jcc">Full jump table</a>
              </p>
            ) : null}
          </Block>
          <Block id="ins-ex" title="Example">
            <CodeBlock code={ins.example} lang="asm" title="Example (Intel syntax)" />
            {ins.note ? <p className="note">{ins.note}</p> : null}
          </Block>
          <Block id="ins-lessons" title="Lessons that use it" count={lessons.length}>
            <LessonLinks ids={lessons} empty="No lesson uses it in code yet." />
          </Block>
          {qs.length ? (
            <Block id="ins-q" title="Questions" count={qs.length}>
              <ul className="kg-qlist">{qs.slice(0, 5).map((q) => <li key={q.id}><MdInline text={firstLine(q.prompt)} /></li>)}</ul>
              <a className="btn" href={`#/practice?tag=${ins.mnemonic}`}>Practise questions tagged {ins.mnemonic}</a>
            </Block>
          ) : null}
        </div>
        <aside className="kg-side">
          <Block id="ins-concepts" title="Concepts">
            <ul className="chips">{ins.concepts.map((c) => <li key={c}><a className="chip chip-concept" href={`#/concept/${c}`}>{conceptLabel(c)}</a></li>)}</ul>
          </Block>
          {same.length ? (
            <Block id="ins-same" title={INSTRUCTION_CATEGORY_LABELS[ins.category]}>
              <ul className="chips">{same.map((i) => <li key={i.mnemonic}><a className="chip mono" href={`#/instruction/${i.mnemonic}`}>{i.mnemonic.toUpperCase()}</a></li>)}</ul>
            </Block>
          ) : null}
        </aside>
      </div>
    </div>
  );
}

