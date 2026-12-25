/** Renders marked tokens and pre-pass blocks as React elements. Raw HTML in content is shown as text, never injected. */
import { Fragment, createContext, useContext, type ReactNode } from "react";
import { Lexer, type Token, type Tokens } from "marked";
import { decodeEntities, type Block, type CalloutKind, type Level } from "../lib/markdown";
import { LESSON_BY_ID, TERM_INDEX } from "../lib/content";
import { lookupApi } from "../engine/pe/capabilities";
import { DIAGRAMS } from "../diagrams";
import { WIDGETS } from "../widgets";
import { CodeBlock, RunBlock } from "./CodeBlock";
import { GlossaryTip } from "./Glossary";
import { ErrorBoundary, FallbackCard } from "./ErrorBoundary";
import { Icon } from "./Icon";

const lexCache = new Map<string, Token[]>();
function lex(md: string): Token[] {
  let t = lexCache.get(md);
  if (!t) {
    t = new Lexer({ gfm: true }).lex(md);
    if (lexCache.size > 4000) lexCache.clear();
    lexCache.set(md, t);
  }
  return t;
}

function safeHref(href: string): string | null {
  const h = href.trim();
  if (/^(https?:|mailto:)/i.test(h) || h.startsWith("#")) return h;
  return null;
}

function CodeSpan({ text }: { text: string }) {
  const t = decodeEntities(text);
  if (LESSON_BY_ID[t]) return <a className="code-link" href={`#/lesson/${t}`}><code>{t}</code></a>;
  const entry = TERM_INDEX.get(t.toLowerCase());
  if (entry) return <GlossaryTip entry={entry}>{t}</GlossaryTip>;
  if (/^[A-Z][A-Za-z0-9]{3,}$/.test(t)) {
    const api = lookupApi(t);
    if (api) return <a className="code-link" href={`#/api/${api.name}`}><code>{t}</code></a>;
  }
  return <code>{t}</code>;
}

export function Inline({ tokens }: { tokens: Token[] | undefined }): ReactNode {
  if (!tokens) return null;
  return tokens.map((tok, i) => <Fragment key={i}>{inlineToken(tok)}</Fragment>);
}

function inlineToken(tok: Token): ReactNode {
  switch (tok.type) {
    case "text": {
      const t = tok as Tokens.Text;
      return t.tokens ? <Inline tokens={t.tokens} /> : decodeEntities(t.text);
    }
    case "escape": return decodeEntities((tok as Tokens.Escape).text);
    case "strong": return <strong><Inline tokens={(tok as Tokens.Strong).tokens} /></strong>;
    case "em": return <em><Inline tokens={(tok as Tokens.Em).tokens} /></em>;
    case "del": return <del><Inline tokens={(tok as Tokens.Del).tokens} /></del>;
    case "codespan": return <CodeSpan text={(tok as Tokens.Codespan).text} />;
    case "br": return <br />;
    case "link": {
      const l = tok as Tokens.Link;
      const href = safeHref(l.href);
      if (!href) return <Inline tokens={l.tokens} />;
      const ext = /^https?:/i.test(href);
      return (
        <a href={href} title={l.title ?? undefined} {...(ext ? { target: "_blank", rel: "noopener noreferrer" } : {})}>
          <Inline tokens={l.tokens} />
          {ext ? <Icon name="external" size={13} className="ext-icon" /> : null}
        </a>
      );
    }
    case "image": return <span className="muted">[{decodeEntities((tok as Tokens.Image).text)}]</span>;
    case "html": return decodeEntities((tok as Tokens.HTML).text);
    default: return "raw" in tok ? decodeEntities(String((tok as { raw: string }).raw)) : null;
  }
}

/** Inline-only Markdown (quiz prompts, options, table cells). */
export function MdInline({ text }: { text: string }) {
  return <Inline tokens={Lexer.lexInline(text)} />;
}

export function BlockTokens({ tokens }: { tokens: Token[] }) {
  return <>{tokens.map((t, i) => <Fragment key={i}>{blockToken(t)}</Fragment>)}</>;
}

