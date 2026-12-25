// @vitest-environment jsdom
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { installDomStubs } from "./setup-dom";

installDomStubs();

const { App } = await import("../../src/app/App");
const { LESSONS, TOOLS, GLOSSARY, PLANNED_LABS } = await import("../../src/lib/content");
const { TRACKS } = await import("../../src/lib/tracks");
const { STATIC_ROUTES } = await import("../../src/app/routes");
const { REF_TABS } = await import("../../src/pages/Reference");
const { INSTRUCTIONS } = await import("../../src/content/reference/instructions");
const { API_KB } = await import("../../src/engine/pe/capabilities");
const { allConcepts } = await import("../../src/lib/graph");
const { usedWidgetIds } = await import("../../src/lib/usage");
const { WIDGETS } = await import("../../src/widgets");
const { LABS } = await import("../../src/labs");

let root: Root;
let host: HTMLDivElement;
const reactWarnings: string[] = [];
const origError = console.error;

beforeAll(async () => {
  console.error = (...args: unknown[]) => {
    const msg = args.map(String).join(" ");
    if (/Warning:|Each child in a list|Rendered (more|fewer) hooks|Cannot update a component/.test(msg)) reactWarnings.push(msg.slice(0, 300));
  };
  host = document.createElement("div");
  document.body.appendChild(host);
  root = createRoot(host);
  window.location.hash = "#/";
  await act(async () => { root.render(<App />); });
});
afterAll(async () => {
  await act(async () => root.unmount());
  console.error = origError;
});

async function go(hash: string) {
  await act(async () => {
    window.location.hash = hash;
    window.dispatchEvent(new HashChangeEvent("hashchange"));
  });
}

function pageProblem(): string | null {
  const main = document.getElementById("main");
  if (!main) return "no <main>";
  if (/This page could not load/.test(main.textContent ?? "")) return "page error boundary";
  if (!main.querySelector("h1")) return "no h1";
  return null;
}

async function check(hash: string) {
  await go(hash);
  expect(pageProblem(), hash).toBeNull();
}

