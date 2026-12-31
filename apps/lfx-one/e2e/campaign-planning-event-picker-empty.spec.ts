// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

/**
 * Campaigns → Planning tab: the event picker when the upcoming-events listing is empty or down.
 *
 * WHY THIS STATE. The picker is the way an operator names the event, and the listing behind it is
 * a public site that can answer with nothing (an outage, a CDN hiccup, a quiet month). The unit
 * tests cover the component's signals; this covers what a person then SEES: the URL field, with a
 * line saying why, and a way to try the list again. Without either, an empty listing reads as a
 * planner with no way to start.
 */

import { expect, test, type Page } from '@playwright/test';

import { DATA_LOAD_TIMEOUT, gotoPlanningTab, mockPlanningApis, notFound, paidPanel } from './helpers/campaign-planning.helper';

test.setTimeout(120_000);

/** Answer the upcoming-events listing with nothing, or with a failure. */
async function mockEmptyEvents(page: Page, answer: { status: number; body: string }): Promise<void> {
  await page.route('**/api/campaigns/audience-builder/events?**', (route) =>
    route.fulfill({ status: answer.status, contentType: 'application/json', body: answer.body })
  );
}

test.describe('Campaigns Planning tab — event picker with no listing', () => {
  for (const [label, answer] of [
    ['an empty listing', { status: 200, body: JSON.stringify({ events: [], stale: false }) }],
    ['a listing that could not be read', { status: 503, body: JSON.stringify({ message: 'down' }) }],
  ] as const) {
    test(`${label} shows the URL field, says why, and offers to try the list again`, async ({ page }) => {
      await mockEmptyEvents(page, answer);
      await mockPlanningApis(page, { lookup: notFound() });
      await gotoPlanningTab(page);

      const panel = paidPanel(page);
      // The field is the way in now, and the line beside it says the list is the reason.
      await expect(panel.getByTestId('planning-url-input')).toBeVisible({ timeout: DATA_LOAD_TIMEOUT });
      await expect(panel.getByTestId('planning-event-list-unavailable')).toBeVisible({ timeout: DATA_LOAD_TIMEOUT });
      await expect(panel.getByTestId('campaign-event-picker-combobox')).toHaveCount(0);

      // Try again asks the server once more rather than re-showing the empty answer.
      let reads = 0;
      await page.route('**/api/campaigns/audience-builder/events?**', (route) => {
        reads += 1;
        return route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({
            events: [
              {
                id: '31',
                name: 'Synthetic Summit',
                url: 'https://events.example.org/synthetic-summit/',
                startDate: '2027-03-09',
                endDate: '2027-03-11',
                virtual: false,
              },
            ],
            stale: false,
          }),
        });
      });
      await panel.getByTestId('planning-event-list-retry').click();
      await expect(panel.getByTestId('campaign-event-picker-combobox')).toBeVisible({ timeout: DATA_LOAD_TIMEOUT });
      expect(reads, 'Try again did not reach the server').toBeGreaterThan(0);
    });
  }
});
