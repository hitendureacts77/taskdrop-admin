 
/**
 * Reads the keys the harness needs from the git-ignored env files that already exist on this
 * computer. Never prints a value. Refuses to run against anything but the STAGING project.
 *
 *   1. ./.env.local in this worktree (written for the local admin build)
 *   2. ../Taskdrop administrator/.env.local
 *   3. ../Taskdrop user/.env.all-secrets (only the non-PROD_ names are read)
 */
import fs from 'node:fs';
import path from 'node:path';

export const STAGING_REF = 'wjxvingpfbfvkfqhrguj';

const ROOT = path.resolve(__dirname, '..', '..', '..');
const SOURCES = [
  path.join(ROOT, '.env.local'),
  path.join(ROOT, '..', 'Taskdrop administrator', '.env.local'),
  path.join(ROOT, '..', 'Taskdrop user', '.env.all-secrets'),
];

function parse(file: string): Record<string, string> {
  if (!fs.existsSync(file)) return {};
  const out: Record<string, string> = {};
  for (const line of fs.readFileSync(file, 'utf8').split(/\r?\n/)) {
    const m = /^([A-Z0-9_]+)=(.*)$/.exec(line);
    const name = m?.[1];
    if (!m || !name || name.startsWith('PROD_')) continue;
    out[name] = (m[2] ?? '').replace(/^"|"$/g, '');
  }
  return out;
}

let cached: Record<string, string> | null = null;
function all(): Record<string, string> {
  if (cached) return cached;
  const merged: Record<string, string> = {};
  for (const f of SOURCES.reverse()) Object.assign(merged, parse(f));
  SOURCES.reverse();
  cached = merged;
  return merged;
}

export function need(name: string): string {
  const v = process.env[name] || all()[name];
  if (!v) throw new Error(`e2e/v2: ${name} is not set in any env file`);
  return v;
}

export function supabaseUrl(): string {
  const url = need('NEXT_PUBLIC_SUPABASE_URL');
  if (!url.includes(STAGING_REF)) throw new Error('e2e/v2 refuses to run: the Supabase URL is not the staging project');
  return url;
}

export const anonKey = () => need('NEXT_PUBLIC_SUPABASE_ANON_KEY');
export const serviceKey = () => need('SUPABASE_SERVICE_ROLE_KEY');
export const gatewaySecret = () => process.env.API_GATEWAY_SECRET || all().API_GATEWAY_SECRET || '';

/** The local admin production build (npx next start). */
export const ADMIN_URL = process.env.ADMIN_V2_URL || 'http://localhost:3001';
/** The customer web export served locally (see README). */
export const CUSTOMER_URL = process.env.CUSTOMER_V2_URL || 'http://localhost:8131';
