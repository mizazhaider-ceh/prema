import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { WidgetProps } from '../types';
import { WidgetShell, SamplePicker, Segmented, CopyButton, LOCAL_NOTE } from './shared/ui';
import { useSource, getPE } from './shared/sources';
import { HexView, type HexViewHandle, type Highlight } from './shared/HexView';
import { buildRegions, dataDirsAt, fieldAt, regionAt, regionClass, REGION_INFO, type Region, type RegionKind } from './shared/regions';
import { findAll, makeNeedle, type SearchKind } from './shared/search';
import { offsetToRva, rvaToOffset, type PEFile } from '../../engine/pe';
import { sha256 } from '../../engine/bytes';
import { b2, bytesHex, clamp, downloadBlob, fileTime, float32, fmtSize, hx, parseAddress, printable, readUint, toSignedBig, unixTime } from './shared/format';

function Inspector({ data, focus, lo, hi, pe }: { data: Uint8Array; focus: number; lo: number; hi: number; pe: PEFile | null }) {
  if (focus < 0 || focus >= data.length) return <p className="muted">Click a byte to inspect it.</p>;
  const b = data[focus];
  const rows: { name: string; size: number; le: bigint | null; be: bigint | null }[] = [
    { name: 'u16 / WORD', size: 2, le: readUint(data, focus, 2, true), be: readUint(data, focus, 2, false) },
    { name: 'u32 / DWORD', size: 4, le: readUint(data, focus, 4, true), be: readUint(data, focus, 4, false) },
    { name: 'u64 / QWORD', size: 8, le: readUint(data, focus, 8, true), be: readUint(data, focus, 8, false) },
  ];
  const u32 = rows[1].le;
  const t = u32 !== null ? unixTime(Number(u32)) : null;
  const ft = rows[2].le !== null ? fileTime(rows[2].le) : null;
  const f32 = float32(data, focus);
  const loc = pe?.isPE ? offsetToRva(pe, focus) : null;
  const selLen = hi - lo + 1;
  const sel = data.subarray(lo, hi + 1);
  return (
    <div className="sw-inspector stack">
      <div className="sw-kv">
        <span>Offset</span><span className="mono">{hx(focus)} <span className="muted">({focus})</span></span>
        {loc && <><span>RVA</span><span className="mono">{loc.value === null ? <span className="muted">{loc.region === 'overlay' ? 'overlay, not loaded' : 'not mapped'}</span> : <>{hx(loc.value)}{loc.region === 'file-padding' && <span className="muted"> (file padding)</span>}</>}</span></>}
        {loc && loc.value !== null && pe?.optionalHeader && <><span>VA</span><span className="mono">{hx(pe.optionalHeader.imageBase + BigInt(loc.value))}</span></>}
      </div>
      <div className="sw-kv">
        <span>Hex</span><span className="mono">{b2(b)}</span>
        <span>Decimal</span><span className="mono">{b} <span className="muted">signed {b > 127 ? b - 256 : b}</span></span>
        <span>Binary</span><span className="mono">{b.toString(2).padStart(8, '0').replace(/(....)/, '$1 ')}</span>
        <span>Character</span><span className="mono">{b >= 0x20 && b <= 0x7e ? `'${String.fromCharCode(b)}'` : <span className="muted">not printable</span>}</span>
      </div>
      <div className="table-wrap">
        <table className="table sw-insp-table">
          <caption className="sr-only">Bytes from this offset read as numbers</caption>
          <thead><tr><th scope="col">From here</th><th scope="col">Little-endian</th><th scope="col">Signed (LE)</th><th scope="col">Big-endian</th></tr></thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.name}>
                <th scope="row" className="mono">{r.name}</th>
                {r.le === null ? <td colSpan={3} className="muted">past end of file</td> : (
                  <>
                    <td className="num">{hx(r.le, r.size * 2)}<div className="muted">{r.le.toString()}</div></td>
                    <td className="num">{toSignedBig(r.le, r.size * 8).toString()}</td>
                    <td className="num">{hx(r.be!, r.size * 2)}</td>
                  </>
                )}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="sw-kv">
        <span>u32 as time</span><span className="mono">{t ?? <span className="muted">not a plausible Unix time</span>}</span>
        <span>u64 as FILETIME</span><span className="mono">{ft ?? <span className="muted">not a plausible FILETIME</span>}</span>
        <span>float32</span><span className="mono">{f32 === null ? '-' : Number.isFinite(f32) && Math.abs(f32) < 1e12 && (Math.abs(f32) > 1e-6 || f32 === 0) ? String(Number(f32.toPrecision(7))) : <span className="muted">not meaningful</span>}</span>
      </div>
      {selLen > 1 && (
        <div className="stack sw-selinfo">
          <strong>Selection: {fmtSize(selLen)} from {hx(lo)} to {hx(hi)}</strong>
          <div className="mono sw-small sw-wrap">{bytesHex(sel.subarray(0, 64))}{selLen > 64 ? ' …' : ''}</div>
          <div className="mono sw-small sw-wrap">ASCII: {Array.from(sel.subarray(0, 64), printable).join('')}</div>
          <div className="mono sw-small sw-wrap">UTF-16LE: {(() => { let s = ''; for (let i = 0; i + 1 < Math.min(sel.length, 128); i += 2) { const c = sel[i] | (sel[i + 1] << 8); s += c >= 0x20 && c < 0x7f ? String.fromCharCode(c) : '.'; } return s; })()}</div>
          {selLen <= 1 << 20 && <div className="mono sw-small sw-wrap">SHA-256: {sha256(sel)}</div>}
          <div className="btn-group">
            <CopyButton text={() => bytesHex(sel)} label="Copy hex" />
            <CopyButton text={() => Array.from(sel, printable).join('')} label="Copy text" />
          </div>
        </div>
      )}
    </div>
  );
}

