---
id: debugging-workflow
title: A complete debugging workflow
track: debugging
order: 6
minutes: 45
summary: Combine a disassembler and x32dbg to answer a concrete question, find the compare, rebase, break, read the arguments on the stack and the buffers in the dump, read return values in EAX, and avoid the classic debugging traps.
prereqs: debugger-layout, exceptions-and-patching, disassembler-workflow, calling-conventions
concepts: debugger, disassembler, breakpoint, aslr, rebase, rva, stack, stdcall, cdecl, calling-convention, eax, cross-reference, strings, windows-api
tools: x32dbg, ida-free, ghidra, die, pestudio
labs: lab-debugger-password, lab-debugger-calls
---

## In short

- Start with a question ("what code does it expect?"), not with F7.
- Find the place in IDA or Ghidra: a string, an import or a compare. Note its address.
- Rebase the address (module base + RVA), set a breakpoint, run, and give the program the input it needs.
- At the breakpoint, read the arguments: before a `call` they start at `[esp]`; at the first instruction of the called function they start at `[esp+4]`. Follow pointers in the dump. After the call, read `EAX`.
- Avoid the traps: breaking in ntdll, forgetting ASLR, single stepping everything, getting lost in details, forgetting that the program needs input or arguments.

## What it is

:::beginner
The debugger is powerful but slow if you wander. The disassembler is a map. Use the map to find the treasure, then use the debugger to dig exactly there.

Workflow in one line: **find in IDA, stop in x32dbg, read the values.**
:::

:::intermediate
The loop:

1. **Question**: what do I need to know?
2. **Locate** statically: strings, imports, cross references, the compare.
3. **Rebase** the address to this run.
4. **Break** there (F2, or `bp` in the command bar).
5. **Run** (F9) and provide input.
6. **Read** registers, stack and dump.
7. **Answer** the question, or refine it and repeat.
:::

:::advanced
Pick the cheapest observation point. A password check can be watched at four points: the input read (`ReadConsoleA`, `fgets`), the transformation of the input, the compare call (`strcmp`, `memcmp`, a byte loop), or the branch after it. The compare is usually best: both values are live in registers or on the stack, side by side, at one address.
:::

## Why it exists

:::beginner
Without a plan, a debugging session becomes thousands of F7 presses. With a plan, it is a few minutes.
:::

:::intermediate
What each tool is good at:

| Need | Disassembler | Debugger |
|---|---|---|
| overview of functions and flow | strong | weak |
| names of APIs and strings | strong | ok |
| values computed at runtime | weak | strong |
| decrypted strings | slow (reverse the decoder) | fast (break after it) |
| indirect call targets | weak | strong (read the register) |
:::

:::advanced
In real malware the same workflow finds a decrypted C2 configuration, a dropped file's name built from a hash, or the API resolved by hash at runtime: locate the routine statically, break after it, read the output.
:::

## How it works: the example program

A harmless training program, `trainer01.exe`. It builds the expected activation code at runtime, so the code is not in the strings, and compares it with what you type.

```c-run
#include <stdio.h>
#include <string.h>

/* trainer01: the expected code is stored XOR-encoded with 0x41 */
void build_code(char *out) {
    const unsigned char enc[] = {0x0C, 0x08, 0x09, 0x3A, 0x32, 0x35, 0x75, 0x22,
                                 0x2A, 0x1E, 0x37, 0x70, 0x72, 0x36, 0x3C};
    int i;
    for (i = 0; i < 15; i++) {
        out[i] = (char)(enc[i] ^ 0x41);
    }
    out[15] = 0;
}

int main(void) {
    char expected[32];
    const char *typed = "MIH{try1}";   /* what the user typed */
    build_code(expected);
    if (strcmp(typed, expected) == 0) {
        puts("Access granted");
    } else {
        puts("Wrong code");
    }
    return 0;
}
```

:::beginner
Run it. It prints "Wrong code". The right code never appears as plain text in the file, because it is stored scrambled. In memory, after `build_code` runs, it is plain text. That is exactly where the debugger helps.
:::

:::intermediate
Statically, `strings` on the EXE finds "Access granted" and "Wrong code" but not the code. The encoded bytes look random. You could decode them by hand (XOR each with `0x41`), but in a bigger program the decoder may be much harder. The debugger approach does not care how hard the decoder is.
:::

