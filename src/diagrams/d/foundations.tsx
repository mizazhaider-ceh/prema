// Foundations: layers, file vs process, bits and bytes, encodings, endianness, build pipeline, linking, lab network.
import { useState, type KeyboardEvent } from "react";
import {
  Arrow,
  Badge,
  Box,
  Bracket,
  Cell,
  Cross,
  Explain,
  Frame,
  Label,
  Lane,
  Lines,
  Segmented,
  StepControls,
  W,
  WC,
  cx,
  useLayout,
  useSteps,
} from "../kit";

type P = { compact?: boolean };

/* ================================================================== layers */

const LAYERS = [
  { name: "Bytecode languages", ex: "Python, Java, C# (IL)", tone: "neutral" as const },
  { name: "Compiled languages", ex: "C, C++, Rust, Go", tone: "teal" as const },
  { name: "Assembly language", ex: "mov eax, 5", tone: "violet" as const, mono: true },
  { name: "Machine code", ex: "B8 05 00 00 00", tone: "accent" as const, mono: true },
  { name: "Microcode", ex: "inside the CPU", tone: "neutral" as const },
  { name: "Logic gates", ex: "AND, OR, NOT", tone: "neutral" as const },
];

export function Layers({ compact }: P) {
  const L = useLayout(compact);
  const c = L.compact;
  const bx = c ? 12 : 40;
  const bw = c ? 336 : 400;
  const bh = c ? 48 : 50;
  const gap = 8;
  const y0 = c ? 34 : 76;
  const yOf = (i: number) => y0 + i * (bh + gap);
  const mid = (i: number) => yOf(i) + bh / 2;
  const stackBottom = yOf(LAYERS.length - 1) + bh;
  const tools = [
    { name: "Compiler", from: 1, to: 3, down: true, tone: "teal" as const, note: "builds machine code from C" },
    { name: "Assembler", from: 2, to: 3, down: true, tone: "violet" as const, note: "one line, one instruction" },
    { name: "Disassembler", from: 3, to: 2, down: false, tone: "green" as const, note: "exact, one step up", badge: "exact" },
    { name: "Decompiler", from: 3, to: 1, down: false, tone: "amber" as const, note: "two steps up, a guess", badge: "guess" },
  ];
  const h = c ? stackBottom + 36 + tools.length * 46 : stackBottom + 30;
  return (
    <Frame id="layers" layout={L} w={c ? WC : W} h={h} legend={[{ tone: "accent", label: "Where analysts work" }]}>
      <Label x={bx} y={y0 - 16} size={13} muted>
        higher level, easier to read
      </Label>
      <Label x={bx} y={stackBottom + 16} size={13} muted>
        lower level, closer to the hardware
      </Label>
      {LAYERS.map((l, i) => (
        <g key={l.name}>
          <rect className={i >= 1 && i <= 3 ? "dg-hl" : "dg-fill-soft"} x={bx} y={yOf(i)} width={bw} height={bh} rx={8} />
          <Label x={bx + 16} y={mid(i)} size={15} weight={600}>
            {l.name}
          </Label>
          <Label x={bx + bw - 16} y={mid(i)} size={14} anchor="end" mono={l.mono} sub>
            {l.ex}
          </Label>
        </g>
      ))}
      {!c &&
        tools.map((t, k) => {
          const x = 472 + k * 60;
          const top = t.down ? yOf(t.from) + 10 : yOf(t.to) + 10;
          const bot = t.down ? yOf(t.to) + bh - 10 : yOf(t.from) + bh - 10;
          const ly = k % 2 === 0 ? 22 : 44;
          return (
            <g key={t.name}>
              <line className="dg-line is-dashed" x1={x} y1={ly + 10} x2={x} y2={top - 4} />
              <Label x={x} y={ly} size={13} anchor="middle" tone={t.tone} weight={600}>
                {t.name}
              </Label>
              <Arrow points={t.down ? [[x, top], [x, bot]] : [[x, bot], [x, top]]} tone={t.tone} dashed={t.name === "Decompiler"} />
              {t.badge && <Badge x={x} y={yOf(4) + 14} text={t.badge} tone={t.tone} anchor="middle" />}
            </g>
          );
        })}
      {c &&
        tools.map((t, k) => {
          const y = stackBottom + 52 + k * 46;
          return (
            <g key={t.name}>
              <Arrow points={t.down ? [[bx + 12, y - 15], [bx + 12, y + 15]] : [[bx + 12, y + 15], [bx + 12, y - 15]]} tone={t.tone} dashed={t.name === "Decompiler"} />
              <Label x={bx + 32} y={y - 8} size={14} weight={600} tone={t.tone}>
                {t.name}
              </Label>
              <Label x={bx + 32} y={y + 10} size={13} sub>
                {t.note}
              </Label>
            </g>
          );
        })}
    </Frame>
  );
}

/* ================================================================== file-vs-process */

