import React from "react";
import { createRoot } from "react-dom/client";
import "./styles/tokens.css";
import "./styles/components.css";
import "./styles/app.css";
import "./styles/showcase.css";
import { App } from "./app/App";

// apply the saved theme before the first paint
try {
  const raw = localStorage.getItem("mihx01.progress");
  const theme = raw ? JSON.parse(raw)?.settings?.theme : null;
  if (theme === "light" || theme === "dark") document.documentElement.dataset.theme = theme;
} catch { /* ignore */ }

if (!window.location.hash) {
  try { history.replaceState(null, "", "#/"); } catch { /* ignore */ }
}

createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);
