---
id: pe-bear
name: PE-bear
category: static
platform: Windows, Linux, macOS
license: Open source (GPLv2)
website: https://github.com/hasherezade/pe-bear
docs: https://github.com/hasherezade/pe-bear/wiki
summary: A PE viewer and editor that shows every header, section, import and resource of a Windows executable.
lessons: pe-overview, pe-optional-header, pe-sections, rva-va-offsets, imports-exports, resources-tls-overlays
labs: lab-pe-headers, lab-pe-sections, lab-rva, lab-imports
---

## Purpose

PE-bear gives a fast, clear "first view" of a PE file.

- It names every header field and shows its value.
- It stays stable on broken or tampered PE files, which malware often is.
- It lets you jump from a field to the bytes it points to.

:::beginner
A PE file is like a book. The headers are the table of contents. PE-bear reads that table of contents for you and lets you click any chapter to see its pages.
:::

## Main capabilities

- Header views: DOS header, Rich header, file header, optional header, data directories.
- Section table with raw and virtual addresses, sizes and flags.
- Imports and exports lists.
- Resources, relocations, TLS and debug data.
- Hex view and a disassembly view of the bytes you select.
- Address following: go from an RVA to the right place in the file.
- Packer signatures from a PEiD-style `SIG.txt` database.
- Editing of fields, adding imports, removing an overlay, unmapping a dumped image.
- Opens several files at once, so you can compare them.

## Install and set up

- Download from the official GitHub releases page of `hasherezade/pe-bear`.
- Windows builds come in several variants. The `vs13` build has no external dependencies. The `vs17` and `vs19` builds need the Visual C++ 2015-2022 redistributable.
- Linux builds need a matching Qt installed. macOS users build from source.
- Chocolatey, Scoop and WinGet packages are also listed by the project.
- Unzip into your analysis VM and pin it to the taskbar.

:::tip Pick the right build
If the program does not start in a fresh VM, try the `vs13` build first. It needs nothing extra.
:::

## The interface

::widget[pe-explorer]

| Pane | What it shows |
|---|---|
| Left tree | Open files and their parts (headers, sections) |
| Top tabs | One tab per structure: headers, sections, imports, exports, resources |
| Hex view | Raw bytes of the selected item |
| Disassembly | Code at the selected address |
| Info panel | Notes on the selected field |

The two address columns matter most:

- **Raw**: where the data sits in the file on disk (file offset).
- **Virtual**: where the data sits in memory after loading (RVA).

::diagram[offset-rva-va]

## Guided walkthrough

1. Open `trainer01.exe` in PE-bear (File menu or drag and drop).
2. Click the file header tab. Read Machine, NumberOfSections and TimeDateStamp.
3. Click the optional header tab. Note AddressOfEntryPoint and ImageBase.
4. Click the section headers tab. Write down each section's name, raw address, raw size, virtual address and virtual size.
5. Find which section contains the entry point RVA.
6. Click the imports tab. List the DLLs, then the functions under each DLL.
7. Look for exports. A normal EXE usually has none. A DLL normally has some.
8. Check the end of the file for an overlay (data after the last section).

## Example input and output

Real values from the MIHx01 build of `trainer01.exe`, read with a parsing script. PE-bear shows the same fields in its tabs:

```text
Machine            0x14C  (x86)
NumberOfSections   9
TimeDateStamp      0x6B2D4141
Characteristics    0x30E
Magic              0x10B  (PE32)
AddressOfEntryPoint 0x13E0
ImageBase          0x400000
SectionAlignment   0x1000
FileAlignment      0x200
Subsystem          3  (console)
```

```text
Name     VirtAddr  VirtSize  RawAddr  RawSize  Flags
.text    0x1000    0x6F84    0x400    0x7000   0x60000060
.data    0x8000    0x50      0x7400   0x200    0xC0000040
.rdata   0x9000    0xA78     0x7600   0xC00    0x40000040
.bss     0xC000    0xA74     0x0      0x0      0xC0000080
.idata   0xD000    0x678     0x9600   0x800    0xC0000040
.reloc   0x10000   0x428     0xA200   0x600    0x42000040
```

(Shortened: the build also has `.eh_fram`, `.CRT` and `.tls` sections, which MinGW adds.)

```text
ADVAPI32.dll  RegOpenKeyExW, RegCloseKey
KERNEL32.dll  GetTickCount, LoadLibraryA, GetProcAddress, VirtualProtect, ...
msvcrt.dll    puts, strcmp, printf family, malloc, ...
```

## Interpreting the results

::diagram[pe-anatomy]

:::beginner
- `0x14C` means a 32-bit x86 program.
- Subsystem 3 means a console program. Subsystem 2 would be a window (GUI) program.
- `.text` is code. `.rdata` is read-only data. `.data` is writable data.
:::

:::intermediate
- Entry point RVA `0x13E0` is between `0x1000` and `0x1000 + 0x6F84`, so it is in `.text`. Good.
- File offset of the entry point: `0x13E0 - 0x1000 + 0x400 = 0x7E0`.
- `.text` flags `0x60000060`: code, initialized data, execute, read. No write.
- `.bss` has raw size 0. It exists only in memory and is filled with zeros at load time.
- `RegOpenKeyExW` tells you the program reads the registry. Strings will tell you which key.
- `LoadLibraryA` plus `GetProcAddress` can mean runtime API lookup. Here they come from the MinGW runtime, so check the strings before you jump to conclusions.
:::

:::advanced
- Characteristics `0x30E` = `0x200` (debug stripped) + `0x100` (32-bit machine) + `0x8` (local symbols stripped) + `0x4` (line numbers stripped) + `0x2` (executable). No `0x2000`, so it is not a DLL.
- Section names longer than 8 bytes are cut. `.eh_frame` becomes `.eh_fram` in the section table.
- A section with flags that contain `0x80000000` (write) and `0x20000000` (execute) together is RWX. That is rare in normal programs and common in packers.
- A raw size far smaller than the virtual size in the first section, plus a tiny import table, is a classic packed layout.
:::

::diagram[section-permissions]

:::exam What to do fast
- Find the section of the entry point and convert its RVA to a file offset.
- Read section flags as R, W, X.
- List imported DLLs and group APIs by capability.
:::

## Common mistakes

- Mixing up raw address and virtual address.
- Forgetting that ImageBase is added to an RVA to get a VA.
- Calling a file malicious because it imports `GetProcAddress`. Many normal runtimes do.
- Editing fields in the original sample instead of a copy.

## Limitations

- PE-bear reads structure. It does not show behaviour.
- Its disassembly view is for quick looks. Use Ghidra or IDA for real code analysis.
- Packer signatures are PEiD-style and can be noisy.
- On a packed file, the import table shows the packer's imports, not the real program's.

## Related lessons

- PE overview
- The optional header
- PE sections
- RVA, VA and file offsets
- Imports and exports
- Resources, TLS and overlays
