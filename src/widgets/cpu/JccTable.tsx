// jcc-table: set the operands of cmp (or test), or toggle the flags yourself,
// and see for every conditional jump whether it jumps and why.
import { useMemo, useState } from "react";
import { FLAG_NAMES, Machine, assemble, type FlagName } from "../../engine/x86";
import type { WidgetProps } from "../types";
import { FLAG_HELP, evalCC, hN, parseNum, signed } from "./fmt";

type Size = 1 | 2 | 4;

interface JccRow {
  cc: number;
  names: string;
  rule: string;
  meaning: string;
  kind: "equality" | "unsigned" | "signed" | "flag";
}

const ROWS: JccRow[] = [
  { cc: 4, names: "je / jz", rule: "ZF = 1", meaning: "equal (the result is zero)", kind: "equality" },
  { cc: 5, names: "jne / jnz", rule: "ZF = 0", meaning: "not equal", kind: "equality" },
  { cc: 7, names: "ja / jnbe", rule: "CF = 0 and ZF = 0", meaning: "above (A > B unsigned)", kind: "unsigned" },
  { cc: 3, names: "jae / jnb / jnc", rule: "CF = 0", meaning: "above or equal (A >= B unsigned)", kind: "unsigned" },
  { cc: 2, names: "jb / jnae / jc", rule: "CF = 1", meaning: "below (A < B unsigned)", kind: "unsigned" },
  { cc: 6, names: "jbe / jna", rule: "CF = 1 or ZF = 1", meaning: "below or equal (A <= B unsigned)", kind: "unsigned" },
  { cc: 15, names: "jg / jnle", rule: "ZF = 0 and SF = OF", meaning: "greater (A > B signed)", kind: "signed" },
  { cc: 13, names: "jge / jnl", rule: "SF = OF", meaning: "greater or equal (A >= B signed)", kind: "signed" },
  { cc: 12, names: "jl / jnge", rule: "SF != OF", meaning: "less (A < B signed)", kind: "signed" },
  { cc: 14, names: "jle / jng", rule: "ZF = 1 or SF != OF", meaning: "less or equal (A <= B signed)", kind: "signed" },
  { cc: 8, names: "js", rule: "SF = 1", meaning: "the result is negative", kind: "flag" },
  { cc: 9, names: "jns", rule: "SF = 0", meaning: "the result is not negative", kind: "flag" },
  { cc: 0, names: "jo", rule: "OF = 1", meaning: "signed overflow", kind: "flag" },
  { cc: 1, names: "jno", rule: "OF = 0", meaning: "no signed overflow", kind: "flag" },
  { cc: 10, names: "jp / jpe", rule: "PF = 1", meaning: "even number of 1 bits in the low byte", kind: "flag" },
  { cc: 11, names: "jnp / jpo", rule: "PF = 0", meaning: "odd number of 1 bits in the low byte", kind: "flag" },
];

const REGS: Record<Size, [string, string]> = { 1: ["al", "bl"], 2: ["ax", "bx"], 4: ["eax", "ebx"] };

/** Run `mov A / mov B / cmp|test` on the real teaching CPU and return the flags. */
export function flagsFor(op: "cmp" | "test", a: number, b: number, size: Size): Record<FlagName, number> {
  const [ra, rb] = REGS[size];
  const mask = size === 4 ? 0xffffffff : size === 2 ? 0xffff : 0xff;
  const p = assemble(`mov ${ra}, ${(a & mask) >>> 0}\nmov ${rb}, ${(b & mask) >>> 0}\n${op} ${ra}, ${rb}`);
  const m = new Machine(p);
  m.run();
  const f = m.flags;
  return { CF: f.CF, PF: f.PF, AF: f.AF, ZF: f.ZF, SF: f.SF, OF: f.OF };
}

function why(row: JccRow, f: Record<FlagName, number>): string {
  const v = (n: FlagName) => `${n}=${f[n]}`;
  switch (row.cc) {
    case 4: case 5: return v("ZF");
    case 7: case 6: return `${v("CF")}, ${v("ZF")}`;
    case 3: case 2: return v("CF");
    case 15: case 14: return `${v("ZF")}, ${v("SF")}, ${v("OF")}`;
    case 13: case 12: return `${v("SF")}, ${v("OF")}`;
    case 8: case 9: return v("SF");
    case 0: case 1: return v("OF");
    default: return v("PF");
  }
}

