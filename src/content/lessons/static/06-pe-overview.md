---
id: pe-overview
title: The PE format, DOS header and COFF header
track: static
order: 6
minutes: 45
summary: Walk a real PE header byte by byte, from MZ through e_lfanew and the PE signature to every field of the COFF file header, and decode its Characteristics flags.
prereqs: file-identification, endianness
concepts: pe-format, dos-header, dos-stub, rich-header, nt-headers, coff-header, machine, timestamp, characteristics, little-endian
tools: pe-bear, cff-explorer, pestudio, hxd, die
labs: lab-pe-headers, lab-dll-flip
---

## In short

- **PE** (Portable Executable) is the file format of Windows programs: EXE, DLL, SYS, SCR, OCX, CPL and more.
- Every PE starts with a 64-byte **DOS header** (`MZ`). Its field `e_lfanew` at offset `0x3C` gives the offset of the **PE signature** `PE\0\0`.
- Right after the signature comes the 20-byte **COFF file header**: Machine, NumberOfSections, TimeDateStamp, PointerToSymbolTable, NumberOfSymbols, SizeOfOptionalHeader, Characteristics.
- Then the **optional header** (next lesson) and the **section table**.
- All multi-byte values are **little-endian**: the bytes `4C 01` mean `0x014C`.

## What it is

:::beginner
A PE file is like a parcel with a delivery form on top.

- The form (the **headers**) tells Windows: which CPU this is for, how many parts it has, where to put each part in memory, and where to start.
- The parts (the **sections**) hold the code, the data and the pictures.

The loader reads the form first. If the form is wrong, the program will not start.
:::

:::intermediate
The layout of a PE file, from offset 0:

| Part | Size | Starts at |
|---|---|---|
| DOS header (`IMAGE_DOS_HEADER`) | 64 bytes | `0x00` |
| DOS stub (+ Rich header, if any) | varies | `0x40` |
| PE signature `PE\0\0` | 4 bytes | `e_lfanew` |
| COFF file header (`IMAGE_FILE_HEADER`) | 20 bytes | `e_lfanew + 4` |
| Optional header (`IMAGE_OPTIONAL_HEADER`) | `SizeOfOptionalHeader` (0xE0 for PE32) | `e_lfanew + 0x18` |
| Section table | 40 bytes per section | after the optional header |
| Padding to `SizeOfHeaders` | varies | |
| Section data (`.text`, `.rdata`, ...) | varies | each section's `PointerToRawData` |
| Overlay (optional) | varies | after the last section |

The signature, COFF header and optional header together are called the **NT headers** (`IMAGE_NT_HEADERS`).
:::

:::advanced
File types that are PE:

| Extension | What it is | How to tell from the header |
|---|---|---|
| `.exe` | Program | `IMAGE_FILE_DLL` (0x2000) not set |
| `.dll` | Library | `IMAGE_FILE_DLL` set |
| `.sys` | Kernel driver | Subsystem = 1 (native) in the optional header |
| `.scr` | Screensaver | An EXE with another extension |
| `.ocx` | ActiveX control | A DLL, usually exporting `DllRegisterServer` |
| `.cpl` | Control panel item | A DLL exporting `CPlApplet` |
| `.efi` | UEFI application | Subsystem 10 to 13 |

So the extension is only a hint. The headers say what the file is.
:::

::diagram[pe-anatomy]

## Why it exists

:::beginner
Windows needs one standard way to describe programs. Then one loader can start any program from any compiler.
:::

:::intermediate
History in short:

- **MS-DOS** programs used the `MZ` format, named after the initials of Mark Zbikowski, one of the MS-DOS developers.
- Unix systems used **COFF** (Common Object File Format) for compiled code.
- **Windows NT 3.1** (1993) introduced PE: a COFF-style header with Windows extensions, placed behind an `MZ` header.
- The `MZ` header was kept so that running a Windows program in MS-DOS would print a polite message instead of crashing.
- PE32+ (for 64-bit) is the same design with wider fields.
:::

:::advanced
Because of that history, the first 64 bytes of every PE are a complete DOS header, and only two fields still matter on modern Windows: `e_magic` and `e_lfanew`. Everything else in the DOS header is ignored by the Windows loader. That is why malware and packers sometimes hide data in unused DOS header fields, and why tools that validate those fields can be confused while the file still runs.
:::

## How it works: the DOS header and stub

