// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { expect, Page, test } from '@playwright/test';

import { ORG_ROLLUP_SELECTED_EVENT } from '../../../packages/shared/src/constants/org-lens-url.constants';
import {
  expectSegmentReady,
  FAMILY_ROLL_UP_NAME,
  FAMILY_ROOT_NAME,
  FAMILY_ROOT_UID,
  FAMILY_SEGMENT,
  FAMILY_SUB_NAME,
  openSelector,
  recordSegment,
  ROLL_UP_PAGES,
  segmentCalls,
  SINGLE_COMPANY_PAGES,
  skipWhenAuthMissing,
  SOLO_NAME,
  SOLO_SLUG,
  SOLO_UID,
  stubRollUpBff,
} from './helpers/org-roll-up.helper';

const TIMEOUT = 30_000;
const APP_HOME = '/company';
const ROLL_UP_HOME = new RegExp(`/company/${FAMILY_SEGMENT}/memberships(\\?|#|$)`);

test.setTimeout(120_000);

async function openRollUp(page: Page, path: string): Promise<void> {
  await page.goto(`/company/${FAMILY_SEGMENT}/${path}`, { waitUntil: 'domcontentloaded' });
  skipWhenAuthMissing(page);
  await expect(page.getByTestId('org-selector')).toContainText(FAMILY_ROLL_UP_NAME, { timeout: TIMEOUT });
}

