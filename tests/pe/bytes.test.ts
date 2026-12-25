import { createHash, randomBytes } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { crc32, crc32Hex, md5, sha1, sha256, hashAll } from '../../src/engine/bytes/hash';
import { shannonEntropy, blockEntropy } from '../../src/engine/bytes/entropy';
import {
  base64Decode, base64Encode, bytesToText, parseHexInput, textToBytes, xorBruteForce, xorBytes, xorSingleByte,
} from '../../src/engine/bytes/encodings';
import { formatHexdump, hexRows } from '../../src/engine/bytes/hexdump';
import { identify, scanEmbedded, MAGIC_SIGNATURES } from '../../src/engine/bytes/magic';
import { rng } from './helpers';
import { crc32 as zcrc } from 'node:zlib';

const SIZES = [0, 1, 2, 3, 55, 56, 57, 63, 64, 65, 119, 120, 127, 128, 129, 1000, 4096, 65537, 1 << 20];

describe('hashes vs node:crypto', () => {
  for (const n of SIZES) {
    it(`md5/sha1/sha256 of ${n} random bytes`, () => {
      const b = new Uint8Array(randomBytes(n));
      expect(md5(b)).toBe(createHash('md5').update(b).digest('hex'));
      expect(sha1(b)).toBe(createHash('sha1').update(b).digest('hex'));
      expect(sha256(b)).toBe(createHash('sha256').update(b).digest('hex'));
    });
  }
  it('known vectors', () => {
    const abc = new TextEncoder().encode('abc');
    expect(md5(abc)).toBe('900150983cd24fb0d6963f7d28e17f72');
    expect(sha1(abc)).toBe('a9993e364706816aba3e25717850c26c9cd0d89d');
    expect(sha256(abc)).toBe('ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');
    expect(crc32Hex(new TextEncoder().encode('123456789'))).toBe('cbf43926');
    expect(md5(new Uint8Array(0))).toBe('d41d8cd98f00b204e9800998ecf8427e');
  });
  it('crc32 matches zlib on random buffers and supports chaining', () => {
    if (typeof zcrc !== 'function') return; // node < 20.15
    for (const n of SIZES) {
      const b = new Uint8Array(randomBytes(n));
      expect(crc32(b)).toBe(zcrc(b) >>> 0);
      const cut = Math.floor(n / 3);
      expect(crc32(b.subarray(cut), crc32(b.subarray(0, cut)))).toBe(crc32(b));
    }
  });
  it('hashAll', () => {
    const h = hashAll(new Uint8Array([1, 2, 3]));
    expect(Object.keys(h)).toEqual(['md5', 'sha1', 'sha256', 'crc32']);
  });
});

describe('entropy', () => {
  it('bounds and known values', () => {
    expect(shannonEntropy(new Uint8Array(0))).toBe(0);
    expect(shannonEntropy(new Uint8Array(1000))).toBe(0);
    const all = new Uint8Array(256 * 4).map((_, i) => i & 0xff);
    expect(shannonEntropy(all)).toBeCloseTo(8, 10);
    expect(shannonEntropy(new Uint8Array([0, 1, 0, 1]))).toBeCloseTo(1, 10);
    const r = new Uint8Array(randomBytes(1 << 16));
    const h = shannonEntropy(r);
    expect(h).toBeGreaterThan(7.99);
    expect(h).toBeLessThanOrEqual(8);
  });
  it('blocks', () => {
    const b = blockEntropy(new Uint8Array(1000), 256);
    expect(b.map((x) => x.size)).toEqual([256, 256, 256, 232]);
    expect(b.every((x) => x.entropy === 0)).toBe(true);
  });
});

describe('encodings', () => {
  it('base64 matches Buffer for many sizes and decodes back', () => {
    for (const n of SIZES.slice(0, 16)) {
      const b = new Uint8Array(randomBytes(n));
      const e = base64Encode(b);
      expect(e).toBe(Buffer.from(b).toString('base64'));
      const d = base64Decode(e);
      expect(d.error).toBeNull();
      expect(Buffer.from(d.bytes).equals(Buffer.from(b))).toBe(true);
    }
  });
  it('base64 decode tolerates whitespace, missing padding and base64url; reports bad characters', () => {
    expect(bytesToText(base64Decode(' TUlI e3h9 ').bytes, 'ascii')).toBe('MIH{x}');
    expect(bytesToText(base64Decode('TUlIeDAx').bytes, 'ascii')).toBe('MIHx01');
    expect(bytesToText(base64Decode('TUk').bytes, 'ascii')).toBe('MI');
    expect(Array.from(base64Decode('-_8').bytes)).toEqual([0xfb, 0xff]);
    expect(base64Decode('TU!I').error).toMatch(/invalid/);
  });
  it('textToBytes', () => {
    expect(Array.from(textToBytes('MZ', 'ascii').bytes)).toEqual([0x4d, 0x5a]);
    expect(textToBytes('é', 'ascii')).toEqual({ bytes: new Uint8Array([0x3f]), replaced: 1 });
    expect(Array.from(textToBytes('é€😀', 'utf-8').bytes)).toEqual(Array.from(Buffer.from('é€😀', 'utf8')));
    expect(Array.from(textToBytes('AB', 'utf-16le').bytes)).toEqual([0x41, 0, 0x42, 0]);
    expect(Array.from(textToBytes('AB', 'utf-16be').bytes)).toEqual([0, 0x41, 0, 0x42]);
    const s = 'MIH{wide_strings_too}';
    expect(bytesToText(textToBytes(s, 'utf-16le').bytes, 'utf-16le')).toBe(s);
  });
  it('xor', () => {
    const d = textToBytes('MIH{xor}', 'ascii').bytes;
    expect(xorSingleByte(xorSingleByte(d, 0x5a), 0x5a)).toEqual(d);
    expect(xorBytes(new Uint8Array([1, 2, 3, 4]), new Uint8Array([1, 2]))).toEqual(new Uint8Array([0, 0, 2, 6]));
    expect(xorBruteForce(xorSingleByte(textToBytes('The flag is MIH{single_byte_xor}', 'ascii').bytes, 0x37), 3)[0].key).toBe(0x37);
  });
  it('parseHexInput', () => {
    expect(Array.from(parseHexInput('4D 5A 90 00').bytes)).toEqual([0x4d, 0x5a, 0x90, 0]);
    expect(Array.from(parseHexInput('4d5a9000').bytes)).toEqual([0x4d, 0x5a, 0x90, 0]);
    expect(Array.from(parseHexInput('0x4d,0x5a').bytes)).toEqual([0x4d, 0x5a]);
    expect(Array.from(parseHexInput('\\x4d\\x5a').bytes)).toEqual([0x4d, 0x5a]);
    expect(Array.from(parseHexInput('4d:5a-90').bytes)).toEqual([0x4d, 0x5a, 0x90]);
    expect(parseHexInput('4d5').error).toMatch(/odd/);
    expect(parseHexInput('zz').error).toMatch(/not hex/);
    expect(parseHexInput('').bytes.length).toBe(0);
  });
});

