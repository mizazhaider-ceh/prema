// Runs the nasm byte-compare and the real-CPU differential test when the
// tools are installed (nasm, ld with elf_i386, a CPU that runs 32-bit ELF).
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const root = path.resolve(__dirname, '../..');
const hasNasm = fs.existsSync(process.env.NASM || '/usr/bin/nasm');
const hasLd = fs.existsSync(process.env.LD || '/usr/bin/ld');

function runScript(name: string, args: string[] = []): string {
  return execFileSync(process.execPath, [path.join(root, 'scripts/x86', name), ...args], { cwd: root, encoding: 'utf8' });
}

describe.skipIf(!hasNasm)('nasm byte-for-byte comparison', () => {
  it('every corpus instruction and program block encodes like nasm', () => {
    const out = runScript('nasm-compare.mjs');
    const m = out.match(/(\d+)\/(\d+) instructions identical/);
    expect(m).not.toBeNull();
    expect(m![1]).toBe(m![2]);
    expect(Number(m![2])).toBeGreaterThan(30000);
  }, 120000);
});

describe.skipIf(!hasNasm || !hasLd)('differential test against the real CPU', () => {
  it('random sequences give identical registers, flags and memory', () => {
    const out = runScript('diff-test.mjs', ['--cases', '2400']);
    const m = out.match(/(\d+)\/(\d+) cases identical/);
    expect(m).not.toBeNull();
    expect(m![1]).toBe(m![2]);
    expect(Number(m![2])).toBeGreaterThan(2000);
  }, 300000);
});
