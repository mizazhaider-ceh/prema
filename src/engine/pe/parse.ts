/**
 * parsePE: a read-only PE (Portable Executable) parser for teaching.
 * It never throws: problems go into `errors` (parsing stopped for that part)
 * and `anomalies` (the file parses but something is unusual).
 * Reference: Microsoft "PE Format" specification.
 */

import { shannonEntropy } from '../bytes/entropy';
import { md5 } from '../bytes/hash';
import { identify } from '../bytes/magic';
import { rvaToOffset, sectionForRva, type AddressSpace } from './address';
import {
  CERTIFICATE_TYPES, COFF_MEANINGS, COMIMAGE_FLAGS, DATA_DIRECTORY_NAMES, DEBUG_TYPES, DLL_CHARACTERISTICS,
  DOS_FIELDS, FILE_CHARACTERISTICS, KNOWN_SECTION_NAMES, MACHINE_NAMES, OPTIONAL_MEANINGS, PACKER_SECTION_NAMES,
  RELOCATION_TYPES, SCN_CNT_CODE, SCN_CNT_UNINITIALIZED_DATA, SCN_MEM_EXECUTE, SCN_MEM_READ, SCN_MEM_WRITE,
  SECTION_FLAGS, SECTION_MEANINGS, SUBSYSTEMS, decodeFlags, sectionAlignFlag,
} from './constants';
import { ordLookup } from './ordlookup';
import { Reader, big, num, readField } from './reader';
import { parseResources } from './resources';
import type {
  Anomaly, BoundImport, CertificateInfo, ClrInfo, DebugEntry, EntryPoint, ExportFunction,
  ExportInfo, Field, FileHeader, ImportDll, ImportFunction, OptionalHeader, OverlayInfo, PEFile, RelocationInfo,
  RichEntry, RichHeader, Section, Severity, TlsInfo,
} from './types';

const hx = (n: number | bigint) => '0x' + n.toString(16);
const MAX_SECTIONS = 2048;
const MAX_IMPORT_DLLS = 4096;
const MAX_THUNKS = 65536;
const MAX_EXPORTS = 131072;

interface Ctx {
  r: Reader;
  pe: PEFile;
}

function anomaly(ctx: Ctx, id: string, severity: Severity, message: string, where?: string): void {
  const a: Anomaly = { id, severity, message };
  if (where) a.where = where;
  ctx.pe.anomalies.push(a);
}

/** Runs one parsing step; any unexpected exception becomes an error entry. */
function step(ctx: Ctx, name: string, fn: () => void): void {
  try {
    fn();
  } catch (e) {
    ctx.pe.errors.push(`${name}: internal parser error (${e instanceof Error ? e.message : String(e)}).`);
  }
}

function emptyPE(bytes: Uint8Array): PEFile {
  return {
    size: bytes.length, isPE: false, is64: false, isDll: false, errors: [], anomalies: [], dos: null, rich: null,
    ntSignature: null, fileHeader: null, optionalHeader: null, dataDirectories: [], sections: [], entryPoint: null,
    imports: [], delayImports: [], boundImports: [], exports: null, resources: null, relocations: null, tls: null,
    debug: [], certificate: null, overlay: null, clr: null, imphash: '', imphashInput: '', bytes,
  };
}

export function parsePE(input: Uint8Array): PEFile {
  const bytes = input instanceof Uint8Array ? input : new Uint8Array(0);
  const ctx: Ctx = { r: new Reader(bytes), pe: emptyPE(bytes) };
  try {
    parseAll(ctx);
  } catch (e) {
    ctx.pe.errors.push(`internal parser error (${e instanceof Error ? e.message : String(e)}).`);
  }
  return ctx.pe;
}

function parseAll(ctx: Ctx): void {
  const { r, pe } = ctx;
  if (!parseDos(ctx)) return;
  step(ctx, 'Rich header', () => parseRich(ctx));
  const lfanew = pe.dos!.e_lfanew;
  const sig = r.u32(lfanew);
  if (sig === null) {
    pe.errors.push(`e_lfanew (${hx(lfanew)}) points past the end of the file (size ${hx(r.length)}): no PE header.`);
    return;
  }
  pe.ntSignature = { offset: lfanew, value: sig, valid: sig === 0x00004550 };
  if (!pe.ntSignature.valid) {
    pe.errors.push(`No "PE\\0\\0" signature at e_lfanew ${hx(lfanew)} (found ${hx(sig)}). This is not a PE file or it is damaged.`);
    return;
  }
  if (!parseFileHeader(ctx)) return;
  pe.isPE = true;
  if (!parseOptionalHeader(ctx)) return;
  step(ctx, 'section table', () => parseSections(ctx));
  step(ctx, 'data directories', () => mapDirectories(ctx));
  step(ctx, 'entry point', () => parseEntryPoint(ctx));
  step(ctx, 'imports', () => parseImports(ctx));
  step(ctx, 'delay imports', () => parseDelayImports(ctx));
  step(ctx, 'bound imports', () => parseBoundImports(ctx));
  step(ctx, 'exports', () => parseExports(ctx));
  step(ctx, 'resources', () => {
    const d = pe.dataDirectories[2];
    if (d && d.present) pe.resources = parseResources(r, pe, d.rva, d.size, pe.errors);
  });
  step(ctx, 'base relocations', () => parseRelocations(ctx));
  step(ctx, 'TLS', () => parseTls(ctx));
  step(ctx, 'debug directory', () => parseDebug(ctx));
  step(ctx, 'certificate table', () => parseCertificate(ctx));
  step(ctx, 'CLR header', () => parseClr(ctx));
  step(ctx, 'overlay', () => parseOverlay(ctx));
  step(ctx, 'imphash', () => computeImphash(ctx));
  step(ctx, 'anomalies', () => globalAnomalies(ctx));
}

// ---------------------------------------------------------------- DOS header + stub
function parseDos(ctx: Ctx): boolean {
  const { r, pe } = ctx;
  if (r.length < 2) {
    pe.errors.push('File is too small to be a PE file (less than 2 bytes).');
    return false;
  }
  const magic = r.u16(0)!;
  if (magic !== 0x5a4d) {
    pe.errors.push(`No "MZ" signature at offset 0 (found ${hx(magic)}). This is not a PE file.`);
    return false;
  }
  const fields: Field[] = [];
  let off = 0;
  for (const [name, size, meaning] of DOS_FIELDS) {
    const f = readField(r, name, off, size, meaning);
    if (f) fields.push(f);
    off += size;
  }
  if (r.length < 0x40) {
    pe.errors.push(`DOS header is truncated: the file is only ${r.length} bytes (the header needs 64).`);
    pe.dos = { fields, e_magic: magic, e_lfanew: 0, stub: { offset: 0x40, size: 0, message: null, messageOffset: null } };
    return false;
  }
  const lfanew = r.u32(0x3c)!;
  const lf = fields.find((f) => f.name === 'e_lfanew');
  if (lf) lf.decoded = `PE header at file offset ${hx(lfanew)}`;
  const stubEnd = Math.max(0x40, Math.min(lfanew, r.length));
  const stub = { offset: 0x40, size: stubEnd - 0x40, message: null as string | null, messageOffset: null as number | null };
  const stubBytes = r.slice(0x40, stub.size);
  const text = Array.from(stubBytes, (c) => String.fromCharCode(c)).join('');
  const m = /This program (?:cannot be run in DOS mode|must be run under Win32)[^\r\n$]*/.exec(text);
  if (m) {
    stub.message = m[0];
    stub.messageOffset = 0x40 + m.index;
  }
  pe.dos = { fields, e_magic: magic, e_lfanew: lfanew, stub };
  if (lfanew < 0x40) anomaly(ctx, 'lfanew-overlap', 'medium', `e_lfanew ${hx(lfanew)} overlaps the DOS header (normally 0x40 or more).`, 'DOS header');
  if (lfanew % 4) anomaly(ctx, 'lfanew-unaligned', 'low', `e_lfanew ${hx(lfanew)} is not 4-byte aligned.`, 'DOS header');
  if (!m && stub.size > 0) anomaly(ctx, 'no-dos-message', 'info', 'The DOS stub has no "This program cannot be run in DOS mode" text (custom or removed stub).', 'DOS stub');
  return true;
}

