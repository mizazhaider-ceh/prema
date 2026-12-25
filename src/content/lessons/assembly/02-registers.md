---
id: registers
title: Registers and flags
track: assembly
order: 2
minutes: 35
summary: Name every x86 general purpose register and its usual job, predict the effect of writing a sub-register, and read the EFLAGS bits a debugger shows.
prereqs: cpu-architecture, bits-bytes-hex
concepts: register, eax, ebx, ecx, edx, esi, edi, esp, ebp, eip, eflags, zf, cf, sf, of, sub-register, x64-registers, zero-extension
tools: x32dbg, ida-free, ghidra
labs: lab-registers
---

## In short

- x86 has eight 32-bit general purpose registers: EAX, EBX, ECX, EDX, ESI, EDI, EBP, ESP.
- Each has a habit: EAX holds return values, ECX counts, ESP and EBP track the stack.
- Parts of a register have their own names: EAX contains AX, and AX contains AH and AL.
- EIP holds the address of the next instruction. EFLAGS holds single bit results such as ZF and CF.
- On x64 the registers grow to 64 bits (RAX ... R15), and writing a 32-bit part clears the upper half.

## What it is

:::beginner
- A **register** is a small storage box inside the CPU.
- On 32-bit x86 most registers hold 32 bits (4 bytes). That is a number from `0x00000000` to `0xFFFFFFFF`.
- Registers are the CPU's working memory. Reading them costs nothing.
- Think of them as the CPU's global variables. There are only a handful, so the program keeps reusing them.
:::

:::intermediate
There are four groups. Analysts care most about the first three.

| Group | Registers | Used for |
|---|---|---|
| General purpose | EAX EBX ECX EDX ESI EDI EBP ESP | Data, addresses, counters, the stack |
| Instruction pointer | EIP | Address of the next instruction |
| Status | EFLAGS | Result bits: zero, carry, sign, overflow ... |
| Segment | CS DS SS ES FS GS | Memory segments. On Windows, FS points to the thread's TEB |

- The "E" means **extended**. The 16-bit 8086 had AX, BX ... and the 386 extended them to 32 bits.
- On x64 the "R" names (RAX, RBX ...) are the 64-bit versions.
:::

:::advanced
- There are more register files: x87 floating point (ST0 to ST7), SSE (XMM0 to XMM7 in 32-bit mode, XMM0 to XMM15 on x64), AVX (YMM, ZMM), debug registers DR0 to DR7, and control registers CR0 to CR4.
- Debug registers DR0 to DR3 hold the addresses of **hardware breakpoints**, DR7 enables them. Anti-debugging code reads them through `GetThreadContext`. User mode code cannot use `mov` on DR registers directly.
- In 32-bit Windows, `fs:[0x18]` is the TEB's own address and `fs:[0x30]` is the PEB address. On x64 the TEB is at `gs:` and the PEB pointer is `gs:[0x60]`. Seeing `mov eax, fs:[30h]` in a sample means it is reading the PEB, often to check `BeingDebugged` at offset 2.
:::

::diagram[registers]

## Why it exists

:::beginner
- Memory is slow compared with the CPU. Registers keep the values the CPU needs right now.
- Instructions name registers with only 3 bits. That keeps instructions short and fast.
- Because there are so few, each register picked up a habit. Knowing the habits helps you guess what a value means.
:::

:::intermediate
Register habits (conventions). Compilers follow them, so you can use them to read code faster.

| Register | Name origin | Usual job |
|---|---|---|
| EAX | Accumulator | Return value of every function. First operand of `mul` and `div` |
| EBX | Base | Free use. Often a pointer that must survive calls (callee-saved) |
| ECX | Counter | Loop counter, `rep` count, `loop` instruction. `this` pointer in C++ (thiscall) |
| EDX | Data | High half of `mul` result and of the `div` dividend, remainder of `div` |
| ESI | Source index | Source pointer for string copies (`movsb`, `lodsb`) |
| EDI | Destination index | Destination pointer for string copies and fills (`stosb`) |
| EBP | Base pointer | Fixed point of the current stack frame. `[ebp+8]` is the first argument |
| ESP | Stack pointer | Top of the stack. Changed by `push`, `pop`, `call`, `ret` |

- After any `call`, look at **EAX**. That is what the function returned.
- A loop that ends with `dec ecx` / `jnz` is counting with ECX.
- In static reading you can often skip the bookkeeping with ESP and EBP and focus on the data registers.
:::

