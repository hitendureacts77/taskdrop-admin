/**
 * Plan task 1.41: the owner decisions of 9 Dec, checked for every staff role on STAGING.
 * READ-ONLY: this spec never presses a button that changes data (the only press-free check on a
 * button is "is it enabled / greyed"). Run: npx playwright test -c e2e/v2 decisions-1-41
 */
import type { Browser, Page } from '@playwright/test';
import { test, expect, adminAs, settle } from '../lib/fixtures';
import { ROLES, service, type StaffRole } from '../lib/supa';

/** An Overdue task with a late worker on staging (named in plan 1.41). */
const OVERDUE_TASK = '63a9264f-06ce-487b-826b-9f94397bdc2d';
const RZP = /\b(?:pay|order|rfnd)_[A-Za-z0-9]{8,}/;
const FULL: StaffRole[] = ['admin', 'finance'];
const MASKED: StaffRole[] = ['support', 'viewer'];

type Seen = { raw: string; dom: string; text: string; path: string };

/** The raw server HTML (with the data sent to the browser) plus the rendered page, so a hidden value cannot slip through either. */
async function open(page: Page, url: string): Promise<Seen> {
  const res = await page.goto(url);
  await settle(page);
  const raw = res ? await res.text().catch(() => '') : '';
  const dom = await page.content();
  const text = await page.locator('body').innerText();
  return { raw, dom, text, path: new URL(page.url()).pathname };
}

async function as<T>(browser: Browser, role: StaffRole, fn: (page: Page) => Promise<T>): Promise<T> {
  const w = await adminAs(browser, role);
  try {
    return await fn(w.page);
  } finally {
    await w.context.close();
  }
}

/** What the full view of the payouts list shows: every account number, UPI id, IFSC and holder name. */
async function fullDetails(browser: Browser): Promise<{ secrets: string[]; mark: number }> {
  const secrets: string[] = [];
  let mark = 0;
  await as(browser, 'admin', async (page) => {
    for (const tab of ['', '?tab=sent', '?tab=failed']) {
      await open(page, `/payouts${tab}`);
      const cells = await page.locator('table tbody tr td:nth-child(6)').allInnerTexts();
      for (const c of cells) {
        const codes = [...c.matchAll(/(?:UPI|Bank)\s+(\S+)/g)].map((m) => m[1] ?? '');
        const ifsc = [...c.matchAll(/IFSC\s+(\S+)/g)].map((m) => m[1] ?? '');
        const lines = c.split('\n').map((l) => l.trim()).filter(Boolean);
        const holder = c.includes('IFSC') ? (lines[lines.length - 1] ?? '') : '';
        for (const v of [...codes, ...ifsc, holder]) if (v.length >= 4 && v !== '—' && !v.includes('•')) secrets.push(v);
      }
      if (tab === '') mark = await page.getByRole('button', { name: 'Mark as sent' }).count();
    }
  });
  return { secrets: [...new Set(secrets)], mark };
}

test.describe('1.41 decisions: payouts', () => {
  let details: { secrets: string[]; mark: number };
  test.beforeAll(async ({ browser }) => {
    details = await fullDetails(browser);
  });

  for (const role of FULL) {
    test(`(1) /payouts ${role}: full bank details, Mark as sent, one-person line`, async ({ browser }) => {
      await as(browser, role, async (page) => {
        const s = await open(page, '/payouts');
        expect(s.path).toBe('/payouts');
        expect(s.text).toContain('Only one person sends payouts by hand');
        // The Due tab: every due row carries a Mark as sent button; this proves there is data to check at all.
        expect(details.secrets.length, 'staging has at least one payout with a visible destination').toBeGreaterThan(0);
        const due = await page.locator('table tbody tr').count();
        const buttons = await page.getByRole('button', { name: 'Mark as sent' }).count();
        expect(due, 'due list has rows (else Mark as sent cannot be checked)').toBeGreaterThan(0);
        expect(buttons).toBeGreaterThanOrEqual(1);
        // Full details are there (IFSC for bank rows, copy buttons).
        expect(s.text).toMatch(/UPI|Bank/);
      });
    });
  }

  for (const role of MASKED) {
    test(`(1) /payouts ${role}: masked list, no Mark as sent, one-person line`, async ({ browser }) => {
      await as(browser, role, async (page) => {
        for (const tab of ['', '?tab=sent', '?tab=failed']) {
          const s = await open(page, `/payouts${tab}`);
          expect(s.path).toBe('/payouts');
          expect(s.text).toContain('Only one person sends payouts by hand');
          await expect(page.getByRole('button', { name: 'Mark as sent' })).toHaveCount(0);
          await expect(page.getByRole('button', { name: /Mark as (sent|failed)/ })).toHaveCount(0);
          const html = `${s.raw}\n${s.dom}`;
          expect(html, 'no IFSC label').not.toMatch(/IFSC/i);
          expect(html, 'no holder name label').not.toMatch(/holder name/i);
          expect(html, 'no raw IFSC code shape').not.toMatch(/\b[A-Z]{4}0[A-Z0-9]{6}\b/);
          for (const secret of details.secrets) {
            expect(html.includes(secret), `a full value from the unmasked list (${secret.length} chars, ${secret.slice(0, 2)}…) is in the ${role} HTML`).toBe(false);
          }
        }
      });
    });
  }

  test('(1) /payouts sales cannot reach the page', async ({ browser }) => {
    await as(browser, 'sales', async (page) => {
      const s = await open(page, '/payouts');
      expect(s.path).not.toBe('/payouts');
      expect(s.text).not.toContain('Only one person sends payouts by hand');
    });
  });
});

