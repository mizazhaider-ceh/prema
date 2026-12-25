import type { ComponentType } from "react";
export interface DiagramEntry {
  id: string;
  title: string;
  /** full text alternative: what the diagram shows, for screen readers and search */
  alt: string;
  /** short caption shown under the diagram */
  caption?: string;
  /** concept ids it illustrates */
  concepts?: string[];
  interactive?: boolean;
  component: ComponentType<{ compact?: boolean }>;
}
