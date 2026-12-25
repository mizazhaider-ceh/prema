// @vitest-environment jsdom
import { afterEach, describe, expect, test } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { renderToString } from "react-dom/server";
import { AsmRun, CPU_WIDGETS, CRun, Debugger, PatchLab, StackLab } from "../../src/widgets/cpu";
import { DEBUGGER_SCENARIOS } from "../../src/widgets/cpu/scenarios";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let root: Root | null = null;
let host: HTMLElement | null = null;
function mount(el: ReturnType<typeof createElement>): HTMLElement {
  host = document.createElement("div");
  document.body.appendChild(host);
  root = createRoot(host);
  act(() => root!.render(el));
  return host;
}
afterEach(() => {
  act(() => root?.unmount());
  host?.remove();
  root = null;
  host = null;
});
const button = (h: HTMLElement, text: string | RegExp) => {
  const b = [...h.querySelectorAll("button")].find((x) => (typeof text === "string" ? x.textContent?.trim().startsWith(text) : text.test(x.textContent ?? "")));
  if (!b) throw new Error(`no button ${text}`);
  return b as HTMLButtonElement;
};
const click = (el: Element) => act(() => (el as HTMLElement).click());

describe("registry", () => {
  test("all six widgets are registered with the right ids and wide flags", () => {
    expect(Object.keys(CPU_WIDGETS).sort()).toEqual(["cpu-sim", "debugger", "jcc-table", "memory-viz", "patch-lab", "stack-lab"]);
    for (const [k, w] of Object.entries(CPU_WIDGETS)) expect(w.id).toBe(k);
    expect(CPU_WIDGETS.debugger.wide && CPU_WIDGETS["cpu-sim"].wide && CPU_WIDGETS["memory-viz"].wide).toBe(true);
  });
  test("every widget renders on the server with the widget structure and a sim label", () => {
    for (const w of Object.values(CPU_WIDGETS)) {
      const html = renderToString(createElement(w.component, {}));
      expect(html, w.id).toContain("widget-head");
      expect(html, w.id).toContain("widget-body");
      expect(html, w.id).toContain("sim-label");
    }
    expect(renderToString(createElement(AsmRun, { code: "mov eax, 1" }))).toContain("widget");
    expect(renderToString(createElement(CRun, { code: "int main(void){return 0;}" }))).toContain("widget");
  });
  test("config picks presets and scenarios", () => {
    expect(renderToString(createElement(CPU_WIDGETS["cpu-sim"].component, { config: { program: "strlen" } }))).toContain("strlen");
    expect(renderToString(createElement(CPU_WIDGETS.debugger.component, { config: { scenario: "crash" } }))).toContain("list_walk.exe");
    expect(renderToString(createElement(CPU_WIDGETS["memory-viz"].component, { config: { program: "leak" } }))).toContain("memory leak");
  });
});

describe("AsmRun", () => {
  test("Step changes EAX and Run finishes", () => {
    const h = mount(createElement(AsmRun, { code: "mov eax, 5\nadd eax, 3\nmov ebx, eax" }));
    click(button(h, "Step"));
    expect(h.querySelector(".cv-explain")?.textContent).toContain("EAX");
    expect(h.textContent).toContain("00000005");
    click(button(h, "Run"));
    expect(h.textContent).toContain("Finished");
    expect(h.textContent).toContain("00000008");
    click(button(h, "Back"));
    expect(h.textContent).not.toContain("Finished");
  });
  test("an assembly error is shown inline", () => {
    const h = mount(createElement(AsmRun, { code: "mov eax, 1\nmvo ebx, 2" }));
    expect(h.querySelector("[role=alert]")?.textContent).toContain("Line 2");
  });
});

