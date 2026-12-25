---
id: processes-and-threads
title: Processes and threads
track: windows
order: 1
minutes: 35
summary: Tell a file on disk from a running process, follow a thread through its states, and find the PID, PEB, TEB and threads of a sample in Process Explorer and x32dbg.
prereqs: how-computers-run-programs, stack-and-heap
concepts: process, thread, pid, peb, teb, process-states, scheduler, context-switch, process-explorer
tools: process-explorer, x32dbg
labs: lab-procmon
---

## In short

- An executable is a file. A process is a running instance of that file, with its own memory and its own ID (the PID).
- A process does not run code by itself. Threads run code. Every process has at least one thread.
- The scheduler gives each thread a short turn on a CPU core. A context switch saves one thread's registers and loads another's.
- Windows keeps one PEB per process and one TEB per thread. Both live in user memory, so code (and malware) can read them.
- Process Explorer shows all of this: the tree of processes, PIDs, threads, DLLs and handles.

## What it is

:::beginner
Think of a recipe book and a kitchen.

- The recipe on paper is the **executable** (`notes_sync.exe`). It does nothing on its own.
- Cooking that recipe is the **process**. It needs a kitchen, pans and ingredients. Windows gives it memory, handles and an ID.
- The cooks are the **threads**. A kitchen can have one cook or many. The cooks share the same kitchen.

You can cook the same recipe in two kitchens at once. That is two processes from one file.
:::

:::intermediate
An executable and a process are different things. The table compares them.

| | Executable | Process |
|---|---|---|
| What it is | A file (PE format) | A running instance |
| Where it lives | On disk | In memory |
| Name | A file name | A PID (plus the image name) |
| Code | Holds machine code | Executes machine code (through threads) |
| Resources | None | Memory, handles, a token, threads |
| Count | Usually one file | Many processes can come from one file |
| State | Passive | New, ready, running, waiting, terminated |

- Windows calls the mapped file in memory the **image**. That is why tools say "image path" and "image base".
- A **thread** is the unit of execution. It has its own registers (EIP, ESP and the rest), its own stack and its own TEB.
- All threads of one process share the same virtual address space, the same handles and the same global variables.
:::

:::advanced
- In the kernel, a process is an `EPROCESS` object and a thread is an `ETHREAD` object. User mode cannot touch these. It sees the user-mode mirrors: the PEB and the TEBs.
- A process is a container: an address space (described by its page tables), a handle table, a security token, a list of threads and some accounting. Code only runs when a thread is scheduled.
- PIDs and thread IDs (TIDs) come from the same pool and are multiples of 4. PID 0 is the System Idle Process. PID 4 is the System process, whose threads run only in kernel mode.
- IDs are reused. A PID that you wrote down an hour ago may now belong to another program. Always record the image path and start time too.
:::

::diagram[file-vs-process]

## Why it exists

:::beginner
- Many programs run at the same time. Each one must feel like it has the computer to itself.
- If one program crashes, the others should keep running.
- One program should not read another program's memory by accident.

The process is the wall around each program. The thread is the worker inside the wall.
:::

:::intermediate
- **Isolation**: each process has its own address space. Address `0x00403000` in one process is unrelated to `0x00403000` in another.
- **Resource control**: the operating system decides how much memory, CPU time and access each process gets.
- **Concurrency**: threads let one program do several things at once. A downloader can wait for the network on one thread while its window stays responsive on another.
- **Accounting and security**: every process has an owner (a token). Access checks use it.
:::

:::advanced
- Without isolation, a single bad pointer could corrupt the kernel or another program. Separate page tables make that impossible by default.
- Threads are cheap compared to processes. A new thread needs a stack, a TEB and a kernel object. A new process needs a whole address space, a loader run and its DLLs.
- This is why malware that wants to run inside another program uses a thread in that program (remote thread creation) instead of a new process. Analysts watch for exactly that API pattern.
:::

## How it works

### Process states

::diagram[process-states]

:::beginner
A process moves through five simple states.

- **New**: it is being created.
- **Ready**: it could run, but it waits for a free CPU.
- **Running**: its instructions are executing right now.
- **Waiting**: it waits for something, like a key press, a file or the network.
- **Terminated**: it has finished.
:::

:::intermediate
The common path is: new, ready, running, then back and forth.

