// Owned by the CPU widgets work. Exports the cpu/debugger/memory widgets and the runnable code block components.
import type { ComponentType } from "react";
import type { CodeRunProps, WidgetEntry } from "../types";
import "./cpu.css";
import { AsmRunBlock, CpuSim } from "./CpuSim";
import { Debugger } from "./Debugger";
import { JccTable } from "./JccTable";
import { CRunBlock, MemoryViz } from "./MemoryViz";
import { PatchLab } from "./PatchLab";
import { StackLab } from "./StackLab";

export const CPU_WIDGETS: Record<string, WidgetEntry> = {
  "cpu-sim": {
    id: "cpu-sim",
    title: "CPU simulator",
    description: "Step through 32-bit x86 programs and watch registers, flags, the stack and memory change.",
    track: "assembly",
    keywords: ["x86", "registers", "eax", "flags", "mov", "add", "cmp", "jmp", "loop", "stack", "call", "ret", "assembly"],
    wide: true,
    component: CpuSim,
  },
  debugger: {
    id: "debugger",
    title: "Debugger simulator",
    description: "Practise breakpoints, stepping, the stack and the dump in an x32dbg-style CPU view with guided tasks.",
    track: "debugging",
    keywords: ["x32dbg", "breakpoint", "F2", "F7", "F8", "F9", "step into", "step over", "dump", "strcmp", "password", "patch", "access violation"],
    wide: true,
    component: Debugger,
  },
  "stack-lab": {
    id: "stack-lab",
    title: "Stack lab",
    description: "See push, pop, call, ret, a stack frame and ret N change ESP and the stack, and predict ESP yourself.",
    track: "assembly",
    keywords: ["stack", "push", "pop", "esp", "ebp", "call", "ret", "prologue", "epilogue", "stdcall", "cdecl"],
    component: StackLab,
  },
  "jcc-table": {
    id: "jcc-table",
    title: "Conditional jumps and flags",
    description: "Set cmp operands or flags and see which conditional jumps are taken, signed and unsigned.",
    track: "assembly",
    keywords: ["jcc", "je", "jne", "ja", "jg", "jb", "jl", "cmp", "test", "zf", "cf", "sf", "of", "signed", "unsigned"],
    component: JccTable,
  },
  "patch-lab": {
    id: "patch-lab",
    title: "Patch lab",
    description: "Change a jump's bytes (74 to 75, EB, 90 NOP), decode them again and run the patched program.",
    track: "debugging",
    keywords: ["patch", "opcode", "jz", "jnz", "nop", "0x74", "0x75", "0xEB", "0x90", "relative offset"],
    component: PatchLab,
  },
  "memory-viz": {
    id: "memory-viz",
    title: "Memory visualiser",
    description: "Run C step by step and see stack frames, heap blocks, pointers and memory bugs in a 32-bit model.",
    track: "memory",
    keywords: ["c", "pointer", "stack frame", "heap", "malloc", "free", "leak", "use after free", "struct", "array", "string", "recursion"],
    wide: true,
    component: MemoryViz,
  },
};

export const AsmRun: ComponentType<CodeRunProps> = AsmRunBlock;
export const CRun: ComponentType<CodeRunProps> = CRunBlock;

export { CpuSim, Debugger, JccTable, MemoryViz, PatchLab, StackLab, AsmRunBlock, CRunBlock };
export type { DebuggerProps } from "./Debugger";
export type { PatchLabProps } from "./PatchLab";
export { DEBUGGER_SCENARIOS } from "./scenarios";
export { CPU_PRESETS } from "./presets";
export { C_PRESETS } from "./cpresets";
