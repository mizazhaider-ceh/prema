---
id: strings-analysis
title: Strings analysis
track: static
order: 4
minutes: 40
summary: Extract ASCII and UTF-16LE strings with the right tool and settings, recognise the strings that matter, and spot strings that are decoys, encoded or built at runtime.
prereqs: text-encodings, file-identification
concepts: strings, ascii, utf-16le, null-terminator, stack-string, encoded-string, pdb-path, format-string, ioc, base64
tools: strings, hxd, pestudio, ghidra, ida-free
labs: lab-strings
---

## In short

- A "string" here means a run of printable characters inside a binary file.
- Programs store text in two main forms: **ASCII** (1 byte per character) and **UTF-16LE** (2 bytes per character, called "wide" or "Unicode" on Windows).
- A strings tool must search for **both**, with a sensible minimum length.
- Good strings: URLs, IPs, file paths, registry keys, commands, user agents, error messages, PDB paths.
- Strings can mislead: some are never used, some are decoys, and the important ones may be **encoded** or **built at runtime**.

## What it is

:::beginner
A program file is mostly machine code and numbers. But programs also need text:

- messages to show the user,
- web addresses to connect to,
- names of files and settings.

That text is stored inside the file as normal characters. A **strings tool** scans the file and prints every run of readable characters it finds. It is often the fastest way to learn what a program is about.
:::

:::intermediate
How a strings tool decides what is a string:

- It reads byte by byte.
- A byte from `0x20` to `0x7E` (plus tab) is "printable".
- When it sees at least **N** printable characters in a row, it prints them. N is the **minimum length**.

For wide strings it looks for the pattern *printable byte, then `00`*, repeated at least N times.

| Text | ASCII bytes | UTF-16LE bytes |
|---|---|---|
| `MIH{wide}` | `4D 49 48 7B 77 69 64 65 7D 00` | `4D 00 49 00 48 00 7B 00 77 00 69 00 64 00 65 00 7D 00 00 00` |

The `00` at the end is the **null terminator**. In C, a string ends at the first zero byte (one zero for ASCII, two for UTF-16).
:::

:::advanced
Where strings live in a PE:

| Location | What you find |
|---|---|
| `.rdata` | Constant strings from the source (`"Error: %s"`), import and export names, PDB path |
| `.data` | Initialised global strings that the program may change |
| `.rsrc` | UTF-16LE string tables, dialog text, version info, manifest (XML in UTF-8) |
| `.text` | Fragments inside instructions (stack strings with 4-byte immediates) |
| Overlay | Installer scripts, appended configs |
| .NET `#US` heap | All literal strings of a .NET program, in UTF-16LE |

Import names (`CreateFileA`), DLL names (`KERNEL32.dll`) and section names (`.text`) also appear as strings. They are real, but they belong to the PE structure, not to the program's own logic.
:::

::diagram[encodings]

::widget[encoding-lab]

## Why it exists

:::beginner
Strings are cheap clues. In two minutes you may learn:

- which website the program contacts,
- which file it writes,
- which message it prints when you type a wrong password.
:::

:::intermediate
Strings help at every stage:

- **Triage**: is it a downloader, a keylogger, an installer?
- **Pivoting**: a unique string (a mutex name, a user agent) can be searched in reports or used in a YARA rule.
- **Navigation**: in Ghidra or IDA, a string's cross-reference leads you straight to the code that uses it.
:::

:::advanced
Strings are also the first thing an author hides. So the *amount* and *quality* of strings is itself evidence:

- A normal 30 KB C program has dozens to hundreds of readable strings.
- A packed or heavily obfuscated program has few, and they look random.
- A program with readable error messages but no URLs, paths or keys may be hiding only its sensitive strings, by encoding them.
:::

## How it works: tools and options

:::beginner
Three common tools:

- **Sysinternals strings** (Windows, command line).
- **BinText** (Windows, graphical).
- **strings** (Linux, command line).

Run one, then read the list from top to bottom.
:::

:::intermediate
**Sysinternals strings** searches ASCII and Unicode by default.

