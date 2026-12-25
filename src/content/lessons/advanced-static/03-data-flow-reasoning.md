---
id: data-flow-reasoning
title: Data-flow reasoning
track: advanced-static
order: 3
minutes: 50
summary: Follow a value from an argument, a global or an API result to the compare that uses it, resolve indirect calls, read API arguments, and solve a password check without running the program.
prereqs: control-flow-graphs, calling-conventions, operands-and-addressing
concepts: data-flow, indirect-call, function-pointer, cross-reference, stack-frame, windows-api, return-value, vtable, code-vs-data, password-check
tools: ida-free, ghidra, x32dbg
labs: lab-cfg, lab-debugger-password
---

## In short

- Data flow asks two questions about a value: **where does it come from?** and **where does it go?**
- Track values in a small table: register or variable, what it holds, where it was set. Update it line by line only in the part that matters.
- Locals live at `[ebp-x]`, arguments at `[ebp+x]`, globals at fixed addresses. Xrefs show every read and write of a global.
- An indirect call (`call eax`, `call [ebx+8]`, `call dword_403040`) is resolved by finding what was stored in that register or memory slot.
- To solve a check by reading: find the compare, find what each side is, then invert the transformation.

## What it is

:::beginner
- Control flow is about **which** lines run. Data flow is about **what values** move through them.
- A value starts somewhere: a command line argument, a file, a constant, the result of a function.
- It is copied, changed, and compared. In the end it decides a jump or becomes an argument to a function.
- Following that path is how you answer "what input does this program want?" and "which file does it open?".

Picture following one parcel through a post office. You do not need to watch every parcel. You follow yours: which desk, which bag, which truck.
:::

:::intermediate
Two directions:

| Direction | Question | Typical start |
|---|---|---|
| Backward | "Where does this value come from?" | an operand of a `cmp`, an argument of an API call |
| Forward | "What happens to this value?" | `argv[1]`, the buffer filled by `ReadFile`, the result of `GetProcAddress` |

Places a value can be:

| Place | In IDA | In Ghidra |
|---|---|---|
| Register | `eax` | `EAX` |
| Argument | `[ebp+arg_0]` = `[ebp+8]` | `param_1` |
| Local | `[ebp+var_4]` = `[ebp-4]` | `local_8` |
| Global | `dword_403000` | `DAT_00403000` |
| Heap | `[eax+10h]` with EAX from `malloc` or `HeapAlloc` | `*(int *)(iVar1 + 0x10)` |
:::

:::advanced
- Decompilers do this tracking internally (SSA form, def-use chains). When they get it wrong it is usually because of aliasing (two pointers to the same memory), unknown calling conventions, or values passed through memory the decompiler cannot see.
- A **backward slice** of an instruction is the set of instructions that can affect its operands. For a `cmp` in a crackme, the slice is often only 5 to 20 instructions out of hundreds. Finding the slice is the real skill.
:::

## Why it exists

:::beginner
- The success message is usually behind one compare. The compare uses a value. If you know where that value comes from, you know the input.
- In malware, the interesting things (file names, URLs, registry keys) are arguments to API calls. Data flow tells you their real values.
:::

:::intermediate
- Strings are often not used directly. A path is built from parts: `GetTempPathW` + a file name. A URL is decoded from bytes. Only data flow connects the pieces.
- Many samples call APIs through pointers to hide them from the import table. Resolving the pointer tells you the capability.
:::

:::advanced
- Data flow across function boundaries uses the calling convention: a value pushed by the caller becomes `[ebp+8]` in the callee. A value in EAX after `ret` flows back. Values in EBX, ESI, EDI survive calls. Values in EAX, ECX, EDX do not.
- Data flow through memory is the hard case: a function writes `[esi+0Ch]`, another function reads `[edi+0Ch]` much later. You need to know that ESI and EDI point to the same struct. Name and type the struct, and the tools connect them for you.
:::

## How it works: tracking registers and stack variables

:::beginner
Method:

1. Draw a small table with one row per register or variable.
2. Go line by line through the important part only.
3. After each line, update the row that changed.
4. Write values in hex, the way the tools show them.
:::

:::intermediate
Practise on a function with four locals. Write down EAX, ECX, `[ebp-4]`, `[ebp-8]`, `[ebp-0Ch]` and `[ebp-10h]` at the end, then run it and check:

```asm-run
; trace locals: write each value down before you step
push ebp
mov ebp, esp
sub esp, 0x10
mov dword ptr [ebp-4], 7
mov dword ptr [ebp-8], 3
mov eax, [ebp-4]
imul eax, [ebp-8]               ; EAX = 21 = 0x15
mov [ebp-0xC], eax              ; [ebp-0Ch] = 0x15
mov ecx, [ebp-8]
shl ecx, 2                      ; ECX = 12 = 0xC
sub [ebp-0xC], ecx              ; [ebp-0Ch] = 9
mov edx, [ebp-0xC]
xor edx, [ebp-4]                ; EDX = 9 ^ 7 = 0xE
mov [ebp-0x10], edx             ; [ebp-10h] = 0xE
add dword ptr [ebp-0x10], 0x20  ; [ebp-10h] = 0x2E
mov eax, [ebp-0x10]             ; EAX = 0x2E
leave
hlt
```

| After the last line | Value |
|---|---|
| EAX | 0x2E |
| ECX | 0xC |
| EDX | 0xE |
| [ebp-4] | 7 |
| [ebp-8] | 3 |
| [ebp-0Ch] | 9 |
| [ebp-10h] | 0x2E |

- Notice `sub [ebp-0xC], ecx` and `add dword ptr [ebp-0x10], 0x20`: arithmetic straight on memory. The value changes without passing through a register you can watch.
:::

:::advanced
- IDA shows locals by name (`var_C`). Press K to switch between `[ebp+var_C]` and `[ebp-0Ch]`. Rename them as soon as you know their role (`counter`, `key_index`, `hFile`).
- A local whose address is taken (`lea eax, [ebp+var_20]` / `push eax`) can be changed by the called function. After such a call, do not trust your old value for that local. This is how output parameters work (`&hKey`, `&bytesRead`).
- In optimised code a variable may move between registers and the stack. Track the **value**, not the location.
:::

::diagram[stack-frame]

## How it works: globals and return values

:::beginner
- A **global** is a variable with a fixed address, like `dword_403000`.
- Its first value comes from the file (the `.data` section). But code can change it.
- A function's **return value** is in EAX when it hits `ret`.
:::

:::intermediate
Globals:

- Double click the global to see its initial value in `.data`.
- Press X to list every access. Look at the type column: `r` (read), `w` (write), `o` (address taken).
- If there are no writes, the initial value is the value. If there are writes, find which ones run before your compare.
- Rename it: `dword_403000` to `g_expected_code`.

Return values:

- At every `ret` (or the shared exit block), look at what was last written to EAX.
- Typical: a local holds the result (`mov eax, [ebp-4]` before `leave`), and every path sets that local.
- In the caller, look at the first use of EAX after the call: `test eax, eax` (boolean or pointer), `cmp eax, 0FFFFFFFFh` (handle or -1 error), `mov [ebp-8], eax` (stored for later).
:::

:::advanced
- IDA may show a return value as unsigned when the function returns -1: `0FFFFFFFFh`. Check how the caller uses it: `jl`/`jge` after `cmp eax, 0` means the caller treats it as signed. A check "returns -1 for success" is not unusual in crackmes and in some APIs.
- A function can "return" through an output argument instead: `mov ecx, [ebp+arg_4]` / `mov [ecx], eax` writes the result into a caller variable. Follow the pointer back to the caller's `lea`.
- Some functions return in EDX:EAX (64-bit) or in ST0/XMM0 (floating point). If the caller uses EDX right after the call, consider a 64-bit result.
:::

## How it works: indirect calls

:::beginner
- A direct call names its target: `call sub_401200`.
- An indirect call takes the target from a register or memory: `call eax`, `call dword ptr [ebx+8]`.
- The disassembler often cannot know the target. You have to find what was put there.
:::

:::intermediate
Three common forms and how to resolve them:

**1. A function pointer in a global**, filled by `GetProcAddress`:

```asm
push    offset aKernel32Dll   ; "kernel32.dll"
call    ds:LoadLibraryA
push    offset aCreatefilea   ; "CreateFileA"
push    eax                   ; hModule
call    ds:GetProcAddress
mov     dword_403040, eax     ; xref type w: the only write
; ... much later ...
call    dword_403040          ; = CreateFileA
```

- X on `dword_403040` shows one write. The value written is the result of `GetProcAddress(..., "CreateFileA")`. Rename it `p_CreateFileA` and set its type to the CreateFileA prototype (Y in IDA) so the pushes before each call get argument names.

**2. A register loaded just before the call**:

```asm
mov     eax, [ebp+callback]   ; an argument
call    eax
```

- Go to the callers (X on the function) and see what each passes as `callback`. Often it is `push offset sub_401500`.

