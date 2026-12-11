// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { expect, test } from '@playwright/test';
import { DEFAULT_LENS, LENS_COOKIE_KEY } from '@lfx-one/shared/constants';
import { skipWhenAuthMissing } from './helpers/auth.helper';
import { CNCF_ONLY_TEST_IDS, NON_CNCF_TEST_IDS, openAboutMeFor, PYTORCH_TEST_ID, TRAVEL_FUND_EVENTS } from './helpers/travel-fund-mock.helper';

test.beforeEach(() => skipWhenAuthMissing());

test.describe('Travel Fund — CNCF and PyTorch questions', () => {
  test.beforeEach(async ({ context, baseURL }) => {
    const domain = baseURL ? new URL(baseURL).hostname : 'localhost';
    await context.addCookies([{ name: LENS_COOKIE_KEY, value: DEFAULT_LENS, domain, path: '/' }]);
  });

  test('a CNCF event asks the CNCF questions with CNCF wording and hides the generic ones it replaces', async ({ page }) => {
    await openAboutMeFor(page, TRAVEL_FUND_EVENTS.cncf);
    const form = page.getByTestId('about-me-form');

    for (const id of CNCF_ONLY_TEST_IDS) await expect(page.getByTestId(id)).toBeVisible();
    for (const id of [...NON_CNCF_TEST_IDS, PYTORCH_TEST_ID]) await expect(page.getByTestId(id)).toHaveCount(0);

    await expect(form.getByText('Company / Organization / Student / Independent')).toBeVisible();
    await expect(form.getByText('Do you work for a company or organization that will assist with payment')).toBeVisible();
    await expect(form.getByText('Are you a CNCF Ambassador?')).toBeVisible();
    await expect(page.getByTestId('about-me-is-active-cncf-project-maintainer-note').getByRole('link', { name: 'list' })).toHaveAttribute(
      'href',
      'https://github.com/cncf/foundation/blob/main/project-maintainers.csv'
    );
    await expect(page.getByTestId('about-me-can-receive-funds')).toContainText('No');

    await page.getByTestId('about-me-can-receive-funds').click();
    await expect(page.getByRole('option')).toHaveText(['Yes', 'Partial Assistance', 'No']);
  });

  test('a PyTorch event asks the PyTorch question alongside the generic ones', async ({ page }) => {
    await openAboutMeFor(page, TRAVEL_FUND_EVENTS.pytorch);

    await expect(page.getByTestId(PYTORCH_TEST_ID)).toBeVisible();
    await expect(page.getByText('Are you an active PyTorch contributor or maintainer?')).toBeVisible();
    for (const id of NON_CNCF_TEST_IDS) await expect(page.getByTestId(id)).toBeVisible();
    for (const id of CNCF_ONLY_TEST_IDS) await expect(page.getByTestId(id)).toHaveCount(0);
  });

  test('any other event asks no project-specific question and offers No or Partial Assistance', async ({ page }) => {
    await openAboutMeFor(page, TRAVEL_FUND_EVENTS.other);

    for (const id of NON_CNCF_TEST_IDS) await expect(page.getByTestId(id)).toBeVisible();
    for (const id of [...CNCF_ONLY_TEST_IDS, PYTORCH_TEST_ID]) await expect(page.getByTestId(id)).toHaveCount(0);
    await expect(page.getByTestId('about-me-form').getByText('Can you receive funds from your organization?')).toBeVisible();

    await page.getByTestId('about-me-can-receive-funds').click();
    await expect(page.getByRole('option')).toHaveText(['No', 'Partial Assistance']);
  });

  test('Partial Assistance asks what the company will or will not pay for', async ({ page }) => {
    await openAboutMeFor(page, TRAVEL_FUND_EVENTS.other);
    await expect(page.getByTestId('about-me-company-pay-description')).toHaveCount(0);

    await page.getByTestId('about-me-can-receive-funds').click();
    await page.getByRole('option', { name: 'Partial Assistance' }).click();
    await expect(page.getByTestId('about-me-company-pay-description')).toBeVisible();

    await page.getByTestId('about-me-can-receive-funds').click();
    await page.getByRole('option', { name: 'No', exact: true }).click();
    await expect(page.getByTestId('about-me-company-pay-description')).toHaveCount(0);
  });
});
