---
id: c-to-assembly-patterns
title: From C to assembly patterns
track: assembly
order: 8
minutes: 50
summary: Recognise how compilers translate if, loops, switch, arrays, structs, strings, calls and main(argc, argv), and turn those shapes back into C while reading a sample.
prereqs: flags-and-branches, calling-conventions, c-for-analysts, arrays-and-strings
concepts: compiler, function, loop, array, struct, string, jump-table, argc-argv, library-call, optimisation, magic-division
tools: ida-free, ghidra, x32dbg
labs: lab-flags-branches, lab-cfg
---

## In short

- Compilers use a small set of shapes. Learn the shapes and you read code in blocks, not in lines.
- `if` = compare + jump over the block. Loops = a jump backwards. `switch` = a compare chain or a jump table.
- Arrays: `[base + index*size]`. Structs: `[pointer + field offset]`.
- In `main`, `[ebp+8]` is argc and `[ebp+0Ch]` is argv. `argv[1]` is `[argv+4]`.
- Unknown library functions are recognised by their arguments: a format string pushed first means a `printf` family function.

## What it is

:::beginner
- A compiler turns each C statement into a few instructions.
- It does this the same way every time. So the same C idea always gives a similar shape in assembly.
- Your job is the opposite: see the shape, name the C idea.

Picture reading handwriting. At first you read letter by letter. Later you see whole words at once. Patterns are the "words" of assembly.
:::

:::intermediate
| C construct | Assembly shape |
|---|---|
| `if (c) {A}` | `cmp` / `jcc` over A (inverted condition) |
| `if (c) {A} else {B}` | `cmp` / `jcc` to B, A, `jmp` past B, B |
| `while (c) {A}` | test at the top, A, `jmp` back to the test |
| `for (i=0; i<n; i++) {A}` | init, `jmp` to test, A, `inc`, test, `jl` back |
| `do {A} while (c)` | A, test, `jcc` back (body runs at least once) |
| `switch` | compare chain, or bounds check + `jmp [table+eax*4]` |
| `a[i]` | `[a + i*elem_size]` |
| `p->f` | `[p + offset_of_f]` |
| `f(x, y)` | `push y` / `push x` / `call f` |
:::

:::advanced
- Debug builds (`/Od`, `-O0`) keep every variable in memory and translate each statement on its own. They are the easiest to read.
- Release builds (`/O2`, `-O2`) keep values in registers, merge and reorder statements, inline small functions and replace slow operations with tricks. The same shapes are there, but more compressed. This lesson shows both.
:::

## Why it exists

:::beginner
- Reading every line one by one is slow and easy to get lost in.
- Spotting "this is a loop over a string" saves you dozens of lines of tracing.
- In an exam you need to find the important check fast. Patterns get you there.
:::

:::intermediate
- Decompilers do exactly this pattern matching for you. Knowing the patterns lets you check when the decompiler is wrong, and read the code when no decompiler is available.
- Big picture first: find the loops, the calls and the compares. Name them. Only then trace the one block that matters.
:::

:::advanced
- Obfuscators break patterns on purpose: flattened control flow (every block returns to one dispatcher with a state variable), junk code, opaque predicates. When normal shapes are missing in code that should be simple, suspect obfuscation rather than your own understanding.
:::

## How it works: if, else and loops

:::beginner
- **if**: the compiler checks the opposite condition and jumps over the "then" code.
- **if / else**: one jump to the else part, and one `jmp` at the end of the then part to skip the else part.
- **loops**: something jumps back up to an earlier address.
:::

:::intermediate
A `for` loop that sums an array:

```c
int nums[5] = {4, 8, 15, 16, 23};
int sum = 0;
for (int i = 0; i < 5; i++)
    sum += nums[i];
```

```asm-run
; for loop: init, jump to the test, body, increment, test, jump back
xor eax, eax            ; sum = 0
xor ecx, ecx            ; i = 0
jmp cond
body:
add eax, [nums+ecx*4]   ; sum += nums[i]
inc ecx                 ; i++
cond:
cmp ecx, 5
jl body                 ; while i < 5 (signed: int i)
hlt                     ; EAX = 66 = 0x42

section .data
nums dd 4, 8, 15, 16, 23
```

