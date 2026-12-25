import { useId, useMemo, useRef, useState, type KeyboardEvent, type MouseEvent } from 'react';
import type { WidgetProps } from '../types';
import { WidgetShell, SamplePicker, Segmented, Tabs, LOCAL_NOTE, useElementWidth } from './shared/ui';
import { useSource, getPE, getSampleBytes } from './shared/sources';
import { entropyProfile, packingVerdict, HIGH_ENTROPY, type EntropyProfile } from './shared/analysis';
import { entropyLabel } from '../../engine/bytes';
import type { PEFile } from '../../engine/pe';
import { clamp, fmtSize, hx } from './shared/format';


function sectionAt(p: EntropyProfile, off: number): string {
  if (p.overlay && off >= p.overlay.offset) return 'overlay';
  for (const s of p.sections) if (s.rawSize && off >= s.start && off < s.end) return s.name;
  return p.sections.length ? 'headers' : '';
}

/** Block entropy across the file: one bar per block, section starts as dashed lines. */
export function EntropyChart(props: { profile: EntropyProfile; size: number; name: string; compact?: boolean }) {
  const { profile: p, size } = props;
  const wrap = useRef<HTMLDivElement>(null);
  const VW = useElementWidth(wrap);
  const H = props.compact ? 170 : 220;
  const m = { l: 30, r: 6, t: 20, b: 22 };
  const pw = VW - m.l - m.r;
  const ph = H - m.t - m.b;
  const x = (o: number) => m.l + (size ? (o / size) * pw : 0);
  const y = (h: number) => m.t + (1 - h / 8) * ph;
  const [cur, setCur] = useState<number | null>(null);
  const svg = useRef<SVGSVGElement>(null);
  const tableId = useId();
  const n = p.blocks.length;
  const barW = n ? pw / n : 0;
  const gap = barW >= 4 ? 1 : 0;

  const pick = (e: MouseEvent) => {
    const r = svg.current?.getBoundingClientRect();
    if (!r || !n) return;
    const vx = ((e.clientX - r.left) / r.width) * VW;
    setCur(clamp(Math.floor(((vx - m.l) / pw) * n), 0, n - 1));
  };
  const onKey = (e: KeyboardEvent) => {
    if (!n) return;
    const step = e.shiftKey ? 10 : 1;
    let next: number | null = null;
    if (e.key === 'ArrowRight') next = (cur ?? -1) + step;
    else if (e.key === 'ArrowLeft') next = (cur ?? n) - step;
    else if (e.key === 'Home') next = 0;
    else if (e.key === 'End') next = n - 1;
    else if (e.key === 'Escape') { setCur(null); return; }
    if (next !== null) { e.preventDefault(); setCur(clamp(next, 0, n - 1)); }
  };

  // labels: skip ones that would overlap the previous label
  let lastLabelX = -100;
  const lines = p.boundaries.map((b) => {
    const bx = x(b.offset);
    const show = bx - lastLabelX > 44;
    if (show) lastLabelX = bx;
    return { ...b, bx, show };
  });
  const hiCount = p.blocks.filter((b) => b.entropy >= HIGH_ENTROPY).length;
  const blk = cur !== null ? p.blocks[cur] : null;
  const tipLeft = blk ? clamp((x(blk.offset + blk.size / 2) / VW) * 100, 12, 80) : 0;

  return (
    <div className="sw-chartwrap" ref={wrap}>
      <svg
        ref={svg}
        className="sw-chart"
        viewBox={`0 0 ${VW} ${H}`}
        role="img"
        tabIndex={0}
        aria-label={`Entropy of ${props.name} in ${n} blocks of ${p.blockSize} bytes. Whole file ${p.fileEntropy.toFixed(2)} bits per byte. ${hiCount} block${hiCount === 1 ? '' : 's'} at ${HIGH_ENTROPY} or more. Use the arrow keys to read one block. A table view follows.`}
        aria-describedby={tableId}
        onMouseMove={pick}
        onMouseLeave={() => setCur(null)}
        onKeyDown={onKey}
        onBlur={() => setCur(null)}
      >
        <rect className="band-hi" x={m.l} y={y(8)} width={pw} height={y(HIGH_ENTROPY) - y(8)} />
        <rect className="band-code" x={m.l} y={y(6.5)} width={pw} height={y(4.5) - y(6.5)} />
        {[0, 2, 4, 6, 8].map((v) => (
          <g key={v}>
            <line className="grid" x1={m.l} x2={m.l + pw} y1={y(v)} y2={y(v)} />
            <text x={m.l - 6} y={y(v) + 4} textAnchor="end">{v}</text>
          </g>
        ))}
        {p.blocks.map((b, i) => {
          const bx = x(b.offset);
          const w = Math.max(0.6, x(b.offset + b.size) - bx - gap);
          const top = y(b.entropy);
          return <rect key={i} className={`bar${b.entropy >= HIGH_ENTROPY ? ' hot' : ''}`} x={bx} y={top} width={w} height={Math.max(0, m.t + ph - top)} rx={w > 6 ? 1.5 : 0} />;
        })}
        {lines.map((l, i) => (
          <g key={i}>
            {l.offset > 0 && <line className="secline" x1={l.bx} x2={l.bx} y1={m.t - 4} y2={m.t + ph} />}
            {l.show && <text className="seclabel" x={l.bx + 3} y={m.t - 7}>{l.label}</text>}
          </g>
        ))}
        <line className="ax" x1={m.l} x2={m.l + pw} y1={m.t + ph} y2={m.t + ph} />
        <text x={m.l} y={H - 6}>0x0</text>
        <text x={m.l + pw} y={H - 6} textAnchor="end">{hx(size)} (file end)</text>
        {VW > 420 && <text x={m.l + pw / 2} y={H - 6} textAnchor="middle">file offset</text>}
        {blk && <rect className="hov" x={x(blk.offset)} y={m.t} width={Math.max(1, x(blk.offset + blk.size) - x(blk.offset))} height={ph} />}
      </svg>
      {blk && (
        <div className="sw-tip" style={{ left: `${tipLeft}%`, top: 8, transform: 'translateX(-50%)' }} role="status">
          <strong className="mono">{hx(blk.offset)} to {hx(blk.offset + blk.size - 1)}</strong>
          <div>Entropy <strong>{blk.entropy.toFixed(2)}</strong> bits per byte</div>
          <div>{entropyLabel(blk.entropy)}</div>
          {sectionAt(p, blk.offset) && <div>In: <span className="mono">{sectionAt(p, blk.offset)}</span></div>}
        </div>
      )}
      <details className="sw-details" id={tableId}>
        <summary>Table view of the {n} blocks</summary>
        <div className="table-wrap sw-maxh">
          <table className="table">
            <caption className="sr-only">Entropy per block of {props.name}</caption>
            <thead><tr><th scope="col">Offset</th><th scope="col">Size</th><th scope="col">Entropy</th><th scope="col">Where</th></tr></thead>
            <tbody>
              {p.blocks.slice(0, 600).map((b) => (
                <tr key={b.offset}><td className="num">{hx(b.offset)}</td><td className="num">{b.size}</td><td className="num">{b.entropy.toFixed(3)}</td><td className="mono sw-small">{sectionAt(p, b.offset)}</td></tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </div>
  );
}

/** One horizontal bar per section on a 0..8 scale with the typical bands behind it. */
export function SectionBars({ profile, label }: { profile: EntropyProfile; label: string }) {
  const rows = [...profile.sections.map((s) => ({ key: `s${s.index}`, name: s.name, e: s.entropy, empty: !s.rawSize, note: s.rawSize ? '' : `no bytes in the file (${hx(s.virtualSize)} in memory)` }))];
  if (profile.overlay) rows.push({ key: 'ov', name: 'overlay', e: profile.overlay.entropy, empty: false, note: '' });
  if (!rows.length) return <p className="muted sw-small">Not a PE file, so there are no sections. Whole file: {profile.fileEntropy.toFixed(2)}.</p>;
  return (
    <div className="stack" style={{ gap: 8 }}>
      <div className="sw-hbars" role="list" aria-label={label}>
        {rows.map((r) => (
          <div className="sw-hbar" role="listitem" key={r.key} aria-label={`${r.name}: ${r.empty ? r.note : `${r.e.toFixed(2)} bits per byte, ${entropyLabel(r.e)}`}`}>
            <span className="sw-hbar-name" title={r.name}>{r.name}</span>
            <span className="sw-hbar-track" aria-hidden="true">
              <span className={`sw-hbar-fill${r.e >= HIGH_ENTROPY ? ' hot' : ''}${r.empty ? ' empty' : ''}`} style={{ width: `${(r.e / 8) * 100}%` }} />
            </span>
            <span className="sw-hbar-val">{r.empty ? <span className="muted">none</span> : r.e.toFixed(2)}</span>
          </div>
        ))}
      </div>
      <div className="sw-bandkey" aria-label="Typical values">
        <span><i className="k-low" />0 to 4.5: zeros, text, tables</span>
        <span><i className="k-code" />4.5 to 6.5: normal machine code</span>
        <span><i className="k-hi" />{HIGH_ENTROPY} to 8: compressed or encrypted</span>
      </div>
    </div>
  );
}

export function interpretEntropy(p: EntropyProfile, pe: PEFile): string[] {
  const out: string[] = [];
  out.push(`The whole file has entropy ${p.fileEntropy.toFixed(2)}: ${entropyLabel(p.fileEntropy)}.`);
  const withData = p.sections.filter((s) => s.rawSize > 0);
  if (withData.length) {
    const top = withData.reduce((a, b) => (b.entropy > a.entropy ? b : a));
    out.push(`The highest section is ${top.name} at ${top.entropy.toFixed(2)}.`);
    const hot = withData.filter((s) => s.entropy >= HIGH_ENTROPY);
    const hotRsrc = hot.filter((s) => s.name === '.rsrc');
    const hotOther = hot.filter((s) => s.name !== '.rsrc');
    if (hotOther.length) out.push(`${hotOther.map((s) => s.name).join(', ')} ${hotOther.length > 1 ? 'are' : 'is'} at ${HIGH_ENTROPY} or more: this looks like compressed or encrypted bytes, not normal code.`);
    if (hotRsrc.length) out.push('.rsrc is very high, but resources such as PNG icons are compressed by design. Check what the resources are before you call it packing.');
    const code = withData.filter((s) => s.executable && s.entropy >= 4.5 && s.entropy < 7);
    if (code.length) out.push(`${code.map((s) => s.name).join(', ')} ${code.length > 1 ? 'are' : 'is'} in the normal range for machine code.`);
  }
  const empty = p.sections.filter((s) => !s.rawSize && s.executable && s.virtualSize > 0);
  if (empty.length) out.push(`${empty.map((s) => s.name).join(', ')} is executable but empty in the file: something must fill it in memory at run time.`);
  if (p.overlay) out.push(`The overlay (${fmtSize(p.overlay.size)}) has entropy ${p.overlay.entropy.toFixed(2)}.`);
  if (pe.isPE) out.push(packingVerdict(pe).summary);
  out.push('Entropy is a hint. Confirm it with the imports, the section names and, in the end, by unpacking in a debugger.');
  return out;
}

function OneFile({ config }: { config?: Record<string, string> }) {
  const { source, sourceKey, setSourceKey } = useSource(config?.sample);
  const data = source.bytes;
  const pe = useMemo(() => getPE(data), [data]);
  const [bs, setBs] = useState<0 | 256 | 1024 | 4096>(0);
  const profile = useMemo(() => entropyProfile(data, pe, bs || undefined), [data, pe, bs]);
  const notes = useMemo(() => interpretEntropy(profile, pe), [profile, pe]);
  return (
    <div className="stack">
      <div className="row sw-gap">
        <SamplePicker value={sourceKey} onChange={setSourceKey} />
        <div className="row sw-tight">
          <span className="label" style={{ margin: 0 }}>Block size</span>
          <Segmented label="Block size" value={bs} onChange={setBs} options={[{ value: 0, label: `Auto (${profile.blockSize})` }, { value: 256, label: '256' }, { value: 1024, label: '1024' }, { value: 4096, label: '4096' }]} />
        </div>
      </div>
      <EntropyChart profile={profile} size={data.length} name={source.name} />
      <p className="muted sw-small">Each bar is the Shannon entropy of one block: 0 means every byte is the same, 8 means every byte value is equally common. Hover or use the arrow keys to read a block.</p>
      <div className="grid-2">
        <div className="stack">
          <h4 className="sw-h">Per section (raw bytes in the file)</h4>
          <SectionBars profile={profile} label={`Entropy per section of ${source.name}`} />
        </div>
        <div className="stack">
          <h4 className="sw-h">What it suggests</h4>
          <ul className="sw-small" style={{ margin: 0, paddingLeft: 18, display: 'flex', flexDirection: 'column', gap: 4 }}>
            {notes.map((n, i) => <li key={i}>{n}</li>)}
          </ul>
        </div>
      </div>
    </div>
  );
}

function ComparePanel({ name }: { name: string }) {
  const data = getSampleBytes(name)!;
  const pe = getPE(data);
  const profile = useMemo(() => entropyProfile(data, pe, 512), [data, pe]);
  const v = packingVerdict(pe);
  return (
    <section className="panel" aria-label={name}>
      <div className="panel-head"><span className="mono" style={{ textTransform: 'none', letterSpacing: 0 }}>{name}</span><span>{fmtSize(data.length).split(' (')[0]}</span></div>
      <div className="panel-body stack">
        <EntropyChart profile={profile} size={data.length} name={name} compact />
        <SectionBars profile={profile} label={`Entropy per section of ${name}`} />
        <div className="sw-kv">
          <span>Whole file</span><span className="mono">{profile.fileEntropy.toFixed(2)}</span>
          <span>Sections</span><span className="mono">{pe.sections.map((s) => s.name).join(' ')}</span>
          <span>Imports</span><span>{pe.imports.reduce((n, d) => n + d.functions.length, 0)} functions from {pe.imports.length} DLLs</span>
          <span>Verdict</span><span>{v.summary}</span>
        </div>
      </div>
    </section>
  );
}

function Compare() {
  return (
    <div className="stack">
      <p className="sw-small muted">Same program, two forms. packed.exe is trainer01_fixed.exe (trainer01.exe without ASLR) compressed with UPX. Both charts use 512-byte blocks.</p>
      <div className="sw-compare">
        <ComparePanel name="trainer01.exe" />
        <ComparePanel name="packed.exe" />
      </div>
      <ul className="sw-small" style={{ margin: 0, paddingLeft: 18, display: 'flex', flexDirection: 'column', gap: 4 }}>
        <li>trainer01.exe: .text sits in the normal code range and every other section is lower. This is what an unpacked program looks like.</li>
        <li>packed.exe: almost the whole file is UPX1, with very high entropy. UPX0 has no bytes in the file at all: the stub unpacks the real code into it in memory.</li>
        <li>The import table shrinks too, because the stub loads the real imports itself at run time.</li>
      </ul>
    </div>
  );
}

export default function EntropyViewer({ config, standalone }: WidgetProps) {
  const [tab, setTab] = useState<'one' | 'compare'>(config?.tab === 'compare' ? 'compare' : 'one');
  return (
    <WidgetShell
      title="Entropy viewer"
      sub="How random the bytes look, block by block and per section, computed from the real file."
      foot={LOCAL_NOTE}
      className={standalone ? 'sw-standalone' : ''}
    >
      <Tabs label="Entropy views" value={tab} onChange={setTab} tabs={[{ id: 'one', label: 'One file' }, { id: 'compare', label: 'Normal vs packed' }]} />
      <div className="sw-tabpanel" role="tabpanel">{tab === 'one' ? <OneFile config={config} /> : <Compare />}</div>
    </WidgetShell>
  );
}
