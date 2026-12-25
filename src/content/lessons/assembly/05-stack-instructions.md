---
id: stack-instructions
title: The stack, push, pop, call and ret
track: assembly
order: 5
minutes: 40
summary: Trace ESP and the stack contents through push, pop, call, ret, leave and a full function prologue and epilogue, with real addresses.
prereqs: registers, operands-and-addressing, stack-and-heap
concepts: stack, push, pop, call, ret, esp, ebp, stack-frame, prologue, epilogue, return-address, leave
tools: x32dbg, ida-free, ghidra
labs: lab-stack-frames
---

## In short

- The stack is a region of memory used last in, first out. ESP always points at the top item.
- On x86 the stack grows **down**: `push` subtracts 4 from ESP, then writes. `pop` reads, then adds 4.
- `call` pushes the return address (the address of the next instruction) and jumps. `ret` pops it back into EIP.
- A function frame: `push ebp` / `mov ebp, esp` / `sub esp, N` at the start, `leave` / `ret` at the end.
- Inside a frame: `[ebp+8]` is the first argument, `[ebp+4]` the return address, `[ebp-4]` the first local.

## What it is

:::beginner
- The **stack** is a pile of 4-byte values in memory.
- You can only put something on top (**push**) or take the top one off (**pop**).
- The last thing you pushed is the first thing you pop. This is called **LIFO**: last in, first out.
- **ESP** (stack pointer) holds the address of the top of the pile.

Picture a stack of plates in a cupboard, but the cupboard hangs from the ceiling. New plates go **below** the old ones. The "top" of the stack is the lowest address. That is why ESP goes down when you push.
:::

:::intermediate
| Instruction | Exactly what it does |
|---|---|
| `push x` | ESP = ESP - 4, then `[esp] = x` |
| `pop r` | `r = [esp]`, then ESP = ESP + 4 |
| `call target` | push the address of the next instruction, then EIP = target |
| `ret` | pop the top value into EIP |
| `ret N` | pop into EIP, then ESP = ESP + N |
| `leave` | `mov esp, ebp` then `pop ebp` |

- `pop` does not erase memory. The old value stays there until something overwrites it. It is just no longer "on" the stack.
- In 32-bit code every push and pop moves ESP by 4. On x64 by 8.
:::

:::advanced
- `push esp` pushes the value ESP had **before** the push. `pop esp` loads ESP from the stack (the increment is lost).
- `push` and `pop` with memory operands exist: `push dword ptr [eax]`, `pop dword ptr [ebx]`. `push imm8` (`6A xx`) sign-extends to 32 bits, so `push -1` is 2 bytes and pushes `0xFFFFFFFF`.
- `pushad` pushes EAX, ECX, EDX, EBX, the original ESP, EBP, ESI, EDI (32 bytes). `popad` restores all of them except ESP. Packers often start with `pushad` and end with `popad` followed by a jump to the original entry point. A hardware breakpoint on the stack slot written by `pushad` is a classic way to find that jump.
- Each thread gets its own stack. On 32-bit Windows the default reserve is 1 MB (set in the PE optional header, `SizeOfStackReserve`).
:::

::diagram[push-pop]

## Why it exists

:::beginner
- Functions need a place for their temporary data: arguments, local variables, and where to go back to.
- Registers are too few. The stack gives every function call its own small area.
- When the function ends, its area is given back by moving ESP. That is very fast.
:::

:::intermediate
The stack is used for four things:

1. **Return addresses**: `call` stores where to continue after the function.
2. **Arguments**: the caller pushes them before the `call` (in 32-bit code).
3. **Local variables**: the function makes room with `sub esp, N`.
4. **Saved registers**: callee-saved registers (EBX, ESI, EDI, EBP) are pushed and popped back.

- This is why the stack is so important in a debugger: the "call stack" view reads the return addresses to show which function called which.
:::

:::advanced
- Because return addresses and local buffers sit next to each other, writing past the end of a local buffer can overwrite the saved EBP and the return address. That is the stack buffer overflow. Compilers place a **stack cookie** (`/GS` in MSVC) between locals and the saved EBP, and check it before `ret`: `mov ecx, [ebp-4]` / `xor ecx, ebp` / `call @__security_check_cookie@4`. You will see this pattern at the end of many MSVC functions. The memory corruption lesson covers why it stops the crash from being useful.
:::

