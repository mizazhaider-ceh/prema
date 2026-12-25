/** Regshot-style snapshots of the lab VM: a clean "before", and the changes a run leaves behind. */
import type { FileEntry, RegChange, RegValue, Snapshot, TagTruth } from "./types";
import type { Rng } from "./rng";
import { createRng } from "./rng";
import { VM } from "./system";

export const HKU = `HKU\\${VM.sid}`;
export const HKU_CLASSES = `HKU\\${VM.sid}_Classes`;

/** Procmon shows HKCU; Regshot walks HKU\<SID>. */
export function toRegshotPath(path: string): string {
  if (path.startsWith("HKCU\\Software\\Classes\\")) return HKU_CLASSES + path.slice("HKCU\\Software\\Classes".length);
  if (path.startsWith("HKCU\\")) return HKU + path.slice(4);
  return path;
}

const RUN_LM = "HKLM\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\Run";
const RUN_CU = `${HKU}\\Software\\Microsoft\\Windows\\CurrentVersion\\Run`;
const TASKS = "HKLM\\SOFTWARE\\Microsoft\\Windows NT\\CurrentVersion\\Schedule\\TaskCache";
const BAM = `HKLM\\SYSTEM\\CurrentControlSet\\Services\\bam\\State\\UserSettings\\${VM.sid}`;
const TCPIP = `HKLM\\SYSTEM\\CurrentControlSet\\Services\\Tcpip\\Parameters\\Interfaces\\${VM.ifaceGuid}`;
const SEED = "HKLM\\SOFTWARE\\Microsoft\\Cryptography\\RNG";
const DEF_SCAN = "HKLM\\SOFTWARE\\Microsoft\\Windows Defender\\Scan";
const DEF_SIG = "HKLM\\SOFTWARE\\Microsoft\\Windows Defender\\Signature Updates";
const BAGS = `${HKU_CLASSES}\\Local Settings\\Software\\Microsoft\\Windows\\Shell\\BagMRU`;
const MUICACHE = `${HKU_CLASSES}\\Local Settings\\Software\\Microsoft\\Windows\\Shell\\MuiCache`;
const FEATURE = `${HKU}\\Software\\Microsoft\\Windows\\CurrentVersion\\Explorer\\FeatureUsage\\AppSwitched`;
const SESSION_WIN = `${HKU}\\Software\\Microsoft\\Windows\\CurrentVersion\\Explorer\\SessionInfo\\1\\ApplicationViewManagement\\W32:0000000000040212`;
const MPLOG = "C:\\ProgramData\\Microsoft\\Windows Defender\\Support\\MPLog-20261201-101010.log";
const EDB = "C:\\ProgramData\\Microsoft\\Search\\Data\\Applications\\Windows\\Windows.edb";
const TMP_OLD = `${VM.temp}\\~DF3A1B07C2E4F5D6.TMP`;

export const EXISTING_TASKS = ["{0E8F3D5B-7A21-4C6E-9B2D-1F4A6C8E0B3D}", "{2B6D9F1A-3C5E-4A7B-8D0F-6E1A3C5B7D9F}", "{5F1A3C7E-9B2D-4E6F-8A0C-2D4F6A8C0E1B}", "{8C0E2A4B-6D8F-4B1A-9C3E-5F7A9B1D3E5F}"];
const TASK_NAMES = ["\\Microsoft\\Windows\\Defrag\\ScheduledDefrag", "\\Microsoft\\Windows\\WindowsUpdate\\Scheduled Start", "\\Microsoft\\Windows\\Diagnosis\\Scheduled", "\\Microsoft\\Windows\\Maintenance\\WinSAT"];

const sz = (data: string): RegValue => ({ type: "REG_SZ", data });
const dw = (n: number): RegValue => ({ type: "REG_DWORD", data: String(n) });
const bin = (data: string): RegValue => ({ type: "REG_BINARY", data });

/** \Device\HarddiskVolume2\ path as bam records it */
const devicePath = (p: string) => "\\Device\\HarddiskVolume2" + p.slice(2);

