---
id: endianness
title: Endianness, byte order in memory
track: foundations
order: 4
minutes: 25
summary: Read multi-byte numbers and pointers correctly in hex dumps, stack views and instruction bytes on little-endian x86.
prereqs: bits-bytes-hex, text-encodings
concepts: endianness, byte, hex, utf-16le, pointer, magic-bytes
tools: hxd, x32dbg
labs: lab-hex-ascii
---

## In short

- A number bigger than one byte must be split into bytes. **Endianness** is the order of those bytes in memory.
- **Little-endian** puts the lowest byte first. x86 and x64 are little-endian.
- **Big-endian** puts the highest byte first. Network protocols use it ("network byte order").
- `0x12345678` in x86 memory is the bytes `78 56 34 12`.
- Strings are rows of single bytes, so they are **not** reversed.

## What it is

:::beginner
Imagine writing the number 1,234 on four cards, one digit per card, and laying them on a table.

- You could lay them as `1 2 3 4`, biggest part first.
- Or as `4 3 2 1`, smallest part first.

Both work, as long as the reader knows the rule. Computers face the same choice for the bytes of a number. That choice is called **endianness**.
:::

:::intermediate
Take the DWORD `0x12345678` stored at address `0x0019FF00`:

| Address | Little-endian (x86) | Big-endian |
|---|---|---|
| `0x0019FF00` | `78` | `12` |
| `0x0019FF01` | `56` | `34` |
| `0x0019FF02` | `34` | `56` |
| `0x0019FF03` | `12` | `78` |

- `0x78` is the **least significant byte** (the "little end").
- `0x12` is the **most significant byte** (the "big end").
- Little-endian stores the little end at the lowest address.
:::

:::advanced
Endianness is about the order of **bytes**, never bits inside a byte. The byte `0x78` is `0111 1000` on every machine.

Where you meet each order:

| Little-endian | Big-endian |
|---|---|
| x86 and x64 CPUs | network headers (TCP/IP ports and addresses) |
| PE file fields | Java class files (magic `CA FE BA BE`) |
| UTF-16LE text | PNG chunk lengths |
| most ARM systems today (ARM can do both) | older PowerPC and SPARC systems |
:::

::diagram[endianness]

## Why it exists

:::beginner
Early computer makers chose differently, and both choices stuck. Neither is "right". They are just two rules.
:::

:::intermediate
Little-endian has a practical benefit on x86. The low byte is always at the same address, whatever the size:

- At `0x0019FF00`, the BYTE, WORD and DWORD of `0x12345678` all start with `78`.
- So reading `byte ptr [x]` gives the low byte `0x78`, and `word ptr [x]` gives `0x5678`.

Big-endian has a human benefit: a hex dump reads in the same order you write the number.
:::

:::advanced
The network chose big-endian long ago. So programs on x86 must swap bytes before sending numbers. In C this is done with `htons` (host to network short) and `htonl` (host to network long), and back with `ntohs` and `ntohl`. In assembly you may see `bswap eax` or `xchg ah, al` doing the same swap. These calls next to `connect` or `sendto` tell you a port or address is being prepared.
:::

## How it works

### Numbers in memory

:::beginner
The simple rule for x86: **read the bytes backwards** to get the number.

The bytes `78 56 34 12` in a dump mean the number `0x12345678`.

Only reverse the bytes **inside one value**. A WORD is 2 bytes, a DWORD 4, a QWORD 8.
:::

:::intermediate
Examples:

| Value | Size | Bytes in memory (x86) |
|---|---|---|
| `0x1F4` (500) | WORD | `F4 01` |
| `0x00403000` | DWORD | `00 30 40 00` |
| `0xFFFFFFF6` (-10) | DWORD | `F6 FF FF FF` |
| `0x5A4D` | WORD | `4D 5A` |

Look at the last row. The file starts with the bytes `4D 5A` ("MZ"). If you read the first WORD as a number, you get `0x5A4D`. That is why Windows headers define the DOS signature as `0x5A4D`, not `0x4D5A`.
:::

