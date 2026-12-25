---
id: imports-exports
title: Imports and exports
track: static
order: 10
minutes: 55
summary: Walk the import directory to the INT, IAT and hint/name entries, resolve exports by name and ordinal, and read imports as capability hints without overstating them.
prereqs: rva-va-offsets, dlls-and-apis
concepts: import, export, iat, int, import-descriptor, hint-name, ordinal, forwarder, delay-import, dynamic-linking, windows-api, imphash, injection, keylogging, persistence
tools: pestudio, pe-bear, cff-explorer, ida-free, ghidra, x32dbg
labs: lab-imports
---

## In short

- **Imports** are the functions a program uses from DLLs. **Exports** are the functions a DLL offers.
- The import directory is an array of 20-byte **IMAGE_IMPORT_DESCRIPTOR** entries, one per DLL, ending with an all-zero entry.
- Each descriptor points to two parallel arrays: the **INT** (import name table, the "wish list") and the **IAT** (import address table, filled by the loader with real addresses).
- An entry names a function either by **name** (through a hint/name entry) or by **ordinal** (top bit set).
- Imports **suggest** capabilities. They do not prove behaviour. Programs can also hide imports with `LoadLibrary` and `GetProcAddress`.

## What it is

:::beginner
A program does not write its own code for everything. To open a file, it asks Windows: "please run `CreateFileA` for me".

- Windows keeps these helper functions in **DLLs** (libraries), such as `kernel32.dll`.
- A program lists the functions it needs in its **import table**. Like a shopping list.
- A DLL lists the functions it offers in its **export table**. Like a shop's catalogue.
- When the program starts, Windows matches the list with the catalogues.

The shopping list tells you a lot. A program that asks for "download a file" and "start a program" probably does both.
:::

:::intermediate
Where the tables live in `invoice_viewer.exe`:

| Item | From | Value |
|---|---|---|
| Import directory | Data directory 1 | RVA `0x6A2C`, size `0x8C` (6 DLLs + terminator) |
| IAT | Data directory 12 | RVA `0x5000`, size `0x15C` |
| Export directory | Data directory 0 | 0 (an EXE usually exports nothing) |

Common DLLs and what they cover:

| DLL | Area |
|---|---|
| `kernel32.dll` | Files, processes, threads, memory, loading libraries |
| `advapi32.dll` | Registry, services, security, older crypto API |
| `user32.dll` | Windows, messages, keyboard and mouse input |
| `gdi32.dll` | Drawing, screenshots |
| `ntdll.dll` | Native API (the layer under kernel32) |
| `ws2_32.dll`, `wsock32.dll` | Sockets |
| `wininet.dll`, `winhttp.dll` | HTTP and FTP |
| `urlmon.dll` | URL download helpers |
| `shell32.dll` | Shell operations, `ShellExecute` |
| `crypt32.dll`, `bcrypt.dll` | Certificates and modern crypto |
| `mscoree.dll` | .NET runtime start |
:::

:::advanced
There are four ways a program links to external code:

| Way | Visible in import table? | Notes |
|---|---|---|
| Static linking | No | Library code is copied into `.text`. Functions appear as unnamed code |
| Normal (load-time) dynamic linking | Yes | Resolved by the loader before the entry point |
| Delay-load | In the delay import directory (index 13) | Resolved on first call by a helper in the runtime |
| Runtime linking | No | `LoadLibraryA` + `GetProcAddress` in code. Names may appear as strings, or be hidden |

Modern Windows also uses **API set** names such as `api-ms-win-core-file-l1-1-0.dll`. These are virtual names that the loader maps to real DLLs (often `kernelbase.dll`). Treat them like the DLL they stand for.
:::

::diagram[import-resolution]

## Why it exists

:::beginner
Sharing code saves space and lets Windows update one DLL for every program. The import table is how a program says which shared code it needs.
:::

