/** Resource directory tree, VS_VERSIONINFO and manifest parsing. Never throws. */

import { shannonEntropy } from '../bytes/entropy';
import { identify } from '../bytes/magic';
import { rvaToOffset, type AddressSpace } from './address';
import { RESOURCE_TYPES } from './constants';
import { Reader } from './reader';
import type { ResourceDataEntry, ResourceInfo, ResourceNode, VersionInfo } from './types';

const MAX_DEPTH = 8;
const MAX_ENTRIES = 20000;

export function parseResources(
  r: Reader,
  space: AddressSpace,
  dirRva: number,
  dirSize: number,
  errors: string[],
): ResourceInfo | null {
  const baseMap = rvaToOffset(space, dirRva);
  if (baseMap.value === null) {
    errors.push(`Resource directory RVA 0x${dirRva.toString(16)} is not mapped: ${baseMap.reason}`);
    return null;
  }
  const base = baseMap.value;
  const entries: ResourceDataEntry[] = [];
  const visited = new Set<number>();
  let budget = MAX_ENTRIES;

  const readName = (nameField: number): number | string => {
    if (nameField & 0x80000000) {
      const off = base + (nameField & 0x7fffffff);
      const len = r.u16(off);
      if (len === null) return `<bad name at 0x${off.toString(16)}>`;
      return r.utf16(off + 2, Math.min(len, 512)) ?? `<bad name at 0x${off.toString(16)}>`;
    }
    return nameField & 0xffff;
  };

  const walk = (dirOff: number, depth: number, path: (number | string)[]): ResourceNode[] => {
    if (depth >= MAX_DEPTH || visited.has(dirOff) || !r.has(dirOff, 16)) {
      if (visited.has(dirOff)) errors.push(`Resource directory loop at offset 0x${dirOff.toString(16)}.`);
      return [];
    }
    visited.add(dirOff);
    const named = r.u16(dirOff + 12) ?? 0;
    const ids = r.u16(dirOff + 14) ?? 0;
    const count = named + ids;
    const nodes: ResourceNode[] = [];
    for (let i = 0; i < count && budget > 0; i++) {
      budget--;
      const eOff = dirOff + 16 + i * 8;
      const nameField = r.u32(eOff);
      const dataField = r.u32(eOff + 4);
      if (nameField === null || dataField === null) {
        errors.push(`Resource entry at 0x${eOff.toString(16)} is past the end of the file.`);
        break;
      }
      const id = readName(nameField);
      const label =
        depth === 0 && typeof id === 'number' ? (RESOURCE_TYPES[id] ?? `type ${id}`) : typeof id === 'number' ? `#${id}` : id;
      const node: ResourceNode = { id, label, entryOffset: eOff, children: [], data: null };
      if (dataField & 0x80000000) {
        node.children = walk(base + (dataField & 0x7fffffff), depth + 1, [...path, id]);
      } else {
        const deOff = base + dataField;
        const rva = r.u32(deOff);
        const size = r.u32(deOff + 4);
        const codePage = r.u32(deOff + 8) ?? 0;
        if (rva === null || size === null) {
          errors.push(`Resource data entry at 0x${deOff.toString(16)} is past the end of the file.`);
        } else {
          const p = [...path, id];
          const typeId = p[0] ?? 0;
          const fo = rvaToOffset(space, rva).value;
          const bytes = fo === null ? new Uint8Array(0) : r.slice(fo, size);
          const entry: ResourceDataEntry = {
            type: typeId,
            typeName: typeof typeId === 'number' ? (RESOURCE_TYPES[typeId] ?? `type ${typeId}`) : typeId,
            name: p.length > 1 ? p[1] : 0,
            language: typeof p[2] === 'number' ? p[2] : 0,
            codePage,
            dataRva: rva,
            size,
            fileOffset: fo,
            entropy: shannonEntropy(bytes),
            magic: identify(bytes),
          };
          node.data = entry;
          entries.push(entry);
        }
      }
      nodes.push(node);
    }
    return nodes;
  };

  void dirSize;
  const tree = walk(base, 0, []);
  if (budget <= 0) errors.push('Resource tree has too many entries; stopped early.');

  let versionInfo: VersionInfo | null = null;
  let manifest: string | null = null;
  for (const e of entries) {
    if (e.type === 16 && !versionInfo && e.fileOffset !== null) {
      versionInfo = parseVersionInfo(r.slice(e.fileOffset, e.size));
    }
    if (e.type === 24 && manifest === null && e.fileOffset !== null) {
      manifest = decodeManifest(r.slice(e.fileOffset, e.size));
    }
  }
  return { offset: base, tree, entries, versionInfo, manifest };
}

