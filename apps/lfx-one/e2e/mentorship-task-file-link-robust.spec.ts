// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

/**
 * The task file page behind the admin mentee export's file links — structural / data-testid contract
 * (linuxfoundation/lfx-mentorship#530).
 *
 * Companion to `mentorship-task-file-link.spec.ts` (content). This spec asserts, by testid, role and attribute rather
 * than copy, that each state is announced as a polite status, that Download again and Try again are buttons, and that
 * the refused and missing states lead back to Mentorship. The file read is stubbed with synthetic data.
 *
 * Prerequisites:
 *   - Dev server reachable at the Playwright baseURL (default http://localhost:4200)
 *   - apps/lfx-one/.env populated with TEST_USERNAME / TEST_PASSWORD (tests skip otherwise)
 */

import { MENTORSHIP_TASK_FILE_PAGE_PATH } from '@lfx-one/shared/constants/mentorship.constants';
import { expect, Page, test } from '@playwright/test';

import { skipWhenAuthMissing } from './helpers/auth.helper';
import { MENTOR_PAGE_LOAD_TIMEOUT } from './helpers/mentor-profile.helper';
import { stubTaskFile, TaskFileAnswer } from './helpers/mentorship-task-file-view.helper';

test.beforeEach(() => skipWhenAuthMissing());

test.setTimeout(60_000);

const TASK_ID = 'd0e2e530-0000-4000-8000-000000000002';

async function openFilePage(page: Page, answer?: TaskFileAnswer): Promise<void> {
  await stubTaskFile(page, answer);
  await page.goto(`${MENTORSHIP_TASK_FILE_PAGE_PATH}/${TASK_ID}`, { waitUntil: 'domcontentloaded' });
}

test.describe('Task file page — structure', () => {
  test('announces the downloaded state as a polite status with a Download again button', async ({ page }) => {
    // A file browsers cannot show, so the page downloads it rather than replacing itself with it.
    await openFilePage(page, { contentType: 'application/msword', fileName: 'resume.doc' });

    const state = page.getByTestId('mentorship-task-file-downloaded');
    await expect(state).toBeVisible({ timeout: MENTOR_PAGE_LOAD_TIMEOUT });
    await expect(state).toHaveAttribute('role', 'status');
    await expect(state).toHaveAttribute('aria-live', 'polite');
    await expect(state.getByRole('button')).toBeVisible();
  });

  test('announces the opened fallback as a polite status with a Download button', async ({ page }) => {
    // The e2e browsers save a PDF rather than show it, so the page stays on its Download fallback.
    await openFilePage(page);

    const state = page.getByTestId('mentorship-task-file-opened');
    await expect(state).toBeVisible({ timeout: MENTOR_PAGE_LOAD_TIMEOUT });
    await expect(state).toHaveAttribute('role', 'status');
    await expect(state).toHaveAttribute('aria-live', 'polite');
    await expect(state.getByRole('button')).toBeVisible();
    await expect(state.getByTestId('mentorship-task-file-opened-message')).toHaveAttribute('data-dd-privacy', 'mask');
  });

  for (const [status, testId] of [
    [403, 'mentorship-task-file-forbidden'],
    [404, 'mentorship-task-file-not-found'],
  ] as const) {
    test(`leads a ${status} back to Mentorship`, async ({ page }) => {
      await openFilePage(page, { status });

      const state = page.getByTestId(testId);
      await expect(state).toBeVisible({ timeout: MENTOR_PAGE_LOAD_TIMEOUT });
      await expect(state).toHaveAttribute('role', 'status');

      await state.getByRole('button').click();
      await expect(page).toHaveURL(/\/mentorship(?!\/files)/);
    });
  }

  test('offers a retry button after a failed read', async ({ page }) => {
    await openFilePage(page, { status: 500 });

    const state = page.getByTestId('mentorship-task-file-error');
    await expect(state).toBeVisible({ timeout: MENTOR_PAGE_LOAD_TIMEOUT });
    await expect(state.getByRole('button')).toBeVisible();
  });
});
