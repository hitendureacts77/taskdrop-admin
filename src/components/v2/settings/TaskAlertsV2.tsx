import * as v2 from '@/components/v2/ui';
import { Confirm } from '@/components/v2/Confirm';
import { istDateTime } from '@/lib/format';
import type { TaskAlertsRead } from '@/lib/data/task-alerts';
import { minutesText } from '@/lib/task-alerts-types';
import { v2SetTaskAlerts } from '@/lib/v2/settings-actions';

const n = (x: number) => x.toLocaleString('en-IN');

/** v2 "Task alerts" card: kill switch, today's numbers and the fair test of the last 14 days. No names or ids. */
export function TaskAlertsV2({ read }: { read: TaskAlertsRead }) {
  const a = read.alerts;
  if (!a) {
    return (
      <v2.Card title="Task alerts">
        <div className="wp8a-swrow">
          <div className="tx">{read.error ? (/full admin/i.test(read.error) ? 'Only a full admin on a recent sign-in can see this. If you are one, sign out and sign in again.' : 'Task alerts could not be read just now. Try again in a moment.') : 'Task alerts are not set up on this database yet.'}</div>
        </div>
      </v2.Card>
    );
  }
  const reason = { label: 'Why? (kept in the switch history)' };
  return (
    <v2.Card title="Task alerts" sub="Tells workers about a new task they fit (same kind of work, within 10 km or online, active in the last 7 days). At most 3 a day each.">
      <div className="wp8a-swrow">
        <div className="tx">
          <b>Alert workers about new tasks</b>
          <div className="d">{a.on ? 'On: workers who fit a new task get a push.' : 'Off: no task alerts are sent.'}</div>
          <div className="v2-muted wp8a-small">{a.changedAt ? `Last changed ${istDateTime(a.changedAt)}` : 'Never changed'}</div>
        </div>
        <Confirm
          action={v2SetTaskAlerts}
          hidden={{ on: String(!a.on) }}
          label={a.on ? 'Turn off task alerts' : 'Turn on task alerts'}
          asSwitch={{ on: a.on }}
          tier={2}
          area="admin"
          tone="pri"
          title={a.on ? 'Turn off task alerts?' : 'Turn on task alerts?'}
          body={<p>{a.on ? 'No new alerts go out at once. Workers still see tasks in the app.' : 'Workers who fit a new task get a push again, at most 3 a day each.'}</p>}
          reason={reason}
          confirmLabel={a.on ? 'Turn off' : 'Turn on'}
        />
      </div>

      <div className="wp8a-swrow">
        <div className="tx">
          <b>Today</b>
          <div className="d">Alerts sent today: {n(a.today.alertsSent)}</div>
          <div className="d">Tasks alerted today: {n(a.today.tasksAlerted)}</div>
          <div className="d">Tasks held back today (fair test): {n(a.today.tasksHeldBack)}</div>
          <div className="d">Waiting for 8 am: {n(a.today.tasksWaiting)}</div>
        </div>
      </div>

      <div className="wp8a-swrow">
        <div className="tx">
          <b>Fair test, last 14 days</b>
          <div className="d">
            Median time to first offer: alerted {minutesText(a.last14.medianMinAlerted)} · held back {minutesText(a.last14.medianMinHeld)}
          </div>
          <div className="d">
            Tasks alerted: {n(a.last14.tasksAlerted)} · tasks held back: {n(a.last14.tasksHeldBack)}
          </div>
          <div className="d">Workers with alerts on: {n(a.workersOn)}</div>
          <div className="d">Held back: {n(a.holdbackPct)}% of tasks</div>
        </div>
      </div>
    </v2.Card>
  );
}
