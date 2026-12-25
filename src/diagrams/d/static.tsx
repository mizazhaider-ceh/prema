// Static analysis: triage workflow, PE anatomy, offsets and addresses, section permissions, entropy, packers.
import { useState } from "react";
import {
  Arrow,
  Badge,
  Box,
  Bracket,
  Cell,
  Explain,
  ExplorePanel,
  Frame,
  Hot,
  Label,
  Lane,
  Lines,
  Segmented,
  StepControls,
  W,
  WC,
  cx,
  gridPositions,
  hx,
  useExplore,
  useLayout,
  useSteps,
  type Pt,
  type Tone,
} from "../kit";

type P = { compact?: boolean };

/* ================================================================== static-workflow */

const SW = [
  { t: "Identify the file type", tool: "DIE, magic", q: "What is it really? MZ means a Windows executable, whatever the extension says. DIE also names the compiler, a .NET runtime or a known packer." },
  { t: "Hash it", tool: "sha256sum", q: "A SHA-256 fingerprint names this exact file in your notes and reports. One changed byte gives a new hash." },
  { t: "Look the hash up", tool: "hash search", q: "Is it already known? Search by hash only. Uploading a sample can warn its author and leak data." },
  { t: "Extract strings", tool: "strings, FLOSS", q: "Readable text gives URLs, file paths, registry keys, error messages and commands. Check both ASCII and UTF-16LE." },
  { t: "Read the headers", tool: "PE-bear", q: "32 or 64 bit? GUI or console? DLL or EXE? The compile time stamp and the entry point." },
  { t: "List the imports", tool: "pestudio", q: "Which APIs does it ask for? Imports hint at abilities: network, files, registry, processes, crypto." },
  { t: "Check the sections", tool: "PE-bear", q: "Are names, sizes and permissions normal? Write plus execute, or a raw size of 0 with a big virtual size, are warnings." },
  { t: "Check the resources", tool: "Resource Hacker", q: "Icons and version info, or something hidden: an embedded EXE, a config blob, a script." },
  { t: "Check for packing", tool: "DIE entropy", q: "High entropy, few imports and odd section names mean the real code is hidden and only appears at run time." },
  { t: "Write hypotheses", tool: "notes", q: "Turn findings into claims to test: it probably beacons to this domain, it probably adds a Run key." },
];

function Workflow({ id, steps, cols, ccols, next, compact, loop }: { id: string; steps: { t: string; tool: string; q: string }[]; cols: number; ccols: number; next?: string; compact?: boolean; loop?: string }) {
  const L = useLayout(compact);
  const c = L.compact;
  const ex = useExplore(null);
  const items = Object.fromEntries(steps.map((s, k) => [String(k), { title: `${k + 1}. ${s.t}`, body: s.q }]));
  const n = c ? ccols : cols;
  const width = c ? WC : W;
  const gx = c ? 12 : 22;
  const gy = c ? 22 : 30;
  const bw = (width - 16 - (n - 1) * gx) / n;
  const bh = c ? 76 : 84;
  const pos = gridPositions(steps.length, n, 8, 8, bw, bh, gx, gy, true);
  const rows = Math.ceil(steps.length / n);
  const after = 8 + rows * (bh + gy);
  const h = after + (next ? 48 : loop ? 40 : 0);
  const arrows: Pt[][] = [];
  for (let k = 0; k < steps.length - 1; k++) {
    const a = pos[k];
    const b = pos[k + 1];
    if (a.row === b.row) {
      const dir = b.x > a.x ? 1 : -1;
      const y = a.y + bh / 2;
      arrows.push(dir > 0 ? [[a.x + bw, y], [b.x, y]] : [[a.x, y], [b.x + bw, y]]);
    } else {
      arrows.push([[a.x + bw / 2, a.y + bh], [b.x + bw / 2, b.y]]);
    }
  }
  return (
    <Frame id={id} layout={L} w={width} h={h} interactive panel={<ExplorePanel ex={ex} items={items} hint="Hover, tap or focus a step with Tab, then press Enter to keep it selected." />}>
      {arrows.map((pts, k) => (
        <Arrow key={k} points={pts} tone={ex.active === String(k) || ex.active === String(k + 1) ? "accent" : "neutral"} />
      ))}
      {steps.map((s, k) => {
        const p = pos[k];
        const on = ex.active === String(k);
        return (
          <Hot key={k} id={String(k)} ex={ex} label={`Step ${k + 1}: ${s.t}`} ring={{ x: p.x, y: p.y, w: bw, h: bh, r: 10 }}>
            <Box x={p.x} y={p.y} w={bw} h={bh} tone={on ? "accent" : "plain"} active={on} />
            <Label x={p.x + 10} y={p.y + 16} size={13} mono tone="accent" weight={600}>
              {String(k + 1).padStart(2, "0")}
            </Label>
            <Lines x={p.x + 10} y={p.y + (c ? 40 : 42)} lines={wrapLines(s.t, bw - 20, c ? 13 : 14)} size={c ? 13 : 14} anchor="start" weight={600} />
            <Label x={p.x + 10} y={p.y + bh - 13} size={13} sub>
              {s.tool}
            </Label>
          </Hot>
        );
      })}
      {next && (
        <g>
          <Arrow points={[[pos[steps.length - 1].x + bw / 2, after - gy], [pos[steps.length - 1].x + bw / 2, after + 10]]} tone="teal" />
          <Badge x={pos[steps.length - 1].x} y={after + 26} text={c ? "to dynamic analysis" : next} tone="teal" anchor="start" />
        </g>
      )}
      {loop && (
        <g>
          <Arrow points={[[pos[steps.length - 1].x + bw / 2, after - gy], [pos[steps.length - 1].x + bw / 2, after + 8]]} tone="teal" dashed />
          <Badge x={pos[steps.length - 1].x} y={after + 22} text={c ? "restore the snapshot, run again" : loop} tone="teal" anchor="start" />
        </g>
      )}
    </Frame>
  );
}