const LEGEND_ORDER: RegionKind[] = ['dos', 'stub', 'rich', 'sig', 'coff', 'opt', 'dd', 'sechdr', 'hdrpad', 'section', 'overlay', 'gap'];

export default function HexViewer({ config, standalone }: WidgetProps) {
  const { source, sourceKey, setSourceKey } = useSource(config?.sample);
  const original = source.bytes;
  const [edit, setEdit] = useState<{ copy: Uint8Array; changed: Set<number> } | null>(null);
  const data = edit?.copy ?? original;
  const pe = useMemo(() => getPE(original), [original]);
  const isPE = pe.isPE;
  const regions = useMemo<Region[]>(() => (isPE ? buildRegions(pe) : []), [pe, isPE]);
  const [overlay, setOverlay] = useState(true);
  const initOff = config?.offset ? parseAddress(config.offset) ?? 0 : 0;
  const [sel, setSel] = useState({ anchor: initOff, focus: initOff });
  const hexRef = useRef<HexViewHandle>(null);
  const [xorOn, setXorOn] = useState(false);
  const [xorKey, setXorKey] = useState(0x37);

  // reset on new file
  const lastKey = useRef(sourceKey);
  useEffect(() => {
    if (lastKey.current !== sourceKey) {
      lastKey.current = sourceKey;
      setEdit(null);
      setSel({ anchor: 0, focus: 0 });
      hexRef.current?.scrollToOffset(0, 'start');
    }
  }, [sourceKey]);
  useEffect(() => {
    if (initOff) hexRef.current?.scrollToOffset(initOff);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const focus = clamp(sel.focus, 0, Math.max(0, data.length - 1));
  const anchor = clamp(sel.anchor, 0, Math.max(0, data.length - 1));
  const lo = Math.min(anchor, focus);
  const hi = Math.max(anchor, focus);
  const select = useCallback((a: number, f: number) => setSel({ anchor: a, focus: f }), []);
  const goTo = (o: number, len = 1) => {
    const s = clamp(o, 0, data.length - 1);
    setSel({ anchor: s, focus: clamp(s + len - 1, 0, data.length - 1) });
    hexRef.current?.scrollToOffset(s);
  };

  // go to
  const [gotoText, setGotoText] = useState('');
  const [gotoKind, setGotoKind] = useState<'offset' | 'rva'>('offset');
  const [gotoMsg, setGotoMsg] = useState<string | null>(null);
  const doGoto = () => {
    const v = parseAddress(gotoText);
    if (v === null) { setGotoMsg('Type a hex number such as 3C or 0x1000 (decimal: #60).'); return; }
    if (gotoKind === 'rva') {
      const r = rvaToOffset(pe, v);
      if (r.value === null) { setGotoMsg(r.reason); return; }
      setGotoMsg(`RVA ${hx(v)} is file offset ${hx(r.value)}${r.section ? ` in ${r.section}` : ''}.`);
      goTo(r.value);
      return;
    }
    if (v >= data.length) { setGotoMsg(`The file is only ${hx(data.length)} bytes long.`); return; }
    setGotoMsg(null);
    goTo(v);
  };

  // search
  const [q, setQ] = useState('');
  const [kind, setKind] = useState<SearchKind>('ascii');
  const [ic, setIc] = useState(true);
  const [hitIdx, setHitIdx] = useState(-1);
  const needle = useMemo(() => makeNeedle(q, kind), [q, kind]);
  const search = useMemo(() => (needle.bytes.length ? findAll(data, needle.bytes, { ignoreCase: kind !== 'hex' && ic }) : { hits: [], capped: false }), [data, needle, kind, ic]);
  const step = (dir: 1 | -1) => {
    const h = search.hits;
    if (!h.length) return;
    let i: number;
    if (dir === 1) { i = h.findIndex((x) => x > focus); if (i < 0) i = 0; }
    else { i = -1; for (let k = h.length - 1; k >= 0; k--) if (h[k] < focus) { i = k; break; } if (i < 0) i = h.length - 1; }
    setHitIdx(i);
    goTo(h[i], needle.bytes.length);
  };

  // edit a copy
  const startEdit = () => setEdit({ copy: original.slice(), changed: new Set() });
  const onEdit = useCallback((o: number, v: number) => {
    setEdit((e) => {
      if (!e) return e;
      e.copy[o] = v;
      const ch = new Set(e.changed);
      if (v === original[o]) ch.delete(o); else ch.add(o);
      return { copy: e.copy, changed: ch };
    });
  }, [original]);
  const [copyHash, setCopyHash] = useState<string | null>(null);
  useEffect(() => setCopyHash(null), [edit]);

  const reg = isPE ? regionAt(regions, focus) : null;
  const fld = isPE ? fieldAt(pe, focus) : null;
  const dirs = isPE ? dataDirsAt(pe, focus) : [];
  const epHit = pe.entryPoint?.fileOffset === focus;
  const kindsPresent = new Set(regions.map((r) => r.kind));

  const jumps: { label: string; off: number; len: number }[] = [];
  if (isPE && pe.dos) {
    const f = (list: { name: string; offset: number; size: number }[] | undefined, n: string, label: string) => {
      const x = list?.find((y) => y.name === n);
      if (x) jumps.push({ label, off: x.offset, len: x.size });
    };
    f(pe.dos.fields, 'e_magic', 'e_magic ("MZ")');
    f(pe.dos.fields, 'e_lfanew', 'e_lfanew');
    if (pe.ntSignature) jumps.push({ label: 'PE signature', off: pe.ntSignature.offset, len: 4 });
    f(pe.fileHeader?.fields, 'Machine', 'Machine');
    f(pe.fileHeader?.fields, 'TimeDateStamp', 'TimeDateStamp');
    f(pe.fileHeader?.fields, 'Characteristics', 'COFF Characteristics (DLL bit)');
    f(pe.optionalHeader?.fields, 'AddressOfEntryPoint', 'AddressOfEntryPoint');
    f(pe.optionalHeader?.fields, 'ImageBase', 'ImageBase');
    f(pe.optionalHeader?.fields, 'DllCharacteristics', 'DllCharacteristics (ASLR, DEP)');
    if (pe.sections[0]) jumps.push({ label: 'Section table', off: pe.sections[0].headerOffset, len: 40 * pe.sections.length });
    if (pe.entryPoint?.fileOffset != null) jumps.push({ label: 'Entry point code', off: pe.entryPoint.fileOffset, len: 16 });
    for (const s of pe.sections) if (s.sizeOfRawData) jumps.push({ label: `Section ${s.name} data`, off: s.pointerToRawData, len: 1 });
    if (pe.overlay) jumps.push({ label: 'Overlay', off: pe.overlay.offset, len: 1 });
  }

  const highlights: Highlight[] = [];
  if (fld) highlights.push({ start: fld.field.offset, end: fld.field.offset + fld.field.size, cls: 'hl-field' });

  return (
    <WidgetShell
      title="Hex viewer"
      sub={<>Every byte of {source.name}. {isPE ? 'Colours show the PE structure.' : 'Not a PE file, so there is no structure overlay.'}</>}
      controls={<SamplePicker value={sourceKey} onChange={setSourceKey} />}
      foot={LOCAL_NOTE + ' Edits change a copy in memory only.'}
      className={standalone ? 'sw-standalone' : ''}
    >
      <div className="stack">
        <div className="sw-toolbar">
          <form className="sw-toolgroup" onSubmit={(e) => { e.preventDefault(); doGoto(); }}>
            <label className="label" htmlFor="hv-goto">Go to</label>
            <div className="row sw-tight">
              {isPE && <Segmented label="Address kind" value={gotoKind} onChange={setGotoKind} options={[{ value: 'offset', label: 'Offset' }, { value: 'rva', label: 'RVA' }]} />}
              <input id="hv-goto" className="input mono sw-narrow2" value={gotoText} onChange={(e) => setGotoText(e.target.value)} placeholder="0x3C" spellCheck={false} />
              <button className="btn btn-sm" type="submit">Go</button>
              {jumps.length > 0 && (
                <select className="select sw-select" aria-label="Jump to a structure" value="" onChange={(e) => { const j = jumps[Number(e.target.value)]; if (j) goTo(j.off, j.len); }}>
                  <option value="">Jump to…</option>
                  {jumps.map((j, i) => <option key={i} value={i}>{j.label}</option>)}
                </select>
              )}
            </div>
            {gotoMsg && <span className="sw-small muted" role="status">{gotoMsg}</span>}
          </form>
          <form className="sw-toolgroup" onSubmit={(e) => { e.preventDefault(); step(1); }}>
            <label className="label" htmlFor="hv-q">Search</label>
            <div className="row sw-tight">
              <Segmented label="Search for" value={kind} onChange={(k) => { setKind(k); setHitIdx(-1); }} options={[{ value: 'ascii', label: 'ASCII' }, { value: 'utf16', label: 'UTF-16LE' }, { value: 'hex', label: 'Hex' }]} />
              <input id="hv-q" className="input mono sw-narrow3" value={q} onChange={(e) => { setQ(e.target.value); setHitIdx(-1); }} placeholder={kind === 'hex' ? '50 45 00 00' : 'MIH{'} spellCheck={false} />
              <button className="btn btn-sm" type="button" onClick={() => step(-1)} disabled={!search.hits.length} aria-label="Previous match">Prev</button>
              <button className="btn btn-sm" type="submit" disabled={!search.hits.length} aria-label="Next match">Next</button>
            </div>
            <span className="sw-small muted" role="status">
              {needle.error ? needle.error : q ? `${search.hits.length}${search.capped ? '+' : ''} match${search.hits.length === 1 ? '' : 'es'}${hitIdx >= 0 ? `, showing ${hitIdx + 1}` : ''}` : ' '}
              {kind !== 'hex' && <label className="check sw-inline"><input type="checkbox" checked={ic} onChange={(e) => setIc(e.target.checked)} /> ignore case</label>}
            </span>
          </form>
        </div>

        <div className="sw-hexlayout">
          <div className="sw-hexmain">
            <HexView
              ref={hexRef}
              data={data}
              anchor={anchor}
              focus={focus}
              onSelect={select}
              regions={isPE && overlay ? regions : null}
              highlights={highlights}
              hits={search.hits}
              hitLen={needle.bytes.length}
              changed={edit?.changed}
              xorKey={xorOn ? xorKey : 0}
              rows={standalone ? 24 : 16}
              label={`Hex view of ${source.name}`}
              onEdit={edit ? onEdit : undefined}
            />
            {isPE && (
              <div className="sw-where" role="status" aria-live="polite">
                <span className={`sw-sw ${regionClass(reg)}`} aria-hidden="true" />
                <span>
                  You are in: <strong>{reg?.label ?? 'outside the file'}</strong>
                  {fld && <>, field <strong className="mono">{fld.field.name}</strong> <span className="muted">({fld.group}, {fld.field.size} bytes{fld.field.decoded ? `: ${fld.field.decoded}` : ''})</span></>}
                  {dirs.length > 0 && <>, inside the {dirs.map((d) => d.name).join(' and ')} data</>}
                  {epHit && <>, <strong>the entry point</strong></>}
                </span>
              </div>
            )}
            {isPE && overlay && (
              <div className="sw-legend" aria-label="Colour legend">
                {LEGEND_ORDER.filter((k) => kindsPresent.has(k)).map((k) => (
                  <span key={k} title={REGION_INFO[k].note}><i className={`sw-sw rg-${k}${k === 'section' || k === 'sechdr' ? ` rg-${k}-0` : ''}`} />{REGION_INFO[k].name}</span>
                ))}
                {search.hits.length > 0 && <span><i className="sw-sw hit" />search match</span>}
                {fld && <span><i className="sw-sw hl-field" />selected field</span>}
              </div>
            )}
            <div className="row sw-gap">
              {isPE && <label className="check"><input type="checkbox" checked={overlay} onChange={(e) => setOverlay(e.target.checked)} /> Structure colours</label>}
              <label className="check"><input type="checkbox" checked={xorOn} onChange={(e) => setXorOn(e.target.checked)} /> Show XOR with key</label>
              {xorOn && (
                <input
                  className="input mono sw-narrow"
                  aria-label="XOR key in hex"
                  value={b2(xorKey)}
                  onChange={(e) => { const v = parseInt(e.target.value.replace(/^0x/i, '').slice(-2), 16); if (Number.isFinite(v)) setXorKey(v & 0xff); }}
                />
              )}
              {!edit ? (
                <button type="button" className="btn btn-sm" onClick={startEdit}>Edit a copy</button>
              ) : (
                <button type="button" className="btn btn-sm btn-ghost" onClick={() => setEdit(null)}>Stop editing (discard copy)</button>
              )}
            </div>
            {xorOn && <p className="note note-info sw-small">View only: every byte is shown XORed with 0x{b2(xorKey)}. Search still runs on the real bytes.</p>}
            {edit && (
              <div className="note note-warn stack">
                <span>Editing a copy in memory. Select a byte and type two hex digits. The original {source.name} is not changed. Size stays {fmtSize(data.length)}.</span>
                <span>{edit.changed.size} byte{edit.changed.size === 1 ? '' : 's'} changed{edit.changed.size > 0 && `: ${[...edit.changed].sort((a, b) => a - b).slice(0, 8).map((o) => `${hx(o)} ${b2(original[o])}→${b2(edit.copy[o])}`).join(', ')}${edit.changed.size > 8 ? ' …' : ''}`}</span>
                <div className="btn-group">
                  <button type="button" className="btn btn-sm" onClick={() => setCopyHash(sha256(edit.copy))}>SHA-256 of the copy</button>
                  <button type="button" className="btn btn-sm" disabled={!edit.changed.size} onClick={() => setEdit({ copy: original.slice(), changed: new Set() })}>Undo all</button>
                  <button type="button" className="btn btn-sm" disabled={!edit.changed.size} onClick={() => downloadBlob(edit.copy.slice(), source.name.replace(/(\.[^.]*)?$/, '.patched$1'))}>Download the copy</button>
                </div>
                {copyHash && <span className="mono sw-small sw-wrap">Copy: {copyHash}<br />Original: {sha256(original)}</span>}
              </div>
            )}
          </div>
          <aside className="sw-hexside panel" aria-label="Byte inspector">
            <div className="panel-head">Inspector</div>
            <div className="panel-body">
              <Inspector data={data} focus={focus} lo={lo} hi={hi} pe={isPE ? pe : null} />
            </div>
          </aside>
        </div>
        <p className="muted sw-small">Keys: arrows move, Shift+arrows select, PageUp/PageDown scroll, Ctrl+Home/End jump to the start or end.</p>
      </div>
    </WidgetShell>
  );
}