export function baseSnapshot(sampleFiles: { path: string; size: number }[], time: string): Snapshot {
  const r = createRng(0x5eed1001);
  const keys = new Set<string>();
  const values = new Map<string, RegValue>();
  const files = new Map<string, FileEntry>();
  const key = (k: string) => {
    // add every parent so the tree is complete
    const parts = k.split("\\");
    for (let i = 1; i <= parts.length; i++) keys.add(parts.slice(0, i).join("\\"));
  };
  const val = (k: string, name: string, v: RegValue) => { key(k); values.set(`${k}\\${name}`, v); };

  val(RUN_LM, "SecurityHealth", { type: "REG_EXPAND_SZ", data: "%windir%\\system32\\SecurityHealthSystray.exe" });
  key("HKLM\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\RunOnce");
  key("HKLM\\SOFTWARE\\WOW6432Node\\Microsoft\\Windows\\CurrentVersion\\Run");
  val(RUN_CU, "OneDrive", sz("\"C:\\Users\\lab\\AppData\\Local\\Microsoft\\OneDrive\\OneDrive.exe\" /background"));
  key(`${HKU}\\Software\\Microsoft\\Windows\\CurrentVersion\\RunOnce`);
  val(`${HKU}\\Software\\Microsoft\\Windows\\CurrentVersion\\Explorer\\Advanced`, "Hidden", dw(2));
  val(`${HKU}\\Software\\Microsoft\\Windows\\CurrentVersion\\Explorer\\Advanced`, "HideFileExt", dw(0));
  val(`${HKU}\\Software\\MIHx01\\Trainer`, "Mode", sz("selftest"));
  val(`${HKU}\\Software\\MIHx01\\Trainer`, "LogLevel", dw(2));
  EXISTING_TASKS.forEach((g, i) => {
    val(`${TASKS}\\Tasks\\${g}`, "Path", sz(TASK_NAMES[i]));
    val(`${TASKS}\\Tasks\\${g}`, "Triggers", bin("17 00 00 00 00 00 00 00 " + r.hex(16)));
    val(`${TASKS}\\Tasks\\${g}`, "DynamicInfo", bin("03 00 00 00 " + r.hex(24)));
    val(`${TASKS}\\Tree${TASK_NAMES[i]}`, "Id", sz(g));
  });
  val(BAM, "\\Device\\HarddiskVolume2\\Windows\\explorer.exe", bin(r.hex(8) + " 00 00 00 00 00 00 00 00 00 00 00 00 00 00 00 00 02 00 00 00 00 00 00 00"));
  val(BAM, "\\Device\\HarddiskVolume2\\Windows\\System32\\cmd.exe", bin(r.hex(8) + " 00 00 00 00 00 00 00 00 00 00 00 00 00 00 00 00 02 00 00 00 00 00 00 00"));
  val(BAM, "Version", dw(1));
  val(TCPIP, "DhcpIPAddress", sz(VM.ip));
  val(TCPIP, "DhcpNameServer", sz(VM.dnsServer));
  val(TCPIP, "LeaseObtainedTime", dw(1798104200));
  val(TCPIP, "T1", dw(1798106000));
  val(TCPIP, "T2", dw(1798107350));
  val(SEED, "Seed", bin(r.hex(80)));
  val(DEF_SCAN, "LastScanRun", bin(r.hex(8)));
  val(DEF_SIG, "SignaturesLastUpdated", bin(r.hex(8)));
  val(BAGS, "MRUListEx", bin("00 00 00 00 01 00 00 00 FF FF FF FF"));
  val(BAGS, "NodeSlots", bin("02 02 02 02"));
  val(MUICACHE, "C:\\Windows\\System32\\cmd.exe.FriendlyAppName", sz("Windows Command Processor"));
  val(FEATURE, "Microsoft.Windows.Explorer", dw(41));
  val(SESSION_WIN, "VirtualDesktop", bin(r.hex(24)));
  // filler: the rest of a registry that does not change
  const svc = ["AFD", "BITS", "CryptSvc", "Dhcp", "Dnscache", "EventLog", "LanmanServer", "LanmanWorkstation", "mpssvc", "Netlogon", "Schedule", "SecurityHealthService", "Themes", "W32Time", "WinDefend", "Winmgmt", "WSearch", "wuauserv"];
  for (const s of svc) {
    const k = `HKLM\\SYSTEM\\CurrentControlSet\\Services\\${s}`;
    val(k, "Start", dw(r.pick([2, 3, 4])));
    val(k, "Type", dw(r.pick([16, 32])));
    val(k, "ImagePath", { type: "REG_EXPAND_SZ", data: `%SystemRoot%\\System32\\svchost.exe -k ${r.pick(["netsvcs", "LocalService", "NetworkService"])} -p` });
  }
  for (let i = 0; i < 120; i++) {
    const g = `{${r.hex(4).replace(/ /g, "")}-${r.hex(2).replace(/ /g, "")}-${r.hex(2).replace(/ /g, "")}-${r.hex(2).replace(/ /g, "")}-${r.hex(6).replace(/ /g, "")}}`;
    val(`HKLM\\SOFTWARE\\Classes\\CLSID\\${g}\\InprocServer32`, "(Default)", { type: "REG_EXPAND_SZ", data: `%SystemRoot%\\System32\\${r.pick(["shell32.dll", "ole32.dll", "propsys.dll", "windows.storage.dll"])}` });
  }
  const filesBase: [string, number][] = [
    ["C:\\Windows\\Prefetch\\CMD.EXE-0BD30981.pf", 3846],
    ["C:\\Windows\\Prefetch\\EXPLORER.EXE-D5E97654.pf", 61240],
    ["C:\\Windows\\Prefetch\\PROCMON64.EXE-A1F3B2C9.pf", 12422],
    ["C:\\Windows\\Prefetch\\PROCEXP64.EXE-5B7C9D1E.pf", 10880],
    [MPLOG, 1_048_220],
    [EDB, 33_554_432],
    [TMP_OLD, 16384],
    ["C:\\Users\\lab\\Desktop\\notes.txt", 812],
    ["C:\\Users\\lab\\Documents\\lab-checklist.txt", 1460],
    ["C:\\ProgramData\\Microsoft\\Windows\\Start Menu\\Programs\\StartUp\\desktop.ini", 174],
    ["C:\\Users\\lab\\AppData\\Roaming\\Microsoft\\Windows\\Start Menu\\Programs\\Startup\\desktop.ini", 174],
    ...sampleFiles.map((f) => [f.path, f.size] as [string, number]),
  ];
  for (const [p, size] of filesBase) files.set(p, { size, mtime: "2026-12-24 09:12:44" });
  for (const d of ["C:\\Users\\lab\\AppData\\Roaming", "C:\\Users\\lab\\AppData\\Local", VM.temp, VM.samples, "C:\\Windows\\Prefetch", "C:\\ProgramData\\Microsoft\\Windows Defender"]) files.set(d, { size: 0, mtime: "2026-12-24 09:12:44", dir: true });
  return { label: "1st shot", time, keys, values, files };
}

