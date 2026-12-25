import PeExplorer from "../../widgets/static/PeExplorer";
import { hexEq, hexN, numEq } from "../shared/check";
import { headerField, pe } from "../shared/data";
import { defineLab } from "../shared/define";

const T = () => pe("trainer01.exe");
const F = () => pe("trainer01_fixed.exe");
const lfanew = () => Number(headerField("trainer01.exe", "dos", "e_lfanew").value);
const fh = () => T().fileHeader!;
const oh = () => T().optionalHeader!;
const CHAR_FLAGS: [string, number][] = [
  ["EXECUTABLE_IMAGE (0x0002)", 0x0002],
  ["DLL (0x2000)", 0x2000],
  ["32BIT_MACHINE (0x0100)", 0x0100],
  ["RELOCS_STRIPPED (0x0001)", 0x0001],
  ["LARGE_ADDRESS_AWARE (0x0020)", 0x0020],
];
const ASLR = 0x40;
const NX = 0x100;
const has = (v: number, bit: number) => (v & bit) !== 0;

function Environment() {
  return <PeExplorer config={{ sample: "trainer01.exe" }} />;
}

export default defineLab({
  id: "lab-pe-headers",
  title: "Read the PE headers",
  level: "intermediate",
  track: "static",
  minutes: 30,
  summary: "Read e_lfanew, Machine, NumberOfSections, TimeDateStamp, Characteristics, the entry point, ImageBase, Subsystem and the ASLR/NX flags.",
  lessons: ["pe-overview", "pe-optional-header", "aslr-dep-relocations", "building-software"],
  concepts: ["pe-format", "dos-header", "nt-headers", "coff-header", "optional-header", "entry-point", "image-base", "aslr", "dep", "timestamp"],
  objective: "Read the header fields an analyst checks first, and compare a file with ASLR and NX to one without.",
  knowledge: [
    { lesson: "pe-overview", why: "DOS header, e_lfanew, PE signature, COFF file header." },
    { lesson: "pe-optional-header", why: "Entry point, ImageBase, Subsystem, DllCharacteristics." },
    { lesson: "aslr-dep-relocations", why: "DYNAMIC_BASE (0x40) and NX_COMPAT (0x100)." },
  ],
  scenario: {
    file: "trainer01.exe, trainer01_fixed.exe",
    story: [
      "Two builds of the same training program arrive. A report must say what kind of program it is, when it claims to be built, where it starts, and whether it uses the usual protections.",
      "All of that is in the first few hundred bytes. Use the PE explorer and switch between the two files with its sample picker.",
    ],
  },
  layout: "stack",
  Environment,
  tasks: [
    {
      id: "basics",
      kind: "fields",
      prompt: "For `trainer01.exe`: where do the NT headers start, which CPU is it for, and how many sections does it have?",
      fields: [
        { label: "e_lfanew (hex)", check: (v) => hexEq(v, lfanew()), answer: () => hexN(lfanew()), wrong: "0x3C" },
        { label: "Machine (hex)", check: (v) => hexEq(v, fh().machine), answer: () => hexN(fh().machine, 4), wrong: "0x8664" },
        { label: "NumberOfSections", check: (v) => numEq(v, fh().numberOfSections), answer: () => String(fh().numberOfSections), wrong: "3" },
      ],
      hints: ["e_lfanew is the last field of the DOS header, at offset 0x3C. Its value is an offset, not 0x3C itself.", "Machine 0x14C means 32-bit x86 (i386); 0x8664 would be x64."],
      explain: () => `The NT headers start at ${hexN(lfanew())} with "PE\\0\\0". Machine ${hexN(fh().machine, 4)} is ${fh().machineName}. ${fh().numberOfSections} section headers follow the optional header.`,
    },
    {
      id: "time",
      kind: "fields",
      prompt: "What is the raw TimeDateStamp value, and in which year does it say the file was built (UTC)?",
      fields: [
        { label: "TimeDateStamp (hex)", check: (v) => hexEq(v, fh().timeDateStamp), answer: () => hexN(fh().timeDateStamp, 8), wrong: "0x0" },
        { label: "Year", check: (v) => numEq(v, Number(fh().timeDateStampIso!.slice(0, 4))), answer: () => fh().timeDateStampIso!.slice(0, 4), wrong: "1970" },
      ],
      hints: ["It is a Unix time: seconds since 1 January 1970 UTC.", "The explorer shows the decoded date next to the value."],
      explain: () => `${hexN(fh().timeDateStamp, 8)} decodes to ${fh().timeDateStampIso}. The linker writes it, but anyone can change it, so treat it as a claim and compare it with other evidence.`,
    },
    {
      id: "chars",
      kind: "multi",
      prompt: () => `Characteristics is ${hexN(fh().characteristics, 4)}. Which of these flags are set?`,
      options: CHAR_FLAGS.map((f) => f[0]),
      hints: ["Write the value in binary or test each bit with AND.", "0x30E = 0x200 + 0x100 + 0x8 + 0x4 + 0x2."],
      explain: () => `Set: ${fh().characteristicsFlags.join(", ")}. The DLL bit is clear, so this file is an EXE.`,
      correct: () => CHAR_FLAGS.map((f, i) => (has(fh().characteristics, f[1]) ? i : -1)).filter((i) => i >= 0),
    },
    {
      id: "entry",
      kind: "fields",
      prompt: "Where does the program start? Give the entry point RVA, the preferred ImageBase, and the entry point VA when it loads at that base.",
      fields: [
        { label: "AddressOfEntryPoint (hex)", check: (v) => hexEq(v, oh().addressOfEntryPoint), answer: () => hexN(oh().addressOfEntryPoint), wrong: "0x1000" },
        { label: "ImageBase (hex)", check: (v) => hexEq(v, Number(oh().imageBase)), answer: () => hexN(Number(oh().imageBase), 8), wrong: "0x10000000" },
        { label: "Entry VA (hex)", check: (v) => hexEq(v, Number(oh().imageBase) + oh().addressOfEntryPoint), answer: () => hexN(Number(oh().imageBase) + oh().addressOfEntryPoint, 8), wrong: hexN(oh().addressOfEntryPoint) },
      ],
      hints: ["Both fields are in the optional header.", "VA = ImageBase + RVA."],
      explain: () => `Entry VA = ${hexN(Number(oh().imageBase), 8)} + ${hexN(oh().addressOfEntryPoint)} = ${hexN(Number(oh().imageBase) + oh().addressOfEntryPoint, 8)}. With ASLR the base changes at load time, the RVA does not.`,
    },
    {
      id: "subsystem",
      kind: "choice",
      prompt: () => `Subsystem is ${oh().subsystem}. What kind of program is it?`,
      options: ["A GUI program (windows, no console)", "A console program", "A driver", "A .NET program"],
      hints: ["2 is WINDOWS_GUI and 3 is WINDOWS_CUI."],
      explain: "Subsystem 3 (WINDOWS_CUI) means Windows opens a console window for it. Subsystem 2 would be a GUI program.",
      correct: () => (oh().subsystem === 3 ? 1 : oh().subsystem === 2 ? 0 : 2),
    },
    {
      id: "aslr-nx",
      kind: "match",
      prompt: () => `DllCharacteristics is ${hexN(oh().dllCharacteristics, 4)} in trainer01.exe and ${hexN(F().optionalHeader!.dllCharacteristics, 4)} in trainer01_fixed.exe. Which protections does each file ask for?`,
      rows: ["trainer01.exe: ASLR (DYNAMIC_BASE)", "trainer01.exe: NX / DEP (NX_COMPAT)", "trainer01_fixed.exe: ASLR (DYNAMIC_BASE)", "trainer01_fixed.exe: NX / DEP (NX_COMPAT)"],
      options: ["Yes", "No"],
      hints: ["Pick trainer01_fixed.exe in the explorer's sample list to see its value.", "DYNAMIC_BASE is 0x0040 and NX_COMPAT is 0x0100."],
      explain: "trainer01.exe asks for ASLR and NX. The fixed build keeps NX but dropped DYNAMIC_BASE and its relocations, so it always loads at 0x00400000.",
      correct: () => [T(), T(), F(), F()].map((p, i) => (has(p.optionalHeader!.dllCharacteristics, i % 2 === 0 ? ASLR : NX) ? 0 : 1)),
    },
    {
      id: "why-fixed",
      kind: "choice",
      prompt: "Why can trainer01_fixed.exe not be moved to a random base?",
      options: [
        "Its Characteristics has RELOCS_STRIPPED and it has no .reloc section, so its absolute addresses cannot be fixed up.",
        "It is a 64-bit file.",
        "Its entry point is outside .text.",
      ],
      hints: ["Compare the Characteristics and the section list of the two files.", "What does the loader need to change absolute addresses inside the code?"],
      explain: "Relocations list every absolute address in the image. Without them, the loader must use the preferred ImageBase. Analysts like fixed-base files because the addresses in the disassembler match the debugger.",
      correct: () => (has(F().fileHeader!.characteristics, 1) && !F().sections.some((s) => s.name === ".reloc") ? 0 : 1),
    },
  ],
  solution: () => [
    `DOS header: e_lfanew = ${hexN(lfanew())}. At that offset: "PE\\0\\0", then the COFF file header.`,
    `Machine ${hexN(fh().machine, 4)} (${fh().machineName}), ${fh().numberOfSections} sections, TimeDateStamp ${hexN(fh().timeDateStamp, 8)} = ${fh().timeDateStampIso}.`,
    `Characteristics ${hexN(fh().characteristics, 4)}: ${fh().characteristicsFlags.join(", ")}.`,
    `Optional header: entry point RVA ${hexN(oh().addressOfEntryPoint)}, ImageBase ${hexN(Number(oh().imageBase), 8)}, so the entry VA is ${hexN(Number(oh().imageBase) + oh().addressOfEntryPoint, 8)}. Subsystem ${oh().subsystem} (${oh().subsystemName}).`,
    `DllCharacteristics: trainer01.exe ${hexN(oh().dllCharacteristics, 4)} (${oh().dllCharacteristicsFlags.join(", ")}); trainer01_fixed.exe ${hexN(F().optionalHeader!.dllCharacteristics, 4)} (${F().optionalHeader!.dllCharacteristicsFlags.join(", ")}).`,
    "The fixed build has RELOCS_STRIPPED and no .reloc, so it can only load at its preferred base.",
  ],
  explore: [
    "Open `tiny64.exe` in the PE explorer: where is e_lfanew, what is Machine, and how is the optional header of PE32+ different?",
    "Find the Rich header (or the lack of one) in each sample. What does it say about the build tools?",
    "Run the `lab-dll-flip` lab next: change one Characteristics bit and see the parser's view change.",
  ],
});
