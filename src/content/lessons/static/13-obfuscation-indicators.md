---
id: obfuscation-indicators
title: Recognising obfuscation statically
track: static
order: 13
minutes: 50
summary: Recognise encoded strings, single-byte XOR, Base64, stack strings, dynamic API resolution, API hashing and junk code in a static view, tell packing, obfuscation and encryption apart, and plan how to confirm each in dynamic analysis.
prereqs: entropy-and-packing, imports-exports, strings-analysis
concepts: obfuscation, xor, base64, stack-string, encoded-string, dynamic-resolution, api-hashing, junk-code, opaque-predicate, packer, encryption, peb
tools: ghidra, ida-free, x32dbg, pestudio, die, strings, process-explorer
labs: lab-strings
---

## In short

- **Obfuscation** makes code or data harder to understand without changing what the program does.
- Strings are hidden by **XOR** (often with a single-byte key), **Base64**, **stack strings** or custom encodings.
- Imports are hidden by **dynamic resolution** (`LoadLibrary` + `GetProcAddress`) and **API hashing** (comparing hashes of export names instead of names).
- **Junk code** and fake branches make disassembly and decompilation harder.
- Each technique leaves a **static fingerprint**. Recognise it, then confirm it in dynamic analysis by catching the decoded value in memory.

## What it is

:::beginner
Imagine a note written in a secret code. The message is the same, but you cannot read it at a glance.

Programs do the same to hide:

- **text** (web addresses, file names, flags),
- **which Windows functions they use**,
- **how their logic flows**.

The program still has to decode everything before it uses it. That moment is your chance to see the real values.
:::

:::intermediate
Three terms that people mix up:

| Term | What changes | Main static sign | Undone by |
|---|---|---|---|
| Packing | The whole program is compressed or encrypted and restored at runtime | High-entropy sections, tiny import table, stub entry point | The stub at runtime, or an unpacker |
| Obfuscation | Parts inside the program are hidden: strings, imports, control flow | Unreadable strings, odd loops, missing imports, junk instructions | Small decode routines inside the program |
| Encryption | Data is transformed with a key and a real cipher | High entropy, crypto constants or crypto API imports | A decrypt routine with the key |

A sample can use all three. Packing hides everything at once. Obfuscation and encryption usually hide specific items.
:::

:::advanced
Obfuscation is a cost game. The author wants analysis to take longer than it is worth. Every technique still has to produce real values for the CPU at the moment of use: a real string for `CreateFileA`, a real function address for a `call`. So the general counter is:

1. find where the hidden value is **used** (an API call, a comparison),
2. find where it is **produced** (the decode routine),
3. observe it at the boundary between the two, statically by understanding the routine, or dynamically with a breakpoint.
:::

::diagram[encodings]

## Why it exists

:::beginner
Authors hide things to avoid being caught by antivirus programs and to slow down people like you.
:::

:::intermediate
Reasons, from the author's side:

- **Signature avoidance**: a plain URL or API sequence is easy to detect. Encoded, it is not.
- **Analyst delay**: hours of work per sample.
- **Protecting a secret**: a commercial program may hide a licence check, an exercise may hide a flag.

Legitimate software uses obfuscation too, mostly to protect intellectual property. So obfuscation is an indicator, not a verdict.
:::

:::advanced
From the defender's side, obfuscation is often easier to detect than the payload it hides. A YARA rule can match a decode loop's instruction pattern, a custom Base64 alphabet or an API hash table, which stay the same across many variants while the encoded strings change. The detection lesson builds on this.
:::

## How it works: XOR encoding

:::beginner
XOR is a simple operation on bits. Encoding with XOR:

- take each byte of the text,
- combine it with a secret byte (the **key**) using XOR,
- store the result.

Decoding is the same operation with the same key. `A XOR key XOR key = A`.
:::

:::intermediate
Example: the flag `MIH{x0r_w4rm_up}` encoded with key `0x5A`:

```text
plain   4D 49 48 7B 78 30 72 5F 77 34 72 6D 5F 75 70 7D   M I H { x 0 r _ w 4 r m _ u p }
key     5A 5A 5A 5A 5A 5A 5A 5A 5A 5A 5A 5A 5A 5A 5A 5A
encoded 17 13 12 21 22 6A 28 05 2D 6E 28 37 05 2F 2A 27
```

