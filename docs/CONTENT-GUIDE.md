# MIHx01 content guide (for every content writer)

You are writing lessons for **MIHx01**, an interactive academy for reverse
engineering and malware analysis. The learner is a student who knows a little
programming and is preparing for a practical, offline exam where they analyse
new 32-bit Windows samples with static analysis, dynamic analysis, a
disassembler (IDA Free / Ghidra) and a debugger (x32dbg).

## 1. Identity and privacy rules (hard rules, checked by a script)

- The platform is called **PREMA** and is made by **MIHx01**. Never name any
  university, school, course code, lecturer, trainer, training company, book,
  or lab sample from the private source files. The list of banned names is
  private and lives in `internal/banned-words.json`, which is not in the
  repository. Do not write "the course", "the slides", "your teacher".
- Invent your own harmless example programs and names, for example
  `invoice_viewer.exe`, `trainer01.exe`, `mih-sample-07.dll`, `notes_sync.exe`.
  Flags in examples look like `MIH{...}`.
- Do not copy text from the source files. Use them only to know WHICH
  concepts must be covered. Write everything in your own words.
- Use reserved example domains and addresses only: `example.com`,
  `*.example`, `*.invalid`, `198.51.100.x`, `203.0.113.x`, `192.0.2.x`.

## 2. Safety rules

- Defensive and educational only. Explain how things work and how analysts
  observe and detect them.
- Never give working offensive automation, shellcode, exploit code, credential
  theft code, persistence installers, evasion code, or step-by-step weaponising.
  Memory corruption is taught as: what happens in the stack frame, why it
  crashes, how mitigations stop it, how analysts recognise it. No payloads.
- Persistence, injection, keylogging, anti-analysis: describe the mechanism,
  the APIs/registry keys an analyst sees, and how to detect it. Do not provide
  code that performs it.

## 3. Writing style

- Very simple English. Short sentences. Short points. One idea per line.
  The learner likes short bullet points and many diagrams.
- Three levels. Every lesson must work for a beginner and still go deep:
  - **beginner**: plain words, an everyday picture (analogy), the fundamentals.
  - **intermediate**: the technical mechanism, real values, worked examples,
    practical tool workflow.
  - **advanced**: internals, edge cases, exact structures and offsets,
    tricky cases, analyst reasoning.
- Be technically exact. Give real numbers (offsets, sizes, flag values,
  opcodes). If you are not sure of a fact, leave it out.
- Prefer Intel syntax, 32-bit x86 first, mention x64 where it matters.
- No filler, no hype, no "In this lesson we will...". No emoji. No dashes as
  punctuation (use commas or full stops). Hyphens in words are fine.
- Each lesson is substantial: about 1800 to 3000 words in total across all
  levels, with code, tables, diagrams and at least one runnable example where
  it fits.

## 4. Lesson file format

One Markdown file per lesson at `src/content/lessons/<track>/<NN>-<id>.md`.

```
---
id: pe-sections
title: Sections and their permissions
track: static
order: 8
minutes: 30
summary: One sentence that says what the learner will be able to do.
prereqs: pe-overview, pe-optional-header
concepts: section, section-table, text-section, rdata, data-section, rsrc, reloc, permissions
tools: pe-bear, pestudio, die
labs: lab-pe-sections
---
```

- `id`: lowercase-with-dashes, unique across the site.
- `prereqs`: lesson ids (may be from other tracks; only use ids from the
  curriculum list in section 8).
- `concepts`: concept ids (lowercase-with-dashes). Reuse ids from the concept
  list in section 9 when they fit; you may add new ones.
- `tools`: tool ids from section 10. `labs`: lab ids from section 11.

Body structure (use these headings, in this order, skip one only if it truly
does not apply):

```
## In short
3 to 5 bullet points: the whole lesson.

## What it is
## Why it exists
## How it works
(you may split this into several ## sections with your own titles)
## In memory and in the CPU
## In code and in assembly
## How to observe it
## Interpreting what you see
## Common mistakes
## How it connects
## You should now be able to
```

### Level blocks

Text outside a level block is shown at every level. Put level-specific text
inside containers:

