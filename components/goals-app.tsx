"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  DAY_NAMES, addDays, isDone, isHandled, isSkipped, longDay, nextDue, niceDay, occurs, recurText, streak, today, weekday,
} from "@/lib/dates";
import { applyOps } from "@/lib/ops";
import { AREAS, COLORS, emptyData, type Action, type Data, type Freq, type Goal, type Me, type Op } from "@/lib/types";
import Dashboard from "./dashboard";
import { BugReportButton } from "./bug-report-button";

const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
const nowIso = () => new Date().toISOString();
const plural = (n: number, w: string) => `${n} ${w}${n === 1 ? "" : "s"}`;

const TABS = ["today", "upcoming", "goals", "dashboard"] as const;
type Route = { view: (typeof TABS)[number] } | { view: "goal"; id: string };
const readRoute = (): Route => {
  const h = typeof location === "undefined" ? "" : location.hash.slice(1);
  if (h.startsWith("goal-")) return { view: "goal", id: h.slice(5) };
  return { view: (TABS as readonly string[]).includes(h) ? (h as (typeof TABS)[number]) : "today" };
};
const go = (hash: string) => { location.hash = hash; };

/* ---------- data sync ---------- */

function useGoalsData() {
  const [data, setData] = useState<Data>(emptyData);
  const [me, setMe] = useState<Me | null>(null);
  const [status, setStatus] = useState<"loading" | "ready" | "error" | "no-access">("loading");
  const [saving, setSaving] = useState(false);
  const queue = useRef<Op[]>([]);
  const busy = useRef(false);

  const handleAuth = (res: Response) => {
    if (res.status === 401) { location.reload(); return true; } // the page load sends them through the portal
    if (res.status === 403) { setStatus("no-access"); return true; }
    return false;
  };

  const load = useCallback(async () => {
    if (busy.current || queue.current.length) return;
    try {
      const res = await fetch("/api/state", { cache: "no-store" });
      if (handleAuth(res)) return;
      if (!res.ok) throw new Error();
      const body = await res.json();
      if (busy.current || queue.current.length) return;
      setMe(body.me);
      setData(body.data);
      setStatus("ready");
    } catch {
      setStatus((s) => (s === "loading" ? "error" : s));
    }
  }, []);

  const flush = useCallback(async () => {
    if (busy.current || !queue.current.length) return;
    busy.current = true;
    setSaving(true);
    const ops = queue.current.splice(0);
    try {
      const res = await fetch("/api/ops", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(ops) });
      if (handleAuth(res)) return;
      if (!res.ok) throw new Error();
      const body = await res.json();
      // Re-apply anything queued meanwhile on top of the saved copy.
      setData(applyOps(body.data, queue.current));
    } catch {
      queue.current.unshift(...ops);
      setTimeout(() => void flush(), 4000);
    } finally {
      busy.current = false;
      setSaving(queue.current.length > 0);
      if (queue.current.length) void flush();
    }
  }, []);

  const dispatch = useCallback((...ops: Op[]) => {
    setData((d) => applyOps(d, ops));
    queue.current.push(...ops);
    void flush();
  }, [flush]);

  useEffect(() => {
    void load();
    const onFocus = () => { if (document.visibilityState === "visible") void load(); };
    document.addEventListener("visibilitychange", onFocus);
    const t = setInterval(onFocus, 30_000);
    return () => { document.removeEventListener("visibilitychange", onFocus); clearInterval(t); };
  }, [load]);

  return { data, me, status, saving, dispatch };
}

/* ---------- icons ---------- */

const Tick = () => (
  <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true"><path d="M3 8.5l3 3 7-7" fill="none" stroke="#fff" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" /></svg>
);
const SkipIcon = () => (
  <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true"><path d="M3 4l5 4-5 4zM8.5 4l5 4-5 4z" fill="currentColor" /></svg>
);
const Pencil = () => (
  <svg width="20" height="20" viewBox="0 0 20 20" aria-hidden="true"><path d="M4 14.5V16h1.5l8.6-8.6-1.5-1.5zM15.2 6.3l-1.5-1.5 1.2-1.2a1 1 0 011.4 0l.1.1a1 1 0 010 1.4z" fill="currentColor" /></svg>
);
const Bin = () => (
  <svg width="20" height="20" viewBox="0 0 20 20" aria-hidden="true"><path d="M7 3h6l1 2h3v2H3V5h3zM5 8h10l-1 9H6z" fill="currentColor" /></svg>
);
const Apps = () => (
  <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
    <rect x="3" y="3" width="7" height="7" rx="1.5" /><rect x="14" y="3" width="7" height="7" rx="1.5" />
    <rect x="3" y="14" width="7" height="7" rx="1.5" /><rect x="14" y="14" width="7" height="7" rx="1.5" />
  </svg>
);

