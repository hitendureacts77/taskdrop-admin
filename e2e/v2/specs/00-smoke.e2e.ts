 
import { test, expect, adminAs, customerAs, settle, SHOTS } from '../lib/fixtures';
import { ROLES, SEED, api, customer } from '../lib/supa';

test.describe('harness smoke', () => {
  for (const role of ROLES) {
    test(`staff ${role} is signed in by an injected session`, async ({ browser }) => {
      const w = await adminAs(browser, role);
      await w.page.goto('/');
      await settle(w.page);
      expect(new URL(w.page.url()).pathname).toBe('/');
      await expect(w.page.locator('html[data-v2="on"]')).toHaveCount(1);
      await w.context.close();
    });
  }

  test('customer API call as a fake seed person', async () => {
    const s = await customer(SEED(1));
    const r = await api(s, 'notifications/listNotifications', { limit: 1 });
    expect(r.ok, JSON.stringify(r.error)).toBe(true);
  });

  test('customer web export shows a signed-in Home', async ({ browser }) => {
    const w = await customerAs(browser, SEED(1));
    await w.page.goto('/');
    await settle(w.page);
    await w.page.waitForTimeout(4000);
    await w.page.screenshot({ path: `${SHOTS}/customer/smoke-home.png` });
    const text = await w.page.locator('body').innerText();
    expect(text).not.toMatch(/Continue with phone|Sign in to TaskDrop/i);
    await w.context.close();
  });
});
