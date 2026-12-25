/**
 * Virtualised hex + ASCII view. Only the visible rows are rendered, so 64 MB files scroll
 * smoothly. Click or drag to select, Shift extends, arrow keys move. Optional structure
 * overlay (regions), highlights (search hits, a field) and an edit-a-copy mode.
 */
import { memo, useCallback, useEffect, useImperativeHandle, useMemo, useRef, useState, forwardRef, type KeyboardEvent, type MouseEvent } from 'react';
import { regionAt, regionClass, type Region } from './regions';
import { b2, clamp, hxl } from './format';

export interface Highlight {
  start: number;
  /** exclusive */
  end: number;
  cls: string;
}

export interface HexViewHandle {
  scrollToOffset: (offset: number, align?: 'start' | 'center') => void;
  focus: () => void;
}

export interface HexViewProps {
  data: Uint8Array;
  /** Show every byte XORed with this key (view only). */
  xorKey?: number;
  anchor: number;
  focus: number;
  onSelect?: (anchor: number, focus: number) => void;
  regions?: Region[] | null;
  highlights?: Highlight[];
  /** sorted start offsets of search hits, each `hitLen` bytes long */
  hits?: number[];
  hitLen?: number;
  /** offsets changed in edit mode */
  changed?: Set<number>;
  rows?: number;
  bytesPerRow?: number;
  /** first and last (exclusive) offsets to show; default the whole buffer */
  viewStart?: number;
  viewEnd?: number;
  label: string;
  /** Edit mode: typed hex digits overwrite bytes (in a copy owned by the parent). */
  onEdit?: (offset: number, value: number) => void;
  /** Shown when the buffer is empty. */
  empty?: string;
}

const ROW_H = 22;

/** true when offset o lies inside any hit (hits sorted, all of length len) */
function inHit(hits: number[] | undefined, len: number, o: number): boolean {
  if (!hits || !hits.length || len <= 0) return false;
  let lo = 0;
  let hi = hits.length - 1;
  let best = -1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (hits[mid] <= o) { best = mid; lo = mid + 1; } else hi = mid - 1;
  }
  for (let k = best; k >= 0 && hits[k] > o - len; k--) if (o < hits[k] + len) return true;
  return false;
}
const MAX_SCROLL_PX = 6_000_000;

function hlAt(hls: Highlight[] | undefined, o: number): string {
  if (!hls || !hls.length) return '';
  let cls = '';
  for (const h of hls) if (o >= h.start && o < h.end) cls += ' ' + h.cls;
  return cls;
}

