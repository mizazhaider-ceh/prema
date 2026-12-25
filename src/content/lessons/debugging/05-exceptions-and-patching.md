---
id: exceptions-and-patching
title: Exceptions, live changes and patching
track: debugging
order: 5
minutes: 40
summary: Follow an exception from the CPU through first chance, the program's handlers and second chance, decide when to pass it on, change registers, flags, memory and instructions while debugging, and patch equal length bytes, knowing what patching can and cannot prove.
prereqs: breakpoints, stepping, flags-and-branches, instruction-encoding
concepts: exception, first-chance-exception, int3, eip, eflags, zf, jcc, jmp, nop, opcode, patching, anti-debugging
tools: x32dbg, hxd, ida-free
labs: lab-patch-jump, lab-debugger-password
---

## In short

- Breakpoints, single steps and crashes are all **exceptions**. Windows offers each one to the debugger first (**first chance**).
- If the debugger passes it on, the program's own handlers get a try. If nobody handles it, the debugger gets a **second chance**, and then the process is terminated.
- While paused you can change anything: registers, single flags such as ZF, `EIP`, memory and instructions.
- `NOP` is `0x90`, one byte. Inverting a short jump means changing `74` (`je`) to `75` (`jne`), or forcing it with `EB` (`jmp`). Patches must keep the same length.
- Patching shows you the other path. It does not reveal a secret that is computed from the correct input.

## What it is

:::beginner
An **exception** is the CPU saying "I cannot continue normally". Examples:

- the program hit a breakpoint byte (`INT3`)
- it read memory that does not exist
- it divided by zero

Without a debugger, an unhandled exception crashes the program. With a debugger, the debugger is told first and can decide what happens.

**Patching** means changing the program's bytes so it behaves differently, for example making a check always succeed.
:::

:::intermediate
Common exception codes:

| Code | Name | Typical cause |
|---|---|---|
| `0x80000003` | `EXCEPTION_BREAKPOINT` | `INT3` (`0xCC`) |
| `0x80000004` | `EXCEPTION_SINGLE_STEP` | trap flag, hardware breakpoint |
| `0x80000001` | `STATUS_GUARD_PAGE_VIOLATION` | guard page (memory breakpoint) |
| `0xC0000005` | `EXCEPTION_ACCESS_VIOLATION` | invalid read, write or execute |
| `0xC0000094` | `EXCEPTION_INT_DIVIDE_BY_ZERO` | `div` or `idiv` by 0 |
| `0xC000001D` | `EXCEPTION_ILLEGAL_INSTRUCTION` | invalid opcode, `UD2` |
| `0xC00000FD` | `EXCEPTION_STACK_OVERFLOW` | runaway recursion |
| `0xE06D7363` | Microsoft C++ exception | `throw` in C++ code |
:::

:::advanced
In the Windows debug API, the debugger answers an exception event with `ContinueDebugEvent` and one of two statuses:

- `DBG_CONTINUE` (`0x00010002`): "I handled it, continue at the current context". Used for the debugger's own breakpoints.
- `DBG_EXCEPTION_NOT_HANDLED` (`0x80010001`): "not mine, let the program's handlers run".

x64dbg maps these to Run (debugger decides by its settings), Run passing exceptions (Shift+F9) and Run swallowing the exception. Its **Options > Preferences > Exceptions** page holds a list of exception codes to ignore, that is, to pass to the program automatically.
:::

## Why it exists

:::beginner
Debuggers are built on exceptions. Every breakpoint you set is an exception the debugger expects. Understanding the chain tells you why the program sometimes stops where you did not set anything.
:::

:::intermediate
Malware uses exceptions on purpose:

- to hide control flow: the real code runs in an exception handler
- to detect debuggers: raise an exception and check whether the own handler ran; a debugger that swallows it changes the result
- to crash analysis tools or confuse them with many exceptions

Patching exists because sometimes you just need the program to go past an obstacle: a VM check, a debugger check, a licence prompt in a training sample.
:::

