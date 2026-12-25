---
id: stepping
title: Stepping through code
track: debugging
order: 3
minutes: 35
summary: Move through a program with step into, step over, execute till return, run to cursor and run, predict EIP, registers and flags after each step, and pick the right step for calls, APIs and loops.
prereqs: breakpoints, stack-instructions, flags-and-branches, calling-conventions
concepts: step-into, step-over, step-out, run-to-cursor, eip, esp, eflags, zf, call, ret, stack, windows-api, loop
tools: x32dbg
labs: lab-debugger-calls
---

## In short

- **Step into (F7)** runs one instruction. On a `call`, it enters the called function.
- **Step over (F8)** runs one instruction. On a `call`, it runs the whole function and stops after it.
- **Execute till return (Ctrl+F9)** runs until the current function reaches its `ret`. One more F8 returns to the caller.
- **Run (F9)** goes until a breakpoint, an exception or the end. **Run until selection (F4)** goes to the selected line. **Pause (F12)** stops a running program.
- Step over API calls, step into the sample's own interesting functions, and never single step a whole program.

## What it is

:::beginner
Stepping means moving through the program in small, controlled moves.

Think of watching a film frame by frame:

- **Step into** goes into every side scene.
- **Step over** skips a side scene but still lets it happen.
- **Step out** fast forwards to the end of the current scene.
- **Run** plays the film until your next bookmark (breakpoint).
:::

