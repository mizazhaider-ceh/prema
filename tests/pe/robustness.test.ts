/** Fuzzing, malformed input, synthetic edits and anomaly checks. */
import { describe, expect, it } from 'vitest';
import { parsePE } from '../../src/engine/pe/parse';
import { offsetToRva, rvaToOffset, sectionForOffset, sectionForRva, vaToRva, peLocator } from '../../src/engine/pe/address';
import { classifyImports, lookupApi, API_KB, IMPORT_CAVEAT } from '../../src/engine/pe/capabilities';
import { ordLookup } from '../../src/engine/pe/ordlookup';
import { findSample, sampleBytes } from '../../src/samples/samples';
import { extractStrings } from '../../src/engine/bytes/strings';
import { rng, runOracle, tempFile } from './helpers';

const bytesOf = (n: string) => sampleBytes(findSample(n)!);
const u32 = (b: Uint8Array, o: number) => new DataView(b.buffer, b.byteOffset).getUint32(o, true);
const setU32 = (b: Uint8Array, o: number, v: number) => new DataView(b.buffer, b.byteOffset).setUint32(o, v >>> 0, true);
const setU16 = (b: Uint8Array, o: number, v: number) => new DataView(b.buffer, b.byteOffset).setUint16(o, v, true);

describe('fuzz: parsePE never throws', () => {
  const names = ['trainer01.exe', 'helper.dll', 'tlsdemo.exe', 'tiny64.exe', 'packed.exe', 'overlay.exe', 'crackme01.exe', 'noexports.dll'];
  it('500 random mutations of the samples', () => {
    const r = rng(0x4d4948);
    let parsedAsPE = 0;
    const t0 = Date.now();
    for (let i = 0; i < 500; i++) {
      const src = bytesOf(names[i % names.length]);
      let b = src.slice();
      const mode = i % 5;
      const n = 1 + Math.floor(r() * 64);
      for (let k = 0; k < n; k++) {
        // modes 0-2 aim at the headers and tables, 3 anywhere, 4 truncate too
        const limit = mode < 3 ? Math.min(b.length, 0x600) : b.length;
        const p = Math.floor(r() * limit);
        b[p] = mode === 1 ? 0xff : mode === 2 ? 0 : Math.floor(r() * 256);
      }
      if (mode === 2) {
        // smash a random data directory entry
        const lf = u32(b, 0x3c);
        const dir = lf + 24 + (u32(b, lf + 24) === 0x20b ? 112 : 96) + Math.floor(r() * 16) * 8;
        if (dir + 8 <= b.length) { setU32(b, dir, Math.floor(r() * 0x100000)); setU32(b, dir + 4, Math.floor(r() * 0x10000)); }
      }
      if (mode === 4) b = b.subarray(0, Math.floor(r() * b.length));
      let pe;
      expect(() => { pe = parsePE(b); }).not.toThrow();
      const p = pe!;
      if (p.isPE) parsedAsPE++;
      // robustness must come from bounds checks, not from the safety-net try/catch
      expect(p.errors.filter((e: string) => e.includes('internal parser error')), `mutation ${i}`).toEqual([]);
      // the result must be serialisable for the UI
      expect(() => JSON.stringify(p, (_k, v) => (typeof v === 'bigint' ? v.toString() : v instanceof Uint8Array ? undefined : v))).not.toThrow();
      // the address helpers must not throw on the damaged file either
      expect(() => { rvaToOffset(p, Math.floor(r() * 0x20000)); offsetToRva(p, Math.floor(r() * 0x20000)); vaToRva(p, 0x401000n); }).not.toThrow();
    }
    expect(parsedAsPE).toBeGreaterThan(100);
    expect(Date.now() - t0).toBeLessThan(60000);
  });
  it('500 fully random buffers with an MZ/PE skeleton', () => {
    const r = rng(1234);
    for (let i = 0; i < 500; i++) {
      const b = new Uint8Array(64 + Math.floor(r() * 4096)).map(() => Math.floor(r() * 256));
      b[0] = 0x4d; b[1] = 0x5a;
      const lf = 0x40 + Math.floor(r() * 64);
      setU32(b, 0x3c, lf);
      if (lf + 4 <= b.length) b.set([0x50, 0x45, 0, 0], lf);
      if (lf + 26 <= b.length) setU16(b, lf + 24, r() < 0.5 ? 0x10b : 0x20b);
      let pe;
      expect(() => { pe = parsePE(b); }).not.toThrow();
      expect(pe!.errors.filter((e: string) => e.includes('internal parser error'))).toEqual([]);
    }
  });
});

