#!/usr/bin/env node
// Byte-for-byte comparison of the MIHx01 x86 encoder with nasm.
// Usage: node scripts/x86/nasm-compare.mjs [--verbose]
// Builds a corpus of instruction forms and program blocks, assembles each with
// our assembler and with `nasm -f bin` (bits 32, org codeBase) and compares.

import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadEngine } from './load-engine.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const NASM = process.env.NASM || '/usr/bin/nasm';
const verbose = process.argv.includes('--verbose');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'mihx01-nasm-'));
const E = await loadEngine();

const R32 = ['eax', 'ecx', 'edx', 'ebx', 'esp', 'ebp', 'esi', 'edi'];
const R16 = ['ax', 'cx', 'dx', 'bx', 'sp', 'bp', 'si', 'di'];
const R8 = ['al', 'cl', 'dl', 'bl', 'ah', 'ch', 'dh', 'bh'];
const IMMS = ['0', '1', '2', '5', '0x7f', '0x80', '0xff', '0x100', '-1', '-2', '-128', '-129', '0x7fff', '0x8000', '0xffff',
  '0x12345678', '0x7fffffff', '0x80000000', '0xffffffff', "'A'", '1Fh', '0FFh', '101b', '-0x80000000', "'AB'", 'SIZE', 'SIZE*4'];
const MEMS = ['[eax]', '[ecx]', '[esp]', '[ebp]', '[esi]', '[edi]', '[ebx+4]', '[ebp+8]', '[ebp-4]', '[ebp-0x80]', '[ebp-0x81]',
  '[ebp+0x7f]', '[ebp+0x80]', '[esp+4]', '[esp-8]', '[esp+0x100]', '[eax+ebx]', '[eax+ebx*2]', '[ebx+esi*4]', '[ebx+esi*8+0x10]',
  '[ebp+eax*4-0x20]', '[esp+eax*4]', '[eax+esp]', '[ebx*4]', '[ebx*2]', '[ebx*8+0x1000]', '[esi*1]', '[eax*3]', '[ecx*5+8]',
  '[edi*9]', '[0x403000]', '[0x10]', '[nums]', '[nums+4]', '[nums+ecx*4]', '[buf+eax]', '[msg+ebx*2+1]', '[ebp+eax]',
  '[eax-0x7fffffff]', '[ebx+0x12345678]', '[ebp - 4]', '[4+ebp]', '[ecx*4+nums]', '[ebp+ARG]', '[esi+edi]', '[ebp+ebp]',
  '[edi+ebp*2]', '[esp+esp*1]'.replace('esp+esp*1', 'esp+ebp'), '[eax+0]', '[ebp+0]', '[esp+0]', '[-4+ebp]', '[ebx-0x80000000]'];
const DATA = `section .data
msg db "Hello", 0
nums dd 1, 2, 3, 4
buf times 64 db 0
w dw 0x1234
SIZE equ 10
ARG equ 8
`;

const ALU = ['add', 'or', 'adc', 'sbb', 'and', 'sub', 'xor', 'cmp'];
const SHIFTS = ['shl', 'sal', 'shr', 'sar', 'rol', 'ror', 'rcl', 'rcr'];
const CCS = ['o', 'no', 'b', 'c', 'nae', 'ae', 'nb', 'nc', 'e', 'z', 'ne', 'nz', 'be', 'na', 'a', 'nbe', 's', 'ns', 'p', 'pe', 'np', 'po', 'l', 'nge', 'ge', 'nl', 'le', 'ng', 'g', 'nle'];
const SZ = { 1: 'byte ptr', 2: 'word ptr', 4: 'dword ptr' };

