// Dynamic analysis and debugging: Regshot diff, FakeNet-NG, software breakpoints, the exception chain,
// the debugger CPU view.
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
  useExplore,
  useLayout,
  useSteps,
  type Tone,
} from "../kit";

type P = { compact?: boolean };

/* ================================================================== regshot-diff */

const RS_ROWS: { g: string; id: string; t: string; tc: string; kind: "signal" | "noise" | "context"; body: string }[] = [
  { g: "Keys added: 1", id: "k1", t: "HKCU\\Software\\NotesSync", tc: "HKCU\\Software\\NotesSync", kind: "context", body: "A new key for the program's own settings. Not harmful by itself, but it names the program and gives you a key to search for." },
  { g: "Values added: 2", id: "v1", t: "HKCU\\...\\CurrentVersion\\Run\\NotesSync = ...\\nsync.exe", tc: "...\\Run\\NotesSync = nsync.exe", kind: "signal", body: "A value under the Run key starts nsync.exe at every logon. This is the persistence signal: report the full key, value name and data." },
  { g: "", id: "v2", t: "HKCU\\Software\\NotesSync\\InstallId = 7F3A0C19", tc: "...\\NotesSync\\InstallId", kind: "context", body: "A per-victim id. Often sent to the server in the first beacon, so look for the same value in the network capture." },
  { g: "Values modified: 1", id: "m1", t: "HKLM\\...\\Cryptography\\RNG\\Seed", tc: "...\\Cryptography\\RNG\\Seed", kind: "noise", body: "Windows changes this value all the time. It shows up in almost every diff. Learn the usual noise so you can ignore it quickly." },
  { g: "Files added: 2", id: "f1", t: "C:\\Users\\lab\\AppData\\Roaming\\nsync.exe", tc: "...\\AppData\\Roaming\\nsync.exe", kind: "signal", body: "A copy of the sample in the user's profile, the file the Run value points to. Hash it: it may be the same file or a second stage." },
  { g: "", id: "f2", t: "C:\\Users\\lab\\AppData\\Local\\Temp\\ns_tmp.log", tc: "...\\Temp\\ns_tmp.log", kind: "context", body: "A temporary file. Open it in a text editor in the VM: logs and configs often hold more indicators." },
];

export function RegshotDiff({ compact }: P) {
  const L = useLayout(compact);
  const c = L.compact;
  const ex = useExplore("v1");
  const items = Object.fromEntries(RS_ROWS.map((r) => [r.id, { title: `${r.kind === "signal" ? "Signal" : r.kind === "noise" ? "Noise" : "Context"}: ${r.tc}`, body: r.body }]));
  const tone = (k: string): Tone => (k === "signal" ? "red" : k === "noise" ? "neutral" : "accent");
  const topH = c ? 140 : 70;
  let y = topH + 18;
  const rows = RS_ROWS.map((r) => {
    if (r.g) y += 24;
    const p = { gy: y - 12, y };
    y += 38;
    return p;
  });
  const listX = c ? 8 : 16;
  const listW = c ? 344 : 688;
  return (
    <Frame id="regshot-diff" layout={L} w={c ? WC : W} h={y + 6} interactive panel={<ExplorePanel ex={ex} items={items} hint="Select a change to see whether it matters." />}>
      {c ? (
        <>
          <Box x={8} y={8} w={164} h={56} tone="plain" title="1st shot" sub="clean VM, before" />
          <Box x={188} y={8} w={164} h={56} tone="plain" title="2nd shot" sub="after the run" />
          <Arrow points={[[90, 64], [90, 86], [180, 86], [180, 96]]} tone="neutral" />
          <Arrow points={[[270, 64], [270, 86], [180, 86]]} tone="neutral" end={false} />
          <Box x={100} y={96} w={160} h={36} tone="accent" title="Compare" />
        </>
      ) : (
        <>
          <Box x={16} y={8} w={200} h={56} tone="plain" title="1st shot" sub="clean VM, before" />
          <Box x={236} y={8} w={200} h={56} tone="plain" title="2nd shot" sub="after the sample ran" />
          <Arrow points={[[436, 36], [496, 36]]} tone="neutral" />
          <Box x={500} y={8} w={204} h={56} tone="accent" title="Compare" sub="the net difference" />
        </>
      )}
      {RS_ROWS.map((r, k) => {
        const on = ex.active === r.id;
        return (
          <g key={r.id}>
            {r.g && (
              <Label x={listX} y={rows[k].gy} size={13} weight={600} sub>
                {r.g}
              </Label>
            )}
            <Hot id={r.id} ex={ex} label={`${r.tc}, ${r.kind}`} ring={{ x: listX, y: rows[k].y, w: listW, h: 32, r: 6 }}>
              <Box x={listX} y={rows[k].y} w={listW} h={32} tone={on ? tone(r.kind) : "plain"} active={on} r={6} />
              <Label x={listX + 10} y={rows[k].y + 16} size={13} mono muted={r.kind === "noise"}>
                {c ? r.tc : r.t}
              </Label>
              <Badge x={listX + listW - 8} y={rows[k].y + 16} text={r.kind} tone={tone(r.kind)} anchor="end" />
            </Hot>
          </g>
        );
      })}
    </Frame>
  );
}

