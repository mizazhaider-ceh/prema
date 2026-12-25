/**
 * Scenario A: notes_sync.exe, started from cmd.exe. Synthetic training data.
 * Config file, a log, a Run value, a short-lived helper, DNS and an HTTP check every 60 s.
 */
import type { Scenario } from "./types";
import { Story, sampleStack } from "./builder";
import type { P } from "./builder";
import { createRng, clock, MS, SEC } from "./rng";
import { VM, analystShell, baseProcesses } from "./system";
import { addNoise, defenderScans } from "./noise";
import { assemble } from "./assemble";
import { FAKENET_HTML, FOLDER_LISTING, libraryInit, SAMPLE_FILES, fakeHttpHeaders, networkNoise, windowsCleanup, sampleModule, sampleProc, synthSha256, wowDlls, wowStartup } from "./common";

const RUN = "HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Run";
const CFG_KEY = "HKCU\\Software\\NotesSync";
const DIR = `${VM.appData}\\NotesSync`;
const INI = `${DIR}\\settings.ini`;
const LOG = `${DIR}\\sync.log`;
const EXE = `${VM.samples}\\notes_sync.exe`;
const HELPER = `${VM.samples}\\notes_helper.exe`;
const HOST = "sync.notes-cloud.example";
const SERVER = "203.0.113.25";
const RUN_DATA = `"${EXE}" /background`;
const INSTALL_ID = "MIH-7F3A";