describe('malformed inputs give errors, not exceptions', () => {
  it('non-PE inputs', () => {
    expect(parsePE(new Uint8Array(0)).errors[0]).toMatch(/too small/);
    expect(parsePE(new Uint8Array([0x4d])).isPE).toBe(false);
    expect(parsePE(new TextEncoder().encode('hello world')).errors[0]).toMatch(/MZ/);
    const mz = new Uint8Array(0x40); mz[0] = 0x4d; mz[1] = 0x5a; setU32(mz, 0x3c, 0x1000);
    const pe = parsePE(mz);
    expect(pe.dos?.e_lfanew).toBe(0x1000);
    expect(pe.errors[0]).toMatch(/past the end/);
    expect(parsePE(new Uint8Array([0x4d, 0x5a, 0, 0])).errors[0]).toMatch(/truncated/);
  });
  it('bad PE signature', () => {
    const b = bytesOf('trainer01.exe').slice();
    b[u32(b, 0x3c)] = 0x58;
    const pe = parsePE(b);
    expect(pe.isPE).toBe(false);
    expect(pe.errors[0]).toMatch(/PE\\0\\0/);
    expect(pe.dos?.stub.message).toBe('This program cannot be run in DOS mode.');
  });
  it('truncated in the middle of the import table still returns headers and sections', () => {
    const b = bytesOf('trainer01.exe');
    const pe0 = parsePE(b);
    const cut = pe0.dataDirectories[1].fileOffset! + 30;
    const pe = parsePE(b.subarray(0, cut));
    expect(pe.isPE).toBe(true);
    expect(pe.sections.length).toBe(pe0.sections.length);
    expect(pe.errors.length).toBeGreaterThan(0);
    expect(pe.anomalies.some((a) => a.id === 'section-past-eof')).toBe(true);
  });
});

describe('synthetic edits are detected (and agree with pefile)', () => {
  it('RWX section and entry point in a non-executable section', () => {
    const b = bytesOf('trainer01.exe').slice();
    const pe0 = parsePE(b);
    const text = pe0.sections.find((s) => s.name === '.text')!;
    setU32(b, text.headerOffset + 36, 0xe0000020);
    const data = pe0.sections.find((s) => s.name === '.data')!;
    setU32(b, pe0.optionalHeader!.offset + 16, data.virtualAddress);
    const pe = parsePE(b);
    expect(pe.sections[0].writable && pe.sections[0].executable).toBe(true);
    expect(pe.anomalies.map((a) => a.id)).toEqual(expect.arrayContaining(['section-rwx', 'ep-not-exec', 'ep-section-name']));
  });
  it('certificate table: address is a file offset; overlay matches pefile and excludes the certificate', () => {
    const src = bytesOf('trainer01.exe');
    const cert = new Uint8Array(0x208);
    setU32(cert, 0, cert.length); setU16(cert, 4, 0x200); setU16(cert, 6, 2);
    const b = new Uint8Array(src.length + cert.length);
    b.set(src); b.set(cert, src.length);
    const pe0 = parsePE(src);
    const dir = pe0.dataDirectories[4].entryOffset;
    setU32(b, dir, src.length); setU32(b, dir + 4, cert.length);
    const pe = parsePE(b);
    expect(pe.certificate).toMatchObject({ fileOffset: src.length, size: cert.length, inFile: true });
    expect(pe.certificate!.entries[0]).toMatchObject({ length: 0x208, revision: 0x200, typeName: 'PKCS_SIGNED_DATA (Authenticode)' });
    expect(pe.dataDirectories[4].fileOffset).toBe(src.length);
    const o = runOracle(tempFile('signed.exe', b));
    expect(pe.overlay?.offset).toBe(o.overlay);
    expect(pe.overlay?.containsCertificate).toBe(true);
    expect(pe.overlay?.nonCertificateSize).toBe(0);
    expect(pe.anomalies.some((a) => a.id === 'overlay')).toBe(false);
  });
  it('CLR header presence', () => {
    const b = bytesOf('trainer01.exe').slice();
    const pe0 = parsePE(b);
    const rdata = pe0.sections.find((s) => s.name === '.rdata')!;
    const dir = pe0.dataDirectories[14].entryOffset;
    setU32(b, dir, rdata.virtualAddress); setU32(b, dir + 4, 72);
    const o = rdata.pointerToRawData;
    setU32(b, o, 72); setU16(b, o + 4, 2); setU16(b, o + 6, 5); setU32(b, o + 16, 1);
    const pe = parsePE(b);
    expect(pe.clr).toMatchObject({ cb: 72, runtimeVersion: '2.5', flagNames: ['ILONLY'] });
    expect(runOracle(tempFile('clr.exe', b)).clr).toBe(true);
  });
  it('Rich header: editing the stub breaks the checksum', () => {
    const b = bytesOf('tiny64.exe').slice();
    expect(parsePE(b).rich?.checksumValid).toBe(true);
    b[0x50] ^= 0x20;
    const pe = parsePE(b);
    expect(pe.rich?.checksumValid).toBe(false);
    expect(pe.anomalies.some((a) => a.id === 'rich-checksum')).toBe(true);
    expect(pe.rich?.entries.map((e) => e.productId)).toEqual([0x104, 0x105, 0x103, 0x102]);
  });
  it('overlapping sections and a virtual-size-only executable section', () => {
    const b = bytesOf('trainer01.exe').slice();
    const pe0 = parsePE(b);
    const s1 = pe0.sections[1];
    setU32(b, s1.headerOffset + 12, pe0.sections[0].virtualAddress + 0x10);
    const s2 = pe0.sections[2];
    setU32(b, s2.headerOffset + 16, 0); setU32(b, s2.headerOffset + 36, 0x60000020);
    const ids = parsePE(b).anomalies.map((a) => a.id);
    expect(ids).toEqual(expect.arrayContaining(['section-overlap-va', 'section-exec-empty']));
  });
});

