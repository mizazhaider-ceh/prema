---
id: c-for-analysts
title: C for analysts, reading the language of native code
track: memory
order: 1
minutes: 40
summary: Read C variables, types, functions, conditions and loops, and recognise each one when it appears in a 32-bit Windows disassembly.
prereqs: bits-bytes-hex, building-software
concepts: compiler, function, loop, cdecl, eax, cmp, jcc, twos-complement, stack-frame
tools: ghidra, ida-free, x32dbg
labs: lab-flags-branches
---

## In short

- Most Windows malware and the Windows API itself are written in **C** or C++. Decompilers also show their output as C.
- You do not need to write C. You must be able to **read** it, and see it inside assembly.
- Every variable has a **type** with a fixed **size**. On 32-bit Windows: `char` 1, `short` 2, `int` 4, `long` 4, pointer 4, `long long` 8 bytes.
- A function call pushes arguments, runs the function, and gets the result back in `EAX`.
- An `if` becomes `cmp` plus a conditional jump. A loop becomes a jump that goes **backwards**.

## What it is

:::beginner
C is an old, small programming language from the early 1970s. It is still everywhere: operating systems, drivers, games, routers, and a lot of malware.

C is close to the machine. There is very little magic. Each line does a few simple things with memory. That makes C a good "middle language" between the source code people write and the assembly the CPU runs.

Think of C as the floor plan of a house, and assembly as the bricks. If you can read the plan, the pile of bricks starts to make sense.
:::

:::intermediate
Why analysts care:

- **Ghidra** and **IDA** decompilers show their output as C-like code.
- **Windows API** documentation uses C types and C function signatures.
- Many samples are written in C or C++. Their logic maps almost one to one onto C patterns.
- C has **no hidden memory management**, so you see exactly where memory is reserved, used and released.
:::

:::advanced
C gives direct access to memory through **pointers** and manual memory management through `malloc` and `free`. That is the source of its speed and of its classic bugs (buffer overflows, use-after-free). Understanding those bugs, which come later in this track, needs a solid reading of plain C first. Higher-level languages hide these details behind abstractions, which is great for developers but hides how a program really reserves room for data, decides the order of work, and handles untrusted input.
:::

## Why it exists

:::beginner
Before C, people wrote programs for each machine in its own assembly. C let them write a program once and compile it for many machines, while staying almost as fast as assembly.
:::

:::intermediate
C was designed for writing the Unix operating system. Its goals: small, fast, portable, and able to touch hardware. That is why it still powers kernels and drivers today.
:::

:::advanced
C leaves many things to the developer and the compiler. Sizes of types can differ per platform. Behaviour of some operations is "undefined" (for example signed overflow). Compilers use that freedom to optimise. For an analyst, it means the same source can produce very different assembly depending on compiler, options and target.
:::

## How it works: variables and types

:::beginner
A **variable** is a named box in memory. Its **type** says how big the box is and how to read what is inside.

```c
int   age    = 30;      /* a whole number */
char  grade  = 'A';     /* one character (a small number, 65) */
float price  = 9.5f;    /* a number with a fraction */
```

Every statement ends with `;`. Comments are inside `/* ... */` or after `//`.
:::

:::intermediate
Sizes on **32-bit Windows** (the target of this track):

| C type | Size | Windows name | Range (signed) |
|---|---|---|---|
| `char` | 1 byte | `CHAR` | -128 to 127 |
| `unsigned char` | 1 byte | `BYTE` | 0 to 255 |
| `short` | 2 bytes | `SHORT` | -32,768 to 32,767 |
| `unsigned short` | 2 bytes | `WORD` | 0 to 65,535 |
| `int` | 4 bytes | `INT` | about plus or minus 2.1 billion |
| `unsigned int` / `unsigned long` | 4 bytes | `UINT` / `DWORD` | 0 to 4,294,967,295 |
| `long` | 4 bytes | `LONG` | same as `int` |
| `long long` | 8 bytes | `LONGLONG` | 64-bit |
| `float` / `double` | 4 / 8 bytes | | floating point |
| any pointer | 4 bytes | `LPVOID`, `HANDLE` | an address |