Static signs of XOR encoding:

- a run of unreadable bytes in `.rdata` or `.data` with a cross-reference from a small loop,
- in that loop: `xor reg8, imm8` (or `xor byte ptr [reg], imm8`), an increment and a compare with a length,
- the result buffer is then passed to an API such as `InternetOpenUrlA` or `printf`.

Step through the decode loop below and watch the bytes in the data view turn into the flag.
:::

```asm-run
; decode 16 bytes in place with single-byte XOR key 0x5A
lea esi, [enc]
mov ecx, 16
next:
mov al, byte ptr [esi]
xor al, 0x5A
mov byte ptr [esi], al
inc esi
dec ecx
jnz next
hlt

section .data
enc db 0x17, 0x13, 0x12, 0x21, 0x22, 0x6A, 0x28, 0x05, 0x2D, 0x6E, 0x28, 0x37, 0x05, 0x2F, 0x2A, 0x27, 0
```

:::advanced
Recovering the key without running anything:

- **Known plaintext.** If you expect the text to start with `MIH{` or `http`, XOR the first encoded byte with the expected one: `0x17 XOR 0x4D ('M') = 0x5A`. Check with the second: `0x13 XOR 0x49 ('I') = 0x5A`. Same key, confirmed.
- **Zero bytes leak the key.** `0x00 XOR key = key`. Encoded data that originally had zero padding shows long runs of the key byte. A block full of `5A 5A 5A ...` is a strong hint.
- **Brute force.** There are only 255 non-zero single-byte keys. Try all of them and look for readable output (see the program below).
- **Entropy stays the same.** Single-byte XOR keeps the byte histogram's shape, so the entropy of encoded text stays around 4 to 5. A high-entropy blob is not single-byte XOR.

Variations: multi-byte keys (`key[i % n]`), rolling keys (key changes each byte), XOR plus add or rotate. The loop shape tells you which: look at how the key register changes inside the loop.

Not every `xor` is encoding. `xor eax, eax` sets a register to 0 and is everywhere. Look for `xor` with a memory operand or with a byte loaded from a buffer, inside a loop.
:::

Brute-force a single-byte key the way an analyst script does:

```c-run
#include <stdio.h>

int main(void) {
    unsigned char enc[16] = {0x17, 0x13, 0x12, 0x21, 0x22, 0x6A, 0x28, 0x05,
                             0x2D, 0x6E, 0x28, 0x37, 0x05, 0x2F, 0x2A, 0x27};
    char out[17];
    int key, i;

    for (key = 1; key < 256; key++) {
        if ((enc[0] ^ key) == 'M' && (enc[1] ^ key) == 'I' &&
            (enc[2] ^ key) == 'H' && (enc[3] ^ key) == '{') {
            for (i = 0; i < 16; i++) out[i] = (char)(enc[i] ^ key);
            out[16] = 0;
            printf("key 0x%02X -> %s\n", key, out);
        }
    }
    return 0;
}
```

::widget[encoding-lab]

## How it works: Base64 and other encodings

:::beginner
Base64 turns any bytes into letters, digits, `+` and `/`, sometimes with `=` at the end. It is not secret: anyone can decode it. It just hides text from a quick look.

`TUlIe2I2NF9pc19ub3RfY3J5cHRvfQ==` decodes to `MIH{b64_is_not_crypto}`.
:::

:::intermediate
Static signs of Base64:

- strings made only of `A-Z a-z 0-9 + /`, length a multiple of 4, ending in `=` or `==`,
- the alphabet itself as a 64-character string: `ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/`,
- imports such as `CryptStringToBinaryA` (from `crypt32.dll`) with the flag `CRYPT_STRING_BASE64` (value 1).

More examples:

| Encoded | Decoded |
|---|---|
| `aHR0cDovL3VwZGF0ZS5leGFtcGxlLmNvbS9mZWVk` | `http://update.example.com/feed` |
| `U29mdHdhcmVcTWljcm9zb2Z0XFdpbmRvd3NcQ3VycmVudFZlcnNpb25cUnVu` | `Software\Microsoft\Windows\CurrentVersion\Run` |

