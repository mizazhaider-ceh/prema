/**
 * Lesson Markdown pre-pass. Splits a document into blocks that React renders:
 * level containers, callouts, diagram and widget directives, fenced code,
 * headings, and plain Markdown (rendered with marked).
 */
export type Level = "beginner" | "intermediate" | "advanced";
export const LEVELS: Level[] = ["beginner", "intermediate", "advanced"];
export const CALLOUT_KINDS = ["tip", "warn", "mistake", "analyst", "exam", "deep"] as const;
export type CalloutKind = (typeof CALLOUT_KINDS)[number] | "note";

export type Block =
  | { type: "md"; text: string }
  | { type: "heading"; depth: number; text: string; id: string }
  | { type: "level"; level: Level; children: Block[] }
  | { type: "callout"; kind: CalloutKind; title: string; children: Block[] }
  | { type: "diagram"; id: string }
  | { type: "widget"; id: string; config: Record<string, string> }
  | { type: "code"; lang: string; info: string; title?: string; code: string };

export interface ParseIssue { line: number; message: string }
export interface ParsedDoc { blocks: Block[]; issues: ParseIssue[] }

type Container = Extract<Block, { type: "level" } | { type: "callout" }>;

const FENCE_RE = /^(\s*)(`{3,}|~{3,})\s*(.*)$/;
const OPEN_RE = /^:::\s*([A-Za-z][\w-]*)(?:\s+(.*?))?\s*$/;
const CLOSE_RE = /^:::\s*$/;
const DIRECTIVE_RE = /^::(diagram|widget)\[([^\]]+)\](?:\{([^}]*)\})?\s*$/;
const HEADING_RE = /^(#{1,6})\s+(.+?)\s*#*\s*$/;

export function slugify(text: string): string {
  return text
    .toLowerCase()
    .replace(/`/g, "")
    .replace(/&[a-z]+;/g, "")
    .replace(/[^a-z0-9\s-]/g, "")
    .trim()
    .replace(/\s+/g, "-")
    .replace(/-+/g, "-") || "section";
}

export function makeSlugger() {
  const seen = new Map<string, number>();
  return (text: string) => {
    const base = slugify(text);
    const n = seen.get(base) ?? 0;
    seen.set(base, n + 1);
    return n === 0 ? base : `${base}-${n + 1}`;
  };
}

export function parseConfig(src: string | undefined): Record<string, string> {
  const out: Record<string, string> = {};
  if (!src) return out;
  for (const part of src.split(",")) {
    const i = part.indexOf("=");
    if (i < 0) { const k = part.trim(); if (k) out[k] = "true"; continue; }
    const k = part.slice(0, i).trim();
    let v = part.slice(i + 1).trim();
    if ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'"))) v = v.slice(1, -1);
    if (k) out[k] = v;
  }
  return out;
}

export function parseFenceInfo(info: string): { lang: string; title?: string } {
  const lang = (info.trim().split(/\s+/)[0] || "").toLowerCase();
  const m = /title\s*=\s*"([^"]*)"|title\s*=\s*'([^']*)'/.exec(info);
  return m ? { lang, title: m[1] ?? m[2] } : { lang };
}

export function parseLesson(src: string): ParsedDoc {
  const lines = src.replace(/\r\n?/g, "\n").split("\n");
  const root: Block[] = [];
  const stack: Container[] = [];
  const issues: ParseIssue[] = [];
  const slug = makeSlugger();
  let buf: string[] = [];

  const target = () => (stack.length ? stack[stack.length - 1].children : root);
  const flush = () => {
    const text = buf.join("\n");
    buf = [];
    if (text.trim()) target().push({ type: "md", text });
  };

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const fence = FENCE_RE.exec(line);
    if (fence) {
      const indent = fence[1];
      const marker = fence[2];
      const info = fence[3] ?? "";
      const body: string[] = [];
      let j = i + 1;
      let closed = false;
      const closeRe = new RegExp(`^\\s*${marker[0] === "`" ? "`" : "~"}{${marker.length},}\\s*$`);
      for (; j < lines.length; j++) {
        if (closeRe.test(lines[j])) { closed = true; break; }
        body.push(lines[j]);
      }
      if (!closed) issues.push({ line: i + 1, message: "code fence is not closed" });
      if (indent.length === 0) {
        flush();
        const { lang, title } = parseFenceInfo(info);
        const b: Block = { type: "code", lang, info: info.trim(), code: body.join("\n") };
        if (title) b.title = title;
        target().push(b);
      } else {
        buf.push(line, ...body);
        if (closed) buf.push(lines[j]);
      }
      i = closed ? j : lines.length;
      continue;
    }
    if (CLOSE_RE.test(line)) {
      flush();
      if (!stack.length) issues.push({ line: i + 1, message: "':::' closes a block that was never opened" });
      else stack.pop();
      continue;
    }
    const open = OPEN_RE.exec(line);
    if (open) {
      flush();
      const name = open[1].toLowerCase();
      const rest = (open[2] ?? "").trim();
      let block: Container;
      if ((LEVELS as string[]).includes(name)) {
        if (stack.some((c) => c.type === "level")) issues.push({ line: i + 1, message: `level block '${name}' inside another level block` });
        block = { type: "level", level: name as Level, children: [] };
      } else {
        const kind = (CALLOUT_KINDS as readonly string[]).includes(name) ? (name as CalloutKind) : "note";
        if (kind === "note") issues.push({ line: i + 1, message: `unknown block kind '${name}'` });
        block = { type: "callout", kind, title: rest, children: [] };
      }
      if (stack.length >= 2) issues.push({ line: i + 1, message: "blocks are nested more than 2 levels deep" });
      target().push(block);
      stack.push(block);
      continue;
    }
    const dir = DIRECTIVE_RE.exec(line.trim());
    if (dir) {
      flush();
      const id = dir[2].trim();
      if (dir[1] === "diagram") target().push({ type: "diagram", id });
      else target().push({ type: "widget", id, config: parseConfig(dir[3]) });
      continue;
    }
    const h = HEADING_RE.exec(line);
    if (h) {
      flush();
      const text = h[2];
      target().push({ type: "heading", depth: h[1].length, text, id: slug(text) });
      continue;
    }
    buf.push(line);
  }
  flush();
  if (stack.length) issues.push({ line: lines.length, message: `${stack.length} block(s) not closed with ':::'` });
  return { blocks: root, issues };
}

