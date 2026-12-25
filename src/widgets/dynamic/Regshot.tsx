/** Regshot-style before and after comparison of synthetic snapshots, with tagging practice. */
import { useEffect, useMemo, useState } from "react";
import type { DynamicWidgetProps } from "./model";
import type { DiffLine, DiffSection } from "./model";
import { DIFF_SECTIONS, baselineKeys, compareSnapshots, diffCounts, regshotReport, tagFor, tagIsRight } from "./model";
import type { FindingTag } from "./data/types";
import { Icon, WidgetFrame, useScenario } from "./ui";

type Phase = "ready" | "shot1" | "ran" | "shot2" | "compared";
const TAGS: { tag: FindingTag; label: string }[] = [
  { tag: "persistence", label: "Persistence" },
  { tag: "configuration", label: "Config" },
  { tag: "artefact", label: "Artefact" },
  { tag: "noise", label: "Noise" },
];

const lineId = (l: DiffLine) => `${l.section}|${l.key}`;

export default function Regshot(props: DynamicWidgetProps) {
  const { id, setId, scenario: s, emit } = useScenario(props);
  const [phase, setPhase] = useState<Phase>("ready");
  const [scanDirs, setScanDirs] = useState(true);
  const [query, setQuery] = useState("");
  const [section, setSection] = useState<DiffSection | "all">("all");
  const [hideBaseline, setHideBaseline] = useState(false);
  const [tags, setTags] = useState<Record<string, FindingTag>>({});
  const [checked, setChecked] = useState(false);
  const [raw, setRaw] = useState(false);

  useEffect(() => { setPhase("ready"); setTags({}); setChecked(false); setQuery(""); setSection("all"); }, [id]);

  const rs = s.regshot;
  const all = useMemo(() => compareSnapshots(rs.before, rs.after), [rs]);
  const lines = useMemo(() => all.filter((l) => scanDirs || !l.section.startsWith("Files") && !l.section.startsWith("Folders")), [all, scanDirs]);
  const base = useMemo(() => baselineKeys(rs), [rs]);
  const counts = diffCounts(lines);
  const q = query.trim().toLowerCase();
  const visible = lines.filter((l) => (section === "all" || l.section === section) && (!q || (l.text + (l.text2 ?? "")).toLowerCase().includes(q)) && (!hideBaseline || !base.has(lineId(l))));

  const order: Phase[] = ["ready", "shot1", "ran", "shot2", "compared"];
  const at = order.indexOf(phase);
  const next = (p: Phase) => setPhase(p);

  const setTag = (l: DiffLine, t: FindingTag) => {
    setTags({ ...tags, [lineId(l)]: t });
    setChecked(false);
    emit({ type: "finding-tagged", detail: { key: l.key, section: l.section, tag: t } });
  };

  const result = useMemo(() => {
    if (!checked) return null;
    let right = 0, wrong = 0, missing = 0;
    for (const l of lines) {
      const truth = tagFor(rs, l.key);
      const mine = tags[lineId(l)];
      if (!mine) { if (truth.tag !== "noise") missing++; continue; }
      if (tagIsRight(truth, mine)) right++; else wrong++;
    }
    return { right, wrong, missing, passed: wrong === 0 && missing === 0 };
  }, [checked, lines, tags, rs]);

  useEffect(() => {
    if (result?.passed) emit({ type: "check-passed", detail: { widget: "regshot", scenario: id } });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [result?.passed]);

  return (
    <WidgetFrame
      title="Regshot comparison"
      sub={`Take a shot, run ${s.sample} (simulated), take a second shot, compare. Then sort each change.`}
      scenarioId={id}
      onScenario={setId}
      foot={<span><b>A diff shows what changed, not who changed it.</b> Windows, Defender and Explorer change things during every run. Use Procmon to see which process made a change.</span>}
    >
      <div className="dyn-regshot">
        <div className="dyn-rs-controls">
          <ol className="dyn-rs-steps" aria-label="Regshot workflow">
            <li className={at >= 1 ? "is-done" : ""}><button type="button" className="btn btn-sm" disabled={at !== 0} onClick={() => next("shot1")}><Icon name="camera" /> 1st shot</button><span className="dyn-small muted">{at >= 1 ? `${rs.before.keys.size.toLocaleString("en-US")} keys, ${rs.before.values.size.toLocaleString("en-US")} values, ${rs.before.files.size} files` : "the clean state"}</span></li>
            <li className={at >= 2 ? "is-done" : ""}><button type="button" className="btn btn-sm" disabled={at !== 1} onClick={() => next("ran")}><Icon name="run" /> Run sample (simulated)</button><span className="dyn-small muted">{at >= 2 ? `${s.sample} ran and the capture ended` : "wait until activity stops"}</span></li>
            <li className={at >= 3 ? "is-done" : ""}><button type="button" className="btn btn-sm" disabled={at !== 2} onClick={() => next("shot2")}><Icon name="camera" /> 2nd shot</button><span className="dyn-small muted">{at >= 3 ? `${rs.after.keys.size.toLocaleString("en-US")} keys, ${rs.after.values.size.toLocaleString("en-US")} values` : "the state after"}</span></li>
            <li className={at >= 4 ? "is-done" : ""}><button type="button" className="btn btn-sm btn-primary" disabled={at !== 3} onClick={() => next("compared")}><Icon name="compare" /> Compare</button><span className="dyn-small muted">{at >= 4 ? `${lines.length} changes` : "list the differences"}</span></li>
          </ol>
          <div className="row">
            <label className="check"><input type="checkbox" checked={scanDirs} onChange={(e) => setScanDirs(e.target.checked)} disabled={at >= 1} /> Scan dir: <span className="mono dyn-small">{rs.scanDirs.join(";")}</span></label>
            {at > 0 && <button type="button" className="btn btn-sm btn-ghost" onClick={() => { setPhase("ready"); setTags({}); setChecked(false); }}><Icon name="reset" /> Clear</button>}
          </div>
        </div>

        {phase !== "compared" ? (
          <p className="note dyn-small">
            {phase === "ready" && "Revert the VM to its clean snapshot first. Take the 1st shot before you start Procmon, so the shot itself is not recorded."}
            {phase === "shot1" && "The 1st shot is in memory. Now run the sample and wait."}
            {phase === "ran" && "The run is over. Take the 2nd shot once the sample has stopped writing."}
            {phase === "shot2" && "Both shots are ready. Compare them."}
          </p>
        ) : (
          <>
            <div className="dyn-rs-summary" aria-label="Change counts">
              {DIFF_SECTIONS.filter((sec) => counts[sec] > 0).map((sec) => (
                <button key={sec} type="button" className="dyn-count" aria-pressed={section === sec} onClick={() => setSection(section === sec ? "all" : sec)}>
                  <span className="mono">{counts[sec]}</span> {sec}
                </button>
              ))}
            </div>
            <div className="row dyn-rs-filter">
              <label className="field dyn-grow"><span className="label">Filter lines</span><input className="input mono" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Run, NotesSync, TaskCache, Prefetch" /></label>
              <label className="check"><input type="checkbox" checked={hideBaseline} onChange={(e) => setHideBaseline(e.target.checked)} /> Hide lines that also change in a clean run</label>
              <button type="button" className="btn btn-sm btn-ghost" aria-pressed={raw} onClick={() => setRaw(!raw)}>{raw ? "Show tagging view" : "Show text report"}</button>
            </div>
            {raw ? (
              <pre className="dyn-report mono" tabIndex={0} aria-label="Regshot text report">{regshotReport(s, lines)}</pre>
            ) : (
              <div className="dyn-rs-lines">
                {DIFF_SECTIONS.map((sec) => {
                  const ls = visible.filter((l) => l.section === sec);
                  if (!ls.length) return null;
                  return (
                    <section key={sec} className="dyn-rs-sec" aria-label={sec}>
                      <h5>{sec}: {ls.length}</h5>
                      <ul>
                        {ls.map((l) => {
                          const lid = lineId(l);
                          const mine = tags[lid];
                          const truth = tagFor(rs, l.key);
                          const verdict = checked && mine ? (tagIsRight(truth, mine) ? "is-right" : "is-wrong") : checked && !mine && truth.tag !== "noise" ? "is-missing" : "";
                          return (
                            <li key={lid} className={`dyn-rs-line ${verdict}`}>
                              <div className="mono dyn-break dyn-rs-text">
                                {l.text}
                                {l.text2 && <><br />{l.text2}</>}
                                {base.has(lid) && <span className="badge dyn-rs-base" title="This line also appears in a run without the sample">also in clean run</span>}
                              </div>
                              <div className="segmented" role="group" aria-label="Tag this change">
                                {TAGS.map((t) => <button key={t.tag} type="button" aria-pressed={mine === t.tag} onClick={() => setTag(l, t.tag)}>{t.label}</button>)}
                              </div>
                              {checked && (mine || truth.tag !== "noise") && <p className="dyn-small dyn-rs-why">{verdict === "is-right" ? "Right. " : verdict === "is-missing" ? `Not tagged yet. This is ${truth.tag}. ` : `This is ${truth.tag}. `}{truth.why}</p>}
                            </li>
                          );
                        })}
                      </ul>
                    </section>
                  );
                })}
                {visible.length === 0 && <p className="dyn-empty">No line matches this filter.</p>}
              </div>
            )}
            <div className="row">
              <button type="button" className="btn btn-sm btn-primary" disabled={Object.keys(tags).length === 0} onClick={() => setChecked(true)}><Icon name="check" /> Check my tags</button>
              <span className="dyn-small muted">Tag every line that is not noise. You can leave noise lines untagged.</span>
            </div>
            {result && (
              <div className={`note ${result.passed ? "note-ok" : "note-warn"}`} aria-live="polite">
                {result.passed
                  ? "Every change that matters is sorted correctly. Now confirm the persistence lines with Procmon: which process wrote them?"
                  : `${result.right} right, ${result.wrong} wrong, ${result.missing} important lines not tagged yet.`}
              </div>
            )}
          </>
        )}
      </div>
    </WidgetFrame>
  );
}
