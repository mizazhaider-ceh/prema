/** Process Explorer style tree of a synthetic run, with replay, difference highlighting, polling, lower pane and properties. */
import { useEffect, useMemo, useState } from "react";
import type { KeyboardEvent as ReactKeyboardEvent } from "react";
import type { DynamicWidgetProps, ProcInfo, Scenario } from "./model";
import { aliveAt, formatTime, isFamily, moduleList, processTree, seenByPolling, signatureText } from "./model";
import { Icon, KV, WidgetFrame, clamp, hex, useScenario } from "./ui";

const SEC = 10_000_000;

type Pane = "dlls" | "handles";

interface Shown { proc: ProcInfo; state: "new" | "exiting" | "normal" }

/** What Process Explorer would list at refresh time `p`, with difference highlighting. */
export function explorerView(s: Scenario, now: number, opts: { interval: number; highlight: number; polling: boolean }): Shown[] {
  const p = opts.polling ? Math.floor(now / opts.interval) * opts.interval : now;
  const out: Shown[] = [];
  for (const proc of s.processes) {
    if (proc.pid === 0) continue;
    if (opts.polling && proc.start > s.start && !seenByPolling(proc, proc.start, p, opts.interval)) continue;
    if (aliveAt(proc, p)) {
      const firstSeen = opts.polling ? Math.ceil(proc.start / opts.interval) * opts.interval : proc.start;
      out.push({ proc, state: proc.start > s.start && p - firstSeen < opts.highlight ? "new" : "normal" });
    } else if (proc.end !== undefined && proc.end <= p && p - proc.end < opts.highlight) {
      out.push({ proc, state: "exiting" });
    }
  }
  return out;
}

