import { useMemo, useState, type ReactNode } from "react";
import { GLOSSARY, termSlug } from "../lib/content";
import { navigate, type Route } from "../app/router";
import { API_KB, CATEGORY_LABELS, type CapabilityCategory } from "../engine/pe/capabilities";
import { MAGIC_SIGNATURES } from "../engine/bytes/magic";
import { INSTRUCTIONS, INSTRUCTION_CATEGORY_LABELS, type InstructionRef } from "../content/reference/instructions";
import { JCC, CMP_GUIDE } from "../content/reference/jcc";
import {
  COMMON_SECTIONS, DATA_DIRECTORIES, DLL_CHARACTERISTICS, DOS_HEADER, FILE_CHARACTERISTICS, FILE_HEADER, NT_SIGNATURE, OPTIONAL_HEADER, SECTION_FLAGS, SECTION_HEADER, type FieldRef, type FlagRef,
} from "../content/reference/pe";
import { PERSISTENCE_KEYS } from "../content/reference/persistence";
import { MdInline } from "../ui/Markdown";
import { PageHead, useTitle } from "../ui/bits";
import { Icon } from "../ui/Icon";

export const REF_TABS = [
  { id: "glossary", label: "Glossary" },
  { id: "instructions", label: "Instructions" },
  { id: "apis", label: "Windows APIs" },
  { id: "pe", label: "PE structure" },
  { id: "jcc", label: "Jumps and flags" },
  { id: "persistence", label: "Persistence keys" },
  { id: "magic", label: "Magic bytes" },
] as const;
type TabId = (typeof REF_TABS)[number]["id"];

export function Reference({ route }: { route: Route }) {
  const tabParam = route.query.get("tab") as TabId | null;
  const tab: TabId = REF_TABS.some((t) => t.id === tabParam) ? tabParam! : "glossary";
  const label = REF_TABS.find((t) => t.id === tab)!.label;
  useTitle(`${label} reference`);
  const q = route.query.get("q") ?? "";
  const go = (id: TabId) => navigate(`/reference?tab=${id}`, true);
  const onKey = (e: React.KeyboardEvent, i: number) => {
    const n = REF_TABS.length;
    let j = -1;
    if (e.key === "ArrowRight") j = (i + 1) % n;
    else if (e.key === "ArrowLeft") j = (i - 1 + n) % n;
    else if (e.key === "Home") j = 0;
    else if (e.key === "End") j = n - 1;
    if (j >= 0) { e.preventDefault(); go(REF_TABS[j].id); window.setTimeout(() => document.getElementById(`tab-${REF_TABS[j].id}`)?.focus(), 0); }
  };
  return (
    <div className="page reference">
      <PageHead title="Reference" lead="Quick answers while you analyse: terms, the instruction subset, Windows APIs, PE offsets, jump conditions, persistence locations and file signatures." />
      <div className="tabs ref-tabs" role="tablist" aria-label="Reference sections">
        {REF_TABS.map((t, i) => (
          <button key={t.id} id={`tab-${t.id}`} type="button" role="tab" className="tab" aria-selected={tab === t.id} aria-controls="ref-panel" tabIndex={tab === t.id ? 0 : -1} onClick={() => go(t.id)} onKeyDown={(e) => onKey(e, i)}>
            {t.label}
          </button>
        ))}
      </div>
      <div id="ref-panel" role="tabpanel" aria-labelledby={`tab-${tab}`} className="ref-panel">
        {tab === "glossary" ? <GlossaryTab initial={q} key={q} /> : null}
        {tab === "instructions" ? <InstructionsTab /> : null}
        {tab === "apis" ? <ApisTab initial={q} /> : null}
        {tab === "pe" ? <PeTab /> : null}
        {tab === "jcc" ? <JccTab /> : null}
        {tab === "persistence" ? <PersistenceTab /> : null}
        {tab === "magic" ? <MagicTab /> : null}
      </div>
    </div>
  );
}

function Filter({ value, onChange, label, placeholder }: { value: string; onChange: (v: string) => void; label: string; placeholder: string }) {
  return (
    <div className="ref-filter">
      <Icon name="search" size={16} />
      <label className="sr-only" htmlFor="ref-filter">{label}</label>
      <input id="ref-filter" className="input" value={value} onChange={(e) => onChange(e.target.value)} placeholder={placeholder} autoComplete="off" spellCheck={false} />
    </div>
  );
}

