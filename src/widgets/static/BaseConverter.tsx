import { useMemo, useState } from 'react';
import type { WidgetProps } from '../types';
import { WidgetShell, Segmented } from './shared/ui';
import { maskOf, parseNumber, signedExplanation, views, type Base, type Width } from './baseLogic';
import { b2 } from './shared/format';

type FieldId = 'unsigned' | 'signed' | 'hex' | 'bin' | 'oct';
const FIELDS: { id: FieldId; label: string; base: Base; hint: string }[] = [
  { id: 'hex', label: 'Hexadecimal', base: 16, hint: 'base 16, how debuggers and hex editors show values' },
  { id: 'unsigned', label: 'Decimal, unsigned', base: 10, hint: '0 and up' },
  { id: 'signed', label: 'Decimal, signed', base: 10, hint: "two's complement, may be negative" },
  { id: 'bin', label: 'Binary', base: 2, hint: 'base 2, one digit per bit' },
  { id: 'oct', label: 'Octal', base: 8, hint: 'base 8, rare in Windows work' },
];

const PRESETS: { label: string; value: bigint; width: Width }[] = [
  { label: '0x7FFFFFFF', value: 0x7fffffffn, width: 32 },
  { label: '0x80000000', value: 0x80000000n, width: 32 },
  { label: '0xFFFFFFFF', value: 0xffffffffn, width: 32 },
  { label: '0x80 as a byte', value: 0x80n, width: 8 },
  { label: 'DllCharacteristics 0x8160', value: 0x8160n, width: 16 },
  { label: 'ImageBase 0x140000000', value: 0x140000000n, width: 64 },
];

export default function BaseConverter({ config, standalone }: WidgetProps) {
  const initWidth = ([8, 16, 32, 64] as Width[]).find((w) => String(w) === config?.width) ?? 32;
  const [width, setWidth] = useState<Width>(initWidth);
  const init = config?.value ? parseNumber(config.value, config.value.startsWith('0x') ? 16 : 10, initWidth).value : null;
  const [value, setValue] = useState<bigint>(init ?? 0x401000n);
  const [editing, setEditing] = useState<{ id: FieldId; text: string; error: string | null; truncated: boolean } | null>(null);
  const [lost, setLost] = useState<string | null>(null);
  const v = useMemo(() => views(value, width), [value, width]);

  const changeWidth = (w: Width) => {
    const cut = value & maskOf(w);
    setLost(cut !== value ? `Switching to ${w} bits dropped the high bits: ${'0x' + value.toString(16).toUpperCase()} became ${'0x' + cut.toString(16).toUpperCase()}.` : null);
    setValue(cut);
    setWidth(w);
    setEditing(null);
  };

  const onType = (id: FieldId, base: Base, text: string) => {
    const r = parseNumber(text, base, width);
    setEditing({ id, text, error: r.error, truncated: r.truncated });
    if (r.value !== null) {
      setValue(r.value);
      setLost(null);
    }
  };

  const toggleBit = (bit: number) => {
    setEditing(null);
    setLost(null);
    setValue((x) => (x ^ (1n << BigInt(bit))) & maskOf(width));
  };

  const bits = [];
  for (let byte = width / 8 - 1; byte >= 0; byte--) {
    const cells = [];
    for (let i = 7; i >= 0; i--) {
      const bit = byte * 8 + i;
      const on = ((value >> BigInt(bit)) & 1n) === 1n;
      cells.push(
        <button
          key={bit}
          type="button"
          className={`sw-bit${on ? ' on' : ''}${bit === width - 1 ? ' sign' : ''}`}
          aria-pressed={on}
          aria-label={`Bit ${bit}${bit === width - 1 ? ' (sign bit)' : ''}, worth 2 to the power ${bit}`}
          onClick={() => toggleBit(bit)}
        >
          <span className="sw-bitval">{on ? 1 : 0}</span>
          <span className="sw-bitnum">{bit}</span>
        </button>,
      );
    }
    bits.push(
      <div className="sw-bitbyte" key={byte} role="group" aria-label={`Byte ${byte}, bits ${byte * 8 + 7} to ${byte * 8}`}>
        <div className="sw-bitcells">{cells}</div>
        <div className="sw-bitbytehex mono">{b2(Number((value >> BigInt(byte * 8)) & 0xffn))}</div>
      </div>,
    );
  }

  return (
    <WidgetShell
      className={standalone ? 'sw-standalone' : ''}
      title="Base converter"
      sub="Type in any box. All values are exact, up to 64 bits."
      controls={
        <Segmented
          label="Width"
          value={width}
          onChange={changeWidth}
          options={[8, 16, 32, 64].map((w) => ({ value: w as Width, label: { 8: '8-bit byte', 16: '16-bit word', 32: '32-bit dword', 64: '64-bit qword' }[w] }))}
        />
      }
      foot={<>Signed numbers use two's complement: the top bit counts as −2<sup>{width - 1}</sup>. The CPU stores the same bits either way; only the instruction that reads them decides.</>}
    >
      <div className="sw-bc-fields">
        {FIELDS.map((f) => {
          const isEd = editing?.id === f.id;
          const shown = isEd ? editing!.text : (v as unknown as Record<string, string>)[f.id];
          const id = `bc-${f.id}`;
          return (
            <div className="field" key={f.id}>
              <label className="label" htmlFor={id}>{f.label} <span className="muted">({f.hint})</span></label>
              <input
                id={id}
                className="input mono"
                value={shown}
                inputMode={f.base === 10 ? 'numeric' : 'text'}
                spellCheck={false}
                autoComplete="off"
                aria-invalid={isEd && !!editing!.error}
                onChange={(e) => onType(f.id, f.base, e.target.value)}
                onBlur={() => setEditing(null)}
              />
              {isEd && editing!.error && <span className="sw-error" role="alert">{editing!.error}</span>}
              {isEd && !editing!.error && editing!.truncated && (
                <span className="sw-warn">Too big for {width} bits: only the low {width} bits are kept.</span>
              )}
            </div>
          );
        })}
      </div>
      {lost && <p className="note note-warn">{lost}</p>}
      <p className={`note ${v.negative ? 'note-info' : ''}`}>{signedExplanation(value, width)}</p>

      <h4 className="sw-h">Bits <span className="muted">(click a bit to flip it)</span></h4>
      <div className="sw-bits">{bits}</div>

      <div className="grid-2 sw-gap">
        <div>
          <h4 className="sw-h">In memory, little-endian</h4>
          <p className="muted sw-small">x86 and x64 store the lowest byte at the lowest address.</p>
          <div className="sw-memrow" role="list">
            {v.bytesLE.map((b, i) => (
              <div className="sw-memcell" role="listitem" key={i}>
                <span className="sw-memaddr mono">+{i}</span>
                <span className="sw-membyte mono">{b2(b)}</span>
              </div>
            ))}
          </div>
          <p className="mono sw-small">As a hex dump: {v.bytesLE.map(b2).join(' ')}</p>
        </div>
        <div>
          <h4 className="sw-h">Quick values</h4>
          <div className="btn-group">
            {PRESETS.map((p) => (
              <button key={p.label} type="button" className="btn btn-sm" onClick={() => { setWidth(p.width); setValue(p.value); setEditing(null); setLost(null); }}>
                {p.label}
              </button>
            ))}
          </div>
        </div>
      </div>
    </WidgetShell>
  );
}
