import { DEFAULT_FILTERS, applyFilters, getScenario, procIndex, type FilterRule, type PmEvent } from "../../widgets/dynamic/model";
import Procmon from "../../widgets/dynamic/Procmon";
import { lazy, pathEq, textEq } from "../shared/check";
import { defineLab } from "../shared/define";
import type { CheckResult, EnvProps, LabEvent } from "../shared/spec";

const S = lazy(() => getScenario("notes-sync"));
const IDX = lazy(() => procIndex(S()));
export const FILTER_LIMIT = 150;

const finding = (id: string) => S().findings.find((f) => f.id === id)!;
const ev = (fid: string, pred: (e: PmEvent) => boolean) => finding(fid).eventIds.map((i) => S().events[i]).find(pred)!;
const RUN_SET = lazy(() => ev("a-run", (e) => e.op === "RegSetValue"));
const INI_WRITE = lazy(() => ev("a-files", (e) => e.op === "WriteFile" && /settings\.ini$/i.test(e.path)));
const CHILD = lazy(() => ev("a-child", (e) => e.op === "Process Create"));
const runData = () => /Data: (.*)$/.exec(RUN_SET().detail)![1];
const valueName = () => RUN_SET().path.split("\\").pop()!;
const childCmd = () => /Command line: (.*)$/.exec(CHILD().detail)![1];

/** The events Procmon shows for these rules (the widget's own filter logic). */
export function visible(rules: FilterRule[], defaults: boolean): PmEvent[] {
  return applyFilters(S().events, [...(defaults ? DEFAULT_FILTERS : []), ...rules], IDX());
}

function filterCheck(target: () => PmEvent, what: string) {
  return (e: LabEvent): CheckResult => {
    if (e.type !== "filter-changed") return false;
    const d = e.detail as { rules?: FilterRule[]; defaults?: boolean } | undefined;
    if (!d || !Array.isArray(d.rules)) return false;
    const shown = visible(d.rules, d.defaults !== false);
    if (!shown.includes(target())) return { ok: false, msg: `Your filter hides ${what}. Check the column, the relation and the value of each rule.` };
    if (shown.length > FILTER_LIMIT) return { ok: false, msg: `Your filter shows ${shown.length} events and includes ${what}. Narrow it to ${FILTER_LIMIT} or fewer.` };
    return true;
  };
}
const filterSample = (fid: string): LabEvent => ({ type: "filter-changed", detail: { rules: finding(fid).filters.map((r) => ({ ...r, enabled: true })), defaults: true } });

function Environment({ emit }: EnvProps) {
  return <Procmon scenario="notes-sync" onEvent={emit} />;
}

