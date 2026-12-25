---
id: debugger-layout
title: Reading the debugger layout
track: debugging
order: 4
minutes: 40
summary: Find your way around x32dbg's CPU view, memory map, call stack, breakpoints, threads, handles and symbols, read the stack pane and the dump correctly, and rebase disassembler addresses after ASLR.
prereqs: debugger-fundamentals, stepping, aslr-dep-relocations, rva-va-offsets
concepts: debugger, register, eip, esp, ebp, eflags, stack, stack-frame, endianness, memory-map, call-stack, aslr, image-base, rva, va, rebase
tools: x32dbg, ida-free, ghidra
labs: lab-debugger-password
---

## In short

- The **CPU** tab has four panes: disassembly (top left), registers and flags (top right), dump (bottom left) and stack (bottom right), plus a command bar.
- Other tabs: Log, Breakpoints, Memory Map, Call Stack, Threads, Handles, Symbols, References, each one keypress away.
- The stack pane shows the current `ESP` at the top; return addresses are marked "return to ...". `EBP` marks the current frame.
- The dump shows bytes in memory order. On x86, a DWORD `0x12345678` is stored as `78 56 34 12`.
- ASLR moves modules. Rebase every address from IDA or Ghidra: new address = module base in this run + RVA.

## What it is

::diagram[debugger-panes]

:::beginner
The debugger window is a dashboard. Each part answers one question:

- **Disassembly**: which instruction comes next?
- **Registers**: what is in the CPU right now?
- **Dump**: what bytes are in memory here?
- **Stack**: what is on the stack, and where will functions return?

You look at all four after every stop.
:::

:::intermediate
x32dbg CPU tab layout:

| Pane | Position | Content |
|---|---|---|
| Disassembly | top left | address, bytes, instruction, comments; `EIP` line highlighted; jump arrows |
| Info box | under the disassembly | values of the operands of the selected instruction, jump taken or not |
| Registers | top right | `EAX` ... `EDI`, `EBP`, `ESP`, `EIP`, `EFLAGS` and single flags (ZF, CF, SF, OF...), segment and FPU registers |
| Dump | bottom left | memory as hex and ASCII, five dump tabs |
| Stack | bottom right | one DWORD per line from `ESP` upward, with comments |
| Command bar | bottom | type commands like `bp` and `bph`, or an expression to evaluate |
| Status bar | very bottom | Paused or Running, and the last event |

Tabs and default keys:

| Tab | Key |
|---|---|
| CPU | Alt+C |
| Log | Alt+L |
| Notes | Alt+N |
| Breakpoints | Alt+B |
| Memory Map | Alt+M |
| Call Stack | Alt+K |
| Threads | Alt+T |
| Symbols (modules) | Alt+E |
| References | Alt+R |
| Handles | tab only, no default key |
| Patches | Ctrl+P |
:::

:::advanced
The title bar shows the process, its PID, and the module and thread of the current `EIP`, for example `Module: trainer01.exe` and `Thread: Main Thread 1A30`. Check it after every stop: the module tells you whether you are in the sample or in system code, and the thread tells you which stack you are looking at. Every thread has its own registers and stack; the panes always show the **current** thread's.
:::

## Why it exists

:::beginner
A debugger shows a lot at once. Knowing where each fact lives saves you minutes at every stop.
:::

:::intermediate
Typical questions and where to look:

| Question | Where |
|---|---|
| What does this function return? | `EAX` in registers, after F8 |
| What string does this pointer point to? | right click the register > Follow in Dump |
| What arguments did the API get? | stack pane at the API's first instruction |
| Where will this function return to? | stack pane, line "return to ..." |
| Is this address code, data or heap? | Memory Map |
| Where is the sample loaded this time? | Symbols tab, base column, or Memory Map |
| How did I get here? | Call Stack tab |
:::

:::advanced
Being fluent with panes is what makes debugging faster than static analysis. In IDA you infer that `[ebp+var_10]` is a pointer to a buffer of 32 bytes; in the debugger you double click `EBP` in the stack pane, see the slot, follow it in the dump and read the buffer, in three seconds.
:::

## How it works: registers and flags

