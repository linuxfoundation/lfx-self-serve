// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

/**
 * Admin program detail — Activity tab content (linuxfoundation/lfx-mentorship#503, tasks T043 and T055).
 *
 * Companion to `mentorship-admin-program-activity-robust.spec.ts` (structure). Asserts who and what each row says, the
 * changes behind the toggle, the filters the tab sends, and when the tab is listed at all. The flag is set through the
 * local override and every read is stubbed with synthetic data.
 *
 * Prerequisites:
 *   - Dev server reachable at the Playwright baseURL (default http://localhost:4200)
 *   - apps/lfx-one/.env populated with TEST_USERNAME / TEST_PASSWORD (tests skip otherwise)
 */

import { expect, Page, test } from '@playwright/test';

import { skipWhenAuthMissing } from './helpers/auth.helper';
import { MENTOR_PAGE_LOAD_TIMEOUT, openMentorPage } from './helpers/mentor-profile.helper';
import { ACTIVITY_NOW, ACTIVITY_ROWS, setActivityFlag, stubActivity, stubActivityAccess } from './helpers/mentorship-admin-activity.helper';
import {
  ADMIN_OPEN_TERM_NAME,
  ADMIN_PROGRAM_URL,
  AdminProgramRequests,
  stubAdminMentees,
  stubAdminProgramPage,
  stubAdminTasks,
} from './helpers/mentorship-admin-program.helper';

test.beforeEach(() => skipWhenAuthMissing());

test.setTimeout(60_000);

// The sidebar `openMentorPage` waits on is `hidden lg:flex`, so pin a desktop viewport.
test.use({ viewport: { width: 1440, height: 900 } });

async function openProgram(page: Page, options: { flag?: boolean; canView?: boolean; asked?: string[]; queries?: URLSearchParams[] } = {}): Promise<void> {
  const requests: AdminProgramRequests = { mentees: [], tasks: [] };
  await setActivityFlag(page, options.flag ?? true);
  await stubActivityAccess(page, options.canView ?? true, options.asked);
  await stubActivity(page, (query) => (query.get('action') === 'program-archived' ? { data: [] } : { data: ACTIVITY_ROWS }), options.queries);
  await stubAdminProgramPage(page);
  await stubAdminMentees(page, requests);
  await stubAdminTasks(page, requests);
  await openMentorPage(page, ADMIN_PROGRAM_URL);
  await expect(page.getByTestId('mentorship-current-mentees-tab')).toBeVisible({ timeout: MENTOR_PAGE_LOAD_TIMEOUT });
}

async function openActivity(page: Page, queries?: URLSearchParams[]): Promise<void> {
  await openProgram(page, { queries });
  await page.getByTestId('mentorship-program-detail-tab-activity').click();
  await expect(page.getByTestId('mentorship-activity-tab-row').first()).toBeVisible({ timeout: MENTOR_PAGE_LOAD_TIMEOUT });
}

const row = (page: Page, n: number) => page.getByTestId('mentorship-activity-tab-row').nth(n);

