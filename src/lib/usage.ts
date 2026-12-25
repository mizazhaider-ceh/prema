/** Where diagrams, widgets, instructions and APIs are used across the content. Built once, on demand. */
import { LESSONS, TOOLS, lessonDoc, toolDoc, type Lesson } from "./content";
import { collectDirectives } from "./markdown";

interface UsageIndex { widgets: Map<string, string[]>; diagrams: Map<string, string[]>; toolWidgets: Map<string, string[]> }
let usage: UsageIndex | null = null;

function build(): UsageIndex {
  const widgets = new Map<string, string[]>();
  const diagrams = new Map<string, string[]>();
  const toolWidgets = new Map<string, string[]>();
  const add = (m: Map<string, string[]>, k: string, v: string) => {
    const a = m.get(k) ?? [];
    if (!a.includes(v)) a.push(v);
    m.set(k, a);
  };
  for (const l of LESSONS) {
    const d = collectDirectives(lessonDoc(l).blocks);
    d.widgets.forEach((w) => add(widgets, w, l.id));
    d.diagrams.forEach((g) => add(diagrams, g, l.id));
  }
  for (const t of TOOLS) {
    const d = collectDirectives(toolDoc(t).blocks);
    d.widgets.forEach((w) => add(toolWidgets, w, t.id));
  }
  return { widgets, diagrams, toolWidgets };
}

function idx(): UsageIndex { return (usage ??= build()); }

/** Lesson ids that embed a widget. */
export const lessonsUsingWidget = (id: string): string[] => idx().widgets.get(id) ?? [];
/** Lesson ids that show a diagram. */
export const lessonsUsingDiagram = (id: string): string[] => idx().diagrams.get(id) ?? [];
/** Tool ids whose guide embeds a widget. */
export const toolsUsingWidget = (id: string): string[] => idx().toolWidgets.get(id) ?? [];
/** Every widget id used anywhere in lessons. */
export const usedWidgetIds = (): string[] => [...idx().widgets.keys()].sort();

const codeCache = new Map<string, string>();
/** Only the code of a lesson: inline `code` and fenced blocks, lower-cased. */
export function lessonCode(l: Lesson): string {
  let c = codeCache.get(l.id);
  if (c === undefined) {
    const parts: string[] = [];
    const fences = /^\s*(```|~~~)[^\n]*\n([\s\S]*?)^\s*\1\s*$/gm;
    let rest = l.body.replace(fences, (_m, _f, body: string) => { parts.push(body); return " "; });
    rest.replace(/`([^`\n]+)`/g, (_m, s: string) => { parts.push(s); return ""; });
    c = parts.join("\n").toLowerCase();
    codeCache.set(l.id, c);
  }
  return c;
}

/** Lessons whose code (not prose) uses a word, e.g. an instruction mnemonic. */
export function lessonsWithCodeWord(word: string): Lesson[] {
  const esc = word.toLowerCase().replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const re = new RegExp(`(^|[^a-z0-9_.])${esc}(?![a-z0-9_])`, "m");
  return LESSONS.filter((l) => re.test(lessonCode(l)));
}
