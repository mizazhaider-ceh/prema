---
id: debugger-fundamentals
title: Debugger fundamentals
track: debugging
order: 1
minutes: 40
summary: Explain what an assembly level debugger does, choose between user and kernel debugging and between opening and attaching, and know where the debugger first stops and what the loader has already done by then.
prereqs: dynamic-methodology, loading-an-image, virtual-memory, user-and-kernel
concepts: debugger, user-mode, kernel-mode, process, thread, virtual-memory, page, page-table, loader, entry-point, tls-callback, peb, exception, breakpoint
tools: x32dbg, ida-free, ghidra
labs: lab-debugger-password
---

## In short

- A debugger runs a program under control: it can pause it, show every register and byte, and change them.
- Assembly level debuggers need no source code. Malware analysis uses user mode debuggers such as x32dbg; kernel debugging needs WinDbg and usually two systems.
- The sample really runs while you debug it. Use the same lab safety as any dynamic run.
- Opening a program lets you see its whole start but triggers more anti-debug checks; attaching skips the start.
- By the time x32dbg first stops, Windows and the loader in `ntdll.dll` have already mapped the image, loaded DLLs and built the PEB. Your code starts at the entry point, after that.

## What it is

:::beginner
A debugger is a remote control for a running program.

- **Pause**: freeze the program at any moment.
- **Look**: read its registers, memory and stack.
- **Step**: run one instruction at a time.
- **Change**: edit a value or an instruction, then continue.

When you write code in an IDE, you use a **source level** debugger: it shows your C lines and variable names. Malware comes without source, so you use an **assembly level** debugger: it shows machine instructions and raw memory.
:::

:::intermediate
| Kind | Shows | Needs | Example |
|---|---|---|---|
| Source level | source lines, variables | source and debug symbols | Visual Studio debugger |
| Assembly level (low level) | instructions, registers, memory | only the binary | x64dbg, OllyDbg, WinDbg, IDA debugger |

Common debuggers:

| Debugger | Notes |
|---|---|
| **x64dbg** | open source; `x32dbg.exe` for 32-bit and `x64dbg.exe` for 64-bit targets; actively maintained |
| Immunity Debugger | 32-bit only, Python 2 scripting, no longer maintained |
| OllyDbg | classic 32-bit user mode debugger, old |
| WinDbg | Microsoft; user mode and kernel mode; command driven |
| IDA debugger | debugging inside the disassembler, nice when you already have an IDA database |
| gdb | mainly Linux and other Unix like systems |

This track uses x32dbg because exam samples are 32-bit Windows programs.
:::

:::advanced
How a Windows user mode debugger works under the hood:

- It starts the target with `CreateProcess` and the `DEBUG_ONLY_THIS_PROCESS` flag, or attaches with `DebugActiveProcess`.
- Windows then sends it **debug events** through `WaitForDebugEvent`: process created, thread created, DLL loaded, exception, debug string, thread exit, process exit.
- While the debugger handles an event, **all threads of the target are frozen**.
- The debugger resumes the target with `ContinueDebugEvent`, saying whether it handled an exception or passes it on.
- Reading and writing memory uses `ReadProcessMemory` / `WriteProcessMemory`. Registers use `GetThreadContext` / `SetThreadContext` per thread.

Breakpoints and single stepping are built on exceptions (`INT3`, the trap flag, debug registers). See `breakpoints` and `exceptions-and-patching`.
:::

## Why it exists

:::beginner
Static analysis tells you what the code **could** do. Monitors tell you what it **did**. A debugger shows **how** it did it, value by value. It is the tool for questions like "what password is it comparing against?"
:::

:::intermediate
Debugging is easier than pure assembly reading because you see real values:

- A pointer in IDA is just `[ebp+var_10]`. In the debugger you see the address and the string it points to.
- A decryption loop takes an hour to reverse by hand. In the debugger you break after it and read the result.
- An indirect `call eax` has no target in IDA. In the debugger, `EAX` holds the target.