describe('sample-specific facts', () => {
  it('trainer01: ASLR + NX + relocations, version info, manifest, PDB path, imports', () => {
    const pe = parsePE(bytesOf('trainer01.exe'));
    expect(pe.optionalHeader!.dllCharacteristicsFlags).toEqual(expect.arrayContaining(['DYNAMIC_BASE', 'NX_COMPAT']));
    expect(pe.relocations!.types.HIGHLOW).toBeGreaterThan(0);
    expect(pe.resources!.versionInfo!.strings.CompanyName).toBe('MIHx01 Training');
    expect(pe.resources!.versionInfo!.fixed!.fileVersion).toBe('1.2.0.7');
    expect(pe.resources!.versionInfo!.translations).toEqual([{ language: 0x409, codePage: 1200 }]);
    expect(pe.resources!.manifest).toMatch(/requestedExecutionLevel level="asInvoker"/);
    expect(pe.resources!.entries.map((e) => e.typeName)).toEqual(['RT_VERSION', 'RT_MANIFEST']);
    expect(pe.debug[0].codeView?.pdbPath).toBe('trainer01.pdb');
    const fns = pe.imports.flatMap((d) => d.functions.map((f) => `${d.dll.toLowerCase()}!${f.name}`));
    for (const want of ['kernel32.dll!CreateFileA', 'kernel32.dll!WriteFile', 'kernel32.dll!CloseHandle', 'kernel32.dll!GetTickCount', 'kernel32.dll!Sleep',
      'advapi32.dll!RegOpenKeyExA', 'advapi32.dll!RegQueryValueExA', 'advapi32.dll!RegCloseKey', 'user32.dll!MessageBoxA',
      'wininet.dll!InternetOpenA', 'wininet.dll!InternetOpenUrlA', 'ws2_32.dll!WSAStartup']) {
      expect(fns).toContain(want);
    }
    expect(pe.fileHeader!.machineName).toMatch(/I386/);
    expect(pe.optionalHeader!.subsystemName).toMatch(/CUI/);
  });
  it('trainer01_fixed: fixed base, no relocations', () => {
    const pe = parsePE(bytesOf('trainer01_fixed.exe'));
    expect(pe.optionalHeader!.imageBase).toBe(0x400000n);
    expect(pe.relocations).toBeNull();
    expect(pe.fileHeader!.characteristicsFlags).toContain('RELOCS_STRIPPED');
    expect(pe.optionalHeader!.dllCharacteristicsFlags).not.toContain('DYNAMIC_BASE');
  });
  it('helper.dll exports, noexports.dll has none', () => {
    const pe = parsePE(bytesOf('helper.dll'));
    expect(pe.isDll).toBe(true);
    expect(pe.exports!.dllName).toBe('helper.dll');
    expect(pe.exports!.functions.map((f) => [f.name, f.ordinal])).toEqual([['GetVersionInfo', 3], ['Install', 1], ['Uninstall', 2], [null, 7]]);
    const ne = parsePE(bytesOf('noexports.dll'));
    expect(ne.isDll).toBe(true);
    expect(ne.exports).toBeNull();
  });
  it('tlsdemo has one more TLS callback than the plain MinGW programs', () => {
    expect(parsePE(bytesOf('tlsdemo.exe')).tls!.callbacks.length).toBe(parsePE(bytesOf('crackme01.exe')).tls!.callbacks.length + 1);
  });
  it('overlay.exe: 4 KB overlay starting with the marker, PNG inside', () => {
    const pe = parsePE(bytesOf('overlay.exe'));
    const b = bytesOf('overlay.exe');
    expect(pe.overlay!.size).toBe(4096);
    expect(pe.overlay!.offset).toBe(bytesOf('trainer01.exe').length);
    const text = new TextDecoder('latin1').decode(b.subarray(pe.overlay!.offset, pe.overlay!.offset + 20));
    expect(text).toBe('MIHX01-OVERLAY-START');
    expect(extractStrings(b).some((s) => s.text.includes('MIH{data_after_the_end}'))).toBe(true);
  });
  it('packed.exe: UPX sections, high entropy, few imports', () => {
    const pe = parsePE(bytesOf('packed.exe'));
    expect(pe.sections.map((s) => s.name).slice(0, 2)).toEqual(['UPX0', 'UPX1']);
    expect(pe.sections[1].entropy).toBeGreaterThan(7.2);
    expect(pe.anomalies.map((a) => a.id)).toEqual(expect.arrayContaining(['section-rwx', 'section-packer-name', 'few-imports', 'section-high-entropy']));
  });
  it('tiny64: PE32+, ordinal imports named via the ws2_32 table, delay import, forwarder', () => {
    const pe = parsePE(bytesOf('tiny64.exe'));
    expect(pe.optionalHeader!.format).toBe('PE32+');
    expect(pe.optionalHeader!.imageBase).toBe(0x140000000n);
    const ws = pe.imports.find((d) => d.dll === 'WS2_32.dll')!;
    expect(ws.functions.map((f) => [f.ordinal, f.ordinalName])).toEqual([[115, 'WSAStartup'], [116, 'WSACleanup']]);
    expect(pe.imphashInput).toBe('kernel32.exitprocess,kernel32.gettickcount,ws2_32.wsastartup,ws2_32.wsacleanup');
    expect(pe.delayImports[0].functions[0].name).toBe('MessageBoxA');
    expect(pe.exports!.functions[1].forwarder).toBe('KERNEL32.ExitProcess');
    expect(pe.debug[0].codeView?.symbolId).toBe('4D49485830317E5711223344556677883');
  });
  it('ordLookup follows pefile', () => {
    expect(ordLookup('WS2_32.dll', 115)).toBe('WSAStartup');
    expect(ordLookup('wsock32.dll', 1)).toBe('accept');
    expect(ordLookup('ws2_32.dll', 60000)).toBe('ord60000');
    expect(ordLookup('kernel32.dll', 5)).toBeNull();
    expect(ordLookup('kernel32.dll', 5, true)).toBe('ord5');
  });
});

