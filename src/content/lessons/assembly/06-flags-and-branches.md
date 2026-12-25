---
id: flags-and-branches
title: Compares, flags and conditional jumps
track: assembly
order: 6
minutes: 45
summary: Predict the flags after cmp and test, decide whether any conditional jump is taken, tell signed from unsigned comparisons, and rebuild if/else and loops from jumps.
prereqs: registers, arithmetic-and-logic
concepts: cmp, test, jcc, jmp, zf, cf, sf, of, eflags, loop, signed-unsigned, branch
tools: x32dbg, ida-free, ghidra
labs: lab-flags-branches
---

## In short

- `cmp a, b` computes `a - b`, throws the result away and keeps the flags.
- `test a, b` computes `a AND b`, throws the result away and keeps the flags.
- A conditional jump (`jz`, `jg`, `ja` ...) looks only at the flags and either jumps or falls through.
- `ja`/`jb` are for unsigned values (they read CF). `jg`/`jl` are for signed values (they read SF and OF).
- Compilers usually jump **around** the code of an `if`, so the jump condition is the opposite of the C condition.

## What it is

:::beginner
- Programs make decisions: "if the password is right, show the flag".
- In assembly a decision takes two instructions:
  1. A **compare** (`cmp` or `test`) that sets the flags.
  2. A **conditional jump** that reads the flags and decides where to go.
- If the condition is true, EIP jumps to the target. If not, the CPU just continues with the next line.

Picture a railway switch. `cmp` sets the lever. The jump is the train: it goes left or straight on, depending on the lever.
:::

:::intermediate
| Instruction | Computes | Keeps result? | Used for |
|---|---|---|---|
| `cmp a, b` | a - b | no, only flags | equal, less, greater |
| `test a, b` | a AND b | no, only flags | zero check, bit check |
| `jmp target` | | | always jump |
| `jcc target` | | | jump if condition cc is true |

- `cmp eax, 5` sets the same flags as `sub eax, 5`, but EAX keeps its value.
- `test eax, eax` sets ZF = 1 exactly when EAX = 0.
:::

:::advanced
- Any flag-setting instruction can feed a jump, not just `cmp` and `test`. `dec ecx` / `jnz loop` uses the flags of `dec`. `sub eax, ebx` / `jb` uses the borrow of `sub`.
- `setcc` (for example `setz al`) writes 1 or 0 into a byte register instead of jumping. `cmovcc` (for example `cmovl eax, ecx`) moves only if the condition holds. Optimising compilers use both to avoid branches, so a decision may have **no jump at all**.
:::

## Why it exists

:::beginner
- Every `if`, `while`, `for` and `switch` in C becomes compares and jumps.
- In a crackme or a malware sample, the interesting decision is often one `cmp` and one jump: "is the key right?", "is a debugger present?", "is today the trigger date?".
- Find that pair and you understand the program's choice.
:::

:::intermediate
- The CPU does not know if your values are signed or unsigned. So the flags give both answers, and there are two families of jumps:
  - **above / below** (`ja`, `jae`, `jb`, `jbe`) treat values as unsigned.
  - **greater / less** (`jg`, `jge`, `jl`, `jle`) treat values as signed.
- The compiler picks the family from the C type. So the jump also tells **you** the type: `jl` after `cmp` means a signed `int`. `jb` means `unsigned`, a size, or a pointer.
:::

:::advanced
- Decompilers use the jump family to guess types. When IDA shows `if ( (unsigned int)x > 5 )`, it saw `ja`.
- Array bounds checks are often done unsigned: `cmp eax, 10` / `jae error` rejects negative indexes too, since a negative signed value is a huge unsigned value. One unsigned compare covers both `i < 0` and `i >= 10`.
:::

## How it works: how cmp sets the flags

:::beginner
For `cmp a, b` (computes `a - b`):

- **ZF = 1** if a and b are equal (the difference is 0).
- **CF = 1** if a is smaller than b as unsigned numbers (the subtraction needed a borrow).
- **SF = 1** if the difference has its top bit set.
- **OF = 1** if the signed subtraction overflowed.
:::

:::intermediate
```asm-run
; cmp is a subtraction that only keeps the flags
mov eax, 5
cmp eax, 5          ; 5 - 5 = 0:          ZF=1 CF=0 SF=0 OF=0
cmp eax, 9          ; 5 - 9 = 0xFFFFFFFC: ZF=0 CF=1 SF=1 OF=0
cmp eax, 2          ; 5 - 2 = 3:          ZF=0 CF=0 SF=0 OF=0
mov ebx, 0x80000000
cmp ebx, 1          ; 0x80000000 - 1 = 0x7FFFFFFF: ZF=0 CF=0 SF=0 OF=1
```