:::intermediate
The loader cannot know in advance where each DLL will be in memory (ASLR again). So the program calls imports **indirectly**: it calls through a pointer slot in the IAT. The loader writes the real address into each slot at load time. The program's code never changes.

```asm
call    dword ptr ds:[00405000h]    ; FF 15 00 50 40 00 : call through the IAT slot for CreateFileA
```
:::

:::advanced
Keeping the INT separate from the IAT lets tools and the loader still read the names after the IAT has been overwritten with addresses. Some linkers (older Borland) leave `OriginalFirstThunk` as 0 and keep names only in the IAT. Then, once loaded, the names are gone from memory. Packers rely on similar tricks, and memory dumps then need their imports rebuilt.
:::

## How it works: the import directory

:::beginner
The import directory is a list. One line per DLL. Each line says:

- the DLL's name,
- where its list of function names is,
- where to write the addresses.
:::

:::intermediate
`IMAGE_IMPORT_DESCRIPTOR` (20 bytes):

| Offset | Size | Field | Meaning |
|---|---|---|---|
| 0 | 4 | OriginalFirstThunk | RVA of the INT (names or ordinals) |
| 4 | 4 | TimeDateStamp | 0, or -1 if the import is bound |
| 8 | 4 | ForwarderChain | Used with old-style binding, usually 0 or -1 |
| 12 | 4 | Name | RVA of the DLL name (ASCII) |
| 16 | 4 | FirstThunk | RVA of the IAT for this DLL |

Walk the first descriptor of `invoice_viewer.exe`. Import directory RVA `0x6A2C`, which is in `.rdata` (shift `0x1000`), so file offset `0x5A2C`:

```hex
00005A2C  B8 6A 00 00 00 00 00 00 00 00 00 00 40 6C 00 00
00005A3C  00 50 00 00
```

| Field | Bytes | Value | File offset |
|---|---|---|---|
| OriginalFirstThunk | `B8 6A 00 00` | RVA `0x6AB8` | `0x5AB8` |
| TimeDateStamp | `00 00 00 00` | 0 | |
| ForwarderChain | `00 00 00 00` | 0 | |
| Name | `40 6C 00 00` | RVA `0x6C40` | `0x5C40` holds `KERNEL32.dll` |
| FirstThunk | `00 50 00 00` | RVA `0x5000` | `0x4000` |

So: functions from `KERNEL32.dll`, names listed at `0x6AB8`, addresses to be written at `0x5000` (the start of the IAT).
:::

:::advanced
The INT is an array of 32-bit **thunks** (64-bit in PE32+), ending with 0:

```text
INT at RVA 0x6AB8 (file 0x5AB8):  4E 6C 00 00  5C 6C 00 00  68 6C 00 00  ...  00 00 00 00
                                  0x00006C4E   0x00006C5C   0x00006C68
```

Each thunk:

- **Top bit clear**: bits 0 to 30 are the RVA of a **hint/name** entry.
- **Top bit set** (`0x80000000` in PE32, `0x8000000000000000` in PE32+): the low 16 bits are an **ordinal**.

Hint/name entry at RVA `0x6C4E` (file `0x5C4E`):

```hex
00005C4E  C8 00 43 72 65 61 74 65 46 69 6C 65 41 00        ..CreateFileA.
```

- Hint (2 bytes): `0x00C8`. An index into the DLL's export name table where the loader tries first. A good hint makes lookup faster. A wrong hint only costs a search.
- Name: `CreateFileA`, null-terminated, padded to an even length.

The next entry starts at `0x6C4E + 2 + 12 = 0x6C5C`.

Check the chain: the second thunk must be `0x6C4E + 2 + 12 = 0x6C5C`, and it is. The entry there holds hint `0x0625` and `WriteFile` (10 bytes with the null), so the third starts at `0x6C5C + 2 + 10 = 0x6C68`. The loader follows the thunk values, so if a crafted file makes them disagree with the layout, the thunks win.
:::

## How it works: the loader fills the IAT

