/** Procmon-style explorer of a synthetic capture: virtualised table, filters, highlight, properties, process tree, guided practice. */
import { useEffect, useMemo, useRef, useState } from "react";
import type { KeyboardEvent as ReactKeyboardEvent } from "react";
import type { DynamicWidgetProps, FilterColumn, FilterRelation, FilterRule, PmEvent, Scenario } from "./model";
import {
  DEFAULT_FILTERS, FILTER_COLUMNS, FILTER_RELATIONS, applyFilters, checkMarks, columnValue, describeRule, explainEvent,
  formatTime, passesFilters, procIndex, processTree, ruleMatches, sameRule, signatureText,
} from "./model";
import type { EventClass } from "./data/types";
import { Icon, KV, ScenarioFacts, WidgetFrame, clamp, useScenario } from "./ui";

const ROW_H = 28;
const VIEW_H = 420;
const HEAD_H = 30;
const OVERSCAN = 8;

const CLASSES: { cls: EventClass; label: string; key: string }[] = [
  { cls: "Registry", label: "Registry", key: "reg" },
  { cls: "File System", label: "File system", key: "file" },
  { cls: "Network", label: "Network", key: "net" },
  { cls: "Process", label: "Process and thread", key: "proc" },
  { cls: "Profiling", label: "Profiling", key: "prof" },
];

interface Quick { id: string; label: string; rules: (s: Scenario) => FilterRule[] }
const inc = (column: FilterColumn, relation: FilterRelation, value: string): FilterRule => ({ column, relation, value, action: "include" });
const QUICK: Quick[] = [
  { id: "family", label: "Sample and children", rules: (s) => s.family.map((pid) => inc("PID", "is", String(pid))) },
  { id: "regset", label: "RegSetValue", rules: () => [inc("Operation", "is", "RegSetValue")] },
  { id: "write", label: "WriteFile", rules: () => [inc("Operation", "is", "WriteFile")] },
  { id: "pcreate", label: "Process Create", rules: () => [inc("Operation", "is", "Process Create")] },
  { id: "run", label: "Run keys", rules: () => [inc("Path", "contains", "\\CurrentVersion\\Run")] },
  { id: "notfound", label: "NAME NOT FOUND", rules: () => [inc("Result", "is", "NAME NOT FOUND")] },
  { id: "image", label: "Load Image", rules: () => [inc("Operation", "is", "Load Image")] },
  { id: "tcp", label: "TCP", rules: () => [inc("Operation", "begins with", "TCP")] },
];

function resultTone(r: string) {
  if (r === "SUCCESS") return "ok";
  if (r === "ACCESS DENIED") return "bad";
  if (r.includes("NOT FOUND") || r === "NAME COLLISION") return "warn";
  return "other";
}

function ClassGlyph({ cls }: { cls: EventClass }) {
  const k = CLASSES.find((c) => c.cls === cls)?.key ?? "prof";
  return <span className={`dyn-cls dyn-cls-${k}`} title={cls} aria-label={cls} role="img" />;
}

