import { describe, expect, it } from 'vitest';
import { assemble, CpuFault, Machine, StepResult } from '../../src/engine/x86';

function run(src: string, setup?: (m: Machine) => void): Machine {
  const m = new Machine(assemble(src));
  setup?.(m);
  m.run(10000);
  return m;
}

function steps(src: string): { m: Machine; results: StepResult[] } {
  const m = new Machine(assemble(src));
  const results: StepResult[] = [];
  while (!m.halted) results.push(m.step());
  return { m, results };
}

describe('classic examples (hand checked)', () => {
  it('mov eax,5 / add eax,3 / mov ebx,eax', () => {
    const { m, results } = steps('mov eax, 5\nadd eax, 3\nmov ebx, eax');
    expect(m.regs.eax).toBe(8);
    expect(m.regs.ebx).toBe(8);
    expect(m.flags).toMatchObject({ CF: 0, ZF: 0, SF: 0, OF: 0, PF: 0, AF: 0 });
    expect(results[1].explanation).toBe('Added 0x3 to EAX: 0x00000005 + 0x3 = 0x00000008. ZF=0 because the result is not zero.');
    expect(results[2].changes.regs).toEqual([
      { name: 'ebx', before: 0, after: 8 },
      { name: 'eip', before: 0x401008, after: 0x40100a },
    ]);
    expect(m.haltReason).toBe('end');
    expect(results[2].halted).toBe(true);
  });

  it('sub explanation matches the documented style', () => {
    const { results } = steps('mov eax, 0x18\nsub eax, 0x10');
    expect(results[1].explanation).toBe('Subtracted 0x10 from EAX: 0x00000018 - 0x10 = 0x00000008. ZF=0 because the result is not zero. EIP reached the end of the code, so the program is finished.');
  });

  it('xor eax,eax then or eax,0x7575', () => {
    const { m, results } = steps('mov eax, 0x1234\nxor eax, eax\nor eax, 0x7575');
    expect(results[1].changes.regs[0]).toEqual({ name: 'eax', before: 0x1234, after: 0 });
    expect(results[1].undefinedFlags).toEqual(['AF']);
    expect(m.regs.eax).toBe(0x7575);
    // 0x75 = 0111 0101 has five 1 bits -> odd -> PF = 0
    expect(m.flags).toMatchObject({ ZF: 0, PF: 0, SF: 0, CF: 0, OF: 0 });
  });

  it('xor eax,eax sets ZF and PF', () => {
    const m = run('mov eax, 7\nxor eax, eax');
    expect(m.flags).toMatchObject({ ZF: 1, PF: 1, SF: 0, CF: 0, OF: 0 });
  });

  it('mov eax,0xA / shl eax,2 = 0x28', () => {
    const { m, results } = steps('mov eax, 0xA\nshl eax, 2');
    expect(m.regs.eax).toBe(0x28);
    expect(m.flags).toMatchObject({ CF: 0, ZF: 0, SF: 0, PF: 1 });
    expect(results[1].undefinedFlags.sort()).toEqual(['AF', 'OF']);
  });

  it('mov bl,0xA / ror bl,2 = 0x82 and keeps the rest of EBX', () => {
    const m = run('mov ebx, 0x11223344\nmov bl, 0xA\nror bl, 2');
    expect(m.getReg('bl')).toBe(0x82);
    expect(m.regs.ebx).toBe(0x11223382);
    expect(m.flags.CF).toBe(1);
    expect(m.undefinedFlags.has('OF')).toBe(true);
  });

  it('cmp and test set ZF', () => {
    let m = run('mov eax, 5\ncmp eax, 5');
    expect(m.flags).toMatchObject({ ZF: 1, CF: 0, SF: 0, OF: 0 });
    m = run('mov eax, 5\ncmp eax, 6');
    expect(m.flags).toMatchObject({ ZF: 0, CF: 1, SF: 1, OF: 0 });
    expect(m.regs.eax).toBe(5);
    m = run('xor eax, eax\nmov eax, 0\ntest eax, eax');
    expect(m.flags).toMatchObject({ ZF: 1, CF: 0, OF: 0 });
    m = run('mov eax, 0x80\ntest al, 0x80');
    expect(m.flags).toMatchObject({ ZF: 0, SF: 1 });
  });

  it('push and pop move ESP by 4', () => {
    const { m, results } = steps('push 5\nmov eax, 9\npush eax\npop ebx\npop ecx');
    expect(results[0].changes.regs).toContainEqual({ name: 'esp', before: 0x19ff80, after: 0x19ff7c });
    expect(results[0].changes.mem).toEqual([{ addr: 0x19ff7c, size: 4, before: 0, after: 5 }]);
    expect(results[2].changes.regs).toContainEqual({ name: 'esp', before: 0x19ff7c, after: 0x19ff78 });
    expect(m.regs.ebx).toBe(9);
    expect(m.regs.ecx).toBe(5);
    expect(m.regs.esp).toBe(0x19ff80);
    expect(m.read32(0x19ff78)).toBe(9);
  });

  it('call and ret use the stack and the call stack', () => {
    const m = new Machine(assemble('call f\nmov ebx, eax\nhlt\nf:\nmov eax, 1\nret'));
    const r = m.step();
    expect(r.changes.mem).toEqual([{ addr: 0x19ff7c, size: 4, before: 0, after: 0x401005 }]);
    expect(m.regs.eip).toBe(m.program.labels.get('f'));
    expect(m.callStack).toEqual([{ callSite: 0x401000, target: m.program.labels.get('f'), returnAddress: 0x401005, esp: 0x19ff7c, name: 'f' }]);
    m.step();
    const ret = m.step();
    expect(ret.explanation).toContain('Returned to 0x00401005');
    expect(m.callStack).toEqual([]);
    expect(m.regs.esp).toBe(0x19ff80);
    m.run();
    expect(m.regs.ebx).toBe(1);
    expect(m.haltReason).toBe('hlt');
  });

  it('a loop sums 5+4+3+2+1', () => {
    const m = run('mov ecx, 5\nxor eax, eax\ntop:\n  add eax, ecx\n  loop top');
    expect(m.regs.eax).toBe(15);
    expect(m.regs.ecx).toBe(0);
    expect(m.steps).toBe(2 + 5 * 2);
  });

  it('a function with prologue/epilogue reads [ebp+8] and [ebp+12]', () => {
    const src = `push 7
push 5
call add2
add esp, 8
hlt
add2:
  push ebp
  mov ebp, esp
  mov eax, [ebp+8]
  add eax, [ebp+12]
  pop ebp
  ret`;
    const m = new Machine(assemble(src));
    const add2 = m.program.labels.get('add2') as number;
    m.breakpoints.add(add2 + 3); // mov eax, [ebp+8]
    m.runUntilBreak();
    expect(m.regs.ebp).toBe(0x19ff70);
    expect(m.read32(m.regs.ebp + 8)).toBe(5);
    expect(m.read32(m.regs.ebp + 12)).toBe(7);
    expect(m.read32(m.regs.ebp + 4)).toBe(0x401009); // return address after the 5-byte call at 0x401004
    m.run();
    expect(m.regs.eax).toBe(12);
    expect(m.regs.esp).toBe(0x19ff80);
    expect(m.regs.ebp).toBe(0);
  });

  it('leave restores esp and ebp', () => {
    const m = run('push ebp\nmov ebp, esp\nsub esp, 0x10\nmov dword ptr [ebp-4], 1\nleave\nhlt');
    expect(m.regs.esp).toBe(0x19ff80);
    expect(m.regs.ebp).toBe(0);
    expect(m.read32(0x19ff78)).toBe(1);
  });
});

