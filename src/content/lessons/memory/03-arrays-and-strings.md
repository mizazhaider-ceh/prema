---
id: arrays-and-strings
title: Arrays and strings in memory
track: memory
order: 3
minutes: 40
summary: Explain how C arrays and strings sit in memory, compute the address of any element, and spot the string functions that can overflow a buffer.
prereqs: pointers, text-encodings
concepts: array, string, null-terminator, pointer, buffer-overflow, strings
tools: x32dbg, ghidra, ida-free
labs: lab-arrays, lab-strings
---

## In short

- A C array is one **contiguous** block of memory holding elements of **one type**. Its size is **fixed**.
- The array name works like a pointer to the first element. `arr[i]` is exactly `*(arr + i)`.
- The address of element `i` is `start + i x size_of_element`.
- C does **no bounds checking**. Writing past the end silently overwrites other memory.
- A C string is a `char` array that ends with a `00` byte. Functions like `strcpy` copy until that byte, whatever the size of the destination.

## What it is

:::beginner
An array is a row of lockers, all the same size, side by side, numbered from 0.

- Locker 0 is the first one.
- To find locker 3, start at locker 0 and walk 3 lockers along.
- There are only as many lockers as were built. Nothing stops you walking past the last one, but you are then opening someone else's locker.

In Python or JavaScript a list can grow and can hold mixed types. A C array cannot. One type, fixed size.
:::

:::intermediate
```c
int scores[5] = {23, 38, 56, 69, 75};
```

- This reserves `5 x sizeof(int)` = 20 bytes in one block.
- `scores[0]` is 23, `scores[4]` is 75.
- `scores` itself means "the address of `scores[0]`".
- There is no `scores[5]`. Valid indexes are 0 to 4.
:::

:::advanced
Strictly, an array is not a pointer. `sizeof(scores)` is 20, the whole array, while `sizeof` of a pointer is 4. But in most expressions an array **decays** to a pointer to its first element. When you pass an array to a function, the function receives only that pointer. It has no idea how long the array was. That is why C functions take a separate length argument, and why forgetting it causes overflows.
:::

::diagram[array-memory]

## Why it exists

:::beginner
Putting items side by side makes them fast to find. You do not need a list of where each one is. You just do one small sum.
:::

:::intermediate
Fixed size is the price of that speed. The compiler must know the size to reserve the block, for example on the stack. If you need more room later, you must reserve a new, bigger block and copy. In C you do that yourself with `malloc` or `realloc`. Python and JavaScript do it for you behind the scenes.
:::

:::advanced
Contiguous layout is also what CPUs like best. Neighbouring elements share cache lines, so walking an array in order is very fast. It is the same reason disassembly is full of `[base+index*4]` operands: x86 has an addressing mode built exactly for arrays of 1, 2, 4 or 8 byte elements.
:::

## How it works: indexing

:::beginner
Each `int` is 4 bytes. If `scores` starts at address 1000:

| Element | Address | Value |
|---|---|---|
| `scores[0]` | 1000 | 23 |
| `scores[1]` | 1004 | 38 |
| `scores[2]` | 1008 | 56 |
| `scores[3]` | 1012 | 69 |
| `scores[4]` | 1016 | 75 |

Address of element `i` = start + i x 4.
:::

:::intermediate
Array notation is a short way of writing pointer arithmetic:

```c
scores[2]       /* the value at index 2           */
*(scores + 2)   /* start, move 2 elements, read   */
```

Both give 56. The compiler multiplies by the element size for you: `scores + 2` moves 2 **elements**, which is 8 bytes for `int`.

Run it:
:::

```c-run
#include <stdio.h>

int main(void) {
    int scores[5] = {23, 38, 56, 69, 75};
    int count = (int)(sizeof(scores) / sizeof(scores[0]));
    int i;

    printf("sizeof(scores) = %d bytes\n", (int)sizeof(scores));
    printf("count          = %d\n", count);

    for (i = 0; i < count; i++) {
        printf("scores[%d] = %d   *(scores + %d) = %d\n",
               i, scores[i], i, *(scores + i));
    }
    return 0;
}
```

:::advanced
Because `a[i]` is defined as `*(a + i)`, and addition can be swapped, `i[a]` is also legal C and means the same element. Nobody should write that, but it proves the point: indexing **is** pointer arithmetic.

Two-dimensional arrays are stored **row by row** (row-major). For `int grid[3][4]`, the element `grid[r][c]` is at `start + (r x 4 + c) x 4`. So `grid[1][2]` is at byte offset `(1 x 4 + 2) x 4 = 24`.
:::

## How it works: no bounds checking

:::beginner
C trusts you. If you ask for locker 20 in a row of 10, C will happily walk to where locker 20 would be and open it. It does not warn you. Whatever was there is now changed.
:::

:::intermediate
This compiles and may even seem to work. It is shown only, not run, because the result is undefined:

```c
int arr[10];
arr[20] = 67;    /* writes 40 bytes past the end of arr */
```

`arr[20]` is at `start + 80`. The array is only 40 bytes long. The write lands on whatever lives there: another variable, a saved register, or a return address. This is the root of the **buffer overflow**.
:::

