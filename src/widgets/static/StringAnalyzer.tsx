import { useMemo, useState } from 'react';
import type { WidgetProps } from '../types';
import { WidgetShell, SamplePicker, Segmented, Tabs, CopyButton, LOCAL_NOTE } from './shared/ui';
import { useSource, getPE } from './shared/sources';
import { HexView } from './shared/HexView';
import { analyzeStrings, type StringRow } from './shared/analysis';
import { CATEGORY_INFO, CATEGORY_ORDER, highlightPieces, type StringCategory } from './shared/stringCats';
import { extractStrings, parseHexInput, formatGnuStyle } from '../../engine/bytes';
import type { PEFile } from '../../engine/pe';
import { b2, bytesHex, clamp, hx, num } from './shared/format';

type EncFilter = 'all' | 'ascii' | 'utf-16le';
type CatFilter = 'all' | 'any' | StringCategory;
const PAGE = 200;

function where(pe: PEFile, r: StringRow): string {
  const s = r.s;
  if (!pe.isPE) return '-';
  if (s.section) return s.section;
  if (pe.overlay && s.offset >= pe.overlay.offset) return 'overlay';
  if (s.rva !== null && s.rva !== undefined) return 'headers';
  return 'not mapped';
}

/** true when the string is followed by a zero terminator in the file */
function terminated(d: Uint8Array, r: StringRow): boolean {
  const end = r.s.offset + r.s.byteLength;
  return r.s.encoding === 'ascii' ? d[end] === 0 : d[end] === 0 && d[end + 1] === 0;
}

function Highlighted({ row }: { row: StringRow }) {
  return (
    <>
      {highlightPieces(row.s.text, row.matches).map((p, i) =>
        p.cat ? <mark key={i} className={`sw-cat sw-cat-${p.cat}`} title={CATEGORY_INFO[p.cat].label}>{p.text}</mark> : <span key={i}>{p.text}</span>,
      )}
    </>
  );
}

function StringDetail({ data, pe, row }: { data: Uint8Array; pe: PEFile; row: StringRow }) {
  const s = row.s;
  const start = s.offset;
  const end = s.offset + s.byteLength;
  const viewStart = Math.max(0, start - (start % 16) - 16);
  const viewEnd = Math.min(data.length, end + 32);
  const [sel, setSel] = useState({ a: start, f: end - 1 });
  const term = terminated(data, row);
  return (
    <div className="panel" aria-label="Selected string">
      <div className="panel-head">Bytes of the selected string</div>
      <div className="panel-body stack">
        <div className="sw-kv">
          <span>Offset</span><span className="mono">{hx(start)} <span className="muted">({start})</span></span>
          {pe.isPE && <><span>Location</span><span className="mono">{where(pe, row)}{s.rva != null && <> at RVA {hx(s.rva)}{pe.optionalHeader && <>, VA {hx(pe.optionalHeader.imageBase + BigInt(s.rva))}</>}</>}</span></>}
          <span>Encoding</span><span>{s.encoding === 'ascii' ? 'ASCII: 1 byte per character' : 'UTF-16LE: 2 bytes per character, high byte 00'}</span>
          <span>Length</span><span>{s.text.length} characters, {s.byteLength} bytes</span>
          <span>Ends with</span><span>{term ? (s.encoding === 'ascii' ? 'a 00 byte (C string terminator)' : '00 00 (wide string terminator)') : 'another non-printable byte, not a terminator'}</span>
        </div>
        <HexView
          data={data}
          anchor={sel.a}
          focus={sel.f}
          onSelect={(a, f) => setSel({ a, f })}
          viewStart={viewStart}
          viewEnd={viewEnd}
          rows={Math.min(6, Math.ceil((viewEnd - viewStart) / 8))}
          highlights={[{ start, end, cls: 'hl-str' }]}
          label={`Bytes around the string at ${hx(start)}`}
        />
        {row.cats.length > 0 && (
          <ul className="sw-small stack" style={{ gap: 4, margin: 0, paddingLeft: 18 }}>
            {row.cats.map((c) => <li key={c}><strong>{CATEGORY_INFO[c].label}.</strong> {CATEGORY_INFO[c].why}</li>)}
          </ul>
        )}
      </div>
    </div>
  );
}

