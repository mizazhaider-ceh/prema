---
id: cpu-architecture
title: How a CPU runs instructions
track: assembly
order: 1
minutes: 35
summary: Explain how a CPU fetches, decodes and executes machine code, where data lives on the way, and how assembly relates to the bytes in a file.
prereqs: how-computers-run-programs, bits-bytes-hex
concepts: cpu, alu, register, eip, machine-code, assembly-language, compiler, disassembler, decompiler, interpreter, opcode, fetch-decode-execute, memory-hierarchy, cache, intel-syntax, att-syntax
tools: ida-free, ghidra, x32dbg
labs: lab-registers
---

## In short

- A CPU repeats one loop: fetch the next instruction from memory, decode it, execute it.
- Code and data both live in the same memory. The CPU only knows which bytes are code because EIP points at them.
- The CPU can only calculate with values that are in registers. Everything else must be loaded first.
- Assembly is a readable name for each machine code instruction. A disassembler turns bytes back into assembly.
- One program, one thread at a time: when you analyse, you follow one stream of instructions.

## What it is

:::beginner
- A **CPU** (central processing unit) is the part of the computer that does the work.
- It reads small orders, one after the other. Each order is an **instruction**.
- Examples of instructions: "put 5 in a box", "add 3 to that box", "jump to another place".
- The boxes inside the CPU are called **registers**. There are only a few of them.
- The instructions and the data sit in **memory** (RAM), outside the CPU.

Picture a cook in a small kitchen:

- The recipe book is memory. Each line is one instruction.
- A bookmark shows the next line to read. That is the **instruction pointer** (EIP).
- The cook has only a few small bowls on the counter. Those are the registers.
- The fridge is far away and big. That is RAM.
- The cook reads a line, understands it, does it, and moves the bookmark. Then again. Forever.
:::

:::intermediate
The classic model is the **von Neumann architecture**. It has these parts:

| Part | Job |
|---|---|
| Control unit | Fetches the next instruction (address in EIP) and decodes it |
| ALU (arithmetic logic unit) | Does the maths and logic: add, sub, and, or, xor, compare |
| Registers | Tiny, very fast storage inside the CPU (EAX, EBX, ... EIP, EFLAGS) |
| Memory | One big array of bytes. Holds code **and** data |
| Bus | The wires between CPU and memory: address bus, data bus, control bus |

- The important idea: **code is data**. The same RAM holds both.
- A byte `0x90` can be the instruction `nop`, or the number 144, or part of an address. Only the way it is used decides.
- On a 32-bit x86 CPU the instruction pointer is **EIP**. On x64 it is **RIP**.
:::

:::advanced
- Real x86 cores are not a simple von Neumann machine inside. They have separate L1 caches for instructions and data (a "modified Harvard" design), pipelines, out-of-order execution and branch prediction.
- Modern x86 decoders translate instructions into internal **micro-operations** (uops). Complex or rare instructions are run from **microcode**, a firmware layer inside the CPU that can be updated.
- None of this changes what software sees. The CPU guarantees the **architectural state** (registers, flags, memory) looks as if each instruction ran fully, one after the other, in program order.
- That guarantee is why a debugger can stop between two instructions and show you a clean state.
- Exceptions to the clean model exist (speculative execution side channels), but they matter to CPU security research, not to reading a sample.
:::

::diagram[von-neumann]

## Why it exists

:::beginner
- Computers only understand numbers. Instructions are numbers too.
- People cannot read long rows of numbers well. So we give each instruction a short name, like `mov` or `add`.
- That set of names is **assembly language**.
- As an analyst you usually do not have the source code of a sample. You have the file. The file contains machine code. Assembly is how you read it.
:::

:::intermediate
Software is built in layers. Each layer hides the one below.

| Layer | Example | Who uses it |
|---|---|---|
| Interpreted or bytecode languages | Python, Java, C# (run by a virtual machine or JIT) | Application developers |
| High-level compiled languages | C, C++, Rust, Go | Programmers |
| Assembly language | `mov eax, 5` | Analysts, compiler writers |
| Machine code | `B8 05 00 00 00` | The CPU |
| Microcode | Internal CPU firmware | The CPU vendor |
| Hardware | Logic gates (AND, OR, XOR, NOT) | Chip designers |

