/** Small UI building blocks shared by the static-analysis widgets. */
import { useEffect, useId, useRef, useState, type KeyboardEvent, type ReactNode, type RefObject } from 'react';
import { SAMPLES } from '../../../samples/samples';
import { readUserFile, sampleKey, useUserFiles, MAX_FILE_BYTES } from './sources';
import type { Severity } from '../../../engine/pe';
import { copyText } from './format';
import '../static.css';

// ---------------------------------------------------------------- shell
export function WidgetShell(props: {
  title: string;
  sub?: ReactNode;
  controls?: ReactNode;
  children: ReactNode;
  foot?: ReactNode;
  className?: string;
}) {
  const id = useId();
  return (
    <section className={`widget sw ${props.className ?? ''}`} aria-labelledby={id}>
      <header className="widget-head">
        <div className="sw-headtext">
          <h3 className="widget-title" id={id}>{props.title}</h3>
          {props.sub && <div className="widget-sub">{props.sub}</div>}
        </div>
        {props.controls && <div className="sw-controls">{props.controls}</div>}
      </header>
      <div className="widget-body">{props.children}</div>
      {props.foot && <footer className="widget-foot">{props.foot}</footer>}
    </section>
  );
}

// ---------------------------------------------------------------- sample picker
export function SamplePicker(props: {
  value: string;
  onChange: (key: string) => void;
  label?: string;
  allowUser?: boolean;
  /** limit the sample list (for example only PE files) */
  samples?: string[];
}) {
  const id = useId();
  const files = useUserFiles();
  const input = useRef<HTMLInputElement>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const list = props.samples ? SAMPLES.filter((s) => props.samples!.includes(s.name)) : SAMPLES;
  const allowUser = props.allowUser ?? true;

  const open = async (f: File | undefined) => {
    if (!f) return;
    setError(null);
    setBusy(true);
    try {
      const uf = await readUserFile(f);
      props.onChange(`user:${uf.id}`);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
      if (input.current) input.current.value = '';
    }
  };

  return (
    <div className="sw-picker">
      <label className="sr-only" htmlFor={id}>{props.label ?? 'File to analyse'}</label>
      <select id={id} className="select sw-select" value={props.value} onChange={(e) => props.onChange(e.target.value)}>
        <optgroup label="Training samples">
          {list.map((s) => (
            <option key={s.name} value={sampleKey(s.name)}>{s.name}</option>
          ))}
        </optgroup>
        {allowUser && files.length > 0 && (
          <optgroup label="Your files (this page only)">
            {files.map((f) => (
              <option key={f.id} value={`user:${f.id}`}>{f.name}</option>
            ))}
          </optgroup>
        )}
      </select>
      {allowUser && (
        <>
          <button type="button" className="btn btn-sm" onClick={() => input.current?.click()} disabled={busy}>
            {busy ? 'Reading…' : 'Open your own file'}
          </button>
          <input
            ref={input}
            type="file"
            className="sr-only"
            tabIndex={-1}
            aria-hidden="true"
            onChange={(e) => open(e.target.files?.[0])}
          />
        </>
      )}
      {error && <p className="sw-error" role="alert">{error}</p>}
    </div>
  );
}

export const LOCAL_NOTE = `Files you open stay in this browser tab. Nothing is uploaded or run. Limit ${MAX_FILE_BYTES / 1048576} MB.`;

// ---------------------------------------------------------------- tabs
export function Tabs<T extends string>(props: {
  tabs: { id: T; label: ReactNode }[];
  value: T;
  onChange: (v: T) => void;
  label: string;
}) {
  const refs = useRef<(HTMLButtonElement | null)[]>([]);
  const onKey = (e: KeyboardEvent, i: number) => {
    const n = props.tabs.length;
    let j = -1;
    if (e.key === 'ArrowRight') j = (i + 1) % n;
    else if (e.key === 'ArrowLeft') j = (i - 1 + n) % n;
    else if (e.key === 'Home') j = 0;
    else if (e.key === 'End') j = n - 1;
    if (j >= 0) {
      e.preventDefault();
      props.onChange(props.tabs[j].id);
      refs.current[j]?.focus();
    }
  };
  return (
    <div className="tabs sw-tabs" role="tablist" aria-label={props.label}>
      {props.tabs.map((t, i) => (
        <button
          key={t.id}
          ref={(el) => { refs.current[i] = el; }}
          type="button"
          role="tab"
          className="tab"
          aria-selected={props.value === t.id}
          tabIndex={props.value === t.id ? 0 : -1}
          onClick={() => props.onChange(t.id)}
          onKeyDown={(e) => onKey(e, i)}
        >
          {t.label}
        </button>
      ))}
    </div>
  );
}

// ---------------------------------------------------------------- segmented
export function Segmented<T extends string | number>(props: {
  options: { value: T; label: ReactNode }[];
  value: T;
  onChange: (v: T) => void;
  label: string;
}) {
  return (
    <div className="segmented" role="group" aria-label={props.label}>
      {props.options.map((o) => (
        <button key={String(o.value)} type="button" aria-pressed={props.value === o.value} onClick={() => props.onChange(o.value)}>
          {o.label}
        </button>
      ))}
    </div>
  );
}