:::advanced
Similar header values:

- The PE signature bytes `50 45 00 00` ("PE\0\0") read as a DWORD are `0x00004550`.
- At file offset `0x3C`, the DOS header holds `e_lfanew`, a DWORD offset to the PE signature. Bytes `E8 00 00 00` mean the PE header is at offset `0xE8`.

In a 64-bit file, pointers and some fields are 8 bytes, so you reverse 8 bytes: `00 00 00 40 01 00 00 00` is `0x0000000140000000`, the usual default image base of a 64-bit EXE.
:::

### Strings are not reversed

:::beginner
A string is a row of single characters. Each character is one byte (ASCII) or a group of two (UTF-16LE). So the order of the letters is the reading order.

`"ABCD"` is stored `41 42 43 44`. Not `44 43 42 41`.
:::

:::intermediate
Problems start when a tool shows a string as numbers. If you view `41 42 43 44` as a DWORD, the tool prints `0x44434241`. That is the same bytes, read backwards.

In disassembly you may see:

```asm
mov dword ptr [ebp-8], 0x6C6C6568   ; "hell" written as a number
```

The bytes stored are `68 65 6C 6C`, which spell `hell`. The compiler wrote the string 4 bytes at a time, and the disassembler shows it as a reversed-looking number.
:::

:::advanced
UTF-16LE is little-endian **per character**. `A` is the 16-bit value `0x0041`, stored `41 00`. A string is still stored first character first. So `"AB"` is `41 00 42 00`.

Malware that builds strings on the stack with DWORD moves is a common trap. Always rebuild the bytes in memory order before reading them. Ghidra and IDA can often show such constants as characters (right-click, show as char) so you can read them directly.
:::

::widget[endianness-lab]

## In memory and in the CPU

:::beginner
The CPU knows the rule and applies it every time. When it reads 4 bytes into `EAX`, it puts them together the right way. You only need to reverse bytes when **you** read raw memory.
:::

:::intermediate
Step through this. One DWORD is written, then read back in three sizes:

```asm-run
; store a DWORD, read parts of it
mov dword ptr [buf], 0x12345678
mov al, byte ptr [buf]       ; AL = 0x78, the lowest byte
mov bx, word ptr [buf]       ; BX = 0x5678
lea esi, [buf]               ; ESI = address of buf
mov cl, byte ptr [esi+3]     ; CL = 0x12, the highest byte
mov edx, dword ptr [buf]     ; EDX = 0x12345678 again
section .data
buf dd 0
```

The memory view of `buf` will show `78 56 34 12`.
:::

:::advanced
Instruction bytes contain little-endian values too:

```hex
B8 78 56 34 12      mov eax, 0x12345678
68 00 30 40 00      push 0x00403000
E8 1B 00 00 00      call +0x1B (relative to the next instruction)
```

The `call` holds a signed 32-bit offset from the address after the instruction. `1B 00 00 00` is `+0x1B`. A backward call such as `E8 F6 FF FF FF` is `-10`. To find the target: address of the next instruction plus the offset.
:::

## In code and in assembly

:::beginner
In C you can look at the bytes of a number by pointing a `char` pointer at it. Run this and look at the printed bytes:
:::

```c-run
#include <stdio.h>

int main(void) {
    unsigned int value = 0x12345678;
    unsigned char *p = (unsigned char *)&value;
    int i;

    printf("value = 0x%08X\n", value);
    for (i = 0; i < 4; i++) {
        printf("byte %d = %02X\n", i, p[i]);
    }
    return 0;
}
```

:::intermediate
On x86 the output is:

```text
value = 0x12345678
byte 0 = 78
byte 1 = 56
byte 2 = 34
byte 3 = 12
```

`p[0]` is the byte at the lowest address. It is the low byte `0x78`, which proves the machine is little-endian.
:::

:::advanced
Network code in C, shown only for reading:

```c
struct sockaddr_in a;
a.sin_port = htons(443);   /* 0x01BB, stored as bytes 01 BB */
```

