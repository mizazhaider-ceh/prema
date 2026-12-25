// Answers computed here, straight from the engines, datasets and Node's own crypto, then fed to the lab validators.
import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import { LABS } from "../../src/labs";
import type { DefinedLab } from "../../src/labs/shared/define";
import { validate } from "../../src/labs/shared/check";
import type { TaskValue } from "../../src/labs/shared/spec";
import { SAMPLES, sampleBytes } from "../../src/samples/samples";
import { parsePE, rvaToOffset } from "../../src/engine/pe";
import { extractStrings, scanEmbedded } from "../../src/engine/bytes";
import { assemble, Machine } from "../../src/engine/x86";
import { runC } from "../../src/widgets/cpu/MemoryViz";
import { DEBUGGER_SCENARIOS } from "../../src/widgets/cpu";
import { createScenarioSession, callTo } from "../../src/widgets/cpu/scenarios";
import { getScenario, applyFilters, DEFAULT_FILTERS, procIndex } from "../../src/widgets/dynamic/model";
import { FIELD_NOTE } from "../../src/labs/defs/hexAscii";
import { numbers } from "../../src/labs/defs/rva";
import { POINTER_PROGRAM } from "../../src/labs/defs/pointers";
import { cfgSource } from "../../src/labs/defs/cfg";

const bytes = (n: string) => sampleBytes(SAMPLES.find((s) => s.name === n)!);
const dv = (b: Uint8Array) => new DataView(b.buffer, b.byteOffset, b.byteLength);
const task = (lab: string, id: string) => (LABS[lab] as DefinedLab).spec.tasks.find((t) => t.id === id)!;
const ok = (lab: string, id: string, v: TaskValue, seed = 1) => expect(validate(task(lab, id), v, { seed }), `${lab}/${id} ${JSON.stringify(v)}`).toMatchObject({ ok: true });
const bad = (lab: string, id: string, v: TaskValue, seed = 1) => expect(validate(task(lab, id), v, { seed }).ok, `${lab}/${id} ${JSON.stringify(v)}`).toBe(false);
const hx = (n: number) => "0x" + n.toString(16);
const ascii = (b: Uint8Array, o: number) => { let s = ""; while (b[o]) s += String.fromCharCode(b[o++]); return s; };

