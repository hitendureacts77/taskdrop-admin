/** The inputs of "Fix a wrong birth date", used in both admin designs. `contact`: no person is open, so ask who. */
export function BirthDateFields({ contact = false, inputClass, labelClass }: { contact?: boolean; inputClass?: string; labelClass?: string }) {
  return (
    <>
      {contact ? (
        <label className={labelClass}>
          <span>Phone or email they sign in with</span>
          <input className={inputClass} name="contact" type="text" inputMode="email" autoComplete="off" required maxLength={254} placeholder="Whole number or address" />
        </label>
      ) : null}
      <label className={labelClass}>
        <span>Their real date of birth</span>
        <input className={inputClass} name="birthDate" type="date" min="1900-01-01" required />
      </label>
    </>
  );
}

export const BIRTH_DATE_RULE = 'Only after you checked their age, for example with an ID. An under-18 date is refused.';