## How it works: push and pop

:::beginner
- Start: ESP = `0x0019FF80`.
- `push eax`: ESP becomes `0x0019FF7C`, and the value of EAX is written there.
- `pop ecx`: the value at `0x0019FF7C` is copied to ECX, and ESP goes back to `0x0019FF80`.
:::

:::intermediate
Trace this and fill in the table before you step:

```asm-run
; push and pop move ESP by 4, last in is first out
mov eax, 0x11111111
mov ebx, 0x22222222
push eax          ; ESP = 0x0019FF7C, [0x0019FF7C] = 0x11111111
push ebx          ; ESP = 0x0019FF78, [0x0019FF78] = 0x22222222
push 0x33         ; ESP = 0x0019FF74, [0x0019FF74] = 0x00000033
pop ecx           ; ECX = 0x00000033, ESP = 0x0019FF78
pop edx           ; EDX = 0x22222222, ESP = 0x0019FF7C
pop esi           ; ESI = 0x11111111, ESP = 0x0019FF80
```

| After | ESP | Top value |
|---|---|---|
| start | 0019FF80 | (empty) |
| push eax | 0019FF7C | 11111111 |
| push ebx | 0019FF78 | 22222222 |
| push 0x33 | 0019FF74 | 00000033 |
| pop ecx | 0019FF78 | 22222222 |
| pop edx | 0019FF7C | 11111111 |
| pop esi | 0019FF80 | (empty) |

- Three pushes and three pops: ESP is back where it started. A function must leave the stack **balanced** like this, or `ret` will pop the wrong value.
- `push eax` / `pop ebx` copies EAX into EBX through memory. Obfuscated code does this instead of `mov ebx, eax`.
:::

:::advanced
- Stack memory is read and written as normal memory too. `mov eax, [esp]` reads the top without popping. `mov eax, [esp+4]` reads the second item.
- `add esp, 0Ch` throws away three items without reading them. `sub esp, 10h` reserves four slots without writing them: their contents are whatever was there before, which is why uninitialised locals in C contain junk.
:::

## How it works: call and ret

:::beginner
- `call` does two things: it remembers where to come back to (by pushing that address), then it jumps to the function.
- `ret` takes that address off the stack and jumps back to it.
- So the return address lives on the stack while the function runs.
:::

:::intermediate
Real addresses, as an assembler would lay them out:

| Address | Bytes | Instruction |
|---|---|---|
| 00401000 | 6A 07 | push 7 |
| 00401002 | 6A 05 | push 5 |
| 00401004 | E8 xx xx xx xx | call add_two |
| 00401009 | 83 C4 08 | add esp, 8 |

- `call` is at `0x00401004` and is 5 bytes long. The next instruction is at `0x00401009`. That is the value `call` pushes.
- When `add_two` executes `ret`, EIP becomes `0x00401009` and the caller continues.

```asm-run
; call pushes the return address, ret pops it
push 7
push 5
call add_two      ; pushes the address of the next line
add esp, 8        ; caller removes the two arguments
hlt

add_two:
push ebp
mov ebp, esp
mov eax, [ebp+8]  ; first argument = 5
add eax, [ebp+0xC]; second argument = 7, EAX = 12 = 0xC
pop ebp
ret
```

The stack while `add_two` runs (after `mov ebp, esp`):

| Address | Value | Meaning | Via EBP |
|---|---|---|---|
| 0019FF7C | 00000007 | second argument | [ebp+0Ch] |
| 0019FF78 | 00000005 | first argument | [ebp+8] |
| 0019FF74 | 00401009 | return address | [ebp+4] |
| 0019FF70 | 00000000 | saved EBP of the caller | [ebp] |

- EBP = ESP = `0x0019FF70` at that moment.
:::

:::advanced
- `ret 8` pops the return address and then adds 8 to ESP, removing two arguments. This is how a function cleans its own arguments (stdcall). Plain `ret` leaves them for the caller (cdecl). The calling conventions lesson builds on this.
- Because `call` is "push next address, jump", code can abuse it: `call $+5` / `pop eax` puts the current address in EAX. This is the classic **get EIP** trick of position-independent shellcode and some packers. When you see a `call` to the very next instruction followed by `pop`, the code is finding its own location.
- A `ret` is just "pop into EIP". Code can push an address and `ret` to it as an obfuscated jump (`push 401230h` / `ret`). Disassemblers may not follow that edge.
:::

