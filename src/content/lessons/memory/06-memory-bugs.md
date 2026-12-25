---
id: memory-bugs
title: Memory bugs and how they are prevented
track: memory
order: 6
minutes: 45
summary: Recognise memory leaks, double frees, use-after-free, buffer overflows and undefined behaviour in C code and in crashes, and explain the habits, tools and language designs that prevent them.
prereqs: stack-and-heap, arrays-and-strings
concepts: memory-leak, double-free, use-after-free, buffer-overflow, undefined-behaviour, heap, stack-frame, stack-cookie, dep, aslr, free, malloc
tools: x32dbg, ghidra
labs: lab-stack-frames
---

## In short

- Manual memory management is fast but easy to get wrong, even for experts.
- **Memory leak**: memory is allocated and never freed. **Double free**: freed twice. **Use-after-free**: used after it was freed, through a **dangling pointer**.
- **Buffer overflow**: writing past the end of a buffer, often through `strcpy` or `memcpy`.
- These bugs cause crashes, data leaks, and in the worst case let an attacker change what the program does.
- Prevention: good habits (set freed pointers to `NULL`, explicit sizes, safe APIs, compiler warnings), tools (sanitizers, Valgrind), and safer designs (C++ smart pointers, garbage collection, Rust ownership).

## What it is

:::beginner
Back to the storage hall from the heap lesson.

- **Leak**: you rent a space and never return the ticket. Do that enough times and the hall is full.
- **Double free**: you return the same ticket twice. The manager's records are now wrong.
- **Use-after-free**: you returned the ticket, but keep walking into the space. Someone else may be using it now.
- **Buffer overflow**: you put more boxes in your space than fit, and they spill into your neighbour's space.
:::

:::intermediate
| Bug | What happens | Typical effect |
|---|---|---|
| memory leak | `malloc` without `free` | memory use grows, slowdown, out of memory |
| double free | `free(p)` twice | heap metadata corrupted, crash |
| use-after-free | read or write through a freed pointer | stale data, crash, or corruption of a new object |
| dangling pointer | pointer to freed memory or to a dead stack frame | leads to use-after-free |
| buffer overflow | write beyond a buffer's end | overwrite neighbours, crash |
| undefined behaviour | code the C standard gives no meaning | anything, including "works on my machine" |
:::

:::advanced
Why these matter for security: each bug lets data end up somewhere the program did not plan. If that somewhere controls execution (a return address, a function pointer, a C++ vtable pointer), the program can be steered. This is the basis of memory corruption exploitation. MIHx01 teaches the defender's view: what happens in memory, why it crashes, which mitigations stop it, and how to recognise it in a sample or a crash dump.
:::

::diagram[memory-bugs]

## Why it exists

:::beginner
In C, you are in charge of memory. The language does not check your work. One small slip, in one of thousands of lines, is enough.
:::

:::intermediate
Root causes:

- C has no automatic bounds checking.
- `free` does not clear the pointer, so it still looks valid.
- Ownership is unclear: which function is responsible for freeing a block?
- Error paths are easy to forget: a function returns early and skips the `free`.
- Old APIs (`strcpy`, `sprintf`, `gets`) have no size argument at all.
:::

:::advanced
These bugs persist because the speed and control of manual memory management are real benefits, and because huge amounts of existing code (operating systems, browsers, drivers) are written in C and C++. Large vendors have reported for years that a majority of their serious security bugs are memory safety bugs. That is the reason for the push toward memory-safe languages.
:::

## How it works: the bugs

The bug examples below are shown only, in plain code blocks. They are not runnable on purpose: their behaviour is undefined.

### Memory leak

:::beginner
Every `malloc` must have a matching `free`. If you forget, the memory stays reserved until the program exits.
:::

:::intermediate
```c
void log_event(const char *msg) {
    char *copy = malloc(strlen(msg) + 1);
    if (copy == NULL) return;
    strcpy(copy, msg);
    if (msg[0] == '#') {
        return;              /* leak: copy is never freed on this path */
    }
    puts(copy);
    free(copy);
}
```