function GlossaryTab({ initial }: { initial: string }) {
  const [f, setF] = useState(initial);
  const needle = f.trim().toLowerCase();
  const list = useMemo(() => GLOSSARY.filter((g) => !needle || g.term.toLowerCase().includes(needle) || g.aka.some((a) => a.toLowerCase().includes(needle)) || g.def.toLowerCase().includes(needle)), [needle]);
  const letters = useMemo(() => {
    const m = new Map<string, typeof list>();
    for (const g of list) {
      const ch = /[a-z]/i.test(g.term[0]) ? g.term[0].toUpperCase() : "#";
      m.set(ch, [...(m.get(ch) ?? []), g]);
    }
    return [...m.entries()].sort((a, b) => (a[0] === "#" ? -1 : b[0] === "#" ? 1 : a[0].localeCompare(b[0])));
  }, [list]);
  return (
    <>
      <Filter value={f} onChange={setF} label="Filter the glossary" placeholder={`Filter ${GLOSSARY.length} terms`} />
      <nav className="az" aria-label="Jump to a letter">
        {letters.map(([l]) => (
          <a key={l} href={`#/reference?tab=glossary`} onClick={(e) => { e.preventDefault(); document.getElementById(`az-${l}`)?.scrollIntoView({ block: "start" }); }}>{l}</a>
        ))}
      </nav>
      {!list.length ? <p className="muted">No term matches "{f}".</p> : null}
      {letters.map(([l, gs]) => (
        <section key={l} className="az-section" aria-labelledby={`az-${l}`}>
          <h2 id={`az-${l}`} className="az-letter">{l}</h2>
          <dl className="gloss">
            {gs.map((g) => (
              <div key={g.term} id={`term-${termSlug(g.term)}`} className="gloss-item">
                <dt>
                  {g.concepts[0] ? <a href={`#/concept/${g.concepts[0]}`}>{g.term}</a> : g.term}
                  {g.aka.length ? <span className="muted gloss-aka"> also {g.aka.join(", ")}</span> : null}
                </dt>
                <dd><MdInline text={g.def} /></dd>
              </div>
            ))}
          </dl>
        </section>
      ))}
    </>
  );
}

