---
id: pointers-deep
title: Pointers in depth, arithmetic, structs and function pointers
track: memory
order: 4
minutes: 45
summary: Trace pointer arithmetic, double pointers, struct field offsets and function pointers in C, and recognise them as scaled offsets, [reg+8] operands and indirect calls in assembly.
prereqs: pointers, arrays-and-strings
concepts: pointer, struct, function-pointer, indirect-call, cast, dereference, endianness
tools: ghidra, ida-free, x32dbg
labs: lab-pointers
---

## In short

- Adding 1 to a pointer moves it by **one element**, not one byte. `int *p; p + 1` moves 4 bytes.
- A **double pointer** (`char **`) is a pointer to a pointer. It lets a function hand back an address.
- A **struct** groups fields at fixed **offsets**. In assembly a field is `[reg+offset]`, for example `[eax+8]`.
- A **function pointer** holds the address of code. Calling through it is an **indirect call** such as `call eax`.
- A **cast** changes how the bytes are read, never the bytes themselves.

## What it is

:::beginner
In the pointers lesson a pointer was a paper with a house number. Now we add four tricks:

- **Arithmetic**: "go 3 houses further down the street".
- **Pointer to a pointer**: a paper that tells you where another paper is kept.
- **Structs**: one house with several rooms. Each room is always at the same spot from the front door.
- **Function pointers**: a paper with the address of a worker instead of a box. You call the worker by going to that address.
:::

:::intermediate
| Idea | C | Typical assembly |
|---|---|---|
| move to next element | `p + 1` (for `int *`) | `add eax, 4` |
| pointer to pointer | `char **pp; *pp` | `mov eax, [ecx]` then `mov al, [eax]` |
| struct field | `r->id` | `mov eax, [ecx+4]` |
| call through pointer | `op(3, 4)` | `call dword ptr [ebp-8]` or `call eax` |
| cast | `(unsigned char *)&x` | nothing, or a different size like `movzx` |
:::

:::advanced
These are the patterns that make decompiled code readable or unreadable. A decompiler that does not know a struct shows `*(int *)(param_1 + 8)`. Once you define the struct and type the parameter, it becomes `param_1->port`. Most of the craft of reversing native code is recognising these four shapes and naming them.
:::

::diagram[pointer]

## Why it exists

:::beginner
Real programs keep related data together (a user has a name, an id and a flag) and choose behaviour at runtime (which action to run when a button is pressed). Structs and function pointers make that possible in C.
:::

:::intermediate
- Arithmetic lets code walk through arrays and buffers without an index.
- Double pointers let a function **allocate** memory for the caller or return an array of strings (`char **argv`).
- Structs are how the Windows API passes complex data: `STARTUPINFO`, `PROCESS_INFORMATION`, `FILETIME`.
- Function pointers enable callbacks (`CreateThread`, `qsort`), plugin tables, and C++ virtual functions.
:::

:::advanced
For malware analysis, function pointers matter extra: resolving APIs at runtime and calling them through a table of pointers hides the API names from a static import list. In a disassembly this shows up as calls like `call dword ptr [esi+1Ch]` where `ESI` points at a table the malware filled itself.
:::

## How it works: pointer arithmetic

:::beginner
When you add to a pointer, C multiplies by the size of the type it points to.

| Pointer type | Size of one element | `p + 1` moves |
|---|---|---|
| `char *` | 1 | 1 byte |
| `short *` | 2 | 2 bytes |
| `int *` | 4 | 4 bytes |
| `double *` | 8 | 8 bytes |
:::

```c-run
#include <stdio.h>

int main(void) {
    int nums[3] = {10, 20, 30};
    int *p = nums;
    char *c = (char *)nums;

    printf("p + 1 moves %d bytes\n", (int)((char *)(p + 1) - (char *)p));
    printf("c + 1 moves %d byte\n", (int)((c + 1) - c));
    printf("*(p + 2) = %d\n", *(p + 2));
    printf("&nums[2] - &nums[0] = %d elements\n", (int)(&nums[2] - &nums[0]));

    p++;
    printf("after p++, *p = %d\n", *p);
    return 0;
}
```

:::intermediate
Output:

```text
p + 1 moves 4 bytes
c + 1 moves 1 byte
*(p + 2) = 30
&nums[2] - &nums[0] = 2 elements
after p++, *p = 20
```

Subtracting two pointers into the same array gives the number of **elements** between them, not bytes.
:::

:::advanced
In assembly there is no scaling magic. The compiler does the multiply:

