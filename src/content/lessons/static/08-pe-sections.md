---
id: pe-sections
title: Sections and their permissions
track: static
order: 8
minutes: 45
summary: Read the section table field by field, decode section flags into permissions, and spot suspicious section layouts such as RWX, writable code and sections much larger in memory than on disk.
prereqs: pe-overview, pe-optional-header
concepts: section, section-table, text-section, rdata, data-section, bss, rsrc, reloc, tls-section, permissions, virtual-size, raw-size, section-alignment, file-alignment
tools: pe-bear, pestudio, die, cff-explorer, hxd
labs: lab-pe-sections
---

## In short

- A PE is split into **sections**: blocks of code or data with their own memory permissions.
- The **section table** has one 40-byte header per section: Name, VirtualSize, VirtualAddress, SizeOfRawData, PointerToRawData, Characteristics (plus four fields that are zero in images).
- Each section has a place **in the file** (PointerToRawData, SizeOfRawData) and a place **in memory** (VirtualAddress, VirtualSize).
- `Characteristics` holds content flags (`0x20` code, `0x40` initialised data, `0x80` uninitialised data) and permission flags (`0x20000000` execute, `0x40000000` read, `0x80000000` write).
- Suspicious: read+write+execute, writable code, executable data, raw size 0 with a large virtual size, unusual names.

## What it is

:::beginner
Think of a house with rooms.

- The kitchen is for cooking. The bedroom is for sleeping.
- Some rooms are locked. Some you can only look into.

A program is divided the same way:

- one room for **code** (instructions the CPU runs),
- one for **read-only data** (fixed text, tables),
- one for **changeable data** (variables),
- one for **resources** (icons, pictures, version info).

Each room has its own rules: can you read it, write it, run it?
:::

:::intermediate
Typical sections in an MSVC-built program:

| Name | Holds | Usual flags | Permissions |
|---|---|---|---|
| `.text` | Machine code | `0x60000020` | R-X |
| `.rdata` | Constants, strings, import and export tables, debug info | `0x40000040` | R-- |
| `.data` | Initialised global variables | `0xC0000040` | RW- |
| `.bss` | Zeroed global variables (often merged into `.data`) | `0xC0000080` | RW- |
| `.idata` | Import tables (other linkers, older builds) | `0xC0000040` | RW- |
| `.edata` | Export table (other linkers) | `0x40000040` | R-- |
| `.rsrc` | Resources | `0x40000040` | R-- |
| `.reloc` | Base relocations | `0x42000040` | R-- (discardable) |
| `.tls` | Thread-local storage template | `0xC0000040` | RW- |
| `.pdata` | Exception and unwind data (x64) | `0x40000040` | R-- |

Names are only labels chosen by the linker. The **Characteristics** value decides what the loader does.
:::

:::advanced
Section names are 8 bytes, padded with zeros, and need not end with a zero if all 8 are used. Longer names only exist in object files (as `/123` pointing into a string table). The loader **ignores names completely**. So:

- `.text` can be writable,
- code can live in a section named `.data`,
- a section can be named with spaces, non-ASCII bytes or nothing at all.

MSVC merges many object-file sections into these few: `.text$mn`, `.text$x` become `.text`; the IAT and import descriptors (`.idata$2`, `.idata$5`) are merged into `.rdata` by default. Other toolchains differ: older Delphi files have `CODE`, `DATA`, `BSS`, `.idata`, `.tls`, `.rdata`, `.reloc`, `.rsrc`. MinGW files often keep `.idata`, `.CRT` and `.tls`. The section list is a fingerprint of the toolchain.
:::

::diagram[section-permissions]

## Why it exists

:::beginner
Sections let Windows protect the program from mistakes and attacks:

- Code should not change while it runs.
- Data should not be run as code.
:::

:::intermediate
Reasons for sections:

- **Permissions per page.** The CPU and Windows protect memory in 4 KB pages. Grouping code together and data together lets each page get the right protection.
- **Sharing.** Read-only code pages of a DLL can be shared by many processes.
- **Discarding.** Data only needed during loading (relocations) can be marked discardable.
- **Organisation.** Tools find imports, resources and relocations through data directories that point into these sections.
:::

