// Memory: pointer, array, stack frame, push and pop, heap, memory bugs.
import { useState } from "react";
import {
  Arrow,
  Badge,
  Box,
  Cell,
  Cross,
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
  le,
  useExplore,
  useLayout,
  useSteps,
  type Tone,
} from "../kit";

type P = { compact?: boolean };

/** A small code listing: one line per entry, the active one highlighted. */
export function CodeList({
  x,
  y,
  w,
  lines,
  active,
  lh = 26,
  size = 14,
  title,
  tone = "accent",
}: {
  x: number;
  y: number;
  w: number;
  lines: string[];
  active?: number;
  lh?: number;
  size?: number;
  title?: string;
  tone?: Tone;
}) {
  const top = title ? y + 28 : y + 8;
  return (
    <g>
      <rect className="dg-fill-soft" x={x} y={y} width={w} height={(title ? 36 : 16) + lines.length * lh} rx={8} />
      {title && (
        <Label x={x + 12} y={y + 16} size={13} muted>
          {title}
        </Label>
      )}
      {lines.map((l, i) => (
        <g key={i}>
          {active === i && <rect className={tone === "amber" ? "dg-hl-amber" : tone === "red" ? "dg-hl-red" : "dg-hl"} x={x + 4} y={top + i * lh} width={w - 8} height={lh - 2} rx={4} />}
          <Label x={x + 12} y={top + i * lh + (lh - 2) / 2} size={size} mono muted={active !== undefined && active !== i && l !== ""}>
            {l}
          </Label>
        </g>
      ))}
    </g>
  );
}

/* ================================================================== pointer */

const PTR_STEPS = [
  { c: 0, t: "Declare an int", d: "target gets 4 bytes on the stack at 0x0019FF2C. The value 42 is stored little-endian: 2A 00 00 00.", asm: ["mov dword ptr [ebp-4], 42"] },
  { c: 1, t: "Take its address", d: "&target is the number 0x0019FF2C. pointer_to_target stores that number in its own 4 bytes: 2C FF 19 00.", asm: ["lea eax, [ebp-4]", "mov [ebp-8], eax"] },
  { c: 2, t: "Write through the pointer", d: "*pointer_to_target = 99 follows the address and writes 99 into target. The pointer itself does not change.", asm: ["mov ecx, [ebp-8]", "mov dword ptr [ecx], 99"] },
  { c: 3, t: "Read through the pointer", d: "*pointer_to_target reads the int at the address. The brackets in mov eax, [ecx] are the dereference. EAX = 99.", asm: ["mov ecx, [ebp-8]", "mov eax, [ecx]"] },
];
const PTR_C = ["int target = 42;", "int *pointer_to_target = &target;", "*pointer_to_target = 99;", "int copy = *pointer_to_target;"];

