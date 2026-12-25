/** Pieces every scenario uses: sample modules, the 32-bit start-up, network background, the samples folder. */
import type { ModuleInfo, ProcInfo } from "./types";
import type { P, Story } from "./builder";
import type { Rng } from "./rng";
import { MS, SEC } from "./rng";
import { VM, WOW, WOW_LAYER, SYS64, mod } from "./system";

/** What the lab's samples folder holds in every scenario (synthetic, harmless training programs). */
export const SAMPLE_FILES = [
  { path: `${VM.samples}\\notes_sync.exe`, size: 118_784 },
  { path: `${VM.samples}\\notes_helper.exe`, size: 40_960 },
  { path: `${VM.samples}\\invoice_viewer.exe`, size: 233_472 },
  { path: `${VM.samples}\\trainer01.exe`, size: 61_440 },
  { path: `${VM.samples}\\README-lab.txt`, size: 1_204 },
];

export const FOLDER_LISTING = SAMPLE_FILES.map((f) => f.path.split("\\").pop()!);

export function sampleModule(path: string, size: number, description: string, company = ""): ModuleInfo {
  return { name: path.split("\\").pop()!, path, base: 0x00400000, size, description, company, signed: false };
}

/** A deterministic, clearly synthetic SHA-256 (64 hex digits). It is not the hash of any real file. */
export function synthSha256(r: Rng): string {
  let out = "";
  for (let i = 0; i < 32; i++) out += r.int(0, 255).toString(16).padStart(2, "0");
  return out;
}

/** The first image loads of a 32-bit program on 64-bit Windows: the image, 64-bit ntdll, the WOW64 layer, 32-bit ntdll, kernel32, KernelBase. */
export function wowStartup(s: Story, p: P, image: ModuleInfo) {
  s.loadImages(p, [image, mod(SYS64.ntdll)], 120);
  s.loadImages(p, WOW_LAYER.map(mod), 90);
  s.loadImages(p, [mod(WOW.ntdll), mod(WOW.kernel32), mod(WOW.kernelbase)], 140);
}

export function wowDlls(...keys: (keyof typeof WOW)[]): ModuleInfo[] {
  return keys.map((k) => mod(WOW[k]));
}

/** Sample process record with the fields most samples share. */
export function sampleProc(p: Partial<ProcInfo> & Pick<ProcInfo, "pid" | "ppid" | "name" | "image" | "cmdline">): ProcInfo {
  return {
    cwd: VM.samples + "\\",
    description: "",
    company: "",
    signed: false,
    integrity: "Medium",
    user: VM.user,
    arch: "32-bit",
    start: 0,
    origin: "sample",
    modules: [],
    handles: [
      { type: "Directory", name: "\\KnownDlls32" },
      { type: "File", name: (p.cwd ?? VM.samples + "\\").replace(/\\$/, ""), access: "0x00100020" },
      { type: "Key", name: "HKLM\\SYSTEM\\ControlSet001\\Control\\Nls\\Sorting\\Versions", access: "0x00020019" },
      { type: "Key", name: "HKLM\\SOFTWARE\\Microsoft\\Windows NT\\CurrentVersion\\Image File Execution Options", access: "0x00020019" },
      { type: "Event", name: "\\KernelObjects\\MaximumCommitCondition" },
    ],
    ...p,
  };
}

const NET_NOTES = {
  defender: "Microsoft Defender checks its cloud service. Background traffic, present on every run with networking.",
  wu: "The update service checks for updates. Background traffic.",
  ntp: "The Windows Time service syncs the clock (NTP, UDP 123). Background traffic.",
  ncsi: "Windows checks whether the network has internet access (connectivity probe). Background traffic.",
};

/**
 * Background network traffic. FakeNet-NG answers every name with its fake address,
 * so system HTTPS goes there and fails on the untrusted certificate.
 */
