---
id: file-identification
title: Identifying a file by its content
track: static
order: 2
minutes: 30
summary: Identify a file's real type from its magic bytes, spot extension tricks, and find files hidden inside other files.
prereqs: static-methodology, bits-bytes-hex
concepts: magic-bytes, file-signature, extension, double-extension, carving, embedded-file, hex, pe-format
tools: hxd, die, hashing
labs: lab-magic-bytes
---

## In short

- A file's type is decided by its **bytes**, not by its name.
- Most formats start with fixed bytes called **magic bytes** (a file signature).
- Windows picks a program by the **extension**. The Linux `file` command reads the **content**.
- Renaming a file changes nothing inside it.
- You can find files hidden inside other files by searching for magic bytes. This is called **carving**.

## What it is

:::beginner
Think of a book cover. Anyone can put a new title on the cover. The pages inside stay the same.

- The **file name and extension** are the cover. Easy to change.
- The **bytes** are the pages. They show what the file really is.
- Many file types begin with a fixed "hello" pattern. For example, every Windows program begins with the letters `MZ`.
:::

:::intermediate
Magic bytes are a short, fixed sequence at a known offset, usually offset 0.

| Format | Magic bytes (hex) | As text |
|---|---|---|
| Windows PE (EXE, DLL, SYS) | `4D 5A` | `MZ` |
| ELF (Linux program) | `7F 45 4C 46` | `.ELF` |
| PNG image | `89 50 4E 47 0D 0A 1A 0A` | `.PNG....` |
| JPEG image | `FF D8 FF` | |
| GIF image | `47 49 46 38 37 61` or `47 49 46 38 39 61` | `GIF87a`, `GIF89a` |
| BMP image | `42 4D` | `BM` |
| PDF document | `25 50 44 46 2D` | `%PDF-` |
| ZIP (also DOCX, XLSX, JAR, APK) | `50 4B 03 04` | `PK..` |
| RAR archive v4 | `52 61 72 21 1A 07 00` | `Rar!...` |
| RAR archive v5 | `52 61 72 21 1A 07 01 00` | `Rar!....` |
| 7-Zip archive | `37 7A BC AF 27 1C` | `7z....` |
| OLE compound file (DOC, XLS, MSI) | `D0 CF 11 E0 A1 B1 1A E1` | |
| Java class | `CA FE BA BE` | |
| GZIP | `1F 8B` | |
:::

:::advanced
Magic bytes are a convention of each format, not a rule of the operating system.

- Some formats have the signature at offset 0 (PE, PNG, ZIP).
- Some have it elsewhere. An ISO 9660 disc image has `CD001` at offset `0x8001`.
- Some have more than one valid signature. A ZIP can also start with `50 4B 05 06` (an empty archive) or `50 4B 07 08` (a spanned archive).
- Plain text formats (scripts, CSV, batch files, HTA) have **no magic bytes**. Tools guess from the characters used.
- Some formats are containers. DOCX, XLSX, JAR and APK are all ZIP files with a specific internal layout. The magic bytes say "ZIP". The file names inside (`[Content_Types].xml`, `META-INF/MANIFEST.MF`, `AndroidManifest.xml`) say which kind.
- `MZ` alone does not prove a valid PE. A real PE also has a valid `e_lfanew` at offset `0x3C` that points to the bytes `50 45 00 00` (`PE\0\0`). The pe-overview lesson walks through this.
:::

::widget[magic-bytes]

## Why it exists

:::beginner
Programs need to know what they are opening.

- An image viewer checks the first bytes to be sure the file is a PNG.
- A program loader checks for `MZ` before trying to run a file.
:::

:::intermediate
Two systems decide "what kind of file is this", and they disagree.

| System | Decides by | Example |
|---|---|---|
| Windows Explorer and the shell | Extension | `report.pdf` opens in the PDF reader, `report.exe` runs |
| Linux `file` command (libmagic) | Content | `file report.pdf` prints `PE32 executable` if the bytes say so |
| Windows loader (`CreateProcess`) | Content | It runs a PE even if it is named `report.txt`, when started directly |

Attackers use the gap between what the user *sees* (name, icon, extension) and what the system *does* (run the content).
:::

