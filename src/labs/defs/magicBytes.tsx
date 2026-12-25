import { MAGIC_SIGNATURES, identify, scanEmbedded } from "../../engine/bytes";
import MagicBytes from "../../widgets/static/MagicBytes";
import { bytesEq, hexBytes, hexEq, hexN } from "../shared/check";
import { pe, sample } from "../shared/data";
import { defineLab } from "../shared/define";

const sig = (id: string) => {
  const s = MAGIC_SIGNATURES.find((x) => x.id === id);
  if (!s) throw new Error(id);
  return s;
};
/** Four typed signatures in a fixed order. */
const TYPED = ["pdf", "elf", "gif89a", "zip"];
const NAMES = ["PDF document", "ELF executable", "GIF image (89a)", "ZIP archive", "PNG image", "Windows PE executable"];
const OPTIONS = NAMES.map((n) => MAGIC_SIGNATURES.find((s) => s.name === n)!.name);
const typedCorrect = () => TYPED.map((id) => OPTIONS.indexOf(sig(id).name));

const png = () => scanEmbedded(sample("overlay.exe")).find((m) => m.id === "png")!;
const overlay = () => pe("overlay.exe").overlay!;
const firstTwo = (name: string) => Array.from(sample(name).slice(0, 2));

function Environment() {
  return (
    <>
      <section className="widget lab-panel" aria-label="Typed signatures">
        <header className="widget-head">
          <div>
            <h3 className="widget-title">Bytes from four unknown files</h3>
            <span className="widget-sub">The first bytes of each file, copied from a hex editor.</span>
          </div>
          <span className="sim-label">Training data</span>
        </header>
        <div className="widget-body">
          <ol className="lab-sigs">
            {TYPED.map((id, i) => (
              <li key={id}>
                <span>File {String.fromCharCode(65 + i)}</span>
                <span className="mono">{hexBytes(sig(id).bytes)} ...</span>
              </li>
            ))}
          </ol>
        </div>
        <footer className="widget-foot">Tip: in the Magic bytes widget below you can paste bytes to identify them.</footer>
      </section>
      <MagicBytes config={{ sample: "overlay.exe" }} />
    </>
  );
}

