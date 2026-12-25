// Owned by the diagrams work. The registry joins each component with its text from meta.ts.
import type { ComponentType } from "react";
import type { DiagramEntry } from "./types";
import { META } from "./meta";
import * as F from "./d/foundations";
import * as M from "./d/memory";
import * as Wn from "./d/windows";
import * as S from "./d/static";
import * as Cp from "./d/cpu";
import * as D from "./d/dynamic";
import * as Mw from "./d/malware";
export type { DiagramEntry } from "./types";

type C = ComponentType<{ compact?: boolean }>;

/** Component for each id, and whether it can be explored or stepped through. */
const COMPONENTS: Record<string, [C, boolean]> = {
  layers: [F.Layers, false],
  "file-vs-process": [F.FileVsProcess, false],
  "bits-bytes": [F.BitsBytes, true],
  encodings: [F.Encodings, false],
  endianness: [F.Endianness, false],
  "compile-pipeline": [F.CompilePipeline, true],
  linking: [F.Linking, false],
  "lab-network": [F.LabNetwork, true],
  pointer: [M.Pointer, true],
  "array-memory": [M.ArrayMemory, true],
  "stack-frame": [M.StackFrame, true],
  "push-pop": [M.PushPop, true],
  heap: [M.Heap, true],
  "memory-bugs": [M.MemoryBugs, false],
  "process-states": [Wn.ProcessStates, true],
  "user-kernel": [Wn.UserKernel, true],
  "virtual-memory": [Wn.VirtualMemory, true],
  "address-space": [Wn.AddressSpace, true],
  "loader-steps": [Wn.LoaderSteps, true],
  "import-resolution": [Wn.ImportResolution, true],
  "aslr-rebase": [Wn.AslrRebase, true],
  "threads-context": [Wn.ThreadsContext, true],
  "syscall-path": [Wn.SyscallPath, true],
  "static-workflow": [S.StaticWorkflow, true],
  "dynamic-workflow": [S.DynamicWorkflow, true],
  "pe-anatomy": [S.PeAnatomy, true],
  "offset-rva-va": [S.OffsetRvaVa, true],
  "section-permissions": [S.SectionPermissions, true],
  entropy: [S.Entropy, false],
  packer: [S.Packer, true],
  "von-neumann": [Cp.VonNeumann, false],
  "memory-hierarchy": [Cp.MemoryHierarchy, false],
  registers: [Cp.Registers, true],
  eflags: [Cp.Eflags, true],
  "fetch-execute": [Cp.FetchExecute, true],
  "cfg-if": [Cp.CfgIf, true],
  "cfg-loop": [Cp.CfgLoop, true],
  "calling-convention": [Cp.CallingConvention, true],
  "regshot-diff": [D.RegshotDiff, true],
  fakenet: [D.FakeNet, true],
  "breakpoint-int3": [D.BreakpointInt3, true],
  "exception-chain": [D.ExceptionChain, true],
  "debugger-panes": [D.DebuggerPanes, true],
  "attack-lifecycle": [Mw.AttackLifecycle, true],
  "malware-taxonomy": [Mw.MalwareTaxonomy, false],
  "overflow-frame": [Mw.OverflowFrame, true],
  mitigations: [Mw.Mitigations, true],
  "av-vs-edr": [Mw.AvVsEdr, false],
  "dynamic-resolution": [Mw.DynamicResolution, true],
};

export const DIAGRAMS: Record<string, DiagramEntry> = Object.fromEntries(
  Object.entries(COMPONENTS).map(([id, [component, interactive]]) => {
    const m = META[id];
    return [id, { id, title: m.title, alt: m.alt, caption: m.caption, concepts: m.concepts, interactive, component }];
  }),
);