:::advanced
Detail on the Windows side:

- Explorer maps the extension to a handler through the registry (`HKCR\.pdf` points to a ProgID, which points to the program).
- `CreateProcess` accepts a PE with any extension. A program that calls it directly can start `notes.txt` if the bytes are a PE.
- Typing a name in `cmd.exe` is different: for extensions that are not in the `PATHEXT` list, `cmd` hands the file to its registered handler, just like Explorer.
- The `rundll32.exe` loader runs exports from a DLL with any extension too, for example `rundll32 data.dat,Start`.

So an extension tells you about **how the user was tricked**, and the content tells you **what the file is**.
:::

## How it works: reading the first bytes

::diagram[bits-bytes]

:::beginner
Open the file in a hex editor such as HxD.

- The left column is the offset (the position in the file).
- The middle shows each byte in hex.
- The right shows the same bytes as text. Unprintable bytes show as dots.

Look at the first two bytes. `4D 5A` means `MZ`. That file is a Windows program.
:::

:::intermediate
Commands that show the first bytes:

```text
# Linux
xxd -l 16 sample.bin
file sample.bin

# Windows PowerShell
Format-Hex -Path .\sample.bin | Select-Object -First 1
```

Example output for a file named `holiday_photo.jpg`:

```hex
00000000  4D 5A 90 00 03 00 00 00 04 00 00 00 FF FF 00 00  MZ..............
00000010  B8 00 00 00 00 00 00 00 40 00 00 00 00 00 00 00  ........@.......
```

It starts with `MZ`, not `FF D8 FF`. It is a Windows program wearing a photo name.

```text
$ file holiday_photo.jpg
holiday_photo.jpg: PE32 executable (GUI) Intel 80386, for MS Windows
```
:::

:::advanced
Detect It Easy (DIE) goes further than the magic bytes:

- It parses the PE header and reports CPU, subsystem, EXE or DLL.
- It matches signatures for compilers, linkers, packers and installers ("Microsoft Visual C/C++", "UPX", "Inno Setup", ".NET").
- It shows entropy per section.

Remember that signature tools can be fooled. A packer signature can be removed or faked. Treat a DIE result as a strong hint, then confirm with headers and section data.
:::

::widget[hex-viewer]

## How it works: extension tricks

:::beginner
Three common tricks:

- **Hidden extensions.** Windows hides known extensions by default. `invoice.pdf.exe` shows as `invoice.pdf`.
- **Fake icons.** A program can carry a PDF icon. The icon is just a picture inside the file.
- **Wrong extension.** A program named `.jpg` will not run by double-click, but another program can still run it.
:::

:::intermediate
**Double extensions.** The real extension is the last one.

| Shown in Explorer (extensions hidden) | Real name | What happens on double-click |
|---|---|---|
| `invoice.pdf` | `invoice.pdf.exe` | Runs a program |
| `scan_0012.docx` | `scan_0012.docx.scr` | Runs a program (screensaver files are PE files) |
| `photo.jpg` | `photo.jpg.lnk` | Follows a shortcut, which can start any command |

Extensions that run code on Windows include: `.exe`, `.scr`, `.com`, `.pif`, `.cpl`, `.dll` (via rundll32), `.msi`, `.bat`, `.cmd`, `.ps1`, `.vbs`, `.js`, `.hta`, `.lnk`.

Analyst habit: turn on "File name extensions" in Explorer inside your VM, and always read the full name in the command line with `dir`.
:::

:::advanced
**Right-to-left override.** The Unicode character U+202E makes the text after it display right to left.

- Real name: `photo_` + U+202E + `gpj.exe`
- Displayed: `photo_exe.jpg`

The file is still a `.exe`. Detection: list names in a tool that shows raw code points, or look for the bytes `E2 80 AE` (UTF-8) or `2E 20` (UTF-16LE, low byte first) in archive listings and email attachment names.

**Polyglots.** A file can be valid in two formats at once. A ZIP reader finds its central directory at the *end* of the file, while an image reader looks at the *start*. So a GIF with a ZIP appended opens in both. The magic bytes at offset 0 only tell you the first format.
:::