describe("CRun", () => {
  test("steps through snapshots", () => {
    const h = mount(createElement(CRun, { code: "#include <stdio.h>\nint main(void) {\n  int a = 4;\n  int *p = &a;\n  printf(\"%d\\n\", *p);\n  return 0;\n}" }));
    click(button(h, "Last"));
    expect(h.querySelector(".cv-outpre")?.textContent).toContain("4");
    click(button(h, "First"));
    click(button(h, "Next"));
    click(button(h, "Next"));
    expect(h.textContent).toContain("int *");
  });
  test("a runtime error is explained", () => {
    const h = mount(createElement(CRun, { code: "#include <stdlib.h>\nint main(void) {\n  int *p = malloc(4);\n  free(p);\n  *p = 1;\n  return 0;\n}" }));
    click(button(h, "Last"));
    expect(h.querySelector("[role=alert]")?.textContent).toContain("Use after free");
  });
});

describe("Debugger", () => {
  test("breakpoint, run, events and the guided scenario complete through the UI", () => {
    const events: string[] = [];
    const h = mount(createElement(Debugger, { scenario: "password", onEvent: (e: { type: string }) => events.push(e.type) }));
    const rows = h.querySelectorAll(".cv-dis-dbg .cv-bpdot");
    click(rows[2]);
    expect(events).toContain("breakpoint-set");
    // keyboard: F9 runs to the breakpoint
    act(() => h.querySelector("section")!.dispatchEvent(new KeyboardEvent("keydown", { key: "F9", bubbles: true })));
    expect(events).toContain("step");
    expect(h.querySelector(".cv-dbg-status")?.textContent).toMatch(/Breakpoint hit|finished/i);
    act(() => h.querySelector("section")!.dispatchEvent(new KeyboardEvent("keydown", { key: "F2", bubbles: true })));
    // finish the scenario with Show me
    for (let i = 0; i < 20 && !events.includes("scenario-complete"); i++) click(button(h, /^Show (me|the answer)/));
    expect(events.filter((e) => e === "task-complete").length).toBe(DEBUGGER_SCENARIOS[0].tasks.length);
    expect(events).toContain("scenario-complete");
    expect(h.textContent).toContain("Scenario complete");
  });
  test("editing a flag from the flags pane changes the jump prediction", () => {
    const h = mount(createElement(Debugger, { scenario: "flip-branch" }));
    for (let i = 0; i < 2; i++) click(button(h, /^Show me/));
    expect(h.textContent).toContain("jump is taken");
    const zf = [...h.querySelectorAll("button.cv-flag")].find((b) => b.textContent?.startsWith("ZF"))!;
    act(() => zf.dispatchEvent(new MouseEvent("dblclick", { bubbles: true })));
    expect(h.textContent).toContain("jump is not taken");
  });
});

describe("PatchLab", () => {
  test("74 to 75 then run shows the other branch", () => {
    const events: string[] = [];
    const h = mount(createElement(PatchLab, { onEvent: (e: { type: string }) => events.push(e.type) }));
    click(button(h, "74 to 75"));
    expect(h.textContent).toContain("jne");
    click(button(h, "Run patched"));
    expect(h.textContent).toContain("Full version unlocked");
    expect(events).toEqual(expect.arrayContaining(["patch", "run", "branch-changed"]));
  });
});

describe("StackLab", () => {
  test("push moves ESP down by 4 and predictions are checked", () => {
    const h = mount(createElement(StackLab, {}));
    click(button(h, "Step"));
    click(button(h, "Step"));
    expect(h.textContent).toContain("0019FF7C");
    const box = h.querySelector<HTMLInputElement>("input[type=checkbox]:not(:checked)");
    const predict = [...h.querySelectorAll<HTMLInputElement>("input[type=checkbox]")].at(-1)!;
    expect(box).not.toBeNull();
    click(predict);
    const input = h.querySelector<HTMLInputElement>("input[aria-label='Predicted ESP in hex']")!;
    act(() => {
      const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!;
      set.call(input, "0019FF78");
      input.dispatchEvent(new Event("input", { bubbles: true }));
    });
    click(button(h, "Step"));
    expect(h.querySelector(".note-ok")?.textContent).toContain("Correct");
  });
});
