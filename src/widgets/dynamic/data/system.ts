import type { ModuleInfo, ProcInfo, HandleInfo } from "./types";
import { SEC } from "./rng";

/** The lab VM every scenario runs on. Synthetic training data. */
export const VM = {
  computer: "LAB-VM01",
  user: "LAB-VM01\\lab",
  sid: "S-1-5-21-1111111111-2222222222-3333333333-1001",
  ip: "192.0.2.15",
  dnsServer: "192.0.2.53",
  fakeAnswer: "192.0.2.123",
  samples: "C:\\Users\\lab\\Desktop\\samples",
  appData: "C:\\Users\\lab\\AppData\\Roaming",
  localAppData: "C:\\Users\\lab\\AppData\\Local",
  temp: "C:\\Users\\lab\\AppData\\Local\\Temp",
  ifaceGuid: "{7A1B9C3E-5D2F-4E6A-8B0C-1D2E3F4A5B6C}",
};

export const MS_CORP = "Microsoft Corporation";
export const MS_SIGNER = "Microsoft Windows";

type ModDef = [name: string, dir: "sys32" | "wow64", base: number, size: number, description: string];

const DIRS = { sys32: "C:\\Windows\\System32\\", wow64: "C:\\Windows\\SysWOW64\\" };

export function mod([name, dir, base, size, description]: ModDef): ModuleInfo {
  return { name, path: DIRS[dir] + name, base, size, description, company: MS_CORP, signed: true };
}

/** 64-bit system DLLs seen in most processes */
export const SYS64: Record<string, ModDef> = {
  ntdll: ["ntdll.dll", "sys32", 0x7ffd1c2a0000, 0x1f8000, "NT Layer DLL"],
  kernel32: ["kernel32.dll", "sys32", 0x7ffd1b6e0000, 0xbd000, "Windows NT BASE API Client DLL"],
  kernelbase: ["KernelBase.dll", "sys32", 0x7ffd19e40000, 0x2f6000, "Windows NT BASE API Client DLL"],
  advapi32: ["advapi32.dll", "sys32", 0x7ffd1a9c0000, 0xae000, "Advanced Windows 32 Base API"],
  sechost: ["sechost.dll", "sys32", 0x7ffd1bb90000, 0x9c000, "Host for SCM/SDDL/LSA Lookup APIs"],
  rpcrt4: ["rpcrt4.dll", "sys32", 0x7ffd1ad80000, 0x125000, "Remote Procedure Call Runtime"],
  msvcrt: ["msvcrt.dll", "sys32", 0x7ffd1a790000, 0x9e000, "Windows NT CRT DLL"],
  ucrtbase: ["ucrtbase.dll", "sys32", 0x7ffd19c10000, 0x100000, "Microsoft C Runtime Library"],
  user32: ["user32.dll", "sys32", 0x7ffd1b190000, 0x19d000, "Multi-User Windows USER API Client DLL"],
  win32u: ["win32u.dll", "sys32", 0x7ffd19bc0000, 0x22000, "Win32u"],
  gdi32: ["gdi32.dll", "sys32", 0x7ffd1b8d0000, 0x2b000, "GDI Client DLL"],
  ole32: ["ole32.dll", "sys32", 0x7ffd1b330000, 0x12a000, "Microsoft OLE for Windows"],
  combase: ["combase.dll", "sys32", 0x7ffd1a420000, 0x354000, "Microsoft COM for Windows"],
  shell32: ["shell32.dll", "sys32", 0x7ffd1bc40000, 0x744000, "Windows Shell Common Dll"],
  ws2_32: ["ws2_32.dll", "sys32", 0x7ffd1b080000, 0x6b000, "Windows Socket 2.0 32-Bit DLL"],
  bcrypt: ["bcrypt.dll", "sys32", 0x7ffd19b90000, 0x27000, "Windows Cryptographic Primitives Library"],
  dnsapi: ["dnsapi.dll", "sys32", 0x7ffd18f20000, 0xcb000, "DNS Client API DLL"],
  taskschd: ["taskschd.dll", "sys32", 0x7ffd0f3a0000, 0xc8000, "Task Scheduler COM API"],
  mpclient: ["mpclient.dll", "sys32", 0x7ffd0e6b0000, 0x15d000, "Client Interface"],
};