/* ================================================================== fakenet */

const FN_STEPS = [
  { t: "DNS query", d: "The sample asks DNS for sync.notes.example, the name of its server.", on: ["sample"], msg: "DNS A? sync.notes.example" },
  { t: "The diverter catches it", d: "FakeNet-NG's diverter sees every outgoing packet and redirects it to a local listener, whatever address it was meant for.", on: ["div"], msg: "redirect to local :53" },
  { t: "Fake DNS answer", d: "The DNS listener answers with a fake address, 192.0.2.123. The sample believes its server exists.", on: ["dns"], msg: "A 192.0.2.123" },
  { t: "HTTP request", d: "The sample connects to 192.0.2.123 port 80 and sends GET /update?id=7F3A0C19. The diverter sends it to the HTTP listener.", on: ["sample", "div", "http"], msg: "GET /update?id=7F3A0C19" },
  { t: "Fake HTTP answer", d: "The HTTP listener returns a default file. Some samples now try the next step of their protocol, and you see that too.", on: ["http"], msg: "200 OK, default file" },
  { t: "Everything is logged", d: "FakeNet-NG logs each request with the process name and PID and writes a pcap file. Nothing left the VM.", on: ["log"], msg: "" },
];

export function FakeNet({ compact }: P) {
  const L = useLayout(compact);
  const c = L.compact;
  const s = useSteps(FN_STEPS.length);
  const st = FN_STEPS[s.i];
  const on = (k: string) => st.on.includes(k);
  const controls = (
    <StepControls s={s} title={st.t}>
      {st.d}
    </StepControls>
  );
  const G = c
    ? { sample: [24, 40, 312, 56], div: [24, 136, 312, 56], dns: [24, 232, 150, 64], http: [186, 232, 150, 64], log: [24, 330, 312, 56], inet: [100, 432, 160, 44] }
    : { sample: [28, 44, 170, 76], div: [238, 44, 150, 76], dns: [428, 36, 124, 54], http: [428, 104, 124, 54], log: [238, 196, 314, 56], inet: [592, 64, 116, 56] };
  const b = (k: keyof typeof G) => G[k];
  const back = s.i === 2 || s.i === 4;
  const listener = s.i === 2 ? "dns" : "http";
  return (
    <Frame id="fakenet" layout={L} w={c ? WC : W} h={c ? 486 : 280} interactive controls={controls}>
      <Lane x={c ? 8 : 12} y={c ? 8 : 12} w={c ? 344 : 556} h={c ? 396 : 256} title="Analysis VM, no real network" tone="teal" />
      <Box x={b("sample")[0]} y={b("sample")[1]} w={b("sample")[2]} h={b("sample")[3]} tone="violet" active={on("sample")} title="notes_sync.exe" sub="the sample" mono />
      <Box x={b("div")[0]} y={b("div")[1]} w={b("div")[2]} h={b("div")[3]} tone="accent" active={on("div")} title="Diverter" sub="catches all traffic" />
      <Box x={b("dns")[0]} y={b("dns")[1]} w={b("dns")[2]} h={b("dns")[3]} tone="green" active={on("dns")} title="DNS :53" sub="fake answers" />
      <Box x={b("http")[0]} y={b("http")[1]} w={b("http")[2]} h={b("http")[3]} tone="green" active={on("http")} title="HTTP :80" sub="default files" />
      <Box x={b("log")[0]} y={b("log")[1]} w={b("log")[2]} h={b("log")[3]} tone="amber" active={on("log")} title="Log and pcap" sub="process, PID, every request" />
      <Box x={b("inet")[0]} y={b("inet")[1]} w={b("inet")[2]} h={b("inet")[3]} tone="neutral" dim title="Internet" />
      {!c ? (
        <>
          <Arrow points={[[198, 82], [238, 82]]} tone="accent" active={s.i === 0 || s.i === 3} start={back} end={!back} />
          <Arrow points={[[388, 64], [428, 64]]} tone="green" active={s.i === 1 || s.i === 2} start={s.i === 2} end={s.i !== 2} />
          <Arrow points={[[388, 110], [408, 110], [408, 131], [428, 131]]} tone="green" active={s.i === 3 || s.i === 4} start={s.i === 4} end={s.i !== 4} />
          <Arrow points={[[490, 158], [490, 196]]} tone="amber" active={s.i === 5} dashed />
          <Arrow points={[[313, 120], [313, 196]]} tone="amber" active={s.i === 5} dashed />
          <Arrow points={[[313, 44], [313, 24], [650, 24], [650, 64]]} tone="neutral" dashed dim />
          <Cross x={580} y={24} />
          {st.msg && <Badge x={28} y={150} text={st.msg} tone={back ? "green" : "violet"} mono />}
        </>
      ) : (
        <>
          <Arrow points={[[300, 96], [300, 136]]} tone="accent" active={s.i === 0 || s.i === 3} start={back} end={!back} />
          <Arrow points={[[99, 192], [99, 232]]} tone="green" active={s.i === 1 || s.i === 2} start={s.i === 2} end={s.i !== 2} />
          <Arrow points={[[261, 192], [261, 232]]} tone="green" active={s.i === 3 || s.i === 4} start={s.i === 4} end={s.i !== 4} />
          <Arrow points={[[180, 296], [180, 330]]} tone="amber" active={s.i === 5} dashed />
          <Arrow points={[[180, 386], [180, 432]]} tone="neutral" dashed dim />
          <Cross x={180} y={414} />
          {st.msg && <Badge x={24} y={116} text={st.msg} tone={back ? "green" : "violet"} mono anchor="start" />}
        </>
      )}
    </Frame>
  );
}

