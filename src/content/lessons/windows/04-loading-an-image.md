---
id: loading-an-image
title: Loading an image, from file to process
track: windows
order: 4
minutes: 40
summary: Describe the four steps that turn an EXE on disk into a running process, follow the loader as it maps DLLs and fills the IAT, and find the real entry point and main in a debugger.
prereqs: processes-and-threads, virtual-memory, pe-overview
concepts: loader, image-base, entry-point, import, iat, peb, teb, heap, handle, crt-startup, dll
tools: x32dbg, ida-free, ghidra, pe-bear
labs: lab-imports, lab-debugger-calls
---

## In short

- The CPU never runs code from the disk. Windows first builds a process and **maps** the file into memory. Windows calls the mapped file an **image**.
- Four steps: the kernel creates the process object, the process gets a virtual address space, the loader maps the image and its DLLs and resolves imports, and the first thread starts with a TEB and a stack.
- The loader lives in `ntdll.dll`. It is the first user-mode code that runs in every new process.
- The first instruction of the program is at **ImageBase + AddressOfEntryPoint**. That is the CRT startup code, not your `main`.
- Before the entry point, DLL initialisation (`DllMain`) and TLS callbacks already ran.

## What it is

:::beginner
Think of moving into a new flat.

1. The landlord registers you and gives you a tenant number (the **process object** and the **PID**).
2. You get an empty flat with numbered rooms (the **virtual address space**).
3. The movers bring your furniture, and also every piece of furniture that your furniture needs (the **loader** maps the EXE and its DLLs).
4. You arrive and start living there (the **first thread** starts at the entry point).

The furniture plan is the PE file. The movers follow it exactly.
:::

:::intermediate
- **Image**: a PE file mapped into memory by its sections, not copied byte for byte. Each section lands at `ImageBase + VirtualAddress` and gets the protection from its section header.
- **Loader**: code in `ntdll.dll` (functions named `Ldr*` and `Ldrp*`). It loads DLLs, applies relocations, resolves imports and calls initialisation routines.
- **Entry point**: the RVA in the optional header field `AddressOfEntryPoint`. It is an offset from the image base, not an absolute address.
- **IAT** (Import Address Table): a table of pointers in the image. The loader writes the real address of each imported function into it. Code calls through it.
:::

:::advanced
- In the kernel, the EXE becomes an image **section object**. The same section object is shared by every process that runs this EXE. That is why code pages are shared in RAM.
- Mapping is lazy. Mapping a 5 MB image does not read 5 MB. Pages are read from the file on first touch (a page fault served from the image file).
:::

::diagram[loader-steps]

## Why it exists

:::beginner
- A program on disk is only a plan. It needs memory, a stack and helper DLLs before it can run.
- The same file can run many times, each time in its own process.
:::

:::intermediate
- PE files are made to be mapped, so the loader is fast. It does not need to parse code, only headers and tables.
- Programs do not contain the code of `CreateFileW`. They name it in the import table. The loader connects the name to the real address at start time. This is **dynamic linking**.
- This lets Windows update system DLLs without rebuilding programs.
:::

:::advanced
- Because function addresses are only known at load time, the compiler emits indirect calls through the IAT: `call dword ptr [IAT slot]` (`FF 15 xx xx xx xx`). This also lets the loader place DLLs anywhere.
- Analysts benefit: the import table tells you, before running anything, which APIs a sample plans to use. Samples that want to hide this resolve functions themselves at runtime (`LoadLibraryA` plus `GetProcAddress`, or walking `PEB.Ldr`).
:::

## How it works

### Step 1: the process object

:::beginner
The parent program asks Windows to start a new program. The kernel creates a record for it and gives it a PID.
:::

:::intermediate
- The parent calls `CreateProcessW` (or `ShellExecuteW`, `WinExec`, which end up there). Inside, `kernelbase.dll` calls `NtCreateUserProcess` in ntdll, which enters the kernel.
- The kernel opens the file, checks it is a valid PE, and creates an image section object.
- It creates the process object, a PID, a handle table and a security token (copied from the parent).
- It returns to the parent a **process handle**, a **thread handle**, the PID and the TID (the `PROCESS_INFORMATION` structure).
:::