export function Pointer({ compact }: P) {
  const L = useLayout(compact);
  const c = L.compact;
  const s = useSteps(PTR_STEPS.length);
  const i = s.i;
  const tv = i >= 2 ? 99 : 42;
  const rows = [
    { a: 0x0019ff24, name: "copy", v: i >= 3 ? "99" : "?", bytes: i >= 3 ? le(99) : "not set yet", on: i === 3, tone: "neutral" as Tone },
    { a: 0x0019ff28, name: "pointer_to_target", v: i >= 1 ? "0x0019FF2C" : "?", bytes: i >= 1 ? le(0x0019ff2c) : "not set yet", on: i === 1, tone: "accent" as Tone },
    { a: 0x0019ff2c, name: "target", v: String(tv), bytes: le(tv), on: i === 0 || i === 2, tone: "teal" as Tone },
  ];
  const ag = c ? 92 : 216; // address right edge
  const cx0 = c ? 100 : 226;
  const cw = c ? 94 : 140;
  const nx = c ? 222 : 406;
  const ry = (k: number) => 40 + k * 62;
  const rh = 42;
  const codeY = ry(3) + 6;
  const controls = (
    <StepControls s={s} title={PTR_STEPS[i].t}>
      {PTR_STEPS[i].d}
    </StepControls>
  );
  return (
    <Frame id="pointer" layout={L} w={c ? WC : W} h={c ? codeY + 4 * 24 + 44 + 3 * 22 + 30 : codeY + 150} interactive controls={controls}>
      <Label x={cx0} y={18} size={13} muted>
        stack memory, 4 bytes per row
      </Label>
      {rows.map((r, k) => (
        <g key={r.name} className={cx("dg-fade", r.v === "?" && "is-dim")}>
          <Label x={ag} y={ry(k) + rh / 2} size={13} anchor="end" mono muted>
            {hx(r.a)}
          </Label>
          <Cell x={cx0} y={ry(k)} w={cw} h={rh} value={r.v} tone={r.tone} active={r.on} size={c ? 14 : 15} weight={600} />
          <Label x={nx} y={ry(k) + 12} size={13} weight={600} mono>
            {r.name}
          </Label>
          <Label x={nx} y={ry(k) + 31} size={13} mono muted>
            {r.bytes}
          </Label>
        </g>
      ))}
      <g className={cx("dg-fade", i < 1 && "is-dim")} style={{ opacity: i < 1 ? 0 : undefined }}>
        <Arrow points={[[cx0 + cw, ry(1) + rh / 2], [cx0 + cw + 18, ry(1) + rh / 2], [cx0 + cw + 18, ry(2) + rh / 2], [cx0 + cw + 4, ry(2) + rh / 2]]} tone="accent" active={i >= 2} radius={8} />
      </g>
      {!c ? (
        <>
          <CodeList x={16} y={codeY} w={400} lines={PTR_C} active={PTR_STEPS[i].c} title="C" />
          <CodeList x={430} y={codeY} w={274} lines={[...PTR_STEPS[i].asm, ...(PTR_STEPS[i].asm.length < 2 ? [""] : [])]} title="assembly for this line" tone="amber" active={PTR_STEPS[i].asm.length - 1} />
          <Label x={430} y={codeY + 120} size={13} mono tone={i === 3 ? "amber" : undefined} muted={i !== 3}>
            {i === 3 ? "EAX = 0x00000063 (99)" : "target [ebp-4], pointer [ebp-8]"}
          </Label>
        </>
      ) : (
        <>
          <CodeList x={8} y={codeY} w={344} lines={PTR_C} active={PTR_STEPS[i].c} title="C" lh={24} size={13} />
          <CodeList x={8} y={codeY + 4 * 24 + 44} w={344} lines={[...PTR_STEPS[i].asm, ...(PTR_STEPS[i].asm.length < 2 ? [""] : [])]} title="assembly" tone="amber" lh={22} size={13} active={PTR_STEPS[i].asm.length - 1} />
        </>
      )}
    </Frame>
  );
}

/* ================================================================== array-memory */

const SCORES = [23, 38, 56, 69, 75];

