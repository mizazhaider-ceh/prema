import { CRunBlock } from "../../widgets/cpu";
import { runC } from "../../widgets/cpu/MemoryViz";
import { hexEq, hexN, lazy, numEq } from "../shared/check";
import { defineLab } from "../shared/define";

export const ARRAY_PROGRAM = `#include <stdio.h>

int main(void) {
  int arr[5] = {3, 1, 4, 1, 5};
  short s[4] = {7, 8, 9, 10};
  int *q = arr + 1;
  printf("arr[2]=%d *(arr+2)=%d q[2]=%d\\n", arr[2], *(arr + 2), q[2]);
  printf("arr=%p arr+3=%p\\n", (void *)arr, (void *)(arr + 3));
  printf("s=%p s+3=%p\\n", (void *)s, (void *)(s + 3));
  return 0;
}`;

export const SUM_PROGRAM = `#include <stdio.h>

int main(void) {
  int arr[5] = {3, 1, 4, 1, 5};
  int sum = 0;
  int i;
  for (i = 0; i <= 5; i++) {
    sum = sum + arr[i];
  }
  printf("sum=%d\\n", sum);
  return 0;
}`;

const hexOf = (out: string, name: string) => parseInt(new RegExp(`${name.replace(/[+[\]*()]/g, "\\$&")}=0x([0-9a-f]+)`, "i").exec(out)![1], 16);
const numOf = (out: string, name: string) => Number(new RegExp(`${name.replace(/[+[\]*()]/g, "\\$&")}=(-?\\d+)`).exec(out)![1]);

const RUN = lazy(() => {
  const r = runC(ARRAY_PROGRAM);
  if (r.error) throw new Error(r.error.msg);
  return {
    arr2: numOf(r.out, "arr[2]"),
    star: numOf(r.out, "*(arr+2)"),
    q2: numOf(r.out, "q[2]"),
    arr: hexOf(r.out, "arr"),
    arr3: hexOf(r.out, "arr+3"),
    s: hexOf(r.out, "s"),
    s3: hexOf(r.out, "s+3"),
  };
});
const BUG = lazy(() => {
  const r = runC(SUM_PROGRAM);
  return { line: r.error?.line ?? 0, kind: r.error?.kind ?? "", msg: r.error?.msg ?? "", index: Number(/index (\d+)/.exec(r.error?.msg ?? "")?.[1] ?? -1) };
});

function Environment() {
  return (
    <>
      <CRunBlock code={ARRAY_PROGRAM} title="arrays.c: indexing and pointer arithmetic" />
      <CRunBlock code={SUM_PROGRAM} title="sum.c: a loop with a bug" />
    </>
  );
}

