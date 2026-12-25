---
id: pestudio
name: pestudio
category: static
platform: Windows
license: Freeware basic edition (not for professional or corporate use); paid professional edition
website: https://www.winitor.com
summary: A triage tool that reads a Windows executable and flags the imports, strings and structures an analyst should look at first.
lessons: static-methodology, imports-exports, strings-analysis, resources-tls-overlays, hashing
labs: lab-imports, lab-triage-report
---

## Purpose

pestudio does a first static assessment of a PE file in seconds.

- It never runs the file.
- It collects hashes, headers, imports, strings, resources and more in one tree.
- It marks items that are often seen in malicious files, so your eyes go there first.

:::beginner
Imagine a customs officer with a checklist. pestudio opens the suitcase, lays everything on the table, and puts a red sticker on the items that usually mean trouble. You still decide what they mean.
:::

## Main capabilities

- Hashes of the file (MD5, SHA-1, SHA-256) and an import hash.
- Indicators: a ranked list of findings.
- Libraries and imports, with suspicious functions flagged.
- Exports, sections, resources, overlay, version info, manifest.
- Strings (ASCII and Unicode), with flagged strings.
- Certificate information.
- VirusTotal score lookup when the machine is online.
- The professional edition adds items such as an XML report and a command-line tool.

## Install and set up

- Download only from the official site, `https://www.winitor.com`. The basic edition is a zip file.
- The site lists a SHA-256 for the zip. Compare it before you unzip.
- No installer: it is portable and does not change the system.
- The basic edition may **not** be used in a professional or corporate environment. For study at home it is fine. At work, check the licence.

:::warn OPSEC: lookups leave traces
When online, pestudio can query VirusTotal for the file. Even a hash lookup tells the world that someone is looking at this file. In an isolated lab VM there is no network, so the lookup simply fails. That is what you want.
:::

## The interface

::widget[import-explorer]

| Area | What it shows |
|---|---|
| Left tree | Groups: indicators, hashes, headers, sections, libraries, imports, exports, resources, strings, overlay, version, certificate |
| Main table | The items of the selected group |
| Flag column | Marks items often seen in malicious files |
| Status bar | Progress while pestudio reads the file |

Sort tables by the flag column so flagged items are on top.

## Guided walkthrough

1. Unzip pestudio in the VM and start `pestudio.exe`.
2. Drag `trainer01.exe` onto the window.
3. Open the hashes group. Copy MD5 and SHA-256 into your report.
4. Open **indicators**. Read every line, top to bottom.
5. Open **libraries**. Note each DLL.
6. Open **imports**. Sort by the flag column. Write down flagged functions.
7. Open **strings**. Sort by the flag column, then scroll the full list too.
8. Check **resources** and **overlay**. Note anything large or unexpected.
9. Write one sentence: "This file probably does X, because of imports Y and strings Z."

## Example input and output

Illustrative output (simulated, shortened) of the imports view for `trainer01.exe`:

```text
name                 flag   library
RegOpenKeyExW        x      advapi32.dll
RegCloseKey                 advapi32.dll
GetTickCount                kernel32.dll
VirtualProtect       x      kernel32.dll
GetProcAddress       x      kernel32.dll
LoadLibraryA         x      kernel32.dll
strcmp                      msvcrt.dll
puts                        msvcrt.dll
```

Illustrative output (simulated, shortened) of the strings view:

```text
type   size  flag  value
ascii  16          Trainer 01 ready
ascii  11          open-sesame
ascii  31          Correct! MIH{static_strings_first}
ascii  31     x    http://update.example.com/check
unicode 25    x    Software\MIHx01\Trainer01
```

## Interpreting the results

::diagram[import-resolution]

:::beginner
- A flag means "look here". It does not mean "this is evil".
- Imports tell you what a program **can** ask Windows to do.
- Strings tell you **what** it might work with: URLs, files, registry keys.
:::

:::intermediate
Group imports by capability:

| APIs | Capability |
|---|---|
| `InternetOpenUrlA`, `URLDownloadToFileA`, `WSAStartup`, `send` | Network or downloading |
| `RegSetValueExA`, `CreateServiceA` | Persistence |
| `VirtualAllocEx`, `WriteProcessMemory`, `CreateRemoteThread` | Process injection |
| `SetWindowsHookExA`, `GetAsyncKeyState` | Keyboard monitoring |
| `CryptEncrypt`, `FindFirstFileW`, `MoveFileExW` | File encryption pattern |
| Only `LoadLibraryA` and `GetProcAddress` | Hidden imports, resolved at runtime |

- For `trainer01.exe`, the registry import matches the Unicode registry string. That is a consistent story: the program reads a settings key.
- The URL string has no network import next to it. So the program cannot easily contact it. It is only text.
:::

:::advanced
- A packed file shows only the packer stub's imports. A tiny import table with `LoadLibraryA`, `GetProcAddress` and `VirtualProtect` is typical.
- Runtime libraries (such as MinGW or the Visual C++ runtime) import flagged APIs for normal reasons. Check whether the user code really calls them, in Ghidra or IDA.
- The import hash (imphash) groups files built from the same import list. It is useful to cluster samples, not to prove family membership.
- An overlay can hold an installer payload, a certificate, or appended configuration. Compare its size with the end of the last section.
:::

::diagram[dynamic-resolution]

:::deep Read in a fixed order
A fixed order stops you from missing things: hashes, indicators, libraries, imports, strings, resources, overlay, version, certificate. Write one line per group, even if it is "nothing unusual". In a report, an explicit "no overlay, no certificate" is useful evidence too.
:::

:::analyst How analysts use it
pestudio is the "hypothesis builder". You leave it with a short list: likely capabilities, interesting strings, and questions to answer with a disassembler or with dynamic analysis.
:::

:::exam What to do fast
- Copy hashes, list flagged imports and strings, and write a one-line hypothesis within five minutes.
:::

## Common mistakes

- Treating the flag count as a verdict.
- Reading only flagged strings and missing the important unflagged ones.
- Using the basic edition at work against its licence.
- Letting the analysis VM go online just to get a VirusTotal score.

## Limitations

- Static only. It cannot see APIs resolved at runtime or strings decrypted at runtime.
- Flags are generic. A legitimate admin tool can look very "red".
- Windows only.
- Some features exist only in the professional edition.

## Related lessons

- Static methodology
- Imports and exports
- Strings analysis
- Resources, TLS and overlays
- Hashing
