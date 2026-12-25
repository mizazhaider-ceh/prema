// Titles, text alternatives, captions and concepts for every diagram. Used by the frames (title, desc,
// figcaption) and by the DIAGRAMS registry (search and screen readers).
export interface DiagramMeta {
  title: string;
  alt: string;
  caption: string;
  concepts: string[];
}

export const META: Record<string, DiagramMeta> = {
  layers: {
    title: "Layers of software",
    alt: "A stack of six layers from bytecode languages at the top, through compiled languages, assembly language, machine code and microcode, down to logic gates. Arrows on the side show that a compiler and an assembler go down the stack, a disassembler goes up one step exactly, and a decompiler tries to go up two steps by guessing.",
    caption: "Each layer hides the one below. Analysts work in the middle: machine code, assembly and the C-like view above it.",
    concepts: ["compiler", "machine-code", "assembly-language", "disassembler", "decompiler", "interpreter"],
  },
  "file-vs-process": {
    title: "A file on disk and a process in memory",
    alt: "On the left, an executable file on disk with its headers and its .text, .data and .rsrc sections. The loader maps it into a process on the right. The process is a container with a private virtual address space holding the image, DLLs, a heap and a stack, plus threads with their own registers, a handle table, a PID and a security token.",
    caption: "The file is passive bytes. The process is the running container the OS builds from it, and threads are what the CPU runs.",
    concepts: ["process", "thread", "pid", "loader", "virtual-memory", "handle", "pe-format"],
  },
  "bits-bytes": {
    title: "Bits, nibbles and a byte",
    alt: "One byte drawn as eight bit cells with their weights 128, 64, 32, 16, 8, 4, 2 and 1. The byte 0x41 is 0100 0001 in binary, 65 in decimal and the letter A. The two halves of the byte are nibbles, and each nibble is one hex digit. Below, bars show that a WORD is 2 bytes and a DWORD is 4 bytes.",
    caption: "Click a bit to flip it. Each nibble (4 bits) is exactly one hex digit, which is why analysts read bytes in hex.",
    concepts: ["bit", "byte", "nibble", "hex", "binary", "ascii"],
  },
  encodings: {
    title: "One word in ASCII, UTF-8 and UTF-16LE",
    alt: "The word calc and the word café written under each encoding with their bytes. In ASCII and UTF-8, calc is 63 61 6C 63. In UTF-16LE every character takes two bytes, so calc is 63 00 61 00 6C 00 63 00. The letter é has no ASCII byte, takes two bytes C3 A9 in UTF-8, and is E9 00 in UTF-16LE.",
    caption: "The same text gives different bytes. The 00 after each letter is the sign of a Windows wide string.",
    concepts: ["ascii", "unicode", "utf-8", "utf-16le", "strings", "null-terminator"],
  },
  endianness: {
    title: "Little-endian and big-endian byte order",
    alt: "The 32-bit value 0x12345678 is split into its four bytes 12, 34, 56 and 78. In little-endian memory, as on x86, the bytes at addresses 0x00403000 to 0x00403003 are 78 56 34 12, lowest byte first. In big-endian order they are 12 34 56 78. Arrows connect each byte of the value to its memory cell.",
    caption: "x86 stores the least significant byte at the lowest address. A dump therefore shows 0x12345678 as 78 56 34 12.",
    concepts: ["endianness", "byte", "hex"],
  },
  "compile-pipeline": {
    title: "From source code to an executable, and back",
    alt: "A native build runs main.c through the preprocessor to main.i, the compiler to main.s, the assembler to main.o and the linker to hello.exe. A .NET build compiles Program.cs to an assembly with IL and metadata, and the CLR JIT turns IL into native code at run time. Below each path, arrows show what analysts go back with: a disassembler gives exact assembly, a decompiler gives a guessed C-like view, and a .NET decompiler gives near-original C#.",
    caption: "Step through each station. Information such as names and types is lost going down a native build, which is why decompiled C is a reconstruction.",
    concepts: ["compiler", "linker", "assembly-language", "machine-code", "managed-code", "dotnet", "decompiler", "disassembler"],
  },
  linking: {
    title: "Static, dynamic and runtime linking",
    alt: "Three side by side cases for how a program gets library code such as CreateFileW. Static linking copies the library code into the program's .text section, so nothing shows in the import table. Dynamic linking writes KERNEL32.dll and CreateFileW into the import table and the loader fills the address before the entry point. Runtime linking calls LoadLibraryA and GetProcAddress while running, so the function is not in the import table at all.",
    caption: "Only dynamic linking leaves a full shopping list in the import table. The other two hide or remove it.",
    concepts: ["linker", "static-linking", "dynamic-linking", "import", "iat", "dll"],
  },
  "lab-network": {
    title: "Lab network settings",
    alt: "A host computer runs a hypervisor with an analysis VM at 10.10.10.20 and a services VM with INetSim at 10.10.10.1. Four settings change which links exist: NAT or bridged reaches the internet and the host, host-only reaches only the host and other host-only VMs, an internal segment connects only the two VMs, and disconnected leaves the analysis VM alone with FakeNet-NG inside it.",
    caption: "Choose a setting to see which links are open. Never run a sample with NAT or bridged networking.",
    concepts: ["virtual-machine", "host-only", "snapshot", "opsec", "fakenet"],
  },
  pointer: {
    title: "A pointer holds an address",
    alt: "Two variables in stack memory. target at address 0x0019FF2C holds 42, stored as the bytes 2A 00 00 00. pointer_to_target at address 0x0019FF28 holds the number 0x0019FF2C, stored as 2C FF 19 00. An arrow goes from the pointer to target. The expression &target gives the address, and *pointer_to_target reads or writes the int at that address.",
    caption: "Step through the C lines. A pointer is just a 4-byte number in 32-bit code; the brackets in mov eax, [ecx] are the dereference.",
    concepts: ["pointer", "address-of", "dereference", "stack"],
  },
  "array-memory": {
    title: "An array in memory",
    alt: "The array int scores[5] = {23, 38, 56, 69, 75} occupies 20 bytes in one block starting at 0x0019FF10. Element i is at the base address plus i times 4, so scores[4] is at 0x0019FF20. The slot after the array, scores[5], is outside the array and belongs to something else. Assembly reaches an element with [eax+ecx*4].",
    caption: "Pick an index. The scale factor 4 in the address is the element size, and index 5 is already past the end.",
    concepts: ["array", "pointer", "string", "buffer-overflow"],
  },
  "stack-frame": {
    title: "A stack frame with EBP",
    alt: "The frame of a function called with one argument, higher addresses at the top. 0x0019FF7C holds the argument 3 at [ebp+8], 0x0019FF78 holds the return address at [ebp+4], 0x0019FF74 holds the saved EBP at [ebp], and two locals sit below at [ebp-4] and [ebp-8]. EBP points at the saved EBP and ESP points at the lowest local, 0x0019FF6C.",
    caption: "Arguments are above EBP (positive offsets), locals are below EBP (negative offsets). Select a row for details.",
    concepts: ["stack", "stack-frame", "ebp", "esp", "prologue", "epilogue", "call", "ret"],
  },
  "push-pop": {
    title: "push and pop move ESP by 4",
    alt: "A stack column from 0x0019FF80 downward. push 0x11223344 lowers ESP to 0x0019FF7C and stores the bytes 44 33 22 11. push 0xAABBCCDD lowers ESP to 0x0019FF78 and stores DD CC BB AA. pop eax reads 0xAABBCCDD and raises ESP to 0x0019FF7C, and pop ebx reads 0x11223344 and raises ESP back to 0x0019FF80. Popped values stay in memory until overwritten.",
    caption: "Step through four instructions. The stack grows toward lower addresses, and each value is stored little-endian.",
    concepts: ["stack", "push", "pop", "esp", "endianness"],
  },
  heap: {
    title: "Stack pointers into heap blocks",
    alt: "The stack frame of main holds the local value 36 and the pointers box and list. malloc gives box a 4-byte heap block holding 36. calloc gives list a 16-byte block with 10, 20, 30 and 40. realloc moves the data to a larger 24-byte block at a new address and frees the old one, so list must take the new address. At the end free releases both blocks and the pointers are set to NULL.",
    caption: "Step through malloc, calloc, realloc and free. The pointer lives on the stack, the data it points to lives on the heap.",
    concepts: ["heap", "malloc", "free", "pointer", "stack", "memory-leak"],
  },
  "memory-bugs": {
    title: "Four classic memory bugs",
    alt: "Four small panels. Memory leak: a heap block that no pointer refers to any more. Double free: the same block passed to free twice, which corrupts the heap's bookkeeping. Use after free: a pointer still aims at a freed block that a new allocation now uses. Buffer overflow: a write past the end of a 16-byte buffer runs into the neighbouring saved EBP and return address.",
    caption: "Each bug puts data where the program did not plan. If that place controls execution, the program can be steered.",
    concepts: ["memory-leak", "double-free", "use-after-free", "buffer-overflow", "heap", "undefined-behaviour"],
  },
  "process-states": {
    title: "Process and thread states",
    alt: "A state diagram with five states: new, ready, running, waiting and terminated. New goes to ready. Ready goes to running when the scheduler picks it. Running goes back to ready when its time slice ends, to waiting when it calls something that blocks such as Sleep, and to terminated when it calls ExitProcess. Waiting goes to ready when the awaited event happens.",
    caption: "Step through one life of a process. Most of the time a healthy program is waiting.",
    concepts: ["process", "thread"],
  },
  "user-kernel": {
    title: "User mode and kernel mode",
    alt: "Two bands separated by a privilege boundary. In user mode, ring 3, each process such as app.exe or svchost.exe has its own private memory and calls the Windows API, which ends in ntdll.dll. In kernel mode, ring 0, ntoskrnl.exe, the HAL and drivers share one kernel address space. A system call is the only door between them. Hardware sits below the kernel.",
    caption: "Select a part. A crash in user mode ends one process, a crash in kernel mode stops the whole system.",
    concepts: ["user-mode", "kernel-mode", "system-call", "windows-api", "rootkit", "debugger"],
  },
  "virtual-memory": {
    title: "Virtual addresses mapped to physical memory",
    alt: "The virtual address 0x00403A24 splits into a page directory index of 1, a page table index of 3 and an offset of 0xA24. The page table of process A maps virtual page 0x403 to physical frame 0x1A2B7, giving physical address 0x1A2B7A24. Process B maps the same virtual page 0x403 to a different frame. Each page table entry also carries permission flags such as read, write and execute.",
    caption: "Step through one translation. Every process sees its own private address space, built from 4096-byte pages.",
    concepts: ["virtual-memory", "page", "page-table", "dep"],
  },
  "address-space": {
    title: "The 32-bit address space",
    alt: "A vertical bar from 0x00000000 to 0xFFFFFFFF, not to scale. The lowest 64 KB is a no-access area that catches NULL pointers. User space up to 0x7FFFFFFF holds the main thread stack around 0x0019xxxx, the EXE image at 0x00400000, heap blocks, and system DLLs around 0x75000000 to 0x77FFFFFF, with a shared data page at 0x7FFE0000 and a no-access gap at the top. The kernel owns 0x80000000 to 0xFFFFFFFF, the same in every process.",
    caption: "Select a region. The lower 2 GB differ per process; the upper 2 GB are the kernel, reachable only in ring 0.",
    concepts: ["virtual-memory", "user-mode", "kernel-mode", "image-base", "stack", "heap"],
  },
  "loader-steps": {
    title: "How Windows starts a program",
    alt: "Six steps of process start. CreateProcessW enters the kernel, which creates the process object, PID and token. The kernel maps the EXE at its image base, maps ntdll.dll and builds the PEB. The first thread starts in ntdll at LdrInitializeThunk, where the loader maps DLLs and fills the import address table. The loader creates the process heap, calls DllMain for each DLL and runs TLS callbacks. Finally the thread reaches the entry point, and the C runtime calls main.",
    caption: "Step through process start. A debugger's system breakpoint stops during the loader work, TLS callbacks run before the entry point.",
    concepts: ["loader", "process", "thread", "peb", "teb", "image-base", "entry-point", "dll", "tls-callback"],
  },
  "import-resolution": {
    title: "Resolving one import through the IAT",
    alt: "The code calls through an IAT slot with call dword ptr [0x00405000]. On disk the import descriptor names KERNEL32.dll, its lookup table and its IAT at RVA 0x5000, and IAT entry 0 holds 0x000050B0, which points to the hint and name CreateFileW. At load time the loader maps KERNEL32.dll, finds CreateFileW in its export table, and writes the real address, for example 0x75B3A2F0, into the slot. The call then goes straight into the DLL.",
    caption: "Step through what the loader does with one import. Before loading, the IAT holds name pointers; after, it holds addresses.",
    concepts: ["import", "iat", "export", "loader", "dll", "rva", "data-directory"],
  },
  "aslr-rebase": {
    title: "ASLR moves the image, RVAs stay the same",
    alt: "The same image shown at its preferred base 0x00400000 and at an ASLR base of 0x00A00000. The entry point RVA 0x1230 gives VA 0x00401230 at the preferred base and 0x00A01230 at the new base. The difference, or delta, is 0x00600000. Absolute addresses inside the code, such as 0x00403010, are rewritten by the loader using the .reloc table to 0x00A03010.",
    caption: "Toggle the base. New address = module base in this run + RVA. File offsets and RVAs never change.",
    concepts: ["aslr", "relocation", "image-base", "rva", "va", "entry-point"],
  },
  "static-workflow": {
    title: "Static triage workflow",
    alt: "Ten steps in order: identify the file type, hash it, look the hash up, extract strings, read the headers, list the imports, check the sections, check the resources, check for packing, and write down hypotheses. Each step names a typical tool and the question it answers. The hypotheses feed the dynamic analysis.",
    caption: "Select a step. A fixed order means the cheap checks that often hold the answer are never skipped.",
    concepts: ["magic-bytes", "hash", "strings", "pe-format", "import", "section", "resource", "packer", "entropy"],
  },
  "dynamic-workflow": {
    title: "Dynamic analysis workflow",
    alt: "Six steps in a loop: prepare an isolated environment, take a clean baseline snapshot, start the monitoring tools, execute the sample, observe for long enough, then collect and compare evidence. After the run the VM is restored to the clean snapshot, ready for the next run.",
    caption: "Select a step. Every run starts from the clean snapshot, so results can be repeated and compared.",
    concepts: ["sandbox", "snapshot", "procmon", "process-explorer", "regshot", "fakenet", "virtual-machine"],
  },
  "pe-anatomy": {
    title: "Anatomy of a PE file",
    alt: "A PE file from offset 0 to its end: the 64-byte DOS header starting with MZ and holding e_lfanew at 0x3C, the DOS stub and Rich header, the PE signature at 0xF0, the 20-byte COFF file header, the optional header, 16 data directories at 0x168, the section table at 0x1E8, padding up to 0x400, then the sections .text, .rdata, .data, .rsrc and .reloc, and finally an overlay that the loader never maps.",
    caption: "Select a region to see its offset, size and the fields analysts read first.",
    concepts: ["pe-format", "dos-header", "nt-headers", "coff-header", "optional-header", "data-directory", "section", "overlay", "rich-header"],
  },
  "offset-rva-va": {
    title: "File offset, RVA and VA",
    alt: "Three views of the same byte. In the file, sections are packed at file offsets such as .text at 0x400. In the loaded image, sections sit at RVAs such as .text at 0x1000. In the process, the image starts at ImageBase 0x00400000. For the entry point RVA 0x14B0 in .text, VA = ImageBase + RVA = 0x004014B0, and offset = RVA minus VirtualAddress plus PointerToRawData = 0x14B0 - 0x1000 + 0x400 = 0x8B0.",
    caption: "Pick an example. A byte in the zero-filled part of a section has an RVA and a VA but no file offset.",
    concepts: ["file-offset", "rva", "va", "image-base", "section", "section-alignment", "file-alignment"],
  },
  "section-permissions": {
    title: "Section characteristics and permissions",
    alt: "The 32-bit Characteristics field of a section header. The top bits are the memory permissions: 0x20000000 execute, 0x40000000 read and 0x80000000 write. Lower bits describe content: 0x20 code, 0x40 initialised data, 0x80 uninitialised data, and 0x02000000 discardable. Examples: .text 0x60000020 is read and execute, .rdata 0x40000040 is read only, .data 0xC0000040 is read and write, and an unusual section with 0xE0000060 is read, write and execute.",
    caption: "Pick a section to see which bits are set. Write plus execute together is rare in normal programs and common in packers.",
    concepts: ["section", "permissions", "dep", "packer", "pe-format"],
  },
  entropy: {
    title: "Entropy from 0 to 8",
    alt: "A scale of Shannon entropy in bits per byte from 0 to 8. Zero padding is near 0. English text is about 4.0 to 4.7. x86 machine code is about 5.5 to 6.5. Compressed data is about 7.5 to 8.0, and encrypted or random data is 7.9 to 8.0. Markers show measured examples: a .data section at 0.78, a .text section at 6.30 and random bytes at 8.00.",
    caption: "High entropy points to compression or encryption. Single-byte XOR does not change entropy.",
    concepts: ["entropy", "packer", "obfuscation"],
  },
  packer: {
    title: "How a packed program unpacks itself",
    alt: "A packed file has small headers, a stub section that holds the entry point, a compressed payload with high entropy and a tiny import table with LoadLibraryA, GetProcAddress and VirtualProtect. At run time the stub reserves memory, decompresses the payload into it, rebuilds the real imports, applies relocations, sets page permissions and makes a tail jump to the original entry point.",
    caption: "Step through the stub. The import table on disk shows the stub's needs, not the real program's.",
    concepts: ["packer", "upx", "entropy", "entry-point", "import", "iat"],
  },
  "von-neumann": {
    title: "The stored program computer",
    alt: "A CPU with a control unit, an ALU and registers including EIP and EAX is connected by a bus to one memory that holds both code and data. At 0x00401000 memory holds the instruction bytes B8 05 00 00 00, and at 0x00403000 it holds the data 64 00 00 00, the number 100. Input and output devices also sit on the bus. A note says a byte like 0x90 can be an instruction or a number, depending only on how it is used.",
    caption: "Code is data: the same memory holds both. EIP decides which bytes are run as instructions.",
    concepts: ["cpu", "alu", "register", "eip", "machine-code"],
  },
  "memory-hierarchy": {
    title: "The memory hierarchy",
    alt: "Six levels from fastest and smallest to slowest and largest: registers with a few hundred bytes in under 1 ns, L1 cache with 32 to 64 KB in about 1 ns, L2 cache with 256 KB to 2 MB in 3 to 5 ns, L3 cache with 8 to 64 MB in 10 to 20 ns, RAM with 8 to 64 GB in 60 to 100 ns, and an SSD with hundreds of GB in tens of microseconds.",
    caption: "Rough numbers that differ per CPU; the order is what matters. Code only sees registers and memory addresses.",
    concepts: ["cpu", "register", "virtual-memory"],
  },
  registers: {
    title: "General purpose registers and their parts",
    alt: "The 64-bit RAX contains the 32-bit EAX in bits 31 to 0. EAX contains AX in bits 15 to 0, and AX splits into AH in bits 15 to 8 and AL in bits 7 to 0. With EAX = 0x11223344, AX is 0x3344, AH is 0x33 and AL is 0x44. EBX, ECX and EDX have the same parts, while ESI, EDI, EBP and ESP have only a 16-bit part such as SI.",
    caption: "Select a register and a part. Writing AL changes only bits 7 to 0 of EAX.",
    concepts: ["register", "eax", "ebx", "ecx", "edx", "esi", "edi", "esp", "ebp", "eip"],
  },
  eflags: {
    title: "The EFLAGS register",
    alt: "The low 12 bits of EFLAGS with the flags analysts read: CF at bit 0, PF at bit 2, AF at bit 4, ZF at bit 6, SF at bit 7, TF at bit 8, IF at bit 9, DF at bit 10 and OF at bit 11. Bit 1 is always 1. Example operations show which flags they set, such as cmp eax, 5 with EAX = 3 setting CF and SF, and 0xFF + 1 in a byte setting CF and ZF.",
    caption: "Pick an operation to see its flags. CF is the unsigned view, OF the signed view, and the jump you choose decides which one counts.",
    concepts: ["eflags", "zf", "cf", "sf", "of", "cmp", "test", "jcc"],
  },
  "fetch-execute": {
    title: "Fetch, decode, execute",
    alt: "Three instructions in memory from 0x00401000: B8 05 00 00 00 is mov eax, 5, 83 C0 03 is add eax, 3, and 89 C3 is mov ebx, eax. The CPU repeats a cycle: fetch the bytes at EIP, decode them, execute them, then move EIP forward by the instruction length, from 0x00401000 to 0x00401005, 0x00401008 and 0x0040100A. At the end EAX and EBX are both 8.",
    caption: "Step through the cycle and watch EIP move by each instruction's length.",
    concepts: ["cpu", "eip", "opcode", "machine-code", "mov", "add"],
  },
  "cfg-if": {
    title: "Control flow graph of an if / else",
    alt: "Four basic blocks. The first block compares EAX with 7 and ends in jnz. Its green taken edge goes to the else block, which prints wrong, and its red fall-through edge goes to the then block, which prints MIH{ok}. Both blocks continue to a final block that returns 0, the then block by a blue unconditional jump. The diamond shape is the sign of an if / else.",
    caption: "Choose an input and step through the path the CPU takes. Green means taken, red means not taken, blue means unconditional.",
    concepts: ["basic-block", "control-flow-graph", "jcc", "cmp", "jmp"],
  },
  "cfg-loop": {
    title: "Control flow graph of a loop",
    alt: "A do-while loop that counts the set bits of 0xB5. The entry block sets EAX to 0xB5 and ECX to 0. The loop body adds the low bit of EAX to ECX, shifts EAX right and ends in jnz with a back edge to its own start. When EAX becomes 0 the fall-through edge leaves to the exit block. After eight iterations ECX is 5.",
    caption: "Step through the iterations. An edge pointing back up to an earlier block is a loop.",
    concepts: ["loop", "basic-block", "control-flow-graph", "jcc", "shr"],
  },
  "calling-convention": {
    title: "Calling conventions on x86 and x64",
    alt: "The call add(2, 3) under four conventions. In cdecl and stdcall the caller pushes 3 then 2, so at the callee [esp] is the return address, [esp+4] is 2 and [esp+8] is 3. cdecl cleans up with add esp, 8 in the caller, while stdcall uses ret 8 in the callee. fastcall passes 2 in ECX and 3 in EDX. Windows x64 passes them in RCX and RDX with 32 bytes of shadow space. The result comes back in EAX or RAX.",
    caption: "Pick a convention. Who removes the arguments, and where they live, are the two things to read.",
    concepts: ["calling-convention", "cdecl", "stdcall", "fastcall", "stack", "call", "ret", "eax"],
  },
  "breakpoint-int3": {
    title: "How a software breakpoint works",
    alt: "The instruction cmp eax, 1 at 0x00D11040 has the bytes 83 F8 01. Setting a breakpoint saves 83 and writes CC, the INT3 instruction. When the CPU executes CC it raises a breakpoint exception and the debugger takes over, with EIP one byte past the breakpoint. To continue, the debugger writes 83 back, moves EIP back to 0x00D11040, single-steps the original instruction with the trap flag, then writes CC again.",
    caption: "Step through set, hit and continue. The debugger hides the CC from its own view, but a checksum over the code sees it.",
    concepts: ["breakpoint", "software-breakpoint", "int3", "debugger", "exception"],
  },
  "exception-chain": {
    title: "Who gets an exception, in order",
    alt: "An exception such as an access violation 0xC0000005 goes first to an attached debugger as a first chance exception. If the debugger passes it on, the program's vectored handlers, then its SEH frames, then its unhandled exception filter get a turn. If none handles it, the debugger gets a second chance. Without a fix, Windows Error Reporting ends the process.",
    caption: "Choose whether the program handles the exception, then step through the chain.",
    concepts: ["exception", "debugger", "anti-debugging"],
  },
  "debugger-panes": {
    title: "The debugger CPU view",
    alt: "A debugger window with four panes and a command bar. Top left, the disassembly with the current instruction at EIP and arrows for jumps. Top right, the registers and flags. Bottom left, the dump showing bytes in memory order, such as 4D 49 48 7B for MIH{. Bottom right, the stack with ESP at the top and return addresses marked. The title bar names the module whose code is shown.",
    caption: "Select a pane to see the question it answers.",
    concepts: ["debugger", "register", "stack", "eip", "esp", "endianness"],
  },
  "attack-lifecycle": {
    title: "The attack lifecycle",
    alt: "Five stages from left to right: delivery, execution, persistence, command and control, and objective. Each stage has the question it answers, an example such as an email attachment, a Run key or an HTTPS beacon, and the evidence an analyst looks for. Defence can break the chain at any stage.",
    caption: "Select a stage to see its evidence and an ATT&CK example. Real intrusions add steps between these.",
    concepts: ["persistence", "run-key", "mitre-attack", "ioc", "dns"],
  },
  "malware-taxonomy": {
    title: "Sorting malware by how it spreads and what it does",
    alt: "Two questions sort malware. How it spreads: a virus needs a host file, a worm spreads by itself, and a trojan tricks a person. What it does: goal types such as ransomware, spyware, adware and wipers, control types such as backdoors, RATs and bots, delivery helpers such as droppers, downloaders and loaders, and hiding with rootkits. An example chain shows a trojan acting as a downloader that fetches a bot, which later installs ransomware.",
    caption: "A real family is often a mix. Name the type from evidence, not from the file name.",
    concepts: ["virus", "worm", "trojan", "ransomware", "dropper", "downloader", "rootkit", "botnet", "backdoor", "spyware"],
  },
  "overflow-frame": {
    title: "A stack buffer overflow, step by step",
    alt: "The frame of a function with a 64-byte buffer local_key at [ebp-0x40], then the saved EBP at [ebp], the saved return address at [ebp+4] and the argument at [ebp+8], higher addresses at the top. A copy writes upward from the buffer start toward higher addresses. Bytes 64 to 67 overwrite the saved EBP and bytes 68 to 71 overwrite the return address with 41 41 41 41. leave loads EBP with 0x41414141, ret loads EIP with 0x41414141, and fetching from that unmapped address raises an access violation 0xC0000005.",
    caption: "Step through the overwrite and the crash. This is what an analyst recognises in a crash dump; no exploit code is involved.",
    concepts: ["buffer-overflow", "stack-frame", "stack", "ret", "eip", "exception"],
  },
  mitigations: {
    title: "Mitigations against memory corruption",
    alt: "The steps of an attack on a stack overflow in a row: overwrite the return address, reach ret, jump to a known address, and run bytes from the stack. Each mitigation blocks one step: the stack cookie is checked before ret and ends the process with 0xC0000409, ASLR makes addresses unknown, DEP makes stack and heap pages not executable, and CFG and SafeSEH allow only approved indirect targets.",
    caption: "Switch mitigations on and off to see where the chain stops. Together they turn most bugs into clean crashes.",
    concepts: ["stack-cookie", "aslr", "dep", "buffer-overflow", "exception"],
  },
  "regshot-diff": {
    title: "Regshot: compare two snapshots",
    alt: "A first registry snapshot before the sample runs and a second one after. The comparison lists one key added, Software\\NotesSync, two values added, a Run key value pointing to nsync.exe and an InstallId, one value modified, the RNG Seed, and two files added. The Run value is the persistence signal, while the RNG Seed change is normal system noise.",
    caption: "Select a change to see whether it is signal or noise. Regshot shows net state, not who made the change.",
    concepts: ["regshot", "registry", "run-key", "persistence", "ioc"],
  },
  fakenet: {
    title: "FakeNet-NG inside the analysis VM",
    alt: "Inside the analysis VM a sample sends a DNS query for sync.notes.example. A diverter intercepts the packet and hands it to FakeNet-NG's DNS listener, which answers 192.0.2.123. The sample then sends an HTTP GET to that address, which the HTTP listener on port 80 answers with a default file. Every request is logged with the process name and saved to a pcap file, and nothing reaches the real internet.",
    caption: "Step through one fake conversation. You see what the sample asks for without giving the real server anything.",
    concepts: ["fakenet", "dns", "ioc", "opsec", "virtual-machine"],
  },
  "av-vs-edr": {
    title: "Antivirus and EDR",
    alt: "On the left, antivirus on one device scans files when they are opened, downloaded or executed, compares them with signatures and heuristics, and quarantines matches. On the right, an EDR sensor on every device streams process, file, registry and network events to a central console, where rules and analysts detect behaviour and respond by isolating the host or killing a process.",
    caption: "Antivirus tries to block malware; EDR helps you catch and respond when an attack gets through.",
    concepts: ["antivirus", "edr", "ioc", "yara"],
  },
  "dynamic-resolution": {
    title: "Dynamic API resolution and API hashing",
    alt: "By name: the import table holds only LoadLibraryA and GetProcAddress. The code passes the string kernel32.dll to LoadLibraryA to get the module base, passes the string VirtualAlloc to GetProcAddress to get the address, stores it in a local such as [ebp-14h] and later calls through it. By hash: the code reads the PEB from fs:[30h], walks the loaded module list, parses the export table of the module, hashes each export name and compares it with a stored constant until one matches.",
    caption: "Step through both methods. An indirect call such as call dword ptr [ebp-14h] is where a breakpoint shows the real target.",
    concepts: ["import", "windows-api", "indirect-call", "obfuscation", "peb", "export", "function-pointer"],
  },
  "syscall-path": {
    title: "The path of one API call",
    alt: "A call to CreateFileW goes through kernel32.dll and kernelbase.dll to NtCreateFile in ntdll.dll, all in user mode. ntdll puts the service number in EAX and executes syscall, or sysenter on old 32-bit systems, which switches to kernel mode. The kernel's dispatcher runs ntoskrnl's NtCreateFile, which passes the request through the I/O manager to the file system driver and the disk driver. The status returns the same way.",
    caption: "Step down the layers. Procmon's driver watches below the API, so it sees the effect however the sample made the call.",
    concepts: ["system-call", "windows-api", "user-mode", "kernel-mode", "procmon"],
  },
  "threads-context": {
    title: "Threads share a core through context switches",
    alt: "One CPU core and two threads, A and B, each with its own saved context of EIP, ESP and EAX and its own stack. A timeline shows thread A running, then a timer interrupt, the kernel saving A's registers into its context and loading B's, then thread B running, and later the switch back. Both threads share the process's code, globals and heap.",
    caption: "Step through a context switch. Each thread sees a CPU that runs its instructions in order.",
    concepts: ["thread", "process", "register", "stack", "teb"],
  },
};

export const DIAGRAM_IDS = Object.keys(META);
