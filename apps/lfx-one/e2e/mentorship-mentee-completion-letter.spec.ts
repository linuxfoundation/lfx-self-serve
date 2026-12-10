// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

/**
 * Mentee Overview — email a graduate their completion letter again (linuxfoundation/lfx-mentorship#495).
 *
 * Stubs the applications read and the completion letter write via `page.route`, so the flow runs
 * against a synthetic graduated application rather than whatever the signed-in user holds upstream.
 *
 * Prerequisites:
 *   - Dev server reachable at the Playwright baseURL (default http://localhost:4200)
 *   - apps/lfx-one/.env populated with TEST_USERNAME / TEST_PASSWORD (tests skip otherwise)
 */

import {
  MENTORSHIP_MENTEE_COMPLETION_LETTER_ERROR_FALLBACK,
  MENTORSHIP_MENTEE_COMPLETION_LETTER_LABEL,
  MENTORSHIP_MENTEE_COMPLETION_LETTER_STALE_ERROR_MESSAGES,
  MENTORSHIP_MENTEE_COMPLETION_LETTER_SUCCESS_DETAIL,
  MENTORSHIP_MENTEE_COMPLETION_LETTER_SUCCESS_SUMMARY,
} from '@lfx-one/shared/constants';
import { expect, Page, test } from '@playwright/test';

import { skipWhenAuthMissing } from './helpers/auth.helper';
import { MENTEE_OVERVIEW_URL, MENTEE_PROFILE_LOAD_TIMEOUT, openMenteeTab } from './helpers/mentee-profile.helper';

test.beforeEach(() => skipWhenAuthMissing());

test.setTimeout(60_000);

// The sidebar `openMenteeTab` waits on is `hidden lg:flex`, so pin a desktop viewport.
test.use({ viewport: { width: 1440, height: 900 } });

const GRADUATED_APPLICATION_ID = '2d8a3b4c-5e6f-4a7b-8c9d-0e1f2a3b4c5d';
const LETTER_TESTID = `mentee-overview-completion-letter-${GRADUATED_APPLICATION_ID}`;

/** The one synthetic application, with no tasks, in the given upstream status. */
function application(upstreamStatus: string) {
  return {
    id: GRADUATED_APPLICATION_ID,
    programId: 'prog-1',
    programName: 'Test Program One',
    term: { id: 'term-1', name: 'Fall 2026' },
    upstreamStatus,
    createdOn: '2026-06-01T10:00:00Z',
    updatedOn: '2026-06-02T10:00:00Z',
    tasks: [],
  };
}

interface LetterStub {
  letterCalls: number;
  applicationReads: number;
}

/**
 * Serves a graduated application until the letter is answered with `letterStatus`, then `after`.
 * Returns counters so a test can prove the write went out and whether the page re-read the list.
 */
async function stubLetterFlow(page: Page, letterStatus: number, after = 'graduated'): Promise<LetterStub> {
  const stub: LetterStub = { letterCalls: 0, applicationReads: 0 };
  let current = 'graduated';

  await page.route('**/api/mentorship/mentee/applications*', (route) => {
    stub.applicationReads += 1;
    const data = [application(current)];
    return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ data, total: data.length }) });
  });

  await page.route('**/api/mentorship/mentee/applications/*/completion-letter', (route) => {
    stub.letterCalls += 1;
    current = after;
    if (letterStatus === 204) {
      return route.fulfill({ status: 204, body: '' });
    }
    return route.fulfill({ status: letterStatus, contentType: 'application/json', body: JSON.stringify({ error: 'upstream text' }) });
  });

  return stub;
}

async function openGraduatedCard(page: Page): Promise<void> {
  await openMenteeTab(page, MENTEE_OVERVIEW_URL);
  await expect(page.getByTestId(LETTER_TESTID)).toBeVisible({ timeout: MENTEE_PROFILE_LOAD_TIMEOUT });
}

test.describe('Mentee Overview — completion letter', () => {
  test('sending the letter toasts where it went and keeps the button disabled', async ({ page }) => {
    const stub = await stubLetterFlow(page, 204);
    await openGraduatedCard(page);
    const readsBefore = stub.applicationReads;
    const button = page.getByTestId(LETTER_TESTID);
    await expect(button).toHaveText(MENTORSHIP_MENTEE_COMPLETION_LETTER_LABEL);

    await button.click();

    const toast = page.locator('p-toast .p-toast-message-success');
    await expect(toast).toContainText(MENTORSHIP_MENTEE_COMPLETION_LETTER_SUCCESS_SUMMARY);
    await expect(toast).toContainText(MENTORSHIP_MENTEE_COMPLETION_LETTER_SUCCESS_DETAIL);
    await expect(button).toBeDisabled();
    expect(stub.letterCalls).toBe(1);
    // Nothing on the page changes, so the applications are not read again.
    expect(stub.applicationReads).toBe(readsBefore);
  });

  test('a failed send shows the fallback and lets the mentee try again', async ({ page }) => {
    const stub = await stubLetterFlow(page, 503);
    await openGraduatedCard(page);
    const button = page.getByTestId(LETTER_TESTID);

    await button.click();

    await expect(page.locator('p-toast .p-toast-message-error')).toContainText(MENTORSHIP_MENTEE_COMPLETION_LETTER_ERROR_FALLBACK);
    await expect(button).toBeEnabled();
    expect(stub.letterCalls).toBe(1);
  });

  test('a 409 shows the stale copy and re-reads the applications', async ({ page }) => {
    // A Program Admin undid the graduation before the mentee asked for the letter.
    const stub = await stubLetterFlow(page, 409, 'accepted');
    await openGraduatedCard(page);
    const readsBefore = stub.applicationReads;

    await page.getByTestId(LETTER_TESTID).click();

    await expect(page.locator('p-toast .p-toast-message-error')).toContainText(MENTORSHIP_MENTEE_COMPLETION_LETTER_STALE_ERROR_MESSAGES[409]);
    await expect(page.getByTestId(LETTER_TESTID)).toHaveCount(0);
    expect(stub.applicationReads).toBeGreaterThan(readsBefore);
  });
});
