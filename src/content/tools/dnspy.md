---
id: dnspy
name: dnSpy (dnSpyEx) and ILSpy
category: disassembler
platform: Windows (dnSpyEx); Windows, Linux, macOS (ILSpy)
license: Open source (dnSpyEx GPLv3, ILSpy MIT)
website: https://github.com/dnSpyEx/dnSpy
docs: https://github.com/dnSpyEx/dnSpy/wiki
summary: .NET decompilers that turn managed executables back into readable C#, and in dnSpyEx's case also debug and edit them.
lessons: managed-code-decompilation, building-software, obfuscation-indicators, static-methodology
labs: lab-triage-report
---

## Purpose

.NET programs are not compiled to raw x86 code. They contain IL (intermediate language) and rich metadata: class names, method names, types. A .NET decompiler turns that back into C# that is very close to the original source.

- **dnSpy** was the classic tool. Its original repository was archived (read-only) in December 2020.
- **dnSpyEx** is the maintained community fork. It decompiles, debugs and edits .NET and Unity assemblies.
- **ILSpy** is a separate open-source decompiler from the ICSharpCode team. It decompiles but does not debug.

:::beginner
A native program is like a smoothie: the fruit is gone, only taste remains. A .NET program is like a fruit salad: you can still pick out every piece and name it.
:::

## Main capabilities

dnSpyEx:

- Decompile to C# or Visual Basic, and show IL.
- Debug .NET Framework, .NET and Unity assemblies without source code.
- Breakpoints, conditional breakpoints, tracepoints, break on exceptions.
- Edit methods and classes in C#, or edit IL directly, then save the module.
- Hex editor linked to metadata.
- Search assemblies, analyze usage (who calls this method).

ILSpy:

- Decompile to C#, including whole projects.
- Search types, methods and properties. Metadata explorer.
- ReadyToRun support and BAML to XAML decompilation.
- Command-line `ilspycmd` (a dotnet tool) for batch decompilation.

## Install and set up

- dnSpyEx: download from the official releases page of `dnSpyEx/dnSpy` on GitHub. Pick the 32-bit build for 32-bit targets and the 64-bit build for 64-bit targets, so the debugger matches the sample.
- ILSpy: download from the releases page of `icsharpcode/ILSpy` on GitHub, or the Microsoft Store (release versions only).
- Do **not** use the archived original dnSpy builds from random sites.

:::warn Decompiling is safe, debugging is not
Opening an assembly only reads it. Starting the debugger (`F5`) runs the sample. Do that only in the isolated VM with a snapshot.
:::

:::tip Check first that it is .NET
Detect It Easy shows `.NET` or a CLR library line for managed files. A native file opened in dnSpyEx shows almost nothing useful. Use Ghidra or IDA for native code.
:::

## The interface

| Pane | What it shows |
|---|---|
| Assembly Explorer | Assemblies, namespaces, classes, methods |
| Code view | Decompiled C# (or IL) of the selected item |
| Analyzer | Who uses or calls the selected item |
| Debugger windows | Locals, watch, call stack, breakpoints, modules |
| Search | Find types, members or string literals |

dnSpyEx keys (from the dnSpyEx source):

| Key | Action |
|---|---|
| `F5` | Start debugging / continue |
| `Shift+F5` | Stop debugging |
| `F9` | Toggle breakpoint |
| `F10` | Step over |
| `F11` | Step into |
| `Shift+F11` | Step out |
| `Ctrl+Shift+K` | Search assemblies |
| `Ctrl+Shift+R` | Analyze (find uses) |

## Guided walkthrough

The example is `invoice_viewer.exe`, a harmless MIHx01 .NET practice program.

1. Confirm with DiE that the file is .NET.
2. Open dnSpyEx (32-bit build if the sample is 32-bit). Drag the file into the Assembly Explorer.
3. Right-click the assembly and go to the entry point. Read `Main`.
4. Press `Ctrl+Shift+K`. Search for a string such as `licence` or `MIH{`.
5. Click the result. Read the method that uses it.
6. Select the method name and press `Ctrl+Shift+R`. See who calls it.
7. Set a breakpoint with `F9` on the line that compares the input.
8. Press `F5`, accept the start dialog, and enter a test value when the program asks.
9. When it stops, read the Locals window. The expected value is often right there.
10. Optional: open the same file in ILSpy and compare the decompiled output.

## Example input and output

Illustrative output (simulated, shortened) of the code view for a method in `invoice_viewer.exe`:

```csharp
private static bool CheckLicence(string input)
{
    string expected = Encoding.UTF8.GetString(Convert.FromBase64String("TUlIe2RvdG5ldF9pc19yZWFkYWJsZX0="));
    if (input.Trim() == expected)
    {
        Console.WriteLine("Licence accepted");
        return true;
    }
    Console.WriteLine("Invalid licence");
    return false;
}
```

## Interpreting the results

::diagram[compile-pipeline]

:::beginner
- The names (`CheckLicence`, `expected`) come straight from the file's metadata.
- The expected licence is not plain text. It is Base64. Decode it and you get the value.
- `TUlIe2RvdG5ldF9pc19yZWFkYWJsZX0=` decodes to `MIH{dotnet_is_readable}`.
:::

:::intermediate
- Local variable names are not stored in the metadata of release builds. Decompilers invent them, or read them from a PDB if one is present.
- Base64 and simple XOR on strings are common light obfuscation in .NET samples. Decode them in a tool, or let the debugger do it and read the Locals window.
- Look for `Assembly.Load`, `Reflection`, `Process.Start`, `WebClient` and `Registry` calls. They show loading of hidden code, process creation, network and persistence.
:::

:::advanced
- Obfuscators rename everything to unreadable names, encrypt strings and flatten control flow. DiE can name the obfuscator. Debugging and reading values at runtime is often faster than static cleanup.
- A loader may decrypt a second assembly from a resource and call `Assembly.Load(byte[])`. Break on that call and save the byte array from memory as a new file, inside the VM.
- Editing a method and saving creates a new module. The strong-name signature becomes invalid. Use edits only on copies for testing.
- ILSpy and dnSpyEx may decompile the same IL slightly differently. When the C# looks odd, switch the view to IL to see the real instructions.
:::

::widget[encoding-lab]

:::exam What to do fast
- Identify .NET with DiE, open in dnSpyEx, search for the key string, read the compare, decode or debug to get the value.
:::

## Common mistakes

- Opening a native executable in a .NET decompiler.
- Using the 64-bit debugger on a 32-bit-only assembly.
- Pressing `F5` outside the VM "just to see".
- Trusting invented local variable names as if they were the author's.
- Downloading old dnSpy builds from unofficial mirrors.

## Limitations

- Only managed code. Native parts (P/Invoke DLLs, mixed-mode code) need native tools.
- Heavy obfuscation can make the C# unreadable or crash the decompiler.
- dnSpyEx runs on Windows only.
- ILSpy has no debugger.

## Related lessons

- Managed code decompilation
- Building software
- Obfuscation indicators
- Static methodology