- A **compiler** goes down: C source to machine code.
- An **assembler** turns assembly text into machine code.
- A **disassembler** goes back up one step: machine code to assembly. This step is exact.
- A **decompiler** tries to go up two steps: machine code to C-like pseudocode. This is a guess. Names, types and structure are reconstructed, not recovered.
:::

:::advanced
- Disassembly is exact per instruction, but deciding **which bytes are code** is not always easy. A disassembler must guess where instructions start, especially after data embedded in the code section or after indirect jumps.
- x86 instructions have variable length (1 to 15 bytes). Start decoding one byte too late and you get a different, valid looking but wrong instruction stream. Obfuscators abuse this.
- Bytecode languages (.NET IL, Java bytecode, Python bytecode) keep much more information (class names, method names, types). That is why .NET decompilers often give back almost the original source, while a C decompiler cannot.
:::

::diagram[layers]

## How it works: fetch, decode, execute

:::beginner
The CPU repeats three steps:

1. **Fetch**: read the instruction bytes at the address in EIP.
2. **Decode**: work out what the bytes mean. Which operation? Which registers?
3. **Execute**: do it. Maybe write a register, maybe write memory, maybe change EIP.

Then EIP moves to the next instruction, and the loop starts again.
:::

:::intermediate
A concrete example. Three instructions at address `0x00401000`:

| Address | Bytes | Assembly | Length |
|---|---|---|---|
| 00401000 | B8 05 00 00 00 | mov eax, 5 | 5 |
| 00401005 | 83 C0 03 | add eax, 3 | 3 |
| 00401008 | 89 C3 | mov ebx, eax | 2 |

Step by step:

- EIP = `0x00401000`. Fetch `B8`. `B8` means "mov eax, imm32", so 4 more bytes follow. EAX becomes 5. EIP = `0x00401005`.
- Fetch `83 C0 03`. This means "add eax, 3". EAX becomes 8. EIP = `0x00401008`.
- Fetch `89 C3`. This means "mov ebx, eax". EBX becomes 8. EIP = `0x0040100A`.

Rules for EIP:

- Normal instruction: EIP = address of this instruction + its length.
- `jmp`, `call`, `ret` and a taken conditional jump: EIP gets a new value instead.
- You cannot write `mov eip, 5`. EIP only changes through control-flow instructions.
:::

:::advanced
- EIP holds the address of the **next** instruction to execute. In a debugger, when execution is paused, EIP points at the instruction that has **not yet run**. This is why a breakpoint "stops before" the instruction.
- During execution of an instruction, the CPU already knows the address of the following instruction. Relative jumps and calls are calculated from that address: target = next instruction address + signed offset. You will use this in the instruction encoding lesson.
- `call` pushes that "next address" on the stack. That pushed value is the **return address**.
:::

::diagram[fetch-execute]

Run it yourself. Step one instruction at a time and watch EIP, EAX and EBX:

```asm-run
; fetch, decode, execute: EIP always points at the next instruction
mov eax, 5        ; 5 bytes
add eax, 3        ; 3 bytes
mov ebx, eax      ; 2 bytes
mov ecx, [price]  ; load a value from memory into a register
add ecx, ebx      ; the ALU only works on registers and immediates here
hlt

section .data
price dd 100
```

- After the last step: EAX = 8, EBX = 8, ECX = 108 (`0x6C`).
- Notice: `price` lives in memory at `0x00403000`. The CPU had to load it into ECX before it could use it in a calculation with EBX.

## In memory and in the CPU: the memory hierarchy

:::beginner
- Memory close to the CPU is fast but small.
- Memory far away is big but slow.
- Registers are the closest. Then caches. Then RAM. Then the disk.
- When the CPU needs a value, it looks in the fastest place first.
:::

:::intermediate
Rough numbers for a modern desktop CPU (they differ per model, the order is what matters):

| Level | Typical size | Typical access time |
|---|---|---|
| Registers | a few hundred bytes | under 1 ns (same cycle) |
| L1 cache (per core) | 32 to 64 KB | about 1 ns |
| L2 cache (per core) | 256 KB to 2 MB | about 3 to 5 ns |
| L3 cache (shared) | 8 to 64 MB | about 10 to 20 ns |
| RAM | 8 to 64 GB | about 60 to 100 ns |
| SSD | hundreds of GB | tens of microseconds |

