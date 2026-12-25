import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { highlight, LANG_LABELS, languageOf } from "../lib/highlight";
import { Icon } from "./Icon";
import { AsmRun, CRun } from "../widgets";
import { ErrorBoundary } from "./ErrorBoundary";

const useIsoLayoutEffect = typeof window === "undefined" ? useEffect : useLayoutEffect;

export function CodeBlock({ code, lang, title }: { code: string; lang: string; title?: string }) {
  const [copied, setCopied] = useState(false);
  const toks = highlight(code, lang);
  const label = title ?? LANG_LABELS[lang] ?? (languageOf(lang) ? lang : "Text");
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(code);
    } catch {
      const ta = document.createElement("textarea");
      ta.value = code;
      document.body.appendChild(ta);
      ta.select();
      try { document.execCommand("copy"); } catch { /* ignore */ }
      ta.remove();
    }
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1400);
  };
  return (
    <figure className="code">
      <figcaption className="code-head">
        <span className="code-lang">{label}</span>
        <button type="button" className="code-copy" onClick={copy} aria-label={copied ? "Copied" : "Copy code"}>
          <Icon name={copied ? "check" : "copy"} size={15} />
          <span>{copied ? "Copied" : "Copy"}</span>
        </button>
      </figcaption>
      <pre className="code-pre" tabIndex={0}>
        <code>
          {toks.map((t, i) => (t.cls ? <span key={i} className={"tk-" + t.cls}>{t.text}</span> : t.text))}
        </code>
      </pre>
    </figure>
  );
}

/** ```asm-run and ```c-run blocks. Shows the plain code if the runner is not available yet. */
export function RunBlock({ kind, code, title }: { kind: "asm" | "c"; code: string; title?: string }) {
  const Comp = kind === "asm" ? AsmRun : CRun;
  const ref = useRef<HTMLDivElement>(null);
  const [empty, setEmpty] = useState(false);
  useIsoLayoutEffect(() => {
    if (ref.current && ref.current.childElementCount === 0 && !ref.current.textContent) setEmpty(true);
  }, []);
  return (
    <div className="runblock">
      <div ref={ref} className="runblock-live">
        <ErrorBoundary label={kind === "asm" ? "The assembly runner" : "The C runner"}>
          <Comp code={code} title={title} />
        </ErrorBoundary>
      </div>
      {empty ? (
        <div className="runblock-fallback">
          <CodeBlock code={code} lang={kind === "asm" ? "asm" : "c"} title={title ?? (kind === "asm" ? "Runnable assembly" : "Runnable C")} />
          <p className="muted runblock-note">The step-by-step runner for this code is not available in this build yet.</p>
        </div>
      ) : null}
    </div>
  );
}
