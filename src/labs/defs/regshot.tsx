import { compareSnapshots, getScenario, tagFor, type DiffLine } from "../../widgets/dynamic/model";
import Regshot from "../../widgets/dynamic/Regshot";
import type { FindingTag } from "../../widgets/dynamic/data/types";
import { lazy, pathEq, textEq } from "../shared/check";
import { defineLab } from "../shared/define";
import type { EnvProps } from "../shared/spec";

const S = lazy(() => getScenario("invoice-viewer"));
const LINES = lazy(() => compareSnapshots(S().regshot.before, S().regshot.after));
const TAGS: FindingTag[] = ["persistence", "configuration", "artefact", "noise"];
const TAG_LABEL = ["Persistence", "Configuration", "Artefact (a file or trace it left)", "Noise (Windows itself)"];

/** Six lines of the real diff, picked by what they are, in a fixed order. */
const PICKS: [string, (l: DiffLine) => boolean][] = [
  ["TaskCache Tree key", (l) => l.section === "Keys added" && /\\TaskCache\\Tree\\[^\\]+$/.test(l.key)],
  ["dropped file", (l) => l.section === "Files added" && /\\Temp\\[^\\]+\.exe$/i.test(l.key)],
  ["prefetch", (l) => l.section === "Files added" && /\\Prefetch\\INVOICE_VIEWER/i.test(l.key)],
  ["rng seed", (l) => l.section === "Values modified" && /RNG\\Seed$/.test(l.key)],
  ["task actions", (l) => l.section === "Values added" && /\\TaskCache\\Tasks\\[^\\]+\\Actions$/.test(l.key)],
  ["bam", (l) => /\\bam\\State\\UserSettings\\/.test(l.key) && l.section === "Values added"],
];
const picked = lazy(() => PICKS.map(([name, f]) => {
  const l = LINES().find(f);
  if (!l) throw new Error(`regshot line ${name} not found`);
  return l;
}));
const short = (t: string) => t.replace(/HKU\\S-1-5-21-[\d-]+-1001(_Classes)?/, (_m, c) => `HKU\\<user SID>${c ?? ""}`).replace(/:\s.*$/, "");
const taskName = () => picked()[0].key.split("\\").pop()!;
const dropped = () => picked()[1].key;

function Environment({ emit }: EnvProps) {
  return <Regshot scenario="invoice-viewer" onEvent={emit} />;
}

