// Engine data the labs read: sample bytes and parsed PE files, computed once on first use.
import { parsePE, type PEFile } from "../../engine/pe";
import { findSample, sampleBytes } from "../../samples/samples";

const bytesCache = new Map<string, Uint8Array>();
const peCache = new Map<string, PEFile>();

export function sample(name: string): Uint8Array {
  let b = bytesCache.get(name);
  if (!b) {
    const s = findSample(name);
    if (!s) throw new Error(`no sample ${name}`);
    b = sampleBytes(s);
    bytesCache.set(name, b);
  }
  return b;
}

export function pe(name: string): PEFile {
  let p = peCache.get(name);
  if (!p) {
    p = parsePE(sample(name));
    peCache.set(name, p);
  }
  return p;
}

export function section(file: string, name: string) {
  const s = pe(file).sections.find((x) => x.name === name);
  if (!s) throw new Error(`${file} has no section ${name}`);
  return s;
}

/** A field of the file header or optional header by name. */
export function headerField(file: string, group: "dos" | "file" | "optional", name: string) {
  const p = pe(file);
  const list = group === "dos" ? p.dos?.fields : group === "file" ? p.fileHeader?.fields : p.optionalHeader?.fields;
  const f = list?.find((x) => x.name === name);
  if (!f) throw new Error(`no field ${name}`);
  return f;
}