:::advanced
Patching is also how analysts **test** a hypothesis about a branch: "if this jump is not taken, does the program decrypt and show the flag?" Patching answers yes or no. But a correct answer to "what is the password?" usually needs the data at the compare, not a patched jump.
:::

## How it works: the exception chain

::diagram[exception-chain]

:::beginner
When an exception happens and a debugger is attached:

1. Windows stops the program and tells the debugger: **first chance**.
2. The debugger either handles it (its own breakpoint) or passes it on.
3. The program's own error handlers try to handle it.
4. If they cannot, Windows tells the debugger again: **second chance**.
5. If the debugger does not fix it, Windows ends the program.

Without a debugger, steps 1 and 4 are skipped. An unhandled exception shows the "program has stopped working" error.
:::

:::intermediate
Who handles what:

| Stage | Who | Result if handled |
|---|---|---|
| First chance | debugger | its own breakpoint: you see a stop |
| Vectored handlers | program (`AddVectoredExceptionHandler`) | execution continues where the handler says |
| SEH frames | program (`__try`/`__except`, C++ catch) | continues in the handler |
| Unhandled filter | program (`SetUnhandledExceptionFilter`) | last chance inside the program |
| Second chance | debugger | it shows you the crash before the process dies |
| None | Windows Error Reporting | process terminated |

In x32dbg the status bar says "First chance exception on 00D11234 (C0000005, EXCEPTION_ACCESS_VIOLATION)". F9 then follows your exception settings; Shift+F9 passes it to the program.
:::

:::advanced
32-bit SEH is a linked list on the stack. `fs:[0]` points to the most recent `EXCEPTION_REGISTRATION_RECORD`, each holding a pointer to the next record and the handler address. In a disassembler, the pattern looks like:

```asm
push    offset handler          ; handler address
push    large dword ptr fs:0    ; previous record
mov     large fs:0, esp         ; install the new record
```

x32dbg's SEH tab shows this chain for the current thread. If a sample installs a handler and then deliberately faults, set a breakpoint on the handler address and pass the exception: you land in the "hidden" code.

64-bit Windows uses table based exception handling (unwind info in `.pdata`) instead of a stack list, so there is no `fs:[0]` chain on x64.
:::

## How it works: changing registers, flags and EIP

:::beginner
When the program is paused, you can change the CPU's values:

- **Flags**: double click ZF in the register pane. 0 becomes 1. A `je` that was going to be skipped will now be taken.
- **Registers**: double click `EAX` and type a new value, such as 1.
- **EIP**: right click a line in the disassembly > **Set New Origin Here** (Ctrl+*). The program continues from that line.
:::

:::intermediate
Three ways to take the other branch of a check:

| Method | Where | Example |
|---|---|---|
| change the flag | before the jump | `test eax, eax` gave ZF = 1, toggle to 0, `je` not taken |
| change the value | before the compare | after `call check_code`, set `EAX = 1` |
| move `EIP` | at the jump | Set New Origin Here on the success line |

These live changes affect only this run. Nothing is written to the file.
:::

:::advanced
Moving `EIP` skips instructions, so the skipped ones do not change the stack or registers. If you skip a `push` or a `call` that the following code relies on (for example the cleanup `add esp, 8` after an argument push), the stack is off by some bytes and the program will crash later in confusing ways. Prefer changing a flag at a jump: it keeps all other state consistent.
:::

Practise the decision. Step through, watch ZF after the `cmp`, and predict the branch:

```asm-run
; code check: EAX holds the user's code, expected 0x1337
mov eax, 0x1234
cmp eax, 0x1337
jne wrong          ; ZF = 0 here, so the jump is taken
mov ebx, 1         ; success path
hlt
wrong:
mov ebx, 0         ; failure path
hlt
```

:::intermediate
In a debugger, stopped on the `jne` with ZF = 0, double click ZF to make it 1: the `jne` is not taken, and execution reaches `mov ebx, 1`. The code was still wrong. Only the decision changed.
:::

## How it works: patching instructions

::diagram[cfg-if]

:::beginner
You can also change the instruction bytes themselves.

