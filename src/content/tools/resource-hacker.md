---
id: resource-hacker
name: Resource Hacker
category: static
platform: Windows
license: Freeware
website: https://www.angusj.com/resourcehacker/
summary: A resource viewer, editor and compiler for Windows executables, used to inspect and extract icons, dialogs, version info and embedded binary data.
lessons: resources-tls-overlays, pe-sections, file-identification, static-methodology
labs: lab-triage-report
---

## Purpose

The `.rsrc` section of a PE file holds **resources**: icons, menus, dialogs, string tables, version information, manifests, and any binary data the author wants to bundle.

Resource Hacker opens that section as a tree. You can:

- See what the program shows to the user (dialogs, menus, icons).
- Read the version information and manifest.
- Find and save embedded files, such as a second executable hidden as a resource.

:::beginner
A program's resources are its luggage. Most travellers carry clothes and a toothbrush (icons and text). Resource Hacker lets you open the bag and spot the one item that does not belong.
:::

## Main capabilities

- View and edit resources in `.exe`, `.dll`, `.scr` and similar files, 32-bit and 64-bit.
- Visual designers for menus and dialogs.
- Export binary resources to files, edit them in another tool, and import them back.
- Compile `.rc` scripts and decompile resources to script.
- Unknown binary resources are shown read-only as binary text.
- Almost every feature is also available from the command line.

## Install and set up

- Download only from the official site `https://www.angusj.com/resourcehacker/`.
- The current version on the site is 5.2.8 (March 2025), as an EXE installer or a ZIP package.
- It is freeware with no ads or nags. The licence limits redistribution and forbids using it to modify software illegally.
- Use the ZIP version in your analysis VM.

:::warn Extracting is not running
Saving a resource to disk does not run it. But if the resource is an executable, the saved file is a live sample. Give it a harmless extension such as `.bin`, hash it, and analyse it like any new sample.
:::

## The interface

| Area | What it shows |
|---|---|
| Resource tree (left) | Resource types, then names or IDs, then language IDs |
| Editor pane (right) | The selected resource as script text, image or binary |
| Toolbar | Compile, add, replace, save, dialog test |
| Action menu | Save resource to file, replace, add from file, delete |

Common resource types:

| Type | Meaning |
|---|---|
| Icon / Icon Group | Program icons |
| Dialog | Window layouts |
| String Table | Text used by the program |
| Version Info | Product name, company, file version |
| Manifest | Requested privileges, compatibility |
| RCData or a custom name | Raw binary data chosen by the author |

## Guided walkthrough

The example is `notes_sync.exe`, a harmless MIHx01 practice dropper that carries a second file as a resource.

1. Open `notes_sync.exe` in Resource Hacker (drag and drop).
2. Expand **Version Info**. Note product name, company and version. Compare them with what the file claims to be.
3. Expand **Manifest**. Check the `requestedExecutionLevel`.
4. Expand **String Table** and **Dialog**. Read the user-facing text.
5. Expand **RCDATA** (or any custom type). Select each item.
6. Look at the first bytes in the editor pane. `4D 5A` (`MZ`) means an embedded executable.
7. Use the **Action** menu to save the selected resource to a `.bin` file. Name it `notes_sync_res101.bin`.
8. Hash the saved file. Open it in DiE and PE-bear as a new sample.

## Example input and output

Illustrative output (simulated, shortened) of the resource tree:

```text
Icon Group
  MAINICON : 1033
Version Info
  1 : 1033
Manifest
  1 : 1033
RCDATA
  101 : 1033      (48,640 bytes)
```

Illustrative output (simulated, shortened) of the Version Info script:

```text
1 VERSIONINFO
FILEVERSION 1,0,0,4
PRODUCTVERSION 1,0,0,4
{
  BLOCK "StringFileInfo"
  {
    BLOCK "040904B0"
    {
      VALUE "CompanyName", "Notes Sync Labs"
      VALUE "FileDescription", "Notes synchronisation helper"
      VALUE "OriginalFilename", "ns.exe"
    }
  }
}
```

Illustrative output (simulated) of the first bytes of `RCDATA 101`:

```text
00000000  4D 5A 90 00 03 00 00 00 04 00 00 00 FF FF 00 00  MZ..............
```

## Interpreting the results

::diagram[pe-anatomy]

:::beginner
- `RCDATA 101` starts with `MZ`. It is a whole program stored inside this program.
- `OriginalFilename` is `ns.exe`, not `notes_sync.exe`. The embedded file and the version info may belong together.
:::

:::intermediate
- A dropper pattern: find resource, load it, write it to disk, run it. In imports you would see `FindResourceA`, `LoadResource`, `LockResource`, `SizeofResource`, then `CreateFileA`, `WriteFile` and a process start API.
- `1033` is the language ID for English (United States).
- High entropy in `.rsrc` can be an icon or compressed image, which is normal. An `MZ` header or high entropy in RCDATA is the interesting case.
- Version info is written by the author. It can lie. Compare it with signature data and the file's real behaviour.
:::

:::advanced
- Resources are found by walking the resource directory: type, then name or ID, then language. The data entry gives an RVA and size. Convert the RVA to a file offset to find the same bytes in HxD.
- Encrypted payloads in resources do not start with `MZ`. Look for a size close to a PE file, high entropy, and the code in the sample that reads it.
- Resource Hacker can replace icons and text. Malware authors sometimes do the same to make a file look like a document. A PDF icon on an `.exe` is a classic lure.
- Some packers and installers keep their payload in the overlay instead of `.rsrc`. Check both.
:::

::diagram[section-permissions]

:::analyst How analysts use it
Resource Hacker answers "what is bundled inside?". Embedded executables become new samples. Version info and manifest go into the report as metadata.
:::

:::exam What to do fast
- Open `.rsrc`, find any `MZ` resource, save it as `.bin`, hash it, and triage it.
:::

## Common mistakes

- Saving an embedded executable with `.exe` on the desktop and clicking it.
- Trusting version info as proof of who made the file.
- Missing custom resource types because only the usual folders were opened.
- Editing and saving the original sample.

## Limitations

- It shows resources only. Payloads stored in sections or overlays need other tools.
- It does not decrypt encrypted resources.
- It cannot tell you whether the code ever uses a resource. Check imports and code.
- Windows only.

## Related lessons

- Resources, TLS and overlays
- PE sections
- File identification
- Static methodology