export function networkNoise(s: Story, r: Rng, t0: number, t1: number) {
  const defender: P = { name: "MsMpEng.exe", pid: 2380, tid: 3644 };
  const wu: P = { name: "svchost.exe", pid: 1440, tid: 2968 };
  const ntcp: P = { name: "svchost.exe", pid: 1620, tid: 1636 };
  const ncsi: P = { name: "svchost.exe", pid: 1532, tid: 1544 };
  const span = t1 - t0;
  const at = (f: number) => s.at(Math.floor(t0 + span * f + r.int(0, 900) * MS));

  at(0.04);
  s.noise = NET_NOTES.ncsi;
  s.dnsLookup(ncsi, "connectivity-check.os-vendor.example", VM.fakeAnswer, { ttl: 300 });
  s.wait(r.int(3, 9));
  s.tcpSession(ncsi, VM.fakeAnswer, 80, {
    label: "connectivity probe",
    http: {
      method: "GET", uri: "/connecttest.txt", host: "connectivity-check.os-vendor.example",
      headers: [["Connection", "Close"], ["User-Agent", "Microsoft NCSI"], ["Host", "connectivity-check.os-vendor.example"]],
      status: 200, reason: "OK",
      respHeaders: [["Server", "FakeNet/1.3"], ["Content-Type", "text/html"], ["Content-Length", "71"], ["Connection", "close"]],
      respBody: "<html><head><title>FakeNet-NG</title></head><body>FakeNet-NG</body></html>",
    },
  });

  at(0.18);
  s.noise = NET_NOTES.ntp;
  s.dnsLookup(ntcp, "time.os-vendor.example", VM.fakeAnswer, { ttl: 300 });
  s.udpExchange(ntcp, VM.fakeAnswer, 123, 48, 48, "time sync (NTP)");

  at(0.33);
  s.noise = NET_NOTES.defender;
  s.dnsLookup(defender, "wdcp.defender-cloud.example", VM.fakeAnswer, { ttl: 300 });
  s.tcpSession(defender, VM.fakeAnswer, 443, { label: "Defender cloud check (TLS)", sni: "wdcp.defender-cloud.example", sendLen: 517, recvLen: 1380 });

  at(0.71);
  s.noise = NET_NOTES.wu;
  s.dnsLookup(wu, "update.os-vendor.example", VM.fakeAnswer, { ttl: 300 });
  s.tcpSession(wu, VM.fakeAnswer, 443, { label: "update check (TLS)", sni: "update.os-vendor.example", sendLen: 517, recvLen: 1380 });

  if (span > 120 * SEC) {
    at(0.86);
    s.noise = NET_NOTES.defender;
    s.dnsLookup(defender, "wdcp.defender-cloud.example", VM.fakeAnswer, { ttl: 300 });
    s.tcpSession(defender, VM.fakeAnswer, 443, { label: "Defender cloud check (TLS)", sni: "wdcp.defender-cloud.example", sendLen: 517, recvLen: 1380 });
  }
  s.noise = null;
}

/** FakeNet-NG's default page for any HTTP request (simulated). */
export const FAKENET_HTML = "<html><head><title>FakeNet-NG</title></head><body><h1>FakeNet-NG</h1><p>Simulated response.</p></body></html>";

export function fakeHttpHeaders(date: string, body: string): [string, string][] {
  return [["Server", "FakeNet/1.3"], ["Date", date], ["Content-Type", "text/html"], ["Content-Length", String(body.length)], ["Connection", "close"]];
}

/**
 * Routine reads every 32-bit Windows program makes while its DLLs initialise:
 * loader options, language settings, the DLL search order and (with WinINet) proxy settings.
 * They are part of the sample family but are not findings: they teach that most of a sample's events are routine.
 */
