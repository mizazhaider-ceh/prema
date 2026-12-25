---
id: static-methodology
title: Static analysis methodology
track: static
order: 1
minutes: 35
summary: Run a repeatable static triage on an unknown sample, keep an evidence log, and turn what you find into hypotheses you can test in dynamic analysis.
prereqs: safe-lab, building-software
concepts: static-analysis, triage, hash, strings, pe-format, import, packer, ioc, opsec, hypothesis, evidence-log
tools: hashing, strings, die, pestudio, pe-bear, hxd
labs: lab-triage-report
---

## In short

- Static analysis means studying a file without running it.
- It is safe, fast, and tells you what the file *could* do.
- It cannot prove what the file *does*. Running it (dynamic analysis) tests that.
- Follow the same order every time: identify, hash, look up, strings, headers, imports, sections, resources, packing check.
- Write every finding in an evidence log and end with hypotheses to test.

## What it is

:::beginner
Imagine a sealed parcel arrives at your desk.

- You do not open it yet.
- You read the label, weigh it, shake it gently, look at the stamps.
- From that you guess: a book? a phone? something dangerous?

Static analysis is the same for a program.

- The program is a file on disk.
- You read its bytes. You never start it.
- You collect clues: names, addresses, the parts of Windows it wants to use.
- You end with good guesses. Later you test those guesses safely.
:::

:::intermediate
Static analysis has two levels.

| Level | What you look at | Typical tools |
|---|---|---|
| Basic static | File type, hashes, strings, PE headers, imports, sections, resources, entropy | `file`, certutil, strings, DIE, pestudio, PE-bear |
| Advanced static | The machine code itself, as assembly or pseudocode | Ghidra, IDA Free |

This track covers basic static analysis and the PE format in depth. The assembly and advanced-static tracks build on it.

The output of static analysis is not a verdict. It is:

- a list of **facts** (this string exists at offset 0x4D34),
- a list of **indicators** (an import that suggests network use),
- a list of **hypotheses** (it may download a second file from `update.example.com`).
:::

:::advanced
Think of static analysis as reading the *potential* of a file.

- A string in the file proves that bytes exist. It does not prove the program uses them.
- An import proves the loader will resolve that function. It does not prove the code calls it.
- Code that decodes data at runtime leaves only the encoded form on disk.

So every static finding has a confidence level. A good analyst marks each one:

| Confidence | Example |
|---|---|
| Fact | SHA-256 of the file, section names, the bytes at an offset |
| Strong indicator | A full URL in plain text, referenced from code |
| Weak indicator | An import of `RegSetValueExA` in a large program |
| Hypothesis | "Stores persistence under a Run key" |

Facts never change. Indicators and hypotheses are tested later, by dynamic analysis or by reading the code.
:::

## Why it exists

:::beginner
Running an unknown program is risky.

- It might delete files, steal data, or spread.
- Some programs only act when certain conditions are true.

Reading first lets you:

- stay safe,
- know what to watch for when you do run it,
- answer simple questions in minutes.
:::

:::intermediate
Static analysis gives answers that dynamic analysis cannot:

- **Coverage**: it sees every string and import, even for code paths that never run in your test.
- **Speed**: a hash lookup can tell you in seconds that the file is already well known.
- **Planning**: it tells you which monitors to start (registry, file, network) and which breakpoints to set.

Dynamic analysis gives answers that static analysis cannot:

- data decoded at runtime,
- functions resolved at runtime,
- server responses, dropped files, real behaviour.

The two are a pair. Static first, then dynamic, then back to static with new knowledge.
:::

:::advanced
In a security team the methodology also exists for **repeatability**.

- Two analysts given the same sample should reach the same facts.
- A written order of steps prevents skipped checks under time pressure.
- An evidence log lets someone else verify your claims, and lets you write a report without redoing work.

In an exam the same idea holds. A fixed checklist means you never forget the cheap checks (strings, imports, version info) that often hold the answer.
:::

## How it works: the triage workflow

::diagram[static-workflow]

:::beginner
Do the steps in this order. Each one is small.

1. **Identify**: what kind of file is it really?
2. **Hash**: take its fingerprint.
3. **Look up**: has anyone seen this fingerprint before?
4. **Strings**: what readable text is inside?
5. **Headers**: what does the file say about itself?
6. **Imports**: which Windows functions does it ask for?
7. **Sections**: how is it divided, and are any parts odd?
8. **Resources**: are files or pictures hidden inside?
9. **Packing check**: is the real program wrapped and squashed?
10. **Hypotheses**: write down your best guesses.
:::

