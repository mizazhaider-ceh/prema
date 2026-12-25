---
id: virtual-memory
title: Virtual memory, pages and protections
track: windows
order: 3
minutes: 40
summary: Translate a virtual address into page and offset, read the 32-bit address space layout, and interpret page states and protections in a debugger's memory map.
prereqs: processes-and-threads, user-and-kernel, pointers
concepts: virtual-memory, page, page-frame, page-table, address-space, page-protection, guard-page, copy-on-write, virtualalloc
tools: x32dbg, process-explorer
labs: lab-rva
---

## In short

- Programs never see real RAM addresses. They see **virtual addresses**. The CPU and the kernel translate them to **physical** addresses.
- Memory is handled in **pages** of 4 KB (`0x1000` bytes). A virtual page maps to a physical **page frame**.
- Each process has its own **page table**, so the same virtual address means different things in different processes.
- A classic 32-bit process has user space `0x00000000` to `0x7FFFFFFF` and kernel space `0x80000000` to `0xFFFFFFFF`. The kernel part is shared and protected.
- Every page has a protection such as read only, read and write, read and execute, guard or no access. A debugger's memory map shows them.

## What it is

:::beginner
Think of a hotel with room numbers.

- Every guest (process) gets a card that says "your rooms are 1 to 100".
- Two guests can both have "room 5". The front desk (the CPU and the kernel) knows that guest A's room 5 is really floor 3, door 12, and guest B's room 5 is floor 7, door 2.
- The room number on the card is the **virtual address**. The real door is the **physical address**.
- The list at the front desk is the **page table**.

A guest cannot walk into a room that is not on their card.
:::

:::intermediate
- **Virtual address**: the address your code uses, for example `0x00403A24`.
- **Physical address**: a location in RAM chips. Only the kernel and the CPU deal with these.
- **Page**: a 4096-byte block of virtual memory. Pages start at multiples of `0x1000`.
- **Page frame**: a 4096-byte block of physical memory.
- **Page table**: per-process mapping from virtual pages to page frames, plus flags for each page (present, writable, user, no-execute).
- The CPU part that does the translation is the **MMU** (memory management unit). It caches recent translations in the **TLB**.
:::

:::advanced
- Each logical memory space starts at `0x00000000` for every process. The process sees one flat, linear range. Any address in its range is as fast to reach as any other (ignoring caches and paging).
- Windows on x86 uses PAE paging (needed for the NX bit). Translation uses three levels: a 4-entry page directory pointer table, page directories and page tables with 512 entries each, 8-byte entries. Bits: 2 + 9 + 9 + 12.
- The older non-PAE format uses two levels with 1024 entries each, 4-byte entries. Bits: 10 + 10 + 12.
- x64 uses four levels (9 + 9 + 9 + 9 + 12) for 48-bit addresses, and large pages of 2 MB exist.
- The base of the top-level table is in the CR3 register. Changing CR3 changes the whole address space. That is what happens during a context switch to another process.
:::

::diagram[virtual-memory]

## Why it exists

:::beginner
- **Isolation**: a program cannot see or break another program's memory.
- **Simple programs**: every program can be built as if it starts at the same address.
- **More memory than RAM**: pages that are not in use can wait on disk.
:::

:::intermediate
- **Protection**: each page has rights. Code pages are not writable. Data pages are not executable. The kernel half is not reachable from user mode.
- **Sharing**: `kernel32.dll` is loaded in almost every process, but its code exists once in RAM. Many page tables point to the same frames.
- **Lazy work**: memory can be reserved without using RAM, and RAM is only given when a page is first touched.
- **Paging**: rarely used pages are written to the page file and the frame is reused. When needed again, a page fault brings them back.
:::

:::advanced
- Sharing writable data safely uses **copy-on-write**. Pages of a DLL's data section start shared and read only. The first write causes a fault. The kernel copies the page into a new private frame, marks it writable, and retries the instruction. Only that process sees the change.
- This is why patching a byte of `ntdll.dll` code in one process (in a debugger, for example) does not change ntdll in other processes.
:::

## How it works

### Translating one address

:::beginner
An address has two parts.

- The high part says **which page**.
- The low 12 bits say **where inside the page** (0 to 4095).

For `0x00403A24` the page is `0x00403` and the offset is `0xA24`.
:::