A quick trick: `aHR0cDovL` is the Base64 of `http://` (prefix), and `aHR0cHM6Ly` of `https://`. Grep for them.
:::

:::advanced
Variants:

- **Custom alphabet**: a 64-character string with the same characters in a shuffled order. Standard decoders give garbage. Decode with the sample's alphabet.
- **Layering**: Base64 of XOR data, or XOR of Base64 text. Decode the outer layer first. Readable but meaningless Base64 output often means a second layer.
- **Hex strings**: text like `687474703a2f2f` is hex for `http://`.
- **Character arithmetic**: each byte shifted (`+3`, `-1`) like a Caesar cipher. Look for `add`/`sub` with a small immediate in the loop instead of `xor`.

Real encryption looks different: high entropy, a key schedule, and constants. The AES S-box begins `63 7C 77 7B F2 6B 6F C5`. RC4 starts by filling a 256-byte array with 0 to 255, so you see a loop comparing a counter to `100h`. TEA uses the constant `0x9E3779B9`. Crypto API imports (`CryptDecrypt`, `BCryptDecrypt`) are the easy case.
:::

::widget[string-analyzer]

## How it works: stack strings

:::beginner
Instead of storing text in one place, the program writes it into memory one piece at a time while it runs. The strings tool cannot find it, because it never exists in one piece in the file.
:::

:::intermediate
Typical code, as IDA shows it:

```asm
mov     [ebp+var_20], 'k'
mov     [ebp+var_1F], 'e'
mov     [ebp+var_1E], 'r'
mov     [ebp+var_1D], 'n'
mov     [ebp+var_1C], 'e'
mov     [ebp+var_1B], 'l'
mov     [ebp+var_1A], '3'
mov     [ebp+var_19], '2'
mov     [ebp+var_18], 0
lea     eax, [ebp+var_20]
push    eax
call    ds:LoadLibraryA
```

IDA prints the immediates as characters if you press R on them. Read top to bottom: `kernel32`. Then the buffer goes to `LoadLibraryA`. The strings-analysis lesson shows the dword variant (`mov dword ptr [ebp-10h], 7B48494Dh` = `MIH{`).
:::

:::advanced
Stack strings combined with dynamic resolution hide imports completely: neither the DLL name nor the function name appears in the strings output or in the import table. Tools that emulate code (FLOSS, or Ghidra and IDA scripts) recover most of them. In a debugger, a breakpoint on the `call` and a look at the buffer gives the answer immediately.
:::

## How it works: dynamic API resolution and API hashing

::diagram[dynamic-resolution]

:::beginner
Normally a program's shopping list (the import table) shows which Windows functions it uses. Some programs leave the list almost empty and look the functions up themselves while running. Then you cannot see them in the import table.
:::

:::intermediate
**Dynamic resolution by name.** Static signs:

- imports reduced to `LoadLibraryA` (or `LoadLibraryW`, `LdrLoadDll`) and `GetProcAddress`,
- function names as strings (`VirtualAllocEx`, `WriteProcessMemory`), plain or encoded,
- results stored in a table of function pointers, later used by indirect calls: `call dword ptr [ebp-14h]`, `call eax`.

**API hashing.** The author removes even the names:

1. The program walks the export table of a loaded DLL itself.
2. For each export name it computes a hash (often a few lines: rotate, add, xor).
3. It compares the hash with a stored constant. When they match, it has found the function.

So only numbers like `0x5A6BD3F1` appear in the code, never a name.
:::

:::advanced
Recognising API hashing statically, without writing a resolver:

| Clue | What it looks like |
|---|---|
| Finding loaded DLLs without imports | 32-bit: `mov eax, fs:[30h]` (PEB), then `[eax+0Ch]` (PEB.Ldr), then `[eax+14h]` (InMemoryOrderModuleList). 64-bit: `gs:[60h]` |
| Manual export table walk | `[base+3Ch]` (e_lfanew), `+78h` (export directory in PE32), then `+18h` NumberOfNames, `+20h` AddressOfNames, `+24h` AddressOfNameOrdinals, `+1Ch` AddressOfFunctions |
| Hash loop over a name | `movzx`/`movsx` a byte, `ror reg, 0Dh` or `rol reg, 5` (or a multiply), `add` or `xor`, loop until the zero byte |
| Lookup by constant | `cmp reg, 0A1B2C3D4h` or `push 0A1B2C3D4h` before a call to the resolver, many such constants in a row |