// ---------------------------------------------------------------- Rich header
const rol32 = (v: number, n: number) => {
  n &= 31;
  v >>>= 0;
  return n ? ((v << n) | (v >>> (32 - n))) >>> 0 : v;
};

function parseRich(ctx: Ctx): void {
  const { r, pe } = ctx;
  const lfanew = pe.dos!.e_lfanew;
  const limit = Math.min(lfanew, r.length, 0x1000);
  let richAt = -1;
  for (let p = 0x40; p + 8 <= limit; p++) {
    if (r.d[p] === 0x52 && r.d[p + 1] === 0x69 && r.d[p + 2] === 0x63 && r.d[p + 3] === 0x68) { richAt = p; break; }
  }
  if (richAt < 0) return;
  const key = r.u32(richAt + 4)!;
  let dans = -1;
  for (let p = richAt - 4; p >= 0x40; p -= 4) {
    if (((r.u32(p)! ^ key) >>> 0) === 0x536e6144) { dans = p; break; }
  }
  if (dans < 0) {
    anomaly(ctx, 'rich-no-dans', 'low', 'A "Rich" marker was found but no matching "DanS" start; the Rich header is damaged.', 'DOS stub');
    return;
  }
  const entries: RichEntry[] = [];
  for (let p = dans + 16; p + 8 <= richAt; p += 8) {
    const compId = (r.u32(p)! ^ key) >>> 0;
    const count = (r.u32(p + 4)! ^ key) >>> 0;
    entries.push({ compId, productId: compId >>> 16, build: compId & 0xffff, count, offset: p });
  }
  let sum = dans >>> 0;
  for (let i = 0; i < dans; i++) {
    if (i >= 0x3c && i < 0x40) continue;
    sum = (sum + rol32(r.d[i], i)) >>> 0;
  }
  for (const e of entries) sum = (sum + rol32(e.compId, e.count)) >>> 0;
  const rich: RichHeader = { offset: dans, end: richAt + 8, key, entries, computedChecksum: sum, checksumValid: sum === key };
  pe.rich = rich;
  if (!rich.checksumValid) {
    anomaly(ctx, 'rich-checksum', 'medium', 'Rich header checksum does not match: the header or the DOS stub was edited (or copied from another file).', 'Rich header');
  }
  if (pe.dos) pe.dos.stub.size = Math.max(0, dans - 0x40);
}

// ---------------------------------------------------------------- COFF file header
function parseFileHeader(ctx: Ctx): boolean {
  const { r, pe } = ctx;
  const off = pe.dos!.e_lfanew + 4;
  if (!r.has(off, 20)) {
    pe.errors.push(`COFF file header at ${hx(off)} is truncated.`);
    return false;
  }
  const machine = r.u16(off)!;
  const ts = r.u32(off + 4)!;
  const ch = r.u16(off + 18)!;
  const machineName = MACHINE_NAMES[machine] ?? `unknown (${hx(machine)})`;
  const iso = ts ? new Date(ts * 1000).toISOString() : null;
  const flags = decodeFlags(ch, FILE_CHARACTERISTICS);
  const fields = [
    readField(r, 'Machine', off, 2, COFF_MEANINGS.Machine, machineName),
    readField(r, 'NumberOfSections', off + 2, 2, COFF_MEANINGS.NumberOfSections),
    readField(r, 'TimeDateStamp', off + 4, 4, COFF_MEANINGS.TimeDateStamp, iso ?? 'not set (0)'),
    readField(r, 'PointerToSymbolTable', off + 8, 4, COFF_MEANINGS.PointerToSymbolTable),
    readField(r, 'NumberOfSymbols', off + 12, 4, COFF_MEANINGS.NumberOfSymbols),
    readField(r, 'SizeOfOptionalHeader', off + 16, 2, COFF_MEANINGS.SizeOfOptionalHeader),
    readField(r, 'Characteristics', off + 18, 2, COFF_MEANINGS.Characteristics, flags.join(' | ')),
  ].filter((f): f is Field => f !== null);
  const fh: FileHeader = {
    offset: off, fields, machine, machineName, numberOfSections: r.u16(off + 2)!, timeDateStamp: ts, timeDateStampIso: iso,
    pointerToSymbolTable: r.u32(off + 8)!, numberOfSymbols: r.u32(off + 12)!, sizeOfOptionalHeader: r.u16(off + 16)!,
    characteristics: ch, characteristicsFlags: flags,
  };
  pe.fileHeader = fh;
  pe.isDll = (ch & 0x2000) !== 0;
  if (!(machine in MACHINE_NAMES)) anomaly(ctx, 'machine-unknown', 'medium', `Unknown Machine value ${hx(machine)}.`, 'file header');
  if (!(ch & 0x0002)) anomaly(ctx, 'not-executable', 'medium', 'IMAGE_FILE_EXECUTABLE_IMAGE is not set: the loader will refuse to run this file.', 'file header');
  if (fh.numberOfSections === 0) anomaly(ctx, 'no-sections', 'high', 'NumberOfSections is 0.', 'file header');
  if (fh.numberOfSections > 96) anomaly(ctx, 'many-sections', 'medium', `NumberOfSections is ${fh.numberOfSections} (Windows images allow at most 96).`, 'file header');
  if (ts === 0) anomaly(ctx, 'timestamp-zero', 'info', 'TimeDateStamp is 0 (not set).', 'file header');
  else if (ts > Date.now() / 1000 + 86400) anomaly(ctx, 'timestamp-future', 'low', `TimeDateStamp ${iso} is in the future (faked, or a reproducible-build hash).`, 'file header');
  else if (ts < 631152000) anomaly(ctx, 'timestamp-old', 'low', `TimeDateStamp ${iso} is before 1990 (likely faked, or a Delphi/Borland default).`, 'file header');
  if (fh.pointerToSymbolTable || fh.numberOfSymbols) anomaly(ctx, 'coff-symbols', 'info', 'A COFF symbol table is present (common for MinGW builds that were not stripped).', 'file header');
  return true;
}

// ---------------------------------------------------------------- optional header
type OptDef = [name: string, size: number];
const OPT32: OptDef[] = [
  ['Magic', 2], ['MajorLinkerVersion', 1], ['MinorLinkerVersion', 1], ['SizeOfCode', 4], ['SizeOfInitializedData', 4],
  ['SizeOfUninitializedData', 4], ['AddressOfEntryPoint', 4], ['BaseOfCode', 4], ['BaseOfData', 4], ['ImageBase', 4],
  ['SectionAlignment', 4], ['FileAlignment', 4], ['MajorOperatingSystemVersion', 2], ['MinorOperatingSystemVersion', 2],
  ['MajorImageVersion', 2], ['MinorImageVersion', 2], ['MajorSubsystemVersion', 2], ['MinorSubsystemVersion', 2],
  ['Win32VersionValue', 4], ['SizeOfImage', 4], ['SizeOfHeaders', 4], ['CheckSum', 4], ['Subsystem', 2],
  ['DllCharacteristics', 2], ['SizeOfStackReserve', 4], ['SizeOfStackCommit', 4], ['SizeOfHeapReserve', 4],
  ['SizeOfHeapCommit', 4], ['LoaderFlags', 4], ['NumberOfRvaAndSizes', 4],
];
const OPT64: OptDef[] = OPT32.filter(([n]) => n !== 'BaseOfData').map(([n, s]) =>
  [n, ['ImageBase', 'SizeOfStackReserve', 'SizeOfStackCommit', 'SizeOfHeapReserve', 'SizeOfHeapCommit'].includes(n) ? 8 : s] as OptDef,
);

