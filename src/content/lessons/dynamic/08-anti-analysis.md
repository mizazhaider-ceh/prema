---
id: anti-analysis
title: Recognising anti-analysis checks
track: dynamic
order: 8
minutes: 40
summary: Recognise how samples look for virtual machines, analysis tools and debuggers, or wait out sandboxes, both in static artefacts and in dynamic evidence, and adapt your lab safely so the real behaviour shows.
prereqs: network-analysis, procmon, imports-exports
concepts: vm-detection, anti-debugging, peb, sandbox, obfuscation, strings, windows-api, timing-check, opsec
tools: pestudio, ghidra, ida-free, procmon, x32dbg, process-explorer
labs: lab-procmon
---

## In short

- Some samples check whether they are being watched and then hide, quit or act innocent.
- Common checks: VM artefacts (registry keys, drivers, MAC prefixes, `CPUID`, `vmtoolsd.exe`), tool names, debuggers (`IsDebuggerPresent`, `PEB.BeingDebugged`, timing), long sleeps, and date or locale.
- Statically, these checks leave telltale imports, strings and constants.
- Dynamically, they leave `NAME NOT FOUND` lookups, process listings and early exits.
- Analysts adapt the lab or step around the check in a debugger. The goal is to see the real behaviour, never to build evasion.

## What it is

:::beginner
Think of a shoplifter who checks for cameras before acting. If a camera is visible, they behave normally. Anti-analysis checks are the sample looking for cameras: VMs, monitoring tools and debuggers.

What the sample does when it finds one:

- exits quietly
- shows a fake error
- runs a harmless decoy path
- waits forever
:::

:::intermediate
Families of checks:

| Family | What it looks for | Typical APIs or instructions |
|---|---|---|
| VM artefacts | registry keys, files, drivers, MAC, BIOS strings, processes | `RegOpenKeyExA`, `GetAdaptersInfo`, `CreateToolhelp32Snapshot`, `CPUID` |
| Tool detection | names of analysis programs and their windows | `Process32First/Next`, `FindWindowA` |
| Debugger detection | debugger attached or time stretched | `IsDebuggerPresent`, `CheckRemoteDebuggerPresent`, `NtQueryInformationProcess`, `GetTickCount`, `rdtsc` |
| Time based | outlast the sandbox, or wait for a date | `Sleep`, `NtDelayExecution`, `GetSystemTime` |
| Environment | language, keyboard layout, user activity, hardware size | `GetKeyboardLayoutList`, `GetUserDefaultUILanguage`, `GlobalMemoryStatusEx`, `GetCursorPos` |
:::

:::advanced
Each check is a decision point in the code: a `cmp` or `test` and a conditional jump to a bad or good path. That structure is the weakness. Once you find the decision point, you can observe both branches: by changing the lab so the check passes, or by changing a register or flag in a debugger at that one place.

Checks also generate evidence of their own. A sample that queries `HKLM\SOFTWARE\VMware, Inc.\VMware Tools` is telling you about itself. Report anti-analysis checks as findings: they show intent and sophistication.
:::

## Why it exists

:::beginner
Malware authors want their code to live longer. If analysts and sandboxes cannot see the real behaviour, detection rules are delayed.
:::

:::intermediate
Defenders also learn from this:

- The presence of checks is a strong hint that the sample is malicious. Normal software rarely cares whether a debugger is attached.
- The specific checks show which tools the author expected, and sometimes link samples to the same author.
:::

:::advanced
Not every check is hostile. Some commercial software uses debugger checks for licence protection, and games use them against cheating. Some installers check for VMs to apply different drivers. Weigh checks together with other behaviour before calling them malicious.
:::

## How it works: VM detection

::diagram[lab-network]

:::beginner
A virtual machine leaves small fingerprints:

- programs that help the VM work, such as VMware Tools
- special hardware names
- network card addresses that belong to VM vendors
:::

:::intermediate
Common artefacts:

| Artefact | VMware example | VirtualBox example |
|---|---|---|
| Registry key | `HKLM\SOFTWARE\VMware, Inc.\VMware Tools` | `HKLM\SOFTWARE\Oracle\VirtualBox Guest Additions` |
| Service key | `HKLM\SYSTEM\CurrentControlSet\Services\vmtools` | `HKLM\SYSTEM\CurrentControlSet\Services\VBoxGuest` |
| Driver files | `vmmouse.sys`, `vmhgfs.sys` | `VBoxMouse.sys`, `VBoxGuest.sys` |
| Processes | `vmtoolsd.exe` | `VBoxService.exe`, `VBoxTray.exe` |
| MAC prefix | `00:0C:29`, `00:50:56` | `08:00:27` |
| BIOS strings | `VMware` in system BIOS or manufacturer | `VBOX` in BIOS version |

The MAC prefix (the first three bytes, the vendor OUI) is read with `GetAdaptersInfo` or `GetAdaptersAddresses`.
:::

:::advanced
**CPUID**:

- `CPUID` with `EAX = 1` returns feature bits. **ECX bit 31** is the "hypervisor present" bit. Real hardware without a hypervisor reports 0.
- `CPUID` with `EAX = 0x40000000` returns a hypervisor vendor string in `EBX`, `ECX`, `EDX`, such as `VMwareVMware`, `VBoxVBoxVBox` or `Microsoft Hv`.

In a disassembler, look for the `cpuid` instruction with `mov eax, 1` or `mov eax, 40000000h` just before, then a `bt ecx, 1Fh` or `test ecx, 80000000h`.

**Hardware size checks**: fewer than 2 CPU cores, less than 2 to 4 GB RAM, a disk under about 60 GB, or very low uptime all look like a sandbox to some samples.

Note: with virtualisation based security enabled, Windows itself runs on Hyper-V, so even a physical machine can report the hypervisor bit. Samples relying only on that bit get false positives.
:::

## How it works: tool and debugger detection

:::beginner
Some samples look at the list of running programs. If they see a name like `procmon.exe`, `wireshark.exe` or `x32dbg.exe`, they stop.

Others ask Windows directly: "is a debugger attached to me?"
:::

:::intermediate
**Tool detection**:

- Walk the process list with `CreateToolhelp32Snapshot`, `Process32FirstW`, `Process32NextW` and compare each name with a list.
- Look for windows by class or title with `FindWindowA` or `EnumWindows`.
- Strings such as `procmon.exe`, `procexp.exe`, `wireshark.exe`, `x64dbg.exe`, `x32dbg.exe`, `ollydbg.exe`, `fakenet` in the sample are strong hints.

**Debugger detection**:

| Method | What it reads |
|---|---|
| `IsDebuggerPresent` | the `BeingDebugged` byte of the PEB |
| `CheckRemoteDebuggerPresent` | asks the kernel about a debug port |
| `NtQueryInformationProcess` class `ProcessDebugPort` (7) | non zero when a debugger is attached |
| PEB `NtGlobalFlag` | heap debug flags set when started under a debugger |
| timing | measure elapsed time; single stepping makes it huge |
| scanning own code for `0xCC` | software breakpoints |
:::

:::advanced
Exact structures, 32-bit:

- The TEB is reached through `fs`. `fs:[30h]` holds the address of the PEB.
- `PEB+0x02` is `BeingDebugged` (1 byte). `IsDebuggerPresent` returns it.
- `PEB+0x68` is `NtGlobalFlag`. A process **started** by a debugger often has `0x70` there: `FLG_HEAP_ENABLE_TAIL_CHECK` (0x10), `FLG_HEAP_ENABLE_FREE_CHECK` (0x20) and `FLG_HEAP_VALIDATE_PARAMETERS` (0x40). Attaching later does not set them.
- On x64 the PEB pointer is at `gs:[60h]`, `BeingDebugged` is still at offset 2, and `NtGlobalFlag` is at `0xBC`.

Timing checks read a clock twice: `GetTickCount`, `QueryPerformanceCounter` or the `rdtsc` instruction, which returns the CPU time stamp counter in `EDX:EAX`. A large difference across a few instructions means someone paused or single stepped.

