import { CRunBlock } from "../../widgets/cpu";
import { runC } from "../../widgets/cpu/MemoryViz";
import { hexEq, hexN, lazy, numEq } from "../shared/check";
import { defineLab } from "../shared/define";

export const POINTER_PROGRAM = `#include <stdio.h>

int main(void) {
  int a = 10;
  int b = 20;
  int *p = &a;
  *p = *p + 5;
  p = &b;
  *p = a * 2;
  printf("a=%d b=%d\\n", a, b);
  printf("&a=%p &b=%p p=%p\\n", (void *)&a, (void *)&b, (void *)p);
  return 0;
}`;

/** Runs the program in the C interpreter and reads the answers from its own output and memory snapshots. */
const RUN = lazy(() => {
  const r = runC(POINTER_PROGRAM);
  if (r.error) throw new Error(r.error.msg);
  const out = r.out;
  const num = (name: string) => Number(new RegExp(`${name}=(-?\\d+)`).exec(out)![1]);
  const addr = (name: string) => parseInt(new RegExp(`${name}=0x([0-9a-f]+)`, "i").exec(out)![1], 16);
  // the value of p right after "int *p = &a;" (line 6 ran): first snapshot where p is set and points to a
  const pAfterInit = r.snaps.map((s) => s.frames[0]?.rows.find((x) => x.name === "p")).find((row) => row && !row.uninit && row.ptr != null)?.ptr ?? null;
  const rowOf = (name: string) => r.snaps[r.snaps.length - 1].frames[0]?.rows.find((x) => x.name === name) ?? r.snaps[r.snaps.length - 2].frames[0].rows.find((x) => x.name === name)!;
  return { out, a: num("a"), b: num("b"), addrA: addr("&a"), addrB: addr("&b"), pEnd: addr(" p"), pAfterInit, sizeP: rowOf("p").size };
});

function Environment() {
  return <CRunBlock code={POINTER_PROGRAM} title="pointer_demo.c: step through it, then check your predictions" />;
}

