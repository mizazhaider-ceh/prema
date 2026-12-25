---
id: behavioral-evidence
title: From observations to behavioural evidence
track: dynamic
order: 9
minutes: 40
summary: Correlate process, file, registry and network observations with static hypotheses, build a timeline, filter out background noise, assign confidence levels and write the dynamic part of an analysis report.
prereqs: dynamic-methodology, procmon, registry-analysis, network-analysis
concepts: ioc, timeline, confidence, evidence-log, persistence, run-key, dropper, dns, process, registry
tools: procmon, process-explorer, regshot, fakenet, wireshark
labs: lab-triage-report
---

## In short

- Single events mean little. Evidence comes from **correlating** several sources: process, file, registry, network and static findings.
- A **timeline** puts every relevant event in order, from the moment you started the sample.
- Background noise is removed by asking "which process did this, and is it the sample or its family?"
- Every conclusion gets a **confidence level** that says how strong the evidence is.
- What you did not see is not proof that it does not exist. The report says what was tested and under which conditions.

## What it is

:::beginner
A detective does not convict someone from one clue. They put many clues on a board, connect them with string and see the story.

Behavioural evidence is your board:

- the process tree says **who** acted
- Procmon says **what** they did and **when**
- Regshot says **what stayed changed**
- FakeNet-NG says **who they tried to talk to**
- static analysis says **what the code could do**
:::

:::intermediate
Evidence types and their strengths:

| Source | Strength | Weakness |
|---|---|---|
| Procmon | exact event, PID, time, stack | huge, noisy |
| Process Explorer | live detail, memory strings, handles | polling, nothing after exit |
| Regshot | net change, independent of writer | no who, no when |
| FakeNet-NG / Wireshark | exact requests, PIDs (FakeNet-NG) | fake replies change behaviour |
| Static analysis | all possible behaviour | no proof it runs |
| Debugger | exact values at exact code | slow, changes timing, may trigger checks |
:::

:::advanced
Correlation keys tie sources together:

- **PID and process name**: Procmon, FakeNet-NG and Process Explorer all show them.
- **Time**: all tools stamp local time. Keep one clock (the VM) and one time zone.
- **Paths and names**: a value data path in Regshot equals a `CreateFile` path in Procmon equals a `Process Create` image path.
- **Code addresses**: a Procmon stack frame `notes_sync.exe+0x1A41` equals RVA `0x1A41` in the disassembler.
- **Strings**: a domain in decoded memory equals a DNS query in FakeNet-NG.
:::

## Why it exists

:::beginner
Readers of your report need to trust it. Correlated evidence is hard to argue with.
:::

:::intermediate
Without correlation, two classic errors happen:

- **False positive**: blaming the sample for something Windows did (a Defender update, an RNG seed change).
- **False negative**: missing something the sample did through another process (a task created by the scheduler service, a file written by a child `cmd.exe`).
:::

:::advanced
A report is also a decision tool. A defender reads it to choose actions: block a domain, hunt for a file hash, search for a Run value on every laptop. Wrong or weak indicators cost time or cause outages. Confidence levels let the reader choose which indicators to act on first.
:::

## How it works: building a timeline

::diagram[dynamic-workflow]

:::beginner
1. Write down the exact start time of the run.
2. Collect events from each tool after that time.
3. Keep only events by the sample or its children.
4. Sort them by time.
5. Tell the story in one line per event.
:::

:::intermediate
Example timeline for `notes_sync.exe` (training sample), run as standard user, FakeNet-NG active:

| Time | PID | Source | Event | Static link |
|---|---|---|---|---|
| 14:02:10.12 | 2944 | Procmon | `Process Start` `notes_sync.exe`, parent `cmd.exe` | |
| 14:02:10.31 | 2944 | Procmon | `RegQueryValue` `...\VMware, Inc.\VMware Tools` NAME NOT FOUND | string `VMware, Inc.` |
| 14:02:10.40 | 2944 | Procmon | `CreateFile` `...\Roaming\nsync\nsync.exe` Created, `WriteFile` ×12 | resource `BIN 101` |
| 14:02:10.55 | 2944 | Procmon | `RegSetValue` `HKCU\...\Run\NotesSync` | imports `RegSetValueExW` |
| 14:02:10.58 | 2944 | Procmon | `Process Create` `nsync.exe /bg`, PID 3120 | import `CreateProcessW` |
| 14:02:10.60 | 2944 | Procmon | `Process Exit` | |
| 14:02:11.02 | 3120 | FakeNet-NG | DNS `sync.notes-cloud.example` | encrypted string |
| 14:02:11.05 | 3120 | FakeNet-NG | HTTP GET `/api/v1/check?id=4d2` UA `NotesSync/2.1` | format `%s?id=%x` |
| 14:03:11.10 | 3120 | FakeNet-NG | same GET | |
| 14:04:11.07 | 3120 | FakeNet-NG | same GET | |

The story: the sample checks for VMware, drops a copy, sets a Run key, starts the copy and exits. The copy beacons every 60 seconds.
:::

:::advanced
Timeline craft:

- Use Procmon's Process Tree to collect all PIDs of the family first. Then filter on those PIDs.
- Include the first event of each new behaviour, not every repetition. Summarise repeats ("WriteFile ×12, 47 104 bytes").
- Mark **gaps**: a 60 second gap is evidence of a timer. A gap before the first network event may be a sleep or a check.
- Note when **you** acted: "14:05 moved mouse", "14:06 stopped FakeNet-NG". Your own actions are events too.
:::

## How it works: separating sample activity from noise

:::beginner
Ask one question about every event: **who did it?**

- The sample or a program it started: keep.
- A Windows program that runs anyway: probably noise.
:::

:::intermediate
Family rule:

- Start with the sample PID.
- Add every child, recursively (`Process Create` events, Parent PID column).
- Add host processes it uses (`rundll32.exe` for its DLL, a service it created).

Noise checklist:

| Looks like | Usually | Check |
|---|---|---|
| `svchost.exe` registry writes | Windows services | is it the service the sample created? task scheduler right after the sample's call? |
| `MsMpEng.exe` file reads of the dropped file | Defender scanning | Defender reads, it does not create |
| `SearchIndexer.exe` | indexing | ignore |
| `explorer.exe` writes to `UserAssist`, `RecentDocs` | user activity tracking | proves something ran, not malicious by itself |
| Prefetch `.pf` files | Windows prefetch | proves execution of that image |
:::

:::advanced
Indirect actions are the hard part. The sample asks a service to act, and the service does the writing:

- Scheduled task created through COM: writes by `svchost.exe` (Schedule service).
- Service created: registry writes by `services.exe`.
- WMI subscription: writes by `WmiPrvSE.exe`.