- `p++` on an `int *` becomes `add eax, 4`.
- `p += i` becomes `lea eax, [eax+ecx*4]`.
- On a struct pointer of size 16, `p++` becomes `add eax, 10h`.

So the step size in a loop reveals the element size. A loop doing `add esi, 0Ch` is walking an array of 12-byte structs. Pointer arithmetic is only defined inside one array (and one past its end). Going further is undefined behaviour, even without a dereference.
:::

::diagram[array-memory]

## How it works: double pointers

:::beginner
A double pointer holds the address of a pointer. Two stars: `**`.

- `pp` is the address of the paper.
- `*pp` is the paper (an address).
- `**pp` is the thing in the house.
:::

```c-run
#include <stdio.h>

const char *labels[3] = {"low", "medium", "high"};

void pick_label(int level, const char **out) {
    *out = labels[level];   /* write an address into the caller's pointer */
}

int main(void) {
    const char *chosen = NULL;
    const char **pp = &chosen;

    pick_label(2, pp);
    printf("chosen = %s\n", chosen);
    printf("first letter via **pp = %c\n", **pp);
    return 0;
}
```

:::intermediate
It prints `chosen = high` and `first letter via **pp = h`.

`pick_label` cannot change `chosen` if it only gets a copy of it. It needs the **address** of `chosen`, which is a `const char **`. This is the C way to return a second result.

`main` itself can receive `char **argv`: a pointer to an array of string pointers, one per command-line argument.
:::

:::advanced
Windows APIs use double pointers for "out" objects. For example COM functions take `void **ppv` and write an interface pointer into it, and many functions take a `LPWSTR *` to hand back a string they allocated, which you later free. In assembly, look for `lea eax, [ebp-8]` (address of a pointer variable) pushed as an argument, and later `mov ecx, [ebp-8]` used as a base address. The function filled that pointer.
:::

## How it works: structs and offsets

:::beginner
A struct is a group of fields stored together, one after another.

```c
struct record {
    char  tag;
    int   id;
    short port;
    int   flags;
};
```

Every field is always at the same distance (its **offset**) from the start of the struct.
:::

:::intermediate
The compiler adds **padding** so each field starts at an address that suits its size (4-byte `int` at a multiple of 4, 2-byte `short` at a multiple of 2):

| Field | Size | Offset | Note |
|---|---|---|---|
| `tag` | 1 | 0 | |
| (padding) | 3 | 1 | so `id` starts at 4 |
| `id` | 4 | 4 | |
| `port` | 2 | 8 | |
| (padding) | 2 | 10 | so `flags` starts at 12 |
| `flags` | 4 | 12 | |
| total | 16 | | |

Reordering fields largest first (`int, int, short, char`) shrinks it to 12 bytes.
:::

```c-run
#include <stdio.h>

struct record {
    char  tag;
    int   id;
    short port;
    int   flags;
};

void show(struct record *r) {
    printf("id=%d port=%d flags=0x%X\n", r->id, r->port, r->flags);
}

int main(void) {
    struct record rec;
    char *base = (char *)&rec;

    rec.tag = 'M';
    rec.id = 7;
    rec.port = 443;
    rec.flags = 0x21;

    printf("sizeof = %d\n", (int)sizeof(rec));
    printf("offset of id    = %d\n", (int)((char *)&rec.id - base));
    printf("offset of port  = %d\n", (int)((char *)&rec.port - base));
    printf("offset of flags = %d\n", (int)((char *)&rec.flags - base));
    show(&rec);
    return 0;
}
```

:::advanced
`r->id` is shorthand for `(*r).id`. In assembly, with `ECX = r`:

```asm
mov     eax, [ecx+4]          ; r->id
movsx   edx, word ptr [ecx+8] ; r->port (signed short)
mov     esi, [ecx+0Ch]        ; r->flags
```

The base register is the struct pointer. The **displacement** is the field offset. When you see the same register used with several small offsets, you are looking at a struct. Write down the offsets and sizes, then create the struct in Ghidra (Data Type Manager) or IDA (Local Types), and apply it to the pointer. Windows structs are documented, so known ones (like `PROCESS_INFORMATION`, 16 bytes on 32-bit: `hProcess` at 0, `hThread` at 4, `dwProcessId` at 8, `dwThreadId` at 12) can be applied directly.
:::

::widget[memory-viz]

## How it works: function pointers

:::beginner
Code lives in memory too, so code has addresses. A **function pointer** holds the address of a function. You can store it, pass it around, and call it later.
:::