export function ArrayMemory({ compact }: P) {
  const L = useLayout(compact);
  const c = L.compact;
  const [idx, setIdx] = useState("2");
  const k = Number(idx);
  const base = 0x0019ff10;
  const addr = base + k * 4;
  const out = k >= 5;
  const top = (
    <Segmented label="Index i" value={idx} onChange={setIdx} options={[0, 1, 2, 3, 4, 5].map((n) => ({ value: String(n), label: String(n) }))} />
  );
  const panel = (
    <Explain title={out ? `scores[5] is outside the array` : `scores[${k}] = ${SCORES[k]}`}>
      <code>{`${hx(base)} + ${k} * 4 = ${hx(addr)}`}</code>
      {out
        ? ". The address is valid memory, but it belongs to something else. C does not check: reading gives junk, writing corrupts a neighbour."
        : `. The bytes there are ${le(SCORES[k])}. In assembly: ECX = ${k}, mov eax, [ebx+ecx*4].`}
    </Explain>
  );
  if (!c) {
    const cw = 100;
    const x0 = 48;
    const xOf = (n: number) => x0 + n * (cw + 4);
    return (
      <Frame id="array-memory" layout={L} w={W} h={230} interactive top={top} panel={panel}>
        <Label x={x0} y={10} size={14} mono>
          {"int scores[5] = {23, 38, 56, 69, 75};"}
        </Label>
        <path className="dg-bracket t-teal" d={`M ${xOf(0)} 52 L ${xOf(0)} 44 L ${xOf(4) + cw} 44 L ${xOf(4) + cw} 52`} />
        <Label x={(xOf(0) + xOf(4) + cw) / 2} y={36} size={13} anchor="middle" tone="teal">
          20 bytes, one block
        </Label>
        {[0, 1, 2, 3, 4, 5].map((n) => (
          <g key={n}>
            <Label x={xOf(n) + cw / 2} y={66} size={13} anchor="middle" mono muted={n !== k}>
              {`scores[${n}]`}
            </Label>
            <Cell x={xOf(n)} y={80} w={cw} h={48} value={n < 5 ? String(SCORES[n]) : "?"} tone={n === 5 ? "red" : n === k ? "accent" : "teal"} solid={n === k && n < 5} active={n === k} dashed={n === 5} size={17} weight={600} />
            <Label x={xOf(n) + cw / 2} y={142} size={13} anchor="middle" mono muted={n !== k} tone={n === k ? "accent" : undefined}>
              {hx(base + n * 4)}
            </Label>
            <Label x={xOf(n) + cw / 2} y={160} size={13} anchor="middle" mono muted>
              {n < 5 ? le(SCORES[n]) : "not yours"}
            </Label>
          </g>
        ))}
        <Arrow points={[[xOf(0) + 10, 196], [xOf(k) + cw / 2, 196]]} tone={out ? "red" : "accent"} end={k > 0} label={`+ ${k} * 4 = ${k * 4} bytes`} />
        <circle className="dg-dot-mark t-accent" cx={xOf(0) + 10} cy={196} r={4} />
      </Frame>
    );
  }
  const ry = (n: number) => 40 + n * 44;
  return (
    <Frame id="array-memory" layout={L} w={WC} h={ry(6) + 8} interactive top={top} panel={panel}>
      <Label x={8} y={14} size={13} mono>
        {"int scores[5] = {23,38,56,69,75};"}
      </Label>
      {[0, 1, 2, 3, 4, 5].map((n) => (
        <g key={n}>
          <Label x={92} y={ry(n) + 18} size={13} anchor="end" mono muted={n !== k}>
            {`scores[${n}]`}
          </Label>
          <Cell x={100} y={ry(n)} w={110} h={36} value={n < 5 ? String(SCORES[n]) : "?"} tone={n === 5 ? "red" : n === k ? "accent" : "teal"} solid={n === k && n < 5} active={n === k} dashed={n === 5} size={15} weight={600} />
          <Label x={222} y={ry(n) + 18} size={13} mono muted={n !== k} tone={n === k ? "accent" : undefined}>
            {hx(base + n * 4)}
          </Label>
        </g>
      ))}
    </Frame>
  );
}

/* ================================================================== stack-frame */

const FRAME_ROWS = [
  { id: "arg", off: "[ebp+8]", a: 0x0019ff7c, name: "argument", v: "0x00000003", tone: "amber" as Tone, body: "The caller pushed the argument 3 before the call. Arguments are above EBP, at positive offsets: the first one is always [ebp+8]." },
  { id: "ret", off: "[ebp+4]", a: 0x0019ff78, name: "return address", v: "0x00401025", tone: "red" as Tone, body: "call pushed the address of the next instruction in the caller. ret pops it into EIP. If this slot is overwritten, ret jumps somewhere else." },
  { id: "sebp", off: "[ebp]", a: 0x0019ff74, name: "saved EBP", v: "0x0019FF94", tone: "violet" as Tone, body: "push ebp in the prologue saved the caller's frame pointer here. mov ebp, esp then made EBP point at this slot. leave restores it." },
  { id: "l1", off: "[ebp-4]", a: 0x0019ff70, name: "local: count", v: "0x0000002A", tone: "teal" as Tone, body: "sub esp, 8 made room for two locals. Locals are below EBP, at negative offsets. Their old contents are junk until the code writes them." },
  { id: "l2", off: "[ebp-8]", a: 0x0019ff6c, name: "local: flags", v: "0x00000000", tone: "teal" as Tone, body: "The lowest local. ESP points here, at the top of the stack. A push now would go to 0x0019FF68." },
];