:::advanced
DEP (data execution prevention) relies on section permissions. A section without `0x20000000` is mapped non-executable when the image is NX compatible. Writing code into such a page and jumping there raises an access violation. That is why packers and loaders either mark a section RWX in the header, or call `VirtualProtect` at runtime to add execute permission. Both leave evidence: the first statically, the second dynamically.
:::

## How it works: the section header fields

The section table of `invoice_viewer.exe` starts at `0x1E8`. The first entry, byte by byte:

```hex
000001E8                          2E 74 65 78 74 00 00 00          .text...
000001F0  2C 3A 00 00 00 10 00 00 00 3C 00 00 00 04 00 00  ,:.......<......
00000200  00 00 00 00 00 00 00 00 00 00 00 00 20 00 00 60  ............ ..`
```

| Offset in header | Size | Field | Bytes | Value |
|---|---|---|---|---|
| 0 | 8 | Name | `2E 74 65 78 74 00 00 00` | `.text` |
| 8 | 4 | VirtualSize | `2C 3A 00 00` | `0x3A2C` |
| 12 | 4 | VirtualAddress | `00 10 00 00` | `0x1000` |
| 16 | 4 | SizeOfRawData | `00 3C 00 00` | `0x3C00` |
| 20 | 4 | PointerToRawData | `00 04 00 00` | `0x400` |
| 24 | 4 | PointerToRelocations | zeros | 0 (object files only) |
| 28 | 4 | PointerToLinenumbers | zeros | 0 (deprecated) |
| 32 | 2 | NumberOfRelocations | zeros | 0 |
| 34 | 2 | NumberOfLinenumbers | zeros | 0 |
| 36 | 4 | Characteristics | `20 00 00 60` | `0x60000020` |

:::beginner
Each section has two addresses:

- **where it is in the file**: PointerToRawData (start) and SizeOfRawData (length),
- **where it goes in memory**: VirtualAddress (start, relative to the base) and VirtualSize (length).

Here `.text` sits at file offset `0x400`, and in memory at base + `0x1000`.
:::

:::intermediate
- **VirtualSize**: the real size of the content in memory (`0x3A2C` = 14,892 bytes). Not rounded.
- **VirtualAddress**: RVA where the section starts in memory. Always a multiple of SectionAlignment (`0x1000`).
- **SizeOfRawData**: bytes stored in the file, a multiple of FileAlignment (`0x200`). `0x3A2C` rounded up to `0x200` is `0x3C00`.
- **PointerToRawData**: file offset of those bytes, a multiple of FileAlignment.
- **Characteristics**: content type and permissions, see below.

The full table of our sample:

| Name | VirtualSize | VirtualAddress | SizeOfRawData | PointerToRawData | Characteristics |
|---|---|---|---|---|---|
| .text | 0x3A2C | 0x1000 | 0x3C00 | 0x400 | 0x60000020 |
| .rdata | 0x1D5E | 0x5000 | 0x1E00 | 0x4000 | 0x40000040 |
| .data | 0x0F1C | 0x7000 | 0x0400 | 0x5E00 | 0xC0000040 |
| .rsrc | 0x01E0 | 0x8000 | 0x0200 | 0x6200 | 0x40000040 |
| .reloc | 0x0318 | 0x9000 | 0x0400 | 0x6400 | 0x42000040 |
:::

:::advanced
Consistency rules you can check by hand:

- Raw data is contiguous: each `PointerToRawData` = previous pointer + previous `SizeOfRawData`. `0x400 + 0x3C00 = 0x4000`, `0x4000 + 0x1E00 = 0x5E00`, `0x5E00 + 0x400 = 0x6200`, `0x6200 + 0x200 = 0x6400`. All match.
- Virtual layout: each `VirtualAddress` = previous VA + previous VirtualSize rounded up to `0x1000`. `.text`: `0x1000 + 0x4000 = 0x5000`. `.rdata`: `0x5000 + 0x2000 = 0x7000`. `.data`: `0x7000 + 0x1000 = 0x8000`. `.rsrc`: `0x8000 + 0x1000 = 0x9000`. All match.
- End of section data in the file: `0x6400 + 0x400 = 0x6800`. If the file is larger than `0x6800` bytes, the extra bytes are an **overlay**.
- SizeOfImage: `0x9000 + align(0x318, 0x1000) = 0xA000`, which matches the optional header.

**`.data` is smaller on disk than in memory.** VirtualSize `0xF1C`, SizeOfRawData `0x400`. Only the first `0x400` bytes have initial values. The loader fills the rest (`0x400` to `0xF1C`) with zeros. This is how MSVC stores uninitialised globals (`.bss`) merged into `.data`. Normal, and small. A section that is tens of KB in memory with nothing on disk is the packer pattern.
:::

::widget[pe-explorer]

## How it works: section flags

:::beginner
The Characteristics number is a set of switches. The three permission switches:

- **R**: can be read,
- **W**: can be written,
- **X**: can be run as code.

Code should be R and X. Data should be R and W. Constants should be R only.
:::

:::intermediate
The flags to know by heart:

| Value | Name | Meaning |
|---|---|---|
| 0x00000020 | CNT_CODE | Contains code |
| 0x00000040 | CNT_INITIALIZED_DATA | Contains initialised data |
| 0x00000080 | CNT_UNINITIALIZED_DATA | Contains uninitialised (zeroed) data |
| 0x02000000 | MEM_DISCARDABLE | Can be discarded after loading |
| 0x04000000 | MEM_NOT_CACHED | Not cached |
| 0x08000000 | MEM_NOT_PAGED | Not pageable (drivers) |
| 0x10000000 | MEM_SHARED | Shared between processes |
| 0x20000000 | MEM_EXECUTE | Executable |
| 0x40000000 | MEM_READ | Readable |
| 0x80000000 | MEM_WRITE | Writable |

Decode by the top hex digit and the last two digits:

```text
0x60000020   top digit 6 = 4 + 2       = READ + EXECUTE
             low byte 20               = CODE
             => code, R-X

