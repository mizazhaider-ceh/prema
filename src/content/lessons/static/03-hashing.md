---
id: hashing
title: Hashing samples
track: static
order: 3
minutes: 30
summary: Compute MD5, SHA-1 and SHA-256 of a sample, use them to identify and share it safely, and know when a similarity hash is the better tool.
prereqs: file-identification
concepts: hash, md5, sha1, sha256, avalanche-effect, collision, imphash, fuzzy-hash, ssdeep, tlsh, ioc, opsec
tools: hashing, pestudio, die
labs: lab-hashing
---

## In short

- A **hash** is a short fixed-size fingerprint computed from a file's bytes.
- Same bytes, same hash. One changed bit, a completely different hash.
- The file **name is not part of the hash**. Renaming changes nothing.
- Analysts use SHA-256 to identify samples, search reputation services, share indicators and build allow and deny lists.
- Similarity hashes (imphash, ssdeep, TLSH) find files that are *alike*, not identical.

## What it is

:::beginner
A hash is like a fingerprint for a file.

- You feed the file into a hash function.
- Out comes a short code, for example 64 hex characters.
- The same file always gives the same code.
- A different file almost surely gives a different code.
- You cannot rebuild the file from the code. It only works one way.
:::

:::intermediate
The three hashes you will meet most:

| Hash | Output size | Hex characters | Status |
|---|---|---|---|
| MD5 | 128 bits = 16 bytes | 32 | Broken for collisions, still used as a quick ID |
| SHA-1 | 160 bits = 20 bytes | 40 | Broken for collisions, still common in older tools |
| SHA-256 | 256 bits = 32 bytes | 64 | Current standard for sample IDs |

Example: the hashes of the 10-byte text `MIH{hello}`:

```text
MD5     0a23829fa65ceb7cc1e7d7f6e53e7ec9
SHA-1   955fdb82458aa6086d243e9e31619dfe75ba0159
SHA-256 b51f566f8cfec54135045f92a63d8907d645d52bbe6e39a870865c93d9670741
```

The hash of empty input is also worth knowing. If you see it, the file you hashed was empty:

```text
MD5     d41d8cd98f00b204e9800998ecf8427e
SHA-256 e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855
```
:::

:::advanced
Properties of a cryptographic hash function H:

| Property | Meaning | Why analysts care |
|---|---|---|
| Deterministic | Same input, same output | Two people get the same ID |
| Fixed length | Output size does not depend on input size | A 4 GB image and a 10-byte string give the same length |
| Preimage resistance | Given a hash, you cannot find an input for it | The hash does not reveal the file |
| Second preimage resistance | Given a file, you cannot make another file with the same hash | Nobody can swap your sample for another with the same ID |
| Collision resistance | You cannot find *any* two inputs with the same hash | Needed for trust in signatures and allow lists |
| Avalanche effect | One input bit changes about half the output bits | Tiny edits are always visible |

MD5 lost collision resistance in 2004, and practical attacks followed: researchers built two different files with the same MD5, and in 2012 an MD5 collision was used to forge a code-signing certificate. A public SHA-1 collision was shown in 2017. For identifying a sample you already hold, MD5 still works in practice, because an attacker would need to make *your* file collide on purpose. For anything that grants trust, use SHA-256.
:::

::widget[hash-lab]

## Why it exists

:::beginner
Names are useless as IDs.

- The same program can be called `invoice.exe` on one computer and `setup.exe` on another.
- Two different programs can share a name.
- A hash depends only on the content, so it works everywhere.
:::

:::intermediate
What analysts do with hashes:

- **Identify**: "Is this the same file as in yesterday's alert?"
- **Look up**: search a reputation service such as VirusTotal by SHA-256 to see if the file is known.
- **Share**: put the hash in a report as an indicator of compromise (IOC). Others can search for it without receiving the file.
- **Allow and deny lists**: security products block known bad hashes and trust known good ones.
- **Verify integrity**: after copying a sample, hash it again to be sure it did not change.
- **Track your own work**: hash the original before you patch a copy.
:::

:::advanced
Searching by hash and uploading are very different actions.

- A **search** sends only 64 hex characters. If the file is known, you get the report. If not, you learn that, and you have shared nothing.
- An **upload** gives the file itself to the service. It can then be downloaded or studied by others. Attackers watch for their own hashes appearing, which tells them they were found.

For confidential or exam samples, search only.
:::

:::warn OPSEC
Never upload a sample from a customer, a colleague's incident, a contest, or an exam to a public service unless you are allowed to. Search its SHA-256 instead.
:::

## How it works: what goes into a hash

::diagram[file-vs-process]

:::beginner
A file has two parts:

- its **content** (the bytes inside),
- its **metadata** (name, folder, dates, owner), kept by the file system.

The hash uses only the content. So:

- rename the file: same hash,
- move it to another folder: same hash,
- change one byte: new hash.
:::

:::intermediate
Try it in your VM:

