import Link from 'next/link';
import type { EntriesData } from '@/components/views/EntriesView';
import { ENTRY_WHEN } from '@/components/views/EntriesView';
import { inr, istDateTime } from '@/lib/format';
import { LEDGER_KIND, ledgerKind, type Tone as OldTone } from '@/lib/labels';
import * as v2 from '../ui';
import { BoxFailed } from '../dashboard/parts';

const PILL: Record<OldTone, v2.Tone> = { green: 'ok', gold: 'wait', blue: 'earn', red: 'bad', grey: 'mut' };

/** Earnings entries (design v2). Same filters, paging and spreadsheet link as the old page; `d` null = the read failed. */
export function EntriesV2({ d, when, kind, exportHref }: { d: EntriesData | null; when: EntriesData['when']; kind: string | null; exportHref: string }) {
  const qs = (over: Record<string, string | null>) => {
    const p = new URLSearchParams();
    for (const [k, v] of Object.entries({ when, kind, ...over })) if (v) p.set(k, v);
    return `/money/entries?${p.toString()}`;
  };
  const whenLabel = ENTRY_WHEN.find((w) => w.key === when)?.label ?? '';
  const kindLabel = kind ? ledgerKind(kind).label : 'All types';
  const sum = d ? d.entries.reduce((a, l) => a + l.amount, 0) : 0;

  return (
    <>
      <v2.PageHeader
        title="Earnings entries"
        sub="Every rupee TaskDrop has earned, one line per earning, with the task it came from."
        crumbs={[{ label: 'Money', href: '/money' }, { label: 'Earnings & held money', href: '/money' }, { label: 'Entries' }]}
        right={
          <a className="v2-btn sm" href={exportHref} download title="Every line for the time and type chosen below. Each download is written to the audit log.">
            Download spreadsheet
          </a>
        }
      />
      <v2.Tabs label="When" items={ENTRY_WHEN.map((w) => ({ href: qs({ when: w.key, before: null }), label: w.label, active: w.key === when }))} />
      <v2.Chips
        label="Type"
        items={[
          { href: qs({ kind: null, before: null }), label: 'All types', active: !kind },
          ...Object.entries(LEDGER_KIND).map(([k, v]) => ({ href: qs({ kind: k, before: null }), label: v.label, active: kind === k })),
        ]}
      />
      <v2.Card
        title={`${kindLabel} · ${whenLabel}`}
        sub={d?.entries.length ? `${d.entries.length} entr${d.entries.length === 1 ? 'y' : 'ies'} on this page, adding up to ${inr(sum)}.` : undefined}
      >
        {d ? (
          <>
            <v2.DataTable
              columns={[{ label: 'When' }, { label: 'Type' }, { label: 'Task' }, { label: 'Note' }, { label: 'Amount', right: true }]}
              empty={`Nothing here. No ${kind ? kindLabel.toLowerCase() : 'earnings'} were booked ${whenLabel === 'All time' ? 'yet' : `in ${whenLabel.toLowerCase()}`}.`}
              rows={d.entries.map((l) => {
                const k = ledgerKind(l.kind);
                return {
                  key: l.id,
                  href: l.taskId ? `/tasks/${l.taskId}` : qs({ kind: l.kind, before: null }),
                  cells: [istDateTime(l.at), <v2.Pill key="k" tone={PILL[k.tone]}>{k.label}</v2.Pill>, l.taskId ? (l.title ?? 'Task') : '—', l.note ?? '', inr(l.amount)],
                };
              })}
            />
            {!d.isFirstPage || d.olderCursor ? (
              <p className="small">
                {!d.isFirstPage ? <Link className="v2-btn sm" href={qs({ before: null })}>← Newest</Link> : null}{' '}
                {d.olderCursor ? <Link className="v2-btn sm" href={qs({ before: d.olderCursor })}>Older →</Link> : null}
              </p>
            ) : null}
          </>
        ) : (
          <BoxFailed />
        )}
      </v2.Card>
    </>
  );
}
