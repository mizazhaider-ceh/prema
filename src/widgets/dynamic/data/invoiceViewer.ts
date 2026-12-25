/**
 * Scenario B: invoice_viewer.exe writes and starts %TEMP%\svc_update.exe. Synthetic training data.
 * The child adds a TaskCache style key, checks for tools and a VM, and looks up a name that cannot exist.
 */
import type { Scenario } from "./types";
import { Story, sampleStack } from "./builder";
import type { P } from "./builder";
import { createRng, clock, MS } from "./rng";
import { VM, analystShell, baseProcesses } from "./system";
import { addNoise, defenderScans } from "./noise";
import { assemble } from "./assemble";
import { FOLDER_LISTING, libraryInit, SAMPLE_FILES, networkNoise, windowsCleanup, sampleModule, sampleProc, synthSha256, wowDlls, wowStartup } from "./common";

const EXE = `${VM.samples}\\invoice_viewer.exe`;
const DROP = `${VM.temp}\\svc_update.exe`;
const TC = "HKLM\\SOFTWARE\\Microsoft\\Windows NT\\CurrentVersion\\Schedule\\TaskCache";
const TASK_GUID = "{6A2F0C1D-8B3E-4F5A-9C7D-2E1B0A3F4C5D}";
const TASK_KEY = `${TC}\\Tasks\\${TASK_GUID}`;
const TREE_KEY = `${TC}\\Tree\\svc_update`;
const NXNAME = "kq3v9x0tz1m.invalid";
const DROP_SIZE = 106_496;