On **64-bit** Windows the only change in this table is that pointers (and handles) become 8 bytes. `long` stays 4 bytes on Windows, but is 8 bytes on 64-bit Linux.
:::

:::advanced
Windows type names you will meet in API docs and decompilers:

- `BOOL` is an `int` (4 bytes), not a 1-byte value. `TRUE` is 1, `FALSE` is 0.
- `LPCSTR` is a pointer to a constant ASCII/ANSI string. `LPCWSTR` points to a wide (UTF-16LE) string.
- `HANDLE` is an opaque pointer-sized value that refers to a kernel object.
- `SIZE_T` and `DWORD_PTR` are pointer-sized unsigned integers (4 bytes on 32-bit).

Ghidra uses its own names: `undefined4` means "4 bytes, type unknown", `byte`, `ushort`, `uint`. Retyping these to the right C type is a big part of making decompiled code readable.
:::

### Run it

:::intermediate
Run this program and compare the sizes with the table. On 32-bit Windows each line matches the table. Other platforms may print different sizes for `long` and pointers, which is exactly the point.
:::

```c-run
#include <stdio.h>

int main(void) {
    char c = 'A';
    short s = -2;
    int i = 100000;
    unsigned char b = 250;

    printf("char  %d byte,  value %d (%c)\n", (int)sizeof(c), c, c);
    printf("short %d bytes, value %d\n", (int)sizeof(s), s);
    printf("int   %d bytes, value %d\n", (int)sizeof(i), i);
    printf("long long %d bytes\n", (int)sizeof(long long));

    b = b + 10;   /* 260 does not fit in a byte */
    printf("unsigned char 250 + 10 = %d\n", b);
    return 0;
}
```

:::advanced
The last line prints 4. An `unsigned char` can only hold 0 to 255, so 260 wraps around: 260 minus 256 is 4. In assembly this is simply an 8-bit `add` whose carry is thrown away. Wrap-around in size calculations is a classic source of bugs: a length check passes, but the computed size is tiny.
:::

## How it works: functions

:::beginner
A **function** is a named recipe. It takes inputs (arguments), does work, and can give back one result (the return value).

```c
int add(int a, int b) {
    return a + b;
}

int result = add(2, 3);   /* result is 5 */
```

`int` before the name is the type of the result. `void` means "no result".
:::

:::intermediate
Every C program starts its own code in `main`. (The real entry point is runtime start code, which then calls `main`.) A Windows GUI program uses `WinMain` instead.

Reading a function signature from API docs:

```c
int MessageBoxA(HWND hWnd, LPCSTR lpText, LPCSTR lpCaption, UINT uType);
```

- returns an `int` (which button was pressed)
- four arguments: a window handle, a text pointer, a caption pointer, a flags value
:::

:::advanced
On 32-bit x86, a call with the **cdecl** convention (the C default) looks like this:

```asm
push    3               ; b, the last argument first
push    2               ; a
call    _add
add     esp, 8          ; the caller removes 2 arguments x 4 bytes
mov     [ebp-4], eax    ; result = return value in EAX
```

Windows API functions use **stdcall**: same push order, but the **callee** cleans the stack with `ret 16`, so there is no `add esp` after the call. You will study both in the calling conventions lesson.
:::

::diagram[calling-convention]

## How it works: conditions

:::beginner
An `if` runs code only when something is true. `else` runs when it is false.

```c
if (tries > 3) {
    puts("locked");
} else {
    puts("try again");
}
```

Comparisons: `==` equal, `!=` not equal, `<`, `>`, `<=`, `>=`. Combine with `&&` (and), `||` (or), `!` (not). In C, 0 means false and anything else means true.
:::

:::intermediate
In assembly, an `if` is a compare plus a jump that **skips** the body. The jump uses the **opposite** condition:

```asm
    cmp     dword ptr [ebp-4], 3   ; tries > 3 ?
    jle     else_part              ; if NOT greater, skip the body
    push    offset aLocked         ; "locked"
    call    _puts
    add     esp, 4
    jmp     end_if
else_part:
    push    offset aTryAgain       ; "try again"
    call    _puts
    add     esp, 4
end_if:
```

The C test is `>`, but the jump is `jle`. Spotting this inversion is a core reading skill.
:::

:::advanced
`switch` statements with many close values often become a **jump table**:

```asm
cmp     eax, 4
ja      default_case
jmp     dword ptr [jump_table + eax*4]
```

The table is a list of code addresses in the data section. A decompiler turns this back into `switch`. Signed versus unsigned comparisons matter too: `if (x < 10)` on an `int` gives `jge` to skip, on an `unsigned int` it gives `jae`.
:::

::diagram[cfg-if]

## How it works: loops

:::beginner
A loop repeats work.

```c
for (i = 0; i < 5; i++) {      /* start; keep going while; step */
    total = total + i;
}

while (count > 0) {            /* check first, then run */
    count = count - 1;
}
```

`i++` means "add 1 to `i`". `%` gives the remainder: `7 % 2` is 1.
:::

:::intermediate
Run this complete program. It mixes a function, a loop and a condition.
:::

```c-run
#include <stdio.h>

int is_even(int n) {
    return n % 2 == 0;
}

int main(void) {
    int count = 5;
    int total = 0;
    int i;

    for (i = 0; i < count; i++) {
        if (is_even(i)) {
            printf("even step %d\n", i);
            total = total + i;
        }
    }
    printf("total = %d\n", total);
    return 0;
}
```

:::intermediate
Output:

```text
even step 0
even step 2
even step 4
total = 6
```
:::

:::advanced
A typical unoptimised 32-bit compile of that `for` loop:

```asm
    mov     dword ptr [ebp-0Ch], 0     ; i = 0
    jmp     short check
step:
    mov     eax, [ebp-0Ch]
    add     eax, 1                     ; i++
    mov     [ebp-0Ch], eax
check:
    mov     ecx, [ebp-0Ch]
    cmp     ecx, [ebp-4]               ; i < count ?
    jge     short done                 ; leave the loop
    ...                                ; body
    jmp     short step                 ; backwards jump: this is a loop
done:
```

The signs of a loop: a counter set before, a compare, a conditional exit, and a jump **back** to an earlier address. With optimisation, compilers often move the check to the bottom and use registers instead of stack slots.
:::

::diagram[cfg-loop]

## In memory and in the CPU

:::beginner
Each local variable gets a slot in the function's area of memory, called a **stack frame**. The CPU also has a few fast storage slots called **registers** (`EAX`, `ECX` and others) that it uses for the work in between.
:::

:::intermediate
In unoptimised 32-bit code, locals sit **below** `EBP` and arguments sit **above** it:

| Location | Usually holds |
|---|---|
| `[ebp+0Ch]` | second argument |
| `[ebp+8]` | first argument |
| `[ebp+4]` | return address |
| `[ebp]` | the caller's saved EBP |
| `[ebp-4]` | first local variable |
| `[ebp-8]` | next local variable |

So `mov eax, [ebp+8]` reads the first argument, and `mov [ebp-4], eax` writes a local.
:::

:::advanced
Optimised builds often drop the `EBP` frame and address everything from `ESP` (`[esp+10h]`). Then the offset of the same variable changes after each `push`. IDA tracks this for you and still shows named variables like `var_4` and `arg_0`. Small locals can live only in registers and never appear on the stack at all.
:::

## In code and in assembly

:::intermediate
The loop and the condition from the program above, in the supported simulator subset. Step through and watch `ECX` (the counter) and `EBX` (the total).

```asm-run
; total of even numbers from 0 to 4
mov ecx, 0          ; i = 0
mov ebx, 0          ; total = 0
top:
cmp ecx, 5          ; i < 5 ?
jge done
test ecx, 1         ; lowest bit set means odd
jnz skip
add ebx, ecx        ; total = total + i
skip:
inc ecx             ; i++
jmp top
done:
hlt
```

