import * as v2 from '@/components/v2/ui';
import { Confirm } from '@/components/v2/Confirm';
import { istDateTime } from '@/lib/format';
import type { Switch, SwitchKey } from '@/lib/admin-config';
import type { HistoryRow } from '@/lib/controls-history';
import type { SettingValue } from '@/lib/data/settings';
import type { StaffRole } from '@/lib/staff-roles';
import { v2SetDevOtp, v2SetMoneyPaused } from '@/lib/v2/settings-actions';
import type { AiUsageRead } from '@/lib/data/ai-helper';
import type { TaskAlertsRead } from '@/lib/data/task-alerts';
import { TaskAlertsV2 } from './TaskAlertsV2';
import { AiChatChecksV2, AiHelperNotice, AiHelperV2, type AiChatSettings } from './AiHelperV2';
import { SettingsHead } from './SettingsHead';
import { SwitchHistory } from './SwitchHistory';

const changed = (at: string | null | undefined) => (at ? `Last changed ${istDateTime(at)}` : 'Never changed');

/** v2 App switches (design setSwitches, F390–F396): developer sign-in as a red blocker, money switches, history. */
export function SwitchesV2({
  role,
  switches,
  withMfa,
  team,
  money,
  history,
  ai,
  taskAlerts,
  aiChat,
}: {
  role: StaffRole;
  switches: Record<SwitchKey, Switch>;
  withMfa: number | null;
  team: number;
  money: Record<'money_paused' | 'money_flow' | 'money_provider' | 'money_payout_rail', SettingValue>;
  history: { rows: HistoryRow[]; error: string | null };
  ai: AiUsageRead;
  taskAlerts: TaskAlertsRead;
  aiChat: AiChatSettings;
}) {
  const dev = switches.dev_otp_for_all;
  const paused = money.money_paused?.value === true;
  const flow = money.money_flow?.value === 'plan_b' ? 'Pay per task' : 'Not set';
  const providerValue = money.money_provider?.value;
  const provider =
    providerValue === 'taskdrop_account'
      ? "Plan B (TaskDrop's bank account holds the money)"
      : providerValue === 'razorpay_route'
        ? 'Razorpay Plan B (Razorpay holds the money)'
        : providerValue === 'simulated'
          ? 'Test (no real money)'
          : 'Not set';
  const railValue = money.money_payout_rail?.value;
  const rail = railValue === 'razorpayx' ? 'RazorpayX sends it' : railValue === 'manual_bank' ? 'Paid by hand from the bank (Payouts page)' : 'Not set';

  return (
    <>
      <SettingsHead active="/settings/switches" role={role} />
      {dev.on ? (
        <v2.Blocker title="Developer sign-in is ON.">Anyone can sign in to any phone number’s account. Switch it off before real people use TaskDrop.</v2.Blocker>
      ) : null}
      <AiHelperNotice read={ai} />
      <v2.Grid cols="main">
        <div className="wp8a-stack">
          <v2.Card title="App switches">
            <div className={`wp8a-swrow${dev.on ? ' blk' : ''}`}>
              <div className="tx">
                <b>Developer sign-in</b> <span className="v2-mono v2-muted wp8a-key">dev_otp_for_all</span>
                <div className="d">When on, every phone number signs in with an auto-filled code. Only for testing.</div>
                <div className="v2-muted wp8a-small">{changed(dev.updatedAt)}</div>
              </div>
              <Confirm
                action={v2SetDevOtp}
                hidden={{ on: String(!dev.on) }}
                label={dev.on ? 'Turn off developer sign-in' : 'Turn on developer sign-in'}
                asSwitch={{ on: dev.on, red: true }}
                tier={3}
                area="admin"
                word={dev.on ? 'OFF' : 'ON'}
                tone={dev.on ? 'pri' : 'danger'}
                title={dev.on ? 'Turn off developer sign-in?' : 'Turn on developer sign-in?'}
                body={<p>{dev.on ? 'People need a real SMS code again.' : 'Anyone can sign in to any account with an auto-filled code. Only for testing.'}</p>}
                reason={{ label: 'Why? (kept in the switch history)' }}
                confirmLabel={dev.on ? 'Turn off' : 'Turn on'}
              />
            </div>
            <div className="wp8a-swrow">
              <div className="tx">
                <b>Authenticator code for money actions</b> <v2.OffTag />
                <div className="d">
                  Two-step sign-in is planned for later. Until then money actions ask you to confirm, and the biggest ones ask you to type a word.
                  {withMfa !== null ? ` ${withMfa} of ${team} staff have an authenticator today.` : ''}
                </div>
                <div className="v2-muted wp8a-small">{changed(switches.admin_require_mfa.updatedAt)}</div>
              </div>
              <button type="button" className={`v2-tg${switches.admin_require_mfa.on ? ' on' : ''}`} role="switch" aria-checked={switches.admin_require_mfa.on} aria-label="Authenticator code for money actions" disabled title="Off for now: turn on later, after every staff member sets one up" />
            </div>
          </v2.Card>
          <AiHelperV2 read={ai} />
          <TaskAlertsV2 read={taskAlerts} />
          <AiChatChecksV2 s={aiChat} />
          <v2.Card
            title={
              <>
                Money switches <v2.NewTag />
              </>
            }
            sub="Already on the server; today they have no switch on screen."
          >
            <div className={`wp8a-swrow${paused ? ' blk' : ''}`}>
              <div className="tx">
                <b>Pause all money</b> <span className="v2-mono v2-muted wp8a-key">money_paused</span>
                <div className="d">
                  {paused ? 'Paused: nobody can pay, releases and refunds wait.' : 'Money is running. Turn on to stop payments, releases and refunds at once, for example if Razorpay has a problem.'}
                </div>
                <div className="v2-muted wp8a-small">{changed(money.money_paused?.updatedAt)}</div>
              </div>
              <Confirm
                action={v2SetMoneyPaused}
                hidden={{ paused: String(!paused) }}
                label={paused ? 'Resume money' : 'Pause all money'}
                asSwitch={{ on: paused, red: true }}
                tier={3}
                area="admin"
                word={paused ? 'RESUME' : 'PAUSE'}
                tone={paused ? 'pri' : 'danger'}
                title={paused ? 'Start money again?' : 'Pause all money?'}
                body={<p>{paused ? 'Payments, releases and refunds start again.' : 'Nobody can pay for a new job. Releases and refunds stop until you resume. Money already held stays safe.'}</p>}
                reason={{ label: 'Why? (kept in the switch history)' }}
                confirmLabel={paused ? 'Resume' : 'Pause money'}
              />
            </div>
            <div className="wp8a-swrow">
              <div className="tx">
                <b>How money flows</b> <span className="v2-mono v2-muted wp8a-key">money_flow</span>
                <div className="d">Pay per task (Plan B): the poster pays when hiring, the money waits at Razorpay, the worker gets it when the job is approved.</div>
              </div>
              <v2.Pill tone="ok">{flow}</v2.Pill>
            </div>
            <div className="wp8a-swrow">
              <div className="tx">
                <b>Payment provider</b> <span className="v2-mono v2-muted wp8a-key">money_provider</span>
                <div className="d">Where customers’ money is held while a task is under way. “Test” only fakes payments.</div>
              </div>
              <v2.Pill tone="wait">{provider}</v2.Pill>
            </div>
            <div className="wp8a-swrow">
              <div className="tx">
                <b>How workers are paid out</b> <span className="v2-mono v2-muted wp8a-key">money_payout_rail</span>
                <div className="d">By hand: staff send the money from the bank and type the UTR on the Payouts page. RazorpayX: it is sent automatically.</div>
              </div>
              <v2.Pill tone="wait">{rail}</v2.Pill>
            </div>
          </v2.Card>
        </div>
        <SwitchHistory rows={history.rows} error={history.error} />
      </v2.Grid>
    </>
  );
}
