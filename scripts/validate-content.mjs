#!/usr/bin/env node
// MIHx01 content validator. Checks lessons, tool guides, questions and the glossary.
// Reports problems; never edits content. Exit code 1 when there are errors.
//
//   node scripts/validate-content.mjs            all checks
//   node scripts/validate-content.mjs --quiet    errors only
import { readFileSync, readdirSync, statSync, existsSync } from "node:fs";
import { join, relative, basename, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const CONTENT = join(ROOT, "src", "content");
const GUIDE = join(ROOT, "docs", "CONTENT-GUIDE.md");
const QUIET = process.argv.includes("--quiet");

const errors = [];
const warnings = [];
const rel = (p) => relative(ROOT, p);
const err = (file, line, msg) => errors.push({ file: rel(file), line, msg });
const warn = (file, line, msg) => warnings.push({ file: rel(file), line, msg });

// ---------------------------------------------------------------- guide lists
const guide = existsSync(GUIDE) ? readFileSync(GUIDE, "utf8") : "";
function guideSection(n) {
  const re = new RegExp(`^## ${n}\\.[^\\n]*\\n([\\s\\S]*?)(?=^## \\d+\\.|$(?![\\s\\S]))`, "m");
  return re.exec(guide)?.[1] ?? "";
}
const DIAGRAM_IDS = new Set(guideSection(6).replace(/```[\s\S]*?```/g, "").split(/[\s,]+/).map((s) => s.trim()).filter((s) => /^[a-z0-9][a-z0-9-]*$/.test(s)));
const WIDGET_IDS = new Set([...guideSection(7).matchAll(/^- `([a-z0-9-]+)`/gm)].map((m) => m[1]));
const LESSON_IDS_PLANNED = new Set(guideSection(8).replace(/^[a-z-]+:/gm, " ").split(/[\s,]+/).filter((s) => /^[a-z0-9][a-z0-9-]*$/.test(s)));
const TOOL_IDS_PLANNED = new Set(guideSection(10).split(/[\s,]+/).filter((s) => /^[a-z0-9][a-z0-9-]*$/.test(s)));
const LAB_IDS = new Set(guideSection(11).split(/[\s,]+/).filter((s) => /^lab-[a-z0-9-]+$/.test(s)));
const TRACKS = ["foundations", "memory", "windows", "static", "assembly", "advanced-static", "dynamic", "debugging", "malware"];
if (!DIAGRAM_IDS.size || !WIDGET_IDS.size) err(GUIDE, 0, "could not read the diagram or widget id lists from the content guide (sections 6 and 7)");

// ---------------------------------------------------------------- banned words
// Whole words, any case. Plural "s" is also caught for single words.
// The private list of source names lives in internal/banned-words.json, which is kept out of the repository.
// Without it, only the generic checks below run.
const BANNED_PATH = join(ROOT, "internal", "banned-words.json");
const PRIVATE = existsSync(BANNED_PATH) ? JSON.parse(readFileSync(BANNED_PATH, "utf8")) : { words: [], files: [], phrases: [] };
if (!existsSync(BANNED_PATH)) console.log("Note: internal/banned-words.json not found, so the private name check is skipped.");
const BANNED_WORDS = PRIVATE.words || [];
const BANNED_FILES = (PRIVATE.files || []).filter((f) => f !== "Spy.exe");
const BANNED_PHRASES = (PRIVATE.phrases || []).map((p) => new RegExp(`\\b${p.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`, "i"));
const WARN_PHRASES = [/\bthe course\b/i, /\bthe slides\b/i, /\byour teacher\b/i];
const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const NEVER = /(?!x)x/g;
const WORD_RE = BANNED_WORDS.length ? new RegExp(`(?<![A-Za-z0-9_])(?:${BANNED_WORDS.map(esc).join("|")})s?(?![A-Za-z0-9_])`, "gi") : NEVER;
const FILE_RE = BANNED_FILES.length ? new RegExp(`(?<![A-Za-z0-9_])(?:${BANNED_FILES.map(esc).join("|")})(?![A-Za-z0-9_])`, "gi") : NEVER;
// "Spy.exe" only when no letter comes right before it (so "NotSpy.exe" is fine)
const SPY_RE = (PRIVATE.files || []).includes("Spy.exe") ? /(?<![A-Za-z])Spy\.exe(?![A-Za-z0-9_])/gi : NEVER;
const EMOJI_RE = /[\u{1F300}-\u{1FAFF}]|\u{2705}|\u{274C}|\u{2728}/u;
const RESERVED_IP = /^(?:198\.51\.100|203\.0\.113|192\.0\.2|127\.|10\.|192\.168\.|172\.(?:1[6-9]|2\d|3[01])\.|0\.0\.0\.0|255\.255\.255\.255|224\.|239\.|169\.254\.)/;

function checkText(file, text, offsetLine = 0) {
  const lines = text.split("\n");
  lines.forEach((line, i) => {
    const n = i + 1 + offsetLine;
    for (const re of [WORD_RE, FILE_RE, SPY_RE]) {
      re.lastIndex = 0;
      for (const m of line.matchAll(re)) err(file, n, `banned word "${m[0]}"`);
    }
    for (const re of BANNED_PHRASES) if (re.test(line)) err(file, n, `banned phrase "${re.exec(line)[0]}"`);
    for (const re of WARN_PHRASES) if (re.test(line)) warn(file, n, `phrase to avoid "${re.exec(line)[0]}"`);
    if (EMOJI_RE.test(line)) warn(file, n, "emoji in content");
    if (!/version/i.test(line)) for (const m of line.matchAll(/(?<![\d.])(\d{1,3}\.\d{1,3}\.\d{1,3}\.\d{1,3})(?![\d.])/g)) {
      const ip = m[1];
      if (ip.split(".").some((p) => Number(p) > 255)) continue;
      if (!RESERVED_IP.test(ip)) warn(file, n, `IP address ${ip} is not a reserved example address (198.51.100.x, 203.0.113.x, 192.0.2.x) or a private one`);
    }
  });
}

// ---------------------------------------------------------------- helpers
function walk(dir, ext) {
  if (!existsSync(dir)) return [];
  const out = [];
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) out.push(...walk(p, ext));
    else if (name.endsWith(ext)) out.push(p);
  }
  return out.sort();
}

