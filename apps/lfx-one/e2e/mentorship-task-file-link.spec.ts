// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

/**
 * The task file page behind the admin mentee export's file links (linuxfoundation/lfx-mentorship#530):
 * `/mentorship/files/:taskId`.
 *
 * Opening the page reads the task's file through `GET /api/mentorship/tasks/:taskId/file`. Like View, a PDF or text file
 * replaces the page at a `blob:` URL, and a browser that saves it instead leaves the page offering Download; any other
 * file is downloaded and named, and Download again fetches it once more. An ended session, a refused, missing or failed read shows its own state instead. The file read is stubbed
 * with synthetic data; the page is opened directly, as a link from a spreadsheet would open it.
 *
 * Prerequisites:
 *   - Dev server reachable at the Playwright baseURL (default http://localhost:4200)
 *   - apps/lfx-one/.env populated with TEST_USERNAME / TEST_PASSWORD (tests skip otherwise)
 */

import { MENTORSHIP_TASK_FILE_PAGE_PATH } from '@lfx-one/shared/constants/mentorship.constants';
import { expect, Page, test } from '@playwright/test';

import { skipWhenAuthMissing } from './helpers/auth.helper';
import { MENTOR_PAGE_LOAD_TIMEOUT } from './helpers/mentor-profile.helper';
import { blobTypes, recordBlobTypes, stubTaskFile, TaskFileAnswer, VIEW_TEXT_BODY } from './helpers/mentorship-task-file-view.helper';

test.beforeEach(() => skipWhenAuthMissing());

test.setTimeout(60_000);

const TASK_ID = 'd0e2e530-0000-4000-8000-000000000001';
/** A file browsers cannot show, so the page downloads it. */
const DOCX: TaskFileAnswer = { contentType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', fileName: 'resume.docx' };

/** Opens the file page for `taskId` with the file read answering `answer`, and returns the task ids read. */
async function openFilePage(page: Page, answer?: TaskFileAnswer, taskId = TASK_ID): Promise<string[]> {
  const reads = await stubTaskFile(page, answer);
  await page.goto(`${MENTORSHIP_TASK_FILE_PAGE_PATH}/${taskId}`, { waitUntil: 'domcontentloaded' });
  return reads;
}

test.describe('Task file page', () => {
  // The e2e browsers have no PDF viewer (headless Chromium, and Firefox with pdf.js off under Playwright), so they save a
  // PDF the page sends to the tab and the page stays: the case the Download fallback is for. A viewer-capable browser
  // shows the PDF at the blob: URL instead, as the text file test shows for a type every browser can render.
  test('hands a PDF to the tab as a PDF, and offers Download should the browser save it', async ({ page }) => {
    await recordBlobTypes(page);
    const reads = await openFilePage(page, { fileName: 'resume.pdf' });

    await expect(page.getByTestId('mentorship-task-file-opened-message')).toHaveText("If resume.pdf doesn't open, download it instead.", {
      timeout: MENTOR_PAGE_LOAD_TIMEOUT,
    });
    expect(await blobTypes(page)).toEqual(['application/pdf']);
    const download = page.waitForEvent('download', (file) => file.suggestedFilename() === 'resume.pdf');

    await page.getByRole('button', { name: 'Download', exact: true }).click();

    await download;
    expect(reads).toEqual([TASK_ID, TASK_ID]);
  });

  test('replaces the page with a text file, showing its body', async ({ page }) => {
    await openFilePage(page, { contentType: 'text/plain', fileName: 'notes.txt' });

    await expect(page).toHaveURL(/^blob:/, { timeout: MENTOR_PAGE_LOAD_TIMEOUT });
    await expect(page.locator('body')).toContainText(VIEW_TEXT_BODY);
  });

  test('downloads a file browsers cannot show on opening and names it', async ({ page }) => {
    const download = page.waitForEvent('download', { timeout: MENTOR_PAGE_LOAD_TIMEOUT });

    const reads = await openFilePage(page, DOCX);

    expect((await download).suggestedFilename()).toBe('resume.docx');
    await expect(page.getByTestId('mentorship-task-file-downloaded')).toContainText('File downloaded', { timeout: MENTOR_PAGE_LOAD_TIMEOUT });
    await expect(page.getByTestId('mentorship-task-file-downloaded-message')).toHaveText('resume.docx is in your downloads.');
    expect(reads).toEqual([TASK_ID]);
  });

  test('downloads the file again on Download again', async ({ page }) => {
    const reads = await openFilePage(page, DOCX);
    await expect(page.getByTestId('mentorship-task-file-downloaded')).toBeVisible({ timeout: MENTOR_PAGE_LOAD_TIMEOUT });
    const download = page.waitForEvent('download');

    await page.getByRole('button', { name: 'Download again' }).click();

    await download;
    expect(reads).toEqual([TASK_ID, TASK_ID]);
  });

  test('tells a reader without access to the program that they cannot open the file', async ({ page }) => {
    await openFilePage(page, { status: 403 });

    const state = page.getByTestId('mentorship-task-file-forbidden');
    await expect(state).toContainText("You don't have access to this file", { timeout: MENTOR_PAGE_LOAD_TIMEOUT });
    await expect(state).toContainText('Only Program Admins and approved mentors');
  });

  test('offers Sign in again, back to the same page, when the session has ended', async ({ page }) => {
    await openFilePage(page, { status: 401 });

    const state = page.getByTestId('mentorship-task-file-signed-out');
    await expect(state).toContainText('Your session has expired', { timeout: MENTOR_PAGE_LOAD_TIMEOUT });
    await expect(state.getByRole('link', { name: 'Sign in again' })).toHaveAttribute(
      'href',
      `/login?returnTo=${encodeURIComponent(`${MENTORSHIP_TASK_FILE_PAGE_PATH}/${TASK_ID}`)}`
    );
  });

  test('says a removed file is no longer available', async ({ page }) => {
    await openFilePage(page, { status: 404 });

    await expect(page.getByTestId('mentorship-task-file-not-found')).toContainText('This file is no longer available', { timeout: MENTOR_PAGE_LOAD_TIMEOUT });
  });

  test('offers Try again after a failed read, and opens the file on it', async ({ page }) => {
    await openFilePage(page, { status: 503 });
    await expect(page.getByTestId('mentorship-task-file-error')).toContainText('Something went wrong', { timeout: MENTOR_PAGE_LOAD_TIMEOUT });

    await page.unroute('**/api/mentorship/tasks/*/file');
    await stubTaskFile(page, { contentType: 'text/plain', fileName: 'notes.txt' });
    await page.getByRole('button', { name: 'Try again' }).click();

    await expect(page).toHaveURL(/^blob:/);
  });

  test('says a link with a malformed task id is not available, without reading anything', async ({ page }) => {
    const reads = await openFilePage(page, undefined, 'not-a-task');

    await expect(page.getByTestId('mentorship-task-file-not-found')).toBeVisible({ timeout: MENTOR_PAGE_LOAD_TIMEOUT });
    expect(reads).toEqual([]);
  });
});