:::beginner
Before the program starts, Windows:

1. reads each DLL name and loads that DLL,
2. finds each function in the DLL's export list,
3. writes the function's address into the program's table.

Then the program can call the functions.
:::

:::intermediate
Before and after loading, IAT slot 0 of `KERNEL32.dll`:

| Moment | Value in slot at RVA `0x5000` | Meaning |
|---|---|---|
| On disk | `0x00006C4E` | Same as the INT: points to "CreateFileA" |
| After loading | for example `0x7680A2B0` | Real address of `CreateFileA` in this process |

In a debugger, the dump at `0x00405000` shows the real addresses, and x32dbg labels them `kernel32.CreateFileA`.
:::

:::advanced
Loader steps per descriptor, simplified:

1. Load the DLL named by `Name` (search order rules apply), or reuse it if already loaded.
2. For each thunk in the INT (or the IAT if `OriginalFirstThunk` is 0):
   - by ordinal: index = ordinal - export `Base`, take `AddressOfFunctions[index]`,
   - by name: try `AddressOfNames[hint]`, else binary search the sorted name table, then use `AddressOfNameOrdinals` to get the index.
3. If the resulting RVA lies inside the DLL's export directory, it is a **forwarder** string such as `NTDLL.RtlAllocateHeap`. Load that DLL and resolve again.
4. Write `DLL base + function RVA` into the IAT slot.
5. Any failure stops the process start with an error dialog naming the missing DLL or function.

Bound imports (directory 11) store pre-computed addresses for a specific DLL version. If the timestamps still match, the loader skips step 2. With ASLR this rarely helps today.
:::

::widget[pe-explorer]

## How it works: exports

:::beginner
A DLL publishes its functions in an **export table**. Each export has a number (the **ordinal**) and usually a name.
:::

:::intermediate
`IMAGE_EXPORT_DIRECTORY` (40 bytes):

| Offset | Size | Field |
|---|---|---|
| 0 | 4 | Characteristics (0) |
| 4 | 4 | TimeDateStamp |
| 8 | 2+2 | Major/MinorVersion |
| 12 | 4 | Name (RVA of the DLL's own name) |
| 16 | 4 | Base (first ordinal, usually 1) |
| 20 | 4 | NumberOfFunctions |
| 24 | 4 | NumberOfNames |
| 28 | 4 | AddressOfFunctions (RVA of the EAT: function RVAs) |
| 32 | 4 | AddressOfNames (RVA of an array of name RVAs, sorted) |
| 36 | 4 | AddressOfNameOrdinals (RVA of an array of 16-bit indexes) |

Worked example: `mih-sample-07.dll`.

| Field | Value |
|---|---|
| Name | `mih-sample-07.dll` |
| Base | 1 |
| NumberOfFunctions | 3 |
| NumberOfNames | 2 |
| AddressOfFunctions | `[0x1120, 0x1200, 0x1300]` |
| AddressOfNames | `["ServiceMain", "Start"]` (sorted) |
| AddressOfNameOrdinals | `[1, 0]` |

Resolve `Start`:

1. Find `Start` in the names array: index 1.
2. `AddressOfNameOrdinals[1] = 0`.
3. `AddressOfFunctions[0] = 0x1120`. That is the RVA of `Start`.
4. Its ordinal is `0 + Base = 1`.

Resolve `ServiceMain`: names index 0, name ordinal `1`, function RVA `0x1200`, ordinal `2`.

The third function (`0x1300`, ordinal `3`) has **no name**. It can only be imported by ordinal 3.
:::

:::advanced
**Forwarders.** If a function RVA falls inside the export directory's own range (data directory 0's RVA to RVA + size), it does not point to code. It points to an ASCII string `DLLNAME.FunctionName` or `DLLNAME.#ordinal`. A well-known case: `HeapAlloc` in `kernel32.dll` forwards to `NTDLL.RtlAllocateHeap`. Tools such as PE-bear show these as "forwarded".

