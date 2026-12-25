import { useId, useState } from "react";
import type { Question } from "../lib/content";
import { checkAnswer, correctIndexes, type Response } from "../lib/quiz";
import { recordAttempt, lessonQuizScore, useProgress } from "../lib/progress";
import { Md, MdInline } from "./Markdown";
import { CodeBlock } from "./CodeBlock";
import { Icon } from "./Icon";

export function guessLang(code: string): string {
  if (/#include|int main|printf\s*\(|\bchar\s*\*/.test(code)) return "c";
  if (/\b(mov|push|pop|call|cmp|jmp|xor|lea|ret|add|sub|test|j[a-z]{1,3})\b\s/i.test(code)) return "asm";
  if (/^[0-9A-F]{8}\s+([0-9A-F]{2}\s){4}/m.test(code)) return "hex";
  return "text";
}

interface CardProps {
  q: Question;
  index?: number;
  /** learn: check right away. exam: no feedback until revealed. */
  mode?: "learn" | "exam";
  revealed?: boolean;
  response?: Response | null;
  onResponse?: (r: Response | null) => void;
  /** learn mode: called once per check */
  onChecked?: (ok: boolean) => void;
  record?: boolean;
}

export function QuestionCard({ q, index, mode = "learn", revealed: revealedProp, response: controlled, onResponse, onChecked, record = true }: CardProps) {
  const [, update] = useProgress();
  const [local, setLocal] = useState<Response | null>(null);
  const [checked, setChecked] = useState<boolean | null>(null);
  const response = controlled !== undefined ? controlled : local;
  const setResponse = (r: Response | null) => { if (onResponse) onResponse(r); if (controlled === undefined) setLocal(r); };
  const name = useId();
  const revealed = mode === "exam" ? !!revealedProp : checked !== null;
  const ok = revealed ? (mode === "exam" ? response != null && checkAnswer(q, response) : checked) : null;
  const correct = correctIndexes(q);

  const canCheck = response != null && (typeof response !== "string" || response.trim() !== "") && (!Array.isArray(response) || response.length > 0);

  const doCheck = () => {
    if (!canCheck || response == null) return;
    const res = checkAnswer(q, response);
    setChecked(res);
    if (record) update((s) => recordAttempt(s, q, res));
    onChecked?.(res);
  };
  const retry = () => { setChecked(null); setResponse(null); };

  const choose = (i: number) => {
    if (revealed) return;
    if (q.type === "mcq") setResponse(i);
    else {
      const cur = Array.isArray(response) ? response : [];
      setResponse(cur.includes(i) ? cur.filter((x) => x !== i) : [...cur, i].sort((a, b) => a - b));
    }
  };

  return (
    <article className={"q" + (ok === true ? " is-right" : ok === false ? " is-wrong" : "")} aria-labelledby={name + "-p"}>
      <header className="q-head">
        {index !== undefined ? <span className="q-num">Question {index + 1}</span> : null}
        <span className="q-type">{q.type === "multi" ? "Choose all that apply" : q.type === "input" ? (q.format === "hex" ? "Type a hex value" : q.format === "number" ? "Type a number" : "Type your answer") : "Choose one"}</span>
      </header>
      <div className="q-prompt" id={name + "-p"}><Md text={q.prompt} /></div>
      {q.code ? <CodeBlock code={q.code} lang={guessLang(q.code)} /> : null}

      {q.type === "input" ? (
        <form className="q-input-row" onSubmit={(e) => { e.preventDefault(); if (mode === "learn" && !revealed) doCheck(); }}>
          <label className="sr-only" htmlFor={name + "-in"}>Your answer</label>
          <input
            id={name + "-in"}
            className={"input" + (q.format === "hex" || q.format === "number" ? " mono" : "")}
            value={typeof response === "string" ? response : ""}
            onChange={(e) => setResponse(e.target.value)}
            disabled={revealed}
            autoComplete="off"
            spellCheck={false}
            placeholder={q.format === "hex" ? "for example 0x1F" : q.format === "number" ? "a number" : "your answer"}
          />
        </form>
      ) : (
        <fieldset className="q-options">
          <legend className="sr-only">Options</legend>
          {(q.options ?? []).map((opt, i) => {
            const selected = q.type === "mcq" ? response === i : Array.isArray(response) && response.includes(i);
            const isCorrect = correct.includes(i);
            const state = revealed ? (isCorrect ? "correct" : selected ? "wrong" : "") : "";
            return (
              <div key={i} className={"q-opt" + (selected ? " is-selected" : "") + (state ? " is-" + state : "")}>
                <label className="q-opt-label">
                  <input
                    type={q.type === "mcq" ? "radio" : "checkbox"}
                    name={name}
                    checked={selected}
                    onChange={() => choose(i)}
                    disabled={revealed}
                  />
                  <span className="q-opt-text"><MdInline text={opt} /></span>
                  {revealed && isCorrect ? <span className="q-mark q-mark-ok"><Icon name="check" size={15} /> Right answer</span> : null}
                  {revealed && !isCorrect && selected ? <span className="q-mark q-mark-bad"><Icon name="close" size={15} /> Your pick</span> : null}
                </label>
                {revealed && q.why?.[i] ? <p className="q-why"><MdInline text={q.why[i]} /></p> : null}
              </div>
            );
          })}
        </fieldset>
      )}

      {revealed ? (
        <div className={"q-result " + (ok ? "note note-ok" : "note note-bad")} role="status">
          <strong>{ok ? "Right." : response == null ? "Not answered." : "Not quite."}</strong>
          {q.type === "input" && !ok && q.accept?.length ? <span> Accepted answer: <code>{q.accept[0]}</code></span> : null}
          {q.explain ? <div className="q-explain"><Md text={q.explain} /></div> : null}
        </div>
      ) : null}

      {mode === "learn" ? (
        <div className="q-actions">
          {!revealed ? (
            <button type="button" className="btn btn-primary" onClick={doCheck} disabled={!canCheck}>Check answer</button>
          ) : (
            <button type="button" className="btn" onClick={retry}>Try again</button>
          )}
        </div>
      ) : null}
    </article>
  );
}

export function LessonQuiz({ lessonId, questions, title = "Check yourself" }: { lessonId: string; questions: Question[]; title?: string }) {
  const [state] = useProgress();
  const score = lessonQuizScore(state, lessonId);
  if (!questions.length) return null;
  return (
    <section className="lesson-quiz" aria-labelledby="quiz-title">
      <div className="lesson-quiz-head">
        <h2 id="quiz-title" className="anchor-heading">{title}</h2>
        <p className="muted">
          {questions.length} questions. {score.answered ? <>Your score: <strong className="tnum">{score.correct} of {score.total}</strong> right ({score.percent}%).</> : "Answer them to see your score."}
          {" "}80% or more, with the lesson marked complete, counts as mastered.
        </p>
      </div>
      <div className="q-list">
        {questions.map((q, i) => <QuestionCard key={q.id} q={q} index={i} />)}
      </div>
    </section>
  );
}
