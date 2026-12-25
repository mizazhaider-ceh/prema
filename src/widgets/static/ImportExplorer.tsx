import { useMemo, useState } from 'react';
import type { WidgetProps } from '../types';
import { WidgetShell, SamplePicker, Tabs, Icon, Stat, LOCAL_NOTE } from './shared/ui';
import { useSource, getPE, sampleKey } from './shared/sources';
import { analyzeStrings } from './shared/analysis';
import { classifyImports, lookupApi, CATEGORY_LABELS, type ApiInfo, type AttackRef, type PEFile } from '../../engine/pe';
import { hx } from './shared/format';

type Tab = 'cap' | 'dll' | 'exports';

const CONF_TEXT: Record<AttackRef['confidence'], string> = {
  standard: 'common mapping',
  possible: 'one possible use',
  'needs-context': 'only with the right arguments',
};
const INTEREST_TEXT: Record<ApiInfo['interest'], string> = { high: 'high interest', medium: 'medium interest', low: 'low interest' };

export interface Picked { dll: string; name: string; delayLoad: boolean }

const DYN = ['LoadLibraryA', 'LoadLibraryW', 'LoadLibraryExA', 'LoadLibraryExW', 'LdrLoadDll'];

/** Imported names, and API names found in strings that are not imported (possible run-time imports). */
export function hiddenImportHints(pe: PEFile): { dynamic: boolean; names: string[] } {
  const imported = new Set([...pe.imports, ...pe.delayImports].flatMap((d) => d.functions.map((f) => f.name ?? '')));
  const dynamic = DYN.some((n) => imported.has(n)) && imported.has('GetProcAddress');
  const scan = analyzeStrings(pe.bytes, null, { min: 5, encodings: ['ascii', 'utf-16le'], max: 50000 });
  const names = new Set<string>();
  for (const r of scan.rows) {
    if (!r.cats.includes('api')) continue;
    const t = r.s.text.trim();
    if (!imported.has(t) && !imported.has(t + 'A') && !imported.has(t + 'W')) names.add(t);
  }
  return { dynamic, names: [...names].slice(0, 40) };
}

function Detail({ pick }: { pick: Picked | null }) {
  if (!pick) return <p className="muted sw-small">Pick a function to read what it does and why an analyst cares.</p>;
  const info = lookupApi(pick.name);
  return (
    <article className="sw-card" aria-label={`Function ${pick.name}`}>
      <h4 className="mono">{pick.name}</h4>
      <dl>
        <dt>From</dt><dd className="mono">{pick.dll}{pick.delayLoad ? ' (delay-load)' : ''}</dd>
        {info ? (
          <>
            <dt>What it does</dt><dd>{info.description}</dd>
            <dt>Why look</dt><dd>{info.whyCare}</dd>
            <dt>Groups</dt><dd>{info.categories.map((c) => CATEGORY_LABELS[c]).join(', ')}</dd>
            <dt>Interest</dt><dd><span className={`sw-dot i-${info.interest}`} aria-hidden="true" /> {INTEREST_TEXT[info.interest]} on its own</dd>
            <dt>ATT&amp;CK</dt>
            <dd>
              {info.attack?.length ? info.attack.map((a) => (
                <div key={a.id}><span className="mono">{a.id}</span> {a.name} <span className="muted">({CONF_TEXT[a.confidence]}{a.note ? `: ${a.note}` : ''})</span></div>
              )) : <span className="muted">No standard technique for this API alone.</span>}
            </dd>
          </>
        ) : (
          <><dt>Notes</dt><dd className="muted">Not in the PREMA API notes. Look it up in the Win32 API reference.</dd></>
        )}
      </dl>
      <p className="muted sw-small">This is a possibility, not a behaviour. Find the calls in a disassembler (cross-references to the IAT slot) and check the arguments.</p>
    </article>
  );
}

function ApiButton({ dll, name, delayLoad, pick, setPick }: Picked & { pick: Picked | null; setPick: (p: Picked) => void }) {
  const info = lookupApi(name);
  const on = pick?.name === name && pick.dll === dll;
  return (
    <li>
      <button type="button" className="sw-api" aria-pressed={on} onClick={() => setPick({ dll, name, delayLoad })}>
        <span className={`sw-dot i-${info?.interest ?? 'low'}`} aria-hidden="true" />
        <span className="mono">{name}</span>
        <span className="muted">{dll}{delayLoad ? ', delay-load' : ''}</span>
        {info?.attack?.map((a) => <span key={a.id} className="badge" title={`${a.name} (${CONF_TEXT[a.confidence]})`}>{a.id}</span>)}
        <span className="sr-only">{info ? INTEREST_TEXT[info.interest] : 'no notes'}</span>
      </button>
    </li>
  );
}

