// Windows internals: process states, user and kernel mode, virtual memory, address space, loader,
// import resolution, ASLR, threads and context switches, the system call path.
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

type P = { compact?: boolean };

/* ================================================================== process-states */

type PS = "new" | "ready" | "running" | "waiting" | "terminated";
type PE = "admit" | "pick" | "slice" | "block" | "wake" | "exit";
const PS_STEPS: { s: PS; e?: PE; t: string; d: string }[] = [
  { s: "new", t: "New", d: "CreateProcess builds the process object and its first thread. Nothing runs yet." },
  { s: "ready", e: "admit", t: "Ready", d: "The thread is ready to run and waits in the scheduler's queue for a free CPU core." },
  { s: "running", e: "pick", t: "Running", d: "The scheduler picks the thread. Its registers are loaded and the core runs its instructions." },
  { s: "ready", e: "slice", t: "Time slice ends", d: "A timer interrupt ends the thread's time slice. It goes back to ready, so other threads get a turn." },
  { s: "running", e: "pick", t: "Running again", d: "The scheduler picks it again. It continues exactly where it stopped." },
  { s: "waiting", e: "block", t: "Waiting", d: "The thread calls Sleep(1000), or ReadFile on a slow disk. It cannot continue until something happens, so it uses no CPU." },
  { s: "ready", e: "wake", t: "Event happens", d: "The timer fires or the data arrives. The thread becomes ready again, it does not run at once." },
  { s: "running", e: "pick", t: "Running", d: "Picked again by the scheduler. A healthy program spends most of its life waiting, not running." },
  { s: "terminated", e: "exit", t: "Terminated", d: "The program calls ExitProcess. Its memory is freed and its handles are closed. The exit code stays readable until the last handle to the process is closed." },
];

export function ProcessStates({ compact }: P) {
  const L = useLayout(compact);
  const c = L.compact;
  const s = useSteps(PS_STEPS.length);
  const st = PS_STEPS[s.i];
  const box: Record<PS, { x: number; y: number }> = c
    ? { new: { x: 20, y: 12 }, ready: { x: 20, y: 112 }, running: { x: 20, y: 236 }, terminated: { x: 20, y: 360 }, waiting: { x: 210, y: 236 } }
    : { new: { x: 20, y: 110 }, ready: { x: 190, y: 110 }, running: { x: 400, y: 110 }, terminated: { x: 590, y: 110 }, waiting: { x: 296, y: 236 } };
  const bw = 120;
  const bh = 52;
  const names: Record<PS, string> = { new: "New", ready: "Ready", running: "Running", waiting: "Waiting", terminated: "Terminated" };
  const tones: Record<PS, Tone> = { new: "neutral", ready: "accent", running: "green", waiting: "amber", terminated: "red" };
  const ea = (e: PE) => st.e === e;
  const edges: { e: PE; pts: Pt[]; label: string; lp: Pt; anchor?: "start" | "end" | "middle" }[] = c
    ? [
        { e: "admit", pts: [[80, 64], [80, 112]], label: "admitted", lp: [92, 88], anchor: "start" },
        { e: "pick", pts: [[62, 164], [62, 236]], label: "", lp: [0, 0] },
        { e: "slice", pts: [[100, 236], [100, 164]], label: "", lp: [0, 0] },
        { e: "block", pts: [[140, 262], [210, 262]], label: "blocks", lp: [175, 248], anchor: "middle" },
        { e: "wake", pts: [[275, 236], [275, 138], [140, 138]], label: "event", lp: [282, 188], anchor: "start" },
        { e: "exit", pts: [[80, 288], [80, 360]], label: "ExitProcess", lp: [92, 324], anchor: "start" },
      ]
    : [
        { e: "admit", pts: [[140, 136], [190, 136]], label: "", lp: [0, 0] },
        { e: "pick", pts: [[310, 124], [400, 124]], label: "scheduler picks it", lp: [355, 98], anchor: "middle" },
        { e: "slice", pts: [[400, 150], [310, 150]], label: "time slice ends", lp: [355, 178], anchor: "middle" },
        { e: "block", pts: [[470, 162], [470, 262], [416, 262]], label: "blocks: Sleep, ReadFile", lp: [480, 212], anchor: "start" },
        { e: "wake", pts: [[296, 262], [250, 262], [250, 162]], label: "event happens", lp: [240, 212], anchor: "end" },
        { e: "exit", pts: [[520, 136], [590, 136]], label: "ExitProcess", lp: [555, 92], anchor: "middle" },
      ];
  const controls = (
    <StepControls s={s} title={st.t}>
      {st.d}
    </StepControls>
  );
  return (
    <Frame id="process-states" layout={L} w={c ? WC : W} h={c ? 424 : 304} interactive controls={controls}>
      {edges.map((e) => (
        <g key={e.e}>
          <Arrow points={e.pts} tone={ea(e.e) ? "accent" : "neutral"} active={ea(e.e)} />
          {e.label && (
            <Label x={e.lp[0]} y={e.lp[1]} size={13} anchor={e.anchor} tone={ea(e.e) ? "accent" : undefined} sub={!ea(e.e)}>
              {e.label}
            </Label>
          )}
        </g>
      ))}
      {c && (
        <g>
          <Label x={112} y={186} size={13} tone={ea("pick") ? "accent" : undefined} sub={!ea("pick")}>
            down: picked
          </Label>
          <Label x={112} y={206} size={13} tone={ea("slice") ? "accent" : undefined} sub={!ea("slice")}>
            up: slice ends
          </Label>
        </g>
      )}
      {(Object.keys(box) as PS[]).map((k) => (
        <Box key={k} x={box[k].x} y={box[k].y} w={k === "waiting" && c ? 130 : bw} h={bh} tone={tones[k]} active={st.s === k} solid={st.s === k} title={names[k]} titleSize={15} />
      ))}
    </Frame>
  );
}

/* ================================================================== user-kernel */

const UK_ITEMS: Record<string, { title: string; body: string }> = {
  proc: { title: "A user mode process", body: "Each process has its own private memory. A bug or crash here ends only this process. Code runs in ring 3 and cannot touch hardware or kernel memory." },
  api: { title: "Windows API and ntdll.dll", body: "kernel32.dll, user32.dll and kernelbase.dll are loaded into every process. Most calls end in ntdll.dll, the last user mode layer before the kernel." },
  sys: { title: "The system call", body: "The syscall instruction (sysenter or int 2Eh on old 32-bit systems) is the only door from ring 3 to ring 0. The CPU switches mode and jumps to a fixed kernel entry point." },
  nt: { title: "ntoskrnl.exe", body: "The kernel and executive: scheduler, memory manager, object manager, I/O manager and security. One copy, shared by every process." },
  hal: { title: "Hardware abstraction layer", body: "hal.dll hides chipset details such as interrupt controllers and timers from the rest of the kernel." },
  drv: { title: "Drivers", body: "Kernel modules (.sys) for disks, file systems, network and filters such as Procmon's. A rootkit is malicious kernel code, often a driver. A driver bug crashes the whole system." },
  hw: { title: "Hardware", body: "CPU, memory, disk and network card. Only ring 0 code may program them directly." },
};

