---
id: rva-va-offsets
title: File offsets, RVAs and VAs
track: static
order: 9
minutes: 45
summary: Convert any address between file offset, RVA and VA using the section table, including ASLR-moved debugger addresses, so you can find in the file exactly the bytes you saw in a tool.
prereqs: pe-sections, virtual-memory
concepts: file-offset, rva, va, image-base, section-alignment, file-alignment, aslr, relocation, patching
tools: pe-bear, cff-explorer, hxd, x32dbg, ida-free, ghidra
labs: lab-rva
---

## In short

- **File offset**: position of a byte in the file on disk.
- **RVA** (relative virtual address): position of that byte in memory, counted from the start of the loaded image.
- **VA** (virtual address): the real memory address. **VA = ImageBase + RVA.**
- To go between RVA and file offset, find the section that contains the address, then: **offset = RVA - VirtualAddress + PointerToRawData**.
- ASLR changes the base, so it changes VAs. It never changes RVAs or file offsets.

## What it is

:::beginner
Think of a book and a bookshelf.

- **File offset**: the page number in the printed book.
- **RVA**: the position on the shelf, counted from the left end of the shelf.
- **VA**: the full address: which room, which shelf, which position.

The book (file) is printed tightly. On the shelf (memory), each chapter starts on a new board, so there are gaps. That is why the numbers differ.
:::

:::intermediate
Three numbers for the same byte, using `invoice_viewer.exe` (ImageBase `0x00400000`):

| What | Value | Where you see it |
|---|---|---|
| File offset | `0x8B0` | Hex editor (HxD), strings tool output |
| RVA | `0x14B0` | PE header fields (AddressOfEntryPoint), data directories |
| VA | `0x004014B0` | Disassembler (IDA, Ghidra), debugger without ASLR |

All three point to the first byte of the entry point code.
:::

:::advanced
Where each kind of address appears in the PE format itself:

| Kind | Fields |
|---|---|
| File offset | `e_lfanew`, `PointerToRawData`, the certificate directory "RVA", debug directory `PointerToRawData` |
| RVA | `AddressOfEntryPoint`, section `VirtualAddress`, all other data directories, import and export table pointers, resource data entries |
| VA | `ImageBase`, the TLS directory fields (including `AddressOfCallBacks`), absolute addresses inside code (`push offset ...`), load config pointers |

VAs stored inside the file assume ImageBase. When the image moves, the loader fixes them with the base relocation table.
:::

::diagram[offset-rva-va]

## Why it exists

:::beginner
Memory works in pages of 4 KB. The file does not need such big gaps, so it is stored tightly to save space. So the same section starts at a different number in the file and in memory.
:::

:::intermediate
The difference comes from the two alignments in the optional header:

- **FileAlignment** (`0x200`): sections in the file start at multiples of 512 bytes.
- **SectionAlignment** (`0x1000`): sections in memory start at multiples of 4096 bytes.

Each section has its own shift between file and memory. That is why you always need to know **which section** an address is in.
:::

:::advanced
Inside one section, file and memory are a straight copy, so the shift is constant:

```text
shift(section) = VirtualAddress - PointerToRawData
.text:   0x1000 - 0x400  = 0xC00
.rdata:  0x5000 - 0x4000 = 0x1000
.data:   0x7000 - 0x5E00 = 0x1200
.rsrc:   0x8000 - 0x6200 = 0x1E00
.reloc:  0x9000 - 0x6400 = 0x2C00
```

So RVA = offset + shift, and offset = RVA - shift, as long as the address really lies in that section's raw data.
:::

## How it works: the formulas

Section table of `invoice_viewer.exe`, ImageBase `0x00400000`:

| Name | VirtualAddress | VirtualSize | PointerToRawData | SizeOfRawData |
|---|---|---|---|---|
| .text | 0x1000 | 0x3A2C | 0x0400 | 0x3C00 |
| .rdata | 0x5000 | 0x1D5E | 0x4000 | 0x1E00 |
| .data | 0x7000 | 0x0F1C | 0x5E00 | 0x0400 |
| .rsrc | 0x8000 | 0x01E0 | 0x6200 | 0x0200 |
| .reloc | 0x9000 | 0x0318 | 0x6400 | 0x0400 |

:::beginner
Three rules:

1. **VA to RVA**: subtract the ImageBase. `RVA = VA - ImageBase`.
2. **RVA to VA**: add the ImageBase. `VA = ImageBase + RVA`.
3. **RVA to file offset**: find the section, then `offset = RVA - VirtualAddress + PointerToRawData`.