export function FileVsProcess({ compact }: P) {
  const L = useLayout(compact);
  const c = L.compact;
  const fileRows = [
    { t: "Headers", s: "DOS, PE, section table", h: 50, tone: "neutral" as const },
    { t: ".text", s: "machine code", h: 58, tone: "violet" as const },
    { t: ".data", s: "global variables", h: 46, tone: "teal" as const },
    { t: ".rsrc", s: "icon, version info", h: 46, tone: "amber" as const },
  ];
  const vas = [
    { t: "Stack of thread 1", s: "0x0019xxxx", tone: "teal" as const },
    { t: "EXE image", s: "0x00400000", tone: "violet" as const },
    { t: "Heap blocks", s: "malloc, HeapAlloc", tone: "teal" as const },
    { t: "DLLs", s: "ntdll, kernel32", tone: "accent" as const },
  ];
  const side = [
    { t: "Thread 1", s: "own EIP, ESP, registers" },
    { t: "Handle table", s: "open files, keys, events" },
    { t: "Security token", s: "user and privileges" },
  ];
  if (!c) {
    let fy = 80;
    return (
      <Frame id="file-vs-process" layout={L} w={W} h={372}>
        <Lane x={12} y={12} w={226} h={348} title="On disk: a file" />
        <Box x={28} y={40} w={194} h={30} tone="ghost" title="notes_sync.exe" mono titleSize={14} />
        {fileRows.map((r) => {
          const y = fy;
          fy += r.h + 8;
          return <Box key={r.t} x={28} y={y} w={194} h={r.h} tone={r.tone} title={r.t} sub={r.s} mono={r.t.startsWith(".")} />;
        })}
        <Label x={125} y={fy + 22} size={13} anchor="middle" muted>
          passive bytes, nothing runs
        </Label>
        <Arrow points={[[240, 186], [292, 186]]} tone="accent" />
        <Lines x={266} y={156} lines={["loader", "maps it"]} size={13} tone="accent" />
        <Lane x={296} y={12} w={412} h={348} title="In memory: a process" right="PID 4120" tone="accent" />
        <Label x={312} y={52} size={13} sub>
          Private virtual address space
        </Label>
        {vas.map((v, i) => (
          <Box key={v.t} x={312} y={68 + i * 70} w={192} h={60} tone={v.tone} title={v.t} sub={v.s} subMono={v.s.startsWith("0x")} />
        ))}
        <Label x={520} y={52} size={13} sub>
          Owned by the process
        </Label>
        {side.map((v, i) => (
          <Box key={v.t} x={520} y={68 + i * 94} w={172} h={84} tone={i === 0 ? "violet" : "neutral"} title={v.t} sub={v.s} />
        ))}
      </Frame>
    );
  }
  let fy = 76;
  const fileBottom = 76 + fileRows.reduce((a, r) => a + 40 + 6, 0);
  return (
    <Frame id="file-vs-process" layout={L} w={WC} h={fileBottom + 432}>
      <Lane x={8} y={8} w={344} h={fileBottom + 4} title="On disk: a file" />
      <Box x={20} y={36} w={320} h={30} tone="ghost" title="notes_sync.exe" mono />
      {fileRows.map((r) => {
        const y = fy;
        fy += 46;
        return (
          <g key={r.t}>
            <Box x={20} y={y} w={320} h={40} tone={r.tone} />
            <Label x={34} y={y + 20} size={14} weight={600} mono={r.t.startsWith(".")}>
              {r.t}
            </Label>
            <Label x={326} y={y + 20} size={13} anchor="end" sub>
              {r.s}
            </Label>
          </g>
        );
      })}
      <Arrow points={[[180, fileBottom + 14], [180, fileBottom + 52]]} tone="accent" />
      <Label x={192} y={fileBottom + 33} size={13} tone="accent">
        loader maps it
      </Label>
      <Lane x={8} y={fileBottom + 58} w={344} h={370} title="In memory: a process" right="PID 4120" tone="accent" />
      {vas.map((v, i) => {
        const y = fileBottom + 90 + i * 48;
        return (
          <g key={v.t}>
            <Box x={20} y={y} w={320} h={40} tone={v.tone} />
            <Label x={34} y={y + 20} size={14} weight={600}>
              {v.t}
            </Label>
            <Label x={326} y={y + 20} size={13} anchor="end" sub mono={v.s.startsWith("0x")}>
              {v.s}
            </Label>
          </g>
        );
      })}
      {side.map((v, i) => {
        const y = fileBottom + 288 + i * 46;
        return (
          <g key={v.t}>
            <Box x={20} y={y} w={320} h={40} tone={i === 0 ? "violet" : "neutral"} />
            <Label x={34} y={y + 20} size={14} weight={600}>
              {v.t}
            </Label>
            <Label x={326} y={y + 20} size={13} anchor="end" sub>
              {v.s}
            </Label>
          </g>
        );
      })}
    </Frame>
  );
}

/* ================================================================== bits-bytes */

