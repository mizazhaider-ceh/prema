/**
 * Address conversions: RVA <-> file offset, VA <-> RVA, section lookup.
 *
 * The rules follow pefile (and the Windows loader) so results match
 * pefile.get_offset_from_rva / get_rva_from_offset whenever a value is returned:
 * - a section's start RVA is rounded down to SectionAlignment (FileAlignment when
 *   SectionAlignment < 0x1000) and its PointerToRawData is rounded down to 0x200;
 * - a section covers max(VirtualSize, SizeOfRawData) bytes of RVA space (only
 *   VirtualSize when SizeOfRawData runs past the end of the file), cut where the
 *   next section starts.
 *
 * Where pefile would still return a number for an address that has no bytes in
 * the file, these helpers return value null with a reason, because for a learner
 * the honest answer is "there is nothing in the file there".
 */

import type { PEFile, Section } from './types';

/** The parts of a parsed PE the helpers need (lets the parser use them mid-parse). */
export interface AddressSpace {
  size: number;
  sections: Pick<Section, 'index' | 'name' | 'virtualAddress' | 'virtualSize' | 'sizeOfRawData' | 'pointerToRawData'>[];
  optionalHeader: { sectionAlignment: number; fileAlignment: number; sizeOfHeaders: number; imageBase: bigint; sizeOfImage: number } | null;
}

export type Region = 'header' | 'section' | 'memory-only' | 'file-padding' | 'gap' | 'overlay' | 'outside';

export interface AddressResult {
  /** The converted address, or null when it is not mapped. */
  value: number | null;
  /** Why value is null (or a caution note when it is not). */
  reason: string | null;
  region: Region;
  section: string | null;
  sectionIndex: number | null;
}

export interface SectionLookup {
  section: Section | null;
  reason: string | null;
}

const hx = (n: number | bigint) => '0x' + n.toString(16);

function alignedVa(space: AddressSpace, va: number): number {
  const oh = space.optionalHeader;
  if (!oh) return va;
  let sa = oh.sectionAlignment;
  if (sa < 0x1000) sa = oh.fileAlignment;
  if (sa && va % sa) return sa * Math.floor(va / sa);
  return va;
}

function alignedRaw(space: AddressSpace, s: AddressSpace['sections'][number]): number {
  let p = (s.pointerToRawData & ~0x1ff) >>> 0;
  const oh = space.optionalHeader;
  if (oh && oh.sectionAlignment < 0x1000 && s.pointerToRawData === s.virtualAddress) p = s.virtualAddress;
  return p;
}

type SecLike = AddressSpace['sections'][number];

const sortedCache = new WeakMap<object, SecLike[]>();
/** Sections sorted by VirtualAddress (stable), as pefile keeps them. */
function sorted(space: AddressSpace): SecLike[] {
  let s = sortedCache.get(space.sections);
  if (!s) {
    s = space.sections.slice().sort((a, b) => a.virtualAddress - b.virtualAddress || a.index - b.index);
    sortedCache.set(space.sections, s);
  }
  return s;
}

/** RVA span [start, end) a section covers, using pefile's rules. */
export function sectionRvaSpan(space: AddressSpace, s: SecLike): { start: number; end: number } {
  const list = sorted(space);
  const start = alignedVa(space, s.virtualAddress);
  let size: number;
  if (space.size - alignedRaw(space, s) < s.sizeOfRawData) size = s.virtualSize;
  else size = Math.max(s.sizeOfRawData, s.virtualSize);
  const pos = list.indexOf(s);
  const next = pos >= 0 ? list[pos + 1] : undefined;
  if (next && next.virtualAddress > s.virtualAddress && start + size > next.virtualAddress) {
    size = next.virtualAddress - start;
  }
  return { start, end: start + size };
}

/** Raw file span [start, end) of a section, using pefile's rules. */
export function sectionFileSpan(space: AddressSpace, s: SecLike): { start: number; end: number } {
  const start = alignedRaw(space, s);
  return { start, end: start + s.sizeOfRawData };
}

function findByRva(space: AddressSpace, rva: number): SecLike | null {
  for (const s of sorted(space)) {
    const { start, end } = sectionRvaSpan(space, s);
    if (rva >= start && rva < end) return s;
  }
  return null;
}

