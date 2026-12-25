---
id: control-flow-graphs
title: Control-flow graphs
track: advanced-static
order: 2
minutes: 45
summary: Split a function into basic blocks, read the true and false edges of a disassembler graph, recognise if/else, loops, switches and early returns, and rebuild C from the graph.
prereqs: disassembler-workflow, flags-and-branches, c-to-assembly-patterns
concepts: basic-block, control-flow-graph, loop, jcc, back-edge, short-circuit, jump-table, early-return, function
tools: ida-free, ghidra
labs: lab-cfg
---

## In short

- A **basic block** is a run of instructions with one way in (the top) and one way out (the bottom).
- A **control-flow graph** (CFG) draws blocks as boxes and possible jumps as arrows.
- In IDA graph view: green arrow = jump taken (condition true), red arrow = fall through (condition false), blue = unconditional.
- An arrow going **up** to an earlier block is a **back edge**: a loop.
- Rebuild C one block at a time: name each block's condition, follow both edges, find where the paths join again.

## What it is

:::beginner
- A function is not one straight line. It has choices and loops.
- A **control-flow graph** is a picture of those choices.
- Each box is a **basic block**: lines that always run together, top to bottom, with no jumps in between.
- The arrows show where the program can go next.

Picture a "choose your own adventure" book. Each page is a block. At the bottom of a page you either turn to page 12 or page 30. The graph is the map of all pages and their links.
:::

:::intermediate
Rules for cutting a function into basic blocks. A new block starts at:

1. the first instruction of the function,
2. every jump target,
3. the instruction right after a conditional or unconditional jump.

A block ends at:

- a jump (`jmp` or `jcc`), a `ret`, or just before the start of another block.

Edges:

| Block ends with | Edges out |
|---|---|
| `jcc target` | two: taken (to target) and fall-through (next block) |
| `jmp target` | one: to target |
| `ret` | none (leaves the function) |
| nothing special (next instruction starts a block) | one: fall-through |

- A `call` does **not** end a block in IDA and Ghidra. The call returns, and execution continues in the same block. (Except calls to functions that never return, such as `exit`.)
:::

:::advanced
- The **entry block** has no incoming edges from inside the function. **Exit blocks** end with `ret` (or a call to a no-return function, or a tail-call `jmp` to another function).
- Block A **dominates** block B if every path from the entry to B passes through A. A back edge is an edge from B to a block A that dominates B. The target A is the **loop header**, the block with the loop condition (or the first block of the body).
- Graph theory gives analysts structure: decompilers turn a CFG into `if`, `while` and `switch` by finding these dominators and regions. When the graph is **irreducible** (loops with two entries), decompilers fall back to `goto`. Obfuscators create such graphs on purpose.
:::

::diagram[cfg-if]

## Why it exists

:::beginner
- A list of 200 lines is hard to understand. A graph of 12 boxes shows the structure at a glance.
- You can see right away: is there a loop? How many ways does the function end? Where is the big decision?
:::

:::intermediate
- Looking at the **shape** of a function before reading it is the fastest way to decide where to spend time:
  - a long straight chain of blocks: sequential work, often API calls one after another
  - a diamond: an `if/else`
  - a block with an arrow back up: a loop
  - one block with many arrows out: a `switch`
  - many blocks that lead to the same "fail" block: a chain of checks
- In an exam with a crackme, the success and failure messages are usually in two different blocks. The graph shows which conditions lead to each.
:::

:::advanced
- Control-flow flattening (an obfuscation) turns any function into one big loop: a dispatcher block with a `switch` on a state variable, and every original block sets the next state and jumps back. The graph looks like a star. Reading it means recovering the sequence of state values, often with a debugger or emulation.
- Comparing graphs of two samples (same shape, same constants) is a quick way to see that they share code, even when names and addresses differ.
:::

## How it works: reading the graph view

:::beginner
In IDA, press **Space** in a function to see the graph.