export function BitsBytes({ compact }: P) {
  const L = useLayout(compact);
  const c = L.compact;
  const [v, setV] = useState(0x41);
  const flip = (bit: number) => setV((x) => x ^ (1 << bit));
  const cw = c ? 36 : 56;
  const gap = c ? 4 : 8;
  const x0 = c ? (WC - (8 * cw + 7 * gap)) / 2 : (W - (8 * cw + 7 * gap)) / 2;
  const cy = 52;
  const ch = c ? 40 : 48;
  const bin = v.toString(2).padStart(8, "0");
  const hex = v.toString(16).toUpperCase().padStart(2, "0");
  const chr = v >= 0x20 && v <= 0x7e ? `'${String.fromCharCode(v)}'` : "not printable";
  const xOf = (k: number) => x0 + k * (cw + gap);
  const nibY = cy + ch + 14;
  const hiMid = (xOf(0) + xOf(3) + cw) / 2;
  const loMid = (xOf(4) + xOf(7) + cw) / 2;
  const results = [
    { k: "binary", v: `${bin.slice(0, 4)} ${bin.slice(4)}` },
    { k: "hex", v: `0x${hex}` },
    { k: "decimal", v: String(v) },
    { k: "ASCII", v: chr },
  ];
  const rY = nibY + 60;
  const sizeY = c ? rY + 130 : rY + 84;
  const sizes = [
    { t: "BYTE", n: 1, bits: "8 bits" },
    { t: "WORD", n: 2, bits: "16 bits" },
    { t: "DWORD", n: 4, bits: "32 bits" },
  ];
  const sw = c ? 40 : 52;
  const h = sizeY + sizes.length * 34 + 6;
  const onKey = (bit: number) => (e: KeyboardEvent<SVGGElement>) => {
    if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      flip(bit);
    }
  };
  return (
    <Frame
      id="bits-bytes"
      layout={L}
      w={c ? WC : W}
      h={h}
      interactive
      panel={
        <Explain title={`0x${hex} = ${bin.slice(0, 4)} ${bin.slice(4)} = ${v}`} hint="Click a bit, or focus it with Tab and press Enter or Space.">
          {`High nibble ${bin.slice(0, 4)} is hex ${hex[0]}, low nibble ${bin.slice(4)} is hex ${hex[1]}. As text this byte is ${chr}.`}
        </Explain>
      }
    >
      {Array.from({ length: 8 }, (_, k) => {
        const bit = 7 - k;
        const on = (v >> bit) & 1;
        return (
          <g
            key={k}
            className="dg-hot"
            tabIndex={0}
            role="button"
            aria-pressed={!!on}
            aria-label={`Bit ${bit}, weight ${1 << bit}, now ${on}`}
            onClick={() => flip(bit)}
            onKeyDown={onKey(bit)}
          >
            <Label x={xOf(k) + cw / 2} y={cy - 26} size={13} anchor="middle" mono muted>
              {String(1 << bit)}
            </Label>
            <Cell x={xOf(k)} y={cy} w={cw} h={ch} value={String(on)} tone={on ? "accent" : "neutral"} solid={!!on} size={c ? 17 : 20} weight={600} />
            <rect className="dg-ring" x={xOf(k) - 4} y={cy - 4} width={cw + 8} height={ch + 8} rx={8} />
          </g>
        );
      })}
      <Label x={xOf(0) - 10} y={cy - 26} size={13} anchor="end" muted cls={c ? "dg-hidden" : undefined}>
        {c ? "" : "weight"}
      </Label>
      <path className="dg-bracket t-violet" d={`M ${xOf(0)} ${nibY} L ${xOf(0)} ${nibY + 8} L ${xOf(3) + cw} ${nibY + 8} L ${xOf(3) + cw} ${nibY}`} />
      <path className="dg-bracket t-teal" d={`M ${xOf(4)} ${nibY} L ${xOf(4)} ${nibY + 8} L ${xOf(7) + cw} ${nibY + 8} L ${xOf(7) + cw} ${nibY}`} />
      <Label x={hiMid} y={nibY + 26} size={13} anchor="middle" tone="violet">
        {`high nibble = ${hex[0]}`}
      </Label>
      <Label x={loMid} y={nibY + 26} size={13} anchor="middle" tone="teal">
        {`low nibble = ${hex[1]}`}
      </Label>
      {results.map((r, i) => {
        const cols = c ? 2 : 4;
        const rw = c ? 160 : 150;
        const rg = c ? 8 : 14;
        const rx0 = c ? (WC - (2 * rw + rg)) / 2 : (W - (4 * rw + 3 * rg)) / 2;
        const x = rx0 + (i % cols) * (rw + rg);
        const y = rY + Math.floor(i / cols) * 58;
        return (
          <g key={r.k}>
            <Box x={x} y={y} w={rw} h={50} tone="plain" />
            <Label x={x + rw / 2} y={y + 15} size={13} anchor="middle" muted>
              {r.k}
            </Label>
            <Label x={x + rw / 2} y={y + 34} size={15} anchor="middle" mono weight={600}>
              {r.v}
            </Label>
          </g>
        );
      })}
      {sizes.map((s, i) => {
        const y = sizeY + i * 34;
        const lx = c ? 16 : x0;
        return (
          <g key={s.t}>
            <Label x={lx} y={y + 13} size={13} weight={600} mono>
              {s.t}
            </Label>
            {Array.from({ length: s.n }, (_, k) => (
              <Cell key={k} x={lx + 64 + k * (sw + 4)} y={y} w={sw} h={26} value="byte" size={13} mono={false} tone={i === 0 ? "accent" : i === 1 ? "teal" : "violet"} />
            ))}
            <Label x={lx + 64 + s.n * (sw + 4) + 8} y={y + 13} size={13} sub>
              {c ? s.bits : `${s.n} byte${s.n > 1 ? "s" : ""}, ${s.bits}`}
            </Label>
          </g>
        );
      })}
    </Frame>
  );
}

