# MIHx01 PE engine

Read-only static analysis of Windows PE files, in plain TypeScript, for the
browser. Files are parsed, never executed. No Node APIs, no Web Crypto, no
network. `parsePE()` never throws: problems go into `errors` (that part could
not be parsed) and `anomalies` (it parsed, but something is unusual).

```ts
import { parsePE, rvaToOffset, classifyImports } from './engine/pe';
import { extractStrings, hashAll, identify, scanEmbedded } from './engine/bytes';
import { SAMPLES, sampleBytes } from './samples/samples';

const pe = parsePE(sampleBytes(SAMPLES[0]));
pe.sections[0].entropy;           // bits per byte, 0..8
rvaToOffset(pe, 0x1000);          // { value: 0x400, region: 'section', section: '.text', ... }
classifyImports(pe).groups;       // capability hints, with the caveat text
```

## What is parsed

| Part | Details |
| --- | --- |
| DOS header | All 19 `IMAGE_DOS_HEADER` fields as `Field {name, offset, size, value, hex, meaning}`; stub range and the "This program cannot be run in DOS mode" text. |
| Rich header | XOR key, decoded entries (comp id, product id, build, count), checksum recomputed and compared with the key. |
| NT headers | Signature, COFF header (Machine name, TimeDateStamp as ISO UTC, Characteristics flags), optional header PE32 and PE32+ (every field with its file offset), Subsystem name, DllCharacteristics flags, 16 data directories with names, meaning, RVA, size, containing section and file offset. |
| Sections | Every header field with offsets, decoded flags, R/W/X booleans, entropy of the raw data, per-section anomalies. |
| Imports | Per DLL: INT/IAT RVAs, functions by name + hint or by ordinal (name looked up for ws2_32/wsock32/oleaut32), IAT slot RVA and VA, INT slot RVA. Delay-load imports (both RVA and old VA-based descriptors) and bound imports. |
| Exports | DLL name, ordinal base, functions with name, ordinal, RVA, forwarder string, section. |
| Resources | Full tree (type with RT_ names, name or id, language), each leaf's data RVA, size, file offset, entropy and detected magic; VS_VERSIONINFO (fixed info, all string tables, translations); manifest text. |
| Relocations | Block count, entry count, count per type. |
| TLS | Directory fields; callback array read until a zero pointer (max 64). |
| Debug | Entries with type names; CodeView RSDS (PDB path, GUID, age, symbol-server id) and NB10. |
| Security directory | Certificate table entries. Its address is a FILE OFFSET; it is not mapped. |
| Overlay | Start (same rule as `pefile.get_overlay_data_start_offset()`), size, entropy, magic, and how much of it is the certificate table. |
| CLR | Header presence, runtime version, flags, metadata version string. |
| imphash | Same algorithm as `pefile.get_imphash()`, including pefile's ordinal tables (`ordlookup.ts`, ported from pefile, MIT). `imphashInput` holds the joined string. |
| Entry point | RVA, VA, section, file offset. |
| Anomalies | e_lfanew, timestamps, unknown machine, alignment, SizeOfImage, RWX sections, executable sections with no raw data, huge virtual size, raw data past EOF, packer/unusual/empty section names, high entropy, overlapping sections, entry point outside sections / not executable / in last section, TLS callbacks, missing or very few imports, overlay, Rich checksum, PDB path, signed file, .NET. |

