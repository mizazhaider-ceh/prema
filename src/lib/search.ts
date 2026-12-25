/** Site search with MiniSearch. The index is built lazily, the first time search is used. */
import MiniSearch, { type SearchResult } from "minisearch";
import { GLOSSARY, LESSONS, TOOLS, lessonDoc, toolDoc, termSlug } from "./content";
import { blocksText, searchSections } from "./markdown";
import { WIDGETS } from "../widgets";
import { DIAGRAMS } from "../diagrams";
import { LABS } from "../labs";
import { API_KB, CATEGORY_LABELS } from "../engine/pe/capabilities";
import { INSTRUCTIONS, INSTRUCTION_BY_MNEMONIC } from "../content/reference/instructions";
import { allConcepts } from "./graph";
import { trackMeta } from "./tracks";

export type DocType = "concept" | "api" | "instruction" | "lesson" | "tool" | "term" | "widget" | "diagram" | "lab";

export const TYPE_LABELS: Record<DocType, string> = {
  concept: "Concepts",
  api: "Windows APIs",
  instruction: "Instructions",
  lesson: "Lessons",
  tool: "Tools",
  term: "Glossary",
  widget: "Workbench",
  diagram: "Diagrams",
  lab: "Labs",
};
export const TYPE_ORDER: DocType[] = ["concept", "api", "instruction", "lesson", "tool", "term", "lab", "widget", "diagram"];

export interface SearchDoc {
  id: string;
  type: DocType;
  title: string;
  heading: string;
  keywords: string;
  text: string;
  url: string;
  /** extra line under the title, e.g. the track */
  meta: string;
}

export function buildDocs(): SearchDoc[] {
  const docs: SearchDoc[] = [];
  for (const l of LESSONS) {
    const t = trackMeta(l.track).title;
    docs.push({ id: `lesson:${l.id}`, type: "lesson", title: l.title, heading: "", keywords: [l.id, ...l.concepts].join(" "), text: l.summary, url: `#/lesson/${l.id}`, meta: t });
    for (const s of searchSections(lessonDoc(l).blocks)) {
      docs.push({ id: `lesson:${l.id}#${s.id}`, type: "lesson", title: l.title, heading: s.title, keywords: "", text: s.text, url: `#/lesson/${l.id}?at=${s.id}`, meta: t });
    }
  }
  for (const t of TOOLS) {
    docs.push({ id: `tool:${t.id}`, type: "tool", title: t.name, heading: "", keywords: `${t.id} ${t.category}`, text: `${t.summary} ${blocksText(toolDoc(t).blocks)}`, url: `#/tools/${t.id}`, meta: `${t.platform}` });
  }
  for (const g of GLOSSARY) {
    docs.push({ id: `term:${termSlug(g.term)}`, type: "term", title: g.term, heading: "", keywords: g.aka.join(" "), text: g.def, url: g.concepts[0] ? `#/concept/${g.concepts[0]}` : `#/reference?tab=glossary&q=${encodeURIComponent(g.term)}`, meta: g.aka.length ? `Also: ${g.aka.join(", ")}` : "Glossary" });
  }
  for (const w of Object.values(WIDGETS)) {
    docs.push({ id: `widget:${w.id}`, type: "widget", title: w.title, heading: "", keywords: (w.keywords ?? []).join(" ") + " " + w.id, text: w.description, url: `#/workbench/${w.id}`, meta: trackMeta(w.track).title });
  }
  for (const d of Object.values(DIAGRAMS)) {
    docs.push({ id: `diagram:${d.id}`, type: "diagram", title: d.title, heading: "", keywords: (d.concepts ?? []).join(" "), text: `${d.caption ?? ""} ${d.alt}`, url: d.concepts?.[0] ? `#/concept/${d.concepts[0]}` : `#/search?q=${encodeURIComponent(d.title)}`, meta: "Diagram" });
  }
  for (const lab of Object.values(LABS)) {
    docs.push({ id: `lab:${lab.id}`, type: "lab", title: lab.title, heading: "", keywords: lab.concepts.join(" "), text: lab.summary, url: `#/labs/${lab.id}`, meta: `${lab.level} lab` });
  }
  for (const a of Object.values(API_KB)) {
    docs.push({ id: `api:${a.name}`, type: "api", title: a.name, heading: "", keywords: `${a.name}A ${a.name}W ${a.dll} ${a.categories.join(" ")}`, text: `${a.description} ${a.categories.map((c) => CATEGORY_LABELS[c]).join(", ")}. ${a.whyCare}`, url: `#/api/${a.name}`, meta: a.dll });
  }
  for (const i of INSTRUCTIONS) {
    docs.push({ id: `instruction:${i.mnemonic}`, type: "instruction", title: i.mnemonic.toUpperCase(), heading: i.name, keywords: [i.mnemonic, ...(i.aliases ?? [])].join(" "), text: `${i.what} ${i.flags}`, url: `#/instruction/${i.mnemonic}`, meta: i.name });
  }
  // a concept with the same name as an API or an instruction is folded into that page
  const apiLower = new Map(Object.values(API_KB).map((a) => [a.name.toLowerCase(), a.name]));
  const insLower = new Set(INSTRUCTIONS.flatMap((i) => [i.mnemonic, ...(i.aliases ?? [])]));
  for (const c of allConcepts()) {
    const twin = apiLower.has(c.id) ? `api:${apiLower.get(c.id)}` : insLower.has(c.id) ? `instruction:${INSTRUCTION_BY_MNEMONIC[c.id].mnemonic}` : null;
    if (twin) {
      const d = docs.find((x) => x.id === twin);
      if (d) { d.keywords += " " + c.id; continue; }
    }
    docs.push({ id: `concept:${c.id}`, type: "concept", title: c.title, heading: "", keywords: c.id.replace(/-/g, " "), text: c.def ?? "", url: `#/concept/${c.id}`, meta: `${c.lessons.length} ${c.lessons.length === 1 ? "lesson" : "lessons"}, ${c.questions.length} ${c.questions.length === 1 ? "question" : "questions"}` });
  }
  return docs;
}

