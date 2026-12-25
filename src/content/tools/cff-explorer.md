---
id: cff-explorer
name: CFF Explorer (Explorer Suite)
category: static
platform: Windows
license: Freeware
website: https://ntcore.com/explorer-suite/
summary: A PE viewer and editor that lets you read and change header fields, sections, imports and resources, including .NET structures.
lessons: pe-overview, pe-optional-header, pe-sections, rva-va-offsets, imports-exports, resources-tls-overlays
labs: lab-pe-headers, lab-dll-flip, lab-rva
---

## Purpose

CFF Explorer shows the PE format as a tree of named fields, and lets you **edit** them.

- Read every header field with its meaning.
- Change a field (for example the DLL flag) and save a copy.
- Look inside imports, exports, resources and .NET metadata.

It is part of the Explorer Suite, a free set of tools by NTCore. The free suite has not changed in many years, but it is still widely used for header edits.

:::beginner
PE-bear is a magnifying glass. CFF Explorer is a magnifying glass with a pencil. You can read the label and also rewrite it.
:::

## Main capabilities

From the official feature list:

- Full support for PE32 and PE64.
- Description and editing of special fields, including .NET fields.
- View and change .NET internal structures.
- Resource editor, with .NET resource support.
- Hex editor.
- Import adder.
- PE rebuilder: realigner, IT binder, relocation remover, strong name signature remover, image base changer.
- PE integrity checks.
- Dependency walker.
- Quick disassembler for x86, x64 and MSIL.
- Name unmangler, scripting language, extension support.
- Process viewer, driver viewer, PE and memory dumper (other suite tools).

## Install and set up

- Download only from the official page `https://ntcore.com/explorer-suite/`.
- Two downloads are offered: the full Explorer Suite installer (recommended) and a stand-alone x86 CFF Explorer zip. The page lists SHA1 and SHA256 values for both. Check them.
- The suite is available for x86 and x64 Windows.
- Install inside your analysis VM.

:::warn Edits change the file
CFF Explorer writes your changes when you save. Always work on a copy and keep the original sample hash in your notes.
:::

## The interface

::widget[pe-explorer]

| Tree item | What it shows |
|---|---|
| File: name | Hashes, size, file type |
| Dos Header | `e_magic`, `e_lfanew` and other DOS fields |
| Nt Headers > File Header | Machine, NumberOfSections, TimeDateStamp, Characteristics |
| Nt Headers > Optional Header | Entry point, ImageBase, alignments, subsystem, DLL characteristics |
| Data Directories | RVA and size of imports, exports, resources and more |
| Section Headers | Name, virtual and raw address and size, characteristics |
| Import Directory | DLLs, then functions per DLL |
| Resource Directory | Icons, dialogs, version info, binary data |
| Address Converter | Convert between file offset, RVA and VA |
| Hex Editor | Raw bytes |

Click a field value to edit it. Bit fields such as Characteristics open a dialog with one checkbox per flag.

## Guided walkthrough

Goal: read the headers of `mih-sample-07.dll`, and make a test copy that Windows treats as an EXE.

1. Copy `mih-sample-07.dll` to `mih-sample-07-test.exe`.
2. Open the copy in CFF Explorer.
3. Click **Nt Headers > File Header**. Read Machine (`014C` for x86) and Characteristics.
4. Click the Characteristics value. In the dialog, find the flag for "File is a DLL" (`0x2000`).
5. Untick it and click OK.
6. Click **Optional Header**. Check AddressOfEntryPoint is not zero. An EXE needs an entry point.
7. Click **Address Converter**. Enter the entry point RVA and read the file offset.
8. Save the file (File > Save).
9. Hash the copy and note both hashes.
10. Only then, inside the isolated VM and with monitoring tools running, test the copy.

## Example input and output

Illustrative output (simulated, shortened) of the File Header before and after the change:

```text
Member                 Offset    Size   Value
Machine                00000084  Word   014C
NumberOfSections       00000086  Word   0005
TimeDateStamp          00000088  Dword  6B2D4141
Characteristics        00000096  Word   2102     (before)
Characteristics        00000096  Word   0102     (after)
```

Illustrative output (simulated) of the Address Converter:

```text
VA        00401530
RVA       00001530
Offset    00000930
```

## Interpreting the results

::diagram[offset-rva-va]

:::beginner
- Characteristics is a set of on/off switches packed into one number.
- `0x2000` is the "this is a DLL" switch. Removing it makes Windows load the file as a program.
- The other switches stay the same.
:::

:::intermediate
- `0x2102` = `0x2000` (DLL) + `0x100` (32-bit machine) + `0x2` (executable image).
- After the change: `0x0102`. Only one bit changed.
- Address conversion: VA `0x401530` minus ImageBase `0x400000` gives RVA `0x1530`. If `.text` starts at RVA `0x1000` and raw offset `0x400`, the file offset is `0x1530 - 0x1000 + 0x400 = 0x930`.
- The field offset column (`00000096` here) tells you where to make the same change by hand in HxD.
:::

:::advanced
- A DLL turned into an EXE starts at the DLL's entry point as if it were a program entry point. That code expects the arguments of a DLL load, so it may crash or behave differently. Use `rundll32.exe name.dll,ExportName` when the DLL has exports you want to call.
- DllCharacteristics (in the optional header) is a different field. `0x40` there means the image can be relocated (ASLR). Do not confuse it with Characteristics.
- For .NET files, CFF Explorer shows the CLR header, metadata streams and tables. Use dnSpy or ILSpy to read the code itself.
- After editing headers, a signed file loses its valid signature. That is expected for a test copy.
:::

::diagram[pe-anatomy]

:::exam What to do fast
- Flip the DLL bit on a copy, save, and confirm the new Characteristics value.
- Convert an RVA to a file offset with the Address Converter and check it by hand.
:::

## Common mistakes

- Editing the original sample.
- Changing DllCharacteristics instead of Characteristics.
- Flipping the DLL flag on a DLL whose entry point is zero, then wondering why nothing runs.
- Forgetting to save before closing.

## Limitations

- The free suite is old and no longer updated. Very new PE features may not be decoded.
- No behaviour analysis.
- The quick disassembler is basic. Use IDA, Ghidra or x32dbg for real code work.
- Windows only.

## Related lessons

- PE overview
- The optional header
- PE sections
- RVA, VA and file offsets
- Imports and exports
- Resources, TLS and overlays