export function buildInvoiceViewer(): Scenario {
  const r = createRng(0xb0b1e57);
  const start = clock(15, 20, 3, 410);
  const sampleStart = clock(15, 20, 14, 262.8);
  const s = new Story(r, sampleStart);
  for (const p of baseProcesses(clock(15, 1, 12), start)) s.addProc(p);
  const [cmdInfo, conInfo] = analystShell(6208, 6216, clock(15, 19, 40, 75), true);
  s.addProc(cmdInfo);
  s.addProc(conInfo);
  const CMD: P = { name: "cmd.exe", pid: 6208, tid: 6212 };
  const dropSha = synthSha256(r);

  const ivInfo = sampleProc({
    pid: 6644, ppid: 6208, name: "invoice_viewer.exe", image: EXE, cmdline: "invoice_viewer.exe",
    description: "Invoice Viewer", integrity: "High", sha256: synthSha256(r),
    strings: { image: ["invoice_viewer.exe", "svc_update.exe", "%TEMP%", "This invoice cannot be displayed."], memory: [DROP, `"${DROP}" /install`] },
  });
  const IV: P = { name: "invoice_viewer.exe", pid: 6644, tid: 6648 };

  s.step({
    id: "start", kind: "process", pid: 6208, title: "An elevated cmd.exe starts invoice_viewer.exe",
    plain: "The analyst runs invoice_viewer.exe from an administrator command prompt. The new process gets High integrity.",
    api: "CreateProcessW (in cmd.exe)",
    why: "Integrity decides what the program may change. High integrity can write to HKLM.",
    notProof: "Running elevated was the analyst's choice. It says nothing about the sample.",
    seenIn: ["Procmon: Process Create, Process Start", "Process Explorer: Integrity column"],
    finding: "b-start",
  });
  s.spawn(CMD, ivInfo, IV.tid);
  s.endStep();

  s.wait(0.4);
  s.step({
    id: "load", kind: "module", pid: 6644, title: "The image and its DLLs load",
    plain: "Windows maps invoice_viewer.exe (32-bit) and its imports: user32.dll, comctl32.dll and shell32.dll for the window, advapi32.dll.",
    api: "Windows loader",
    why: "The DLL list fits a small window program. Nothing here talks to the network.",
    notProof: "Loaded DLLs show capabilities, not actions.",
    seenIn: ["Procmon: Load Image", "Process Explorer: DLL view (Ctrl+D)"],
  });
  wowStartup(s, IV, sampleModule(EXE, 0x3a000, "Invoice Viewer"));
  s.loadImages(IV, wowDlls("advapi32", "msvcrt", "sechost", "rpcrt4", "user32", "win32u", "gdi32", "comctl32", "shlwapi", "shell32"), 200);
  libraryInit(s, IV, "invoice_viewer.exe", { dllProbes: ["UxTheme.dll", "PROPSYS.dll"], gui: true });
  s.endStep();

  s.wait(3.2);
  s.step({
    id: "readself", kind: "file", pid: 6644, title: "Reads a large block from the end of its own file",
    plain: "It opens its own image and reads 106,496 bytes starting at offset 126,976. That data sits after the normal sections.",
    api: "GetModuleFileNameW, CreateFileW, SetFilePointer, ReadFile",
    why: "A program that reads a big block of its own file may carry another file inside it (an overlay or a resource). Check the overlay in static analysis.",
    notProof: "Installers and self-extracting archives do exactly this. It is a lead, not a verdict.",
    seenIn: ["Procmon: CreateFile and ReadFile on the sample's own path", "Static: overlay size in PE tools"],
  });
  s.fileCreate(IV, EXE, { access: "Generic Read", share: "Read" });
  s.fileQuery(IV, EXE, "QueryStandardInformationFile");
  s.fileRead(IV, EXE, 126_976, DROP_SIZE);
  s.fileClose(IV, EXE);
  s.endStep();

  s.wait(0.2);
  s.step({
    id: "alloc", kind: "memory", pid: 6644, title: "Allocates a buffer the size of the embedded block",
    plain: "It allocates 0x1A000 bytes (106,496) of read-write memory and copies the block into it.",
    api: "VirtualAlloc(NULL, 0x1A000, MEM_COMMIT | MEM_RESERVE, PAGE_READWRITE)",
    why: "The size matches the block it read and, a moment later, the file it writes. Matching sizes link events together.",
    notProof: "Read-write memory is ordinary data memory. Nothing in it runs.",
    seenIn: ["Debugger or Process Explorer memory view", "Not in Procmon"],
  });
  s.alloc(6644, 0x00620000, 0x1a000, "PAGE_READWRITE", "copy of the embedded block");
  s.endStep();

  s.wait(0.6);
  s.step({
    id: "drop", kind: "file", pid: 6644, title: "Writes %TEMP%\\svc_update.exe",
    plain: `It creates svc_update.exe in the user's Temp folder and writes 106,496 bytes in 16 KB pieces. SHA-256 (synthetic): ${dropSha}.`,
    api: "CreateFileW (CREATE_ALWAYS), WriteFile, CloseHandle",
    why: "A new executable written by another program is a dropped file. Hash it and analyse it as a second sample.",
    notProof: "Updaters and installers also write executables to Temp. The file's own behaviour decides.",
    seenIn: ["Procmon: CreateFile with OpenResult Created, WriteFile, CloseFile", "Regshot: Files added"],
    finding: "b-drop",
  });
  s.dropFile(IV, DROP, DROP_SIZE, { tag: "artefact", why: `A dropped executable. Hash it (synthetic SHA-256 ${dropSha.slice(0, 16)}...) and analyse it on its own.` }, 16384, sampleStack("invoice_viewer.exe", 0x2318, "NtWriteFile", "WriteFile"));
  s.endStep();

  s.wait(0.9);
  const suInfo = sampleProc({
    pid: 7012, ppid: 6644, name: "svc_update.exe", image: DROP, cmdline: `"${DROP}" /install`, cwd: VM.temp + "\\",
    description: "Service Update", integrity: "High", sha256: dropSha,
    strings: { image: ["/install", "svc_update", "procmon64.exe", "procexp64.exe", "wireshark.exe", "x32dbg.exe"], memory: [NXNAME, "VMware, Inc.\\VMware Tools", "Disk\\Enum"] },
  });
  const SU: P = { name: "svc_update.exe", pid: 7012, tid: 7016 };
  s.step({
    id: "child", kind: "process", pid: 6644, title: "Starts the file it just wrote",
    plain: "invoice_viewer.exe starts %TEMP%\\svc_update.exe with the argument /install.",
    api: "CreateProcessW",
    why: "Write then run is the classic dropper chain. The child is now the process to follow.",
    notProof: "Installers also unpack and start a second program.",
    seenIn: ["Procmon: Process Create with the full command line", "Process Explorer: a new child under invoice_viewer.exe"],
    finding: "b-child",
  });
  s.spawn(IV, suInfo, SU.tid, sampleStack("invoice_viewer.exe", 0x23a6, "NtCreateUserProcess", "CreateProcessW"));
  s.endStep();

  s.wait(0.3);
  s.step({
    id: "decoy", kind: "check", pid: 6644, title: "Shows an error message",
    plain: "invoice_viewer.exe shows \"This invoice cannot be displayed.\" while its child keeps running.",
    api: "MessageBoxW",
    why: "An error right after starting another program means the user thinks nothing happened. Note the order of events.",
    notProof: "Real programs also show errors. The message box leaves no Procmon event.",
    seenIn: ["The screen", "Not in Procmon"],
  });
  const ivExitAt = s.now + 1800 * MS;
  s.endStep();

  // child
  s.at(suInfo.start + 600 * 10);
  s.step({
    id: "su-load", kind: "module", pid: 7012, title: "svc_update.exe loads its DLLs",
    plain: "The child is 32-bit too. It loads advapi32.dll (registry), ws2_32.dll and the usual start-up DLLs.",
    api: "Windows loader",
    why: "A new image means a new module list to check.",
    notProof: "Routine start-up.",
    seenIn: ["Procmon: Load Image", "Process Explorer: DLL view"],
  });
  wowStartup(s, SU, sampleModule(DROP, 0x1d000, "Service Update"));
  s.loadImages(SU, wowDlls("advapi32", "msvcrt", "sechost", "rpcrt4", "ws2_32", "bcrypt"), 190);
  libraryInit(s, SU, "svc_update.exe");
  s.endStep();

  s.wait(1.1);
  s.step({
    id: "toolcheck", kind: "check", pid: 7012, title: "Walks the process list and compares names",
    plain: "It takes a snapshot of running processes and compares each name with a list: procmon64.exe, procexp64.exe, wireshark.exe, x32dbg.exe.",
    api: "CreateToolhelp32Snapshot, Process32FirstW, Process32NextW, lstrcmpiW",
    why: "Looking for analysis tools is anti-analysis evidence. The name list is in the strings of the dropped file.",
    notProof: "Reading the process list is also normal for task managers and updaters. Procmon shows no event for it, so you need strings or a debugger to see it.",
    seenIn: ["Debugger: breakpoint on Process32NextW", "Strings of svc_update.exe", "Not in Procmon"],
    finding: "b-anti",
  });
  s.endStep();

  s.wait(0.5);
  s.step({
    id: "vmcheck", kind: "registry", pid: 7012, title: "Looks for virtual machine traces",
    plain: "It tries to open VirtualBox and VMware tool keys (NAME NOT FOUND), checks two VM driver files (NAME NOT FOUND) and reads the disk name under Services\\Disk\\Enum, which contains Virtual_Disk.",
    api: "RegOpenKeyExW, RegQueryValueExW, GetFileAttributesW",
    why: "Probing VM keys and drivers is anti-analysis evidence. The disk name reveals a VM even when no tools are installed.",
    notProof: "NAME NOT FOUND only shows what it looked for. It does not show whether the result changed its behaviour. Compare with a run on a different setup.",
    seenIn: ["Procmon: Result is NAME NOT FOUND, Path contains VMware or VirtualBox", "Note the SysWOW64 path: 32-bit file system redirection"],
    finding: "b-anti",
  });
  s.regOpen(SU, "HKLM\\SOFTWARE\\Oracle\\VirtualBox Guest Additions", "NAME NOT FOUND");
  s.regOpen(SU, "HKLM\\SOFTWARE\\VMware, Inc.\\VMware Tools", "NAME NOT FOUND");
  s.fileCreate(SU, "C:\\Windows\\SysWOW64\\drivers\\VBoxMouse.sys", { result: "NAME NOT FOUND", access: "Read Attributes", share: "Read, Write, Delete" });
  s.fileCreate(SU, "C:\\Windows\\SysWOW64\\drivers\\vmmouse.sys", { result: "NAME NOT FOUND", access: "Read Attributes", share: "Read, Write, Delete" });
  s.regOpen(SU, "HKLM\\System\\CurrentControlSet\\Services\\Disk\\Enum");
  s.regQuery(SU, "HKLM\\System\\CurrentControlSet\\Services\\Disk\\Enum\\0", "REG_SZ", "SCSI\\Disk&Ven_Msft&Prod_Virtual_Disk\\5&2b5c3a1f&0&000000", { twoStep: true });
  s.regClose(SU, "HKLM\\System\\CurrentControlSet\\Services\\Disk\\Enum");
  s.endStep();

  const back = s.now;
  s.at(ivExitAt);
  s.step({
    id: "iv-exit", kind: "process", pid: 6644, title: "invoice_viewer.exe exits",
    plain: "The message box was closed. invoice_viewer.exe exits with code 0. Its child svc_update.exe keeps running on its own.",
    api: "ExitProcess(0)",
    why: "The child outlives its parent. In Process Explorer it now shows without a parent in the tree.",
    notProof: "A parent that exits early is normal for launchers and installers.",
    seenIn: ["Procmon: Process Exit of PID 6644", "Process Explorer: the child moves to the left edge of the tree"],
  });
  s.exit(IV, 0, 2_461_696);
  s.endStep();
  s.at(Math.max(back, s.now));

  s.wait(0.8);
  s.step({
    id: "task", kind: "registry", pid: 7012, title: "Creates TaskCache style keys for a task named svc_update",
    plain: `It creates ${TC.replace("HKLM\\SOFTWARE\\Microsoft\\Windows NT\\CurrentVersion\\", "...\\")}\\Tasks\\${TASK_GUID} and Tree\\svc_update, with Path = \\svc_update and Id = the GUID.`,
    api: "RegCreateKeyExW (KEY_WOW64_64KEY), RegSetValueExW",
    why: "TaskCache keys describe scheduled tasks. New ones are a persistence lead. Here the sample wrote them itself, not the Task Scheduler service.",
    notProof: "Keys alone do not make a working task: the Task Scheduler also needs the task file and its own registration. Check with schtasks /query or Autoruns.",
    seenIn: ["Procmon: RegCreateKey, Path contains \\Schedule\\TaskCache", "Regshot: Keys added, Values added"],
    finding: "b-task",
  });
  const tag = { tag: "persistence" as const, why: "A TaskCache entry for a task named svc_update: a scheduled task persistence lead." };
  s.regCreate(SU, TASK_KEY, true, tag);
  s.regSet(SU, TASK_KEY, "Path", "REG_SZ", "\\svc_update", tag, sampleStack("svc_update.exe", 0x1384, "NtSetValueKey", "RegSetValueExW", "advapi32.dll"));
  s.regSet(SU, TASK_KEY, "Triggers", "REG_BINARY", "17 00 00 00 00 00 00 00 " + r.hex(16), tag);
  s.regSet(SU, TASK_KEY, "Actions", "REG_BINARY", "03 00 0C 00 00 00 " + r.hex(18), tag);
  s.regClose(SU, TASK_KEY);
  s.regCreate(SU, TREE_KEY, true, tag);
  s.regSet(SU, TREE_KEY, "Id", "REG_SZ", TASK_GUID, tag);
  s.regSet(SU, TREE_KEY, "Index", "REG_DWORD", "3", tag);
  s.regClose(SU, TREE_KEY);
  s.handle(7012, "Key", TASK_KEY, "All Access");
  s.endStep();

  s.wait(1.4);
  s.step({
    id: "nx", kind: "network", pid: 7012, title: `Looks up ${NXNAME}: NXDOMAIN`,
    plain: `It asks DNS for ${NXNAME}, a random looking name. The answer is NXDOMAIN (no such name).`,
    api: "getaddrinfo / DnsQuery_W",
    why: "A random name that should not exist can be a test: if it resolves, the network fakes every answer. Record the name as an indicator either way.",
    notProof: "One NXDOMAIN does not prove the sample changed behaviour. Rerun with a different DNS setting and compare.",
    seenIn: ["Network explorer: DNS tab (NXDOMAIN)", "FakeNet-NG log", "Wireshark: dns.flags.rcode == 3"],
    finding: "b-dns",
  });
  s.dnsLookup(SU, NXNAME, null, { ttl: 0 });
  s.endStep();

  s.wait(2000);
  s.step({
    id: "su-exit", kind: "process", pid: 7012, title: "svc_update.exe exits",
    plain: "Two seconds after the failed lookup it exits with code 0. No other network traffic follows.",
    api: "ExitProcess(0)",
    why: "The run ended early. Behaviour you did not see may depend on the checks above.",
    notProof: "An early exit does not prove the checks caused it.",
    seenIn: ["Procmon: Process Exit", "Process Explorer: red line, then gone"],
  });
  s.exit(SU, 0, 1_490_944);
  s.endStep();

  const end = s.now + 9_000 * MS;
  addNoise(s, r, start, end, 1420, { folderListing: FOLDER_LISTING, conhost: { pid: 6216, tid: 6220 } });
  networkNoise(s, r, start, end);
  windowsCleanup(s, r, Math.floor(start + (end - start) * 0.7));
  defenderScans(s, r, s.createdFiles);

  return assemble(s, {
    id: "invoice-viewer",
    title: "invoice_viewer.exe",
    sample: "invoice_viewer.exe",
    samplePid: 6644,
    blurb: "Writes and starts %TEMP%\\svc_update.exe, which adds TaskCache keys, checks for tools and a VM, and gets NXDOMAIN.",
    conditions: [
      "Windows 10 x64 lab VM (LAB-VM01), user lab, elevated command prompt (High integrity)",
      "Started from cmd.exe in C:\\Users\\lab\\Desktop\\samples",
      "FakeNet-NG (simulated): names under .invalid get NXDOMAIN, every other name gets 192.0.2.123",
      "Capture about 40 seconds",
    ],
    commandLine: "C:\\Users\\lab\\Desktop\\samples>invoice_viewer.exe",
    consoleOutput: [],
    start,
    end,
    findings: [
      { id: "b-start", title: "Process start from an elevated cmd.exe", kind: "process", why: "Parent, PID and High integrity.", limits: "Elevation was the analyst's choice.", filters: [{ column: "Operation", relation: "is", value: "Process Create", action: "include" }, { column: "Process Name", relation: "is", value: "cmd.exe", action: "include" }], steps: ["start"], where: ["procmon", "tree", "sim"] },
      { id: "b-drop", title: "Dropped file %TEMP%\\svc_update.exe", kind: "file", why: "A new executable written by the sample. Hash it and analyse it.", limits: "Installers also drop files.", filters: [{ column: "Operation", relation: "is", value: "WriteFile", action: "include" }, { column: "Process Name", relation: "is", value: "invoice_viewer.exe", action: "include" }], steps: ["drop"], where: ["procmon", "regshot", "sim"] },
      { id: "b-child", title: "Started svc_update.exe /install", kind: "process", why: "Write then run: the dropped file executed.", limits: "Installers start what they unpack.", filters: [{ column: "Operation", relation: "is", value: "Process Create", action: "include" }], steps: ["child"], where: ["procmon", "tree", "sim"] },
      { id: "b-anti", title: "Tool and VM checks", kind: "anti-analysis", why: "It looked for analysis tools and VM traces.", limits: "Shows what it looked for, not what it decided.", filters: [{ column: "Result", relation: "is", value: "NAME NOT FOUND", action: "include" }, { column: "Process Name", relation: "is", value: "svc_update.exe", action: "include" }], steps: ["toolcheck", "vmcheck"], where: ["procmon", "sim"] },
      { id: "b-task", title: "TaskCache keys for a task named svc_update", kind: "persistence", why: "A scheduled task persistence lead, written by the sample itself.", limits: "Keys alone may not make a working task. Verify with schtasks or Autoruns.", filters: [{ column: "Path", relation: "contains", value: "\\Schedule\\TaskCache", action: "include" }, { column: "Process Name", relation: "is", value: "svc_update.exe", action: "include" }], steps: ["task"], where: ["procmon", "regshot", "sim"] },
      { id: "b-dns", title: `NXDOMAIN for ${NXNAME}`, kind: "network", why: "A random looking name: a network indicator and maybe a fake-network test.", limits: "One answer does not show a change in behaviour.", filters: [{ column: "Operation", relation: "is", value: "UDP Send", action: "include" }, { column: "Path", relation: "ends with", value: ":53", action: "include" }], steps: ["nx"], where: ["network", "sim"] },
    ],
    story: [
      "invoice_viewer.exe (PID 6644) read 106,496 bytes from the end of its own file, wrote them to %TEMP%\\svc_update.exe and started it with /install, then showed an error and exited.",
      "svc_update.exe (PID 7012) looked for VirtualBox and VMware traces, read the disk name, and created TaskCache keys for a task named svc_update (persistence lead, to verify).",
      `It looked up ${NXNAME}, got NXDOMAIN and exited two seconds later. No other traffic from the sample family.`,
    ],
    netNotes: [
      "FakeNet-NG (simulated) with a host rule: names under .invalid get NXDOMAIN, as on the real internet. Every other name gets 192.0.2.123.",
      ".invalid is reserved (RFC 6761). It never resolves on a real network, so NXDOMAIN is the honest answer.",
      "The DNS Client service (svchost.exe, PID 1208) sends the packets for every program.",
    ],
    regshot: {
      comment: "invoice_viewer.exe, elevated, 1 minute",
      scanDirs: ["C:\\Users", "C:\\ProgramData", "C:\\Windows\\Prefetch"],
      shot1: "2026/12/24 15:19:12",
      shot2: "2026/12/24 15:21:30",
      stamp: "2026-12-24 15:20:31",
      images: [EXE, DROP],
      gui: [EXE],
      sampleFiles: SAMPLE_FILES,
      seed: 0xb0b1e58,
    },
  });
}
