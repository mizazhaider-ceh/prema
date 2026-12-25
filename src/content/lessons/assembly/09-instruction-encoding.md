---
id: instruction-encoding
title: Instruction encoding and patching jumps
track: assembly
order: 9
minutes: 45
summary: Read common x86 opcodes in hex, compute relative jump and call targets, and patch a conditional jump in a file at the right offset with an instruction of equal length.
prereqs: flags-and-branches, rva-va-offsets, bits-bytes-hex
concepts: opcode, machine-code, modrm, relative-offset, patching, nop, int3, jcc, file-offset, rva, va
tools: x32dbg, ida-free, ghidra, hxd, pe-bear
labs: lab-patch-jump
---

## In short

- Every instruction is a row of bytes: optional prefixes, an opcode, maybe a ModRM byte, then displacement and immediate values.
- x86 instructions are 1 to 15 bytes long. You must know where one starts to decode the next.
- A dozen opcodes are worth knowing by heart: `90` nop, `CC` int3, `C3` ret, `E8` call, `E9`/`EB` jmp, `74` jz, `75` jnz, `55` push ebp.
- Relative jumps store a distance: **target = address of the next instruction + signed offset**.
- Patching swaps bytes without changing length: `74` to `75` inverts a jump, `74` to `EB` makes it always jump, `90 90` removes it.

## What it is

:::beginner
- The CPU does not read text like `jz`. It reads bytes.
- Each instruction has a number code, the **opcode**. For example `jz` (short form) is the byte `74`.
- After the opcode come the details: which register, which address, which number.
- When you change the bytes in a file, you change what the program does. This is called **patching**.

Picture a music box with a paper strip of holes. The holes are the bytes. Punch one hole differently and the tune changes at that point, but only if the strip stays the same length.
:::

:::intermediate
Layout of one x86 instruction:

| Part | Size | Example in `8B 45 08` (`mov eax, [ebp+8]`) |
|---|---|---|
| Prefixes | 0 to 4 bytes | none |
| Opcode | 1 to 3 bytes | `8B` = mov r32, r/m32 |
| ModRM | 0 or 1 byte | `45` = register EAX, memory [ebp + disp8] |
| SIB | 0 or 1 byte | none (needed for index*scale) |
| Displacement | 0, 1, 2 or 4 bytes | `08` |
| Immediate | 0, 1, 2 or 4 bytes | none |

- Displacements and immediates are little-endian: `B8 78 56 34 12` is `mov eax, 12345678h`.
- Same mnemonic, different encodings: `mov eax, 5` is `B8 05 00 00 00` (5 bytes); `mov eax, ebx` is `89 D8` or `8B C3` (2 bytes).
:::

:::advanced
- Common prefixes: `66` (16-bit operand), `F3` (`rep`/`repe`), `F2` (`repne`), `F0` (`lock`), `64` (FS segment), `65` (GS segment). On x64, REX bytes `40` to `4F` select 64-bit operands and R8 to R15. That is why `40`+r (`inc`) and `48`+r (`dec`) do not exist as one-byte instructions on x64.
- `mov eax, fs:[30h]` is `64 A1 30 00 00 00`: prefix `64` (FS), opcode `A1` (mov eax, moffs32), then the 4-byte address `0x30`. Searching a binary for `64 A1 30 00 00 00` finds direct PEB reads, a common anti-debug check.
- There are often two encodings for the same instruction (`89 /r` and `8B /r` for register moves). Compilers pick differently: MSVC writes `8B EC` for `mov ebp, esp`, GCC writes `89 E5`. This small difference can hint at the compiler.
:::

::diagram[fetch-execute]

## Why it exists

:::beginner
- Short codes for common instructions make programs small and fast. `push ebp` is just one byte, `55`.
- Rare instructions get longer codes.
- For an analyst, knowing a few codes lets you read hex dumps, spot breakpoints, and patch a check.
:::

:::intermediate
Why analysts patch:

- To test a theory: "if this jump went the other way, would the program show the hidden part?"
- To skip an anti-debug check or a sleep so a sample runs on in the lab.
- To get past a check in a crackme when you cannot solve it by reading.

But note:

- Patching shows you **the other path**. It does not tell you **the right input**. When the task is "find the password", reading the compare is the real answer. Patching is a backup.
- Patch a copy, never the only sample. Hashes change after a patch, so the patched file no longer matches the original IOCs.
:::

:::advanced
- Debuggers use the same idea for software breakpoints: they replace the first byte of an instruction with `CC` (`int3`) in memory, and restore it when the breakpoint is hit. Code that checksums itself, or scans its own functions for `CC`, detects this. Hardware breakpoints (DR0 to DR3) do not change bytes.
- `CC` bytes between functions in MSVC binaries are padding, not breakpoints. `90` or `66 90`, `0F 1F 40 00` and similar multi-byte nops are padding in GCC and Clang output.
:::

## How it works: opcodes worth knowing

:::beginner
| Bytes | Instruction | Why you care |
|---|---|---|
| 90 | nop | does nothing, used to erase code |
| CC | int3 | breakpoint / padding |
| C3 | ret | end of a function |
| 55 | push ebp | start of most functions |
| E8 xx xx xx xx | call rel32 | function call |
| 74 xx | jz / je (short) | the classic check jump |
| 75 xx | jnz / jne (short) | its opposite |
| EB xx | jmp (short) | always jump |
:::

:::intermediate
A longer reference:

| Bytes | Instruction | Length |
|---|---|---|
| 90 | nop | 1 |
| CC | int3 | 1 |
| C3 | ret | 1 |
| C2 08 00 | ret 8 | 3 |
| C9 | leave | 1 |
| 55 | push ebp | 1 |
| 5D | pop ebp | 1 |
| 8B EC | mov ebp, esp (MSVC style) | 2 |
| 89 E5 | mov ebp, esp (GCC style) | 2 |
| 83 EC 10 | sub esp, 10h | 3 |
| 31 C0 | xor eax, eax (GCC style) | 2 |
| 33 C0 | xor eax, eax (MSVC style) | 2 |
| 85 C0 | test eax, eax | 2 |
| 6A 01 | push 1 | 2 |
| 68 xx xx xx xx | push imm32 | 5 |
| B8 xx xx xx xx | mov eax, imm32 | 5 |
| E8 xx xx xx xx | call rel32 | 5 |
| E9 xx xx xx xx | jmp rel32 (near) | 5 |
| EB xx | jmp rel8 (short) | 2 |
| 74 xx | jz rel8 | 2 |
| 75 xx | jnz rel8 | 2 |
| 0F 84 xx xx xx xx | jz rel32 (near) | 6 |
| 0F 85 xx xx xx xx | jnz rel32 (near) | 6 |
| FF 15 xx xx xx xx | call dword ptr [addr] (an import through the IAT) | 6 |
| FF D0 | call eax | 2 |

The short conditional jumps form a row: opcode `70` + condition number.

| Opcode | Jump | Opcode | Jump |
|---|---|---|---|
| 72 | jb / jc | 73 | jae / jnc |
| 74 | jz / je | 75 | jnz / jne |
| 76 | jbe | 77 | ja |
| 78 | js | 79 | jns |
| 7C | jl | 7D | jge |
| 7E | jle | 7F | jg |

- Each even opcode and the next odd opcode are opposites. Flipping the lowest bit inverts the condition. Near forms are `0F 80` to `0F 8F` in the same order.
:::

