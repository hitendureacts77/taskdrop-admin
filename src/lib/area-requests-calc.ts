/**
 * Area requests (a public web page, no account): group the free-text areas people typed.
 * Pure, so it is unit-tested; it has no 'server-only' import on purpose.
 */

export type AreaRequestRow = { area: string; interest: string; createdAt: string };

export type AreaGroup = {
  /** The most common spelling of the area, trimmed. Plain text only: never render it as HTML or a link. */
  area: string;
  total: number;
  hire: number;
  earn: number;
  /** Newest created_at in the group (ISO text). */
  latest: string;
};

/** The key that makes "Pune", " pune " and "PUNE" one area. */
export function areaKey(area: string): string {
  return area.normalize('NFKC').replace(/\s+/g, ' ').trim().toLocaleLowerCase('en');
}

const when = (iso: string) => {
  const t = Date.parse(iso);
  return Number.isNaN(t) ? 0 : t;
};

/** Most asked first, then newest. A 'both' counts in hire and in earn. Rows with no area text are dropped. */
export function groupAreaRequests(rows: AreaRequestRow[]): AreaGroup[] {
  const groups = new Map<string, AreaGroup & { spellings: Map<string, number> }>();
  for (const r of rows) {
    const label = r.area.replace(/\s+/g, ' ').trim();
    const key = areaKey(r.area);
    if (!key) continue;
    let g = groups.get(key);
    if (!g) {
      g = { area: label, total: 0, hire: 0, earn: 0, latest: r.createdAt, spellings: new Map() };
      groups.set(key, g);
    }
    g.total += 1;
    if (r.interest === 'hire' || r.interest === 'both') g.hire += 1;
    if (r.interest === 'earn' || r.interest === 'both') g.earn += 1;
    if (when(r.createdAt) > when(g.latest)) g.latest = r.createdAt;
    g.spellings.set(label, (g.spellings.get(label) ?? 0) + 1);
  }
  return [...groups.values()]
    .map(({ spellings, ...g }) => {
      let best = g.area;
      let n = 0;
      for (const [s, c] of spellings) if (c > n) [best, n] = [s, c];
      return { ...g, area: best };
    })
    .sort((a, b) => b.total - a.total || when(b.latest) - when(a.latest) || a.area.localeCompare(b.area));
}