- Running to **ready**: its time slice ended, another thread gets the CPU.
- Running to **waiting**: it called something that blocks, such as `Sleep(5000)`, `WaitForSingleObject`, or `recv` on a socket.
- Waiting to **ready**: the event happened (timer expired, data arrived).
- Running to **terminated**: it returned from its entry point or called `ExitProcess`.

Most processes spend most of their time waiting. A healthy Notepad uses almost 0 percent CPU.
:::

:::advanced
- Windows schedules **threads**, not processes. The five states above are the textbook model. Real Windows thread states are: Initialized (0), Ready (1), Running (2), Standby (3), Terminated (4), Waiting (5), Transition (6), DeferredReady (7).
- Standby means "chosen to run next on a given core". Transition means "ready, but its kernel stack is paged out".
- A process with every thread waiting looks idle. A process with no threads left is gone, even if its object still exists because someone holds a handle to it.
- A sample that calls `Sleep` with a huge value sits in the waiting state. In a sandbox that looks like "nothing happens". That is a known way to outwait short analysis runs.
:::

### Threads, the scheduler and the context switch

::diagram[threads-context]

:::beginner
One CPU core can only run one thread at a time. Windows switches between threads very fast, many times per second. It looks like everything runs at once.

Before switching, Windows writes down where the thread was (its registers). Later it puts those values back, and the thread continues as if nothing happened.
:::

:::intermediate
- The **scheduler** picks the next thread. It uses priority first, then takes turns among threads of equal priority.
- Each thread runs for a **quantum** (a time slice of a few milliseconds) unless it blocks earlier.
- A **context switch** saves the current thread's context and restores another one:
  - all general registers (EAX to EDI, ESP, EBP), EIP and EFLAGS,
  - segment and floating point or SIMD state,
  - and, if the new thread belongs to a **different process**, the page table base (CR3 on x86), so the address space changes too.
- Switching between two threads of the same process keeps the address space. That is cheaper.
:::

:::advanced
- The saved register set is a `CONTEXT` structure. A debugger reads it with `GetThreadContext` and writes it with `SetThreadContext`. When x32dbg shows registers, it shows the saved context of the selected thread.
- Loading a new CR3 invalidates cached address translations (TLB entries) for the old process. Kernel pages marked global survive.
- `SetThreadContext` on a suspended thread changes where it continues. Debuggers use this to change EIP. Some malware uses the same API on a thread of a process it created suspended (`CREATE_SUSPENDED`, flag `0x00000004`). The sequence `CreateProcess` (suspended), `WriteProcessMemory`, `SetThreadContext`, `ResumeThread` is a classic analyst red flag.
:::

### PEB and TEB

:::beginner
Windows keeps two info cards in the program's own memory.

- The **PEB** (Process Environment Block): one per process. It says things like "where is my image" and "is a debugger attached".
- The **TEB** (Thread Environment Block): one per thread. It says things like "where is my stack" and "what is my thread ID".
:::

:::intermediate
Useful fields of the 32-bit PEB:

| Offset | Field | Meaning |
|---|---|---|
| `0x002` | `BeingDebugged` | 1 if a user-mode debugger is attached |
| `0x008` | `ImageBaseAddress` | Where the EXE is loaded |
| `0x00C` | `Ldr` | List of loaded modules |
| `0x010` | `ProcessParameters` | Command line, image path, environment |
| `0x018` | `ProcessHeap` | The default heap |
| `0x068` | `NtGlobalFlag` | Heap debug flags (changed under a debugger) |

Useful fields of the 32-bit TEB:

| Offset | Field | Meaning |
|---|---|---|
| `0x000` | `ExceptionList` | Head of the SEH chain |
| `0x004` | `StackBase` | Top (highest address) of this thread's stack |
| `0x008` | `StackLimit` | Lowest committed stack address so far |
| `0x018` | `Self` | Linear address of this TEB |
| `0x020` | `ClientId` | PID at `0x20`, TID at `0x24` |
| `0x030` | `ProcessEnvironmentBlock` | Pointer to the PEB |
| `0x034` | `LastErrorValue` | What `GetLastError` returns |
:::

