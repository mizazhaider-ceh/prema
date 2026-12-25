import type { ComponentType } from "react";
export interface LabEntry {
  id: string;
  title: string;
  level: "beginner" | "intermediate" | "advanced";
  track: string;
  minutes: number;
  summary: string;
  lessons: string[];
  concepts: string[];
  /** the lab page; it calls onComplete when the learner passes validation */
  component: ComponentType<{ onComplete: (score?: number) => void; completed: boolean }>;
}
