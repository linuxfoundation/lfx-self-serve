// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { FormationPeopleResponse, FormationsQueueResponse } from '@lfx-one/shared/interfaces';
// Deep import, not the `utils` barrel (GH-2381): the barrel re-exports form.utils.ts, which
// statically imports @angular/forms — that throws in Playwright's plain Node runtime (no
// @angular/compiler loaded). See "Non-Angular runtimes" in package-architecture.md.
import { deriveFormationEntityType, isFormationLifecycleLive } from '@lfx-one/shared/utils/formation.utils';
import { Page } from '@playwright/test';

import { mockFormationPeopleResponse, mockFormationsQueue } from '../fixtures/mock-data';

/**
 * Helper class for mocking the formation page's people card and the Formations queue endpoints in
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

  /** Mocks `GET /api/formations` (queue), honoring `sub_stage`/`search` query params like the real BFF does. */
  static async setupFormationsQueueMock(page: Page, rows = mockFormationsQueue): Promise<void> {
    await page.route('**/api/formations*', async (route) => {
      if (route.request().method() !== 'GET') {
        await route.continue();
        return;
      }

      const url = new URL(route.request().url());
      const subStage = url.searchParams.get('sub_stage');
      const search = url.searchParams.get('search')?.trim().toLowerCase();

      // Mirrors formation.service.ts's lifecycle drop (GH-2584): only formations the service
      // reports as still in progress reach the rows or any tile. It must stay a mirror — if this
      // filtered by stage while the BFF filtered by lifecycle, a Disengaged fixture would be
      // dropped here for the wrong reason and the queue tests would pass without the fix.
      const inFormationRows = rows.filter((row) => isFormationLifecycleLive(row.lifecycle));

      let filtered = inFormationRows;
      if (subStage) filtered = filtered.filter((row) => row.sub_stage === subStage);
      if (search) filtered = filtered.filter((row) => row.project_name.toLowerCase().includes(search));

      const tiles: FormationsQueueResponse['tiles'] = {
        exploratory: inFormationRows.filter((row) => row.sub_stage === 'exploratory').length,
        engaged: inFormationRows.filter((row) => row.sub_stage === 'engaged').length,
        on_hold: inFormationRows.filter((row) => row.sub_stage === 'on_hold').length,
        total: inFormationRows.length,
        foundations: inFormationRows.filter((row) => deriveFormationEntityType(row) === 'foundation').length,
        // Mirrors formation.service.ts's buildQueueTiles — a bare 'project' entity rolls into the
        // projects count so it isn't dropped from the breakdown while still counting toward total.
        projects: inFormationRows.filter((row) => deriveFormationEntityType(row) !== 'foundation').length,
        // GH-2366 — rows whose sub_stage has no queue-taxonomy equivalent. Non-zero for the
        // GH-2584 lifecycle fixture (its unmapped and Confidential rows are both still forming and
        // both unlabelled), zero for the default queue fixture.
        unmapped: inFormationRows.filter((row) => row.sub_stage === null).length,
        // Mirrors buildQueueTilesFromRows's ready/blocked counts — over the unfiltered set, like
        // every other tile, so the "Ready to activate" and "Blocked" tiles hold still while a pill
        // narrows the rows.
        ready: inFormationRows.filter((row) => row.gates_cleared).length,
        blocked: inFormationRows.filter((row) => row.blocked_item_titles.length > 0).length,
        blocked_items: inFormationRows.reduce((sum, row) => sum + row.blocked_item_titles.length, 0),
      };

      await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ tiles, rows: filtered }) });
    });
  }
}