:::advanced
What gets hit depends on the memory layout:

- For a **stack** array, memory after the array (higher addresses) holds other locals, the saved `EBP` and the **return address**. Overwriting the return address makes the function "return" to a wrong address and crash.
- For a **heap** array, memory after it holds the next heap block and its metadata. The heap manager may detect the damage later and stop the process.
- For a **global** array, the neighbours are other globals in `.data` or `.bss`.

Modern compilers add **stack cookies** (`/GS` in MSVC): a random value placed between the locals and the return address and checked before `ret`. A smashed cookie ends the process with `0xC0000409` (stack buffer overrun) instead of letting it jump anywhere.
:::

::diagram[overflow-frame]

## How it works: strings

:::beginner
A string in C is just a `char` array with a zero byte at the end.

```c
char name[8] = "MIH";
```

| Index | 0 | 1 | 2 | 3 | 4 | 5 | 6 | 7 |
|---|---|---|---|---|---|---|---|---|
| Char | `M` | `I` | `H` | `\0` | `\0` | `\0` | `\0` | `\0` |
| Hex | `4D` | `49` | `48` | `00` | `00` | `00` | `00` | `00` |

The string is 3 characters long, but uses 4 bytes (the terminator) in an 8-byte array.

Python and JavaScript strings work in a similar way inside: `"Hello"[0]` is `H` because a string is a sequence of characters.
:::

```c-run
#include <stdio.h>
#include <string.h>

int main(void) {
    char name[8] = "MIH";
    char copy[16];

    printf("name = %s\n", name);
    printf("strlen(name) = %d\n", (int)strlen(name));
    printf("sizeof(name) = %d\n", (int)sizeof(name));
    printf("name[3] = %d (the terminator)\n", name[3]);

    strcpy(copy, name);        /* safe here: 4 bytes into 16 */
    strcat(copy, "{arr}");     /* 4 + 5 = 9 bytes, still fits */
    printf("copy = %s, length %d\n", copy, (int)strlen(copy));

    if (strcmp(copy, "MIH{arr}") == 0) {
        puts("strcmp returned 0: the strings match");
    }
    return 0;
}
```

:::intermediate
Output:

```text
name = MIH
strlen(name) = 3
sizeof(name) = 8
name[3] = 0 (the terminator)
copy = MIH{arr}, length 8
strcmp returned 0: the strings match
```

`strlen` counts characters before the `00`. `sizeof` is the size of the array. They are different questions.
:::

:::advanced
String literals and arrays are stored differently:

```c
char  buf[] = "notes";   /* a 6-byte array on the stack, a copy */
char *lit   = "notes";   /* a pointer to read-only bytes in .rdata */
```

Writing `buf[0] = 'N'` is fine. Writing `lit[0] = 'N'` is undefined: on Windows the literal lives in a read-only section, so it raises an access violation. In a disassembly, the first form often shows up as `mov` instructions copying the bytes onto the stack. The second is a `push offset` of an address in `.rdata`.
:::

::widget[memory-viz]

### String functions and their risks

:::intermediate
| Function | What it does | Risk |
|---|---|---|
| `strlen(s)` | counts bytes up to `00` | reads past the end if `00` is missing |
| `strcpy(d, s)` | copies `s` into `d`, including `00` | no size limit: overflows a small `d` |
| `strcat(d, s)` | appends `s` to `d` | no size limit |
| `strcmp(a, b)` | compares, returns 0 when equal | reads past the end if `00` is missing |
| `strncpy(d, s, n)` | copies at most `n` bytes | does **not** add `00` if `s` is `n` or longer |
| `memcpy(d, s, n)` | copies exactly `n` bytes | overflows if `n` is bigger than `d` |
| `sprintf(d, fmt, ...)` | formats into `d` | no size limit |
| `snprintf(d, n, fmt, ...)` | formats at most `n - 1` chars plus `00` | safe when `n` is the real size |
| `gets(s)` | reads a line | no limit at all, removed from the C standard |
:::

:::advanced
A bounded copy that always terminates:

```c-run
#include <stdio.h>
#include <string.h>

int main(void) {
    char small[4];
    const char *input = "ABCDEFG";

    strncpy(small, input, sizeof(small) - 1);   /* copy at most 3 */
    small[sizeof(small) - 1] = '\0';            /* always terminate */
    printf("strncpy result: %s\n", small);

    snprintf(small, sizeof(small), "%s", input); /* simpler and safe */
    printf("snprintf result: %s\n", small);
    return 0;
}
```

Both lines print `ABC`. MSVC also offers `strcpy_s` and friends, which take the destination size and fail safely. When you see `strcpy`, `strcat`, `sprintf` or `gets` with input from outside (a file, the network, the command line), that is a place to look for an overflow.
:::

## In memory and in the CPU

:::beginner
In a hex dump, an array of `int` looks like groups of 4 bytes. A string looks like readable text followed by `00`.
:::

:::intermediate
`scores` in a dump (little-endian DWORDs):