function parseOptionalHeader(ctx: Ctx): boolean {
  const { r, pe } = ctx;
  const fh = pe.fileHeader!;
  const off = fh.offset + 20;
  const magic = r.u16(off);
  if (magic === null) {
    pe.errors.push(`Optional header at ${hx(off)} is past the end of the file.`);
    return false;
  }
  const format: OptionalHeader['format'] = magic === 0x10b ? 'PE32' : magic === 0x20b ? 'PE32+' : magic === 0x107 ? 'ROM' : 'unknown';
  if (format === 'unknown' || format === 'ROM') {
    pe.errors.push(`Optional header Magic is ${hx(magic)}; expected 0x10B (PE32) or 0x20B (PE32+).`);
    if (format === 'unknown') return false;
  }
  const is64 = magic === 0x20b;
  pe.is64 = is64;
  const defs = is64 ? OPT64 : OPT32;
  const fields: Field[] = [];
  const values: Record<string, Field> = {};
  let p = off;
  let truncated = false;
  for (const [name, size] of defs) {
    const f = readField(r, name, p, size, OPTIONAL_MEANINGS[name] ?? name);
    if (!f) { truncated = true; break; }
    fields.push(f);
    values[name] = f;
    p += size;
  }
  const dirStart = p;
  if (truncated) {
    pe.errors.push('Optional header is truncated by the end of the file; later fields and directories are missing.');
  }
  const subsystem = num(values.Subsystem);
  const dllc = num(values.DllCharacteristics);
  const dllFlags = decodeFlags(dllc, DLL_CHARACTERISTICS);
  if (values.Magic) values.Magic.decoded = format;
  if (values.Subsystem) values.Subsystem.decoded = SUBSYSTEMS[subsystem] ?? `unknown (${subsystem})`;
  if (values.DllCharacteristics) values.DllCharacteristics.decoded = dllFlags.join(' | ') || 'none';
  const oh: OptionalHeader = {
    offset: off,
    declaredSize: fh.sizeOfOptionalHeader,
    fields,
    magic,
    format,
    addressOfEntryPoint: num(values.AddressOfEntryPoint),
    baseOfCode: num(values.BaseOfCode),
    baseOfData: is64 ? null : num(values.BaseOfData),
    imageBase: big(values.ImageBase),
    sectionAlignment: num(values.SectionAlignment),
    fileAlignment: num(values.FileAlignment),
    sizeOfImage: num(values.SizeOfImage),
    sizeOfHeaders: num(values.SizeOfHeaders),
    checkSum: num(values.CheckSum),
    subsystem,
    subsystemName: SUBSYSTEMS[subsystem] ?? `unknown (${subsystem})`,
    dllCharacteristics: dllc,
    dllCharacteristicsFlags: dllFlags,
    numberOfRvaAndSizes: num(values.NumberOfRvaAndSizes),
  };
  pe.optionalHeader = oh;

  // data directories
  const nDirs = Math.min(oh.numberOfRvaAndSizes, 16);
  for (let i = 0; i < 16; i++) {
    const eo = dirStart + i * 8;
    const [name, meaning] = DATA_DIRECTORY_NAMES[i];
    const inTable = i < nDirs && !truncated;
    const rva = inTable ? (r.u32(eo) ?? 0) : 0;
    const size = inTable ? (r.u32(eo + 4) ?? 0) : 0;
    pe.dataDirectories.push({ index: i, name, meaning, entryOffset: eo, rva, size, present: rva !== 0 && size !== 0, section: null, fileOffset: null });
  }
  const expected = is64 ? 240 : 224;
  if (fh.sizeOfOptionalHeader !== expected) {
    anomaly(ctx, 'optional-size', 'low', `SizeOfOptionalHeader is ${fh.sizeOfOptionalHeader}; ${expected} is normal for ${format}.`, 'file header');
  }
  if (oh.numberOfRvaAndSizes !== 16) anomaly(ctx, 'rva-count', 'low', `NumberOfRvaAndSizes is ${oh.numberOfRvaAndSizes} (normally 16).`, 'optional header');
  if (oh.imageBase % 0x10000n !== 0n) anomaly(ctx, 'imagebase-align', 'medium', `ImageBase ${hx(oh.imageBase)} is not a multiple of 64 KB.`, 'optional header');
  if (oh.fileAlignment && (oh.fileAlignment & (oh.fileAlignment - 1)) !== 0) anomaly(ctx, 'filealign-pow2', 'medium', `FileAlignment ${hx(oh.fileAlignment)} is not a power of two.`, 'optional header');
  if (oh.sectionAlignment < oh.fileAlignment) anomaly(ctx, 'align-order', 'medium', 'SectionAlignment is smaller than FileAlignment.', 'optional header');
  if (oh.fileAlignment && (oh.fileAlignment < 0x200 || oh.fileAlignment > 0x10000) && oh.sectionAlignment >= 0x1000) {
    anomaly(ctx, 'filealign-range', 'low', `FileAlignment ${hx(oh.fileAlignment)} is outside the normal 0x200..0x10000 range.`, 'optional header');
  }
  if (oh.checkSum === 0) anomaly(ctx, 'checksum-zero', 'info', 'CheckSum is 0 (normal for user programs; drivers need a real checksum).', 'optional header');
  if (!(dllc & 0x40)) anomaly(ctx, 'no-aslr', 'info', 'DYNAMIC_BASE (ASLR) is not set: the image loads at its fixed ImageBase.', 'optional header');
  if (!(dllc & 0x100)) anomaly(ctx, 'no-dep', 'info', 'NX_COMPAT (DEP) is not set.', 'optional header');
  return true;
}

// ---------------------------------------------------------------- sections
function sectionName(raw: Uint8Array): string {
  let s = '';
  for (const c of raw) {
    if (c === 0) break;
    s += String.fromCharCode(c);
  }
  return s;
}

