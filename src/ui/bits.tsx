/** Small shared UI pieces. */
import { useEffect, type ReactNode } from "react";
import { trackMeta } from "../lib/tracks";
import { Icon } from "./Icon";

export function useTitle(title: string) {
  useEffect(() => {
    document.title = title ? `${title} | PREMA` : "PREMA by MIHx01";
  }, [title]);
}

export function ProgressRing({ percent, size = 28, stroke = 3, label }: { percent: number; size?: number; stroke?: number; label?: string }) {
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const p = Math.max(0, Math.min(100, percent));
  return (
    <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} className="ring" role="img" aria-label={label ?? `${p}% complete`}>
      <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="var(--surface-3)" strokeWidth={stroke} />
      {p > 0 ? (
        <circle
          cx={size / 2} cy={size / 2} r={r} fill="none" stroke="var(--accent)" strokeWidth={stroke}
          strokeDasharray={`${(c * p) / 100} ${c}`} strokeLinecap="round" transform={`rotate(-90 ${size / 2} ${size / 2})`}
        />
      ) : null}
    </svg>
  );
}

export function Bar({ percent, color = "var(--accent)", label }: { percent: number; color?: string; label: string }) {
  const p = Math.max(0, Math.min(100, percent));
  return (
    <div className="bar" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={p} aria-label={label}>
      <span className="bar-fill" style={{ width: `${p}%`, background: color }} />
    </div>
  );
}

export function TrackDot({ track }: { track: string }) {
  return <span className="track-dot" style={{ background: trackMeta(track).color }} aria-hidden="true" />;
}

export function TrackIcon({ track, size = 18 }: { track: string; size?: number }) {
  const m = trackMeta(track);
  return (
    <span className="track-icon" style={{ color: m.color }} aria-hidden="true">
      <Icon name={m.icon} size={size} />
    </span>
  );
}

export function PageHead({ title, lead, eyebrow, children }: { title: ReactNode; lead?: ReactNode; eyebrow?: ReactNode; children?: ReactNode }) {
  return (
    <header className="page-head">
      {eyebrow ? <div className="page-eyebrow">{eyebrow}</div> : null}
      <h1 tabIndex={-1} className="page-title">{title}</h1>
      {lead ? <p className="page-lead">{lead}</p> : null}
      {children}
    </header>
  );
}

export function Empty({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className="empty">
      <p className="empty-title">{title}</p>
      {children ? <div className="empty-body">{children}</div> : null}
    </div>
  );
}

export function Crumbs({ items }: { items: { label: string; href?: string }[] }) {
  return (
    <nav className="crumbs" aria-label="Breadcrumb">
      <ol>
        {items.map((it, i) => (
          <li key={i}>
            {it.href && i < items.length - 1 ? <a href={it.href}>{it.label}</a> : <span aria-current={i === items.length - 1 ? "page" : undefined}>{it.label}</span>}
          </li>
        ))}
      </ol>
    </nav>
  );
}

export function ExtLink({ href, children }: { href: string; children: ReactNode }) {
  if (!/^https?:\/\//i.test(href)) return <span>{children}</span>;
  return (
    <a href={href} target="_blank" rel="noopener noreferrer" className="ext">
      {children}
      <Icon name="external" size={13} className="ext-icon" />
      <span className="sr-only"> (opens a new tab)</span>
    </a>
  );
}

export function fmtDate(ts: number): string {
  if (!ts) return "";
  try { return new Date(ts).toLocaleDateString(undefined, { year: "numeric", month: "short", day: "numeric" }); } catch { return ""; }
}
