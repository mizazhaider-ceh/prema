---
id: calling-conventions
title: Calling conventions
track: assembly
order: 7
minutes: 40
summary: Recognise cdecl, stdcall, fastcall, thiscall and the x64 Microsoft convention in a disassembly, find every argument, and know who cleans the stack.
prereqs: stack-instructions, registers, dlls-and-apis
concepts: calling-convention, cdecl, stdcall, fastcall, thiscall, x64-calling-convention, shadow-space, stack-frame, return-value, callee-saved
tools: ida-free, ghidra, x32dbg
labs: lab-stack-frames, lab-debugger-calls
---

## In short

- A calling convention is the agreement between caller and callee: where the arguments go, who removes them, where the result comes back.
- 32-bit stack conventions push arguments **right to left**, so the first argument ends up closest to the return address: `[ebp+8]`.
- **cdecl**: caller cleans (`add esp, N` after the call). **stdcall**: callee cleans (`ret N`). The Windows API uses stdcall.
- **fastcall** passes the first two arguments in ECX and EDX. **thiscall** passes the C++ object pointer in ECX.
- **x64 Windows** passes the first four arguments in RCX, RDX, R8, R9 and reserves 32 bytes of shadow space.

## What it is

:::beginner
- When one function calls another, both must agree on some rules:
  - Where do the arguments go: on the stack or in registers?
  - In which order?
  - Who cleans up the stack afterwards?
  - Where does the answer come back?
- That set of rules is a **calling convention**.
- In every convention on x86 and x64, the return value comes back in **EAX** (RAX on x64).

Picture sending a parcel: you and the receiver agree that the label goes on top, the invoice inside, and the receiver throws the box away. If you both follow the same rules, it works. If not, things get lost.
:::

:::intermediate
| Convention | Arguments | Order on stack | Who cleans | Seen in |
|---|---|---|---|---|
| cdecl | stack | right to left | caller (`add esp, N`) | C functions, `printf`, MSVC and GCC default |
| stdcall | stack | right to left | callee (`ret N`) | Windows API (`WINAPI`, `CALLBACK`) |
| fastcall (MS) | ECX, EDX, then stack | right to left | callee (`ret N`) | `__fastcall` functions, some runtime helpers |
| thiscall (MSVC) | `this` in ECX, rest on stack | right to left | callee (`ret N`) | C++ member functions |
| x64 Microsoft | RCX, RDX, R8, R9, then stack | right to left | caller | all 64-bit Windows code |

Common to all of them on Windows:

- Return value in EAX (EDX:EAX for 64-bit values in 32-bit code, RAX on x64).
- EAX, ECX, EDX are **volatile** (the callee may change them). EBX, ESI, EDI, EBP are **preserved** (the callee must restore them).
:::

:::advanced
- Name decoration in MSVC object files and import names shows the convention: cdecl `_name`, stdcall `_name@12` (12 = bytes of arguments), fastcall `@name@12`. IDA often shows these names for imported or statically linked functions.
- Variadic functions (`printf`, `wsprintfA`) are always cdecl, because only the caller knows how many arguments it pushed.
- Delphi and Borland C++ use their own `register` convention (EAX, EDX, ECX for the first three, left to right). If a 32-bit binary calls functions with EAX and EDX loaded and nothing pushed, and the strings mention Delphi units, think Borland.
- On x64 Linux and macOS the System V convention uses RDI, RSI, RDX, RCX, R8, R9 and has no shadow space. Do not mix it up with Windows x64.
:::

::diagram[calling-convention]

## Why it exists

:::beginner
- A program uses functions from many places: its own code, the C library, Windows DLLs.
- They were often compiled by different people and different compilers.
- A shared set of rules lets all of them call each other safely.
:::

:::intermediate
- For an analyst, the convention tells you **where to look for the arguments**. Without it you cannot know what `CreateFileW` was asked to open, or what value a check function received.
- It also tells you the **number of arguments**: `ret 0Ch` means 12 bytes, so 3 arguments of 4 bytes.
- Recognising the convention often reveals the source language: thiscall suggests C++, a lot of `ret N` in the program's own functions suggests stdcall callbacks or a non-C compiler.
:::

:::advanced
- If a caller and callee disagree (for example a function pointer declared with the wrong convention), ESP is off by the argument size after every call. MSVC debug builds check this with `cmp esi, esp` / `call __RTC_CheckEsp` after calls through pointers. Seeing `__RTC_CheckEsp` tells you the binary is a debug build.
:::

