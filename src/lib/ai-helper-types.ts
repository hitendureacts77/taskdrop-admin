/** The AI helper's read model (admin_ai_usage) and a safe parser. Pure, so it is unit-tested. */
export type AiUsage = {
  on: boolean;
  userCap: number;
  totalCap: number;
  changedAt: string | null;
  today: { calls: number; people: number; capReached: boolean; providerRefused: boolean };
  top: { userId: string; name: string; n: number; blocked: boolean }[];
  blocked: { userId: string; name: string }[];
  days: { day: string; calls: number }[];
};

const obj = (v: unknown): Record<string, unknown> | null => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : null);
const arr = (v: unknown): Record<string, unknown>[] => (Array.isArray(v) ? v.map(obj).filter((x): x is Record<string, unknown> => x !== null) : []);
const num = (v: unknown, d = 0) => (typeof v === 'number' && Number.isFinite(v) ? v : typeof v === 'string' && v.trim() !== '' && Number.isFinite(Number(v)) ? Number(v) : d);

/** Null when the answer is not the shape we expect (treated as "not set up"). */
export function parseAiUsage(raw: unknown): AiUsage | null {
  const r = obj(raw);
  if (!r || typeof r.on !== 'boolean') return null;
  const t = obj(r.today) ?? {};
  return {
    on: r.on,
    userCap: num(r.user_cap),
    totalCap: num(r.total_cap),
    changedAt: typeof r.changed_at === 'string' ? r.changed_at : null,
    today: { calls: num(t.calls), people: num(t.people), capReached: t.cap_reached === true, providerRefused: t.provider_refused === true },
    top: arr(r.top).map((x) => ({ userId: String(x.user_id ?? ''), name: String(x.name ?? 'Someone'), n: num(x.n), blocked: x.blocked === true })).filter((x) => x.userId),
    blocked: arr(r.blocked).map((x) => ({ userId: String(x.user_id ?? ''), name: String(x.name ?? 'Someone') })).filter((x) => x.userId),
    days: arr(r.days).map((x) => ({ day: String(x.day ?? ''), calls: num(x.calls) })),
  };
}
