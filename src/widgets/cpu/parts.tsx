// Building blocks shared by the CPU widgets: code editor, value cell, registers,
// flags, a small stack view and a data memory view.
import { useCallback, useRef, useState, useSyncExternalStore, type KeyboardEvent, type ReactNode, type UIEvent } from "react";
import { FLAG_NAMES, type FlagName, type Registers } from "../../engine/x86";
import { FLAG_HELP, a8, decTip, h2, h8, hN, printable } from "./fmt";
import { highlightLine } from "./highlight";
import type { Session } from "./session";

/** Re-render whenever the session changes. */
export function useSession(s: Session | null): number {
  const sub = useCallback((fn: () => void) => (s ? s.subscribe(fn) : () => {}), [s]);
  return useSyncExternalStore(sub, () => (s ? s.version : -1), () => (s ? s.version : -1));
}

// ------------------------------------------------------------------ code editor

export interface CodeEditorProps {
  value: string;
  onChange?: (v: string) => void;
  lang: "asm" | "c";
  label: string;
  readOnly?: boolean;
  /** 1-based line of the next instruction / current C line */
  currentLine?: number;
  errorLine?: number;
  /** extra gutter text per line (addresses and bytes) */
  gutter?: (line: number) => string | undefined;
  gutterWidth?: string;
  maxHeight?: number;
  /** lines that already ran (dimmed marker) */
  visited?: Set<number>;
}

export function CodeEditor(p: CodeEditorProps) {
  const lines = p.value.split("\n");
  const longest = lines.reduce((m, l) => Math.max(m, l.length), 0);
  const ref = useRef<HTMLDivElement>(null);
  const width = `max(100%, calc(${longest + 2}ch + 24px))`;
  const onKey = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === "Tab" && !e.shiftKey && !p.readOnly) {
      // Tab inserts two spaces; Escape then Tab leaves the editor (see the hint text).
      if ((e.currentTarget.dataset.escaped ?? "") === "1") {
        e.currentTarget.dataset.escaped = "";
        return;
      }
      e.preventDefault();
      const ta = e.currentTarget;
      const s = ta.selectionStart;
      const v = ta.value.slice(0, s) + "  " + ta.value.slice(ta.selectionEnd);
      p.onChange?.(v);
      requestAnimationFrame(() => {
        ta.selectionStart = ta.selectionEnd = s + 2;
      });
    } else if (e.key === "Escape") {
      e.currentTarget.dataset.escaped = "1";
    } else {
      e.currentTarget.dataset.escaped = "";
    }
  };
  const onScroll = (e: UIEvent<HTMLTextAreaElement>) => {
    // the outer box scrolls; keep the textarea itself from scrolling
    e.currentTarget.scrollTop = 0;
    e.currentTarget.scrollLeft = 0;
  };
  return (
    <div className="ce" ref={ref} style={{ maxHeight: p.maxHeight ?? 420 }}>
      <div className="ce-gutter" aria-hidden="true" style={p.gutter ? { minWidth: p.gutterWidth ?? "24ch" } : undefined}>
        {lines.map((_, i) => {
          const ln = i + 1;
          const g = p.gutter?.(ln);
          return (
            <div key={i} className={"ce-gl" + (ln === p.currentLine ? " cur" : "") + (ln === p.errorLine ? " err" : "")}>
              {p.gutter ? <span className="ce-bytes">{g ?? ""}</span> : null}
              <span className="ce-ln">{ln === p.currentLine ? "\u25B6" : ln === p.errorLine ? "!" : ln}</span>
            </div>
          );
        })}
      </div>
      <div className="ce-code" style={{ width }}>
        <pre className="ce-hl" aria-hidden="true">
          {lines.map((l, i) => (
            <div
              key={i}
              className={
                "ce-line" +
                (i + 1 === p.currentLine ? " cur" : "") +
                (i + 1 === p.errorLine ? " err" : "") +
                (p.visited?.has(i + 1) ? " seen" : "")
              }
            >
              {highlightLine(l, p.lang)}
            </div>
          ))}
        </pre>
        <textarea
          className="ce-ta"
          value={p.value}
          aria-label={p.label}
          spellCheck={false}
          autoCapitalize="off"
          autoComplete="off"
          autoCorrect="off"
          wrap="off"
          readOnly={p.readOnly}
          rows={lines.length}
          onChange={(e) => p.onChange?.(e.target.value)}
          onKeyDown={onKey}
          onScroll={onScroll}
          style={{ width }}
        />
      </div>
    </div>
  );
}