The best workflow combines both: understand the structure in IDA or Ghidra, then use the debugger at chosen points. Do not try to understand everything. Focus on the questions you need answered.
:::

:::advanced
A debugger also lets you **experiment** with code paths: change a flag before a jump and see the other branch, change an argument and see how a function reacts. That turns hypotheses about control flow into tested facts. The price: the sample runs with your changes, so you must restore the snapshot afterwards, and timing based checks may notice you.
:::

## How it works: user mode and kernel mode

::diagram[user-kernel]

:::beginner
- **User mode** is where normal programs run. A user mode debugger controls one program.
- **Kernel mode** is where Windows itself and drivers run. A kernel debugger can freeze the whole operating system.

Freezing the whole system includes the debugger itself, so kernel debugging normally uses **two** systems: one runs the debugger, the other is being debugged.
:::

:::intermediate
| | User mode debugging | Kernel mode debugging |
|---|---|---|
| Target | one process | the whole OS, all processes, drivers |
| Systems | one | two (host and target), often a VM as target |
| Tool | x64dbg, OllyDbg, WinDbg | WinDbg |
| Typical use | malware EXEs and DLLs | rootkits, drivers, OS internals |
| Setup | open the file | enable debugging on the target, connect by network, serial or USB |

Almost all malware analysis on samples like the ones in this academy happens in user mode.
:::

:::advanced
For kernel debugging, the target is configured with `bcdedit /debug on` and a transport (network debugging with a key, or a serial pipe for a VM). WinDbg on the host connects and can break into the target at any time. When the target is broken in, its clock, scheduler and all user processes stop. Malware that installs a driver may need this level, because user mode debuggers cannot step into kernel code.
:::

:::warn The sample really runs
Every instruction you let run is real execution on the VM. Debug only in the isolated analysis VM, start FakeNet-NG if the code may touch the network, and restore the snapshot afterwards. Pressing Run (F9) by accident can let the whole sample run.
:::

## How it works: opening versus attaching

:::beginner
Two ways to start:

- **Open** (File > Open, F3): the debugger starts the program itself. You see it from the very beginning.
- **Attach** (File > Attach, Alt+A): the program already runs. The debugger joins in.
:::

:::intermediate
| | Open | Attach |
|---|---|---|
| See the start | yes, from the first instruction | no, everything before is missed |
| Pass arguments | yes, File > Change Command Line | no, already started |
| Anti-debug | more checks fire (PEB flags from creation, heap flags) | some creation time checks are avoided |
| Speed | slower start | fast |
| When to use | default choice | sample unpacks then waits, or shows a dialog you want to catch |

Run the debugger as administrator so it can attach to processes running with higher rights and so the sample gets the same rights as in your monitor runs.
:::

:::advanced
On open, Windows marks the process as debugged from creation. `PEB.BeingDebugged` is 1, and `PEB.NtGlobalFlag` usually gets heap debugging flags (`0x70`). On attach, `BeingDebugged` is set too, but the heap flags are not, since the heap already exists. After attaching, x32dbg breaks in a fresh thread that Windows creates in the target to deliver the break (`DbgUiRemoteBreakin` in ntdll). That thread is not the sample's own code. Switch to the main thread in the Threads tab (Alt+T) before stepping.
:::

## How it works: where the debugger first stops

::diagram[loader-steps]

:::beginner
When you open a program, x32dbg stops a few times before your code:

1. **System breakpoint**: inside Windows' own startup code in `ntdll.dll`.
2. **TLS callbacks** (if the program has them and you asked to stop there).
3. **Entry point**: the first instruction of the program's own code.

Press **F9** to run from one stop to the next. Look at the title bar or the status bar: it says where you are, for example `ntdll.dll` or `trainer01.exe`.
:::

:::intermediate
Where it stops is set in **Options > Preferences > Events**. Useful settings:

| Event | Meaning | Recommendation |
|---|---|---|
| System Breakpoint | ntdll's initial break, before any program code | on |
| TLS Callbacks | before the entry point, if the PE has a TLS directory | on for malware |
| Entry Breakpoint | at `AddressOfEntryPoint` | on |
| DLL Entry | at each DLL's entry | off unless analysing a DLL |

The **entry point** is `image base + AddressOfEntryPoint`. Example: base `0x00400000`, entry RVA `0x1230` gives `0x00401230`. If ASLR moved the image to `0x00A00000`, the entry is `0x00A01230`. The RVA stays the same.

For programs written in C, the entry point is usually the C runtime start function, not `main` or `WinMain`. The CRT sets up the heap, arguments and globals, then calls `main`.
:::

:::advanced
**TLS callbacks** are functions listed in the PE's TLS directory. The loader calls them for the process attach event **before** the entry point. Malware puts anti-debug checks or unpacking there precisely because a naive analyst only stops at the entry point. With TLS Callbacks enabled, x32dbg breaks at each one.

The system breakpoint happens inside the loader's initialisation (`LdrpDoDebuggerBreak` in ntdll). At that moment the EXE and `ntdll.dll` are mapped, and the loader has started its work. Setting breakpoints in the EXE here is fine, because its code is already mapped at its final address.
:::

## How it works: what the loader already did

:::beginner
Before your program's first instruction, Windows did a lot of work for it:

- created the process and gave it an ID (PID)
- copied the program into memory
- loaded the DLLs it needs
- created the first thread with its stack
- filled the table of imported function addresses
:::

:::intermediate
The split of work:

| Who | What |
|---|---|
| Kernel (process creation) | creates the process object and PID, maps the EXE and `ntdll.dll`, creates the PEB and the first thread with its TEB and stack |
| Loader in `ntdll.dll` (user mode) | the first user mode code to run; initialises the process heap, loads every imported DLL, resolves imports into the IAT, applies relocations if rebased, runs TLS callbacks and each DLL's `DllMain` |
| Then | jumps to the EXE's entry point |

So the loader is the most important DLL in every process. Any breakpoint you set before the entry point is likely to land in it.
:::

:::advanced
Practical consequences:

- Imports are already resolved at the entry point. In x32dbg, `call dword ptr [<&CreateFileW>]` shows the real address of `CreateFileW` in `kernelbase.dll` or `kernel32.dll`.
- A DLL's `DllMain` runs during the loader phase. If a malicious DLL is imported by the EXE, its code runs before the EXE's entry point.
- Breaking "inside ntdll" during startup shows loader internals, not the sample. Unless you study the loader itself, run to the entry point first. **Debug > Run to user code** (Alt+F9) is the quick way out of system code later.
:::

## In memory and in the CPU

::diagram[virtual-memory]

:::beginner
Every process thinks it has a huge private memory, starting at address 0. That is **logical** (virtual) memory. The real chips are **physical** memory. Windows keeps a table that maps one to the other.

So the address `0x00401000` in your debugger is a virtual address of this one process. Another process can use the same address for something else.
:::

:::intermediate
- Memory is managed in **pages** of 4 KB (`0x1000` bytes).
- Each virtual page maps to a physical **page frame**, or to nothing, or to the page file.
- The mapping is stored in **page tables**, one set per process. The CPU uses them on every memory access.
- A 32-bit process normally has user addresses from `0x00010000` up to about `0x7FFEFFFF` (2 GB). The upper part belongs to the kernel and is not accessible from user mode.

The debugger's **Memory Map** tab (Alt+M) lists the regions of this process: the EXE and its sections, DLLs, stacks, heaps and other allocations, each with its protection.
:::

:::advanced
On x86 with paging, the CR3 register points to the current process's top level page table. A context switch to another process loads a new CR3, so the same virtual address resolves to a different physical frame. Each page table entry also carries protection bits (present, writable, user accessible, and on modern CPUs no-execute). That is why a memory breakpoint in x64dbg works by changing page protection (guard pages), and why it covers a whole page, not one byte.