function ListTab({ config }: { config?: Record<string, string> }) {
  const { source, sourceKey, setSourceKey } = useSource(config?.sample);
  const data = source.bytes;
  const pe = useMemo(() => getPE(data), [data]);
  const [min, setMin] = useState(() => clamp(Number(config?.min) || 4, 2, 64));
  const [enc, setEnc] = useState<EncFilter>('all');
  const initCat = (config?.cat ?? 'all') as CatFilter;
  const [cat, setCat] = useState<CatFilter>(initCat === 'all' || initCat === 'any' || initCat in CATEGORY_INFO ? initCat : 'all');
  const [q, setQ] = useState(config?.q ?? '');
  const [limit, setLimit] = useState(PAGE);
  const [picked, setPicked] = useState<number | null>(null);
  const scan = useMemo(() => analyzeStrings(data, pe, { min }), [data, pe, min]);
  const rows = useMemo(() => {
    const ql = q.trim().toLowerCase();
    return scan.rows.filter((r) =>
      (enc === 'all' || r.s.encoding === enc) &&
      (cat === 'all' || (cat === 'any' ? r.cats.length > 0 : r.cats.includes(cat))) &&
      (!ql || r.s.text.toLowerCase().includes(ql)),
    );
  }, [scan, enc, cat, q]);
  const shown = rows.slice(0, limit);
  const pickedRow = picked === null ? null : scan.rows[picked] ?? null;
  const reset = () => { setLimit(PAGE); setPicked(null); };
  const catsPresent = CATEGORY_ORDER.filter((c) => scan.counts[c]);

  return (
    <div className="stack">
      <div className="row sw-gap">
        <SamplePicker value={sourceKey} onChange={(k) => { setSourceKey(k); reset(); }} />
        <span className="muted sw-small">
          {num(scan.rows.length)}{scan.capped ? '+' : ''} strings: {num(scan.byEncoding.ascii)} ASCII, {num(scan.byEncoding['utf-16le'])} UTF-16LE
        </span>
      </div>
      <div className="sw-toolbar">
        <div className="sw-toolgroup">
          <label className="label" htmlFor="sa-min">Minimum length</label>
          <input id="sa-min" type="number" min={2} max={64} className="input mono sw-narrow" style={{ width: '8ch' }} value={min}
            onChange={(e) => { setMin(clamp(Number(e.target.value) || 4, 2, 64)); reset(); }} />
        </div>
        <div className="sw-toolgroup">
          <span className="label">Encoding</span>
          <Segmented label="Encoding" value={enc} onChange={(v) => { setEnc(v); reset(); }}
            options={[{ value: 'all', label: 'Both' }, { value: 'ascii', label: 'ASCII' }, { value: 'utf-16le', label: 'UTF-16LE' }]} />
        </div>
        <div className="sw-toolgroup sw-grow">
          <label className="label" htmlFor="sa-q">Search</label>
          <input id="sa-q" className="input mono" value={q} placeholder="http, MIH{, .dll" spellCheck={false}
            onChange={(e) => { setQ(e.target.value); reset(); }} />
        </div>
      </div>
      <div className="sw-chips" role="group" aria-label="Filter by category">
        <button type="button" className="sw-chip" aria-pressed={cat === 'all'} onClick={() => { setCat('all'); reset(); }}>All <span className="sw-count">{num(scan.rows.length)}</span></button>
        <button type="button" className="sw-chip" aria-pressed={cat === 'any'} onClick={() => { setCat('any'); reset(); }}>Any category <span className="sw-count">{num(scan.rows.filter((r) => r.cats.length).length)}</span></button>
        {catsPresent.map((c) => (
          <button key={c} type="button" className="sw-chip" aria-pressed={cat === c} title={CATEGORY_INFO[c].why} onClick={() => { setCat(c); reset(); }}>
            {CATEGORY_INFO[c].label} <span className="sw-count">{scan.counts[c]}</span>
          </button>
        ))}
      </div>
      {cat !== 'all' && cat !== 'any' && <p className="muted sw-small">{CATEGORY_INFO[cat].why}</p>}
      <div className="table-wrap sw-maxh" style={{ maxHeight: 420 }}>
        <table className="table sw-strtable">
          <caption className="sr-only">Strings found in {source.name}</caption>
          <thead>
            <tr>
              <th scope="col">Offset</th>
              {pe.isPE && <th scope="col">Section</th>}
              {pe.isPE && <th scope="col">RVA</th>}
              <th scope="col">Type</th>
              <th scope="col">String</th>
              <th scope="col"><span className="sr-only">Show bytes</span></th>
            </tr>
          </thead>
          <tbody>
            {shown.map((r) => {
              const idx = scan.rows.indexOf(r);
              const sel = idx === picked;
              return (
                <tr key={`${r.s.offset}-${r.s.encoding}`} className={sel ? 'is-selected' : ''}>
                  <td className="num">{hx(r.s.offset)}</td>
                  {pe.isPE && <td className="mono sw-small">{where(pe, r)}</td>}
                  {pe.isPE && <td className="num">{r.s.rva != null ? hx(r.s.rva) : <span className="muted">-</span>}</td>}
                  <td><span className={`badge ${r.s.encoding === 'ascii' ? '' : 'badge-violet'}`} title={r.s.encoding === 'ascii' ? 'ASCII' : 'UTF-16LE (wide)'}>{r.s.encoding === 'ascii' ? 'A' : 'W'}</span></td>
                  <td className="sw-str"><Highlighted row={r} /></td>
                  <td><button type="button" className="btn btn-sm btn-ghost" aria-pressed={sel} aria-label={`Show the bytes of the string at ${hx(r.s.offset)} in hex`} onClick={() => setPicked(sel ? null : idx)}>{sel ? 'Hide' : 'Hex'}</button></td>
                </tr>
              );
            })}
            {shown.length === 0 && (
              <tr><td colSpan={6} className="muted">No strings match. Lower the minimum length, pick another category or clear the search.</td></tr>
            )}
          </tbody>
        </table>
      </div>
      <div className="row sw-gap">
        <span className="muted sw-small" role="status">Showing {num(shown.length)} of {num(rows.length)}</span>
        {rows.length > limit && <button type="button" className="btn btn-sm" onClick={() => setLimit((l) => l + PAGE)}>Show {Math.min(PAGE, rows.length - limit)} more</button>}
        <CopyButton text={() => formatGnuStyle(rows.map((r) => r.s))} label="Copy list (strings -t d style)" />
      </div>
      {pickedRow && <StringDetail key={`${pickedRow.s.offset}-${pickedRow.s.encoding}`} data={data} pe={pe} row={pickedRow} />}
      <p className="note sw-small">A category is a pattern match to help you scan. It is a lead to check, not a finding: a URL in strings does not prove the program connects to it.</p>
    </div>
  );
}