// ------------------------------------------------------------------ values

export function Val({ v, bytes = 4, changed, className }: { v: number; bytes?: 1 | 2 | 4; changed?: boolean; className?: string }) {
  return (
    <span className={"cv-val mono" + (changed ? " changed" : "") + (className ? " " + className : "")} title={decTip(v, bytes)}>
      {hN(v, bytes * 2)}
    </span>
  );
}

// ------------------------------------------------------------------ registers

const REG_ROWS: (keyof Registers)[] = ["eax", "ebx", "ecx", "edx", "esi", "edi", "ebp", "esp", "eip"];
const SUB: Record<string, [string, number, 1 | 2][]> = {
  eax: [["AX", 0, 2], ["AH", 8, 1], ["AL", 0, 1]],
  ebx: [["BX", 0, 2], ["BH", 8, 1], ["BL", 0, 1]],
  ecx: [["CX", 0, 2], ["CH", 8, 1], ["CL", 0, 1]],
  edx: [["DX", 0, 2], ["DH", 8, 1], ["DL", 0, 1]],
  esi: [["SI", 0, 2]],
  edi: [["DI", 0, 2]],
  ebp: [["BP", 0, 2]],
  esp: [["SP", 0, 2]],
};
const REG_ROLE: Record<string, string> = {
  eax: "accumulator, return values",
  ebx: "general purpose",
  ecx: "counter (loop, shifts)",
  edx: "data, high half of mul/div",
  esi: "source index",
  edi: "destination index",
  ebp: "base pointer: the current stack frame",
  esp: "stack pointer: top of the stack",
  eip: "instruction pointer: the next instruction",
};

export interface RegPanelProps {
  regs: Registers;
  changed: Set<string>;
  /** double click / Enter to edit (debugger) */
  onEdit?: (name: keyof Registers, value: number) => void;
  onFollow?: (value: number) => void;
  compact?: boolean;
}