Hardware breakpoints can be noticed by reading the thread context (`GetThreadContext`) and checking `DR0` to `DR3`.
:::

## How it works: time, date and locale

:::beginner
- **Long sleep**: wait longer than the sandbox watches.
- **Date check**: only run after a certain day.
- **Language check**: quit if the keyboard or language is from a certain country.
:::

:::intermediate
| Check | Recognise statically | Recognise dynamically |
|---|---|---|
| Long sleep | `push 927C0h` / `call Sleep` (10 min) | long silence in Procmon after start |
| Sleep loop | `Sleep` inside a loop with a counter | repeated tiny gaps, CPU near idle |
| Skipped sleep detection | `GetTickCount` before and after `Sleep`, then `cmp` | exits quickly in sandboxes that shorten sleeps |
| Date gate | `GetSystemTime` / `GetLocalTime` then compares on year, month, day fields | no activity, different with changed VM date |
| Locale | `GetKeyboardLayoutList`, `GetUserDefaultUILanguage`, `GetLocaleInfoA` | exit right after these calls |
| User activity | `GetCursorPos` twice, `GetLastInputInfo` | waits until the mouse moves |
:::

:::advanced
`SYSTEMTIME` layout (16 bytes, all `WORD`): `wYear` at +0, `wMonth` +2, `wDayOfWeek` +4, `wDay` +6, `wHour` +8, `wMinute` +0Ah, `wSecond` +0Ch, `wMilliseconds` +0Eh. A date gate shows comparisons such as `cmp word ptr [esp+xx], 7EAh` (2026) on the `wYear` field. Knowing the layout turns a confusing compare into "runs only from 2026 on".

Keyboard layout identifiers (HKL) carry a language ID in the low word. A check compares that word with a list of language IDs. Report the list: it hints at who the author wanted to avoid.
:::

## In memory and in the CPU

::diagram[user-kernel]

:::beginner
Many checks read information the system keeps in memory about the process. The debugger flag is just one byte in a structure called the PEB.
:::

:::intermediate
The PEB and TEB are in user memory. The process can read them without any API call. That is why some samples skip `IsDebuggerPresent` and read the byte directly: there is no import to see.
:::

:::advanced
x64dbg's **Debug > Hide debugger (PEB)** command (`HideDebugger`, alias `dbh`) clears the PEB flags that simple checks read. It does not defeat kernel queries or timing checks. Plugins exist that hide more, but every hiding layer is itself detectable in principle. A debugger is never invisible.
:::

## In code and in assembly

How checks look in a disassembler, so you can **recognise** them:

```asm
; invoice_viewer.exe, harmless training sample
call    ds:IsDebuggerPresent
test    eax, eax
jnz     short quiet_exit        ; debugger found: take the decoy path
```

```asm
; PEB read without an import
mov     eax, large fs:30h       ; EAX = PEB
movzx   eax, byte ptr [eax+2]   ; BeingDebugged
test    eax, eax
jnz     short quiet_exit
```

```asm
; timing check
call    ds:GetTickCount
mov     esi, eax
call    sub_401500              ; some work
call    ds:GetTickCount
sub     eax, esi                ; elapsed ms
cmp     eax, 1F4h               ; 500 ms
ja      short quiet_exit
```

:::beginner
Each block has the same shape: get a value, compare it, jump away if it looks like analysis.
:::

:::intermediate
Static hints to collect during triage:

- imports: `IsDebuggerPresent`, `CheckRemoteDebuggerPresent`, `GetTickCount`, `QueryPerformanceCounter`, `CreateToolhelp32Snapshot`, `GetAdaptersInfo`, `GetKeyboardLayoutList`
- strings: tool and VM names, registry paths of VM tools, `VBOX`, `VMware`
- instructions: `cpuid`, `rdtsc`, `fs:30h`, `in` (VMware's I/O backdoor uses port `5658h`, which is `'VX'`)
:::

:::advanced
Obfuscated checks hide the strings (encrypted list of tool names) and the imports (resolved by hash). Then the dynamic evidence becomes more important. Comparing process names leaves no Procmon event at all, but registry and file lookups for VM artefacts do, and so does an early `Process Exit` right after them. In a debugger, a breakpoint on `Process32NextW` shows each name being read, and a breakpoint after the decoder shows the decoded list.
:::

## How to observe it

::widget[procmon]{scenario=invoice-viewer}

:::beginner
Signs in a dynamic run:

- the sample exits after a second or two
- Procmon shows lookups for VM keys and files with `NAME NOT FOUND` or `SUCCESS`
- the behaviour changes when you close a tool
:::

:::intermediate
Procmon filters that reveal checks:

- `Path contains VMware` or `Path contains VBox`
- `Path contains \drivers\` with `Result is NAME NOT FOUND`
- `Operation is Process Exit` to see how soon it quits

In a debugger, set breakpoints on the APIs above and read their return values in `EAX`.
:::

:::advanced
Safe ways analysts adapt the lab:

- **Make the VM look ordinary**: give it 2 or more cores and 4 GB or more RAM, a realistic disk size, a normal user name, documents and browser history, and some uptime before the run.
- **Rename tools**: run copies of monitoring tools under neutral file names, or run capture outside the VM (Wireshark on a services VM).
- **Remove or avoid guest tools** in a dedicated analysis snapshot, accepting less convenience.
- **Control time**: set the VM clock to a date the sample expects, inside the isolated VM only.
- **Fake the network** so connectivity checks succeed.
- **Use the debugger at the decision point**: after `IsDebuggerPresent` returns, set `EAX` to 0, or flip ZF before the `jnz`, then continue and watch the real path.
- **Bare metal** analysis machines for the hardest samples.

All of these change your lab or your observation of one process. None of them is something to put into software.
:::

## Interpreting what you see

:::beginner
- An early quiet exit is not proof of a harmless sample.
- A VM check is itself a finding. Write it down.
:::

:::intermediate
| Evidence | Conclusion to write |
|---|---|
| reads VMware Tools key, then exits in 1 s | "performs VMware detection; exits when detected" |
| `GetTickCount` pair around a small function | "contains a timing based debugger check" |
| list of tool names in decoded memory strings | "checks for analysis tools by process name" |
| behaviour appears only after VM date changed | "date gated; active from <date>" |
:::

:::advanced
Separate the check from its consequence. You may prove the check exists (static) but not what the sample does after it passes (if you never got there). State both: "detects debuggers via PEB; behaviour after the check was observed with the check bypassed in x32dbg, see section 4".
:::

## Common mistakes

:::mistake "It does nothing, so it must be broken"
A sample that exits quietly in a VM may be working exactly as designed. Look for checks before giving up.
:::

- Running the sample with all monitors visible by their default names and concluding "no behaviour".
- Treating one VM key lookup as proof of VM detection. Many legitimate programs read hardware keys.
- Single stepping through a timing check and then trusting the timed out branch.
- Forgetting that a debugger hiding option only hides some flags.
- Changing several lab settings at once and not knowing which one mattered.

:::exam Find the decision point
Search imports and strings for check APIs, find the `test`/`cmp` and jump after each call, set a breakpoint there, and change one flag or register to follow the interesting branch. Note what you changed.
:::

## How it connects

- `sandboxes` explains why these checks hurt automated analysis.
- `procmon` shows the lookups that reveal checks.
- `breakpoints` and `exceptions-and-patching` show how to stop at a check and change its result.
- `obfuscation-indicators` covers the hiding of strings and imports used by these checks.
- `peb` and `teb` details live in `processes-and-threads`.

## You should now be able to

- List the main VM artefacts and their VMware and VirtualBox examples, including MAC prefixes.
- Explain the `CPUID` hypervisor bit and vendor leaf in your own words.
- Recognise `IsDebuggerPresent`, a direct PEB read and a timing check in disassembly.
- Find a date or locale gate and explain the structure it reads.
- Spot anti-analysis checks in Procmon and in a debugger.
- Adapt the lab safely and report checks as findings with the right confidence.
