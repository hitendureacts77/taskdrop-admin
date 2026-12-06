/** The reason record_birth_date (user repo, migration 308) puts on an account the age check locked. */
export const isAgeLock = (reason: string | null | undefined): boolean => (reason ?? '').startsWith('Under the minimum age');
