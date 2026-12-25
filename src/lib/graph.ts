/** Knowledge graph: everything tagged with a concept, plus related concepts. Built once, on demand. */
import { GLOSSARY, LESSONS, QUESTIONS, TOOLS, type GlossaryEntry } from "./content";
import { DIAGRAMS } from "../diagrams";
import { LABS } from "../labs";
import { API_KB, type ApiInfo, type CapabilityCategory } from "../engine/pe/capabilities";
import { INSTRUCTIONS, type InstructionRef } from "../content/reference/instructions";
import { humanize } from "./tracks";

/** API capability categories mapped to concept ids. */
export const CATEGORY_CONCEPTS: Record<CapabilityCategory, string[]> = {
  file: ["file-system"],
  registry: ["registry"],
  process: ["process", "thread"],
  injection: ["injection"],
  network: ["network", "dns"],
  download: ["downloader"],
  persistence: ["persistence"],
  service: ["service"],
  crypto: ["crypto"],
  "input-capture": ["keylogging"],
  "screen-capture": ["spyware"],
  "anti-debug": ["anti-debugging"],
  "anti-vm": ["vm-detection"],
  "dynamic-loading": ["dynamic-linking", "dynamic-resolution"],
  privilege: ["privileges"],
  discovery: ["discovery"],
  execution: ["process"],
  memory: ["virtual-memory"],
  sync: ["mutex"],
  clipboard: ["spyware"],
  gui: ["gui"],
};

export const apiConcepts = (a: ApiInfo): string[] =>
  [...new Set([...a.categories.flatMap((c) => CATEGORY_CONCEPTS[c] ?? []), "windows-api", "import"])];

export interface ConceptNode {
  id: string;
  title: string;
  def?: string;
  lessons: string[];
  terms: GlossaryEntry[];
  questions: string[];
  labs: string[];
  diagrams: string[];
  instructions: InstructionRef[];
  apis: ApiInfo[];
  tools: string[];
  related: { id: string; weight: number }[];
}

const UPPER = new Set(["eax", "ebx", "ecx", "edx", "esi", "edi", "esp", "ebp", "eip", "eflags", "zf", "cf", "sf", "of", "rva", "va", "iat", "peb", "teb", "pid", "dll", "aslr", "dep", "md5", "sha256", "ioc", "edr", "dns", "cpu", "alu", "upx", "tls", "api"]);

let MNEMONICS: Set<string> | null = null;
/** Mnemonics that are also plain English words in concept ids ("add-and-sub", "loop"). */
const PLAIN_WORDS = new Set(["and", "or", "not", "loop", "int", "in", "out", "leave", "lock"]);
/** Words written in capitals in concept titles: register names, acronyms and instruction mnemonics. */
function isUpper(w: string): boolean {
  if (UPPER.has(w)) return true;
  if (!MNEMONICS) MNEMONICS = new Set(INSTRUCTIONS.map((i) => i.mnemonic.toLowerCase()).filter((m) => !PLAIN_WORDS.has(m)));
  return MNEMONICS.has(w);
}

export function conceptTitle(id: string, term?: GlossaryEntry): string {
  if (term) return term.term;
  if (isUpper(id)) return id.toUpperCase();
  const parts = id.split("-").map((p) => (isUpper(p) ? p.toUpperCase() : p));
  const s = parts.join(" ");
  return s.charAt(0).toUpperCase() + s.slice(1);
}

let cache: Map<string, ConceptNode> | null = null;

export function buildGraph(): Map<string, ConceptNode> {
  if (cache) return cache;
  const nodes = new Map<string, ConceptNode>();
  const get = (id: string): ConceptNode => {
    let n = nodes.get(id);
    if (!n) {
      n = { id, title: "", lessons: [], terms: [], questions: [], labs: [], diagrams: [], instructions: [], apis: [], tools: [], related: [] };
      nodes.set(id, n);
    }
    return n;
  };
  const co = new Map<string, Map<string, number>>();
  const link = (ids: string[], w = 1) => {
    const u = [...new Set(ids)];
    for (const a of u) for (const b of u) if (a !== b) {
      const m = co.get(a) ?? new Map<string, number>();
      m.set(b, (m.get(b) ?? 0) + w);
      co.set(a, m);
    }
  };

  const toolCount = new Map<string, Map<string, number>>();
  for (const l of LESSONS) {
    for (const c of l.concepts) {
      get(c).lessons.push(l.id);
      const tm = toolCount.get(c) ?? new Map<string, number>();
      for (const t of l.tools) tm.set(t, (tm.get(t) ?? 0) + 1);
      toolCount.set(c, tm);
    }
    link(l.concepts, 2);
  }
  for (const g of GLOSSARY) { for (const c of g.concepts) get(c).terms.push(g); link(g.concepts); }
  for (const q of QUESTIONS) { for (const t of q.tags) get(t).questions.push(q.id); link(q.tags); }
  for (const lab of Object.values(LABS)) { for (const c of lab.concepts ?? []) get(c).labs.push(lab.id); link(lab.concepts ?? []); }
  for (const d of Object.values(DIAGRAMS)) { for (const c of d.concepts ?? []) get(c).diagrams.push(d.id); link(d.concepts ?? []); }
  for (const i of INSTRUCTIONS) { for (const c of i.concepts) get(c).instructions.push(i); link(i.concepts); }
  for (const a of Object.values(API_KB)) for (const c of apiConcepts(a)) get(c).apis.push(a);
  const toolIds = new Set(TOOLS.map((t) => t.id));

  for (const n of nodes.values()) {
    const term = n.terms.find((t) => t.concepts[0] === n.id) ?? n.terms.find((t) => t.term.toLowerCase().replace(/[^a-z0-9]+/g, "-") === n.id);
    n.title = conceptTitle(n.id, term);
    n.def = term?.def ?? n.terms[0]?.def;
    const tm = toolCount.get(n.id);
    const tools = tm ? [...tm.entries()].sort((a, b) => b[1] - a[1]).map(([t]) => t).filter((t) => toolIds.has(t)) : [];
    if (toolIds.has(n.id)) tools.unshift(n.id);
    n.tools = [...new Set(tools)].slice(0, 6);
    n.related = [...(co.get(n.id) ?? new Map()).entries()]
      .filter(([id]) => nodes.has(id))
      .sort((a, b) => b[1] - a[1])
      .slice(0, 14)
      .map(([id, weight]) => ({ id, weight }));
    n.apis.sort((a, b) => ({ high: 0, medium: 1, low: 2 }[a.interest] - { high: 0, medium: 1, low: 2 }[b.interest]) || a.name.localeCompare(b.name));
  }
  cache = nodes;
  return nodes;
}

export function getConcept(id: string): ConceptNode | undefined {
  return buildGraph().get(id);
}

export function allConcepts(): ConceptNode[] {
  return [...buildGraph().values()].sort((a, b) => a.title.localeCompare(b.title));
}

export function conceptLabel(id: string): string {
  return buildGraph().get(id)?.title ?? humanize(id);
}

/** Lessons whose text mentions a word (whole word, case-insensitive). */
export function lessonsMentioning(word: string, exclude: string[] = [], apiSuffix = false): string[] {
  const esc = word.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const re = new RegExp(`(^|[^A-Za-z0-9_])${esc}${apiSuffix ? "[AW]?" : ""}(?![A-Za-z0-9_])`, apiSuffix ? "" : "i");
  return LESSONS.filter((l) => !exclude.includes(l.id) && re.test(l.body)).map((l) => l.id);
}