| Option | Meaning |
|---|---|
| `-n 6` | Minimum length 6 (default is 3) |
| `-a` | ASCII only |
| `-u` | Unicode (UTF-16LE) only |
| `-o` | Print the file offset of each string |
| `-nobanner` | Do not print the tool's banner |

```cmd
strings -nobanner -n 6 -o invoice_viewer.exe > strings.txt
```

**Linux strings** searches only 7-bit ASCII by default. You must ask for wide strings.

| Option | Meaning |
|---|---|
| `-n 6` | Minimum length 6 (default is 4) |
| `-e l` | 16-bit little-endian (UTF-16LE), the Windows wide format |
| `-t x` | Print the offset in hex |
| `-a` | Scan the whole file (needed by older versions, which scan only some sections) |

```text
strings -a -n 6 -t x invoice_viewer.exe        > ascii.txt
strings -a -n 6 -t x -e l invoice_viewer.exe   > wide.txt
```

**BinText** shows each string with its file offset and type (A for ASCII, U for Unicode), with a filter box.

**pestudio** lists strings and flags ones that match lists of suspicious terms.
:::

:::advanced
Choosing the minimum length:

- **3 or 4**: many false hits, because random bytes form short "words". Useful only when hunting very short items.
- **6 to 8**: a good start for triage.
- **Longer**: hides short but important strings such as `cmd`, `-k`, or a 5-character password.

Two passes work well: `-n 8` to read, `-n 4` and `grep` to hunt specific patterns.

Other strings tools also decode some obfuscation. **FLOSS** (FLARE Obfuscated String Solver) emulates functions to recover stack strings and simple decoded strings. It is a strong complement, but it executes code paths in an emulator, so use it inside the VM.
:::

::widget[string-analyzer]

## How it works: what interesting strings look like

:::beginner
Look for these:

- web addresses: `http://`, `https://`, `.com`
- numbers like IP addresses: `198.51.100.23`
- Windows paths: `C:\`, `%APPDATA%`, `\Temp\`
- registry paths: `Software\Microsoft\Windows\CurrentVersion\Run`
- commands: `cmd.exe /c`, `powershell`
- messages: `Wrong password`, `Access granted`
- flags in exercises: `MIH{`
:::

:::intermediate
A worked example. Output of `strings -n 6 -o` on an invented `notes_sync.exe`:

```text
4D34  http://update.example.com/feed
4D58  Mozilla/5.0 (Windows NT 10.0; Win64; x64) NotesSync/2.1
4DA0  %APPDATA%\NotesSync\cache.dat
4DC4  Software\Microsoft\Windows\CurrentVersion\Run
4DF8  NotesSyncHelper
4E10  Global\NS_7f3a1c
4E28  cmd.exe /c del "%s"
4E40  [%04d-%02d-%02d] sync ok
4E60  C:\build\notes_sync\Release\notes_sync.pdb
5F10  InternetOpenUrlA
5F24  RegSetValueExA
```

Reading it:

| String | Category | What it suggests |
|---|---|---|
| `http://update.example.com/feed` | URL | Contacts this server |
| `Mozilla/5.0 ... NotesSync/2.1` | User agent | Unique network signature for detection |
| `%APPDATA%\NotesSync\cache.dat` | Path | Writes a file in the user profile |
| `...\CurrentVersion\Run` + `NotesSyncHelper` | Registry key + value name | Possible persistence at logon |
| `Global\NS_7f3a1c` | Mutex name | Ensures one instance, good IOC |
| `cmd.exe /c del "%s"` | Command + format string | Deletes a file, maybe itself |
| `[%04d-%02d-%02d] sync ok` | Format string | Log line, shows the date format used |
| `...\notes_sync.pdb` | PDB path | Developer's build folder, project name |
| `InternetOpenUrlA`, `RegSetValueExA` | Import names | Matches the URL and Run key clues |
:::

:::advanced
Patterns worth a `grep`:

```text
https?://                       URLs
[0-9]{1,3}(\.[0-9]{1,3}){3}     IPv4 addresses (check they are not version numbers like 6.0.0.1)
\\(Software|SYSTEM)\\           registry paths
\.pdb                           debug paths
%[0-9]*[sdxuS]                  format strings
[A-Za-z0-9+/]{20,}={0,2}        possible Base64
MIH\{                           exercise flags
```

**Format strings** are very informative. `%s` takes a string, `%d` a decimal, `%x` hex, `%S` a wide string in many Windows C runtimes. A string like `id=%s&os=%d&av=%s` reveals the exact data sent to a server, even if the values are only known at runtime.

**PDB paths** come from the debug directory (see the resources lesson). They can show a user name (`C:\Users\dev42\...`), a project name, or a build system. Authors can also plant fake ones.
:::

## How it works: misleading strings

:::beginner
Not every string is used. Not every string is true.

- Some strings come from code libraries the program never calls.
- Some are planted to confuse you.
- A string that looks like a flag might be a fake flag.
:::

:::intermediate
Sources of noise and lies:

- **Runtime library strings.** Every MSVC program contains messages such as `R6016` or `bad allocation`. They come from the C runtime, not the author.
- **Decoys.** An exercise or a sample may contain `MIH{not_the_real_flag}` in plain text while the real one is built at runtime.
- **Dead data.** Strings left from old code that no longer runs.
- **Imported names that are never called.**

How to check: follow the cross-reference in a disassembler. A string with no code reference is suspicious as evidence. A string used in a call to `printf` after a failed comparison is probably a real message.
:::

:::advanced
Ways the real strings disappear from the strings output:

| Technique | What you see statically | How to recover |
|---|---|---|
| Stack string | Characters as immediate operands in `mov` instructions | Read the immediates, emulate, or break after construction |
| Single-byte XOR | A run of unreadable bytes, often near a loop with `xor reg, imm8` | XOR with the key (try all 255 keys on a short blob) |
| Base64 | A long string of `A-Z a-z 0-9 + /` with `=` padding | Decode it |
| Custom encoding | A table of bytes plus a decoding function | Break after the function returns, read the buffer |
| Runtime formatting | Pieces joined with `sprintf`, `strcat`, or `wsprintfA` | Read all pieces, or watch the result in a debugger |
| Packed program | Few strings, high entropy | Unpack first, then run strings again |

These are covered in detail in obfuscation-indicators.
:::

## In memory and in the CPU

:::beginner
When the program runs, its strings are copied into memory. Decoded strings appear in memory too, even if they were hidden in the file.
:::

:::intermediate
Process Explorer can show strings in a running process: open the process properties, choose the Strings tab, and switch between **Image** (the file) and **Memory**. Strings that are only in Memory were created at runtime. That is a quick way to find decoded URLs or flags.
:::

:::advanced
In a debugger, a string argument is passed as a pointer. In 32-bit `stdcall` and `cdecl` code it is pushed on the stack before the `call`. Right after the `call` instruction is reached (before it executes), `[esp]` is the first argument, `[esp+4]` the second, and so on. The dump window at that pointer shows the text. For wide functions (`...W`), the dump shows the characters with `00` between them.
:::

## In code and in assembly

::diagram[stack-frame]

A **stack string** is built one piece at a time in a local buffer, so the full text never appears in `.rdata`. Step through this program and watch the memory at `[ebp-16]`.

```asm-run
; build "MIH{st4ck}" on the stack, 4 bytes at a time
push ebp
mov ebp, esp
sub esp, 16
mov dword ptr [ebp-16], 0x7B48494D   ; bytes 4D 49 48 7B = "MIH{"
mov dword ptr [ebp-12], 0x63347473   ; bytes 73 74 34 63 = "st4c"
mov dword ptr [ebp-8], 0x00007D6B    ; bytes 6B 7D 00 00 = "k}" + null
lea eax, [ebp-16]                    ; eax points to the finished string
mov bl, byte ptr [eax]               ; bl = 0x4D = 'M'
mov cl, byte ptr [eax+4]             ; cl = 0x73 = 's'
leave
ret
```

:::beginner
The text `MIH{st4ck}` is never written in one piece in the file. It is assembled while the program runs.
:::

:::intermediate
Why little-endian matters here: the 4-byte value `0x7B48494D` is stored in memory as `4D 49 48 7B`, which reads `MIH{`. So when you see a `mov` with a large immediate into a stack slot, convert the immediate to bytes in reverse order and read it as text.

Machine code of the first `mov`: `C7 45 F0 4D 49 48 7B`. The four text bytes do appear in the file, inside the instruction.
:::

:::advanced
What strings tools see:

- With **dword** moves, each instruction carries 4 text bytes in a row. `strings -n 4` may print `MIH{` and `st4c` as separate hits, mixed with noise. `-n 6` prints nothing.
- With **byte** moves (`C6 45 F0 4D`, `C6 45 F1 49`, ...), each character is separated by three opcode bytes. No strings tool finds it.
- Compilers produce stack strings by themselves when a program initialises a local `char buf[] = "..."` array. So a stack string is not proof of obfuscation. A long sequence of single-character `mov byte ptr` instructions is more typical of deliberate hiding.

In Ghidra, the decompiler often shows such sequences as assignments to `local_14`, `local_10`. Retyping the local as a `char[16]` makes the text readable.
:::

## How to observe it

:::beginner
1. Run strings with minimum length 6.
2. Search the output for `http`, `\`, `.exe`, `MIH{`.
3. Write down each interesting string with its offset.
:::

:::intermediate
1. Run ASCII and wide passes separately and keep both files.
2. Sort the interesting ones into the categories above.
3. Convert each offset to an RVA (see rva-va-offsets) and find the code reference in Ghidra or IDA.
4. Mark each string as *referenced* or *unreferenced* in your log.
:::

:::advanced
1. Compare the strings of the file with the strings of the running process (Process Explorer Memory view).
2. Look for long Base64 or hex runs and decode them in an isolated tool.
3. Look at `.text` for clusters of `mov [ebp-x], imm` and decode them.
4. If the file is packed, repeat everything on the unpacked image.
:::

## Interpreting what you see

| Observation | Interpretation |
|---|---|
| Many normal strings, a few URLs and paths | Not packed, clues are likely real |
| Very few strings, mostly random | Packed or encrypted, see entropy-and-packing |
| Readable messages, but no URLs or keys although network imports exist | Sensitive strings are encoded |
| A flag-like string with no code reference | Possibly a decoy |
| Same text in the file and in memory | Static string |
| Text only in memory | Built or decoded at runtime |

## Common mistakes

:::mistake "Strings found nothing, so there is nothing"
Linux `strings` without `-e l` skips every UTF-16LE string. Windows programs keep many important strings (paths, registry keys, window text) in wide form. Always run a wide pass.
:::

:::beginner
- Using a minimum length so high that short strings vanish.
- Trusting a flag-shaped string without checking where it is used.
:::

:::intermediate
- Counting runtime library messages as the author's strings.
- Forgetting to record offsets, so you cannot find the string again.
:::

:::advanced
- Thinking a stack string always means malice. Compilers make them too.
- Reading a version number like `6.0.0.1` as an IP address.
:::

## How it connects

- Encodings are explained in `text-encodings`.
- Offsets from the strings tool become RVAs in `rva-va-offsets`.
- Few strings is a packing indicator in `entropy-and-packing`.
- XOR, Base64 and stack strings are covered in `obfuscation-indicators`.
- Following cross-references is covered in `disassembler-workflow`.

:::exam Flag hunting
Run three passes: ASCII `-n 6`, wide `-n 6`, and a `grep` for the flag prefix with `-n 4`. If the visible flag looks too easy, find its cross-reference. If there is none, look for stack strings and XOR loops near the code that prints the success message.
:::

## You should now be able to

- Extract ASCII and UTF-16LE strings with Sysinternals strings and Linux strings, with offsets.
- Choose a minimum length and explain the trade-off.
- Classify strings as URLs, IPs, paths, registry keys, commands, user agents, format strings, mutex names and PDB paths.
- Explain why a string may be a decoy and how a cross-reference confirms its use.
- Read a stack string from `mov` immediates by reversing the byte order.
- Name four ways real strings disappear from the strings output and how to recover each.
