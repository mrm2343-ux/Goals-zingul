import type { Action } from "./types";

/** All dates are local calendar days written as YYYY-MM-DD. */
export const ymd = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
export const parseDay = (s: string) => {
  const [y, m, d] = s.split("-").map(Number);
  return new Date(y, m - 1, d);
};
export const addDays = (s: string, n: number) => {
  const d = parseDay(s);
  d.setDate(d.getDate() + n);
  return ymd(d);
};
export const daysBetween = (a: string, b: string) => Math.round((parseDay(b).getTime() - parseDay(a).getTime()) / 864e5);
/** 0 = Monday … 6 = Sunday */
export const weekday = (s: string) => (parseDay(s).getDay() + 6) % 7;
export const today = () => ymd(new Date());
export const isDay = (s: unknown): s is string => typeof s === "string" && /^\d{4}-\d{2}-\d{2}$/.test(s);

export const DAY_NAMES = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

export function occurs(a: Action, d: string): boolean {
  if (a.freq === "once") return a.date === d;
  if (d < a.date || (a.end && d > a.end)) return false;
  const n = Math.max(1, a.every || 1);
  if (a.freq === "daily") return daysBetween(a.date, d) % n === 0;
  if (a.freq === "weekly") {
    const days = a.days.length ? a.days : [weekday(a.date)];
    if (!days.includes(weekday(d))) return false;
    const week = Math.floor((daysBetween(a.date, d) + weekday(a.date)) / 7);
    return week % n === 0;
  }
  if (a.freq === "monthly") {
    const s = parseDay(a.date), x = parseDay(d);
    const months = (x.getFullYear() - s.getFullYear()) * 12 + x.getMonth() - s.getMonth();
    if (months % n) return false;
    const last = new Date(x.getFullYear(), x.getMonth() + 1, 0).getDate();
    return x.getDate() === Math.min(s.getDate(), last);
  }
  return false;
}

export const isDone = (a: Action, d: string) => Boolean(a.done[d]);
export const isSkipped = (a: Action, d: string) => Boolean(a.skipped?.[d]);
/** Completed or skipped: the person has dealt with that day. */
export const isHandled = (a: Action, d: string) => isDone(a, d) || isSkipped(a, d);

const ordinal = (n: number) => {
  const s = ["th", "st", "nd", "rd"], v = n % 100;
  return n + (s[(v - 20) % 10] || s[v] || s[0]);
};

export function recurText(a: Action): string {
  const n = a.every > 1 ? a.every : 0;
  if (a.freq === "once") return "One-off";
  if (a.freq === "daily") return n ? `Every ${n} days` : "Daily";
  if (a.freq === "weekly") {
    const ds = (a.days.length ? a.days : [weekday(a.date)]).slice().sort().map((i) => DAY_NAMES[i]).join(", ");
    return `${n ? `Every ${n} weeks` : "Weekly"} on ${ds}`;
  }
  return `${n ? `Every ${n} months` : "Monthly"} on the ${ordinal(parseDay(a.date).getDate())}`;
}

export function nextDue(a: Action): string | null {
  const t = today();
  if (a.freq === "once") return isHandled(a, a.date) ? null : a.date;
  for (let i = 0; i < 400; i++) {
    const d = addDays(t, i);
    if (a.end && d > a.end) return null;
    if (occurs(a, d) && !isHandled(a, d)) return d;
  }
  return null;
}

/** Recurring actions: how many scheduled days in a row, back from today, were done. */
export function streak(a: Action): number {
  if (a.freq === "once") return 0;
  let s = 0, d = today();
  if (occurs(a, d) && !isHandled(a, d)) d = addDays(d, -1);
  for (let i = 0; i < 730 && d >= a.date; i++, d = addDays(d, -1)) {
    if (!occurs(a, d)) continue;
    if (isDone(a, d)) s++;
    else break;
  }
  return s;
}

export function niceDay(s: string): string {
  const t = today();
  if (s === t) return "Today";
  if (s === addDays(t, 1)) return "Tomorrow";
  if (s === addDays(t, -1)) return "Yesterday";
  return parseDay(s).toLocaleDateString(undefined, { weekday: "short", day: "numeric", month: "short" });
}
export const longDay = (s: string) => parseDay(s).toLocaleDateString(undefined, { weekday: "long", day: "numeric", month: "long" });
