---
id: resources-tls-overlays
title: Resources, TLS callbacks, debug info, certificates and overlays
track: static
order: 11
minutes: 55
summary: Walk the resource tree to find embedded payloads, spot TLS callbacks that run before the entry point, read PDB paths, judge certificates, find overlays, and weigh build metadata such as timestamps, the Rich header and version info.
prereqs: pe-sections, rva-va-offsets
concepts: resource, rt-rcdata, version-info, manifest, tls-callback, debug-directory, pdb-path, certificate, authenticode, overlay, timestamp, rich-header
tools: resource-hacker, pestudio, pe-bear, cff-explorer, die, x32dbg, hxd
labs: lab-triage-report
---

## In short

- **Resources** (`.rsrc`) form a three-level tree: **type**, **name or ID**, **language**. Payloads hide in `RT_RCDATA` and other types.
- **TLS callbacks** are functions the loader runs **before** the entry point.
- The **debug directory** often holds a **PDB path** that leaks build folders and project names.
- A **certificate** (Authenticode signature) says who signed the file. Signed is not the same as safe.
- An **overlay** is data after the last section. The loader ignores it, but the program can read it.
- **Timestamps, the Rich header and version info** describe the build. All can be faked, so compare them with each other.

## What it is

:::beginner
A program file can carry extra luggage besides code:

- **resources**: icons, pictures, text, and sometimes whole other files,
- **TLS callbacks**: little pieces of code that run even before the program's normal start,
- **debug info**: notes the compiler left, such as the folder where the program was built,
- **a signature**: like a seal from the company that made it,
- **an overlay**: extra bytes stuck on the end of the file.

Each of these can hold important clues.
:::

:::intermediate
Where each item is found:

| Item | Data directory | Typical location |
|---|---|---|
| Resources | 2 | `.rsrc` section |
| TLS | 9 | `.rdata` or `.tls` (callback array often in `.rdata`) |
| Debug | 6 | `.rdata` |
| Certificate | 4 | End of file, **file offset**, not mapped |
| Overlay | none | After the last section's raw data |
| Version info | inside resources | `RT_VERSION` |
| Manifest | inside resources | `RT_MANIFEST` |
| Rich header | none | Between the DOS stub and `PE\0\0` |
:::

:::advanced
Of these, only resources, TLS and debug data are mapped into memory as part of sections. The certificate and the overlay stay on disk only. The Rich header is mapped (it is in the header page) but never used by the loader. This decides how a program accesses each: resources through APIs (`FindResource`), the overlay by reading its own file, the certificate through the WinTrust or crypto APIs.
:::

## How it works: the resource tree

:::beginner
Resources are stored like folders:

1. first the **type** (icons, version info, raw data),
2. then the **name** or number of each item,
3. then the **language** (English, French and so on).

At the bottom is the actual data.
:::

:::intermediate
Common resource types (numeric IDs):

| ID | Name | Holds |
|---|---|---|
| 1 | RT_CURSOR | Cursor image |
| 2 | RT_BITMAP | Bitmap |
| 3 | RT_ICON | Icon image |
| 4 | RT_MENU | Menu |
| 5 | RT_DIALOG | Dialog layout |
| 6 | RT_STRING | String table (UTF-16LE) |
| 10 | RT_RCDATA | Raw application data, any bytes |
| 14 | RT_GROUP_ICON | Icon directory |
| 16 | RT_VERSION | Version information |
| 24 | RT_MANIFEST | XML application manifest |

Language IDs: `1033` (`0x409`) is English (United States), `0` is neutral. A language that does not match the rest of the program, or the claimed vendor, is a small clue about the author's system.

Tools:

- **Resource Hacker**: browse the tree, view icons, dialogs, strings and version info, and save any item to a file.
- **pestudio**: lists resources with their type, size, entropy and first bytes ("signature").
:::

:::advanced
On-disk structures. All offsets inside the tree are relative to the **start of the resource section**, except the final data pointer, which is an **RVA**.

