/** Shared building blocks for the dynamic analysis widgets: frame, scenario picker, icons, tiny helpers. */
import { useId, useMemo, useState } from "react";
import type { ReactNode } from "react";
import type { DynamicEvent, DynamicWidgetProps, Scenario, ScenarioId } from "./model";
import { SCENARIO_IDS, SCENARIO_LABELS, loadScenario, resolveScenarioId } from "./model";
import "./dynamic.css";

export function useScenario(props: DynamicWidgetProps, fallback?: ScenarioId) {
  const initial = resolveScenarioId(props.scenario ?? props.config?.scenario, fallback);
  const [id, setId] = useState<ScenarioId>(initial);
  const scenario = useMemo(() => loadScenario(id), [id]);
  const emit = (e: DynamicEvent) => props.onEvent?.(e);
  return { id, setId, scenario, emit };
}

export function WidgetFrame(props: {
  title: string;
  sub: string;
  children: ReactNode;
  foot?: ReactNode;
  scenarioId: ScenarioId;
  onScenario: (id: ScenarioId) => void;
  className?: string;
  /** hide the scenario picker when a lesson fixes the scenario */
  lockScenario?: boolean;
  labelledBy?: string;
}) {
  const titleId = useId();
  return (
    <section className={`widget dyn ${props.className ?? ""}`} aria-labelledby={titleId}>
      <header className="widget-head">
        <div className="dyn-head-text">
          <h3 className="widget-title" id={titleId}>{props.title}</h3>
          <div className="widget-sub">{props.sub}</div>
        </div>
        <div className="row dyn-head-tools">
          {!props.lockScenario && <ScenarioPicker value={props.scenarioId} onChange={props.onScenario} />}
          <span className="sim-label" title="Every event in this widget is generated in code. No real program ran.">Synthetic training data</span>
        </div>
      </header>
      <div className="widget-body">{props.children}</div>
      {props.foot && <footer className="widget-foot">{props.foot}</footer>}
    </section>
  );
}

export function ScenarioPicker(props: { value: ScenarioId; onChange: (id: ScenarioId) => void }) {
  return (
    <label className="dyn-picker">
      <span className="sr-only">Scenario</span>
      <select className="select dyn-select" value={props.value} onChange={(e) => props.onChange(e.target.value as ScenarioId)} aria-label="Scenario">
        {SCENARIO_IDS.map((id) => <option key={id} value={id}>{SCENARIO_LABELS[id]}</option>)}
      </select>
    </label>
  );
}

export function ScenarioFacts({ s }: { s: Scenario }) {
  return (
    <details className="dyn-facts">
      <summary>Run conditions</summary>
      <ul>
        {s.conditions.map((c) => <li key={c}>{c}</li>)}
      </ul>
      <pre className="dyn-console" aria-label="Console">{[s.commandLine, ...s.consoleOutput].join("\n")}</pre>
    </details>
  );
}

type IconName = "play" | "pause" | "step" | "back" | "reset" | "filter" | "tree" | "close" | "check" | "plus" | "flag" | "camera" | "compare" | "run" | "search" | "info";

const PATHS: Record<IconName, ReactNode> = {
  play: <path d="M5 3.5v9l8-4.5z" fill="currentColor" stroke="none" />,
  pause: <><rect x="4" y="3.5" width="2.6" height="9" rx="0.6" fill="currentColor" stroke="none" /><rect x="9.4" y="3.5" width="2.6" height="9" rx="0.6" fill="currentColor" stroke="none" /></>,
  step: <><path d="M4 3.5v9l6.5-4.5z" fill="currentColor" stroke="none" /><path d="M12.5 3.5v9" /></>,
  back: <><path d="M12 3.5v9L5.5 8z" fill="currentColor" stroke="none" /><path d="M3.5 3.5v9" /></>,
  reset: <><path d="M3.5 8a4.5 4.5 0 1 0 1.4-3.3" /><path d="M3.5 2.8v2.6h2.6" /></>,
  filter: <path d="M2.5 3.5h11l-4.2 5v4l-2.6 1v-5z" />,
  tree: <><path d="M4 3v9.5M4 7h4.5M4 12.5h4.5" /><rect x="9" y="5.2" width="4.5" height="3.4" rx="1" /><rect x="9" y="10.7" width="4.5" height="3.4" rx="1" /></>,
  close: <path d="M4 4l8 8M12 4l-8 8" />,
  check: <path d="M3.5 8.5l3 3 6-7" />,
  plus: <path d="M8 3.5v9M3.5 8h9" />,
  flag: <><path d="M4 14V2.5" /><path d="M4 3h7.5l-1.6 2.6 1.6 2.6H4" /></>,
  camera: <><rect x="2.5" y="4.5" width="11" height="8" rx="1.6" /><circle cx="8" cy="8.5" r="2.2" /><path d="M6 4.5l.8-1.5h2.4l.8 1.5" /></>,
  compare: <><path d="M5 2.5v11M11 2.5v11" /><path d="M2.5 6h5M8.5 10h5" /></>,
  run: <><circle cx="8" cy="8" r="5.5" /><path d="M6.8 5.6v4.8L10.4 8z" fill="currentColor" stroke="none" /></>,
  search: <><circle cx="7" cy="7" r="4" /><path d="M10 10l3.5 3.5" /></>,
  info: <><circle cx="8" cy="8" r="5.5" /><path d="M8 7.2v3.6M8 5.2v.1" /></>,
};

export function Icon({ name, size = 16 }: { name: IconName; size?: number }) {
  return (
    <svg className="dyn-icon" width={size} height={size} viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
      {PATHS[name]}
    </svg>
  );
}

export function KV({ rows }: { rows: [string, ReactNode][] }) {
  return (
    <dl className="dyn-kv">
      {rows.map(([k, v]) => (
        <div key={k} className="dyn-kv-row"><dt>{k}</dt><dd>{v}</dd></div>
      ))}
    </dl>
  );
}

/** Keeps a numeric index inside 0..n-1 */
export function clamp(n: number, lo: number, hi: number) {
  return Math.max(lo, Math.min(hi, n));
}

export function shortPath(p: string, max = 64): string {
  if (p.length <= max) return p;
  return p.slice(0, 18) + "..." + p.slice(p.length - (max - 21));
}

export function hex(n: number, width = 8) {
  return "0x" + (n >>> 0).toString(16).toUpperCase().padStart(width, "0");
}