/* ---------- main ---------- */

export default function GoalsApp() {
  const { data, me, status, saving, dispatch } = useGoalsData();
  const [route, setRoute] = useState<Route>({ view: "today" });
  const [day, setDay] = useState("");
  const [goalForm, setGoalForm] = useState<{ goal: Goal | null } | null>(null);
  const [actForm, setActForm] = useState<{ action: Action | null; goalId: string | null } | null>(null);
  const [toast, setToast] = useState<{ msg: string; undo?: () => void } | null>(null);
  const [menu, setMenu] = useState(false);

  useEffect(() => {
    const on = () => { setRoute(readRoute()); scrollTo(0, 0); };
    on();
    addEventListener("hashchange", on);
    setDay(today());
    const t = setInterval(() => setDay(today()), 60_000);
    return () => { removeEventListener("hashchange", on); clearInterval(t); };
  }, []);
  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 6000);
    return () => clearTimeout(t);
  }, [toast]);

  const goals = new Map(data.goals.map((g) => [g.id, g]));
  const t = day || today();

  const agenda = (d: string) =>
    data.actions.filter((a) => goals.has(a.goalId) && occurs(a, d))
      .sort((x, y) => (x.time || "99").localeCompare(y.time || "99") || x.name.localeCompare(y.name));

  function goalStats(g: Goal) {
    const acts = data.actions.filter((a) => a.goalId === g.id);
    let due = 0, done = 0;
    for (let i = 0; i < 7; i++) {
      const d = addDays(t, -i);
      for (const a of acts) if (a.freq !== "once" && occurs(a, d)) { due++; if (isDone(a, d)) done++; }
    }
    const ones = acts.filter((a) => a.freq === "once"), onesDone = ones.filter((a) => isDone(a, a.date)).length;
    const pct = due + ones.length ? Math.round((100 * (done + onesDone)) / (due + ones.length)) : 0;
    return { acts, due, done, ones: ones.length, onesDone, pct };
  }

  const openNewAction = (goalId: string | null) => (data.goals.length ? setActForm({ action: null, goalId }) : setGoalForm({ goal: null }));

  function addExample() {
    const gid = uid();
    const ops: Op[] = [{ t: "putGoal", goal: { id: gid, name: "Run a half marathon", why: "Feel fitter and cross the line before winter.", target: addDays(t, 120), area: "Health", color: "#B70042", status: "active", created: nowIso() } }];
    const mk = (o: Partial<Action>) => ops.push({ t: "putAction", action: { id: uid(), goalId: gid, name: "", freq: "once", date: t, time: "", every: 1, days: [], end: "", notes: "", done: {}, skipped: {}, created: nowIso(), ...o } });
    const w = weekday(t);
    mk({ name: "Easy 5 km run", freq: "weekly", days: [w, (w + 2) % 7, (w + 4) % 7], time: "06:30" });
    mk({ name: "Stretch for 10 minutes", freq: "daily" });
    mk({ name: "Long run, add 1 km each time", freq: "weekly", date: addDays(t, (6 - w + 7) % 7), days: [6], time: "07:00" });
    mk({ name: "Buy proper running shoes", date: addDays(t, 2) });
    mk({ name: "Enter the race", date: addDays(t, 7), notes: "Check the early-bird price." });
    dispatch(...ops);
    go(`goal-${gid}`);
  }

  function deleteGoal(g: Goal) {
    const acts = data.actions.filter((a) => a.goalId === g.id);
    dispatch({ t: "delGoal", id: g.id });
    go("goals");
    setToast({ msg: "Goal and its actions deleted", undo: () => dispatch({ t: "putGoal", goal: g }, ...acts.map((a): Op => ({ t: "putAction", action: a }))) });
  }

  /* ----- pieces ----- */

  const GoalChip = ({ id }: { id: string }) => {
    const g = goals.get(id);
    if (!g) return null;
    return <a className="chip" href={`#goal-${g.id}`}><i className="dot" style={{ background: g.color }} />{g.name}</a>;
  };

  function Row({ a, d, inGoal }: { a: Action; d: string; inGoal?: boolean }) {
    const done = isDone(a, d), skipped = isSkipped(a, d), late = d < t && !done && !skipped;
    const n = inGoal ? nextDue(a) : null, st = inGoal ? streak(a) : 0;
    const when = inGoal ? ` on ${niceDay(d)}` : "";
    return (
      <div className={`row${done ? " done" : ""}${skipped ? " skipped" : ""}`}>
        <button className="chkhit" aria-pressed={done} aria-label={`${done ? "Completed, tap to clear" : "Mark completed"}: ${a.name}${when}`} title={done ? "Completed" : "Mark completed"}
          onClick={() => dispatch({ t: "mark", id: a.id, date: d, state: done ? null : "done" })}>
          <span className="chk">{skipped ? <SkipIcon /> : <Tick />}</span>
        </button>
        <div className="grow">
          <div className="t">{a.name}</div>
          <div className="meta">
            {!inGoal && <GoalChip id={a.goalId} />}
            <span>{recurText(a)}</span>
            {a.time && <span>{a.time}</span>}
            {done && <span className="st st-done">Completed{inGoal ? ` · ${niceDay(d)}` : ""}</span>}
            {skipped && <span className="st st-skipped">Skipped{inGoal ? ` · ${niceDay(d)}` : ""}</span>}
            {late && <span className="over">Overdue · {niceDay(d)}</span>}
            {inGoal && <span>{n ? `Next: ${niceDay(n)}` : "Complete"}</span>}
            {st > 1 && <span className="chip">{st} in a row</span>}
          </div>
          {inGoal && a.notes && <div className="small">{a.notes}</div>}
        </div>
        <button className={`skipbtn${skipped ? " on" : ""}`} aria-pressed={skipped} aria-label={`${skipped ? "Skipped, tap to clear" : "Mark skipped"}: ${a.name}${when}`}
          onClick={() => dispatch({ t: "mark", id: a.id, date: d, state: skipped ? null : "skipped" })}>
          <SkipIcon /><span>{skipped ? "Skipped" : "Skip"}</span>
        </button>
        {inGoal && (
          <>
            <button className="iconbtn" aria-label={`Edit ${a.name}`} onClick={() => setActForm({ action: a, goalId: a.goalId })}><Pencil /></button>
            <button className="iconbtn" aria-label={`Delete ${a.name}`} onClick={() => { dispatch({ t: "delAction", id: a.id }); setToast({ msg: "Action deleted", undo: () => dispatch({ t: "putAction", action: a }) }); }}><Bin /></button>
          </>
        )}
      </div>
    );
  }

  const EmptyGoals = () => (
    <div className="empty">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src="/logo-lockup.png" alt="ZINGUL" />
      <h3>Start with a goal</h3>
      <p>Pick something you want to achieve, then add the small actions that get you there.</p>
      <div className="acts" style={{ justifyContent: "center" }}>
        <button className="btn pri" onClick={() => setGoalForm({ goal: null })}>New goal</button>
        <button className="btn ghost" onClick={addExample}>Add an example</button>
      </div>
    </div>
  );

  /* ----- views ----- */

  let title = "Today", sub = "", ring: { done: number; total: number } | null = null, body: React.ReactNode = null;

  if (status === "loading") body = <div className="empty"><p>Loading your goals…</p></div>;
  else if (status === "error") body = <div className="empty"><h3>Can’t reach ZINGUL Goals</h3><p>Check your connection, then reload the page.</p><button className="btn pri" onClick={() => location.reload()}>Reload</button></div>;
  else if (status === "no-access") body = <div className="empty"><h3>Goals isn’t in your account</h3><p>Ask your ZINGUL administrator to give you access on zingul.com.</p><a className="btn pri" style={{ display: "inline-grid", placeItems: "center", textDecoration: "none" }} href={me?.portal ?? "https://zingul.com"}>Go to ZINGUL</a></div>;
  else if (route.view === "today") {
    const items = agenda(t);
    const over = data.actions.filter((a) => goals.has(a.goalId) && a.freq === "once" && a.date < t && !isHandled(a, a.date)).sort((x, y) => x.date.localeCompare(y.date));
    const done = items.filter((a) => isHandled(a, t)).length;
    const next = agenda(addDays(t, 1));
    sub = `${longDay(t)} · ${items.length ? (done === items.length ? "All done. Nice work." : `${items.length - done} of ${plural(items.length, "action")} to go`) : "Nothing scheduled"}`;
    if (items.length) ring = { done, total: items.length };
    body = !data.goals.length ? <EmptyGoals /> : (
      <>
        <div className="bar"><h2>Your actions</h2><button className="btn pri" onClick={() => openNewAction(null)}>Add action</button></div>
        {over.length > 0 && <><div className="day">Overdue</div><div className="list">{over.map((a) => <Row key={a.id} a={a} d={a.date} />)}</div><div className="day">Today</div></>}
        {items.length ? <div className="list">{items.map((a) => <Row key={a.id} a={a} d={t} />)}</div>
          : <div className="empty"><h3>A clear day</h3><p>No actions are scheduled for today.</p><button className="btn pri" onClick={() => openNewAction(null)}>Add action</button></div>}
        {next.length > 0 && <><div className="day">Tomorrow</div><div className="list">{next.map((a) => <Row key={a.id} a={a} d={addDays(t, 1)} />)}</div></>}
      </>
    );
  } else if (route.view === "upcoming") {
    title = "Upcoming";
    const days = Array.from({ length: 14 }, (_, i) => addDays(t, i + 1)).map((d) => ({ d, items: agenda(d) })).filter((x) => x.items.length);
    const total = days.reduce((n, x) => n + x.items.length, 0);
    sub = `Next 14 days · ${plural(total, "action")}`;
    body = !data.goals.length ? <EmptyGoals /> : (
      <>
        <div className="bar"><h2>The fortnight ahead</h2><button className="btn pri" onClick={() => openNewAction(null)}>Add action</button></div>
        {days.length ? days.map(({ d, items }) => (
          <div key={d}><div className="day">{niceDay(d)}</div><div className="list">{items.map((a) => <Row key={a.id} a={a} d={d} />)}</div></div>
        )) : <div className="empty"><h3>Nothing ahead yet</h3><p>Schedule a one-off or recurring action.</p><button className="btn pri" onClick={() => openNewAction(null)}>Add action</button></div>}
      </>
    );
  } else if (route.view === "dashboard") {
    title = "Dashboard";
    const hidden = new Set(data.prefs?.dashHidden ?? []);
    const n = data.goals.filter((g) => !hidden.has(g.id)).length;
    sub = data.goals.length ? `Completed and skipped actions · ${plural(n, "goal")} shown` : "Your progress at a glance";
    body = <Dashboard data={data} today={t} dispatch={dispatch} onNewGoal={() => setGoalForm({ goal: null })} />;
  } else if (route.view === "goals") {
    title = "Goals";
    const gs = data.goals.slice().sort((a, b) => Number(a.status === "achieved") - Number(b.status === "achieved") || a.created.localeCompare(b.created));
    const active = gs.filter((g) => g.status !== "achieved").length;
    sub = `${active} active · ${gs.length - active} achieved`;
    body = !gs.length ? <EmptyGoals /> : (
      <>
        <div className="bar"><h2>All goals</h2><button className="btn pri" onClick={() => setGoalForm({ goal: null })}>New goal</button></div>
        <div className="grid">
          {gs.map((g) => {
            const s = goalStats(g);
            return (
              <a key={g.id} className="goal" href={`#goal-${g.id}`} style={{ ["--c" as string]: g.color }}>
                <div className="meta"><span>{g.area}</span>{g.status === "achieved" ? <span className="chip">Achieved</span> : g.target ? <span>By {niceDay(g.target)}</span> : null}</div>
                <h3>{g.name}</h3>
                {g.why && <p>{g.why}</p>}
                <div className="prog" aria-label={`${s.pct}% on track`}><i style={{ width: `${s.pct}%` }} /></div>
                <div className="small">{plural(s.acts.length, "action")} · {s.pct}% on track this week</div>
              </a>
            );
          })}
        </div>
      </>
    );
  } else {
    const g = route.view === "goal" ? goals.get(route.id) : undefined;
    if (!g) {
      title = "Goal not found";
      body = <div className="empty"><h3>That goal is gone</h3><p>It may have been deleted on another device.</p><a className="btn pri" style={{ display: "inline-grid", placeItems: "center", textDecoration: "none" }} href="#goals">All goals</a></div>;
    } else {
      const s = goalStats(g);
      title = g.name;
      sub = g.area + (g.target ? ` · Target ${longDay(g.target)}` : "");
      const acts = s.acts.slice().sort((a, b) => (nextDue(a) || "9").localeCompare(nextDue(b) || "9"));
      const achieved = g.status === "achieved";
      body = (
        <>
          <div className="ghead" style={{ ["--c" as string]: g.color }}>
            <h2>{g.name}</h2>
            {g.why && <div style={{ color: "var(--mute)" }}>{g.why}</div>}
            <div className="stats">
              <div><b>{s.pct}%</b><span>On track this week</span></div>
              <div><b>{s.done}/{s.due}</b><span>Recurring done, last 7 days</span></div>
              <div><b>{s.onesDone}/{s.ones}</b><span>One-offs done</span></div>
            </div>
            <div className="acts">
              <button className="btn pri" onClick={() => openNewAction(g.id)}>Add action</button>
              <button className="btn" onClick={() => setGoalForm({ goal: g })}>Edit goal</button>
              <button className={`btn${achieved ? "" : " acc"}`} onClick={() => {
                dispatch({ t: "putGoal", goal: { ...g, status: achieved ? "active" : "achieved", achievedOn: achieved ? undefined : t } });
                if (!achieved) setToast({ msg: "Goal achieved. Well done!", undo: () => dispatch({ t: "putGoal", goal: g }) });
              }}>{achieved ? "Reopen goal" : "Mark achieved"}</button>
              <button className="btn ghost" onClick={() => deleteGoal(g)}>Delete</button>
            </div>
          </div>
          <div className="bar"><h2>Actions</h2></div>
          {acts.length ? <div className="list">{acts.map((a) => <Row key={a.id} a={a} d={nextDue(a) || a.date} inGoal />)}</div>
            : <div className="empty"><h3>No actions yet</h3><p>Break this goal into one-off steps and regular habits.</p><button className="btn pri" onClick={() => openNewAction(g.id)}>Add action</button></div>}
        </>
      );
    }
  }

  useEffect(() => { document.title = `${title} · ZINGUL Goals`; }, [title]);
  const tab = route.view === "goal" ? "goals" : route.view;
  const portal = me?.portal ?? "https://zingul.com";

  return (
    <>
      <header>
        <div className="wrap">
          <div className="top">
            <a className="logo" href="#today" aria-label="ZINGUL Goals home">
              {/* Official ZINGUL mark in Z-Silver for the Z-Silver header (brand guidelines, page 06). */}
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src="/logo-mark.svg" alt="" />
              <b>ZINGUL</b><span>Goals</span>
            </a>
            {saving && <span className="small" style={{ color: "#ffffffaa" }}>Saving…</span>}
            {/* Back to the ZINGUL portal, where all of this person's apps are listed. */}
            <a className="hbtn" href={portal} title="All ZINGUL apps (zingul.com)" aria-label="All ZINGUL apps (zingul.com)">
              <Apps /><span className="word">ZINGUL</span>
            </a>
            {/* Help and FAQs for Goals on zingul.com. */}
            <a className="hbtn" href={`${portal}/faq#goals`} title="Help and FAQs" aria-label="Help and FAQs">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <circle cx="12" cy="12" r="9" />
                <path d="M9.5 9.5a2.5 2.5 0 1 1 3.5 2.3c-.6.3-1 .9-1 1.6v.6" />
                <circle cx="12" cy="17" r="0.6" fill="currentColor" />
              </svg>
              <span className="word">Help</span>
            </a>
            {/* Report a problem: opens the bug report form from zingul.com, where screenshots can be pasted. */}
            <BugReportButton app="goals" portal={portal} className="hbtn" />
            {me && (
              <div className="menu">
                <button className="hbtn avatar" aria-expanded={menu} aria-label={`Account: ${me.name}`} title={me.name} onClick={() => setMenu((m) => !m)}>
                  {me.name.trim().charAt(0).toUpperCase() || "?"}
                </button>
                {menu && (
                  <div className="menu-pop">
                    <strong>{me.name}</strong>
                    <span className="small">{me.email}</span>
                    {me.logout ? <a className="btn ghost" style={{ display: "grid", placeItems: "center", textDecoration: "none", marginTop: 6 }} href={me.logout}>Sign out</a>
                      : <span className="small">Development mode: ZINGUL sign-in is off.</span>}
                  </div>
                )}
              </div>
            )}
          </div>
          <div className="hero">
            <div><h1>{title}</h1><p>{sub}</p></div>
            {ring && (
              <svg className="ring" viewBox="0 0 100 100" aria-hidden="true">
                <circle cx="50" cy="50" r="40" fill="none" stroke="#ffffff33" strokeWidth="10" />
                <circle cx="50" cy="50" r="40" fill="none" stroke={ring.done === ring.total ? "#368EB3" : "#B70042"} strokeWidth="10" strokeLinecap="round"
                  strokeDasharray={`${2 * Math.PI * 40 * (ring.done / ring.total)} ${2 * Math.PI * 40}`} transform="rotate(-90 50 50)" />
                <text x="50" y="57" textAnchor="middle" fill="#fff" fontSize="22" fontFamily="Abel, sans-serif">{ring.done}/{ring.total}</text>
              </svg>
            )}
          </div>
          <nav className="tabs" aria-label="Sections">
            {TABS.map((k) => (
              <a key={k} href={`#${k}`} aria-current={tab === k ? "page" : undefined}>{k[0].toUpperCase() + k.slice(1)}</a>
            ))}
          </nav>
        </div>
      </header>

      <main className="wrap" onClick={() => menu && setMenu(false)}>{body}</main>
      <footer>
        <div className="wrap">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/logo-colour.png" alt="" />
          <span>ZINGUL · A single place for your business needs</span>
        </div>
      </footer>

      {goalForm && <GoalDialog goal={goalForm.goal} count={data.goals.length} onClose={() => setGoalForm(null)} onSave={(g, isNew) => { dispatch({ t: "putGoal", goal: g }); setGoalForm(null); if (isNew) go(`goal-${g.id}`); }} />}
      {actForm && <ActionDialog action={actForm.action} goalId={actForm.goalId} goals={data.goals} onClose={() => setActForm(null)} onSave={(a) => { dispatch({ t: "putAction", action: a }); setActForm(null); }} />}

      {toast && (
        <div className="toast" role="status">
          <span>{toast.msg}</span>
          {toast.undo && <button onClick={() => { toast.undo?.(); setToast(null); }}>Undo</button>}
        </div>
      )}
    </>
  );
}