0xC0000040   top digit C = 8 + 4       = WRITE + READ
             low byte 40               = INITIALIZED DATA
             => data, RW-

0x42000040   top digit 4               = READ
             next digit 2              = DISCARDABLE
             low byte 40               = INITIALIZED DATA
             => relocations, R--, discardable

0xE0000020   top digit E = 8 + 4 + 2   = WRITE + READ + EXECUTE
             low byte 20               = CODE
             => writable code, RWX: suspicious
```
:::

:::advanced
Notes on decoding:

- The `CNT_*` content flags are hints. The loader maps pages according to `MEM_READ`, `MEM_WRITE`, `MEM_EXECUTE`. A section with `CNT_CODE` but no `MEM_EXECUTE` is not executable.
- `MEM_SHARED` (`0x10000000`) on a writable section makes that memory shared between all processes that load the image. Rare in normal software, sometimes used for simple inter-process communication, and worth noting.
- Bits `0x00F00000` are alignment flags for object files. They should be zero in images.
- A section with no read, write or execute bits gets no access at all. Touching it faults. Some protectors use this as a trap.
:::

## How it works: suspicious layouts

:::beginner
Warning signs in the section table:

- a section that is **read, write and execute** at once,
- a section that is **empty on disk but big in memory**,
- **strange names** like `UPX0`, `.vmp0` or random letters,
- the **entry point** outside `.text`.
:::

:::intermediate
| Pattern | Why it is suspicious | Common innocent cause |
|---|---|---|
| RWX (`0xE00000xx`) | Code that can rewrite itself, typical for unpackers | Some old compilers, a few protectors |
| Writable code (`CODE` + `WRITE`) | Self-modifying code | Rare |
| Executable data (`INITIALIZED_DATA` + `EXECUTE`) | Code hidden in a data section | Some linkers for small programs |
| VirtualSize much larger than SizeOfRawData | Space reserved for unpacked code | `.data` with a big `.bss` part |
| SizeOfRawData 0, VirtualSize large, executable | Classic packer target section | Hardly any |
| Section entropy above 7.5 | Compressed or encrypted | Compressed resources |
| Unusual names | Packer or protector | Other toolchains (Delphi, Go, Rust) |
| Entry point in the last section | Packer stub was appended | Hardly any |
| Section beyond the file end | Malformed or crafted | None |
:::

:::advanced
Worked comparison. `mih-sample-07.dll`, invented, has this table:

| Name | VirtualSize | VirtualAddress | SizeOfRawData | PointerToRawData | Characteristics |
|---|---|---|---|---|---|
| .text | 0x00002A10 | 0x00001000 | 0x00002C00 | 0x00000400 | 0x60000020 |
| .rdata | 0x00000C40 | 0x00004000 | 0x00000E00 | 0x00003000 | 0x40000040 |
| .data | 0x00012000 | 0x00005000 | 0x00000200 | 0x00003E00 | 0xC0000040 |
| .xcod | 0x00003400 | 0x00017000 | 0x00003400 | 0x00004000 | 0xE0000060 |
| .reloc | 0x00000180 | 0x0001B000 | 0x00000200 | 0x00007400 | 0x42000040 |

Analysis:

- `.data`: `0x12000` (72 KB) in memory, only `0x200` on disk. Large zero-filled region. Could be a big buffer, could be space for something decoded later.
- `.xcod`: unusual name, flags `0xE0000060` = RWX + code + initialised data. Raw size equal to virtual size and `0x3400` bytes of content. If its entropy is high, it is encrypted code that decrypts itself in place.
- Check the entry point: if AddressOfEntryPoint is between `0x17000` and `0x1A400`, the DLL starts in `.xcod`.
- Next steps: entropy per section, then look at the first instructions at the entry point for a decryption loop.
:::

## In memory and in the CPU

::diagram[virtual-memory]

:::beginner
When the program starts, each section is copied to its place in memory. Windows then sets the locks: code pages can be run, data pages cannot.
:::

:::intermediate
With ImageBase `0x00400000`, our sample in memory:

| Section | Memory range | Protection |
|---|---|---|
| Headers | 0x00400000 to 0x00400FFF | Read-only |
| .text | 0x00401000 to 0x00404FFF | Execute + read |
| .rdata | 0x00405000 to 0x00406FFF | Read-only |
| .data | 0x00407000 to 0x00407FFF | Read + write |
| .rsrc | 0x00408000 to 0x00408FFF | Read-only |
| .reloc | 0x00409000 to 0x00409FFF | Read-only |

Each memory range is rounded up to whole pages, so `.text` (VirtualSize `0x3A2C`) occupies four pages, `0x401000` to `0x404FFF`.
:::

:::advanced
The x32dbg Memory Map shows these protections as `ER---`, `-R---`, `-RW--` and so on, per section. Two runtime differences from the file:

- Pages can change protection later through `VirtualProtect`. Compare the map with the section table: a page that is `ERW` in memory but R-X in the header was changed at runtime.
- The IAT sits in `.rdata`, a read-only section, yet the loader writes addresses into it. The loader makes those pages writable during import resolution and restores read-only afterwards.
:::

## In code and in assembly

Decode Characteristics into a readable form, like PE-bear does.

```c-run
#include <stdio.h>