Our example file is `invoice_viewer.exe`, a harmless 32-bit program used throughout this track. Its first 64 bytes:

```hex
00000000  4D 5A 90 00 03 00 00 00 04 00 00 00 FF FF 00 00  MZ..............
00000010  B8 00 00 00 00 00 00 00 40 00 00 00 00 00 00 00  ........@.......
00000020  00 00 00 00 00 00 00 00 00 00 00 00 00 00 00 00  ................
00000030  00 00 00 00 00 00 00 00 00 00 00 00 F0 00 00 00  ................
```

:::beginner
Two things matter:

- Offset `0x00`: `4D 5A` = `MZ`. This says "I am an executable".
- Offset `0x3C`: `F0 00 00 00`. This says "the real Windows header starts at offset `0xF0`".

Everything else here is old MS-DOS information.
:::

:::intermediate
The fields of `IMAGE_DOS_HEADER` (all 2 bytes except where shown):

| Offset | Field | Value here | Meaning |
|---|---|---|---|
| 0x00 | `e_magic` | `0x5A4D` | `MZ`, checked by the loader |
| 0x02 | `e_cblp` | `0x0090` | Bytes on last DOS page (DOS only) |
| 0x04 | `e_cp` | `0x0003` | DOS pages in file (DOS only) |
| 0x08 | `e_cparhdr` | `0x0004` | Header size in 16-byte paragraphs: 4 x 16 = 0x40 |
| 0x0C | `e_maxalloc` | `0xFFFF` | DOS memory request (DOS only) |
| 0x10 | `e_sp` | `0x00B8` | DOS initial stack pointer |
| 0x18 | `e_lfarlc` | `0x0040` | Offset of DOS relocation table |
| 0x3C | `e_lfanew` (4 bytes) | `0x000000F0` | **Offset of the PE signature** |

Read `e_lfanew` in little-endian: bytes `F0 00 00 00` give `0x000000F0`.
:::

:::advanced
The **DOS stub** follows at `0x40`:

```hex
00000040  0E 1F BA 0E 00 B4 09 CD 21 B8 01 4C CD 21 54 68  ........!..L.!Th
00000050  69 73 20 70 72 6F 67 72 61 6D 20 63 61 6E 6E 6F  is program canno
00000060  74 20 62 65 20 72 75 6E 20 69 6E 20 44 4F 53 20  t be run in DOS
00000070  6D 6F 64 65 2E 0D 0D 0A 24 00 00 00 00 00 00 00  mode....$.......
```

It is a tiny 16-bit program:

```asm
push cs          ; 0E
pop  ds          ; 1F
mov  dx, 0Eh     ; BA 0E 00     message is at 0x40 + 0x0E = 0x4E
mov  ah, 9       ; B4 09        DOS "print string" (ends at '$')
int  21h         ; CD 21
mov  ax, 4C01h   ; B8 01 4C     DOS "exit" with code 1
int  21h         ; CD 21
```

Between the stub and the PE signature, MSVC-linked files carry the **Rich header** (here `0x80` to `0xBF`). It ends with the text `Rich` followed by a 4-byte XOR key, and records which compiler and linker versions built the object files. It is covered in resources-tls-overlays.
:::

::widget[hex-viewer]

## How it works: the PE signature and COFF header

The NT headers start at `0xF0`:

```hex
000000F0  50 45 00 00 4C 01 05 00 A1 C2 40 67 00 00 00 00  PE..L.....@g....
00000100  00 00 00 00 E0 00 02 01 0B 01 0E 26 00 3C 00 00  ...........&.<..
```

:::beginner
- `50 45 00 00` = `PE` and two zero bytes. This is the PE signature.
- The next 20 bytes are the **file header**. It says which CPU, how many sections, and when the file was built.
:::

:::intermediate
Byte-by-byte walk of the COFF file header, which starts at `0xF4` (= `e_lfanew + 4`):

| File offset | Offset in header | Size | Field | Bytes | Value |
|---|---|---|---|---|---|
| 0xF4 | 0 | 2 | Machine | `4C 01` | `0x014C` (Intel 386, 32-bit) |
| 0xF6 | 2 | 2 | NumberOfSections | `05 00` | 5 |
| 0xF8 | 4 | 4 | TimeDateStamp | `A1 C2 40 67` | `0x6740C2A1` |
| 0xFC | 8 | 4 | PointerToSymbolTable | `00 00 00 00` | 0 |
| 0x100 | 12 | 4 | NumberOfSymbols | `00 00 00 00` | 0 |
| 0x104 | 16 | 2 | SizeOfOptionalHeader | `E0 00` | `0xE0` = 224 |
| 0x106 | 18 | 2 | Characteristics | `02 01` | `0x0102` |