### Step 2: the virtual address space

:::intermediate
- The kernel creates new page tables for the process. The kernel half is shared, the user half is empty.
- It maps the EXE image at its base address (the preferred `ImageBase`, or a random one with ASLR).
- It maps `ntdll.dll`. Every user process gets ntdll, even before any import is read.
- It creates the **PEB** and fills in the image base, the process parameters (command line, image path, current directory, environment, standard handles) and other fields.
:::

### Step 3: the loader maps DLLs and resolves imports

::diagram[import-resolution]

:::beginner
The loader reads the EXE's shopping list (the import table). For each DLL on the list, it loads the DLL. Each DLL has its own list, so the loader repeats the work until everything is loaded. Then it writes the real addresses of the functions into the EXE.
:::

:::intermediate
For each entry in the import directory:

1. Read the DLL name, for example `KERNEL32.dll`.
2. If that DLL is already loaded, reuse it (add one to its load count). Otherwise find it on disk, map it, and apply relocations if it could not use its preferred base.
3. Load that DLL's own imports first, the same way. This is **recursive**.
4. For each imported function, look it up in the DLL's **export** table by name or ordinal.
5. Write the function's address into the IAT slot.

A worked example for `invoice_viewer.exe`:

| Item | Value |
|---|---|
| Import descriptor Name | RVA `0x50A0`, the string `KERNEL32.dll` |
| OriginalFirstThunk (lookup table) | RVA `0x5040` |
| FirstThunk (IAT) | RVA `0x5000` |
| Lookup entry 0 | `0x000050B0`, points to hint and name `CreateFileW` |
| IAT entry 0 on disk | `0x000050B0` (same as lookup, not yet resolved) |
| IAT entry 0 after loading | `0x75B3A2F0` (a real function address, varies) |

The code calls through the slot. With the image at `0x00400000`, the IAT slot is at VA `0x00405000`:

```asm
call  dword ptr [0x00405000]    ; FF 15 00 50 40 00
```
:::

:::advanced
- Each import descriptor is 20 bytes: `OriginalFirstThunk`, `TimeDateStamp`, `ForwarderChain`, `Name`, `FirstThunk`. The list ends with a descriptor of all zeros.
- In PE32, each thunk is 4 bytes. If bit 31 is set (`0x80000000`), the import is by **ordinal** and the low 16 bits are the ordinal. Otherwise it is an RVA to a 2-byte hint followed by the ASCII name.
- **Forwarded exports**: some exports in `kernel32.dll` are only strings like `NTDLL.RtlAllocateHeap`. The loader follows them to the other DLL. `HeapAlloc` is a known example.
- **API sets**: imports from names like `api-ms-win-core-file-l1-1-0.dll` are not real files. The loader maps them to a host DLL (usually `kernelbase.dll`) through a table that the PEB points to.
- **KnownDLLs**: common system DLLs are taken from a prebuilt list of sections (`HKLM\SYSTEM\CurrentControlSet\Control\Session Manager\KnownDLLs`), never searched on disk. Other DLLs are searched, starting with the application's own folder. A planted DLL with the right name next to an EXE is therefore loaded before the system copy. Analysts call this DLL search order hijacking.
- **Delay-load imports** are resolved on first call, not at start, by a helper stub. They appear in a separate data directory (index 13).
:::

### Step 4: the first thread

:::beginner
Windows creates the first worker (thread). It gets its own stack and its own info card (the TEB). It starts running inside ntdll, and later jumps to the program's entry point.
:::

:::intermediate
- The kernel creates the initial thread with a **TEB** and a **user stack**. The stack size comes from `SizeOfStackReserve` and `SizeOfStackCommit` in the optional header.
- The thread does not start at the entry point. It starts in `ntdll!LdrInitializeThunk`. Step 3 actually runs **on this thread**. The four steps are a model, the real order is: thread created, then loader work on that thread, then the entry point.
- The loader creates the **process heap** (sizes from `SizeOfHeapReserve` and `SizeOfHeapCommit`) and stores it in `PEB.ProcessHeap`.
- It calls `DllMain` with `DLL_PROCESS_ATTACH` for each loaded DLL, dependencies first. It runs TLS callbacks.
- Finally the thread goes through `ntdll!RtlUserThreadStart` and `kernel32!BaseThreadInitThunk`, which calls the entry point.
:::