function immValue(s) {
  const t = s.trim();
  if (t === 'SIZE') return 10;
  if (t === 'SIZE*4') return 40;
  if (/^'.*'$/.test(t)) { let v = 0; const c = t.slice(1, -1); for (let i = c.length - 1; i >= 0; i--) v = v * 256 + c.charCodeAt(i); return v; }
  if (/^-/.test(t)) return -immValue(t.slice(1));
  if (/h$/i.test(t)) return parseInt(t.slice(0, -1), 16);
  if (/^[01]+b$/i.test(t)) return parseInt(t.slice(0, -1), 2);
  return Number(t);
}
function fits(s, size) {
  const v = immValue(s);
  if (size === 1) return v >= -128 && v <= 255;
  if (size === 2) return v >= -32768 && v <= 65535;
  return v >= -0x80000000 && v <= 0xffffffff;
}

// ---------------------------------------------------------------- corpus of single instructions
function singleForms() {
  const L = [];
  const regsOf = { 4: R32, 2: R16, 1: R8 };
  for (const op of [...ALU, 'mov', 'test']) {
    for (const size of [4, 2, 1]) {
      const regs = regsOf[size];
      for (const a of regs) for (const b of [regs[0], regs[3], regs[5]]) L.push(`${op} ${a}, ${b}`);
      for (const a of regs) for (const im of IMMS) if (fits(im, size)) L.push(`${op} ${a}, ${im}`);
      for (const m of MEMS) {
        L.push(`${op} ${SZ[size]} ${m}, ${size === 1 ? '0x12' : size === 2 ? '0x1234' : '0x12345678'}`);
        L.push(`${op} ${SZ[size]} ${m}, ${size === 1 ? '-1' : '5'}`);
        L.push(`${op} ${m}, ${regs[2]}`);
        L.push(`${op} ${regs[0]}, ${m}`);
        L.push(`${op} ${regs[7]}, ${SZ[size]} ${m}`);
      }
    }
  }
  // moffs forms and labels as immediates
  L.push('mov eax, [0x403000]', 'mov al, [msg]', 'mov [nums], eax', 'mov ax, [w]', 'mov [w], ax', 'mov [msg+1], al', 'mov eax, msg',
    'mov ecx, nums+8', 'push msg', 'mov dword [buf], msg', 'mov eax, [nums+8]', 'mov eax, dword ptr [nums+8]', 'mov ebx, [nums]',
    'mov eax, offset msg', 'cmp eax, SIZE', 'mov byte [buf+SIZE], 0', 'mov eax, $$', 'mov ax, -1', 'mov al, -1', 'mov ah, 0xff');
  for (const size of [4, 2, 1]) {
    const regs = regsOf[size];
    for (const a of regs) for (const b of regs) L.push(`xchg ${a}, ${b}`);
    for (const m of MEMS.slice(0, 12)) L.push(`xchg ${m}, ${regs[1]}`, `xchg ${regs[3]}, ${m}`);
  }
  for (const op of ['movzx', 'movsx']) {
    for (const d of R32) for (const s of [...R8, ...R16]) L.push(`${op} ${d}, ${s}`);
    for (const d of R16) for (const s of R8) L.push(`${op} ${d}, ${s}`);
    for (const m of MEMS) L.push(`${op} eax, byte ptr ${m}`, `${op} ecx, word ${m}`, `${op} dx, byte ${m}`);
  }
  for (const r of [...R32, ...R16]) for (const m of MEMS) L.push(`lea ${r}, ${m}`);
  for (const op of ['inc', 'dec', 'not', 'neg', 'mul', 'imul', 'div', 'idiv']) {
    for (const r of [...R32, ...R16, ...R8]) L.push(`${op} ${r}`);
    for (const m of MEMS) for (const s of [4, 2, 1]) L.push(`${op} ${SZ[s]} ${m}`);
  }
  for (const d of [...R32, ...R16]) {
    const is32 = R32.includes(d);
    for (const s of is32 ? R32 : R16) L.push(`imul ${d}, ${s}`);
    for (const m of MEMS.slice(0, 20)) L.push(`imul ${d}, ${m}`);
    for (const im of ['0', '1', '5', '-1', '127', '128', '-128', '-129', '1000', '0x7fff', '0x12345678', 'SIZE']) {
      if (!fits(im, is32 ? 4 : 2)) continue;
      L.push(`imul ${d}, ${im}`, `imul ${d}, ${is32 ? 'ebx' : 'bx'}, ${im}`, `imul ${d}, ${is32 ? 'dword' : 'word'} [ebp-8], ${im}`);
    }
  }
  for (const op of SHIFTS) {
    for (const r of [...R32, ...R16, ...R8]) for (const c of ['1', 'cl', '0', '2', '7', '31', '0xff', '33']) L.push(`${op} ${r}, ${c}`);
    for (const m of MEMS.slice(0, 16)) for (const s of [4, 2, 1]) L.push(`${op} ${SZ[s]} ${m}, 1`, `${op} ${SZ[s]} ${m}, cl`, `${op} ${SZ[s]} ${m}, 3`);
  }
  for (const r of [...R32, ...R16]) L.push(`push ${r}`, `pop ${r}`);
  for (const im of IMMS) L.push(`push ${im}`);
  L.push('push word 5', 'push word 0x1234', 'push dword 5', 'push dword 0x12345678');
  for (const m of MEMS) L.push(`push dword ${m}`, `pop dword ${m}`, `push word ${m}`, `pop word ${m}`, `push ${SZ[4]} ${m}`);
  for (const op of ['call', 'jmp']) {
    for (const r of R32) L.push(`${op} ${r}`);
    for (const m of MEMS) L.push(`${op} dword ${m}`, `${op} ${m}`);
  }
  L.push('ret', 'ret 4', 'ret 0x10', 'ret 0', 'retn', 'leave', 'nop', 'hlt', 'cdq', 'cwd', 'cwde', 'cbw', 'clc', 'stc', 'cmc', 'int3', 'int 3', 'ret 0xffff');
  for (const c of CCS) for (const t of ['al', 'bh', 'byte [ebx]', 'byte ptr [ebp-1]', 'byte [nums+ecx]']) L.push(`set${c} ${t}`);
  return L;
}

