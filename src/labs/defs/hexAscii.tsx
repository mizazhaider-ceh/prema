import { textToBytes } from "../../engine/bytes";
import { HexPanel } from "../shared/HexPanel";
import { hexEq, hexN, lazy, numEq, textEq } from "../shared/check";
import { defineLab } from "../shared/define";

// field_note.dat: an original training data file built from plain parts, so every answer is computed from these bytes.
export const FIELD_NOTE = lazy(() => {
  const ascii = (s: string) => Array.from(textToBytes(s, "ascii").bytes);
  const text = "Meet at gate 7 after the scan.";
  const flag = "MIH{hex_is_just_bytes}";
  const out: number[] = [];
  out.push(...ascii("FNOT"));
  out.push(2, 0, 0, 0); // version, 32-bit little-endian
  out.push(text.length & 0xff, text.length >> 8); // text length, 16-bit little-endian
  out.push(...ascii(text), 0);
  while (out.length < 0x30) out.push(0);
  out.push(0x13, 0x37, 0xc0, 0xde, 0x7f, 0x00, 0xff, 0x10, 0x4d, 0x49, 0x48, 0x00, 0x0a, 0x0d, 0x20, 0x09); // noise, with a false "MIH" start
  while (out.length < 0x52) out.push(0xcc);
  out.push(...ascii(flag), 0);
  while (out.length < 0x80) out.push(0);
  return new Uint8Array(out);
});

const data = () => FIELD_NOTE();
const u16 = (o: number) => data()[o] | (data()[o + 1] << 8);
const u32 = (o: number) => (data()[o] | (data()[o + 1] << 8) | (data()[o + 2] << 16) | (data()[o + 3] << 24)) >>> 0;
const cstr = (o: number) => {
  let s = "";
  for (let i = o; i < data().length && data()[i] !== 0; i++) s += String.fromCharCode(data()[i]);
  return s;
};
/** first offset where the four bytes 4D 49 48 7B ("MIH{") start */
export const flagOffset = () => {
  const d = data();
  for (let i = 0; i + 3 < d.length; i++) if (d[i] === 0x4d && d[i + 1] === 0x49 && d[i + 2] === 0x48 && d[i + 3] === 0x7b) return i;
  return -1;
};
const TEXT_AT = 0x0a;

function Environment() {
  return (
    <HexPanel
      data={data()}
      title="field_note.dat"
      sub="128 bytes. Click a byte, drag to select, or use the arrow keys."
      label="Hex view of field_note.dat"
      tag="Training file"
      rows={16}
      foot="Left: offsets and hex bytes. Right of the bytes: the same bytes as ASCII, with a dot for bytes that are not printable."
    />
  );
}

