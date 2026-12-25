import { sha256, scanEmbedded } from "../../engine/bytes";
import { CATEGORY_LABELS, classifyImports, type CapabilityCategory } from "../../engine/pe";
import Triage from "../../widgets/static/Triage";
import { packingVerdict } from "../../widgets/static/shared/analysis";
import { hexEq, hexN, numEq, textEq } from "../shared/check";
import { pe, sample } from "../shared/data";
import { defineLab } from "../shared/define";

const FILE = "overlay.exe";
const P = () => pe(FILE);
const topEntropy = () => [...P().sections].filter((s) => s.sizeOfRawData > 0).sort((a, b) => b.entropy - a.entropy)[0];
const embedded = () => scanEmbedded(sample(FILE)).filter((m) => P().overlay && m.offset >= P().overlay!.offset)[0];
const TYPES = ["32-bit PE, console program (EXE)", "64-bit PE, console program (EXE)", "32-bit PE, DLL", ".NET assembly"];
const typeIndex = () => (P().clr ? 3 : P().isDll ? 2 : P().is64 ? 1 : P().optionalHeader!.subsystem === 3 ? 0 : -1);
const CAPS: CapabilityCategory[] = ["file", "registry", "network", "injection", "input-capture", "gui"];
const caps = () => new Set(classifyImports(P()).groups.map((g) => g.category));
const PACK = ["overlay.exe", "packed.exe"];

function Environment() {
  return <Triage config={{ sample: FILE }} />;
}

