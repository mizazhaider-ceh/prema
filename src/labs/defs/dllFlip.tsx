import { useMemo, useState } from "react";
import { parsePE } from "../../engine/pe";
import { downloadBlob } from "../../widgets/static/shared/format";
import { HexPanel } from "../shared/HexPanel";
import { hexEq, hexN } from "../shared/check";
import { headerField, pe, sample } from "../shared/data";
import { defineLab } from "../shared/define";
import type { EnvProps, LabEvent } from "../shared/spec";

const FILE = "noexports.dll";
const DLL_BIT = 0x2000;
const lfanew = () => Number(headerField(FILE, "dos", "e_lfanew").value);
const charOff = () => headerField(FILE, "file", "Characteristics").offset;
const charVal = () => pe(FILE).fileHeader!.characteristics;
const newVal = () => charVal() & ~DLL_BIT;
/** the one byte that changes: the high byte of the little-endian 16-bit field */
const target = () => {
  const lo = charVal() & 0xff;
  const nlo = newVal() & 0xff;
  return lo !== nlo ? { off: charOff(), from: lo, to: nlo } : { off: charOff() + 1, from: charVal() >> 8, to: newVal() >> 8 };
};

function diff(a: Uint8Array, b: Uint8Array): number[] {
  const out: number[] = [];
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) out.push(i);
  return out;
}

/** The reparse event check: exactly the DLL bit cleared, nothing else, and the parser agrees. */
export function checkFlip(bytes: Uint8Array): true | { ok: false; msg: string } {
  const orig = sample(FILE);
  if (bytes.length !== orig.length) return { ok: false, msg: "The file length changed. Only overwrite bytes." };
  const d = diff(orig, bytes);
  if (!d.length) return { ok: false, msg: "No byte is changed yet." };
  const t = target();
  if (d.length > 1 || d[0] !== t.off) return { ok: false, msg: `You changed ${d.length} byte${d.length > 1 ? "s" : ""} (${d.map((o) => hexN(o)).join(", ")}). Change only the byte that holds the DLL bit.` };
  if (bytes[t.off] !== t.to) return { ok: false, msg: `The byte at ${hexN(t.off)} is now ${hexN(bytes[t.off], 2)}. Clear only bit 0x20 of that byte (the 0x2000 bit of the field).` };
  const p = parsePE(bytes);
  if (!p.isPE || p.isDll) return { ok: false, msg: "The parser still sees a DLL." };
  return true;
}

function Environment({ emit }: EnvProps) {
  const orig = sample(FILE);
  const [bytes, setBytes] = useState(() => orig.slice());
  const [parsed, setParsed] = useState(() => parsePE(orig));
  const changed = useMemo(() => new Set(diff(orig, bytes)), [orig, bytes]);
  const onEdit = (off: number, v: number) => {
    const next = bytes.slice();
    next[off] = v;
    setBytes(next);
  };
  const reparse = () => {
    const p = parsePE(bytes);
    setParsed(p);
    const e: LabEvent = { type: "dll-reparse", detail: { bytes } };
    emit(e);
  };
  const fh = parsed.fileHeader;
  return (
    <>
      <HexPanel
        data={bytes}
        title="noexports.dll (your copy)"
        sub="Edit mode: select a byte and type two hex digits. The original file is not changed."
        label="Editable hex view of noexports.dll"
        tag="Training file"
        rows={12}
        changed={changed}
        onEdit={onEdit}
        tools={
          <>
            <button type="button" className="btn btn-sm btn-primary" onClick={reparse}>
              Re-parse with the PE parser
            </button>
            <button type="button" className="btn btn-sm btn-ghost" disabled={!changed.size} onClick={() => { setBytes(orig.slice()); setParsed(parsePE(orig)); }}>
              Undo all edits
            </button>
          </>
        }
      />
      <section className="widget lab-panel" aria-label="Parser result">
        <header className="widget-head">
          <div>
            <h3 className="widget-title">What the PE parser sees</h3>
            <span className="widget-sub">Updated when you press Re-parse.</span>
          </div>
        </header>
        <div className="widget-body stack">
          <dl className="lab-kv">
            <dt>Changed bytes</dt>
            <dd>{changed.size ? [...changed].map((o) => `${hexN(o)}: ${hexN(orig[o], 2)} to ${hexN(bytes[o], 2)}`).join(", ") : "none"}</dd>
            <dt>Characteristics</dt>
            <dd>{fh ? `${hexN(fh.characteristics, 4)} (${fh.characteristicsFlags.join(", ")})` : "not readable"}</dd>
            <dt>isDll</dt>
            <dd>{String(parsed.isDll)}</dd>
            <dt>Exports</dt>
            <dd>{parsed.exports ? `${parsed.exports.functions.length}` : "none"}</dd>
          </dl>
          <div className="row">
            <button type="button" className="btn btn-sm" disabled={!changed.size} onClick={() => downloadBlob(bytes, "noexports_as_exe.exe")}>
              Download the patched copy
            </button>
            <span className="muted">Harmless training file. Only run files in your analysis VM.</span>
          </div>
        </div>
      </section>
    </>
  );
}