Field meanings:

- **Machine**: the CPU type. `0x014C` = x86 (32-bit). `0x8664` = x64. `0xAA64` = ARM64.
- **NumberOfSections**: how many 40-byte entries the section table has. Here 5.
- **TimeDateStamp**: seconds since 1 January 1970 UTC. `0x6740C2A1` = 1,732,297,377 seconds = **2024-11-22 17:42:57 UTC**. It is set by the linker and easy to fake.
- **PointerToSymbolTable** and **NumberOfSymbols**: COFF debug symbols. Normally 0 in executables, because debug info lives in a separate PDB file.
- **SizeOfOptionalHeader**: `0xE0` for PE32, `0xF0` for PE32+. The section table starts at optional header + this value.
- **Characteristics**: a set of flags, decoded below.
:::

:::advanced
Useful absolute offsets, all relative to `e_lfanew` (written `nt` below):

| Item | Offset | Here |
|---|---|---|
| Signature | `nt + 0x00` | 0xF0 |
| Machine | `nt + 0x04` | 0xF4 |
| NumberOfSections | `nt + 0x06` | 0xF6 |
| TimeDateStamp | `nt + 0x08` | 0xF8 |
| SizeOfOptionalHeader | `nt + 0x14` | 0x104 |
| Characteristics | `nt + 0x16` | 0x106 |
| Optional header | `nt + 0x18` | 0x108 |
| Section table | `nt + 0x18 + SizeOfOptionalHeader` | 0x108 + 0xE0 = 0x1E8 |

Do not assume the section table is at a fixed place. Always add `SizeOfOptionalHeader`. Some crafted files use an unusual value here and tools that hard-code `0xE0` read garbage.

A `TimeDateStamp` of exactly `0x2A425E19` (1992-06-19 22:22:17 UTC) is a well-known constant written by old Borland Delphi linkers, not a real build date. Modern MSVC builds with the `/Brepro` option store a hash in this field instead of a time. Very old or future dates are signs of a faked or deterministic value.
:::

::widget[pe-explorer]

## How it works: Characteristics flags

:::beginner
`Characteristics` is a list of yes/no switches packed into one number. Each switch is one bit.

The two you must know:

- `0x0002`: "this file can be run" (executable image).
- `0x2000`: "this file is a DLL".
:::

:::intermediate
All flags of the COFF Characteristics field:

| Value | Name | Meaning |
|---|---|---|
| 0x0001 | RELOCS_STRIPPED | No base relocations, must load at its preferred base |
| 0x0002 | EXECUTABLE_IMAGE | Valid image that can run |
| 0x0004 | LINE_NUMS_STRIPPED | Old COFF line numbers removed (deprecated) |
| 0x0008 | LOCAL_SYMS_STRIPPED | Old COFF local symbols removed (deprecated) |
| 0x0010 | AGGRESSIVE_WS_TRIM | Obsolete |
| 0x0020 | LARGE_ADDRESS_AWARE | Can use addresses above 2 GB |
| 0x0080 | BYTES_REVERSED_LO | Deprecated |
| 0x0100 | 32BIT_MACHINE | 32-bit word machine |
| 0x0200 | DEBUG_STRIPPED | Debug info removed from the file |
| 0x0400 | REMOVABLE_RUN_FROM_SWAP | Copy to swap if run from removable media |
| 0x0800 | NET_RUN_FROM_SWAP | Copy to swap if run from network |
| 0x1000 | SYSTEM | System file |
| 0x2000 | DLL | The image is a DLL |
| 0x4000 | UP_SYSTEM_ONLY | Single-processor machines only |
| 0x8000 | BYTES_REVERSED_HI | Deprecated |

Decoding `0x0102`:

```text
0x0102 = 0x0100 + 0x0002
       = 32BIT_MACHINE + EXECUTABLE_IMAGE
       = a normal 32-bit EXE
```

Common values:

| Value | Breakdown | Typical file |
|---|---|---|
| `0x0102` | 32BIT + EXEC | Modern 32-bit EXE |
| `0x2102` | DLL + 32BIT + EXEC | Modern 32-bit DLL |
| `0x010F` | 32BIT + LOCAL_SYMS + LINE_NUMS + EXEC + RELOCS_STRIPPED | Older 32-bit EXE without relocations |
| `0x0022` | LARGE_ADDRESS_AWARE + EXEC | 64-bit EXE |
| `0x2022` | DLL + LARGE_ADDRESS_AWARE + EXEC | 64-bit DLL |
:::

:::advanced
To decode any value, split it into hex digits and look up each digit's bits:

```text
0x210E
  digit 2 (x 0x1000): 0x2000          DLL
  digit 1 (x 0x100):  0x0100          32BIT_MACHINE
  digit 0 (x 0x10):   nothing
  digit E (x 0x1):    0x8 + 0x4 + 0x2 LOCAL_SYMS, LINE_NUMS, EXECUTABLE
  => 32-bit DLL with relocations kept
```

**The DLL flag in practice.** The loader treats a file as a DLL because of `0x2000`, not because of its name. Analysts sometimes clear this bit in a **copy** of a DLL to make Windows start it like an EXE, which runs its entry point (`DllMain`) as if it were a program entry. In our file, the 2-byte field is at offset `0x106`. For a DLL with `0x2102` the bytes are `02 21`. Changing the second byte from `21` to `01` gives `0x0102`. This works only if the DLL's entry point does something useful when called like that, and it is done only in the lab. The lab-dll-flip lab practises it.
:::

## In memory and in the CPU

::diagram[loader-steps]

:::beginner
When Windows loads the program, the whole header block is copied to the very start of the program's memory. In a debugger, the program's first bytes in memory are `MZ`.
:::

:::intermediate
At the image base (for example `0x00400000`):

- `0x00400000` holds `4D 5A`.
- `0x0040003C` holds `e_lfanew` = `0xF0`.
- `0x004000F0` holds `PE\0\0`.

Headers are mapped read-only. Many programs read their own headers at runtime, for example to find their own sections.
:::

:::advanced
The loader checks, among other things:

- `e_magic == 0x5A4D` and the 4 bytes at `e_lfanew` equal `0x00004550` (`PE\0\0` read as a little-endian dword).
- `Machine` matches the system (a 32-bit image runs on 64-bit Windows under WOW64).
- `NumberOfSections` and `SizeOfOptionalHeader` are consistent with the file.

It does **not** use the DOS fields between `0x02` and `0x3B`, the stub, or the Rich header.
:::

## In code and in assembly

Parse a PE header from bytes. The buffer below holds the exact bytes from the dump above at their offsets.

```c-run
#include <stdio.h>

unsigned char file[0x110];

unsigned int read16(int off) {
    return file[off] | (file[off + 1] << 8);
}

unsigned int read32(int off) {
    return file[off] | (file[off + 1] << 8) | (file[off + 2] << 16) | ((unsigned int)file[off + 3] << 24);
}

void put(int off, unsigned char *bytes, int n) {
    int i;
    for (i = 0; i < n; i++) file[off + i] = bytes[i];
}

int main(void) {
    unsigned char mz[] = {0x4D, 0x5A};
    unsigned char lfanew[] = {0xF0, 0x00, 0x00, 0x00};
    unsigned char nt[] = {0x50, 0x45, 0x00, 0x00, 0x4C, 0x01, 0x05, 0x00,
                          0xA1, 0xC2, 0x40, 0x67, 0x00, 0x00, 0x00, 0x00,
                          0x00, 0x00, 0x00, 0x00, 0xE0, 0x00, 0x02, 0x01};
    unsigned int e_lfanew, ch;

    put(0x00, mz, 2);
    put(0x3C, lfanew, 4);
    put(0xF0, nt, 24);

    if (read16(0) != 0x5A4D) { puts("no MZ"); return 1; }
    e_lfanew = read32(0x3C);
    printf("e_lfanew      = 0x%X\n", e_lfanew);
    if (read32(e_lfanew) != 0x00004550) { puts("no PE signature"); return 1; }

    printf("Machine       = 0x%04X\n", read16(e_lfanew + 4));
    printf("Sections      = %u\n", read16(e_lfanew + 6));
    printf("TimeDateStamp = 0x%08X\n", read32(e_lfanew + 8));
    printf("SizeOfOptHdr  = 0x%X\n", read16(e_lfanew + 0x14));
    ch = read16(e_lfanew + 0x16);
    printf("Characteristics = 0x%04X\n", ch);
    printf("  executable: %s\n", (ch & 0x0002) ? "yes" : "no");
    printf("  32-bit:     %s\n", (ch & 0x0100) ? "yes" : "no");
    printf("  DLL:        %s\n", (ch & 0x2000) ? "yes" : "no");
    return 0;
}
```

