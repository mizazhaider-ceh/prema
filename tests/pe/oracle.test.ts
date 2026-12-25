/**
 * Oracle tests: every sample is parsed by parsePE and by pefile (python3), and
 * the results are compared field by field.
 */
import { describe, expect, it } from 'vitest';
import { parsePE } from '../../src/engine/pe/parse';
import { offsetToRva, rvaToOffset, sectionForRva, vaToRva, rvaToVa } from '../../src/engine/pe/address';
import { SAMPLES } from '../../src/samples/samples';
import { rng, runOracle, samplesOnDisk, type OracleResult } from './helpers';
import type { Field, PEFile } from '../../src/engine/pe/types';

const OPT_ALIASES: Record<string, string> = { Reserved1: 'Win32VersionValue' };
const SECTION_ALIASES: Record<string, string> = { Misc_VirtualSize: 'VirtualSize' };

function fieldMap(fields: Field[]): Record<string, Field> {
  return Object.fromEntries(fields.map((f) => [f.name, f]));
}

function compareStruct(mine: Field[], oracle: Record<string, { offset: number; value: number | null }>, aliases: Record<string, string> = {}) {
  const m = fieldMap(mine);
  let compared = 0;
  for (const [k0, v] of Object.entries(oracle)) {
    const k = aliases[k0] ?? k0;
    const f = m[k];
    expect(f, `field ${k}`).toBeTruthy();
    expect(f.offset, `offset of ${k}`).toBe(v.offset);
    if (v.value !== null) {
      expect(Number(f.value), `value of ${k}`).toBe(v.value);
    }
    compared++;
  }
  return compared;
}

function addressProbe(pe: PEFile, seed: number) {
  const r = rng(seed);
  const rvas = new Set<number>([pe.optionalHeader!.addressOfEntryPoint, 0, 1, 0x3c, 0x40, 0x200, 0x3ff, 0x400, 0x1000]);
  const offs = new Set<number>([0, 1, 0x3c, 0x200, 0x3ff, 0x400, pe.size - 1, pe.size, pe.size + 10]);
  const oh = pe.optionalHeader!;
  rvas.add(oh.sizeOfHeaders - 1).add(oh.sizeOfHeaders);
  for (const s of pe.sections) {
    for (const d of [-1, 0, 1]) {
      for (const base of [s.virtualAddress, s.virtualAddress + s.sizeOfRawData, s.virtualAddress + s.virtualSize, s.virtualAddress + 0x1000]) {
        if (base + d >= 0) rvas.add(base + d);
      }
      for (const base of [s.pointerToRawData, s.pointerToRawData + s.sizeOfRawData, s.pointerToRawData + s.virtualSize]) {
        if (base + d >= 0) offs.add(base + d);
      }
    }
  }
  for (let i = 0; i < 400; i++) rvas.add(Math.floor(r() * (oh.sizeOfImage + 0x3000)));
  for (let i = 0; i < 400; i++) offs.add(Math.floor(r() * (pe.size + 0x800)));
  return { rvas: [...rvas], offsets: [...offs] };
}

const files = samplesOnDisk();

describe('samples', () => {
  it('are all present, small and match their recorded sha256', async () => {
    const { sha256 } = await import('../../src/engine/bytes/hash');
    const names = SAMPLES.map((s) => s.name);
    for (const n of ['trainer01.exe', 'trainer01_fixed.exe', 'helper.dll', 'noexports.dll', 'tlsdemo.exe', 'overlay.exe', 'crackme01.exe', 'tiny64.exe']) {
      expect(names).toContain(n);
    }
    let b64 = 0;
    for (const f of files) {
      const meta = SAMPLES.find((s) => s.name === f.name)!;
      expect(sha256(f.bytes)).toBe(meta.sha256);
      expect(f.bytes.length).toBe(meta.size);
      b64 += meta.base64.length;
    }
    expect(b64).toBeLessThan(1.5 * 1024 * 1024);
  });
});

