#!/usr/bin/env node
// Differential test: random instruction sequences run on the real CPU
// (nasm -f elf32 + ld -m elf_i386, raw int 0x80, no libc) and on the MIHx01
// Machine. Final registers, flags (undefined ones masked), a 64-byte data
// buffer and 64 bytes of stack locals must be identical.
//
// Usage: node scripts/x86/diff-test.mjs [--cases N] [--seed S] [--batch B] [--verbose]

import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { loadEngine } from './load-engine.mjs';

const arg = (name, def) => {
  const i = process.argv.indexOf(name);
  return i >= 0 ? Number(process.argv[i + 1]) : def;
};
const CASES = arg('--cases', 3000);
const SEED = arg('--seed', 20261224);
const BATCH = arg('--batch', 200);
const verbose = process.argv.includes('--verbose');
const NASM = process.env.NASM || '/usr/bin/nasm';
const LD = process.env.LD || '/usr/bin/ld';
const E = await loadEngine();
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'mihx01-diff-'));

const BUF = 0x403000;
const LOCALS = 0x19ff40;
const EBP0 = 0x19ff80;
const REC = 164; // 8 regs + eflags + 64 buf + 64 locals

// ------------------------------------------------------------------ PRNG
let s = SEED >>> 0;
function rng() {
  s = (s + 0x6d2b79f5) >>> 0;
  let t = s;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}
const rnd = (n) => Math.floor(rng() * n);
const pick = (a) => a[rnd(a.length)];
const chance = (p) => rng() < p;

const INTERESTING = [0, 1, 2, 3, 7, 8, 0xf, 0x10, 0x1f, 0x20, 0x7f, 0x80, 0x81, 0xff, 0x100, 0x7fff, 0x8000, 0x8001, 0xffff, 0x10000,
  0x7fffffff, 0x80000000, 0x80000001, 0xfffffffe, 0xffffffff, 0x12345678, 0xdeadbeef, 0x0f0f0f0f, 0xaaaaaaaa, 0x55555555];
function val32() {
  if (chance(0.45)) return pick(INTERESTING) >>> 0;
  if (chance(0.3)) return rnd(256);
  return (rnd(0x10000) * 0x10000 + rnd(0x10000)) >>> 0;
}
function immText(size) {
  const m = size === 4 ? 0xffffffff : size === 2 ? 0xffff : 0xff;
  let v = val32() & m;
  v >>>= 0;
  if (chance(0.25)) {
    // negative decimal form
    const sv = size === 4 ? v | 0 : size === 2 ? (v << 16) >> 16 : (v << 24) >> 24;
    if (sv < 0) return String(sv);
  }
  return chance(0.5) ? '0x' + v.toString(16) : String(v);
}

const R = {
  4: ['eax', 'ebx', 'ecx', 'edx', 'esi', 'edi', 'ebp'],
  2: ['ax', 'bx', 'cx', 'dx', 'si', 'di', 'bp'],
  1: ['al', 'ah', 'bl', 'bh', 'cl', 'ch', 'dl', 'dh'],
};
const PARENT = { ax: 'eax', al: 'eax', ah: 'eax', bx: 'ebx', bl: 'ebx', bh: 'ebx', cx: 'ecx', cl: 'ecx', ch: 'ecx', dx: 'edx', dl: 'edx', dh: 'edx', si: 'esi', di: 'edi', bp: 'ebp', sp: 'esp' };
const parent = (r) => PARENT[r] ?? r;
const SZ = { 1: 'byte', 2: 'word', 4: 'dword' };

