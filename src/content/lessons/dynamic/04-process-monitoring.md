---
id: process-monitoring
title: Watching processes with Process Explorer
track: dynamic
order: 4
minutes: 35
summary: Use Process Explorer to follow parent and child processes, catch short lived ones, inspect DLLs, handles, strings and signatures, and know when polling is not enough.
prereqs: running-samples, processes-and-threads, handles-registry-services
concepts: process-explorer, process, pid, thread, handle, dll, certificate, strings, packer, injection
tools: process-explorer, procmon
labs: lab-procmon
---

## In short

- Process Explorer is a much stronger Task Manager: a live tree of processes with parents and children.
- Green rows are new processes, red rows are processes that just ended. Space pauses the view.
- The lower pane shows a process's DLLs (Ctrl+D) or handles (Ctrl+H).
- Properties show the image path, command line, parent, signature status and strings on disk versus in memory.
- It polls once per refresh, so very short lived processes can slip through. Procmon catches those.

## What it is

:::beginner
Process Explorer is a free Microsoft tool (part of Sysinternals). It shows every running program as a tree.

- A program that starts another program is its **parent**.
- The new program is the **child**.
- The tree lets you see "who started whom".

For malware this is gold. A document viewer that starts `cmd.exe`, which starts `powershell.exe`, is a story you can read at a glance.
:::

:::intermediate
Main window:

- **Upper pane**: process list, by default as a tree. Columns such as Process, CPU, Private Bytes, Working Set, PID, Description, Company Name.
- **Lower pane**: details for the selected process. Toggle it with **Ctrl+L**. Switch its mode with **Ctrl+D** (DLLs and mapped files) or **Ctrl+H** (handles).

If the tree is not shown, click the **Process** column header until the indented tree view returns. Sorting by another column flattens the tree.
:::

:::advanced
Process Explorer gets its data by **polling**: at each refresh it asks the kernel for the full list of processes, threads, handles and loaded modules, then compares with the previous list. Changes between two refreshes are shown as highlights. It also loads a driver when run as administrator, which lets it read handle details and some information about protected processes.
:::

## Why it exists

:::beginner
Task Manager shows names and CPU use. It does not show the family tree, the DLLs or the open files. Process Explorer does.
:::

:::intermediate
| Question | Task Manager | Process Explorer |
|---|---|---|
| Parent and child relationship | no tree (only grouping) | full tree |
| Command line | optional column in Details | column and properties |
| Loaded DLLs | no | Ctrl+D |
| Open files, keys, mutexes | no | Ctrl+H |
| Signature check | no | Verify Image Signatures |
| Strings in memory | no | Properties, Strings tab |
| Highlight new and ended processes | no | green and red |
:::

:::advanced
Typical malware behaviours that Process Explorer makes visible:

- **Spawning**: `notes_sync.exe` → `cmd.exe /c ...` → a dropped binary.
- **Self deletion**: the sample starts `cmd.exe /c del ...` and ends. The child outlives the parent, so it shows at the root of the tree.
- **Hollowing hints**: a process named like a system program (`svchost.exe`) but with an unusual parent, a user folder image path, or memory strings that do not match its file.
- **Mutexes**: a handle of type Mutant with an odd name is a classic indicator used to avoid running twice.
:::

## How it works: the tree and the colours

::diagram[process-states]

:::beginner
Colours tell you what just happened:

- **Green**: a process that just started.
- **Red**: a process that just ended. After the next refresh it disappears.

Press **Space** to pause the refresh. The list freezes so you can read it. Press Space again to continue.
:::

:::intermediate
Default colours (change them in **Options > Configure Colors**):