Forwarders are used by DLL **proxying**: a fake DLL with the name of a real one forwards every export to the real DLL, so the program works normally, while the fake DLL's `DllMain` runs extra code. A DLL that forwards almost every export to a DLL with a similar name in another folder is a strong indicator of DLL hijacking.

**Ordinal-only exports** hide function names. In the export table you see only numbers. Importers then show `mih-sample-07.dll!#3`.

**Why "DLLs without exports" are suspicious.** A DLL's purpose is to export functions. A DLL with no export table at all can only do work in `DllMain`, which runs when it is loaded. That fits code that is meant to be injected or side-loaded rather than called. It is not proof (resource-only DLLs also have no exports), but it is worth noting.

**Export names that reveal intent**: `Install`, `ServiceMain`, `DllRegisterServer`, `Start`, `Run`, `Hook`, `KeyProc`. Service DLLs export `ServiceMain`. Control panel items export `CPlApplet`. COM servers export `DllGetClassObject`.
:::

::widget[import-explorer]

## How it works: capabilities suggested by imports

:::warn Imports suggest, they do not prove
Every function below is also used by normal software. A text editor imports `CreateFileA` and `WriteFile`. A browser imports network functions. An installer writes Run keys. Treat each row as a question to answer with strings, code references and dynamic analysis.
:::

:::beginner
Groups of imports can hint at what a program might do:

- network functions: it might talk to the internet,
- registry and service functions: it might make itself start again after reboot,
- functions that touch other processes' memory: it might put code into another program,
- keyboard functions: it might record typing.
:::

:::intermediate
| Possible capability | Typical imports |
|---|---|
| Network, downloader | `InternetOpenA`, `InternetOpenUrlA`, `InternetReadFile`, `URLDownloadToFileA`, `WinHttpOpen`, `WSAStartup`, `socket`, `connect`, `send`, `recv` |
| Persistence | `RegCreateKeyExA`, `RegSetValueExA`, `CreateServiceA`, `StartServiceA`, `ChangeServiceConfigA` |
| Process injection | `OpenProcess`, `VirtualAllocEx`, `WriteProcessMemory`, `CreateRemoteThread`, `QueueUserAPC`, `SetThreadContext`, `ResumeThread` |
| Keylogging | `SetWindowsHookExA` (with hook type 13, `WH_KEYBOARD_LL`), `GetAsyncKeyState`, `GetKeyState`, `GetForegroundWindow`, `GetWindowTextA` |
| Ransomware-like | `CryptEncrypt`, `CryptGenKey`, `BCryptEncrypt`, `FindFirstFileW`, `FindNextFileW`, `MoveFileExW`, `DeleteFileW` |
| Execution | `CreateProcessA`, `WinExec`, `ShellExecuteA` |
| Dropping embedded files | `FindResourceA`, `LoadResource`, `LockResource`, `SizeofResource`, `CreateFileA`, `WriteFile` |
| Discovery | `CreateToolhelp32Snapshot`, `Process32FirstW`, `Process32NextW`, `GetComputerNameA`, `GetUserNameA` |
| Anti-debugging | `IsDebuggerPresent`, `CheckRemoteDebuggerPresent`, `NtQueryInformationProcess`, `OutputDebugStringA` |
| Screen and clipboard | `BitBlt`, `GetDC`, `OpenClipboard`, `GetClipboardData` |
| Privileges | `OpenProcessToken`, `LookupPrivilegeValueA`, `AdjustTokenPrivileges` |
| Hidden imports | Only `LoadLibraryA` and `GetProcAddress` (plus a few memory functions) |

A **combination** is much stronger than a single import. `VirtualAllocEx` + `WriteProcessMemory` + `CreateRemoteThread` together describe the classic remote injection pattern. Any one of them alone means little.
:::

:::advanced
How to raise confidence:

1. **Cross-references.** In IDA or Ghidra, open the Imports window, select `WriteProcessMemory`, press X (IDA) or show references (Ghidra). No references means it is never called directly.
2. **Arguments.** Look at what is pushed before the call. `SetWindowsHookExA` whose first argument is 13 (`push 0Dh`, the last push before the call, since arguments are pushed right to left) is a low-level keyboard hook. With `push 2` (`WH_KEYBOARD`) it is a thread keyboard hook. Other values hook other events, for example 14 (`WH_MOUSE_LL`) for the mouse.
3. **Strings.** A Run-key path near `RegSetValueExA` turns a weak indicator into a hypothesis.
4. **A vs W.** `...A` functions take ASCII strings, `...W` take UTF-16. Run your strings search in the matching encoding.
5. **Native API.** Imports straight from `ntdll.dll` (`NtWriteVirtualMemory`, `NtCreateThreadEx`) by a normal application are less common and often chosen to avoid monitoring of the higher-level functions.

**Hidden imports.** A program can load any function at runtime:

```c
/* display only: how runtime resolution looks in source */
HMODULE k32 = LoadLibraryA("kernel32.dll");
FARPROC p   = GetProcAddress(k32, "WinExec");
```

The import table then shows only `LoadLibraryA` and `GetProcAddress`, and the strings `kernel32.dll` and `WinExec` (if not encoded). The obfuscation-indicators lesson shows how names are hidden further and how to recover them.
:::

::diagram[dynamic-resolution]

## In memory and in the CPU

:::beginner
After loading, the import table is a list of real addresses in memory. Each call to a Windows function jumps through one of these addresses.
:::

:::intermediate
In x32dbg:

- `call dword ptr ds:[<&CreateFileA>]` is how a call through the IAT is displayed.
- Right click, "Follow in Dump" on the IAT slot shows the address.
- Setting a breakpoint on `kernel32.CreateFileA` (command `bp CreateFileA`) catches every call, whichever way the program found the function.
:::

:::advanced
The IAT is a target for monitoring and for tampering. Hooking tools and some malware overwrite IAT slots to redirect calls (IAT hooking). Detect it by comparing each slot with the export address of the named function: a slot that points outside the expected DLL is hooked. Static analysis gives you the expected list; the debugger gives the actual values.
:::

## In code and in assembly

Decode thunks like a PE parser.

```c-run
#include <stdio.h>

void decode_thunk(unsigned int thunk) {
    if (thunk == 0) {
        printf("0x%08X  end of list\n", thunk);
    } else if (thunk & 0x80000000u) {
        printf("0x%08X  import by ordinal %u (0x%X)\n", thunk, thunk & 0xFFFF, thunk & 0xFFFF);
    } else {
        printf("0x%08X  import by name, hint/name entry at RVA 0x%X\n", thunk, thunk & 0x7FFFFFFF);
    }
}

int main(void) {
    unsigned int kernel32_int[] = {0x00006C4E, 0x00006C5C, 0x00006C68, 0};
    unsigned int ws2_32_int[]   = {0x80000073, 0x80000017, 0};
    int i;

    puts("KERNEL32.dll:");
    for (i = 0; i < 4; i++) decode_thunk(kernel32_int[i]);
    puts("WS2_32.dll:");
    for (i = 0; i < 3; i++) decode_thunk(ws2_32_int[i]);
    return 0;
}
```

:::intermediate
`WS2_32.dll` is often imported by ordinal. Ordinal 115 (`0x73`) is `WSAStartup` and ordinal 23 (`0x17`) is `socket`. Tools translate common ones for you.

How imports look at a call site in IDA:

```asm
push    0                    ; hTemplateFile
push    80h                  ; FILE_ATTRIBUTE_NORMAL
push    2                    ; CREATE_ALWAYS
push    0                    ; lpSecurityAttributes
push    0                    ; dwShareMode
push    40000000h            ; GENERIC_WRITE
push    offset FileName      ; "C:\\Users\\Public\\cache.dat"
call    ds:CreateFileA
```
:::

