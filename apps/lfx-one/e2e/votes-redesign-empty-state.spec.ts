// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

/** Flagged Votes shell (#6219), using authenticated app routes and synthetic read fixtures. */
import { LENS_COOKIE_KEY, PERSONA_COOKIE_KEY, SELECTED_PROJECT_COOKIE_KEY, VOTES_REDESIGN_FLAG } from '@lfx-one/shared/constants';
import { expect, Page, Route, test } from '@playwright/test';

import { pinFlag } from './helpers/meetings-redesign-flag.helper';

const PROJECT_UID = 'p0000000-0000-0000-0000-000000006219';
const PROJECT_SLUG = 'synthetic-redesign-project';
const PROJECT_NAME = 'Synthetic Redesign Project';
const PAGE_LOAD_TIMEOUT = 20_000;

function fulfillJson(route: Route, body: unknown): Promise<void> {
  return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(body) });
}

async function openVotes(page: Page, origin: string, options: { total?: number; failList?: boolean } = {}): Promise<void> {
  await pinFlag(page, VOTES_REDESIGN_FLAG, true);
  const seed = () =>
    page.context().addCookies([
      { name: LENS_COOKIE_KEY, value: 'project', url: origin, sameSite: 'Lax' },
      {
        name: PERSONA_COOKIE_KEY,
        value: encodeURIComponent(JSON.stringify({ primary: 'executive-director', all: ['executive-director'] })),
        url: origin,
        sameSite: 'Lax',
      },
      {
        name: SELECTED_PROJECT_COOKIE_KEY,
        value: encodeURIComponent(JSON.stringify({ uid: PROJECT_UID, slug: PROJECT_SLUG, name: PROJECT_NAME })),
        url: origin,
        sameSite: 'Lax',
      },
    ]);
  await seed();
  await page.route('**/api/user/personas*', (route) =>
    fulfillJson(route, { personas: ['executive-director'], personaProjects: {}, projects: [], organizations: [], isRootWriter: true })
  );
  await page.route('**/api/nav/lens-items*', (route) => {
    const lens = new URL(route.request().url()).searchParams.get('lens');
    return fulfillJson(route, {
      items: lens === 'project' ? [{ uid: PROJECT_UID, slug: PROJECT_SLUG, name: PROJECT_NAME, isFoundation: false, logoUrl: null }] : [],
      next_page_token: null,
      upstream_failed: false,
      lens,
    });
  });
  await page.route(`**/api/projects/${PROJECT_SLUG}*`, (route) =>
    fulfillJson(route, { uid: PROJECT_UID, slug: PROJECT_SLUG, name: PROJECT_NAME, parent_uid: '', writer: true })
  );
  await page.route('**/api/projects/*/sfid*', (route) => fulfillJson(route, { sfid: null }));
  await page.route('**/api/committees/my-committee-uids*', (route) => fulfillJson(route, []));
  await page.route('**/api/committees?*', (route) => fulfillJson(route, []));
  let failed = false;
  await page.route(
    (url) => url.pathname === '/api/votes' || url.pathname.startsWith('/api/votes/'),
    (route) => {
      const url = new URL(route.request().url());
      const pathname = url.pathname;
      if (pathname === '/api/votes') {
        if (options.failList && !failed) {
          failed = true;
          return route.fulfill({ status: 503, contentType: 'application/json', body: JSON.stringify({ message: 'Synthetic read failure' }) });
        }
        return fulfillJson(route, { data: [], total_records: 0 });
      }
      if (pathname === '/api/votes/count') return fulfillJson(route, { count: 0 });
      if (pathname === '/api/votes/status-counts') {
        const total = url.searchParams.get('name') ? 0 : (options.total ?? 0);
        return fulfillJson(route, { all: total, active: 0, disabled: 0, ended: total });
      }
      if (pathname === '/api/votes/my-votes') return fulfillJson(route, { votes: [], complete: true });
      return route.fallback();
    }
  );
  // Navigate client-side after boot, so SSR reads cannot bypass the synthetic BFF fixtures.
  await page.goto('/', { waitUntil: 'domcontentloaded' });
  await expect(page).not.toHaveURL(/auth0\.com/);
  await expect(page.getByTestId('sidebar')).toBeVisible({ timeout: PAGE_LOAD_TIMEOUT });
  await seed();
  await page.evaluate((url) => {
    window.history.pushState({}, '', url);
    window.dispatchEvent(new PopStateEvent('popstate'));
  }, `/project/votes?project=${PROJECT_SLUG}`);
  await expect(page.getByTestId('votes-redesign')).toBeVisible({ timeout: PAGE_LOAD_TIMEOUT });
}

test.describe('Votes redesigned empty states', () => {
  test.use({ viewport: { width: 1440, height: 900 } });
  test.beforeEach(() => {
    test.skip(!process.env['TEST_USERNAME'] || !process.env['TEST_PASSWORD'], 'TEST_USERNAME / TEST_PASSWORD not configured — see global-setup.ts');
  });

  test('shows No votes yet and Create for an empty managed project', async ({ page, baseURL }) => {
    await openVotes(page, new URL(baseURL!).origin);
    await expect(page.getByTestId('votes-empty-no-votes')).toContainText('No votes yet', { timeout: PAGE_LOAD_TIMEOUT });
    await expect(page.getByTestId('votes-empty-create')).toBeVisible();
    await expect(page.getByTestId('votes-redesign-error')).toHaveCount(0);
  });

  test('distinguishes an empty Open tab from a project with no votes', async ({ page, baseURL }) => {
    await openVotes(page, new URL(baseURL!).origin, { total: 2 });
    await expect(page.getByTestId('votes-empty-tab')).toContainText('No open votes', { timeout: PAGE_LOAD_TIMEOUT });
    await expect(page.getByTestId('votes-empty-tab')).toContainText('Select All to see the rest.');
    await expect(page.getByTestId('votes-empty-no-votes')).toHaveCount(0);
  });

  test('shows no matches for a search and restores the unfiltered tab on Clear filters', async ({ page, baseURL }) => {
    await openVotes(page, new URL(baseURL!).origin, { total: 2 });
    await expect(page.getByTestId('votes-empty-tab')).toBeVisible();
    const search = page.getByTestId('votes-toolbar-search').getByRole('searchbox');
    await search.fill('no matching synthetic vote');
    await expect(page.getByTestId('votes-empty-no-matches')).toContainText('No votes match these filters');
    await page.getByTestId('votes-empty-clear-filters').getByRole('button').click();
    await expect(search).toHaveValue('');
    await expect(search).toBeFocused();
    await expect(page.getByTestId('votes-empty-no-matches')).toHaveCount(0);
    await expect(page.getByTestId('votes-empty-tab')).toBeVisible();
  });

  test('shows a load error instead of an absence, then recovers on Retry', async ({ page, baseURL }) => {
    await openVotes(page, new URL(baseURL!).origin, { failList: true });
    await expect(page.getByTestId('votes-redesign-error')).toContainText('Unable to load', { timeout: PAGE_LOAD_TIMEOUT });
    await expect(page.getByTestId('votes-redesign-empty')).toHaveCount(0);
    await page.getByTestId('votes-redesign-retry').getByRole('button').click();
    await expect(page.getByTestId('votes-empty-no-votes')).toContainText('No votes yet', { timeout: PAGE_LOAD_TIMEOUT });
    await expect(page.getByTestId('votes-redesign-error')).toHaveCount(0);
  });
});