test.describe('Admin program detail — Activity tab', () => {
  test('lists Activity last, with no count, for an auditor while the flag is on', async ({ page }) => {
    await openProgram(page);
    const tabs = page.locator('[data-testid^="mentorship-program-detail-tab-"][role="tab"]');
    await expect(tabs.last()).toHaveAttribute('data-testid', 'mentorship-program-detail-tab-activity');
    await expect(page.getByTestId('mentorship-program-detail-tab-activity')).toHaveText('Activity');
  });

  test('is not listed, nor asked about, while the flag is off', async ({ page }) => {
    const asked: string[] = [];
    await openProgram(page, { flag: false, asked });
    await expect(page.getByTestId('mentorship-program-detail-tab-terms')).toBeVisible();
    await expect(page.getByTestId('mentorship-program-detail-tab-activity')).toHaveCount(0);
    expect(asked).toEqual([]);
  });

  test('is not listed for a viewer who cannot audit the program, such as a mentor', async ({ page }) => {
    // The tab is hidden until the access answer arrives, so wait for it: a check before then would pass regardless.
    const answered = page.waitForResponse((response) => new URL(response.url()).pathname.endsWith('/activity/access'));
    await openProgram(page, { canView: false });
    await answered;
    await expect(page.getByTestId('mentorship-program-detail-tab-terms')).toBeVisible();
    await expect(page.getByTestId('mentorship-program-detail-tab-activity')).toHaveCount(0);
  });

  test('says who changed what, under Today', async ({ page }) => {
    await openActivity(page);
    await expect(page.getByTestId('mentorship-activity-tab-day').first().locator('h3')).toHaveText('Today');
    await expect(row(page, 0)).toContainText('Test Admin');
    await expect(row(page, 0)).toContainText('Edited the program');
    await expect(row(page, 1)).toContainText('System');
    await expect(row(page, 1)).toContainText(`Closed term ${ADMIN_OPEN_TERM_NAME}`);
    await expect(row(page, 2)).toContainText('Added mentor Test Mentor');
    await expect(row(page, 3)).toContainText('Invited mentor');
    await expect(row(page, 3)).toContainText('Email invitation');
    await expect(row(page, 4)).toContainText('Test Invitee');
    await expect(row(page, 4)).toContainText('Declined invitation for mentor');
    await expect(row(page, 4)).toContainText('Email invitation');
  });

  test('keeps an edit collapsed, then shows its changes', async ({ page }) => {
    await openActivity(page);
    const toggle = row(page, 0).getByTestId('mentorship-activity-tab-toggle-changes');
    await expect(toggle).toHaveText(/Show 3 changes/);
    await expect(row(page, 0).getByTestId('mentorship-activity-tab-changes')).toHaveCount(0);

    await toggle.click();

    const changes = row(page, 0).getByTestId('mentorship-activity-tab-changes');
    await expect(toggle).toHaveText(/Hide changes/);
    await expect(changes).toContainText('Test Program Old');
    await expect(changes).toContainText('Test Program Admin');
    await expect(changes).toContainText('The old description.');
    await expect(changes).toContainText('The new description.');
    await expect(changes).toContainText('+ Rust');
    await expect(changes).toContainText('− Perl');
  });

  test('reads again with the chosen action, and clears it', async ({ page }) => {
    const queries: URLSearchParams[] = [];
    await openActivity(page, queries);

    await page.getByTestId('mentorship-activity-tab-action-filter').click();
    await page.getByRole('option', { name: 'Archived', exact: true }).click();

    await expect(page.getByTestId('mentorship-activity-tab-no-match')).toContainText('No activity matches these filters');
    expect(queries[queries.length - 1].get('action')).toBe('program-archived');
    await expect(page.getByTestId('mentorship-activity-tab-action-filter')).toContainText('Program · Archived');

    await page.getByTestId('mentorship-activity-tab-clear-filters').getByRole('button').click();

    await expect(row(page, 0)).toBeVisible();
    expect(queries[queries.length - 1].get('action')).toBeNull();
  });

  test("does not offer a mentor's own membership actions as filters", async ({ page }) => {
    await openActivity(page);

    await page.getByTestId('mentorship-activity-tab-action-filter').click();

    await expect(page.getByRole('option', { name: 'Archived', exact: true })).toBeVisible();
    for (const label of ['Asked to join', 'Withdrew', 'Accepted invitation', 'Declined invitation']) {
      await expect(page.getByRole('option', { name: label, exact: true })).toHaveCount(0);
    }
  });

  test('reads again from the start of the chosen range, and clears it', async ({ page }) => {
    const queries: URLSearchParams[] = [];
    await openActivity(page, queries);
    expect(queries[queries.length - 1].get('from')).toBeNull();

    await page.getByTestId('mentorship-activity-tab-date-filter').click();
    await page.getByRole('option', { name: 'Last 7 days', exact: true }).click();

    // The browser's clock is pinned to ACTIVITY_NOW, so the range reaches back exactly seven local days from it.
    const weekAgo = new Date(ACTIVITY_NOW);
    weekAgo.setDate(weekAgo.getDate() - 7);
    await expect.poll(() => queries[queries.length - 1].get('from')).toBe(weekAgo.toISOString());
    expect(queries[queries.length - 1].get('to')).toBeNull();
    await expect(page.getByTestId('mentorship-activity-tab-date-filter')).toContainText('Last 7 days');
    await expect(row(page, 0)).toBeVisible();

    await page.getByTestId('mentorship-activity-tab-clear-filters-bar').click();

    await expect.poll(() => queries[queries.length - 1].get('from')).toBeNull();
    await expect(page.getByTestId('mentorship-activity-tab-date-filter')).toContainText('All time');
  });
});
