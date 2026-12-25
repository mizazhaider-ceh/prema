---
id: operands-and-addressing
title: Operands and memory addressing
track: assembly
order: 3
minutes: 40
summary: Tell immediate, register and memory operands apart, compute any effective address, and predict what mov, lea, movzx and movsx put in a register.
prereqs: registers, endianness, pointers
concepts: mov, lea, operand, immediate, effective-address, dereference, pointer, endianness, movzx, movsx, size-specifier
tools: ida-free, ghidra, x32dbg
labs: lab-registers
---

## In short

- An operand is one of three things: a constant (immediate), a register, or a memory location.
- Square brackets mean memory. `[ebx]` is "the value stored at the address in EBX".
- A memory address can be built as `base + index * scale + displacement`, with scale 1, 2, 4 or 8.
- `mov` copies a value. `lea` only computes an address and never reads memory.
- x86 stores numbers little-endian: the lowest byte first.

## What it is

:::beginner
Most instructions look like this:

```asm
mnemonic destination, source
```

- The **mnemonic** is the operation: `mov`, `add`, `cmp` ...
- The **destination** is where the result goes. It comes first (Intel syntax).
- The **source** is where the input comes from.
- Each of them is an **operand**.

There are three kinds of operands:

| Kind | Example | Means |
|---|---|---|
| Immediate | `5`, `0x42`, `'A'` | A fixed number written inside the instruction |
| Register | `eax`, `cl` | The value in that register |
| Memory | `[ebx]`, `[0x403000]` | The value stored in RAM at that address |

Picture a street of numbered post boxes:

- `ebx` is a note in your hand with a box number on it, say `403000`.
- `mov eax, ebx` copies the note. EAX now also says `403000`.
- `mov eax, [ebx]` walks to box `403000`, opens it, and copies what is inside.
:::

:::intermediate
The five `mov` forms you will see every day. Assume EBX = `0x00403000` and memory at `0x00403000` holds the dword `0x0000000A`:

| Instruction | Operand kinds | Result |
|---|---|---|
| `mov eax, ebx` | register, register | EAX = `0x00403000` |
| `mov eax, 0x42` | register, immediate | EAX = `0x00000042` |
| `mov eax, [0x00403000]` | register, memory (direct address) | EAX = `0x0000000A` |
| `mov eax, [ebx]` | register, memory (address in register) | EAX = `0x0000000A` |
| `mov eax, [ebx+esi*4]` | register, memory (base + index * scale) | EAX = the dword at `0x403000 + ESI*4` |

Allowed combinations for `mov`:

- register to register, immediate to register, memory to register
- register to memory, immediate to memory
- **not** memory to memory. Use a register in between.
- **not** an immediate as destination (`mov 5, eax` is meaningless).
- Both operands must have the same size (`mov eax, bl` is invalid; use `movzx`).
:::

:::advanced
- One instruction can have at most one explicit memory operand, with a few special exceptions (`movs`, `cmps`, `push [mem]`, `pop [mem]`) where one memory side is implicit.
- Every memory access also uses a segment register. In normal Windows user code DS, ES and SS all have base 0, so `[ebx]` is just address EBX. FS has a non-zero base: the current thread's TEB. That is why `fs:[0]` and `fs:[30h]` mean something different from `[0]` and `[30h]`.
- Some instructions have **implicit** operands: `mul ecx` also uses EAX and EDX, `push eax` also writes `[esp]`. The disassembly line does not always show everything an instruction touches.
:::

::diagram[pointer]

## Why it exists

:::beginner
- Programs work with variables. Some are in registers, most are in memory.
- C code like `x = *p;` (read through a pointer) becomes `mov eax, [ecx]`.
- C code like `x = arr[i];` becomes a memory operand with an index.
- Reading brackets right is the most important skill in assembly. Get it wrong and every value after it is wrong.
:::

:::intermediate
The effective address formula exists because C needs it all the time:

| C | Address calculation | Assembly operand |
|---|---|---|
| `*p` | p | `[eax]` |
| `p->field` (field at offset 8) | p + 8 | `[eax+8]` |
| `local` variable | EBP - 4 | `[ebp-4]` |
| `arr[i]` for `int arr[]` | arr + i*4 | `[ebx+esi*4]` |
| `s[i].y` (struct of 8 bytes, y at offset 4) | s + i*8 + 4 | `[ebx+esi*8+4]` |
| global `counter` | fixed address | `[0x00403010]` |