export function StackFrame({ compact }: P) {
  const L = useLayout(compact);
  const c = L.compact;
  const ex = useExplore("ret");
  const items = Object.fromEntries(FRAME_ROWS.map((r) => [r.id, { title: `${r.off}  ${r.name}`, body: r.body }]));
  items.ebp = { title: "EBP = 0x0019FF74", body: "The frame pointer. It stays fixed while the function runs, so every argument and local has a constant offset from it." };
  items.esp = { title: "ESP = 0x0019FF6C", body: "The stack pointer. It moves with every push, pop and call. Inside the body it points at the lowest local." };
  const panel = <ExplorePanel ex={ex} items={items} />;
  const offR = c ? 62 : 96;
  const addrR = c ? 0 : 204;
  const bx = c ? 70 : 214;
  const bw = c ? 206 : 290;
  const ry = (k: number) => 52 + k * 52;
  const rh = 44;
  const regX = c ? 300 : 580;
  const h = ry(5) + 44;
  const reg = (id: "ebp" | "esp", row: number, label: string) => (
    <Hot id={id} ex={ex} label={label} ring={{ x: regX - 2, y: ry(row) + rh / 2 - 14, w: c ? 54 : 128, h: 28, r: 14 }}>
      <Arrow points={[[regX - 2, ry(row) + rh / 2], [bx + bw + 6, ry(row) + rh / 2]]} tone={id === "ebp" ? "violet" : "accent"} active={ex.active === id} />
      <Badge x={regX} y={ry(row) + rh / 2} text={c ? id.toUpperCase() : `${id.toUpperCase()} ${id === "ebp" ? "0x0019FF74" : "0x0019FF6C"}`} tone={id === "ebp" ? "violet" : "accent"} mono />
    </Hot>
  );
  return (
    <Frame id="stack-frame" layout={L} w={c ? WC : W} h={h} interactive panel={panel}>
      <Label x={bx} y={14} size={13} muted>
        higher addresses
      </Label>
      <rect className="dg-fill-soft" x={bx} y={26} width={bw} height={20} rx={4} />
      <Label x={bx + bw / 2} y={36} size={13} anchor="middle" muted>
        caller's frame
      </Label>
      {FRAME_ROWS.map((r, k) => (
        <Hot key={r.id} id={r.id} ex={ex} label={`${r.off}, ${r.name}, ${r.v}`} ring={{ x: bx, y: ry(k), w: bw, h: rh, r: 8 }}>
          <Label x={offR} y={ry(k) + rh / 2} size={13} anchor="end" mono tone={r.tone}>
            {r.off}
          </Label>
          {!c && (
            <Label x={addrR} y={ry(k) + rh / 2} size={13} anchor="end" mono muted>
              {hx(r.a)}
            </Label>
          )}
          <Box x={bx} y={ry(k)} w={bw} h={rh} tone={r.tone} active={ex.active === r.id} />
          <Label x={bx + 12} y={c ? ry(k) + 14 : ry(k) + rh / 2} size={14} weight={600}>
            {r.name}
          </Label>
          <Label x={c ? bx + 12 : bx + bw - 12} y={c ? ry(k) + 31 : ry(k) + rh / 2} size={13} anchor={c ? "start" : "end"} mono sub>
            {c ? `${r.v}  @${hx(r.a, 8, false).slice(4)}` : r.v}
          </Label>
        </Hot>
      ))}
      {reg("ebp", 2, "EBP register")}
      {reg("esp", 4, "ESP register")}
      <Label x={bx} y={ry(5) + 12} size={13} muted>
        {c ? "lower addresses, stack grows down" : "lower addresses: the stack grows down"}
      </Label>
    </Frame>
  );
}

/* ================================================================== push-pop */