:::intermediate
x32dbg debug controls (default keys, verified against x64dbg's shortcut table):

| Key | Command | What happens |
|---|---|---|
| F7 | Step into | one instruction; follows `call` into the callee |
| F8 | Step over | one instruction; a `call` runs completely |
| Ctrl+F9 | Execute till return | runs until the current instruction is a `ret` |
| Alt+F9 | Run to user code | runs until execution is back in the program's own module |
| F4 | Run until selection | runs to the line you selected |
| F9 | Run | runs until breakpoint, exception or exit |
| F12 | Pause | stops a running program |
| Ctrl+F7 / Ctrl+F8 | Animate into / over | repeats F7 or F8 automatically; stop with F12 |
| Shift+F7 / Shift+F8 / Shift+F9 | Step into / over / run, passing exceptions | the program's own handler gets the exception |
| Ctrl+F2 | Restart | starts the program again |

All of these are also in the **Debug** menu, with their command line names (`sti`, `sto`, `rtr`, `rtu`, `run`).
:::

:::advanced
How the debugger implements each:

- **Step into**: sets the trap flag (TF, bit 8 of EFLAGS) and resumes. The CPU executes one instruction, then raises a single step exception (`0x80000004`). The debugger clears TF and shows the new state.
- **Step over**: for a `call` (and `rep` string instructions), places a temporary one shot breakpoint on the next instruction after it and runs. For other instructions it behaves like step into.
- **Execute till return**: steps over repeatedly until the next instruction is a `ret`, then stops **on** the `ret`, before it runs.
- **Run until selection**: one shot breakpoint at the selected address, then run.

Consequence: "step over" is not magic. If the called function never comes back to the next instruction, the temporary breakpoint is never reached, and the program just runs.
:::

## Why it exists

:::beginner
Some code you want to watch closely, line by line. Other code you trust and want to skip. Different steps give you both.
:::

:::intermediate
Rules of thumb:

| Situation | Use |
|---|---|
| `call` to a Windows API (`CreateFileW`, `strcmp`, `printf`) | F8 step over, then read `EAX` |
| `call` to a sample function you care about | F7 step into |
| you stepped into something boring by mistake | Ctrl+F9 then F8 |
| you are deep in a DLL and want your code back | Alt+F9 |
| a loop that runs 10 000 times | F4 on the first line after the loop, or a breakpoint there and F9 |
| you know where you want to be | breakpoint (F2) and F9 |
:::

:::advanced
Single stepping is slow (one exception round trip per instruction) and changes timing. Timing based anti-debug checks measure exactly that. For long stretches, use breakpoints and Run; for "what happens in this function", use step over at the top level and step into only the calls that matter. Trace into or over with a condition (Ctrl+Alt+F7, Ctrl+Alt+F8) is an option when you need to run until, say, `eax == 0`.
:::

## How it works: step into versus step over

::diagram[stack-frame]

:::beginner
Imagine this code is paused at the `call`:

```asm
00D11020  call    00D11100      ; check_code
00D11025  test    eax, eax
```

- **F7**: you jump into `check_code`. `EIP` becomes `00D11100`.
- **F8**: `check_code` runs completely. `EIP` becomes `00D11025`.
:::

:::intermediate
What changes on a `call` with F7:

- `ESP` goes down by 4.
- The return address `00D11025` is written at the new `[esp]`.
- `EIP` = `00D11100`.

What changes with F8:

- The whole function runs: its pushes, pops and `ret`.
- `EIP` = `00D11025`.
- `ESP` is back where it was before the call, plus any cleanup the function did with `ret N` (stdcall).
- `EAX` holds the return value.
- Other registers may have changed (`ECX`, `EDX` are not saved by convention).

x32dbg highlights registers that changed since the last stop in red.
:::

:::advanced
Calling conventions show up in `ESP` after a step over:

- **cdecl** callee (`ret`): after the step over, the arguments are still on the stack. The caller's next instruction is often `add esp, 8`.
- **stdcall** callee (`ret 8`): after the step over, `ESP` is 8 higher than before the pushes. No `add esp` follows.

Watching `ESP` before the argument pushes and after the step over tells you the convention without reading the callee.
:::

Trace the two cases yourself. Step through this and watch `ESP`, `EIP` and `EAX`:

```asm-run
; F7 into double_it, or treat it as one step (F8)
mov eax, 2
push eax            ; argument
call double_it      ; F7 enters, F8 runs it whole
add esp, 4          ; cdecl cleanup by the caller
mov ebx, eax        ; EBX = 4
hlt
double_it:
push ebp
mov ebp, esp
mov eax, [ebp+8]    ; the argument
add eax, eax
pop ebp
ret
```

:::intermediate
Expected values, starting from `ESP = 0x0019FF80`:

| After | ESP | Note |
|---|---|---|
| `push eax` | `0x0019FF7C` | `[0x0019FF7C] = 2` |
| `call` (F7) | `0x0019FF78` | return address stored |
| `push ebp` | `0x0019FF74` | |
| `mov eax, [ebp+8]` | `0x0019FF74` | `EBP + 8 = 0x0019FF7C`, the argument, `EAX = 2` |
| `add eax, eax` | | `EAX = 4` |
| `ret` | `0x0019FF7C` | back after the call |
| `add esp, 4` | `0x0019FF80` | balanced |
:::

## How it works: execute till return and run to user code

:::beginner
Sometimes you step into a function and realise it is not interesting. **Ctrl+F9** runs to the end of that function and stops on its `ret`. Press **F8** once to go back to the caller.
:::

:::intermediate
Two different "get me out" tools:

| Key | Stops where | Best for |
|---|---|---|
| Ctrl+F9 | on the `ret` of the **current** function | leaving one function |
| Alt+F9 | first instruction back in the **user** module | leaving a chain of system DLL calls |

Example: you pressed F7 on `call dword ptr [<&CreateFileW>]` and landed in `kernel32.dll`, which jumps into `kernelbase.dll`. Alt+F9 brings you back to the sample after the call, in one key.
:::

:::advanced
Execute till return can be fooled: if the function contains a nested `ret` in code you step over, or uses `jmp` to leave (tail call), or the function never reaches a `ret` because it calls `ExitProcess`. If Ctrl+F9 seems to run forever, press F12 and look where you are.
:::

## How it works: functions that never return

:::beginner
Some calls never come back:

- `ExitProcess`: the program ends.
- a function with an endless loop, such as a window message loop
- a function that waits forever for a network answer

If you step over one of these, the program just keeps running or ends.
:::

:::intermediate
Before pressing F8 on an unknown `call`, glance at the target:

- Is it `ExitProcess`, `ExitThread`, `TerminateProcess`? It will not return.
- Is it a long wait, such as `Sleep(600000)` or `WaitForSingleObject(h, INFINITE)`? Step over will take that long.
- Is it the main function of a GUI program (message loop)? It returns only when the window closes.

Put a breakpoint after the call, or on the code you expect to run next, before stepping over a suspicious one.
:::

:::advanced
Code can also return somewhere else on purpose: it can overwrite its own return address on the stack, or raise an exception that its handler resolves by continuing at another address. Step over then loses control. This is sometimes used deliberately against debuggers. If you suspect it, step into instead and watch the stack slot that holds the return address (hardware write breakpoint on it).
:::

## In memory and in the CPU

::diagram[eflags]

:::beginner
After each step, look at three things:

- `EIP`: where the next instruction is.
- the register that the instruction changed.
- the flags, if it was a `cmp` or `test`.
:::

:::intermediate
Flag effects to predict while stepping:

| Instruction | Example | Result |
|---|---|---|
| `cmp eax, ebx` | `EAX = 5`, `EBX = 5` | ZF = 1, CF = 0 |
| `cmp eax, ebx` | `EAX = 3`, `EBX = 5` | ZF = 0, CF = 1 (unsigned below), SF = 1 |
| `test eax, eax` | `EAX = 0` | ZF = 1 |
| `test eax, eax` | `EAX = 0x80000000` | ZF = 0, SF = 1 |
| `xor eax, eax` | any | `EAX = 0`, ZF = 1 |

Then the jump: `je`/`jz` jumps if ZF = 1, `jne`/`jnz` if ZF = 0, `jb` if CF = 1, `jl` if SF ≠ OF.
:::

:::advanced
x32dbg shows in the info box below the disassembly whether a conditional jump will be taken, and draws an arrow from the jump to its target. Use that to double check your flag reading. Remember the arrow reflects the **current** flags: if you change ZF in the register pane, the prediction updates.
:::

::widget[stack-lab]

## In code and in assembly

A typical decision you step through in a sample:

```asm
00D11040  call    00D11100          ; check_code(input)
00D11045  add     esp, 4
00D11048  test    eax, eax
00D1104A  je      short 00D11060    ; 0 -> wrong code
00D1104C  push    offset aWelcome   ; "Access granted"
00D11051  call    dword ptr [<&puts>]
...
00D11060  push    offset aDenied    ; "Wrong code"
```

:::beginner
Stop at `00D11040`. Press F8. Look at `EAX`. If it is 0, the program will say "Wrong code".
:::

:::intermediate
Step plan:

1. F8 over `call` → `EIP = 00D11045`, read `EAX`.
2. F8 over `add esp, 4` → `EIP = 00D11048`.
3. F8 over `test` → ZF set if `EAX = 0`.
4. Look at the jump prediction, F8 → `EIP = 00D11060` or `00D1104C`.
:::

:::advanced
If you want to know **why** `check_code` returned 0, restart (Ctrl+F2), run to `00D11040` again, and this time F7 into it. Do not try to rewind: the debugger cannot undo arbitrary execution. (Alt+U, Undo last instruction, can only reverse the most recent simple instruction.)
:::

## How to observe it

::widget[cpu-sim]

::widget[debugger]

:::beginner
Use the CPU simulator to practise predicting the registers after each step. Then use the debugger simulator to practise F7, F8 and Ctrl+F9 on calls.
:::

:::intermediate
Habit: before each F7 or F8, say out loud what you expect (`EIP`, the changed register, the flags). Then check. Mismatches are where you learn.
:::

:::advanced
Use the Call Stack tab (Alt+K) while stepping into nested calls. It shows the chain of return addresses, so you know how deep you are and which caller to return to.
:::

## Interpreting what you see

:::beginner
- `EIP` changed to a far away address after F7 on a `call`: you are in another function.
- `EIP` is just after the `call` after F8: the function finished.
:::

:::intermediate
| After this step | What it tells you |
|---|---|
| F8 on `call` and `EAX = 0xFFFFFFFF` | for many APIs, failure (`INVALID_HANDLE_VALUE`, `-1`) |
| F8 on `call` and the program ended | the call did not return, or a breakpoint was never reached |
| F7 and you are in `kernel32.dll` | you stepped into an API; use Alt+F9 |
| Ctrl+F9 stops on `ret 0Ch` | stdcall function with 3 arguments |
:::

:::advanced
If `EIP` lands in a memory region with no module name after a step into, the code is running from an allocated region: unpacked or injected code. Note the region in the Memory Map (Alt+M). This is often the most important moment of an unpacking session.
:::

## Common mistakes

:::mistake "I'll just press F7 until I find the password"
A real program executes millions of instructions. Find the interesting address statically, set a breakpoint, and Run.
:::

- Stepping into every API and getting lost in system DLLs.
- Stepping over a call that never returns and losing control.
- Forgetting that Ctrl+F9 stops on the `ret`, not after it.
- Stepping through a 10 000 iteration loop instead of using F4 after it.
- Not watching `ESP` and losing track of arguments.

:::exam Step discipline
F9 to a breakpoint. F8 through the function you are in. F7 only into the sample's own functions that matter. Ctrl+F9 then F8 to get out. Alt+F9 if lost in system code.
:::

## How it connects

- `breakpoints` gets you to the right place before stepping.
- `stack-instructions` and `calling-conventions` explain what `ESP` does on `push`, `call` and `ret`.
- `flags-and-branches` explains every conditional jump.
- `debugger-layout` explains where to see registers, flags and the stack.
- `debugging-workflow` combines stepping with a disassembler.

## You should now be able to

- Use F7, F8, Ctrl+F9, Alt+F9, F4, F9 and F12 correctly in x32dbg.
- Predict `EIP` after step into and step over on a `call`.
- Predict `ESP`, `EAX` and flags after short sequences.
- Recognise calls that never return and protect yourself with breakpoints.
- Tell cdecl from stdcall by watching `ESP` after a step over.
- Choose the fastest safe step for APIs, interesting functions and loops.
