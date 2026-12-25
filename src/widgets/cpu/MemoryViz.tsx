// memory-viz and ```c-run: run C in the teaching interpreter (src/vendor/cvm.js)
// and step through its memory: stack frames, heap blocks, globals and pointers.
import { useMemo, useState, type ReactNode } from "react";
import CVM from "../../vendor/cvm.js";
import type { CvmFrame, CvmResult, CvmRow, CvmSnap } from "../../vendor/cvm";
import type { CodeRunProps, WidgetProps } from "../types";
import { a8, h2, h8 } from "./fmt";
import { CodeEditor } from "./parts";
import { C_PRESETS, ERROR_ANALYST, ERROR_TITLE, classifyError } from "./cpresets";

const WHY: Record<string, string> = {
  decl: "A variable was declared.",
  stmt: "A statement ran.",
  call: "A function was called: a new frame is on the stack.",
  return: "A function returned: its frame is about to go away.",
  if: "A condition was checked.",
  loop: "A loop condition was checked.",
  exit: "main returned. The program is finished and its stack frames are gone.",
  error: "The program stopped with an error.",
};

export function runC(code: string): CvmResult {
  return CVM.run(code, { trace: true, maxSteps: 200000, maxSnaps: 3000 });
}

function bytesOf(b: (number | null)[] | null, max = 16): string {
  if (!b) return "";
  const s = b.slice(0, max).map((x) => (x === null ? "??" : h2(x))).join(" ");
  return b.length > max ? s + " …" : s;
}

function inRange(addr: number | null, start: number, size: number): boolean {
  return addr !== null && addr >= start && addr < start + Math.max(size, 1);
}

function offText(o: number | null): string {
  if (o === null) return "";
  if (o === 0) return "ebp";
  return o > 0 ? `ebp+${o}` : `ebp-${-o}`;
}

interface CoreProps {
  initialCode: string;
  title: string;
  variant: "block" | "viz";
  headExtra?: ReactNode;
  intro?: ReactNode;
}

