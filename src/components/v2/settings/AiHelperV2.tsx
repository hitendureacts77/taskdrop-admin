import * as v2 from '@/components/v2/ui';
import { Confirm } from '@/components/v2/Confirm';
import { istDateTime } from '@/lib/format';
import type { AiUsageRead } from '@/lib/data/ai-helper';
import { v2SetAiBlocked, v2SetAiChatCap, v2SetAiChatSwitch, v2SetAiHelper, v2SetAiLimits } from '@/lib/v2/settings-actions';

const n = (x: number) => x.toLocaleString('en-IN');

/** The notice at the top of the switches page when today's free limit is used up (or the provider refused). */
export function AiHelperNotice({ read }: { read: AiUsageRead }) {
  const u = read.usage;
  if (!u) return null;
  if (u.today.capReached) {
    return (
      <v2.Blocker title="Today’s free AI limit is used up.">
        AI help is off until midnight and the app is using its own rules. Nothing was charged. To allow more today, buy credits from your AI provider and then raise the limit below.
      </v2.Blocker>
    );
  }
  if (u.today.providerRefused) {
    return (
      <v2.Note tone="gold" title="The AI provider refused some calls today.">
        Its own free limit may be used up. Nothing was charged.
      </v2.Note>
    );
  }
  return null;
}

export type AiChatSettings = { checkOn: boolean; cap: number; briefOn: boolean };

/** Reads the three migration-314 settings; a missing row means the migration default (on, 200, on). */
export function parseAiChatSettings(v: Record<string, { value: unknown } | null>): AiChatSettings {
  const bool = (x: unknown) => (x === false || x === 'false' ? false : true);
  const cap = Number(v.ai_chat_daily_cap?.value);
  return { checkOn: bool(v.ai_chat_check_on?.value), cap: Number.isFinite(cap) && cap >= 0 ? Math.floor(cap) : 200, briefOn: bool(v.ai_brief_on?.value) };
}

/** AI layer for the chat check and the morning brief. Rules always run; these only switch the AI on or off. */
export function AiChatChecksV2({ s }: { s: AiChatSettings }) {
  const reason = { label: 'Why? (kept in the switch history)' };
  const sw = (key: string, on: boolean, label: string, hint: string) => (
    <div className="wp8a-swrow">
      <div className="tx">
        <b>{label}</b>
        <div className="d">{hint}</div>
      </div>
      <Confirm
        action={v2SetAiChatSwitch}
        hidden={{ key, on: String(!on) }}
        label={on ? `Turn off: ${label}` : `Turn on: ${label}`}
        asSwitch={{ on }}
        tier={2}
        area="admin"
        tone="pri"
        title={on ? 'Turn this AI check off?' : 'Turn this AI check on?'}
        body={<p>{on ? 'The rules still run. Only the AI layer stops.' : 'The AI layer works again, within the daily limit.'}</p>}
        reason={reason}
        confirmLabel={on ? 'Turn off' : 'Turn on'}
      />
    </div>
  );
  return (
    <v2.Card title="AI chat check and morning brief" sub="Rules always run. These only turn the AI layer on or off.">
      {sw('ai_chat_check_on', s.checkOn, 'Check chats for payments outside TaskDrop (AI second opinion)', s.checkOn ? 'On: the AI gives a second opinion on what the rules caught.' : 'Off: only the rules check chats.')}
      <div className="wp8a-swrow">
        <div className="tx">
          <b>AI chat checks a day</b>
          <div className="d">{n(s.cap)} a day (0 to 100,000). It also counts toward the free AI limit above. Nobody in the app notices; the rules keep running at the limit.</div>
        </div>
        <Confirm
          action={v2SetAiChatCap}
          label="Change"
          small
          tier={2}
          area="admin"
          tone="plain"
          title="Change AI chat checks a day?"
          body={<p>The new number counts from now. At the limit the AI stops for the day and the rules keep running.</p>}
          fields={
            <>
              <label htmlFor="ai-chat-cap">AI chat checks a day (0 to 100,000)</label>
              <input id="ai-chat-cap" className="wp8a-num" name="cap" type="number" min={0} max={100000} step={1} defaultValue={s.cap} required />
            </>
          }
          reason={reason}
          confirmLabel="Save"
        />
      </div>
      {sw('ai_brief_on', s.briefOn, 'AI note on the morning brief', s.briefOn ? 'On: the brief gets a short AI note on its numbers.' : 'Off: the brief has the numbers only.')}
    </v2.Card>
  );
}