:::advanced
- In 32-bit code the FS segment points at the current thread's TEB. So `fs:[0x30]` is the PEB and `fs:[0x18]` is the TEB address itself.
- In 64-bit code GS plays this role: `gs:[0x30]` is the TEB `Self` field and `gs:[0x60]` is the PEB. Field offsets also change: the x64 PEB has `ImageBaseAddress` at `0x10`, `Ldr` at `0x18`, `ProcessHeap` at `0x30` and `NtGlobalFlag` at `0xBC`.
- A 32-bit process on 64-bit Windows (WOW64) has two PEBs and two TEBs per thread: a 64-bit set used by the WOW64 layer and a 32-bit set used by your code. x32dbg shows the 32-bit ones.
- Because PEB and TEB live in user memory, any code in the process can read and also **write** them. Values there are hints, not proof.
:::

## In memory and in the CPU

:::beginner
- Every thread has its own stack. Threads of one process share the heap and global data.
- The CPU only knows "the current thread". EIP says which instruction it runs next. ESP says where the top of its stack is.
:::

:::intermediate
A 32-bit process with two threads might look like this in memory.

```text
0x00400000  notes_sync.exe image (shared by all threads)
0x00190000  stack of thread 1 (main thread)
0x006A0000  process heap (shared)
0x00E40000  stack of thread 2 (worker)
0x75xxxxxx  kernel32.dll, kernelbase.dll ...
0x77xxxxxx  ntdll.dll
            PEB (one), TEB of thread 1, TEB of thread 2
```

- Two threads can run the same function at the same time. Each one uses its own stack, so local variables do not collide.
- Global variables are shared. Two threads writing the same global without a lock is a race condition.
:::

:::advanced
- The default stack size of the main thread comes from the PE optional header: `SizeOfStackReserve` (often `0x100000`, 1 MB) and `SizeOfStackCommit` (often `0x1000`). New threads use the same defaults unless `CreateThread` asks for another size.
- Only a small part of the stack is committed at first. A guard page sits below it. Touching the guard page commits more stack. That is why `TEB.StackLimit` changes over time while `TEB.StackBase` stays fixed.
- Exact addresses change from run to run because of ASLR. Read them from the debugger, not from notes.
:::

## In code and in assembly

:::beginner
Code can ask Windows for its own IDs with simple API calls: `GetCurrentProcessId()` and `GetCurrentThreadId()`. Code can start a new thread with `CreateThread`.
:::

:::intermediate
Starting a worker thread in C (shown only, not runnable here):

```c
#include <windows.h>

DWORD WINAPI worker(LPVOID param) {
    /* runs on its own thread, with its own stack */
    Sleep(1000);
    return 0;
}

int main(void) {
    DWORD tid = 0;
    HANDLE h = CreateThread(NULL, 0, worker, NULL, 0, &tid);
    WaitForSingleObject(h, INFINITE);   /* main thread waits */
    CloseHandle(h);
    return 0;
}
```

- In a disassembler, look for the third argument of `CreateThread`. That is the **start address**. Follow it to find the thread's code.
- With stdcall, arguments are pushed right to left, so the start address is the third push counted back from the call:

```asm
push  eax                  ; lpThreadId
push  0                    ; dwCreationFlags
push  0                    ; lpParameter
push  offset worker        ; lpStartAddress  <- follow this
push  0                    ; dwStackSize
push  0                    ; lpThreadAttributes
call  dword ptr [__imp__CreateThread@24]
```
:::

:::advanced
How `GetCurrentProcessId` is implemented in 32-bit user mode. No system call is needed, the value is in the TEB:

```asm
mov   eax, dword ptr fs:[0x18]     ; EAX = TEB (Self)
mov   eax, dword ptr [eax+0x20]    ; ClientId.UniqueProcess = PID
ret
```

Code that reads the PEB directly instead of calling an API:

```asm
mov   eax, dword ptr fs:[0x30]     ; EAX = PEB
movzx eax, byte ptr [eax+2]        ; PEB.BeingDebugged
test  eax, eax
jnz   debugger_found
```

- Seeing `fs:[0x30]` in a sample is a strong hint. It is used to find loaded modules without imports (through `PEB.Ldr`) or to check for a debugger.
- The same check through an API is `IsDebuggerPresent`, which reads the very same byte.
:::

## How to observe it

::widget[process-tree]

:::beginner
Open Process Explorer before you start a sample.

- The main view is a **tree**. A child process sits under its parent.
- Each row shows the image name, the PID, CPU use and memory.
- Green rows are new processes. Red rows are processes that just exited.
- Double-click a process to open its properties.
:::