function parseSections(ctx: Ctx): void {
  const { r, pe } = ctx;
  const fh = pe.fileHeader!;
  const oh = pe.optionalHeader!;
  const tableOff = oh.offset + fh.sizeOfOptionalHeader;
  const n = Math.min(fh.numberOfSections, MAX_SECTIONS);
  for (let i = 0; i < n; i++) {
    const off = tableOff + i * 40;
    if (!r.has(off, 40)) {
      pe.errors.push(`Section header ${i} at ${hx(off)} is past the end of the file; ${n - i} section(s) missing.`);
      break;
    }
    const rawName = r.slice(off, 8);
    const name = sectionName(rawName);
    const ch = r.u32(off + 36)!;
    const flags = decodeFlags(ch, SECTION_FLAGS);
    const align = sectionAlignFlag(ch);
    if (align) flags.push(align);
    const fields = [
      readField(r, 'Name', off, 8, SECTION_MEANINGS.Name, JSON.stringify(name)),
      readField(r, 'VirtualSize', off + 8, 4, SECTION_MEANINGS.VirtualSize),
      readField(r, 'VirtualAddress', off + 12, 4, SECTION_MEANINGS.VirtualAddress),
      readField(r, 'SizeOfRawData', off + 16, 4, SECTION_MEANINGS.SizeOfRawData),
      readField(r, 'PointerToRawData', off + 20, 4, SECTION_MEANINGS.PointerToRawData),
      readField(r, 'PointerToRelocations', off + 24, 4, SECTION_MEANINGS.PointerToRelocations),
      readField(r, 'PointerToLinenumbers', off + 28, 4, SECTION_MEANINGS.PointerToLinenumbers),
      readField(r, 'NumberOfRelocations', off + 32, 2, SECTION_MEANINGS.NumberOfRelocations),
      readField(r, 'NumberOfLinenumbers', off + 34, 2, SECTION_MEANINGS.NumberOfLinenumbers),
      readField(r, 'Characteristics', off + 36, 4, SECTION_MEANINGS.Characteristics, flags.join(' | ')),
    ].filter((f): f is Field => f !== null);
    const sizeOfRawData = r.u32(off + 16)!;
    const pointerToRawData = r.u32(off + 20)!;
    const rawStart = (pointerToRawData & ~0x1ff) >>> 0;
    const s: Section = {
      index: i,
      name,
      rawName: Array.from(rawName, (b) => b.toString(16).padStart(2, '0')).join(' '),
      headerOffset: off,
      fields,
      virtualSize: r.u32(off + 8)!,
      virtualAddress: r.u32(off + 12)!,
      sizeOfRawData,
      pointerToRawData,
      pointerToRelocations: r.u32(off + 24)!,
      pointerToLinenumbers: r.u32(off + 28)!,
      numberOfRelocations: r.u16(off + 32)!,
      numberOfLinenumbers: r.u16(off + 34)!,
      characteristics: ch,
      flags,
      readable: (ch & SCN_MEM_READ) !== 0,
      writable: (ch & SCN_MEM_WRITE) !== 0,
      executable: (ch & SCN_MEM_EXECUTE) !== 0,
      entropy: sizeOfRawData ? shannonEntropy(r.d, rawStart, Math.min(r.length, rawStart + sizeOfRawData)) : 0,
      containsEntryPoint: false,
      anomalies: [],
    };
    pe.sections.push(s);
  }
  if (fh.numberOfSections > MAX_SECTIONS) pe.errors.push(`Only the first ${MAX_SECTIONS} sections were read.`);
  sectionAnomalies(ctx, tableOff);
}

function sectionAnomalies(ctx: Ctx, tableOff: number): void {
  const { r, pe } = ctx;
  const oh = pe.optionalHeader!;
  const add = (s: Section, id: string, sev: Severity, msg: string) => {
    s.anomalies.push(msg);
    anomaly(ctx, id, sev, msg, `section ${JSON.stringify(s.name)} (#${s.index})`);
  };
  const tableEnd = tableOff + pe.sections.length * 40;
  if (oh.sizeOfHeaders && tableEnd > oh.sizeOfHeaders) {
    anomaly(ctx, 'headers-size', 'medium', `The section table ends at ${hx(tableEnd)}, after SizeOfHeaders ${hx(oh.sizeOfHeaders)}.`, 'section table');
  }
  for (const s of pe.sections) {
    if (s.executable && s.writable) add(s, 'section-rwx', 'high', `${s.name || '(no name)'} is readable, writable AND executable (RWX): typical of packers and self-modifying code.`);
    if (s.sizeOfRawData === 0 && s.executable) add(s, 'section-exec-empty', 'high', `${s.name || '(no name)'} is executable but has no raw data in the file: its code must be written at run time (unpacking stub?).`);
    else if (s.sizeOfRawData > 0 && s.virtualSize > s.sizeOfRawData * 10 && s.virtualSize - s.sizeOfRawData > 0x10000) {
      add(s, 'section-virtual-big', 'medium', `${s.name || '(no name)'} has VirtualSize ${hx(s.virtualSize)}, much bigger than its raw size ${hx(s.sizeOfRawData)}: space reserved to unpack into.`);
    }
    if (s.sizeOfRawData && s.pointerToRawData + s.sizeOfRawData > r.length) {
      add(s, 'section-past-eof', 'medium', `${s.name || '(no name)'} raw data (${hx(s.pointerToRawData)} + ${hx(s.sizeOfRawData)}) runs past the end of the file.`);
    }
    if (oh.fileAlignment && s.pointerToRawData % oh.fileAlignment && s.sizeOfRawData) {
      add(s, 'section-raw-align', 'low', `${s.name || '(no name)'} PointerToRawData ${hx(s.pointerToRawData)} is not a multiple of FileAlignment.`);
    }
    if (oh.sectionAlignment >= 0x1000 && s.virtualAddress % oh.sectionAlignment) {
      add(s, 'section-va-align', 'low', `${s.name || '(no name)'} VirtualAddress ${hx(s.virtualAddress)} is not a multiple of SectionAlignment.`);
    }
    const packer = PACKER_SECTION_NAMES[s.name];
    if (packer) add(s, 'section-packer-name', 'medium', `Section name ${JSON.stringify(s.name)} is used by the ${packer} packer.`);
    else if (!s.name) add(s, 'section-no-name', 'low', `Section #${s.index} has an empty name.`);
    else if (!KNOWN_SECTION_NAMES.has(s.name)) add(s, 'section-unusual-name', 'low', `Section name ${JSON.stringify(s.name)} is not one that common compilers produce.`);
    if (/[^\x20-\x7e]/.test(s.name)) add(s, 'section-name-binary', 'medium', `Section #${s.index} name contains non-printable bytes.`);
    if (s.sizeOfRawData >= 512 && s.entropy > 7.2) {
      add(s, 'section-high-entropy', s.executable ? 'high' : 'medium', `${s.name || '(no name)'} has entropy ${s.entropy.toFixed(2)}: compressed or encrypted data.`);
    }
    if ((s.characteristics & SCN_CNT_CODE) && !s.executable) add(s, 'section-code-noexec', 'low', `${s.name || '(no name)'} is marked as code but not executable.`);
    if ((s.characteristics & SCN_CNT_UNINITIALIZED_DATA) && s.executable) add(s, 'section-bss-exec', 'medium', `${s.name || '(no name)'} is uninitialized data marked executable.`);
  }
  // overlaps
  const list = pe.sections;
  for (let i = 0; i < list.length; i++) {
    for (let j = i + 1; j < list.length; j++) {
      const a = list[i], b = list[j];
      const av = Math.max(a.virtualSize, 1), bv = Math.max(b.virtualSize, 1);
      if (a.virtualAddress < b.virtualAddress + bv && b.virtualAddress < a.virtualAddress + av) {
        add(b, 'section-overlap-va', 'high', `${b.name || '(no name)'} overlaps ${a.name || '(no name)'} in memory.`);
      }
      if (a.sizeOfRawData && b.sizeOfRawData && a.pointerToRawData < b.pointerToRawData + b.sizeOfRawData && b.pointerToRawData < a.pointerToRawData + a.sizeOfRawData) {
        add(b, 'section-overlap-raw', 'medium', `${b.name || '(no name)'} raw data overlaps ${a.name || '(no name)'} in the file.`);
      }
    }
  }
  // SizeOfImage
  if (list.length) {
    let end = 0;
    for (const s of list) end = Math.max(end, s.virtualAddress + Math.max(s.virtualSize, s.sizeOfRawData));
    const sa = oh.sectionAlignment || 0x1000;
    const expect = Math.ceil(end / sa) * sa;
    if (oh.sizeOfImage < end) anomaly(ctx, 'sizeofimage-small', 'medium', `SizeOfImage ${hx(oh.sizeOfImage)} is smaller than the end of the last section ${hx(end)}.`, 'optional header');
    else if (oh.sizeOfImage !== expect) anomaly(ctx, 'sizeofimage-mismatch', 'low', `SizeOfImage ${hx(oh.sizeOfImage)} differs from the aligned end of the last section ${hx(expect)}.`, 'optional header');
  }
}