- Step through and check the flags after each `cmp`. EAX stays 5 the whole time.
- The last one: signed, `-2147483648 - 1` does not fit, so OF = 1. Unsigned, `0x80000000` is bigger than 1, so CF = 0.

How `test` sets the flags:

```asm-run
; test is an AND that only keeps the flags
mov al, 0x6C        ; 0110 1100
mov bl, 0x93        ; 1001 0011
test al, bl         ; 0x6C & 0x93 = 0x00: ZF=1
test al, al         ; 0x6C & 0x6C = 0x6C: ZF=0, SF=0
mov cl, 0xC0
test cl, 0x80       ; bit 7 set: ZF=0, SF=1
test cl, 0x01       ; bit 0 clear: ZF=1
```

- `test` always sets CF = 0 and OF = 0.
:::

:::advanced
For `cmp a, b` with result `r = a - b` (in the operand size):

- CF = 1 exactly when unsigned a < unsigned b.
- OF = 1 when a and b have **different** signs and r has a sign different from a.
- Signed a < b exactly when SF ≠ OF. That is why `jl` tests `SF != OF` and not just SF: an overflow flips the sign bit of the result.
- `cmp` with an immediate smaller than the operand (`cmp eax, -1` encoded as `83 F8 FF`) sign-extends the immediate first. `cmp al, 0FFh` and `cmp eax, 0FFh` compare against different values.
:::

::diagram[eflags]

## How it works: the conditional jumps

:::beginner
The ones you need first:

| Jump | Jump if | After `cmp a, b` means |
|---|---|---|
| `je` / `jz` | ZF = 1 | a == b |
| `jne` / `jnz` | ZF = 0 | a != b |
| `jg` | greater | a > b (signed) |
| `jl` | less | a < b (signed) |
| `ja` | above | a > b (unsigned) |
| `jb` | below | a < b (unsigned) |

- `je` and `jz` are the same instruction with two names. "Equal" after `cmp`, "zero" after `test` or arithmetic.
:::

:::intermediate
The full table. Every jump has an opposite: add or remove the `n`.

| Jump (aliases) | Flags tested | After `cmp a, b` |
|---|---|---|
| `jz`, `je` | ZF = 1 | a == b |
| `jnz`, `jne` | ZF = 0 | a != b |
| `jg`, `jnle` | ZF = 0 and SF = OF | a > b signed |
| `jge`, `jnl` | SF = OF | a >= b signed |
| `jl`, `jnge` | SF ≠ OF | a < b signed |
| `jle`, `jng` | ZF = 1 or SF ≠ OF | a <= b signed |
| `ja`, `jnbe` | CF = 0 and ZF = 0 | a > b unsigned |
| `jae`, `jnb`, `jnc` | CF = 0 | a >= b unsigned |
| `jb`, `jnae`, `jc` | CF = 1 | a < b unsigned |
| `jbe`, `jna` | CF = 1 or ZF = 1 | a <= b unsigned |
| `js` | SF = 1 | result negative |
| `jns` | SF = 0 | result not negative |
| `jo` | OF = 1 | signed overflow |
| `jno` | OF = 0 | no signed overflow |
| `jecxz` | ECX = 0 (no flags) | counter is zero |
| `loop` | decrements ECX, jumps if ECX ≠ 0 (no flags) | counted loop |

Try the interactive table: set flags and see which jumps are taken.
:::

:::advanced
- `jp`/`jpe` (PF = 1) and `jnp`/`jpo` (PF = 0) also exist. Compilers use them after floating point compares to detect NaN. In integer code they are rare and sometimes a sign of obfuscation.
- `jecxz` and `loop` only have short (8-bit) forms. `loop` does not touch the flags, so code can test flags set before it.
- Opaque predicates: obfuscators add jumps whose condition is always true or always false (for example `xor eax, eax` / `jnz far_away`). The disassembler shows both edges, but only one can run. Check whether the flags at a jump are fixed by the instructions before it.
:::

::widget[jcc-table]

## How it works: signed versus unsigned

:::beginner
- `0xFFFFFFFF` is a very big number if unsigned (4294967295).
- The same bits are -1 if signed.
- So "is `0xFFFFFFFF` bigger than 1?" has two answers. The jump decides which question was asked.
:::