export function UserKernel({ compact }: P) {
  const L = useLayout(compact);
  const c = L.compact;
  const ex = useExplore("sys");
  const panel = <ExplorePanel ex={ex} items={UK_ITEMS} />;
  const ring = (x: number, y: number, w: number, h: number) => ({ x, y, w, h, r: 10 });
  if (!c) {
    const procs = ["app.exe", "svchost.exe", "notes_sync.exe"];
    return (
      <Frame id="user-kernel" layout={L} w={W} h={392} interactive panel={panel}>
        <Lane x={12} y={12} w={696} h={180} title="User mode, ring 3" right="private memory per process" tone="accent" />
        {procs.map((p, k) => (
          <Hot key={p} id="proc" ex={ex} label={`Process ${p}`} ring={ring(28 + k * 228, 42, 208, 74)}>
            <Box x={28 + k * 228} y={42} w={208} h={74} tone="plain" title={p} sub="own private address space" mono active={ex.active === "proc"} />
          </Hot>
        ))}
        <Hot id="api" ex={ex} label="Windows API and ntdll.dll" ring={ring(28, 128, 664, 50)}>
          <Box x={28} y={128} w={664} h={50} tone="violet" title="Windows API: kernel32.dll, kernelbase.dll, user32.dll, then ntdll.dll" titleSize={14} active={ex.active === "api"} />
        </Hot>
        <line className="dg-boundary" x1={12} y1={208} x2={708} y2={208} />
        <Hot id="sys" ex={ex} label="System call" ring={ring(300, 180, 120, 56)}>
          <Arrow points={[[360, 178], [360, 248]]} tone="amber" active={ex.active === "sys"} />
          <Badge x={372} y={208} text="syscall" tone="amber" mono />
        </Hot>
        <Label x={20} y={222} size={13} tone="amber">
          privilege boundary
        </Label>
        <Lane x={12} y={238} w={696} h={104} title="Kernel mode, ring 0" right="one kernel space, shared" tone="red" />
        {[
          { id: "nt", t: "ntoskrnl.exe", s: "kernel and executive" },
          { id: "hal", t: "hal.dll", s: "hardware abstraction" },
          { id: "drv", t: "Drivers (.sys)", s: "disk, file system, network" },
        ].map((b, k) => (
          <Hot key={b.id} id={b.id} ex={ex} label={b.t} ring={ring(28 + k * 228, 268, 208, 62)}>
            <Box x={28 + k * 228} y={268} w={208} h={62} tone="plain" title={b.t} sub={b.s} mono active={ex.active === b.id} />
          </Hot>
        ))}
        <Hot id="hw" ex={ex} label="Hardware" ring={ring(12, 352, 696, 32)}>
          <Box x={12} y={352} w={696} h={32} tone="neutral" title="Hardware: CPU, memory, disk, network" titleSize={14} active={ex.active === "hw"} />
        </Hot>
      </Frame>
    );
  }
  return (
    <Frame id="user-kernel" layout={L} w={WC} h={492} interactive panel={panel}>
      <Lane x={8} y={8} w={344} h={196} title="User mode, ring 3" tone="accent" />
      {["app.exe", "notes_sync.exe"].map((p, k) => (
        <Hot key={p} id="proc" ex={ex} label={`Process ${p}`} ring={ring(20 + k * 164, 36, 156, 70)}>
          <Box x={20 + k * 164} y={36} w={156} h={70} tone="plain" title={p} sub="private memory" mono active={ex.active === "proc"} />
        </Hot>
      ))}
      <Hot id="api" ex={ex} label="Windows API and ntdll.dll" ring={ring(20, 116, 320, 76)}>
        <Box x={20} y={116} w={320} h={76} tone="violet" title="Windows API" sub="kernel32.dll, kernelbase.dll, then ntdll.dll" active={ex.active === "api"} />
      </Hot>
      <line className="dg-boundary" x1={8} y1={220} x2={352} y2={220} />
      <Hot id="sys" ex={ex} label="System call" ring={ring(150, 196, 120, 50)}>
        <Arrow points={[[180, 192], [180, 254]]} tone="amber" active={ex.active === "sys"} />
        <Badge x={192} y={220} text="syscall" tone="amber" mono />
      </Hot>
      <Lane x={8} y={246} w={344} h={196} title="Kernel mode, ring 0" tone="red" />
      <Hot id="nt" ex={ex} label="ntoskrnl.exe" ring={ring(20, 274, 320, 60)}>
        <Box x={20} y={274} w={320} h={60} tone="plain" title="ntoskrnl.exe" sub="kernel and executive" mono active={ex.active === "nt"} />
      </Hot>
      <Hot id="hal" ex={ex} label="hal.dll" ring={ring(20, 344, 156, 86)}>
        <Box x={20} y={344} w={156} h={86} tone="plain" title="hal.dll" sub="hardware layer" mono active={ex.active === "hal"} />
      </Hot>
      <Hot id="drv" ex={ex} label="Drivers" ring={ring(184, 344, 156, 86)}>
        <Box x={184} y={344} w={156} h={86} tone="plain" title="Drivers" sub="disk, file system, network" active={ex.active === "drv"} />
      </Hot>
      <Hot id="hw" ex={ex} label="Hardware" ring={ring(8, 452, 344, 34)}>
        <Box x={8} y={452} w={344} h={34} tone="neutral" title="Hardware" active={ex.active === "hw"} />
      </Hot>
    </Frame>
  );
}

/* ================================================================== virtual-memory */

const VM_STEPS = [
  { t: "A virtual address", d: "The code reads from 0x00403A24. Every address a program uses is virtual: it means nothing until the CPU translates it." },
  { t: "Split into three parts", d: "With classic 32-bit paging the top 10 bits pick a page directory entry (1), the next 10 bits a page table entry (3), and the low 12 bits are the offset inside the 4096-byte page (0xA24)." },
  { t: "Page directory", d: "CR3 holds the physical address of this process's page directory. Entry 1 gives the page table that covers 0x00400000 to 0x007FFFFF." },
  { t: "Page table entry", d: "Entry 3 of that table describes virtual page 0x403. It says: present, frame 0x1A2B7, read and write, not executable." },
  { t: "Physical address", d: "Frame 0x1A2B7 times 4096, plus the offset 0xA24, gives the physical address 0x1A2B7A24." },
  { t: "Another process", d: "Process B uses the same virtual address 0x00403A24, but its own page tables map page 0x403 to frame 0x0C4F1. Same address, different memory." },
];