/* ================================================================== encodings */

type Enc = { b: string; ch?: string; tone?: "amber" | "red" | "accent" | "teal" | "neutral"; span?: number; bad?: boolean };
const ENC: Record<string, Record<string, Enc[]>> = {
  calc: {
    ASCII: [{ b: "63", ch: "c" }, { b: "61", ch: "a" }, { b: "6C", ch: "l" }, { b: "63", ch: "c" }],
    "UTF-8": [{ b: "63", ch: "c" }, { b: "61", ch: "a" }, { b: "6C", ch: "l" }, { b: "63", ch: "c" }],
    "UTF-16LE": [
      { b: "63", ch: "c" }, { b: "00", tone: "amber" }, { b: "61", ch: "a" }, { b: "00", tone: "amber" },
      { b: "6C", ch: "l" }, { b: "00", tone: "amber" }, { b: "63", ch: "c" }, { b: "00", tone: "amber" },
    ],
  },
  "café": {
    ASCII: [{ b: "63", ch: "c" }, { b: "61", ch: "a" }, { b: "66", ch: "f" }, { b: "??", ch: "é", tone: "red", bad: true }],
    "UTF-8": [{ b: "63", ch: "c" }, { b: "61", ch: "a" }, { b: "66", ch: "f" }, { b: "C3", ch: "é", tone: "teal", span: 2 }, { b: "A9", tone: "teal" }],
    "UTF-16LE": [
      { b: "63", ch: "c" }, { b: "00", tone: "amber" }, { b: "61", ch: "a" }, { b: "00", tone: "amber" },
      { b: "66", ch: "f" }, { b: "00", tone: "amber" }, { b: "E9", ch: "é", tone: "teal" }, { b: "00", tone: "amber" },
    ],
  },
};
const ENC_ROWS = [
  { k: "ASCII", s: "1 byte per char" },
  { k: "UTF-8", s: "1 to 4 bytes" },
  { k: "UTF-16LE", s: "2 bytes per char" },
];

function ByteRow({ x, y, cells, cw = 30 }: { x: number; y: number; cells: Enc[]; cw?: number }) {
  return (
    <g>
      {cells.map((e, i) => {
        const cx0 = x + i * (cw + 3);
        return (
          <g key={i}>
            {e.ch && (
              <Label x={cx0 + ((e.span ?? 1) * (cw + 3) - 3) / 2} y={y - 11} size={13} anchor="middle" mono tone={e.bad ? "red" : undefined} muted={!e.bad}>
                {e.ch}
              </Label>
            )}
            {e.span && <path className="dg-bracket t-teal" d={`M ${cx0 + 2} ${y - 3} L ${cx0 + 2} ${y - 1} L ${cx0 + e.span * (cw + 3) - 5} ${y - 1} L ${cx0 + e.span * (cw + 3) - 5} ${y - 3}`} />}
            <Cell x={cx0} y={y} w={cw} h={28} value={e.b} tone={e.tone ?? "neutral"} dashed={e.bad} size={13} />
          </g>
        );
      })}
    </g>
  );
}

export function Encodings({ compact }: P) {
  const L = useLayout(compact);
  const c = L.compact;
  if (!c) {
    const gx = [140, 432];
    return (
      <Frame id="encodings" layout={L} w={W} h={330} legend={[{ tone: "amber", label: "00 high byte of a UTF-16LE char" }, { tone: "teal", label: "bytes of é" }, { tone: "red", label: "cannot be encoded", dashed: true }]}>
        {Object.keys(ENC).map((word, g) => (
          <g key={word}>
            <Label x={gx[g]} y={28} size={15} weight={600}>
              {`"${word}"`}
            </Label>
            <Label x={gx[g] + 264} y={28} size={13} anchor="end" muted>
              {word === "calc" ? "plain letters" : "one letter outside ASCII"}
            </Label>
          </g>
        ))}
        {ENC_ROWS.map((r, i) => {
          const y = 82 + i * 76;
          return (
            <g key={r.k}>
              <Label x={16} y={y + 6} size={14} weight={600}>
                {r.k}
              </Label>
              <Label x={16} y={y + 24} size={13} sub>
                {r.s}
              </Label>
              <ByteRow x={gx[0]} y={y} cells={ENC.calc[r.k]} />
              <ByteRow x={gx[1]} y={y} cells={ENC["café"][r.k]} />
            </g>
          );
        })}
        <Badge x={gx[1] + 4 * 33 + 6} y={82 + 14} text="no byte for é" tone="red" />
        <rect className="dg-rule" x={16} y={296} width={688} height={0} />
        <Label x={16} y={314} size={13} tone="amber">
          A 00 after every letter is the sign of a Windows wide (UTF-16LE) string.
        </Label>
      </Frame>
    );
  }
  const block = (word: string, y0: number) => (
    <g key={word}>
      <Label x={12} y={y0} size={15} weight={600}>
        {`"${word}"`}
      </Label>
      {ENC_ROWS.map((r, i) => {
        const y = y0 + 44 + i * 58;
        return (
          <g key={r.k}>
            <Label x={12} y={y + 14} size={13} weight={600}>
              {r.k}
            </Label>
            <ByteRow x={86} y={y} cells={ENC[word][r.k]} cw={29} />
          </g>
        );
      })}
    </g>
  );
  return (
    <Frame id="encodings" layout={L} w={WC} h={470} legend={[{ tone: "amber", label: "00 of a wide char" }, { tone: "teal", label: "bytes of é" }, { tone: "red", label: "no byte", dashed: true }]}>
      {block("calc", 18)}
      {block("café", 238)}
      <Label x={226} y={238 + 44 + 14} size={13} tone="red">
        no byte for é
      </Label>
      <Label x={12} y={452} size={13} tone="amber">
        00 after each letter: a wide string.
      </Label>
    </Frame>
  );
}

