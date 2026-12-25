// Guided debugger scenarios: small harmless training programs written in the
// supported asm subset, with simulated imports, and tasks checked automatically.
import type { Instr } from "../../engine/x86";
import { apiImpls } from "./apis";
import { answerIsNumber, h8 } from "./fmt";
import { build, Session, type DebugEvent } from "./session";

export interface TaskQuestion {
  kind: "text" | "choice";
  label: string;
  options?: string[];
  accept: (answer: string, s: Session) => boolean;
}

export interface ScenarioTask {
  id: string;
  text: string;
  hint: string;
  /** completes when this returns true after any action (state based) */
  check?: (s: Session) => boolean;
  question?: TaskQuestion;
  /** short feedback after completion */
  done?: string;
  /** "Show me": performs the action, or returns the answer of a question task */
  solve?: (s: Session) => void | string;
}

export interface Scenario {
  id: string;
  title: string;
  /** module name shown in the debugger */
  module: string;
  objective: string;
  source: string;
  imports: string[];
  tasks: ScenarioTask[];
  /** what the learner should take away */
  summary: string;
}

// ------------------------------------------------------------ program helpers
export function labelAddr(s: Session, name: string): number {
  const a = s.program.labels.get(name);
  if (a === undefined) throw new Error(`no label ${name}`);
  return a;
}
export function findInstr(s: Session, pred: (i: Instr) => boolean, nth = 0): Instr {
  const all = s.program.instructions.filter(pred);
  if (!all[nth]) throw new Error("instruction not found");
  return all[nth];
}
/** The nth call to an imported API or to a label. */
export function callTo(s: Session, name: string, nth = 0): Instr {
  return findInstr(
    s,
    (i) => i.op === "call" && i.operands.some((o) => (o.kind === "import" && o.name === name) || (o.kind === "target" && o.label === name)),
    nth,
  );
}
export const after = (i: Instr): number => i.addr + i.size;
const textIs = (t: string) => (i: Instr) => i.text.replace(/\s+/g, " ") === t;
const norm = (t: string) => t.trim().replace(/^["']|["']$/g, "");

/** True when the dump pane shows the address (it shows 8 rows of 16 bytes from dumpAddr rounded down). */
export function dumpShows(s: Session, addr: number): boolean {
  const base = s.dumpAddr & ~0xf;
  return addr >= base && addr < base + 0x80;
}

// ------------------------------------------------------------ scenarios

const PASSWORD: Scenario = {
  id: "password",
  title: "Find the password at the compare",
  module: "trainer01.exe",
  objective: "This training program builds its real access code at run time and compares it with what the user typed. Stop before strcmp and read both arguments from the stack.",
  imports: ["printf", "strcmp", "puts"],
  source: `; trainer01.exe (training program): checks an access code
main:
  push ebp
  mov ebp, esp
  sub esp, 16
  push prompt
  call printf
  add esp, 4
  ; the real code is built on the stack, so it is not one plain string in the file
  mov dword ptr [ebp-16], 'Blue'
  mov dword ptr [ebp-12], '-Fal'
  mov dword ptr [ebp-8], 'con7'
  mov dword ptr [ebp-4], 0
  lea eax, [ebp-16]
  push eax              ; argument 2: the real code
  push typed            ; argument 1: what the user typed
  call strcmp
  add esp, 8
  test eax, eax
  jnz wrong
  push msg_ok
  call puts
  add esp, 4
  jmp finish
wrong:
  push msg_bad
  call puts
  add esp, 4
finish:
  xor eax, eax
  mov esp, ebp
  pop ebp
  ret
section .data
prompt  db "Access code: ", 0
typed   db "hello123", 0
msg_ok  db "Access granted.", 0
msg_bad db "Wrong code.", 0`,
  tasks: [
    {
      id: "bp",
      text: "Find the call to strcmp and set a breakpoint on it.",
      hint: "Click the dot in the left column of the call strcmp line, or select the line and press F2.",
      check: (s) => s.bpActive(callTo(s, "strcmp").addr),
      done: "Breakpoint set. The program will stop before strcmp runs.",
    },
    {
      id: "run",
      text: "Run the program (F9) until it stops at your breakpoint.",
      hint: "Press Run or F9. The log shows what the program printed so far.",
      check: (s) => s.eip === callTo(s, "strcmp").addr && !s.m.halted,
      done: "Stopped on the call. Both arguments are already on the stack.",
    },
    {
      id: "follow",
      text: "In cdecl, [esp] is argument 1 and [esp+4] is argument 2. Follow argument 2 in the dump.",
      hint: "In the Stack pane, click the value in the second row (at ESP+4). It is an address on the stack.",
      check: (s) => s.eip === callTo(s, "strcmp").addr && dumpShows(s, s.m.read32(s.m.regs.esp + 4)),
      done: "The dump shows the bytes at that address. The ASCII column shows the text.",
    },
    {
      id: "answer",
      text: "What is the real access code?",
      hint: "Read the ASCII column of the dump from argument 2 until the 00 byte. Argument 1 is only the typed text (hello123).",
      question: { kind: "text", label: "Access code", accept: (a) => norm(a) === "Blue-Falcon7" },
      done: "Correct: Blue-Falcon7. You found it without reading any code that builds it.",
    },
    {
      id: "over",
      text: "Step over the call (F8) so strcmp runs.",
      hint: "Press Step over or F8 while EIP is on the call.",
      check: (s) => s.eip === after(callTo(s, "strcmp")),
    },
    {
      id: "ret",
      text: "strcmp returns its result in EAX: 0 means equal. What value is in EAX now?",
      hint: "Read EAX in the Registers pane (hex or decimal are both fine).",
      question: { kind: "text", label: "EAX", accept: (a) => answerIsNumber(a, 1) },
      done: "EAX = 1: the strings differ, so the test eax, eax / jnz wrong path will run.",
    },
  ],
  summary: "Break on the compare, read the arguments from the stack, follow them in the dump. This works no matter how the secret is hidden in the file, because the comparison needs the real value in memory.",
};

const ARGS: Scenario = {
  id: "args-return",
  title: "Read a function's arguments and return value",
  module: "calc_demo.exe",
  objective: "Watch a cdecl call: the caller pushes two arguments, the function reads them, returns a value in EAX, and the caller cleans the stack.",
  imports: ["printf"],
  source: `; calc_demo.exe (training program)
main:
  push 5              ; argument 2
  push 7              ; argument 1 (pushed last)
  call add_scaled     ; int add_scaled(int a, int b)
  add esp, 8          ; cdecl: the caller removes the arguments
  mov [answer], eax
  push eax
  push fmt
  call printf
  add esp, 8
  ret
add_scaled:           ; return (a + b) * 3
  push ebp
  mov ebp, esp
  mov eax, [ebp+8]    ; a
  add eax, [ebp+12]   ; + b
  imul eax, eax, 3    ; * 3
  pop ebp
  ret
section .data
fmt    db "Result: %d", 0
answer dd 0`,
  tasks: [
    {
      id: "to-call",
      text: "Step (F8) until EIP is on the call to add_scaled.",
      hint: "Each F8 runs one line. The current line has the arrow.",
      check: (s) => s.eip === callTo(s, "add_scaled").addr,
    },
    {
      id: "into",
      text: "Step into the call (F7).",
      hint: "F7 follows the call into the function. F8 would run it completely.",
      check: (s) => s.eip === labelAddr(s, "add_scaled"),
      done: "You are on the first instruction of add_scaled.",
    },
    {
      id: "retaddr",
      text: "call pushed the return address. What is at [esp]?",
      hint: "The top row of the Stack pane, marked ESP. Its comment says return to ...",
      question: { kind: "text", label: "Return address (hex)", accept: (a, s) => answerIsNumber(a, after(callTo(s, "add_scaled"))) },
      done: "Right: the address of the instruction after the call (add esp, 8).",
    },
    {
      id: "arg1",
      text: "What is argument 1 at [esp+4]?",
      hint: "Second row of the Stack pane. It was pushed last, so it is closest to the return address.",
      question: { kind: "text", label: "Argument 1", accept: (a) => answerIsNumber(a, 7) },
    },
    {
      id: "till-ret",
      text: "Execute till return (Ctrl+F9). The debugger stops on the function's ret.",
      hint: "Ctrl+F9 runs the rest of the function and stops on the ret, before it runs.",
      check: (s) => {
        const c = s.current;
        return !!c && c.op === "ret" && c.addr > labelAddr(s, "add_scaled");
      },
    },
    {
      id: "eax",
      text: "What does the function return in EAX?",
      hint: "Read EAX. Decimal or hex are both fine.",
      question: { kind: "text", label: "Return value", accept: (a) => answerIsNumber(a, 36) },
      done: "(7 + 5) * 3 = 36 = 0x24.",
    },
    {
      id: "back",
      text: "Step over (F8) once to return to main.",
      hint: "ret pops the return address into EIP.",
      check: (s) => s.eip === after(callTo(s, "add_scaled")),
      done: "Back in main. The next line, add esp, 8, removes the two arguments (cdecl).",
    },
  ],
  summary: "At the first instruction of a function: [esp] = return address, [esp+4] = argument 1, [esp+8] = argument 2. After the function: EAX = return value.",
};

const XOR: Scenario = {
  id: "xor-decode",
  title: "Watch a loop decode a hidden string",
  module: "unpack_note.exe",
  objective: "This program decodes an XOR-encoded note into a buffer and never prints it. Let the loop finish, then read the decoded text in memory.",
  imports: ["strlen"],
  source: `; unpack_note.exe (training program): decodes a note, never prints it
main:
  mov esi, encoded
  mov edi, buffer
  xor ecx, ecx
decode:
  mov al, [esi+ecx]
  xor al, 0x5A          ; the key
  mov [edi+ecx], al
  inc ecx
  cmp ecx, 21
  jb decode
  mov byte ptr [edi+ecx], 0
  push edi
  call strlen
  add esp, 4
  xor eax, eax          ; the note is only used inside the program
  ret
section .data
encoded db 0x17, 0x13, 0x12, 0x21, 0x22, 0x6A, 0x28, 0x05, 0x36, 0x6A, 0x6A, 0x2A, 0x05, 0x3E, 0x69, 0x39, 0x6A, 0x3E, 0x69, 0x3E, 0x27
buffer  times 32 db 0`,
  tasks: [
    {
      id: "follow",
      text: "Show the buffer in the dump.",
      hint: "Type buffer in the dump's Go to box and press Enter. (Labels, registers and hex addresses all work.)",
      check: (s) => dumpShows(s, labelAddr(s, "buffer")),
      done: "The buffer is all zeros now. Watch it while the loop runs.",
    },
    {
      id: "bp",
      text: "Set a breakpoint on the first instruction after the loop: mov byte ptr [edi+ecx], 0.",
      hint: "Select that line and press F2, or click its dot. You could also use F4 (run to cursor) on it.",
      check: (s) => s.bpActive(findInstr(s, (i) => i.op === "mov" && i.text.startsWith("mov byte ptr [edi+ecx]")).addr),
    },
    {
      id: "run",
      text: "Run (F9). Step a few times first if you want to see single bytes appear.",
      hint: "The loop runs 21 times. Each round writes one decoded byte.",
      check: (s) => s.eip === findInstr(s, (i) => i.op === "mov" && i.text.startsWith("mov byte ptr [edi+ecx]")).addr,
      done: "The loop is finished. The ASCII column of the dump shows the note.",
    },
    {
      id: "flag",
      text: "What is the decoded note?",
      hint: "Read the ASCII column of the dump at buffer. It starts with MIH{.",
      question: { kind: "text", label: "Decoded note", accept: (a) => norm(a) === "MIH{x0r_l00p_d3c0d3d}" },
      done: "Correct. Letting the program decode its own data is often faster than writing a decoder.",
    },
  ],
  summary: "Encoded data in a file looks like noise. Let the decoding loop run, stop after it, and read the result in memory. A hardware breakpoint on write (Breakpoints pane) stops at the first byte written.",
};

const FLIP: Scenario = {
  id: "flip-branch",
  title: "Flip ZF to take the other branch",
  module: "licence_check.exe",
  objective: "The key check fails. Change the flag that the jump reads so that the success path runs, and see why that does not give you the real secret.",
  imports: ["strcmp", "MessageBoxA"],
  source: `; licence_check.exe (training program)
main:
  push typed_key
  call check_key        ; returns 1 for the right key, 0 for a wrong key
  add esp, 4
  test eax, eax         ; ZF = 1 when EAX is 0
  jz bad_key            ; wrong key: jump to bad_key
  ; success path: decode the secret with the first letter of the typed key
  movzx edx, byte ptr [typed_key]
  mov esi, secret
  mov ecx, 24
decode:
  xor byte ptr [esi+ecx-1], dl
  loop decode
  push 0
  push caption
  push secret
  push 0
  call MessageBoxA      ; stdcall: no add esp afterwards
  ret
bad_key:
  push 0
  push caption
  push msg_bad
  push 0
  call MessageBoxA
  ret
check_key:
  push real_key
  push dword ptr [esp+8]
  call strcmp
  add esp, 8
  test eax, eax
  sete al               ; AL = 1 when equal
  movzx eax, al
  ret
section .data
typed_key db "Q9-DELTA", 0
real_key  db "K7-ALPHA", 0
caption   db "Licence", 0
msg_bad   db "Invalid licence key.", 0
secret    db 0x18, 0x2E, 0x28, 0x39, 0x2E, 0x3F, 0x71, 0x6B, 0x06, 0x02, 0x03, 0x30, 0x20, 0x78, 0x32, 0x14, 0x26, 0x7F, 0x3F, 0x3F, 0x78, 0x39, 0x38, 0x36, 0`,
  tasks: [
    {
      id: "bp",
      text: "Set a breakpoint on the jz bad_key after the check.",
      hint: "Select the jz line and press F2.",
      check: (s) => s.bpActive(findInstr(s, (i) => i.mnemonic === "jz").addr),
    },
    {
      id: "run",
      text: "Run (F9) to the breakpoint. Read the comment on the jz: is the jump taken?",
      hint: "EAX is 0 (wrong key), so test eax, eax set ZF = 1 and jz will jump.",
      check: (s) => s.eip === findInstr(s, (i) => i.mnemonic === "jz").addr,
    },
    {
      id: "flip",
      text: "Double click ZF to change it to 0, so jz does not jump. (Setting EIP to the next line works too.)",
      hint: "Double click ZF in the Flags row, or focus it and press Enter. The jump comment updates.",
      check: (s) => {
        const jz = findInstr(s, (i) => i.mnemonic === "jz");
        return (s.eip === jz.addr && s.m.flags.ZF === 0) || s.eip === after(jz);
      },
    },
    {
      id: "step",
      text: "Step (F7). EIP goes to the success path instead of bad_key.",
      hint: "After the flip, F7 runs the jz without jumping.",
      check: (s) => s.eip === after(findInstr(s, (i) => i.mnemonic === "jz")),
    },
    {
      id: "finish",
      text: "Run (F9) to the end and read the message box text in the log.",
      hint: "The log pane shows the simulated message box.",
      check: (s) => s.m.halted && s.log.some((l) => l.kind === "out" && l.text.includes("Licence") && !l.text.includes("Invalid")),
    },
    {
      id: "why",
      text: "The success message is garbage. Why?",
      hint: "Look at the decode loop: which byte does it use as the key?",
      question: {
        kind: "choice",
        label: "Why is the secret unreadable?",
        options: [
          "The debugger corrupted memory when you changed ZF.",
          "The secret is decoded with the key you typed. Flipping ZF skipped the check but did not give the program the right key.",
          "MessageBoxA cannot show text in a simulator.",
        ],
        accept: (a) => a === "1",
      },
      done: "Right. Patching a branch shows the success path, but data that depends on the real key stays locked. Find the real key instead (here: the second argument of strcmp).",
    },
  ],
  summary: "Changing ZF or EIP is a quick test of what a branch protects. It changes the path, not the data: anything derived from the real secret still needs the real secret.",
};

const STEPS: Scenario = {
  id: "step-over-into",
  title: "Step over, step into, execute till return",
  module: "checksum_tool.exe",
  objective: "Use F8 to run a whole function in one go, F7 to go inside it, and Ctrl+F9 then F8 to leave it.",
  imports: ["GetTickCount", "strlen"],
  source: `; checksum_tool.exe (training program)
main:
  call GetTickCount     ; a simulated API: F7 and F8 both run it in one step here
  mov ebx, eax
  push name
  call checksum         ; our own function
  add esp, 4
  mov [sum], eax
  ret
checksum:               ; adds up the bytes of a string
  push ebp
  mov ebp, esp
  push esi
  mov esi, [ebp+8]
  push esi
  call strlen
  add esp, 4
  mov ecx, eax          ; ECX = length = loop counter
  xor eax, eax
sum_loop:
  movzx edx, byte ptr [esi+ecx-1]
  add eax, edx
  loop sum_loop
  pop esi
  pop ebp
  ret
section .data
name db "notes_sync", 0
sum  dd 0`,
  tasks: [
    {
      id: "over",
      text: "Step (F8) to the call checksum, then press F8 on it: the whole function runs at once.",
      hint: "F8 on a call stops on the next line of main.",
      check: (s) => s.lastAction?.kind === "over" && s.lastAction.fromEip === callTo(s, "checksum").addr && s.eip === after(callTo(s, "checksum")),
    },
    {
      id: "value",
      text: "What is EAX now? It is the checksum the function returned.",
      hint: "Read EAX. Hex or decimal.",
      question: { kind: "text", label: "EAX", accept: (a) => answerIsNumber(a, 1093) },
      done: "1093 = 0x445: the sum of the bytes of notes_sync.",
    },
    {
      id: "into",
      text: "Now press Restart (your breakpoints stay), step (F8) to the call checksum again, and this time press F7 on it to step into checksum.",
      hint: "Restart puts EIP back on the first line. F8 twice brings you to call checksum. Then F7 enters the function.",
      check: (s) => s.eip === labelAddr(s, "checksum"),
    },
    {
      id: "out",
      text: "This function is not interesting any more. Press Ctrl+F9 (execute till return).",
      hint: "The debugger runs the rest of checksum, including its loop, and stops on its ret.",
      check: (s) => {
        const c = s.current;
        return !!c && c.op === "ret" && c.addr > labelAddr(s, "checksum") && s.m.callStack.length === 1;
      },
    },
    {
      id: "leave",
      text: "Press F8 once to return to main.",
      hint: "One step runs the ret.",
      check: (s) => s.eip === after(callTo(s, "checksum")) && s.m.callStack.length === 0,
      done: "Ctrl+F9 then F8 is the quick way out of a function.",
    },
  ],
  summary: "F7 enters calls, F8 runs them completely, Ctrl+F9 stops on the ret of the current function, then one F8 returns to the caller.",
};

const FRAME: Scenario = {
  id: "stack-frame",
  title: "Walk a stack frame",
  module: "frame_demo.exe",
  objective: "See the prologue build a frame, find the arguments at [ebp+8] and [ebp+12], the locals at [ebp-4] and [ebp-8], and the epilogue undo it.",
  imports: [],
  source: `; frame_demo.exe (training program)
main:
  push 0x30             ; argument 2
  push 0x12             ; argument 1
  call mix
  add esp, 8
  ret
mix:
  push ebp              ; prologue 1: save the caller's EBP
  mov ebp, esp          ; prologue 2: EBP = base of this frame
  sub esp, 8            ; room for two locals
  mov eax, [ebp+8]      ; argument 1
  mov [ebp-4], eax      ; local 1 = argument 1
  mov ecx, [ebp+12]     ; argument 2
  shl ecx, 1
  mov [ebp-8], ecx      ; local 2 = argument 2 * 2
  add eax, ecx          ; return value
  mov esp, ebp          ; epilogue: free the locals
  pop ebp               ; restore the caller's EBP
  ret`,
  tasks: [
    {
      id: "into",
      text: "Step into mix (F8 to the call, then F7).",
      hint: "F7 on call mix.",
      check: (s) => s.eip === labelAddr(s, "mix"),
    },
    {
      id: "prologue",
      text: "Step twice (F7) to run push ebp and mov ebp, esp.",
      hint: "Stop when the arrow is on sub esp, 8.",
      check: (s) => s.eip === findInstr(s, textIs("sub esp, 0x8")).addr,
    },
    {
      id: "ebp",
      text: "What address is in EBP now?",
      hint: "Read EBP in the Registers pane.",
      question: { kind: "text", label: "EBP (hex)", accept: (a) => answerIsNumber(a, 0x0019ff70) },
      done: "EBP = 0x0019FF70. [ebp] holds the saved EBP, [ebp+4] the return address.",
    },
    {
      id: "arg",
      text: "What value is at [ebp+8] (argument 1)?",
      hint: "In the Stack pane find the row at EBP + 8 (two rows below the EBP row).",
      question: { kind: "text", label: "[ebp+8]", accept: (a) => answerIsNumber(a, 0x12) },
    },
    {
      id: "locals",
      text: "Step until the arrow is on add eax, ecx. Both locals are written now.",
      hint: "F7 a few times. Watch the rows above EBP fill in (locals are below EBP in memory).",
      check: (s) => s.eip === findInstr(s, textIs("add eax, ecx")).addr,
    },
    {
      id: "local2",
      text: "What value is in local 2 at [ebp-8]?",
      hint: "It is the row at EBP - 8, two rows above the EBP row in the Stack pane.",
      question: { kind: "text", label: "[ebp-8]", accept: (a) => answerIsNumber(a, 0x60) },
      done: "0x30 * 2 = 0x60.",
    },
    {
      id: "out",
      text: "Ctrl+F9, then F8 to leave the function. ESP and EBP are back to the caller's values.",
      hint: "The epilogue (mov esp, ebp / pop ebp) runs before the ret.",
      check: (s) => s.eip === after(callTo(s, "mix")),
    },
  ],
  summary: "With an EBP frame: [ebp] saved EBP, [ebp+4] return address, [ebp+8] first argument, [ebp-4] first local. The epilogue restores ESP and EBP before ret.",
};

const CRASH: Scenario = {
  id: "crash",
  title: "A crash: access violation at address 0",
  module: "list_walk.exe",
  objective: "This program walks a linked list and crashes. See how a debugger reports the faulting instruction, then go back one step to find the cause.",
  imports: [],
  source: `; list_walk.exe (training program): adds the values of a linked list
main:
  mov esi, node1
  xor eax, eax
walk:
  add eax, [esi]        ; node.value
  mov esi, [esi+4]      ; node = node.next
  mov edx, [esi]        ; bug: reads the next node before checking for NULL
  test esi, esi
  jnz walk
  ret
section .data
node1 dd 10, node2      ; value, next
node2 dd 20, node3
node3 dd 30, 0          ; next = NULL: the end of the list`,
  tasks: [
    {
      id: "run",
      text: "Run (F9) and let it crash.",
      hint: "Press Run or F9.",
      check: (s) => s.m.halted && s.m.haltReason === "fault",
      done: "The CPU raised an exception. A real debugger stops here with EIP on the faulting instruction.",
    },
    {
      id: "where",
      text: "What is the address of the instruction that faulted?",
      hint: "The arrow in the disassembly, and EIP in the Registers pane.",
      question: { kind: "text", label: "Address (hex)", accept: (a, s) => answerIsNumber(a, findInstr(s, textIs("mov edx, dword ptr [esi]")).addr) },
    },
    {
      id: "addr",
      text: "Which address did it try to read?",
      hint: "The log and the explanation say: access violation reading ...",
      question: { kind: "text", label: "Address", accept: (a) => answerIsNumber(a, 0) },
    },
    {
      id: "reg",
      text: "Which register held NULL (0)?",
      hint: "The faulting instruction reads [esi].",
      question: { kind: "choice", label: "Register", options: ["EAX", "ESI", "EDX"], accept: (a) => a === "1" },
    },
    {
      id: "back",
      text: "Press Back once. You are one step before the crash, and the program is alive again.",
      hint: "Back is a teaching extra: real debuggers cannot undo, so analysts restart and break earlier.",
      check: (s) => !s.m.halted && s.eip === findInstr(s, textIs("mov edx, dword ptr [esi]")).addr,
      done: "mov esi, [esi+4] loaded 0 from node3.next. The fix is to test ESI before reading [esi].",
    },
  ],
  summary: "On a crash, read: the exception type, the faulting instruction (EIP), and the address it touched. Then find which register held the bad value and where it came from.",
};

export const DEBUGGER_SCENARIOS: Scenario[] = [PASSWORD, ARGS, XOR, FLIP, STEPS, FRAME, CRASH];

// ------------------------------------------------------------ "Show me" solvers (also used by the tests)
const bpOn = (s: Session, addr: number) => {
  if (!s.bpActive(addr)) s.toggleBp(addr);
};
const hexAns = (v: number) => h8(v);
const jzOf = (s: Session) => findInstr(s, (i) => i.mnemonic === "jz");
const SOLVERS: Record<string, Record<string, (s: Session) => void | string>> = {
  password: {
    bp: (s) => bpOn(s, callTo(s, "strcmp").addr),
    run: (s) => void s.runTo(callTo(s, "strcmp").addr),
    follow: (s) => s.gotoDump(s.m.read32(s.m.regs.esp + 4)),
    answer: () => "Blue-Falcon7",
    over: (s) => void s.stepOver(),
    ret: () => "1",
  },
  "args-return": {
    "to-call": (s) => void s.runTo(callTo(s, "add_scaled").addr),
    into: (s) => void s.stepInto(),
    retaddr: (s) => hexAns(after(callTo(s, "add_scaled"))),
    arg1: () => "7",
    "till-ret": (s) => void s.stepOut(),
    eax: () => "36",
    back: (s) => void s.stepOver(),
  },
  "xor-decode": {
    follow: (s) => s.gotoDump(labelAddr(s, "buffer")),
    bp: (s) => bpOn(s, findInstr(s, (i) => i.op === "mov" && i.text.startsWith("mov byte ptr [edi+ecx]")).addr),
    run: (s) => void s.runTo(findInstr(s, (i) => i.op === "mov" && i.text.startsWith("mov byte ptr [edi+ecx]")).addr),
    flag: () => "MIH{x0r_l00p_d3c0d3d}",
  },
  "flip-branch": {
    bp: (s) => bpOn(s, jzOf(s).addr),
    run: (s) => void s.runTo(jzOf(s).addr),
    flip: (s) => s.setFlag("ZF", 0),
    step: (s) => void s.stepInto(),
    finish: (s) => void s.run(),
    why: () => "1",
  },
  "step-over-into": {
    over: (s) => {
      s.runTo(callTo(s, "checksum").addr);
      s.stepOver();
    },
    value: () => "1093",
    into: (s) => {
      s.restart();
      s.runTo(callTo(s, "checksum").addr);
      s.stepInto();
    },
    out: (s) => void s.stepOut(),
    leave: (s) => void s.stepOver(),
  },
  "stack-frame": {
    into: (s) => {
      s.runTo(callTo(s, "mix").addr);
      s.stepInto();
    },
    prologue: (s) => void s.runTo(findInstr(s, textIs("sub esp, 0x8")).addr),
    ebp: () => "0x0019FF70",
    arg: () => "0x12",
    locals: (s) => void s.runTo(findInstr(s, textIs("add eax, ecx")).addr),
    local2: () => "0x60",
    out: (s) => {
      s.stepOut();
      s.stepOver();
    },
  },
  crash: {
    run: (s) => void s.run(),
    where: (s) => hexAns(findInstr(s, textIs("mov edx, dword ptr [esi]")).addr),
    addr: () => "0x00000000",
    reg: () => "1",
    back: (s) => void s.back(),
  },
};
for (const sc of DEBUGGER_SCENARIOS) for (const t of sc.tasks) t.solve = SOLVERS[sc.id]?.[t.id];

// ------------------------------------------------------------ controller

export function createScenarioSession(sc: Scenario): Session {
  const b = build(sc.source, sc.imports);
  if (!b.program) throw new Error(`scenario ${sc.id}: line ${b.error.line}: ${b.error.message}`);
  return new Session(b.program, { imports: apiImpls(sc.imports), limit: 5000, module: sc.module });
}

/** Tracks task progress for one scenario and checks tasks after every session event. */
export class ScenarioRun {
  readonly sc: Scenario;
  readonly s: Session;
  index = 0;
  feedback: { taskId: string; ok: boolean; text: string } | null = null;
  private emitFn: (e: DebugEvent) => void;
  private off: () => void;

  constructor(sc: Scenario, s: Session, emit: (e: DebugEvent) => void = () => {}, attach = true) {
    this.sc = sc;
    this.s = s;
    this.emitFn = emit;
    this.off = attach ? s.on(() => this.evaluate()) : () => {};
  }
  /** Re-check tasks after every session event; returns the unsubscribe function (for React effects). */
  attach(): () => void {
    return this.s.on(() => this.evaluate());
  }
  setEmit(fn: (e: DebugEvent) => void): void {
    this.emitFn = fn;
  }
  dispose(): void {
    this.off();
  }
  get task(): ScenarioTask | undefined {
    return this.sc.tasks[this.index];
  }
  get complete(): boolean {
    return this.index >= this.sc.tasks.length;
  }
  private advance(): void {
    const t = this.task;
    if (!t) return;
    this.feedback = { taskId: t.id, ok: true, text: t.done ?? "Done." };
    this.index++;
    this.emitFn({ type: "task-complete", detail: { scenario: this.sc.id, task: t.id, index: this.index - 1 } });
    if (this.complete) this.emitFn({ type: "scenario-complete", detail: { scenario: this.sc.id } });
  }
  /** Check the current (state-based) task; chains if the next one is already satisfied. */
  evaluate(): void {
    for (let guard = 0; guard < 20; guard++) {
      const t = this.task;
      if (!t || !t.check) break;
      let ok = false;
      try {
        ok = t.check(this.s);
      } catch {
        ok = false;
      }
      if (!ok) break;
      this.advance();
    }
    this.s.touch();
  }
  /** Submit an answer for the current question task. For choice questions pass the option index as a string. */
  answer(text: string): boolean {
    const t = this.task;
    if (!t || !t.question) return false;
    const ok = t.question.accept(text, this.s);
    if (ok) {
      this.advance();
      this.evaluate();
    } else {
      this.feedback = { taskId: t.id, ok: false, text: "Not quite. " + t.hint };
      this.s.touch();
    }
    this.emitFn({ type: "answer", detail: { task: t.id, correct: ok } });
    return ok;
  }
  /** "Show me": do the current task for the learner (or fill in the answer). */
  showMe(): boolean {
    const t = this.task;
    if (!t || !t.solve) return false;
    const r = t.solve(this.s);
    if (typeof r === "string") return this.answer(r);
    this.evaluate();
    return true;
  }
  /** The answer a question task expects (for the reveal button). */
  revealAnswer(): string | undefined {
    const t = this.task;
    if (!t || !t.question || !t.solve) return undefined;
    const r = t.solve(this.s);
    return typeof r === "string" ? r : undefined;
  }
  /** Explain where the program is, for the guide. */
  where(): string {
    return `EIP = ${h8(this.s.eip)}`;
  }
}