Link them by **time** (right after the sample's call), by **content** (the task command line points at the dropped file) and, if needed, by a debugger breakpoint on the API in the sample. Then mark the evidence chain in the report: "task registered via the Task Scheduler service; writer process svchost.exe; command line matches dropped file".
:::

## How it works: confidence levels

:::beginner
Say how sure you are:

- **High**: several tools agree, and you saw it happen.
- **Medium**: one strong tool, or several weak hints.
- **Low**: a guess based on code or on one weak sign.
:::

:::intermediate
| Level | Requirement | Example |
|---|---|---|
| High | observed by two or more independent sources, reproducible | Run value: Procmon event from PID 2944, Regshot line, Autoruns entry, seen in two runs |
| Medium | observed once, or one source plus static support | DGA: many odd lookups in one run, a date based routine in code |
| Low | static only, or ambiguous observation | "may encrypt files": imports `CryptEncrypt`, never observed |
:::

:::advanced
Language matters. Use verbs that match the evidence:

- High: "the sample **creates**", "**sets**", "**connects to**".
- Medium: "the sample **appears to**", "**likely**".
- Low: "the code **contains** a routine that **could**", "**capability, not observed**".

Never upgrade confidence because a conclusion is plausible. Upgrade it because new evidence arrived.
:::

## How it works: limits of what you saw

:::beginner
You watched one run, for a few minutes, in one lab. The sample may do more on another day, on another computer, or with a real server.
:::

:::intermediate
Write the run conditions in the report:

- Windows version and bitness
- user or administrator
- network setting and fake services
- run duration
- tools running (some samples react to them)
- command line used
:::

:::advanced
Typical limitation statements:

- "No file encryption was observed during a 10 minute run. The sample imports `CryptEncrypt` and enumerates `*.docx`; encryption may depend on a server command not provided by the simulated network."
- "Behaviour after the VM check was observed with the check bypassed in a debugger. Timing of later stages may differ in a normal run."
- "Second stage requested at `/files/s2.bin`; FakeNet-NG served a generic file, so stage two behaviour is unknown."
:::

## How it works: writing the dynamic section of a report

:::beginner
A short, clear structure:

1. How the sample was run.
2. What it did, in time order.
3. The indicators (files, keys, domains).
4. What you could not see and why.
:::

:::intermediate
Template:

```text
4. Dynamic analysis

4.1 Environment
Windows 10 x64 VM, standard user, network adapter disconnected,
FakeNet-NG active (DNS answers 192.0.2.123), run time 5 min.
Tools: Procmon, Process Explorer, Regshot, FakeNet-NG.
Command: notes_sync.exe (no arguments), started from cmd.exe.

4.2 Observed behaviour (timeline)
14:02:10  queries VMware Tools registry key (not present)
14:02:10  drops C:\Users\lab\AppData\Roaming\nsync\nsync.exe
14:02:10  sets HKCU\...\CurrentVersion\Run\NotesSync -> dropped file
14:02:10  starts nsync.exe /bg and exits
14:02:11  nsync.exe resolves sync.notes-cloud.example, sends HTTP GET
          /api/v1/check?id=4d2 every 60 s (UA NotesSync/2.1)

4.3 Indicators
File      nsync.exe  SHA-256 <hash>
Registry  HKCU\Software\Microsoft\Windows\CurrentVersion\Run\NotesSync
Network   sync.notes-cloud.example, /api/v1/check, UA "NotesSync/2.1"

4.4 Confidence and limitations
High: drop, Run key, beacon (Procmon + Regshot + FakeNet-NG, 2 runs).
Not observed: document encryption (capability in code only).
Server replies were simulated; later stages are unknown.
```
:::

:::advanced
Good report habits:

- Facts and interpretations in separate sentences.
- Exact strings in code font, never retyped from memory.
- Hashes for every file.
- Times in one zone, stated once.
- A short summary first for readers who stop after one paragraph: "Dropper that persists via a Run key and beacons over HTTP every 60 seconds."
:::

## In memory and in the CPU

:::beginner
Some evidence only exists in memory: decoded strings, an unpacked program. Grab it while the process runs.
:::

:::intermediate
Memory evidence to collect:

- Process Explorer Strings tab, **Memory** option: save to a file.
- Process Explorer right click > Create Dump for later static analysis.
- In a debugger: the decoded buffer at the moment it is used.
:::

:::advanced
Memory evidence links static and dynamic work. If the decoded memory contains `sync.notes-cloud.example` and the FakeNet-NG log shows a query for it from the same PID, you have tied the encrypted string in the file to the network IOC. Record the address and time where you found it.
:::

## In code and in assembly

Tie an event back to code with a Procmon stack frame:

```text
Procmon event: RegSetValue HKCU\...\Run\NotesSync
Stack (frame 7): notes_sync.exe + 0x1A41
Module base in this run: 0x00D10000  ->  address 0x00D11A41
Disassembler (base 0x00400000)      ->  address 0x00401A41
```

```asm
00401A2F  push    ecx                 ; cbData
00401A30  push    eax                 ; lpData
00401A31  push    1                   ; REG_SZ
00401A33  push    0                   ; Reserved
00401A35  push    offset aNotessync   ; L"NotesSync"
00401A3A  push    esi                 ; hKey
00401A3B  call    ds:RegSetValueExW   ; 6 bytes: FF 15 + 4 byte address
00401A41  test    eax, eax
```

:::beginner
The stack tells you which line of the program caused the event. You can then read the code around it.
:::

:::intermediate
A stack frame holds a **return address**: the instruction after the call. Offset `0x1A41` maps to `0x00401A41`, the `test eax, eax`. Look one instruction back: the `call ds:RegSetValueExW` at `0x00401A3B` (6 bytes, `0x401A3B + 6 = 0x401A41`) is the line that caused the event.
:::

:::advanced
This is the strongest link possible between a behaviour and code: the call stack at the moment of the event. Use it in reports for the key findings: "Run key written by function `sub_401980` (RVA `0x1980`), see static section 3.2". The same rebasing works in both directions: new address = module base in this run + RVA. See `debugger-layout` for ASLR.
:::

## How to observe it

::widget[procmon]

::widget[network-explorer]

:::beginner
Practise in the widgets: find the sample's events, ignore the rest, and write a three line story.
:::

:::intermediate
Collection checklist per run:

- Procmon PML (full) and CSV (filtered family)
- Regshot TXT
- FakeNet-NG pcap and HTML report, console log copy
- Process Explorer memory strings file if relevant
- hashes of all dropped files
- your notes with times
:::

:::advanced
Repeat key runs. Behaviour seen in two clean runs from the same snapshot is reproducible. Behaviour seen once is noted with medium or low confidence until reproduced.
:::

## Interpreting what you see

::diagram[regshot-diff]

:::beginner
Match each observation to a question you had before the run. Did it answer yes, no or maybe?
:::

:::intermediate
Hypothesis table for the report:

| Hypothesis (static) | Result (dynamic) | Confidence |
|---|---|---|
| sets Run key persistence | confirmed: `HKCU\...\Run\NotesSync` | high |
| drops a second executable | confirmed: `nsync.exe`, SHA-256 recorded | high |
| contacts `sync.notes-cloud.example` | confirmed: DNS and HTTP GET every 60 s | high |
| detects VMware | partly: key queried; no change in behaviour on this VM | medium |
| encrypts documents | not observed; capability in code | low |
:::

:::advanced
Contradictions are valuable. If static analysis says HKLM and the run shows HKCU, the code probably chooses by privilege. Look for `IsUserAnAdmin`, `OpenProcessToken` or `GetTokenInformation` near the write. Explaining a contradiction often reveals a branch you have not yet run.
:::

## Common mistakes

:::mistake "It wrote 300 registry values"
Most were reads by Windows libraries or writes by other processes. Count only the family's writes, and say so.
:::

- Mixing up the sample and a system process with a similar name.
- Reporting a capability as an observed behaviour.
- Leaving out run conditions, so nobody can reproduce the result.
- Forgetting the dropped file is a new sample that needs its own analysis.
- Writing "C2 confirmed" from a fake DNS answer.
- Claiming "no persistence" after a 30 second run.

:::exam Answering exam style questions
Answer with the exact artefact: the full path, the value name and data, the domain, the command line. Then one line of interpretation. Exact artefacts score; vague descriptions do not.
:::

## How it connects

- Uses the tools from `process-monitoring`, `procmon`, `registry-analysis` and `network-analysis`.
- Feeds `detection-iocs-yara` (indicators) and `attack-mapping-reporting` (behaviour to technique mapping).
- `debugging-workflow` provides code level evidence when a monitor is not enough.

## You should now be able to

- Correlate events across Procmon, Regshot, FakeNet-NG and static findings using PIDs, times, paths and addresses.
- Build a clean timeline of a sample and its child processes.
- Recognise indirect actions done by services on behalf of a sample.
- Assign high, medium or low confidence with matching wording.
- State run conditions and limitations clearly.
- Write the dynamic section of a report with environment, timeline, indicators and confidence.
