import { CATEGORY_LABELS, IMPORT_CAVEAT, classifyImports, type CapabilityCategory } from "../../engine/pe";
import ImportExplorer from "../../widgets/static/ImportExplorer";
import { numEq } from "../shared/check";
import { pe } from "../shared/data";
import { defineLab } from "../shared/define";

const APIS = ["CreateFileA", "RegOpenKeyExA", "InternetOpenUrlA", "GetProcAddress", "MessageBoxA"];
const CATS: CapabilityCategory[] = ["file", "registry", "network", "dynamic-loading", "gui"];
const report = (f: string) => classifyImports(pe(f));
const countFns = (f: string) => pe(f).imports.reduce((n, d) => n + d.functions.length, 0);
const ordinalOnly = () => pe("helper.dll").exports!.functions.find((f) => !f.name)!;
const namedExports = () => pe("helper.dll").exports!.functions.filter((f) => f.name).map((f) => f.name!);
const packedHas = (name: string) => pe("packed.exe").imports.some((d) => d.functions.some((f) => f.name === name));

function Environment() {
  return <ImportExplorer config={{ sample: "trainer01.exe" }} />;
}

export default defineLab({
  id: "lab-imports",
  title: "What imports and exports say",
  level: "intermediate",
  track: "static",
  minutes: 25,
  summary: "Read capabilities from trainer01.exe's imports, list helper.dll's exports, and see why packed.exe imports so little.",
  lessons: ["imports-exports", "dlls-and-apis", "loading-an-image", "malware-types"],
  concepts: ["import", "export", "iat", "windows-api", "dynamic-linking", "packer"],
  objective: "Turn an import table into a list of possible capabilities, without claiming more than the imports can prove.",
  knowledge: [
    { lesson: "imports-exports", why: "The import table lists DLLs and functions the program links to." },
    { lesson: "dlls-and-apis", why: "Which Windows APIs do files, registry, network and UI." },
    { lesson: "loading-an-image", why: "The loader fills the IAT; LoadLibrary and GetProcAddress do the same at run time." },
  ],
  scenario: {
    file: "trainer01.exe, helper.dll, packed.exe",
    story: [
      "A quick capability summary is needed for three files. You read the import and export tables with the Import explorer and switch files with its sample picker.",
      "Keep one rule in mind: " + IMPORT_CAVEAT,
    ],
  },
  layout: "stack",
  Environment,
  tasks: [
    {
      id: "dlls",
      kind: "fields",
      prompt: "How many DLLs does `trainer01.exe` import from, and how many functions in total?",
      fields: [
        { label: "DLLs", check: (v) => numEq(v, pe("trainer01.exe").imports.length), answer: () => String(pe("trainer01.exe").imports.length), wrong: "2" },
        { label: "Functions", check: (v) => numEq(v, countFns("trainer01.exe")), answer: () => String(countFns("trainer01.exe")), wrong: "10" },
      ],
      hints: ["The DLL tab lists each DLL with its function count.", "Add up the function counts of all DLLs."],
      explain: () => `${pe("trainer01.exe").imports.length} DLLs: ${pe("trainer01.exe").imports.map((d) => `${d.dll} (${d.functions.length})`).join(", ")}. Many of the msvcrt.dll imports are just the C runtime.`,
    },
    {
      id: "caps",
      kind: "match",
      prompt: "Match each imported API with the capability group it belongs to.",
      rows: APIS.map((a) => `\`${a}\``),
      options: CATS.map((c) => CATEGORY_LABELS[c]),
      hints: ["The capability tab groups the imports. Find each API in a group.", "Internet* functions come from WININET.DLL; Reg* from ADVAPI32.dll."],
      explain: "Groups like these are where an analyst starts asking questions: which file, which key, which URL? The imports alone do not answer them.",
      correct: () => APIS.map((a) => CATS.map((c, i) => (report("trainer01.exe").groups.some((g) => g.category === c && g.apis.some((x) => x.name === a)) ? i : -1)).filter((i) => i >= 0)),
    },
    {
      id: "proof",
      kind: "choice",
      prompt: "trainer01.exe imports `InternetOpenUrlA`. What does that prove?",
      options: [
        "The program downloads files from the internet when it runs.",
        "The program can call this function. Whether, when and with what URL it does is not known yet.",
        "The program is a downloader.",
      ],
      why: ["An import can be in a path that never runs, such as a hidden switch.", "", "Many normal programs import network functions."],
      hints: ["Read the note at the top of the Import explorer.", "What would you need to see to prove a download?"],
      explain: () => `${IMPORT_CAVEAT} To prove use, find the call in a disassembler (cross-references to the IAT slot) or watch the network in a lab run.`,
      correct: () => 1,
    },
    {
      id: "exports",
      kind: "fields",
      prompt: "Switch to `helper.dll` and its Exports. How many exports have a name, and which ordinal has no name?",
      fields: [
        { label: "Named exports", check: (v) => numEq(v, namedExports().length), answer: () => String(namedExports().length), wrong: "4" },
        { label: "Ordinal without a name", check: (v) => numEq(v, ordinalOnly().ordinal), answer: () => String(ordinalOnly().ordinal), wrong: "1" },
      ],
      hints: ["Pick helper.dll in the sample list, then open the Exports tab.", "An export by ordinal only has a number and no name."],
      explain: () => `Named: ${namedExports().join(", ")}. Ordinal ${ordinalOnly().ordinal} has no name: callers must use GetProcAddress with the number. Hiding a function behind an ordinal makes it less obvious, but not hidden.`,
    },
    {
      id: "packed",
      kind: "fields",
      prompt: "Now `packed.exe`. How many functions does it import in total?",
      fields: [{ label: "Functions", check: (v) => numEq(v, countFns("packed.exe")), answer: () => String(countFns("packed.exe")), wrong: String(countFns("trainer01.exe")) }],
      hints: ["Pick packed.exe and count the functions in the DLL tab.", "It is about one per DLL, plus a few from KERNEL32."],
      explain: () => `Only ${countFns("packed.exe")}, against ${countFns("trainer01.exe")} in the unpacked program. A packer keeps one import per DLL so the loader maps the DLLs, and the stub finds the rest itself.`,
    },
    {
      id: "packed-why",
      kind: "choice",
      prompt: "Which two imports of packed.exe let its stub find all the other functions at run time?",
      options: ["`VirtualProtect` and `ExitProcess`", "`LoadLibraryA` and `GetProcAddress`", "`MessageBoxA` and `WSAStartup`"],
      hints: ["One loads a DLL by name, the other finds a function in it by name."],
      explain: "LoadLibraryA plus GetProcAddress can reach any API, so a short import table does not mean a small program. In a debugger, a breakpoint on GetProcAddress shows every name the stub asks for.",
      correct: () => (packedHas("LoadLibraryA") && packedHas("GetProcAddress") ? 1 : 0),
    },
  ],
  solution: () => [
    `trainer01.exe: ${pe("trainer01.exe").imports.length} DLLs, ${countFns("trainer01.exe")} functions.`,
    `Capabilities: ${APIS.map((a) => `${a} = ${report("trainer01.exe").groups.filter((g) => g.apis.some((x) => x.name === a) && CATS.includes(g.category)).map((g) => g.label).join(" / ")}`).join("; ")}.`,
    `An import proves the program can call a function, not that it does. ${IMPORT_CAVEAT}`,
    `helper.dll exports ${namedExports().join(", ")} by name and ordinal ${ordinalOnly().ordinal} without a name.`,
    `packed.exe imports only ${countFns("packed.exe")} functions; LoadLibraryA and GetProcAddress let the stub resolve the rest.`,
  ],
  explore: [
    "Compare the imphash of trainer01.exe and trainer01_fixed.exe in the `pe-explorer` widget. Why are they equal, and what would change it?",
    "In the `debugger` widget, the MessageBoxA call has no `add esp` after it. Which calling convention do Windows APIs use?",
    "`tiny64.exe` imports by ordinal and has a delay-load import. Find both in the Import explorer.",
  ],
});
