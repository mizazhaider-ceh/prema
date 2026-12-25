---
id: aslr-dep-relocations
title: ASLR, relocations and DEP
track: windows
order: 6
minutes: 45
summary: Rebase any address between a disassembler and a debugger, apply a relocation entry by hand, and read which mitigations (ASLR, DEP, stack cookies, CFG, SafeSEH) a sample was built with.
prereqs: loading-an-image, virtual-memory, pe-optional-header
concepts: image-base, relocation, aslr, dep, stack-cookie, control-flow-guard, safeseh, dll-characteristics, entry-point, rebasing
tools: x32dbg, ida-free, ghidra, pe-bear, cff-explorer, process-explorer
labs: lab-rva, lab-pe-headers
---

## In short

- Every PE file has a **preferred base** (`ImageBase`). Classic defaults: `0x00400000` for EXEs and `0x10000000` for DLLs built with Microsoft's linker.
- If the image cannot load there, or should not, the loader **rebases** it: it adds `delta = actual base - preferred base` to every absolute address listed in the `.reloc` table.
- **ASLR** uses rebasing on purpose: the base is random. EXEs move each run, system DLLs once per boot, stacks and heaps each run. It needs the `DYNAMIC_BASE` flag and relocations.
- The entry point and every other RVA stay the same. Only the base changes: `0x00400000 + 0x1230 = 0x00401230`, moved to `0x00A00000` it becomes `0x00A01230`.
- Other mitigations: **DEP** (data pages are not executable), **stack cookies** (`/GS`), **CFG** (checked indirect calls) and **SafeSEH** (a list of valid exception handlers). Flags in the header tell you which are on.

## What it is

:::beginner
Think of a street map where every address is written as "house number counted from the start of the street".

- The **preferred base** is where the street usually starts.
- If the street starts somewhere else, every house is still the same distance from the start. You only need the new start point.
- Some notes in the program say "the house at exact spot 4,210,000". Those must be corrected when the street moves. The **relocation table** is the list of those notes.
- **ASLR** moves the street to a random place each time, so a burglar with an old map is lost.
:::

:::intermediate
- **ImageBase**: the address the linker assumed when it built the file. Code that holds absolute addresses (pointers to globals, string addresses, jump tables) was written for this base.
- **Relocations**: the `.reloc` section (base relocation data directory, index 5). It lists every place in the image that holds an absolute address.
- **Rebasing**: loading at a different base and fixing each listed place by adding the delta.
- **ASLR** (Address Space Layout Randomization): the operating system picks a random base for images and random positions for stacks and heaps. Windows has it since Vista (2007).
- **DynamicBase**: the `IMAGE_DLLCHARACTERISTICS_DYNAMIC_BASE` flag (`0x0040`). Without it, Windows will not randomise the image (unless forced by policy).
:::

:::advanced
- Linker options: `/DYNAMICBASE` (default in current Microsoft toolchains) sets the flag and keeps relocations. `/DYNAMICBASE:NO` clears the flag. `/FIXED` also removes the relocations and sets `IMAGE_FILE_RELOCS_STRIPPED` (`0x0001`) in the COFF Characteristics. An image with no relocations can only load at its preferred base, and fails if that range is taken.
- Real values from the two training builds:

| File | Characteristics | DllCharacteristics | `.reloc` |
|---|---|---|---|
| `trainer01.exe` | `0x030E` | `0x0140` (DYNAMIC_BASE, NX_COMPAT) | `0x544` bytes |
| `trainer01_fixed.exe` | `0x030F` (RELOCS_STRIPPED) | `0x0100` (NX_COMPAT only) | none |

- Not every toolchain uses `0x10000000` for DLLs. The training DLLs, built with another linker, prefer `0x6C500000` and `0x65B00000`. Always read the header.
:::

::diagram[aslr-rebase]

## Why it exists

:::beginner
Two problems need solving.

- **Collisions**: two DLLs in one process may both want the same address. One must move.
- **Predictability**: if a program always loads at the same place, an attacker always knows where its code is.
:::

:::intermediate
- **Collisions**: many DLLs share the default `0x10000000`. Only one can have it. The others are rebased. Rebasing has always existed for this reason.
- **Predictability**: memory corruption attacks need addresses. If the address of useful code or data is always the same, an attack that worked once works everywhere. ASLR makes those addresses different on each machine, boot or run.
- **DEP** answers another question: even if an attacker writes bytes into a buffer, the CPU refuses to run them, because stack and heap pages are not executable.
:::