::widget[stack-lab]

## How it works: the stack frame

:::beginner
- Each function sets up its own area on the stack. This area is called a **stack frame**.
- EBP is used as a fixed marker in the middle of the frame. Arguments are above it, locals are below it.
- The frame is built at the start of the function (**prologue**) and removed at the end (**epilogue**).
:::

:::intermediate
The standard prologue and epilogue:

```asm
push ebp          ; save the caller's EBP
mov  ebp, esp     ; EBP = fixed point for this frame
sub  esp, 8       ; room for two 4-byte locals
; ... function body ...
mov  esp, ebp     ; drop the locals      (these two lines
pop  ebp          ; restore caller's EBP  are what "leave" does)
ret
```

Trace a function with two locals:

```asm-run
; a full frame: arguments above EBP, locals below EBP
push 3
call square_plus_one
add esp, 4
hlt

square_plus_one:
push ebp
mov ebp, esp          ; EBP = 0x0019FF74
sub esp, 8            ; ESP = 0x0019FF6C, two locals
mov eax, [ebp+8]      ; EAX = 3 (the argument)
mov [ebp-4], eax      ; local1 at 0x0019FF70 = 3
imul eax, eax         ; EAX = 9
mov [ebp-8], eax      ; local2 at 0x0019FF6C = 9
inc eax               ; EAX = 10 = 0xA, the return value
leave                 ; ESP = 0x0019FF78, EBP = 0
ret                   ; EIP = return address, ESP = 0x0019FF7C
```

The frame of `square_plus_one` after `sub esp, 8`:

| Address | Value | Name in IDA | Offset |
|---|---|---|---|
| 0019FF7C | 00000003 | arg_0 | [ebp+8] |
| 0019FF78 | return address | | [ebp+4] |
| 0019FF74 | 00000000 | saved EBP | [ebp] |
| 0019FF70 | 00000003 | var_4 | [ebp-4] |
| 0019FF6C | 00000009 | var_8 | [ebp-8] |

- ESP after `add esp, 4` in the caller: `0x0019FF80` again. Balanced.
:::

:::advanced
- `enter N, 0` does the same as `push ebp` / `mov ebp, esp` / `sub esp, N` in one instruction. It is slow and rare in compiler output, but common in some hand-written code.
- Optimised code (`/Oy`, `-fomit-frame-pointer`) often has **no frame pointer**. Locals and arguments are addressed via ESP, and the offsets change after each push. IDA shows the current stack depth per instruction (Options > General > Stack pointer) so you can follow it.
- Frames may also save callee-saved registers after the prologue (`push esi` / `push edi`). Those pushes come **after** `sub esp, N`, so they sit below the locals, and they are popped just before `leave` or `mov esp, ebp`.
- MSVC aligns some frames: `and esp, 0FFFFFFF8h` after `mov ebp, esp`. Locals are then reached through ESP, arguments through EBP.
:::

::diagram[stack-frame]

## In memory and in the CPU

:::beginner
- Higher addresses are at the top of the diagrams in MIHx01 and at the bottom in a debugger's stack pane. Do not let the picture confuse you. Look at the addresses.
- The rule never changes: push makes ESP smaller.
:::

:::intermediate
A return to the caller, step by step:

```asm-run
; ret N: the callee removes its own arguments
push 0x20
push 0x10
call sub_and_clean
hlt                   ; ESP is back to 0x0019FF80 here, no add esp needed

sub_and_clean:
mov eax, [esp+4]      ; first argument = 0x10 (no frame pointer)
sub eax, [esp+8]      ; 0x10 - 0x20: EAX = 0xFFFFFFF0
ret 8                 ; pop return address, then ESP = ESP + 8
```

- No `push ebp` here. With ESP-based addressing, `[esp]` is the return address and `[esp+4]` the first argument.
:::

:::advanced
- In x32dbg the stack pane shows each slot with a comment: `return to sample.00401009 from sample.00401020` for return addresses. Those comments are how you rebuild the call chain when a breakpoint hits deep inside a library.
- The address of a stack slot changes between runs (ASLR randomises the stack base), but its distance from EBP does not. Write notes as `[ebp-8]`, not as absolute addresses.
:::