```c-run
#include <stdio.h>

int add(int a, int b) { return a + b; }
int mul(int a, int b) { return a * b; }

int main(void) {
    int (*op)(int, int);
    int (*table[2])(int, int) = {add, mul};
    int i;

    op = add;
    printf("op(3, 4) = %d\n", op(3, 4));

    for (i = 0; i < 2; i++) {
        printf("table[%d](6, 7) = %d\n", i, table[i](6, 7));
    }
    return 0;
}
```

:::intermediate
Output:

```text
op(3, 4) = 7
table[0](6, 7) = 13
table[1](6, 7) = 42
```

Reading the declaration `int (*op)(int, int)`: `op` is a pointer to a function that takes two `int` and returns an `int`. The brackets around `*op` matter. Without them, `int *op(int, int)` declares a function returning `int *`.
:::

:::advanced
In assembly, a direct call has the target in the instruction:

```asm
call    _add                    ; E8 rel32, target known statically
```

An **indirect call** gets the target from a register or memory at runtime:

```asm
call    eax                     ; FF D0
call    dword ptr [ebp-8]       ; target stored in a local
call    dword ptr [table+ecx*4] ; target from a table
call    dword ptr [ecx+8]       ; target from an object: often a C++ virtual call
```

Disassemblers cannot always know where an indirect call goes. Ghidra shows it as `(*pcVar1)(...)` or `(**(code **)(*param_1 + 8))(...)`. A debugger answers the question instantly: break on the call and read the register or memory.

In C++, an object with virtual functions starts with a pointer to a **vtable**, a table of function pointers. `call dword ptr [eax+8]` after `mov eax, [ecx]` is "call the third virtual function" (offset 8 divided by 4 bytes per pointer, counting from 0).
:::

## How it works: casting

:::beginner
A cast says "treat these bytes as this other type". It does not change the bytes in memory. It changes how they are **read**.
:::

:::intermediate
Common casts and what happens:

| Cast | Effect |
|---|---|
| `(unsigned char *)&x` | read `x` one byte at a time |
| `(char)300` | keeps the low byte: 300 is `0x12C`, so the result is `0x2C` (44) |
| `(int)(unsigned char)0xF6` | 246, zero-extended |
| `(int)(signed char)0xF6` | -10, sign-extended |
| `(int *)malloc(...)` | gives the `void *` a type |
:::

```c-run
#include <stdio.h>

int main(void) {
    unsigned int value = 0x44434241;
    unsigned char *bytes = (unsigned char *)&value;
    char *text = (char *)&value;
    int big = 300;

    printf("bytes: %02X %02X %02X %02X\n", bytes[0], bytes[1], bytes[2], bytes[3]);
    printf("as chars: %c%c%c%c\n", text[0], text[1], text[2], text[3]);
    printf("(char)300 = %d\n", (char)big);
    return 0;
}
```

:::advanced
On x86 it prints `41 42 43 44`, then `ABCD`, then `44`. The DWORD `0x44434241` is stored little-endian, so read as characters it spells `ABCD`. That is exactly the effect you see when a compiler writes a short string with one `mov dword ptr` and the disassembler shows a number.

Casts between unrelated pointer types (for example reading a `float` through an `int *`) technically break C's aliasing rules. Malware and low-level code do it anyway, and decompilers show it as `*(int *)&local_c`. Read it as "reinterpret these bytes".
:::

## In memory and in the CPU

:::beginner
Every one of these tricks is just numbers and addition in the CPU. A struct field is "start plus a small number". An array element is "start plus index times size". A function pointer is an address the CPU jumps to.
:::

:::intermediate
A struct on the stack at `0x0019FF10`, after the program above set its fields:

```hex
0019FF10  4D ?? ?? ?? 07 00 00 00 BB 01 ?? ?? 21 00 00 00
```

- offset 0: `4D` = `M` (tag), then 3 padding bytes with leftover data (`??`)
- offset 4: `07 00 00 00` = 7 (id)
- offset 8: `BB 01` = `0x01BB` = 443 (port), then 2 padding bytes
- offset 12: `21 00 00 00` = `0x21` (flags)

Padding bytes are not set by the program and hold whatever was there before.
:::

:::advanced
Step through a struct read in the simulator. `ESI` is the struct pointer:

```asm-run
; rec at label rec: tag, pad, id, port, pad, flags
lea esi, [rec]
mov eax, [esi+4]           ; id
movsx ebx, word ptr [esi+8] ; port
mov ecx, [esi+12]          ; flags
hlt
section .data
rec db 0x4D, 0, 0, 0
recid dd 7
recport dw 443
recpad dw 0
recflags dd 0x21
```

