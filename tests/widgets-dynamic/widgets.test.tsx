// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, test } from "vitest";
import { act } from "react";
import { createRoot } from "react-dom/client";
import type { Root } from "react-dom/client";
import { renderToString } from "react-dom/server";
import { DYNAMIC_WIDGETS } from "../../src/widgets/dynamic";
import { WIDGETS } from "../../src/widgets";
import type { DynamicEvent } from "../../src/widgets/dynamic/model";
import ProcessSim from "../../src/widgets/dynamic/ProcessSim";
import Procmon from "../../src/widgets/dynamic/Procmon";
import Regshot from "../../src/widgets/dynamic/Regshot";
import NetworkExplorer from "../../src/widgets/dynamic/NetworkExplorer";
import ProcessTree from "../../src/widgets/dynamic/ProcessTree";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let host: HTMLDivElement;
let root: Root;
beforeEach(() => { host = document.createElement("div"); document.body.appendChild(host); root = createRoot(host); });
afterEach(() => { act(() => root.unmount()); host.remove(); });

const render = (el: JSX.Element) => act(() => root.render(el));
const buttons = (text: string | RegExp) => [...host.querySelectorAll("button")].filter((b) => (typeof text === "string" ? b.textContent?.trim() === text || b.textContent?.includes(text) : text.test(b.textContent ?? "")));
const click = (el: Element | undefined) => { if (!el) throw new Error("element not found"); act(() => { (el as HTMLElement).dispatchEvent(new MouseEvent("click", { bubbles: true })); }); };
const key = (el: Element, k: string, ctrl = false) => act(() => { el.dispatchEvent(new KeyboardEvent("keydown", { key: k, ctrlKey: ctrl, bubbles: true })); });
const setInput = (el: HTMLInputElement | HTMLSelectElement, value: string) => act(() => {
  const proto = el instanceof HTMLSelectElement ? HTMLSelectElement.prototype : HTMLInputElement.prototype;
  Object.getOwnPropertyDescriptor(proto, "value")!.set!.call(el, value);
  el.dispatchEvent(new Event(el instanceof HTMLSelectElement ? "change" : "input", { bubbles: true }));
});
const status = () => host.querySelector(".dyn-status")!.textContent!;
const shownCount = () => Number(/Showing ([\d,]+)/.exec(status())![1].replace(/,/g, ""));

describe("registry", () => {
  test("all five widgets are registered with exact ids", () => {
    expect(Object.keys(DYNAMIC_WIDGETS).sort()).toEqual(["network-explorer", "process-sim", "process-tree", "procmon", "regshot"]);
    for (const [id, w] of Object.entries(DYNAMIC_WIDGETS)) { expect(w.id).toBe(id); expect(w.track).toBe("dynamic"); expect(WIDGETS[id]).toBe(w); }
  });
  test.each(Object.keys(DYNAMIC_WIDGETS))("%s renders on the server for every scenario", (id) => {
    const W = DYNAMIC_WIDGETS[id].component;
    for (const sc of ["notes-sync", "invoice-viewer", "trainer01"]) {
      const html = renderToString(<W config={{ scenario: sc }} />);
      expect(html).toContain("widget-head");
      expect(html).toContain("Synthetic training data");
    }
  });
});