let index: MiniSearch<SearchDoc> | null = null;
let docMap: Map<string, SearchDoc> | null = null;

export function getIndex(): MiniSearch<SearchDoc> {
  if (index) return index;
  const docs = buildDocs();
  docMap = new Map(docs.map((d) => [d.id, d]));
  const ms = new MiniSearch<SearchDoc>({
    fields: ["title", "heading", "keywords", "text"],
    storeFields: ["id"],
    processTerm: (t) => t.toLowerCase(),
    searchOptions: {
      boost: { title: 5, keywords: 3, heading: 2, text: 1 },
      prefix: (term) => term.length >= 2,
      fuzzy: (term) => (term.length >= 5 ? 0.2 : false),
    },
  });
  ms.addAll(docs);
  index = ms;
  return ms;
}

const TYPE_BOOST: Record<DocType, number> = { concept: 1.6, api: 1.5, instruction: 1.4, tool: 1.4, term: 1.2, lesson: 1, lab: 1.1, widget: 1.1, diagram: 0.8 };

export interface Hit { doc: SearchDoc; score: number; terms: string[] }

export function search(query: string, limit = 60): Hit[] {
  const q = query.trim();
  if (!q) return [];
  const ms = getIndex();
  let res: SearchResult[] = ms.search(q, { combineWith: "AND" });
  if (res.length < 3) {
    const extra = ms.search(q, { combineWith: "OR" });
    const seen = new Set(res.map((r) => r.id));
    res = [...res, ...extra.filter((r) => !seen.has(r.id)).map((r) => ({ ...r, score: r.score * 0.5 }))];
  }
  const lower = q.toLowerCase();
  const hits = res.map((r) => {
    const doc = docMap!.get(r.id as string)!;
    let score = r.score * TYPE_BOOST[doc.type];
    if (doc.title.toLowerCase() === lower) score *= 3;
    else if (doc.title.toLowerCase().startsWith(lower)) score *= 1.5;
    return { doc, score, terms: r.terms };
  });
  hits.sort((a, b) => b.score - a.score);
  return hits.slice(0, limit);
}

export function groupHits(hits: Hit[], perGroup = 6): { type: DocType; hits: Hit[]; total: number }[] {
  const by = new Map<DocType, Hit[]>();
  for (const h of hits) {
    const a = by.get(h.doc.type) ?? [];
    a.push(h);
    by.set(h.doc.type, a);
  }
  // group order follows the best hit, with the fixed order as a tie breaker
  return [...by.entries()]
    .map(([type, hs]) => ({ type, hits: hs.slice(0, perGroup), total: hs.length, best: hs[0].score }))
    .sort((a, b) => b.best - a.best || TYPE_ORDER.indexOf(a.type) - TYPE_ORDER.indexOf(b.type))
    .map(({ type, hits, total }) => ({ type, hits, total }));
}

export interface SnippetPart { text: string; hit: boolean }

/** A short piece of text around the first matched term, split into highlighted parts. */
export function snippet(text: string, terms: string[], size = 150): SnippetPart[] {
  if (!text) return [];
  const words = [...new Set(terms.filter((t) => t.length > 1))].sort((a, b) => b.length - a.length);
  if (!words.length) return [{ text: text.slice(0, size) + (text.length > size ? "..." : ""), hit: false }];
  const re = new RegExp(words.map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|"), "gi");
  const first = text.search(re);
  let start = Math.max(0, (first < 0 ? 0 : first) - 50);
  if (start > 0) { const sp = text.indexOf(" ", start); if (sp > 0 && sp < start + 20) start = sp + 1; }
  const end = Math.min(text.length, start + size);
  const piece = (start > 0 ? "..." : "") + text.slice(start, end) + (end < text.length ? "..." : "");
  const parts: SnippetPart[] = [];
  let last = 0;
  for (const m of piece.matchAll(re)) {
    const i = m.index ?? 0;
    if (i > last) parts.push({ text: piece.slice(last, i), hit: false });
    parts.push({ text: m[0], hit: true });
    last = i + m[0].length;
  }
  if (last < piece.length) parts.push({ text: piece.slice(last), hit: false });
  return parts;
}

export function resetSearchIndex() { index = null; docMap = null; }