export function JccTable({ config }: WidgetProps) {
  const [mode, setMode] = useState<"cmp" | "test" | "flags">(config?.mode === "flags" ? "flags" : config?.mode === "test" ? "test" : "cmp");
  const [size, setSize] = useState<Size>(4);
  const [aText, setAText] = useState(config?.a ?? "5");
  const [bText, setBText] = useState(config?.b ?? "-3");
  const [manual, setManual] = useState<Record<FlagName, number>>({ CF: 0, PF: 0, AF: 0, ZF: 0, SF: 0, OF: 0 });
  const mask = size === 4 ? 0xffffffff : size === 2 ? 0xffff : 0xff;
  const a = parseNum(aText);
  const b = parseNum(bText);
  const bad = mode !== "flags" && (a === null || b === null);
  const flags = useMemo(() => {
    if (mode === "flags") return manual;
    if (a === null || b === null) return null;
    return flagsFor(mode, a, b, size);
  }, [mode, manual, a, b, size]);

  const show = (v: number) => {
    const u = (v & mask) >>> 0;
    return { hex: "0x" + hN(u, size * 2), u, s: signed(u, size) };
  };
  const A = a !== null ? show(a) : null;
  const B = b !== null ? show(b) : null;
  const diff = A && B ? show(mode === "test" ? A.u & B.u : A.u - B.u) : null;

  return (
    <section className="widget cv cv-jcc" aria-label="Conditional jump table">
      <header className="widget-head">
        <div className="cv-headtext">
          <h3 className="widget-title">Conditional jumps and flags</h3>
          <span className="widget-sub">Every jcc only reads flags. cmp and test only set them.</span>
        </div>
        <span className="sim-label">Simulated CPU</span>
      </header>
      <div className="widget-body cv-stack-gap">
        <div className="row">
          <div className="segmented" role="group" aria-label="What sets the flags">
            <button type="button" aria-pressed={mode === "cmp"} onClick={() => setMode("cmp")}>cmp A, B</button>
            <button type="button" aria-pressed={mode === "test"} onClick={() => setMode("test")}>test A, B</button>
            <button type="button" aria-pressed={mode === "flags"} onClick={() => setMode("flags")}>Set flags yourself</button>
          </div>
          {mode !== "flags" ? (
            <div className="segmented" role="group" aria-label="Operand size">
              {([4, 2, 1] as Size[]).map((s) => (
                <button key={s} type="button" aria-pressed={size === s} onClick={() => setSize(s)}>
                  {s * 8}-bit
                </button>
              ))}
            </div>
          ) : null}
        </div>
        {mode !== "flags" ? (
          <div className="cv-jcc-ops">
            <label className="field">
              <span className="label">A ({REGS[size][0]})</span>
              <input className="input mono" value={aText} onChange={(e) => setAText(e.target.value)} aria-describedby="jcc-a-info" />
              {A ? (
                <span id="jcc-a-info" className="mono cv-small">
                  {A.hex}: unsigned {A.u}, signed {A.s}
                </span>
              ) : (
                <span className="cv-small cv-bad-text">Type a number: 42, -5, 0x2A or 'A'.</span>
              )}
            </label>
            <label className="field">
              <span className="label">B ({REGS[size][1]})</span>
              <input className="input mono" value={bText} onChange={(e) => setBText(e.target.value)} />
              {B ? (
                <span className="mono cv-small">
                  {B.hex}: unsigned {B.u}, signed {B.s}
                </span>
              ) : (
                <span className="cv-small cv-bad-text">Type a number: 42, -5, 0x2A or 'A'.</span>
              )}
            </label>
            <div className="field">
              <span className="label">{mode === "cmp" ? "cmp computes A - B (result thrown away)" : "test computes A AND B (result thrown away)"}</span>
              <span className="mono cv-jcc-res">{diff ? `${diff.hex} (signed ${diff.s})` : "?"}</span>
            </div>
          </div>
        ) : null}
        <div className="cv-flags cv-jcc-flags" role="group" aria-label="Flags">
          {FLAG_NAMES.filter((f) => f !== "AF").map((f) => {
            const val = flags ? flags[f] : 0;
            return mode === "flags" ? (
              <button
                key={f}
                type="button"
                className={"cv-flag" + (val ? " on" : "")}
                aria-pressed={val === 1}
                title={FLAG_HELP[f] + " Click to flip it."}
                onClick={() => setManual((x) => ({ ...x, [f]: x[f] ? 0 : 1 }))}
              >
                <span className="cv-flag-n">{f}</span>
                <span className="cv-flag-v mono">{val}</span>
              </button>
            ) : (
              <span key={f} className={"cv-flag" + (val ? " on" : "")} title={FLAG_HELP[f]}>
                <span className="cv-flag-n">{f}</span>
                <span className="cv-flag-v mono">{flags ? val : "?"}</span>
              </span>
            );
          })}
        </div>
        {bad ? <p className="note note-bad">Fix the operands to see the table.</p> : null}
        <div className="table-wrap">
          <table className="table cv-jcc-table">
            <thead>
              <tr>
                <th scope="col">Jump</th>
                <th scope="col">Jumps when</th>
                <th scope="col">Meaning after cmp A, B</th>
                <th scope="col">Now</th>
              </tr>
            </thead>
            <tbody>
              {ROWS.map((r) => {
                const taken = flags ? evalCC(r.cc, flags) : false;
                return (
                  <tr key={r.cc} className={flags ? (taken ? "cv-jt" : "cv-jn") : undefined}>
                    <td className="mono">{r.names}</td>
                    <td className="mono">{r.rule}</td>
                    <td>
                      {r.meaning}
                      {r.kind !== "flag" && r.kind !== "equality" ? <span className={"badge cv-kind " + (r.kind === "signed" ? "badge-violet" : "badge-teal")}>{r.kind}</span> : null}
                    </td>
                    <td>
                      {flags ? (
                        <span className="cv-jcc-now">
                          <span className={"cv-jcc-verdict " + (taken ? "yes" : "no")}>{taken ? "jumps" : "no jump"}</span>
                          <span className="mono muted cv-small">{why(r, flags)}</span>
                        </span>
                      ) : (
                        "?"
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        {A && B && mode === "cmp" && flags ? (
          <p className="note note-info">
            Unsigned, A is {A.u === B.u ? "equal to" : A.u > B.u ? "above" : "below"} B. Signed, A is {A.s === B.s ? "equal to" : A.s > B.s ? "greater than" : "less than"} B.
            {A.u > B.u !== A.s > B.s && A.u !== B.u ? " The two answers differ, so ja and jg (or jb and jl) go different ways here." : ""}
          </p>
        ) : null}
      </div>
    </section>
  );
}
