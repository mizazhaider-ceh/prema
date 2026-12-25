---
id: building-software
title: Building software, from source code to executable
track: foundations
order: 5
minutes: 40
summary: Follow source code through preprocessing, compiling, assembling and linking, and use what you know about the build to predict what a sample's strings, imports and code will look like.
prereqs: how-computers-run-programs, bits-bytes-hex
concepts: compiler, interpreter, linker, assembly-language, machine-code, managed-code, static-linking, dynamic-linking, dll, import, entry-point, pe-format, magic-bytes, dropper, dotnet
tools: die, pestudio, dnspy, ghidra
labs: lab-pe-headers
---

## In short

- A CPU only understands machine code. Every language needs a way to get there.
- **Interpreted** code is run by another program. **Compiled** code is translated once into an executable. **Bytecode** languages (Java, C#) compile to code for a virtual machine.
- `gcc` builds in four steps: **preprocess** (`-E`), **compile** (`-S`), **assemble** (`-c`), **link**.
- Library code is joined **statically** (copied in), **dynamically** (a DLL loaded at start) or at **runtime** (`LoadLibrary`).
- The way a program was built decides what you find in it: strings, imports, and how readable the code is.

## What it is

:::beginner
Here is a short piece of code. What is it?

```python
def biggest(values):
    best = values[0]
    for v in values:
        if v > best:
            best = v
    return best

print(biggest([4, 19, 7]))
```

It is **source code**: text written by a person, in a language people can read. The computer cannot run this text directly. It understands only voltage, on and off, which we write as 1 and 0.

Every programming language is a way to hide that hard truth. Each one hides more or less detail. This hiding is called **abstraction**.
:::

:::intermediate
There are three main ways to get from source code to running code:

| Kind | How it runs | Output file | Examples |
|---|---|---|---|
| Interpreted | an interpreter reads the code and acts on it | none, you ship the source | Python, JavaScript, PowerShell |
| Compiled | a compiler translates once to machine code | an executable (`.exe`, `.dll`) | C, C++, Go, Rust, Swift |
| Bytecode plus VM | compiled to bytecode, a virtual machine runs it | `.class`, `.jar`, or a .NET `.exe` | Java, Kotlin, C# |

Think of a letter in a language your friend cannot read:

- A **compiler** is a translator who writes a translated copy once. Your friend reads the copy.
- An **interpreter** is a person who reads the letter to your friend, translating each sentence as they go.
:::

:::advanced
The lines are blurry in practice:

- CPython compiles a script to bytecode (`.pyc` files) and then interprets that bytecode.
- Modern JavaScript engines and the .NET runtime use a **JIT** (just-in-time) compiler. It turns hot bytecode into native machine code while the program runs.
- .NET can also be compiled ahead of time to native code (Native AOT). Then the output looks like a normal compiled program.
- Tools such as PyInstaller pack a Python interpreter and the script's bytecode into one `.exe`. It looks compiled from the outside, but the logic is still Python bytecode inside.
:::

## Why it exists

:::beginner
Each approach trades speed for comfort.

- Compiled programs are usually **fast**, because translation happened once, before they run.
- Interpreted programs are **easy to change** and run anywhere an interpreter exists.
:::

:::intermediate
| | Compiled | Interpreted |
|---|---|---|
| Speed at runtime | faster | slower |
| Abstraction | less | more |
| Memory use | more efficient | less efficient |
| When errors show up | many at compile time | many only while running |
| Portability | built for one CPU and OS | portable through the interpreter |
| Source code | hidden in the output | shipped as is |

Compiled programs also give the developer **more control**, for example over memory. That control is why C is fast, and also why C has memory bugs.
:::

:::advanced
A second split matters even more for analysts:

- **Managed code** runs on a runtime that manages memory, exceptions and type safety (the Java VM, the .NET CLR). It has a **garbage collector**.
- **Unmanaged** (native) code runs directly on the OS. The developer handles memory. C, C++ and Rust (with its own compile-time checks) are native.

Managed code keeps rich **metadata**: class names, method names, types. That is why it decompiles back to near-original source. Native code loses almost all of this.
:::

## How it works: the four build steps

:::beginner
Building a C program with `gcc` (the GNU Compiler Collection) is like a factory line with four stations. Each station hands its result to the next.

1. **Preprocessor**: prepares the text.
2. **Compiler**: turns C into assembly language.
3. **Assembler**: turns assembly into machine code bytes.
4. **Linker**: joins your code with library code and makes the final program.

You can stop after any station with a `gcc` option and look at the result.
:::

::diagram[compile-pipeline]

:::intermediate
Our test program:

```c
#include <stdio.h>
#define GREETING "Hello from MIH"
/* print a greeting */
int main(void) {
    printf("%s\n", GREETING);
    return 0;
}
```

**Step 1, preprocess**: `gcc -E main.c -o main.i`

- Comments are removed.
- `#define` names are replaced. `GREETING` becomes `"Hello from MIH"`.
- `#include <stdio.h>` is replaced by the whole header file.
- Think of it as one big find-and-replace.

The 7-line file grew to about 800 lines in one test, almost all from `stdio.h`. The end of `main.i` shows our code:

```c
int main(void) {
    printf("%s\n", "Hello from MIH");
    return 0;
}
```

**Step 2, compile**: `gcc -S main.i -o main.s`

- C becomes **assembly language**, the lowest level that people can still read.
- The compiler also **optimises** here.
- The exact output depends on the CPU, the compiler and its options.

A 32-bit Windows build (MinGW) gives something like this, in Intel syntax:

```asm
_main:
    push    ebp
    mov     ebp, esp
    and     esp, -16
    sub     esp, 16
    call    ___main
    mov     dword ptr [esp], OFFSET LC0   ; "Hello from MIH"
    call    _puts
    mov     eax, 0
    leave
    ret
```
:::

:::advanced
Did you spot it? The source called `printf("%s\n", ...)`, but the assembly calls `puts`. The compiler knows that `printf` with only `"%s\n"` does the same as `puts`, which is cheaper. So it swapped the call. This is why you should never expect the disassembly to match the source one to one.

`gcc` writes AT&T syntax by default. Add `-masm=intel` for Intel syntax, the style used in IDA, Ghidra and x32dbg.
:::

:::intermediate
**Step 3, assemble**: `gcc -c main.s -o main.o`

- Assembly becomes machine code **bytes**. People stop being able to read it directly, but the CPU can.
- The output is an **object file**. On Linux it starts with `7F 45 4C 46` (ELF). On Windows with the MSVC toolchain the object file is `.obj` (COFF format).
- The call to `puts` is not finished yet. The object file only says "I need a symbol called `puts`". `nm main.o` shows it as `U puts`, where `U` means undefined.
- The bytes depend on the CPU architecture. x86 bytes mean nothing to an ARM CPU.

**Step 4, link**: `gcc main.o -o hello`

- The **linker** finds where `puts` (or `printf`) lives, in the C library, and connects the call to it.
- It adds startup code that runs before `main`.
- It writes the final executable: ELF on Linux, **PE** on Windows.
:::

:::advanced
The startup code matters when you open a sample in a disassembler. The **entry point** in the PE header is **not** `main`. It points to the C runtime start function (for MSVC, `mainCRTStartup` or `WinMainCRTStartup`), which sets up the heap, reads the command line, runs global constructors, and only then calls `main`. Finding `main` from the entry point is a standard first task: follow the start code to the call that takes `argc` and `argv`, usually just before a call to `exit`.

The linker does not care which language produced each object file. A library compiled from Rust and a program compiled from C can be linked together, because both are machine code by then. They only need to agree on a **calling convention** and symbol names.
:::

## How it works: linking

:::beginner
`printf` is not in your code. Where does it come from? From a **library**, a collection of ready-made functions. The linker connects your program to it. There are three ways.

- **Static**: copy the tool into your toolbox. The program carries everything with it.
- **Dynamic**: write down "you need a screwdriver from the shared shelf". The tool is fetched when the program starts.
- **Runtime**: the program goes to the shelf itself, later, only when it decides it needs the tool.
:::

::diagram[linking]

:::intermediate
| | Static linking | Dynamic linking |
|---|---|---|
| Library code | copied into the executable | stays in a separate DLL (`.dll`, `.so` on Linux) |
| File size | bigger | smaller |
| Needs the library at runtime | no, self-contained | yes, a runtime dependency |
| Library bug fixed | every program must be rebuilt | update the one DLL |
| 50 programs using it | 50 copies on disk | one shared copy |
| Problems | wasted space, old buggy copies | missing DLL, version conflicts |

In one Linux test, the same hello program was 15,960 bytes linked dynamically and 785,336 bytes linked statically.

On Windows with MSVC, the option `/MD` links the C runtime dynamically (the program needs `vcruntime140.dll` and the Universal CRT). `/MT` links it statically.
:::

:::advanced
**Dynamic linking on Windows** works through the **import table**:

- The linker uses an import library (`.lib`) that lists which DLL exports each function.
- The PE file gets an import directory: for each DLL, a list of function names (or ordinals).
- At load time the Windows loader maps each DLL and writes the real function addresses into the **Import Address Table (IAT)**.
- Code calls through the IAT: `call dword ptr [__imp__MessageBoxA@16]`.

**Runtime linking** skips the import table for that function:

```c
HMODULE h = LoadLibraryA("user32.dll");
FARPROC f = GetProcAddress(h, "MessageBoxA");
/* the program then calls f through a pointer */
```

On Linux the same idea is `dlopen` and `dlsym`. **Delay-loading** is a linker feature that sits between the two: the DLL is loaded the first time one of its functions is called.
:::

## How it works: the final executable

:::beginner
The linker's output is a file you can analyse. Four things to look at first:

- the **magic bytes** (`4D 5A`, "MZ", for a Windows executable)
- the **PE header** (what kind of program, which CPU, where the code starts)
- the **strings** (readable text inside)
- the **entry point** (where the code begins)

These four are the starting point of **static analysis**.
:::

::diagram[pe-anatomy]

:::intermediate
Binary is a general word for a file stored on disk with machine code, data and metadata. On Windows it is usually a **PE** file. On Linux it is usually **ELF**. When you run it, you get a process. Its runtime memory, the stack and the heap, is where dynamic analysis looks.
:::

::widget[pe-explorer]

### Droppers, at concept level

:::intermediate
A **dropper** is an ordinary-looking executable that carries or fetches a second program (the payload), writes it to disk or memory, and runs it.

Why attackers use them:

- The first file can look harmless and pass a quick check.
- The payload can be encrypted inside, so static scanners miss it.
- The dropper can check the OS or hardware and choose what to drop.
- A **downloader** is the close cousin: it fetches the payload from the network instead of carrying it.
:::

:::advanced
What analysts look for (detection view, not construction):

- A second `MZ` header inside the file, often in the resources or the overlay at the end.
- High **entropy** regions: compressed or encrypted payloads.
- Imports or resolved APIs such as `FindResourceA`, `LoadResource`, `WriteFile`, `CreateProcessA`, or `URLDownloadToFileA` for downloaders.
- In dynamic analysis: a new file created in a temp folder and then started as a child process.

If the payload is embedded, it can usually be **extracted** for its own analysis.
:::

:::analyst Let the build guide you
Before you read any code, ask: managed or native? Static or dynamic? Runtime linking? Packed? The answers tell you which tool to open next and how much time the sample will take.
:::

## In memory and in the CPU

:::beginner
When you start the finished program, the OS **loader** reads the file and copies it into memory. It loads the DLLs it needs. It gives the program a **stack** and a **heap** for its data. Then it starts the code at the entry point. The program is now a **process**.
:::

:::intermediate
What the loader does, in order:

1. Read the PE headers and check the file.
2. Reserve memory at the image base (often `0x00400000` for a 32-bit EXE) and map each section.
3. Load each DLL in the import table and fill the IAT with function addresses.
4. Create the main thread with its stack. The process gets a default heap.
5. Start the thread at the entry point.

This is where **dynamic analysis** happens: you watch what the process does after this point.
:::

:::advanced
A statically linked program has a tiny import table, often only `kernel32.dll`, because the C runtime is inside. A program that uses runtime linking may import only `LoadLibraryA` and `GetProcAddress` and still call hundreds of APIs. The import table is a promise of what the program **may** use, not a full list. Malware often hides its real imports this way, sometimes looking API names up by a hash instead of a string.
:::

::diagram[dynamic-resolution]

## In code and in assembly

:::beginner
What the same call looks like under each kind of linking:

| Linking | What you see in a disassembler |
|---|---|
| dynamic | `call ds:MessageBoxA` (through the IAT, the name is shown) |
| static | `call sub_401A30` (a function inside the file, no name) |
| runtime | `call eax` or `call dword ptr [ebp-8]` (through a pointer) |
:::

:::intermediate
Runtime linking in a disassembly often looks like this:

```asm
push    offset aUser32Dll       ; "user32.dll"
call    ds:LoadLibraryA
push    offset aMessageboxa     ; "MessageBoxA"
push    eax                     ; module handle
call    ds:GetProcAddress
mov     [ebp-8], eax            ; save the function pointer
...
call    dword ptr [ebp-8]       ; indirect call
```

The API names appear as **strings**, not imports. A strings scan finds them even when the import table does not.
:::

:::advanced
Statically linked library code fills a binary with hundreds of unnamed functions. Do not reverse them by hand. IDA uses **FLIRT** signatures and Ghidra uses **Function ID** to recognise standard library functions and name them (`_memcpy`, `_strlen`). Apply them first, then focus on the functions that remain unnamed: those are usually the author's own code.
:::

## How to observe it

:::beginner
Good first tools:

- **Detect It Easy (DIE)** guesses the compiler, linker and language, and spots packers.
- **PEStudio** lists imports, strings and suspicious indicators.
:::

:::intermediate
How to recognise the build from a file:

| Clue | Likely build |
|---|---|
| imports only `mscoree.dll!_CorExeMain`, CLR header present | .NET managed code |
| magic `CA FE BA BE`, or a ZIP with `.class` files | Java |
| many DLL imports with names, small file | native, dynamically linked |
| few imports, large file, many unnamed functions | native, statically linked |
| imports mostly `LoadLibraryA` and `GetProcAddress` | runtime linking, likely hiding capability |
| strings like `PYZ`, `python3x.dll` | a packed Python program |
:::

:::advanced
Managed code changes the whole workflow. A .NET sample opened in **dnSpy** (or ILSpy) shows classes, method names and near-C# source, because the file holds IL bytecode plus metadata tables. You read source instead of assembly. You can even set breakpoints on C# lines. Do not open a .NET file in IDA first: you will only see a stub that jumps into the runtime.

Watch for obfuscators. They rename classes to random symbols and hide strings, but the structure is still there.
:::

## Interpreting what you see

:::beginner
- Lots of readable class and method names: probably managed code. Use a decompiler like dnSpy.
- A long list of imports: the program tells you a lot about itself.
- Almost no imports: be careful, it may hide what it does.
:::

:::intermediate
Small case. `invoice_viewer.exe` is 9 KB and imports only:

```text
kernel32.dll: LoadLibraryA, GetProcAddress, VirtualAlloc, ExitProcess
```

Strings include `wininet.dll` and `InternetOpenUrlA`. Reading: it loads networking code at runtime. A viewer has no clear reason to do that. You note it and plan to watch network traffic in a safe lab.
:::

:::advanced
Combine clues before concluding. Few imports can also mean a legit statically linked tool, or a packed file. Check entropy and section names. Check whether `main` is reachable through normal CRT start code. If the entry point lands in a strange section with high entropy, it is probably packed and the real imports are rebuilt at runtime.
:::

## Common mistakes

:::mistake The entry point is main
The entry point is the runtime start code. `main` is called later from it.
:::

:::mistake The import table lists everything
Runtime linking and dynamic resolution hide APIs from the import table.
:::

- Thinking interpreted programs cannot be packed into an `.exe`.
- Reading a .NET sample as native assembly instead of decompiling it.
- Expecting the disassembly to match source exactly, despite optimisation.
- Forgetting that machine code is CPU-specific: an x64 build differs from an x86 build of the same source.

## How it connects

- **Safe lab** comes next: you need it before you run anything.
- **Pointers and memory** in the memory track explain the control (and the bugs) native code gives.
- **DLLs and APIs** and **loading an image** in the Windows track go deeper into the loader and the IAT.
- **PE overview**, **imports and exports** and **managed code decompilation** in the static track build on this lesson.

## You should now be able to

- Explain interpreted, compiled and bytecode languages, and where JIT fits.
- Explain managed versus unmanaged code and why managed code decompiles well.
- Name the four `gcc` steps, the option that stops after each, and what each output looks like.
- Explain static, dynamic and runtime linking, with one advantage and one risk of each.
- Recognise runtime linking from `LoadLibraryA` and `GetProcAddress` and API name strings.
- List the four things to check first in a final executable.
- Describe what a dropper is and which signs reveal one.