:::intermediate
In disassembly, code that walks a PE header in memory looks like this:

```asm
mov     eax, [ebp+base]
cmp     word ptr [eax], 5A4Dh          ; e_magic
jnz     short bad
mov     ecx, [eax+3Ch]                 ; e_lfanew
add     ecx, eax                       ; ecx = NT headers
cmp     dword ptr [ecx], 4550h         ; 'PE\0\0'
jnz     short bad
movzx   edx, word ptr [ecx+6]          ; NumberOfSections
```
:::

:::advanced
Seeing `[reg+3Ch]` followed by a check against `4550h` means the code parses a PE. Legitimate uses: runtime libraries, loaders, protectors. Suspicious uses: a program that parses a PE it has just decoded, which suggests it loads or injects that PE manually. Note the offsets used after this point (`+78h` for the export directory in PE32, `+80h` for the import directory) to learn what the code is looking for.
:::

## How to observe it

:::beginner
- Open the file in PE-bear or CFF Explorer.
- Click "DOS Header", then "File Header". Compare the values with the hex.
:::

:::intermediate
- In HxD, go to offset `0x3C`, read 4 bytes, jump to that offset, and check for `PE`.
- In pestudio, the "file-header" view decodes Machine, timestamp and Characteristics.
- DIE shows the compile time and whether it is an EXE or DLL in its main window.
:::

:::advanced
- Cross-check `NumberOfSections` with the number of section headers you can see.
- Compare the COFF timestamp with timestamps in the debug directory and export directory. Mismatches suggest editing.
- Watch for `e_lfanew` values that are very large, point past the file end, or point into the DOS header itself. These are malformed or deliberately tricky files.
:::

## Interpreting what you see

| Observation | Interpretation |
|---|---|
| Machine `0x014C` | 32-bit x86, use x32dbg |
| Machine `0x8664` | 64-bit, use x64dbg |
| Characteristics has `0x2000` | DLL, look for exports and DllMain |
| `0x0001` set (relocs stripped) | Cannot be rebased, loads at its ImageBase |
| Timestamp `0x2A425E19` | Delphi default, not a real date |
| Timestamp in the future or near 1970 | Faked or deterministic build |
| No Rich header in an MSVC-looking file | Removed or built with another linker |

## Common mistakes

:::mistake "e_lfanew is the size of the DOS header"
`e_lfanew` is a file **offset** to the PE signature. The DOS header itself is always 64 bytes. The gap between them holds the stub and the Rich header.
:::

:::beginner
- Reading bytes left to right as one number. `4C 01` is `0x014C`.
- Looking for `PE` at a fixed offset.
:::

:::intermediate
- Forgetting the 4-byte signature when computing the COFF header position.
- Trusting the timestamp as the real compile time.
:::

:::advanced
- Assuming `SizeOfOptionalHeader` is always `0xE0`.
- Deciding EXE or DLL from the extension rather than from bit `0x2000`.
:::

## How it connects

- The optional header follows directly: `pe-optional-header`.
- The section table at `0x1E8` is decoded in `pe-sections`.
- How the loader uses these headers is in `loading-an-image`.
- Little-endian reading is practised in `endianness`.
- Rich header, debug timestamps and version info: `resources-tls-overlays`.

:::exam Exam speed
Memorise the chain: offset `0x3C` gives `e_lfanew`, `e_lfanew` gives `PE\0\0`, +4 Machine, +6 sections, +8 timestamp, +0x16 Characteristics, +0x18 optional header. With that you can read any header in a plain hex editor.
:::

## You should now be able to

- Find `e_magic` and `e_lfanew` in a hex dump and follow `e_lfanew` to `PE\0\0`.
- Explain what the DOS stub does and why it exists.
- Read every COFF file header field from raw bytes, including little-endian values.
- Convert a TimeDateStamp to a date and judge whether it is plausible.
- Decode a Characteristics value into its flags, including `0x0102`, `0x2102` and `0x0022`.
- Compute where the optional header and the section table start.
