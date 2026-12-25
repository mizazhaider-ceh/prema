---
id: running-samples
title: Running EXEs, DLLs and services safely
track: dynamic
order: 3
minutes: 40
summary: Start an EXE from the command line with the right rights and arguments, run a DLL through its exports or as an EXE, recognise service samples, and reset the lab afterwards.
prereqs: dynamic-methodology, imports-exports, dlls-and-apis, handles-registry-services
concepts: process, dll, export, rundll32, service, snapshot, pe-format, coff-header, entry-point, registry, persistence
tools: pe-bear, pestudio, cff-explorer, hxd, process-explorer, procmon
labs: lab-dll-flip, lab-procmon
---

## In short

- Never double click a sample. Run it from `cmd.exe` so you see its output and can pass arguments.
- Decide on purpose whether to run as a normal user or as administrator, and note it.
- A DLL does not run by itself. Find its exports first, then call one with `rundll32.exe file.dll,Export args`.
- A DLL with no useful exports can be run as an EXE by clearing the `IMAGE_FILE_DLL` flag (0x2000).
- Service samples need the service manager. Know what `sc create`, `sc start` and `ServiceDll` mean, then restore the snapshot.

## What it is

:::beginner
Running a sample sounds simple: start the file. But the way you start it changes what you see.

- Double click: a window may flash and vanish. You saw nothing.
- From a command prompt: text stays on screen, and you can add options.

Different file types also start in different ways:

- **EXE**: a program. It can run on its own.
- **DLL**: a library. It needs a host program to load it and call a function in it.
- **Service**: a program that Windows starts in the background through the service manager.
:::

:::intermediate
| Sample type | How it starts | Lab command |
|---|---|---|
| Console EXE | entry point, output to the console | `notes_sync.exe` in cmd |
| GUI EXE | entry point, window | `start /wait invoice_viewer.exe` |
| DLL with exports | host loads it, calls an export | `rundll32.exe mih-sample-07.dll,Start` |
| DLL without exports | only `DllMain` runs on load | flip to EXE, or load with rundll32 and any name |
| Service EXE | service control manager | `sc create` then `sc start` |
| Service DLL | `svchost.exe` loads it, calls `ServiceMain` | usually via the sample's own install export |
:::

:::advanced
The PE header tells you which case you have before you run anything:

- `FileHeader.Characteristics` bit `0x2000` (`IMAGE_FILE_DLL`) set: it is a DLL.
- `OptionalHeader.Subsystem`: 2 is Windows GUI, 3 is Windows console.
- Export directory present with names like `ServiceMain`: likely a service DLL.
- Imports of `StartServiceCtrlDispatcherA/W`: an EXE written to run as a service.
- Imports of `CreateServiceA/W`, `OpenSCManagerA/W`: the sample installs services itself.
:::

## Why it exists

:::beginner
If you start a sample the wrong way, it may do nothing. Then you might think it is harmless. Starting it the right way is part of the analysis.
:::

:::intermediate
Real reasons a sample shows nothing:

- It printed `usage: notes_sync.exe /sync <folder>` and exited. Only visible in cmd.
- It is a DLL. Opening it does not run its code.
- It needs admin rights to write to `HKLM` and silently fails as a normal user.
- It expects to be a service and exits when not started by the service manager.
:::

:::advanced
Samples sometimes check their own context:

- file name (`GetModuleFileName`): a renamed sample may behave differently, so keep the original name when you can
- current directory: dropped files may land next to the sample
- parent process: some expect `explorer.exe`, `svchost.exe` or `services.exe`
- arguments: a switch such as `-k` or `/install` selects a code path

Note every one of these in your evidence log, because they are inputs to the run.
:::

## How it works: EXEs from the command line

:::warn Never double click
Double clicking runs the sample with Explorer as parent, with no console you can read, and with no arguments. Open `cmd.exe`, `cd` into the sample folder, and type the name.
:::

:::beginner
1. Take a snapshot.
2. Start your monitoring tools.
3. Open `cmd.exe`.
4. Go to the sample folder: `cd C:\lab\samples`
5. Run it: `notes_sync.exe`
6. Read anything it prints.
:::

:::intermediate
Useful command line habits:

```cmd
cd C:\lab\samples
notes_sync.exe
notes_sync.exe /help
notes_sync.exe /sync C:\Users\lab\Documents
notes_sync.exe > run1_output.txt 2>&1
start /wait invoice_viewer.exe
echo %ERRORLEVEL%
```

- `> file 2>&1` saves normal and error output to a file.
- A GUI program returns to the prompt immediately. `start /wait` waits until it exits.
- `%ERRORLEVEL%` shows the exit code. A sample that exits with a special code may be telling you which check failed.
:::

:::advanced
**Admin or not**

- With User Account Control, even an admin account runs programs at **medium integrity** by default.
- "Run as administrator" on `cmd.exe` gives **high integrity**. Child processes inherit it.
- Process Explorer can show an `Integrity` column so you can confirm which one the sample got.

Choose on purpose:

- Run 1 as a standard user: realistic for a user who opened an attachment.
- Run 2 as administrator: reveals what the sample does with full rights, such as services and `HKLM` keys.

Write the integrity level into the log. "Wrote to `HKLM\...\Run`" means little without it.
:::

## How it works: DLLs with rundll32

::diagram[loader-steps]

:::beginner
A DLL is a toolbox. It does nothing until a program opens it and uses a tool.

`rundll32.exe` is a Windows program that opens a DLL and calls one named function in it. That function is called an **export**.

So first you find the exports. Then you call one.
:::

:::intermediate
**Step 1: find the exports**

- PE-bear: Exports tab.
- pestudio: exports indicator list.
- CFF Explorer: Export Directory.

Example result for `mih-sample-07.dll`:

| Ordinal | Name | RVA |
|---|---|---|
| 1 | `Install` | `0x1100` |
| 2 | `Start` | `0x1250` |
| 3 | `Uninstall` | `0x1300` |

**Step 2: call an export**

```cmd
C:\Windows\SysWOW64\rundll32.exe mih-sample-07.dll,Start
C:\Windows\SysWOW64\rundll32.exe mih-sample-07.dll,Install C:\lab\out
C:\Windows\SysWOW64\rundll32.exe mih-sample-07.dll,#2
```

- No space between the DLL name, the comma and the export name.
- Anything after the export name is passed to it as a text argument.
- `#2` calls the export with ordinal 2. Useful when exports have no names.
- On 64-bit Windows, `System32` holds the 64-bit tools and `SysWOW64` the 32-bit ones. Use the `SysWOW64` copy for a 32-bit DLL.
:::

:::advanced
What rundll32 actually does:

1. `LoadLibrary` on the DLL. The loader maps it, resolves its imports and calls `DllMain(hinst, DLL_PROCESS_ATTACH, 0)`. **Code in DllMain runs here, before any export.**
2. `GetProcAddress` for the export name (or ordinal).
3. Calls it as `void CALLBACK Export(HWND hwnd, HINSTANCE hinst, LPSTR lpszCmdLine, int nCmdShow)`. `CALLBACK` is stdcall, so the export is expected to remove 16 bytes of arguments.

Consequences:

- Even a wrong export name still runs `DllMain`. Procmon will show the load and anything DllMain did, followed by an error box about the missing entry.
- An export written for a different signature may misread its arguments or unbalance the stack. If the sample crashes right after the export returns, that is a likely reason.
- In Process Explorer the process is named `rundll32.exe`. Filter Procmon on `rundll32.exe`, and check the command line column to know which DLL it hosts.
:::

## How it works: a DLL with no exports

:::beginner
Some DLLs have no exports, or only exports that do nothing useful. All their work is in the start routine. You can trick Windows into treating the DLL as a program by changing one bit in its header.
:::

:::intermediate
The flag lives in the COFF file header, field `Characteristics`:

| Bit value | Name | Meaning |
|---|---|---|
| `0x0002` | `IMAGE_FILE_EXECUTABLE_IMAGE` | file can run |
| `0x0100` | `IMAGE_FILE_32BIT_MACHINE` | 32-bit |
| `0x2000` | `IMAGE_FILE_DLL` | it is a DLL |

Worked example:

- `e_lfanew` (at file offset `0x3C`) = `0x100`.
- The PE signature `PE\0\0` is at `0x100`. The file header starts at `0x104`.
- `Characteristics` is 18 bytes into the file header: `0x104 + 0x12 = 0x116`.
- The two bytes at `0x116` are `02 21`. Little endian, so the value is `0x2102`.
- Clear `0x2000`: `0x2102 AND NOT 0x2000 = 0x0102`.
- Write `02 01` at `0x116`, save as `mih-sample-07.exe`, run from cmd.

