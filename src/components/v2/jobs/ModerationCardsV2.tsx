import * as v2 from '@/components/v2/ui';
import { Confirm } from '@/components/v2/Confirm';
import { hideTask, setTaskCategory, unhideTask } from '@/lib/growth-actions';

/**
 * The job page's Visibility and Category cards in v2. Same actions as the old cards (views/ModerationViews.tsx, still
 * used with the gate off), but through Confirm, so a role that may not moderate (Viewer, Finance) sees them locked
 * like every other v2 button (test report B4). The server actions still check the role.
 */
export function HideTaskCardV2({ taskId, state }: { taskId: string; state: { hidden: boolean; reason: string | null; setup: boolean } }) {
  if (state.setup) return null;
  return (
    <v2.Card title="Visibility" sub={state.hidden ? 'Hidden from everyone except the customer who posted it and admins.' : 'Everyone who could see this task can see it.'}>
      {state.hidden ? (
        <>
          <p className="small">Why it is hidden: {state.reason}</p>
          <Confirm
            action={unhideTask}
            hidden={{ taskId }}
            label="Make visible again"
            tier={2}
            area="people"
            tone="plain"
            title="Show this task again?"
            body={<p>Anyone who could see it before can see it again. Money and status are not touched.</p>}
            confirmLabel="Make visible"
          />
        </>
      ) : (
        <Confirm
          action={hideTask}
          hidden={{ taskId }}
          label="Hide this task"
          tier={2}
          area="people"
          tone="danger"
          title="Hide this task?"
          body={<p>It disappears from search and lists for everyone except the customer who posted it and admins. Money, offers and status are not touched, and you can show it again any time.</p>}
          reason={{ label: 'Why' }}
          confirmLabel="Hide it"
        />
      )}
    </v2.Card>
  );
}

/** Fix a wrong category on a job. Money and status are not touched. */
export function TaskCategoryCardV2({ taskId, category }: { taskId: string; category: string | null }) {
  return (
    <v2.Card title="Category" sub={category ? `Filed under ${category}.` : 'This task has no category.'}>
      <Confirm
        action={setTaskCategory}
        hidden={{ taskId }}
        label="Change category"
        tier={2}
        area="people"
        tone="plain"
        title="Change this task’s category?"
        body={<p>Where the task appears in search and category lists changes. Money, offers and status are not touched, and the change is written to the audit log.</p>}
        fields={
          <>
            <label htmlFor={`wp-cat-${taskId}`}>Category</label>
            <input id={`wp-cat-${taskId}`} name="category" defaultValue={category ?? ''} required maxLength={100} autoComplete="off" />
          </>
        }
        confirmLabel="Change it"
      />
    </v2.Card>
  );
}