```
:::beginner
Plain words and an everyday picture.
:::

:::intermediate
The mechanism with real values.
:::

:::advanced
Internals, offsets, edge cases.
:::
```

Most `##` sections should have all three level blocks. Keep shared text short.

### Callouts

```
:::tip Title of the tip
Body text.
:::
```

Kinds: `tip`, `warn` (safety), `mistake` (common misconception), `analyst`
(how a malware analyst uses this), `exam` (what you must be able to do
quickly in a practical exam), `deep` (optional deep dive).

Callouts may be placed inside a level block.

### Objectives

The `## You should now be able to` section is a plain bullet list of concrete
skills ("Convert an RVA to a file offset using the section table").

### Diagrams

Place a diagram on its own line: `::diagram[pe-anatomy]`. Only use ids from
section 6. Use at least 2 diagrams per lesson where relevant.

### Widgets (interactive tools embedded in the lesson)

Place on its own line: `::widget[address-converter]`. Only ids from section 7.

### Runnable assembly

A fenced block with the language `asm-run` becomes a CPU simulator the
learner can step through:

````
```asm-run
; trace the registers
mov eax, 5
add eax, 3
mov ebx, eax
```
````

Only use the supported subset in section 5. Programs must stop (they stop
at the last line, at `hlt`, or at a `ret` with an empty call stack). Keep them
under 40 instructions and under 2000 executed steps.

### Runnable C

