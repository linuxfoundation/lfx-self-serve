// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

/**
 * Formation-stage project sidebar (#2754, #3059, #7028) — content-based. Lands on a project the way a user
 * does (the Project lens overview) and reads what they see in the sidebar: a project still in a Formation
 * stage keeps the Dashboard it lands on plus Meetings, Mailing Lists and Groups, with no formation checklist
 * entry; an active project keeps its usual links. `/project/formation` is retired and redirects to the overview.
 * See formation-sidebar-robust.spec.ts for the data-testid contract.
 */

import { expect, Page, test } from '@playwright/test';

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

const SIDEBAR_LOAD_TIMEOUT = 20_000;
const ELEMENT_TIMEOUT = 10_000;
const ACTIVE_PROJECT_SLUG = 'cascade-active-project';

/** The Project lens links a forming project keeps (#3059, #7028), by their visible labels. */
const FORMATION_STAGE_LINKS = ['Dashboard', 'Meetings', 'Mailing Lists', 'Groups'] as const;

/** The standard Project lens links withheld while a project is forming. */
const HIDDEN_WHILE_FORMING_LINKS = ['Documents', 'Votes', 'Surveys', 'Permissions'] as const;

/** The links a project user normally sees in the Project lens, by their visible labels. */
const STANDARD_LINKS = [...FORMATION_STAGE_LINKS, ...HIDDEN_WHILE_FORMING_LINKS] as const;

const sidebarLink = (page: Page, label: string) => page.getByTestId('sidebar').getByRole('link', { name: new RegExp(`^${label}$`) });

test.describe('Project lens sidebar for a formation-stage project (#2754, #7028)', () => {
  test.beforeEach(async ({ page }) => {
    await stubFormationFlag(page, true);
    await stubPersona(page, false);
    await setPersonaCookie(page);
  });

  test('offers Dashboard, Meetings, Mailing Lists and Groups, and no checklist entry, for a project that is still forming', async ({ page }) => {
    const project = buildBaseProject(FORMATION_PROJECT_SLUG, { stage: 'Formation - Engaged', category: 'project' });
    await stubProjectLensItems(page, project);
    await mockFormationChecklistApis(page, { project });

    await gotoProjectOverview(page, FORMATION_PROJECT_SLUG);

    await waitForSidebar(page);
    await expect(page).toHaveURL(new RegExp(`/project/overview\\?project=${FORMATION_PROJECT_SLUG}`));
    for (const label of FORMATION_STAGE_LINKS) {
      await expect(sidebarLink(page, label), `the ${label} link should be offered while the project is forming`).toBeVisible({ timeout: ELEMENT_TIMEOUT });
    }
    for (const label of HIDDEN_WHILE_FORMING_LINKS) {
      await expect(sidebarLink(page, label), `the ${label} link should not be offered while the project is forming`).toHaveCount(0);
    }
    await expect(sidebarLink(page, 'Formation')).toHaveCount(0);
  });

  test('sends the retired /project/formation path to the project overview, keeping the project', async ({ page }) => {
    const project = buildBaseProject(FORMATION_PROJECT_SLUG, { stage: 'Formation - Engaged', category: 'project' });
    await stubProjectLensItems(page, project);
    await mockFormationChecklistApis(page, { project });

    await page.goto(`/project/formation?project=${FORMATION_PROJECT_SLUG}`);

    await expect(page).toHaveURL(new RegExp(`/project/overview\\?project=${FORMATION_PROJECT_SLUG}`), { timeout: SIDEBAR_LOAD_TIMEOUT });
  });

  test('keeps the usual links, with no Formation link, for an active project', async ({ page }) => {
    const project = buildBaseProject(ACTIVE_PROJECT_SLUG, { stage: 'Active', category: 'project' });
    await stubProjectLensItems(page, project);
    await mockFormationChecklistApis(page, { project });

    await gotoProjectOverview(page, ACTIVE_PROJECT_SLUG);

    await waitForSidebar(page);
    for (const label of STANDARD_LINKS) {
      await expect(sidebarLink(page, label), `the ${label} link should be offered for an active project`).toBeVisible({ timeout: ELEMENT_TIMEOUT });
    }
    await expect(sidebarLink(page, 'Formation')).toHaveCount(0);
  });

  // A same-lens selector switch on the overview re-enters the lens through a real navigation, so the sidebar follows the new project's stage.
  test.describe('switching projects from the selector', () => {
    const formationProject = buildBaseProject(FORMATION_PROJECT_SLUG, { stage: 'Formation - Engaged', category: 'project' });
    const activeProject = buildBaseProject(ACTIVE_PROJECT_SLUG, { name: 'Cascade Active Project', stage: 'Active', category: 'project' });

    const pickProject = async (page: Page, slug: string): Promise<void> => {
      await page.getByTestId('project-selector').click();
      await page.getByTestId(`lens-item-${slug}`).click();
    };

    test('from an active project to a forming one stays on the overview with the formation-stage links', async ({ page }) => {
      await stubProjectLensItems(page, activeProject, formationProject);
      await mockFormationChecklistApis(page, { project: activeProject });
      await mockFormationChecklistApis(page, { project: formationProject });

      await gotoProjectOverview(page, ACTIVE_PROJECT_SLUG);
      await waitForSidebar(page);
      await expect(sidebarLink(page, 'Documents')).toBeVisible({ timeout: ELEMENT_TIMEOUT });

      await pickProject(page, FORMATION_PROJECT_SLUG);

      await expect(page).toHaveURL(new RegExp(`/project/overview\\?project=${FORMATION_PROJECT_SLUG}`), { timeout: SIDEBAR_LOAD_TIMEOUT });
      await expect(sidebarLink(page, 'Meetings')).toBeVisible({ timeout: ELEMENT_TIMEOUT });
      await expect(sidebarLink(page, 'Documents')).toHaveCount(0);
    });

    test('from a forming project back to an active one shows the usual links', async ({ page }) => {
      await stubProjectLensItems(page, formationProject, activeProject);
      await mockFormationChecklistApis(page, { project: activeProject });
      await mockFormationChecklistApis(page, { project: formationProject });

      await gotoProjectOverview(page, FORMATION_PROJECT_SLUG);
      await waitForSidebar(page);

      await pickProject(page, ACTIVE_PROJECT_SLUG);

      await expect(page).toHaveURL(new RegExp(`/project/overview\\?project=${ACTIVE_PROJECT_SLUG}`), { timeout: SIDEBAR_LOAD_TIMEOUT });
      await expect(sidebarLink(page, 'Documents')).toBeVisible({ timeout: ELEMENT_TIMEOUT });
    });
  });
});