export default defineLab({
  id: "lab-magic-bytes",
  title: "Identify files by their magic bytes",
  level: "beginner",
  track: "static",
  minutes: 20,
  summary: "Name file types from their first bytes, see why MZ does not tell an EXE from a DLL, and find a PNG hidden in overlay.exe.",
  lessons: ["file-identification", "how-computers-run-programs"],
  concepts: ["magic-bytes", "overlay", "pe-format"],
  objective: "Identify files by their first bytes instead of their names, and find a file hidden inside another file.",
  knowledge: [
    { lesson: "file-identification", why: "Magic bytes, why extensions lie, embedded files." },
    { lesson: "how-computers-run-programs", why: "What makes a file a program: the PE format starts with MZ." },
  ],
  scenario: {
    file: "overlay.exe",
    story: [
      "A shared folder holds files with wrong or missing extensions. One program, `overlay.exe`, is bigger than its sections explain.",
      "You check the bytes, not the names: the first bytes say what a file is, and a scan finds files packed inside it.",
    ],
  },
  layout: "stack",
  Environment,
  tasks: [
    {
      id: "typed",
      kind: "match",
      prompt: "Name the type of each of the four unknown files from its first bytes.",
      rows: TYPED.map((id, i) => `File ${String.fromCharCode(65 + i)}: \`${hexBytes(sig(id).bytes)}\``),
      options: OPTIONS,
      hints: ["Read the bytes as ASCII: 25 50 44 46 is `%PDF`, 47 49 46 38 is `GIF8`.", "7F 45 4C 46 is a 7F byte then `ELF`. 50 4B is `PK`, the initials of the ZIP format's author."],
      explain: "Most signatures are short ASCII words at offset 0. Tools like DIE and the `file` command check exactly these bytes.",
      correct: typedCorrect,
    },
    {
      id: "mz",
      kind: "text",
      prompt: "Pick `helper.dll` in the widget. What are its first two bytes (hex)?",
      label: "Two bytes",
      placeholder: "4D 5A",
      hints: ["Choose helper.dll in the sample list and read the first two bytes.", "They are the same as for every Windows program: the letters M and Z."],
      explain: () => `helper.dll starts with ${hexBytes(firstTwo("helper.dll"))}, exactly like trainer01.exe. MZ only says "DOS or PE header".`,
      check: (v) => bytesEq(v, firstTwo("helper.dll")),
      answer: () => hexBytes(firstTwo("helper.dll")),
      wrong: "50 45",
    },
    {
      id: "dll",
      kind: "choice",
      prompt: "Can the first bytes alone tell you that `helper.dll` is a DLL and `trainer01.exe` is an EXE?",
      options: [
        "Yes: DLL files start with different magic bytes.",
        "No: both start with MZ. The DLL flag (0x2000) in the PE file header's Characteristics tells them apart.",
        "Yes: the file extension is part of the magic bytes.",
      ],
      why: ["Both files start with 4D 5A.", "", "The name is not stored in the bytes that identify the format."],
      hints: ["Compare the first bytes of both files in the widget.", "Where does a PE file say whether it is a DLL? Think of the COFF file header."],
      explain: "Magic bytes name the format (PE), not the role. The IMAGE_FILE_DLL bit in Characteristics says DLL. The lab-dll-flip lab changes exactly that bit.",
      correct: () => (identify(sample("helper.dll"))[0]?.id === identify(sample("trainer01.exe"))[0]?.id && pe("helper.dll").isDll && !pe("trainer01.exe").isDll ? 1 : 0),
    },
    {
      id: "png-offset",
      kind: "text",
      prompt: "`overlay.exe` hides a PNG image. At which file offset does the PNG start (hex)?",
      label: "Offset (hex)",
      hints: ["The widget scans for embedded files. Look for PNG image in the list.", "A PNG starts with 89 50 4E 47 (`.PNG`)."],
      explain: () => `The PNG signature 89 50 4E 47 0D 0A 1A 0A starts at ${hexN(png().offset)}. A scan for signatures past offset 0 finds files that were glued on or packed inside.`,
      check: (v) => hexEq(v, png().offset),
      answer: () => hexN(png().offset),
      wrong: hexN(overlay().offset),
    },
    {
      id: "overlay",
      kind: "fields",
      prompt: "The PNG lives in the overlay: bytes after the last section. Where does the overlay start, and how far into the overlay is the PNG?",
      fields: [
        { label: "Overlay start (hex)", check: (v) => hexEq(v, overlay().offset), answer: () => hexN(overlay().offset), wrong: "0x0" },
        { label: "PNG offset minus overlay start (hex)", check: (v) => hexEq(v, png().offset - overlay().offset), answer: () => hexN(png().offset - overlay().offset), wrong: "0x0" },
      ],
      hints: ["The widget shows the overlay, or compute it: the end of the last section's raw data (PointerToRawData + SizeOfRawData of .reloc).", "Subtract the overlay start from the PNG offset."],
      explain: () => `The last section ends at ${hexN(overlay().offset)}, so the overlay is ${overlay().size} bytes from there. The first ${png().offset - overlay().offset} bytes of the overlay are a text marker, then the PNG starts. The loader never maps an overlay, so the program must read its own file to use it.`,
    },
  ],
  solution: () => [
    `File A ${hexBytes(sig("pdf").bytes)} = %PDF, a PDF. File B ${hexBytes(sig("elf").bytes)} = ELF. File C ${hexBytes(sig("gif89a").bytes)} = GIF89a. File D ${hexBytes(sig("zip").bytes)} = PK, a ZIP.`,
    `helper.dll and trainer01.exe both start with ${hexBytes(firstTwo("helper.dll"))} (MZ). The DLL role is the 0x2000 bit in the file header's Characteristics.`,
    `overlay.exe: the last section ends at ${hexN(overlay().offset)}. The overlay is ${overlay().size} bytes.`,
    `A PNG signature starts at ${hexN(png().offset)}, which is ${hexN(png().offset - overlay().offset)} bytes into the overlay.`,
  ],
  explore: [
    "Use the `hex-viewer` widget on `overlay.exe`, go to the overlay offset and read the text marker before the PNG.",
    "Open `packed.exe` in the Magic bytes widget. Which embedded signatures does it show, and are they real files or icons from the resources?",
    "Why do analysts report the SHA-256 of an embedded file separately from the SHA-256 of the whole file?",
  ],
});