:::advanced
- Register numbering in encodings: EAX 0, ECX 1, EDX 2, EBX 3, ESP 4, EBP 5, ESI 6, EDI 7. Many one-byte opcodes add this number: `50`+r is push (`56` = push esi), `58`+r is pop (`5F` = pop edi), `B8`+r is mov r32, imm32 (`B9` = mov ecx, imm32), `40`+r inc and `48`+r dec in 32-bit mode.
- `70` and `71` are `jo` and `jno`. `7A`/`7B` are `jp`/`jnp`. `E3` is `jecxz`, `E2` is `loop`.
- `FF 15` (call through a memory address) is how MSVC calls imports. The 4-byte address points into the IAT. `E8` to a small stub `FF 25 xx xx xx xx` (jmp through the IAT) is the other common import style.
:::

## How it works: ModRM at concept level

:::beginner
- Many instructions can work on any register or on memory.
- One extra byte, **ModRM**, says which. It is split into three parts: mod, reg and rm.
:::

:::intermediate
```text
 ModRM byte:   7 6 | 5 4 3 | 2 1 0
               mod |  reg  |  rm
```

| mod | Meaning of rm |
|---|---|
| 00 | memory `[reg]` (no displacement) |
| 01 | memory `[reg + disp8]` |
| 10 | memory `[reg + disp32]` |
| 11 | the register itself |

Decode `8B 45 FC`:

- `8B` = mov reg, r/m (32-bit).
- `45` = `01 000 101`: mod = 01 (disp8 follows), reg = 000 (EAX), rm = 101 (EBP).
- `FC` = disp8 = -4.
- Result: `mov eax, [ebp-4]`.

Decode `89 C3`:

- `89` = mov r/m, reg (32-bit).
- `C3` = `11 000 011`: mod = 11 (register), reg = 000 (EAX), rm = 011 (EBX).
- Result: `mov ebx, eax`. (Here `C3` is a ModRM byte, not a `ret`. Context decides.)
:::

:::advanced
- rm = 100 with mod ≠ 11 means a SIB byte follows: `8B 04 B3` = `mov eax, [ebx+esi*4]`, SIB `B3` = `10 110 011` = scale 4, index ESI, base EBX.
- mod = 00 with rm = 101 means "disp32 only", an absolute address: `8B 05 10 30 40 00` = `mov eax, [403010h]`. On x64 the same encoding means RIP-relative.
- For opcodes like `83` and `FF`, the reg field is an extension of the opcode (`/digit`): `83 /5` is sub, `83 /7` is cmp, `FF /2` is call, `FF /4` is jmp. So `FF D0` = `11 010 000` = call eax.
:::

## How it works: relative jumps and calls

:::beginner
- A jump does not store the target address. It stores a **distance**.
- The distance is counted from the **end** of the jump instruction (the start of the next one).
- Positive distance: forward. Negative distance: backward.
:::

:::intermediate
**target = address of the next instruction + signed offset**

| Address | Bytes | Next instruction | Offset | Target |
|---|---|---|---|---|
| 00401020 | 74 0A | 00401022 | +0x0A | 0040102C |
| 00401035 | 75 E9 | 00401037 | -0x17 (E9) | 00401020 |
| 0040104B | E8 B0 01 00 00 | 00401050 | +0x1B0 | 00401200 |
| 00401060 | 0F 84 9A 00 00 00 | 00401066 | +0x9A | 00401100 |
| 00401070 | EB FE | 00401072 | -2 (FE) | 00401070 (jumps to itself) |

- Signed bytes: `00` to `7F` are 0 to +127, `80` to `FF` are -128 to -1. `E9` = 233 - 256 = -23 = -0x17.
- Going the other way: to jump from `0x00401010` to `0x00401000` with a short jmp, offset = `0x401000 - 0x401012` = `-0x12` = `EE`. Bytes: `EB EE`.

The base converter below shows the signed value of any byte.
:::

:::advanced
- Because offsets are relative, the same jump bytes work wherever the code is loaded. That is why relative calls need no relocation, while `FF 15 [addr]` and `68 [addr]` (push of an absolute address) do.
- `EB FE` is an infinite loop. Some unpackers patch the original entry point with `EB FE`, start the process, and attach a debugger when it spins. You may also see it in samples as a deliberate hang.
- A short jump reaches -128 to +127 bytes. If a patch needs to go further, you need the 5-byte `E9` form, which may not fit in place. Then you need a different plan (for example invert an earlier jump instead).
:::