function wrapLines(t: string, w: number, size = 14): string[] {
  const per = Math.floor(w / (size * 0.56));
  const words = t.split(" ");
  const out: string[] = [];
  let line = "";
  for (const wd of words) {
    if (!line) line = wd;
    else if ((line + " " + wd).length <= per) line += " " + wd;
    else {
      out.push(line);
      line = wd;
    }
  }
  out.push(line);
  return out;
}

export function StaticWorkflow({ compact }: P) {
  return <Workflow id="static-workflow" steps={SW} cols={5} ccols={2} next="hypotheses go to dynamic analysis" compact={compact} />;
}

const DW = [
  { t: "Prepare an isolated lab", tool: "VM, host-only", q: "An analysis VM with tools installed, no shared folders, and networking set to internal or disconnected." },
  { t: "Take a clean snapshot", tool: "snapshot", q: "A known good state to compare against and to return to. Never analyse in a VM without one." },
  { t: "Start the monitors", tool: "Procmon, Regshot", q: "Procmon capturing, Process Explorer open, a first Regshot shot, FakeNet-NG or INetSim listening, Wireshark recording." },
  { t: "Run the sample", tool: "double click", q: "Run it the way a victim would. Note the exact time, the user, and whether it needed admin rights." },
  { t: "Observe long enough", tool: "wait, interact", q: "Give it a few minutes. Some samples sleep, wait for a click, or check the uptime before doing anything." },
  { t: "Collect and compare", tool: "diff, export", q: "Second Regshot shot and compare, save Procmon and pcap files, note new processes, files, keys and network requests." },
];

export function DynamicWorkflow({ compact }: P) {
  return <Workflow id="dynamic-workflow" steps={DW} cols={3} ccols={2} loop="restore the clean snapshot before the next run" compact={compact} />;
}

/* ================================================================== pe-anatomy */

