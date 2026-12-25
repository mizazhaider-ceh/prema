/**
 * Background activity of a normal Windows 10 VM. It is what makes filtering matter.
 * Every template carries a short note that explains why the event happens without the sample.
 */
import type { Story, P } from "./builder";
import { regDetail } from "./builder";
import type { Rng } from "./rng";
import { MS, SEC } from "./rng";
import { VM } from "./system";

const T = (name: string, pid: number, ...tids: number[]) => ({ name, pid, tids });
const EXPLORER = T("explorer.exe", 2140, 2144, 2392, 5560, 6012);
const DCOM = T("svchost.exe", 812, 828, 1004);
const WINMGMT = T("svchost.exe", 1440, 1452, 2968);
const SCHEDULE = T("svchost.exe", 1356, 1368, 1712);
const DHCP = T("svchost.exe", 1532, 1544);
const DEFENDER = T("MsMpEng.exe", 2380, 2392, 2460, 3120, 3644);
const SEARCH = T("SearchIndexer.exe", 3052, 3064, 3388);
const BROKER = T("RuntimeBroker.exe", 4416, 4420, 4604);
const SYSTEM = T("System", 4, 72, 96, 148);
const PROCMON = T("Procmon64.exe", 3700, 3704, 3716);
const PROCEXP = T("procexp64.exe", 3780, 3784);
const LSASS = T("lsass.exe", 692, 704);

type Thr = ReturnType<typeof T>;
const th = (rng: Rng, t: Thr): P => ({ name: t.name, pid: t.pid, tid: rng.pick(t.tids) });

export interface NoiseContext {
  /** names in the sample folder, for Explorer's folder listing */
  folderListing: string[];
  /** conhost of the analyst's cmd.exe */
  conhost: { pid: number; tid: number };
}

const ADV = [["Hidden", "2"], ["HideFileExt", "0"], ["ShowSuperHidden", "0"], ["TaskbarAnimations", "1"], ["ShowCompColor", "1"], ["DontPrettyPath", "0"], ["IconsOnly", "0"]] as const;
const CLSIDS = ["{9E175B6D-F52A-11D8-B9A5-505054503030}", "{4234D49B-0245-4DF3-B780-3893943456E1}", "{BCDE0395-E52F-467C-8E3D-C4579291692E}", "{0002DF01-0000-0000-C000-000000000046}", "{C2F03A33-21F5-47FA-B4BB-156362A2F239}", "{DCB00C01-570F-4A9B-8D69-199FDBA5723B}"];
const TASK_GUIDS = ["{0E8F3D5B-7A21-4C6E-9B2D-1F4A6C8E0B3D}", "{2B6D9F1A-3C5E-4A7B-8D0F-6E1A3C5B7D9F}", "{5F1A3C7E-9B2D-4E6F-8A0C-2D4F6A8C0E1B}", "{8C0E2A4B-6D8F-4B1A-9C3E-5F7A9B1D3E5F}"];
const SYS_DLLS = ["msi.dll", "wintrust.dll", "crypt32.dll", "uxtheme.dll", "propsys.dll", "windows.storage.dll", "profapi.dll", "cfgmgr32.dll", "dwmapi.dll", "twinapi.appcore.dll"];
const POLICY = ["HKLM\\SOFTWARE\\Policies\\Microsoft\\Windows\\System", "HKLM\\SOFTWARE\\Policies\\Microsoft\\Windows\\Explorer", "HKCU\\Software\\Policies\\Microsoft\\Windows\\CurrentVersion\\Explorer", "HKLM\\SOFTWARE\\Policies\\Microsoft\\Windows Defender\\Real-Time Protection", "HKLM\\SOFTWARE\\Policies\\Microsoft\\Windows\\DataCollection"];
const EDB = "C:\\ProgramData\\Microsoft\\Search\\Data\\Applications\\Windows\\Windows.edb";
const ADV_KEY = "HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Explorer\\Advanced";
const USERASSIST = "HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Explorer\\UserAssist\\{CEBFF5CD-ACE2-4F4F-9178-9926F41749EA}\\Count";

type Template = (s: Story, r: Rng, ctx: NoiseContext) => void;

