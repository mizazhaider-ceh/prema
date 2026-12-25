/** Synthetic DNS, connections, HTTP, packets, a FakeNet-NG style log and a beacon timeline. */
import { useEffect, useMemo, useState } from "react";
import type { KeyboardEvent as ReactKeyboardEvent } from "react";
import type { DynamicWidgetProps, Packet, Scenario } from "./model";
import { DISPLAY_FILTER_HELP, isFamily, parseDisplayFilter, relSeconds } from "./model";
import { formatFakeNet } from "./data/network";
import { httpRequestText, httpResponseText } from "./data/builder";
import { Icon, WidgetFrame, useScenario } from "./ui";

type Tab = "overview" | "dns" | "conns" | "http" | "packets" | "fakenet" | "timeline";
const TABS: { id: Tab; label: string }[] = [
  { id: "overview", label: "Overview" },
  { id: "dns", label: "DNS" },
  { id: "conns", label: "Connections" },
  { id: "http", label: "HTTP" },
  { id: "packets", label: "Packets" },
  { id: "timeline", label: "Timeline" },
  { id: "fakenet", label: "FakeNet-NG log" },
];
const PRESETS = ["dns", "http", "tcp.port == 80", "udp", "ip.addr == 203.0.113.25", "dns.flags.rcode == 3", "tls"];

export default function NetworkExplorer(props: DynamicWidgetProps) {
  const { id, setId, scenario: s, emit } = useScenario(props);
  const [tab, setTab] = useState<Tab>("overview");
  const [background, setBackground] = useState(true);
  useEffect(() => { setTab("overview"); }, [id]);

  const onTabKey = (e: ReactKeyboardEvent, i: number) => {
    if (e.key !== "ArrowRight" && e.key !== "ArrowLeft") return;
    e.preventDefault();
    const n = (i + (e.key === "ArrowRight" ? 1 : TABS.length - 1)) % TABS.length;
    setTab(TABS[n].id);
    (e.currentTarget.parentElement?.children[n] as HTMLElement | undefined)?.focus();
  };

  return (
    <WidgetFrame
      title="Network explorer"
      sub={`What ${s.sample} and Windows sent while the simulated fake network answered.`}
      scenarioId={id}
      onScenario={setId}
      foot={<span>Every answer here came from a simulated FakeNet-NG. A fake answer tells you what the sample asked for, not what a real server would say.</span>}
    >
      <div className="dyn-net">
        <div className="tabs" role="tablist" aria-label="Network views">
          {TABS.map((t, i) => (
            <button key={t.id} type="button" role="tab" id={`net-tab-${t.id}`} className="tab" aria-selected={tab === t.id} tabIndex={tab === t.id ? 0 : -1} onKeyDown={(e) => onTabKey(e, i)} onClick={() => setTab(t.id)}>{t.label}</button>
          ))}
        </div>
        {(tab === "dns" || tab === "conns" || tab === "http") && (
          <label className="check dyn-bgtoggle"><input type="checkbox" checked={background} onChange={(e) => setBackground(e.target.checked)} /> Show Windows background traffic</label>
        )}
        <div role="tabpanel" aria-labelledby={`net-tab-${tab}`} className="dyn-net-panel">
          {tab === "overview" && <Overview s={s} />}
          {tab === "dns" && <DnsView s={s} background={background} />}
          {tab === "conns" && <ConnView s={s} background={background} />}
          {tab === "http" && <HttpView s={s} background={background} />}
          {tab === "packets" && <PacketView s={s} onFilter={(f) => emit({ type: "filter-changed", detail: { displayFilter: f } })} />}
          {tab === "timeline" && <Timeline s={s} />}
          {tab === "fakenet" && <FakeNetView s={s} />}
        </div>
      </div>
    </WidgetFrame>
  );
}