const PE_REG: { id: string; name: string; off: number; size: string; h: number; tone: Tone; group: "h" | "s" | "o"; fields: string }[] = [
  { id: "dos", name: "DOS header", off: 0x0, size: "64 bytes", h: 30, tone: "accent", group: "h", fields: "Starts with 4D 5A (MZ). Only two fields matter today: e_magic at 0x00 and e_lfanew at 0x3C, the offset of the PE signature (here 0xF0)." },
  { id: "stub", name: "DOS stub + Rich header", off: 0x40, size: "0xB0 bytes", h: 30, tone: "neutral", group: "h", fields: "The 'This program cannot be run in DOS mode' stub. The Rich header after it lists Microsoft build tools and versions. It is encoded with an XOR key and can be faked." },
  { id: "sig", name: "PE signature", off: 0xf0, size: "4 bytes", h: 24, tone: "accent", group: "h", fields: "50 45 00 00, the text PE followed by two zero bytes. Everything after it is the NT headers." },
  { id: "coff", name: "COFF file header", off: 0xf4, size: "20 bytes", h: 28, tone: "violet", group: "h", fields: "Machine (0x14C for x86, 0x8664 for x64), NumberOfSections, TimeDateStamp (compile time, can be faked), SizeOfOptionalHeader, Characteristics (EXE or DLL)." },
  { id: "opt", name: "Optional header", off: 0x108, size: "224 bytes (PE32)", h: 34, tone: "violet", group: "h", fields: "Magic 0x10B (PE32) or 0x20B (PE32+), AddressOfEntryPoint, ImageBase, SectionAlignment, FileAlignment, SizeOfImage, Subsystem (GUI or console), DllCharacteristics (ASLR, DEP)." },
  { id: "dd", name: "Data directories", off: 0x168, size: "16 x 8 bytes", h: 28, tone: "violet", group: "h", fields: "The last 128 bytes of the optional header: RVA and size of the export, import, resource, exception, relocation, TLS, IAT and .NET (CLR) tables." },
  { id: "st", name: "Section table", off: 0x1e8, size: "5 x 40 bytes", h: 30, tone: "teal", group: "h", fields: "One 40-byte header per section: Name, VirtualSize, VirtualAddress, SizeOfRawData, PointerToRawData and Characteristics. This table maps file offsets to RVAs." },
  { id: "pad", name: "padding", off: 0x2b0, size: "to 0x400", h: 22, tone: "neutral", group: "h", fields: "Zero bytes up to the FileAlignment boundary (0x200 here, so headers end at 0x400). SizeOfHeaders is 0x400." },
  { id: "text", name: ".text", off: 0x400, size: "0x1000", h: 46, tone: "violet", group: "s", fields: "Machine code. Usually read and execute. The entry point is normally inside it: RVA 0x14B0 here, file offset 0x8B0." },
  { id: "rdata", name: ".rdata", off: 0x1400, size: "0x600", h: 34, tone: "accent", group: "s", fields: "Read-only data: constant strings, the import directory and IAT, debug data and often the export table." },
  { id: "data", name: ".data", off: 0x1a00, size: "0x200", h: 26, tone: "teal", group: "s", fields: "Global variables, read and write. Its VirtualSize (0x600) can be bigger than its raw size: the rest is zero filled at load time." },
  { id: "rsrc", name: ".rsrc", off: 0x1c00, size: "0x600", h: 34, tone: "amber", group: "s", fields: "Resources: icons, version info, dialogs, manifests, and sometimes an embedded file. Open it in Resource Hacker." },
  { id: "reloc", name: ".reloc", off: 0x2200, size: "0x200", h: 26, tone: "neutral", group: "s", fields: "Base relocations: the places that the loader must fix if the image is not loaded at ImageBase (ASLR)." },
  { id: "ovl", name: "overlay", off: 0x2400, size: "any", h: 30, tone: "red", group: "o", fields: "Bytes after the last section. No header describes them and the loader never maps them. Installers and droppers keep data here." },
];

export function PeAnatomy({ compact }: P) {
  const L = useLayout(compact);
  const c = L.compact;
  const ex = useExplore("dos");
  const items = Object.fromEntries(PE_REG.map((r) => [r.id, { title: `${r.name}: offset ${hx(r.off, 4)}, ${r.size}`, body: r.fields }]));
  const offR = c ? 74 : 196;
  const sx = c ? 82 : 206;
  const sw = c ? 186 : 300;
  let y = 18;
  const pos = PE_REG.map((r) => {
    const p = { y, h: r.h };
    y += r.h + 2;
    return p;
  });
  const grp = (g: "h" | "s" | "o") => {
    const ks = PE_REG.map((r, k) => [r, k] as const).filter(([r]) => r.group === g).map(([, k]) => k);
    return { y1: pos[ks[0]].y, y2: pos[ks[ks.length - 1]].y + pos[ks[ks.length - 1]].h };
  };
  const hdr = grp("h");
  const sec = grp("s");
  const ovl = grp("o");
  return (
    <Frame id="pe-anatomy" layout={L} w={c ? WC : W} h={y + 22} interactive panel={<ExplorePanel ex={ex} items={items} hint="Select a region with the mouse, or Tab to it and press Enter." />}>
      <Label x={offR} y={8} size={13} anchor="end" muted>
        offset
      </Label>
      {PE_REG.map((r, k) => {
        const on = ex.active === r.id;
        return (
          <Hot key={r.id} id={r.id} ex={ex} label={`${r.name}, offset ${hx(r.off, 4)}`} ring={{ x: sx, y: pos[k].y, w: sw, h: pos[k].h, r: 4 }}>
            <Label x={offR} y={pos[k].y + pos[k].h / 2} size={13} anchor="end" mono muted={!on} tone={on ? "accent" : undefined}>
              {hx(r.off, 4)}
            </Label>
            <Box x={sx} y={pos[k].y} w={sw} h={pos[k].h} tone={r.tone} r={4} active={on} dashed={r.id === "ovl" || r.id === "pad"} />
            <Label x={sx + 10} y={pos[k].y + pos[k].h / 2} size={13} weight={600} mono={r.group === "s"}>
              {r.name}
            </Label>
            {!c && (
              <Label x={sx + sw - 10} y={pos[k].y + pos[k].h / 2} size={13} anchor="end" mono sub>
                {r.size}
              </Label>
            )}
          </Hot>
        );
      })}
      <Bracket x={sx + sw + 10} y1={hdr.y1} y2={hdr.y2} tone="accent" lines={c ? ["headers", "0x400"] : ["headers", "SizeOfHeaders 0x400"]} />
      <Bracket x={sx + sw + 10} y1={sec.y1} y2={sec.y2} tone="violet" lines={c ? ["sections,", "mapped"] : ["sections", "mapped by the loader"]} />
      <Bracket x={sx + sw + 10} y1={ovl.y1} y2={ovl.y2} tone="red" lines={c ? ["not", "mapped"] : ["overlay, never mapped"]} />
      <Label x={sx} y={y + 10} size={13} muted>
        {c ? "e_lfanew = 0xF0" : "e_lfanew at 0x3C holds 0xF0, the offset of the PE signature"}
      </Label>
    </Frame>
  );
}