At the end `EBX` is 6. The `test ecx, 1` is how a compiler often checks "is it even": the remainder of a division by 2 is just the lowest bit.
:::

:::advanced
Compilers replace slow operations with fast ones. Things to recognise:

| C | Common assembly |
|---|---|
| `x * 8` | `shl eax, 3` |
| `x / 4` (unsigned) | `shr eax, 2` |
| `x % 2 == 0` | `test eax, 1` then `jnz` |
| `x = 0` | `xor eax, eax` |
| `x * 5` | `lea eax, [eax+eax*4]` |
| `if (x == 0)` | `test eax, eax` then `jnz` |

Division by a constant that is not a power of two becomes a multiply by a "magic number" and a shift. A decompiler shows it as the original division.
:::

::widget[cpu-sim]

## How to observe it

:::beginner
Open any small program in **Ghidra**. Pick a function in the list on the left. The right panel shows the decompiled C. Click a line in the C, and the matching assembly lights up.
:::

:::intermediate
A reading workflow for a decompiled function:

1. Read the **signature**: how many arguments, what is returned.
2. Find the **calls** to known APIs. Their names and argument types tell you a lot.
3. Find the **conditions**: what is compared, and what happens on each side.
4. Find the **loops**: what is counted, what is changed each time.
5. **Rename** variables and **retype** them as you understand them (`local_8` becomes `tries`).
:::

:::advanced
Decompilers make mistakes. Watch for wrong argument counts (a stdcall function misread as cdecl), variables merged or split, and `undefined4` where a pointer is really meant. When the C looks strange, drop to the assembly for that spot. Use **x32dbg** to confirm a value at runtime when static reading is not enough.
:::

## Interpreting what you see

:::beginner
- A function that returns `0` or `1` after a compare is often a check ("is it valid?").
- A loop that walks memory one byte at a time is often handling a string.
:::

:::intermediate
Ghidra shows this for a function in `trainer01.exe`:

```c
int FUN_00401040(char *param_1)
{
  int iVar1;
  iVar1 = strcmp(param_1, "MIH{open}");
  if (iVar1 == 0) {
    puts("Access granted");
    return 1;
  }
  puts("Wrong code");
  return 0;
}
```

Reading: it compares the input with a fixed string. `strcmp` returns 0 when the strings are equal. So the correct input is `MIH{open}`. You can rename the function `check_code`.
:::

:::advanced
In the assembly of that check you would see:

```asm
call    _strcmp
add     esp, 8
test    eax, eax
jnz     short wrong
```

This `test eax, eax` plus `jnz` after a compare call is one of the most common patterns in crackme-style challenges and in license checks. Keep a short list of such patterns and you will read functions much faster.
:::

## Common mistakes

:::mistake int is always 4 bytes and long is always 8
Sizes depend on the platform. On 32-bit and 64-bit Windows `long` is 4 bytes. On 64-bit Linux it is 8.
:::

:::mistake The jump has the same condition as the if
The compiler usually jumps **over** the body, so the condition is inverted: `if (a > b)` becomes `jle`.
:::

- Reading `=` (assign) as `==` (compare).
- Forgetting that `strcmp` returns 0 for a **match**.
- Treating `BOOL` as 1 byte. It is a 4-byte `int`.
- Trusting the decompiler's types without checking.

## How it connects

- **Pointers** come next: the single most important idea for reading C and assembly.
- **Arrays and strings**, **pointers in depth** and **stack and heap** build on it.
- **Calling conventions** and **C to assembly patterns** in the assembly track go deeper into how these structures compile.
- **Control flow graphs** in the advanced static track show conditions and loops as graphs.

## You should now be able to

- Read C variables and name the size of each basic type on 32-bit Windows.
- Read a function signature from the Windows API documentation.
- Explain how a cdecl call passes arguments and returns a value in `EAX`.
- Recognise an `if` in assembly and explain the inverted jump.
- Recognise a loop by its counter, compare and backward jump.
- Predict the output of a short C program with loops and conditions.
- Rename and retype variables in a decompiled function as you understand it.