- **Green** arrow: the jump is taken (the condition is true).
- **Red** arrow: the jump is not taken. The CPU just continues to the next block.
- **Blue** arrow: an unconditional jump, or a plain fall-through.
- An arrow pointing **up** is a loop. IDA draws it going back to an earlier block.
:::

:::intermediate
- Zoom out with Ctrl+mouse wheel or use the Graph overview window to see the whole shape.
- Click an edge to select it, double click to jump to its other end.
- In Ghidra, Window > Function Graph shows the same kind of graph. Its edge colours are set in the graph options (Edit > Tool Options > Function Graph); the defaults also separate conditional true, conditional false and unconditional edges.
- Group nodes (IDA: select blocks, right click > Group nodes) to fold a part you already understand into one box with your own label.
:::

:::advanced
- Each edge colour depends on the jump at the end of the source block, not on what the C said. For `jle skip`, green means "a <= b". If the C was `if (a > b) {...}`, the "then" code is on the **red** edge. Always derive the meaning from the jump, then map it to the source idea.
- When IDA shows a block with an unusual number of edges (one edge from a `jcc`), it may have decided the other side is unreachable or is a no-return call. Check for misanalysis.
:::

## How it works: recognising shapes

:::beginner
| Shape | C |
|---|---|
| One block splits into two paths, one path skips a block, both meet again | `if` |
| One block splits, each path has its own block, both meet again | `if / else` |
| A block with an arrow back up to an earlier block | loop |
| One block with many arrows out | `switch` |
| Several separate paths all ending in one final block | early `return`s |
:::

:::intermediate
**if / else** (a diamond):

```text
          [ cmp ... / jcc ]
           /             \
     [ then part ]   [ else part ]
           \             /
          [ code after if ]
```

**while loop** (test at the top):

```text
      +--> [ test / jcc exit ] ----+
      |          |                 |
      |    [ loop body ]           |
      +----------+                 |
                           [ after loop ]
```

**for loop compiled with the test at the bottom**: a `jmp` to the test block first, the body above it, the test with a back edge to the body.

**Early returns**: MSVC and GCC usually give a function **one** exit block (`mov eax, ... / leave / ret`) and make every `return` jump there with its value already in EAX or in a local. So several edges flow into the final block.

**Short-circuit conditions**:

```c
if (a > 0 && b > 0) ok(); else fail();
```

```text
[ cmp a, 0 / jle FAIL ]
        | red
[ cmp b, 0 / jle FAIL ]
        | red
     [ call ok ]          [ FAIL: call fail ]
```

- Two blocks that both have an edge to the same target, one after the other: that is `&&` (both must pass) when the shared target is the failure path.
- For `||`, the first test's taken edge goes straight **into** the "then" block.
:::

:::advanced
- A `switch` with a jump table appears as one block with an indirect `jmp [table+eax*4]` and many out edges, plus a guard block before it (`cmp eax, N` / `ja default`). If IDA did not resolve the table, the block has no out edges at all. Fix it with Edit > Other > Specify switch idiom, or define the table data and IDA will rebuild the edges.
- `break` inside a loop is an edge from the middle of the body to the block after the loop. `continue` is an edge to the loop's test or increment block.
- Nested loops show as nested back edges: the inner back edge lies completely inside the outer loop's blocks.
:::

::diagram[cfg-loop]

## In memory and in the CPU: a loop with an early exit

:::beginner
- At run time only one path through the graph is taken.
- The graph shows **all** possible paths. The input decides which one runs.
:::

:::intermediate
Find the index of the first `=` in a string, or -1. The graph has a loop with two ways out:

```asm-run
; a loop with two exits: end of string (not found) or '=' (found)
lea esi, [line]
xor ecx, ecx
scan:                   ; loop header block
mov al, [esi+ecx]
test al, al
jz not_found            ; exit 1: zero byte
cmp al, '='
je found                ; exit 2: found it
inc ecx
jmp scan                ; back edge
not_found:
mov eax, 0xFFFFFFFF     ; return -1
jmp done
found:
mov eax, ecx            ; return the index
done:
hlt                     ; EAX = 3

section .data
line db "key=MIH", 0
```