test.describe('Family roll-up', () => {
  test.use({ viewport: { width: 1440, height: 900 } });

  test.beforeEach(async ({ context, page }) => {
    await context.clearCookies({ name: 'lfx-selected-account' });
    await recordSegment(page);
  });

  test.describe('a caller with two companies in one family', () => {
    test.beforeEach(async ({ page }) => {
      await stubRollUpBff(page, { familySize: 2 });
    });

    test('R1: the roll-up is offered for the family, and only for it', async ({ page }) => {
      await page.goto(APP_HOME, { waitUntil: 'domcontentloaded' });
      skipWhenAuthMissing(page);
      await openSelector(page);

      const rollUp = page.getByTestId(`org-item-rollup-${FAMILY_ROOT_UID}`);
      await expect(rollUp).toBeVisible({ timeout: TIMEOUT });
      await expect(rollUp.getByTestId('org-item-rollup-name')).toHaveText(FAMILY_ROLL_UP_NAME);
      await expect(rollUp).toHaveAttribute('data-organization-count', '2');
      await expect(page.getByTestId(`org-item-rollup-${SOLO_UID}`)).toHaveCount(0);
    });

    test('R2: picking the roll-up lands on its Memberships page, and a reload and a deep link restore it', async ({ page, context }) => {
      await page.goto(APP_HOME, { waitUntil: 'domcontentloaded' });
      skipWhenAuthMissing(page);
      await expectSegmentReady(page);
      await openSelector(page);
      await page.getByTestId(`org-item-rollup-${FAMILY_ROOT_UID}`).click();

      await expect(page).toHaveURL(ROLL_UP_HOME, { timeout: TIMEOUT });
      await expect(page.getByTestId('org-selector')).toContainText(FAMILY_ROLL_UP_NAME, { timeout: TIMEOUT });
      await expect
        .poll(async () => (await segmentCalls(page)).filter((call) => call.kind === 'track' && call.name === ORG_ROLLUP_SELECTED_EVENT), {
          timeout: TIMEOUT,
        })
        .toEqual([
          { kind: 'track', name: ORG_ROLLUP_SELECTED_EVENT, properties: { familyRootId: FAMILY_ROOT_UID, organizationCount: 2, source: 'family-row' } },
        ]);

      await page.reload({ waitUntil: 'domcontentloaded' });
      await expect(page).toHaveURL(ROLL_UP_HOME, { timeout: TIMEOUT });
      await expect(page.getByTestId('org-selector')).toContainText(FAMILY_ROLL_UP_NAME, { timeout: TIMEOUT });

      await context.clearCookies({ name: 'lfx-selected-account' });
      await openRollUp(page, 'memberships');
      await expect(page).toHaveURL(ROLL_UP_HOME, { timeout: TIMEOUT });
    });

    for (const path of ROLL_UP_PAGES.filter((candidate) => candidate !== 'overview')) {
      test(`R3: the ${path} page renders its Company filter in the roll-up`, async ({ page }) => {
        await openRollUp(page, path);

        await expect(page).toHaveURL(new RegExp(`/company/${FAMILY_SEGMENT}/${path}(\\?|#|$)`), { timeout: TIMEOUT });
        await expect(page.getByRole('combobox', { name: 'Filter by company' })).toBeVisible({ timeout: TIMEOUT });
        await expect(page.getByTestId('org-rollup-unavailable')).toHaveCount(0);
      });
    }

    test('R3: the Dashboard renders one Foundations and Projects section per company', async ({ page }) => {
      await openRollUp(page, 'overview');

      await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
      const titles = page.getByTestId('org-overview-foundations-and-projects-title');
      await expect(titles).toHaveCount(2, { timeout: TIMEOUT });
      await expect(titles.filter({ hasText: `${FAMILY_ROOT_NAME}'s Foundations and Projects` })).toHaveCount(1);
      await expect(titles.filter({ hasText: `${FAMILY_SUB_NAME}'s Foundations and Projects` })).toHaveCount(1);
    });

    test('R4: single-company pages are absent from the roll-up sidebar and their addresses redirect to Memberships', async ({ page }) => {
      await openRollUp(page, 'memberships');

      const sidebar = page.getByTestId('sidebar');
      await expect(sidebar.getByRole('link', { name: 'Memberships', exact: true })).toBeVisible({ timeout: TIMEOUT });
      for (const { label } of SINGLE_COMPANY_PAGES) {
        await expect(sidebar.getByRole('link', { name: label, exact: true })).toHaveCount(0);
      }

      for (const { path } of SINGLE_COMPANY_PAGES) {
        await page.goto(`/company/${FAMILY_SEGMENT}/${path}`, { waitUntil: 'domcontentloaded' });
        await expect(page, `/${path} should redirect to the roll-up's Memberships page`).toHaveURL(ROLL_UP_HOME, { timeout: TIMEOUT });
      }
    });

    test('R5: Projects hides Add Project and the workspace picker in the roll-up', async ({ page }) => {
      await openRollUp(page, 'projects');

      await expect(page.getByTestId('org-projects-toolbar')).toBeVisible({ timeout: TIMEOUT });
      await expect(page.getByRole('combobox', { name: 'Filter by company' })).toBeVisible({ timeout: TIMEOUT });
      await expect(page.getByTestId('org-projects-add-project')).toHaveCount(0);
      await expect(page.getByTestId('org-projects-workspace-trigger')).toHaveCount(0);
    });

    test('R6: picking a single company re-addresses to it and sends no roll-up event', async ({ page }) => {
      await page.goto(APP_HOME, { waitUntil: 'domcontentloaded' });
      skipWhenAuthMissing(page);
      await expectSegmentReady(page);
      await openSelector(page);
      await page.getByTestId(`org-item-${SOLO_UID}`).click();

      await expect(page).toHaveURL(new RegExp(`/company/${SOLO_SLUG}(/|\\?|#|$)`), { timeout: TIMEOUT });
      await expect(page.getByTestId('org-selector')).toContainText(SOLO_NAME, { timeout: TIMEOUT });
      await expect(page.getByTestId('org-selector-trigger-rollup-icon')).toHaveCount(0);
      expect((await segmentCalls(page)).filter((call) => call.name === ORG_ROLLUP_SELECTED_EVENT)).toEqual([]);
    });
  });

  test('R1: a caller whose companies each sit in their own family is offered no roll-up', async ({ page }) => {
    await stubRollUpBff(page, { familySize: 1 });
    const rollUpSet = page.waitForResponse('**/api/orgs/me/roll-up-set*', { timeout: TIMEOUT });
    await page.goto(APP_HOME, { waitUntil: 'domcontentloaded' });
    skipWhenAuthMissing(page);
    await rollUpSet;
    await openSelector(page);

    await expect(page.getByTestId(`org-item-${SOLO_UID}`)).toBeVisible({ timeout: TIMEOUT });
    await expect(page.getByTestId('org-selector-rollup-group')).toHaveCount(0);
  });
});
