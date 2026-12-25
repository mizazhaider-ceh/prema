import { describe, expect, it } from 'vitest';
import { AsmError, assemble } from '../../src/engine/x86';

const hexOf = (b: number[]) => b.map((x) => x.toString(16).padStart(2, '0')).join(' ');
function bytes(src: string): string[] {
  return assemble(src).instructions.map((i) => hexOf(i.bytes));
}
function err(src: string, opts = {}): AsmError {
  try {
    assemble(src, opts);
  } catch (e) {
    if (e instanceof AsmError) return e;
    throw e;
  }
  throw new Error('expected an AsmError');
}

describe('encoding (checked against nasm)', () => {
  it('basic forms', () => {
    expect(bytes('mov eax, 5\nadd eax, 3\nmov ebx, eax')).toEqual(['b8 05 00 00 00', '83 c0 03', '89 c3']);
    expect(bytes('xor eax, eax\nor eax, 0x7575\nshl eax, 2\nror bl, 2\nshl eax, 1')).toEqual(['31 c0', '0d 75 75 00 00', 'c1 e0 02', 'c0 cb 02', 'd1 e0']);
  });

  it('imm8 sign-extended forms and special EAX/AL forms', () => {
    expect(bytes('add ebx, 0x7f\nadd ebx, 0x80\nadd eax, 0x80\nadd eax, -1\nadd al, 1\nadd bl, 1\ncmp eax, 0xffffffff')).toEqual([
      '83 c3 7f', '81 c3 80 00 00 00', '05 80 00 00 00', '83 c0 ff', '04 01', '80 c3 01', '83 f8 ff',
    ]);
    expect(bytes('test eax, 1\ntest ebx, 1\ntest al, 1\ntest eax, ebx')).toEqual(['a9 01 00 00 00', 'f7 c3 01 00 00 00', 'a8 01', '85 d8']);
    expect(bytes('push 5\npush 0x80\npush -1\npush eax')).toEqual(['6a 05', '68 80 00 00 00', '6a ff', '50']);
  });

  it('16-bit operands use the 0x66 prefix', () => {
    expect(bytes('mov ax, 0x1234\nadd cx, 5\ninc dx\npush bx\nmovzx ax, bl')).toEqual(['66 b8 34 12', '66 83 c1 05', '66 42', '66 53', '66 0f b6 c3']);
  });

  it('ModRM, SIB and displacements', () => {
    expect(bytes('mov eax, [ebp-4]\nmov eax, [ebp+0x80]\nmov eax, [esp]\nmov eax, [ebp]\nmov eax, [ebx+esi*4+8]\nmov eax, [ecx*4]\nmov eax, [ecx*2]')).toEqual([
      '8b 45 fc', '8b 85 80 00 00 00', '8b 04 24', '8b 45 00', '8b 44 b3 08', '8b 04 8d 00 00 00 00', '8b 04 09',
    ]);
    expect(bytes('mov eax, [x]\nmov [x], al\nmov ebx, [x+ecx*4]\nsection .data\nx dd 0')).toEqual(['a1 00 30 40 00', 'a2 00 30 40 00', '8b 1c 8d 00 30 40 00']);
    expect(bytes('mov dword ptr [ebp-8], 1\nmov byte [eax], 0x41\nlea eax, [ebp-0x10]')).toEqual(['c7 45 f8 01 00 00 00', 'c6 00 41', '8d 45 f0']);
  });

  it('short and near jumps, calls, loop', () => {
    const p = assemble(`top:
  jmp short_target
  nop
short_target:
  jz top
  call top
  loop top
  ${'nop\n'.repeat(130)}
  jmp top
  jne top`);
    const ins = p.instructions;
    expect(hexOf(ins[0].bytes)).toBe('eb 01');
    expect(hexOf(ins[2].bytes)).toBe('74 fb');
    expect(hexOf(ins[3].bytes)).toBe('e8 f6 ff ff ff');
    expect(hexOf(ins[4].bytes)).toBe('e2 f4');
    expect(ins[ins.length - 2].bytes[0]).toBe(0xe9);
    expect(hexOf(ins[ins.length - 1].bytes.slice(0, 2))).toBe('0f 85');
  });

  it('misc single-byte instructions', () => {
    expect(bytes('ret\nret 8\nleave\nnop\nhlt\ncdq\nint3\nint 3\nsete al')).toEqual(['c3', 'c2 08 00', 'c9', '90', 'f4', '99', 'cc', 'cd 03', '0f 94 c0']);
  });
});