describe('division', () => {
  it('idiv with negative numbers truncates toward zero', () => {
    const cases: [number, number, number, number][] = [
      [-7, 2, -3, -1],
      [7, -2, -3, 1],
      [-7, -2, 3, -1],
      [100, 7, 14, 2],
    ];
    for (const [a, b, q, r] of cases) {
      const m = run(`mov eax, ${a}\ncdq\nmov ecx, ${b}\nidiv ecx`);
      expect(m.regs.eax | 0).toBe(q);
      expect(m.regs.edx | 0).toBe(r);
      expect([...m.undefinedFlags].sort()).toEqual(['AF', 'CF', 'OF', 'PF', 'SF', 'ZF']);
    }
  });

  it('8-bit and 16-bit idiv / div', () => {
    let m = run('mov ax, -7\nmov bl, 2\nidiv bl');
    expect(m.getReg('al')).toBe(0xfd);
    expect(m.getReg('ah')).toBe(0xff);
    m = run('mov ax, 1000\nmov bl, 7\ndiv bl');
    expect(m.getReg('al')).toBe(142);
    expect(m.getReg('ah')).toBe(6);
    m = run('mov dx, 1\nmov ax, 0\nmov cx, 2\ndiv cx');
    expect(m.getReg('ax')).toBe(0x8000);
    expect(m.getReg('dx')).toBe(0);
  });

  it('unsigned div of EDX:EAX', () => {
    const m = run('mov edx, 1\nmov eax, 0\nmov ecx, 0x10\ndiv ecx');
    expect(m.regs.eax).toBe(0x10000000);
    expect(m.regs.edx).toBe(0);
  });

  it('divide by zero and quotient overflow raise a divide error fault', () => {
    let m = run('mov eax, 5\nxor ecx, ecx\ndiv ecx\nmov eax, 1');
    expect(m.haltReason).toBe('fault');
    expect(m.fault?.kind).toBe('divide');
    expect(m.fault?.message).toBe('divide error: division by zero');
    expect(m.regs.eax).toBe(5);
    expect(m.regs.eip).toBe(0x401007);
    m = run('mov eax, 0x80000000\ncdq\nmov ecx, -1\nidiv ecx');
    expect(m.fault?.message).toBe('divide error: the quotient does not fit in EAX');
    m = run('mov ax, 0x1000\nmov bl, 2\ndiv bl');
    expect(m.fault?.message).toBe('divide error: the quotient does not fit in AL');
  });
});