function RowView({ r, target, setTarget }: { r: CvmRow; target: number | null; setTarget: (a: number | null) => void }) {
  const isTarget = inRange(target, r.addr, r.size);
  const special = r.special;
  return (
    <>
      <tr className={"cv-mrow" + (special ? " special" : "") + (isTarget ? " pt-target" : "") + (r.uninit ? " uninit" : "")}>
        <td className="mono muted">{offText(r.ebpOff)}</td>
        <td className="mono">{a8(r.addr)}</td>
        <td>
          <span className="mono cv-mname">{r.name}</span> <span className="muted cv-small">{r.type}</span>
          {r.param ? <span className="badge badge-teal cv-kind">argument</span> : null}
          {r.isStatic ? <span className="badge badge-accent cv-kind">static</span> : null}
        </td>
        <td className="mono">
          {r.ptr !== null && r.ptr !== undefined ? (
            <button
              type="button"
              className={"cv-ptr" + (r.bad ? " bad" : "")}
              onMouseEnter={() => setTarget(r.ptr ?? null)}
              onMouseLeave={() => setTarget(null)}
              onFocus={() => setTarget(r.ptr ?? null)}
              onBlur={() => setTarget(null)}
              title={`Pointer: holds the address ${h8(r.ptr)}. Hover or focus to highlight the target.`}
            >
              {r.text}
            </button>
          ) : (
            <span className={r.uninit ? "cv-uninit" : ""}>{r.uninit ? `${r.text} (not set yet)` : r.text}</span>
          )}
          {special === "ret" ? <span className="muted cv-small"> where the caller continues</span> : null}
          {special === "ebp" ? <span className="muted cv-small"> the caller's EBP</span> : null}
        </td>
        <td className="mono muted cv-mbytes">{bytesOf(r.bytes)}</td>
      </tr>
      {r.fields?.map((f) => (
        <tr key={f.name} className="cv-mrow field">
          <td className="mono muted">+{f.off}</td>
          <td className="mono muted">{a8(r.addr + f.off)}</td>
          <td>
            <span className="mono">.{f.name}</span> <span className="muted cv-small">{f.type}</span>
          </td>
          <td className="mono">{f.text}</td>
          <td />
        </tr>
      ))}
    </>
  );
}

function FrameView({ f, top, target, setTarget }: { f: CvmFrame; top: boolean; target: number | null; setTarget: (a: number | null) => void }) {
  return (
    <div className={"cv-frame" + (top ? " top" : "")}>
      <div className="cv-frame-h">
        <span className="mono">{f.fn}()</span>
        <span className="muted cv-small">
          frame, EBP = <span className="mono">{h8(f.ebp)}</span>
          {top ? ", running now" : `, waiting at line ${f.line}`}
        </span>
      </div>
      <div className="table-wrap">
        <table className="table cv-mtable">
          <thead>
            <tr>
              <th scope="col">Offset</th>
              <th scope="col">Address</th>
              <th scope="col">Name</th>
              <th scope="col">Value</th>
              <th scope="col">Bytes</th>
            </tr>
          </thead>
          <tbody>
            {f.rows.map((r) => (
              <RowView key={r.name + r.addr} r={r} target={target} setTarget={setTarget} />
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

export function CMemCore({ initialCode, title, variant, headExtra, intro }: CoreProps) {
  const original = initialCode.replace(/\s+$/, "");
  const [code, setCode] = useState(original);
  const [ran, setRan] = useState(original);
  const [idx, setIdx] = useState(0);
  const [target, setTarget] = useState<number | null>(null);
  const res = useMemo(() => runC(ran), [ran]);
  const snaps = res.snaps;
  const n = snaps.length;
  const i = Math.min(idx, Math.max(0, n - 1));
  const snap: CvmSnap | undefined = snaps[i];
  // an error or exit snapshot has no frames: show memory as it was just before
  const view: CvmSnap | undefined = snap && !snap.frames.length && i > 0 && snap.why === "error" ? snaps[i - 1] : snap;
  const err = res.error;
  const errKind = err ? classifyError(err.kind, err.msg) : null;
  const atError = snap?.why === "error";
  const edited = code !== original;
  const stale = code !== ran;

  const go = (k: number) => setIdx(Math.max(0, Math.min(n - 1, k)));
  const runNow = () => {
    setRan(code);
    setIdx(0);
  };

  const frames = view ? [...view.frames].reverse() : [];
  const out = snap ? res.out.slice(0, snap.outLen) : "";
  const finalLeaks = snap?.why === "exit" ? res.leaks : [];

  return (
    <section className={"widget cv cv-mem cv-" + variant} aria-label={title}>
      <header className="widget-head">
        <div className="cv-headtext">
          <h3 className="widget-title">{title}</h3>
          <span className="widget-sub">Run the C code, then step through its memory one line at a time.</span>
        </div>
        <div className="row cv-headctl">
          {headExtra}
          <span className="sim-label" title="A documented 32-bit teaching model: 4-byte int and pointers, little-endian, stack frames with return address and saved EBP. Real compilers may lay out memory differently.">
            32-bit teaching model
          </span>
        </div>
      </header>
      <div className="widget-body cv-stack-gap">
        {intro}
        <div className="cv-mem-grid">
          <div className="cv-col-code">
            <CodeEditor
              value={code}
              onChange={setCode}
              lang="c"
              label={`${title}: C code`}
              currentLine={!stale && snap && !atError ? snap.line : undefined}
              errorLine={!stale && err && (atError || err.kind === "compile") ? err.line : undefined}
              maxHeight={variant === "viz" ? 460 : 320}
            />
            {stale ? <p className="muted cv-small cv-mt">You changed the code. Press Run to see the new version.</p> : null}
            <div className="cv-out">
              <div className="cv-pane-h">Output</div>
              <pre className="mono cv-outpre" aria-live="polite">{out || (n ? " " : "")}</pre>
            </div>
          </div>
          <div className="cv-col-state">
            {err && err.kind === "compile" ? (
              <div className="note note-bad" role="alert">
                <strong>{ERROR_TITLE.compile} (line {err.line}).</strong> {err.msg}
              </div>
            ) : null}
            {snap ? (
              <p className="cv-explain" aria-live="polite">
                <span className="mono muted">line {snap.line}</span> {WHY[snap.why] ?? snap.why}
              </p>
            ) : null}
            {atError && err && errKind ? (
              <div className="note note-bad" role="alert">
                <strong>{ERROR_TITLE[errKind]} at line {err.line}.</strong> {err.msg}
                {ERROR_ANALYST[errKind] ? <p className="cv-mt">{ERROR_ANALYST[errKind]}</p> : null}
                <p className="muted cv-small cv-mt">Memory below is shown as it was just before the error.</p>
              </div>
            ) : null}
            {view ? (
              <>
                <div className="cv-pane">
                  <div className="cv-pane-h">
                    Stack <span className="muted cv-hint">newest frame on top, addresses go down</span>
                  </div>
                  {frames.length ? (
                    frames.map((f, k) => <FrameView key={f.fn + f.ebp} f={f} top={k === 0} target={target} setTarget={setTarget} />)
                  ) : (
                    <p className="muted">No frames: {snap?.why === "exit" ? "main has returned." : "nothing is running."}</p>
                  )}
                </div>
                {view.heap.length || finalLeaks.length ? (
                  <div className="cv-pane">
                    <div className="cv-pane-h">Heap</div>
                    <div className="cv-heap">
                      {view.heap.map((h) => {
                        const leaked = finalLeaks.some((l) => l.addr === h.addr);
                        return (
                          <div key={h.addr + ":" + h.line} className={"cv-hblock" + (h.alive ? "" : " freed") + (leaked ? " leak" : "") + (inRange(target, h.addr, h.size) ? " pt-target" : "")}>
                            <div className="cv-hblock-h">
                              <span className="mono">{h8(h.addr)}</span>
                              <span className="muted cv-small">
                                {h.size} bytes from {h.how} at line {h.line}
                              </span>
                              <span className={"badge " + (leaked ? "badge-red" : h.alive ? "badge-green" : "badge-amber")}>
                                {leaked ? "leaked" : h.alive ? "in use" : `freed at line ${h.freedLine ?? "?"}`}
                              </span>
                            </div>
                            {h.view ? <div className="mono cv-small">{h.view}</div> : null}
                            {h.bytes ? <div className="mono muted cv-small cv-mbytes">{bytesOf(h.bytes, 24)}</div> : null}
                          </div>
                        );
                      })}
                      {snap?.why === "exit" && !finalLeaks.length && view.heap.length ? <p className="note note-ok">Every heap block was freed: no leaks.</p> : null}
                      {finalLeaks.length ? (
                        <p className="note note-warn">
                          {finalLeaks.length} block{finalLeaks.length === 1 ? " was" : "s were"} never freed (a memory leak):{" "}
                          {finalLeaks.map((l) => `${l.size} bytes from ${l.how} at line ${l.line}`).join("; ")}.
                        </p>
                      ) : null}
                    </div>
                  </div>
                ) : null}
                {view.globals.length ? (
                  <div className="cv-pane">
                    <div className="cv-pane-h">Globals</div>
                    <div className="table-wrap">
                      <table className="table cv-mtable">
                        <tbody>
                          {view.globals.map((g) => (
                            <tr key={g.name} className={inRange(target, g.addr, g.size) ? "pt-target" : undefined}>
                              <td className="mono">{a8(g.addr)}</td>
                              <td>
                                <span className="mono">{g.name}</span> <span className="muted cv-small">{g.type}</span>
                              </td>
                              <td className="mono">{g.text}</td>
                              <td className="mono muted cv-mbytes">{bytesOf(g.bytes)}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                ) : null}
              </>
            ) : null}
          </div>
        </div>
      </div>
      <footer className="widget-foot cv-foot">
        <div className="btn-group">
          <button type="button" className="btn btn-sm btn-primary" onClick={runNow}>
            Run
          </button>
          <button type="button" className="btn btn-sm" disabled={i <= 0} onClick={() => go(0)} aria-label="First step">
            First
          </button>
          <button type="button" className="btn btn-sm" disabled={i <= 0} onClick={() => go(i - 1)}>
            Back
          </button>
          <button type="button" className="btn btn-sm" disabled={i >= n - 1} onClick={() => go(i + 1)}>
            Next
          </button>
          <button type="button" className="btn btn-sm" disabled={i >= n - 1} onClick={() => go(n - 1)} aria-label="Last step">
            Last
          </button>
          {edited ? (
            <button
              type="button"
              className="btn btn-sm btn-ghost"
              onClick={() => {
                setCode(original);
                setRan(original);
                setIdx(0);
              }}
            >
              Restore code
            </button>
          ) : null}
        </div>
        {n > 1 ? (
          <label className="cv-slider">
            <span className="sr-only">Step</span>
            <input type="range" min={0} max={n - 1} value={i} onChange={(e) => go(Number(e.target.value))} aria-label="Step through the run" />
            <span className="mono cv-small">
              {i + 1} / {n}
              {res.truncated ? " (trace cut short)" : ""}
            </span>
          </label>
        ) : null}
      </footer>
    </section>
  );
}

/** ```c-run blocks inside lessons. */
export function CRunBlock({ code, title }: CodeRunProps) {
  return <CMemCore initialCode={code} title={title ?? "Run it: C and its memory"} variant="block" />;
}

/** The memory-viz widget. Config: program=<preset id>. */
export function MemoryViz({ config }: WidgetProps) {
  const first = C_PRESETS.find((p) => p.id === config?.program) ?? C_PRESETS[0];
  const [id, setId] = useState(first.id);
  const preset = C_PRESETS.find((p) => p.id === id) ?? first;
  return (
    <CMemCore
      key={preset.id}
      initialCode={preset.code}
      title="Memory visualiser"
      variant="viz"
      headExtra={
        <select className="select cv-select" value={id} onChange={(e) => setId(e.target.value)} aria-label="Preset program">
          {C_PRESETS.map((p) => (
            <option key={p.id} value={p.id}>
              {p.title}
            </option>
          ))}
        </select>
      }
      intro={<p className="cv-goal">{preset.goal}</p>}
    />
  );
}
