import { extractStrings, type ExtractedString } from "../../engine/bytes";
import { peLocator } from "../../engine/pe";
import StringAnalyzer from "../../widgets/static/StringAnalyzer";
import { hexEq, hexN, lazy, pathEq, textEq } from "../shared/check";
import { pe, sample } from "../shared/data";
import { defineLab } from "../shared/define";

const ALL = lazy(() => extractStrings(sample("trainer01.exe"), { minLength: 4, locate: peLocator(pe("trainer01.exe")) }));

/** A string that contains `re`, cut to the match, with the offset of the match itself. */
function find(re: RegExp, enc: ExtractedString["encoding"]) {
  for (const s of ALL()) {
    if (s.encoding !== enc) continue;
    const m = re.exec(s.text);
    if (!m) continue;
    const width = enc === "ascii" ? 1 : 2;
    const offset = s.offset + m.index * width;
    const loc = peLocator(pe("trainer01.exe"))(offset);
    return { text: m[0], offset, section: loc?.section ?? "", rva: loc?.rva ?? 0 };
  }
  throw new Error(`string ${re} not found`);
}
const ASCII_FLAG = lazy(() => find(/MIH\{[^}]*\}/, "ascii"));
const WIDE_FLAG = lazy(() => find(/MIH\{[^}]*\}/, "utf-16le"));
const URL = lazy(() => find(/https?:\/\/[^\s"]+/, "ascii"));
const RUNKEY = lazy(() => find(/Software\\[^\s"]*\\Run\b/i, "ascii"));

function Environment() {
  return <StringAnalyzer config={{ sample: "trainer01.exe" }} />;
}

export default defineLab({
  id: "lab-strings",
  title: "Strings that tell a story",
  level: "beginner",
  track: "static",
  minutes: 25,
  summary: "Find the ASCII and UTF-16LE flags, a URL and a registry path in trainer01.exe, with their file offsets and sections.",
  lessons: ["strings-analysis", "text-encodings", "arrays-and-strings"],
  concepts: ["strings", "ascii", "utf-16le", "file-offset", "section", "run-key"],
  objective: "Pull readable strings out of a program, tell ASCII from UTF-16LE strings, and say exactly where each one lives in the file.",
  knowledge: [
    { lesson: "strings-analysis", why: "What `strings` finds, minimum length, why wide strings need their own scan." },
    { lesson: "text-encodings", why: "UTF-16LE puts a 00 byte after each ASCII letter." },
    { lesson: "pe-sections", why: "Read-only data such as constant text usually sits in `.rdata`." },
  ],
  scenario: {
    file: "trainer01.exe",
    story: [
      "Your team wants a quick first look at `trainer01.exe` without running it.",
      "Strings are the fastest clue: addresses it may contact, registry paths it may touch, messages it may show. You record each string with its offset so others can find it again.",
    ],
  },
  layout: "stack",
  Environment,
  tasks: [
    {
      id: "ascii-flag",
      kind: "fields",
      prompt: "Find the ASCII training flag. Give its text and its file offset.",
      fields: [
        { label: "Flag", placeholder: "MIH{...}", check: (v) => textEq(v, ASCII_FLAG().text), answer: () => ASCII_FLAG().text, wrong: "MIH{}" },
        { label: "File offset (hex)", check: (v) => hexEq(v, ASCII_FLAG().offset), answer: () => hexN(ASCII_FLAG().offset), wrong: "0x0" },
      ],
      hints: ["Use the Training flags filter, or search for MIH{.", "The Offset column is the file offset. The widget can show it in hex."],
      explain: () => `"${ASCII_FLAG().text}" is at file offset ${hexN(ASCII_FLAG().offset)}. Recording the offset lets anyone jump to the same bytes in a hex editor.`,
    },
    {
      id: "section",
      kind: "fields",
      prompt: "Which section holds that flag, and what is its RVA (its address relative to the image base)?",
      fields: [
        { label: "Section", mono: true, placeholder: ".text", check: (v) => textEq(v, ASCII_FLAG().section, { caseless: true }), answer: () => ASCII_FLAG().section, wrong: ".text" },
        { label: "RVA (hex)", check: (v) => hexEq(v, ASCII_FLAG().rva), answer: () => hexN(ASCII_FLAG().rva), wrong: hexN(ASCII_FLAG().offset) },
      ],
      hints: ["The Section column of the string list names the section.", "RVA = offset - PointerToRawData of the section + VirtualAddress of the section."],
      explain: () => `It sits in ${ASCII_FLAG().section}, the read-only data section, at RVA ${hexN(ASCII_FLAG().rva)}. Constant text in C (string literals) is placed there by the compiler.`,
    },
    {
      id: "wide-flag",
      kind: "fields",
      prompt: "A second flag is stored as UTF-16LE (wide) text. Give its text and the offset of its first letter M.",
      fields: [
        { label: "Flag", placeholder: "MIH{...}", check: (v) => textEq(v, WIDE_FLAG().text), answer: () => WIDE_FLAG().text, wrong: ASCII_FLAG().text },
        { label: "File offset of M (hex)", check: (v) => hexEq(v, WIDE_FLAG().offset), answer: () => hexN(WIDE_FLAG().offset), wrong: "0x0" },
      ],
      hints: ["Make sure the UTF-16LE strings are shown. Wide strings get their own tag.", "The scanner may start the string one character early (a random byte that looks like a letter). Count 2 bytes per character to the M."],
      explain: () => `In UTF-16LE every ASCII letter takes 2 bytes: 4D 00 49 00 48 00. A plain ASCII scan never shows "${WIDE_FLAG().text}", which is why analysts always scan both encodings.`,
    },
    {
      id: "url",
      kind: "text",
      prompt: "Find the URL in the program.",
      label: "URL",
      hints: ["Use the URL filter or search for http.", "Copy the whole string, with http:// at the start."],
      explain: () => `"${URL().text}" uses a reserved example domain. A URL in strings is a lead for network monitoring, not proof that the program connects to it.`,
      check: (v) => textEq(v, URL().text, { caseless: true }),
      answer: () => URL().text,
      wrong: "http://example.com",
    },
    {
      id: "runkey",
      kind: "text",
      prompt: "Find the registry path that ends in `\\Run`.",
      label: "Registry path",
      hints: ["Use the Registry filter or search for CurrentVersion.", "It starts with Software\\Microsoft\\Windows."],
      explain: () => `"${RUNKEY().text}" is the per-user or machine Run key path: programs listed there start at logon. It is a classic persistence location.`,
      check: (v) => pathEq(v, RUNKEY().text),
      answer: () => RUNKEY().text,
      wrong: "Software\\Microsoft\\Windows\\CurrentVersion",
    },
    {
      id: "meaning",
      kind: "choice",
      prompt: "What do the Run key path and the URL in the strings prove?",
      options: [
        "The program adds itself to the Run key and downloads from the URL.",
        "Only that the text is in the file. You need the code, or a run in a lab, to see if and how it is used.",
        "Nothing at all: strings are always random.",
      ],
      why: ["Text in a file can be unused, a decoy, or used in a different way.", "", "These strings are clearly meaningful leads, they are just not proof."],
      hints: ["Can a string be in a file and never be used?", "Which analysis step shows what the program really does?"],
      explain: "Strings are leads. Confirm them with cross-references in a disassembler (who uses this string?) or with Procmon and network capture in a safe lab.",
      correct: () => 1,
    },
  ],
  solution: () => [
    `Flags filter: "${ASCII_FLAG().text}" (ASCII) at offset ${hexN(ASCII_FLAG().offset)}, section ${ASCII_FLAG().section}, RVA ${hexN(ASCII_FLAG().rva)}.`,
    `"${WIDE_FLAG().text}" (UTF-16LE) starts at offset ${hexN(WIDE_FLAG().offset)}, in ${WIDE_FLAG().section}.`,
    `URL filter: "${URL().text}" at ${hexN(URL().offset)}.`,
    `Registry filter: "${RUNKEY().text}" at ${hexN(RUNKEY().offset)}.`,
    "Strings show what text exists. Cross-references or a lab run show if and how the program uses it.",
  ],
  explore: [
    "Raise the minimum length to 8 in the widget. Which strings disappear, and which useful short ones would you lose?",
    "Open `packed.exe` in the String analyzer. Why are the URL and the flags gone?",
    "Write a YARA rule idea with the wide flag: which modifier does YARA need for UTF-16LE text?",
  ],
});
