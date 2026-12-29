// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

/**
 * Mentee details — structural / data-testid contract (linuxfoundation/lfx-mentorship#559).
 *
 * Companion to `mentorship-mentee-details.spec.ts` (content). Asserts the page's sections, its empty states and its error
 * states by testid and role rather than copy, and that no name on the admin tabs leaves LFX One. Every read is stubbed with
 * synthetic data and reached by client-side navigation.
 *
 * Prerequisites:
 *   - Dev server reachable at the Playwright baseURL (default http://localhost:4200)
 *   - apps/lfx-one/.env populated with TEST_USERNAME / TEST_PASSWORD (tests skip otherwise)
 */

import { expect, test } from '@playwright/test';

import { skipWhenAuthMissing } from './helpers/auth.helper';
import { MENTOR_PAGE_LOAD_TIMEOUT, openMentorPage } from './helpers/mentor-profile.helper';
import { ADMIN_PROGRAM_PAGE, ADMIN_PROGRAM_URL, fulfillAdminJson, stubAdminMentees, stubAdminProgramPage } from './helpers/mentorship-admin-program.helper';
import { DETAILS_APPLICATION_ID, menteeDetails, stubMenteeDetails } from './helpers/mentorship-mentee-details.helper';

test.beforeEach(() => skipWhenAuthMissing());

test.setTimeout(60_000);

// The sidebar `openMentorPage` waits on is `hidden lg:flex`, so pin a desktop viewport.
test.use({ viewport: { width: 1440, height: 900 } });

const DETAILS_URL = `${ADMIN_PROGRAM_URL}/applications/${DETAILS_APPLICATION_ID}`;

test.describe('Mentee details — structure', () => {
  test('renders one h1 and every section', async ({ page }) => {
    await stubMenteeDetails(page);
    await openMentorPage(page, DETAILS_URL);

    const root = page.getByTestId('mentorship-mentee-details');
    await expect(root.getByRole('heading', { level: 1 })).toHaveCount(1, { timeout: MENTOR_PAGE_LOAD_TIMEOUT });
    for (const section of ['header', 'profile', 'private', 'links', 'note', 'other']) {
      await expect(root.getByTestId(`mentorship-mentee-details-${section}`)).toBeVisible();
    }
    await expect(root.getByTestId('mentorship-mentee-details-view-tasks').getByRole('button')).toHaveAttribute('aria-expanded', 'false');
    await expect(root.getByTestId('mentorship-mentee-details-public-page')).toHaveCount(0);
  });

  test('renders an empty state for each answer the mentee left out', async ({ page }) => {
    await stubMenteeDetails(
      page,
      menteeDetails({
        introduction: '',
        country: '',
        skills: [],
        improvementSkills: [],
        additionalNotes: '',
        linkedinUrl: undefined,
        githubUrl: undefined,
        otherApplications: [],
      })
    );
    await openMentorPage(page, DETAILS_URL);

    await expect(page.getByTestId('mentorship-mentee-details-header')).toBeVisible({ timeout: MENTOR_PAGE_LOAD_TIMEOUT });
    for (const section of ['introduction', 'skills', 'improvement', 'additional-notes', 'links', 'note', 'other']) {
      await expect(page.getByTestId(`mentorship-mentee-details-${section}-empty`)).toBeVisible();
    }
  });

  test('renders an empty state on View Tasks when the application has none', async ({ page }) => {
    await stubMenteeDetails(page);
    await page.route('**/api/mentorship/admin/applications/*/tasks', (route) => fulfillAdminJson(route, []));
    await openMentorPage(page, DETAILS_URL);

    await page.getByTestId('mentorship-mentee-details-view-tasks').getByRole('button').click({ timeout: MENTOR_PAGE_LOAD_TIMEOUT });
    await expect(page.getByTestId('mentorship-mentee-details-tasks-empty')).toBeVisible();
  });

  for (const [status, state] of [
    [403, 'no-access'],
    [404, 'not-found'],
    [500, 'load-error'],
  ] as const) {
    test(`renders the ${state} state on a ${status}, keeping the back link`, async ({ page }) => {
      await stubMenteeDetails(page, undefined, status);
      await openMentorPage(page, DETAILS_URL);

      await expect(page.getByTestId(`mentorship-mentee-details-${state}`)).toBeVisible({ timeout: MENTOR_PAGE_LOAD_TIMEOUT });
      await expect(page.getByTestId('mentorship-mentee-details-back').getByRole('link')).toBeVisible();
      await expect(page.getByTestId('mentorship-mentee-details-retry')).toHaveCount(status === 500 ? 1 : 0);
    });
  }

  test('links every name on Current Mentees to Mentee details, on an unpublished program too', async ({ page }) => {
    await stubAdminProgramPage(page, { ...ADMIN_PROGRAM_PAGE, program: { ...ADMIN_PROGRAM_PAGE.program, status: 'hidden' } });
    await stubAdminMentees(page, { mentees: [], tasks: [] });
    await openMentorPage(page, ADMIN_PROGRAM_URL);

    const names = page.getByTestId(/^mentorship-current-mentee-link-/);
    await expect(names.first()).toBeVisible({ timeout: MENTOR_PAGE_LOAD_TIMEOUT });
    const hrefs = await names.evaluateAll((links) => links.map((link) => link.getAttribute('href') ?? ''));
    expect(hrefs.length).toBeGreaterThan(0);
    for (const href of hrefs) expect(href.startsWith(`${ADMIN_PROGRAM_URL}/applications/`)).toBe(true);
  });
});
