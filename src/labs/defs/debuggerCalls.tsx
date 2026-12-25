import { Debugger, DEBUGGER_SCENARIOS } from "../../widgets/cpu";
import { after, callTo, createScenarioSession, labelAddr } from "../../widgets/cpu/scenarios";
import { hex8, lazy, numEq, valueEq } from "../shared/check";
import { defineLab } from "../shared/define";
import type { EnvProps, LabEvent } from "../shared/spec";

const sc = (id: string) => DEBUGGER_SCENARIOS.find((s) => s.id === id)!;
/** The args-return program run in a fresh session: the values at the function's first line, at its ret and back in main. */
export const CALLS = lazy(() => {
  const s = createScenarioSession(sc("args-return"));
  const call = callTo(s, "add_scaled");
  s.runTo(call.addr);
  const espBefore = s.m.regs.esp;
  s.stepInto();
  const esp = s.m.regs.esp;
  const entry = { eip: s.eip, ret: s.m.read32(esp), arg1: s.m.read32(esp + 4), arg2: s.m.read32(esp + 8) };
  s.stepOut();
  const atRet = { eax: s.m.regs.eax | 0, eip: s.eip };
  s.stepOver();
  const back = { eip: s.eip, esp: s.m.regs.esp };
  s.stepOver();
  return { callAddr: call.addr, retAddr: after(call), fnAddr: labelAddr(s, "add_scaled"), espBefore, entry, atRet, back, espAfterClean: s.m.regs.esp };
});
/** checksum("notes_sync") from the step-over-into scenario, by stepping over its call. */
export const CHECKSUM = lazy(() => {
  const s = createScenarioSession(sc("step-over-into"));
  const call = callTo(s, "checksum");
  s.runTo(call.addr);
  s.stepOver();
  return s.m.regs.eax >>> 0;
});

const task = (scenario: string, id: string) => (e: LabEvent) => {
  const d = e.detail as { scenario?: string; task?: string } | undefined;
  return e.type === "task-complete" && d?.scenario === scenario && d.task === id;
};

function Environment({ emit }: EnvProps) {
  return <Debugger scenario="args-return" onEvent={emit} />;
}