/* ================================================================== offset-rva-va */

const SECS = [
  { n: "headers", off: 0x0, raw: 0x400, rva: 0x0, vs: 0x1000, tone: "neutral" as Tone },
  { n: ".text", off: 0x400, raw: 0x1000, rva: 0x1000, vs: 0x1000, tone: "violet" as Tone },
  { n: ".rdata", off: 0x1400, raw: 0x600, rva: 0x2000, vs: 0x1000, tone: "accent" as Tone },
  { n: ".data", off: 0x1a00, raw: 0x200, rva: 0x3000, vs: 0x1000, tone: "teal" as Tone },
  { n: ".rsrc", off: 0x1c00, raw: 0x600, rva: 0x4000, vs: 0x1000, tone: "amber" as Tone },
  { n: ".reloc", off: 0x2200, raw: 0x200, rva: 0x5000, vs: 0x1000, tone: "neutral" as Tone },
];
const EXAMPLES = {
  ep: { label: "Entry point", rva: 0x14b0, sec: 1, what: "the entry point in .text" },
  str: { label: "A string", rva: 0x2134, sec: 2, what: "a string in .rdata" },
  bss: { label: "Zero-filled global", rva: 0x3400, sec: 3, what: "a global in the zero-filled part of .data" },
};
type ExK = keyof typeof EXAMPLES;

