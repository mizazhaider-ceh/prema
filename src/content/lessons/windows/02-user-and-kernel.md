---
id: user-and-kernel
title: User mode and kernel mode
track: windows
order: 2
minutes: 35
summary: Explain how the CPU separates user mode from kernel mode, trace a Win32 API call down to the kernel through ntdll and a system call, and correct the common myths about admin rights and kernel access.
prereqs: processes-and-threads
concepts: user-mode, kernel-mode, system-call, ring, windows-api, ntdll, driver, wow64
tools: x32dbg, process-explorer, ida-free
labs: lab-debugger-calls
---

## In short

- The CPU has privilege levels. Windows uses two: ring 3 for user mode and ring 0 for kernel mode.
- Normal programs, including programs run as Administrator, run in user mode. They cannot touch hardware or kernel memory directly.
- To ask the kernel for something, a program makes a **system call**. This is a controlled door, not a free jump.
- The usual path is: Win32 API (kernel32, kernelbase) to `ntdll.dll` to the `syscall` or `sysenter` instruction to `ntoskrnl.exe`.
- Separation is not safety. Bugs in the kernel or in drivers can let code reach ring 0.

## What it is

:::beginner
Think of a bank.

- The public hall is **user mode**. Customers (programs) can walk around, fill in forms, wait in line.
- The vault is **kernel mode**. Only staff (the kernel and drivers) can go in.
- The counter is the **system call**. A customer hands over a form. Staff check it, go into the vault, and bring back the answer.

A customer never walks into the vault. Even a rich customer (an administrator) still uses the counter.
:::

:::intermediate
- **User mode**: where applications run. Each process has its own private part of memory. A crash kills only that process.
- **Kernel mode**: where `ntoskrnl.exe` (the kernel and executive), the HAL and drivers run. They share one kernel address space. A crash here stops the whole system (a bug check, the "blue screen").
- The CPU enforces the difference. Certain instructions (`hlt`, `in`, `out`, `lgdt`, writing CR3, `wrmsr`) fault in user mode. Pages marked supervisor-only fault when user code touches them.
- The **Windows API** is the set of documented functions programs call (`CreateFileW`, `RegSetValueExW`, `VirtualAlloc`). Most of them end in a system call sooner or later.
:::

:::advanced
- x86 defines four rings, 0 to 3. Windows uses only ring 0 and ring 3. The current privilege level (CPL) is in the low two bits of the CS register: in user mode CS is `0x1B` (32-bit Windows), `0x23` (32-bit code on 64-bit Windows) or `0x33` (64-bit code), all with low bits 3. In kernel mode CS is `0x08` (32-bit) or `0x10` (64-bit), low bits 0.
- Page table entries have a User/Supervisor bit. Kernel pages have it clear, so ring 3 code gets an access violation even though those addresses are mapped in every process.
- Virtualisation adds a hypervisor below the kernel (often called "ring -1" informally). With Virtualization Based Security, some secrets live in a separate secure kernel that even ring 0 of the normal kernel cannot read.
:::

::diagram[user-kernel]

## Why it exists

:::beginner
- If every program could touch everything, one bug could break the whole computer.
- One program could read another program's passwords.
- One program could take all the memory or all the CPU.

The kernel acts like a referee. It shares out the hardware fairly and safely.
:::

:::intermediate
The kernel does the jobs that need full control:

- managing processes and threads (creating them, scheduling them),
- managing memory (page tables, paging to disk),
- the file system and disks,
- the network stack,
- devices, through drivers,
- security checks (is this token allowed to open that file?).

User mode code asks for these services. The kernel checks every request. If the caller has no right, the call fails with an error such as `STATUS_ACCESS_DENIED` (`0xC0000022`), which the Win32 layer turns into `ERROR_ACCESS_DENIED` (5).
:::

:::advanced
- A system call validates its arguments. User pointers are probed (checked to really be user addresses) and copied, so a caller cannot trick the kernel into writing over kernel memory with a pointer like `0x80001000`.
- The check uses the **previous mode** of the thread. A call from user mode is fully checked. A call from kernel code may skip some checks. This is why drivers must be careful when they act on user data.
:::

