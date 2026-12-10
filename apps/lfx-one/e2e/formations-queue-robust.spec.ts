// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

/**
 * Formations queue — robust structural tests (GH-1958). Asserts the data-testid contract, table
 * DOM shape, and per-row action nesting independent of copy/content — see formations-queue.spec.ts
 * for the content-based behavior coverage.
 */

import { expect, test } from '@playwright/test';

import { mockFormationsQueue } from './fixtures/mock-data';
import { FormationApiMockHelper } from './helpers/formation-api-mock.helper';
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
    await FormationApiMockHelper.setupFormationsQueueMock(page);
    await gotoFormationsQueue(page);
    await expect(page.getByTestId('formations-queue-container')).toBeVisible({ timeout: SIDEBAR_LOAD_TIMEOUT });
  });

  test.describe('Container nesting', () => {
    test('nests the table card containing status tabs, search input, and the table', async ({ page }) => {
      const card = page.getByTestId('formations-table-card');
      await expect(card).toBeVisible({ timeout: ELEMENT_TIMEOUT });
      await expect(card.getByTestId('formations-status-tabs')).toBeAttached();
      await expect(card.getByTestId('formations-search-input')).toBeAttached();
      await expect(card.getByTestId('formations-table')).toBeAttached();
    });

    test('renders no stat tiles: the checklist health tiles are retired (#7028)', async ({ page }) => {
      await expect(page.getByTestId('formations-table-card')).toBeVisible({ timeout: ELEMENT_TIMEOUT });
      await expect(page.locator('[data-testid^="stat-card-"]')).toHaveCount(0);
    });

    test('renders a filter pill for "all" and every queue sub-stage', async ({ page }) => {
      const tabs = page.getByTestId('formations-status-tabs');
      for (const id of ['all', 'exploratory', 'engaged', 'on_hold']) {
        const pill = tabs.getByTestId(`filter-pill-${id}`);
        await expect(pill).toBeAttached();
        await expect(pill).toHaveAttribute('aria-pressed', id === 'all' ? 'true' : 'false');
      }
    });
  });

  test.describe('Table structure', () => {
    test('the real <table> element carries the ariaLabel contract', async ({ page }) => {
      const table = page.getByTestId('formations-table').locator('table');
      await expect(table).toHaveAttribute('aria-label', 'Formations queue');
    });

    test('the header row has the 3 documented columns in order', async ({ page }) => {
      const headers = page.getByTestId('formations-table').locator('thead th');
      await expect(headers).toHaveCount(3);
      await expect(headers.nth(0)).toHaveText('Formation');
      await expect(headers.nth(1)).toHaveText('Stage');
      await expect(headers.nth(2)).toHaveText('Announcement');
    });

    test('renders one row per queue formation, keyed by uid, each with a stage tag and an announcement cell', async ({ page }) => {
      for (const row of mockFormationsQueue) {
        await expect(page.getByTestId(`formations-table-row-${row.formation_uid}`)).toBeAttached();
        await expect(page.getByTestId(`formations-table-stage-${row.formation_uid}`)).toBeAttached();
        await expect(page.getByTestId(`formations-table-announcement-${row.formation_uid}`)).toBeAttached();
        await expect(page.getByTestId(`formations-table-progress-${row.formation_uid}`)).toHaveCount(0);
        await expect(page.getByTestId(`formations-table-blocking-${row.formation_uid}`)).toHaveCount(0);
      }
    });

    test('a formation name is a real link to its formation page', async ({ page }) => {
      for (const row of mockFormationsQueue) {
        const link = page.getByTestId(`formations-table-open-${row.formation_uid}`);
        await expect(link).toBeAttached();
        expect(await link.evaluate((el) => el.tagName)).toBe('A');
      }
    });
  });

  test.describe('Empty and error state contract', () => {
    test('an empty result set renders the empty-state container in place of the table', async ({ page }) => {
      await FormationApiMockHelper.setupFormationsQueueMock(page, []);
      await gotoFormationsQueue(page);

      await expect(page.getByTestId('formations-table-empty')).toBeVisible({ timeout: ELEMENT_TIMEOUT });
      await expect(page.getByTestId('formations-table')).toHaveCount(0);
    });

    test('a 500 from the queue endpoint nests a retry button in place of the table', async ({ page }) => {
      await page.route('**/api/formations*', (route) => {
        if (route.request().method() !== 'GET') return route.fallback();
        return route.fulfill({ status: 500, contentType: 'application/json', body: '{}' });
      });
      await gotoFormationsQueue(page);

      const error = page.getByTestId('formations-queue-inline-error');
      await expect(error).toBeVisible({ timeout: ELEMENT_TIMEOUT });
      const retry = error.getByTestId('formations-queue-retry');
      await expect(retry).toBeAttached();
      expect(await retry.evaluate((el) => el.tagName)).toBe('BUTTON');
      await expect(page.getByTestId('formations-table-card')).toHaveCount(0);
    });
  });
});