:::advanced
- Mitigations work as a team. ASLR alone can be beaten by a leaked address. DEP alone can be beaten by reusing existing code. A stack cookie alone does not protect function pointers. Together they make exploitation slow and fragile.
- For an analyst, the mitigation flags also describe the **build**. Missing ASLR and DEP in a recent file suggests an old toolchain, a hand-built binary or a packer that rebuilt the headers.
:::

## How it works

### Rebasing step by step

:::beginner
1. Windows picks the address where the image will really start.
2. It computes how far that is from the preferred base. This is the **delta**.
3. It walks the relocation list. Each entry says "there is an absolute address here".
4. It adds the delta to each of those addresses.
:::

:::intermediate
Relocation data is a list of **blocks**, one per 4 KB page:

```text
DWORD VirtualAddress   ; RVA of the page this block covers
DWORD SizeOfBlock      ; size of this block in bytes, header included
WORD  Entry[...]       ; (SizeOfBlock - 8) / 2 entries
```

Each 16-bit entry: the top 4 bits are the **type**, the low 12 bits are the **offset** inside the page.

| Type | Value | Meaning |
|---|---|---|
| `IMAGE_REL_BASED_ABSOLUTE` | `0` | Padding, skip |
| `IMAGE_REL_BASED_HIGHLOW` | `3` | Add delta to the 32-bit value here (PE32) |
| `IMAGE_REL_BASED_DIR64` | `10` (`0xA`) | Add delta to the 64-bit value here (PE32+) |

Real example from `trainer01.exe`:

| Item | Value |
|---|---|
| First block VirtualAddress | `0x1000` |
| SizeOfBlock | `0x150`, so `(0x150 - 8) / 2 = 164` entries |
| Entry 1 | `0x3023`: type 3, offset `0x023` |
| Location | RVA `0x1000 + 0x023 = 0x1023` |
| Instruction there | `C7 05 58 00 41 00 01 00 00 00` at RVA `0x1021`, `mov dword ptr [0x00410058], 1` |
| Stored value | `0x00410058` (a global in `.bss`, RVA `0x10058`) |

Loaded at `0x00A00000`, the delta is `0x00A00000 - 0x00400000 = 0x00600000`. The loader writes `0x00410058 + 0x00600000 = 0x00A10058`. The instruction now reads `mov dword ptr [0x00A10058], 1`, which is the same global in its new place.

```asm-run
; decode one relocation entry and apply it
mov eax, 0x3023         ; the 16-bit entry
mov ebx, eax
shr ebx, 12             ; EBX = type (3 = HIGHLOW)
and eax, 0xFFF          ; EAX = offset in page (0x23)
add eax, 0x1000         ; EAX = RVA to patch (0x1023)
mov ecx, 0x00A00000     ; actual base
sub ecx, 0x00400000     ; ECX = delta (0x00600000)
mov edx, 0x00410058     ; value stored at that RVA in the file
add edx, ecx            ; EDX = new value (0x00A10058)
```
:::

:::advanced
- If the delta is 0 (loaded at the preferred base), the loader skips the whole table.
- Rebasing writes to code pages, so those pages become private copies for that process. Images loaded at their preferred base keep sharing pages with other processes. This is one reason system DLLs are randomised once per boot, not per process: every process gets the same base and can share the already-fixed pages.
- **Relative** branches (`E8` call, `E9` and `EB` jumps, all `Jcc`) need no relocation: they store a distance, not an address. Only absolute addresses (`FF 15` IAT calls, `68` push of an address, `C7 05` and `A1` memory operands, pointer tables) appear in `.reloc`.
:::

### ASLR: what moves and when

:::intermediate
| Region | Randomised | Condition |
|---|---|---|
| Executable image | Each run | Needs `DYNAMIC_BASE` and relocations |
| System DLLs | Once per boot | Same base in every process until reboot |
| Other DLLs | When first loaded | Needs `DYNAMIC_BASE` |
| Stack | Each run, each thread | Always on modern Windows |
| Heap | Each run | Always on modern Windows |
| PEB, TEB | Each run | Always on modern Windows |
:::