```hex
00000110  00 00 00 00 E0 00 02 21   ; before: Characteristics = 0x2102
00000110  00 00 00 00 E0 00 02 01   ; after:  Characteristics = 0x0102
```

`E0 00` just before it is `SizeOfOptionalHeader` = `0xE0`, the normal size for a 32-bit optional header. Seeing it there confirms you are at the right place.
:::

:::advanced
What changes and what does not:

- The loader now calls `AddressOfEntryPoint` as a process entry instead of as `DllMain`. The code there expects three stack arguments (`hinstDLL`, `fdwReason`, `lpvReserved`) and gets whatever is on the initial thread stack. Many simple DllMain routines only check `fdwReason == 1`, so the run may take a different branch. Watch carefully, and compare with a rundll32 run.
- A DLL built for base `0x10000000` with relocations will simply be rebased. One without relocations may fail to load if that address is taken.
- An entry point RVA of `0` means there is no DllMain at all. Flipping the bit then gives nothing to run.
- Edit a copy, never the original, and record the hash of both.

`IMAGE_FILE_DLL` is a header fact, not a different file format. The rest of the PE is identical.
:::

::widget[hex-viewer]

## How it works: services

:::beginner
A service is a background program started by Windows itself, often at boot. Malware likes services because they start automatically and run with high rights.

In the lab you mostly need to **recognise** service samples and observe what they do. You do not build services.
:::

:::intermediate
**An EXE as a service.** The tool is `sc.exe`. Note the space after each `=`; sc requires it.

```cmd
sc create MihDemoSvc binPath= "C:\lab\samples\mih-svc.exe" type= own start= demand
sc start MihDemoSvc
sc query MihDemoSvc
sc stop MihDemoSvc
sc delete MihDemoSvc
```

- `start= demand` means manual start. `auto` would start it at every boot.
- Not every EXE works. A service EXE must call `StartServiceCtrlDispatcher` quickly. A normal program gives error 1053: the service did not respond in time.

**A DLL as a service.** Many services are DLLs hosted by `svchost.exe`. The registry decides which DLL:

```text
HKLM\SYSTEM\CurrentControlSet\Services\<Name>
    ImagePath  = %SystemRoot%\System32\svchost.exe -k <group>
    Start      = 2 (auto) or 3 (demand)
HKLM\SYSTEM\CurrentControlSet\Services\<Name>\Parameters
    ServiceDll = C:\path\to\the.dll
```

The DLL exports `ServiceMain`. Samples of this type usually also export an install routine. In the lab you call that export with rundll32 and **watch** it create these keys, then start the service with `sc start <Name>` or `net start <Name>`.
:::

:::advanced
What the analyst sees:

- Procmon on `services.exe` and `svchost.exe`: `RegCreateKey` under `...\Services\<Name>`, `RegSetValue` on `ImagePath`, `Start`, `Type`, `ServiceDll`.
- Regshot: a whole new key under `Services`, which is one of the clearest persistence signals.
- Process Explorer: a new `svchost.exe -k <group>` child of `services.exe`. Its DLL list (Ctrl+D) contains the sample DLL.
- `Type` value `0x10` = own process, `0x20` = shared process (svchost hosted).
- `Start` value `0` boot, `1` system, `2` automatic, `3` manual, `4` disabled.

Services run as `LocalSystem` by default, the most powerful account. Always restore the snapshot after a service run. A service set to `auto` survives reboots.
:::

## In memory and in the CPU

::diagram[process-states]

:::beginner
- An EXE gets its own process.
- A DLL lives inside another process: `rundll32.exe` or `svchost.exe`.
- So for a DLL, you look for the host process, not the DLL name.
:::

:::intermediate
Process view by case:

| Case | Process you watch | Parent |
|---|---|---|
| EXE from cmd | `notes_sync.exe` | `cmd.exe` |
| DLL via rundll32 | `rundll32.exe` | `cmd.exe` |
| EXE service | `mih-svc.exe` | `services.exe` |
| DLL service | `svchost.exe` | `services.exe` |
:::