The export offsets are the same ones from imports-exports: the 40-byte `IMAGE_EXPORT_DIRECTORY` has NumberOfNames at `+18h`, AddressOfFunctions at `+1Ch`, AddressOfNames at `+20h`, AddressOfNameOrdinals at `+24h`. When you see them used on a DLL base found through the PEB, you are looking at a hand-written resolver.

How analysts get the names back:

- Identify the hash algorithm from the loop, compute it over the export names of common DLLs (in a separate script on your analysis machine), and match the constants. Public tools and databases already contain hashes for common algorithms.
- Or dynamically: break at the end of the resolver function and log its return value. x32dbg shows the function name for each returned address.
:::

## How it works: junk code and fake branches

:::beginner
Some programs add useless instructions and fake decisions. The program still does the same thing, but the code looks much bigger and more confusing.
:::

:::intermediate
Common forms:

| Form | Example | Effect |
|---|---|---|
| Dead instructions | `push eax` / `pop eax`, `xchg ebx, ebx`, `lea esi, [esi+0]` | Noise |
| Opaque predicate | `xor eax, eax` then `jz real_code` (always taken) | A fake branch the disassembler follows |
| Jump chains | Many short `jmp` to the next block | Breaks the linear view |
| Calls to empty functions | `call sub_401F00` where the function only returns | Noise |
| Control-flow flattening | All blocks inside one big `switch` driven by a state variable | Destroys the shape of loops and ifs |

Ghidra and IDA handle simple junk well. Opaque predicates and flattening make the graph view look like a star or a ladder of identical blocks.
:::

:::advanced
**Overlapping instructions.** A jump into the middle of what the disassembler decoded as another instruction:

```asm
jz      short loc_401005+1   ; jumps one byte into the next instruction
jnz     short loc_401005+1   ; together: always jumps there
loc_401005:
db      0E8h                 ; looks like the start of a 5-byte call
```

The `jz`/`jnz` pair to the same target is an unconditional jump in disguise. The disassembler decodes the byte `E8` as a `call` and shows garbage after it. Fix it by undefining the bytes (U in IDA) and defining code at the real target (C). Recognising the `jz X` / `jnz X` pair is the key skill.

Anti-disassembly like this is meant to break static tools, not the CPU. A debugger shows the real path immediately, so a short dynamic step is often the fastest fix.
:::

## In memory and in the CPU

:::beginner
All hidden things become real in memory just before they are used. The decoded text sits in a buffer. The looked-up function address sits in a register or a table.
:::

:::intermediate
Where to look in a debugger:

- **After a decode loop**: break on the instruction after the loop, then follow the buffer pointer in the dump.
- **Before an API call**: break on the API (`bp InternetOpenUrlA`) and read the string arguments on the stack.
- **After dynamic resolution**: break on `GetProcAddress` and read `[esp+8]` (the name), or break when the resolver returns and read `eax`.
- **Strings in memory**: Process Explorer, process properties, Strings tab, **Memory** option.
:::

:::advanced
Memory often holds more than one decoded item at once, because many samples decode their whole configuration at start. Searching process memory for known prefixes (`http`, `MIH{`, a registry path) right after initialisation can reveal the full configuration in one step. Keep in mind that well-built samples decode, use, and wipe each string, so the window may be short.
:::

## In code and in assembly

:::intermediate
Putting the clues together. A function in `notes_sync.exe`:

```asm
sub_401C40:
    lea     esi, unk_406120      ; encoded blob in .data
    mov     ecx, 1Eh             ; 30 bytes
loc_401C4B:
    xor     byte ptr [esi], 5Ah  ; single-byte XOR key
    inc     esi
    loop    loc_401C4B
    push    offset unk_406120    ; decoded buffer
    push    eax                  ; hInternet
    call    ds:InternetOpenUrlA
```

Reading: 30 bytes at `0x406120` are XOR-decoded with `0x5A` in place, then passed as the URL. Static recovery: convert VA `0x406120` to a file offset, read 30 bytes, XOR with `0x5A`. Dynamic confirmation: break at the `push offset unk_406120` after the loop and follow the address in the dump.
:::