- A useful picture: **RAM is to the CPU what the disk is to a program**. A program loads a file from disk into memory before working on it. The CPU loads a value from memory into a register before working on it.
- The ALU only works on registers (and on memory operands that the CPU first reads internally).
- Caches are invisible to normal code. You never see them in a disassembler. You only see registers and memory addresses.
:::

:::advanced
- Caches work in **cache lines** of 64 bytes on current x86. Reading one byte pulls in the whole line.
- Some anti-analysis tricks measure time (for example with `rdtsc`) to notice a debugger or emulator. Cache misses and single stepping both change the timing. You will see this again in the anti-analysis lesson.
- The OS gives each process **virtual addresses**. The CPU translates them to physical addresses with page tables. In a disassembler and a debugger you always see virtual addresses such as `0x00401000`.
:::

::diagram[memory-hierarchy]

## In memory and in the CPU: sockets, cores and threads

:::beginner
- A computer can have more than one CPU chip (a **socket**).
- Each chip has several **cores**. Each core is a full CPU.
- Each core can run one or two **hardware threads** at the same time (Intel calls it Hyper-Threading).
- Good news: when you read assembly, you do not care. You follow one thread. One instruction after another.
:::

:::intermediate
- The operating system runs many software threads. It gives each one a turn on a logical processor, then saves its registers and gives the turn to another thread. This is a **context switch**.
- The saved registers are the thread's **context**. Each thread has its own EIP, ESP, EAX and so on, and its own stack.
- So from the point of view of one thread, the CPU looks like a single machine that runs its instructions in order.
- Debuggers show this: x32dbg has a Threads tab, and the register pane shows the registers of the selected thread.
:::

:::advanced
- Threads of one process share memory (code, globals, heap), but not registers or stacks. Two threads can change the same global between your two instructions. This rarely matters for static reading, but it explains odd values in a debugger when a sample starts worker threads.
- Malware often starts work in a new thread (`CreateThread`) or in another process. When you lose track in a debugger, check the thread list before you assume your breakpoint failed.
:::

::diagram[threads-context]

## In code and in assembly

:::beginner
- A compiler reads C and writes machine code.
- A disassembler reads the machine code and shows assembly.
- Same program, three views:

```c
int total = 5;
total = total + 3;
```

```asm
mov eax, 5
add eax, 3
```

```hex
B8 05 00 00 00 83 C0 03
```
:::

:::intermediate
**Many architectures.** Each CPU family has its own instructions and its own machine code. A disassembler must know which one it is reading.

| Architecture | Also called | Where you meet it |
|---|---|---|
| x86 | IA-32, i386 | 32-bit Windows PE files, most exam samples |
| x64 | AMD64, x86-64 | 64-bit Windows and Linux |
| ARM | AArch32, AArch64 | Phones, Apple silicon, IoT |
| MIPS | | Routers, IoT malware |
| PowerPC, SPARC, RISC-V | | Older servers, embedded, research |

- The file format (PE on Windows, ELF on Linux, Mach-O on macOS) is separate from the CPU. A PE file says which CPU it is for in its `Machine` field: `0x014C` for x86, `0x8664` for x64.
- Android apps are mostly Dalvik bytecode (read as smali), not native code, though they can carry native ARM libraries.

**Two syntaxes for the same x86 code.** The bytes are identical. Only the text differs.

| Bytes | Intel syntax | AT&T syntax |
|---|---|---|
| B8 05 00 00 00 | mov eax, 5 | movl $5, %eax |
| 8B 45 08 | mov eax, [ebp+8] | movl 8(%ebp), %eax |
| 89 C3 | mov ebx, eax | movl %eax, %ebx |

- Intel: **destination first**. `mov eax, 5` puts 5 in EAX.
- AT&T: **source first**, `%` before registers, `$` before numbers, size suffix on the mnemonic (`l` = 32 bits).
- IDA, Ghidra and x32dbg use Intel syntax. GNU tools (objdump, gdb) default to AT&T. Use `objdump -M intel` or `set disassembly-flavor intel` in gdb.
- MIHx01 uses Intel syntax everywhere. Pick one in your head and stay with it, or you will read every operand backwards.
:::