export default defineLab({
  id: "lab-hex-ascii",
  title: "Read a hex dump",
  level: "beginner",
  track: "foundations",
  minutes: 20,
  summary: "Read bytes, offsets and little-endian numbers in a hex dump, decode ASCII text and find a MIH{} flag by its bytes.",
  lessons: ["bits-bytes-hex", "text-encodings", "endianness"],
  concepts: ["hex", "byte", "ascii", "endianness", "null-terminator"],
  objective: "Read a small unknown file byte by byte: decode its text, read its numbers in the right byte order and find a flag by its hex bytes.",
  knowledge: [
    { lesson: "bits-bytes-hex", why: "One byte is two hex digits. Offsets count from 0." },
    { lesson: "text-encodings", why: "ASCII maps each character to one byte. 0x00 ends a C string." },
    { lesson: "endianness", why: "x86 stores numbers with the lowest byte first." },
  ],
  scenario: {
    file: "field_note.dat",
    story: [
      "A training program left a small file called `field_note.dat` in its folder. No tool knows its format.",
      "You read the raw bytes yourself. The first bytes often name the format, numbers sit next to text, and text ends with a 00 byte.",
    ],
  },
  layout: "split",
  Environment,
  tasks: [
    {
      id: "magic",
      kind: "text",
      prompt: "The first 4 bytes are a format marker. What ASCII text do they spell?",
      label: "4 characters",
      hints: ["Look at offset 0x00 to 0x03 in the ASCII column.", "46 is 'F' and 4E is 'N' in ASCII."],
      explain: "The bytes are 46 4E 4F 54. Many formats start with a short readable marker like this, called magic bytes.",
      check: (v) => textEq(v, cstr(0).slice(0, 4)),
      answer: () => cstr(0).slice(0, 4),
      wrong: "TONF",
    },
    {
      id: "version",
      kind: "text",
      prompt: "Offset 0x04 holds a 32-bit little-endian number (4 bytes). What is its value in decimal?",
      label: "Value (decimal)",
      hints: ["Read the 4 bytes at 0x04 to 0x07.", "Little-endian: the first byte is the lowest. Write the bytes backwards to read the number."],
      explain: () => `The bytes are 02 00 00 00. Backwards that is 0x00000002, so the value is 2. Read the other way (big-endian) it would be 33554432.`,
      check: (v) => (numEq(v, u32(4)) === true ? true : numEq(v, 0x02000000) === true ? { ok: false, msg: "That is the big-endian reading. x86 files store the lowest byte first." } : false),
      answer: () => String(u32(4)),
      wrong: "33554432",
    },
    {
      id: "text",
      kind: "text",
      prompt: "A text starts at offset 0x0A and ends at the first 00 byte. Decode it.",
      label: "Text",
      mono: false,
      hints: ["Select from 0x0A to the byte before the first 00 after it. The inspector shows the selected text.", "Spaces are byte 20. A full stop is byte 2E."],
      explain: "A C string is just bytes followed by one 00 byte, the null terminator. The 00 is not part of the text.",
      check: (v) => textEq(v, cstr(TEXT_AT)),
      answer: () => cstr(TEXT_AT),
      wrong: "Meet at gate 7",
    },
    {
      id: "count",
      kind: "text",
      prompt: "How many bytes long is that text, without the 00? Check your count with the 16-bit little-endian number at offset 0x08.",
      label: "Length (decimal)",
      hints: ["Count from 0x0A up to the offset of the 00 byte, then subtract: end minus start.", "The two bytes at 0x08 are the length, lowest byte first."],
      explain: () => `The 00 is at ${hexN(TEXT_AT + cstr(TEXT_AT).length)}. ${hexN(TEXT_AT + cstr(TEXT_AT).length)} minus 0x0A is ${cstr(TEXT_AT).length}, and the length field at 0x08 says ${u16(8)} too. Formats often store a length before the data.`,
      check: (v) => (numEq(v, cstr(TEXT_AT).length) === true ? true : numEq(v, cstr(TEXT_AT).length + 1) === true ? { ok: false, msg: "One too many: do not count the 00 at the end." } : false),
      answer: () => String(cstr(TEXT_AT).length),
      wrong: String(cstr(TEXT_AT).length + 1),
    },
    {
      id: "flag-offset",
      kind: "text",
      prompt: "A flag starts with the 4 characters `MIH{`, which are the bytes 4D 49 48 7B. At which offset does the flag start (hex)?",
      label: "Offset (hex)",
      hints: ["Scan the hex columns for 4D 49 48. One of them is a false start: the next byte must be 7B.", "The offset of a byte is its row offset plus its column."],
      explain: () => `The flag starts at ${hexN(flagOffset())}. At 0x38 there is also 4D 49 48, but it is followed by 00, so it is not a flag. Searching for 4 bytes is safer than searching for 3.`,
      check: (v) => (hexEq(v, flagOffset()) === true ? true : hexEq(v, 0x38) === true ? { ok: false, msg: "That 4D 49 48 is followed by 00, not 7B. Look further." } : hexEq(v, flagOffset())),
      answer: () => hexN(flagOffset()),
      wrong: "0x38",
    },
    {
      id: "flag",
      kind: "text",
      prompt: "Decode the whole flag, from `MIH{` to the closing `}`.",
      label: "Flag",
      placeholder: "MIH{...}",
      hints: ["Select from the flag offset to the 7D byte ('}').", "5F is the underscore character."],
      explain: "You found the flag by its bytes, without trusting any tool that interprets the file. This is how analysts check what a tool claims.",
      check: (v) => textEq(v, cstr(flagOffset())),
      answer: () => cstr(flagOffset()),
      wrong: "MIH{hex_is_bytes}",
    },
  ],
  solution: () => [
    `Offset 0x00 to 0x03: 46 4E 4F 54 = "${cstr(0).slice(0, 4)}", the format marker.`,
    `Offset 0x04 to 0x07: 02 00 00 00. Little-endian, so read it as 0x00000002 = ${u32(4)}.`,
    `Offset 0x08 to 0x09: ${hexN(data()[8], 2).slice(2)} 00 = ${u16(8)}, the length of the text.`,
    `Offset 0x0A: the text "${cstr(TEXT_AT)}", then the 00 at ${hexN(TEXT_AT + cstr(TEXT_AT).length)}. ${cstr(TEXT_AT).length} bytes.`,
    `Offset 0x30 to 0x3F: bytes that are not text. 4D 49 48 at 0x38 is a false start (00 follows).`,
    `Offset ${hexN(flagOffset())}: 4D 49 48 7B ... 7D 00 = "${cstr(flagOffset())}".`,
  ],
  explore: [
    "Open the `encoding-lab` widget and type the flag: see the same bytes as ASCII, and twice as many bytes as UTF-16LE.",
    "In the `hex-viewer` widget, open `trainer01.exe` and search the ASCII text `MIH{`: you will find a flag in a real PE file.",
    "Write the number 2 as a 32-bit value on paper in both byte orders. Which one does x86 use, and why does it matter when you read a dump?",
  ],
});
