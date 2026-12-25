// Logic behind the static widgets: every number must equal what the engines compute.
import { describe, it, expect } from 'vitest';
import { SAMPLES, sampleBytes, findSample } from '../../src/samples/samples';
import { parsePE, rvaToOffset, offsetToRva, rvaToVa, sectionRvaSpan, type PEFile } from '../../src/engine/pe';
import { base64Encode, sha256, md5 } from '../../src/engine/bytes';
import { parseNumber, views, toSigned } from '../../src/widgets/static/baseLogic';
import { encodeAll, charBreakdown, base64OfText, base64Groups } from '../../src/widgets/static/encodingLogic';
import { PE_FIELD_NOTES, fieldNote } from '../../src/widgets/static/pe-field-notes';
import { allFields } from '../../src/widgets/static/shared/regions';
import { convertAddress, makeQuestion, checkAnswer } from '../../src/widgets/static/addressLogic';
import { triageSync, runTriage, triageReport } from '../../src/widgets/static/triageLogic';
import { analyzeStrings, entropyProfile, packingVerdict, autoBlockSize, sortAnomalies } from '../../src/widgets/static/shared/analysis';
import { teachSteps } from '../../src/widgets/static/StringAnalyzer';
import { buildTree } from '../../src/widgets/static/PeExplorer';
import { hiddenImportHints } from '../../src/widgets/static/ImportExplorer';
import { interpretEntropy } from '../../src/widgets/static/EntropyViewer';

const bytesOf = (n: string) => sampleBytes(findSample(n)!);
const peOf = (n: string) => parsePE(bytesOf(n));
const hexs = (b: ArrayLike<number>) => Array.from(b, (x) => x.toString(16).toUpperCase().padStart(2, '0')).join(' ');

describe('base converter', () => {
  it('0xFFFFFFFF is -1 signed at 32 bits', () => {
    const p = parseNumber('FFFFFFFF', 16, 32);
    expect(p.value).toBe(0xffffffffn);
    const v = views(p.value!, 32);
    expect(v.signed).toBe('-1');
    expect(v.unsigned).toBe('4294967295');
    expect(v.bytesLE).toEqual([0xff, 0xff, 0xff, 0xff]);
  });
  it('0x80 is -128 as a signed byte and 128 unsigned', () => {
    const v = views(0x80n, 8);
    expect(v.signed).toBe('-128');
    expect(v.unsigned).toBe('128');
    expect(toSigned(0x80n, 8)).toBe(-128n);
  });
  it('negative decimal input is stored as two\'s complement', () => {
    expect(parseNumber('-1', 10, 16).value).toBe(0xffffn);
    expect(parseNumber('-128', 10, 8).value).toBe(0x80n);
    expect(parseNumber('-129', 10, 8).truncated).toBe(true);
  });
  it('little-endian byte breakdown of 0x11223344', () => {
    expect(views(0x11223344n, 32).bytesLE).toEqual([0x44, 0x33, 0x22, 0x11]);
    expect(views(0x7fn, 8).bin).toBe('0111 1111');
    expect(views(0x10n, 16).oct).toBe('0o20');
  });
  it('rejects bad digits and drops high bits', () => {
    expect(parseNumber('12G', 16, 32).error).not.toBeNull();
    const t = parseNumber('1FF', 16, 8);
    expect(t.value).toBe(0xffn);
    expect(t.truncated).toBe(true);
  });
});

describe('encodings', () => {
  it('"A" in UTF-16LE is 41 00', () => {
    expect(hexs(encodeAll('A').utf16le)).toBe('41 00');
    expect(hexs(encodeAll('A').utf16be)).toBe('00 41');
    expect(hexs(encodeAll('A', true).utf16le)).toBe('41 00 00 00');
    expect(hexs(encodeAll('A', true).ascii)).toBe('41 00');
  });
  it('"é" in UTF-8 is C3 A9 and is flagged as non-ASCII', () => {
    expect(hexs(encodeAll('é').utf8)).toBe('C3 A9');
    expect(encodeAll('é').nonAscii).toBe(1);
    const c = charBreakdown('é')[0];
    expect(c.label).toBe('U+00E9');
    expect(c.ascii).toBeNull();
    expect(hexs(c.utf16le)).toBe('E9 00');
  });
  it('an emoji is 4 bytes in UTF-8 and a surrogate pair in UTF-16', () => {
    const c = charBreakdown('😀')[0];
    expect(c.label).toBe('U+1F600');
    expect(hexs(c.utf8)).toBe('F0 9F 98 80');
    expect(hexs(c.utf16le)).toBe('3D D8 00 DE');
    expect(hexs(c.utf16be)).toBe('D8 3D DE 00');
  });
  it('base64("Man") is "TWFu", with 3-to-4 grouping and padding', () => {
    expect(base64OfText('Man')).toBe('TWFu');
    expect(base64OfText('Ma')).toBe('TWE=');
    expect(base64OfText('M')).toBe('TQ==');
    const g = base64Groups(new TextEncoder().encode('Man'));
    expect(g).toHaveLength(1);
    expect(g[0].indices).toEqual([19, 22, 5, 46]);
    expect(g[0].chars.join('')).toBe('TWFu');
    expect(base64Groups(new TextEncoder().encode('M'))[0].chars.join('')).toBe('TQ==');
  });
});

