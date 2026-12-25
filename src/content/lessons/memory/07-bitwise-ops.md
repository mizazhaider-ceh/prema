---
id: bitwise-ops
title: Bitwise operations, masks, flags and XOR encoding
track: memory
order: 7
minutes: 40
summary: Compute AND, OR, XOR, NOT, shifts and rotates by hand, test and set flag bits with masks, and recognise and decode simple XOR encoding in a sample.
prereqs: bits-bytes-hex, c-for-analysts
concepts: binary, hex, xor, shl, shr, test, obfuscation, pe-format
tools: ghidra, x32dbg, hxd
labs: lab-strings
---

## In short

- Bitwise operations work on each bit on its own. `AND` keeps bits, `OR` sets bits, `XOR` flips bits, `NOT` flips all bits.
- **Shifts** move bits left or right (fast multiply and divide by 2). **Rotates** move bits around in a circle.
- A **mask** picks out bits. `x & 0x2000` tests one flag. `x | 0x2000` sets it. `x & ~0x2000` clears it.
- XOR with the same key twice gives back the original. That makes XOR the most common simple **encoder** in malware.
- A loop that XORs every byte of a buffer with a constant is a strong sign of encoded data.

## What it is

:::beginner
Think of a row of 8 light switches: one byte. Bitwise operations are rules for changing switches.

- **AND**: a light stays on only if it is on in **both** rows.
- **OR**: a light is on if it is on in **either** row.
- **XOR**: a light is on if it is on in **exactly one** row. It is a "flip" rule.
- **NOT**: every switch flips.
:::

:::intermediate
Truth table for one bit:

| a | b | a AND b | a OR b | a XOR b |
|---|---|---|---|---|
| 0 | 0 | 0 | 0 | 0 |
| 0 | 1 | 0 | 1 | 1 |
| 1 | 0 | 0 | 1 | 1 |
| 1 | 1 | 1 | 1 | 0 |

`NOT 0` is 1 and `NOT 1` is 0.

In C and in x86:

| Operation | C | x86 |
|---|---|---|
| AND | `a & b` | `and` |
| OR | `a \| b` | `or` |
| XOR | `a ^ b` | `xor` |
| NOT | `~a` | `not` |
| shift left | `a << n` | `shl` (also `sal`) |
| shift right | `a >> n` | `shr` (unsigned), `sar` (signed) |
| rotate | no operator, written with shifts | `rol`, `ror` |

Do not confuse `&` with `&&` (logical and) or `|` with `||`. The doubled forms work on whole true or false values.
:::

:::advanced
`test a, b` computes `a AND b` but only sets flags (ZF, SF, PF, and clears CF and OF). It throws the result away. `cmp a, b` is the same idea for subtraction. So `test eax, eax` asks "is EAX zero?" and `test al, 4` asks "is bit 2 set?" without changing anything.
:::

## Why it exists

:::beginner
Computers store many yes-or-no settings packed into one number. One bit per setting saves space. Bitwise operations are how you read and change one setting without touching the others.
:::

:::intermediate
Where you meet them:

- **Flags** in file headers and API arguments (PE characteristics, file attributes, memory protections).
- **Fast maths**: `x << 3` is `x * 8`, `x >> 1` is `x / 2` for unsigned values, `x & 7` is `x % 8`.
- **Hashing and checksums**: rotates and XORs mix bits.
- **Encoding and encryption**: XOR is a building block of almost every cipher.
:::

:::advanced
XOR is popular in malware for three reasons. It is **reversible** (applying the same key twice restores the data). It is **tiny** (one instruction in a loop). And it **hides strings** from a plain strings scan. It is not strong protection: a single-byte or short repeating key is easy to recover, as you will see.
:::

## How it works: the operations

:::beginner
Work through one example byte by byte:

```text
  1100 1010   (0xCA)
& 1111 0000   (0xF0)
= 1100 0000   (0xC0)   AND keeps the top nibble

  1100 1010   (0xCA)
| 0000 0101   (0x05)
= 1100 1111   (0xCF)   OR sets bits 0 and 2

  1100 1010   (0xCA)
^ 1111 1111   (0xFF)
= 0011 0101   (0x35)   XOR with all ones flips every bit
```
:::

:::intermediate
Handy facts:

- `x AND 0` is 0. `x AND 0xFF` keeps the low byte.
- `x OR 0` is `x`.
- `x XOR 0` is `x`. `x XOR x` is 0.
- `(x XOR k) XOR k` is `x`. This is why XOR encoding is reversible.
- `NOT x` equals `x XOR 0xFFFFFFFF` (for 32 bits).
- `NOT 0x0F` in a byte is `0xF0`.

Extract a nibble: the high nibble of `0xA8` is `(0xA8 >> 4) & 0xF` = `0xA`. The low nibble is `0xA8 & 0xF` = `0x8`.
:::

:::advanced
x86 compilers use bitwise instructions for things that are not obviously bitwise:

| Assembly | Meaning |
|---|---|
| `xor eax, eax` | `EAX = 0` (shorter than `mov eax, 0`) |
| `or eax, 0FFFFFFFFh` | `EAX = -1` |
| `and esp, 0FFFFFFF0h` | align the stack down to 16 bytes |
| `test eax, eax` / `jz` | `if (x == 0)` |
| `neg eax` / `sbb eax, eax` | turn a value into 0 or -1 (branch-free `x != 0`) |

So `xor reg, reg` with the **same** register is not encoding. It is just zeroing. Encoding uses a key that is not the same as the data.
:::

### Shifts and rotates

:::beginner
A **shift left** moves every bit one place left and puts a 0 on the right. That doubles the number. A **shift right** halves it.

```text
0000 0101 (5)  << 1  =  0000 1010 (10)
0000 0101 (5)  << 3  =  0010 1000 (40)
0010 1000 (40) >> 2  =  0000 1010 (10)
```
:::

:::intermediate
- `shl eax, n` multiplies by 2 to the power `n`. Bits pushed out on the left are lost (the last one goes to CF).
- `shr eax, n` divides an **unsigned** value, filling with 0 on the left.
- `sar eax, n` divides a **signed** value, copying the sign bit on the left.

`0x80000001 shr 1` is `0x40000000`. `0x80000001 sar 1` is `0xC0000000`.

- `rol` and `ror` rotate: bits pushed out on one side come back on the other. Nothing is lost.
- `0x80000001 rol 1` is `0x00000003`. `0x12345678 rol 8` is `0x34567812`.
:::

:::advanced
Rotates have no C operator, so source code writes them as `(x << n) | (x >> (32 - n))` on an unsigned value, and compilers turn that back into a single `rol`. Rotates with odd constants such as 13 are typical of simple **string hashes** that malware uses to find APIs by a hash instead of a name. Recognising a loop of `ror edx, 0Dh` plus `add edx, eax` over the bytes of a name tells you "this is an API name hash", even before you know which API.
:::

Step through the operations and watch the flags as well as the registers:

```asm-run
; bitwise basics
mov eax, 0xCA
and eax, 0xF0        ; EAX = 0xC0
mov ebx, 0xCA
or ebx, 0x05         ; EBX = 0xCF
mov ecx, 0xCA
xor ecx, 0xFF        ; ECX = 0x35
mov edx, 5
shl edx, 3           ; EDX = 40 (0x28)
mov esi, 0x80000001
sar esi, 1           ; ESI = 0xC0000000
mov edi, 0x80000001
rol edi, 1           ; EDI = 0x00000003
xor eax, eax         ; zeroing idiom, ZF = 1
```

::widget[base-converter]

## How it works: masks and flags

:::beginner
A **mask** is a number with 1 bits only where you care. Use it with AND to look at those bits, with OR to switch them on, and with AND NOT to switch them off.
:::

