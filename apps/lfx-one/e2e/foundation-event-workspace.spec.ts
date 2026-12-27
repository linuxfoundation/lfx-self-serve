// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

/**
 * Event workspace for every foundation event (#7809): every row of the foundation's events list links to a workspace
 * while `event-workspace` is on, an event with no Health Metrics data opens on empty states, and the Company codes panel
 * follows the codes list's answer. Every read is mocked: nothing is issued or registered upstream.
 *
 * Prerequisites: dev server on the Playwright baseURL, and TEST_USERNAME / TEST_PASSWORD (tests skip otherwise).
 */

import { EVENT_WORKSPACE_FLAG, LENS_COOKIE_KEY, PERSONA_COOKIE_KEY, SELECTED_FOUNDATION_COOKIE_KEY } from '@lfx-one/shared/constants';
import type { EventWorkspace, FoundationEvent, LensItem, PersistedPersonaState } from '@lfx-one/shared/interfaces';
import { expect, Page, test } from '@playwright/test';

import { pinFlag } from './helpers/meetings-redesign-flag.helper';

test.setTimeout(90_000);

const LOAD_TIMEOUT = 30_000;
const SLUG = 'test-foundation';
const EVENT_ID = 'evtMemberSummit27';

const FOUNDATION: LensItem = { uid: 'f0000000-0000-0000-0000-000000000001', slug: SLUG, name: 'Test Foundation', logoUrl: null, isFoundation: true };

const row = (id: string, name: string): FoundationEvent => ({
  id,
  name,
  category: 'Conference',
  url: 'https://events.example/summit',
  registrationUrl: null,
  date: 'Apr 28 – 29, 2027',
  location: 'Lisbon, Portugal',
  status: null,
  isPast: false,
  attendees: null,
  hasWorkspace: true,
});

const ROWS = [row(EVENT_ID, 'Test Member Summit 2027'), row('evtMemberSummitEu27', 'Test Member Summit Europe 2027')];

/** What the server sends for an event Health Metrics holds nothing on. */
const EMPTY_WORKSPACE: EventWorkspace = {
  event: {
    eventId: EVENT_ID,
    eventName: 'Test Member Summit 2027',
    eventStartDate: '2027-04-28',
    eventEndDate: '2027-04-29',
    city: 'Lisbon',
    isVirtual: false,
    isPastEvent: false,
    daysOut: 120,
  },
  pacing: { data: null, reason: 'not-measured' },
  sponsorship: { data: null, reason: 'not-measured' },
  unsponsoredCompanies: { data: null, reason: 'not-available-in-data-layer' },
  shareKit: { data: null, reason: 'not-yet-integrated' },
  speakers: { data: null, reason: 'not-yet-integrated' },
  afterEvent: { data: null, reason: 'not-applicable' },
  asOf: '2026-12-27T12:00:00.000Z',
};

const json = (body: unknown, status = 200) => ({ status, contentType: 'application/json', body: JSON.stringify(body) });

const PERSONA: PersistedPersonaState = { primary: 'executive-director', all: ['executive-director'] };

async function seedContextCookies(page: Page): Promise<void> {
  const cookie = (name: string, value: string) => ({ name, value, domain: 'localhost', path: '/', sameSite: 'Lax' as const });
  await page
    .context()
    .addCookies([
      cookie(PERSONA_COOKIE_KEY, encodeURIComponent(JSON.stringify(PERSONA))),
      cookie(LENS_COOKIE_KEY, 'foundation'),
      cookie(SELECTED_FOUNDATION_COOKIE_KEY, encodeURIComponent(JSON.stringify({ uid: FOUNDATION.uid, slug: SLUG, name: FOUNDATION.name }))),
    ]);
}

/**
 * Mocks the reads behind the list and the workspace, and opens `url` as an LF staff member of the test foundation. The
 * app boots at `/` and then navigates in the browser: a full load of `url` would resolve the synthetic foundation on the
 * server, where `page.route` cannot answer.
 */