At the end `EAX` = 7, `EBX` = 443 (`0x1BB`), `ECX` = `0x21`.
:::

## In code and in assembly

:::intermediate
Patterns to recognise:

| You see | Think |
|---|---|
| one register as a base with offsets `+4`, `+8`, `+0Ch` | a struct pointer |
| `add reg, N` in a loop with `[reg]` reads | walking an array of N-byte items |
| `mov eax, [ebp-8]` then `mov ecx, [eax]` | double dereference: `**pp` |
| `call eax`, `call dword ptr [...]` | function pointer, callback or resolved API |
| `mov eax, [ecx]` then `call dword ptr [eax+N]` | C++ virtual call |
:::

:::advanced
A resolved API table in malware often looks like this:

```asm
mov     esi, offset api_table   ; filled at runtime
push    0
push    offset aExample         ; "update.example"
call    dword ptr [esi+8]       ; which API? unknown statically
```

Two ways to resolve it: in a debugger, read `[esi+8]` when the call executes and look the address up in the memory map or symbol list. Statically, find the code that **writes** to `api_table+8` (usually right after a `GetProcAddress` call) and see which name string was passed.
:::

## How to observe it

:::beginner
- In Ghidra, right-click a parameter and choose **Retype Variable**. Pick a pointer to a struct you made. Field names appear in the decompiler.
- In x32dbg, follow a struct pointer in the dump and read fields by offset.
:::

:::intermediate
Struct recovery workflow:

1. Find all uses of one base register or parameter with offsets.
2. Note each offset and the access size (`byte`, `word`, `dword`).
3. Guess types from use: passed to `strlen` is a `char *`, compared with small numbers is a flag or count.
4. Create the struct with those offsets. Leave unknown gaps as byte arrays.
5. Apply it and re-read the decompiled code.
:::

:::advanced
For indirect calls in x32dbg:

- Break on the call. The target is in the register or memory slot. x32dbg usually shows the resolved name in the comment column, for example `kernel32.CreateFileW`.
- In Ghidra, after you learn the target, you can override the call destination or set the function pointer's type so the decompiler shows real arguments.
:::

## Interpreting what you see

:::beginner
- Several small offsets from one register: a struct.
- `call eax`: the program decides at runtime what to call. Find out what `EAX` holds.
:::

:::intermediate
Case. A function in `mih-sample-07.dll`:

```c
void FUN_10001200(int param_1)
{
  if (*(int *)(param_1 + 0xc) != 0) {
    (**(code **)(param_1 + 4))(*(undefined4 *)(param_1 + 8));
  }
}
```

Reading: `param_1` is a struct pointer. At `+0xC` there is a flag or count. At `+4` there is a **function pointer**. At `+8` is the argument it is called with. This is a callback struct: "if enabled, call handler(context)". Define `struct cb { int unknown0; void (*handler)(void *); void *context; int enabled; }` and the function reads cleanly.
:::

:::advanced
Check alignment and size clues: field offsets that are not multiples of 4 for 4-byte values suggest a packed struct (`#pragma pack(1)`), common in file formats and network messages. Structures read straight from a file, such as the PE headers, are defined packed, so offsets match the file exactly.
:::

## Common mistakes

:::mistake p + 1 adds one byte
It adds one element: 4 bytes for `int *`, 16 for a pointer to a 16-byte struct.
:::

:::mistake sizeof a struct is the sum of its fields
Padding often makes it bigger.
:::

:::mistake A cast converts the data
A pointer cast only changes how bytes are read. A value cast (like `(char)300`) can truncate.
:::

- Confusing `int *f(int)` (function returning a pointer) with `int (*f)(int)` (pointer to a function).
- Forgetting that padding bytes hold leftover data.
- Treating every indirect call as suspicious. C++ programs are full of them.

## How it connects

- **Stack and heap**: structs and arrays live in both, and pointers connect them.
- **Memory bugs**: wrong pointer arithmetic and stale function pointers become serious bugs.
- **Bitwise operations**: struct fields are often flag sets tested with masks.
- **Operands and addressing** and **C to assembly patterns** in the assembly track.
- **Data-flow reasoning** in advanced static helps track where a pointer comes from.

## You should now be able to

- Predict how far `p + n` moves for any pointer type.
- Explain what a double pointer is and why functions use one to return an address.
- Work out struct field offsets with padding and recognise `[reg+offset]` field access.
- Rebuild a struct from offsets seen in assembly or decompiled code.
- Declare, read and trace a function pointer and a table of them.
- Recognise indirect calls and find their target with a debugger.
- Explain what a cast does to the bytes and to their meaning.
