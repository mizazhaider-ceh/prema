import { AsmRunBlock, JccTable } from "../../widgets/cpu";
import { lazy } from "../shared/check";
import { runAll } from "../shared/cpu";
import { defineLab } from "../shared/define";

type FlagName = "ZF" | "CF" | "SF" | "OF";
const FLAGS: FlagName[] = ["ZF", "CF", "SF", "OF"];

/** Runs `setup`, then `jcc`, and reports whether the jump was taken (EDX = 1). */
export function taken(setup: string, jcc: string): boolean {
  const src = `${setup}\n  ${jcc} yes\n  mov edx, 0\n  jmp out\nyes:\n  mov edx, 1\nout:\n  nop`;
  return runAll(src).regs.edx === 1;
}
const flagsAfter = (setup: string) => runAll(setup).flags;

const CASE1 = "  mov eax, 5\n  mov ebx, 7\n  cmp eax, ebx";
const CASE2 = "  mov eax, 0xFFFFFFFF\n  cmp eax, 1";
const CASE3 = "  xor eax, eax\n  test eax, eax";
const J1 = ["je", "jne", "jb", "ja", "jl", "jg"];
const J2 = ["ja", "jb", "jg", "jl"];
const LOOP_CHOICES = ["jae skip", "jb skip", "jge skip", "jbe skip"];
/** Which jump skips the block exactly when count >= 10 (unsigned), tested for many counts on the CPU. */
const skipIndex = lazy(() =>
  LOOP_CHOICES.findIndex((j) =>
    [0, 1, 5, 9, 10, 11, 50, 0x7fffffff, 0x80000000, 0xffffffff].every((c) => taken(`  mov ecx, ${c}\n  cmp ecx, 10`, j.split(" ")[0]) === c >= 10),
  ),
);

export const DEMO = `; flags.asm: watch the flags after each cmp and test
  mov eax, 5
  mov ebx, 7
  cmp eax, ebx          ; 5 - 7, result thrown away
  jb smaller            ; unsigned: jump if below (CF = 1)
  mov edx, 0
smaller:
  mov eax, 0xFFFFFFFF   ; -1 signed, 4294967295 unsigned
  cmp eax, 1
  ja big                ; unsigned: above?
  nop
big:
  xor eax, eax
  test eax, eax         ; ZF = 1 when EAX is 0
  jz done
  nop
done:
  nop`;

function Environment() {
  return (
    <>
      <JccTable config={{ a: "5", b: "7" }} />
      <AsmRunBlock code={DEMO} title="flags.asm: step and read the flag panel" />
    </>
  );
}

