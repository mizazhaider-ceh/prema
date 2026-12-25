---
id: how-computers-run-programs
title: How computers run programs
track: foundations
order: 1
minutes: 25
summary: Explain the layers between an app and electricity, and tell a file, an executable and a process apart when you analyse a sample.
prereqs:
concepts: binary, compiler, interpreter, linker, machine-code, process, thread, pid, loader, magic-bytes, hash
tools: hxd, hashing, process-explorer
labs: lab-magic-bytes
---

## In short

- Every app you use sits on a tall stack of layers. At the bottom there is only electricity.
- Source code is turned into a program by tools such as compilers and linkers.
- In the end, almost everything is either a **file** (on disk) or a **process** (running in memory).
- An executable is a file with instructions for the CPU. When you start it, the operating system makes a process from it.
- In MIHx01, **binary**, **program** and **executable** mean the same thing.

## What it is

:::beginner
Think of a restaurant.

- You see the plate of food. That is the app.
- Behind the door there is a kitchen, recipes, cooks, ovens, gas and electricity.
- You never see those layers, but the food needs every one of them.

A computer works the same way. The game or website you see is the top layer. Under it are many hidden layers. A reverse engineer opens the kitchen door and looks at the layers.
:::

:::intermediate
The common layers, from top to bottom:

| Layer | Examples | What it gives the layer above |
|---|---|---|
| Product | website, phone app, game, office tool | what the user sees |
| Frameworks, engines, libraries, SDKs | React, a game engine, the C runtime | ready-made building blocks |
| Programming languages | Python, JavaScript, C, C++, Rust | a way to write instructions |
| Build tools | compilers, linkers, bundlers | turn source code into a program |
| Execution | operating system, runtimes, CPU, registers, memory | run the program |
| Hardware logic | logic gates, transistors, capacitors | store and change bits |
| Physics | voltage and current | a way to show 0 and 1 |

Each layer hides the details of the one below it. This hiding is called **abstraction**.
:::

:::advanced
Reverse engineering lives in the middle of this stack.

- Above it, product people care about features.
- Below it, hardware engineers care about gates and silicon.
- Analysts work with **files on disk**, **processes in memory**, **CPU instructions** and the **operating system** that connects them.

You will rarely need logic gates. You will often need to know how the OS loader maps a file into memory, how the CPU fetches an instruction, and how a process asks the kernel for help.
:::

::diagram[layers]

## Why it exists

:::beginner
People cannot write in 0 and 1 all day. It is too slow and too easy to get wrong.

So we built tools that let us write in words, and other tools that translate those words into 0 and 1 for the machine.
:::

:::intermediate
Each layer exists to make the next job easier:

- Electricity can only be on or off. So we use **bits** (0 and 1).
- Gates combine bits. So we can add numbers and remember values.
- A CPU runs **machine code**: small numbered instructions.
- An OS shares the CPU and memory between many programs.
- Languages let people write logic without thinking about every bit.
- Compilers, interpreters and linkers bridge the gap between the language and the CPU.
:::

:::advanced
The cost of abstraction is that each layer can hide surprises.

- A one-line Python call may run thousands of machine instructions.
- A library can pull in code the developer never read.
- A program can load more code at runtime that is not in the file at all.

This is why analysts look at more than one layer. A file can look small and clean on disk, while the process it creates downloads or unpacks something else.
:::

## How it works

### From source code to program

:::beginner
**Source code** is text written by a person. For example:

```c
int add(int a, int b) {
    return a + b;
}
```

The CPU cannot read this text. A tool must translate it first.
:::

:::intermediate
There are two main ways to run source code:

- **Interpreted**: another program (the interpreter) reads your code and does what it says, line by line. Python and JavaScript usually work like this. There is no separate executable file.
- **Compiled**: a compiler translates the whole program once into machine code. A linker joins it with library code. The result is an executable file. C, C++, Go and Rust work like this.