describe('pe-field-notes', () => {
  it('covers at least 40 fields, each fully written', () => {
    const notes = Object.values(PE_FIELD_NOTES);
    expect(notes.length).toBeGreaterThanOrEqual(40);
    for (const n of notes) {
      for (const k of ['size', 'meaning', 'loader', 'why', 'mistakes'] as const) expect(n[k].length, `${n.name}.${k}`).toBeGreaterThan(5);
    }
  });
  it('every note names a field the engine really parses', () => {
    const names = new Set<string>();
    for (const s of SAMPLES) for (const lf of allFields(parsePE(sampleBytes(s)))) names.add(`${lf.noteGroup}.${lf.field.name}`);
    for (const key of Object.keys(PE_FIELD_NOTES)) expect(names.has(key), key).toBe(true);
  });
  it('the most important fields have notes', () => {
    for (const [g, f] of [['DOS', 'e_magic'], ['DOS', 'e_lfanew'], ['NT', 'Signature'], ['COFF', 'Machine'], ['COFF', 'Characteristics'], ['OPT', 'AddressOfEntryPoint'],
      ['OPT', 'ImageBase'], ['OPT', 'DllCharacteristics'], ['OPT', 'SizeOfImage'], ['SEC', 'VirtualAddress'], ['SEC', 'PointerToRawData'], ['SEC', 'Characteristics'], ['DD', 'VirtualAddress']]) {
      expect(fieldNote(g, f), `${g}.${f}`).not.toBeNull();
    }
  });
});

describe('address converter', () => {
  const check = (pe: PEFile, rva: number) => {
    const c = convertAddress(pe, 'rva', BigInt(rva));
    const off = rvaToOffset(pe, rva);
    expect(c.offset, `rva ${rva.toString(16)}`).toBe(off.value);
    expect(c.region).toBe(off.region);
    expect(c.va).toBe(rvaToVa(pe, rva).value);
    if (c.offset !== null) expect(c.steps.at(-1)!.eq).toContain('0x' + c.offset.toString(16).toUpperCase());
    // VA input gives the same answer
    const v = convertAddress(pe, 'va', pe.optionalHeader!.imageBase + BigInt(rva));
    expect(v.offset).toBe(off.value);
    expect(v.rva).toBe(rva);
  };
  for (const s of SAMPLES) {
    it(`steps equal engine conversions for ${s.name}`, () => {
      const pe = parsePE(sampleBytes(s));
      const oh = pe.optionalHeader!;
      const rvas = new Set<number>([0, 0x3c, oh.sizeOfHeaders - 1]);
      for (const sec of pe.sections) {
        const span = sectionRvaSpan(pe, sec);
        for (const r of [span.start, span.start + 1, span.start + Math.floor((span.end - span.start) / 2), span.end - 1, sec.virtualAddress + sec.sizeOfRawData]) rvas.add(r);
      }
      for (let r = 0; r < oh.sizeOfImage; r += 0x1f3) rvas.add(r);
      for (const r of rvas) if (r >= 0 && r < oh.sizeOfImage) check(pe, r);
      for (let off = 0; off < pe.size; off += 0x97) {
        const c = convertAddress(pe, 'offset', BigInt(off));
        const e = offsetToRva(pe, off);
        expect(c.rva, `off ${off.toString(16)}`).toBe(e.value);
        expect(c.region).toBe(e.region);
        if (e.value !== null) {
          expect(c.va).toBe(oh.imageBase + BigInt(e.value));
          expect(c.steps.at(-1)!.eq).toContain('0x' + (oh.imageBase + BigInt(e.value)).toString(16).toUpperCase());
        }
      }
    });
  }
  it('trainer01.exe entry point worked example', () => {
    const pe = peOf('trainer01.exe');
    const c = convertAddress(pe, 'va', 0x4013e0n);
    expect(c.rva).toBe(0x13e0);
    expect(c.offset).toBe(0x7e0);
    expect(c.section?.name).toBe('.text');
    expect(c.steps.map((s) => s.eq).filter(Boolean)).toEqual(['0x4013E0 - 0x400000 = 0x13E0', '0x13E0 - 0x1000 = 0x3E0', '0x400 + 0x3E0 = 0x7E0']);
  });
  it('handles headers, memory-only tails, overlay and an ASLR base', () => {
    const pe = peOf('overlay.exe');
    expect(convertAddress(pe, 'rva', 0x3cn).offset).toBe(0x3c);
    const bss = pe.sections.find((s) => s.name === '.bss')!;
    const m = convertAddress(pe, 'rva', BigInt(bss.virtualAddress + 4));
    expect(m.region).toBe('memory-only');
    expect(m.offset).toBeNull();
    const o = convertAddress(pe, 'offset', BigInt(pe.overlay!.offset + 1));
    expect(o.region).toBe('overlay');
    expect(o.rva).toBeNull();
    const moved = convertAddress(pe, 'va', 0x12a13e0n, 0x1290000n);
    expect(moved.rva).toBe(0x113e0);
    expect(convertAddress(pe, 'rva', 0x1000n, 0x1290000n).va).toBe(0x1291000n);
    expect(convertAddress(pe, 'va', 0x100n).region).toBe('outside');
  });
  it('practice questions have answers equal to the engine and are checked', () => {
    let seed = 7;
    const rand = () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648);
    for (const s of SAMPLES) {
      const pe = parsePE(sampleBytes(s));
      for (let i = 0; i < 40; i++) {
        const q = makeQuestion(pe, rand)!;
        expect(q).not.toBeNull();
        const c = convertAddress(pe, q.from, q.input);
        const want = q.to === 'offset' ? c.offset : q.to === 'rva' ? c.rva : c.va;
        expect(q.answer).toBe(want === null ? null : BigInt(want));
        if (q.answer === null) { expect(checkAnswer(q, 'none')).toBe(true); expect(checkAnswer(q, '0')).toBe(false); }
        else {
          expect(checkAnswer(q, '0x' + q.answer.toString(16))).toBe(true);
          expect(checkAnswer(q, q.answer.toString(16).toUpperCase() + 'h')).toBe(true);
          expect(checkAnswer(q, '0x' + (q.answer + 1n).toString(16))).toBe(false);
        }
      }
    }
  });
});

