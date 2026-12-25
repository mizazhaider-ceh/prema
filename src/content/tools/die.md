---
id: die
name: Detect It Easy
category: static
platform: Windows, Linux, macOS
license: Open source (MIT)
website: https://github.com/horsicq/Detect-It-Easy
docs: https://github.com/horsicq/Detect-It-Easy/blob/master/docs/RUN.md
summary: Identifies what a file really is, which compiler or packer built it, and how random its bytes are.
lessons: file-identification, entropy-and-packing, static-methodology, obfuscation-indicators, managed-code-decompilation
labs: lab-magic-bytes, lab-triage-report
---

## Purpose

Detect It Easy (DiE) answers the first triage questions:

- What type of file is this (PE, ELF, .NET, archive, script)?
- Which compiler, linker or language built it?
- Is it packed or protected?
- Which parts of the file look compressed or encrypted?

:::beginner
DiE is like a label reader at a warehouse. You hand it a box. It tells you what is inside, who packed it, and whether the box was sealed with special tape.
:::

## Main capabilities

- File type detection from the real content, not the file extension.
- Signature engine for compilers, linkers, packers, protectors and installers.
- Heuristic engine that reports suspicious structure. Its results are marked `(Heur)`.
- Extra engines in the GUI: Nauz File Detector, YARA and a PEiD-compatible database.
- Entropy view per file and per section.
- Hashes, strings, hex view and a memory map of the file.
- Three programs: `die` (full GUI), `diec` (command line) and `diel` (light GUI, scanner only).
- Supports PE, ELF, Mach-O, .NET, APK, DEX, JAR, ZIP, MS-DOS and more.

## Install and set up

- Download only from the project's release page linked from the GitHub repository (`horsicq/DIE-engine` releases).
- The project warns that `detectiteasy.com` is **not** an official site. Do not download from it.
- Package managers listed by the project: Chocolatey and Microsoft Store on Windows; Parrot OS, AUR, openSUSE and REMnux on Linux.
- On Windows the portable zip is the easiest choice for a VM. Unzip it and run `die.exe`.

:::warn Static only, but still use the VM
DiE does not run the sample. Still open samples only inside your analysis VM, so a slip of the mouse cannot start them on your host.
:::

:::tip Turn on the extra scans
In the GUI, enable **Deep scan** and **Heuristic scan**. On the command line, add `--heuristicscan --verbose` to see the full evidence behind heuristic results.
:::

## The interface

::widget[magic-bytes]

| Area | What it shows |
|---|---|
| File name and type | The detected format, such as `PE32` |
| Scan result tree | Operating system, compiler, linker, packer, protector |
| Scan options | Deep, recursive, heuristic, verbose |
| Engine selector | DiE, Nauz, YARA, PEiD |
| Tool buttons | Entropy, hash, strings, hex, memory map and format viewers |

For the command line:

```cmd
diec trainer01.exe
diec --heuristicscan --verbose trainer01.exe
```

Run `diec --help` in your build to see every option.

## Guided walkthrough

1. Start `die.exe` inside the VM.
2. Drag `trainer01.exe` onto the window.
3. Read the first line: `PE32` means a 32-bit PE file. `PE64` would be 64-bit.
4. Read the compiler and linker lines. Note them in your report.
5. Open the **Entropy** view. Look at the total value and at each section.
6. Open the **Hash** view. Copy the SHA-256 into your notes.
7. Turn on heuristic scan and scan again. Note any `(Heur)` lines.
8. Repeat with a known packed practice file and compare the two results.

## Example input and output

Illustrative output (simulated, shortened) for the MIHx01 build of `trainer01.exe`:

```text
PE32
    Operation system: Windows(95)[I386, 32-bit, Console]
    Compiler: MinGW
    Language: C
    Linker: GNU linker ld (GNU Binutils)
```

Illustrative output (simulated, shortened) for a packed practice file `mih-sample-07.exe`:

```text
PE32
    Operation system: Windows(XP)[I386, 32-bit, GUI]
    Packer: UPX(3.96)[NRV,brute]
    (Heur) Packer: Generic [High entropy + Last section EP]
```

Real section entropy values of the MIHx01 build of `trainer01.exe` (computed with a script; DiE's entropy view reports the same measure):

```text
.text    6.303
.data    0.781
.rdata   5.106
.idata   4.196
.reloc   5.140
whole file 6.113
```

## Interpreting the results

::diagram[entropy]

:::beginner
- Entropy is a score from 0 to 8.
- Low (near 0): lots of repeated bytes, like zero padding.
- Middle (about 4.5 to 6.5): normal code and text.
- High (above about 7.2): looks random. Often compressed or encrypted data.
:::

:::intermediate
- `trainer01.exe` has `.text` at 6.3. That is normal compiled code.
- A packed file often shows one section above 7.5 and very few readable strings.
- `UPX` with section names `UPX0` and `UPX1` is a classic packer result.
- A file that says `.NET` or shows a CLR library line needs a .NET decompiler, not IDA or Ghidra first.
- `(Heur)` lines are leads. They are not proof.
:::

:::advanced
- Entropy is measured over byte frequencies in a window. A small section can show a misleading value because there are too few bytes.
- High entropy in `.rsrc` alone can be a normal compressed image. Check what the resource is before calling the file packed.
- The entry point in the last section plus high entropy is a strong packer pattern. Compare with the section table in PE-bear.
- PEiD-style signatures are old and noisy. Treat a PEiD-only hit as weak evidence.
:::

::diagram[packer]

:::analyst How analysts use it
DiE is the "what is it?" step. The answer decides the next tool: native PE goes to PE-bear and a disassembler, .NET goes to dnSpy or ILSpy, packed goes to unpacking or dynamic analysis.
:::

:::exam What to do fast
- Name the file type, bitness and compiler in one minute.
- Decide "packed or not" using entropy plus string count, not entropy alone.
:::

## Common mistakes

- Trusting the file extension instead of the detected type.
- Calling a file "clean" because DiE found nothing. DiE is not an antivirus.
- Reading one high-entropy section as proof of packing.
- Forgetting to enable deep and heuristic scans.
- Downloading DiE from an unofficial mirror.

## Limitations

- Signatures only know what they were written for. A custom packer may show nothing.
- Heuristics can produce false positives on unusual but harmless programs.
- It does not unpack files.
- It shows structure, not behaviour. Behaviour needs dynamic analysis.

## Related lessons

- File identification
- Entropy and packing
- Static methodology
- Obfuscation indicators
- Managed code decompilation