:::intermediate
Split `0x00403A24` with the classic two-level format and check it by running the code.

```asm-run
; split a 32-bit virtual address (classic 10 + 10 + 12 format)
mov eax, 0x00403A24     ; the virtual address
mov ebx, eax
shr ebx, 22             ; EBX = page directory index (top 10 bits)
mov ecx, eax
shr ecx, 12
and ecx, 0x3FF          ; ECX = page table index (next 10 bits)
mov edx, eax
and edx, 0xFFF          ; EDX = offset inside the page (low 12 bits)
mov esi, eax
shr esi, 12             ; ESI = virtual page number
```

Results:

| Part | Value |
|---|---|
| Page directory index | `1` |
| Page table index | `3` |
| Offset in page | `0xA24` |
| Virtual page number | `0x403` |

If the page table maps virtual page `0x403` to frame `0x1A2B7`, the physical address is `0x1A2B7000 + 0xA24 = 0x1A2B7A24`. Another process can map its page `0x403` to a completely different frame.
:::

:::advanced
- With PAE the same address splits as 2 + 9 + 9 + 12: PDPT index `0`, page directory index `2` (`0x00403A24 >> 21`), page table index `3` (`(0x00403A24 >> 12) & 0x1FF`), offset `0xA24`.
- A page table entry holds the frame number and flags. Bit 0 is Present, bit 1 is Read/Write, bit 2 is User/Supervisor. With PAE, bit 63 is NX (no-execute). DEP is built on that bit.
- If Present is clear, the CPU raises a page fault. The kernel then decides: the page is in the page file (read it back), it is a demand-zero page (give a zeroed frame), it is copy-on-write (copy it), or the access is invalid (raise `STATUS_ACCESS_VIOLATION`, `0xC0000005`, in the thread).
:::

### The 32-bit address space

::diagram[address-space]

:::beginner
In a 32-bit process, addresses go from `0x00000000` to `0xFFFFFFFF`. That is 4 GB.

- The lower 2 GB belong to the program.
- The upper 2 GB belong to the kernel. The program cannot touch them.
:::

:::intermediate
| Range | Owner | Notes |
|---|---|---|
| `0x00000000` to `0x0000FFFF` | nobody | Always no access, catches NULL pointers |
| `0x00010000` to `0x7FFEFFFF` | the process | EXE, DLLs, stacks, heaps, PEB, TEBs |
| `0x7FFE0000` | shared | A read-only page of system data (time, version) |
| `0x7FFF0000` to `0x7FFFFFFF` | nobody | No-access gap at the top of user space |
| `0x80000000` to `0xFFFFFFFF` | kernel | Same in every process, supervisor only |

- The user half is **different** in every process.
- The kernel half is the **same** in every process: `ntoskrnl.exe`, drivers, kernel pools. It is present in the page tables but only reachable in ring 0.
- Typical places in a 32-bit process: the EXE often at `0x00400000` (or a random base with ASLR), the main thread stack low in memory (around `0x0019xxxx` is common), system DLLs high (around `0x75000000` to `0x77FFFFFF`).
:::

:::advanced
- A 32-bit EXE with the `IMAGE_FILE_LARGE_ADDRESS_AWARE` flag (`0x0020` in the COFF Characteristics) can use addresses above `0x7FFFFFFF`. On 64-bit Windows such a WOW64 process gets almost the full 4 GB, because the real kernel lives far above 4 GB. Without the flag it keeps the 2 GB limit for compatibility.
- On 32-bit Windows booted with the 3 GB option, a large-address-aware process gets 3 GB and the kernel shrinks to 1 GB.
- So "kernel starts at `0x80000000`" is the classic 32-bit layout. Inside a WOW64 process the region above 2 GB is simply unused unless the flag is set.
- On x64 the user range is `0x0000000000000000` to `0x00007FFFFFFFFFFF` (128 TB). Kernel addresses start with `0xFFFF8...`.
:::

### Page states and protections

:::beginner
Every page has rules.

- **R**: can be read.
- **W**: can be written.
- **X**: can be run as code.
- **No access**: touching it crashes.
- **Guard**: the first touch raises an alarm, then the alarm is removed.
:::

:::intermediate
A region of virtual memory is in one of three **states**:

| State | Meaning | Uses RAM? |
|---|---|---|
| Free | Nothing there. Access faults. | No |
| Reserved | Address range is taken, but no storage yet. Access faults. | No |
| Committed | Backed by RAM or the page file. Usable with its protection. | Yes, when touched |

