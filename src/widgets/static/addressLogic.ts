/**
 * Address conversion with worked steps for the address converter. The numbers come from the
 * engine (rvaToOffset, offsetToRva, section spans); this file only explains them.
 */
import { offsetToRva, rvaToOffset, sectionFileSpan, sectionRvaSpan, type PEFile, type Region, type Section } from '../../engine/pe';
import { hx } from './shared/format';

export type AddrKind = 'offset' | 'rva' | 'va';

export interface Conversion {
  from: AddrKind;
  input: bigint;
  offset: number | null;
  rva: number | null;
  va: bigint | null;
  region: Region | 'invalid';
  section: Section | null;
  /** plain steps, each with an optional equation line */
  steps: { text: string; eq?: string }[];
  /** short explanation when a value is missing */
  note: string | null;
}

function sec(pe: PEFile, idx: number | null): Section | null {
  return idx === null ? null : pe.sections.find((s) => s.index === idx) ?? null;
}

/** Converts between file offset, RVA and VA. `base` is where the image is loaded (ImageBase unless ASLR moved it). */
export function convertAddress(pe: PEFile, from: AddrKind, input: bigint, base?: bigint): Conversion {
  const oh = pe.optionalHeader;
  const b = base ?? oh?.imageBase ?? 0n;
  const steps: Conversion['steps'] = [];
  const out: Conversion = { from, input, offset: null, rva: null, va: null, region: 'invalid', section: null, steps, note: null };
  if (!pe.isPE || !oh) {
    out.note = 'Not a PE file: there is no section table to convert with.';
    return out;
  }
  const baseNote = b === oh.imageBase ? `ImageBase ${hx(b)}` : `the load address ${hx(b)} (ImageBase in the file is ${hx(oh.imageBase)})`;

  const explainSection = (s: Section) => {
    const rs = sectionRvaSpan(pe, s);
    const fs = sectionFileSpan(pe, s);
    steps.push({
      text: `Find the section. ${s.name} covers RVA ${hx(rs.start)} to ${hx(rs.end)} in memory and offset ${hx(fs.start)} to ${hx(fs.end)} in the file.`,
    });
    if (rs.start !== s.virtualAddress || fs.start !== s.pointerToRawData) {
      steps.push({ text: `The loader rounds this section's start down (VirtualAddress ${hx(s.virtualAddress)}, PointerToRawData ${hx(s.pointerToRawData)}), so the rounded values are used.` });
    }
    return { rs, fs };
  };

  let rva: number | null = null;
  if (from === 'va') {
    if (input < b) {
      out.note = `VA ${hx(input)} is below ${baseNote}: it is not inside this image.`;
      steps.push({ text: out.note });
      out.region = 'outside';
      return out;
    }
    const r = input - b;
    steps.push({ text: `Subtract the base: RVA = VA - ${baseNote}.`, eq: `${hx(input)} - ${hx(b)} = ${hx(r)}` });
    if (r >= BigInt(oh.sizeOfImage)) {
      out.note = `RVA ${hx(r)} is past SizeOfImage ${hx(oh.sizeOfImage)}: the address is outside this image.`;
      steps.push({ text: out.note });
      out.region = 'outside';
      return out;
    }
    rva = Number(r);
    out.va = input;
  } else if (from === 'rva') {
    if (input > 0xffffffffn) { out.note = 'An RVA is a 32-bit number.'; return out; }
    rva = Number(input);
    out.va = b + input;
    steps.push({ text: `Add the base: VA = ${baseNote} + RVA.`, eq: `${hx(b)} + ${hx(rva)} = ${hx(out.va)}` });
    if (rva >= oh.sizeOfImage) steps.push({ text: `Note: RVA ${hx(rva)} is past SizeOfImage ${hx(oh.sizeOfImage)}, so nothing is mapped there.` });
  }

  if (rva !== null) {
    out.rva = rva;
    const r = rvaToOffset(pe, rva);
    out.region = r.region;
    out.section = sec(pe, r.sectionIndex);
    if (r.region === 'header') {
      steps.push({ text: `RVA ${hx(rva)} is below SizeOfHeaders (${hx(oh.sizeOfHeaders)}), so it is in the headers. Headers are mapped 1:1, so the offset equals the RVA.`, eq: `offset = ${hx(rva)}` });
      out.offset = r.value;
    } else if (out.section) {
      const { rs, fs } = explainSection(out.section);
      const delta = rva - rs.start;
      steps.push({ text: `How far into the section? RVA - section start.`, eq: `${hx(rva)} - ${hx(rs.start)} = ${hx(delta)}` });
      if (r.value !== null) {
        steps.push({ text: `Add that distance to where the section starts in the file.`, eq: `${hx(fs.start)} + ${hx(delta)} = ${hx(r.value)}` });
        out.offset = r.value;
      } else {
        out.note = r.reason;
        steps.push({ text: `${hx(delta)} is not less than SizeOfRawData (${hx(out.section.sizeOfRawData)}). ${r.reason}` });
      }
    } else {
      out.note = r.reason;
      steps.push({ text: r.reason ?? 'No section covers this RVA.' });
    }
    return out;
  }

  // from offset
  if (input > BigInt(Number.MAX_SAFE_INTEGER)) { out.note = 'Offset too large.'; return out; }
  const off = Number(input);
  out.offset = off < pe.size ? off : null;
  const r = offsetToRva(pe, off);
  out.region = r.region;
  out.section = sec(pe, r.sectionIndex);
  if (r.region === 'header') {
    steps.push({ text: `Offset ${hx(off)} is in the headers (below SizeOfHeaders ${hx(oh.sizeOfHeaders)}). Headers are mapped 1:1, so the RVA equals the offset.`, eq: `RVA = ${hx(off)}` });
  } else if (out.section && r.value !== null) {
    const { rs, fs } = explainSection(out.section);
    const delta = off - fs.start;
    steps.push({ text: `How far into the section's raw data? offset - PointerToRawData.`, eq: `${hx(off)} - ${hx(fs.start)} = ${hx(delta)}` });
    steps.push({ text: `Add that distance to the section's RVA.`, eq: `${hx(rs.start)} + ${hx(delta)} = ${hx(r.value)}` });
    if (r.region === 'file-padding') steps.push({ text: r.reason ?? '' });
  } else {
    out.note = r.reason;
    steps.push({ text: r.reason ?? 'This offset is not mapped.' });
    if (out.offset === null) out.region = 'outside';
    return out;
  }
  out.rva = r.value;
  if (r.value !== null) {
    out.va = b + BigInt(r.value);
    steps.push({ text: `Add the base to get the VA.`, eq: `${hx(b)} + ${hx(r.value)} = ${hx(out.va)}` });
  }
  return out;
}