export interface TaggedChange {
  change: RegChange;
  tag: TagTruth;
  /** a later time stamp for modified files */
  mtime?: string;
}

const NOISE = {
  seed: "Windows refreshes this random number seed on its own. Seen in every diff.",
  lease: "The DHCP client renewed the address lease. Network noise.",
  defender: "Defender updated scan or signature time stamps. Background.",
  bags: "Explorer saved a folder view setting. User interface noise.",
  feature: "Explorer counts window switches. User interface noise.",
  session: "A window closed, so Explorer removed its view state. Noise.",
  mplog: "Defender appends to its own log.",
  edb: "Windows Search updated its index database.",
  tmp: "A temporary file from before the run was cleaned up by Windows.",
  bam: "The Background Activity Moderator recorded that this program ran. Not persistence, but proof of execution.",
  prefetch: "Windows creates a prefetch file the first time a program runs. Not persistence, but proof of execution.",
  muicache: "The shell cached the display name of a program that showed a window. Proof that it ran, not persistence.",
};

/**
 * What plain Windows changes during a run. `images` are programs that ran (they get bam and prefetch entries),
 * `gui` programs that showed a window (MuiCache).
 */
export function windowsNoise(r: Rng, images: string[], gui: string[], stamp: string): TaggedChange[] {
  const n = (why: string): TagTruth => ({ tag: "noise", why });
  const out: TaggedChange[] = [
    { change: { kind: "value", path: SEED, name: "Seed", value: bin(r.hex(80)) }, tag: n(NOISE.seed) },
    { change: { kind: "value", path: TCPIP, name: "LeaseObtainedTime", value: dw(1798104200 + r.int(600, 1800)) }, tag: n(NOISE.lease) },
    { change: { kind: "value", path: TCPIP, name: "T1", value: dw(1798106000 + r.int(600, 1800)) }, tag: n(NOISE.lease) },
    { change: { kind: "value", path: DEF_SCAN, name: "LastScanRun", value: bin(r.hex(8)) }, tag: n(NOISE.defender) },
    { change: { kind: "value", path: BAGS, name: "MRUListEx", value: bin("01 00 00 00 00 00 00 00 FF FF FF FF") }, tag: n(NOISE.bags) },
    { change: { kind: "value", path: FEATURE, name: "Microsoft.Windows.Explorer", value: dw(41 + r.int(1, 4)) }, tag: n(NOISE.feature) },
    { change: { kind: "delKey", path: SESSION_WIN }, tag: n(NOISE.session) },
    { change: { kind: "file", path: MPLOG, size: 1_048_220 + r.int(400, 4000) }, tag: n(NOISE.mplog), mtime: stamp },
    { change: { kind: "file", path: EDB, size: 33_554_432 + 8192 * r.int(1, 6) }, tag: n(NOISE.edb), mtime: stamp },
    { change: { kind: "delFile", path: TMP_OLD }, tag: n(NOISE.tmp) },
  ];
  if (r.chance(0.5)) out.push({ change: { kind: "value", path: DEF_SIG, name: "SignaturesLastUpdated", value: bin(r.hex(8)) }, tag: n(NOISE.defender) });
  for (const img of images) {
    const file = img.split("\\").pop()!.toUpperCase();
    const h = r.hex(4).replace(/ /g, "");
    out.push({ change: { kind: "value", path: BAM, name: devicePath(img), value: bin(r.hex(8) + " 00 00 00 00 00 00 00 00 00 00 00 00 00 00 00 00 00 00 00 00 00 00 00 00") }, tag: n(NOISE.bam) });
    out.push({ change: { kind: "file", path: `C:\\Windows\\Prefetch\\${file}-${h}.pf`, size: r.int(2200, 9800) }, tag: n(NOISE.prefetch) });
  }
  for (const img of gui) out.push({ change: { kind: "value", path: MUICACHE, name: `${img}.FriendlyAppName`, value: sz(img.split("\\").pop()!) }, tag: n(NOISE.muicache) });
  // cmd.exe ran again: its bam time stamp moves
  out.push({ change: { kind: "value", path: BAM, name: "\\Device\\HarddiskVolume2\\Windows\\System32\\cmd.exe", value: bin(r.hex(8) + " 00 00 00 00 00 00 00 00 00 00 00 00 00 00 00 00 02 00 00 00 00 00 00 00") }, tag: n(NOISE.bam) });
  return out;
}