// ------------------------------------------------------------------ generator
class Gen {
  constructor(mode, id) {
    this.mode = mode; // 'mem' or 'reg'
    this.id = id;
    this.lines = [];
    this.depth = 0;
    this.lab = 0;
  }
  label() {
    return `c${this.id}_${this.lab++}`;
  }
  fixed() {
    return this.mode === 'mem' ? ['esi', 'ebp'] : [];
  }
  dst(size, avoid) {
    const bad = new Set([...this.fixed(), ...avoid]);
    const list = R[size].filter((r) => !bad.has(parent(r)));
    return list.length ? pick(list) : null;
  }
  src(size) {
    if (size === 4 && chance(0.05)) return 'esp';
    return pick(R[size]);
  }
  mem(size, pre) {
    if (this.mode !== 'mem') return null;
    const maxOff = 64 - size;
    switch (rnd(6)) {
      case 0: return `${SZ[size]} [0x${(BUF + rnd(maxOff + 1)).toString(16)}]`;
      case 1: return `${SZ[size]} [esi+${rnd(maxOff + 1)}]`;
      case 2: {
        pre.push('and edi, 3');
        const sc = pick([1, 2, 4, 8]);
        return `${SZ[size]} [esi+edi*${sc}+${rnd(maxOff - 3 * sc + 1)}]`;
      }
      case 3: return `${SZ[size]} [ebp-${size + rnd(64 - size + 1)}]`;
      case 4: {
        pre.push('and edi, 3');
        return `${SZ[size]} [buf+edi*4+${rnd(maxOff - 12 + 1)}]`;
      }
      default: return `${SZ[size]} [esi]`;
    }
  }
  /** rm destination: register or memory. Returns [text, preLines] or null */
  rmDst(size, avoid, pre) {
    if (this.mode === 'mem' && chance(0.35)) return this.mem(size, pre);
    return this.dst(size, avoid);
  }
  emit(...l) {
    this.lines.push(...l);
  }
  /** One simple (straight-line) operation. */
  simple(avoid = [], allowStack = true) {
    const size = pick([4, 4, 4, 2, 1, 1]);
    const pre = [];
    const k = rnd(100);
    const ALU = ['add', 'or', 'adc', 'sbb', 'and', 'sub', 'xor', 'cmp', 'test'];
    if (k < 28) {
      const op = pick(ALU);
      const d = this.rmDst(size, avoid, pre);
      if (!d) return;
      let src;
      if (chance(0.45)) src = immText(size);
      else if (!d.includes('[') && this.mode === 'mem' && chance(0.3)) src = this.mem(size, pre);
      else src = this.src(size);
      if (op === 'test' && src.includes('[')) src = this.src(size);
      if ((op === 'adc' || op === 'sbb') && chance(0.7)) this.defineCF();
      this.emit(...pre, `${op} ${d}, ${src}`);
    } else if (k < 36) {
      const op = pick(['inc', 'dec', 'neg', 'not']);
      const d = this.rmDst(size, avoid, pre);
      if (!d) return;
      this.emit(...pre, `${op} ${d}`);
    } else if (k < 50) {
      const op = pick(['shl', 'sal', 'shr', 'sar', 'rol', 'ror', 'rcl', 'rcr']);
      const d = this.rmDst(size, avoid, pre);
      if (!d) return;
      let c;
      if (chance(0.3) && !avoid.includes('ecx') && !(parent(d) === 'ecx')) c = 'cl';
      else c = String(pick([0, 1, 1, 1, 2, 3, 4, 7, 8, 9, 15, 16, 17, 31, 32, 33, 255, rnd(40)]));
      if ((op === 'rcl' || op === 'rcr') && chance(0.7)) this.defineCF();
      this.emit(...pre, `${op} ${d}, ${c}`);
    } else if (k < 56) {
      // mul / imul 1-op
      if (avoid.includes('eax') || avoid.includes('edx')) return;
      const op = pick(['mul', 'imul']);
      let s2 = size;
      const srcR = this.mode === 'mem' && chance(0.3) ? this.mem(s2, pre) : pick(R[s2]);
      this.emit(...pre, `${op} ${srcR}`);
    } else if (k < 62) {
      const s2 = pick([4, 2]);
      const d = this.dst(s2, avoid);
      if (!d) return;
      const form = rnd(3);
      if (form === 0) this.emit(`imul ${d}, ${this.mode === 'mem' && chance(0.3) ? this.mem(s2, pre) : this.src(s2)}`);
      else if (form === 1) this.emit(`imul ${d}, ${immText(s2)}`);
      else this.emit(`imul ${d}, ${this.src(s2)}, ${immText(s2)}`);
      if (pre.length) this.lines.splice(this.lines.length - 1, 0, ...pre);
    } else if (k < 67) {
      this.divide(avoid);
    } else if (k < 76) {
      const d = this.rmDst(size, avoid, pre);
      if (!d) return;
      let src;
      if (chance(0.4)) src = immText(size);
      else if (!d.includes('[') && this.mode === 'mem' && chance(0.4)) src = this.mem(size, pre);
      else src = this.src(size);
      this.emit(...pre, `mov ${d}, ${src}`);
    } else if (k < 80) {
      const ds = pick([4, 2]);
      const ss = ds === 4 ? pick([1, 2]) : 1;
      const d = this.dst(ds, avoid);
      if (!d) return;
      const src = this.mode === 'mem' && chance(0.4) ? this.mem(ss, pre) : pick(R[ss]);
      this.emit(...pre, `${pick(['movzx', 'movsx'])} ${d}, ${src}`);
    } else if (k < 83) {
      const ds = pick([4, 4, 2]);
      const d = this.dst(ds, avoid);
      if (!d) return;
      const b = pick([...R[4], 'esp']);
      const i = pick(R[4]);
      this.emit(`lea ${d}, [${b}+${i}*${pick([1, 2, 4, 8])}${chance(0.5) ? '+' : '-'}${rnd(300)}]`);
    } else if (k < 86) {
      const a = this.dst(size, avoid);
      if (!a) return;
      const b = chance(0.3) && this.mode === 'mem' ? this.mem(size, pre) : this.dst(size, avoid);
      if (!b) return;
      this.emit(...pre, `xchg ${a}, ${b}`);
    } else if (k < 89) {
      const op = pick(['cdq', 'cwd', 'cwde', 'cbw']);
      if (avoid.includes('eax') || avoid.includes('edx')) return;
      this.emit(op);
    } else if (k < 91) {
      const op = pick(['clc', 'stc', 'cmc', 'nop']);
      if (op === 'cmc' && chance(0.7)) this.defineCF();
      this.emit(op);
    } else if (k < 95) {
      const d = this.rmDst(1, avoid, pre);
      if (!d) return;
      const cc = pick(['o', 'no', 'b', 'ae', 'e', 'ne', 'be', 'a', 's', 'ns', 'p', 'np', 'l', 'ge', 'le', 'g', 'c', 'nz', 'nge']);
      if (chance(0.85)) this.emit(`cmp ${pick(R[4])}, ${immText(4)}`);
      this.emit(...pre, `set${cc} ${d}`);
    } else if (allowStack) {
      this.stackOp(avoid);
    }
  }
  defineCF() {
    this.emit(pick(['clc', 'stc', `cmp ${pick(R[4])}, ${immText(4)}`, `add ${pick(R[1])}, 0`.replace(/^add (\w+), 0$/, 'test $1, $1')]));
  }
  stackOp(avoid) {
    const pre = [];
    if (this.depth >= 4 && chance(0.5)) {
      const d = chance(0.3) && this.mode === 'mem' ? this.mem(4, pre) : this.dst(4, avoid);
      if (!d) return;
      this.emit(...pre, `pop ${d}`);
      this.depth -= 4;
    } else if (this.depth >= 2 && this.depth % 4 === 2) {
      const d = this.dst(2, avoid);
      if (!d) return;
      this.emit(`pop ${d}`);
      this.depth -= 2;
    } else {
      const k = rnd(5);
      if (k === 0) this.emit(`push ${immText(4)}`);
      else if (k === 1 && this.mode === 'mem') this.emit(...pre, `push ${this.mem(4, pre)}`);
      else if (k === 2) {
        this.emit(`push ${pick(R[2])}`);
        this.depth += 2;
        return;
      } else this.emit(`push ${pick([...R[4], 'esp'])}`);
      if (pre.length) this.lines.splice(this.lines.length - 1, 0, ...pre);
      this.depth += 4;
    }
  }
  divide(avoid) {
    if (avoid.includes('eax') || avoid.includes('edx')) return;
    const size = pick([4, 2, 1]);
    const signed = chance(0.5);
    const divisors = { 4: ['ebx', 'ecx', 'esi', 'edi', 'ebp'], 2: ['bx', 'cx', 'si', 'di', 'bp'], 1: ['bl', 'bh', 'cl', 'ch', 'dl', 'dh'] };
    const bad = new Set([...this.fixed(), ...avoid]);
    const cands = divisors[size].filter((r) => !bad.has(parent(r)));
    let v;
    const m = size === 4 ? 0xffffffff : size === 2 ? 0xffff : 0xff;
    do v = val32() & m; while (v === 0 || (signed && v === m));
    const useMem = this.mode === 'mem' && (chance(0.3) || cands.length === 0);
    if (!useMem && cands.length === 0) return;
    // set up the dividend
    if (size === 4) this.emit(signed ? 'cdq' : 'xor edx, edx');
    else if (size === 2) this.emit(signed ? 'cwd' : 'xor edx, edx');
    else this.emit(signed ? 'movsx ax, al' : 'movzx eax, al');
    let d;
    if (useMem) {
      d = `${SZ[size]} [esi+${rnd(64 - size + 1)}]`;
      this.emit(`mov ${d}, 0x${(v >>> 0).toString(16)}`);
    } else {
      d = pick(cands);
      this.emit(`mov ${d}, 0x${(v >>> 0).toString(16)}`);
    }
    this.emit(`${signed ? 'idiv' : 'div'} ${d}`);
  }
  block(n, avoid) {
    for (let i = 0; i < n; i++) this.simple(avoid, false);
  }
  structure() {
    const k = rnd(100);
    if (k < 22) {
      // if-like forward branch
      const L = this.label();
      if (chance(0.88)) this.emit(chance(0.5) ? `cmp ${pick(R[4])}, ${immText(4)}` : `test ${pick(R[1])}, ${immText(1)}`);
      const cc = pick(['o', 'no', 'b', 'ae', 'e', 'ne', 'be', 'a', 's', 'ns', 'p', 'np', 'l', 'ge', 'le', 'g', 'z', 'nz', 'c', 'nc', 'nae', 'nle']);
      this.emit(`j${cc} ${L}`);
      this.block(1 + rnd(4), []);
      this.emit(`${L}:`);
    } else if (k < 34) {
      // loop with loop instruction
      if (this.fixed().includes('ecx')) return;
      const L = this.label();
      this.emit(`mov ecx, ${1 + rnd(6)}`, `${L}:`);
      this.block(1 + rnd(4), ['ecx']);
      this.emit(`loop ${L}`);
    } else if (k < 44) {
      // counted loop with dec/jnz on another register
      const r = this.dst(4, ['eax', 'edx']);
      if (!r) return;
      const L = this.label();
      this.emit(`mov ${r}, ${1 + rnd(5)}`, `${L}:`);
      this.block(1 + rnd(3), [r]);
      this.emit(`dec ${r}`, `jnz ${L}`);
    } else if (k < 54) {
      // call to a local function
      const F = this.label();
      const A = this.label();
      const withArg = chance(0.5);
      const frame = this.mode === 'reg' ? false : chance(0.5);
      if (withArg) this.emit(`push ${immText(4)}`);
      this.emit(`call ${F}`, `jmp ${A}`, `${F}:`);
      if (frame) {
        this.emit('push ebp', 'mov ebp, esp');
        if (chance(0.5)) {
          this.emit('sub esp, 8', `mov dword [ebp-4], ${immText(4)}`);
          const r = this.dst(4, []);
          if (r) this.emit(`add ${r}, [ebp-4]`);
        }
        if (withArg) {
          const r = this.dst(4, []);
          if (r) this.emit(`mov ${r}, [ebp+8]`);
        }
        const save = this.mode;
        this.mode = 'reg';
        const fx = this.fixed;
        this.fixed = () => ['esi', 'ebp'];
        this.block(1 + rnd(3), []);
        this.fixed = fx;
        this.mode = save;
        this.emit(chance(0.5) ? 'leave' : 'mov esp, ebp\npop ebp');
      } else {
        if (withArg) {
          const r = this.dst(4, []);
          if (r) this.emit(`mov ${r}, [esp+4]`);
        }
        this.block(1 + rnd(3), []);
      }
      this.emit(withArg ? 'ret 4' : 'ret', `${A}:`);
    } else if (k < 58) {
      const L = this.label();
      this.emit(`jecxz ${L}`);
      this.block(1 + rnd(2), []);
      this.emit(`${L}:`);
    } else {
      this.simple([]);
    }
  }
  build() {
    const n = 6 + rnd(18);
    for (let i = 0; i < n; i++) {
      if (chance(0.2)) this.structure();
      else this.simple([]);
    }
    while (this.depth >= 4) {
      const d = this.dst(4, []);
      this.emit(`pop ${d}`);
      this.depth -= 4;
    }
    if (this.depth === 2) {
      this.emit(`pop ${this.dst(2, [])}`);
      this.depth = 0;
    }
    return this.lines.join('\n').split('\n');
  }
}