/* ---------- dialogs ---------- */

function useModal(onClose: () => void) {
  const ref = useRef<HTMLDialogElement>(null);
  const close = useRef(onClose);
  close.current = onClose;
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (!d.open) d.showModal();
    const on = () => close.current();
    d.addEventListener("close", on);
    return () => d.removeEventListener("close", on);
  }, []);
  return ref;
}

function GoalDialog({ goal, count, onClose, onSave }: { goal: Goal | null; count: number; onClose: () => void; onSave: (g: Goal, isNew: boolean) => void }) {
  const ref = useModal(onClose);
  const [f, setF] = useState(() => ({
    name: goal?.name ?? "", why: goal?.why ?? "", target: goal?.target ?? "", area: goal?.area ?? "Personal", color: goal?.color ?? COLORS[count % COLORS.length],
  }));
  return (
    <dialog ref={ref}>
      <form className="f" onSubmit={(e) => {
        e.preventDefault();
        if (!f.name.trim()) return;
        onSave({ ...(goal ?? { id: uid(), created: nowIso(), status: "active" as const }), ...f, name: f.name.trim(), why: f.why.trim() }, !goal);
      }}>
        <h3>{goal ? "Edit goal" : "New goal"}</h3>
        <label>What do you want to achieve?<input type="text" autoFocus required maxLength={120} placeholder="Run a half marathon" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></label>
        <label>Why it matters<textarea maxLength={400} placeholder="Optional, a line to keep you going" value={f.why} onChange={(e) => setF({ ...f, why: e.target.value })} /></label>
        <div className="two">
          <label>Target date<input type="date" value={f.target} onChange={(e) => setF({ ...f, target: e.target.value })} /></label>
          <label>Area<select value={f.area} onChange={(e) => setF({ ...f, area: e.target.value })}>{AREAS.map((a) => <option key={a}>{a}</option>)}</select></label>
        </div>
        <div>
          <div className="lbl">Colour</div>
          <div className="swatches">
            {COLORS.map((c, i) => (
              <label key={c}><input type="radio" name="gc" checked={f.color.toLowerCase() === c.toLowerCase()} onChange={() => setF({ ...f, color: c })} aria-label={`Colour ${i + 1}`} /><span style={{ ["--c" as string]: c }} /></label>
            ))}
          </div>
        </div>
        <div className="foot"><button type="button" className="btn ghost" onClick={() => ref.current?.close()}>Cancel</button><button className="btn pri" type="submit">Save goal</button></div>
      </form>
    </dialog>
  );
}