function InstructionsTab() {
  const cats = Object.keys(INSTRUCTION_CATEGORY_LABELS) as InstructionRef["category"][];
  return (
    <>
      <p className="muted ref-intro">The {INSTRUCTIONS.length} instructions that the PREMA assembler and CPU simulator run. 32-bit, Intel syntax: destination first.</p>
      {cats.map((c) => {
        const list = INSTRUCTIONS.filter((i) => i.category === c);
        if (!list.length) return null;
        return (
          <section key={c} className="ref-section" aria-labelledby={`ic-${c}`}>
            <h2 id={`ic-${c}`} className="ref-h">{INSTRUCTION_CATEGORY_LABELS[c]}</h2>
            <div className="table-wrap">
              <table className="table ref-table">
                <thead><tr><th scope="col">Instruction</th><th scope="col">What it does</th><th scope="col">Flags</th></tr></thead>
                <tbody>
                  {list.map((i) => (
                    <tr key={i.mnemonic}>
                      <td className="mono nowrap"><a href={`#/instruction/${i.mnemonic}`}>{i.mnemonic.toUpperCase()}</a>{i.aliases?.length ? <span className="muted"> / {i.aliases.join(" / ").toUpperCase()}</span> : null}</td>
                      <td>{i.what}</td>
                      <td className="ref-flags">{i.flags}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        );
      })}
    </>
  );
}

function ApisTab({ initial }: { initial: string }) {
  const [f, setF] = useState(initial);
  const needle = f.trim().toLowerCase();
  const all = Object.values(API_KB);
  const cats = Object.keys(CATEGORY_LABELS) as CapabilityCategory[];
  const match = (a: (typeof all)[number]) => !needle || a.name.toLowerCase().includes(needle) || a.description.toLowerCase().includes(needle) || a.dll.includes(needle);
  return (
    <>
      <Filter value={f} onChange={setF} label="Filter Windows APIs" placeholder={`Filter ${all.length} APIs by name, DLL or purpose`} />
      <p className="muted ref-intro">Grouped by what an import suggests. An API can sit in more than one group. Amber names are often important on their own.</p>
      {cats.map((c) => {
        const list = all.filter((a) => a.categories.includes(c) && match(a)).sort((a, b) => a.name.localeCompare(b.name));
        if (!list.length) return null;
        return (
          <section key={c} className="ref-section" aria-labelledby={`ac-${c}`}>
            <h2 id={`ac-${c}`} className="ref-h">{CATEGORY_LABELS[c]} <span className="muted tnum">{list.length}</span></h2>
            <ul className="api-list">
              {list.map((a) => (
                <li key={a.name}>
                  <a href={`#/api/${a.name}`} className={"api-item is-" + a.interest}>
                    <span className="api-name mono">{a.name}</span>
                    <span className="api-dll mono muted">{a.dll}</span>
                    <span className="api-desc">{a.description}</span>
                  </a>
                </li>
              ))}
            </ul>
          </section>
        );
      })}
    </>
  );
}

function FieldTable({ title, rows, note }: { title: string; rows: FieldRef[]; note?: ReactNode }) {
  return (
    <section className="ref-section">
      <h3 className="ref-h3">{title}</h3>
      {note ? <p className="muted ref-note">{note}</p> : null}
      <div className="table-wrap">
        <table className="table ref-table">
          <thead><tr><th scope="col">Offset</th><th scope="col">Size</th><th scope="col">Field</th><th scope="col">Meaning</th></tr></thead>
          <tbody>{rows.map((r) => <tr key={r.offset + r.name}><td className="mono nowrap">{r.offset}</td><td className="nowrap">{r.size}</td><td className="mono">{r.name}</td><td>{r.note}</td></tr>)}</tbody>
        </table>
      </div>
    </section>
  );
}

function FlagTable({ title, rows }: { title: string; rows: FlagRef[] }) {
  return (
    <section className="ref-section">
      <h3 className="ref-h3">{title}</h3>
      <div className="table-wrap">
        <table className="table ref-table">
          <thead><tr><th scope="col">Value</th><th scope="col">Name</th><th scope="col">Meaning</th></tr></thead>
          <tbody>{rows.map((r) => <tr key={r.value}><td className="mono nowrap">{r.value}</td><td className="mono">{r.name}</td><td>{r.note}</td></tr>)}</tbody>
        </table>
      </div>
    </section>
  );
}

function PeTab() {
  return (
    <>
      <p className="muted ref-intro">PE32 (32-bit) layout. All offsets are hex. The file header starts at <span className="mono">e_lfanew + 4</span>, the optional header at <span className="mono">e_lfanew + 0x18</span>, and the section table right after the optional header.</p>
      <h2 className="ref-h">Headers</h2>
      <FieldTable title="DOS header (offset from the start of the file)" rows={DOS_HEADER} />
      <FieldTable title="NT signature" rows={[NT_SIGNATURE]} />
      <FieldTable title="File header (from e_lfanew + 4)" rows={FILE_HEADER} />
      <FlagTable title="File characteristics" rows={FILE_CHARACTERISTICS} />
      <FieldTable title="Optional header, PE32 (from e_lfanew + 0x18)" rows={OPTIONAL_HEADER} />
      <FlagTable title="DllCharacteristics" rows={DLL_CHARACTERISTICS} />
      <section className="ref-section">
        <h3 className="ref-h3">Data directories (each 8 bytes: RVA, then size)</h3>
        <div className="table-wrap">
          <table className="table ref-table">
            <thead><tr><th scope="col">Index</th><th scope="col">Directory</th><th scope="col">Meaning</th></tr></thead>
            <tbody>{DATA_DIRECTORIES.map((d) => <tr key={d.index}><td className="mono">{d.index}</td><td>{d.name}</td><td>{d.note}</td></tr>)}</tbody>
          </table>
        </div>
      </section>
      <h2 className="ref-h">Sections</h2>
      <FieldTable title="Section header (40 bytes each)" rows={SECTION_HEADER} />
      <FlagTable title="Section flags (Characteristics)" rows={SECTION_FLAGS} />
      <section className="ref-section">
        <h3 className="ref-h3">Common sections and their usual flags</h3>
        <div className="table-wrap">
          <table className="table ref-table">
            <thead><tr><th scope="col">Section</th><th scope="col">Flags</th><th scope="col">Meaning</th></tr></thead>
            <tbody>{COMMON_SECTIONS.map((s) => <tr key={s.name}><td className="mono">{s.name}</td><td className="mono nowrap">{s.flags}</td><td>{s.meaning}</td></tr>)}</tbody>
          </table>
        </div>
      </section>
      <section className="ref-section">
        <h3 className="ref-h3">Address formulas</h3>
        <ul className="formulas">
          <li><span className="mono">VA = ImageBase + RVA</span></li>
          <li><span className="mono">file offset = RVA - section.VirtualAddress + section.PointerToRawData</span></li>
          <li><span className="mono">RVA = file offset - section.PointerToRawData + section.VirtualAddress</span></li>
          <li>The right section is the one where <span className="mono">VirtualAddress &lt;= RVA &lt; VirtualAddress + max(VirtualSize, SizeOfRawData)</span>.</li>
        </ul>
      </section>
    </>
  );
}

function JccTab() {
  return (
    <>
      <p className="muted ref-intro">Conditional jumps read the flags that the last <span className="mono">cmp</span>, <span className="mono">test</span> or arithmetic instruction set. Short jumps use one opcode byte and an 8-bit offset; near jumps use <span className="mono">0F</span> plus a second byte and a 32-bit offset. Flipping a jump to its opposite only changes the low bit of the opcode (for example <span className="mono">74</span> to <span className="mono">75</span>).</p>
      <section className="ref-section">
        <h2 className="ref-h">After cmp a, b</h2>
        <div className="table-wrap">
          <table className="table ref-table">
            <thead><tr><th scope="col">C condition</th><th scope="col">Signed (int)</th><th scope="col">Unsigned (pointers, sizes)</th></tr></thead>
            <tbody>{CMP_GUIDE.map((r) => <tr key={r.c}><td className="mono">{r.c}</td><td className="mono"><a href={`#/instruction/${r.signed}`}>{r.signed}</a></td><td className="mono"><a href={`#/instruction/${r.unsigned}`}>{r.unsigned}</a></td></tr>)}</tbody>
          </table>
        </div>
      </section>
      <section className="ref-section">
        <h2 className="ref-h">Every conditional jump</h2>
        <div className="table-wrap">
          <table className="table ref-table">
            <thead><tr><th scope="col">Jump</th><th scope="col">Jumps when</th><th scope="col">Flags</th><th scope="col">Short</th><th scope="col">Near</th></tr></thead>
            <tbody>
              {JCC.map((j) => (
                <tr key={j.mnemonic}>
                  <td className="mono nowrap">{j.simulated ? <a href={`#/instruction/${j.mnemonic}`}>{j.mnemonic}</a> : j.mnemonic}{j.aliases.length ? <span className="muted"> / {j.aliases.join(" / ")}</span> : null}</td>
                  <td>{j.condition}{!j.simulated ? <span className="muted"> (not in the simulator)</span> : null}</td>
                  <td className="mono nowrap">{j.flags}</td>
                  <td className="mono">{j.short}</td>
                  <td className="mono nowrap">{j.near}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
      <section className="ref-section">
        <h2 className="ref-h">The flags</h2>
        <div className="table-wrap">
          <table className="table ref-table">
            <thead><tr><th scope="col">Flag</th><th scope="col">Bit in EFLAGS</th><th scope="col">Set to 1 when</th></tr></thead>
            <tbody>
              <tr><td className="mono">CF</td><td className="mono">0</td><td>An unsigned result does not fit (carry out, or borrow in a subtraction).</td></tr>
              <tr><td className="mono">PF</td><td className="mono">2</td><td>The low byte of the result has an even number of 1 bits.</td></tr>
              <tr><td className="mono">AF</td><td className="mono">4</td><td>There is a carry or borrow out of bit 3 (used for BCD).</td></tr>
              <tr><td className="mono">ZF</td><td className="mono">6</td><td>The result is zero.</td></tr>
              <tr><td className="mono">SF</td><td className="mono">7</td><td>The top bit of the result is 1 (negative as a signed number).</td></tr>
              <tr><td className="mono">OF</td><td className="mono">11</td><td>A signed result does not fit (for example 0x7FFFFFFF + 1).</td></tr>
            </tbody>
          </table>
        </div>
      </section>
    </>
  );
}

function PersistenceTab() {
  return (
    <>
      <p className="muted ref-intro">Places to check when a sample may start again after a reboot or logon. Compare them before and after a run (for example with Regshot) and look for new values.</p>
      <div className="table-wrap">
        <table className="table ref-table">
          <thead><tr><th scope="col">Location</th><th scope="col">What to look for</th><th scope="col">ATT&amp;CK</th></tr></thead>
          <tbody>{PERSISTENCE_KEYS.map((p) => <tr key={p.location}><td className="mono ref-path">{p.location}</td><td>{p.what}</td><td className="mono nowrap">{p.attack}</td></tr>)}</tbody>
        </table>
      </div>
    </>
  );
}

const hexBytes = (b: number[]) => b.map((x) => x.toString(16).toUpperCase().padStart(2, "0")).join(" ");
const asciiOf = (b: number[]) => b.map((x) => (x >= 0x20 && x < 0x7f ? String.fromCharCode(x) : ".")).join("");

function MagicTab() {
  return (
    <>
      <p className="muted ref-intro">The first bytes of a file tell you its real type, whatever the extension says. Offsets are from the start of the file.</p>
      <div className="table-wrap">
        <table className="table ref-table">
          <thead><tr><th scope="col">Type</th><th scope="col">Offset</th><th scope="col">Bytes</th><th scope="col">As text</th><th scope="col">Notes</th></tr></thead>
          <tbody>
            {MAGIC_SIGNATURES.map((m) => (
              <tr key={m.id}>
                <td>{m.name}<span className="muted"> {m.extension}</span></td>
                <td className="mono">{m.offset ? `0x${m.offset.toString(16).toUpperCase()}` : "0"}</td>
                <td className="mono nowrap">{hexBytes(m.bytes)}</td>
                <td className="mono">{asciiOf(m.bytes)}</td>
                <td>{m.description}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}
