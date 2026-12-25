---
id: process-explorer
name: Process Explorer
category: dynamic
platform: Windows
license: Freeware (Sysinternals)
website: https://learn.microsoft.com/sysinternals/downloads/process-explorer
docs: https://learn.microsoft.com/sysinternals/downloads/process-explorer
summary: A detailed task manager that shows the process tree, loaded DLLs, open handles and image details of every running process.
lessons: process-monitoring, processes-and-threads, running-samples, dlls-and-apis, handles-registry-services
labs: lab-procmon
---

## Purpose

Process Explorer shows what is running **right now**.

- Parent and child processes as a tree.
- The DLLs each process has loaded.
- The handles each process has open: files, registry keys, mutexes, events, threads.
- Image path, command line, signature status and strings of a process.

:::beginner
Task Manager tells you who is in the building. Process Explorer also tells you who brought whom in, which rooms they opened, and what tools they carry.
:::

## Main capabilities

- Process tree with parent-child links.
- Lower pane in **DLL mode** (loaded DLLs and memory-mapped files) or **handle mode** (open handles).
- Search across all processes for a handle or DLL name.
- Properties per process: image, command line, threads, TCP/IP, strings (image and memory).
- Signature verification of images.
- Optional VirusTotal hash lookup.
- Colour highlighting of new and exiting processes.

## Install and set up

- Download from the official Microsoft Learn page (`ProcessExplorer.zip`), or run it from Sysinternals Live.
- The current page lists Process Explorer v17.22 for Windows 11 and Windows Server 2019 or later.
- Run `procexp.exe` (or `procexp64.exe` on 64-bit Windows) as administrator in the VM.

:::tip Keep short-lived processes visible
Open **Options > Difference Highlight Duration** and raise it. New processes stay green and exiting ones stay red for longer, so you can catch a child process that lives for a second.
:::

:::warn Keep VirusTotal off in the lab
Under **Options > VirusTotal.com** you can check hashes online and even submit unknown files. Do not enable submission with lab samples. Uploading a sample shares it with the world.
:::

## The interface

::widget[process-tree]

| Area | What it shows |
|---|---|
| Upper pane | All processes, as a tree, with CPU, memory, PID, company |
| Lower pane | DLLs or handles of the selected process |
| Properties window | Image, threads, TCP/IP, security, environment, strings |
| Colours | Green: new process. Red: exiting process. Purple: packed image |

Keys:

| Key | Action |
|---|---|
| `Ctrl+L` | Show or hide the lower pane |
| `Ctrl+D` | Lower pane in DLL mode |
| `Ctrl+H` | Lower pane in handle mode |
| `Space` | Pause or resume screen updates |
| `Ctrl+F` | Find a handle or DLL |

If the tree is flat, click the **Process** column header until it sorts as a tree.

## Guided walkthrough

1. Start Process Explorer as administrator.
2. Turn on **Options > Verify Image Signatures**. Add the **Verified Signer** column if needed.
3. Open a command prompt and keep it visible next to Process Explorer.
4. Start the sample from the prompt: `notes_sync.exe`.
5. Watch for a green line. Note the process name, PID and parent.
6. Press `Space` to pause updates, so the list stops moving.
7. Select the process. Press `Ctrl+D`. Look for unusual DLLs (networking, crypto).
8. Press `Ctrl+H`. Look for mutexes, files and registry keys.
9. Double-click the process. Check **Image** (path, command line, parent) and **Strings** (compare Image and Memory).
10. Press `Space` again to resume.

## Example input and output

Illustrative output (simulated, shortened) of the tree after starting `notes_sync.exe`:

```text
Process                 PID   Description         Verified Signer
explorer.exe            2140  Windows Explorer    (Verified) Microsoft Windows
  cmd.exe               4980  Windows Command...  (Verified) Microsoft Windows
    notes_sync.exe      5120                      (No signature was present in the subject)
      ns.exe            5236                      (No signature was present in the subject)
```

Illustrative output (simulated, shortened) of handle mode for `ns.exe`:

```text
Type      Name
Mutant    \Sessions\1\BaseNamedObjects\MIH-notes-sync-single
Key       HKCU\Software\Microsoft\Windows\CurrentVersion\Run
File      C:\Users\lab\AppData\Roaming\NotesSync\ns.log
```

Properties tabs you will use most:

| Tab | Look for |
|---|---|
| Image | Path, command line, parent, verified signer |
| Threads | Start addresses of threads (a thread starting outside any module is suspicious) |
| TCP/IP | Open connections and listening ports |
| Strings | Image strings versus memory strings |
| Environment | Variables the process was started with |

## Interpreting the results

::diagram[process-states]

:::beginner
- `notes_sync.exe` started `ns.exe`. A sample that starts a copy of itself from AppData is worth a closer look.
- "No signature" is common for malware, but also for small homemade tools.
:::

:::intermediate
- A **Mutant** handle is a mutex. Many programs use a named mutex so only one copy runs. The name is a good indicator for detection rules.
- An open handle to a `Run` key fits a persistence step. Confirm the actual write in Procmon.
- Compare **Strings > Image** with **Strings > Memory**. Strings that exist only in memory were unpacked or decoded at runtime.
- A purple process means Process Explorer thinks the image is packed.
:::

:::advanced
- The parent PID can be reused after the parent exits. A process whose parent is gone shows at the top level. Check the parent in the Image tab.
- Process Explorer polls. A process that lives shorter than one refresh can be missed completely. Procmon records it reliably.
- Loaded DLLs reveal runtime loading: if `ws2_32.dll` is loaded but the import table never named it, the sample loaded it with `LoadLibrary`.
- An image with a Microsoft name but an odd path (for example `svchost.exe` in AppData) is a classic masquerading sign.
:::

::diagram[threads-context]

:::exam What to do fast
- Find the sample's process and child processes, note PIDs and parents.
- Read its mutex names and loaded DLLs.
:::

## Common mistakes

- Starting the sample before Process Explorer is open.
- Keeping the default highlight duration and missing short-lived children.
- Taking "verified" or "not verified" as a verdict on its own.
- Leaving VirusTotal submission switched on.

## Limitations

- It shows a moment, not a history. Use Procmon for history.
- It cannot see processes that start and end between refreshes.
- Malware can look for `procexp` by name and change its behaviour.
- It shows that a handle is open, not what was written through it.

## Related lessons

- Process monitoring
- Processes and threads
- Running samples
- DLLs and APIs
- Handles, registry and services