export function RegPanel({ regs, changed, onEdit, onFollow, compact }: RegPanelProps) {
  const [open, setOpen] = useState<string | null>(null);
  const [editing, setEditing] = useState<keyof Registers | null>(null);
  const [draft, setDraft] = useState("");
  const commit = () => {
    if (editing && onEdit) {
      const t = draft.trim().replace(/^0x/i, "");
      if (/^[0-9a-f]{1,8}$/i.test(t)) onEdit(editing, parseInt(t, 16) >>> 0);
    }
    setEditing(null);
  };
  return (
    <div className={"cv-regs" + (compact ? " compact" : "")} role="table" aria-label="Registers">
      {REG_ROWS.map((r) => {
        const v = regs[r];
        const isOpen = open === r;
        const sub = SUB[r];
        return (
          <div key={r} className={"cv-reg" + (r === "eip" ? " eip" : "")} role="row">
            <button
              type="button"
              className="cv-reg-name"
              role="rowheader"
              aria-expanded={sub ? isOpen : undefined}
              title={`${r.toUpperCase()}: ${REG_ROLE[r]}${sub ? ". Click to show the smaller parts." : ""}`}
              onClick={() => sub && setOpen(isOpen ? null : r)}
              disabled={!sub}
            >
              {r.toUpperCase()}
            </button>
            {editing === r ? (
              <input
                className="cv-reg-input mono"
                autoFocus
                aria-label={`New value for ${r.toUpperCase()} in hex`}
                value={draft}
                onChange={(e) => setDraft(e.target.value)}
                onBlur={commit}
                onKeyDown={(e) => {
                  if (e.key === "Enter") commit();
                  if (e.key === "Escape") setEditing(null);
                }}
              />
            ) : onEdit ? (
              <button
                type="button"
                className="cv-reg-val"
                role="cell"
                title={`${decTip(v)}. Double click (or Enter) to change it.`}
                onDoubleClick={() => {
                  setEditing(r);
                  setDraft(a8(v));
                }}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    setEditing(r);
                    setDraft(a8(v));
                  }
                }}
              >
                <Val v={v} changed={changed.has(r)} />
              </button>
            ) : (
              <span role="cell" className="cv-reg-val">
                <Val v={v} changed={changed.has(r)} />
              </span>
            )}
            {onFollow && r !== "eip" ? (
              <button type="button" className="cv-follow" title={`Show the memory at ${h8(v)} in the dump`} aria-label={`Follow ${r.toUpperCase()} in dump`} onClick={() => onFollow(v)}>
                dump
              </button>
            ) : null}
            {isOpen && sub ? (
              <div className="cv-sub" role="cell">
                {sub.map(([n, sh, sz]) => {
                  const sv = (v >>> sh) & (sz === 2 ? 0xffff : 0xff);
                  return (
                    <span key={n} className="cv-subreg" title={decTip(sv, sz)}>
                      <span className="muted">{n}</span> <span className="mono">{hN(sv, sz * 2)}</span>
                    </span>
                  );
                })}
              </div>
            ) : null}
          </div>
        );
      })}
    </div>
  );
}

// ------------------------------------------------------------------ flags

export function FlagPanel({
  flags,
  undef,
  changed,
  onFlip,
}: {
  flags: Record<FlagName, number>;
  undef: ReadonlySet<FlagName>;
  changed: Set<string>;
  onFlip?: (f: FlagName) => void;
}) {
  return (
    <div className="cv-flags" role="group" aria-label="Flags">
      {FLAG_NAMES.map((f) => {
        const u = undef.has(f);
        const val = u ? "?" : String(flags[f]);
        const tip = FLAG_HELP[f] + (u ? " Its value is undefined after the last instruction that changed it." : "") + (onFlip ? " Double click (or Enter) to flip it." : "");
        const cls = "cv-flag" + (changed.has(f) ? " changed" : "") + (flags[f] && !u ? " on" : "") + (u ? " undef" : "");
        return onFlip ? (
          <button
            key={f}
            type="button"
            className={cls}
            title={tip}
            aria-label={`${f} = ${u ? "undefined" : val}`}
            onDoubleClick={() => onFlip(f)}
            onKeyDown={(e) => {
              if (e.key === "Enter" || e.key === " ") {
                e.preventDefault();
                onFlip(f);
              }
            }}
          >
            <span className="cv-flag-n">{f}</span>
            <span className="cv-flag-v mono">{val}</span>
          </button>
        ) : (
          <span key={f} className={cls} title={tip}>
            <span className="cv-flag-n">{f}</span>
            <span className="cv-flag-v mono">{val}</span>
          </span>
        );
      })}
    </div>
  );
}

// ------------------------------------------------------------------ stack

export interface StackRowInfo {
  addr: number;
  value: number;
  comment: string;
}