## How it works: cdecl and stdcall

:::beginner
For `result = mix(2, 3, 4);`:

1. The caller pushes the **last** argument first: `push 4`, `push 3`, `push 2`.
2. `call mix` pushes the return address.
3. Inside `mix`, the first argument (2) is right above the return address.
4. `mix` puts the answer in EAX and returns.
5. Someone removes the 12 bytes of arguments. In cdecl it is the caller, in stdcall it is `mix` itself.
:::

:::intermediate
cdecl:

```asm-run
; cdecl: arguments pushed right to left, the caller cleans
push 4               ; c
push 3               ; b
push 2               ; a
call mix_cdecl       ; mix(2, 3, 4) = a * b + c
add esp, 12          ; caller removes 3 arguments: ESP back to 0x0019FF80
hlt                  ; EAX = 10 = 0xA

mix_cdecl:
push ebp
mov ebp, esp
mov eax, [ebp+8]     ; a = 2
imul eax, [ebp+0xC]  ; a * b = 6
add eax, [ebp+0x10]  ; + c = 10
pop ebp
ret                  ; plain ret: arguments stay on the stack
```

stdcall, the same function:

```asm-run
; stdcall: arguments pushed right to left, the callee cleans with ret N
push 4
push 3
push 2
call mix_stdcall
hlt                  ; ESP is already 0x0019FF80, EAX = 10 = 0xA

mix_stdcall:
push ebp
mov ebp, esp
mov eax, [ebp+8]
imul eax, [ebp+0xC]
add eax, [ebp+0x10]
pop ebp
ret 12               ; pop return address, then remove 12 bytes
```

The frame inside both versions, after `mov ebp, esp`:

| Offset | Content |
|---|---|
| [ebp+10h] | c = 4 (third argument) |
| [ebp+0Ch] | b = 3 (second argument) |
| [ebp+8] | a = 2 (first argument) |
| [ebp+4] | return address |
| [ebp] | saved EBP |
| [ebp-4] | first local (if any) |

- Rule: argument *n* (counting from 1) is at `[ebp + 4 + 4n]`. First at `+8`, second at `+0Ch`, third at `+10h`.
:::

:::advanced
- Compilers do not always use `push`. MSVC and GCC may reserve space once in the prologue and write arguments with `mov [esp], eax`, `mov [esp+4], ecx` before each call. Then there is no `add esp` after calls even for cdecl. GCC/MinGW does this a lot. Look at the callee's `ret` to decide.
- Several cdecl calls in a row may be cleaned together with one `add esp, 18h`. Count the pushes back to the previous cleanup.
- The 32-bit Windows API is stdcall, so after `call ds:CreateFileW` there is no `add esp`, and ESP has already moved up by 28 bytes (7 arguments) when the call returns.
:::

::widget[stack-lab]

::diagram[stack-frame]

## How it works: fastcall and thiscall

:::beginner
- Pushing to memory is slower than using registers.
- **fastcall** puts the first two arguments straight into ECX and EDX. Only the rest go on the stack.
- **thiscall** is for C++ objects. The object (`this`) goes in ECX. Inside the function, `[ecx+4]` is a field of the object.
:::

:::intermediate
fastcall:

```asm-run
; fastcall: first two arguments in ECX and EDX, the rest on the stack
push 4               ; third argument
mov edx, 3           ; second argument
mov ecx, 2           ; first argument
call mix_fast
hlt                  ; EAX = 10 = 0xA, ESP = 0x0019FF80

mix_fast:
mov eax, ecx         ; a
imul eax, edx        ; a * b
add eax, [esp+4]     ; + c (the only stack argument)
ret 4                ; callee removes the one stack argument
```

thiscall, with an object `{ int value; int step; }` in memory:

```asm-run
; thiscall: the object pointer travels in ECX
lea ecx, [obj]       ; this = &obj
push 3               ; times
call counter_advance ; obj.advance(3)
hlt                  ; EAX = 25 = 0x19, obj.value = 25

counter_advance:
mov eax, [ecx+4]     ; this->step = 5
imul eax, [esp+4]    ; step * times = 15
add [ecx], eax       ; this->value = 10 + 15 = 25
mov eax, [ecx]       ; return the new value
ret 4

section .data
obj dd 10, 5         ; value = 10, step = 5
```

- Signs of thiscall in a disassembly: `lea ecx, [something]` or `mov ecx, esi` right before a call, nothing else in ECX used as data, and the callee reads `[ecx+n]` early.
:::

