---
id: handles-registry-services
title: Handles, the registry and services
track: windows
order: 7
minutes: 45
summary: Read a process's handle table, navigate registry hives, keys, values and types, find the autostart locations that analysts check first, and recognise how services and scheduled tasks are configured.
prereqs: processes-and-threads, user-and-kernel, dlls-and-apis
concepts: handle, kernel-object, registry, registry-hive, run-key, service, service-dll, scheduled-task, persistence, mutex
tools: process-explorer, procmon, regshot, x32dbg
labs: lab-regshot, lab-procmon
---

## In short

- Windows resources (files, registry keys, processes, threads, events, mutexes) are **kernel objects**. A program never holds the object itself, only a **handle**: a small number that indexes its process's **handle table**.
- The **registry** is a tree database of settings. Top-level roots are HKLM, HKCU, HKCR, HKU and HKCC. Keys hold values, each with a name, a type (`REG_SZ`, `REG_DWORD`, ...) and data.
- Analysts check autostart places first: the `Run` and `RunOnce` keys under HKCU and HKLM, the services key, and scheduled task entries under `TaskCache`.
- A **service** is a program managed by the Service Control Manager. Its configuration lives under `HKLM\SYSTEM\CurrentControlSet\Services\<name>`. Service DLLs run inside `svchost.exe` through the `ServiceDll` value.
- These are also the places defenders monitor. Every change leaves registry, event log and process evidence.

## What it is

:::beginner
**Handles.** Think of a cloakroom ticket. You give your coat (the object) to the attendant (the kernel). You get a ticket with a number (the handle). To get the coat, you show the ticket. The number means nothing at another cloakroom (another process).

**Registry.** Think of a big filing cabinet for settings. Drawers (keys) contain folders (subkeys) and cards (values). Each card has a name, a kind (text, number, binary) and the content.

**Services.** Programs that Windows starts by itself, often before anyone logs in, and keeps running in the background.
:::

:::intermediate
- **Kernel object**: a structure in kernel memory managed by the Object Manager. Types include File, Key, Process, Thread, Event, Mutant (mutex), Semaphore, Section, Token, Directory, ALPC Port, Desktop and WindowStation.
- **Handle**: a per-process value (a multiple of 4, such as `0x1C4`) returned by functions like `CreateFileW`, `RegOpenKeyExW`, `OpenProcess`, `CreateMutexW`. You pass it back to other functions, then release it with `CloseHandle` (or `RegCloseKey` for keys).
- **Registry**: a hierarchical store. Paths look like file paths: `HKEY_CURRENT_USER\Software\MIHx01\Demo`.
- **Service**: an EXE or DLL that runs under the **Service Control Manager** (SCM, `services.exe`), configured by a registry key and controlled with start, stop and pause requests.
:::

:::advanced
- Each handle table entry holds a pointer to the object and the **granted access mask** checked when the handle was opened. Later operations only check the mask, not the security descriptor again.
- Two processes can hold handles to the same object. The values usually differ. `DuplicateHandle` copies a handle into another process.
- An object lives while it has handles or kernel references. A process object stays after the process exits if someone still holds a handle to it (a "zombie" in some tools).
- Special values: `GetCurrentProcess()` returns the pseudo-handle `-1` (`0xFFFFFFFF`) and `GetCurrentThread()` returns `-2` (`0xFFFFFFFE`). `INVALID_HANDLE_VALUE` (also `-1`) is what `CreateFileW` returns on failure, while many other functions return NULL on failure.
:::

## Why it exists

:::beginner
- Handles keep programs away from kernel memory but still let them use kernel resources.
- The registry gives Windows and programs one place to keep settings.
- Services let important work run without a user logged in.
:::

:::intermediate
- Handles let the kernel check access **once**, at open time, and store the result. They also let the kernel clean up: when a process exits, all its handles are closed.
- The registry holds hardware configuration, driver and service settings, user preferences, file associations and policy.
- Because the registry decides what runs at boot and logon, it is also where malware adds **persistence**. Learning the registry is learning where to look.
:::

## How it works

### Handles and the handle table

:::intermediate
A sample that opens a file and a key:

```asm
push  0                          ; hTemplateFile
push  80h                        ; FILE_ATTRIBUTE_NORMAL
push  3                          ; OPEN_EXISTING
push  0                          ; lpSecurityAttributes
push  1                          ; FILE_SHARE_READ
push  80000000h                  ; GENERIC_READ
push  offset aConfigDat          ; L"C:\\lab\\config.dat"
call  dword ptr [__imp__CreateFileW@28]
cmp   eax, 0FFFFFFFFh            ; INVALID_HANDLE_VALUE ?
je    open_failed
mov   [ebp-8], eax               ; keep the handle, for example 0x1C4
```

- The handle in EAX is meaningful only in this process.
- Follow where the handle goes next (`ReadFile`, `WriteFile`, `CloseHandle`). Tracing handle values is how you connect API calls into one story.
:::

:::advanced
**Mutexes as markers.** Many programs create a named mutex to make sure only one copy runs:

```c
HANDLE m = CreateMutexW(NULL, FALSE, L"Local\\mih-sample-07-once");
if (GetLastError() == ERROR_ALREADY_EXISTS) {   /* 183 */
    return 0;                                   /* already running */
}
```

- Malware does the same so that it does not infect a machine twice. The mutex name is then a useful indicator: it is often fixed in the binary and visible in the handle view as a `Mutant` object.
- Named objects live in the Object Manager namespace, under `\Sessions\<n>\BaseNamedObjects` (or the global `\BaseNamedObjects` with the `Global\` prefix).
:::

### The registry structure

:::beginner
Five root keys you will meet:

- **HKLM**: settings for the whole machine.
- **HKCU**: settings for the user who is logged in now.
- **HKCR**: file types and COM classes.
- **HKU**: all loaded user profiles.
- **HKCC**: the current hardware profile.
:::

:::intermediate
| Root | Full name | What it really is |
|---|---|---|
| HKLM | `HKEY_LOCAL_MACHINE` | Machine-wide hives: SYSTEM, SOFTWARE, SAM, SECURITY |
| HKCU | `HKEY_CURRENT_USER` | A link to `HKU\<SID of current user>` |
| HKCR | `HKEY_CLASSES_ROOT` | A merged view of `HKLM\Software\Classes` and `HKCU\Software\Classes` |
| HKU | `HKEY_USERS` | One subkey per loaded user profile (by SID), plus `.DEFAULT` |
| HKCC | `HKEY_CURRENT_CONFIG` | A link into `HKLM\SYSTEM\CurrentControlSet\Hardware Profiles\Current` |

Value types:

| Type | Number | Data |
|---|---|---|
| `REG_NONE` | 0 | No defined type |
| `REG_SZ` | 1 | String (UTF-16LE, ends with a null) |
| `REG_EXPAND_SZ` | 2 | String with `%VARIABLES%` expanded on use |
| `REG_BINARY` | 3 | Raw bytes |
| `REG_DWORD` | 4 | 32-bit number, little-endian |
| `REG_MULTI_SZ` | 7 | List of strings, ends with two nulls |
| `REG_QWORD` | 11 | 64-bit number |

- A key can have one unnamed value, shown as `(Default)` in regedit.
- Key names are not case sensitive. `software` and `SOFTWARE` are the same key.
:::

:::advanced
- **Hive files** on disk: `C:\Windows\System32\config\SYSTEM`, `SOFTWARE`, `SAM`, `SECURITY`, `DEFAULT`, and per user `NTUSER.DAT` (in the profile folder) and `UsrClass.dat`. They are locked while Windows runs. Offline analysis tools read copies.
- `CurrentControlSet` is a link to one of the numbered sets, usually `ControlSet001`.
- **Predefined handles** in code: `HKEY_CLASSES_ROOT = 0x80000000`, `HKEY_CURRENT_USER = 0x80000001`, `HKEY_LOCAL_MACHINE = 0x80000002`, `HKEY_USERS = 0x80000003`, `HKEY_CURRENT_CONFIG = 0x80000005`. Seeing `push 80000002h` before a `Reg*` call tells you the root key.
- **WOW64 redirection**: a 32-bit process on 64-bit Windows that opens `HKLM\SOFTWARE\...` is redirected to `HKLM\SOFTWARE\WOW6432Node\...` for many keys, unless it asks for `KEY_WOW64_64KEY` (`0x100`). When a 32-bit sample writes a Run value under HKLM, look in the `WOW6432Node` path too. HKCU `Software` is shared, not redirected, for most keys.
:::

### Writing a value, in assembly

:::intermediate
```asm
; RegSetValueExW(hKey, L"MihDemo", 0, REG_SZ, data, cbData)
push  1Ah                         ; cbData = 26 bytes
push  offset aLabAExe             ; L"C:\\lab\\a.exe"
push  1                           ; dwType = REG_SZ
push  0                           ; Reserved
push  offset aMihdemo             ; value name L"MihDemo"
push  dword ptr [ebp-0Ch]         ; hKey from RegOpenKeyExW / RegCreateKeyExW
call  dword ptr [__imp__RegSetValueExW@24]
```

- `C:\lab\a.exe` has 12 characters. As UTF-16 with its null: `(12 + 1) * 2 = 26 = 0x1A` bytes.
- The key path came from an earlier call. Find the `RegOpenKeyExW` or `RegCreateKeyExW` that produced `[ebp-0Ch]` to learn **where** the value is written.
:::

## Autostart locations analysts check first

:::warn Defensive view
This section describes where autostart configuration lives so you can find and explain it in a sample's behaviour. Make changes only inside your analysis VM, and revert to a snapshot afterwards.
:::

:::beginner
Windows looks in a few places to decide what to start when the computer boots or a user logs in. If a sample adds itself to one of these places, it will run again later. This is called **persistence**.
:::

:::intermediate
| Location | Runs when | Write needs |
|---|---|---|
| `HKCU\Software\Microsoft\Windows\CurrentVersion\Run` | That user logs on | User rights |
| `HKCU\Software\Microsoft\Windows\CurrentVersion\RunOnce` | Next logon of that user, once | User rights |
| `HKLM\Software\Microsoft\Windows\CurrentVersion\Run` | Any user logs on | Admin |
| `HKLM\Software\Microsoft\Windows\CurrentVersion\RunOnce` | Next logon, once | Admin |
| `HKLM\SYSTEM\CurrentControlSet\Services\<name>` | Boot or on demand | Admin |
| `HKLM\SOFTWARE\Microsoft\Windows NT\CurrentVersion\Schedule\TaskCache\Tasks` | When the task's trigger fires | Admin or user (own tasks) |

- Each `Run` value is a name and a command line, for example name `NotesSync`, data `"C:\Users\lab\AppData\Roaming\notes_sync.exe" -bg`.
- `RunOnce` values are deleted before their command runs.
- Other places worth knowing: the user Startup folder (`%AppData%\Microsoft\Windows\Start Menu\Programs\Startup`), `HKLM\SOFTWARE\Microsoft\Windows NT\CurrentVersion\Winlogon` (values `Shell` and `Userinit`) and `Image File Execution Options` (a `Debugger` value).
:::

:::advanced
- **Scheduled tasks** are stored in two places: the registry cache (`TaskCache\Tree\<TaskName>` holds an `Id` GUID, `TaskCache\Tasks\{GUID}` holds the path, actions and triggers) and an XML file in `C:\Windows\System32\Tasks\`. A task that exists in one place but not the other was tampered with.
- Task creation is visible in the Task Scheduler operational log (event 106, task registered) and, with auditing on, in the Security log (event 4698).
- Microsoft's Autoruns tool lists all these locations at once and can hide signed Microsoft entries. It is a good second check after Regshot.
:::

## Services

:::beginner
A service is a background program. Windows can start it at boot, before anyone logs in. It usually runs with high rights. You can see services in the Services console (`services.msc`).
:::

:::intermediate
Each service has a key under `HKLM\SYSTEM\CurrentControlSet\Services\<name>`:

| Value | Example | Meaning |
|---|---|---|
| `ImagePath` | `"C:\Program Files\MIHx01\demo_svc.exe"` | What to run |
| `Type` | `0x10` | Kind of service |
| `Start` | `2` | When to start |
| `ObjectName` | `LocalSystem` | Account it runs as |
| `DisplayName` | `MIHx01 Demo Service` | Name shown in the console |

`Type` values: `0x1` kernel driver, `0x2` file system driver, `0x10` own process, `0x20` shared process (inside `svchost.exe`).

`Start` values: `0` boot, `1` system, `2` automatic, `3` manual (demand), `4` disabled.

A service can be created with the built-in tool `sc.exe`. Seen in a process command line or a script, it looks like this (note the space after each `=`):

```cmd
sc create MihDemo binPath= "C:\lab\demo_svc.exe" start= demand
sc start MihDemo
sc qc MihDemo
```

- `sc qc` shows the configuration. `sc query` shows the state.
- Not every EXE can be a service. It must connect to the SCM by calling `StartServiceCtrlDispatcherW` soon after starting. A normal program started as a service fails with error 1053 ("did not respond in a timely fashion").
- In code, the same work is done with `OpenSCManagerW`, `CreateServiceW` and `StartServiceW` from advapi32.
:::

:::advanced
**Service DLLs** run inside a shared `svchost.exe`:

```text
HKLM\SYSTEM\CurrentControlSet\Services\MihDemoSvc
    Type        REG_DWORD      0x20
    ImagePath   REG_EXPAND_SZ  %SystemRoot%\System32\svchost.exe -k mihgroup
    Parameters\
        ServiceDll  REG_EXPAND_SZ  C:\lab\mih-sample-07.dll
```

- The group named after `-k` must be listed under `HKLM\SOFTWARE\Microsoft\Windows NT\CurrentVersion\Svchost`, a `REG_MULTI_SZ` value that names the services in that group.
- The DLL must export `ServiceMain` (or the name given in a `ServiceMain` value under `Parameters`).
- Analyst view: a DLL sample with exports such as `ServiceMain` and an `Install` or `InstallService` export is built to be a service DLL. Its strings often contain `ServiceDll`, `Parameters` and `svchost.exe -k`.
- Detection: event 7045 in the System log ("A service was installed in the system") and, with auditing, 4697 in the Security log. A `svchost.exe` whose `ServiceDll` path points outside `System32` stands out.
:::

::widget[process-tree]

## In memory and in the CPU

:::intermediate
- Handles are small integers in the process. The objects they point to live in kernel memory. In x32dbg's **Handles** tab you see the handle values, types and names for the debugged process.
- Registry data is cached by the kernel's configuration manager. A program only sees it through `Reg*` APIs (or the native `NtOpenKey`, `NtSetValueKey`).
- `REG_DWORD` data is stored little-endian: `0x00000002` is the bytes `02 00 00 00`.
:::

## In code and in assembly

:::beginner
In a disassembler, look for calls to functions whose names start with `Reg`, or to `CreateServiceW`, `OpenSCManagerW` and `CreateMutexW`. Their arguments tell you exactly which key, service or mutex the sample uses.
:::

:::intermediate
Recognising service creation in a 32-bit sample. `CreateServiceW` has 13 arguments, pushed last to first, so the interesting ones are easy to find by position:

```asm
push  0                        ; lpPassword
push  0                        ; lpServiceStartName (NULL = LocalSystem)
push  0                        ; lpDependencies
push  0                        ; lpdwTagId
push  0                        ; lpLoadOrderGroup
push  offset aBinPath          ; lpBinaryPathName  -> becomes ImagePath
push  1                        ; dwErrorControl = SERVICE_ERROR_NORMAL
push  2                        ; dwStartType = SERVICE_AUTO_START -> Start = 2
push  10h                      ; dwServiceType = SERVICE_WIN32_OWN_PROCESS -> Type = 0x10
push  0F01FFh                  ; dwDesiredAccess = SERVICE_ALL_ACCESS
push  offset aDisplayName      ; lpDisplayName
push  offset aServiceName      ; lpServiceName -> the key name under Services
push  esi                      ; hSCManager from OpenSCManagerW
call  dword ptr [__imp__CreateServiceW@52]
```

- `@52` is 13 arguments x 4 bytes.
- The constants map one to one onto the registry values you will later see under `HKLM\SYSTEM\CurrentControlSet\Services\<name>`.
:::

:::advanced
- Samples that avoid the SCM API may write the service key directly with `RegCreateKeyExW` and `RegSetValueExW` (values `ImagePath`, `Type`, `Start`). The SCM reads such a key at the next boot. The result in the registry is the same, but no service creation event is logged at that moment, which is one reason to compare registry snapshots and not rely only on event logs.
- Strings often give the plan away before you read any code: `ServiceDll`, `svchost.exe -k`, `CurrentVersion\Run`, `TaskCache`, `schtasks /create`. Search for them in both ASCII and UTF-16LE.
:::

## How to observe it

::diagram[dynamic-workflow]

:::intermediate
- **Process Explorer, handles**: select the process, press `Ctrl+H`. Columns: Type, Name, Handle. Look for `Key` handles on Run keys, `File` handles in `%Temp%`, `Mutant` handles with odd names. Use Find (`Ctrl+F`) to search for a handle or DLL name across all processes.
- **Process Monitor**: filter `Operation is RegSetValue` and `Operation is WriteFile` for the sample's process. Each event shows the full key path, type and data.
- **Regshot**: take a snapshot before running the sample and one after, then compare. The report lists keys and values added, deleted and changed.
- **sc and the Services console**: `sc qc <name>` and `sc query <name>` confirm a new service.
:::

::diagram[regshot-diff]

::widget[regshot]

:::advanced
- Regshot only shows the **end state**. A value added and deleted during the run is invisible to it. Process Monitor shows the sequence. Use both.
- On a 32-bit sample, check `WOW6432Node` paths in the Regshot diff. Process Monitor shows the redirected path the kernel actually used.
- In x32dbg, breakpoints on `RegSetValueExW`, `RegCreateKeyExW`, `CreateServiceW` and `CreateMutexW` let you read the exact arguments (key, value name, data, mutex name) at the moment of the call.
:::

## Interpreting what you see

:::intermediate
| Evidence | Likely meaning |
|---|---|
| New value under a `Run` key pointing into `%AppData%` | User-level persistence |
| New key under `Services` with `Start = 2` | Starts at boot as a service |
| `ServiceDll` pointing outside `System32` | Suspicious service DLL |
| New `TaskCache\Tree` entry with a random name | Scheduled task persistence |
| Mutex with a fixed odd name | Single-instance marker, usable as an indicator |
| Many handles to other processes | Process enumeration, possibly injection |
:::

:::advanced
- Write down the full path, the value name, the type and the data for each change. "Changed the registry" is not a finding. `HKCU\Software\Microsoft\Windows\CurrentVersion\Run`, value `NotesSync`, `REG_SZ`, `"C:\Users\lab\AppData\Roaming\notes_sync.exe" -bg` is.
- Legitimate software uses the same locations. Judge by path, signer, name and timing, not by location alone.
:::

## Common mistakes

:::mistake A handle is not a pointer
A handle is an index into a table in the kernel. Dereferencing it like a pointer is meaningless. The same number in another process names something else, or nothing.
:::

- Writing the Run key path without `Windows`: the real path is `Software\Microsoft\Windows\CurrentVersion\Run`.
- Forgetting WOW64 redirection for 32-bit samples under HKLM.
- Trusting only Regshot and missing short-lived changes.
- Thinking `HKCU` and `HKU` are unrelated. HKCU is one profile inside HKU.
- Writing `binPath="..."` without the space. `sc.exe` needs `binPath= "..."`.

:::exam Fast checks in a practical exam
- Name the four Run and RunOnce keys and the services and TaskCache paths from memory.
- Read a `RegSetValueExW` call in assembly and state the key, value name, type and data.
- Find a sample's mutex in Process Explorer's handle view.
:::

## How it connects

- **processes-and-threads** and **loading-an-image**: every process starts with a handle table.
- **dlls-and-apis**: advapi32 registry and service functions, service DLLs.
- **registry-analysis**, **procmon** and **process-monitoring**: the dynamic tools in depth.
- **persistence-concepts** and **detection-iocs-yara**: turning these findings into detections.

## You should now be able to

- Explain kernel objects, handles and the per-process handle table, and read handles in Process Explorer.
- Name the five registry roots and what each one really points to.
- List the main value types with their numbers and decode `REG_SZ` and `REG_DWORD` data.
- List the Run and RunOnce keys, the services key and the scheduled task cache, and explain when each runs.
- Read a service key (`ImagePath`, `Type`, `Start`, `ServiceDll`) and explain how svchost loads a service DLL.
- Combine Regshot, Process Monitor and debugger breakpoints to document registry changes exactly.