:::advanced
- 64-bit images with `HIGH_ENTROPY_VA` (`0x0020`) get many more possible base addresses than 32-bit images. 32-bit address spaces are small, so their randomness is limited.
- Policy can force more. "Mandatory ASLR" (Exploit protection, `ForceRelocateImages`) rebases images even without `DYNAMIC_BASE` if they have relocations. "Bottom-up ASLR" randomises other allocations too.
- Images without relocations cannot be forced to move. That is why fixed-base, relocation-free modules were valuable targets for attackers: their addresses were predictable even on ASLR systems.
:::

### The entry point under ASLR

:::beginner
The entry point field is a distance from the start of the image. When the image moves, the distance stays the same.
:::

:::intermediate
| | Base | AddressOfEntryPoint | First instruction |
|---|---|---|---|
| Preferred | `0x00400000` | `0x1230` | `0x00401230` |
| After ASLR | `0x00A00000` | `0x1230` | `0x00A01230` |

The field in the file stays `0x1230` in both cases. That is why most addresses in a disassembler start with `0x0040....`: the tool shows the preferred base, while the debugger shows the real one.
:::

### DEP (NX)

:::beginner
DEP marks the stack and the heap as "not code". If the program ever tries to run bytes from there, Windows stops it.
:::

:::intermediate
- DEP uses the CPU's no-execute bit in the page table entry (NX on AMD, XD on Intel).
- The image flag is `NX_COMPAT` (`0x0100`). With it, the 32-bit process runs with DEP. All 64-bit processes have DEP regardless.
- A DEP violation is an access violation (`0xC0000005`) where the faulting address equals EIP, and the exception information says "execute" (value 8).
- Code that legitimately generates code must ask for executable memory, with `VirtualAlloc` or `VirtualProtect` and an execute protection (`0x20` or `0x40`).
:::

### Stack cookies (/GS)

::diagram[overflow-frame]

:::beginner
The compiler puts a secret number on the stack between local buffers and the return address. Before the function returns, it checks that the number is still the same. If a buffer overflowed, the number changed, and the program is stopped before it can return to a bad address.
:::

:::intermediate
Typical 32-bit pattern from Microsoft's compiler:

```asm
; prologue
mov   eax, dword ptr [___security_cookie]
xor   eax, ebp                       ; mix with the frame pointer
mov   dword ptr [ebp-4], eax         ; cookie sits just below saved EBP
...
; epilogue
mov   ecx, dword ptr [ebp-4]
xor   ecx, ebp
call  @__security_check_cookie@4     ; compares ECX with the global
mov   esp, ebp
pop   ebp
ret
```

- The global `__security_cookie` is set to a random value at startup (`__security_init_cookie`). Before that, it holds a fixed default, `0xBB40E64E` in 32-bit builds.
- On a mismatch the process is terminated at once with `STATUS_STACK_BUFFER_OVERRUN` (`0xC0000409`). No exception handler can catch it.
:::

:::advanced
- The cookie protects the saved EBP and return address only for functions the compiler considers at risk (with arrays or buffers). Small functions without buffers have no cookie.
- The address of `__security_cookie` is also stored in the Load Config directory (data directory index 10), field `SecurityCookie`.
- Recognising the pattern helps in reversing: the `xor eax, ebp` line and the call before `ret` are runtime plumbing, not program logic. Skip them.
:::

### CFG and SafeSEH

::diagram[mitigations]

:::intermediate
- **CFG** (Control Flow Guard, `/guard:cf`, flag `GUARD_CF` `0x4000`): before each indirect call, the compiler inserts a check that the target is a known function start. A call to the middle of a function or into data is stopped with a fast fail.

```asm
mov   esi, dword ptr [eax+8]                  ; function pointer from an object
mov   ecx, esi                                ; target to check
call  dword ptr [___guard_check_icall_fptr]   ; validate it
call  esi                                     ; the real indirect call
```

- **SafeSEH** (`/SAFESEH`, 32-bit only): the linker stores a table of valid exception handlers in the Load Config directory. When an exception happens, a handler that is not in the table is not called. This blocks attacks that overwrite the SEH chain on the stack.
- `NO_SEH` (`0x0400`) means the image has no SEH handlers at all.
:::

:::advanced
- A missing SafeSEH table on a 32-bit module that does have handlers makes it a weak spot, even if every other module is protected. Exploit writers looked for exactly that module.
- SEHOP is a system-wide check that the SEH chain ends at the expected final handler in ntdll. It does not need a flag in the image.
- CFG data (the list of valid targets) is also in the Load Config directory. Tools show `GuardFlags` and the table sizes.
:::

