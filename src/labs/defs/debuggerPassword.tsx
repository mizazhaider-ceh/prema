import { Debugger, DEBUGGER_SCENARIOS } from "../../widgets/cpu";
import { callTo, createScenarioSession } from "../../widgets/cpu/scenarios";
import { hexEq, hexN, lazy, numEq, textEq } from "../shared/check";
import { defineLab } from "../shared/define";
import type { EnvProps, LabEvent } from "../shared/spec";

const SC = () => DEBUGGER_SCENARIOS.find((s) => s.id === "password")!;
/** Runs the scenario's program in a fresh debugger session and reads everything at the strcmp call. */
export const AT_CMP = lazy(() => {
  const s = createScenarioSession(SC());
  const call = callTo(s, "strcmp");
  s.runTo(call.addr);
  const esp = s.m.regs.esp;
  const arg1 = s.m.read32(esp);
  const arg2 = s.m.read32(esp + 4);
  const r = { callAddr: call.addr, esp, arg1, arg2, typed: s.m.readCString(arg1, 64), real: s.m.readCString(arg2, 64) };
  s.stepOver();
  return { ...r, eaxAfter: s.m.regs.eax | 0 };
});

const scenarioTask = (task: string) => (e: LabEvent) => {
  const d = e.detail as { scenario?: string; task?: string } | undefined;
  return e.type === "task-complete" && d?.scenario === "password" && d.task === task;
};

function Environment({ emit }: EnvProps) {
  return <Debugger scenario="password" onEvent={emit} />;
}