:::advanced
- If the parent used `CREATE_SUSPENDED`, the thread exists but has not run `LdrInitializeThunk` yet. The image is mapped but no DLL beyond ntdll is loaded and the IAT is still unresolved.
- If any `DllMain` returns FALSE during process start, or a required DLL or export is missing, the process fails to start. The user sees an error such as "The procedure entry point ... could not be located".
- At the entry point, `[esp]` holds a return address inside `kernel32!BaseThreadInitThunk`. If the entry point simply returns, that code ends the thread. When the last thread ends, the process ends.
:::

### Handles the new process has

:::intermediate
- The **parent** gets a handle to the new process and one to its first thread. It should close them when done.
- The **new process** starts with a few handles of its own: its current directory, the KnownDLLs directory, and the console or standard handles if it has a console.
- If the parent asked for handle inheritance, inheritable handles from the parent are copied into the child's handle table.
:::

## In memory and in the CPU

:::intermediate
Where execution starts:

```text
Entry point VA = ImageBase (actual) + AddressOfEntryPoint
```

For `trainer01.exe`: preferred `ImageBase` is `0x00400000` and `AddressOfEntryPoint` is `0x13E0`. Loaded at its preferred base, the first instruction is at `0x004013E0`. Run the arithmetic:

```asm-run
; entry point VA from two header fields
mov eax, 0x00400000     ; ImageBase where the image was actually loaded
mov ebx, 0x000013E0     ; AddressOfEntryPoint (an RVA)
mov ecx, eax
add ecx, ebx            ; ECX = 0x004013E0, the first instruction
; the same image moved by ASLR to 0x00A00000
mov eax, 0x00A00000
mov edx, eax
add edx, ebx            ; EDX = 0x00A013E0
```

The RVA never changes. Only the base does.
:::

::widget[address-converter]

:::advanced
- The section that contains the entry point should be the code section (`.text`, RX). An entry point in a section named oddly, in the last section, or in a writable section is a packer hint.
- `AddressOfEntryPoint` is at offset `0x10` inside the optional header, which itself starts `0x18` bytes after the `PE\0\0` signature. In PE32, `ImageBase` is at optional header offset `0x1C` (4 bytes). In PE32+ it is at `0x18` (8 bytes).
- For a DLL, `AddressOfEntryPoint` points to the DLL's initialisation routine (the CRT wrapper around `DllMain`). It may be 0, which means "no initialisation".
:::

::widget[pe-explorer]

## In code and in assembly

### The CRT startup code runs before main

:::beginner
Your `main` is not the first code that runs. The compiler adds a starter routine. It prepares things like the command line arguments and global variables, then calls `main`. When `main` returns, the starter calls `exit`.
:::

:::intermediate
What a C program's start looks like, in order:

1. Entry point: `mainCRTStartup` (console), `WinMainCRTStartup` (GUI) or `_DllMainCRTStartup` (DLL). The names depend on the compiler.
2. Set up the stack cookie value (`__security_init_cookie` in MSVC builds).
3. Initialise the C runtime, run C and C++ global constructors (`_initterm`).
4. Get `argc`, `argv` and the environment.
5. Call `main(argc, argv, envp)`.
6. Pass the return value to `exit()`, which runs cleanup and calls `ExitProcess`.

How to spot the call to `main` in the startup code (32-bit, cdecl):

```asm
call  __p___argv          ; or similar helpers
mov   ecx, [eax]
...
push  edi                 ; envp
push  ecx                 ; argv
push  dword ptr [esi]     ; argc
call  sub_401000          ; <- this is main
add   esp, 0Ch            ; caller cleans 3 arguments
push  eax                 ; main's return value
call  _exit
```

The pattern: three pushes, a call, `add esp, 0Ch`, then the result passed straight to `exit`.
:::

