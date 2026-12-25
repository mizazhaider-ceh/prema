---
id: sandboxes
title: Sandboxes, local and online
track: dynamic
order: 2
minutes: 30
summary: Choose between your own VM, a local sandbox and an online service, protect sample confidentiality, and read a sandbox report while knowing what it could have missed.
prereqs: dynamic-methodology, safe-lab
concepts: sandbox, opsec, virtual-machine, snapshot, host-only, hash, sha256, vm-detection, ioc
tools: procmon, fakenet, wireshark, hashing
labs: lab-triage-report
---

## In short

- A sandbox runs a sample automatically in a monitored VM and writes a report.
- Local sandboxes (your own VM, Cuckoo, Sandboxie) keep the sample private.
- Online sandboxes (Any.run, Hybrid Analysis, Joe Sandbox, VirusTotal) are fast but often make your sample public.
- Never upload private, client, exam or CTF samples. Searching by hash is not the same as uploading.
- Sandboxes have blind spots: long sleeps, VM checks, missing DLLs, missing arguments, no user, no internet.

## What it is

:::beginner
A sandbox is a closed playground for programs.

- You give it a file.
- It runs the file inside a throwaway computer.
- It writes down what the file did.
- Then it throws the computer away.

Your own analysis VM is a manual sandbox. A sandbox product does the same steps for you, with a timer.
:::

:::intermediate
Two kinds:

| Kind | Examples | Who sees the sample |
|---|---|---|
| Local, private | your own VM with tools, Cuckoo (and its fork CAPE), Sandboxie Plus or Classic, Joe Sandbox on premises | only you |
| Online, cloud | Any.run, Hybrid Analysis, Joe Sandbox Cloud, VirusTotal behaviour tab | the provider, and often the public |

What a typical automated report contains:

- process tree with command lines
- files created, modified, deleted
- registry keys and values set
- DNS queries, HTTP requests, IP connections, a pcap
- screenshots of the desktop
- signature hits ("writes to a Run key", "queries VM registry keys")
- dropped files and memory dumps for download
:::

:::advanced
How the pieces work inside a typical sandbox:

- **Guest VM** with a snapshot of a prepared Windows install.
- **Agent** inside the guest that receives the sample and starts it.
- **Monitor**: either API hooks injected into the sample process (Cuckoo style), a kernel driver, or observation from the hypervisor.
- **Network capture** on the virtual switch, often with a fake or routed internet.
- **Analysis host** that collects logs, runs signatures and builds the report.

Hook based monitors are inside the sample's own process. That makes them detectable (modified first bytes of API functions, an extra DLL in the module list). Hypervisor based monitors are harder to see but also see less detail.

Sandboxie is different from the others. It isolates a program so its changes go into a container folder instead of the real system. It is a containment tool, not a behaviour reporter, and it was not designed to resist hostile code. Do not treat it as a replacement for a VM.
:::

## Why it exists

:::beginner
Analysts get many files every day. They cannot run each one by hand. A sandbox gives a first answer in minutes:

- Is this file doing something bad?
- Which files, keys and servers should we look for elsewhere?
:::

:::intermediate
Sandboxes are great for **triage** and **indicators**:

- A SOC analyst gets a suspicious attachment, searches its hash, finds an existing report and blocks the domains in it.
- A sandbox report lists dropped file hashes that can be searched across all company machines.

They are weak for **understanding**:

- They show the path the sample took on one run, with one environment.
- They do not explain why, and they miss paths that need conditions.
:::

:::advanced
For deep work, analysts use the sandbox report as a **map**, then reproduce key events in their own lab where they can:

- pause, add a debugger, change one variable
- extend the run time
- answer network requests the way the sample expects
- keep the sample confidential
:::

## How it works: local versus online

::diagram[lab-network]

:::beginner
**Local** means on a computer you control.

- Private.
- You choose the tools and the time.
- You must build and maintain it.

**Online** means on someone else's computer.

- Fast, nothing to install.
- Others may see your file and the report.
:::

