// Shared primitives for every MIHx01 diagram: frame, boxes, lanes, arrows, labels, cells, brackets,
// badges, legend, explanation panel and step controls. Colours come only from tokens (see diagrams.css).
import "./diagrams.css";
import {
  useCallback,
  useEffect,
  useId,
  useRef,
  useState,
  type KeyboardEvent,
  type ReactNode,
  type RefObject,
} from "react";
import { META } from "./meta";

export type Tone = "neutral" | "accent" | "teal" | "violet" | "amber" | "red" | "green" | "pink";
export type Pt = [number, number];

export const cx = (...parts: (string | false | null | undefined)[]) => parts.filter(Boolean).join(" ");

/** Width under which a diagram switches to its stacked layout. */
export const COMPACT_BREAKPOINT = 560;
/** Standard viewBox widths. Text is designed at >= 13 units so it stays readable. */
export const W = 720;
export const WC = 360;

/* ------------------------------------------------------------------ layout */

export interface Layout {
  ref: RefObject<HTMLElement>;
  compact: boolean;
}

/** Uses the `compact` prop when given, otherwise watches the figure width with a ResizeObserver. */
export function useLayout(compactProp?: boolean, breakpoint = COMPACT_BREAKPOINT): Layout {
  const ref = useRef<HTMLElement>(null);
  const [auto, setAuto] = useState(false);
  useEffect(() => {
    if (compactProp !== undefined) return;
    const el = ref.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver((entries) => {
      const w = entries[0]?.contentRect.width ?? 0;
      if (w > 0) setAuto(w < breakpoint);
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, [compactProp, breakpoint]);
  return { ref, compact: compactProp ?? auto };
}

/* ------------------------------------------------------------------ text helpers */

const CHAR_SANS = 0.55;
const CHAR_MONO = 0.6;

export function textWidth(text: string, size = 14, mono = false): number {
  return text.length * size * (mono ? CHAR_MONO : CHAR_SANS);
}

/** Greedy word wrap by estimated glyph width. Explicit "\n" forces a break. */
export function wrap(text: string, width: number, size = 14, mono = false): string[] {
  const per = Math.max(3, Math.floor(width / (size * (mono ? CHAR_MONO : CHAR_SANS))));
  const out: string[] = [];
  for (const para of text.split("\n")) {
    let line = "";
    for (const word of para.split(" ")) {
      if (!line) line = word;
      else if ((line + " " + word).length <= per) line += " " + word;
      else {
        out.push(line);
        line = word;
      }
    }
    out.push(line);
  }
  return out;
}

export interface TextProps {
  x: number;
  y: number;
  children: ReactNode;
  size?: number;
  anchor?: "start" | "middle" | "end";
  mono?: boolean;
  weight?: number;
  tone?: Tone;
  muted?: boolean;
  sub?: boolean;
  cls?: string;
}

/** A single line of text, vertically centred on y. */
export function Label({ x, y, children, size = 14, anchor = "start", mono, weight, tone, muted, sub, cls }: TextProps) {
  return (
    <text
      x={x}
      y={y + size * 0.36}
      fontSize={size}
      textAnchor={anchor}
      fontWeight={weight}
      className={cx(mono && "dg-mono", tone && "dg-tx", tone && `t-${tone}`, muted && "dg-muted", sub && "dg-sub", cls)}
    >
      {children}
    </text>
  );
}

/** Several lines centred around y. */
export function Lines({
  x,
  y,
  lines,
  size = 14,
  lh = 1.3,
  anchor = "middle",
  mono,
  weight,
  tone,
  muted,
  sub,
}: Omit<TextProps, "children"> & { lines: string[]; lh?: number }) {
  const step = size * lh;
  const top = y - ((lines.length - 1) * step) / 2;
  return (
    <>
      {lines.map((l, i) => (
        <Label key={i} x={x} y={top + i * step} size={size} anchor={anchor} mono={mono} weight={weight} tone={tone} muted={muted} sub={sub}>
          {l}
        </Label>
      ))}
    </>
  );
}

/* ------------------------------------------------------------------ boxes */

export interface BoxProps {
  x: number;
  y: number;
  w: number;
  h: number;
  tone?: Tone | "plain" | "ghost";
  title?: string;
  sub?: string;
  mono?: boolean;
  subMono?: boolean;
  titleSize?: number;
  subSize?: number;
  active?: boolean;
  dim?: boolean;
  solid?: boolean;
  dashed?: boolean;
  r?: number;
  align?: "middle" | "start";
  children?: ReactNode;
  cls?: string;
}

/** A labelled rectangle. Title and sub text are wrapped and centred. */
export function Box({
  x,
  y,
  w,
  h,
  tone = "neutral",
  title,
  sub,
  mono,
  subMono,
  titleSize = 14,
  subSize = 13,
  active,
  dim,
  solid,
  dashed,
  r = 8,
  align = "middle",
  children,
  cls,
}: BoxProps) {
  const pad = align === "start" ? 12 : 8;
  const tl = title ? wrap(title, w - pad * 2, titleSize, mono) : [];
  const sl = sub ? wrap(sub, w - pad * 2, subSize, subMono) : [];
  const tStep = titleSize * 1.25;
  const sStep = subSize * 1.3;
  const gap = tl.length && sl.length ? 4 : 0;
  const total = tl.length * tStep + sl.length * sStep + gap;
  let cy = y + h / 2 - total / 2;
  const tx = align === "start" ? x + pad : x + w / 2;
  return (
    <g className={cx("dg-box", `t-${tone}`, active && "is-active", dim && "is-dim", solid && "is-solid", dashed && "is-dashed", cls)}>
      <rect x={x} y={y} width={w} height={h} rx={r} />
      {tl.map((l, i) => {
        const yy = cy + tStep / 2 + i * tStep;
        return (
          <Label key={"t" + i} x={tx} y={yy} size={titleSize} anchor={align} mono={mono} weight={600}>
            {l}
          </Label>
        );
      })}
      {(() => {
        cy += tl.length * tStep + gap;
        return sl.map((l, i) => (
          <Label key={"s" + i} x={tx} y={cy + sStep / 2 + i * sStep} size={subSize} anchor={align} mono={subMono} sub>
            {l}
          </Label>
        ));
      })()}
      {children}
    </g>
  );
}

/** A container area with a title in its top left corner. */
export function Lane({
  x,
  y,
  w,
  h,
  title,
  tone,
  dashed,
  dim,
  size = 13,
  r = 12,
  right,
}: {
  x: number;
  y: number;
  w: number;
  h: number;
  title?: string;
  tone?: Tone;
  dashed?: boolean;
  dim?: boolean;
  size?: number;
  r?: number;
  right?: string;
}) {
  return (
    <g className={cx("dg-lane", tone && `t-${tone}`, dashed && "is-dashed", dim && "is-dim")}>
      <rect x={x} y={y} width={w} height={h} rx={r} />
      {title && (
        <Label x={x + 12} y={y + 16} size={size} weight={600} sub={!tone} tone={tone}>
          {title}
        </Label>
      )}
      {right && (
        <Label x={x + w - 12} y={y + 16} size={size} anchor="end" mono muted>
          {right}
        </Label>
      )}
    </g>
  );
}

/** A small value cell, mono by default: a byte, a dword, a register value. */
export function Cell({
  x,
  y,
  w,
  h,
  value,
  tone = "neutral",
  mono = true,
  size = 14,
  active,
  dim,
  solid,
  dashed,
  r = 4,
  weight,
}: {
  x: number;
  y: number;
  w: number;
  h: number;
  value: ReactNode;
  tone?: Tone;
  mono?: boolean;
  size?: number;
  active?: boolean;
  dim?: boolean;
  solid?: boolean;
  dashed?: boolean;
  r?: number;
  weight?: number;
}) {
  return (
    <g className={cx("dg-cell", `t-${tone}`, active && "is-active", dim && "is-dim", solid && "is-solid", dashed && "is-dashed")}>
      <rect x={x} y={y} width={w} height={h} rx={r} />
      <Label x={x + w / 2} y={y + h / 2} size={size} anchor="middle" mono={mono} weight={weight}>
        {value}
      </Label>
    </g>
  );
}

/** One row of a memory column: address gutter, value cell and an optional note. */
export function MemoryRow({
  x,
  y,
  addr,
  value,
  note,
  addrW = 96,
  cellW = 120,
  h = 32,
  tone = "neutral",
  active,
  dim,
  solid,
  dashed,
  noteTone,
  size = 14,
  noteMono,
}: {
  x: number;
  y: number;
  addr?: string;
  value: ReactNode;
  note?: string;
  addrW?: number;
  cellW?: number;
  h?: number;
  tone?: Tone;
  active?: boolean;
  dim?: boolean;
  solid?: boolean;
  dashed?: boolean;
  noteTone?: Tone;
  size?: number;
  noteMono?: boolean;
}) {
  return (
    <g className={cx(dim && "is-dim")}>
      {addr && (
        <Label x={x + addrW - 10} y={y + h / 2} size={13} anchor="end" mono muted>
          {addr}
        </Label>
      )}
      <Cell x={x + addrW} y={y} w={cellW} h={h} value={value} tone={tone} active={active} solid={solid} dashed={dashed} size={size} />
      {note && (
        <Label x={x + addrW + cellW + 12} y={y + h / 2} size={13} tone={noteTone} sub={!noteTone} mono={noteMono}>
          {note}
        </Label>
      )}
    </g>
  );
}

/* ------------------------------------------------------------------ arrows */

function roundedPath(pts: Pt[], radius: number): string {
  if (pts.length < 2) return "";
  let d = `M ${pts[0][0]} ${pts[0][1]}`;
  for (let i = 1; i < pts.length - 1; i++) {
    const [px, py] = pts[i - 1];
    const [x, y] = pts[i];
    const [nx, ny] = pts[i + 1];
    const l1 = Math.hypot(x - px, y - py);
    const l2 = Math.hypot(nx - x, ny - y);
    const r = Math.min(radius, l1 / 2, l2 / 2);
    const ax = x - ((x - px) / (l1 || 1)) * r;
    const ay = y - ((y - py) / (l1 || 1)) * r;
    const bx = x + ((nx - x) / (l2 || 1)) * r;
    const by = y + ((ny - y) / (l2 || 1)) * r;
    d += ` L ${ax} ${ay} Q ${x} ${y} ${bx} ${by}`;
  }
  const [lx, ly] = pts[pts.length - 1];
  d += ` L ${lx} ${ly}`;
  return d;
}

function head(tip: Pt, from: Pt, size: number): string {
  const ang = Math.atan2(tip[1] - from[1], tip[0] - from[0]);
  const a1 = ang + Math.PI - 0.42;
  const a2 = ang + Math.PI + 0.42;
  const p1: Pt = [tip[0] + Math.cos(a1) * size, tip[1] + Math.sin(a1) * size];
  const p2: Pt = [tip[0] + Math.cos(a2) * size, tip[1] + Math.sin(a2) * size];
  return `${tip[0]},${tip[1]} ${p1[0]},${p1[1]} ${p2[0]},${p2[1]}`;
}

/**
 * An orthogonal or straight arrow through `points`. The arrow head is drawn in the arrow's own
 * colour (currentColor of its tone), so it always matches the stroke.
 */
export function Arrow({
  points,
  tone = "neutral",
  dashed,
  active,
  dim,
  label,
  labelAt,
  labelPos,
  labelTone,
  start,
  end = true,
  radius = 10,
  size = 13,
  headSize = 9,
  mono,
}: {
  points: Pt[];
  tone?: Tone;
  dashed?: boolean;
  active?: boolean;
  dim?: boolean;
  label?: string;
  /** index of the segment that carries the label (default: middle) */
  labelAt?: number;
  /** explicit label position */
  labelPos?: Pt;
  labelTone?: Tone;
  start?: boolean;
  end?: boolean;
  radius?: number;
  size?: number;
  headSize?: number;
  mono?: boolean;
}) {
  const pts = points.map((p) => [...p] as Pt);
  const n = pts.length;
  // shorten line ends under the heads so the stroke does not poke through
  const trim = (a: Pt, b: Pt, by: number): Pt => {
    const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    return [b[0] - ((b[0] - a[0]) / l) * by, b[1] - ((b[1] - a[1]) / l) * by];
  };
  const line = pts.map((p) => [...p] as Pt);
  if (end) line[n - 1] = trim(pts[n - 2], pts[n - 1], headSize * 0.7);
  if (start) line[0] = trim(pts[1], pts[0], headSize * 0.7);
  let lp: Pt | null = labelPos ?? null;
  if (label && !lp) {
    const seg = labelAt ?? Math.floor((n - 1) / 2);
    const a = pts[seg];
    const b = pts[Math.min(seg + 1, n - 1)];
    lp = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
  }
  const lw = label ? textWidth(label, size, mono) + 10 : 0;
  return (
    <g className={cx("dg-arrow", `t-${tone}`, dashed && "is-dashed", active && "is-active", dim && "is-dim")}>
      <path d={roundedPath(line, radius)} />
      {end && <polygon points={head(pts[n - 1], pts[n - 2], headSize)} />}
      {start && <polygon points={head(pts[0], pts[1], headSize)} />}
      {label && lp && (
        <g>
          <rect className="dg-arrow-bg" x={lp[0] - lw / 2} y={lp[1] - size * 0.75} width={lw} height={size * 1.5} rx={4} />
          <Label x={lp[0]} y={lp[1]} size={size} anchor="middle" tone={labelTone ?? tone} mono={mono}>
            {label}
          </Label>
        </g>
      )}
    </g>
  );
}

/** A vertical bracket with a label beside it. */
export function Bracket({
  x,
  y1,
  y2,
  side = "right",
  label,
  tone = "neutral",
  size = 13,
  width = 8,
  lines,
}: {
  x: number;
  y1: number;
  y2: number;
  side?: "left" | "right";
  label?: string;
  tone?: Tone;
  size?: number;
  width?: number;
  lines?: string[];
}) {
  const s = side === "right" ? 1 : -1;
  const d = `M ${x} ${y1} L ${x + s * width} ${y1} L ${x + s * width} ${y2} L ${x} ${y2}`;
  const ls = lines ?? (label ? [label] : []);
  return (
    <g className={cx(`t-${tone}`)}>
      <path className="dg-bracket" d={d} />
      {ls.length > 0 && (
        <Lines x={x + s * (width + 8)} y={(y1 + y2) / 2} lines={ls} size={size} anchor={side === "right" ? "start" : "end"} tone={tone === "neutral" ? undefined : tone} sub={tone === "neutral"} />
      )}
    </g>
  );
}

/** A pill shaped tag. */
export function Badge({
  x,
  y,
  text,
  tone = "neutral",
  anchor = "start",
  size = 13,
  mono,
}: {
  x: number;
  y: number;
  text: string;
  tone?: Tone;
  anchor?: "start" | "middle" | "end";
  size?: number;
  mono?: boolean;
}) {
  const w = textWidth(text, size, mono) + 16;
  const h = size + 10;
  const left = anchor === "start" ? x : anchor === "middle" ? x - w / 2 : x - w;
  return (
    <g className={cx("dg-badge", `t-${tone}`)}>
      <rect className="dg-label-bg" x={left} y={y - h / 2} width={w} height={h} rx={h / 2} />
      <rect x={left} y={y - h / 2} width={w} height={h} rx={h / 2} />
      <Label x={left + w / 2} y={y} size={size} anchor="middle" mono={mono} tone={tone === "neutral" ? undefined : tone}>
        {text}
      </Label>
    </g>
  );
}

/** A red X, for links that are blocked. */
export function Cross({ x, y, s = 7 }: { x: number; y: number; s?: number }) {
  return (
    <g>
      <line className="dg-cross" x1={x - s} y1={y - s} x2={x + s} y2={y + s} />
      <line className="dg-cross" x1={x - s} y1={y + s} x2={x + s} y2={y - s} />
    </g>
  );
}

/** A group that moves with a CSS transform transition (instant when reduced motion is on). */
export function Move({ dx = 0, dy = 0, children }: { dx?: number; dy?: number; children: ReactNode }) {
  return (
    <g className="dg-move" style={{ transform: `translate(${dx}px, ${dy}px)` }}>
      {children}
    </g>
  );
}

/* ------------------------------------------------------------------ legend */

export interface LegendItem {
  tone: Tone;
  label: string;
  line?: boolean;
  dashed?: boolean;
}

export function Legend({ items }: { items: LegendItem[] }) {
  return (
    <div className="dg-legend">
      {items.map((it) => (
        <span key={it.label} className={cx("dg-legend-item", `t-${it.tone}`)}>
          <span className={cx("dg-swatch", it.line && "is-line", it.dashed && "is-dashed")} aria-hidden="true" />
          <span className="dg-legend-text">{it.label}</span>
        </span>
      ))}
    </div>
  );
}

/* ------------------------------------------------------------------ frame */

export function Frame({
  id,
  layout,
  w,
  h,
  interactive,
  top,
  panel,
  controls,
  legend,
  children,
}: {
  id: string;
  layout: Layout;
  w: number;
  h: number;
  interactive?: boolean;
  top?: ReactNode;
  panel?: ReactNode;
  controls?: ReactNode;
  legend?: LegendItem[];
  children: ReactNode;
}) {
  const uid = useId().replace(/:/g, "");
  const meta = META[id];
  const tid = `dg-${uid}-t`;
  const did = `dg-${uid}-d`;
  return (
    <figure ref={layout.ref as RefObject<HTMLElement & HTMLDivElement>} className={cx("dg", layout.compact && "dg--compact")} data-diagram={id} role={interactive ? "group" : undefined} aria-labelledby={interactive ? tid : undefined}>
      {top && <div className="dg-top">{top}</div>}
      <svg
        className="dg-svg"
        viewBox={`0 0 ${w} ${h}`}
        style={{ maxWidth: `${Math.round(w * 1.2)}px` }}
        role={interactive ? "group" : "img"}
        aria-labelledby={`${tid} ${did}`}
        xmlns="http://www.w3.org/2000/svg"
      >
        <title id={tid}>{meta?.title ?? id}</title>
        <desc id={did}>{meta?.alt ?? ""}</desc>
        {children}
      </svg>
      {legend && <Legend items={legend} />}
      {panel}
      {controls}
      <figcaption className="dg-cap">{meta?.caption ?? meta?.title ?? id}</figcaption>
    </figure>
  );
}

/* ------------------------------------------------------------------ explore (hover, focus, click) */

export interface Explorer {
  active: string | null;
  pinned: string | null;
  hover: (id: string | null) => void;
  pin: (id: string) => void;
}

export function useExplore(initial: string | null = null): Explorer {
  const [hov, setHov] = useState<string | null>(null);
  const [pinned, setPinned] = useState<string | null>(initial);
  return { active: hov ?? pinned, pinned, hover: setHov, pin: setPinned };
}

/** A focusable, clickable part of a diagram. Hover or focus previews it, click or Enter/Space selects it. */
export function Hot({
  id,
  ex,
  label,
  ring,
  children,
}: {
  id: string;
  ex: Explorer;
  label: string;
  ring?: { x: number; y: number; w: number; h: number; r?: number };
  children: ReactNode;
}) {
  const onKey = (e: KeyboardEvent<SVGGElement>) => {
    if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      ex.pin(id);
    }
  };
  return (
    <g
      className={cx("dg-hot", ex.active === id && "is-on")}
      tabIndex={0}
      role="button"
      aria-label={label}
      aria-pressed={ex.pinned === id}
      onMouseEnter={() => ex.hover(id)}
      onMouseLeave={() => ex.hover(null)}
      onFocus={() => ex.hover(id)}
      onBlur={() => ex.hover(null)}
      onClick={() => ex.pin(id)}
      onKeyDown={onKey}
    >
      {children}
      {ring && <rect className="dg-ring" x={ring.x - 4} y={ring.y - 4} width={ring.w + 8} height={ring.h + 8} rx={ring.r ?? 10} />}
    </g>
  );
}

export function Explain({ title, children, hint }: { title: ReactNode; children: ReactNode; hint?: string }) {
  return (
    <div className="dg-explain" aria-live="polite">
      <p className="dg-explain-title">{title}</p>
      <div>{children}</div>
      {hint && <div className="dg-hint">{hint}</div>}
    </div>
  );
}

/** Explanation panel for an explorer: looks the active id up in a table of texts. */
export function ExplorePanel({
  ex,
  items,
  hint = "Hover, tap or focus a part with Tab, then press Enter to keep it selected.",
}: {
  ex: Explorer;
  items: Record<string, { title: string; body: ReactNode }>;
  hint?: string;
}) {
  const it = (ex.active && items[ex.active]) || null;
  return (
    <Explain title={it ? it.title : "Explore the diagram"} hint={hint}>
      {it ? it.body : "Select a part to see what it is."}
    </Explain>
  );
}

/* ------------------------------------------------------------------ steps */

export interface Steps {
  i: number;
  n: number;
  next: () => void;
  back: () => void;
  reset: () => void;
  set: (i: number) => void;
}

export function useSteps(n: number, start = 0): Steps {
  const [i, setI] = useState(start);
  const next = useCallback(() => setI((v) => Math.min(n - 1, v + 1)), [n]);
  const back = useCallback(() => setI((v) => Math.max(0, v - 1)), []);
  const reset = useCallback(() => setI(0), []);
  const set = useCallback((v: number) => setI(Math.max(0, Math.min(n - 1, v))), [n]);
  // keep the index valid when the number of steps changes (for example a new scenario)
  useEffect(() => {
    if (i > n - 1) setI(n - 1);
  }, [i, n]);
  return { i: Math.min(i, n - 1), n, next, back, reset, set };
}

/** Back, Next and Reset buttons, progress dots and the live step text. Arrow keys also step. */
export function StepControls({ s, title, children }: { s: Steps; title?: ReactNode; children: ReactNode }) {
  const onKey = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.key === "ArrowRight") {
      e.preventDefault();
      s.next();
    } else if (e.key === "ArrowLeft") {
      e.preventDefault();
      s.back();
    }
  };
  const atStart = s.i === 0;
  const atEnd = s.i === s.n - 1;
  return (
    <div className="dg-steps" onKeyDown={onKey}>
      <div className="dg-step-text" aria-live="polite">
        <span className="dg-step-n">
          Step {s.i + 1} of {s.n}
        </span>
        {title && <span className="dg-step-title">{title}</span>}
        <span>{children}</span>
      </div>
      <div className="dg-step-bar">
        <div className="btn-group">
          <button type="button" className="btn btn-sm" aria-disabled={atStart} onClick={() => !atStart && s.back()}>
            Back
          </button>
          <button type="button" className="btn btn-sm btn-primary" aria-disabled={atEnd} onClick={() => !atEnd && s.next()}>
            Next
          </button>
          <button type="button" className="btn btn-sm btn-ghost" aria-disabled={atStart} onClick={() => !atStart && s.reset()}>
            Reset
          </button>
        </div>
        <div className="dg-dots" aria-hidden="true">
          {Array.from({ length: s.n }, (_, k) => (
            <span key={k} className={cx("dg-dot", k < s.i && "is-done", k === s.i && "is-on")} />
          ))}
        </div>
      </div>
    </div>
  );
}