:::advanced
- IDA Free and Ghidra often recognise the runtime with library signatures and name `main` for you. When the binary is stripped or uses another compiler, find `main` by this pattern, or by following the call whose result goes to `exit`.
- In MinGW builds the chain is `mainCRTStartup` to `__tmainCRTStartup`, which calls `__main` (global constructors) and then `main`.
- Code can run before `main` legitimately (global constructors) and also from TLS callbacks, which run even before the entry point. Samples use TLS callbacks to act before a debugger set to stop at the entry point gets control.
:::

## How to observe it

:::beginner
Open the sample in x32dbg. It stops twice before your code really starts: first inside ntdll, then at the entry point. Press Run (F9) once to get from the first stop to the entry point.
:::

:::intermediate
In x32dbg:

1. Open the EXE. The first stop is the **system breakpoint**, inside `ntdll.dll`. The loader is mid-way through its work.
2. Press F9. The next stop is the **entry breakpoint** at the module's entry point. The title bar and the CPU view show the module name, for example `trainer01.exe`.
3. Check the **Symbols** tab: all imported DLLs are now loaded.
4. In the dump pane, go to the IAT address and see real addresses where the file had RVAs.
5. Check the **Memory Map**: the image and every DLL are `IMG` regions.

Options, Preferences, Events lets you choose where x32dbg stops: system breakpoint, TLS callbacks, entry breakpoint, DLL load.
:::

:::advanced
- Turn on "break on TLS callbacks" for unknown samples. Code in a TLS callback runs before the entry breakpoint.
- Turn on "break on DLL load" to watch the recursive loading order. The first loads after ntdll are `kernel32.dll` and `kernelbase.dll`.
- Do not start your analysis inside ntdll. Run to the entry point, then to `main`, unless you are studying the loader itself.
:::

## Interpreting what you see

:::intermediate
| Observation | Meaning |
|---|---|
| Entry point in `.text`, CRT pattern, then `main` | Normal compiled program |
| Entry point in the last section, high entropy sections | Probably packed, the stub unpacks first |
| Very few imports, mostly `LoadLibraryA` and `GetProcAddress` | Imports are resolved at runtime, hidden |
| Code that reads `fs:[0x30]` then walks `Ldr` lists | Finds DLLs without the import table |
| A TLS directory present | Code may run before the entry point |
:::

:::advanced
- Comparing the IAT on disk and in memory is a reliable way to learn which DLL each import came from, including forwarded and API set names.
- A process dump taken after unpacking needs a rebuilt import table to run again. Tools rebuild it by reading the resolved IAT in memory and mapping each address back to a DLL export.
:::

## Common mistakes

:::mistake The entry point is not main
`AddressOfEntryPoint` points at the runtime startup code. `main` is called later from there. Breaking at the entry point and stepping into the first call usually lands in runtime setup, not in the program logic.
:::

- Treating `AddressOfEntryPoint` as an absolute address. It is an RVA. Add the actual image base.
- Thinking the loader copies the file into memory as one block. It maps each section at its RVA.
- Forgetting that `DllMain` of every loaded DLL already ran at the entry point.
- Thinking the loader runs in the kernel. It runs in user mode, inside the new process, in ntdll.

:::exam Fast checks in a practical exam
- Compute the entry point VA from ImageBase and AddressOfEntryPoint, both at the preferred base and at the base x32dbg shows.
- Find `main` from the entry point using the three pushes, call, `exit` pattern.
- Say what has already run when x32dbg stops at the entry breakpoint.
:::

## How it connects

- **pe-overview**, **pe-optional-header**, **imports-exports**: the header fields and tables the loader reads.
- **dlls-and-apis**: what the loaded DLLs provide and how `DllMain` is called.
- **aslr-dep-relocations**: what happens when the image cannot use its preferred base.
- **resources-tls-overlays**: TLS callbacks in detail.
- **debugger-fundamentals**: the system breakpoint and entry breakpoint.

## You should now be able to

- List the four steps from EXE on disk to running process, and the real order in which they happen.
- Explain what the loader in ntdll does: map DLLs, apply relocations, resolve imports recursively, call `DllMain` and TLS callbacks.
- Read an import descriptor and say what its IAT slot holds on disk and after loading.
- Compute the entry point VA from the image base and `AddressOfEntryPoint`.
- Find the call to `main` inside CRT startup code.
- Use x32dbg's system breakpoint, entry breakpoint and event options to watch the load.