describe('sub-registers', () => {
  it('writing AL, AH and AX keeps the other bits', () => {
    const { m, results } = steps('mov eax, 0x11223344\nmov al, 0x55\nmov ah, 0x66\nmov ax, 0x7788\nmov cl, al\nmov ch, ah');
    expect(results[1].changes.regs[0]).toEqual({ name: 'eax', before: 0x11223344, after: 0x11223355 });
    expect(results[2].changes.regs[0]).toEqual({ name: 'eax', before: 0x11223355, after: 0x11226655 });
    expect(m.regs.eax).toBe(0x11227788);
    expect(m.regs.ecx).toBe(0x7788);
    expect(m.getReg('ah')).toBe(0x77);
    expect(m.getReg('ax')).toBe(0x7788);
  });

  it('movzx and movsx', () => {
    const m = run('mov eax, 0xFFFFFFFF\nmov bl, 0xF0\nmovzx eax, bl\nmovsx ecx, bl\nmovsx dx, bl\nmov si, 0x8001\nmovsx edi, si\nmovzx ebp, si');
    expect(m.regs.eax).toBe(0xf0);
    expect(m.regs.ecx).toBe(0xfffffff0);
    expect(m.regs.edx).toBe(0xfff0);
    expect(m.regs.edi).toBe(0xffff8001);
    expect(m.regs.ebp).toBe(0x8001);
  });

  it('xchg with sub-registers and memory', () => {
    const m = run('mov eax, 0x1234\nxchg al, ah\nmov ebx, 5\nxchg ebx, [v]\nsection .data\nv dd 9');
    expect(m.regs.eax).toBe(0x3412);
    expect(m.regs.ebx).toBe(9);
    expect(m.read32(0x403000)).toBe(5);
  });
});