Address helpers (`address.ts`): `rvaToOffset`, `offsetToRva`, `vaToRva`, `rvaToVa`,
`vaToOffset`, `sectionForRva`, `sectionForOffset`, `peLocator`. They return
`{ value: null, reason, region }` when an address is not mapped. Regions:
`header` (RVA equals offset), `section`, `memory-only` ("this RVA is in memory
only, it has no bytes in the file"), `file-padding`, `gap`, `overlay`, `outside`.

Capability hints (`capabilities.ts`): `API_KB` has 230 Windows API base names
(A/W variants and Zw aliases are matched) in 21 categories, each with a short
description, a "why an analyst cares" note, an interest level and MITRE ATT&CK
ids only where the mapping is standard, marked `standard`, `possible` or
`needs-context` (for example RegSetValueEx -> T1547.001 needs a Run key).
`classifyImports(pe)` groups the file's imports and always returns the caveat
"Imports show what the program can call, not what it does."

## Byte tools (`../bytes`)

- `hash.ts`: MD5, SHA-1, SHA-256, CRC-32 (pure TS, synchronous).
- `strings.ts`: ASCII and UTF-16LE extraction with the exact GNU `strings -a` rules
  (printable = 0x20..0x7E plus TAB; retry starts one byte after the failing
  character, so UTF-16 strings may start at odd offsets), optional section + RVA.
- `entropy.ts`, `magic.ts` (41 signatures, `identify`, `scanEmbedded`), `hexdump.ts`,
  `encodings.ts` (text to bytes, own base64, XOR + brute force, hex input parsing).

## Oracle test results

`npx vitest run tests/pe` (vitest 2.1.9, pefile 2024.8.26, GNU strings 2.42):
**208 tests, all passing.**

- `oracle.test.ts` (127): for each of the 9 samples, parsePE is compared with
  pefile: every DOS/COFF/optional header field (offset and value), the 16 data
  directories, every section field and entropy, entry point, imports (DLL,
  name, hint, ordinal, IAT slot VA), delay imports, exports (name, ordinal, RVA,
  forwarder), resource leaves (type/name/language, RVA, size) and version
  strings, TLS fields and callbacks, debug types and PDB path/GUID/age,
  relocation block/entry counts, Rich key and values, overlay offset, imphash,
  and ~800-1100 RVA/offset conversions per file vs `get_offset_from_rva`,
  `get_rva_from_offset` and `get_section_by_rva`. Sample sha256 values are
  checked against `samples.ts`.
- `strings.test.ts` (24): byte-for-byte identical output to `strings -a -n 4 -t d`
  and `strings -a -el -n 4 -t d` on all samples and on a 200 KB random buffer.
- `bytes.test.ts` (33): hashes vs `node:crypto` for sizes 0..1 MB, CRC-32 vs zlib,
  base64 vs `Buffer`, entropy, magic, hexdump, hex parsing, XOR.
- `robustness.test.ts` (24): 500 random mutations of the samples plus 500 random
  MZ/PE skeletons: no exception, no "internal parser error", result serialisable;
  malformed inputs; synthetic edits (RWX, certificate table, CLR header, broken
  Rich checksum, overlapping sections, memory-only tails) also checked with
  pefile where it applies; sample facts; capability KB.

## Limitations

- Where pefile returns a file offset for an RVA in a section's virtual-only tail
  (it uses max(VirtualSize, SizeOfRawData) and so points into the next
  section's bytes), `rvaToOffset` returns `null` with a reason. Outside any
  section and the headers, pefile returns the RVA itself if it is below the file
  size; we return `null` (`gap`/`outside`). Everywhere a value is returned, it
  equals pefile's.
- Not parsed: load config directory (security cookie, SafeSEH, CFG tables),
  exception directory (.pdata), COFF symbol table, Authenticode signature
  contents (only the WIN_CERTIFICATE headers are read; nothing is verified),
  .NET metadata tables (only the root version string), icons/dialog contents.
- The Rich header checksum algorithm is the commonly documented one; it is
  validated on the synthetic header in `tiny64.exe` (MinGW writes no Rich
  header, so no real MSVC file is in the test set).
- pefile 2024.8.26 does not parse the CLR header; the CLR test checks our
  parse and pefile's data directory only.
- Strings: only ASCII-range UTF-16 text is found (as GNU strings); other
  scripts in UTF-16 are not extracted.
- Section entropy is of the raw bytes in the file (as pefile), not of memory.
