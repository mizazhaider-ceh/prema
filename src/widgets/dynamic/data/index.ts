/** Scenario registry. Synthetic training data, built on first use and cached. */
import type { Scenario, ScenarioId } from "./types";
import { buildNotesSync } from "./notesSync";
import { buildInvoiceViewer } from "./invoiceViewer";
import { buildTrainer01 } from "./trainer01";

export const SCENARIO_IDS: ScenarioId[] = ["notes-sync", "invoice-viewer", "trainer01"];

const BUILDERS: Record<ScenarioId, () => Scenario> = {
  "notes-sync": buildNotesSync,
  "invoice-viewer": buildInvoiceViewer,
  trainer01: buildTrainer01,
};

const cache = new Map<ScenarioId, Scenario>();

export function getScenario(id: ScenarioId): Scenario {
  let s = cache.get(id);
  if (!s) {
    s = BUILDERS[id]();
    cache.set(id, s);
  }
  return s;
}

/** Build a fresh copy without the cache (tests use it to check determinism). */
export function buildScenario(id: ScenarioId): Scenario {
  return BUILDERS[id]();
}

export * from "./types";
