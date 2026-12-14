// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

/**
 * Admin program detail — Activity tab structure (linuxfoundation/lfx-mentorship#503).
 *
 * Companion to `mentorship-admin-program-activity.spec.ts` (content). Asserts the data-testid contract of the empty,
 * unavailable, cut-off and paged states, without user-facing copy. Every read is stubbed with synthetic data.
 *
 * Prerequisites:
 *   - Dev server reachable at the Playwright baseURL (default http://localhost:4200)
 *   - apps/lfx-one/.env populated with TEST_USERNAME / TEST_PASSWORD (tests skip otherwise)
 */

import { MentorshipActivityResponse } from '@lfx-one/shared/interfaces';
import { expect, Page, test } from '@playwright/test';

import { skipWhenAuthMissing } from './helpers/auth.helper';
import { MENTOR_PAGE_LOAD_TIMEOUT, openMentorPage } from './helpers/mentor-profile.helper';
import { ACTIVITY_ROWS, manyActivityRows, setActivityFlag, stubActivity, stubActivityAccess } from './helpers/mentorship-admin-activity.helper';
import { ADMIN_PROGRAM_URL, AdminProgramRequests, stubAdminMentees, stubAdminProgramPage, stubAdminTasks } from './helpers/mentorship-admin-program.helper';

test.beforeEach(() => skipWhenAuthMissing());

test.setTimeout(60_000);

// The sidebar `openMentorPage` waits on is `hidden lg:flex`, so pin a desktop viewport.
test.use({ viewport: { width: 1440, height: 900 } });

/** Opens the Activity tab, answering each activity read with the next of `answers` (the last one repeats). */
async function openActivity(page: Page, answers: (MentorshipActivityResponse | number)[]): Promise<void> {
  const requests: AdminProgramRequests = { mentees: [], tasks: [] };
  let call = 0;
  await setActivityFlag(page);
  await stubActivityAccess(page, true);
  await stubActivity(page, () => answers[Math.min(call++, answers.length - 1)]);
  await stubAdminProgramPage(page);
  await stubAdminMentees(page, requests);
  await stubAdminTasks(page, requests);
  await openMentorPage(page, ADMIN_PROGRAM_URL);
  await page.getByTestId('mentorship-program-detail-tab-activity').click({ timeout: MENTOR_PAGE_LOAD_TIMEOUT });
}

test.describe('Admin program detail — Activity tab structure', () => {
  test('renders the filters, a day group and one row per change', async ({ page }) => {
    await openActivity(page, [{ data: ACTIVITY_ROWS }]);
    await expect(page.getByTestId('mentorship-activity-tab-filters')).toBeVisible({ timeout: MENTOR_PAGE_LOAD_TIMEOUT });
    await expect(page.getByTestId('mentorship-activity-tab-action-filter')).toBeVisible();
    await expect(page.getByTestId('mentorship-activity-tab-date-filter')).toBeVisible();
    await expect(page.getByTestId('mentorship-activity-tab-day')).toHaveCount(1);
    await expect(page.getByTestId('mentorship-activity-tab-row')).toHaveCount(ACTIVITY_ROWS.length);
    await expect(page.getByTestId('mentorship-activity-tab-toggle-changes')).toHaveCount(1);
  });

  test('renders the empty state for a program with no activity', async ({ page }) => {
    await openActivity(page, [{ data: [] }]);
    await expect(page.getByTestId('mentorship-activity-tab-empty')).toBeVisible({ timeout: MENTOR_PAGE_LOAD_TIMEOUT });
    await expect(page.getByTestId('mentorship-activity-tab-no-match')).toHaveCount(0);
    await expect(page.getByTestId('mentorship-activity-tab-clear-filters-bar')).toHaveCount(0);
  });

  test('renders only the cut-off notice when a cut-off history has no rows', async ({ page }) => {
    await openActivity(page, [{ data: [], truncated: true }]);
    await expect(page.getByTestId('mentorship-activity-tab-truncated')).toBeVisible({ timeout: MENTOR_PAGE_LOAD_TIMEOUT });
    await expect(page.getByTestId('mentorship-activity-tab-empty')).toHaveCount(0);
  });

  test('renders the unavailable state with a Retry that reads again', async ({ page }) => {
    await openActivity(page, [503, { data: ACTIVITY_ROWS }]);
    await expect(page.getByTestId('mentorship-activity-tab-unavailable')).toBeVisible({ timeout: MENTOR_PAGE_LOAD_TIMEOUT });

    await page.getByTestId('mentorship-activity-tab-retry').click();

    await expect(page.getByTestId('mentorship-activity-tab-row')).toHaveCount(ACTIVITY_ROWS.length);
    await expect(page.getByTestId('mentorship-activity-tab-unavailable')).toHaveCount(0);
  });

  test('renders 100 rows, then the rest on Load more', async ({ page }) => {
    await openActivity(page, [{ data: manyActivityRows(130) }]);
    await expect(page.getByTestId('mentorship-activity-tab-row')).toHaveCount(100, { timeout: MENTOR_PAGE_LOAD_TIMEOUT });

    await page.getByTestId('mentorship-activity-tab-load-more').getByRole('button').click();

    await expect(page.getByTestId('mentorship-activity-tab-row')).toHaveCount(130);
    await expect(page.getByTestId('mentorship-activity-tab-load-more')).toHaveCount(0);
  });
});