/** Comments for stack slots: return addresses, saved EBP, arguments, strings. */
export function stackComment(s: Session, addr: number, value: number): string {
  const m = s.m;
  const parts: string[] = [];
  const regs = m.regs;
  const frames = m.callStack;
  for (let i = frames.length - 1; i >= 0; i--) {
    const f = frames[i];
    if (f.esp === addr) {
      parts.push(`return to ${h8(f.returnAddress)}${s.nameOf(f.returnAddress) ? ` (${s.nameOf(f.returnAddress)})` : ""}`);
      break;
    }
    const k = (addr - f.esp - 4) / 4;
    if (Number.isInteger(k) && k >= 0 && k < 4 && (i === 0 || addr < frames[i - 1].esp)) {
      parts.push(`arg ${k + 1} of ${f.name ?? s.nameOf(f.target) ?? h8(f.target)}`);
      break;
    }
  }
  if (!parts.length) {
    // a value that looks like a return address (just after a call)
    const prevCall = s.program.instructions.find((ins) => ins.op === "call" && ins.addr + ins.size === value);
    if (prevCall && addr >= regs.esp) parts.push(`return to ${h8(value)}`);
  }
  if (addr === regs.ebp && regs.ebp >= regs.esp) parts.push("saved EBP of the caller");
  const nm = s.nameOf(value);
  if (nm && !parts.some((p) => p.startsWith("return"))) {
    parts.push(nm);
  }
  if (value >= s.program.dataBase && value < s.program.dataBase + 0x1000) {
    try {
      const str = m.readCString(value, 40);
      if (str.length >= 2 && /^[\x20-\x7e]+$/.test(str)) parts.push(`"${str}"`);
    } catch {
      /* not readable */
    }
  } else if (value >= regs.esp && value < 0x001a0000 && value !== 0) {
    try {
      const str = m.readCString(value, 40);
      if (str.length >= 2 && /^[\x20-\x7e]+$/.test(str)) parts.push(`stack string "${str}"`);
    } catch {
      /* ignore */
    }
  }
  return parts.join(", ");
}

export function stackRows(s: Session, from: number, count: number): StackRowInfo[] {
  const rows: StackRowInfo[] = [];
  for (let i = 0; i < count; i++) {
    const a = (from + i * 4) >>> 0;
    let v = 0;
    try {
      v = s.m.read32(a);
    } catch {
      break;
    }
    rows.push({ addr: a, value: v, comment: stackComment(s, a, v) });
  }
  return rows;
}

export function StackView({ s, count = 8, before = 1, onFollow, label = "Stack" }: { s: Session; count?: number; before?: number; onFollow?: (v: number) => void; label?: string }) {
  const esp = s.m.regs.esp;
  const ebp = s.m.regs.ebp;
  const rows = stackRows(s, esp - before * 4, count);
  return (
    <div className="cv-stack" role="table" aria-label={label}>
      {rows.map((r) => {
        const isEsp = r.addr === esp;
        const isEbp = r.addr === ebp && ebp !== 0;
        const ch = [0, 1, 2, 3].some((k) => s.changed.mem.has(r.addr + k));
        return (
          <div key={r.addr} role="row" className={"cv-srow" + (isEsp ? " esp" : "") + (r.addr < esp ? " free" : "")}>
            <span className="cv-sptr" role="cell">
              {isEsp ? <span className="cv-tag esp">ESP</span> : null}
              {isEbp ? <span className="cv-tag ebp">EBP</span> : null}
            </span>
            <span className="mono cv-saddr" role="cell">{a8(r.addr)}</span>
            <span role="cell">
              {onFollow ? (
                <button type="button" className="cv-linkval" title={`${decTip(r.value)}. Click to follow in the dump.`} onClick={() => onFollow(r.value)}>
                  <Val v={r.value} changed={ch} />
                </button>
              ) : (
                <Val v={r.value} changed={ch} />
              )}
            </span>
            <span className="cv-scomment" role="cell">{r.addr < esp ? "(free: below ESP)" : r.comment}</span>
          </div>
        );
      })}
    </div>
  );
}

// ------------------------------------------------------------------ memory