function blockToken(tok: Token): ReactNode {
  switch (tok.type) {
    case "space": return null;
    case "paragraph": return <p><Inline tokens={(tok as Tokens.Paragraph).tokens} /></p>;
    case "text": {
      const t = tok as Tokens.Text;
      return t.tokens ? <Inline tokens={t.tokens} /> : decodeEntities(t.text);
    }
    case "heading": {
      const h = tok as Tokens.Heading;
      const Tag = `h${Math.min(6, Math.max(2, h.depth))}` as "h2";
      return <Tag><Inline tokens={h.tokens} /></Tag>;
    }
    case "list": {
      const l = tok as Tokens.List;
      const items = l.items.map((it, i) => (
        <li key={i} className={it.task ? "task" : undefined}>
          {it.task ? <input type="checkbox" checked={!!it.checked} readOnly disabled aria-label="done" /> : null}
          <BlockTokens tokens={it.tokens} />
        </li>
      ));
      return l.ordered ? <ol start={typeof l.start === "number" && l.start !== 1 ? l.start : undefined}>{items}</ol> : <ul>{items}</ul>;
    }
    case "table": {
      const t = tok as Tokens.Table;
      return (
        <div className="table-wrap md-table" tabIndex={0} role="region" aria-label="Table">
          <table className="table">
            <thead>
              <tr>{t.header.map((c, i) => <th key={i} style={t.align[i] ? { textAlign: t.align[i]! } : undefined}><Inline tokens={c.tokens} /></th>)}</tr>
            </thead>
            <tbody>
              {t.rows.map((r, ri) => (
                <tr key={ri}>{r.map((c, i) => <td key={i} style={t.align[i] ? { textAlign: t.align[i]! } : undefined}><Inline tokens={c.tokens} /></td>)}</tr>
              ))}
            </tbody>
          </table>
        </div>
      );
    }
    case "blockquote": return <blockquote><BlockTokens tokens={(tok as Tokens.Blockquote).tokens} /></blockquote>;
    case "code": {
      const c = tok as Tokens.Code;
      return <CodeBlock code={c.text} lang={(c.lang ?? "").split(/\s/)[0]} />;
    }
    case "hr": return <hr />;
    case "html": return <p className="muted">{decodeEntities((tok as Tokens.HTML).text)}</p>;
    default: return null;
  }
}

export function Md({ text }: { text: string }) {
  return <BlockTokens tokens={lex(text)} />;
}

// ---------------- pre-pass blocks ----------------

export const CALLOUT_META: Record<CalloutKind, { label: string; icon: string }> = {
  tip: { label: "Tip", icon: "tip" },
  warn: { label: "Safety", icon: "warn" },
  mistake: { label: "Common mistake", icon: "mistake" },
  analyst: { label: "Analyst view", icon: "analyst" },
  exam: { label: "Exam focus", icon: "exam" },
  deep: { label: "Deep dive", icon: "deep" },
  note: { label: "Note", icon: "info" },
};

export const LEVEL_LABEL: Record<Level, string> = { beginner: "Beginner", intermediate: "Intermediate", advanced: "Advanced" };

/** The page route that heading anchors point into, e.g. "#/lesson/registers". */
export const AnchorBase = createContext("#/");

export function Heading({ depth, id, text }: { depth: number; id: string; text: string }) {
  const base = useContext(AnchorBase);
  const Tag = `h${Math.min(6, Math.max(2, depth))}` as "h2";
  return (
    <Tag id={id} className="anchor-heading">
      <MdInline text={text} />
      <a className="anchor-link" href={`${base}?at=${id}`} onClick={(e) => { e.preventDefault(); scrollToAnchor(id, true); }} aria-label="Link to this section">
        <Icon name="link" size={14} />
      </a>
    </Tag>
  );
}