/** A top-level `##` section with the blocks under it. */
export interface Section {
  heading: Extract<Block, { type: "heading" }> | null;
  blocks: Block[];
}

export function sectionize(blocks: Block[]): Section[] {
  const out: Section[] = [{ heading: null, blocks: [] }];
  for (const b of blocks) {
    if (b.type === "heading" && b.depth <= 2) out.push({ heading: b, blocks: [] });
    else out[out.length - 1].blocks.push(b);
  }
  return out.filter((s) => s.heading || s.blocks.length);
}

/** Headings for the "On this page" rail, with the level they belong to (null = all levels). */
export interface TocEntry { id: string; text: string; depth: number; level: Level | null }

export function collectToc(blocks: Block[], level: Level | null = null, out: TocEntry[] = []): TocEntry[] {
  for (const b of blocks) {
    if (b.type === "heading" && b.depth >= 2 && b.depth <= 3) out.push({ id: b.id, text: stripInline(b.text), depth: b.depth, level });
    else if (b.type === "level") collectToc(b.children, b.level, out);
    else if (b.type === "callout") collectToc(b.children, level, out);
  }
  return out;
}

/** Remove inline Markdown marks for plain text. */
export function stripInline(s: string): string {
  return s
    .replace(/!\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/`([^`]*)`/g, "$1")
    .replace(/\*\*([^*]+)\*\*/g, "$1")
    .replace(/__([^_]+)__/g, "$1")
    .replace(/(^|\W)\*([^*\n]+)\*(?=\W|$)/g, "$1$2")
    .replace(/<[^>]+>/g, "");
}

/** Plain text of Markdown (for search and word counts). */
export function mdToText(md: string): string {
  return stripInline(
    md
      .split("\n")
      .filter((l) => !/^\s*\|?\s*:?-{3,}/.test(l))
      .map((l) => l.replace(/^\s*(?:[-*+]|\d+\.)\s+/, "").replace(/^\s*>\s?/, "").replace(/\|/g, " "))
      .join(" "),
  ).replace(/\s+/g, " ").trim();
}

export function blocksText(blocks: Block[]): string {
  const parts: string[] = [];
  for (const b of blocks) {
    if (b.type === "md") parts.push(mdToText(b.text));
    else if (b.type === "heading") parts.push(stripInline(b.text));
    else if (b.type === "level") parts.push(blocksText(b.children));
    else if (b.type === "callout") parts.push(b.title, blocksText(b.children));
    else if (b.type === "code" && !/run$/.test(b.lang)) parts.push(b.code.slice(0, 400));
  }
  return parts.filter(Boolean).join(" ");
}

/** Search sections: one per `##` heading, text of all levels. */
export function searchSections(blocks: Block[]): { id: string; title: string; text: string }[] {
  return sectionize(blocks)
    .filter((s) => s.heading)
    .map((s) => ({ id: s.heading!.id, title: stripInline(s.heading!.text), text: blocksText(s.blocks) }));
}

/** Bullet items of a Markdown list (first-level only). */
export function listItems(blocks: Block[]): string[] {
  const items: string[] = [];
  for (const b of blocks) {
    if (b.type !== "md") continue;
    for (const line of b.text.split("\n")) {
      const m = /^(?:[-*+]|\d+\.)\s+(.*)$/.exec(line);
      if (m) items.push(m[1].trim());
      else if (/^\s{2,}\S/.test(line) && items.length) items[items.length - 1] += " " + line.trim();
    }
  }
  return items;
}

/** Ids of every diagram and widget used (for validation and lookups). */
export function collectDirectives(blocks: Block[], out = { diagrams: [] as string[], widgets: [] as string[] }) {
  for (const b of blocks) {
    if (b.type === "diagram") out.diagrams.push(b.id);
    else if (b.type === "widget") out.widgets.push(b.id);
    else if (b.type === "level" || b.type === "callout") collectDirectives(b.children, out);
  }
  return out;
}

export function filterLevel(blocks: Block[], level: Level | "all"): Block[] {
  if (level === "all") return blocks;
  return blocks.filter((b) => b.type !== "level" || b.level === level);
}

const ENTITIES: Record<string, string> = { "&amp;": "&", "&lt;": "<", "&gt;": ">", "&quot;": '"', "&#39;": "'", "&#x27;": "'" };
export function decodeEntities(s: string): string {
  return s.replace(/&(?:amp|lt|gt|quot|#39|#x27);/g, (m) => ENTITIES[m] ?? m);
}