Blocks:

| Block | Instructions | Edges |
|---|---|---|
| B1 | `lea` / `xor` | fall-through to B2 |
| B2 (scan) | `mov al` / `test` / `jz` | green to B5, red to B3 |
| B3 | `cmp al, '='` / `je` | green to B6, red to B4 |
| B4 | `inc` / `jmp scan` | blue back to B2 (back edge) |
| B5 (not_found) | `mov eax, -1` / `jmp done` | to B7 |
| B6 (found) | `mov eax, ecx` | fall-through to B7 |
| B7 (done) | `hlt` | exit |

C rebuilt from the graph:

```c
int i = 0;
while (line[i] != 0) {
    if (line[i] == '=') return i;
    i++;
}
return -1;
```
:::

:::advanced
- The loop header (B2) dominates B3 and B4. The back edge B4 to B2 defines the loop body {B2, B3, B4}. Both exits leave from inside the body, which is why a decompiler may show this as `while (true)` with two `return`s or as `for` with a `break`.
:::

## In code and in assembly: rebuilding a function step by step

:::beginner
The method, for any function:

1. Find all blocks and number them.
2. For each conditional block, write its question in words.
3. Mark which edge means "yes" and which means "no".
4. Find where the paths meet again. That is the end of the `if`.
5. Write the C, from the top block down.
:::

:::intermediate
A worked example. `unlock(a, b)` from a made-up `trainer01.exe`, with a global `g_magic = 0x1F`:

```asm-run
; call unlock() three times and keep the results in ESI, EDI and EAX
push 42
push 21
call unlock             ; unlock(21, 42)
add esp, 8
mov esi, eax            ; ESI = 1
push 0x1F
push 150
call unlock             ; unlock(150, 0x1F)
add esp, 8
mov edi, eax            ; EDI = 1
push 5
push 3
call unlock             ; unlock(3, 5)
add esp, 8
hlt                     ; EAX = 0

unlock:
push ebp                ; B1
mov ebp, esp
sub esp, 4
mov dword ptr [ebp-4], 0      ; r = 0
cmp dword ptr [ebp+8], 100    ; a vs 100
jge big                       ; green: a >= 100
mov eax, [ebp+8]              ; B2
add eax, eax                  ; a * 2
cmp eax, [ebp+0xC]            ; a * 2 vs b
jne out                       ; green: different
mov dword ptr [ebp-4], 1      ; B3: r = 1
jmp out
big:
mov ecx, [ebp+0xC]            ; B4
cmp ecx, [g_magic]            ; b vs g_magic
jne out
mov dword ptr [ebp-4], 1      ; B5: r = 1
out:
mov eax, [ebp-4]              ; B6: return r
mov esp, ebp
pop ebp
ret

section .data
g_magic dd 0x1F
```

The graph of `unlock`:

```text
                 [B1  r = 0 ; cmp a, 100 ; jge B4]
                   red: a < 100        green: a >= 100
                      |                     |
   [B2  eax = a+a ; cmp eax, b ; jne B6]   [B4  cmp b, g_magic ; jne B6]
         red: equal     green                red: equal     green
            |              |                    |             |
     [B3  r = 1 ; jmp B6]  |             [B5  r = 1]          |
            |              |                    |             |
            +--------------+-----> [B6  eax = r ; ret] <------+
```

Step by step:

- B1: `r = 0`. Question: "a >= 100?" (signed, `jge`).
- No (red) to B2: question "a * 2 != b?". If equal (red), B3 sets `r = 1`.
- Yes (green) to B4: question "b != g_magic?". If equal (red), B5 sets `r = 1`.
- All paths meet in B6, which returns `r`.

