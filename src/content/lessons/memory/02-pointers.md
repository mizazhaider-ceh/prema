---
id: pointers
title: Pointers, addresses and dereferencing
track: memory
order: 2
minutes: 40
summary: Read and trace C code that takes addresses, stores them in pointers and dereferences them, and recognise the same steps as lea and memory operands in assembly.
prereqs: c-for-analysts, endianness
concepts: pointer, address-of, dereference, void-pointer, cast, lea, null-terminator
tools: x32dbg, ghidra
labs: lab-pointers
---

## In short

- Every byte in memory has an **address**. A **pointer** is a variable that holds an address.
- `&x` gives the address of `x`. `*p` gives the value at the address in `p` (this is **dereferencing**).
- Passing a pointer to a function lets the function change the caller's variable (**pass by reference**).
- `NULL` is a pointer to nothing. Using it crashes the program.
- A `void *` is a pointer with no type. It must be cast before you can use the data.

## What it is

:::beginner
Picture a street of houses. Each house has a number. A house holds something (a value). A **pointer** is a piece of paper with a house number written on it.

- The paper does not hold the thing. It tells you **where** to find it.
- If you go to that house and look inside, you get the value. That is **dereferencing**.
- Many papers can hold the same house number. They all lead to the same thing.
:::

:::intermediate
In C:

```c
int target = 42;
int *pointer_to_target = &target;
```

- `int *` declares a pointer to an `int`.
- `&target` means "the address of `target`".
- `pointer_to_target` now holds something like `0x0019FF2C`.
- `*pointer_to_target` reads the `int` at that address: 42.

On 32-bit Windows every pointer is 4 bytes, whatever it points to. A `char *` and an `int *` are the same size. Only the **type** of the data they point to differs.
:::

:::advanced
The type of a pointer tells the compiler two things:

- **how many bytes** to read when you dereference (`char *` reads 1, `int *` reads 4)
- **how far** to move when you add to the pointer (covered in pointers in depth)

In assembly there are no pointer types. There is only a register or memory slot holding a number, used as an address in brackets: `mov eax, [ecx]`. The size comes from the instruction (`byte ptr`, `dword ptr`) or the register (`AL` versus `EAX`).
:::

::diagram[pointer]

## Why it exists

:::beginner
Why not just copy values everywhere? Because copying big things is slow and uses memory. It is easier to give someone the address of a big box than to make a copy of the box.
:::

:::intermediate
Pointers make three things possible:

- **Speed**: pass the address of a large struct (4 bytes) instead of copying the whole struct.
- **Changing the caller's data**: a function can write through a pointer to update the original.
- **Dynamic memory**: `malloc` returns an address. Without pointers you could not use memory reserved at runtime.
:::

:::advanced
The Windows API is built on pointers. Almost every function takes pointers to buffers, structs or strings, and many "return" extra results by writing through a pointer argument:

```c
BOOL ReadFile(HANDLE hFile, LPVOID lpBuffer, DWORD nNumberOfBytesToRead,
              LPDWORD lpNumberOfBytesRead, LPOVERLAPPED lpOverlapped);
```

`lpBuffer` is where the data goes. `lpNumberOfBytesRead` is where the function writes how many bytes it read. When you see these in a debugger, follow the pointer in the dump pane to see the data.
:::

## How it works

### Taking an address and dereferencing

:::beginner
Two symbols to learn:

| Symbol | Read it as | Example |
|---|---|---|
| `&` | "address of" | `&score` |
| `*` (in an expression) | "value at" | `*ptr` |
| `*` (in a declaration) | "is a pointer" | `int *ptr;` |

The star has two jobs. In a declaration it makes a pointer. In an expression it follows a pointer.
:::

:::intermediate
Run this and read each line of output:
:::

```c-run
#include <stdio.h>

int main(void) {
    int score = 5;
    int *ptr = &score;

    printf("score            = %d\n", score);
    printf("address of score = %p\n", (void *)&score);
    printf("ptr holds        = %p\n", (void *)ptr);
    printf("*ptr             = %d\n", *ptr);

    *ptr = 7;   /* write through the pointer */
    printf("score is now     = %d\n", score);
    return 0;
}
```

:::intermediate
What it shows:

- The address printed with `%p` is the same on the second and third line. `ptr` holds the address of `score`.
- `*ptr` reads 5.
- `*ptr = 7` writes 7 into `score`. There is only one box. The pointer just leads to it.

The exact address differs on each run and each machine. That is normal.
:::

:::advanced
`%p` prints a pointer in a platform-defined format, usually hex. The C standard expects a `void *` argument, which is why the code casts with `(void *)`. On Windows, addresses of locals change between runs because of **ASLR** (address space layout randomisation) for the stack, and image addresses change if the image is relocatable. Never hard-code an address you saw in one debugger session into notes as if it were fixed. Record it relative to a base instead.
:::

### Pass by value and pass by reference

:::beginner
When you give a value to a function, C gives the function a **copy**. Changing the copy does not change the original. This is **pass by value**.