const PP_CODE = ["push 0x11223344", "push 0xAABBCCDD", "pop eax", "pop ebx"];
const PP_STEPS = [
  { esp: 0x0019ff80, eax: "0x00000000", ebx: "0x00000000", t: "Start", d: "ESP = 0x0019FF80. ESP always points at the last value pushed, the top of the stack." },
  { esp: 0x0019ff7c, eax: "0x00000000", ebx: "0x00000000", t: "push 0x11223344", d: "push subtracts 4 from ESP, then writes the value at [ESP]. The bytes are 44 33 22 11, lowest byte first." },
  { esp: 0x0019ff78, eax: "0x00000000", ebx: "0x00000000", t: "push 0xAABBCCDD", d: "ESP goes down by 4 again, to 0x0019FF78, and DD CC BB AA is written there. The stack grows toward lower addresses." },
  { esp: 0x0019ff7c, eax: "0xAABBCCDD", ebx: "0x00000000", t: "pop eax", d: "pop reads [ESP] into EAX, then adds 4 to ESP. Last in, first out: EAX = 0xAABBCCDD. The bytes stay in memory." },
  { esp: 0x0019ff80, eax: "0xAABBCCDD", ebx: "0x11223344", t: "pop ebx", d: "EBX = 0x11223344 and ESP is back at 0x0019FF80. The old values are still there, until something overwrites them." },
];

export function PushPop({ compact }: P) {
  const L = useLayout(compact);
  const c = L.compact;
  const s = useSteps(PP_STEPS.length);
  const i = s.i;
  const st = PP_STEPS[i];
  const slots = [
    { a: 0x0019ff80, v: "caller data", live: true },
    { a: 0x0019ff7c, v: i >= 1 ? "44 33 22 11" : "", live: i >= 1 && i <= 3 },
    { a: 0x0019ff78, v: i >= 2 ? "DD CC BB AA" : "", live: i === 2 },
    { a: 0x0019ff74, v: "", live: false },
  ];
  const ry = (k: number) => (c ? 132 : 40) + k * 52;
  const rh = 44;
  const addrR = c ? 96 : 330;
  const cx0 = c ? 104 : 340;
  const cw = c ? 150 : 170;
  const espRow = (0x0019ff80 - st.esp) / 4;
  const regs = [
    { n: "ESP", v: hx(st.esp), ch: i > 0 },
    { n: "EAX", v: st.eax, ch: i === 3 },
    { n: "EBX", v: st.ebx, ch: i === 4 },
  ];
  const controls = (
    <StepControls s={s} title={st.t}>
      {st.d}
    </StepControls>
  );
  const h = c ? ry(4) + 70 : 260;
  return (
    <Frame id="push-pop" layout={L} w={c ? WC : W} h={h} interactive controls={controls}>
      {c ? (
        <g>
          {PP_CODE.map((l, k) => (
            <Cell key={l} x={8 + (k % 2) * 174} y={8 + Math.floor(k / 2) * 40} w={170} h={32} value={l} tone={i === k + 1 ? "accent" : "neutral"} active={i === k + 1} size={13} />
          ))}
        </g>
      ) : (
        <CodeList x={16} y={40} w={220} lines={PP_CODE} active={i - 1 >= 0 ? i - 1 : undefined} title="instructions" lh={30} />
      )}
      <Label x={cx0} y={ry(0) - 16} size={13} muted>
        higher addresses at the top
      </Label>
      {slots.map((sl, k) => (
        <g key={sl.a}>
          <Label x={addrR} y={ry(k) + rh / 2} size={13} anchor="end" mono muted>
            {hx(sl.a)}
          </Label>
          <Cell x={cx0} y={ry(k)} w={cw} h={rh} value={sl.v} tone={sl.live ? (k === 0 ? "neutral" : "teal") : "neutral"} dashed={!sl.live && sl.v !== ""} dim={!sl.live && sl.v !== ""} size={14} mono={k !== 0} active={espRow === k && k > 0} />
          {!sl.live && sl.v !== "" && (
            <Label x={cx0 + cw / 2} y={ry(k) + rh + 9} size={13} anchor="middle" muted>
              {c ? "" : ""}
            </Label>
          )}
        </g>
      ))}
      <Move dy={espRow * 52}>
        <Arrow points={[[cx0 + cw + 40, ry(0) + rh / 2], [cx0 + cw + 6, ry(0) + rh / 2]]} tone="accent" active />
        <Badge x={cx0 + cw + 42} y={ry(0) + rh / 2} text="ESP" tone="accent" mono />
      </Move>
      {regs.map((r, k) => {
        const x = c ? 8 + k * 116 : 612;
        const y = c ? ry(4) + 6 : 40 + k * 64;
        return (
          <g key={r.n}>
            <Box x={x} y={y} w={c ? 112 : 96} h={54} tone={r.ch ? "amber" : "plain"} active={r.ch && (k > 0 || i > 0)} />
            <Label x={x + 10} y={y + 16} size={13} weight={600} mono>
              {r.n}
            </Label>
            <Label x={x + 10} y={y + 37} size={13} mono sub>
              {r.v}
            </Label>
          </g>
        );
      })}
      {!c && (
        <Label x={612} y={240} size={13} muted>
          amber: changed
        </Label>
      )}
    </Frame>
  );
}

