// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

/**
 * Mentee details for Program Admins and mentors (linuxfoundation/lfx-mentorship#559).
 *
 * A mentee's name opens Mentee details from the admin Current and Past Mentees tabs and the mentor Applicants tab, Back
 * returns to that tab, and a note saved there shows on the row. Every read and write is stubbed with synthetic data, and
 * the pages are reached by client-side navigation (`openMentorPage`), so the browser makes the calls.
 *
 * Prerequisites:
 *   - Dev server reachable at the Playwright baseURL (default http://localhost:4200)
 *   - apps/lfx-one/.env populated with TEST_USERNAME / TEST_PASSWORD (tests skip otherwise)
 */

import { MentorshipMenteeStatus } from '@lfx-one/shared/interfaces';
import { expect, Page, test } from '@playwright/test';

import { skipWhenAuthMissing } from './helpers/auth.helper';
import { MENTOR_PAGE_LOAD_TIMEOUT, openMentorPage } from './helpers/mentor-profile.helper';
import {
  ADMIN_PROGRAM_ID,
  ADMIN_PROGRAM_PAGE,
  ADMIN_PROGRAM_URL,
  AdminProgramRequests,
  stubAdminMentees,
  stubAdminProgramPage,
  stubAdminTasks,
} from './helpers/mentorship-admin-program.helper';
import {
  DETAILS_APPLICATION_ID,
  DETAILS_MENTOR_PROGRAM_URL,
  DETAILS_OTHER_PROGRAM_ID,
  DETAILS_PAST_APPLICATION_ID,
  menteeDetails,
  stubMenteeDetails,
  stubMentorProgram,
} from './helpers/mentorship-mentee-details.helper';

test.beforeEach(() => skipWhenAuthMissing());

test.setTimeout(60_000);

// The sidebar `openMentorPage` waits on is `hidden lg:flex`, so pin a desktop viewport.
test.use({ viewport: { width: 1440, height: 900 } });

const DETAILS_URL = `${ADMIN_PROGRAM_URL}/applications/${DETAILS_APPLICATION_ID}`;

/** Keeps each note the page saves in `notes`, as upstream would, so the next read of the program carries it. */
async function stubNoteSave(page: Page, side: 'admin' | 'mentor', notes: Record<string, string>, status = 204): Promise<void> {
  await page.route(`**/api/mentorship/${side}/applications/*/note`, (route) => {
    if (status === 204) notes[new URL(route.request().url()).pathname.split('/').slice(-2)[0]] = route.request().postDataJSON().note;
    return route.fulfill({ status, contentType: 'application/json', body: status === 204 ? undefined : JSON.stringify({ error: 'stubbed' }) });
  });
}

async function writeNote(page: Page, text: string): Promise<void> {
  await page.getByTestId('mentorship-mentee-details-note-edit').getByRole('button').click();
  await page.locator('#dialog-mentee-note').fill(text);
  await page.getByTestId('mentorship-mentee-note-save').getByRole('button').click();
}