// ---------------------------------------------------------------- directories
function mapDirectories(ctx: Ctx): void {
  const { pe } = ctx;
  for (const d of pe.dataDirectories) {
    if (!d.present) continue;
    if (d.index === 4) {
      d.fileOffset = d.rva;
      d.section = null;
      continue;
    }
    d.section = sectionForRva(pe, d.rva).section?.name ?? null;
    d.fileOffset = rvaToOffset(pe, d.rva).value;
    if (d.fileOffset === null && d.index !== 4) {
      anomaly(ctx, 'dir-unmapped', 'medium', `${d.name} directory RVA ${hx(d.rva)} has no bytes in the file.`, 'data directories');
    }
  }
  if (pe.dataDirectories[7]?.present) anomaly(ctx, 'dir-architecture', 'low', 'ARCHITECTURE directory is not zero (it is reserved).', 'data directories');
  if (pe.dataDirectories[15]?.present) anomaly(ctx, 'dir-reserved', 'low', 'The last (reserved) data directory is not zero.', 'data directories');
}

function parseEntryPoint(ctx: Ctx): void {
  const { pe } = ctx;
  const oh = pe.optionalHeader!;
  const rva = oh.addressOfEntryPoint;
  const sec = sectionForRva(pe, rva).section;
  const off = rvaToOffset(pe, rva);
  const ep: EntryPoint = { rva, va: oh.imageBase + BigInt(rva), section: sec?.name ?? null, fileOffset: off.value };
  pe.entryPoint = ep;
  if (sec) sec.containsEntryPoint = true;
  if (rva === 0) {
    if (!pe.isDll) anomaly(ctx, 'ep-zero', 'high', 'AddressOfEntryPoint is 0 in an EXE: execution would start at the MZ header.', 'entry point');
    return;
  }
  if (!sec) {
    anomaly(ctx, 'ep-outside', 'high', `Entry point RVA ${hx(rva)} is not inside any section${rva < oh.sizeOfHeaders ? ' (it is in the headers)' : ''}.`, 'entry point');
    return;
  }
  if (!sec.executable) anomaly(ctx, 'ep-not-exec', 'high', `Entry point is in ${sec.name}, which is not marked executable.`, 'entry point');
  const last = pe.sections.reduce((a, b) => (b.virtualAddress > a.virtualAddress ? b : a), pe.sections[0]);
  if (pe.sections.length > 1 && sec === last && !(sec.characteristics & SCN_CNT_CODE)) {
    anomaly(ctx, 'ep-last-section', 'medium', `Entry point is in the last section ${sec.name}: common in packed or infected files.`, 'entry point');
  }
  if (sec.name !== '.text' && sec.name !== 'CODE' && sec.name !== '.code' && !PACKER_SECTION_NAMES[sec.name]) {
    anomaly(ctx, 'ep-section-name', 'low', `Entry point is in ${JSON.stringify(sec.name)}, not in .text.`, 'entry point');
  }
  if (off.value === null) anomaly(ctx, 'ep-memory-only', 'high', `Entry point has no bytes in the file: ${off.reason}`, 'entry point');
}

// ---------------------------------------------------------------- imports
function readCStrAtRva(ctx: Ctx, rva: number, max = 256): string | null {
  const off = rvaToOffset(ctx.pe, rva).value;
  if (off === null) return null;
  return ctx.r.cstr(off, max);
}

function readThunk(ctx: Ctx, rva: number): bigint | null {
  const off = rvaToOffset(ctx.pe, rva).value;
  if (off === null) return null;
  if (ctx.pe.is64) return ctx.r.u64(off);
  const v = ctx.r.u32(off);
  return v === null ? null : BigInt(v);
}

function readThunks(ctx: Ctx, dll: string, intRva: number, iatRva: number, delay: boolean): ImportFunction[] {
  const pe = ctx.pe;
  const width = pe.is64 ? 8 : 4;
  const ordFlag = pe.is64 ? 0x8000000000000000n : 0x80000000n;
  const out: ImportFunction[] = [];
  const useInt = intRva !== 0 && readThunk(ctx, intRva) !== null;
  const table = useInt ? intRva : iatRva;
  for (let i = 0; i < MAX_THUNKS; i++) {
    const thunk = readThunk(ctx, table + i * width);
    if (thunk === null) {
      pe.errors.push(`${dll}: thunk ${i} at RVA ${hx(table + i * width)} is not readable.`);
      break;
    }
    if (thunk === 0n) break;
    const iat = iatRva + i * width;
    const fn: ImportFunction = {
      name: null, hint: null, ordinal: null, ordinalName: null, iatRva: iat, iatVa: (pe.optionalHeader?.imageBase ?? 0n) + BigInt(iat),
      intRva: useInt ? intRva + i * width : null, thunk, hintNameRva: null,
    };
    if (thunk & ordFlag) {
      fn.ordinal = Number(thunk & 0xffffn);
      fn.ordinalName = ordLookup(dll, fn.ordinal, false);
    } else {
      const hn = Number(thunk & 0x7fffffffn);
      fn.hintNameRva = hn;
      const off = rvaToOffset(pe, hn).value;
      if (off === null) {
        pe.errors.push(`${dll}: hint/name for slot ${i} at RVA ${hx(hn)} is not mapped.`);
        if (delay) break;
      } else {
        fn.hint = ctx.r.u16(off);
        fn.name = ctx.r.cstr(off + 2, 512);
      }
    }
    out.push(fn);
  }
  return out;
}

function parseImports(ctx: Ctx): void {
  const { r, pe } = ctx;
  const d = pe.dataDirectories[1];
  if (!d || !d.present) return;
  const base = rvaToOffset(pe, d.rva);
  if (base.value === null) {
    pe.errors.push(`Import directory RVA ${hx(d.rva)} is not mapped: ${base.reason}`);
    return;
  }
  for (let i = 0; i < MAX_IMPORT_DLLS; i++) {
    const rva = d.rva + i * 20;
    const off = rvaToOffset(pe, rva).value;
    if (off === null || !r.has(off, 20)) {
      pe.errors.push(`Import descriptor ${i} at RVA ${hx(rva)} is not readable (missing null terminator?).`);
      break;
    }
    const oft = r.u32(off)!, ts = r.u32(off + 4)!, fwd = r.u32(off + 8)!, nameRva = r.u32(off + 12)!, ft = r.u32(off + 16)!;
    if (oft === 0 && ts === 0 && fwd === 0 && nameRva === 0 && ft === 0) break;
    const dll = readCStrAtRva(ctx, nameRva) ?? `<unreadable name at RVA ${hx(nameRva)}>`;
    const imp: ImportDll = {
      dll, descriptorOffset: off, intRva: oft, iatRva: ft, nameRva, timeDateStamp: ts, forwarderChain: fwd,
      bound: ts !== 0, delayLoad: false, functions: [],
    };
    if (ft === 0 && oft === 0) pe.errors.push(`Import descriptor for ${dll} has no thunk tables.`);
    else imp.functions = readThunks(ctx, dll, oft, ft, false);
    pe.imports.push(imp);
  }
}