:::advanced
`loop loc_401C4B` decrements ECX and jumps while ECX is not 0. With ECX = `0x1E` the body runs exactly 30 times. Length and key are both constants here. When the length comes from a header in the blob itself (first dword = length), read that header first. When the key comes from elsewhere (a resource, a hash of the computer name), static recovery needs that input too, and dynamic analysis becomes the faster route.
:::

## How to observe it

:::beginner
- Few or unreadable strings: something is encoded.
- Very few imports: functions are looked up at runtime.
:::

:::intermediate
Static checklist:

1. Strings: unreadable runs, Base64-looking text, a Base64 alphabet, `aHR0c`.
2. Imports: only `LoadLibraryA`/`GetProcAddress`, crypto APIs, `CryptStringToBinaryA`.
3. Code: loops with `xor` on memory, `mov byte ptr [ebp-x], 'c'` sequences, `fs:[30h]`, `ror reg, 0Dh`, many large constants compared in a row.
4. Graph: star or ladder shapes, `jz`/`jnz` pairs to the same target.
:::

:::advanced
Dynamic confirmation plan, one line per indicator:

| Static indicator | Dynamic confirmation |
|---|---|
| XOR loop at a known address | Breakpoint after the loop, dump the buffer |
| Base64 string | Decode offline, then verify the decoded value appears in memory or in network traffic |
| Stack strings | Breakpoint at the API that consumes them |
| Dynamic resolution | Breakpoint on `GetProcAddress`, log names |
| API hashing | Breakpoint at the resolver's `ret`, log `eax` |
| Junk code | Step through, watch the real path |
| Encrypted config | Process Explorer memory strings after start |
:::

## Interpreting what you see

| Observation | Interpretation |
|---|---|
| Readable UI strings, but encoded URLs and keys | Targeted string obfuscation, sensitive data only |
| No strings, few imports, high entropy | Packed (see entropy-and-packing), obfuscation may be inside too |
| `fs:[30h]` + export offsets + hash loop | Hand-written API resolver, likely hiding sensitive APIs |
| Base64 alphabet in a shuffled order | Custom Base64, decode with that alphabet |
| Crypto constants (AES S-box, `0x9E3779B9`) | Real encryption, find the key source |
| Many `jz`/`jnz` pairs, overlapping code | Anti-disassembly, fix in the disassembler or step in a debugger |

## Common mistakes

:::mistake "XOR means encryption"
Single-byte XOR is encoding, not real encryption. It is reversible with a key you can usually find or guess in seconds, and it does not raise entropy.
:::

:::beginner
- Giving up when strings show nothing.
- Thinking hidden imports mean the program does nothing.
:::

:::intermediate
- Treating every `xor eax, eax` as encoding.
- Decoding Base64 with the standard alphabet when the sample uses its own.
:::

:::advanced
- Spending an hour reversing a hash loop when one breakpoint on the resolver's return gives every name.
- Forgetting that the key may come from runtime input, which makes pure static recovery impossible.
:::

## How it connects

- Stack strings and string tools: `strings-analysis`.
- Packing as whole-file obfuscation: `entropy-and-packing`.
- Export table structure used by API hashing: `imports-exports`.
- Anti-debugging and anti-VM techniques: `anti-analysis`.
- Breakpoints and stepping to catch decoded values: `breakpoints`, `stepping`.
- Turning decode loops into detection rules: `detection-iocs-yara`.

:::exam Exam speed
When the flag is not in the strings: find the code that prints the success message, look just before it for a loop with `xor`, `add` or `sub` on a buffer, read the key and the length, and decode by hand or with a quick script. If it takes more than a few minutes, set a breakpoint after the loop and read the buffer.
:::

## You should now be able to

- Explain the difference between packing, obfuscation and encryption, and how each shows up statically.
- Recognise a single-byte XOR loop, recover its key by known plaintext or brute force, and decode the data.
- Recognise Base64 text, the Base64 alphabet, custom alphabets and layered encodings.
- Read stack strings from `mov` immediates.
- Recognise dynamic API resolution and API hashing from imports, PEB access, export-table offsets and hash loops.
- Recognise junk code, opaque predicates and overlapping instructions.
- Plan a dynamic confirmation for each static indicator.
