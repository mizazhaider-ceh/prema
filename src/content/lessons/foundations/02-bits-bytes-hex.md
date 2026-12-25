---
id: bits-bytes-hex
title: Bits, bytes and hexadecimal
track: foundations
order: 2
minutes: 35
summary: Convert between binary, decimal and hex, read signed and unsigned values of any size, and read a hex dump in HxD, xxd or od.
prereqs: how-computers-run-programs
concepts: bit, byte, nibble, hex, binary, twos-complement, magic-bytes
tools: hxd
labs: lab-hex-ascii
---

## In short

- A **bit** is 0 or 1. A **byte** is 8 bits. A **nibble** is 4 bits.
- One **hex digit** shows exactly one nibble. So one byte is always **two** hex digits.
- The same byte can mean a number, a letter or part of an instruction. Context decides.
- Signed numbers use **two's complement**: `0xFF` as a signed byte is -1.
- A hex editor shows the offset, the bytes in hex and the same bytes as text.

## What it is

:::beginner
A computer stores everything as switches that are off or on. We write off as 0 and on as 1. One switch is a **bit**.

One bit is too small to be useful. So we group bits:

- 4 bits make a **nibble**
- 8 bits make a **byte**

A byte can hold 256 different patterns, from `00000000` to `11111111`. That is enough for a small number (0 to 255) or one English letter.
:::

:::intermediate
Three ways to write the same value:

| Binary | Decimal | Hex |
|---|---|---|
| `0000 0000` | 0 | `0x00` |
| `0000 1010` | 10 | `0x0A` |
| `0000 1111` | 15 | `0x0F` |
| `0001 0000` | 16 | `0x10` |
| `0100 0001` | 65 | `0x41` |
| `1010 1000` | 168 | `0xA8` |
| `1111 1111` | 255 | `0xFF` |

Hex uses 16 symbols: `0 1 2 3 4 5 6 7 8 9 A B C D E F`. A is 10 and F is 15.

Ways to mark hex: `0x41`, `41h` (assembly) or `\x41` (inside strings). They all mean the same.
:::

:::advanced
Named sizes on Windows (you will see these in API docs, debuggers and IDA):

| Name | Bits | Bytes | Unsigned range | Signed range |
|---|---|---|---|---|
| BYTE | 8 | 1 | 0 to 255 | -128 to 127 |
| WORD | 16 | 2 | 0 to 65,535 | -32,768 to 32,767 |
| DWORD | 32 | 4 | 0 to 4,294,967,295 | -2,147,483,648 to 2,147,483,647 |
| QWORD | 64 | 8 | 0 to 2^64-1 | -2^63 to 2^63-1 |

The names come from the 16-bit era, when a "word" was 16 bits. On 32-bit x86 the natural size is still called a DWORD (double word). In assembly you see `byte ptr`, `word ptr` and `dword ptr`.
:::

::diagram[bits-bytes]

## Why it exists

:::beginner
Binary is how the machine works, but it is long and hard to read. `1010 1000 1011 0111` is easy to misread.

Hex is a short way to write binary. Every hex digit stands for exactly 4 bits. So `1010 1000 1011 0111` becomes `A8B7`. Same value, far easier to read.
:::

:::intermediate
Why hex and not decimal?

- Decimal does not line up with bits. 255 and 256 look unrelated, but in binary one is `1111 1111` and the other is `1 0000 0000`.
- Hex lines up perfectly. `0xFF` and `0x100` show the jump to a new byte at a glance.
- Addresses, opcodes, flags and colours are all bit patterns, so tools show them in hex.
:::

:::advanced
Hex also makes bit masks readable. A flags value of `0x2102` splits cleanly into nibbles:

```text
0x2102 = 0010 0001 0000 0010
nibbles:   2    1    0    2
set bits:  bit 13 (0x2000), bit 8 (0x0100), bit 1 (0x0002)
```

You can read which bits are set without a calculator. In the PE header this exact value means: executable image (`0x0002`), 32-bit machine (`0x0100`) and DLL (`0x2000`). You will use this skill in the bitwise lesson and in the static track.
:::

## How it works