export const HexView = memo(forwardRef<HexViewHandle, HexViewProps>(function HexView(props, ref) {
  const {
    data, anchor, focus, onSelect, regions, highlights, changed, label, onEdit,
  } = props;
  const xk = (props.xorKey ?? 0) & 0xff;
  const viewStart = props.viewStart ?? 0;
  const viewEnd = Math.min(props.viewEnd ?? data.length, data.length);
  const wrap = useRef<HTMLDivElement>(null);
  const scroller = useRef<HTMLDivElement>(null);
  const [autoWidth, setAutoWidth] = useState(16);
  const width = props.bytesPerRow ?? autoWidth;
  const firstRowOffset = viewStart - (viewStart % width);
  const totalRows = Math.max(1, Math.ceil((viewEnd - firstRowOffset) / width));
  const visRows = Math.min(props.rows ?? 16, totalRows);
  const fullH = totalRows * ROW_H;
  const scaled = fullH > MAX_SCROLL_PX;
  const scrollH = scaled ? MAX_SCROLL_PX : fullH;
  const viewH = visRows * ROW_H;
  const [scrollTop, setScrollTop] = useState(0);
  const nibble = useRef<{ offset: number; second: boolean } | null>(null);
  const dragging = useRef(false);

  // narrow containers get 8 bytes per row
  useEffect(() => {
    if (props.bytesPerRow || !wrap.current || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver((es) => {
      const w = es[0]?.contentRect.width ?? 800;
      setAutoWidth(w < 540 ? 8 : 16);
    });
    ro.observe(wrap.current);
    return () => ro.disconnect();
  }, [props.bytesPerRow]);

  const firstRow = scaled
    ? Math.floor((scrollTop / Math.max(1, scrollH - viewH)) * Math.max(0, totalRows - visRows))
    : Math.floor(scrollTop / ROW_H);
  const blockTop = scaled ? scrollTop : firstRow * ROW_H;
  const renderRows = Math.min(totalRows - firstRow, visRows + (scaled ? 0 : 2));

  const rowTop = useCallback(
    (row: number) => (scaled ? (row / Math.max(1, totalRows - visRows)) * (scrollH - viewH) : row * ROW_H),
    [scaled, totalRows, visRows, scrollH, viewH],
  );

  const scrollToOffset = useCallback(
    (offset: number, align: 'start' | 'center' = 'center') => {
      const el = scroller.current;
      if (!el) return;
      const row = Math.floor((clamp(offset, viewStart, Math.max(viewStart, viewEnd - 1)) - firstRowOffset) / width);
      const target = clamp(align === 'center' ? row - Math.floor(visRows / 2) : row, 0, Math.max(0, totalRows - visRows));
      const top = rowTop(target);
      el.scrollTop = top;
      setScrollTop(top);
    },
    [viewStart, viewEnd, firstRowOffset, width, visRows, totalRows, rowTop],
  );

  useImperativeHandle(ref, () => ({ scrollToOffset, focus: () => scroller.current?.focus() }), [scrollToOffset]);

  const ensureVisible = useCallback(
    (offset: number) => {
      const row = Math.floor((offset - firstRowOffset) / width);
      if (row < firstRow || row >= firstRow + visRows) {
        const target = clamp(row < firstRow ? row : row - visRows + 1, 0, Math.max(0, totalRows - visRows));
        const top = rowTop(target);
        if (scroller.current) scroller.current.scrollTop = top;
        setScrollTop(top);
      }
    },
    [firstRowOffset, width, firstRow, visRows, totalRows, rowTop],
  );

  const lo = Math.min(anchor, focus);
  const hi = Math.max(anchor, focus);

  const offsetFromEvent = (e: MouseEvent): number | null => {
    const t = (e.target as HTMLElement).closest('[data-o]') as HTMLElement | null;
    if (!t) return null;
    return Number(t.dataset.o);
  };

  const onMouseDown = (e: MouseEvent) => {
    const o = offsetFromEvent(e);
    if (o === null || !onSelect) return;
    e.preventDefault();
    scroller.current?.focus();
    nibble.current = null;
    dragging.current = true;
    if (e.shiftKey) onSelect(anchor, o);
    else onSelect(o, o);
  };
  const onMouseOver = (e: MouseEvent) => {
    if (!dragging.current || !(e.buttons & 1) || !onSelect) return;
    const o = offsetFromEvent(e);
    if (o !== null && o !== focus) onSelect(anchor, o);
  };
  useEffect(() => {
    const up = () => { dragging.current = false; };
    window.addEventListener('mouseup', up);
    return () => window.removeEventListener('mouseup', up);
  }, []);

  const onKeyDown = (e: KeyboardEvent) => {
    if (!onSelect || viewEnd <= viewStart) return;
    const last = viewEnd - 1;
    let next: number | null = null;
    const pageBytes = visRows * width;
    switch (e.key) {
      case 'ArrowRight': next = focus + 1; break;
      case 'ArrowLeft': next = focus - 1; break;
      case 'ArrowDown': next = focus + width; break;
      case 'ArrowUp': next = focus - width; break;
      case 'PageDown': next = focus + pageBytes; break;
      case 'PageUp': next = focus - pageBytes; break;
      case 'Home': next = e.ctrlKey || e.metaKey ? viewStart : focus - ((focus - firstRowOffset) % width); break;
      case 'End': next = e.ctrlKey || e.metaKey ? last : focus - ((focus - firstRowOffset) % width) + width - 1; break;
      default: break;
    }
    if (next !== null) {
      e.preventDefault();
      nibble.current = null;
      const n = clamp(next, viewStart, last);
      onSelect(e.shiftKey ? anchor : n, n);
      ensureVisible(n);
      return;
    }
    if (onEdit && /^[0-9a-fA-F]$/.test(e.key) && !e.ctrlKey && !e.metaKey && !e.altKey) {
      e.preventDefault();
      const d = parseInt(e.key, 16);
      const cur = data[focus];
      const st = nibble.current;
      if (st && st.offset === focus && st.second) {
        onEdit(focus, (cur & 0xf0) | d);
        nibble.current = null;
        const n = Math.min(focus + 1, last);
        onSelect(n, n);
        ensureVisible(n);
      } else {
        onEdit(focus, (d << 4) | (cur & 0x0f));
        nibble.current = { offset: focus, second: true };
      }
    }
  };

  const header = useMemo(() => {
    const cols: string[] = [];
    for (let i = 0; i < width; i++) cols.push(hxl(i, 2));
    return cols;
  }, [width]);

  if (viewEnd <= viewStart) {
    return <div className="hexgrid sw-hex-empty">{props.empty ?? 'No bytes to show.'}</div>;
  }

  const rowsOut = [];
  for (let r = 0; r < renderRows; r++) {
    const rowOff = firstRowOffset + (firstRow + r) * width;
    const hexCells = [];
    const ascCells = [];
    for (let i = 0; i < width; i++) {
      const o = rowOff + i;
      if (o < viewStart || o >= viewEnd) {
        hexCells.push(<span key={i} className="b sw-void" aria-hidden="true">{'  '}</span>);
        ascCells.push(<span key={i} className="a sw-void" aria-hidden="true"> </span>);
        continue;
      }
      const v = data[o] ^ xk;
      const reg = regions ? regionClass(regionAt(regions, o)) : '';
      const sel = o >= lo && o <= hi ? ' sel' : '';
      const cur = o === focus ? ' cur' : '';
      const ch = changed?.has(o) ? ' chg' : '';
      const hit = inHit(props.hits, props.hitLen ?? 0, o) ? ' hit' : '';
      const cls = `${reg}${sel}${cur}${ch}${hit}${hlAt(highlights, o)}${v === 0 ? ' zero' : ''}`;
      hexCells.push(
        <span key={i} data-o={o} className={`b ${cls}${i === width / 2 ? ' mid' : ''}`}>{b2(v)}</span>,
      );
      ascCells.push(
        <span key={i} data-o={o} className={`a ${cls}`}>{v >= 0x20 && v <= 0x7e ? String.fromCharCode(v) : '.'}</span>,
      );
    }
    rowsOut.push(
      <div className="sw-hexrow" key={rowOff} style={{ height: ROW_H }}>
        <span className="off">{hxl(rowOff, 8)}</span>
        <span className="sw-hexcells">{hexCells}</span>
        <span className="sw-asccells">{ascCells}</span>
      </div>,
    );
  }

  return (
    <div className="sw-hexwrap" ref={wrap}>
      <div className="hexgrid sw-hex" >
        <div className="sw-hexrow sw-hexhead" aria-hidden="true">
          <span className="off">Offset</span>
          <span className="sw-hexcells">{header.map((h, i) => <span key={i} className={`b${i === width / 2 ? ' mid' : ''}`}>{h}</span>)}</span>
          <span className="sw-asccells">Text</span>
        </div>
        <div
          ref={scroller}
          className="sw-hexscroll"
          style={{ height: viewH }}
          tabIndex={0}
          role="region"
          aria-label={`${label}. Arrow keys move the selection, Shift extends it.${onEdit ? ' Type hex digits to change the selected byte.' : ''}`}
          onScroll={(e) => setScrollTop((e.target as HTMLDivElement).scrollTop)}
          onMouseDown={onMouseDown}
          onMouseOver={onMouseOver}
          onKeyDown={onKeyDown}
        >
          <div style={{ height: scrollH, position: 'relative' }}>
            <div style={{ position: 'absolute', top: blockTop, left: 0, right: 0 }}>{rowsOut}</div>
          </div>
        </div>
      </div>
    </div>
  );
}));
