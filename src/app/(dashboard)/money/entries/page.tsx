import { EntriesView, ENTRY_WHEN, type EntryWhen } from '@/components/views/EntriesView';
import { getLedger, isTimestamp, isUuid, requireSeeing } from '@/lib/data';
import { entryRange } from '@/lib/entry-range';
import { LEDGER_KIND } from '@/lib/labels';
import { isTestRow } from '@/lib/test-data';
import { getHideTestData, getV2 } from '@/lib/v2-gate-server';

export const metadata = { title: 'Earnings entries' };

type SP = Promise<Record<string, string | string[] | undefined>>;
const first = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);

export default async function EntriesPage({ searchParams }: { searchParams: SP }) {
  await requireSeeing('money');
  const sp = await searchParams;
  const whenRaw = first(sp.when);
  const when: EntryWhen = ENTRY_WHEN.some((w) => w.key === whenRaw) ? (whenRaw as EntryWhen) : 'all';
  const kindRaw = first(sp.kind);
  const kind = kindRaw && LEDGER_KIND[kindRaw] ? kindRaw : null;

  const { since, until } = entryRange(when);

  // ?before=<created_at>|<id>: keyset paging, so lines sharing a timestamp are never skipped.
  const [cursorAt, cursorId] = (first(sp.before) ?? '').split('|');
  const cursor = cursorAt && cursorId && isTimestamp(cursorAt) && isUuid(cursorId) ? { at: cursorAt, id: cursorId } : null;

  const PAGE = 50;
  const [rows, hide, v2] = await Promise.all([getLedger({ kind: kind ?? undefined, since, before: until?.toISOString(), after: cursor ?? undefined, limit: PAGE + 1 }), getHideTestData(), getV2()]);
  const entries = rows.slice(0, PAGE);
  const last = entries[entries.length - 1];
  return (
    <EntriesView
      // Admin v2: the same filters as a spreadsheet (E14).
      exportHref={v2 ? `/api/money/entries/export?${new URLSearchParams({ when, ...(kind ? { kind } : {}) }).toString()}` : undefined}
      d={{
        when,
        kind,
        // Hide test data (v2 only): lines from fake seed and [e2e] jobs are left out; paging still follows the full list.
        entries: hide ? entries.filter((l) => !isTestRow({ id: l.taskId, title: l.title })) : entries,
        olderCursor: rows.length > PAGE && last ? `${last.at}|${last.id}` : null,
        isFirstPage: !cursor,
      }}
    />
  );
}
