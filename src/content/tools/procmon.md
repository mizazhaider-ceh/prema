---
id: procmon
name: Process Monitor (Procmon)
category: dynamic
platform: Windows
license: Freeware (Sysinternals)
website: https://learn.microsoft.com/sysinternals/downloads/procmon
docs: https://learn.microsoft.com/sysinternals/downloads/procmon
summary: Records every file, registry, process and network operation on Windows in real time, so you can see exactly what a sample did.
lessons: procmon, process-monitoring, behavioral-evidence, registry-analysis, persistence-concepts, dynamic-methodology
labs: lab-procmon
---

## Purpose

Procmon logs what programs do, one operation at a time.

- Every file open, read and write.
- Every registry key opened, read, set or deleted.
- Every process and thread start and exit.
- Network send and receive events.

Process Explorer shows the **current** state. Procmon shows the **history**. A sample that runs for one second is invisible in Process Explorer but fully recorded in Procmon.

:::beginner
Procmon is a security camera for Windows. It films everything. Later you rewind and watch only the person you care about.
:::

## Main capabilities

- Captures file system, registry, process/thread, network and profiling events.
- Non-destructive filters: hide events without deleting them.
- Filters on any field, even fields not shown as a column.
- Captures the call stack of each operation.
- Records process details: image path, command line, user, session.
- Process tree of every process seen in the trace.
- Boot time logging.
- Saves logs in its own `.pml` format, and exports to CSV and XML.

## Install and set up

- Download from the official Microsoft Learn page: `https://learn.microsoft.com/sysinternals/downloads/procmon` (`ProcessMonitor.zip`).
- The current page lists Process Monitor v4.21 and Windows 11 / Windows Server 2019 or later.
- Unzip and run `Procmon.exe` as administrator inside the analysis VM.
- A separate Linux version exists on GitHub, but malware labs use the Windows version.

:::tip Prepare before the sample runs
1. Start Procmon.
2. Stop the capture with `Ctrl+E`.
3. Clear old events with `Ctrl+X`.
4. Set your filter with `Ctrl+L`.
5. Start the capture with `Ctrl+E`, then start the sample.
:::

:::warn Run samples only in the isolated VM
Procmon only watches. It does not protect. Take a snapshot first, keep networking host-only, and revert afterwards.
:::

## The interface

::widget[procmon]

| Column | What it shows |
|---|---|
| Time of Day | When the operation happened |
| Process Name | Which program did it |
| PID | Process ID |
| Operation | For example `RegSetValue`, `WriteFile`, `Process Create` |
| Path | File path, registry path, or network endpoint |
| Result | `SUCCESS`, `NAME NOT FOUND`, `ACCESS DENIED` and more |
| Detail | Extra data, such as the value written |

Keys:

| Key | Action |
|---|---|
| `Ctrl+E` | Start or stop capture |
| `Ctrl+X` | Clear the display |
| `Ctrl+L` | Open the filter dialog |
| `Ctrl+T` | Process tree |

Toolbar buttons at the right turn each event class on or off: registry, file system, network, process and thread, profiling.

## Guided walkthrough

1. Take a VM snapshot.
2. Start Procmon as administrator. Press `Ctrl+E` to stop, then `Ctrl+X` to clear.
3. Press `Ctrl+L`. Add `Process Name` `is` `trainer01.exe` then **Include**. Click **Add**, then **OK**.
4. Press `Ctrl+E` to start capturing.
5. In a command prompt, run `trainer01.exe test`. Do not double-click samples.
6. Wait a few seconds, then press `Ctrl+E` to stop.
7. Read the events. Look at `RegOpenKey`, `RegQueryValue`, `CreateFile`, `WriteFile`.
8. Add a second filter: `Operation` `is` `RegSetValue` **Include**. Then try `WriteFile`.
9. Press `Ctrl+T` to see the process tree. Check for child processes.
10. Save the log as `.pml` for your report.

## Example input and output

Illustrative output (simulated, shortened) for `trainer01.exe test`:

```text
Time         Process         PID   Operation        Path                                   Result
15:02:11.201 trainer01.exe   4312  Process Start                                           SUCCESS
15:02:11.214 trainer01.exe   4312  Load Image       C:\Windows\SysWOW64\advapi32.dll       SUCCESS
15:02:11.230 trainer01.exe   4312  RegOpenKey       HKCU\Software\MIHx01\Trainer01         NAME NOT FOUND
15:02:11.231 trainer01.exe   4312  CreateFile       C:\Labs\trainer01.exe                  SUCCESS
15:02:11.240 trainer01.exe   4312  Process Exit                                            SUCCESS
```

Illustrative output (simulated) for a sample that sets persistence:

```text
Time         Process         PID   Operation        Path                                                       Result
15:10:42.118 notes_sync.exe  5120  RegSetValue      HKCU\Software\Microsoft\Windows\CurrentVersion\Run\NotesSync  SUCCESS
15:10:42.120 notes_sync.exe  5120  WriteFile        C:\Users\lab\AppData\Roaming\NotesSync\ns.exe               SUCCESS
```

## Interpreting the results

::diagram[dynamic-workflow]

:::beginner
- `NAME NOT FOUND` on a registry key means the key does not exist yet. The program looked for it.
- `RegSetValue` under a `Run` key means "start me again at every logon".
- `WriteFile` into AppData often means the program copied something there.
:::

:::intermediate
- The `trainer01.exe` trace matches static analysis: it opens `HKCU\Software\MIHx01\Trainer01` read-only and writes nothing.
- Good first filters for malware: `Operation is RegSetValue`, `Operation is WriteFile`, `Operation is Process Create`.
- Follow child processes: filter on their names or PIDs too, not just the first sample.
- The `Detail` column shows the data written to a registry value, such as the path in a `Run` value.
:::

:::advanced
- Each event has a stack (double-click, then the Stack tab). It shows which module and function caused the operation. With symbols it can point into the sample's own code.
- Heavy captures can reach millions of events. Filter early, or drop filtered events, to keep the VM responsive.
- Common startup locations to watch: `HKCU` and `HKLM` `\Software\Microsoft\Windows\CurrentVersion\Run` and `RunOnce`, services under `HKLM\SYSTEM\CurrentControlSet\Services`, scheduled tasks under `HKLM\SOFTWARE\Microsoft\Windows NT\CurrentVersion\Schedule\TaskCache\Tasks`.
- Malware may check for analysis tools by process or window name. If a sample exits at once with no activity, consider that it saw Procmon.
:::

:::analyst How analysts use it
Procmon gives the **evidence** for a behaviour claim: the exact time, process, operation, path and value. Pair it with Regshot for a summary and with Process Explorer for live state.
:::

:::exam What to do fast
- Filter by process name, then by `RegSetValue` and `WriteFile`.
- Find the file the sample drops and the registry value it sets.
:::

## Common mistakes

- Starting the sample before Procmon is capturing.
- Forgetting to clear old events, then reading noise from before the run.
- Filtering only the first process and missing the child process that does the real work.
- Double-clicking the sample, which hides console messages.
- Thinking "Exclude" filters delete events. They only hide them.

## Limitations

- It records what happened, not why. Use a debugger or disassembler for the logic.
- Network events show endpoints and sizes, not packet contents. Use Wireshark or FakeNet-NG for that.
- Kernel-level tricks and some injected code paths may be hard to attribute.
- Malware can detect it and stay quiet.

## Related lessons

- Procmon
- Process monitoring
- Behavioral evidence
- Registry analysis
- Persistence concepts
- Dynamic methodology