:::intermediate
| Option | Strength | Weakness |
|---|---|---|
| Your own VM | full control, private, interactive | manual, slow, you build it |
| Cuckoo / CAPE | automated, private, open source | setup takes time, needs maintenance |
| Sandboxie Plus | quick isolation on a desktop | not an analysis report tool, not built for hostile samples |
| Any.run | interactive (you can click in the VM live) | free plan tasks are public |
| Hybrid Analysis | free with account, detailed reports | submissions shared publicly by default |
| Joe Sandbox | very detailed, also sold for on premises | cloud basic reports are public, full product is paid |
| VirusTotal | many engines plus behaviour reports | uploaded files are available to paying users |
:::

:::advanced
"Private" settings on cloud services usually need a paid plan, and even then the provider stores the sample. Read the terms of service before you upload anything that is not already public. For an organisation, uploading an internal document to a public sandbox can leak the document itself: a malicious invoice still contains the real customer name.
:::

## How it works: confidentiality and OPSEC

:::warn Never upload these
- samples from a client, an employer or an incident you are handling
- exam, homework or CTF samples
- files that contain personal data or company documents
- anything you are not explicitly allowed to share
:::

:::beginner
**OPSEC** (operational security) means: do not give away information by accident.

- Uploading a file tells the world you have it.
- The people who made the file can watch public sandboxes. If their file appears, they know someone is analysing it.
- An exam or CTF sample shared publicly spoils it for everyone and breaks the rules.
:::

:::intermediate
**Search, do not upload.**

- Compute the hash locally: `certutil -hashfile notes_sync.exe SHA256`
- Search that hash on the service.
- A hash search reveals only that someone searched it. An upload shares the whole file.

If the hash is known, you get the existing report for free. If it is unknown, that is information too: the sample is new or targeted.
:::

:::advanced
Subtle leaks to think about:

- **Hash searches** can still be logged by the provider. For very sensitive cases, even a search may be too much.
- **Dropped files and URLs**: a sandbox run on an online service makes the sample contact real servers if the service routes to the internet. The operators see a request from the sandbox IP.
- **Re-uploads by tools**: some analysis tools can send hashes or files to online services. Process Explorer, for example, can check hashes against VirusTotal and can be set to submit unknown files. Know your tool settings.
:::

## How it works: sandbox limits

::diagram[dynamic-workflow]

:::beginner
A sandbox is a short visit. A clever sample can simply wait or hide.

- **Sleep**: the sample waits ten minutes. The sandbox stops after two.
- **VM detection**: the sample notices it is in a VM and acts innocent.
- **Missing parts**: a DLL or a setting the sample needs is not there.
- **Arguments**: the sample only acts with a special command line switch.
- **User**: the sample waits for a mouse click or a document to be opened.
- **Internet**: the sample checks if the internet works and quits if not.
:::

:::intermediate
| Limit | What the report shows | What to try in your own lab |
|---|---|---|
| Long sleep (`Sleep(600000)` = 10 min) | almost nothing | wait longer, or skip the sleep in a debugger |
| VM detection | quick exit, maybe a VM registry query | look for the check statically, adapt the VM |
| Missing DLL | crash or "DLL not found" | Procmon `Result is NAME NOT FOUND` on `.dll` paths |
| Needs arguments | nothing or a usage message | look for switches in strings, run from cmd |
| Needs a DLL export call | DLL loaded but nothing runs | find exports, use `rundll32` |
| Needs user activity | idle desktop screenshots | move the mouse, open a document |
| Needs internet | DNS failure, then exit | FakeNet-NG so lookups succeed |
| Wrong OS or bitness | error dialog | match Windows version and 32 or 64 bit |
:::

:::advanced
Sandboxes fight back too. Many shorten sleeps by hooking `Sleep` or `NtDelayExecution` and returning early. Samples counter this by measuring time with `GetTickCount` or `QueryPerformanceCounter` before and after, and exiting if the sleep was skipped. The arms race means that every sandbox verdict is "behaviour observed under these conditions", never "this is all the sample can do".

Other blind spots:

- **Time bombs**: code that runs only after a certain date.
- **Locale checks**: code that exits on certain keyboard layouts.
- **Parent process checks**: code that only runs when started by `explorer.exe` or by a specific Office program.
- **Kernel components**: a driver may need a reboot or signing settings the sandbox lacks.
:::

## In memory and in the CPU

:::beginner
In a sandbox the sample runs on a virtual CPU with virtual memory, just like in your VM. The sample sees a normal Windows. Only small details give the VM away.
:::