function decodeManifest(b: Uint8Array): string {
  if (b.length >= 2 && b[0] === 0xff && b[1] === 0xfe) {
    let s = '';
    for (let i = 2; i + 1 < b.length; i += 2) s += String.fromCharCode(b[i] | (b[i + 1] << 8));
    return s;
  }
  const start = b.length >= 3 && b[0] === 0xef && b[1] === 0xbb && b[2] === 0xbf ? 3 : 0;
  try {
    return new TextDecoder('utf-8').decode(b.subarray(start)).replace(/\0+$/, '');
  } catch {
    return Array.from(b.subarray(start), (c) => String.fromCharCode(c)).join('');
  }
}

interface VBlock {
  start: number;
  end: number;
  valueLength: number;
  type: number;
  key: string;
  valueStart: number;
  childrenStart: number;
}

const align4 = (n: number) => (n + 3) & ~3;

function readBlock(r: Reader, start: number, limit: number): VBlock | null {
  const len = r.u16(start);
  const vlen = r.u16(start + 2);
  const type = r.u16(start + 4);
  if (len === null || vlen === null || type === null || len < 6) return null;
  const end = Math.min(start + len, limit);
  const key = r.utf16z(start + 6, 256, end) ?? '';
  const valueStart = align4(start + 6 + (key.length + 1) * 2);
  // Strings (type 1) count value length in WORDs; binary values in bytes.
  const vbytes = type === 1 ? vlen * 2 : vlen;
  const childrenStart = align4(valueStart + vbytes);
  return { start, end, valueLength: vlen, type, key, valueStart, childrenStart };
}

function children(r: Reader, parent: VBlock): VBlock[] {
  const out: VBlock[] = [];
  let p = parent.childrenStart;
  let guard = 0;
  while (p + 6 <= parent.end && guard++ < 4096) {
    const b = readBlock(r, p, parent.end);
    if (!b) break;
    out.push(b);
    const next = align4(b.end);
    if (next <= p) break;
    p = next;
  }
  return out;
}

const ver = (ms: number, ls: number) => `${ms >>> 16}.${ms & 0xffff}.${ls >>> 16}.${ls & 0xffff}`;

/** Parses a VS_VERSIONINFO resource. Returns null if the root block is not VS_VERSION_INFO. */
export function parseVersionInfo(data: Uint8Array): VersionInfo | null {
  const r = new Reader(data);
  const root = readBlock(r, 0, data.length);
  if (!root || root.key !== 'VS_VERSION_INFO') return null;
  const info: VersionInfo = { fixed: null, strings: {}, stringTables: [], translations: [] };
  if (root.valueLength >= 52 && r.u32(root.valueStart) === 0xfeef04bd) {
    const v = root.valueStart;
    info.fixed = {
      fileVersion: ver(r.u32(v + 8) ?? 0, r.u32(v + 12) ?? 0),
      productVersion: ver(r.u32(v + 16) ?? 0, r.u32(v + 20) ?? 0),
      fileFlags: (r.u32(v + 24) ?? 0) & (r.u32(v + 28) ?? 0xffffffff),
      fileOS: r.u32(v + 32) ?? 0,
      fileType: r.u32(v + 36) ?? 0,
      fileSubtype: r.u32(v + 40) ?? 0,
    };
  }
  for (const c of children(r, root)) {
    if (c.key === 'StringFileInfo') {
      for (const table of children(r, c)) {
        const entries: Record<string, string> = {};
        for (const s of children(r, table)) {
          const val = s.valueLength > 0 ? (r.utf16z(s.valueStart, s.valueLength, s.end) ?? '') : '';
          entries[s.key] = val;
          if (!(s.key in info.strings)) info.strings[s.key] = val;
        }
        info.stringTables.push({ key: table.key, entries });
      }
    } else if (c.key === 'VarFileInfo') {
      for (const v of children(r, c)) {
        if (v.key !== 'Translation') continue;
        for (let p = v.valueStart; p + 4 <= v.valueStart + v.valueLength && p + 4 <= v.end; p += 4) {
          info.translations.push({ language: r.u16(p) ?? 0, codePage: r.u16(p + 2) ?? 0 });
        }
      }
    }
  }
  return info;
}
