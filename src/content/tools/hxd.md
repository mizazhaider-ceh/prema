---
id: hxd
name: HxD
category: static
platform: Windows
license: Freeware (free for private and commercial use)
website: https://mh-nexus.de/en/hxd/
summary: A fast hex editor for reading and changing the raw bytes of any file, disk or process memory.
lessons: bits-bytes-hex, text-encodings, endianness, file-identification, pe-overview, exceptions-and-patching
labs: lab-hex-ascii, lab-magic-bytes, lab-dll-flip, lab-patch-jump
---

## Purpose

HxD shows a file exactly as it is stored: one byte at a time.

- No tool "interprets" the file for you. You see the truth.
- You use it to check magic bytes, find strings, read header fields and make small patches.
- It is often the first and the last tool in a static triage.

:::beginner
A text editor shows letters. A hex editor shows the numbers behind the letters.
Think of it as an X-ray of a file. You see every bone, even the ones the file tries to hide.
:::

## Main capabilities

- Hex view with an ASCII (text) column next to it.
- Search for text, hex bytes and numbers.
- Go to any offset.
- Edit bytes in place and save.
- Data inspector: shows the bytes under the cursor as integers, floats, dates and more.
- Checksum generator: CRC, MD5, SHA-1, SHA-512 and others.
- Raw disk editor and main memory (RAM) editor.
- Bookmarks: `Ctrl+Shift+0` to `Ctrl+Shift+9` set a bookmark.
- Statistics window: how often each byte value appears.
- File compare.

## Install and set up

- Download only from the official page: `https://mh-nexus.de/en/hxd/`.
- Two editions exist: **installable** and **portable**. The portable edition is easiest in an analysis VM.
- Version 2.5.0.0 (February 2021) is the newest listed release. It lists Windows XP up to Windows 10.
- Install it inside your analysis VM, then take a clean snapshot.

:::tip Settings worth changing
- Keep 16 bytes per row. Offsets then end in `0` at every line start, which makes counting easy.
- Use a monospace font that clearly shows `0` and `O`.
:::

:::warn Opening is safe, saving is not
Opening a sample in HxD does not run it. Saving changes writes to disk. Always patch a **copy**, never the original sample.
:::

## The interface

::widget[hex-viewer]

| Area | What it shows |
|---|---|
| Offset column | Position of the first byte in the row (hex) |
| Hex area | 16 bytes per row as two hex digits each |
| Text area | The same bytes as characters, `.` for non-printable |
| Data inspector | The bytes at the cursor as int8 to int64, float, date and more |
| Status bar | Current offset, selection length, overwrite or insert mode |

Useful keys:

- `Ctrl+F`: find (text, hex values, integers).
- `Ctrl+G`: go to an offset.
- `Ctrl+Shift+0` to `9`: set a bookmark.
- `Insert`: switch between overwrite and insert mode.

:::mistake Insert mode breaks executables
In insert mode, typing adds new bytes and shifts everything after them. Every offset in the PE header is now wrong. For patches, stay in **overwrite** mode.
:::

## Guided walkthrough

The example file is `trainer01.exe`, a harmless MIHx01 practice program.

1. Copy `trainer01.exe` to a working folder. Keep the original untouched.
2. Open the copy in HxD (drag and drop works).
3. Look at offset `0x00`. The first two bytes should be `4D 5A`, the text `MZ`.
4. Read the dword at offset `0x3C`. This is `e_lfanew`, the offset of the PE header.
5. Press `Ctrl+G`, type the value you read, and jump there. You should see `50 45 00 00`, the text `PE\0\0`.
6. Press `Ctrl+F`, choose text, and search for `MIH{`.
7. Search again for `Software`, but this time as UTF-16 (Unicode) text. Wide strings have a `00` after each letter.
8. Select a range and open the checksum tool to hash only that range.

::diagram[pe-anatomy]

## Example input and output

Real bytes from the MIHx01 build of `trainer01.exe`, laid out the way HxD shows them (produced with a script, not copied from HxD, shortened to the interesting rows):

```text
Offset(h) 00 01 02 03 04 05 06 07 08 09 0A 0B 0C 0D 0E 0F
00000000  4D 5A 90 00 03 00 00 00 04 00 00 00 FF FF 00 00  MZ..............
00000010  B8 00 00 00 00 00 00 00 40 00 00 00 00 00 00 00  ........@.......
00000020  00 00 00 00 00 00 00 00 00 00 00 00 00 00 00 00  ................
00000030  00 00 00 00 00 00 00 00 00 00 00 00 80 00 00 00  ................
```

```text
Offset(h) 00 01 02 03 04 05 06 07 08 09 0A 0B 0C 0D 0E 0F
00000080  50 45 00 00 4C 01 09 00 41 41 2D 6B 00 00 00 00  PE..L...AA-k....
```

```text
00007650  65 61 64 79 00 00 00 00 53 00 6F 00 66 00 74 00  eady....S.o.f.t.
00007660  77 00 61 00 72 00 65 00 5C 00 4D 00 49 00 48 00  w.a.r.e.\.M.I.H.
00007690  2D 73 65 73 61 6D 65 00 43 6F 72 72 65 63 74 21  -sesame.Correct!
000076A0  20 4D 49 48 7B 73 74 61 74 69 63 5F 73 74 72 69   MIH{static_stri
```

## Interpreting the results

:::beginner
- `MZ` at the start means "this is a Windows program or DLL".
- `PE` a little further on confirms it.
- Text with dots between letters (`S.o.f.t`) is wide text. Each letter uses two bytes.
:::

:::intermediate
- Offset `0x3C` holds `80 00 00 00`. In little-endian that is `0x00000080`. So the PE header is at `0x80`.
- At `0x84`: `4C 01` is the Machine field, `0x014C`, which means x86 (32-bit).
- At `0x86`: `09 00` means 9 sections.
- At `0x88`: `41 41 2D 6B` is the timestamp `0x6B2D4141`.
- At `0x7698` the flag text is plain ASCII, ended by `00`.
- At `0x7658` a UTF-16LE string starts: `Software\MIHx01\...`.
:::

:::advanced
- The bytes from `0x40` to `0x7F` are the DOS stub. A real stub prints "This program cannot be run in DOS mode". Missing or odd stubs can hint at a custom builder.
- On some compilers a "Rich" header sits between the DOS stub and `PE`. HxD shows it as noise. Tools such as PE-bear decode it.
- To flip a DLL into an EXE for testing, you change bit `0x2000` (IMAGE_FILE_DLL) in the Characteristics word of the file header. That word is at PE offset + `0x16`. HxD is a direct way to make that one-byte change on a copy.
:::

::widget[endianness-lab]

:::exam What to do fast
- Confirm `MZ` and `PE` in under a minute.
- Read `e_lfanew`, Machine and NumberOfSections by hand.
- Patch one byte on a copy, save, and check the size did not change.
:::

## Common mistakes

- Editing the original sample instead of a copy.
- Using insert mode and shifting the whole file.
- Reading a multi-byte number in the wrong byte order. x86 files are little-endian.
- Searching only ASCII text and missing UTF-16 strings.
- Treating "no readable text" as "nothing here". Packed or encoded data also looks like noise.

## Limitations

- HxD does not parse the PE format for you. Use PE-bear or CFF Explorer for named fields.
- It does not disassemble code. A patch needs the right opcode, which you find in a debugger or disassembler.
- The structure view was announced but is not part of the listed releases.
- Windows only.

## Related lessons

- Bits, bytes and hex
- Text encodings
- Endianness
- File identification
- PE overview
- Exceptions and patching
