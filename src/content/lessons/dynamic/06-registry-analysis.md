---
id: registry-analysis
title: Registry and persistence analysis with Regshot
track: dynamic
order: 6
minutes: 35
summary: Take Regshot snapshots before and after a run, read the diff to find added keys, changed values and dropped files, separate persistence from background noise, and cross check with Autoruns.
prereqs: procmon, handles-registry-services
concepts: regshot, registry, persistence, run-key, scheduled-task, service, snapshot, ioc
tools: regshot, procmon
labs: lab-regshot
---

## In short

- Regshot photographs the registry (and optionally folders) before and after the sample runs, then lists the differences.
- The diff has sections: keys added and deleted, values added, deleted and modified, files and folders added, deleted and modified.
- Persistence usually shows as a new value under a `Run` or `RunOnce` key, a new key under `Services`, a new scheduled task under `TaskCache`, or a new file in a Startup folder.
- Windows changes the registry all the time, so every diff has background noise. Learn the common noise keys.
- Autoruns lists everything that starts automatically and is a good second opinion.

## What it is

:::beginner
The registry is Windows' big settings book. Programs write settings there, and malware writes there too, often to start again after a reboot.

Regshot works like a "spot the difference" game:

1. Picture one: before the sample runs.
2. Picture two: after it ran.
3. Regshot lists every difference.
:::

:::intermediate
Regshot is a small free tool. Its window has:

- **1st shot** and **2nd shot** buttons (each can include a folder scan)
- **Compare** button
- **Scan dir** checkbox and a path list, for example `C:\` or `C:\Users;C:\ProgramData`
- output type: plain TXT or HTML
- output folder

The result is a text report you can save with your evidence.
:::

:::advanced
Regshot reads every key and value in `HKLM` and `HKU` (`HKCU` is the current user's hive under `HKU\<SID>`) into memory, then compares the two trees. It records state, not events. That means:

- It does not know **who** made a change. Procmon does.
- It does not see a value that was created and deleted between the two shots.
- It sees the **net** effect, which is exactly what persists after the run.

That makes it the perfect partner to Procmon: Regshot says "what is different now", Procmon says "who did it and when".
:::

::diagram[regshot-diff]

## Why it exists

:::beginner
A Procmon capture can have a million lines. A Regshot diff for a simple sample often fits on one screen.
:::

:::intermediate
Use Regshot when you want to know:

- Did the sample leave anything behind?
- Which keys and values exactly?
- Which files and folders are new?

These are your **persistence** and **artefact** IOCs.
:::

:::advanced
Regshot also catches changes made by **other** processes on behalf of the sample. If the sample asks the Task Scheduler service to create a task, the registry writes are done by `svchost.exe`, not by the sample. A Procmon filter on the sample name would miss them. The Regshot diff does not care who wrote them.
:::

## How it works: the workflow

::diagram[dynamic-workflow]

:::beginner
1. Restore the clean snapshot.
2. Open Regshot. Tick Scan dir if you also want files.
3. Click **1st shot**. Wait until it finishes.
4. Run the sample from cmd. Wait.
5. Click **2nd shot**. Wait.
6. Click **Compare**. Read and save the report.
:::

:::intermediate
Practical settings:

- Scan dir `C:\` finds every new file but takes long and adds noise. `C:\Users;C:\ProgramData;C:\Windows\Temp` is faster and catches most drops.
- Choose TXT output for copying into reports.
- Take the 1st shot **before** starting Procmon, so Procmon does not record Regshot's own reading.
- Take the 2nd shot **after** the sample's activity has stopped, or after a fixed wait you note in the log.
:::

:::advanced
Edge cases:

- A sample that keeps running may write more after the 2nd shot. If you need to, take a 3rd picture by doing a new 2nd shot and comparing again.
- A sample that deletes its own Run value on exit and writes it again at shutdown (a known trick) leaves nothing in a diff taken while it runs. Regshot after a clean shutdown and reboot would show it. In a lab, you can test this by restarting the VM before the 2nd shot.
- Very large hives make the shots slow. Close other programs during the shots so they do not add changes.
:::

## How it works: reading the diff

::widget[regshot]

:::beginner
A diff report looks like this (shortened):

```text
----------------------------------
Keys added: 1
----------------------------------
HKU\S-1-5-21-1111111111-2222222222-3333333333-1001\Software\NotesSync