// ---------------------------------------------------------------- severity
const SEV_CLASS: Record<Severity, string> = { info: 'badge', low: 'badge badge-accent', medium: 'badge badge-amber', high: 'badge badge-red' };
export function SeverityBadge({ s }: { s: Severity }) {
  return <span className={SEV_CLASS[s]}>{s}</span>;
}

// ---------------------------------------------------------------- flag grid
export interface FlagDef {
  bit: number;
  name: string;
  meaning?: string;
}

/** Read-only checkbox view of a flags value: every known bit, ticked when set. */
export function FlagGrid(props: { value: number; flags: FlagDef[]; label: string; bits?: number }) {
  const bits = props.bits ?? 16;
  const known = props.flags.reduce((m, f) => (m | f.bit) >>> 0, 0);
  const unknown = (props.value & ~known) >>> 0;
  return (
    <fieldset className="sw-flaggrid">
      <legend>
        {props.label} = <span className="mono">0x{(props.value >>> 0).toString(16).toUpperCase().padStart(bits / 4, '0')}</span>
      </legend>
      <ul>
        {props.flags.map((f) => {
          const on = ((props.value >>> 0) & f.bit) !== 0;
          return (
            <li key={f.bit} className={on ? 'on' : ''}>
              <span className="sw-flagbox" aria-hidden="true">{on ? '✓' : ''}</span>
              <span className="mono sw-flagbit">0x{f.bit.toString(16).toUpperCase().padStart(bits / 4, '0')}</span>
              <span className="sw-flagname">
                <span className="mono">{f.name}</span>
                <span className="sr-only">{on ? ' is set' : ' is clear'}</span>
                {f.meaning && <span className="muted"> {f.meaning}</span>}
              </span>
            </li>
          );
        })}
      </ul>
      {unknown !== 0 && <p className="note note-warn">Bits not in the table are also set: 0x{unknown.toString(16).toUpperCase()}.</p>}
    </fieldset>
  );
}

// ---------------------------------------------------------------- copy button
export function CopyButton(props: { text: string | (() => string); label?: string; className?: string }) {
  const [state, setState] = useState<'idle' | 'ok' | 'fail'>('idle');
  return (
    <button
      type="button"
      className={props.className ?? 'btn btn-sm'}
      onClick={async () => {
        const ok = await copyText(typeof props.text === 'function' ? props.text() : props.text);
        setState(ok ? 'ok' : 'fail');
        setTimeout(() => setState('idle'), 1500);
      }}
    >
      {state === 'ok' ? 'Copied' : state === 'fail' ? 'Copy blocked' : props.label ?? 'Copy'}
      <span className="sr-only" aria-live="polite">{state === 'ok' ? 'Copied to clipboard' : ''}</span>
    </button>
  );
}

export function Stat(props: { label: string; value: ReactNode; mono?: boolean; title?: string }) {
  return (
    <div className="sw-stat" title={props.title}>
      <div className="sw-stat-label">{props.label}</div>
      <div className={`sw-stat-value${props.mono ? ' mono' : ''}`}>{props.value}</div>
    </div>
  );
}

// ---------------------------------------------------------------- icons (drawn here, no icon set)
export function Icon({ name, size = 14 }: { name: 'chevron' | 'info' | 'file' | 'alert' | 'lock'; size?: number }) {
  const p = { width: size, height: size, viewBox: '0 0 16 16', fill: 'none', stroke: 'currentColor', strokeWidth: 1.5, strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const, 'aria-hidden': true };
  switch (name) {
    case 'chevron': return <svg {...p}><path d="M6 3.5 10.5 8 6 12.5" /></svg>;
    case 'info': return <svg {...p}><circle cx="8" cy="8" r="6.25" /><path d="M8 7.25v4M8 4.9v.1" /></svg>;
    case 'alert': return <svg {...p}><path d="M8 1.9 14.6 13.6H1.4Z" /><path d="M8 6.4v3.4M8 11.6v.1" /></svg>;
    case 'lock': return <svg {...p}><rect x="3" y="7" width="10" height="7" rx="1.5" /><path d="M5.25 7V5.1a2.75 2.75 0 0 1 5.5 0V7" /></svg>;
    case 'file': return <svg {...p} width={size * 2} height={size * 2}><path d="M4 1.75h5.25L12.5 5v9.25H4Z" /><path d="M9 1.75V5.25h3.5" /><path d="M6.25 9.5h4M6.25 11.75h4" /></svg>;
  }
}

// ---------------------------------------------------------------- element width (charts draw in real pixels)
/** Width of an element in CSS pixels, so SVG charts can use a 1:1 viewBox and keep text readable on phones. */
export function useElementWidth(ref: RefObject<HTMLElement>, fallback = 720, min = 280): number {
  const [w, setW] = useState(fallback);
  useEffect(() => {
    const el = ref.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver((es) => {
      const cw = Math.round(es[0]?.contentRect.width ?? 0);
      if (cw > 0) setW(Math.max(min, cw));
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, [ref, min]);
  return w;
}
