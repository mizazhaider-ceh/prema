---
id: dynamic-methodology
title: Dynamic analysis methodology
track: dynamic
order: 1
minutes: 35
summary: Plan and run a safe dynamic analysis session that turns static hypotheses into tests and ends with evidence you can compare and defend.
prereqs: safe-lab, static-methodology, processes-and-threads
concepts: dynamic-analysis, sandbox, snapshot, host-only, baseline, evidence-log, process, registry, dns, packer, obfuscation, dynamic-linking, dropper
tools: procmon, process-explorer, regshot, fakenet, wireshark, pestudio
labs: lab-procmon, lab-triage-report
---

## In short

- Dynamic analysis means you run the sample in a lab you control and watch what it does.
- It answers questions static analysis cannot: packed code, hidden imports, files it drops, servers it calls.
- You watch two places: the host (processes, files, registry) and the network.
- Every run follows six steps: environment, baseline, tools, execution, observation, comparison.
- You start from a static hypothesis and you end with written evidence, not with a feeling.

## What it is

:::beginner
A program on disk is like a recipe in a book. Static analysis reads the recipe. Dynamic analysis cooks it in a closed kitchen and watches what happens.

- The sample really runs.
- You do not need to understand every instruction.
- You record what changes on the system.
- You compare the system after the run with the system before the run.

A file on disk does nothing. When Windows runs it, it becomes a **process**. Dynamic analysis studies the process.
:::

:::intermediate
Dynamic (behavioural) analysis is the execution of a sample in an isolated, monitored environment, followed by a comparison of the system state before and after.

Two families of evidence:

| Area | What you look for | Typical tool |
|---|---|---|
| Process | child processes, injected code, loaded DLLs | Process Explorer |
| File system | new, changed, deleted files | Process Monitor, Regshot (dir scan) |
| Registry | new keys and values, persistence | Regshot, Process Monitor |
| Network | DNS lookups, connections, requests | FakeNet-NG, Wireshark |

Basic dynamic analysis watches from outside with monitors. Advanced dynamic analysis uses a debugger to control the process from inside. Both belong to the same method.
:::

:::advanced
Think of the sample as a function from inputs to effects. Static analysis lists what the code **could** do. Dynamic analysis samples what it **did** do, for one set of inputs:

- the command line and current directory
- the user account and its rights (admin or not)
- the date, time zone, keyboard layout and locale
- what the network answered (nothing, NXDOMAIN, a fake page)
- what the sample found on disk and in the registry

Change one input and the behaviour can change. That is why a good analyst plans runs as experiments: one variable changed per run, everything else equal, a snapshot restored between runs.
:::

## Why it exists

Static analysis is safe and should always come first. It still has hard limits.

:::beginner
Static analysis struggles when:

- the code is **packed**: the real program is compressed or encrypted inside the file
- the code is **obfuscated**: written to be confusing on purpose
- the program is **large**: reading it all would take weeks
- the program **hides what it calls**: the dangerous function names are not in the import table
- the program is a **dropper**: the real payload only appears when it runs

Running the sample shows the result of all that hidden work.
:::

:::intermediate
The most common hiding trick is resolving APIs at runtime.

- A normal import table that lists `WinExec` or `URLDownloadToFileA` looks suspicious.
- Instead, the program imports only `LoadLibraryA` and `GetProcAddress`.
- At runtime it calls `LoadLibraryA("kernel32.dll")` to get the module base.
- Then it calls `GetProcAddress(base, "WinExec")` to get the function address.
- It calls the function through that pointer. The import table never showed it.

::diagram[dynamic-resolution]

An import table with only `LoadLibraryA` and `GetProcAddress` plus very few strings is itself a hypothesis: "this sample hides its real API use". Dynamic analysis tests it.
:::

:::advanced
More reasons static analysis alone falls short:

- **Encrypted strings**: a domain only exists in memory after a decode loop runs.
- **Staged payloads**: a stager downloads stage two, so stage two is not in the file at all.
- **Environment keyed code**: the payload decrypts only with a key derived from the machine name or date.
- **Self modifying code**: the bytes on disk differ from the bytes that execute.
- **Hash based API resolution**: no API names at all, only 32-bit hashes compared while walking the export table of each DLL.

None of these hide from the effects. A file written to disk, a value set in the registry or a DNS query sent to the network is visible to a monitor no matter how the code got there.
:::

## How it works: the six steps

::diagram[dynamic-workflow]

:::beginner
1. **Environment**: a virtual machine (VM) with no real network.
2. **Baseline**: a clean snapshot so you can go back.
3. **Tools**: start every monitor before the sample.
4. **Execution**: run the sample from a command prompt.
5. **Observation**: wait long enough and watch.
6. **Collection and comparison**: stop, save logs, compare before and after.

After the run you restore the snapshot. The VM is clean again for the next run.
:::

:::intermediate
**Step 1: environment**

- A Windows VM that looks like a normal workstation: a user name, some documents, a browser.
- Network set to **host-only** or fully disconnected. No route to the internet.
- No shared folders and no drag and drop while the sample runs.
- Hypervisor up to date. USB auto connect off.

::diagram[lab-network]

**Step 2: baseline**

- Take a VM snapshot named for example `clean-tools-ready`.
- This is your "normal": known files, registry, processes and network settings.

**Step 3: tool deployment**

- Regshot: take the first shot.
- Process Monitor: start capture, set filters, clear the noise you already see.
- Process Explorer: open, sorted as a tree.
- FakeNet-NG: start it so DNS and HTTP get answers.
- Optional: Wireshark capturing on the VM adapter.

**Step 4: execution**

- Open `cmd.exe` in the sample folder.
- Run `notes_sync.exe` and read any console output.
- Note the exact time you pressed Enter.

**Step 5: observation**

- Watch Process Explorer for new or vanishing processes.
- Wait. Many samples sleep, retry or beacon. Two to five minutes is a sensible first run.
- Interact if the sample shows a window.

**Step 6: collection and comparison**

- Stop the capture in Process Monitor (Ctrl+E) and save it.
- Stop FakeNet-NG with Ctrl+C so it writes its pcap.
- Take the second Regshot shot and compare.
- Copy logs out of the VM in a safe way, then restore the snapshot.
:::

:::advanced
Order matters, and each choice has a reason:

- **Regshot first shot before Procmon starts**: Regshot reads the whole registry, which would flood the capture.
- **Procmon before the sample**: Procmon is push based. It only records events that happen while it captures.
- **FakeNet-NG before the sample**: if the first DNS query fails, many samples give up or switch to a fallback path. You would see the fallback, not the main path.
- **Note the start time**: later you cut every log at that time. Events before it are background.
- **Second shot after the sample stops**: a sample that writes its persistence on exit or after a delay would be missed by an early second shot.
- **Save, then restore**: once you restore the snapshot, anything not exported is lost.

Good runs are repeatable. If you cannot reproduce a behaviour from the same snapshot with the same inputs, record it as "seen once" and lower your confidence.
:::

:::warn Run only what you are allowed to run
The VM is a seat belt, not a force field. Escapes from virtual machines exist, though they are rare when the hypervisor is patched. Keep the network isolated, keep samples in password protected archives when they move, and never run a sample on your own host.
:::

## How it works: from hypothesis to test

Dynamic analysis is strongest when static work tells you what to look for.

:::beginner
Write a short list of guesses before you run anything. Each guess gets a test.

- Guess: "it adds itself to startup". Test: watch the Run keys.
- Guess: "it contacts a server". Test: watch DNS and HTTP.
- Guess: "it drops a file". Test: watch file writes.
:::

