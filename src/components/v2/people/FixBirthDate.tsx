import { BIRTH_DATE_RULE, BirthDateFields } from '@/components/BirthDateFields';
import { fixBirthDate } from '@/lib/crm-actions';
import { Confirm } from '../Confirm';

/** Support corrects a wrong birth date: for the open person, or for a number or email when nobody is open. */
export function FixBirthDate({ userId }: { userId?: string }) {
  return (
    <Confirm
      action={fixBirthDate}
      hidden={userId ? { userId } : undefined}
      label="Fix a wrong birth date"
      tier={2}
      area="people"
      tone="plain"
      small={!userId}
      title="Fix a wrong birth date?"
      body={<p>They can sign in again. {BIRTH_DATE_RULE}</p>}
      fields={<BirthDateFields contact={!userId} />}
      reason={{ label: 'How did you check their age?', placeholder: 'e.g. saw their ID' }}
      confirmLabel="Save birth date"
    />
  );
}
