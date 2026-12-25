# MIHx01 x86 (32-bit) teaching CPU engine

A small, exact IA-32 engine for the academy: an Intel-syntax assembler that
emits **real machine code** (byte-for-byte equal to `nasm -f bin`), and a CPU
(`Machine`) with exact flag semantics, change tracking, step back,
breakpoints, a call stack and simulated Windows API calls.

```ts
import { assemble, Machine } from './engine/x86';

const program = assemble('mov eax, 5\nadd eax, 3\nmov ebx, eax');
const m = new Machine(program);
const r = m.step();
r.explanation; // "Copied 0x5 into EAX: EAX = 0x00000005."
m.run();
m.regs.ebx; // 8
```

## Files

| File | What it does |
| --- | --- |
| `types.ts` | Shared types: registers, operands, `Instr`, `Program`, `AsmError`, `CpuFault` |
| `assembler.ts` | `assemble(source, opts)`: lexer, expressions, operand checks, multi-pass layout |
| `encoder.ts` | ModRM / SIB / prefixes / immediates: the real IA-32 encodings nasm picks |
| `cpu.ts` | `Machine`: execution, memory map, flags, history, breakpoints, imports |
| `explain.ts` | One-line plain English explanation of each executed instruction |
| `format.ts` | Canonical Intel text (`mov eax, dword ptr [ebp-0x4]`) |
| `index.ts` | Public exports |

## Supported subset (CONTENT-GUIDE section 5, plus a few extras)

- **Registers**: `eax ebx ecx edx esi edi ebp esp`, `ax bx cx dx si di bp sp`,
  `al ah bl bh cl ch dl dh`. Case-insensitive. `eip` is not an operand.
  Writing `al` keeps bits 8-31, writing `ah` sets bits 8-15, writing `ax` keeps bits 16-31.
- **Instructions**: `mov movzx movsx lea xchg add sub adc sbb inc dec neg not
  and or xor test cmp shl sal shr sar rol ror mul imul` (1, 2 and 3 operands)
  `div idiv cdq push pop call ret` (`ret N`, `retn`) `leave nop hlt jmp`, all
  `jcc` aliases (`je jz jne jnz ja jnbe jae jnb jnc jb jnae jc jbe jna jg jnle
  jge jnl jl jnge jle jng js jns jo jno jp jpe jnp jpo`), `jecxz loop`.
  Extras: `rcl rcr`, `setcc` (all aliases), `cwd cwde cbw`, `clc stc cmc`,
  `int3` / `int 3` (software breakpoint).
- **Operands**: register; immediate (`123`, `-5`, `0x1F`, `1Fh`, `0FFh`,
  `101b`, `0b101`, `17o`, `'A'`, `'ABCD'`, label addresses, `equ` constants,
  `+ - * / % & | ^ << >> ~ ( )`, `$`, `$$`); memory `[reg]`, `[reg+disp]`,
  `[reg+reg*scale+disp]` (scale 1/2/4/8; `*3 *5 *9` like nasm), `[label]`,
  `[label+reg*4]`, negative displacements, size `byte/word/dword ptr` or nasm
  style `dword [..]`. `short` / `near` jump hints and MASM `offset` are accepted.
- **Data** (under `section .data`; `.bss`/`.rdata` are treated the same):
  `db dw dd` with numbers, characters, strings in `"..."` or `'...'` (no
  escapes, like nasm) or `` `...` `` (with `\n \t \0 \xHH` escapes), comma
  lists, `?`, `times N db X`, `resb/resw/resd N`, `align N`, `NAME equ expr`.
  Labels with or without a colon (`msg db "Hi", 0`).
- **Labels**: `name:` alone or before an instruction; local labels `.loop`
  belong to the previous normal label. Comments start with `;`.
- **Ignored directives**: `bits 32`, `global`, `extern`, `org`, `cpu`, `default`.
- **Imports**: `assemble(src, { imports: ['MessageBoxA'] })` lets `call
  MessageBoxA` (and `jmp`) target a simulated API. It is encoded as `call dword
  ptr [slot]` (`FF 15` + IAT slot address) with the slot in a fake import
  address table, so the bytes look like a real Windows import call.

### Errors

`assemble` throws `AsmError { line, message }` (1-based line, plain message),
for example `mov needs two operands`, `unknown register 'eaxx' (did you mean
'eax'?)`, `both operands cannot be memory: load one into a register first`,
`operand sizes do not match: eax is 32-bit but bl is 8-bit`, `size of memory
operand unknown, add dword ptr (or byte ptr / word ptr) before the [ ]`,
`unknown instruction 'mvo' (did you mean 'mov'?)`, `unknown label 'foo'`,
`300 does not fit in 8-bit (al)`, `loop can only jump up to 128 bytes away; the
target is too far`.

## Encoding

Every instruction form is encoded as real IA-32 machine code: ModRM, SIB,
disp8/disp32, the `0x66` operand-size prefix, sign-extended `imm8` forms
(`83 /n ib`, `6B`, `6A`), the short accumulator forms (`05 id`, `04 ib`,
`A9`, `A0-A3` moffs), `D1 /n` for shift by 1, `90+r` for `xchg eax, r`, `E8`
`call rel32`, `FF 15` import calls. Layout is multi-pass: jumps start short
and grow to near only when the target is out of `rel8` range (like nasm's
default optimisation); jumps to a plain number use the near form like nasm.
Where nasm picks one of several equivalent encodings (`mov eax, ebx` = `89
D8`, `[eax*2]` = `[eax+eax]`, `[ebp]` = `[ebp+0]`), we pick the same.

