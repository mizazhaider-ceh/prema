---
id: managed-code-decompilation
title: Managed code and decompilers
track: static
order: 12
minutes: 40
summary: Recognise .NET and Java programs from their headers, decompile them to near-source code, and use native decompilers with a clear view of what their pseudocode can and cannot be trusted for.
prereqs: building-software, imports-exports
concepts: managed-code, dotnet, clr, il, metadata, jit, decompiler, pseudocode, java-bytecode, disassembler, obfuscation
tools: dnspy, die, pestudio, ghidra, ida-free, pe-bear
labs: lab-triage-report
---

## In short

- **Native code** is machine code for the CPU. **Managed code** is bytecode for a runtime: .NET IL for the CLR, Java bytecode for the JVM.
- A .NET program is still a PE file, but it imports only `mscoree.dll!_CorExeMain` (or `_CorDllMain`) and has a non-zero **CLR data directory** (index 14).
- Managed code keeps names, types and structure in **metadata**, so decompilers (dnSpy, ILSpy, dotPeek, JD-GUI for Java) give back code that is close to the source.
- Native decompilers (Ghidra, IDA, Binary Ninja) produce **pseudocode**: a useful guess, not the source. Variable names, types and sometimes logic are reconstructed and can be wrong.
- You still need assembly to check the guess, to read what the decompiler gets wrong, and to work in a debugger.

## What it is

:::beginner
Two ways to ship a program:

- **Native**: the program is translated all the way to CPU instructions before you get it. Like a book translated into your language. Reading it back into the original language is hard.
- **Managed**: the program is shipped in an in-between language. A helper on your computer (a runtime) translates it at the last moment. Like a book written in a clear international language with notes in the margin. Reading it back is easy.

C and C++ are usually native. C# and VB.NET become .NET managed code. Java becomes Java bytecode.
:::