export default defineLab({
  id: "lab-regshot",
  title: "Sort a Regshot diff",
  level: "intermediate",
  track: "dynamic",
  minutes: 30,
  summary: "Compare registry and file snapshots of invoice_viewer.exe and tag each change as persistence, configuration, artefact or noise.",
  lessons: ["registry-analysis", "persistence-concepts", "handles-registry-services"],
  concepts: ["regshot", "registry", "persistence", "scheduled-task", "snapshot"],
  objective: "Read a before and after diff and keep only the changes the sample caused, each with a reason.",
  knowledge: [
    { lesson: "registry-analysis", why: "Regshot compares two snapshots; Windows changes things too." },
    { lesson: "persistence-concepts", why: "Scheduled tasks are stored under TaskCache in the registry." },
    { lesson: "handles-registry-services", why: "Hives, keys and values, HKLM and HKU." },
  ],
  scenario: {
    file: "invoice_viewer.exe",
    story: [
      "`invoice_viewer.exe` was run from an elevated prompt in a lab VM. A first snapshot was taken before, a second one after.",
      "The diff mixes what the sample did with what Windows did on its own in those minutes. Your job is to tell them apart. All data is synthetic.",
    ],
  },
  layout: "stack",
  Environment,
  tasks: [
    {
      id: "tags",
      kind: "match",
      prompt: "Tag these six lines from the diff.",
      rows: () => picked().map((l) => `\`${short(l.text)}\``),
      options: TAG_LABEL,
      hints: ["TaskCache keys and values describe a scheduled task. A task that runs a program again later is persistence.", "Prefetch, the RNG seed and BAM entries are written by Windows for every program or on a timer."],
      explain: "Persistence: the TaskCache entries. Artefact: the dropped EXE. Noise: Prefetch, the RNG seed and BAM, which change on any run. A baseline run without the sample shows the same noise.",
      correct: () => picked().map((l) => {
        const t = tagFor(S().regshot, l.key);
        return [t.tag, ...(t.alsoOk ?? [])].map((x) => TAGS.indexOf(x));
      }),
    },
    {
      id: "task-name",
      kind: "text",
      prompt: "What is the name of the scheduled task the sample created?",
      label: "Task name",
      hints: ["Look at the Keys added section: `...\\Schedule\\TaskCache\\Tree\\<name>`.", "The Tree key's last part is the task name. The Tasks key uses a GUID."],
      explain: () => `The task is "${taskName()}". Its Actions value under Tasks\\{GUID} holds what it runs. Confirm with \`schtasks /query\` in the VM.`,
      check: (v) => textEq(v, taskName(), { caseless: true }),
      answer: () => taskName(),
      wrong: "TaskCache",
    },
    {
      id: "dropped",
      kind: "text",
      prompt: "Which program file did the sample drop?",
      label: "Full path",
      hints: ["Files added section.", "It is in the user's Temp folder."],
      explain: () => `${dropped()}. Collect it: it is a second sample to hash and analyse.`,
      check: (v) => pathEq(v, dropped()),
      answer: () => dropped(),
      wrong: "C:\\Windows\\Prefetch\\SVC_UPDATE.EXE-292DC3FC.pf",
    },
    {
      id: "prefetch",
      kind: "choice",
      prompt: "Why is a new Prefetch file for the sample noise and not a finding?",
      options: [
        "Windows writes a Prefetch file for every program it starts. It proves the program ran, which you already know.",
        "Prefetch files are always deleted again.",
        "The sample hid its real Prefetch file.",
      ],
      hints: ["Who writes files in C:\\Windows\\Prefetch?"],
      explain: "Prefetch is useful in incident response (it shows what ran on a machine), but in your own lab run it only repeats that you started the sample.",
      correct: () => (tagFor(S().regshot, picked()[2].key).tag === "noise" ? 0 : 1),
    },
    {
      id: "check",
      kind: "event",
      prompt: "Tag every line in the Regshot widget and press its Check button.",
      waiting: "Waiting for the Regshot check to pass.",
      hints: ["Take both snapshots, compare, then tag each line.", "Use the baseline run to see which lines also change without the sample."],
      explain: "A fully tagged diff turns into the registry and file part of your report: each finding with its path and its reason.",
      match: (e) => e.type === "check-passed" && (e.detail as { widget?: string; scenario?: string } | undefined)?.widget === "regshot" && (e.detail as { scenario?: string }).scenario === "invoice-viewer",
      sample: () => ({ type: "check-passed", detail: { widget: "regshot", scenario: "invoice-viewer" } }),
    },
    {
      id: "limits",
      kind: "choice",
      prompt: "What can Regshot NOT tell you about these changes?",
      options: ["Which keys and values were added", "Which process made each change, and in what order", "Which files were added"],
      hints: ["Regshot compares two moments. What happens between them is invisible to it."],
      explain: "Regshot sees only the end state. Procmon gives the process, the time and the order, and catches changes that were made and undone between the snapshots.",
      correct: () => 1,
    },
  ],
  solution: () => [
    ...picked().map((l) => `${short(l.text)}: ${tagFor(S().regshot, l.key).tag}. ${tagFor(S().regshot, l.key).why}`),
    `Scheduled task "${taskName()}"; dropped file ${dropped()}.`,
    "Regshot shows end states only; use Procmon for who and when.",
  ],
  explore: [
    "Switch the Regshot widget to the notes-sync scenario. Which line is the persistence there?",
    "Find the TaskCache writes in the `procmon` widget for invoice-viewer. Which process made them?",
    "Write the two persistence indicators (task name and Run value) as you would in a report, with the full paths.",
  ],
});
