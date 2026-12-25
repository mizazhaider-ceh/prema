import { offsetToRva, rvaToOffset } from "../../engine/pe";
import AddressConverter from "../../widgets/static/AddressConverter";
import { hexEq, hexN, rng } from "../shared/check";
import { pe, section } from "../shared/data";
import type { LabCtx } from "../shared/spec";
import { defineLab } from "../shared/define";

const FILE = "trainer01.exe";
const base = () => Number(pe(FILE).optionalHeader!.imageBase);

/** Numbers generated from the learner's seed, always inside real sections of trainer01.exe. */
export function numbers(ctx: LabCtx) {
  const r = rng(ctx.seed);
  const inSec = (name: string) => {
    const s = section(FILE, name);
    const span = Math.min(s.virtualSize, s.sizeOfRawData);
    return (Math.floor(r() * (span / 4 - 1)) + 1) * 4;
  };
  const text = section(FILE, ".text");
  const rdata = section(FILE, ".rdata");
  const data = section(FILE, ".data");
  const bss = section(FILE, ".bss");
  const rvaText = text.virtualAddress + inSec(".text");
  const offRdata = rdata.pointerToRawData + inSec(".rdata");
  const rvaData = data.virtualAddress + inSec(".data");
  const aslrBase = (0x0040 + 0x10 + Math.floor(r() * 0x500)) * 0x10000;
  const rvaAslr = rdata.virtualAddress + inSec(".rdata");
  const rvaBss = bss.virtualAddress + (Math.floor(r() * (bss.virtualSize / 4 - 1)) + 1) * 4;
  const off1 = rvaToOffset(pe(FILE), rvaText).value!;
  const rva2 = offsetToRva(pe(FILE), offRdata).value!;
  const off4 = rvaToOffset(pe(FILE), rvaAslr).value!;
  return { rvaText, off1, offRdata, rva2, rvaData, va3: base() + rvaData, aslrBase, vaAslr: aslrBase + rvaAslr, rvaAslr, off4, rvaBss, bssRegion: rvaToOffset(pe(FILE), rvaBss).region };
}

function Environment() {
  return <AddressConverter config={{ sample: FILE }} />;
}