The reverse of rule 3: **file offset to RVA**: find the section by its raw range, then `RVA = offset - PointerToRawData + VirtualAddress`.
:::

:::intermediate
Finding the section:

- For an **RVA**: the section where `VirtualAddress <= RVA < VirtualAddress + VirtualSize`.
- For a **file offset**: the section where `PointerToRawData <= offset < PointerToRawData + SizeOfRawData`.

Then one more check for RVA to offset: the RVA must also be below `VirtualAddress + SizeOfRawData`. If it is not, the byte only exists in memory (zero-filled) and has **no file offset**.

Special case: an RVA below `SizeOfHeaders` (here `0x400`) is in the headers, and its file offset equals the RVA.
:::

:::advanced
Precise rules that tools follow:

- Use VirtualSize for the memory range, but if VirtualSize is 0, use SizeOfRawData.
- Use SizeOfRawData for the file range. The part of a section between `VirtualAddress + SizeOfRawData` and `VirtualAddress + VirtualSize` is zero-filled at load time.
- Bytes between `VirtualAddress + VirtualSize` and the next aligned section start belong to no section. They are mapped as part of the last page, or not at all, and should not be referenced.
- If SectionAlignment is below the page size, RVA equals file offset everywhere.
:::

::widget[address-converter]

## How it works: worked examples

:::beginner
**Example 1. Where is the entry point in the file?**

- AddressOfEntryPoint (RVA) = `0x14B0`.
- `.text` covers RVA `0x1000` to `0x4A2C`. `0x14B0` is inside, so the section is `.text`.
- offset = `0x14B0 - 0x1000 + 0x400`
- `0x14B0 - 0x1000 = 0x4B0`
- `0x4B0 + 0x400 = 0x8B0`

**Answer: file offset `0x8B0`.** And the VA is `0x400000 + 0x14B0 = 0x004014B0`.

Check backwards: offset `0x8B0` is in `.text` raw range `0x400` to `0x4000`. RVA = `0x8B0 - 0x400 + 0x1000 = 0x14B0`. Same.
:::

:::intermediate
**Example 2. A string seen in IDA at VA `0x00405D34`. Where is it in the file?**

- RVA = `0x405D34 - 0x400000 = 0x5D34`.
- `.rdata` covers `0x5000` to `0x6D5E`. `0x5D34` is inside.
- offset = `0x5D34 - 0x5000 + 0x4000 = 0xD34 + 0x4000 = 0x4D34`.

**Answer: `0x4D34`**, which matches the offset the strings tool printed for `http://update.example.com/feed`.

**Example 3. The import directory RVA is `0x6A2C`. Where do the import descriptors start in the file?**

- `.rdata` again (`0x5000 <= 0x6A2C < 0x6D5E`).
- offset = `0x6A2C - 0x5000 + 0x4000 = 0x1A2C + 0x4000 = 0x5A2C`.

**Answer: `0x5A2C`.** VA = `0x00406A2C`.

**Example 4. A strings tool reports a string at file offset `0x2210`. What address do you jump to in IDA?**

- `.text` raw range is `0x400` to `0x4000`. `0x2210` is inside.
- RVA = `0x2210 - 0x400 + 0x1000 = 0x1E10 + 0x1000 = 0x2E10`.
- VA = `0x400000 + 0x2E10 = 0x00402E10`.

**Answer: press G in IDA and type `402E10`.** A string inside `.text` is unusual. It could be data the compiler placed in the code section, or a stack-string immediate.
:::

:::advanced
**Example 5. A global variable at VA `0x00407A10`. What is its file offset?**

- RVA = `0x7A10`. `.data` covers RVA `0x7000` to `0x7F1C`, so the section is `.data`.
- But `.data` has only `0x400` raw bytes. They cover RVA `0x7000` to `0x73FF`.
- `0x7A10` is beyond `0x7400`.

**Answer: no file offset.** The variable is in the zero-filled part. Its initial value is 0 and it is set at runtime. Searching the file for its value is pointless. Watch it in the debugger instead.

**Example 6. A header field.** RVA `0x100` is below SizeOfHeaders `0x400`, so the offset is `0x100`. This is inside the COFF header (`NumberOfSymbols` at `0x100`).

**Example 7. Converting the debug directory.** RVA `0x5C30` (from data directory 6) is in `.rdata`. Offset = `0x5C30 - 0x5000 + 0x4000 = 0x4C30`. The 28-byte debug entry there contains its own `PointerToRawData`, which is already a file offset. No conversion needed for that one.
:::

