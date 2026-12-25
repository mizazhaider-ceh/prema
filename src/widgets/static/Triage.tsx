import { useEffect, useMemo, useRef, useState, type DragEvent, type ReactNode } from 'react';
import type { WidgetProps } from '../types';
import { WidgetShell, SamplePicker, Stat, Icon, SeverityBadge, CopyButton } from './shared/ui';
import { useSource, readUserFile, MAX_FILE_BYTES } from './shared/sources';
import { runTriage, triageSync, triageReport, securityFlags, STEP_TEXT, EMBED_SCAN_LIMIT, type TriageResult, type TriageStep } from './triageLogic';
import { sortAnomalies, HIGH_ENTROPY } from './shared/analysis';
import { CATEGORY_INFO, CATEGORY_ORDER, highlightPieces } from './shared/stringCats';
import { downloadBlob, fmtSize, hx } from './shared/format';

const SYNC_LIMIT = 2 * 1024 * 1024;
const STEPS: TriageStep[] = ['hashes', 'structure', 'strings', 'embedded'];

function Sec({ title, sub, children }: { title: string; sub?: ReactNode; children: ReactNode }) {
  return (
    <section className="sw-section">
      <h4>{title}{sub && <span className="muted">{sub}</span>}</h4>
      {children}
    </section>
  );
}

function Perm({ r, w, x }: { r: boolean; w: boolean; x: boolean }) {
  return (
    <span className="sw-perm" aria-label={`${r ? 'read' : ''} ${w ? 'write' : ''} ${x ? 'execute' : ''}`.trim() || 'no access'}>
      <span className={r ? 'on' : ''}>R</span><span className={w ? 'on w' : ''}>W</span><span className={x ? 'on x' : ''}>X</span>
    </span>
  );
}

function StringsBlock({ t }: { t: TriageResult }) {
  const [more, setMore] = useState<Record<string, number>>({});
  const cats = CATEGORY_ORDER.filter((c) => t.strings.byCat[c]?.length);
  if (!cats.length) return <p className="muted sw-small">No string matched a category. That alone can mean packed or encoded data.</p>;
  return (
    <div className="stack">
      {cats.map((c) => {
        const rows = t.strings.byCat[c]!;
        const n = more[c] ?? 8;
        return (
          <details key={c} className="sw-group" open={c === 'flag' || c === 'url' || c === 'registry'}>
            <summary><span className="sw-twisty"><Icon name="chevron" size={12} /></span>{CATEGORY_INFO[c].label} <span className="muted">{rows.length}</span></summary>
            <div style={{ padding: '0 12px 10px' }} className="stack">
              <p className="muted sw-small">{CATEGORY_INFO[c].why}</p>
              <ul className="sw-small mono" style={{ margin: 0, paddingLeft: 0, listStyle: 'none', display: 'flex', flexDirection: 'column', gap: 2 }}>
                {rows.slice(0, n).map((r) => (
                  <li key={`${r.s.offset}-${r.s.encoding}`} className="sw-wrap">
                    <span className="muted">{hx(r.s.offset)} {r.s.encoding === 'ascii' ? 'A' : 'W'} </span>
                    {highlightPieces(r.s.text.slice(0, 300), r.matches.filter((m) => m.end <= 300)).map((p, i) => p.cat === c ? <mark key={i} className={`sw-cat sw-cat-${c}`}>{p.text}</mark> : <span key={i}>{p.text}</span>)}
                  </li>
                ))}
              </ul>
              {rows.length > n && <button type="button" className="btn btn-sm" style={{ alignSelf: 'flex-start' }} onClick={() => setMore({ ...more, [c]: n + 25 })}>Show more ({rows.length - n} left)</button>}
            </div>
          </details>
        );
      })}
    </div>
  );
}

