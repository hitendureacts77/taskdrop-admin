import * as v2 from '@/components/v2/ui';
import type { SavedReply } from '@/lib/data/support';
import { staffCan, type StaffRole } from '@/lib/staff-roles';
import { deleteSavedReply, saveSavedReply } from '@/lib/v2/reply-actions';
import { Confirm } from '../Confirm';
import { SettingsHead } from './SettingsHead';

const MAX_ROWS = 30;

function Fields({ id, reply }: { id: string; reply?: SavedReply }) {
  return (
    <>
      <label htmlFor={`${id}-title`}>Title (what staff pick from the list)</label>
      <input id={`${id}-title`} name="title" defaultValue={reply?.title} required maxLength={80} autoComplete="off" />
      <label htmlFor={`${id}-body`}>Reply text</label>
      <textarea id={`${id}-body`} name="body" defaultValue={reply?.body} required maxLength={4000} rows={6} />
    </>
  );
}

/** Saved replies (E7): the short list staff can drop into a help request's reply box. Nothing here is ever sent by itself. */
export function SavedRepliesV2({ saved, role, under = 'settings' }: { under?: 'settings' | 'support'; saved: { rows: SavedReply[]; setup: boolean; error: string | null }; role: StaffRole }) {
  const canEdit = staffCan(role, 'people');
  return (
    <>
      {under === 'support' ? (
        <v2.PageHeader
          crumbs={[{ label: 'Help requests', href: '/support' }, { label: 'Saved replies' }]}
          title="Saved replies"
          sub="Texts you type again and again. Pick one above a help request’s reply box, change it if you like, then send."
        />
      ) : (
        <SettingsHead active="/settings/replies" role={role} sub="Texts you type again and again. Pick one above a help request’s reply box, change it if you like, then send." />
      )}
      {saved.setup ? <v2.SetupNotice what="Saved replies are not switched on in the database here." detail="support_saved_replies" /> : null}
      {saved.error ? <v2.ErrorState detail={saved.error} retryHref="/settings/replies" /> : null}
      {!saved.setup && !saved.error ? (
        <v2.Card
          title={`${saved.rows.length} saved repl${saved.rows.length === 1 ? 'y' : 'ies'}`}
          sub={`By title. At most ${MAX_ROWS}. Admin, Support and Sales can change them; every change is written to the audit log.`}
          right={
            saved.rows.length < MAX_ROWS ? (
              <Confirm
                action={saveSavedReply}
                label="Add a saved reply"
                tier={2}
                area="people"
                small
                title="Add a saved reply"
                body={<p>Staff will see it above the reply box. Don’t put a person’s name, phone number or other details in it.</p>}
                fields={<Fields id="new-reply" />}
                confirmLabel="Add"
              />
            ) : null
          }
        >
          {saved.rows.length ? (
            <ul className="wp5-list">
              {saved.rows.map((r) => (
                <li key={r.id} className="wp5-item">
                  <div className="wp5-body">
                    <div className="wp5-t">{r.title}</div>
                    <p className="wp5-pre">{r.body}</p>
                  </div>
                  {canEdit ? (
                    <div className="wp5-acts">
                      <Confirm
                        action={saveSavedReply}
                        hidden={{ replyId: r.id }}
                        label="Edit"
                        tier={2}
                        area="people"
                        small
                        tone="plain"
                        title={`Change “${r.title}”`}
                        fields={<Fields id={`reply-${r.id}`} reply={r} />}
                        confirmLabel="Save"
                      />
                      <Confirm
                        action={deleteSavedReply}
                        hidden={{ replyId: r.id }}
                        label="Remove"
                        tier={2}
                        area="people"
                        small
                        tone="plain"
                        title={`Remove “${r.title}”?`}
                        body={<p>It leaves the list. Replies already sent are not touched.</p>}
                        confirmLabel="Remove"
                      />
                    </div>
                  ) : null}
                </li>
              ))}
            </ul>
          ) : (
            <v2.Empty title="No saved replies yet" icon="inbox">
              <p className="v2-muted">Add the answers you give most often, such as how long a refund takes.</p>
            </v2.Empty>
          )}
        </v2.Card>
      ) : null}
    </>
  );
}
