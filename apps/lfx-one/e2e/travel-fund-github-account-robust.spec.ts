// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { expect, test } from '@playwright/test';
import { DEFAULT_LENS, LENS_COOKIE_KEY } from '@lfx-one/shared/constants';
import { skipWhenAuthMissing } from './helpers/auth.helper';
import { NO_ONLINE_PRESENCE } from './helpers/events-mock.helper';
import { openAboutMeFor, TRAVEL_FUND_EVENTS } from './helpers/travel-fund-mock.helper';

test.beforeEach(() => skipWhenAuthMissing());

test.describe('Travel Fund — verified GitHub account — Robust Structural Tests', () => {
  test.beforeEach(async ({ context, baseURL }) => {
    const domain = baseURL ? new URL(baseURL).hostname : 'localhost';
    await context.addCookies([{ name: LENS_COOKIE_KEY, value: DEFAULT_LENS, domain, path: '/' }]);
  });

  test('Online presence is the first section of About Me, with one card each for GitHub, LinkedIn and Website', async ({ page }) => {
    await openAboutMeFor(page, TRAVEL_FUND_EVENTS.other);
    const form = page.getByTestId('about-me-form');

    await expect(form.locator('[data-testid]').first()).toHaveAttribute('data-testid', 'about-me-online-presence');
    for (const card of ['about-me-github-card', 'about-me-linkedin-card', 'about-me-website-card']) {
      await expect(page.getByTestId(card)).toHaveCount(1);
    }
    await expect(page.locator('[data-test="about-me-profile-link"]')).toHaveCount(0);
  });

  test('the applicant cannot type a GitHub username', async ({ page }) => {
    await openAboutMeFor(page, TRAVEL_FUND_EVENTS.other, NO_ONLINE_PRESENCE);

    await expect(page.getByTestId('about-me-github-card').locator('input')).toHaveCount(0);
    await expect(page.getByTestId('about-me-github-connect').locator('button')).toBeEnabled();
    await expect(page.getByTestId('about-me-github-error')).toHaveAttribute('role', 'alert');
  });

  test('LinkedIn and Website are labelled inputs with their placeholders', async ({ page }) => {
    await openAboutMeFor(page, TRAVEL_FUND_EVENTS.other);

    await expect(page.getByLabel('LinkedIn')).toHaveAttribute('placeholder', 'your-slug');
    await expect(page.getByTestId('about-me-linkedin-card')).toContainText('linkedin.com/in/');
    await expect(page.getByLabel('Website')).toHaveAttribute('placeholder', 'https://yoursite.dev');
    await expect(page.getByLabel('Website')).toHaveAttribute('type', 'url');
  });
});
