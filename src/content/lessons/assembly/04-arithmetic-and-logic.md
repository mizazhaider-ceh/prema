---
id: arithmetic-and-logic
title: Arithmetic, logic, shifts and rotates
track: assembly
order: 4
minutes: 40
summary: Trace add, sub, mul, div, the logic operations and the shifts by hand, know which flags each one sets, and recognise the common idioms compilers and malware use.
prereqs: registers, operands-and-addressing, bitwise-ops
concepts: add, sub, xor, shl, shr, alu, twos-complement, mul, div, idiv, cdq, neg, rotate, xor-encoding, zf, cf, sf, of
tools: x32dbg, ida-free, ghidra
labs: lab-registers
---

## In short

- `add`, `sub`, `inc`, `dec`, `neg` do integer maths and set the flags from the result.
- `mul` and `div` use EAX and EDX implicitly: `mul` writes EDX:EAX, `div` divides EDX:EAX.
- `and`, `or`, `xor`, `not` work bit by bit. `xor eax, eax` sets EAX to 0.
- `shl`, `shr`, `sar` shift bits (fast multiply and divide by powers of 2). `rol`, `ror` rotate them.
- `test eax, eax` is the standard way to ask "is EAX zero?".

## What it is

:::beginner
- These are the instructions that calculate. The ALU runs them.
- The result always goes into the **first** operand. `add eax, ebx` means `eax = eax + ebx`.
- After each one, the flags (ZF, CF, SF, OF) tell you something about the result.
- Numbers wrap around. In 32 bits, `0xFFFFFFFF + 1 = 0`.

Picture a car odometer with 8 digits. At 99999999 one more kilometre shows 00000000. The carry flag is the little light that says "I just rolled over".
:::