```c
int g_magic = 0x1F;

int unlock(int a, int b) {
    int r = 0;
    if (a < 100) {
        if (a * 2 == b) r = 1;
    } else {
        if (b == g_magic) r = 1;
    }
    return r;
}
```

- So there are **two** families of inputs that unlock: any `a < 100` with `b = 2a` (for example 21 and 42), or any `a >= 100` with `b = 31`.
:::

:::advanced
- Before you conclude, check the global: press X on `g_magic`. If any xref is a write (type `w`), its value at run time may differ from the initial `0x1F` in the `.data` section. Then confirm it with a breakpoint.
- Check the signedness of every compare: `jge` here is signed, so a negative `a` such as -5 takes the `a < 100` path and needs `b = -10`. A `jae` would have sent negative values to the other path.
- `add eax, eax` overflows for large `a`, but this path only runs for `a < 100`. Overflow matters only for negative values far below zero. Note such edge cases when the question asks for "all" valid inputs.
:::

## How to observe it

:::beginner
- In IDA, open a function and press Space. Find the arrows going up. Those are loops.
- Find the block with the success string. Follow the arrows backwards to see which checks lead there.
:::

:::intermediate
- Colour blocks: in IDA right click a block > "Set node color". Mark the success block green and the failure block red, then trace the paths between them.
- In Ghidra, put the cursor in a block and use Select > Scoped Flow > Forward Scoped Flow to highlight the code reachable from it.
- Write the block numbers and conditions on paper. For small functions this is faster than any tool.
:::

:::advanced
- x32dbg also has a graph view (press G in the CPU tab). Step through with a real input in that view and you see which blocks that input reaches.
- For functions with dozens of checks, IDA's "Graph overview" plus grouping of understood regions keeps the graph readable.
:::

::widget[cpu-sim]

## Interpreting what you see

:::beginner
- Many blocks pointing to one "fail" block: every check must pass to avoid it.
- Two different blocks that set the same success value: two ways in. Check both.
:::

:::intermediate
| Graph feature | Interpretation |
|---|---|
| A back edge with a counter compare | counted loop (`for`) |
| A back edge with a byte compare against 0 | loop over a string |
| A loop body with a call and a test of EAX | retry loop or enumeration (files, processes) |
| One block with an indirect jump and many out edges | switch or command dispatcher |
| A block that ends in `call ExitProcess` with no out edges | a path that ends the program |
| Two similar subgraphs | duplicated or inlined code |
:::

:::advanced
- A loop around `Sleep` and a network call is a beacon loop. A loop around `FindNextFileW` is file enumeration, typical before encryption or upload. A loop around `Process32NextW` with a string compare is looking for a process (often a security tool or an analysis tool).
- A graph whose blocks all return to one central block with a `switch` on a stack variable is flattened control flow. Write down the state value each block assigns to recover the real order.
:::

## Common mistakes

:::mistake Green always means "the C if was true"
Green means the **jump** was taken. The compiler usually inverts the C condition, so the C "then" block is often on the red edge.
:::

- Treating a `call` as the end of a block.
- Missing a second path to the success block.
- Forgetting signed versus unsigned when writing the condition from `jg`, `ja`, `jl`, `jb`.
- Ignoring blocks that have no incoming edges in the graph. They may be reached by a jump table or a pointer IDA did not resolve.

## How it connects

- **Flags and branches**: what each jump at the end of a block tests.
- **C to assembly patterns**: the source shapes behind the graph shapes.
- **Data-flow reasoning**: knowing what values reach each compare.
- **Breakpoints**: putting a breakpoint at the start of a block to see if it runs.
- **Instruction encoding**: patching the jump at the end of a block.

## You should now be able to

- Cut a function into basic blocks and list the edges of each block.
- Read IDA's green, red and blue edges correctly for any jump.
- Recognise if, if/else, while, for, do/while, switch, break and early returns in a graph.
- Rebuild C from a graph of up to about ten blocks.
- Find every path that leads to a chosen block and the conditions on each path.
