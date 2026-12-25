---
id: entropy-and-packing
title: Entropy and packing
track: static
order: 5
minutes: 40
summary: Measure entropy, recognise a packed PE from its headers, sections and imports, and choose the right next step.
prereqs: strings-analysis, hashing
concepts: entropy, packer, upx, obfuscation, original-entry-point, stub, compression, encryption, section, import
tools: die, pestudio, pe-bear, x32dbg, hxd
labs: lab-pe-sections
---

## In short

- **Entropy** measures how random data looks, from 0 to 8 bits per byte.
- Text is about 4 to 5, machine code about 5.5 to 6.5, compressed or encrypted data close to 8.
- A **packer** wraps the real program: a small **stub** plus a compressed or encrypted **payload**. At runtime the stub rebuilds the program in memory and jumps to its **original entry point** (OEP).
- Packed files show: few strings, few imports, high-entropy sections, odd section names, sections much larger in memory than on disk, and an entry point in an unusual section.
- When a file is packed, its strings and imports describe the packer, not the program. Unpack, or move to dynamic analysis.

## What it is

:::beginner
Think of a suitcase.

- Normal clothes in a suitcase: you can open it and see shirts and socks.
- A vacuum-packed bag: everything is squashed. You cannot see what is inside until you open the bag.

A **packer** vacuum-packs a program.

- The file you get is small and looks like noise.
- When it runs, a little "unpacker" opens the bag in memory and starts the real program.

**Entropy** is a number that says how much a block of bytes looks like noise. Squashed data looks like noise, so it has high entropy.
:::

:::intermediate
Entropy formula, per byte value *i* with probability *p(i)* in a block:

```text
H = - sum over i of p(i) * log2(p(i))        result from 0.0 to 8.0
```

Simple cases:

| Data | Entropy | Why |
|---|---|---|
| `AAAAAAAA` | 0.0 | Only one value, fully predictable |
| `ABABABAB` | 1.0 | Two values, equally likely |
| `ABCDABCD` | 2.0 | Four values, equally likely |
| All 256 byte values equally often | 8.0 | Maximum, every byte equally likely |

Typical values on real files:

| Content | Typical entropy |
|---|---|
| Zero padding | 0 |
| English text | about 4.0 to 4.7 |
| x86 machine code (`.text`) | about 5.5 to 6.5 |
| Mixed PE file overall | about 5 to 6.5 |
| Compressed data (ZIP, UPX payload) | about 7.5 to 8.0 |
| Encrypted or random data | 7.9 to 8.0 |

Measured examples on our lab machine: a repeated English sentence 4.37, the Linux `ls` program 5.93, random bytes 7.997, zlib-compressed text 7.98.
:::

:::advanced
Entropy only looks at **how often** each byte value occurs, not at their order. Consequences:

- Sorted bytes `00 01 02 ... FF` have entropy 8.0, yet they are perfectly predictable. Entropy is a hint, not a test of randomness.
- Small blocks give unreliable values. A 256-byte block can never exceed 8.0 and rarely reaches it even for random data. Tools usually compute entropy per section or per sliding window of a few KB.
- Simple single-byte XOR does **not** change entropy. It only swaps byte values one-for-one, so the histogram keeps the same shape. XOR-encoded text still scores about 4.5. High entropy points to compression or real encryption.
- Base64 text has at most 6.0 bits per character, because it uses only 64 symbols.
:::

::diagram[entropy]

::widget[entropy-viewer]

## Why it exists

:::beginner
Packers have honest uses and dishonest ones.

- Honest: make a program smaller to download.
- Dishonest: hide a program from antivirus and from analysts.
:::

:::intermediate
Reasons to pack:

| Goal | Typical tool type |
|---|---|
| Smaller file size | Compressors such as UPX |
| Protect commercial software from cracking | Commercial protectors (anti-debug, virtualisation) |
| Hide malware from signature scanners | Custom packers and crypters |
| Slow down analysts | All of the above |