:::intermediate
The four mask operations:

| Goal | C | Example with mask `0x2000` |
|---|---|---|
| test a bit | `if (x & mask)` | is bit 13 set? |
| set a bit | `x = x \| mask` | turn bit 13 on |
| clear a bit | `x = x & ~mask` | turn bit 13 off |
| toggle a bit | `x = x ^ mask` | flip bit 13 |

Worked example with the PE file header `Characteristics` value `0x2102`:

```text
0x2102 & 0x2000 = 0x2000   -> not zero: the DLL flag is set
0x2102 & 0x0002 = 0x0002   -> executable image flag is set
0x2102 & 0x0100 = 0x0100   -> 32-bit machine flag is set
0x2102 & 0x0020 = 0x0000   -> large address aware flag is NOT set
```

So this file is a 32-bit DLL. `0x2000` is `IMAGE_FILE_DLL`.
:::

:::advanced
Other real flag sets you will read:

| Field | Bits | Meaning |
|---|---|---|
| section `Characteristics` | `0x20000000`, `0x40000000`, `0x80000000` | execute, read, write |
| section `Characteristics` | `0x00000020`, `0x00000040` | contains code, contains initialised data |
| memory protection | `0x02`, `0x04`, `0x20`, `0x40` | read-only, read-write, execute-read, execute-read-write |
| file attributes | `0x01`, `0x02`, `0x04` | read-only, hidden, system |
| `DllCharacteristics` | `0x0040`, `0x0100` | ASLR (dynamic base), DEP (NX compatible) |

A section with `0xE0000020` is code that is readable, writable **and** executable (`0x20000000 | 0x40000000 | 0x80000000 | 0x20`). Write plus execute in one section is unusual for normal compilers and common in packed files.

Note that memory protection values are not single-bit flags in the same way: `PAGE_EXECUTE_READWRITE` is the value `0x40`, not `0x20 | 0x04`. Compare these with `==`, not with masks.
:::

```c-run
#include <stdio.h>

#define FLAG_EXEC_IMAGE 0x0002
#define FLAG_32BIT      0x0100
#define FLAG_DLL        0x2000

int main(void) {
    unsigned int ch = 0x2102;

    printf("DLL?        %s\n", (ch & FLAG_DLL) ? "yes" : "no");
    printf("32-bit?     %s\n", (ch & FLAG_32BIT) ? "yes" : "no");

    ch = ch & ~FLAG_DLL;          /* clear the DLL bit */
    printf("after clear: 0x%04X\n", ch);

    ch = ch | FLAG_DLL;           /* set it again */
    printf("after set:   0x%04X\n", ch);

    printf("high nibble of 0xA8 = 0x%X\n", (0xA8 >> 4) & 0xF);
    return 0;
}
```

:::intermediate
Output:

```text
DLL?        yes
32-bit?     yes
after clear: 0x0102
after set:   0x2102
high nibble of 0xA8 = 0xA
```
:::

::diagram[section-permissions]

## How it works: XOR encoding

:::beginner
XOR has a magic trick: do it twice with the same key and you are back where you started.

```text
'M' = 0x4D
0x4D XOR 0x5A = 0x17   (encoded)
0x17 XOR 0x5A = 0x4D   (decoded, 'M' again)
```

So one small loop can both hide and reveal a string. The key is the only secret.
:::

:::intermediate
The string `MIH{xor}` encoded with the single-byte key `0x5A`:

| Plain | `M` | `I` | `H` | `{` | `x` | `o` | `r` | `}` |
|---|---|---|---|---|---|---|---|---|
| Hex | `4D` | `49` | `48` | `7B` | `78` | `6F` | `72` | `7D` |
| XOR `5A` | `17` | `13` | `12` | `21` | `22` | `35` | `28` | `27` |

The encoded bytes `17 13 12 21 22 35 28 27` look like nothing in a strings scan. Decode them back in C:
:::

