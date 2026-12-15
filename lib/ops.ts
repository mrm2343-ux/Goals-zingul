import { isDay } from "./dates";
import { AREAS, type Action, type Data, type Freq, type Goal, type Op } from "./types";

const MAX_GOALS = 300;
const MAX_ACTIONS = 2000;

const str = (v: unknown, max: number) => (typeof v === "string" ? v.trim().slice(0, max) : "");
const id = (v: unknown) => (typeof v === "string" && /^[\w-]{4,40}$/.test(v) ? v : null);
const color = (v: unknown) => (typeof v === "string" && /^#[0-9a-fA-F]{6}$/.test(v) ? v : "#368EB3");
const iso = (v: unknown) => (typeof v === "string" && v.length <= 40 && !Number.isNaN(Date.parse(v)) ? v : new Date().toISOString());

export function cleanGoal(g: Partial<Goal>): Goal | null {
  const gid = id(g.id), name = str(g.name, 120);
  if (!gid || !name) return null;
  return {
    id: gid,
    name,
    why: str(g.why, 400),
    target: isDay(g.target) ? g.target : "",
    area: AREAS.includes(g.area as string) ? (g.area as string) : "Personal",
    color: color(g.color),
    status: g.status === "achieved" ? "achieved" : "active",
    ...(g.status === "achieved" && isDay(g.achievedOn) ? { achievedOn: g.achievedOn } : {}),
    created: iso(g.created),
  };
}

export function cleanAction(a: Partial<Action>): Action | null {
  const aid = id(a.id), goalId = id(a.goalId), name = str(a.name, 140);
  if (!aid || !goalId || !name || !isDay(a.date)) return null;
  const freq: Freq = (["once", "daily", "weekly", "monthly"] as const).includes(a.freq as Freq) ? (a.freq as Freq) : "once";
  const done: Record<string, string> = {};
  if (a.done && typeof a.done === "object") {
    for (const [d, at] of Object.entries(a.done).slice(-1500)) if (isDay(d)) done[d] = iso(at);
  }
  return {
    id: aid,
    goalId,
    name,
    freq,
    date: a.date,
    time: typeof a.time === "string" && /^\d{2}:\d{2}$/.test(a.time) ? a.time : "",
    every: freq === "once" ? 1 : Math.max(1, Math.min(12, Math.round(Number(a.every) || 1))),
    days: freq === "weekly" && Array.isArray(a.days) ? [...new Set(a.days.filter((n) => Number.isInteger(n) && n >= 0 && n <= 6))].sort() : [],
    end: freq !== "once" && isDay(a.end) ? a.end : "",
    notes: str(a.notes, 400),
    done,
    created: iso(a.created),
  };
}

/** Pure reducer used by both the page (instant feedback) and the server (the record of truth). */
export function applyOps(data: Data, ops: Op[]): Data {
  let goals = data.goals, actions = data.actions;
  for (const op of ops) {
    if (op.t === "putGoal") {
      const g = cleanGoal(op.goal);
      if (!g) continue;
      const i = goals.findIndex((x) => x.id === g.id);
      if (i < 0 && goals.length >= MAX_GOALS) continue;
      goals = i < 0 ? [...goals, g] : goals.map((x) => (x.id === g.id ? g : x));
    } else if (op.t === "delGoal") {
      goals = goals.filter((x) => x.id !== op.id);
      actions = actions.filter((x) => x.goalId !== op.id);
    } else if (op.t === "putAction") {
      const old = actions.find((x) => x.id === op.action?.id);
      // Ticks are changed with "tick", so a stale copy of the action never undoes one made on another device.
      const a = cleanAction({ ...op.action, done: old ? old.done : op.action?.done });
      if (!a || !goals.some((g) => g.id === a.goalId)) continue;
      if (!old && actions.length >= MAX_ACTIONS) continue;
      actions = old ? actions.map((x) => (x.id === a.id ? a : x)) : [...actions, a];
    } else if (op.t === "delAction") {
      actions = actions.filter((x) => x.id !== op.id);
    } else if (op.t === "tick") {
      if (!isDay(op.date)) continue;
      actions = actions.map((x) => {
        if (x.id !== op.id) return x;
        const done = { ...x.done };
        if (op.on) done[op.date] = done[op.date] || new Date().toISOString();
        else delete done[op.date];
        return { ...x, done };
      });
    }
  }
  return goals === data.goals && actions === data.actions ? data : { goals, actions };
}

export function normaliseData(raw: unknown): Data {
  const r = (raw ?? {}) as Partial<Data>;
  const goals = (Array.isArray(r.goals) ? r.goals : []).map(cleanGoal).filter((g): g is Goal => !!g);
  const actions = (Array.isArray(r.actions) ? r.actions : []).map(cleanAction).filter((a): a is Action => !!a);
  return { goals, actions };
}

export function parseOps(raw: unknown): Op[] | null {
  if (!Array.isArray(raw) || raw.length > 200) return null;
  const ok = raw.every((o) => o && typeof o === "object" && ["putGoal", "delGoal", "putAction", "delAction", "tick"].includes((o as Op).t));
  return ok ? (raw as Op[]) : null;
}
