import { useMemo, useState } from 'react';
import type { WidgetProps } from '../types';
import { WidgetShell, SamplePicker, Segmented, CopyButton, LOCAL_NOTE } from './shared/ui';
import { useSource } from './shared/sources';
import { hashAll, utf8Encode, type FileHashes } from '../../engine/bytes';
import { useHashes, hashesNow } from './shared/useHashes';
import { b2, clamp, fmtSize, printable } from './shared/format';

const ALGOS: { id: keyof FileHashes; name: string; bits: number; note: string }[] = [
  { id: 'md5', name: 'MD5', bits: 128, note: 'Broken for collisions. Still used as a lookup ID.' },
  { id: 'sha1', name: 'SHA-1', bits: 160, note: 'Broken for collisions (2017). Still common in reports.' },
  { id: 'sha256', name: 'SHA-256', bits: 256, note: 'The standard sample ID today.' },
  { id: 'crc32', name: 'CRC-32', bits: 32, note: 'A checksum for accidental errors, not a security hash.' },
];

function popcount4(n: number): number {
  return [0, 1, 1, 2, 1, 2, 2, 3, 1, 2, 2, 3, 2, 3, 3, 4][n];
}

/** Hex digits and bits that differ between two equal-length hex strings. */
export function hashDiff(a: string, b: string): { digits: number; bits: number; mask: boolean[] } {
  let digits = 0;
  let bits = 0;
  const mask: boolean[] = [];
  for (let i = 0; i < a.length; i++) {
    const x = parseInt(a[i], 16) ^ parseInt(b[i], 16);
    mask.push(x !== 0);
    if (x) digits++;
    bits += popcount4(x);
  }
  return { digits, bits, mask };
}

