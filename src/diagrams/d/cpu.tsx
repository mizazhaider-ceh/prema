// CPU and assembly: stored program, memory hierarchy, registers, EFLAGS, fetch-decode-execute,
// control flow graphs and calling conventions.
import { useState } from "react";
import {
  Arrow,
  Badge,
  Box,
  Cell,
  Explain,
  ExplorePanel,
  Frame,
  Hot,
  Label,
  Lane,
  Lines,
  Move,
  Segmented,
  StepControls,
  W,
  WC,
  cx,
  hx,
  useExplore,
  useLayout,
  useSteps,
  type Pt,
  type Tone,
} from "../kit";
import { CodeList } from "./memory";

type P = { compact?: boolean };

/* ================================================================== von-neumann */

export function VonNeumann({ compact }: P) {
  const L = useLayout(compact);
  const c = L.compact;
  const mem = [
    { a: "0x00401000", b: "B8 05 00 00 00", m: "code: mov eax, 5", tone: "violet" as Tone },
    { a: "0x00401005", b: "83 C0 03", m: "code: add eax, 3", tone: "violet" as Tone },
    { a: "0x00403000", b: "64 00 00 00", m: "data: the number 100", tone: "teal" as Tone },
    { a: "0x00403004", b: "90", m: "nop as code, 144 as data", tone: "amber" as Tone },
  ];
  if (!c) {
    return (
      <Frame id="von-neumann" layout={L} w={W} h={340}>
        <Lane x={12} y={12} w={240} h={244} title="CPU" tone="violet" />
        <Box x={28} y={42} w={208} h={48} tone="plain" title="Control unit" sub="fetches and decodes" />
        <Box x={28} y={100} w={208} h={48} tone="plain" title="ALU" sub="add, sub, and, compare" />
        <Box x={28} y={158} w={208} h={86} tone="violet" />
        <Label x={40} y={174} size={13} weight={600}>
          Registers
        </Label>
        <Label x={40} y={198} size={13} mono>
          EIP
        </Label>
        <Label x={224} y={198} size={13} mono anchor="end" tone="accent">
          0x00401000
        </Label>
        <Label x={40} y={222} size={13} mono>
          EAX
        </Label>
        <Label x={224} y={222} size={13} mono anchor="end">
          0x00000005
        </Label>
        <rect className="dg-band" x={262} y={100} width={130} height={56} rx={6} />
        <Label x={327} y={92} size={13} anchor="middle" weight={600}>
          Bus
        </Label>
        <Arrow points={[[264, 116], [390, 116]]} tone="accent" label="address" />
        <Arrow points={[[264, 140], [390, 140]]} tone="teal" start label="data" />
        <Lane x={400} y={12} w={308} h={244} title="Memory: code and data together" tone="teal" />
        {mem.map((m, k) => (
          <g key={m.a}>
            <Label x={412} y={58 + k * 50} size={13} mono muted>
              {m.a}
            </Label>
            <Cell x={500} y={44 + k * 50} w={196} h={28} value={m.b} tone={m.tone} size={13} />
            <Label x={500} y={84 + k * 50} size={13} sub>
              {m.m}
            </Label>
          </g>
        ))}
        <Arrow points={[[236, 198], [250, 198], [250, 58], [406, 58]]} tone="accent" dashed label="EIP points here" labelPos={[326, 58]} />
        <Arrow points={[[327, 156], [327, 276]]} tone="neutral" start />
        <Box x={180} y={280} w={300} h={48} tone="plain" title="Input and output" sub="keyboard, disk, network card" />
      </Frame>
    );
  }
  return (
    <Frame id="von-neumann" layout={L} w={WC} h={530}>
      <Lane x={8} y={8} w={344} h={176} title="CPU" tone="violet" />
      <Box x={20} y={36} w={156} h={52} tone="plain" title="Control unit" sub="fetch, decode" />
      <Box x={184} y={36} w={156} h={52} tone="plain" title="ALU" sub="add, compare" />
      <Box x={20} y={98} w={320} h={74} tone="violet" />
      <Label x={32} y={114} size={13} weight={600}>
        Registers
      </Label>
      <Label x={32} y={136} size={13} mono>
        EIP
      </Label>
      <Label x={328} y={136} size={13} mono anchor="end" tone="accent">
        0x00401000
      </Label>
      <Label x={32} y={158} size={13} mono>
        EAX
      </Label>
      <Label x={328} y={158} size={13} mono anchor="end">
        0x00000005
      </Label>
      <Arrow points={[[150, 186], [150, 226]]} tone="accent" label="" />
      <Arrow points={[[210, 186], [210, 226]]} tone="teal" start />
      <Label x={140} y={206} size={13} anchor="end" tone="accent">
        address
      </Label>
      <Label x={222} y={206} size={13} tone="teal">
        data, the bus
      </Label>
      <Lane x={8} y={230} w={344} h={226} title="Memory: code and data" tone="teal" />
      {mem.map((m, k) => (
        <g key={m.a}>
          <Label x={20} y={272 + k * 46} size={13} mono muted>
            {m.a}
          </Label>
          <Cell x={120} y={258 + k * 46} w={220} h={28} value={m.b} tone={m.tone} size={13} />
          <Label x={120} y={296 + k * 46} size={13} sub>
            {m.m}
          </Label>
        </g>
      ))}
      <Box x={8} y={470} w={344} h={52} tone="plain" title="Input and output" sub="keyboard, disk, network card" />
    </Frame>
  );
}