Called a million times, this leaks every `#` message. A long-running service slowly eats memory.
:::

:::advanced
Leaks are usually a reliability problem, not a direct security hole. But they can be a denial of service, and leaked blocks that hold secrets stay in memory longer than intended. In dynamic analysis, a process whose private memory grows steadily while idle is worth a look. It may be leaking, or deliberately buffering data (for example collecting keystrokes before sending them).
:::

### Double free

:::beginner
Each block must be freed **exactly once**. Freeing twice is like returning a ticket twice. The heap manager's bookkeeping breaks.
:::

:::intermediate
```c
char *buf = malloc(64);
/* ... */
free(buf);
/* ... later, on an error path ... */
free(buf);                  /* double free */
```

The first `free` puts the block on a free list. The second puts the same block there again. Later two different `malloc` calls can get the **same** block, and two parts of the program overwrite each other's data.
:::

:::advanced
Modern heaps check for this. The Windows heap detects many double frees and corrupted block headers and terminates the process with `0xC0000374` (STATUS_HEAP_CORRUPTION), sometimes logged as a fail-fast exception. That is a crash, but a safe one: the program stops instead of running with a broken heap. If you see this code in a crash report for a sample, look for two `free` (or `HeapFree`) calls reachable with the same pointer.
:::

### Use-after-free and dangling pointers

:::beginner
After `free(p)`, the pointer `p` still holds the old address. It now **dangles**: it points to memory that is no longer yours. Using it is a use-after-free.
:::

:::intermediate
```c
struct session *s = malloc(sizeof(struct session));
s->user_id = 42;
free(s);
/* s still holds the old address: a dangling pointer */
printf("%d\n", s->user_id);     /* use-after-free: may print 42, or garbage */
```

A second kind of dangling pointer points into a dead stack frame:

```c
int *make_counter(void) {
    int count = 0;
    return &count;               /* count dies when the function returns */
}
```

The address is valid only while `make_counter` runs. The next function call reuses that stack space.
:::

:::advanced
Why use-after-free is dangerous: after `free`, the heap can give the same block to a new allocation. If an attacker can make the program allocate their own data there, the old pointer now reads attacker data as if it were the old object. If that object had a function pointer or vtable pointer, a later call through the stale pointer goes where the new data says. In crash dumps, use-after-free often shows as a fault at an address that looks valid but holds patterns like `0xFEEEFEEE` (Windows debug heap fill for freed memory) or `0xDDDDDDDD` (MSVC debug CRT fill for freed memory).
:::

### Buffer overflow

:::beginner
C does not check array sizes. If you copy 100 bytes into a 16-byte buffer, the extra 84 bytes go into whatever is next in memory.
:::

:::intermediate
```c
void greet(const char *name) {
    char buf[16];
    strcpy(buf, name);           /* no size limit */
    printf("Hello %s\n", buf);
}
```

If `name` is longer than 15 characters (plus the terminator), `strcpy` keeps writing. Other risky calls: `strcat`, `sprintf`, `gets`, and `memcpy` with a size that comes from input.

In the stack frame, the bytes after `buf` are the saved `EBP` and then the **return address**:

| Address (relative) | Contents |
|---|---|
| `[ebp+4]` | return address |
| `[ebp]` | saved EBP |
| `[ebp-4]` to `[ebp-10h]` | `buf[16]` |

A long name overwrites `buf`, then saved `EBP`, then the return address. When `greet` executes `ret`, the CPU jumps to whatever bytes the name put there.
:::

::diagram[overflow-frame]

:::advanced
What the analyst sees when this crashes: in x32dbg, an exception at an `EIP` that is not code, for example `EIP = 0x41414141`. `0x41` is `A`, so a long run of `A` characters in the input reached the return address. The stack pane shows the same pattern where the frame used to be. That is the fingerprint of a stack overflow: the crash address is made of input bytes.

