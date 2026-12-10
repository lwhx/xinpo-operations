import type { Cycle, Note, Phone } from "./workspace"
export type TaskKind = "publish" | "produce" | "review" | "waiting" | "done" | "disabled"
export type DailyTask = {
  phone: Phone; cycle: Cycle; kind: TaskKind; label: string;
  ready: Note[]; preparing: Note[]; review: Note[]; supplement: Note[];
  publishedToday: number; elapsed: number | null;
}
export function buildDailyTasks(phones: Phone[], notes: Note[], cycles: Cycle[], today: string): DailyTask[]