describe('program structure', () => {
  it('addresses, labels, lines and canonical text', () => {
    const p = assemble(`; comment line
section .text
start:
  mov eax, dword ptr [ebp-4]   ; load local
  MOV EBX, [counter]
loop_top: dec ebx
  jnz loop_top
section .data
counter dd 3`);
    expect(p.codeBase).toBe(0x401000);
    expect(p.dataBase).toBe(0x403000);
    expect(p.labels.get('start')).toBe(0x401000);
    expect(p.labels.get('loop_top')).toBe(0x401009);
    expect(p.labels.get('counter')).toBe(0x403000);
    expect(p.instructions.map((i) => i.text)).toEqual([
      'mov eax, dword ptr [ebp-0x4]',
      'mov ebx, dword ptr [counter]',
      'dec ebx',
      'jnz loop_top',
    ]);
    expect(p.instructions[1].disasm).toBe('mov ebx, dword ptr [0x00403000]');
    expect(p.instructions[3].disasm).toBe('jnz 0x00401009');
    expect(p.instructions[0].line).toBe(4);
    expect(p.lineToInstr.get(6)).toBe(2);
    expect(p.instructions[2].labels).toEqual(['loop_top']);
    expect(p.codeEnd).toBe(0x40100c);
    expect(Array.from(p.code)).toEqual(p.instructions.flatMap((i) => i.bytes));
  });

  it('operand objects are typed', () => {
    const p = assemble('mov eax, [ebx+esi*4-8]\nadd ecx, 0x10\njmp x\nx:');
    expect(p.instructions[0].operands).toEqual([
      { kind: 'reg', reg: 'eax', size: 4 },
      { kind: 'mem', size: 4, base: 'ebx', index: 'esi', scale: 4, disp: -8 },
    ]);
    expect(p.instructions[1].operands[1]).toEqual({ kind: 'imm', value: 0x10, size: 4 });
    expect(p.instructions[2].operands[0]).toEqual({ kind: 'target', addr: 0x401009, label: 'x' });
  });

  it('number formats', () => {
    const p = assemble("mov eax, 0x1F\nmov eax, 1Fh\nmov eax, 0FFh\nmov eax, 101b\nmov eax, 'A'\nmov eax, -1\nmov eax, 100\nmov eax, 'AB'");
    expect(p.instructions.map((i) => (i.operands[1] as { value: number }).value)).toEqual([0x1f, 0x1f, 0xff, 5, 0x41, 0xffffffff, 100, 0x4241]);
  });

  it('data directives', () => {
    const p = assemble(`nop
section .data
msg db "Hi", 0
s2 db 'ok', 10
w dw 0x1234, 'a'
nums dd 1, -1
buf times 4 db 0xAA
z dd msg
len equ $ - msg
SIZE equ 4*2
b2 times SIZE db 1`);
    const d = Array.from(p.data);
    expect(d.slice(0, 3)).toEqual([0x48, 0x69, 0]);
    expect(d.slice(3, 6)).toEqual([0x6f, 0x6b, 10]);
    expect(d.slice(6, 10)).toEqual([0x34, 0x12, 0x61, 0]);
    expect(d.slice(10, 18)).toEqual([1, 0, 0, 0, 0xff, 0xff, 0xff, 0xff]);
    expect(d.slice(18, 22)).toEqual([0xaa, 0xaa, 0xaa, 0xaa]);
    expect(d.slice(22, 26)).toEqual([0, 0x30, 0x40, 0]);
    expect(p.constants.get('len')).toBe(26);
    expect(p.constants.get('SIZE')).toBe(8);
    expect(d.length).toBe(34);
    expect(p.dataSymbols.find((s) => s.name === 'nums')).toMatchObject({ addr: 0x40300a, unit: 4, length: 8 });
  });

  it('empty and data-only programs end immediately', () => {
    expect(assemble('').instructions).toEqual([]);
    const p = assemble('; nothing\nsection .data\nx dd 1');
    expect(p.codeEnd).toBe(p.codeBase);
    expect(p.data.length).toBe(4);
  });

  it('is case-insensitive for mnemonics, registers and size words', () => {
    expect(bytes('MOV EAX, DWORD PTR [EBP-4]\nPush Eax')).toEqual(['8b 45 fc', '50']);
  });

  it('custom bases', () => {
    const p = assemble('mov eax, [v]\nsection .data\nv dd 1', { codeBase: 0x10000000, dataBase: 0x10004000 });
    expect(p.instructions[0].addr).toBe(0x10000000);
    expect(p.labels.get('v')).toBe(0x10004000);
  });

  it('imports become call dword ptr [IAT slot]', () => {
    const p = assemble('push 0\ncall MessageBoxA\ncall ExitProcess', { imports: ['MessageBoxA', 'ExitProcess'] });
    expect(p.imports).toEqual([
      { name: 'MessageBoxA', slot: 0x402000, thunk: 0x75a01000 },
      { name: 'ExitProcess', slot: 0x402004, thunk: 0x75a01010 },
    ]);
    expect(hexOf(p.instructions[1].bytes)).toBe('ff 15 00 20 40 00');
    expect(p.instructions[1].text).toBe('call dword ptr [<&MessageBoxA>]');
    expect(p.instructions[1].disasm).toBe('call dword ptr [0x00402000]');
  });
});