// ---------------------------------------------------------------- program corpus
function branchPrograms() {
  const P = [];
  const nops = (n) => Array(n).fill('nop').join('\n');
  for (const n of [0, 1, 120, 123, 124, 125, 126, 127, 128, 129, 130, 200]) {
    P.push([`jmp fwd ${n}`, `jmp L\n${nops(n)}\nL: nop`]);
    P.push([`jz fwd ${n}`, `jz L\n${nops(n)}\nL: nop`]);
    P.push([`jmp back ${n}`, `L: ${nops(Math.max(1, n)).replace(/\n/g, '\n')}\njmp L`]);
    P.push([`jnz back ${n}`, `L:\n${nops(n)}\njnz L`]);
    P.push([`call fwd ${n}`, `call F\n${nops(n)}\nF: ret`]);
    P.push([`call back ${n}`, `F: ret\n${nops(n)}\ncall F`]);
    if (n <= 125) P.push([`loop back ${n}`, `L:\n${nops(n)}\nloop L`]);
    if (n <= 127) P.push([`jecxz fwd ${n}`, `jecxz L\n${nops(n)}\nL: nop`]);
  }
  P.push(['all jcc short', CCS.map((c, i) => `j${c} T${i}\nT${i}: nop`).join('\n')]);
  P.push(['all jcc near', CCS.map((c, i) => `j${c} T${i}\n${nops(130)}\nT${i}: nop`).join('\n')]);
  P.push(['all jcc back', CCS.map((c, i) => `T${i}: nop\nj${c} T${i}`).join('\n')]);
  P.push(['jmp short forced', 'jmp short L\nnop\nL: nop']);
  P.push(['jmp near forced', 'jmp near L\nnop\nL: nop']);
  P.push(['jz near forced', 'jz near L\nnop\nL: nop']);
  P.push(['jmp $', 'nop\njmp $']);
  P.push(['jmp numeric', 'jmp 0x401000\njz 0x401000\ncall 0x401000']);
  // chains where jump sizes depend on each other
  for (const k of [55, 58, 60, 61, 62, 63, 64]) {
    P.push([`chain ${k}`, `jmp A\n${nops(k)}\njmp B\n${nops(k)}\nA: jmp C\n${nops(k)}\nB: nop\n${nops(k)}\nC: nop`]);
    P.push([`nest ${k}`, `jz A\njz B\n${nops(k)}\njz C\n${nops(k)}\nA: nop\nB: nop\n${nops(4)}\nC: nop`]);
  }
  // local labels
  P.push(['local labels', 'f1:\n.l: dec ecx\njnz .l\nret\nf2:\n.l: inc ecx\njnz .l\nret\ncall f1\ncall f2']);
  return P;
}