export function VirtualMemory({ compact }: P) {
  const L = useLayout(compact);
  const c = L.compact;
  const s = useSteps(VM_STEPS.length);
  const i = s.i;
  const controls = (
    <StepControls s={s} title={VM_STEPS[i].t}>
      {VM_STEPS[i].d}
    </StepControls>
  );
  const parts = [
    { v: "1", n: "directory", bits: "bits 31-22", tone: "violet" as Tone },
    { v: "3", n: "table", bits: "bits 21-12", tone: "teal" as Tone },
    { v: "0xA24", n: "offset", bits: "bits 11-0", tone: "amber" as Tone },
  ];
  const vx = c ? 12 : 140;
  const pw = c ? 108 : 140;
  const dirX = c ? 12 : 30;
  const dirY = c ? 140 : 150;
  const tabX = c ? 188 : 250;
  const tabY = dirY;
  const tw = c ? 160 : 200;
  const physX = c ? 12 : 500;
  const physY = c ? 330 : 150;
  const physW = c ? 336 : 204;
  const rowsD = ["0", "1", "2"];
  const rowsT = ["2", "3", "4"];
  const frames = [
    { f: "0x0C4F1", who: "process B", on: i === 5 },
    { f: "0x1A2B7", who: "process A", on: i >= 4 && i < 5 },
    { f: "0x2F010", who: "", on: false },
  ];
  const h = c ? physY + 3 * 38 + 60 : 330;
  return (
    <Frame id="virtual-memory" layout={L} w={c ? WC : W} h={h} interactive controls={controls}>
      <Label x={vx} y={18} size={13} muted>
        virtual address
      </Label>
      <Label x={c ? 348 : vx + 3 * (pw + 6)} y={18} size={16} anchor="end" mono weight={600} tone={i === 0 ? "accent" : undefined}>
        0x00403A24
      </Label>
      {parts.map((p, k) => (
        <g key={p.n} className={cx("dg-fade", i < 1 && "is-dim")}>
          <Cell x={vx + k * (pw + 6)} y={34} w={pw} h={40} value={p.v} tone={p.tone} active={(i === 2 && k === 0) || (i === 3 && k === 1) || (i === 4 && k === 2)} size={16} weight={600} />
          <Label x={vx + k * (pw + 6) + pw / 2} y={88} size={13} anchor="middle" sub>
            {c ? p.n : `${p.n}, ${p.bits}`}
          </Label>
        </g>
      ))}
      {/* page directory */}
      <g className={cx("dg-fade", i < 2 && "is-dim")}>
        <Label x={dirX} y={dirY - 14} size={13} weight={600}>
          Page directory
        </Label>
        {rowsD.map((r, k) => (
          <g key={r}>
            <Label x={dirX + 8} y={dirY + k * 36 + 15} size={13} mono muted>
              {r}
            </Label>
            <Cell x={dirX + 28} y={dirY + k * 36} w={(c ? 140 : 180) - 28} h={30} value={k === 1 ? "table @ phys" : ""} mono={false} size={13} tone={k === 1 ? "violet" : "neutral"} active={k === 1 && i === 2} />
          </g>
        ))}
        {!c && (
          <Label x={dirX} y={dirY + 120} size={13} mono muted>
            CR3 points here
          </Label>
        )}
      </g>
      <g className={cx("dg-fade", i < 3 && "is-dim")}>
        <Arrow points={c ? [[dirX + 140, dirY + 51], [tabX - 4, dirY + 51]] : [[dirX + 180, dirY + 51], [tabX - 4, dirY + 51]]} tone="violet" active={i === 2} />
        <Label x={tabX} y={tabY - 14} size={13} weight={600}>
          Page table
        </Label>
        {rowsT.map((r, k) => (
          <g key={r}>
            <Label x={tabX + 8} y={tabY + k * 36 + 15} size={13} mono muted>
              {r}
            </Label>
            <Cell x={tabX + 28} y={tabY + k * 36} w={tw - 28} h={30} value={k === 1 ? (c ? "0x1A2B7 RW NX" : "frame 0x1A2B7, RW, NX") : ""} size={13} tone={k === 1 ? "teal" : "neutral"} active={k === 1 && i === 3} />
          </g>
        ))}
      </g>
      <g className={cx("dg-fade", i < 4 && "is-dim")}>
        <Label x={physX} y={physY - 14} size={13} weight={600}>
          Physical memory, 4 KB frames
        </Label>
        {frames.map((f, k) => (
          <g key={f.f}>
            <Cell x={physX} y={physY + k * 38} w={physW} h={32} value={`frame ${f.f}`} size={13} tone={f.on ? (k === 0 ? "pink" : "amber") : "neutral"} active={f.on} />
            {f.who && (
              <Label x={physX + physW - 10} y={physY + k * 38 + 16} size={13} anchor="end" muted>
                {c ? f.who : ""}
              </Label>
            )}
          </g>
        ))}
        <Label x={physX} y={physY + 3 * 38 + 12} size={14} mono weight={600} tone={i === 4 ? "amber" : i === 5 ? "pink" : undefined}>
          {i === 5 ? "B: 0x0C4F1A24" : "A: 0x1A2B7A24"}
        </Label>
      </g>
      {!c && (
        <g className={cx("dg-fade", i < 4 && "is-dim")}>
          <Arrow points={[[tabX + tw, tabY + 51], [physX - 4, physY + 38 + 16]]} tone="amber" active={i === 4} />
        </g>
      )}
      {c && i >= 4 && <Arrow points={[[tabX + 80, tabY + 108], [tabX + 80, physY - 26]]} tone="amber" active={i === 4} />}
      <g className={cx("dg-fade", i < 5 && "is-dim")}>
        {!c ? (
          <>
            <Box x={250} y={282} w={200} h={40} tone="pink" title="Process B: page 0x403" titleSize={13} active={i === 5} />
            <Arrow points={[[450, 302], [480, 302], [480, physY + 16], [physX - 4, physY + 16]]} tone="pink" active={i === 5} />
          </>
        ) : (
          <Label x={12} y={physY + 3 * 38 + 36} size={13} tone="pink">
            B maps the same page 0x403 to 0x0C4F1
          </Label>
        )}
      </g>
    </Frame>
  );
}