/* ================================================================== memory-hierarchy */

const MH = [
  { n: "Registers", sz: "a few hundred bytes", t: "under 1 ns", tone: "violet" as Tone },
  { n: "L1 cache", sz: "32 to 64 KB per core", t: "about 1 ns", tone: "accent" as Tone },
  { n: "L2 cache", sz: "256 KB to 2 MB", t: "3 to 5 ns", tone: "accent" as Tone },
  { n: "L3 cache", sz: "8 to 64 MB, shared", t: "10 to 20 ns", tone: "teal" as Tone },
  { n: "RAM", sz: "8 to 64 GB", t: "60 to 100 ns", tone: "teal" as Tone },
  { n: "SSD", sz: "hundreds of GB", t: "tens of microseconds", tone: "neutral" as Tone },
];

export function MemoryHierarchy({ compact }: P) {
  const L = useLayout(compact);
  const c = L.compact;
  const rh = c ? 52 : 44;
  const g = 6;
  const y0 = 28;
  const h = y0 + MH.length * (rh + g) + 10;
  return (
    <Frame id="memory-hierarchy" layout={L} w={c ? WC : W} h={h}>
      <Label x={c ? 8 : 40} y={12} size={13} muted>
        {c ? "fastest and smallest at the top" : "fastest and smallest"}
      </Label>
      {!c && (
        <>
          <Label x={40} y={h - 8} size={13} muted>
            slowest and largest
          </Label>
          <Arrow points={[[20, y0 + 4], [20, h - 20]]} tone="neutral" start end={false} />
        </>
      )}
      {MH.map((m, k) => {
        const y = y0 + k * (rh + g);
        const w = c ? 344 : 340 + k * 62;
        const x = c ? 8 : (W - w) / 2 + 20;
        return (
          <g key={m.n}>
            <Box x={x} y={y} w={w} h={rh} tone={m.tone} />
            <Label x={x + 14} y={c ? y + 16 : y + rh / 2} size={14} weight={600}>
              {m.n}
            </Label>
            <Label x={c ? x + 14 : x + w - 14} y={c ? y + 36 : y + rh / 2} size={13} anchor={c ? "start" : "end"} sub>
              {c ? `${m.sz}` : `${m.sz}, ${m.t}`}
            </Label>
            {c && (
              <Label x={x + w - 12} y={y + 16} size={13} anchor="end" mono tone={m.tone === "neutral" ? undefined : m.tone}>
                {m.t}
              </Label>
            )}
          </g>
        );
      })}
    </Frame>
  );
}

/* ================================================================== registers */

const REGS: Record<string, { v: number; parts: boolean; x64: string; w16: string; hi?: string; lo?: string; role: string }> = {
  EAX: { v: 0x11223344, parts: true, x64: "RAX", w16: "AX", hi: "AH", lo: "AL", role: "accumulator: return values and arithmetic" },
  EBX: { v: 0x00403000, parts: true, x64: "RBX", w16: "BX", hi: "BH", lo: "BL", role: "base: often a pointer, kept across calls" },
  ECX: { v: 0x00000005, parts: true, x64: "RCX", w16: "CX", hi: "CH", lo: "CL", role: "counter: loops, rep, shift counts, this in C++" },
  EDX: { v: 0xaabbccdd, parts: true, x64: "RDX", w16: "DX", hi: "DH", lo: "DL", role: "data: high half of mul and div results" },
  ESI: { v: 0x0019ff10, parts: false, x64: "RSI", w16: "SI", role: "source index for string copies" },
  EDI: { v: 0x0019ff30, parts: false, x64: "RDI", w16: "DI", role: "destination index for string copies" },
  EBP: { v: 0x0019ff74, parts: false, x64: "RBP", w16: "BP", role: "frame pointer of the current function" },
  ESP: { v: 0x0019ff6c, parts: false, x64: "RSP", w16: "SP", role: "stack pointer, top of the stack" },
};