function makeCase(id) {
  const mode = chance(0.7) ? 'mem' : 'reg';
  const regs = {};
  for (const r of ['eax', 'ebx', 'ecx', 'edx', 'esi', 'edi', 'ebp']) regs[r] = val32();
  if (mode === 'mem') {
    regs.esi = BUF;
    regs.ebp = EBP0;
  }
  regs.esp = LOCALS;
  let fl = 0x202;
  for (const b of [0, 2, 4, 6, 7, 11]) if (chance(0.5)) fl |= 1 << b;
  const buf = Array.from({ length: 64 }, () => rnd(256));
  const locals = Array.from({ length: 64 }, () => rnd(256));
  const lines = new Gen(mode, id).build();
  return { id, mode, regs, flags: fl, buf, locals, lines };
}

// ------------------------------------------------------------------ real CPU
function nasmLine(l) {
  return l.replace(/\b(byte|word|dword)\s+ptr\b/gi, '$1');
}

function buildBinary(cases, name) {
  const L = ['bits 32', 'global _start', 'buf equ 0x403000', 'section .text', '_start:'];
  for (const c of cases) {
    L.push(`; case ${c.id}`, `mov esp, 0x${LOCALS.toString(16)}`);
    L.push(`mov esi, init${c.id}`, 'mov edi, 0x403000', 'mov ecx, 16', 'rep movsd');
    L.push(`mov esi, init${c.id}+64`, `mov edi, 0x${LOCALS.toString(16)}`, 'mov ecx, 16', 'rep movsd');
    for (const r of ['eax', 'ebx', 'ecx', 'edx', 'esi', 'edi', 'ebp']) L.push(`mov ${r}, 0x${c.regs[r].toString(16)}`);
    L.push(`push dword 0x${c.flags.toString(16)}`, 'popfd');
    for (const l of c.lines) L.push(nasmLine(l));
    const base = `res+${c.idx * REC}`;
    ['eax', 'ebx', 'ecx', 'edx', 'esi', 'edi', 'ebp', 'esp'].forEach((r, i) => L.push(`mov [${base}+${i * 4}], ${r}`));
    L.push('pushfd', `pop dword [${base}+32]`);
    L.push('mov esi, 0x403000', `mov edi, ${base}+36`, 'mov ecx, 16', 'rep movsd');
    L.push(`mov esi, 0x${LOCALS.toString(16)}`, `mov edi, ${base}+100`, 'mov ecx, 16', 'rep movsd');
  }
  L.push(
    'mov esp, 0x19ff00',
    'mov esi, res',
    `mov edi, ${cases.length * REC}`,
    '.w:',
    'mov eax, 4', 'mov ebx, 1', 'mov ecx, esi', 'mov edx, edi', 'int 0x80',
    'test eax, eax', 'jle .x',
    'add esi, eax', 'sub edi, eax', 'jnz .w',
    '.x:',
    'mov eax, 1', 'xor ebx, ebx', 'int 0x80',
  );
  L.push('section .data');
  for (const c of cases) L.push(`init${c.id}: db ${[...c.buf, ...c.locals].join(',')}`);
  L.push('section .tbuf write', 'times 64 db 0', 'section .stk nobits write', 'resb 0x10000', 'section .bss', `res: resb ${cases.length * REC}`);
  const asm = path.join(tmp, name + '.asm');
  fs.writeFileSync(asm, L.join('\n') + '\n');
  execFileSync(NASM, ['-f', 'elf32', '-w-all', asm, '-o', asm + '.o']);
  execFileSync(LD, ['-m', 'elf_i386', '--section-start=.stk=0x190000', '--section-start=.tbuf=0x403000', asm + '.o', '-o', asm + '.bin']);
  return asm + '.bin';
}

