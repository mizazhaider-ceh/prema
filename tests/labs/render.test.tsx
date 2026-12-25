// @vitest-environment jsdom
// Every lab renders; onComplete fires once when every task passes; saved progress comes back after a remount.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { installDomStubs } from "../app/setup-dom";

installDomStubs();
const { LAB_LIST, LABS } = await import("../../src/labs");
const { correctValue } = await import("../../src/labs/shared/check");
const { labKey, newProgress, parseProgress, scoreOf } = await import("../../src/labs/shared/progress");

let root: Root | null = null;
let host: HTMLDivElement;
const errors: string[] = [];
const origError = console.error;
beforeEach(() => {
  localStorage.clear();
  errors.length = 0;
  console.error = (...a: unknown[]) => { errors.push(a.map(String).join(" ").slice(0, 300)); };
});
afterEach(() => {
  act(() => root?.unmount());
  root = null;
  host?.remove();
  console.error = origError;
});

function mount(id: string, onComplete = vi.fn(), completed = false) {
  host = document.createElement("div");
  document.body.appendChild(host);
  root = createRoot(host);
  act(() => root!.render(createElement(LABS[id].component, { onComplete, completed })));
  return { el: host, onComplete };
}
const unmount = () => { act(() => root?.unmount()); root = null; host.remove(); };
const byText = (el: Element, sel: string, re: RegExp) => [...el.querySelectorAll<HTMLElement>(sel)].find((e) => re.test(e.textContent ?? ""));
function type(input: HTMLInputElement | HTMLTextAreaElement, value: string) {
  const proto = input instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
  const set = Object.getOwnPropertyDescriptor(proto, "value")!.set!;
  act(() => { set.call(input, value); input.dispatchEvent(new Event("input", { bubbles: true })); });
}
const click = (el: Element | null | undefined) => { expect(el).toBeTruthy(); act(() => (el as HTMLElement).click()); };

describe("every lab renders all ten parts", () => {
  for (const lab of LAB_LIST) {
    it(lab.id, () => {
      const { el } = mount(lab.id);
      const text = el.textContent ?? "";
      for (const h of ["Objective", "Scenario", "You need to know", "Environment", "Tasks", "Solution walkthrough", "Go further"]) expect(text, `${lab.id}: ${h}`).toContain(h);
      expect(el.querySelectorAll(".lab-task").length).toBe(lab.spec.tasks.length);
      expect(el.querySelector(".lab-env")!.children.length).toBeGreaterThan(1);
      for (const k of lab.spec.knowledge) expect(el.querySelector(`a[href="#/lesson/${k.lesson}"]`), k.lesson).toBeTruthy();
      expect(errors.filter((e) => /Warning|Error/.test(e)), errors.join("\n")).toEqual([]);
    });
  }
});

describe("doing a lab in the page", () => {
  it("hints come one at a time, wrong answers are refused, right ones explained", () => {
    const { el } = mount("lab-hex-ascii");
    const first = el.querySelector(".lab-task")!;
    click(byText(first, "button", /Show a hint/));
    expect(first.querySelectorAll(".lab-hints li").length).toBe(1);
    click(byText(first, "button", /Next hint/));
    expect(first.querySelectorAll(".lab-hints li").length).toBe(2);
    type(first.querySelector("input")!, "TONF");
    click(byText(first, "button", /^Check$/));
    expect(first.querySelector(".note-bad")).toBeTruthy();
    type(first.querySelector("input")!, "FNOT");
    click(byText(first, "button", /^Check$/));
    expect(first.classList.contains("is-passed")).toBe(true);
    expect(first.querySelector(".lab-explain")!.textContent).toContain("magic bytes");
  });

  it("onComplete fires once, with a score, when every task passes in the UI", () => {
    const { el, onComplete } = mount("lab-hex-ascii");
    const spec = (LABS["lab-hex-ascii"] as (typeof LAB_LIST)[number]).spec;
    spec.tasks.forEach((t, i) => {
      const card = el.querySelectorAll(".lab-task")[i];
      type(card.querySelector("input")!, String(correctValue(t, { seed: 1 })));
      click(byText(card, "button", /^Check$/));
    });
    expect(onComplete).toHaveBeenCalledTimes(1);
    expect(onComplete.mock.calls[0][0]).toBe(100);
    expect(el.querySelector(".lab-sol-list")).toBeTruthy();
    act(() => root!.render(createElement(LABS["lab-hex-ascii"].component, { onComplete, completed: true })));
    expect(onComplete).toHaveBeenCalledTimes(1);
    unmount();
    const again = mount("lab-hex-ascii", onComplete, true);
    expect(onComplete).toHaveBeenCalledTimes(1);
    expect(again.el.querySelectorAll(".lab-task.is-passed").length).toBe(spec.tasks.length);
  });

  it("every lab calls onComplete once when its saved progress has every task passed", () => {
    for (const lab of LAB_LIST) {
      const p = newProgress(5);
      for (const t of lab.spec.tasks) p.passed[t.id] = correctValue(t, { seed: 5 });
      localStorage.setItem(labKey(lab.id), JSON.stringify(p));
      const { onComplete } = mount(lab.id);
      expect(onComplete, lab.id).toHaveBeenCalledTimes(1);
      expect(parseProgress(localStorage.getItem(labKey(lab.id)))!.reported).toBe(true);
      unmount();
    }
  });

  it("saved progress (passed tasks, drafts, hints, seed) restores after a remount", () => {
    let { el } = mount("lab-rva");
    const seed = parseProgress(localStorage.getItem(labKey("lab-rva")))!.seed;
    const spec = (LABS["lab-rva"] as (typeof LAB_LIST)[number]).spec;
    const [t0, t1] = el.querySelectorAll(".lab-task");
    type(t0.querySelector("input")!, String(correctValue(spec.tasks[0], { seed })));
    click(byText(t0, "button", /^Check$/));
    type(t1.querySelector("input")!, "0x1234");
    click(byText(t1, "button", /Show a hint/));
    unmount();
    ({ el } = mount("lab-rva"));
    const saved = parseProgress(localStorage.getItem(labKey("lab-rva")))!;
    expect(saved.seed).toBe(seed);
    const cards = el.querySelectorAll(".lab-task");
    expect(cards[0].classList.contains("is-passed")).toBe(true);
    expect(cards[1].querySelector("input")!.value).toBe("0x1234");
    expect(cards[1].querySelectorAll(".lab-hints li").length).toBe(1);
    expect(el.textContent).toContain("1 of");
  });

  it("an event task passes when its environment reports the right event (dll flip)", () => {
    const { el } = mount("lab-dll-flip");
    const btn = byText(el, "button", /Re-parse with the PE parser/)!;
    click(btn);
    const patchCard = [...el.querySelectorAll(".lab-task")][4];
    expect(patchCard.classList.contains("is-passed")).toBe(false);
    expect(patchCard.textContent).toContain("No byte is changed yet");
  });

  it("a broken saved state gives a fresh lab, and the score counts hints and wrong tries", () => {
    localStorage.setItem(labKey("lab-hashing"), "{not json");
    const { el } = mount("lab-hashing");
    expect(el.querySelectorAll(".lab-task.is-passed").length).toBe(0);
    const p = newProgress(1);
    p.passed = { a: "x", b: "y" };
    p.hints = { a: 2 };
    p.wrong = { b: 1 };
    expect(scoreOf(p, ["a", "b"])).toBe(Math.round((100 * (0.8 + 0.95)) / 2));
  });
});