export function Registers({ compact }: P) {
  const L = useLayout(compact);
  const c = L.compact;
  const [r, setR] = useState("EAX");
  const ex = useExplore("e32");
  const R = REGS[r];
  const v = R.v >>> 0;
  const ax = v & 0xffff;
  const hiV = (v >>> 8) & 0xff;
  const loV = v & 0xff;
  const x0 = c ? 24 : 180;
  const x1 = c ? 344 : 700;
  const bit = (b: number) => x1 - ((b + 1) / 32) * (x1 - x0); // left edge of bit b
  const bw1 = (x1 - x0) / 32;
  const rows = c ? [36, 86, 136] : [30, 80, 130, 180];
  const items: Record<string, { title: string; body: string }> = {
    e64: { title: `${R.x64}: 64 bits, x64 only`, body: `In 64-bit code ${R.x64} holds 64 bits and ${r} is its low half. Writing ${r} in x64 code also clears the upper 32 bits.` },
    e32: { title: `${r} = ${hx(v)}`, body: `Bits 31 to 0. ${R.role}.` },
    e16: { title: `${R.w16} = ${hx(ax, 4)}`, body: `The low 16 bits of ${r}. Writing ${R.w16} leaves bits 31 to 16 unchanged.` },
    hi: { title: `${R.hi ?? ""} = ${hx(hiV, 2)}`, body: `Bits 15 to 8 of ${r}. Only EAX, EBX, ECX and EDX have a high byte part.` },
    lo: { title: `${R.lo ?? ""} = ${hx(loV, 2)}`, body: `Bits 7 to 0. Writing ${R.lo} changes only the lowest byte: mov al, 0FFh on EAX = ${hx(v)} gives ${hx((v & 0xffffff00) | 0xff)}.` },
  };
  const top = <Segmented label="Register" value={r} onChange={(x) => setR(x)} options={Object.keys(REGS).map((k) => ({ value: k, label: k }))} />;
  const bar = (id: string, y: number, from: number, to: number, name: string, val: string, tone: Tone) => (
    <Hot id={id} ex={ex} label={`${name} ${val}`} ring={{ x: bit(from - 1), y, w: bit(to) + bw1 - bit(from - 1) - 2, h: 38, r: 6 }}>
      <Box x={bit(from - 1)} y={y} w={bit(to) + bw1 - bit(from - 1) - 2} h={38} tone={tone} active={ex.active === id} />
      <Label x={(bit(from - 1) + bit(to) + bw1) / 2} y={y + 19} size={14} anchor="middle" mono weight={600}>
        {`${name} ${val}`}
      </Label>
    </Hot>
  );
  const ticks = [31, 15, 7, 0];
  const tickY = (R.parts ? rows[c ? 2 : 3] : rows[c ? 1 : 2]) + 54;
  return (
    <Frame id="registers" layout={L} w={c ? WC : W} h={tickY + 22} interactive top={top} panel={<ExplorePanel ex={ex} items={items} />}>
      {!c && (
        <Hot id="e64" ex={ex} label={`${R.x64}, 64 bits`} ring={{ x: 20, y: rows[0], w: 680, h: 38, r: 6 }}>
          <Box x={20} y={rows[0]} w={156} h={38} tone="neutral" dashed active={ex.active === "e64"} />
          <Label x={98} y={rows[0] + 19} size={13} anchor="middle" muted>
            bits 63-32, x64 only
          </Label>
          <Box x={x0} y={rows[0]} w={x1 - x0 - 2} h={38} tone="neutral" active={ex.active === "e64"} />
          <Label x={(x0 + x1) / 2} y={rows[0] + 19} size={14} anchor="middle" mono weight={600}>
            {`${R.x64}, low half = ${r}`}
          </Label>
        </Hot>
      )}
      {bar("e32", rows[c ? 0 : 1], 32, 0, r, hx(v), "accent")}
      {bar("e16", rows[c ? 1 : 2], 16, 0, R.w16, hx(ax, 4), "violet")}
      {R.parts && bar("hi", rows[c ? 2 : 3], 16, 8, R.hi!, hx(hiV, 2), "teal")}
      {R.parts && bar("lo", rows[c ? 2 : 3], 8, 0, R.lo!, hx(loV, 2), "amber")}
      {!R.parts && (
        <Label x={x0} y={(c ? rows[1] : rows[2]) + 58} size={13} muted>
          {`${r} has no 8-bit high and low parts in 32-bit code`}
        </Label>
      )}
      {ticks.map((t) => {
        const bw = (x1 - x0) / 32;
        const xc = bit(t) + bw / 2;
        return (
          <g key={t}>
            <line className="dg-tick" x1={xc} y1={tickY - 14} x2={xc} y2={tickY - 8} />
            <Label x={xc} y={tickY} size={13} anchor="middle" mono muted>
              {String(t)}
            </Label>
          </g>
        );
      })}
      {!c && (
        <Label x={20} y={tickY} size={13} muted>
          bit number
        </Label>
      )}
    </Frame>
  );
}

/* ================================================================== eflags */