::widget[base-converter]

## In memory and in the CPU: patching a jump

:::beginner
Three patches cover almost everything. All keep the same length:

| Original | Patch | Effect |
|---|---|---|
| `74 xx` (jz) | `75 xx` (jnz) | inverted: jumps when it did not, and the other way round |
| `74 xx` (jz) | `EB xx` (jmp) | always jumps |
| `74 xx` (jz) | `90 90` (nop nop) | never jumps, always falls through |
:::

:::intermediate
A check before and after an inverting patch. Here is the original logic:

```asm-run
; original: jz to good only if the code is 42
mov eax, 41          ; the code the user typed
cmp eax, 42
jz good              ; bytes 74 xx
mov ebx, 0           ; "wrong code"
jmp end
good:
mov ebx, 1           ; "unlocked"
end:
hlt                  ; EBX = 0 with input 41
```

After patching `74` to `75`:

```asm-run
; patched: the jz became jnz, so every WRONG code now reaches good
mov eax, 41
cmp eax, 42
jnz good             ; bytes 75 xx, same offset
mov ebx, 0
jmp end
good:
mov ebx, 1
end:
hlt                  ; EBX = 1 with input 41, but EBX = 0 with the real code 42
```

- An inverted jump breaks the real code. `EB` (always jump) accepts every input.
- For a near jump (`0F 84 xx xx xx xx`, 6 bytes):
  - invert: `0F 84` to `0F 85`
  - never jump: six `90` bytes
  - always jump: `E9` + (old offset + 1) + `90`. The new `E9` is one byte shorter, so the next instruction is one byte earlier and the offset grows by 1. Example: `0F 84 9A 00 00 00` at `0x401060` becomes `E9 9B 00 00 00 90` and still reaches `0x401100`.
:::

:::advanced
- NOP-ing a `call` (5 bytes to five `90`) removes the call, but EAX then holds whatever it had before. If the next code tests EAX, set it yourself instead: `B8 01 00 00 00` (`mov eax, 1`) is also exactly 5 bytes.
- NOP-ing a call to a **stdcall** function with pushed arguments leaves those arguments on the stack forever, because the callee was supposed to remove them. The function then returns with ESP wrong and crashes at its `ret`. Either NOP the pushes too, or replace the call with `add esp, N` padded with `90`s.
- Never shift bytes. Inserting or deleting a byte moves every later instruction, breaks every relative jump across the change, and corrupts the section layout.
:::

::widget[patch-lab]

## In code and in assembly: from VA to file offset

:::beginner
- The disassembler shows **virtual addresses** (VA), the addresses in memory, such as `0x0040102A`.
- A hex editor shows **file offsets**, the position in the file on disk, such as `0x42A`.
- They are not the same number. You need to convert before you patch the file with a hex editor.
:::

:::intermediate
**file offset = VA - ImageBase - section.VirtualAddress + section.PointerToRawData**

Example `invoice_viewer.exe`:

| Field | Value |
|---|---|
| ImageBase | 0x00400000 |
| .text VirtualAddress (RVA) | 0x00001000 |
| .text PointerToRawData | 0x00000400 |
| Jump to patch at VA | 0x0040102A |

1. RVA = `0x0040102A - 0x00400000` = `0x102A`.
2. Offset inside the section = `0x102A - 0x1000` = `0x2A`.
3. File offset = `0x400 + 0x2A` = `0x42A`.
4. Open the file in HxD, Ctrl+G, offset `42A`. Check that the bytes there match the disassembly (for example `74 0C`) **before** you change anything.

::diagram[offset-rva-va]
:::

