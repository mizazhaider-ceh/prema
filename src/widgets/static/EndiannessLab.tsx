import { useMemo, useState } from 'react';
import type { WidgetProps } from '../types';
import { WidgetShell, Segmented, Tabs } from './shared/ui';
import { parseNumber } from './baseLogic';
import { parseHexInput, utf8Encode } from '../../engine/bytes';
import { b2, parseBigAddress, printable, readUint, toSignedBig } from './shared/format';

type Size = 2 | 4 | 8;

function bytesOf(v: bigint, size: Size): number[] {
  const be: number[] = [];
  for (let i = size - 1; i >= 0; i--) be.push(Number((v >> BigInt(i * 8)) & 0xffn));
  return be;
}

function MemoryRow(props: { base: bigint; bytes: number[]; label: string; tone: string }) {
  return (
    <div className="sw-endrow">
      <div className="sw-endlabel">{props.label}</div>
      <div className="sw-memrow" role="list" aria-label={props.label}>
        {props.bytes.map((b, i) => (
          <div className={`sw-memcell ${props.tone}`} role="listitem" key={i} aria-label={`address 0x${(props.base + BigInt(i)).toString(16)}: ${b2(b)}`}>
            <span className="sw-memaddr mono">{(props.base + BigInt(i)).toString(16).toUpperCase().padStart(8, '0')}</span>
            <span className="sw-membyte mono">{b2(b)}</span>
            <span className="sw-memchar mono">{printable(b)}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

function ValueToBytes() {
  const [text, setText] = useState('0x12345678');
  const [size, setSize] = useState<Size>(4);
  const [baseText, setBaseText] = useState('0019FF30');
  const parsed = useMemo(() => {
    const isHex = /^0x|[a-f]|h$/i.test(text.trim());
    return parseNumber(text, isHex ? 16 : 10, (size * 8) as 16 | 32 | 64);
  }, [text, size]);
  const base = parseBigAddress(baseText) ?? 0x19ff30n;
  const v = parsed.value ?? 0n;
  const be = bytesOf(v, size);
  const le = [...be].reverse();
  return (
    <div className="stack">
      <div className="row">
        <div className="field sw-grow">
          <label className="label" htmlFor="end-val">Value (hex with 0x, or decimal; negative is fine)</label>
          <input id="end-val" className="input mono" value={text} onChange={(e) => setText(e.target.value)} spellCheck={false} />
        </div>
        <div className="field">
          <span className="label">Size</span>
          <Segmented label="Size" value={size} onChange={setSize} options={[{ value: 2, label: 'WORD 2' }, { value: 4, label: 'DWORD 4' }, { value: 8, label: 'QWORD 8' }]} />
        </div>
        <div className="field">
          <label className="label" htmlFor="end-base">Start address</label>
          <input id="end-base" className="input mono sw-narrow2" value={baseText} onChange={(e) => setBaseText(e.target.value)} spellCheck={false} />
        </div>
      </div>
      {parsed.error && <span className="sw-error" role="alert">{parsed.error}</span>}
      {parsed.truncated && <span className="sw-warn">Too big for {size} bytes: only the low {size * 8} bits are kept.</span>}
      <p className="mono">Value: 0x{v.toString(16).toUpperCase().padStart(size * 2, '0')} = {v.toString()}{toSignedBig(v, size * 8) < 0n ? ` (signed ${toSignedBig(v, size * 8)})` : ''}</p>
      <MemoryRow base={base} bytes={le} label="Little-endian (x86, x64): lowest byte first" tone="tone-le" />
      <MemoryRow base={base} bytes={be} label="Big-endian (network order, some file formats): highest byte first" tone="tone-be" />
      <p className="note">
        A hex dump of x86 memory at 0x{base.toString(16).toUpperCase()} shows <span className="mono">{le.map(b2).join(' ')}</span>.
        Read it right to left to get the number back: <span className="mono">{be.map(b2).join('')}</span>.
      </p>
    </div>
  );
}

function BytesToValue() {
  const [hexIn, setHexIn] = useState('00 10 40 00');
  const p = useMemo(() => parseHexInput(hexIn), [hexIn]);
  const rows = ([2, 4, 8] as Size[]).map((n) => {
    const le = readUint(p.bytes, 0, n, true);
    const be = readUint(p.bytes, 0, n, false);
    return { n, le, be };
  });
  return (
    <div className="stack">
      <div className="field">
        <label className="label" htmlFor="end-bytes">Bytes as they appear in a hex dump</label>
        <input id="end-bytes" className="input mono" value={hexIn} onChange={(e) => setHexIn(e.target.value)} spellCheck={false} />
        {p.error && <span className="sw-error" role="alert">{p.error}</span>}
      </div>
      <div className="table-wrap">
        <table className="table">
          <caption className="sr-only">The first bytes read as numbers</caption>
          <thead><tr><th scope="col">Read the first</th><th scope="col">Little-endian (x86)</th><th scope="col">Big-endian</th></tr></thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.n}>
                <th scope="row">{r.n} bytes ({{ 2: 'WORD', 4: 'DWORD', 8: 'QWORD' }[r.n]})</th>
                <td className="num">{r.le === null ? <span className="muted">need {r.n} bytes</span> : <>0x{r.le.toString(16).toUpperCase().padStart(r.n * 2, '0')} <span className="muted">= {r.le.toString()}</span></>}</td>
                <td className="num">{r.be === null ? <span className="muted">need {r.n} bytes</span> : <>0x{r.be.toString(16).toUpperCase().padStart(r.n * 2, '0')} <span className="muted">= {r.be.toString()}</span></>}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="muted sw-small">Try <button type="button" className="sw-linkbtn mono" onClick={() => setHexIn('80 00 00 00')}>80 00 00 00</button> (e_lfanew of trainer01.exe) or <button type="button" className="sw-linkbtn mono" onClick={() => setHexIn('4C 01')}>4C 01</button> (Machine = 0x014C, i386).</p>
    </div>
  );
}

function StringsVsNumbers() {
  const [text, setText] = useState('calc');
  const [dw, setDw] = useState('0x6C6C6163');
  const bytes = utf8Encode(text).subarray(0, 8);
  const padded = new Uint8Array(4);
  padded.set(bytes.subarray(0, 4));
  const asDword = readUint(padded, 0, 4, true)!;
  const dv = parseBigAddress(dw) ?? 0n;
  const dbytes = bytesOf(dv & 0xffffffffn, 4).reverse();
  return (
    <div className="grid-2">
      <div className="stack">
        <h4 className="sw-h">A string read as a number</h4>
        <div className="field">
          <label className="label" htmlFor="svn-text">Text (first 4 characters used)</label>
          <input id="svn-text" className="input" value={text} onChange={(e) => setText(e.target.value)} maxLength={8} />
        </div>
        <p>Bytes in memory: <span className="mono">{Array.from(padded, b2).join(' ')}</span></p>
        <p>Read as a little-endian DWORD: <span className="mono">0x{asDword.toString(16).toUpperCase().padStart(8, '0')}</span></p>
        <p className="note">A disassembler shows a 4-character compare as <span className="mono">cmp eax, {asDword.toString(16).toUpperCase().padStart(8, '0')}h</span>. The characters look reversed because the number's lowest byte is the first character.</p>
      </div>
      <div className="stack">
        <h4 className="sw-h">A number constant that is really text</h4>
        <div className="field">
          <label className="label" htmlFor="svn-dw">DWORD constant from an instruction</label>
          <input id="svn-dw" className="input mono" value={dw} onChange={(e) => setDw(e.target.value)} spellCheck={false} />
        </div>
        <p>Stored in memory: <span className="mono">{dbytes.map(b2).join(' ')}</span> = "<span className="mono">{dbytes.map(printable).join('')}</span>"</p>
        <p className="note">Malware builds "stack strings" with moves like <span className="mono">mov dword ptr [ebp-8], {dv.toString(16).toUpperCase()}h</span>. A strings tool never sees them; rebuild the bytes in memory order to read them.</p>
      </div>
    </div>
  );
}

export default function EndiannessLab({ standalone }: WidgetProps) {
  const [tab, setTab] = useState<'v2b' | 'b2v' | 'svn'>('v2b');
  return (
    <WidgetShell className={standalone ? 'sw-standalone' : ''} title="Endianness lab" sub="How multi-byte numbers are laid out in memory, both ways round.">
      <Tabs
        label="Endianness views"
        value={tab}
        onChange={setTab}
        tabs={[{ id: 'v2b', label: 'Value to bytes' }, { id: 'b2v', label: 'Bytes to value' }, { id: 'svn', label: 'Strings vs numbers' }]}
      />
      <div className="sw-tabpanel" role="tabpanel">
        {tab === 'v2b' && <ValueToBytes />}
        {tab === 'b2v' && <BytesToValue />}
        {tab === 'svn' && <StringsVsNumbers />}
      </div>
    </WidgetShell>
  );
}
