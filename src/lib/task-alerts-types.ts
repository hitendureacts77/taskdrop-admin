/** The Task alerts card's read model (admin_task_alerts) and a safe parser. Pure, so it is unit-tested. */
export type TaskAlerts = {
  on: boolean;
  changedAt: string | null;
  holdbackPct: number;
  perTask: number;
  radiusKm: number;
  today: { alertsSent: number; tasksAlerted: number; tasksHeldBack: number; tasksWaiting: number };
  last14: { tasksAlerted: number; tasksHeldBack: number; medianMinAlerted: number | null; medianMinHeld: number | null };
  workersOn: number;
};

const obj = (v: unknown): Record<string, unknown> | null => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : null);
const num = (v: unknown, d = 0) => (typeof v === 'number' && Number.isFinite(v) ? v : typeof v === 'string' && v.trim() !== '' && Number.isFinite(Number(v)) ? Number(v) : d);
const numOrNull = (v: unknown) => (v === null || v === undefined || v === '' ? null : Number.isFinite(Number(v)) ? Number(v) : null);

/** Null when the answer is not the shape we expect (treated as "not set up"). */
export function parseTaskAlerts(raw: unknown): TaskAlerts | null {
  const r = obj(raw);
  if (!r || typeof r.on !== 'boolean') return null;
  const t = obj(r.today) ?? {};
  const l = obj(r.last14) ?? {};
  return {
    on: r.on,
    changedAt: typeof r.changed_at === 'string' ? r.changed_at : null,
    holdbackPct: num(r.holdback_pct),
    perTask: num(r.per_task),
    radiusKm: num(r.radius_km),
    today: { alertsSent: num(t.alerts_sent), tasksAlerted: num(t.tasks_alerted), tasksHeldBack: num(t.tasks_held_back), tasksWaiting: num(t.tasks_waiting) },
    last14: { tasksAlerted: num(l.tasks_alerted), tasksHeldBack: num(l.tasks_held_back), medianMinAlerted: numOrNull(l.median_min_alerted), medianMinHeld: numOrNull(l.median_min_held) },
    workersOn: num(r.workers_on),
  };
}

/** "12 min", or "not enough data" when there is no median yet. */
export function minutesText(m: number | null): string {
  return m === null ? 'not enough data' : `${Math.round(m * 10) / 10} min`;
}