const EF_BITS = [
  { b: 11, n: "OF" },
  { b: 10, n: "DF" },
  { b: 9, n: "IF" },
  { b: 8, n: "TF" },
  { b: 7, n: "SF" },
  { b: 6, n: "ZF" },
  { b: 5, n: "" },
  { b: 4, n: "AF" },
  { b: 3, n: "" },
  { b: 2, n: "PF" },
  { b: 1, n: "1" },
  { b: 0, n: "CF" },
];
const EF_OPS = {
  lt: { l: "cmp eax, 5 (EAX = 3)", set: ["CF", "AF", "SF"], res: "3 - 5 = 0xFFFFFFFE", j: "jb and jl jump (3 is below and less than 5). jz does not." },
  eq: { l: "cmp eax, 5 (EAX = 5)", set: ["ZF", "PF"], res: "5 - 5 = 0", j: "jz and je jump. jb and jl do not." },
  wrap: { l: "add al, 1 (AL = 0xFF)", set: ["CF", "PF", "AF", "ZF"], res: "0xFF + 1 = 0x00, carry out", j: "Unsigned overflow: CF = 1. Signed it is -1 + 1 = 0, which is fine, so OF = 0." },
  sov: { l: "add al, 1 (AL = 0x7F)", set: ["AF", "SF", "OF"], res: "0x7F + 1 = 0x80", j: "Signed overflow: 127 + 1 does not fit, the result reads as -128, so OF = 1. Unsigned 128 is fine, so CF = 0." },
  test: { l: "test eax, eax (EAX = 0)", set: ["ZF", "PF"], res: "0 AND 0 = 0", j: "test is AND without storing. ZF = 1 means EAX was zero, so jz jumps. CF and OF are always cleared." },
};
type EfK = keyof typeof EF_OPS;
const EF_NAMES: Record<string, string> = { CF: "carry", PF: "parity", AF: "adjust", ZF: "zero", SF: "sign", TF: "trap", IF: "interrupt", DF: "direction", OF: "overflow" };

export function Eflags({ compact }: P) {
  const L = useLayout(compact);
  const c = L.compact;
  const [k, setK] = useState<EfK>("lt");
  const op = EF_OPS[k];
  const isSet = (n: string) => n === "1" || n === "IF" || op.set.includes(n);
  const cw = c ? 26 : 54;
  const g = c ? 2 : 4;
  const x0 = c ? (WC - 12 * (cw + g)) / 2 : (W - 12 * (cw + g)) / 2;
  const top = (
    <Segmented label="Operation" value={k} onChange={setK} options={(Object.keys(EF_OPS) as EfK[]).map((x) => ({ value: x, label: c ? EF_OPS[x].l.split(" (")[0] : EF_OPS[x].l.split(" (")[0] + (x === "lt" ? ", 3" : x === "eq" ? ", 5" : x === "wrap" ? ", FF" : x === "sov" ? ", 7F" : "") }))} />
  );
  return (
    <Frame id="eflags" layout={L} w={c ? WC : W} h={c ? 170 : 176} interactive top={top} panel={<Explain title={`${op.l}: ${op.res}`}>{`Flags set: ${op.set.join(", ")}. ${op.j}`}</Explain>}>
      <Label x={x0} y={12} size={13} muted>
        EFLAGS, bits 11 to 0
      </Label>
      {EF_BITS.map((f, i) => {
        const x = x0 + i * (cw + g);
        const on = isSet(f.n);
        const changed = op.set.includes(f.n);
        return (
          <g key={f.b}>
            <Label x={x + cw / 2} y={36} size={13} anchor="middle" mono weight={600} muted={!f.n || f.n === "1"} tone={changed ? "amber" : undefined}>
              {f.n === "1" ? "" : f.n}
            </Label>
            <Cell x={x} y={50} w={cw} h={40} value={f.n === "" ? "0" : on ? "1" : "0"} tone={changed ? "amber" : f.n === "" || f.n === "1" || f.n === "IF" ? "neutral" : "accent"} solid={changed} dim={f.n === ""} size={c ? 14 : 16} weight={600} />
            <Label x={x + cw / 2} y={104} size={13} anchor="middle" mono muted>
              {String(f.b)}
            </Label>
          </g>
        );
      })}
      {!c ? (
        <Lines x={x0} y={140} lines={["CF: unsigned carry or borrow. ZF: the result was zero. SF: top bit of the result.", "OF: signed overflow. PF: even number of 1 bits in the low byte. Bit 1 is always 1."]} size={13} anchor="start" sub />
      ) : (
        <Lines x={8} y={140} lines={["amber: set by this operation", "bit 1 is always 1, IF is 1 in user mode"]} size={13} anchor="start" sub />
      )}
    </Frame>
  );
}
void EF_NAMES;

/* ================================================================== fetch-execute */

const FE_BYTES = ["B8", "05", "00", "00", "00", "83", "C0", "03", "89", "C3"];
const FE_INS = [
  { at: 0, len: 5, asm: "mov eax, 5", dec: "B8 = mov eax, imm32. The next 4 bytes are the immediate 0x00000005." },
  { at: 5, len: 3, asm: "add eax, 3", dec: "83 = group of ALU ops with an imm8. ModRM C0 picks add and EAX. 03 is the immediate." },
  { at: 8, len: 2, asm: "mov ebx, eax", dec: "89 = mov r/m32, r32. ModRM C3 means destination EBX, source EAX." },
];
const FE_PH = ["Fetch", "Decode", "Execute"];

