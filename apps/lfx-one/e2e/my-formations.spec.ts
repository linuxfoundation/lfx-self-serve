// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

/**
 * Me-lens My Formations page (#2753, rebuilt in #7028) — the list of projects in formation the signed-in user is part of, with Stage,
 * Expected launch and Next meeting. Deterministic via route mocks; see my-formations-robust.spec.ts for the structural contract.
 */

import { expect, test } from '@playwright/test';

import {
  buildBaseProject,
  DATA_LOAD_TIMEOUT,
  FORMATION_PROJECT_SLUG,
  gotoMyFormations,
  MY_FORMATIONS_ROWS,
  stubProjectLensItems,
} from './helpers/formation-page.helper';

test.setTimeout(120_000);

const ROW_PREFIX = 'my-formations-row-';
const CASCADE = `e2e-${FORMATION_PROJECT_SLUG}-uid`;

test.describe('Me-lens My Formations page (#7028)', () => {
  test('is reachable from the My Engagement sidebar group and lists every formation, soonest launch first, with its details', async ({ page }) => {
    await gotoMyFormations(page);

    await expect(page.getByTestId('my-formations-title')).toHaveText('Formations', { timeout: DATA_LOAD_TIMEOUT });
    await expect(page.getByTestId('my-formations-description')).toContainText("Projects in formation you're part of");

    const nav = page.getByTestId('sidebar-my-formations');
    await expect(nav).toBeVisible();
    await expect(nav).toContainText('Formations');

    const rows = page.locator(`[data-testid^="${ROW_PREFIX}"]`);
    await expect(rows).toHaveCount(MY_FORMATIONS_ROWS.length, { timeout: DATA_LOAD_TIMEOUT });
    // Served out of order; rendered soonest launch first, then undated rows by name.
    await expect(rows.nth(0)).toHaveAttribute('data-testid', `${ROW_PREFIX}${CASCADE}`);
    await expect(rows.nth(1)).toHaveAttribute('data-testid', `${ROW_PREFIX}e2e-tidewater-registry-uid`);
    await expect(rows.nth(2)).toHaveAttribute('data-testid', `${ROW_PREFIX}e2e-harbor-mesh-uid`);
    await expect(rows.nth(3)).toHaveAttribute('data-testid', `${ROW_PREFIX}e2e-orbit-ledger-uid`);

    await expect(page.getByTestId(`my-formations-open-${CASCADE}`)).toHaveText('Cascade Data Alliance');
    await expect(page.getByTestId(`my-formations-stage-${CASCADE}`)).toContainText('Engaged');
    await expect(page.getByTestId(`my-formations-launch-${CASCADE}`)).toContainText('Oct 25');
    await expect(page.getByTestId(`my-formations-next-meeting-${CASCADE}`)).toContainText('Oct 1');

    // Missing data reads honestly.
    await expect(page.getByTestId('my-formations-stage-e2e-tidewater-registry-uid')).toContainText('Draft');
    await expect(page.getByTestId('my-formations-next-meeting-e2e-tidewater-registry-uid')).toContainText('No meeting scheduled');
    await expect(page.getByTestId('my-formations-launch-e2e-orbit-ledger-uid')).toContainText('Not set');
    await expect(page.getByTestId('my-formations-stage-e2e-orbit-ledger-uid')).toContainText('On hold');

    // Nothing from the retired checklist.
    await expect(page.getByTestId('my-formations-container')).not.toContainText(/checklist|\d+ of \d+|blocking|your items/i);
    await expect(page.getByTestId('my-formations-error')).toHaveCount(0);
    await expect(page.getByTestId('my-formations-empty-state')).toHaveCount(0);
  });

  test("a formation name is a real link to the project's overview and following it lands there", async ({ page }) => {
    // The destination is part of the mocked surface: without it `projectQueryParamGuard` would query the live backend.
    const project = buildBaseProject(FORMATION_PROJECT_SLUG, { name: 'Cascade Data Alliance', stage: 'Formation - Engaged' });
    await stubProjectLensItems(page, project);
    await page.route(`**/api/projects/${FORMATION_PROJECT_SLUG}`, (route) =>
      route.request().method() === 'GET' ? route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(project) }) : route.fallback()
    );
    await gotoMyFormations(page);

    const open = page.getByTestId(`my-formations-open-${CASCADE}`);
    await expect(open).toBeVisible({ timeout: DATA_LOAD_TIMEOUT });
    await expect(open).toHaveAttribute('href', `/project/overview?project=${FORMATION_PROJECT_SLUG}`);

    await open.click();
    await expect(page).toHaveURL(new RegExp(`/project/overview\\?project=${FORMATION_PROJECT_SLUG}$`), { timeout: DATA_LOAD_TIMEOUT });
    // The project's own overview rendered, not the not-found page the guard falls back to for an unresolved project.
    await expect(page.getByText('Cascade Data Alliance').first()).toBeVisible({ timeout: DATA_LOAD_TIMEOUT });
    await expect(page.getByText(/page not found/i)).toHaveCount(0);
  });

  test('filters by stage tab and by search, and Reset restores every row', async ({ page }) => {
    await gotoMyFormations(page);

    const rows = page.locator(`[data-testid^="${ROW_PREFIX}"]`);
    await expect(rows).toHaveCount(MY_FORMATIONS_ROWS.length, { timeout: DATA_LOAD_TIMEOUT });

    // Stage tab: only the exploratory row.
    await page.getByTestId('filter-pill-exploratory').click();
    await expect(rows).toHaveCount(1);
    await expect(rows.first()).toHaveAttribute('data-testid', `${ROW_PREFIX}e2e-harbor-mesh-uid`);

    await page.getByTestId('filter-pill-all').click();
    await expect(rows).toHaveCount(MY_FORMATIONS_ROWS.length);

    // Search narrows by formation name.
    const search = page.getByTestId('my-formations-search-input').locator('input');
    await search.fill('orbit');
    await expect(rows).toHaveCount(1);
    await expect(rows.first()).toHaveAttribute('data-testid', `${ROW_PREFIX}e2e-orbit-ledger-uid`);

    // Nothing matches: in-card "No results" with a Reset, never the page-level empty state.
    await search.fill('no such formation');
    await expect(page.getByTestId('my-formations-no-results')).toBeVisible();
    await expect(page.getByTestId('my-formations-empty-state')).toHaveCount(0);

    await page
      .getByTestId('my-formations-no-results')
      .getByRole('button', { name: /reset filters/i })
      .click();
    await expect(rows).toHaveCount(MY_FORMATIONS_ROWS.length);
  });

  test('shows the empty state when the caller has no formations', async ({ page }) => {
    await gotoMyFormations(page, { responses: [{ status: 200, body: { formations: [], state: 'complete' } }] });

    await expect(page.getByTestId('my-formations-empty-state')).toBeVisible({ timeout: DATA_LOAD_TIMEOUT });
    await expect(page.getByTestId('my-formations-empty-state')).toContainText('No formations yet');
    await expect(page.getByTestId('my-formations-card')).toHaveCount(0);
  });

  test('shows the error state when the read fails and Retry re-requests it', async ({ page }) => {
    await gotoMyFormations(page, {
      responses: [{ status: 500 }, { status: 200, body: { formations: MY_FORMATIONS_ROWS, state: 'complete' } }],
    });

    await expect(page.getByTestId('my-formations-error')).toBeVisible({ timeout: DATA_LOAD_TIMEOUT });
    await expect(page.getByTestId('my-formations-empty-state')).toHaveCount(0);

    const retried = page.waitForResponse((response) => response.url().includes('/api/user/formations'), { timeout: DATA_LOAD_TIMEOUT });
    await page.getByTestId('my-formations-retry').click();
    await retried;

    await expect(page.locator(`[data-testid^="${ROW_PREFIX}"]`)).toHaveCount(MY_FORMATIONS_ROWS.length, { timeout: DATA_LOAD_TIMEOUT });
    await expect(page.getByTestId('my-formations-error')).toHaveCount(0);
  });

  test('shows only the Pipeline note, not an empty state, to the formation team with no formations of their own', async ({ page }) => {
    await gotoMyFormations(page, {
      responses: [{ status: 200, body: { formations: [], state: 'complete' } }],
      access: { is_formation_team: true, is_lf_staff: false },
    });

    await expect(page.getByTestId('my-formations-pipeline-callout')).toBeVisible({ timeout: DATA_LOAD_TIMEOUT });
    await expect(page.getByTestId('my-formations-pipeline-link')).toHaveAttribute('href', /\/foundation\/formations\?project=tlf/);
    await expect(page.getByTestId('my-formations-empty-state')).toHaveCount(0);
    await expect(page.getByTestId('my-formations-card')).toHaveCount(0);
  });

  test('is absent from the sidebar and redirects to the Dashboard while formation-enabled is off', async ({ page }) => {
    await gotoMyFormations(page, { flagEnabled: false });

    await expect(page).toHaveURL(/^https?:\/\/[^/]+\/$/, { timeout: DATA_LOAD_TIMEOUT });
    // Wait for the Me sidebar to render before asserting the item's absence, or an unloaded page
    // would pass vacuously.
    await expect(page.getByTestId('sidebar-item-my-dashboard')).toBeVisible({ timeout: DATA_LOAD_TIMEOUT });
    await expect(page.getByTestId('sidebar-my-formations')).toHaveCount(0);
    await expect(page.getByTestId('my-formations-title')).toHaveCount(0);
  });
});