function parseDelayImports(ctx: Ctx): void {
  const { r, pe } = ctx;
  const d = pe.dataDirectories[13];
  if (!d || !d.present) return;
  const ib = pe.optionalHeader!.imageBase;
  for (let i = 0; i < MAX_IMPORT_DLLS; i++) {
    const rva = d.rva + i * 32;
    const off = rvaToOffset(pe, rva).value;
    if (off === null || !r.has(off, 32)) {
      pe.errors.push(`Delay import descriptor ${i} at RVA ${hx(rva)} is not readable.`);
      break;
    }
    const vals = [0, 4, 8, 12, 16, 20, 24, 28].map((k) => r.u32(off + k)!);
    if (vals.every((v) => v === 0)) break;
    const [attrs, nameField, , iatField, intField, , , ts] = vals;
    // Attributes bit 0 = 1: fields are RVAs. Old (VC6) format stores VAs.
    const fix = (v: number) => (!(attrs & 1) && BigInt(v) >= ib && ib > 0n ? Number(BigInt(v) - ib) : v);
    const nameRva = fix(nameField), iatRva = fix(iatField), intRva = fix(intField);
    const dll = readCStrAtRva(ctx, nameRva) ?? `<unreadable name at RVA ${hx(nameRva)}>`;
    pe.delayImports.push({
      dll, descriptorOffset: off, intRva, iatRva, nameRva, timeDateStamp: ts, forwarderChain: 0, bound: ts !== 0,
      delayLoad: true, functions: readThunks(ctx, dll, intRva, iatRva, true),
    });
  }
  if (pe.delayImports.length) anomaly(ctx, 'delay-imports', 'info', `Delay-load imports: ${pe.delayImports.map((x) => x.dll).join(', ')}. These DLLs load on first use.`, 'imports');
}

function parseBoundImports(ctx: Ctx): void {
  const { r, pe } = ctx;
  const d = pe.dataDirectories[11];
  if (!d || !d.present) return;
  const base = rvaToOffset(pe, d.rva).value;
  if (base === null) return;
  let p = base;
  for (let i = 0; i < 256 && r.has(p, 8); i++) {
    const ts = r.u32(p)!, nameOff = r.u16(p + 4)!, nrefs = r.u16(p + 6)!;
    if (ts === 0 && nameOff === 0 && nrefs === 0) break;
    const b: BoundImport = { dll: r.cstr(base + nameOff) ?? '?', timeDateStamp: ts, forwarderRefs: [] };
    p += 8;
    for (let k = 0; k < nrefs && r.has(p, 8); k++, p += 8) {
      b.forwarderRefs.push({ dll: r.cstr(base + r.u16(p + 4)!) ?? '?', timeDateStamp: r.u32(p)! });
    }
    pe.boundImports.push(b);
  }
  if (pe.boundImports.length) anomaly(ctx, 'bound-imports', 'info', 'Bound import table present (pre-resolved addresses from link time).', 'imports');
}

// ---------------------------------------------------------------- exports
function parseExports(ctx: Ctx): void {
  const { r, pe } = ctx;
  const d = pe.dataDirectories[0];
  if (!d || !d.present) return;
  const off = rvaToOffset(pe, d.rva).value;
  if (off === null || !r.has(off, 40)) {
    pe.errors.push(`Export directory at RVA ${hx(d.rva)} is not readable.`);
    return;
  }
  const M = (n: string, o: number, s: number, m: string) => readField(r, n, off + o, s, m);
  const fields = [
    M('Characteristics', 0, 4, 'Reserved, must be 0.'),
    M('TimeDateStamp', 4, 4, 'Time the export data was created.'),
    M('MajorVersion', 8, 2, 'Major version (set by the developer).'),
    M('MinorVersion', 10, 2, 'Minor version.'),
    M('Name', 12, 4, 'RVA of the DLL name string as the linker saw it.'),
    M('Base', 16, 4, 'Starting ordinal number (ordinal = Base + index in the function table).'),
    M('NumberOfFunctions', 20, 4, 'Entries in the export address table.'),
    M('NumberOfNames', 24, 4, 'Entries in the name pointer table (named exports).'),
    M('AddressOfFunctions', 28, 4, 'RVA of the export address table.'),
    M('AddressOfNames', 32, 4, 'RVA of the name pointer table (sorted by name).'),
    M('AddressOfNameOrdinals', 36, 4, 'RVA of the ordinal table that pairs each name with a function index.'),
  ].filter((f): f is Field => f !== null);
  const base = r.u32(off + 16)!;
  const nFun = r.u32(off + 20)!;
  const nNames = r.u32(off + 24)!;
  const aFun = r.u32(off + 28)!, aNames = r.u32(off + 32)!, aOrds = r.u32(off + 36)!;
  const info: ExportInfo = {
    offset: off, fields, dllName: readCStrAtRva(ctx, r.u32(off + 12)!), base, numberOfFunctions: nFun, numberOfNames: nNames,
    timeDateStamp: r.u32(off + 4)!, functions: [],
  };
  pe.exports = info;
  if (nFun > MAX_EXPORTS || nNames > MAX_EXPORTS) {
    pe.errors.push(`Export directory claims ${nFun} functions / ${nNames} names; only the first ${MAX_EXPORTS} are read.`);
  }
  const funOff = rvaToOffset(pe, aFun).value;
  const nameOff = nNames ? rvaToOffset(pe, aNames).value : null;
  const ordOff = nNames ? rvaToOffset(pe, aOrds).value : null;
  const funcRva = (idx: number): number | null => (funOff === null ? null : r.u32(funOff + idx * 4));
  const mk = (idx: number, name: string | null, nameIndex: number | null): ExportFunction | null => {
    const rva = funcRva(idx);
    if (rva === null || rva === 0) return null;
    const isFwd = rva >= d.rva && rva < d.rva + d.size;
    return {
      ordinal: base + idx, name, nameIndex, rva,
      forwarder: isFwd ? readCStrAtRva(ctx, rva, 512) : null,
      section: sectionForRva(pe, rva).section?.name ?? null,
    };
  };
  const used = new Set<number>();
  if (nameOff !== null && ordOff !== null) {
    for (let i = 0; i < Math.min(nNames, MAX_EXPORTS); i++) {
      const nRva = r.u32(nameOff + i * 4);
      const idx = r.u16(ordOff + i * 2);
      if (nRva === null || idx === null) {
        pe.errors.push(`Export name ${i} is past the end of the file.`);
        break;
      }
      if (idx >= nFun) continue;
      const f = mk(idx, readCStrAtRva(ctx, nRva, 512), i);
      if (f) {
        info.functions.push(f);
        used.add(idx);
      }
    }
  } else if (nNames) {
    pe.errors.push('Export name or ordinal table is not mapped.');
  }
  for (let idx = 0; idx < Math.min(nFun, MAX_EXPORTS); idx++) {
    if (used.has(idx)) continue;
    if (funcRva(idx) === null) break;
    const f = mk(idx, null, null);
    if (f) info.functions.push(f);
  }
  if (!pe.isDll && info.functions.length) {
    anomaly(ctx, 'exe-exports', 'info', `This EXE exports ${info.functions.length} function(s). Normal for some programs, unusual for most.`, 'exports');
  }
  if (pe.isDll && info.functions.some((f) => f.name === null)) {
    anomaly(ctx, 'ordinal-only-exports', 'info', 'Some exports have no name (ordinal only): callers must use the number.', 'exports');
  }
}