:::intermediate
| Group | Instructions | Operation |
|---|---|---|
| Add and subtract | `add`, `sub`, `adc`, `sbb` | dst = dst + src, dst = dst - src (adc and sbb add CF too) |
| Step by one | `inc`, `dec` | dst = dst + 1, dst = dst - 1 |
| Negate | `neg` | dst = 0 - dst (two's complement) |
| Multiply | `mul`, `imul` | unsigned and signed |
| Divide | `div`, `idiv` | unsigned and signed |
| Sign extend | `cdq` | EDX = all copies of the sign bit of EAX |
| Logic | `and`, `or`, `xor`, `not` | bitwise |
| Shift | `shl`/`sal`, `shr`, `sar` | move bits left or right |
| Rotate | `rol`, `ror` | move bits around in a circle |
:::

:::advanced
- The CPU uses **two's complement**. Adding signed and unsigned numbers is the same operation. Only the flags you read afterwards differ: CF for unsigned, OF and SF for signed.
- `mul` and `div` are the exceptions: the signed and unsigned versions are different instructions (`imul`, `idiv`), because the upper half of a product and the result of a division do depend on signedness.
:::

## Why it exists

:::beginner
- Every C expression with `+ - * / % & | ^ ~ << >>` becomes these instructions.
- Loops count with `inc` and `dec`.
- Malware uses `xor` a lot to hide strings and data. Knowing `xor` well helps you decode it by reading.
:::

:::intermediate
| C | Typical assembly |
|---|---|
| `x = x + 5;` | `add eax, 5` |
| `i++;` | `inc ecx` or `add ecx, 1` |
| `x = -x;` | `neg eax` |
| `x = a * b;` | `imul eax, ecx` |
| `q = a / b; r = a % b;` (unsigned) | `xor edx, edx` / `div ecx` (EAX = q, EDX = r) |
| `x = x & 0xFF;` | `and eax, 0FFh` or `movzx eax, al` |
| `x = x << 4;` | `shl eax, 4` |
| `x = 0;` | `xor eax, eax` |
| `if (x == 0)` | `test eax, eax` / `jnz ...` |
:::

:::advanced
- Compilers avoid `div` when they can because it is slow (tens of cycles). Division by a constant becomes a multiply by a "magic" number and a shift. You will see this pattern in the C to assembly lesson.
- `xor` is its own inverse: `(x ^ k) ^ k = x`. This makes one routine both encoder and decoder. That is why it is the most common string obfuscation in malware.
:::

## How it works: add, sub, inc, dec, neg

:::beginner
- `add eax, 25` adds 25 to EAX.
- `sub eax, 130` takes 130 away from EAX.
- If the result goes below zero, the bits wrap: -5 is `0xFFFFFFFB` in 32 bits.
- `inc` adds 1, `dec` takes 1 away, `neg` flips the sign.
:::

:::intermediate
Trace it and watch CF:

```asm-run
; add, sub, inc, dec, neg and the carry flag
mov eax, 100
add eax, 25      ; EAX = 125 = 0x7D, CF=0
sub eax, 130     ; EAX = -5 = 0xFFFFFFFB, CF=1 (borrow), SF=1
inc eax          ; EAX = 0xFFFFFFFC, CF still 1 (inc keeps CF)
neg eax          ; EAX = 4, CF=1 (operand was not zero)
dec eax          ; EAX = 3, CF still 1
```

- `sub eax, 130` with EAX = 125: unsigned 125 < 130, so there is a borrow, CF = 1.
- `inc` and `dec` do not touch CF. CF stays 1 until the end.
- `neg` sets CF = 1 for any non-zero operand, CF = 0 only for 0.
:::

:::advanced
- `inc` and `dec` keep CF so that multi-word loops with `adc` can use them as counters. Some compilers avoid them for that reason (partial flag update) and use `add reg, 1`.
- `neg` of `0x80000000` gives `0x80000000` again and sets OF = 1. The most negative number has no positive partner.
- `sub eax, eax` also zeroes EAX, like `xor eax, eax`, but it is rarer. Both set ZF = 1.
:::

## How it works: multiply and divide

:::beginner
- `mul ecx` multiplies EAX by ECX. The answer can be big, so it uses two registers: EDX for the high part, EAX for the low part.
- `div ecx` divides the 64-bit number EDX:EAX by ECX. The answer goes in EAX, the remainder in EDX.
- Before `div`, code clears EDX with `xor edx, edx`. Otherwise old junk in EDX becomes part of the number.
:::

:::intermediate
| Instruction | Does | Result |
|---|---|---|
| `mul ecx` | EDX:EAX = EAX * ECX (unsigned) | CF = OF = 1 if EDX is not 0 |
| `imul ecx` | EDX:EAX = EAX * ECX (signed) | CF = OF = 1 if EDX is not just sign bits |
| `imul eax, ecx` | EAX = EAX * ECX (low 32 bits) | |
| `imul eax, ecx, 7` | EAX = ECX * 7 (low 32 bits) | |
| `div ecx` | EAX = EDX:EAX / ECX, EDX = remainder (unsigned) | all flags undefined |
| `idiv ecx` | same, signed. Quotient rounds toward 0 | all flags undefined |
| `cdq` | EDX = 0xFFFFFFFF if EAX < 0, else 0 | no flags |

```asm-run
; div and idiv: quotient in EAX, remainder in EDX
mov eax, 1234
mov ecx, 10
xor edx, edx          ; clear the high half first
div ecx               ; EAX = 123 = 0x7B, EDX = 4
mov ebx, edx          ; keep the remainder: EBX = 4
mov eax, 0xFFFFFFCE   ; -50
cdq                   ; EDX = 0xFFFFFFFF (sign of EAX)
mov ecx, 7
idiv ecx              ; -50 / 7: EAX = -7 = 0xFFFFFFF9, EDX = -1 = 0xFFFFFFFF
mov esi, 6
imul esi, esi, 7      ; ESI = 42 = 0x2A
```

- `1234 / 10 = 123` remainder `4`.
- `-50 / 7 = -7` remainder `-1`, because `-7 * 7 + (-1) = -50`. The remainder has the sign of the dividend.
- Unsigned division pairs with `xor edx, edx`. Signed division pairs with `cdq`.
:::

:::advanced
- `div` raises a divide error (`#DE`) if the divisor is 0 **or** if the quotient does not fit in EAX. Windows reports a zero divisor as `EXCEPTION_INT_DIVIDE_BY_ZERO` (`0xC0000094`). Some anti-debugging and anti-emulation code divides by zero on purpose and continues in its own exception handler.
- 8-bit and 16-bit forms exist: `div cl` divides AX by CL (AL = quotient, AH = remainder). `mul cl` sets AX = AL * CL.
- The 2 and 3 operand `imul` forms keep only the low 32 bits. Since the low half of a product is the same for signed and unsigned inputs, compilers use `imul` for unsigned C multiplications too.
:::

## How it works: and, or, xor, not

::diagram[bits-bytes]

:::beginner
Bit by bit, column by column:

| a | b | a AND b | a OR b | a XOR b |
|---|---|---|---|---|
| 0 | 0 | 0 | 0 | 0 |
| 0 | 1 | 0 | 1 | 1 |
| 1 | 0 | 0 | 1 | 1 |
| 1 | 1 | 1 | 1 | 0 |

- AND keeps a bit only if both are 1. Use it to **clear** bits (a mask).
- OR sets a bit if either is 1. Use it to **set** bits.
- XOR sets a bit if they differ. Use it to **flip** bits.
- NOT flips every bit.
:::

:::intermediate
```asm-run
; logic operations, one step at a time
mov eax, 0x0000A1B2
or  eax, 0x3030       ; EAX = 0x0000B1B2 (bits of 0x3030 switched on)
and eax, 0xFF         ; EAX = 0x000000B2 (keep only the low byte)
xor eax, 0x5A         ; EAX = 0x000000E8 (0xB2 ^ 0x5A)
not eax               ; EAX = 0xFFFFFF17 (every bit flipped)
xor ebx, ebx          ; EBX = 0, ZF=1, CF=0, OF=0
mov cl, 'a'           ; CL = 0x61
and cl, 0xDF          ; CL = 0x41 'A' (clear bit 5: upper case)
or  cl, 0x20          ; CL = 0x61 'a' (set bit 5: lower case)
```

- Work `0xB2 ^ 0x5A` in binary: `1011 0010` xor `0101 1010` = `1110 1000` = `0xE8`.
- ASCII letters differ only in bit 5 (`0x20`) between upper and lower case. Code that does `or al, 20h` before a compare is making the compare case insensitive.

Flags after logic instructions:

- `and`, `or`, `xor`, `test`: CF = 0, OF = 0. ZF, SF, PF set from the result. AF undefined.
- `not`: no flags change at all.
:::

:::advanced
- `xor eax, eax` is 2 bytes (`31 C0` or `33 C0`). `mov eax, 0` is 5 bytes (`B8 00 00 00 00`). The xor form also breaks dependencies on the old value, so modern CPUs recognise it as a zeroing idiom and do not even use an ALU for it.
- `and eax, 0` also zeroes EAX, and `or eax, 0FFFFFFFFh` sets it to -1 in 3 bytes (`83 C8 FF`). Compilers use `or eax, -1` to return -1.
- A single-byte XOR key leaks through runs of zeros: plaintext `00` bytes become the key itself. In a hex view, a block that repeats one byte value where you expect zeros is a strong hint of single-byte XOR.
:::

## How it works: shifts and rotates

:::beginner
- `shl eax, 1` moves every bit one place left. That doubles the number.
- `shl eax, 3` multiplies by 8 (2 x 2 x 2).
- `shr eax, 1` moves bits right. That halves an unsigned number.
- `sar` is the signed version of `shr`. It keeps the sign bit, so -128 / 16 stays negative.
- `rol` and `ror` rotate: the bit that falls off one end comes back in at the other end. Nothing is lost.
:::

:::intermediate
```asm-run
; shifts multiply and divide by powers of two, rotates keep every bit
mov eax, 19
shl eax, 3            ; EAX = 152 = 0x98  (19 * 8)
shr eax, 2            ; EAX = 38 = 0x26   (152 / 4)
mov ebx, 0xFFFFFF80   ; -128
sar ebx, 4            ; EBX = 0xFFFFFFF8  (-8, sign kept)
mov ecx, 0xFFFFFF80
shr ecx, 4            ; ECX = 0x0FFFFFF8  (zeros come in from the left)
mov edx, 0x12345678
rol edx, 8            ; EDX = 0x34567812
ror edx, 16           ; EDX = 0x78123456
```

| Instruction | Bits in | Bit out goes to | Typical use |
|---|---|---|---|
| `shl` / `sal` | 0 at the right | CF | x * 2^n |
| `shr` | 0 at the left | CF | unsigned x / 2^n |
| `sar` | copies of the sign bit at the left | CF | signed x / 2^n (rounds toward minus infinity) |
| `rol` | the bit from the left end | CF and the right end | hashing, encryption |
| `ror` | the bit from the right end | CF and the left end | hashing, encryption |

- After a shift, CF holds the last bit shifted out. OF is only defined when the count is 1.
- Rotates change only CF (and OF for count 1). ZF and SF stay as they were.
:::

:::advanced
- The shift count is masked to 5 bits in 32-bit mode (`count & 31`). `shl eax, 32` does nothing. A count of 0 changes no flags.
- `ror` and `rol` with constants like 13 are classic in **API hashing**: malware hashes each export name with a loop like `ror edx, 0Dh` / `add edx, eax` and compares against stored hashes to find functions without having their names in the file. If you see a rotate by 13 in a loop over a string, think "API name hash" and look for the constant it is compared with.
- `sar` rounds toward minus infinity, but C division rounds toward zero. For `x / 4` with signed `x`, compilers add a correction first: `cdq` / `and edx, 3` / `add eax, edx` / `sar eax, 2`.
:::

::widget[base-converter]

## In memory and in the CPU

::diagram[eflags]

:::beginner
- The flags are set after each calculation. The next instruction can read them.
- `test eax, eax` does an AND of EAX with itself, throws the result away, and only keeps the flags. If EAX is 0, ZF becomes 1.
:::

:::intermediate
Which flags each group sets:

| Instruction | CF | ZF, SF, PF | OF |
|---|---|---|---|
| `add`, `sub`, `cmp`, `neg` | set | set | set |
| `inc`, `dec` | unchanged | set | set |
| `and`, `or`, `xor`, `test` | 0 | set | 0 |
| `not` | unchanged | unchanged | unchanged |
| `shl`, `shr`, `sar` (count > 0) | last bit out | set | count 1 only |
| `rol`, `ror` | set | unchanged | count 1 only |
| `mul`, `imul` | upper half used? | undefined | same as CF |
| `div`, `idiv` | undefined | undefined | undefined |

```asm-run
; test is an AND that only sets flags
mov eax, 0
test eax, eax        ; ZF=1 (EAX is zero), SF=0
mov eax, 0x80000000
test eax, eax        ; ZF=0, SF=1 (top bit set: negative if signed)
mov ebx, 0x2C
test ebx, 4          ; 0x2C & 4 = 4: ZF=0 (bit 2 is set)
test ebx, 1          ; 0x2C & 1 = 0: ZF=1 (bit 0 is clear)
```

- `test reg, constant` checks single bits. `test eax, 1` asks "is EAX odd?".
:::

:::advanced
- Flag results that are "undefined" may differ between CPU models and emulators. Never base a conclusion on them. Emulator detection sometimes relies on exactly such differences.
- `adc` and `sbb` chain additions over multiple registers. `sbb eax, eax` after a `cmp` gives 0 or -1 depending on CF, a branch-free way to turn a comparison into a mask.
:::

## In code and in assembly

:::beginner
A typical decoding loop in a sample, written in C:

```c
for (int i = 0; i < 8; i++)
    buf[i] = buf[i] ^ 0x2A;
```
:::

:::intermediate
The same idea in assembly. Run it and look at the data view: the bytes turn into a readable flag.

```asm-run
; single-byte XOR decoding loop, decoded in place
lea esi, [enc]
mov ecx, 8
next:
xor byte ptr [esi], 0x2A
inc esi
dec ecx
jnz next
hlt

section .data
enc db 0x67, 0x63, 0x62, 0x51, 0x52, 0x1A, 0x58, 0x57, 0
```

- After the loop the data holds `4D 49 48 7B 78 30 72 7D` = `"MIH{x0r}"`.
- Static shortcut: you do not need to run it. Take the first encoded byte `0x67` and xor with the key: `0x67 ^ 0x2A = 0x4D = 'M'`.
:::

:::advanced
- Variants you will meet: the key changes per byte (`xor al, cl` with CL = index), a multi-byte key (`xor al, [key+edx]` with `edx = i % keylen`), or xor combined with `add`/`sub`/`rol`. Write the formula down, then apply it to the first 4 bytes by hand. If they become `MZ`, `http` or readable text, you have it.
- `xor` with the same register as both operands is never decoding. It is zeroing. Decoding has a memory or a different register operand.
:::

## How to observe it

:::beginner
- In x32dbg, step over a `div` and watch EAX and EDX both change.
- Step over a `xor eax, eax` and see ZF become 1.
:::

:::intermediate
- In IDA, put the cursor on an immediate and press H to switch between decimal and hex, R for characters, B for binary. This makes masks like `0DFh` easier to read.
- In Ghidra, right click the constant > Convert to choose the format.
- Use the base converter to check signed and unsigned meanings of a result like `0xFFFFFFF9`.
:::

:::advanced
- Set a hardware write breakpoint on an encoded buffer in x32dbg. The debugger stops right at the `xor` that decodes it, and EIP shows you the decoding routine.
- For long decoding loops, run to the instruction after the loop (F4, run to cursor) and look at the buffer in the dump.
:::

## Interpreting what you see

:::beginner
- `xor eax, eax`: "set EAX to 0". Nothing more.
- `test eax, eax` then `jz`: "if EAX is 0, jump".
- `shl` by a small number: multiply. `shr` or `sar`: divide.
:::

:::intermediate
| You see | Meaning |
|---|---|
| `xor edx, edx` / `div ecx` | unsigned `/` or `%`. Check which of EAX or EDX is used next |
| `cdq` / `idiv ecx` | signed `/` or `%` |
| `and eax, 1` then `jz` | "if even" |
| `and eax, 0FFFFFFF0h` | round down to a multiple of 16 (stack alignment) |
| `xor [mem], reg` in a loop | decoding or encoding a buffer |
| `rol`/`ror` by 13 in a string loop | probably an API name hash |
:::

:::advanced
- After a `div`, if the code uses EDX it is `%` (modulo). `x % 26` and `+ 'a'` together suggest a Caesar-style letter shift.
- `imul eax, eax, 1000h` or `shl eax, 0Ch` multiply by 4096, the page size. Address arithmetic with pages is common in code that allocates or protects memory.
:::

## Common mistakes

:::mistake div only uses the register you name as the divisor
`div ecx` divides **EDX:EAX** by ECX. If EDX is not cleared or sign-extended first, the dividend is wrong, and if the quotient does not fit, the program crashes.
:::

- Forgetting that `inc` and `dec` keep CF.
- Reading `sar` and `shr` as the same. They differ for negative numbers.
- Taking flag values after `mul` (other than CF and OF) or after `div` as meaningful.
- Thinking `xor eax, eax` compares something. It just zeroes.
- Missing that `imul eax, ecx` drops the high half. Big products silently wrap.

## How it connects

- **Bitwise operations**: the same logic in C.
- **Flags and branches**: how jumps use the flags these instructions set.
- **C to assembly patterns**: magic constant division and other compiler tricks.
- **Obfuscation indicators**: XOR loops, API hashing.
- **Data-flow reasoning**: computing a hidden value by hand.

## You should now be able to

- Trace `add`, `sub`, `inc`, `dec` and `neg` and give CF, ZF, SF and OF.
- Explain what `mul` and `div` read and write, and why `xor edx, edx` or `cdq` comes first.
- Compute the result of `and`, `or`, `xor`, `not` on hex values.
- Use shifts to multiply and divide by powers of two, and tell `shr` from `sar`.
- Recognise `xor eax, eax` and `test eax, eax` idioms instantly.
- Decode a single-byte XOR buffer by hand.