export function scrollToAnchor(id: string, updateUrl = false) {
  const el = document.getElementById(id);
  if (!el) return;
  const reduce = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
  el.scrollIntoView({ behavior: reduce ? "auto" : "smooth", block: "start" });
  if (updateUrl) {
    const h = window.location.hash;
    const base = h.split("?")[0];
    try { history.replaceState(history.state, "", `${base}?at=${id}`); } catch { /* ignore */ }
  }
}

export function DiagramBlock({ id }: { id: string }) {
  const d = DIAGRAMS[id];
  if (!d) return <FallbackCard kind="Diagram" id={id} note="This diagram is being drawn. It will appear here." />;
  const C = d.component;
  return (
    <figure className="diagram" aria-label={d.title}>
      <div className="diagram-body">
        <ErrorBoundary label={`The diagram "${d.title}"`}>
          <C />
        </ErrorBoundary>
      </div>
      <figcaption className="diagram-cap">
        <span className="diagram-title">{d.title}</span>
        {d.caption ? <span className="diagram-caption">{d.caption}</span> : null}
        <details className="diagram-alt">
          <summary>Text version</summary>
          <p>{d.alt}</p>
        </details>
      </figcaption>
    </figure>
  );
}

export function WidgetBlock({ id, config, standalone }: { id: string; config?: Record<string, string>; standalone?: boolean }) {
  const w = WIDGETS[id];
  if (!w) return <FallbackCard kind="Interactive tool" id={id} note="This tool is still being built. It will appear here." />;
  const C = w.component;
  return (
    <div className={"embed" + (w.wide ? " embed-wide" : "")}>
      <ErrorBoundary label={`The tool "${w.title}"`}>
        <C config={config && Object.keys(config).length ? config : undefined} standalone={standalone} />
      </ErrorBoundary>
    </div>
  );
}

export function Callout({ kind, title, children }: { kind: CalloutKind; title: string; children: ReactNode }) {
  const meta = CALLOUT_META[kind];
  if (kind === "deep") {
    return (
      <details className={`callout callout-${kind}`}>
        <summary className="callout-head">
          <Icon name={meta.icon} size={17} />
          <span className="callout-kind">{meta.label}</span>
          {title ? <span className="callout-title"><MdInline text={title} /></span> : null}
          <Icon name="chev-down" size={16} className="callout-chev" />
        </summary>
        <div className="callout-body">{children}</div>
      </details>
    );
  }
  return (
    <aside className={`callout callout-${kind}`} aria-label={`${meta.label}${title ? ": " + title : ""}`}>
      <div className="callout-head">
        <Icon name={meta.icon} size={17} />
        <span className="callout-kind">{meta.label}</span>
        {title ? <span className="callout-title"><MdInline text={title} /></span> : null}
      </div>
      <div className="callout-body">{children}</div>
    </aside>
  );
}

export function Blocks({ blocks, level }: { blocks: Block[]; level: Level | "all" }) {
  return (
    <>
      {blocks.map((b, i) => {
        switch (b.type) {
          case "md": return <Md key={i} text={b.text} />;
          case "heading": return <Heading key={b.id} depth={b.depth} id={b.id} text={b.text} />;
          case "level":
            if (level !== "all" && b.level !== level) return null;
            return (
              <div key={i} className={`lvl lvl-${b.level}`} data-level={b.level}>
                <span className="lvl-tag">{LEVEL_LABEL[b.level]}</span>
                <Blocks blocks={b.children} level={level} />
              </div>
            );
          case "callout":
            return <Callout key={i} kind={b.kind} title={b.title}><Blocks blocks={b.children} level={level} /></Callout>;
          case "diagram": return <DiagramBlock key={i} id={b.id} />;
          case "widget": return <WidgetBlock key={i} id={b.id} config={b.config} />;
          case "code":
            if (b.lang === "asm-run") return <RunBlock key={i} kind="asm" code={b.code} title={b.title} />;
            if (b.lang === "c-run") return <RunBlock key={i} kind="c" code={b.code} title={b.title} />;
            return <CodeBlock key={i} code={b.code} lang={b.lang} title={b.title} />;
          default: return null;
        }
      })}
    </>
  );
}