function ActionDialog({ action, goalId, goals, onClose, onSave }: { action: Action | null; goalId: string | null; goals: Goal[]; onClose: () => void; onSave: (a: Action) => void }) {
  const ref = useModal(onClose);
  const choices = goals.filter((g) => g.status !== "achieved" || g.id === (action?.goalId ?? goalId));
  const start = action?.date ?? today();
  const [f, setF] = useState(() => ({
    name: action?.name ?? "", goalId: action?.goalId ?? goalId ?? choices[0]?.id ?? "", freq: (action?.freq ?? "once") as Freq,
    date: start, time: action?.time ?? "", every: action?.every ?? 1, end: action?.end ?? "",
    days: action?.days.length ? action.days : [weekday(start)], notes: action?.notes ?? "",
  }));
  const unit = { once: "", daily: "days", weekly: "weeks", monthly: "months" }[f.freq];
  return (
    <dialog ref={ref}>
      <form className="f" onSubmit={(e) => {
        e.preventDefault();
        if (!f.name.trim() || !f.date || !f.goalId) return;
        const once = f.freq === "once";
        onSave({
          ...(action ?? { id: uid(), created: nowIso(), done: {}, skipped: {} }),
          name: f.name.trim(), goalId: f.goalId, freq: f.freq, date: f.date, time: f.time,
          every: once ? 1 : Math.max(1, Math.min(12, Number(f.every) || 1)), end: once ? "" : f.end,
          days: f.freq === "weekly" ? (f.days.length ? f.days : [weekday(f.date)]) : [], notes: f.notes.trim(),
        });
      }}>
        <h3>{action ? "Edit action" : "New action"}</h3>
        <label>Action<input type="text" autoFocus required maxLength={140} placeholder="Go for a 5 km run" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></label>
        <label>Goal<select value={f.goalId} onChange={(e) => setF({ ...f, goalId: e.target.value })}>{choices.map((g) => <option key={g.id} value={g.id}>{g.name}</option>)}</select></label>
        <div className="seg" role="radiogroup" aria-label="How often">
          {(["once", "daily", "weekly", "monthly"] as const).map((q) => (
            <label key={q}><input type="radio" name="freq" checked={f.freq === q} onChange={() => setF({ ...f, freq: q })} /><span>{q === "once" ? "One-off" : q[0].toUpperCase() + q.slice(1)}</span></label>
          ))}
        </div>
        <div className="two">
          <label>{f.freq === "once" ? "Date" : "Starts"}<input type="date" required value={f.date} onChange={(e) => setF({ ...f, date: e.target.value })} /></label>
          <label>Time (optional)<input type="time" value={f.time} onChange={(e) => setF({ ...f, time: e.target.value })} /></label>
        </div>
        {f.freq !== "once" && (
          <div className="two">
            <label>Repeat every ({unit})<input type="number" min={1} max={12} value={f.every} onChange={(e) => setF({ ...f, every: Number(e.target.value) })} /></label>
            <label>Ends (optional)<input type="date" min={f.date} value={f.end} onChange={(e) => setF({ ...f, end: e.target.value })} /></label>
          </div>
        )}
        {f.freq === "weekly" && (
          <div>
            <div className="lbl">On</div>
            <div className="days">
              {DAY_NAMES.map((d, i) => (
                <label key={d}><input type="checkbox" checked={f.days.includes(i)} aria-label={d}
                  onChange={(e) => setF({ ...f, days: e.target.checked ? [...f.days, i] : f.days.filter((x) => x !== i) })} /><span>{d.slice(0, 2)}</span></label>
              ))}
            </div>
          </div>
        )}
        <label>Notes<textarea maxLength={400} placeholder="Optional" value={f.notes} onChange={(e) => setF({ ...f, notes: e.target.value })} /></label>
        <div className="foot"><button type="button" className="btn ghost" onClick={() => ref.current?.close()}>Cancel</button><button className="btn pri" type="submit">Save action</button></div>
      </form>
    </dialog>
  );
}
