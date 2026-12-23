// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { expect, Page, test } from '@playwright/test';
import { DEFAULT_LENS, LENS_COOKIE_KEY } from '@lfx-one/shared/constants';
import { skipWhenAuthMissing } from './helpers/auth.helper';
import { NO_ONLINE_PRESENCE } from './helpers/events-mock.helper';
import { LINKED_GITHUB_PRESENCE, openAboutMeFor, TRAVEL_FUND_EVENTS } from './helpers/travel-fund-mock.helper';

test.beforeEach(() => skipWhenAuthMissing());

/**
 * The First Name input itself. Its label can't be used: the field passes `id` rather than `inputId` to the input
 * wrapper, so the host element carries the same id and the label's `for` resolves to the host, not the input.
 */
function firstNameInput(page: Page) {
  return page.locator('input[data-test="about-me-first-name"]');
}

/**
 * Starts an application with no linked GitHub account, types a first name, and selects Connect GitHub. The
 * social connect redirect is answered by sending the browser straight back to My Events with `query`, as the
 * callback does, so the dialog's real save and the page's real restore both run. After the return, the
 * online presence lookup answers `presenceAfterReturn`.
 */
async function connectGithubAndReturn(page: Page, query: string, presenceAfterReturn = NO_ONLINE_PRESENCE): Promise<void> {
  await openAboutMeFor(page, TRAVEL_FUND_EVENTS.other, NO_ONLINE_PRESENCE);
  await firstNameInput(page).fill('Ada');

  await page.route('**/api/profile/identities/social/connect**', (route) => route.fulfill({ status: 302, headers: { location: `/events${query}` } }));
  // Registered after the shared events mock, so it answers the lookups made once the page comes back.
  await page.route('**/api/events/travel-fund-online-presence', (route) =>
    route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(presenceAfterReturn) })
  );

  await page.getByTestId('about-me-github-connect').locator('button').click();
  await expect(page).toHaveURL(/tab=travel-funding/, { timeout: 10000 });
  await expect(page.getByTestId('about-me-form')).toBeVisible({ timeout: 10000 });
}

test.describe('Travel Fund — verified GitHub account', () => {
  test.beforeEach(async ({ context, baseURL }) => {
    const domain = baseURL ? new URL(baseURL).hostname : 'localhost';
    await context.addCookies([{ name: LENS_COOKIE_KEY, value: DEFAULT_LENS, domain, path: '/' }]);
  });

  test('a linked GitHub account is shown as connected and needs no action', async ({ page }) => {
    await openAboutMeFor(page, TRAVEL_FUND_EVENTS.other);

    await expect(page.getByTestId('about-me-online-presence')).toContainText('Online presence');
    await expect(page.getByTestId('about-me-online-presence')).toContainText(
      'A verified GitHub account is required. LinkedIn and personal website are optional.'
    );
    await expect(page.getByTestId('about-me-github-connected')).toContainText('Connected as @example-octocat');
    await expect(page.getByTestId('about-me-github-card')).toContainText('Connected');
    await expect(page.getByTestId('about-me-github-connect')).toHaveCount(0);
    await expect(page.getByTestId('about-me-github-error')).toHaveCount(0);
  });

  test('with no linked GitHub account, Connect GitHub and the required error show straight away', async ({ page }) => {
    await openAboutMeFor(page, TRAVEL_FUND_EVENTS.other, NO_ONLINE_PRESENCE);

    await expect(page.getByTestId('about-me-github-connect')).toContainText('Connect GitHub');
    await expect(page.getByTestId('about-me-github-error')).toHaveText('GitHub is required — please connect your GitHub account.');
    await expect(page.getByTestId('travel-fund-next-step').locator('button')).toBeDisabled();
  });

  test('LinkedIn is normalized and marked valid, and its error waits for the field to lose focus', async ({ page }) => {
    await openAboutMeFor(page, TRAVEL_FUND_EVENTS.other);
    const linkedin = page.getByTestId('about-me-linkedin').locator('input');

    await linkedin.fill('https://www.linkedin.com/in/jane-doe/');
    await expect(linkedin).toHaveValue('jane-doe');
    await expect(page.getByTestId('about-me-linkedin-card')).toContainText('Valid');

    await linkedin.fill('jane doe');
    await expect(page.getByTestId('about-me-linkedin-error')).toHaveCount(0);
    await linkedin.blur();
    await expect(page.getByTestId('about-me-linkedin-error')).toHaveText('Enter a valid LinkedIn URL or handle (letters, numbers, and hyphens only).');
  });

  test('the website must be an http(s) URL', async ({ page }) => {
    await openAboutMeFor(page, TRAVEL_FUND_EVENTS.other);
    const website = page.getByTestId('about-me-website').locator('input');

    await website.fill('yoursite.dev');
    await expect(page.getByTestId('about-me-website-error')).toHaveText('Enter a valid URL starting with http:// or https://');

    await website.fill('https://yoursite.dev');
    await expect(page.getByTestId('about-me-website-error')).toHaveCount(0);
  });

  test('coming back from a failed connect reopens the application with its answers and the connect error', async ({ page }) => {
    await connectGithubAndReturn(page, '?error=social_auth_failed');

    await expect(page).not.toHaveURL(/error=/);
    await expect(firstNameInput(page)).toHaveValue('Ada');
    await expect(page.getByTestId('about-me-github-error')).toHaveText("Couldn't connect GitHub. Please try again.");
  });

  test('coming back from a cancelled sign-in shows no connect error', async ({ page }) => {
    await connectGithubAndReturn(page, '?error=social_auth_cancelled');

    await expect(firstNameInput(page)).toHaveValue('Ada');
    await expect(page.getByTestId('about-me-github-error')).toHaveText('GitHub is required — please connect your GitHub account.');
  });

  test('coming back from a successful connect shows the newly linked account', async ({ page }) => {
    await connectGithubAndReturn(page, '?success=identity_linked', LINKED_GITHUB_PRESENCE);

    await expect(page.getByTestId('about-me-github-connected')).toContainText('Connected as @example-octocat');
    await expect(firstNameInput(page)).toHaveValue('Ada');
  });
});