:::intermediate
| Static clue | Hypothesis | Dynamic test |
|---|---|---|
| imports `RegSetValueExA`, string `Software\Microsoft\Windows\CurrentVersion\Run` | sets a Run key for persistence | Regshot diff, Procmon `Operation is RegSetValue` |
| imports `InternetOpenUrlA`, string `http://update.example/check` | downloads or beacons | FakeNet-NG log, Wireshark `http` |
| imports `CreateProcessA`, resource of type `BIN` with an `MZ` header | drops and runs a second program | Process Explorer tree, Procmon `Process Create` |
| imports only `LoadLibraryA`, `GetProcAddress`, high entropy `.text` | packed, hidden APIs | Procmon `Load Image`, memory strings in Process Explorer |
| string `vmtoolsd.exe` | checks for a VM | behaviour differs between VM settings |

A test can confirm, refute or stay inconclusive. All three are results worth writing down.
:::

:::advanced
Design runs that separate hypotheses:

- **Run A**: no network fake. Does the sample exit quickly? That suggests a connectivity check.
- **Run B**: FakeNet-NG on. New behaviour after the HTTP reply? The reply drives the next stage.
- **Run C**: as a standard user instead of admin. If persistence moves from HKLM to HKCU, the sample checks its rights.
- **Run D**: with a command line argument found in strings, such as `/install`.

Change one variable per run. Restore the same snapshot each time. Otherwise you cannot say which change caused which effect.
:::

## In memory and in the CPU

:::beginner
When you run a program, Windows:

- creates a process with its own memory and an ID number (PID)
- copies the program into memory
- loads the DLLs it needs
- starts the first thread at the entry point

Monitors watch the requests the process makes to Windows: "open this file", "set this registry value", "connect to this address".
:::

:::intermediate
Almost every visible effect goes through a Windows API that ends in a system call:

- `CreateFileW`, `WriteFile` → the file system
- `RegSetValueExW` → the configuration manager (registry)
- `CreateProcessW` → a new process
- `connect`, `send` → the network stack

Process Monitor sits in the kernel and sees these requests. That is why it still sees a file write even if the sample resolved `WriteFile` at runtime or called it through a pointer.

::diagram[process-states]
:::

:::advanced
What monitors do **not** see by default:

- pure computation in memory, such as decrypting a string or a config blob
- code that never touches the OS, such as a checksum loop
- changes inside the process's own memory, such as an unpacked payload

For those you need memory views (Process Explorer memory strings, a dump) or a debugger. A sample that unpacks itself and then sleeps for an hour leaves almost no monitor evidence, but its memory already holds the real code.
:::

## In code and in assembly

A dynamically resolved call is a typical reason to switch from static to dynamic work. Here is how it looks in a disassembler.

```asm
; harmless example: notes_sync.exe resolves an API at runtime
push    offset aKernel32Dll      ; "kernel32.dll"
call    ds:LoadLibraryA          ; EAX = module base
push    offset aWinexec          ; "WinExec"
push    eax                      ; hModule
call    ds:GetProcAddress        ; EAX = address of WinExec
mov     [ebp+pWinExec], eax      ; saved function pointer
...
push    0                        ; uCmdShow
push    offset aCmdLine          ; lpCmdLine
call    [ebp+pWinExec]           ; indirect call
```

:::beginner
- The program asks Windows for the address of a function by name.
- It stores the address and calls it later.
- The import table only lists `LoadLibraryA` and `GetProcAddress`.
:::

:::intermediate
In a dynamic run you confirm this two ways:

- Process Monitor shows a `Process Create` event from `notes_sync.exe`, with the command line in the Detail column.
- In a debugger, a breakpoint on `GetProcAddress` shows the name string as the second argument on the stack.
:::

:::advanced
If the name strings are encrypted, the `push offset` lines point at random looking bytes, and a decode call sits before them. You do not need to reverse the decoder. Break after it runs and read the plain text in memory, or simply watch which DLLs and processes appear.
:::

## How to observe it

::widget[process-sim]