export default function ProcessTree(props: DynamicWidgetProps) {
  const { id, setId, scenario: s } = useScenario(props);
  const sampleProc = s.processes.find((p) => p.pid === s.samplePid)!;
  const replayFrom = sampleProc.start - 2 * SEC;
  const [now, setNow] = useState(s.end);
  const [playing, setPlaying] = useState(false);
  const [polling, setPolling] = useState(true);
  const [interval, setIntervalSec] = useState(1);
  const [highlight, setHighlight] = useState(1);
  const [sel, setSel] = useState<number>(s.samplePid);
  const [pane, setPane] = useState<Pane | null>("dlls");
  const [tab, setTab] = useState<"image" | "strings">("image");

  useEffect(() => { setNow(s.end); setPlaying(false); setSel(s.samplePid); }, [id, s]);
  useEffect(() => {
    if (!playing) return;
    if (now >= s.end) { setPlaying(false); return; }
    const t = setTimeout(() => setNow((n) => Math.min(s.end, n + 0.25 * SEC)), 120);
    return () => clearTimeout(t);
  }, [playing, now, s.end]);

  const view = useMemo(() => explorerView(s, now, { interval: interval * SEC, highlight: highlight * SEC, polling }), [s, now, interval, highlight, polling]);
  const stateOf = new Map(view.map((v) => [v.proc.pid, v.state]));
  const rows = processTree(view.map((v) => v.proc));
  const selProc = s.processes.find((p) => p.pid === sel);
  const visibleSel = rows.some((r) => r.proc.pid === sel);
  const shortLived = s.processes.filter((p) => p.end !== undefined && p.start > s.start && p.end - p.start < 2 * SEC);

  const events = useMemo(() => [...new Set(s.processes.filter((p) => p.start > s.start).flatMap((p) => [p.start, ...(p.end !== undefined ? [p.end] : [])]))].sort((a, b) => a - b), [s]);
  const jumpNext = () => {
    const t = events.find((x) => x > now + 1);
    setPlaying(false);
    if (t === undefined) { setNow(s.end); return; }
    // with polling, the change shows at the next refresh after the event
    const shownAt = polling ? Math.ceil(t / (interval * SEC)) * interval * SEC + 1 : t + 1;
    setNow(Math.min(s.end, shownAt));
  };

  const onKey = (e: ReactKeyboardEvent) => {
    if (e.ctrlKey && (e.key === "d" || e.key === "D")) { e.preventDefault(); setPane(pane === "dlls" ? null : "dlls"); return; }
    if (e.ctrlKey && (e.key === "h" || e.key === "H")) { e.preventDefault(); setPane(pane === "handles" ? null : "handles"); return; }
    if (e.ctrlKey && (e.key === "l" || e.key === "L")) { e.preventDefault(); setPane(pane ? null : "dlls"); return; }
  };
  const onTreeKey = (e: ReactKeyboardEvent) => {
    const i = rows.findIndex((r) => r.proc.pid === sel);
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      const n = clamp(i + (e.key === "ArrowDown" ? 1 : -1), 0, rows.length - 1);
      if (rows[n]) setSel(rows[n].proc.pid);
    }
  };

  return (
    <WidgetFrame
      title="Process tree"
      sub={`Process Explorer style view of the run of ${s.sample}. Replay it to watch processes start (green) and exit (red).`}
      scenarioId={id}
      onScenario={setId}
      foot={<span>Process Explorer polls: it only lists what is alive at a refresh. Procmon is told about every process start and exit, so it never misses one.</span>}
    >
      <div className="dyn-ptree" onKeyDown={onKey}>
        <div className="dyn-transport" role="group" aria-label="Replay">
          <button type="button" className="btn btn-sm" onClick={() => { setPlaying(false); setNow(replayFrom); }}><Icon name="reset" /> From sample start</button>
          <button type="button" className="btn btn-sm btn-primary" aria-pressed={playing} onClick={() => { if (now >= s.end) setNow(replayFrom); setPlaying(!playing); }}><Icon name={playing ? "pause" : "play"} /> {playing ? "Pause" : "Replay"}</button>
          <button type="button" className="btn btn-sm" onClick={jumpNext}><Icon name="step" /> Next start or exit</button>
          <label className="dyn-scrub">
            <span className="sr-only">Time</span>
            <input type="range" min={0} max={Math.round((s.end - s.start) / 1_000_000)} value={Math.round((now - s.start) / 1_000_000)} onChange={(e) => { setPlaying(false); setNow(s.start + Number(e.target.value) * 1_000_000); }} aria-valuetext={formatTime(now).slice(0, 12)} />
          </label>
          <span className="mono dyn-small dyn-pos" aria-live="off">{formatTime(now).slice(0, 12)}</span>
        </div>
        <div className="row dyn-small">
          <label className="check"><input type="checkbox" checked={polling} onChange={(e) => setPolling(e.target.checked)} /> Simulate polling</label>
          <label className="row dyn-inline">Refresh every
            <select className="select dyn-select-sm" value={interval} onChange={(e) => setIntervalSec(Number(e.target.value))} disabled={!polling}>
              {[0.5, 1, 2].map((v) => <option key={v} value={v}>{v} s</option>)}
            </select>
          </label>
          <label className="row dyn-inline">Difference highlight
            <select className="select dyn-select-sm" value={highlight} onChange={(e) => setHighlight(Number(e.target.value))}>
              {[1, 3, 10].map((v) => <option key={v} value={v}>{v} s</option>)}
            </select>
          </label>
        </div>

        <div className="dyn-pt-main">
          <div className="table-wrap dyn-pt-table">
            <table className="table" role="grid" aria-label="Processes" onKeyDown={onTreeKey}>
              <thead><tr><th>Process</th><th>PID</th><th>Description</th><th>Company</th><th>Verified Signer (simulated)</th><th>Integrity</th></tr></thead>
              <tbody>
                {rows.map(({ proc: p, depth }) => {
                  const st = stateOf.get(p.pid);
                  return (
                    <tr key={p.pid} tabIndex={p.pid === sel || (!visibleSel && depth === 0 && p === rows[0].proc) ? 0 : -1} aria-selected={p.pid === sel}
                      className={`${p.pid === sel ? "is-selected" : ""} ${st === "new" ? "is-new" : st === "exiting" ? "is-exiting" : ""}`}
                      onClick={() => setSel(p.pid)} onFocus={() => setSel(p.pid)}>
                      <td style={{ paddingLeft: 10 + depth * 16 }} className="dyn-pt-name">
                        <span className={`dyn-pt-dot ${isFamily(s, p.pid) ? "is-fam" : ""}`} aria-hidden="true" />{p.name}
                        {st === "new" && <span className="sr-only"> (new)</span>}{st === "exiting" && <span className="sr-only"> (exiting)</span>}
                      </td>
                      <td className="mono">{p.pid}</td>
                      <td className="dyn-ellipsis">{p.description}</td>
                      <td className="dyn-ellipsis">{p.company}</td>
                      <td className="dyn-ellipsis dyn-small">{p.image ? (p.signed ? `(Verified) ${p.signer}` : "(Not verified)") : ""}</td>
                      <td>{p.integrity}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <aside className="dyn-pt-props" aria-label="Process properties">
            {selProc ? <Props s={s} p={selProc} tab={tab} onTab={setTab} listed={visibleSel} /> : <p className="muted">Select a process.</p>}
          </aside>
        </div>

        <div className="row" role="group" aria-label="Lower pane">
          <button type="button" className="btn btn-sm" aria-pressed={pane === "dlls"} onClick={() => setPane(pane === "dlls" ? null : "dlls")}>DLLs <span className="kbd">Ctrl+D</span></button>
          <button type="button" className="btn btn-sm" aria-pressed={pane === "handles"} onClick={() => setPane(pane === "handles" ? null : "handles")}>Handles <span className="kbd">Ctrl+H</span></button>
          <span className="dyn-small muted">Lower pane for {selProc?.name ?? "no process"}</span>
        </div>
        {pane && selProc && <LowerPane p={selProc} pane={pane} />}

        {shortLived.length > 0 && (
          <div className="note note-info dyn-small">
            {shortLived.map((p) => {
              const life = (p.end! - p.start) / 10_000;
              const seen = seenByPolling(p, p.start, p.end!, interval * SEC);
              return <p key={p.pid}><b>{p.name}</b> lived {life < 1000 ? `${life.toFixed(0)} ms` : `${(life / 1000).toFixed(1)} s`}. With a {interval} s refresh, Process Explorer {seen ? "caught it at one refresh" : "never listed it"}. Procmon has its Process Start and Process Exit either way.</p>;
            })}
          </div>
        )}
      </div>
    </WidgetFrame>
  );
}

function Props({ s, p, tab, onTab, listed }: { s: Scenario; p: ProcInfo; tab: "image" | "strings"; onTab: (t: "image" | "strings") => void; listed: boolean }) {
  const parent = s.processes.find((x) => x.pid === p.ppid && x.start <= p.start);
  return (
    <div className="stack">
      <div className="tabs" role="tablist" aria-label="Properties">
        <button type="button" role="tab" className="tab" aria-selected={tab === "image"} onClick={() => onTab("image")}>Image</button>
        <button type="button" role="tab" className="tab" aria-selected={tab === "strings"} onClick={() => onTab("strings")}>Strings</button>
      </div>
      {!listed && <p className="note note-warn dyn-small">Not listed at this moment: it has not started yet, or it has exited.</p>}
      {tab === "image" ? (
        <KV rows={[
          ["Name", `${p.name} (PID ${p.pid})`],
          ["Image path", <span className="mono dyn-break">{p.image || "(none)"}</span>],
          ["Command line", <span className="mono dyn-break">{p.cmdline || "(none)"}</span>],
          ["Current directory", <span className="mono dyn-break">{p.cwd}</span>],
          ["Parent", parent ? `${parent.name} (${p.ppid})` : `<Non-existent Process> (${p.ppid})`],
          ["User", p.user],
          ["Integrity", p.integrity],
          ["Started", p.start < s.start ? `${formatTime(p.start).slice(0, 8)} (before the capture)` : formatTime(p.start)],
          ["Exited", p.end !== undefined ? `${formatTime(p.end)}, code ${p.exitCode}` : "still running"],
          ["Architecture", p.arch],
          ["Signature (simulated)", signatureText(p)],
          ...(p.sha256 ? [["SHA-256 (synthetic)", <span className="mono dyn-break">{p.sha256}</span>] as [string, JSX.Element]] : []),
          ...(p.service ? [["Service", p.service] as [string, string]] : []),
        ]} />
      ) : (
        p.strings ? (
          <div className="stack dyn-small">
            <div><b>Image</b><ul className="mono">{p.strings.image.map((x) => <li key={x}>{x}</li>)}</ul></div>
            <div><b>Memory</b>{p.strings.memory.length ? <ul className="mono">{p.strings.memory.map((x) => <li key={x}>{x}</li>)}</ul> : <p className="muted">Nothing beyond the image strings.</p>}</div>
            <p className="muted">Memory strings can hold text that is not in the file, for example decoded names. They are leads to confirm, not proof.</p>
          </div>
        ) : <p className="muted dyn-small">Strings are only kept for the sample family in this simulation.</p>
      )}
      <p className="dyn-small muted">Verified means the signature checks out for the signer named. It does not mean the program is safe, and Not verified does not mean it is harmful.</p>
    </div>
  );
}

function LowerPane({ p, pane }: { p: ProcInfo; pane: Pane }) {
  if (pane === "dlls") {
    const mods = moduleList(p);
    return (
      <div className="table-wrap dyn-lower">
        <table className="table">
          <caption className="sr-only">DLLs of {p.name}</caption>
          <thead><tr><th>Name</th><th>Description</th><th>Company</th><th>Base</th><th>Size</th><th>Path</th></tr></thead>
          <tbody>
            {mods.length ? mods.map((m) => (
              <tr key={m.path}><td>{m.name}</td><td>{m.description}</td><td>{m.company}</td><td className="mono">{m.base > 0xffffffff ? "0x" + m.base.toString(16).toUpperCase() : hex(m.base)}</td><td className="mono">{hex(m.size, 1)}</td><td className="mono dyn-ellipsis" title={m.path}>{m.path}</td></tr>
            )) : <tr><td colSpan={6} className="muted">No modules for this process in the simulation.</td></tr>}
          </tbody>
        </table>
      </div>
    );
  }
  return (
    <div className="table-wrap dyn-lower">
      <table className="table">
        <caption className="sr-only">Handles of {p.name}</caption>
        <thead><tr><th>Type</th><th>Name</th><th>Access</th></tr></thead>
        <tbody>
          {p.handles.length ? p.handles.map((h, i) => <tr key={i}><td>{h.type}</td><td className="mono dyn-break">{h.name}</td><td className="mono">{h.access ?? ""}</td></tr>)
            : <tr><td colSpan={3} className="muted">No named handles kept for this process in the simulation.</td></tr>}
        </tbody>
      </table>
    </div>
  );
}
