import { assemble } from "../../engine/x86";
import { PatchLab } from "../../widgets/cpu";
import { PATCH_PRESETS, rebuild, runProgram } from "../../widgets/cpu/patch";
import { bytesEq, hexBytes, hexEq, hexN, lazy } from "../shared/check";
import { defineLab } from "../shared/define";
import type { EnvProps } from "../shared/spec";

const PRESET = () => PATCH_PRESETS.find((p) => p.id === "licence")!;
/** The licence program, its jz, and the result of the original and the jnz-patched runs. */
export const FACTS = lazy(() => {
  const p = assemble(PRESET().source);
  const jz = p.instructions.find((i) => i.mnemonic === "jz")!;
  const next = jz.addr + jz.size;
  const rel = (jz.bytes[1] << 24) >> 24;
  const target = (next + rel) >>> 0;
  const done = p.labels.get("done")!;
  const code = Array.from(p.code);
  code[jz.addr - p.codeBase] = jz.bytes[0] ^ 1; // jz 74 -> jnz 75
  const patched = rebuild(p, code, PRESET().source);
  return {
    jzAddr: jz.addr,
    bytes: jz.bytes,
    next,
    rel,
    target,
    targetLabel: [...p.labels].find(([, a]) => a === target)?.[0] ?? "",
    jnz: jz.bytes[0] ^ 1,
    original: runProgram(p, PRESET()).result,
    patchedResult: patched.program ? runProgram(patched.program, PRESET()).result : "",
    doneRel: (done - next) & 0xff,
    done,
  };
});

function Environment({ emit }: EnvProps) {
  return <PatchLab preset="licence" onEvent={emit} />;
}