| Colour | Meaning |
|---|---|
| Green | new object (process or DLL) |
| Red | deleted object |
| Light blue | processes running as your own account |
| Pink | services |
| Purple | packed images (Process Explorer's guess based on the file) |
| Dark grey | suspended processes |

Two timing settings matter:

- **View > Update Speed**: how often it polls. 1 second is the default.
- **Options > Difference Highlight Duration**: how many refreshes green and red stay visible. Raise it to several seconds during analysis so short events stay on screen.
:::

:::advanced
The colours are differences between two polls. With a 1 second update speed:

- A process that lives 3 seconds is seen in about three polls, so it appears green, then normal, then red.
- A process that lives 300 ms may fall entirely between two polls. It is never listed.

Raising the highlight duration keeps red rows visible longer, but it cannot show a process that was never sampled. For that you need an event based tool: Procmon's `Process Create` and `Process Exit` events, or its **Tools > Process Tree** view, which lists every process seen during the capture with its start and end time.
:::

## How it works: the lower pane

:::beginner
Click a process. The lower pane shows its parts:

- **DLL view** (Ctrl+D): the libraries it loaded.
- **Handle view** (Ctrl+H): the things it holds open, like files and registry keys.
:::

:::intermediate
**DLL view** columns to add: Name, Description, Company Name, Path, Verified Signer, Base, Image Base.

Look for:

- DLLs loaded from user folders (`C:\Users\lab\AppData\...`) instead of `C:\Windows\System32`
- network DLLs such as `wininet.dll`, `winhttp.dll`, `ws2_32.dll` in a program that should not talk to the network
- a sample DLL inside `rundll32.exe` or `svchost.exe`

**Handle view** shows Type and Name:

| Type | Example Name | Why it matters |
|---|---|---|
| File | `C:\Users\lab\AppData\Roaming\nsync\log.dat` | file it keeps open |
| Key | `HKCU\Software\NotesSync` | config location |
| Mutant | `\Sessions\1\BaseNamedObjects\MIH-nsync-01` | single instance marker, strong indicator |
| Process | `notes_sync.exe(2944)` | holds a handle to another process |
| Section | `\BaseNamedObjects\...` | shared memory |

**Find > Find Handle or DLL** (Ctrl+F) searches all processes, for example for every process holding a handle to the mutex name.
:::

:::advanced
A handle to **another process** with write rights is worth a second look, because writing into another process is the first step of injection. Process Explorer's handle view shows the target. Combine with Procmon and later the debugger to see whether the sample called `OpenProcess`, `VirtualAllocEx`, `WriteProcessMemory` and `CreateRemoteThread` on it.

DLL view also helps with packers: a packed sample often loads few DLLs at start, then more once the unpacked code runs. Watching new green DLL rows appear after a few seconds is a hint that the real code has started.
:::

## How it works: process properties

:::beginner
Double click a process to open its properties. The most useful tabs:

- **Image**: where the file is, how it was started, who started it.
- **Strings**: readable text inside the file or the memory.
- **TCP/IP**: network connections.
:::

:::intermediate
**Image tab** fields:

- Path: the exact file on disk.
- Command line: arguments it received.
- Current directory.
- Parent: name and PID of the parent at start.
- User and Started time.
- **Verify** button: checks the digital signature.

**Strings tab** has two choices:

- **Image**: strings in the file on disk.
- **Memory**: strings in the process memory right now.

If Memory shows far more readable text than Image (URLs, commands, registry paths), the file was packed or encrypted, and the code unpacked itself at runtime.

**Signatures**: turn on **Options > Verify Image Signatures** and add the **Verified Signer** column. Most samples are not signed. "(No signature was present)" on a program claiming to be from a well known vendor is suspicious, though unsigned alone is not proof of malice.
:::

:::advanced
Details analysts check on the Image tab:

- **Parent** text says "Non-existent Process" when the parent has ended. The Parent PID can later be reused by an unrelated process, so trust the tree only for live relationships.
- **Path vs name**: `svchost.exe` must live in `C:\Windows\System32` and be started by `services.exe`. Anything else is a red flag.
- **Threads tab**: each thread's start address. A thread starting in a region that is not part of any module (no module name, just an address) suggests injected or unpacked code.
- **Right click > Create Dump**: writes a memory dump of the process. Useful to capture an unpacked payload for static analysis later. Treat the dump as a live sample.
:::

:::warn VirusTotal option
Options > VirusTotal.com can send hashes of all running images to VirusTotal, and can be set to submit unknown files. Keep it off on a lab VM with private samples.
:::

## In memory and in the CPU

::diagram[address-space]

:::beginner
Each process has its own private memory. Process Explorer shows what is inside it: the main program, the DLLs, and the text found in memory.
:::

:::intermediate
Working Set and Private Bytes columns show memory use. A sample that allocates a large private region and then shows new memory strings is often unpacking.
:::

:::advanced
Memory strings come from committed, readable pages. A string that exists only in an encrypted form in the file but in clear form in memory proves the decryption already ran. Note the time you saw it, because the sample may wipe it again.
:::

## In code and in assembly

APIs whose effects Process Explorer makes visible, as you would see them in an import list or a disassembler:

```asm
call    ds:CreateMutexA        ; new Mutant handle in the handle view
call    ds:CreateProcessA      ; new child process in the tree
call    ds:LoadLibraryA        ; new DLL row (green) in the DLL view
call    ds:OpenProcess         ; new Process handle in the handle view
```

:::beginner
Each call leaves a mark you can see in the tool.
:::

:::intermediate
For `CreateMutexA`, the third argument is the name. Static strings often show the name already, for example `MIH-nsync-01`. Search for it with Ctrl+F while the sample runs to confirm.
:::

:::advanced
A mutex name can be generated from the computer name or a hash. Then the static string is a format such as `Global\%08X`, and only the live handle view shows the final value.
:::

## How to observe it

::widget[process-tree]

:::beginner
Before you run the sample:

1. Open Process Explorer as administrator.
2. Show the tree.
3. Raise Difference Highlight Duration.
4. Then run the sample from cmd and watch under `cmd.exe`.
:::

:::intermediate
Recommended columns (View > Select Columns):

- Process Image: Image Path, Command Line, Verified Signer, Integrity Level, Company Name
- Process Performance: CPU, Private Bytes, Threads

Pause with Space whenever something new appears, read it, then continue.
:::

:::advanced
For a sample that spawns and ends quickly, run Procmon at the same time. Use Process Explorer for live detail on what survives (DLLs, handles, memory strings), and Procmon for the complete list of what started and ended.
:::

::widget[process-sim]

## Interpreting what you see

:::beginner
- A child of your sample is part of the sample's behaviour.
- A red row that vanished is still evidence. Note its name and time.
:::

:::intermediate
| Observation | Interpretation |
|---|---|
| `cmd.exe /c ping 127.0.0.1 -n 3 & del notes_sync.exe` | delay then self delete |
| new `notes_sync.exe` from `AppData\Roaming` | copied itself and restarted from the new path |
| memory strings show `http://sync.notes-cloud.example/api` but image strings do not | runtime unpacking or decoding |
| Mutant `MIH-nsync-01` | single instance marker, good IOC |
| `svchost.exe` with parent `notes_sync.exe` | very suspicious, real svchost comes from services.exe |
:::

:::advanced
Be careful with names. Malware may pick names close to system programs (`svch0st.exe`, `scvhost.exe`) or the exact same name in another folder. Always check the full path and the parent. A correct path with a wrong parent is still suspicious.
:::

## Common mistakes

:::mistake "It is not in the list, so it never ran"
Process Explorer polls. A process that lived for a fraction of a second can be missed. Check Procmon's Process Create events.
:::

- Sorting by CPU and losing the tree.
- Leaving Difference Highlight Duration at its default and missing red rows.
- Trusting the name without the path.
- Forgetting to run as administrator, so handle details are incomplete.
- Using the VirusTotal option with private samples.

:::exam Quick checks
Space to pause, Ctrl+L for the lower pane, Ctrl+D for DLLs, Ctrl+H for handles, double click for properties, Strings tab Image versus Memory. These answer most "what did it start and what did it load" questions in seconds.
:::

## How it connects

- `procmon` gives the complete event history that Process Explorer cannot.
- `processes-and-threads` and `handles-registry-services` explain what processes, threads and handles are.
- `anti-analysis` explains why some samples look for `procexp.exe` and similar names.
- `debugger-fundamentals` lets you attach to a process you found here.

## You should now be able to

- Read a process tree and explain each parent and child relationship.
- Set update speed and difference highlight duration for analysis, and pause the view.
- Use the DLL and handle views to find loaded libraries, open files, keys and mutexes.
- Compare image and memory strings to detect runtime unpacking.
- Verify signatures and judge what "unsigned" means and does not mean.
- Explain why polling misses short lived processes and which tool fills the gap.
