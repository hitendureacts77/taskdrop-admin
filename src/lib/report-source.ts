/** Who filed a report (migration 313): a person, the chat rules, or the AI check. Pure, so it can be tested. */
export type ReportSource = 'person' | 'rules' | 'ai';

export function reportSource(v: unknown, reporterId: string | null): ReportSource {
  if (v === 'rules' || v === 'ai') return v;
  if (v === 'person') return 'person';
  return reporterId ? 'person' : 'rules';
}

export function sourceLabel(s: ReportSource): string | null {
  if (s === 'rules') return "Flagged by TaskDrop's chat check";
  if (s === 'ai') return 'Flagged by the AI check';
  return null;
}

/** Splits " · AI agrees (high): ..." / " · AI doubts: ..." off a reason. `verdict` is null when there is none. */
export function splitAiVerdict(reason: string): { main: string; verdict: string | null; kind: 'agrees' | 'doubts' | null } {
  const m = /\s*·\s*(AI (agrees|doubts)\b.*)$/s.exec(reason);
  if (!m) return { main: reason, verdict: null, kind: null };
  return { main: reason.slice(0, m.index), verdict: (m[1] ?? '').trim(), kind: m[2] === 'doubts' ? 'doubts' : 'agrees' };
}