// ---------------------------------------------------------------- teaching mode
const ascii = (s: string) => Array.from(s, (c) => c.charCodeAt(0));
const TEACH_DEFAULT = [
  ...ascii('Hi'), 0x00,
  ...ascii('MIH{t}'), 0x00,
  0x07, 0xff,
  0x4b, 0x00, 0x65, 0x00, 0x79, 0x00, 0x73, 0x00, 0x00, 0x00,
  ...ascii('cfg.ini'), 0x00,
];

interface TeachStep {
  i: number;
  byte: number | null;
  printable: boolean;
  runStart: number;
  runLen: number;
  /** set when a run ends at this step */
  ended: { text: string; start: number; ok: boolean } | null;
}

export function teachSteps(buf: number[], min: number): TeachStep[] {
  const out: TeachStep[] = [];
  let runStart = 0;
  let run = '';
  for (let i = 0; i <= buf.length; i++) {
    const b = i < buf.length ? buf[i] : null;
    const pr = b !== null && ((b >= 0x20 && b <= 0x7e) || b === 0x09);
    let ended: TeachStep['ended'] = null;
    if (pr) {
      if (!run) runStart = i;
      run += String.fromCharCode(b!);
    } else if (run) {
      ended = { text: run, start: runStart, ok: run.length >= min };
      run = '';
    }
    out.push({ i, byte: b, printable: pr, runStart, runLen: run.length, ended });
  }
  return out;
}