:::intermediate
Inside the guest, the hardware is emulated or passed through by the hypervisor:

- The network card has a vendor MAC prefix of the hypervisor.
- The disk, graphics and BIOS strings name the virtual hardware.
- The CPU reports a "hypervisor present" bit in `CPUID`.

These are the same artefacts that VM aware samples look for. See `anti-analysis`.
:::

:::advanced
Hook based monitors change memory inside the sample process: the first bytes of an API such as `CreateFileW` become a jump into the monitor DLL. A sample that reads its own copy of `kernel32.dll` or `ntdll.dll` code bytes can notice this. Some sandboxes therefore monitor from the kernel or the hypervisor instead, accepting less detail for less visibility.
:::

## In code and in assembly

A sleep that outlasts a sandbox looks harmless in a disassembler.

```asm
; trainer01.exe, harmless example of a delayed start
push    927C0h              ; 600000 ms = 10 minutes
call    ds:Sleep
call    sub_401200          ; real work starts here
```

:::beginner
`927C0h` is 600000 in decimal. Divide by 1000 for seconds: 600 seconds, ten minutes.
:::

:::intermediate
Recognise the pattern:

- a large constant pushed right before `call Sleep`
- or a loop that calls `Sleep` many times with a smaller value
- or `GetTickCount` called twice with a `sub` and a `cmp` in between
:::

:::advanced
In your own lab you can test the hypothesis safely: break on `Sleep` in a debugger and change the argument on the stack, or step over the call after setting EIP past it. Then compare behaviour with the sandbox report. If new behaviour appears, the report missed it because of the timer.
:::

## How to observe it

::widget[process-tree]

:::beginner
Read a sandbox report the same way you read your own logs:

- Start with the process tree.
- Then files, registry and network.
- Note anything that matches your static hypotheses.
:::

:::intermediate
A report reading checklist:

1. Did the sample run at all, or did it exit in under a second?
2. Which child processes appeared? With which command lines?
3. Which files were dropped? Note paths and hashes.
4. Which registry values were set? Any Run key, service or task?
5. Which domains were looked up? Did they resolve?
6. Which signature hits are behaviour, and which are just "uses an API"?
:::

:::advanced
Treat signature names carefully. "Possible VM detection" may simply mean the sample read a registry key that many normal programs also read. Open the raw event behind each signature before you repeat it in a report.
:::

## Interpreting what you see

:::beginner
- "No threats detected" does not mean safe.
- A short run with no actions is a warning sign, not an all clear.
:::

:::intermediate
Compare three things:

- what static analysis says the sample can do
- what the sandbox saw
- what your own lab run saw

Gaps between them point to conditions: time, environment, arguments, network.
:::

:::advanced
Confidence grows when independent sources agree: a sandbox and your own VM both show the same Run key value data, and the string appears in the unpacked memory. Confidence drops when only one sandbox signature says it, with no raw event behind it.
:::

## Common mistakes

:::mistake Uploading to check "if it is known"
To check if a file is known, search its hash. Uploading answers the same question but shares the file forever.
:::

- Treating a clean sandbox verdict as proof the file is safe.
- Trusting a short run for a sample with a sleep in its imports.
- Running a 32-bit DLL in a sandbox that just "opens" it, without calling an export.
- Forgetting that the sandbox environment (language, date, user) affects the result.
- Using Sandboxie as if it were a safe malware lab.

:::exam Offline exam reality
In an offline exam there is no online sandbox. Your own VM, your tools and your checklist are the sandbox. Know how to set FakeNet-NG, Procmon and Regshot up from memory.
:::

## How it connects

- The six step method from `dynamic-methodology` is what a sandbox automates.
- `running-samples` explains how to start DLLs and services, which sandboxes often get wrong.
- `anti-analysis` explains the checks that make sandboxes miss behaviour.
- `behavioral-evidence` explains how to combine sandbox output with your own evidence.

## You should now be able to

- Name local and online sandbox options and say who can see the sample in each.
- Explain why a hash search is safer than an upload and when even that is too much.
- List six reasons a sandbox run can miss behaviour and a lab test for each.
- Recognise a long `Sleep` constant in disassembly and convert it to minutes.
- Read a sandbox report critically, from process tree to network, and check signatures against raw events.