/* ================================================================== breakpoint-int3 */

const BP_STEPS = [
  { t: "The original code", b0: "83", eip: 0, saved: "", tf: 0, d: "cmp eax, 1 at 0x00D11040 is the three bytes 83 F8 01. The next instruction, jz, starts at 0x00D11043." },
  { t: "Set the breakpoint", b0: "CC", eip: 0, saved: "83", tf: 0, d: "The debugger saves the first byte, 83, and writes CC there. CC is INT3, a one-byte instruction that raises a breakpoint exception." },
  { t: "The breakpoint hits", b0: "CC", eip: 1, saved: "83", tf: 0, d: "The CPU runs CC and raises EXCEPTION_BREAKPOINT (0x80000003). The debugger gets control. EIP is already one byte past, at 0x00D11041." },
  { t: "Restore the byte", b0: "83", eip: 0, saved: "83", tf: 0, d: "To show the real code and continue, the debugger writes 83 back and sets EIP back to 0x00D11040. Its view never shows the CC." },
  { t: "Single step", b0: "83", eip: 3, saved: "83", tf: 1, d: "The debugger sets the trap flag (TF) and lets the CPU run exactly one instruction: the real cmp eax, 1. A single-step exception follows." },
  { t: "Re-arm and continue", b0: "CC", eip: 3, saved: "83", tf: 0, d: "The debugger writes CC again so the breakpoint fires next time, clears TF and lets the program run. A checksum over the code would see the CC." },
];