`IMAGE_RESOURCE_DIRECTORY` (16 bytes), followed by entries:

| Offset | Size | Field |
|---|---|---|
| 0 | 4 | Characteristics |
| 4 | 4 | TimeDateStamp |
| 8 | 4 | Major/MinorVersion |
| 12 | 2 | NumberOfNamedEntries |
| 14 | 2 | NumberOfIdEntries |

`IMAGE_RESOURCE_DIRECTORY_ENTRY` (8 bytes):

- First dword: if the top bit is set, the low 31 bits are an offset to a UTF-16 name. Otherwise it is a numeric ID.
- Second dword: if the top bit is set, the low 31 bits are an offset to a **subdirectory**. Otherwise, an offset to a data entry.

`IMAGE_RESOURCE_DATA_ENTRY` (16 bytes): OffsetToData (**RVA**), Size, CodePage, Reserved.

Example entry in the root directory: `03 00 00 00 20 00 00 80`. ID 3 (`RT_ICON`), subdirectory at section start + `0x20`.

Worked example in `notes_sync.exe` (`.rsrc` at VirtualAddress `0x9000`, PointerToRawData `0x7400`):

- Path: type 10 (`RT_RCDATA`), ID 101 (`0x65`), language `0x409`.
- Data entry: OffsetToData `0x9A60`, Size `0x3800`.
- File offset = `0x9A60 - 0x9000 + 0x7400 = 0x7E60`.
- First bytes at `0x7E60`: `4D 5A 90 00`. An embedded PE of up to 14 KB.

If the first bytes were random-looking with entropy near 8, it would be an encrypted or compressed payload instead.
:::

::widget[hex-viewer]

## How it works: resources as payload carriers

:::beginner
Why hide a file in resources? Because the program can carry everything in one file. When it runs, it takes the hidden file out and saves or runs it. This is what a **dropper** does.
:::

:::intermediate
Imports that read resources:

| API | Role |
|---|---|
| `FindResourceA` | Find the item by type and name |
| `LoadResource` | Get a handle to it |
| `LockResource` | Get a pointer to the bytes |
| `SizeofResource` | Get its size |

Followed by `CreateFileA` + `WriteFile` (write to disk) or `VirtualAlloc` + copy (use in memory), the pattern suggests a dropper.

```asm
push    0Ah                ; lpType = RT_RCDATA (10)
push    65h                ; lpName = 101
push    0                  ; hModule = this file
call    ds:FindResourceA
```

Arguments are small numbers here. `MAKEINTRESOURCE(101)` is passed as the value `0x65`, which is why you see `push 65h`, not a string.
:::

:::advanced
Things to check in each suspicious resource:

- **First bytes**: `MZ`, `PK`, `%PDF`, or a script header.
- **Entropy**: near 8 means compressed or encrypted.
- **Size vs purpose**: a 400 KB "icon" is not an icon.
- **Type vs content**: a `RT_BITMAP` whose bytes do not start like a bitmap header.
- **Decoding**: find the code that runs after `LockResource`. A loop with `xor` over the returned pointer reveals the key.

The **manifest** (`RT_MANIFEST`, UTF-8 XML) is also informative. `requestedExecutionLevel level="requireAdministrator"` means Windows asks for admin rights at start. Most normal tools use `asInvoker`.
:::

## How it works: version information

:::beginner
Right click a program, Properties, Details tab. The company name, description and version shown there come from the `RT_VERSION` resource inside the file. Anyone can write anything there.
:::

:::intermediate
Fields in the version resource's string table:

| Field | Example |
|---|---|
| CompanyName | `MIH Example Tools` |
| FileDescription | `Invoice Viewer` |
| FileVersion | `2.4.1.0` |
| InternalName | `invoice_viewer` |
| OriginalFilename | `invoice_viewer.exe` |
| ProductName | `Invoice Viewer` |
| LegalCopyright | `(c) MIH Example Tools` |

Red flags:

- **OriginalFilename differs from the file name** in a way that suggests disguise (a file named `invoice.exe` whose OriginalFilename is `ncsvc_helper.exe`).
- CompanyName claims a large vendor but the file is unsigned.
- Version info copied from a well-known system program, combined with a non-system path.
:::

:::advanced
The version resource is a nested structure (`VS_VERSIONINFO` with a binary `VS_FIXEDFILEINFO` that starts with the signature `0xFEEF04BD`, then `StringFileInfo` and `VarFileInfo` blocks), all in UTF-16LE. So a wide strings pass shows its text even without a resource tool. The binary `FileVersion` in `VS_FIXEDFILEINFO` and the text `FileVersion` string can disagree, because they are written separately.
:::

## How it works: TLS callbacks

::diagram[loader-steps]

:::beginner
Normally a program starts at its entry point. But a program can register small functions called **TLS callbacks**. Windows runs them **first**, before the entry point. If you put a breakpoint at the entry point, these already ran.
:::

:::intermediate
TLS means thread-local storage: variables that each thread has its own copy of. The TLS directory describes them, and can list **callback functions** that Windows calls when a process or thread starts or ends.

Why analysts care:

- Code in a TLS callback runs before the debugger reaches the entry point.
- Malware uses this to run anti-debugging checks early, or to start the real work.
- Some legitimate runtimes use TLS callbacks too (some C++ and Rust programs).

How to spot it:

- Data directory 9 (TLS) is non-zero.
- pestudio and PE-bear list "TLS callbacks" with their addresses.
- IDA names them `TlsCallback_0`, `TlsCallback_1` in the exports or functions list.
- In x32dbg, enable breaking on TLS callbacks in the event settings.
:::

:::advanced
`IMAGE_TLS_DIRECTORY32` (24 bytes). Unlike most PE fields, these are **VAs**:

| Offset | Field |
|---|---|
| 0 | StartAddressOfRawData (VA) |
| 4 | EndAddressOfRawData (VA) |
| 8 | AddressOfIndex (VA) |
| 12 | AddressOfCallBacks (VA of a zero-terminated array of callback VAs) |
| 16 | SizeOfZeroFill |
| 20 | Characteristics |

Worked example (ImageBase `0x00400000`, `.rdata` shift `0x1000`, `.text` shift `0xC00`):

- AddressOfCallBacks = `0x00405D28` (VA). RVA `0x5D28`, file offset `0x4D28`.
- At `0x4D28`: `90 18 40 00 00 00 00 00`. One callback, VA `0x00401890`, then the zero terminator.
- Callback RVA `0x1890`, file offset `0x1890 - 0x1000 + 0x400 = 0xC90`.

A callback has the signature `void NTAPI cb(PVOID DllHandle, DWORD Reason, PVOID Reserved)`. `Reason` 1 (`DLL_PROCESS_ATTACH`) is the call before the entry point. Because the fields are VAs, they need base relocations, so a TLS callback list can also be changed at runtime by code that runs earlier, including an earlier callback.
:::

## How it works: debug directory and PDB paths

:::beginner
When a developer builds a program, the compiler can store the path of a debug file (a `.pdb`). That path often shows the developer's folder, project name or user name.
:::

:::intermediate
Data directory 6 points to an array of 28-byte `IMAGE_DEBUG_DIRECTORY` entries. In `invoice_viewer.exe`: RVA `0x5C30`, size `0x38` = 2 entries.

| Offset | Size | Field |
|---|---|---|
| 0 | 4 | Characteristics |
| 4 | 4 | TimeDateStamp |
| 8 | 4 | Major/MinorVersion |
| 12 | 4 | Type (2 = CODEVIEW) |
| 16 | 4 | SizeOfData |
| 20 | 4 | AddressOfRawData (RVA) |
| 24 | 4 | PointerToRawData (file offset) |

The CodeView data for a modern PDB begins with `RSDS`, then a 16-byte GUID, a 4-byte age, and the PDB path as a null-terminated string:

```text
RSDS  {GUID}  age=1  C:\build\invoice_viewer\Release\invoice_viewer.pdb
```
:::

:::advanced
What to learn from the path:

- **User names**: `C:\Users\<name>\source\repos\...`
- **Project names** and internal code names.
- **Build type**: `Release`, `Debug`, `x64`.
- **Toolchain**: paths from build servers, or from other compilers.
- **Language**: folder names in a particular language.

The GUID and age identify exactly one build. Two samples with the same PDB GUID come from the same build. PDB paths are useful for clustering samples and for YARA rules, but they are easy to edit or forge, and some authors plant misleading ones. The debug entry's own TimeDateStamp usually equals the COFF timestamp. A mismatch suggests editing.
:::

## How it works: certificates

:::beginner
A **digital signature** is like a wax seal. It says: "this company signed this file, and it has not changed since". It does not say the file is safe.
:::

:::intermediate
Authenticode facts:

- Data directory 4 (certificate table). Its first field is a **file offset**, not an RVA. The data is usually at the very end of the file and is not loaded into memory.
- Check it with the file's Properties (Digital Signatures tab), Sysinternals `sigcheck`, or pestudio.
- Possible results: not signed, signed and valid, signed but invalid (file changed after signing), signed with an expired or revoked certificate.

Why "signed" is not "safe":

- Attackers steal real code-signing certificates and sign malware with them.
- Some buy certificates under fake company names.
- Legitimate signed programs can be abused (a signed tool loading a malicious DLL from its folder).
- Process Explorer can show "Verified Signer" for running processes. Unsigned processes stand out, but signed ones still need checking.
:::