export function buildNotesSync(): Scenario {
  const r = createRng(0x0a11ce5);
  const start = clock(14, 1, 58, 120);
  const sampleStart = clock(14, 2, 10, 904.3);
  const s = new Story(r, sampleStart);
  for (const p of baseProcesses(clock(13, 38, 20), start)) s.addProc(p);
  const [cmdInfo, conInfo] = analystShell(4980, 4988, clock(14, 1, 41, 330), false);
  s.addProc(cmdInfo);
  s.addProc(conInfo);
  const CMD: P = { name: "cmd.exe", pid: 4980, tid: 4984 };

  const nsInfo = sampleProc({
    pid: 2944, ppid: 4980, name: "notes_sync.exe", image: EXE, cmdline: "notes_sync.exe",
    description: "Notes Sync", sha256: synthSha256(r),
    strings: {
      image: ["notes_sync.exe", "settings.ini", "sync.log", "/api/v1/check", HOST, "NotesSync/2.1", "Local\\MIH-NotesSync-01"],
      memory: [SERVER, `http://${HOST}/api/v1/check`, `X-Install-Id: ${INSTALL_ID}`, RUN_DATA],
    },
  });
  const NS: P = { name: "notes_sync.exe", pid: 2944, tid: 2948 };
  const image = sampleModule(EXE, 0x1d000, "Notes Sync");

  // 1. start
  s.step({
    id: "start", kind: "process", pid: 4980, title: "cmd.exe starts notes_sync.exe",
    plain: "The analyst types notes_sync.exe in the command prompt. cmd.exe asks Windows to create a new process.",
    api: "CreateProcessW (in cmd.exe)",
    why: "The parent, the command line and the start time are the first facts of every report.",
    notProof: "Starting a program proves nothing about what it does. Every program starts this way.",
    seenIn: ["Procmon: Process Create in cmd.exe, Process Start in the child", "Process Explorer: a new green line under cmd.exe"],
    finding: "a-start",
  });
  s.spawn(CMD, nsInfo, NS.tid);
  s.endStep();

  // 2. loader
  s.wait(0.4);
  s.step({
    id: "load", kind: "module", pid: 2944, title: "Windows maps the image and the first DLLs",
    plain: "The loader maps notes_sync.exe at 0x00400000, then ntdll.dll, the WOW64 layer (it is a 32-bit program) and kernel32.dll.",
    api: "Windows loader (LdrInitializeThunk), no call in the sample",
    why: "The image base and the WOW64 DLLs tell you the program is 32-bit. Use the base to rebase addresses from a Procmon stack.",
    notProof: "These loads happen for every 32-bit program. They say nothing about intent.",
    seenIn: ["Procmon: Load Image", "Process Explorer: DLL view (Ctrl+D)"],
  });
  wowStartup(s, NS, image);
  s.endStep();

  s.wait(2.1);
  s.step({
    id: "imports", kind: "module", pid: 2944, title: "Imported DLLs load: registry, CRT, sockets, WinINet",
    plain: "The DLLs from the import table load: advapi32.dll (registry), msvcrt.dll, ws2_32.dll and wininet.dll (internet).",
    api: "Windows loader, from the import table",
    why: "wininet.dll and ws2_32.dll suggest network code. It is a lead for what to watch next.",
    notProof: "A loaded DLL is a capability, not an action. Many programs load wininet.dll and never connect.",
    seenIn: ["Procmon: Load Image", "Process Explorer: DLL view (Ctrl+D)", "Static: import table"],
  });
  s.loadImages(NS, wowDlls("advapi32", "msvcrt", "sechost", "rpcrt4", "bcrypt", "shlwapi", "user32", "win32u", "gdi32", "version", "ws2_32", "iertutil", "wininet"), 210);
  libraryInit(s, NS, "notes_sync.exe", { dllProbes: ["VERSION.dll", "WININET.dll", "IPHLPAPI.DLL"], wininet: true });
  s.endStep();

  // 3. mutex and memory: no Procmon events
  s.wait(1.6);
  s.step({
    id: "mutex", kind: "check", pid: 2944, title: "Creates a named mutex",
    plain: "The program creates a mutex named Local\\MIH-NotesSync-01. A second copy that starts later would find it and exit.",
    api: "CreateMutexW",
    why: "A fixed mutex name is a good host indicator. You can search for it in Process Explorer (Ctrl+F).",
    notProof: "A mutex only shows the program wants one running copy. Many normal apps do this.",
    seenIn: ["Process Explorer: handle view (Ctrl+H), type Mutant", "Not in Procmon: it does not log mutex creation"],
  });
  s.handle(2944, "Mutant", "\\Sessions\\1\\BaseNamedObjects\\MIH-NotesSync-01", "0x1F0001");
  s.endStep();

  s.wait(0.3);
  s.step({
    id: "alloc", kind: "memory", pid: 2944, title: "Allocates a buffer for its configuration",
    plain: "The program reserves 64 KB of private memory, readable and writable, to build its configuration text.",
    api: "VirtualAlloc(NULL, 0x10000, MEM_COMMIT | MEM_RESERVE, PAGE_READWRITE)",
    why: "Read-write memory is normal data memory. Watch for memory that later becomes executable.",
    notProof: "A read-write buffer is ordinary. Only a change to an executable protection would be worth a closer look.",
    seenIn: ["Process Explorer or a debugger: memory map", "Not in Procmon: memory allocation is not logged"],
  });
  s.alloc(2944, 0x00530000, 0x10000, "PAGE_READWRITE", "configuration text");
  s.endStep();

  // 4. first-run checks
  s.wait(0.9);
  s.step({
    id: "firstrun", kind: "registry", pid: 2944, title: "Looks for its own settings and does not find them",
    plain: "It tries to open HKCU\\Software\\NotesSync (NAME NOT FOUND) and %APPDATA%\\NotesSync\\settings.ini (PATH NOT FOUND, the folder is missing).",
    api: "RegOpenKeyExW, CreateFileW with OPEN_EXISTING",
    why: "NAME NOT FOUND shows what a program looks for. Here it reveals the config locations before they exist.",
    notProof: "Failed lookups are normal on a first run. They do not show anything harmful.",
    seenIn: ["Procmon: Result is NAME NOT FOUND / PATH NOT FOUND"],
  });
  s.regOpen(NS, CFG_KEY, "NAME NOT FOUND");
  s.fileCreate(NS, INI, { result: "PATH NOT FOUND", access: "Generic Read", share: "Read" });
  s.endStep();

  s.wait(0.4);
  s.step({
    id: "mkdir", kind: "file", pid: 2944, title: "Creates the folder %APPDATA%\\NotesSync",
    plain: "It creates a new folder in the user's roaming AppData.",
    api: "CreateDirectoryW",
    why: "A new folder in AppData is a common place for a program's files. Note the full path.",
    notProof: "Many installed apps keep data in AppData. A folder alone is not suspicious.",
    seenIn: ["Procmon: CreateFile with Options Directory and OpenResult Created", "Regshot: Folders added"],
    finding: "a-files",
  });
  s.makeDir(NS, DIR, { tag: "artefact", why: "The program's own data folder. Record it as an artefact of the run.", alsoOk: ["configuration"] });
  s.endStep();

  s.wait(0.2);
  s.step({
    id: "ini", kind: "file", pid: 2944, title: "Writes settings.ini",
    plain: "It creates settings.ini (OpenResult: Created) and writes 412 bytes, then closes it.",
    api: "CreateFileW (CREATE_ALWAYS), WriteFile, CloseHandle",
    why: "A config file can hold server names, intervals and IDs. Copy it out of the VM before you revert.",
    notProof: "Writing a config file is what normal apps do. The content decides what it means.",
    seenIn: ["Procmon: CreateFile Created, WriteFile, CloseFile", "Regshot: Files added"],
    finding: "a-files",
  });
  s.dropFile(NS, INI, 412, { tag: "configuration", why: "The program's settings file: server, interval and install ID." }, 4096, sampleStack("notes_sync.exe", 0x15c7, "NtWriteFile", "WriteFile"));
  s.endStep();

  // 5. registry config
  s.wait(0.6);
  s.step({
    id: "regcfg", kind: "registry", pid: 2944, title: "Creates HKCU\\Software\\NotesSync and stores an install ID",
    plain: "It creates its own key under the user's Software key and writes the value InstallId = MIH-7F3A.",
    api: "RegCreateKeyExW, RegSetValueExW",
    why: "An install ID can link network requests to this host. Look for the same ID in the HTTP traffic.",
    notProof: "Programs store settings under HKCU\\Software all the time. This is configuration, not persistence.",
    seenIn: ["Procmon: RegCreateKey (REG_CREATED_NEW_KEY), RegSetValue", "Regshot: Keys added, Values added"],
    finding: "a-config",
  });
  s.regCreate(NS, CFG_KEY, true, { tag: "configuration", why: "The program's own settings key." });
  s.regSet(NS, CFG_KEY, "InstallId", "REG_SZ", INSTALL_ID, { tag: "configuration", why: "An ID for this install. It is sent in the HTTP header X-Install-Id." });
  s.regSet(NS, CFG_KEY, "Interval", "REG_DWORD", "60", { tag: "configuration", why: "60 seconds: matches the gap between the HTTP checks." });
  s.regClose(NS, CFG_KEY);
  s.endStep();

  // 6. Run key
  s.wait(0.3);
  s.step({
    id: "runkey", kind: "registry", pid: 2944, title: "Adds a Run value named NotesSync",
    plain: "It opens HKCU\\...\\CurrentVersion\\Run and writes NotesSync = \"...\\notes_sync.exe\" /background. Windows will start it at every logon of this user.",
    api: "RegOpenKeyExW (KEY_SET_VALUE), RegSetValueExW (REG_SZ)",
    why: "This is persistence: the program makes sure it runs again after a reboot. Record key, value name and data.",
    notProof: "It does not prove bad intent. Sync tools and chat apps also start at logon. It also does not prove the value survives: check after a reboot.",
    seenIn: ["Procmon: Operation is RegSetValue, Path contains \\CurrentVersion\\Run", "Regshot: Values added", "Autoruns: Logon tab"],
    finding: "a-run",
  });
  s.regOpen(NS, RUN, "SUCCESS", "Read/Write");
  s.regSet(NS, RUN, "NotesSync", "REG_SZ", RUN_DATA, { tag: "persistence", why: "A Run value starts the program at every logon of this user." }, sampleStack("notes_sync.exe", 0x1a41, "NtSetValueKey", "RegSetValueExW", "advapi32.dll"));
  s.regClose(NS, RUN);
  s.endStep();

  // 7. log
  s.wait(0.5);
  s.step({
    id: "log", kind: "file", pid: 2944, title: "Starts a log file",
    plain: "It creates sync.log next to settings.ini and writes one line.",
    api: "CreateFileW (OPEN_ALWAYS), WriteFile",
    why: "A log can tell you what the program thinks it is doing. Read it after the run.",
    notProof: "Logging is normal program behaviour.",
    seenIn: ["Procmon: CreateFile, WriteFile", "Regshot: Files added"],
    finding: "a-files",
  });
  let logSize = 0;
  const logLine = (n: number) => { s.fileWrite(NS, LOG, logSize, n); logSize += n; };
  const routineLog = (n: number) => { s.routine = true; logLine(n); s.routine = false; };
  s.fileCreate(NS, LOG, { access: "Generic Write, Read Attributes", disposition: "OpenIf", attributes: "N", share: "Read", openResult: "Created" });
  logLine(58);
  s.handle(2944, "File", LOG, "0x00120196");
  s.endStep();

  // 8. helper child
  s.wait(1.2);
  const helperInfo = sampleProc({
    pid: 5120, ppid: 2944, name: "notes_helper.exe", image: HELPER, cmdline: `"${HELPER}" --check-update`,
    description: "Notes Sync helper", sha256: synthSha256(r),
    strings: { image: ["--check-update", "settings.ini"], memory: [] },
  });
  const HP: P = { name: "notes_helper.exe", pid: 5120, tid: 5124 };
  s.step({
    id: "child", kind: "process", pid: 2944, title: "Starts notes_helper.exe --check-update",
    plain: "notes_sync.exe starts a second program from the samples folder with the argument --check-update.",
    api: "CreateProcessW",
    why: "Every child process is part of the sample's family. Add it to your Procmon filter and your report.",
    notProof: "A helper process is a common design. It does not prove anything by itself.",
    seenIn: ["Procmon: Operation is Process Create", "Process Explorer: a child under notes_sync.exe (if you catch it)"],
    finding: "a-child",
  });
  s.spawn(NS, helperInfo, HP.tid, sampleStack("notes_sync.exe", 0x1c0e, "NtCreateUserProcess", "CreateProcessW"));
  s.endStep();

  s.wait(0.3);
  s.step({
    id: "helper", kind: "process", pid: 5120, title: "The helper reads the config and exits at once",
    plain: "notes_helper.exe loads its DLLs, reads settings.ini and InstallId, then exits with code 0.",
    api: "CreateFileW, ReadFile, RegQueryValueExW, ExitProcess(0)",
    why: "Short-lived processes are easy to miss in Process Explorer, which polls about once a second. Procmon logs every one.",
    notProof: "Exit code 0 means the program said it succeeded. It does not tell you what it checked.",
    seenIn: ["Procmon: Process Start, Load Image, ReadFile, Process Exit", "Process Explorer: maybe one green and red flash"],
    finding: "a-child",
  });
  wowStartup(s, HP, sampleModule(HELPER, 0xa000, "Notes Sync helper"));
  s.loadImages(HP, wowDlls("advapi32", "msvcrt"), 160);
  libraryInit(s, HP, "notes_helper.exe");
  s.fileCreate(HP, INI, { access: "Generic Read", share: "Read" });
  s.fileQuery(HP, INI, "QueryStandardInformationFile");
  s.fileRead(HP, INI, 0, 412);
  s.fileClose(HP, INI);
  s.regOpen(HP, CFG_KEY);
  s.regQuery(HP, `${CFG_KEY}\\InstallId`, "REG_SZ", INSTALL_ID, { twoStep: true });
  s.regClose(HP, CFG_KEY);
  s.wait(28);
  s.exit(HP, 0, 712_704);
  s.endStep();

  // 9. network
  const beacon = (n: number, date: string) => {
    s.tcpSession(NS, SERVER, 80, {
      label: `HTTP check ${n}`,
      http: {
        method: "GET", uri: "/api/v1/check", host: HOST,
        headers: [["Host", HOST], ["User-Agent", "NotesSync/2.1 (Windows NT 10.0)"], ["Accept", "*/*"], ["X-Install-Id", INSTALL_ID], ["Connection", "close"]],
        status: 200, reason: "OK", respHeaders: fakeHttpHeaders(date, FAKENET_HTML), respBody: FAKENET_HTML,
      },
    });
    routineLog(64);
  };
  s.wait(2.4);
  s.step({
    id: "dns", kind: "network", pid: 2944, title: "Looks up sync.notes-cloud.example",
    plain: "It asks for the address of sync.notes-cloud.example. The DNS Client service (svchost.exe) sends the query. The simulated FakeNet-NG answers 192.0.2.123.",
    api: "getaddrinfo / DnsQuery_W (through the Dnscache service)",
    why: "A domain name is a network indicator. Record the exact name.",
    notProof: "The answer comes from the fake network, so 192.0.2.123 says nothing about the real server. A lookup is not a connection.",
    seenIn: ["Network explorer: DNS tab", "FakeNet-NG log", "Wireshark: dns", "Procmon: UDP Send by svchost.exe, not by the sample"],
    finding: "a-dns",
  });
  s.dnsLookup(NS, HOST, VM.fakeAnswer, { ttl: 300 });
  s.endStep();

  s.wait(6);
  s.step({
    id: "beacon-1", kind: "network", pid: 2944, title: "HTTP GET /api/v1/check to 203.0.113.25",
    plain: "It connects to 203.0.113.25 port 80, a fixed address in its config, not the DNS answer. It sends GET /api/v1/check with Host: sync.notes-cloud.example. FakeNet-NG diverts the connection and answers with its default page.",
    api: "InternetOpenW, InternetConnectW, HttpOpenRequestW, HttpSendRequestW (WinINet)",
    why: "The URL, the User-Agent and the X-Install-Id header are strong network indicators. The fixed IP is one too.",
    notProof: "A 200 OK came from FakeNet-NG, not from a real server. One request does not show a pattern yet.",
    seenIn: ["Procmon: TCP Connect, TCP Send, TCP Receive", "Network explorer: HTTP tab", "FakeNet-NG log", "Wireshark: http"],
    finding: "a-http",
  });
  beacon(1, "Thu, 24 Dec 2026 13:02:19 GMT");
  s.endStep();

  for (let n = 2; n <= 4; n++) {
    s.wait(60_000 + r.int(-250, 250) - 40);
    s.step({
      id: `beacon-${n}`, kind: "network", pid: 2944, title: `The same request again, about 60 s later (${n} of 4)`,
      plain: `After a pause of about 60 seconds it repeats the lookup (answered from the DNS cache, no packet) and the same GET /api/v1/check.`,
      api: "Sleep(60000), then the same WinINet calls",
      why: "A regular interval is a beacon pattern. Measure the gaps in the timeline: they match Interval = 60 in the registry.",
      notProof: "Regular check-ins are also what update checkers and sync tools do. The interval alone does not decide intent.",
      seenIn: ["Network explorer: timeline", "Wireshark: Statistics > I/O Graph", "Procmon: a 60 s gap between the sample's events"],
      finding: "a-http",
    });
    s.dnsLookup(NS, HOST, VM.fakeAnswer, { ttl: 300 });
    s.wait(r.int(1, 3));
    beacon(n, `Thu, 24 Dec 2026 13:0${2 + n - 1}:${String(19 + n).padStart(2, "0")} GMT`);
    s.endStep();
  }
  s.step({
    id: "running", kind: "wait", pid: 2944, title: "Still running when the capture stops",
    plain: "The program does not exit. It waits for the next check. The analyst stops the capture.",
    api: "Sleep / WaitForSingleObject",
    why: "A program that stays running is still active. Note it, and check it in Process Explorer before you revert.",
    notProof: "Staying resident is normal for a sync tool.",
    seenIn: ["Process Explorer: still listed", "Procmon: no Process Exit for PID 2944"],
  });
  s.endStep();
  s.regChanges.push({ change: { kind: "file", path: LOG, size: logSize }, tag: { tag: "artefact", why: "The program's log. Read it for clues, then keep it as an artefact." } });
  s.createdFiles.push({ path: LOG, t: sampleStart + 9 * SEC, size: logSize });

  const end = s.now + 4_200 * MS;
  // background
  addNoise(s, r, start, end, 1850, { folderListing: FOLDER_LISTING, conhost: { pid: 4988, tid: 4992 } });
  networkNoise(s, r, start, end);
  windowsCleanup(s, r, Math.floor(start + (end - start) * 0.62));
  defenderScans(s, r, s.createdFiles);

  return assemble(s, {
    id: "notes-sync",
    title: "notes_sync.exe",
    sample: "notes_sync.exe",
    samplePid: 2944,
    blurb: "A note sync tool: config file, Run value, helper process and an HTTP check every 60 s.",
    conditions: [
      "Windows 10 x64 lab VM (LAB-VM01), user lab, not elevated",
      "Started from cmd.exe in C:\\Users\\lab\\Desktop\\samples",
      "FakeNet-NG (simulated) answers every DNS name with 192.0.2.123 and diverts all TCP",
      "Capture about 3 minutes 20 seconds",
    ],
    commandLine: "C:\\Users\\lab\\Desktop\\samples>notes_sync.exe",
    consoleOutput: ["NotesSync 2.1 starting...", "Config saved to %APPDATA%\\NotesSync", "Sync check every 60 s. Press Ctrl+C to stop."],
    start,
    end,
    findings: [
      { id: "a-start", title: "Process start from cmd.exe", kind: "process", why: "The parent, PID and command line anchor the timeline.", limits: "Says nothing about behaviour.", filters: [{ column: "Operation", relation: "is", value: "Process Create", action: "include" }, { column: "Process Name", relation: "is", value: "cmd.exe", action: "include" }], steps: ["start"], where: ["procmon", "tree", "sim"] },
      { id: "a-files", title: "Folder, settings.ini and sync.log in %APPDATA%\\NotesSync", kind: "file", why: "Files the program created. Copy them out and read them.", limits: "Config and log files are normal for apps.", filters: [{ column: "Operation", relation: "is", value: "WriteFile", action: "include" }, { column: "Process Name", relation: "is", value: "notes_sync.exe", action: "include" }], steps: ["mkdir", "ini", "log"], where: ["procmon", "regshot", "sim"] },
      { id: "a-config", title: "Settings key HKCU\\Software\\NotesSync", kind: "registry", why: "InstallId and Interval explain the network traffic.", limits: "Configuration, not persistence.", filters: [{ column: "Operation", relation: "is", value: "RegSetValue", action: "include" }, { column: "Process Name", relation: "is", value: "notes_sync.exe", action: "include" }], steps: ["regcfg"], where: ["procmon", "regshot", "sim"] },
      { id: "a-run", title: "Run value NotesSync (starts at logon)", kind: "persistence", why: "The program will start again at every logon of this user.", limits: "Legitimate apps also use Run values. Confirm the data path and check after a reboot.", filters: [{ column: "Operation", relation: "is", value: "RegSetValue", action: "include" }, { column: "Process Name", relation: "is", value: "notes_sync.exe", action: "include" }], steps: ["runkey"], where: ["procmon", "regshot", "sim"] },
      { id: "a-child", title: "Child process notes_helper.exe --check-update", kind: "process", why: "Part of the sample's family. Filter on it too.", limits: "A helper process is a normal design.", filters: [{ column: "Operation", relation: "is", value: "Process Create", action: "include" }], steps: ["child", "helper"], where: ["procmon", "tree", "sim"] },
      { id: "a-dns", title: "DNS lookup of sync.notes-cloud.example", kind: "network", why: "A domain indicator.", limits: "The answer came from the fake network.", filters: [{ column: "Operation", relation: "is", value: "UDP Send", action: "include" }, { column: "Path", relation: "ends with", value: ":53", action: "include" }], steps: ["dns"], where: ["network", "sim"] },
      { id: "a-http", title: "GET /api/v1/check to 203.0.113.25:80 every 60 s", kind: "network", why: "URL, User-Agent, install ID header and a fixed IP: network indicators and a regular interval.", limits: "The responses are FakeNet-NG's. A regular interval is also normal for sync tools.", filters: [{ column: "Operation", relation: "begins with", value: "TCP", action: "include" }, { column: "Process Name", relation: "is", value: "notes_sync.exe", action: "include" }], steps: ["beacon-1", "beacon-2", "beacon-3", "beacon-4"], where: ["procmon", "network", "sim"] },
    ],
    story: [
      "notes_sync.exe (PID 2944), started from cmd.exe, created %APPDATA%\\NotesSync with settings.ini and sync.log, and the key HKCU\\Software\\NotesSync (InstallId MIH-7F3A, Interval 60).",
      "It added HKCU\\...\\CurrentVersion\\Run\\NotesSync, so it starts at every logon of this user (persistence).",
      "It started notes_helper.exe --check-update (it exited within a fraction of a second), looked up sync.notes-cloud.example and sent GET /api/v1/check to the fixed address 203.0.113.25:80 every 60 s.",
    ],
    netNotes: [
      "FakeNet-NG (simulated): every A query is answered with 192.0.2.123.",
      "Traffic to any address is diverted to a local listener, so the connection to 203.0.113.25 still reaches FakeNet-NG's HTTP listener.",
      "The DNS Client service (svchost.exe, PID 1208) sends the DNS packets. The process that wanted the name is shown as the requester.",
    ],
    regshot: {
      comment: "notes_sync.exe, run from cmd, 4 minutes",
      scanDirs: ["C:\\Users", "C:\\ProgramData", "C:\\Windows\\Prefetch"],
      shot1: "2026/12/24 14:00:52",
      shot2: "2026/12/24 14:06:31",
      stamp: "2026-12-24 14:05:40",
      images: [EXE, HELPER],
      gui: [],
      sampleFiles: SAMPLE_FILES,
      seed: 0x0a11ce6,
    },
  });
}
