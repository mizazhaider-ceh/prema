---
id: strings
name: Strings (Sysinternals)
category: static
platform: Windows
license: Freeware (Sysinternals)
website: https://learn.microsoft.com/sysinternals/downloads/strings
docs: https://learn.microsoft.com/sysinternals/downloads/strings
summary: A command-line tool that pulls readable ASCII and Unicode text out of any binary file.
lessons: strings-analysis, text-encodings, obfuscation-indicators, static-methodology
labs: lab-strings, lab-triage-report
---

## Purpose

Strings finds every run of readable characters in a file.

- Programs store messages, URLs, file paths, registry keys and passwords as text.
- Reading that text is the cheapest way to guess what a program does.
- Sysinternals Strings finds both ASCII and Unicode (UTF-16LE) text by default.

Two related tools:

- **BinText**: an older free Windows GUI tool that does the same job and shows offsets.
- **GNU strings**: part of binutils on Linux. By default it finds only single-byte (ASCII) text; add `-e l` for UTF-16LE. Its default minimum length is 4.

:::beginner
A program is mostly numbers. Here and there it hides sentences, like notes stuck in a book. Strings shakes the book and collects every note that falls out.
:::

## Main capabilities

- ASCII and Unicode search in one pass.
- Minimum length filter (default 3 characters).
- Print the file offset of each string.
- Scan part of a file: start offset and byte count.
- Scan whole folders, with recursion.
- Output is plain text, so you can redirect it to a file and search it.

## Install and set up

- Download from the official Microsoft Learn page: `https://learn.microsoft.com/sysinternals/downloads/strings` (the `Strings.zip` package).
- Current page version: Strings v2.54.
- It runs on Windows Vista and later, Windows Server 2008 and later.
- Unzip into a folder in your PATH inside the VM, for example `C:\Tools\Sysinternals`.
- The first run shows a licence dialog. Accept it once, or use `-nobanner` to hide the banner in output.

## The interface

It is a command-line tool:

```cmd
strings [-a] [-f offset] [-b bytes] [-n length] [-o] [-q] [-s] [-u] <file or directory>
```

| Option | Meaning |
|---|---|
| `-a` | ASCII only |
| `-u` | Unicode only |
| `-n length` | Minimum string length (default 3) |
| `-o` | Print the offset of each string |
| `-f offset` | Start scanning at this file offset |
| `-b bytes` | Scan only this many bytes |
| `-s` | Recurse into subfolders |
| `-nobanner` | Hide the start banner |

::widget[string-analyzer]

## Guided walkthrough

1. Open a command prompt in the VM.
2. Run `strings -nobanner trainer01.exe > trainer01_strings.txt`.
3. Open the text file. Scroll the top part quickly, then search for words.
4. Raise the minimum length to cut noise: `strings -nobanner -n 6 trainer01.exe`.
5. Run Unicode only: `strings -nobanner -u -n 6 trainer01.exe`.
6. Add `-o` to get offsets. Jump to an interesting offset in HxD to see the bytes around it.
7. Search the output for useful patterns: `http`, `.exe`, `.dll`, `Software\`, `MIH{`.
8. Write the best strings into your report, grouped by type.

## Example input and output

Real output of GNU strings (`strings -n 6 -t x trainer01.exe`) on the MIHx01 build of `trainer01.exe`, filtered to the program's own strings:

```text
   7644 Trainer 01 ready
   768c open-sesame
   7698 Correct! MIH{static_strings_first}
   76bb Wrong password
   76cc http://update.example.com/check
```

Real output of GNU strings with UTF-16LE mode (`strings -n 6 -e l -t x trainer01.exe`), first line:

```text
   7658 Software\MIHx01\Trainer01
```

Real line counts from the same file, showing how the length filter cuts noise:

```text
strings -n 4   ->  267 lines
strings -n 6   ->  166 lines
strings -n 8   ->  131 lines
```

## Interpreting the results

::diagram[encodings]

:::beginner
- `open-sesame` next to `Correct!` and `Wrong password` smells like a password check.
- `http://update.example.com/check` is a network address. Note it as an indicator.
- `Software\MIHx01\Trainer01` is a registry path. The program probably reads or writes it.
:::

:::intermediate
- The registry path only appears in Unicode mode. If you scan ASCII only, you miss it.
- GNU strings prints offsets in hex with `-t x` and in decimal with `-t d`. `0x7644` is `30276` in decimal. Always check which base your tool prints before you jump to an offset in HxD.
- A good string does not prove use. The URL here sits in the file, but strings alone cannot tell you whether the code ever sends anything.
- Very few strings, or mostly random-looking ones, suggest packing or encoding. Check entropy in DiE.
:::

:::advanced
- Format strings such as `Ran for %lu ms` show how output is built, and the `%` types show argument types.
- Strings built at runtime (stack strings, XOR-decoded strings) do not appear at all. You find them in a debugger or in decompiled code.
- Import names (`RegOpenKeyExW`, `GetTickCount`) and DLL names also appear as strings. Do not count them twice in a report; use the imports view for those.
- Offsets in strings output are file offsets. Convert to an RVA with the section table before you look for the string in a disassembler.
:::

:::analyst How analysts use it
Strings are a quick source of indicators: domains, IPs, file names, mutex names, registry keys, user agents. They also give search terms for the disassembler: find the string, then follow cross references to the code that uses it.
:::

:::exam What to do fast
- Run ASCII and Unicode passes, filter with `-n 6`, and grep for `http`, `\`, `.exe`, `MIH{`.
:::

## Common mistakes

- Scanning ASCII only and missing every UTF-16 string.
- Setting the minimum length too high and losing short but important strings like `cmd`.
- Mixing up decimal and hex offsets between tools.
- Believing a string is used just because it is present. Strings can be decoys.

## Limitations

- No context: it does not show which function uses a string.
- Encrypted, compressed or runtime-built strings are invisible.
- Other encodings (for example UTF-8 non-Latin text) may be missed or split.
- Lots of noise from runtime libraries.

## Related lessons

- Strings analysis
- Text encodings
- Obfuscation indicators
- Static methodology
