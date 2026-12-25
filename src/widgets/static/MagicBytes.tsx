import { useMemo, useState } from 'react';
import type { WidgetProps } from '../types';
import { WidgetShell, SamplePicker, Segmented, LOCAL_NOTE } from './shared/ui';
import { useSource, getPE } from './shared/sources';
import { HexView, type Highlight } from './shared/HexView';
import { identify, scanEmbedded, parseHexInput, MAGIC_SIGNATURES, type MagicMatch } from '../../engine/bytes';
import { offsetToRva } from '../../engine/pe';
import { bytesHex, hx, printable, readUint } from './shared/format';

const SIG = new Map(MAGIC_SIGNATURES.map((s) => [s.id, s]));

function sigHighlights(m: MagicMatch, data: Uint8Array): Highlight[] {
  const s = SIG.get(m.id);
  if (!s) return [];
  const out: Highlight[] = [{ start: m.signatureOffset, end: m.signatureOffset + s.bytes.length, cls: 'hl-sig' }];
  if (m.id === 'pe') {
    const lf = readUint(data, m.offset + 0x3c, 4);
    if (lf !== null) {
      out.push({ start: m.offset + 0x3c, end: m.offset + 0x40, cls: 'hl-ptr' });
      out.push({ start: m.offset + Number(lf), end: m.offset + Number(lf) + 4, cls: 'hl-sig' });
    }
  }
  return out;
}

function extOf(name: string): string {
  const m = /\.([a-z0-9]{1,6})$/i.exec(name);
  return m ? m[1].toLowerCase() : '';
}

