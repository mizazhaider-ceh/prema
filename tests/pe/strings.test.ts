import { randomBytes } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { extractStrings, formatGnuStyle, type ExtractedString } from '../../src/engine/bytes/strings';
import { parsePE } from '../../src/engine/pe/parse';
import { peLocator, offsetToRva } from '../../src/engine/pe/address';
import { runText, samplesOnDisk, tempFile } from './helpers';

/** Parses `strings -t d` output: "%7d %s" per line. Strings never contain newlines. */
function parseGnu(out: string): { offset: number; text: string }[] {
  return out
    .split('\n')
    .filter((l) => l.length > 0)
    .map((l) => {
      const m = /^\s*(\d+) (.*)$/s.exec(l);
      if (!m) throw new Error('bad line ' + JSON.stringify(l));
      return { offset: Number(m[1]), text: m[2] };
    });
}

const pick = (list: ExtractedString[]) => list.map((s) => ({ offset: s.offset, text: s.text }));

describe('strings vs GNU strings', () => {
  const files = samplesOnDisk();
  const rnd = new Uint8Array(randomBytes(200000));
  // sprinkle printable runs, tabs and UTF-16 runs into random data
  for (let i = 0; i < 2000; i++) {
    const p = Math.floor(Math.random() * (rnd.length - 40));
    const n = 3 + Math.floor(Math.random() * 12);
    const wide = Math.random() < 0.5;
    for (let k = 0; k < n; k++) {
      const c = Math.random() < 0.1 ? 9 : 0x20 + Math.floor(Math.random() * 95);
      if (wide) { rnd[p + k * 2] = c; rnd[p + k * 2 + 1] = 0; } else rnd[p + k] = c;
    }
  }
  const all = [...files, { name: 'random.bin', bytes: rnd, path: tempFile('random.bin', rnd) }];
  for (const f of all) {
    it(`${f.name}: ASCII identical to strings -a -n 4 -t d`, () => {
      const gnu = parseGnu(runText('strings', ['-a', '-n', '4', '-t', 'd', f.path]));
      const mine = pick(extractStrings(f.bytes, { encodings: ['ascii'] }));
      expect(mine.length).toBe(gnu.length);
      expect(mine).toEqual(gnu);
    });
    it(`${f.name}: UTF-16LE identical to strings -a -el -n 4 -t d`, () => {
      const gnu = parseGnu(runText('strings', ['-a', '-el', '-n', '4', '-t', 'd', f.path]));
      const mine = pick(extractStrings(f.bytes, { encodings: ['utf-16le'] }));
      expect(mine).toEqual(gnu);
    });
  }
  it('min length 8 matches too', () => {
    const f = files[0];
    const gnu = parseGnu(runText('strings', ['-a', '-n', '8', '-t', 'd', f.path]));
    expect(pick(extractStrings(f.bytes, { encodings: ['ascii'], minLength: 8 }))).toEqual(gnu);
  });
  it('formatGnuStyle reproduces the GNU text output', () => {
    const f = files[0];
    const gnu = runText('strings', ['-a', '-n', '4', '-t', 'd', f.path]).replace(/\n$/, '');
    expect(formatGnuStyle(extractStrings(f.bytes, { encodings: ['ascii'] }))).toBe(gnu);
  });
});

describe('trainer01 strings content and PE locations', () => {
  const f = samplesOnDisk().find((s) => s.name === 'trainer01.exe')!;
  const pe = parsePE(f.bytes);
  const list = extractStrings(f.bytes, { locate: peLocator(pe) });
  const find = (t: string, enc?: string) => list.find((s) => s.text.includes(t) && (!enc || s.encoding === enc));
  it('finds the planted indicators', () => {
    expect(find('MIH{str1ngs_are_evidence}', 'ascii')).toBeTruthy();
    expect(find('MIH{wide_strings_too}', 'utf-16le')).toBeTruthy();
    expect(find('http://update.example.com/check', 'ascii')).toBeTruthy();
    expect(find('Software\\Microsoft\\Windows\\CurrentVersion\\Run', 'ascii')).toBeTruthy();
    expect(find('notes_sync.log', 'ascii')).toBeTruthy();
    expect(find('MIHx01 Training', 'utf-16le')?.section).toBe('.rsrc');
  });
  it('attaches section and RVA consistent with offsetToRva', () => {
    const s = find('MIH{str1ngs_are_evidence}', 'ascii')!;
    expect(s.section).toBe('.rdata');
    expect(s.rva).toBe(offsetToRva(pe, s.offset).value);
    expect(list.some((x) => x.section === null && x.offset < 0x400)).toBe(true); // header strings
  });
});