describe("procmon", () => {
  test("filters, quick filters, properties and guided practice", () => {
    const events: DynamicEvent[] = [];
    render(<Procmon scenario="notes-sync" onEvent={(e) => events.push(e)} />);
    const total = shownCount();
    expect(status()).toMatch(/of [\d,]+ events/);
    // turning off default filters shows more
    act(() => { (host.querySelector(".dyn-defaults input") as HTMLInputElement).click(); });
    expect(shownCount()).toBeGreaterThan(total);
    // quick filter: RegSetValue, then the sample's PID family
    click(buttons("RegSetValue")[0]);
    const regset = shownCount();
    expect(regset).toBeLessThan(total);
    expect(events.some((e) => e.type === "filter-changed")).toBe(true);
    // build Process Name is notes_sync.exe in the filter editor (Ctrl+L)
    key(host.querySelector(".dyn-procmon")!, "l", true);
    const editor = host.querySelector(".dyn-editor")!;
    setInput(editor.querySelector("input")!, "notes_sync.exe");
    act(() => { editor.querySelector("form")!.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true })); });
    expect(shownCount()).toBeLessThan(10);
    const rows = [...host.querySelectorAll(".dyn-row")];
    const run = rows.find((r) => r.textContent!.includes("\\CurrentVersion\\Run\\NotesSync"));
    expect(run).toBeDefined();
    click(run);
    expect(host.querySelector(".dyn-props")!.textContent).toContain("REG_SZ");
    click(buttons("Stack")[0]);
    expect(host.querySelector(".dyn-stack")!.textContent).toContain("notes_sync.exe + 0x1a41");
    // practice: mark the Run key and check
    act(() => { (host.querySelector(".dyn-practice input") as HTMLInputElement).click(); });
    click(buttons("Mark as meaningful")[0]);
    expect(events.some((e) => e.type === "event-marked")).toBe(true);
    click(buttons("Check my marks")[0]);
    expect(host.querySelector(".dyn-findings")!.textContent).toContain("Run value NotesSync");
    expect(host.querySelector(".dyn-findings .is-missed")).not.toBeNull();
    // keyboard in the grid moves the selection
    const grid = host.querySelector(".dyn-grid")!;
    key(grid, "Home");
    expect(host.querySelector(".dyn-row.is-sel")).not.toBeNull();
    // clear
    click(buttons("Clear filters")[0]);
  });

  test("passing the practice emits check-passed", () => {
    const events: DynamicEvent[] = [];
    render(<Procmon scenario="trainer01" onEvent={(e) => events.push(e)} />);
    act(() => { (host.querySelector(".dyn-practice input") as HTMLInputElement).click(); });
    // mark one event of each finding with the hint filters
    for (const q of ["Process Create", "WriteFile"]) click(buttons(q)[0]);
    const grid = host.querySelector(".dyn-grid")!;
    for (const r of [...host.querySelectorAll(".dyn-row")]) { click(r); if (r.textContent!.includes("cmd.exe") || r.textContent!.includes("trainer01.exe")) key(grid, "m"); }
    click(buttons("Clear filters")[0]);
    click(buttons("Check my marks")[0]);
    const text = host.querySelector(".dyn-practice")!.textContent!;
    expect(text).toMatch(/findings located/);
    // the registry finding still has to be found with RegQueryValue
    const hint = buttons("Apply these filters")[0];
    if (hint) {
      click(hint);
      const row = [...host.querySelectorAll(".dyn-row")].find((r) => r.textContent!.includes("MIHx01\\Trainer\\Mode") && r.textContent!.includes("SUCCESS"));
      click(row); key(grid, "m");
      click(buttons("Check my marks")[0]);
    }
    expect(events.some((e) => e.type === "check-passed")).toBe(true);
  });

  test("process tree panel includes a PID", () => {
    render(<Procmon scenario="invoice-viewer" />);
    key(host.querySelector(".dyn-procmon")!, "t", true);
    const tree = host.querySelector(".dyn-tree-table")!;
    const row = [...tree.querySelectorAll("tr")].find((r) => r.textContent!.includes("svc_update.exe"))!;
    click(row.querySelector("button")!);
    expect(host.querySelector(".dyn-active")!.textContent).toContain("7012");
    expect([...host.querySelectorAll(".dyn-row")].every((r) => r.textContent!.includes("svc_update.exe"))).toBe(true);
  });
});

describe("process-sim", () => {
  test("step, back, reset and scrub", () => {
    render(<ProcessSim config={{ scenario: "invoice-viewer" }} />);
    expect(host.textContent).toContain("Before the run");
    click(buttons("Step")[0]);
    expect(host.querySelector(".dyn-steptitle")!.textContent).toContain("starts invoice_viewer.exe");
    expect(host.textContent).toContain("What it does not prove");
    const range = host.querySelector('input[type="range"]') as HTMLInputElement;
    setInput(range, range.max);
    expect(host.querySelector(".dyn-steptitle")!.textContent).toContain("svc_update.exe exits");
    expect(host.querySelector(".dyn-state")!.textContent).toContain("svc_update.exe");
    expect(host.querySelector(".dyn-state")!.textContent).toContain("PAGE_READWRITE");
    click(buttons("Back")[0]);
    expect(host.querySelector(".dyn-steptitle")!.textContent).toContain("kq3v9x0tz1m.invalid");
    click(buttons("Reset")[0]);
    expect(host.textContent).toContain("Before the run");
    // a memory step explains that Procmon does not see it
    const alloc = buttons(/Allocates a buffer/)[0];
    click(alloc);
    expect(host.querySelector(".dyn-stepcard")!.textContent).toContain("No Procmon event");
  });
  test("scenario picker switches the story", () => {
    render(<ProcessSim />);
    const sel = host.querySelector("select.dyn-select") as HTMLSelectElement;
    setInput(sel, "trainer01");
    click(buttons("Step")[0]);
    expect(host.querySelector(".dyn-steptitle")!.textContent).toContain("trainer01.exe");
  });
});

