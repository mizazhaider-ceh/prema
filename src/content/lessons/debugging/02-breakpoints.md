---
id: breakpoints
title: Breakpoints, software, hardware and memory
track: debugging
order: 2
minutes: 40
summary: Choose and set the right breakpoint type in x32dbg, software, hardware, memory, conditional or on an API, and explain exactly how each one makes the CPU stop.
prereqs: debugger-fundamentals, instruction-encoding
concepts: breakpoint, software-breakpoint, hardware-breakpoint, memory-breakpoint, conditional-breakpoint, int3, opcode, exception, page, windows-api, eip
tools: x32dbg, ida-free, ghidra
labs: lab-debugger-password, lab-debugger-calls
---

## In short

- A breakpoint makes the program stop at a chosen place so you can look around.
- **Software** breakpoint: the debugger replaces the first byte of an instruction with `0xCC` (`INT3`). Unlimited in number. F2 in x32dbg.
- **Hardware** breakpoint: the address goes into a CPU debug register `DR0` to `DR3`, controlled by `DR7`. Only 4. Can stop on execute, write or read/write without changing any byte.
- **Memory** breakpoint: the debugger makes a whole memory region a guard page. Stops on any access to the region.
- Execution breakpoints stop **before** the instruction runs, and only make sense on code addresses. Conditional and API breakpoints build on these.

## What it is

:::beginner
A breakpoint is a stop sign in the program.

- You put it on an address.
- You press Run.
- The program runs at full speed until it reaches the stop sign.
- Then it freezes, and you can read everything.

Without breakpoints you would have to step one instruction at a time, which is far too slow for a real program.
:::

:::intermediate
| Type | How it stops the CPU | Limit | Changes code bytes | Good for |
|---|---|---|---|---|
| Software (`INT3`) | `0xCC` byte executes, breakpoint exception | none in practice | yes | most code breakpoints |
| Hardware | debug register match | 4 per thread | no | self checking code, data writes, reads |
| Memory | guard page or protection change | none, but whole pages | no code change, but page protection changes | "who touches this buffer?" |
| Conditional | any of the above plus an expression | as base type | as base type | loops, frequent APIs |
:::

:::advanced
Exception codes the debugger receives:

| Breakpoint | Exception code |
|---|---|
| `INT3` (`0xCC`) | `EXCEPTION_BREAKPOINT` = `0x80000003` |
| Hardware (debug registers) and single step (trap flag) | `EXCEPTION_SINGLE_STEP` = `0x80000004` |
| Guard page memory breakpoint | `STATUS_GUARD_PAGE_VIOLATION` = `0x80000001` |

The debugger checks whether the exception was caused by one of its own breakpoints. If yes, it handles it and shows you the stop. If not, it is the program's own exception. See `exceptions-and-patching`.
:::

## Why it exists

:::beginner
You usually know roughly where the interesting code is from IDA or Ghidra. A breakpoint takes you there in one keypress.
:::

:::intermediate
Typical uses in malware analysis:

- stop at a compare to read the expected password
- stop at an API to read its arguments (`CreateFileW` file name, `connect` address)
- stop right after a decryption routine to read the decrypted string
- stop when a buffer is written, to find the code that fills it
:::

:::advanced
Each type exists because the others fail somewhere:

- Software breakpoints change code. Code that verifies its own checksum, or that is decrypted over the top of your `0xCC`, breaks them. Hardware breakpoints do not touch memory.
- Hardware breakpoints are only 4 and watch at most 8 bytes each (4 on 32-bit). A large buffer needs a memory breakpoint.
- Memory breakpoints are slow, because every access to the page traps, even ones you do not care about.
:::

## How it works: software breakpoints

::diagram[breakpoint-int3]

:::beginner
1. You press **F2** on an instruction.
2. The debugger secretly swaps its first byte for `0xCC`.
3. `0xCC` is the instruction `INT3`. It means "call the debugger".
4. When the CPU reaches it, the program stops and the debugger takes over.
5. The debugger puts the original byte back while showing you the code, so you never see the `0xCC`.
:::

:::intermediate
Example, breakpoint on `0x00D11040`:

```hex
before:  00D11040  83 F8 01     cmp eax, 1
in RAM:  00D11040  CC F8 01     (the debugger shows you "cmp eax, 1")
```