describe("beginner labs", () => {
  it("hex-ascii: flag offset and text found by a plain byte search", () => {
    const d = FIELD_NOTE();
    const text = Buffer.from(d).toString("latin1");
    const at = text.indexOf("MIH{");
    ok("lab-hex-ascii", "flag-offset", hx(at));
    bad("lab-hex-ascii", "flag-offset", hx(text.indexOf("MIH")));
    ok("lab-hex-ascii", "flag", ascii(d, at));
    ok("lab-hex-ascii", "version", String(dv(d).getUint32(4, true)));
    bad("lab-hex-ascii", "version", String(dv(d).getUint32(4, false)));
    ok("lab-hex-ascii", "count", String(dv(d).getUint16(8, true)));
    ok("lab-hex-ascii", "text", ascii(d, 0x0a));
  });
  it("magic-bytes: PNG and overlay offsets", () => {
    const b = bytes("overlay.exe");
    const png = Buffer.from(b).indexOf(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));
    ok("lab-magic-bytes", "png-offset", hx(png));
    const p = parsePE(b);
    const last = p.sections.reduce((m, s) => Math.max(m, s.pointerToRawData + s.sizeOfRawData), 0);
    ok("lab-magic-bytes", "overlay", [hx(last), hx(png - last)]);
    ok("lab-magic-bytes", "mz", "4D 5A");
    expect(scanEmbedded(b).some((m) => m.offset === png)).toBe(true);
  });
  it("hashing: SHA-256 and MD5 from node:crypto", () => {
    const b = bytes("trainer01.exe");
    ok("lab-hashing", "sha256", createHash("sha256").update(b).digest("hex").toUpperCase());
    ok("lab-hashing", "md5", createHash("md5").update(b).digest("hex"));
    bad("lab-hashing", "md5", createHash("sha1").update(b).digest("hex"));
    const a = createHash("sha256").update("MIHx01").digest("hex");
    const c = createHash("sha256").update("MIHx00").digest("hex");
    ok("lab-hashing", "avalanche", String([...a].filter((ch, i) => ch !== c[i]).length));
  });
  it("strings: flags, URL and Run key with offsets", () => {
    const b = bytes("trainer01.exe");
    const s = Buffer.from(b).toString("latin1");
    const flag = /MIH\{[^}\0]*\}/.exec(s)!;
    ok("lab-strings", "ascii-flag", [flag[0], hx(flag.index)]);
    const wide = Buffer.from("MIH{", "utf16le");
    const w = Buffer.from(b).indexOf(wide);
    let wtext = ""; for (let o = w; b[o]; o += 2) wtext += String.fromCharCode(b[o]);
    ok("lab-strings", "wide-flag", [wtext, hx(w)]);
    ok("lab-strings", "url", /http:\/\/[\x21-\x7e]+/.exec(s)![0]);
    ok("lab-strings", "runkey", "Software\\Microsoft\\Windows\\CurrentVersion\\Run");
    const p = parsePE(b);
    const sec = p.sections.find((x) => flag.index >= x.pointerToRawData && flag.index < x.pointerToRawData + x.sizeOfRawData)!;
    ok("lab-strings", "section", [sec.name, hx(flag.index - sec.pointerToRawData + sec.virtualAddress)]);
    expect(extractStrings(b).some((x) => x.text.includes("MIH{wide_strings_too}"))).toBe(true);
  });
  it("pointers and arrays: values from the C interpreter", () => {
    const r = runC(POINTER_PROGRAM);
    ok("lab-pointers", "a", /a=(\d+)/.exec(r.out)![1]);
    ok("lab-pointers", "b", /b=(\d+)/.exec(r.out)![1]);
    ok("lab-pointers", "addr-a", /&a=(0x[0-9a-f]+)/.exec(r.out)![1]);
    ok("lab-arrays", "bug-index", "5");
    ok("lab-arrays", "scale-short", "6");
  });
});

