import { COUNTS } from "../lib/content";
import { WIDGETS } from "../widgets";
import { LABS } from "../labs";
import { PageHead, useTitle } from "../ui/bits";

export function About() {
  useTitle("About");
  return (
    <div className="page page-narrow about prose">
      <PageHead title="About PREMA" lead="Practical Reverse Engineering and Malware Analysis: an interactive academy for 32-bit Windows programs, made by MIHx01." />

      <h2>What it is</h2>
      <ul>
        <li>{COUNTS.lessons} lessons in nine tracks, from bits and hex to a finished analysis report.</li>
        <li>Every lesson works at three levels: beginner, intermediate and advanced. Pick one in the header or show them all.</li>
        <li>{COUNTS.questions} quiz questions. Each option explains why it is right or wrong.</li>
        <li>{COUNTS.tools} tool guides, a glossary of {COUNTS.terms} terms, and quick references for instructions, APIs and the PE format.</li>
        <li>{Object.keys(WIDGETS).length} interactive tools and {Object.keys(LABS).length} labs in this build.</li>
      </ul>

      <h2>What is real and what is simulated</h2>
      <div className="table-wrap">
        <table className="table">
          <thead><tr><th scope="col">Part</th><th scope="col">How it works</th></tr></thead>
          <tbody>
            <tr><td>PE parsing, hashes, strings, entropy, file signatures</td><td>Real. The code reads real bytes in your browser, from the training samples or from a file you drop in. Nothing leaves your computer.</td></tr>
            <tr><td>Assembler and CPU</td><td>Real for the supported 32-bit subset. Instructions are encoded to the same bytes an assembler produces and executed step by step.</td></tr>
            <tr><td>C runner and memory view</td><td>An interpreter that models the stack and heap to show how C uses memory. It is a teaching model, not a real compiler.</td></tr>
            <tr><td>Debugger</td><td>A simulation of a debugger, with guided scenarios. It shows the real ideas: breakpoints, stepping, registers and the stack.</td></tr>
            <tr><td>Process, registry, file and network events</td><td>Synthetic. They are generated to look like what Procmon, Regshot and network tools show, and are always labelled as simulated.</td></tr>
            <tr><td>Training samples</td><td>Small harmless programs built by MIHx01 for PREMA. They do nothing dangerous.</td></tr>
          </tbody>
        </table>
      </div>

      <h2>Safety and ethics</h2>
      <ul>
        <li>PREMA is defensive. It explains how threats work so you can recognise, observe and detect them.</li>
        <li>It never gives working attack code, payloads or evasion code.</li>
        <li>Analyse real samples only in an isolated virtual machine with snapshots and no access to your own network.</li>
        <li>Only analyse files you are allowed to analyse.</li>
      </ul>

      <h2>Privacy</h2>
      <ul>
        <li>Your progress, notes, bookmarks and settings stay in this browser (local storage).</li>
        <li>There is no account, no tracking and no network request. Export your progress on the Progress page to keep a copy.</li>
      </ul>

      <h2>Works offline</h2>
      <p>PREMA is one HTML file with everything inside it: code, fonts and pictures. Open it from disk, with no server and no internet.</p>

      <h2>Keyboard shortcuts</h2>
      <div className="table-wrap">
        <table className="table">
          <thead><tr><th scope="col">Keys</th><th scope="col">Action</th></tr></thead>
          <tbody>
            <tr><td><span className="kbd">/</span> or <span className="kbd">Ctrl</span> <span className="kbd">K</span></td><td>Open search</td></tr>
            <tr><td><span className="kbd">Up</span> <span className="kbd">Down</span> <span className="kbd">Enter</span></td><td>Move through search results and open one</td></tr>
            <tr><td><span className="kbd">Esc</span></td><td>Close search, menus and popovers</td></tr>
            <tr><td><span className="kbd">[</span> and <span className="kbd">]</span></td><td>Previous and next lesson (on a lesson page)</td></tr>
            <tr><td><span className="kbd">Tab</span></td><td>Move between links and controls. The first Tab shows a link that skips to the content.</td></tr>
          </tbody>
        </table>
      </div>

    </div>
  );
}