function frontMatter(src) {
  const text = src.replace(/^\uFEFF/, "").replace(/\r\n?/g, "\n");
  if (!text.startsWith("---\n")) return null;
  const end = text.indexOf("\n---", 4);
  if (end < 0) return null;
  const data = {};
  const headLines = text.slice(4, end).split("\n");
  headLines.forEach((line) => {
    const m = /^([A-Za-z0-9_-]+)\s*:\s?(.*)$/.exec(line);
    if (m) data[m[1]] = m[2].trim().replace(/^(["'])(.*)\1$/, "$2");
  });
  const bodyStart = end + 4 + (text[end + 4] === "\n" ? 1 : 0);
  return { data, body: text.slice(bodyStart), bodyLine: headLines.length + 3 };
}
const list = (v) => (v ? v.replace(/^\[|\]$/g, "").split(",").map((s) => s.trim()).filter(Boolean) : []);

const FENCE_RE = /^(\s*)(`{3,}|~{3,})\s*(.*)$/;
const OPEN_RE = /^:::\s*([A-Za-z][\w-]*)(?:\s+(.*?))?\s*$/;
const CLOSE_RE = /^:::\s*$/;
const LEVELS = ["beginner", "intermediate", "advanced"];
const CALLOUTS = ["tip", "warn", "mistake", "analyst", "exam", "deep"];

/** Structure checks for a lesson or tool body. */
function checkBody(file, body, startLine, { kind }) {
  const lines = body.split("\n");
  const stack = [];
  let lastDepth = 1;
  let firstHeading = true;
  const h2 = [];
  const used = { diagrams: [], widgets: [] };
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const n = startLine + i;
    const f = FENCE_RE.exec(line);
    if (f) {
      const marker = f[2];
      const closeRe = new RegExp(`^\\s*${marker[0] === "`" ? "`" : "~"}{${marker.length},}\\s*$`);
      let j = i + 1;
      while (j < lines.length && !closeRe.test(lines[j])) j++;
      if (j >= lines.length) { err(file, n, "code fence is not closed"); break; }
      const lang = (f[3] || "").trim().split(/\s+/)[0].toLowerCase();
      if (lang === "asm-run") {
        const code = lines.slice(i + 1, j).filter((l) => l.trim() && !/^\s*;/.test(l) && !/^\s*[\w.]+:\s*(;.*)?$/.test(l) && !/^\s*section\b/i.test(l));
        const dataAt = lines.slice(i + 1, j).findIndex((l) => /^\s*section\s+\.data/i.test(l));
        const instrs = dataAt >= 0 ? lines.slice(i + 1, i + 1 + dataAt).filter((l) => l.trim() && !/^\s*;/.test(l) && !/^\s*[\w.]+:\s*(;.*)?$/.test(l) && !/^\s*section\b/i.test(l)) : code;
        if (instrs.length > 40) warn(file, n, `asm-run block has ${instrs.length} instructions (keep it under 40)`);
      }
      if (lang === "c-run" && !/int\s+main\s*\(/.test(lines.slice(i + 1, j).join("\n"))) warn(file, n, "c-run block has no int main(...)");
      i = j;
      continue;
    }
    if (CLOSE_RE.test(line)) {
      if (!stack.length) err(file, n, "':::' closes a block that was never opened");
      else stack.pop();
      continue;
    }
    const o = OPEN_RE.exec(line);
    if (o) {
      const name = o[1].toLowerCase();
      if (LEVELS.includes(name)) {
        if (stack.some((s) => s.type === "level")) err(file, n, `level block '${name}' is nested inside another level block`);
        if (o[2]) warn(file, n, `level block '${name}' should not have a title`);
        stack.push({ type: "level", name, line: n });
      } else if (CALLOUTS.includes(name)) {
        stack.push({ type: "callout", name, line: n });
      } else {
        err(file, n, `unknown block ':::${name}'`);
        stack.push({ type: "unknown", name, line: n });
      }
      if (stack.length > 2) err(file, n, "blocks are nested more than 2 deep");
      continue;
    }
    const d = /^\s*::(diagram|widget)\[([^\]]*)\](\{[^}]*\})?\s*$/.exec(line);
    if (d) {
      const id = d[2].trim();
      if (d[1] === "diagram") { used.diagrams.push(id); if (!DIAGRAM_IDS.has(id)) err(file, n, `diagram id '${id}' is not in the content guide (section 6)`); }
      else { used.widgets.push(id); if (!WIDGET_IDS.has(id)) err(file, n, `widget id '${id}' is not in the content guide (section 7)`); }
      continue;
    }
    if (/^\s*::[a-z]/.test(line) && !/^\s*::(diagram|widget)\[/.test(line)) warn(file, n, `line looks like a broken directive: ${line.trim().slice(0, 60)}`);
    const h = /^(#{1,6})\s+(.+?)\s*#*\s*$/.exec(line);
    if (h) {
      const depth = h[1].length;
      if (depth === 1) err(file, n, "use ## for sections; the page title comes from the front matter");
      if (firstHeading && depth !== 2) err(file, n, `the first heading should be ##, found ${h[1]}`);
      if (!firstHeading && depth > lastDepth + 1) err(file, n, `heading jumps from h${lastDepth} to h${depth}`);
      if (depth === 2) h2.push({ text: h[2].trim(), line: n });
      lastDepth = depth;
      firstHeading = false;
    }
  }
  for (const s of stack) err(file, s.line, `':::${s.name}' is never closed`);
  if (kind === "lesson") {
    if (!h2.length || !/^in short$/i.test(h2[0].text)) warn(file, h2[0]?.line ?? startLine, "the first section should be '## In short'");
    const last = h2[h2.length - 1];
    if (!h2.some((x) => /^you should now be able to$/i.test(x.text))) warn(file, startLine, "no '## You should now be able to' section");
    else if (!/^you should now be able to$/i.test(last.text)) warn(file, last.line, "'## You should now be able to' should be the last section");
  }
  return used;
}

// ---------------------------------------------------------------- lessons
const lessonFiles = walk(join(CONTENT, "lessons"), ".md");
const toolFiles = walk(join(CONTENT, "tools"), ".md");
const lessons = new Map();
const tools = new Map();

for (const f of toolFiles) {
  const src = readFileSync(f, "utf8");
  const fm = frontMatter(src);
  if (!fm) { err(f, 1, "missing front matter"); continue; }
  const id = fm.data.id || basename(f, ".md");
  if (tools.has(id)) err(f, 1, `duplicate tool id '${id}' (also in ${rel(tools.get(id).file)})`);
  tools.set(id, { file: f, ...fm });
}

for (const f of lessonFiles) {
  const src = readFileSync(f, "utf8");
  const fm = frontMatter(src);
  if (!fm) { err(f, 1, "missing front matter"); continue; }
  const id = fm.data.id;
  if (!id) { err(f, 1, "front matter has no id"); continue; }
  if (lessons.has(id)) err(f, 1, `duplicate lesson id '${id}' (also in ${rel(lessons.get(id).file)})`);
  lessons.set(id, { file: f, ...fm });
}

for (const [id, l] of lessons) {
  const { data, file, body, bodyLine } = l;
  for (const k of ["id", "title", "track", "order", "minutes", "summary"]) if (!data[k]) err(file, 1, `front matter is missing '${k}'`);
  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(id)) err(file, 1, `lesson id '${id}' must be lowercase-with-dashes`);
  if (data.track && !TRACKS.includes(data.track)) err(file, 1, `unknown track '${data.track}'`);
  const folder = basename(dirname(file));
  if (data.track && folder !== data.track) err(file, 1, `track '${data.track}' does not match the folder '${folder}'`);
  if (data.order && !/^\d+$/.test(data.order)) err(file, 1, `order '${data.order}' is not a whole number`);
  if (data.minutes && !/^\d+$/.test(data.minutes)) err(file, 1, `minutes '${data.minutes}' is not a whole number`);
  const fileNum = /^(\d+)-/.exec(basename(file))?.[1];
  if (fileNum && data.order && Number(fileNum) !== Number(data.order)) warn(file, 1, `file number ${fileNum} does not match order ${data.order}`);
  if (LESSON_IDS_PLANNED.size && !LESSON_IDS_PLANNED.has(id)) warn(file, 1, `lesson id '${id}' is not in the curriculum list (guide section 8)`);
  for (const p of list(data.prereqs)) {
    if (!lessons.has(p)) err(file, 1, `prereq '${p}' is not a lesson id`);
    else if (p === id) err(file, 1, "a lesson cannot be its own prereq");
  }
  for (const t of list(data.tools)) if (!tools.has(t) && !TOOL_IDS_PLANNED.has(t)) err(file, 1, `tool '${t}' is not a tool id`);
  for (const t of list(data.tools)) if (!tools.has(t) && TOOL_IDS_PLANNED.has(t)) warn(file, 1, `tool '${t}' has no guide file yet`);
  for (const lab of list(data.labs)) if (!LAB_IDS.has(lab)) err(file, 1, `lab '${lab}' is not in the lab list (guide section 11)`);
  for (const c of list(data.concepts)) if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(c)) err(file, 1, `concept id '${c}' must be lowercase-with-dashes`);
  checkText(file, readFileSync(file, "utf8"));
  checkBody(file, body, bodyLine, { kind: "lesson" });
}

