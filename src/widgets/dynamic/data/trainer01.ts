/**
 * Scenario C: trainer01.exe --mih-selftest. A normal baseline: one registry read, one log file, exit 0.
 * Synthetic training data.
 */
import type { Scenario } from "./types";
import { Story, sampleStack } from "./builder";
import type { P } from "./builder";
import { createRng, clock, MS } from "./rng";
import { VM, analystShell, baseProcesses } from "./system";
import { addNoise, defenderScans } from "./noise";
import { assemble } from "./assemble";
import { FOLDER_LISTING, libraryInit, SAMPLE_FILES, networkNoise, windowsCleanup, sampleModule, sampleProc, synthSha256, wowDlls, wowStartup } from "./common";

const EXE = `${VM.samples}\\trainer01.exe`;
const KEY = "HKCU\\Software\\MIHx01\\Trainer";
const LOG = `${VM.samples}\\notes_sync.log`;

export function buildTrainer01(): Scenario {
  const r = createRng(0xc0ffee1);
  const start = clock(9, 45, 2, 640);
  const sampleStart = clock(9, 45, 9, 118.6);
  const s = new Story(r, sampleStart);
  for (const p of baseProcesses(clock(9, 30, 5), start)) s.addProc(p);
  const [cmdInfo, conInfo] = analystShell(4980, 4988, clock(9, 44, 51, 210), false);
  s.addProc(cmdInfo);
  s.addProc(conInfo);
  const CMD: P = { name: "cmd.exe", pid: 4980, tid: 4984 };
  const info = sampleProc({
    pid: 3316, ppid: 4980, name: "trainer01.exe", image: EXE, cmdline: "trainer01.exe --mih-selftest",
    description: "MIHx01 trainer 01", company: "MIHx01", sha256: synthSha256(r),
    strings: { image: ["--mih-selftest", "Software\\MIHx01\\Trainer", "notes_sync.log", "MIH{selftest_ok}"], memory: [] },
  });
  const T: P = { name: "trainer01.exe", pid: 3316, tid: 3320 };

  s.step({
    id: "start", kind: "process", pid: 4980, title: "cmd.exe starts trainer01.exe --mih-selftest",
    plain: "The analyst runs the training program with the argument --mih-selftest.",
    api: "CreateProcessW (in cmd.exe)",
    why: "This is the baseline run: it shows what a quiet, normal program looks like in every tool.",
    notProof: "Nothing. Every program starts this way.",
    seenIn: ["Procmon: Process Create, Process Start", "Process Explorer: a new line under cmd.exe"],
    finding: "c-start",
  });
  s.spawn(CMD, info, T.tid);
  s.endStep();

  s.wait(0.4);
  s.step({
    id: "load", kind: "module", pid: 3316, title: "The image and its DLLs load",
    plain: "Windows maps trainer01.exe (32-bit), the WOW64 layer, kernel32.dll, advapi32.dll and msvcrt.dll.",
    api: "Windows loader",
    why: "A short DLL list: no network or crypto libraries.",
    notProof: "Routine start-up.",
    seenIn: ["Procmon: Load Image", "Process Explorer: DLL view"],
  });
  wowStartup(s, T, sampleModule(EXE, 0xf000, "MIHx01 trainer 01", "MIHx01"));
  s.loadImages(T, wowDlls("advapi32", "msvcrt", "sechost", "rpcrt4"), 180);
  libraryInit(s, T, "trainer01.exe");
  s.endStep();

  s.wait(0.9);
  s.step({
    id: "reg", kind: "registry", pid: 3316, title: "Reads its settings from HKCU\\Software\\MIHx01\\Trainer",
    plain: "It reads Mode = selftest and LogLevel = 2. It also asks for Seed, which does not exist (NAME NOT FOUND), and uses a default.",
    api: "RegOpenKeyExW, RegQueryValueExW, RegCloseKey",
    why: "Reads show what a program depends on. BUFFER OVERFLOW before SUCCESS is the normal two-step size query.",
    notProof: "Reading settings is what every program does. Nothing was changed.",
    seenIn: ["Procmon: RegOpenKey, RegQueryValue", "Regshot: nothing (reads do not change anything)"],
    finding: "c-reg",
  });
  s.regOpen(T, KEY);
  s.regQuery(T, `${KEY}\\Mode`, "REG_SZ", "selftest", { twoStep: true });
  s.regQuery(T, `${KEY}\\LogLevel`, "REG_DWORD", "2");
  s.regQuery(T, `${KEY}\\Seed`, null);
  s.regClose(T, KEY);
  s.endStep();

  s.wait(0.6);
  s.step({
    id: "log", kind: "file", pid: 3316, title: "Writes notes_sync.log in its own folder",
    plain: "It creates notes_sync.log next to the program and writes 236 bytes: the self-test result.",
    api: "CreateFileW (CREATE_ALWAYS), WriteFile, CloseHandle",
    why: "Know where a program writes. A file in its own folder is the least surprising place.",
    notProof: "A log file is normal. The name alone means nothing: read the content.",
    seenIn: ["Procmon: CreateFile Created, WriteFile", "Regshot: Files added"],
    finding: "c-log",
  });
  s.dropFile(T, LOG, 236, { tag: "artefact", why: "The self-test log in the program's own folder. Expected output of a normal run.", alsoOk: ["configuration"] }, 4096, sampleStack("trainer01.exe", 0x11c4, "NtWriteFile", "WriteFile"));
  s.endStep();

  s.wait(0.3);
  s.step({
    id: "exit", kind: "process", pid: 3316, title: "Prints the result and exits with code 0",
    plain: "It prints MIH{selftest_ok} to the console and exits with code 0. The whole run took about two seconds.",
    api: "WriteConsoleW, ExitProcess(0)",
    why: "A clean exit and no persistence, children or traffic: this is what a baseline looks like.",
    notProof: "One quiet run does not prove a program is harmless in every case. It is a baseline for this setup.",
    seenIn: ["The console", "Procmon: Process Exit", "Process Explorer: red line, then gone"],
  });
  s.exit(T, 0, 655_360);
  s.endStep();

  const end = s.now + 14_000 * MS;
  addNoise(s, r, start, end, 640, { folderListing: FOLDER_LISTING, conhost: { pid: 4988, tid: 4992 } });
  networkNoise(s, r, start, end);
  windowsCleanup(s, r, Math.floor(start + (end - start) * 0.55));
  defenderScans(s, r, s.createdFiles);

  return assemble(s, {
    id: "trainer01",
    title: "trainer01.exe --mih-selftest",
    sample: "trainer01.exe",
    samplePid: 3316,
    blurb: "Normal baseline: reads one registry key, writes a log in its own folder and exits.",
    conditions: [
      "Windows 10 x64 lab VM (LAB-VM01), user lab, not elevated",
      "Started from cmd.exe in C:\\Users\\lab\\Desktop\\samples",
      "FakeNet-NG (simulated) answers every DNS name with 192.0.2.123",
      "Capture about 25 seconds",
    ],
    commandLine: "C:\\Users\\lab\\Desktop\\samples>trainer01.exe --mih-selftest",
    consoleOutput: ["trainer01 self-test", "mode: selftest, log level 2", "MIH{selftest_ok}"],
    start,
    end,
    findings: [
      { id: "c-start", title: "Process start from cmd.exe", kind: "process", why: "Parent, PID and command line.", limits: "Nothing about behaviour.", filters: [{ column: "Operation", relation: "is", value: "Process Create", action: "include" }, { column: "Process Name", relation: "is", value: "cmd.exe", action: "include" }], steps: ["start"], where: ["procmon", "tree", "sim"] },
      { id: "c-reg", title: "Reads HKCU\\Software\\MIHx01\\Trainer", kind: "registry", why: "The settings it depends on.", limits: "Reads change nothing.", filters: [{ column: "Operation", relation: "is", value: "RegQueryValue", action: "include" }, { column: "Process Name", relation: "is", value: "trainer01.exe", action: "include" }], steps: ["reg"], where: ["procmon", "sim"] },
      { id: "c-log", title: "Writes notes_sync.log in its own folder", kind: "file", why: "Its only change to the system.", limits: "A log is expected output.", filters: [{ column: "Operation", relation: "is", value: "WriteFile", action: "include" }, { column: "Process Name", relation: "is", value: "trainer01.exe", action: "include" }], steps: ["log"], where: ["procmon", "regshot", "sim"] },
    ],
    story: [
      "trainer01.exe (PID 3316), started from cmd.exe with --mih-selftest, read HKCU\\Software\\MIHx01\\Trainer (Mode, LogLevel; Seed missing).",
      "It wrote notes_sync.log (236 bytes) in its own folder, printed MIH{selftest_ok} and exited with code 0 after about two seconds.",
      "No child processes, no persistence, no network traffic from the sample. Every other event is Windows background.",
    ],
    netNotes: [
      "FakeNet-NG (simulated): every A query is answered with 192.0.2.123.",
      "All traffic in this capture comes from Windows services. This is the background you will see in every run.",
    ],
    regshot: {
      comment: "trainer01.exe --mih-selftest, baseline",
      scanDirs: ["C:\\Users", "C:\\ProgramData", "C:\\Windows\\Prefetch"],
      shot1: "2026/12/24 09:44:20",
      shot2: "2026/12/24 09:45:40",
      stamp: "2026-12-24 09:45:11",
      images: [EXE],
      gui: [],
      sampleFiles: SAMPLE_FILES,
      seed: 0xc0ffee2,
    },
  });
}
