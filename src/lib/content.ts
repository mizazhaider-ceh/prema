/** All learning content, loaded at build time from src/content. Parsing is memoised. */
import { parseFrontMatter, parseList } from "./frontmatter";
import { parseLesson, type ParsedDoc } from "./markdown";
import { TRACKS, trackMeta } from "./tracks";
import glossaryRaw from "../content/glossary.json";

const lessonFiles = import.meta.glob("../content/lessons/**/*.md", { query: "?raw", import: "default", eager: true }) as Record<string, string>;
const toolFiles = import.meta.glob("../content/tools/*.md", { query: "?raw", import: "default", eager: true }) as Record<string, string>;
const questionFiles = import.meta.glob("../content/questions/*.json", { import: "default", eager: true }) as Record<string, unknown>;

export interface Lesson {
  id: string;
  title: string;
  track: string;
  order: number;
  minutes: number;
  summary: string;
  prereqs: string[];
  concepts: string[];
  tools: string[];
  labs: string[];
  body: string;
  path: string;
  /** position in the full learning order, 0-based */
  index: number;
}

export interface ToolGuide {
  id: string;
  name: string;
  category: string;
  platform: string;
  license: string;
  website: string;
  docs: string;
  summary: string;
  lessons: string[];
  labs: string[];
  body: string;
}

export interface Question {
  id: string;
  lesson: string;
  tags: string[];
  type: "mcq" | "multi" | "input";
  prompt: string;
  code?: string;
  options?: string[];
  answer?: number | number[];
  why?: string[];
  accept?: string[];
  format?: "hex" | "number" | "text";
  explain?: string;
  /** file the question came from, e.g. "static" */
  file: string;
}

export interface GlossaryEntry {
  term: string;
  aka: string[];
  def: string;
  concepts: string[];
  lessons: string[];
}

function num(v: string | undefined, d: number) {
  const n = Number(v);
  return Number.isFinite(n) ? n : d;
}

function buildLessons(): Lesson[] {
  const list: Lesson[] = [];
  for (const [path, src] of Object.entries(lessonFiles)) {
    const { data, body } = parseFrontMatter(src);
    const folder = path.split("/").slice(-2, -1)[0];
    const file = path.split("/").pop()!.replace(/\.md$/, "");
    list.push({
      id: data.id || file.replace(/^\d+-/, ""),
      title: data.title || file,
      track: data.track || folder,
      order: num(data.order, 99),
      minutes: num(data.minutes, 20),
      summary: data.summary || "",
      prereqs: parseList(data.prereqs),
      concepts: parseList(data.concepts),
      tools: parseList(data.tools),
      labs: parseList(data.labs),
      body,
      path,
      index: 0,
    });
  }
  list.sort((a, b) => trackMeta(a.track).order - trackMeta(b.track).order || a.order - b.order || a.id.localeCompare(b.id));
  list.forEach((l, i) => (l.index = i));
  return list;
}

function buildTools(): ToolGuide[] {
  const list: ToolGuide[] = [];
  for (const [path, src] of Object.entries(toolFiles)) {
    const { data, body } = parseFrontMatter(src);
    const file = path.split("/").pop()!.replace(/\.md$/, "");
    list.push({
      id: data.id || file,
      name: data.name || file,
      category: data.category || "static",
      platform: data.platform || "",
      license: data.license || "",
      website: data.website || "",
      docs: data.docs || "",
      summary: data.summary || "",
      lessons: parseList(data.lessons),
      labs: parseList(data.labs),
      body,
    });
  }
  return list.sort((a, b) => a.name.localeCompare(b.name));
}

function buildQuestions(): Question[] {
  const out: Question[] = [];
  for (const [path, mod] of Object.entries(questionFiles)) {
    const file = path.split("/").pop()!.replace(/\.json$/, "");
    if (!Array.isArray(mod)) continue;
    for (const q of mod as Question[]) {
      if (!q || typeof q !== "object" || !q.id) continue;
      out.push({ ...q, tags: Array.isArray(q.tags) ? q.tags : [], file });
    }
  }
  return out;
}

