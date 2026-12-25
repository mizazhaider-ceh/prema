import { useMemo, useState } from 'react';
import type { WidgetProps } from '../types';
import { WidgetShell, Tabs, Segmented, CopyButton } from './shared/ui';
import { base64Groups, charBreakdown, encodeAll, type CharInfo } from './encodingLogic';
import { base64Decode, base64Encode, bytesToText, parseHexInput, utf8Encode, xorBruteForce, xorBytes, shannonEntropy } from '../../engine/bytes';
import { b2, bytesHex, printable } from './shared/format';

type Tab = 'bytes' | 'base64' | 'xor' | 'hex';

function ByteList({ bytes, mark }: { bytes: number[] | Uint8Array; mark?: (i: number, b: number) => string }) {
  return (
    <span className="mono sw-bytes">
      {Array.from(bytes, (b, i) => (
        <span key={i} className={`sw-byte${b === 0 ? ' zero' : ''} ${mark?.(i, b) ?? ''}`}>{b2(b)}</span>
      ))}
    </span>
  );
}

function showChar(c: CharInfo): string {
  if (c.terminator) return '\\0';
  if (c.char === ' ') return '␠';
  if (c.codePoint < 0x20) return `\\x${b2(c.codePoint)}`;
  return c.char;
}

function BytesTab() {
  const [text, setText] = useState('calc é 😀');
  const [nul, setNul] = useState(true);
  const chars = useMemo(() => charBreakdown(text, nul), [text, nul]);
  const enc = useMemo(() => encodeAll(text, nul), [text, nul]);
  const rows: { name: string; bytes: Uint8Array; note: string }[] = [
    { name: 'ASCII', bytes: enc.ascii, note: enc.nonAscii ? `${enc.nonAscii} character${enc.nonAscii > 1 ? 's are' : ' is'} not ASCII and became 3F ("?")` : '1 byte per character' },
    { name: 'UTF-8', bytes: enc.utf8, note: '1 to 4 bytes per character; ASCII stays 1 byte' },
    { name: 'UTF-16LE', bytes: enc.utf16le, note: 'Windows "wide" strings (W APIs, L"..."): 2 bytes per unit, low byte first' },
    { name: 'UTF-16BE', bytes: enc.utf16be, note: 'Same units, high byte first (rare on Windows)' },
  ];
  return (
    <div className="stack">
      <div className="field">
        <label className="label" htmlFor="enc-text">Text</label>
        <input id="enc-text" className="input" value={text} onChange={(e) => setText(e.target.value)} spellCheck={false} />
      </div>
      <label className="check">
        <input type="checkbox" checked={nul} onChange={(e) => setNul(e.target.checked)} /> Add the null terminator C adds to string literals
      </label>
      <div className="table-wrap">
        <table className="table sw-enc-table">
          <caption className="sr-only">Bytes for each character</caption>
          <thead>
            <tr><th scope="col">Char</th><th scope="col">Code point</th><th scope="col">ASCII</th><th scope="col">UTF-8</th><th scope="col">UTF-16LE</th><th scope="col">UTF-16BE</th></tr>
          </thead>
          <tbody>
            {chars.map((c, i) => (
              <tr key={i} className={c.terminator ? 'sw-term' : ''}>
                <td className="sw-char">{showChar(c)}</td>
                <td className="num">{c.label}</td>
                <td className="num">{c.ascii === null ? <span className="badge badge-amber" title="Not representable in ASCII">not ASCII</span> : b2(c.ascii)}</td>
                <td className="num"><ByteList bytes={c.utf8} /> {c.utf8.length > 1 && <span className="muted">({c.utf8.length} bytes)</span>}</td>
                <td className="num"><ByteList bytes={c.utf16le} /> {c.utf16le.length > 2 && <span className="muted">(surrogate pair)</span>}</td>
                <td className="num"><ByteList bytes={c.utf16be} /></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="stack">
        {rows.map((r) => (
          <div key={r.name} className="sw-encrow">
            <div className="sw-encrow-head">
              <strong>{r.name}</strong>
              <span className="muted">{r.bytes.length} bytes. {r.note}</span>
              <CopyButton text={bytesHex(r.bytes)} label="Copy hex" className="btn btn-sm btn-ghost" />
            </div>
            <div className="hexgrid"><ByteList bytes={r.bytes} /></div>
          </div>
        ))}
      </div>
      <p className="note">
        In a hex view, UTF-16LE text looks like <span className="mono">c.a.l.c.</span>: every second byte is 00. A UNICODE_STRING
        stores its Length in bytes: here {enc.utf16le.length - (nul ? 2 : 0)} bytes for {text.length} UTF-16 units.
      </p>
    </div>
  );
}

function Base64Tab() {
  const [mode, setMode] = useState<'encode' | 'decode'>('encode');
  const [text, setText] = useState('Man');
  const [b64, setB64] = useState('aHR0cDovL3VwZGF0ZS5leGFtcGxlLmNvbS9jaGVjaw==');
  const encBytes = useMemo(() => utf8Encode(text), [text]);
  const dec = useMemo(() => base64Decode(b64), [b64]);
  const bytes = mode === 'encode' ? encBytes : dec.bytes;
  const groups = useMemo(() => base64Groups(bytes, 24), [bytes]);
  const out = mode === 'encode' ? base64Encode(encBytes) : bytesToText(dec.bytes, 'utf-8');
  return (
    <div className="stack">
      <Segmented label="Direction" value={mode} onChange={setMode} options={[{ value: 'encode', label: 'Text to Base64' }, { value: 'decode', label: 'Base64 to bytes' }]} />
      {mode === 'encode' ? (
        <div className="field">
          <label className="label" htmlFor="b64-in">Text (encoded as UTF-8 first)</label>
          <input id="b64-in" className="input" value={text} onChange={(e) => setText(e.target.value)} spellCheck={false} />
        </div>
      ) : (
        <div className="field">
          <label className="label" htmlFor="b64-dec">Base64 text</label>
          <textarea id="b64-dec" className="textarea mono" value={b64} onChange={(e) => setB64(e.target.value)} spellCheck={false} />
          {dec.error && <span className="sw-error" role="alert">{dec.error}</span>}
        </div>
      )}
      <div className="sw-out">
        <div className="sw-encrow-head">
          <strong>{mode === 'encode' ? 'Base64' : 'Decoded (as UTF-8 text)'}</strong>
          <CopyButton text={out} className="btn btn-sm btn-ghost" />
        </div>
        <div className="hexgrid sw-wrap">{out || <span className="muted">(empty)</span>}</div>
        {mode === 'decode' && <div className="hexgrid sw-wrap"><ByteList bytes={dec.bytes} /></div>}
      </div>
      <h4 className="sw-h">How it works: 3 bytes become 4 characters</h4>
      <p className="muted sw-small">24 bits are cut into four 6-bit numbers (0 to 63). Each number picks one of 64 characters. A last group of 1 or 2 bytes is filled with zero bits and padded with "=".</p>
      <div className="sw-b64groups">
        {groups.map((g, gi) => (
          <div className="sw-b64g" key={gi}>
            <div className="sw-b64bytes">
              {[0, 1, 2].map((k) => (
                <span key={k} className={`mono ${g.bytes[k] === undefined ? 'muted' : ''}`}>
                  {g.bytes[k] === undefined ? '--' : b2(g.bytes[k])}
                  <span className="sw-b64char">{g.bytes[k] === undefined ? ' ' : printable(g.bytes[k])}</span>
                </span>
              ))}
            </div>
            <div className="sw-b64bits mono" aria-label={`bits ${g.bits}`}>
              {[0, 1, 2, 3].map((k) => (
                <span key={k} className={`sw-six sw-six-${k}`}>{g.bits.slice(k * 6, k * 6 + 6)}</span>
              ))}
            </div>
            <div className="sw-b64out">
              {g.indices.map((x, k) => (
                <span key={k} className={`sw-six sw-six-${k}`}>
                  <span className="sw-b64idx mono">{x === null ? 'pad' : x}</span>
                  <span className="sw-b64c mono">{g.chars[k]}</span>
                </span>
              ))}
            </div>
          </div>
        ))}
        {bytes.length > 72 && <p className="muted sw-small">First 24 groups shown.</p>}
      </div>
    </div>
  );
}

function XorTab() {
  const [inKind, setInKind] = useState<'text' | 'hex'>('text');
  const [text, setText] = useState('This program cannot be run in DOS mode');
  // a URL encoded with key 0x37, as a sample blob to brute-force
  const [hexIn, setHexIn] = useState(() => bytesHex(xorBytes(utf8Encode('http://update.example.com/check'), 0x37)));
  const [key, setKey] = useState(0x5a);
  const src = useMemo(() => (inKind === 'text' ? utf8Encode(text) : parseHexInput(hexIn).bytes), [inKind, text, hexIn]);
  const hexErr = inKind === 'hex' ? parseHexInput(hexIn).error : null;
  const out = useMemo(() => xorBytes(src, key), [src, key]);
  const brute = useMemo(() => (inKind === 'hex' && src.length ? xorBruteForce(src, 5) : []), [inKind, src]);
  return (
    <div className="stack">
      <Segmented label="Input" value={inKind} onChange={setInKind} options={[{ value: 'text', label: 'Text' }, { value: 'hex', label: 'Hex bytes' }]} />
      {inKind === 'text' ? (
        <div className="field">
          <label className="label" htmlFor="xor-text">Text</label>
          <input id="xor-text" className="input" value={text} onChange={(e) => setText(e.target.value)} />
        </div>
      ) : (
        <div className="field">
          <label className="label" htmlFor="xor-hex">Hex bytes</label>
          <textarea id="xor-hex" className="textarea mono" value={hexIn} onChange={(e) => setHexIn(e.target.value)} spellCheck={false} />
          {hexErr && <span className="sw-error" role="alert">{hexErr}</span>}
        </div>
      )}
      <div className="row">
        <div className="field">
          <label className="label" htmlFor="xor-key">Key byte (hex)</label>
          <input
            id="xor-key"
            className="input mono sw-narrow"
            value={b2(key)}
            onChange={(e) => {
              const v = parseInt(e.target.value.replace(/^0x/i, '').slice(-2), 16);
              if (Number.isFinite(v)) setKey(v & 0xff);
            }}
          />
        </div>
        <div className="field sw-grow">
          <label className="label" htmlFor="xor-slider">Key: 0x{b2(key)} = {key}</label>
          <input id="xor-slider" type="range" min={0} max={255} value={key} onChange={(e) => setKey(Number(e.target.value))} />
        </div>
      </div>
      <div className="table-wrap">
        <table className="table">
          <caption className="sr-only">XOR byte by byte</caption>
          <thead><tr><th scope="col">Bytes</th><th scope="col">Hex</th><th scope="col">As text</th></tr></thead>
          <tbody>
            <tr><th scope="row">Input</th><td><ByteList bytes={src.subarray(0, 64)} /></td><td className="mono">{Array.from(src.subarray(0, 64), printable).join('')}</td></tr>
            <tr><th scope="row">XOR 0x{b2(key)}</th><td><ByteList bytes={out.subarray(0, 64)} /></td><td className="mono">{Array.from(out.subarray(0, 64), printable).join('')}</td></tr>
          </tbody>
        </table>
      </div>
      <p className="note">
        XOR with the same key twice gives the input back. It swaps byte values one for one, so the entropy stays the same:
        {' '}{shannonEntropy(src).toFixed(2)} before, {shannonEntropy(out).toFixed(2)} after (bits per byte).
        A run of 00 bytes XORed with a key shows the key itself.
      </p>
      {brute.length > 0 && (
        <div>
          <h4 className="sw-h">Try all 256 keys</h4>
          <p className="muted sw-small">Ranked by how much the result looks like English text. A teaching aid: real tools also search for known words such as "http" or "This program".</p>
          <ol className="sw-brute">
            {brute.map((c) => (
              <li key={c.key}>
                <button type="button" className="sw-linkbtn mono" onClick={() => setKey(c.key)}>key 0x{b2(c.key)}</button>
                <span className="mono">{c.preview}</span>
                <span className="muted">{Math.round(c.printable * 100)}% printable</span>
              </li>
            ))}
          </ol>
        </div>
      )}
    </div>
  );
}

function HexTab() {
  const [hexIn, setHexIn] = useState('63 00 61 00 6C 00 63 00 00 00');
  const p = useMemo(() => parseHexInput(hexIn), [hexIn]);
  const decodes = [
    { name: 'ASCII', text: bytesToText(p.bytes, 'ascii') },
    { name: 'UTF-8', text: bytesToText(p.bytes, 'utf-8') },
    { name: 'UTF-16LE', text: bytesToText(p.bytes, 'utf-16le') },
    { name: 'UTF-16BE', text: bytesToText(p.bytes, 'utf-16be') },
  ];
  const vis = (s: string) => s.replace(/\0/g, '␀').replace(/[\x01-\x1f\x7f]/g, '·');
  return (
    <div className="stack">
      <div className="field">
        <label className="label" htmlFor="hex2t">Hex bytes (spaces, commas, 0x and \x are fine)</label>
        <textarea id="hex2t" className="textarea mono" value={hexIn} onChange={(e) => setHexIn(e.target.value)} spellCheck={false} />
        {p.error && <span className="sw-error" role="alert">{p.error}</span>}
      </div>
      <p className="muted sw-small">{p.bytes.length} bytes. ␀ marks a 00 byte (or 00 00 unit), · other control characters, {"\uFFFD"} bytes that are not valid in that encoding.</p>
      <div className="table-wrap">
        <table className="table">
          <caption className="sr-only">The same bytes decoded four ways</caption>
          <thead><tr><th scope="col">Read as</th><th scope="col">Text</th></tr></thead>
          <tbody>
            {decodes.map((d) => (
              <tr key={d.name}><th scope="row">{d.name}</th><td className="mono sw-wrap">{vis(d.text) || <span className="muted">(empty)</span>}</td></tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

export default function EncodingLab({ config, standalone }: WidgetProps) {
  const start = (['bytes', 'base64', 'xor', 'hex'] as Tab[]).find((t) => t === config?.tab) ?? 'bytes';
  const [tab, setTab] = useState<Tab>(start);
  return (
    <WidgetShell
      className={standalone ? 'sw-standalone' : ''}
      title="Encoding lab"
      sub="The same text as bytes in different encodings, Base64 and XOR. Computed in your browser."
      foot="Strings tools look for runs of printable bytes. Knowing how each encoding lays out bytes tells you what to search for."
    >
      <Tabs
        label="Encoding lab views"
        value={tab}
        onChange={setTab}
        tabs={[
          { id: 'bytes', label: 'Text to bytes' },
          { id: 'base64', label: 'Base64' },
          { id: 'xor', label: 'Single-byte XOR' },
          { id: 'hex', label: 'Hex to text' },
        ]}
      />
      <div className="sw-tabpanel" role="tabpanel">
        {tab === 'bytes' && <BytesTab />}
        {tab === 'base64' && <Base64Tab />}
        {tab === 'xor' && <XorTab />}
        {tab === 'hex' && <HexTab />}
      </div>
    </WidgetShell>
  );
}