/* ================================================================== address-space */

const AS_REGIONS: { id: string; name: string; start: string; h: number; tone: Tone; dim?: boolean; title: string; body: string }[] = [
  { id: "kernel", name: "Kernel space", start: "0x80000000", h: 104, tone: "red", title: "Kernel space, 0x80000000 to 0xFFFFFFFF", body: "ntoskrnl, drivers and kernel data. The same in every process, reachable only in ring 0. A user mode read here raises an access violation." },
  { id: "gap", name: "no access, 64 KB", start: "0x7FFF0000", h: 26, tone: "neutral", dim: true, title: "Top guard, 0x7FFF0000", body: "A 64 KB no-access area just below the kernel boundary, so a bad pointer cannot slide from user space into kernel space." },
  { id: "shared", name: "shared user data", start: "0x7FFE0000", h: 26, tone: "amber", title: "Shared user data, 0x7FFE0000", body: "A read-only page the kernel shares with every process: system time, version and tick count. Anti-debugging code sometimes reads it." },
  { id: "dlls", name: "System DLLs", start: "0x75000000", h: 56, tone: "accent", title: "System DLLs, about 0x75000000 to 0x77FFFFFF", body: "ntdll.dll, kernel32.dll, kernelbase.dll and others. With ASLR their bases are chosen once per boot, so they are at the same place in every process until restart." },
  { id: "free1", name: "", start: "", h: 34, tone: "neutral", dim: true, title: "Free space", body: "Unused addresses. Most of a 32-bit address space is free." },
  { id: "heap", name: "Heap blocks", start: "0x00600000", h: 40, tone: "teal", title: "Heaps", body: "The process heap and other heaps. malloc and HeapAlloc hand out blocks here. Addresses differ from run to run." },
  { id: "image", name: "EXE image", start: "0x00400000", h: 44, tone: "violet", title: "The EXE image, 0x00400000", body: "The usual ImageBase of a 32-bit EXE: headers, .text, .rdata, .data. With ASLR the loader may place it at another base, and RVAs stay the same." },
  { id: "free2", name: "", start: "", h: 22, tone: "neutral", dim: true, title: "Free space", body: "Unused addresses." },
  { id: "stack", name: "Main thread stack", start: "0x0019xxxx", h: 44, tone: "teal", title: "Main thread stack, around 0x0019xxxx", body: "ESP starts near the top of this region and the stack grows down toward lower addresses. Each thread has its own stack." },
  { id: "null", name: "NULL guard, 64 KB", start: "0x00000000", h: 28, tone: "red", dim: true, title: "No-access area, 0x00000000 to 0x0000FFFF", body: "Never mapped. A NULL pointer dereference lands here and raises an access violation instead of reading junk." },
];

export function AddressSpace({ compact }: P) {
  const L = useLayout(compact);
  const c = L.compact;
  const ex = useExplore("image");
  const items = Object.fromEntries(AS_REGIONS.map((r) => [r.id, { title: r.title, body: r.body }]));
  const bx = c ? 108 : 230;
  const bw = c ? 160 : 260;
  let y = 34;
  const pos = AS_REGIONS.map((r) => {
    const p = { y, h: r.h };
    y += r.h + 2;
    return p;
  });
  const userTop = pos[1].y;
  const bottom = y;
  return (
    <Frame id="address-space" layout={L} w={c ? WC : W} h={bottom + 14} interactive panel={<ExplorePanel ex={ex} items={items} />}>
      <Label x={bx - 10} y={26} size={13} anchor="end" mono muted>
        0xFFFFFFFF
      </Label>
      <Label x={bx + bw / 2} y={14} size={13} anchor="middle" muted>
        not to scale
      </Label>
      {AS_REGIONS.map((r, k) => (
        <Hot key={r.id} id={r.id} ex={ex} label={r.title} ring={{ x: bx, y: pos[k].y, w: bw, h: pos[k].h, r: 4 }}>
          <Box x={bx} y={pos[k].y} w={bw} h={pos[k].h} tone={r.tone} r={4} dashed={r.dim} active={ex.active === r.id} />
          {r.name && (
            <Label x={bx + bw / 2} y={pos[k].y + pos[k].h / 2} size={13} anchor="middle" weight={r.dim ? undefined : 600} muted={r.dim}>
              {r.name}
            </Label>
          )}
          {r.start && (
            <Label x={bx - 10} y={pos[k].y + pos[k].h - 6} size={13} anchor="end" mono muted={ex.active !== r.id} tone={ex.active === r.id ? "accent" : undefined}>
              {r.start}
            </Label>
          )}
        </Hot>
      ))}
      <Bracket x={bx + bw + 10} y1={pos[0].y} y2={pos[0].y + pos[0].h} tone="red" lines={c ? ["kernel", "2 GB"] : ["kernel space, 2 GB", "same in every process"]} />
      <Bracket x={bx + bw + 10} y1={userTop} y2={bottom - 2} tone="accent" lines={c ? ["user", "2 GB,", "per", "process"] : ["user space, 2 GB", "private to each process"]} />
    </Frame>
  );
}

/* ================================================================== loader-steps */

const LD_STEPS = [
  { t: "CreateProcessW", d: "The parent calls CreateProcessW. The kernel creates the process object, a PID and a security token copied from the parent's user.", adds: ["Process object, PID 4120, token"] },
  { t: "Map the image", d: "The kernel maps the EXE at its image base (0x00400000 unless ASLR moves it), maps ntdll.dll, and builds the PEB and the first thread's TEB.", adds: ["EXE image at 0x00400000", "ntdll.dll, PEB and TEB"] },
  { t: "Loader in ntdll", d: "The first thread starts in ntdll at LdrInitializeThunk. The loader maps every imported DLL and fills the import address table. A debugger's system breakpoint stops here.", adds: ["kernel32.dll and other DLLs", "IAT filled with real addresses"] },
  { t: "Heap and DllMain", d: "The loader creates the process heap and calls DllMain of each DLL with DLL_PROCESS_ATTACH. Code in a DLL can already run before the EXE's own code.", adds: ["Process heap", "DllMain of each DLL ran"] },
  { t: "TLS callbacks", d: "If the EXE has a TLS directory, its callbacks run now, before the entry point. Malware uses them to run code before a debugger's entry breakpoint.", adds: ["TLS callbacks ran"] },
  { t: "Entry point", d: "The thread jumps to ImageBase + AddressOfEntryPoint. That is usually the C runtime start-up code, which sets things up and then calls main or WinMain.", adds: ["EIP at the entry point, CRT calls main"] },
];

