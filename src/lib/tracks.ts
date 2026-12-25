/** Track metadata. Learning order is the order a new learner should follow. */
export type IconName =
  | "start" | "memory" | "windows" | "static" | "cpu" | "graph" | "pulse" | "bug" | "shield";

export interface TrackMeta {
  id: string;
  title: string;
  short: string;
  /** CSS custom property with the track colour */
  color: string;
  description: string;
  icon: IconName;
  /** position in the learning order (1 = first) */
  order: number;
  /** information-architecture group id */
  group: string;
}

export const TRACKS: TrackMeta[] = [
  { id: "foundations", title: "Foundations", short: "Start", color: "var(--track-foundations)", icon: "start", order: 1, group: "start",
    description: "Bits, bytes, hex, text, how programs are built, and a safe lab to work in." },
  { id: "memory", title: "Memory and C", short: "Memory & C", color: "var(--track-memory)", icon: "memory", order: 2, group: "memory",
    description: "Read C like an analyst: pointers, arrays, the stack and heap, and memory bugs." },
  { id: "windows", title: "Windows internals", short: "Windows", color: "var(--track-windows)", icon: "windows", order: 3, group: "windows",
    description: "Processes, threads, virtual memory, the loader, DLLs and the registry." },
  { id: "static", title: "Static analysis", short: "Static", color: "var(--track-static)", icon: "static", order: 4, group: "static",
    description: "Look at a file without running it: hashes, strings, entropy and the PE format." },
  { id: "advanced-static", title: "Disassembly and code reading", short: "Code reading", color: "var(--track-advanced-static)", icon: "graph", order: 5, group: "static",
    description: "Use a disassembler, read control flow graphs and follow data through code." },
  { id: "assembly", title: "Assembly", short: "Assembly", color: "var(--track-assembly)", icon: "cpu", order: 6, group: "assembly",
    description: "x86 registers, instructions, flags, the stack and how C turns into assembly." },
  { id: "dynamic", title: "Dynamic analysis", short: "Dynamic", color: "var(--track-dynamic)", icon: "pulse", order: 7, group: "dynamic",
    description: "Run a sample safely and watch what it does to files, the registry and the network." },
  { id: "debugging", title: "Debugging", short: "Debugging", color: "var(--track-debugging)", icon: "bug", order: 8, group: "debugging",
    description: "Breakpoints, stepping, the debugger layout, exceptions and patching." },
  { id: "malware", title: "Malware analysis", short: "Malware", color: "var(--track-malware)", icon: "shield", order: 9, group: "malware",
    description: "Malware types, the attack lifecycle, persistence, detection and reporting." },
];

export interface TrackGroup { id: string; title: string; tracks: string[]; blurb: string }

export const GROUPS: TrackGroup[] = [
  { id: "start", title: "Start", tracks: ["foundations"], blurb: "The basics everything else uses." },
  { id: "memory", title: "Memory & C", tracks: ["memory"], blurb: "How data lives in memory." },
  { id: "windows", title: "Windows Internals", tracks: ["windows"], blurb: "How Windows runs a program." },
  { id: "static", title: "Static Analysis", tracks: ["static", "advanced-static"], blurb: "Read a file without running it. The biggest area." },
  { id: "assembly", title: "Assembly", tracks: ["assembly"], blurb: "The language the CPU runs." },
  { id: "dynamic", title: "Dynamic Analysis", tracks: ["dynamic"], blurb: "Run it in a lab and watch." },
  { id: "debugging", title: "Debugging", tracks: ["debugging"], blurb: "Stop the program and look inside." },
  { id: "malware", title: "Malware Analysis", tracks: ["malware"], blurb: "Put it all together on real threats." },
];

export const TRACK_BY_ID: Record<string, TrackMeta> = Object.fromEntries(TRACKS.map((t) => [t.id, t]));

export function trackMeta(id: string): TrackMeta {
  return TRACK_BY_ID[id] ?? { id, title: humanize(id), short: humanize(id), color: "var(--accent)", description: "", icon: "start", order: 99, group: "start" };
}

export function humanize(id: string): string {
  const s = id.replace(/^lab-/, "").replace(/-/g, " ");
  return s.charAt(0).toUpperCase() + s.slice(1);
}