## How it works

### The path of one API call

::diagram[syscall-path]

:::beginner
When a program opens a file, many layers work together.

1. The program calls `CreateFileW`.
2. `kernelbase.dll` does the user-mode work and calls `NtCreateFile` in `ntdll.dll`.
3. `ntdll.dll` puts a number in a register and executes a special CPU instruction.
4. The CPU switches to kernel mode and jumps to a fixed kernel entry point.
5. The kernel looks up the number, runs its own `NtCreateFile`, and returns the result.
:::

:::intermediate
| Layer | Example | Mode |
|---|---|---|
| Your code | `call CreateFileW` | user |
| Win32 API | `kernel32.dll` (often forwards), `kernelbase.dll` | user |
| Native API | `ntdll.dll!NtCreateFile` | user |
| Transition | `syscall` (x64) or `sysenter` (old 32-bit) | switch |
| Kernel | `ntoskrnl.exe!NtCreateFile` | kernel |
| Drivers | file system driver, disk driver | kernel |

- `ntdll.dll` is the lowest user-mode layer. Every user process has it mapped.
- Functions in ntdll come in families: `Nt*` and `Zw*` (system call stubs), `Rtl*` (runtime library helpers), `Ldr*` (the loader).
- GUI and drawing calls take a second path: `user32.dll` and `gdi32.dll` call stubs in `win32u.dll`, which enter `win32k.sys` in the kernel.
:::

:::advanced
A 64-bit ntdll stub (the number in EAX differs between Windows builds):

```asm
NtCreateFile:
  mov  r10, rcx                ; syscall overwrites RCX, so the first arg moves to R10
  mov  eax, 55h                ; system service number (build specific)
  syscall                      ; to ring 0, entry point set in an MSR
  ret
```

A 32-bit ntdll stub inside a WOW64 process on 64-bit Windows:

```asm
NtCreateFile:
  mov  eax, 55h                ; service number (build specific)
  mov  edx, offset Wow64SystemServiceCall
  call edx                     ; into the WOW64 layer, which switches to 64-bit
  ret  2Ch                     ; 11 arguments x 4 bytes popped (stdcall)
```

- In the kernel, `KiSystemCall64` uses EAX as an index into the System Service Descriptor Table and calls the real routine.
- Service numbers are not stable across Windows versions. Code that hardcodes them (a "direct syscall") skips the ntdll stub on purpose. To an analyst that is suspicious, because it is often done to avoid user-mode monitoring hooks.
- Old 32-bit systems entered the kernel with `int 2Eh`, later with `sysenter` through `KiFastSystemCall`.
:::

### Drivers

:::beginner
A driver is a program that runs inside the kernel. It talks to hardware, like a disk, a graphics card or a network card. Security tools also use drivers.
:::

:::intermediate
- A driver is a PE file, usually ending in `.sys`, with subsystem "Native" (value `1`).
- It is loaded as a kernel service: a key under `HKLM\SYSTEM\CurrentControlSet\Services` with `Type = 1` (kernel driver) or `Type = 2` (file system driver).
- Its entry point is `DriverEntry`. It imports from `ntoskrnl.exe` and `hal.dll`, not from kernel32.
- On 64-bit Windows, drivers must be signed to load (driver signature enforcement).
:::

:::advanced
- User programs talk to drivers with `DeviceIoControl` on a handle to the driver's device object (for example `\\.\MihSampleDevice`). The control code (IOCTL) selects the operation.
- A driver that accepts IOCTLs and trusts user-supplied pointers or sizes gives user mode a path into ring 0. Attackers abuse old, signed, vulnerable drivers for this. Detection lists of known vulnerable drivers exist for that reason.
:::

## Separation is not the same as safety

:::beginner
- The wall between user and kernel is strong, but walls can have cracks.
- A bug in the kernel, or in a driver, can let bad code climb into kernel mode.
- Also, user mode is not harmless. Most malware never goes near the kernel and still does a lot of damage.
:::