export function LoaderSteps({ compact }: P) {
  const L = useLayout(compact);
  const c = L.compact;
  const s = useSteps(LD_STEPS.length);
  const i = s.i;
  const controls = (
    <StepControls s={s} title={LD_STEPS[i].t}>
      {LD_STEPS[i].d}
    </StepControls>
  );
  const all = LD_STEPS.flatMap((st, k) => st.adds.map((a) => ({ a, k })));
  const cardH = c ? 40 : 54;
  const cardG = c ? 6 : 8;
  const cw = c ? 344 : 300;
  const cy = (k: number) => 12 + k * (cardH + cardG);
  const laneX = c ? 8 : 336;
  const laneY = c ? cy(6) + 8 : 12;
  const rowH = c ? 30 : 36;
  const laneH = 34 + all.length * rowH + 4;
  const h = c ? laneY + laneH + 8 : Math.max(cy(6), laneH + 12) + 4;
  return (
    <Frame id="loader-steps" layout={L} w={c ? WC : W} h={h} interactive controls={controls}>
      {LD_STEPS.map((st, k) => (
        <g key={st.t} className={cx("dg-fade", k > i && "is-dim")}>
          <Box x={8} y={cy(k)} w={cw} h={cardH} tone={k === i ? "accent" : "plain"} active={k === i} />
          <circle className={cx("dg-dot-mark", k === i ? "t-accent" : "t-neutral")} cx={30} cy={cy(k) + cardH / 2} r={12} />
          <Label x={30} y={cy(k) + cardH / 2} size={13} anchor="middle" weight={700} cls="dg-inv">
            {String(k + 1)}
          </Label>
          <Label x={52} y={cy(k) + cardH / 2} size={14} weight={600} mono={k === 0}>
            {st.t}
          </Label>
          {k === 2 && !c && <Badge x={cw - 4} y={cy(k) + cardH / 2} text="debugger stops" tone="amber" anchor="end" />}
          {k === 4 && !c && <Badge x={cw - 4} y={cy(k) + cardH / 2} text="before entry" tone="red" anchor="end" />}
        </g>
      ))}
      <Lane x={laneX} y={laneY} w={c ? 344 : 372} h={laneH} title="The new process so far" tone="teal" />
      {all.map((it, n) => (
        <g key={it.a} className={cx("dg-fade", it.k > i && "is-dim")} style={{ opacity: it.k > i ? 0.15 : undefined }}>
          <Cell x={laneX + 12} y={laneY + 30 + n * rowH} w={(c ? 344 : 372) - 24} h={rowH - 6} value={it.a} mono={false} size={13} tone={it.k === i ? "amber" : "teal"} active={it.k === i} />
        </g>
      ))}
    </Frame>
  );
}

/* ================================================================== import-resolution */

const IR_STEPS = [
  { t: "A call through the IAT", d: "The code does not call CreateFileW directly. It calls through a pointer slot: call dword ptr [0x00405000]. That slot is IAT entry 0." },
  { t: "The import descriptor", d: "The import directory has one descriptor per DLL. This one names KERNEL32.dll and gives the RVAs of its lookup table and its IAT (0x5000)." },
  { t: "On disk: a name pointer", d: "Before loading, IAT entry 0 holds 0x000050B0. That is an RVA to a hint and the name CreateFileW, not a code address." },
  { t: "Map the DLL", d: "The loader maps KERNEL32.dll into the process, for example at 0x75B10000, unless it is already loaded." },
  { t: "Find the export", d: "The loader looks CreateFileW up in KERNEL32's export table. Its RVA there is 0x2A2F0, so the address is 0x75B10000 + 0x2A2F0 = 0x75B3A2F0." },
  { t: "Write the slot", d: "The loader writes 0x75B3A2F0 into IAT entry 0. The IAT now holds addresses, which is what a dump of a running process shows." },
  { t: "The call runs", d: "call dword ptr [0x00405000] reads the slot and jumps straight into KERNEL32.dll. A breakpoint on CreateFileW catches every such call." },
];

