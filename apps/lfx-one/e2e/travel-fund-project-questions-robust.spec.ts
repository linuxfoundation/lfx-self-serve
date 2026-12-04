// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { expect, test } from '@playwright/test';
import { DEFAULT_LENS, LENS_COOKIE_KEY } from '@lfx-one/shared/constants';
import { skipWhenAuthMissing } from './helpers/auth.helper';
import { CNCF_ONLY_TEST_IDS, NON_CNCF_TEST_IDS, openAboutMeFor, PYTORCH_TEST_ID, TRAVEL_FUND_EVENTS } from './helpers/travel-fund-mock.helper';

test.beforeEach(() => skipWhenAuthMissing());

test.describe('Travel Fund — CNCF and PyTorch questions — Robust Structural Tests', () => {
  test.beforeEach(async ({ context, baseURL }) => {
    const domain = baseURL ? new URL(baseURL).hostname : 'localhost';
    await context.addCookies([{ name: LENS_COOKIE_KEY, value: DEFAULT_LENS, domain, path: '/' }]);
  });

  test('CNCF free-text answers are textareas with their length limits', async ({ page }) => {
    await openAboutMeFor(page, TRAVEL_FUND_EVENTS.cncf);

    await expect(page.getByTestId('about-me-scholarship-reason').locator('textarea')).toHaveAttribute('maxlength', '750');
    await expect(page.getByTestId('about-me-contributed-cncf-projects-list').locator('textarea')).toHaveAttribute('maxlength', '1000');
  });

  test('CNCF Yes/No questions are selects inside the About Me form', async ({ page }) => {
    await openAboutMeFor(page, TRAVEL_FUND_EVENTS.cncf);
    const form = page.getByTestId('about-me-form');

    for (const id of CNCF_ONLY_TEST_IDS.filter(
      (testId) => !['about-me-scholarship-reason', 'about-me-contributed-cncf-projects-list', 'about-me-travel-from-country-visa-note'].includes(testId)
    )) {
      await expect(form.getByTestId(id).locator('p-select')).toHaveCount(1);
    }
  });

  test('the funding select is always present, and the CNCF one has three options', async ({ page }) => {
    await openAboutMeFor(page, TRAVEL_FUND_EVENTS.cncf);

    await expect(page.getByTestId('about-me-can-receive-funds')).toHaveCount(1);
    await page.getByTestId('about-me-can-receive-funds').click();
    await expect(page.getByRole('option')).toHaveCount(3);
  });

  test('another event renders the generic controls and exactly two funding options', async ({ page }) => {
    await openAboutMeFor(page, TRAVEL_FUND_EVENTS.other);

    await expect(page.getByTestId('about-me-open-source-involvement').locator('textarea')).toHaveCount(1);
    await expect(page.getByTestId('about-me-attending-for-company').locator('p-select')).toHaveCount(1);
    await expect(page.getByTestId(PYTORCH_TEST_ID)).toHaveCount(0);
    await page.getByTestId('about-me-can-receive-funds').click();
    await expect(page.getByRole('option')).toHaveCount(2);
  });

  test('a PyTorch event renders one extra Yes/No select and keeps the generic controls', async ({ page }) => {
    await openAboutMeFor(page, TRAVEL_FUND_EVENTS.pytorch);

    await expect(page.getByTestId(PYTORCH_TEST_ID).locator('p-select')).toHaveCount(1);
    for (const id of NON_CNCF_TEST_IDS) await expect(page.getByTestId(id)).toHaveCount(1);
  });
});
