---
id: procmon
title: Process Monitor, event by event
track: dynamic
order: 5
minutes: 45
summary: Capture file, registry, process and network events with Process Monitor, filter them down to the sample's activity, read operations, results and details correctly, and save the evidence.
prereqs: process-monitoring, handles-registry-services, user-and-kernel
concepts: procmon, process, registry, handle, system-call, persistence, run-key, dll, dns
tools: procmon, process-explorer
labs: lab-procmon
---

## In short

- Process Monitor (Procmon) records every file, registry, process, thread, image load and network event as it happens. Think of it as Wireshark for what programs do on the host.
- It captures everything, so filtering is the skill: by process name, operation and path.
- Each event has an Operation (`WriteFile`, `RegSetValue`, `Process Create`...), a Path, a Result (`SUCCESS`, `NAME NOT FOUND`...) and a Detail.
- Good first filters: `Process Name is <sample>`, then `Operation is RegSetValue` and `Operation is WriteFile`.
- Save the capture as PML for later, CSV for spreadsheets, and watch memory on long runs.

## What it is

:::beginner
Procmon is a recorder. While it records, it writes down every small action every program takes:

- "open this file"
- "read this registry value"
- "start a new program"
- "load this DLL"
- "connect to this address"

A normal Windows machine does thousands of these per second. Your job is to filter the recording down to the few lines that matter.
:::

:::intermediate
Procmon is part of Sysinternals. It combines file system, registry, process and thread activity, image loads and TCP/UDP events in one list.

Default columns:

| Column | Example |
|---|---|
| Time of Day | `14:02:11.4821305` |
| Process Name | `notes_sync.exe` |
| PID | `2944` |
| Operation | `RegSetValue` |
| Path | `HKCU\Software\Microsoft\Windows\CurrentVersion\Run\NotesSync` |
| Result | `SUCCESS` |
| Detail | `Type: REG_SZ, Length: 90, Data: C:\Users\lab\AppData\Roaming\nsync\nsync.exe` |

Useful extra columns (right click the header > Select Columns): Parent PID, Command Line, Integrity, Duration, Thread ID.
:::

:::advanced
Procmon loads a kernel driver. It registers a file system minifilter, registry callbacks and process, thread and image load notifications. Events are **pushed** to it the moment the kernel handles them. That is the key difference with Process Explorer, which **polls**. A process that lives for 50 ms still produces `Process Create`, `Load Image` and `Process Exit` events.

Because it sits below the Windows API, Procmon sees the effect no matter how the sample reached it: a normal import, a `GetProcAddress` pointer, a direct `ntdll` call. It does not see work done purely in memory.
:::

::diagram[syscall-path]

## Why it exists

:::beginner
Process Explorer shows what is running **now**. Procmon shows **everything that happened** while it recorded, including programs that started and ended in a blink.
:::

:::intermediate
Procmon answers the core host questions of dynamic analysis:

- Which files did the sample create, write, rename or delete?
- Which registry keys and values did it read or set?
- Which processes did it start, with which command lines?
- Which DLLs did it load, and from where?
- Which addresses did it connect to?
:::

:::advanced
It also answers **why** questions:

- Each event has a call stack (double click > Stack tab). If a frame is inside `notes_sync.exe` at a given offset, you know which code in the sample caused the event. Rebase that address and you can jump straight to it in IDA or Ghidra.
- `NAME NOT FOUND` results reveal what a sample **looked for** and did not find: a config file, a VM driver, a mutex related key. That is often more interesting than what it found.
:::

## How it works: operations

:::beginner
The Operation column says what kind of action it was. A few to know first:

- `CreateFile`: open or create a file (yes, opening also uses this name)
- `WriteFile`: write data into a file
- `RegSetValue`: write a registry value
- `Process Create`: start a new program
- `TCP Connect`: connect to a network address
:::