export default defineLab({
  id: "lab-debugger-password",
  title: "Catch a password at the compare",
  level: "advanced",
  track: "debugging",
  minutes: 30,
  summary: "Break on the strcmp call of a training program, read both arguments from the stack and the dump, and recover the real access code.",
  lessons: ["debugger-fundamentals", "breakpoints", "debugger-layout", "debugging-workflow", "disassembler-workflow", "data-flow-reasoning", "exceptions-and-patching"],
  concepts: ["debugger", "breakpoint", "software-breakpoint", "cdecl", "strings"],
  objective: "Get a secret that never appears as plain text in the file, by stopping where the program compares it.",
  knowledge: [
    { lesson: "breakpoints", why: "F2 sets a software breakpoint (int3) on an instruction." },
    { lesson: "debugger-layout", why: "Where the stack, the dump and the registers are in x32dbg." },
    { lesson: "calling-conventions", why: "At a cdecl call, [esp] is argument 1 and [esp+4] argument 2." },
  ],
  scenario: {
    file: "trainer01.exe (access code check)",
    story: [
      "This training program asks for an access code. The `strings` tool does not show it: the code is built on the stack at run time from 4-byte pieces.",
      "But to compare, the program must have the real code in memory. Stop right before `strcmp` and read its arguments. The debugger is a simulation of an x32dbg-style CPU view.",
    ],
  },
  layout: "stack",
  Environment,
  tasks: [
    {
      id: "bp",
      kind: "event",
      prompt: "Set a breakpoint on the `call strcmp` instruction.",
      waiting: "Waiting for a breakpoint on call strcmp.",
      hints: ["Find the line `call strcmp` in the disassembly.", "Click the dot at the left of that line, or select it and press F2."],
      explain: () => `The breakpoint is at ${hexN(AT_CMP().callAddr, 8)}. A software breakpoint replaces the first byte of the instruction with 0xCC (int3) until it is hit.`,
      match: (e) => (e.type === "breakpoint-set" && (e.detail as { addr?: number } | undefined)?.addr === AT_CMP().callAddr) || scenarioTask("bp")(e),
      sample: () => ({ type: "breakpoint-set", detail: { addr: AT_CMP().callAddr } }),
    },
    {
      id: "run",
      kind: "event",
      prompt: "Run (F9) until the program stops at your breakpoint.",
      waiting: "Waiting for the debugger to stop on call strcmp.",
      hints: ["Press Run or F9.", "EIP must be on the call, before it runs."],
      explain: "You stopped before strcmp runs. Both arguments are on the stack now, and the program has already built the real code in memory.",
      match: scenarioTask("run"),
      sample: () => ({ type: "task-complete", detail: { scenario: "password", task: "run", index: 1 } }),
    },
    {
      id: "args",
      kind: "fields",
      prompt: "Read the stack: what are the two arguments (addresses) of strcmp?",
      fields: [
        { label: "[esp], argument 1 (hex)", check: (v) => hexEq(v, AT_CMP().arg1), answer: () => hexN(AT_CMP().arg1, 8), wrong: hexN(AT_CMP().esp, 8) },
        { label: "[esp+4], argument 2 (hex)", check: (v) => hexEq(v, AT_CMP().arg2), answer: () => hexN(AT_CMP().arg2, 8), wrong: hexN(AT_CMP().arg1, 8) },
      ],
      hints: ["The Stack pane's top row is [esp]; the row below it is [esp+4].", "Both values are addresses: 0x0040xxxx is the program's data, 0x0019xxxx is the stack."],
      explain: () => `Argument 1 ${hexN(AT_CMP().arg1, 8)} is in the data section (0x00403000 area): the typed text. Argument 2 ${hexN(AT_CMP().arg2, 8)} is on the stack (0x0019xxxx): the code built at run time.`,
    },
    {
      id: "typed",
      kind: "text",
      prompt: "Follow argument 1 in the dump. Which text does it point to?",
      label: "Argument 1 text",
      hints: ["Click the value in the Stack pane, or type the address in the dump's Go to box.", "Read the ASCII column up to the 00 byte."],
      explain: () => `"${AT_CMP().typed}" is what the user typed. Knowing which argument is input tells you which one is the secret.`,
      check: (v) => textEq(v, AT_CMP().typed),
      answer: () => AT_CMP().typed,
      wrong: AT_CMP().real,
    },
    {
      id: "code",
      kind: "text",
      prompt: "Follow argument 2. What is the real access code?",
      label: "Access code",
      hints: ["Argument 2 is the second row of the stack.", "Its bytes come from four `mov dword ptr [ebp-...]` instructions: little-endian pieces of text."],
      explain: () => `The real code is "${AT_CMP().real}". You read it from memory, no matter how it was hidden in the file.`,
      check: (v) => textEq(v, AT_CMP().real),
      answer: () => AT_CMP().real,
      wrong: AT_CMP().typed,
    },
    {
      id: "eax",
      kind: "text",
      prompt: "Step over the call (F8). What does strcmp return in EAX?",
      label: "EAX",
      hints: ["F8 runs the whole call and stops on the next line.", "strcmp returns 0 for equal strings, something else for different strings."],
      explain: () => `EAX = ${AT_CMP().eaxAfter}: the strings differ, so \`test eax, eax\` / \`jnz wrong\` takes the wrong-code path. With the real code typed in, EAX would be 0.`,
      check: (v) => numEq(v, AT_CMP().eaxAfter),
      answer: () => String(AT_CMP().eaxAfter),
      wrong: "0",
    },
    {
      id: "why-strings",
      kind: "choice",
      prompt: "Why did a strings scan of the file not show the code?",
      options: [
        "The code is encrypted with strong cryptography.",
        "It is stored as 4-byte immediates in `mov dword ptr` instructions, so it is split into small pieces inside the code bytes.",
        "strcmp hides its arguments.",
      ],
      hints: ["Look at the three mov dword ptr lines before the call.", "Each holds 4 characters. strings needs 4 or more printable bytes in a row."],
      explain: "Stack strings like this break up text between opcode bytes. Dynamic analysis at the compare point beats them in seconds.",
      correct: () => (SC().source.includes("mov dword ptr [ebp-16]") ? 1 : 0),
    },
  ],
  solution: () => [
    `Select \`call strcmp\` (${hexN(AT_CMP().callAddr, 8)}) and press F2, then F9.`,
    `At the breakpoint: ESP = ${hexN(AT_CMP().esp, 8)}. [esp] = ${hexN(AT_CMP().arg1, 8)} ("${AT_CMP().typed}"), [esp+4] = ${hexN(AT_CMP().arg2, 8)} ("${AT_CMP().real}").`,
    `F8 over the call: EAX = ${AT_CMP().eaxAfter}, strings differ.`,
    `The real access code is ${AT_CMP().real}.`,
  ],
  explore: [
    "Pick the xor-decode scenario in the debugger: let a loop decode a hidden note and read it in the dump.",
    "In x32dbg, you would also set a breakpoint on the strcmp import itself. What would [esp] hold there, one push deeper?",
    "How could a program compare without calling strcmp, so this breakpoint misses it? (Think of an inline byte loop.)",
  ],
});