function Overview({ s }: { s: Scenario }) {
  const fam = s.conns.filter((c) => isFamily(s, c.pid));
  const famDns = s.dns.filter((d) => isFamily(s, d.requesterPid));
  const nx = famDns.filter((d) => d.rcode === "NXDOMAIN");
  const looked = new Set(famDns.filter((d) => d.answer).map((d) => d.answer));
  const direct = fam.filter((c) => !looked.has(c.remote));
  return (
    <div className="stack">
      <div className="grid-3">
        <div className="dyn-stat"><span className="mono">{famDns.length}</span> DNS lookups by the sample family</div>
        <div className="dyn-stat"><span className="mono">{fam.length}</span> connections by the sample family</div>
        <div className="dyn-stat"><span className="mono">{s.conns.length - fam.length}</span> background connections by Windows</div>
      </div>
      <ul className="dyn-notes">
        {s.netNotes.map((n) => <li key={n}>{n}</li>)}
      </ul>
      <h4 className="dyn-h5">How to read this run</h4>
      <ul className="dyn-interpret">
        {famDns.length === 0 && fam.length === 0 && <li>The sample family made no network requests. All traffic belongs to Windows services. A quiet network is a valid result: write it down.</li>}
        {famDns.some((d) => d.answer) && <li>A lookup shows a name the sample wanted. The answer {s.fakeAnswer} is FakeNet-NG's, so it says nothing about the real server.</li>}
        {famDns.some((d) => d.cached) && <li>Repeated lookups were answered from the Windows DNS cache. They leave no packet, so Wireshark shows fewer queries than the program made.</li>}
        {nx.length > 0 && <li>NXDOMAIN for {nx.map((d) => d.qname).join(", ")}: the name does not exist. A random looking name that should not resolve can be a test of the network. One answer does not show what the sample decided.</li>}
        {direct.length > 0 && <li>{direct.length} connection{direct.length === 1 ? "" : "s"} went to {[...new Set(direct.map((c) => c.remote))].join(", ")} without a matching DNS answer: the address is fixed in the sample or its config. Record it as an indicator.</li>}
        {fam.filter((c) => c.http).length > 1 && <li>The same request repeats. Open the Timeline to measure the interval: a regular gap is a beacon pattern, also used by normal update and sync tools.</li>}
        <li>Procmon shows the sample's TCP events, but DNS packets come from svchost.exe (the DNS Client service). Match them by time.</li>
      </ul>
    </div>
  );
}

function Who({ s, pid, name }: { s: Scenario; pid: number; name: string }) {
  return <span className={isFamily(s, pid) ? "dyn-fam" : "muted"}>{name} ({pid})</span>;
}

function DnsView({ s, background }: { s: Scenario; background: boolean }) {
  const rows = s.dns.filter((d) => background || isFamily(s, d.requesterPid));
  return (
    <div className="table-wrap">
      <table className="table">
        <caption className="sr-only">DNS log</caption>
        <thead><tr><th>Time (s)</th><th>Requested by</th><th>Name</th><th>Answer</th><th>On the wire</th></tr></thead>
        <tbody>
          {rows.map((d, i) => (
            <tr key={i}>
              <td className="mono">{relSeconds(s, d.t)}</td>
              <td><Who s={s} pid={d.requesterPid} name={d.requester} /></td>
              <td className="mono dyn-break">{d.qname}</td>
              <td className="mono">{d.rcode === "NXDOMAIN" ? <span className="badge badge-amber">NXDOMAIN</span> : d.answer}</td>
              <td className="dyn-small">{d.cached ? "no packet (DNS cache)" : `UDP ${d.srcPort} to ${s.dnsServer}:53 by ${d.sender}`}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function ConnView({ s, background }: { s: Scenario; background: boolean }) {
  const rows = s.conns.filter((c) => background || isFamily(s, c.pid));
  return (
    <div className="table-wrap">
      <table className="table">
        <caption className="sr-only">Connections</caption>
        <thead><tr><th>Time (s)</th><th>Process</th><th>Proto</th><th>Remote</th><th>Sent / received</th><th>What</th></tr></thead>
        <tbody>
          {rows.map((c) => (
            <tr key={c.id}>
              <td className="mono">{relSeconds(s, c.t)}</td>
              <td><Who s={s} pid={c.pid} name={c.process} /></td>
              <td className="mono">{c.proto}</td>
              <td className="mono">{c.remote}:{c.remotePort}</td>
              <td className="mono">{c.bytesOut} / {c.bytesIn}</td>
              <td className="dyn-small">{c.label}{c.sni ? `, SNI ${c.sni}` : ""}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function HttpView({ s, background }: { s: Scenario; background: boolean }) {
  const rows = s.conns.filter((c) => c.http && (background || isFamily(s, c.pid)));
  const [open, setOpen] = useState<number | null>(rows.find((c) => isFamily(s, c.pid))?.id ?? rows[0]?.id ?? null);
  const cur = rows.find((c) => c.id === open);
  if (!rows.length) return <p className="dyn-empty">No HTTP requests in this view.</p>;
  return (
    <div className="dyn-http">
      <ul className="dyn-httplist" aria-label="HTTP requests">
        {rows.map((c) => (
          <li key={c.id}>
            <button type="button" className={`dyn-httpbtn ${c.id === open ? "is-sel" : ""}`} aria-pressed={c.id === open} onClick={() => setOpen(c.id)}>
              <span className="mono">{c.http!.method} {c.http!.uri}</span>
              <span className="dyn-small muted">{relSeconds(s, c.t)} s, {c.process}, {c.remote}:{c.remotePort}, {c.http!.status}</span>
            </button>
          </li>
        ))}
      </ul>
      {cur?.http && (
        <div className="dyn-stream" aria-label="Follow HTTP stream">
          <div className="dyn-small muted">Follow HTTP stream (simulated). Request in the first block, FakeNet-NG's answer in the second.</div>
          <pre className="dyn-req mono">{httpRequestText(cur.http)}</pre>
          <pre className="dyn-resp mono">{httpResponseText(cur.http)}</pre>
          <p className="dyn-small">Indicators to copy: <span className="mono">Host: {cur.http.host}</span>, <span className="mono">{cur.http.uri}</span>, <span className="mono">{cur.http.headers.find(([k]) => k === "User-Agent")?.[1]}</span>, address <span className="mono">{cur.remote}</span>.</p>
        </div>
      )}
    </div>
  );
}

function PacketView({ s, onFilter }: { s: Scenario; onFilter: (f: string) => void }) {
  const [text, setText] = useState("");
  const [applied, setApplied] = useState("");
  const [sel, setSel] = useState<number | null>(null);
  const parsed = useMemo(() => parseDisplayFilter(applied), [applied]);
  const draftOk = useMemo(() => parseDisplayFilter(text).ok, [text]);
  const rows = parsed.ok ? s.packets.filter(parsed.test) : [];
  const cur = s.packets.find((p) => p.no === sel);
  const apply = (f: string) => { setText(f); setApplied(f); onFilter(f); };
  return (
    <div className="stack">
      <form className="row dyn-dfilter" onSubmit={(e) => { e.preventDefault(); apply(text); }}>
        <label className="field dyn-grow">
          <span className="label">Display filter</span>
          <input className={`input mono ${text && !draftOk ? "is-invalid" : text ? "is-valid" : ""}`} value={text} onChange={(e) => setText(e.target.value)} placeholder="dns" aria-invalid={!draftOk} aria-describedby="dyn-dfilter-help" spellCheck={false} />
        </label>
        <button type="submit" className="btn btn-sm btn-primary"><Icon name="filter" /> Apply</button>
        {applied && <button type="button" className="btn btn-sm btn-ghost" onClick={() => apply("")}>Clear</button>}
      </form>
      <div className="row dyn-small" role="group" aria-label="Example filters">
        {PRESETS.map((p) => <button key={p} type="button" className="btn btn-sm btn-ghost mono" onClick={() => apply(p)}>{p}</button>)}
      </div>
      <p id="dyn-dfilter-help" className="dyn-small muted">A small subset of Wireshark's display filters: {DISPLAY_FILTER_HELP.join(", ")}.</p>
      {!parsed.ok ? <p className="note note-bad dyn-small" role="alert">{parsed.error}</p> : (
        <>
          <div className="dyn-small" aria-live="polite">Displayed: <b>{rows.length}</b> of {s.packets.length} packets</div>
          <div className="table-wrap dyn-packets">
            <table className="table">
              <caption className="sr-only">Packets</caption>
              <thead><tr><th>No.</th><th>Time</th><th>Source</th><th>Destination</th><th>Protocol</th><th>Length</th><th>Info</th></tr></thead>
              <tbody>
                {rows.map((p) => (
                  <tr key={p.no} className={`${p.no === sel ? "is-selected" : ""} dyn-pk-${p.proto.toLowerCase()}`} tabIndex={0} onClick={() => setSel(p.no)} onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); setSel(p.no); } }} aria-selected={p.no === sel}>
                    <td className="mono">{p.no}</td>
                    <td className="mono">{relSeconds(s, p.t)}</td>
                    <td className="mono">{p.src}</td>
                    <td className="mono">{p.dst}</td>
                    <td className="mono">{p.proto}</td>
                    <td className="mono">{p.len}</td>
                    <td className="mono dyn-break">{p.info}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {cur && <PacketDetail s={s} p={cur} />}
        </>
      )}
    </div>
  );
}

function PacketDetail({ s, p }: { s: Scenario; p: Packet }) {
  return (
    <div className="panel dyn-pdetail" aria-label={`Packet ${p.no} details`}>
      <ul className="mono dyn-small">
        <li>Frame {p.no}: {p.len} bytes</li>
        <li>Internet Protocol Version 4, Src: {p.src}, Dst: {p.dst}</li>
        <li>{p.transport === "TCP" ? "Transmission Control Protocol" : "User Datagram Protocol"}, Src Port: {p.sport}, Dst Port: {p.dport}{p.flags ? `, Flags: ${Object.entries(p.flags).filter(([, v]) => v).map(([k]) => k.toUpperCase()).join(", ")}` : ""}</li>
        {p.dns && <li>Domain Name System ({p.dns.response ? "response" : "query"}), ID 0x{p.dns.id.toString(16).padStart(4, "0")}, Name: {p.dns.qname}{p.dns.response ? `, Rcode: ${p.dns.rcode === 3 ? "No such name (3)" : "No error (0)"}${p.dns.answer ? `, A ${p.dns.answer}` : ""}` : ""}</li>}
        {p.tls?.sni && <li>Transport Layer Security, Client Hello, Server Name: {p.tls.sni}</li>}
      </ul>
      {p.http && <pre className="mono dyn-small dyn-req">{p.http.text}</pre>}
      <p className="dyn-small muted">Local process (from the capture host, not in a real pcap): {p.process} ({p.pid}){isFamily(s, p.pid) ? ", sample family" : ""}.</p>
    </div>
  );
}

function FakeNetView({ s }: { s: Scenario }) {
  const [onlyFam, setOnlyFam] = useState(false);
  const lines = s.fakenet.filter((l) => !onlyFam || l.origin === "sample");
  return (
    <div className="stack">
      <label className="check"><input type="checkbox" checked={onlyFam} onChange={(e) => setOnlyFam(e.target.checked)} /> Only lines caused by the sample family</label>
      <pre className="dyn-report mono" tabIndex={0} aria-label="FakeNet-NG console log (simulated)">
        {lines.map((l, i) => `${relSeconds(s, l.t).padStart(8, " ")}  ${formatFakeNet(l)}`).join("\n") || "No lines."}
      </pre>
      <p className="dyn-small muted">FakeNet-NG style output (simulated). The Diverter line names the process that sent the packet. For DNS that is the DNS Client service, svchost.exe.</p>
    </div>
  );
}

// ---------------------------------------------------------------- timeline

interface Mark { t: number; kind: "dns" | "nx" | "tcp" | "udp"; label: string; fam: boolean }

function Timeline({ s }: { s: Scenario }) {
  const [focus, setFocus] = useState<string | null>(null);
  const lanes = useMemo(() => {
    const m = new Map<string, { title: string; fam: boolean; marks: Mark[] }>();
    const lane = (key: string, title: string, fam: boolean) => { if (!m.has(key)) m.set(key, { title, fam, marks: [] }); return m.get(key)!; };
    for (const d of s.dns) {
      const fam = isFamily(s, d.requesterPid);
      lane(`p${d.requesterPid}`, `${d.requester} (${d.requesterPid})`, fam).marks.push({ t: d.t, kind: d.rcode === "NXDOMAIN" ? "nx" : "dns", label: `DNS ${d.qname} -> ${d.answer ?? "NXDOMAIN"}${d.cached ? " (cache)" : ""}`, fam });
    }
    for (const c of s.conns) {
      const fam = isFamily(s, c.pid);
      lane(`p${c.pid}`, `${c.process} (${c.pid})`, fam).marks.push({ t: c.t, kind: c.proto === "TCP" ? "tcp" : "udp", label: `${c.proto} ${c.remote}:${c.remotePort} ${c.http ? `${c.http.method} ${c.http.uri}` : c.label}`, fam });
    }
    return [...m.values()].sort((a, b) => Number(b.fam) - Number(a.fam) || a.title.localeCompare(b.title));
  }, [s]);
  const W = 720, left = 168, right = 16, laneH = 34, top = 18;
  const H = top + lanes.length * laneH + 30;
  const span = s.end - s.start;
  const x = (t: number) => left + ((t - s.start) / span) * (W - left - right);
  const ticks = niceTicks(span / 10_000_000);
  const famConns = s.conns.filter((c) => isFamily(s, c.pid) && c.proto === "TCP");
  const gaps = famConns.slice(1).map((c, i) => (c.t - famConns[i].t) / 10_000_000);
  const summary = gaps.length ? `The sample family made ${famConns.length} TCP connections. Gaps between them: ${gaps.map((g) => g.toFixed(1)).join(", ")} seconds.` : "The sample family made no repeated TCP connections in this capture.";
  return (
    <div className="stack">
      <p className="dyn-small">{summary}</p>
      <div className="dyn-timeline-wrap">
        <svg className="dyn-timeline" viewBox={`0 0 ${W} ${H}`} role="group" aria-label={`Network timeline. ${summary}`}>
          {ticks.map((sec) => {
            const tx = x(s.start + sec * 10_000_000);
            return <g key={sec} aria-hidden="true"><line x1={tx} x2={tx} y1={top - 6} y2={H - 26} className="dyn-tl-grid" /><text x={tx} y={H - 10} className="dyn-tl-axis" textAnchor="middle">{sec} s</text></g>;
          })}
          {lanes.map((ln, li) => {
            const y = top + li * laneH + laneH / 2;
            return (
              <g key={ln.title}>
                <text x={left - 10} y={y + 4} textAnchor="end" className={`dyn-tl-lane ${ln.fam ? "is-fam" : ""}`}>{ln.title}</text>
                <line x1={left} x2={W - right} y1={y} y2={y} className="dyn-tl-base" aria-hidden="true" />
                {ln.marks.map((mk, mi) => {
                  const key = `${li}-${mi}`;
                  const mx = x(mk.t);
                  const cls = `dyn-tl-mark ${mk.fam ? "is-fam" : "is-bg"} is-${mk.kind}`;
                  return (
                    <g key={key} tabIndex={0} role="img" aria-label={`${relSeconds(s, mk.t)} seconds: ${mk.label}`} className="dyn-tl-hit" onFocus={() => setFocus(key)} onBlur={() => setFocus(null)} onMouseEnter={() => setFocus(key)} onMouseLeave={() => setFocus(null)}>
                      <rect x={mx - 8} y={y - 14} width={16} height={28} fill="transparent" />
                      {mk.kind === "dns" || mk.kind === "nx"
                        ? <rect x={mx - 4} y={y - 4} width={8} height={8} rx={1} transform={`rotate(45 ${mx} ${y})`} className={cls} />
                        : <rect x={mx - 2} y={y - 9} width={4} height={18} rx={2} className={cls} />}
                      {focus === key && (
                        <g className="dyn-tl-tip" aria-hidden="true">
                          <rect x={Math.min(mx + 8, W - 300)} y={y - 30} width={292} height={22} rx={4} />
                          <text x={Math.min(mx + 8, W - 300) + 8} y={y - 15}>{`${relSeconds(s, mk.t)} s  ${mk.label}`.slice(0, 52)}</text>
                        </g>
                      )}
                    </g>
                  );
                })}
              </g>
            );
          })}
        </svg>
      </div>
      <div className="row dyn-small dyn-legend" aria-label="Legend">
        <span><svg width="12" height="12" aria-hidden="true"><rect x="2" y="2" width="8" height="8" transform="rotate(45 6 6)" className="dyn-tl-mark is-fam" /></svg> DNS lookup</span>
        <span><svg width="12" height="14" aria-hidden="true"><rect x="4" y="0" width="4" height="14" rx="2" className="dyn-tl-mark is-fam" /></svg> connection</span>
        <span><span className="dyn-swatch is-fam" /> sample family lane</span>
        <span><span className="dyn-swatch is-bg" /> Windows background lane</span>
      </div>
      <p className="dyn-small muted">Tab to a mark, or hover it, to read it. The Connections tab has the same data as a table.</p>
    </div>
  );
}

function niceTicks(totalSec: number): number[] {
  const steps = [5, 10, 15, 30, 60];
  const step = steps.find((st) => totalSec / st <= 8) ?? 60;
  const out: number[] = [];
  for (let v = 0; v <= totalSec; v += step) out.push(v);
  return out;
}