test.describe('Mentee details — admin', () => {
  let requests: AdminProgramRequests;
  let notes: Record<string, string>;

  test.beforeEach(async ({ page }) => {
    requests = { mentees: [], tasks: [] };
    notes = {};
    await stubAdminProgramPage(page);
    await stubAdminMentees(page, requests, undefined, notes);
    await stubAdminTasks(page, requests);
    await stubNoteSave(page, 'admin', notes);
  });

  test('opens from a Current Mentees name and shows the profile, the application and the other programs', async ({ page }) => {
    const read = await stubMenteeDetails(page);
    await openMentorPage(page, ADMIN_PROGRAM_URL);
    await page.getByTestId(`mentorship-current-mentee-link-${DETAILS_APPLICATION_ID}`).click({ timeout: MENTOR_PAGE_LOAD_TIMEOUT });

    await expect(page.getByTestId('mentorship-mentee-details-name')).toHaveText('Test Applicant 01');
    expect(read).toEqual([DETAILS_APPLICATION_ID]);
    await expect(page.getByTestId('mentorship-mentee-details-status')).toHaveText('Tasks Completed');
    await expect(page.getByTestId('mentorship-mentee-details-country')).toContainText('Egypt');
    await expect(page.getByTestId('mentorship-mentee-details-introduction')).toHaveText('A synthetic introduction.');
    await expect(page.getByTestId('mentorship-mentee-details-private')).toContainText('Synthetic additional notes.');
    await expect(page.getByTestId('mentorship-mentee-details-other-row')).toHaveCount(2);
    await expect(page.getByTestId('mentorship-mentee-details-other')).toContainText('Withdrawn');
    const programLink = page.getByTestId('mentorship-mentee-details-other-program-link').first();
    await expect(programLink).toHaveAttribute('href', new RegExp(`/programs/${DETAILS_OTHER_PROGRAM_ID}$`));
    await expect(programLink).toHaveAttribute('target', '_blank');
  });

  test('goes back to Past Mentees, by the back link and by the browser', async ({ page }) => {
    await stubMenteeDetails(page);
    await openMentorPage(page, ADMIN_PROGRAM_URL);
    await page.getByTestId('mentorship-program-detail-tab-past-mentees').click({ timeout: MENTOR_PAGE_LOAD_TIMEOUT });
    const name = page.getByTestId(`mentorship-past-mentee-link-${DETAILS_PAST_APPLICATION_ID}`);

    await name.click();
    await page.getByTestId('mentorship-mentee-details-back').getByRole('link').click();
    await expect(page.getByTestId('mentorship-past-mentees-tab')).toBeVisible();

    await name.click();
    await expect(page.getByTestId('mentorship-mentee-details-name')).toBeVisible();
    await page.goBack();
    await expect(page.getByTestId('mentorship-past-mentees-tab')).toBeVisible();
  });

  test('keeps the page where it is scrolled when another tab is picked', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 420 });
    await openMentorPage(page, ADMIN_PROGRAM_URL);
    await expect(page.getByTestId(`mentorship-current-mentee-link-${DETAILS_APPLICATION_ID}`)).toBeVisible({ timeout: MENTOR_PAGE_LOAD_TIMEOUT });
    await page.evaluate(() => window.scrollTo(0, 100));

    // A DOM click: Playwright's own would scroll the tab into view first.
    await page.getByTestId('mentorship-program-detail-tab-past-mentees').evaluate((tab: HTMLElement) => tab.click());

    await expect(page).toHaveURL(/tab=past-mentees/);
    await expect(page.getByTestId('mentorship-past-mentees-tab')).toBeVisible();
    // The router's scroll to the top comes a frame after the URL.
    await page.waitForTimeout(300);
    expect(await page.evaluate(() => window.scrollY)).toBe(100);
  });

  test('shows a note saved here on the row, without a reload', async ({ page }) => {
    await stubMenteeDetails(page);
    await openMentorPage(page, ADMIN_PROGRAM_URL);
    await page.getByTestId(`mentorship-current-mentee-link-${DETAILS_APPLICATION_ID}`).click({ timeout: MENTOR_PAGE_LOAD_TIMEOUT });

    await writeNote(page, 'Strong screening call.');

    await expect(page.getByTestId('mentorship-mentee-details-note-text')).toHaveText('Strong screening call.');
    expect(notes).toEqual({ [DETAILS_APPLICATION_ID]: 'Strong screening call.' });
    await page.getByTestId('mentorship-mentee-details-back').getByRole('link').click();
    await expect(page.getByTestId(`mentorship-current-mentee-note-${DETAILS_APPLICATION_ID}`)).toContainText('Strong screening call.');
  });

  test('shows the tasks and their files on View Tasks', async ({ page }) => {
    await stubMenteeDetails(page);
    await openMentorPage(page, DETAILS_URL);

    await page.getByTestId('mentorship-mentee-details-view-tasks').getByRole('button').click({ timeout: MENTOR_PAGE_LOAD_TIMEOUT });

    await expect(page.getByTestId('mentorship-mentee-details-tasks')).toContainText('Test Resume Task');
    await expect(page.getByTestId('mentorship-applicant-task-download-tsk-1')).toBeVisible();
    expect(requests.tasks).toEqual([DETAILS_APPLICATION_ID]);
  });

  for (const status of ['pending', 'accepted', 'declined', 'withdrawn'] satisfies MentorshipMenteeStatus[]) {
    test(`opens for an application with status ${status}`, async ({ page }) => {
      const details = menteeDetails();
      await stubMenteeDetails(page, { ...details, application: { ...details.application, status } });
      await openMentorPage(page, DETAILS_URL);

      await expect(page.getByTestId('mentorship-mentee-details-name')).toBeVisible({ timeout: MENTOR_PAGE_LOAD_TIMEOUT });
      await expect(page.getByTestId('mentorship-mentee-details-status')).toHaveText(new RegExp(status === 'pending' ? 'Tasks Completed' : status, 'i'));
    });
  }

  test('links to the public page only when the mentee has one', async ({ page }) => {
    const details = menteeDetails({ hasPublicPage: true });
    await stubMenteeDetails(page, details);
    await openMentorPage(page, DETAILS_URL);

    await expect(page.getByTestId('mentorship-mentee-details-public-page').getByRole('link')).toHaveAttribute(
      'href',
      new RegExp(`/mentees/${details.userId}$`),
      {
        timeout: MENTOR_PAGE_LOAD_TIMEOUT,
      }
    );
  });

  test('says there is no access on a 403', async ({ page }) => {
    await stubMenteeDetails(page, undefined, 403);
    await openMentorPage(page, DETAILS_URL);

    await expect(page.getByTestId('mentorship-mentee-details-no-access')).toContainText('No access to this mentee', { timeout: MENTOR_PAGE_LOAD_TIMEOUT });
  });
});