/* ================================================================== endianness */

const END_BYTES = [
  { b: "12", tone: "violet" as const },
  { b: "34", tone: "teal" as const },
  { b: "56", tone: "amber" as const },
  { b: "78", tone: "accent" as const },
];

export function Endianness({ compact }: P) {
  const L = useLayout(compact);
  const c = L.compact;
  const cw = c ? 60 : 80;
  const gap = c ? 10 : 12;
  const x0 = c ? 360 - 16 - (4 * cw + 3 * gap) : 230;
  const xOf = (i: number) => x0 + i * (cw + gap);
  const vy = c ? 54 : 52;
  const ly = c ? 176 : 182;
  const by = c ? 336 : 292;
  const ch = 40;
  const h = c ? by + ch + 20 : by + ch + 16;
  const rowLabel = (y: number, t: string, s: string, below = false) =>
    c ? (
      <g transform={below ? `translate(0 ${ch + 68})` : undefined}>
        <Label x={12} y={y - 30} size={14} weight={600}>
          {t}
        </Label>
        <Label x={348} y={y - 30} size={13} anchor="end" sub>
          {s}
        </Label>
      </g>
    ) : (
      <g>
        <Label x={16} y={y + 12} size={14} weight={600}>
          {t}
        </Label>
        <Label x={16} y={y + 30} size={13} sub>
          {s}
        </Label>
      </g>
    );
  return (
    <Frame id="endianness" layout={L} w={c ? WC : W} h={h}>
      {rowLabel(vy, "Value", "0x12345678")}
      <Label x={xOf(0)} y={vy - 14} size={13} muted>
        most significant
      </Label>
      <Label x={xOf(3) + cw} y={vy - 14} size={13} anchor="end" muted>
        least significant
      </Label>
      {END_BYTES.map((e, i) => (
        <Cell key={i} x={xOf(i)} y={vy} w={cw} h={ch} value={e.b} tone={e.tone} size={18} weight={600} />
      ))}
      {END_BYTES.map((e, i) => (
        <Arrow key={i} points={[[xOf(i) + cw / 2, vy + ch + 4], [xOf(3 - i) + cw / 2, ly - 6]]} tone={e.tone} />
      ))}
      {rowLabel(ly, "Little-endian", "x86: lowest byte first", true)}
      {[...END_BYTES].reverse().map((e, i) => (
        <g key={i}>
          <Cell x={xOf(i)} y={ly} w={cw} h={ch} value={e.b} tone={e.tone} size={18} weight={600} solid={false} />
          <Label x={xOf(i) + cw / 2} y={ly + ch + 16} size={13} anchor="middle" mono muted>
            {c ? `+${i}` : `0x0040300${i}`}
          </Label>
        </g>
      ))}
      {c && (
        <Label x={12} y={ly + ch + 16} size={13} mono muted>
          0x00403000
        </Label>
      )}
      {rowLabel(by, "Big-endian", "network order: as written")}
      {END_BYTES.map((e, i) => (
        <Cell key={i} x={xOf(i)} y={by} w={cw} h={ch} value={e.b} tone={e.tone} size={18} weight={600} />
      ))}
    </Frame>
  );
}

/* ================================================================== compile-pipeline */

const NATIVE = [
  { f: "main.c", s: "C source" },
  { f: "main.i", s: "expanded C" },
  { f: "main.s", s: "assembly text" },
  { f: "main.o", s: "object code" },
  { f: "hello.exe", s: "PE file" },
];
const NATIVE_TOOLS = ["preprocessor", "compiler", "assembler", "linker"];
const DOTNET = [
  { f: "Program.cs", s: "C# source" },
  { f: "app.exe", s: "IL + metadata" },
  { f: "native code", s: "in memory only" },
];
const DOTNET_TOOLS = ["C# compiler", "CLR JIT, at run time"];