export function OffsetRvaVa({ compact }: P) {
  const L = useLayout(compact);
  const c = L.compact;
  const [k, setK] = useState<ExK>("ep");
  const e = EXAMPLES[k];
  const sc = SECS[e.sec];
  const inRaw = e.rva - sc.rva < sc.raw;
  const off = e.rva - sc.rva + sc.off;
  const va = 0x00400000 + e.rva;
  const top = <Segmented label="Example" value={k} onChange={setK} options={(Object.keys(EXAMPLES) as ExK[]).map((x) => ({ value: x, label: EXAMPLES[x].label }))} />;
  const panel = (
    <Explain title={`${e.label}: RVA ${hx(e.rva, 4)} in ${sc.n}`}>
      VA = ImageBase + RVA = 0x00400000 + {hx(e.rva, 4)} = <code>{hx(va)}</code>.{" "}
      {inRaw ? (
        <>
          Offset = RVA - VirtualAddress + PointerToRawData = {hx(e.rva, 4)} - {hx(sc.rva, 4)} + {hx(sc.off, 4)} = <code>{hx(off, 4)}</code>.
        </>
      ) : (
        <>
          RVA - VirtualAddress = {hx(e.rva - sc.rva, 4)} is past SizeOfRawData ({hx(sc.raw, 4)}), so this byte is not in the file. The loader fills it with zeros: there is no file offset.
        </>
      )}
    </Explain>
  );
  const top0 = 40;
  const fileScale = c ? 300 / 0x2400 : 300 / 0x2400;
  const imgScale = 300 / 0x6000;
  const cols = c
    ? [
        { t: "File", x: 64, w: 92, scale: fileScale, base: 0, fmt: (v: number) => hx(v, 4) },
        { t: "Image (RVA)", x: 250, w: 92, scale: imgScale, base: 0, fmt: (v: number) => hx(v, 4) },
      ]
    : [
        { t: "File on disk (offset)", x: 96, w: 128, scale: fileScale, base: 0, fmt: (v: number) => hx(v, 4) },
        { t: "Loaded image (RVA)", x: 336, w: 128, scale: imgScale, base: 0, fmt: (v: number) => hx(v, 4) },
        { t: "Process (VA)", x: 576, w: 128, scale: imgScale, base: 0x00400000, fmt: (v: number) => hx(v) },
      ];
  const markY = cols.map((col, n) => (n === 0 ? (inRaw ? top0 + off * col.scale : -1) : top0 + e.rva * col.scale));
  return (
    <Frame id="offset-rva-va" layout={L} w={c ? WC : W} h={top0 + 300 + 34} interactive top={top} panel={panel} legend={[{ tone: "neutral", label: "dashed: memory that the loader fills with zeros", dashed: true }, { tone: "amber", label: "the selected byte", line: true }]}>
      {cols.map((col, n) => (
        <g key={col.t}>
          <Label x={col.x + col.w / 2} y={18} size={13} anchor="middle" weight={600}>
            {col.t}
          </Label>
          {SECS.map((s, j) => {
            const y0 = top0 + (n === 0 ? s.off : s.rva) * col.scale;
            const hRaw = (n === 0 ? s.raw : Math.min(s.raw, s.vs)) * col.scale;
            const hAll = (n === 0 ? s.raw : s.vs) * col.scale;
            const hl = j === e.sec;
            return (
              <g key={s.n}>
                <Box x={col.x} y={y0} w={col.w} h={Math.max(hAll - 1.5, 8)} tone={n > 0 && j > 0 ? "plain" : s.tone} r={3} active={hl} dashed={n > 0 && j > 0} />
                {n > 0 && j > 0 && <Box x={col.x} y={y0} w={col.w} h={Math.max(hRaw - 1.5, 6)} tone={s.tone} r={3} active={hl} />}
                {hAll > 15 && (
                  <Label x={col.x + 8} y={y0 + Math.min(hAll, 34) / 2 + (n === 0 ? 0 : 0)} size={13} mono weight={hl ? 600 : undefined}>
                    {hAll > 15 ? s.n : ""}
                  </Label>
                )}
                {(n > 0 || s.raw >= 0x400 || j === 0 || hl) && (
                  <Label x={col.x - 6} y={y0 + 2} size={13} anchor="end" mono muted={!hl} tone={hl ? "accent" : undefined}>
                    {col.fmt(col.base + (n === 0 ? s.off : s.rva))}
                  </Label>
                )}
              </g>
            );
          })}
          {n === 0 && (
            <Label x={col.x - 6} y={top0 + 0x2400 * col.scale + 2} size={13} anchor="end" mono muted>
              {hx(0x2400, 4)}
            </Label>
          )}
          {markY[n] >= 0 ? (
            <g>
              <line className="dg-hl-amber" x1={col.x - 2} y1={markY[n]} x2={col.x + col.w + 2} y2={markY[n]} strokeWidth={2.5} />
              <circle className="dg-dot-mark t-amber" cx={col.x + col.w + 6} cy={markY[n]} r={4} />
            </g>
          ) : (
            <Badge x={col.x + col.w / 2} y={top0 + 312} text="no file offset" tone="red" anchor="middle" />
          )}
          <Label x={col.x + col.w / 2} y={top0 + 316} size={13} anchor="middle" mono tone="amber" cls={markY[n] < 0 ? "dg-hidden" : undefined}>
            {markY[n] < 0 ? "" : n === 0 ? hx(off, 4) : col.fmt(col.base + e.rva)}
          </Label>
        </g>
      ))}
    </Frame>
  );
}

/* ================================================================== section-permissions */

const FLAGS = [
  { bit: 5, v: 0x20, n: "CNT_CODE", m: "contains code" },
  { bit: 6, v: 0x40, n: "CNT_INITIALIZED_DATA", m: "initialised data" },
  { bit: 7, v: 0x80, n: "CNT_UNINITIALIZED_DATA", m: "uninitialised data" },
  { bit: 25, v: 0x02000000, n: "MEM_DISCARDABLE", m: "can be dropped after load" },
  { bit: 29, v: 0x20000000, n: "MEM_EXECUTE", m: "X: may run as code" },
  { bit: 30, v: 0x40000000, n: "MEM_READ", m: "R: may be read" },
  { bit: 31, v: 0x80000000, n: "MEM_WRITE", m: "W: may be written" },
];
const SP_SECS = {
  text: { n: ".text", v: 0x60000020, note: "Read and execute: normal for code." },
  rdata: { n: ".rdata", v: 0x40000040, note: "Read only: constants, imports." },
  data: { n: ".data", v: 0xc0000040, note: "Read and write: globals." },
  odd: { n: ".mih0", v: 0xe0000060, note: "Read, write and execute. Rare in normal programs, common in packers that unpack into the same section." },
};
type SpK = keyof typeof SP_SECS;

