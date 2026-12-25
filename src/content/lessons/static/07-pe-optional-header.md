---
id: pe-optional-header
title: The optional header and data directories
track: static
order: 7
minutes: 50
summary: Read every important optional header field from raw bytes, explain how the loader uses it, decode Subsystem and DllCharacteristics, and locate the 16 data directories.
prereqs: pe-overview
concepts: optional-header, image-base, entry-point, section-alignment, file-alignment, size-of-image, subsystem, dll-characteristics, aslr, dep, data-directory, pe32-plus
tools: pe-bear, cff-explorer, pestudio, hxd, x32dbg
labs: lab-pe-headers
---

## In short

- The **optional header** is not optional for images. It tells the loader how to build the program in memory.
- `Magic` says the format: `0x10B` = PE32 (32-bit), `0x20B` = PE32+ (64-bit).
- Key fields: **AddressOfEntryPoint** (where code starts, an RVA), **ImageBase** (preferred load address), **SectionAlignment** and **FileAlignment**, **SizeOfImage**, **SizeOfHeaders**, **Subsystem** (2 = GUI, 3 = console) and **DllCharacteristics** (ASLR, DEP and more).
- It ends with **16 data directories**: pairs of (RVA, size) pointing to the import table, resources, relocations, TLS, the .NET header and more.

## What it is

:::beginner
The COFF header said "what" the file is. The optional header says "how to set it up".

Think of a flat-pack furniture manual:

- where to put the piece in the room (**ImageBase**),
- how big the finished piece is (**SizeOfImage**),
- which screw to turn first (**AddressOfEntryPoint**),
- whether it is a desk or a bookcase (**Subsystem**: window program or console program),
- a list of pages where the other instructions are (**data directories**).
:::

:::intermediate
In `invoice_viewer.exe` the optional header starts at file offset `0x108` (= `e_lfanew` `0xF0` + 4 + 20). It is `0xE0` (224) bytes long, as the COFF header said. Raw bytes:

```hex
00000108                          0B 01 0E 26 00 3C 00 00          ...&.<..
00000110  00 2C 00 00 00 00 00 00 B0 14 00 00 00 10 00 00  .,..............
00000120  00 50 00 00 00 00 40 00 00 10 00 00 00 02 00 00  .P....@.........
00000130  06 00 00 00 00 00 00 00 06 00 00 00 00 00 00 00  ................
00000140  00 A0 00 00 00 04 00 00 00 00 00 00 02 00 40 81  ..............@.
00000150  00 00 10 00 00 10 00 00 00 00 10 00 00 10 00 00  ................
00000160  00 00 00 00 10 00 00 00                          ........
```

Two groups of fields:

- **Standard fields** (from COFF): Magic to BaseOfData.
- **Windows-specific fields**: ImageBase to NumberOfRvaAndSizes.
- Then the **data directories** from offset `0x168`.
:::

:::advanced
"Optional" refers to COFF object files (`.obj`), which have no optional header. Every image (EXE, DLL, SYS) must have one. The size is given by `SizeOfOptionalHeader`, and the number of valid data directories by `NumberOfRvaAndSizes`, so the structure is self-describing. Tools should trust those two values, not fixed sizes.
:::

::diagram[pe-anatomy]

## Why it exists

:::beginner
The file on disk is packed tightly. In memory, Windows needs the parts spread out on page boundaries with the right permissions. The optional header holds the measurements to do that.
:::

:::intermediate
The loader uses the optional header to:

1. reserve `SizeOfImage` bytes of address space, ideally at `ImageBase`,
2. copy `SizeOfHeaders` bytes of headers,
3. place each section at `ImageBase + VirtualAddress`, aligned to `SectionAlignment`,
4. apply relocations if the image is not at `ImageBase`,
5. resolve imports using data directory 1,
6. run TLS callbacks (directory 9), then jump to `ImageBase + AddressOfEntryPoint`.
:::

:::advanced
Because the loader trusts these fields, they are also where tampering shows. Packers move the entry point into their stub. Malware that wants a fixed address sets `RELOCS_STRIPPED` and clears `DYNAMIC_BASE`. A file whose `SizeOfImage` does not match its last section is malformed, and Windows refuses to load it.
:::