When you continue from this breakpoint, the debugger:

1. writes the original byte `83` back,
2. moves `EIP` back to `0x00D11040` (the CPU had moved past the 1 byte `INT3`),
3. sets the trap flag and executes exactly one instruction,
4. writes `0xCC` again so the breakpoint stays active,
5. continues running.
:::

:::advanced
Details that matter:

- `0xCC` is the one byte form `INT3`. There is also the two byte form `CD 03` (`INT 3`) and the undefined instruction `UD2` (`0F 0B`). x64dbg can use either via the breakpoint type option; the default is the short `CC` form.
- Because the breakpoint is a real byte change, a **checksum** over the code sees it. So does code that scans for `0xCC` bytes. That is a classic anti-debug trick.
- Writing a breakpoint into code that has not been unpacked yet is useless: the unpacker overwrites it. Set it after unpacking, or use a hardware breakpoint.
- **Never put a software breakpoint on data.** The `0xCC` replaces a data byte. If the program reads that byte, it reads `0xCC` and may crash or behave differently.
:::

## How it works: hardware breakpoints

:::beginner
The CPU itself has four special registers that can watch addresses. They are called `DR0`, `DR1`, `DR2` and `DR3`. When the CPU touches a watched address, it stops the program.

Nothing in the program changes, so the program cannot see the breakpoint by reading its own code.
:::

:::intermediate
| Register | Role |
|---|---|
| `DR0` to `DR3` | the four addresses to watch |
| `DR6` | status: which one fired |
| `DR7` | control: which are enabled, and for each the type and size |

Types:

- **Execute**: stop when the instruction at that address is about to run.
- **Write**: stop after something writes to that address.
- **Read/write** (shown as "access" or `r` in x64dbg): stop after something reads or writes it. There is no read only type in the CPU.

Sizes: 1, 2 or 4 bytes on 32-bit (8 on 64-bit). The address must be aligned to the size. Execute breakpoints use size 1.

In x32dbg: right click an instruction > Breakpoint > Set Hardware on Execution. In the dump: right click > Breakpoint > Hardware, Write or Access, with a size. Or use the command `bph`.
:::

:::advanced
`DR7` layout for each slot n (0 to 3):

- `Ln` (local enable) at bit `2n`, `Gn` (global enable) at bit `2n+1`
- `R/Wn` at bits `16 + 4n` and `17 + 4n`: `00` execute, `01` write, `11` read/write, `10` I/O (special)
- `LENn` at bits `18 + 4n` and `19 + 4n`: `00` 1 byte, `01` 2 bytes, `11` 4 bytes, `10` 8 bytes (64-bit)

Timing of the stop:

- **Execute** hardware breakpoints are faults: they fire **before** the instruction runs. `EIP` points at the watched instruction.
- **Data** (write, read/write) hardware breakpoints are traps: they fire **after** the accessing instruction completed. `EIP` points at the **next** instruction. The instruction that touched the data is the one just before.

Debug registers are part of each **thread's** context. A program can read its own context with `GetThreadContext` and see non zero `DR0` to `DR3`. x64dbg applies hardware breakpoints to all threads of the debuggee.
:::

## How it works: memory breakpoints

:::beginner
A memory breakpoint watches a whole block of memory, not just a few bytes. The debugger asks Windows to mark the block "do not touch". When the program touches it, Windows tells the debugger.
:::

:::intermediate
In x32dbg: in the Memory Map (Alt+M) or the dump, right click > Breakpoint > Memory, then choose Access, Read, Write or Execute. Or use `bpm`.

- `bpm 00D15000` sets an access breakpoint on the whole region containing that address.
- `bpm 00D15000,0,w` watches only writes, and does not restore itself after the first hit.

Good for: "which code reads this decrypted config buffer?", "when does the unpacker jump into this new region?" (execute memory breakpoint on the region).
:::

:::advanced
x64dbg's memory breakpoints are `PAGE_GUARD` based. The guard flag makes the first access raise `STATUS_GUARD_PAGE_VIOLATION`, and Windows removes the guard flag at that moment. The debugger checks whether the access hit the watched range, shows you the stop if it did, and re-arms the guard if the breakpoint should be restored. Costs and side effects:

- Granularity is a whole page (`0x1000` bytes) or region, so unrelated variables on the same page also trigger it, and the debugger filters them out. This is slow.
- Stacks use guard pages themselves to grow. Memory breakpoints on stack regions interfere with that.
- A program that calls `VirtualQuery` on the page sees the changed protection.
:::

## How it works: conditional and API breakpoints

:::beginner
A **conditional** breakpoint only stops when a rule is true, for example "stop only when EAX is 5". This saves you from pressing Run a hundred times in a loop.

An **API breakpoint** stops when the program calls a Windows function, for example `CreateFileW`. You do not need to find every place the program calls it.
:::

:::intermediate
**Conditional**: set a normal breakpoint (F2), then **Shift+F2** (Edit breakpoint) and fill in the break condition, for example:

```text
eax == 5
[esp+4] == 0x00D14000
$breakpointcounter == 3
```

x64dbg reads numbers in expressions as **hex** by default. `eax == 10` means 16.

**API breakpoints** from the command bar:

```text
bp CreateFileW
bp kernel32.CreateFileW
bp kernelbase.CreateFileW
bp ws2_32.connect
```

When it hits, you are at the **first instruction of the API**. The stack holds the return address at `[esp]` and the first argument at `[esp+4]`. Press **Ctrl+F9** then **F8** to return into the sample, or **Alt+F9** to run to user code.
:::

:::advanced
On modern Windows many `kernel32` exports are small stubs that jump into `kernelbase.dll`. A breakpoint on the kernel32 export catches calls that go through kernel32's IAT entry. A breakpoint on the kernelbase function also catches calls from code that imports kernelbase directly or reaches the function through other paths. For lower level coverage, `ntdll.NtCreateFile` catches everything that opens files, at the cost of many hits from system code: add a condition.

Logging without stopping: in Edit breakpoint, set the break condition to `0` and fill in the log text. Log text can contain placeholders in curly braces that x64dbg fills in at hit time, such as a register or an argument (see String Formatting in the x64dbg help). You get a call trace in the Log tab without pausing.
:::

## How it works: commands

| Command | Meaning |
|---|---|
| `bp 00D11040` | software breakpoint at an address (alias of `SetBPX`) |
| `bp CreateFileW` | software breakpoint on an API |
| `bp 00D11040,"check",ss` | named, single shot (removed after the first hit) |
| `bc 00D11040` | delete software breakpoint (`bpc`) |
| `bpd` / `bpe` | disable / enable |
| `bph 00D11040` | hardware breakpoint, execute, size 1 (defaults) |
| `bph 00D15010,w,4` | hardware breakpoint on a 4 byte write |
| `bph 00D15010,r,4` | hardware breakpoint on 4 byte read/write |
| `bphc 00D15010` | delete hardware breakpoint |
| `bpm 00D15000,0,w` | memory breakpoint on writes, not restored |
| `bpmc 00D15000` | delete memory breakpoint |
| `bpcnd 00D11040,"eax==5"` | set a break condition |

Keyboard: **F2** toggle software breakpoint, **Shift+F2** edit breakpoint, **Alt+B** Breakpoints tab (where Space enables or disables and Delete removes).

:::tip Addresses in commands are hex
`bp 401000` means `0x00401000`. You do not need the `0x`.
:::

## In memory and in the CPU

:::beginner
- Software breakpoint: a byte in memory changes.
- Hardware breakpoint: a CPU register changes.
- Memory breakpoint: the protection of a memory page changes.
:::

:::intermediate
Execution breakpoints only make sense on the first byte of an instruction. If you put `0xCC` in the middle of an instruction, the CPU decodes a different instruction there and the program goes wrong. x32dbg prevents most such mistakes when you use F2 in the disassembly view, but a typed `bp` address is taken as is.
:::

:::advanced
Why "only code addresses": an execute breakpoint fires only when `EIP` reaches the address. If the address is in a data section, `EIP` never gets there, so it never fires, and for a software breakpoint you corrupted a data byte as well. For data, use hardware write or read/write breakpoints, or memory breakpoints.
:::

## In code and in assembly

Breakpoints stop **before** the instruction at the breakpoint address runs. Trace this and imagine a breakpoint on the `cmp`:

```asm-run
; breakpoint idea: stop at the cmp and read EAX
mov eax, 0x41
add eax, 2
cmp eax, 0x43       ; breakpoint here: EAX is 0x43, flags not yet set by this cmp
je  match
mov ebx, 0
hlt
match:
mov ebx, 1
hlt
```

:::beginner
At the breakpoint on `cmp`, `EAX` already holds `0x43` because the instructions before it ran. The `cmp` itself has not run, so ZF still shows its old value.
:::

:::intermediate
Step once (F8) and ZF becomes 1, because `0x43 - 0x43 = 0`. The `je` will be taken. This is the moment to change ZF if you want to see the other branch.
:::

:::advanced
An indirect call is a classic breakpoint target:

```asm
00401008  mov     ecx, [ebp+arg_0]
0040100B  mov     eax, [edx]
0040100D  call    eax
```

The target of `call eax` is unknown statically. A breakpoint at `0x0040100D` (rebased) stops before the call: read `EAX`, and you know where it goes. Then F7 to follow it.
:::

## How to observe it

::widget[debugger]

:::beginner
In the simulator, set a breakpoint, press Run, and watch where it stops. Then remove it and try a hardware breakpoint on a data address.
:::

:::intermediate
Check the **Breakpoints** tab (Alt+B): it lists each breakpoint with address, module, state, hit count and condition. Disable breakpoints in system DLLs you set by accident.
:::

:::advanced
If a software breakpoint never hits although the code clearly runs, suspect: the code was rewritten after you set it (unpacking), the address was not rebased, or the breakpoint was disabled in a module that was unloaded and loaded again. Try a hardware execute breakpoint at the same address to compare.
:::

## Interpreting what you see

::diagram[exception-chain]

:::beginner
When the debugger stops, the status bar tells you why, for example "INT3 breakpoint at ..." or "Hardware breakpoint (byte, write) at ...".
:::

:::intermediate
| Stop message | Where is EIP |
|---|---|
| INT3 breakpoint | at the breakpoint instruction, not yet executed |
| hardware execute | at the watched instruction, not yet executed |
| hardware write or access | at the instruction **after** the one that touched the data |
| memory breakpoint | at the instruction that accessed the region |
:::

:::advanced
A breakpoint exception you did not set means the program executed an `INT3` of its own. That can be a compiler padding byte reached by a bug, or deliberate anti-debug: the program expects its own exception handler to run, and a debugger that swallows the exception changes the program's path. Pass it to the program (Shift+F9) to see the intended behaviour.
:::

## Common mistakes

:::mistake "My breakpoint is at the right address, but it never stops"
Most often the address came from IDA with base `0x00400000` and the module was loaded elsewhere. Rebase first: new address = module base + RVA.
:::

- Putting a software breakpoint on a data address.
- Setting software breakpoints in code that will be unpacked over.
- Expecting a hardware write breakpoint to stop **before** the write.
- Typing a decimal number in a condition (x64dbg reads hex).
- Setting breakpoints all over ntdll and getting thousands of hits.
- Leaving many old breakpoints enabled and getting confused about which one hit.

:::exam Pick the type in five seconds
Code you want to stop at: F2. Code that checks itself or is not unpacked yet: hardware execute. "Who writes this variable": hardware write, size 4. "Who touches this big buffer": memory breakpoint. API arguments: `bp ApiName`, read `[esp+4]`.
:::

## How it connects

- `instruction-encoding` explains why `0xCC` is one byte and where instructions begin.
- `stepping` explains what happens after the stop.
- `exceptions-and-patching` explains exceptions in full.
- `debugging-workflow` uses API breakpoints to read arguments.
- `anti-analysis` explains code checksums and debug register checks.

## You should now be able to

- Explain how a software breakpoint works byte by byte and how the debugger continues from it.
- Set hardware breakpoints for execute, write and read/write and explain `DR0` to `DR3`, `DR6` and `DR7`.
- Explain when a hardware breakpoint stops before and when after the instruction.
- Use memory breakpoints and explain their page granularity.
- Write conditional breakpoints and API breakpoints with x32dbg commands.
- Choose the right breakpoint type for a given analysis question.
