import type { ComponentType } from "react";

/** Props every embeddable widget receives. `config` comes from `::widget[id]{key=value, key2=value}` in lessons. */
export interface WidgetProps {
  config?: Record<string, string>;
  /** true when the widget is shown on its own full-width page instead of inside a lesson */
  standalone?: boolean;
}

export interface WidgetEntry {
  id: string;
  title: string;
  /** one plain sentence shown on cards and search results */
  description: string;
  /** track the widget belongs to (foundations, memory, static, dynamic, assembly, debugging, ...) */
  track: string;
  /** keywords for search */
  keywords?: string[];
  /** needs the full content width when embedded in a lesson */
  wide?: boolean;
  component: ComponentType<WidgetProps>;
}

/** Runnable code blocks inside lessons: ```asm-run and ```c-run */
export interface CodeRunProps {
  code: string;
  /** optional title from the fence info string, e.g. ```asm-run title="Trace" */
  title?: string;
}