function TeachTab() {
  const [hexText, setHexText] = useState(() => bytesHex(TEACH_DEFAULT));
  const parsed = useMemo(() => parseHexInput(hexText), [hexText]);
  const buf = useMemo(() => Array.from(parsed.bytes.subarray(0, 64)), [parsed]);
  const [min, setMin] = useState(4);
  const steps = useMemo(() => teachSteps(buf, min), [buf, min]);
  const [pos, setPos] = useState(0);
  const p = clamp(pos, 0, steps.length - 1);
  const st = steps[p];
  const found = steps.slice(0, p + 1).filter((s) => s.ended?.ok).map((s) => s.ended!);
  const wide = useMemo(() => extractStrings(new Uint8Array(buf), { minLength: min, encodings: ['utf-16le'] }), [buf, min]);
  const inRun = (i: number) => (st.runLen > 0 && i >= st.runStart && i < st.runStart + st.runLen) || (!!st.ended && i >= st.ended.start && i < st.ended.start + st.ended.text.length);

  let msg: string;
  if (st.byte === null) {
    msg = st.ended
      ? `End of the buffer. The run "${st.ended.text}" has ${st.ended.text.length} characters: ${st.ended.ok ? `at least ${min}, so it is a string.` : `fewer than ${min}, so it is dropped.`}`
      : 'End of the buffer. Every byte was checked once.';
  } else if (st.printable) {
    msg = `Byte ${b2(st.byte)} is '${String.fromCharCode(st.byte)}', a printable character (20 to 7E, or tab). The current run is ${st.runLen} long.`;
  } else {
    const what = st.byte === 0 ? '00 is the null terminator that ends C strings' : `${b2(st.byte)} is not printable`;
    msg = st.ended
      ? `Byte ${what}. The run "${st.ended.text}" ended with ${st.ended.text.length} characters: ${st.ended.ok ? `at least ${min}, so it is a string.` : `fewer than ${min}, so it is dropped.`}`
      : `Byte ${what}. No run is open, so nothing happens.`;
  }

  return (
    <div className="stack">
      <p className="sw-small muted">The strings tool walks the bytes one by one. Printable bytes grow a run. Any other byte ends it. A run is kept only if it is at least the minimum length.</p>
      <div className="sw-toolbar">
        <div className="sw-toolgroup sw-grow">
          <label className="label" htmlFor="sa-teach-hex">Buffer (hex, up to 64 bytes)</label>
          <input id="sa-teach-hex" className="input mono" value={hexText} spellCheck={false} onChange={(e) => { setHexText(e.target.value); setPos(0); }} />
          {parsed.error && <span className="sw-error" role="alert">{parsed.error}</span>}
        </div>
        <div className="sw-toolgroup">
          <label className="label" htmlFor="sa-teach-min">Minimum length: {min}</label>
          <input id="sa-teach-min" type="range" min={2} max={8} value={min} onChange={(e) => setMin(Number(e.target.value))} />
        </div>
      </div>
      <div className="sw-teach" role="list" aria-label="Buffer bytes">
        {buf.map((b, i) => {
          const pr = (b >= 0x20 && b <= 0x7e) || b === 0x09;
          const cls = `sw-tb${pr ? ' print' : ''}${b === 0 ? ' nul' : ''}${inRun(i) ? ' run' : ''}${i === p ? ' now' : ''}`;
          return (
            <div role="listitem" key={i} className={cls} aria-current={i === p ? 'step' : undefined} aria-label={`offset ${i}: ${b2(b)}${pr ? ` '${String.fromCharCode(b)}'` : ''}`}>
              <span>{b2(b)}</span>
              <span className="sw-tbch">{pr ? String.fromCharCode(b) : b === 0 ? '\\0' : '·'}</span>
            </div>
          );
        })}
      </div>
      <div className="row sw-tight">
        <button type="button" className="btn btn-sm" onClick={() => setPos(0)} disabled={p === 0}>Start</button>
        <button type="button" className="btn btn-sm" onClick={() => setPos(p - 1)} disabled={p === 0}>Back</button>
        <button type="button" className="btn btn-sm btn-primary" onClick={() => setPos(p + 1)} disabled={p >= steps.length - 1}>Next byte</button>
        <button type="button" className="btn btn-sm" onClick={() => setPos(steps.length - 1)} disabled={p >= steps.length - 1}>Run to the end</button>
        <span className="muted sw-small">Step {p + 1} of {steps.length}</span>
      </div>
      <p className="note note-info sw-teachlog" role="status" aria-live="polite">{msg}</p>
      <div className="grid-2">
        <div>
          <h4 className="sw-h">ASCII strings found so far</h4>
          {found.length ? (
            <ul className="mono sw-small" style={{ margin: 0, paddingLeft: 18 }}>{found.map((f) => <li key={f.start}>offset {f.start}: "{f.text}"</li>)}</ul>
          ) : <p className="muted sw-small">None yet.</p>}
        </div>
        <div>
          <h4 className="sw-h">UTF-16LE pass (a second scan)</h4>
          <p className="muted sw-small">Here a character is two bytes: a printable byte, then 00. The ASCII pass misses these, because every second byte is 00.</p>
          {wide.length ? (
            <ul className="mono sw-small" style={{ margin: 0, paddingLeft: 18 }}>{wide.map((w) => <li key={w.offset}>offset {w.offset}: L"{w.text}"</li>)}</ul>
          ) : <p className="muted sw-small">No wide string of length {min} or more.</p>}
        </div>
      </div>
    </div>
  );
}

export default function StringAnalyzer({ config, standalone }: WidgetProps) {
  const [tab, setTab] = useState<'list' | 'teach'>(config?.tab === 'teach' ? 'teach' : 'list');
  return (
    <WidgetShell
      title="String analyzer"
      sub="ASCII and UTF-16LE strings with the same rules as the strings tool, tagged by what they look like."
      foot={LOCAL_NOTE}
      className={standalone ? 'sw-standalone' : ''}
    >
      <Tabs label="String analyzer views" value={tab} onChange={setTab} tabs={[{ id: 'list', label: 'Strings in a file' }, { id: 'teach', label: 'How strings are found' }]} />
      <div className="sw-tabpanel" role="tabpanel">{tab === 'list' ? <ListTab config={config} /> : <TeachTab />}</div>
    </WidgetShell>
  );
}
