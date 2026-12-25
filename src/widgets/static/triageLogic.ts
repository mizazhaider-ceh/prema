/**
 * Read-only static triage of one file: hashes, type, PE summary, sections, imports by capability,
 * exports, resources, strings, overlay, anomalies, a packing verdict and a Markdown report.
 * Nothing is executed. Every value comes from the engines.
 */
import { identify, scanEmbedded, md5, sha1, sha256, type MagicMatch } from '../../engine/bytes';
import { classifyImports, parsePE, type CapabilityReport, type PEFile } from '../../engine/pe';
import { analyzeStrings, packingVerdict, perms, sortAnomalies, type PackingVerdict, type StringRow } from './shared/analysis';
import { CATEGORY_INFO, CATEGORY_ORDER, type StringCategory } from './shared/stringCats';
import { fmtSize, hx, yieldToBrowser } from './shared/format';

export const EMBED_SCAN_LIMIT = 16 * 1024 * 1024;

export interface TriageResult {
  name: string;
  size: number;
  type: MagicMatch[];
  md5: string;
  sha1: string;
  sha256: string;
  pe: PEFile;
  caps: CapabilityReport | null;
  verdict: PackingVerdict;
  strings: { byCat: Partial<Record<StringCategory, StringRow[]>>; total: number; capped: boolean };
  embedded: MagicMatch[];
  embeddedSkipped: boolean;
}

export type TriageStep = 'hashes' | 'structure' | 'strings' | 'embedded' | 'done';
export const STEP_TEXT: Record<TriageStep, string> = {
  hashes: 'Hashing (MD5, SHA-1, SHA-256)',
  structure: 'Reading the PE structure and imports',
  strings: 'Extracting and sorting strings',
  embedded: 'Looking for files inside the file',
  done: 'Done',
};

function stringsByCat(rows: StringRow[]): Partial<Record<StringCategory, StringRow[]>> {
  const out: Partial<Record<StringCategory, StringRow[]>> = {};
  for (const r of rows) for (const c of r.cats) (out[c] ??= []).push(r);
  return out;
}

/** Runs the whole triage. With `onStep` it yields to the browser between steps so the page stays responsive. */
export async function runTriage(name: string, bytes: Uint8Array, onStep?: (s: TriageStep) => void): Promise<TriageResult> {
  const step = async (s: TriageStep) => { onStep?.(s); if (onStep) await yieldToBrowser(); };
  await step('hashes');
  const h1 = md5(bytes);
  if (onStep) await yieldToBrowser();
  const h2 = sha1(bytes);
  if (onStep) await yieldToBrowser();
  const h3 = sha256(bytes);
  await step('structure');
  const pe = parsePE(bytes);
  const caps = pe.isPE ? classifyImports(pe) : null;
  const verdict = packingVerdict(pe);
  await step('strings');
  const scan = analyzeStrings(bytes, pe, { min: 5, max: 100000 });
  await step('embedded');
  const skip = bytes.length > EMBED_SCAN_LIMIT;
  const embedded = skip ? [] : scanEmbedded(bytes, { max: 30 });
  onStep?.('done');
  return {
    name, size: bytes.length, type: identify(bytes), md5: h1, sha1: h2, sha256: h3, pe, caps, verdict,
    strings: { byCat: stringsByCat(scan.rows), total: scan.rows.length, capped: scan.capped },
    embedded, embeddedSkipped: skip,
  };
}

/** Synchronous version (small files and tests). */
export function triageSync(name: string, bytes: Uint8Array): TriageResult {
  const pe = parsePE(bytes);
  const scan = analyzeStrings(bytes, pe, { min: 5, max: 100000 });
  const skip = bytes.length > EMBED_SCAN_LIMIT;
  return {
    name, size: bytes.length, type: identify(bytes), md5: md5(bytes), sha1: sha1(bytes), sha256: sha256(bytes), pe,
    caps: pe.isPE ? classifyImports(pe) : null, verdict: packingVerdict(pe),
    strings: { byCat: stringsByCat(scan.rows), total: scan.rows.length, capped: scan.capped },
    embedded: skip ? [] : scanEmbedded(bytes, { max: 30 }), embeddedSkipped: skip,
  };
}