export default defineLab({
  id: "lab-triage-report",
  title: "Full static triage and a report",
  level: "advanced",
  track: "static",
  minutes: 45,
  summary: "Triage overlay.exe end to end: hashes, file type, sections and entropy, packing signs, the overlay and its embedded file, imports, then a list of hypotheses.",
  lessons: ["static-methodology", "resources-tls-overlays", "entropy-and-packing", "attack-mapping-reporting", "detection-iocs-yara", "behavioral-evidence"],
  concepts: ["hash", "pe-format", "entropy", "packer", "overlay", "import", "ioc"],
  objective: "Do a complete first static pass on an unknown file and write down only what the evidence supports.",
  knowledge: [
    { lesson: "static-methodology", why: "The order of a triage: identify, fingerprint, structure, content, hypotheses." },
    { lesson: "resources-tls-overlays", why: "Data after the last section is an overlay; the loader does not map it." },
    { lesson: "attack-mapping-reporting", why: "Separate facts, interpretations and open questions in a report." },
  ],
  scenario: {
    file: FILE,
    story: [
      "A file called `overlay.exe` arrived with no context. Your lead wants a short triage note in 30 minutes: what it is, what it might do, and what to do next.",
      "Work only statically, in the Triage workspace. It reads the file in your browser and never runs it. Use the packed.exe sample to compare when you judge packing.",
    ],
  },
  layout: "stack",
  Environment,
  tasks: [
    {
      id: "hash",
      kind: "text",
      prompt: "Record the SHA-256 of overlay.exe.",
      label: "SHA-256",
      hints: ["The Triage workspace lists the hashes first. Use its copy button."],
      explain: "The hash goes first in every report: it names the exact file you studied.",
      check: (v) => {
        const t = v.trim().toLowerCase().replace(/[^0-9a-f]/g, "");
        return t === sha256(sample(FILE)) ? true : t.length && t.length !== 64 ? { ok: false, msg: "A SHA-256 has 64 hex digits." } : false;
      },
      answer: () => sha256(sample(FILE)),
      wrong: "0".repeat(64),
    },
    {
      id: "type",
      kind: "choice",
      prompt: "What kind of file is it?",
      options: TYPES,
      hints: ["Look at Machine, the DLL flag, Subsystem and the CLR (.NET) header in the structure part."],
      explain: () => `Machine ${hexN(P().fileHeader!.machine, 4)} (32-bit), no DLL flag, subsystem ${P().optionalHeader!.subsystem} (console), no CLR header: a native 32-bit console program. That decides the tools: IDA or Ghidra and x32dbg.`,
      correct: () => typeIndex(),
    },
    {
      id: "sections",
      kind: "fields",
      prompt: "How many sections does it have, and which one has the highest entropy?",
      fields: [
        { label: "Sections", check: (v) => numEq(v, P().sections.length), answer: () => String(P().sections.length), wrong: "3" },
        { label: "Highest entropy section", check: (v) => textEq(v, topEntropy().name, { caseless: true }), answer: () => topEntropy().name, wrong: ".data" },
      ],
      hints: ["The section table in the triage lists entropy per section.", "Code usually scores about 6. Look for the highest number."],
      explain: () => `${P().sections.length} sections; the highest is ${topEntropy().name} at ${topEntropy().entropy.toFixed(2)}, which is normal for compiled code. Nothing reaches the 7+ range of packed data.`,
    },
    {
      id: "packing",
      kind: "choice",
      prompt: "Compare with packed.exe (pick it in the sample list). Which file shows real packing signs?",
      options: ["Both", "Only overlay.exe", "Only packed.exe", "Neither"],
      hints: ["The triage gives a packing verdict with its reasons.", "Look for RWX sections, packer names, entropy near 8 and very few imports."],
      explain: "packed.exe has the signs; overlay.exe has normal sections and a full import table. An overlay alone is not packing: it is extra data at the end of the file.",
      correct: () => {
        const v = PACK.map((f) => packingVerdict(pe(f)).level === "likely");
        return v[0] && v[1] ? 0 : v[0] ? 1 : v[1] ? 2 : 3;
      },
    },
    {
      id: "overlay",
      kind: "fields",
      prompt: "Describe the overlay: where it starts, how big it is, and what file type is embedded in it.",
      fields: [
        { label: "Overlay offset (hex)", check: (v) => hexEq(v, P().overlay!.offset), answer: () => hexN(P().overlay!.offset), wrong: "0x0" },
        { label: "Overlay size (bytes)", check: (v) => numEq(v, P().overlay!.size), answer: () => String(P().overlay!.size), wrong: "0" },
        { label: "Embedded file type", mono: false, check: (v) => textEq(v.replace(/\s*image$/i, ""), embedded().name.replace(/\s*image$/i, ""), { caseless: true }), answer: () => embedded().name, wrong: "ZIP archive" },
      ],
      hints: ["The triage's structure part names the overlay; its embedded files part scans for signatures.", "The size is the file size minus the overlay offset."],
      explain: () => `${P().overlay!.size} bytes from ${hexN(P().overlay!.offset)}, with a ${embedded().name} at ${hexN(embedded().offset)}. Extract and hash it separately; it may be a payload, a config or just an image.`,
    },
    {
      id: "caps",
      kind: "multi",
      prompt: "Which capability groups appear in its imports?",
      options: CAPS.map((c) => CATEGORY_LABELS[c]),
      hints: ["The imports part of the triage groups APIs by capability.", "Only tick groups that the import table really shows."],
      explain: () => `Present: ${CAPS.filter((c) => caps().has(c)).map((c) => CATEGORY_LABELS[c]).join(", ")}. Missing: ${CAPS.filter((c) => !caps().has(c)).map((c) => CATEGORY_LABELS[c]).join(", ")}. These are capabilities, not proven behaviour.`,
      correct: () => CAPS.map((c, i) => (caps().has(c) ? i : -1)).filter((i) => i >= 0),
    },
    {
      id: "report",
      kind: "checklist",
      prompt: "Write your hypotheses: one per line, each with the evidence for it and how you would test it. Then check your work honestly.",
      notes: { label: "Hypotheses", minLines: 3, placeholder: "The overlay holds a second file the program reads at run time. Evidence: PNG signature after the last section. Test: watch file reads of itself in Procmon." },
      items: [
        "Every hypothesis names the evidence it rests on (a string, an import, a structure fact).",
        "I wrote possibilities as possibilities: no claim says the file does something without dynamic proof.",
        "Each hypothesis says how to test it (debugger, Procmon, network capture).",
        "The note starts with the SHA-256, the file type and the overlay facts.",
      ],
      hints: ["Good lines: The program may read its own overlay (evidence: overlay with PNG; test: Procmon on the sample's own path).", "Also think of the strings and imports: the Run key path, the URL, the file and registry APIs."],
      explain: "A triage note that keeps facts, guesses and next steps apart is what makes the next analyst fast. The checklist is your own review; nobody can grade a hypothesis automatically.",
    },
  ],
  solution: () => [
    `SHA-256 ${sha256(sample(FILE))}.`,
    `${TYPES[typeIndex()]}. ${P().sections.length} sections; highest entropy ${topEntropy().name} (${topEntropy().entropy.toFixed(2)}).`,
    `Packing: overlay.exe ${packingVerdict(P()).level}, packed.exe ${packingVerdict(pe("packed.exe")).level}.`,
    `Overlay at ${hexN(P().overlay!.offset)}, ${P().overlay!.size} bytes, ${embedded().name} at ${hexN(embedded().offset)}.`,
    `Import capabilities: ${classifyImports(P()).groups.map((g) => g.label).join(", ")}.`,
    "Hypotheses to test next: it reads its own overlay; it may write the Run key (string + registry APIs); it may contact the example URL (WININET imports). Test each in a lab run with Procmon and FakeNet.",
  ],
  explore: [
    "Export the triage report from the workspace and compare it with your own note. What did the tool miss that you added?",
    "Run the same triage on `tlsdemo.exe`. Why does a TLS callback matter for where you set your first breakpoint?",
    "Turn your hypotheses into a test plan for the dynamic labs: lab-procmon, lab-regshot and lab-network.",
  ],
});
