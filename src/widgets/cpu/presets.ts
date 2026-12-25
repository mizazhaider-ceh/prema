// Preset programs for the cpu-sim widget, from simple to advanced. All original.
// `expect` is the final state the explanations promise; tests check every value.
import type { FlagName, Registers } from "../../engine/x86";

export interface CpuPreset {
  id: string;
  title: string;
  /** what this program teaches, one or two plain sentences */
  goal: string;
  /** a suggestion for an experiment */
  tryThis: string;
  code: string;
  expect: {
    regs?: Partial<Record<keyof Registers, number>>;
    flags?: Partial<Record<FlagName, number>>;
    /** data label -> dword value */
    mem?: Record<string, number>;
    halt?: "end" | "hlt" | "ret-empty";
  };
}

export const CPU_PRESETS: CpuPreset[] = [
  {
    id: "mov-add",
    title: "1. mov and add basics",
    goal: "mov copies a value into a register. add and sub change it. The destination is always on the left.",
    tryThis: "Predict EAX before each Step, then change 7 to 100 and run again.",
    code: `; mov copies, add and sub calculate. The result goes into the left operand.
mov eax, 5        ; EAX = 5
mov ebx, 7        ; EBX = 7
add eax, ebx      ; EAX = 5 + 7 = 12
sub eax, 2        ; EAX = 12 - 2 = 10
mov ecx, eax      ; copy EAX into ECX: ECX = 10
inc ecx           ; ECX = 11`,
    expect: { regs: { eax: 10, ebx: 7, ecx: 11 }, halt: "end" },
  },
  {
    id: "subregs",
    title: "2. Parts of a register: AL, AH, AX",
    goal: "AL, AH and AX are parts of EAX. Writing AL changes only the lowest byte; the other bits stay.",
    tryThis: "Click EAX in the register list to see AX, AH and AL change after each step.",
    code: `; AL = bits 0-7, AH = bits 8-15, AX = bits 0-15 of EAX
mov eax, 0x11223344
mov al, 0xFF      ; only the low byte: EAX = 0x112233FF
mov ah, 0x00      ; bits 8-15:        EAX = 0x112200FF
mov ax, 0xBEEF    ; low 16 bits:      EAX = 0x1122BEEF
mov ebx, eax
movzx ecx, bl     ; zero extend BL (0xEF): ECX = 0x000000EF
movsx edx, bl     ; sign extend BL:        EDX = 0xFFFFFFEF`,
    expect: { regs: { eax: 0x1122beef, ebx: 0x1122beef, ecx: 0xef, edx: 0xffffffef }, halt: "end" },
  },
  {
    id: "logic",
    title: "3. xor zeroing and logic",
    goal: "xor eax, eax is the usual way to set a register to 0. and keeps bits, or sets bits, xor flips bits.",
    tryThis: "Watch ZF after xor eax, eax. Then see that xor with the same key twice gives the original value back.",
    code: `mov eax, 0x12345678
xor eax, eax        ; EAX = 0 and ZF = 1 (compilers zero registers like this)
mov ebx, 0xF0F0F0F0
mov ecx, 0x0FF00FF0
and ebx, ecx        ; keep bits set in both: EBX = 0x00F000F0
or  ebx, 0x0F       ; set the low 4 bits:    EBX = 0x00F000FF
mov edx, 0x5A
xor edx, 0x6B       ; encode with key 0x6B:  EDX = 0x31
xor edx, 0x6B       ; same key again decodes: EDX = 0x5A
not ecx             ; flip every bit:        ECX = 0xF00FF00F`,
    expect: { regs: { eax: 0, ebx: 0x00f000ff, ecx: 0xf00ff00f, edx: 0x5a }, halt: "end" },
  },
  {
    id: "shifts",
    title: "4. Shifts and rotates",
    goal: "shl multiplies by a power of two, shr divides unsigned values, sar divides signed values and keeps the sign. Rotates move bits around in a circle.",
    tryThis: "Compare ECX (sar) and EDX (shr): both started as -16.",
    code: `mov eax, 1
shl eax, 4          ; 1 * 2^4: EAX = 16
mov ebx, 0x80
shr ebx, 3          ; 0x80 / 8: EBX = 0x10
mov ecx, -16        ; ECX = 0xFFFFFFF0
sar ecx, 2          ; signed / 4 = -4: ECX = 0xFFFFFFFC
mov edx, -16
shr edx, 2          ; fills with 0 bits: EDX = 0x3FFFFFFC
mov esi, 0x80000001
rol esi, 1          ; the top bit comes back in at the bottom: ESI = 3, CF = 1
ror esi, 4          ; the low bits go to the top: ESI = 0x30000000`,
    expect: { regs: { eax: 16, ebx: 0x10, ecx: 0xfffffffc, edx: 0x3ffffffc, esi: 0x30000000 }, halt: "end" },
  },
  {
    id: "cmp-flags",
    title: "5. cmp and the flags",
    goal: "cmp a, b calculates a - b, throws the result away and keeps only the flags. Jumps read those flags.",
    tryThis: "Before each cmp, predict ZF, CF, SF and OF. The last cmp shows signed overflow.",
    code: `mov eax, 5
cmp eax, 5          ; 5 - 5 = 0:  ZF = 1, CF = 0
cmp eax, 7          ; 5 - 7 < 0:  ZF = 0, CF = 1 (borrow), SF = 1
cmp eax, 3          ; 5 - 3 = 2:  ZF = 0, CF = 0, SF = 0
mov ebx, 0x7FFFFFFF ; the biggest positive signed number
cmp ebx, -1         ; 0x7FFFFFFF - (-1) does not fit: OF = 1, SF = 1, CF = 1`,
    expect: { regs: { eax: 5, ebx: 0x7fffffff }, flags: { ZF: 0, CF: 1, SF: 1, OF: 1 }, halt: "end" },
  },
  {
    id: "signed-unsigned",
    title: "6. Signed and unsigned jumps",
    goal: "The same bits can be a huge unsigned number or a small negative one. ja and jb read them unsigned, jg and jl read them signed.",
    tryThis: "-1 is 0xFFFFFFFF. Check which jump is taken, then change -1 to 0 and run again.",
    code: `mov eax, -1           ; 0xFFFFFFFF
mov ebx, 1
xor ecx, ecx
xor edx, edx
cmp eax, ebx
ja unsigned_bigger    ; unsigned: 0xFFFFFFFF > 1, so this jumps
jmp check_signed
unsigned_bigger:
mov ecx, 1            ; ECX = 1 means ja was taken
check_signed:
cmp eax, ebx
jg signed_bigger      ; signed: -1 > 1 is false, so no jump
mov edx, 2            ; EDX = 2 means jg was not taken
jmp done
signed_bigger:
mov edx, 1
done:
nop`,
    expect: { regs: { ecx: 1, edx: 2 }, halt: "end" },
  },
  {
    id: "loop-ecx",
    title: "7. A counting loop with ECX",
    goal: "loop decreases ECX and jumps back while ECX is not 0. Here it adds 5 + 4 + 3 + 2 + 1.",
    tryThis: "Watch ECX count down. How many times does add run? Change 5 to 10.",
    code: `mov ecx, 5        ; the loop counter
xor eax, eax      ; sum = 0
again:
add eax, ecx      ; sum = sum + ECX
loop again        ; ECX = ECX - 1, jump to again while ECX is not 0
                  ; after the loop: EAX = 15, ECX = 0`,
    expect: { regs: { eax: 15, ecx: 0 }, halt: "end" },
  },
  {
    id: "array-sum",
    title: "8. Array sum with [esi+ecx*4]",
    goal: "An array of dwords: element i is at base + i * 4. The CPU computes that address inside the [ ].",
    tryThis: "Look at the Data pane: total changes on the last step. Add a sixth number and change cmp ecx, 5.",
    code: `mov esi, nums          ; ESI = address of the array
xor ecx, ecx           ; index i = 0
xor eax, eax           ; sum = 0
next:
add eax, [esi+ecx*4]   ; each element is 4 bytes wide
inc ecx
cmp ecx, 5
jl next                ; while i < 5
mov [total], eax       ; total = 150
section .data
nums  dd 10, 20, 30, 40, 50
total dd 0`,
    expect: { regs: { eax: 150, ecx: 5 }, mem: { total: 150 }, halt: "end" },
  },
  {
    id: "strlen",
    title: "9. String length loop",
    goal: "A C string ends with a 0 byte. Counting bytes until the 0 gives its length, like strlen.",
    tryThis: "Change the text and predict the final ECX.",
    code: `mov esi, text
xor ecx, ecx
count:
cmp byte ptr [esi+ecx], 0   ; is this the 0 terminator?
je found
inc ecx
jmp count
found:
mov [len], ecx              ; "MIH{hello}" has 10 characters
section .data
text db "MIH{hello}", 0
len  dd 0`,
    expect: { regs: { ecx: 10 }, mem: { len: 10 }, halt: "end" },
  },
  {
    id: "push-pop",
    title: "10. push and pop",
    goal: "push moves ESP down by 4 and writes the value there. pop reads it back and moves ESP up. Last in, first out.",
    tryThis: "Watch ESP and the Stack pane after each push and pop.",
    code: `mov eax, 0x1111
mov ebx, 0x2222
push eax      ; ESP = ESP - 4, [ESP] = 0x1111
push ebx      ; ESP = ESP - 4, [ESP] = 0x2222
pop eax       ; last in, first out: EAX = 0x2222
pop ebx       ; EBX = 0x1111: the values swapped
              ; ESP is back where it started`,
    expect: { regs: { eax: 0x2222, ebx: 0x1111, esp: 0x0019ff80 }, halt: "end" },
  },
  {
    id: "call-ret",
    title: "11. call and ret",
    goal: "call pushes the return address (the next instruction) and jumps. ret pops it into EIP, so the program continues after the call.",
    tryThis: "Step into the call and read the return address on the stack. Compare it with the address of mov ebx, eax (Show bytes).",
    code: `mov eax, 6
call double_it      ; push the return address, jump to double_it
mov ebx, eax        ; back here: EBX = 12
call double_it
mov ecx, eax        ; ECX = 24
hlt
double_it:
add eax, eax        ; EAX = EAX * 2
ret                 ; pop the return address into EIP`,
    expect: { regs: { eax: 24, ebx: 12, ecx: 24, esp: 0x0019ff80 }, halt: "hlt" },
  },
  {
    id: "stack-frame",
    title: "12. Stack frame: prologue, [ebp+8], epilogue",
    goal: "A function saves EBP, points EBP at its frame, and then finds arguments at [ebp+8], [ebp+12] and locals at [ebp-4].",
    tryThis: "Stop after mov ebp, esp and read the stack: saved EBP, return address, then the two arguments.",
    code: `push 7              ; argument 2
push 3              ; argument 1 (pushed last, so it is closest)
call area
add esp, 8          ; cdecl: the caller removes the two arguments
mov [result], eax   ; result = 42
hlt
area:
push ebp            ; prologue: save the caller's EBP
mov ebp, esp        ; EBP points at this frame
sub esp, 4          ; room for one local variable
mov eax, [ebp+8]    ; argument 1 = 3
imul eax, [ebp+12]  ; times argument 2 = 21
mov [ebp-4], eax    ; local = 21
add eax, [ebp-4]    ; EAX = 42
mov esp, ebp        ; epilogue: free the local
pop ebp             ; restore the caller's EBP
ret
section .data
result dd 0`,
    expect: { regs: { eax: 42, ebp: 0, esp: 0x0019ff80 }, mem: { result: 42 }, halt: "hlt" },
  },
  {
    id: "cdecl-stdcall",
    title: "13. cdecl and stdcall cleanup",
    goal: "In cdecl the caller removes the arguments with add esp. In stdcall (the Windows API) the function does it with ret N.",
    tryThis: "Look at ESP right after each call returns. Which one needs the add esp, 8?",
    code: `push 2
push 40
call add_cdecl
add esp, 8          ; cdecl: the caller cleans up
mov ebx, eax        ; EBX = 42
push 5
push 37
call add_stdcall    ; stdcall: ret 8 already cleaned up
mov ecx, eax        ; ECX = 42, ESP is back at the start
hlt
add_cdecl:
mov eax, [esp+4]    ; argument 1
add eax, [esp+8]    ; + argument 2
ret
add_stdcall:
mov eax, [esp+4]
add eax, [esp+8]
ret 8               ; return and remove 8 bytes of arguments`,
    expect: { regs: { ebx: 42, ecx: 42, esp: 0x0019ff80 }, halt: "hlt" },
  },
  {
    id: "mul-div",
    title: "14. mul and div use EDX:EAX",
    goal: "mul puts a 64-bit result in EDX:EAX. div divides EDX:EAX and gives the quotient in EAX and the remainder in EDX. cdq prepares EDX for a signed idiv.",
    tryThis: "After mul, EDX is 1: the result did not fit in 32 bits. Try div with ECX = 0 to see a divide error.",
    code: `mov eax, 100000
mov ebx, 50000
mul ebx             ; EDX:EAX = 5 000 000 000 = 0x1_2A05F200
mov ecx, 7
div ecx             ; EAX = 714285714 (quotient), EDX = 2 (remainder)
mov esi, eax
mov edi, edx
mov eax, -17
cdq                 ; copy the sign of EAX into EDX: EDX = 0xFFFFFFFF
mov ecx, 5
idiv ecx            ; signed: -17 / 5 = -3 remainder -2`,
    expect: { regs: { eax: 0xfffffffd, edx: 0xfffffffe, esi: 714285714, edi: 2 }, halt: "end" },
  },
  {
    id: "lea",
    title: "15. lea: address maths without memory",
    goal: "lea computes the address inside [ ] and stores the number. It does not read memory, so compilers also use it for quick sums.",
    tryThis: "Compare lea with mov: mov eax, [ebx+ecx*4+8] would read memory at that address.",
    code: `mov ebx, 0x1000
mov ecx, 3
lea eax, [ebx+ecx*4+8]   ; EAX = 0x1000 + 12 + 8 = 0x1014
lea edx, [ecx+ecx*2]     ; EDX = ECX * 3 = 9
lea esi, [eax-0x14]      ; ESI = 0x1000`,
    expect: { regs: { eax: 0x1014, edx: 9, esi: 0x1000 }, halt: "end" },
  },
  {
    id: "password-check",
    title: "16. A password check that sets a result",
    goal: "Two strings are compared byte by byte. The first different byte jumps to wrong. result is 1 only when every byte matched.",
    tryThis: "Run it: result is 0. Change the typed text so that result becomes 1. Then step to the jne and see which flag decides.",
    code: `mov esi, typed
mov edi, secret
xor ecx, ecx
compare:
mov al, [esi+ecx]
mov bl, [edi+ecx]
cmp al, bl
jne wrong            ; a different byte: stop
test al, al          ; both bytes are 0: end of both strings
je right
inc ecx
jmp compare
wrong:
mov dword ptr [result], 0
jmp finish
right:
mov dword ptr [result], 1
finish:
nop
section .data
typed  db "mih-2026", 0
secret db "mih-2027", 0
result dd -1`,
    expect: { regs: { ecx: 7 }, mem: { result: 0 }, halt: "end" },
  },
];