export function HexDump({
  s,
  start,
  rows = 6,
  highlight,
}: {
  s: Session;
  start: number;
  rows?: number;
  /** address range to outline (e.g. the followed pointer) */
  highlight?: [number, number];
}) {
  const out: ReactNode[] = [];
  const base = start & ~0xf;
  for (let r = 0; r < rows; r++) {
    const a = (base + r * 16) >>> 0;
    const cells: ReactNode[] = [];
    let ascii = "";
    for (let i = 0; i < 16; i++) {
      const ad = a + i;
      let b: number | null = null;
      try {
        b = s.m.read8(ad);
      } catch {
        b = null;
      }
      const ch = s.changed.mem.has(ad);
      const hl = highlight && ad >= highlight[0] && ad < highlight[1];
      cells.push(
        <span key={i} className={"b" + (b === 0 ? " zero" : "") + (ch ? " changed" : "") + (hl ? " hl" : "") + (i === 8 ? " gap" : "")} title={b === null ? `${h8(ad)}: not mapped` : `${h8(ad)} = ${b}`}>
          {b === null ? "??" : h2(b)}
        </span>,
      );
      ascii += b === null ? " " : printable(b);
    }
    out.push(
      <div key={a} className="cv-hexrow">
        <span className="off">{a8(a)}</span>
        <span className="cv-hexbytes">{cells}</span>
        <span className="cv-ascii">{ascii}</span>
      </div>,
    );
  }
  return (
    <div className="hexgrid cv-hex" role="group" aria-label={`Memory from ${h8(base)}`}>
      {out}
    </div>
  );
}

/** Data symbols of the program with their current values. */
export function DataView({ s }: { s: Session }) {
  const p = s.program;
  if (!p.dataSymbols.length) return null;
  return (
    <div className="cv-data" role="table" aria-label="Data section">
      {p.dataSymbols.slice(0, 24).map((sym) => {
        const n = Math.max(0, Math.min(sym.length, 32));
        const units: ReactNode[] = [];
        let changed = false;
        for (let i = 0; i < n; i += sym.unit) {
          let v = 0;
          try {
            v = sym.unit === 4 ? s.m.read32(sym.addr + i) : sym.unit === 2 ? s.m.read16(sym.addr + i) : s.m.read8(sym.addr + i);
          } catch {
            break;
          }
          let c = false;
          for (let k = 0; k < sym.unit; k++) if (s.changed.mem.has(sym.addr + i + k)) c = true;
          changed ||= c;
          if (units.length < (sym.unit === 1 ? 16 : 8)) units.push(<Val key={i} v={v} bytes={sym.unit} changed={c} />);
        }
        let text = "";
        if (sym.unit === 1) {
          try {
            const str = s.m.readCString(sym.addr, Math.min(sym.length, 48));
            if (str.length && /^[\x20-\x7e]*$/.test(str)) text = `"${str}"`;
          } catch {
            /* ignore */
          }
        }
        return (
          <div key={sym.name + sym.addr} className="cv-drow" role="row">
            <span className="cv-dname mono" role="rowheader">{sym.name}</span>
            <span className="mono muted" role="cell">{a8(sym.addr)}</span>
            <span className="cv-dvals" role="cell">
              {units}
              {sym.length > n ? <span className="muted"> …</span> : null}
            </span>
            {text ? <span className={"cv-dtext mono" + (changed ? " changed" : "")} role="cell">{text}</span> : null}
          </div>
        );
      })}
    </div>
  );
}

/** Address + instruction bytes text for an editor gutter line. */
export function bytesGutter(s: Session | null, line: number): string | undefined {
  if (!s) return undefined;
  const p = s.program;
  const idx = p.lineToInstr.get(line);
  if (idx !== undefined) {
    const ins = p.instructions[idx];
    const b = ins.bytes.slice(0, 6).map(h2).join(" ") + (ins.bytes.length > 6 ? "…" : "");
    return `${a8(ins.addr)} ${b}`;
  }
  const d = p.dataSymbols.find((x) => x.line === line);
  if (d) {
    const off = d.addr - p.dataBase;
    const raw = Array.from(p.data.slice(off, off + Math.min(d.length, 6))).map(h2).join(" ");
    return `${a8(d.addr)} ${raw}${d.length > 6 ? "…" : ""}`;
  }
  return undefined;
}