export function BreakpointInt3({ compact }: P) {
  const L = useLayout(compact);
  const c = L.compact;
  const s = useSteps(BP_STEPS.length);
  const st = BP_STEPS[s.i];
  const controls = (
    <StepControls s={s} title={st.t}>
      {st.d}
    </StepControls>
  );
  const bytes = [st.b0, "F8", "01", "74", "05"];
  const cw = c ? 56 : 72;
  const g = c ? 6 : 8;
  const x0 = c ? 12 : 40;
  const bx = (n: number) => x0 + n * (cw + g);
  const by = 62;
  const eipAddr = (0x00d11040 + st.eip).toString(16).toUpperCase().padStart(8, "0");
  return (
    <Frame id="breakpoint-int3" layout={L} w={c ? WC : W} h={c ? 340 : 250} interactive controls={controls}>
      <Label x={x0} y={14} size={13} muted>
        memory at 0x00D11040
      </Label>
      <Move dx={bx(st.eip) - bx(0)}>
        <Badge x={bx(0) + cw / 2} y={by - 18} text="EIP" tone="accent" anchor="middle" mono />
      </Move>
      {bytes.map((v, n) => (
        <g key={n}>
          <Cell x={bx(n)} y={by} w={cw} h={44} value={v} tone={n === 0 && v === "CC" ? "red" : n < 3 ? "violet" : "neutral"} solid={n === 0 && v === "CC"} active={n === 0 && s.i > 0} size={18} weight={600} />
          <Label x={bx(n) + cw / 2} y={by + 58} size={13} anchor="middle" mono muted>
            {`+${n}`}
          </Label>
        </g>
      ))}
      <Label x={(bx(0) + bx(2) + cw) / 2} y={by + 80} size={13} anchor="middle" mono tone="violet">
        cmp eax, 1
      </Label>
      <Label x={(bx(3) + bx(4) + cw) / 2} y={by + 80} size={13} anchor="middle" mono muted>
        jz short
      </Label>
      {(() => {
        const px = c ? 12 : 470;
        const py = c ? 190 : 20;
        const pw = c ? 336 : 234;
        return (
          <g>
            <Lane x={px} y={py} w={pw} h={c ? 140 : 210} title="Debugger state" tone="accent" />
            <Label x={px + 14} y={py + 44} size={13}>
              saved byte
            </Label>
            <Label x={px + pw - 14} y={py + 44} size={14} anchor="end" mono weight={600} tone={st.saved ? "amber" : undefined} muted={!st.saved}>
              {st.saved || "none"}
            </Label>
            <Label x={px + 14} y={py + 72} size={13}>
              EIP
            </Label>
            <Label x={px + pw - 14} y={py + 72} size={14} anchor="end" mono weight={600}>
              {`0x${eipAddr}`}
            </Label>
            <Label x={px + 14} y={py + 100} size={13}>
              trap flag (TF)
            </Label>
            <Label x={px + pw - 14} y={py + 100} size={14} anchor="end" mono weight={600} tone={st.tf ? "amber" : undefined}>
              {String(st.tf)}
            </Label>
            <Label x={px + 14} y={py + 128} size={13}>
              program
            </Label>
            <Label x={px + pw - 14} y={py + 128} size={13} anchor="end" tone={s.i === 2 || s.i === 3 ? "red" : "green"}>
              {s.i === 2 || s.i === 3 ? "paused" : s.i === 0 ? "not started" : "running"}
            </Label>
            {!c && (
              <Lines x={px + 14} y={py + 176} lines={["The debugger's view shows 83,", "the memory holds CC."]} size={13} anchor="start" muted />
            )}
          </g>
        );
      })()}
    </Frame>
  );
}

/* ================================================================== exception-chain */