### Counting bits and bytes in hex

:::beginner
Rules to remember:

- 1 hex digit = 4 bits (one nibble)
- 2 hex digits = 8 bits = 1 byte
- So count the hex digits and divide by 2

Example: `A8 B7 D3`

- 6 hex digits
- 6 / 2 = **3 bytes**
- 3 x 8 = **24 bits**
:::

:::intermediate
More examples:

| Hex string | Hex digits | Bytes | Bits |
|---|---|---|---|
| `4D 5A` | 4 | 2 | 16 |
| `DEADBEEF` | 8 | 4 | 32 |
| `89 50 4E 47 0D 0A 1A 0A` | 16 | 8 | 64 |
| `0x7` | 1 | half a byte | 4 (stored in a byte as `07`) |

When a value has an odd number of digits, add a leading zero: `0x7` is the byte `07`, `0x1F4` is the two bytes `01 F4`.
:::

:::advanced
Watch the difference between a **number** and a **byte string**.

- `0x1F4` as a number is 500. Stored in a WORD it takes 2 bytes.
- `"1F4"` as text is three ASCII characters: `31 46 34`.

Tools mix these freely. In x32dbg, typing `1F4` in the "Go to" box means the address `0x1F4`. In a strings search it means the text "1F4".
:::

### Converting between bases

:::beginner
**Hex to binary**: replace each hex digit with its 4 bits.

```text
0xA8  ->  A = 1010, 8 = 1000  ->  1010 1000
```

**Binary to hex**: split into groups of 4 from the right, then replace each group.

```text
1101 0011  ->  D, 3  ->  0xD3
```

Learn this small table and you never need a calculator for it:

| Hex | Bits | Hex | Bits |
|---|---|---|---|
| 0 | 0000 | 8 | 1000 |
| 1 | 0001 | 9 | 1001 |
| 2 | 0010 | A | 1010 |
| 3 | 0011 | B | 1011 |
| 4 | 0100 | C | 1100 |
| 5 | 0101 | D | 1101 |
| 6 | 0110 | E | 1110 |
| 7 | 0111 | F | 1111 |
:::

:::intermediate
**Hex to decimal**: multiply each digit by its place value (powers of 16).

```text
0xB7  = 11 x 16 + 7  = 176 + 7   = 183
0x1F4 = 1 x 256 + 15 x 16 + 4 = 256 + 240 + 4 = 500
```

**Decimal to hex**: divide by 16 and keep the remainders, read from the bottom up.

```text
200 / 16 = 12 rest 8   -> 8
 12 / 16 =  0 rest 12  -> C
200 = 0xC8
```

Useful anchors: `0x10` = 16, `0x100` = 256, `0x400` = 1024, `0x1000` = 4096 (one memory page), `0x10000` = 65,536.
:::

:::advanced
Fast mental tricks analysts use:

- `0x80` = 128 is the top bit of a byte. Any byte from `0x80` to `0xFF` has the top bit set.
- Multiply by 16 by adding a zero in hex: `0x2A` x 16 = `0x2A0`.
- `0x1000` steps are pages. Addresses like `0x00401000` start a page.
- `0x7FFFFFFF` is the largest positive signed DWORD. `0x80000000` is the smallest negative one.
:::

::widget[base-converter]

### Unsigned and signed: two's complement

:::beginner
Some numbers can be negative. The computer has no minus sign. So it uses a rule: in a signed number, the **top bit** tells you the sign.

- Top bit 0: zero or positive.
- Top bit 1: negative.

Think of a car's odometer rolling back from `0000` to `9999`. One step below 0 shows the biggest number. In a byte, one step below `0x00` is `0xFF`, and we read that as -1.
:::

:::intermediate
**Two's complement** rules for a byte:

| Byte | As unsigned | As signed |
|---|---|---|
| `0x00` | 0 | 0 |
| `0x7F` | 127 | 127 |
| `0x80` | 128 | -128 |
| `0xF6` | 246 | -10 |
| `0xFE` | 254 | -2 |
| `0xFF` | 255 | -1 |

To negate a number: **flip every bit, then add 1**.