:::advanced
- These are conventions, not rules of the CPU, with a few hard exceptions: `mul`, `div`, `cdq` use EAX and EDX implicitly. `loop` and `jecxz` use ECX. `rep` string instructions use ECX, ESI, EDI. `push`, `pop`, `call`, `ret` use ESP.
- Hand-written or obfuscated code ignores the habits. If EBP is used as a general register, the function has no frame pointer, and locals are addressed through ESP.
- Callee-saved registers on Windows 32-bit: EBX, ESI, EDI, EBP. A function that uses them pushes them in its prologue and pops them before `ret`. Caller-saved (volatile): EAX, ECX, EDX. After a call you cannot trust their old values.
:::

## How it works: sub-registers

:::beginner
- A 32-bit register has smaller parts with their own names.
- EAX is 32 bits. Its lower 16 bits are **AX**.
- AX is split into two bytes: **AH** (high byte) and **AL** (low byte).
- Writing AL changes only the lowest byte of EAX. The rest stays.
:::

:::intermediate
```text
 bit 31            16 15      8 7       0
+------------------+---------+---------+
|  (no own name)   |   AH    |   AL    |   EAX = 0x11223344
|      1122        |   33    |   44    |   AX  = 0x3344
+------------------+---------+---------+
```

| 32-bit | 16-bit | High 8 | Low 8 |
|---|---|---|---|
| EAX | AX | AH | AL |
| EBX | BX | BH | BL |
| ECX | CX | CH | CL |
| EDX | DX | DH | DL |
| ESI | SI | none | none (SIL only on x64) |
| EDI | DI | none | none (DIL only on x64) |
| EBP | BP | none | none (BPL only on x64) |
| ESP | SP | none | none (SPL only on x64) |

Trace it. Predict each value before you step:

```asm-run
; sub-registers share bits with the full register
mov eax, 0x11223344
mov al, 0x55        ; EAX = 0x11223355
mov ah, 0x66        ; EAX = 0x11226655
mov ax, 0x7788      ; EAX = 0x11227788
mov bl, al          ; EBX = 0x00000088
mov bh, ah          ; EBX = 0x00007788
mov cx, ax          ; ECX = 0x00007788
```

- The top 16 bits of EAX (`0x1122`) never changed.
- In a disassembler, `mov al, [esi]` followed by `cmp al, 41h` means the code reads one character and compares it with `'A'`.
:::

:::advanced
- In 32-bit code a 16-bit operation needs the operand size prefix `66`: `mov ax, bx` is `66 89 D8`. Lots of `66` prefixes in a function hint at code that handles UTF-16 characters (`WCHAR`, 2 bytes).
- Writing an 8-bit or 16-bit register is a **partial register write**: the upper bits are kept. This creates a dependency on the old value, so compilers prefer `movzx eax, byte ptr [...]` to load a byte into a clean register.
- AH, BH, CH, DH cannot be used in the same instruction as a REX prefix on x64. That is why x64 code rarely uses them.
:::

## How it works: EIP and EFLAGS

:::beginner
- **EIP** holds the address of the next instruction. You cannot set it with `mov`. Jumps, calls and returns change it.
- **EFLAGS** is a register of single bits. Each bit is a small yes or no answer about the last calculation.
- The four flags you will use all the time:
  - **ZF** (zero flag): was the result zero?
  - **CF** (carry flag): did an unsigned calculation go past the limit (carry or borrow)?
  - **SF** (sign flag): is the top bit of the result 1 (negative if signed)?
  - **OF** (overflow flag): did a signed calculation give a wrong sign?
:::

:::intermediate
| Bit | Flag | Set to 1 when |
|---|---|---|
| 0 | CF Carry | Unsigned overflow: a carry out of the top bit (add) or a borrow (sub, cmp) |
| 2 | PF Parity | The lowest byte of the result has an even number of 1 bits |
| 4 | AF Adjust | Carry or borrow out of bit 3 (used for BCD maths, rarely matters) |
| 6 | ZF Zero | The result is 0 |
| 7 | SF Sign | The top bit of the result is 1 |
| 8 | TF Trap | Single step mode: the CPU raises a debug exception after each instruction |
| 9 | IF Interrupt | Hardware interrupts enabled (always 1 in user mode) |
| 10 | DF Direction | String instructions move backwards (decrement ESI and EDI) |
| 11 | OF Overflow | Signed overflow: the result does not fit in the signed range |

- Bit 1 is always 1. A typical EFLAGS value in a debugger is `0x00000246`: bits 1, 2 (PF), 6 (ZF) and 9 (IF).
- Not every instruction sets every flag. `mov`, `lea`, `push`, `pop` and `jmp` do not change flags at all. `inc` and `dec` change ZF, SF, OF, PF, AF but **not** CF.

