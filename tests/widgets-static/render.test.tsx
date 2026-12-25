// Every static widget renders for every training sample (server render, no DOM needed).
import { describe, it, expect } from 'vitest';
import { renderToString } from 'react-dom/server';
import { createElement } from 'react';
import { SAMPLES } from '../../src/samples/samples';
import { STATIC_WIDGETS } from '../../src/widgets/static';

const IDS = [
  'hex-viewer', 'base-converter', 'encoding-lab', 'endianness-lab', 'hash-lab', 'magic-bytes',
  'string-analyzer', 'entropy-viewer', 'pe-explorer', 'address-converter', 'import-explorer', 'triage',
];

const render = (id: string, config?: Record<string, string>, standalone = false) =>
  renderToString(createElement(STATIC_WIDGETS[id].component, { config, standalone }));

describe('STATIC_WIDGETS registry', () => {
  it('has exactly the 12 widget ids', () => {
    expect(Object.keys(STATIC_WIDGETS).sort()).toEqual([...IDS].sort());
    for (const id of IDS) {
      const w = STATIC_WIDGETS[id];
      expect(w.id).toBe(id);
      expect(w.title.length).toBeGreaterThan(3);
      expect(w.description.length).toBeGreaterThan(20);
      expect(typeof w.component).toBe('function');
    }
  });
});

describe('each widget renders for each sample', () => {
  for (const id of IDS) {
    for (const s of SAMPLES) {
      it(`${id} with ${s.name}`, () => {
        const html = render(id, { sample: s.name });
        expect(html).toContain('class="widget sw');
        expect(html).toContain('widget-head');
        expect(html).toContain('widget-body');
      });
    }
    it(`${id} standalone with no config`, () => {
      expect(render(id, undefined, true)).toContain('sw-standalone');
    });
  }
});

describe('config options and other views render', () => {
  const nodes = ['dos', 'stub', 'rich', 'nt', 'file', 'optional', 'dirs', 'dir-1', 'dir-9', 'sections', 'sec-0', 'imports', 'exports',
    'resources', 'relocs', 'tls', 'debug', 'cert', 'clr', 'overlay', 'anomalies'];
  for (const s of SAMPLES) {
    it(`pe-explorer every node with ${s.name}`, () => {
      for (const node of nodes) expect(render('pe-explorer', { sample: s.name, node }).length).toBeGreaterThan(500);
    });
  }
  it('pe-explorer node=file shows the Machine detail card with its note', () => {
    const html = render('pe-explorer', { sample: 'trainer01.exe', node: 'file' });
    expect(html).toContain('I386');
    expect(html).toContain('x32dbg for 0x14C');
  });
  it('pe-explorer node=tls lists the real callbacks', () => {
    const html = render('pe-explorer', { sample: 'tlsdemo.exe', node: 'tls' });
    expect(html).toContain('TLS callbacks run before the entry point');
  });
  it('entropy-viewer compare tab and string-analyzer teach tab', () => {
    const c = render('entropy-viewer', { tab: 'compare' });
    expect(c).toContain('trainer01.exe');
    expect(c).toContain('packed.exe');
    expect(c).toContain('UPX1');
    expect(render('string-analyzer', { tab: 'teach' })).toContain('Next byte');
  });
  it('address-converter practice tab and import-explorer tabs', () => {
    expect(render('address-converter', { tab: 'practice' })).toContain('Check');
    expect(render('import-explorer', { sample: 'helper.dll', tab: 'exports' })).toContain('Install');
    expect(render('import-explorer', { sample: 'trainer01.exe', tab: 'dll' })).toContain('KERNEL32.dll');
  });
  it('import-explorer always shows the caveat', () => {
    for (const s of SAMPLES) expect(render('import-explorer', { sample: s.name })).toContain('Imports show what the program can call, not what it does.');
  });
  it('triage shows the privacy notice and a report for a sample', () => {
    const html = render('triage', { sample: 'overlay.exe' });
    expect(html).toContain('never leaves this browser and is never run');
    expect(html).toContain('# Triage report: overlay.exe');
    expect(html).toContain('MIH{data_after_the_end}');
  });
  it('magic bytes finds the PNG inside overlay.exe', () => {
    const html = render('magic-bytes', { sample: 'overlay.exe' });
    expect(html).toContain('PNG');
  });
  it('hash lab shows the published SHA-256 of a sample', () => {
    expect(render('hash-lab', { sample: 'trainer01.exe' })).toContain(SAMPLES[0].sha256);
  });
  it('hex viewer accepts an offset config', () => {
    expect(render('hex-viewer', { sample: 'trainer01.exe', offset: '0x3C' })).toContain('e_lfanew');
  });
});
