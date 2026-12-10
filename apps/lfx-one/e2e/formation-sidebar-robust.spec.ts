// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

/**
 * Formation-stage project sidebar (#2754, #3059, #7028) — robust structural tests. Asserts the sidebar's data-testid
 * contract independent of copy — see formation-sidebar.spec.ts for the content-based behaviour coverage.
 */

import { expect, test } from '@playwright/test';

import {
  buildBaseProject,
  FORMATION_PROJECT_SLUG,
  gotoProjectOverview,
  mockFormationChecklistApis,
  setPersonaCookie,
  stubFormationFlag,
  stubPersona,
  stubProjectLensItems,
  waitForSidebar,
} from './helpers/formation-checklist.helper';

// Two full page navigations plus a sidebar-load wait — the default 30s is too tight on slow CI runners.
test.setTimeout(60_000);

const ELEMENT_TIMEOUT = 10_000;
const ACTIVE_PROJECT_SLUG = 'cascade-active-project';

/** The project-lens items a forming project keeps (#3059, #7028), by the sidebar's auto-derived testids. */
const FORMATION_STAGE_TESTIDS = ['sidebar-item-dashboard', 'sidebar-item-meetings', 'sidebar-item-mailing-lists', 'sidebar-item-groups'] as const;

/** Every project-lens item the formation-stage sidebar must drop. */
const HIDDEN_WHILE_FORMING_TESTIDS = ['sidebar-item-documents', 'sidebar-item-governance'] as const;

/** Every standard project-lens item an active project shows. */
const FULL_NAV_TESTIDS = [...FORMATION_STAGE_TESTIDS, ...HIDDEN_WHILE_FORMING_TESTIDS] as const;

test.describe('Project lens sidebar for a formation-stage project — structural contract (#2754, #7028)', () => {
  test.beforeEach(async ({ page }) => {
    await stubFormationFlag(page, true);
    await stubPersona(page, false);
    await setPersonaCookie(page);
  });

  test('keeps a formation project on the overview with only the formation-stage testids and no formation entry', async ({ page }) => {
    const project = buildBaseProject(FORMATION_PROJECT_SLUG, { stage: 'Formation - Engaged', category: 'project' });
    await stubProjectLensItems(page, project);
    await mockFormationChecklistApis(page, { project });

    await gotoProjectOverview(page, FORMATION_PROJECT_SLUG);

    await waitForSidebar(page);
    await expect(page).toHaveURL(new RegExp(`/project/overview\\?project=${FORMATION_PROJECT_SLUG}`));
    for (const testId of FORMATION_STAGE_TESTIDS) {
      await expect(page.getByTestId(testId), `${testId} should stay visible for a formation project`).toBeVisible({ timeout: ELEMENT_TIMEOUT });
    }
    for (const testId of HIDDEN_WHILE_FORMING_TESTIDS) {
      await expect(page.getByTestId(testId), `${testId} should be hidden for a formation project`).toHaveCount(0);
    }
    await expect(page.getByTestId('sidebar-project-formation')).toHaveCount(0);
  });

  test('keeps an active project on the overview with every standard testid and no Formation testid', async ({ page }) => {
    const project = buildBaseProject(ACTIVE_PROJECT_SLUG, { stage: 'Active', category: 'project' });
    await stubProjectLensItems(page, project);
    await mockFormationChecklistApis(page, { project });

    await gotoProjectOverview(page, ACTIVE_PROJECT_SLUG);

    await waitForSidebar(page);
    await expect(page).toHaveURL(new RegExp(`/project/overview\\?project=${ACTIVE_PROJECT_SLUG}`));
    for (const testId of FULL_NAV_TESTIDS) {
      await expect(page.getByTestId(testId), `${testId} should stay visible for an active project`).toBeVisible({ timeout: ELEMENT_TIMEOUT });
    }
    await expect(page.getByTestId('sidebar-project-formation')).toHaveCount(0);
  });
});
