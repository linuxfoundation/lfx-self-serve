// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { expect, Page } from '@playwright/test';
import { TRAVEL_FUND_PROJECT_IDS } from '@lfx-one/shared/constants';
import type { TravelFundOnlinePresence } from '@lfx-one/shared/interfaces';
import { mockEventRoutes, TRAVEL_FUND_DEEP_LINK_PARAMS } from './events-mock.helper';

const BASE_EVENT = {
  url: 'https://events.example/summit',
  registrationUrl: null,
  startDate: '2027-06-30T00:00:00.000Z',
  date: 'Jun 30–Jul 2, 2027',
  location: 'Example City, Example Country',
  role: '',
  status: 'Not Registered',
  isRegistered: false,
  travelFundEnd: '2027-05-01T00:00:00.000Z',
};

/** Synthetic travel fund events, one per question set. */
export const TRAVEL_FUND_EVENTS = {
  cncf: { ...BASE_EVENT, id: 'sf-cncf-e2e', name: 'Example Cloud Native Summit', foundation: 'CNCF', projectId: TRAVEL_FUND_PROJECT_IDS.CNCF },
  pytorch: { ...BASE_EVENT, id: 'sf-pytorch-e2e', name: 'Example PyTorch Conference', foundation: 'PyTorch', projectId: TRAVEL_FUND_PROJECT_IDS.PYTORCH },
  other: { ...BASE_EVENT, id: 'sf-other-e2e', name: 'Example Open Source Summit', foundation: 'Example Foundation', projectId: 'a0000000000000EXMP' },
} as const;

/** Testids of the questions only a CNCF event asks */
export const CNCF_ONLY_TEST_IDS = [
  'about-me-scholarship-reason',
  'about-me-received-travel-funding-last-12-months',
  'about-me-is-active-kubernetes-maintainer',
  'about-me-is-cncf-ambassador',
  'about-me-is-active-cncf-project-maintainer',
  'about-me-contributed-cncf-projects-list',
  'about-me-travel-from-country-visa-note',
] as const;
/** Testids of the generic questions a CNCF event hides */
export const NON_CNCF_TEST_IDS = ['about-me-open-source-involvement', 'about-me-attending-for-company'] as const;
export const PYTORCH_TEST_ID = 'about-me-is-active-pytorch-contributor-or-maintainer';

/** A synthetic linked GitHub account for the Online presence cards. */
export const LINKED_GITHUB_PRESENCE: TravelFundOnlinePresence = {
  githubAccount: { githubId: '5550001', githubUsername: 'example-octocat' },
  linkedinHandle: '',
};

/** Deep-links the travel fund dialog to `event`, accepts the terms and waits for the About Me step. */
export async function openAboutMeFor(page: Page, event: { id: string }, onlinePresence: TravelFundOnlinePresence = LINKED_GITHUB_PRESENCE): Promise<void> {
  await mockEventRoutes(page, { matchedEvent: event, matchParams: TRAVEL_FUND_DEEP_LINK_PARAMS, onlinePresence });
  await page.goto(`/events?tab=travel-funding&event=${event.id}`, { waitUntil: 'domcontentloaded' });
  await expect(page).not.toHaveURL(/auth0\.com/);

  await expect(page.getByTestId('travel-fund-terms')).toBeVisible({ timeout: 10000 });
  await page.getByTestId('travel-fund-agree').click();
  await expect(page.getByTestId('about-me-form')).toBeVisible();
}
