// Visual harness for the dynamic widgets (not part of the app build).
import { createRoot } from "react-dom/client";
import "../../../src/styles/tokens.css";
import "../../../src/styles/components.css";
import { DYNAMIC_WIDGETS } from "../../../src/widgets/dynamic";

const params = new URLSearchParams(location.search);
const id = params.get("w") ?? "procmon";
if (params.get("theme")) document.documentElement.dataset.theme = params.get("theme")!;
const W = DYNAMIC_WIDGETS[id].component;
document.body.style.cssText = "margin:0;background:var(--bg);color:var(--text);font-family:var(--font-sans);padding:24px";
createRoot(document.getElementById("root")!).render(<div style={{ maxWidth: 1180, margin: "0 auto" }}><W config={{ scenario: params.get("s") ?? "notes-sync" }} /></div>);
