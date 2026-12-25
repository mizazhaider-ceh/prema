import { setLevel, useProgress, type LevelSetting } from "../lib/progress";

export const LEVEL_OPTIONS: { id: LevelSetting; label: string; short: string; hint: string }[] = [
  { id: "beginner", label: "Beginner", short: "Beg", hint: "Plain words and everyday pictures" },
  { id: "intermediate", label: "Intermediate", short: "Int", hint: "The mechanism with real values" },
  { id: "advanced", label: "Advanced", short: "Adv", hint: "Internals, offsets and edge cases" },
  { id: "all", label: "All levels", short: "All", hint: "Show every level, one after another" },
];

/** Segmented control for the reading level. The choice is saved with progress. */
export function LevelSwitch({ compact = false, label = "Reading level" }: { compact?: boolean; label?: string }) {
  const [state, update] = useProgress();
  const cur = state.settings.level;
  return (
    <div className={"level-switch" + (compact ? " is-compact" : "")} role="group" aria-label={label}>
      {!compact ? <span className="level-switch-label" aria-hidden="true">Level</span> : null}
      <div className="segmented">
        {LEVEL_OPTIONS.map((o) => (
          <button
            key={o.id}
            type="button"
            aria-pressed={cur === o.id}
            title={o.hint}
            onClick={() => update((s) => setLevel(s, o.id))}
          >
            {compact ? <><span aria-hidden="true">{o.short}</span><span className="sr-only">{o.label}</span></> : o.label}
          </button>
        ))}
      </div>
    </div>
  );
}
