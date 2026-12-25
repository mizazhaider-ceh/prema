---
id: hashing
name: Hashing utilities
category: utility
platform: Windows, Linux, macOS
license: Built into the operating system (certutil, Get-FileHash, coreutils); HashMyFiles is freeware
website: https://learn.microsoft.com/powershell/module/microsoft.powershell.utility/get-filehash
docs: https://learn.microsoft.com/windows-server/administration/windows-commands/certutil
summary: Command-line and GUI tools that compute a file's MD5, SHA-1 or SHA-256 fingerprint for identification and reporting.
lessons: hashing, static-methodology, detection-iocs-yara
labs: lab-hashing, lab-triage-report
---

## Purpose

A hash is a short fingerprint of a file.

- Same bytes in, same hash out. Always.
- Change one bit, and the hash changes completely.
- Analysts hash every sample first. The hash names the sample in notes, reports and threat intelligence.

Tools covered here:

| Tool | Where | Notes |
|---|---|---|
| `Get-FileHash` | PowerShell (Windows, also PowerShell on Linux/macOS) | Default SHA256 |
| `certutil -hashfile` | Windows command prompt | Built into Windows |
| `sha256sum`, `md5sum`, `sha1sum` | GNU coreutils on Linux | Can also check lists |
| HashMyFiles | Free NirSoft GUI for Windows | Many files at once |

:::beginner
A hash is like a fingerprint. Two people never share one. If the fingerprint at the scene matches the one on file, you know who it is, without seeing the face.
:::

## Main capabilities

- `Get-FileHash`: algorithms `SHA1`, `SHA256`, `SHA384`, `SHA512`, `MD5`. Output has `Algorithm`, `Hash` and `Path`.
- `certutil -hashfile InFile [HashAlgorithm]`: hash algorithms listed by Microsoft are `MD2 MD4 MD5 SHA1 SHA256 SHA384 SHA512`.
- `sha256sum`: prints `checksum`, a space, a mode character, and the file name. `-c` checks a saved list.
- HashMyFiles: MD5, SHA1, CRC32, SHA-256, SHA-512, SHA-384 for files or whole folders, Explorer context menu option.

## Install and set up

- `Get-FileHash` and `certutil` are already on Windows.
- `sha256sum` and friends are part of GNU coreutils, already installed on most Linux systems.
- HashMyFiles: download only from the official NirSoft page `https://www.nirsoft.net/utils/hash_my_files.html`. Use the x64 zip on 64-bit Windows. It runs without installing.

:::warn OPSEC: search, do not upload
Searching a hash on a public service only reveals that someone is interested in that hash. Uploading the file gives the file itself away. Never upload lab or work samples. In an offline lab, just record the hash.
:::

## The interface

::widget[hash-lab]

```powershell
Get-FileHash .\trainer01.exe
Get-FileHash .\trainer01.exe -Algorithm MD5
Get-FileHash .\samples\* -Algorithm SHA256 | Format-List
```

```cmd
certutil -hashfile trainer01.exe SHA256
certutil -hashfile trainer01.exe MD5
```

```text
sha256sum trainer01.exe
md5sum trainer01.exe
sha256sum -c hashes.txt
```

## Guided walkthrough

1. Copy the sample into your working folder in the VM.
2. Open PowerShell in that folder.
3. Run `Get-FileHash .\trainer01.exe`. Copy the SHA-256.
4. Run it again with `-Algorithm MD5`. Some reports and lab sheets list MD5.
5. Compare the MD5 with the value in your lab sheet. If they differ, you have the wrong file or a damaged copy.
6. Run `certutil -hashfile trainer01.exe SHA256` and check it matches step 3.
7. Change one byte of a **copy** in HxD, save, and hash the copy. See how different the hash is.
8. Write all hashes in your report header.

## Example input and output

Real output of GNU coreutils on the MIHx01 build of `trainer01.exe` (your own build will give other values, because the build time is stored in the file):

```text
$ sha256sum trainer01.exe
bfeffae3effdaaecd139f3bc7a249cd9b621035d05674c304d52ccc69f7b739e  trainer01.exe
$ md5sum trainer01.exe
9fd1cdff2a90cdd790e7c34bdec0d61c  trainer01.exe
$ sha1sum trainer01.exe
6229ac271d564d2a60714f7e2cd786207598b1d5  trainer01.exe
```

Illustrative output (simulated layout; the hash is the real SHA-256 from above) of `Get-FileHash`:

```text
Algorithm       Hash                                                                   Path
---------       ----                                                                   ----
SHA256          BFEFFAE3EFFDAAECD139F3BC7A249CD9B621035D05674C304D52CCC69F7B739E       C:\Labs\trainer01.exe
```

Real output of checking a list of known hashes on Linux (`sha256sum -c` reads lines of `hash  filename`):

```text
$ cat hashes.txt
bfeffae3effdaaecd139f3bc7a249cd9b621035d05674c304d52ccc69f7b739e  trainer01.exe
$ sha256sum -c hashes.txt
trainer01.exe: OK
```

## Interpreting the results

:::beginner
- MD5 is 32 hex digits. SHA-1 is 40. SHA-256 is 64.
- Upper case or lower case does not matter. `BFEF...` and `bfef...` are the same hash.
- The same file always gives the same hash, on any computer, with any tool.
:::

:::intermediate
- The file name is **not** part of the hash. Renaming `trainer01.exe` to `invoice.pdf.exe` does not change it.
- Two builds of the "same" program usually differ, because the PE header holds a timestamp. Different hash, similar behaviour.
- A hash only identifies exact copies. One changed byte gives a new hash. That is why analysts also use fuzzy hashes and import hashes for similar files.
- `Get-FileHash` uses SHA256 when you do not name an algorithm.
:::

:::advanced
- MD5 and SHA-1 have known collision attacks. Microsoft's own documentation says to use them only for simple change checks. Report SHA-256 as the main identifier, with MD5 for lookups in older databases.
- A hash of a packed file differs from the hash of the unpacked payload. Hash both, and say which is which.
- In `sha256sum` output, the hash is followed by a space and then a mode character: a space for text mode or `*` for binary mode. On GNU systems both modes give the same hash.
- An import hash (imphash) is computed from the import table, not the whole file. Tools such as pestudio show it. It groups related builds.
:::

:::analyst How analysts use it
The SHA-256 is the primary key of a sample: in the evidence list, in threat intel lookups, in YARA test sets and in the final report.
:::

:::exam What to do fast
- Hash the sample first, before any other step, and compare with the given hash.
:::

## Common mistakes

- Hashing a file after editing it, then reporting the wrong value.
- Uploading a sample to a public site to "check the hash".
- Thinking a different hash means a different malware family.
- Copying a hash with a missing character. Always copy, never retype.

## Limitations

- A hash says nothing about behaviour.
- It matches only identical files.
- MD5 and SHA-1 are weak against deliberate collisions.
- `certutil`'s documentation does not state its default algorithm, so always name the algorithm.

## Related lessons

- Hashing
- Static methodology
- Detection, IOCs and YARA