Protection constants (Windows API values):

| Constant | Value | Meaning |
|---|---|---|
| `PAGE_NOACCESS` | `0x01` | Any access faults |
| `PAGE_READONLY` | `0x02` | R |
| `PAGE_READWRITE` | `0x04` | RW, normal data, stack, heap |
| `PAGE_WRITECOPY` | `0x08` | R, private copy on first write |
| `PAGE_EXECUTE` | `0x10` | X |
| `PAGE_EXECUTE_READ` | `0x20` | RX, normal code |
| `PAGE_EXECUTE_READWRITE` | `0x40` | RWX, rare in normal programs |
| `PAGE_EXECUTE_WRITECOPY` | `0x80` | RX, copy on write |
| `PAGE_GUARD` | `0x100` | Modifier, one-shot alarm |

A region also has a **type**: Image (`MEM_IMAGE`, a mapped PE file), Mapped (`MEM_MAPPED`, a mapped data file or shared section) or Private (`MEM_PRIVATE`, from `VirtualAlloc`, heaps and stacks).
:::

:::advanced
- `PAGE_GUARD` makes the first access raise `STATUS_GUARD_PAGE_VIOLATION` (`0x80000001`). The guard flag is then removed. Thread stacks grow this way: the page below the committed stack is a guard page. Debuggers use the same mechanism for memory breakpoints.
- Image regions start with the protection that the section header asks for: `.text` usually RX, `.rdata` R, `.data` RW (shown as copy-on-write, because it is shared until written).
- Reservations start on 64 KB boundaries (the allocation granularity, `0x10000`). Commit works in whole pages. So `VirtualAlloc(NULL, 100, ...)` gives you a full page of 4096 bytes, at an address ending in `0000`.
:::

## In memory and in the CPU

:::intermediate
What one process can look like in a memory map (addresses are an example, they change every run):

```text
Address   Size      Type  Protect  Content
00010000  00010000  MAP   -RW--    environment block
0019C000  00004000  PRV   -RW--    stack of main thread (committed part)
0019B000  00001000  PRV   -RW-G    guard page below the stack
00400000  00001000  IMG   -R---    invoice_viewer.exe headers
00401000  00004000  IMG   ER---    .text
00405000  00002000  IMG   -R---    .rdata
00407000  00001000  IMG   -RWC-    .data
00660000  00080000  PRV   -RW--    process heap
75A10000  000F0000  IMG   ER---    kernel32.dll .text (and more regions)
7FFE0000  00001000  PRV   -R---    shared system data page
```
:::

:::advanced
- The MMU checks rights on every access. A write to an `ER---` page faults even if the address is valid. Self-modifying code therefore needs the protection changed first.
- Execute rights matter only when DEP is active for the process. All 64-bit processes have DEP. 32-bit processes have it when the image is marked `NX_COMPAT` or system policy forces it.
:::

## In code and in assembly

:::beginner
A program can ask Windows for memory with `VirtualAlloc` and change page rights with `VirtualProtect`.
:::

:::intermediate
Concept level C (display only):

```c
#include <windows.h>

/* reserve and commit 64 KB of read-write memory */
BYTE *buf = VirtualAlloc(NULL, 0x10000,
                         MEM_RESERVE | MEM_COMMIT,   /* 0x2000 | 0x1000 */
                         PAGE_READWRITE);            /* 0x04 */

/* later, make the first page read only */
DWORD old = 0;
VirtualProtect(buf, 0x1000, PAGE_READONLY, &old);    /* old receives 0x04 */

VirtualFree(buf, 0, MEM_RELEASE);                    /* 0x8000 */
```

The same `VirtualAlloc` call in 32-bit assembly (stdcall, right to left):

```asm
push  4                        ; flProtect = PAGE_READWRITE
push  3000h                    ; flAllocationType = MEM_COMMIT | MEM_RESERVE
push  10000h                   ; dwSize = 64 KB
push  0                        ; lpAddress = let Windows choose
call  dword ptr [__imp__VirtualAlloc@16]
; EAX = base address of the new region, or 0 on failure
```
:::