function HashRows({ h }: { h: FileHashes | null }) {
  return (
    <div className="table-wrap">
      <table className="table">
        <caption className="sr-only">Hashes</caption>
        <tbody>
          {ALGOS.map((a) => (
            <tr key={a.id}>
              <th scope="row">{a.name}<div className="muted sw-small">{a.note}</div></th>
              <td className="num sw-hash">{h ? h[a.id] : <span className="muted">computing…</span>}</td>
              <td>{h && <CopyButton text={h[a.id]} className="btn btn-sm btn-ghost" />}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function DiffHash({ a, b }: { a: string; b: string }) {
  const d = hashDiff(a, b);
  return (
    <span className="mono sw-hash">
      {b.split('').map((c, i) => <span key={i} className={d.mask[i] ? 'sw-diff' : 'sw-same'}>{c}</span>)}
    </span>
  );
}

function guessAlgo(h: string): string {
  return { 8: 'CRC-32', 32: 'MD5', 40: 'SHA-1', 64: 'SHA-256', 128: 'SHA-512' }[h.length] ?? 'unknown length';
}

export default function HashLab({ config, standalone }: WidgetProps) {
  const [mode, setMode] = useState<'text' | 'file'>(config?.sample ? 'file' : 'text');
  const [text, setText] = useState('MIHx01');
  const { source, sourceKey, setSourceKey } = useSource(config?.sample);
  const textBytes = useMemo(() => utf8Encode(text), [text]);
  const bytes = mode === 'text' ? textBytes : source.bytes;
  const hashes = useHashes(bytes);

  // avalanche
  const [flipOff, setFlipOff] = useState<number | null>(null);
  const [flipBit, setFlipBit] = useState(0);
  const off = bytes.length ? clamp(flipOff ?? bytes.length - 1, 0, bytes.length - 1) : 0;
  const big = bytes.length > 4 << 20;
  const [bigGo, setBigGo] = useState(false);
  const flipped = useMemo(() => {
    if (!bytes.length || (big && !bigGo)) return null;
    const c = bytes.slice();
    c[off] ^= 1 << flipBit;
    return { bytes: c, h: hashAll(c) };
  }, [bytes, off, flipBit, big, bigGo]);

  // rename
  const [newName, setNewName] = useState('invoice.pdf.exe');
  const origName = mode === 'text' ? 'note.txt' : source.name;

  // compare
  const [c1, setC1] = useState('');
  const [c2, setC2] = useState('');
  const n1 = c1.trim().toLowerCase().replace(/[^0-9a-f]/g, '');
  const n2 = c2.trim().toLowerCase().replace(/[^0-9a-f]/g, '');
  const firstDiff = n1 && n2 ? [...n1].findIndex((ch, i) => n2[i] !== ch) : -1;

  return (
    <WidgetShell
      className={standalone ? 'sw-standalone' : ''}
      title="Hash lab"
      sub="Fingerprints of text or a file, computed in your browser."
      controls={<Segmented label="Input" value={mode} onChange={setMode} options={[{ value: 'text', label: 'Text' }, { value: 'file', label: 'File' }]} />}
      foot={mode === 'file' ? LOCAL_NOTE : 'Text is hashed as its UTF-8 bytes. The same words in UTF-16 give different hashes.'}
    >
      <div className="stack">
        {mode === 'text' ? (
          <div className="field">
            <label className="label" htmlFor="hash-text">Text</label>
            <textarea id="hash-text" className="textarea" value={text} onChange={(e) => setText(e.target.value)} spellCheck={false} />
            <span className="muted sw-small">{textBytes.length} bytes</span>
          </div>
        ) : (
          <div className="row">
            <SamplePicker value={sourceKey} onChange={setSourceKey} />
            <span className="muted">{fmtSize(bytes.length)}</span>
            {source.sample && hashes && (
              <span className={`badge ${hashes.sha256 === source.sample.sha256 ? 'badge-green' : 'badge-red'}`}>
                {hashes.sha256 === source.sample.sha256 ? 'SHA-256 matches the published value' : 'SHA-256 does not match'}
              </span>
            )}
          </div>
        )}
        <HashRows h={hashes} />

        <h4 className="sw-h">Avalanche: change one bit</h4>
        {bytes.length === 0 ? <p className="muted">Type some text first.</p> : (
          <>
            <div className="row">
              <div className="field">
                <label className="label" htmlFor="av-off">Byte to change (offset, 0 to {bytes.length - 1})</label>
                <input id="av-off" type="number" className="input mono sw-narrow2" min={0} max={bytes.length - 1} value={off} onChange={(e) => setFlipOff(Number(e.target.value))} />
              </div>
              <div className="field">
                <span className="label">Bit to flip</span>
                <Segmented label="Bit to flip" value={flipBit} onChange={setFlipBit} options={[0, 1, 2, 3, 4, 5, 6, 7].map((b) => ({ value: b, label: String(b) }))} />
              </div>
            </div>
            <p className="mono">
              Byte {off}: {b2(bytes[off])} ("{printable(bytes[off])}") becomes {b2(bytes[off] ^ (1 << flipBit))} ("{printable(bytes[off] ^ (1 << flipBit))}"). {bytes.length * 8 - 1} other bits stay the same.
            </p>
            {big && !bigGo ? (
              <button type="button" className="btn" onClick={() => setBigGo(true)}>Hash the changed copy ({fmtSize(bytes.length)})</button>
            ) : flipped && hashes && (
              <div className="table-wrap">
                <table className="table">
                  <caption className="sr-only">Hashes before and after one bit changed</caption>
                  <thead><tr><th scope="col">Hash</th><th scope="col">Before / after (changed digits marked)</th><th scope="col">Changed</th></tr></thead>
                  <tbody>
                    {ALGOS.map((a) => {
                      const d = hashDiff(hashes[a.id], flipped.h[a.id]);
                      return (
                        <tr key={a.id}>
                          <th scope="row">{a.name}</th>
                          <td>
                            <div className="mono sw-hash muted">{hashes[a.id]}</div>
                            <DiffHash a={hashes[a.id]} b={flipped.h[a.id]} />
                          </td>
                          <td className="num">
                            {d.digits} of {a.bits / 4} hex digits<br />
                            {d.bits} of {a.bits} bits ({Math.round((d.bits / a.bits) * 100)}%)
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
            <p className="muted sw-small">A good hash changes about half of its output bits for any one-bit change. CRC-32 changes too, but it is easy to forge on purpose.</p>
          </>
        )}

        <h4 className="sw-h">Renaming does not change the hash</h4>
        <div className="row">
          <div className="field sw-grow">
            <label className="label" htmlFor="ren-new">New file name</label>
            <input id="ren-new" className="input mono" value={newName} onChange={(e) => setNewName(e.target.value)} />
          </div>
        </div>
        <div className="table-wrap">
          <table className="table">
            <caption className="sr-only">Same bytes, two names</caption>
            <thead><tr><th scope="col">Name</th><th scope="col">SHA-256 of the bytes</th></tr></thead>
            <tbody>
              <tr><td className="mono">{origName}</td><td className="num sw-hash">{hashes?.sha256 ?? '…'}</td></tr>
              <tr><td className="mono">{newName || '(empty name)'}</td><td className="num sw-hash">{hashes?.sha256 ?? '…'}</td></tr>
            </tbody>
          </table>
        </div>
        <p className="muted sw-small">The name lives in the file system, not in the file's bytes. A hash covers only the bytes, so it identifies a sample whatever it is called.</p>

        <h4 className="sw-h">Compare two hashes</h4>
        <div className="grid-2">
          <div className="field">
            <label className="label" htmlFor="cmp1">Hash A</label>
            <input id="cmp1" className="input mono" value={c1} onChange={(e) => setC1(e.target.value)} placeholder="paste a hash" spellCheck={false} />
            {hashes && <button type="button" className="sw-linkbtn sw-small" onClick={() => setC1(hashes.sha256)}>Use the SHA-256 above</button>}
          </div>
          <div className="field">
            <label className="label" htmlFor="cmp2">Hash B</label>
            <input id="cmp2" className="input mono" value={c2} onChange={(e) => setC2(e.target.value)} placeholder="paste a hash from a report" spellCheck={false} />
            {source.sample && <button type="button" className="sw-linkbtn sw-small" onClick={() => setC2(source.sample!.sha256)}>Use the published SHA-256 of {source.sample.name}</button>}
          </div>
        </div>
        {n1 && n2 && (
          <p className={`note ${n1 === n2 ? 'note-ok' : 'note-bad'}`} role="status">
            {n1 === n2
              ? `Match. Both are ${guessAlgo(n1)} values (${n1.length} hex digits). Case and spaces are ignored.`
              : n1.length !== n2.length
                ? `No match: different lengths (${n1.length} and ${n2.length} digits), so probably different algorithms (${guessAlgo(n1)} vs ${guessAlgo(n2)}).`
                : `No match. They first differ at digit ${firstDiff + 1}. Compare every digit, not only the first and last few.`}
          </p>
        )}
      </div>
    </WidgetShell>
  );
}

export { hashesNow };