:::intermediate
```asm-run
; the same cmp, two different answers
mov eax, 0xFFFFFFFF   ; -1 signed, 4294967295 unsigned
mov ebx, 1
xor ecx, ecx
xor edx, edx
cmp eax, ebx          ; flags: ZF=0 CF=0 SF=1 OF=0
jle skip_signed       ; signed: -1 <= 1, so this jump IS taken
mov ecx, 1            ; skipped
skip_signed:
cmp eax, ebx
jbe skip_unsigned     ; unsigned: 4294967295 > 1, so NOT taken
mov edx, 1            ; runs: EDX = 1
skip_unsigned:
hlt
```

- Final state: ECX = 0, EDX = 1.
- `jle` read SF ≠ OF (1 ≠ 0, true). `jbe` read CF = 1 or ZF = 1 (both 0, false).
:::

:::advanced
- In C, comparing a signed `int` with an `unsigned int` converts the signed one to unsigned. `if (len < sizeof(buf))` with a negative `len` becomes a huge unsigned value and the check passes the wrong way. In assembly you see `jb`/`jae` on a value that came from user input or a length field. This mismatch is a classic source of bugs analysts look for in parsers.
:::

## How it works: if, else and loops

:::beginner
- To skip the "then" part of an `if`, the compiler jumps over it when the condition is **false**.
- So `if (x >= 18)` becomes `cmp x, 18` and `jl` (jump if less) to skip.
- A loop is a jump **backwards** to an earlier address.
:::

:::intermediate
**if / else**

```c
if (age >= 18) group = 2;
else           group = 1;
```

```asm-run
; if/else: the jump uses the opposite condition
mov eax, 21          ; age
cmp eax, 18
jl  minor            ; C said >=, the jump says <
mov ebx, 2           ; then part
jmp done             ; skip the else part
minor:
mov ebx, 1           ; else part
done:
hlt                  ; EBX = 2
```

Change `21` to `16` and run again: EBX = 1.

**A counting loop**

```asm-run
; sum = 5 + 4 + 3 + 2 + 1 with a backward jump
xor eax, eax
mov ecx, 5
again:
add eax, ecx
dec ecx              ; sets ZF when ECX reaches 0
jnz again            ; backward jump = loop
hlt                  ; EAX = 15 = 0xF, ECX = 0
```

**A while loop with the test at the top** (string length):

```asm-run
; count characters until the terminating zero
lea esi, [text]
xor ecx, ecx
check:
cmp byte ptr [esi+ecx], 0
je finished          ; leave the loop on the zero byte
inc ecx
jmp check            ; back to the test
finished:
hlt                  ; ECX = 7

section .data
text db "MIH{ok}", 0
```
:::

:::advanced
- `&&` and `||` become chains of jumps (short-circuit evaluation). `if (a > 0 && b > 0)` is `cmp a, 0` / `jle else` / `cmp b, 0` / `jle else`. Two jumps to the same target means "and". For `||`, the first test jumps **into** the then part when true.
- A `for` loop compiled with optimisation is often turned upside down: one test before the loop, then the body, then the test again at the bottom with a backward jump. This saves one jump per iteration.
- `jecxz` before a `loop` body protects against ECX = 0, which would otherwise make `loop` run 2^32 times.
:::

::diagram[cfg-if]

::diagram[cfg-loop]

## In memory and in the CPU

:::beginner
- A taken jump changes EIP to the target address.
- A not-taken jump does nothing except move EIP to the next instruction.
- `jmp` always changes EIP.
:::

:::intermediate
- In a short jump the target is stored as a signed 1-byte offset from the next instruction (range -128 to +127). Near jumps use a 4-byte offset. The instruction encoding lesson shows how to compute and patch them.
- Disassemblers show the computed target address or a label like `loc_401035` or `short loc_401035`.
:::

:::advanced
- CPUs predict branches. A wrongly predicted branch costs about 15 to 20 cycles. This is why compilers prefer `cmov` and `setcc` in tight code, and why some timing-based anti-debug checks are noisy.
- A jump target in the middle of an instruction is legal for the CPU. Disassemblers that decode linearly will show garbage there. Recursive-descent disassemblers (IDA, Ghidra) follow the jump and may show two overlapping decodings.
:::

## In code and in assembly

:::beginner
A key check in a small program:

```c
if (strcmp(input, "orange") == 0)
    puts("MIH{fruit}");
```

