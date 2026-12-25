---
id: dlls-and-apis
title: DLLs and the Windows API
track: windows
order: 5
minutes: 45
summary: Name what the common system DLLs do, read A, W and Ex suffixes, run a DLL export with rundll32, explain DllMain, and turn a DLL without exports into an EXE by clearing one header bit.
prereqs: loading-an-image, building-software
concepts: dll, export, import, windows-api, dllmain, rundll32, ordinal, service-dll, coff-header, dynamic-linking
tools: pe-bear, cff-explorer, hxd, x32dbg, pestudio
labs: lab-dll-flip, lab-imports
---

## In short

- A **DLL** (dynamic-link library) is a PE file full of functions that other programs load and call. It has the same format as an EXE, with one header bit set.
- A DLL offers functions through its **export** table. Programs name what they need in their **import** table.
- The Windows API lives in system DLLs: `kernel32`, `kernelbase`, `ntdll`, `user32`, `gdi32`, `advapi32`, `ws2_32`, `wininet`, `shell32` and the C runtime.
- Name suffixes matter: `A` takes ANSI strings, `W` takes UTF-16 strings, `Ex` is an extended version with more options.
- To run a DLL in a lab: call an export with `rundll32.exe`, or, if it has no exports, clear the `IMAGE_FILE_DLL` flag (`0x2000`) so it runs as an EXE.

## What it is

:::beginner
Think of a toolbox that many workers share.

- The **DLL** is the toolbox.
- The **exports** are the labels on the drawers: "hammer", "saw".
- A program's **imports** are its list: "I need a hammer from toolbox kernel32".

Many programs use the same toolbox at the same time. Nobody needs their own copy.
:::

:::intermediate
- A DLL is a PE image with `IMAGE_FILE_DLL` (`0x2000`) set in the COFF header Characteristics.
- It usually has an **export directory**: a list of functions by name and by number (ordinal).
- It can have an entry point. For a DLL, the entry point is the initialisation routine, called `DllMain` in source code.
- A DLL cannot be double-clicked to run. Something must load it: a program's import table, `LoadLibrary`, `rundll32.exe`, `regsvr32.exe` or a service host.
:::

:::advanced
The real export table of the training file `helper.dll`:

| Field | Value |
|---|---|
| Name | `helper.dll` |
| Base (first ordinal) | `1` |
| NumberOfFunctions | `7` |
| NumberOfNames | `3` |
| `Install` | ordinal 1, RVA `0x14D0` |
| `Uninstall` | ordinal 2, RVA `0x14D6` |
| `GetVersionInfo` | ordinal 3, RVA `0x14DC` |
| (no name) | ordinal 7, RVA `0x14E2` |

- `AddressOfFunctions` has 7 slots. Slots 4 to 6 are 0 (unused ordinals). Ordinal = Base + slot index.
- Names are found through two parallel arrays: `AddressOfNames` (sorted name RVAs) and `AddressOfNameOrdinals` (slot index for each name).
- Ordinal 7 has no name. It can only be imported or called by number. Tools list it as `Ordinal_7` or `#7`. Hiding functions this way is common in samples.
:::

## Why it exists

:::beginner
- **Less disk and memory**: one copy of the code serves every program.
- **Easy updates**: fix the DLL, every program gets the fix.
- **Modules**: a big program can be split into parts.
:::

:::intermediate
- Windows itself is built this way. A program never talks to the kernel directly. It calls documented functions in system DLLs.
- Malware uses the same model. Many samples are delivered as DLLs, loaded by a legitimate program or by `rundll32.exe`, so that no unknown EXE appears in the process list.
:::

## How it works

### Common system DLLs and what they do

:::beginner
| DLL | In one line |
|---|---|
| `kernel32.dll` | Files, processes, threads, memory |
| `user32.dll` | Windows, buttons, messages, keyboard and mouse |
| `advapi32.dll` | Registry, services, security |
| `ws2_32.dll` | Network sockets |
| `wininet.dll` | Web requests (HTTP, FTP) |
| `ntdll.dll` | The lowest layer, the door to the kernel |
:::