// ---------------------------------------------------------------- relocations
function parseRelocations(ctx: Ctx): void {
  const { r, pe } = ctx;
  const d = pe.dataDirectories[5];
  if (!d || !d.present) {
    const ch = pe.fileHeader!.characteristics;
    if (pe.optionalHeader!.dllCharacteristics & 0x40 && ch & 0x0001) {
      anomaly(ctx, 'aslr-no-relocs', 'low', 'DYNAMIC_BASE is set but relocations are stripped: ASLR cannot move this image.', 'relocations');
    }
    return;
  }
  const info: RelocationInfo = { blockCount: 0, entryCount: 0, types: {}, blocks: [] };
  let rva = d.rva;
  const end = d.rva + d.size;
  for (let guard = 0; rva + 8 <= end && guard < 200000; guard++) {
    const off = rvaToOffset(pe, rva).value;
    if (off === null || !r.has(off, 8)) {
      pe.errors.push(`Relocation block at RVA ${hx(rva)} is not readable.`);
      break;
    }
    const page = r.u32(off)!, size = r.u32(off + 4)!;
    if (size < 8 || rva + size > end + 0) {
      if (size < 8) pe.errors.push(`Relocation block at RVA ${hx(rva)} has invalid size ${size}.`);
      if (size < 8) break;
    }
    const n = Math.floor((Math.min(size, end - rva) - 8) / 2);
    for (let k = 0; k < n; k++) {
      const e = r.u16(off + 8 + k * 2);
      if (e === null) break;
      const t = RELOCATION_TYPES[e >>> 12] ?? `TYPE_${e >>> 12}`;
      info.types[t] = (info.types[t] ?? 0) + 1;
    }
    info.blocks.push({ pageRva: page, size, entries: n });
    info.blockCount++;
    info.entryCount += n;
    rva += size;
  }
  pe.relocations = info;
}

// ---------------------------------------------------------------- TLS
function parseTls(ctx: Ctx): void {
  const { r, pe } = ctx;
  const d = pe.dataDirectories[9];
  if (!d || !d.present) return;
  const off = rvaToOffset(pe, d.rva).value;
  const w = pe.is64 ? 8 : 4;
  if (off === null || !r.has(off, 4 * w + 8)) {
    pe.errors.push(`TLS directory at RVA ${hx(d.rva)} is not readable.`);
    return;
  }
  const P = (n: string, i: number, m: string) => readField(r, n, off + i * w, w, m);
  const fields = [
    P('StartAddressOfRawData', 0, 'VA where the TLS template data starts.'),
    P('EndAddressOfRawData', 1, 'VA where the TLS template data ends.'),
    P('AddressOfIndex', 2, 'VA of the variable that receives the TLS slot index.'),
    P('AddressOfCallBacks', 3, 'VA of a zero-terminated array of TLS callback pointers. Callbacks run BEFORE the entry point.'),
    readField(r, 'SizeOfZeroFill', off + 4 * w, 4, 'Bytes of zeros added after the template data.'),
    readField(r, 'Characteristics', off + 4 * w + 4, 4, 'Alignment flags for the TLS data.'),
  ].filter((f): f is Field => f !== null);
  const v = (i: number) => (pe.is64 ? r.u64(off + i * w)! : BigInt(r.u32(off + i * w)!));
  const tls: TlsInfo = {
    offset: off, fields, startAddressOfRawData: v(0), endAddressOfRawData: v(1), addressOfIndex: v(2), addressOfCallBacks: v(3),
    callbacks: [], callbackRvas: [],
  };
  const ib = pe.optionalHeader!.imageBase;
  if (tls.addressOfCallBacks !== 0n) {
    if (tls.addressOfCallBacks < ib) {
      pe.errors.push(`TLS AddressOfCallBacks ${hx(tls.addressOfCallBacks)} is below ImageBase.`);
    } else {
      const arrRva = Number(tls.addressOfCallBacks - ib);
      for (let i = 0; i < 64; i++) {
        const o = rvaToOffset(pe, arrRva + i * w).value;
        if (o === null) break;
        const cb = pe.is64 ? r.u64(o) : r.u32(o) === null ? null : BigInt(r.u32(o)!);
        if (cb === null || cb === 0n) break;
        tls.callbacks.push(cb);
        tls.callbackRvas.push(Number(cb - ib));
      }
    }
  }
  pe.tls = tls;
  if (tls.callbacks.length) {
    anomaly(ctx, 'tls-callbacks', 'low',
      `${tls.callbacks.length} TLS callback(s) run before the entry point: ${tls.callbacks.map((c) => hx(c)).join(', ')}. ` +
      'Some compilers (MinGW) add their own; any extra callback deserves a breakpoint before you trust the entry point.', 'TLS');
  }
}

// ---------------------------------------------------------------- debug
function parseDebug(ctx: Ctx): void {
  const { r, pe } = ctx;
  const d = pe.dataDirectories[6];
  if (!d || !d.present) return;
  const off = rvaToOffset(pe, d.rva).value;
  if (off === null) {
    pe.errors.push(`Debug directory at RVA ${hx(d.rva)} is not mapped.`);
    return;
  }
  const n = Math.min(Math.floor(d.size / 28), 64);
  for (let i = 0; i < n; i++) {
    const e = off + i * 28;
    if (!r.has(e, 28)) break;
    const type = r.u32(e + 12)!;
    const entry: DebugEntry = {
      offset: e, characteristics: r.u32(e)!, timeDateStamp: r.u32(e + 4)!, majorVersion: r.u16(e + 8)!, minorVersion: r.u16(e + 10)!,
      type, typeName: DEBUG_TYPES[type] ?? `TYPE_${type}`, sizeOfData: r.u32(e + 16)!, addressOfRawData: r.u32(e + 20)!,
      pointerToRawData: r.u32(e + 24)!, codeView: null,
    };
    if (type === 2) {
      const p = entry.pointerToRawData || (rvaToOffset(pe, entry.addressOfRawData).value ?? 0);
      const sig = r.slice(p, 4);
      const sigStr = Array.from(sig, (c) => String.fromCharCode(c)).join('');
      if (sigStr === 'RSDS' && r.has(p, 24)) {
        const g = r.slice(p + 4, 16);
        const h = (a: number, b: number) => Array.from(g.subarray(a, b), (x) => x.toString(16).padStart(2, '0')).join('');
        const d1 = r.u32(p + 4)!.toString(16).padStart(8, '0');
        const d2 = r.u16(p + 8)!.toString(16).padStart(4, '0');
        const d3 = r.u16(p + 10)!.toString(16).padStart(4, '0');
        const guid = `${d1}-${d2}-${d3}-${h(8, 10)}-${h(10, 16)}`.toUpperCase();
        const age = r.u32(p + 20)!;
        const path = decodeUtf8(r.slice(p + 24, Math.max(0, Math.min(entry.sizeOfData - 24, 1024))));
        entry.codeView = { signature: 'RSDS', guid: `{${guid}}`, age, pdbPath: path, symbolId: guid.replace(/-/g, '') + age.toString(16).toUpperCase() };
      } else if (sigStr === 'NB10' && r.has(p, 16)) {
        const ts = r.u32(p + 8)!;
        const age = r.u32(p + 12)!;
        const path = decodeUtf8(r.slice(p + 16, Math.max(0, Math.min(entry.sizeOfData - 16, 1024))));
        entry.codeView = { signature: 'NB10', guid: null, age, pdbPath: path, symbolId: ts.toString(16).toUpperCase() + age.toString(16).toUpperCase() };
      } else if (sig.length === 4) {
        entry.codeView = { signature: sigStr, guid: null, age: 0, pdbPath: '', symbolId: '' };
      }
    }
    pe.debug.push(entry);
  }
  for (const e of pe.debug) {
    if (e.codeView?.pdbPath) anomaly(ctx, 'pdb-path', 'info', `PDB path left by the build: ${e.codeView.pdbPath} (can reveal the developer's folder or user name).`, 'debug');
  }
}

function decodeUtf8(b: Uint8Array): string {
  const z = b.indexOf(0);
  const s = z >= 0 ? b.subarray(0, z) : b;
  try {
    return new TextDecoder('utf-8').decode(s);
  } catch {
    return Array.from(s, (c) => String.fromCharCode(c)).join('');
  }
}