describe('string analyzer', () => {
  it('finds MIH{str1ngs_are_evidence} (ASCII) and MIH{wide_strings_too} (UTF-16LE) in trainer01.exe', () => {
    const pe = peOf('trainer01.exe');
    const scan = analyzeStrings(pe.bytes, pe);
    const flags = scan.rows.filter((r) => r.cats.includes('flag'));
    const a = flags.find((r) => r.s.text.includes('MIH{str1ngs_are_evidence}'));
    const w = flags.find((r) => r.s.text.includes('MIH{wide_strings_too}'));
    expect(a?.s.encoding).toBe('ascii');
    expect(w?.s.encoding).toBe('utf-16le');
    expect(a?.s.section).toBe('.rdata');
    expect(a?.s.rva).toBe(offsetToRva(pe, a!.s.offset).value);
    expect(scan.rows.some((r) => r.cats.includes('url') && r.s.text.includes('update.example.com'))).toBe(true);
    expect(scan.rows.some((r) => r.cats.includes('registry') && r.s.text.includes('CurrentVersion\\Run'))).toBe(true);
    expect(scan.rows.some((r) => r.cats.includes('pdb'))).toBe(true);
  });
  it('minimum length and encodings are respected', () => {
    const b = bytesOf('trainer01.exe');
    const all = analyzeStrings(b, null, { min: 4 }).rows.length;
    const long = analyzeStrings(b, null, { min: 12 }).rows;
    expect(long.length).toBeLessThan(all);
    expect(long.every((r) => r.s.text.length >= 12)).toBe(true);
    expect(analyzeStrings(b, null, { encodings: ['utf-16le'] }).rows.every((r) => r.s.encoding === 'utf-16le')).toBe(true);
  });
  it('teaching steps detect printable runs and null terminators byte by byte', () => {
    const buf = [0x48, 0x69, 0x00, 0x4d, 0x49, 0x48, 0x7b, 0x74, 0x7d, 0x00];
    const st = teachSteps(buf, 4);
    expect(st).toHaveLength(buf.length + 1);
    expect(st[2].ended).toEqual({ text: 'Hi', start: 0, ok: false });
    expect(st[9].ended).toEqual({ text: 'MIH{t}', start: 3, ok: true });
    expect(st[5].runLen).toBe(3);
    expect(teachSteps([0x41, 0x42, 0x43, 0x44], 4)[4].ended).toEqual({ text: 'ABCD', start: 0, ok: true });
  });
});