A 32-bit program marked large address aware can use up to 4 GB of user space on 64-bit Windows. Do not assume every address above `0x80000000` is kernel in that case.
:::

## In code and in assembly

What the first stop at the entry point of a small C program looks like (simplified):

```asm
trainer01.exe entry (EIP = 00D11230 in this run)
00D11230  call    trainer01.00D11850      ; CRT security cookie setup
00D11235  jmp     trainer01.00D110A0      ; CRT startup, later calls main
```

:::beginner
Do not panic if the entry point does not look like your program. It is start up code from the compiler. Your real `main` is a few calls deeper.
:::

:::intermediate
To find `main` quickly: look in IDA or Ghidra, which often label `main` or `WinMain`. Note its RVA, then go to `base + RVA` in x32dbg with Ctrl+G and set a breakpoint there (F2).
:::

:::advanced
The CRT start function calls `main(argc, argv, envp)`. A recognisable pattern is three pushes or loads of arguments followed by a call, then a call to `exit` with the return value. Spotting this pattern in the debugger is faster than stepping through the CRT.
:::

## How to observe it

::widget[debugger]

:::beginner
In the simulator: open the program, watch the stops (system breakpoint, entry), and read the module name each time.
:::

:::intermediate
First steps in a real session:

1. Restore snapshot, start FakeNet-NG if relevant.
2. x32dbg as administrator, F3 to open the sample.
3. F9 until the status shows the entry breakpoint in the sample module.
4. Alt+M to look at the memory map. Alt+E (Symbols) to see the module list and bases.
5. Set breakpoints, then continue.
:::

:::advanced
Read the Log tab (Alt+L). It records every DLL load with its base, every breakpoint hit and every exception. It is the debugger's own event timeline and a good source for your notes.
:::

## Interpreting what you see

::diagram[debugger-panes]

:::beginner
- The module name in the title tells you **whose code** you are looking at.
- `ntdll.dll` or `kernel32.dll`: Windows code. `trainer01.exe`: the program.
:::

:::intermediate
| What you see | Meaning |
|---|---|
| stopped in `ntdll.dll`, "System breakpoint" | loader startup, not the sample yet |
| stopped at the sample, "entry breakpoint" | first instruction of the image |
| stopped before entry in the sample, TLS callback | code that runs before the entry point, check it |
| stopped in a thread at `DbgUiRemoteBreakin` | you attached; switch threads |
:::

:::advanced
If the sample exits before the entry breakpoint, something ran earlier: a TLS callback or a `DllMain` of a DLL it imports. Enable TLS and DLL entry breaks and open it again.
:::

## Common mistakes

:::mistake "The debugger is safe because it pauses"
It pauses only where you tell it to. Between breakpoints the sample runs at full speed.
:::

- Using x64dbg on a 32-bit sample, or x32dbg on a 64-bit one. Use the matching one.
- Stepping in ntdll at the system breakpoint and thinking it is the sample.
- Forgetting that TLS callbacks run before the entry point.
- Attaching and stepping in the injected break thread.
- Running the debugger without admin rights and getting different behaviour than in monitor runs.

:::exam First minute routine
F3, F9 to the entry breakpoint, check the module name, check the base in Symbols, convert your IDA address with base + RVA, F2 on it, F9.
:::

## How it connects

- `loading-an-image` and `virtual-memory` explain what the loader and page tables do.
- `breakpoints` explains how the debugger stops where you want.
- `stepping` explains how to move one instruction at a time.
- `debugger-layout` explains each pane you see.
- `anti-analysis` explains the checks that notice a debugger.

## You should now be able to

- Explain the difference between source level and assembly level debugging.
- Explain why kernel debugging normally needs two systems and which tool is used.
- Choose between opening and attaching, and list what each gains and loses.
- Name the stops x32dbg makes before the entry point and configure them.
- Compute an entry point address from the base and `AddressOfEntryPoint`.
- Describe what the kernel and the ntdll loader did before your first instruction.
- Explain virtual versus physical memory and why debugger addresses are per process.