describe('beginner-friendly errors', () => {
  const cases: [string, string, number][] = [
    ['mov eax', 'mov needs two operands', 1],
    ['nop\nmov eaxx, 5', "unknown register 'eaxx' (did you mean 'eax'?)", 2],
    ['mov [eax], [ebx]', 'both operands cannot be memory: load one into a register first', 1],
    ['mov eax, bl', 'operand sizes do not match: eax is 32-bit but bl is 8-bit', 1],
    ['mov [eax], 5', 'size of memory operand unknown, add dword ptr (or byte ptr / word ptr) before the [ ]', 1],
    ['inc [eax]', 'size of memory operand unknown, add dword ptr (or byte ptr / word ptr) before the [ ]', 1],
    ['mvo eax, 1', "unknown instruction 'mvo' (did you mean 'mov'?)", 1],
    ['jmp nowhere', "unknown label 'nowhere'", 1],
    ['x:\nx:', "label 'x' is defined twice (first on line 1)", 2],
    ['mov al, 300', '300 does not fit in 8-bit (al)', 1],
    ['mov eip, 5', 'eip is not writable or readable directly: use jmp, call and ret to change where the CPU runs', 1],
    ['mov 5, eax', 'the first operand of mov cannot be a number or label (it is where the result goes)', 1],
    ['lea eax, ebx', 'lea needs a memory operand like [ebx+4] as its second operand', 1],
    ['shl eax, bl', 'shl can shift by a number or by cl only (not bl)', 1],
    ['push al', 'push cannot use an 8-bit register (al); use a 32-bit register like eax', 1],
    ['movzx eax, ebx', 'movzx needs a smaller source: ebx is 32-bit like eax (use mov instead)', 1],
    ['mov eax, [ax]', 'use 32-bit registers inside [ ] (like [eax]), not ax', 1],
    ['mov eax, [ebx-ecx]', 'a register cannot be subtracted in an address (-ecx)', 1],
    ['mov eax, [ebx*3+ecx]', 'scale 3 is not allowed: use 1, 2, 4 or 8', 1],
    ['nop\nsection .data\nmov eax, 1', "instruction 'mov' is under section .data; put code under section .text (before the data)", 3],
    ['x db 1', "data directive 'db' must be under section .data (put your data after the code)", 1],
    ['int 0x80', 'int 128 is not supported (there is no operating system in this simulator); use hlt to stop', 1],
    ['mov eax, 0x', "'0x' is not a valid number (use 123, 0x1F, 1Fh or 101b)", 1],
    ['mov rax, 1', 'rax is a 64-bit register; this simulator runs 32-bit code (use eax)', 1],
    ['movsb', "string instruction 'movsb' is not supported in this simulator", 1],
    ['nop\njmp msg\nsection .data\nmsg db 0', "cannot jmp to 'msg': it is a data label, not code", 2],
    ['ret eax', 'ret can only take a number (bytes to remove from the stack), like ret 8', 1],
    ['nop 1', 'nop takes no operands', 1],
    ['mov eax, "abc', 'missing closing quote "', 1],
    ['call MessageBoxA', "unknown label 'MessageBoxA'", 1],
    ['times 4 nop', 'times only repeats data (like: buf times 16 db 0 under section .data); write the instructions out instead', 1],
    ['add eax, ebx, ecx', 'add needs two operands (found 3)', 1],
    ['mov ax, 0x12345', '0x12345 does not fit in 16-bit (ax)', 1],
    ['jmp short far\n' + 'nop\n'.repeat(200) + 'far:', 'short jump target is too far (more than 128 bytes away); remove "short"', 1],
  ];
  for (const [src, msg, line] of cases) {
    it(msg, () => {
      const e = err(src);
      expect(e.message).toBe(msg);
      expect(e.line).toBe(line);
    });
  }

  it('loop target out of range', () => {
    const e = err(`top:\n${'nop\n'.repeat(130)}loop top`);
    expect(e.message).toBe('loop can only jump up to 128 bytes away; the target is too far');
    expect(e.line).toBe(132);
  });
});