## How it works: step by step with x32dbg

::diagram[aslr-rebase]

:::beginner
**Step 1: find the compare in IDA.** Search the strings for "Access granted", jump to where it is used, and look just above it for the compare.

**Step 2: note the address.** IDA shows `0x00401298` for the `call _strcmp`.

**Step 3: rebase.** In x32dbg the Symbols tab shows `trainer01.exe` at `0x00D10000`. The address becomes `0x00D11298`.

**Step 4: break and run.** Ctrl+G, `00D11298`, F2, F9. Type any code in the program's console window, for example `MIH{try1}`.

**Step 5: read.** The debugger stops at the `call`. Look at the stack: the two strings being compared are right there.
:::

:::intermediate
The IDA listing (preferred base `0x00400000`):

```asm
00401290  lea     eax, [ebp-40h]      ; expected (built by build_code)
00401293  push    eax                 ; Str2
00401294  lea     ecx, [ebp-20h]      ; typed
00401297  push    ecx                 ; Str1
00401298  call    _strcmp
0040129D  add     esp, 8              ; cdecl cleanup
004012A0  test    eax, eax
004012A2  jnz     short loc_4012B6    ; not equal -> "Wrong code"
004012A4  push    offset aAccessGranted
```

Rebase: RVA = `0x00401298 - 0x00400000` = `0x1298`; new address = `0x00D10000 + 0x1298` = `0x00D11298`.

At the breakpoint (the `call` has **not** run yet, so no return address is pushed):

```text
Stack pane
0019FED0  0019FEF8  "MIH{try1}"              <- ESP   [esp]   = Str1 (typed)
0019FED4  0019FED8  "MIH{st4ck_v13w}"                 [esp+4] = Str2 (expected)
0019FED8  7B48494D
...
Registers
EBP 0019FF18    (ebp-20h = 0019FEF8, ebp-40h = 0019FED8)
```

Right click the value at `[esp+4]` > Follow in Dump:

```hex
0019FED8  4D 49 48 7B 73 74 34 63 6B 5F 76 31 33 77 7D 00  MIH{st4ck_v13w}.
```

The expected code is `MIH{st4ck_v13w}`. Press F8 to step over the call: `EAX` is non zero because the strings differ. Restart (Ctrl+F2), type the right code, and the program prints "Access granted".
:::

:::advanced
Checks that keep you honest:

- `EBP - 0x20 = 0x0019FF18 - 0x20 = 0x0019FEF8` and `EBP - 0x40 = 0x0019FED8` match the pointers on the stack. If they do not, you are in a different frame than you think.
- `push` order: the last pushed argument is the first parameter. `Str1` was pushed last, so it is at `[esp]`.
- `strcmp` returns 0 for equal, a negative or positive value otherwise. Do not test for 1.
- `add esp, 8` after the call shows cdecl: the caller removes two 4 byte arguments.

If the compare is inlined (no `call strcmp`, just a byte loop), break at the loop start and read the two pointers in `ESI` and `EDI` or similar registers, as in the trace below.
:::

## How it works: an inline byte compare

Many programs compare byte by byte instead of calling `strcmp`. Trace it:

```asm-run
; inline compare: ESI = typed, EDI = expected
lea esi, [typed]
lea edi, [secret]
xor eax, eax
xor ebx, ebx
next:
mov al, [esi]
mov bl, [edi]
cmp al, bl
jne fail
test al, al
jz ok
inc esi
inc edi
jmp next
fail:
mov eax, 0
hlt
ok:
mov eax, 1
hlt
section .data
typed  db "MIH{dyn}", 0
secret db "MIH{dbg}", 0
```

:::beginner
The loop reads one letter from each string and compares them. The first five letters match (`MIH{d`). At the sixth letter, `y` and `b` differ, and it jumps to `fail`.
:::

:::intermediate
In a debugger, the fastest read is: break at the loop start, Follow `EDI` in Dump, read the whole expected string at once. No need to step through the loop.
:::

:::advanced
If the expected bytes are computed one at a time inside the loop (for example `mov bl, [edi]` followed by `xor bl, 41h`), the plain text never exists in memory as a whole. Then use a conditional breakpoint or log on the `cmp` with `bl` printed per iteration, or set a breakpoint on the `cmp` and read `BL` at each hit while you keep the typed characters correct.
:::

