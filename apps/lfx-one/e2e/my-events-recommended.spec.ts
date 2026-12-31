// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { DEFAULT_LENS, LENS_COOKIE_KEY } from '@lfx-one/shared/constants';
import { expect, test } from '@playwright/test';

import { skipWhenAuthMissing } from './helpers/auth.helper';

test.beforeEach(() => skipWhenAuthMissing());

const base = {
  url: 'https://events.example.org/synthetic',
  registrationUrl: null,
  foundation: 'Example Foundation',
  startDate: '2027-03-01T00:00:00.000Z',
  date: 'Mar 1–3, 2027',
  location: 'Test City',
  role: '',
  status: 'Not Registered',
  isRegistered: false,
  travelFundEnd: null,
};

const REGISTERED = { ...base, id: 'evt-registered', name: 'Registered Summit 2027', role: 'Attendee', status: 'Registered', isRegistered: true };

// Affiliated-project events, each with the action the #6530 resolver chose.
const RECOMMENDED = [
  { ...base, id: 'evt-native', name: 'Native Event 2027', registration: { mode: 'native', url: '/events/native-event-2027/register' } },
  { ...base, id: 'evt-cvent', name: 'Cvent Conference 2027', registration: { mode: 'cvent', url: 'https://cvent.me/synthetic' } },
  { ...base, id: 'evt-other', name: 'Community Day 2027', registration: { mode: 'other', url: 'https://events.example.org/community-day' } },
];

const STATES = [
  { name: 'none', registered: [] },
  { name: 'some', registered: [REGISTERED] },
];

for (const viewport of [
  { width: 1280, height: 900 },
  { width: 390, height: 844 },
]) {
  for (const state of STATES) {
    test(`My Events layout with ${state.name} registered at ${viewport.width}px`, async ({ page, context, baseURL }) => {
      await context.addCookies([{ name: LENS_COOKIE_KEY, value: DEFAULT_LENS, domain: baseURL ? new URL(baseURL).hostname : 'localhost', path: '/' }]);
      await page.setViewportSize(viewport);

      const tableRequests: string[] = [];
      await page.route('**/api/events/recommended', (route) =>
        route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ data: RECOMMENDED, total: 3, offset: 0, pageSize: 3 }) })
      );
      await page.route('**/api/events?**', (route) => {
        const url = route.request().url();
        tableRequests.push(url);
        const data = url.includes('isPast=false') ? state.registered : [];
        return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ data, total: data.length, offset: 0, pageSize: 10 }) });
      });

      await page.goto('/events', { waitUntil: 'domcontentloaded' });
      await expect(page).not.toHaveURL(/auth0\.com/);

      const card = page.getByTestId('recommended-events-card');
      await expect(card).toBeVisible();
      await expect(page.getByTestId('recommended-events-list').locator('li')).toHaveCount(3);

      // Rows keep the server's order; each action is named from the resolved mode.
      await expect(page.getByTestId('recommended-events-list').locator('li').first()).toContainText('Native Event 2027');
      await expect(page.getByTestId('recommended-event-action-evt-native').getByRole('button')).toHaveText('Register');
      await expect(page.getByTestId('recommended-event-action-evt-cvent').getByRole('button', { name: 'Register (opens in a new tab)' })).toHaveText(
        'Register'
      );
      await expect(page.getByTestId('recommended-event-action-evt-other')).toContainText('View event');

      // Discover events opens the Foundation lens Events page, or the public events site when the persona cannot open that lens.
      // The testid is on the lfx-button host; the href lives on its inner anchor.
      await expect(page.getByTestId('recommended-events-discover').locator('a')).toHaveAttribute('href', /\/foundation\/events|events\.linuxfoundation\.org/);

      // Registrations lead once there are any; with none, Recommended leads and no empty box renders (#7701).
      await expect(page.getByTestId('events-main-card')).toContainText('Registered');
      if (state.registered.length > 0) {
        await expect(page.getByTestId('my-events-upcoming-title')).toBeVisible();
        await expect(page.getByTestId('events-upcoming-table')).toBeVisible();
        await expect(page.getByTestId('my-events-registrations-hint')).toHaveCount(0);
      } else {
        await expect(page.getByTestId('my-events-registrations-hint')).toBeVisible();
        await expect(page.getByTestId('events-upcoming-empty-state')).toHaveCount(0);
        await expect(page.getByTestId('events-upcoming-table')).toHaveCount(0);
      }
      const cardBox = await card.boundingBox();
      const tableBox = await page.getByTestId('events-main-card').boundingBox();
      expect(cardBox && tableBox).toBeTruthy();
      expect(cardBox!.y < tableBox!.y).toBe(state.registered.length === 0);
      await expect(page.getByTestId('events-upcoming-view-pills')).toHaveCount(0);
      await expect(page.getByTestId('events-main-card')).not.toContainText('Native Event 2027');
      expect(tableRequests.length).toBeGreaterThan(0);
      expect(tableRequests.filter((url) => url.includes('isPast=false') && !url.includes('registeredOnly=true'))).toEqual([]);

      // No horizontal overflow at either width.
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
      await page.screenshot({ path: `test-results/my-events-${state.name}-${viewport.width}.png`, fullPage: true });
    });
  }
}

test('keeps the Discover link and shows an empty message when nothing is recommended', async ({ page, context, baseURL }) => {
  await context.addCookies([{ name: LENS_COOKIE_KEY, value: DEFAULT_LENS, domain: baseURL ? new URL(baseURL).hostname : 'localhost', path: '/' }]);
  await page.route('**/api/events/recommended', (route) =>
    route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ data: [], total: 0, offset: 0, pageSize: 3 }) })
  );
  await page.route('**/api/events?**', (route) =>
    route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ data: [REGISTERED], total: 1, offset: 0, pageSize: 10 }) })
  );

  await page.goto('/events', { waitUntil: 'domcontentloaded' });
  await expect(page.getByTestId('recommended-events-empty')).toBeVisible();
  await expect(page.getByTestId('recommended-events-discover')).toBeVisible();
});

test('says recommendations are unavailable, not empty, when the read fails', async ({ page, context, baseURL }) => {
  await context.addCookies([{ name: LENS_COOKIE_KEY, value: DEFAULT_LENS, domain: baseURL ? new URL(baseURL).hostname : 'localhost', path: '/' }]);
  await page.route('**/api/events/recommended', (route) => route.fulfill({ status: 503, contentType: 'application/json', body: '{}' }));
  await page.route('**/api/events?**', (route) =>
    route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ data: [REGISTERED], total: 1, offset: 0, pageSize: 10 }) })
  );

  await page.goto('/events', { waitUntil: 'domcontentloaded' });
  await expect(page.getByTestId('recommended-events-unavailable')).toBeVisible();
  await expect(page.getByTestId('recommended-events-empty')).toHaveCount(0);
  await expect(page.getByTestId('recommended-events-discover')).toBeVisible();
});
