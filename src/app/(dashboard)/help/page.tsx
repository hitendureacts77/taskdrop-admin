import * as v2 from '@/components/v2/ui';
import { requireAdmin } from '@/lib/data';
import { hiddenFrom, JOBS, LOOK_ALL, LOOK_ALL_MONEY_NOTE, LOOK_SALES, ROLE_ROWS, SITUATIONS, WORDS } from '@/lib/how-admin-works';

export const metadata = { title: 'How your admin works' };

export default async function HelpPage() {
  const me = await requireAdmin();
  const sales = me.staffRole === 'sales';
  const jobs = JOBS.filter((j) => !hiddenFrom(me.staffRole, j.need));
  return (
    <div className="v2-howto">
      <v2.PageHeader title="How your admin works" sub="The everyday jobs, who can do what, and what happens when something goes wrong." crumbs={[{ label: 'Help' }]} />

      <h2 id="jobs">Your everyday jobs</h2>
      <p>Find the job, then follow the clicks. The last column says who can do it.</p>
      <div className="v2-tablewrap">
        <table>
          <thead>
            <tr>
              <th>Job</th>
              <th>Where to click</th>
              <th>Who</th>
            </tr>
          </thead>
          <tbody>
            {jobs.map((j) => (
              <tr key={j.job}>
                <td>
                  <b>{j.job}</b>
                  <br />
                  {j.how}
                </td>
                <td>{j.path}</td>
                <td>{j.who}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <h2 id="roles">Who can do what</h2>
      <p>You are signed in as <b>{ROLE_ROWS.find((r) => r.role.toLowerCase() === me.staffRole)?.role ?? me.staffRole}</b>. A button you may not use is greyed out and says why.</p>
      <p>{sales ? LOOK_SALES : LOOK_ALL + LOOK_ALL_MONEY_NOTE}</p>
      <div className="v2-tablewrap">
        <table>
          <thead>
            <tr>
              <th>Role</th>
              <th>Can change</th>
            </tr>
          </thead>
          <tbody>
            {ROLE_ROWS.map((r) => (
              <tr key={r.role}>
                <td><b>{r.role}</b></td>
                <td>{r.change.filter((p) => !(sales && p.money)).map((p) => p.text).join('. ')}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <h2 id="happens">What happens when...</h2>
      <dl>
        {SITUATIONS.map((s) => {
          const answers = s.answers.filter((a) => !(sales && a.money));
          if (!answers.length) return null;
          return (
            <div key={s.when}>
              <dt>{s.when}</dt>
              <dd>
                <ul>
                  {answers.map((a) => (
                    <li key={a.text}>{a.text}</li>
                  ))}
                </ul>
              </dd>
            </div>
          );
        })}
      </dl>

      <h2 id="words">Words we use</h2>
      <dl>
        {WORDS.filter((w) => !(sales && w.money)).map((w) => (
          <div key={w.word}>
            <dt>{w.word}</dt>
            <dd>{w.means}</dd>
          </div>
        ))}
      </dl>
    </div>
  );
}
