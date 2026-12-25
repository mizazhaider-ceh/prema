import { Icon, Wordmark } from "../ui/Icon";
import { ProgressRing } from "../ui/bits";
import { LevelSwitch } from "../ui/LevelSwitch";
import { overallCompletion, setTheme, useProgress } from "../lib/progress";
import type { Route } from "./router";
import { LESSON_BY_ID } from "../lib/content";

/** The track a route is about: a track page, or the track of a lesson page. */
function routeTrack(r: Route): string | undefined {
  if (r.parts[0] === "track") return r.parts[1];
  if (r.parts[0] === "lesson") return LESSON_BY_ID[r.parts[1] ?? ""]?.track;
  return undefined;
}
const onTrack = (...ids: string[]) => (r: Route) => { const t = routeTrack(r); return !!t && ids.includes(t); };

export const NAV: { label: string; href: string; match: (r: Route) => boolean }[] = [
  { label: "Learn", href: "#/learn", match: (r) => r.parts[0] === "learn" || onTrack("foundations", "memory", "windows", "malware")(r) },
  { label: "Static", href: "#/track/static", match: onTrack("static", "advanced-static") },
  { label: "Dynamic", href: "#/track/dynamic", match: onTrack("dynamic") },
  { label: "Assembly", href: "#/track/assembly", match: onTrack("assembly") },
  { label: "Debugging", href: "#/track/debugging", match: onTrack("debugging") },
  { label: "Workbench", href: "#/workbench", match: (r) => r.parts[0] === "workbench" },
  { label: "Labs", href: "#/labs", match: (r) => r.parts[0] === "labs" },
  { label: "Practice", href: "#/practice", match: (r) => r.parts[0] === "practice" },
  { label: "Reference", href: "#/reference", match: (r) => r.parts[0] === "reference" || r.parts[0] === "api" || r.parts[0] === "instruction" },
];

export function ThemeToggle() {
  const [state, update] = useProgress();
  const dark = state.settings.theme === "dark";
  return (
    <button
      type="button"
      className="btn btn-ghost btn-icon"
      onClick={() => update((s) => setTheme(s, dark ? "light" : "dark"))}
      aria-label={dark ? "Switch to the light theme" : "Switch to the dark theme"}
      title={dark ? "Light theme" : "Dark theme"}
    >
      <Icon name={dark ? "sun" : "moon"} />
    </button>
  );
}

export function Header({ route, onSearch, menuOpen, onMenu }: { route: Route; onSearch: () => void; menuOpen: boolean; onMenu: () => void }) {
  const [state] = useProgress();
  const all = overallCompletion(state);
  return (
    <header className="site-header">
      <div className="site-header-inner">
        <button type="button" className="btn btn-ghost btn-icon menu-btn" onClick={onMenu} aria-expanded={menuOpen} aria-controls="site-nav" aria-label={menuOpen ? "Close the menu" : "Open the menu"}>
          <Icon name={menuOpen ? "close" : "menu"} />
        </button>
        <a href="#/" className="brand" aria-label="PREMA by MIHx01, home">
          <Wordmark />
        </a>
        <nav id="site-nav" className={"site-nav" + (menuOpen ? " is-open" : "")} aria-label="Main">
          <ul>
            {NAV.map((n) => {
              const cur = n.match(route);
              return (
                <li key={n.href}>
                  <a href={n.href} className={"nav-link" + (cur ? " is-current" : "")} aria-current={cur ? "page" : undefined}>{n.label}</a>
                </li>
              );
            })}
          </ul>
          <div className="site-nav-extra">
            <LevelSwitch label="Reading level for lessons" />
            <a href="#/about" className="nav-link">About PREMA</a>
          </div>
        </nav>
        <div className="header-tools">
          <button type="button" className="search-btn" onClick={onSearch} aria-label="Search (Ctrl K)">
            <Icon name="search" size={16} />
            <span className="search-btn-text">Search</span>
            <span className="kbd search-btn-kbd" aria-hidden="true">Ctrl K</span>
          </button>
          <div className="header-level"><LevelSwitch compact label="Reading level for lessons" /></div>
          <ThemeToggle />
          <a href="#/progress" className="header-progress" aria-label={`Your progress: ${all.done} of ${all.total} lessons complete`} title="Your progress">
            <ProgressRing percent={all.percent} size={30} label={`${all.percent}% of lessons complete`} />
            <span className="header-progress-num tnum" aria-hidden="true">{all.percent}%</span>
          </a>
        </div>
      </div>
    </header>
  );
}