On x86, the host value `443` is stored `BB 01`. After `htons` it is stored `01 BB`, which is what goes on the wire. An IPv4 address `192.0.2.10` in network order is the bytes `C0 00 02 0A`. Read as a little-endian DWORD in a debugger, it shows as `0x0A0200C0`. If you see a DWORD like that in a config block, reverse the bytes and read each byte as a decimal octet.
:::

## How to observe it

:::beginner
- In HxD, click a byte. The **Data inspector** panel shows the value of the bytes from there as Int8, Int16, Int32 and more. It lets you choose little-endian or big-endian.
- Try it on the bytes `78 56 34 12` and switch the byte order.
:::

:::intermediate
In x32dbg:

| Pane | What it shows |
|---|---|
| Dump | raw bytes in memory order, hex and text |
| Dump, right-click, Integer or Address view | the same bytes as DWORDs, already reversed |
| Stack | one DWORD per line: the address on the left, the value on the right, already reversed |
| Registers | values already put together |

So the stack line `0019FF74  00403000` means the 4 bytes at `0x0019FF74` are `00 30 40 00`. The debugger did the reversal for you. Where it can, it adds a comment such as the string at that address.
:::

:::advanced
Reading a pointer in a raw byte dump by hand:

```hex
0019FF70  10 FF 19 00 00 30 40 00 05 00 00 00 41 42 43 44
```

- `10 FF 19 00` is `0x0019FF10`: probably a stack address (it is near the current stack).
- `00 30 40 00` is `0x00403000`: an address in the image, likely `.data`.
- `05 00 00 00` is the number 5.
- `41 42 43 44` is either the text `ABCD` or the DWORD `0x44434241`. Context decides.

Values that start with `0x0040` or `0x0019` in a 32-bit process are typical image and stack addresses. Values that look like `0x7xxxxxxx` often point into system DLLs.
:::

::diagram[stack-frame]

## Interpreting what you see

:::beginner
When you see 4 bytes in a dump and want the number, reverse them. When you see text, read it straight.
:::

:::intermediate
Patching rule for hex editors: to write the value `0x00401234` into a file, type the bytes `34 12 40 00`. Typing `00 40 12 34` writes the number `0x34124000`, which is wrong.
:::

:::advanced
Check your reading with a sanity test:

- A pointer in a 32-bit process should point to mapped memory. If your reversed value looks like `0x78563412`, you probably read the wrong way.
- A length or count should be small. `0x00000200` is likely; `0x00020000` from the same bytes read the wrong way may still be plausible, so check what uses it.
- Ports are 16 bits in network order. `00 50` on the wire is port 80, `01 BB` is 443.
:::

:::exam Fast checks
Be ready to: write any DWORD as x86 memory bytes, read a pointer from a dump, explain why "MZ" is `0x5A4D` as a WORD, and read a stack line in x32dbg without reversing it twice.
:::

## Common mistakes

:::mistake Reversing strings
Strings are stored in reading order. Only multi-byte numbers are reversed.
:::

:::mistake Reversing twice
The x32dbg stack and register panes already show assembled values. Do not reverse them again.
:::

- Reversing nibbles instead of bytes: `0x1234` is `34 12`, not `43 21`.
- Reversing a whole row of a dump instead of each value on its own.
- Forgetting that network data is big-endian while the x86 host is little-endian.

## How it connects

- **Pointers** in the memory track are stored as little-endian addresses.
- **Stack frames** hold return addresses you will read in the stack pane.
- **Instruction encoding** in the assembly track uses little-endian immediates and offsets.
- **PE headers** in the static track are full of little-endian fields.
- **Network analysis** reads big-endian ports and addresses.

## You should now be able to

- Write a WORD, DWORD or QWORD as little-endian and big-endian bytes.
- Read a 32-bit pointer from a raw hex dump.
- Explain why strings are not reversed but numbers are.
- Explain why the first WORD of an EXE reads as `0x5A4D`.
- Read the x32dbg stack and dump panes without mistakes.
- Patch a DWORD into a file in the right byte order.
- Convert a port or IPv4 address between network order and x86 memory.