```asm
push offset aOrange      ; "orange"
push eax                 ; input
call _strcmp
add  esp, 8
test eax, eax            ; strcmp returns 0 when equal
jnz  short wrong         ; not 0: different, skip the flag
push offset aMihFruit    ; "MIH{fruit}"
call _puts
add  esp, 4
wrong:
```
:::

:::intermediate
| C condition | Typical compare | Jump to skip the block |
|---|---|---|
| `if (x == 0)` | `test eax, eax` | `jnz` |
| `if (x != 7)` | `cmp eax, 7` | `jz` |
| `if (x < 10)` signed | `cmp eax, 10` | `jge` |
| `if (x <= 10)` unsigned | `cmp eax, 10` | `ja` |
| `if (p == NULL)` | `test eax, eax` | `jnz` |
| `if (c >= 'a')` | `cmp al, 61h` | `jl` or `jb` |
:::

:::advanced
- Compilers can also put the "then" block out of line and jump **to** it with the original condition, especially for error paths that are rarely taken. So always read the condition with the layout in mind: which block does the jump reach, and which block is the fall-through?
- `cmp eax, 5` / `ja default` / `jmp ds:jpt_401050[eax*4]` is a switch with a jump table. The unsigned `ja` filters both negative and too large values.
:::

## How to observe it

:::beginner
- In x32dbg, put the cursor on a conditional jump. Below the disassembly the info box says "jump is taken" or "jump is not taken".
- A red arrow in the left column shows where a taken jump goes.
:::

:::intermediate
- In x32dbg, double click ZF in the register pane to flip it. The jump decision changes. This tests the other path without patching the file.
- In IDA graph view: green arrow = condition true (jump taken), red arrow = condition false (fall through). Blue = unconditional.
- In Ghidra, the Listing shows a flow arrow in the left margin, and the Function Graph colours edges by kind.
:::

:::advanced
- Use a conditional breakpoint in x32dbg (for example break if `eax == 0x1337`) on the `cmp` to stop only when the interesting value arrives.
- When a check compares against a value computed at runtime, put a breakpoint on the `cmp` and read both operands. Static reading tells you **where**, the debugger tells you **what**.
:::

## Interpreting what you see

:::beginner
- Look at the two paths after a jump. Which one leads to a "success" string and which to "failure"? That tells you what the compare wants.
- A jump that goes up (to a lower address) is usually a loop.
:::

:::intermediate
Reading recipe for any compare and jump:

1. Write the compare as a question: `cmp eax, 0Ah` asks about EAX and 10.
2. Read the jump with that question: `jg` = "is EAX > 10, signed?".
3. Find what is at the target and what is at the fall-through.
4. Decide which path you want, then which value of EAX gives it.
:::

:::advanced
- Two compares against different constants, joined by jumps to the same "fail" block, mean a value must satisfy both. For example `cmp eax, 64h` / `jg fail` / `cmp eax, 32h` / `jl fail` accepts 50 to 100 inclusive.
- When the success block can be reached through several paths, list each path's conditions separately. There may be more than one valid input.
:::

## Common mistakes

:::mistake jg and ja are the same thing
They are not. `jg` is a signed compare, `ja` is unsigned. With `0xFFFFFFFF` and `1` they give opposite answers.
:::

- Reading the jump condition as the C condition. Compilers usually invert it.
- Forgetting that `cmp a, b` means `a - b`, so the order matters: `cmp eax, 5` / `jl` means "EAX < 5", not "5 < EAX".
- Assuming flags survive many instructions. Any later flag-setting instruction overwrites them.
- Thinking `test eax, eax` / `jz` jumps when EAX is non-zero. It jumps when EAX **is zero**.

## How it connects

- **Arithmetic and logic**: the flag rules for each instruction.
- **Control-flow graphs**: the same jumps drawn as boxes and arrows.
- **Instruction encoding**: the bytes `74` (jz) and `75` (jnz) and how to patch them.
- **Exceptions and patching**: forcing a branch in the debugger.
- **C to assembly patterns**: how each C statement shape looks.

## You should now be able to

- Give ZF, CF, SF and OF after `cmp` or `test` with known values.
- Decide whether any conditional jump in the table is taken from the flags.
- Explain why `jg` and `ja` can disagree, and choose the right one for a C type.
- Rebuild an `if`, `if/else`, `while` or counting loop from its compares and jumps.
- Find the input value that makes a compare and jump take the path you want.