export function ImportResolution({ compact }: P) {
  const L = useLayout(compact);
  const c = L.compact;
  const s = useSteps(IR_STEPS.length);
  const i = s.i;
  const controls = (
    <StepControls s={s} title={IR_STEPS[i].t}>
      {IR_STEPS[i].d}
    </StepControls>
  );
  const slotV = i >= 5 ? "0x75B3A2F0" : "0x000050B0";
  const g = c
    ? { code: [8, 8, 344, 44], desc: [8, 76, 344, 96], slot: [8, 196, 344, 56], hint: [8, 276, 344, 50], dll: [8, 350, 344, 112] }
    : { code: [16, 16, 330, 48], desc: [16, 96, 300, 120], slot: [350, 96, 220, 66], hint: [350, 192, 220, 60], dll: [596, 16, 112, 300] };
  const [cX, cY, cW, cH] = g.code;
  const [dX, dY, dW, dH] = g.desc;
  const [sX, sY, sW, sH] = g.slot;
  const [hX, hY, hW, hH] = g.hint;
  const [kX, kY, kW, kH] = g.dll;
  return (
    <Frame id="import-resolution" layout={L} w={c ? WC : W} h={c ? 470 : 332} interactive controls={controls}>
      <Box x={cX} y={cY} w={cW} h={cH} tone="violet" active={i === 0 || i === 6} title="call dword ptr [0x00405000]" mono titleSize={c ? 13 : 14} />
      <g className={cx("dg-fade", i < 1 && "is-dim")}>
        <Box x={dX} y={dY} w={dW} h={dH} tone="plain" active={i === 1} />
        <Label x={dX + 12} y={dY + 18} size={13} weight={600}>
          Import descriptor
        </Label>
        {["Name: KERNEL32.dll", "Lookup table: RVA 0x5040", "IAT: RVA 0x5000"].map((r, k) => (
          <Label key={r} x={dX + 12} y={dY + 44 + k * (c ? 18 : 24)} size={13} mono sub>
            {r}
          </Label>
        ))}
      </g>
      <Box x={sX} y={sY} w={sW} h={sH} tone={i >= 5 ? "amber" : "teal"} active={i === 0 || i === 2 || i === 5} />
      <Label x={sX + 12} y={sY + 18} size={13} weight={600}>
        IAT[0] at 0x00405000
      </Label>
      <Label x={sX + 12} y={sY + 42} size={15} mono weight={600} tone={i >= 5 ? "amber" : undefined}>
        {slotV}
      </Label>
      {!c && <Arrow points={[[cX + 165, cY + cH], [cX + 165, cY + 74], [sX + 110, cY + 74], [sX + 110, sY - 2]]} tone="violet" active={i === 0 || i === 6} />}
      {!c && <Arrow points={[[dX + dW, dY + 100], [dX + dW + 16, dY + 100], [dX + dW + 16, sY + 40], [sX - 4, sY + 40]]} tone="neutral" dim={i < 1} radius={6} />}
      <g className={cx("dg-fade", (i < 2 || i >= 5) && "is-dim")}>
        <Box x={hX} y={hY} w={hW} h={hH} tone="plain" active={i === 2} title="RVA 0x50B0: hint + name" sub="CreateFileW" subMono titleSize={13} />
        {!c && <Arrow points={[[sX + 40, sY + sH], [sX + 40, hY - 2]]} tone="teal" active={i === 2} dashed={i >= 5} />}
      </g>
      <g className={cx("dg-fade", i < 3 && "is-dim")}>
        <Box x={kX} y={kY} w={kW} h={kH} tone="accent" active={i === 3 || i === 4 || i === 6} />
        <Lines x={kX + kW / 2} y={kY + 30} lines={c ? ["KERNEL32.dll at 0x75B10000"] : ["KERNEL32", ".dll"]} size={14} mono weight={600} />
        {!c && (
          <Lines x={kX + kW / 2} y={kY + 78} lines={["base", "0x75B10000"]} size={13} mono sub />
        )}
        <g className={cx("dg-fade", i < 4 && "is-dim")}>
          <Lines x={kX + kW / 2} y={c ? kY + 62 : kY + 150} lines={c ? ["export CreateFileW, RVA 0x2A2F0", "= 0x75B3A2F0"] : ["exports", "CreateFileW", "RVA 0x2A2F0"]} size={13} mono tone={i === 4 ? "amber" : undefined} sub={i !== 4} />
          {!c && (
            <Lines x={kX + kW / 2} y={kY + 240} lines={["code at", "0x75B3A2F0"]} size={13} mono tone={i >= 5 ? "amber" : undefined} sub={i < 5} />
          )}
        </g>
      </g>
      {!c && (
        <g className={cx("dg-fade", i < 5 && "is-dim")}>
          <Arrow points={[[kX - 2, kY + 240], [sX + sW + 12, kY + 240], [sX + sW + 12, sY + 33], [sX + sW + 4, sY + 33]]} tone="amber" active={i === 5} />
        </g>
      )}
      {i === 6 && !c && <Arrow points={[[cX + cW, cY + 24], [kX - 4, cY + 24]]} tone="accent" active label="jumps into the DLL" />}
      <Label x={c ? 8 : 16} y={c ? 464 : 248} size={13} muted>
        {c ? "" : i >= 5 ? "after loading: the IAT holds addresses" : "on disk: the IAT holds name pointers"}
      </Label>
    </Frame>
  );
}

/* ================================================================== aslr-rebase */

export function AslrRebase({ compact }: P) {
  const L = useLayout(compact);
  const c = L.compact;
  const [b, setB] = useState<"pref" | "aslr">("pref");
  const base = b === "pref" ? 0x00400000 : 0x00a00000;
  const delta = base - 0x00400000;
  const top = (
    <Segmented
      label="Base in this run"
      value={b}
      onChange={setB}
      options={[
        { value: "pref", label: "Preferred 0x00400000" },
        { value: "aslr", label: "ASLR 0x00A00000" },
      ]}
    />
  );
  const secs = [
    { n: "hdr", rva: 0x0, tone: "neutral" as Tone, w: 0.14 },
    { n: ".text", rva: 0x1000, tone: "violet" as Tone, w: 0.3 },
    { n: ".rdata", rva: 0x2000, tone: "accent" as Tone, w: 0.19 },
    { n: ".data", rva: 0x3000, tone: "teal" as Tone, w: 0.18 },
    { n: ".reloc", rva: 0x5000, tone: "amber" as Tone, w: 0.19 },
  ];
  const iw = c ? 336 : 330;
  const ix = c ? 12 : 40;
  const slot2 = 370;
  const imgY = c ? 64 : 70;
  const rows = [
    { k: "Module base", v: hx(base), ch: delta !== 0 },
    { k: "Delta", v: hx(delta), ch: delta !== 0 },
    { k: "Entry point RVA", v: "0x00001230", ch: false },
    { k: "Entry point VA", v: hx(base + 0x1230), ch: delta !== 0 },
    { k: "Absolute address in code", v: hx(0x00403010 + delta), ch: delta !== 0 },
    { k: "RVAs and file offsets", v: "unchanged", ch: false },
  ];
  const tY = c ? imgY + 90 : 170;
  let acc = 0;
  const image = (
    <g>
      {secs.map((sc) => {
        const x = ix + acc * iw;
        const w = sc.w * iw - 3;
        acc += sc.w;
        return (
          <g key={sc.n}>
            <Cell x={x} y={imgY} w={w} h={44} value={sc.n} tone={sc.tone} size={13} />
            <Label x={x + 2} y={imgY + 56} size={13} mono muted>
              {`+${sc.rva.toString(16).toUpperCase()}`}
            </Label>
          </g>
        );
      })}
      <path className="dg-bracket t-red" d={`M ${ix + 0.14 * iw + 0.3 * iw * 0.23} ${imgY - 4} L ${ix + 0.14 * iw + 0.3 * iw * 0.23} ${imgY - 12}`} />
      <Label x={ix + 0.14 * iw + 0.3 * iw * 0.23} y={imgY - 20} size={13} anchor="middle" tone="red">
        entry +1230
      </Label>
    </g>
  );
  return (
    <Frame id="aslr-rebase" layout={L} w={c ? WC : W} h={tY + rows.length * 30 + 12} interactive top={top} panel={<Explain title={b === "pref" ? "Loaded at the preferred base" : "ASLR picked another base"}>{b === "pref" ? "No relocation is needed. Every VA in the file's code is already right." : "The loader adds the delta 0x00600000 to every absolute address listed in .reloc. mov eax, [0x00403010] becomes mov eax, [0x00A03010]. In a debugger, always compute VA = module base in this run + RVA."}</Explain>}>
      {!c && (
        <g>
          <line className="dg-rule" x1={20} y1={30} x2={700} y2={30} />
          {[ix, slot2].map((x, k) => (
            <g key={x}>
              <line className="dg-tick" x1={x} y1={24} x2={x} y2={36} />
              <Label x={x} y={14} size={13} mono tone={(k === 0) === (b === "pref") ? "accent" : undefined} muted={(k === 0) !== (b === "pref")}>
                {k === 0 ? "0x00400000" : "0x00A00000"}
              </Label>
            </g>
          ))}
          <Label x={700} y={14} size={13} anchor="end" muted>
            addresses, not to scale
          </Label>
          <Move dx={b === "pref" ? 0 : slot2 - ix}>{image}</Move>
        </g>
      )}
      {c && image}
      {c && (
        <Label x={12} y={20} size={13} mono tone="accent">
          {`image at ${hx(base)}`}
        </Label>
      )}
      {rows.map((r, k) => (
        <g key={r.k}>
          <rect className="dg-rule" x={c ? 12 : 60} y={tY + k * 30 + 28} width={c ? 336 : 600} height={0} />
          <Label x={c ? 12 : 60} y={tY + k * 30 + 14} size={14}>
            {r.k}
          </Label>
          <Label x={c ? 348 : 660} y={tY + k * 30 + 14} size={14} anchor="end" mono weight={600} tone={r.ch ? "amber" : undefined}>
            {r.v}
          </Label>
        </g>
      ))}
    </Frame>
  );
}