:::intermediate
| Class | Operation | Meaning | Look in Detail for |
|---|---|---|---|
| File | `CreateFile` | open or create a file or folder | Disposition, OpenResult (`Opened`, `Created`, `Overwritten`) |
| File | `ReadFile` / `WriteFile` | read or write bytes | Offset, Length |
| File | `SetRenameInformationFile` | rename or move | new name |
| File | `SetDispositionInformationFile` | mark for deletion | `Delete: True` |
| File | `QueryDirectory` | list a folder | filter pattern, such as `*.docx` |
| Registry | `RegOpenKey` / `RegCreateKey` | open or create a key | desired access |
| Registry | `RegQueryValue` | read a value | Type, Data |
| Registry | `RegSetValue` | write a value | Type, Length, Data |
| Registry | `RegDeleteValue` / `RegDeleteKey` | delete | |
| Process | `Process Create` | started a child | child PID, Command line |
| Process | `Process Start` / `Process Exit` | lifetime of this process | exit status, times |
| Process | `Thread Create` / `Thread Exit` | thread lifetime | thread ID |
| Process | `Load Image` | DLL or EXE mapped | Image Base, Image Size |
| Network | `TCP Connect`, `TCP Send`, `UDP Send`... | network activity | local and remote address and port |
:::

:::advanced
Reading `CreateFile` correctly matters, because the name hides the intent. The Detail column tells you:

| Disposition | Meaning |
|---|---|
| `Open` | open only, fail if missing |
| `Create` | create only, fail if it exists |
| `OpenIf` | open, or create if missing |
| `OverwriteIf` | create, or truncate and overwrite if it exists |
| `Overwrite` | truncate existing, fail if missing |

And `OpenResult` tells you what happened: `Opened`, `Created`, `Overwritten`, `Superseded`. A dropped file appears as `CreateFile` with `OpenResult: Created`, then one or more `WriteFile`, then `CloseFile`.

`Process Create` is logged in the parent. The child then logs its own `Process Start`. The `Command line` in the Detail of `Process Create` is the exact command the child received, a high value IOC.
:::

## How it works: results

:::beginner
The Result column says whether the action worked.

- `SUCCESS`: it worked.
- `NAME NOT FOUND`: the file or key does not exist.
- `ACCESS DENIED`: not allowed.
:::

:::intermediate
| Result | Meaning | Analyst note |
|---|---|---|
| `SUCCESS` | done | the normal case |
| `NAME NOT FOUND` | file, key or value missing | what was it looking for? |
| `PATH NOT FOUND` | a folder in the path is missing | wrong folder layout or a VM artefact check |
| `ACCESS DENIED` | rights not enough | try an admin run |
| `NAME COLLISION` | create failed, already exists | maybe from an earlier run, restore the snapshot |
| `BUFFER OVERFLOW` / `BUFFER TOO SMALL` | buffer too small, caller will retry | normal, not an attack |
| `NO MORE ENTRIES` | end of a listing | normal |
| `REPARSE` | redirected, for example a link | normal |
:::

:::advanced
`BUFFER OVERFLOW` here is a status code, not a memory corruption bug. Programs commonly ask "how big is this value?" with a small buffer, get this result with the required size, then ask again. Seeing it before a `SUCCESS` on the same path is the normal two step pattern.

A run of `NAME NOT FOUND` results on paths such as `C:\Windows\System32\drivers\vmmouse.sys` or keys such as `HKLM\SOFTWARE\VMware, Inc.\VMware Tools` is how VM checks look in Procmon. On a VirtualBox VM, the VMware checks fail and the VirtualBox ones may succeed.
:::

## How it works: filters

::widget[procmon]

:::beginner
Open the filter window with **Ctrl+L**. A filter has four parts:

- a **column** (Process Name)
- a **relation** (is)
- a **value** (`notes_sync.exe`)
- an **action** (Include or Exclude)

Click Add, then OK. The list shows only matching events. The other events are hidden, not deleted.
:::

:::intermediate
Filters that answer common questions:

| Question | Filter |
|---|---|
| everything the sample did | `Process Name is notes_sync.exe` Include |
| registry writes | `Operation is RegSetValue` Include |
| file writes | `Operation is WriteFile` Include |
| new processes | `Operation is Process Create` Include |
| persistence keys | `Path contains \CurrentVersion\Run` Include |
| what it looked for and did not find | `Result is NAME NOT FOUND` Include |
| DLLs it loaded | `Operation is Load Image` Include |

How Procmon combines filters:

- Include filters on the **same** column are joined with OR: process is A **or** B.
- Filters on **different** columns are joined with AND: process is A **and** operation is RegSetValue.
- **Exclude** filters win over Include filters.

Shortcuts and helpers:

- **Ctrl+E** starts or stops capture. **Ctrl+X** clears the display.
- Right click any cell > **Include** or **Exclude** that value. Fast filtering.
- The toolbar has class buttons for Registry, File System, Network, Process and Thread, and Profiling events.
- **Ctrl+T** opens the Process Tree with every process seen in the capture.
:::

:::advanced
Noise reduction strategy:

1. Keep the default excludes (Procmon, Process Explorer, System, paging file, metadata files, `IRP_MJ_` and `FASTIO_` operations).
2. Capture the run with **no** process filter, so nothing is lost.
3. Afterwards, find the sample and its children in the Process Tree. Note every PID.
4. Include those process names, or better, those PIDs, plus `Parent PID is <sample PID>`.
5. Then narrow by operation and path.

Filters are non destructive, so you can always widen them again, unless you turned on **Filter > Drop Filtered Events**. That option saves memory by discarding hidden events at capture time. Useful for very long runs, but anything it dropped is gone.
:::

:::mistake Including too narrowly
`Process Name is notes_sync.exe` alone hides the `cmd.exe` it started, the dropped `nsync.exe` and the `rundll32.exe` that hosts its DLL. Start wide, find the family in the Process Tree, then include each member. Exclude known noise rather than including only one name.
:::

## How it works: saving and memory

:::beginner
When the run is over, stop capture with Ctrl+E and save with **File > Save**.
:::

:::intermediate
Save options:

- **Events**: all, only those shown by the current filter, or only highlighted ones.
- **Format**: native PML (opens again in Procmon with all detail), CSV (for spreadsheets and scripts), XML (can include stack traces).

Save the full capture as PML even if you also export a filtered CSV. You may need the unfiltered events later.
:::

:::advanced
Procmon keeps events in memory (backed by the page file by default). A capture keeps growing until you stop it or memory runs out. Options:

- **File > Backing Files**: write events to a file instead of virtual memory.
- **Options > History Depth**: cap the number of events kept.
- **Drop Filtered Events**: keep only what matches the filter.

In a VM with 4 GB of RAM, a capture left running for an hour can make the VM sluggish and change the sample's timing. Stop capture once you have what you need.
:::

## In memory and in the CPU

::diagram[user-kernel]

:::beginner
Programs ask Windows to do things for them. Procmon listens where Windows receives those requests, in the kernel.
:::

:::intermediate
Path of a registry write:

1. `notes_sync.exe` calls `RegSetValueExA` (advapi32 / kernelbase).
2. That calls `NtSetValueKey` in `ntdll.dll`.
3. A system call switches to kernel mode.
4. The configuration manager handles it and calls registered callbacks.
5. Procmon's driver records the event and the result.
:::

:::advanced
Since Procmon records at the kernel side, the Path shows the kernel's view. For registry paths it maps the user hive to `HKCU`. On 64-bit Windows, a 32-bit sample writing `HKLM\SOFTWARE\...` is redirected to `HKLM\SOFTWARE\WOW6432Node\...`, and Procmon shows the redirected path. File system redirection for 32-bit programs similarly turns `C:\Windows\System32` into `C:\Windows\SysWOW64`.
:::

## In code and in assembly

From the call in the disassembler to the event in Procmon:

```asm
; notes_sync.exe, stdcall arguments pushed right to left
push    5Ah                 ; cbData = 90 bytes
push    offset szExePath    ; lpData
push    1                   ; dwType = REG_SZ
push    0                   ; Reserved
push    offset szValueName  ; L"NotesSync"
push    [ebp+hKey]          ; HKCU\...\Run, opened before
call    ds:RegSetValueExW
```

```text
14:02:11.5120  notes_sync.exe  2944  RegSetValue
HKCU\Software\Microsoft\Windows\CurrentVersion\Run\NotesSync  SUCCESS
Type: REG_SZ, Length: 90, Data: C:\Users\lab\AppData\Roaming\nsync\nsync.exe
```

:::beginner
The code says "write a text value named NotesSync". Procmon shows exactly that line, with the data.
:::

