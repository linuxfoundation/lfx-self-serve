// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

/**
 * Ranked results (#6305): lifecycle notes and zero-filled options on the real Results route.
 * Synthetic BFF reads only; requires the existing authenticated Playwright storage state.
 * No vote is created or changed.
 */
import { LENS_COOKIE_KEY } from '@lfx-one/shared/constants';
import { expect, Page, Route, test } from '@playwright/test';

import { skipWhenAuthMissing } from './helpers/auth.helper';

const VOTE_UID = '00000000-0000-4000-8000-000000006305';
const PROJECT_UID = '00000000-0000-4000-8000-000000006306';

test.beforeEach(() => skipWhenAuthMissing());

function fulfillJson(route: Route, body: unknown): Promise<void> {
  return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(body) });
}

async function stubResults(page: Page, status: string, pollType: string): Promise<() => void> {
  let currentStatus = status === 'ended' ? 'active' : status;
  let holdFinalResults = false;
  const choices = [
    { choice_id: 'choice-a', choice_text: 'Candidate A' },
    { choice_id: 'choice-b', choice_text: 'Candidate B' },
  ];
  await page.route(
    (url) => url.pathname === `/api/votes/${VOTE_UID}`,
    (route) =>
      fulfillJson(route, {
        uid: VOTE_UID,
        name: 'Synthetic ranked election',
        status: currentStatus,
        poll_type: pollType,
        pseudo_anonymity: false,
        writer: true,
        project_uid: PROJECT_UID,
        end_time: '2026-01-01T00:00:00Z',
        poll_questions: [{ question_id: 'question-1', prompt: 'Rank the candidates', type: 'single_choice', choices }],
        total_voting_request_invitations: 2,
        num_response_received: 0,
        allow_abstain: false,
      })
  );
  await page.route(
    (url) => url.pathname === `/api/projects/${PROJECT_UID}`,
    (route) => fulfillJson(route, { uid: PROJECT_UID, slug: 'synthetic-ranked-project', name: 'Synthetic Ranked Project', writer: true })
  );
  await page.route(`**/api/votes/${VOTE_UID}/results`, async (route) => {
    // Retain the initial active totals while the post-close result request is still pending.
    if (holdFinalResults) return;
    await fulfillJson(route, {
      num_recipients: 2,
      num_votes_cast: 0,
      num_abstained: 0,
      comment_results: [],
      poll_results: [
        {
          question: { question_id: 'question-1', prompt: 'Rank the candidates', type: 'single_choice', choices },
          ranked_choice_votes: [],
        },
      ],
    });
  });
  await page.route(`**/api/votes/${VOTE_UID}/voters`, (route) => fulfillJson(route, []));
  return () => {
    currentStatus = 'ended';
    holdFinalResults = true;
  };
}

/** Navigate inside the SPA so page routes intercept BFF reads rather than SSR requests. */
async function openResults(page: Page, origin: string): Promise<void> {
  await page.context().addCookies([{ name: LENS_COOKIE_KEY, value: 'me', url: origin, sameSite: 'Lax' }]);
  await page.goto('/', { waitUntil: 'domcontentloaded' });
  await expect(page).not.toHaveURL(/auth0\.com/);
  await expect(page.getByTestId('main-content')).toBeVisible({ timeout: 30_000 });
  await page.evaluate((url) => {
    window.history.pushState({}, '', url);
    window.dispatchEvent(new PopStateEvent('popstate'));
  }, `/votes/${VOTE_UID}?tab=results`);
}

for (const state of [
  { status: 'disabled', heading: 'Not open yet', pollType: 'instant_runoff_vote' },
  { status: 'active', heading: 'Voting in progress', pollType: 'instant_runoff_vote' },
  { status: 'ended', heading: 'Finalizing results', pollType: 'meek_stv' },
]) {
  test(`shows ${state.heading} and zero-filled options before the final outcome`, async ({ page, baseURL }) => {
    const closeVote = await stubResults(page, state.status, state.pollType);
    await openResults(page, new URL(baseURL!).origin);
    if (state.status === 'ended') {
      await expect(page.getByTestId('vote-results-ranked-status-question-1')).toContainText('Voting in progress', { timeout: 30_000 });
      closeVote();
      const finalRead = page.waitForRequest((request) => new URL(request.url()).pathname === `/api/votes/${VOTE_UID}/results`);
      await page.evaluate(() => window.dispatchEvent(new Event('focus')));
      await finalRead;
    }
    await expect(page.getByTestId('vote-results-ranked-status-question-1')).toContainText(state.heading, { timeout: 30_000 });
    await expect(page.getByTestId('vote-results-ranked-outcome-question-1')).toHaveCount(0);
    for (const choiceId of ['choice-a', 'choice-b']) {
      await expect(page.getByTestId(`vote-results-ranked-choice-${choiceId}`)).toContainText('No rankings recorded yet.');
    }
    const details = page.getByTestId('vote-results-ranked-rank-counts-question-1');
    await expect(details).not.toHaveAttribute('open');
    await page.getByTestId('vote-results-ranked-rank-counts-toggle-question-1').click();
    await expect(details).toHaveAttribute('open', '');
    await expect(details.locator('thead th')).toHaveText(['Options', '1st', '2nd']);
    await expect(details.locator('tbody tr')).toHaveCount(2);
    for (const [index, name] of ['Candidate A', 'Candidate B'].entries()) {
      await expect(details.locator('tbody tr').nth(index).locator('th, td')).toHaveText([name, '0', '0']);
    }
  });
}