export function securityFlags(pe: PEFile): { aslr: boolean; nx: boolean; cfg: boolean; highEntropy: boolean; relocs: boolean } {
  const f = pe.optionalHeader?.dllCharacteristicsFlags ?? [];
  return {
    aslr: f.includes('DYNAMIC_BASE'),
    nx: f.includes('NX_COMPAT'),
    cfg: f.includes('GUARD_CF'),
    highEntropy: f.includes('HIGH_ENTROPY_VA'),
    relocs: !!pe.relocations,
  };
}

const yes = (b: boolean) => (b ? 'yes' : 'no');
const mdCell = (s: string) => s.replace(/\|/g, '\\|').replace(/\r?\n/g, ' ');

/** Plain-text (Markdown) triage report. It never calls a file malicious or benign. */
export function triageReport(t: TriageResult, date = new Date()): string {
  const pe = t.pe;
  const L: string[] = [];
  L.push(`# Triage report: ${t.name}`, '');
  L.push(`Static, read-only triage made with PREMA by MIHx01 on ${date.toISOString().slice(0, 10)}. The file was not executed.`, '');
  L.push('## File', '');
  L.push(`- Name: ${t.name}`);
  L.push(`- Size: ${fmtSize(t.size)}`);
  L.push(`- Type: ${t.type[0] ? `${t.type[0].name} (${t.type[0].extension})` : 'unknown (no known signature at offset 0)'}`);
  L.push(`- MD5: ${t.md5}`);
  L.push(`- SHA-1: ${t.sha1}`);
  L.push(`- SHA-256: ${t.sha256}`);
  L.push(`- Imphash: ${pe.imphash || 'none (no imports)'}`, '');
  if (pe.isPE && pe.fileHeader && pe.optionalHeader) {
    const oh = pe.optionalHeader;
    const sf = securityFlags(pe);
    L.push('## PE summary', '');
    L.push(`- Format: ${oh.format}, ${pe.isDll ? 'DLL' : 'EXE'}${pe.clr ? ', .NET assembly' : ''}`);
    L.push(`- Machine: ${pe.fileHeader.machineName} (${hx(pe.fileHeader.machine, 4)})`);
    L.push(`- Subsystem: ${oh.subsystemName}`);
    L.push(`- TimeDateStamp: ${hx(pe.fileHeader.timeDateStamp, 8)}${pe.fileHeader.timeDateStampIso ? ` (${pe.fileHeader.timeDateStampIso.replace('.000Z', 'Z')}, can be faked)` : ''}`);
    L.push(`- Entry point: RVA ${pe.entryPoint ? hx(pe.entryPoint.rva) : '-'}${pe.entryPoint?.section ? ` in ${pe.entryPoint.section}` : ''}${pe.entryPoint ? `, VA ${hx(pe.entryPoint.va)}` : ''}`);
    L.push(`- ImageBase: ${hx(oh.imageBase)}`);
    L.push(`- ASLR (DYNAMIC_BASE): ${yes(sf.aslr)}; DEP (NX_COMPAT): ${yes(sf.nx)}; CFG (GUARD_CF): ${yes(sf.cfg)}; relocations: ${yes(sf.relocs)}`);
    L.push(`- TLS callbacks: ${pe.tls?.callbacks.length ?? 0}`);
    if (pe.debug.some((d) => d.codeView)) L.push(`- PDB path: ${pe.debug.find((d) => d.codeView)!.codeView!.pdbPath}`);
    L.push('');
  }
  L.push('## Possible packing', '');
  L.push(`Verdict: ${t.verdict.summary}`);
  for (const r of t.verdict.reasons) L.push(`- ${r}`);
  for (const r of t.verdict.against) L.push(`- Against: ${r}`);
  L.push('');
  if (pe.sections.length) {
    L.push('## Sections', '');
    L.push('| Name | RVA | VirtualSize | Raw offset | Raw size | Perms | Entropy |', '| --- | --- | --- | --- | --- | --- | --- |');
    for (const s of pe.sections) {
      L.push(`| ${mdCell(s.name)} | ${hx(s.virtualAddress)} | ${hx(s.virtualSize)} | ${hx(s.pointerToRawData)} | ${hx(s.sizeOfRawData)} | ${perms(s)} | ${s.sizeOfRawData ? s.entropy.toFixed(2) : '-'} |`);
    }
    L.push('');
  }
  if (t.caps) {
    L.push('## Imports by capability', '');
    L.push(`${t.caps.totalImports} functions from ${pe.imports.length + pe.delayImports.length} DLLs (${[...pe.imports, ...pe.delayImports].map((d) => d.dll).join(', ') || 'none'}).`, '');
    for (const g of t.caps.groups) {
      const names = [...new Set(g.apis.map((a) => a.name))];
      L.push(`- ${g.label}: ${names.join(', ')}${g.attack.length ? ` (ATT&CK, as possibilities: ${g.attack.map((a) => a.id).join(', ')})` : ''}`);
    }
    for (const n of t.caps.notes) L.push(`- Note: ${n}`);
    L.push('', `Caveat: ${t.caps.caveat} Confirm each capability with cross-references and dynamic analysis.`, '');
  }
  if (pe.exports) {
    L.push('## Exports', '');
    for (const f of pe.exports.functions) L.push(`- #${f.ordinal} ${f.name ?? '(by ordinal only)'} at RVA ${hx(f.rva)}${f.forwarder ? ` forwarded to ${f.forwarder}` : ''}`);
    L.push('');
  }
  if (pe.resources) {
    L.push('## Resources', '');
    for (const e of pe.resources.entries) L.push(`- ${e.typeName} ${e.name} lang ${e.language}: ${e.size} bytes, entropy ${e.entropy.toFixed(2)}${e.magic[0] ? `, looks like ${e.magic[0].name}` : ''}`);
    const vi = pe.resources.versionInfo?.strings;
    if (vi && Object.keys(vi).length) {
      L.push('', 'Version information (written by the builder, can be faked):', '');
      for (const [k, v] of Object.entries(vi)) L.push(`- ${k}: ${v}`);
    }
    L.push('');
  }
  L.push('## Strings of interest', '');
  L.push(`${t.strings.total}${t.strings.capped ? '+' : ''} strings of 5 or more characters (ASCII and UTF-16LE). Pattern matches are leads, not findings.`, '');
  for (const c of CATEGORY_ORDER) {
    const rows = t.strings.byCat[c];
    if (!rows?.length) continue;
    L.push(`### ${CATEGORY_INFO[c].label} (${rows.length})`, '');
    for (const r of rows.slice(0, 15)) L.push(`- ${hx(r.s.offset)} ${r.s.encoding === 'ascii' ? 'A' : 'W'} \`${r.s.text.slice(0, 160).replace(/`/g, "'")}\``);
    if (rows.length > 15) L.push(`- ... ${rows.length - 15} more`);
    L.push('');
  }
  L.push('## Overlay and embedded files', '');
  if (pe.overlay && pe.overlay.size > 0) {
    L.push(`- Overlay at ${hx(pe.overlay.offset)}: ${fmtSize(pe.overlay.size)}, entropy ${pe.overlay.entropy.toFixed(2)}${pe.overlay.magic[0] ? `, starts like ${pe.overlay.magic[0].name}` : ''}${pe.overlay.containsCertificate ? ', contains the certificate table' : ''}`);
  } else L.push('- No overlay.');
  if (t.embeddedSkipped) L.push(`- Embedded file scan skipped: the file is larger than ${EMBED_SCAN_LIMIT / 1048576} MB.`);
  for (const m of t.embedded) L.push(`- ${m.name} signature at ${hx(m.offset)}`);
  L.push('');
  L.push('## Anomalies', '');
  if (!pe.anomalies.length) L.push('- None found.');
  for (const a of sortAnomalies(pe.anomalies)) L.push(`- [${a.severity}] ${a.message}`);
  L.push('', '## Analyst notes', '', '- Next steps:', '- Open questions:', '');
  return L.join('\n');
}