:::intermediate
Useful Process Explorer views:

| What | How | What you learn |
|---|---|---|
| Image tab | Double-click a process | Path, command line, parent, start time, signature |
| Threads tab | Properties, Threads | TIDs, start addresses, CPU per thread |
| DLL view | `Ctrl+D` | Loaded modules and their paths |
| Handle view | `Ctrl+H` | Open files, keys, mutexes, threads |
| Pause refresh | `Space` | Freeze the view to read it |
| Strings tab | Properties, Strings | Strings in the image on disk or in memory |

In x32dbg:

- The **Threads** tab lists every thread with its TID, entry point, suspend count and priority. Double-click one to view its registers.
- In the dump pane, use `Ctrl+G` and type `peb()` or `teb()` to jump to those blocks.
:::

:::advanced
- In the Threads tab, the start address of a normal thread points into the image or into a known DLL (for example `ntdll.dll!TppWorkerThread` for thread pool workers). A start address that points into memory with no module name (private memory) deserves attention.
- Process Explorer polls (about once per second by default). A process that lives for half a second can be missed. Increase the "difference highlight duration" in Options, and pair it with Process Monitor, which records process creation events as they happen.
- The parent shown is the process that created it. A parent can exit before its child. The tree then shows the child at the top level with no parent. A parent can also be set on purpose to a different process when the child is created, so treat the parent field as a claim to check.
:::

## Interpreting what you see

:::beginner
Ask simple questions.

- Did a new process appear after I ran the sample?
- Is the new process a child of the sample?
- Did the sample exit quickly while its child keeps running?
:::

:::intermediate
Typical healthy tree on Windows 10 or 11:

```text
System (4)
  smss.exe
wininit.exe
  services.exe
    svchost.exe (many)
  lsass.exe
explorer.exe
  invoice_viewer.exe
```

Patterns worth a note:

- A document viewer or office program that spawns `cmd.exe` or `powershell.exe`.
- A sample that starts, creates a copy of itself from `%AppData%`, then exits. The copy continues under a new PID.
- `svchost.exe` whose parent is not `services.exe`, or whose path is not `C:\Windows\System32`.
- A process with an extra thread whose start address is in private memory.
:::

:::advanced
- One file can produce several processes with very different behaviour, because the command line decides what the code does. Always record the command line next to the PID.
- Multiple instances of one image share read-only and code pages in physical memory (they map the same image section). Writable pages are private, through copy-on-write. So "same file" does not mean "same data".
- A thread count that grows without stopping can mean a worker pool, a scanner or a bug. Look at the start addresses before you decide.
:::

## Common mistakes

:::mistake A process is not code that runs
A process is the container. Threads run the code. A process with all threads suspended does nothing at all.
:::

- Thinking "one EXE equals one process". Two windows of the same program are two processes with two PIDs.
- Trusting a PID from earlier notes. IDs are reused after a process exits.
- Thinking threads have separate memory. They share the heap and globals. Only the stack, registers and TEB are per thread.
- Reading the 64-bit PEB offsets for a 32-bit sample (or the other way round).
- Believing `PEB.BeingDebugged` blindly. Any code in the process can change it.

:::exam Fast checks in a practical exam
- Find the sample's PID and parent in Process Explorer within a minute.
- Name what `fs:[0x30]` and `fs:[0x18]` point to.
- In x32dbg, list the threads and say which one is the main thread.
:::

## How it connects

- **user-and-kernel**: threads switch between user mode and kernel mode on every system call.
- **virtual-memory**: each process gets its own address space, made of pages and page tables.
- **loading-an-image**: how the loader builds the process, the PEB and the first thread.
- **handles-registry-services**: the handle table that every process owns.
- **anti-analysis** and **process-monitoring**: PEB checks and process trees in practice.

## You should now be able to

- Explain the difference between an executable file and a process, using PID, memory and states.
- Describe the five process states and say what moves a process from one to another.
- Explain what a context switch saves and when the page table base also changes.
- Name the PEB and TEB, say how many of each exist, and read `BeingDebugged`, `ImageBaseAddress`, `StackBase` and `ClientId` by offset.
- Recognise `fs:[0x30]` and `fs:[0x18]` in 32-bit assembly and say what the code is reading.
- Use Process Explorer to find a process's parent, command line, threads, DLLs and handles.
