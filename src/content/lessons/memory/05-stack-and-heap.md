---
id: stack-and-heap
title: The stack and the heap
track: memory
order: 5
minutes: 45
summary: Explain how stack frames hold arguments, the return address and locals, how the heap gives memory at runtime with malloc and free, and read both in a debugger.
prereqs: pointers, arrays-and-strings
concepts: stack, heap, stack-frame, malloc, free, esp, ebp, push, pop, call, ret, prologue, epilogue
tools: x32dbg, ghidra
labs: lab-stack-frames
---

## In short

- Every running program gets two main kinds of working memory: the **stack** and the **heap**.
- The **stack** is LIFO (last in, first out). Each function call gets a **stack frame** with its arguments, the return address and its local variables.
- Stack sizes must be known at **compile time**. The stack is fast and cleans itself up when a function returns.
- The **heap** gives memory at **runtime**, in any size, with `malloc`, `calloc` and `realloc`. You must give it back with `free`.
- A pointer that lives on the stack often points to data on the heap.

## What it is

:::beginner
Two pictures:

- The **stack** is a pile of plates. You can only put a plate on top, or take the top plate off. The last plate you put on is the first one you take off.
- The **heap** is a big storage hall. You ask the manager for a space of a certain size. You get a ticket with the space number. You must keep the ticket, because the hall has no other order. When you are done, you hand the ticket back.
:::

:::intermediate
| | Stack | Heap |
|---|---|---|
| Who manages it | the compiler and CPU (`push`, `pop`, `call`, `ret`) | the heap manager (`malloc`, `free`, `HeapAlloc`) |
| Size of items | fixed, known at compile time | any size, chosen at runtime |
| Lifetime | until the function returns | until `free` is called |
| Speed | very fast (move `ESP`) | slower (search for a free block) |
| Typical total size | 1 MB per thread by default on Windows | can grow to most of free memory |
| Order | strict LIFO | no order: you keep the address |
:::

:::advanced
Both are just regions of the process's virtual memory.

- Each **thread** has its own stack. A new thread gets its own region, by default 1 MB reserved on Windows (set by the linker, `/STACK`).
- A process has a **default heap** (`GetProcessHeap`) and can create more (`HeapCreate`). The C runtime's `malloc` in modern MSVC calls `HeapAlloc` on a heap it manages.
- Large or special allocations use `VirtualAlloc` directly, which hands out whole pages (4 KB, `0x1000`, each) with chosen permissions. Malware often uses `VirtualAlloc` to get memory for unpacked code.
:::

::diagram[stack-frame]

## Why it exists

:::beginner
Functions call other functions, which call others. Each needs a little scratch space while it works, and must know where to go back when it is done. The stack does that automatically, in the right order.

But some data must stay after a function ends, or has a size nobody knew in advance, like text a user types. That is what the heap is for.
:::

:::intermediate
Problems the stack cannot solve:

- Storing data whose size is only known at runtime, such as user input or a downloaded file.
- Data that must grow while the program runs.
- Data that must outlive the function that created it.

All stack sizes must be fixed when compiling. The heap solves all three.
:::

:::advanced
The trade-off is safety. Stack memory is reclaimed automatically when the frame is popped. Heap memory is reclaimed only when the program says so. That manual step is the source of leaks, double frees and use-after-free bugs, covered in the next lesson.
:::

## How it works: the stack

:::beginner
When a program starts, its stack is created. Then:

- Each **function call** puts a new frame on top.
- When the function **returns**, its frame is removed.
- The top of the stack is tracked by a register called the **stack pointer** (`ESP`).
:::

:::intermediate
On x86 the stack **grows down**: toward lower addresses.

- `push eax` subtracts 4 from `ESP`, then writes `EAX` at `[esp]`.
- `pop eax` reads `[esp]` into `EAX`, then adds 4 to `ESP`.
- `call f` pushes the **return address** (the address of the next instruction) and jumps to `f`.
- `ret` pops that address into `EIP`, so execution continues after the call.

A frame holds, from higher to lower addresses:

| Item | Where (with an EBP frame) |
|---|---|
| arguments (pushed by the caller) | `[ebp+8]`, `[ebp+0Ch]`, ... |
| return address (pushed by `call`) | `[ebp+4]` |
| saved EBP of the caller | `[ebp]` |
| local variables | `[ebp-4]`, `[ebp-8]`, ... |
:::

::diagram[push-pop]

:::advanced
The standard **prologue** and **epilogue**:

```asm
push    ebp            ; save caller's frame base
mov     ebp, esp       ; new frame base
sub     esp, 10h       ; room for 16 bytes of locals
...
mov     esp, ebp       ; drop locals (or: leave)
pop     ebp            ; restore caller's frame base
ret                    ; pop return address into EIP
```

`leave` does `mov esp, ebp` plus `pop ebp` in one instruction. The `sub esp, N` tells you how many bytes of locals the function has. Note the word "stack pointer" means `ESP`, the top of the stack. The register that says which instruction runs next is `EIP`. Return addresses on the stack are how `EIP` gets back to the caller.
:::

### Watch a frame being built

:::intermediate
Step through this in the simulator and watch `ESP`, `EBP` and the stack. Start `ESP` is `0x0019FF80`.

```asm-run
; square(6) with a classic frame
push 6              ; argument
call square         ; pushes return address
add esp, 4          ; cdecl: caller removes the argument
hlt
square:
push ebp
mov ebp, esp
sub esp, 4          ; one local: result
mov eax, [ebp+8]    ; x = 6
imul eax, eax       ; x * x
mov [ebp-4], eax    ; result = 36
mov eax, [ebp-4]    ; return value in EAX
leave
ret
```

Inside `square`, after the prologue:

| Address | Value | Meaning |
|---|---|---|
| `0x0019FF7C` | 6 | argument `x` (`[ebp+8]`) |
| `0x0019FF78` | return address | back into the caller |
| `0x0019FF74` | 0 | saved EBP (`[ebp]`), EBP = `0x0019FF74` |
| `0x0019FF70` | 36 | local `result` (`[ebp-4]`) |

At the end `EAX` = 36 (`0x24`) and `ESP` is back to `0x0019FF80`.
:::

::widget[stack-lab]

:::advanced
In C, recursion makes the stack visible. Each call has its own `n`:

```c-run
#include <stdio.h>

int factorial(int n) {
    int result;
    if (n <= 1) {
        return 1;
    }
    result = n * factorial(n - 1);
    printf("frame for n=%d returns %d\n", n, result);
    return result;
}

int main(void) {
    printf("4! = %d\n", factorial(4));
    return 0;
}
```

Output:

```text
frame for n=2 returns 2
frame for n=3 returns 6
frame for n=4 returns 24
4! = 24
```

The deepest frame (`n=1`) returns first, then `n=2`, and so on. LIFO. Without a stop condition the recursion would use up the stack, and Windows raises **stack overflow** (`0xC00000FD`).
:::

## How it works: the heap

:::beginner
To get heap memory in C you call `malloc` with a size in bytes. It gives back the address of the new block. You keep that address in a pointer. When you are done, you call `free` with the same address.

Rule: **every `malloc` needs exactly one `free`.**
:::

:::intermediate
The heap functions:

| Function | Does | Notes |
|---|---|---|
| `malloc(size)` | reserves `size` bytes | contents are garbage, returns `NULL` on failure |
| `calloc(count, size)` | reserves `count x size` bytes | contents set to zero |
| `realloc(p, new_size)` | grows or shrinks a block | may **move** it, returns the new address |
| `free(p)` | gives the block back | `p` itself still holds the old address |

`malloc` returns `void *`, so the result is cast to the type you need:

```c
int *heap_allocated = (int *)malloc(sizeof(int));
```

The **pointer variable** `heap_allocated` is a local, so it lives on the **stack**. The 4 bytes it points to live on the **heap**.
:::

