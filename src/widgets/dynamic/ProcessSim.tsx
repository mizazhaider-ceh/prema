/** Step-through timeline of a synthetic process: what happened, the likely API, why it matters, what it does not prove, and the state so far. */
import { useEffect, useMemo, useState } from "react";
import type { DynamicWidgetProps, Scenario } from "./model";
import { formatTime, simState } from "./model";
import type { SimState } from "./model";
import { Icon, ScenarioFacts, WidgetFrame, clamp, hex, shortPath, useScenario } from "./ui";
import type { StepKind } from "./data/types";

const KIND_LABEL: Record<StepKind, string> = {
  process: "Process", module: "Modules", file: "File", registry: "Registry", network: "Network", memory: "Memory", check: "Check", wait: "Waiting",
};
const KIND_BADGE: Record<StepKind, string> = {
  process: "badge-amber", module: "", file: "badge-teal", registry: "badge-violet", network: "badge-accent", memory: "badge-teal", check: "", wait: "",
};

function usePrefersReducedMotion() {
  const [r, setR] = useState(false);
  useEffect(() => {
    if (typeof window === "undefined" || !window.matchMedia) return;
    const m = window.matchMedia("(prefers-reduced-motion: reduce)");
    setR(m.matches);
    const on = () => setR(m.matches);
    m.addEventListener?.("change", on);
    return () => m.removeEventListener?.("change", on);
  }, []);
  return r;
}