describe("regshot", () => {
  test("shot, run, shot, compare, filter, tag and check", () => {
    const events: DynamicEvent[] = [];
    render(<Regshot scenario="notes-sync" onEvent={(e) => events.push(e)} />);
    expect(buttons("Compare")[0].hasAttribute("disabled")).toBe(true);
    click(buttons("1st shot")[0]);
    click(buttons("Run sample (simulated)")[0]);
    click(buttons("2nd shot")[0]);
    click(buttons("Compare")[0]);
    expect(host.textContent).toContain("Values added");
    expect(host.textContent).toContain("A diff shows what changed, not who changed it.");
    const filter = host.querySelector(".dyn-rs-filter input") as HTMLInputElement;
    setInput(filter, "CurrentVersion\\Run\\NotesSync");
    let lines = [...host.querySelectorAll(".dyn-rs-line")];
    expect(lines.length).toBe(1);
    click([...lines[0].querySelectorAll("button")].find((b) => b.textContent === "Persistence"));
    expect(events.some((e) => e.type === "finding-tagged")).toBe(true);
    click(buttons("Check my tags")[0]);
    expect(host.querySelector(".dyn-rs-line.is-right")).not.toBeNull();
    // tag everything correctly
    setInput(filter, "");
    lines = [...host.querySelectorAll(".dyn-rs-line")];
    expect(lines.length).toBeGreaterThan(15);
    const want: Record<string, string> = { persistence: "Persistence", configuration: "Config", artefact: "Artefact" };
    for (const l of lines) {
      const t = l.textContent!;
      const tag = t.includes("\\Run\\NotesSync") ? "persistence" : t.includes("\\Software\\NotesSync") || t.includes("settings.ini") ? "configuration" : t.includes("sync.log") || /Roaming\\NotesSync(?!\\)/.test(t) ? "artefact" : null;
      if (tag) click([...l.querySelectorAll("button")].find((b) => b.textContent === want[tag]));
    }
    click(buttons("Check my tags")[0]);
    expect(host.querySelector(".dyn-regshot .note-ok")).not.toBeNull();
    expect(events.some((e) => e.type === "check-passed")).toBe(true);
    click(buttons("Show text report")[0]);
    expect(host.querySelector(".dyn-report")!.textContent).toContain("Total changes:");
  });
});

describe("network-explorer", () => {
  test("tabs, display filter, http stream and timeline", () => {
    render(<NetworkExplorer scenario="notes-sync" />);
    expect(host.textContent).toContain("203.0.113.25");
    click(buttons("Packets")[0]);
    const input = host.querySelector(".dyn-dfilter input") as HTMLInputElement;
    setInput(input, "tcp.port == 80 && ip.addr == 203.0.113.25");
    act(() => { host.querySelector(".dyn-dfilter")!.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true })); });
    expect(host.textContent).toMatch(/Displayed: \d+ of \d+ packets/);
    const n = Number(/Displayed: (\d+)/.exec(host.textContent!)![1]);
    expect(n).toBeGreaterThan(8);
    setInput(input, "foo == 1");
    act(() => { host.querySelector(".dyn-dfilter")!.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true })); });
    expect(host.querySelector('[role="alert"]')).not.toBeNull();
    click(buttons("dns")[0]);
    expect(host.textContent).toContain("sync.notes-cloud.example");
    click(buttons("HTTP")[0]);
    expect(host.querySelector(".dyn-req")!.textContent).toContain("GET /api/v1/check HTTP/1.1");
    click(buttons("Timeline")[0]);
    expect(host.querySelector("svg.dyn-timeline")).not.toBeNull();
    expect(host.textContent).toMatch(/Gaps between them: 6\d\.\d/);
    click(buttons("FakeNet-NG log")[0]);
    expect(host.querySelector(".dyn-report")!.textContent).toContain("[      DNS Server] Received A request for domain 'sync.notes-cloud.example'.");
    click(buttons("DNS")[0]);
    expect(host.textContent).toContain("svchost.exe");
  });
  test("B shows NXDOMAIN", () => {
    render(<NetworkExplorer scenario="invoice-viewer" />);
    click(buttons("DNS")[0]);
    expect(host.textContent).toContain("NXDOMAIN");
    expect(host.textContent).toContain("kq3v9x0tz1m.invalid");
  });
});

describe("process-tree", () => {
  test("tree, lower pane shortcuts, properties and replay", () => {
    render(<ProcessTree scenario="notes-sync" />);
    const text = host.querySelector(".dyn-pt-table")!.textContent!;
    expect(text).toContain("notes_sync.exe");
    expect(text).toContain("cmd.exe");
    expect(host.querySelector(".dyn-pt-props")!.textContent).toContain("C:\\Users\\lab\\Desktop\\samples\\notes_sync.exe");
    expect(host.querySelector(".dyn-lower")!.textContent).toContain("wininet.dll");
    key(host.querySelector(".dyn-ptree")!, "h", true);
    expect(host.querySelector(".dyn-lower")!.textContent).toContain("MIH-NotesSync-01");
    expect(host.textContent).toContain("notes_helper.exe");
    expect(host.textContent).toMatch(/lived \d+ ms/);
    click(buttons("From sample start")[0]);
    expect(host.querySelector(".dyn-pt-table")!.textContent).not.toContain("notes_sync.exe");
    click(buttons("Next start or exit")[0]);
    expect(host.querySelector(".dyn-pt-table tr.is-new")).not.toBeNull();
    const props = host.querySelector(".dyn-pt-props")!.textContent!;
    expect(props).toContain("Not verified");
  });
});
