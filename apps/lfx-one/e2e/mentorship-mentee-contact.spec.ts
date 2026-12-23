// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

/**
 * Mentee Overview — an accepted or graduated mentee messages their mentors or Program Admin (linuxfoundation/lfx-mentorship#509).
 *
 * Stubs the applications read, the contacts read and the message write via `page.route`, so the flow runs against a
 * synthetic accepted application rather than whatever the signed-in user holds upstream.
 *
 * Prerequisites:
 *   - Dev server reachable at the Playwright baseURL (default http://localhost:4200)
 *   - apps/lfx-one/.env populated with TEST_USERNAME / TEST_PASSWORD (tests skip otherwise)
 */

import {
  MENTORSHIP_MENTEE_CONTACT_LABEL,
  MENTORSHIP_MENTEE_CONTACT_NOBODY,
  MENTORSHIP_MENTEE_CONTACT_SUCCESS_SUMMARY,
  MENTORSHIP_MENTEE_CONTACT_UNAVAILABLE,
} from '@lfx-one/shared/constants';
import { expect, Page, test } from '@playwright/test';

import { skipWhenAuthMissing } from './helpers/auth.helper';
import { MENTEE_OVERVIEW_URL, MENTEE_PROFILE_LOAD_TIMEOUT, openMenteeTab } from './helpers/mentee-profile.helper';

test.beforeEach(() => skipWhenAuthMissing());

test.setTimeout(60_000);

// The sidebar `openMenteeTab` waits on is `hidden lg:flex`, so pin a desktop viewport.
test.use({ viewport: { width: 1440, height: 900 } });

const APPLICATION_ID = '3e9b4c5d-6f7a-4b8c-9d0e-1f2a3b4c5d6e';
const MENTOR_ID = '4f0c5d6e-7a8b-4c9d-8e1f-2a3b4c5d6e7f';
const CONTACT_TESTID = `mentee-overview-contact-${APPLICATION_ID}`;

const CONTACTS = { mentors: [{ memberId: MENTOR_ID, name: 'Test Mentor' }], hasProgramAdmin: true };

interface ContactStub {
  sent: unknown[];
}

/** Serves one accepted application, the given contacts, and answers the message with `sendStatus`. */
async function stubContactFlow(page: Page, contacts = CONTACTS, sendStatus = 204): Promise<ContactStub> {
  const stub: ContactStub = { sent: [] };

  await page.route('**/api/mentorship/mentee/applications*', (route) => {
    const data = [
      {
        id: APPLICATION_ID,
        programId: 'prog-1',
        programName: 'Test Program One',
        term: { id: 'term-1', name: 'Fall 2026' },
        upstreamStatus: 'accepted',
        createdOn: '2026-06-01T10:00:00Z',
        updatedOn: '2026-06-02T10:00:00Z',
        tasks: [],
      },
    ];
    return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ data, total: data.length }) });
  });

  await page.route('**/api/mentorship/mentee/applications/*/contacts', (route) =>
    route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(contacts) })
  );

  await page.route('**/api/mentorship/mentee/applications/*/contacts/message', (route) => {
    stub.sent.push(route.request().postDataJSON());
    if (sendStatus === 204) {
      return route.fulfill({ status: 204, body: '' });
    }
    return route.fulfill({ status: sendStatus, contentType: 'application/json', body: JSON.stringify({ error: 'upstream text' }) });
  });

  return stub;
}

async function openContactDialog(page: Page): Promise<void> {
  await openMenteeTab(page, MENTEE_OVERVIEW_URL);
  const button = page.getByTestId(CONTACT_TESTID);
  await expect(button).toBeVisible({ timeout: MENTEE_PROFILE_LOAD_TIMEOUT });
  await expect(button).toHaveText(MENTORSHIP_MENTEE_CONTACT_LABEL);
  await button.click();
  await expect(page.getByTestId('mentee-contact-dialog')).toBeVisible();
}

async function chooseRecipientsAndWrite(page: Page, names: string[], message: string): Promise<void> {
  await page.getByTestId('mentee-contact-recipients').click();
  for (const name of names) {
    await page.getByRole('option', { name }).click();
  }
  await page.keyboard.press('Escape');
  await page.locator('[data-test="mentee-contact-message-input"]').fill(message);
}

test.describe('Mentee Overview — contact mentors or Program Admin', () => {
  test('sends the message to the chosen mentor and the Program Admin', async ({ page }) => {
    const stub = await stubContactFlow(page);
    await openContactDialog(page);
    const send = page.getByTestId('mentee-contact-send').locator('button');
    await expect(send).toBeDisabled();

    await chooseRecipientsAndWrite(page, ['Test Mentor (Mentor)', 'Program Admin'], 'When does the term start?');
    await expect(page.getByTestId('mentee-contact-message-count')).toHaveText('25/2000');
    await send.click();

    await expect(page.locator('p-toast .p-toast-message-success')).toContainText(MENTORSHIP_MENTEE_CONTACT_SUCCESS_SUMMARY);
    await expect(page.getByTestId('mentee-contact-dialog')).toHaveCount(0);
    expect(stub.sent).toEqual([{ mentorMemberIds: [MENTOR_ID], programAdmin: true, message: 'When does the term start?' }]);
  });

  test('a failed send keeps the dialog open and says why', async ({ page }) => {
    await stubContactFlow(page, CONTACTS, 503);
    await openContactDialog(page);

    await chooseRecipientsAndWrite(page, ['Program Admin'], 'Hello');
    await page.getByTestId('mentee-contact-send').locator('button').click();

    await expect(page.locator('p-toast .p-toast-message-error')).toContainText(MENTORSHIP_MENTEE_CONTACT_UNAVAILABLE);
    await expect(page.getByTestId('mentee-contact-dialog')).toBeVisible();
  });

  test('with nobody to contact, shows the Support line and keeps Send disabled', async ({ page }) => {
    await stubContactFlow(page, { mentors: [], hasProgramAdmin: false });
    await openContactDialog(page);

    await expect(page.getByTestId('mentee-contact-nobody')).toHaveText(MENTORSHIP_MENTEE_CONTACT_NOBODY);
    await expect(page.getByTestId('mentee-contact-send').locator('button')).toBeDisabled();
  });
});
