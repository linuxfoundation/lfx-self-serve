// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { DEFAULT_LENS, LENS_COOKIE_KEY } from '@lfx-one/shared/constants';
import { expect, test } from '@playwright/test';

import { skipWhenAuthMissing } from './helpers/auth.helper';

test.beforeEach(() => skipWhenAuthMissing());

const EVENT = {
  id: 'evt-wallet-1',
  name: 'Test Summit 2027',
  url: 'https://events.example.org/test-summit',
  registrationUrl: null,
  foundation: 'Linux Foundation',
  startDate: '2027-03-01T00:00:00.000Z',
  date: 'Mar 1–3, 2027',
  location: 'Test City',
  role: 'Registered',
  status: 'Registered',
  isRegistered: true,
  // The server decides this from the rollout flags; the page only reads it.
  walletPassAvailable: true,
  travelFundEnd: null,
};

const PASS = {
  status: 'Accepted',
  confirmationNumber: 'CONF-12345',
  eventName: 'Test Summit 2027',
  startDate: '2027-03-01T09:00:00.000Z',
  endDate: '2027-03-03T17:00:00.000Z',
  venue: 'Test Hall, Test City',
  ticketName: 'General Admission',
  passUrls: { apple: '/api/events/test-summit/my-pass/apple?token=t', google: 'https://pay.google.com/gp/v/save/jwt' },
};

for (const width of [390, 430]) {
  test(`Your pass opens the pass drawer at ${width}px`, async ({ page, context, baseURL }) => {
    await context.addCookies([{ name: LENS_COOKIE_KEY, value: DEFAULT_LENS, domain: baseURL ? new URL(baseURL).hostname : 'localhost', path: '/' }]);
    await page.setViewportSize({ width, height: 844 });

    await page.route('**/api/events/test-summit/my-pass', (route) =>
      route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(PASS) })
    );
    await page.route('**/api/events?**', (route) =>
      route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ data: [EVENT], total: 1, offset: 0, pageSize: 10 }) })
    );

    await page.goto('/events', { waitUntil: 'domcontentloaded' });
    await expect(page).not.toHaveURL(/auth0\.com/);

    await page.getByTestId(`event-pass-button-${EVENT.id}`).click();
    await expect(page.getByTestId('wallet-pass-drawer')).toBeVisible();
    await expect(page.getByTestId('wallet-pass-confirmation')).toHaveText('CONF-12345');
    await expect(page.getByTestId('wallet-pass-apple')).toBeVisible();
    await expect(page.getByTestId('wallet-pass-google')).toBeVisible();

    // No horizontal overflow at phone widths.
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    await page.screenshot({ path: `test-results/wallet-pass-${width}.png`, fullPage: true });
  });
}

test('shows the unavailable message when the pass cannot be read', async ({ page, context, baseURL }) => {
  await context.addCookies([{ name: LENS_COOKIE_KEY, value: DEFAULT_LENS, domain: baseURL ? new URL(baseURL).hostname : 'localhost', path: '/' }]);

  await page.route('**/api/events/test-summit/my-pass', (route) => route.fulfill({ status: 503, contentType: 'application/json', body: '{}' }));
  await page.route('**/api/events?**', (route) =>
    route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ data: [EVENT], total: 1, offset: 0, pageSize: 10 }) })
  );

  await page.goto('/events', { waitUntil: 'domcontentloaded' });
  await expect(page).not.toHaveURL(/auth0\.com/);

  await page.getByTestId(`event-pass-button-${EVENT.id}`).click();
  await expect(page.getByTestId('wallet-pass-unavailable')).toBeVisible();
});

for (const width of [390, 1280]) {
  test(`hides Your pass when the person is not flagged or the event is not served at ${width}px`, async ({ page, context, baseURL }) => {
    await context.addCookies([{ name: LENS_COOKIE_KEY, value: DEFAULT_LENS, domain: baseURL ? new URL(baseURL).hostname : 'localhost', path: '/' }]);
    await page.setViewportSize({ width, height: 844 });

    // The server answers walletPassAvailable: false when the user flag is off or the event service has no Accepted registration (fail closed).
    await page.route('**/api/events?**', (route) =>
      route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ data: [{ ...EVENT, walletPassAvailable: false }], total: 1, offset: 0, pageSize: 10 }),
      })
    );

    await page.goto('/events', { waitUntil: 'domcontentloaded' });
    await expect(page).not.toHaveURL(/auth0\.com/);

    await expect(page.getByText(EVENT.name).first()).toBeVisible();
    await expect(page.getByTestId(`event-pass-button-${EVENT.id}`)).toHaveCount(0);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    await page.screenshot({ path: `test-results/wallet-pass-hidden-${width}.png`, fullPage: true });
  });
}
