# PREMA by MIHx01

PREMA stands for Practical Reverse Engineering and Malware Analysis. It is made by MIHx01.

An interactive academy for reverse engineering and malware analysis: static analysis, dynamic analysis,
x86 assembly, debugging, Windows internals, C and memory, and defensive malware research.

## Open it

- **No install needed:** open `dist/index.html` in Chrome, Edge or Firefox. It is one self-contained file
  (about 4 MB). It works offline, straight from disk. Nothing is loaded from the internet.
- Progress, notes and bookmarks are saved in your browser (local storage). Use Progress > Export to keep a backup.

## Build it yourself

Needs Node.js 20 or newer.

```
npm install
npm run build        # type check, then writes dist/index.html
npm run dev          # local dev server with live reload
npm test             # all unit, engine, widget and lab tests (vitest)
npm run validate     # checks every lesson, tool guide and question file
```

Engine checks that need Linux tools:

```
node scripts/x86/nasm-compare.mjs    # encoder vs nasm, byte for byte (needs nasm)
node scripts/x86/diff-test.mjs       # CPU vs a real x86 CPU (needs nasm, ld, 32-bit support)
bash scripts/samples/build.sh        # rebuilds the training samples (needs mingw-w64, python3; upx optional)
```

## What is inside

| Part | Count |
|---|---|
| Lessons, each with Beginner, Intermediate and Advanced text | 68 in 9 tracks (about 219,000 words with tool guides) |
| Quiz questions, each option explained | 699 |
| Tool guides (HxD, DIE, PE-bear, pestudio, Strings, Ghidra, IDA Free, Procmon, Process Explorer, Regshot, x32dbg, Wireshark, hashing, FakeNet-NG, CFF Explorer, dnSpy, Resource Hacker) | 17 |
| Interactive labs with automatic checks, hints and walkthroughs | 22 (6 beginner, 11 intermediate, 5 advanced) |
| Workbench tools (simulators and analysers) | 23 |
| Original SVG diagrams | 49 (38 interactive) |
| Glossary terms | 323 |
| Reference: x86 instructions, Windows APIs, PE fields, jumps and flags, persistence keys, magic bytes | yes |

Tracks, in banner order 01 to 09: Foundations, Memory and C, Windows internals, Static analysis, Disassembly and code
reading, Assembly, Dynamic analysis, Debugging, Malware analysis. Each track has its own banner artwork
(`src/assets/img/tracks/*.webp`, 1280x720), shown in the home page track reel, the track cards, the track pages and
the learning path.

### The interactive tools

- **CPU simulator and runnable assembly blocks:** a 32-bit x86 subset (documented in
  `src/engine/x86/README.md`). Registers, flags, stack and memory update at every step, with a plain-English
  explanation of each instruction.
- **Debugger simulator:** an x32dbg-style CPU view with breakpoints, Step into/over, Execute till return,
  Run to cursor, editable registers and flags, stack, dump and 7 guided scenarios.
- **C memory visualiser:** step through C programs and see stack frames, heap blocks, pointers and errors.
- **Static analysis:** hex viewer, PE explorer (48 field notes), address converter (offset, RVA, VA),
  string analyser, entropy viewer, import explorer, magic bytes, hashes, encodings, endianness, base converter.
- **Triage:** drop your own file for a read-only static triage and a Markdown report. The file never
  leaves the browser and is never run.
- **Dynamic analysis:** process timeline, Process Monitor style event explorer with real filter rules,
  Regshot style diff, network explorer with a small display filter, Process Explorer style tree.
- **Search and knowledge graph:** Ctrl+K or `/`. Concept, API and instruction pages link everything together.

## What is real and what is simulated

- The x86 encoder matches nasm byte for byte (38,461 instructions checked). The CPU matches a real CPU on
  2,789 random programs (registers, flags, memory). Undefined flags are marked "?".
- The PE parser was checked against Python's `pefile` on every sample (208 tests).
- The 9 sample files are small harmless training programs compiled by MIHx01 for PREMA. They are only parsed in the
  browser, never executed.
- Process, file, registry and network events are synthetic training data, labelled as such.
- Tool "example outputs" in the guides are marked real or illustrative.

## Tests run for this build

- 960 tests pass (engines, widgets, diagrams, labs, app, rendering of every route and every lesson).
- Content validator: no errors.
- A real Chromium visited every page, every lesson at every level, every tool, widget and lab at
  1440 px and 360 px from `file://`: no errors, no failed requests, no sideways scrolling.

## Project layout

```
src/content/      lessons (Markdown), tool guides, questions, glossary, reference data
src/engine/       x86 assembler + CPU, PE parser, byte tools (hashes, strings, entropy, magic)
src/samples/      harmless training PE files (base64)
src/widgets/      cpu/, static/, dynamic/ interactive tools
src/diagrams/     SVG diagram library
src/labs/         the 22 labs
src/lib, src/ui, src/pages, src/app   app shell, renderer, quiz, progress, search
docs/CONTENT-GUIDE.md   how to write a lesson (format, levels, widgets, diagrams, questions)
```

## Safety

PREMA is for learning, authorised investigation and defence. Analyse real samples only inside an isolated
virtual machine. The platform contains no malware, no exploit code and no offensive automation.

## Known limits

- The CPU simulator supports a defined subset (no FPU, SSE, string instructions or segment registers).
- The debugger's Back button undoes one instruction (a teaching extra, not a real debugger feature).
- Patch lab decoding covers the instructions used in its programs.
- Some widget states (filters, patches) reset on reload; answers and progress are kept.