describe('entropy and packing', () => {
  it('profiles use the engine entropy and real section boundaries', () => {
    const pe = peOf('trainer01.exe');
    const p = entropyProfile(pe.bytes, pe, 512);
    expect(p.blocks).toHaveLength(Math.ceil(pe.size / 512));
    expect(p.sections.find((s) => s.name === '.text')!.entropy).toBe(pe.sections[0].entropy);
    expect(p.boundaries.map((b) => b.label)).toContain('.text');
    expect(autoBlockSize(57856)).toBe(256);
  });
  it('packed.exe is "possible packing" with reasons; trainer01.exe is not', () => {
    const v = packingVerdict(peOf('packed.exe'));
    expect(v.level).toBe('likely');
    expect(v.reasons.join(' ')).toContain('UPX1');
    expect(v.summary).toMatch(/^Possible packing/);
    expect(packingVerdict(peOf('trainer01.exe')).level).toBe('unlikely');
    expect(packingVerdict(parsePE(new Uint8Array(100))).level).toBe('not-pe');
    for (const s of SAMPLES) {
      const t = JSON.stringify(packingVerdict(parsePE(sampleBytes(s))));
      expect(t).not.toMatch(/malicious|benign|malware/i);
    }
  });
  it('interpretation mentions the high section for packed.exe', () => {
    const pe = peOf('packed.exe');
    expect(interpretEntropy(entropyProfile(pe.bytes, pe), pe).join(' ')).toContain('UPX1');
  });
});

describe('pe explorer and import explorer models', () => {
  it('tree has every brief node, present ones marked', () => {
    const ids = (n: ReturnType<typeof buildTree>): string[] => n.flatMap((x) => [x.id, ...(x.children ? ids(x.children) : [])]);
    const pe = peOf('trainer01.exe');
    const t = buildTree(pe);
    for (const id of ['dos', 'stub', 'rich', 'nt', 'file', 'optional', 'dirs', 'sections', 'imports', 'exports', 'resources', 'relocs', 'tls', 'debug', 'cert', 'overlay', 'anomalies']) expect(ids(t)).toContain(id);
    expect(ids(t)).toContain(`sec-${pe.sections.length - 1}`);
    expect(t.find((n) => n.id === 'rich')!.present).toBe(false);
    expect(buildTree(peOf('tiny64.exe')).find((n) => n.id === 'rich')!.present).toBe(true);
    expect(buildTree(peOf('overlay.exe')).find((n) => n.id === 'overlay')!.present).toBe(true);
  });
  it('anomalies sort high first', () => {
    const a = sortAnomalies(peOf('packed.exe').anomalies);
    expect(a[0].severity).toBe('high');
    expect(a.at(-1)!.severity).toBe('info');
  });
  it('hidden import hints for trainer01.exe (LoadLibrary + GetProcAddress)', () => {
    expect(hiddenImportHints(peOf('trainer01.exe')).dynamic).toBe(true);
  });
});

describe('triage', () => {
  it('report has sha256, md5 and imphash, and never calls a file malicious or benign', () => {
    for (const s of SAMPLES) {
      const b = sampleBytes(s);
      const t = triageSync(s.name, b);
      const r = triageReport(t, new Date('2026-01-02T00:00:00Z'));
      expect(t.sha256).toBe(s.sha256);
      expect(r).toContain(`SHA-256: ${sha256(b)}`);
      expect(r).toContain(`MD5: ${md5(b)}`);
      const pe = parsePE(b);
      expect(r).toContain(`Imphash: ${pe.imphash}`);
      expect(pe.imphash).toMatch(/^[0-9a-f]{32}$/);
      expect(r).toContain('2026-01-02');
      expect(r).toContain('was not executed');
      expect(r).not.toMatch(/malicious|benign/i);
    }
  });
  it('report content for overlay.exe and packed.exe', () => {
    const o = triageReport(triageSync('overlay.exe', bytesOf('overlay.exe')));
    expect(o).toContain('Overlay at 0xE200');
    expect(o).toContain('MIH{data_after_the_end}');
    expect(o).toMatch(/PNG image signature at 0x/i);
    const p = triageReport(triageSync('packed.exe', bytesOf('packed.exe')));
    expect(p).toContain('Verdict: Possible packing');
    expect(p).toContain('| UPX1 |');
  });
  it('the async run reports each step and gives the same result', async () => {
    const steps: string[] = [];
    const b = bytesOf('helper.dll');
    const t = await runTriage('helper.dll', b, (s) => steps.push(s));
    expect(steps).toEqual(['hashes', 'structure', 'strings', 'embedded', 'done']);
    expect(t.sha256).toBe(triageSync('helper.dll', b).sha256);
    expect(triageReport(t)).toContain('Install');
  });
  it('a non-PE buffer still gets a report', () => {
    const t = triageSync('notes.txt', new TextEncoder().encode('hello http://example.com/a MIH{x_y}'));
    const r = triageReport(t);
    expect(r).toContain('Imphash: none');
    expect(r).toContain('MIH{x_y}');
    expect(base64Encode(new Uint8Array([1]))).toBe('AQ==');
  });
});
