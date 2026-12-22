// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { expect, test } from '@playwright/test';

import { skipWhenAuthMissing } from './helpers/auth.helper';

test.beforeEach(() => skipWhenAuthMissing());

const SLUG = 'test-summit-2027';
const OPT_IN = 'Check here to also receive exclusive discounts for relevant LF training courses and certifications.';
const fee = (amount_minor: number) => ({ amount_minor, currency: 'USD' });
const FORM = {
  event_uid: 'uid-1',
  form_revision: 'rev-1',
  tickets: [
    { registration_type_id: 'rt-1', admission_item_id: 'free', name: 'Community', fee: fee(0), registration: 'native' },
    {
      registration_type_id: 'rt-1',
      admission_item_id: 'paid',
      name: 'Corporate',
      fee: fee(1000),
      registration: 'cvent',
      registration_url: 'https://cvent.example.org/register',
    },
  ],
  contact: { first_name: 'Ada', last_name: 'Example', company: 'Acme Example' },
  questions: [{ id: 'q1', text: 'Marketing', type: 'MultiChoice', choices: [{ text: OPT_IN }], required: false }],
};

for (const width of [390, 430, 1280]) {
  test(`the register form is a card with ticket cards and unclipped labels at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 });
    await page.route(`**/api/events/${SLUG}/register/setup`, (route) =>
      route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ kind: 'form', form: FORM }) })
    );

    await page.goto(`/events/${SLUG}/register`, { waitUntil: 'domcontentloaded' });
    await expect(page).not.toHaveURL(/auth0\.com/);

    await expect(page.getByTestId('event-register-card')).toBeVisible();
    await expect(page.getByTestId('event-register-ticket-card-0')).toHaveAttribute('data-selected', 'true');

    // Arrow keys move the choice inside the radio group, and the cards follow it.
    await page.locator('#ticket-0').focus();
    await page.keyboard.press('ArrowDown');
    await expect(page.getByTestId('event-register-ticket-card-1')).toHaveAttribute('data-selected', 'true');
    await page.keyboard.press('ArrowUp');
    await expect(page.getByTestId('event-register-ticket-card-0')).toHaveAttribute('data-selected', 'true');

    // A wrapped label keeps a full line height per line, so the lines cannot collide.
    const lineHeight = await page.getByText(OPT_IN).evaluate((label) => parseFloat(getComputedStyle(label).lineHeight));
    expect(lineHeight).toBeGreaterThanOrEqual(17);

    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    await page.screenshot({ path: `test-results/event-register-layout-${width}.png`, fullPage: true });
  });
}
