---
id: disassembler-workflow
title: Working in a disassembler
track: advanced-static
order: 1
minutes: 45
summary: Load a sample in IDA Free or Ghidra, use the main windows and shortcuts, get from the entry point to main, and work from strings and imports to the code that matters.
prereqs: static-methodology, imports-exports, strings-analysis, c-to-assembly-patterns
concepts: disassembler, decompiler, cross-reference, function, entry-point, image-base, crt-startup, renaming, comments, flirt
tools: ida-free, ghidra, pe-bear, pestudio
labs: lab-cfg, lab-debugger-password
---

## In short

- A disassembler turns the code section into assembly, finds functions, and stores everything in a database you can annotate.
- Start from what you already know: interesting strings and imports. Follow their cross-references (X) to the code that uses them.
- The entry point is compiler startup code. `main` is a call made from it, after the command line has been prepared.
- Rename functions and variables, add comments. Names spread through the whole database.
- Big picture first: calls, loops, compares. Read line by line only where it matters.

## What it is

:::beginner
- A **disassembler** reads the bytes of a program and shows them as assembly.
- **IDA Free** and **Ghidra** are the two common free tools. Both are interactive: you can rename things, add notes, and jump around.
- They also draw each function as a graph of boxes and arrows.
- You do not run the program. This is **advanced static analysis**: reading the code without executing it.

Picture a large city map. The disassembler draws the map for you. Your job is to find the few important buildings and label them, not to walk every street.
:::

:::intermediate
| | IDA Free | Ghidra |
|---|---|---|
| Made by | Hex-Rays | NSA (open source) |
| Database | one `.idb` (32-bit) or `.i64` file next to the sample | a project (`.gpr` file and `.rep` folder) holding many programs |
| Main view | IDA View (graph or text) | Listing (text) and Function Graph |
| Decompiler | cloud based in recent free versions (needs internet) | built in, works offline |
| Strength | fast navigation, very mature analysis | free decompiler, scripting, many architectures |

- Both do **auto-analysis** when you load a file: they parse the PE headers, follow code from the entry point, find functions, imports, strings and cross-references.
- Wait for it to finish. IDA prints "The initial autoanalysis has been finished." in the Output window. Ghidra shows progress in the bottom right corner.
:::

:::advanced
- Both use **recursive descent**: start at known code (entry point, exports, function pointers found in data), decode, follow every jump and call target. Code that is only reached through computed jumps may stay undiscovered until you help (press C in IDA, D in Ghidra).
- IDA's **FLIRT** and Ghidra's **Function ID** match known library code by byte patterns and give it real names (`_strcmp`, `_printf`). Without matching signatures, statically linked library code looks like the program's own code, which wastes time.
- The database keeps your work. Save often. Sharing the `.idb` / `.i64` or a Ghidra archive (`.gzf`) shares the analysis but also the sample's bytes, so treat it like the sample itself.
:::

## Why it exists

:::beginner
- Basic static analysis (hashes, strings, imports) tells you **what** a program might do.
- The disassembler tells you **how** and **when**: which string is printed after which check, which file name is passed to which API.
- It is safe: the sample never runs.
:::

:::intermediate
Typical questions only the disassembly answers:

- Which input makes the program print the success message?
- Which URL is contacted, and only under which condition?
- Is this `CreateFileW` writing a log, or dropping a second file?
- What does the unknown function `sub_401250` do with its argument?
:::

:::advanced
- Packed samples show almost no code before unpacking: a small stub, few imports (`LoadLibraryA`, `GetProcAddress`, `VirtualAlloc`), high entropy sections. Disassembling the stub tells you how it unpacks, but the real logic needs the unpacked image, usually obtained dynamically.
- The disassembler and the debugger work together: static reading shows you where to put breakpoints, the debugger shows values static reading cannot know.
:::

::diagram[static-workflow]

## How it works: the main windows

:::beginner
The windows you use all the time:

| IDA | Ghidra | Shows |
|---|---|---|
| IDA View | Listing | the assembly |
| Functions | Symbol Tree > Functions | every function found |
| Strings (Shift+F12) | Search > For Strings, or Window > Defined Strings | text found in the file |
| Imports | Symbol Tree > Imports | Windows API functions the program uses |
| Exports | Symbol Tree > Exports | functions the program offers (DLLs), and the entry point |
| Hex View | Bytes window | the raw bytes |
| (decompiler, F5) | Decompiler | C-like pseudocode |
:::