describe("intermediate labs", () => {
  it("pe-headers: raw header bytes read with a DataView", () => {
    const b = bytes("trainer01.exe");
    const v = dv(b);
    const nt = v.getUint32(0x3c, true);
    ok("lab-pe-headers", "basics", [hx(nt), hx(v.getUint16(nt + 4, true)), String(v.getUint16(nt + 6, true))]);
    const ep = v.getUint32(nt + 24 + 16, true);
    const base = v.getUint32(nt + 24 + 28, true);
    ok("lab-pe-headers", "entry", [hx(ep), hx(base), hx(base + ep)]);
    const fixed = dv(bytes("trainer01_fixed.exe"));
    const nt2 = fixed.getUint32(0x3c, true);
    const dc = [v.getUint16(nt + 24 + 70, true), fixed.getUint16(nt2 + 24 + 70, true)];
    ok("lab-pe-headers", "aslr-nx", [dc[0] & 0x40 ? "0" : "1", dc[0] & 0x100 ? "0" : "1", dc[1] & 0x40 ? "0" : "1", dc[1] & 0x100 ? "0" : "1"]);
  });
  it("rva: generated numbers match the section-table formula for several seeds", () => {
    const p = parsePE(bytes("trainer01.exe"));
    for (const seed of [3, 77, 123456]) {
      const n = numbers({ seed });
      const sec = p.sections.find((s) => n.rvaText >= s.virtualAddress && n.rvaText < s.virtualAddress + s.virtualSize)!;
      ok("lab-rva", "rva-off", hx(n.rvaText - sec.virtualAddress + sec.pointerToRawData), seed);
      ok("lab-rva", "rva-va", hx(0x400000 + n.rvaData), seed);
      ok("lab-rva", "aslr", [hx(n.vaAslr - n.aslrBase), hx(rvaToOffset(p, n.vaAslr - n.aslrBase).value!)], seed);
    }
  });
  it("registers: values from a fresh CPU run", () => {
    const m = new Machine(assemble("mov eax, 0x11223344\nmov ebx, eax\nmov bl, 0xFF"));
    m.run();
    ok("lab-registers", "bl", hx(m.regs.ebx));
    bad("lab-registers", "bl", "0xFF");
  });
  it("dll-flip: clearing 0x2000 with a DataView passes, any other change fails", () => {
    const b = bytes("noexports.dll").slice();
    const v = dv(b);
    const off = v.getUint32(0x3c, true) + 4 + 18;
    ok("lab-dll-flip", "offset", hx(off));
    v.setUint16(off, v.getUint16(off, true) & ~0x2000, true);
    expect(parsePE(b).isDll).toBe(false);
    ok("lab-dll-flip", "patch", { type: "dll-reparse", detail: { bytes: b } });
    const b2 = b.slice();
    b2[off] ^= 1;
    bad("lab-dll-flip", "patch", { type: "dll-reparse", detail: { bytes: b2 } });
    bad("lab-dll-flip", "patch", { type: "dll-reparse", detail: { bytes: bytes("noexports.dll") } });
  });
  it("procmon: the finding's own filters pass, no filter fails", () => {
    const s = getScenario("notes-sync");
    const run = s.findings.find((f) => f.id === "a-run")!;
    const shown = applyFilters(s.events, [...DEFAULT_FILTERS, ...run.filters], procIndex(s));
    expect(shown.length).toBeLessThanOrEqual(150);
    ok("lab-procmon", "filter-run", { type: "filter-changed", detail: { rules: run.filters, defaults: true } });
    bad("lab-procmon", "filter-run", { type: "filter-changed", detail: { rules: [], defaults: true } });
    const set = s.events.find((e) => e.op === "RegSetValue" && /\\Run\\/.test(e.path))!;
    ok("lab-procmon", "run-value", [set.path.split("\\").pop()!, /Data: (.*)$/.exec(set.detail)![1]]);
  });
  it("network: beacon interval from the connection times", () => {
    const s = getScenario("notes-sync");
    const t = s.conns.filter((c) => c.origin === "sample").map((c) => c.t).sort((a, b) => a - b);
    const gap = (t[t.length - 1] - t[0]) / (t.length - 1) / 1e7;
    ok("lab-network", "beacon", [String(t.length), gap.toFixed(0)]);
    bad("lab-network", "beacon", [String(t.length), String(Math.round(gap) + 10)]);
    ok("lab-network", "nxdomain", getScenario("invoice-viewer").dns.find((d) => d.rcode === "NXDOMAIN" && d.origin === "sample")!.qname);
  });
});

describe("advanced labs", () => {
  it("cfg: outputs from the CPU", () => {
    const out = (x: number) => { const m = new Machine(assemble(cfgSource(x))); m.run(); return m.regs.eax | 0; };
    ok("lab-cfg", "predict", [String(out(0)), String(out(100)), String(out(101))]);
    expect([out(-3), out(50), out(500)]).toEqual([-1, 1, 2]);
  });
  it("debugger-password: the real code read from memory at the compare", () => {
    const s = createScenarioSession(DEBUGGER_SCENARIOS.find((x) => x.id === "password")!);
    s.runTo(callTo(s, "strcmp").addr);
    const real = s.m.readCString(s.m.read32(s.m.regs.esp + 4), 64);
    ok("lab-debugger-password", "code", real);
    bad("lab-debugger-password", "code", s.m.readCString(s.m.read32(s.m.regs.esp), 64));
  });
  it("patch-jump and triage: bytes and hashes", () => {
    const p = assemble(DEBUGGER_SCENARIOS.length ? "x: jz x" : "");
    expect(p.instructions[0].bytes[0]).toBe(0x74);
    ok("lab-patch-jump", "jnz", hx(p.instructions[0].bytes[0] ^ 1));
    ok("lab-triage-report", "hash", createHash("sha256").update(bytes("overlay.exe")).digest("hex"));
  });
});
