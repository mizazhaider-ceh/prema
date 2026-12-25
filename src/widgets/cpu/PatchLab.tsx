// patch-lab: edit the code bytes of a small program, see them decoded again,
// run the original and the patched program and compare the paths.
import { useMemo, useState } from "react";
import { assemble } from "../../engine/x86";
import type { WidgetProps } from "../types";
import { CC_MEANING, type Decoded } from "./decode";
import { a8, h2, h8, hs } from "./fmt";
import { PATCH_PRESETS, rebuild, runProgram, type PatchRun } from "./patch";

export interface PatchLabProps extends WidgetProps {
  preset?: string;
  onEvent?: (e: { type: string; detail?: unknown }) => void;
}

function parseBytes(t: string): number[] | null {
  const parts = t.trim().replace(/0x/gi, "").split(/[\s,]+/).filter(Boolean);
  if (!parts.length) return null;
  const out: number[] = [];
  for (const p of parts) {
    if (!/^[0-9a-f]{1,2}$/i.test(p)) return null;
    out.push(parseInt(p, 16));
  }
  return out;
}

function targetMath(d: Decoded): string | null {
  if (!d.branch) return null;
  const next = (d.addr + d.size) >>> 0;
  const raw = d.branch.relSize === 1 ? d.branch.rel & 0xff : d.branch.rel >>> 0;
  const rawText = d.branch.relSize === 1 ? h2(raw) : hs(raw);
  const sign = d.branch.rel < 0 ? `${d.branch.rel}` : `+${d.branch.rel}`;
  return `Target = next address ${h8(next)} + signed offset 0x${rawText.replace("0x", "")} (${sign}) = ${h8(d.branch.target)}.`;
}