Heap overflows look different. They corrupt the next block's header or data, and the crash happens later, often inside `free` or `HeapAlloc`, far from the bug.
:::

### Undefined behaviour

:::intermediate
The C standard calls some operations **undefined behaviour** (UB). The compiler may assume they never happen and do anything when they do. Examples:

- reading or writing outside an array
- using a pointer after `free`
- reading a local variable that was never set
- signed integer overflow (`INT_MAX + 1`)
- dereferencing `NULL`
- modifying a string literal
:::

:::advanced
UB is treacherous because the code may seem to work. A use-after-free may print the right value in a debug build, and the wrong one, or crash, in a release build. An optimiser may delete a check like `if (x + 1 < x)` for signed `x`, because overflow "cannot happen". When a bug "only appears in release builds", UB is the first suspect.
:::

## How it works: prevention

### Best practices

:::beginner
- After `free(p)`, write `p = NULL;`.
- Always pass the real size of the destination.
- Do not use `strcpy`, `strcat`, `sprintf` or `gets`. Use `snprintf` or the sized `_s` versions.
- Turn on compiler warnings and read them.
- Read the manual page of every function you use. Know what it returns on error.
:::

:::intermediate
- Decide who **owns** each heap block. The owner frees it, exactly once.
- Free on **every** path. A single exit point with clean-up code helps.
- Check every `malloc` result for `NULL`.
- Use `calloc` for counts times sizes. Good implementations check that the multiplication does not overflow.
- Compile with warnings: `gcc -Wall -Wextra`, MSVC `/W4`, and the static analyser (`/analyze` in MSVC).
:::

### Tools

:::intermediate
| Tool | Finds | Use |
|---|---|---|
| AddressSanitizer (`-fsanitize=address`) | overflows, use-after-free, double free, leaks | gcc, clang, and MSVC (`/fsanitize=address`) |
| UndefinedBehaviorSanitizer (`-fsanitize=undefined`) | signed overflow, bad shifts, misaligned access | gcc, clang |
| Valgrind (memcheck) | leaks, invalid reads and writes, invalid frees | Linux, no recompile needed |
| Application Verifier and PageHeap | heap misuse in Windows programs | Windows, enable per executable |
:::

:::advanced
Typical Valgrind messages and their meaning:

```text
Invalid read of size 4             -> read outside a valid block (overflow or use-after-free)
Invalid free() / delete            -> double free or freeing a bad pointer
Address 0x... is 0 bytes inside a block of size 16 free'd   -> use-after-free
16 bytes in 1 blocks are definitely lost   -> leak
```

PageHeap places each allocation at the end of a page with an inaccessible guard page after it. Any overflow, even by one byte, faults immediately at the exact instruction.
:::

### Smart pointers in C++

:::intermediate
C++ keeps manual memory but adds tools. Since C++11:

- `std::unique_ptr<T>`: exactly **one owner**. When the owner goes out of scope, the memory is freed automatically. It can be moved, not copied.
- `std::shared_ptr<T>`: **many owners** with a **reference count**. Each copy adds 1. Each destroyed copy subtracts 1. At 0, the memory is freed.
- `std::weak_ptr<T>`: observes a `shared_ptr` without owning it, to break reference cycles.

```cpp
{
    auto cfg = std::make_unique<Config>();   /* allocated */
    cfg->load();
}                                            /* freed here, automatically */
```

This makes leaks and double frees much rarer. The cost is a more complex language.
:::

### Garbage collection

:::intermediate
Python, JavaScript, Java and C# manage memory for you with a **garbage collector** (GC):

- You allocate freely. There is no `free`.
- The GC finds objects that nothing refers to any more and frees them.
- No double free and no use-after-free in normal code.
- The cost: extra CPU and memory, and pauses when the GC runs.