const EC = [
  { id: "raise", t: "Exception", s: "0xC0000005", tone: "red" as Tone },
  { id: "dbg1", t: "Debugger, first chance", s: "sees it first", tone: "accent" as Tone },
  { id: "veh", t: "Vectored handlers", s: "program-wide", tone: "violet" as Tone },
  { id: "seh", t: "SEH frames", s: "__try / __except", tone: "violet" as Tone },
  { id: "uef", t: "Unhandled filter", s: "top-level filter", tone: "violet" as Tone },
  { id: "dbg2", t: "Debugger, second chance", s: "last look", tone: "accent" as Tone },
  { id: "wer", t: "Windows Error Reporting", s: "process ends", tone: "red" as Tone },
];
const EC_TEXT: Record<string, string> = {
  raise: "mov eax, [0] reads address 0, which is never mapped. The CPU raises an access violation, code 0xC0000005, and the kernel starts the dispatch.",
  dbg1: "An attached debugger is told first. It can stop here, or pass the exception on to the program. Passing it on is normal for exceptions the program expects.",
  veh: "Vectored handlers registered by the program run next, in order. Malware uses them as a hidden control flow trick.",
  seh: "The SEH chain on the stack, starting at fs:[0], is walked from the innermost frame. A __try / __except block can handle the exception here.",
  uef: "If no frame handled it, the top-level filter runs. Anti-debugging code uses it, because it does not run when a debugger is attached.",
  dbg2: "Nothing handled it. The debugger gets a second chance: this is a real crash.",
  wer: "Without a debugger fix, Windows Error Reporting shows the crash and the process ends.",
};

export function ExceptionChain({ compact }: P) {
  const L = useLayout(compact);
  const c = L.compact;
  const [mode, setMode] = useState<"yes" | "no">("no");
  const order = mode === "yes" ? ["raise", "dbg1", "veh", "seh"] : EC.map((e) => e.id);
  const s = useSteps(order.length + (mode === "yes" ? 1 : 0));
  const done = mode === "yes" && s.i === order.length;
  const cur = done ? "seh" : order[s.i];
  const reached = (id: string) => order.indexOf(id) >= 0 && order.indexOf(id) <= (done ? order.length - 1 : s.i);
  const top = (
    <Segmented
      label="Does the program handle it?"
      value={mode}
      onChange={(v) => {
        setMode(v);
        s.reset();
      }}
      options={[
        { value: "yes", label: "Yes, in a __try block" },
        { value: "no", label: "No" },
      ]}
    />
  );
  const controls = (
    <StepControls s={s} title={done ? "Handled" : EC.find((e) => e.id === cur)!.t}>
      {done ? "The __except block handles it and execution continues after it. A debugger that passed the first chance sees nothing more." : EC_TEXT[cur]}
    </StepControls>
  );
  const n = EC.length;
  const bw = c ? 300 : (W - 16 - (n - 1) * 12) / n;
  const bh = c ? 44 : 104;
  const pos = (k: number) => (c ? { x: 8, y: 8 + k * (bh + 14) } : { x: 8 + k * (bw + 12), y: 28 });
  return (
    <Frame id="exception-chain" layout={L} w={c ? WC : W} h={c ? 8 + n * (bh + 14) + 20 : 196} interactive top={top} controls={controls}>
      {EC.map((e, k) => {
        const p = pos(k);
        const on = cur === e.id;
        const r = reached(e.id);
        const handled = done && e.id === "seh";
        return (
          <g key={e.id} className={cx("dg-fade", !r && "is-dim")}>
            {k > 0 && <Arrow points={c ? [[p.x + 40, p.y - 14], [p.x + 40, p.y]] : [[p.x - 12, p.y + bh / 2], [p.x, p.y + bh / 2]]} tone={r ? "accent" : "neutral"} headSize={7} />}
            <Box x={p.x} y={p.y} w={bw} h={bh} tone={handled ? "green" : e.tone} active={on} solid={on && !c} title={e.t} sub={c ? undefined : e.s} titleSize={13} subSize={13} align={c ? "start" : "middle"} />
          </g>
        );
      })}
      {!c && (
        <Label x={8} y={160} size={13} muted>
          {mode === "yes" ? "The chain stops at the first handler that returns EXCEPTION_EXECUTE_HANDLER." : "Each stage can handle the exception, or pass it on to the next."}
        </Label>
      )}
      {done && <Badge x={c ? 316 : pos(3).x + bw / 2} y={c ? pos(3).y + bh / 2 : 148} text="handled" tone="green" anchor={c ? "end" : "middle"} />}
    </Frame>
  );
}