## In code and in assembly

:::beginner
```c
int square_plus_one(int n) {
    int a = n;       // [ebp-4]
    int b = a * a;   // [ebp-8]
    return b + 1;    // EAX
}
```
- `n` is the argument at `[ebp+8]`.
- `a` and `b` are locals at `[ebp-4]` and `[ebp-8]`.
:::

:::intermediate
- `sub esp, 10Ch` in a prologue: the function has 268 bytes of locals. Often a 260-byte (`MAX_PATH`) buffer plus a few ints.
- A function that starts with `mov edi, edi` / `push ebp` / `mov ebp, esp` is a Windows system DLL function compiled for hot patching. The 2-byte `mov edi, edi` is a placeholder.
- In IDA's stack view (double click a `var_` name, or Ctrl+K) you see the whole frame layout: `var_8`, `var_4`, ` s` (saved EBP), ` r` (return address), `arg_0` ...
:::

:::advanced
- MSVC debug builds fill the locals with `0xCC` (`rep stosd` with EAX = `0CCCCCCCCh` in the prologue). A frame full of `CC CC CC CC` in the dump is uninitialised memory of a debug build.
- A stack frame where the return address slot no longer points into a code section is a strong sign of memory corruption or of code that pivoted the stack.
:::

## How to observe it

:::beginner
- In x32dbg, the stack pane (bottom right) shows ESP at the top, highlighted.
- Step over a `push` with F8 and see a new line appear and ESP drop by 4.
:::

:::intermediate
- Step into a `call` with F7. Before the first instruction of the function runs, the top of the stack is the return address. x32dbg labels it "return to ...".
- Right click the stack pane > "Follow EBP" to keep the frame in view.
- Use the stack lab above to push, pop, call and ret and see the slots change.
:::

:::advanced
- Ctrl+F9 in x32dbg runs until the next `ret`. When it stops, the top of the stack is the return address you are about to use. Step once more and you are back in the caller.
- If `ret` sends EIP somewhere odd, the stack was not balanced, or the return address was overwritten. Compare ESP at the `ret` with ESP right after the `call`.
:::

## Interpreting what you see

:::beginner
- `push` lines right before a `call`: the arguments for that function.
- `add esp, N` right after a `call`: the caller cleaning N / 4 arguments.
- `ret 0Ch`: the function cleans 3 arguments itself.
:::

:::intermediate
| Pattern | Meaning |
|---|---|
| `push ebp` / `mov ebp, esp` | start of a function with a frame pointer |
| `sub esp, 40h` | 64 bytes of locals |
| `leave` / `ret` | end of the function |
| `call $+5` / `pop eax` | code finds its own address |
| `push addr` / `ret` | an indirect jump to `addr` |
| `pushad` ... `popad` / `jmp` far away | packer stub handing over to unpacked code |
:::

:::advanced
- Counting pushes before a call gives the argument count only if nothing else is pushed in between. Compilers can mix in `push` of saved registers or compute arguments with `mov [esp+x], ...` instead of pushes. Check the callee's `ret N` or the caller's `add esp, N` to confirm.
:::

## Common mistakes

:::mistake The stack grows up
On x86 it grows toward **lower** addresses. `push` makes ESP smaller, `pop` makes it larger.
:::

- Forgetting that `call` pushes 4 bytes. Inside the function, the first argument is at `[esp+4]`, not `[esp]`.
- Thinking `pop` clears the value from memory.
- Mixing up `[ebp+8]` (argument) and `[ebp-8]` (local).
- Forgetting that `leave` restores EBP too, not just ESP.

## How it connects

- **Calling conventions**: who pushes arguments and who removes them.
- **Stack and heap**: the C view of locals and frames.
- **Memory corruption**: what an overflow does to this layout and how mitigations detect it.
- **Stepping** and **breakpoints**: watching the stack live in x32dbg.
- **Data-flow reasoning**: tracking values through `[ebp-x]` locals.

## You should now be able to

- Give ESP and the stack contents after any sequence of `push` and `pop`.
- Compute the return address that a `call` pushes.
- Explain what `ret`, `ret N` and `leave` do to ESP, EBP and EIP.
- Draw a stack frame with arguments, return address, saved EBP and locals, with offsets from EBP.
- Recognise a prologue, an epilogue, and the "get EIP" and "push / ret" tricks.
