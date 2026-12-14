// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { expect, test } from '@playwright/test';

import { skipWhenAuthMissing } from './helpers/auth.helper';

test.beforeEach(() => skipWhenAuthMissing());

const SLUG = 'test-summit-2027';
const CVENT_URL = 'https://cvent.example.org/test-summit-2027';

for (const width of [390, 1280]) {
  test(`an event the event service does not serve shows the fallback and the Cvent link at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 });

    // The BFF answers "unavailable" (never an error) for an event with no event_uid or one the service does not serve.
    await page.route(`**/api/events/${SLUG}/register/setup`, (route) =>
      route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ kind: 'unavailable', fallbackUrl: CVENT_URL }) })
    );

    await page.goto(`/events/${SLUG}/register`, { waitUntil: 'domcontentloaded' });
    await expect(page).not.toHaveURL(/auth0\.com/);

    await expect(page.getByTestId('event-register-unavailable')).toHaveText("Registration in LFX isn't available for this event yet");
    await expect(page.getByTestId('event-register-fallback')).toHaveAttribute('href', CVENT_URL);
    await expect(page.getByTestId('event-register-error')).toHaveCount(0);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    await page.screenshot({ path: `test-results/event-register-fallback-${width}.png`, fullPage: true });
  });
}

test('the fallback has no Cvent link when the warehouse has none, and is still not an error', async ({ page }) => {
  await page.route(`**/api/events/${SLUG}/register/setup`, (route) =>
    route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ kind: 'unavailable' }) })
  );

  await page.goto(`/events/${SLUG}/register`, { waitUntil: 'domcontentloaded' });
  await expect(page).not.toHaveURL(/auth0\.com/);

  await expect(page.getByTestId('event-register-unavailable')).toBeVisible();
  await expect(page.getByTestId('event-register-fallback')).toHaveCount(0);
  await expect(page.getByTestId('event-register-error')).toHaveCount(0);
});
