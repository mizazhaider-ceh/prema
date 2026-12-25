---
id: ghidra
name: Ghidra
category: disassembler
platform: Windows, Linux, macOS
license: Open source (Apache 2.0)
website: https://github.com/NationalSecurityAgency/ghidra
docs: https://github.com/NationalSecurityAgency/ghidra/blob/master/GhidraDocs/GettingStarted.md
summary: A free reverse engineering suite that disassembles and decompiles programs so you can read their logic.
lessons: disassembler-workflow, control-flow-graphs, data-flow-reasoning, c-to-assembly-patterns, calling-conventions
labs: lab-cfg, lab-triage-report
---

## Purpose

Ghidra turns machine code back into something a human can read.

- The **listing** shows assembly with addresses, labels and cross references.
- The **decompiler** shows C-like pseudocode for the current function.
- You rename, comment and retype things until the program makes sense.

It is developed by the NSA Research Directorate and published as open source. The official address `ghidra-sre.org` forwards to the GitHub project.

:::beginner
A compiled program is like a cake. You cannot get the recipe back exactly. Ghidra tastes the cake and writes down a very good guess of the recipe, step by step.
:::

## Main capabilities

- Disassembly for many processors, including x86 and x64.
- Decompiler for every function.
- Function graph view (control flow graph).
- Cross references: who calls this function, who uses this string.
- Defined strings, symbol tree, data type manager, memory map.
- Renaming, comments, structures and type changes, saved in a project.
- Scripting in Java and Python, and headless batch analysis.

## Install and set up

- Download a release zip from the official GitHub releases page of `NationalSecurityAgency/ghidra`.
- Install a 64-bit JDK first. Use the JDK version named in the Getting Started guide of **your** release. The current master branch asks for JDK 25.
- Unzip Ghidra. There is no installer.
- Start it with `ghidraRun.bat` on Windows, or `./ghidraRun` on Linux and macOS.
- Create one project per sample or per lab.

:::tip Keep projects outside the sample folder
Store Ghidra projects in a separate folder, such as `C:\Analysis\ghidra-projects`. Then you can revert the sample folder without losing your notes.
:::

:::warn Ghidra does not run the sample
Static analysis in Ghidra is safe. Ghidra also includes a debugger feature. Only use that inside the isolated VM.
:::

## The interface

::diagram[static-workflow]

| Window | What it shows |
|---|---|
| Program Trees | Sections (memory blocks) of the file |
| Symbol Tree | Imports, exports, functions, labels |
| Listing | Assembly with addresses, bytes, labels, comments and XREFs |
| Decompiler | Pseudocode of the function at the cursor |
| Function Graph | Basic blocks and arrows of one function |
| Defined Strings | All strings Ghidra found |

Default keys from the official cheat sheet:

| Key | Action |
|---|---|
| `I` | Import a file into the project |
| `G` | Go to an address or label |
| `L` | Add or edit a label, rename a function or variable |
| `Ctrl+L` | Retype a variable |
| `Ctrl+E` | Open the Decompiler window |
| `D` | Disassemble here |
| `C` | Clear code or data |
| `T` | Define data |
| `Alt+Left` / `Alt+Right` | Back / forward |
| `S` | Search memory |
| `Ctrl+Shift+E` | Search program text |
| `F1` | Help |

Also useful: `;` sets a comment, and right-click then **References > Show References to** lists cross references.

## Guided walkthrough

1. Start Ghidra and create a new non-shared project.
2. Press `I` and import `trainer01.exe`. Accept the detected format (PE, x86, 32-bit).
3. Double-click the program to open it in the CodeBrowser.
4. When asked to analyze, choose **Yes** and keep the default analyzers.
5. Open **Window > Defined Strings**. Find `Correct! MIH{...`.
6. Double-click the string. In the listing, look at the XREF next to it.
7. Double-click the XREF. You land in the function that uses the string.
8. Read the Decompiler window for that function.
9. Rename the function to `check_password` with `L`. Rename variables the same way.
10. Open **Window > Function Graph** to see the branches as blocks.

## Example input and output

Illustrative output (simulated, shortened) of the Decompiler window for the main function of `trainer01.exe`:

```c
int __cdecl FUN_00401460(int param_1, int param_2)
{
  DWORD DVar1;
  int iVar2;
  HKEY local_14;

  DVar1 = GetTickCount();
  puts("Trainer 01 ready");
  iVar2 = RegOpenKeyExW((HKEY)0x80000001, L"Software\\MIHx01\\Trainer01", 0, 0x20019, &local_14);
  if (iVar2 == 0) {
    RegCloseKey(local_14);
  }
  if ((1 < param_1) && (iVar2 = strcmp(*(char **)(param_2 + 4), "open-sesame"), iVar2 == 0)) {
    puts("Correct! MIH{static_strings_first}");
  }
  else {
    puts("Wrong password");
  }
  ...
}
```

## Interpreting the results

::diagram[cfg-if]

:::beginner
- `FUN_00401460` is Ghidra's name for an unknown function at that address. You give it a real name.
- `param_1` is `argc`. `param_2` is `argv`.
- The `if` with `strcmp` is the password check.
:::

:::intermediate
- `(HKEY)0x80000001` is `HKEY_CURRENT_USER`. `0x20019` is `KEY_READ`.
- `*(char **)(param_2 + 4)` is `argv[1]`, because each pointer is 4 bytes in a 32-bit program.
- Retype `param_2` to `char **` with `Ctrl+L`. The line becomes `strcmp(param_2[1], "open-sesame")`.
- `strcmp(...) == 0` means "the strings are equal".
:::

:::advanced
- The decompiler guesses types and the calling convention. Wrong guesses give strange casts. Fix the function signature and the output cleans up.
- Compiler runtime code runs before `main`. Start from strings or imports, not always from the entry point.
- Data that Ghidra did not mark as code shows as `??`. Press `D` only when you are sure it is code.
- For packed samples, Ghidra shows the unpacking stub. The real code exists only in memory after it runs. Dump it with a debugger first.
:::

::diagram[calling-convention]

:::exam What to do fast
- From a flag-like string, reach the code that uses it in under two minutes: Defined Strings, XREF, Decompiler.
- Rename the key function and variables so your notes match the code.
:::

## Common mistakes

- Skipping auto-analysis, then wondering why there are no functions.
- Trusting the pseudocode blindly. Always check the assembly for the exact compare and jump.
- Reading `param_2 + 4` as "plus 4 elements" instead of "plus 4 bytes".
- Forgetting to save the project, losing all renames.

## Limitations

- Decompiler output is an approximation, not the original source.
- Obfuscated or packed code decompiles poorly.
- It is a static view. Values that only exist at runtime need a debugger.
- Large programs take time to analyze, and Java needs memory.

## Related lessons

- Disassembler workflow
- Control flow graphs
- Data flow reasoning
- C to assembly patterns
- Calling conventions