## How it works: the standard fields

| File offset | Opt. offset | Size | Field | Value in invoice_viewer.exe |
|---|---|---|---|---|
| 0x108 | 0 | 2 | Magic | `0x010B` (PE32) |
| 0x10A | 2 | 1 | MajorLinkerVersion | `0x0E` = 14 |
| 0x10B | 3 | 1 | MinorLinkerVersion | `0x26` = 38 |
| 0x10C | 4 | 4 | SizeOfCode | `0x3C00` |
| 0x110 | 8 | 4 | SizeOfInitializedData | `0x2C00` |
| 0x114 | 12 | 4 | SizeOfUninitializedData | `0` |
| 0x118 | 16 | 4 | AddressOfEntryPoint | `0x14B0` |
| 0x11C | 20 | 4 | BaseOfCode | `0x1000` |
| 0x120 | 24 | 4 | BaseOfData (PE32 only) | `0x5000` |

:::beginner
- **Magic** `0x10B` means 32-bit. `0x20B` would mean 64-bit.
- **AddressOfEntryPoint** `0x14B0` says where the first instruction is, counted from the start of the program in memory.
- **Linker version 14.38** says which tools built it (a Visual Studio 2022 linker).
:::

:::intermediate
Field by field:

- **Magic**: `0x10B` PE32, `0x20B` PE32+, `0x107` ROM image. It decides the layout of everything after it.
- **Linker version**: 14 is the family used by Visual Studio 2015 to 2022, and the minor number narrows the release. Other linkers have their own typical values. Useful for "which toolchain", easy to fake.
- **SizeOfCode**: sum of the raw sizes of code sections. Here equal to `.text` raw size `0x3C00`.
- **SizeOfInitializedData**: sum of raw sizes of initialised data sections: `0x1E00 + 0x400 + 0x200 + 0x400 = 0x2C00`.
- **AddressOfEntryPoint**: an **RVA**, not an address and not a file offset. Code starts at `ImageBase + 0x14B0 = 0x004014B0`. For a DLL it is `DllMain` (via the runtime). It may be 0 for a resource-only DLL.
- **BaseOfCode**, **BaseOfData**: RVAs of the first code and data sections. Informational. `BaseOfData` does not exist in PE32+.

Analyst use: AddressOfEntryPoint should fall inside the first code section. Here `0x14B0` lies in `.text` (`0x1000` to `0x4A2C`). Good.
:::

:::advanced
Edge cases on AddressOfEntryPoint:

- The entry point of an MSVC program is the C runtime startup (`mainCRTStartup` or `WinMainCRTStartup`), not `main`. The runtime calls `main` later. To find `main`, follow the startup until a call with `argc`, `argv` pushed, or use the disassembler's automatic detection.
- An entry point in the last section, in a writable section, or outside every section is a strong packing or tampering indicator.
- An entry point of 0 in an EXE makes the loader execute the headers at the image base. Some crafted files do this on purpose.
- In .NET files the entry point points to a 6-byte stub `FF 25 xx xx xx xx` (`jmp` through the import of `_CorExeMain`).
:::

## How it works: the Windows-specific fields

| File offset | Opt. offset | Size | Field | Value |
|---|---|---|---|---|
| 0x124 | 28 | 4 | ImageBase | `0x00400000` |
| 0x128 | 32 | 4 | SectionAlignment | `0x1000` |
| 0x12C | 36 | 4 | FileAlignment | `0x200` |
| 0x130 | 40 | 2+2 | OS version | 6.0 |
| 0x134 | 44 | 2+2 | Image version | 0.0 |
| 0x138 | 48 | 2+2 | Subsystem version | 6.0 |
| 0x13C | 52 | 4 | Win32VersionValue | 0 (reserved) |
| 0x140 | 56 | 4 | SizeOfImage | `0xA000` |
| 0x144 | 60 | 4 | SizeOfHeaders | `0x400` |
| 0x148 | 64 | 4 | CheckSum | 0 |
| 0x14C | 68 | 2 | Subsystem | 2 (Windows GUI) |
| 0x14E | 70 | 2 | DllCharacteristics | `0x8140` |
| 0x150 | 72 | 4 | SizeOfStackReserve | `0x100000` (1 MB) |
| 0x154 | 76 | 4 | SizeOfStackCommit | `0x1000` |
| 0x158 | 80 | 4 | SizeOfHeapReserve | `0x100000` |
| 0x15C | 84 | 4 | SizeOfHeapCommit | `0x1000` |
| 0x160 | 88 | 4 | LoaderFlags | 0 (reserved) |
| 0x164 | 92 | 4 | NumberOfRvaAndSizes | 16 |

