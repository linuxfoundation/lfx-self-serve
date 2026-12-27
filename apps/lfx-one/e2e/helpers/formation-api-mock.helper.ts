// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { FormationPeopleResponse } from '@lfx-one/shared/interfaces';
import { Page } from '@playwright/test';

import { mockFormationPeopleResponse } from '../fixtures/mock-data';

/**
 * Helper class for mocking the formation page's people card endpoint in
 * Playwright tests (the formation checklist endpoints are no longer read by any page, #7028). Sibling to `ApiMockHelper` — kept in its own file since it covers a different
 * domain, matching the one-class-per-domain convention.
 */
export class FormationApiMockHelper {
  /**
   * Mocks `GET /api/projects/:slug/formation/people` for the sidebar people card (#2724). Pass a response to exercise the `unavailable`/empty states.
   */
  static async setupFormationPeopleMock(page: Page, response: FormationPeopleResponse = mockFormationPeopleResponse): Promise<void> {
    await page.route('**/api/projects/*/formation/people', async (route) => {
      if (route.request().method() !== 'GET') {
        await route.fallback();
        return;
      }

      await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(response) });
    });
  }
}