:::intermediate
Each step, with the tool and the question it answers:

| Step | Tool or command | Question |
|---|---|---|
| Identify | `file`, DIE, a hex editor | Is it PE, which CPU, EXE or DLL, native or .NET? |
| Hash | `certutil -hashfile s.exe SHA256`, `Get-FileHash` | What is its unique ID? |
| Look up | Search the SHA-256 on a reputation service | Is it known? Which family? |
| Strings | `strings -n 6 s.exe`, BinText, FLOSS | URLs, IPs, paths, keys, messages? |
| Headers | PE-bear, pestudio, CFF Explorer | Compile time, subsystem, entry point, ASLR? |
| Imports | pestudio, PE-bear | Which capabilities are suggested? |
| Sections | PE-bear, DIE | Normal names and sizes? Any RWX? |
| Resources | Resource Hacker, pestudio | Embedded EXE, script, config? |
| Packing | DIE entropy view, section sizes | Is the real code hidden? |
| Hypotheses | Your evidence log | What should dynamic analysis test? |

Steps 4 to 9 can be done in any order once you are used to them, but always do 1 to 3 first.
:::

:::advanced
Why this order?

- **Identify before anything else.** A .NET file, a script, an archive and a native PE each need a different next step. Decompiling a .NET file takes minutes. Reading the same logic in native assembly takes hours.
- **Hash before you touch it.** If you later edit a copy (for example to patch a jump), you still have the original ID.
- **Look up before deep work.** If a trusted report already describes the sample, you verify instead of rediscovering.
- **Packing check informs everything after it.** If the file is packed, its strings and imports describe the packer, not the payload. Many analysts glance at entropy and import count early for this reason, then repeat strings after unpacking.

A useful habit: after each step, write one line in the log even if the result is "nothing found". An empty result is also evidence. For example "no network imports" combined with "a URL in strings" points to runtime resolution.
:::

::widget[triage]

## How it works: the questions to ask

:::beginner
Keep a short list of questions in your head:

- What is it?
- Is it known?
- Is it hiding something?
- What can it do?
- Who does it talk to?
- Does it try to stay on the computer?
- Does it carry other files?
:::

:::intermediate
Map each question to where the answer usually lives.

| Question | Where to look |
|---|---|
| What is it? | Magic bytes, PE Machine field, Subsystem, .NET data directory |
| Is it known? | Hash lookup |
| Is it hiding something? | Entropy, section names and sizes, import count, few strings |
| What can it do? | Imports, strings with API names |
| Who does it talk to? | Strings: URLs, domains, IPs, user agents |
| Does it persist? | Strings with `Run`, `Services`, `schtasks`; imports like `RegSetValueExA`, `CreateServiceA` |
| Does it carry files? | Resources (RT_RCDATA with `MZ`), overlay data, high entropy blobs |
| Who built it, when? | TimeDateStamp, Rich header, PDB path, version info |
:::

:::advanced
A senior analyst also asks **what is missing**.

- A GUI program with no `user32.dll` import is odd.
- A program with a URL string but no network import is odd.
- A DLL with no exports is odd, since a DLL normally exists to export functions.
- A 2 MB program with only 12 readable strings is odd.

Absence is often a stronger clue than presence, because packers and obfuscation remove things.
:::

## How it works: OPSEC, protecting yourself and the investigation

:::warn Look up by hash, do not upload
Searching a hash on a public service tells nobody anything new. Uploading the file shares it with the service and often with its customers. If the file contains a company's documents or names, that is a data leak. Attackers also watch these services to learn when their sample has been found.
:::

:::beginner
OPSEC means "operational security": do not give away information by accident.

- Do the work inside an isolated virtual machine.
- Do not click links or visit domains you find.
- Search by hash, not by uploading.
- Do not copy the sample to your normal computer.
:::

:::intermediate
Practical rules:

- Store samples in a password-protected archive. The common convention is the password `infected`, which stops accidental execution and antivirus deletion.
- Rename samples with a harmless extension such as `.bin` or `.vir` while storing them, so a double-click does nothing. The content stays the same, so the hash stays the same.
- Do not resolve or browse domains from the analysis machine. A DNS query can tell the attacker someone is looking.
- Some identification tools run the file to detect its packer. Exeinfo PE plugins are a known example. Only use such tools inside the VM.
- Take a VM snapshot before you start, and revert after.
:::

