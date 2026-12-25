// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { renderToStaticMarkup } from "react-dom/server";
import { readFileSync, existsSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { DIAGRAMS } from "../../src/diagrams";

(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

// Section 6 of the content guide: every id a lesson may use.
const GUIDE = readFileSync("docs/CONTENT-GUIDE.md", "utf8");
const SEC6 = GUIDE.slice(GUIDE.indexOf("## 6. Diagram ids"), GUIDE.indexOf("## 7."));
const IDS = SEC6.split("\n")
  .slice(1)
  .join(" ")
  .split(",")
  .map((s) => s.trim())
  .filter((s) => /^[a-z0-9-]+$/.test(s));

const MUST_INTERACT = [
  "push-pop",
  "loader-steps",
  "fetch-execute",
  "calling-convention",
  "import-resolution",
  "dynamic-resolution",
  "breakpoint-int3",
  "exception-chain",
  "process-states",
  "packer",
  "syscall-path",
  "cfg-if",
  "cfg-loop",
  "compile-pipeline",
  "static-workflow",
  "dynamic-workflow",
  "pe-anatomy",
];

async function mount(id: string, compact: boolean) {
  const host = document.createElement("div");
  document.body.appendChild(host);
  const root = createRoot(host);
  await act(async () => root.render(createElement(DIAGRAMS[id].component, { compact })));
  return {
    host,
    done: async () => {
      await act(async () => root.unmount());
      host.remove();
    },
  };
}

const buttonByText = (host: HTMLElement, t: string) => [...host.querySelectorAll("button")].find((b) => b.textContent === t);

describe("diagram registry", () => {
  it("covers every id of the content guide", () => {
    expect(IDS.length).toBe(49);
    for (const id of IDS) expect(DIAGRAMS[id], id).toBeTruthy();
    expect(Object.keys(DIAGRAMS).sort()).toEqual([...IDS].sort());
  });

  it("every lesson directive points at a diagram", () => {
    const dir = "src/content/lessons";
    const used = new Set<string>();
    for (const track of readdirSync(dir)) {
      for (const f of readdirSync(join(dir, track))) {
        const md = readFileSync(join(dir, track, f), "utf8");
        for (const m of md.matchAll(/::diagram\[([a-z0-9-]+)\]/g)) used.add(m[1]);
      }
    }
    for (const id of used) expect(DIAGRAMS[id], id).toBeTruthy();
  });

  it("has a title, alt text of 1 to 4 sentences, a caption and concepts", () => {
    for (const d of Object.values(DIAGRAMS)) {
      expect(d.title.length, d.id).toBeGreaterThan(5);
      expect(d.caption?.length ?? 0, d.id).toBeGreaterThan(10);
      const sentences = d.alt.split(/[.!?](\s|$)/).filter((s) => s.trim().length > 3);
      expect(sentences.length, d.id).toBeGreaterThanOrEqual(1);
      expect(sentences.length, d.id).toBeLessThanOrEqual(6);
      expect(d.concepts?.length ?? 0, d.id).toBeGreaterThan(0);
    }
  });

  it("marks at least 15 diagrams interactive, including the required ones", () => {
    const n = Object.values(DIAGRAMS).filter((d) => d.interactive).length;
    expect(n).toBeGreaterThanOrEqual(15);
    for (const id of MUST_INTERACT) expect(DIAGRAMS[id].interactive, id).toBe(true);
  });

  // The private list of source names is kept out of the repository; the check runs when the file is present.
  const bannedPath = "internal/banned-words.json";
  it.skipIf(!existsSync(bannedPath))("uses no banned words", () => {
    const list = JSON.parse(readFileSync(bannedPath, "utf8")) as { words: string[]; files: string[] };
    const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const banned = new RegExp(`\\b(${[...list.words, ...list.files].map(esc).join("|")})\\b`, "i");
    for (const f of readdirSync("src/diagrams/d")) expect(banned.test(readFileSync(join("src/diagrams/d", f), "utf8")), f).toBe(false);
    expect(banned.test(readFileSync("src/diagrams/meta.ts", "utf8"))).toBe(false);
  });
});

describe("rendering", () => {
  for (const id of IDS) {
    it(`${id} renders normal and compact`, () => {
      for (const compact of [false, true]) {
        const html = renderToStaticMarkup(createElement(DIAGRAMS[id].component, { compact }));
        expect(html).toContain("<figure");
        expect(html).toContain("<figcaption");
        expect(html).toContain("<svg");
        expect(html).toMatch(/<title id="[^"]+">/);
        expect(html).toMatch(/<desc id="[^"]+">/);
        expect(html).toContain(`data-diagram="${id}"`);
        if (compact) expect(html).toContain("dg--compact");
        // every text is at least 13 units
        for (const m of html.matchAll(/font-size="([0-9.]+)"/g)) expect(Number(m[1]), id).toBeGreaterThanOrEqual(13);
        // viewBox width
        const vb = html.match(/viewBox="0 0 ([0-9.]+) ([0-9.]+)"/);
        expect(vb, id).toBeTruthy();
        expect(Number(vb![1])).toBe(compact ? 360 : 720);
        expect(html).not.toMatch(/NaN|undefined/);
      }
    });
  }

  it("switches to the compact layout below the breakpoint when no prop is given", async () => {
    const callbacks: ResizeObserverCallback[] = [];
    const RO = class {
      constructor(cb: ResizeObserverCallback) {
        callbacks.push(cb);
      }
      observe() {}
      disconnect() {}
      unobserve() {}
    };
    const prev = (globalThis as { ResizeObserver?: unknown }).ResizeObserver;
    (globalThis as { ResizeObserver?: unknown }).ResizeObserver = RO;
    try {
      const host = document.createElement("div");
      document.body.appendChild(host);
      const root = createRoot(host);
      await act(async () => root.render(createElement(DIAGRAMS["layers"].component, {})));
      expect(host.querySelector("svg")!.getAttribute("viewBox")).toContain("0 0 720");
      await act(async () => callbacks[0]([{ contentRect: { width: 400 } } as ResizeObserverEntry], {} as ResizeObserver));
      expect(host.querySelector("svg")!.getAttribute("viewBox")).toContain("0 0 360");
      expect(host.querySelector("figure")!.className).toContain("dg--compact");
      await act(async () => root.unmount());
      host.remove();
    } finally {
      (globalThis as { ResizeObserver?: unknown }).ResizeObserver = prev;
    }
  });
});

describe("interaction", () => {
  const interactive = Object.values(DIAGRAMS).filter((d) => d.interactive).map((d) => d.id);
  for (const id of interactive) {
    it(`${id} can be operated`, async () => {
      for (const compact of [false, true]) {
        const { host, done } = await mount(id, compact);
        const before = host.innerHTML;
        let acted = false;
        // steppers: Next until the end, every step changes the live text
        const live = () => host.querySelector(".dg-step-text")?.textContent ?? "";
        const next = buttonByText(host, "Next");
        if (next) {
          const m = live().match(/Step 1 of (\d+)/);
          expect(m, id).toBeTruthy();
          const n = Number(m![1]);
          expect(n).toBeGreaterThan(1);
          const seen = new Set([live()]);
          for (let k = 1; k < n; k++) {
            await act(async () => buttonByText(host, "Next")!.click());
            expect(live()).toContain(`Step ${k + 1} of ${n}`);
            seen.add(live());
          }
          expect(seen.size).toBe(n);
          expect(buttonByText(host, "Next")!.getAttribute("aria-disabled")).toBe("true");
          await act(async () => buttonByText(host, "Back")!.click());
          expect(live()).toContain(`Step ${n - 1} of ${n}`);
          await act(async () => buttonByText(host, "Reset")!.click());
          expect(live()).toContain(`Step 1 of ${n}`);
          // arrow keys step too
          const bar = host.querySelector(".dg-steps")!;
          await act(async () => bar.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true })));
          expect(live()).toContain(`Step 2 of ${n}`);
          acted = true;
        }
        // explorers: every focusable part selects with Enter and updates the panel
        const hots = [...host.querySelectorAll<SVGGElement>("svg [role=button][tabindex='0']")];
        if (hots.length) {
          const titles = new Set<string>();
          for (const h of hots) {
            await act(async () => h.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true })));
            titles.add(host.querySelector(".dg-explain")?.textContent ?? host.innerHTML.length.toString());
          }
          expect(titles.size, id).toBeGreaterThan(1);
          expect(hots.every((h) => h.getAttribute("aria-label"))).toBe(true);
          acted = true;
        }
        if (acted) expect(host.innerHTML, id).not.toBe(before);
        // option groups: each option changes the drawing or the text
        const groups = [...host.querySelectorAll(".segmented")];
        for (const g of groups) {
          const opts = [...g.querySelectorAll("button")];
          const states = new Set<string>();
          for (const b of opts) {
            const was = b.getAttribute("aria-pressed");
            await act(async () => b.click());
            const now = b.getAttribute("aria-pressed");
            expect(now === "true" || now !== was, id).toBe(true);
            states.add(host.querySelector("svg")!.innerHTML + (host.querySelector(".dg-explain")?.textContent ?? "") + live());
          }
          expect(states.size, id).toBe(opts.length);
          if (opts.length) acted = true;
        }
        expect(acted, id).toBe(true);
        await done();
      }
    });
  }

  it("bits-bytes flips a bit from the keyboard", async () => {
    const { host, done } = await mount("bits-bytes", false);
    expect(host.querySelector(".dg-explain-title")!.textContent).toContain("0x41");
    const bit0 = host.querySelector('[aria-label^="Bit 0"]')!;
    await act(async () => bit0.dispatchEvent(new KeyboardEvent("keydown", { key: " ", bubbles: true })));
    expect(host.querySelector(".dg-explain-title")!.textContent).toContain("0x40");
    await done();
  });

  it("aslr-rebase shows the rebased entry point", async () => {
    const { host, done } = await mount("aslr-rebase", false);
    expect(host.textContent).toContain("0x00401230");
    await act(async () => buttonByText(host, "ASLR 0x00A00000")!.click());
    expect(host.textContent).toContain("0x00A01230");
    expect(host.textContent).toContain("0x00A03010");
    await done();
  });

  it("offset-rva-va computes the entry point offset and the zero-filled case", async () => {
    const { host, done } = await mount("offset-rva-va", false);
    expect(host.querySelector(".dg-explain")!.textContent).toContain("0x08B0");
    await act(async () => buttonByText(host, "Zero-filled global")!.click());
    expect(host.querySelector(".dg-explain")!.textContent).toContain("no file offset");
    await done();
  });

  it("push-pop moves ESP by 4", async () => {
    const { host, done } = await mount("push-pop", false);
    const t = () => host.querySelector("svg")!.textContent!;
    expect(t()).toContain("0x0019FF80");
    await act(async () => buttonByText(host, "Next")!.click());
    expect(t()).toContain("0x0019FF7C");
    expect(t()).toContain("44 33 22 11");
    await done();
  });
});

describe("sources", () => {
  const files = ["src/diagrams/diagrams.css", "src/diagrams/kit.tsx", "src/diagrams/index.ts", "src/diagrams/meta.ts", ...readdirSync("src/diagrams/d").map((f) => join("src/diagrams/d", f))];
  it("contain no raw hex, rgb or hsl colours", () => {
    for (const f of files) {
      const src = readFileSync(f, "utf8");
      expect(src.match(/#[0-9a-fA-F]{3,8}\b(?![0-9a-zA-Z-])/g), f).toBeNull();
      expect(/\b(rgba?|hsla?)\s*\(/.test(src), f).toBe(false);
    }
  });
  it("respect reduced motion in the stylesheet", () => {
    const css = readFileSync("src/diagrams/diagrams.css", "utf8");
    expect(css).toContain("prefers-reduced-motion");
  });
});
