import { assemble } from "../../engine/x86";
import { StackLab } from "../../widgets/cpu";
import { STACK_PRESETS } from "../../widgets/cpu/StackLab";
import { hex8, lazy, valueEq } from "../shared/check";
import { afterLine, lineOf } from "../shared/cpu";
import { defineLab } from "../shared/define";

/** The stack lab's own "prologue / epilogue" preset: the lab checks the same program the widget runs. */
const SRC = () => STACK_PRESETS.find((p) => p.id === "frame")!.code;
const at = (needle: string, nth = 0) => afterLine(SRC(), lineOf(SRC(), needle, nth));
const retAddr = lazy(() => {
  const p = assemble(SRC());
  const call = p.instructions.find((i) => i.op === "call")!;
  return call.addr + call.size;
});

function Environment() {
  return <StackLab config={{ program: "frame" }} />;
}

export default defineLab({
  id: "lab-stack-frames",
  title: "Predict a stack frame",
  level: "intermediate",
  track: "assembly",
  minutes: 25,
  summary: "Predict ESP, EBP and every stack slot through push, call, the prologue, locals, the epilogue and ret, then check on the stack lab.",
  lessons: ["stack-instructions", "calling-conventions", "stack-and-heap", "memory-corruption", "memory-bugs"],
  concepts: ["stack", "stack-frame", "esp", "ebp", "push", "call", "ret", "prologue", "epilogue", "cdecl"],
  objective: "Draw a function's stack frame from its code: where the arguments, the return address, the saved EBP and the locals are.",
  knowledge: [
    { lesson: "stack-instructions", why: "push: ESP - 4 then store. pop: load then ESP + 4. call pushes the return address." },
    { lesson: "calling-conventions", why: "cdecl: arguments pushed right to left, caller cleans up." },
    { lesson: "stack-and-heap", why: "[ebp+8] is the first argument, [ebp-4] the first local." },
  ],
  scenario: {
    file: "mix (stack lab program)",
    story: [
      "A function `mix(0x12, 0x30)` is called the cdecl way. In a debugger you will often stop in the middle of such a function and must know what each stack slot holds.",
      "ESP starts at 0x0019FF80. Predict each value, then use the stack lab (it has a predict mode too) to check.",
    ],
  },
  layout: "split",
  Environment,
  tasks: [
    {
      id: "pushes",
      kind: "text",
      prompt: "ESP starts at 0x0019FF80. What is ESP after `push 0x30` and `push 0x12`?",
      label: "ESP (hex)",
      hints: ["Each push of a 32-bit value takes 4 bytes.", "The stack grows down: ESP gets smaller."],
      explain: () => `0x0019FF80 - 8 = ${hex8(at("push 0x12").regs.esp)}. Argument 1 (0x12) is at the lowest address because it was pushed last.`,
      check: (v) => valueEq(v, at("push 0x12").regs.esp),
      answer: () => hex8(at("push 0x12").regs.esp),
      wrong: "0x0019FF88",
    },
    {
      id: "call",
      kind: "fields",
      prompt: "`call mix` runs. What are ESP and the value at [esp] now?",
      fields: [
        { label: "ESP (hex)", check: (v) => valueEq(v, at("call mix").regs.esp), answer: () => hex8(at("call mix").regs.esp), wrong: hex8(at("push 0x12").regs.esp) },
        { label: "[esp] (hex)", check: (v) => valueEq(v, at("call mix").mem(at("call mix").regs.esp) ?? -1), answer: () => hex8(retAddr()), wrong: "0x00000012" },
      ],
      hints: ["call pushes the address of the next instruction, then jumps.", "Code starts at 0x00401000. The next instruction is add esp, 8."],
      explain: () => `call pushed the return address ${hex8(retAddr())}, the address of \`add esp, 8\`. ESP = ${hex8(at("call mix").regs.esp)}. Overwriting this slot is what a stack buffer overflow aims at.`,
    },
    {
      id: "frame",
      kind: "fields",
      prompt: "After `push ebp` and `mov ebp, esp`: what is EBP, and what is at [ebp+8]?",
      fields: [
        { label: "EBP (hex)", check: (v) => valueEq(v, at("mov ebp, esp").regs.ebp), answer: () => hex8(at("mov ebp, esp").regs.ebp), wrong: hex8(at("call mix").regs.esp) },
        { label: "[ebp+8] (hex)", check: (v) => valueEq(v, at("mov ebp, esp").mem(at("mov ebp, esp").regs.ebp + 8) ?? -1), answer: () => hex8(at("mov ebp, esp").mem(at("mov ebp, esp").regs.ebp + 8)!), wrong: "0x00000030" },
      ],
      hints: ["push ebp takes 4 more bytes. Then EBP = ESP.", "[ebp] = saved EBP, [ebp+4] = return address, [ebp+8] = argument 1."],
      explain: () => `EBP = ${hex8(at("mov ebp, esp").regs.ebp)}. [ebp] holds the caller's EBP, [ebp+4] the return address, [ebp+8] argument 1 = 0x12 and [ebp+12] argument 2 = 0x30. This layout is the same in every function with a frame.`,
    },
    {
      id: "locals",
      kind: "text",
      prompt: "`sub esp, 8` makes room for two locals. What is ESP now?",
      label: "ESP (hex)",
      hints: ["8 bytes = two 4-byte locals.", "Subtract from the ESP after mov ebp, esp."],
      explain: () => `ESP = ${hex8(at("sub esp").regs.esp)}. The locals are at [ebp-4] and [ebp-8], between EBP and ESP. sub esp, N is how you spot the size of a function's locals.`,
      check: (v) => valueEq(v, at("sub esp").regs.esp),
      answer: () => hex8(at("sub esp").regs.esp),
      wrong: hex8(at("mov ebp, esp").regs.esp + 8),
    },
    {
      id: "local2",
      kind: "fields",
      prompt: "After `mov [ebp-8], ecx`: at which address is local 2, and what does it hold?",
      fields: [
        { label: "Address of [ebp-8] (hex)", check: (v) => valueEq(v, at("mov [ebp-8]").regs.ebp - 8), answer: () => hex8(at("mov [ebp-8]").regs.ebp - 8), wrong: hex8(at("mov [ebp-8]").regs.ebp + 8) },
        { label: "Value (hex)", check: (v) => valueEq(v, at("mov [ebp-8]").mem(at("mov [ebp-8]").regs.ebp - 8) ?? -1), answer: () => hex8(at("mov [ebp-8]").mem(at("mov [ebp-8]").regs.ebp - 8)!), wrong: "0x00000012" },
      ],
      hints: ["ECX was loaded from [ebp+12], argument 2.", "EBP minus 8."],
      explain: () => `Local 2 is at ${hex8(at("mov [ebp-8]").regs.ebp - 8)} and holds 0x30, a copy of argument 2. Locals sit below EBP, arguments above it.`,
    },
    {
      id: "after",
      kind: "fields",
      prompt: "After `ret`, and after the caller's `add esp, 8`: what is ESP each time?",
      fields: [
        { label: "ESP after ret (hex)", check: (v) => valueEq(v, at("ret").regs.esp), answer: () => hex8(at("ret").regs.esp), wrong: hex8(at("call mix").regs.esp) },
        { label: "ESP after add esp, 8 (hex)", check: (v) => valueEq(v, at("add esp, 8").regs.esp), answer: () => hex8(at("add esp, 8").regs.esp), wrong: hex8(at("ret").regs.esp) },
      ],
      hints: ["mov esp, ebp and pop ebp undo the prologue; ret pops the return address.", "cdecl: the caller removes its two arguments with add esp, 8."],
      explain: () => `ret leaves ESP at ${hex8(at("ret").regs.esp)}, where the arguments still are. add esp, 8 brings it back to ${hex8(at("add esp, 8").regs.esp)}, the value before the call. A balanced stack is a quick sanity check when you read code.`,
    },
  ],
  solution: () => [
    `push 0x30, push 0x12: ESP ${hex8(at("push 0x12").regs.esp)}.`,
    `call mix: ESP ${hex8(at("call mix").regs.esp)}, [esp] = return address ${hex8(retAddr())}.`,
    `push ebp; mov ebp, esp: EBP = ${hex8(at("mov ebp, esp").regs.ebp)}. [ebp+8] = 0x12, [ebp+12] = 0x30.`,
    `sub esp, 8: ESP ${hex8(at("sub esp").regs.esp)}. Locals at [ebp-4] = 0x12 and [ebp-8] = 0x30.`,
    `Epilogue and ret: ESP ${hex8(at("ret").regs.esp)}. add esp, 8: ESP ${hex8(at("add esp, 8").regs.esp)}.`,
  ],
  explore: [
    "Switch the stack lab to the `ret N` preset. Where does the stdcall function remove its arguments?",
    "In the `debugger` widget, the stack-frame scenario shows the same layout in an x32dbg-style stack pane.",
    "If a local `char buf[8]` sat at [ebp-8] and 16 bytes were copied into it, which two slots would be overwritten? (This is why stack cookies exist.)",
  ],
});