export function SectionPermissions({ compact }: P) {
  const L = useLayout(compact);
  const c = L.compact;
  const [k, setK] = useState<SpK>("text");
  const sec = SP_SECS[k];
  const v = sec.v >>> 0;
  const set = (bit: number) => ((v >>> bit) & 1) === 1;
  const perms = [set(30) ? "R" : "", set(31) ? "W" : "", set(29) ? "X" : ""].filter(Boolean).join(" ");
  const cw = c ? 9 : 19;
  const cg = c ? 1 : 2;
  const x0 = c ? (WC - 32 * (cw + cg)) / 2 : (W - 32 * (cw + cg)) / 2;
  const xOf = (bit: number) => x0 + (31 - bit) * (cw + cg);
  const tY = 136;
  const top = <Segmented label="Section" value={k} onChange={setK} options={(Object.keys(SP_SECS) as SpK[]).map((x) => ({ value: x, label: SP_SECS[x].n }))} />;
  return (
    <Frame id="section-permissions" layout={L} w={c ? WC : W} h={tY + FLAGS.length * 30 + 10} interactive top={top} panel={<Explain title={`${sec.n}: Characteristics ${hx(v)}, ${perms}`}>{sec.note}</Explain>}>
      <Label x={x0} y={14} size={14} weight={600} mono>
        {sec.n}
      </Label>
      <Label x={x0 + 32 * (cw + cg)} y={14} size={16} anchor="end" mono weight={600} tone={set(31) && set(29) ? "red" : "accent"}>
        {hx(v)}
      </Label>
      {[31, 24, 16, 8, 0].map((b) => (
        <Label key={b} x={xOf(b) + cw / 2} y={40} size={13} anchor="middle" mono muted>
          {String(b)}
        </Label>
      ))}
      {Array.from({ length: 32 }, (_, n) => {
        const bit = 31 - n;
        const on = set(bit);
        const known = FLAGS.some((f) => f.bit === bit);
        return <rect key={n} className={cx("dg-cell-rect", on ? (bit >= 29 ? "dg-hl-amber" : "dg-hl") : known ? "dg-fill-soft" : "dg-band")} x={xOf(bit)} y={52} width={cw} height={30} rx={3} />;
      })}
      {[29, 30, 31].map((b) => (
        <Label key={b} x={xOf(b) + cw / 2} y={96} size={13} anchor="middle" mono weight={600} tone={set(b) ? "amber" : undefined} muted={!set(b)}>
          {b === 29 ? "X" : b === 30 ? "R" : "W"}
        </Label>
      ))}
      <Label x={x0 + 32 * (cw + cg)} y={96} size={13} anchor="end" muted>
        {c ? "" : "low bits: what the section holds"}
      </Label>
      <Badge x={c ? x0 + 60 : x0 + 110} y={96} text={perms || "none"} tone={set(31) && set(29) ? "red" : "green"} anchor="middle" mono />
      {FLAGS.map((f, n) => {
        const on = set(f.bit);
        const y = tY + n * 30;
        return (
          <g key={f.n} className={cx("dg-fade", !on && "is-dim")}>
            {on && <rect className={f.bit >= 29 ? "dg-hl-amber" : "dg-hl"} x={c ? 8 : 16} y={y - 2} width={c ? 344 : 688} height={26} rx={4} />}
            <Label x={c ? 16 : 26} y={y + 11} size={13} mono weight={600}>
              {hx(f.v)}
            </Label>
            <Label x={c ? 112 : 136} y={y + 11} size={13} mono={!c}>
              {c ? f.m : f.n}
            </Label>
            {!c && (
              <Label x={694} y={y + 11} size={13} anchor="end" sub>
                {f.m}
              </Label>
            )}
          </g>
        );
      })}
      <Label x={c ? 8 : 16} y={tY - 14} size={13} muted>
        flag bits
      </Label>
    </Frame>
  );
}

/* ================================================================== entropy */

