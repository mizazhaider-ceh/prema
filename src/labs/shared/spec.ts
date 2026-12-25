// The shape of one lab, its tasks and their validators. Pure TypeScript (no React), so tests can import it.
import type { ComponentType } from "react";
import type { LabEntry } from "../types";

/** Anything an environment (a widget or a lab panel) reports: widget onEvent events and lab panel events. */
export interface LabEvent {
  type: string;
  detail?: unknown;
}

/** Per-learner context: a seed for labs that generate their own numbers. */
export interface LabCtx {
  seed: number;
}

/** The value a learner gives for one task. */
export type TaskValue = string | string[] | number[] | LabEvent | null;

/** A check result: true, false, or false with a message that names the mistake. */
export type CheckResult = boolean | { ok: false; msg: string };

/** Text that may need engine data: a function is called only when the text is shown. */
export type Text = string | ((ctx: LabCtx) => string);

interface Base {
  id: string;
  /** what to do, one or two short sentences (inline `code` allowed) */
  prompt: Text;
  /** optional code or data shown under the prompt (monospace block) */
  code?: Text;
  /** shown one at a time on request */
  hints: Text[];
  /** shown after the task passes: why the answer is right */
  explain: Text;
}

export interface TextTask extends Base {
  kind: "text";
  label: string;
  placeholder?: string;
  mono?: boolean;
  check: (v: string, ctx: LabCtx) => CheckResult;
  answer: (ctx: LabCtx) => string;
  /** a typical wrong answer (tests) */
  wrong?: string;
}

export interface Field {
  label: string;
  placeholder?: string;
  mono?: boolean;
  check: (v: string, ctx: LabCtx) => CheckResult;
  answer: (ctx: LabCtx) => string;
  wrong?: string;
}

export interface FieldsTask extends Base {
  kind: "fields";
  fields: Field[];
}

export interface ChoiceTask extends Base {
  kind: "choice";
  /** a function when the options come from engine data */
  options: string[] | ((ctx: LabCtx) => string[]);
  correct: (ctx: LabCtx) => number;
  /** optional reason per option, shown when that option is picked */
  why?: string[];
}

export interface MultiTask extends Base {
  kind: "multi";
  options: string[];
  correct: (ctx: LabCtx) => number[];
}

/** Rows, each matched with one of the same options (a select per row). Value: option index per row, as strings. */
export interface MatchTask extends Base {
  kind: "match";
  /** a function when the rows come from engine data */
  rows: string[] | ((ctx: LabCtx) => string[]);
  options: string[];
  /** correct option index per row; a row may accept several */
  correct: (ctx: LabCtx) => (number | number[])[];
}

/** Build a sequence by clicking items (blocks of a graph, steps). Value: item indexes in order. */
export interface SequenceTask extends Base {
  kind: "sequence";
  items: string[];
  correct: (ctx: LabCtx) => number[];
}

/** Done when the environment reports a matching event. */
export interface EventTask extends Base {
  kind: "event";
  /** what the learner does, shown as the status line until it passes */
  waiting: string;
  match: (e: LabEvent, ctx: LabCtx) => CheckResult;
  /** a correct event (tests and the solution) */
  sample: (ctx: LabCtx) => LabEvent;
}

/** Self-assessment: written work the app cannot judge. Done when every box is ticked (and the note is long enough). */
export interface ChecklistTask extends Base {
  kind: "checklist";
  items: string[];
  /** optional notes box, e.g. a hypothesis list; minimum number of non-empty lines */
  notes?: { label: string; minLines: number; placeholder?: string };
}

export type TaskSpec = TextTask | FieldsTask | ChoiceTask | MultiTask | MatchTask | SequenceTask | EventTask | ChecklistTask;

export interface EnvProps {
  emit: (e: LabEvent) => void;
  ctx: LabCtx;
}

export interface LabSpec extends Omit<LabEntry, "component"> {
  objective: string;
  /** lessons to know first, by id, with one line why */
  knowledge: { lesson: string; why: string }[];
  scenario: { file: string; story: string[] };
  /** the interactive environment: reuses the widgets and engines */
  Environment: ComponentType<EnvProps>;
  /** "split": tasks sit next to the environment on wide screens; "stack": tasks go below a wide environment */
  layout?: "split" | "stack";
  /** the lab generates numbers from a per-learner seed (a "New numbers" button appears) */
  seeded?: boolean;
  tasks: TaskSpec[];
  /** the solution walkthrough, one step per line */
  solution: (ctx: LabCtx) => string[];
  /** ideas for going further */
  explore: string[];
}
