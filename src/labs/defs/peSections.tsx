import EntropyViewer from "../../widgets/static/EntropyViewer";
import PeExplorer from "../../widgets/static/PeExplorer";
import { HIGH_ENTROPY, perms } from "../../widgets/static/shared/analysis";
import { hexEq, hexN, near, textEq } from "../shared/check";
import { pe, section } from "../shared/data";
import { defineLab } from "../shared/define";

const ROWS = [".text", ".data", ".rdata", ".rsrc"];
const PERMS = ["R-X", "RW-", "R--", "RWX"];
const T = () => pe("trainer01.exe");
const P = () => pe("packed.exe");
const epSec = (f: string) => pe(f).sections.find((s) => s.containsEntryPoint)!;
const execEmpty = () => P().sections.find((s) => s.executable && s.sizeOfRawData === 0)!;

/** Packing signs, each tested on packed.exe with the parser's data. */
const SIGNS: [string, () => boolean][] = [
  ["A section that is readable, writable and executable (RWX)", () => P().sections.some((s) => s.readable && s.writable && s.executable)],
  ["Section names used by a known packer", () => P().sections.some((s) => /^upx\d/i.test(s.name))],
  [`A section with entropy above ${HIGH_ENTROPY}`, () => P().sections.some((s) => s.sizeOfRawData > 0 && s.entropy > HIGH_ENTROPY)],
  ["The entry point is not in the first code section", () => epSec("packed.exe").index !== 0],
  ["A .reloc section with many relocations", () => P().sections.some((s) => s.name === ".reloc")],
  ["More than 50 imported functions", () => P().imports.reduce((n, d) => n + d.functions.length, 0) > 50],
];

function Environment() {
  return (
    <>
      <PeExplorer config={{ sample: "trainer01.exe", node: "sections" }} />
      <EntropyViewer config={{ sample: "packed.exe" }} />
    </>
  );
}