export default function ProcessSim(props: DynamicWidgetProps) {
  const { id, setId, scenario: s } = useScenario(props);
  // pos 0 = before the run, pos k = after step k-1
  const [pos, setPos] = useState(0);
  const [playing, setPlaying] = useState(false);
  const reduced = usePrefersReducedMotion();
  const n = s.steps.length;

  useEffect(() => { setPos(0); setPlaying(false); }, [id]);
  useEffect(() => {
    if (!playing) return;
    if (pos >= n) { setPlaying(false); return; }
    const t = setTimeout(() => setPos((p) => Math.min(n, p + 1)), reduced ? 2600 : 1700);
    return () => clearTimeout(t);
  }, [playing, pos, n, reduced]);

  const state = useMemo(() => simState(s, pos - 1), [s, pos]);
  const step = pos > 0 ? s.steps[pos - 1] : null;
  const go = (p: number) => setPos(clamp(p, 0, n));

  return (
    <WidgetFrame
      title="Process simulator"
      sub={`Step through ${s.sample} one observable action at a time. Each step says what a monitor would see, and what it would not.`}
      scenarioId={id}
      onScenario={setId}
      foot={<span>The simulator shows the sample's own story. Real captures also hold thousands of background events: try the Procmon explorer next.</span>}
    >
      <div className="dyn-sim">
        <ScenarioFacts s={s} />
        <div className="dyn-transport" role="group" aria-label="Playback">
          <button type="button" className="btn btn-sm" onClick={() => { setPlaying(false); go(0); }} aria-label="Reset"><Icon name="reset" /> Reset</button>
          <button type="button" className="btn btn-sm" onClick={() => { setPlaying(false); go(pos - 1); }} disabled={pos === 0} aria-label="Step back"><Icon name="back" /> Back</button>
          <button type="button" className="btn btn-sm btn-primary" onClick={() => { if (pos >= n) setPos(0); setPlaying(!playing); }} aria-pressed={playing}>
            <Icon name={playing ? "pause" : "play"} /> {playing ? "Pause" : "Play"}
          </button>
          <button type="button" className="btn btn-sm" onClick={() => { setPlaying(false); go(pos + 1); }} disabled={pos >= n} aria-label="Step forward"><Icon name="step" /> Step</button>
          <label className="dyn-scrub">
            <span className="sr-only">Position in the run</span>
            <input type="range" min={0} max={n} value={pos} onChange={(e) => { setPlaying(false); go(Number(e.target.value)); }} aria-valuetext={step ? `Step ${pos} of ${n}: ${step.title}` : "Before the run"} />
          </label>
          <span className="mono dyn-small dyn-pos" aria-live="polite">{pos} / {n}</span>
        </div>

        <div className="dyn-sim-main">
          <div className="dyn-sim-story">
            {!step ? (
              <div className="dyn-stepcard">
                <h4 className="dyn-steptitle">Before the run</h4>
                <p>The analyst's command prompt is open in the samples folder. Press Step or Play to start {s.sample}.</p>
                <p className="muted dyn-small">{s.blurb}</p>
              </div>
            ) : (
              <article className="dyn-stepcard" aria-live="polite">
                <div className="row dyn-stepmeta">
                  <span className={`badge ${KIND_BADGE[step.kind]}`}>{KIND_LABEL[step.kind]}</span>
                  <span className="mono dyn-small muted">{formatTime(step.t)}</span>
                  <span className="mono dyn-small muted">PID {step.pid}</span>
                </div>
                <h4 className="dyn-steptitle">{step.title}</h4>
                <p>{step.plain}</p>
                <dl className="dyn-why">
                  <div><dt>Likely API</dt><dd className="mono">{step.api}</dd></div>
                  <div><dt>Why analysts care</dt><dd>{step.why}</dd></div>
                  <div className="is-limit"><dt>What it does not prove</dt><dd>{step.notProof}</dd></div>
                  <div><dt>Where you would see it</dt><dd><ul>{step.seenIn.map((x) => <li key={x}>{x}</li>)}</ul></dd></div>
                </dl>
                <StepEvents s={s} ids={step.eventIds} />
              </article>
            )}
            <ol className="dyn-steplist" aria-label="All steps">
              {s.steps.map((st, i) => (
                <li key={st.id}>
                  <button type="button" className={`dyn-stepbtn ${i + 1 === pos ? "is-current" : ""} ${i + 1 < pos ? "is-done" : ""}`} aria-current={i + 1 === pos ? "step" : undefined} onClick={() => { setPlaying(false); go(i + 1); }}>
                    <span className="mono dyn-small">{String(i + 1).padStart(2, "0")}</span> {st.title}
                  </button>
                </li>
              ))}
            </ol>
          </div>
          <StatePanels s={s} st={state} />
        </div>
      </div>
    </WidgetFrame>
  );
}

function StepEvents({ s, ids }: { s: Scenario; ids: number[] }) {
  if (!ids.length) return <p className="note dyn-small">No Procmon event for this step. Procmon records file, registry, process, image and network activity. It does not record memory allocation, mutexes, window messages or process list reads.</p>;
  const show = ids.slice(0, 6).map((i) => s.events[i]);
  return (
    <div className="dyn-stepevents">
      <div className="dyn-small muted">{ids.length} Procmon event{ids.length === 1 ? "" : "s"} for this step{ids.length > 6 ? ", first 6:" : ":"}</div>
      <ul className="mono">
        {show.map((e) => <li key={e.id}><span className="dyn-ev-op">{e.process} {e.op}</span> <span className="dyn-ev-path">{shortPath(e.path || e.detail, 70)}</span> <span className="muted">{e.result}</span></li>)}
      </ul>
    </div>
  );
}

function StatePanels({ s, st }: { s: Scenario; st: SimState }) {
  const ch = (k: string) => (st.changed.has(k) ? "is-changed" : "");
  const roots = st.procs.filter((p) => !st.procs.some((q) => q.pid === p.ppid));
  const kids = (pid: number) => st.procs.filter((p) => p.ppid === pid);
  const renderProc = (pid: number, depth: number): JSX.Element[] => {
    const p = st.procs.find((x) => x.pid === pid)!;
    return [
      <li key={p.pid} className={`dyn-mini-proc ${p.state === "exited" ? "is-exited" : ""} ${ch(`proc:${p.pid}`)}`} style={{ paddingLeft: depth * 16 }}>
        <span className="mono">{p.name}</span> <span className="mono muted">{p.pid}</span> <span className={`badge ${p.state === "exited" ? "" : "badge-green"}`}>{p.state === "exited" ? `exited (${p.exitCode})` : "running"}</span>
      </li>,
      ...kids(pid).flatMap((k) => renderProc(k.pid, depth + 1)),
    ];
  };
  const modsBy = new Map<number, number>();
  for (const m of st.modules) modsBy.set(m.pid, (modsBy.get(m.pid) ?? 0) + 1);
  const notable = st.modules.filter((m) => /wininet|ws2_32|bcrypt|advapi32/i.test(m.name) || m.path.startsWith("C:\\Users"));
  return (
    <div className="dyn-state" aria-label="State so far">
      <section className="dyn-statebox">
        <h5>Processes</h5>
        <ul className="dyn-mini-tree">{roots.flatMap((r) => renderProc(r.pid, 0))}</ul>
      </section>
      <section className="dyn-statebox">
        <h5>Files</h5>
        {st.files.length ? <ul>{st.files.map((f) => <li key={f.path} className={ch(`file:${f.path.toLowerCase()}`)}><span className="mono dyn-break">{f.path}</span> <span className="badge">{f.action}{f.bytes ? `, ${f.bytes.toLocaleString("en-US")} bytes` : ""}</span></li>)}</ul> : <p className="muted dyn-small">Nothing yet.</p>}
      </section>
      <section className="dyn-statebox">
        <h5>Registry</h5>
        {st.registry.length ? <ul>{st.registry.map((r) => <li key={r.path} className={ch(`reg:${r.path}`)}><span className="mono dyn-break">{r.path}</span> <span className="badge">{r.action}</span>{r.data && <div className="mono dyn-small muted dyn-break">{r.data}</div>}</li>)}</ul> : <p className="muted dyn-small">Nothing yet.</p>}
      </section>
      <section className="dyn-statebox">
        <h5>Network</h5>
        {st.network.length ? <ul>{st.network.map((x, i) => <li key={i} className={ch(`net:${i}`)}><span className="badge badge-accent">{x.proto}</span> <span className="mono dyn-break">{x.summary}</span></li>)}</ul> : <p className="muted dyn-small">Nothing yet.</p>}
      </section>
      <section className="dyn-statebox">
        <h5>Memory allocations</h5>
        {st.allocs.length ? (
          <table className="table dyn-small"><thead><tr><th>Base</th><th>Size</th><th>Protection</th><th>Purpose</th></tr></thead>
            <tbody>{st.allocs.map((a) => <tr key={a.base} className={ch(`alloc:${a.base}`)}><td className="mono">{hex(a.base)}</td><td className="mono">{hex(a.size, 1)}</td><td className="mono">{a.protect}</td><td>{a.purpose}</td></tr>)}</tbody></table>
        ) : <p className="muted dyn-small">No private allocations yet.</p>}
      </section>
      <section className="dyn-statebox">
        <h5>Modules and handles</h5>
        {modsBy.size ? <p className="dyn-small">{[...modsBy].map(([pid, c]) => `${s.processes.find((p) => p.pid === pid)?.name ?? pid}: ${c} modules`).join(", ")}</p> : <p className="muted dyn-small">No modules loaded yet.</p>}
        {notable.length > 0 && <p className="dyn-small">Worth a look: <span className="mono">{[...new Set(notable.map((m) => m.name))].join(", ")}</span></p>}
        {st.handles.map((h) => <div key={h.name} className={`dyn-small ${ch(`handle:${h.name}`)}`}><span className="badge">{h.type}</span> <span className="mono dyn-break">{h.name}</span></div>)}
      </section>
    </div>
  );
}
