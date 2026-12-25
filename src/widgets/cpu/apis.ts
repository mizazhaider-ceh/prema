// Harmless simulated API functions for the debugger and CPU widgets.
// Nothing here touches the real system: each stub reads its arguments from the
// simulated stack, writes one log line and returns a value in EAX.
//
// Log lines use a prefix the UI understands:
//   "out:" text the program printed (console or a message box)
//   "api:" a trace line, like an API monitor would show
import type { ImportFn, Machine } from "../../engine/x86";
import { cEscape, h8, hs } from "./fmt";

function str(m: Machine, addr: number, max = 256): string {
  try {
    return m.readCString(addr, max);
  } catch {
    return "<unreadable>";
  }
}

function wstr(m: Machine, addr: number, max = 256): string {
  let s = "";
  try {
    for (let i = 0; i < max; i++) {
      const c = m.read16(addr + i * 2);
      if (c === 0) break;
      s += String.fromCharCode(c);
    }
  } catch {
    return "<unreadable>";
  }
  return s;
}

/** Tiny printf: %s %d %i %u %x %X %c %p %%. Arguments come from the stack after the format. */
export function formatPrintf(m: Machine, fmt: string, firstArg: number): string {
  let argi = firstArg;
  return fmt.replace(/%([-0]?\d*)(l?)([sdiuxXcp%])/g, (_all, _w: string, _l: string, c: string) => {
    if (c === "%") return "%";
    const v = m.arg(argi++);
    switch (c) {
      case "s": return str(m, v);
      case "d": case "i": return String(v | 0);
      case "u": return String(v >>> 0);
      case "x": return (v >>> 0).toString(16);
      case "X": return (v >>> 0).toString(16).toUpperCase();
      case "c": return String.fromCharCode(v & 0xff);
      case "p": return h8(v);
    }
    return "";
  });
}

export const API_INFO: Record<string, { conv: "cdecl" | "stdcall"; args: number; what: string }> = {
  printf: { conv: "cdecl", args: -1, what: "prints formatted text (simulated console)" },
  puts: { conv: "cdecl", args: 1, what: "prints a string and a new line (simulated console)" },
  strcmp: { conv: "cdecl", args: 2, what: "compares two strings: returns 0 when equal" },
  strlen: { conv: "cdecl", args: 1, what: "returns the length of a string" },
  MessageBoxA: { conv: "stdcall", args: 4, what: "shows a message box (simulated: written to the log)" },
  GetTickCount: { conv: "stdcall", args: 0, what: "returns milliseconds since start (simulated fixed clock)" },
  CreateFileW: { conv: "stdcall", args: 7, what: "opens a file (simulated: no file is touched, returns a fake handle)" },
  ExitProcess: { conv: "stdcall", args: 1, what: "would end the process; the simulated stub only logs the call and returns" },
};

export const API_IMPLS: Record<string, ImportFn> = {
  printf: (m) => {
    const text = formatPrintf(m, str(m, m.arg(0)), 1);
    return { ret: text.length, log: "out:" + text };
  },
  puts: (m) => {
    const text = str(m, m.arg(0));
    return { ret: 0, log: "out:" + cEscape(text) };
  },
  strcmp: (m) => {
    const a = str(m, m.arg(0));
    const b = str(m, m.arg(1));
    const r = a === b ? 0 : a < b ? -1 : 1;
    return { ret: r >>> 0, log: `api:strcmp(${h8(m.arg(0))}, ${h8(m.arg(1))}) returned ${h8(r)}` };
  },
  strlen: (m) => {
    const s = str(m, m.arg(0), 4096);
    return { ret: s.length, log: `api:strlen(${h8(m.arg(0))}) returned ${hs(s.length)}` };
  },
  MessageBoxA: (m) => {
    const text = str(m, m.arg(1));
    const cap = m.arg(2) ? str(m, m.arg(2)) : "Error";
    return { ret: 1, pop: 16, log: `out:[message box "${cEscape(cap)}"] ${cEscape(text)}` };
  },
  GetTickCount: (m) => {
    const t = (0x0001e240 + m.steps * 15) >>> 0;
    return { ret: t, pop: 0, log: `api:GetTickCount() returned ${h8(t)}` };
  },
  CreateFileW: (m) => {
    const name = wstr(m, m.arg(0));
    return { ret: 0xa4, pop: 28, log: `api:CreateFileW(L"${cEscape(name)}", ...) returned 0x000000A4 (simulated handle, no file was opened)` };
  },
  ExitProcess: (m) => ({ ret: 0, pop: 4, log: `api:ExitProcess(${m.arg(0) | 0})` }),
};

export function apiImpls(names: string[]): Record<string, ImportFn> {
  const o: Record<string, ImportFn> = {};
  for (const n of names) if (API_IMPLS[n]) o[n] = API_IMPLS[n];
  return o;
}