:::advanced
Less obvious leaks:

- **Unique strings in web searches.** Searching a unique campaign ID or a hard-coded key on a public search engine can show up in the attacker's logs if that string points to their infrastructure. Prefer offline lookups or private intelligence sources for unusual tokens.
- **Preview handlers and thumbnails.** On Windows, simply browsing a folder may make Explorer parse a file to draw a thumbnail or preview. Keep samples in folders with previews disabled.
- **Shared clipboards and drag-and-drop** between host and guest can carry files across.
- **Cloud sandboxes** have the same sharing issue as uploads. Many environments forbid them for exam or customer samples.
:::

## In memory and in the CPU

:::beginner
Static analysis looks at the file on disk. Nothing is in memory yet.

- On disk, the file is just bytes.
- When Windows runs it, a *loader* copies parts of the file into memory and makes it a process.
- Static analysis reads the plan. Dynamic analysis watches the building.
:::

:::intermediate
The PE headers describe how the loader will place the file in memory:

- **ImageBase**: where it would like to be loaded, often `0x00400000` for a 32-bit EXE.
- **Sections**: which part of the file goes to which memory address, with which permissions.
- **Imports**: which DLL functions the loader must find before the program starts.
- **AddressOfEntryPoint**: where the CPU starts executing.

So even without running the file, you can predict its memory layout. Later lessons teach you to compute every address.
:::

:::advanced
Some facts only exist in memory:

- The real base address under ASLR.
- Import addresses written into the IAT by the loader.
- Strings and code that the program decodes or unpacks.
- Anything downloaded.

A strong workflow uses static analysis to find the exact point where such data becomes available, for example "the decode loop at RVA `0x1F27` ends with a `ret`; a breakpoint there shows the plain string in a register". Static analysis gives the address, dynamic analysis gives the value.
:::

## In code and in assembly

:::beginner
You do not need to read assembly for basic static analysis.

- Strings, headers and imports are readable with tools.
- Later, you will look at code to confirm what a string or import is used for.
:::

:::intermediate
A typical bridge from basic to advanced static work:

1. Find an interesting string, for example `http://update.example.com/feed`.
2. In Ghidra or IDA, open the strings window and follow its **cross-reference**.
3. You land in the function that uses it, often next to a call to an import such as `InternetOpenUrlA`.
4. Now the string and the import are linked by code. Your confidence goes up.

```asm
push    0                       ; dwContext
push    84000000h               ; dwFlags
push    0                       ; headers length
push    0                       ; headers
push    offset aHttpUpdateExam  ; "http://update.example.com/feed"
push    esi                     ; hInternet
call    ds:InternetOpenUrlA
```
:::

:::advanced
When static clues conflict, code decides. Examples:

- A URL string with no cross-reference may be dead data, a decoy, or referenced through computed addresses. Search for the string's VA as an immediate value, or look for code that adds an offset to a table base.
- An import with no cross-reference may be called through a pointer copied elsewhere. Search for reads of its IAT slot.

Record which clues are *linked by code* and which are *only present*. That distinction makes a report trustworthy.
:::

## How to observe it: the evidence log

:::beginner
Write things down as you go. A simple text file is enough.

- Write what you did.
- Write what you saw, exactly.
- Write what you think it means.
:::

:::intermediate
A practical log layout:

```text
Sample:     invoice_viewer.exe
Received:   2026-12-24 09:10, from a shared folder
SHA-256:    52d6e3de4fa0dcc29946695f93940c3e7f26f30e1e39f4b1a49ad98839112786
Size:       26,624 bytes

[09:14] file / DIE:  PE32 executable (GUI) Intel 80386, MSVC linker 14.38
[09:16] Hash lookup: no result (not known)
[09:20] strings -n 6: "http://update.example.com/feed" at offset 0x4D34
[09:22] Imports:     WININET.dll InternetOpenA, InternetOpenUrlA, InternetReadFile
[09:25] Sections:    .text .rdata .data .rsrc .reloc, flags normal, entropy 6.1 max
[09:27] Resources:   RT_ICON, RT_VERSION, RT_MANIFEST only
[09:30] Packing:     not packed (normal imports, normal entropy)

Hypotheses
H1  Downloads data from update.example.com  (string + 3 WinINet imports)
H2  Writes the download to disk             (CreateFileA, WriteFile imported)
Test in dynamic: FakeNet for H1, Procmon WriteFile filter for H2
```

