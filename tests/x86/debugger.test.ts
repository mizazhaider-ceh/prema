import { describe, expect, it } from 'vitest';
import { assemble, Machine } from '../../src/engine/x86';

const PROG = `  mov ecx, 3
  xor eax, eax
again:
  push ecx
  call addone
  pop ecx
  loop again
  mov [result], eax
  hlt
addone:
  push ebp
  mov ebp, esp
  inc eax
  call nested
  pop ebp
  ret
nested:
  add eax, 10
  ret
section .data
result dd 0`;

describe('breakpoints and stepping', () => {
  it('runUntilBreak stops before the breakpoint and continues past it', () => {
    const m = new Machine(assemble(PROG));
    const addone = m.program.labels.get('addone') as number;
    m.breakpoints.add(addone);
    let r = m.runUntilBreak();
    expect(r.stopReason).toBe('breakpoint');
    expect(m.regs.eip).toBe(addone);
    expect(m.regs.eax).toBe(0);
    // continuing does not stop again on the same instruction
    r = m.runUntilBreak();
    expect(r.stopReason).toBe('breakpoint');
    expect(m.regs.eip).toBe(addone);
    expect(m.regs.eax).toBe(11);
    m.breakpoints.clear();
    r = m.runUntilBreak();
    expect(r.halted).toBe(true);
    expect(r.haltReason).toBe('hlt');
    expect(m.read32(0x403000)).toBe(33);
  });

  it('stepOver runs a whole call; stepOut returns to the caller', () => {
    const m = new Machine(assemble(PROG));
    m.step(); // mov ecx
    m.step(); // xor
    m.step(); // push ecx
    const call = m.currentInstr;
    expect(call?.op).toBe('call');
    const r = m.stepOver();
    expect(r.stopReason).toBe('returned');
    expect(m.regs.eip).toBe((call?.addr ?? 0) + (call?.size ?? 0));
    expect(m.regs.eax).toBe(11);
    expect(m.callStack).toEqual([]);

    m.step(); // pop ecx
    m.step(); // loop
    m.step(); // push ecx
    m.step(); // call addone (step into)
    expect(m.callStack.length).toBe(1);
    expect(m.callStack[0].name).toBe('addone');
    m.step(); // push ebp
    m.step(); // mov ebp, esp
    m.step(); // inc eax
    m.step(); // call nested
    expect(m.callStack.map((f) => f.name)).toEqual(['addone', 'nested']);
    let out = m.stepOut();
    expect(out.stopReason).toBe('returned');
    expect(m.callStack.map((f) => f.name)).toEqual(['addone']);
    expect(m.currentInstr?.text).toBe('pop ebp');
    out = m.stepOut();
    expect(m.callStack).toEqual([]);
    expect(m.currentInstr?.text).toBe('pop ecx');
    expect(m.regs.eax).toBe(22);
  });

  it('stepOver on a normal instruction is a single step', () => {
    const m = new Machine(assemble(PROG));
    const r = m.stepOver();
    expect(r.steps).toBe(1);
    expect(m.regs.ecx).toBe(3);
  });

  it('stepOver stops at a breakpoint inside the call', () => {
    const m = new Machine(assemble(PROG));
    const nested = m.program.labels.get('nested') as number;
    m.breakpoints.add(nested);
    m.step();
    m.step();
    m.step();
    const r = m.stepOver();
    expect(r.stopReason).toBe('breakpoint');
    expect(m.regs.eip).toBe(nested);
  });

  it('int3 stops run like a software breakpoint', () => {
    const m = new Machine(assemble('mov eax, 1\nint3\nmov eax, 2'));
    let r = m.run();
    expect(r.stopReason).toBe('trap');
    expect(r.last?.trap).toBe('int3');
    expect(m.regs.eax).toBe(1);
    r = m.run();
    expect(m.regs.eax).toBe(2);
    expect(r.haltReason).toBe('end');
  });
});