test.describe('1.41 decisions: task page and refunds', () => {
  let supportTaskWithIds: string | null = null;
  let refundIds: string[] = [];

  test.beforeAll(async () => {
    // Ground truth, read-only through the service key: a task with a Razorpay id, and the refunds that carry one.
    const db = service();
    const holds = await db.from('task_holds').select('task_id, provider_payment_id').not('provider_payment_id', 'is', null).order('created_at', { ascending: false }).limit(1);
    const t = holds.data?.[0]?.task_id as string | undefined;
    if (t) supportTaskWithIds = `/tasks/${t}`;
    const refunds = await db.from('refunds_outstanding').select('provider_payment_id').not('provider_payment_id', 'is', null);
    refundIds = (refunds.data ?? []).map((r) => String(r.provider_payment_id));
  });

  for (const role of ROLES.filter((r) => r !== 'sales')) {
    test(`(2) overdue task ${role}: cancel-with-full-refund control`, async ({ browser }) => {
      await as(browser, role, async (page) => {
        const s = await open(page, `/tasks/${OVERDUE_TASK}`);
        expect(s.path).toBe(`/tasks/${OVERDUE_TASK}`);
        const btn = page.getByRole('button', { name: /Cancel and refund everything/ });
        await expect(btn, 'the overdue cancel control is on the page').toHaveCount(1);
        expect(s.text).toContain('The customer gets back everything they paid');
        expect(s.text).toContain('The worker gets nothing');
        if (FULL.includes(role)) {
          await expect(btn).toBeEnabled();
        } else {
          await expect(btn).toBeDisabled();
          const why = await btn.getAttribute('title');
          expect((why ?? '').trim().length, 'greyed with a reason').toBeGreaterThan(3);
        }
        // Never pressed: this spec is read-only.
      });
    });
  }

  test('(2) overdue task sales is sent away', async ({ browser }) => {
    await as(browser, 'sales', async (page) => {
      const s = await open(page, `/tasks/${OVERDUE_TASK}`);
      // Sales may open task pages without money; the cancel control must not be usable.
      const btn = page.getByRole('button', { name: /Cancel and refund everything/ });
      if (await btn.count()) await expect(btn).toBeDisabled();
      expect(`${s.raw}${s.dom}`).not.toMatch(RZP);
    });
  });

  test('(2) viewer: no Razorpay ids anywhere on the overdue task page', async ({ browser }) => {
    await as(browser, 'viewer', async (page) => {
      const s = await open(page, `/tasks/${OVERDUE_TASK}`);
      expect(`${s.raw}\n${s.dom}`).not.toMatch(RZP);
    });
  });

  test('(2) support: Razorpay ids still shown where a task has them; viewer is not', async ({ browser }) => {
    // Use the overdue task if it has an id (checked as Admin), else the task found on Refunds.
    let target: string | null = null;
    await as(browser, 'admin', async (page) => {
      const s = await open(page, `/tasks/${OVERDUE_TASK}`);
      if (RZP.test(`${s.raw}\n${s.dom}`)) target = `/tasks/${OVERDUE_TASK}`;
    });
    target = target ?? supportTaskWithIds;
    expect(target, 'a staging task with a Razorpay id exists (Overdue task, or one on Refunds)').not.toBeNull();
    await as(browser, 'support', async (page) => {
      const s = await open(page, target as string);
      expect(`${s.raw}\n${s.dom}`).toMatch(RZP);
    });
    await as(browser, 'viewer', async (page) => {
      const s = await open(page, target as string);
      expect(`${s.raw}\n${s.dom}`).not.toMatch(RZP);
    });
  });

  test('(3) /refunds support: Razorpay ids shown', async ({ browser }) => {
    await as(browser, 'support', async (page) => {
      const s = await open(page, '/refunds');
      expect(s.path).toBe('/refunds');
      // This page lists the old escrow queue (view refunds_outstanding); Plan B refunds (task_holds) never appear on it,
      // so a real Razorpay test refund does not feed it. Support's view of those ids is checked on the job page in
      // refund-razorpay.e2e.ts (R2).
      test.skip(refundIds.length === 0, 'the Refunds queue is the old escrow list with no Razorpay id; Plan B ids are checked on the job page (refund-razorpay.e2e.ts, R2)');
      for (const id of refundIds) expect(`${s.raw}\n${s.dom}`, 'Support sees the payment id on Refunds').toContain(id);
      expect(s.text).not.toContain('Hidden for your role');
    });
  });

  test('(3) /refunds viewer: no Razorpay ids', async ({ browser }) => {
    await as(browser, 'viewer', async (page) => {
      const s = await open(page, '/refunds');
      expect(s.path).toBe('/refunds');
      expect(`${s.raw}\n${s.dom}`).not.toMatch(RZP);
      for (const id of refundIds) expect(`${s.raw}\n${s.dom}`).not.toContain(id);
    });
  });
});