CPython mainly uses reference counting plus a cycle detector. Java and .NET use tracing collectors that walk from "root" references and free what they cannot reach.
:::

### Rust ownership

:::advanced
Rust takes a third path: no garbage collector, and no manual `free`.

- **Ownership**: every value has exactly one owner. When the owner goes out of scope, the value is freed.
- **Moves**: assigning a value to another variable moves ownership. The old variable can no longer be used.
- **Borrowing**: code can borrow a reference. Many shared (`&T`) borrows **or** one mutable (`&mut T`) borrow at a time, never both.
- The **borrow checker** enforces these rules at **compile time**. Code with a use-after-free or a data race does not compile.

So whole classes of runtime bugs become compile errors. Rust also checks array bounds at runtime and stops (panics) instead of overflowing. An `unsafe` block can opt out for low-level work, which concentrates risk in small, reviewable places.
:::

## In memory and in the CPU

:::beginner
None of these bugs is visible to the CPU as a bug. The CPU just reads and writes addresses. The damage shows up later, when something uses the wrong data.
:::

:::intermediate
Operating system and compiler **mitigations** turn many silent bugs into clean crashes:

| Mitigation | Stops | How |
|---|---|---|
| stack cookie (`/GS`) | return address overwrite by a linear overflow | random value before the return address, checked before `ret` |
| DEP (NX) | running injected data as code | stack and heap pages are not executable |
| ASLR | jumping to known addresses | randomises image, stack and heap addresses |
| SafeSEH, SEHOP | hijacking exception handlers | validates the exception handler chain |
| CFG (Control Flow Guard) | indirect calls to arbitrary addresses | checks call targets against a list |
| heap integrity checks | double free, corrupted headers | validate block metadata, terminate on damage |
:::

::diagram[mitigations]

:::advanced
How each one looks to an analyst:

- A `/GS` function loads `___security_cookie`, XORs it with `EBP`, stores it in the frame, and calls `@__security_check_cookie@4` before returning. A failed check ends the process with `0xC0000409`.
- DEP violations show as access violations on **execute**, at an address inside a stack or heap region.
- PE header flags show which mitigations a binary opted into: `DllCharacteristics` bit `0x0040` (dynamic base, ASLR), `0x0100` (NX compatible, DEP) and `0x4000` (guard CF). Checking them is part of static triage.
:::

## In code and in assembly

:::intermediate
The same patterns written safely. This one is runnable:

```c-run
#include <stdio.h>
#include <stdlib.h>
#include <string.h>

void release(char **pp) {
    free(*pp);
    *pp = NULL;               /* no dangling pointer left behind */
}

int main(void) {
    const char *input = "a-very-long-visitor-name";
    char buf[16];
    char *copy;

    /* bounded copy: never more than the buffer can hold */
    snprintf(buf, sizeof(buf), "%s", input);
    printf("buf = %s (%d chars)\n", buf, (int)strlen(buf));

    copy = (char *)malloc(strlen(input) + 1);   /* explicit size */
    if (copy == NULL) return 1;
    memcpy(copy, input, strlen(input) + 1);
    printf("copy = %s\n", copy);

    release(&copy);
    release(&copy);           /* safe: free(NULL) does nothing */
    printf("copy is %s\n", copy == NULL ? "NULL" : "set");
    return 0;
}
```

Output:

```text
buf = a-very-long-vis (15 chars)
copy = a-very-long-visitor-name
copy is NULL
```

`free(NULL)` is defined to do nothing, so setting the pointer to `NULL` turns a would-be double free into a harmless call.
:::

:::advanced
A `/GS` protected function in a 32-bit disassembly:

```asm
push    ebp
mov     ebp, esp
sub     esp, 14h
mov     eax, ___security_cookie
xor     eax, ebp
mov     [ebp-4], eax          ; cookie sits just below saved EBP
...
mov     ecx, [ebp-4]
xor     ecx, ebp
call    @__security_check_cookie@4
mov     esp, ebp
pop     ebp
ret
```

