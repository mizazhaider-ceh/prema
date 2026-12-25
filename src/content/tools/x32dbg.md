---
id: x32dbg
name: x64dbg / x32dbg
category: debugger
platform: Windows
license: Open source (GPLv3, modified by the project)
website: https://x64dbg.com
docs: https://help.x64dbg.com/
summary: An open-source user-mode debugger for Windows; x32dbg debugs 32-bit programs and x64dbg debugs 64-bit programs.
lessons: debugger-fundamentals, breakpoints, stepping, debugger-layout, exceptions-and-patching, debugging-workflow
labs: lab-debugger-password, lab-debugger-calls, lab-patch-jump
---

## Purpose

A debugger runs a program **under control**.

- Stop at any instruction (breakpoint).
- Run one instruction at a time (step).
- Read and change registers, memory and flags while the program is paused.
- Patch instructions and save a patched copy.

x64dbg is the project. It ships two debuggers: `x32dbg.exe` for 32-bit targets and `x64dbg.exe` for 64-bit targets. Other debuggers you may meet: Immunity Debugger (older, needs Python 2) and Microsoft WinDbg (also for kernel debugging).

:::beginner
Watching a film at normal speed, you miss details. A debugger is the pause button, the slow-motion button and the frame-by-frame button for a program.
:::

## Main capabilities

- Software, hardware, memory and conditional breakpoints.
- Step into, step over, execute till return, run to user code.
- CPU view: disassembly, registers, stack, memory dump.
- Memory map, modules, threads, handles, call stack, SEH chain.
- Search for string references and intermodular calls.
- Assemble new instructions in place, then export a patched file.
- Labels, comments, bookmarks, a scripting language and plugins.
- Scylla for import reconstruction after unpacking.

## Install and set up