`scripts/x86/nasm-compare.mjs` checks this against nasm 2.16 (bits 32, `org
0x401000`) over about 38,000 instructions: ~21,600 single instruction forms,
~120 branch / program blocks, and every `asm-run` block in
`src/content/**/*.md`. Data sections are compared too.

## Memory map

| Region | Range | Access |
| --- | --- | --- |
| code | `codeBase` (default `0x00401000`) to the next page boundary | read + execute; reads return the real encoded bytes; writes fault |
| IAT (only with imports) | `dataBase - 0x1000` (default `0x00402000`), one page | read only; slot *i* at `+4*i` holds the fake function address `0x75A01000 + 0x10*i` |
| data | `dataBase` (default `0x00403000`), at least one page | read + write |
| stack | `0x00190000` to `0x001A0000` | read + write |

Initial state: all registers 0 except `ESP = 0x0019FF80` (or `opts.esp`),
`EIP = codeBase`, flags CF PF AF ZF SF OF = 0, DF fixed at 0. Any other
address raises a `CpuFault` (`access violation reading 0x00000000`,
`access violation writing 0x00401000`, `access violation executing
0x12345678`), like a real crash. Faults are precise: the faulting
instruction changes nothing and EIP stays on it.

## Halting rules

`step()` sets `halted` and `haltReason`:

- `end`: EIP reached the end of the code (the address after the last instruction);
- `hlt`: a `hlt` ran;
- `ret-empty`: a `ret` ran with an empty call stack (the program's top level);
  the `ret` itself is not executed. `ret` inside a call returns normally;
- `fault`: a `CpuFault` (access violation, divide error, missing simulated API);
- `max-steps`: `opts.maxSteps` (default 100000) steps were executed.

`int3` does not halt; `run()` / `runUntilBreak()` stop after it with
`stopReason: 'trap'`.

## Flags

Exact Intel semantics for CF PF AF ZF SF OF: `add adc sub sbb cmp neg inc dec`
(inc/dec keep CF), logic ops (`and or xor test`: CF=OF=0, AF undefined),
shifts and rotates (count masked to 5 bits; count 0 changes nothing; OF
defined only for count 1; rotates change only CF and OF; CF undefined for
`shl/shr/sar` counts >= the operand size on 8/16-bit operands), `mul/imul`
(CF=OF when the high part is significant; SF ZF AF PF undefined), `div/idiv`
(all six undefined; division by zero or a quotient that does not fit raises
`divide error`). Each step lists `undefinedFlags`; `machine.undefinedFlags`
holds the flags whose current value is undefined until an instruction defines
them again, and `readsUndefined` warns when a `jcc`, `setcc`, `adc`, `sbb`,
`rcl`, `rcr` or `cmc` used one.

`scripts/x86/diff-test.mjs` runs random instruction sequences on the real CPU
(nasm -f elf32 + ld -m elf_i386, raw `int 0x80`, no libc) and on `Machine`,
and compares all 8 registers, the flags (undefined ones masked), a 64-byte
data buffer and 64 bytes of stack locals.

## API summary

- `assemble(source, opts?: { codeBase?, dataBase?, iatBase?, imports? }): Program`
- `new Machine(program, opts?: { esp?, maxSteps?, imports?, historyLimit? })`
- state: `regs`, `flags`, `eflags`, `undefinedFlags`, `callStack`, `halted`,
  `haltReason`, `fault`, `steps`, `currentInstr`, `output`, `breakpoints`
- memory: `read8/16/32`, `write8/16/32`, `readBytes`, `writeBytes`,
  `readCString`, `arg(n)`, `memoryRegions()`, `ea(mem)`
- set-up: `getReg`, `setReg`, `setFlags`, `setEflags`
- run: `step()`, `run(max)`, `runUntilBreak(max)`, `stepOver(max)`,
  `stepOut(max)`, `stepBack()`, `canStepBack`, `history`, `reset()`,
  `snapshot()`, `restore(snapshot)`
- simulated APIs: `opts.imports = { Name: (m) => ({ ret, pop?, log? }) }`
  runs when execution reaches the API; `pop` is the stdcall argument size;
  `log` is appended to `m.output`. Use `m.arg(n)` and `m.readCString(addr)`.

## Not emulated

- Segment registers and segment overrides (`fs:[0x30]` is rejected), the
  TEB/PEB, real Windows loading.
- FPU, MMX, SSE/AVX, 64-bit mode, 16-bit addressing (`[bx+si]`).
- Interrupts and exceptions other than the faults above; `int N` other than
  `int 3`; no operating system, `syscall`/`int 0x80`.
- Self-modifying code: instructions come from the assembled program; writing
  to the code region faults. Jumping into the middle of an instruction is an
  execute fault, not a different decoding.
- String instructions (`movs`, `stos`, `lods`, `scas`, `cmps`, `rep`),
  `pushad/popad`, `pushfd/popfd`, `enter`, `cmovcc`, `bt/bsf/bsr`, `bswap`,
  `cpuid`, `rdtsc`, `lahf/sahf`, `xadd`, `cmpxchg`, `lock`.
- Undefined flag values are deterministic (left unchanged or set to a simple
  value), not what a particular CPU model produces; the UI should show them as
  "undefined".
- No cycle counts, caches or pipeline.

## Tests

```
npx vitest run tests/x86                    # unit tests + both external checks
npx tsc --noEmit -p tsconfig.engine.json    # strict type check
node scripts/x86/nasm-compare.mjs           # nasm byte comparison (needs nasm)
node scripts/x86/diff-test.mjs --cases 3000 --seed 1   # real CPU (needs nasm, ld, 32-bit ELF support)
```