:::intermediate
`dwType = 1` is `REG_SZ`, a text string. `cbData = 0x5A` = 90 matches `Length: 90` in Procmon. Matching these numbers ties the static call to the dynamic event.
:::

:::advanced
`Length` counts bytes, including the terminating zero. The path has 44 characters. Plus the zero that is 45 characters, and in UTF-16 each takes 2 bytes: 90. When you compute a length from a string, think about the encoding first: the same text is 45 bytes in ANSI and 90 bytes in UTF-16.
:::

## How to observe it

:::beginner
A first Procmon session:

1. Start Procmon as administrator. It starts capturing at once.
2. Press Ctrl+E to stop, Ctrl+X to clear.
3. Ctrl+L: add `Process Name is notes_sync.exe` Include.
4. Ctrl+E to capture, run the sample from cmd, wait.
5. Ctrl+E to stop. Read the events.
:::

:::intermediate
Then answer questions one filter at a time:

- Add `Operation is RegSetValue`. Note each path and data.
- Replace with `Operation is WriteFile`. Note each file.
- Replace with `Operation is Process Create`. Note command lines.
- Check **Tools > Process Activity Summary**, **File Summary** and **Registry Summary** for counts.
:::

:::advanced
Use **Tools > Count Occurrences** on the Path column to find hot spots, and Highlight (Ctrl+H) to colour a path while keeping its context. For timing questions, add the Relative Time or Duration column and look at gaps: a 60 second gap between events from the sample is a sleep or a wait for the network.
:::

## Interpreting what you see

:::beginner
- A `RegSetValue` on a `Run` key by the sample means it wants to start again at logon.
- A `CreateFile` with `Created` then `WriteFile` means a new file was dropped.
:::

:::intermediate
| Events | Interpretation |
|---|---|
| `CreateFile` Created + `WriteFile` in `AppData\Roaming\nsync\nsync.exe`, then `Process Create` of it | dropped and executed a copy |
| `RegQueryValue` many keys under `HKLM\SOFTWARE\Microsoft\Windows NT\CurrentVersion` | reading OS version and product info, normal for many programs |
| `NAME NOT FOUND` on `...\VBoxGuest` then process exit | VM check failed on this VM, sample went on, or did not |
| `QueryDirectory` `C:\Users\lab\Documents\*.docx` then many `ReadFile` | searching for documents |
| `TCP Connect` to `192.0.2.123:80` | network connection, see FakeNet-NG for content |
:::

:::advanced
Reads are not writes. Thousands of `RegOpenKey` and `RegQueryValue` events come from Windows libraries loading (locale, fonts, COM, policy). They are mostly noise. The rare writes and creates are signal. When in doubt, look at the Stack tab: if the frames above `ntdll` are only system DLLs called from the loader, the event is library initialisation, not the sample's own logic.
:::

## Common mistakes

- Starting Procmon after the sample.
- Filtering only by the sample's name and missing its children.
- Reading `CreateFile` as "created a file" without checking OpenResult.
- Treating `BUFFER OVERFLOW` as an exploit.
- Turning on Drop Filtered Events, then realising you filtered out something you needed.
- Leaving capture on for an hour and running out of memory.
- Not saving the PML before restoring the snapshot.

:::exam Two filter rule
When time is short: filter on the sample (and its children), then switch between `Operation is RegSetValue` and `Operation is WriteFile`. Then check `Process Create`. These three views find persistence, dropped files and child processes in most samples.
:::

## How it connects

- `process-monitoring` covers live detail; Procmon covers complete history.
- `registry-analysis` compares before and after states, a summary of the `RegSetValue` events.
- `network-analysis` shows the content behind `TCP Connect` events.
- `anti-analysis` explains the `NAME NOT FOUND` patterns of VM and tool checks.
- `debugging-workflow` uses the Stack tab address to find the code in a debugger.

## You should now be able to

- Explain why Procmon catches short lived events that Process Explorer misses.
- Read Operation, Path, Result and Detail for file, registry, process and network events.
- Tell a file open from a file create using Disposition and OpenResult.
- Build filters with Include and Exclude, and explain how Procmon combines them.
- Reduce noise without losing the sample's child processes.
- Save a capture in PML and CSV and manage memory on long runs.