function runReal(cases, name) {
  cases.forEach((c, i) => (c.idx = i));
  const bin = buildBinary(cases, name);
  const out = execFileSync(bin, [], { maxBuffer: 64 * 1024 * 1024 });
  if (out.length !== cases.length * REC) throw new Error(`short output ${out.length}`);
  return cases.map((c, i) => {
    const o = out.subarray(i * REC, (i + 1) * REC);
    const regs = {};
    ['eax', 'ebx', 'ecx', 'edx', 'esi', 'edi', 'ebp', 'esp'].forEach((r, k) => (regs[r] = o.readUInt32LE(k * 4)));
    return { regs, eflags: o.readUInt32LE(32), buf: Array.from(o.subarray(36, 100)), locals: Array.from(o.subarray(100, 164)) };
  });
}

// ------------------------------------------------------------------ emulator
const undefTally = {};
function runEmu(c) {
  const src = c.lines.join('\n') + '\nsection .data\nbuf times 64 db 0\n';
  const prog = E.assemble(src);
  const m = new E.Machine(prog, { maxSteps: 100000 });
  for (const r of ['eax', 'ebx', 'ecx', 'edx', 'esi', 'edi', 'ebp', 'esp']) m.setReg(r, c.regs[r]);
  m.setEflags(c.flags);
  m.writeBytes(BUF, c.buf);
  m.writeBytes(LOCALS, c.locals);
  let readsUndefined = false;
  while (!m.halted) {
    const r = m.step();
    if (r.readsUndefined) {
      readsUndefined = true;
      for (const f of r.readsUndefined) undefTally[`${f} by ${r.instr.mnemonic}`] = (undefTally[`${f} by ${r.instr.mnemonic}`] ?? 0) + 1;
    }
  }
  return {
    haltReason: m.haltReason,
    fault: m.fault,
    regs: m.regs,
    flags: m.flags,
    undef: new Set(m.undefinedFlags),
    buf: m.readBytes(BUF, 64),
    locals: m.readBytes(LOCALS, 64),
    readsUndefined,
    steps: m.steps,
  };
}

