import { useMemo, useRef, useState } from 'react';
import type { WidgetProps } from '../types';
import { WidgetShell, SamplePicker, Tabs, Stat, LOCAL_NOTE, useElementWidth } from './shared/ui';
import { useSource, getPE } from './shared/sources';
import { convertAddress, makeQuestion, checkAnswer, kindName, type AddrKind, type Conversion, type Question } from './addressLogic';
import { sectionFileSpan, sectionRvaSpan, type PEFile } from '../../engine/pe';
import { perms } from './shared/analysis';
import { hx, parseBigAddress } from './shared/format';

const REGION_TEXT: Record<string, string> = {
  header: 'Headers: RVA and offset are the same number.',
  section: 'Inside a section: normal case.',
  'memory-only': 'Memory-only tail: exists after loading, but has no bytes in the file.',
  'file-padding': 'File padding: bytes in the file past VirtualSize. They may not be loaded.',
  overlay: 'Overlay: after the last section. Never loaded into memory.',
  gap: 'A gap: not inside the headers or any section.',
  outside: 'Outside the image.',
  invalid: 'Not convertible.',
};

/** Two lanes, file and memory, with each section linked between them and a marker for the address. */
function LayoutMap({ pe, conv }: { pe: PEFile; conv: Conversion | null }) {
  const oh = pe.optionalHeader!;
  const wrap = useRef<HTMLDivElement>(null);
  const W = useElementWidth(wrap);
  const L = 58;
  const pw = W - L - 10;
  const fileMax = pe.size;
  const memMax = oh.sizeOfImage;
  const fx = (o: number) => L + (Math.min(o, fileMax) / fileMax) * pw;
  const mx = (r: number) => L + (Math.min(r, memMax) / memMax) * pw;
  const fy = 18, my = 96, lh = 22;
  const blocks = pe.sections.map((s, i) => {
    const f = sectionFileSpan(pe, s);
    const m = sectionRvaSpan(pe, s);
    return { s, i, f, m };
  });
  const offMark = conv?.offset ?? null;
  const rvaMark = conv?.rva ?? null;
  return (
    <div ref={wrap}>
    <svg className="sw-chart" viewBox={`0 0 ${W} 140`} role="img" aria-label={`File layout (${hx(fileMax)} bytes) above memory layout (SizeOfImage ${hx(memMax)}). ${conv ? `Marker: offset ${offMark !== null ? hx(offMark) : 'none'}, RVA ${rvaMark !== null ? hx(rvaMark) : 'none'}.` : ''}`}>
      <text x={0} y={fy + 15}>File</text>
      <text x={0} y={my + 15}>Memory</text>
      <rect x={L} y={fy} width={fx(Math.min(oh.sizeOfHeaders, fileMax)) - L} height={lh} rx={3} style={{ fill: 'var(--violet-soft)', stroke: 'var(--border-strong)' }} />
      <rect x={L} y={my} width={mx(oh.sizeOfHeaders) - L} height={lh} rx={3} style={{ fill: 'var(--violet-soft)', stroke: 'var(--border-strong)' }} />
      <polygon points={`${L},${fy + lh} ${fx(oh.sizeOfHeaders)},${fy + lh} ${mx(oh.sizeOfHeaders)},${my} ${L},${my}`} style={{ fill: 'var(--violet-soft)', opacity: 0.5 }} />
      {blocks.map(({ s, i, f, m }) => {
        const fill = i % 2 ? 'var(--teal-soft)' : 'var(--accent-soft)';
        const fw = Math.max(0, fx(f.end) - fx(f.start));
        const mw = Math.max(1, mx(m.end) - mx(m.start));
        const rawEndRva = m.start + s.sizeOfRawData;
        return (
          <g key={s.index}>
            {s.sizeOfRawData > 0 && (
              <>
                <polygon points={`${fx(f.start)},${fy + lh} ${fx(f.end)},${fy + lh} ${mx(Math.min(rawEndRva, m.end))},${my} ${mx(m.start)},${my}`} style={{ fill, opacity: 0.55 }} />
                <rect x={fx(f.start)} y={fy} width={Math.max(1, fw)} height={lh} rx={2} style={{ fill, stroke: 'var(--border-strong)' }} />
              </>
            )}
            <rect x={mx(m.start)} y={my} width={mw} height={lh} rx={2} style={{ fill, stroke: 'var(--border-strong)', strokeDasharray: s.sizeOfRawData ? undefined : '3 2' }} />
            {mw > 34 && <text x={mx(m.start) + 3} y={my + 15} style={{ fill: 'var(--text-2)', fontSize: 10 }}>{s.name}</text>}
            {fw > 34 && <text x={fx(f.start) + 3} y={fy + 15} style={{ fill: 'var(--text-2)', fontSize: 10 }}>{s.name}</text>}
          </g>
        );
      })}
      {pe.overlay && pe.overlay.size > 0 && (
        <rect x={fx(pe.overlay.offset)} y={fy} width={Math.max(1, fx(pe.size) - fx(pe.overlay.offset))} height={lh} rx={2} style={{ fill: 'var(--red-soft)', stroke: 'var(--border-strong)' }} />
      )}
      {offMark !== null && <line x1={fx(offMark)} x2={fx(offMark)} y1={fy - 6} y2={fy + lh + 6} style={{ stroke: 'var(--amber)', strokeWidth: 2 }} />}
      {rvaMark !== null && <line x1={mx(rvaMark)} x2={mx(rvaMark)} y1={my - 6} y2={my + lh + 6} style={{ stroke: 'var(--amber)', strokeWidth: 2 }} />}
      {offMark !== null && rvaMark !== null && <line x1={fx(offMark)} x2={mx(rvaMark)} y1={fy + lh + 6} y2={my - 6} style={{ stroke: 'var(--amber)', strokeWidth: 1, strokeDasharray: '3 3' }} />}
      <text x={L} y={136}>0</text>
      <text x={W - 10} y={136} textAnchor="end">file {hx(fileMax)}, memory {hx(memMax)}</text>
    </svg>
    </div>
  );
}