export function FetchExecute({ compact }: P) {
  const L = useLayout(compact);
  const c = L.compact;
  const s = useSteps(9);
  const ins = Math.floor(s.i / 3);
  const ph = s.i % 3;
  const I = FE_INS[ins];
  const done = ph === 2 ? ins + 1 : ins;
  const eip = 0x00401000 + (ph === 2 ? I.at + I.len : I.at);
  const eax = done >= 2 ? 8 : done >= 1 ? 5 : 0;
  const ebx = done >= 3 ? 8 : 0;
  const text =
    ph === 0
      ? `The CPU reads the bytes at EIP = ${hx(0x00401000 + I.at)}.`
      : ph === 1
        ? `${I.dec} Length: ${I.len} bytes.`
        : `${I.asm} runs. EIP moves forward by ${I.len}, to ${hx(eip)}.${ins === 2 ? " EAX and EBX are both 8." : ""}`;
  const controls = (
    <StepControls s={s} title={`${FE_PH[ph]}: ${I.asm}`}>
      {text}
    </StepControls>
  );
  const cw = c ? 30 : 58;
  const g = c ? 2 : 4;
  const x0 = c ? (WC - 10 * (cw + g)) / 2 : 30;
  const bx = (n: number) => x0 + n * (cw + g);
  const by = 46;
  return (
    <Frame id="fetch-execute" layout={L} w={c ? WC : W} h={c ? 330 : 270} interactive controls={controls}>
      <Label x={x0} y={12} size={13} muted>
        memory from 0x00401000
      </Label>
      <Move dx={bx(ph === 2 ? Math.min(I.at + I.len, 9.99) : I.at) - bx(0)}>
        <Badge x={bx(0) + cw / 2} y={by - 14} text="EIP" tone="accent" anchor="middle" mono />
      </Move>
      {FE_BYTES.map((b, n) => {
        const inI = n >= I.at && n < I.at + I.len;
        return <Cell key={n} x={bx(n)} y={by} w={cw} h={40} value={b} tone={inI ? (ph === 0 ? "accent" : ph === 1 ? "violet" : "green") : n < I.at ? "neutral" : "neutral"} active={inI} dim={n < I.at} size={c ? 13 : 16} weight={600} />;
      })}
      {FE_INS.map((f) => (
        <g key={f.at}>
          <path className={cx("dg-bracket", f.at === I.at ? "t-violet" : "t-neutral")} d={`M ${bx(f.at)} ${by + 48} L ${bx(f.at)} ${by + 54} L ${bx(f.at + f.len - 1) + cw} ${by + 54} L ${bx(f.at + f.len - 1) + cw} ${by + 48}`} />
          <Label x={(bx(f.at) + bx(f.at + f.len - 1) + cw) / 2} y={by + 70} size={13} anchor="middle" mono tone={f.at === I.at ? "violet" : undefined} muted={f.at !== I.at}>
            {c ? `+${f.at}` : f.asm}
          </Label>
          {!c && (
            <Label x={(bx(f.at) + bx(f.at + f.len - 1) + cw) / 2} y={by + 90} size={13} anchor="middle" mono muted>
              {hx(0x00401000 + f.at)}
            </Label>
          )}
        </g>
      ))}
      {c && (
        <Lines x={x0} y={by + 98} lines={FE_INS.map((f) => `+${f.at}  ${f.asm}`)} size={13} anchor="start" mono sub lh={1.35} />
      )}
      {FE_PH.map((p, n) => {
        const x = c ? 8 + n * 116 : 30 + n * 132;
        const y = c ? 196 : 166;
        return (
          <g key={p}>
            <Box x={x} y={y} w={c ? 108 : 120} h={36} tone={n === ph ? "accent" : "plain"} solid={n === ph} title={p} titleSize={14} />
            {n < 2 && <Arrow points={[[x + (c ? 108 : 120) + 1, y + 18], [x + (c ? 116 : 132) - 1, y + 18]]} tone="neutral" headSize={7} />}
          </g>
        );
      })}
      {!c && <Arrow points={[[390, 184], [410, 184], [410, 230], [90, 230], [90, 206]]} tone="neutral" dashed label="repeat" labelPos={[250, 230]} />}
      {[
        { n: "EIP", v: hx(eip), ch: ph === 2 },
        { n: "EAX", v: hx(eax), ch: ph === 2 && ins < 2 },
        { n: "EBX", v: hx(ebx), ch: ph === 2 && ins === 2 },
      ].map((r, k) => {
        const x = c ? 8 + k * 116 : 460;
        const y = c ? 250 : 158 + k * 36;
        return (
          <g key={r.n}>
            <Box x={x} y={y} w={c ? 108 : 244} h={c ? 54 : 30} tone={r.ch ? "amber" : "plain"} active={r.ch} />
            <Label x={x + 10} y={c ? y + 16 : y + 15} size={13} mono weight={600}>
              {r.n}
            </Label>
            <Label x={c ? x + 10 : x + 234} y={c ? y + 38 : y + 15} size={13} anchor={c ? "start" : "end"} mono>
              {r.v}
            </Label>
          </g>
        );
      })}
    </Frame>
  );
}

/* ================================================================== cfg-if */