const LESSON_PROGRAMS = [
  ['classic 1', 'mov eax, 5\nadd eax, 3\nmov ebx, eax'],
  ['xor/or', 'xor eax, eax\nor eax, 0x7575'],
  ['shl', 'mov eax, 0xA\nshl eax, 2'],
  ['ror', 'mov bl, 0xA\nror bl, 2'],
  ['loop sum', 'mov ecx, 5\nxor eax, eax\ntop:\n  add eax, ecx\n  loop top\nhlt'],
  ['function', `push 7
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
  ret`],
  ['locals', `push ebp
mov ebp, esp
sub esp, 0x10
mov dword ptr [ebp-4], 1
mov dword ptr [ebp-8], 2
mov eax, [ebp-4]
add eax, [ebp-8]
mov [ebp-0xc], eax
leave
ret`],
  ['array sum', `section .text
  mov esi, nums
  xor ecx, ecx
  xor eax, eax
next:
  add eax, [esi+ecx*4]
  inc ecx
  cmp ecx, COUNT
  jl next
  mov [total], eax
  hlt
section .data
nums dd 10, 20, 30, 40
COUNT equ ($ - nums) / 4
total dd 0`],
  ['strlen', `  mov esi, msg
  xor ecx, ecx
again:
  cmp byte ptr [esi+ecx], 0
  je done
  inc ecx
  jmp again
done:
  mov eax, ecx
  ret
section .data
msg db 'Hello, reverser!', 0
len equ $ - msg`],
  ['xor decode', `  mov ecx, len
  mov esi, enc
dec_loop:
  xor byte [esi], 0x5A
  inc esi
  loop dec_loop
  hlt
section .data
enc db 0x12, 0x3f, 0x36, 0x36, 0x35
len equ $ - enc
tbl dd dec_loop, enc, 0
words dw 1, 2, 'ab'
pad times 3 db 0x90
qq dd 'ABCD', -1, 0xffffffff
bk db \`a\\n\\t\\x41\`, 0`],
  ['idiv', 'mov eax, -7\ncdq\nmov ecx, 2\nidiv ecx\nmov eax, 100\nxor edx, edx\nmov ebx, 7\ndiv ebx'],
  ['switch table', `  mov eax, 2
  jmp dword [table+eax*4]
c0: mov ebx, 10
  jmp out
c1: mov ebx, 20
  jmp out
c2: mov ebx, 30
out: hlt
section .data
table dd c0, c1, c2`],
  ['recursion', `  push 5
  call fact
  add esp, 4
  hlt
fact:
  push ebp
  mov ebp, esp
  mov eax, [ebp+8]
  cmp eax, 1
  jbe .base
  dec eax
  push eax
  call fact
  add esp, 4
  imul eax, [ebp+8]
.base:
  pop ebp
  ret`],
  ['mixed sizes', 'mov al, 0xff\nmov ah, 1\nmov ax, 0x1234\nmovzx ebx, al\nmovsx ecx, ah\nmovsx edx, word ptr [w]\nsete al\nsetg byte [msg]\n' + DATA],
];

function importPrograms() {
  return [
    ['imports', `push 0
push msg
push msg
push 0
call MessageBoxA
push a
push b
call strcmp
add esp, 8
test eax, eax
jnz bad
call ExitProcess
bad: hlt
section .data
msg db "hi", 0
a db "x", 0
b db "y", 0`, ['MessageBoxA', 'strcmp', 'ExitProcess']],
  ];
}