:::advanced
Runtime resolution in assembly:

```asm
push    offset aKernel32Dll   ; "kernel32.dll"
call    ds:LoadLibraryA
push    offset aWinexec       ; "WinExec"
push    eax                   ; hModule
call    ds:GetProcAddress
mov     [ebp+pWinExec], eax   ; function pointer saved
...
call    [ebp+pWinExec]        ; indirect call
```

The indirect `call [ebp+...]` has no name in the disassembly. Rename the variable to `pWinExec` once you have seen which name was passed to `GetProcAddress`. In a debugger, a breakpoint on `GetProcAddress` and a look at `[esp+8]` (the name argument) lists every function resolved this way.
:::

## How to observe it

:::beginner
- pestudio: "imports" tab, with flags for suspicious functions.
- PE-bear: "Imports" tab, one DLL at a time.
:::

:::intermediate
- CFF Explorer: "Import Directory", shows OriginalFirstThunk, FirstThunk and each function's hint.
- IDA: Imports window (View, Open subviews, Imports) and Exports window.
- Ghidra: Symbol Tree, Imports and Exports folders.
- Use the `import-explorer` widget above to practise reading capability hints.
:::

:::advanced
- Check the delay import directory too. Its functions are not in the normal import list.
- Compute imphash and compare it with other samples (see hashing).
- For DLLs, list exports with their ordinals and check for forwarders.
:::

## Interpreting what you see

| Observation | Interpretation | Next step |
|---|---|---|
| 100+ imports from many DLLs | Normal application | Look for unusual combinations |
| 5 to 10 imports, `LoadLibraryA` and `GetProcAddress` | Packed or resolves imports at runtime | Entropy check, strings for DLL names |
| Only `mscoree.dll!_CorExeMain` | .NET program | Decompile with dnSpy or ILSpy |
| Injection trio present and referenced | Possible injection | Dynamic: watch for remote threads |
| DLL with no exports | Meant to run from DllMain | Check DllMain, how it is loaded |
| DLL forwarding all exports | Possible proxy or hijack DLL | Compare with the real DLL's exports |
| Imports by ordinal from a non-system DLL | Hidden function names | Find the DLL and its ordinal map |

## Common mistakes

:::mistake "It imports CreateRemoteThread, so it injects code"
An import is a permission request, not an action. Check that the function is called, with what arguments, and in combination with which other functions. Then confirm dynamically.
:::

:::beginner
- Reading only the DLL names and not the functions.
- Expecting every used function to appear in the import table.
:::

:::intermediate
- Confusing the INT and the IAT in a memory dump: after loading, the IAT holds addresses, not names.
- Forgetting that ordinal = index + Base.
:::

:::advanced
- Missing forwarded exports and treating the forwarder string as code.
- Ignoring delay imports.
:::

## How it connects

- RVA conversion used on every pointer here: `rva-va-offsets`.
- How the loader maps DLLs: `loading-an-image`, `dlls-and-apis`.
- imphash: `hashing`.
- Hidden imports and API hashing: `obfuscation-indicators`.
- Persistence and injection mechanisms: `persistence-concepts`, `process-monitoring`.

:::exam Exam speed
Open the imports first and sort them into the capability table in your head. Then search the strings for matching arguments (a URL for network imports, a registry path for `RegSetValueExA`). Two minutes give you a solid list of hypotheses.
:::

## You should now be able to

- Locate the import directory and walk an IMAGE_IMPORT_DESCRIPTOR to its DLL name, INT and IAT.
- Decode a thunk as import by name or by ordinal, and read a hint/name entry.
- Explain how and when the loader fills the IAT.
- Resolve an export by name and by ordinal using the three export arrays and Base.
- Recognise forwarders, ordinal-only exports and DLLs without exports, and explain why they matter.
- Map imports to possible capabilities and raise or lower confidence with cross-references, arguments and strings.
