/** A tiny hash router: #/path/parts?query. Works from file:// because it never touches the real path. */
import { useSyncExternalStore } from "react";

export interface Route {
  path: string;
  parts: string[];
  query: URLSearchParams;
  raw: string;
}

export function parseHash(hash: string): Route {
  let h = hash.replace(/^#/, "");
  if (!h.startsWith("/")) h = "/" + h;
  const qi = h.indexOf("?");
  const pathPart = qi >= 0 ? h.slice(0, qi) : h;
  const query = new URLSearchParams(qi >= 0 ? h.slice(qi + 1) : "");
  const parts = pathPart.split("/").filter(Boolean).map((p) => {
    try { return decodeURIComponent(p); } catch { return p; }
  });
  return { path: "/" + parts.join("/"), parts, query, raw: h };
}

const getHash = () => (typeof window === "undefined" ? "" : window.location.hash);

function subscribe(fn: () => void) {
  window.addEventListener("hashchange", fn);
  return () => window.removeEventListener("hashchange", fn);
}

let serverHash = "#/";
/** For tests and server rendering. */
export function setServerHash(h: string) { serverHash = h; }

export function useHash(): string {
  return useSyncExternalStore(subscribe, getHash, () => serverHash);
}

export function useRoute(): Route {
  const h = useHash();
  return parseHash(h || "#/");
}

export function navigate(to: string, replace = false) {
  const target = to.startsWith("#") ? to : "#" + to;
  if (replace) {
    try { history.replaceState(history.state, "", target); window.dispatchEvent(new HashChangeEvent("hashchange")); return; }
    catch { /* fall through */ }
  }
  window.location.hash = target.slice(1);
}

/** Saves the scroll position into the current history entry, so Back can restore it. */
export function saveScroll() {
  try { history.replaceState({ ...(history.state ?? {}), mihScroll: window.scrollY }, ""); } catch { /* file:// can refuse */ }
}

export function savedScroll(): number | null {
  try {
    const v = history.state?.mihScroll;
    return typeof v === "number" ? v : null;
  } catch { return null; }
}