```c-run
#include <stdio.h>

int main(void) {
    unsigned char data[] = {0x17, 0x13, 0x12, 0x21, 0x22, 0x35, 0x28, 0x27};
    unsigned char key = 0x5A;
    char text[9];
    int n = (int)sizeof(data);
    int i;

    for (i = 0; i < n; i++) {
        text[i] = (char)(data[i] ^ key);
    }
    text[n] = '\0';            /* add the terminator ourselves */
    printf("decoded: %s\n", text);
    return 0;
}
```

:::intermediate
It prints `decoded: MIH{xor}`. The same loop in assembly. Step through it and watch the bytes of `data` change in the memory view:

```asm-run
; decode 8 bytes in place with key 0x5A
lea esi, [data]
xor ecx, ecx
next:
cmp ecx, 8
jge done
xor byte ptr [esi+ecx], 0x5A
inc ecx
jmp next
done:
hlt
section .data
data db 0x17, 0x13, 0x12, 0x21, 0x22, 0x35, 0x28, 0x27
```
:::

:::advanced
Variants you will meet:

- **Multi-byte key**: `data[i] ^= key[i % keylen]`. In assembly, look for a second index that wraps (a `div` or an `and` with `keylen - 1`).
- **Rolling key**: the key changes each byte, for example `key = key + 1` or `key = data[i-1]`.
- **XOR plus something**: `add`, `sub`, `rol` mixed in. Reverse the steps in the opposite order to decode.
- **Skip zero**: some encoders do not XOR bytes that are `00` or equal to the key, so that zero runs do not reveal the key.

These are still weak. They are about hiding, not real encryption. Real ciphers (RC4, AES) also use XOR inside, but with a key stream that is not short and repeating. RC4 has its own sign: a 256-byte array initialised with 0 to 255, then swapped.
:::

## In memory and in the CPU

:::beginner
The CPU does bitwise work in one fast step per value. A whole 32-bit register can be ANDed or XORed at once, so 32 switches change together.
:::

:::intermediate
Flags after bitwise instructions:

- `and`, `or`, `xor`, `test` always clear CF and OF, and set ZF and SF from the result.
- `shl` and `shr` put the last bit shifted out into CF.
- `not` changes no flags at all.

So after `xor eax, eax`, ZF is 1. After `test al, 1`, ZF is 0 if the lowest bit is set.
:::

:::advanced
The XOR loop in a sample usually has three telltale parts: a **pointer** to the buffer (`ESI`, `EDI` or a local), a **counter** compared with a length, and a `xor byte ptr [reg+reg], imm8` (or with a key register). The immediate value or the key register is the key. If the length is a constant, it matches the size of the encoded blob in `.data` or `.rdata`. That gives you the start, length and key without running anything.
:::

::diagram[eflags]

## In code and in assembly

:::intermediate
How flag tests compile:

```asm
mov     eax, [ebp-4]        ; characteristics
test    eax, 2000h          ; & IMAGE_FILE_DLL
jz      short not_a_dll
```

```asm
mov     eax, [ecx+24h]      ; section characteristics
and     eax, 0E0000000h     ; keep the permission bits
cmp     eax, 0E0000000h     ; read, write and execute all set?
je      short rwx_section
```

The value `0x24` is the offset of `Characteristics` inside a 40-byte section header. Code that reads it is code that parses PE files: a loader, a packer stub, or a tool.
:::

:::advanced
Ghidra shows the decoder from above as:

```c
for (i = 0; i < 8; i = i + 1) {
  (&DAT_00403000)[i] = (&DAT_00403000)[i] ^ 0x5a;
}
```

Use the decompiler output to read start, length and key. Then decode statically: in Ghidra with a short script, in a hex editor with its XOR operation over a selection (HxD can do this), or with a tool like CyberChef. Or run to the end of the loop in x32dbg and read the decoded buffer from the dump.
:::