describe('history, snapshots and reset', () => {
  it('stepBack undoes registers, flags, memory and the call stack', () => {
    const m = new Machine(assemble(PROG));
    const states: string[] = [];
    const dump = () => JSON.stringify([m.regs, m.flags, m.callStack, m.read32(0x403000), m.readBytes(0x19ff60, 32), [...m.undefinedFlags]]);
    while (!m.halted) {
      states.push(dump());
      m.step();
    }
    expect(m.read32(0x403000)).toBe(33);
    const total = m.steps;
    for (let i = states.length - 1; i >= 0; i--) {
      expect(m.stepBack()).toBe(true);
      expect(dump()).toBe(states[i]);
    }
    expect(m.steps).toBe(0);
    expect(m.stepBack()).toBe(false);
    m.run();
    expect(m.steps).toBe(total);
  });

  it('stepBack after a fault returns to the state before it', () => {
    const m = new Machine(assemble('mov eax, 5\nmov ebx, [0]\n'));
    m.run();
    expect(m.haltReason).toBe('fault');
    m.stepBack();
    expect(m.halted).toBe(false);
    expect(m.regs.eip).toBe(0x401005);
    expect(m.regs.eax).toBe(5);
  });

  it('snapshot / restore and reset', () => {
    const m = new Machine(assemble(PROG));
    for (let i = 0; i < 6; i++) m.step();
    const snap = m.snapshot();
    const regs = m.regs;
    m.run();
    expect(m.read32(0x403000)).toBe(33);
    m.restore(snap);
    expect(m.regs).toEqual(regs);
    expect(m.read32(0x403000)).toBe(0);
    m.run();
    expect(m.read32(0x403000)).toBe(33);
    m.reset();
    expect(m.regs).toEqual({ eax: 0, ebx: 0, ecx: 0, edx: 0, esi: 0, edi: 0, ebp: 0, esp: 0x19ff80, eip: 0x401000 });
    expect(m.read32(0x403000)).toBe(0);
    expect(m.steps).toBe(0);
    expect(m.halted).toBe(false);
  });

  it('step results list memory changes with before and after values', () => {
    const m = new Machine(assemble('mov dword [v], 0x11223344\nmov byte [v+1], 0xAA\nsection .data\nv dd 0x55'));
    expect(m.step().changes.mem).toEqual([{ addr: 0x403000, size: 4, before: 0x55, after: 0x11223344 }]);
    expect(m.step().changes.mem).toEqual([{ addr: 0x403001, size: 1, before: 0x33, after: 0xaa }]);
    expect(m.read32(0x403000)).toBe(0x1122aa44);
  });
});

describe('simulated API imports', () => {
  it('stdcall host function pops its arguments and returns in EAX', () => {
    const src = `push 0
push caption
push text
push 0
call MessageBoxA
mov ebx, eax
push s2
push s1
call strcmp
add esp, 8
hlt
section .data
caption db "MIHx01", 0
text db "Hello", 0
s1 db "abc", 0
s2 db "abc", 0`;
    const prog = assemble(src, { imports: ['MessageBoxA', 'strcmp'] });
    const seen: string[] = [];
    const m = new Machine(prog, {
      imports: {
        MessageBoxA: (mm) => {
          seen.push(mm.readCString(mm.arg(1)), mm.readCString(mm.arg(2)));
          return { ret: 1, pop: 16, log: `MessageBoxA("${mm.readCString(mm.arg(1))}")` };
        },
        strcmp: (mm) => {
          const a = mm.readCString(mm.arg(0));
          const b = mm.readCString(mm.arg(1));
          return { ret: a === b ? 0 : a < b ? -1 : 1 };
        },
      },
    });
    for (let i = 0; i < 4; i++) m.step();
    const r = m.step();
    expect(r.importCall).toEqual({ name: 'MessageBoxA', ret: 1, pop: 16, log: 'MessageBoxA("Hello")' });
    expect(r.explanation).toContain('Called the simulated API MessageBoxA');
    expect(m.regs.esp).toBe(0x19ff80);
    expect(m.regs.eip).toBe(r.instr!.addr + 6);
    expect(m.callStack).toEqual([]);
    expect(seen).toEqual(['Hello', 'MIHx01']);
    m.run();
    expect(m.regs.ebx).toBe(1);
    expect(m.regs.eax).toBe(0);
    expect(m.regs.esp).toBe(0x19ff80);
    expect(m.output).toEqual(['MessageBoxA("Hello")']);
    // the IAT slot holds the fake function address, like a loaded PE
    expect(m.read32(0x402000)).toBe(0x75a01000);
    expect(m.memoryRegions().map((x) => x.name)).toEqual(['code', 'iat', 'data', 'stack']);
  });

  it('a missing host function is a fault', () => {
    const m = new Machine(assemble('call GetTickCount', { imports: ['GetTickCount'] }));
    m.run();
    expect(m.haltReason).toBe('fault');
    expect(m.fault?.message).toBe('call to GetTickCount: there is no simulated implementation of this API');
    expect(m.regs.esp).toBe(0x19ff80);
  });

  it('stepBack over an import call restores the stack and output', () => {
    const m = new Machine(assemble('push 1\ncall Sleep', { imports: ['Sleep'] }), { imports: { Sleep: () => ({ ret: 0, pop: 4, log: 'slept' }) } });
    m.run();
    expect(m.output).toEqual(['slept']);
    m.stepBack();
    expect(m.output).toEqual([]);
    expect(m.regs.esp).toBe(0x19ff7c);
  });
});