export function CfgIf({ compact }: P) {
  const L = useLayout(compact);
  const c = L.compact;
  const [inp, setInp] = useState<"7" | "5">("7");
  const s = useSteps(3);
  const ok = inp === "7";
  const path = ok ? ["A", "B", "D"] : ["A", "C", "D"];
  const cur = path[s.i];
  const texts = ok
    ? [
        "cmp eax, 7 computes EAX - 7 = 0, so ZF = 1. jnz jumps only when ZF = 0.",
        "jnz is not taken: execution falls through to the then block and prints MIH{ok}. Its jmp skips the else block.",
        "Both paths meet in the last block, which returns 0.",
      ]
    : [
        "cmp eax, 7 computes EAX - 7 = 5 - 7, not zero, so ZF = 0.",
        "jnz is taken: execution jumps to the else block and prints wrong.",
        "The else block falls through into the last block, which returns 0.",
      ];
  const top = (
    <Segmented
      label="Input in EAX"
      value={inp}
      onChange={(v) => {
        setInp(v);
        s.reset();
      }}
      options={[
        { value: "7", label: "7" },
        { value: "5", label: "5" },
      ]}
    />
  );
  const controls = (
    <StepControls s={s} title={`Block ${cur}`}>
      {texts[s.i]}
    </StepControls>
  );
  const B = c
    ? { A: [70, 8, 220, 64], B: [8, 132, 168, 84], C: [184, 132, 168, 64], D: [90, 284, 180, 60] }
    : { A: [235, 8, 250, 64], B: [40, 132, 280, 84], C: [420, 132, 260, 64], D: [235, 284, 250, 60] };
  const code: Record<string, string[]> = {
    A: ["cmp eax, 7", "jnz else_part"],
    B: ["push offset aOk", "call puts", "jmp end_if"],
    C: ["push offset aWrong", "call puts"],
    D: ["xor eax, eax", "ret"],
  };
  const titles: Record<string, string> = { A: "entry", B: "then: MIH{ok}", C: "else: wrong", D: "end_if" };
  const visited = (id: string) => path.indexOf(id) >= 0 && path.indexOf(id) <= s.i;
  const edge = (from: string, to: string) => {
    const a = path.indexOf(from);
    const b = path.indexOf(to);
    return a >= 0 && b === a + 1 && s.i >= b;
  };
  const bot = (k: string) => B[k as keyof typeof B][1] + B[k as keyof typeof B][3];
  const midX = (k: string) => B[k as keyof typeof B][0] + B[k as keyof typeof B][2] / 2;
  const ax0 = c ? 140 : 300;
  const ax1 = c ? 220 : 420;
  const edges: { f: string; t: string; pts: Pt[]; tone: Tone; label: string }[] = [
    { f: "A", t: "B", pts: [[ax0, bot("A")], [ax0, 100], [midX("B"), 100], [midX("B"), 132]], tone: "red", label: c ? "not taken" : "not taken (ZF = 1)" },
    { f: "A", t: "C", pts: [[ax1, bot("A")], [ax1, 100], [midX("C"), 100], [midX("C"), 132]], tone: "green", label: c ? "taken" : "taken (ZF = 0)" },
    { f: "B", t: "D", pts: [[midX("B"), bot("B")], [midX("B"), 252], [B.D[0] + 40, 252], [B.D[0] + 40, 284]], tone: "accent", label: "jmp" },
    { f: "C", t: "D", pts: [[midX("C"), bot("C")], [midX("C"), 252], [B.D[0] + B.D[2] - 40, 252], [B.D[0] + B.D[2] - 40, 284]], tone: "neutral", label: "" },
  ];
  return (
    <Frame
      id="cfg-if"
      layout={L}
      w={c ? WC : W}
      h={352}
      interactive
      top={top}
      controls={controls}
      legend={[
        { tone: "green", label: "taken", line: true },
        { tone: "red", label: "not taken", line: true },
        { tone: "accent", label: "unconditional", line: true },
      ]}
    >
      {edges.map((e) => (
        <Arrow key={e.f + e.t} points={e.pts} tone={e.tone} active={edge(e.f, e.t)} dim={!edge(e.f, e.t) && s.i > 0} label={e.label} labelAt={1} />
      ))}
      {(["A", "B", "C", "D"] as const).map((k) => {
        const [x, y, w, h] = B[k];
        const on = cur === k;
        return (
          <g key={k} className={cx("dg-fade", !visited(k) && s.i > 0 && "is-dim")}>
            <Box x={x} y={y} w={w} h={h} tone={on ? "accent" : visited(k) ? "violet" : "plain"} active={on} />
            <Label x={x + 10} y={y + 14} size={13} muted>
              {titles[k]}
            </Label>
            {code[k].map((l, n) => (
              <Label key={n} x={x + 10} y={y + 34 + n * 18} size={13} mono>
                {l}
              </Label>
            ))}
          </g>
        );
      })}
    </Frame>
  );
}

/* ================================================================== cfg-loop */