:::beginner
- **ImageBase** `0x00400000`: the address where the program would like to live in memory.
- **Subsystem** 2: a window program. 3 would be a console (black window) program.
- **SizeOfImage** `0xA000`: the program takes 40 KB of memory once loaded.
:::

:::intermediate
**ImageBase.** Preferred load address. Defaults: `0x00400000` for 32-bit EXEs, `0x10000000` for 32-bit DLLs, `0x140000000` for 64-bit EXEs, `0x180000000` for 64-bit DLLs. With ASLR the real base is different, but disassemblers show addresses based on this value. Must be a multiple of 64 KB (`0x10000`).

**SectionAlignment.** Each section starts in memory at a multiple of this. Usually `0x1000` (one 4 KB page).

**FileAlignment.** Each section's raw data starts in the file at a multiple of this. Usually `0x200` (512 bytes). Must be a power of 2 from 512 to 64 KB, and not larger than SectionAlignment.

**SizeOfImage.** Total size in memory, from the base to the end of the last section, rounded up to SectionAlignment. Here the last section `.reloc` starts at `0x9000` and needs `0x318` bytes, rounded up to `0x1000`. So `0x9000 + 0x1000 = 0xA000`.

**SizeOfHeaders.** Size of all headers in the file, rounded up to FileAlignment. Here the section table ends at `0x2B0`, rounded up to `0x400`. The first section's raw data starts there.

**CheckSum.** Checked only for drivers, boot-time DLLs and DLLs loaded into critical system processes. Usually 0 in normal EXEs. A non-zero but wrong value in a driver suggests the file was edited after linking.

**Subsystem.**

| Value | Meaning |
|---|---|
| 1 | Native (drivers, some system processes) |
| 2 | Windows GUI |
| 3 | Windows console (CUI) |
| 9 | Windows CE GUI |
| 10, 11, 12 | EFI application, boot service driver, runtime driver |
| 16 | Windows boot application |

A GUI program (2) gets no console window. Malware is often built as GUI so nothing appears on screen, even if it never shows a window.

**Stack and heap sizes.** Reserve = address space set aside, commit = memory backed at start. Defaults 1 MB and 4 KB. Unusual values are rarely meaningful, but a huge stack reserve can hint at deep recursion or a non-MSVC compiler.
:::

:::advanced
How the loader validates and uses them:

- `SizeOfImage` must cover all sections. If the last section ends beyond it, loading fails with "is not a valid Win32 application".
- `SizeOfHeaders` decides how many bytes from offset 0 are mapped as the header page. RVAs below `SizeOfHeaders` map directly to the same file offset.
- If `SectionAlignment` is below the page size (`0x1000`), then `FileAlignment` must equal it, and the file is mapped so that every RVA equals its file offset. Some tiny or crafted files use this.
- OS and subsystem versions set the minimum Windows version. Subsystem version 5.01 allows Windows XP. 6.0 is Vista or later. Many current linkers write 6.0 for 32-bit programs.
- `Win32VersionValue` and `LoaderFlags` must be zero. A non-zero value is a curiosity worth noting.
:::

::widget[pe-explorer]

## How it works: DllCharacteristics

:::beginner
Despite its name, this field is for EXEs too. Each bit switches on a security feature. The two most important:

- **DYNAMIC_BASE** (`0x0040`): the program agrees to be loaded at a random address (ASLR).
- **NX_COMPAT** (`0x0100`): the program agrees that data in memory cannot be run as code (DEP).
:::