A linear overflow from a buffer below `[ebp-4]` must pass through the cookie to reach the return address. If the cookie changed, the check fails and the process ends before `ret` runs.
:::

::widget[memory-viz]

## How to observe it

:::beginner
In a debugger, these bugs usually show up as a crash. x32dbg stops and shows the exception code and the address.
:::

:::intermediate
Exception codes to know:

| Code | Name | Common cause |
|---|---|---|
| `0xC0000005` | access violation | NULL pointer, dangling pointer, overflowed pointer |
| `0xC0000409` | stack buffer overrun | `/GS` cookie check failed |
| `0xC0000374` | heap corruption | double free, heap overflow |
| `0xC00000FD` | stack overflow | endless recursion, huge stack arrays |
:::

:::advanced
Crash triage questions:

1. What instruction faulted, and was it a read, a write or an execute?
2. What address? NULL-ish, input-shaped (`0x41414141`), freed-fill (`0xFEEEFEEE`), or a real but wrong address?
3. Which function and which call stack led there?
4. Where did the bad value come from? Track it back to an input or an earlier `free`.

When you analyse a sample that **exploits** a bug in another program, the same reasoning applies from the other side: you look for the oversized input or the crafted file, and the crash or unexpected execution it causes in the target.
:::

## Interpreting what you see

:::beginner
- A crash at `0x41414141`: input reached the return address.
- A crash inside `free`: heap damage happened earlier.
- A crash at address 0 or a little above: a NULL pointer was used.
:::

:::intermediate
Case. A document viewer under test crashes with `0xC0000005` when opening `report_04.mih`. x32dbg shows `EIP = 0x43434343` and the stack is full of `43 43 43 43` (`CCCC`). Reading: data from the file reached the saved return address of some function. Look for the function whose stack frame held the file data, find the copy (`memcpy` with a length from the file, or `strcpy`), and check why the length was not limited.
:::

:::advanced
Combine with static checks. Does the faulting module have `/GS`? If the cookie existed, why did execution reach `ret`? Possibly the overwrite hit something else first, such as a function pointer or an exception handler record on the stack. Reports should state the bug class (stack overflow, heap overflow, use-after-free), the input that triggers it, and which mitigations were active.
:::

:::warn Defensive scope
MIHx01 explains how memory bugs behave so you can recognise, triage and report them. Building exploits is out of scope.
:::

## Common mistakes

:::mistake free makes the pointer safe
The pointer still holds the old address. Only setting it to `NULL` makes later misuse visible.
:::

:::mistake It works, so it is correct
Undefined behaviour can appear to work, then fail with a different compiler, option or input.
:::

:::mistake strncpy is always safe
It can leave the result without a terminator.
:::

- Freeing memory that was not allocated with `malloc` (a stack address or a string literal).
- Mixing allocators: freeing `HeapAlloc` memory with `free`, or `new` memory with `free`.
- Thinking garbage-collected languages have no memory problems at all. They can still leak through references that are kept forever.

## How it connects

- **Bitwise operations** come next and finish the memory track.
- **ASLR, DEP and relocations** in the Windows track explain the mitigations at OS level.
- **Exceptions and patching** in the debugging track covers exception handling in x32dbg.
- **Memory corruption** in the malware track uses this lesson to recognise exploitation attempts.

## You should now be able to

- Explain memory leak, double free, use-after-free, dangling pointer and buffer overflow in one sentence each.
- Find each of these bugs in a short piece of C.
- Draw how a stack buffer overflow reaches the saved EBP and return address.
- Explain what undefined behaviour means and why it can look harmless.
- Name the best practices that prevent each bug.
- Name sanitizers, Valgrind and PageHeap and what each finds.
- Explain unique and shared smart pointers, garbage collection and Rust ownership and borrowing.
- Read a crash: exception code, faulting address and what it suggests.