export const LESSONS: Lesson[] = buildLessons();
export const LESSON_BY_ID: Record<string, Lesson> = Object.fromEntries(LESSONS.map((l) => [l.id, l]));
export const TOOLS: ToolGuide[] = buildTools();
export const TOOL_BY_ID: Record<string, ToolGuide> = Object.fromEntries(TOOLS.map((t) => [t.id, t]));
export const QUESTIONS: Question[] = buildQuestions();
export const QUESTION_BY_ID: Record<string, Question> = Object.fromEntries(QUESTIONS.map((q) => [q.id, q]));
export const GLOSSARY: GlossaryEntry[] = (glossaryRaw as GlossaryEntry[])
  .map((g) => ({ term: g.term, aka: g.aka ?? [], def: g.def ?? "", concepts: g.concepts ?? [], lessons: g.lessons ?? [] }))
  .sort((a, b) => a.term.localeCompare(b.term, undefined, { sensitivity: "base" }));

/** Lower-cased term or alias -> glossary entry. */
export const TERM_INDEX: Map<string, GlossaryEntry> = (() => {
  const m = new Map<string, GlossaryEntry>();
  for (const g of GLOSSARY) {
    const keys = [g.term, ...g.aka];
    for (const k of keys) {
      const key = k.trim().toLowerCase();
      if (key && !m.has(key)) m.set(key, g);
    }
  }
  return m;
})();

export function termSlug(term: string): string {
  return term.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
}

export function lessonsOfTrack(track: string): Lesson[] {
  return LESSONS.filter((l) => l.track === track);
}

export function questionsForLesson(id: string): Question[] {
  return QUESTIONS.filter((q) => q.lesson === id);
}

export function questionsForTool(id: string): Question[] {
  return QUESTIONS.filter((q) => q.lesson === `tool:${id}`);
}

const parsedCache = new Map<string, ParsedDoc>();
/** Parsed blocks of a lesson or tool body (cached). */
export function parsedBody(key: string, body: string): ParsedDoc {
  let p = parsedCache.get(key);
  if (!p) { p = parseLesson(body); parsedCache.set(key, p); }
  return p;
}
export const lessonDoc = (l: Lesson) => parsedBody("lesson:" + l.id, l.body);
export const toolDoc = (t: ToolGuide) => parsedBody("tool:" + t.id, t.body);

export function nextLesson(id: string): Lesson | undefined {
  const l = LESSON_BY_ID[id];
  return l ? LESSONS[l.index + 1] : undefined;
}
export function prevLesson(id: string): Lesson | undefined {
  const l = LESSON_BY_ID[id];
  return l && l.index > 0 ? LESSONS[l.index - 1] : undefined;
}

export const TRACK_IDS = TRACKS.map((t) => t.id);

/** Lab ids planned in the content guide. The labs registry fills them in. */
export const PLANNED_LABS = [
  "lab-hex-ascii", "lab-magic-bytes", "lab-hashing", "lab-strings", "lab-pointers", "lab-arrays", "lab-pe-headers",
  "lab-pe-sections", "lab-rva", "lab-imports", "lab-registers", "lab-stack-frames", "lab-flags-branches", "lab-cfg",
  "lab-debugger-password", "lab-debugger-calls", "lab-procmon", "lab-regshot", "lab-network", "lab-dll-flip",
  "lab-patch-jump", "lab-triage-report",
];

/** Lessons that list a lab in their front matter. */
export function lessonsForLab(labId: string): Lesson[] {
  return LESSONS.filter((l) => l.labs.includes(labId));
}

export function lessonsForTool(toolId: string): Lesson[] {
  const t = TOOL_BY_ID[toolId];
  const ids = new Set([...(t?.lessons ?? []), ...LESSONS.filter((l) => l.tools.includes(toolId)).map((l) => l.id)]);
  return LESSONS.filter((l) => ids.has(l.id));
}

export const COUNTS = {
  lessons: LESSONS.length,
  tools: TOOLS.length,
  questions: QUESTIONS.length,
  terms: GLOSSARY.length,
  minutes: LESSONS.reduce((s, l) => s + l.minutes, 0),
};
