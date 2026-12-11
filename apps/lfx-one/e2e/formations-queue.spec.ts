// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

/** Formations queue E2E (GH-1958, #7028). Deterministic via route mocks. */

import { expect, Page, test } from '@playwright/test';

import { gotoFormationsQueue, setPersonaCookie, skipWhenAuthMissing, stubFormationFlag, stubNavLensItems, stubPersona } from './helpers/formation-page.helper';

test.setTimeout(60_000);

const ELEMENT_TIMEOUT = 10_000;
const SIDEBAR_LOAD_TIMEOUT = 20_000;

interface AccessAnswer {
  is_formation_team: boolean;
  is_lf_staff: boolean;
}

/** What `GET /api/project-applications/access` answers: the page's Pipeline is the formation team's, and LF staff's read-only view of it. */
async function stubAccess(page: Page, access: AccessAnswer): Promise<void> {
  await page.route('**/api/project-applications/access*', (route) =>
    route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(access) })
  );
}

/** An empty Pipeline: these tests are about who reaches the page and which tabs it shows, not its rows. */
async function stubEmptyPipeline(page: Page): Promise<void> {
  await page.route('**/api/formations/pipeline*', (route) =>
    route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        rows: [],
        counts: { all: 0, prospect: 0, exploratory: 0, engaged: 0, on_hold: 0, disengaged: 0, confidential: 0, archived: 0 },
        viewer: 'formation_team',
      }),
    })
  );
}

test.describe('Formations queue (GH-1958, #7028)', () => {
  test.beforeEach(async ({ page }) => {
    await stubFormationFlag(page, true);
    await stubPersona(page, true);
    await setPersonaCookie(page);
    await stubNavLensItems(page);
    await stubEmptyPipeline(page);
  });

  test('the formation team lands on Pipeline with Pipeline and Project proposals tabs, and no checklist health tiles', async ({ page }) => {
    await stubAccess(page, { is_formation_team: true, is_lf_staff: false });
    await gotoFormationsQueue(page);

    await expect(page.getByTestId('formations-queue-container')).toBeVisible({ timeout: SIDEBAR_LOAD_TIMEOUT });
    await expect(page.getByTestId('formations-queue-pipeline')).toBeVisible({ timeout: ELEMENT_TIMEOUT });
    await expect(page.getByTestId('formations-queue-page-tabs-pipeline')).toHaveAttribute('aria-selected', 'true');
    await expect(page.getByTestId('formations-queue-page-tabs-proposals')).toBeVisible();
    await expect(page.getByTestId('formations-queue-page-tabs-formations')).toHaveCount(0);
    await expect(page.getByTestId('stat-card-Ready to activate')).toHaveCount(0);
    await expect(page.getByTestId('stat-card-Blocked')).toHaveCount(0);
    await expect(page.getByTestId('formations-queue-container')).not.toContainText(/checklist|\d+ of \d+|blocking/i);
  });

  test('LF staff see Pipeline read-only, without the Project proposals tab', async ({ page }) => {
    await stubAccess(page, { is_formation_team: false, is_lf_staff: true });
    await gotoFormationsQueue(page);

    await expect(page.getByTestId('formations-queue-pipeline')).toBeVisible({ timeout: SIDEBAR_LOAD_TIMEOUT });
    await expect(page.getByTestId('formations-queue-page-tabs-proposals')).toHaveCount(0);
  });

  test('a non-auditor contributor is redirected to /foundation/overview', async ({ page }) => {
    await stubPersona(page, false);

    await gotoFormationsQueue(page);

    await expect(page, 'non-auditor should be redirected away from the Formations queue').toHaveURL(/\/foundation\/overview/, { timeout: ELEMENT_TIMEOUT });
  });

  test('an auditor who is neither formation team nor LF staff is redirected to /foundation/overview instead of an empty page', async ({ page }) => {
    await stubAccess(page, { is_formation_team: false, is_lf_staff: false });

    await gotoFormationsQueue(page);

    await expect(page).toHaveURL(/\/foundation\/overview/, { timeout: ELEMENT_TIMEOUT });
  });

  test('a foundation other than The Linux Foundation is redirected to its overview, keeping ?project=', async ({ page }) => {
    await stubAccess(page, { is_formation_team: true, is_lf_staff: false });

    await page.goto('/', { waitUntil: 'domcontentloaded' });
    skipWhenAuthMissing(page);
    await page.goto('/foundation/formations?project=cncf', { waitUntil: 'domcontentloaded' });
    skipWhenAuthMissing(page);

    await expect(page).toHaveURL(/\/foundation\/overview\?project=cncf/, { timeout: ELEMENT_TIMEOUT });
  });

  test('the retired ?tab=formations link lands on Pipeline and drops the param', async ({ page }) => {
    await stubAccess(page, { is_formation_team: true, is_lf_staff: false });

    await page.goto('/', { waitUntil: 'domcontentloaded' });
    skipWhenAuthMissing(page);
    await page.goto('/foundation/formations?tab=formations', { waitUntil: 'domcontentloaded' });
    skipWhenAuthMissing(page);

    await expect(page.getByTestId('formations-queue-pipeline')).toBeVisible({ timeout: SIDEBAR_LOAD_TIMEOUT });
    await expect(page).not.toHaveURL(/tab=formations/, { timeout: ELEMENT_TIMEOUT });
  });
});