function findByOffset(space: AddressSpace, off: number): SecLike | null {
  for (const s of sorted(space)) {
    const { start, end } = sectionFileSpan(space, s);
    if (off >= start && off < end) return s;
  }
  return null;
}

function asSection(s: SecLike): Section {
  return s as Section;
}

/** Section whose memory range contains the RVA. */
export function sectionForRva(pe: AddressSpace, rva: number): SectionLookup {
  if (!Number.isFinite(rva) || rva < 0) return { section: null, reason: 'An RVA cannot be negative.' };
  const found = findByRva(pe, rva);
  if (!found) {
    const hdr = pe.optionalHeader?.sizeOfHeaders ?? 0;
    if (rva < hdr) return { section: null, reason: `RVA ${hx(rva)} is in the headers (below SizeOfHeaders ${hx(hdr)}), not in a section.` };
    return { section: null, reason: `No section covers RVA ${hx(rva)}.` };
  }
  return { section: asSection(found), reason: null };
}

/** Section whose raw data contains the file offset. */
export function sectionForOffset(pe: AddressSpace, offset: number): SectionLookup {
  if (!Number.isFinite(offset) || offset < 0) return { section: null, reason: 'A file offset cannot be negative.' };
  if (offset >= pe.size) return { section: null, reason: `Offset ${hx(offset)} is past the end of the file (size ${hx(pe.size)}).` };
  const found = findByOffset(pe, offset);
  if (!found) {
    const hdr = pe.optionalHeader?.sizeOfHeaders ?? 0;
    if (offset < hdr) return { section: null, reason: `Offset ${hx(offset)} is in the headers, not in a section.` };
    return { section: null, reason: `No section's raw data covers offset ${hx(offset)}.` };
  }
  return { section: asSection(found), reason: null };
}

/** RVA -> file offset. */
export function rvaToOffset(pe: AddressSpace, rva: number): AddressResult {
  if (!Number.isFinite(rva) || rva < 0 || rva > 0xffffffff) {
    return { value: null, reason: 'Not a valid 32-bit RVA.', region: 'outside', section: null, sectionIndex: null };
  }
  const s = findByRva(pe, rva);
  if (s) {
    const va = alignedVa(pe, s.virtualAddress);
    const raw = alignedRaw(pe, s);
    const delta = rva - va;
    if (delta < s.sizeOfRawData) {
      const off = raw + delta;
      if (off >= pe.size) {
        return {
          value: null, region: 'section', section: s.name, sectionIndex: s.index,
          reason: `RVA ${hx(rva)} maps to offset ${hx(off)} in ${s.name}, but the file ends at ${hx(pe.size)} (truncated file).`,
        };
      }
      return { value: off, reason: null, region: 'section', section: s.name, sectionIndex: s.index };
    }
    return {
      value: null, region: 'memory-only', section: s.name, sectionIndex: s.index,
      reason:
        `This RVA is in memory only, it has no bytes in the file: ${hx(rva)} is ${hx(delta)} bytes into ${s.name}, ` +
        `past its raw data (SizeOfRawData ${hx(s.sizeOfRawData)}). The loader fills this part with zeros.`,
    };
  }
  const oh = pe.optionalHeader;
  const hdr = Math.min(oh?.sizeOfHeaders ?? 0, pe.size);
  if (rva < hdr || (pe.sections.length === 0 && rva < pe.size)) {
    return {
      value: rva, region: 'header', section: null, sectionIndex: null,
      reason: 'In the header region the RVA equals the file offset (headers are mapped 1:1 at the image base).',
    };
  }
  if (oh && rva < oh.sizeOfImage) {
    return { value: null, region: 'gap', section: null, sectionIndex: null,
      reason: `RVA ${hx(rva)} is inside SizeOfImage but not covered by the headers or any section.` };
  }
  return { value: null, region: 'outside', section: null, sectionIndex: null,
    reason: `RVA ${hx(rva)} is outside the image (SizeOfImage ${hx(oh?.sizeOfImage ?? 0)}).` };
}