:::beginner
Step through the simulated process above. At each step, ask: "would a monitor see this?"
:::

:::intermediate
Keep an **evidence log** from the first minute. A simple table is enough:

| Time | Source | Observation | Supports |
|---|---|---|---|
| 14:02:10 | cmd | ran `notes_sync.exe`, printed `sync starting` | start of run |
| 14:02:11 | Procmon | `WriteFile C:\Users\lab\AppData\Roaming\nsync\nsync.exe` | dropper |
| 14:02:11 | Procmon | `RegSetValue HKCU\...\Run\NotesSync` | persistence |
| 14:02:12 | FakeNet-NG | DNS `sync.notes-cloud.example` | network |
| 14:02:12 | FakeNet-NG | HTTP GET `/api/v1/check` | beacon |

Also record: VM snapshot name, sample hash (SHA-256), command line, user, tools and versions.
:::

:::advanced
Make the log defensible:

- Store raw artefacts: PML, Regshot TXT, pcap, FakeNet-NG HTML report.
- Note the clock of the VM and its time zone. Tool timestamps are local time.
- Record the hash of every dropped file you extract. A dropped file is a new sample with its own analysis.
- Write what you saw separately from what you conclude. "RegSetValue on Run key" is a fact. "Persistence" is an interpretation.
:::

## Interpreting what you see

:::beginner
- A change is not always caused by the sample. Windows changes things all the time.
- Look for changes **by the sample's process** or by processes it started.
- If you saw nothing, the sample may be waiting, checking the environment or needing an argument.
:::

:::intermediate
Questions to ask of every finding:

- **Who did it?** Process name and PID. Is it the sample, a child of the sample, or a Windows service?
- **When?** After the start time? Right after a specific network reply?
- **What exactly?** Full path, value data, domain name.
- **Does it match a hypothesis?** Mark the hypothesis confirmed, refuted or open.
:::

:::advanced
Absence of evidence is weak evidence. If no network traffic appears:

- the sample may have checked internet access first and found none
- it may sleep longer than you waited
- it may need a command line switch or a specific parent process
- it may have detected the VM or a tool

Write "no network activity observed during a 5 minute run with FakeNet-NG active", not "the sample has no network capability".
:::

## Common mistakes

:::mistake Skipping static analysis
Running first and thinking later gives you a pile of events and no questions. Static triage tells you which filters to set and how long to wait.
:::

- Starting monitors **after** the sample. Short lived actions are gone.
- Double clicking the sample. You miss console text and cannot pass arguments.
- Waiting ten seconds and calling it clean.
- Forgetting the first Regshot shot, so there is nothing to compare.
- Reading every Procmon event instead of filtering.
- Restoring the snapshot before saving logs.
- Leaving the VM bridged to your home network.

:::exam Under time pressure
Use a fixed checklist: hash, snapshot, Regshot shot 1, Procmon running and filtered on the sample name, FakeNet-NG running, Process Explorer open, run from cmd, wait, stop, save, shot 2, compare. Practise it until it takes under three minutes.
:::

## How it connects

- **Static analysis** gives the hypotheses. See `static-methodology`.
- **Sandboxes** automate parts of the six steps. See `sandboxes`.
- **Running samples** covers EXEs, DLLs and services. See `running-samples`.
- **Process Explorer, Procmon, Regshot, FakeNet-NG** each get their own lesson.
- **Debugging** is dynamic analysis from inside the process. See `debugger-fundamentals`.
- **Behavioural evidence** turns your log into a report. See `behavioral-evidence`.

## You should now be able to

- Explain four reasons static analysis alone can miss behaviour.
- Describe how `LoadLibraryA` plus `GetProcAddress` hides imports and how a dynamic run reveals the result.
- List the six steps of a dynamic run and the reason for their order.
- Turn a static clue into a concrete dynamic test with a tool and a filter.
- Keep an evidence log that separates observations from conclusions.
- Explain why "nothing observed" does not prove "nothing there".
