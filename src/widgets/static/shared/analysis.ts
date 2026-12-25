/**
 * Pure analysis helpers shared by the string analyzer, entropy viewer and triage widgets.
 * Everything here is computed by the engines from the real bytes. No DOM, no React.
 */
import { extractStrings, shannonEntropy, blockEntropy, type ExtractedString, type StringEncoding, type EntropyBlock } from '../../../engine/bytes';
import { peLocator, sectionFileSpan, type Anomaly, type PEFile, type Section, type Severity } from '../../../engine/pe';
import { categorize, type CatMatch, type StringCategory } from './stringCats';
import { hx } from './format';

// ---------------------------------------------------------------- strings
export interface StringRow {
  s: ExtractedString;
  matches: CatMatch[];
  cats: StringCategory[];
}

export interface StringOptions {
  min?: number;
  encodings?: StringEncoding[];
  /** stop after this many strings (keeps huge files responsive) */
  max?: number;
}

export interface StringScan {
  rows: StringRow[];
  capped: boolean;
  counts: Record<StringCategory, number>;
  byEncoding: Record<StringEncoding, number>;
}

/** Extracts strings with GNU strings rules, adds PE section and RVA, and tags categories. */
export function analyzeStrings(bytes: Uint8Array, pe: PEFile | null, opts: StringOptions = {}): StringScan {
  const max = opts.max ?? 100000;
  const list = extractStrings(bytes, {
    minLength: opts.min ?? 4,
    encodings: opts.encodings ?? ['ascii', 'utf-16le'],
    maxStrings: max,
    locate: pe?.isPE ? peLocator(pe) : undefined,
  });
  const counts = {} as Record<StringCategory, number>;
  const byEncoding: Record<StringEncoding, number> = { ascii: 0, 'utf-16le': 0 };
  const rows: StringRow[] = list.map((s) => {
    const matches = categorize(s.text);
    const cats = [...new Set(matches.map((m) => m.cat))];
    for (const c of cats) counts[c] = (counts[c] ?? 0) + 1;
    byEncoding[s.encoding]++;
    return { s, matches, cats };
  });
  return { rows, capped: list.length >= max, counts, byEncoding };
}

// ---------------------------------------------------------------- entropy
export interface SectionEntropy {
  name: string;
  index: number;
  entropy: number;
  rawSize: number;
  virtualSize: number;
  executable: boolean;
  writable: boolean;
  start: number;
  end: number;
}

export interface EntropyProfile {
  fileEntropy: number;
  blockSize: number;
  blocks: EntropyBlock[];
  sections: SectionEntropy[];
  overlay: { offset: number; size: number; entropy: number } | null;
  /** file offsets where a section's raw data starts (for chart boundaries) */
  boundaries: { offset: number; label: string }[];
}

/** Picks a block size so the chart has at most about `target` bars. */
export function autoBlockSize(size: number, target = 320): number {
  const choices = [64, 128, 256, 512, 1024, 2048, 4096, 8192, 16384, 65536, 262144, 1048576];
  for (const c of choices) if (size / c <= target) return c;
  return choices[choices.length - 1];
}

export function entropyProfile(bytes: Uint8Array, pe: PEFile | null, blockSize?: number): EntropyProfile {
  const bs = blockSize ?? autoBlockSize(bytes.length);
  const sections: SectionEntropy[] = [];
  const boundaries: { offset: number; label: string }[] = [];
  if (pe?.isPE) {
    if (pe.optionalHeader) boundaries.push({ offset: 0, label: 'headers' });
    for (const s of pe.sections) {
      const span = sectionFileSpan(pe, s);
      const end = Math.min(span.end, bytes.length);
      sections.push({
        name: s.name || `#${s.index}`, index: s.index, entropy: s.entropy, rawSize: s.sizeOfRawData, virtualSize: s.virtualSize,
        executable: s.executable, writable: s.writable, start: span.start, end,
      });
      if (s.sizeOfRawData && span.start < bytes.length) boundaries.push({ offset: span.start, label: s.name || `#${s.index}` });
    }
    if (pe.overlay && pe.overlay.size > 0) boundaries.push({ offset: pe.overlay.offset, label: 'overlay' });
  }
  boundaries.sort((a, b) => a.offset - b.offset);
  return {
    fileEntropy: shannonEntropy(bytes),
    blockSize: bs,
    blocks: blockEntropy(bytes, bs),
    sections,
    overlay: pe?.overlay && pe.overlay.size > 0 ? { offset: pe.overlay.offset, size: pe.overlay.size, entropy: pe.overlay.entropy } : null,
    boundaries,
  };
}

export const HIGH_ENTROPY = 7.2;

// ---------------------------------------------------------------- packing verdict
export interface PackingVerdict {
  level: 'likely' | 'possible' | 'unlikely' | 'not-pe';
  /** one plain sentence */
  summary: string;
  reasons: string[];
  /** signs that point the other way */
  against: string[];
}