describe("every route renders", () => {
  it("static routes", async () => {
    for (const r of STATIC_ROUTES) await check(r);
    await go("#/nope");
    expect(document.querySelector("#main h1")?.textContent).toMatch(/does not exist/);
  });

  it("home shows real counts, the byte map and track cards", async () => {
    await go("#/");
    const text = document.getElementById("main")!.textContent!;
    expect(text).toContain(String(LESSONS.length));
    expect(document.querySelectorAll(".bytemap-cell").length).toBe(LESSONS.length);
    expect(document.querySelectorAll(".tbc").length).toBe(TRACKS.filter((t) => LESSONS.some((l) => l.track === t.id)).length);
    expect(document.title).toBe("PREMA by MIHx01");
    // the hero picture with one link per figure: static, dynamic, malware
    expect(document.querySelector(".trio-art")?.getAttribute("alt")).toBeTruthy();
    expect(document.querySelector(".hx-name")?.textContent).toBe("PREMA");
  });

  it("every track page", async () => {
    for (const t of TRACKS) await check(`#/track/${t.id}`);
  });

  it("every lesson page, at the default level and at all levels", async () => {
    const { progressStore, setLevel } = await import("../../src/lib/progress");
    let fallbacks = 0;
    const crashed = new Set<string>();
    for (const level of ["beginner", "all"] as const) {
      await act(async () => progressStore.update((s) => setLevel(s, level)));
      for (const l of LESSONS) {
        await check(`#/lesson/${l.id}`);
        expect(document.querySelector("#main h1")?.textContent).toBe(l.title);
        expect(document.title).toBe(`${l.title} | PREMA`);
        fallbacks += document.querySelectorAll("#main .fallback-card").length;
        for (const f of document.querySelectorAll("#main .fallback-card")) if (/could not load/.test(f.textContent ?? "")) crashed.add(`${l.id}: ${f.textContent!.slice(0, 80)}`);
      }
    }
    await act(async () => progressStore.update((s) => setLevel(s, "beginner")));
    console.info(`lesson pages rendered; ${fallbacks} placeholder cards (missing or crashed parts)`);
    if (crashed.size) console.info(`embedded parts that threw and were caught by their error boundary:\n${[...crashed].join("\n")}`);
  }, 600_000);

  it("lesson features: in short, objectives, levels, quiz, notes, sidebar", async () => {
    const l = LESSONS.find((x) => x.id === "rva-va-offsets") ?? LESSONS[0];
    await go(`#/lesson/${l.id}`);
    const main = document.getElementById("main")!;
    expect(main.querySelector(".inshort")).not.toBeNull();
    expect(main.querySelectorAll(".objective").length).toBeGreaterThan(0);
    expect(document.querySelector(".sidebar [aria-current='page']")?.textContent).toContain(l.title);
    expect(main.querySelector(".lesson-quiz")).not.toBeNull();
    // beginner by default: no intermediate blocks
    expect(main.querySelectorAll(".lvl-intermediate").length).toBe(0);
    const all = [...main.querySelectorAll<HTMLButtonElement>(".lesson-controls .segmented button")].find((b) => /All levels/.test(b.textContent!))!;
    await act(async () => all.click());
    expect(main.querySelectorAll(".lvl-intermediate").length).toBeGreaterThan(0);
    expect(main.querySelectorAll(".lvl-advanced").length).toBeGreaterThan(0);
    // tick an objective
    const box = main.querySelector<HTMLInputElement>(".objective input")!;
    await act(async () => box.click());
    expect(main.querySelector(".objective.is-ticked")).not.toBeNull();
    // mark complete
    const mark = [...main.querySelectorAll<HTMLButtonElement>(".lesson-finish button")].find((b) => /Mark as complete/.test(b.textContent!))!;
    await act(async () => mark.click());
    expect(main.querySelector(".lesson-finish")!.textContent).toContain("You finished this lesson");
    // answer a quiz question
    const card = [...main.querySelectorAll<HTMLElement>("article.q")].find((a) => a.querySelector(".q-options input"));
    if (card) {
      await act(async () => card.querySelector<HTMLInputElement>(".q-options input")!.click());
      const btn = card.querySelector<HTMLButtonElement>(".q-actions .btn-primary")!;
      expect(btn.disabled).toBe(false);
      await act(async () => btn.click());
      expect(card.querySelector(".q-result")).not.toBeNull();
      expect(card.querySelectorAll(".q-why").length).toBe(card.querySelectorAll(".q-opt").length);
    }
    // back to beginner for later tests
    const beg = [...main.querySelectorAll<HTMLButtonElement>(".lesson-controls .segmented button")].find((b) => /Beginner/.test(b.textContent!))!;
    await act(async () => beg.click());
  });

  it("a deep link into a section of another level switches the view", async () => {
    const l = LESSONS.find((x) => x.id === "rva-va-offsets") ?? LESSONS[0];
    const { collectToc } = await import("../../src/lib/markdown");
    const { lessonDoc } = await import("../../src/lib/content");
    const entry = collectToc(lessonDoc(l).blocks).find((t) => t.level === "advanced");
    if (!entry) return;
    await go(`#/lesson/${l.id}?at=${entry.id}`);
    await act(async () => { await new Promise((r) => setTimeout(r, 60)); });
    expect(document.getElementById(entry.id)).not.toBeNull();
  });

  it("every tool guide", async () => {
    for (const t of TOOLS) {
      await check(`#/tools/${t.id}`);
      for (const a of document.querySelectorAll<HTMLAnchorElement>("#main a[target='_blank']")) expect(a.rel).toContain("noopener");
    }
  });

  it("reference tabs", async () => {
    for (const t of REF_TABS) await check(`#/reference?tab=${t.id}`);
    await go("#/reference?tab=glossary");
    expect(document.querySelectorAll(".gloss-item").length).toBe(GLOSSARY.length);
  });

  it("knowledge pages: EAX, VirtualAlloc, every instruction, every API and every concept", async () => {
    await check("#/concept/eax");
    expect(document.querySelectorAll("#main .kg-lesson").length).toBeGreaterThan(0);
    await check("#/api/VirtualAlloc");
    expect(document.getElementById("main")!.textContent).toContain("kernel32");
    for (const i of INSTRUCTIONS) await check(`#/instruction/${i.mnemonic}`);
    for (const a of Object.values(API_KB)) await check(`#/api/${a.name}`);
    for (const c of allConcepts()) await check(`#/concept/${c.id}`);
    await check("#/concept/not-a-concept");
    await check("#/api/NotAnApi");
    await check("#/instruction/fsin");
  }, 300_000);

  it("workbench and labs, including ids that are not built yet", async () => {
    for (const id of new Set([...Object.keys(WIDGETS), ...usedWidgetIds()])) await check(`#/workbench/${id}`);
    for (const id of new Set([...Object.keys(LABS), ...PLANNED_LABS])) await check(`#/labs/${id}`);
  }, 300_000);

  it("practice: start a practice set and an exam", async () => {
    await go("#/practice?track=static");
    const start = document.querySelector<HTMLButtonElement>(".pf-start button")!;
    expect(start.disabled).toBe(false);
    await act(async () => start.click());
    expect(document.querySelector("#main h1")!.textContent).toMatch(/Question 1 of/);
    await go("#/practice?set=all&mode=exam");
    await act(async () => document.querySelector<HTMLButtonElement>(".pf-start button")!.click());
    expect(document.querySelector(".exam-clock")).not.toBeNull();
    const finish = [...document.querySelectorAll<HTMLButtonElement>(".run-nav button")].find((b) => /Finish the exam/.test(b.textContent!))!;
    await act(async () => finish.click());
    const now = [...document.querySelectorAll<HTMLButtonElement>(".exam-confirm button")].find((b) => /Finish now/.test(b.textContent!))!;
    await act(async () => now.click());
    expect(document.querySelector("#main h1")!.textContent).toBe("Exam results");
    await check("#/progress");
    expect(document.getElementById("main")!.textContent).toMatch(/On review list/);
  });

  it("search dialog opens with Ctrl+K and finds EAX", async () => {
    await go("#/");
    await act(async () => { window.dispatchEvent(new KeyboardEvent("keydown", { key: "k", ctrlKey: true })); });
    const input = document.querySelector<HTMLInputElement>(".search-input")!;
    expect(input).not.toBeNull();
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!;
    await act(async () => { setter.call(input, "EAX"); input.dispatchEvent(new Event("input", { bubbles: true })); });
    expect(document.querySelector(".hit")?.getAttribute("href")).toBe("#/concept/eax");
    await act(async () => { input.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true })); });
    expect(document.querySelector(".search-input")).toBeNull();
  });

  it("theme toggle switches data-theme", async () => {
    const btn = document.querySelector<HTMLButtonElement>(".header-tools button[aria-label*='theme']")!;
    const before = document.documentElement.dataset.theme;
    await act(async () => btn.click());
    expect(document.documentElement.dataset.theme).not.toBe(before);
    await act(async () => btn.click());
  });

  it("raised no React warnings", () => {
    expect(reactWarnings).toEqual([]);
  });
});