```c-run
#include <stdio.h>
#include <stdlib.h>

int square(int x) {
    int result = x * x;      /* local: on the stack */
    return result;
}

int main(void) {
    int local = square(6);   /* on the stack */
    int *box;
    int *list;
    int *bigger;
    int i;

    box = (int *)malloc(sizeof(int));
    if (box == NULL) return 1;
    *box = local;            /* the value now lives on the heap */
    printf("local on stack = %d, *box on heap = %d\n", local, *box);

    list = (int *)calloc(4, sizeof(int));   /* zeroed */
    if (list == NULL) { free(box); return 1; }
    for (i = 0; i < 4; i++) list[i] = (i + 1) * 10;

    bigger = (int *)realloc(list, 6 * sizeof(int));
    if (bigger == NULL) { free(list); free(box); return 1; }
    list = bigger;           /* use the new address */
    list[4] = 50;
    list[5] = 60;

    for (i = 0; i < 6; i++) printf("%d ", list[i]);
    printf("\n");

    free(list);
    free(box);
    list = NULL;
    box = NULL;
    return 0;
}
```

:::intermediate
Output:

```text
local on stack = 36, *box on heap = 36
10 20 30 40 50 60
```

Open the memory visualiser and watch: `box` and `list` are boxes in `main`'s stack frame, with arrows into heap blocks. After `realloc`, the arrow from `list` may point to a different block.
:::

::diagram[heap]

:::advanced
Why `realloc` goes into a temporary pointer: if it fails it returns `NULL` and leaves the old block alone. Writing `list = realloc(list, ...)` would lose the only copy of the old address on failure, which is a leak.

Inside, a heap block has a small header before the address you get (size, flags, and on Windows an encoded value checked for corruption). The address `malloc` returns is usually aligned to 8 bytes on 32-bit Windows. You never touch the header, but heap corruption bugs damage it, and Windows then stops the process with `0xC0000374` (heap corruption).
:::

## In memory and in the CPU

:::beginner
In a 32-bit process, the stack and the heap are in different places in the address space. The program's own code is usually near `0x00400000`.
:::

:::intermediate
A typical 32-bit layout (exact values vary with ASLR):

| Region | Typical addresses | Holds |
|---|---|---|
| main thread stack | often around `0x0019xxxx` | frames, locals, return addresses |
| program image | `0x00400000` and up | code (`.text`), data (`.data`, `.rdata`) |
| heap blocks | varies, often `0x00Axxxxx` to `0x0Fxxxxxx` | `malloc` and `HeapAlloc` memory |
| system DLLs | often `0x70000000` and above | `kernel32.dll`, `ntdll.dll` |

These are tendencies, not rules. Use the debugger's memory map to be sure.
:::

:::advanced
How to tell what kind of memory an address is in x32dbg's **Memory Map** tab:

- The stack region is labelled as the thread's stack.
- Heap regions show as private memory, often labelled as a heap.
- Image regions show the module name and section names, with permissions like `ER` for code and `RW` for data.
- A private region with `ERW` (execute, read, write) permissions that is not part of any image deserves attention. It is often memory from `VirtualAlloc` holding code written at runtime.
:::

::diagram[address-space]

## In code and in assembly

:::intermediate
A heap allocation in a 32-bit disassembly:

```asm
push    10h                 ; 16 bytes
call    _malloc
add     esp, 4
mov     [ebp-8], eax        ; save the pointer in a local (stack)
test    eax, eax
jz      short alloc_failed
mov     dword ptr [eax], 7  ; write into the heap block
...
push    dword ptr [ebp-8]
call    _free
add     esp, 4
```

The address returned in `EAX` is stored in a stack slot. Later reads like `mov ecx, [ebp-8]` then `mov edx, [ecx+4]` reach into the heap block.
:::

:::advanced
Windows API equivalents you will see in samples:

| C runtime | Win32 | Notes |
|---|---|---|
| `malloc` | `HeapAlloc(GetProcessHeap(), 0, size)` | `HEAP_ZERO_MEMORY` (`0x8`) flag makes it zeroed |
| `free` | `HeapFree(heap, 0, p)` | |
| (none) | `VirtualAlloc(NULL, size, 0x3000, 0x40)` | `0x3000` = reserve plus commit, `0x40` = execute, read and write |
| (none) | `VirtualProtect(p, size, 0x20, &old)` | change to execute, read |

