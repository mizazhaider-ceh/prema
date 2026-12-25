/** MIHx01's own small line icons (24 x 24 grid, drawn here, no icon set). */
import type { CSSProperties } from "react";

const P: Record<string, string> = {
  search: "M10.5 4a6.5 6.5 0 1 1 0 13 6.5 6.5 0 0 1 0-13Zm4.8 11.3L20 20",
  sun: "M12 8.5a3.5 3.5 0 1 1 0 7 3.5 3.5 0 0 1 0-7ZM12 3v2M12 19v2M3 12h2M19 12h2M5.6 5.6l1.4 1.4M17 17l1.4 1.4M5.6 18.4 7 17M17 7l1.4-1.4",
  moon: "M19 14.5A7.5 7.5 0 0 1 9.5 5a7.5 7.5 0 1 0 9.5 9.5Z",
  menu: "M4 7h16M4 12h16M4 17h16",
  close: "M6 6l12 12M18 6 6 18",
  "chev-right": "m10 6 6 6-6 6",
  "chev-left": "m14 6-6 6 6 6",
  "chev-down": "m6 10 6 6 6-6",
  check: "m5 12.5 4.5 4.5L19 7.5",
  bookmark: "M7 4h10v16l-5-3.5L7 20Z",
  copy: "M9 9h10v11H9ZM5 15V4h10",
  external: "M14 5h5v5M19 5l-8 8M17 14v5H5V7h5",
  clock: "M12 4a8 8 0 1 1 0 16 8 8 0 0 1 0-16Zm0 4v4.5l3 2",
  book: "M5 5.5C5 4.7 5.7 4 6.5 4H19v14H6.5C5.7 18 5 18.7 5 19.5ZM5 19.5c0 .8.7 1.5 1.5 1.5H19",
  lab: "M9.5 4h5M10.5 4v5.5L5.6 18a1.5 1.5 0 0 0 1.3 2.2h10.2a1.5 1.5 0 0 0 1.3-2.2l-4.9-8.5V4M8 14h8",
  tool: "M14.5 6.5a3.5 3.5 0 0 0 4.6 4.6L13 17.2a2.1 2.1 0 1 1-3-3l6.1-6.1a3.5 3.5 0 0 0-1.6-1.6ZM5 19l3-3",
  grid: "M4 4h7v7H4ZM13 4h7v7h-7ZM4 13h7v7H4ZM13 13h7v7h-7Z",
  target: "M12 4a8 8 0 1 1 0 16 8 8 0 0 1 0-16Zm0 4a4 4 0 1 1 0 8 4 4 0 0 1 0-8Zm0 3.2a.8.8 0 1 1 0 1.6.8.8 0 0 1 0-1.6Z",
  list: "M9 6h11M9 12h11M9 18h11M4.5 6h.01M4.5 12h.01M4.5 18h.01",
  chart: "M4 20h16M7 16v-5M12 16V7M17 16v-8",
  info: "M12 4a8 8 0 1 1 0 16 8 8 0 0 1 0-16Zm0 7v5M12 8h.01",
  "arrow-left": "M19 12H5M11 6l-6 6 6 6",
  "arrow-right": "M5 12h14M13 6l6 6-6 6",
  download: "M12 4v11M7 10.5l5 5 5-5M5 20h14",
  upload: "M12 16V5M7 9.5l5-5 5 5M5 20h14",
  trash: "M5 7h14M10 7V4.5h4V7M7 7l1 13h8l1-13",
  note: "M5 19l1-4L16 5l3 3L9 18ZM14 7l3 3",
  link: "M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1",
  keyboard: "M3 7h18v11H3ZM7 11h.01M11 11h.01M15 11h.01M8 14.5h8",
  play: "M8 5.5v13l10-6.5Z",
  layers: "M12 4 3 8.5l9 4.5 9-4.5ZM3 12.5l9 4.5 9-4.5M3 16.5 12 21l9-4.5",
  tip: "M9 18h6M10 21h4M12 3a6 6 0 0 0-3.5 10.9c.6.5 1 1.2 1 2.1h5c0-.9.4-1.6 1-2.1A6 6 0 0 0 12 3Z",
  warn: "M12 4 2.5 20h19ZM12 10v4.5M12 17.5h.01",
  mistake: "M12 4a8 8 0 1 1 0 16 8 8 0 0 1 0-16ZM9 9l6 6M15 9l-6 6",
  analyst: "M3 12s3.5-6 9-6 9 6 9 6-3.5 6-9 6-9-6-9-6Zm9-2.5a2.5 2.5 0 1 1 0 5 2.5 2.5 0 0 1 0-5Z",
  exam: "M7 4h10v16H7ZM10 8h4M10 12h4M10 16h2",
  deep: "M12 4v12M7 11l5 5 5-5M6 20h12",
  // track icons
  start: "M6 21V4M6 4h11l-2.5 4L17 12H6",
  memory: "M7 4h10v16H7ZM4 8h3M4 12h3M4 16h3M17 8h3M17 12h3M17 16h3M10 8h4v8h-4Z",
  windows: "M4 5h16v14H4ZM4 9h16M7 7h.01M9.5 7h.01",
  static: "M6 3h8l4 4v14H6ZM14 3v4h4M10.5 11a2.5 2.5 0 1 1 0 5 2.5 2.5 0 0 1 0-5Zm1.8 4.3L15 18",
  cpu: "M7 7h10v10H7ZM10 10h4v4h-4ZM10 3v4M14 3v4M10 17v4M14 17v4M3 10h4M3 14h4M17 10h4M17 14h4",
  graph: "M6 4h5v4H6ZM13 11h5v4h-5ZM6 16h5v4H6ZM8.5 8v8M11 6h4.5v5",
  pulse: "M3 12h4l2.5-6 4 12 2.5-6H21",
  bug: "M9 7.5V6a3 3 0 0 1 6 0v1.5M8 8h8v6a4 4 0 0 1-8 0ZM4 11h4M16 11h4M4 17l4-1.5M20 17l-4-1.5M5 6l3 2.5M19 6l-3 2.5M12 10v8",
  shield: "M12 3 5 6v6c0 4.5 3 7.5 7 9 4-1.5 7-4.5 7-9V6Zm-3 9 2 2 4-4",
};