const PIPE_STEPS = [
  { t: "Source code", d: "You start with main.c, text written by a person. It has names, types and comments." },
  { t: "Preprocessor", d: "#include and #define are expanded. main.i is still C, but much longer. Comments are gone." },
  { t: "Compiler", d: "The compiler turns C into assembly text, main.s. Local variable names and most types are lost here." },
  { t: "Assembler", d: "The assembler turns each assembly line into machine code bytes. main.o also holds a symbol table." },
  { t: "Linker", d: "The linker joins object files and library code into hello.exe: headers, sections and an import table." },
  { t: ".NET compiler", d: "C# compiles to an assembly that holds IL (intermediate language) and rich metadata: class and method names." },
  { t: "JIT at run time", d: "When app.exe runs, the CLR JIT compiler turns each method's IL into native code in memory." },
  { t: "Going back", d: "A disassembler gives exact assembly. A decompiler gives a guessed C-like view. A .NET decompiler gives near-original C#, because IL keeps the names." },
];

export function CompilePipeline({ compact }: P) {
  const L = useLayout(compact);
  const c = L.compact;
  const s = useSteps(PIPE_STEPS.length);
  const i = s.i;
  const back = i === 7;
  // native file k is reached at step k; .NET file k at step 5 + k (file 0 at step 5)
  const nState = (k: number) => (back ? (k === 0 || k === 2 || k === 4 ? "on" : "done") : i < 5 ? (k === i ? "on" : k < i ? "done" : "todo") : "done");
  const dState = (k: number) => (back ? (k <= 1 ? "on" : "done") : i < 5 ? "todo" : k === i - 5 || (i === 5 && k === 1) ? "on" : k < i - 4 ? "done" : "todo");
  const box = (x: number, y: number, w: number, h: number, f: { f: string; s: string }, st: string, tone: "accent" | "violet") => (
    <Box x={x} y={y} w={w} h={h} tone={st === "todo" ? "neutral" : tone} active={st === "on"} dim={st === "todo"} title={f.f} sub={f.s} mono />
  );
  const controls = (
    <StepControls s={s} title={PIPE_STEPS[i].t}>
      {PIPE_STEPS[i].d}
    </StepControls>
  );
  if (!c) {
    const bw = 112;
    const gx = (672 - 5 * bw) / 4;
    const nx = (k: number) => 24 + k * (bw + gx);
    const dx = (k: number) => 24 + k * 260;
    return (
      <Frame id="compile-pipeline" layout={L} w={W} h={372} interactive controls={controls}>
        <Lane x={12} y={12} w={696} h={196} title="Native build (C)" />
        {NATIVE_TOOLS.map((t, k) => (
          <g key={t} className={cx(!back && i < k + 1 && "is-dim")}>
            <Label x={nx(k) + bw + gx / 2} y={56} size={13} anchor="middle" tone="violet" weight={i === k + 1 ? 600 : undefined}>
              {t}
            </Label>
            <Arrow points={[[nx(k) + bw + 3, 100], [nx(k + 1) - 3, 100]]} tone="violet" active={i === k + 1} />
          </g>
        ))}
        {NATIVE.map((f, k) => (
          <g key={f.f}>{box(nx(k), 72, bw, 56, f, nState(k), "accent")}</g>
        ))}
        <g className={cx(!back && "is-dim")}>
          <Arrow points={[[nx(4) + 46, 128], [nx(4) + 46, 152], [nx(2) + bw / 2, 152], [nx(2) + bw / 2, 132]]} tone="green" label="disassembler: exact assembly" active={back} />
          <Arrow points={[[nx(4) + 66, 128], [nx(4) + 66, 184], [nx(0) + bw / 2, 184], [nx(0) + bw / 2, 132]]} tone="amber" dashed label="decompiler: guessed C" active={back} />
        </g>
        <Lane x={12} y={222} w={696} h={144} title=".NET build (C#)" />
        {DOTNET_TOOLS.map((t, k) => (
          <g key={t} className={cx(!back && i < 5 + k && "is-dim")}>
            <Label x={dx(k) + 150 + 55} y={262} size={13} anchor="middle" tone="violet" weight={i === 5 + k ? 600 : undefined}>
              {t}
            </Label>
            <Arrow points={[[dx(k) + 153, 304], [dx(k + 1) - 3, 304]]} tone="violet" active={i === 5 + k} />
          </g>
        ))}
        {DOTNET.map((f, k) => (
          <g key={f.f}>{box(dx(k), 276, 150, 56, f, dState(k), "violet")}</g>
        ))}
        <g className={cx(!back && "is-dim")}>
          <Arrow points={[[dx(1) + 75, 332], [dx(1) + 75, 352], [dx(0) + 75, 352], [dx(0) + 75, 336]]} tone="green" label=".NET decompiler: near-original C#" active={back} />
        </g>
      </Frame>
    );
  }
  const bw = 170;
  const ny = (k: number) => 40 + k * 76;
  const ty = 420;
  const dy = (k: number) => ty + 30 + k * 76;
  return (
    <Frame id="compile-pipeline" layout={L} w={WC} h={ty + 30 + 2 * 76 + 56 + 14} interactive controls={controls}>
      <Lane x={8} y={8} w={344} h={ty - 20} title="Native build (C)" />
      {NATIVE_TOOLS.map((t, k) => (
        <g key={t} className={cx(!back && i < k + 1 && "is-dim")}>
          <Arrow points={[[16 + bw / 2, ny(k) + 50], [16 + bw / 2, ny(k + 1) - 4]]} tone="violet" active={i === k + 1} />
          <Label x={16 + bw / 2 + 10} y={ny(k) + 63} size={13} tone="violet">
            {t}
          </Label>
        </g>
      ))}
      {NATIVE.map((f, k) => (
        <g key={f.f}>{box(16, ny(k), bw, 48, f, nState(k), "accent")}</g>
      ))}
      <g className={cx(!back && "is-dim")}>
        <Arrow points={[[16 + bw, ny(4) + 24], [212, ny(4) + 24], [212, ny(2) + 24], [16 + bw + 4, ny(2) + 24]]} tone="green" active={back} />
        <Lines x={222} y={ny(3) + 4} lines={["disassembler", "exact"]} size={13} tone="green" anchor="start" />
        <Arrow points={[[16 + bw, ny(4) + 36], [338, ny(4) + 36], [338, ny(0) + 24], [16 + bw + 4, ny(0) + 24]]} tone="amber" dashed active={back} />
        <Lines x={330} y={ny(1) + 10} lines={["decompiler", "guessed C"]} size={13} tone="amber" anchor="end" />
      </g>
      <Lane x={8} y={ty} w={344} h={2 * 76 + 56 + 26 + 4} title=".NET build (C#)" />
      {DOTNET_TOOLS.map((t, k) => (
        <g key={t} className={cx(!back && i < 5 + k && "is-dim")}>
          <Arrow points={[[16 + bw / 2, dy(k) + 50], [16 + bw / 2, dy(k + 1) - 4]]} tone="violet" active={i === 5 + k} />
          <Label x={16 + bw / 2 + 10} y={dy(k) + 63} size={13} tone="violet">
            {t === "CLR JIT, at run time" ? "CLR JIT" : t}
          </Label>
        </g>
      ))}
      {DOTNET.map((f, k) => (
        <g key={f.f}>{box(16, dy(k), bw, 48, f, dState(k), "violet")}</g>
      ))}
      <g className={cx(!back && "is-dim")}>
        <Arrow points={[[16 + bw, dy(1) + 24], [212, dy(1) + 24], [212, dy(0) + 24], [16 + bw + 4, dy(0) + 24]]} tone="green" active={back} />
        <Lines x={222} y={dy(0) + 50} lines={[".NET decompiler", "near-original C#"]} size={13} tone="green" anchor="start" />
      </g>
    </Frame>
  );
}