When you give the function an **address**, the function can go to that address and change the original. This is called **pass by reference**. (C does it by passing a pointer.)
:::

```c-run
#include <stdio.h>

void add_ten_copy(int n) {
    n = n + 10;          /* changes only the copy */
}

void add_ten_ref(int *p) {
    *p = *p + 10;        /* changes the original */
}

int main(void) {
    int coins = 5;

    add_ten_copy(coins);
    printf("after add_ten_copy: %d\n", coins);

    add_ten_ref(&coins);
    printf("after add_ten_ref:  %d\n", coins);
    return 0;
}
```

:::intermediate
Output:

```text
after add_ten_copy: 5
after add_ten_ref:  15
```

Why pass by reference?

- **Fast and fixed size**: a pointer is always 4 bytes on 32-bit, even for a 1 KB struct.
- **Shared changes**: if two functions both hold a pointer to the same value, a change by one is seen by the other.

That second point is also a risk. Any function holding the pointer can change the data.
:::

:::advanced
A classic example is a swap function:

```c-run
#include <stdio.h>

void swap(int *a, int *b) {
    int tmp = *a;
    *a = *b;
    *b = tmp;
}

int main(void) {
    int left = 3, right = 9;
    swap(&left, &right);
    printf("left = %d, right = %d\n", left, right);
    return 0;
}
```

It prints `left = 9, right = 3`. Without pointers, `swap` could not reach the caller's variables. Use the memory visualiser to watch `a` and `b` in the `swap` frame point back into `main`'s frame.
:::

::widget[memory-viz]

### The NULL pointer

:::beginner
Sometimes a pointer should point at nothing yet. C uses the special value `NULL` for that. It is like a blank piece of paper: no house number.

Always check a pointer before using it:

```c
if (ptr != NULL) {
    *ptr = 1;
}
```
:::

:::intermediate
- `NULL` is the address 0.
- Functions return `NULL` to say "failed": `malloc` when out of memory, `fopen` when the file cannot be opened, `GetProcAddress` when the function is not found.
- Setting a pointer to `NULL` after you are done with it is a clean, safe habit. It prevents accidental reuse.
:::

:::advanced
Dereferencing `NULL` on Windows raises an **access violation** (exception code `0xC0000005`). Windows never maps the lowest 64 KB of a process's address space (`0x00000000` to `0x0000FFFF`), so any read or write there faults. In x32dbg you will see a message like "access violation reading 0x00000000" or a small address like `0x00000008`. A small address means code read a **field** of a struct through a NULL pointer: NULL plus the field offset.
:::

### The void pointer and casts

:::beginner
A `void *` is a pointer that says "here is an address, but I will not tell you what is there". You cannot read through it until you say what type the data is. Saying the type is called a **cast**.
:::

:::intermediate
`malloc` returns a `void *`, because it only reserves bytes. It does not know what you will store. So you cast:

```c
int *numbers = (int *)malloc(4 * sizeof(int));
```

In C the cast from `void *` is optional (it converts automatically). In C++ it is required. Decompilers often show many casts, because they do not know the real types.
:::

:::advanced
A generic function can take a `void *` and decide the type itself:

```c-run
#include <stdio.h>

void show(void *data, int kind) {
    if (kind == 1) {
        printf("int:  %d\n", *(int *)data);
    } else {
        printf("char: %c\n", *(char *)data);
    }
}

int main(void) {
    int n = 1234;
    char c = 'M';
    show(&n, 1);
    show(&c, 2);
    return 0;
}
```

`*(int *)data` means: treat the address as pointing to an `int`, then read it. This pattern is everywhere in callbacks such as thread start functions: `CreateThread` passes one `LPVOID` argument to the new thread, and the thread casts it back to the real struct.
:::

## In memory and in the CPU

:::beginner
In memory, a pointer is just 4 bytes holding a number. That number is an address. The CPU does not know it is a pointer. It only uses it as one when an instruction says so.
:::

:::intermediate
Example layout on the stack (addresses made up for clarity):

| Address | Bytes | Meaning |
|---|---|---|
| `0x0019FF2C` | `05 00 00 00` | `score` = 5 |
| `0x0019FF28` | `2C FF 19 00` | `ptr` = `0x0019FF2C` |

The pointer's bytes are little-endian. Read `2C FF 19 00` backwards to get `0x0019FF2C`, which is the address of `score`.
:::

:::advanced
Two instructions do the pointer work:

- `lea` (load effective address) computes an address **without** reading memory. `lea eax, [ebp-4]` puts the address of the local at `ebp-4` into `EAX`. This is `&x`.
- A memory operand in brackets **reads or writes** memory. `mov eax, [ecx]` loads the value at the address in `ECX`. This is `*p`.

Step through the simulator. `ESI` plays the role of `ptr`:

```asm-run
; score = 5; ptr = &score; read *ptr; then *ptr = 7
mov dword ptr [score], 5
lea esi, [score]          ; ESI = &score (an address)
mov eax, [esi]            ; EAX = *ptr = 5
mov dword ptr [esi], 7    ; *ptr = 7
mov ebx, [score]          ; EBX = score = 7
section .data
score dd 0
```

After `lea`, `ESI` holds `0x00403000`, the address of `score` in the data section.
:::

::diagram[stack-frame]

## In code and in assembly

:::intermediate
`add_ten_ref(&coins)` in typical 32-bit code:

```asm
; caller
lea     eax, [ebp-4]          ; &coins
push    eax
call    _add_ten_ref
add     esp, 4

; add_ten_ref
push    ebp
mov     ebp, esp
mov     eax, [ebp+8]          ; p (the address)
mov     ecx, [eax]            ; *p
add     ecx, 0Ah
mov     edx, [ebp+8]
mov     [edx], ecx            ; *p = *p + 10
pop     ebp
ret
```

The pattern to spot: an argument is loaded, then used **inside brackets**. That argument is a pointer.
:::

:::advanced
Ghidra's decompiler for the same function:

```c
void add_ten_ref(int *param_1)
{
  *param_1 = *param_1 + 10;
  return;
}
```

If Ghidra types the argument as `int param_1` but the code uses it in brackets, retype it as a pointer. Wrong types are the main reason decompiled code looks confusing.
:::

## How to observe it

:::beginner
In x32dbg, when a register holds an address, right-click it and choose **Follow in Dump**. The dump pane shows the bytes at that address. That is dereferencing, done by hand.
:::

:::intermediate
Workflow for an API call with pointer arguments:

1. Break on the `call`.
2. Look at the stack pane. Each argument is one DWORD.
3. For each argument that looks like an address, follow it in the dump.
4. Step over the call. Look at the dump again to see what the function wrote.

This is how you read the buffer filled by `ReadFile`, or the decrypted text a function writes to a buffer you were given.
:::

:::advanced
Telling pointers from plain numbers in a 32-bit process:

- Values like `0x0019xxxx` are often stack addresses.
- Values like `0x0040xxxx` are often inside the main image.
- Values like `0x7xxxxxxx` and above `0x70000000` are often inside system DLLs.
- Values from the heap often look like `0x00Bxxxxx` or `0x02xxxxxx` and change between runs.

x32dbg's memory map pane shows which ranges are mapped and what they belong to. If a "pointer" is not in any mapped range, it is probably just a number.
:::

## Interpreting what you see

:::beginner
- A function argument used in brackets is a pointer.
- `lea` with a stack address followed by `push` means "pass the address of a local".
:::

:::intermediate
Case: before `call ds:GetComputerNameA` you see:

```asm
lea     eax, [ebp-8]      ; &size
push    eax
lea     ecx, [ebp-118h]   ; &buffer
push    ecx
call    ds:GetComputerNameA
```

Reading: the function gets the address of a local buffer and the address of a size variable. The buffer starts at `ebp-118h` and the size variable at `ebp-8`, so the buffer can be at most `0x110` (272) bytes. After the call, the buffer holds the computer name. Collecting the computer name is common in malware that profiles a victim. You note it as a host reconnaissance behaviour.
:::

:::advanced
Crash triage with pointers:

| Fault address | Likely cause |
|---|---|
| `0x00000000` | dereference of NULL |
| `0x00000004` to `0x0000FFFF` | field access through a NULL struct pointer |
| a pointer-shaped value like `0x41414141` | a pointer was overwritten with data (for example the letters `AAAA`) |
| a freed heap address | use of a pointer after `free` |

You will meet the last two in the memory bugs lesson.
:::

## Common mistakes

:::mistake The star always means the same thing
In `int *p;` the star declares a pointer. In `*p = 3;` it dereferences.
:::

:::mistake A pointer holds the data
A pointer holds only an address. The data is somewhere else.
:::

- Using a pointer that was never set. It holds garbage and points anywhere.
- Forgetting to check for `NULL` after `malloc` or `GetProcAddress`.
- Reversing the bytes of a pointer twice in a debugger (the stack pane already shows assembled values).
- Thinking `lea` reads memory. It only computes an address.

## How it connects

- **Arrays and strings**: an array name works like a pointer to its first element.
- **Pointers in depth**: pointer arithmetic, double pointers, structs and function pointers.
- **Stack and heap**: pointers on the stack lead to data on the heap.
- **Operands and addressing** in the assembly track explains every bracket form.
- **Debugger fundamentals** uses "follow in dump" all the time.

## You should now be able to

- Explain what a pointer is and why it is always 4 bytes on 32-bit Windows.
- Use `&` and `*` correctly when reading C.
- Predict the output of code that writes through a pointer.
- Explain pass by value and pass by reference with a swap example.
- Explain what `NULL` is and recognise a NULL dereference crash.
- Explain what a `void *` is and why `malloc` results are cast.
- Recognise `&x` as `lea` and `*p` as a bracketed memory operand.