:::intermediate
| DLL | Purpose | APIs an analyst notices |
|---|---|---|
| `kernel32.dll` | Core Win32: files, processes, memory, modules | `CreateFileW`, `CreateProcessW`, `VirtualAlloc`, `LoadLibraryA`, `GetProcAddress` |
| `kernelbase.dll` | The real implementation behind most kernel32 functions | Same names, kernel32 often forwards here |
| `ntdll.dll` | Native API, loader, runtime helpers | `NtCreateFile`, `NtWriteVirtualMemory`, `RtlDecompressBuffer`, `LdrLoadDll` |
| `user32.dll` | Windows, messages, input, hooks | `MessageBoxW`, `SetWindowsHookExA`, `GetAsyncKeyState`, `FindWindowA` |
| `gdi32.dll` | Drawing and bitmaps | `BitBlt`, `CreateCompatibleBitmap` (screen capture) |
| `advapi32.dll` | Registry, services, tokens, old CryptoAPI | `RegSetValueExW`, `CreateServiceW`, `OpenProcessToken`, `CryptEncrypt` |
| `ws2_32.dll` | Winsock, raw network | `WSAStartup`, `socket`, `connect`, `send`, `recv` |
| `wininet.dll` | High-level HTTP and FTP client | `InternetOpenA`, `InternetOpenUrlA`, `HttpSendRequestA` |
| `msvcrt.dll`, `ucrtbase.dll` | C runtime | `printf`, `malloc`, `strcpy`, `fopen` |
| `shell32.dll` | Shell: run files, special folders | `ShellExecuteW`, `SHGetFolderPathW` |

Others you will meet: `urlmon.dll` (`URLDownloadToFileA`), `winhttp.dll`, `crypt32.dll`, `bcrypt.dll`, `ole32.dll`, `wsock32.dll` (older sockets).
:::

:::advanced
- Since Windows 7, much of kernel32 is a thin layer. Its exports forward to `kernelbase.dll` or `ntdll.dll`. A debugger breakpoint on `kernel32.CreateFileW` may never hit, because the call goes through a stub into `kernelbase.CreateFileW`. Set breakpoints on the kernelbase function.
- `user32.dll` and `gdi32.dll` send their system calls through `win32u.dll` to `win32k.sys`, not through ntdll.
- One API alone proves nothing. Capabilities show in **combinations**: `VirtualAllocEx` plus `WriteProcessMemory` plus `CreateRemoteThread` suggests injection. `SetWindowsHookExA` or a loop of `GetAsyncKeyState` suggests keyboard capture.
:::

### A, W and Ex

:::beginner
- `A` at the end: the function takes normal 1-byte-per-character text (ANSI).
- `W` at the end: the function takes wide text, 2 bytes per character (UTF-16).
- `Ex` at the end: a newer, extended version with extra options.
:::

:::intermediate
| Name | Meaning |
|---|---|
| `MessageBoxA` | Strings are ANSI (the system code page) |
| `MessageBoxW` | Strings are UTF-16LE |
| `CreateWindowExW` | Extended version of `CreateWindowW` (extra style argument), wide strings |
| `RegSetValueExA` | Extended registry write (the old `RegSetValueA` is limited), ANSI |
| `VirtualAllocEx` | Like `VirtualAlloc`, but in **another** process (takes a process handle) |

- In source code, `CreateFile` without a suffix is a macro. It becomes `CreateFileW` when the project uses Unicode (the default today), otherwise `CreateFileA`.
- `A` functions usually convert their strings to UTF-16 and call the `W` version. Breaking on the `W` function catches both.
- The suffix tells you which strings to search for. A sample that imports `RegOpenKeyExW` stores its key names as UTF-16, so an ASCII-only strings search misses them.
:::

:::advanced
- `Ex` does not have one fixed meaning. Sometimes it adds parameters (`CreateWindowExW`), sometimes it targets another process (`VirtualAllocEx`, `VirtualProtectEx`), sometimes it is asynchronous (`ReadFileEx`). Read the documentation of the exact function.
- Some suffixes combine: `ExA`, `ExW` (`RegCreateKeyExW`). C runtime and Winsock functions have no A or W versions.
:::

### DllMain

:::beginner
When a DLL is loaded, Windows calls its start function, `DllMain`, to say "you have just been loaded". It calls it again when the DLL is unloaded. The DLL can do setup work there.
:::

:::intermediate
```c
BOOL WINAPI DllMain(HINSTANCE hinstDLL, DWORD fdwReason, LPVOID lpvReserved);
```