export default defineLab({
  id: "lab-patch-jump",
  title: "Patch a conditional jump",
  level: "advanced",
  track: "debugging",
  minutes: 30,
  summary: "Read a jz's bytes, compute its relative target, invert it to jnz, run the patched program, and see why a patch does not reveal a secret.",
  lessons: ["instruction-encoding", "exceptions-and-patching"],
  concepts: ["patching", "jcc", "opcode", "zf"],
  objective: "Change a program's decision by editing one byte, compute jump targets by hand, and know what a patch can and cannot give you.",
  knowledge: [
    { lesson: "instruction-encoding", why: "Short jumps are 2 bytes: opcode, then a signed 8-bit offset from the next instruction." },
    { lesson: "exceptions-and-patching", why: "Patching changes code bytes; it does not change data the code needs." },
    { lesson: "flags-and-branches", why: "jz jumps when ZF = 1; jnz when ZF = 0." },
  ],
  scenario: {
    file: "licence check (patch lab program)",
    story: [
      "A training program rejects its licence key and takes the trial path. You want to see the full-version path to understand what it unlocks.",
      "In a real program you would patch the file with a hex editor or x32dbg. The patch lab does the same with the program's real machine code.",
    ],
  },
  layout: "split",
  Environment,
  tasks: [
    {
      id: "bytes",
      kind: "text",
      prompt: "What are the two bytes of `jz rejected`?",
      label: "Bytes (hex)",
      hints: ["Select the jz line in the patch lab: its bytes are shown.", "A short jz is 74 followed by one offset byte."],
      explain: () => `${hexBytes(FACTS().bytes)}: opcode 74 (jz rel8) and offset ${hexN(FACTS().bytes[1], 2)}.`,
      check: (v) => bytesEq(v, FACTS().bytes),
      answer: () => hexBytes(FACTS().bytes),
      wrong: "75 00",
    },
    {
      id: "target",
      kind: "fields",
      prompt: "Compute the jump target by hand: the address of the next instruction plus the signed offset.",
      fields: [
        { label: "Next instruction (hex)", check: (v) => hexEq(v, FACTS().next), answer: () => hexN(FACTS().next, 8), wrong: hexN(FACTS().jzAddr, 8) },
        { label: "Target (hex)", check: (v) => hexEq(v, FACTS().target), answer: () => hexN(FACTS().target, 8), wrong: hexN(FACTS().jzAddr + FACTS().rel, 8) },
      ],
      hints: [() => `The jz is at ${hexN(FACTS().jzAddr, 8)} and is 2 bytes long.`, "The offset byte is signed: 00 to 7F forward, 80 to FF backward."],
      explain: () => `${hexN(FACTS().next, 8)} + ${FACTS().rel} = ${hexN(FACTS().target, 8)}, the label ${FACTS().targetLabel}. The offset counts from the END of the jump, not from its start.`,
    },
    {
      id: "jnz",
      kind: "text",
      prompt: "Which opcode byte turns `jz` into `jnz` (same offset)?",
      label: "Opcode (hex)",
      hints: ["The short jcc opcodes are 70 to 7F, in pairs: a condition and its opposite.", "jz is 74. Its opposite is the next one."],
      explain: () => `${hexN(FACTS().jnz, 2)}. Each pair differs only in the lowest bit, so inverting a condition is flipping one bit.`,
      check: (v) => hexEq(v, FACTS().jnz),
      answer: () => hexN(FACTS().jnz, 2),
      wrong: "0xEB",
    },
    {
      id: "run",
      kind: "event",
      prompt: "Patch the jz in the lab, run it and get the other result.",
      waiting: "Waiting for a patched run that takes the other branch.",
      hints: ["Select the jz, type 75 in the byte box and apply. Or use a quick patch.", "Then press Run both and compare the results."],
      explain: () => `Original: ${FACTS().original}. Patched: ${FACTS().patchedResult}. One byte changed the decision.`,
      match: (e) => e.type === "branch-changed" && (e.detail as { result?: string } | undefined)?.result === FACTS().patchedResult,
      sample: () => ({ type: "branch-changed", detail: { result: FACTS().patchedResult } }),
    },
    {
      id: "jmp",
      kind: "fields",
      prompt: "Instead you want `jmp short done` (EB xx) at the jz's address. Which offset byte does it need?",
      fields: [
        { label: "Offset byte (hex)", check: (v) => hexEq(v, FACTS().doneRel), answer: () => hexN(FACTS().doneRel, 2), wrong: hexN(FACTS().bytes[1], 2) },
        { label: "Both bytes", check: (v) => bytesEq(v, [0xeb, FACTS().doneRel]), answer: () => hexBytes([0xeb, FACTS().doneRel]), wrong: hexBytes([0xeb, FACTS().bytes[1]]) },
      ],
      hints: [() => `done is at ${hexN(FACTS().done, 8)}. The offset is done minus the next instruction (${hexN(FACTS().next, 8)}).`, "jmp short is also 2 bytes, so the next instruction is the same."],
      explain: () => `${hexN(FACTS().done, 8)} - ${hexN(FACTS().next, 8)} = ${hexN(FACTS().doneRel, 2)}, so EB ${hexN(FACTS().doneRel, 2).slice(2)}. That skips both paths, so result stays unset: check where a jump lands before you patch.`,
    },
    {
      id: "secret",
      kind: "choice",
      prompt: "A real program decrypts its full-version data with the licence key. After your patch, will that data be readable?",
      options: [
        "Yes: the patch unlocked everything.",
        "No: the patch changes which path runs, but the decryption still uses the wrong key. To get the data you need the real key, read at the compare.",
        "Only if you also NOP the compare.",
      ],
      hints: ["What does the decryption use as its input?", "Try the flip-branch scenario in the debugger widget: the message is garbage."],
      explain: "Patching proves which branch does what. Secrets that depend on real data stay locked, so the next step is to find the real value (as in lab-debugger-password).",
      correct: () => 1,
    },
  ],
  solution: () => [
    `jz rejected at ${hexN(FACTS().jzAddr, 8)}: bytes ${hexBytes(FACTS().bytes)}.`,
    `Target = ${hexN(FACTS().next, 8)} + (${FACTS().rel}) = ${hexN(FACTS().target, 8)} (${FACTS().targetLabel}).`,
    `Patch 74 to ${hexN(FACTS().jnz, 2).slice(2)}: result changes from ${FACTS().original} to ${FACTS().patchedResult}.`,
    `jmp short done = EB ${hexN(FACTS().doneRel, 2).slice(2)}.`,
    "A patch changes control flow only; data that needs the real key stays unreadable.",
  ],
  explore: [
    "Pick the backward loop preset. Its jnz offset is negative: compute the target and check it.",
    "Try the NOP patch (90 90). Why must the replacement be exactly as long as the original instruction?",
    "In x32dbg, a patch is kept only in memory until you use Patches to save a file. Why do analysts keep the original file unchanged?",
  ],
});