:::intermediate
| Value | Name | Meaning |
|---|---|---|
| 0x0020 | HIGH_ENTROPY_VA | 64-bit ASLR with a large range |
| 0x0040 | DYNAMIC_BASE | Can be relocated at load time (needed for ASLR) |
| 0x0080 | FORCE_INTEGRITY | Code integrity checks enforced (signature required) |
| 0x0100 | NX_COMPAT | Compatible with DEP |
| 0x0200 | NO_ISOLATION | Do not use side-by-side isolation (manifests) |
| 0x0400 | NO_SEH | No structured exception handlers at all |
| 0x0800 | NO_BIND | Do not bind the image |
| 0x1000 | APPCONTAINER | Must run in an AppContainer |
| 0x2000 | WDM_DRIVER | WDM driver |
| 0x4000 | GUARD_CF | Supports Control Flow Guard |
| 0x8000 | TERMINAL_SERVER_AWARE | Aware of Remote Desktop sessions |

Decoding `0x8140` from our file:

```text
0x8140 = 0x8000 + 0x0100 + 0x0040
       = TERMINAL_SERVER_AWARE + NX_COMPAT + DYNAMIC_BASE
```

This is the default for a current MSVC EXE: ASLR and DEP on.
:::

:::advanced
What it means for analysis:

- **DYNAMIC_BASE set**: addresses in a debugger differ from the disassembler. Compute RVAs, or turn the bit off in a **copy** for easier lab work (bytes at `0x14E`: `40 81` become `00 81`, value `0x8100`). The file then loads at `0x00400000` again, if that range is free. This changes the hash, so record both.
- **DYNAMIC_BASE clear** on a modern binary: either a deliberate choice (`/DYNAMICBASE:NO`) or an old toolchain. Note that the image must also have a `.reloc` section to be moved. Without relocations it cannot be rebased.
- **NX_COMPAT clear**: data pages may be executable for this process on systems where DEP is opt-in. Some packers clear it so their unpacked code runs from data pages.
- **GUARD_CF set**: the binary has Control Flow Guard checks. You will see calls through `__guard_check_icall_fptr` in disassembly before indirect calls.
- **FORCE_INTEGRITY** on an unsigned file will make loading fail.
:::

::widget[base-converter]

## How it works: the 16 data directories

::diagram[import-resolution]

:::beginner
At the end of the optional header is a table of 16 "bookmarks". Each bookmark says "the import list is here" or "the pictures are here". A bookmark of 0 means "this file has none".
:::

:::intermediate
Each entry is 8 bytes: a 4-byte **RVA** and a 4-byte **Size**. They start at optional header offset 96 (`0x60`) in PE32 and 112 (`0x70`) in PE32+.

| Index | Directory | File offset here | RVA, Size here |
|---|---|---|---|
| 0 | Export table | 0x168 | 0, 0 |
| 1 | Import table | 0x170 | `0x6A2C`, `0x8C` |
| 2 | Resource table | 0x178 | `0x8000`, `0x1E0` |
| 3 | Exception table | 0x180 | 0, 0 (used in x64) |
| 4 | Certificate table | 0x188 | 0, 0 |
| 5 | Base relocation table | 0x190 | `0x9000`, `0x318` |
| 6 | Debug | 0x198 | `0x5C30`, `0x38` |
| 7 | Architecture | 0x1A0 | 0, 0 (reserved) |
| 8 | Global pointer | 0x1A8 | 0, 0 |
| 9 | TLS table | 0x1B0 | 0, 0 |
| 10 | Load config table | 0x1B8 | `0x5C70`, `0x40` |
| 11 | Bound import | 0x1C0 | 0, 0 |
| 12 | IAT | 0x1C8 | `0x5000`, `0x15C` |
| 13 | Delay import descriptor | 0x1D0 | 0, 0 |
| 14 | CLR runtime header (.NET) | 0x1D8 | 0, 0 |
| 15 | Reserved | 0x1E0 | 0, 0 |

```hex
00000168  00 00 00 00 00 00 00 00 2C 6A 00 00 8C 00 00 00  ........,j......
00000178  00 80 00 00 E0 01 00 00 00 00 00 00 00 00 00 00  ................
00000188  00 00 00 00 00 00 00 00 00 90 00 00 18 03 00 00  ................
00000198  30 5C 00 00 38 00 00 00 00 00 00 00 00 00 00 00  0\..8...........
```

