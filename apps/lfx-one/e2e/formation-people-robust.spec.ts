// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

/**
 * "People on this formation" sidebar card (#2724) — robust structural tests. Asserts the
 * data-testid contract and container nesting independent of copy; see formation-people.spec.ts
 * for the content-based coverage.
 */

import { buildFormationPeopleRowGroups } from '@lfx-one/shared/utils/formation-people.utils';
import { expect, test } from '@playwright/test';

import { mockFormationPeopleResponse } from './fixtures/mock-data';
import {
  buildBaseProject,
  DATA_LOAD_TIMEOUT,
  FORMATION_PROJECT_SLUG,
  gotoFormationPageAsAuditor,
  mockFormationPageApis,
  stubFormationFlag,
} from './helpers/formation-page.helper';

test.setTimeout(60_000);

const PEOPLE = mockFormationPeopleResponse.people;
// Staff, one group per invited organization, then Other — derived from the fixture by the same helper the card uses.
const GROUPS = buildFormationPeopleRowGroups(PEOPLE, []);

test.describe('Formation people card — structural contract', () => {
  test.beforeEach(async ({ page }) => {
    await stubFormationFlag(page, true);
    await mockFormationPageApis(page, { project: buildBaseProject(FORMATION_PROJECT_SLUG, { writer: true }) });
    await gotoFormationPageAsAuditor(page, FORMATION_PROJECT_SLUG);
    await expect(page.getByTestId('formation-people-card')).toBeVisible({ timeout: DATA_LOAD_TIMEOUT });
  });

  test('sits in the dashboard sidebar directly after the staff card, with no rail Formation card', async ({ page }) => {
    const sidebar = page.getByTestId('dashboard-sidebar');
    const children = sidebar.locator(':scope > *');
    // The quick links and the staff card come first; while the status block shows, the people card follows the staff card.
    const staffIndex = await children.evaluateAll((els) => els.findIndex((el) => el.tagName === 'LFX-PROJECT-STAFF-CARD'));

    expect(staffIndex).toBeGreaterThan(-1);
    await expect(children.nth(staffIndex + 1).getByTestId('formation-people-card')).toBeAttached();
    // The stage lives in the status block now; the right rail carries no Formation card.
    await expect(sidebar.getByTestId('formation-card')).toHaveCount(0);
  });

  test('nests every row under exactly one group container, keyed by the fixture', async ({ page }) => {
    const card = page.getByTestId('formation-people-card');
    await expect(card.locator('[data-testid^="formation-people-row-"]')).toHaveCount(PEOPLE.length, { timeout: DATA_LOAD_TIMEOUT });

    for (const { key, rows } of GROUPS) {
      const group = card.getByTestId(`formation-people-group-${key}`);
      for (const row of rows) {
        await expect(group.getByTestId(`formation-people-row-${row.key}`)).toBeAttached();
      }
    }

    const groupTestIds = await card.locator('[data-testid^="formation-people-group-"]').evaluateAll((els) => els.map((el) => el.getAttribute('data-testid')));
    expect(groupTestIds).toEqual(GROUPS.map(({ key }) => `formation-people-group-${key}`));
    // Pinned independently of the helper, so a grouping regression can't move both sides together.
    expect(groupTestIds).toEqual(['formation-people-group-staff', 'formation-people-group-org-cascade-data', 'formation-people-group-other']);
  });

  test('renders a status chip for every invited row and none for staff', async ({ page }) => {
    const card = page.getByTestId('formation-people-card');
    await expect(card.locator('[data-testid^="formation-people-row-"]')).toHaveCount(PEOPLE.length, { timeout: DATA_LOAD_TIMEOUT });

    for (const person of PEOPLE) {
      const chip = card.getByTestId(`formation-people-status-${person.key}`);
      await expect(chip).toHaveCount(person.group === 'invited' ? 1 : 0);
    }
  });

  test('exposes the invite dialog’s testid contract for a writer (PR 2)', async ({ page }) => {
    await page.getByTestId('formation-people-invite-btn').click();

    const dialog = page.getByTestId('formation-people-invite-dialog');
    await expect(dialog).toBeVisible({ timeout: DATA_LOAD_TIMEOUT });
    expect(await dialog.evaluate((el) => el.tagName)).toBe('FORM');
    // #2772: the dialog opens on the search box; the Name + Email fields sit behind the manual-entry link.
    await expect(dialog.getByTestId('formation-people-invite-search').locator('input')).toBeAttached();
    await expect(dialog.locator('input[data-test="formation-people-invite-name"]')).toHaveCount(0);
    await expect(dialog.getByTestId('formation-people-invite-role').locator('input[type="radio"]')).toHaveCount(2);
    await expect(dialog.getByTestId('formation-people-invite-submit')).toBeAttached();
    await expect(dialog.getByTestId('formation-people-invite-cancel')).toBeAttached();

    await dialog.getByTestId('formation-people-invite-manual-link').click();
    await expect(dialog.locator('input[data-test="formation-people-invite-name"]')).toBeAttached();
    await expect(dialog.locator('input[data-test="formation-people-invite-email"]')).toBeAttached();
    await expect(dialog.getByTestId('formation-people-invite-search')).toHaveCount(0);

    await dialog.getByTestId('formation-people-invite-back-to-search').click();
    await expect(dialog.getByTestId('formation-people-invite-search').locator('input')).toBeAttached();

    await dialog.getByTestId('formation-people-invite-cancel').click();
    await expect(dialog).toBeHidden();
  });

  test('renders an avatar per row and the footer note', async ({ page }) => {
    const card = page.getByTestId('formation-people-card');
    await expect(card.locator('[data-testid^="formation-people-row-"]')).toHaveCount(PEOPLE.length, { timeout: DATA_LOAD_TIMEOUT });

    await expect(card.getByTestId('person-avatar')).toHaveCount(PEOPLE.length);
    await expect(card.getByTestId('formation-people-footer')).toBeAttached();
  });
});