```hex
0019FF18  17 00 00 00 26 00 00 00 38 00 00 00 45 00 00 00
0019FF28  4B 00 00 00
```

`0x17` = 23, `0x26` = 38, `0x38` = 56, `0x45` = 69, `0x4B` = 75. Each element is 4 bytes after the previous one.
:::

:::advanced
The x86 scaled-index addressing mode computes `base + index x scale + displacement` in one operand, with scale 1, 2, 4 or 8:

```asm-run
; sum the 5 scores with an index register
xor eax, eax            ; total = 0
xor ecx, ecx            ; i = 0
next:
add eax, [nums+ecx*4]   ; total += nums[i]
inc ecx
cmp ecx, 5
jl next
hlt
section .data
nums dd 23, 38, 56, 69, 75
```

At the end `EAX` = 261 (`0x105`). The `*4` in the operand is `sizeof(int)`. A `*2` would suggest an array of `short` or wide characters, `*1` an array of bytes, `*8` an array of 8-byte items.
:::

## In code and in assembly

:::intermediate
A loop over an array in a disassembly:

```asm
    xor     esi, esi                  ; i = 0
loop_top:
    mov     eax, [ebp+esi*4-18h]      ; scores[i], array starts at ebp-18h
    push    eax
    ...
    inc     esi
    cmp     esi, 5
    jl      short loop_top
```

`[ebp+esi*4-18h]` means: the array starts at `ebp-18h` and the element size is 4. Five elements of 4 bytes is 20 (`0x14`) bytes, which fits in the frame from `ebp-18h` to `ebp-4`.
:::

:::advanced
Compilers inline small string functions. `strlen` often becomes a loop over bytes or a fast word-at-a-time routine, and `strcpy` of a known literal becomes a row of `mov dword ptr` stores. Ghidra and IDA's signature matching usually recognise the library versions, so look for names like `_strlen` and `_memcpy`. If you see a byte loop that stops at `00`, think "string function", even without a name.
:::

## How to observe it

:::beginner
- In Ghidra or IDA, double-click a string in the strings list to jump to where it is stored. Then use cross-references to see the code that uses it.
- In x32dbg, follow an array's start address in the dump to see all elements.
:::

:::intermediate
Debugger workflow for a string compare:

1. Find the call to `strcmp`, `lstrcmpA` or `memcmp` in the disassembly.
2. Set a breakpoint on it.
3. When it stops, the two arguments are on the stack. Follow each one in the dump.
4. One is usually your input. The other is what the program expected.

This is the fastest way to find a hardcoded secret that is checked at runtime.
:::

:::advanced
Use the hardware view of an overflow: put a **hardware write breakpoint** on the 4 bytes just after a buffer. When something writes past the end, the debugger stops on the exact instruction. This catches the bug where it happens, not later when the program crashes.
:::

## Interpreting what you see

:::beginner
- `[reg+reg*4]`: an array of 4-byte items.
- A local buffer passed to `strcpy`: check how big it is and where the source comes from.
:::

:::intermediate
Case. In `notes_sync.exe`:

```asm
lea     eax, [ebp-20h]    ; local buffer
push    dword ptr [ebp+8] ; source: first argument
push    eax
call    _strcpy
```

The buffer at `ebp-20h` is at most 32 bytes (it ends before `ebp`). The source is an argument with no length check. If that argument comes from user input or a file, a long input will run past the buffer into the saved `EBP` and return address. You record it as a possible overflow and check whether a stack cookie protects the function.
:::

:::advanced
Ask three questions about any copy:

1. What is the real size of the destination?
2. Where does the source come from, and who controls its length?
3. What sits right after the destination in memory?

If the answers are "small", "outside input" and "the return address", it is a real risk. If there is a cookie check before `ret` (a call to `__security_check_cookie`), the overflow will be caught and the process stopped.
:::

## Common mistakes

:::mistake strlen and sizeof are the same
`strlen` counts characters before `00`. `sizeof` gives the full array size in bytes.
:::

:::mistake strncpy always terminates
It does not when the source is as long as or longer than `n`.
:::

- Counting from 1. The first element is index 0, the last is `count - 1`.
- Forgetting room for the terminator: a 5-letter word needs 6 bytes.
- Thinking a function that receives an array knows its length.
- Trying to change a string literal through a `char *`.

## How it connects

- **Pointers in depth** explains why `+ 1` on an `int *` moves 4 bytes.
- **Stack and heap** shows where local arrays and `malloc` arrays live.
- **Memory bugs** covers buffer overflows and how they are prevented.
- **Strings analysis** in the static track finds strings in files.
- **Memory corruption** in the malware track explains how analysts recognise overflow attempts.

## You should now be able to

- Explain why a C array is fixed size and contiguous.
- Compute the address of `arr[i]` and of `grid[r][c]` from the start address.
- Show that `arr[i]` and `*(arr + i)` are the same.
- Explain what happens when code writes past the end of an array.
- Explain how a C string is stored and why the terminator matters.
- Name the risky string functions and the safer choices.
- Recognise array access with `[base+index*scale]` in assembly.