A packed file is not automatically malicious. Many legitimate tools are packed. But most malware families use some packing or crypting layer.
:::

:::advanced
Terms that are often mixed up:

- **Packing**: the whole PE is wrapped and restored at runtime. Usually compression, sometimes plus encryption.
- **Crypter**: a packer whose main goal is to defeat antivirus, usually with encryption and frequent re-builds so every copy has a new hash.
- **Protector**: adds anti-debugging, anti-dumping, import obfuscation and sometimes code virtualisation (the original code is translated into bytecode for a private virtual machine).
- **Obfuscation**: changes inside the program itself (encoded strings, junk code, hidden imports). Packing is one kind of obfuscation. The obfuscation-indicators lesson compares them in detail.
:::

## How it works: inside a packer

::diagram[packer]

:::beginner
A packed program has two parts:

1. A small **stub**. This is the code that runs first.
2. The **payload**. This is the real program, squashed.

When you start it:

1. The stub runs.
2. It unsquashes the real program into memory.
3. It fixes up what the real program needs.
4. It jumps to the start of the real program.
:::

:::intermediate
Typical runtime steps of a stub:

1. Reserve memory, or use a section that is large in memory but empty on disk.
2. Decompress or decrypt the payload into that memory.
3. **Rebuild imports**: for each needed function, call `LoadLibraryA` on the DLL and `GetProcAddress` on the name, and write the address into the payload's import table.
4. Apply relocations if the image is not at its preferred base.
5. Set memory permissions (often with `VirtualProtect`).
6. Jump to the **original entry point** (OEP). This jump is often called the **tail jump**.

Why the imports look so small: the stub needs only a handful of functions to do steps 1 to 5. The real program's import list is stored inside the payload, which is compressed. So the PE import table shows the stub's needs, not the program's.
:::

:::advanced
UPX on 32-bit Windows is the classic teaching example:

- The stub at the entry point starts with `pushad` (opcode `60`) to save all registers.
- It decompresses into the first section, then rebuilds imports.
- It ends with `popad` (opcode `61`), and soon after a `jmp` to a far address in the first section. That far `jmp` is the tail jump to the OEP.

Generic recognition of a tail jump in a debugger: a `jmp` or `push addr / ret` whose target is in a different section, a long distance away, followed by bytes that are not valid code (zeros or garbage). After the jump, the code at the target looks like a normal compiler startup.

Modern packers vary this a lot (several layers, code virtualisation, stolen bytes from the OEP). The manual unpacking method belongs to the debugging track. Here, the skill is to **recognise** packing statically and decide what to do.
:::

## How it works: the static indicators

:::beginner
Signs that a file is packed:

- very few readable strings,
- very few imports,
- some parts of the file look like noise (high entropy),
- strange section names, such as `UPX0`.
:::

:::intermediate
Full checklist:

| Indicator | Normal file | Packed file |
|---|---|---|
| Strings | Many readable ones | Few, random-looking |
| Imports | Dozens, from several DLLs | A handful. Often only `LoadLibraryA` and `GetProcAddress`, plus `VirtualAlloc`, `VirtualProtect` |
| Section names | `.text`, `.rdata`, `.data`, `.rsrc`, `.reloc` | `UPX0`, `UPX1`, `.aspack`, `.petite`, random names, or empty names |
| Section entropy | `.text` around 6 | One or more sections near 8 |
| Raw size vs virtual size | Similar | A section with raw size 0 and a large virtual size |
| Entry point | In `.text`, the first section | In the last section, or in a section that is also writable |
| Permissions | Code R-X, data RW- | Sections marked R, W and X together |
| Packer signature | Compiler only | DIE reports a packer |

**One indicator is not enough.** A file with a high-entropy `.rsrc` may just contain a compressed image. Look for several indicators together.
:::

:::advanced
A worked example. Section table of an invented `trainer01.exe`, packed with UPX:

| Name | VirtualSize | VirtualAddress | SizeOfRawData | Characteristics |
|---|---|---|---|---|
| UPX0 | 0x0000F000 | 0x00001000 | 0x00000000 | 0xE0000080 |
| UPX1 | 0x00006000 | 0x00010000 | 0x00005A00 | 0xE0000040 |
| .rsrc | 0x00001000 | 0x00016000 | 0x00000400 | 0xC0000040 |

AddressOfEntryPoint = `0x00015A30`.

Reading it:

- `UPX0`: raw size **0**, virtual size `0xF000` (60 KB). It is empty on disk and only exists in memory. Flags `0xE0000080` = execute (`0x20000000`) + read (`0x40000000`) + write (`0x80000000`) + uninitialised data (`0x80`). That is where the program will be unpacked.
- `UPX1`: `0x5A00` bytes on disk, entropy near 7.9. It holds the compressed payload and the stub. Also RWX.
- Entry point `0x15A30` lies in `UPX1` (from `0x10000` to `0x16000`). The program starts in the stub, not in the first section.
- Total virtual size of the sections, `0xF000 + 0x6000 + 0x1000 = 0x16000`, is far larger than their raw size, `0x5A00 + 0x400 = 0x5E00`. The memory image is almost four times the file content.
- Imports: `KERNEL32.DLL` with `LoadLibraryA`, `GetProcAddress`, `VirtualProtect`, `VirtualAlloc`, `VirtualFree`, `ExitProcess`, plus one function from each other DLL the real program needs. UPX keeps one import per DLL so the loader maps those DLLs.
- Strings: `UPX!` and the text `This file is packed with the UPX executable packer` often remain.

Conclusion: packed with UPX, payload expands into `UPX0`. Next step: try `upx -d` on a **copy** of the file. If it works, analyse the unpacked copy and hash it too.
:::

## In memory and in the CPU

:::beginner
On disk the real program is squashed. In memory, after the stub runs, the real program is complete. That is why many analysts let the stub do the work, then look at memory.
:::

:::intermediate
Observable differences between disk and memory for a packed file:

- The first section was empty on disk and full of code in memory.
- Strings that were missing on disk appear in the Memory view of Process Explorer.
- The import table of the running image holds real addresses for many more functions than the file listed.
:::

:::advanced
Memory permissions tell the story too. The stub writes code into a region, then makes it executable. In a debugger memory map you see the first section marked `ERW` (UPX keeps it RWX) or a region that changes from `RW` to `RX` after a `VirtualProtect` call. Breaking on `VirtualProtect` or on execution of the first section is a common way to find the OEP. Dumping that memory to a file, then repairing its import table, is how a packed sample is turned back into an analysable file.
:::

## In code and in assembly

:::intermediate
What the entry point of a packed file looks like, compared with a normal MSVC program:

```asm
; normal MSVC 32-bit program, entry in .text
call    ___security_init_cookie
jmp     ___tmainCRTStartup

; UPX stub, entry in UPX1
pushad
mov     esi, offset unk_410000   ; start of compressed data in UPX1
lea     edi, [esi-0F000h]        ; destination: start of UPX0
push    edi
...
popad
...
jmp     near ptr 4014B0h         ; tail jump to the OEP in UPX0
```
:::

:::advanced
The values in the stub match the headers: the compressed data starts at `0x410000`, which is ImageBase `0x400000` + RVA `0x10000` (the start of `UPX1`). `edi = esi - 0xF000 = 0x401000`, which is ImageBase + `0x1000`, the start of `UPX0`. And the tail jump target `0x4014B0` is inside `UPX0`. When the numbers in the code line up with the section table, you are reading the stub correctly.
:::

## How to observe it

:::beginner
1. Open the file in DIE. Read the "Packer" line.
2. Open the Entropy view. Look for sections close to 8.
3. Count the imports in pestudio.
:::

:::intermediate
Tools:

| Tool | What it gives | Caution |
|---|---|---|
| DIE (Detect It Easy) | Packer and compiler signatures, entropy graph per section | Signatures can be faked |
| Exeinfo PE | Packer signatures, hints on how to unpack | Some of its plugins **run the file** to detect the packer. Use it only inside the VM |
| PEiD | Older signature scanner | Signature database is old |
| pestudio | Imports, sections, entropy, flags | Does not run the file |
| PE-bear | Section table, raw vs virtual sizes | Does not run the file |
:::

:::advanced
A quick manual entropy check with Python (display only, run it in the VM on a copy):

```python
import math, collections
def entropy(data):
    counts = collections.Counter(data)
    n = len(data)
    return -sum(c / n * math.log2(c / n) for c in counts.values())

data = open("trainer01.exe", "rb").read()
print(round(entropy(data[0x400:0x400 + 0x5A00]), 3))   # UPX1 raw bytes
```

The raw range comes from `PointerToRawData` (`0x400`) and `SizeOfRawData` (`0x5A00`) of `UPX1`. Note that `UPX0` has no raw bytes, so its entropy on disk is undefined.
:::

## Interpreting what you see: what to do next

:::beginner
If it is packed:

- Do not trust its strings and imports yet.
- Try to unpack it, or run it in your lab and look at memory.
:::

:::intermediate
Decision table:

| Finding | Next step |
|---|---|
| DIE says UPX, sections are `UPX0`/`UPX1` | `upx -d -o unpacked.exe copy.exe`, then restart triage on `unpacked.exe` |
| Known packer, unpacker exists | Use it on a copy inside the VM |
| Unknown packer | Dynamic analysis: run in the lab, look at memory strings, behaviour. Later, manual unpacking in a debugger |
| Only one high-entropy resource | Probably an embedded file, not a packed program. Find the code that reads the resource |
| High entropy but many imports and strings | Probably compressed data inside a normal program |
:::

:::advanced
Pitfalls when unpacking:

- `upx -d` fails if the packer headers were modified ("CantUnpackException"). Authors do this on purpose. The file is still UPX inside, so manual unpacking at the tail jump works.
- An unpacked file may itself be packed again (layers). Re-check entropy after each step.
- A dumped image from memory has section raw offsets equal to virtual addresses, and its import table may need rebuilding before tools read it properly.
:::

## Common mistakes

:::mistake "High entropy means encrypted malware"
High entropy only means "looks random". Compressed images, embedded ZIP files, certificates and legitimate installers all score high. Combine entropy with section, import and string indicators.
:::

:::beginner
- Forgetting that packed strings describe the stub.
- Running Exeinfo plugins outside the VM.
:::

:::intermediate
- Calling a file "not packed" because DIE shows no packer name. Custom packers have no signature.
- Expecting XOR-encoded data to show high entropy.
:::

:::advanced
- Measuring entropy on tiny blocks and trusting the number.
- Analysing the unpacked file without recording its new hash and how it was produced.
:::

## How it connects

- Section fields (VirtualSize, SizeOfRawData, Characteristics) are explained in `pe-sections`.
- Rebuilding imports with `LoadLibraryA` and `GetProcAddress` is covered in `imports-exports` and `obfuscation-indicators`.
- Finding the OEP in a debugger belongs to `debugging-workflow`.
- Packed samples are a main reason for `anti-analysis` and dynamic work in `dynamic-methodology`.

::diagram[dynamic-resolution]

:::exam Exam speed
Three checks in under a minute: DIE packer line, import count, and the section table (raw size 0 with large virtual size, RWX flags, entry point in the last section). If all point to UPX, try `upx -d` on a copy before anything else.
:::

## You should now be able to

- Compute entropy for simple byte patterns and state typical values for text, code and compressed data.
- Explain what a stub, a payload, an OEP and a tail jump are.
- List at least six static indicators of packing and check them in PE-bear, pestudio and DIE.
- Read a UPX section table and explain raw size 0, RWX flags and the entry point location.
- Explain why single-byte XOR does not raise entropy.
- Choose the next step for a packed sample, and use Exeinfo safely.