:::intermediate
Ways code reaches kernel mode it should not have:

- a vulnerable kernel (a bug in a system call or in `win32k.sys`),
- a vulnerable or malicious driver,
- memory corruption bugs such as buffer overflows, use-after-free and race conditions in kernel code.

What kernel-mode malware (a **rootkit**) gains:

- access to all memory and all processes,
- the ability to hide files, processes and registry keys from user-mode tools,
- the ability to disable or blind security tools.

What user-mode malware can still do without any kernel access:

- read and encrypt every file the user can access (ransomware),
- steal browser data and documents,
- add persistence in the registry,
- connect to the internet and receive commands.
:::

:::advanced
- Kernel memory is mapped in every process (on 32-bit, the upper half) but protected by the supervisor bit. Speculative execution flaws showed that a mapping alone can leak data through CPU side channels. Windows answered with kernel page table isolation, which maps almost nothing of the kernel while user code runs.
- An analyst's question is not "does it use the kernel" but "what can it reach from where it runs". A user-mode sample running as the logged-in user can reach that user's files, keys and network.
:::

## Admin and root still run in user mode

:::mistake Administrator is not kernel mode
An Administrator process is still a ring 3 process. It has a more powerful token, so more access checks succeed. It does not run kernel code. To run code in the kernel, an Administrator must load a driver, and on 64-bit Windows that driver must be signed.
:::

:::beginner
- "Admin" means "allowed to do more things".
- "Kernel" means "the part of Windows that manages the hardware".
- These are two different ideas. Getting into the kernel is not the same as becoming admin.
:::

:::intermediate
| Myth | Reality |
|---|---|
| Admin programs run in the kernel | Admin programs run in user mode with a stronger token |
| Kernel mode means privilege escalation | Kernel mode is a CPU mode for managing resources |
| User mode is safe | Ransomware and stealers do their damage from user mode |
| All malware wants the kernel | Most samples stay in user mode, it is simpler and more stable |
| A blue screen means malware | Most bug checks are driver or hardware faults |
:::

:::advanced
- Privilege inside user mode is about the token: the user SID, groups, privileges such as `SeDebugPrivilege` and the integrity level (Low, Medium, High, System).
- A process at High integrity with `SeDebugPrivilege` can open almost any other process. It is still ring 3. A process running as `SYSTEM` is also ring 3.
- Process Explorer shows integrity level as a column and the token details on the Security tab.
:::

## In memory and in the CPU

:::beginner
- Every 32-bit process sees addresses from `0x00000000` to `0xFFFFFFFF`.
- The lower half is for the program. The upper half belongs to the kernel and is locked.
:::

:::intermediate
- 32-bit default split: user `0x00000000` to `0x7FFFFFFF`, kernel `0x80000000` to `0xFFFFFFFF`.
- The kernel half is the same in every process. The user half is different in every process.
- Each thread has two stacks: a user stack (in the process) and a kernel stack (in kernel memory) used while it is inside a system call.
:::

:::advanced
- On entry to the kernel, the CPU switches to the thread's kernel stack. This keeps kernel data away from the user stack, which user code could change at any time.
- On return, the kernel restores the user EIP or RIP, the user stack pointer and the flags. The thread continues at the instruction after the stub's `syscall`.
:::

## In code and in assembly

:::intermediate
What a call to the Win32 API looks like in 32-bit code. This writes a key, a common sight in samples:

```asm
push  eax                          ; phkResult
push  0x000F003F                   ; KEY_ALL_ACCESS
push  0                            ; ulOptions
push  offset aSoftwareMih          ; "Software\\MIHx01\\Demo"
push  0x80000001                   ; HKEY_CURRENT_USER
call  dword ptr [__imp__RegOpenKeyExA@20]
```

- Your code only sees the top layer. It never contains `syscall` itself in normal programs.
- `0x80000001` is the predefined handle `HKEY_CURRENT_USER`. `0x80000002` is `HKEY_LOCAL_MACHINE`.
:::