const FLAG_BITS = { CF: 0, PF: 2, AF: 4, ZF: 6, SF: 7, OF: 11 };
function compare(c, real, emu) {
  const diffs = [];
  if (emu.haltReason !== 'end') diffs.push(`emulator stopped with ${emu.haltReason}${emu.fault ? ': ' + emu.fault.message : ''}`);
  for (const r of ['eax', 'ebx', 'ecx', 'edx', 'esi', 'edi', 'ebp', 'esp'])
    if ((real.regs[r] >>> 0) !== (emu.regs[r] >>> 0)) diffs.push(`${r}: cpu=0x${real.regs[r].toString(16)} emu=0x${emu.regs[r].toString(16)}`);
  for (const [f, b] of Object.entries(FLAG_BITS)) {
    if (emu.undef.has(f)) continue;
    const rv = (real.eflags >>> b) & 1;
    if (rv !== emu.flags[f]) diffs.push(`${f}: cpu=${rv} emu=${emu.flags[f]}`);
  }
  for (let i = 0; i < 64; i++) if (real.buf[i] !== emu.buf[i]) { diffs.push(`buf[${i}]: cpu=0x${real.buf[i].toString(16)} emu=0x${emu.buf[i].toString(16)}`); break; }
  for (let i = 0; i < 64; i++) if (real.locals[i] !== emu.locals[i]) { diffs.push(`locals[${i}]: cpu=0x${real.locals[i].toString(16)} emu=0x${emu.locals[i].toString(16)}`); break; }
  return diffs;
}