**3. A table of pointers** (a C++ vtable or a struct of handlers):

```asm
mov     ecx, [ebp+obj]        ; this
mov     eax, [ecx]            ; vtable pointer, first field of the object
call    dword ptr [eax+8]     ; entry 2 of the vtable
```

- Find where the object was constructed: a write like `mov dword ptr [esi], offset off_402180` stores the vtable. Go to `off_402180` in `.rdata` and read entry 2 (offset 8). That is the target.
:::

:::advanced
- Samples that hash API names (a loop with `ror` by 13 and `add` over an export name, compared with a constant) hide even the strings. Resolving them statically means recognising the hash function, then matching the constant against known hashes of API names, which is a scripting task. Dynamically it is simpler: a breakpoint on the `call eax` shows the resolved address, and x32dbg labels it with the API name.
- Indirect jumps (`jmp eax`) after a decoding loop are typical of unpacking stubs handing over to unpacked code. The value of EAX at that point is the original entry point.
- When a call through a register cannot be resolved statically, write the address of the call in your notes as a breakpoint for the dynamic phase. That is a normal outcome, not a failure.
:::

::diagram[dynamic-resolution]

## In memory and in the CPU: code or data?

:::beginner
- Bytes are just bytes. The disassembler decides which ones are instructions.
- Sometimes it guesses wrong: it shows data as nonsense instructions, or leaves real code as a row of `db` bytes.
:::

:::intermediate
| You see | Probably | Fix in IDA | Fix in Ghidra |
|---|---|---|---|
| `db 55h, 8Bh, 0ECh, ...` not in a function | code reached only through a pointer (`55 8B EC` = push ebp / mov ebp, esp) | C (code), then P (create function) | D (disassemble), then F (create function) |
| "Instructions" like `in al, dx`, `arpl`, far jumps in the middle of normal code | data decoded as code | U (undefine), then D (data) or A (string) | C (clear code bytes), then define data |
| Readable text shown as instructions | a string in the code section | U, then A | C, then define a string |
| Many `dd offset loc_...` values | a jump table or pointer table | keep as data, check its xrefs | keep as data |

- A good rule: real code has prologues, calls to known functions, and normal-looking compares and jumps. Garbage has rare instructions and no structure.
:::

:::advanced
- Anti-disassembly tricks exploit the guessing: a `jz` and `jnz` to the same target, followed by a junk byte (`E8`), make the disassembler start decoding at the junk byte. The real instruction starts one byte later. Undefine and redefine from the correct byte.
- Encrypted code looks like high-entropy garbage until a stub decrypts it in memory. Static reading stops there. Note the decryption routine and continue in the debugger.
:::

## In code and in assembly: reading API calls by their arguments

:::beginner
- Windows API names tell you a lot. Their **arguments** tell you the rest.
- 32-bit APIs are stdcall: arguments are pushed in reverse, so the last push before the call is the first argument.
- IDA and Ghidra add the parameter names as comments next to each push.
:::

:::intermediate
**Writing a file:**

```asm
call    ds:GetTempPathW            ; fills Buffer with "C:\Users\...\Temp\"
push    offset aUpdTmp             ; L"upd.tmp"
lea     eax, [ebp+Buffer]
push    eax
call    ds:lstrcatW                ; Buffer = temp path + "upd.tmp"
push    0                          ; hTemplateFile
push    80h                        ; dwFlagsAndAttributes = FILE_ATTRIBUTE_NORMAL
push    2                          ; dwCreationDisposition = CREATE_ALWAYS
push    0                          ; lpSecurityAttributes
push    0                          ; dwShareMode
push    40000000h                  ; dwDesiredAccess = GENERIC_WRITE
lea     ecx, [ebp+Buffer]
push    ecx                        ; lpFileName
call    ds:CreateFileW
```

- Data flow: `Buffer` gets the temp path, then `"upd.tmp"` is appended, then `Buffer` is the file name. So the sample creates (or overwrites) `%TEMP%\upd.tmp` for writing.

Constants worth knowing:

| Constant | Value | Meaning |
|---|---|---|
| GENERIC_READ | 0x80000000 | open for reading |
| GENERIC_WRITE | 0x40000000 | open for writing |
| CREATE_NEW / CREATE_ALWAYS | 1 / 2 | make a new file / make or overwrite |
| OPEN_EXISTING / OPEN_ALWAYS | 3 / 4 | open only / open or create |
| HKEY_CURRENT_USER | 0x80000001 | per-user registry hive |
| HKEY_LOCAL_MACHINE | 0x80000002 | machine-wide hive |
| REG_SZ / REG_DWORD | 1 / 4 | string value / 32-bit value |
| MEM_COMMIT or MEM_RESERVE | 0x1000 / 0x2000 (together 0x3000) | VirtualAlloc allocation type |
| PAGE_EXECUTE_READWRITE | 0x40 | memory that is writable and executable |