/** 32-bit DLLs a WOW64 process maps from SysWOW64 */
export const WOW: Record<string, ModDef> = {
  ntdll: ["ntdll.dll", "wow64", 0x77c30000, 0x1a3000, "NT Layer DLL"],
  kernel32: ["kernel32.dll", "wow64", 0x76a10000, 0xf0000, "Windows NT BASE API Client DLL"],
  kernelbase: ["KernelBase.dll", "wow64", 0x75e80000, 0x214000, "Windows NT BASE API Client DLL"],
  advapi32: ["advapi32.dll", "wow64", 0x76f20000, 0x7a000, "Advanced Windows 32 Base API"],
  msvcrt: ["msvcrt.dll", "wow64", 0x761a0000, 0xbf000, "Windows NT CRT DLL"],
  sechost: ["sechost.dll", "wow64", 0x77040000, 0x76000, "Host for SCM/SDDL/LSA Lookup APIs"],
  rpcrt4: ["rpcrt4.dll", "wow64", 0x75c80000, 0xbb000, "Remote Procedure Call Runtime"],
  user32: ["user32.dll", "wow64", 0x76270000, 0x199000, "Multi-User Windows USER API Client DLL"],
  win32u: ["win32u.dll", "wow64", 0x76d60000, 0x18000, "Win32u"],
  gdi32: ["gdi32.dll", "wow64", 0x76980000, 0x23000, "GDI Client DLL"],
  comctl32: ["comctl32.dll", "wow64", 0x6f1b0000, 0x210000, "User Experience Controls Library"],
  shell32: ["shell32.dll", "wow64", 0x74dd0000, 0x5ac000, "Windows Shell Common Dll"],
  wininet: ["wininet.dll", "wow64", 0x73c20000, 0x2a3000, "Internet Extensions for Win32"],
  iertutil: ["iertutil.dll", "wow64", 0x739b0000, 0x266000, "Run time utility for Internet Explorer"],
  ws2_32: ["ws2_32.dll", "wow64", 0x76b10000, 0x63000, "Windows Socket 2.0 32-Bit DLL"],
  shlwapi: ["shlwapi.dll", "wow64", 0x76c90000, 0x45000, "Shell Light-weight Utility Library"],
  version: ["version.dll", "wow64", 0x74b80000, 0x8000, "Version Checking and File Installation Libraries"],
  bcrypt: ["bcrypt.dll", "wow64", 0x75a20000, 0x1a000, "Windows Cryptographic Primitives Library"],
};

/** WOW64 layer DLLs, loaded from System32 into every 32-bit process */
export const WOW_LAYER: ModDef[] = [
  ["wow64.dll", "sys32", 0x7ffd1a1b0000, 0x59000, "Win32 Emulation on NT64"],
  ["wow64base.dll", "sys32", 0x7ffd18e60000, 0x9000, "Wow64 base library"],
  ["wow64win.dll", "sys32", 0x7ffd19ae0000, 0x8e000, "Wow64 Console and Win32 API Logging"],
  ["wow64con.dll", "sys32", 0x7ffd18e40000, 0x16000, "Wow64 Console"],
  ["wow64cpu.dll", "sys32", 0x77b20000, 0xa000, "AMD64 Wow64 CPU"],
];

const s = (...keys: (keyof typeof SYS64)[]) => keys.map((k) => mod(SYS64[k]));

function base(
  pid: number,
  ppid: number,
  name: string,
  image: string,
  cmdline: string,
  description: string,
  integrity: ProcInfo["integrity"],
  user: string,
  modules: ModuleInfo[],
  handles: HandleInfo[] = [],
  extra: Partial<ProcInfo> = {},
): ProcInfo {
  return {
    pid,
    ppid,
    name,
    image,
    cmdline,
    cwd: "C:\\Windows\\system32\\",
    description,
    company: MS_CORP,
    signed: true,
    signer: MS_SIGNER,
    integrity,
    user,
    arch: "64-bit",
    start: 0,
    origin: "noise",
    modules,
    handles,
    ...extra,
  };
}

const SYSTEM_USER = "NT AUTHORITY\\SYSTEM";
const LOCAL_SVC = "NT AUTHORITY\\LOCAL SERVICE";
const NET_SVC = "NT AUTHORITY\\NETWORK SERVICE";

/**
 * Processes that were already running when the capture started.
 * `boot` is the VM boot time in ticks; analyst tools start later.
 */
