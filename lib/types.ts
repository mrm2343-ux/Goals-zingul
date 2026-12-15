export type Freq = "once" | "daily" | "weekly" | "monthly";

export type Goal = {
  id: string;
  name: string;
  why: string;
  /** YYYY-MM-DD or "" */
  target: string;
  area: string;
  color: string;
  status: "active" | "achieved";
  achievedOn?: string;
  created: string;
};

export type Action = {
  id: string;
  goalId: string;
  name: string;
  freq: Freq;
  /** One-off: the day it is due. Recurring: the first day. YYYY-MM-DD */
  date: string;
  /** HH:MM or "" */
  time: string;
  /** Repeat every N days, weeks or months (1 to 12). */
  every: number;
  /** Weekly only: 0 = Monday … 6 = Sunday. */
  days: number[];
  /** Last possible day, YYYY-MM-DD or "". */
  end: string;
  notes: string;
  /** Day (YYYY-MM-DD) -> when it was ticked (ISO time). */
  done: Record<string, string>;
  /** Day (YYYY-MM-DD) -> when it was marked skipped (ISO time). A day is never both done and skipped. */
  skipped: Record<string, string>;
  created: string;
};

/** Per-person settings, saved with their goals. */
export type Prefs = {
  /** Goals left off the dashboard. New goals show up there until hidden. */
  dashHidden: string[];
};

export type Data = { goals: Goal[]; actions: Action[]; prefs: Prefs };

export type Mark = "done" | "skipped" | null;

export type Me = { email: string; name: string; role: "admin" | "member"; portal: string | null; logout: string | null };

export type Op =
  | { t: "putGoal"; goal: Goal }
  | { t: "delGoal"; id: string }
  | { t: "putAction"; action: Action }
  | { t: "delAction"; id: string }
  /** Kept so pages open before the skip button still save: on = completed, off = cleared. */
  | { t: "tick"; id: string; date: string; on: boolean }
  | { t: "mark"; id: string; date: string; state: Mark }
  | { t: "setDash"; hidden: string[] };

export const emptyPrefs = (): Prefs => ({ dashHidden: [] });
export const emptyData = (): Data => ({ goals: [], actions: [], prefs: emptyPrefs() });

export const AREAS = ["Personal", "Health", "Family", "Business", "Money", "Learning"];
/** ZINGUL identity colours and their 60% tints (brand guidelines v1.0). */
export const COLORS = ["#368EB3", "#B70042", "#335260", "#878379", "#d4668e", "#86bbd1"];