describe('address helper reasons', () => {
  const pe = parsePE(bytesOf('tiny64.exe'));
  it('header region: RVA equals offset', () => {
    expect(rvaToOffset(pe, 0x3c)).toMatchObject({ value: 0x3c, region: 'header' });
    expect(offsetToRva(pe, 0x100)).toMatchObject({ value: 0x100, region: 'header' });
  });
  it('virtual-only tail and .bss: memory only', () => {
    // make .data bigger in memory (0x1000) than in the file (0x200)
    const b = bytesOf('trainer01.exe').slice();
    const data0 = parsePE(b).sections.find((s) => s.name === '.data')!;
    setU32(b, data0.headerOffset + 8, 0x1000);
    const tr = parsePE(b);
    const big = tr.sections.find((s) => s.sizeOfRawData > 0 && s.virtualSize > s.sizeOfRawData)!;
    expect(big.name).toBe('.data');
    const r = rvaToOffset(tr, big.virtualAddress + big.sizeOfRawData + 4);
    expect(r.value).toBeNull();
    expect(r.region).toBe('memory-only');
    expect(r.reason).toMatch(/this RVA is in memory only, it has no bytes in the file/i);
    // inside the raw part of the same section it maps normally
    expect(rvaToOffset(tr, big.virtualAddress + 4).value).toBe(big.pointerToRawData + 4);
    // pefile still returns a number there (raw + delta), which points into the NEXT section's bytes
    const o = runOracle(tempFile('bigdata.exe', b), [big.virtualAddress + big.sizeOfRawData + 4]);
    expect(o.rvaToOffset[0]).toBe(big.pointerToRawData + big.sizeOfRawData + 4);
    const bss = rvaToOffset(pe, 0x3010);
    expect(bss).toMatchObject({ value: null, region: 'memory-only', section: '.bss' });
  });
  it('outside the image and past the end of the file', () => {
    expect(rvaToOffset(pe, 0x10000).region).toBe('outside');
    expect(offsetToRva(pe, pe.size + 1).value).toBeNull();
    expect(sectionForRva(pe, 0x10).reason).toMatch(/headers/);
    expect(sectionForOffset(pe, 0x410).section?.name).toBe('.text');
    expect(vaToRva(pe, 0x140001000n)).toMatchObject({ value: 0x1000, section: '.text' });
  });
  it('overlay offsets are reported as overlay', () => {
    const ov = parsePE(bytesOf('overlay.exe'));
    expect(offsetToRva(ov, ov.overlay!.offset + 10)).toMatchObject({ value: null, region: 'overlay' });
    expect(peLocator(ov)(ov.overlay!.offset)).toEqual({ section: null, rva: null });
  });
});