```text
 10 = 0000 1010
flip = 1111 0101
 +1  = 1111 0110 = 0xF6  -> this is -10
```

To read a negative value: flip and add 1 again, then put a minus in front. `0xF6` flips to `0x09`, plus 1 is `0x0A` = 10, so the value is -10.
:::

:::advanced
The bytes are the same. Only the **interpretation** differs. The CPU does not know whether a value is signed. The instruction decides:

- `ja`, `jb` (above, below) treat values as unsigned.
- `jg`, `jl` (greater, less) treat values as signed.
- `movzx` fills the upper bits with zeros. `movsx` copies the sign bit.

For a DWORD, -10 is `0xFFFFFFF6`. For a WORD, -300 is `0xFED4`. Sign extension of the byte `0xF6` to 32 bits gives `0xFFFFFFF6`. Zero extension gives `0x000000F6`.

Step through this and compare `EAX` and `ECX` at the end:

```asm-run
; the same byte, two meanings
mov bl, 0xF6
movsx eax, bl     ; signed:   EAX = 0xFFFFFFF6 (-10)
movzx ecx, bl     ; unsigned: ECX = 0x000000F6 (246)
mov dl, 0xFF
add dl, 1         ; DL wraps to 0x00, CF = 1, ZF = 1
```
:::

## In memory and in the CPU

:::beginner
Memory is a very long row of bytes. Each byte has a number called its **address**. On 32-bit Windows, addresses are written as 8 hex digits, such as `0x00401000`.
:::

:::intermediate
Registers have fixed sizes:

| Register | Size | Parts |
|---|---|---|
| `EAX` | 32 bits | `AX` is the low 16 bits |
| `AX` | 16 bits | `AH` is the high byte, `AL` the low byte |

So if `EAX = 0x11223344`, then `AX = 0x3344`, `AH = 0x33` and `AL = 0x44`.

A 32-bit pointer is 4 bytes. That is why 32-bit addresses have 8 hex digits.
:::

::diagram[registers]

:::advanced
Overflow and carry are flag bits set by the CPU:

- **CF** (carry) is set when an **unsigned** result does not fit: `0xFF + 1` in a byte.
- **OF** (overflow) is set when a **signed** result does not fit: `0x7F + 1` in a byte gives `0x80`, which is -128, so OF = 1.

The CPU sets both after `add`. The next jump picks the one it cares about. This is how one `cmp` can feed either a signed or an unsigned comparison.
:::

## In code and in assembly

:::beginner
In C you can write numbers in decimal or hex. They are the same value.

```c
int a = 255;
int b = 0xFF;   /* a == b */
```
:::

:::intermediate
In a disassembly, constants are usually shown in hex:

```asm
mov eax, 0x1F4        ; 500
cmp ecx, 0xFFFFFFFF   ; compare with -1
and al, 0x0F          ; keep the low nibble
```

IDA writes hex with an `h` suffix (`1F4h`). Ghidra and x32dbg use `0x1F4`. A leading zero is added in IDA when a value starts with a letter: `0FFh`.
:::

:::advanced
Instruction bytes also contain immediate values. `mov eax, 0x1F4` encodes as:

```hex
B8 F4 01 00 00
```

`B8` is the opcode for `mov eax, imm32`. The next four bytes are the value 500, stored low byte first. That byte order is called little-endian, and it has its own lesson.
:::

## How to observe it: hex editors

:::beginner
A **hex editor** shows the raw bytes of a file. Every editor has three parts:

1. The **offset** on the left: how far from the start of the file.
2. The **bytes** in the middle, in hex, usually 16 per row.
3. The **text** on the right: each byte shown as a character, or a dot if it is not printable.

Good tools:

- **HxD** on Windows (free, fast, safe for big files).
- **xxd** and **od** on Linux.
- Many code editors have a hex view too.
:::

:::intermediate
The same small file shown three ways.

HxD (one row):

```hex
Offset(h) 00 01 02 03 04 05 06 07 08 09 0A 0B 0C 0D 0E 0F
00000000  4D 49 48 7B 68 65 78 7D 0A 54 72 69 61 6C 20 76  MIH{hex}.Trial v
```