:::advanced
- If a sample's own code section contains `0F 05` (`syscall`) or `0F 34` (`sysenter`), or builds a stub in memory that does, it is making system calls directly. Normal compiled programs leave this to ntdll.
- In IDA or Ghidra, search the image for these byte patterns. Then check what number goes into EAX before them.
:::

## How to observe it

:::beginner
In Process Explorer, open a process's properties and look at the Threads tab. Watch the time columns: kernel time and user time.
:::

:::intermediate
In x32dbg:

1. Set a breakpoint on `kernelbase.CreateFileW`.
2. Run until it hits. Look at the arguments on the stack.
3. Step into the calls until you reach `ntdll.NtCreateFile`.
4. You can see `mov eax, ...` and the call into the WOW64 layer. Step over it. The kernel work happens in one step. You cannot step into ring 0 from a user-mode debugger.
5. EAX after the call holds an NTSTATUS. `0` is success.
:::

:::advanced
**Kernel debugging needs two systems.**

- A user-mode debugger (x32dbg) runs inside the same Windows as the target. It cannot stop the kernel, because the kernel must keep running for the debugger itself to work.
- A kernel debugger stops the whole operating system. So the debugger runs on a second machine (the host) and controls the first (the target).
- The standard tool is WinDbg. The target is set up with `bcdedit /debug on` and a transport (network with `bcdedit /dbgsettings net`, or serial). A VM as the target and the host as the debugger is the common lab setup.
- Malware analysis is normally done in user mode. Kernel debugging is for rootkits and drivers.
:::

## Interpreting what you see

:::intermediate
- **Imports from ntdll only** (for example `NtWriteVirtualMemory`, `NtCreateThreadEx`) in a normal looking program: it is avoiding the documented layer. Ask why.
- **A `.sys` file** in a sample's resources or written to disk: it may try to load a driver. Look for `CreateServiceA` with `SERVICE_KERNEL_DRIVER` (`1`) or for `NtLoadDriver`.
- **Requests for `SeDebugPrivilege`** (`AdjustTokenPrivileges` with the name `SeDebugPrivilege`): it wants to open other processes. Still user mode.
- **High kernel time** in a busy process: it spends its time in system calls (lots of file or registry work).
:::

:::advanced
- Security products watch user mode with hooks in ntdll and watch the kernel with callbacks (process creation, image load, registry). Code that calls system calls directly avoids the first kind but not the second.
- On a sample report, record which layer you saw a behaviour in. "Called `CreateFileW` on `C:\Users\lab\Documents`" is an observation. "Hides files" requires evidence from kernel-level or cross-view checks.
:::

## Common mistakes

- Saying "the program accessed RAM directly". User code only sees virtual addresses. The kernel and the CPU translate them.
- Thinking `ntdll.dll` is a kernel file. It is a user-mode DLL, the last stop before the kernel.
- Expecting to step into a system call with x32dbg.
- Assuming system call numbers are the same on every Windows build.
- Treating kernel mode and administrator rights as one idea.

:::exam Fast checks in a practical exam
- Draw the path `CreateFileW` to `NtCreateFile` to `syscall` to kernel from memory.
- Say which addresses are user and which are kernel in a 32-bit process.
- Explain in one sentence why a kernel debugger needs a second system.
:::

## How it connects

- **processes-and-threads**: each thread runs in user mode and enters kernel mode for system calls.
- **virtual-memory**: the user and kernel halves of the address space and the supervisor bit.
- **dlls-and-apis**: kernel32, kernelbase, ntdll and the A and W functions on top.
- **anti-analysis**: direct system calls and hook avoidance.
- **malware-types**: rootkits are the kernel-mode family.

## You should now be able to

- Explain user mode, kernel mode and rings 0 and 3, and how the CPU enforces them.
- Trace one Win32 API call through kernelbase, ntdll, the system call instruction and ntoskrnl.
- Recognise a system call stub in ntdll and a direct `syscall` in a sample.
- Explain why separation is not safety, and list how code can reach the kernel.
- Correct the myth that administrator code runs in the kernel.
- Explain why kernel debugging with WinDbg needs a second machine.