// prereq cycles
{
  const state = new Map();
  const visit = (id, path) => {
    if (state.get(id) === 2) return;
    if (state.get(id) === 1) { err(lessons.get(id).file, 1, `prereq cycle: ${[...path, id].join(" -> ")}`); return; }
    state.set(id, 1);
    for (const p of list(lessons.get(id).data.prereqs)) if (lessons.has(p)) visit(p, [...path, id]);
    state.set(id, 2);
  };
  for (const id of lessons.keys()) visit(id, []);
}

// unique (track, order)
{
  const seen = new Map();
  for (const [id, l] of lessons) {
    const k = `${l.data.track}#${l.data.order}`;
    if (seen.has(k)) warn(l.file, 1, `order ${l.data.order} is used twice in track ${l.data.track} (also '${seen.get(k)}')`);
    seen.set(k, id);
  }
}

// ---------------------------------------------------------------- tools
for (const [id, t] of tools) {
  const { data, file, body, bodyLine } = t;
  for (const k of ["id", "name", "category", "summary"]) if (!data[k]) err(file, 1, `front matter is missing '${k}'`);
  for (const k of ["platform", "license"]) if (!data[k]) warn(file, 1, `front matter is missing '${k}'`);
  if (data.id && data.id !== basename(file, ".md")) warn(file, 1, `id '${data.id}' does not match the file name`);
  for (const k of ["website", "docs"]) if (data[k] && !/^https:\/\//.test(data[k])) err(file, 1, `${k} must be an https link`);
  for (const lid of list(data.lessons)) if (!lessons.has(lid)) err(file, 1, `lesson '${lid}' does not exist`);
  for (const lab of list(data.labs)) if (!LAB_IDS.has(lab)) err(file, 1, `lab '${lab}' is not in the lab list`);
  checkText(file, readFileSync(file, "utf8"));
  checkBody(file, body, bodyLine, { kind: "tool" });
  void id;
}

// ---------------------------------------------------------------- questions
const qFiles = walk(join(CONTENT, "questions"), ".json");
const qIds = new Map();
const perLesson = new Map();
for (const f of qFiles) {
  const raw = readFileSync(f, "utf8");
  let arr;
  try { arr = JSON.parse(raw); } catch (e) { err(f, 1, `invalid JSON: ${e.message}`); continue; }
  if (!Array.isArray(arr)) { err(f, 1, "the file must hold a JSON array"); continue; }
  checkText(f, raw);
  arr.forEach((q, i) => {
    const where = `#${i}${q && q.id ? ` (${q.id})` : ""}`;
    const e = (m) => err(f, 0, `question ${where}: ${m}`);
    const w = (m) => warn(f, 0, `question ${where}: ${m}`);
    if (!q || typeof q !== "object") return e("is not an object");
    if (typeof q.id !== "string" || !q.id) e("has no id");
    else if (qIds.has(q.id)) e(`duplicate id (also in ${rel(qIds.get(q.id))})`);
    else qIds.set(q.id, f);
    if (typeof q.lesson !== "string" || !q.lesson) e("has no lesson");
    else if (q.lesson.startsWith("tool:")) { if (!tools.has(q.lesson.slice(5))) e(`tool '${q.lesson.slice(5)}' does not exist`); }
    else if (!lessons.has(q.lesson)) e(`lesson '${q.lesson}' does not exist`);
    else perLesson.set(q.lesson, (perLesson.get(q.lesson) ?? 0) + 1);
    if (typeof q.prompt !== "string" || !q.prompt.trim()) e("has no prompt");
    if (!Array.isArray(q.tags)) w("has no tags array");
    if (q.code !== undefined && typeof q.code !== "string") e("code must be a string");
    if (!q.explain) w("has no explain text");
    if (q.type === "mcq" || q.type === "multi") {
      const opts = q.options;
      if (!Array.isArray(opts) || opts.length < 2) return e("needs at least 2 options");
      if (opts.some((o) => typeof o !== "string" || !o.trim())) e("has an empty option");
      if (new Set(opts.map((o) => String(o).trim().toLowerCase())).size !== opts.length) w("has two identical options");
      const valid = (n) => Number.isInteger(n) && n >= 0 && n < opts.length;
      if (q.type === "mcq" && !valid(q.answer)) e(`answer ${JSON.stringify(q.answer)} is not a valid option index`);
      if (q.type === "multi") {
        if (!Array.isArray(q.answer) || !q.answer.length) e("multi answer must be a non-empty array");
        else {
          if (!q.answer.every(valid)) e(`answer ${JSON.stringify(q.answer)} has an invalid option index`);
          if (new Set(q.answer).size !== q.answer.length) e("answer repeats an index");
        }
      }
      if (!Array.isArray(q.why)) e("has no why list");
      else {
        if (q.why.length !== opts.length) e(`has ${q.why.length} why entries for ${opts.length} options`);
        if (q.why.some((x) => typeof x !== "string" || !x.trim())) e("has an empty why entry");
      }
    } else if (q.type === "input") {
      if (!Array.isArray(q.accept) || !q.accept.length || q.accept.some((a) => typeof a !== "string" || !a.trim())) e("input question needs a non-empty accept list of strings");
      if (!["hex", "number", "text"].includes(q.format)) e(`format '${q.format}' must be hex, number or text`);
      if (q.format === "hex" && Array.isArray(q.accept)) for (const a of q.accept) if (!/^\s*(0x)?[0-9a-f\s_]+h?\s*$/i.test(a)) e(`accepted hex answer '${a}' is not hex`);
      if (q.format === "number" && Array.isArray(q.accept)) for (const a of q.accept) if (!Number.isFinite(Number(a.replace(/[_,\s]/g, ""))) && !/^[-+]?0x[0-9a-f]+$/i.test(a.trim())) e(`accepted number '${a}' is not a number`);
      if (q.options) w("input question has options (they are ignored)");
    } else e(`unknown type '${q.type}'`);
  });
}
for (const [id, l] of lessons) {
  const n = perLesson.get(id) ?? 0;
  if (n < 6) warn(l.file, 1, `only ${n} questions for this lesson (aim for 6 to 10)`);
}

// ---------------------------------------------------------------- glossary
const glossFile = join(CONTENT, "glossary.json");
if (existsSync(glossFile)) {
  const raw = readFileSync(glossFile, "utf8");
  try {
    const g = JSON.parse(raw);
    if (!Array.isArray(g)) err(glossFile, 1, "the glossary must be a JSON array");
    else {
      const seen = new Map();
      g.forEach((t, i) => {
        if (!t || typeof t.term !== "string" || !t.term.trim()) return err(glossFile, 0, `entry #${i} has no term`);
        if (typeof t.def !== "string" || !t.def.trim()) err(glossFile, 0, `term '${t.term}' has no def`);
        for (const k of [t.term, ...(Array.isArray(t.aka) ? t.aka : [])]) {
          const key = String(k).trim().toLowerCase();
          if (seen.has(key) && seen.get(key) !== t.term) warn(glossFile, 0, `'${k}' is used by '${seen.get(key)}' and '${t.term}'`);
          else if (seen.has(key)) err(glossFile, 0, `duplicate term '${t.term}'`);
          seen.set(key, t.term);
        }
        for (const l of t.lessons ?? []) if (!lessons.has(l)) err(glossFile, 0, `term '${t.term}' lists unknown lesson '${l}'`);
      });
    }
    checkText(glossFile, raw);
  } catch (e) { err(glossFile, 1, `invalid JSON: ${e.message}`); }
}

// ---------------------------------------------------------------- report
const fmt = (p) => `  ${p.file}${p.line ? ":" + p.line : ""}  ${p.msg}`;
console.log(`MIHx01 content check: ${lessons.size} lessons, ${tools.size} tool guides, ${qIds.size} questions in ${qFiles.length} files.`);
if (!QUIET && warnings.length) {
  console.log(`\nWarnings (${warnings.length}):`);
  for (const w of warnings) console.log(fmt(w));
}
if (errors.length) {
  console.log(`\nErrors (${errors.length}):`);
  for (const e of errors) console.log(fmt(e));
  console.log(`\nFAILED with ${errors.length} error(s) and ${warnings.length} warning(s).`);
  process.exit(1);
}
console.log(`\nOK: no errors${warnings.length ? `, ${warnings.length} warning(s)` : ""}.`);