| `fdwReason` | Value | When |
|---|---|---|
| `DLL_PROCESS_DETACH` | `0` | DLL is unloaded or the process ends |
| `DLL_PROCESS_ATTACH` | `1` | DLL is loaded into the process |
| `DLL_THREAD_ATTACH` | `2` | A new thread starts in the process |
| `DLL_THREAD_DETACH` | `3` | A thread ends cleanly |

- Returning `FALSE` for `DLL_PROCESS_ATTACH` makes the load fail.
- `DisableThreadLibraryCalls(hinstDLL)` stops the thread notifications. Many DLLs call it first.
- `DllMain` runs **as soon as the DLL is loaded**, before any export is called. Any code in `DLL_PROCESS_ATTACH` runs even if you only load the DLL.
:::

:::advanced
In assembly, the reason check usually looks like this (stdcall, three arguments, `ret 0Ch`):

```asm
DllEntry:
  push  ebp
  mov   ebp, esp
  cmp   dword ptr [ebp+0Ch], 1      ; fdwReason == DLL_PROCESS_ATTACH ?
  jne   short not_attach
  push  dword ptr [ebp+8]           ; hinstDLL
  call  dword ptr [__imp__DisableThreadLibraryCalls@4]
not_attach:
  mov   eax, 1                      ; TRUE
  pop   ebp
  ret   0Ch
```