:::advanced
- Read the constants. `push 40h` as the protection argument means `PAGE_EXECUTE_READWRITE`. Memory that is both writable and executable is where unpacked or injected code often ends up.
- A common unpacking shape: `VirtualAlloc` with RW, a loop that writes bytes into it, `VirtualProtect` to RX, then a jump or call into the new region. A breakpoint on `VirtualProtect` or on the return of `VirtualAlloc` lets you dump the region after it is written.
- `VirtualAllocEx` and `VirtualProtectEx` do the same in **another** process (they take a process handle). In a sample, that points to injection.
:::

## How to observe it

:::beginner
In x32dbg, open the **Memory Map** tab. Each line is a region. The columns show where it starts, how big it is, what it is and what rights it has.
:::

:::intermediate
In x32dbg:

1. Open the **Memory Map** tab.
2. Read the **Protection** column. Letters: `E` execute, `R` read, `W` write, `C` copy-on-write, `G` guard. A dash means "not set".
3. Read the **Type** column: `IMG` (image), `MAP` (mapped), `PRV` (private).
4. The **Info** column names the module and section for image regions (for example `".text"`).
5. Right-click a region to follow it in the dump pane, or to set a memory breakpoint on it.

In Process Explorer, the columns **Private Bytes** (committed private memory) and **Working Set** (pages now in RAM) show how much memory a process uses.
:::

:::advanced
- Compare the **current** and **initial** protection columns. An image region whose protection changed after load (for example `.text` now `ERW--`) means something called `VirtualProtect` on it.
- A `PRV` region with `ERW--` and no module name, created after the sample started, is a classic place to look for unpacked code. Dump it and run your static triage on the dump.
:::

## Interpreting what you see

:::intermediate
| You see | Likely meaning |
|---|---|
| `IMG` region with a module name | A loaded EXE or DLL, normal |
| `PRV`, `-RW--`, large, growing | Heap, normal |
| `PRV`, `-RW-G` just below a stack | Stack guard page, normal |
| `PRV`, `ERW--`, no name, new | Code written at runtime, inspect it |
| `IMG` `.text` with `W` | The code was patched or unpacked in place |
| Access violation at `0x00000008` | NULL pointer plus an offset, a bug, not an attack |
:::

:::advanced
- An access violation's address tells a story. A read at `0x00000000` to `0x0000FFFF` is a NULL dereference. A write to an `ER---` page is a write to code. Executing at `0x41414141` means a return address or function pointer was overwritten with data.
- JIT compilers (browsers, .NET) legitimately use RWX or RW then RX memory. Context decides. A tiny console tool that does it is more interesting than a browser.
:::

## Common mistakes

:::mistake Virtual is not fake
Virtual memory is real memory with a translation step. "Virtual" only means the address is a per-process name, not a RAM chip location.
:::

- Thinking two processes with the same address share data. They do not, unless they map the same section.
- Thinking reserved memory uses RAM. It only takes an address range.
- Forgetting that the low 64 KB is never mapped. A crash there is almost always a NULL pointer.
- Assuming `PAGE_EXECUTE_READWRITE` alone proves malice. Combine it with what is written there and where execution goes.
- Mixing up page (virtual) and page frame (physical).

:::exam Fast checks in a practical exam
- Split any 32-bit address into page number and offset in your head: drop or keep the last three hex digits.
- Name the user and kernel ranges of a classic 32-bit process.
- Find a region in x32dbg's Memory Map and say whether it is code, data, stack or heap.
:::

## How it connects

- **processes-and-threads**: every process owns one address space, every thread one stack inside it.
- **user-and-kernel**: the kernel half and the supervisor bit.
- **loading-an-image**: how PE sections become image regions with their protections.
- **aslr-dep-relocations**: random bases and the NX bit.
- **memory-bugs** and **memory-corruption**: what happens when code writes past a buffer.

## You should now be able to

- Explain virtual and physical addresses, pages and page frames, and why each process has its own page table.
- Split a 32-bit virtual address into directory index, table index and offset.
- Draw the classic 32-bit layout with user space `0x00000000` to `0x7FFFFFFF` and shared kernel space `0x80000000` to `0xFFFFFFFF`.
- Read page states (free, reserved, committed), types (image, mapped, private) and protections (R, RW, RX, RWX, guard, no access).
- Use x32dbg's Memory Map to find suspicious runtime regions.
- Read `VirtualAlloc` and `VirtualProtect` arguments in assembly and name the constants.