## How it works: embedded files and carving

:::beginner
One file can hide another file inside it.

- A program can carry a second program inside.
- A document can carry a picture or a program.

To find them, search the file for magic bytes. If you see `MZ` in the middle of a file, there may be a hidden program there.
:::

:::intermediate
Carving by hand with a hex editor:

1. Search for the hex bytes `4D 5A` (or the text `This program cannot be run in DOS mode`).
2. At a hit, read the 4 bytes at hit + `0x3C`. That is `e_lfanew`, little-endian.
3. Go to hit + `e_lfanew`. You should see `50 45 00 00`.
4. If yes, a PE starts at the hit. Select from the hit to the end of that PE and save it as a new file.

Worked example. A search in `notes_sync.exe` finds `MZ` at offset `0x8A40`.

- Bytes at `0x8A40 + 0x3C = 0x8A7C`: `E8 00 00 00`, so `e_lfanew = 0xE8`.
- Bytes at `0x8A40 + 0xE8 = 0x8B28`: `50 45 00 00`. Confirmed.
- An embedded PE starts at offset `0x8A40`.

Where to find its size: the end of its last section (the pe-sections lesson shows how to compute it).
:::

:::advanced
Notes for real carving:

- `MZ` appears by chance in random or compressed data roughly once every 65,536 byte positions. Always confirm with the `PE\0\0` check.
- Many carving tools (binwalk, foremost and similar) work this way: signature at the start, structure or footer for the end. JPEG ends with `FF D9`, PNG ends with the `IEND` chunk, ZIP ends with its end-of-central-directory record (`50 4B 05 06`).
- If nothing is found but the file has a large high-entropy region, the embedded file is probably compressed or encrypted. Carving will not work until it is decoded. Note the offset and size, and find the decode routine in code or watch the memory at runtime.
- An embedded PE often sits in a **resource** (RT_RCDATA) or in the **overlay** (after the last section). Those are covered in the resources lesson.
:::

## In memory and in the CPU

:::beginner
Magic bytes stay in memory too.

- When Windows loads a program, the header (with `MZ`) is copied to the start of the program's memory.
- A debugger shows `MZ` at the program's base address.
:::

:::intermediate
In a debugger such as x32dbg, open the memory map. The first page of each loaded module starts with `4D 5A`. That is how memory forensics tools find modules, including hidden ones: they scan memory for `MZ` followed by a valid `PE\0\0`.
:::

:::advanced
Some malware erases the `MZ` and `PE` signatures of code it has placed in memory, so that scanners miss it. A memory region that is executable, not backed by a file, and has a structure that looks like PE headers with zeroed signatures is a strong sign of in-memory loading. You see this in dynamic analysis, but you recognise it because you know the static layout.
:::

## In code and in assembly

A tiny C program that identifies formats by their first bytes. Run it and add your own entry.

```c-run
#include <stdio.h>
#include <string.h>

struct Sig {
    char *name;
    unsigned char bytes[8];
    int len;
};

struct Sig sigs[] = {
    { "PE (MZ)", {0x4D, 0x5A}, 2 },
    { "ELF",     {0x7F, 0x45, 0x4C, 0x46}, 4 },
    { "PNG",     {0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A}, 8 },
    { "JPEG",    {0xFF, 0xD8, 0xFF}, 3 },
    { "PDF",     {0x25, 0x50, 0x44, 0x46}, 4 },
    { "ZIP",     {0x50, 0x4B, 0x03, 0x04}, 4 },
    { "OLE",     {0xD0, 0xCF, 0x11, 0xE0}, 4 }
};

char *identify(unsigned char *data, int size) {
    int i;
    for (i = 0; i < 7; i++) {
        if (size >= sigs[i].len && memcmp(data, sigs[i].bytes, sigs[i].len) == 0) {
            return sigs[i].name;
        }
    }
    return "unknown";
}

int main(void) {
    unsigned char photo[]  = {0x4D, 0x5A, 0x90, 0x00, 0x03, 0x00};
    unsigned char report[] = {0x50, 0x4B, 0x03, 0x04, 0x14, 0x00};
    unsigned char text[]   = {0x48, 0x65, 0x6C, 0x6C, 0x6F, 0x21};

    printf("holiday_photo.jpg -> %s\n", identify(photo, 6));
    printf("report.docx       -> %s\n", identify(report, 6));
    printf("readme.txt        -> %s\n", identify(text, 6));
    return 0;
}
```