## How it works: ASLR and debugger addresses

::diagram[aslr-rebase]

:::beginner
With ASLR, Windows picks a different starting address each time (or each boot). So the debugger shows different addresses than IDA.

The trick: the **distance from the start** (the RVA) never changes. Subtract the real start, add the IDA start.
:::

:::intermediate
**Example 8. You find an interesting `jne` in x32dbg at `0x00A31F27`. You want to patch it in the file.**

1. Find the real base. In x32dbg, open the Memory Map (or Symbols tab): `invoice_viewer.exe` starts at `0x00A30000`.
2. RVA = `0x00A31F27 - 0x00A30000 = 0x1F27`.
3. Section: `.text` (`0x1000 <= 0x1F27 < 0x4A2C`).
4. offset = `0x1F27 - 0x1000 + 0x400 = 0xF27 + 0x400 = 0x1327`.
5. In IDA (base `0x400000`) the same instruction is at `0x00401F27`.

Open a **copy** in HxD, go to `0x1327`. If the bytes are `75 0E` (`jne +0x0E`), changing `75` to `EB` makes it an unconditional `jmp +0x0E`. Save, hash the patched copy, and note both hashes.

Shortcut for 32-bit images: ASLR bases are multiples of 64 KB (`0x10000`). So when the RVA is below `0x10000`, the **last four hex digits** of the debugger address are the RVA. `0x00A3`**`1F27`** gives RVA `0x1F27`. For larger images, read the base from the Memory Map.
:::

:::advanced
What ASLR changes and what it does not:

| Value | Changes with ASLR? |
|---|---|
| File offset | Never |
| RVA | Never |
| VA of code and data | Yes, by `delta = actual base - ImageBase` |
| Absolute addresses inside code | Yes, rewritten by the loader using `.reloc` |
| ImageBase field in the file | No, but the in-memory copy of the header is updated to the actual base |

Example of a relocation. Code at RVA `0x1A20` contains `push 405D34h` (bytes `68 34 5D 40 00`). The `.reloc` table lists RVA `0x1A21` (the immediate, one byte after the opcode) as a 32-bit `HIGHLOW` fix-up. With base `0x00A30000`, delta = `0x00A30000 - 0x00400000 = 0x00630000`. The loader rewrites the immediate to `0x405D34 + 0x630000 = 0x00A35D34`. In the debugger you see `push 0A35D34h`. In the file it is still `34 5D 40 00`.

So when you patch a file, never write a debugger VA into it. Write the ImageBase-based VA, or the relative displacement the instruction uses.

x64dbg and x32dbg can also show RVAs directly (right click, Copy, RVA), and IDA can rebase its database to match the debugger (Edit, Segments, Rebase program).
:::

## In memory and in the CPU

:::beginner
The CPU only knows VAs. RVAs and file offsets are for humans and tools.
:::

:::intermediate
Most 32-bit `call` and `jmp` instructions use a **relative** displacement: target = address of next instruction + displacement. These do not need relocation when the image moves. Absolute addresses (`push offset`, `mov eax, [dword_407A10]`, `call ds:[IAT slot]`) do.
:::

:::advanced
Converting a relative `call` by hand. At VA `0x00401A2A` the bytes `E8 51 07 00 00` mean `call rel32` with displacement `0x751`. Next instruction at `0x401A2F`. Target = `0x401A2F + 0x751 = 0x00402180`. The same bytes give the right target at any base, because both addresses move together.
:::

## In code and in assembly

A converter that does what PE-bear and the widget above do.