- **NOP** (`0x90`) means "do nothing". Replacing an instruction with NOPs removes it.
- Changing a jump's opcode changes its condition.

Example: `74 0A` is "jump if equal, 10 bytes ahead". Change `74` to `75` and it becomes "jump if not equal".
:::

:::intermediate
Jump opcodes to know:

| Bytes | Instruction | Length |
|---|---|---|
| `74 xx` | `je` / `jz` short | 2 |
| `75 xx` | `jne` / `jnz` short | 2 |
| `EB xx` | `jmp` short | 2 |
| `0F 84 xx xx xx xx` | `je` near | 6 |
| `0F 85 xx xx xx xx` | `jne` near | 6 |
| `E9 xx xx xx xx` | `jmp` near | 5 |
| `90` | `nop` | 1 |

Common patches:

| Goal | Original | Patched |
|---|---|---|
| invert a short `je` | `74 0A` | `75 0A` |
| always take it | `74 0A` | `EB 0A` |
| never take it | `74 0A` | `90 90` |
| remove a 5 byte call | `E8 xx xx xx xx` | `90 90 90 90 90` |
| invert a near `jne` | `0F 85 rel32` | `0F 84 rel32` |

In x32dbg:

- select the instruction, press **Space** to assemble a new one (keep "Fill with NOPs" ticked so a shorter instruction is padded)
- or **Ctrl+E** to edit the bytes directly
- or select bytes and **Ctrl+9** to fill them with NOPs
:::

:::advanced
**Equal length** matters because instructions are packed one after another. If a 2 byte jump becomes a 5 byte jump, the extra 3 bytes overwrite the start of the next instruction and the CPU decodes garbage. Always replace with the same total length, padding with `90`.

Making a near conditional jump unconditional: `0F 84 rel32` (6 bytes) at address A jumps to `A + 6 + rel32`. A near `jmp` is `E9 rel32` (5 bytes). Two equal length options:

- `90 E9 rel32`: the NOP at A, the `jmp` at `A+1` ends at `A+6`, so the same `rel32` still reaches `A + 6 + rel32`.
- `E9 (rel32+1) 90`: the `jmp` at A ends at `A+5`, so the displacement must grow by 1.

The assembler in x32dbg computes this for you when you type `jmp 00D11080`, but knowing it lets you check the bytes.

A `call` replaced by NOPs also removes its effects on `EAX` and the stack. If the caller then uses `EAX` or does `add esp, 8`, you may need to adjust: for example patch to `mov eax, 1` padded with NOPs (`B8 01 00 00 00` is exactly 5 bytes, a perfect replacement for a 5 byte `call`).
:::

::widget[patch-lab]

## How it works: saving a patched file

:::beginner
Changes in the debugger are only in memory. When the program closes, they are gone. To keep them, you save a new file.
:::

:::intermediate
In x32dbg:

1. Make the patches in the disassembly or dump.
2. Open the Patches window (**Ctrl+P**).
3. Check the list of changed bytes.
4. Click **Patch File** and save under a new name, such as `trainer01_patched.exe`.

You can also patch a file directly with a hex editor such as HxD: convert the address to a file offset first (`rva-va-offsets`), then change the bytes.
:::

:::advanced
Saved patches must make sense for the file on disk:

- Patches inside relocated absolute addresses are tricky: the bytes in memory include the ASLR delta, the bytes on disk do not. x64dbg's patch export handles normal code patches, but check the result in a disassembler.
- Patching changes the hash. Record both hashes and say in the report which file was run.
- Digital signatures become invalid after patching.
- Some samples verify their own checksum on disk or in memory and refuse to run patched.
:::

## In memory and in the CPU

:::beginner
A patch in the debugger writes into the program's memory. A patch saved to file changes the file on disk. They are not the same until you save.
:::

:::intermediate
Writing to code in memory works even though `.text` is not writable, because the debugger uses `WriteProcessMemory`, which temporarily changes the page protection. The program itself still cannot write there.
:::

:::advanced
Instruction caches and prefetch are not a practical problem for debugger patches on x86: debuggers call `FlushInstructionCache` after writing code, and x86 CPUs keep self modifying code coherent anyway. A patch takes effect the next time `EIP` reaches it.
:::

