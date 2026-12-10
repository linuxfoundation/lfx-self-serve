// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

/**
 * What's New drawer: its empty and error states, through the real navbar, drawer service and HTTP client.
 *
 * The unit spec renders the drawer against a stubbed service; this pins the same fallbacks end to end, with
 * `GET /api/changelog/releases` stubbed so the page never depends on the live changelog feed.
 *
 * Coverage:
 *   C1  No releases: `changelog-drawer-empty`, and no "View more" footer
 *   C2  The releases request fails: `changelog-drawer-error`; Try again loads the releases
 *
 * Prerequisites:
 * - Dev server reachable at the Playwright baseURL (default http://localhost:4200)
 * - `apps/lfx-one/.env` populated with TEST_USERNAME / TEST_PASSWORD
 */

import type { ChangelogRelease, ChangelogReleasesResponse } from '@lfx-one/shared/interfaces';
import { expect, Page, test } from '@playwright/test';
import { suppressCookieBanner } from './helpers/account-settings-email.helper';

const PAGE_LOAD_TIMEOUT = 20_000;
// A glob ending at `releases` would miss `?fresh=true`, which the drawer adds when there are unseen updates.
const RELEASES_ROUTE = '**/api/changelog/releases**';

const release: ChangelogRelease = {
  id: 'e2e-release',
  version: '1.0.999',
  date: '2026-12-10T12:00:00.000Z',
  summary: 'E2E release',
  intro: [],
  sections: [{ kind: 'features', label: 'Features', items: [[{ text: 'Something new' }]] }],
};

// On a touch viewport (`mobile-chrome`) the navbar is reached through the mobile menu, and the hidden desktop navbar stays mounted, so
// only the visible copy of the trigger counts.
async function openDrawer(page: Page): Promise<void> {
  await page.goto('/');
  const trigger = page.getByTestId('lens-changelog-button').filter({ visible: true });
  const mobileMenuButton = page.getByTestId('mobile-menu-button').filter({ visible: true });
  await expect(trigger.or(mobileMenuButton).first()).toBeVisible({ timeout: PAGE_LOAD_TIMEOUT });
  if (await mobileMenuButton.count()) await mobileMenuButton.click();
  await expect(trigger).toBeVisible();
  await trigger.click();
  await expect(page.getByTestId('changelog-drawer')).toBeVisible();
}

test.describe("What's New drawer", () => {
  test.beforeEach(async ({ page }) => {
    await suppressCookieBanner(page);
    // Opening the drawer marks the updates as seen; keep that off the real changelog API.
    await page.route('**/api/changelog/mark-viewed', (route) => route.fulfill({ json: { success: true, data: { productId: 'e2e', lastViewedAt: '' } } }));
  });

  test('C1 shows the empty state when there are no releases', async ({ page }) => {
    await page.route(RELEASES_ROUTE, (route) => route.fulfill({ json: { data: [], fresh: true } satisfies ChangelogReleasesResponse }));

    await openDrawer(page);

    await expect(page.getByTestId('changelog-drawer-empty')).toContainText('No updates yet');
    await expect(page.getByTestId('changelog-drawer-view-more')).toHaveCount(0);
  });

  test('C2 shows the error state and retries into the releases', async ({ page }) => {
    let fail = true;
    await page.route(RELEASES_ROUTE, (route) =>
      fail
        ? route.fulfill({ status: 503, json: { error: 'unavailable' } })
        : route.fulfill({ json: { data: [release], fresh: true } satisfies ChangelogReleasesResponse })
    );

    await openDrawer(page);
    await expect(page.getByTestId('changelog-drawer-error')).toContainText('Updates could not be loaded');

    fail = false;
    await page.getByTestId('changelog-drawer-retry').getByRole('button', { name: 'Try again' }).click();

    await expect(page.getByTestId('changelog-drawer-release')).toHaveCount(1);
    await expect(page.getByTestId('changelog-drawer-summary')).toHaveText('E2E release');
  });
});