export function baseProcesses(boot: number, analystStart: number): ProcInfo[] {
  const b = (offsetSec: number) => boot + offsetSec * SEC;
  const svc = (pid: number, k: string, svcName: string, user: string, mods: ModuleInfo[], handles: HandleInfo[] = [], at = 6) =>
    base(pid, 676, "svchost.exe", "C:\\Windows\\System32\\svchost.exe", `C:\\Windows\\system32\\svchost.exe -k ${k} -p -s ${svcName}`,
      "Host Process for Windows Services", "System", user, mods, handles, { start: b(at), service: svcName });
  const list: ProcInfo[] = [
    base(0, 0, "System Idle Process", "", "", "", "System", SYSTEM_USER, [], [], { start: b(0), company: "", signer: undefined }),
    base(4, 0, "System", "C:\\Windows\\System32\\ntoskrnl.exe", "", "NT Kernel & System", "System", SYSTEM_USER, [], [
      { type: "File", name: "C:\\pagefile.sys" },
      { type: "Key", name: "HKLM\\SYSTEM\\ControlSet001" },
    ], { start: b(0) }),
    base(108, 4, "Registry", "", "", "", "System", SYSTEM_USER, [], [], { start: b(0), company: "", signer: undefined }),
    base(412, 4, "smss.exe", "C:\\Windows\\System32\\smss.exe", "\\SystemRoot\\System32\\smss.exe", "Windows Session Manager", "System", SYSTEM_USER, s("ntdll"), [], { start: b(1) }),
    base(520, 508, "csrss.exe", "C:\\Windows\\System32\\csrss.exe", "%SystemRoot%\\system32\\csrss.exe ObjectDirectory=\\Windows SharedSection=1024,20480,768 Windows=On SubSystemType=Windows ServerDll=basesrv,1 ServerDll=winsrv:UserServerDllInitialization,3 ServerDll=sxssrv,4 ProfileControl=Off MaxRequestThreads=16", "Client Server Runtime Process", "System", SYSTEM_USER, s("ntdll", "kernelbase"), [], { start: b(2) }),
    base(600, 508, "wininit.exe", "C:\\Windows\\System32\\wininit.exe", "wininit.exe", "Windows Start-Up Application", "System", SYSTEM_USER, s("ntdll", "kernel32", "kernelbase", "user32"), [], { start: b(2) }),
    base(676, 600, "services.exe", "C:\\Windows\\System32\\services.exe", "C:\\Windows\\system32\\services.exe", "Services and Controller app", "System", SYSTEM_USER, s("ntdll", "kernel32", "kernelbase", "rpcrt4", "sechost"), [
      { type: "Key", name: "HKLM\\SYSTEM\\ControlSet001\\Services" },
    ], { start: b(3) }),
    base(692, 600, "lsass.exe", "C:\\Windows\\System32\\lsass.exe", "C:\\Windows\\system32\\lsass.exe", "Local Security Authority Process", "System", SYSTEM_USER, s("ntdll", "kernel32", "kernelbase", "rpcrt4", "bcrypt"), [], { start: b(3) }),
    svc(812, "DcomLaunch", "DcomLaunch", SYSTEM_USER, s("ntdll", "kernel32", "kernelbase", "rpcrt4", "combase", "sechost"), [], 4),
    svc(900, "RPCSS", "RpcSs", NET_SVC, s("ntdll", "kernel32", "kernelbase", "rpcrt4", "combase"), [], 4),
    svc(1208, "NetworkService", "Dnscache", NET_SVC, s("ntdll", "kernel32", "kernelbase", "rpcrt4", "ws2_32", "dnsapi"), [
      { type: "Key", name: "HKLM\\SYSTEM\\ControlSet001\\Services\\Dnscache\\Parameters" },
      { type: "File", name: "\\Device\\Afd" },
    ]),
    svc(1356, "netsvcs", "Schedule", SYSTEM_USER, s("ntdll", "kernel32", "kernelbase", "rpcrt4", "combase", "taskschd"), [
      { type: "Key", name: "HKLM\\SOFTWARE\\Microsoft\\Windows NT\\CurrentVersion\\Schedule\\TaskCache" },
      { type: "Directory", name: "C:\\Windows\\System32\\Tasks" },
    ]),
    svc(1440, "netsvcs", "Winmgmt", SYSTEM_USER, s("ntdll", "kernel32", "kernelbase", "rpcrt4", "combase", "ws2_32")),
    svc(1532, "LocalServiceNetworkRestricted", "Dhcp", LOCAL_SVC, s("ntdll", "kernel32", "kernelbase", "rpcrt4", "ws2_32"), [
      { type: "Key", name: `HKLM\\SYSTEM\\ControlSet001\\Services\\Tcpip\\Parameters\\Interfaces\\${VM.ifaceGuid}` },
    ]),
    svc(1620, "LocalService", "W32Time", LOCAL_SVC, s("ntdll", "kernel32", "kernelbase", "rpcrt4", "ws2_32"), [], 9),
    base(2380, 676, "MsMpEng.exe", "C:\\ProgramData\\Microsoft\\Windows Defender\\Platform\\4.18.24090.11-0\\MsMpEng.exe",
      "\"C:\\ProgramData\\Microsoft\\Windows Defender\\Platform\\4.18.24090.11-0\\MsMpEng.exe\"", "Antimalware Service Executable",
      "System", SYSTEM_USER, [...s("ntdll", "kernel32", "kernelbase", "rpcrt4", "bcrypt"), {
        name: "mpengine.dll", path: "C:\\ProgramData\\Microsoft\\Windows Defender\\Definition Updates\\{5C3E1F2A-0B7D-4E8C-9A61-3D2F4B5C6E7A}\\mpengine.dll",
        base: 0x7ffd0a200000, size: 0x10b0000, description: "Microsoft Malware Protection Engine", company: MS_CORP, signed: true,
      }], [], { start: b(7), service: "WinDefend" }),
    base(3052, 676, "SearchIndexer.exe", "C:\\Windows\\System32\\SearchIndexer.exe", "C:\\Windows\\system32\\SearchIndexer.exe /Embedding",
      "Microsoft Windows Search Indexer", "System", SYSTEM_USER, s("ntdll", "kernel32", "kernelbase", "rpcrt4", "ole32", "combase"), [
        { type: "File", name: "C:\\ProgramData\\Microsoft\\Search\\Data\\Applications\\Windows\\Windows.edb" },
      ], { start: b(25), service: "WSearch" }),
    base(612, 596, "winlogon.exe", "C:\\Windows\\System32\\winlogon.exe", "winlogon.exe", "Windows Logon Application", "System", SYSTEM_USER, s("ntdll", "kernel32", "kernelbase", "user32"), [], { start: b(2) }),
    base(2140, 2096, "explorer.exe", "C:\\Windows\\explorer.exe", "C:\\Windows\\Explorer.EXE", "Windows Explorer", "Medium", VM.user,
      s("ntdll", "kernel32", "kernelbase", "user32", "gdi32", "shell32", "ole32", "combase", "advapi32"), [
        { type: "Key", name: "HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Explorer" },
        { type: "File", name: "C:\\Users\\lab\\Desktop" },
        { type: "Mutant", name: "\\Sessions\\1\\BaseNamedObjects\\SessionImmersiveColorMutex" },
      ], { start: b(31), cwd: "C:\\Windows\\system32\\" }),
    base(4416, 812, "RuntimeBroker.exe", "C:\\Windows\\System32\\RuntimeBroker.exe", "C:\\Windows\\System32\\RuntimeBroker.exe -Embedding", "Runtime Broker", "Medium", VM.user,
      s("ntdll", "kernel32", "kernelbase", "combase", "rpcrt4"), [], { start: b(40) }),
    base(3700, 3688, "Procmon64.exe", "C:\\Tools\\Sysinternals\\Procmon64.exe", "\"C:\\Tools\\Sysinternals\\Procmon64.exe\" /originalpath \"C:\\Tools\\Sysinternals\\Procmon.exe\"",
      "Process Monitor", "High", VM.user, s("ntdll", "kernel32", "kernelbase", "user32", "advapi32"), [], {
        start: analystStart - 90 * SEC, company: "Sysinternals - www.sysinternals.com", signer: "Microsoft Corporation", cwd: "C:\\Tools\\Sysinternals\\", origin: "analyst",
      }),
    base(3780, 2140, "procexp64.exe", "C:\\Tools\\Sysinternals\\procexp64.exe", "\"C:\\Tools\\Sysinternals\\procexp64.exe\"",
      "Sysinternals Process Explorer", "High", VM.user, s("ntdll", "kernel32", "kernelbase", "user32", "advapi32"), [], {
        start: analystStart - 80 * SEC, company: "Sysinternals - www.sysinternals.com", signer: "Microsoft Corporation", cwd: "C:\\Tools\\Sysinternals\\", origin: "analyst",
      }),
  ];
  return list;
}

/** The analyst's command prompt and its console host */
export function analystShell(pid: number, conhostPid: number, start: number, elevated: boolean): ProcInfo[] {
  const integrity = elevated ? "High" : "Medium";
  const cmd = base(pid, 2140, "cmd.exe", "C:\\Windows\\System32\\cmd.exe", "\"C:\\Windows\\system32\\cmd.exe\"", "Windows Command Processor",
    integrity, VM.user, s("ntdll", "kernel32", "kernelbase", "msvcrt", "ucrtbase"), [
      { type: "File", name: VM.samples },
      { type: "File", name: "\\Device\\ConDrv" },
    ], { start, cwd: VM.samples + "\\", origin: "analyst" });
  const con = base(conhostPid, pid, "conhost.exe", "C:\\Windows\\System32\\conhost.exe", "\\??\\C:\\Windows\\system32\\conhost.exe 0xffffffff -ForceV1",
    "Console Window Host", integrity, VM.user, s("ntdll", "kernel32", "kernelbase", "user32", "gdi32"), [], { start: start + 12 * 10_000, origin: "analyst" });
  return [cmd, con];
}