export function cloneSnapshot(s: Snapshot, label: string, time: string): Snapshot {
  return { label, time, keys: new Set(s.keys), values: new Map(s.values), files: new Map(s.files) };
}

export function applyChanges(base: Snapshot, changes: TaggedChange[], label: string, time: string): Snapshot {
  const s = cloneSnapshot(base, label, time);
  const addKey = (k: string) => {
    const parts = k.split("\\");
    for (let i = 1; i <= parts.length; i++) s.keys.add(parts.slice(0, i).join("\\"));
  };
  for (const { change: c, mtime } of changes) {
    switch (c.kind) {
      case "key": addKey(toRegshotPath(c.path)); break;
      case "value": {
        const k = toRegshotPath(c.path);
        addKey(k);
        s.values.set(`${k}\\${c.name}`, c.value);
        break;
      }
      case "delValue": s.values.delete(`${toRegshotPath(c.path)}\\${c.name}`); break;
      case "delKey": {
        const k = toRegshotPath(c.path);
        for (const x of [...s.keys]) if (x === k || x.startsWith(k + "\\")) s.keys.delete(x);
        for (const x of [...s.values.keys()]) if (x.startsWith(k + "\\")) s.values.delete(x);
        break;
      }
      case "file": s.files.set(c.path, { size: c.size, mtime: mtime ?? time, dir: c.dir }); break;
      case "delFile": s.files.delete(c.path); break;
    }
  }
  return s;
}

/** The diff line key a tag refers to: the full registry or file path. */
export function changePath(c: RegChange): string {
  switch (c.kind) {
    case "value": case "delValue": return `${toRegshotPath(c.path)}\\${c.name}`;
    case "key": case "delKey": return toRegshotPath(c.path);
    default: return c.path;
  }
}