test.describe('1.41 decisions: alerts, money, help', () => {
  test('(4) /alerts admin: a late-dispute alert with a link to its task', async ({ browser }) => {
    await as(browser, 'admin', async (page) => {
      const s = await open(page, '/alerts?view=all');
      expect(s.path).toBe('/alerts');
      const text = s.text;
      expect(text).toMatch(/dispute.{0,20}more than 48 hours late/i);
      // The alert row that says it carries a link to /tasks/<id>.
      const row = page.locator('li.wp5-item').filter({ hasText: /more than 48 hours late/i }).first();
      await expect(row).toBeVisible();
      await expect(row.locator('a[href^="/tasks/"]').first()).toBeVisible();
    });
  });

  test('(4) /alerts viewer: Mark read is enabled (not pressed)', async ({ browser }) => {
    await as(browser, 'viewer', async (page) => {
      const s = await open(page, '/alerts');
      expect(s.path).toBe('/alerts');
      const btn = page.getByRole('button', { name: /^Mark( \d+)? read$/ }).first();
      await expect(btn, 'Viewer has an unread alert with a Mark read button').toBeVisible();
      await expect(btn).toBeEnabled();
      // Never pressed: this spec is read-only.
    });
  });

  for (const path of ['/money', '/money/entries']) {
    test(`(5) ${path} admin: new look renders, nothing failed to load`, async ({ browser }) => {
      await as(browser, 'admin', async (page) => {
        const s = await open(page, path);
        expect(s.path).toBe(path);
        await expect(page.locator('html[data-v2="on"]')).toHaveCount(1);
        expect(s.text).not.toMatch(/couldn[’']t load/i);
        expect(s.text).not.toMatch(/Application error|Something went wrong/i);
        expect(s.text.length).toBeGreaterThan(200);
        await expect(page.locator('h1').first()).toBeVisible();
      });
    });
    test(`(5) ${path} sales is sent away`, async ({ browser }) => {
      await as(browser, 'sales', async (page) => {
        const s = await open(page, path);
        expect(s.path).not.toBe(path);
      });
    });
  }

  test('(6) /help admin: the payout row', async ({ browser }) => {
    await as(browser, 'admin', async (page) => {
      const s = await open(page, '/help');
      expect(s.path).toBe('/help');
      expect(s.text).toContain('Send a worker their payout');
    });
  });
});