:::intermediate
Real programs do the same check. The Windows loader checks the value `0x5A4D` at offset 0. Because x86 is little-endian, the bytes `4D 5A` read as a 16-bit number give `0x5A4D`. In disassembly you often see:

```asm
cmp     word ptr [eax], 5A4Dh      ; 'MZ'
jnz     not_pe
mov     ecx, [eax+3Ch]             ; e_lfanew
cmp     dword ptr [eax+ecx], 4550h ; 'PE\0\0'
jnz     not_pe
```

When you see the constants `5A4Dh` and `4550h` together in a sample, that code is parsing a PE. That is normal in loaders and also common in code that maps a PE by itself in memory.
:::

## How to observe it

:::beginner
- Open the file in HxD and read the first bytes.
- Compare them with the table above.
:::

:::intermediate
- `file sample.bin` on Linux.
- DIE: drag the file in. Read "File type", "Compiler", "Linker" and "Packer" lines.
- PowerShell: `Format-Hex`.
- Check the size too. A "photo" of 4 KB that says `MZ` is very suspicious.
:::

:::advanced
- Scan the whole file for embedded signatures, not only offset 0.
- Check the end of the file. Data after the last PE section is an overlay and may hold another file.
- For containers (ZIP, OLE), list the internal entries. A DOCX that contains `word/vbaProject.bin` holds macros. An OLE file with a `Macros` or `VBA` storage does too.
:::

## Interpreting what you see

| You see | Likely meaning | Next step |
|---|---|---|
| `MZ` and valid `PE\0\0` | Windows PE | Read headers (pe-overview) |
| `MZ` but no valid `PE\0\0` | Corrupt, old DOS program, or a decoy | Check `e_lfanew`, look for a second `MZ` |
| `PK\x03\x04` with a `.docx` name | Normal Office file | List entries, look for macros |
| `PK\x03\x04` with a `.jpg` name | Archive disguised as an image | List entries |
| No magic, readable text | Script or config | Read it as text, look for encoded blocks |
| High entropy, no magic | Encrypted or compressed blob | Find the code that decodes it |

## Common mistakes

:::mistake "Changing the extension converts the file"
Renaming `file.docx` to `file.pdf` does not make it a PDF. The bytes still start with `50 4B 03 04`. The PDF reader will show an error. The magic bytes, and the hash, are unchanged.
:::

:::beginner
- Trusting the icon.
- Forgetting that extensions are hidden by default.
:::

:::intermediate
- Reading `MZ` and stopping. Confirm `PE\0\0` at `e_lfanew`.
- Treating `PK` files as harmless archives. Office documents and Java programs are ZIPs.
:::

:::advanced
- Byte order mistakes: the 16-bit value of `4D 5A` is `0x5A4D`, not `0x4D5A`.
- Ignoring the end of the file. Polyglots and overlays put the second format there.
:::

## How it connects

- Next, hashing (`hashing`) gives the file a unique ID that does not depend on its name.
- The `MZ` header leads into the PE format (`pe-overview`).
- Embedded files return in resources and overlays (`resources-tls-overlays`).
- Text encodings for the right-hand column of the hex view are in `text-encodings`.

:::exam Exam speed
Open every sample in a hex editor first. Two seconds tell you PE or not, and DIE tells you native or .NET. That decides your whole plan.
:::

## You should now be able to

- Name the magic bytes of PE, ELF, PNG, JPEG, GIF, BMP, PDF, ZIP, RAR, 7z and OLE files.
- Explain why Windows Explorer and the `file` command can disagree about a file.
- Spot a double extension or a right-to-left override name.
- Confirm a PE by following `e_lfanew` at offset `0x3C` to `PE\0\0`.
- Carve an embedded PE from a larger file with a hex editor.
- Explain why renaming a file changes neither its type nor its hash.