/** File offset -> RVA. */
export function offsetToRva(pe: AddressSpace, offset: number): AddressResult {
  if (!Number.isFinite(offset) || offset < 0) {
    return { value: null, reason: 'A file offset cannot be negative.', region: 'outside', section: null, sectionIndex: null };
  }
  if (offset >= pe.size) {
    return { value: null, reason: `Offset ${hx(offset)} is past the end of the file.`, region: 'outside', section: null, sectionIndex: null };
  }
  const s = findByOffset(pe, offset);
  if (s) {
    const rva = offset - alignedRaw(pe, s) + alignedVa(pe, s.virtualAddress);
    const delta = offset - alignedRaw(pe, s);
    if (s.virtualSize && delta >= s.virtualSize) {
      return {
        value: rva, region: 'file-padding', section: s.name, sectionIndex: s.index,
        reason: `Offset is in ${s.name}'s file padding, past its VirtualSize ${hx(s.virtualSize)}; it may not be loaded.`,
      };
    }
    return { value: rva, reason: null, region: 'section', section: s.name, sectionIndex: s.index };
  }
  const oh = pe.optionalHeader;
  const hdr = oh?.sizeOfHeaders ?? 0;
  const lowestVa = pe.sections.length ? Math.min(...pe.sections.map((s) => alignedVa(pe, s.virtualAddress))) : Infinity;
  if (offset < hdr && offset < lowestVa) {
    return { value: offset, region: 'header', section: null, sectionIndex: null,
      reason: 'In the header region the file offset equals the RVA.' };
  }
  let lastRawEnd = 0;
  for (const sec of pe.sections) lastRawEnd = Math.max(lastRawEnd, sectionFileSpan(pe, sec).end);
  if (offset >= Math.max(lastRawEnd, hdr)) {
    return { value: null, region: 'overlay', section: null, sectionIndex: null,
      reason: `Offset ${hx(offset)} is after the last section's raw data (overlay). Overlay data is not loaded into memory.` };
  }
  return { value: null, region: 'gap', section: null, sectionIndex: null,
    reason: `Offset ${hx(offset)} is not inside the headers or any section's raw data.` };
}

/** VA -> RVA (VA minus ImageBase). */
export function vaToRva(pe: AddressSpace, va: bigint | number): AddressResult {
  const oh = pe.optionalHeader;
  if (!oh) return { value: null, reason: 'No optional header, so no ImageBase.', region: 'outside', section: null, sectionIndex: null };
  const v = BigInt(va);
  if (v < oh.imageBase) {
    return { value: null, region: 'outside', section: null, sectionIndex: null,
      reason: `VA ${hx(v)} is below ImageBase ${hx(oh.imageBase)}.` };
  }
  const r = v - oh.imageBase;
  if (r >= BigInt(oh.sizeOfImage) || r > 0xffffffffn) {
    return { value: null, region: 'outside', section: null, sectionIndex: null,
      reason: `VA ${hx(v)} is past the end of the image (ImageBase ${hx(oh.imageBase)} + SizeOfImage ${hx(oh.sizeOfImage)}).` };
  }
  const rva = Number(r);
  const s = sectionForRva(pe, rva).section;
  return { value: rva, reason: null, region: s ? 'section' : 'header', section: s?.name ?? null, sectionIndex: s?.index ?? null };
}

export interface VaResult {
  value: bigint | null;
  reason: string | null;
}

/** RVA -> VA (ImageBase + RVA). */
export function rvaToVa(pe: AddressSpace, rva: number): VaResult {
  const oh = pe.optionalHeader;
  if (!oh) return { value: null, reason: 'No optional header, so no ImageBase.' };
  if (!Number.isFinite(rva) || rva < 0 || rva > 0xffffffff) return { value: null, reason: 'Not a valid 32-bit RVA.' };
  const note = rva >= oh.sizeOfImage ? `RVA ${hx(rva)} is past SizeOfImage ${hx(oh.sizeOfImage)}.` : null;
  return { value: oh.imageBase + BigInt(rva), reason: note };
}

/** VA -> file offset (convenience). */
export function vaToOffset(pe: AddressSpace, va: bigint | number): AddressResult {
  const r = vaToRva(pe, va);
  if (r.value === null) return r;
  return rvaToOffset(pe, r.value);
}

/** Locator for bytes/strings.ts: file offset -> section and RVA. */
export function peLocator(pe: PEFile): (offset: number) => { section: string | null; rva: number | null } | null {
  return (offset: number) => {
    const r = offsetToRva(pe, offset);
    return { section: r.section, rva: r.value };
  };
}
