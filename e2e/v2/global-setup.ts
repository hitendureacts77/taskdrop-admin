import { ensureStaff } from './lib/supa';
import { supabaseUrl } from './lib/env';

export default async function globalSetup() {
  supabaseUrl(); // throws unless the URL is the staging project
  await ensureStaff();
}