- The CPU computes the full address in one go, without extra instructions.
:::

:::advanced
- Full form: `[base + index * scale + disp]`
  - base: any 32-bit general register
  - index: any general register except ESP
  - scale: 1, 2, 4 or 8 (matches element sizes: char, short, int or pointer, double or 64-bit)
  - disp: a signed 8-bit or 32-bit constant
- The scale limit is why you see `imul ecx, 0Ch` or `lea ecx, [ecx+ecx*2]` followed by `[ebx+ecx*4]` for arrays of 12-byte structs: 3 * 4 = 12.
- Encoded in the ModRM and SIB bytes. You will meet them in the instruction encoding lesson.
:::

## How it works: brackets and sizes

:::beginner
- No brackets: use the value itself.
- Brackets: go to that address in memory and use what is there.
- `[ebx+8]` means: take the address in EBX, add 8, and go there.
:::

:::intermediate
Trace this and check each comment:

```asm-run
; registers versus memory: brackets mean "go to this address"
lea ebx, [table]        ; EBX = 0x00403000, the ADDRESS of table
mov eax, ebx            ; EAX = 0x00403000, a copy of the address
mov eax, [ebx]          ; EAX = 0x0000000A, table[0]
mov eax, [ebx+8]        ; EAX = 0x0000001E, table[2]
mov esi, 3
mov eax, [ebx+esi*4]    ; EAX = 0x00000028, table[3]
mov edi, 1
mov eax, [table+edi*4]  ; EAX = 0x00000014, table[1]
mov eax, 0x42           ; EAX = 0x00000042, an immediate
hlt

section .data
table dd 10, 20, 30, 40, 50
```

- `table` starts at `0x00403000`. Each `dd` is 4 bytes, so element *i* is at `0x00403000 + i*4`.
- `[ebx+8]` is byte offset 8 = element 2 = 30 = `0x1E`.
- `[table+edi*4]` uses the label as the base address and EDI as the index.

**Size specifiers.** When no register shows the size, you must say it:

| Specifier | Size | C type |
|---|---|---|
| `byte ptr` | 1 byte | `char`, `unsigned char` |
| `word ptr` | 2 bytes | `short`, `WCHAR` |
| `dword ptr` | 4 bytes | `int`, `DWORD`, a 32-bit pointer |
| `qword ptr` | 8 bytes | `__int64`, a 64-bit pointer |

- `mov [edi], 5` is ambiguous: 1, 2 or 4 bytes? The assembler needs `mov dword ptr [edi], 5`.
- `mov [edi], al` needs nothing: AL is 1 byte, so it is a byte write.
- IDA writes `mov [ebp+var_4], 0` with the size from the variable type, or `mov dword ptr [eax], 0` when it does not know a type.
:::

:::advanced
- `cmp byte ptr [eax+ecx], 0` tests one character of a string. `cmp word ptr [eax+ecx*2], 0` tests one UTF-16 character. The size tells you the string type.
- Writes smaller than 4 bytes leave the neighbouring bytes alone. Writes of 4 bytes at an odd address are legal on x86 (unaligned) and only a little slower.
- IDA's `ds:` prefix, as in `mov eax, ds:dword_403010`, only reminds you the access uses DS. It does not change the address in Windows user mode.
:::

## How it works: lea, movzx and movsx

:::beginner
- `lea` means **load effective address**.
- It does the address maths, but does not open the box. It puts the address itself in the register.
- `lea eax, [ebp-20h]` gives EAX the address of a local buffer. Code does this to pass a pointer to a function.
- `movzx` and `movsx` load a small value into a big register and fill the rest:
  - `movzx` fills with zeros (for unsigned values).
  - `movsx` copies the sign bit (for signed values).
:::

:::intermediate
Compilers also use `lea` as a fast calculator, because it can add and multiply by 2, 4 or 8 in one instruction and does not touch the flags:

```asm-run
; lea does arithmetic without reading memory and without changing flags
mov eax, 7
mov ecx, 5
lea edx, [eax+eax*2]      ; EDX = 7 + 7*2 = 21 = 0x15
lea ebx, [eax+ecx*4+10]   ; EBX = 7 + 5*4 + 10 = 37 = 0x25
lea esi, [ecx+ecx*4]      ; ESI = 5 * 5 = 25 = 0x19
lea edi, [ebx-1]          ; EDI = 36 = 0x24
```

Zero extension and sign extension, plus little-endian loads:

```asm-run
; little-endian: the lowest byte sits at the lowest address
lea edx, [val]                ; EDX = 0x00403000, the address of val
mov eax, [edx]                ; EAX = 0x11223344
movzx ebx, byte ptr [edx]     ; EBX = 0x00000044 (first byte in memory)
movzx ecx, word ptr [edx+1]   ; bytes 33 22 -> ECX = 0x00002233
mov al, [edx+3]               ; AL = 0x11, so EAX = 0x11223311
movzx esi, byte ptr [small]   ; ESI = 0x000000F0 (unsigned 240)
movsx edi, byte ptr [small]   ; EDI = 0xFFFFFFF0 (signed -16)
hlt

section .data
val   dd 0x11223344
small db 0xF0
```

- In memory `val` is the bytes `44 33 22 11`.
- `movsx` saw the top bit of `0xF0` was 1, so it filled the upper 24 bits with 1s.
:::

:::advanced
- `lea` never faults, because no memory is accessed. `lea eax, [0]` is fine. `mov eax, [0]` crashes with an access violation (`0xC0000005`).
- `lea` has no 8-bit form. When a compiler needs a small result it uses a 32-bit `lea` and ignores the upper bits.
- `movsx` vs `movzx` tells you the **C type**: `movsx` after loading a `char` means it was `signed char` (the default `char` in MSVC); `movzx` means `unsigned char` or `BYTE`. Ghidra and IDA use this to pick variable types.
- `xchg eax, ebx` swaps two registers. `xchg` with a memory operand is automatically atomic (it locks the bus), so you see it in spin locks.
:::

::diagram[endianness]

::widget[endianness-lab]

## In memory and in the CPU

:::beginner
- Memory is one long row of bytes. Each byte has an address.
- A 4-byte number takes 4 neighbouring addresses.
- x86 puts the smallest byte first. So `0x41424344` is stored as `44 43 42 41`.
:::

:::intermediate
Writing to memory, byte by byte. Step through and watch the data view:

```asm-run
; build a small string in memory with dword and byte writes
lea edi, [buf]
mov dword ptr [edi], 0x41424344   ; bytes 44 43 42 41 = "DCBA"
mov byte ptr [edi+4], 0x45        ; byte 45 = "E"
mov word ptr [edi+5], 0x4746      ; bytes 46 47 = "FG"
mov al, [edi]                     ; AL = 0x44 ('D')
mov ebx, [edi+4]                  ; EBX = 0x00474645
hlt

section .data
buf times 8 db 0
```

- After the trace, `buf` holds `44 43 42 41 45 46 47 00`, the string `"DCBAEFG"`.
- This is exactly how **stack strings** look in malware: a string written as a few `mov dword ptr [ebp-x], ...` instructions so that a strings tool does not find it. Read the immediates as little-endian text.
:::

:::advanced
- `mov dword ptr [ebp-10h], 6C6C6568h` followed by `mov word ptr [ebp-0Ch], 6Fh` writes `68 65 6C 6C 6F 00` = `"hello"`. IDA can show the immediate as characters: put the cursor on it and press R.
- Code bytes are not "reversed". Instructions are read in address order. Only multi-byte **values** (immediates, displacements, data) are little-endian inside the instruction: `B8 44 43 42 41` is `mov eax, 41424344h`.
:::

## In code and in assembly

:::beginner
```c
int  nums[4] = {3, 6, 9, 12};
int *p = &nums[1];
int  a = *p;        // a = 6
int  b = nums[3];   // b = 12
```

```asm
lea  ecx, [nums+4]     ; p = &nums[1]   (address, no read)
mov  eax, [ecx]        ; a = *p         (read memory)
mov  edx, [nums+12]    ; b = nums[3]    (3 * 4 = 12)
```
:::

:::intermediate
How a disassembler shows the same operands:

| IDA | Ghidra | Meaning |
|---|---|---|
| `mov eax, [ebp+arg_0]` | `MOV EAX, dword ptr [EBP + param_1]` | first argument |
| `mov eax, [ebp+var_4]` | `MOV EAX, dword ptr [EBP + local_8]` | a local at EBP-4 |
| `mov eax, dword_403010` | `MOV EAX, [DAT_00403010]` | a global dword |
| `push offset aHello` | `PUSH s_Hello_00403020` | the address of a string |
| `lea eax, [ebp+Buffer]` | `LEA EAX, [EBP + local_108]` | the address of a local buffer |