export default defineLab({
  id: "lab-pointers",
  title: "Predict what pointers do",
  level: "beginner",
  track: "memory",
  minutes: 20,
  summary: "Predict values and addresses in a small C program with pointers, then confirm them in the memory visualiser.",
  lessons: ["pointers", "pointers-deep"],
  concepts: ["pointer", "address-of", "dereference", "stack-frame"],
  objective: "Predict every value a pointer program produces before you run it, then prove your predictions with the memory visualiser.",
  knowledge: [
    { lesson: "pointers", why: "`&x` gives an address, `*p` reads or writes what p points to." },
    { lesson: "pointers-deep", why: "A pointer is a 4-byte variable that holds an address (32-bit)." },
    { lesson: "stack-and-heap", why: "Local variables live in the function's stack frame." },
  ],
  scenario: {
    file: "pointer_demo.c",
    story: [
      "In a disassembler you will often see code that writes through a pointer: `mov [eax], ecx`. To read it fast you must know what pointer code does.",
      "First predict on paper. Only then step through the program in the visualiser: it runs the C code in a 32-bit memory model with real addresses.",
    ],
  },
  layout: "split",
  Environment,
  tasks: [
    {
      id: "a",
      kind: "text",
      prompt: "Before you run it: after line 7 (`*p = *p + 5;`), what is the value of `a`?",
      label: "a",
      hints: ["On line 6, p gets the address of a.", "`*p` on both sides means a: a = a + 5."],
      explain: () => `Writing through p changes a itself: a = 10 + 5 = ${RUN().a}. In assembly this is a load and a store through a register that holds an address.`,
      check: (v) => (numEq(v, RUN().a) === true ? true : numEq(v, 10) === true ? { ok: false, msg: "a did change: p points to a, so *p = ... writes into a." } : false),
      answer: () => String(RUN().a),
      wrong: "10",
    },
    {
      id: "b",
      kind: "text",
      prompt: "After line 9 (`*p = a * 2;`), what is the value of `b`?",
      label: "b",
      hints: ["Line 8 points p at b now.", "a is already 15 at this point."],
      explain: () => `p now holds &b, so *p = a * 2 writes 15 * 2 = ${RUN().b} into b. a is not changed by this line.`,
      check: (v) => numEq(v, RUN().b),
      answer: () => String(RUN().b),
      wrong: "40",
    },
    {
      id: "points-to",
      kind: "choice",
      prompt: "At the end of main, which variable does `p` point to?",
      options: ["a", "b", "p itself", "Nothing, it is NULL"],
      hints: ["The last assignment to p itself (not *p) is on line 8."],
      explain: "Only `p = ...` changes where p points. `*p = ...` changes the variable it points to.",
      correct: () => (RUN().pEnd === RUN().addrB ? 1 : 0),
    },
    {
      id: "addr-a",
      kind: "text",
      prompt: "Now run the program and step through it. What is the address of `a` (hex)?",
      label: "&a (hex)",
      hints: ["The Address column of the stack frame shows it, and the program prints it as &a.", "Addresses in this 32-bit model are on the stack near 0x0019FF80."],
      explain: () => `a is at ${hexN(RUN().addrA, 8)} in main's stack frame. The visualiser uses fixed addresses, so you get the same number every time.`,
      check: (v) => hexEq(v, RUN().addrA),
      answer: () => hexN(RUN().addrA, 8),
      wrong: hexN(RUN().addrB, 8),
    },
    {
      id: "p-init",
      kind: "text",
      prompt: "What value does `p` hold right after line 6 (`int *p = &a;`)? Give it in hex.",
      label: "p after line 6 (hex)",
      hints: ["A pointer's value is an address.", "It is the answer of the previous task."],
      explain: () => `p holds ${hexN(RUN().pAfterInit ?? 0, 8)}, the address of a. The visualiser draws an arrow from p to a. A pointer is just a number that is used as an address.`,
      check: (v) => hexEq(v, RUN().pAfterInit ?? -1),
      answer: () => hexN(RUN().pAfterInit ?? 0, 8),
      wrong: "10",
    },
    {
      id: "gap",
      kind: "text",
      prompt: "How many bytes apart are `&a` and `&b`? And how big is `p` itself? Answer with the gap.",
      label: "Gap in bytes (decimal)",
      hints: ["Subtract the two addresses. The program prints both.", "An int is 4 bytes in this 32-bit model."],
      explain: () => `They are ${Math.abs(RUN().addrA - RUN().addrB)} bytes apart: b sits just below a, because locals are placed downwards in the frame. p itself is ${RUN().sizeP} bytes, the size of a 32-bit address.`,
      check: (v) => numEq(v, Math.abs(RUN().addrA - RUN().addrB)),
      answer: () => String(Math.abs(RUN().addrA - RUN().addrB)),
      wrong: "1",
    },
  ],
  solution: () => [
    "Line 6: p = &a. p now holds the address of a.",
    `Line 7: *p = *p + 5 means a = a + 5, so a = ${RUN().a}.`,
    `Line 8: p = &b. Line 9: *p = a * 2 means b = ${RUN().b}.`,
    `The program prints: ${RUN().out.trim().replace(/\n/g, " / ")}.`,
    `&a = ${hexN(RUN().addrA, 8)}, &b = ${hexN(RUN().addrB, 8)}: ${Math.abs(RUN().addrA - RUN().addrB)} bytes apart, both in main's frame. p is ${RUN().sizeP} bytes.`,
  ],
  explore: [
    "Edit the program: add `int **pp = &p;` and `**pp = 99;`. Which variable changes? Predict, then run.",
    "Change `int` to `char` for a and b. Do the addresses still differ by the size of the type?",
    "Look at the `memory-viz` widget preset with a swap function: pointers let a function change its caller's variables.",
  ],
});