const N = {
  explorer: "Explorer reads its own view settings all the time. Every Windows desktop does this.",
  explorerDir: "Explorer refreshes the folder window that is open on screen. It lists files; it does not run them.",
  userAssist: "Explorer updates its usage counters (UserAssist, ROT13 names) on its own schedule.",
  bags: "Explorer stores folder view state (BagMRU) when windows change.",
  reparse: "Old folder names such as 'Application Data' are junctions: REPARSE, then the real folder denies listing. Normal.",
  com: "COM activation: Windows looks up class registrations while services start objects.",
  policy: "Services check policy keys. On a lab VM most policies are not set, so NAME NOT FOUND is normal.",
  tcpip: "Network services read the adapter configuration.",
  dhcp: "The DHCP client refreshes the address lease.",
  schedule: "The Task Scheduler service reads and updates its own tasks (TaskCache) when tasks run. Background, not the sample.",
  defender: "Microsoft Defender reads its settings and updates its scan cache.",
  defenderScan: "Defender scans a file that was just written. It reads; it does not create. The writer is someone else.",
  defenderSys: "Defender scans system files in the background.",
  search: "Windows Search updates its index database.",
  fastio: "Advanced output (IRP_MJ_ and FASTIO_ operations); hidden by Procmon's default filters.",
  broker: "RuntimeBroker handles permissions for Store apps.",
  system: "The kernel (System, PID 4) flushes registry hives and NTFS metadata. Hidden by the default filters.",
  procmon: "Procmon's own activity. Hidden by the default filters.",
  procexp: "Process Explorer polling the system. Hidden by the default filters.",
  lsass: "The Local Security Authority reads its configuration.",
  profiling: "Profiling events (thread CPU samples). Hidden by the default filters.",
  conhost: "The console host of the analyst's cmd.exe reads console settings.",
  thread: "Service thread pools grow and shrink all the time.",
};

function pick2<T>(r: Rng, xs: readonly T[]): T { return r.pick(xs); }