/** v2 "AI helper" card: off switch, today's use, limits and the heaviest users. */
export function AiHelperV2({ read }: { read: AiUsageRead }) {
  const title = (
    <>
      AI helper <v2.NewTag />
    </>
  );
  const u = read.usage;
  if (!u) {
    return (
      <v2.Card title={title}>
        <div className="wp8a-swrow">
          <div className="tx">{read.error ? (/full admin/i.test(read.error) ? 'Only a full admin on a recent sign-in can see this. If you are one, sign out and sign in again.' : 'The AI helper could not be read just now. Try again in a moment.') : 'The AI helper is not set up on this database yet.'}</div>
        </div>
      </v2.Card>
    );
  }
  const pct = u.totalCap > 0 ? Math.min(100, Math.round((u.today.calls / u.totalCap) * 100)) : 0;
  const topIds = new Set(u.top.map((t) => t.userId));
  const extraBlocked = u.blocked.filter((b) => !topIds.has(b.userId));
  const reason = { label: 'Why? (kept in the switch history)' };

  const personButton = (id: string, name: string, blocked: boolean) => (
    <Confirm
      action={v2SetAiBlocked}
      hidden={{ user: id, blocked: String(!blocked) }}
      label={blocked ? 'Allow AI again' : 'Stop AI for this person'}
      small
      tier={2}
      area="admin"
      tone={blocked ? 'pri' : 'plain'}
      title={blocked ? `Allow AI again for ${name}?` : `Stop AI for ${name}?`}
      body={<p>{blocked ? 'The AI helper works for this person again.' : 'The app uses its own rules for this person. They see no error.'}</p>}
      reason={reason}
      confirmLabel={blocked ? 'Allow again' : 'Stop AI'}
    />
  );

  return (
    <v2.Card title={title} sub="Free allowance only. Cost stays zero.">
      <div className="wp8a-swrow">
        <div className="tx">
          <b>AI writes posts and finds work</b>
          <div className="d">{u.on ? 'On: the app uses AI to write posts and to suggest task searches. Turn it off to undo.' : 'Off: the app uses its own rules, as before. Nobody sees an error.'}</div>
          <div className="v2-muted wp8a-small">{u.changedAt ? `Last changed ${istDateTime(u.changedAt)}` : 'Never changed'}</div>
        </div>
        <Confirm
          action={v2SetAiHelper}
          hidden={{ on: String(!u.on) }}
          label={u.on ? 'Turn off the AI helper' : 'Turn on the AI helper'}
          asSwitch={{ on: u.on }}
          tier={2}
          area="admin"
          tone="pri"
          title={u.on ? 'Turn off the AI helper?' : 'Turn on the AI helper?'}
          body={<p>{u.on ? 'The app goes back to its own rules at once. Nobody sees an error.' : 'The app uses AI again, within the limits below.'}</p>}
          reason={reason}
          confirmLabel={u.on ? 'Turn off' : 'Turn on'}
        />
      </div>

      <div className="wp8a-swrow">
        <div className="tx">
          <b>Used today</b>
          <div className="d">
            {n(u.today.calls)} of {n(u.totalCap)} free calls · {n(u.today.people)} {u.today.people === 1 ? 'person' : 'people'}
          </div>
          <div className={`wp8a-meter${u.today.capReached ? ' hot' : ''}`} role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100} aria-label="Free AI calls used today">
            <i style={{ width: `${pct}%` }} />
          </div>
          <div className="v2-muted wp8a-small">At {n(u.totalCap)} the AI stops by itself until midnight (India time). Cost stays zero.</div>
        </div>
      </div>

      <div className="wp8a-swrow">
        <div className="tx">
          <b>Limit for one person a day</b>
          <div className="d">{n(u.userCap)} uses</div>
        </div>
      </div>
      <div className="wp8a-swrow">
        <div className="tx">
          <b>Free calls a day for the whole app</b>
          <div className="d">{n(u.totalCap)} calls</div>
          <div className="v2-muted wp8a-small">Keep this at or below your AI provider’s free allowance. Raise it only after you buy credits.</div>
        </div>
        <Confirm
          action={v2SetAiLimits}
          label="Change limits"
          small
          tier={2}
          area="admin"
          tone="plain"
          title="Change the AI limits?"
          body={<p>The new numbers count from now. At the app limit the AI stops by itself until midnight.</p>}
          fields={
            <>
              <label htmlFor="ai-user-cap">Limit for one person a day (1 to 100)</label>
              <input id="ai-user-cap" className="wp8a-num" name="user_cap" type="number" min={1} max={100} step={1} defaultValue={u.userCap} required />
              <label htmlFor="ai-total-cap">Free calls a day for the whole app (1 to 100,000)</label>
              <input id="ai-total-cap" className="wp8a-num" name="total_cap" type="number" min={1} max={100000} step={1} defaultValue={u.totalCap} required />
              <p className="v2-muted wp8a-small">Keep the app limit at or below your AI provider’s free allowance. Raise it only after you buy credits.</p>
            </>
          }
          reason={reason}
          confirmLabel="Save limits"
        />
      </div>

      <div className="wp8a-swrow" style={{ display: 'block' }}>
        <b>Heaviest users today</b>
        {u.top.length === 0 && extraBlocked.length === 0 ? (
          <div className="d v2-muted">Nobody has used AI today.</div>
        ) : (
          <>
            {u.top.map((t) => (
              <div key={t.userId} className="wp8a-swrow">
                <div className="tx">
                  {t.name}{' '}
                  <span className="v2-muted">
                    {n(t.n)} of {n(u.userCap)}
                  </span>{' '}
                  {t.n >= u.userCap ? <v2.Pill tone="bad">At limit</v2.Pill> : null} {t.blocked ? <v2.Pill tone="danger">Stopped</v2.Pill> : null}
                </div>
                {personButton(t.userId, t.name, t.blocked)}
              </div>
            ))}
            {extraBlocked.length ? <div className="v2-muted wp8a-small">Stopped, not among today’s heaviest</div> : null}
            {extraBlocked.map((b) => (
              <div key={b.userId} className="wp8a-swrow">
                <div className="tx">
                  {b.name} <v2.Pill tone="danger">Stopped</v2.Pill>
                </div>
                {personButton(b.userId, b.name, true)}
              </div>
            ))}
          </>
        )}
      </div>
    </v2.Card>
  );
}