/* ================================================================== linking */

const LINKS = [
  {
    t: "Static linking",
    text: "your code + a copy of the CreateFileW code",
    imp: "no CreateFileW entry",
    dll: "",
    dllSub: "",
    badge: "imports show nothing",
    tone: "amber" as const,
  },
  {
    t: "Dynamic linking",
    text: "call dword ptr [IAT slot]",
    imp: "KERNEL32.dll: CreateFileW",
    dll: "KERNEL32.dll",
    dllSub: "the loader writes the real address into the IAT",
    badge: "imports show the API",
    tone: "green" as const,
  },
  {
    t: "Runtime linking",
    text: "calls LoadLibraryA, then GetProcAddress with the text CreateFileW",
    imp: "only LoadLibraryA and GetProcAddress",
    dll: "KERNEL32.dll",
    dllSub: "loaded and searched while the program runs",
    badge: "imports hide the API",
    tone: "red" as const,
  },
];

export function Linking({ compact }: P) {
  const L = useLayout(compact);
  const c = L.compact;
  if (!c) {
    return (
      <Frame id="linking" layout={L} w={W} h={360}>
        {LINKS.map((k, i) => {
          const x = 12 + i * 236;
          return (
            <g key={k.t}>
              <Lane x={x} y={12} w={224} h={336} title={k.t} />
              <Box x={x + 12} y={40} w={200} h={92} tone="violet" title=".text" sub={k.text} mono subMono={i === 1} subSize={13} />
              <Box x={x + 12} y={144} w={200} h={64} tone="teal" title="Import table" sub={k.imp} />
              {k.dll ? (
                <>
                  <Arrow points={i === 1 ? [[x + 112, 208], [x + 112, 228]] : [[x + 206, 132], [x + 206, 228]]} tone="accent" dashed={i === 2} />
                  <Box x={x + 12} y={232} w={200} h={70} tone="accent" title={k.dll} sub={k.dllSub} mono />
                </>
              ) : (
                <Lines x={x + 112} y={266} lines={["no DLL is needed:", "the code is already inside"]} size={13} muted />
              )}
              <Badge x={x + 112} y={324} text={k.badge} tone={k.tone} anchor="middle" />
            </g>
          );
        })}
      </Frame>
    );
  }
  return (
    <Frame id="linking" layout={L} w={WC} h={3 * 236 + 8}>
      {LINKS.map((k, i) => {
        const y = 8 + i * 236;
        return (
          <g key={k.t}>
            <Lane x={8} y={y} w={344} h={226} title={k.t} />
            <Box x={18} y={y + 30} w={158} h={92} tone="violet" title=".text" sub={k.text} mono subMono={i === 1} />
            <Box x={184} y={y + 30} w={158} h={92} tone="teal" title="Import table" sub={k.imp} />
            {k.dll ? (
              <Box x={18} y={y + 132} w={324} h={52} tone="accent" title={k.dll} sub={k.dllSub} mono />
            ) : (
              <Lines x={180} y={y + 158} lines={["no DLL is needed: the code is already inside"]} size={13} muted />
            )}
            <Badge x={180} y={y + 204} text={k.badge} tone={k.tone} anchor="middle" />
          </g>
        );
      })}
    </Frame>
  );
}