export default defineLab({
  id: "lab-dll-flip",
  title: "Turn a DLL into an EXE",
  level: "intermediate",
  track: "static",
  minutes: 25,
  summary: "Follow e_lfanew to the Characteristics field of noexports.dll, clear IMAGE_FILE_DLL (0x2000) in a hex view and confirm with the PE parser.",
  lessons: ["pe-overview", "dlls-and-apis", "running-samples"],
  concepts: ["dll", "coff-header", "endianness", "patching", "pe-format"],
  objective: "Find one header field by hand, change one bit in it, and prove with a parser that the file is now seen as an EXE.",
  knowledge: [
    { lesson: "pe-overview", why: "e_lfanew at 0x3C points to PE\\0\\0; the COFF file header follows; Characteristics is at +0x16 from the signature." },
    { lesson: "endianness", why: "A 16-bit field is stored low byte first." },
    { lesson: "running-samples", why: "Why analysts run a DLL with no exports as an EXE in a VM." },
  ],
  scenario: {
    file: FILE,
    story: [
      "`noexports.dll` has no export table, so `rundll32` has no function to call and you cannot easily run it in your lab VM.",
      "One trick: clear the DLL bit in the file header. Windows then loads it as a program and runs its entry point directly, where you can debug it. You work on a copy in the browser.",
    ],
  },
  layout: "stack",
  Environment,
  tasks: [
    {
      id: "lfanew",
      kind: "text",
      prompt: "Read the 32-bit little-endian value at offset 0x3C. Where does the PE signature start?",
      label: "e_lfanew (hex)",
      hints: ["Go to 0x3C. The inspector shows the 32-bit LE value.", "At that offset you should see 50 45 00 00 (PE\\0\\0)."],
      explain: () => `e_lfanew = ${hexN(lfanew())}. The PE signature is at ${hexN(lfanew())}, and the COFF file header starts 4 bytes later at ${hexN(lfanew() + 4)}.`,
      check: (v) => hexEq(v, lfanew()),
      answer: () => hexN(lfanew()),
      wrong: "0x3C",
    },
    {
      id: "offset",
      kind: "text",
      prompt: "Characteristics is the last field of the 20-byte COFF file header, at +0x12 from its start. At which file offset is it?",
      label: "Offset (hex)",
      hints: ["File header start = e_lfanew + 4.", "Machine (2) NumberOfSections (2) TimeDateStamp (4) PointerToSymbolTable (4) NumberOfSymbols (4) SizeOfOptionalHeader (2) = 18 = 0x12 bytes before Characteristics."],
      explain: () => `${hexN(lfanew())} + 4 + 0x12 = ${hexN(charOff())}. Counting field sizes like this works in any hex editor, no parser needed.`,
      check: (v) => hexEq(v, charOff()),
      answer: () => hexN(charOff()),
      wrong: hexN(lfanew() + 0x12),
    },
    {
      id: "value",
      kind: "fields",
      prompt: "Read Characteristics (16-bit little-endian). What is it now, and what is it with the DLL bit 0x2000 cleared?",
      fields: [
        { label: "Now (hex)", check: (v) => hexEq(v, charVal()), answer: () => hexN(charVal(), 4), wrong: hexN(((charVal() & 0xff) << 8) | (charVal() >> 8), 4) },
        { label: "Without 0x2000 (hex)", check: (v) => hexEq(v, newVal()), answer: () => hexN(newVal(), 4), wrong: hexN(charVal(), 4) },
      ],
      hints: ["The two bytes are stored low byte first: 0E 23 means 0x230E.", "value AND NOT 0x2000: only the 2 in 0x2xxx goes away."],
      explain: () => `${hexN(charVal(), 4)} AND NOT 0x2000 = ${hexN(newVal(), 4)}. All the other flags (executable image, 32-bit machine and so on) stay.`,
    },
    {
      id: "byte",
      kind: "fields",
      prompt: "Which single byte must change, and to what value?",
      fields: [
        { label: "Byte offset (hex)", check: (v) => hexEq(v, target().off), answer: () => hexN(target().off), wrong: hexN(charOff() === target().off ? charOff() + 1 : charOff()) },
        { label: "New byte (hex)", check: (v) => hexEq(v, target().to), answer: () => hexN(target().to, 2), wrong: hexN(target().from, 2) },
      ],
      hints: ["0x2000 is in the high byte of the field.", "Little-endian: the high byte is the second one."],
      explain: () => `Only the byte at ${hexN(target().off)} changes: ${hexN(target().from, 2)} to ${hexN(target().to, 2)}. A one-byte patch is easy to check and easy to undo.`,
    },
    {
      id: "patch",
      kind: "event",
      prompt: "Make the change in the hex view, then press **Re-parse with the PE parser**.",
      waiting: "Waiting for a re-parse with exactly the DLL bit cleared.",
      hints: ["Type the offset in Go to, select the byte and type the two new hex digits.", "Then press Re-parse. The parser panel must show isDll false."],
      explain: "The parser reads the same bytes Windows reads: with the DLL bit clear, the file is an EXE. Nothing else in the file had to change.",
      match: (e) => (e.type === "dll-reparse" && e.detail && (e.detail as { bytes?: unknown }).bytes instanceof Uint8Array ? checkFlip((e.detail as { bytes: Uint8Array }).bytes) : false),
      sample: () => {
        const b = sample(FILE).slice();
        b[target().off] = target().to;
        return { type: "dll-reparse", detail: { bytes: b } };
      },
    },
    {
      id: "why",
      kind: "choice",
      prompt: "When this patched file runs as a program, what code runs first?",
      options: [
        "Nothing: Windows refuses to run it.",
        "Its entry point, the code the DLL normally runs on load (DllMain via the CRT), now called as a program start.",
        "An export chosen by Windows.",
      ],
      hints: ["AddressOfEntryPoint did not change.", "There are no exports to choose from."],
      explain: "The same entry point now runs as a process start, without the arguments DllMain expects. It is a lab trick for debugging DLL start-up code; it can crash, and it only ever runs inside your VM.",
      correct: () => (pe(FILE).exports === null ? 1 : 2),
    },
  ],
  solution: () => [
    `0x3C: e_lfanew = ${hexN(lfanew())} (PE\\0\\0 there).`,
    `File header at ${hexN(lfanew() + 4)}; Characteristics at ${hexN(lfanew() + 4)} + 0x12 = ${hexN(charOff())}.`,
    `Bytes ${hexN(charVal() & 0xff, 2)} ${hexN(charVal() >> 8, 2)} = ${hexN(charVal(), 4)}. Clear 0x2000: ${hexN(newVal(), 4)}.`,
    `Change the byte at ${hexN(target().off)} from ${hexN(target().from, 2)} to ${hexN(target().to, 2)}, then re-parse: isDll is false.`,
  ],
  explore: [
    "Do the same with `helper.dll`. Its exports stay in the file: could a program still import them?",
    "What would change if you also set the Subsystem to 2 (GUI)? Find the Subsystem field offset with the same counting method.",
    "In x32dbg, load the patched copy and stop at the entry point. Compare it with loading the original DLL through a loader.",
  ],
});