----------------------------------
Values added: 2
----------------------------------
HKU\S-1-5-21-...-1001\Software\Microsoft\Windows\CurrentVersion\Run\NotesSync: "C:\Users\lab\AppData\Roaming\nsync\nsync.exe"
HKU\S-1-5-21-...-1001\Software\NotesSync\InstallId: 0x000004D2

----------------------------------
Values modified: 1
----------------------------------
HKLM\SOFTWARE\Microsoft\Cryptography\RNG\Seed: 3F A1 ...
HKLM\SOFTWARE\Microsoft\Cryptography\RNG\Seed: 09 C4 ...

----------------------------------
Files added: 2
----------------------------------
C:\Users\lab\AppData\Roaming\nsync\nsync.exe
C:\Windows\Prefetch\NOTES_SYNC.EXE-1A2B3C4D.pf

----------------------------------
Total changes: 6
----------------------------------
```

Read it top to bottom. The `Run\NotesSync` line is the important one: the sample will start at every logon.
:::

:::intermediate
How to read each section:

| Section | What it means | Example interpretation |
|---|---|---|
| Keys added | new registry key | `HKU\...\Software\NotesSync`: the sample's own config key |
| Keys deleted | key removed | the sample cleaned up, or removed a security setting |
| Values added | new value, shown as `path\name: data` | `Run\NotesSync: "C:\...\nsync.exe"`: persistence |
| Values modified | old line, then new line | RNG seed: noise. `...\Policies\...\DisableTaskMgr` from 0 to 1: tampering |
| Values deleted | value removed | removed an old entry |
| Files added | new files | `nsync.exe` dropped. Prefetch file: noise from running the sample |
| Files deleted | removed files | self deletion of the original sample |
| Files modified | changed size, time or attributes | `hosts` file changed: network redirection |

`HKU\S-1-5-21-...-1001` is the current user. It is the same as `HKCU`. User SIDs end in a number such as 1001 or 1000.

`0x000004D2` is a `REG_DWORD` value. `0x4D2` = 1234 in decimal.
:::

:::advanced
Interpretation details that change conclusions:

- **Data matters as much as the path.** A Run value whose data is `"C:\Program Files\OneDrive\OneDrive.exe" /background` on a clean VM is likely normal setup. A Run value pointing into `AppData\Roaming` with a name that imitates a vendor is not.
- **Look for quoting and arguments.** `rundll32.exe "C:\Users\lab\AppData\Local\mih.dll",Start` in a Run value is a DLL started at every logon.
- **HKLM vs HKU.** `HKLM` persistence affects all users and needs admin rights. If the same sample uses `HKU` as a user and `HKLM` as admin, it checks its rights.
- **WOW6432Node.** On 64-bit Windows, a 32-bit sample writing `HKLM\SOFTWARE\Microsoft\Windows\CurrentVersion\Run` ends up in `HKLM\SOFTWARE\WOW6432Node\Microsoft\Windows\CurrentVersion\Run`. Both are used at logon.
:::

## How it works: persistence locations

:::beginner
**Persistence** means "I will run again after a restart". The most common places:

- **Run keys**: start a program at every logon.
- **RunOnce keys**: start a program once at the next logon, then the value is removed.
- **Services**: start a background program, often at boot.
- **Scheduled tasks**: start a program at a time or event.
- **Startup folder**: any shortcut or program here starts at logon.
:::

:::intermediate
Exact locations:

```text
HKCU\Software\Microsoft\Windows\CurrentVersion\Run
HKCU\Software\Microsoft\Windows\CurrentVersion\RunOnce
HKLM\Software\Microsoft\Windows\CurrentVersion\Run
HKLM\Software\Microsoft\Windows\CurrentVersion\RunOnce
HKLM\Software\WOW6432Node\Microsoft\Windows\CurrentVersion\Run

HKLM\SYSTEM\CurrentControlSet\Services\<Name>
    ImagePath, Start, Type, Parameters\ServiceDll

