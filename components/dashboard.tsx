"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { addDays, daysBetween, isDone, isSkipped, longDay, niceDay, occurs, parseDay } from "@/lib/dates";
import type { Data, Goal, Op } from "@/lib/types";

/** How each scheduled day of an action ended up. "open" is today, still to do. */
type Counts = { done: number; skipped: number; missed: number; open: number };
const zero = (): Counts => ({ done: 0, skipped: 0, missed: 0, open: 0 });
const total = (c: Counts) => c.done + c.skipped + c.missed + c.open;
const pct = (n: number, of: number) => (of ? Math.round((100 * n) / of) : 0);

const PERIODS = [7, 30, 90] as const;
type Period = (typeof PERIODS)[number];
const PERIOD_KEY = "goals.dashPeriod";

const SERIES = [
  { k: "done", label: "Completed" },
  { k: "skipped", label: "Skipped" },
  { k: "missed", label: "Not marked" },
  { k: "open", label: "Still to do today" },
] as const;

const short = (d: string) => parseDay(d).toLocaleDateString(undefined, { day: "numeric", month: "short" });

export default function Dashboard({ data, today: t, dispatch, onNewGoal }: { data: Data; today: string; dispatch: (...ops: Op[]) => void; onNewGoal: () => void }) {
  const [period, setPeriod] = useState<Period>(7);
  const [picking, setPicking] = useState(false);
  const [tip, setTip] = useState<string | null>(null);

  useEffect(() => {
    const p = Number(localStorage.getItem(PERIOD_KEY));
    if ((PERIODS as readonly number[]).includes(p)) setPeriod(p as Period);
  }, []);
  const choosePeriod = (p: Period) => { setPeriod(p); setTip(null); localStorage.setItem(PERIOD_KEY, String(p)); };

  const hidden = new Set(data.prefs?.dashHidden ?? []);
  const shown = data.goals.filter((g) => !hidden.has(g.id));
  const start = addDays(t, -(period - 1));

  const stats = useMemo(() => {
    const ids = new Set(shown.map((g) => g.id));
    const all = zero();
    const byGoal = new Map<string, Counts>(shown.map((g) => [g.id, zero()]));
    // One bucket per day, or per week (Monday start) for the 90-day view.
    const weekly = period > 30;
    const bucketStart = (d: string) => (weekly ? addDays(d, -((parseDay(d).getDay() + 6) % 7)) : d);
    const buckets = new Map<string, Counts>();
    for (let d = bucketStart(start); d <= t; d = addDays(d, weekly ? 7 : 1)) buckets.set(d, zero());
    for (const a of data.actions) {
      if (!ids.has(a.goalId)) continue;
      const from = a.date > start ? a.date : start;
      for (let d = from; d <= t; d = addDays(d, 1)) {
        if (!occurs(a, d)) continue;
        const k: keyof Counts = isDone(a, d) ? "done" : isSkipped(a, d) ? "skipped" : d < t ? "missed" : "open";
        all[k]++;
        byGoal.get(a.goalId)![k]++;
        const b = buckets.get(bucketStart(d));
        if (b) b[k]++;
      }
    }
    return { all, byGoal, buckets: [...buckets.entries()], weekly };
  }, [data.actions, shown.map((g) => g.id).join(), start, t, period]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!data.goals.length) {
    return (
      <div className="empty"><h3>No goals yet</h3><p>Your dashboard fills in once you have a goal with some actions.</p><button className="btn pri" onClick={onNewGoal}>New goal</button></div>
    );
  }

  const { all, byGoal, buckets, weekly } = stats;
  const n = total(all);
  const peak = Math.max(1, ...buckets.map(([, c]) => total(c)));
  const bucketText = (d: string, c: Counts) =>
    `${weekly ? `Week of ${short(d)}` : niceDay(d)}: ${total(c) ? SERIES.filter((s) => c[s.k]).map((s) => `${c[s.k]} ${s.label.toLowerCase()}`).join(", ") : "nothing scheduled"}`;

  return (
    <>
      <div className="bar dash-bar">
        <h2>Dashboard</h2>
        <div className="seg seg-sm" role="radiogroup" aria-label="Period">
          {PERIODS.map((p) => (
            <label key={p}><input type="radio" name="period" checked={period === p} onChange={() => choosePeriod(p)} /><span>{p} days</span></label>
          ))}
        </div>
        <button className="btn" onClick={() => setPicking(true)}>Goals shown: {shown.length} of {data.goals.length}</button>
      </div>

      {!shown.length ? (
        <div className="empty"><h3>No goals picked</h3><p>Choose which goals to show on your dashboard.</p><button className="btn pri" onClick={() => setPicking(true)}>Choose goals</button></div>
      ) : (
        <>
          <div className="kpis">
            <div className="kpi k-done"><b>{pct(all.done, n)}%</b><span>Completed</span><small>{all.done} of {n} scheduled</small></div>
            <div className="kpi k-skipped"><b>{pct(all.skipped, n)}%</b><span>Skipped</span><small>{all.skipped} of {n} scheduled</small></div>
            <div className="kpi k-missed"><b>{pct(all.missed, n)}%</b><span>Not marked</span><small>{all.missed} past day{all.missed === 1 ? "" : "s"} with no answer</small></div>
          </div>
          <p className="small" style={{ margin: "-6px 0 18px" }}>{longDay(start)} to {longDay(t)}. Mark each action Completed or Skipped from Today, Upcoming or a goal.</p>

          <section className="panel">
            <div className="panel-head">
              <h3>Timeline</h3>
              <Legend />
            </div>
            <div className="readout" aria-live="polite">{tip ?? (n ? "Point at or tap a bar for its numbers." : "Nothing was scheduled in this period.")}</div>
            <div className={`cols${buckets.length > 14 ? " dense" : ""}`} onMouseLeave={() => setTip(null)}>
              {buckets.map(([d, c]) => {
                const label = bucketText(d, c);
                return (
                  <button key={d} className="col" aria-label={label} onMouseEnter={() => setTip(label)} onFocus={() => setTip(label)} onClick={() => setTip(label)}>
                    <span className="stack" style={{ height: `${(100 * total(c)) / peak}%` }}>
                      {(["open", "missed", "skipped", "done"] as const).map((k) => c[k] ? <i key={k} className={`s-${k}`} style={{ flexGrow: c[k] }} /> : null)}
                    </span>
                  </button>
                );
              })}
            </div>
            <div className="axis">
              <span>{weekly ? `Week of ${short(buckets[0][0])}` : short(buckets[0][0])}</span>
              <span>{weekly ? "This week" : "Today"}</span>
            </div>
          </section>

          <section className="panel">
            <div className="panel-head"><h3>Goals</h3><Legend /></div>
            <GoalTimeline goals={shown} data={data} t={t} />
          </section>

          <section className="panel">
            <div className="panel-head"><h3>By goal, last {period} days</h3></div>
            <div className="tbl-wrap">
              <table className="tbl">
                <thead><tr><th scope="col">Goal</th><th scope="col">Scheduled</th><th scope="col">Completed</th><th scope="col">Skipped</th><th scope="col">Not marked</th><th scope="col" className="bar-col"><span className="sr">Split</span></th></tr></thead>
                <tbody>
                  {shown.map((g) => {
                    const c = byGoal.get(g.id) ?? zero(), m = total(c);
                    return (
                      <tr key={g.id}>
                        <th scope="row"><a className="chip" href={`#goal-${g.id}`}><i className="dot" style={{ background: g.color }} />{g.name}</a></th>
                        <td>{m}</td>
                        <td>{pct(c.done, m)}%</td>
                        <td>{pct(c.skipped, m)}%</td>
                        <td>{pct(c.missed, m)}%</td>
                        <td className="bar-col"><Split c={c} /></td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </section>
        </>
      )}

      {picking && (
        <PickGoals goals={data.goals} hidden={hidden} onClose={() => setPicking(false)}
          onSave={(h) => { dispatch({ t: "setDash", hidden: h }); setPicking(false); }} />
      )}
    </>
  );
}

function Legend() {
  return (
    <div className="legend">
      {SERIES.map((s) => <span key={s.k}><i className={`s-${s.k}`} />{s.label}</span>)}
    </div>
  );
}

/** One horizontal bar split into completed, skipped, not marked and still to do. */
function Split({ c }: { c: Counts }) {
  const m = total(c);
  if (!m) return <span className="small">Nothing scheduled</span>;
  return (
    <span className="split" role="img" aria-label={`${pct(c.done, m)}% completed, ${pct(c.skipped, m)}% skipped, ${pct(c.missed, m)}% not marked`}>
      {(["done", "skipped", "missed", "open"] as const).map((k) => c[k] ? <i key={k} className={`s-${k}`} style={{ flexGrow: c[k] }} title={`${c[k]} ${SERIES.find((s) => s.k === k)!.label.toLowerCase()}`} /> : null)}
    </span>
  );
}

/** Each goal from its start to its target date, with all-time completed and skipped shares. */
function GoalTimeline({ goals, data, t }: { goals: Goal[]; data: Data; t: string }) {
  const rows = useMemo(() => goals.map((g) => {
    const acts = data.actions.filter((a) => a.goalId === g.id);
    const first = acts.reduce((m, a) => (a.date < m ? a.date : m), g.created.slice(0, 10));
    const end = g.status === "achieved" && g.achievedOn ? g.achievedOn : g.target || "";
    const c = zero();
    for (const a of acts) {
      // Look back two years at most, so long-running habits stay quick to count.
      const since = addDays(t, -730);
      for (let d = a.date > since ? a.date : since; d <= t && (!a.end || d <= a.end); d = addDays(d, 1)) {
        if (!occurs(a, d)) continue;
        c[isDone(a, d) ? "done" : isSkipped(a, d) ? "skipped" : d < t ? "missed" : "open"]++;
        if (a.freq === "once") break;
      }
    }
    return { g, from: first < t ? first : t, end, c };
  }), [goals, data.actions, t]);
  const lo = rows.reduce((m, r) => (r.from < m ? r.from : m), t);
  const hi = rows.reduce((m, r) => (r.end > m ? r.end : m), addDays(t, 14));
  const span = Math.max(1, daysBetween(lo, hi));
  const x = (d: string) => `${(100 * daysBetween(lo, d)) / span}%`;
  return (
    <div className="gtl">
      <div className="gtl-axis"><span>{short(lo)}</span><span style={{ left: x(t) }} className="gtl-today">Today</span><span>{short(hi)}</span></div>
      {rows.map(({ g, from, end, c }) => {
        const m = total(c);
        const to = end || t;
        return (
          <div key={g.id} className="gtl-row">
            <a className="gtl-name" href={`#goal-${g.id}`}><i className="dot" style={{ background: g.color }} />{g.name}</a>
            <div className="gtl-track">
              <i className="gtl-now" style={{ left: x(t) }} />
              <span className={`gtl-bar${end ? "" : " open-end"}`} style={{ left: x(from), width: `max(6px, calc(${x(to)} - ${x(from)}))`, ["--c" as string]: g.color }}
                title={`${g.name}: started ${longDay(from)}${g.status === "achieved" ? `, achieved ${g.achievedOn ? longDay(g.achievedOn) : ""}` : g.target ? `, target ${longDay(g.target)}` : ", no target date"}`} />
            </div>
            <div className="gtl-meta">
              <Split c={c} />
              <span className="small">{m ? `${pct(c.done, m)}% completed · ${pct(c.skipped, m)}% skipped` : "No actions due yet"}{g.status === "achieved" ? " · Achieved" : g.target ? ` · Target ${short(g.target)}` : ""}</span>
            </div>
          </div>
        );
      })}
    </div>
  );
}

function PickGoals({ goals, hidden, onClose, onSave }: { goals: Goal[]; hidden: Set<string>; onClose: () => void; onSave: (hidden: string[]) => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  const close = useRef(onClose);
  close.current = onClose;
  const [off, setOff] = useState(() => new Set(hidden));
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (!d.open) d.showModal();
    const on = () => close.current();
    d.addEventListener("close", on);
    return () => d.removeEventListener("close", on);
  }, []);
  const toggle = (id: string, show: boolean) => setOff((s) => { const n = new Set(s); if (show) n.delete(id); else n.add(id); return n; });
  return (
    <dialog ref={ref}>
      <form className="f" onSubmit={(e) => { e.preventDefault(); onSave([...off]); }}>
        <h3>Goals on your dashboard</h3>
        <div className="acts">
          <button type="button" className="btn ghost" onClick={() => setOff(new Set())}>Show all</button>
          <button type="button" className="btn ghost" onClick={() => setOff(new Set(goals.map((g) => g.id)))}>Clear</button>
        </div>
        <div className="picklist">
          {goals.map((g) => (
            <label key={g.id} className="pick">
              <input type="checkbox" checked={!off.has(g.id)} onChange={(e) => toggle(g.id, e.target.checked)} />
              <i className="dot" style={{ background: g.color }} />
              <span className="grow">{g.name}</span>
              {g.status === "achieved" && <span className="chip">Achieved</span>}
            </label>
          ))}
        </div>
        <div className="foot"><button type="button" className="btn ghost" onClick={() => ref.current?.close()}>Cancel</button><button className="btn pri" type="submit">Save</button></div>
      </form>
    </dialog>
  );
}