const BANDS = [
  { t: "Zero padding", a: 0, b: 0.5, tone: "neutral" as Tone },
  { t: "English text", a: 4.0, b: 4.7, tone: "green" as Tone },
  { t: "x86 machine code", a: 5.5, b: 6.5, tone: "violet" as Tone },
  { t: "Compressed data", a: 7.5, b: 8.0, tone: "amber" as Tone },
  { t: "Encrypted or random", a: 7.9, b: 8.0, tone: "red" as Tone },
];
const MARKS = [
  { t: ".data", v: 0.78 },
  { t: ".text", v: 6.3 },
  { t: "random", v: 8.0 },
];

export function Entropy({ compact }: P) {
  const L = useLayout(compact);
  const c = L.compact;
  const x0 = c ? 16 : 40;
  const x1 = c ? 344 : 680;
  const sc = (v: number) => x0 + (v / 8) * (x1 - x0);
  const axisY = 76;
  const rowY = (k: number) => axisY + 34 + k * (c ? 50 : 36);
  const h = rowY(BANDS.length) + 4;
  return (
    <Frame id="entropy" layout={L} w={c ? WC : W} h={h}>
      <Label x={x0} y={12} size={13} muted>
        bits per byte
      </Label>
      {MARKS.map((m, k) => (
        <g key={m.t}>
          <Label x={sc(m.v)} y={c && k === 2 ? 14 : 34} size={13} anchor={m.v > 7 ? "end" : m.v < 1 ? "start" : "middle"} mono weight={600} tone="accent">
            {`${m.t} ${m.v.toFixed(2)}`}
          </Label>
          <polygon className="dg-gauge t-accent" points={`${sc(m.v)},${axisY - 8} ${sc(m.v) - 6},${axisY - 18} ${sc(m.v) + 6},${axisY - 18}`} />
          <line className="dg-line is-dashed" x1={sc(m.v)} y1={axisY} x2={sc(m.v)} y2={h - 4} style={{ opacity: k === 1 || true ? 0.6 : 1 }} />
        </g>
      ))}
      <rect className="dg-bar-bg" x={x0} y={axisY - 6} width={x1 - x0} height={12} rx={6} />
      {Array.from({ length: 9 }, (_, v) => (
        <g key={v}>
          <line className="dg-tick" x1={sc(v)} y1={axisY + 6} x2={sc(v)} y2={axisY + 12} />
          <Label x={sc(v)} y={axisY + 22} size={13} anchor="middle" mono muted>
            {String(v)}
          </Label>
        </g>
      ))}
      {BANDS.map((b, k) => {
        const y = rowY(k);
        const bx = sc(b.a);
        const bw = Math.max(sc(b.b) - sc(b.a), 8);
        const right = b.a > 5;
        return (
          <g key={b.t}>
            <Box x={bx} y={c ? y + 18 : y} w={bw} h={c ? 20 : 26} tone={b.tone} r={4} />
            <Label x={c ? (right ? x1 : x0) : right ? bx - 10 : bx + bw + 10} y={c ? y + 6 : y + 13} size={13} anchor={right ? "end" : "start"} weight={600}>
              {b.t}
            </Label>
            <Label x={c ? (right ? x1 - textW(b.t) - 8 : x0 + textW(b.t) + 8) : right ? bx - 10 - textW(b.t) - 8 : bx + bw + 10 + textW(b.t) + 8} y={c ? y + 6 : y + 13} size={13} anchor={right ? "end" : "start"} mono sub>
              {b.a === b.b ? "" : `${b.a.toFixed(1)} to ${b.b.toFixed(1)}`}
            </Label>
          </g>
        );
      })}
    </Frame>
  );
}
const textW = (t: string) => t.length * 13 * 0.58;

/* ================================================================== packer */

const PK_STEPS = [
  { t: "On disk", d: "The packed file has small headers, a stub section with the entry point, and one big payload section with entropy near 8. The import table lists only what the stub needs." },
  { t: "Reserve memory", d: "The stub calls VirtualAlloc (or uses an empty section) to get room for the original program." },
  { t: "Decompress the payload", d: "The stub decompresses or decrypts the payload into that memory. The real code now exists, but only in memory." },
  { t: "Rebuild the imports", d: "For each real API the stub calls LoadLibraryA and GetProcAddress and writes the address into the original IAT." },
  { t: "Apply relocations", d: "If the code is not at its preferred base, the stub fixes absolute addresses, as the loader would." },
  { t: "Set page permissions", d: "VirtualProtect makes the code pages read and execute and the data pages read and write." },
  { t: "Tail jump to the OEP", d: "A final jmp leaves the stub and lands on the original entry point (OEP). Break here and dump the process to get the unpacked code." },
];

