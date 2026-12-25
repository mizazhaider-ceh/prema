/** Table of header fields: offset, size, raw bytes as stored in the file, value, decoded meaning. */
import type { Field } from '../../../engine/pe';
import { bytesHex, hx } from './format';

export function rawBytes(data: Uint8Array, f: Field): string {
  const n = Math.min(f.size, 16);
  const s = bytesHex(data.subarray(f.offset, f.offset + n));
  return f.size > 16 ? s + ' …' : s;
}

export function fieldValue(f: Field): string {
  if (typeof f.value === 'string') return JSON.stringify(f.value);
  return f.hex.toUpperCase().replace(/^0X/, '0x');
}

export function FieldTable(props: {
  data: Uint8Array;
  fields: Field[];
  selected?: string | null;
  onSelect?: (f: Field) => void;
  caption: string;
  /** key builder so two fields with the same name (data directories) stay distinct */
  keyOf?: (f: Field) => string;
}) {
  const keyOf = props.keyOf ?? ((f: Field) => `${f.offset}:${f.name}`);
  return (
    <div className="table-wrap sw-fieldtable">
      <table className="table">
        <caption className="sr-only">{props.caption}</caption>
        <thead>
          <tr>
            <th scope="col">Field</th>
            <th scope="col">Offset</th>
            <th scope="col">Size</th>
            <th scope="col">Bytes in file</th>
            <th scope="col">Value</th>
            <th scope="col">Meaning</th>
          </tr>
        </thead>
        <tbody>
          {props.fields.map((f) => {
            const k = keyOf(f);
            const sel = props.selected === k;
            return (
              <tr key={k} className={sel ? 'is-selected' : ''} onClick={() => props.onSelect?.(f)}>
                <td>
                  {props.onSelect ? (
                    <button type="button" className="sw-linkbtn mono" aria-pressed={sel} onClick={(e) => { e.stopPropagation(); props.onSelect?.(f); }}>
                      {f.name}
                    </button>
                  ) : <span className="mono">{f.name}</span>}
                </td>
                <td className="num">{hx(f.offset)}</td>
                <td className="num">{f.size}</td>
                <td className="num sw-raw">{rawBytes(props.data, f)}</td>
                <td className="num">{fieldValue(f)}</td>
                <td className="sw-meaning">
                  {f.decoded && <span className="sw-decoded">{f.decoded}</span>}
                  <span className="muted">{f.meaning}</span>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