describe('hexdump', () => {
  it('rows and text', () => {
    const b = textToBytes('MZ\x90\x00This is a test of the hexdump', 'ascii').bytes;
    const rows = hexRows(b, { width: 16 });
    expect(rows[0].offset).toBe(0);
    expect(rows[0].hex.slice(0, 2)).toEqual(['4d', '5a']);
    expect(rows[1].offset).toBe(16);
    expect(hexRows(b, { start: 4, length: 4, baseOffset: 0x1000 })[0]).toMatchObject({ offset: 0x1000, ascii: 'This' });
    expect(hexRows(b, { start: 20, length: 4 })[0].offset).toBe(20);
    expect(formatHexdump(b).split('\n')[0]).toBe('00000000  4d 5a 3f 00 54 68 69 73 20 69 73 20 61 20 74 65  |MZ?.This is a te|');
  });
});

describe('magic', () => {
  const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13]);
  it('has about 30+ signatures with unique ids', () => {
    expect(MAGIC_SIGNATURES.length).toBeGreaterThanOrEqual(30);
    expect(new Set(MAGIC_SIGNATURES.map((s) => s.id)).size).toBe(MAGIC_SIGNATURES.length);
  });
  it('identifies common headers', () => {
    const ids = (b: Uint8Array) => identify(b).map((m) => m.id);
    expect(ids(png)).toEqual(['png']);
    expect(ids(new TextEncoder().encode('%PDF-1.7\n'))).toEqual(['pdf']);
    expect(ids(new Uint8Array([0x7f, 0x45, 0x4c, 0x46, 1]))).toEqual(['elf']);
    expect(ids(new Uint8Array([0xca, 0xfe, 0xba, 0xbe, 0, 0, 0, 0x34]))).toEqual(['javaclass']);
    expect(ids(new Uint8Array([0xca, 0xfe, 0xba, 0xbe, 0, 0, 0, 2]))).toEqual(['machofat']);
    expect(ids(new Uint8Array([0x1f, 0x8b, 0x08, 0]))).toEqual(['gzip']);
    expect(ids(new TextEncoder().encode('BZh91AY'))).toEqual(['bzip2']);
    expect(ids(new TextEncoder().encode('MZ'))).toEqual(['mz']);
    const iso = new Uint8Array(0x8010);
    iso.set(new TextEncoder().encode('CD001'), 0x8001);
    expect(ids(iso)).toEqual(['iso']);
    const tar = new Uint8Array(512);
    tar.set(new TextEncoder().encode('ustar'), 257);
    expect(ids(tar)).toEqual(['tar']);
    const zip = new Uint8Array(64);
    zip.set([0x50, 0x4b, 3, 4]);
    zip[26] = 19;
    zip.set(new TextEncoder().encode('[Content_Types].xml'), 30);
    expect(ids(zip)).toEqual(['ooxml']);
    zip[26] = 5;
    expect(ids(zip)).toEqual(['zip']);
  });
  it('scanEmbedded finds a PNG and an embedded PE but not random weak hits', () => {
    const r = rng(7);
    const buf = new Uint8Array(20000).map(() => Math.floor(r() * 256));
    buf.set(png, 5000);
    const mz = new Uint8Array(0x100);
    mz.set([0x4d, 0x5a]);
    mz[0x3c] = 0x80;
    mz.set([0x50, 0x45, 0, 0], 0x80);
    buf.set(mz, 12000);
    const found = scanEmbedded(buf);
    expect(found.find((m) => m.id === 'png')?.offset).toBe(5000);
    expect(found.find((m) => m.id === 'pe')?.offset).toBe(12000);
    expect(found.some((m) => m.confidence === 'low')).toBe(false);
  });
});
