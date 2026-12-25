// @vitest-environment jsdom
// Interaction tests: click, type and keyboard in a real DOM (react-dom/client + act).
import { describe, it, expect, beforeAll, afterEach } from 'vitest';
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { STATIC_WIDGETS } from '../../src/widgets/static';

let root: Root | null = null;
let host: HTMLDivElement;
beforeAll(() => { (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true; });
afterEach(() => { act(() => root?.unmount()); root = null; host?.remove(); });

function mount(id: string, config?: Record<string, string>) {
  host = document.createElement('div');
  document.body.appendChild(host);
  root = createRoot(host);
  act(() => root!.render(createElement(STATIC_WIDGETS[id].component, { config })));
  return host;
}
const byText = (el: Element, sel: string, text: string | RegExp) =>
  [...el.querySelectorAll<HTMLElement>(sel)].find((e) => (typeof text === 'string' ? e.textContent?.trim() === text : text.test(e.textContent ?? '')));
function type(input: HTMLInputElement, value: string) {
  const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!;
  act(() => { set.call(input, value); input.dispatchEvent(new Event('input', { bubbles: true })); });
}
const click = (el: Element | undefined | null) => { expect(el).toBeTruthy(); act(() => { (el as HTMLElement).click(); }); };
const key = (el: Element, k: string, opts: KeyboardEventInit = {}) => act(() => { el.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true, ...opts })); });

describe('string analyzer', () => {
  it('the flag filter shows both training flags and the bytes view', () => {
    const el = mount('string-analyzer', { sample: 'trainer01.exe' });
    click(byText(el, 'button.sw-chip', /^Training flags/));
    const text = el.querySelector('table')!.textContent!;
    expect(text).toContain('MIH{str1ngs_are_evidence}');
    expect(text).toContain('MIH{wide_strings_too}');
    click(byText(el, 'button', 'Hex'));
    expect(el.textContent).toContain('Bytes of the selected string');
    expect(el.querySelectorAll('.hl-str').length).toBeGreaterThan(10);
  });
  it('search narrows the list', () => {
    const el = mount('string-analyzer', { sample: 'trainer01.exe' });
    type(el.querySelector<HTMLInputElement>('#sa-q')!, 'example.com');
    const rows = el.querySelectorAll('tbody tr');
    expect(rows.length).toBeGreaterThan(0);
    for (const r of rows) expect(r.textContent!.toLowerCase()).toContain('example.com');
  });
  it('teaching mode steps byte by byte', () => {
    const el = mount('string-analyzer', { tab: 'teach' });
    const next = byText(el, 'button', 'Next byte')!;
    for (let i = 0; i < 2; i++) click(next);
    expect(el.querySelector('[role="status"].sw-teachlog')!.textContent).toContain('"Hi"');
    click(byText(el, 'button', 'Run to the end'));
    expect(el.textContent).toContain('"MIH{t}"');
    expect(el.textContent).toContain('L"Keys"');
  });
});

describe('pe explorer', () => {
  it('tree keyboard moves selection and opens groups', () => {
    const el = mount('pe-explorer', { sample: 'trainer01.exe' });
    const tree = el.querySelector('[role="tree"]')!;
    const sel = () => tree.querySelector('[aria-selected="true"]')!.querySelector('.sw-node')!.textContent!;
    expect(sel()).toContain('DOS header');
    key(tree.querySelector('[aria-selected="true"]')!, 'ArrowDown');
    expect(sel()).toContain('DOS stub');
    key(tree.querySelector('[aria-selected="true"]')!, 'End');
    expect(sel()).toContain('Anomalies');
    // the optional header group is open by default; Data directories can be opened with ArrowRight
    click(byText(el, '.sw-node', /^Data directories/));
    key(tree.querySelector('[aria-selected="true"]')!, 'ArrowRight');
    expect(tree.textContent).toContain('1 IMPORT');
  });
  it('a field click opens its detail card', () => {
    const el = mount('pe-explorer', { sample: 'trainer01.exe', node: 'optional' });
    click(byText(el, 'button.sw-linkbtn', 'ImageBase'));
    const card = el.querySelector('article.sw-card')!;
    expect(card.textContent).toContain('ImageBase');
    expect(card.textContent).toContain('0x00400000');
    expect(card.textContent).toContain('Common mistake');
    expect(el.textContent).toContain('DYNAMIC_BASE');
  });
});

describe('address converter', () => {
  it('typing a VA gives the RVA and file offset with working', () => {
    const el = mount('address-converter', { sample: 'trainer01.exe' });
    type(el.querySelector<HTMLInputElement>('#ac-va')!, '0x401000');
    expect(el.querySelector<HTMLInputElement>('#ac-rva')!.value).toBe('0x1000');
    expect(el.querySelector<HTMLInputElement>('#ac-offset')!.value).toBe('0x400');
    expect(el.querySelector('.sw-steps')!.textContent).toContain('0x401000 - 0x400000 = 0x1000');
    type(el.querySelector<HTMLInputElement>('#ac-base')!, '0x1290000');
    expect(el.querySelector<HTMLInputElement>('#ac-rva')!.value).toBe('');
  });
  it('practice mode checks an answer', () => {
    const el = mount('address-converter', { sample: 'helper.dll', tab: 'practice' });
    click(byText(el, 'button', 'Show the answer'));
    expect(el.querySelector('.note-bad')!.textContent).toContain('The answer is');
    click(byText(el, 'button', 'Next question'));
    expect(el.querySelector('#ac-ans')).toBeTruthy();
  });
});

describe('import explorer, entropy, triage, older widgets', () => {
  it('picking an API shows its notes and ATT&CK text', () => {
    const el = mount('import-explorer', { sample: 'trainer01.exe' });
    type(el.querySelector<HTMLInputElement>('#ie-q')!, 'Sleep');
    click(el.querySelector('button.sw-api'));
    const card = el.querySelector('article.sw-card')!;
    expect(card.textContent).toContain('T1497.003');
    expect(card.textContent).toContain('only with the right arguments');
  });
  it('entropy chart reads a block with the keyboard', () => {
    const el = mount('entropy-viewer', { sample: 'packed.exe' });
    const svg = el.querySelector('svg.sw-chart')!;
    key(svg, 'Home');
    expect(el.querySelector('.sw-tip')!.textContent).toContain('0x0 to');
    key(svg, 'Escape');
    expect(el.querySelector('.sw-tip')).toBeNull();
  });
  it('triage shows hashes and the report with copy and download', () => {
    const el = mount('triage', { sample: 'tiny64.exe' });
    expect(el.querySelector('pre.sw-report')!.textContent).toContain('SHA-256:');
    expect(byText(el, 'button', 'Download .md')).toBeTruthy();
    expect(el.textContent).toContain('MIH{hand_made_pe32_plus}');
  });
  it('base converter: clicking a bit changes the value', () => {
    const el = mount('base-converter');
    const before = el.querySelector('.sw-bc-fields')!.textContent + [...el.querySelectorAll('input')].map((i) => i.value).join();
    click(el.querySelector('.sw-bit'));
    const after = el.querySelector('.sw-bc-fields')!.textContent + [...el.querySelectorAll('input')].map((i) => i.value).join();
    expect(after).not.toBe(before);
  });
  it('hex viewer go to an RVA', () => {
    const el = mount('hex-viewer', { sample: 'trainer01.exe' });
    click(byText(el, 'button', 'RVA'));
    type(el.querySelector<HTMLInputElement>('#hv-goto')!, '1000');
    act(() => { el.querySelector('form')!.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true })); });
    expect(el.textContent).toContain('RVA 0x1000 is file offset 0x400 in .text');
  });
});
