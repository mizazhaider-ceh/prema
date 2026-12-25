import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { navigate, savedScroll, useRoute } from "./router";
import { resolve } from "./routes";
import { Header } from "./Header";
import { Sidebar } from "./Sidebar";
import { nextLesson, prevLesson } from "../lib/content";
import { progressStore, useProgress } from "../lib/progress";

const progressStoreTheme = () => progressStore.get().settings.theme;
import { SearchDialog } from "../ui/SearchDialog";
import { ErrorBoundary } from "../ui/ErrorBoundary";
import { Icon, Mark } from "../ui/Icon";
import { scrollToAnchor } from "../ui/Markdown";

const useIsoLayoutEffect = typeof window === "undefined" ? useEffect : useLayoutEffect;

function isTyping(el: EventTarget | null): boolean {
  if (!(el instanceof HTMLElement)) return false;
  const tag = el.tagName;
  return tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || el.isContentEditable;
}

/** Saves the scroll position into the history entry while the page scrolls, so Back can restore it. */
function useScrollMemory() {
  useEffect(() => {
    try { if ("scrollRestoration" in history) history.scrollRestoration = "manual"; } catch { /* ignore */ }
    let t: number | undefined;
    const onScroll = () => {
      if (t !== undefined) return;
      t = window.setTimeout(() => {
        t = undefined;
        try { history.replaceState({ ...(history.state ?? {}), mihScroll: window.scrollY }, ""); } catch { /* file:// may refuse */ }
      }, 250);
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => { window.removeEventListener("scroll", onScroll); window.clearTimeout(t); };
  }, []);
}

export function App() {
  const route = useRoute();
  const [state] = useProgress();
  const [searchOpen, setSearchOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [sideOpen, setSideOpen] = useState(false);
  const page = resolve(route);
  const first = useRef(true);
  useScrollMemory();

  // theme
  useIsoLayoutEffect(() => {
    document.documentElement.dataset.theme = state.settings.theme;
    document.querySelector('meta[name="color-scheme"]')?.setAttribute("content", state.settings.theme === "light" ? "light dark" : "dark light");
  }, [state.settings.theme]);

  // print on light paper whatever the screen theme
  useEffect(() => {
    let opened: HTMLDetailsElement[] = [];
    const before = () => {
      document.documentElement.dataset.theme = "light";
      // closed deep dives and text versions print too
      opened = [...document.querySelectorAll<HTMLDetailsElement>("#main details:not([open])")];
      opened.forEach((d) => (d.open = true));
    };
    const after = () => {
      document.documentElement.dataset.theme = progressStoreTheme();
      opened.forEach((d) => (d.open = false));
      opened = [];
    };
    window.addEventListener("beforeprint", before);
    window.addEventListener("afterprint", after);
    return () => { window.removeEventListener("beforeprint", before); window.removeEventListener("afterprint", after); };
  }, []);

  // route change: close drawers, restore or reset scroll, move focus to the page title
  useIsoLayoutEffect(() => {
    setMenuOpen(false);
    setSideOpen(false);
    const at = route.query.get("at");
    const y = savedScroll();
    const isFirst = first.current;
    first.current = false;
    if (y !== null && !isFirst) window.scrollTo(0, y);
    else if (at) window.setTimeout(() => scrollToAnchor(at), 40);
    else if (!isFirst) window.scrollTo(0, 0);
    if (!isFirst) {
      const h1 = document.querySelector<HTMLElement>("#main h1");
      if (h1) { if (!h1.hasAttribute("tabindex")) h1.setAttribute("tabindex", "-1"); h1.focus({ preventScroll: true }); }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [page.key]);

  // global keys
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") { e.preventDefault(); setSearchOpen((o) => !o); return; }
      if (e.altKey || e.ctrlKey || e.metaKey || isTyping(e.target) || searchOpen) return;
      if (e.key === "/") { e.preventDefault(); setSearchOpen(true); }
      else if (route.parts[0] === "lesson" && route.parts[1] && (e.key === "[" || e.key === "]")) {
        const to = e.key === "[" ? prevLesson(route.parts[1]) : nextLesson(route.parts[1]);
        if (to) navigate(`/lesson/${to.id}`);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [route, searchOpen]);

  useEffect(() => {
    if (!menuOpen) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") setMenuOpen(false); };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [menuOpen]);

  const closeSide = useCallback(() => setSideOpen(false), []);
  const skip = (e: React.MouseEvent) => {
    e.preventDefault();
    const m = document.getElementById("main");
    m?.focus();
    m?.scrollIntoView();
  };

  return (
    <div className={"app" + (page.sidebar ? " has-sidebar" : "")}>
      <a href="#main" className="skip-link" onClick={skip}>Skip to content</a>
      <Header route={route} onSearch={() => setSearchOpen(true)} menuOpen={menuOpen} onMenu={() => setMenuOpen((o) => !o)} />
      {menuOpen ? <div className="drawer-scrim nav-scrim" onClick={() => setMenuOpen(false)} aria-hidden="true" /> : null}
      <div className="shell">
        {page.sidebar ? <Sidebar lessonId={page.sidebar.lessonId} trackId={page.sidebar.trackId} open={sideOpen} onClose={closeSide} /> : null}
        <main id="main" className={"main" + (page.wide ? " is-wide" : "")} tabIndex={-1}>
          {page.sidebar ? (
            <button type="button" className="btn btn-sm side-toggle no-print" onClick={() => setSideOpen(true)} aria-expanded={sideOpen}>
              <Icon name="list" size={15} /> Curriculum
            </button>
          ) : null}
          <ErrorBoundary label="This page" resetKey={page.key}>
            {page.element}
          </ErrorBoundary>
        </main>
      </div>
      <footer className="site-footer no-print">
        <div className="site-footer-inner">
          <span className="footer-brand"><Mark size={20} /> PREMA <span className="footer-maker">by MIHx01</span></span>
          <nav aria-label="Footer">
            <a href="#/about">About</a>
            <a href="#/tools">Tool guides</a>
            <a href="#/reference">Reference</a>
            <a href="#/progress">Progress</a>
          </nav>
          <span className="muted">Runs offline. Your progress stays in this browser.</span>
        </div>
      </footer>
      <SearchDialog open={searchOpen} onClose={() => setSearchOpen(false)} />
    </div>
  );
}
