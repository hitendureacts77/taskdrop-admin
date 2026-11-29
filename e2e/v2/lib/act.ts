/* eslint-disable @typescript-eslint/no-explicit-any -- test harness reading loose JSON from the API and database */
/**
 * Helpers for parts (b) and (c): drive a v2 Confirm box, get the customer web app ready,
 * read the admin audit log, and record each check (feature, F-ID, direction, verdict, evidence)
 * into test-results/flows.json for the report.
 */
import fs from 'node:fs';
import path from 'node:path';
import type { Locator, Page } from '@playwright/test';
import { SHOTS } from './fixtures';
import { service } from './supa';

export type ConfirmResult = { ok: boolean; message: string };

/**
 * Clicks a Confirm trigger, fills the reason and the confirm word, optionally fills extra fields,
 * presses the box's confirm button and returns the toast (or the error in the box).
 */
export async function confirmAct(
  page: Page,
  trigger: Locator,
  opts: { reason?: string; word?: string; fill?: (modal: Locator) => Promise<unknown> } = {},
): Promise<ConfirmResult> {
  await trigger.scrollIntoViewIfNeeded();
  await trigger.click();
  const modal = page.locator('.v2-modal').last();
  const opened = await modal.waitFor({ state: 'visible', timeout: 5_000 }).then(() => true, () => false);
  if (opened) {
    if (opts.fill) await opts.fill(modal);
    const reason = modal.locator('textarea[name="reason"]');
    if (await reason.count()) await reason.fill(opts.reason ?? 'e2e v2 test: reversible test step on staging');
    // Any other required box left empty (a note, a why) gets a plain test sentence.
    const req = modal.locator('textarea[required], input[required]:not([type="hidden"]):not(.word)');
    for (let i = 0; i < (await req.count()); i++) {
      const f = req.nth(i);
      if (!(await f.inputValue().catch(() => 'x'))) await f.fill('e2e v2 test step on staging').catch(() => {});
    }
    const word = modal.locator('input.word');
    if (await word.count()) {
      const want = opts.word ?? (await modal.locator('label:has(input.word), label').filter({ hasText: 'to confirm' }).locator('b').first().innerText().catch(() => ''));
      await word.fill(want);
    }
    // Keep every toast that shows, even one that is gone again before the box has closed (pass 2).
    await page.evaluate(() => {
      const w = window as unknown as { __toasts?: string[]; __toastObs?: MutationObserver };
      w.__toasts = [];
      w.__toastObs?.disconnect();
      w.__toastObs = new MutationObserver(() => {
        for (const el of Array.from(document.querySelectorAll('.v2-toast'))) {
          const t = `${el.classList.contains('bad') ? 'BAD:' : ''}${(el as HTMLElement).innerText}`;
          if (!w.__toasts!.includes(t)) w.__toasts!.push(t);
        }
      });
      w.__toastObs.observe(document.body, { childList: true, subtree: true, characterData: true });
    }).catch(() => {});
    await modal.locator('.mf button[type="submit"]').click();
    // Wait for the box to close (success) or show an error.
    const done = await Promise.race([
      modal.waitFor({ state: 'detached', timeout: 90_000 }).then(() => 'closed'),
      modal.locator('p.err').filter({ hasText: /\S/ }).waitFor({ timeout: 90_000 }).then(() => 'error'),
    ]).catch(() => 'timeout');
    if (done === 'error' || done === 'timeout') {
      const msg = done === 'error' ? await modal.locator('p.err').innerText() : 'no answer within 90 s';
      await modal.locator('.mf button', { hasText: 'Cancel' }).click().catch(() => {});
      return { ok: false, message: msg };
    }
  }
  const toast = page.locator('.v2-toast').last();
  const seen = await toast.waitFor({ timeout: 30_000 }).then(() => true, () => false);
  if (!seen) {
    const caught = await page.evaluate(() => (window as unknown as { __toasts?: string[] }).__toasts ?? []).catch(() => [] as string[]);
    if (caught.length) {
      const last = caught[caught.length - 1]!.replace(/\s*(Undo|×)\s*/g, ' ').trim();
      return { ok: !last.startsWith('BAD:'), message: `${last.replace(/^BAD:/, '')} (toast seen briefly)` };
    }
    return { ok: opened, message: opened ? 'box closed, no toast' : 'no box and no toast' };
  }
  const text = (await toast.innerText()).replace(/\s*(Undo|×)\s*/g, ' ').trim();
  const bad = await toast.evaluate((el) => el.classList.contains('bad'));
  return { ok: !bad, message: text };
}

