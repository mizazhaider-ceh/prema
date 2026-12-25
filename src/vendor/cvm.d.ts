// Types for the teaching C interpreter (src/vendor/cvm.js). Shapes follow takeSnapshot() in cvm.js.

export interface CvmField { name: string; off: number; type: string; text: string }

export interface CvmRow {
  name: string;
  type: string;
  addr: number;
  size: number;
  text: string;
  uninit?: boolean;
  /** pointer value when the row is a pointer, else null */
  ptr?: number | null;
  bad?: boolean;
  param?: boolean;
  isStatic?: boolean;
  /** offset from the frame's EBP (null for statics) */
  ebpOff: number | null;
  fields?: CvmField[] | null;
  items?: unknown[] | null;
  /** bytes of the value (null = not addressable / not mapped) */
  bytes: (number | null)[];
  /** 'ret' (return address) or 'ebp' (saved EBP) slot */
  special?: 'ret' | 'ebp';
}

export interface CvmFrame { fn: string; line: number; ebp: number; rows: CvmRow[] }

export interface CvmHeapBlock {
  addr: number;
  size: number;
  alive: boolean;
  how: string;
  line: number;
  freedLine?: number;
  view: string | null;
  bytes: (number | null)[] | null;
}

export interface CvmGlobal { name: string; type: string; addr: number; size: number; text: string; ptr: number | null; bytes: (number | null)[] }

export interface CvmSnap {
  line: number;
  why: string;
  frames: CvmFrame[];
  heap: CvmHeapBlock[];
  globals: CvmGlobal[];
  outLen: number;
  step?: number;
  esp?: number;
  error?: string;
  dump?: { start: number; bytes: (number | null)[]; init: number[]; marks: { name: string; addr: number; size: number }[] } | null;
}

export interface CvmError { kind: 'compile' | 'runtime'; line: number; msg: string }

export interface CvmResult {
  out: string;
  exitCode: number | null;
  error: CvmError | null;
  snaps: CvmSnap[];
  steps: number;
  truncated: boolean;
  leaks: { addr: number; size: number; line: number; how: string }[];
}

export interface CvmOptions { trace?: boolean; stdin?: string; maxSteps?: number; maxSnaps?: number }

declare const CVM: {
  run(source: string, opts?: CvmOptions): CvmResult;
  version: string;
  hex(v: number, digits?: number): string;
};
export default CVM;