export default defineLab({
  id: "lab-pe-sections",
  title: "Sections, permissions and a packed file",
  level: "intermediate",
  track: "static",
  minutes: 30,
  summary: "Read section permissions from their flags, find the entry point's section, compare raw and virtual sizes, and spot the suspicious section in packed.exe.",
  lessons: ["pe-sections", "entropy-and-packing"],
  concepts: ["section", "permissions", "entry-point", "entropy", "packer", "upx"],
  objective: "Read a section table like an analyst: what each section may do, where code starts, and which signs say a file is packed.",
  knowledge: [
    { lesson: "pe-sections", why: "Characteristics bits: 0x20000000 execute, 0x40000000 read, 0x80000000 write." },
    { lesson: "entropy-and-packing", why: "Compressed data has entropy near 8; a packer unpacks at run time." },
  ],
  scenario: {
    file: "trainer01.exe, packed.exe",
    story: [
      "`packed.exe` behaves like trainer01.exe but looks very different on disk. Before anyone opens it in a disassembler, you check the section table.",
      "First learn the normal picture on trainer01.exe, then compare. The PE explorer shows sections; the entropy viewer shows how random each section's bytes are.",
    ],
  },
  layout: "stack",
  Environment,
  tasks: [
    {
      id: "perms",
      kind: "match",
      prompt: "For `trainer01.exe`, give the permissions of each section from its Characteristics.",
      rows: ROWS.map((n) => `\`${n}\``),
      options: PERMS,
      hints: ["Open each section in the explorer and read its Characteristics flags.", ".text is 0x60000060: code + execute + read. .data is 0xC0000040: read + write."],
      explain: "Code is read and execute, never write. Data is read and write. Constants and resources are read only. A section with all three (RWX) is unusual.",
      correct: () => ROWS.map((n) => PERMS.indexOf(perms(section("trainer01.exe", n)))),
    },
    {
      id: "ep",
      kind: "text",
      prompt: "Which section of `trainer01.exe` holds the entry point?",
      label: "Section name",
      placeholder: ".name",
      hints: ["Find which section's virtual range (VirtualAddress to VirtualAddress + VirtualSize) contains AddressOfEntryPoint."],
      explain: () => `The entry point RVA ${hexN(T().entryPoint!.rva)} lies in ${epSec("trainer01.exe").name}, the first executable section. That is the normal case for compiled programs.`,
      check: (v) => textEq(v, epSec("trainer01.exe").name, { caseless: true }),
      answer: () => epSec("trainer01.exe").name,
      wrong: ".data",
    },
    {
      id: "bss",
      kind: "fields",
      prompt: "Look at `.bss` in trainer01.exe. What are its VirtualSize and SizeOfRawData?",
      fields: [
        { label: "VirtualSize (hex)", check: (v) => hexEq(v, section("trainer01.exe", ".bss").virtualSize), answer: () => hexN(section("trainer01.exe", ".bss").virtualSize), wrong: "0x0" },
        { label: "SizeOfRawData (hex)", check: (v) => hexEq(v, section("trainer01.exe", ".bss").sizeOfRawData), answer: () => hexN(section("trainer01.exe", ".bss").sizeOfRawData), wrong: "0x200" },
      ],
      hints: [".bss holds global variables that start as zero.", "A section can take room in memory without taking room in the file."],
      explain: () => `.bss needs ${hexN(section("trainer01.exe", ".bss").virtualSize)} bytes of memory but 0 bytes in the file: the loader fills it with zeros. Raw size 0 is normal for .bss, but suspicious for a code section.`,
    },
    {
      id: "packed-empty",
      kind: "choice",
      prompt: "Pick `packed.exe` in the explorer. Which section is executable but has no bytes in the file?",
      options: () => P().sections.map((s) => s.name),
      hints: ["Compare SizeOfRawData and the X permission of each section.", "Code that is not in the file must be written there at run time."],
      explain: () => `${execEmpty().name} has VirtualSize ${hexN(execEmpty().virtualSize)} but SizeOfRawData 0, and it is RWX. The unpacking stub writes the real code there at run time, then jumps to it.`,
      correct: () => P().sections.indexOf(execEmpty()),
    },
    {
      id: "packed-ep",
      kind: "fields",
      prompt: "In `packed.exe`, which section holds the entry point, and what is its entropy (in the entropy viewer)?",
      fields: [
        { label: "Section", check: (v) => textEq(v, epSec("packed.exe").name, { caseless: true }), answer: () => epSec("packed.exe").name, wrong: ".text" },
        { label: "Entropy (bits per byte)", check: (v) => near(v, epSec("packed.exe").entropy, 0.06), answer: () => epSec("packed.exe").entropy.toFixed(2), wrong: "4.5" },
      ],
      hints: ["The entry point lies in the section with raw data, after the empty one.", "The entropy viewer lists each section's value."],
      explain: () => `The entry point is in ${epSec("packed.exe").name}, entropy ${epSec("packed.exe").entropy.toFixed(2)}: nearly random, which means compressed data plus a small stub. Normal code is about 6.`,
    },
    {
      id: "signs",
      kind: "multi",
      prompt: "Which packing signs does `packed.exe` show?",
      options: SIGNS.map((s) => s[0]),
      hints: ["Check each statement against the section table, the entropy and the Imports node of packed.exe.", "packed.exe was made from trainer01_fixed.exe, which has no relocations."],
      explain: "RWX sections, packer section names, very high entropy, an entry point outside the first section and few imports together make packing very likely. Unpack it (or run it in a lab) before deep static analysis.",
      correct: () => SIGNS.map((s, i) => (s[1]() ? i : -1)).filter((i) => i >= 0),
    },
  ],
  solution: () => [
    `trainer01.exe: ${ROWS.map((n) => `${n} ${perms(section("trainer01.exe", n))}`).join(", ")}.`,
    `Entry point RVA ${hexN(T().entryPoint!.rva)} is in ${epSec("trainer01.exe").name}.`,
    `.bss: VirtualSize ${hexN(section("trainer01.exe", ".bss").virtualSize)}, SizeOfRawData 0. Memory only.`,
    `packed.exe: ${P().sections.map((s) => `${s.name} ${perms(s)} raw ${hexN(s.sizeOfRawData)}, entropy ${s.entropy.toFixed(2)}`).join("; ")}.`,
    `Signs: ${SIGNS.filter((s) => s[1]()).map((s) => s[0].toLowerCase()).join("; ")}.`,
  ],
  explore: [
    "Open `trainer01_fixed.exe` in the entropy viewer's compare tab next to `packed.exe`. How big is the difference per section?",
    "Why does `.rsrc` of packed.exe stay at normal entropy? Think about what Windows must read before the program runs.",
    "In the `import-explorer` widget, open packed.exe and find the two APIs a stub needs to load everything else.",
  ],
});