:::advanced
- A file can contain code for more than one mode. A 32-bit process on 64-bit Windows runs under WoW64, and the system switches the CPU to 64-bit mode for some system calls. Some malware jumps between modes on purpose ("Heaven's Gate") to confuse 32-bit debuggers. You recognise it by a far jump or far return with segment selector `0x33`.
- If you load a file with the wrong processor setting in IDA or Ghidra, the disassembly is still produced but makes no sense: odd instructions, no calls, no prologues. That is a hint to check the PE `Machine` field.
:::

## How to observe it

:::beginner
- Open any 32-bit program in **x32dbg**.
- Look at the register pane on the right. Find **EIP**.
- Press **F7** (step into) once. EIP changes. The highlighted line in the disassembly moves.
- Look at the bytes column next to each instruction. Count them. EIP moved by that many.
:::

:::intermediate
- **x32dbg**: the CPU tab shows address, bytes, instruction and comments. F7 steps into, F8 steps over. Watch EIP and the changed registers (shown in red).
- **IDA Free**: Options > General > set "Number of opcode bytes" to 8 to see the bytes next to each instruction.
- **Ghidra**: the Listing window shows bytes by default. The Decompiler window shows the C guess next to it.
- Try the simulator below. Load a preset and step through. Every step is one fetch, decode, execute.
:::

:::advanced
- Use the simulator or a debugger to confirm EIP arithmetic on a jump: note the address and length of a `jmp`, compute the target, step, and compare.
- In x32dbg the "Trace" feature records every executed instruction. It is a quick way to see the real path through a function when static reading is unclear.
:::

::widget[cpu-sim]

## Interpreting what you see

:::beginner
- An address like `00401000` on the left is where the instruction is in memory.
- The bytes next to it are the machine code.
- The words like `mov eax, 5` are the assembly for those bytes.
- Most lines change one register or one memory place. Read one line at a time and keep a small table of register values.
:::

:::intermediate
- Addresses around `0x00401000` are typical for code in a 32-bit PE with image base `0x00400000` and the code section at RVA `0x1000`.
- Addresses around `0x7xxxxxxx` (32-bit) in a debugger usually belong to system DLLs such as ntdll.dll or kernel32.dll. If EIP is there, you are outside the sample's own code.
- If the disassembly shows many `add [eax], al` lines (bytes `00 00`), you are probably looking at zeros or data, not code.
:::

:::advanced
- A sudden run of strange instructions (`in`, `out`, `arpl`, `les`, far jumps) in the middle of normal code usually means data or encrypted bytes that the tool decoded as code.
- Overlapping instructions are possible: a jump into the middle of another instruction. If IDA shows a jump target like `loc_401005+1`, the code jumps into the middle of what IDA decoded. Redefine the bytes there (undefine with U, make code with C).
:::

## Common mistakes

:::mistake Reading AT&T as Intel
`movl %eax, %ebx` copies EAX **into** EBX. In Intel that is `mov ebx, eax`. Always check which syntax a tool shows.
:::

- Thinking a decompiler shows the original source. It shows a reconstruction. Variable names, types and even loop shapes can be wrong.
- Thinking EIP points at the instruction that just ran. It points at the next one.
- Thinking the CPU can add two values that sit in memory directly. x86 allows at most one memory operand per normal instruction.
- Treating hardware threads, cores and sockets as something you must track while reading code. You follow one thread.

## How it connects

- **Registers** (next lesson): the boxes the ALU works on, and the flags it sets.
- **Operands and addressing**: how instructions name registers, constants and memory.
- **Instruction encoding**: how the bytes `B8 05 00 00 00` are built, and how to patch them.
- **Debugger fundamentals**: watching EIP and registers change live.
- **Static methodology**: the disassembler is your main tool for advanced static analysis.

## You should now be able to

- Name the parts of the von Neumann model and what each one does.
- Describe the fetch, decode, execute loop and compute the next EIP from an instruction's address and length.
- Put registers, caches, RAM and disk in order of speed and size.
- Explain the difference between compiler, assembler, disassembler and decompiler.
- Recognise Intel and AT&T syntax and convert a simple `mov` between them.
- Name at least four CPU architectures and say why each needs its own disassembler.
