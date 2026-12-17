// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { ACCOUNT_COOKIE_KEY } from '@lfx-one/shared/constants/accounts.constants';
import { expect, Page, test } from '@playwright/test';

import {
  APP_HOME,
  FAMILY_ROLL_UP_NAME,
  FAMILY_ROOT_NAME,
  FAMILY_ROOT_UID,
  FAMILY_SEGMENT,
  FAMILY_SUB_NAME,
  openSelector,
  openSelectorFromHome,
  recordSegment,
  ROLL_UP_TABLE_PAGES,
  segmentCalls,
  SINGLE_COMPANY_PAGES,
  skipWhenAuthMissing,
  SOLO_NAME,
  SOLO_SLUG,
  SOLO_UID,
  stubRollUpBff,
} from './helpers/org-roll-up.helper';

const TIMEOUT = 30_000;
const ROLL_UP_EVENT = 'org_rollup_selected';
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
    await context.clearCookies({ name: ACCOUNT_COOKIE_KEY });
    await recordSegment(page);
  });

  test.describe('a caller with two companies in one family', () => {
    test.beforeEach(async ({ page }) => {
      await stubRollUpBff(page, { familySize: 2 });
    });

    test('R1: the roll-up is offered for the family, and only for it', async ({ page }) => {
      await openSelectorFromHome(page);

      const rollUp = page.getByTestId(`org-item-rollup-${FAMILY_ROOT_UID}`);
      await expect(rollUp).toBeVisible({ timeout: TIMEOUT });
      await expect(rollUp.getByTestId('org-item-rollup-name')).toHaveText(FAMILY_ROLL_UP_NAME);
      await expect(rollUp).toHaveAttribute('data-organization-count', '2');
      await expect(page.getByTestId(`org-item-rollup-${SOLO_UID}`)).toHaveCount(0);
    });

    test('R2: picking the roll-up lands on its Memberships page, and a reload and a deep link restore it', async ({ page, context }) => {
      test.setTimeout(240_000);
      await openSelectorFromHome(page);
      await page.getByTestId(`org-item-rollup-${FAMILY_ROOT_UID}`).click();

      await expect(page).toHaveURL(ROLL_UP_HOME, { timeout: TIMEOUT });
      await expect(page.getByTestId('org-selector')).toContainText(FAMILY_ROLL_UP_NAME, { timeout: TIMEOUT });
      await expect
        .poll(async () => (await segmentCalls(page)).filter((call) => call.kind === 'track' && call.name === ROLL_UP_EVENT), {
          timeout: TIMEOUT,
        })
        .toEqual([{ kind: 'track', name: ROLL_UP_EVENT, properties: { familyRootId: FAMILY_ROOT_UID, organizationCount: 2, source: 'family-row' } }]);

      await page.reload({ waitUntil: 'domcontentloaded' });
      await expect(page).toHaveURL(ROLL_UP_HOME, { timeout: TIMEOUT });
      await expect(page.getByTestId('org-selector')).toContainText(FAMILY_ROLL_UP_NAME, { timeout: TIMEOUT });

      await context.clearCookies({ name: ACCOUNT_COOKIE_KEY });
      await openRollUp(page, 'memberships');
      await expect(page).toHaveURL(ROLL_UP_HOME, { timeout: TIMEOUT });
    });

    for (const { path, companyHeader, errorStates } of ROLL_UP_TABLE_PAGES) {
      test(`R3: the ${path} page lists each company's rows under a Company column in the roll-up`, async ({ page }) => {
        await openRollUp(page, path);

        await expect(page).toHaveURL(new RegExp(`/company/${FAMILY_SEGMENT}/${path}(\\?|#|$)`), { timeout: TIMEOUT });
        await expect(page.getByRole('combobox', { name: 'Filter by company', exact: true })).toBeVisible({ timeout: TIMEOUT });
        await expect(page.getByTestId(companyHeader)).toHaveText('Company', { timeout: TIMEOUT });
        for (const company of [FAMILY_ROOT_NAME, FAMILY_SUB_NAME]) {
          await expect(page.getByRole('cell', { name: company, exact: true }).first()).toBeVisible({ timeout: TIMEOUT });
        }
        for (const errorState of [...errorStates, 'org-rollup-unavailable']) {
          await expect(page.getByTestId(errorState), `${errorState} should not be shown`).toHaveCount(0);
        }
      });
    }

    test('R3: the Dashboard renders one Foundations and Projects section per company', async ({ page }) => {
      await openRollUp(page, 'overview');

      await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
      const titles = page.getByTestId('org-overview-foundations-and-projects-title');
      await expect(titles).toHaveCount(2, { timeout: TIMEOUT });
      await expect(titles.filter({ hasText: `${FAMILY_ROOT_NAME}'s Foundations and Projects` })).toHaveCount(1);
      await expect(titles.filter({ hasText: `${FAMILY_SUB_NAME}'s Foundations and Projects` })).toHaveCount(1);
      await expect(page.getByTestId('org-overview-foundations-and-projects-table')).toHaveCount(2, { timeout: TIMEOUT });
      await expect(page.getByTestId('org-overview-foundations-and-projects-error')).toHaveCount(0);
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
      await expect(page.getByRole('combobox', { name: 'Filter by company', exact: true })).toBeVisible({ timeout: TIMEOUT });
      await expect(page.getByTestId('org-projects-add-project')).toHaveCount(0);
      await expect(page.getByTestId('org-projects-workspace-trigger')).toHaveCount(0);
    });

    test('R6: picking a single company re-addresses to it and sends no roll-up event', async ({ page }) => {
      await openSelectorFromHome(page);
      await page.getByTestId(`org-item-${SOLO_UID}`).click();

      await expect(page).toHaveURL(new RegExp(`/company/${SOLO_SLUG}(/|\\?|#|$)`), { timeout: TIMEOUT });
      await expect(page.getByTestId('org-selector')).toContainText(SOLO_NAME, { timeout: TIMEOUT });
      await expect(page.getByTestId('org-selector-trigger-rollup-icon')).toHaveCount(0);
      expect((await segmentCalls(page)).filter((call) => call.name === ROLL_UP_EVENT)).toEqual([]);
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
