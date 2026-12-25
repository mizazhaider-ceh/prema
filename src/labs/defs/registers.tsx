import { AsmRunBlock } from "../../widgets/cpu";
import { hex8, valueEq } from "../shared/check";
import { afterLine, lineOf } from "../shared/cpu";
import { defineLab } from "../shared/define";

export const TRACE = `; trace.asm: predict every register, then step
mov eax, 0x11223344
mov ebx, eax
mov bl, 0xFF          ; only the low 8 bits of EBX
mov ecx, 7
imul ecx, ecx, 6
add eax, ecx
xchg eax, ebx
shr eax, 8
mov dx, 0xBEEF        ; only the low 16 bits of EDX
movzx esi, dl
lea edi, [ecx+ecx*2+1]`;

const at = (needle: string) => afterLine(TRACE, lineOf(TRACE, needle));
const reg = (needle: string, r: "eax" | "ebx" | "ecx" | "edx" | "esi" | "edi") => at(needle).regs[r];
const HINT_HEX = "Registers are 32 bits: write 8 hex digits, for example 0x0000002A. Leading zeros are optional.";

function Environment() {
  return <AsmRunBlock code={TRACE} title="trace.asm on the teaching CPU" />;
}

export default defineLab({
  id: "lab-registers",
  title: "Trace the registers",
  level: "intermediate",
  track: "assembly",
  minutes: 25,
  summary: "Predict register values through mov, partial registers, imul, add, xchg, shr, movzx and lea, then check them on the CPU simulator.",
  lessons: ["registers", "operands-and-addressing", "arithmetic-and-logic", "cpu-architecture"],
  concepts: ["register", "eax", "mov", "lea", "add", "shr"],
  objective: "Follow values through registers instruction by instruction, including the parts of a register (AL, BL, DX) that trip people up.",
  knowledge: [
    { lesson: "registers", why: "EAX, AX, AH and AL are views of the same register." },
    { lesson: "operands-and-addressing", why: "lea computes an address expression without reading memory." },
    { lesson: "arithmetic-and-logic", why: "imul, add, shr and movzx." },
  ],
  scenario: {
    file: "trace.asm",
    story: [
      "Reading a disassembly means keeping a few register values in your head. This short program uses the instructions you will meet most.",
      "Write your prediction first, then step through the program on the CPU simulator. Every register starts at 0.",
    ],
  },
  layout: "split",
  Environment,
  tasks: [
    {
      id: "bl",
      kind: "text",
      prompt: "After `mov bl, 0xFF`, what is EBX?",
      label: "EBX (hex)",
      hints: ["`mov ebx, eax` copied 0x11223344 first.", "Writing BL changes only the lowest byte. The upper 24 bits stay."],
      explain: () => `EBX = ${hex8(reg("mov bl", "ebx"))}. An 8-bit write keeps the rest of the 32-bit register. (A 32-bit write, like mov ebx, ..., replaces all of it.)`,
      check: (v) => (valueEq(v, reg("mov bl", "ebx")) === true ? true : valueEq(v, 0xff) === true ? { ok: false, msg: "Writing BL does not clear the upper bits of EBX." } : valueEq(v, reg("mov bl", "ebx"))),
      answer: () => hex8(reg("mov bl", "ebx")),
      wrong: "0x000000FF",
    },
    {
      id: "imul",
      kind: "fields",
      prompt: "What are ECX after `imul ecx, ecx, 6` and EAX after `add eax, ecx`?",
      fields: [
        { label: "ECX (hex)", check: (v) => valueEq(v, reg("imul", "ecx")), answer: () => hex8(reg("imul", "ecx")), wrong: "0x00000042" },
        { label: "EAX (hex)", check: (v) => valueEq(v, reg("add eax", "eax")), answer: () => hex8(reg("add eax", "eax")), wrong: "0x11223386" },
      ],
      hints: ["The three-operand imul is ECX = ECX * 6 = 7 * 6.", "42 decimal is 0x2A. Add 0x2A to 0x11223344.", HINT_HEX],
      explain: () => `ECX = 7 * 6 = 42 = ${hex8(reg("imul", "ecx"))}. EAX = 0x11223344 + 0x2A = ${hex8(reg("add eax", "eax"))}. Careful with decimal and hex: 42 is not 0x42.`,
    },
    {
      id: "xchg",
      kind: "fields",
      prompt: "After `xchg eax, ebx`, what are EAX and EBX?",
      fields: [
        { label: "EAX (hex)", check: (v) => valueEq(v, reg("xchg", "eax")), answer: () => hex8(reg("xchg", "eax")), wrong: hex8(reg("add eax", "eax")) },
        { label: "EBX (hex)", check: (v) => valueEq(v, reg("xchg", "ebx")), answer: () => hex8(reg("xchg", "ebx")), wrong: hex8(reg("mov bl", "ebx")) },
      ],
      hints: ["xchg swaps the two registers.", "Before the swap: EAX is the sum from the last task, EBX is still 0x112233FF."],
      explain: () => `They swap: EAX = ${hex8(reg("xchg", "eax"))}, EBX = ${hex8(reg("xchg", "ebx"))}.`,
    },
    {
      id: "shr",
      kind: "text",
      prompt: "After `shr eax, 8`, what is EAX?",
      label: "EAX (hex)",
      hints: ["Shift right by 8 bits = 2 hex digits move right. The lowest byte falls off.", "Zeros come in from the left."],
      explain: () => `${hex8(reg("xchg", "eax"))} becomes ${hex8(reg("shr", "eax"))}: the same as an unsigned divide by 256. Compilers use shr for that.`,
      check: (v) => valueEq(v, reg("shr", "eax")),
      answer: () => hex8(reg("shr", "eax")),
      wrong: "0x22334400",
    },
    {
      id: "partial",
      kind: "fields",
      prompt: "After `mov dx, 0xBEEF` and `movzx esi, dl`: what are EDX and ESI?",
      fields: [
        { label: "EDX (hex)", check: (v) => valueEq(v, reg("movzx", "edx")), answer: () => hex8(reg("movzx", "edx")), wrong: "0xBEEF0000" },
        { label: "ESI (hex)", check: (v) => valueEq(v, reg("movzx", "esi")), answer: () => hex8(reg("movzx", "esi")), wrong: "0xFFFFFFEF" },
      ],
      hints: ["EDX was 0 before. DX is its low 16 bits; DL is the low 8 bits.", "movzx fills the upper bits with zeros. (movsx would copy the sign bit.)"],
      explain: () => `EDX = ${hex8(reg("movzx", "edx"))}. DL = 0xEF, and movzx gives ESI = ${hex8(reg("movzx", "esi"))}. With movsx, ESI would be 0xFFFFFFEF because 0xEF has its top bit set.`,
    },
    {
      id: "lea",
      kind: "text",
      prompt: "Last line: `lea edi, [ecx+ecx*2+1]`. What is EDI?",
      label: "EDI (hex)",
      hints: ["lea does the address math and stores the result. It does not read memory.", "ECX is still 42: 42 + 84 + 1."],
      explain: () => `EDI = 42 * 3 + 1 = ${reg("lea", "edi")} = ${hex8(reg("lea", "edi"))}. Compilers often use lea for small multiplications like this.`,
      check: (v) => valueEq(v, reg("lea", "edi")),
      answer: () => hex8(reg("lea", "edi")),
      wrong: "0x0000002A",
    },
  ],
  solution: () => {
    const lines = ["mov bl", "imul", "add eax", "xchg", "shr", "mov dx", "movzx", "lea"];
    return lines.map((l) => {
      const s = at(l).regs;
      return `After \`${TRACE.split("\n")[lineOf(TRACE, l) - 1].split(";")[0].trim()}\`: EAX ${hex8(s.eax)}, EBX ${hex8(s.ebx)}, ECX ${hex8(s.ecx)}, EDX ${hex8(s.edx)}, ESI ${hex8(s.esi)}, EDI ${hex8(s.edi)}.`;
    });
  },
  explore: [
    "Change `movzx` to `movsx` in the simulator and run again. What is ESI now?",
    "Add `mov ah, 0x12` after the xchg. Which bits of EAX change?",
    "Open the `cpu-sim` widget and step its presets with the Bytes column on: see how long each instruction's encoding is.",
  ],
});