/* ================================================================== heap */

const HEAP_CODE = ["int value = 36;", "int *box = malloc(4);  *box = 36;", "int *list = calloc(4, 4);  /* fill 10..40 */", "list = realloc(list, 24);", "free(box); free(list); box = list = NULL;"];
const HEAP_STEPS = [
  { t: "A local on the stack", d: "value lives in main's stack frame. It disappears when main returns. box and list are pointers that do not point anywhere yet." },
  { t: "malloc", d: "malloc(4) gives a 4-byte heap block at 0x00A51E40. box stores that address. The block lives until free is called." },
  { t: "calloc", d: "calloc(4, 4) gives 16 zeroed bytes at 0x00A51E60. The code then fills them with 10, 20, 30 and 40." },
  { t: "realloc", d: "realloc(list, 24) needs more room, so it copies the data to a new block at 0x00A52F10 and frees the old one. list must take the new address." },
  { t: "free", d: "free releases both blocks to the heap manager. Setting the pointers to NULL stops later code from using freed memory." },
];

export function Heap({ compact }: P) {
  const L = useLayout(compact);
  const c = L.compact;
  const s = useSteps(HEAP_STEPS.length);
  const i = s.i;
  const freed = i === 4;
  const boxV = i === 0 ? "?" : freed ? "NULL" : "0x00A51E40";
  const listV = i < 2 ? "?" : freed ? "NULL" : i === 2 ? "0x00A51E60" : "0x00A52F10";
  const vars = [
    { n: "value", v: "36" },
    { n: "box", v: boxV },
    { n: "list", v: listV },
  ];
  const blocks = [
    { id: "A", a: "0x00A51E40", cells: ["36"], from: 1, show: i >= 1, freed: freed, label: "4 bytes" },
    { id: "B", a: "0x00A51E60", cells: ["10", "20", "30", "40"], from: 2, show: i >= 2, freed: i >= 3, label: i >= 3 ? "16 bytes, freed by realloc" : "16 bytes" },
    { id: "C", a: "0x00A52F10", cells: ["10", "20", "30", "40", "?", "?"], from: 2, show: i >= 3, freed: freed, label: "24 bytes" },
  ];
  const controls = (
    <StepControls s={s} title={HEAP_STEPS[i].t}>
      <code>{HEAP_CODE[i]}</code> {HEAP_STEPS[i].d}
    </StepControls>
  );
  // geometry
  const sx = c ? 16 : 28;
  const sw = c ? 328 : 210;
  const vy = (k: number) => (c ? 44 + k * 44 : 70 + k * 84);
  const vh = c ? 36 : 46;
  const hx0 = c ? 16 : 300;
  const by = (k: number) => (c ? 226 + k * 78 : 64 + k * 84);
  const cw = c ? 46 : 58;
  const blocksW = (b: number) => blocks[b].cells.length * (cw + 4) - 4;
  const target = (b: number) => (i === 0 ? -1 : b === 0 ? (i >= 1 && !freed ? 1 : -1) : b === 1 ? (i === 2 ? 2 : -1) : i === 3 ? 2 : -1);
  return (
    <Frame id="heap" layout={L} w={c ? WC : W} h={c ? by(3) + 4 : 330} interactive controls={controls}>
      <Lane x={c ? 8 : 12} y={c ? 8 : 12} w={c ? 344 : 242} h={c ? 168 : 306} title="Stack: main's frame" tone="teal" />
      <Lane x={c ? 8 : 280} y={c ? 188 : 12} w={c ? 344 : 428} h={c ? by(3) - 192 : 306} title="Heap" tone="violet" />
      {vars.map((v, k) => (
        <g key={v.n}>
          <Label x={sx} y={vy(k) - (c ? 0 : 14)} size={13} mono muted cls={c ? "dg-hidden" : undefined}>
            {c ? "" : k === 0 ? "int value" : `int *${v.n}`}
          </Label>
          <Cell x={c ? sx + 60 : sx} y={vy(k)} w={c ? 130 : sw - 30} h={vh} value={v.v} tone={k === 0 ? "teal" : v.v === "?" ? "neutral" : "accent"} dim={v.v === "?"} size={14} active={(k === 1 && i === 1) || (k === 2 && (i === 2 || i === 3))} />
          {c && (
            <Label x={sx} y={vy(k) + vh / 2} size={13} mono>
              {v.n}
            </Label>
          )}
        </g>
      ))}
      {blocks.map((b, k) => (
        <g key={b.id} className={cx("dg-fade", !b.show && "is-dim")} style={{ opacity: b.show ? undefined : 0 }}>
          <Label x={hx0} y={by(k) + 4} size={13} mono tone={b.freed ? undefined : "violet"} muted={b.freed}>
            {b.a}
          </Label>
          <Label x={hx0 + (c ? 300 : 392)} y={by(k) + 4} size={13} anchor="end" muted>
            {b.label}
          </Label>
          {b.cells.map((v, n) => (
            <Cell key={n} x={hx0 + n * (cw + 4)} y={by(k) + 18} w={cw} h={c ? 34 : 40} value={b.freed ? "" : v} tone={b.freed ? "neutral" : "violet"} dashed={b.freed} dim={b.freed} size={14} />
          ))}
        </g>
      ))}
      {[0, 1, 2].map((b) => {
        const from = target(b);
        if (from < 0) return null;
        const y0 = vy(from) + vh / 2;
        const y1 = by(b) + 18 + (c ? 17 : 20);
        const x0 = c ? sx + 190 : sx + sw - 30;
        const pts: [number, number][] = c
          ? [[x0, y0], [342 - b * 8, y0], [342 - b * 8, y1], [hx0 + blocksW(b) + 4, y1]]
          : [[x0, y0], [x0 + 22 + b * 8, y0], [x0 + 22 + b * 8, y1], [hx0 - 4, y1]];
        return <Arrow key={b} points={pts} tone="accent" active radius={8} />;
      })}
      {freed && !c && (
        <Label x={hx0} y={by(3) + 4} size={13} muted>
          freed blocks go back to the heap manager for reuse
        </Label>
      )}
    </Frame>
  );
}