- `[ebp+8]` is `hinstDLL` (the DLL's own base address), `[ebp+0Ch]` is `fdwReason`, `[ebp+10h]` is `lpvReserved`.
- `lpvReserved` is NULL for a load by `LoadLibrary` and non-NULL for a load through the import table at process start.
- `DllMain` runs while the loader holds an internal lock. Well written DLLs do little there. A `DllMain` that starts threads, connects to the network or loads more libraries is a sign the author wanted code to run on load.
:::

## Running a DLL in the lab

:::warn Lab only
Run samples only inside your isolated analysis VM, with a snapshot ready. Loading a DLL runs its `DllMain` immediately.
:::

### rundll32 with an export

:::beginner
`rundll32.exe` is a Windows program that loads a DLL and calls one function in it. You give it the DLL name and the function name, separated by a comma.
:::

:::intermediate
Syntax (no space after the comma):

```cmd
rundll32.exe <path to dll>,<export name> [arguments]
```

Examples with the harmless training DLL:

```cmd
rundll32.exe C:\lab\helper.dll,Install
rundll32.exe C:\lab\helper.dll,#7
rundll32.exe C:\lab\helper.dll,Install C:\lab\out
```

- `#7` calls an export by ordinal. Use it for exports with no name.
- Anything after the export name is passed as a command line string to the export.
- On 64-bit Windows, a 32-bit DLL needs the 32-bit rundll32: `C:\Windows\SysWOW64\rundll32.exe`. The one in `System32` is 64-bit.
- First list the exports with PE-bear, CFF Explorer or pestudio. Export names like `Install`, `ServiceMain`, `Start` or `DllRegisterServer` tell you how the author expected the DLL to be run.
:::

:::advanced
- rundll32 calls the export as `void CALLBACK Fn(HWND hwnd, HINSTANCE hinst, LPSTR lpszCmdLine, int nCmdShow)`. An export with a different signature may still run, but the arguments are wrong for it and the stack can end up unbalanced.
- rundll32 first loads the DLL, so `DllMain` runs even if the export name is wrong. It then shows an error that the entry point was not found. A typo still executes the attach code.
- `regsvr32.exe` loads a DLL and calls `DllRegisterServer`. `regsvr32 /u` calls `DllUnregisterServer`. Both are also used to start malicious DLLs, so they show up in process trees.
- In x32dbg you can open a DLL directly. It uses a small loader process and stops at the DLL's entry point. You can then set EIP to an export, or call one, under full control.
:::

### DLLs without exports

:::intermediate
- A normal library DLL has exports. A DLL with **no exports** is unusual. Its only code path is `DllMain`. That is often a sign it is meant to be injected or loaded by something else and to act on load.
- To study it you can load it (with x32dbg, or rundll32 with any name, which still runs `DllMain`) or convert it into an EXE.
:::

### Service DLLs

:::intermediate
- Many Windows services are DLLs that run inside `svchost.exe`. The service's registry key points to `svchost.exe -k <group>`, and the DLL path is in the value `Parameters\ServiceDll`.
- Such a DLL exports `ServiceMain`, which the service host calls.
- Some samples ship an export like `InstallService` that writes these keys for themselves. An analyst sees this as `CreateServiceW` or `RegSetValueExW` with `ServiceDll` in the strings. More on this in the services lesson.
:::

### Turning a DLL into an EXE (the DLL flip)

::widget[hex-viewer]

:::beginner
The only thing that tells Windows "this file is a DLL" is one bit in the header. If you clear that bit and rename the file to `.exe`, Windows runs it like a program. Its start function (normally `DllMain`) then runs as the program's entry point.
:::

:::intermediate
Where the bit is:

1. At file offset `0x3C`, read `e_lfanew` (4 bytes, little-endian). It is the offset of the `PE\0\0` signature.
2. The COFF file header starts right after the signature. **Characteristics** is at `e_lfanew + 0x16` (2 bytes).
3. Clear `0x2000` (`IMAGE_FILE_DLL`) in that value.

Worked example with the training file `noexports.dll`:

| Step | Value |
|---|---|
| Bytes at `0x3C` | `80 00 00 00`, so `e_lfanew = 0x80` |
| Signature at `0x80` | `50 45 00 00` (`PE\0\0`) |
| Characteristics offset | `0x80 + 0x16 = 0x96` |
| Bytes at `0x96` | `0E 23`, value `0x230E` |
| Clear `0x2000` | `0x230E AND NOT 0x2000 = 0x030E` |
| New bytes at `0x96` | `0E 03` |

So in HxD you change the single byte at offset `0x97` from `23` to `03`, save as `noexports.exe`, and run it in the VM.

What `0x230E` means:

| Bit | Name | Set? |
|---|---|---|
| `0x0002` | `EXECUTABLE_IMAGE` | yes |
| `0x0004` | `LINE_NUMS_STRIPPED` | yes |
| `0x0008` | `LOCAL_SYMS_STRIPPED` | yes |
| `0x0100` | `32BIT_MACHINE` | yes |
| `0x0200` | `DEBUG_STRIPPED` | yes |
| `0x2000` | `DLL` | yes, then cleared |

A DLL built with Microsoft's linker often shows `0x2102`. Stored as `02 21`. Clearing the DLL bit gives `02 01`: the second byte goes from `21` to `01`.
:::

:::advanced
- After the flip, the loader treats the file as the main image. It calls `AddressOfEntryPoint` like an EXE entry point, with no `DllMain` arguments. `fdwReason` is then whatever value happens to be on the stack. Many DLL entry routines still reach the attach path, some exit at once. Check in a debugger.
- Exports are never called after a flip. If the interesting code is in an export, use rundll32 or a debugger instead.
- The PE checksum does not need fixing for user-mode images. Signature checks fail, which does not matter in a lab.
- A DLL that relies on `hinstDLL` (for example to load its own resources) may behave differently after the flip, because it receives a wrong value.
- `0x2000` in Characteristics is `IMAGE_FILE_DLL`. Do not confuse it with `0x2000` in DllCharacteristics, which is `WDM_DRIVER`. Different fields, same number.
:::

::widget[pe-explorer]

## In memory and in the CPU

::diagram[import-resolution]

:::beginner
A DLL is loaded once into a process, even if many parts of the program use it. Windows keeps a counter. The DLL is removed only when the counter goes back to zero.
:::

:::intermediate
- A loaded DLL is an image region, like the EXE: headers, then `.text` (RX), `.rdata` (R), `.data` (RW) and so on, each at `base + VirtualAddress`.
- Its module handle (`HMODULE`) is simply its base address. `LoadLibraryA` returns it, and `GetModuleHandleA` looks it up without loading.
- Every `LoadLibrary` adds one to the DLL's load count. `FreeLibrary` subtracts one. At zero, `DllMain` is called with `DLL_PROCESS_DETACH` and the image is unmapped.
- The code pages of a system DLL are shared in physical memory by every process that loaded it at the same base.
:::

:::advanced
- `GetProcAddress` does in memory what the loader does at start: it reads the export directory of the mapped DLL, finds the name (binary search in the sorted name array), takes the slot index from `AddressOfNameOrdinals`, reads the RVA from `AddressOfFunctions` and adds the module base.
- If the RVA it finds points inside the export directory itself, it is a forwarder string, and the lookup continues in the named DLL.
- The loader keeps each module in three linked lists reached from `PEB.Ldr`: load order, memory order and initialisation order. Code that walks these lists can find `kernel32.dll` without any import.
:::

## In code and in assembly

:::intermediate
Loading a DLL by hand and finding a function (display only):

```c
HMODULE h = LoadLibraryA("user32.dll");
FARPROC p = GetProcAddress(h, "MessageBoxA");
```

In assembly:

```asm
push  offset aUser32Dll           ; "user32.dll"
call  dword ptr [__imp__LoadLibraryA@4]
push  offset aMessageboxa         ; "MessageBoxA"
push  eax                         ; module handle = base address
call  dword ptr [__imp__GetProcAddress@8]
call  eax                         ; indirect call, target known only at runtime
```

- The module handle returned by `LoadLibraryA` is the DLL's base address.
- When a sample imports almost nothing except `LoadLibraryA` and `GetProcAddress`, the real API list is hidden in strings (sometimes encoded). Look for DLL and function names in the strings output.
:::

::diagram[dynamic-resolution]

## How to observe it

:::intermediate
- **Static**: open the file in PE-bear or CFF Explorer. Check the Characteristics for `DLL`. Read the Exports and Imports tabs. pestudio flags suspicious imports.
- **Running**: in Process Explorer press `Ctrl+D` to list loaded DLLs for a process, with paths. A DLL loaded from `%Temp%` or `%AppData%` into a normal process deserves a look.
- **Debugger**: x32dbg's Symbols tab lists modules and their exports. Breakpoints on exports (`bp kernelbase.CreateFileW`) catch API use.
:::

:::advanced
- In Process Explorer's DLL view, add the columns Base and Image Base. A DLL whose base differs from its image base was relocated. Process Explorer can highlight relocated DLLs.
- Compare a module's path with the expected one. `kernel32.dll` loaded from anywhere but `C:\Windows\System32` (or `SysWOW64` for 32-bit) is wrong.
:::

## Interpreting what you see

:::intermediate
| Observation | Possible meaning |
|---|---|
| Export `ServiceMain` | Designed to run as a service DLL |
| Export `DllRegisterServer` | Designed for `regsvr32` (COM server, or abuse of it) |
| Exports named like a real system DLL | A proxy DLL that forwards calls and adds code |
| No exports at all | Only `DllMain` runs, likely loaded or injected |
| Only `LoadLibraryA`, `GetProcAddress` imported | Hidden imports, resolved at runtime |
| Many `W` imports | Strings will be UTF-16, search for wide strings |
:::

## Common mistakes

:::mistake Calling a wrong export still runs code
Because the DLL is loaded first, `DllMain` runs before rundll32 discovers that the export does not exist. Never test export names on a host machine.
:::

- Using the 64-bit rundll32 for a 32-bit DLL.
- Putting a space after the comma in `rundll32 file.dll, Export`.
- Clearing the wrong `0x2000` (DllCharacteristics instead of COFF Characteristics).
- Editing the first byte instead of the second when the value is stored little-endian.
- Thinking `A` means "advanced". It means ANSI.

:::exam Fast checks in a practical exam
- Given a hex dump of the first `0x100` bytes, find Characteristics and say whether the file is a DLL.
- Write the rundll32 command for a named export and for an ordinal export.
- Say what `DllMain` reason `1` means and where to find it in the stack frame.
:::

## How it connects

- **loading-an-image**: how imports are resolved and when `DllMain` runs.
- **imports-exports** and **pe-overview**: the PE tables in detail.
- **handles-registry-services**: service DLLs and the `ServiceDll` value.
- **running-samples**: running DLL samples safely.
- **anti-analysis** and **obfuscation-indicators**: `GetProcAddress`, hidden imports and encoded API names.

## You should now be able to

- Explain what a DLL is and how it differs from an EXE in the header.
- Name the purpose of kernel32, kernelbase, ntdll, user32, gdi32, advapi32, ws2_32, wininet, the C runtime and shell32.
- Read A, W and Ex suffixes and choose the right strings search.
- Run a DLL export with rundll32 by name and by ordinal, using the right 32-bit binary.
- List the four `DllMain` reasons and their values.
- Clear `IMAGE_FILE_DLL` at `e_lfanew + 0x16` in a hex editor and explain what changes when the DLL runs as an EXE.