export function libraryInit(s: Story, p: P, exe: string, opts: { dllProbes?: string[]; wininet?: boolean; gui?: boolean } = {}) {
  const was = s.routine;
  s.routine = true;
  const ifeo = "HKLM\\SOFTWARE\\Microsoft\\Windows NT\\CurrentVersion\\Image File Execution Options";
  s.regOpen(p, `${ifeo}\\${exe}`, "NAME NOT FOUND");
  const sm = "HKLM\\System\\CurrentControlSet\\Control\\Session Manager";
  s.regOpen(p, sm);
  s.regQuery(p, `${sm}\\CWDIllegalInDllSearch`, null);
  s.regQuery(p, `${sm}\\SafeDllSearchMode`, null);
  s.regClose(p, sm);
  s.regOpen(p, "HKLM\\System\\CurrentControlSet\\Control\\Nls\\Sorting\\Versions");
  s.regQuery(p, "HKLM\\System\\CurrentControlSet\\Control\\Nls\\Sorting\\Versions\\(Default)", "REG_SZ", "00060305", { twoStep: true });
  s.regClose(p, "HKLM\\System\\CurrentControlSet\\Control\\Nls\\Sorting\\Versions");
  const mui = "HKCU\\Control Panel\\Desktop\\MuiCached";
  s.regOpen(p, mui);
  s.regQuery(p, `${mui}\\MachinePreferredUILanguages`, "REG_MULTI_SZ", "en-US", { twoStep: true });
  s.regClose(p, mui);
  s.regOpen(p, "HKLM\\SOFTWARE\\WOW6432Node\\Microsoft\\Windows NT\\CurrentVersion\\GRE_Initialize");
  s.regQuery(p, "HKLM\\SOFTWARE\\WOW6432Node\\Microsoft\\Windows NT\\CurrentVersion\\GRE_Initialize\\DisableMetaFiles", null);
  s.regClose(p, "HKLM\\SOFTWARE\\WOW6432Node\\Microsoft\\Windows NT\\CurrentVersion\\GRE_Initialize");
  // the DLL search order: the program's own folder is tried first
  for (const dll of opts.dllProbes ?? []) {
    s.fileCreate(p, `${VM.samples}\\${dll}`, { result: "NAME NOT FOUND", access: "Read Attributes", share: "Read, Write, Delete" });
    s.fileCreate(p, `C:\\Windows\\SysWOW64\\${dll}`, { access: "Read Data/List Directory, Execute/Traverse, Synchronize", share: "Read, Delete" });
    s.fileClose(p, `C:\\Windows\\SysWOW64\\${dll}`);
  }
  if (opts.gui) {
    const th = "HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Themes\\Personalize";
    s.regOpen(p, th);
    s.regQuery(p, `${th}\\AppsUseLightTheme`, "REG_DWORD", "1");
    s.regClose(p, th);
    s.regOpen(p, "HKCU\\Control Panel\\Desktop");
    s.regQuery(p, "HKCU\\Control Panel\\Desktop\\LogPixels", null);
    s.regQuery(p, "HKCU\\Control Panel\\Desktop\\Win8DpiScaling", null);
    s.regClose(p, "HKCU\\Control Panel\\Desktop");
  }
  if (opts.wininet) {
    const is = "HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Internet Settings";
    s.regOpen(p, is);
    s.regQuery(p, `${is}\\ProxyEnable`, "REG_DWORD", "0");
    s.regQuery(p, `${is}\\ProxyServer`, null);
    s.regQuery(p, `${is}\\AutoConfigURL`, null);
    s.regQuery(p, `${is}\\User Agent`, null);
    s.regClose(p, is);
    s.regOpen(p, `${is}\\Connections`);
    s.regQuery(p, `${is}\\Connections\\DefaultConnectionSettings`, "REG_BINARY", "46 00 00 00 02 00 00 00 01 00 00 00 00 00 00 00", { twoStep: true });
    s.regClose(p, `${is}\\Connections`);
    s.regOpen(p, "HKLM\\SOFTWARE\\Policies\\Microsoft\\Windows\\CurrentVersion\\Internet Settings", "NAME NOT FOUND");
    s.regOpen(p, "HKLM\\SOFTWARE\\WOW6432Node\\Microsoft\\Internet Explorer\\Main\\FeatureControl\\FEATURE_PROTOCOL_LOCKDOWN", "NAME NOT FOUND");
    const cache = `${VM.localAppData}\\Microsoft\\Windows\\INetCache\\IE`;
    s.fileCreate(p, cache, { access: "Read Data/List Directory, Synchronize", options: "Directory, Synchronous IO Non-Alert", share: "Read, Write, Delete" });
    s.fileClose(p, cache);
  }
  s.routine = was;
}

/**
 * Explorer tidies up while the sample runs: a closed window's view state is deleted and an old temp file is removed.
 * The same changes show up in the Regshot diff as deletions, written by explorer.exe, not by the sample.
 */
export function windowsCleanup(s: Story, r: Rng, t: number) {
  const ex: P = { name: "explorer.exe", pid: 2140, tid: 5560 };
  s.at(t);
  s.noise = "Explorer removes the view state of a window that closed. Regshot lists it as a deleted key: a deletion by Windows, not by the sample.";
  const key = "HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Explorer\\SessionInfo\\1\\ApplicationViewManagement\\W32:0000000000040212";
  s.regOpen(ex, key, "SUCCESS", "Read/Write");
  s.ev(ex, "RegDeleteValue", `${key}\\VirtualDesktop`, "SUCCESS", "");
  s.regClose(ex, key);
  s.ev(ex, "RegDeleteKey", key, "SUCCESS", "");
  s.wait(r.int(200, 900));
  s.noise = "Windows deletes an old temporary file. SetDispositionInformationFile with Delete: True is how a delete looks in Procmon.";
  const tmp = `${VM.temp}\\~DF3A1B07C2E4F5D6.TMP`;
  s.fileCreate(ex, tmp, { access: "Read Attributes, Delete, Synchronize", share: "Read, Write, Delete" });
  s.ev(ex, "SetDispositionInformationFile", tmp, "SUCCESS", "Delete: True");
  s.fileClose(ex, tmp);
  s.noise = null;
}