## How to observe it

:::beginner
- In HxD, select some bytes and use the bitwise operations tool to XOR them with a key. Watch hidden text appear.
- In x32dbg, put a breakpoint right after a decoding loop and look at the buffer in the dump.
:::

:::intermediate
Finding the key without the code:

- **Zero bytes leak the key**. `0x00 XOR k` is `k`. Encoded data that had runs of `00` (padding, PE headers, UTF-16 text) shows long runs of the **key** byte. A blob full of one repeating byte is a strong hint.
- **Known plaintext**. If you expect the data to start with `MZ` (`4D 5A`) and the encoded blob starts with `1D 0A`, the key is `0x4D XOR 0x1D` = `0x50`. Check: `0x5A XOR 0x50` = `0x0A`. Matches.
- **Brute force**. There are only 256 single-byte keys. Tools such as XORSearch try them all and look for strings like `This program` or `http`.
:::

:::advanced
For a multi-byte key, the zero-byte trick shows the key **repeating**: a run of zeros encoded with key `A1 B2 C3 D4` becomes `A1 B2 C3 D4 A1 B2 C3 D4`. The repeat length is the key length. FLOSS, a strings tool for malware, emulates simple decoding functions and recovers many such strings automatically. Always confirm a decoded result by finding where the program uses it.
:::

::widget[hex-viewer]

## Interpreting what you see

:::beginner
- `xor eax, eax`: zero, not encoding.
- `xor byte ptr [esi+ecx], 37h` in a loop: a single-byte decoder with key `0x37`.
- `test eax, 2000h`: checking a flag.
:::

:::intermediate
Case. In `notes_sync.exe`, `.rdata` holds 13 bytes:

```hex
4F 4E 55 44 52 0F 44 59 40 4C 51 4D 44
```

A function loops 13 times over them with `xor byte ptr [eax+ecx], 21h`. Decode: `0x4F XOR 0x21` = `0x6E` (`n`), `0x4E XOR 0x21` = `0x6F` (`o`), and so on. The result is `notes.example`. It is a host name the program will contact. Record both the encoded bytes (good for a detection rule) and the decoded value (a network indicator).
:::

:::advanced
Encoded bytes make good detection signatures, because they do not change when the program is rebuilt with the same key. A YARA rule can match the encoded blob, or match the decoder loop's opcode bytes. Plaintext values are better for network and host indicators. A good report lists both, plus the key and the algorithm, so others can decode future samples of the same family.
:::

## Common mistakes

:::mistake XOR is strong encryption
Single-byte and short repeating keys are trivial to recover. XOR only hides data from a quick look.
:::

:::mistake Every xor is encoding
`xor reg, reg` with the same register is zeroing. Look for a loop and a key.
:::

- Using `&&` and `&` as if they were the same.
- Using `shr` reasoning on a signed value that was shifted with `sar`.
- Testing a multi-bit value such as a memory protection constant with a mask instead of comparing it.
- Forgetting that `~` flips all 32 bits, not just the bits you care about.

## How it connects

- **Arithmetic and logic** and **flags and branches** in the assembly track use these instructions all the time.
- **PE sections** and **PE optional header** in the static track are full of flag fields.
- **Strings analysis** and **obfuscation indicators** in the static track find XOR-hidden strings.
- **Detection, IOCs and YARA** in the malware track turns encoded bytes and decoded values into rules.

## You should now be able to

- Compute AND, OR, XOR and NOT on bytes by hand.
- Compute `shl`, `shr`, `sar`, `rol` and `ror` results and say how each fills the bits.
- Test, set, clear and toggle a flag bit with a mask.
- Read PE characteristics and section permission flags such as `0x2000` and `0xE0000020`.
- Explain why XOR with the same key twice restores data.
- Recognise a XOR decoding loop and find its buffer, length and key.
- Recover a single-byte XOR key from zero runs or known plaintext.