describe('flags (Intel semantics)', () => {
  it('add overflow and carry', () => {
    let m = run('mov eax, 0x7FFFFFFF\nadd eax, 1');
    expect(m.flags).toMatchObject({ OF: 1, SF: 1, CF: 0, ZF: 0, AF: 1 });
    m = run('mov eax, 0xFFFFFFFF\nadd eax, 1');
    expect(m.flags).toMatchObject({ OF: 0, SF: 0, CF: 1, ZF: 1, AF: 1, PF: 1 });
    m = run('mov al, 0x80\nadd al, 0x80');
    expect(m.flags).toMatchObject({ OF: 1, CF: 1, ZF: 1 });
  });

  it('sub/cmp borrow and overflow', () => {
    let m = run('mov eax, 0x80000000\nsub eax, 1');
    expect(m.regs.eax).toBe(0x7fffffff);
    expect(m.flags).toMatchObject({ OF: 1, SF: 0, CF: 0, AF: 1 });
    m = run('mov eax, 1\ncmp eax, 2');
    expect(m.flags).toMatchObject({ CF: 1, SF: 1, ZF: 0, OF: 0 });
  });

  it('adc and sbb use CF', () => {
    const m = run('mov eax, 0xFFFFFFFF\nmov edx, 0\nadd eax, 1\nadc edx, 0\nstc\nmov ecx, 5\nsbb ecx, 2');
    expect(m.regs.eax).toBe(0);
    expect(m.regs.edx).toBe(1);
    expect(m.regs.ecx).toBe(2);
  });

  it('inc and dec keep CF', () => {
    let m = run('stc\nmov eax, 0xFFFFFFFF\ninc eax');
    expect(m.flags).toMatchObject({ CF: 1, ZF: 1, OF: 0 });
    m = run('clc\nmov eax, 0\ndec eax');
    expect(m.flags).toMatchObject({ CF: 0, SF: 1, ZF: 0 });
    m = run('mov eax, 0x7FFFFFFF\ninc eax');
    expect(m.flags.OF).toBe(1);
  });

  it('neg sets CF unless the value is 0', () => {
    let m = run('mov eax, 5\nneg eax');
    expect(m.regs.eax).toBe(0xfffffffb);
    expect(m.flags).toMatchObject({ CF: 1, SF: 1, OF: 0 });
    m = run('mov eax, 0\nneg eax');
    expect(m.flags).toMatchObject({ CF: 0, ZF: 1 });
    m = run('mov eax, 0x80000000\nneg eax');
    expect(m.regs.eax).toBe(0x80000000);
    expect(m.flags.OF).toBe(1);
  });

  it('not changes no flags', () => {
    const { results } = steps('mov eax, 0\nnot eax');
    expect(results[1].changes.flags).toEqual([]);
    expect(results[1].changes.regs[0].after).toBe(0xffffffff);
  });

  it('shift count 0 changes nothing, count is masked to 5 bits', () => {
    const { results } = steps('stc\nmov eax, 3\nshl eax, 0\nshl eax, 33');
    expect(results[2].changes.flags).toEqual([]);
    expect(results[2].undefinedFlags).toEqual([]);
    expect(results[3].changes.regs[0].after).toBe(6);
  });

  it('shl/shr/sar CF and OF for count 1', () => {
    let m = run('mov eax, 0x80000001\nshl eax, 1');
    expect(m.regs.eax).toBe(2);
    expect(m.flags).toMatchObject({ CF: 1, OF: 1 });
    m = run('mov eax, 0x80000001\nshr eax, 1');
    expect(m.regs.eax).toBe(0x40000000);
    expect(m.flags).toMatchObject({ CF: 1, OF: 1 });
    m = run('mov eax, -8\nsar eax, 1');
    expect(m.regs.eax | 0).toBe(-4);
    expect(m.flags).toMatchObject({ CF: 0, OF: 0, SF: 1 });
    m = run('mov al, 0x81\nsar al, 7');
    expect(m.getReg('al')).toBe(0xff);
  });

  it('rotates change only CF and OF', () => {
    const { m, results } = steps('mov eax, 1\ncmp eax, 1\nmov eax, 0x80000000\nrol eax, 1');
    expect(m.regs.eax).toBe(1);
    expect(m.flags).toMatchObject({ CF: 1, OF: 1, ZF: 1 });
    expect(results[3].changes.flags.map((f) => f.name).sort()).toEqual(['CF', 'OF']);
    const r = run('mov al, 1\nror al, 1');
    expect(r.getReg('al')).toBe(0x80);
    expect(r.flags).toMatchObject({ CF: 1, OF: 1 });
  });

  it('rcl and rcr rotate through CF', () => {
    let m = run('stc\nmov al, 0x80\nrcl al, 1');
    expect(m.getReg('al')).toBe(0x01);
    expect(m.flags.CF).toBe(1);
    m = run('clc\nmov al, 1\nrcr al, 1');
    expect(m.getReg('al')).toBe(0);
    expect(m.flags.CF).toBe(1);
  });

  it('mul and imul set CF=OF when the high half is needed', () => {
    let m = run('mov eax, 0x10000\nmul eax');
    expect(m.regs.edx).toBe(1);
    expect(m.regs.eax).toBe(0);
    expect(m.flags).toMatchObject({ CF: 1, OF: 1 });
    expect([...m.undefinedFlags].sort()).toEqual(['AF', 'PF', 'SF', 'ZF']);
    m = run('mov eax, -2\nmov ecx, 3\nimul ecx');
    expect(m.regs.eax | 0).toBe(-6);
    expect(m.regs.edx).toBe(0xffffffff);
    expect(m.flags).toMatchObject({ CF: 0, OF: 0 });
    m = run('mov eax, 0x40000000\nimul eax, eax, 4');
    expect(m.regs.eax).toBe(0);
    expect(m.flags).toMatchObject({ CF: 1, OF: 1 });
    m = run('mov ebx, 7\nimul ebx, 6\nmov ecx, -3\nimul ecx, ebx');
    expect(m.regs.ebx).toBe(42);
    expect(m.regs.ecx | 0).toBe(-126);
    m = run('mov al, 16\nmov bl, 16\nmul bl');
    expect(m.getReg('ax')).toBe(256);
    expect(m.flags.CF).toBe(1);
  });

  it('undefined flags are tracked until an instruction defines them', () => {
    const { m, results } = steps('mov eax, 3\nmul eax\njz x\nadd eax, 0\nx:');
    expect(results[1].undefinedFlags.sort()).toEqual(['AF', 'PF', 'SF', 'ZF']);
    expect(results[2].readsUndefined).toEqual(['ZF']);
    expect(results[2].explanation).toContain('undefined');
    expect(m.undefinedFlags.size).toBe(0);
  });

  it('setcc and cdq family', () => {
    const m = run('mov eax, -1\ncmp eax, 1\nsetl bl\nsetb cl\nsetg bh\ncdq\nmov ax, 0x8000\ncwde');
    expect(m.getReg('bl')).toBe(1);
    expect(m.getReg('cl')).toBe(0);
    expect(m.getReg('bh')).toBe(0);
    expect(m.regs.edx).toBe(0xffffffff);
    expect(m.regs.eax).toBe(0xffff8000);
  });

  it('jcc follow signed and unsigned conditions', () => {
    const m = run(`mov eax, -1
mov ebx, 0
cmp eax, 1
jl signed_less
mov ebx, 1
signed_less:
cmp eax, 1
ja unsigned_above
mov ecx, 1
unsigned_above:
mov edx, 7`);
    expect(m.regs.ebx).toBe(0);
    expect(m.regs.ecx).toBe(0);
    expect(m.regs.edx).toBe(7);
  });
});