## In code and in assembly

Why patching does not reveal the secret. A harmless training check:

```asm
; trainer01.exe: the flag is decrypted with the user's code
00D11040  call    read_code             ; EAX = code typed by user
00D11045  mov     esi, eax
00D11047  cmp     esi, 1337h
00D1104D  jne     short wrong           ; 75 xx
00D1104F  push    esi                   ; key = the code itself
00D11050  push    offset enc_flag
00D11055  call    decrypt_flag          ; XOR with bytes of the key
00D1105A  call    print_flag
```

:::beginner
If you patch the `jne` so it is never taken, the program goes to `decrypt_flag` with the **wrong** code. The flag comes out as garbage.
:::

:::intermediate
The success path uses the input as a key. A patch skips the test but cannot supply the right key. The correct approach: break at `00D11047`, read the constant `0x1337` (decimal 4919), restart, and type the right code. Then the real flag appears.
:::

:::advanced
Training samples and real malware both do this: configuration decrypted with a key derived from a command line argument, a date or a server reply. Patching a check proves the branch exists; it does not give you the data. When the success path depends on the input, extract the expected input at the compare instead (see `debugging-workflow`).
:::

## How to observe it

::widget[debugger]

:::beginner
In the simulator, stop at a jump, toggle ZF, and see which line runs next.
:::

:::intermediate
Exception practice:

1. Note the exception code and address in the status bar.
2. Check the Memory Map: was the address valid?
3. Check the SEH tab: does the program have a handler?
4. Pass it (Shift+F9) and see where execution continues.
:::

:::advanced
Use the Log to count exceptions. Dozens of `0xC0000005` exceptions handled by the program in a row are an anti-debug or obfuscation pattern. Add the code to the ignore list in Preferences > Exceptions so x32dbg passes them automatically, and set a breakpoint on the handler instead.
:::

## Interpreting what you see

:::beginner
- A stop you did not set is usually an exception from the program.
- An access violation at a strange address after your patch probably means the patch length was wrong.
:::

:::intermediate
| Observation | Likely meaning |
|---|---|
| first chance `0xC0000005`, program has an SEH handler | maybe intentional, pass it |
| `0x80000003` at an address with no breakpoint of yours | the program's own `INT3`, often anti-debug |
| crash right after your patch | instruction boundaries broken |
| patched program prints a garbled flag | flag depends on the correct input |
:::

:::advanced
A second chance exception means nothing in the program handled it. Before letting it die, inspect: registers, the faulting instruction, the stack. This is the moment to understand a crash (for example a sample that crashes only in the VM because of an unexpected environment value).
:::

## Common mistakes

:::mistake "I patched the jump, so I found the flag"
You found the success path. If the output depends on the input, the flag is still unknown.
:::

- Changing a 2 byte jump into a 5 byte jump without padding correctly.
- Forgetting to save patches to a file and losing them on restart.
- Moving `EIP` past a `push` and corrupting the stack.
- Swallowing an exception the program needs for its normal flow.
- Patching the original sample instead of saving a new file.

:::exam Flip, do not rewrite
To explore a branch: toggle ZF at the jump. To make a permanent bypass in a copy: change `74` to `75` or `EB`, or fill with `90`. Always keep the length. Then still extract the real input from the compare.
:::

## How it connects

- `breakpoints` explains the exceptions breakpoints use.
- `instruction-encoding` explains opcodes and lengths.
- `flags-and-branches` explains which flags each jump tests.
- `anti-analysis` explains exception based debugger checks.
- `debugging-workflow` shows how to extract the real input.

## You should now be able to

- Describe the path of an exception from the CPU through first chance, program handlers and second chance.
- Decide when to pass an exception to the program and how to do it in x32dbg.
- Change a flag, a register and `EIP` safely while paused.
- Patch a jump or a call with equal length bytes and save the patched file.
- Compute the bytes for making a near conditional jump unconditional.
- Explain why a patch can show the success path without revealing the real code or flag.