export default function MagicBytes({ config, standalone }: WidgetProps) {
  const [mode, setMode] = useState<'file' | 'hex'>('file');
  const { source, sourceKey, setSourceKey } = useSource(config?.sample);
  const [hexIn, setHexIn] = useState('89 50 4E 47 0D 0A 1A 0A 00 00 00 0D 49 48 44 52');
  const parsed = useMemo(() => parseHexInput(hexIn), [hexIn]);
  const data = mode === 'file' ? source.bytes : parsed.bytes;
  const name = mode === 'file' ? source.name : 'typed bytes';
  const matches = useMemo(() => identify(data), [data]);
  const [weak, setWeak] = useState(false);
  const embedded = useMemo(() => scanEmbedded(data, { includeWeak: weak, max: 200 }), [data, weak]);
  const [pick, setPick] = useState<number | null>(null);
  const [filter, setFilter] = useState('');
  const pe = mode === 'file' ? getPE(data) : null;
  const best = matches[0] ?? null;
  const hls = best ? sigHighlights(best, data) : [];
  const ext = extOf(name);
  const extOk = !best || !ext || best.extension.split('/').some((e) => e === ext) || (best.id === 'pe' && ['exe', 'dll', 'sys', 'scr', 'cpl', 'ocx', 'efi', 'drv'].includes(ext));
  const chosen = pick !== null ? embedded[pick] : null;
  const lfanew = best?.id === 'pe' ? Number(readUint(data, 0x3c, 4) ?? 0) : null;

  const refRows = MAGIC_SIGNATURES.filter((s) => !filter || `${s.name} ${s.extension} ${s.description} ${bytesHex(s.bytes)}`.toLowerCase().includes(filter.toLowerCase()));

  return (
    <WidgetShell
      className={standalone ? 'sw-standalone' : ''}
      title="Magic bytes"
      sub="Identify a file by its first bytes, not by its name."
      controls={<Segmented label="Input" value={mode} onChange={(m) => { setMode(m); setPick(null); }} options={[{ value: 'file', label: 'File' }, { value: 'hex', label: 'Typed hex' }]} />}
      foot={mode === 'file' ? LOCAL_NOTE : 'Magic bytes are a strong hint, not proof: any file can start with any bytes, and plain text formats have none.'}
    >
      <div className="stack">
        {mode === 'file' ? (
          <SamplePicker value={sourceKey} onChange={(k) => { setSourceKey(k); setPick(null); }} />
        ) : (
          <div className="field">
            <label className="label" htmlFor="mb-hex">First bytes of a file</label>
            <input id="mb-hex" className="input mono" value={hexIn} onChange={(e) => setHexIn(e.target.value)} spellCheck={false} />
            {parsed.error && <span className="sw-error" role="alert">{parsed.error}</span>}
          </div>
        )}

        <div className={`note ${best ? 'note-info' : 'note-warn'}`} role="status">
          {best ? (
            <>
              <strong>{best.name}</strong> ({best.extension}). {best.description}
              {best.confidence === 'low' && ' This is a short signature, so it is only a weak hint.'}
              {matches.length > 1 && <> Also matches: {matches.slice(1).map((m) => m.name).join(', ')}.</>}
            </>
          ) : (
            <>No known signature at the start. It may be text (scripts and CSV have no magic bytes), encrypted data, or a format not in the table.</>
          )}
        </div>

        {lfanew !== null && (
          <p className="sw-small">
            <span className="mono">4D 5A</span> ("MZ") at offset 0, e_lfanew at <span className="mono">0x3C</span> = <span className="mono">{hx(lfanew)}</span>, and at that offset the
            PE signature <span className="mono">50 45 00 00</span>. All three together make a real PE, not just a file starting with MZ.
          </p>
        )}
        {!extOk && mode === 'file' && (
          <p className="note note-warn">The name ends in <span className="mono">.{ext}</span>, but the bytes say {best!.name}. Trust the bytes.</p>
        )}

        <HexView
          data={data}
          anchor={-1}
          focus={-1}
          highlights={hls}
          viewStart={0}
          viewEnd={Math.min(data.length, lfanew !== null && lfanew < 0x400 ? lfanew + 16 : 64)}
          rows={lfanew !== null && lfanew < 0x400 ? Math.ceil((lfanew + 16) / 16) : 4}
          label="First bytes, signature highlighted"
          empty="Type some hex bytes."
        />
        <div className="sw-legend">
          <span><i className="sw-sw hl-sig" /> signature bytes</span>
          {lfanew !== null && <span><i className="sw-sw hl-ptr" /> e_lfanew pointer</span>}
        </div>

        <h4 className="sw-h">Files inside the file</h4>
        <div className="row">
          <label className="check"><input type="checkbox" checked={weak} onChange={(e) => { setWeak(e.target.checked); setPick(null); }} /> Include short signatures that also match by chance (noisy)</label>
        </div>
        {embedded.length === 0 ? (
          <p className="muted">No embedded signatures found after offset 0.</p>
        ) : (
          <div className="table-wrap sw-maxh">
            <table className="table">
              <caption className="sr-only">Embedded file signatures</caption>
              <thead><tr><th scope="col">Offset</th><th scope="col">Type</th><th scope="col">Where</th><th scope="col">Confidence</th><th scope="col"><span className="sr-only">Show</span></th></tr></thead>
              <tbody>
                {embedded.map((m, i) => {
                  const loc = pe?.isPE ? offsetToRva(pe, m.offset) : null;
                  return (
                    <tr key={`${m.id}${m.offset}`} className={pick === i ? 'is-selected' : ''}>
                      <td className="num">{hx(m.offset)}</td>
                      <td>{m.name}</td>
                      <td className="sw-small">{loc ? (loc.region === 'overlay' ? 'overlay (after the last section)' : loc.section ? `section ${loc.section}` : loc.region) : '-'}</td>
                      <td>{m.confidence === 'high' ? <span className="badge badge-green">structure checked</span> : <span className="badge">weak</span>}</td>
                      <td><button type="button" className="btn btn-sm" aria-pressed={pick === i} onClick={() => setPick(pick === i ? null : i)}>Show bytes</button></td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
        {chosen && (
          <div className="stack">
            <p className="sw-small">{chosen.name} at <span className="mono">{hx(chosen.offset)}</span>. {chosen.description}</p>
            <HexView
              data={data}
              anchor={-1}
              focus={-1}
              highlights={sigHighlights(chosen, data)}
              viewStart={Math.max(0, chosen.offset - 16)}
              viewEnd={Math.min(data.length, chosen.offset + 48)}
              rows={5}
              label={`Bytes around offset ${hx(chosen.offset)}`}
            />
            <p className="muted sw-small">Icons inside .rsrc are normal. A PNG, ZIP or second MZ in the overlay is worth carving out (on a copy) and analysing on its own.</p>
          </div>
        )}

        <details className="sw-details">
          <summary>Signature reference ({MAGIC_SIGNATURES.length} formats)</summary>
          <div className="field sw-gap">
            <label className="label" htmlFor="mb-filter">Filter</label>
            <input id="mb-filter" className="input" value={filter} onChange={(e) => setFilter(e.target.value)} placeholder="zip, image, 4D 5A…" />
          </div>
          <div className="table-wrap sw-maxh">
            <table className="table">
              <caption className="sr-only">Common file signatures</caption>
              <thead><tr><th scope="col">Format</th><th scope="col">Offset</th><th scope="col">Bytes</th><th scope="col">As text</th><th scope="col">Notes</th></tr></thead>
              <tbody>
                {refRows.map((s) => (
                  <tr key={s.id}>
                    <td>{s.name} <span className="muted">.{s.extension}</span></td>
                    <td className="num">{hx(s.offset)}</td>
                    <td className="num">{bytesHex(s.bytes)}</td>
                    <td className="num">{s.bytes.map(printable).join('')}</td>
                    <td className="sw-small muted">{s.description}{s.weak ? ' Weak: short or common.' : ''}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </details>
      </div>
    </WidgetShell>
  );
}
