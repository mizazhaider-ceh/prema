/** Maps a route to its page and the layout around it. */
import type { ReactNode } from "react";
import type { Route } from "./router";
import { LESSON_BY_ID } from "../lib/content";
import { Home } from "../pages/Home";
import { Learn } from "../pages/Learn";
import { TrackPage } from "../pages/Track";
import { LessonPage } from "../pages/Lesson";
import { ToolPage, ToolsIndex } from "../pages/Tools";
import { WorkbenchIndex, WorkbenchTool } from "../pages/Workbench";
import { LabPage, LabsIndex } from "../pages/Labs";
import { Practice } from "../pages/Practice";
import { Reference } from "../pages/Reference";
import { ProgressPage } from "../pages/ProgressPage";
import { SearchPage } from "../pages/SearchPage";
import { About } from "../pages/About";
import { NotFound } from "../pages/NotFound";
import { ApiPage, ConceptPage, InstructionPage } from "../pages/Knowledge";

export interface Resolved {
  element: ReactNode;
  /** page key, used for focus and scroll handling */
  key: string;
  sidebar?: { lessonId?: string; trackId?: string };
  wide?: boolean;
}

export function resolve(route: Route): Resolved {
  const [a, b] = route.parts;
  const key = route.path;
  switch (a) {
    case undefined: return { key, element: <Home /> };
    case "learn": return { key, element: <Learn /> };
    case "track": return b ? { key, element: <TrackPage id={b} />, sidebar: { trackId: b } } : { key, element: <Learn /> };
    case "lesson":
      if (!b) return { key, element: <Learn /> };
      return { key, element: <LessonPage id={b} at={route.query.get("at")} />, sidebar: { lessonId: b, trackId: LESSON_BY_ID[b]?.track }, wide: true };
    case "tools": return b ? { key, element: <ToolPage id={b} />, wide: true } : { key, element: <ToolsIndex /> };
    case "workbench": return b ? { key, element: <WorkbenchTool id={b} />, wide: true } : { key, element: <WorkbenchIndex /> };
    case "labs": return b ? { key, element: <LabPage id={b} />, wide: true } : { key, element: <LabsIndex /> };
    case "practice": return { key, element: <Practice route={route} /> };
    case "reference": return { key, element: <Reference route={route} /> };
    case "progress": return { key, element: <ProgressPage /> };
    case "search": return { key: key + "?" + route.query.toString(), element: <SearchPage route={route} /> };
    case "about": return { key, element: <About /> };
    case "concept": return b ? { key, element: <ConceptPage id={b} /> } : { key, element: <Reference route={route} /> };
    case "api": return b ? { key, element: <ApiPage name={b} /> } : { key, element: <Reference route={route} /> };
    case "instruction": return b ? { key, element: <InstructionPage mnemonic={b} /> } : { key, element: <Reference route={route} /> };
    default: return { key, element: <NotFound /> };
  }
}

/** Every static route, for tests and link checks. */
export const STATIC_ROUTES = ["#/", "#/learn", "#/tools", "#/workbench", "#/labs", "#/practice", "#/reference", "#/progress", "#/search?q=eax", "#/about", "#/nope"];
