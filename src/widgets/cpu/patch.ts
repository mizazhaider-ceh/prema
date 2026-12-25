// Patch lab logic: assemble a small program, let the learner change its code
// bytes, decode the new bytes and build a runnable program from them.
import { assemble, Machine, type Program } from "../../engine/x86";
import { decodeAll, type Decoded } from "./decode";
import { h8 } from "./fmt";

export interface PatchPreset {
  id: string;
  title: string;
  goal: string;
  source: string;
  /** how the result is read after the run */
  result: { label: string; kind: "string-ptr" | "dword" };
  /** one-click patches: address of the instruction with this label text, offset in it, new bytes */
  quick: { label: string; instr: string; offset: number; bytes: number[]; why: string }[];
}

export const PATCH_PRESETS: PatchPreset[] = [
  {
    id: "licence",
    title: "Licence check (jz)",
    goal: "The key is wrong, so jz jumps to the trial path. Change one byte so the program takes the other branch.",
    source: `main:
  mov eax, [key_ok]       ; 1 = key accepted, 0 = rejected
  test eax, eax           ; ZF = 1 when EAX is 0
  jz rejected             ; 74 xx: jump when ZF = 1
  mov dword ptr [result], msg_full
  jmp done
rejected:
  mov dword ptr [result], msg_trial
done:
  nop
section .data
key_ok    dd 0
result    dd 0
msg_full  db "Full version unlocked", 0
msg_trial db "Trial version: key rejected", 0`,
    result: { label: "result", kind: "string-ptr" },
    quick: [
      { label: "74 to 75 (jz to jnz)", instr: "jz", offset: 0, bytes: [0x75], why: "jnz jumps only when ZF = 0. ZF is 1 here, so the jump is not taken and the full path runs." },
      { label: "74 to EB (always jump)", instr: "jz", offset: 0, bytes: [0xeb], why: "EB is jmp short with the same offset: it always goes to the rejected path." },
      { label: "NOP the jump (90 90)", instr: "jz", offset: 0, bytes: [0x90, 0x90], why: "Two nop bytes replace the 2-byte jump. The CPU just falls through to the next line." },
    ],
  },
  {
    id: "trial",
    title: "Trial days (jae)",
    goal: "45 days are used and the limit is 30, so jae jumps to expired. Patch the jump and compare the two runs.",
    source: `main:
  mov ecx, [days_used]
  cmp ecx, 30             ; unsigned compare: 45 - 30
  jae expired             ; 73 xx: jump when CF = 0 (above or equal)
  mov dword ptr [result], msg_ok
  jmp done
expired:
  mov dword ptr [result], msg_expired
done:
  nop
section .data
days_used   dd 45
result      dd 0
msg_ok      db "Trial active", 0
msg_expired db "Trial expired", 0`,
    result: { label: "result", kind: "string-ptr" },
    quick: [
      { label: "73 to 72 (jae to jb)", instr: "jae", offset: 0, bytes: [0x72], why: "jb jumps when CF = 1. 45 >= 30 gives CF = 0, so jb does not jump." },
      { label: "NOP the jump (90 90)", instr: "jae", offset: 0, bytes: [0x90, 0x90], why: "Without the jump the code falls through to the active path." },
      { label: "Offset to 00", instr: "jae", offset: 1, bytes: [0x00], why: "Offset 0 means target = next instruction: taken or not, it lands on the next line." },
    ],
  },
  {
    id: "loop",
    title: "Backward loop (negative offset)",
    goal: "jnz jumps back with a negative offset. Read how the target is computed, then patch it and watch the total change.",
    source: `main:
  xor eax, eax
  mov ecx, 5
again:
  add eax, ecx            ; total += ECX
  dec ecx
  jnz again               ; 75 xx with a negative offset
  mov [total], eax        ; 5 + 4 + 3 + 2 + 1 = 15
section .data
total dd 0`,
    result: { label: "total", kind: "dword" },
    quick: [
      { label: "NOP the jump (90 90)", instr: "jnz", offset: 0, bytes: [0x90, 0x90], why: "The loop body runs once: total = 5." },
      { label: "Offset FB to FD", instr: "jnz", offset: 1, bytes: [0xfd], why: "-3 lands on dec ecx, so add runs only once: total = 5." },
    ],
  },
];

