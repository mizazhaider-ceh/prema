import { Fragment, useEffect, useMemo, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import type { WidgetProps } from '../types';
import { WidgetShell, SamplePicker, FlagGrid, SeverityBadge, Icon, Stat, LOCAL_NOTE, type FlagDef } from './shared/ui';
import { useSource, getPE } from './shared/sources';
import { HexView } from './shared/HexView';
import { FieldTable, fieldValue } from './shared/FieldTable';
import { dataDirFields, ntSignatureField } from './shared/regions';
import { fieldNote } from './pe-field-notes';
import { perms, sortAnomalies } from './shared/analysis';
import { PE_CONSTANTS, rvaToOffset, sectionForRva, type Field, type PEFile } from '../../engine/pe';
import { entropyLabel } from '../../engine/bytes';
import { fmtSize, hx, num } from './shared/format';

// ---------------------------------------------------------------- tree model
export interface TNode {
  id: string;
  label: string;
  meta?: string;
  present: boolean;
  children?: TNode[];
}

export function buildTree(pe: PEFile): TNode[] {
  const nImp = pe.imports.length + pe.delayImports.length;
  const nodes: TNode[] = [
    { id: 'dos', label: 'DOS header', meta: '64 B', present: !!pe.dos },
    { id: 'stub', label: 'DOS stub', meta: pe.dos ? `${pe.dos.stub.size} B` : undefined, present: !!pe.dos && pe.dos.stub.size > 0 },
    { id: 'rich', label: 'Rich header', meta: pe.rich ? `${pe.rich.entries.length} tools` : undefined, present: !!pe.rich },
    { id: 'nt', label: 'NT signature', meta: pe.ntSignature ? hx(pe.ntSignature.offset) : undefined, present: !!pe.ntSignature },
    { id: 'file', label: 'File header', meta: 'COFF', present: !!pe.fileHeader },
    {
      id: 'optional', label: 'Optional header', meta: pe.optionalHeader?.format, present: !!pe.optionalHeader,
      children: pe.optionalHeader ? [{
        id: 'dirs', label: 'Data directories', meta: `${pe.dataDirectories.filter((d) => d.present).length}/${pe.dataDirectories.length}`, present: pe.dataDirectories.length > 0,
        children: pe.dataDirectories.map((d) => ({ id: `dir-${d.index}`, label: `${d.index} ${d.name}`, present: d.present })),
      }] : undefined,
    },
    {
      id: 'sections', label: 'Section table', meta: String(pe.sections.length), present: pe.sections.length > 0,
      children: pe.sections.map((s) => ({ id: `sec-${s.index}`, label: s.name || `(no name ${s.index})`, meta: perms(s), present: true })),
    },
    { id: 'imports', label: 'Imports', meta: nImp ? `${nImp} DLLs` : undefined, present: nImp > 0 },
    { id: 'exports', label: 'Exports', meta: pe.exports ? String(pe.exports.functions.length) : undefined, present: !!pe.exports },
    { id: 'resources', label: 'Resources', meta: pe.resources ? String(pe.resources.entries.length) : undefined, present: !!pe.resources },
    { id: 'relocs', label: 'Relocations', meta: pe.relocations ? String(pe.relocations.entryCount) : undefined, present: !!pe.relocations },
    { id: 'tls', label: 'TLS', meta: pe.tls ? `${pe.tls.callbacks.length} callbacks` : undefined, present: !!pe.tls },
    { id: 'debug', label: 'Debug', meta: pe.debug.length ? String(pe.debug.length) : undefined, present: pe.debug.length > 0 },
    { id: 'cert', label: 'Certificate', present: !!pe.certificate },
    { id: 'clr', label: '.NET (CLR) header', present: !!pe.clr },
    { id: 'overlay', label: 'Overlay', meta: pe.overlay ? fmtSize(pe.overlay.size).split(' (')[0] : undefined, present: !!pe.overlay && pe.overlay.size > 0 },
    { id: 'anomalies', label: 'Anomalies', meta: String(pe.anomalies.length), present: true },
  ];
  return nodes;
}

function flatten(nodes: TNode[], open: Set<string>, depth = 0, parent: string | null = null, out: { node: TNode; depth: number; parent: string | null }[] = []) {
  for (const n of nodes) {
    out.push({ node: n, depth, parent });
    if (n.children && open.has(n.id)) flatten(n.children, open, depth + 1, n.id, out);
  }
  return out;
}

function findPath(nodes: TNode[], id: string, path: string[] = []): string[] | null {
  for (const n of nodes) {
    if (n.id === id) return path;
    if (n.children) {
      const r = findPath(n.children, id, [...path, n.id]);
      if (r) return r;
    }
  }
  return null;
}

function Tree(props: { nodes: TNode[]; selected: string; onSelect: (id: string) => void; open: Set<string>; setOpen: (s: Set<string>) => void }) {
  const { nodes, selected, onSelect, open, setOpen } = props;
  const flat = flatten(nodes, open);
  const refs = useRef(new Map<string, HTMLLIElement>());
  const focusId = (id: string) => { onSelect(id); refs.current.get(id)?.focus(); };
  const toggle = (id: string, v?: boolean) => {
    const s = new Set(open);
    if (v ?? !s.has(id)) s.add(id); else s.delete(id);
    setOpen(s);
  };
  const onKey = (e: KeyboardEvent, i: number) => {
    const { node, parent } = flat[i];
    let handled = true;
    switch (e.key) {
      case 'ArrowDown': if (i + 1 < flat.length) focusId(flat[i + 1].node.id); break;
      case 'ArrowUp': if (i > 0) focusId(flat[i - 1].node.id); break;
      case 'Home': focusId(flat[0].node.id); break;
      case 'End': focusId(flat[flat.length - 1].node.id); break;
      case 'ArrowRight':
        if (node.children?.length) { if (!open.has(node.id)) toggle(node.id, true); else focusId(node.children[0].id); }
        break;
      case 'ArrowLeft':
        if (node.children?.length && open.has(node.id)) toggle(node.id, false);
        else if (parent) focusId(parent);
        break;
      case 'Enter': case ' ': if (node.children?.length) toggle(node.id); break;
      default: handled = false;
    }
    if (handled) { e.preventDefault(); e.stopPropagation(); }
  };
  const render = (list: TNode[], depth: number): ReactNode => list.map((n) => {
    const i = flat.findIndex((f) => f.node.id === n.id);
    const hasKids = !!n.children?.length;
    const isOpen = open.has(n.id);
    return (
      <li
        key={n.id}
        role="treeitem"
        aria-selected={selected === n.id}
        aria-expanded={hasKids ? isOpen : undefined}
        aria-level={depth + 1}
        tabIndex={selected === n.id ? 0 : -1}
        ref={(el) => { if (el) refs.current.set(n.id, el); else refs.current.delete(n.id); }}
        onKeyDown={(e) => onKey(e, i)}
        onClick={(e) => { e.stopPropagation(); onSelect(n.id); }}
      >
        <div className={`sw-node${n.present ? '' : ' off'}`}>
          <span className="sw-twisty" onClick={(e) => { if (hasKids) { e.stopPropagation(); toggle(n.id); onSelect(n.id); } }}>
            {hasKids ? <Icon name="chevron" size={12} /> : null}
          </span>
          <span>{n.label}</span>
          {!n.present && <span className="sr-only"> (not present)</span>}
          <span className="sw-node-meta">{n.present ? n.meta ?? '' : 'none'}</span>
        </div>
        {hasKids && isOpen && <ul role="group">{render(n.children!, depth + 1)}</ul>}
      </li>
    );
  });
  return <ul className="sw-tree" role="tree" aria-label="PE structure">{render(nodes, 0)}</ul>;
}

// ---------------------------------------------------------------- shared views
function MiniHex({ data, start, end, label }: { data: Uint8Array; start: number; end: number; label: string }) {
  const s = Math.max(0, start);
  const e = Math.min(data.length, Math.max(end, s + 1));
  const vs = Math.max(0, s - (s % 16) - (e - s <= 32 ? 16 : 0));
  const ve = Math.min(data.length, Math.max(e + 16, vs + 48));
  const [sel, setSel] = useState({ a: s, f: e - 1 });
  useEffect(() => setSel({ a: s, f: e - 1 }), [s, e]);
  return (
    <div className="sw-minihex">
      <HexView data={data} anchor={sel.a} focus={sel.f} onSelect={(a, f) => setSel({ a, f })} viewStart={vs} viewEnd={ve}
        rows={Math.min(6, Math.ceil((ve - vs) / 16) + 1)} highlights={[{ start: s, end: e, cls: 'hl-field' }]} label={label} />
    </div>
  );
}

const RVA_FIELDS = new Set(['AddressOfEntryPoint', 'BaseOfCode', 'BaseOfData']);

function DetailCard({ pe, field, group, owner }: { pe: PEFile; field: Field; group: string; owner?: string }) {
  const note = fieldNote(group, field.name);
  const isRva = (RVA_FIELDS.has(field.name) && group === 'OPT') || (group === 'DD' && field.name === 'VirtualAddress' && owner !== 'SECURITY') || (group === 'SEC' && field.name === 'VirtualAddress');
  const conv = isRva && typeof field.value === 'number' && field.value > 0 ? rvaToOffset(pe, field.value) : null;
  return (
    <article className="sw-card" aria-label={`Field ${field.name}`}>
      <h4><span className="mono">{field.name}</span>{owner && <span className="muted sw-small"> in {owner}</span>}</h4>
      <dl>
        <dt>Where</dt><dd className="mono">offset {hx(field.offset)}, {field.size} byte{field.size === 1 ? '' : 's'}{note ? ` (${note.size})` : ''}</dd>
        <dt>Meaning</dt><dd>{note?.meaning ?? field.meaning}</dd>
        <dt>This file</dt>
        <dd>
          <span className="mono">{fieldValue(field)}</span>
          {typeof field.value === 'number' && field.size <= 4 && field.name !== 'Name' && <span className="muted"> = {field.value.toLocaleString('en-US')}</span>}
          {field.decoded && <div>{field.decoded}</div>}
          {conv && <div className="muted">As a file offset: {conv.value !== null ? <span className="mono">{hx(conv.value)}{conv.section ? ` in ${conv.section}` : ''}</span> : conv.reason}</div>}
        </dd>
        {note && <><dt>Loader</dt><dd>{note.loader}</dd></>}
        {note && <><dt>Why look</dt><dd>{note.why}</dd></>}
        {note && <><dt>Common mistake</dt><dd>{note.mistakes}</dd></>}
      </dl>
      {!note && <p className="muted sw-small">{field.meaning}</p>}
      <MiniHex data={pe.bytes} start={field.offset} end={field.offset + field.size} label={`Bytes of ${field.name}`} />
    </article>
  );
}

const keyOf = (f: Field) => `${f.offset}:${f.name}`;

function FieldPanel({ pe, fields, group, caption, owner, initial }: { pe: PEFile; fields: Field[]; group: string; caption: string; owner?: string; initial?: string }) {
  const first = fields.find((f) => f.name === initial) ?? fields[0];
  const [sel, setSel] = useState<string | null>(first ? keyOf(first) : null);
  const f = fields.find((x) => keyOf(x) === sel) ?? null;
  return (
    <div className="stack">
      <FieldTable data={pe.bytes} fields={fields} selected={sel} onSelect={(x) => setSel(keyOf(x))} caption={caption} keyOf={keyOf} />
      {f ? <DetailCard key={sel} pe={pe} field={f} group={group} owner={owner} /> : <p className="muted sw-small">Pick a field to see its detail card.</p>}
    </div>
  );
}

const IMPORTANT_SECTION_FLAGS = new Set([0x20, 0x40, 0x80, 0x02000000, 0x10000000, 0x20000000, 0x40000000, 0x80000000]);
function sectionFlagDefs(value: number): FlagDef[] {
  return PE_CONSTANTS.SECTION_FLAGS.filter(([bit]) => IMPORTANT_SECTION_FLAGS.has(bit) || ((value >>> 0) & bit) !== 0).map(([bit, name]) => ({ bit, name }));
}
const tableDefs = (t: [number, string, string][]): FlagDef[] => t.filter(([, n]) => !n.startsWith('RESERVED')).map(([bit, name, meaning]) => ({ bit, name, meaning }));


function Table(props: { caption: string; head: string[]; rows: ReactNode[][]; max?: number }) {
  const rows = props.max ? props.rows.slice(0, props.max) : props.rows;
  return (
    <div className="table-wrap sw-maxh">
      <table className="table">
        <caption className="sr-only">{props.caption}</caption>
        <thead><tr>{props.head.map((h) => <th key={h} scope="col">{h}</th>)}</tr></thead>
        <tbody>{rows.map((r, i) => <tr key={i}>{r.map((c, j) => <td key={j} className={typeof c === 'string' && /^0x|^\d/.test(c) ? 'num' : undefined}>{c}</td>)}</tr>)}</tbody>
      </table>
      {props.max && props.rows.length > props.max && <p className="muted sw-small" style={{ padding: 8 }}>First {props.max} of {num(props.rows.length)} shown.</p>}
    </div>
  );
}

// ---------------------------------------------------------------- node views
function NodeView({ pe, id, select }: { pe: PEFile; id: string; select: (id: string) => void }) {
  const d = pe.bytes;
  const absent = (what: string, why: string) => <p className="note">{what} is not present in this file. {why}</p>;
  if (id === 'dos') {
    if (!pe.dos) return absent('A DOS header', 'Without MZ this is not a PE file.');
    return <FieldPanel pe={pe} fields={pe.dos.fields} group="DOS" caption="DOS header fields" initial="e_lfanew" />;
  }
  if (id === 'stub') {
    if (!pe.dos || !pe.dos.stub.size) return absent('A DOS stub', 'Some hand-made files put the PE header right after the DOS header.');
    const st = pe.dos.stub;
    return (
      <div className="stack">
        <p className="sw-small">A tiny 16-bit DOS program between the DOS header and the PE header. Run under MS-DOS, it prints a message and exits. Windows skips it and follows e_lfanew.</p>
        <div className="sw-stats">
          <Stat label="Offset" value={hx(st.offset)} mono /><Stat label="Size" value={`${st.size} bytes`} />
          <Stat label="Message" value={st.message ? `"${st.message}"` : 'not found'} />
        </div>
        <MiniHex data={d} start={st.offset} end={st.offset + st.size} label="DOS stub bytes" />
      </div>
    );
  }
  if (id === 'rich') {
    if (!pe.rich) return absent('A Rich header', 'Microsoft linkers write it; MinGW and many other tool chains do not.');
    const r = pe.rich;
    return (
      <div className="stack">
        <p className="sw-small">An XOR-encoded list of the build tools (product id, build number, how many objects). The loader ignores it. Analysts use it to group samples built in the same environment.</p>
        <div className="sw-stats">
          <Stat label="XOR key" value={hx(r.key, 8)} mono /><Stat label="Starts at" value={hx(r.offset)} mono />
          <Stat label="Checksum" value={r.checksumValid ? 'matches the key' : 'does not match: header may be edited'} />
        </div>
        <Table caption="Rich header entries" head={['Product id', 'Build', 'Count', 'Comp id']} rows={r.entries.map((e) => [String(e.productId), String(e.build), String(e.count), hx(e.compId, 8)])} />
        <MiniHex data={d} start={r.offset} end={r.end} label="Rich header bytes" />
      </div>
    );
  }
  if (id === 'nt') {
    const f = ntSignatureField(pe);
    if (!f) return absent('A PE signature', 'e_lfanew does not point at "PE\\0\\0".');
    return <FieldPanel pe={pe} fields={[f]} group="NT" caption="NT signature" />;
  }
  if (id === 'file') {
    const fh = pe.fileHeader;
    if (!fh) return absent('A file header', 'The NT headers could not be read.');
    return (
      <div className="stack">
        <FieldPanel pe={pe} fields={fh.fields} group="COFF" caption="COFF file header fields" initial="Machine" />
        <FlagGrid label="Characteristics" value={fh.characteristics} flags={tableDefs(PE_CONSTANTS.FILE_CHARACTERISTICS)} />
      </div>
    );
  }
  if (id === 'optional') {
    const oh = pe.optionalHeader;
    if (!oh) return absent('An optional header', 'The NT headers could not be read.');
    return (
      <div className="stack">
        <div className="sw-stats">
          <Stat label="Format" value={`${oh.format} (Magic ${hx(oh.magic)})`} />
          <Stat label="Entry point" value={pe.entryPoint ? `${hx(pe.entryPoint.rva)} in ${pe.entryPoint.section ?? 'no section'}` : '-'} mono />
          <Stat label="ImageBase" value={hx(oh.imageBase)} mono />
          <Stat label="Subsystem" value={oh.subsystemName} />
        </div>
        <FieldPanel pe={pe} fields={oh.fields} group="OPT" caption="Optional header fields" initial="AddressOfEntryPoint" />
        <FlagGrid label="DllCharacteristics" value={oh.dllCharacteristics} flags={tableDefs(PE_CONSTANTS.DLL_CHARACTERISTICS)} />
      </div>
    );
  }
  if (id === 'dirs') {
    return (
      <div className="stack">
        <p className="sw-small">Sixteen slots of 8 bytes: an address and a size. Each one points at a table the loader or a tool needs. Address 0 and size 0 means the table is not there.</p>
        <Table caption="Data directories" head={['#', 'Name', 'Address', 'Size', 'In section']} rows={pe.dataDirectories.map((x) => [
          String(x.index),
          <button type="button" className="sw-linkbtn" onClick={() => select(`dir-${x.index}`)}>{x.name}</button>,
          x.present ? hx(x.rva) : '-', x.present ? hx(x.size) : '-', x.present ? (x.index === 4 ? 'file offset' : x.section ?? 'none') : <span className="muted">not present</span>,
        ])} />
      </div>
    );
  }
  if (id.startsWith('dir-')) {
    const dd = pe.dataDirectories[Number(id.slice(4))];
    if (!dd) return null;
    return (
      <div className="stack">
        <p className="sw-small"><strong className="mono">{dd.name}</strong>: {dd.meaning}</p>
        <div className="sw-stats">
          <Stat label="Present" value={dd.present ? 'yes' : 'no'} />
          <Stat label={dd.index === 4 ? 'File offset' : 'RVA'} value={hx(dd.rva)} mono />
          <Stat label="Size" value={`${hx(dd.size)} (${dd.size})`} mono />
          <Stat label="Data at file offset" value={dd.fileOffset !== null ? hx(dd.fileOffset) : '-'} mono />
        </div>
        <FieldPanel pe={pe} fields={dataDirFields(pe, dd)} group="DD" caption={`${dd.name} directory entry`} owner={dd.name} />
      </div>
    );
  }
  if (id === 'sections') {
    return (
      <div className="stack">
        <p className="sw-small">One 40-byte header per section. Each says where the section lives in memory (RVA, VirtualSize), where its bytes are in the file (PointerToRawData, SizeOfRawData) and what it may do (R W X).</p>
        <Table caption="Section table" head={['Name', 'RVA', 'VirtualSize', 'Raw offset', 'Raw size', 'R W X', 'Entropy']} rows={pe.sections.map((s) => [
          <button type="button" className="sw-linkbtn mono" onClick={() => select(`sec-${s.index}`)}>{s.name || '(no name)'}</button>,
          hx(s.virtualAddress), hx(s.virtualSize), hx(s.pointerToRawData), hx(s.sizeOfRawData), <span className="mono">{perms(s)}</span>, s.sizeOfRawData ? s.entropy.toFixed(2) : '-',
        ])} />
      </div>
    );
  }
  if (id.startsWith('sec-')) {
    const s = pe.sections.find((x) => x.index === Number(id.slice(4)));
    if (!s) return null;
    return (
      <div className="stack">
        <div className="sw-stats">
          <Stat label="Memory" value={`${hx(s.virtualAddress)} to ${hx(s.virtualAddress + s.virtualSize)}`} mono />
          <Stat label="File" value={s.sizeOfRawData ? `${hx(s.pointerToRawData)} to ${hx(s.pointerToRawData + s.sizeOfRawData)}` : 'no bytes in the file'} mono />
          <Stat label="Permissions" value={perms(s)} mono />
          <Stat label="Entropy" value={s.sizeOfRawData ? `${s.entropy.toFixed(2)}: ${entropyLabel(s.entropy).split(':')[0]}` : '-'} />
        </div>
        {s.containsEntryPoint && <p className="note note-info sw-small">The entry point is in this section.</p>}
        {s.anomalies.map((a, i) => <p key={i} className="note note-warn sw-small">{a}</p>)}
        <FieldPanel pe={pe} fields={s.fields} group="SEC" caption={`Section header ${s.name}`} owner={s.name} initial="VirtualAddress" />
        <FlagGrid label="Characteristics" value={s.characteristics & ~0x00f00000} flags={sectionFlagDefs(s.characteristics & ~0x00f00000)} bits={32} />
      </div>
    );
  }
  if (id === 'imports') {
    const all = [...pe.imports, ...pe.delayImports];
    if (!all.length) return absent('An import table', 'A program with no imports must find every API itself, which is common in packed files and shellcode-like loaders.');
    return (
      <div className="stack">
        <p className="sw-small">Each DLL has a name, a list of wanted functions (Import Name Table) and the IAT slots the loader fills with real addresses. Code calls through the IAT slot. Imphash: <span className="mono">{pe.imphash || '-'}</span></p>
        {all.map((dll) => (
          <details key={`${dll.dll}-${dll.descriptorOffset}-${dll.delayLoad}`} className="sw-group" open={all.length <= 2}>
            <summary><span className="sw-twisty"><Icon name="chevron" size={12} /></span><span className="mono">{dll.dll}</span><span className="muted">{dll.functions.length} functions{dll.delayLoad ? ', delay-load' : ''}{dll.bound ? ', bound' : ''}, IAT at {hx(dll.iatRva)}</span></summary>
            <div style={{ padding: '0 8px 8px' }}>
              <Table caption={`Functions imported from ${dll.dll}`} head={['Function', 'Hint', 'IAT slot RVA', 'IAT slot VA']} rows={dll.functions.map((f) => [
                <span className="mono">{f.name ?? `ordinal ${f.ordinal}${f.ordinalName ? ` (${f.ordinalName})` : ''}`}</span>,
                f.hint !== null ? String(f.hint) : '-', hx(f.iatRva), hx(f.iatVa),
              ])} />
            </div>
          </details>
        ))}
        {pe.boundImports.length > 0 && <p className="muted sw-small">Bound imports: {pe.boundImports.map((b) => b.dll).join(', ')}.</p>}
        <p className="muted sw-small">The import explorer groups these functions by capability.</p>
      </div>
    );
  }
  if (id === 'exports') {
    const ex = pe.exports;
    if (!ex) return absent('An export table', pe.isDll ? 'A DLL with no exports can still run code in DllMain.' : 'Normal for an EXE.');
    return (
      <div className="stack">
        <div className="sw-stats">
          <Stat label="DLL name" value={ex.dllName ?? '-'} mono /><Stat label="Ordinal base" value={String(ex.base)} />
          <Stat label="Functions" value={String(ex.numberOfFunctions)} /><Stat label="Names" value={String(ex.numberOfNames)} />
        </div>
        <Table caption="Exported functions" head={['Ordinal', 'Name', 'RVA', 'Section or forwarder']} rows={ex.functions.map((f) => [
          String(f.ordinal), f.name ? <span className="mono">{f.name}</span> : <span className="muted">(by ordinal only)</span>, hx(f.rva), f.forwarder ? <span className="mono">forwards to {f.forwarder}</span> : f.section ?? '-',
        ])} />
        <FieldPanel pe={pe} fields={ex.fields} group="EXP" caption="Export directory fields" />
      </div>
    );
  }
  if (id === 'resources') {
    const r = pe.resources;
    if (!r) return absent('A resource section', 'Console tools often have none.');
    return (
      <div className="stack">
        <Table caption="Resources" head={['Type', 'Name', 'Language', 'Size', 'File offset', 'Entropy', 'Looks like']} rows={r.entries.map((e) => [
          e.typeName, String(e.name), String(e.language), String(e.size), e.fileOffset !== null ? hx(e.fileOffset) : '-', e.entropy.toFixed(2), e.magic[0]?.name ?? '-',
        ])} />
        {r.versionInfo && Object.keys(r.versionInfo.strings).length > 0 && (
          <div className="sw-card">
            <h4>Version information</h4>
            <dl>{Object.entries(r.versionInfo.strings).map(([k, v]) => <Fragment key={k}><dt>{k}</dt><dd>{v}</dd></Fragment>)}</dl>
            <p className="muted sw-small">Written by whoever built the file. Easy to fake, but useful for grouping and for spotting a mismatch with the real program.</p>
          </div>
        )}
        {r.manifest && <details className="sw-details"><summary>Manifest (XML)</summary><pre className="hexgrid sw-wrap">{r.manifest.slice(0, 4000)}</pre></details>}
      </div>
    );
  }
  if (id === 'relocs') {
    const r = pe.relocations;
    if (!r) return absent('A base relocation table', 'Without relocations the image can only load at its ImageBase, so ASLR cannot move it.');
    return (
      <div className="stack">
        <p className="sw-small">A list of places that hold absolute addresses. If the loader moves the image (ASLR), it adds the difference to each of them.</p>
        <div className="sw-stats">
          <Stat label="Blocks (4 KB pages)" value={String(r.blockCount)} /><Stat label="Entries" value={String(r.entryCount)} />
          {Object.entries(r.types).map(([k, v]) => <Stat key={k} label={k} value={String(v)} />)}
        </div>
        <Table caption="Relocation blocks" head={['Page RVA', 'Block size', 'Entries']} rows={r.blocks.map((b) => [hx(b.pageRva), String(b.size), String(b.entries)])} max={60} />
      </div>
    );
  }
  if (id === 'tls') {
    const t = pe.tls;
    if (!t) return absent('A TLS directory', 'So no TLS callbacks run before the entry point.');
    return (
      <div className="stack">
        <p className="note note-warn sw-small">TLS callbacks run before the entry point. Set a breakpoint on each one before you trust what the entry point shows.</p>
        <Table caption="TLS callbacks" head={['VA', 'RVA', 'Section', 'File offset']} rows={t.callbacks.map((va, i) => {
          const rva = t.callbackRvas[i];
          const off = rvaToOffset(pe, rva);
          return [hx(va), hx(rva), sectionForRva(pe, rva).section?.name ?? '-', off.value !== null ? hx(off.value) : '-'];
        })} />
        <FieldPanel pe={pe} fields={t.fields} group="TLS" caption="TLS directory fields" />
      </div>
    );
  }
  if (id === 'debug') {
    if (!pe.debug.length) return absent('A debug directory', 'No PDB path or other build details are left in it.');
    return (
      <div className="stack">
        <Table caption="Debug entries" head={['Type', 'Size', 'File offset', 'Details']} rows={pe.debug.map((e) => [
          e.typeName, String(e.sizeOfData), hx(e.pointerToRawData), e.codeView ? <span className="mono sw-wrap">{e.codeView.signature} {e.codeView.pdbPath}{e.codeView.guid ? ` ${e.codeView.guid} age ${e.codeView.age}` : ''}</span> : '-',
        ])} />
        <p className="muted sw-small">A PDB path can show a user name, a project name or a build folder. Treat it as a lead: it is plain text and can be changed.</p>
      </div>
    );
  }
  if (id === 'cert') {
    const c = pe.certificate;
    if (!c) return absent('A certificate table', 'The file is not signed (Authenticode).');
    return (
      <div className="stack">
        <p className="sw-small">The Security directory address is a file offset, not an RVA. The signature data sits after the sections and is not loaded into memory. MIHx01 reads the headers only; it does not verify the signature.</p>
        <Table caption="Certificate entries" head={['Offset', 'Length', 'Revision', 'Type']} rows={c.entries.map((e) => [hx(e.offset), String(e.length), hx(e.revision), e.typeName])} />
      </div>
    );
  }
  if (id === 'clr') {
    const c = pe.clr;
    if (!c) return absent('A .NET header', 'This is native code, so a disassembler (not a .NET decompiler) is the right tool.');
    return (
      <div className="stack">
        <p className="sw-small">This is a .NET assembly. Its code is IL bytecode, so a .NET decompiler shows near-source code.</p>
        <div className="sw-stats">
          <Stat label="Runtime" value={c.runtimeVersion} /><Stat label="Metadata version" value={c.metadataVersion ?? '-'} />
          <Stat label="Flags" value={c.flagNames.join(', ') || hx(c.flags)} /><Stat label="Entry point token" value={hx(c.entryPointToken, 8)} mono />
        </div>
      </div>
    );
  }
  if (id === 'overlay') {
    const o = pe.overlay;
    if (!o || !o.size) return absent('An overlay', 'The file ends where the last section ends.');
    return (
      <div className="stack">
        <p className="sw-small">Bytes after the last section. The loader does not map them, but the program can read its own file to use them (installers, droppers and signed files do).</p>
        <div className="sw-stats">
          <Stat label="Offset" value={hx(o.offset)} mono /><Stat label="Size" value={fmtSize(o.size)} />
          <Stat label="Entropy" value={o.entropy.toFixed(2)} /><Stat label="Starts like" value={o.magic[0]?.name ?? 'no known signature'} />
          <Stat label="Certificate inside" value={o.containsCertificate ? 'yes' : 'no'} />
        </div>
        <MiniHex data={d} start={o.offset} end={Math.min(o.offset + 32, d.length)} label="First overlay bytes" />
      </div>
    );
  }
  if (id === 'anomalies') {
    const list = sortAnomalies(pe.anomalies);
    if (!list.length) return <p className="note note-ok">No anomalies: the structure looks like a normal build.</p>;
    return (
      <div className="stack">
        <p className="sw-small">Things that parsed but look unusual, most serious first. An anomaly is a reason to look closer, not proof of anything.</p>
        <ul className="sw-anoms">
          {list.map((a, i) => <li key={i}><SeverityBadge s={a.severity} /><span>{a.message}{a.where && <span className="muted"> ({a.where})</span>}</span></li>)}
        </ul>
      </div>
    );
  }
  return null;
}

const NODE_INFO: Record<string, string> = {
  dos: 'The first 64 bytes. Only e_magic and e_lfanew matter to Windows.',
  stub: 'An old DOS program kept for compatibility.',
  rich: 'Build tool fingerprint left by Microsoft linkers.',
  nt: 'The 4-byte PE signature at e_lfanew.',
  file: 'CPU, number of sections, build time and file flags.',
  optional: 'How to load the image: entry point, base address, sizes and security flags.',
  dirs: 'Pointers to the tables inside the image.',
  sections: 'Where each part of the file goes in memory.',
  imports: 'The DLL functions the program asks the loader for.',
  exports: 'Functions this file offers to others.',
  resources: 'Icons, version information, manifest and other embedded data.',
  relocs: 'Fix-ups the loader applies when the image moves.',
  tls: 'Thread-local storage, and callbacks that run before the entry point.',
  debug: 'Build details such as the PDB path.',
  cert: 'Authenticode signature data at the end of the file.',
  clr: 'Present only in .NET assemblies.',
  overlay: 'Data after the end of the last section.',
  anomalies: 'Unusual things the parser noticed.',
};

function crumb(nodes: TNode[], id: string): { label: string; info: string } {
  const path = findPath(nodes, id) ?? [];
  const all = flatten(nodes, new Set([...path, 'optional', 'dirs', 'sections']));
  const n = all.find((x) => x.node.id === id)?.node;
  const parents = path.map((p) => all.find((x) => x.node.id === p)?.node.label).filter(Boolean) as string[];
  const info = NODE_INFO[id] ?? (id.startsWith('sec-') ? 'One section header and what it says about memory and file layout.' : id.startsWith('dir-') ? 'One data directory entry: an address and a size.' : '');
  return { label: [...parents, n?.label ?? id].join(' / '), info };
}

export default function PeExplorer({ config, standalone }: WidgetProps) {
  const { source, sourceKey, setSourceKey } = useSource(config?.sample);
  const pe = useMemo(() => getPE(source.bytes), [source.bytes]);
  const tree = useMemo(() => buildTree(pe), [pe]);
  const initial = config?.node && findPath(tree, config.node) ? config.node : 'dos';
  const [selected, setSelected] = useState(initial);
  const [open, setOpen] = useState<Set<string>>(() => new Set(['optional', 'sections', ...(findPath(tree, initial) ?? [])]));
  const last = useRef(sourceKey);
  useEffect(() => {
    if (last.current === sourceKey) return;
    last.current = sourceKey;
    if (!findPath(tree, selected)) setSelected('dos');
  }, [sourceKey, tree, selected]);
  const sel = findPath(tree, selected) ? selected : 'dos';
  const c = crumb(tree, sel);
  const high = pe.anomalies.filter((a) => a.severity === 'high' || a.severity === 'medium').length;

  return (
    <WidgetShell
      title="PE explorer"
      sub={<>The headers and tables of {source.name}, read from its real bytes. {pe.isPE ? `${pe.is64 ? 'PE32+ (64-bit)' : 'PE32 (32-bit)'} ${pe.isDll ? 'DLL' : 'EXE'}, ${fmtSize(pe.size).split(' (')[0]}.` : 'Not a valid PE file.'}</>}
      controls={<SamplePicker value={sourceKey} onChange={setSourceKey} />}
      foot={LOCAL_NOTE}
      className={standalone ? 'sw-standalone' : ''}
    >
      {!pe.isPE && (
        <div className="note note-warn">
          This file is not a PE image{pe.errors.length ? `: ${pe.errors[0]}` : '.'} Only the parts that could be read are shown.
        </div>
      )}
      {high > 0 && (
        <p className="sw-small">
          <button type="button" className="sw-linkbtn" onClick={() => setSelected('anomalies')}>{high} anomal{high === 1 ? 'y' : 'ies'} of medium or high severity</button> found.
        </p>
      )}
      <div className="sw-pe">
        <nav className="panel" aria-label="PE structure tree">
          <Tree nodes={tree} selected={sel} onSelect={setSelected} open={open} setOpen={setOpen} />
        </nav>
        <div className="sw-pemain">
          <div className="sw-crumb">{c.info}<strong>{c.label}</strong></div>
          <NodeView key={`${sourceKey}:${sel}`} pe={pe} id={sel} select={(id) => {
            const p = findPath(tree, id) ?? [];
            setOpen(new Set([...open, ...p]));
            setSelected(id);
          }} />
        </div>
      </div>
      <p className="muted sw-small">Keys in the tree: Up and Down move, Right opens a group, Left closes it.</p>
    </WidgetShell>
  );
}