function lessonBlocks() {
  const out = [];
  const dir = path.join(root, 'src/content');
  const walk = (d) => {
    if (!fs.existsSync(d)) return;
    for (const f of fs.readdirSync(d)) {
      const p = path.join(d, f);
      if (fs.statSync(p).isDirectory()) walk(p);
      else if (/\.mdx?$/.test(f)) {
        const text = fs.readFileSync(p, 'utf8');
        const re = /```asm-run[^\n]*\n([\s\S]*?)```/g;
        let m;
        let k = 0;
        while ((m = re.exec(text))) out.push([`${path.relative(root, p)} #${++k}`, m[1]]);
      }
    }
  };
  walk(dir);
  return out;
}

// ---------------------------------------------------------------- nasm translation
function nasmify(line) {
  return line.replace(/\b(byte|word|dword)\s+ptr\b/gi, '$1').replace(/\boffset\s+/gi, '');
}

function splitSections(src) {
  const code = [];
  const data = [];
  let sec = 'text';
  for (const line of src.split('\n')) {
    const t = line.replace(/;.*$/, '').trim().toLowerCase();
    if (/^(section|segment)\s+\.?(text|code)\b/.test(t)) { sec = 'text'; code.push(''); data.push(''); continue; }
    if (/^(section|segment)\s+\.?(data|bss|rdata)\b/.test(t)) { sec = 'data'; code.push(''); data.push(''); continue; }
    (sec === 'text' ? code : data).push(line);
    (sec === 'text' ? data : code).push('');
  }
  return { code, data };
}