export function dataSource(src: string): string {
  const i = src.search(/^\s*section\s+\.data/im);
  return i < 0 ? "" : src.slice(i);
}

export interface Rebuilt {
  listing: Decoded[];
  program?: Program;
  source?: string;
  /** why the patched bytes cannot run (shown to the learner) */
  problem?: string;
}

/** Decode patched code bytes and build a runnable program with the original data section. */
export function rebuild(orig: Program, code: ArrayLike<number>, presetSource: string): Rebuilt {
  const listing = decodeAll(code, orig.codeBase);
  const starts = new Set(listing.map((d) => d.addr));
  const end = (orig.codeBase + code.length) >>> 0;
  const unknown = listing.find((d) => d.unknown);
  if (unknown) return { listing, problem: `The byte ${unknown.text.replace("db ", "")} at ${h8(unknown.addr)} does not start an instruction this lab knows. A real CPU would decode it as something else or raise an exception.` };
  const targets = new Set<number>();
  for (const d of listing) {
    if (!d.branch) continue;
    const t = d.branch.target;
    if (t === end) {
      targets.add(t);
      continue;
    }
    if (t < orig.codeBase || t > end) return { listing, problem: `The ${d.text.split(" ")[0]} at ${h8(d.addr)} now jumps to ${h8(t)}, outside the code. Running it would crash with an access violation.` };
    if (!starts.has(t)) return { listing, problem: `The ${d.text.split(" ")[0]} at ${h8(d.addr)} now jumps to ${h8(t)}, into the middle of an instruction. The CPU would read different instructions from there. This lab does not run that.` };
    targets.add(t);
  }
  const lab = (a: number) => "L_" + h8(a).slice(2);
  const lines: string[] = [];
  for (const d of listing) {
    if (targets.has(d.addr)) lines.push(lab(d.addr) + ":");
    if (d.branch) {
      const mn = d.text.split(" ")[0];
      const hint = d.branch.kind === "call" ? "" : d.branch.short ? "short " : "near ";
      lines.push(`  ${mn} ${hint}${lab(d.branch.target)}`);
    } else lines.push("  " + d.text);
  }
  if (targets.has(end)) lines.push(lab(end) + ":", "  ; end of code");
  const source = lines.join("\n") + "\n" + dataSource(presetSource);
  let program: Program;
  try {
    program = assemble(source, { codeBase: orig.codeBase, dataBase: orig.dataBase });
  } catch (e) {
    return { listing, source, problem: `These bytes cannot be rebuilt into a program here (${e instanceof Error ? e.message : String(e)}).` };
  }
  const same = program.code.length === code.length && Array.from(program.code).every((b, i) => b === code[i]);
  if (!same) return { listing, source, problem: "The patched bytes decode, but this lab cannot rebuild them byte for byte, so it will not run them." };
  return { listing, program, source };
}

export interface PatchRun {
  result: string;
  /** addresses of the instructions that ran, in order */
  path: number[];
  steps: number;
  halt?: string;
  fault?: string;
}

export function runProgram(p: Program, preset: PatchPreset): PatchRun {
  const m = new Machine(p, { maxSteps: 2000 });
  const path: number[] = [];
  while (!m.halted) {
    const ins = m.currentInstr;
    const r = m.step();
    if (r.instr && ins) path.push(ins.addr);
  }
  let result = "";
  const addr = p.labels.get(preset.result.label);
  if (m.haltReason === "fault") result = "crashed: " + (m.fault?.message ?? "fault");
  else if (addr !== undefined) {
    const v = m.read32(addr);
    if (preset.result.kind === "dword") result = String(v | 0);
    else {
      try {
        result = v ? `"${m.readCString(v, 80)}"` : "(not set)";
      } catch {
        result = `(points to ${h8(v)}, not readable)`;
      }
    }
  }
  return { result, path, steps: m.steps, halt: m.haltReason, fault: m.fault?.message };
}