export type IconName = keyof typeof P | string;

export function Icon({ name, size = 18, className, style, title }: { name: IconName; size?: number; className?: string; style?: CSSProperties; title?: string }) {
  const d = P[name] ?? P.info;
  return (
    <svg
      className={"icon" + (className ? " " + className : "")}
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.7}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden={title ? undefined : true}
      role={title ? "img" : undefined}
      style={style}
      focusable="false"
    >
      {title ? <title>{title}</title> : null}
      <path d={d} />
    </svg>
  );
}

/** The PREMA mark: a hex-dump cell grid with one selected byte. */
export function Mark({ size = 26 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" aria-hidden="true" focusable="false" className="mark">
      <rect x="1" y="1" width="30" height="30" rx="8" fill="var(--surface-2)" stroke="var(--border-strong)" />
      <rect x="7" y="7" width="8" height="8" rx="2" fill="var(--text-3)" opacity="0.55" />
      <rect x="17" y="7" width="8" height="8" rx="2" fill="var(--accent)" />
      <rect x="7" y="17" width="8" height="8" rx="2" fill="var(--text-3)" opacity="0.55" />
      <rect x="17" y="17" width="8" height="8" rx="2" fill="var(--text-3)" opacity="0.3" />
    </svg>
  );
}

export function Wordmark() {
  return (
    <span className="wordmark">
      <Mark />
      <span className="wordmark-text">
        PREMA<span className="wordmark-by">by MIHx01</span>
      </span>
    </span>
  );
}