/* ================================================================== lab-network */

type NetMode = "nat" | "hostonly" | "internal" | "off";
const NET: Record<NetMode, { label: string; inet: boolean; host: boolean; svc: boolean; title: string; d: string; tone: "red" | "amber" | "green" }> = {
  nat: { label: "NAT or bridged", inet: true, host: true, svc: true, tone: "red", title: "NAT or bridged: never with a sample", d: "The VM can reach the real internet and your host. A sample could talk to its real server or spread. Use this only to install tools, before any sample is copied in." },
  hostonly: { label: "Host-only", inet: false, host: true, svc: true, tone: "amber", title: "Host-only: no internet, host still reachable", d: "Traffic stays between the VM, the services VM and the host. No internet, but the host is still one link away, so keep host shares and services off." },
  internal: { label: "Internal", inet: false, host: false, svc: true, tone: "green", title: "Internal segment: only the two VMs", d: "Only the analysis VM and the INetSim services VM can talk. The sample gets fake DNS and HTTP answers from 10.10.10.1. This is the usual analysis setting." },
  off: { label: "Disconnected", inet: false, host: false, svc: false, tone: "green", title: "Disconnected: the VM is alone", d: "No virtual network card is connected. FakeNet-NG runs inside the analysis VM and answers the sample's network calls locally." },
};

export function LabNetwork({ compact }: P) {
  const L = useLayout(compact);
  const c = L.compact;
  const [m, setM] = useState<NetMode>("internal");
  const n = NET[m];
  const link = (open: boolean, pts: [number, number][], at: [number, number], danger = false) => (
    <g>
      <Arrow points={pts} tone={open ? (danger ? "red" : "green") : "neutral"} dashed={!open} dim={!open} start end active={open} />
      {!open && <Cross x={at[0]} y={at[1]} />}
    </g>
  );
  const top = (
    <Segmented
      label="Network setting"
      value={m}
      onChange={setM}
      options={(Object.keys(NET) as NetMode[]).map((k) => ({ value: k, label: NET[k].label }))}
    />
  );
  const panel = <Explain title={n.title}>{n.d}</Explain>;
  if (!c) {
    return (
      <Frame id="lab-network" layout={L} w={W} h={360} interactive top={top} panel={panel}>
        <Lane x={12} y={12} w={530} h={336} title="Host computer" />
        <Lane x={28} y={40} w={498} h={210} title="Hypervisor virtual network" dashed />
        <Box x={48} y={100} w={200} h={120} tone="accent" active title="Analysis VM" sub="10.10.10.20, the sample runs here" subMono={false} />
        {m === "off" && <Badge x={148} y={200} text="FakeNet-NG inside" tone="teal" anchor="middle" />}
        <Box x={306} y={100} w={200} h={120} tone="teal" title="Services VM" sub="INetSim on 10.10.10.1: fake DNS, HTTP, SMTP" />
        <Box x={48} y={272} w={458} h={60} tone="plain" title="Host OS" sub="your files, accounts and home network" />
        <Box x={572} y={130} w={136} h={64} tone={n.inet ? "red" : "neutral"} title="Internet" sub="real servers" />
        {link(n.svc, [[248, 160], [306, 160]], [277, 160])}
        {link(n.host, [[148, 220], [148, 272]], [148, 252], m === "nat")}
        {link(n.inet, [[200, 100], [200, 78], [640, 78], [640, 130]], [560, 78], true)}
      </Frame>
    );
  }
  return (
    <Frame id="lab-network" layout={L} w={WC} h={372} interactive top={top} panel={panel}>
      <Box x={110} y={8} w={140} h={50} tone={n.inet ? "red" : "neutral"} title="Internet" />
      <Lane x={8} y={80} w={344} h={284} title="Host computer" />
      <Box x={24} y={116} w={312} h={84} tone="accent" active title="Analysis VM" sub="10.10.10.20, the sample runs here" />
      {m === "off" && <Badge x={180} y={186} text="FakeNet-NG inside" tone="teal" anchor="middle" />}
      <Box x={24} y={256} w={150} h={96} tone="teal" title="Services VM" sub="INetSim, 10.10.10.1" />
      <Box x={186} y={256} w={150} h={96} tone="plain" title="Host OS" sub="your files and network" />
      {link(n.inet, [[180, 58], [180, 116]], [180, 98], true)}
      {link(n.svc, [[98, 200], [98, 256]], [98, 228])}
      {link(n.host, [[262, 200], [262, 256]], [262, 228], m === "nat")}
    </Frame>
  );
}