## How it works: reading API arguments

::diagram[calling-convention]

:::beginner
Windows API functions get their arguments on the stack. Set a breakpoint on the API, run, and read the stack.
:::

:::intermediate
Where the arguments are depends on **where** you stopped:

| Stopped at | `[esp]` | `[esp+4]` | `[esp+8]` |
|---|---|---|---|
| the `call` instruction in the sample | 1st argument | 2nd argument | 3rd argument |
| the first instruction of the API (`bp CreateFileW`) | return address | 1st argument | 2nd argument |

Example: `bp CreateFileW`, F9, the program stops inside the API:

```text
0019FE60  00D11355   return to trainer01.00D11355             <- ESP
0019FE64  0019FE90   L"C:\\Users\\lab\\AppData\\Local\\Temp\\mih_notes.txt"   lpFileName
0019FE68  40000000   dwDesiredAccess = GENERIC_WRITE
0019FE6C  00000000   dwShareMode
0019FE70  00000000   lpSecurityAttributes
0019FE74  00000002   dwCreationDisposition = CREATE_ALWAYS
0019FE78  00000080   dwFlagsAndAttributes = FILE_ATTRIBUTE_NORMAL
0019FE7C  00000000   hTemplateFile
```

Then Ctrl+F9 (stop on the API's `ret`) and F8 (back in the sample), or Alt+F9 directly. `EAX` now holds the handle, or `0xFFFFFFFF` (`INVALID_HANDLE_VALUE`) on failure.
:::

:::advanced
Useful constants while reading stacks:

| Argument | Values |
|---|---|
| `dwDesiredAccess` | `0x80000000` GENERIC_READ, `0x40000000` GENERIC_WRITE |
| `dwCreationDisposition` | 1 CREATE_NEW, 2 CREATE_ALWAYS, 3 OPEN_EXISTING, 4 OPEN_ALWAYS, 5 TRUNCATE_EXISTING |
| `RegSetValueExW` `dwType` | 1 REG_SZ, 3 REG_BINARY, 4 REG_DWORD |

Windows APIs are stdcall: they end with `ret N` (`ret 1Ch` for `CreateFileW`, 7 arguments × 4 bytes) and the caller does no `add esp`. C runtime functions such as `strcmp` are cdecl. On x64, the first four arguments are in `RCX`, `RDX`, `R8`, `R9`, not on the stack, with 32 bytes of shadow space reserved above the return address.
:::

## How it works: following a buffer

:::beginner
Many functions fill a buffer: they get a pointer and write data there. To see the data, follow the pointer in the dump **after** the function returns.
:::

:::intermediate
Example: `ReadFile(hFile, lpBuffer, nBytes, lpRead, NULL)`.

1. Break at the `call ReadFile` in the sample.
2. `[esp+4]` is `lpBuffer`. Right click > Follow in Dump. It is empty or old data.
3. F8 over the call.
4. The dump now shows the bytes read. `EAX` is non zero on success; `[lpRead]` holds the count.
:::

:::advanced
To find **who** decodes a buffer later, set a hardware write breakpoint (size 4) on its first DWORD (`bph addr,w,4`), then F9. The debugger stops right after the instruction that wrote it, inside the decoder. One instruction back is the write. That is usually faster than reading the decoder statically.
:::

## In memory and in the CPU

::diagram[stack-frame]

:::beginner
Local variables like `typed` and `expected` live on the stack, below `EBP`. That is why their addresses start with `0019F...` in this run.
:::

:::intermediate
Return values come back in `EAX` (and `EDX:EAX` for 64-bit values on x86). Read `EAX` immediately after stepping over a call, before the next instruction overwrites it.
:::

:::advanced
Stack addresses differ between runs because of stack randomisation, and between threads. Never hard code a stack address from one run in your notes as "the" address. Record it as `[ebp-40h]` in function `main`, which is stable.
:::

## In code and in assembly

Indirect calls and runtime resolved APIs, the debugger way:

```asm
00D11400  push    offset aWinexecEnc    ; encrypted name
00D11405  call    decode_name           ; EAX = pointer to "WinExec"
00D1140A  push    eax
00D1140B  push    [ebp+hKernel32]
00D1140E  call    dword ptr [<&GetProcAddress>]
00D11414  call    eax                   ; target unknown statically
```

:::beginner
Break at `00D11414`. `EAX` holds the address of the function about to be called. The register pane shows its name next to the value, such as `kernel32.WinExec`.
:::

:::intermediate
Break at `00D1140A` instead to read the decoded name: `EAX` points to the plain string. Follow in Dump. One breakpoint gives you the API name the static analysis could not see.
:::

:::advanced
For a hash based resolver, break on the return of the resolver function and log `EAX` with a conditional breakpoint whose break condition is `0`. Each hit logs one resolved API, building the hidden import table for you without stopping.
:::

## How to observe it

::widget[debugger]

::widget[stack-lab]

:::beginner
In the simulator, follow the guided password scenario: find the compare, set the breakpoint, read the stack.
:::

:::intermediate
Session notes template:

```text
Sample: trainer01.exe  SHA-256: ...
Base this run: 00D10000
Q1: expected code?
  IDA 00401298 call strcmp -> x32dbg 00D11298
  [esp+4] -> "MIH{st4ck_v13w}"   verified: Access granted
```
:::

:::advanced
Restarting (Ctrl+F2) keeps your breakpoints but ASLR may move the module. x64dbg stores breakpoints relative to the module, so they follow it, but addresses you noted by hand do not. Re-read the base after every restart.
:::

## Interpreting what you see

:::beginner
- Two strings next to each other on the stack at a compare: one is yours, one is the answer.
- `EAX = 0` after `strcmp`: they were equal.
:::

:::intermediate
| What you read | Meaning |
|---|---|
| `[esp]` and `[esp+4]` both point to strings before `call strcmp` | the two compared strings |
| `cmp eax, 1337h` with `EAX` = your input as a number | the expected number is `0x1337` = 4919 |
| `EAX = 0xFFFFFFFF` after `CreateFileW` | the file could not be opened or created |
| `EAX = 1` after `IsDebuggerPresent` | a debugger was detected; set `EAX` to 0 to follow the normal path |
:::

:::advanced
Verify every answer by running the program normally with it. A value read at the compare can still be transformed before use (for example the input is upper cased first). Only the program's own success message proves the answer.
:::

## Common mistakes

:::mistake Breaking inside ntdll
Pressing F7 from the system breakpoint lands you in loader internals for thousands of instructions. Run to the entry point or straight to your breakpoint in the sample module.
:::

- **Getting lost in details**: reversing the XOR decoder line by line when one breakpoint after it gives the result.
- **Single stepping everything**: use breakpoints and F9, step only near the answer.
- **Forgetting ASLR**: a breakpoint at the IDA address never hits.
- **Forgetting arguments**: reading `[esp+4]` at the `call` instead of `[esp]`, or the other way round inside the API.
- **Forgetting input**: the program waits in its console window for you to type; or it needs a command line argument (Debug > Change Command Line, then restart).
- **Trusting one read**: not verifying the answer with a clean run.

:::exam The five minute password routine
Strings → xref → find the compare → note the IDA address → base + RVA → F2 → F9 → type anything → read `[esp]`, `[esp+4]` or the compare registers → Follow in Dump → restart and verify.
:::

## How it connects

- `disassembler-workflow` explains finding strings, cross references and functions in IDA and Ghidra.
- `calling-conventions` explains cdecl, stdcall and x64 argument passing.
- `debugger-layout` explains the panes and rebasing.
- `breakpoints` explains API, hardware and conditional breakpoints used here.
- `exceptions-and-patching` explains why reading beats patching for secrets.
- `behavioral-evidence` explains how to report what you found.

## You should now be able to

- Turn an analysis question into a breakpoint location using a disassembler.
- Rebase the address, set the breakpoint and provide the program's input.
- Read compared strings and numbers at a `strcmp` call or a `cmp` instruction.
- Read API arguments correctly both at the `call` and at the API's first instruction.
- Follow buffers in the dump and find their writer with a hardware breakpoint.
- Read return values in `EAX` and verify an answer with a clean run.
- Recognise and avoid the common debugging mistakes.