const templates: [Template, number][] = [
  [(s, r) => {
    s.noise = N.explorer; const p = th(r, EXPLORER); const [name, v] = pick2(r, ADV);
    s.regOpen(p, ADV_KEY); s.regQuery(p, `${ADV_KEY}\\${name}`, "REG_DWORD", v); s.regQuery(p, `${ADV_KEY}\\${pick2(r, ADV)[0]}`, "REG_DWORD", "0"); s.regClose(p, ADV_KEY);
  }, 7],
  [(s, r) => {
    s.noise = N.explorer; const p = th(r, EXPLORER);
    const k = "HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Explorer\\User Shell Folders";
    s.regOpen(p, k); s.regQuery(p, `${k}\\Desktop`, "REG_EXPAND_SZ", "%USERPROFILE%\\Desktop", { twoStep: true }); s.regClose(p, k);
  }, 4],
  [(s, r, ctx) => {
    s.noise = N.explorerDir; const p = th(r, EXPLORER);
    s.fileCreate(p, VM.samples, { access: "Read Data/List Directory, Synchronize", options: "Directory, Synchronous IO Non-Alert", share: "Read, Write, Delete" });
    const list = [".", "..", ...ctx.folderListing].map((n, i) => `${i + 1}: ${n}`).join(", ");
    s.ev(p, "QueryDirectory", `${VM.samples}\\*`, "SUCCESS", `Filter: *, ${list}`);
    s.ev(p, "QueryDirectory", VM.samples, "NO MORE ENTRIES", "");
    s.fileClose(p, VM.samples);
  }, 2],
  [(s, r) => {
    s.noise = N.explorerDir; const p = th(r, EXPLORER);
    s.fileCreate(p, `${VM.samples}\\desktop.ini`, { result: "NAME NOT FOUND", access: "Generic Read" });
  }, 2],
  [(s, r) => {
    s.noise = N.userAssist; const p = th(r, EXPLORER);
    s.regOpen(p, USERASSIST, "SUCCESS", "Read/Write");
    s.ev(p, "RegSetValue", `${USERASSIST}\\HRZR_PGYFRFFVBA`, "SUCCESS", regDetail("REG_BINARY", "00 00 00 00 " + r.hex(15)));
    s.regClose(p, USERASSIST);
  }, 1],
  [(s, r) => {
    s.noise = N.bags; const p = th(r, EXPLORER);
    const k = "HKCU\\Software\\Classes\\Local Settings\\Software\\Microsoft\\Windows\\Shell\\BagMRU";
    s.regOpen(p, k, "SUCCESS", "Read/Write"); s.regQuery(p, `${k}\\NodeSlots`, "REG_BINARY", "02 02 02 02", { twoStep: true });
    s.ev(p, "RegSetValue", `${k}\\MRUListEx`, "SUCCESS", regDetail("REG_BINARY", "01 00 00 00 00 00 00 00 FF FF FF FF")); s.regClose(p, k);
  }, 1],
  [(s, r) => {
    s.noise = N.reparse; const p = th(r, EXPLORER);
    s.fileCreate(p, `${VM.localAppData}\\Application Data`, { result: "REPARSE", access: "Read Data/List Directory, Synchronize", options: "Directory, Synchronous IO Non-Alert" });
    s.fileCreate(p, VM.localAppData + "\\Application Data", { result: "ACCESS DENIED", access: "Read Data/List Directory, Synchronize", options: "Directory, Synchronous IO Non-Alert" });
  }, 1],
  [(s, r) => {
    s.noise = N.com; const p = th(r, DCOM); const id = r.pick(CLSIDS);
    const k = `HKLM\\SOFTWARE\\Classes\\CLSID\\${id}`;
    const found = r.chance(0.7);
    s.regOpen(p, k, found ? "SUCCESS" : "NAME NOT FOUND");
    if (found) { s.regOpen(p, `${k}\\InprocServer32`); s.regQuery(p, `${k}\\InprocServer32\\(Default)`, "REG_EXPAND_SZ", `%SystemRoot%\\System32\\${r.pick(SYS_DLLS)}`, { twoStep: r.chance(0.4) }); s.regClose(p, `${k}\\InprocServer32`); s.regClose(p, k); }
  }, 5],
  [(s, r) => {
    s.noise = N.policy; const p = th(r, r.chance(0.5) ? WINMGMT : DCOM);
    s.regOpen(p, r.pick(POLICY), "NAME NOT FOUND");
  }, 4],
  [(s, r) => {
    s.noise = N.tcpip; const p = th(r, WINMGMT);
    const k = `HKLM\\System\\CurrentControlSet\\Services\\Tcpip\\Parameters\\Interfaces\\${VM.ifaceGuid}`;
    s.regOpen(p, k); s.regQuery(p, `${k}\\DhcpIPAddress`, "REG_SZ", VM.ip, { twoStep: true }); s.regQuery(p, `${k}\\DhcpNameServer`, "REG_SZ", VM.dnsServer); s.regClose(p, k);
  }, 3],
  [(s, r) => {
    s.noise = N.dhcp; const p = th(r, DHCP);
    const k = `HKLM\\System\\CurrentControlSet\\Services\\Tcpip\\Parameters\\Interfaces\\${VM.ifaceGuid}`;
    s.regOpen(p, k, "SUCCESS", "Read/Write"); s.regQuery(p, `${k}\\LeaseObtainedTime`, "REG_DWORD", String(1798106400 + r.int(0, 900))); s.regClose(p, k);
  }, 1],
  [(s, r) => {
    s.noise = N.schedule; const p = th(r, SCHEDULE); const g = r.pick(TASK_GUIDS);
    const k = `HKLM\\SOFTWARE\\Microsoft\\Windows NT\\CurrentVersion\\Schedule\\TaskCache\\Tasks\\${g}`;
    s.regOpen(p, k); s.regQuery(p, `${k}\\DynamicInfo`, "REG_BINARY", "03 00 00 00 " + r.hex(24));
    if (r.chance(0.35)) s.ev(p, "RegSetValue", `${k}\\DynamicInfo`, "SUCCESS", regDetail("REG_BINARY", "03 00 00 00 " + r.hex(24)));
    s.regClose(p, k);
    if (r.chance(0.4)) { const f = `C:\\Windows\\System32\\Tasks\\Microsoft\\Windows\\${r.pick(["Defrag\\ScheduledDefrag", "WindowsUpdate\\Scheduled Start", "Diagnosis\\Scheduled"])}`; s.fileCreate(p, f); s.fileRead(p, f, 0, r.int(2400, 4200)); s.fileClose(p, f); }
  }, 2],
  [(s, r) => {
    s.noise = N.defender; const p = th(r, DEFENDER);
    const k = "HKLM\\SOFTWARE\\Microsoft\\Windows Defender\\Real-Time Protection";
    s.regOpen(p, k); s.regQuery(p, `${k}\\DisableRealtimeMonitoring`, null); s.regQuery(p, `${k}\\DisableBehaviorMonitoring`, null); s.regClose(p, k);
    if (r.chance(0.5)) { const u = "HKLM\\SOFTWARE\\Microsoft\\Windows Defender\\Signature Updates"; s.regOpen(p, u); s.regQuery(p, `${u}\\SignaturesLastUpdated`, "REG_BINARY", r.hex(8)); s.regClose(p, u); }
  }, 4],
  [(s, r) => {
    s.noise = N.defender; const p = th(r, DEFENDER);
    const f = `C:\\ProgramData\\Microsoft\\Windows Defender\\Scans\\History\\CacheManager\\${r.pick(["5C3E1F2A", "A71B0D2C", "3E9F4B1D"])}-0.bin`;
    s.fileCreate(p, f, { access: "Generic Read/Write", disposition: "OpenIf", share: "Read" }); s.fileWrite(p, f, r.int(1, 40) * 4096, 4096); s.fileClose(p, f);
  }, 2],
  [(s, r) => {
    s.noise = N.defenderSys; const p = th(r, DEFENDER); const f = `C:\\Windows\\System32\\${r.pick(SYS_DLLS)}`;
    const denied = r.chance(0.08);
    s.fileCreate(p, f, { result: denied ? "ACCESS DENIED" : "SUCCESS", access: "Generic Read", share: "Read, Write, Delete" });
    if (!denied) { s.fileQuery(p, f, "QueryStandardInformationFile"); s.fileRead(p, f, 0, 65536); s.fileClose(p, f); }
  }, 3],
  [(s, r) => {
    s.noise = N.search; const p = th(r, SEARCH);
    const off = r.int(10, 9000) * 8192;
    if (r.chance(0.5)) s.fileRead(p, EDB, off, 8192); else s.fileWrite(p, EDB, off, 8192);
    if (r.chance(0.3)) { const k = "HKLM\\SOFTWARE\\Microsoft\\Windows Search\\Gather\\Windows\\SystemIndex"; s.regOpen(p, k); s.regQuery(p, `${k}\\StartPage`, "REG_DWORD", String(r.int(1, 40))); s.regClose(p, k); }
  }, 5],
  [(s, r) => {
    s.noise = N.fastio; const p = th(r, SEARCH);
    s.ev(p, "FASTIO_NETWORK_QUERY_OPEN", EDB, "FAST IO DISALLOWED", "");
    s.ev(p, "IRP_MJ_CLOSE", EDB, "SUCCESS", "");
  }, 2],
  [(s, r) => {
    s.noise = N.broker; const p = th(r, BROKER);
    const k = "HKCU\\Software\\Classes\\Local Settings\\Software\\Microsoft\\Windows\\CurrentVersion\\AppModel\\SystemAppData\\Microsoft.Windows.ShellExperienceHost_cw5n1h2txyewy";
    s.regOpen(p, k, r.chance(0.6) ? "NAME NOT FOUND" : "SUCCESS");
  }, 3],
  [(s, r) => {
    s.noise = N.system; const p = th(r, SYSTEM);
    const f = r.pick(["C:\\Windows\\System32\\config\\SOFTWARE.LOG1", "C:\\Windows\\System32\\config\\SYSTEM.LOG1", "C:\\$LogFile", "C:\\$Mft", "C:\\pagefile.sys", "C:\\Users\\lab\\NTUSER.DAT.LOG1"]);
    s.fileWrite(p, f, r.int(1, 4000) * 4096, r.pick([4096, 8192, 16384]));
  }, 5],
  [(s, r) => {
    s.noise = N.procmon; const p = th(r, PROCMON);
    const k = "HKCU\\Software\\Sysinternals\\Process Monitor";
    s.regOpen(p, k); s.regQuery(p, `${k}\\HistoryDepth`, "REG_DWORD", "199"); s.regClose(p, k);
    if (r.chance(0.5)) { const f = "C:\\Windows\\System32\\dbghelp.dll"; s.fileCreate(p, f); s.fileRead(p, f, r.int(0, 300) * 4096, 4096); s.fileClose(p, f); }
  }, 6],
  [(s, r) => {
    s.noise = N.procexp; const p = th(r, PROCEXP);
    s.regOpen(p, "HKLM\\SYSTEM\\CurrentControlSet\\Control\\Session Manager\\Environment"); s.regQuery(p, "HKLM\\SYSTEM\\CurrentControlSet\\Control\\Session Manager\\Environment\\PROCESSOR_ARCHITECTURE", "REG_SZ", "AMD64");
  }, 3],
  [(s, r) => {
    s.noise = N.lsass; const p = th(r, LSASS);
    const k = "HKLM\\SYSTEM\\CurrentControlSet\\Control\\Lsa"; s.regOpen(p, k); s.regQuery(p, `${k}\\LmCompatibilityLevel`, null); s.regClose(p, k);
  }, 1],
  [(s, r) => {
    s.noise = N.profiling; const p = th(r, r.pick([WINMGMT, DEFENDER, EXPLORER]));
    s.ev(p, "Thread Profiling", "", "SUCCESS", `User Time: 0.0${r.int(0, 9)}00000, Kernel Time: 0.0156250, Context Switches: ${r.int(2, 90)}`);
  }, 2],
  [(s, r, ctx) => {
    s.noise = N.conhost; const p: P = { name: "conhost.exe", pid: ctx.conhost.pid, tid: ctx.conhost.tid };
    const k = "HKCU\\Console"; s.regOpen(p, k); s.regQuery(p, `${k}\\${r.pick(["QuickEdit", "CursorSize", "FaceName", "WindowSize"])}`, "REG_DWORD", "1"); s.regClose(p, k);
  }, 1],
  [(s, r) => {
    s.noise = N.thread; const t = r.pick([WINMGMT, DCOM, DEFENDER, SEARCH]); const p = th(r, t); const nt = 6000 + r.int(0, 3000) * 4;
    s.ev(p, r.chance(0.5) ? "Thread Create" : "Thread Exit", "", "SUCCESS", `Thread ID: ${nt}`);
  }, 2],
];