/** A row of toggle buttons (one choice). */
export function Segmented<T extends string>({
  label,
  options,
  value,
  onChange,
}: {
  label: string;
  options: { value: T; label: string }[];
  value: T;
  onChange: (v: T) => void;
}) {
  return (
    <>
      <span className="dg-top-label">{label}</span>
      <div className="segmented" role="group" aria-label={label}>
        {options.map((o) => (
          <button key={o.value} type="button" aria-pressed={o.value === value} onClick={() => onChange(o.value)}>
            {o.label}
          </button>
        ))}
      </div>
    </>
  );
}

/* ------------------------------------------------------------------ small utilities */

/** Hex with 0x and zero padding: hx(0x401000, 8) = "0x00401000". */
export const hx = (v: number, digits = 8, prefix = true) => (prefix ? "0x" : "") + (v >>> 0).toString(16).toUpperCase().padStart(digits, "0");

/** Little-endian bytes of a 32-bit value: le(0x12345678) = "78 56 34 12". */
export const le = (v: number) =>
  [0, 1, 2, 3].map((k) => ((v >>> (k * 8)) & 0xff).toString(16).toUpperCase().padStart(2, "0")).join(" ");

/** Positions for n items in rows of `cols`, optional snake order (each second row right to left). */
export function gridPositions(n: number, cols: number, x0: number, y0: number, w: number, h: number, gx: number, gy: number, snake = false) {
  return Array.from({ length: n }, (_, i) => {
    const row = Math.floor(i / cols);
    let col = i % cols;
    if (snake && row % 2 === 1) col = cols - 1 - col;
    return { x: x0 + col * (w + gx), y: y0 + row * (h + gy), row, col };
  });
}
