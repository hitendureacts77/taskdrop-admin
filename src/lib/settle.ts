/** Runs one dashboard read on its own: a failure is logged (reason only) and becomes null, so one box can fail alone. */
export async function settle<T>(label: string, read: Promise<T>): Promise<T | null> {
  try {
    return await read;
  } catch (e) {
    console.error(`Dashboard read failed (${label}):`, e instanceof Error ? e.message : 'unknown error');
    return null;
  }
}