A fenced block with the language `c-run` becomes a C runner with a memory
visualiser (stack frames, heap blocks, pointers). Use standard C: `int`,
`char`, `short`, `long`, `unsigned`, pointers, arrays, structs, `enum`,
`typedef`, functions, `malloc/calloc/realloc/free`, `string.h`,
`printf`, `puts`. No Windows APIs, no files, no threads, no `scanf` input.
Programs must be complete (with `#include` lines and `int main(void)`).
Use a plain ```` ```c ```` block (not `c-run`) for code that is only shown,
for example code with undefined behaviour or Windows API calls.

Plain fences are also fine: `c`, `asm` (display only), `text`, `python`,
`powershell`, `cmd`, `hex`.

### Tables

Normal Markdown tables. Keep them to 5 columns or fewer.

## 5. Supported assembly subset (for asm-run)

- Registers: eax ebx ecx edx esi edi ebp esp, ax bx cx dx si di bp sp,
  al ah bl bh cl ch dl dh. `eip` is not writable.
- Instructions: mov movzx movsx lea xchg add sub adc sbb inc dec neg not and
  or xor test cmp shl sal shr sar rol ror mul imul (1, 2 and 3 operand forms)
  div idiv cdq push pop call ret (also `ret N`) leave nop hlt jmp and all jcc:
  je jz jne jnz ja jnbe jae jnb jnc jb jnae jc jbe jna jg jnle jge jnl jl
  jnge jle jng js jns jo jno jecxz loop.
- Operands: register, immediate (decimal, `0x1F`, `1Fh`, `'A'`, `101b`),
  memory `[reg]`, `[reg+disp]`, `[reg+reg*scale+disp]`, `[label]`,
  `[label+reg*4]`, with optional size `byte ptr`, `word ptr`, `dword ptr`.
- Data: put data after the code under `section .data` with labels:
  `msg db "Hi", 0`, `nums dd 1, 2, 3`, `buf times 16 db 0`, `w dw 0x1234`.
  Code goes before (optionally under `section .text`).
- Labels: `name:` on its own line or before an instruction. Comments: `;`.
- Initial state: all registers 0 except ESP = 0x0019FF80. Code starts at
  0x00401000, data at 0x00403000. Flags CF PF AF ZF SF OF are shown.

## 6. Diagram ids you may use

layers, file-vs-process, bits-bytes, encodings, endianness, compile-pipeline,
linking, lab-network, pointer, array-memory, stack-frame, push-pop,
heap, memory-bugs, process-states, user-kernel, virtual-memory,
address-space, loader-steps, import-resolution, aslr-rebase, static-workflow,
dynamic-workflow, pe-anatomy, offset-rva-va, section-permissions, entropy,
packer, von-neumann, memory-hierarchy, registers, eflags, fetch-execute,
cfg-if, cfg-loop, calling-convention, breakpoint-int3, exception-chain,
debugger-panes, attack-lifecycle, malware-taxonomy, overflow-frame,
mitigations, regshot-diff, fakenet, av-vs-edr, dynamic-resolution,
syscall-path, threads-context

## 7. Widget ids you may use

- `hex-viewer`: hex and ASCII view of a sample file, click a byte to inspect.
- `base-converter`: decimal, hex, binary, signed and unsigned.
- `encoding-lab`: type text, see ASCII, UTF-8, UTF-16LE bytes and Base64.
- `endianness-lab`: a value in little-endian and big-endian bytes.
- `hash-lab`: MD5, SHA-1, SHA-256 of text, see the avalanche effect.
- `magic-bytes`: identify file types by their first bytes.
- `string-analyzer`: extract ASCII and UTF-16LE strings from a buffer.
- `entropy-viewer`: entropy per block and per section.
- `pe-explorer`: clickable PE header of a real sample.
- `address-converter`: file offset, RVA and VA with the section table.
- `import-explorer`: imported DLLs and APIs with capability hints.
- `triage`: drop your own file, read-only static triage in the browser.
- `cpu-sim`: the CPU simulator with preset programs.
- `debugger`: the debugger simulator with guided scenarios.
- `memory-viz`: the C memory visualiser with preset programs.
- `stack-lab`: push, pop, call, ret on a visual stack.
- `process-sim`: a step-through timeline of a harmless simulated process.
- `procmon`: filterable synthetic process, file, registry and network events.
- `regshot`: before and after registry snapshot comparison.
- `network-explorer`: synthetic DNS and connection events.
- `process-tree`: parent and child process tree with details.
- `jcc-table`: interactive conditional-jump and flags table.
- `patch-lab`: change a jump opcode in hex and see the effect.

## 8. Curriculum (lesson ids, by track)

foundations: how-computers-run-programs, bits-bytes-hex, text-encodings,
endianness, building-software, safe-lab

memory: c-for-analysts, pointers, arrays-and-strings, pointers-deep,
stack-and-heap, memory-bugs, bitwise-ops

windows: processes-and-threads, user-and-kernel, virtual-memory,
loading-an-image, dlls-and-apis, aslr-dep-relocations,
handles-registry-services

static: static-methodology, file-identification, hashing, strings-analysis,
entropy-and-packing, pe-overview, pe-optional-header, pe-sections,
rva-va-offsets, imports-exports, resources-tls-overlays,
managed-code-decompilation, obfuscation-indicators

assembly: cpu-architecture, registers, operands-and-addressing,
arithmetic-and-logic, stack-instructions, flags-and-branches,
calling-conventions, c-to-assembly-patterns, instruction-encoding

advanced-static: disassembler-workflow, control-flow-graphs,
data-flow-reasoning

dynamic: dynamic-methodology, sandboxes, running-samples,
process-monitoring, procmon, registry-analysis, network-analysis,
anti-analysis, behavioral-evidence

debugging: debugger-fundamentals, breakpoints, stepping, debugger-layout,
exceptions-and-patching, debugging-workflow

malware: malware-landscape, malware-types, attack-lifecycle,
persistence-concepts, memory-corruption, case-studies,
detection-iocs-yara, attack-mapping-reporting

## 9. Concept ids (reuse when they fit)

bit, byte, nibble, hex, binary, twos-complement, ascii, unicode, utf-8,
utf-16le, base64, null-terminator, endianness, compiler, interpreter, linker,
static-linking, dynamic-linking, managed-code, assembly-language,
machine-code, virtual-machine, snapshot, host-only, opsec, pointer,
dereference, address-of, array, string, struct, void-pointer,
function-pointer, cast, stack, heap, stack-frame, malloc, free,
memory-leak, double-free, use-after-free, buffer-overflow,
undefined-behaviour, process, thread, pid, peb, teb, user-mode, kernel-mode,
system-call, virtual-memory, page, page-table, image-base, entry-point,
loader, dll, windows-api, import, export, iat, aslr, dep, relocation,
stack-cookie, handle, registry, service, magic-bytes, hash, md5, sha256,
imphash, strings, entropy, packer, upx, obfuscation, pe-format, dos-header,
nt-headers, coff-header, optional-header, data-directory, section, rva, va,
file-offset, section-alignment, file-alignment, resource, tls-callback,
overlay, certificate, timestamp, rich-header, debug-directory, dotnet,
decompiler, disassembler, cpu, alu, register, eax, ebx, ecx, edx, esi, edi,
esp, ebp, eip, eflags, zf, cf, sf, of, mov, lea, add, sub, push, pop, call,
ret, cmp, test, jmp, jcc, xor, shl, shr, nop, opcode, calling-convention,
cdecl, stdcall, fastcall, prologue, epilogue, basic-block,
control-flow-graph, cross-reference, function, loop, data-flow,
indirect-call, sandbox, procmon, process-explorer, regshot, fakenet,
dns, persistence, run-key, scheduled-task, injection, keylogging,
anti-debugging, vm-detection, debugger, breakpoint, software-breakpoint,
hardware-breakpoint, int3, step-into, step-over, step-out, exception,
patching, virus, worm, trojan, ransomware, dropper, downloader, rootkit,
botnet, backdoor, spyware, ioc, yara, mitre-attack, edr, antivirus

## 10. Tool ids

hxd, die, pe-bear, pestudio, strings, ghidra, ida-free, procmon,
process-explorer, regshot, x32dbg, wireshark, hashing, fakenet, cff-explorer,
dnspy, resource-hacker

## 11. Lab ids

lab-hex-ascii, lab-magic-bytes, lab-hashing, lab-strings, lab-pointers,
lab-arrays, lab-pe-headers, lab-pe-sections, lab-rva, lab-imports,
lab-registers, lab-stack-frames, lab-flags-branches, lab-cfg,
lab-debugger-password, lab-debugger-calls, lab-procmon, lab-regshot,
lab-network, lab-dll-flip, lab-patch-jump, lab-triage-report

## 12. Questions file

Write questions for your lessons to `src/content/questions/<track>.json`, a
JSON array. 6 to 10 questions per lesson. Test understanding (tracing,
interpreting output, choosing the next step), not memorising trivia.

```json
[
  {
    "id": "pe-sections-01",
    "lesson": "pe-sections",
    "tags": ["section", "permissions"],
    "type": "mcq",
    "prompt": "A section has the flags `0x60000020`. What can its bytes do when loaded?",
    "code": "optional code block shown under the prompt (string, may be omitted)",
    "options": ["Be read and executed", "Be read and written", "Be written only", "Nothing, it is discarded"],
    "answer": 0,
    "why": ["0x20000000 is execute, 0x40000000 is read, 0x20 is code.", "No write bit (0x80000000).", "...", "..."],
    "explain": "Overall explanation shown after answering."
  },
  {
    "id": "registers-04",
    "lesson": "registers",
    "tags": ["eax", "mov"],
    "type": "input",
    "prompt": "After `mov eax, 0x11223344` and `mov al, 0xFF`, what is EAX (hex)?",
    "accept": ["0x112233FF"],
    "format": "hex",
    "explain": "..."
  },
  {
    "id": "malware-types-02",
    "lesson": "malware-types",
    "tags": ["worm"],
    "type": "multi",
    "prompt": "Which statements are true for a worm? (choose all)",
    "options": ["...", "...", "...", "..."],
    "answer": [0, 2],
    "why": ["...", "...", "...", "..."],
    "explain": "..."
  }
]
```

- `type`: `mcq` (one answer, `answer` is an index), `multi` (`answer` is an
  array of indexes), `input` (`accept` is a list of accepted answers; `format`
  is `hex`, `number` or `text`; hex answers compare without case and with or
  without 0x and leading zeros).
- Every option needs a `why` entry that explains why it is right or wrong.
- Prompts and explanations may use inline Markdown (`code`, **bold**).
- Double check every answer. Compute register values by hand twice.