:::advanced
Structure: a `WIN_CERTIFICATE` header (`dwLength` 4 bytes, `wRevision` `0x0200`, `wCertificateType` `0x0002` for PKCS#7 signed data) followed by a DER-encoded PKCS#7 blob, which starts with `30 82` (a DER sequence with a 2-byte length).

The signed hash (Authenticode hash) skips the `CheckSum` field, the certificate directory entry and the certificate data. So data appended after signing, inside the certificate area, can leave the signature "valid" on older or misconfigured verification. Strict verification rejects such padding. A signature also has a timestamp from a timestamping authority. That countersigned time is much harder to fake than the COFF timestamp and is a useful anchor for "when was this built".
:::

## How it works: overlays

:::beginner
The loader only reads the parts listed in the section table. Anything stuck on after the last part is called an **overlay**. Windows ignores it, but the program can open its own file and read it.
:::

:::intermediate
Computing the overlay:

```text
end of sections = max over all sections of (PointerToRawData + SizeOfRawData)
overlay size    = file size - end of sections
```

`invoice_viewer.exe`: last section `.reloc` ends at `0x6400 + 0x400 = 0x6800`. The file size is `0x6800` (26,624 bytes). No overlay.

`notes_sync.exe`: sections end at `0xBA00`, file size `0x12600`. Overlay = `0x12600 - 0xBA00 = 0x6C00` bytes (27 KB).

Common overlay contents:

- installer archives (NSIS, Inno Setup and similar keep their data here),
- self-extracting archives,
- configuration blocks for malware builders,
- appended payloads,
- the certificate (which tools usually report separately).
:::

:::advanced
How a program reads its overlay: `GetModuleFileNameA` (find its own path), `CreateFileA` on that path, `SetFilePointer` to the end of sections or to `file size - N`, then `ReadFile`. A fixed-size trailer at the very end (for example the last 16 bytes holding an offset and a key) is a common builder design. When you see `GetModuleFileNameA` followed by `CreateFileA` with the same buffer, check the overlay.

Overlays survive many transformations: some packers do not compress them, and they are not part of any section hash. Copy the overlay to a separate file with a hex editor (select from the computed start to the end) and triage it on its own.
:::

::diagram[pe-anatomy]

## How it works: compile timestamps and the Rich header

:::beginner
A program has a "made on" date inside it. It can be useful, but it can also be a lie, because the author can set it to anything.
:::

:::intermediate
Timestamps you can compare:

| Location | Usually |
|---|---|
| COFF TimeDateStamp | Link time |
| Debug directory entries | Same as COFF |
| Export directory TimeDateStamp | Same as COFF, or 0 |
| Resource directory TimeDateStamp | Often 0 |
| Signature timestamp (countersignature) | Signing time, after the build |

If the COFF time is 2009 but the linker version is 14.38 (a 2023 toolset), the timestamp is fake. If the signing time is earlier than the build time, something is wrong.

Values that are not real dates:

- `0x2A425E19` (1992-06-19): old Delphi default.
- Hash-like values from reproducible builds (`/Brepro`).
- `0` or dates far in the future.
:::

:::advanced
The **Rich header** sits between the DOS stub and the PE signature in files linked by Microsoft linkers. It lists, for each tool that produced objects in the link, a **product ID**, a **build number** and a **count**. Microsoft has not documented it, but its layout is well understood:

```hex
00000080  4D 07 BB 5E 09 66 D5 0D 09 66 D5 0D 09 66 D5 0D  M..^.f...f...f..
00000090  70 E7 D1 0C 03 66 D5 0D 70 E7 D6 0C 0D 66 D5 0D  p....f..p....f..
...
000000B0  70 E7 D7 0C 08 66 D5 0D 52 69 63 68 09 66 D5 0D  p....f..Rich.f..
```

Decoding `invoice_viewer.exe`:

- `Rich` at `0xB8`, followed by the key `0x0DD56609`.
- Everything before `Rich` is XORed with the key.
- First dword `0x5EBB074D` XOR `0x0DD56609` = `0x536E6144` = `DanS` (start marker). The next three dwords decode to 0 (padding).
- First entry at `0x90`: `0x0CD1E770` XOR key = `0x01048179`. Product ID `0x0104`, build `0x8179` (33145). Count `0x0DD56603` XOR key = `0x0A` = 10 objects.

Uses: tools translate product IDs and builds into compiler versions, which helps cluster samples built with the same environment. The key is a checksum over the DOS header and the entries, so a hand-edited Rich header often has a key that does not match. Its absence in a file that otherwise looks MSVC-built suggests it was removed. A Rich header that claims tools inconsistent with the rest of the file (for example a Visual Basic 6 entry in a file whose code looks like modern C++) suggests it was copied from another file to mislead attribution.
:::

## In memory and in the CPU

:::beginner
Resources and TLS data are loaded into memory with the program. The overlay and the signature are not.
:::

:::intermediate
In x32dbg, a TLS callback breakpoint stops inside your image before the entry breakpoint, with the call stack showing `ntdll` as the caller. Resources appear in memory at ImageBase + the resource RVA, and `LockResource` returns a pointer into that region.
:::

:::advanced
`LockResource` does not copy anything: it returns a pointer inside the mapped `.rsrc` section, which is read-only. Code that decrypts a resource must first copy it into writable memory (a `VirtualAlloc` or heap buffer). Following that copy and the decode loop is the reliable way to recover the payload: break when the loop finishes and dump the buffer.
:::

## In code and in assembly

Compute the overlay and check resource data the way a triage tool does.

```c-run
#include <stdio.h>

struct Sec { char *name; unsigned int rawptr; unsigned int rawsize; };

unsigned int end_of_sections(struct Sec *s, int n) {
    unsigned int end = 0;
    int i;
    for (i = 0; i < n; i++) {
        unsigned int e = s[i].rawptr + s[i].rawsize;
        if (e > end) end = e;
    }
    return end;
}

int main(void) {
    struct Sec invoice[5] = {
        {".text", 0x400, 0x3C00}, {".rdata", 0x4000, 0x1E00}, {".data", 0x5E00, 0x400},
        {".rsrc", 0x6200, 0x200}, {".reloc", 0x6400, 0x400}
    };
    unsigned int file_size = 0x6800;
    unsigned int end = end_of_sections(invoice, 5);
    unsigned char res_start[4] = {0x4D, 0x5A, 0x90, 0x00};

    printf("end of sections 0x%X, file size 0x%X\n", end, file_size);
    if (file_size > end) printf("overlay of 0x%X bytes\n", file_size - end);
    else printf("no overlay\n");

    file_size = 0x12600; end = 0xBA00;   /* notes_sync.exe */
    printf("notes_sync overlay: 0x%X bytes\n", file_size - end);

    if (res_start[0] == 'M' && res_start[1] == 'Z') {
        printf("RT_RCDATA 101 starts with MZ: embedded PE\n");
    }
    return 0;
}
```

## How to observe it

:::beginner
- Resource Hacker: open the file, expand each folder, look at icons, version info and RCDATA items.
- pestudio: check the "resources", "tls-callbacks", "debug", "certificate" and "overlay" indicators.
:::

:::intermediate
- DIE: shows an overlay and its entropy, and often recognises installer overlays.
- PE-bear: "Resources", "TLS" and "Debug" tabs show raw structures.
- File Properties: Details tab (version info), Digital Signatures tab.
:::

:::advanced
- Dump every RT_RCDATA and unknown-type resource to a file and run `file`, hashing and entropy on each.
- Compare all timestamps in one table in your log.
- Check that each TLS callback address falls inside an executable section.
:::

## Interpreting what you see

| Observation | Interpretation | Next step |
|---|---|---|
| RT_RCDATA starting with `MZ` | Embedded PE, likely dropper | Extract, hash, triage it |
| High-entropy resource + resource APIs + `VirtualAlloc` | Encrypted payload loaded in memory | Find the decode loop |
| TLS directory with callbacks | Code before the entry point | Break on TLS callbacks |
| PDB path with a user name | Build environment clue | Record it, use for clustering |
| Signed by an unexpected company | Possibly stolen certificate | Check the certificate details and validity |
| Overlay with high entropy | Appended payload or installer data | Identify the format, carve it |
| COFF time far from linker era | Faked timestamp | Prefer signature time if present |
| `requireAdministrator` manifest | Wants admin rights | Note it for dynamic analysis (UAC prompt) |

## Common mistakes

:::mistake "Signed means trustworthy"
A valid signature proves who signed the file and that it was not changed afterwards. Stolen and fraudulently bought certificates are common. Judge the behaviour, not the seal.
:::

:::beginner
- Trusting the Details tab of the Properties window.
- Putting the first breakpoint at the entry point and missing TLS callbacks.
:::

:::intermediate
- Treating the certificate directory value as an RVA.
- Forgetting that resource tree offsets are relative to the section, while data entries use RVAs.
:::

:::advanced
- Believing a PDB path or Rich header for attribution without other evidence.
- Missing an overlay because a tool hid it behind the certificate.
:::

## How it connects

- Embedded files and carving: `file-identification`.
- RVA conversion for resource data and TLS: `rva-va-offsets`.
- Entropy of resources and overlays: `entropy-and-packing`.
- Debugger events for TLS callbacks: `breakpoints`, `debugger-fundamentals`.
- Droppers and attribution in reports: `malware-types`, `attack-mapping-reporting`.

:::exam Exam speed
Five quick looks: Resource Hacker for RCDATA, the TLS line in pestudio, the PDB path, the overlay size in DIE, and the version info. A flag or a second program is often hidden in exactly one of them.
:::

## You should now be able to

- Navigate the resource tree by type, name and language, and convert a data entry RVA to a file offset.
- Recognise resource-based droppers from resource APIs and payload first bytes.
- Locate TLS callbacks from the TLS directory, convert their VAs, and explain why they run before the entry point.
- Extract and interpret a PDB path from the debug directory.
- Explain what a valid, invalid or missing signature means, and why signed is not safe.
- Compute an overlay's start and size, and compare build timestamps, the Rich header and version info for consistency.