- `offset` in IDA means "the address of", not the value. `push offset aHello` pushes the address of the string.
- IDA hides the number: `var_4` is `-4`. Press K on the operand to toggle back to `[ebp-4]`.
- Ghidra names locals by their distance from the stack pointer at function entry. `local_8` is `[ebp-4]`, because the return address and saved EBP take the first 8 bytes.
:::

:::advanced
- `mov eax, offset dword_403010` (immediate, the address) and `mov eax, dword_403010` (memory, the value) differ by one word. In bytes: `B8 10 30 40 00` versus `A1 10 30 40 00`.
- A displacement that looks like an address, for example `[eax+403000h]`, usually means EAX is an index and `0x403000` is the start of a global array.
- When the base register is ESP, the offsets change whenever ESP moves. `[esp+4]` before a `push` is `[esp+8]` after it. IDA tracks this for you and names it `[esp+8+var_4]` style.
:::

## How to observe it

:::beginner
- In x32dbg, select an instruction with a memory operand. The info box under the disassembly shows the computed address and the value there, for example `dword ptr [ebx+8]=[00403008]=0000001E`.
- Right click a register and choose "Follow in Dump" to see the memory it points to.
:::

:::intermediate
- In IDA, double click an operand like `dword_403010` to jump to the data. Press X on it to see every instruction that reads or writes it.
- In Ghidra, hover over an operand to see the address and value. Ctrl+Shift+F shows references.
- Use the simulator and the memory view to confirm little-endian byte order.
:::

:::advanced
- x32dbg "Follow in Dump" on `[ebp-10]` shows locals. Use the "Dump" pane with dword view (right click > Integer > Hex 32-bit) to read 4-byte values without reversing bytes in your head.
- For `[base+index*scale]` operands, check that the index register is what you expect. Wrong index assumptions are the main cause of wrong static conclusions about arrays.
:::

::widget[cpu-sim]

## Interpreting what you see

:::beginner
- `[ebp-something]`: a local variable.
- `[ebp+something]`: an argument (from `[ebp+8]` upward).
- `[esi]` or `[eax+n]`: something reached through a pointer.
- A fixed address like `[403010]`: a global variable.
:::

:::intermediate
| Pattern | Probably |
|---|---|
| `mov eax, [ebp+8]` then `mov ecx, [eax+4]` | First argument is a pointer to a struct or array. ECX = field at offset 4 |
| `movzx eax, byte ptr [ecx+edx]` in a loop | Reading a string or byte buffer one byte at a time |
| `lea eax, [ebp-104h]` then `push eax` then `call` | Passing a 260-byte local buffer (MAX_PATH) to a function |
| `mov [eax+ecx*4], edx` | Storing into an int or pointer array |
:::

:::advanced
- `0x104` (260) is `MAX_PATH`. A local buffer of that size passed to an API is almost always a file path (GetModuleFileNameA, GetTempPathA).
- `lea eax, [eax+0]` or `lea esi, [esi+0]` with no effect is padding the compiler adds to align a loop. It is a multi-byte `nop`.
:::

## Common mistakes

:::mistake mov eax, [ebx] is not mov eax, ebx
The first reads memory at the address in EBX. The second copies the address itself. One pair of brackets changes the whole meaning.
:::

- Thinking `lea` reads memory. It never does.
- Reading the bytes of a dword in the wrong order. Memory `78 56 34 12` is the value `0x12345678`.
- Forgetting the scale: `[ebx+ecx*4]` with ECX = 2 is byte offset 8, not 2.
- Trying to read `mov [a], [b]` as valid. Memory to memory `mov` does not exist.
- Mixing up `movzx` and `movsx` on bytes `0x80` to `0xFF`. The results differ in all upper bits.

## How it connects

- **Pointers** and **arrays and strings**: the C side of these operands.
- **Arithmetic and logic**: the same operand forms for `add`, `and`, `xor` ...
- **Stack instructions**: `[ebp+8]` and `[ebp-4]` explained by the stack frame.
- **Data-flow reasoning**: following a value through registers and memory.
- **Strings analysis**: stack strings built with immediate writes.

## You should now be able to

- Classify each operand of an instruction as immediate, register or memory.
- Compute an effective address from base, index, scale and displacement.
- Predict the result of `mov eax, ebx`, `mov eax, [ebx]` and `lea eax, [ebx]`.
- Use `lea` arithmetic to compute values like `[eax+eax*2]`.
- Predict `movzx` and `movsx` results for any byte.
- Read little-endian values and stack strings from immediates.
