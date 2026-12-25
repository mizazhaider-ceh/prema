// @vitest-environment jsdom
// Visual check helper, skipped unless DG_VISUAL=1. Writes standalone SVG files with the dark theme tokens
// substituted into /tmp/dg so they can be converted to PNG and viewed. DG_IDS=a,b limits the ids,
// DG_STEPS=1 also writes every step of stepped diagrams.
import { describe, it } from "vitest";
import { createElement } from "react";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { DIAGRAMS } from "../../src/diagrams";

const ON = !!process.env.DG_VISUAL;
(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

function themeCss(): string {
  const tokens = readFileSync("src/styles/tokens.css", "utf8");
  const root = tokens.slice(tokens.indexOf(":root {"), tokens.indexOf("}", tokens.indexOf(":root {")));
  const vars: Record<string, string> = {};
  for (const m of root.matchAll(/--([a-z0-9-]+):\s*([^;]+);/g)) vars[m[1]] = m[2].replace(/\/\*.*?\*\//g, "").trim();
  let css = readFileSync("src/diagrams/diagrams.css", "utf8").replace(/@media[^{]*\{[\s\S]*?\}\s*\}/g, "");
  for (let k = 0; k < 4; k++) css = css.replace(/var\(--([a-z0-9-]+)\)/g, (_, n) => vars[n] ?? "magenta");
  return css.replace(/font-family:\s*"Inter"[^;]*;/g, 'font-family: "Inter";').replace(/font-family:\s*"JetBrains Mono"[^;]*;/g, 'font-family: "JetBrains Mono";') + `\n.dg-svg{background:${vars["bg-raised"]}}`;
}

function grab(el: HTMLElement, css: string): string {
  const svg = el.querySelector("svg")!;
  const vb = svg.getAttribute("viewBox")!.split(" ").map(Number);
  const inner = svg.innerHTML;
  return `<svg xmlns="http://www.w3.org/2000/svg" class="dg-svg" viewBox="${vb.join(" ")}" width="${vb[2]}" height="${vb[3]}"><style>${css}</style><rect x="-20" y="-20" width="${vb[2] + 40}" height="${vb[3] + 40}" fill="#0f141b"/>${inner}</svg>`;
}

describe.skipIf(!ON)("visual export", () => {
  it("writes svg files", async () => {
    const css = themeCss();
    mkdirSync("/tmp/dg", { recursive: true });
    const ids = process.env.DG_IDS ? process.env.DG_IDS.split(",") : Object.keys(DIAGRAMS);
    for (const id of ids) {
      for (const compact of [false, true]) {
        const host = document.createElement("div");
        document.body.appendChild(host);
        const root = createRoot(host);
        await act(async () => root.render(createElement(DIAGRAMS[id].component, { compact })));
        const tag = compact ? "c" : "n";
        writeFileSync(`/tmp/dg/${id}-${tag}.svg`, grab(host, css));
        if (process.env.DG_STEPS) {
          let k = 1;
          for (;;) {
            const next = [...host.querySelectorAll("button")].find((b) => b.textContent === "Next");
            if (!next || next.getAttribute("aria-disabled") === "true") break;
            await act(async () => next.click());
            writeFileSync(`/tmp/dg/${id}-${tag}-s${k++}.svg`, grab(host, css));
          }
        }
        await act(async () => root.unmount());
        host.remove();
      }
    }
  });
});