export default function Procmon(props: DynamicWidgetProps) {
  const { id, setId, scenario: s, emit } = useScenario(props);
  const idx = useMemo(() => procIndex(s), [s]);
  const [rules, setRules] = useState<FilterRule[]>([]);
  const [defaults, setDefaults] = useState(true);
  const [classes, setClasses] = useState<Set<EventClass>>(() => new Set(["Registry", "File System", "Network", "Process"]));
  const [hl, setHl] = useState<FilterRule[]>([]);
  const [sel, setSel] = useState<number | null>(null);
  const [scrollTop, setScrollTop] = useState(0);
  const [panel, setPanel] = useState<"none" | "filter" | "highlight" | "tree">("none");
  const [propsTab, setPropsTab] = useState<"event" | "process" | "stack">("event");
  const [practice, setPractice] = useState(false);
  const [marked, setMarked] = useState<Set<number>>(new Set());
  const [checked, setChecked] = useState(false);
  const gridRef = useRef<HTMLDivElement>(null);

  // reset view state when the scenario changes
  useEffect(() => { setRules([]); setHl([]); setSel(null); setMarked(new Set()); setChecked(false); setScrollTop(0); }, [id]);

  const allRules = useMemo(() => [...(defaults ? DEFAULT_FILTERS : []), ...rules], [defaults, rules]);
  const shown = useMemo(() => applyFilters(s.events, allRules, idx).filter((e) => classes.has(e.cls)), [s, allRules, idx, classes]);
  const selEvent = sel !== null ? s.events[sel] : null;
  const selPos = selEvent ? shown.indexOf(selEvent) : -1;

  const updateRules = (next: FilterRule[]) => {
    setRules(next);
    emit({ type: "filter-changed", detail: { rules: next, defaults } });
  };
  const addRule = (r: FilterRule) => {
    if (rules.some((x) => sameRule(x, r))) return;
    updateRules([...rules, { ...r, enabled: true }]);
  };

  const applyQuick = (q: Quick) => {
    const add = q.rules(s).filter((r) => !rules.some((x) => sameRule(x, r)));
    if (add.length) updateRules([...rules, ...add.map((r) => ({ ...r, enabled: true }))]);
  };

  const toggleMark = (eid: number) => {
    const next = new Set(marked);
    const on = !next.has(eid);
    if (on) next.add(eid); else next.delete(eid);
    setMarked(next);
    setChecked(false);
    emit({ type: "event-marked", detail: { id: eid, marked: on } });
  };

  const scrollToPos = (pos: number) => {
    const el = gridRef.current;
    const top = pos * ROW_H;
    let st = scrollTop;
    if (top < st) st = top;
    else if (top + ROW_H > st + VIEW_H - ROW_H) st = top + 2 * ROW_H - VIEW_H;
    st = Math.max(0, st);
    if (el) el.scrollTop = st;
    setScrollTop(st);
  };

  const onGridKey = (e: ReactKeyboardEvent) => {
    if (!shown.length) return;
    const pos = selPos < 0 ? -1 : selPos;
    let next = pos;
    if (e.key === "ArrowDown") next = pos + 1;
    else if (e.key === "ArrowUp") next = pos - 1;
    else if (e.key === "PageDown") next = pos + 14;
    else if (e.key === "PageUp") next = pos - 14;
    else if (e.key === "Home") next = 0;
    else if (e.key === "End") next = shown.length - 1;
    else if ((e.key === "m" || e.key === "M") && practice && selEvent) { e.preventDefault(); toggleMark(selEvent.id); return; }
    else return;
    e.preventDefault();
    next = clamp(next, 0, shown.length - 1);
    setSel(shown[next].id);
    scrollToPos(next);
  };

  const onRootKey = (e: ReactKeyboardEvent) => {
    if (!e.ctrlKey) return;
    const k = e.key.toLowerCase();
    if (k === "l") { e.preventDefault(); setPanel(panel === "filter" ? "none" : "filter"); }
    else if (k === "h") { e.preventDefault(); setPanel(panel === "highlight" ? "none" : "highlight"); }
    else if (k === "t") { e.preventDefault(); setPanel(panel === "tree" ? "none" : "tree"); }
    else if (k === "r") { e.preventDefault(); updateRules([]); }
  };

  const first = Math.max(0, Math.floor(scrollTop / ROW_H) - OVERSCAN);
  const last = Math.min(shown.length, Math.ceil((scrollTop + VIEW_H) / ROW_H) + OVERSCAN);
  const rows = shown.slice(first, last);
  const check = checked ? checkMarks(s, marked) : null;

  useEffect(() => {
    if (check?.passed) emit({ type: "check-passed", detail: { widget: "procmon", scenario: id, found: check.found.map((f) => f.id) } });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [checked]);

  const pct = s.events.length ? ((shown.length / s.events.length) * 100).toFixed(1) : "0";

  return (
    <WidgetFrame
      title="Process Monitor explorer"
      sub={`Capture of ${s.title}: ${s.events.length.toLocaleString("en-US")} file, registry, process and network events with background noise.`}
      scenarioId={id}
      onScenario={setId}
      lockScenario={false}
      foot={<span>Filters hide events, they never delete them. Ctrl+L filter, Ctrl+H highlight, Ctrl+T process tree, Ctrl+R reset filters.</span>}
    >
      <div className="dyn-procmon" onKeyDown={onRootKey}>
        <ScenarioFacts s={s} />
        <div className="dyn-toolbar" role="toolbar" aria-label="Procmon toolbar">
          <button type="button" className="btn btn-sm" aria-pressed={panel === "filter"} onClick={() => setPanel(panel === "filter" ? "none" : "filter")}><Icon name="filter" /> Filter <span className="kbd">Ctrl+L</span></button>
          <button type="button" className="btn btn-sm" aria-pressed={panel === "highlight"} onClick={() => setPanel(panel === "highlight" ? "none" : "highlight")}>Highlight <span className="kbd">Ctrl+H</span></button>
          <button type="button" className="btn btn-sm" aria-pressed={panel === "tree"} onClick={() => setPanel(panel === "tree" ? "none" : "tree")}><Icon name="tree" /> Process tree <span className="kbd">Ctrl+T</span></button>
          <span className="dyn-sep" aria-hidden="true" />
          <div className="dyn-classes" role="group" aria-label="Event classes">
            {CLASSES.map((c) => (
              <button key={c.cls} type="button" className="dyn-classbtn" aria-pressed={classes.has(c.cls)} title={`Show ${c.label} events`}
                onClick={() => { const n = new Set(classes); if (n.has(c.cls)) n.delete(c.cls); else n.add(c.cls); setClasses(n); }}>
                <ClassGlyph cls={c.cls} /> {c.label}
              </button>
            ))}
          </div>
          <label className="check dyn-defaults"><input type="checkbox" checked={defaults} onChange={(e) => { setDefaults(e.target.checked); emit({ type: "filter-changed", detail: { rules, defaults: e.target.checked } }); }} /> Default filters</label>
        </div>

        <div className="dyn-quick" role="group" aria-label="Quick filters">
          <span className="muted dyn-quick-label">Quick filters</span>
          {QUICK.map((q) => <button key={q.id} type="button" className="btn btn-sm btn-ghost dyn-chip" onClick={() => applyQuick(q)}><Icon name="plus" size={12} /> {q.label}</button>)}
          {rules.length > 0 && <button type="button" className="btn btn-sm btn-ghost" onClick={() => updateRules([])}>Clear filters</button>}
        </div>

        {panel === "filter" && <RuleEditor title="Filter" s={s} rules={rules} withAction onAdd={addRule} onChange={updateRules} onClose={() => setPanel("none")} />}
        {panel === "highlight" && <RuleEditor title="Highlight" s={s} rules={hl} withAction={false} onAdd={(r) => setHl([...hl, { ...r, action: "include", enabled: true }])} onChange={setHl} onClose={() => setPanel("none")} />}
        {panel === "tree" && <CaptureTree s={s} onInclude={(pid) => { addRule(inc("PID", "is", String(pid))); }} onClose={() => setPanel("none")} />}

        {rules.length > 0 && (
          <div className="dyn-active" aria-live="polite">
            {rules.map((r, i) => (
              <span key={i} className={`dyn-rulechip ${r.action === "exclude" ? "is-exclude" : ""} ${r.enabled === false ? "is-off" : ""}`}>
                {r.column} {r.relation} <b className="mono">{r.value}</b> {r.action === "include" ? "Include" : "Exclude"}
                <button type="button" className="dyn-x" aria-label={`Remove filter ${describeRule(r)}`} onClick={() => updateRules(rules.filter((_, j) => j !== i))}><Icon name="close" size={12} /></button>
              </span>
            ))}
          </div>
        )}

        <div className="dyn-pm-main">
          <div className="dyn-grid-wrap">
            <div
              ref={gridRef}
              className="dyn-grid"
              style={{ height: VIEW_H + HEAD_H }}
              tabIndex={0}
              role="grid"
              aria-label={`Events, ${shown.length} shown. Use arrow keys to move${practice ? ", M to mark" : ""}.`}
              aria-rowcount={shown.length}
              aria-activedescendant={selEvent && selPos >= 0 ? `pm-row-${selEvent.id}` : undefined}
              onKeyDown={onGridKey}
              onScroll={(e) => setScrollTop((e.target as HTMLDivElement).scrollTop)}
            >
              <div className="dyn-grid-head" role="row">
                {["Time of Day", "Process Name", "PID", "Operation", "Path", "Result", "Detail"].map((h) => <span key={h} role="columnheader">{h}</span>)}
              </div>
              <div className="dyn-grid-body" style={{ height: shown.length * ROW_H }}>
                {rows.map((e, i) => {
                  const pos = first + i;
                  const isHl = hl.some((r) => r.enabled !== false && ruleMatches(e, r, idx));
                  return (
                    <div
                      key={e.id}
                      id={`pm-row-${e.id}`}
                      role="row"
                      aria-rowindex={pos + 1}
                      aria-selected={sel === e.id}
                      className={`dyn-row ${sel === e.id ? "is-sel" : ""} ${isHl ? "is-hl" : ""} ${marked.has(e.id) ? "is-marked" : ""}`}
                      style={{ top: pos * ROW_H, height: ROW_H }}
                      onClick={() => setSel(e.id)}
                      onDoubleClick={() => { setSel(e.id); if (practice) toggleMark(e.id); }}
                    >
                      <span role="gridcell" className="mono dyn-c-time">{marked.has(e.id) && <Icon name="flag" size={12} />}{formatTime(e.t)}</span>
                      <span role="gridcell" className="dyn-c-proc"><ClassGlyph cls={e.cls} />{e.process}</span>
                      <span role="gridcell" className="mono">{e.pid}</span>
                      <span role="gridcell">{e.op}</span>
                      <span role="gridcell" className="mono dyn-c-path" title={e.path}>{e.path}</span>
                      <span role="gridcell" className={`mono dyn-res dyn-res-${resultTone(e.result)}`}>{e.result}</span>
                      <span role="gridcell" className="mono dyn-c-detail" title={e.detail}>{e.detail}</span>
                    </div>
                  );
                })}
              </div>
              {shown.length === 0 && <p className="dyn-empty">No event matches these filters. Remove one filter or turn a class back on.</p>}
            </div>
            <div className="dyn-status" aria-live="polite">
              Showing <b>{shown.length.toLocaleString("en-US")}</b> of {s.events.length.toLocaleString("en-US")} events ({pct}%)
              {defaults && <span className="muted dyn-status-extra">Default filters on</span>}
              {practice && <span className="dyn-status-extra">{marked.size} marked</span>}
            </div>
          </div>

          <aside className="dyn-props" aria-label="Event properties">
            {!selEvent && <p className="muted">Select an event to see its properties. Use the arrow keys in the list.</p>}
            {selEvent && (
              <EventProps
                s={s}
                e={selEvent}
                tab={propsTab}
                onTab={setPropsTab}
                hidden={!passesFilters(selEvent, allRules, idx)}
                onRule={(r) => addRule(r)}
                practice={practice}
                marked={marked.has(selEvent.id)}
                onMark={() => toggleMark(selEvent.id)}
                showVerdict={checked}
              />
            )}
          </aside>
        </div>

        <section className="dyn-practice" aria-label="Guided practice">
          <div className="row">
            <label className="check"><input type="checkbox" checked={practice} onChange={(e) => setPractice(e.target.checked)} /> Practice: find the meaningful events</label>
            {practice && <>
              <button type="button" className="btn btn-sm btn-primary" disabled={marked.size === 0} onClick={() => setChecked(true)}><Icon name="check" /> Check my marks</button>
              <button type="button" className="btn btn-sm btn-ghost" onClick={() => { setMarked(new Set()); setChecked(false); }}>Clear marks</button>
            </>}
          </div>
          {practice && (
            <div className="stack">
              <p className="dyn-task">
                Mark at least one event for each thing the sample did that you would put in a report (select a row, press <span className="kbd">M</span> or use Mark).
                This run has <b>{s.findings.filter((f) => f.where.includes("procmon") && f.eventIds.length).length}</b> findings to locate. Start with the Process Tree, then filter on the sample's PIDs.
              </p>
              {check && <Feedback s={s} check={check} onApply={(fr) => updateRules(fr.map((r) => ({ ...r, enabled: true })))} />}
            </div>
          )}
        </section>
      </div>
    </WidgetFrame>
  );
}

function RuleEditor(props: { title: string; s: Scenario; rules: FilterRule[]; withAction: boolean; onAdd: (r: FilterRule) => void; onChange: (r: FilterRule[]) => void; onClose: () => void }) {
  const [column, setColumn] = useState<FilterColumn>("Process Name");
  const [relation, setRelation] = useState<FilterRelation>("is");
  const [value, setValue] = useState("");
  const [action, setAction] = useState<"include" | "exclude">("include");
  const listId = `dyn-sugg-${props.title}`;
  const suggestions = useMemo(() => {
    const set = new Set<string>();
    const idx = procIndex(props.s);
    for (const e of props.s.events) { set.add(columnValue(e, column, idx)); if (set.size > 60) break; }
    return [...set].filter(Boolean).sort();
  }, [props.s, column]);
  const add = () => {
    if (!value.trim()) return;
    props.onAdd({ column, relation, value: value.trim(), action: props.withAction ? action : "include" });
    setValue("");
  };
  return (
    <div className="panel dyn-editor" role="region" aria-label={`${props.title} rules`}>
      <div className="dyn-editor-head">
        <strong>{props.title}</strong>
        <span className="muted">{props.withAction ? "Display entries matching these conditions" : "Highlight entries matching these conditions"}</span>
        <button type="button" className="btn btn-sm btn-ghost btn-icon" aria-label={`Close ${props.title}`} onClick={props.onClose}><Icon name="close" /></button>
      </div>
      <form className="dyn-editor-row" onSubmit={(e) => { e.preventDefault(); add(); }}>
        <label className="field"><span className="label">Column</span>
          <select className="select" value={column} onChange={(e) => setColumn(e.target.value as FilterColumn)}>{FILTER_COLUMNS.map((c) => <option key={c}>{c}</option>)}</select>
        </label>
        <label className="field"><span className="label">Relation</span>
          <select className="select" value={relation} onChange={(e) => setRelation(e.target.value as FilterRelation)}>{FILTER_RELATIONS.map((c) => <option key={c}>{c}</option>)}</select>
        </label>
        <label className="field dyn-grow"><span className="label">Value</span>
          <input className="input mono" value={value} list={listId} onChange={(e) => setValue(e.target.value)} placeholder="notes_sync.exe" />
          <datalist id={listId}>{suggestions.map((v) => <option key={v} value={v} />)}</datalist>
        </label>
        {props.withAction && (
          <label className="field"><span className="label">Action</span>
            <select className="select" value={action} onChange={(e) => setAction(e.target.value as "include" | "exclude")}><option value="include">Include</option><option value="exclude">Exclude</option></select>
          </label>
        )}
        <button type="submit" className="btn btn-primary dyn-addbtn" disabled={!value.trim()}><Icon name="plus" /> Add</button>
      </form>
      {props.rules.length > 0 ? (
        <ul className="dyn-rulelist">
          {props.rules.map((r, i) => (
            <li key={i}>
              <label className="check"><input type="checkbox" checked={r.enabled !== false} onChange={(e) => props.onChange(props.rules.map((x, j) => (j === i ? { ...x, enabled: e.target.checked } : x)))} />
                <span className="mono">{props.withAction ? describeRule(r) : `${r.column} ${r.relation} ${r.value}`}</span></label>
              <button type="button" className="btn btn-sm btn-ghost" onClick={() => props.onChange(props.rules.filter((_, j) => j !== i))}>Remove</button>
            </li>
          ))}
        </ul>
      ) : <p className="muted dyn-small">No rules yet.</p>}
      {props.withAction && <p className="dyn-small muted">Include rules on the same column are joined with OR. Different columns are joined with AND. An Exclude rule always wins.</p>}
    </div>
  );
}

function CaptureTree(props: { s: Scenario; onInclude: (pid: number) => void; onClose: () => void }) {
  const counts = useMemo(() => {
    const m = new Map<number, number>();
    for (const e of props.s.events) m.set(e.pid, (m.get(e.pid) ?? 0) + 1);
    return m;
  }, [props.s]);
  const rows = processTree(props.s.processes, (p) => p.pid !== 0);
  return (
    <div className="panel dyn-editor" role="region" aria-label="Process tree of the capture">
      <div className="dyn-editor-head">
        <strong>Process Tree</strong>
        <span className="muted">Every process seen during the capture, with its lifetime. Include a PID to follow it.</span>
        <button type="button" className="btn btn-sm btn-ghost btn-icon" aria-label="Close process tree" onClick={props.onClose}><Icon name="close" /></button>
      </div>
      <div className="table-wrap dyn-tree-table">
        <table className="table">
          <thead><tr><th>Process</th><th>PID</th><th>Command line</th><th>Life</th><th>Events</th><th><span className="sr-only">Action</span></th></tr></thead>
          <tbody>
            {rows.map(({ proc: p, depth }) => {
              const during = p.start >= props.s.start;
              return (
                <tr key={p.pid}>
                  <td style={{ paddingLeft: 12 + depth * 14 }}>{p.name}</td>
                  <td className="mono">{p.pid}</td>
                  <td className="mono dyn-ellipsis" title={p.cmdline}>{p.cmdline}</td>
                  <td className="mono dyn-small">{during ? formatTime(p.start).slice(0, 12) : "before capture"}{p.end !== undefined ? ` to ${formatTime(p.end).slice(0, 12)}` : ""}</td>
                  <td className="mono">{counts.get(p.pid) ?? 0}</td>
                  <td><button type="button" className="btn btn-sm" onClick={() => props.onInclude(p.pid)}>Include PID</button></td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function EventProps(props: {
  s: Scenario; e: PmEvent; tab: "event" | "process" | "stack"; onTab: (t: "event" | "process" | "stack") => void; hidden: boolean;
  onRule: (r: FilterRule) => void; practice: boolean; marked: boolean; onMark: () => void; showVerdict: boolean;
}) {
  const { s, e } = props;
  const p = s.processes.find((x) => x.pid === e.pid);
  const parent = p ? s.processes.find((x) => x.pid === p.ppid) : undefined;
  const verdict = props.showVerdict ? explainEvent(s, e) : null;
  return (
    <div className="stack">
      <div className="tabs" role="tablist" aria-label="Event properties">
        {(["event", "process", "stack"] as const).map((t) => (
          <button key={t} type="button" role="tab" className="tab" aria-selected={props.tab === t} onClick={() => props.onTab(t)}>{t === "event" ? "Event" : t === "process" ? "Process" : "Stack"}</button>
        ))}
      </div>
      {props.hidden && <p className="note note-warn dyn-small">This event is now hidden by a filter.</p>}
      {props.tab === "event" && (
        <KV rows={[
          ["Date", "24/12/2026"], ["Time", <span className="mono">{formatTime(e.t)}</span>], ["Class", e.cls], ["Operation", e.op], ["Result", <span className="mono">{e.result}</span>],
          ["Path", <span className="mono dyn-break">{e.path || "(none)"}</span>], ["TID", <span className="mono">{e.tid}</span>], ["Detail", <span className="mono dyn-break">{e.detail || "(none)"}</span>],
        ]} />
      )}
      {props.tab === "process" && p && (
        <KV rows={[
          ["Name", p.name], ["PID", <span className="mono">{p.pid}</span>], ["Parent", <span className="mono">{parent ? `${parent.name} (${p.ppid})` : `${p.ppid} (not running)`}</span>],
          ["Image", <span className="mono dyn-break">{p.image || "(none)"}</span>], ["Command line", <span className="mono dyn-break">{p.cmdline || "(none)"}</span>],
          ["User", p.user], ["Integrity", p.integrity], ["Architecture", p.arch], ["Signature (simulated)", signatureText(p)],
        ]} />
      )}
      {props.tab === "stack" && (
        e.stack ? (
          <ol className="dyn-stack mono">
            {e.stack.map((f, i) => <li key={i} className={f.startsWith("U") && f.includes(".exe") ? "is-user" : ""}>{f}</li>)}
          </ol>
        ) : <p className="muted dyn-small">No stack was kept for this event in the synthetic capture. Key events of the sample have one.</p>
      )}
      <div className="dyn-ctx" role="group" aria-label="Filter on this event">
        <button type="button" className="btn btn-sm" onClick={() => props.onRule({ column: "Process Name", relation: "is", value: e.process, action: "include" })}>Include {e.process}</button>
        <button type="button" className="btn btn-sm" onClick={() => props.onRule({ column: "Process Name", relation: "is", value: e.process, action: "exclude" })}>Exclude {e.process}</button>
        <button type="button" className="btn btn-sm" onClick={() => props.onRule({ column: "Operation", relation: "is", value: e.op, action: "include" })}>Include {e.op}</button>
        {e.path && <button type="button" className="btn btn-sm" onClick={() => props.onRule({ column: "Path", relation: "is", value: e.path, action: "exclude" })}>Exclude this path</button>}
      </div>
      {props.practice && (
        <button type="button" className={`btn btn-sm ${props.marked ? "btn-primary" : ""}`} aria-pressed={props.marked} onClick={props.onMark}><Icon name="flag" /> {props.marked ? "Marked" : "Mark as meaningful"}</button>
      )}
      {verdict && (
        <div className={`note ${verdict.kind === "finding" ? "note-ok" : "note-info"} dyn-small`}>
          {verdict.kind === "finding" ? <><b>Part of a finding: {verdict.finding.title}.</b> {verdict.finding.why} <i>Limits:</i> {verdict.finding.limits}</> : verdict.text}
        </div>
      )}
    </div>
  );
}

function Feedback({ s, check, onApply }: { s: Scenario; check: ReturnType<typeof checkMarks>; onApply: (r: FilterRule[]) => void }) {
  return (
    <div className="stack" aria-live="polite">
      <div className={`note ${check.passed ? "note-ok" : "note-warn"}`}>
        {check.passed
          ? `All ${check.found.length} findings located, and no background events marked. Now write the story in three lines.`
          : `${check.found.length} of ${check.found.length + check.missed.length} findings located.${check.noise.length ? ` ${check.noise.length} marked events are Windows background.` : ""}`}
      </div>
      <ul className="dyn-findings">
        {check.found.map((f) => <li key={f.id} className="is-found"><Icon name="check" /> <b>{f.title}</b>. {f.why} <span className="muted">Limits: {f.limits}</span></li>)}
        {check.missed.map((f) => (
          <li key={f.id} className="is-missed">
            <span>Still to find: a <b>{f.kind}</b> finding. Hint: try {f.filters.map((r) => `${r.column} ${r.relation} ${r.value}`).join(" + ")}.</span>
            <button type="button" className="btn btn-sm" onClick={() => onApply(f.filters)}>Apply these filters</button>
          </li>
        ))}
      </ul>
      {check.noise.length > 0 && (
        <details>
          <summary>Why the background events are not findings</summary>
          <ul className="dyn-small">
            {check.noise.slice(0, 8).map((id) => <li key={id}><span className="mono">{s.events[id].process} {s.events[id].op}</span>: {explainEvent(s, s.events[id]).kind !== "finding" && (explainEvent(s, s.events[id]) as { text: string }).text}</li>)}
          </ul>
        </details>
      )}
      {check.routine.length > 0 && <p className="dyn-small muted">{check.routine.length} marked events belong to the sample but are routine (DLL loads, start-up reads). Not wrong, just not findings by themselves.</p>}
      {check.passed && (
        <details open>
          <summary>A model summary</summary>
          <ol className="dyn-small">{s.story.map((l) => <li key={l}>{l}</li>)}</ol>
        </details>
      )}
    </div>
  );
}
