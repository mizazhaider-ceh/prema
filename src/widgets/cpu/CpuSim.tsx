import { useState } from "react";
import type { CodeRunProps, WidgetProps } from "../types";
import { AsmCore } from "./AsmCore";
import { CPU_PRESETS, NOT_SUPPORTED, SUPPORTED_HELP } from "./presets";

/** ```asm-run blocks inside lessons. */
export function AsmRunBlock({ code, title }: CodeRunProps) {
  return <AsmCore initialCode={code} title={title ?? "Run it: step through the code"} variant="block" />;
}

function HelpPanel() {
  return (
    <details className="cv-help">
      <summary>Supported instructions</summary>
      <p className="muted">
        This is a 32-bit x86 teaching CPU. It assembles real machine code (the same bytes as nasm) and runs it with exact flag rules. It runs a subset of
        the instruction set:
      </p>
      <dl className="cv-help-list">
        {SUPPORTED_HELP.map((g) => (
          <div key={g.group}>
            <dt>{g.group}</dt>
            <dd className="mono">{g.items}</dd>
          </div>
        ))}
      </dl>
      <p className="note note-warn">{NOT_SUPPORTED}</p>
      <p className="muted">
        Start state: all registers 0, ESP = 0x0019FF80, code at 0x00401000, data at 0x00403000. The program stops at the end of the code, at hlt, or at a
        ret with an empty call stack. Run stops after 2000 steps.
      </p>
    </details>
  );
}

/** The cpu-sim widget: the CPU simulator with preset programs. Config: program=<preset id>. */
export function CpuSim({ config }: WidgetProps) {
  const first = CPU_PRESETS.find((p) => p.id === config?.program) ?? CPU_PRESETS[0];
  const [id, setId] = useState(first.id);
  const preset = CPU_PRESETS.find((p) => p.id === id) ?? first;
  return (
    <AsmCore
      key={preset.id}
      initialCode={preset.code}
      title="CPU simulator"
      variant="sim"
      headExtra={
        <label className="cv-picker">
          <span className="sr-only">Preset program</span>
          <select className="select" value={id} onChange={(e) => setId(e.target.value)} aria-label="Preset program">
            {CPU_PRESETS.map((p) => (
              <option key={p.id} value={p.id}>
                {p.title}
              </option>
            ))}
          </select>
        </label>
      }
      intro={
        <>
          <p className="cv-goal">{preset.goal}</p>
          <p className="muted cv-try">
            <strong>Try:</strong> {preset.tryThis}
          </p>
        </>
      }
      after={<HelpPanel />}
    />
  );
}