A middle way also exists: code is compiled to **bytecode** for a virtual machine (Java, C#). You will meet this in the lesson on building software.
:::

:::advanced
A typical C build on Windows:

1. The compiler turns each `.c` file into an object file (`.obj`) of machine code.
2. The linker joins the object files with library code and writes a **PE file** (`.exe` or `.dll`).
3. The PE file holds code, data and **metadata**: where the code starts, which DLLs it needs, how to map it in memory.

On Linux the result is usually an **ELF** file. On macOS it is **Mach-O**. MIHx01 focuses on 32-bit Windows PE files.
:::

### Everything is a file or a process

:::beginner
Look at any example and follow it down:

- A website is HTML, CSS and JavaScript **files** on a server. A web server **process** sends them. A browser **process** on your computer shows them.
- A video game is made with an engine written in C++. In the end it is **files** on a disk and a **process** on a console or PC.

So when you analyse something, you ask two questions:

1. What is in the file?
2. What does the process do when it runs?
:::

:::intermediate
These two questions match the two big ways of analysing malware:

| Question | Analysis type | Example tools |
|---|---|---|
| What is in the file? | static analysis (do not run it) | hex editor, strings, PE viewer, disassembler |
| What does the process do? | dynamic analysis (run it safely) | process monitor, debugger, network capture |
:::

:::advanced
A process is not one thing. It is a container the OS builds:

- a private **virtual address space** (memory)
- one or more **threads** (each thread is a path of execution with its own registers and stack)
- **handles** to files, registry keys and other objects
- a **PID** (process ID), a parent process, a user account and a security token

A thread is what the CPU actually runs. A process with no threads cannot do anything, and Windows ends it.
:::

::diagram[file-vs-process]

## How it works: file, executable and process

:::beginner
- A **file** is data saved on a disk. A photo, a song, a document.
- An **executable** is a special file. It holds instructions for the CPU.
- A **process** is an executable that is running right now, in memory.

Picture a recipe book (the executable) and a cook making the dish (the process). The book does nothing alone. Two cooks can use the same book at the same time.
:::

:::intermediate
| Executable | Process |
|---|---|
| a file | a running instance |
| stored on disk (usually) | lives in memory |
| contains machine code | executes machine code |
| has a file name and path | has a PID |
| usually one copy | many processes can start from one executable |
| owns no resources | gets memory, threads and handles from the OS |
| passive | has states such as ready, running, waiting |

To start a process, the OS **loader** reads the executable, maps it into memory, loads the DLLs it needs, sets up a stack and a heap, and starts the first thread at the **entry point**.
:::

:::advanced
Some details that matter later:

- A process can exist with **no executable file** left on disk. Malware may delete its own file after it starts.
- A process can run code that was **never** in its file, for example code it unpacks or downloads.
- One executable can host many tasks. `svchost.exe` runs many Windows services, each instance in its own process.
- Process states (new, ready, running, waiting, terminated) are managed by the OS scheduler. A process that waits for a network reply or a timer uses no CPU time.

These details are why static and dynamic analysis complete each other.
:::

### What makes a file a file

:::beginner
A file is a row of bytes plus a name. The name is a label. The bytes are the content.

If you rename `holiday.jpg` to `holiday.txt`, the bytes do not change. Only the label changes.
:::

:::intermediate
Two important facts:

- The **file name** and the date are stored by the file system, not in the file's bytes.
- A **hash** (such as SHA-256) is computed only from the bytes. So renaming a file does **not** change its hash. Changing even one byte does.

Most file types start with fixed bytes called **magic bytes**:

| First bytes (hex) | File type |
|---|---|
| `4D 5A` ("MZ") | DOS/Windows executable (EXE, DLL, SYS) |
| `89 50 4E 47 0D 0A 1A 0A` | PNG image |
| `FF D8 FF` | JPEG image |
| `42 4D` ("BM") | BMP image |
| `50 4B 03 04` ("PK") | ZIP archive (also DOCX, XLSX, JAR, APK) |
| `25 50 44 46` ("%PDF") | PDF document |
| `7F 45 4C 46` | ELF executable (Linux) |

Windows picks a program to open a file by its **extension** (`.exe`, `.pdf`). The Linux `file` command looks at the **magic bytes** instead.
:::

:::advanced
Changing the extension of `report.docx` to `report.pdf` does not change its magic bytes. It still starts with `50 4B 03 04`, because a DOCX is a ZIP archive of XML files.

Attackers use this gap:

- An EXE renamed to `.jpg` is still an EXE. Its first bytes are still `4D 5A`.
- A name like `invoice.pdf.exe` hides the real extension when Windows hides known extensions.

Analysts always trust the bytes over the name. Magic bytes are a strong hint, not proof. Any file can be made to start with any bytes, and some formats (scripts, plain text) have no magic bytes at all.
:::

::widget[magic-bytes]

## In memory and in the CPU

:::beginner
When a program runs:

- its instructions are copied from the disk into **memory** (RAM)
- the **CPU** reads one instruction at a time and does it
- the CPU keeps small, very fast values in **registers**

Disk is like a library. Memory is your desk. Registers are the few things in your hands.
:::

:::intermediate
The CPU repeats one simple loop billions of times per second:

1. **Fetch** the next instruction from memory, at the address in the instruction pointer (`EIP` on 32-bit x86).
2. **Decode** it: which operation, which operands.
3. **Execute** it: add, compare, move, jump.
4. Move `EIP` to the next instruction (or to a jump target).

Each instruction is a few bytes of machine code. For example the bytes `B8 05 00 00 00` mean `mov eax, 5`.
:::

:::advanced
The file layout and the memory layout of an executable are not the same.

- On disk, the PE sections are packed close together (file alignment, often `0x200`).
- In memory, the loader places each section on page boundaries (section alignment, usually `0x1000`).
- The 32-bit default image base for an EXE is `0x00400000`.

So an address you see in a debugger (a **virtual address**) is not the same as the offset in a hex editor (a **file offset**). Converting between them is a core skill you will learn in the static track.
:::

## In code and in assembly

:::beginner
Here is one line of C, and what the CPU sees after compiling. You do not need to read assembly yet. Just notice that one line of C becomes a few small steps.
:::

```c
int total = price + tax;
```

```asm
mov eax, [ebp-8]    ; load price
add eax, [ebp-12]   ; add tax
mov [ebp-4], eax    ; store total
```

:::intermediate
You can run a tiny version of this yourself. Step through it and watch `EAX` change.

```asm-run
; price = 40, tax = 2, total = price + tax
mov eax, 40
mov ebx, 2
add eax, ebx
mov ecx, eax
```

After the last line `EAX` and `ECX` both hold 42 (`0x2A`).
:::

:::advanced
The same C line can compile in different ways:

- With optimisation, the compiler may keep values in registers and never touch the stack.
- If `price` and `tax` are constants, the compiler may write `mov eax, 42` directly. This is **constant folding**.
- A different compiler or CPU (x64, ARM) produces different bytes.

So when you read a disassembly, you are reading the compiler's choices, not the developer's text.
:::

## How to observe it

:::beginner
You can see files and processes on any Windows machine:

- **File Explorer** shows files. Turn on "File name extensions" so you see the real extension.
- **Task Manager** shows processes. Open the Details tab to see the PID of each one.
:::

:::intermediate
Analyst tools show much more:

| Tool | What it shows |
|---|---|
| HxD (hex editor) | the raw bytes of a file, including magic bytes |
| a hash tool (`certutil -hashfile x.exe SHA256`, `Get-FileHash`) | the hash of the bytes |
| Process Explorer | the process tree, PIDs, parent, image path, loaded DLLs, threads |

A quick check you can do in PowerShell:

```powershell
Get-FileHash .\notes_sync.exe -Algorithm SHA256
Rename-Item .\notes_sync.exe notes_sync.bin
Get-FileHash .\notes_sync.bin -Algorithm SHA256   # same hash
```
:::

:::advanced
In Process Explorer, compare the **Image** path of a process with the file on disk.

- If the image path points to a file that no longer exists, the process deleted its own file.
- If the process name looks like a system process (`svchost.exe`) but the path is in a user folder, be suspicious.
- If the parent is unusual (a Word process starting `cmd.exe`), note it.

These are the first threads you pull in dynamic analysis.
:::

## Interpreting what you see

:::beginner
- Same hash means the same bytes, even with a different name.
- First bytes `4D 5A` mean "this is an executable", whatever the extension says.
- One executable can show up as several processes in Task Manager.
:::

:::intermediate
Example: you get `holiday_photo.jpg` from a colleague. The hex editor shows:

```hex
00000000  4D 5A 90 00 03 00 00 00 04 00 00 00 FF FF 00 00  MZ..............
```

This is not a photo. It is a Windows executable with a misleading name. You would not open it. You would hash it, record it, and analyse it in a lab.
:::

:::advanced
Ask what each observation proves:

- Magic bytes prove only how the file **starts**. A PNG can carry extra data at the end (an overlay).
- A hash proves **identity** of bytes. It does not prove the file is safe or bad.
- A process name proves nothing. Names are chosen by whoever wrote the file.
- The image path, the parent process, the signer and the behaviour together build a picture.
:::

:::analyst Two questions, every time
For each sample, write down: "What is in the file?" and "What did the process do?". Static and dynamic findings should agree. When they do not, the gap is often the interesting part (packing, downloads, runtime decoding).
:::

## Common mistakes

:::mistake Renaming changes the file
Renaming changes only the label. The bytes and the hash stay the same.
:::

:::mistake A process is the same as its file
The file is passive data on disk. The process is a live container with memory, threads and handles. A process can change its memory, load new code, or outlive its file.
:::

:::mistake The extension tells the type
The extension is a hint for Windows. The magic bytes are a better hint. Neither is proof.
:::

- Thinking interpreted code has no machine code. The **interpreter** is machine code, and it runs your script.
- Thinking a running program shows only one process. Many programs start helpers or child processes.

## How it connects

- Next, you learn the language of bytes: bits, bytes and hex.
- Then text encodings and endianness, so you can read strings and numbers in a hex dump.
- The building software lesson shows the full path from C to a PE file.
- The Windows track explains processes, threads and the loader in depth.
- The static track starts with file identification, using magic bytes and hashes.

## You should now be able to

- Name the layers from an app down to electricity, in order.
- Explain the difference between source code, an executable and a process.
- Use binary, program and executable as the same word.
- Say why renaming a file does not change its hash.
- Identify an EXE, PNG, JPEG, BMP, ZIP and PDF by their first bytes.
- Explain why Windows trusts extensions and the `file` command trusts magic bytes.
- Describe what the OS loader does to turn an executable into a process.
