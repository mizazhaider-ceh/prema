---
id: regshot
name: Regshot
category: dynamic
platform: Windows
license: Open source (LGPL 2.1)
website: https://sourceforge.net/projects/regshot/
summary: Takes a registry (and optional folder) snapshot before and after a sample runs, then lists every change.
lessons: registry-analysis, persistence-concepts, handles-registry-services, behavioral-evidence, dynamic-methodology
labs: lab-regshot
---

## Purpose

Regshot answers one question: **what changed?**

- Take a snapshot of the registry before the sample runs.
- Run the sample.
- Take a second snapshot.
- Compare: Regshot lists keys and values that were added, deleted or modified.

It can also scan folders for added, deleted and changed files.

:::beginner
Take a photo of a room. Leave. Come back and take a second photo. Lay them side by side. Anything different was moved by someone while you were away.
:::

## Main capabilities

- Registry snapshot ("shot") of the whole registry.
- Optional folder scan, with several folders separated by `;` and subfolders included.
- Compare two shots and write a report in plain text or HTML.
- Save a shot to a hive file and load it later.
- A comment field that names the report.
- x86 and x64 builds, each in ANSI and Unicode versions.
- Skip lists for keys and folders in `regshot.ini`.

## Install and set up

- Download from the official SourceForge project page: `https://sourceforge.net/projects/regshot/`.
- The package contains four programs: `Regshot-x86-ANSI.exe`, `Regshot-x86-Unicode.exe`, `Regshot-x64-ANSI.exe`, `Regshot-x64-Unicode.exe`.
- Use the **x64 Unicode** build on 64-bit Windows. Unicode handles non-English names correctly.
- Run it as administrator so it can read all of `HKLM`.
- ANSI and Unicode hive files cannot be mixed.

:::tip Reduce noise
Close other programs before the first shot. Windows writes to the registry all the time. Fewer running programs means a shorter, clearer report.
:::

:::deep Reuse a clean baseline
Use **1st shot > Shot and Save...** on a freshly reverted VM to save a "clean" hive file. Next time, choose **Load...** instead of taking a new first shot. Every run then compares against the same baseline. Only do this if the VM is reverted to the exact same snapshot each time, or the baseline is no longer true.
:::

:::tip Skip known noise
`regshot.ini` holds skip lists for registry keys and folders. Add keys that change on every boot in your VM (for example caches and random seeds) to shorten every report.
:::

## The interface

::widget[regshot]

| Control | What it does |
|---|---|
| 1st shot | Takes the "before" snapshot. Menu: Shot, Shot and Save, Load |
| 2nd shot | Takes the "after" snapshot |
| Compare | Compares the two shots and opens the report |
| Clear | Clears the shots (not the report files) |
| Scan dir1[;dir2;...] | Also snapshot these folders |
| Plain TXT / HTML document | Report format (text is the default) |
| Output path | Where the report is written (default: Windows temp folder) |
| Add comment into the log | Text that also names the report file |

## Guided walkthrough

1. Revert the VM to a clean snapshot.
2. Start `Regshot-x64-Unicode.exe` as administrator.
3. Tick **Scan dir** and enter `C:\Users\lab\AppData;C:\ProgramData`.
4. Choose **Plain TXT** and set an output path such as `C:\Analysis\regshot`.
5. Type a comment: `notes_sync run 1`.
6. Click **1st shot**, then **Shot**. Wait until it finishes.
7. Start the sample from a command prompt. Wait 30 to 60 seconds.
8. Click **2nd shot**, then **Shot**.
9. Click **Compare**. The report opens in your text editor.
10. Read each group and copy the important lines into your notes.

## Example input and output

Illustrative output (simulated, shortened) after running `notes_sync.exe`:

```text
Comments: notes_sync run 1
Datetime: 2026/12/24 15:10:10 , 2026/12/24 15:11:20
----------------------------------
Keys added: 1
----------------------------------
HKU\S-1-5-21-...-1001\Software\NotesSync
----------------------------------
Values added: 2
----------------------------------
HKU\S-1-5-21-...-1001\Software\Microsoft\Windows\CurrentVersion\Run\NotesSync: "C:\Users\lab\AppData\Roaming\NotesSync\ns.exe"
HKU\S-1-5-21-...-1001\Software\NotesSync\InstallId: "MIH-7F3A"
----------------------------------
Values modified: 1
----------------------------------
HKLM\SOFTWARE\Microsoft\Cryptography\RNG\Seed: 2A 91 ...
HKLM\SOFTWARE\Microsoft\Cryptography\RNG\Seed: 77 0C ...
----------------------------------
Files added: 1
----------------------------------
C:\Users\lab\AppData\Roaming\NotesSync\ns.exe
----------------------------------
Total changes: 5
```

## Interpreting the results

::diagram[regshot-diff]

:::beginner
- **Keys added**: new folders in the registry.
- **Values added**: new settings. A value under `...\CurrentVersion\Run` starts a program at logon.
- **Files added**: new files the sample dropped.
:::

:::intermediate
- The `Run` value points to `ns.exe` in AppData. Together with "Files added", this is a full persistence story: drop a copy, then register it to start at logon.
- `HKU\S-1-5-21-...` is the current user's hive. It is the same data you see as `HKCU` in regedit.
- The `RNG\Seed` change happens on almost every run of Windows. It is noise. Learn the common noise values in your VM.
- Regshot cannot tell you **which** process made a change. Check Procmon for that.
:::

:::advanced
- Keys to always check in the report:
  - `HKCU` and `HKLM` `\Software\Microsoft\Windows\CurrentVersion\Run` and `\RunOnce`
  - `HKLM\SYSTEM\CurrentControlSet\Services\<name>` (new services, `ImagePath`, `ServiceDll` under `Parameters`)
  - `HKLM\SOFTWARE\Microsoft\Windows NT\CurrentVersion\Schedule\TaskCache\Tasks` (scheduled tasks)
- Values written and then deleted between the two shots do not appear at all. Procmon catches those.
- A sample that waits (sleeps) longer than your test may make changes after your second shot. Wait long enough, or check Procmon for a long sleep.
:::

:::analyst How analysts use it
Regshot gives the summary list for the report ("the sample created these keys and files"). Procmon gives the proof for each line (time, process, exact operation).
:::

:::exam What to do fast
- Take the first shot **before** running the sample. There is no way to make it afterwards.
- In the report, search for `Run`, `Services`, `TaskCache` and the AppData paths first.
:::

## Common mistakes

- Running the sample before the first shot.
- Not running as administrator, so parts of `HKLM` are missing.
- Treating every change as malicious. Windows makes changes too.
- Forgetting to tick Scan dir, then missing dropped files.
- Expecting "Clear" to delete reports. It does not.

## Limitations

- Two points in time only. Short-lived changes are invisible.
- No process names. Combine with Procmon.
- The full registry scan takes time and memory on large systems.
- The newest release is old (the 1.9.0 readme is dated 2013), but the method still works.

## Related lessons

- Registry analysis
- Persistence concepts
- Handles, registry and services
- Behavioral evidence
- Dynamic methodology