/** Defender reading every file the sample wrote, shortly after it was closed */
export function defenderScans(s: Story, r: Rng, files: { path: string; t: number; size: number }[]) {
  for (const f of files) {
    s.at(f.t + r.int(6, 40) * MS);
    s.noise = N.defenderScan;
    const p = th(r, DEFENDER);
    s.fileCreate(p, f.path, { access: "Generic Read", share: "Read, Write, Delete" });
    s.fileQuery(p, f.path, "QueryStandardInformationFile");
    s.fileRead(p, f.path, 0, Math.min(f.size, 65536));
    s.fileClose(p, f.path);
  }
  s.noise = null;
}

/** Add background events until `count` noise events exist between t0 and t1. */
export function addNoise(s: Story, r: Rng, t0: number, t1: number, count: number, ctx: NoiseContext) {
  const startLen = s.events.length;
  // bursts are spread evenly with jitter, so every part of the run has background traffic
  const est = Math.max(1, Math.round(count / 3.4));
  let i = 0;
  while (s.events.length - startLen < count) {
    const frac = ((i % est) + r.next()) / est;
    s.at(Math.floor(t0 + frac * (t1 - t0)));
    const tpl = r.weighted(templates);
    tpl(s, r, ctx);
    i++;
  }
  s.events.splice(startLen + count);
  s.noise = null;
}

export const NOISE_NOTES = N;
export { SEC };