- The `jmp cond` at the start is typical of unoptimised `for` and `while` loops: the test sits at the bottom, the first jump goes straight to it.

A `do / while` that counts the 1 bits of a value:

```c
unsigned x = 0xB5, count = 0;
do { count += x & 1; x >>= 1; } while (x != 0);
```

```asm-run
; do/while: the body runs first, the test is at the bottom
mov eax, 0xB5           ; x = 1011 0101b
xor ecx, ecx            ; count = 0
again:
mov edx, eax
and edx, 1              ; x & 1
add ecx, edx            ; count += x & 1
shr eax, 1              ; x >>= 1 (sets ZF when x becomes 0)
jnz again               ; while (x != 0)
hlt                     ; ECX = 5
```
:::

:::advanced
- Optimised loops often count **down** to zero (`dec ecx` / `jnz`) even if the C counts up, because the decrement sets ZF for free.
- Loops over arrays may use a pointer instead of an index: `add esi, 4` / `cmp esi, edi` / `jb loop`, where EDI is the end address. Rebuild the C as `for (p = a; p < a + n; p++)`.
- Loop unrolling repeats the body 2, 4 or 8 times per iteration with a cleanup loop after it. You recognise it by the same instruction pattern repeated with offsets `+0`, `+4`, `+8`, `+0Ch`.
:::

::diagram[cfg-loop]

::diagram[cfg-if]

## How it works: switch

:::beginner
- A `switch` with few cases is just a list of compares: "is it 1? is it 2? is it 3?".
- A `switch` with many close values uses a **jump table**: a list of addresses, one per case. The value picks the address.
:::

:::intermediate
Small switch, compiled as a compare chain:

```asm-run
; switch (cmd) { case 1: r=0x10; break; case 2: r=0x20; break; case 3: r=0x30; break; default: r=0xFF; }
mov eax, 2              ; cmd
cmp eax, 1
je case1
cmp eax, 2
je case2
cmp eax, 3
je case3
mov ebx, 0xFF           ; default
jmp done
case1:
mov ebx, 0x10
jmp done
case2:
mov ebx, 0x20
jmp done
case3:
mov ebx, 0x30
done:
hlt                     ; EBX = 0x20
```

Larger switch, compiled as a jump table (display only):

```asm
mov  eax, [ebp+cmd]
dec  eax                     ; cases start at 1, table starts at 0
cmp  eax, 5                  ; 6 cases: 1..6
ja   loc_default             ; unsigned: also catches cmd <= 0
jmp  ds:off_401160[eax*4]    ; jump to table[cmd-1]

off_401160 dd offset loc_401100, offset loc_401110, offset loc_401120
           dd offset loc_401130, offset loc_401140, offset loc_401150
```

- Recipe: the constant subtracted gives the lowest case value. The `cmp` bound + 1 gives the number of entries. Each table entry is one case label.
- IDA names these `jpt_` (jump table) and the cases `def_` (default) and comments them as `case 1`, `case 2`.
:::

:::advanced
- Sparse switches (values like 1, 50, 1000) become a binary search tree of compares, or a two-level table: a byte table that maps the value to an index, then a dword table of addresses (`movzx eax, byte ptr ds:byte_4011A0[eax]` / `jmp ds:off_401190[eax*4]`).
- A jump table in the code section is data, not code. If IDA did not recognise it, it may try to disassemble the addresses as instructions. Mark them as dwords (D, three times) and as offsets (O).
- Command handlers in backdoors are often a big switch over a command number received from the network. Each case is one capability. Listing the cases is a quick capability inventory.
:::

## How it works: arrays, structs and strings

:::beginner
- Array element `i` is at: start address + `i` times the element size.
- Struct fields have fixed offsets from the start of the struct. The first field is at 0.
- A C string is bytes ending in a zero byte. Loops over strings stop when they find that zero.
:::

:::intermediate
An array of structs:

```c
struct item { int id; int qty; int price; };   // 12 bytes, fields at 0, 4, 8
struct item items[2] = { {101, 2, 250}, {102, 3, 40} };
int total = items[1].price * items[1].qty;
```

