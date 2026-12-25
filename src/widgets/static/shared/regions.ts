/**
 * Maps every byte of a PE file to the structure it belongs to (for the hex viewer overlay)
 * and finds the header field at a given offset.
 */
import { sectionFileSpan, type DataDirectory, type Field, type PEFile } from '../../../engine/pe';

export type RegionKind = 'dos' | 'stub' | 'rich' | 'sig' | 'coff' | 'opt' | 'dd' | 'sechdr' | 'hdrpad' | 'section' | 'gap' | 'overlay';

export interface Region {
  start: number;
  /** exclusive */
  end: number;
  kind: RegionKind;
  label: string;
  /** For sections: index, used to alternate shades so neighbours stay distinct. */
  index?: number;
}

export const REGION_INFO: Record<RegionKind, { name: string; note: string }> = {
  dos: { name: 'DOS header', note: '64 bytes starting with MZ. Only e_magic and e_lfanew matter to Windows.' },
  stub: { name: 'DOS stub', note: 'A tiny 16-bit program that prints "This program cannot be run in DOS mode".' },
  rich: { name: 'Rich header', note: 'XOR-encoded list of the Microsoft tools that built the file. Not used by the loader.' },
  sig: { name: 'PE signature', note: 'The 4 bytes 50 45 00 00 ("PE\\0\\0") at e_lfanew.' },
  coff: { name: 'COFF file header', note: '20 bytes: CPU, section count, timestamp, flags.' },
  opt: { name: 'Optional header', note: 'Entry point, image base, alignment, sizes, subsystem and security flags.' },
  dd: { name: 'Data directories', note: 'Table of 8-byte entries (RVA + size) pointing at imports, resources, TLS and more.' },
  sechdr: { name: 'Section table', note: 'One 40-byte header per section: name, memory and file position, flags.' },
  hdrpad: { name: 'Header padding', note: 'The rest of SizeOfHeaders, usually zeros. Mapped into memory with the headers.' },
  section: { name: 'Section data', note: 'The raw bytes of a section, copied into memory at its VirtualAddress.' },
  gap: { name: 'Not covered', note: 'Bytes outside every header and section (alignment padding or hidden data).' },
  overlay: { name: 'Overlay', note: 'Bytes after the last section. The loader does not map them into memory.' },
};

function rawRegions(pe: PEFile): Region[] {
  const out: Region[] = [];
  const size = pe.size;
  const push = (start: number, end: number, kind: RegionKind, label: string, index?: number) => {
    const s = Math.max(0, Math.min(start, size));
    const e = Math.max(s, Math.min(end, size));
    if (e > s) out.push({ start: s, end: e, kind, label, index });
  };
  if (!pe.dos) return out;
  push(0, 0x40, 'dos', 'DOS header');
  if (pe.ntSignature) push(pe.ntSignature.offset, pe.ntSignature.offset + 4, 'sig', 'PE signature');
  if (pe.fileHeader) push(pe.fileHeader.offset, pe.fileHeader.offset + 20, 'coff', 'COFF file header');
  const oh = pe.optionalHeader;
  if (oh) {
    const ddStart = pe.dataDirectories.length ? pe.dataDirectories[0].entryOffset : oh.offset + oh.declaredSize;
    push(oh.offset, ddStart, 'opt', `Optional header (${oh.format})`);
    if (pe.dataDirectories.length) {
      const last = pe.dataDirectories[pe.dataDirectories.length - 1];
      push(ddStart, last.entryOffset + 8, 'dd', 'Data directories');
    }
  }
  pe.sections.forEach((s) => push(s.headerOffset, s.headerOffset + 40, 'sechdr', `Section header ${s.name || '(no name)'}`, s.index));
  if (pe.rich) push(pe.rich.offset, pe.rich.end, 'rich', 'Rich header');
  push(pe.dos.stub.offset, pe.dos.stub.offset + pe.dos.stub.size, 'stub', 'DOS stub');
  const tableEnd = pe.sections.length
    ? pe.sections[pe.sections.length - 1].headerOffset + 40
    : oh ? oh.offset + oh.declaredSize : pe.fileHeader ? pe.fileHeader.offset + 20 : 0x40;
  if (oh) push(tableEnd, oh.sizeOfHeaders, 'hdrpad', 'Header padding');
  for (const s of pe.sections) {
    if (!s.sizeOfRawData) continue;
    const span = sectionFileSpan(pe, s);
    push(span.start, span.end, 'section', `Section ${s.name || '(no name)'}`, s.index);
  }
  if (pe.overlay && pe.overlay.size > 0) push(pe.overlay.offset, pe.overlay.offset + pe.overlay.size, 'overlay', 'Overlay');
  return out;
}

/**
 * Non-overlapping regions covering the whole file, sorted by offset. Where malformed
 * headers overlap, the first rule above wins (headers before stub, stub before sections).
 */
