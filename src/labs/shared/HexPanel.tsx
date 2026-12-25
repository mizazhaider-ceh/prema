// A hex view (the shared virtualised HexView of the static widgets) with a byte inspector.
// Used by labs that bring their own buffer: a training data file, or an editable copy of a sample.
import { useRef, useState, type ReactNode } from "react";
import { HexView, type HexViewHandle, type Highlight } from "../../widgets/static/shared/HexView";
import { hexN } from "./check";

export interface HexPanelProps {
  data: Uint8Array;
  title: string;
  sub: string;
  label: string;
  /** "Training file" or "Simulated" tag */
  tag?: string;
  rows?: number;
  highlights?: Highlight[];
  changed?: Set<number>;
  onEdit?: (offset: number, value: number) => void;
  /** extra controls next to Go to */
  tools?: ReactNode;
  foot?: ReactNode;
  onSelect?: (offset: number) => void;
}

const printable = (b: number) => (b >= 0x20 && b <= 0x7e ? String.fromCharCode(b) : ".");

export function HexPanel(props: HexPanelProps) {
  const { data } = props;
  const [sel, setSel] = useState({ anchor: 0, focus: 0 });
  const [go, setGo] = useState("");
  const [goErr, setGoErr] = useState("");
  const ref = useRef<HexViewHandle>(null);
  const o = Math.min(sel.focus, Math.max(0, data.length - 1));
  const lo = Math.min(sel.anchor, sel.focus);
  const hi = Math.max(sel.anchor, sel.focus);
  const u16 = o + 1 < data.length ? data[o] | (data[o + 1] << 8) : null;
  const u32 = o + 3 < data.length ? (data[o] | (data[o + 1] << 8) | (data[o + 2] << 16) | (data[o + 3] << 24)) >>> 0 : null;
  const selText = Array.from(data.slice(lo, Math.min(hi + 1, lo + 64)), printable).join("");

  const jump = () => {
    const t = go.trim().toLowerCase().replace(/^0x/, "").replace(/h$/, "");
    if (!/^[0-9a-f]+$/.test(t)) {
      setGoErr("Type a hex offset, for example 0x80.");
      return;
    }
    const n = parseInt(t, 16);
    if (n >= data.length) {
      setGoErr(`The file is only ${hexN(data.length)} bytes long.`);
      return;
    }
    setGoErr("");
    setSel({ anchor: n, focus: n });
    props.onSelect?.(n);
    ref.current?.scrollToOffset(n, "center");
  };

  return (
    <section className="widget lab-panel" aria-label={props.title}>
      <header className="widget-head">
        <div>
          <h3 className="widget-title">{props.title}</h3>
          <span className="widget-sub">{props.sub}</span>
        </div>
        {props.tag ? <span className="sim-label">{props.tag}</span> : null}
      </header>
      <div className="widget-body stack">
        <form
          className="row"
          onSubmit={(e) => {
            e.preventDefault();
            jump();
          }}
        >
          <label className="label sr-only" htmlFor={`go-${props.label}`}>
            Go to offset
          </label>
          <input id={`go-${props.label}`} className="input mono" style={{ maxWidth: 160 }} placeholder="Go to 0x..." value={go} onChange={(e) => setGo(e.target.value)} />
          <button type="submit" className="btn btn-sm">
            Go to
          </button>
          {props.tools}
          {goErr ? <span className="muted" role="alert">{goErr}</span> : null}
        </form>
        <div className="lab-split2">
          <div className="lab-hexwrap">
            <HexView
              ref={ref}
              data={data}
              anchor={sel.anchor}
              focus={sel.focus}
              onSelect={(a, f) => {
                setSel({ anchor: a, focus: f });
                props.onSelect?.(f);
              }}
              highlights={props.highlights}
              changed={props.changed}
              rows={props.rows ?? 12}
              label={props.label}
              onEdit={props.onEdit}
            />
          </div>
          <dl className="lab-kv" aria-live="polite">
            <dt>Offset</dt>
            <dd>
              {hexN(o)} ({o})
            </dd>
            <dt>Byte</dt>
            <dd>
              {data.length ? `${hexN(data[o], 2)} = ${data[o]} = '${printable(data[o])}'` : "none"}
            </dd>
            <dt>16-bit LE</dt>
            <dd>{u16 === null ? "past the end" : `${hexN(u16, 4)} = ${u16}`}</dd>
            <dt>32-bit LE</dt>
            <dd>{u32 === null ? "past the end" : `${hexN(u32, 8)} = ${u32}`}</dd>
            <dt>Selected</dt>
            <dd>
              {hi - lo + 1} byte{hi === lo ? "" : "s"}: "{selText}"
            </dd>
          </dl>
        </div>
      </div>
      {props.foot ? <footer className="widget-foot">{props.foot}</footer> : null}
    </section>
  );
}