HKLM\SOFTWARE\Microsoft\Windows NT\CurrentVersion\Schedule\TaskCache\Tree\<TaskName>
HKLM\SOFTWARE\Microsoft\Windows NT\CurrentVersion\Schedule\TaskCache\Tasks\{GUID}
C:\Windows\System32\Tasks\<TaskName>        (task XML file)

%APPDATA%\Microsoft\Windows\Start Menu\Programs\Startup
C:\ProgramData\Microsoft\Windows\Start Menu\Programs\StartUp
```

| Diff line | Persistence type |
|---|---|
| value added under `...\CurrentVersion\Run` | Run key |
| key added under `...\Services\` with `ImagePath` | service |
| key added under `...\TaskCache\Tree\` and `...\TaskCache\Tasks\{GUID}` | scheduled task |
| file added in a `Startup` folder | startup folder |
:::

:::advanced
More locations analysts check (see `persistence-concepts` for detail):

- `HKLM\SOFTWARE\Microsoft\Windows NT\CurrentVersion\Winlogon` values `Shell` and `Userinit`: normally `explorer.exe` and `C:\Windows\system32\userinit.exe,`. Anything appended runs at logon.
- `HKLM\SOFTWARE\Microsoft\Windows NT\CurrentVersion\Image File Execution Options\<program.exe>` value `Debugger`: makes Windows start another program instead of the named one.
- Scheduled task registration happens through the Task Scheduler service, so in Procmon the writes come from `svchost.exe`. In the diff you see both the `Tree\<TaskName>` key with an `Id` value holding the GUID and the `Tasks\{GUID}` key with values such as `Path`, `Actions` and `Triggers`. The XML file in `C:\Windows\System32\Tasks` contains the command in readable form.

These are things to detect and report. The lesson does not show how to create them.
:::

## How it works: background noise

:::beginner
Windows is never still. Even without the sample, a diff shows some changes. These are **noise**. You learn to skip them.
:::

:::intermediate
Common noise in a diff:

| Path or file | Why it changes |
|---|---|
| `HKLM\SOFTWARE\Microsoft\Cryptography\RNG\Seed` | random number seed refreshed |
| `HKU\...\Explorer\UserAssist\...` | Explorer counts program starts (names are ROT13 encoded) |
| `HKLM\SYSTEM\CurrentControlSet\Services\bam\State\UserSettings\...` | background activity moderator records program runs |
| `HKU\...\Shell\BagMRU`, `Bags` | Explorer folder view settings |
| `HKU\...\Local Settings\...\MuiCache` | display names of programs that ran |
| `C:\Windows\Prefetch\*.pf` | prefetch files for programs that ran |
| Windows Defender and Windows Update keys | scheduled background work |
| `...\Tcpip\Parameters\Interfaces\{GUID}` lease times | DHCP renewals |
:::

:::advanced
Some "noise" is actually useful evidence:

- `bam`, `UserAssist` and `MuiCache` entries prove that a given program path **ran**. If a dropped file appears there, it was executed, not just written.
- A prefetch file for `NSYNC.EXE` means the dropped copy was run on this VM.

The skill is to sort by relevance, not to delete. Make a baseline diff once: two shots a few minutes apart with **no** sample. Keep it. Anything that appears in that baseline diff is noise on your VM.
:::

## In memory and in the CPU

:::beginner
The registry lives in files on disk called hives. Windows loads them into memory. Programs change the in-memory copy, and Windows writes it back later.
:::

:::intermediate
Main hive files:

- `HKLM\SYSTEM` → `C:\Windows\System32\config\SYSTEM`
- `HKLM\SOFTWARE` → `C:\Windows\System32\config\SOFTWARE`
- `HKCU` → `C:\Users\<name>\NTUSER.DAT`

Because Windows writes hives lazily, you analyse the live registry with Regshot, not the hive files.
:::

:::advanced
The kernel's configuration manager owns the hives. Regshot uses normal registry APIs (`RegEnumKeyEx`, `RegEnumValue`, `RegQueryValueEx`) to walk them. Keys a process cannot read, such as parts of `HKLM\SECURITY` and `HKLM\SAM`, are skipped unless Regshot has the rights. Run it as administrator for the most complete view.
:::

## In code and in assembly

What you look for statically, before you predict a Regshot line:

```asm
push    offset hKey               ; out: handle
push    offset aRunKey            ; "Software\\Microsoft\\Windows\\CurrentVersion\\Run"
push    80000001h                 ; HKEY_CURRENT_USER
call    ds:RegCreateKeyA
```

:::beginner
`80000001h` means `HKEY_CURRENT_USER`. The string names the Run key. Prediction: a new value under `HKU\<SID>\...\Run`.
:::

:::intermediate
Predefined key constants:

| Constant | Hive |
|---|---|
| `80000000h` | `HKEY_CLASSES_ROOT` |
| `80000001h` | `HKEY_CURRENT_USER` |
| `80000002h` | `HKEY_LOCAL_MACHINE` |
| `80000003h` | `HKEY_USERS` |

A `RegSetValueExA` call on that handle follows. Its value name and data should match the Values added line.
:::

:::advanced
If the key path string is not visible because it is built at runtime, the diff gives it to you anyway. Then search for the value name in the sample's memory strings (Process Explorer) to find where it was decoded. That is how the dynamic result helps the static analysis.
:::

## How to observe it

:::beginner
Save three files after each run: the Regshot TXT, the Procmon PML and your notes.
:::

:::intermediate
For each persistence line in the diff:

1. Open Procmon, filter `Path contains <value name>`.
2. Find the `RegSetValue` event. Note the process and PID.
3. Check that this process is the sample or one of its children.
:::

:::advanced
**Autoruns** (Sysinternals) is a strong second opinion:

- It lists everything that starts automatically: Logon (Run keys, Startup), Services, Scheduled Tasks, Drivers, Image Hijacks, Winlogon and more.
- Options > Hide Microsoft Entries and Verify Code Signatures cut normal entries.
- File > Save before the run and File > Compare after the run highlight new entries.

Regshot finds every change. Autoruns tells you which changes will actually cause something to start.
:::

## Interpreting what you see

:::beginner
- New value under a Run key that points to a file the sample dropped: persistence.
- Changed RNG seed: noise.
:::

:::intermediate
Questions for each line:

- Is it in my baseline noise diff? If yes, skip it.
- Does the data point to a file the sample created?
- Did Procmon show the sample (or its child) writing it?
- Will it cause execution? (Run key, service, task, startup folder, Winlogon)
:::

:::advanced
Confidence levels:

- **High**: Regshot line + Procmon event from the sample PID + Autoruns entry + the target file exists.
- **Medium**: Regshot line + target file exists, but the writer process is unclear (maybe through a service).
- **Low**: Regshot line only, in a location that normal Windows also touches.
:::

## Common mistakes

:::mistake "The diff shows 200 changes, the sample is very active"
Most of them are Windows noise. Compare with a baseline diff first.
:::

- Forgetting the 1st shot, or taking it after starting the sample.
- Running Procmon during the shots and flooding it.
- Ignoring `Files added` because Scan dir was off.
- Reporting `HKU\S-1-5-21-...` without saying it is the current user's `HKCU`.
- Missing the WOW6432Node copy of a Run key.
- Reading "Values modified" as two separate values instead of an old and new line.

:::exam Fast persistence check
After the Compare, search the report for `\Run`, `\RunOnce`, `\Services\`, `TaskCache` and `Startup`. Five searches find almost every persistence attempt.
:::

## How it connects

- `procmon` tells you who made each change found here.
- `running-samples` explains service samples, which show up as new `Services` keys.
- `persistence-concepts` covers more persistence techniques and their detection.
- `behavioral-evidence` explains how to combine diff lines with other evidence.

## You should now be able to

- Run a clean Regshot workflow with folder scanning and save the report.
- Read every section of a Regshot diff, including old and new lines in Values modified.
- Recognise Run, RunOnce, Services, TaskCache and Startup folder persistence in a diff.
- Separate common background noise from sample changes using a baseline diff.
- Confirm a diff line with Procmon and Autoruns and give it a confidence level.