describe('memory and faults', () => {
  it('reads code bytes from the code region', () => {
    const m = run('mov eax, [0x401000]');
    expect(m.regs.eax).toBe(0x401000a1);
  });

  it('access violation reading address 0 like a real crash', () => {
    const { m, results } = steps('xor eax, eax\nmov ebx, [eax]\nmov ecx, 1');
    const r = results[1];
    expect(r.halted).toBe(true);
    expect(r.haltReason).toBe('fault');
    expect(r.fault?.message).toBe('access violation reading 0x00000000');
    expect(r.fault?.address).toBe(0);
    expect(r.fault?.instr?.text).toBe('mov ebx, dword ptr [eax]');
    expect(m.regs.eip).toBe(0x401002);
    expect(m.regs.ebx).toBe(0);
    expect(m.step().halted).toBe(true);
  });

  it('code is read only; a faulting push leaves the state unchanged', () => {
    let m = run('mov eax, 1\nmov [0x401000], eax');
    expect(m.fault?.message).toBe('access violation writing 0x00401000');
    m = run('mov esp, 0x1000\npush 5');
    expect(m.fault?.message).toBe('access violation writing 0x00000FFC');
    expect(m.regs.esp).toBe(0x1000);
  });

  it('jumping into nowhere is an execute fault', () => {
    const m = run('mov eax, 0x12345678\njmp eax');
    expect(m.fault?.kind).toBe('execute');
    expect(m.fault?.message).toBe('access violation executing 0x12345678');
    expect(m.regs.eip).toBe(0x12345678);
  });

  it('CpuFault is an Error with the address', () => {
    const f = new CpuFault('read', 0x10, 'access violation reading 0x00000010');
    expect(f).toBeInstanceOf(Error);
    expect(f.info().address).toBe(0x10);
  });

  it('data section is at 0x00403000 and writable', () => {
    const m = run('mov eax, [nums+4]\nmov dword [nums], 0x99\nmov bl, [msg+1]\nsection .data\nmsg db "Hi", 0\nnums dd 1, 2, 3');
    expect(m.program.labels.get('msg')).toBe(0x403000);
    expect(m.program.labels.get('nums')).toBe(0x403003);
    expect(m.regs.eax).toBe(2);
    expect(m.read32(0x403003)).toBe(0x99);
    expect(m.getReg('bl')).toBe(0x69);
    expect(m.readCString(0x403000)).toBe('Hi');
    const regions = m.memoryRegions().map((r) => [r.name, r.start, r.end, r.writable]);
    expect(regions).toEqual([
      ['code', 0x401000, 0x402000, false],
      ['data', 0x403000, 0x404000, true],
      ['stack', 0x190000, 0x1a0000, true],
    ]);
  });

  it('array access with [label+reg*4]', () => {
    const m = run(`xor ecx, ecx
xor eax, eax
next:
  add eax, [nums+ecx*4]
  inc ecx
  cmp ecx, 4
  jl next
section .data
nums dd 10, 20, 30, 40`);
    expect(m.regs.eax).toBe(100);
  });
});

