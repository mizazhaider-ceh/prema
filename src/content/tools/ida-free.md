---
id: ida-free
name: IDA Free
category: disassembler
platform: Windows, Linux, macOS
license: Freeware (non-commercial use only)
website: https://hex-rays.com/ida-free
docs: https://docs.hex-rays.com/
summary: The free edition of the IDA disassembler, for reading x86 and x64 code as listings and graphs.
lessons: disassembler-workflow, control-flow-graphs, data-flow-reasoning, c-to-assembly-patterns, calling-conventions
labs: lab-cfg, lab-triage-report
---

## Purpose

IDA Free disassembles x86 and x64 programs and lets you annotate them.

- It finds functions, names imports and draws control flow graphs.
- You rename, comment and convert values until the code reads like a story.
- All your work is saved in a database file, not in the sample.

:::beginner
IDA is a map maker. It walks through the program and draws every road (jump) and every town (function). You then write the town names on the map.
:::

## Main capabilities

- Disassembler for x86-32 and x86-64.
- Cloud decompiler for x86-32 and x86-64 (needs an internet connection).
- Local debugger for x86 and x64.
- Graph view and text (linear) view.
- Cross references, strings, functions, imports and exports views.
- Saving of your analysis in an IDA database.
- Not included in the free edition: the C++ SDK and the IDAPython API.

## Install and set up

- Download only from the official page `https://hex-rays.com/ida-free`. The download button leads to the Hex-Rays site.
- Minimum systems listed by the vendor:
  - Windows: x64 Windows 10 1607 or newer for the GUI (Windows 11 recommended).
  - Linux: glibc 2.28 or newer, x86-64 or ARM64.
  - macOS: macOS 12 or newer, x64 or ARM64.
- IDA Free is for **non-commercial use only**.
- Install inside your analysis VM. Take a snapshot after the install.

:::warn The free decompiler is cloud only
The free decompiler runs on the vendor's servers. In an offline lab VM it does not work. Practise reading the assembly and graph view, so you are not stuck when there is no network.
:::

## The interface

::diagram[cfg-loop]

| Window | What it shows |
|---|---|
| IDA View | Disassembly in graph mode or text mode |
| Pseudocode | Decompiled C-like code (when the decompiler is available) |
| Hex View | Raw bytes synced with the cursor |
| Functions | All functions IDA found |
| Strings | Strings found in the file |
| Imports / Exports | APIs used and offered |
| Output | Messages and errors |

Default keys from the official documentation:

| Key | Action |
|---|---|
| `Space` | Switch graph view and text view |
| `F5` or `Tab` | Pseudocode view |
| `N` | Rename |
| `:` | Comment |
| `;` | Repeatable comment |
| `X` | Cross references to the item |
| `G` | Jump to address |
| `Esc` | Back to previous position |
| `Shift+F12` | Strings view |
| `Shift+F3` | Functions view |
| `Alt+T` | Search text |
| `Alt+B` | Search byte sequence |
| `Q` / `R` | Show a value as hex / as a character |
| `Ctrl+Z` | Undo |

Debugger keys: `F9` start process, `F2` add breakpoint, `F7` step into, `F8` step over, `Ctrl+F7` run until return.

Imports and exports are under **View > Open subviews**.

## Guided walkthrough

1. Start IDA Free and choose **New**. Select `trainer01.exe`.
2. Accept the loader (Portable executable, x86). Wait until auto-analysis finishes. The status shows "idle" when it is done.
3. Press `Shift+F12`. Find `Correct! MIH{...`.
4. Double-click it. In the data view, put the cursor on the label and press `X`.
5. Choose the code reference. You land in the function that prints it.
6. Press `Space` to see the graph. Find the block with `call strcmp` and the `test`/`jnz` after it.
7. Press `N` on the function name and rename it to `check_password`.
8. Press `:` on the `jnz` line and write a comment: "wrong password path".
9. Close IDA and save the database when asked.

## Example input and output

Illustrative output (simulated, shortened) of the text view around the password check in `trainer01.exe`:

```asm
.text:004014A2    mov     eax, [ebp+argv]
.text:004014A5    add     eax, 4
.text:004014A8    mov     eax, [eax]
.text:004014AA    mov     dword ptr [esp+4], offset aOpenSesame ; "open-sesame"
.text:004014B2    mov     [esp], eax
.text:004014B5    call    _strcmp
.text:004014BA    test    eax, eax
.text:004014BC    jnz     short loc_4014CC
.text:004014BE    mov     dword ptr [esp], offset aCorrectMih ; "Correct! MIH{static_strings_first}"
.text:004014C5    call    _puts
.text:004014CA    jmp     short loc_4014D8
.text:004014CC loc_4014CC:
.text:004014CC    mov     dword ptr [esp], offset aWrongPassword ; "Wrong password"
.text:004014D3    call    _puts
```

## Interpreting the results

::diagram[cfg-if]

:::beginner
- `call _strcmp` compares your input with `open-sesame`.
- `test eax, eax` checks if the result is zero.
- `jnz` jumps to "Wrong password" if the result is not zero.
- So the correct input is the one that makes `strcmp` return 0.
:::

:::intermediate
- `[ebp+argv]` then `add eax, 4` then `mov eax, [eax]` loads `argv[1]`.
- MinGW passes arguments by writing them to `[esp]` and `[esp+4]` instead of using `push`. The effect is the same as cdecl pushes.
- In graph view, the green arrow is the branch taken when the condition is true, the red arrow when it is false.
- `aOpenSesame` is a name IDA made from the string. Names starting with `a` are strings.
:::

:::advanced
- Changing `jnz` (`75 xx`) to `jz` (`74 xx`) would invert the check. Do that only on a copy, in a debugger or patch lab, to prove your reading.
- If IDA does not show a graph, the code is not inside a recognised function. Create one at the right start address (`P`) only when you are sure.
- Repeatable comments (`;`) appear at every place that references the item. Use them on global data.
- The database (`.i64`) holds all your work. Keep it with your notes, not with the sample.
:::

::widget[cpu-sim]

:::exam What to do fast
- Strings view, cross reference, graph view, find the deciding compare and jump.
- Write down the addresses of the compare and the jump. You will need them for breakpoints in x32dbg.
:::

## Common mistakes

- Analysing before auto-analysis is finished.
- Expecting the free decompiler to work offline.
- Mixing up the true and false arrows in graph view.
- Renaming in one place and forgetting to save the database.
- Using IDA Free for paid work, which its licence does not allow.

## Limitations

- Free edition: no SDK, no IDAPython, decompiler only via the cloud, x86 and x64 only.
- Non-commercial use only.
- Static view: runtime values and decrypted data need the debugger.
- Packed code shows only the unpacking stub.

## Related lessons

- Disassembler workflow
- Control flow graphs
- Data flow reasoning
- C to assembly patterns
- Calling conventions
