/** Small browser stubs that jsdom lacks. Imported by DOM tests. */
export function installDomStubs() {
  const w = window as unknown as Record<string, unknown>;
  if (!w.matchMedia) w.matchMedia = (q: string) => ({ matches: false, media: q, onchange: null, addListener() {}, removeListener() {}, addEventListener() {}, removeEventListener() {}, dispatchEvent: () => false });
  if (!w.IntersectionObserver) w.IntersectionObserver = class { observe() {} unobserve() {} disconnect() {} takeRecords() { return []; } };
  if (!w.ResizeObserver) w.ResizeObserver = class { observe() {} unobserve() {} disconnect() {} };
  window.scrollTo = (() => {}) as typeof window.scrollTo;
  Element.prototype.scrollIntoView = function () {};
  (globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;
  if (!HTMLCanvasElement.prototype.getContext || true) HTMLCanvasElement.prototype.getContext = (() => null) as never;
}