```asm-run
; items[i].field = [base + i*12 + offset]
lea ebx, [items]
mov esi, 1                   ; i = 1
lea eax, [esi+esi*2]         ; i * 3
mov edx, [ebx+eax*4+8]       ; items[1].price = 40  (i*12 + 8)
mov ecx, [ebx+eax*4+4]       ; items[1].qty = 3     (i*12 + 4)
imul edx, ecx                ; total = 120 = 0x78
hlt

section .data
items dd 101, 2, 250, 102, 3, 40
```

- `lea eax, [esi+esi*2]` then `*4` in the operand is how compilers multiply by 12 without `imul`.

A string copy loop (like `strcpy`):

```asm-run
; copy bytes until the zero terminator has been copied
lea esi, [src]
lea edi, [dst]
copy:
mov al, [esi]
mov [edi], al
inc esi
inc edi
test al, al             ; was it the zero byte?
jnz copy
hlt                     ; dst now holds "MIH{cp}"

section .data
src db "MIH{cp}", 0
dst times 8 db 0
```
:::

:::advanced
- Field offsets are the main clue for rebuilding structs. Collect every `[reg+n]` used with the same base register, sort by `n`, and look at the access sizes (`byte`, `word`, `dword`). In IDA, create the struct (Shift+F9, or Local Types) and apply it with T on the operand.
- Windows structures have documented offsets. `[eax+3Ch]` on a pointer to a loaded module is `e_lfanew` (the offset of the PE header). `[eax+2]` on the PEB is `BeingDebugged`. `[eax+0Ch]` on the PEB is `Ldr`. Code that walks these without calling APIs is resolving modules by hand, a common shellcode and packer technique.
- Inlined `strlen` in MSVC release builds: `lea edx, [eax+1]` / loop: `mov cl, [eax]` / `inc eax` / `test cl, cl` / `jnz loop` / `sub eax, edx`. The result is in EAX. Recognising this saves you tracing it every time.
:::

::diagram[array-memory]

## How it works: function calls and main

:::beginner
- Before a call, the arguments are pushed, last one first.
- After the call, EAX holds the result.
- `main(int argc, char **argv)` is called like any other function:
  - `argc` = the number of command line words, including the program name.
  - `argv` = a pointer to a list of pointers to those words.
:::

:::intermediate
`argv` is an array of 4-byte pointers:

| Element | Address | Points to |
|---|---|---|
| `argv[0]` | `[argv+0]` | the program name, `"sync_tool.exe"` |
| `argv[1]` | `[argv+4]` | the first real argument |
| `argv[2]` | `[argv+8]` | the second real argument |
| `argv[argc]` | `[argv+argc*4]` | NULL |

In assembly:

```asm
mov eax, [ebp+0Ch]     ; EAX = argv  (IDA: [ebp+argv])
mov ecx, [eax+4]       ; ECX = argv[1], a pointer to a string
mov edx, [eax+8]       ; EDX = argv[2]
```

A simulated `main` that checks for exactly two arguments. The first lines play the part of the C runtime, which builds argv and calls main:

```asm-run
; main(argc, argv): argc at [ebp+8], argv at [ebp+0Ch], argv[1] = [argv+4]
lea edi, [argv]
lea eax, [s0]
mov [edi], eax          ; argv[0] = "sync_tool.exe"
lea eax, [s1]
mov [edi+4], eax        ; argv[1] = "-k"
lea eax, [s2]
mov [edi+8], eax        ; argv[2] = "MIH"
push edi                ; argv
push 3                  ; argc
call main
add esp, 8
hlt                     ; EAX = 1, EDX = 0x6B ('k'), EBX = address of "MIH"

main:
push ebp
mov ebp, esp
cmp dword ptr [ebp+8], 3     ; argc == 3 ?
jne usage
mov eax, [ebp+0xC]           ; EAX = argv
mov ecx, [eax+4]             ; ECX = argv[1]
movzx edx, byte ptr [ecx+1]  ; EDX = argv[1][1] = 'k'
mov ebx, [eax+8]             ; EBX = argv[2]
mov eax, 1
pop ebp
ret
usage:
xor eax, eax
pop ebp
ret

section .data
argv dd 0, 0, 0, 0
s0 db "sync_tool.exe", 0
s1 db "-k", 0
s2 db "MIH", 0
```