```c-run
#include <stdio.h>

struct Section {
    char *name;
    unsigned int va;
    unsigned int vsize;
    unsigned int rawptr;
    unsigned int rawsize;
};

struct Section secs[5] = {
    {".text",  0x1000, 0x3A2C, 0x0400, 0x3C00},
    {".rdata", 0x5000, 0x1D5E, 0x4000, 0x1E00},
    {".data",  0x7000, 0x0F1C, 0x5E00, 0x0400},
    {".rsrc",  0x8000, 0x01E0, 0x6200, 0x0200},
    {".reloc", 0x9000, 0x0318, 0x6400, 0x0400}
};
unsigned int image_base = 0x00400000;
unsigned int size_of_headers = 0x400;

void rva_to_offset(unsigned int rva) {
    int i;
    if (rva < size_of_headers) {
        printf("RVA 0x%04X -> headers, offset 0x%04X\n", rva, rva);
        return;
    }
    for (i = 0; i < 5; i++) {
        if (rva >= secs[i].va && rva < secs[i].va + secs[i].vsize) {
            if (rva >= secs[i].va + secs[i].rawsize) {
                printf("RVA 0x%04X -> %s, zero-filled, no file offset\n", rva, secs[i].name);
            } else {
                printf("RVA 0x%04X -> %s, offset 0x%04X, VA 0x%08X\n", rva, secs[i].name,
                       rva - secs[i].va + secs[i].rawptr, image_base + rva);
            }
            return;
        }
    }
    printf("RVA 0x%04X -> not in any section\n", rva);
}

void offset_to_rva(unsigned int off) {
    int i;
    for (i = 0; i < 5; i++) {
        if (off >= secs[i].rawptr && off < secs[i].rawptr + secs[i].rawsize) {
            unsigned int rva = off - secs[i].rawptr + secs[i].va;
            printf("offset 0x%04X -> %s, RVA 0x%04X, VA 0x%08X\n", off, secs[i].name, rva, image_base + rva);
            return;
        }
    }
    printf("offset 0x%04X -> headers or overlay\n", off);
}

int main(void) {
    rva_to_offset(0x14B0);                 /* entry point */
    rva_to_offset(0x00405D34 - image_base);/* string seen in IDA */
    rva_to_offset(0x6A2C);                 /* import directory */
    rva_to_offset(0x7A10);                 /* zero-filled global */
    offset_to_rva(0x2210);                 /* strings tool hit */
    rva_to_offset(0x00A31F27 - 0x00A30000);/* debugger address with ASLR */
    return 0;
}
```

## How to observe it

:::beginner
- PE-bear and CFF Explorer have an "Address Converter": type one value, read the other two.
- Use the `address-converter` widget above to practise.
:::

:::intermediate
- In IDA, the status bar under the disassembly shows the **file offset** of the current line next to its VA.
- In x32dbg, right click an instruction and choose Copy to get its RVA or file offset directly.
- In x32dbg, the Memory Map gives each module's base and each section's range.
:::

:::advanced
- After patching, reopen the patched copy in the disassembler and confirm the instruction changed where you expected.
- If a conversion gives an offset beyond the file end, recheck which section you used, or whether the address is in a zero-filled region.
:::

## Interpreting what you see

| Result | Meaning |
|---|---|
| Offset inside a section's raw range | Bytes exist in the file, you can read or patch them |
| RVA in the zero-filled part of a section | Value only exists at runtime |
| RVA below SizeOfHeaders | Inside the headers |
| Offset beyond the last section's raw end | Overlay data, never mapped by the loader |
| VA that does not start with the ImageBase digits | ASLR moved it, or it belongs to another module |

## Common mistakes

:::mistake "File offset = VA - ImageBase"
That gives the RVA, not the file offset. The file offset also needs the section shift: for `.text` here, subtract another `0xC00`. Forgetting this is the most common reason a patch lands on the wrong bytes.
:::

:::beginner
- Mixing hex and decimal while subtracting. Do all maths in hex, or convert everything first.
- Using the wrong section.
:::

:::intermediate
- Using SizeOfRawData to find the section of an RVA when VirtualSize is larger.
- Patching a debugger address into the file under ASLR.
:::

:::advanced
- Forgetting that TLS directory fields are VAs, not RVAs.
- Treating the certificate directory value as an RVA.
:::

## How it connects

- Section fields: `pe-sections`.
- Import tables are full of RVAs: `imports-exports`.
- Resource offsets are relative to the resource section, but data entries use RVAs: `resources-tls-overlays`.
- ASLR and relocations in depth: `aslr-dep-relocations`.
- Patching a jump: `exceptions-and-patching` and the `patch-lab` widget.

::widget[patch-lab]

:::exam Exam speed
Write the section table on paper once per sample: name, VirtualAddress, PointerToRawData. For `.text` compute the shift (`VirtualAddress - PointerToRawData`) and write it next to it. Every later conversion is one subtraction.
:::

## You should now be able to

- Define file offset, RVA and VA, and say where each one appears in tools and in the PE format.
- Convert VA to RVA and back with ImageBase.
- Convert RVA to file offset and back using the right section, with full hex arithmetic.
- Recognise when an RVA has no file offset because it lies in zero-filled memory.
- Convert an ASLR-moved debugger address to a file offset and patch the right bytes.
- Explain what relocations change in memory and why debugger VAs must never be written into a file.