:::advanced
- In thiscall code, the first field of a C++ object with virtual functions is the **vtable pointer**. A virtual call looks like `mov eax, [ecx]` (load vtable) / `call dword ptr [eax+8]` (third virtual method). The data-flow reasoning lesson resolves such calls.
- GCC/MinGW 32-bit uses a different thiscall: `this` is pushed as a hidden first stack argument and the caller cleans. The ECX rule is MSVC.
- fastcall callees often copy ECX and EDX to locals at once (`mov [ebp-4], ecx` / `mov [ebp-8], edx`) in unoptimised builds. In IDA these show as `var_4` and `var_8` that hold arguments, not real locals.
:::

## How it works: the x64 Microsoft convention

:::beginner
- On 64-bit Windows there is only one main convention.
- The first four arguments go in registers: **RCX, RDX, R8, R9**.
- More arguments go on the stack.
- The answer comes back in **RAX**.
:::

:::intermediate
```asm
; x64: MessageBoxW(NULL, text, caption, MB_OK) as compiled code
sub   rsp, 28h                 ; 32 bytes shadow space + 8 for alignment
xor   r9d, r9d                 ; 4th: uType = 0 (MB_OK)
lea   r8,  [rel caption]       ; 3rd: lpCaption
lea   rdx, [rel text]          ; 2nd: lpText
xor   ecx, ecx                 ; 1st: hWnd = NULL
call  qword ptr [rel __imp_MessageBoxW]
add   rsp, 28h
```

| Argument | Register | If a float |
|---|---|---|
| 1st | RCX | XMM0 |
| 2nd | RDX | XMM1 |
| 3rd | R8 | XMM2 |
| 4th | R9 | XMM3 |
| 5th and later | stack: `[rsp+20h]`, `[rsp+28h]` ... at the call | |

- **Shadow space**: the caller always reserves 32 bytes (`20h`) on the stack just above the return address, even if the function takes fewer arguments. The callee may store RCX, RDX, R8, R9 there.
- The caller cleans. Calls are usually not surrounded by pushes; the space is reserved once in the prologue.
- Volatile: RAX, RCX, RDX, R8 to R11. Preserved: RBX, RBP, RDI, RSI, R12 to R15.
:::

:::advanced
- RSP must be 16-byte aligned at every `call` instruction. At function entry RSP is therefore 8 mod 16 (the return address was just pushed). That is why prologues use odd-looking sizes like `sub rsp, 28h` or `sub rsp, 38h`.
- The 5th argument is at `[rsp+20h]` just before the call, and at `[rsp+28h]` inside the callee after entry (the return address is now on top).
- Writes to 32-bit registers zero-extend, so you often see `xor ecx, ecx` or `mov r8d, 1` setting full 64-bit arguments.
- x64 functions need unwind information in the `.pdata` section. Its entries list function start and end addresses, which IDA and Ghidra use to find functions even without calls to them.
:::

## In memory and in the CPU

:::beginner
- After the call returns, look at EAX. That is the result.
- If the call was stdcall, ESP has already moved back. If it was cdecl, the next line is usually `add esp, N`.
:::

:::intermediate
Callee-saved registers in action. A function that uses ESI must restore it:

```asm-run
; callee-saved registers survive the call
mov esi, 0x1234       ; caller keeps something important in ESI
push 6
call triple
add esp, 4
hlt                   ; ESI is still 0x1234, EAX = 18 = 0x12

triple:
push ebp
mov ebp, esp
push esi              ; save the caller's ESI
mov esi, [ebp+8]      ; use ESI for our own work
lea eax, [esi+esi*2]  ; EAX = 6 * 3 = 18
pop esi               ; restore it
pop ebp
ret
```

- If `triple` had used ECX instead, it would not need to save it: ECX is volatile and the caller must expect it to change.
:::

:::advanced
- When you see `push esi` / `push edi` after the prologue and matching pops before `ret`, the function uses those registers internally. Their values at entry belong to the caller and mean nothing for this function.
- When reading the caller, you can trust EBX, ESI, EDI across calls. You cannot trust EAX, ECX, EDX. This is the quickest way to keep track of values over a long sequence of API calls.
:::

## In code and in assembly

:::beginner
```c
HANDLE h = CreateFileW(path, GENERIC_WRITE, 0, NULL,
                       CREATE_ALWAYS, FILE_ATTRIBUTE_NORMAL, NULL);
```

Pushed in reverse, so read the pushes from the bottom up to get the C order:

```asm
push 0                ; hTemplateFile          (7th)
push 80h              ; FILE_ATTRIBUTE_NORMAL  (6th)
push 2                ; CREATE_ALWAYS          (5th)
push 0                ; lpSecurityAttributes   (4th)
push 0                ; dwShareMode            (3rd)
push 40000000h        ; GENERIC_WRITE          (2nd)
push esi              ; lpFileName             (1st)
call ds:CreateFileW   ; stdcall: no add esp afterwards
mov  edi, eax         ; keep the handle
```
:::

:::intermediate
How to recognise the convention of an unknown function:

| Clue in the caller | Clue in the callee | Convention |
|---|---|---|
| `add esp, N` after the call | plain `ret` | cdecl |
| nothing after the call | `ret N` | stdcall |
| ECX and EDX loaded just before, maybe pushes | reads ECX/EDX before writing them, `ret N` | fastcall |
| ECX = pointer to an object | `[ecx+n]` reads, `ret N` or `ret` | thiscall |
| RCX, RDX, R8, R9 loaded, no pushes | reads them early | x64 |

- IDA puts the guess in the function prototype: press Y on the function name to see or set it (`int __cdecl sub_401000(int a1, int a2)`).
:::

:::advanced
- IDA uses the `ret N` and stack balance to fix the argument count. If IDA marks a function in red with "sp-analysis failed", its convention or a call inside it was misjudged. Fix the callee's prototype (Y) and the stack pointer analysis usually recovers.
- For imports, IDA and Ghidra load type libraries with the real prototypes, so they name the pushed arguments (`lpFileName`, `dwCreationDisposition`) as comments. Use those comments: they are the fastest way to read API calls.
:::

## How to observe it

:::beginner
- In x32dbg, stop on a `call` to an API (F2 on it, then run).
- Look at the stack pane: the top value is the first argument, then the second, and so on.
- x32dbg often shows the arguments in the info box or the "Arguments" panel under the registers.
:::

:::intermediate
- Step into the call (F7). Now the top of the stack is the return address, `[esp+4]` is the first argument.
- Step out with Ctrl+F9 then F8 (or "Execute till return"). Read EAX for the return value.
- In IDA, the comments next to pushes show the parameter names for known APIs.
:::

:::advanced
- x32dbg's call stack view (Alt+K) shows each frame. For stdcall and cdecl it can show argument guesses; for x64 it relies on unwind data.
- On x64, set the breakpoint on the call and read RCX, RDX, R8, R9 in the register pane. The 5th argument is in the stack pane at `[rsp+20]`.
:::

## Interpreting what you see

:::beginner
- Count the pushes before a call. That is (usually) the number of arguments.
- The **last** push before the call is the **first** argument.
:::

:::intermediate
- `push offset aSS` (format string) / `push eax` / ... / `call sub_401234` / `add esp, 0Ch`: cdecl with a format string first argument. `sub_401234` is very likely a `printf`-style function.
- `mov ecx, esi` / `call sub_401500` with no pushes: a method call on the object in ESI.
- `ret 10h` at the end of a function you are reading: 4 stack arguments, stdcall or thiscall/fastcall.
:::

:::advanced
- Malware that resolves APIs at runtime calls through registers (`call eax`). The convention still tells you the arguments: pushes before `call eax` are stdcall arguments of a Windows API. Match the count and the values against API prototypes to guess which function it is, then confirm in the debugger.
:::

## Common mistakes

:::mistake The first push is the first argument
It is the **last** argument. Arguments are pushed right to left, so the push closest to the `call` is the first argument.
:::

- Looking for `add esp` after a Windows API call. stdcall functions clean up themselves.
- Treating ECX as a normal value when it holds `this`.
- On x64, looking for arguments on the stack first. The first four are in registers.
- Assuming EAX, ECX, EDX keep their values after a call.

## How it connects

- **Stack instructions**: `push`, `call`, `ret N` and the frame layout.
- **DLLs and APIs**: the Windows API functions you will see called this way.
- **C to assembly patterns**: function calls inside `if` and loops.
- **Data-flow reasoning**: following an argument into a function and to a compare.
- **Debugger fundamentals**: reading arguments live at a breakpoint.

## You should now be able to

- Name the argument locations, cleanup rule and return register for cdecl, stdcall, fastcall, thiscall and x64.
- Find the first, second and third argument of a 32-bit function relative to EBP.
- Map a row of pushes to the C argument order.
- Decide the convention of a function from `add esp, N`, `ret N` and register use.
- Explain the x64 shadow space and where the 5th argument is.