// ---------------------------------------------------------------- practice
export interface Question {
  from: AddrKind;
  to: AddrKind;
  input: bigint;
  /** null means "no answer: not in the file" */
  answer: bigint | null;
  conv: Conversion;
}

const KIND_NAME: Record<AddrKind, string> = { offset: 'file offset', rva: 'RVA', va: 'VA' };
export const kindName = (k: AddrKind) => KIND_NAME[k];

/** A random question from the real section table. `rand` returns [0, 1). */
export function makeQuestion(pe: PEFile, rand: () => number = Math.random): Question | null {
  const oh = pe.optionalHeader;
  if (!pe.isPE || !oh) return null;
  const withRaw = pe.sections.filter((s) => s.sizeOfRawData > 0 && s.virtualSize > 0);
  if (!withRaw.length) return null;
  const pairs: [AddrKind, AddrKind][] = [['rva', 'offset'], ['offset', 'rva'], ['va', 'offset'], ['offset', 'va'], ['va', 'rva']];
  const [from, to] = pairs[Math.floor(rand() * pairs.length)];
  const tails = pe.sections.filter((s) => s.virtualSize > s.sizeOfRawData);
  const roll = rand();
  let rva: number;
  if (roll < 0.12 && from !== 'offset') {
    rva = 0x3c + Math.floor(rand() * Math.max(1, Math.min(oh.sizeOfHeaders, 0x200) - 0x40));
  } else if (roll < 0.24 && tails.length && from !== 'offset' && to === 'offset') {
    const s = tails[Math.floor(rand() * tails.length)];
    const span = sectionRvaSpan(pe, s);
    const lo = s.virtualAddress + s.sizeOfRawData;
    rva = Math.min(span.end - 1, lo + Math.floor(rand() * Math.max(1, span.end - lo)));
  } else {
    const s = withRaw[Math.floor(rand() * withRaw.length)];
    const len = Math.min(s.virtualSize, s.sizeOfRawData);
    rva = s.virtualAddress + Math.floor(rand() * len);
  }
  let input: bigint;
  if (from === 'rva') input = BigInt(rva);
  else if (from === 'va') input = oh.imageBase + BigInt(rva);
  else {
    const r = rvaToOffset(pe, rva);
    if (r.value === null) return makeQuestion(pe, rand);
    input = BigInt(r.value);
  }
  const conv = convertAddress(pe, from, input);
  const ans = to === 'offset' ? conv.offset : to === 'rva' ? conv.rva : conv.va;
  return { from, to, input, answer: ans === null ? null : BigInt(ans), conv };
}

/** Checks a typed answer. "none", "-" or "no" answer a question whose address has no file bytes. */
export function checkAnswer(q: Question, text: string): boolean {
  const t = text.trim().toLowerCase();
  if (q.answer === null) return /^(none|no|-|n\/a|null|not in (the )?file)$/.test(t);
  let s = t.replace(/[_\s`']/g, '');
  if (s.startsWith('0x')) s = s.slice(2);
  else if (s.endsWith('h')) s = s.slice(0, -1);
  if (!/^[0-9a-f]{1,16}$/.test(s)) return false;
  return BigInt('0x' + s) === q.answer;
}