export const SUPPORTED_HELP: { group: string; items: string }[] = [
  { group: "Data movement", items: "mov, movzx, movsx, lea, xchg, push, pop" },
  { group: "Arithmetic", items: "add, sub, adc, sbb, inc, dec, neg, mul, imul (1, 2 and 3 operands), div, idiv, cdq, cwd, cwde, cbw" },
  { group: "Logic and bits", items: "and, or, xor, not, test, shl, sal, shr, sar, rol, ror, rcl, rcr" },
  { group: "Compare and flags", items: "cmp, test, setcc (sete, setne, setl ...), clc, stc, cmc" },
  { group: "Jumps", items: "jmp, je/jz, jne/jnz, ja, jae, jb, jbe, jg, jge, jl, jle, js, jns, jo, jno, jp, jnp (and their aliases), jecxz, loop" },
  { group: "Functions", items: "call, ret, ret N, leave, nop, hlt, int3" },
  { group: "Registers", items: "eax ebx ecx edx esi edi ebp esp, ax bx cx dx si di bp sp, al ah bl bh cl ch dl dh" },
  { group: "Operands", items: "registers, numbers (42, -5, 0x2A, 2Ah, 101b, 'A'), memory [reg], [reg+8], [reg+reg*4+8], [label], [label+ecx*4] with byte/word/dword ptr" },
  { group: "Data", items: "section .data with db, dw, dd, strings, times N db X, labels" },
];

export const NOT_SUPPORTED =
  "Not supported (the simulator rejects them instead of pretending): string instructions (movs, stos, lods, scas, cmps, rep), pushad/popad, pushfd/popfd, enter, cmovcc, bt/bsf/bsr, bswap, cpuid, rdtsc, lahf/sahf, xadd, cmpxchg, lock, segment registers (fs:[0x30]), FPU, MMX and SSE, 64-bit registers, int other than int 3, self-modifying code. Real Windows loading is not simulated.";