**Writing a registry value:**

```asm
lea     eax, [ebp+hKey]
push    eax                        ; phkResult
push    2                          ; samDesired = KEY_SET_VALUE
push    0                          ; ulOptions
push    offset aSoftwareMicros     ; "Software\Microsoft\Windows\CurrentVersion\Run"
push    80000001h                  ; HKEY_CURRENT_USER
call    ds:RegOpenKeyExA
; ...
push    esi                        ; cbData = length of the path
push    edi                        ; lpData = pointer to the path of the exe
push    1                          ; dwType = REG_SZ
push    0                          ; Reserved
push    offset aNotessync          ; lpValueName = "NotesSync"
push    [ebp+hKey]                 ; hKey
call    ds:RegSetValueExA
```

- Reading: open `HKCU\Software\Microsoft\Windows\CurrentVersion\Run` for writing, then store a string value `NotesSync` whose data is a path. That is a Run key entry: the program starts at every logon of this user. Record the key, the value name and the path as indicators, and check them later in the dynamic phase (Regshot, Procmon).
:::

:::advanced
- Follow `lpData` backwards: if EDI came from `GetModuleFileNameA(NULL, buf, 260)`, the sample registers **itself**. If it came from a path the sample just wrote with `CreateFileW` / `WriteFile`, it registers a dropped file. That difference matters for the report.
- `VirtualAlloc(0, size, 0x3000, 0x40)` followed by a copy loop into the new memory and a `call` or `jmp` into it is the shape of in-memory code loading (unpacking or injection preparation). The protection value `0x40` is the strong signal.
- For Unicode APIs (`...W`) the strings are UTF-16LE. IDA shows them as `L"..."` or `text "UTF-16LE"`. If a string looks like `u.p.d...t.m.p`, set its type to UTF-16 (Alt+A in IDA) to read it.
:::

## In code and in assembly: solving a password check by reading

:::beginner
The recipe:

1. Find the compare that decides success or failure (strings and xrefs lead you there).
2. Find what is on each side of the compare.
3. One side comes from your input. The other side is the expected value, often stored in the program.
4. If your input is changed before the compare, undo that change on the expected value.
:::

:::intermediate
A check from a made-up `trainer01.exe`. The program calls `check(argv[1])` and prints the flag if it returns 1. Here the call is made with a guess so you can test it:

```asm-run
; check(s): returns 1 if s matches the hidden password
lea eax, [guess]
push eax
call check
add esp, 4
hlt                         ; EAX = 1 means the guess was right

check:
push ebp
mov ebp, esp
push esi
push edi
mov esi, [ebp+8]            ; ESI = s (your input)
lea edi, [secret]           ; EDI = the stored bytes
xor ecx, ecx                ; i = 0
next:
movzx eax, byte ptr [esi+ecx]   ; c = s[i]
xor al, 0x13                    ; c ^ 0x13
cmp al, [edi+ecx]               ; == secret[i] ?
jne fail
inc ecx
cmp ecx, 6
jl next                     ; six characters
mov eax, 1
jmp done
fail:
xor eax, eax
done:
pop edi
pop esi
pop ebp
ret

section .data
secret db 0x61, 0x20, 0x72, 0x77, 0x32, 0x67
guess  db "r3ad!t", 0
```

Reading it:

- The compare is `cmp al, [edi+ecx]`.
- Left side: `s[i] ^ 0x13`, from your input.
- Right side: `secret[i]`, a fixed byte in `.data`.
- So `s[i] ^ 0x13 == secret[i]`, which means `s[i] = secret[i] ^ 0x13`.
- `0x61 ^ 0x13 = 0x72 = 'r'`, `0x20 ^ 0x13 = 0x33 = '3'`, and so on: the password is `r3ad!t`.

You can let the CPU do the inversion. This decodes `secret` into a readable buffer:

```asm-run
; invert the check: password[i] = secret[i] ^ 0x13
lea esi, [secret]
lea edi, [plain]
xor ecx, ecx
dec_loop:
mov al, [esi+ecx]
xor al, 0x13
mov [edi+ecx], al
inc ecx
cmp ecx, 6
jl dec_loop
hlt                         ; plain = "r3ad!t"

section .data
secret db 0x61, 0x20, 0x72, 0x77, 0x32, 0x67
plain  times 8 db 0
```
:::