export default defineLab({
  id: "lab-flags-branches",
  title: "Flags and conditional jumps",
  level: "intermediate",
  track: "assembly",
  minutes: 25,
  summary: "Work out ZF, CF, SF and OF after cmp and test, decide which conditional jumps are taken, signed and unsigned.",
  lessons: ["flags-and-branches", "c-to-assembly-patterns", "c-for-analysts"],
  concepts: ["eflags", "zf", "cf", "sf", "of", "cmp", "test", "jcc"],
  objective: "Decide quickly whether a conditional jump is taken, and read the C condition behind it, signed or unsigned.",
  knowledge: [
    { lesson: "flags-and-branches", why: "cmp is a sub that only sets flags; each jcc reads some flags." },
    { lesson: "c-to-assembly-patterns", why: "Compilers often invert the condition to jump over the if body." },
  ],
  scenario: {
    file: "flags.asm",
    story: [
      "Every if, loop and check in a program ends in a flag test and a jump. A licence check, a password check and a bounds check all look like `cmp` + `jcc`.",
      "Use the conditional jumps table to try values, and step through flags.asm to see the flag panel change.",
    ],
  },
  layout: "split",
  Environment,
  tasks: [
    {
      id: "flags",
      kind: "fields",
      prompt: "After `mov eax, 5`, `mov ebx, 7`, `cmp eax, ebx`: what are ZF, CF, SF and OF (0 or 1)?",
      code: CASE1.replace(/^ {2}/gm, ""),
      fields: FLAGS.map((f) => ({
        label: f,
        placeholder: "0 or 1",
        check: (v: string) => v.trim() === String(flagsAfter(CASE1)[f]),
        answer: () => String(flagsAfter(CASE1)[f]),
        wrong: String(1 - flagsAfter(CASE1)[f]),
      })),
      hints: ["cmp eax, ebx computes 5 - 7 = -2 and keeps only the flags.", "-2 is 0xFFFFFFFE: not zero, negative, and 5 < 7 unsigned needs a borrow."],
      explain: () => `5 - 7: ZF=${flagsAfter(CASE1).ZF} (not equal), CF=${flagsAfter(CASE1).CF} (a borrow: 5 is below 7 unsigned), SF=${flagsAfter(CASE1).SF} (the result is negative), OF=${flagsAfter(CASE1).OF} (no signed overflow).`,
    },
    {
      id: "jumps1",
      kind: "match",
      prompt: "After that same `cmp eax, ebx` (5 and 7), which jumps are taken?",
      rows: J1.map((j) => `\`${j}\``),
      options: ["Taken", "Not taken"],
      hints: ["je/jne read ZF. jb/ja read CF (and ZF). jl/jg read SF, OF (and ZF).", "5 is less than 7 both signed and unsigned."],
      explain: "With small positive numbers signed and unsigned agree: jne, jb and jl are taken. The difference shows only when the top bit is set.",
      correct: () => J1.map((j) => (taken(CASE1, j) ? 0 : 1)),
    },
    {
      id: "jumps2",
      kind: "match",
      prompt: "Now `mov eax, 0xFFFFFFFF` and `cmp eax, 1`. Which jumps are taken?",
      code: CASE2.replace(/^ {2}/gm, ""),
      rows: J2.map((j) => `\`${j}\``),
      options: ["Taken", "Not taken"],
      hints: ["Unsigned, 0xFFFFFFFF is 4294967295. Signed, it is -1.", "ja/jb are unsigned (above/below). jg/jl are signed (greater/less)."],
      explain: "ja is taken (4294967295 > 1) but jg is not (-1 < 1). The jump tells you whether the C variable was signed or unsigned.",
      correct: () => J2.map((j) => (taken(CASE2, j) ? 0 : 1)),
    },
    {
      id: "test",
      kind: "fields",
      prompt: "After `xor eax, eax` and `test eax, eax`: what is ZF, and is `jz` taken (yes or no)?",
      code: CASE3.replace(/^ {2}/gm, ""),
      fields: [
        { label: "ZF", placeholder: "0 or 1", check: (v) => v.trim() === String(flagsAfter(CASE3).ZF), answer: () => String(flagsAfter(CASE3).ZF), wrong: String(1 - flagsAfter(CASE3).ZF) },
        { label: "jz taken?", placeholder: "yes or no", check: (v) => /^(y|yes|taken)$/i.test(v.trim()) === taken(CASE3, "jz") && /^(y|yes|taken|n|no|not taken)$/i.test(v.trim()), answer: () => (taken(CASE3, "jz") ? "yes" : "no"), wrong: taken(CASE3, "jz") ? "no" : "yes" },
      ],
      hints: ["xor eax, eax sets EAX to 0.", "test does an AND and keeps only the flags: 0 AND 0 = 0."],
      explain: "`test eax, eax` followed by `jz` means `if (eax == 0)`. You will see it after almost every API call that returns 0 on failure.",
    },
    {
      id: "if",
      kind: "choice",
      prompt: "C code: `if (count < 10) { ... }` with `unsigned count`. The compiler writes `cmp ecx, 10` and then jumps over the body when the condition is false. Which jump?",
      options: LOOP_CHOICES.map((j) => `\`${j}\``),
      hints: ["The jump skips the body, so it fires when count < 10 is false: count >= 10.", "Unsigned compares use above/below names."],
      explain: "jae (jump if above or equal) skips the body when count >= 10. Compilers invert the condition, so read the jump as the opposite of the if.",
      correct: () => skipIndex(),
    },
  ],
  solution: () => [
    `cmp 5, 7 (5 - 7): ${FLAGS.map((f) => `${f}=${flagsAfter(CASE1)[f]}`).join(", ")}.`,
    `Taken after cmp 5, 7: ${J1.filter((j) => taken(CASE1, j)).join(", ")}. Not taken: ${J1.filter((j) => !taken(CASE1, j)).join(", ")}.`,
    `cmp 0xFFFFFFFF, 1: taken ${J2.filter((j) => taken(CASE2, j)).join(", ")}; not taken ${J2.filter((j) => !taken(CASE2, j)).join(", ")}. Unsigned and signed disagree.`,
    `test eax, eax with EAX = 0: ZF = ${flagsAfter(CASE3).ZF}, jz is ${taken(CASE3, "jz") ? "taken" : "not taken"}.`,
    `if (count < 10), unsigned: ${LOOP_CHOICES[skipIndex()]} jumps over the body.`,
  ],
  explore: [
    "In the jumps table, set a = 0x7FFFFFFF and b = -1. Which flag makes jg and ja disagree?",
    "Write a loop in the CPU simulator that counts down with `dec ecx` and `jnz`. Why is no cmp needed?",
    "In the `patch-lab` widget, see what happens when 74 (jz) becomes 75 (jnz).",
  ],
});