function definedNames(lines) {
  const s = new Set();
  for (const l of lines) {
    const m = l.replace(/;.*$/, '').match(/^\s*([A-Za-z_.?@][\w.?@$#~]*)(:?)(?:\s+(equ|db|dw|dd|times|resb|resd|resw)\b)?/i);
    if (m && (m[2] || m[3])) s.add(m[1]);
  }
  return s;
}

function runNasm(text, name) {
  const f = path.join(tmp, name.replace(/[^\w]/g, '_') + '.asm');
  const o = f.replace(/\.asm$/, '.bin');
  fs.writeFileSync(f, text);
  try {
    execFileSync(NASM, ['-f', 'bin', '-w-all', f, '-o', o], { stdio: ['ignore', 'ignore', 'pipe'] });
  } catch (e) {
    return { error: String(e.stderr || e.message) };
  }
  return { bytes: fs.readFileSync(o) };
}

const results = { cases: 0, pass: 0, fail: 0, dataCases: 0, dataPass: 0, failures: [] };

function hexs(arr) {
  return Array.from(arr, (b) => b.toString(16).padStart(2, '0')).join(' ');
}

function compareProgram(name, src, imports, countAs) {
  let prog;
  try {
    prog = E.assemble(src, imports ? { imports } : {});
  } catch (e) {
    results.fail++;
    results.failures.push(`${name}: our assembler rejected it: line ${e.line}: ${e.message}`);
    return;
  }
  const { code, data } = splitSections(src);
  const codeNames = definedNames(code);
  const dataNames = definedNames(data);
  // code file
  const cl = ['bits 32', `org 0x${prog.codeBase.toString(16)}`];
  for (const l of code) {
    let t = nasmify(l);
    if (imports) for (const imp of prog.imports) t = t.replace(new RegExp(`\\b(call|jmp)\\s+${imp.name}\\b`), `$1 [0x${imp.slot.toString(16)}]`);
    cl.push(t);
  }
  for (const [n, v] of prog.labels) if (dataNames.has(n) && !codeNames.has(n)) cl.push(`${n}: equ 0x${v.toString(16)}`);
  for (const [n, v] of prog.constants) if (dataNames.has(n) && !codeNames.has(n)) cl.push(`${n}: equ 0x${(v >>> 0).toString(16)}`);
  const nc = runNasm(cl.join('\n') + '\n', name + '_code');
  const nInstr = countAs ?? prog.instructions.length;
  results.cases += nInstr;
  if (nc.error) {
    results.fail += nInstr;
    results.failures.push(`${name}: nasm rejected the code: ${nc.error.split('\n').slice(0, 3).join(' | ')}`);
    return;
  }
  const ours = prog.code;
  const theirs = nc.bytes;
  let bad = 0;
  for (const ins of prog.instructions) {
    const off = ins.addr - prog.codeBase;
    const t = theirs.subarray(off, off + ins.size);
    const same = t.length === ins.size && ins.bytes.every((b, i) => b === t[i]);
    if (!same) {
      bad++;
      if (results.failures.length < 60) results.failures.push(`${name}: line ${ins.line} "${src.split('\n')[ins.line - 1].trim()}" ours=${hexs(ins.bytes)} nasm=${hexs(theirs.subarray(off, off + Math.max(ins.size, 6)))}`);
      if (countAs === undefined) break; // later addresses are shifted
    }
  }
  if (ours.length !== theirs.length && bad === 0) {
    bad = 1;
    results.failures.push(`${name}: total size ours=${ours.length} nasm=${theirs.length}`);
  }
  if (countAs === undefined) {
    if (bad) results.fail += nInstr;
    else results.pass += nInstr;
  } else {
    results.fail += bad;
    results.pass += nInstr - bad;
  }
  // data file
  if (prog.data.length > 0) {
    results.dataCases++;
    const dl = ['bits 32', `org 0x${prog.dataBase.toString(16)}`];
    for (const l of data) dl.push(nasmify(l));
    for (const [n, v] of prog.labels) if (codeNames.has(n) && !dataNames.has(n)) dl.push(`${n}: equ 0x${v.toString(16)}`);
    for (const [n, v] of prog.constants) if (codeNames.has(n) && !dataNames.has(n)) dl.push(`${n}: equ 0x${(v >>> 0).toString(16)}`);
    const nd = runNasm(dl.join('\n') + '\n', name + '_data');
    if (nd.error) results.failures.push(`${name}: nasm rejected the data: ${nd.error.split('\n')[0]}`);
    else if (Buffer.compare(Buffer.from(prog.data), nd.bytes) !== 0)
      results.failures.push(`${name}: data differs ours=${hexs(prog.data.subarray(0, 48))} nasm=${hexs(nd.bytes.subarray(0, 48))}`);
    else results.dataPass++;
  }
}

// singles: chunks of 400 lines, each line one instruction. A size mismatch
// would shift the rest of a chunk, so a failing chunk is re-checked line by line.
const singles = singleForms();
for (let i = 0; i < singles.length; i += 400) {
  const chunk = singles.slice(i, i + 400);
  const snap = JSON.stringify(results);
  compareProgram(`singles#${i / 400}`, chunk.join('\n') + '\n' + DATA, null, chunk.length);
  if (results.fail !== JSON.parse(snap).fail || results.failures.length !== JSON.parse(snap).failures.length) {
    Object.assign(results, JSON.parse(snap));
    for (const line of chunk) compareProgram(`single`, line + '\n' + DATA, null, 1);
  }
}
for (const [name, src] of branchPrograms()) compareProgram(name, src, null);
for (const [name, src] of LESSON_PROGRAMS) compareProgram(name, src, null);
for (const [name, src, imps] of importPrograms()) compareProgram(name, src, imps);
const blocks = lessonBlocks();
for (const [name, src] of blocks) compareProgram(name, src, null);

console.log(`nasm byte-compare: ${results.pass}/${results.cases} instructions identical (${singles.length} single forms, ${branchPrograms().length + LESSON_PROGRAMS.length + importPrograms().length} programs, ${blocks.length} lesson blocks); data sections ${results.dataPass}/${results.dataCases} identical`);
if (results.failures.length) {
  console.log('Failures:');
  for (const f of results.failures.slice(0, verbose ? 1000 : 40)) console.log('  ' + f);
}
fs.rmSync(tmp, { recursive: true, force: true });
process.exit(results.fail || results.dataPass !== results.dataCases ? 1 : 0);