- Download a snapshot from the official GitHub releases page of `x64dbg/x64dbg` (or the project's SourceForge snapshots).
- Extract it to a folder your user can write to, for example `C:\Tools\x64dbg`.
- Optional: run the launcher (`x96dbg.exe`) once to add shell menu entries and desktop shortcuts.
- Start `x32\x32dbg.exe` (inside the extracted folder) for 32-bit samples. `x64\x64dbg.exe` is for 64-bit samples. If you are not sure of the bitness, start the launcher and let it choose.

:::warn A debugger runs the sample
Unlike Ghidra or IDA listings, a debugger really executes the code. Use only the isolated VM, take a snapshot first, and keep the network host-only or simulated.
:::

:::tip Stop at the right place
By default the debugger pauses at a system breakpoint before your program's code. Press `F9` to reach the entry point, or `Alt+F9` (run to user code) to get back into the sample's own module.
:::

## The interface

::diagram[debugger-panes]

| Pane (CPU tab) | What it shows |
|---|---|
| Disassembly | Code at EIP, with arrows for jumps |
| Registers | EAX to EDI, EBP, ESP, EIP, EFLAGS bits |
| Stack | Values around ESP, with return addresses |
| Dump | Memory bytes at a chosen address |
| Info line | What the current operand points to |

Default keys (from the x64dbg source defaults):

| Key | Action |
|---|---|
| `F9` | Run |
| `F12` | Pause |
| `F2` | Toggle breakpoint |
| `F7` | Step into |
| `F8` | Step over |
| `Ctrl+F9` | Execute till return |
| `Alt+F9` | Run to user code |
| `F4` | Run until selection |
| `Ctrl+F2` | Restart |
| `Alt+F2` | Close the debuggee |
| `Ctrl+G` | Go to expression or address |
| `Space` | Assemble at the selected line |
| `;` / `:` | Comment / label |
| `Ctrl+E` | Binary edit |
| `Ctrl+P` | Patches window (export a patched file) |
| `F3` | Open a file |

Tabs: `Alt+C` CPU, `Alt+M` memory map, `Alt+B` breakpoints, `Alt+L` log, `Alt+E` modules, `Alt+K` call stack, `Alt+T` threads, `Alt+R` references.

::widget[debugger]

## Guided walkthrough

Goal: find why `trainer01.exe` prints "Wrong password", using the addresses you found in IDA or Ghidra.

1. Revert the VM. Start `x32dbg.exe`.
2. Press `F3` and open `trainer01.exe`. Add the argument `test` with **Debug > Change Command Line**.
3. Press `F9` until the title shows the sample's module.
4. Right-click in the disassembly, search for **String references** in the current module. Find `Wrong password`.
5. Double-click the result. Scroll up to the `call strcmp`.
6. Select the `call` line and press `F2`. The address turns red.
7. Press `F9`. The debugger stops at the breakpoint.
8. Look at the stack: the two string pointers are the arguments. Right-click one and follow it in the dump.
9. Press `F8` to step over the call. Read EAX: not zero means "different".
10. Step to the `jnz` line. Look at the ZF flag in the registers pane. ZF is 0, so the jump is taken.
11. To test, double-click ZF to flip it to 1, then press `F9`. The program prints the success message.

## Example input and output

Illustrative output (simulated, shortened) of the CPU view at the breakpoint:

```text
EIP -> 004014B5 | E8 xx xx xx xx  | call <msvcrt.strcmp>
       004014BA | 85 C0           | test eax,eax
       004014BC | 75 0E           | jnz trainer01.4014CC
       004014BE | C7 04 24 ...    | mov dword ptr ss:[esp],trainer01.4076...  "Correct! MIH{static_strings_first}"

Stack:
0061FE90  00B21E58  "test"
0061FE94  0040768C  "open-sesame"
```

After `F8`:

```text
EAX 00000001
ZF  0
```

## Interpreting the results

::diagram[breakpoint-int3]

:::beginner
- The program compares what you typed (`test`) with `open-sesame`.
- They differ, so `strcmp` returns non-zero, and `jnz` jumps to the failure path.
- You now know the right input without guessing.
:::

:::intermediate
- `test eax, eax` sets ZF to 1 only if EAX is 0.
- `jnz` (`75`) jumps when ZF is 0. `jz` (`74`) jumps when ZF is 1.
- Flipping ZF in the registers pane changes one run only. Patching `75` to `74` changes the file.
- Software breakpoints replace the first byte of the instruction with `0xCC` (`int3`) in memory. The debugger hides this from you in the view.
:::

:::advanced
- Hardware breakpoints use the debug registers DR0 to DR3. There are only four, but they do not change memory, so self-checking code cannot see them.
- A memory breakpoint on a buffer (on access or on write) stops at the code that decodes a string. This is how you catch runtime-built flags.
- Exceptions go to the debugger first ("first chance"). Use the "pass exceptions" variants, such as `Shift+F7` (step into, pass exception), to pass them to the program when it expects to handle them itself.
- Anti-debug checks such as `IsDebuggerPresent` read the PEB `BeingDebugged` byte. The Debug menu option "Hide debugger (PEB)" clears it. Note the check in your report as anti-analysis.
:::

::widget[patch-lab]

:::exam What to do fast
- Use string references to jump to the deciding code.
- Set a breakpoint, read arguments on the stack, step over, read EAX and ZF.
- Make a one-byte patch, export it with `Ctrl+P`, and test the copy.
:::

## Common mistakes

- Using x64dbg on a 32-bit sample. Use x32dbg.
- Stepping into every API call with `F7`. Use `F8` over Windows APIs.
- Pressing `F9` without a breakpoint, so the program runs to the end.
- Patching in memory and forgetting to export the patched file.
- Running a sample in the debugger outside the VM.

## Limitations

- User mode only. Kernel drivers need WinDbg with a kernel setup.
- Malware can detect debuggers with timing checks, PEB flags and more.
- A debugger shows one run. Different inputs can take different paths.
- Windows only.

## Related lessons

- Debugger fundamentals
- Breakpoints
- Stepping
- Debugger layout
- Exceptions and patching
- Debugging workflow
