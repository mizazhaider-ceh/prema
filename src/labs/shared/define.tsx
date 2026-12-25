// Turns a LabSpec into the LabEntry the app renders.
import type { LabEntry } from "../types";
import { LabShell } from "./LabShell";
import type { LabSpec } from "./spec";

export interface DefinedLab extends LabEntry {
  spec: LabSpec;
}

export function defineLab(spec: LabSpec): DefinedLab {
  const { Environment: _env, objective: _o, knowledge: _k, scenario: _s, tasks: _t, solution: _sol, explore: _e, layout: _l, seeded: _sd, ...entry } = spec;
  function Lab({ onComplete, completed }: { onComplete: (score?: number) => void; completed: boolean }) {
    return <LabShell spec={spec} onComplete={onComplete} completed={completed} />;
  }
  Lab.displayName = `Lab(${spec.id})`;
  return { ...entry, component: Lab, spec };
}