export default function ImportExplorer({ config, standalone }: WidgetProps) {
  const { source, sourceKey, setSourceKey } = useSource(config?.sample);
  const pe = useMemo(() => getPE(source.bytes), [source.bytes]);
  const report = useMemo(() => classifyImports(pe), [pe]);
  const hidden = useMemo(() => hiddenImportHints(pe), [pe]);
  const [tab, setTab] = useState<Tab>(config?.tab === 'dll' ? 'dll' : config?.tab === 'exports' ? 'exports' : 'cap');
  const [q, setQ] = useState('');
  const [onlyInteresting, setOnlyInteresting] = useState(false);
  const [pick, setPick] = useState<Picked | null>(null);
  const ql = q.trim().toLowerCase();
  const keep = (name: string) => {
    if (ql && !name.toLowerCase().includes(ql)) return false;
    if (onlyInteresting) { const i = lookupApi(name)?.interest; return i === 'medium' || i === 'high'; }
    return true;
  };
  const dlls = [...pe.imports, ...pe.delayImports];
  const nFunc = report.totalImports;

  return (
    <WidgetShell
      title="Import explorer"
      sub={`What ${source.name} asks Windows for, grouped by DLL and by capability.`}
      controls={<SamplePicker value={sourceKey} onChange={(k) => { setSourceKey(k); setPick(null); }} />}
      foot={LOCAL_NOTE}
      className={standalone ? 'sw-standalone' : ''}
    >
      <div className="note note-warn sw-caveat" role="note">
        <Icon name="alert" />
        <span><strong>{report.caveat}</strong> Imports suggest what is possible. They do not prove behaviour: confirm with cross-references in a disassembler and with dynamic analysis.</span>
      </div>
      <div className="sw-stats">
        <Stat label="DLLs" value={String(dlls.length)} />
        <Stat label="Functions" value={String(nFunc)} />
        <Stat label="With PREMA notes" value={`${report.matched} of ${nFunc}`} />
        <Stat label="Imphash" value={pe.imphash || 'none'} mono />
      </div>
      {(hidden.dynamic || hidden.names.length > 0) && (
        <div className="note note-info sw-small stack" style={{ gap: 4 }}>
          {hidden.dynamic && <span><strong>Hidden imports are possible.</strong> This file imports LoadLibrary and GetProcAddress, so it can load more functions by name at run time. Those never appear in the import table.</span>}
          {hidden.names.length > 0 && <span>API names in the strings that are not imported: <span className="mono">{hidden.names.join(', ')}</span>. They may be resolved at run time, or just be text.</span>}
        </div>
      )}
      {report.notes.map((n, i) => <p key={i} className="note sw-small">{n}</p>)}
      <Tabs label="Import views" value={tab} onChange={setTab} tabs={[{ id: 'cap', label: 'By capability' }, { id: 'dll', label: 'By DLL' }, { id: 'exports', label: `Exports${pe.exports ? ` (${pe.exports.functions.length})` : ''}` }]} />
      <div className="sw-tabpanel" role="tabpanel">
        {tab !== 'exports' && (
          <div className="row sw-gap">
            <div className="field sw-grow">
              <label className="label" htmlFor="ie-q">Filter functions</label>
              <input id="ie-q" className="input mono" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Reg, Internet, Virtual" spellCheck={false} />
            </div>
            <label className="check"><input type="checkbox" checked={onlyInteresting} onChange={(e) => setOnlyInteresting(e.target.checked)} /> Medium and high interest only</label>
          </div>
        )}
        {tab === 'cap' && (
          <div className="sw-imp-layout">
            <div>
              {nFunc === 0 && <p className="muted">No imports. A program like this finds its APIs at run time.</p>}
              {report.groups.map((g, gi) => {
                const apis = g.apis.filter((a) => keep(a.name));
                if (!apis.length) return null;
                return (
                  <details key={g.category} className="sw-group" open={gi < 4 || !!ql}>
                    <summary>
                      <span className="sw-twisty"><Icon name="chevron" size={12} /></span>
                      {g.label} <span className="muted">{apis.length} function{apis.length === 1 ? '' : 's'}</span>
                      {g.attack.map((a) => <span key={a.id} className="badge" title={`${a.name} (${CONF_TEXT[a.confidence]})`}>{a.id}</span>)}
                    </summary>
                    <ul className="sw-apilist">{apis.map((a) => <ApiButton key={`${a.dll}:${a.name}`} {...a} pick={pick} setPick={setPick} />)}</ul>
                  </details>
                );
              })}
              {report.unknown.filter((u) => keep(u.name)).length > 0 && (
                <details className="sw-group">
                  <summary><span className="sw-twisty"><Icon name="chevron" size={12} /></span>Not in the notes <span className="muted">{report.unknown.filter((u) => keep(u.name)).length} functions, mostly C runtime helpers</span></summary>
                  <ul className="sw-apilist">{report.unknown.filter((u) => keep(u.name)).map((u) => <ApiButton key={`${u.dll}:${u.name}`} {...u} pick={pick} setPick={setPick} />)}</ul>
                </details>
              )}
              <p className="muted sw-small" style={{ marginTop: 8 }}>ATT&amp;CK ids are shown as text only where the link is common. One API can serve many purposes.</p>
            </div>
            <div className="sw-sticky"><Detail pick={pick} /></div>
          </div>
        )}
        {tab === 'dll' && (
          <div className="sw-imp-layout">
            <div>
              {dlls.map((d) => {
                const fns = d.functions.map((f) => f.name ?? f.ordinalName ?? `ord${f.ordinal}`).filter(keep);
                if (!fns.length) return null;
                return (
                  <details key={`${d.dll}-${d.descriptorOffset}-${d.delayLoad}`} className="sw-group" open={dlls.length <= 4 || !!ql}>
                    <summary>
                      <span className="sw-twisty"><Icon name="chevron" size={12} /></span>
                      <span className="mono">{d.dll}</span>
                      <span className="muted">{fns.length} function{fns.length === 1 ? '' : 's'}{d.delayLoad ? ', delay-load' : ''}</span>
                    </summary>
                    <ul className="sw-apilist">{fns.map((n) => <ApiButton key={n} dll={d.dll} name={n} delayLoad={d.delayLoad} pick={pick} setPick={setPick} />)}</ul>
                  </details>
                );
              })}
            </div>
            <div className="sw-sticky"><Detail pick={pick} /></div>
          </div>
        )}
        {tab === 'exports' && (
          pe.exports ? (
            <div className="stack">
              <p className="sw-small">Functions this file offers to other programs. Names like Install, ServiceMain or DllRegisterServer hint at how the DLL is meant to be used.</p>
              <div className="sw-stats">
                <Stat label="DLL name in the table" value={pe.exports.dllName ?? '-'} mono />
                <Stat label="Ordinal base" value={String(pe.exports.base)} />
              </div>
              <div className="table-wrap">
                <table className="table">
                  <caption className="sr-only">Exports of {source.name}</caption>
                  <thead><tr><th scope="col">Ordinal</th><th scope="col">Name</th><th scope="col">RVA</th><th scope="col">Note</th></tr></thead>
                  <tbody>
                    {pe.exports.functions.map((f) => (
                      <tr key={f.ordinal}>
                        <td className="num">{f.ordinal}</td>
                        <td className="mono">{f.name ?? <span className="muted">(none)</span>}</td>
                        <td className="num">{hx(f.rva)}</td>
                        <td className="sw-small">{f.forwarder ? `Forwarded to ${f.forwarder}: the loader uses that DLL's function instead.` : !f.name ? 'Exported by ordinal only: callers must use GetProcAddress with the number.' : f.section ? `Code in ${f.section}.` : ''}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          ) : (
            <div className="stack">
              <p className="muted">{source.name} has no export table{pe.isDll ? '. A DLL without exports can still run code from DllMain.' : '. That is normal for an EXE.'}</p>
              <p><button type="button" className="btn btn-sm" onClick={() => setSourceKey(sampleKey('helper.dll'))}>Open helper.dll</button></p>
            </div>
          )
        )}
      </div>
    </WidgetShell>
  );
}