`xxd` (bytes in pairs by default):

```text
00000000: 4d49 487b 6865 787d 0a54 7269 616c 2076  MIH{hex}.Trial v
```

`od -A x -t x1z`:

```text
000000 4d 49 48 7b 68 65 78 7d 0a 54 72 69 61 6c 20 76  >MIH{hex}.Trial v<
```

Read one row like this:

- Offset `0x00` holds `4D`, which is the letter `M`.
- Offset `0x08` holds `0A`, a new line. It shows as a dot.
- The next row starts at offset `0x10` (16), because each row has 16 bytes.
:::

:::advanced
To find the offset of a byte: row offset plus column. In the HxD row above, the `T` is at column `09`, so its offset is `0x00000009`.

A safe round trip on Linux, using a harmless test file you wrote yourself:

```text
xxd trainer01 > trainer01.hex       # bytes to editable text
(edit the hex of "Trial" to "Final" in a text editor)
xxd -r trainer01.hex > trainer01.patched
chmod +x trainer01.patched
```

Rules when you change bytes:

- Keep the **same length**. Changing one string to a longer one shifts every byte after it and breaks offsets.
- Change the hex column, not only the text column. `xxd -r` reads the hex.
- Hash the result. A changed byte gives a completely different hash.
:::

::widget[hex-viewer]

:::exam Read a dump fast
Practise these until they are instant: count bytes in a hex string, find the offset of a byte in a row, read `4D 5A` as "MZ", and tell a printable byte (`0x20` to `0x7E`) from a non-printable one.
:::

## Interpreting what you see

:::beginner
A hex editor shows bytes. It does not know what they mean. You decide:

- `41` could be the letter `A`, the number 65, or part of an instruction.
- Long runs of `00` are often padding.
- Readable text on the right side is often strings inside the program.
:::

:::intermediate
Patterns worth noticing in Windows executables:

| Pattern | Likely meaning |
|---|---|
| `4D 5A` at offset 0 | start of an EXE or DLL |
| text "This program cannot be run in DOS mode" | the DOS stub of a PE file |
| `50 45 00 00` ("PE..") | the PE signature |
| long runs of `00` | alignment padding between sections |
| `CC CC CC` | padding between functions (it is the `int3` opcode) |
| `90 90 90` | `nop` instructions, also used as padding |
:::

:::advanced
Context changes meaning. The four bytes `F6 FF FF FF` could be:

- the signed DWORD -10 (little-endian)
- the unsigned DWORD 4,294,967,286
- four separate bytes in a key or table
- part of an instruction stream

Disassemblers guess. A wrong guess (data shown as code) produces nonsense instructions. Strange, random-looking bytes with no text and no padding can mean compressed or encrypted data. That is measured with entropy in the static track.
:::

## Common mistakes

:::mistake One hex digit is one byte
One hex digit is 4 bits. A byte needs two digits. `A8 B7 D3` is 3 bytes, not 6.
:::

:::mistake The byte decides if it is signed
The byte is just bits. `0xFF` is 255 or -1 depending on the instruction or type that uses it.
:::

- Forgetting the leading zero: `0x7` is stored as `07`.
- Reading hex as decimal. `10` in a hex column is 16.
- Editing only the text column in a hex editor and wondering why `xxd -r` changed nothing.
- Making a patched string longer than the original.

## How it connects

- **Text encodings** explain how bytes like `41` become letters.
- **Endianness** explains why `0x1F4` is stored as `F4 01`.
- **Bitwise operations** build on nibbles and masks.
- The **assembly** track uses signed and unsigned jumps that depend on two's complement.
- The **static** track reads headers in hex editors and PE viewers.

## You should now be able to

- Say how many bits and bytes a hex string like `A8 B7 D3` holds.
- Convert any byte between binary, decimal and hex by hand.
- Read a byte as signed or unsigned and negate a value with two's complement.
- Name the sizes BYTE, WORD, DWORD and QWORD and their ranges.
- Explain the difference between `movsx` and `movzx`.
- Read a row of HxD, `xxd` or `od` output and find the offset of any byte.
- Patch a same-length string in a test file safely and check the new hash.