test.describe('Mentee details — mentor', () => {
  test('opens from an Applicants name, saves through the mentor note route and goes back to Applicants', async ({ page }) => {
    const notes: Record<string, string> = {};
    await stubMentorProgram(page, notes);
    await stubMenteeDetails(page);
    await stubNoteSave(page, 'mentor', notes);
    await openMentorPage(page, DETAILS_MENTOR_PROGRAM_URL);
    await page.getByTestId('mentorship-mentor-program-detail-tab-applicants').click({ timeout: MENTOR_PAGE_LOAD_TIMEOUT });

    await page.getByTestId(`mentorship-mentor-applicant-link-${DETAILS_APPLICATION_ID}`).click();
    await expect(page).toHaveURL(new RegExp(`/mentorship/mentor/programs/${ADMIN_PROGRAM_ID}/applications/${DETAILS_APPLICATION_ID}\\?tab=applicants$`));
    await expect(page.getByTestId('mentorship-mentee-details-back')).toContainText(ADMIN_PROGRAM_PAGE.program.name);
    await writeNote(page, 'Ready for an interview.');
    await expect(page.getByTestId('mentorship-mentee-details-note-text')).toHaveText('Ready for an interview.');

    await page.getByTestId('mentorship-mentee-details-back').getByRole('link').click();
    await expect(page.getByTestId(`mentorship-mentor-applicant-note-${DETAILS_APPLICATION_ID}`)).toContainText('Ready for an interview.');
  });

  test('keeps the note as it was when the save is refused, as while impersonating', async ({ page }) => {
    await stubMenteeDetails(page, menteeDetails({ note: 'An earlier note.' }));
    await stubNoteSave(page, 'mentor', {}, 403);
    await openMentorPage(page, `${DETAILS_MENTOR_PROGRAM_URL}/applications/${DETAILS_APPLICATION_ID}`);

    await expect(page.getByTestId('mentorship-mentee-details-note-text')).toBeVisible({ timeout: MENTOR_PAGE_LOAD_TIMEOUT });
    await writeNote(page, 'A note that will not save.');

    await expect(page.getByText('Could not save the note')).toBeVisible();
    await expect(page.getByTestId('mentorship-mentee-details-note-text')).toHaveText('An earlier note.');
  });
});