describe('halting rules', () => {
  it('stops at the end, at hlt and at ret with an empty call stack', () => {
    expect(run('nop').haltReason).toBe('end');
    const h = run('hlt\nmov eax, 1');
    expect(h.haltReason).toBe('hlt');
    expect(h.regs.eax).toBe(0);
    const r = run('mov eax, 2\nret\nmov eax, 3');
    expect(r.haltReason).toBe('ret-empty');
    expect(r.regs.eax).toBe(2);
    expect(r.regs.esp).toBe(0x19ff80);
  });

  it('stops after maxSteps for endless loops', () => {
    const m = new Machine(assemble('top: jmp top'), { maxSteps: 50 });
    m.run();
    expect(m.haltReason).toBe('max-steps');
    expect(m.steps).toBe(50);
  });

  it('ret N removes arguments', () => {
    const m = run('push 1\npush 2\ncall f\nhlt\nf: mov eax, [esp+4]\nret 8');
    expect(m.regs.eax).toBe(2);
    expect(m.regs.esp).toBe(0x19ff80);
  });

  it('custom initial ESP', () => {
    const m = new Machine(assemble('push eax'), { esp: 0x0019f000 });
    expect(m.regs.esp).toBe(0x19f000);
    m.step();
    expect(m.regs.esp).toBe(0x19effc);
  });
});
