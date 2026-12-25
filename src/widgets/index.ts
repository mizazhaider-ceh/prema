import { CPU_WIDGETS, AsmRun, CRun } from "./cpu";
import { STATIC_WIDGETS } from "./static";
import { DYNAMIC_WIDGETS } from "./dynamic";
import type { WidgetEntry } from "./types";
export type { WidgetEntry, WidgetProps, CodeRunProps } from "./types";
export const WIDGETS: Record<string, WidgetEntry> = { ...STATIC_WIDGETS, ...CPU_WIDGETS, ...DYNAMIC_WIDGETS };
export { AsmRun, CRun };