/* ================================================================== memory-bugs */

function BugPanel({ x, y, w, h, title, tone, children, note }: { x: number; y: number; w: number; h: number; title: string; tone: Tone; children: React.ReactNode; note: string }) {
  return (
    <g>
      <Lane x={x} y={y} w={w} h={h} title={title} tone={tone} />
      {children}
      <Lines x={x + 14} y={y + h - 22} lines={[note]} size={13} anchor="start" sub />
    </g>
  );
}

export function MemoryBugs({ compact }: P) {
  const L = useLayout(compact);
  const c = L.compact;
  const pw = c ? 344 : 340;
  const ph = 180;
  const pos = (k: number) => (c ? { x: 8, y: 8 + k * (ph + 12) } : { x: 12 + (k % 2) * (pw + 16), y: 12 + Math.floor(k / 2) * (ph + 14) });
  const p = [0, 1, 2, 3].map(pos);
  return (
    <Frame id="memory-bugs" layout={L} w={c ? WC : W} h={c ? 4 * (ph + 12) + 4 : 2 * (ph + 14) + 10}>
      <BugPanel {...p[0]} w={pw} h={ph} title="Memory leak" tone="amber" note="No pointer is left, so it can never be freed.">
        <Cell x={p[0].x + 16} y={p[0].y + 48} w={110} h={36} value="p = NULL" size={13} tone="neutral" />
        <Arrow points={[[p[0].x + 126, p[0].y + 66], [p[0].x + 196, p[0].y + 66]]} dashed dim tone="neutral" />
        <Cross x={p[0].x + 160} y={p[0].y + 66} />
        <Cell x={p[0].x + 200} y={p[0].y + 48} w={124} h={64} value="16 bytes" mono={false} size={14} tone="amber" />
        <Label x={p[0].x + 262} y={p[0].y + 126} size={13} anchor="middle" muted>
          still allocated
        </Label>
      </BugPanel>
      <BugPanel {...p[1]} w={pw} h={ph} title="Double free" tone="red" note="The heap's bookkeeping is corrupted.">
        <Cell x={p[1].x + 190} y={p[1].y + 48} w={130} h={70} value="block p" mono={false} size={14} tone="red" dashed />
        <Badge x={p[1].x + 16} y={p[1].y + 60} text="free(p)" tone="neutral" mono />
        <Arrow points={[[p[1].x + 100, p[1].y + 60], [p[1].x + 188, p[1].y + 60]]} tone="neutral" />
        <Badge x={p[1].x + 16} y={p[1].y + 104} text="free(p) again" tone="red" mono />
        <Arrow points={[[p[1].x + 142, p[1].y + 104], [p[1].x + 188, p[1].y + 104]]} tone="red" active />
      </BugPanel>
      <BugPanel {...p[2]} w={pw} h={ph} title="Use after free" tone="red" note="Writes through p now change q's data.">
        <Cell x={p[2].x + 16} y={p[2].y + 44} w={120} h={34} value="p (stale)" mono={false} size={13} tone="red" dashed />
        <Cell x={p[2].x + 16} y={p[2].y + 94} w={120} h={34} value="q = malloc(16)" size={13} tone="accent" />
        <Cell x={p[2].x + 200} y={p[2].y + 52} w={124} h={70} value="reused block" mono={false} size={14} tone="violet" />
        <Arrow points={[[p[2].x + 136, p[2].y + 61], [p[2].x + 198, p[2].y + 72]]} tone="red" dashed />
        <Arrow points={[[p[2].x + 136, p[2].y + 111], [p[2].x + 198, p[2].y + 102]]} tone="accent" />
      </BugPanel>
      <BugPanel {...p[3]} w={pw} h={ph} title="Buffer overflow" tone="red" note="24 bytes written into a 16-byte buffer.">
        {["buf", "", "", "", "saved EBP", "return"].map((v, n) => {
          const cw = n < 4 ? 36 : 80;
          const x = p[3].x + 14 + (n < 4 ? n * 38 : 4 * 38 + (n - 4) * 82);
          return <Cell key={n} x={x} y={p[3].y + 66} w={cw} h={38} value={v} mono={false} size={13} tone={n < 4 ? "teal" : "red"} solid={false} active={n >= 4} />;
        })}
        <Arrow points={[[p[3].x + 14, p[3].y + 52], [p[3].x + 14 + 4 * 38 + 2 * 82 - 4, p[3].y + 52]]} tone="red" label="the copy keeps going" />
        <Label x={p[3].x + 14} y={p[3].y + 118} size={13} muted>
          16 bytes
        </Label>
        <Label x={p[3].x + 14 + 4 * 38} y={p[3].y + 118} size={13} tone="red">
          neighbours overwritten
        </Label>
      </BugPanel>
    </Frame>
  );
}