:::intermediate
- **Graph view versus text view**: in IDA press **Space** to switch. Graph view shows one function as basic blocks with arrows. Text view shows the whole program as a list with addresses.
- In Ghidra the Listing is the text view. Window > Function Graph opens the graph view of the current function.
- **Navigation band** (IDA, the coloured bar at the top): dark blue = regular functions (the program's own code), light blue = library functions recognised by signatures, grey = data, pink = imports, brown or red = code not inside a function. Stay in the dark blue part.
- **Hex View** in IDA is synchronised with the IDA View: click an instruction and its bytes are highlighted.
:::

:::advanced
- IDA Names window (Shift+F4) lists every named address: functions, globals, strings. Typing in any list window filters it (Ctrl+F in newer versions).
- Ghidra's Data Type Manager and IDA's Local Types hold structures you define. Applying a struct type to a pointer turns `[eax+8]` into `[eax+item.price]` everywhere.
- Both tools let you write scripts (IDAPython in IDA, Java or Python in Ghidra). Scripts are worth it for repeated decoding tasks, for example decrypting all strings that pass through one function.
:::

## How it works: navigating

:::beginner
The shortcuts that matter most:

| Action | IDA | Ghidra |
|---|---|---|
| Go to an address or name | G | G |
| Follow a jump, call or reference | double click or Enter | double click |
| Go back | Esc | Alt+Left |
| Go forward | Ctrl+Enter | Alt+Right |
| Who uses this? (cross-references to) | X | right click > References > Show References to (Ctrl+Shift+F) |
| Graph or text | Space | Window > Function Graph |
| Search text | Alt+T | Search > Program Text |
:::

:::intermediate
**Cross-references (xrefs)** are the most important navigation tool:

- Put the cursor on a string, a global, a function or an import, press X (IDA).
- You get every place that refers to it, with a type:

| Type | Means |
|---|---|
| p | call to this function (procedure) |
| j | jump to this address |
| r | read of this data |
| w | write to this data |
| o | its address is taken (offset), for example `push offset aPassword` |

- Workflow: Strings window, double click an interesting string, X on its name (`aWrongCode`), jump to the code that uses it. You are now right at the check that prints it.
:::

:::advanced
- **Xrefs from** (IDA: View > Open subviews > Function calls) lists everything a function calls, next to everything that calls it. A function that calls many others and is called once is often a dispatcher or `main`. A function called from many places with no calls inside is often a small utility (string copy, decode, hash).
- IDA's proximity view and Ghidra's Function Call Graph show caller and callee trees. Use them to see how far a suspicious function is from `main`.
:::

## How it works: renaming and comments

:::beginner
- `sub_401250` says nothing. `check_password` says everything.
- Rename as soon as you understand something. The new name appears everywhere the function is used.
- Write comments for your thoughts: "returns 1 if the code is right?". A question mark is fine.
:::

:::intermediate
| Action | IDA | Ghidra |
|---|---|---|
| Rename function, label, variable or global | N | L |
| Comment on this line | : (regular) or ; (repeatable) | ; (Set Comment dialog) |
| Change a type or prototype | Y | Ctrl+L (retype variable), or edit the function signature |
| Show a number as hex or decimal, or as a character | H (toggle), R | right click > Convert |

- A **repeatable** comment in IDA (;) is shown at every place that references the commented address. Put it on a global or a function and you see it at every use.
- Naming convention that helps: `p_` for pointers, `g_` for globals, `str_` for strings, a `?` suffix for guesses.
:::

:::advanced
- IDA's default names carry information: `sub_` function, `loc_` jump target inside a function, `locret_` a target that is a `ret`, `off_` a pointer, `dword_`/`word_`/`byte_` data of that size, `unk_` unknown data, `a`+text a string (`aHello`), `jpt_` a jump table, `def_` a switch default.
- Ghidra: `FUN_` function, `LAB_` label, `DAT_` data, `s_` a string, `PTR_` a pointer, `param_1` an argument, `local_8` a local (offset from the stack at function entry, so `local_8` = `[ebp-4]`).
- Renaming a register-held value is possible too: in IDA press N on a register inside a function to give it a local name for a range of code.
:::

## In memory and in the CPU: from the entry point to main

:::beginner
- The **entry point** (AddressOfEntryPoint in the PE header) is where Windows starts the program.
- That is not `main`. It is startup code added by the compiler. It prepares things, then calls `main`.
- IDA names the entry point `start`. Ghidra names it `entry`.
:::

:::intermediate
What the C runtime startup does before `main`:

1. Sets up the security cookie and the heap.
2. Runs global constructors and initialisers.
3. Gets the command line (`GetCommandLineA`, `__getmainargs`, `__p___argv`) and builds `argc` and `argv`.
4. Calls `main(argc, argv, envp)`.
5. Passes the return value of `main` to `exit`.

A startup like this, run it to see how `main` receives its arguments:

```asm-run
; a simplified CRT startup: build arguments, call main, pass the result on
lea esi, [argv_table]   ; pretend the runtime has built argv here
push 0                  ; envp
push esi                ; argv
push 1                  ; argc
call main
add esp, 12
mov ebx, eax            ; exit code = main's return value, EBX = 7
hlt                     ; a real startup calls exit(EAX) here

main:
push ebp
mov ebp, esp
mov eax, [ebp+8]        ; argc = 1
add eax, 6              ; return argc + 6 = 7
pop ebp
ret

section .data
argv_table dd 0, 0
```

How to find `main` in a real binary:

- **IDA may already name it** `_main` or `main` (signatures). Check the Functions window first.
- **From strings**: open Strings, double click a message you know the program prints, X to its user. That function is `main` or is called by it.
- **From the startup**: in `start`, look for a call that gets three pushes and is followed by `push eax` / `call _exit` (or `call ds:exit`). That callee is `main`.
- **MinGW binaries**: `main` begins with `call ___main` right after the prologue. That call is a strong sign.
- **BaseOfCode + ImageBase**: the PE field BaseOfCode is usually `0x1000`. With ImageBase `0x400000`, the code section starts at `0x401000`. In small MSVC programs the programmer's own functions are often first in the code section, so `0x401000` is a good place to look. It is a hint, not a rule.
:::

:::advanced
- MSVC: `start` calls `__security_init_cookie` then jumps to `__scrt_common_main_seh` (or `___tmainCRTStartup` in older runtimes). Inside, after `_initterm`, a small routine gets the environment (`_get_initial_narrow_environment`), `argv` (`__p___argv`) and `argc` (`__p___argc`), pushes the three values and calls `main`. The result is then passed to `exit`.
- For GUI programs the target is `WinMain` (four arguments, `hInstance` often from `GetModuleHandleA(0)`). For DLLs the entry point is `DllMain(hinstDLL, fdwReason, lpvReserved)` through `_DllMainCRTStartup`. `fdwReason` 1 is `DLL_PROCESS_ATTACH`.
- TLS callbacks run **before** the entry point. Check the TLS directory (IDA lists them as `TlsCallback_0` in Exports). Malware hides anti-debug code there.
- Packed or hand-written samples have no CRT. The entry point is then the real logic or the unpacking stub.
:::

::diagram[loader-steps]

::widget[pe-explorer]

## In code and in assembly

:::beginner
What a well-annotated function looks like after a few minutes of work in IDA:

```asm
; int __cdecl check_code(int code)   ; returns 1 if code is right?
check_code proc near
code = dword ptr  8
        push    ebp
        mov     ebp, esp
        cmp     [ebp+code], 1F4h      ; 500
        jnz     short wrong
        mov     eax, 1
        pop     ebp
        retn
wrong:
        xor     eax, eax
        pop     ebp
        retn
check_code endp
```
:::

:::intermediate
A walk-through on a made-up sample, `notes_sync.exe`, after basic static analysis:

1. **Strings** shows `"Sync token accepted"`, `"Invalid token"`, `"https://sync.example.com/upload"`.
2. **Imports** show `InternetOpenA`, `InternetOpenUrlA`, `strcmp`, `printf`.
3. Double click `"Invalid token"`, press X: one xref, from `sub_401080`.
4. In `sub_401080` (graph view), one block pushes `"Sync token accepted"`, another pushes `"Invalid token"`. Both come after `test eax, eax` / `jz` that follows `call sub_401000`.
5. `sub_401000` gets `argv[1]` as its argument. Rename it `check_token`. Rename `sub_401080` to `main` after confirming it is called from the startup.
6. X on `InternetOpenUrlA`: called from `sub_401150`, which is only called from the "accepted" block. So the network contact happens only with a valid token. Rename `sub_401150` to `upload_notes`.
7. Now read `check_token` line by line, and only that function.
:::

:::advanced
- When several functions look alike (compiler generated wrappers, thunks `jmp ds:__imp_X`), use the IDA "Functions" window column for size and sort by it. Tiny functions of 5 or 6 bytes are thunks. Very large ones are dispatchers, parsers or inlined library code.
- Use Ghidra's "Function Call Trees" or IDA's xref graph to check that an interesting function is actually reachable from `main`. Dead code exists, and samples sometimes carry unused functions on purpose.
:::

## How to observe it

:::beginner
- Open any small 32-bit program in IDA Free. Wait for auto-analysis.
- Press Shift+F12. Double click a string. Press X. Press Enter. You are in the code that uses it.
- Press Space to switch between graph and text.
- Press Esc to go back.
:::

:::intermediate
- In Ghidra: create a project, import the file (I), double click it to open the CodeBrowser, answer "Yes" to analyse with default options.
- Use Window > Defined Strings, double click a string, then right click its label > References > Show References to.
- Compare the Listing with the Decompiler window, line by line.
:::

:::advanced
- In IDA, Options > General > Disassembly: enable "Line prefixes" and set "Number of opcode bytes" to see addresses and bytes in graph view. This makes the jump from static reading to debugger breakpoints and patches direct.
- Write down addresses of interesting instructions. In x32dbg you can go to them with Ctrl+G, but remember to adjust for ASLR if the module base differs from the ImageBase.
:::

## Interpreting what you see

:::beginner
- If you are in code that looks very general and has no strings you recognise, you are probably in library code. Go back to the strings and imports.
- If a function has many arrows, look at it from far away first (zoom out in graph view).
:::

:::intermediate
| Observation | Interpretation |
|---|---|
| Many xrefs to one function | a utility: string decode, logging, a wrapper |
| A function with one caller and many callees | a high-level routine like `main` or a command handler |
| Code that pushes an offset string then calls `sub_xxx` and cleans 4 bytes | likely `puts`/`printf` |
| An import with zero xrefs | possibly called through a pointer copied elsewhere, or never used |
| Strings with no xrefs | built at runtime, decoded, or only referenced from data |
:::

:::advanced
- A string with no code xrefs but a data xref from a table of pointers is often part of a command table or a list of targets. Follow the table's own xrefs.
- If IDA shows `call dword_403020` (a global) instead of a named API, the sample resolves the API at runtime. The data-flow reasoning lesson shows how to find out which one.
:::

## Common mistakes

:::mistake Starting at the entry point and reading forward
You will spend your time in compiler startup code. Start from strings, imports and `main` instead.
:::

- Reading every line of every function. Most code is not interesting. Find the decisions that matter first.
- Not waiting for auto-analysis to finish, then trusting incomplete xrefs.
- Leaving everything named `sub_4xxxxx`. Unnamed code is code you will have to understand twice.
- Treating decompiler output as truth. It is a helpful guess. Check important lines against the assembly.

## How it connects

- **Static methodology**: the order of work before you open a disassembler.
- **Strings analysis** and **imports and exports**: the starting points for xrefs.
- **C to assembly patterns**: what you recognise once you get there.
- **Control-flow graphs**: reading the graph view.
- **Debugger fundamentals**: taking your addresses into x32dbg.

## You should now be able to

- Load a sample in IDA Free or Ghidra and know when auto-analysis is done.
- Use the Functions, Strings, Imports, Exports and Hex windows.
- Navigate with G, Esc, X and Space (IDA) and the Ghidra equivalents.
- Rename functions and variables and add regular and repeatable comments.
- Find `main` from strings, from the startup code, or from signatures.
- Explain why you start from strings and imports, and keep to the program's own code.
