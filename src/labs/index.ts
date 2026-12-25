// Owned by the labs work. Every lab is a LabSpec in src/labs/defs, rendered by the shared LabShell.
import type { LabEntry } from "./types";
import type { DefinedLab } from "./shared/define";
import hexAscii from "./defs/hexAscii";
import magicBytes from "./defs/magicBytes";
import hashing from "./defs/hashing";
import strings from "./defs/strings";
import pointers from "./defs/pointers";
import arrays from "./defs/arrays";
import peHeaders from "./defs/peHeaders";
import peSections from "./defs/peSections";
import rva from "./defs/rva";
import imports from "./defs/imports";
import registers from "./defs/registers";
import stackFrames from "./defs/stackFrames";
import flagsBranches from "./defs/flagsBranches";
import procmon from "./defs/procmon";
import regshot from "./defs/regshot";
import network from "./defs/network";
import dllFlip from "./defs/dllFlip";
import cfg from "./defs/cfg";
import debuggerPassword from "./defs/debuggerPassword";
import debuggerCalls from "./defs/debuggerCalls";
import patchJump from "./defs/patchJump";
import triageReport from "./defs/triageReport";
export type { LabEntry } from "./types";

/** In curriculum order: beginner, intermediate, advanced. */
export const LAB_LIST: DefinedLab[] = [
  hexAscii, magicBytes, hashing, strings, pointers, arrays,
  peHeaders, peSections, rva, imports, registers, stackFrames, flagsBranches, procmon, regshot, network, dllFlip,
  cfg, debuggerPassword, debuggerCalls, patchJump, triageReport,
];

export const LABS: Record<string, LabEntry> = Object.fromEntries(LAB_LIST.map((l) => [l.id, l]));