Reading index 1: bytes `2C 6A 00 00` = RVA `0x6A2C`, bytes `8C 00 00 00` = size `0x8C` (140 bytes = 7 import descriptors of 20 bytes, so 6 DLLs plus the zero terminator).
:::

:::advanced
What each one tells an analyst:

| Index | Look at it because |
|---|---|
| 0 Export | A DLL's API. An EXE with exports is unusual (some are legitimate, plugins for example) |
| 1 Import | Capabilities. Very few entries suggests packing |
| 2 Resource | Icons, version info, manifest, and possibly embedded payloads |
| 3 Exception | On x64, `.pdata` with function start and end RVAs, which helps find functions |
| 4 Certificate | **Its "RVA" is a file offset**, the signature is not loaded into memory |
| 5 Base relocation | Needed for ASLR. Absent with DYNAMIC_BASE set means it cannot move |
| 6 Debug | Points to debug entries, including the PDB path |
| 9 TLS | TLS callbacks run **before** the entry point |
| 10 Load config | SafeSEH table, Control Flow Guard data, security cookie address |
| 12 IAT | Where the loader writes resolved import addresses |
| 13 Delay import | DLLs loaded on first use, not at start. Their functions do not appear in the normal import table |
| 14 CLR | Non-zero means a .NET assembly. Use a .NET decompiler |

`NumberOfRvaAndSizes` is almost always 16. The loader ignores entries beyond it, so a file with a smaller value can hide what a careless tool reads at fixed offsets.
:::

## In memory and in the CPU

:::beginner
In memory, the program sits at its base address. The entry point is at base + AddressOfEntryPoint. The debugger starts there.
:::

:::intermediate
With ImageBase `0x00400000` and AddressOfEntryPoint `0x14B0`:

- Without ASLR: first instruction at `0x004014B0`.
- With ASLR, if the loader picks base `0x00A30000`: first instruction at `0x00A314B0`.

The field stays `0x14B0` in both cases, because it is relative to the base.
:::

:::advanced
In x32dbg, the "entry breakpoint" stops at base + AddressOfEntryPoint, but the "system breakpoint" stops earlier inside `ntdll.dll`, and TLS callbacks run between the two. Enable "TLS Callbacks" in the debugger's event settings if the TLS directory (index 9) is non-zero, or code runs before you expect.
:::

::diagram[aslr-rebase]

## In code and in assembly

Decode DllCharacteristics and Subsystem like a tool does.

```c-run
#include <stdio.h>

struct Flag {
    unsigned int value;
    char *name;
};

struct Flag dll_flags[] = {
    {0x0020, "HIGH_ENTROPY_VA"}, {0x0040, "DYNAMIC_BASE (ASLR)"},
    {0x0080, "FORCE_INTEGRITY"}, {0x0100, "NX_COMPAT (DEP)"},
    {0x0200, "NO_ISOLATION"},    {0x0400, "NO_SEH"},
    {0x0800, "NO_BIND"},         {0x1000, "APPCONTAINER"},
    {0x2000, "WDM_DRIVER"},      {0x4000, "GUARD_CF"},
    {0x8000, "TERMINAL_SERVER_AWARE"}
};

void decode(unsigned int dllch, unsigned int subsystem) {
    int i;
    printf("DllCharacteristics 0x%04X:\n", dllch);
    for (i = 0; i < 11; i++) {
        if (dllch & dll_flags[i].value) {
            printf("  0x%04X %s\n", dll_flags[i].value, dll_flags[i].name);
        }
    }
    if (subsystem == 2) puts("Subsystem 2: Windows GUI");
    else if (subsystem == 3) puts("Subsystem 3: Windows console");
    else if (subsystem == 1) puts("Subsystem 1: native (driver)");
    else printf("Subsystem %u: other\n", subsystem);
}

int main(void) {
    decode(0x8140, 2);   /* invoice_viewer.exe */
    decode(0xC160, 3);   /* a 64-bit console tool with CFG */
    decode(0x0000, 2);   /* an old program: no ASLR, no DEP */
    return 0;
}
```

:::intermediate
In assembly, code that finds its own entry point or a data directory reads fixed offsets from the NT headers. For PE32: `[nt+28h]` is AddressOfEntryPoint, `[nt+34h]` is ImageBase, `[nt+50h]` is SizeOfImage, `[nt+78h]` is the export directory RVA, `[nt+80h]` the import directory RVA.