export function buildRegions(pe: PEFile): Region[] {
  const size = pe.size;
  if (!pe.isPE || !pe.dos) return size ? [{ start: 0, end: size, kind: 'gap', label: 'Not a PE file: no structure overlay' }] : [];
  const raw = rawRegions(pe);
  const cuts = new Set<number>([0, size]);
  for (const r of raw) { cuts.add(r.start); cuts.add(r.end); }
  const pts = [...cuts].filter((x) => x >= 0 && x <= size).sort((a, b) => a - b);
  const out: Region[] = [];
  for (let i = 0; i + 1 < pts.length; i++) {
    const a = pts[i];
    const b = pts[i + 1];
    if (b <= a) continue;
    const hit = raw.find((r) => r.start <= a && r.end >= b);
    const reg: Region = hit
      ? { start: a, end: b, kind: hit.kind, label: hit.label, index: hit.index }
      : { start: a, end: b, kind: 'gap', label: 'Not covered by any header or section' };
    const prev = out[out.length - 1];
    if (prev && prev.kind === reg.kind && prev.label === reg.label && prev.end === a) prev.end = b;
    else out.push(reg);
  }
  return out;
}

/** Binary search: the region holding `offset`. */
export function regionAt(regions: Region[], offset: number): Region | null {
  let lo = 0;
  let hi = regions.length - 1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    const r = regions[mid];
    if (offset < r.start) hi = mid - 1;
    else if (offset >= r.end) lo = mid + 1;
    else return r;
  }
  return null;
}

/** CSS class used to colour a region in the hex view. */
export function regionClass(r: Region | null): string {
  if (!r) return '';
  if (r.kind === 'section' || r.kind === 'sechdr') return `rg-${r.kind} rg-${r.kind}-${(r.index ?? 0) % 2}`;
  return `rg-${r.kind}`;
}

// ---------------------------------------------------------------- fields
export interface LocatedField {
  group: string;
  /** Key for pe-field-notes: DOS, NT, COFF, OPT, DD, SEC */
  noteGroup: 'DOS' | 'NT' | 'COFF' | 'OPT' | 'DD' | 'SEC';
  field: Field;
  /** For data directories: the directory name; for sections: the section name. */
  owner?: string;
}

/** Two synthetic fields (VirtualAddress, Size) per data directory entry. */
export function dataDirFields(pe: PEFile, d: DataDirectory): Field[] {
  const sec = d.index === 4 ? 'a file offset, not an RVA' : 'an RVA';
  return [
    {
      name: 'VirtualAddress', offset: d.entryOffset, size: 4, value: d.rva, hex: '0x' + d.rva.toString(16).padStart(8, '0'),
      meaning: `Where the ${d.name} data starts (${sec}).`,
      decoded: d.present ? (d.section ? `in ${d.section}` : d.index === 4 ? `file offset 0x${d.rva.toString(16)}` : 'not inside a section') : 'not present',
    },
    {
      name: 'Size', offset: d.entryOffset + 4, size: 4, value: d.size, hex: '0x' + d.size.toString(16).padStart(8, '0'),
      meaning: `Size in bytes of the ${d.name} data.`,
    },
  ];
}

export function ntSignatureField(pe: PEFile): Field | null {
  if (!pe.ntSignature) return null;
  const v = pe.ntSignature.value;
  return {
    name: 'Signature', offset: pe.ntSignature.offset, size: 4, value: v, hex: '0x' + v.toString(16).padStart(8, '0'),
    meaning: 'Must be 50 45 00 00 ("PE\\0\\0"). Marks the start of the NT headers.',
    decoded: pe.ntSignature.valid ? 'PE\\0\\0 (valid)' : 'not a valid PE signature',
  };
}

/** Every header field with its group, in file order. */
export function allFields(pe: PEFile): LocatedField[] {
  const out: LocatedField[] = [];
  for (const f of pe.dos?.fields ?? []) out.push({ group: 'DOS header', noteGroup: 'DOS', field: f });
  const sig = ntSignatureField(pe);
  if (sig) out.push({ group: 'NT headers', noteGroup: 'NT', field: sig });
  for (const f of pe.fileHeader?.fields ?? []) out.push({ group: 'COFF file header', noteGroup: 'COFF', field: f });
  for (const f of pe.optionalHeader?.fields ?? []) out.push({ group: 'Optional header', noteGroup: 'OPT', field: f });
  for (const d of pe.dataDirectories) for (const f of dataDirFields(pe, d)) out.push({ group: `Data directory ${d.index} ${d.name}`, noteGroup: 'DD', field: f, owner: d.name });
  for (const s of pe.sections) for (const f of s.fields) out.push({ group: `Section header ${s.name}`, noteGroup: 'SEC', field: f, owner: s.name });
  return out;
}

const fieldCache = new WeakMap<PEFile, LocatedField[]>();
export function fieldAt(pe: PEFile, offset: number): LocatedField | null {
  let list = fieldCache.get(pe);
  if (!list) {
    list = allFields(pe);
    fieldCache.set(pe, list);
  }
  for (const lf of list) if (offset >= lf.field.offset && offset < lf.field.offset + lf.field.size) return lf;
  return null;
}

/** Data directories whose data covers this file offset. */
export function dataDirsAt(pe: PEFile, offset: number): DataDirectory[] {
  return pe.dataDirectories.filter((d) => d.present && d.fileOffset !== null && offset >= d.fileOffset && offset < d.fileOffset + d.size);
}