export default defineLab({
  id: "lab-procmon",
  title: "Find the story in Procmon",
  level: "intermediate",
  track: "dynamic",
  minutes: 35,
  summary: "Filter 2000 synthetic Procmon events of notes_sync.exe down to the Run key write, the settings file and the child process, then mark what matters.",
  lessons: ["procmon", "process-monitoring", "dynamic-methodology", "persistence-concepts", "handles-registry-services"],
  concepts: ["procmon", "persistence", "run-key", "registry", "process"],
  objective: "Cut a noisy capture down to the few events that tell what a sample did, with filters you can explain.",
  knowledge: [
    { lesson: "procmon", why: "Filter rules: column, relation, value, include or exclude." },
    { lesson: "persistence-concepts", why: "The Run key starts a program at every logon." },
    { lesson: "process-monitoring", why: "Process Create events show parents, children and command lines." },
  ],
  scenario: {
    file: "notes_sync.exe",
    story: [
      "`notes_sync.exe` was run once in a lab VM with Procmon recording. The capture has about 2000 events, and most are Windows background noise.",
      "Your team wants three facts with evidence: how it stays on the machine, where it keeps its settings, and what it starts. Every event here is synthetic training data.",
    ],
  },
  layout: "stack",
  Environment,
  tasks: [
    {
      id: "filter-run",
      kind: "event",
      prompt: `Build a filter that shows the registry write to the Run key, with ${FILTER_LIMIT} events or fewer on screen.`,
      waiting: "Waiting for a filter that shows the Run key write.",
      hints: ["Open the filter panel (Ctrl+L). Include the sample's process name first.", "Add `Operation is RegSetValue` then Include. Two include rules on different columns must both match."],
      explain: () => `The event: ${RUN_SET().op} ${RUN_SET().path}. Filtering on the process plus the operation is the fastest way from thousands of events to a handful.`,
      match: filterCheck(RUN_SET, "the Run key write"),
      sample: () => filterSample("a-run"),
    },
    {
      id: "run-value",
      kind: "fields",
      prompt: "Read that event. What is the value name, and what program does it start?",
      fields: [
        { label: "Value name", check: (v) => textEq(v, valueName(), { caseless: true }), answer: () => valueName(), wrong: "Run" },
        { label: "Data (the command)", check: (v) => pathEq(v.replace(/"/g, ""), runData().replace(/"/g, "")), answer: () => runData(), wrong: "notes_sync.exe" },
      ],
      hints: ["Select the event; the Detail column and the properties show Type and Data.", "The value name is the last part of the Path."],
      explain: () => `Value ${valueName()} = ${runData()}. At the next logon Windows starts this command. This is persistence (ATT&CK T1547.001), proven by the event, not just by a string.`,
    },
    {
      id: "filter-ini",
      kind: "event",
      prompt: `Change your filter so it shows the write to the settings file (${FILTER_LIMIT} events or fewer).`,
      waiting: "Waiting for a filter that shows the settings file write.",
      hints: ["The operation that puts data in a file is WriteFile.", "Keep the process name rule, change the operation rule to WriteFile."],
      explain: () => `The event: WriteFile ${INI_WRITE().path} (${/Length: (\d+)/.exec(INI_WRITE().detail)?.[1]} bytes).`,
      match: filterCheck(INI_WRITE, "the settings file write"),
      sample: () => filterSample("a-files"),
    },
    {
      id: "ini-path",
      kind: "text",
      prompt: "What is the full path of the settings file?",
      label: "Path",
      hints: ["Read the Path column of the WriteFile event.", "It is under the user's AppData\\Roaming folder."],
      explain: () => `${INI_WRITE().path}. %APPDATA% is a common place for a program's own settings. Note it as an artefact to collect.`,
      check: (v) => pathEq(v, INI_WRITE().path),
      answer: () => INI_WRITE().path,
      wrong: "C:\\Users\\lab\\Desktop\\samples\\settings.ini",
    },
    {
      id: "filter-child",
      kind: "event",
      prompt: `Now a filter that shows the child process being created (${FILTER_LIMIT} events or fewer).`,
      waiting: "Waiting for a filter that shows the child Process Create.",
      hints: ["The parent logs a `Process Create` event.", "`Operation is Process Create` then Include is enough on its own."],
      explain: () => `${CHILD().process} created ${CHILD().path}. The Process Create event is logged by the parent, so it names who started whom.`,
      match: filterCheck(CHILD, "the child Process Create"),
      sample: () => filterSample("a-child"),
    },
    {
      id: "child-cmd",
      kind: "text",
      prompt: "What is the child's full command line?",
      label: "Command line",
      hints: ["The Detail of the Process Create event has PID and Command line.", "Copy it with the quotes and the argument."],
      explain: () => `${childCmd()}. Arguments often tell the purpose: here a check for updates. The process tree widget shows the same parent and child.`,
      check: (v) => pathEq(v.replace(/"/g, ""), childCmd().replace(/"/g, "")),
      answer: () => childCmd(),
      wrong: "notes_helper.exe",
    },
    {
      id: "mark",
      kind: "event",
      prompt: "Turn on practice mode, mark the events that matter (sample behaviour, not noise) and press Check.",
      waiting: "Waiting for the Procmon check to pass.",
      hints: ["Practice mode adds a mark column; select a row and press M.", "Mark at least one event of each finding: start, files, settings key, Run value, child, network. Do not mark Windows noise."],
      explain: "Marking forces you to defend each event: why it matters and what it does not prove. That list becomes the behaviour section of your report.",
      match: (e) => e.type === "check-passed" && (e.detail as { widget?: string; scenario?: string } | undefined)?.widget === "procmon" && (e.detail as { scenario?: string }).scenario === "notes-sync",
      sample: () => ({ type: "check-passed", detail: { widget: "procmon", scenario: "notes-sync" } }),
    },
  ],
  solution: () => [
    `Filter: Process Name is notes_sync.exe Include, Operation is RegSetValue Include: ${visible(finding("a-run").filters, true).length} events.`,
    `Run key: ${RUN_SET().path} = ${runData()}.`,
    `Operation is WriteFile: ${INI_WRITE().path}.`,
    `Operation is Process Create: ${childCmd()}.`,
    `Findings to mark: ${S().findings.filter((f) => f.where.includes("procmon")).map((f) => f.title).join("; ")}.`,
  ],
  explore: [
    "Turn off the Default filters checkbox. How many more events appear, and what are they?",
    "Open the `process-tree` widget on the same scenario and replay it. When does notes_helper.exe start and end?",
    "Try the invoice-viewer scenario in Procmon: find the dropped file and the TaskCache writes with the same method.",
  ],
});