Keep exact values: offsets, hashes, full strings. Vague notes ("some URL") are useless later.
:::

:::advanced
Good log discipline:

- **Separate observation from interpretation.** "Import `CreateRemoteThread`" is an observation. "Injects code" is an interpretation.
- **Record provenance.** Which tool, which version, which setting. Different strings tools give different output, for example with minimum length 4 versus 6.
- **Record negative results.** "No TLS directory", "no overlay", "no certificate".
- **Number hypotheses** so dynamic results can close them: "H1 confirmed: DNS query for update.example.com at 09:52".
- **Defang** indicators in shared notes so nobody clicks them: `hxxp://update[.]example[.]com/feed`, `198.51.100[.]23`.
:::

## Interpreting what you see: forming hypotheses

:::beginner
A hypothesis is a guess you can test.

- Good: "It connects to update.example.com." You can watch for that.
- Bad: "It is malware." That is too vague to test.
:::

:::intermediate
Build each hypothesis from at least two clues that agree.

| Clue 1 | Clue 2 | Hypothesis | Dynamic test |
|---|---|---|---|
| String `Software\Microsoft\Windows\CurrentVersion\Run` | Import `RegSetValueExA` | Adds itself to a Run key | Regshot before and after, Procmon `RegSetValue` filter |
| String `%APPDATA%\svc_helper.exe` | Imports `CopyFileA`, `GetModuleFileNameA` | Copies itself to AppData | Procmon file events |
| String `cmd.exe /c` | Import `CreateProcessA` | Starts a command shell | Process Explorer tree |
| RT_RCDATA starting with `MZ` | Imports `FindResourceA`, `LoadResource`, `WriteFile` | Drops an embedded program | Procmon `WriteFile`, then hash the dropped file |

One clue alone is a weak indicator. Two that agree make a hypothesis worth testing.
:::

:::advanced
Also write the hypothesis that would *falsify* your idea. For example:

- H1: downloads a payload.
- Expected if true: DNS query, HTTP GET, file written to disk.
- Expected if false: no DNS query even with fake network services running.

If the test shows nothing, consider why before concluding "false":

- The sample may check for a debugger or a virtual machine first.
- It may wait (a long `Sleep`).
- It may need a command-line argument or a specific date.
- The code path may need a server response.

Each of these leaves static clues too: imports such as `IsDebuggerPresent`, `Sleep` with a large constant, `GetCommandLineA`, or date checks in code.
:::

::diagram[dynamic-workflow]

## Common mistakes

:::mistake "No detections means safe"
A hash with no results only means nobody has submitted that exact file. New or slightly changed samples always look unknown.
:::

:::beginner
- Running the file "just to see".
- Trusting the file name or icon.
- Forgetting to write down where a string was found.
:::

:::intermediate
- Treating a single import as proof of behaviour.
- Reading strings of a packed file and concluding "nothing interesting".
- Skipping the hash before editing a copy.
- Using different tools on different steps without noting which tool reported what.
:::

:::advanced
- Confirmation bias: once you think "downloader", every clue looks like one. Write competing hypotheses.
- Mixing up file offsets and RVAs in notes. Always label which one you wrote.
- Assuming the compile timestamp is real. It can be set to any value.
:::

## How it connects

- The next lessons cover each triage step in depth: file identification (`file-identification`), hashing (`hashing`), strings (`strings-analysis`), entropy and packing (`entropy-and-packing`).
- The PE lessons, from `pe-overview` to `resources-tls-overlays`, teach you to read headers and convert addresses by hand.
- Your hypotheses feed the dynamic track: dynamic methodology (`dynamic-methodology`).
- The final report format is covered in mapping and reporting (`attack-mapping-reporting`).

:::exam Exam checklist
In a timed practical, run the same ten steps on every sample and keep a one-page log. Strings, imports and version info take two minutes and often point straight at the answer. Write each address with its type: offset, RVA or VA.
:::

## You should now be able to

- Explain what static analysis can prove and what it can only suggest.
- List the ten triage steps in order and name a tool for each.
- Explain why identification, hashing and lookup come first.
- Keep an evidence log that separates observations from interpretations.
- Build a testable hypothesis from two agreeing clues and name the dynamic test for it.
- Apply OPSEC rules: hash lookup instead of upload, no live domains, VM only, defanged indicators.