`VirtualAlloc` with `0x40` (PAGE_EXECUTE_READWRITE), followed by a copy loop and then a jump into that memory, is a classic unpacking sign.
:::

## How to observe it

:::beginner
In x32dbg, the **stack pane** (bottom right) shows the stack. The top line is the address in `ESP`. Each line is one DWORD. When you step over a `push`, a new line appears on top.
:::

:::intermediate
Stack reading workflow at a breakpoint on a function's first instruction:

1. `[esp]` is the return address. x32dbg shows it as "return to ...".
2. `[esp+4]` is the first argument, `[esp+8]` the second, and so on.
3. After the prologue, use `[ebp+8]` and up for arguments, `[ebp-4]` and down for locals.

Heap reading workflow:

1. Break after a call to `malloc` or `HeapAlloc`.
2. `EAX` holds the new block's address. Follow it in the dump.
3. Watch it fill as you step. Decoded strings and unpacked data often appear here.
:::

:::advanced
Use the **call stack** view to see the chain of return addresses: which function called which. If it shows addresses that are not in any module, code is running from dynamically allocated memory. For heap tracing, a breakpoint on `HeapAlloc` (or `RtlAllocateHeap` in `ntdll.dll`, which it calls) with a condition on the size argument lets you catch one particular allocation.
:::

## Interpreting what you see

:::beginner
- `sub esp, 200h` at the start of a function: it has 512 bytes of locals, maybe a buffer.
- `malloc` with a size from input: the program stores data of variable size on the heap.
:::

:::intermediate
Case. In `invoice_viewer.exe` you see:

```asm
push    40h               ; PAGE_EXECUTE_READWRITE
push    3000h             ; MEM_COMMIT | MEM_RESERVE
push    dword ptr [ebp-0Ch]
push    0
call    ds:VirtualAlloc
mov     [ebp-10h], eax
```

followed by a loop that copies bytes into `[ebp-10h]` and then `call dword ptr [ebp-10h]`. Reading: the program makes executable memory, fills it, and runs it. A viewer has no reason to do that. It is likely unpacking or loading code. In a debugger, break on the `call` and dump that region to analyse the new code.
:::

:::advanced
Stack evidence after a crash: walk the stack pane from `ESP` upward and look for values that point into code (return addresses). They tell you the call path even when the frame chain is damaged. If the return address slot holds data (like `0x41414141`), the frame was overwritten. That is the link to the next lesson.
:::

## Common mistakes

:::mistake The stack grows up
On x86 it grows **down**. `push` makes `ESP` smaller.
:::

:::mistake free sets the pointer to NULL
`free` releases the block but the pointer still holds the old address. Set it to `NULL` yourself.
:::

:::mistake A local array can have a size chosen at runtime
In classic C, stack arrays need a compile-time size. (C99 variable-length arrays exist, but MSVC does not support them.) Runtime sizes go on the heap.
:::

- Returning the address of a local variable. The frame is gone after `ret`.
- Forgetting that `realloc` can move the block.
- Thinking the heap is one ordered list you can walk like an array.

## How it connects

- **Memory bugs** next: what goes wrong with both stack and heap.
- **Stack instructions** and **calling conventions** in the assembly track go deeper into `push`, `pop`, `call` and `ret`.
- **Virtual memory** in the Windows track explains pages and memory regions.
- **Breakpoints** and **debugger layout** show the stack pane in detail.
- **Memory corruption** in the malware track uses the stack frame layout.

## You should now be able to

- Explain LIFO and how `push`, `pop`, `call` and `ret` change `ESP`.
- Draw a 32-bit stack frame with arguments, return address, saved EBP and locals.
- Read `[ebp+8]` as an argument and `[ebp-4]` as a local.
- Explain why stack sizes must be known at compile time.
- Use `malloc`, `calloc`, `realloc` and `free` correctly, including the `realloc` temporary.
- Explain that a pointer on the stack can point to a block on the heap.
- Recognise `VirtualAlloc` with execute permission as a sign of runtime code.