:::advanced
- Look at what the check does **not** test. The loop stops after 6 characters and never checks for the terminating zero, so `r3ad!t_anything` also passes. When asked for "the" password, give the intended one, but note the weakness.
- Common transformations and their inverses:

| Check does | Expected input |
|---|---|
| `s[i] ^ k == e[i]` | `e[i] ^ k` |
| `s[i] + k == e[i]` | `e[i] - k` (mod 256) |
| `s[i] - i == e[i]` | `e[i] + i` |
| `rol(s[i], 3) == e[i]` | `ror(e[i], 3)` |
| `atoi(s) * 3 + 7 == 0x7C` | `(0x7C - 7) / 3 = 39` |
| `strcmp(s, decoded) == 0` | the decoded string (decode it, or read it at a breakpoint) |

- If the transformation is a hash (not invertible), you cannot reverse it by reading. Then look for another way: a second path, a comparison against a constant before hashing, or a patch.
:::

::widget[cpu-sim]

## How to observe it

:::beginner
- In x32dbg, put a breakpoint (F2) on the compare you found statically. Run. When it stops, read both operands in the info box below the code.
- That confirms your reading with real values.
:::

:::intermediate
- In IDA, highlight a register name: every use in the function is highlighted too. This is a quick visual data-flow tool.
- In Ghidra's Decompiler, middle click (or right click > Highlight > Forward Slice / Backward Slice) on a variable to see where it flows.
- Rename every variable you understand. After a few renames the function reads almost like source code.
:::

:::advanced
- Hardware breakpoints on access (x32dbg: right click in dump > Breakpoint > Hardware, Access) on an input buffer stop at every instruction that reads it. This finds the transformation code even when it is far from the compare.
- For indirect calls, a breakpoint on the `call` and one step in (F7) shows the real target. Write it back into your IDA notes as a comment on the call.
:::

## Interpreting what you see

:::beginner
- A value that comes from `argv`, `ReadFile`, `recv`, `GetWindowTextA` or `fgets` is **input**. Follow it.
- A value from `.data` or `.rdata` is **fixed**. It may be the expected answer.
:::

:::intermediate
| Pattern | Interpretation |
|---|---|
| input byte transformed, compared with a table byte in a loop | per-character check: invert the transformation |
| `call _atoi` on input, then `cmp eax, const` | numeric code: the constant is (or leads to) the answer |
| `call sub_x` with two string pointers, then `test eax, eax` | `strcmp`-like: find the second string |
| `GetProcAddress` result stored to a global, global called later | dynamic API resolution: name the global after the API |
| `mov eax, [ecx]` / `call [eax+n]` | virtual call: find the vtable |
:::

:::advanced
- When the expected value is built at runtime (stack string, decoded buffer), compute it statically if the routine is short. If it is long or uses many API results, read it at a breakpoint instead. Spend effort where it pays off.
- Data that flows into `CreateProcessA`, `ShellExecuteA`, `WinExec`, `URLDownloadToFileA` or `InternetOpenUrlA` is always worth fully resolving: it is exactly what the report needs.
:::

## Common mistakes

:::mistake The first push is lpFileName
For a stdcall API the **last** push before the call is the first parameter. For CreateFileW that is `lpFileName`.
:::

- Trusting the initial value of a global without checking its write xrefs.
- Forgetting that a called function may change a local whose address was passed to it.
- Assuming EAX, ECX or EDX still hold your value after a call.
- Applying the transformation instead of its inverse when solving a check.
- Giving up on an indirect call. If static reading cannot resolve it, a single breakpoint will.

## How it connects

- **Calling conventions**: how values cross from caller to callee and back.
- **Control-flow graphs**: which paths a value travels.
- **Arithmetic and logic**: the transformations you invert.
- **Debugging workflow**: confirming values with breakpoints.
- **Persistence concepts** and **behavioral evidence**: what the API arguments you resolve mean for the report.

## You should now be able to

- Track register and stack variable values through a block of code.
- Use xrefs to find every read and write of a global and decide its value at a given point.
- Identify what a function returns on each path and how the caller uses it.
- Resolve an indirect call through a global, a register or a vtable.
- Tell code from data and fix the disassembler's guess.
- Read the arguments of CreateFileW, RegOpenKeyExA and RegSetValueExA from the pushes.
- Solve a character-by-character password check by inverting its transformation.
