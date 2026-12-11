// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

/** Formations queue structural contract (GH-1958, #7028): the page tabs and what is nested in the container. Deterministic via route mocks. */

import { expect, test } from '@playwright/test';

import { gotoFormationsQueue, setPersonaCookie, stubFormationFlag, stubNavLensItems, stubPersona } from './helpers/formation-page.helper';

test.setTimeout(60_000);

const ELEMENT_TIMEOUT = 10_000;
const SIDEBAR_LOAD_TIMEOUT = 20_000;

test.describe('Formations queue — structural contract', () => {
  test.beforeEach(async ({ page }) => {
    await stubFormationFlag(page, true);
    await stubPersona(page, true);
    await setPersonaCookie(page);
    await stubNavLensItems(page);
    await page.route('**/api/project-applications/access*', (route) =>
      route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ is_formation_team: true, is_lf_staff: false }) })
    );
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
    await gotoFormationsQueue(page);
    await expect(page.getByTestId('formations-queue-container')).toBeVisible({ timeout: SIDEBAR_LOAD_TIMEOUT });
  });

  test('offers exactly the Pipeline and Project proposals page tabs, Pipeline first and selected', async ({ page }) => {
    const pipeline = page.getByTestId('formations-queue-page-tabs-pipeline');
    const proposals = page.getByTestId('formations-queue-page-tabs-proposals');

    await expect(pipeline).toBeVisible({ timeout: ELEMENT_TIMEOUT });
    await expect(pipeline).toHaveAttribute('aria-selected', 'true');
    await expect(proposals).toHaveAttribute('aria-selected', 'false');
    await expect(page.getByTestId('formations-queue-page-tabs').getByRole('tab')).toHaveCount(2);
  });

  test('nests the Pipeline in the container, with no legacy table, stat tiles or checklist wording', async ({ page }) => {
    const container = page.getByTestId('formations-queue-container');

    await expect(container.getByTestId('formations-queue-pipeline')).toBeAttached({ timeout: ELEMENT_TIMEOUT });
    await expect(page.getByTestId('formations-table-card')).toHaveCount(0);
    await expect(page.getByTestId('stat-card-Ready to activate')).toHaveCount(0);
    await expect(page.getByTestId('stat-card-Blocked')).toHaveCount(0);
    await expect(container).not.toContainText(/checklist|\d+ of \d+|blocking/i);
  });

  test('switching to Project proposals nests the staff queue in place of the Pipeline', async ({ page }) => {
    await page.getByTestId('formations-queue-page-tabs-proposals').click();

    await expect(page.getByTestId('formations-queue-proposals')).toBeAttached({ timeout: ELEMENT_TIMEOUT });
    await expect(page.getByTestId('formations-queue-pipeline')).toHaveCount(0);
  });
});