/* ================================================================== threads-context */

const TC_STEPS = [
  { run: "A", t: "Thread A runs", d: "The core holds thread A's registers. A runs its instructions one after another, using its own stack." },
  { run: "A", t: "Timer interrupt", d: "A hardware timer interrupts the core. The CPU enters the kernel, which decides that A's time slice is over." },
  { run: "-", t: "Save A's context", d: "The kernel stores A's registers (EIP, ESP, EAX and the rest) in A's saved context. A is frozen exactly at 0x00401A30." },
  { run: "-", t: "Load B's context", d: "The kernel loads B's saved registers into the core. ESP now points into B's stack, EIP into B's code." },
  { run: "B", t: "Thread B runs", d: "B continues where it stopped last time. It does not notice that it was paused." },
  { run: "A", t: "Switch back", d: "Later the same happens in reverse: B is saved, A is loaded, and A continues at 0x00401A30 as if nothing happened." },
];
const TC_REG = {
  A: { EIP: "0x00401A30", ESP: "0x0019FF40", EAX: "0x00000007" },
  B: { EIP: "0x00402210", ESP: "0x0057FE90", EAX: "0x00000001" },
};

export function ThreadsContext({ compact }: P) {
  const L = useLayout(compact);
  const c = L.compact;
  const s = useSteps(TC_STEPS.length);
  const i = s.i;
  const st = TC_STEPS[i];
  const core = i <= 1 || i === 5 ? TC_REG.A : i >= 3 ? TC_REG.B : null;
  const controls = (
    <StepControls s={s} title={st.t}>
      {st.d}
    </StepControls>
  );
  const ctx = (who: "A" | "B", x: number, y: number, w: number) => {
    const saving = (who === "A" && i === 2) || (who === "B" && i === 5);
    const loading = (who === "B" && i === 3) || (who === "A" && i === 5);
    return (
      <g>
        <Lane x={x} y={y} w={w} h={c ? 170 : 160} title={`Thread ${who}`} tone={st.run === who ? "green" : undefined} />
        <Label x={x + 12} y={y + 40} size={13} muted>
          saved context
        </Label>
        {(Object.entries(TC_REG[who]) as [string, string][]).map(([r, v], k) => (
          <g key={r}>
            <Label x={x + 12} y={y + 62 + k * 22} size={13} mono weight={600}>
              {r}
            </Label>
            <Label x={x + w - 12} y={y + 62 + k * 22} size={13} anchor="end" mono tone={saving ? "amber" : loading ? "accent" : undefined} sub={!saving && !loading}>
              {v}
            </Label>
          </g>
        ))}
        <Cell x={x + 12} y={y + (c ? 130 : 124)} w={w - 24} h={26} value={`${c ? "" : "own "}stack ${who === "A" ? "0x0019xxxx" : "0x0057xxxx"}`} size={13} tone="teal" mono={false} />
      </g>
    );
  };
  const coreBox = (x: number, y: number, w: number, h: number) => (
    <g>
      <Box x={x} y={y} w={w} h={h} tone={core ? "green" : "amber"} active />
      <Label x={x + 12} y={y + 18} size={14} weight={600}>
        CPU core
      </Label>
      <Label x={x + w - 12} y={y + 18} size={13} anchor="end" tone={core ? "green" : "amber"}>
        {core ? `running ${core === TC_REG.A ? "A" : "B"}` : "kernel switching"}
      </Label>
      {(["EIP", "ESP", "EAX"] as const).map((r, k) => (
        <g key={r}>
          <Label x={x + 12} y={y + 46 + k * 24} size={13} mono weight={600}>
            {r}
          </Label>
          <Label x={x + w - 12} y={y + 46 + k * 24} size={14} anchor="end" mono>
            {core ? core[r] : "..."}
          </Label>
        </g>
      ))}
    </g>
  );
  const segs = [
    { t: "A runs", w: 3, tone: "green" as Tone, at: [0, 1] },
    { t: "switch", w: 1.4, tone: "amber" as Tone, at: [2, 3] },
    { t: "B runs", w: 3, tone: "accent" as Tone, at: [4] },
    { t: "switch", w: 1.4, tone: "amber" as Tone, at: [5] },
    { t: "A runs", w: 2, tone: "green" as Tone, at: [5] },
  ];
  const tlY = c ? 452 : 286;
  const tlX = c ? 8 : 16;
  const tlW = c ? 344 : 688;
  const tot = segs.reduce((a, sg) => a + sg.w, 0);
  let acc = 0;
  return (
    <Frame id="threads-context" layout={L} w={c ? WC : W} h={tlY + 54} interactive controls={controls}>
      {!c ? (
        <>
          {ctx("A", 12, 12, 220)}
          {coreBox(256, 24, 208, 112)}
          {ctx("B", 488, 12, 220)}
          <Arrow points={[[256, 70], [234, 70]]} tone="amber" active={i === 2} dim={i !== 2 && i !== 5} />
          <Arrow points={[[234, 100], [256, 100]]} tone="accent" active={i === 5} dim={i !== 5} />
          <Arrow points={[[486, 70], [466, 70]]} tone="accent" active={i === 3} dim={i !== 3} />
          <Arrow points={[[466, 100], [486, 100]]} tone="amber" active={i === 5} dim={i !== 5} />
          <Lines x={360} y={156} lines={["save: core to context", "load: context to core"]} size={13} muted />
          <Box x={12} y={196} w={696} h={60} tone="plain" title="Shared by both threads" sub="code (.text), globals (.data), heap, handles: one process, one address space" />
        </>
      ) : (
        <>
          {ctx("A", 8, 8, 168)}
          {ctx("B", 184, 8, 168)}
          {coreBox(8, 196, 344, 114)}
          <Box x={8} y={326} w={344} h={98} tone="plain" title="Shared by both threads" sub="code, globals, heap, handles: one process, one address space" />
        </>
      )}
      <Label x={tlX} y={tlY - 12} size={13} muted>
        time
      </Label>
      {segs.map((sg, k) => {
        const x = tlX + (acc / tot) * tlW;
        const w = (sg.w / tot) * tlW - 3;
        acc += sg.w;
        const on = sg.at.includes(i) && (k < 4 || i === 5);
        return <Cell key={k} x={x} y={tlY} w={w} h={34} value={c && sg.t === "switch" ? "sw" : sg.t} mono={false} size={13} tone={sg.tone} active={on} solid={on} dim={!on && Math.max(...sg.at) > i} />;
      })}
    </Frame>
  );
}

