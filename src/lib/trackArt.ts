/** Banner art for each track (the owner's MIHx01 artwork), compressed to 1280x720 WebP and inlined in the build. */
import foundations from "../assets/img/tracks/foundations.webp";
import memory from "../assets/img/tracks/memory.webp";
import windows from "../assets/img/tracks/windows.webp";
import staticArt from "../assets/img/tracks/static.webp";
import advancedStatic from "../assets/img/tracks/advanced-static.webp";
import assembly from "../assets/img/tracks/assembly.webp";
import dynamic from "../assets/img/tracks/dynamic.webp";
import debugging from "../assets/img/tracks/debugging.webp";
import malware from "../assets/img/tracks/malware.webp";

export interface TrackArt {
  src: string;
  /** banner number printed on the art, in learning order */
  num: string;
  /** CSS variable with the banner's neon colour (glows, rings and bars on dark surfaces only) */
  glow: string;
  /** short keyword line printed on the banner, also used as the image's text alternative */
  keywords: string;
  /** one short word for the hero reel tab */
  tab: string;
}

export const TRACK_ART: Record<string, TrackArt> = {
  foundations: { src: foundations, num: "01", glow: "var(--art-foundations)", keywords: "Bits, bytes, hex, programs", tab: "Basics" },
  memory: { src: memory, num: "02", glow: "var(--art-memory)", keywords: "Pointers, stack, heap, bugs", tab: "Memory" },
  windows: { src: windows, num: "03", glow: "var(--art-windows)", keywords: "Processes, threads, loader, DLLs", tab: "Windows" },
  static: { src: staticArt, num: "04", glow: "var(--art-static)", keywords: "Hashes, strings, entropy, PE", tab: "Static" },
  "advanced-static": { src: advancedStatic, num: "05", glow: "var(--art-advanced-static)", keywords: "Disassembler, control flow, data flow", tab: "Code" },
  assembly: { src: assembly, num: "06", glow: "var(--art-assembly)", keywords: "x86, registers, flags, stack", tab: "Assembly" },
  dynamic: { src: dynamic, num: "07", glow: "var(--art-dynamic)", keywords: "Run, monitor, files, registry, network", tab: "Dynamic" },
  debugging: { src: debugging, num: "08", glow: "var(--art-debugging)", keywords: "Breakpoints, stepping, exceptions, patching", tab: "Debug" },
  malware: { src: malware, num: "09", glow: "var(--art-malware)", keywords: "Types, lifecycle, persistence, reporting", tab: "Malware" },
};

/** Tracks in banner order (01 to 09), which is also the learning order of the banners. */
export const ART_ORDER = ["foundations", "memory", "windows", "static", "advanced-static", "assembly", "dynamic", "debugging", "malware"];

export function artAlt(trackId: string, title: string): string {
  const a = TRACK_ART[trackId];
  return a ? `Track ${a.num} banner, ${title}: ${a.keywords}. A masked analyst in a hooded jacket with the MIHx01 eagle.` : title;
}