describe('capabilities', () => {
  it('knowledge base size and shape', () => {
    const entries = Object.values(API_KB);
    expect(entries.length).toBeGreaterThanOrEqual(150);
    for (const e of entries) {
      expect(e.description.length).toBeGreaterThan(10);
      expect(e.whyCare.length).toBeGreaterThan(10);
      expect(e.categories.length).toBeGreaterThan(0);
      for (const a of e.attack ?? []) expect(a.id).toMatch(/^T\d{4}(\.\d{3})?$/);
    }
    expect(lookupApi('CreateRemoteThread')!.attack![0].id).toBe('T1055');
    expect(lookupApi('SetWindowsHookExW')!.attack![0].id).toBe('T1056.001');
    expect(lookupApi('GetAsyncKeyState')!.attack![0].id).toBe('T1056.001');
    expect(lookupApi('RegSetValueExA')!.attack![0]).toMatchObject({ id: 'T1547.001', confidence: 'needs-context' });
    expect(lookupApi('URLDownloadToFileW')!.attack![0].id).toBe('T1105');
    expect(lookupApi('IsDebuggerPresent')!.attack![0].id).toBe('T1622');
    expect(lookupApi('CryptEncrypt')!.attack![0]).toMatchObject({ id: 'T1486', confidence: 'possible' });
    expect(lookupApi('ZwUnmapViewOfSection')!.name).toBe('ZwUnmapViewOfSection');
    expect(lookupApi('DefinitelyNotAnApi')).toBeNull();
  });
  it('classifies trainer01 imports with the caveat', () => {
    const rep = classifyImports(parsePE(bytesOf('trainer01.exe')));
    expect(rep.caveat).toBe(IMPORT_CAVEAT);
    expect(rep.caveat).toBe('Imports show what the program can call, not what it does.');
    const cats = rep.groups.map((g) => g.category);
    expect(cats).toEqual(expect.arrayContaining(['file', 'registry', 'network', 'gui', 'anti-debug']));
    expect(rep.groups.find((g) => g.category === 'network')!.apis.map((a) => a.name)).toEqual(
      expect.arrayContaining(['InternetOpenA', 'InternetOpenUrlA', 'WSAStartup']),
    );
    expect(rep.matched).toBeGreaterThan(10);
    expect(rep.totalImports).toBe(rep.matched + rep.unknown.length);
    expect(rep.notes.some((n) => /Run\/RunOnce/.test(n))).toBe(false); // trainer only reads the registry
    const tiny = classifyImports(parsePE(bytesOf('tiny64.exe')));
    expect(tiny.groups.find((g) => g.category === 'gui')!.apis[0]).toMatchObject({ name: 'MessageBoxA', delayLoad: true });
    expect(tiny.groups.find((g) => g.category === 'network')!.apis[0].name).toBe('WSAStartup');
  });
});