for (const f of files) {
  describe(`oracle: ${f.name}`, () => {
    const pe = parsePE(f.bytes);
    const probe = addressProbe(pe, f.bytes.length);
    const o: OracleResult = runOracle(f.path, probe.rvas, probe.offsets);

    it('parses without errors and agrees on basic shape', () => {
      expect(pe.errors).toEqual([]);
      expect(pe.isPE).toBe(true);
      expect(pe.is64).toBe(o.is64);
      expect(pe.isDll).toBe(o.isDll);
      expect(pe.clr !== null).toBe(o.clr);
    });

    it('DOS, COFF and optional header fields (offsets + values)', () => {
      const n1 = compareStruct(pe.dos!.fields, o.dos);
      const n2 = compareStruct(pe.fileHeader!.fields, o.file);
      const n3 = compareStruct(pe.optionalHeader!.fields, o.optional, OPT_ALIASES);
      expect(n1).toBe(19);
      expect(n2).toBe(7);
      expect(n3).toBe(pe.is64 ? 29 : 30);
      expect(pe.fileHeader!.timeDateStampIso).toBe(new Date(o.file.TimeDateStamp.value * 1000).toISOString());
    });

    it('data directories', () => {
      expect(o.dirs.length).toBe(16);
      o.dirs.forEach((d: { rva: number; size: number }, i: number) => {
        expect(pe.dataDirectories[i].rva).toBe(d.rva);
        expect(pe.dataDirectories[i].size).toBe(d.size);
      });
    });

    it('sections: names, sizes, addresses, characteristics, entropy', () => {
      expect(pe.sections.map((s) => s.name)).toEqual(o.sections.map((s: { name: string }) => s.name));
      pe.sections.forEach((s, i) => {
        compareStruct(s.fields.filter((x) => x.name !== 'Name'), o.sections[i].fields, SECTION_ALIASES);
        expect(s.entropy).toBeCloseTo(o.sections[i].entropy, 9);
      });
    });

    it('entry point', () => {
      expect(pe.entryPoint!.rva).toBe(o.entry);
      expect(pe.entryPoint!.va).toBe(pe.optionalHeader!.imageBase + BigInt(o.entry));
      expect(probe.rvas[0]).toBe(o.entry);
      expect(pe.entryPoint!.fileOffset).toBe(o.rvaToOffset[0]);
    });

    it('imports: DLLs, names, ordinals, hints, IAT slot addresses', () => {
      expect(pe.imports.map((d) => d.dll)).toEqual(o.imports.map((d: { dll: string }) => d.dll));
      pe.imports.forEach((d, i) => {
        const od = o.imports[i];
        expect(d.functions.length).toBe(od.functions.length);
        d.functions.forEach((fn, k) => {
          const of = od.functions[k];
          expect(Number(fn.iatVa)).toBe(of.address);
          if (of.import_by_ordinal) {
            expect(fn.name).toBeNull();
            expect(fn.ordinal).toBe(of.ordinal);
            expect(fn.ordinalName).toBe(of.name);
          } else {
            expect(fn.name).toBe(of.name);
            expect(fn.hint).toBe(of.hint);
          }
        });
      });
    });

    it('delay imports', () => {
      expect(pe.delayImports.map((d) => [d.dll, d.functions.map((x) => [x.name, Number(x.iatVa)])])).toEqual(
        o.delay.map((d: { dll: string; functions: { name: string; address: number }[] }) => [d.dll, d.functions.map((x) => [x.name, x.address])]),
      );
    });

    it('exports: names, ordinals, RVAs, forwarders', () => {
      if (!o.exports) {
        expect(pe.exports).toBeNull();
        return;
      }
      expect(pe.exports!.dllName).toBe(o.exports.name);
      expect(pe.exports!.base).toBe(o.exports.base);
      const mine = pe.exports!.functions.map((e) => ({ name: e.name, ordinal: e.ordinal, address: e.rva, forwarder: e.forwarder }));
      expect(mine).toEqual(o.exports.symbols);
    });

    it('resources: entry count, types, RVAs, sizes, version strings', () => {
      const mine = (pe.resources?.entries ?? []).map((e) => ({ path: [e.type, e.name, e.language], rva: e.dataRva, size: e.size }));
      expect(mine).toEqual(o.resources);
      expect(pe.resources?.versionInfo?.strings ?? {}).toEqual(o.versionStrings);
    });

    it('TLS directory and callbacks', () => {
      if (!o.tls) {
        expect(pe.tls).toBeNull();
        return;
      }
      const t = pe.tls!;
      expect(Number(t.addressOfCallBacks)).toBe(o.tls.AddressOfCallBacks);
      expect(Number(t.startAddressOfRawData)).toBe(o.tls.StartAddressOfRawData);
      expect(Number(t.endAddressOfRawData)).toBe(o.tls.EndAddressOfRawData);
      expect(Number(t.addressOfIndex)).toBe(o.tls.AddressOfIndex);
      expect(t.callbacks.map(Number)).toEqual(o.tlsCallbacks);
    });

    it('debug directory: types, PDB path, GUID, age', () => {
      expect(pe.debug.map((d) => d.type)).toEqual(o.debug.map((d: { type: number }) => d.type));
      pe.debug.forEach((d, i) => {
        const od = o.debug[i];
        if (od.pdb !== null) {
          expect(d.codeView?.pdbPath).toBe(od.pdb);
          expect(d.codeView?.age).toBe(od.age);
          if (od.guid) expect(d.codeView?.guid).toBe(od.guid);
        }
      });
    });

    it('relocations, Rich header, overlay, security directory, imphash', () => {
      if (o.relocs) {
        expect(pe.relocations?.blockCount).toBe(o.relocs.blocks);
        expect(pe.relocations?.entryCount).toBe(o.relocs.entries);
      } else expect(pe.relocations).toBeNull();
      if (o.rich) {
        expect(pe.rich?.key).toBe(o.rich.key);
        expect(pe.rich!.entries.flatMap((e) => [e.compId, e.count])).toEqual(o.rich.values);
        expect(pe.rich!.checksumValid).toBe(true);
      } else expect(pe.rich).toBeNull();
      expect(pe.overlay?.offset ?? null).toBe(o.overlay);
      expect(pe.certificate === null).toBe(o.security.size === 0);
      expect(pe.imphash).toBe(o.imphash);
    });

    it('rvaToOffset / offsetToRva / sectionForRva agree with pefile wherever a value is returned', () => {
      let agreeR = 0, agreeO = 0, nullR = 0;
      probe.rvas.forEach((rva, i) => {
        const mine = rvaToOffset(pe, rva);
        const theirs = o.rvaToOffset[i];
        if (mine.value !== null) {
          expect(mine.value, `rva ${rva.toString(16)}`).toBe(theirs);
          agreeR++;
        } else {
          nullR++;
          if (mine.region === 'memory-only') {
            // pefile returns an offset past the section's raw data; we refuse, by design.
            expect(theirs).not.toBeNull();
            expect(mine.reason).toMatch(/memory only/);
          }
        }
        const sec = sectionForRva(pe, rva).section?.name ?? null;
        expect(sec, `section of rva ${rva.toString(16)}`).toBe(o.sectionForRva[i]);
      });
      probe.offsets.forEach((off, i) => {
        const mine = offsetToRva(pe, off);
        if (mine.value !== null) {
          expect(mine.value, `offset ${off.toString(16)}`).toBe(o.offsetToRva[i]);
          agreeO++;
        }
      });
      expect(agreeR).toBeGreaterThan(f.bytes.length > 10000 ? 100 : 20);
      expect(agreeO).toBeGreaterThan(f.bytes.length > 10000 ? 100 : 20);
      expect(nullR).toBeGreaterThan(0);
    });

    it('VA <-> RVA round trip', () => {
      const ib = pe.optionalHeader!.imageBase;
      for (const rva of probe.rvas.slice(0, 100)) {
        const va = rvaToVa(pe, rva).value!;
        expect(va).toBe(ib + BigInt(rva));
        const back = vaToRva(pe, va);
        if (rva < pe.optionalHeader!.sizeOfImage) expect(back.value).toBe(rva);
        else expect(back.value).toBeNull();
      }
      expect(vaToRva(pe, ib - 1n).value).toBeNull();
    });
  });
}