:::advanced
In a DLL case the DLL's image base is chosen inside the host's address space. Preferred base `0x10000000` is common for DLLs, but ASLR or a conflict moves it. Check the module base in Process Explorer's DLL view or in the debugger before using addresses from a disassembler.
:::

## In code and in assembly

A typical DllMain skeleton in a disassembler, with the reason check you should look for:

```asm
; mih-sample-07.dll  DllMain(hinstDLL, fdwReason, lpvReserved)
push    ebp
mov     ebp, esp
cmp     dword ptr [ebp+0Ch], 1   ; fdwReason == DLL_PROCESS_ATTACH ?
jnz     short not_attach
call    start_worker             ; work starts on load
not_attach:
mov     eax, 1                   ; TRUE
pop     ebp
retn    0Ch                      ; stdcall, 3 arguments
```

:::beginner
`[ebp+0Ch]` is the second argument, the reason. `1` means "the DLL was just loaded".
:::

:::intermediate
If you see `start_worker` called here, then simply loading the DLL is enough to trigger the behaviour. Any rundll32 call, even with a wrong export name, will run it.
:::

:::advanced
`retn 0Ch` removes 12 bytes: three 4-byte arguments. If you flip the DLL bit and run it as an EXE, `[ebp+0Ch]` reads whatever happens to be on the initial stack. Compare the result with a rundll32 run before trusting it.
:::

## How to observe it

::widget[process-tree]

:::beginner
Before running, write down: file name, hash, how you will start it, user or admin.
:::

:::intermediate
- Procmon filter `Process Name is rundll32.exe` for DLL runs.
- Process Explorer: add the `Command Line` column to tell several rundll32 processes apart.
- Procmon `Load Image` events show the DLL path really loaded.
:::

:::advanced
For a service run, include `services.exe` and `svchost.exe` in your Procmon filter, but only for the run window, and use the `Path contains \Services\` filter to cut noise. Then check the new key in Regshot.
:::

## Interpreting what you see

:::beginner
- An error box from rundll32 does not mean nothing happened. DllMain may already have run.
- Error 1053 for a service means "this EXE is not a service program", not "the sample is safe".
:::

:::intermediate
| Observation | Likely meaning |
|---|---|
| `rundll32` shows "missing entry: Start" | export name wrong, but DllMain ran |
| sample exits instantly, code 0, as user | maybe needs admin or an argument |
| same sample writes `HKLM` keys as admin, `HKCU` as user | it adapts to its rights |
| new `svchost.exe -k` process after an export call | it installed and started a service DLL |
:::

:::advanced
Keep runs comparable. If you run an export as admin and another as user, restore the snapshot between them. Otherwise the second run finds what the first left behind and may skip its install code, giving you a false "nothing happened".
:::

## Common mistakes

:::mistake "The DLL did nothing when I opened it"
Opening a DLL in Explorer runs nothing. Use rundll32 with a real export, or flip the DLL bit.
:::

- Typing `rundll32 file.dll, Start` with a space after the comma.
- Using the 64-bit rundll32 for a 32-bit DLL.
- Editing the original sample instead of a copy for the DLL flip.
- Forgetting that DllMain runs before the export.
- Leaving a test service installed and not restoring the snapshot.
- Not noting whether the run was admin or user.

:::exam Fast DLL routine
Exports tab first. If there are named exports, try rundll32 with each one, restoring the snapshot between runs. If there are none, flip `0x2000` in a copy and run the copy from cmd. Record which approach produced which evidence.
:::

## How it connects

- `imports-exports` explains the export directory you read before running a DLL.
- `pe-overview` explains `Characteristics` and `e_lfanew`.
- `handles-registry-services` explains services and the registry.
- `procmon` and `registry-analysis` show how to capture what these runs change.
- `persistence-concepts` explains why services and Run keys matter.

## You should now be able to

- Run an EXE from cmd, capture its output and exit code, and pass arguments.
- Choose and record user or administrator rights for a run.
- Find a DLL's exports and call one with rundll32, by name or ordinal.
- Clear `IMAGE_FILE_DLL` at the right file offset and explain the side effects.
- Recognise EXE and DLL service samples and the registry values they create.
- Restore the lab after a run and explain why a second run without a restore can mislead you.