export default defineLab({
  id: "lab-debugger-calls",
  title: "Arguments, return values and stepping",
  level: "advanced",
  track: "debugging",
  minutes: 30,
  summary: "Step into a cdecl call, read its return address and arguments, run till return, read EAX, and compare step over with step into.",
  lessons: ["stepping", "breakpoints", "debugging-workflow", "calling-conventions", "loading-an-image", "user-and-kernel"],
  concepts: ["step-into", "step-over", "step-out", "cdecl", "ret", "call"],
  objective: "Use the debugger to answer the two questions you ask of every function: what goes in, and what comes out.",
  knowledge: [
    { lesson: "stepping", why: "F7 step into, F8 step over, Ctrl+F9 execute till return." },
    { lesson: "calling-conventions", why: "cdecl: arguments on the stack, result in EAX, caller cleans up." },
    { lesson: "stack-instructions", why: "call pushes the return address; ret pops it." },
  ],
  scenario: {
    file: "calc_demo.exe, checksum_tool.exe",
    story: [
      "Two small training programs call their own functions. In a real sample those functions would be unnamed, and the fastest way to understand one is to watch its inputs and its output.",
      "The debugger opens with calc_demo.exe. Later switch to checksum_tool.exe with its scenario picker.",
    ],
  },
  layout: "stack",
  Environment,
  tasks: [
    {
      id: "into",
      kind: "event",
      prompt: "Step to the `call add_scaled` line, then step INTO it (F7).",
      waiting: "Waiting for EIP on the first line of add_scaled.",
      hints: ["Press F8 until the arrow is on the call.", "F7 on a call follows it into the function."],
      explain: () => `EIP is now ${hex8(CALLS().fnAddr)}, the first instruction of add_scaled. ESP went down by 4: the return address was pushed.`,
      match: task("args-return", "into"),
      sample: () => ({ type: "task-complete", detail: { scenario: "args-return", task: "into", index: 1 } }),
    },
    {
      id: "frame",
      kind: "fields",
      prompt: "At the first line of add_scaled, read the stack: [esp], [esp+4] and [esp+8].",
      fields: [
        { label: "[esp] return address (hex)", check: (v) => valueEq(v, CALLS().entry.ret), answer: () => hex8(CALLS().entry.ret), wrong: hex8(CALLS().callAddr) },
        { label: "[esp+4] argument 1", check: (v) => numEq(v, CALLS().entry.arg1), answer: () => String(CALLS().entry.arg1), wrong: String(CALLS().entry.arg2) },
        { label: "[esp+8] argument 2", check: (v) => numEq(v, CALLS().entry.arg2), answer: () => String(CALLS().entry.arg2), wrong: String(CALLS().entry.arg1) },
      ],
      hints: ["The Stack pane shows ESP at the top.", "Arguments were pushed right to left: the last push (7) is argument 1, closest to the return address."],
      explain: () => `[esp] = ${hex8(CALLS().entry.ret)}, the instruction after the call. Argument 1 = ${CALLS().entry.arg1}, argument 2 = ${CALLS().entry.arg2}. This is the moment to note a function's inputs.`,
    },
    {
      id: "till-ret",
      kind: "event",
      prompt: "Execute till return (Ctrl+F9).",
      waiting: "Waiting for the debugger to stop on add_scaled's ret.",
      hints: ["Ctrl+F9 runs the rest of the function and stops ON the ret, before it runs.", "Do the debugger's own task steps in order if it does not react yet."],
      explain: "You skipped the function's body and stopped just before it returns: the result is ready in EAX.",
      match: task("args-return", "till-ret"),
      sample: () => ({ type: "task-complete", detail: { scenario: "args-return", task: "till-ret", index: 5 } }),
    },
    {
      id: "eax",
      kind: "text",
      prompt: "What does add_scaled return?",
      label: "EAX (decimal or 0x hex)",
      hints: ["Read EAX in the Registers pane.", "The function computes (a + b) * 3."],
      explain: () => `EAX = ${CALLS().atRet.eax} = (${CALLS().entry.arg1} + ${CALLS().entry.arg2}) * 3. Inputs ${CALLS().entry.arg1} and ${CALLS().entry.arg2} gave ${CALLS().atRet.eax}: try two more pairs and you can name the function without reading it.`,
      check: (v) => numEq(v, CALLS().atRet.eax),
      answer: () => String(CALLS().atRet.eax),
      wrong: String(CALLS().entry.arg1 + CALLS().entry.arg2),
    },
    {
      id: "esp",
      kind: "fields",
      prompt: "Step over (F8) twice: once for the ret, once for `add esp, 8`. What is ESP after each?",
      fields: [
        { label: "ESP after ret (hex)", check: (v) => valueEq(v, CALLS().back.esp), answer: () => hex8(CALLS().back.esp), wrong: hex8(CALLS().espAfterClean) },
        { label: "ESP after add esp, 8 (hex)", check: (v) => valueEq(v, CALLS().espAfterClean), answer: () => hex8(CALLS().espAfterClean), wrong: hex8(CALLS().back.esp) },
      ],
      hints: ["ret pops 4 bytes (the return address).", "add esp, 8 removes the two 4-byte arguments: cdecl, the caller cleans up."],
      explain: () => `${hex8(CALLS().back.esp)} after ret, ${hex8(CALLS().espAfterClean)} after the clean-up: 8 bytes higher, two arguments. A function called with ret 8 (stdcall) would have no add esp after the call.`,
    },
    {
      id: "over-into",
      kind: "choice",
      prompt: "You are on a `call` to a function you do not care about. Which key, and why?",
      options: [
        "F7 (step into): it is faster.",
        "F8 (step over): the whole call runs and the debugger stops on the next line, with the result in EAX.",
        "F9 (run): it stops after the call.",
      ],
      hints: ["Which key stops on the line after the call?", "F9 only stops at a breakpoint or the end."],
      explain: "Step over for calls you only need the result of; step into for calls you want to understand. Execute till return gets you out when you stepped into the wrong one.",
      correct: () => 1,
    },
    {
      id: "checksum",
      kind: "text",
      prompt: "Pick the scenario `Step over, step into, execute till return` (checksum_tool.exe). Step over the call to checksum. What does it return?",
      label: "EAX (decimal or 0x hex)",
      hints: ["Use the debugger's scenario picker at the top.", "F8 until the arrow is on `call checksum`, then F8 once more."],
      explain: () => `checksum("notes_sync") = ${CHECKSUM()} (${hex8(CHECKSUM())}): the sum of the bytes of the string. One F8 gave you the result without stepping through the loop.`,
      check: (v) => numEq(v, CHECKSUM()),
      answer: () => String(CHECKSUM()),
      wrong: "10",
    },
  ],
  solution: () => [
    `F8 to the call at ${hex8(CALLS().callAddr)}, F7 into add_scaled (${hex8(CALLS().fnAddr)}).`,
    `[esp] = ${hex8(CALLS().entry.ret)}, [esp+4] = ${CALLS().entry.arg1}, [esp+8] = ${CALLS().entry.arg2}.`,
    `Ctrl+F9: stop on ret with EAX = ${CALLS().atRet.eax}.`,
    `F8: ESP ${hex8(CALLS().back.esp)}; F8 over add esp, 8: ESP ${hex8(CALLS().espAfterClean)}.`,
    `checksum_tool.exe: F8 over call checksum gives EAX = ${CHECKSUM()}.`,
  ],
  explore: [
    "In the stack-frame scenario, watch [ebp+8] and [ebp-4] as the function runs: arguments above EBP, locals below.",
    "A Windows API such as MessageBoxA is stdcall. Where does it remove its arguments, and what do you see after the call in the caller?",
    "In x32dbg, a breakpoint on a function's first instruction plus a log of [esp+4] and [esp+8] traces every call. Why is that useful for a function called 1000 times?",
  ],
});