In a real sample the same `main` might look like this:

```asm
cmp     [ebp+argc], 3
jz      short loc_40103A
push    offset aUsageSyncTool ; "usage: sync_tool -k <name>"
call    sub_401200            ; probably printf
add     esp, 4
jmp     short loc_401070
loc_40103A:
push    2                     ; MaxCount
push    offset aK             ; "-k"
mov     eax, [ebp+argv]
mov     ecx, [eax+4]
push    ecx                   ; argv[1]
call    _strncmp
add     esp, 0Ch
test    eax, eax
jnz     short loc_401070
mov     edx, [ebp+argv]
mov     eax, [edx+8]
push    eax                   ; argv[2]
call    sub_401100            ; the real work, with argv[2]
add     esp, 4
```

- Reading it: "if argc is not 3, print usage. If argv[1] starts with `-k`, call `sub_401100(argv[2])`."
:::

:::advanced
- Execution does not start at `main`. The entry point is the C runtime startup (`mainCRTStartup` in MSVC, `__tmainCRTStartup`, or MinGW's `__mingw_CRTStartup`). It initialises the heap, the security cookie and global constructors, gets the command line (`GetCommandLineA`, `__getmainargs` in msvcrt), then calls `main(argc, argv, envp)` and passes its return value to `exit`.
- To find `main` from the entry point: look for a call that receives three pushed arguments right before a call to `exit` or `_exit`. The disassembler workflow lesson goes through this.
- `wmain` and `_tmain` with Unicode get `wchar_t **argv`. Then string accesses use `word ptr` and 2-byte steps.
- GUI programs use `WinMain(hInstance, hPrevInstance, lpCmdLine, nShowCmd)`. Command line parsing then often goes through `CommandLineToArgvW(GetCommandLineW(), &argc)`.
:::

## In memory and in the CPU: optimised code

:::beginner
- Release builds look different from debug builds. Variables live in registers instead of on the stack.
- Some maths is replaced by faster tricks. They give the same answer.
:::

:::intermediate
Division by a constant becomes a multiply. Try it:

```asm-run
; unsigned x / 10 without div: multiply by a magic constant, keep the high half, shift
mov ecx, 1234
mov eax, 0xCCCCCCCD
mul ecx                 ; EDX:EAX = 1234 * 0xCCCCCCCD
shr edx, 3              ; EDX = 1234 / 10 = 123 = 0x7B
```

| Trick | Means |
|---|---|
| `mov eax, 0CCCCCCCDh` / `mul` / `shr edx, 3` | unsigned / 10 |
| `mov eax, 55555556h` / `imul ecx` / use EDX | signed / 3 (EDX plus a sign fix-up) |
| `lea eax, [eax+eax*4]` / `add eax, eax` | x * 10 |
| `shl eax, 2` | x * 4 |
| `and eax, 7` | x % 8 (unsigned) |
| `test eax, eax` / `setz al` | `return x == 0;` |
| `neg eax` / `sbb eax, eax` / `neg eax` | `return x != 0;` |
| `cmovl eax, ecx` | `if (x < y) a = b;` without a jump |

- When you see a large odd constant and `mul` or `imul` followed by a shift of EDX, think "division by a constant". Ghidra and IDA's decompilers turn these back into `/`.
:::

:::advanced
- Inlining: small functions disappear into their callers. `memset` and `memcpy` with constant sizes become `rep stosd` or a few `mov` instructions. `strcmp` against a constant may become a byte-by-byte compare loop inside the caller.
- Tail calls: a call at the end of a function becomes `jmp other_function`. The callee then returns directly to the original caller.
- Frame pointer omission means locals are `[esp+x]`, and the offsets change after each push. Let IDA track ESP rather than doing it by hand.
- Code from C++ adds patterns of its own: constructors writing a vtable pointer to `[ecx]`, `new` calling `operator new` (often named `??2@YAPAXI@Z`), and exception handling setup with `fs:[0]` in 32-bit code.
:::

## In code and in assembly: recognising library calls

:::beginner
- Statically linked programs contain the C library code itself. The disassembler may show `sub_401200` instead of `printf`.
- Look at what is pushed: if the first argument is a string with `%d` or `%s` in it, the function is almost certainly a `printf` style function.
:::

:::intermediate
| Arguments you see | Probably |
|---|---|
| format string with `%`, then values | `printf`, `sprintf` (buffer first), `fprintf` (FILE first) |
| two string pointers, result tested for 0 | `strcmp` |
| two strings and a small number | `strncmp` |
| one string, result used as a length | `strlen` |
| destination, source (or value), size | `memcpy` / `memset` |
| one string, result used as a number | `atoi` / `atol` |
| one number, result is a pointer, later passed to another call | `malloc` (and later `free`) |

- Rename such functions as soon as you are reasonably sure (`N` in IDA, `L` in Ghidra). Add a `?` if you are guessing: `maybe_printf`.
:::

:::advanced
- IDA's FLIRT signatures and Ghidra's Function ID recognise many library functions automatically. Library code shows in a different colour in IDA's navigation band (light blue). Your own investigation should stay in the dark blue part, the program's own code.
- If signatures fail (unusual compiler version, MinGW, Go, Rust), compare the function's behaviour: a function that walks one string to its zero byte and returns the count is `strlen` regardless of its name.
:::

## How to observe it

:::beginner
- Open a small program you compiled yourself in IDA or Ghidra. Find `main` by its strings. Match each C line with the assembly.
:::

:::intermediate
- Ghidra's Decompiler window highlights the matching assembly when you click a line of C. Use it to learn the patterns, then hide it and practise without.
- In IDA, `F5` (if a decompiler is available) does the same. Without a decompiler, use graph view (space) to see loops and if/else shapes.
- Compile the same C with and without optimisation (`gcc -O0` and `gcc -O2 -m32`, or MSVC `/Od` and `/O2`) and compare the shapes side by side.
:::

:::advanced
- Compiler Explorer style comparisons (local `gcc -S -masm=intel -m32`) are a quick way to answer "what would this C look like" when you are unsure of a pattern.
:::

::widget[cpu-sim]

## Interpreting what you see

:::beginner
- Find the loops first (backward jumps), then the calls, then the compares that lead to "good" and "bad" strings.
:::

:::intermediate
Reading recipe for an unknown function:

1. Prologue: how many locals (`sub esp, N`)? Any saved registers?
2. Arguments: which `[ebp+x]` are read? That is the argument count.
3. Calls: which APIs or library functions? What are their arguments?
4. Loops: what is the counter, what is the end condition, what is written each round?
5. Exit: what is in EAX at each `ret` path?
6. Write one sentence of C-like pseudocode per block.
:::

:::advanced
- When two blocks differ only in a constant, the source probably had a ternary or a small `if`. When a value is compared against many constants in a row, it is a switch, even if the compiler spread it over several blocks.
:::

## Common mistakes

:::mistake argv[1] is at [ebp+0Ch]+1
No. `argv` is an array of 4-byte pointers. `argv[1]` is the pointer at `[argv+4]`. The **characters** of that string are at that pointer, so `argv[1][0]` is `byte ptr [ecx]` after `mov ecx, [eax+4]`.
:::

- Forgetting the element size when converting `[ebx+ecx*4]` back to C: the index is ECX, not ECX*4.
- Reading a `jmp` table as code.
- Expecting the C loop variable to be visible. In optimised code it may not exist at all, replaced by a pointer.
- Taking the decompiler's types at face value. Check against the access sizes in the assembly.

## How it connects

- **Flags and branches**: the compares and jumps inside every pattern.
- **Calling conventions**: the argument layout of each call.
- **Control-flow graphs**: the same shapes as graphs.
- **Disassembler workflow**: finding `main` and naming functions.
- **Data-flow reasoning**: following argv[1] into a check function.

## You should now be able to

- Rebuild `if`, `if/else`, `for`, `while`, `do/while` and `switch` from their assembly shapes.
- Read a jump table: number of cases, lowest case, each target.
- Convert array and struct operands back to C indexes and field offsets.
- Locate argc, argv, argv[1] and argv[2] in the assembly of `main`.
- Guess a library function from its arguments and how its result is used.
- Recognise division by a magic constant and other optimisation tricks.