async function open(page: Page, url: string, { flag = true, codes = 404 }: { flag?: boolean; codes?: 200 | 404 } = {}): Promise<void> {
  await pinFlag(page, EVENT_WORKSPACE_FLAG, flag);
  await seedContextCookies(page);
  await page.route('**/api/user/personas*', (route) =>
    route.fulfill(json({ personas: PERSONA.all, personaProjects: {}, projects: [], organizations: [], isRootWriter: false, isLFStaff: true }))
  );
  await page.route('**/api/nav/lens-items*', (route) => route.fulfill(json({ items: [FOUNDATION], next_page_token: null, upstream_failed: false })));
  await page.route(`**/api/projects/${SLUG}*`, (route) =>
    route.fulfill(json({ uid: FOUNDATION.uid, slug: SLUG, name: FOUNDATION.name, public: true, writer: false }))
  );
  // The list marks rows itself, as the server does: none with the flag off.
  await page.route('**/api/events/all?**', (route) =>
    route.fulfill(json({ data: ROWS.map((event) => ({ ...event, hasWorkspace: flag })), total: ROWS.length, pageSize: 10, offset: 0 }))
  );
  await page.route(`**/api/foundations/${SLUG}/events/${EVENT_ID}/workspace`, (route) => route.fulfill(json(EMPTY_WORKSPACE)));
  await page.route(`**/api/foundations/${SLUG}/events/${EVENT_ID}/company-codes`, (route) => {
    // A read only: this spec never issues a code.
    if (route.request().method() !== 'GET') return route.abort();
    return route.fulfill(codes === 200 ? json({ codes: [] }) : json({ error: 'Not found' }, 404));
  });

  // The sidebar that says the app has booted is `hidden lg:flex`, so boot wide and narrow afterwards.
  const viewport = page.viewportSize();
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/', { waitUntil: 'domcontentloaded' });
  await expect(page).not.toHaveURL(/auth0\.com/);
  await expect(page.getByTestId('sidebar')).toBeVisible({ timeout: LOAD_TIMEOUT });
  if (viewport) await page.setViewportSize(viewport);
  // The '/' boot can set the account's own selection; re-assert the test one.
  await seedContextCookies(page);
  await page.evaluate((target) => {
    window.history.pushState({}, '', target);
    window.dispatchEvent(new PopStateEvent('popstate'));
  }, url);
}

for (const width of [1280, 390, 430]) {
  test.describe(`foundation event workspace at ${width}px`, () => {
    test.use({ viewport: { width, height: 900 } });

    test.beforeEach(() => {
      if (!process.env.TEST_USERNAME || !process.env.TEST_PASSWORD) {
        test.skip(true, 'TEST_USERNAME / TEST_PASSWORD not configured — see global-setup.ts');
      }
    });

    test('links every row to its workspace', async ({ page }, testInfo) => {
      await open(page, `/foundation/events?project=${SLUG}`);

      for (const event of ROWS) {
        await expect(page.getByTestId(`event-workspace-button-${event.id}`)).toBeVisible({ timeout: LOAD_TIMEOUT });
      }
      await testInfo.attach(`events-list-${width}`, { body: await page.screenshot({ fullPage: true }), contentType: 'image/png' });
    });

    test('links no row with the flag off', async ({ page }) => {
      await open(page, `/foundation/events?project=${SLUG}`, { flag: false });

      await expect(page.getByTestId(`event-name-${EVENT_ID}`)).toBeVisible({ timeout: LOAD_TIMEOUT });
      await expect(page.getByTestId(`event-workspace-button-${EVENT_ID}`)).toHaveCount(0);
    });

    test('opens an event with no Health Metrics data on empty states, without the codes panel', async ({ page }, testInfo) => {
      await open(page, `/foundation/events/${EVENT_ID}?project=${SLUG}`);

      await expect(page.getByTestId('event-workspace-name')).toHaveText('Test Member Summit 2027', { timeout: LOAD_TIMEOUT });
      await expect(page.getByTestId('event-workspace-pacing-empty')).toBeVisible();
      await expect(page.getByTestId('event-workspace-sponsorship-empty')).toBeVisible();
      await expect(page.getByTestId('event-workspace-unavailable')).toHaveCount(0);
      await expect(page.getByTestId('event-workspace-company-codes')).toHaveCount(0);
      await testInfo.attach(`workspace-empty-${width}`, { body: await page.screenshot({ fullPage: true }), contentType: 'image/png' });
    });

    test('shows the codes panel when the codes list answers', async ({ page }, testInfo) => {
      await open(page, `/foundation/events/${EVENT_ID}?project=${SLUG}`, { codes: 200 });

      await expect(page.getByTestId('event-workspace-company-codes')).toBeVisible({ timeout: LOAD_TIMEOUT });
      await testInfo.attach(`workspace-codes-${width}`, { body: await page.screenshot({ fullPage: true }), contentType: 'image/png' });
    });
  });
}
