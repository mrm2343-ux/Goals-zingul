import { isDay } from "./dates";
import { AREAS, emptyPrefs, type Action, type Data, type Freq, type Goal, type Mark, type Op, type Prefs } from "./types";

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
  const days = (v: unknown) => {
    const out: Record<string, string> = {};
    if (v && typeof v === "object") for (const [d, at] of Object.entries(v).slice(-1500)) if (isDay(d)) out[d] = iso(at);
    return out;
  };
  const done = days(a.done), skipped = days(a.skipped);
  for (const d of Object.keys(done)) delete skipped[d];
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
    skipped,
    created: iso(a.created),
  };
}

export function cleanPrefs(p: unknown, goals: Goal[]): Prefs {
  const r = (p ?? {}) as Partial<Prefs>;
  const ids = new Set(goals.map((g) => g.id));
  return { dashHidden: Array.isArray(r.dashHidden) ? [...new Set(r.dashHidden.filter((x) => typeof x === "string" && ids.has(x)))] : [] };
}

/** Sets one day of an action to completed, skipped or neither. */
function markDay(a: Action, date: string, state: Mark): Action {
  const done = { ...a.done }, skipped = { ...(a.skipped ?? {}) };
  delete done[date];
  delete skipped[date];
  if (state === "done") done[date] = a.done[date] || new Date().toISOString();
  if (state === "skipped") skipped[date] = a.skipped?.[date] || new Date().toISOString();
  return { ...a, done, skipped };
}

/** Pure reducer used by both the page (instant feedback) and the server (the record of truth). */
export function applyOps(data: Data, ops: Op[]): Data {
  const prefs0 = data.prefs ?? emptyPrefs();
  let goals = data.goals, actions = data.actions, prefs = prefs0;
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
      if (prefs.dashHidden.includes(op.id)) prefs = { ...prefs, dashHidden: prefs.dashHidden.filter((x) => x !== op.id) };
    } else if (op.t === "putAction") {
      const old = actions.find((x) => x.id === op.action?.id);
      // Days are marked with "mark", so a stale copy of the action never undoes one made on another device.
      const a = cleanAction({ ...op.action, done: old ? old.done : op.action?.done, skipped: old ? old.skipped : op.action?.skipped });
      if (!a || !goals.some((g) => g.id === a.goalId)) continue;
      if (!old && actions.length >= MAX_ACTIONS) continue;
      actions = old ? actions.map((x) => (x.id === a.id ? a : x)) : [...actions, a];
    } else if (op.t === "delAction") {
      actions = actions.filter((x) => x.id !== op.id);
    } else if (op.t === "tick" || op.t === "mark") {
      if (!isDay(op.date)) continue;
      const state: Mark = op.t === "tick" ? (op.on ? "done" : null) : op.state === "done" || op.state === "skipped" ? op.state : null;
      actions = actions.map((x) => (x.id === op.id ? markDay(x, op.date, state) : x));
    } else if (op.t === "setDash") {
      prefs = cleanPrefs({ dashHidden: op.hidden }, goals);
    }
  }
  return goals === data.goals && actions === data.actions && prefs === prefs0 ? data : { goals, actions, prefs };
}

export function normaliseData(raw: unknown): Data {
  const r = (raw ?? {}) as Partial<Data>;
  const goals = (Array.isArray(r.goals) ? r.goals : []).map(cleanGoal).filter((g): g is Goal => !!g);
  const actions = (Array.isArray(r.actions) ? r.actions : []).map(cleanAction).filter((a): a is Action => !!a);
  return { goals, actions, prefs: cleanPrefs(r.prefs, goals) };
}

export function parseOps(raw: unknown): Op[] | null {
  if (!Array.isArray(raw) || raw.length > 200) return null;
  const ok = raw.every((o) => o && typeof o === "object" && ["putGoal", "delGoal", "putAction", "delAction", "tick", "mark", "setDash"].includes((o as Op).t));
  return ok ? (raw as Op[]) : null;
}