:::intermediate
| | Native (C, C++) | .NET (C#, VB.NET, F#) | Java |
|---|---|---|---|
| Shipped as | x86/x64 machine code | CIL (IL) bytecode + metadata in a PE | Bytecode in `.class` files, often in a `.jar` |
| Runs on | The CPU directly | The CLR, which compiles IL to machine code at runtime (JIT) | The JVM |
| Names kept? | No (except imports, exports, debug info) | Yes: namespaces, classes, methods, fields | Yes: classes, methods, fields |
| Decompiles to | Pseudocode (approximate) | Near-original C# | Near-original Java |
| Main tools | Ghidra, IDA, Binary Ninja | dnSpy, ILSpy, dotPeek | JD-GUI |
:::

:::advanced
.NET runtime pieces, as seen by an analyst:

- **CLR** (Common Language Runtime): loads the assembly, verifies it, runs the **JIT** compiler, manages memory with a garbage collector, handles exceptions and reflection.
- **IL** (Intermediate Language, also CIL or MSIL): a stack-based bytecode. Example: `ldstr` (opcode `0x72`) pushes a string, `call` (`0x28`) calls a method, `ret` (`0x2A`) returns.
- **Metadata**: tables (TypeDef, MethodDef, Field, MemberRef, ...) and heaps (`#Strings` for names, `#US` for user strings in UTF-16LE, `#Blob`, `#GUID`). The metadata root begins with the signature `BSJB` (`42 53 4A 42`).

Edge cases: **ReadyToRun** assemblies contain both IL and precompiled native code. **Native AOT** .NET programs are compiled fully to native code and contain no IL to decompile, so they must be treated like native programs.
:::

::diagram[compile-pipeline]

## Why it exists

:::beginner
Managed code makes programmers' lives easier: memory is cleaned up automatically, and the same program runs on many machines. The price, for the author, is that the program is easy to read back. For an analyst, that is good news.
:::

:::intermediate
Why it matters in malware analysis:

- Many malware families are written in .NET because it is quick to develop.
- A .NET sample can often be understood in minutes with a decompiler, versus hours for the same logic in native assembly.
- Real supply-chain incidents have used .NET code inside trusted products, so this skill is not only for simple samples.

So the very first identification step (native or managed?) decides your whole plan.
:::

:::advanced
Native decompilers exist because reading thousands of assembly lines is slow. They lift machine code into an intermediate form, recover control flow (if, loops, switch), infer types and variables, and print C-like code. They work well on normal compiler output and badly on obfuscated or hand-written code. AI assistants are also good at explaining assembly and pseudocode, but they share the same weakness: confident output that may be wrong. Verification against the instructions stays your job.
:::

## How it works: recognising a .NET file

:::beginner
Signs of a .NET program:

- DIE says ".NET" or names a .NET version.
- It imports only one function: `_CorExeMain` from `mscoree.dll`.
- Its strings include `mscorlib`, `System.`, `.ctor`.
:::

:::intermediate
Header evidence in a small .NET EXE, `trainer01.exe`:

| Field | Value | Meaning |
|---|---|---|
| Machine | `0x014C` | x86 (also used for "Any CPU" assemblies) |
| Sections | `.text`, `.rsrc`, `.reloc` | Typical .NET layout |
| Import directory | One DLL: `mscoree.dll`, one function: `_CorExeMain` | Hands control to the CLR |
| Data directory 14 (CLR) | RVA `0x2008`, size `0x48` | The CLR header (`IMAGE_COR20_HEADER`, 72 bytes) |
| Entry point code | `FF 25 00 20 40 00` | `jmp dword ptr [402000h]`, through the IAT slot of `_CorExeMain` |

A DLL imports `_CorDllMain` instead.

The imports say nothing about capabilities here. All real API use goes through .NET classes (`System.Net.WebClient`, `Microsoft.Win32.Registry`), which you see in the decompiler, or through P/Invoke declarations.
:::

:::advanced
`IMAGE_COR20_HEADER` key fields: `cb` (size, 72), runtime version, **MetaData** (RVA and size of the metadata root), **Flags**, **EntryPointToken**, Resources, StrongNameSignature.

Flags worth decoding:

| Flag | Value | Meaning |
|---|---|---|
| COMIMAGE_FLAGS_ILONLY | 0x00000001 | Pure IL, no native code |
| COMIMAGE_FLAGS_32BITREQUIRED | 0x00000002 | Must run as 32-bit |
| COMIMAGE_FLAGS_STRONGNAMESIGNED | 0x00000008 | Strong-name signed |
| COMIMAGE_FLAGS_NATIVE_ENTRYPOINT | 0x00000010 | Entry point is native code |
| COMIMAGE_FLAGS_32BITPREFERRED | 0x00020000 | Any CPU, but prefer 32-bit |

`EntryPointToken` is a metadata token. `0x06xxxxxx` refers to a MethodDef (the `Main` method). Mixed-mode assemblies (C++/CLI) contain both IL and native code: decompile the IL part, disassemble the native part.

**P/Invoke** lets .NET code call Win32 APIs directly. Decompiled code then shows declarations such as `[DllImport("kernel32.dll")] static extern IntPtr VirtualAlloc(...)`. These are the managed equivalent of an import table, and the capability table from imports-exports applies to them.
:::

::widget[pe-explorer]

## How it works: decompiling .NET and Java

:::beginner
Open the file in dnSpy or ILSpy. On the left you see a tree: namespaces, classes, methods. Click a method and read C# code. Search for strings such as `MIH{` or `http`.
:::

:::intermediate
A workflow in dnSpy:

1. File, Open, choose the sample.
2. Right click the assembly, "Go to Entry Point". That is `Main`.
3. Read `Main` and follow calls by clicking method names.
4. Use Edit, Search Assemblies (search for strings, types, methods).
5. Analyse a method ("Analyze" shows who calls it and what it calls).
6. Look at Resources: .NET assemblies often embed files as managed resources.

What the IL and the decompiled code look like for one line:

```text
// IL
IL_0000: ldstr     "MIH{il_is_readable}"
IL_0005: call      void [mscorlib]System.Console::WriteLine(string)
IL_000a: ret

// Decompiled C#
Console.WriteLine("MIH{il_is_readable}");
```

dnSpy can also **debug** .NET code with breakpoints in the decompiled view. That is dynamic analysis, so do it inside the VM. The original dnSpy project is archived; maintained forks exist.

**Java**: `.class` files start with `CA FE BA BE`. A `.jar` is a ZIP. Open it in JD-GUI to browse packages and classes as Java source.
:::

:::advanced
.NET obfuscators fight decompilers:

- **Renaming**: classes and methods become unreadable names or non-printable characters.
- **String encryption**: literals replaced by calls like `Class7.smethod_3(1234)` that decrypt at runtime.
- **Control-flow obfuscation**: `switch`-based state machines that make the decompiled code hard to follow.
- **Resource encryption and embedded assemblies** loaded with `Assembly.Load(byte[])`.

Signs in metadata: names that are all similar random strings, a `ConfusedByAttribute`-style marker type, or a very large `<Module>` static constructor (`.cctor`) that runs first. Deobfuscation tools exist for common obfuscators. If none works, the dynamic route is to break after the decrypt method returns, or after `Assembly.Load`, and save the decrypted bytes.

`Assembly.Load(byte[])` in decompiled code is the managed equivalent of an in-memory loader: the byte array is another .NET assembly. Find where the array comes from (a resource, a download, a decoded string).
:::

## How it works: native decompilers and their limits

:::beginner
For C and C++ programs, tools like Ghidra and IDA can show C-like code. It is a helpful translation, but it is a guess. The original names are gone. The tool invents names like `local_10` or `FUN_00401a20`.
:::

:::intermediate
What a native decompiler shows for a password check in `trainer01_native.exe`:

```c
/* Ghidra-style pseudocode (display only) */
undefined4 FUN_00401a20(char *param_1)
{
  int iVar1;
  iVar1 = _strcmp(param_1, "s3cr3t");
  if (iVar1 == 0) {
    FUN_00401b10("MIH{%s}\n", &DAT_00405d80);
    return 1;
  }
  _puts("Wrong.");
  return 0;
}
```

It is readable, and probably right here. Your job is to:

- rename functions and variables (`FUN_00401a20` to `check_password`),
- fix types (`param_1` is a `char *`),
- and check key decisions against the assembly.
:::

:::advanced
Where pseudocode goes wrong:

| Problem | Cause | How to check |
|---|---|---|
| Wrong number of parameters | Unknown calling convention, registers mistaken for arguments | Look at pushes and `ret N` in assembly |
| Wrong types (int vs pointer) | Types are inferred from use | Look at how the value is dereferenced |
| Missing code | Code reached only through computed jumps or exceptions | Graph view, cross-references |
| Merged or split functions | Wrong function boundaries | Check prologue and `ret` in disassembly |
| Strange arithmetic | Optimisations (multiply by magic constant instead of divide) | Recognise the pattern in assembly |
| Nonsense output | Obfuscation, junk code, overlapping instructions | Read the instructions, step in a debugger |
| Library code shown as unknown functions | Statically linked runtime | Signature matching (FLIRT in IDA, function ID in Ghidra) |

A decompiler is a "magic button". You want to be the person who knows when the magic failed.
:::

## In memory and in the CPU

:::beginner
The CPU never runs IL or Java bytecode directly. The runtime translates it into normal CPU instructions while the program runs.
:::

:::intermediate
In a native debugger attached to a .NET process you see `clr.dll` or `coreclr.dll` and JIT-generated code in anonymous memory regions. That is why .NET debugging is done in a managed debugger such as dnSpy, which understands methods and variables.
:::

:::advanced
JIT output lives in executable memory not backed by a file, which looks similar to injected code in a memory scanner. Context matters: a process with the CLR loaded is expected to have such regions. Malware sometimes uses this to blend in, by running its native payload inside a .NET host process.
:::

## In code and in assembly

The same logic in three forms. Native assembly (32-bit, MSVC style):

```asm
push    offset aS3cr3t          ; "s3cr3t"
push    [ebp+arg_0]             ; user input
call    _strcmp
add     esp, 8                  ; cdecl: caller cleans 2 arguments
test    eax, eax
jnz     short wrong
push    offset unk_405D80
push    offset aMihS            ; "MIH{%s}\n"
call    sub_401B10
add     esp, 8
mov     eax, 1
jmp     short done
wrong:
push    offset aWrong           ; "Wrong."
call    _puts
add     esp, 4
xor     eax, eax
done:
```

:::intermediate
Mapping to the pseudocode: `test eax, eax` / `jnz` is `if (iVar1 == 0)`. `add esp, 8` after the call shows `cdecl` with two arguments, which confirms the decompiler's parameter count. `xor eax, eax` sets the return value 0.
:::

:::advanced
Why learn assembly if a decompiler exists:

- The debugger shows assembly, not pseudocode. Patching, breakpoints and tracing happen at instruction level.
- Exam questions and real samples hide logic in places decompilers handle badly: flag checks that compare one byte at a time with flags, XOR loops with odd indexing, anti-debug tricks.
- Knowing the instruction-level truth lets you spot when the decompiler simplified away something important, such as a check on a carry flag after a `sub`.
:::

```asm-run
; how cmp/jnz decide: change the 5 to 7 and step again
mov eax, 5          ; pretend strcmp returned 0 (equal) or not
mov ebx, 5
cmp eax, ebx        ; sets ZF = 1 when equal
jnz wrong
mov ecx, 1          ; "correct" path
jmp done
wrong:
mov ecx, 0          ; "wrong" path
done:
hlt
```

::widget[triage]

## How to observe it

:::beginner
- DIE: look for ".NET" in the output.
- pestudio: imports show only `mscoree.dll`.
- dnSpy or ILSpy: open and browse.
:::

:::intermediate
- PE-bear: data directory 14 non-zero, CLR header fields shown.
- A wide strings pass finds .NET user strings (the `#US` heap is UTF-16LE).
- Ghidra or IDA for native code: let auto-analysis finish before reading.
:::

:::advanced
- In .NET, check the module initializer (`<Module>..cctor`) and static constructors first: they run before `Main`.
- For native code, compare the decompiler's view of a function with its graph view when the logic looks odd.
:::

## Interpreting what you see

| Observation | Meaning | Next step |
|---|---|---|
| CLR directory non-zero, `_CorExeMain` import | .NET assembly | dnSpy or ILSpy |
| CLR directory zero, normal imports | Native program | Ghidra or IDA |
| `.jar` or `CA FE BA BE` | Java | JD-GUI |
| .NET with random names and decrypt calls | Obfuscated .NET | Deobfuscator or break after decrypt |
| `Assembly.Load(byte[])` | Loads another assembly from memory | Find and dump the byte array |
| .NET file without IL (Native AOT) | Native code with .NET runtime pieces | Native tools |

## Common mistakes

:::mistake "Pseudocode is the source code"
Decompiler output is a reconstruction. Names, types and sometimes structure are guesses. Treat it as a map and check the important turns against the assembly.
:::

:::beginner
- Opening a .NET file in IDA first and drowning in runtime stubs.
- Assuming one import means "harmless".
:::

:::intermediate
- Skipping the static constructors in .NET.
- Forgetting that dnSpy debugging runs the sample.
:::

:::advanced
- Trusting the decompiler's parameter count without checking the calling convention.
- Missing native payloads inside mixed-mode or Native AOT files.
:::

## How it connects

- Build pipelines and runtimes: `building-software`.
- Import table evidence for .NET: `imports-exports`.
- Assembly reading: `c-to-assembly-patterns`, `calling-conventions`.
- Disassembler workflow and cross-references: `disassembler-workflow`.
- Obfuscated strings and control flow: `obfuscation-indicators`.

:::exam Exam speed
Check for .NET in the first minute. If it is .NET, go straight to dnSpy or ILSpy: search for the flag prefix and for `string`, `byte[]` and `Xor`. If it is native, use the decompiler to find the right function quickly, then confirm the decision instructions in the disassembly.
:::

## You should now be able to

- Explain the difference between native and managed code, and between IL, the CLR and the JIT.
- Recognise a .NET PE from its single `mscoree.dll` import, its CLR data directory and its entry stub.
- Decompile a .NET assembly with dnSpy or ILSpy and a Java archive with JD-GUI.
- Recognise .NET obfuscation and the `Assembly.Load(byte[])` pattern.
- Use a native decompiler and list five ways its pseudocode can be wrong.
- Explain why assembly skills remain necessary even with good decompilers.
