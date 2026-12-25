// Public API of the MIHx01 x86 (32-bit) teaching engine.
export * from './types';
export { assemble, MNEMONICS, DEFAULT_CODE_BASE, DEFAULT_DATA_BASE, IMPORT_THUNK_BASE } from './assembler';
export type { AssembleOptions } from './assembler';
export { encode, encodeMem, immFits8, EncodeError } from './encoder';
export { instrText, operandText, memText, addrText } from './format';
export { explain, ccDescription, hx, hs } from './explain';
export type { Effect } from './explain';
export { Machine, STACK_BASE, STACK_END, DEFAULT_ESP } from './cpu';
export type {
  MachineOptions,
  ImportFn,
  ImportResult,
  Registers,
  FlagsView,
  RegChange,
  FlagChange,
  MemChange,
  CallFrame,
  StepResult,
  RunResult,
  MemoryRegion,
  Snapshot,
  HaltReason,
} from './cpu';