export function Packer({ compact }: P) {
  const L = useLayout(compact);
  const c = L.compact;
  const s = useSteps(PK_STEPS.length);
  const i = s.i;
  const controls = (
    <StepControls s={s} title={PK_STEPS[i].t}>
      {PK_STEPS[i].d}
    </StepControls>
  );
  const disk = [
    { t: "Headers", s: "few sections, odd names", tone: "neutral" as Tone, h: 44 },
    { t: ".stub", s: "entry point is here", tone: "violet" as Tone, h: 50 },
    { t: ".payload", s: "compressed, entropy 7.9", tone: "red" as Tone, h: 84 },
    { t: "Imports", s: "LoadLibraryA, GetProcAddress, VirtualProtect", tone: "teal" as Tone, h: 70 },
  ];
  const mem = [
    { t: "Reserved region", s: "VirtualAlloc, empty", from: 1, tone: "neutral" as Tone },
    { t: "Original code", s: "decompressed .text and .data", from: 2, tone: "violet" as Tone },
    { t: "Original IAT", s: "real API addresses", from: 3, tone: "teal" as Tone },
    { t: "Relocations applied", s: "absolute addresses fixed", from: 4, tone: "accent" as Tone },
    { t: "Permissions", s: "code RX, data RW", from: 5, tone: "amber" as Tone },
  ];
  const dX = c ? 8 : 12;
  const dW = c ? 344 : 280;
  const mX = c ? 8 : 316;
  const mW = c ? 344 : 392;
  let dy = 40;
  const dpos = disk.map((d) => {
    const p = dy;
    dy += d.h + 8;
    return p;
  });
  const dH = dy - 12 + 16;
  const mY = c ? dH + 24 : 12;
  const mRow = c ? 48 : 52;
  const mH = 36 + mem.length * mRow + 50;
  const oepY = mY + 36 + mem.length * mRow;
  return (
    <Frame id="packer" layout={L} w={c ? WC : W} h={c ? mY + mH + 8 : Math.max(dH, mH) + 24} interactive controls={controls}>
      <Lane x={dX} y={12} w={dW} h={dH} title="On disk: packed.exe" />
      {disk.map((d, k) => (
        <Box key={d.t} x={dX + 12} y={dpos[k]} w={dW - 24} h={d.h} tone={d.tone} active={(i === 0 && k > 0) || (k === 1 && i > 0 && i < 6) || (k === 2 && i === 2)} title={d.t} sub={d.s} mono={k > 0 && k < 3} />
      ))}
      <Lane x={mX} y={mY} w={mW} h={mH} title="In memory while it runs" tone="accent" />
      {mem.map((m, k) => (
        <g key={m.t} className={cx("dg-fade", i < m.from && "is-dim")} style={{ opacity: i < m.from ? 0.15 : undefined }}>
          <Box x={mX + 12} y={mY + 32 + k * mRow} w={mW - 24} h={mRow - 8} tone={m.tone} active={i === m.from} />
          <Label x={mX + 24} y={mY + 32 + k * mRow + (mRow - 8) / 2} size={14} weight={600}>
            {m.t}
          </Label>
          <Label x={mX + mW - 24} y={mY + 32 + k * mRow + (mRow - 8) / 2} size={13} anchor="end" sub>
            {m.s}
          </Label>
        </g>
      ))}
      <g className={cx("dg-fade", i < 6 && "is-dim")} style={{ opacity: i < 6 ? 0.2 : undefined }}>
        <Box x={mX + 12} y={oepY} w={mW - 24} h={40} tone="green" solid={i === 6} active={i === 6} title={c ? "OEP: original entry point" : "OEP: the tail jump lands here"} />
      </g>
      {!c && i >= 1 && i < 6 && <Arrow points={[[dX + dW - 12, dpos[1] + 25], [mX + 12 - 4, mY + 32 + (i - 1) * mRow + (mRow - 8) / 2]]} tone="violet" active />}
      {!c && i === 6 && <Arrow points={[[dX + dW - 12, dpos[1] + 25], [dX + dW + 12, dpos[1] + 25], [dX + dW + 12, oepY + 20], [mX + 12 - 4, oepY + 20]]} tone="green" active />}
      {c && i >= 1 && <Arrow points={[[180, dH + 12], [180, mY + 4]]} tone={i === 6 ? "green" : "violet"} active />}
    </Frame>
  );
}