// ---------------------------------------------------------------- certificate (security directory)
function parseCertificate(ctx: Ctx): void {
  const { r, pe } = ctx;
  const d = pe.dataDirectories[4];
  if (!d || !d.present) return;
  // NOTE: this directory's "VirtualAddress" is a FILE OFFSET.
  const info: CertificateInfo = { fileOffset: d.rva, size: d.size, inFile: d.rva + d.size <= r.length, entries: [] };
  let p = d.rva;
  const end = Math.min(d.rva + d.size, r.length);
  for (let i = 0; i < 64 && p + 8 <= end; i++) {
    const len = r.u32(p)!, rev = r.u16(p + 4)!, type = r.u16(p + 6)!;
    info.entries.push({ offset: p, length: len, revision: rev, type, typeName: CERTIFICATE_TYPES[type] ?? `TYPE_${type}` });
    if (len < 8) break;
    p += (len + 7) & ~7;
  }
  pe.certificate = info;
  if (!info.inFile) anomaly(ctx, 'cert-past-eof', 'medium', 'The certificate table runs past the end of the file.', 'security directory');
  const secEnd = pe.sections.reduce((m, s) => Math.max(m, s.pointerToRawData + s.sizeOfRawData), 0);
  if (d.rva < secEnd) anomaly(ctx, 'cert-inside', 'medium', 'The certificate table starts inside section data (it normally sits at the end of the file).', 'security directory');
  anomaly(ctx, 'signed', 'info', 'The file carries an Authenticode certificate table. Being signed does not prove it is safe; the signature is not verified here.', 'security directory');
}

// ---------------------------------------------------------------- CLR
function parseClr(ctx: Ctx): void {
  const { r, pe } = ctx;
  const d = pe.dataDirectories[14];
  if (!d || !d.present) return;
  const off = rvaToOffset(pe, d.rva).value;
  if (off === null || !r.has(off, 24)) {
    pe.errors.push(`CLR header at RVA ${hx(d.rva)} is not readable.`);
    return;
  }
  const flags = r.u32(off + 16)!;
  const info: ClrInfo = {
    offset: off, cb: r.u32(off)!, runtimeVersion: `${r.u16(off + 4)}.${r.u16(off + 6)}`, metadataRva: r.u32(off + 8)!,
    metadataSize: r.u32(off + 12)!, flags, flagNames: decodeFlags(flags, COMIMAGE_FLAGS), entryPointToken: r.u32(off + 20)!,
    metadataVersion: null,
  };
  const mo = rvaToOffset(pe, info.metadataRva).value;
  if (mo !== null && r.u32(mo) === 0x424a5342) {
    const len = r.u32(mo + 12) ?? 0;
    info.metadataVersion = r.cstr(mo + 16, Math.min(len, 255));
  }
  pe.clr = info;
  anomaly(ctx, 'dotnet', 'info', '.NET assembly: the code is CIL bytecode. Use a .NET decompiler (dnSpy/ILSpy) rather than x86 disassembly.', 'CLR header');
}

// ---------------------------------------------------------------- overlay
function parseOverlay(ctx: Ctx): void {
  const { r, pe } = ctx;
  const fileSize = r.length;
  let best: [number, number] = [0, 0];
  const upd = (o: number, s: number) => {
    if (best[0] + best[1] < o + s && o + s <= fileSize) best = [o, s];
  };
  upd(pe.optionalHeader!.offset, pe.fileHeader!.sizeOfOptionalHeader);
  for (const s of pe.sections) upd(s.pointerToRawData, s.sizeOfRawData);
  for (const d of pe.dataDirectories) {
    if (d.index === 4) continue;
    if (d.index >= Math.min(pe.optionalHeader!.numberOfRvaAndSizes, 16)) continue;
    const res = rvaToOffset(pe, d.rva);
    // pefile maps RVAs outside sections to themselves when below the file size.
    let o: number | null = res.value;
    if (o === null && res.region !== 'memory-only' && res.region !== 'section' && d.rva < fileSize) o = d.rva;
    if (o === null && res.region === 'memory-only') o = memoryOnlyOffset(pe, d.rva);
    if (o !== null) upd(o, d.size);
  }
  const start = best[0] + best[1];
  if (fileSize <= start) return;
  const size = fileSize - start;
  const cert = pe.certificate;
  let certBytes = 0;
  if (cert) {
    const a = Math.max(start, cert.fileOffset), b = Math.min(fileSize, cert.fileOffset + cert.size);
    certBytes = Math.max(0, b - a);
  }
  const data = r.slice(start, size);
  const info: OverlayInfo = {
    offset: start, size, entropy: shannonEntropy(data), magic: identify(data), containsCertificate: certBytes > 0, nonCertificateSize: size - certBytes,
  };
  pe.overlay = info;
  if (info.nonCertificateSize > 0) {
    anomaly(ctx, 'overlay', info.entropy > 7.2 ? 'medium' : 'low',
      `${info.nonCertificateSize} byte(s) of overlay data after the last section at offset ${hx(start)}` +
      (info.magic.length ? ` (starts like ${info.magic[0].name})` : '') + '. Installers, droppers and self-extractors keep payloads here.', 'overlay');
  }
}

/** pefile maps an RVA in a section's virtual-only tail to raw + delta; needed for its overlay rule. */
function memoryOnlyOffset(pe: AddressSpace, rva: number): number | null {
  const s = sectionForRva(pe, rva).section;
  if (!s) return null;
  const oh = pe.optionalHeader!;
  let sa = oh.sectionAlignment;
  if (sa < 0x1000) sa = oh.fileAlignment;
  const va = sa && s.virtualAddress % sa ? sa * Math.floor(s.virtualAddress / sa) : s.virtualAddress;
  let raw = (s.pointerToRawData & ~0x1ff) >>> 0;
  if (oh.sectionAlignment < 0x1000 && s.pointerToRawData === s.virtualAddress) raw = s.virtualAddress;
  return rva - va + raw;
}

// ---------------------------------------------------------------- imphash (pefile get_imphash)
function computeImphash(ctx: Ctx): void {
  const { pe } = ctx;
  if (!pe.imports.length) return;
  const parts: string[] = [];
  for (const imp of pe.imports) {
    let lib = imp.dll.toLowerCase();
    const dot = lib.lastIndexOf('.');
    if (dot >= 0 && ['ocx', 'sys', 'dll'].includes(lib.slice(dot + 1))) lib = lib.slice(0, dot);
    for (const f of imp.functions) {
      let fn: string | null = f.name;
      if (!fn && f.ordinal !== null) fn = ordLookup(imp.dll, f.ordinal, true);
      if (!fn) continue;
      parts.push(`${lib}.${fn.toLowerCase()}`);
    }
  }
  pe.imphashInput = parts.join(',');
  pe.imphash = md5(new TextEncoder().encode(pe.imphashInput));
}

// ---------------------------------------------------------------- whole-file anomalies
function globalAnomalies(ctx: Ctx): void {
  const { pe } = ctx;
  const all = [...pe.imports, ...pe.delayImports].flatMap((d) => d.functions.map((f) => f.name ?? ''));
  const has = (n: string) => all.some((x) => x === n || x === n + 'A' || x === n + 'W' || x === n + 'ExA' || x === n + 'ExW');
  if (pe.isPE && !pe.clr) {
    if (pe.imports.length === 0) anomaly(ctx, 'no-imports', 'medium', 'No import table: the program must find APIs itself (packed, shellcode-like, or a resource-only DLL).', 'imports');
    else if (all.length <= 10 && has('GetProcAddress') && has('LoadLibrary')) {
      anomaly(ctx, 'few-imports', 'medium', `Only ${all.length} imported functions including LoadLibrary and GetProcAddress: the real imports are probably resolved at run time (packer).`, 'imports');
    }
  }
  if (pe.optionalHeader && pe.optionalHeader.sizeOfHeaders > pe.size) {
    anomaly(ctx, 'headers-past-eof', 'medium', 'SizeOfHeaders is larger than the file.', 'optional header');
  }
}