export default defineLab({
  id: "lab-rva",
  title: "Convert offsets, RVAs and VAs",
  level: "intermediate",
  track: "static",
  minutes: 25,
  seeded: true,
  summary: "Convert generated addresses between file offset, RVA and VA with trainer01.exe's real section table, also after ASLR moves the image.",
  lessons: ["rva-va-offsets", "virtual-memory", "aslr-dep-relocations"],
  concepts: ["rva", "va", "file-offset", "image-base", "aslr", "section-alignment"],
  objective: "Move between the three address worlds (the file, the image, memory) with the section table, by hand and quickly.",
  knowledge: [
    { lesson: "rva-va-offsets", why: "offset = RVA - VirtualAddress + PointerToRawData. VA = base + RVA." },
    { lesson: "virtual-memory", why: "The loader maps sections to memory at their VirtualAddress." },
    { lesson: "aslr-dep-relocations", why: "With ASLR the base changes. RVAs and offsets do not." },
  ],
  scenario: {
    file: FILE,
    story: [
      "A debugger shows an address in memory, a hex editor shows a file offset, and a disassembler shows addresses with the preferred base. You will need all three in the same hour.",
      "Your numbers below are generated for you on the real section table of `trainer01.exe`. Work them out by hand first, then check with the address converter.",
    ],
  },
  layout: "split",
  Environment,
  tasks: [
    {
      id: "rva-off",
      kind: "text",
      prompt: (c) => `RVA ${hexN(numbers(c).rvaText)} is code. At which file offset are its bytes?`,
      label: "File offset (hex)",
      hints: [".text starts at RVA 0x1000 in memory and at offset 0x400 in the file.", "offset = RVA - 0x1000 + 0x400."],
      explain: (c) => `${hexN(numbers(c).rvaText)} - ${hexN(section(FILE, ".text").virtualAddress)} + ${hexN(section(FILE, ".text").pointerToRawData)} = ${hexN(numbers(c).off1)}. Find the section, take the distance into it, add the section's file start.`,
      check: (v, c) => hexEq(v, numbers(c).off1),
      answer: (c) => hexN(numbers(c).off1),
      wrong: "0x0",
    },
    {
      id: "off-rva",
      kind: "text",
      prompt: (c) => `A hex editor shows a string at file offset ${hexN(numbers(c).offRdata)}. What is its RVA?`,
      label: "RVA (hex)",
      hints: ["Which section's raw data (PointerToRawData to PointerToRawData + SizeOfRawData) contains the offset?", "RVA = offset - PointerToRawData + VirtualAddress."],
      explain: (c) => `The offset is in .rdata: ${hexN(numbers(c).offRdata)} - ${hexN(section(FILE, ".rdata").pointerToRawData)} + ${hexN(section(FILE, ".rdata").virtualAddress)} = ${hexN(numbers(c).rva2)}.`,
      check: (v, c) => hexEq(v, numbers(c).rva2),
      answer: (c) => hexN(numbers(c).rva2),
      wrong: "0x0",
    },
    {
      id: "rva-va",
      kind: "text",
      prompt: (c) => `A global variable is at RVA ${hexN(numbers(c).rvaData)}. What is its VA when the program loads at its preferred ImageBase?`,
      label: "VA (hex)",
      hints: ["ImageBase is in the optional header. The address converter shows it too.", "VA = ImageBase + RVA."],
      explain: (c) => `${hexN(base(), 8)} + ${hexN(numbers(c).rvaData)} = ${hexN(numbers(c).va3, 8)}. This is the address IDA and Ghidra show by default.`,
      check: (v, c) => hexEq(v, numbers(c).va3),
      answer: (c) => hexN(numbers(c).va3, 8),
      wrong: "0x0",
    },
    {
      id: "aslr",
      kind: "fields",
      prompt: (c) => `This time ASLR loaded the image at ${hexN(numbers(c).aslrBase, 8)}. The debugger shows data at VA ${hexN(numbers(c).vaAslr, 8)}. Give its RVA and its file offset.`,
      fields: [
        { label: "RVA (hex)", check: (v, c) => hexEq(v, numbers(c).rvaAslr), answer: (c) => hexN(numbers(c).rvaAslr), wrong: "0x0" },
        { label: "File offset (hex)", check: (v, c) => hexEq(v, numbers(c).off4), answer: (c) => hexN(numbers(c).off4), wrong: "0x0" },
      ],
      hints: ["Subtract the actual load address, not the ImageBase in the file.", "Then convert the RVA to a file offset with the section table."],
      explain: (c) => `RVA = ${hexN(numbers(c).vaAslr, 8)} - ${hexN(numbers(c).aslrBase, 8)} = ${hexN(numbers(c).rvaAslr)}, which is in .rdata at offset ${hexN(numbers(c).off4)}. In the address converter you can set a different load address.`,
    },
    {
      id: "bss",
      kind: "choice",
      prompt: (c) => `RVA ${hexN(numbers(c).rvaBss)} is in \`.bss\`. Which file offset holds its bytes?`,
      options: ["The offset RVA - VirtualAddress + PointerToRawData", "None: .bss has no bytes in the file, it exists in memory only", "The same number as the RVA"],
      hints: ["Look at SizeOfRawData of .bss.", "The address converter names the region of each address."],
      explain: "The address is valid in memory, but there is nothing in the file to point at. The loader creates it filled with zeros.",
      correct: (c) => (numbers(c).bssRegion === "memory-only" ? 1 : 0),
    },
    {
      id: "aslr-offset",
      kind: "choice",
      prompt: "When ASLR loads the image at a new base, which numbers change?",
      options: ["Only VAs", "VAs and RVAs", "VAs, RVAs and file offsets", "Nothing"],
      hints: ["An RVA is relative to the start of the image.", "The file on disk does not change when it is loaded."],
      explain: "Only VAs move. RVAs and offsets are fixed by the file. That is why reports and tools give RVAs, and why you rebase a disassembler to match a debugger.",
      correct: () => 0,
    },
  ],
  solution: (c) => {
    const n = numbers(c);
    return [
      `Section table: .text RVA ${hexN(section(FILE, ".text").virtualAddress)} at offset ${hexN(section(FILE, ".text").pointerToRawData)}; .rdata RVA ${hexN(section(FILE, ".rdata").virtualAddress)} at offset ${hexN(section(FILE, ".rdata").pointerToRawData)}; ImageBase ${hexN(base(), 8)}.`,
      `RVA ${hexN(n.rvaText)} is in .text: offset ${hexN(n.off1)}.`,
      `Offset ${hexN(n.offRdata)} is in .rdata: RVA ${hexN(n.rva2)}.`,
      `RVA ${hexN(n.rvaData)}: VA ${hexN(n.va3, 8)}.`,
      `Base ${hexN(n.aslrBase, 8)}: VA ${hexN(n.vaAslr, 8)} is RVA ${hexN(n.rvaAslr)}, offset ${hexN(n.off4)}.`,
      `RVA ${hexN(n.rvaBss)} in .bss: memory only. ASLR changes VAs only.`,
    ];
  },
  explore: [
    "Use the converter's practice tab for more random questions on other samples, such as `helper.dll` with its unusual ImageBase.",
    "Find the RVA of the ASCII flag from the `lab-strings` lab and convert it to a VA.",
    "In x32dbg, the module's base is in the Memory Map. How do you get from an address in the debugger to the same spot in Ghidra?",
  ],
});
