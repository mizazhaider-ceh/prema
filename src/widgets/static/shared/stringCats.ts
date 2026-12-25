/**
 * Simple categories for extracted strings. These are pattern matches to help a human scan
 * a long list; a match is a lead to check, not a finding.
 */
import { lookupApi } from '../../../engine/pe';

export type StringCategory = 'flag' | 'url' | 'ip' | 'domain' | 'registry' | 'path' | 'pdb' | 'format' | 'api' | 'dll' | 'base64' | 'command';

export const CATEGORY_INFO: Record<StringCategory, { label: string; why: string }> = {
  flag: { label: 'Training flags', why: 'MIH{...} flags hidden in the training samples.' },
  url: { label: 'URLs', why: 'Download or contact addresses. Check whether the program really uses them.' },
  ip: { label: 'IP addresses', why: 'Hard-coded network endpoints. Version numbers like 1.2.0.7 also look like IPs.' },
  domain: { label: 'Domain names', why: 'Host names the program may resolve.' },
  registry: { label: 'Registry paths', why: 'Keys it may read or write. Run and RunOnce keys mean possible persistence.' },
  path: { label: 'File paths and names', why: 'Files it may create, read or drop, and other programs it may start.' },
  pdb: { label: 'PDB paths', why: 'Debug file path left by the linker: may show a user name, project name or build folder.' },
  format: { label: 'Format strings', why: 'printf-style templates: show what the program prints or logs.' },
  api: { label: 'API names', why: 'Windows functions named as text. If they are not in the import table, they may be loaded at run time.' },
  dll: { label: 'DLL names', why: 'Libraries named as text, often from the import table or for LoadLibrary.' },
  base64: { label: 'Possible Base64', why: 'Long runs of Base64 characters: try decoding them.' },
  command: { label: 'Commands', why: 'Shell commands or tools the program may run.' },
};

export const CATEGORY_ORDER: StringCategory[] = ['flag', 'url', 'ip', 'domain', 'registry', 'path', 'command', 'pdb', 'format', 'api', 'dll', 'base64'];

const TLD = 'com|net|org|info|biz|io|ru|cn|de|uk|fr|nl|br|in|jp|xyz|top|site|online|club|onion|local|example|test|invalid|gov|edu|mil|co|me|tk|cc|su|pw|ws';

const RX: Record<Exclude<StringCategory, 'api'>, RegExp> = {
  flag: /MIH\{[^}\s]{1,80}\}/g,
  url: /\b(?:https?|ftp|wss?):\/\/[^\s"'<>]+/gi,
  ip: /\b(?:(?:25[0-5]|2[0-4]\d|1?\d?\d)\.){3}(?:25[0-5]|2[0-4]\d|1?\d?\d)(?::\d{1,5})?\b/g,
  domain: new RegExp(`\\b(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\\.)+(?:${TLD})\\b`, 'gi'),
  registry: /\b(?:HKEY_(?:LOCAL_MACHINE|CURRENT_USER|CLASSES_ROOT|USERS|CURRENT_CONFIG)|HKLM|HKCU|HKCR|HKU)\b[^"\0]*|\b(?:Software|SOFTWARE|System|SYSTEM)\\(?:Microsoft|CurrentControlSet|Classes|Policies|Wow6432Node)[^"\0]*/g,
  path: /(?:\b[a-zA-Z]:\\|\\\\[\w.$-]+\\|%[A-Za-z_]+%\\?)[^"<>|\0\r\n]*|\b[\w.-]+\.(?:exe|dll|sys|bat|cmd|ps1|vbs|js|hta|scr|lnk|tmp|dat|log|ini|cfg)\b/gi,
  pdb: /[^"\0\r\n]*\.pdb\b/gi,
  format: /%(?:[-+ #0]*(?:\d+|\*)?(?:\.(?:\d+|\*))?(?:hh|h|ll|l|I64|I32|z|j|t|L|w)?[diouxXeEfgGaAcCsSpn])/g,
  dll: /\b[\w-]+\.(?:dll|DLL|drv|ocx)\b/g,
  base64: /^(?=[A-Za-z0-9+/]*[0-9+/])(?=[A-Za-z0-9+/]*[a-z])(?=[A-Za-z0-9+/]*[A-Z])[A-Za-z0-9+/]{20,}={0,2}$/g,
  command: /\b(?:cmd(?:\.exe)?\s+\/[ck]|powershell(?:\.exe)?|rundll32|regsvr32|schtasks|wmic|vssadmin|bcdedit|net\s+(?:user|stop|start)|reg\s+(?:add|delete)|certutil|mshta|bitsadmin)\b[^\0]*/gi,
};

export interface CatMatch {
  cat: StringCategory;
  start: number;
  end: number;
}

/** Categories found in one string, with the character ranges that matched. */
export function categorize(text: string): CatMatch[] {
  const out: CatMatch[] = [];
  for (const cat of CATEGORY_ORDER) {
    if (cat === 'api') {
      const t = text.trim();
      if (/^[A-Z][A-Za-z0-9_]{3,60}$/.test(t) && lookupApi(t)) out.push({ cat, start: text.indexOf(t), end: text.indexOf(t) + t.length });
      continue;
    }
    const rx = RX[cat];
    rx.lastIndex = 0;
    let m: RegExpExecArray | null;
    let guard = 0;
    while ((m = rx.exec(text)) && guard++ < 20) {
      if (!m[0].length) { rx.lastIndex++; continue; }
      // a domain inside a URL or path is already covered by the URL
      if (cat === 'domain' && out.some((o) => (o.cat === 'url' || o.cat === 'dll' || o.cat === 'path') && o.start <= m!.index && o.end >= m!.index + m![0].length)) continue;
      if (cat === 'dll' && out.some((o) => o.cat === 'path' && o.start <= m!.index && o.end >= m!.index + m![0].length) === false && /\.(?:dll|DLL)$/.test(m[0]) === false) continue;
      out.push({ cat, start: m.index, end: m.index + m[0].length });
    }
  }
  // file names ending in .dll are DLL names, not paths
  return out.filter((o) => !(o.cat === 'path' && /^[\w.-]+\.dll$/i.test(text.slice(o.start, o.end))));
}

export function categoriesOf(text: string): Set<StringCategory> {
  return new Set(categorize(text).map((m) => m.cat));
}

/** Splits text into plain and highlighted pieces for rendering. */
export function highlightPieces(text: string, matches: CatMatch[]): { text: string; cat: StringCategory | null }[] {
  if (!matches.length) return [{ text, cat: null }];
  const sorted = [...matches].sort((a, b) => a.start - b.start || b.end - a.end);
  const out: { text: string; cat: StringCategory | null }[] = [];
  let pos = 0;
  for (const m of sorted) {
    if (m.start < pos) continue;
    if (m.start > pos) out.push({ text: text.slice(pos, m.start), cat: null });
    out.push({ text: text.slice(m.start, m.end), cat: m.cat });
    pos = m.end;
  }
  if (pos < text.length) out.push({ text: text.slice(pos), cat: null });
  return out;
}