void describe(char *name, unsigned int ch) {
    char perm[4];
    perm[0] = (ch & 0x40000000u) ? 'R' : '-';
    perm[1] = (ch & 0x80000000u) ? 'W' : '-';
    perm[2] = (ch & 0x20000000u) ? 'X' : '-';
    perm[3] = 0;
    printf("%-7s 0x%08X  %s", name, ch, perm);
    if (ch & 0x20) printf("  code");
    if (ch & 0x40) printf("  init-data");
    if (ch & 0x80) printf("  uninit-data");
    if (ch & 0x02000000u) printf("  discardable");
    if (ch & 0x10000000u) printf("  shared");
    if ((ch & 0xA0000000u) == 0xA0000000u) printf("  <-- WRITE+EXECUTE");
    printf("\n");
}

int main(void) {
    describe(".text",  0x60000020u);
    describe(".rdata", 0x40000040u);
    describe(".data",  0xC0000040u);
    describe(".reloc", 0x42000040u);
    describe("UPX0",   0xE0000080u);
    describe(".xcod",  0xE0000060u);
    return 0;
}
```

:::intermediate
In disassembly, code addresses point into `.text`, and data references point into `.rdata` or `.data`:

```asm
.text:00401A20  push    offset aUpdateExample   ; .rdata:00405D34 "http://update.example.com/feed"
.text:00401A25  mov     eax, dword_407A10       ; .data:00407A10  a global variable
```

The prefix that IDA shows (`.text:`, `.rdata:`) is the section name of that address. A `call` or `jmp` whose target lies in `.data` deserves attention.
:::

:::advanced
Code that walks its own section table in memory:

```asm
movzx   ecx, word ptr [eax+6]     ; NumberOfSections
movzx   edx, word ptr [eax+14h]   ; SizeOfOptionalHeader
lea     esi, [eax+edx+18h]        ; first IMAGE_SECTION_HEADER
next:
mov     edi, [esi+0Ch]            ; VirtualAddress
mov     ebx, [esi+8]              ; VirtualSize
add     esi, 28h                  ; next header (40 bytes)
dec     ecx
jnz     next
```

Here `eax` holds the NT headers. Recognise `+0Ch` (VirtualAddress), `+8` (VirtualSize), `+10h` (SizeOfRawData), `+14h` (PointerToRawData), `+24h` (Characteristics) and a step of `28h`. Code like this is common in self-checking programs and in manual PE loaders.
:::

## How to observe it

:::beginner
- Open the file in PE-bear and click "Section Hdrs".
- Read the names and the flags column.
:::

:::intermediate
- PE-bear shows raw and virtual addresses side by side, and highlights where each section is in the hex view.
- pestudio flags writable and executable sections and shows entropy per section.
- DIE: "Sections" and "Entropy" buttons.
:::

:::advanced
- Check the contiguity rules above. Gaps or overlaps in raw data can hide data between sections.
- Compute the overlay start: max of `PointerToRawData + SizeOfRawData` over all sections.
- Compare section count with `NumberOfSections`. Some tools stop at a section with an empty name.
:::

## Interpreting what you see

| Observation | First interpretation | Confirm with |
|---|---|---|
| Five normal MSVC sections, R-X code | Normal native program | Imports and strings |
| `UPX0` raw 0, `UPX1` high entropy | UPX packed | DIE, `upx -d` on a copy |
| RWX section with high entropy and the entry point | Self-decrypting stub | Disassembly of the entry point |
| Huge VirtualSize, small raw, not executable | Big buffer or `.bss` | Cross-references to that range |
| `.rsrc` entropy near 8 | Compressed resource, maybe a payload | Resource Hacker, check its first bytes |
| Section names `.text`, `.rdata`, `.data`, `.pdata`, `.rsrc`, `.reloc` | 64-bit MSVC program | Machine `0x8664` |

## Common mistakes

:::mistake "The name decides what a section can do"
The loader never reads section names. Permissions come only from the Characteristics bits. A section named `.rdata` with `0xE0000040` is executable and writable.
:::

:::beginner
- Mixing up raw (file) values and virtual (memory) values.
- Thinking every section must be the same size on disk and in memory.
:::

:::intermediate
- Calling `.data` with a small raw size "packed". Zero-filled globals are normal.
- Forgetting that the low byte (content) and the top digit (permissions) are separate parts of the value.
:::

:::advanced
- Trusting VirtualSize 0. The loader then uses SizeOfRawData, and some tools display it wrongly.
- Ignoring runtime protection changes. The header shows the starting state only.
:::

## How it connects

- Converting addresses with this table: `rva-va-offsets`.
- Entropy per section and packer layouts: `entropy-and-packing`.
- Imports live in `.rdata` or `.idata`: `imports-exports`.
- Resources and the overlay after the last section: `resources-tls-overlays`.
- DEP and page protection: `aslr-dep-relocations`, `virtual-memory`.

:::exam Exam speed
For every sample, read the section table once and answer three questions: are the names normal, is any section both writable and executable, and does any section have a raw size much smaller than its virtual size. Then note which section contains the entry point.
:::

## You should now be able to

- Read every field of a section header from a hex dump.
- Explain the difference between VirtualSize, VirtualAddress, SizeOfRawData and PointerToRawData.
- Decode Characteristics values such as `0x60000020`, `0xC0000040`, `0x42000040` and `0xE0000020`.
- Check a section table for contiguity, alignment and the overlay start.
- Recognise RWX sections, writable code, executable data and empty-on-disk sections, and explain innocent causes.
- Predict the memory range and protection of each section from the table and ImageBase.