:::beginner
- `EIP` is the address of the **next** instruction. It is not something you set by hand normally.
- `ESP` points to the top of the stack.
- `EBP` usually marks the start of the current function's frame.
- `EAX` holds return values.
:::

:::intermediate
Reading the register pane:

- Registers changed since the last stop are highlighted.
- A register that points into a module shows a hint, such as `trainer01.00D14000` or the string it points to.
- Double click a value to edit it. Double click a flag (ZF, CF...) to toggle it.
- Right click > Follow in Dump / Follow in Disassembler.
:::

:::advanced
`EFLAGS` is one 32-bit register. The single flags shown are its bits: CF bit 0, PF bit 2, AF bit 4, ZF bit 6, SF bit 7, TF bit 8, IF bit 9, DF bit 10, OF bit 11. `EFLAGS = 0x00000246` therefore means IF, ZF and PF set (`0x200 + 0x40 + 0x4 + 0x2`, where bit 1 is always 1). Being able to decode it helps when a log or a tool shows only the hex value.
:::

## How it works: the stack pane

::diagram[stack-frame]

:::beginner
The stack pane is a list of 4 byte slots. The top line is where `ESP` points. Lower lines are higher addresses: older data.

Look for lines with a comment like **"return to trainer01.00D11045"**. That slot holds a return address: where a function will go back to when it finishes.
:::

:::intermediate
Example, stopped at the first instruction of `check_code`, right after the `call`:

```text
Address   Value     Comment
0019FF2C  00D11045  return to trainer01.00D11045 from trainer01.00D11100   <- ESP
0019FF30  0019FF50  ASCII "MIH{try1}"                                     first argument
0019FF34  00000010
0019FF38  0019FF70
...
0019FF50  7B48494D
```

- `[esp]` = `00D11045`: the return address.
- `[esp+4]` = `0019FF50`: the first argument, a pointer to the typed text.

After `push ebp` / `mov ebp, esp` in the function prologue, the layout relative to `EBP` is:

| Address | Content |
|---|---|
| `[ebp+0Ch]` | second argument |
| `[ebp+8]` | first argument |
| `[ebp+4]` | return address |
| `[ebp]` | saved old `EBP` (the caller's frame) |
| `[ebp-4]`, `[ebp-8]`... | local variables |
:::

:::advanced
Walking frames by hand: `[ebp]` holds the caller's `EBP`, and `[that + 4]` holds the caller's return address, and so on. That is how the Call Stack tab is built when frames use `EBP`. Optimised code that does not keep `EBP` as a frame pointer breaks the chain; then x32dbg uses heuristics and symbol information, and the call stack can be wrong. Cross check suspicious entries in the stack pane by looking for "return to" comments.

Pane tricks: right click > Follow ESP / Follow EBP. Double click an address in the stack pane to show offsets relative to it (`$+4`, `$+8`), handy for reading `[esp+N]` arguments.
:::

## How it works: the dump and endianness

:::beginner
The dump shows memory one byte at a time, from left to right. Text strings read naturally: `M I H {` is `4D 49 48 7B`.

But numbers bigger than one byte are stored **backwards**, smallest byte first. This is called **little endian**.
:::

::diagram[endianness]

:::intermediate
| What | Value | Bytes in the dump |
|---|---|---|
| DWORD | `0x12345678` | `78 56 34 12` |
| pointer | `0x00D14000` | `00 40 D1 00` |
| ASCII string `"MIH{"` | text | `4D 49 48 7B` |
| UTF-16LE string `"MI"` | text | `4D 00 49 00` |
| the same 4 bytes `4D 49 48 7B` read as a DWORD | `0x7B48494D` | |

Rules of thumb:

- Strings and code bytes: read left to right.
- Numbers and pointers: reverse the bytes of each value.

x32dbg's dump can show bytes as hex (Ctrl+H in the dump), text, integers or addresses. The address view (Ctrl+A in the dump) shows DWORDs already reversed and annotated.
:::

:::advanced
Code is also just bytes in instruction order. `push 0x00D14000` is `68 00 40 D1 00`: the opcode `68` then the immediate in little endian. When you search memory for a pointer value (Ctrl+B pattern search), search for the reversed bytes.

The difference between "code" and "data" is how the CPU uses the bytes, not the bytes themselves. If the dump shows `55 8B EC`, that is `push ebp; mov ebp, esp` when executed, or the DWORD `0x??EC8B55` when read as data.
:::

::widget[endianness-lab]

## How it works: memory map, call stack, threads, handles, symbols

:::beginner
- **Memory Map** (Alt+M): the list of all memory regions of the process.
- **Call Stack** (Alt+K): the chain of functions that led here.
- **Symbols** (Alt+E): the list of loaded modules and their functions.
:::

:::intermediate
**Memory Map** columns: Address, Size, Info (module and section names such as `trainer01.exe` `.text`), Type and Protection.

- Type `IMG`: part of a loaded image (EXE or DLL).
- Type `MAP`: a mapped file or shared section.
- Type `PRV`: private memory, such as heaps, stacks and `VirtualAlloc` regions.
- Protection letters: E (execute), R (read), W (write), C (copy on write), G (guard).

A `PRV` region with execute permission is a classic place for unpacked or injected code.

**Symbols** tab: left side lists modules with **base addresses**; right side lists exports and imports of the selected module. This is where you read the base for rebasing.

**Threads** (Alt+T): each thread with its ID, entry address and state. Double click to switch.

**Handles** tab: the process's open handles (files, keys, events, mutexes), like Process Explorer's handle view.

**Breakpoints** (Alt+B): every breakpoint with type, address, state and hit count.

**Log** (Alt+L): DLL loads with bases, breakpoint hits, exceptions.
:::

:::advanced
The Memory Map is the truth about layout. The section entries of an image show their real protections after loading: `.text` as `ER---`, `.rdata` read only, `.data` read and write. An image region that becomes writable and executable during the run (for example `.text` changed to `ERW--`) suggests self modifying code or an unpacker writing into its own image. A new `PRV` `ERW` region of a few hundred KB followed by `EIP` landing there is the unpacking moment.
:::

## How it works: ASLR and rebasing

::diagram[aslr-rebase]

:::beginner
IDA and Ghidra usually show the program at its **preferred** address, often starting at `0x00400000`. Windows may load it somewhere else, such as `0x00D10000`. This is **ASLR**: a security feature that moves programs around so attackers cannot predict addresses.

So an address you copy from IDA may be wrong in the debugger. You must **rebase** it.
:::

:::intermediate
Formula:

```text
RVA         = address in IDA - preferred base
new address = module base in this run + RVA
```

Worked example:

- IDA shows the compare at `0x0040127A`. Preferred base `0x00400000`. RVA = `0x127A`.
- x32dbg Symbols tab: `trainer01.exe` base `0x00D10000`.
- New address = `0x00D10000 + 0x127A` = `0x00D1127A`.
- In x32dbg: Ctrl+G, type `00D1127A`, Enter, F2.

You can also make the disassembler match the debugger instead:

- IDA: Edit > Segments > Rebase program, enter the new base.
- Ghidra: Window > Memory Map, then the Set Image Base button.
:::

:::advanced
How ASLR works with the PE file:

- The linker flag `/DYNAMICBASE` sets `IMAGE_DLLCHARACTERISTICS_DYNAMIC_BASE` (`0x0040`) in `OptionalHeader.DllCharacteristics`. Without it, Windows loads the EXE at its preferred `ImageBase` if it can.
- A movable image needs a relocation table (`.reloc`). The loader adds `delta = actual base - preferred base` to every absolute address listed there. Relative jumps and calls need no fix.
- Fields such as `AddressOfEntryPoint` are RVAs and never change. Only the base changes.
- On Windows, system DLLs get a randomised base at boot and keep it until the next reboot, so `kernel32.dll` is at the same address in every process until then. The EXE's base can differ between runs and reboots. Read it from the debugger every time instead of assuming.

Clearing the `0x0040` flag in a copy of the sample makes it load at its preferred base, which makes IDA and debugger addresses match. That is a lab convenience. Note it in your log, because it changes the sample's hash.

Hard coded absolute patches (a `jmp 0x004055E0` you write by hand) break when the image moves. Patch relative jumps or rebase the target.
:::

## In memory and in the CPU

:::beginner
All addresses in all panes are virtual addresses of this one process. The same address in another process can hold something completely different.
:::

:::intermediate
Quick location test for any value you see:

- `0x00Dxxxxx` near the module base: inside the sample image.
- `0x0019xxxx` (in a typical 32-bit run): the main thread's stack.
- `0x7xxxxxxx` on a 32-bit process: often a system DLL.

These ranges are typical, not fixed. The Memory Map is the authority.
:::

:::advanced
An expression typed into x32dbg's command bar, such as `00D10000+127A`, is evaluated and the result is printed in the Log. Module names and labels work in expressions too, which is handy for rebasing without a calculator, but check the result against the Symbols tab base the first few times.
:::

## In code and in assembly

What the disassembly pane shows for an import call:

```asm
00D11055  FF 15 40 30 D1 00   call dword ptr ds:[<&CreateFileW>]
```

:::beginner
`FF 15` is the opcode for "call the address stored in memory". The next four bytes `40 30 D1 00` are the address of that memory slot, `0x00D13040`, written backwards.
:::

:::intermediate
`0x00D13040` is the IAT slot for `CreateFileW`. In IDA with base `0x00400000` the same instruction shows `call ds:CreateFileW` with bytes `FF 15 40 30 40 00`. The loader relocated the 4 byte address when the image moved: one of the entries in `.reloc` points at it.
:::

:::advanced
Comparing the bytes of the same instruction in IDA and in the debugger is a quick ASLR check: if absolute addresses inside instructions differ by exactly `new base - preferred base`, relocations were applied and you know the delta.
:::

## How to observe it

::widget[debugger]

::widget[stack-lab]

:::beginner
In the debugger simulator, find each pane. Stop at a `call`, step into it, and find the "return to" line in the stack.
:::

:::intermediate
Practice drill at every stop:

1. Title bar: module and thread.
2. Disassembly: `EIP` line and the next jump prediction.
3. Registers: what changed.
4. Stack: `[esp]`, `[esp+4]`, any return address.
5. Dump: follow the most interesting pointer.
:::

:::advanced
Use the Notes tab (Alt+N) to keep rebased addresses and findings during a session. The Log keeps a running record of module bases, which you need if you restart and ASLR moves the image again.
:::

## Interpreting what you see

:::beginner
- A value with a module name next to it is an address in that module.
- A value that shows readable text in the comment is a pointer to a string.
:::

:::intermediate
| Stack pane line | Meaning |
|---|---|
| `return to trainer01.00D11045 from ...` | return address into the sample |
| `return to kernel32.7xxxxxxx` | a system function will return there |
| `ASCII "..."` or `L"..."` | pointer to an ANSI or UTF-16 string |
| small numbers like `00000003` | likely a flag or a count argument |
:::

:::advanced
If the stack shows a return address into a region with no module (a raw `PRV` address), the current function was called from dynamically allocated code. Combine with the Memory Map to find that region and dump it.
:::

## Common mistakes

:::mistake "IDA says 0x401234, so I put a breakpoint at 0x401234"
With ASLR the module is somewhere else in the debugger. Compute base + RVA first.
:::

- Reading a pointer in the dump without reversing the bytes.
- Reversing the bytes of a string.
- Looking at the stack of the wrong thread.
- Confusing `[esp+4]` at the API's first instruction (first argument) with `[esp]` at the `call` instruction (also the first argument, because the return address is not pushed yet).
- Assuming the EXE base is the same after a restart.

:::exam Rebase without thinking
Write the module base from the Symbols tab at the top of your notes. For every IDA address: subtract `0x00400000`, add the base. Ctrl+G, F2.
:::

## How it connects

- `aslr-dep-relocations` explains ASLR and relocations in depth.
- `rva-va-offsets` explains RVA and VA.
- `endianness` explains byte order.
- `stack-instructions` explains `push`, `pop`, `call` and `ret`.
- `debugging-workflow` puts all panes to work on a real task.

## You should now be able to

- Name every pane of the CPU tab and the main tabs with their keys.
- Read `[esp]`, `[esp+4]`, `[ebp+8]` and return addresses in the stack pane.
- Read DWORDs, pointers and strings in the dump with the right byte order.
- Use the Memory Map to tell image, mapped and private memory apart.
- Rebase an address from IDA or Ghidra to the current run and back.
- Explain how the PE dynamic base flag and relocations make ASLR possible.