```asm
mov     ecx, [eax+3Ch]       ; e_lfanew
add     ecx, eax             ; NT headers
mov     edx, [ecx+78h]       ; export directory RVA
add     edx, eax             ; VA of IMAGE_EXPORT_DIRECTORY
```
:::

:::advanced
For PE32+ the offsets shift because ImageBase is 8 bytes and BaseOfData is gone: AddressOfEntryPoint stays at `nt+28h`, ImageBase is at `nt+30h` (8 bytes), and the export directory is at `nt+88h`. Seeing `+88h` after `+3Ch` in code that runs in a 32-bit process suggests it is parsing a 64-bit image.
:::

## How to observe it

:::beginner
- PE-bear: open the file, click "Optional Hdr". Each field is shown with its value and meaning.
- Check Magic, AddressOfEntryPoint, ImageBase and Subsystem first.
:::

:::intermediate
- CFF Explorer: "Optional Header" and "Data Directories" pages, with a checkbox editor for DllCharacteristics.
- pestudio: flags missing ASLR and DEP, and shows the subsystem.
- x32dbg: the Memory Map shows the real base, so you can compute the real entry point.
:::

:::advanced
- Verify that `SizeOfImage` equals the last section's VirtualAddress plus its aligned VirtualSize.
- Verify that `SizeOfHeaders` is at least the end of the section table, rounded to FileAlignment.
- Check every non-zero data directory falls inside a section (except the certificate directory, which is a file offset).
:::

## Interpreting what you see

| Field | Normal | Worth a closer look |
|---|---|---|
| Magic | `0x10B` or `0x20B` | Mismatch with Machine (`0x20B` with `0x14C`) |
| AddressOfEntryPoint | Inside first code section | In last section, in a writable section, 0 |
| ImageBase | `0x400000`, `0x10000000` | Odd values, collisions with system DLL ranges |
| Subsystem | 2 or 3 | 1 for a file named `.exe` |
| DllCharacteristics | `0x8140`, `0x8160`, `0xC160` | `0x0000` on a recent build (no ASLR, no DEP) |
| Directory 14 (CLR) | 0 for native | Non-zero: .NET, switch tools |
| Directory 9 (TLS) | 0 for simple programs | Non-zero: check callbacks |
| Directory 4 (Certificate) | 0 or file offset near the end | Present but invalid signature |

## Common mistakes

:::mistake "AddressOfEntryPoint is a file offset"
It is an RVA. To find the entry point bytes in the file, convert it with the section table: `0x14B0 - 0x1000 + 0x400 = 0x8B0`. The rva-va-offsets lesson explains this.
:::

:::beginner
- Thinking "optional" means the header can be missing in an EXE.
- Mixing Subsystem 2 and 3.
:::

:::intermediate
- Using ImageBase as the real address under ASLR.
- Forgetting that the certificate directory holds a file offset.
:::

:::advanced
- Reading PE32+ files with PE32 offsets.
- Trusting a tool that reads 16 directories when `NumberOfRvaAndSizes` is smaller.
:::

## How it connects

- Section placement with alignment: `pe-sections`.
- RVA, VA and offset conversion: `rva-va-offsets`.
- ASLR and relocations: `aslr-dep-relocations`.
- Import and export directories: `imports-exports`.
- Resources, TLS, debug and certificate directories: `resources-tls-overlays`.
- The CLR directory: `managed-code-decompilation`.

:::exam Exam speed
Four numbers answer most questions: Magic (32 or 64-bit), AddressOfEntryPoint (where to start reading code), ImageBase (to read disassembler addresses) and DllCharacteristics bit `0x40` (whether the debugger addresses will differ).
:::

## You should now be able to

- Locate the optional header and read Magic, AddressOfEntryPoint, ImageBase, the alignments and SizeOfImage from raw bytes.
- Explain how the loader uses each of those fields.
- Compute SizeOfImage and SizeOfHeaders from the section table and alignments.
- Decode Subsystem values and DllCharacteristics flags such as `0x8140`.
- List the 16 data directories in order and say why an analyst checks each important one.
- Explain the PE32 and PE32+ differences that change field offsets.