/* ================================================================== syscall-path */

const SC_LAYERS = [
  { t: "app.exe", s: "call CreateFileW", tone: "violet" as Tone, k: "user" },
  { t: "kernel32.dll", s: "CreateFileW, a thin wrapper", tone: "accent" as Tone, k: "user" },
  { t: "kernelbase.dll", s: "CreateFileW: checks, converts arguments", tone: "accent" as Tone, k: "user" },
  { t: "ntdll.dll", s: "NtCreateFile: mov eax, service number; syscall", tone: "accent" as Tone, k: "user" },
  { t: "System call dispatcher", s: "looks the number up in the service table", tone: "red" as Tone, k: "kernel" },
  { t: "ntoskrnl.exe", s: "NtCreateFile: checks access, opens the object", tone: "red" as Tone, k: "kernel" },
  { t: "I/O manager", s: "builds an I/O request packet (IRP)", tone: "red" as Tone, k: "kernel" },
  { t: "File system driver", s: "NTFS, with filter drivers above it", tone: "red" as Tone, k: "kernel" },
  { t: "Disk driver", s: "talks to the storage hardware", tone: "red" as Tone, k: "kernel" },
];
const SC_STEPS = [
  { at: [0], t: "The program calls the API", d: "app.exe calls CreateFileW through its IAT. This is what the import table and a disassembler show." },
  { at: [1], t: "kernel32.dll", d: "In modern Windows, kernel32's CreateFileW mostly forwards to kernelbase.dll." },
  { at: [2], t: "kernelbase.dll", d: "kernelbase checks and converts the arguments, then calls the native API NtCreateFile in ntdll." },
  { at: [3], t: "ntdll.dll and the syscall", d: "NtCreateFile is a tiny stub: it puts the service number in EAX (it differs between Windows builds) and runs syscall, or sysenter on old 32-bit systems. The CPU switches to ring 0." },
  { at: [4], t: "Into the kernel", d: "The dispatcher finds the service number in the system service table and calls the kernel's NtCreateFile." },
  { at: [5], t: "ntoskrnl does the work", d: "The kernel checks the caller's token against the file's security and creates a file object." },
  { at: [6, 7, 8], t: "Down the driver stack", d: "The I/O manager sends a request through the file system and disk drivers. Procmon's driver sits here as a filter, so it sees the file access however the sample made the call." },
  { at: [0, 1, 2, 3, 4, 5, 6, 7, 8], t: "The status returns", d: "An NTSTATUS such as STATUS_SUCCESS travels back up. ntdll returns it, and kernelbase turns it into a handle or a Win32 error for GetLastError." },
];

export function SyscallPath({ compact }: P) {
  const L = useLayout(compact);
  const c = L.compact;
  const s = useSteps(SC_STEPS.length);
  const i = s.i;
  const st = SC_STEPS[i];
  const controls = (
    <StepControls s={s} title={st.t}>
      {st.d}
    </StepControls>
  );
  const bx = c ? 8 : 150;
  const bw = c ? 310 : 420;
  const bh = c ? 60 : 48;
  const gap = c ? 8 : 6;
  const boundaryAfter = 3;
  const by = (k: number) => 12 + k * (bh + gap) + (k > boundaryAfter ? 24 : 0);
  const h = by(SC_LAYERS.length - 1) + bh + 12;
  const ret = i === SC_STEPS.length - 1;
  return (
    <Frame id="syscall-path" layout={L} w={c ? WC : W} h={h} interactive controls={controls}>
      {!c && (
        <>
          <Label x={16} y={by(0) + 10} size={13} weight={600} tone="accent">
            user mode
          </Label>
          <Label x={16} y={by(0) + 28} size={13} sub>
            ring 3
          </Label>
          <Label x={16} y={by(4) + 10} size={13} weight={600} tone="red">
            kernel mode
          </Label>
          <Label x={16} y={by(4) + 28} size={13} sub>
            ring 0
          </Label>
        </>
      )}
      <line className="dg-boundary" x1={c ? 8 : 16} y1={by(4) - 16} x2={c ? 352 : 704} y2={by(4) - 16} />
      <Label x={c ? 352 : 704} y={by(4) - 28} size={13} anchor="end" tone="amber">
        syscall
      </Label>
      {SC_LAYERS.map((l, k) => {
        const on = st.at.includes(k);
        return (
          <g key={l.t} className={cx("dg-fade", !on && !ret && k > Math.max(...st.at) && "is-dim")}>
            <Box x={bx} y={by(k)} w={bw} h={bh} tone={l.tone} active={on && !ret} align="start" title={l.t} sub={c && k === 7 ? "NTFS. Procmon's filter sees the access here." : l.s} mono={k < 4 || k === 5} titleSize={13} subSize={13} />
          </g>
        );
      })}
      {SC_LAYERS.slice(0, -1).map((_, k) => (
        <Arrow key={k} points={[[bx + bw + 14, by(k) + bh / 2], [bx + bw + 14, by(k + 1) + bh / 2]]} tone={ret ? "neutral" : "accent"} dim={!ret && k >= Math.max(...st.at)} start={ret} end={!ret} />
      ))}
      {ret && <Badge x={bx + bw + 24} y={by(4) - 16} text={c ? "status" : "NTSTATUS back up"} tone="green" />}
      <g className={cx("dg-fade", i < 6 && "is-dim")} style={{ display: c ? "none" : undefined }}>
        <Badge x={c ? 352 : 704} y={by(7) + bh / 2} text={c ? "Procmon" : "Procmon filter"} tone="amber" anchor="end" />
      </g>
    </Frame>
  );
}