// ------------------------------------------------------------------ main
const all = [];
for (let i = 0; i < CASES; i++) all.push(makeCase(i));
let pass = 0;
let fail = 0;
let skipped = 0;
let instrs = 0;
let steps = 0;
const failures = [];
for (let b = 0; b < all.length; b += BATCH) {
  const batch = all.slice(b, b + BATCH);
  let real;
  try {
    real = runReal(batch, `batch${b}`);
  } catch (e) {
    console.error(`batch ${b} failed on the real CPU: ${e.message}`);
    fail += batch.length;
    continue;
  }
  batch.forEach((c, i) => {
    let emu;
    try {
      emu = runEmu(c);
    } catch (e) {
      fail++;
      failures.push({ c, diffs: [`emulator/assembler threw: ${e.line ? 'line ' + e.line + ': ' : ''}${e.message}`] });
      return;
    }
    instrs += c.lines.filter((l) => !l.endsWith(':')).length;
    steps += emu.steps;
    if (emu.readsUndefined) {
      skipped++;
      return;
    }
    const d = compare(c, real[i], emu);
    if (d.length === 0) pass++;
    else {
      fail++;
      failures.push({ c, diffs: d });
    }
  });
}
console.log(`differential test (seed ${SEED}): ${pass}/${pass + fail} cases identical to the real CPU, ${skipped} skipped (read an undefined flag); ${instrs} instructions generated, ${steps} executed`);
if (verbose) console.log('undefined flag reads:', JSON.stringify(undefTally));
for (const f of failures.slice(0, verbose ? 50 : 8)) {
  console.log(`\n--- case ${f.c.id} (${f.c.mode}) regs=${JSON.stringify(Object.fromEntries(Object.entries(f.c.regs).map(([k, v]) => [k, '0x' + v.toString(16)])))} eflags=0x${f.c.flags.toString(16)}`);
  console.log(f.c.lines.map((l) => '    ' + l).join('\n'));
  console.log('  ' + f.diffs.join('\n  '));
}
fs.rmSync(tmp, { recursive: true, force: true });
process.exit(fail ? 1 : 0);