```cmd
certutil -hashfile invoice_viewer.exe SHA256
ren invoice_viewer.exe totally_new_name.bin
certutil -hashfile totally_new_name.bin SHA256
```

Both commands print the same 64 hex characters.

Commands per platform:

```powershell
# PowerShell (default algorithm is SHA256)
Get-FileHash .\invoice_viewer.exe
Get-FileHash .\invoice_viewer.exe -Algorithm MD5
```

```cmd
:: cmd.exe (default algorithm is SHA1, so name it)
certutil -hashfile invoice_viewer.exe SHA256
certutil -hashfile invoice_viewer.exe MD5
```

```text
# Linux
sha256sum invoice_viewer.exe
md5sum invoice_viewer.exe
sha1sum invoice_viewer.exe
```
:::

:::advanced
Edge cases:

- **Alternate data streams** on NTFS (`file.exe:hidden`) are not part of the main stream's hash. A tool that hashes `file.exe` reads the main stream only.
- **The Authenticode hash** used for code signing is *not* the file's SHA-256. It skips the `CheckSum` field, the certificate data directory entry and the certificate data itself. So signing a file changes its SHA-256 but its Authenticode hash describes the content before the signature.
- **Hashing a process in memory** gives a different result from the file. The loader changes bytes during loading (relocations, the import address table), and sections are laid out differently.
- **Section hashes.** pestudio and other tools show an MD5 per section. Two files that differ only in a resource share the hash of their `.text` section.
:::

## How it works: the avalanche effect

:::beginner
Change one letter. The hash changes completely.

- `MIH{hello}` gives SHA-256 starting `b51f566f...`
- `MIH{hellp}` gives SHA-256 starting `6712aab3...`

You cannot tell from two hashes how similar the files are.
:::

:::intermediate
Measured on these two inputs:

| Hash | Bits that changed | Out of |
|---|---|---|
| MD5 | 76 | 128 |
| SHA-256 | 117 | 256 |

Both are close to half, which is exactly what a good hash should do.

A simple non-cryptographic hash behaves differently. Run the program below. It uses FNV-1a, a fast hash used in hash tables, and counts how many output bits change.
:::

```c-run
#include <stdio.h>
#include <string.h>

unsigned int fnv1a(char *s) {
    unsigned int h = 0x811C9DC5u;
    int i;
    for (i = 0; s[i] != 0; i++) {
        h = h ^ (unsigned char)s[i];
        h = h * 0x01000193u;
    }
    return h;
}

int count_bits(unsigned int x) {
    int n = 0;
    while (x != 0) {
        n = n + (x & 1);
        x = x >> 1;
    }
    return n;
}

int main(void) {
    unsigned int a = fnv1a("MIH{hello}");
    unsigned int b = fnv1a("MIH{hellp}");
    printf("FNV-1a MIH{hello} = 0x%08X\n", a);
    printf("FNV-1a MIH{hellp} = 0x%08X\n", b);
    printf("bits changed: %d of 32\n", count_bits(a ^ b));
    return 0;
}
```

:::advanced
FNV-1a changes only 14 of 32 bits here, and the top byte `F0` stays the same, because the last character only affects the last few rounds. A cryptographic hash mixes every input bit through many rounds, so the change spreads over the whole output.

This matters when you meet a home-made "checksum" in a sample (for example to hash API names, see the obfuscation lesson). Such hashes are chosen for speed, not security, and patterns in them are normal.
:::

## How it works: similarity hashes

::diagram[import-resolution]

:::beginner
A normal hash says only "same" or "different".

Malware authors make many small variants. Each variant has a new SHA-256. To find "brothers and sisters" of a sample, analysts use **similarity hashes**. They give similar values for similar files.
:::

:::intermediate
Three you will see in reports:

| Name | Built from | Compare by |
|---|---|---|
| imphash | The list of imported DLLs and functions, in order | Exact match |
| ssdeep | Pieces of the file content (fuzzy hashing) | Score 0 to 100, higher is more similar |
| TLSH | Statistics of byte patterns | Distance, lower is more similar, 0 is identical |

**imphash** in short: take each import as `dll.function`, lowercase it, drop the `.dll` extension, join them with commas in the order they appear, and take the MD5. Example import list:

```text
kernel32.createfilea,kernel32.writefile,kernel32.getmodulefilenamea,wininet.internetopena,wininet.internetopenurla,wininet.internetreadfile
```

MD5 of that text: `bbd7755a0ef6679fa9d26201fc89248e`. Two builds of the same source, compiled the same way, often share this value even when their SHA-256 differs.
:::

:::advanced
Limits of each:

- **imphash** depends on import *order*. Re-linking can change it. All files packed by the same packer share the packer's tiny import list, so a common imphash among packed files says "same packer", not "same malware". .NET files all import only `mscoree.dll!_CorExeMain`, so imphash is useless for them.
- **ssdeep** splits the file at content-defined points and hashes the pieces. It works well for files with shared large blocks. It is weak for small files and for files where content moves around.
- **TLSH** needs a minimum amount of input (about 50 bytes) and is more robust to small reorderings than ssdeep.