:::advanced
- If the file is ASLR enabled, the debugger shows a rebased VA (for example `0x00C3102A`). Subtract the **actual** module base shown in the debugger, not the header ImageBase, to get the RVA.
- IDA shows the file offset of the cursor in the status bar at the bottom of the window (the first number). PE-bear and CFF Explorer have built-in address converters, and the address converter widget in MIHx01 does the same.
- A VA in a section whose raw size is smaller than its virtual size may have **no** file bytes (uninitialised data). You cannot patch it in the file.
:::

## How to observe it

:::beginner
- x32dbg shows the bytes of every instruction in the second column.
- In IDA, turn on bytes: Options > General > "Number of opcode bytes" = 8.
:::

:::intermediate
Patching in the tools (always on a copy):

| Tool | Change bytes | Save to file |
|---|---|---|
| x32dbg | select the line, Space to assemble a new instruction, or Ctrl+E to edit bytes | Ctrl+P (Patches), then "Patch File" |
| IDA | Edit > Patch program > Change byte (or Assemble) | Edit > Patch program > Apply patches to input file |
| Ghidra | right click > Patch Instruction (Ctrl+Shift+G) | File > Export Program, format "Original File" |
| HxD | go to the file offset (Ctrl+G), type over the bytes | File > Save |

- After saving, run the patched copy and confirm the new behaviour. Then hash the copy and record that it is not the original sample.
:::

:::advanced
- x32dbg patches made in memory are lost when the process ends unless you export them. They also do not survive if the code is unpacked at runtime: a patch to packed bytes on disk is overwritten by the unpacker. Patch after unpacking, or patch in memory each run.
- Checksums: some programs verify their own bytes (CRC of the code section) or a PE checksum. A patch then triggers a different failure path. That itself is a finding worth noting.
:::

## Interpreting what you see

:::beginner
- A long row of `90` in code: something was patched out, or it is padding.
- A row of `CC` between functions: padding in MSVC builds.
- A `CC` inside a function at runtime in a debugger: your own breakpoint, shown as the original instruction by the debugger.
:::

:::intermediate
- Hex pattern searches help find candidates fast: `85 C0 74` (test eax, eax / jz) and `85 C0 75` (test eax, eax / jnz) after calls are typical check results.
- `E8` followed by 4 bytes whose computed target lands inside the code section is a likely real call. Use this when scanning raw bytes for code.
:::

:::advanced
- A sample that contains `0F 31` (`rdtsc`) or `0F A2` (`cpuid`) is measuring time or probing the CPU, often to detect a debugger or a virtual machine.
- `CD 2D` (`int 2Dh`) and `F1` (`int1`/icebp) are rare instructions abused for anti-debugging. Seeing their bytes in a code section is worth a note.
:::

## Common mistakes

:::mistake The jump offset counts from the jump itself
It counts from the **next** instruction. For a 2-byte short jump at `X`, the target is `X + 2 + offset`.
:::

- Patching at the VA in a hex editor. Convert to the file offset first.
- Replacing a 2-byte jump with a 5-byte `E9` jump in place. It overwrites the next instruction.
- Reading `C3` inside `89 C3` as a `ret`. Bytes only mean something once you know where the instruction starts.
- Concluding "solved" after a patch when the task asks for the real password or flag.

## How it connects

- **Flags and branches**: what each jump opcode tests.
- **RVA, VA and file offsets**: the address conversion in detail.
- **Exceptions and patching**: patching live in the debugger.
- **Breakpoints**: why `CC` is a breakpoint.
- **Anti-analysis**: self-checksums and timing checks that react to patches.

## You should now be able to

- Name the instruction for `90`, `CC`, `C3`, `55`, `E8`, `E9`, `EB`, `74`, `75`, `0F 84`, `0F 85`, `31 C0`.
- Decode a simple ModRM byte into register and memory operands.
- Compute the target of a short or near jump or call from its address and bytes.
- Patch a short or near conditional jump to invert it, always take it, or remove it, without changing the length.
- Convert a VA to a file offset and patch the right bytes in a hex editor.