function Steps({ conv }: { conv: Conversion }) {
  return (
    <ol className="sw-steps">
      {conv.steps.map((s, i) => (
        <li key={i}>{s.text}{s.eq && <><br /><span className="sw-eq">{s.eq}</span></>}</li>
      ))}
    </ol>
  );
}

function SectionTable({ pe, onPick }: { pe: PEFile; onPick: (rva: number) => void }) {
  const oh = pe.optionalHeader!;
  return (
    <div className="table-wrap">
      <table className="table">
        <caption className="sr-only">Section table</caption>
        <thead><tr><th scope="col">Name</th><th scope="col">VirtualAddress</th><th scope="col">VirtualSize</th><th scope="col">PointerToRawData</th><th scope="col">SizeOfRawData</th><th scope="col">R W X</th></tr></thead>
        <tbody>
          <tr>
            <td><button type="button" className="sw-linkbtn" onClick={() => onPick(0x3c)}>headers</button></td>
            <td className="num">0x0</td><td className="num">{hx(oh.sizeOfHeaders)}</td><td className="num">0x0</td><td className="num">{hx(oh.sizeOfHeaders)}</td><td className="num">R--</td>
          </tr>
          {pe.sections.map((s) => (
            <tr key={s.index}>
              <td><button type="button" className="sw-linkbtn mono" onClick={() => onPick(s.virtualAddress + Math.min(0x10, Math.max(0, s.virtualSize - 1)))}>{s.name || '(no name)'}</button></td>
              <td className="num">{hx(s.virtualAddress)}</td><td className="num">{hx(s.virtualSize)}</td>
              <td className="num">{hx(s.pointerToRawData)}</td><td className="num">{hx(s.sizeOfRawData)}</td><td className="num">{perms(s)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function Converter({ pe }: { pe: PEFile }) {
  const oh = pe.optionalHeader!;
  const ep = pe.entryPoint?.rva ?? 0x1000;
  const [from, setFrom] = useState<AddrKind>('rva');
  const [text, setText] = useState<Record<AddrKind, string>>({ offset: '', rva: hx(ep), va: '' });
  const [baseText, setBaseText] = useState(hx(oh.imageBase));
  const base = parseBigAddress(baseText);
  const baseErr = base === null ? 'Type the load address in hex.' : base % 0x10000n !== 0n ? 'Windows loads images at a multiple of 0x10000 (64 KB).' : null;
  const input = parseBigAddress(text[from]);
  const conv = useMemo(() => (input === null ? null : convertAddress(pe, from, input, base ?? oh.imageBase)), [pe, from, input, base, oh.imageBase]);
  const shown = (k: AddrKind) => {
    if (k === from) return text[k];
    if (!conv) return '';
    const v = k === 'offset' ? conv.offset : k === 'rva' ? conv.rva : conv.va;
    return v === null ? '' : hx(v);
  };
  const onType = (k: AddrKind, v: string) => { setFrom(k); setText({ ...text, [k]: v }); };
  const pick = (rva: number) => { setFrom('rva'); setText({ ...text, rva: hx(rva) }); };
  const aslr = oh.dllCharacteristicsFlags.includes('DYNAMIC_BASE');

  return (
    <div className="stack">
      <div className="sw-addr-in">
        {(['offset', 'rva', 'va'] as AddrKind[]).map((k) => (
          <div key={k} className={`field${k === from ? ' from' : ''}`}>
            <label className="label" htmlFor={`ac-${k}`}>{k === 'offset' ? 'File offset' : k === 'rva' ? 'RVA' : 'VA'}{k === from ? ' (you typed this)' : ''}</label>
            <input id={`ac-${k}`} className="input mono" value={shown(k)} placeholder={k === from ? '' : 'not mapped'} spellCheck={false}
              onChange={(e) => onType(k, e.target.value)} onFocus={() => { if (k !== from) { setText({ ...text, [k]: shown(k) }); setFrom(k); } }} />
          </div>
        ))}
        <div className="field">
          <label className="label" htmlFor="ac-base">Loaded at (ImageBase)</label>
          <input id="ac-base" className="input mono" value={baseText} spellCheck={false} onChange={(e) => setBaseText(e.target.value)} />
          {baseErr && <span className="sw-warn">{baseErr}</span>}
        </div>
      </div>
      <p className="muted sw-small">
        {aslr
          ? `This file has DYNAMIC_BASE (ASLR), so Windows may load it somewhere else than ${hx(oh.imageBase)}. Type the base your debugger shows to get the real VAs. RVAs and offsets never change.`
          : `This file has no DYNAMIC_BASE, so it normally loads at ${hx(oh.imageBase)}. You can still try another base to see that only the VA changes.`}
        {' '}<button type="button" className="sw-linkbtn" onClick={() => setBaseText(hx(oh.imageBase))}>Reset base</button>
      </p>
      {text[from].trim() && input === null && <p className="sw-error" role="alert">Type a hex number such as 1000 or 0x401000.</p>}
      {conv && (
        <div className="stack" aria-live="polite">
          <div className="sw-result">
            <Stat label="File offset" value={conv.offset !== null ? hx(conv.offset) : 'none'} mono />
            <Stat label="RVA" value={conv.rva !== null ? hx(conv.rva) : 'none'} mono />
            <Stat label="VA" value={conv.va !== null ? hx(conv.va) : 'none'} mono />
            <Stat label="Where" value={conv.section ? `${conv.section.name}` : conv.region} />
          </div>
          <p className={`note ${conv.note ? 'note-warn' : 'note-info'} sw-small`}>{REGION_TEXT[conv.region]}{conv.note ? ` ${conv.note}` : ''}</p>
          <h4 className="sw-h">Working</h4>
          <Steps conv={conv} />
        </div>
      )}
      <LayoutMap pe={pe} conv={conv} />
      <h4 className="sw-h">Section table <span className="muted">(click a name to use its start)</span></h4>
      <SectionTable pe={pe} onPick={pick} />
      <div className="row sw-tight sw-small">
        <span className="muted">Try a case:</span>
        <button type="button" className="sw-linkbtn" onClick={() => pick(0x3c)}>header</button>
        {pe.entryPoint && <button type="button" className="sw-linkbtn" onClick={() => pick(pe.entryPoint!.rva)}>entry point</button>}
        {(() => {
          const t = pe.sections.find((s) => s.virtualSize > s.sizeOfRawData);
          return t ? <button type="button" className="sw-linkbtn" onClick={() => pick(t.virtualAddress + t.sizeOfRawData + (t.sizeOfRawData ? 0 : 4))}>memory-only tail ({t.name})</button> : null;
        })()}
        {(() => {
          const t = pe.sections.find((s) => s.sizeOfRawData > s.virtualSize && s.virtualSize > 0);
          return t ? <button type="button" className="sw-linkbtn" onClick={() => { setFrom('offset'); setText({ ...text, offset: hx(t.pointerToRawData + t.virtualSize + 2) }); }}>file padding ({t.name})</button> : null;
        })()}
        {pe.overlay && pe.overlay.size > 0 && <button type="button" className="sw-linkbtn" onClick={() => { setFrom('offset'); setText({ ...text, offset: hx(pe.overlay!.offset + 0x10) }); }}>overlay</button>}
      </div>
    </div>
  );
}

function Practice({ pe }: { pe: PEFile }) {
  const [q, setQ] = useState<Question | null>(() => makeQuestion(pe));
  const [answer, setAnswer] = useState('');
  const [result, setResult] = useState<null | boolean>(null);
  const [score, setScore] = useState({ right: 0, total: 0 });
  if (!q) return <p className="muted">This file has no sections with data, so no practice questions can be made.</p>;
  const next = () => { setQ(makeQuestion(pe)); setAnswer(''); setResult(null); };
  const check = () => {
    const ok = checkAnswer(q, answer);
    setResult(ok);
    setScore((s) => ({ right: s.right + (ok ? 1 : 0), total: s.total + 1 }));
  };
  const oh = pe.optionalHeader!;
  return (
    <div className="stack">
      <div className="sw-quiz">
        <p className="sw-quiz-q">
          Convert {kindName(q.from)} <span className="mono">{hx(q.input)}</span> to a <strong>{kindName(q.to)}</strong>.
        </p>
        <p className="muted sw-small">Use the section table below. ImageBase is <span className="mono">{hx(oh.imageBase)}</span>. If the address has no bytes in the file, answer "none".</p>
        <form className="row sw-tight" onSubmit={(e) => { e.preventDefault(); if (result === null) check(); else next(); }}>
          <label className="sr-only" htmlFor="ac-ans">Your answer</label>
          <input id="ac-ans" className="input mono sw-narrow3" value={answer} onChange={(e) => setAnswer(e.target.value)} disabled={result !== null} spellCheck={false} placeholder="0x..." />
          {result === null
            ? <button type="submit" className="btn btn-primary btn-sm" disabled={!answer.trim()}>Check</button>
            : <button type="submit" className="btn btn-sm">Next question</button>}
          {result === null && <button type="button" className="btn btn-ghost btn-sm" onClick={() => setResult(false)}>Show the answer</button>}
          <span className="muted sw-small">Score {score.right} / {score.total}</span>
        </form>
        {result !== null && (
          <div className="stack" role="status">
            <p className={`note ${result ? 'note-ok' : 'note-bad'}`}>
              {result ? 'Correct.' : 'Not quite.'} The answer is <span className="mono">{q.answer === null ? 'none' : hx(q.answer)}</span>.
            </p>
            <Steps conv={q.conv} />
          </div>
        )}
      </div>
      <SectionTable pe={pe} onPick={() => undefined} />
    </div>
  );
}

export default function AddressConverter({ config, standalone }: WidgetProps) {
  const { source, sourceKey, setSourceKey } = useSource(config?.sample);
  const pe = useMemo(() => getPE(source.bytes), [source.bytes]);
  const [tab, setTab] = useState<'convert' | 'practice'>(config?.tab === 'practice' ? 'practice' : 'convert');
  return (
    <WidgetShell
      title="Address converter"
      sub="File offset, RVA and VA, worked out with the real section table."
      controls={<SamplePicker value={sourceKey} onChange={setSourceKey} />}
      foot={LOCAL_NOTE}
      className={standalone ? 'sw-standalone' : ''}
    >
      {!pe.isPE || !pe.optionalHeader ? (
        <p className="note note-warn">{source.name} is not a PE file, so it has no section table to convert with.</p>
      ) : (
        <>
          <div className="note sw-small">
            <span className="mono">VA = ImageBase + RVA</span> and <span className="mono">offset = RVA - section VirtualAddress + section PointerToRawData</span>
          </div>
          <Tabs label="Address converter modes" value={tab} onChange={setTab} tabs={[{ id: 'convert', label: 'Convert' }, { id: 'practice', label: 'Practice' }]} />
          <div className="sw-tabpanel" role="tabpanel" key={sourceKey}>
            {tab === 'convert' ? <Converter pe={pe} /> : <Practice pe={pe} />}
          </div>
        </>
      )}
    </WidgetShell>
  );
}