export function CfgLoop({ compact }: P) {
  const L = useLayout(compact);
  const c = L.compact;
  const s = useSteps(10);
  const i = s.i;
  const it = Math.min(Math.max(i, 0), 8); // iterations done
  const eax = 0xb5 >>> it;
  const pop = (v: number) => v.toString(2).split("").filter((ch) => ch === "1").length;
  const ecx = pop(0xb5 & ((1 << it) - 1));
  const where = i === 0 ? "entry" : i <= 8 ? "body" : "exit";
  const lastBit = i >= 1 && i <= 8 ? (0xb5 >>> (i - 1)) & 1 : 0;
  const texts =
    i === 0
      ? "The entry block sets EAX = 0xB5 (1011 0101 in binary) and ECX = 0."
      : i <= 8
        ? `Iteration ${i}: the low bit was ${lastBit}, so ECX ${lastBit ? "grows" : "stays"} to ${ecx}. shr moves EAX right to ${hx(eax, 2)}. ${eax ? "EAX is not 0, so jnz jumps back: the back edge." : "EAX is now 0, so ZF = 1 and jnz falls through."}`
        : "The exit block runs with ECX = 5: 0xB5 has five bits set. The back edge is what makes this a loop.";
  const controls = (
    <StepControls s={s} title={i === 0 ? "Entry" : i <= 8 ? `Loop body, iteration ${i}` : "Exit"}>
      {texts}
    </StepControls>
  );
  const bx = c ? 8 : 40;
  const bw = c ? 300 : 300;
  const Y = { entry: 8, body: 104, exit: 300 };
  const body = ["mov edx, eax", "and edx, 1", "add ecx, edx", "shr eax, 1", "jnz loop_top"];
  const block = (id: "entry" | "body" | "exit", lines: string[], title: string) => (
    <g>
      <Box x={bx} y={Y[id]} w={bw} h={30 + lines.length * 18} tone={where === id ? "accent" : "plain"} active={where === id} />
      <Label x={bx + 10} y={Y[id] + 14} size={13} muted>
        {title}
      </Label>
      {lines.map((l, n) => (
        <Label key={n} x={bx + 10} y={Y[id] + 34 + n * 18} size={13} mono>
          {l}
        </Label>
      ))}
    </g>
  );
  const bodyBot = Y.body + 30 + 5 * 18;
  const stX = c ? 8 : 400;
  const stY = c ? 370 : 40;
  const bits = (0xb5 >>> 0).toString(2).padStart(8, "0").split("");
  return (
    <Frame id="cfg-loop" layout={L} w={c ? WC : W} h={c ? stY + 150 : 370} interactive controls={controls}>
      {block("entry", ["mov eax, 0B5h", "xor ecx, ecx"], "entry")}
      {block("body", body, "loop_top: loop body")}
      {block("exit", ["mov ebx, ecx", "ret"], "exit")}
      <Arrow points={[[bx + 60, Y.entry + 66], [bx + 60, Y.body]]} tone="neutral" active={i === 1} />
      <Arrow points={[[bx + bw, bodyBot - 20], [bx + bw + 26, bodyBot - 20], [bx + bw + 26, Y.body + 20], [bx + bw + 4, Y.body + 20]]} tone="green" active={i >= 1 && i < 8} label={c ? "" : "back edge"} labelPos={[bx + bw + 26, Y.body + 70]} />
      <Arrow points={[[bx + 60, bodyBot], [bx + 60, Y.exit]]} tone="red" active={i >= 9} label="EAX = 0" />
      <Lane x={stX} y={stY} w={c ? 344 : 300} h={c ? 140 : 210} title={c ? "State" : "State after this step"} />
      <Label x={stX + 14} y={stY + 44} size={13} mono weight={600}>
        EAX
      </Label>
      {Array.from({ length: 8 }, (_, k) => {
        const val = (eax >>> (7 - k)) & 1;
        return <Cell key={k} x={stX + 60 + k * (c ? 34 : 28)} y={stY + 30} w={c ? 30 : 24} h={28} value={String(val)} tone={k === 7 && eax ? "amber" : "neutral"} size={13} dim={k < it} />;
      })}
      <Label x={stX + 14} y={stY + 84} size={13} mono weight={600}>
        ECX
      </Label>
      <Label x={stX + 60} y={stY + 84} size={16} mono weight={600} tone="accent">
        {String(ecx)}
      </Label>
      <Label x={stX + 14} y={stY + 118} size={13} sub>
        {`iterations: ${it} of 8, EAX = ${hx(eax, 2)}`}
      </Label>
      {!c && (
        <Lines x={stX + 14} y={stY + 168} lines={[`0xB5 = ${bits.join("")}`, "amber: the bit that and edx, 1 reads next"]} size={13} anchor="start" muted />
      )}
    </Frame>
  );
}

/* ================================================================== calling-convention */