### DllCharacteristics flags

:::intermediate
The `DllCharacteristics` field (2 bytes, optional header offset `0x46`, in EXEs too despite the name):

| Flag | Value | Meaning |
|---|---|---|
| `HIGH_ENTROPY_VA` | `0x0020` | 64-bit, high entropy ASLR |
| `DYNAMIC_BASE` | `0x0040` | Can be randomised (ASLR) |
| `FORCE_INTEGRITY` | `0x0080` | Signature must be valid to load |
| `NX_COMPAT` | `0x0100` | DEP compatible |
| `NO_ISOLATION` | `0x0200` | Do not use side-by-side manifests |
| `NO_SEH` | `0x0400` | No SEH handlers |
| `NO_BIND` | `0x0800` | Do not bind imports |
| `APPCONTAINER` | `0x1000` | Must run in an AppContainer |
| `WDM_DRIVER` | `0x2000` | WDM driver |
| `GUARD_CF` | `0x4000` | Control Flow Guard |
| `TERMINAL_SERVER_AWARE` | `0x8000` | Terminal server aware |

Decode `0x8140`: `0x8000` (TS aware) + `0x0100` (NX) + `0x0040` (ASLR). Decode `0xC140`: the same plus `0x4000` (CFG).
:::

:::advanced
- File offset of DllCharacteristics: `e_lfanew + 0x18 + 0x46 = e_lfanew + 0x5E`. In `trainer01.exe` (`e_lfanew = 0x80`) it is at `0xDE` and holds `40 01` (`0x0140`).
- In a lab, an analyst may clear `0x0040` in a **copy** of a sample (`40 01` becomes `00 01`) so that it loads at its preferred base and debugger addresses match the disassembler. This only works if nothing forces relocation, and it changes the file hash, so record it.
:::

## Consequences for debugging

::widget[address-converter]

:::beginner
The disassembler shows addresses for the preferred base. The debugger shows the real addresses. When you copy an address from one to the other, you must convert it.
:::

:::intermediate
Convert a disassembler address to a debugger address:

```text
debugger address = disassembler address - disassembler base + debugger base
```

Example: IDA shows the check you want at `0x004013E0`, with base `0x00400000`. x32dbg shows `trainer01.exe` loaded at `0x00C30000`.

- RVA: `0x004013E0 - 0x00400000 = 0x13E0`
- Breakpoint: `0x00C30000 + 0x13E0 = 0x00C313E0`

Find the real base in x32dbg's **Memory Map** or **Symbols** tab (the module's start address), or read `PEB.ImageBaseAddress`.

Easier: rebase the disassembler to match. IDA: Edit, Segments, Rebase program. Ghidra: Memory Map window, set image base. Then addresses match one to one for that run.
:::

:::advanced
- Hardcoded patches break. A patch that writes an absolute address, for example a new `push 0x00402A10` followed by `ret`, points to the wrong place when the image moves, because no relocation entry covers bytes you added.
- Worse, if you patch bytes that **are** covered by a relocation entry, the loader adds the delta to your new bytes and corrupts them. Check `.reloc` before patching a file on disk.
- A patch that only flips a relative jump (`74` to `EB`, or `75` to `74`) is safe under ASLR, because the jump stores a distance.
- Record addresses in notes as `module + RVA` (`trainer01.exe+0x13E0`), never as raw VAs. They stay valid across runs.
:::

## In memory and in the CPU

:::intermediate
- In memory, after rebasing, the image looks exactly as if it had been linked for the new base. Pointers inside it point to the right places.
- Under DEP, a page's execute permission is checked when the CPU fetches an instruction. `-RW--` stack and heap pages fault. `ER---` code pages run.
- Under ASLR, the same sample shows different addresses for its image, stack and heap on each run. The **offsets** inside each region stay the same.
:::

## In code and in assembly

:::beginner
Some instructions contain a full address. Those need fixing when the image moves. Others only say "jump 20 bytes ahead". Those never need fixing.
:::

:::intermediate
The same few bytes of `trainer01.exe`, at its preferred base and after a move to `0x00A00000`:

```asm
; preferred base 0x00400000
00401021  C7 05 58 00 41 00 01 00 00 00   mov dword ptr [0x00410058], 1   ; in .reloc
00401030  E8 9B 03 00 00                  call 0x004013D0                 ; relative, not in .reloc

; loaded at 0x00A00000
00A01021  C7 05 58 00 A1 00 01 00 00 00   mov dword ptr [0x00A10058], 1   ; loader patched 2 bytes
00A01030  E8 9B 03 00 00                  call 0x00A013D0                 ; same bytes, new target
```

- The `mov` holds an absolute address, so its four address bytes change from `58 00 41 00` to `58 00 A1 00`.
- The `call` stores the distance `0x0000039B` from the next instruction. The bytes stay the same and the target moves with the image.
- The second line is an illustration of the encoding rule. Read your own sample's bytes in the debugger.
:::

:::advanced
- 64-bit code uses RIP-relative addressing for most globals (`mov eax, [rip+disp32]`), so x64 images need far fewer relocations than 32-bit ones. Their remaining entries are type 10 (`DIR64`), mostly for pointer tables.
- Position independent code, such as shellcode, avoids absolute addresses entirely. It finds its own location at run time, so it does not need relocations at all.
:::

## How to observe it

:::intermediate
- **PE-bear or CFF Explorer**: Optional Header, DllCharacteristics shows the flags by name. The Data Directories show whether `.reloc` (BaseReloc) and Load Config are present.
- **x32dbg**: the Memory Map shows the actual base of each module. Run the sample twice: a `DYNAMIC_BASE` EXE usually lands at a new base, a fixed one does not.
- **Process Explorer**: optional columns show whether a process runs with DEP and ASLR. In the DLL view, compare Base with Image Base to spot relocated DLLs.
:::

::widget[pe-explorer]

## Interpreting what you see

:::intermediate
| Observation | Meaning |
|---|---|
| `0x8140` or `0xC140` | Normal modern build |
| No `DYNAMIC_BASE`, no `.reloc` | Fixed base, always the same addresses |
| `DYNAMIC_BASE` set but `.reloc` missing | Cannot actually move, flag is useless |
| No `NX_COMPAT` in a new file | Old toolchain, hand-made or rebuilt headers |
| `GUARD_CF` set | Expect `__guard_check_icall_fptr` calls before indirect calls |
| Cookie pattern in most functions | Built with `/GS`, ignore that plumbing while reversing |
:::

:::advanced
- Packers often produce images with odd mitigation sets: the unpacking stub needs writable code, so they may drop `NX_COMPAT` or mark sections RWX.
- An image whose `.reloc` is present but whose section table marks it writable, or very large compared to the code, deserves a closer look. Relocation data is sometimes abused to hide or decode bytes during loading.
:::

## Common mistakes

:::mistake ASLR changes the base, not the layout of the image
Inside one module, distances do not change. Function `+0x13E0` is always `+0x13E0`. Convert using the base, never guess.
:::

- Setting a breakpoint at an address copied straight from IDA while the debugger shows another base.
- Thinking `0x00400000` is guaranteed for EXEs. It is only the default preferred base.
- Thinking relative jumps need relocations. They do not.
- Clearing `DYNAMIC_BASE` on the original sample instead of a copy.
- Confusing DEP (no execution of data) with ASLR (random addresses).

:::exam Fast checks in a practical exam
- Convert a disassembler address into a debugger address, and back, in under a minute.
- Decode a DllCharacteristics value into flag names.
- Apply one relocation entry by hand: type, offset, RVA, delta, new value.
:::

## How it connects

- **loading-an-image**: the loader applies relocations while mapping each image.
- **pe-optional-header** and **pe-sections**: where `ImageBase`, DllCharacteristics and `.reloc` live.
- **breakpoints** and **exceptions-and-patching**: rebasing breakpoints and safe patches.
- **memory-corruption**: why these mitigations exist and how analysts recognise attacks against them.

## You should now be able to

- Explain preferred base, collisions, predictability and the role of `/DYNAMICBASE` and `.reloc`.
- Compute a rebase delta and apply a HIGHLOW relocation entry by hand.
- Say what ASLR randomises and when: EXE each run, system DLLs per boot, stack and heap each run.
- Compute an entry point VA at the preferred base and after a move.
- Convert addresses between a disassembler and a debugger, and explain why hardcoded patches break.
- Decode DllCharacteristics and describe DEP, stack cookies, CFG and SafeSEH and how each one shows in a binary.