Watch the flags in this trace:

```asm-run
; unsigned wrap sets CF, signed wrap sets OF
mov al, 0xFF
add al, 1          ; AL = 0x00: CF=1 ZF=1 SF=0 OF=0
mov bl, 0x7F
add bl, 1          ; BL = 0x80: CF=0 ZF=0 SF=1 OF=1
mov cl, 0x80
add cl, 0x80       ; CL = 0x00: CF=1 ZF=1 SF=0 OF=1
```

- `0xFF + 1`: unsigned 255 + 1 = 256 does not fit in a byte, so CF = 1. Signed it is -1 + 1 = 0, which is fine, so OF = 0.
- `0x7F + 1`: signed 127 + 1 = 128 does not fit (signed byte max is 127), so OF = 1. Unsigned 128 fits, so CF = 0.
- `0x80 + 0x80`: unsigned 256 does not fit (CF = 1), and signed -128 + -128 = -256 does not fit (OF = 1).
:::

:::advanced
- The CPU does not know if your numbers are signed or unsigned. It computes both answers at once: CF for the unsigned view and OF for the signed view. The **jump instruction** you choose later decides which view counts (`jb` uses CF, `jl` uses SF and OF).
- OF after an addition is 1 when both inputs have the same sign and the result has the other sign.
- TF is how single stepping works: the debugger sets TF, the CPU runs one instruction and raises a debug exception (`EXCEPTION_SINGLE_STEP`, `0x80000004`). Some anti-debugging code sets TF itself with `pushfd` / `popfd` and checks whether its own exception handler gets the exception.
- DF must be 0 when a function is called or returns (Windows and System V both require it). Code that runs `std` must run `cld` afterwards.
:::

::diagram[eflags]

## In memory and in the CPU: x64 registers

:::beginner
- 64-bit CPUs have bigger registers: 64 bits (8 bytes) each.
- The names start with R: RAX, RBX, RCX, RDX, RSI, RDI, RBP, RSP.
- There are 8 extra ones: R8 to R15.
- The instruction pointer is RIP.
:::

:::intermediate
| 64-bit | Low 32 | Low 16 | Low 8 |
|---|---|---|---|
| RAX | EAX | AX | AL |
| RSI | ESI | SI | SIL |
| RSP | ESP | SP | SPL |
| R8 | R8D | R8W | R8B |
| R15 | R15D | R15W | R15B |

**The rule that surprises everyone:**

- Writing a **32-bit** register clears the upper 32 bits of the 64-bit register.
- Writing an **8-bit or 16-bit** register keeps all other bits.

```asm
; assume RAX = 0x1122334455667788 before each line
mov eax, 0xAABBCCDD   ; RAX = 0x00000000AABBCCDD  (upper half cleared)
mov ax,  0xAABB       ; RAX = 0x112233445566AABB  (only low 16 bits)
mov al,  0xAA         ; RAX = 0x11223344556677AA  (only low 8 bits)
xor eax, eax          ; RAX = 0x0000000000000000  (whole register zero)
```

- This is why x64 compilers write `xor eax, eax` to zero RAX, and `mov ecx, 5` to set RCX to 5. Both are shorter than the 64-bit forms and do the same job.
:::

:::advanced
- **RIP-relative addressing** is new in x64: `mov rax, [rip+0x2F3A]` reads memory relative to the next instruction. Disassemblers show the computed address (`mov rax, cs:qword_140003010`). This is how x64 code reaches globals without relocations.
- The default x64 image base for EXEs from MSVC is `0x0000000140000000`, so code addresses look like `0x140001000`.
- Zero extension on 32-bit writes exists so the CPU does not have to merge with the old upper half. It removes a false dependency and makes 32-bit operations as fast as 64-bit ones.
:::

## In code and in assembly

:::beginner
- A function returns its value in EAX. So `return 1;` often becomes `mov eax, 1` just before `ret`.
- A `for` loop often keeps its counter in ECX or ESI.
:::

:::intermediate
```c
int check(int x) {
    if (x > 10) return 1;
    return 0;
}
```

```asm
mov  eax, [ebp+8]   ; EAX = x (first argument)
cmp  eax, 10        ; compare, sets flags
jle  short not_big
mov  eax, 1         ; return 1
jmp  short done
not_big:
xor  eax, eax       ; return 0
done:
```

Multiplication uses EDX as the high half. Try it:

```asm-run
; mul ecx: EDX:EAX = EAX * ECX (unsigned, 64-bit result)
mov eax, 0x00010000
mov ecx, 0x00030000
mul ecx            ; 0x10000 * 0x30000 = 0x300000000
                   ; EDX = 0x00000003, EAX = 0x00000000, CF=1 OF=1
```

- The full result `0x3_0000_0000` needs 34 bits. The low 32 bits go in EAX, the high bits in EDX.
- CF and OF are 1 because the upper half (EDX) is not zero.
:::

:::advanced
- A function that returns a 64-bit value in 32-bit code returns it in **EDX:EAX**. If you see EDX set just before `ret`, the return type may be `__int64`.
- Floating point results come back in ST0 (x87) in 32-bit code and in XMM0 on x64.
- Structs larger than 8 bytes are returned through a hidden pointer argument that the caller provides; the function also returns that pointer in EAX.
:::

## How to observe it

:::beginner
- In x32dbg, the register pane shows EAX, EBX, ECX, EDX, EBP, ESP, ESI, EDI, EIP and EFLAGS.
- Registers that changed in the last step are shown in red.
- Under EFLAGS you see each flag as 0 or 1: ZF, OF, CF, PF, SF, TF, AF, DF, IF.
- You can double click a flag to flip it. That is a quick way to force a branch while testing.
:::

:::intermediate
- x32dbg also shows a hint next to a register that holds a pointer: for example the string it points to (`EAX 00403000 "MIH{demo}"`).
- In IDA and Ghidra (static), you see no values. You keep your own notes. Write a small table: register, value or meaning, where it was set.
- Use the simulator below to try sub-register writes and see the flag bits update.
:::

:::advanced
- On x64dbg the pane switches to RAX ... R15 and RIP automatically.
- You can change a register value in the debugger (double click, type) to test a theory. For example, set EAX to 1 after a check function returns 0 and see whether the program takes the "success" path.
:::

::widget[cpu-sim]

::widget[base-converter]

## Interpreting what you see

:::beginner
- EAX right after a `call` = the return value. Write it down.
- ECX that goes down by 1 each round = a counter.
- ESI and EDI used together near a loop = copying or comparing memory.
:::

:::intermediate
| You see | Likely meaning |
|---|---|
| `test eax, eax` right after `call` | Check if the function returned 0 (FALSE / NULL / failure) |
| `cmp eax, 0FFFFFFFFh` after `call CreateFileA` | Check for `INVALID_HANDLE_VALUE` (-1) |
| `mov ecx, [ebp+var_C]` then `mov eax, [ecx+4]` | ECX is a pointer to a structure or object |
| `rep movsb` | Copy ECX bytes from [ESI] to [EDI] (like `memcpy`) |
| `rep stosb` with AL = 0 | Fill ECX bytes at [EDI] with zero (like `memset`) |
:::

:::advanced
- Callee-saved registers keep values across calls. If a function loads a pointer into ESI before a loop full of calls, ESI is that pointer through the whole loop. That saves you from re-tracing it after each call.
- When registers do not follow the habits (for example ESP used as data, or EBP pointing to a buffer), suspect hand-written assembly, a packer stub or obfuscation.
:::

## Common mistakes

:::mistake AH is not the upper half of EAX
AH is bits 8 to 15 only. The upper 16 bits of EAX (bits 16 to 31) have no own name in 32-bit mode.
:::

- Forgetting that `mov al, x` keeps the rest of EAX. Old bytes can still be there.
- Thinking `inc` sets CF. It does not. A loop that uses `inc` and then `jc` behaves differently from `add ..., 1`.
- Reading a flag value after an instruction that leaves it **undefined** (for example any flag after `div`). Do not trust it.
- Assuming EAX still holds your value after a `call`. EAX, ECX and EDX may be changed by any called function.
- On x64, thinking `mov eax, 1` keeps the upper half of RAX. It clears it.

## How it connects

- **Operands and addressing**: how instructions use registers as values and as pointers.
- **Arithmetic and logic**: which flags each instruction sets.
- **Flags and branches**: how jumps read ZF, CF, SF and OF.
- **Calling conventions**: which registers carry arguments and return values.
- **Debugger layout**: the register pane in x32dbg.

## You should now be able to

- List the eight 32-bit general purpose registers and the usual job of each.
- Predict the value of EAX after writes to AL, AH and AX.
- Name the bit position and meaning of CF, PF, AF, ZF, SF, TF, IF, DF and OF.
- Tell which flags `add` sets for a given pair of byte values.
- Explain what `mul ecx` puts in EDX and EAX.
- Predict the value of RAX after writing EAX, AX or AL on x64.