/** Closes the staging card and answers the consent bar with "Essential only" on the customer web app. */
export async function customerReady(page: Page) {
  await page.waitForLoadState('domcontentloaded');
  for (let i = 0; i < 6; i++) {
    await page.waitForTimeout(1500);
    for (const name of ['Got it', 'Essential only']) {
      const b = page.getByRole('button', { name, exact: true }).first();
      if (await b.isVisible().catch(() => false)) await b.click().catch(() => {});
    }
  }
}

/** Newest admin_audit_log rows for an action since a moment. */
export async function auditSince(since: string, filter: { action?: RegExp; target?: string } = {}) {
  const { data } = await service().from('admin_audit_log').select('at, actor, action, target_table, target_id, before, after, detail').gte('at', new Date(Date.parse(since) - 90_000).toISOString()).order('at', { ascending: false }).limit(50);
  return (data ?? []).filter((r: any) => (!filter.action || filter.action.test(r.action)) && (!filter.target || String(r.target_id) === filter.target));
}

export async function shot(page: Page, area: string, name: string): Promise<string> {
  const file = path.join(SHOTS, area, 'flows', `${name}.png`);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  await page.screenshot({ path: file, fullPage: false }).catch(() => {});
  return path.relative(path.resolve(__dirname, '..'), file).replace(/\\/g, '/');
}

export type Verdict = 'PASS' | 'FAIL' | 'BLOCKED';
export type FlowRow = { area: string; feature: string; fid: string; direction: 'admin→customer' | 'customer→admin' | 'admin' | 'role'; verdict: Verdict; evidence: string };

const FLOWS = path.resolve(__dirname, '..', 'results', 'flows.json');

/** Appends one checked row for the report. */
export function record(row: FlowRow) {
  fs.mkdirSync(path.dirname(FLOWS), { recursive: true });
  const prev: FlowRow[] = fs.existsSync(FLOWS) ? JSON.parse(fs.readFileSync(FLOWS, 'utf8')) : [];
  const keep = prev.filter((p) => !(p.area === row.area && p.feature === row.feature && p.direction === row.direction));
  fs.writeFileSync(FLOWS, JSON.stringify([...keep, row], null, 1));
}

/**
 * Runs one check: records PASS when fn resolves, FAIL with the error when it throws, or BLOCKED
 * when fn throws Blocked. Never throws itself unless strict (so one area's checks all run).
 */
export class Blocked extends Error {}
export async function check(row: Omit<FlowRow, 'verdict' | 'evidence'>, fn: () => Promise<string>): Promise<Verdict> {
  try {
    const evidence = await fn();
    record({ ...row, verdict: 'PASS', evidence });
    return 'PASS';
  } catch (e) {
    const blocked = e instanceof Blocked;
    record({ ...row, verdict: blocked ? 'BLOCKED' : 'FAIL', evidence: String((e as Error).message ?? e).slice(0, 400) });
    return blocked ? 'BLOCKED' : 'FAIL';
  }
}

export function assert(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(msg);
}

/**
 * The one button named `button` inside the smallest block that also holds `text` (a row, a card).
 * Refuses (throws) when that block holds more than one such button, so a check can never act on
 * someone else's row by mistake.
 */
export async function buttonNear(page: Page, text: string, button: string | RegExp): Promise<Locator> {
  const btn = page.getByRole('button', { name: button });
  // A row that streams in after network-idle (busy staging) is waited for, not missed (pass 2).
  await page.getByText(text).first().waitFor({ timeout: 20_000 }).catch(() => {});
  const blocks = page.locator('li, tr, article, section, div, form').filter({ hasText: text }).filter({ has: btn });
  const n = await blocks.count();
  if (!n) throw new Error(`no "${String(button)}" button near "${text}"`);
  const block = blocks.nth(n - 1);
  const inside = block.getByRole('button', { name: button });
  const k = await inside.count();
  if (k !== 1) throw new Error(`refused: ${k} "${String(button)}" buttons in the block around "${text}" (could hit another row)`);
  return inside;
}