const CC = {
  cdecl: {
    l: "cdecl",
    caller: ["push 3", "push 2", "call add", "add esp, 8"],
    callee: ["mov eax, [esp+4]", "add eax, [esp+8]", "ret"],
    stack: [
      { o: "[esp+8]", v: "3", n: "second argument" },
      { o: "[esp+4]", v: "2", n: "first argument" },
      { o: "[esp]", v: "0x00401019", n: "return address" },
    ],
    regs: [],
    clean: "The caller removes the arguments: add esp, 8. Normal for C functions and functions with a variable number of arguments, such as printf.",
    who: "caller cleans",
  },
  stdcall: {
    l: "stdcall",
    caller: ["push 3", "push 2", "call add", ""],
    callee: ["mov eax, [esp+4]", "add eax, [esp+8]", "ret 8"],
    stack: [
      { o: "[esp+8]", v: "3", n: "second argument" },
      { o: "[esp+4]", v: "2", n: "first argument" },
      { o: "[esp]", v: "0x00401019", n: "return address" },
    ],
    regs: [],
    clean: "The callee removes the arguments with ret 8. The Win32 API uses stdcall, so after call CreateFileW you see no add esp.",
    who: "callee cleans",
  },
  fastcall: {
    l: "fastcall",
    caller: ["mov edx, 3", "mov ecx, 2", "call add", ""],
    callee: ["lea eax, [ecx+edx]", "ret", ""],
    stack: [{ o: "[esp]", v: "0x00401019", n: "return address" }],
    regs: [
      { r: "ECX", v: "2", n: "first argument" },
      { r: "EDX", v: "3", n: "second argument" },
    ],
    clean: "The first two arguments travel in ECX and EDX. Any further ones are pushed, and the callee cleans them up.",
    who: "registers",
  },
  x64: {
    l: "Windows x64",
    caller: ["sub rsp, 28h", "mov edx, 3", "mov ecx, 2", "call add"],
    callee: ["lea eax, [rcx+rdx]", "ret", ""],
    stack: [
      { o: "[rsp+8]", v: "32 bytes", n: "shadow space for 4 args" },
      { o: "[rsp]", v: "return addr", n: "8 bytes" },
    ],
    regs: [
      { r: "RCX", v: "2", n: "first argument" },
      { r: "RDX", v: "3", n: "second argument" },
    ],
    clean: "One convention for everything: RCX, RDX, R8, R9, then the stack. The caller always reserves 32 bytes of shadow space and cleans up.",
    who: "caller cleans",
  },
};
type CcK = keyof typeof CC;

export function CallingConvention({ compact }: P) {
  const L = useLayout(compact);
  const c = L.compact;
  const [k, setK] = useState<CcK>("cdecl");
  const cc = CC[k];
  const top = <Segmented label="Convention" value={k} onChange={setK} options={(Object.keys(CC) as CcK[]).map((x) => ({ value: x, label: CC[x].l }))} />;
  const panel = (
    <Explain title={`${cc.l}: ${cc.who}, result in ${k === "x64" ? "RAX" : "EAX"}`}>{cc.clean}</Explain>
  );
  const rx = c ? 8 : 380;
  const ry = c ? 290 : 8;
  return (
    <Frame id="calling-convention" layout={L} w={c ? WC : W} h={c ? ry + 230 : 270} interactive top={top} panel={panel}>
      <CodeList x={c ? 8 : 16} y={8} w={c ? 344 : 340} lines={cc.caller} title="caller: add(2, 3)" active={cc.caller.findIndex((l) => l.startsWith("call"))} lh={26} />
      <CodeList x={c ? 8 : 16} y={c ? 160 : 150} w={c ? 344 : 340} lines={cc.callee} title="callee: add" tone="amber" active={cc.callee.findIndex((l) => l.startsWith("ret"))} lh={26} />
      <Label x={rx} y={ry + 14} size={13} weight={600}>
        At the callee's first instruction
      </Label>
      <Label x={rx} y={ry + 34} size={13} muted>
        {k === "x64" ? "stack, higher addresses at the top" : "stack, higher addresses at the top"}
      </Label>
      {cc.stack.map((r, n) => (
        <g key={r.o}>
          <Label x={rx + (c ? 64 : 70)} y={ry + 64 + n * 40} size={13} anchor="end" mono tone="accent">
            {r.o}
          </Label>
          <Cell x={rx + (c ? 72 : 80)} y={ry + 48 + n * 40} w={c ? 120 : 120} h={32} value={r.v} tone={r.n.includes("return") || r.v === "return addr" ? "red" : "teal"} size={13} />
          <Label x={rx + (c ? 200 : 210)} y={ry + 64 + n * 40} size={13} sub>
            {r.n}
          </Label>
        </g>
      ))}
      {cc.regs.map((r, n) => {
        const y = ry + 64 + cc.stack.length * 40 + 16 + n * 36;
        return (
          <g key={r.r}>
            <Label x={rx + (c ? 64 : 70)} y={y + 14} size={13} anchor="end" mono weight={600} tone="violet">
              {r.r}
            </Label>
            <Cell x={rx + (c ? 72 : 80)} y={y} w={120} h={28} value={r.v} tone="violet" size={13} />
            <Label x={rx + (c ? 200 : 210)} y={y + 14} size={13} sub>
              {r.n}
            </Label>
          </g>
        );
      })}
      <Badge x={rx} y={c ? ry + 214 : 254} text={cc.who} tone={cc.who === "callee cleans" ? "amber" : cc.who === "registers" ? "violet" : "green"} />
    </Frame>
  );
}
void Hot;
void ExplorePanel;
void useExplore;