/* ================================================================== debugger-panes */

const PANES: Record<string, { title: string; body: string }> = {
  dis: { title: "Disassembly", body: "What will run. The highlighted line is at EIP, the next instruction to execute. Arrows on the left show where jumps go. Breakpoints are marked in red." },
  reg: { title: "Registers and flags", body: "The CPU state right now. Values that changed in the last step are highlighted. Double click a flag such as ZF to flip a branch decision." },
  dump: { title: "Dump", body: "Raw memory in address order, with hex on the left and text on the right. 4D 49 48 7B is MIH{ in ASCII. A DWORD 0x7B48494D reads backwards here, because x86 is little-endian." },
  stack: { title: "Stack", body: "One DWORD per line, ESP at the top. Return addresses are labelled with the function they return into, which makes this the fastest way to see who called whom." },
  cmd: { title: "Command bar and status", body: "Type commands such as bp CreateFileW or go to an address. The status bar says Paused or Running and why the program stopped." },
  title: { title: "Title bar", body: "Names the module whose code is shown. If it says ntdll.dll or kernelbase.dll, you are inside a system DLL, not the sample: run to user code first." },
};

export function DebuggerPanes({ compact }: P) {
  const L = useLayout(compact);
  const c = L.compact;
  const ex = useExplore("dis");
  const pane = (id: string, x: number, y: number, w: number, h: number, label: string, children: React.ReactNode) => (
    <Hot id={id} ex={ex} label={label || PANES[id].title} ring={{ x, y, w, h, r: 6 }}>
      <Box x={x} y={y} w={w} h={h} tone={ex.active === id ? "accent" : "plain"} active={ex.active === id} r={6} />
      <Label x={x + 10} y={y + 14} size={13} weight={600} muted>
        {label}
      </Label>
      {children}
    </Hot>
  );
  const dis = ["00401040  push ebp", "00401041  mov ebp, esp", "00401043  cmp eax, 1", "00401046  jz 0040104F", "00401048  call 00401120"];
  const regs = [
    ["EAX", "00000001"],
    ["EBX", "00403000"],
    ["ESP", "0019FF6C"],
    ["EBP", "0019FF74"],
    ["EIP", "00401043"],
  ];
  const stack = [
    ["0019FF6C", "00000003"],
    ["0019FF70", "00401025", "return to main"],
    ["0019FF74", "0019FF94"],
  ];
  if (!c) {
    return (
      <Frame id="debugger-panes" layout={L} w={W} h={392} interactive panel={<ExplorePanel ex={ex} items={PANES} />}>
        {pane("title", 8, 8, 704, 30, "", <Label x={360} y={23} size={13} anchor="middle" mono>{"debugger  |  module: notes_sync.exe  |  thread 1"}</Label>)}
        {pane("dis", 8, 46, 440, 170, "Disassembly", (
          <g>
            {dis.map((l, k) => (
              <g key={l}>
                {k === 2 && <rect className="dg-hl" x={14} y={60 + 22 + k * 24 - 11} width={428} height={22} rx={3} />}
                <Label x={34} y={60 + 22 + k * 24} size={13} mono muted={k !== 2}>
                  {l}
                </Label>
              </g>
            ))}
            <Arrow points={[[28, 60 + 22 + 3 * 24], [20, 60 + 22 + 3 * 24], [20, 60 + 22 + 5 * 24 - 6], [28, 60 + 22 + 5 * 24 - 6]]} tone="green" headSize={6} radius={4} />
          </g>
        ))}
        {pane("reg", 456, 46, 256, 170, "Registers", (
          <g>
            {regs.map(([r, v], k) => (
              <g key={r}>
                <Label x={470} y={82 + k * 22} size={13} mono weight={600}>
                  {r}
                </Label>
                <Label x={600} y={82 + k * 22} size={13} mono anchor="end" tone={r === "EIP" ? "accent" : r === "EAX" ? "amber" : undefined}>
                  {v}
                </Label>
              </g>
            ))}
            <Label x={620} y={82} size={13} mono>
              ZF 1
            </Label>
            <Label x={620} y={104} size={13} mono>
              CF 0
            </Label>
            <Label x={620} y={126} size={13} mono>
              SF 0
            </Label>
          </g>
        ))}
        {pane("dump", 8, 224, 440, 124, "Dump", (
          <g>
            <Label x={18} y={262} size={13} mono muted>
              00403000
            </Label>
            <Label x={104} y={262} size={13} mono>
              4D 49 48 7B 6F 6B 7D 00
            </Label>
            <Label x={438} y={262} size={13} mono anchor="end" tone="teal">
              MIH{"{"}ok{"}"}.
            </Label>
            <Label x={18} y={286} size={13} mono muted>
              00403008
            </Label>
            <Label x={104} y={286} size={13} mono muted>
              00 00 00 00 05 00 00 00
            </Label>
            <Label x={18} y={318} size={13} sub>
              bytes in memory order, text on the right
            </Label>
          </g>
        ))}
        {pane("stack", 456, 224, 256, 124, "Stack", (
          <g>
            {stack.map(([a, v, n], k) => (
              <g key={a}>
                <Label x={466} y={260 + k * 26} size={13} mono muted={k > 0} tone={k === 0 ? "accent" : undefined}>
                  {a}
                </Label>
                <Label x={548} y={260 + k * 26} size={13} mono tone={n ? "red" : undefined}>
                  {v}
                </Label>
              </g>
            ))}
            <Label x={702} y={286} size={13} anchor="end" tone="red">
              ret to main
            </Label>
          </g>
        ))}
        {pane("cmd", 8, 356, 704, 30, "", (
          <g>
            <Label x={18} y={371} size={13} mono>
              {"> bp CreateFileW"}
            </Label>
            <Label x={702} y={371} size={13} anchor="end" tone="amber">
              Paused: breakpoint
            </Label>
          </g>
        ))}
      </Frame>
    );
  }
  return (
    <Frame id="debugger-panes" layout={L} w={WC} h={520} interactive panel={<ExplorePanel ex={ex} items={PANES} />}>
      {pane("title", 8, 8, 344, 30, "", <Label x={180} y={23} size={13} anchor="middle" mono>{"module: notes_sync.exe"}</Label>)}
      {pane("dis", 8, 46, 344, 130, "Disassembly", (
        <g>
          {dis.slice(1, 5).map((l, k) => (
            <g key={l}>
              {k === 1 && <rect className="dg-hl" x={14} y={80 + k * 22 - 11} width={332} height={22} rx={3} />}
              <Label x={20} y={80 + k * 22} size={13} mono muted={k !== 1}>
                {l}
              </Label>
            </g>
          ))}
        </g>
      ))}
      {pane("reg", 8, 184, 344, 98, "Registers", (
        <g>
          {regs.map(([r, v], k) => (
            <Label key={r} x={20 + (k % 2) * 170} y={216 + Math.floor(k / 2) * 22} size={13} mono tone={r === "EIP" ? "accent" : undefined}>
              {`${r} ${v}`}
            </Label>
          ))}
        </g>
      ))}
      {pane("dump", 8, 290, 344, 82, "Dump", (
        <g>
          <Label x={18} y={326} size={13} mono>
            4D 49 48 7B 6F 6B 7D 00
          </Label>
          <Label x={342} y={326} size={13} mono anchor="end" tone="teal">
            MIH{"{"}ok{"}"}
          </Label>
          <Label x={18} y={352} size={13} mono muted>
            at 0x00403000
          </Label>
        </g>
      ))}
      {pane("stack", 8, 380, 344, 92, "Stack", (
        <g>
          {stack.map(([a, v, n], k) => (
            <Label key={a} x={18} y={412 + k * 20} size={13} mono tone={n ? "red" : k === 0 ? "accent" : undefined}>
              {`${a} ${v}${n ? "  ret" : ""}`}
            </Label>
          ))}
        </g>
      ))}
      {pane("cmd", 8, 480, 344, 32, "", (
        <Label x={18} y={496} size={13} mono>
          {"> bp CreateFileW"}
        </Label>
      ))}
    </Frame>
  );
}