Different tools compute imphash slightly differently, for example in how they name imports that are by ordinal only. Compare imphash values from the same tool.
:::

## In memory and in the CPU

:::beginner
A hash is about the file on disk. When the program runs, its memory changes all the time, so a "memory hash" is not a stable ID.
:::

:::intermediate
For this reason, IOCs from running systems often combine:

- the **file hash** of the executable on disk (stable),
- the **path** and **name** (easy to change),
- **behaviour** (registry keys, domains contacted).
:::

:::advanced
Malware also uses hashing itself:

- to check whether a file was already infected,
- to compare a typed password against a stored hash instead of a stored plain password,
- to find API functions by the hash of their name (so the name never appears as a string).

In disassembly, recognise known algorithms by their constants. MD5 starts its state with `0x67452301`, `0xEFCDAB89`, `0x98BADCFE`, `0x10325476`. SHA-1 uses the same four plus a fifth, `0xC3D2E1F0`, so check for the fifth before you decide. SHA-256 starts with `0x6A09E667`, `0xBB67AE85`. FNV-1a uses `0x811C9DC5` and `0x01000193`. Finding such a constant tells you which algorithm a function implements before you read a single loop.
:::

## In code and in assembly

:::intermediate
Programs that hash data on Windows often import from `advapi32.dll` (`CryptCreateHash`, `CryptHashData`, `CryptGetHashParam`) or from `bcrypt.dll` (`BCryptHashData`). The algorithm ID passed to `CryptCreateHash` names the algorithm: `0x8003` is MD5 (`CALG_MD5`), `0x8004` is SHA-1 (`CALG_SHA1`), `0x800C` is SHA-256 (`CALG_SHA_256`).

```asm
lea     eax, [ebp+hHash]
push    eax              ; phHash
push    0                ; dwFlags
push    0                ; hKey
push    8003h            ; Algid = CALG_MD5
push    [ebp+hProv]      ; hProv
call    ds:CryptCreateHash
```
:::

:::advanced
A password check that compares MD5 hashes means static analysis can show the stored hash but not the password. You then either find the password elsewhere, or test the logic dynamically. Do not spend exam time trying to reverse a hash.
:::

## How to observe it

:::beginner
- Use the `hash-lab` widget above. Type text and watch the hashes change.
- In your VM, run `Get-FileHash` on a file, rename it, and run it again.
:::

:::intermediate
- pestudio shows MD5, SHA-1, SHA-256 and imphash on its first page.
- DIE has a hash tool under its menu.
- Record the SHA-256 in your evidence log before anything else.
:::

:::advanced
- Hash dropped files and carved files too, and record which file produced them.
- Hash each section if you suspect two samples share code.
:::

## Interpreting what you see

| Situation | Meaning | Next step |
|---|---|---|
| Hash lookup returns a known family | Probably that family | Read the report, verify key claims yourself |
| Hash lookup returns nothing | Unknown, not "clean" | Full triage |
| Same imphash as a known sample | Similar build or same packer | Check if packed, compare sections |
| High ssdeep score with a known sample | Shares large content blocks | Diff the two files |
| Hash is `d41d8cd9...` (MD5) | You hashed an empty file | Check the copy or path |

## Common mistakes

:::mistake "Renaming changes the hash"
The file name is metadata in the file system. The hash is computed from content. Renaming, moving and changing dates leave the hash unchanged.
:::

:::beginner
- Comparing a SHA-256 with an MD5. Check the length: 32, 40 or 64 hex characters.
- Typing a hash by hand. Copy and paste it.
:::

:::intermediate
- Forgetting that `certutil` defaults to SHA-1.
- Thinking "no detections" means safe. It only means "never seen".
- Using imphash on .NET files.
:::

:::advanced
- Using MD5 for trust decisions (allow lists, signatures).
- Comparing imphash values from two different tools.
- Expecting the memory image to hash like the file.
:::

## How it connects

- Hashes go into IOC lists and YARA work in `detection-iocs-yara`.
- imphash depends on the import table from `imports-exports`.
- Hashing API names is a technique covered in `obfuscation-indicators`.
- Authenticode signatures are covered in `resources-tls-overlays`.

:::exam Exam speed
Some practical tasks give you an MD5 to confirm you have the right sample. Run `certutil -hashfile file MD5` first, so you do not analyse the wrong file.
:::

## You should now be able to

- State the output size of MD5, SHA-1 and SHA-256 in bits, bytes and hex characters.
- Compute file hashes with certutil, Get-FileHash and sha256sum.
- Explain why renaming a file does not change its hash, and why one changed byte does.
- Explain the difference between searching a hash and uploading a file, and why it matters.
- Explain what imphash, ssdeep and TLSH measure and when each fails.
- Recognise hash algorithm constants in disassembly.