function Results({ t }: { t: TriageResult }) {
  const pe = t.pe;
  const report = useMemo(() => triageReport(t), [t]);
  const sf = securityFlags(pe);
  const oh = pe.optionalHeader;
  const verdictClass = t.verdict.level === 'likely' || t.verdict.level === 'possible' ? 'likely' : t.verdict.level === 'unlikely' ? 'unlikely' : 'unknown';
  return (
    <div className="stack" style={{ gap: 20 }}>
      <Sec title="File">
        <div className="sw-stats">
          <Stat label="Name" value={t.name} mono />
          <Stat label="Size" value={fmtSize(t.size)} />
          <Stat label="Type (magic bytes)" value={t.type[0] ? t.type[0].name : 'unknown'} />
          <Stat label="Imphash" value={pe.imphash || 'none'} mono />
        </div>
        <div className="table-wrap">
          <table className="table">
            <caption className="sr-only">Hashes</caption>
            <tbody>
              {(['md5', 'sha1', 'sha256'] as const).map((k) => (
                <tr key={k}><th scope="row">{k === 'md5' ? 'MD5' : k === 'sha1' ? 'SHA-1' : 'SHA-256'}</th><td className="sw-hash">{t[k]}</td><td style={{ width: 1 }}><CopyButton text={t[k]} /></td></tr>
              ))}
            </tbody>
          </table>
        </div>
      </Sec>

      <div className={`sw-verdict ${verdictClass}`} role="status">
        <div>
          <strong>{t.verdict.summary}</strong>
          {t.verdict.reasons.length > 0 && <ul>{t.verdict.reasons.map((r, i) => <li key={i}>{r}</li>)}</ul>}
          {t.verdict.against.length > 0 && <ul>{t.verdict.against.map((r, i) => <li key={i} className="muted">Against: {r}</li>)}</ul>}
          <p className="muted sw-small" style={{ marginTop: 6 }}>Packing is not a verdict on intent: installers and commercial software are packed too.</p>
        </div>
      </div>

      {pe.isPE && pe.fileHeader && oh ? (
        <Sec title="PE summary">
          <div className="sw-stats">
            <Stat label="Format" value={`${oh.format} ${pe.isDll ? 'DLL' : 'EXE'}${pe.clr ? ', .NET' : ''}`} />
            <Stat label="Machine" value={pe.fileHeader.machineName} />
            <Stat label="Subsystem" value={oh.subsystemName} />
            <Stat label="TimeDateStamp" value={pe.fileHeader.timeDateStampIso?.replace('.000Z', 'Z') ?? hx(pe.fileHeader.timeDateStamp)} title="Set by the linker. Easy to fake." />
            <Stat label="Entry point" value={pe.entryPoint ? `${hx(pe.entryPoint.rva)} (${pe.entryPoint.section ?? 'no section'})` : '-'} mono />
            <Stat label="ImageBase" value={hx(oh.imageBase)} mono />
            <Stat label="ASLR / DEP / CFG" value={`${sf.aslr ? 'yes' : 'no'} / ${sf.nx ? 'yes' : 'no'} / ${sf.cfg ? 'yes' : 'no'}`} />
            <Stat label="TLS callbacks" value={String(pe.tls?.callbacks.length ?? 0)} />
          </div>
        </Sec>
      ) : (
        <p className="note">Not a PE file{pe.errors[0] ? `: ${pe.errors[0]}` : ''}. Hashes, type and strings still apply.</p>
      )}

      {pe.sections.length > 0 && (
        <Sec title="Sections" sub="entropy of the raw bytes, 0 to 8">
          <div className="table-wrap">
            <table className="table">
              <caption className="sr-only">Sections</caption>
              <thead><tr><th scope="col">Name</th><th scope="col">RVA</th><th scope="col">VirtualSize</th><th scope="col">Raw size</th><th scope="col">Access</th><th scope="col">Entropy</th></tr></thead>
              <tbody>
                {pe.sections.map((s) => (
                  <tr key={s.index}>
                    <td className="mono">{s.name}{s.containsEntryPoint && <span className="badge badge-accent" style={{ marginLeft: 6 }}>entry</span>}</td>
                    <td className="num">{hx(s.virtualAddress)}</td><td className="num">{hx(s.virtualSize)}</td>
                    <td className="num">{s.sizeOfRawData ? hx(s.sizeOfRawData) : <span className="muted">0 (memory only)</span>}</td>
                    <td><Perm r={s.readable} w={s.writable} x={s.executable} /></td>
                    <td>
                      {s.sizeOfRawData ? (
                        <span className="row sw-tight" style={{ flexWrap: 'nowrap' }}>
                          <span className="sw-hbar-track" style={{ width: 80 }} aria-hidden="true"><span className={`sw-hbar-fill${s.entropy >= HIGH_ENTROPY ? ' hot' : ''}`} style={{ width: `${(s.entropy / 8) * 100}%` }} /></span>
                          <span className="mono sw-small">{s.entropy.toFixed(2)}</span>
                        </span>
                      ) : <span className="muted">-</span>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Sec>
      )}

      {t.caps && (
        <Sec title="Imports by capability" sub={`${t.caps.totalImports} functions from ${pe.imports.length + pe.delayImports.length} DLLs`}>
          <p className="note note-warn sw-small">{t.caps.caveat} These are possibilities to confirm, not behaviour.</p>
          {t.caps.groups.length ? (
            <div className="table-wrap">
              <table className="table">
                <caption className="sr-only">Imports grouped by capability</caption>
                <thead><tr><th scope="col">Capability</th><th scope="col">Functions</th><th scope="col">ATT&amp;CK (possible)</th></tr></thead>
                <tbody>
                  {t.caps.groups.map((g) => (
                    <tr key={g.category}>
                      <td>{g.label}</td>
                      <td className="mono sw-small">{[...new Set(g.apis.map((a) => a.name))].join(', ')}</td>
                      <td className="mono sw-small">{g.attack.map((a) => a.id).join(', ') || '-'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : <p className="muted sw-small">No import matched the PREMA API notes.</p>}
          {t.caps.notes.map((n, i) => <p key={i} className="note sw-small">{n}</p>)}
        </Sec>
      )}

      {(pe.exports || pe.resources) && (
        <div className="grid-2">
          {pe.exports && (
            <Sec title="Exports" sub={`${pe.exports.functions.length}`}>
              <ul className="mono sw-small" style={{ margin: 0, paddingLeft: 18 }}>
                {pe.exports.functions.slice(0, 40).map((f) => <li key={f.ordinal}>#{f.ordinal} {f.name ?? '(ordinal only)'}{f.forwarder ? ` -> ${f.forwarder}` : ''}</li>)}
              </ul>
            </Sec>
          )}
          {pe.resources && (
            <Sec title="Resources" sub={`${pe.resources.entries.length}`}>
              <ul className="sw-small" style={{ margin: 0, paddingLeft: 18 }}>
                {pe.resources.entries.slice(0, 40).map((e, i) => <li key={i}><span className="mono">{e.typeName}</span> {String(e.name)}: {e.size} bytes, entropy {e.entropy.toFixed(2)}{e.magic[0] ? `, ${e.magic[0].name}` : ''}</li>)}
              </ul>
              {pe.resources.versionInfo && Object.keys(pe.resources.versionInfo.strings).length > 0 && (
                <div className="sw-kv" style={{ marginTop: 8 }}>
                  {Object.entries(pe.resources.versionInfo.strings).flatMap(([k, v]) => [<span key={`k${k}`}>{k}</span>, <span key={`v${k}`}>{v}</span>])}
                </div>
              )}
            </Sec>
          )}
        </div>
      )}

      <Sec title="Strings of interest" sub={`${t.strings.total}${t.strings.capped ? '+' : ''} strings of 5+ characters`}>
        <StringsBlock t={t} />
      </Sec>

      <Sec title="Overlay and embedded files">
        <ul className="sw-small" style={{ margin: 0, paddingLeft: 18 }}>
          {pe.overlay && pe.overlay.size > 0
            ? <li>Overlay at <span className="mono">{hx(pe.overlay.offset)}</span>: {fmtSize(pe.overlay.size)}, entropy {pe.overlay.entropy.toFixed(2)}{pe.overlay.magic[0] ? `, starts like ${pe.overlay.magic[0].name}` : ''}.</li>
            : <li>No overlay: the file ends with its last section.</li>}
          {t.embeddedSkipped && <li>Embedded file scan skipped: the file is over {EMBED_SCAN_LIMIT / 1048576} MB.</li>}
          {t.embedded.map((m, i) => <li key={i}>{m.name} signature at <span className="mono">{hx(m.offset)}</span></li>)}
          {!t.embeddedSkipped && !t.embedded.length && <li>No other file signature found inside.</li>}
        </ul>
      </Sec>

      <Sec title="Anomalies" sub={`${pe.anomalies.length}`}>
        {pe.anomalies.length ? (
          <ul className="sw-anoms">{sortAnomalies(pe.anomalies).map((a, i) => <li key={i}><SeverityBadge s={a.severity} /><span>{a.message}</span></li>)}</ul>
        ) : <p className="muted sw-small">None found.</p>}
      </Sec>

      <Sec title="Triage report" sub="plain text (Markdown)">
        <div className="btn-group">
          <CopyButton text={report} label="Copy report" />
          <button type="button" className="btn btn-sm" onClick={() => downloadBlob(report, `${t.name.replace(/[^\w.-]+/g, '_')}.triage.md`, 'text/markdown')}>Download .md</button>
        </div>
        <pre className="hexgrid sw-report" tabIndex={0} aria-label="Triage report text">{report}</pre>
      </Sec>
    </div>
  );
}

export default function Triage({ config, standalone }: WidgetProps) {
  const { source, sourceKey, setSourceKey } = useSource(config?.sample);
  const small = source.bytes.length <= SYNC_LIMIT;
  const syncResult = useMemo(() => (small ? triageSync(source.name, source.bytes) : null), [small, source.name, source.bytes]);
  const [asyncState, setAsyncState] = useState<{ key: string; step: TriageStep; result: TriageResult | null } | null>(null);
  const [over, setOver] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const live = useRef(0);

  useEffect(() => {
    if (small) return;
    const run = ++live.current;
    setAsyncState({ key: sourceKey, step: 'hashes', result: null });
    runTriage(source.name, source.bytes, (step) => { if (live.current === run) setAsyncState((s) => (s ? { ...s, step } : s)); })
      .then((result) => { if (live.current === run) setAsyncState({ key: sourceKey, step: 'done', result }); })
      .catch((e) => { if (live.current === run) setErr(String(e)); });
  }, [small, sourceKey, source.name, source.bytes]);

  const result = small ? syncResult : asyncState?.key === sourceKey ? asyncState.result : null;
  const step = asyncState?.step ?? 'hashes';

  const onDrop = async (e: DragEvent) => {
    e.preventDefault();
    setOver(false);
    const f = e.dataTransfer.files?.[0];
    if (!f) return;
    setErr(null);
    try {
      const uf = await readUserFile(f);
      setSourceKey(`user:${uf.id}`);
    } catch (x) {
      setErr((x as Error).message);
    }
  };

  return (
    <WidgetShell
      title="Triage workspace"
      sub="A first static look at one file: identity, structure, capabilities, strings and a report."
      controls={<SamplePicker value={sourceKey} onChange={setSourceKey} />}
      foot={`Read-only. Limit ${MAX_FILE_BYTES / 1048576} MB.`}
      className={standalone ? 'sw-standalone' : ''}
    >
      <div className="note note-info sw-caveat" role="note">
        <Icon name="lock" />
        <span><strong>Your file never leaves this browser and is never run.</strong> It is read into this tab's memory only. Nothing is uploaded or saved. Still analyse unknown files inside your lab VM.</span>
      </div>
      <div
        className={`sw-drop${over ? ' over' : ''}`}
        onDragOver={(e) => { e.preventDefault(); setOver(true); }}
        onDragLeave={() => setOver(false)}
        onDrop={onDrop}
      >
        <Icon name="file" />
        <span>Drop a file here, or use <strong>Open your own file</strong> above. Up to {MAX_FILE_BYTES / 1048576} MB.</span>
        <span className="muted sw-small">Now showing: <span className="mono">{source.name}</span> ({fmtSize(source.bytes.length)})</span>
        {err && <span className="sw-error" role="alert">{err}</span>}
      </div>
      {result ? <Results key={sourceKey} t={result} /> : (
        <div className="stack" role="status" aria-live="polite">
          <div className="sw-progress"><span style={{ width: `${((STEPS.indexOf(step) + 1) / (STEPS.length + 1)) * 100}%` }} /></div>
          <span className="sw-small">{STEP_TEXT[step]}…</span>
        </div>
      )}
    </WidgetShell>
  );
}