const PACKER_NAMES = /^(upx\d?|\.upx\d?|\.aspack|\.adata|\.petite|\.mpress\d?|\.nsp\d|\.packed|\.themida|\.vmp\d|\.enigma\d?|pec\d|\.perplex|\.yp|\.mew|fsg!?)$/i;

/**
 * "Possible packing" signs from the PE structure, entropy and imports.
 * The verdict never says malicious or benign: packing is used by normal software too.
 */
export function packingVerdict(pe: PEFile): PackingVerdict {
  if (!pe.isPE) {
    return { level: 'not-pe', summary: 'Not a PE file, so the PE packing checks do not apply.', reasons: [], against: [] };
  }
  const reasons: string[] = [];
  const against: string[] = [];
  let score = 0;
  const hi = pe.sections.filter((s) => s.sizeOfRawData > 0 && s.entropy >= HIGH_ENTROPY && s.name !== '.rsrc');
  if (hi.length) {
    score += 2;
    reasons.push(`High entropy (${HIGH_ENTROPY} or more) in ${hi.map((s) => `${s.name} ${s.entropy.toFixed(2)}`).join(', ')}: compressed or encrypted bytes.`);
  }
  const named = pe.sections.filter((s) => PACKER_NAMES.test(s.name));
  if (named.length) {
    score += 2;
    reasons.push(`Section names used by known packers: ${named.map((s) => s.name).join(', ')}.`);
  }
  const emptyExec = pe.sections.filter((s) => s.executable && s.sizeOfRawData === 0 && s.virtualSize > 0);
  if (emptyExec.length) {
    score += 2;
    reasons.push(`Executable section with no bytes in the file (${emptyExec.map((s) => s.name).join(', ')}): code must be written there at run time.`);
  }
  const rwx = pe.sections.filter((s) => s.executable && s.writable);
  if (rwx.length) {
    score += 1;
    reasons.push(`Writable and executable section (${rwx.map((s) => s.name).join(', ')}): typical of unpacking stubs.`);
  }
  const total = [...pe.imports, ...pe.delayImports].reduce((n, d) => n + d.functions.length, 0);
  const names = new Set(pe.imports.flatMap((d) => d.functions.map((f) => f.name ?? '')));
  const dyn = ['LoadLibraryA', 'LoadLibraryW', 'LoadLibraryExA', 'LoadLibraryExW'].some((n) => names.has(n)) && names.has('GetProcAddress');
  if (total > 0 && total <= 15 && dyn) {
    score += 2;
    reasons.push(`Only ${total} imported functions, including LoadLibrary and GetProcAddress: the real imports are probably resolved at run time.`);
  } else if (total === 0 && !pe.clr) {
    score += 1;
    reasons.push('No imports at all: the program must find every API itself.');
  }
  const ep = pe.entryPoint;
  if (ep?.section) {
    const s = pe.sections.find((x) => x.name === ep.section);
    const last = pe.sections[pe.sections.length - 1];
    if (s && s !== pe.sections[0] && s === last && pe.sections.length > 1) {
      score += 1;
      reasons.push(`The entry point is in the last section (${s.name}), a common place for an unpacking stub.`);
    }
  }
  const oh = pe.optionalHeader;
  const rawTotal = pe.sections.reduce((n, s) => n + s.sizeOfRawData, 0);
  if (oh && rawTotal > 0 && oh.sizeOfImage > rawTotal * 3 && oh.sizeOfImage - rawTotal > 0x10000) {
    score += 1;
    reasons.push(`SizeOfImage (${hx(oh.sizeOfImage)}) is much bigger than the section data in the file (${hx(rawTotal)}): room for unpacked code.`);
  }
  if (!hi.length) against.push('No section has very high entropy.');
  if (total > 30) against.push(`${total} imported functions: a normal-looking import table.`);
  if (pe.clr) against.push('A .NET assembly: its code is IL, and obfuscators change it in other ways than classic packers.');

  let level: PackingVerdict['level'] = 'unlikely';
  if (score >= 4) level = 'likely';
  else if (score >= 2) level = 'possible';
  const summary =
    level === 'likely' ? 'Possible packing: several strong signs. Expect the real code to appear only in memory.'
      : level === 'possible' ? 'Possible packing: some signs. Check them before you decide.'
        : 'Packing unlikely: no strong packing signs in the structure.';
  return { level, summary, reasons, against };
}

/** Section permissions as "R W X" letters. */
export function perms(s: Pick<Section, 'readable' | 'writable' | 'executable'>): string {
  return `${s.readable ? 'R' : '-'}${s.writable ? 'W' : '-'}${s.executable ? 'X' : '-'}`;
}

const SEV_ORDER: Severity[] = ['high', 'medium', 'low', 'info'];
/** Anomalies, most serious first (stable within a level). */
export function sortAnomalies(a: Anomaly[]): Anomaly[] {
  return [...a].sort((x, y) => SEV_ORDER.indexOf(x.severity) - SEV_ORDER.indexOf(y.severity));
}