export default defineLab({
  id: "lab-arrays",
  title: "Arrays and pointer arithmetic",
  level: "beginner",
  track: "memory",
  minutes: 25,
  summary: "Show that arr[i] is *(arr+i), see pointer arithmetic scale by the element size, and find an off-by-one bug.",
  lessons: ["arrays-and-strings", "pointers-deep"],
  concepts: ["array", "pointer", "buffer-overflow", "undefined-behaviour"],
  objective: "Read array code the way the CPU does: base address plus index times element size, and spot the classic off-by-one.",
  knowledge: [
    { lesson: "arrays-and-strings", why: "Arrays are elements side by side in memory." },
    { lesson: "pointers-deep", why: "`p + 1` moves by the size of what p points to." },
    { lesson: "memory-bugs", why: "Reading past the end of an array is a buffer overflow." },
  ],
  scenario: {
    file: "arrays.c, sum.c",
    story: [
      "In assembly, `arr[i]` becomes `[ebx+ecx*4]`: a base address plus index times 4. If you know that rule, array loops in a disassembler are easy to read.",
      "The second program has a bug that real code often has. Find it before it costs anything.",
    ],
  },
  layout: "split",
  Environment,
  tasks: [
    {
      id: "index",
      kind: "fields",
      prompt: "Predict the first line arrays.c prints: `arr[2]`, `*(arr + 2)` and `q[2]` (q starts at arr + 1).",
      fields: [
        { label: "arr[2]", check: (v) => numEq(v, RUN().arr2), answer: () => String(RUN().arr2), wrong: "1" },
        { label: "*(arr + 2)", check: (v) => numEq(v, RUN().star), answer: () => String(RUN().star), wrong: "5" },
        { label: "q[2]", check: (v) => numEq(v, RUN().q2), answer: () => String(RUN().q2), wrong: "4" },
      ],
      hints: ["Indexes start at 0: arr[0] is 3.", "q[2] is *(q + 2) = *(arr + 1 + 2) = arr[3]."],
      explain: () => `arr[2] and *(arr + 2) are the same thing: ${RUN().arr2}. q starts one element later, so q[2] is arr[3] = ${RUN().q2}.`,
    },
    {
      id: "scale-int",
      kind: "fields",
      prompt: "Run arrays.c. Read the address of `arr` and of `arr + 3`. How many bytes apart are they?",
      fields: [
        { label: "arr (hex)", check: (v) => hexEq(v, RUN().arr), answer: () => hexN(RUN().arr, 8), wrong: "0x0" },
        { label: "Bytes between arr and arr + 3", check: (v) => numEq(v, RUN().arr3 - RUN().arr), answer: () => String(RUN().arr3 - RUN().arr), wrong: "3" },
      ],
      hints: ["The program prints both addresses. Subtract them.", "An int is 4 bytes."],
      explain: () => `arr + 3 is ${hexN(RUN().arr3, 8)}: ${RUN().arr3 - RUN().arr} bytes after arr. Adding 3 to an int pointer adds 3 * 4 bytes. In assembly you see this as a scale: \`[eax+ecx*4]\`.`,
    },
    {
      id: "scale-short",
      kind: "text",
      prompt: "`s` is an array of `short` (2 bytes each). How many bytes does `s + 3` move from `s`?",
      label: "Bytes",
      hints: ["Pointer arithmetic multiplies by the element size.", "Compare the two addresses on the last line the program prints."],
      explain: () => `s + 3 is ${RUN().s3 - RUN().s} bytes after s: 3 * sizeof(short). The same + 3 moves 12 bytes for ints and ${RUN().s3 - RUN().s} for shorts.`,
      check: (v) => (numEq(v, RUN().s3 - RUN().s) === true ? true : numEq(v, 3) === true ? { ok: false, msg: "C counts elements, not bytes. Each short is 2 bytes." } : false),
      answer: () => String(RUN().s3 - RUN().s),
      wrong: "3",
    },
    {
      id: "bug-index",
      kind: "text",
      prompt: "In sum.c, the loop reads `arr[i]` for i from 0 to 5. Which index is outside the array?",
      label: "Bad index",
      hints: ["arr has 5 elements. What are the valid indexes?", "Look at the loop condition: `i <= 5`."],
      explain: () => `arr has 5 elements, valid indexes 0 to 4. i = ${BUG().index} reads one element past the end: an off-by-one error.`,
      check: (v) => numEq(v, BUG().index),
      answer: () => String(BUG().index),
      wrong: "4",
    },
    {
      id: "bug-line",
      kind: "text",
      prompt: "Run sum.c in the visualiser. On which line does it stop with an error?",
      label: "Line number",
      hints: ["Press Run to the end. The error message names the line.", "It is the line that reads arr[i] inside the loop."],
      explain: () => `The interpreter stops on line ${BUG().line}, where arr[5] is read. A real compiled program would not stop: it would read whatever lies after the array, which is why such bugs are dangerous.`,
      check: (v) => numEq(v, BUG().line),
      answer: () => String(BUG().line),
      wrong: "7",
    },
    {
      id: "fix",
      kind: "choice",
      prompt: "Which loop condition fixes sum.c?",
      options: ["`i <= 4` or `i < 5`", "`i < 6`", "`i <= 5` is fine; the bug is in sum", "`i > 5`"],
      hints: ["The last valid index is 4."],
      explain: "Use `i < count`. In assembly the same bug often shows as `jbe` (less or equal) where `jb` (less) was meant.",
      correct: () => (BUG().index === 5 ? 0 : 1),
    },
  ],
  solution: () => [
    `arr[2] = *(arr + 2) = ${RUN().arr2}. q = arr + 1, so q[2] = arr[3] = ${RUN().q2}.`,
    `arr = ${hexN(RUN().arr, 8)}, arr + 3 = ${hexN(RUN().arr3, 8)}: ${RUN().arr3 - RUN().arr} bytes (3 * 4).`,
    `s = ${hexN(RUN().s, 8)}, s + 3 = ${hexN(RUN().s3, 8)}: ${RUN().s3 - RUN().s} bytes (3 * 2).`,
    `sum.c: \`i <= 5\` lets i reach ${BUG().index}. The interpreter stops on line ${BUG().line}. Fix: \`i < 5\`.`,
  ],
  explore: [
    "Edit sum.c to use `i < 5` and run it. What sum does it print?",
    "Write the loop of sum.c in assembly with the `cpu-sim` widget: `mov eax, [nums+ecx*4]`. Where does the scale 4 come from?",
    "Change `arr` to `char arr[5]` and print `arr + 3`. What is the scale now?",
  ],
});