export function PatchLab({ config, preset: presetProp, onEvent }: PatchLabProps) {
  const first = PATCH_PRESETS.find((p) => p.id === (presetProp ?? config?.program ?? config?.preset)) ?? PATCH_PRESETS[0];
  const [id, setId] = useState(first.id);
  const preset = PATCH_PRESETS.find((p) => p.id === id) ?? first;
  const orig = useMemo(() => assemble(preset.source), [preset]);
  const origRun = useMemo(() => runProgram(orig, preset), [orig, preset]);
  const [code, setCode] = useState<number[]>(() => Array.from(orig.code));
  const [sel, setSel] = useState<number>(() => orig.instructions.find((i) => i.op === "jcc")?.addr ?? orig.codeBase);
  const [draft, setDraft] = useState("");
  const [inputErr, setInputErr] = useState("");
  const [run, setRun] = useState<PatchRun | null>(null);
  const [why, setWhy] = useState("");

  const reset = (pid: string) => {
    const p = PATCH_PRESETS.find((x) => x.id === pid) ?? PATCH_PRESETS[0];
    const prog = assemble(p.source);
    setId(p.id);
    setCode(Array.from(prog.code));
    setSel(prog.instructions.find((i) => i.op === "jcc")?.addr ?? prog.codeBase);
    setRun(null);
    setWhy("");
    setDraft("");
    setInputErr("");
  };

  const rebuilt = useMemo(() => rebuild(orig, code, preset.source), [orig, code, preset]);
  const changedAt = (a: number) => code[a - orig.codeBase] !== orig.code[a - orig.codeBase];
  const patched = code.some((b, i) => b !== orig.code[i]);
  const selDec = rebuilt.listing.find((d) => sel >= d.addr && sel < d.addr + d.size);
  const origByAddr = new Map(orig.instructions.map((i) => [i.addr, i]));
  const labelAt = new Map<number, string>();
  for (const [n, a] of orig.labels) if (a < orig.codeEnd) labelAt.set(a, n);

  const write = (addr: number, bytes: number[], reason = "") => {
    const off = addr - orig.codeBase;
    if (off < 0 || off + bytes.length > code.length) {
      setInputErr(`Those bytes would go past the end of the code (${h8(orig.codeBase + code.length)}).`);
      return;
    }
    const next = code.slice();
    const before = next.slice(off, off + bytes.length);
    bytes.forEach((b, k) => (next[off + k] = b));
    setCode(next);
    setRun(null);
    setWhy(reason);
    setInputErr("");
    onEvent?.({ type: "patch", detail: { addr, before, after: bytes } });
  };

  const apply = () => {
    const b = parseBytes(draft);
    if (!b) {
      setInputErr("Type hex bytes such as 75 or 90 90.");
      return;
    }
    write(sel, b);
    setDraft("");
  };

  const doRun = () => {
    if (!rebuilt.program) return;
    const r = runProgram(rebuilt.program, preset);
    setRun(r);
    const changed = r.result !== origRun.result;
    onEvent?.({ type: "run", detail: { patched, result: r.result, original: origRun.result, branchChanged: changed } });
    if (changed) onEvent?.({ type: "branch-changed", detail: { result: r.result } });
  };

  const ranSet = new Set(run?.path ?? []);
  const origSet = new Set(origRun.path);

  return (
    <section className="widget cv cv-patch" aria-label="Patch lab">
      <header className="widget-head">
        <div className="cv-headtext">
          <h3 className="widget-title">Patch lab</h3>
          <span className="widget-sub">Change code bytes, decode them again, run both versions.</span>
        </div>
        <div className="row cv-headctl">
          <select className="select cv-select" value={id} onChange={(e) => reset(e.target.value)} aria-label="Program">
            {PATCH_PRESETS.map((p) => (
              <option key={p.id} value={p.id}>
                {p.title}
              </option>
            ))}
          </select>
          <span className="sim-label">Simulated CPU</span>
        </div>
      </header>
      <div className="widget-body cv-stack-gap">
        <p className="cv-goal">{preset.goal}</p>
        <div className="cv-patch-grid">
          <div className="cv-pane cv-patch-list">
            <div className="cv-pane-h">
              Code <span className="muted cv-hint">click a byte to select it</span>
            </div>
            <div className="cv-dis" role="table" aria-label="Code bytes and decoded instructions">
              <div className="cv-dis-row cv-dis-headrow" role="row">
                <span role="columnheader">Address</span>
                <span role="columnheader">Bytes</span>
                <span role="columnheader">Instruction</span>
              </div>
              {rebuilt.listing.map((d) => {
                const o = origByAddr.get(d.addr);
                const lab = labelAt.get(d.addr);
                const isSel = sel >= d.addr && sel < d.addr + d.size;
                const differs = !o || o.size !== d.size || d.bytes.some((b, k) => b !== o.bytes[k]);
                return (
                  <div
                    key={d.addr}
                    role="row"
                    className={"cv-dis-row" + (isSel ? " sel" : "") + (ranSet.has(d.addr) ? (origSet.has(d.addr) ? " ran" : " ran new") : "") + (d.unknown ? " bad" : "")}
                  >
                    <span role="cell" className="mono cv-dis-addr">
                      {lab ? <span className="cv-dis-label">{lab}:</span> : null}
                      {a8(d.addr)}
                    </span>
                    <span role="cell" className="cv-dis-bytes">
                      {d.bytes.map((b, k) => {
                        const a = d.addr + k;
                        return (
                          <button
                            key={k}
                            type="button"
                            className={"cv-byte mono" + (a === sel ? " sel" : "") + (changedAt(a) ? " changed" : "")}
                            aria-label={`Byte ${h2(b)} at ${h8(a)}${changedAt(a) ? ", patched" : ""}`}
                            aria-pressed={a === sel}
                            onClick={() => {
                              setSel(a);
                              setDraft(h2(b));
                              setInputErr("");
                            }}
                          >
                            {h2(b)}
                          </button>
                        );
                      })}
                    </span>
                    <span role="cell" className={"mono cv-dis-text" + (differs && patched ? " changed" : "")}>
                      {d.text}
                      {!differs && o && o.mnemonic !== d.text.split(" ")[0] && o.op === "jcc" ? <span className="muted"> ({o.mnemonic})</span> : null}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>
          <div className="cv-patch-side">
            <div className="cv-pane">
              <div className="cv-pane-h">Patch</div>
              <div className="cv-patchbar">
                <label className="field">
                  <span className="label">Write at {h8(sel)}</span>
                  <input
                    className="input mono"
                    value={draft}
                    placeholder="75   or   90 90"
                    aria-label={`New bytes at ${h8(sel)}`}
                    onChange={(e) => setDraft(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") apply();
                    }}
                  />
                </label>
                <button type="button" className="btn btn-sm btn-primary" onClick={apply}>
                  Write bytes
                </button>
              </div>
              {inputErr ? <p className="note note-bad cv-mt">{inputErr}</p> : null}
              <div className="cv-quick">
                {preset.quick.map((q) => {
                  const ins = orig.instructions.find((i) => i.mnemonic === q.instr);
                  if (!ins) return null;
                  return (
                    <button
                      key={q.label}
                      type="button"
                      className="btn btn-sm"
                      onClick={() => {
                        setSel(ins.addr + q.offset);
                        write(ins.addr + q.offset, q.bytes, q.why);
                      }}
                    >
                      {q.label}
                    </button>
                  );
                })}
                <button type="button" className="btn btn-sm btn-ghost" disabled={!patched} onClick={() => reset(preset.id)}>
                  Undo all patches
                </button>
              </div>
              {why ? <p className="note note-info cv-mt">{why}</p> : null}
            </div>
            {selDec ? (
              <div className="cv-pane">
                <div className="cv-pane-h">Selected instruction</div>
                <p className="mono cv-sel-ins">
                  {d2(selDec)}
                </p>
                {selDec.branch ? (
                  <ul className="cv-facts">
                    <li>{targetMath(selDec)}</li>
                    {selDec.branch.kind === "jcc" && selDec.branch.cc !== undefined ? (
                      <li>
                        Opcode {selDec.branch.short ? h2(0x70 + selDec.branch.cc) : "0F " + h2(0x80 + selDec.branch.cc)}: {CC_MEANING[selDec.branch.cc]}.
                      </li>
                    ) : null}
                    {selDec.branch.short ? <li>Short form: 1 opcode byte + 1 offset byte (-128 to +127).</li> : <li>Near form: 4 offset bytes.</li>}
                  </ul>
                ) : (
                  <p className="muted">Not a jump. Select the jump's opcode byte to see how its target is computed.</p>
                )}
              </div>
            ) : null}
          </div>
        </div>
        {rebuilt.problem ? <p className="note note-warn">{rebuilt.problem}</p> : null}
        <div className="cv-compare">
          <div className="cv-pane">
            <div className="cv-pane-h">Original run</div>
            <p className="mono cv-result">{origRun.result}</p>
            <p className="muted cv-small">{origRun.steps} instructions ran.</p>
          </div>
          <div className="cv-pane">
            <div className="cv-pane-h">Patched run</div>
            {run ? (
              <>
                <p className={"mono cv-result" + (run.result !== origRun.result ? " changed" : "")}>{run.result}</p>
                <p className="muted cv-small">
                  {run.steps} instructions ran.{" "}
                  {run.result !== origRun.result ? "The program took the other branch." : "Same result as the original."}
                </p>
                <p className="muted cv-small">
                  Path: {run.path.filter((a) => !origSet.has(a)).length ? `${run.path.filter((a) => !origSet.has(a)).length} instruction(s) ran that the original never ran (highlighted).` : "only instructions the original also ran."}
                </p>
              </>
            ) : (
              <p className="muted">Not run yet.</p>
            )}
          </div>
        </div>
      </div>
      <footer className="widget-foot cv-foot">
        <div className="btn-group">
          <button type="button" className="btn btn-sm btn-primary" disabled={!rebuilt.program} onClick={doRun}>
            Run {patched ? "patched" : "this"} program
          </button>
        </div>
        <span className="muted cv-small">A patch changes the bytes on disk or in memory. The CPU only ever sees bytes.</span>
      </footer>
    </section>
  );
}

function d2(d: Decoded): string {
  return `${a8(d.addr)}  ${d.bytes.map(h2).join(" ")}  ${d.text}`;
}
