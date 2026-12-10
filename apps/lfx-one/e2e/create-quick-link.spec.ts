// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

/**
 * Create Quick-Link E2E — smoke set.
 *
 * Exercises the rail "Create" button → Create dialog: its type step, then its target picker (LFXV2-2838 rebuild, #6579).
 * The rail button and the dialog's types are unconditional — `CreatePermissionService` no longer gates
 * either on any eligibility probe, since a probe that could say "no" would hide the button (or
 * empty the menu behind it) for exactly the inherited-writer/committee-only users this rebuild
 * exists to serve. The create-target picker's own fail-closed empty state is the real signal for
 * "nothing to create here" now, so `skipWhenNoCreatePermission` opens the Meeting picker itself
 * and skips only if that empty state is what renders — never the button's own visibility.
 *
 * Coverage map:
 * - S1: rail "Create" button renders (unconditional; a basic smoke check that the button exists at all)
 * - S2: clicking it opens the dialog on its type step: Meeting, Vote and Survey featured, then Group,
 *       Newsletter and Mailing List below an "OR" divider; no footer yet
 * - S2b: the step-2 type field changes the type in place, and the action names it ("Create newsletter")
 * - S3: picking a type moves to the target picker with Continue disabled,
 *       and picking a direct-grant tree row enables Continue
 * - S4: the picker's default view is the direct-grant tree (search input + at least one
 *       selectable row) — replaces the old project-selector's search + All/Foundations/Projects
 *       tabs, which this rebuild removes from the create path entirely
 * - S5: Continue starts disabled on open and stays disabled until an explicit pick is made — the
 *       old "auto-select the sole eligible project" behavior is intentionally dropped: the tree
 *       no longer knows the full eligible set upfront (that was the enumeration this ticket
 *       removes), so there is nothing to safely auto-select
 * - S6: Continue opens the meeting composer drawer over the page the rail was on, leaving the URL
 *       exactly where it was (#1452). The composer is an overlay every entry point raises in
 *       place; `/meetings/create` survives only as a deep link, which is the one caller with
 *       nowhere else to land. The non-meeting types still route, and S6b covers that split by
 *       asserting Newsletter leaves the page and raises no composer — deliberately not which
 *       page it lands on, since that is the writerGuard's call and outside this suite's boundary
 * - S7: typing a nonsense search term (≥2 chars) surfaces the fail-closed empty state — no
 *       post-selection permission error is possible because the empty state renders before any
 *       row could be picked
 * - S8: typing a real search term switches the picker from the tree view to search results
 * - S9: (separate describe block, own beforeEach — no shared skipWhenNoCreatePermission gate)
 *       when the direct-grant tree is empty for the test account, a real search must still surface
 *       a writable target — the exact inherited-writer/search-fallback path this rebuild exists
 *       for. Self-skips (not the whole suite) if this account isn't currently in the
 *       empty-tree/search-reachable bucket, since that shape isn't guaranteed by a single real
 *       account — but when it is, this exercises the path directly rather than only asserting
 *       picker shape.
 * - M1: (separate describe block, `mobile-chrome` project only — see `skipOnDesktopViewport`)
 *       LFXV2-3248: the mobile drawer's own Create trigger (`create-rail-button-mobile`) opens the
 *       Create dialog, whose featured types stack in one column on a phone.
 *
 * What this suite does NOT attempt: a deterministic "committee target selectable for meeting but
 * not newsletter" scenario. That requires a fixture user with a specific, known grant shape
 * (committee-only writer with no project grant) that this suite's single real
 * `TEST_USERNAME`/`TEST_PASSWORD` account cannot guarantee — consistent with this file's existing
 * real-API, name-agnostic approach, it asserts on picker *shape* (search works, empty state fails
 * closed, tree vs. search toggle) rather than a specific grant fixture it doesn't control.
 *
 * Prerequisites:
 * - Dev server reachable at the Playwright baseURL
 * - `apps/lfx-one/.env` populated with TEST_USERNAME / TEST_PASSWORD (see global-setup.ts)
 * - The test user must hold a direct grant on, or be search-reachable to, at least one project or
 *   committee for S1-S8 to run past `beforeEach`; otherwise they skip (see
 *   `skipWhenNoCreatePermission`). S9 lives in its own describe block with a lighter beforeEach
 *   and self-skips independently — see its inline comment.
 * - M1 only runs under the `mobile-chrome` Playwright project (viewport width < 1024px); it
 *   self-skips on `chromium`/`firefox` via `skipOnDesktopViewport`.
 *
 * Note: this suite stops at the dialog boundary. It does not assert the post-Continue
 * create page — that path is enforced by each route's writerGuard.
 */

import { expect, Locator, Page, test } from '@playwright/test';

const APP_HOME = '/';
const RAIL_TIMEOUT = 30_000;

test.setTimeout(120_000);

// Hard skip when the auth-bootstrap failed — mirror org-selector.spec.ts so CI triage
// isn't sent chasing a regression that's really a credentials issue.
function skipWhenAuthMissing(page: Page): void {
  try {
    const { hostname } = new URL(page.url());
    if (hostname === 'auth0.com' || hostname.endsWith('.auth0.com')) {
      test.skip(true, 'TEST_USERNAME / TEST_PASSWORD not configured — see global-setup.ts');
    }
  } catch {
    // Malformed URL — keep running; a failure here is useful signal, not noise.
  }
}

// Skip when the test user has no writable target at all. The rail button and its menu are now
// unconditional by design (CreatePermissionService no longer gates on any eligibility probe —
// the picker's own empty state is the real signal), so this opens the Meeting picker itself and
// skips only if neither a tree row nor a real target ever renders — just the empty state.
async function skipWhenNoCreatePermission(page: Page): Promise<void> {
  await openDialogForType(page, 'meeting');

  const firstNode = pickerResults(page).locator('[data-testid^="create-target-node-"]').first();
  // The tree's own empty state, or the dialog's no-access state when the user can create a meeting nowhere.
  const emptyState = page.getByTestId('create-target-empty-state').or(page.getByTestId('create-target-no-access'));
  await expect(firstNode.or(emptyState)).toBeVisible({ timeout: 10_000 });

  const isEmpty = await emptyState.isVisible().catch(() => false);
  await page.getByTestId('create-artifact-cancel-button').click();

  if (isEmpty) {
    test.skip(true, 'Test user holds no direct-grant or search-reachable project/committee.');
  }
}

async function openCreateDialog(page: Page): Promise<void> {
  const trigger = page.getByTestId('create-rail-button');
  await expect(trigger).toBeVisible({ timeout: RAIL_TIMEOUT });
  await trigger.click();
  await expect(page.getByTestId('create-artifact-dialog')).toBeVisible({ timeout: 5_000 });
}

async function openDialogForType(page: Page, type: 'meeting' | 'newsletter' | 'vote' | 'survey' | 'group' | 'mailing-list'): Promise<void> {
  await openCreateDialog(page);
  await page.getByTestId(`create-artifact-type-${type}`).click();
  await expect(page.getByTestId('create-artifact-type-field')).toBeVisible({ timeout: 5_000 });
}

function searchInput(page: Page): Locator {
  return page.getByTestId('create-target-search-input').locator('input');
}

function continueButton(page: Page): Locator {
  return page.getByTestId('create-artifact-continue-button').locator('button');
}

function pickerResults(page: Page): Locator {
  return page.getByTestId('create-target-results');
}

test.describe('Create Quick-Link — rail button + Create dialog smoke set', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto(APP_HOME, { waitUntil: 'domcontentloaded' });
    skipWhenAuthMissing(page);
    await skipWhenNoCreatePermission(page);
  });

  // S1 — rail button renders (basic smoke check; visibility is unconditional by design)
  test('S1: the rail "Create" button is visible', async ({ page }) => {
    await expect(page.getByTestId('create-rail-button')).toBeVisible({ timeout: RAIL_TIMEOUT });
  });

  // S2 — the button opens the dialog on its type step: three featured types, then the others
  test('S2: clicking the button opens the dialog on its type step', async ({ page }) => {
    await openCreateDialog(page);

    await expect(page.getByTestId('create-artifact-dialog')).toContainText('What will you create today?');
    const typesIn = (testId: string) =>
      page
        .getByTestId(testId)
        .locator('[data-testid^="create-artifact-type-"]')
        .evaluateAll((nodes) => nodes.map((n) => n.getAttribute('data-testid')?.replace('create-artifact-type-', '')));
    expect(await typesIn('create-artifact-featured')).toEqual(['meeting', 'vote', 'survey']);
    expect(await typesIn('create-artifact-others')).toEqual(['group', 'newsletter', 'mailing-list']);
    await expect(page.getByTestId('create-artifact-type-meeting')).toContainText('Schedule a one-time or recurring call.');

    // Picking the type is the step's action, so it has no footer.
    await expect(page.getByTestId('create-artifact-continue-button')).toHaveCount(0);
  });

  // S2b — the step-2 type field changes the type without going back to step 1
  test('S2b: the type field changes the type in place and the action follows it', async ({ page }) => {
    await openDialogForType(page, 'meeting');
    await expect(continueButton(page)).toHaveText('Create meeting');

    await page.getByTestId('create-artifact-type-field').getByRole('combobox').click();
    await page.getByTestId('create-artifact-type-option-newsletter').click();

    await expect(continueButton(page)).toHaveText('Create newsletter');
    await expect(page.getByTestId('create-target-picker').or(page.getByTestId('create-target-no-access'))).toBeVisible();
  });

  // S3 — picking a direct-grant tree row enables Continue
  test('S3: picking "Meeting" opens the target picker and picking a tree row enables Continue', async ({ page }) => {
    await openDialogForType(page, 'meeting');

    const firstNode = pickerResults(page).locator('[data-testid^="create-target-node-"]').first();
    await expect(firstNode).toBeVisible({ timeout: 10_000 });
    await firstNode.click();

    await expect(continueButton(page)).toBeEnabled();
  });

  // S4 — the default view is the direct-grant tree: search input + at least one selectable row
  test('S4: the picker opens on the direct-grant tree with a search input and selectable rows', async ({ page }) => {
    await openDialogForType(page, 'meeting');

    await expect(searchInput(page)).toBeVisible();
    await expect(pickerResults(page).locator('[data-testid^="create-target-node-"]').first()).toBeVisible({ timeout: 10_000 });
  });

  // S5 — no auto-select: Continue starts disabled and stays disabled until an explicit pick
  test('S5: Continue starts disabled and requires an explicit pick — no auto-select', async ({ page }) => {
    await openDialogForType(page, 'meeting');

    await expect(continueButton(page)).toBeDisabled();

    const firstNode = pickerResults(page).locator('[data-testid^="create-target-node-"]').first();
    await expect(firstNode).toBeVisible({ timeout: 10_000 });
    await firstNode.click();

    await expect(continueButton(page)).toBeEnabled();
  });

  // S6 — Continue raises the composer in place: the drawer opens and the URL holds
  test('S6: Continue opens the meeting composer without leaving the page', async ({ page }) => {
    await openDialogForType(page, 'meeting');
    const urlBefore = page.url();

    const firstNode = pickerResults(page).locator('[data-testid^="create-target-node-"]').first();
    await expect(firstNode).toBeVisible({ timeout: 10_000 });
    await firstNode.click();

    await continueButton(page).click();

    // The composer is an overlay, so the page underneath is the answer to "where am I": routing
    // to `/meetings/create` would push a history entry that immediately replaces itself with the
    // meetings list, throwing away whatever the organizer was reading to reach a list they never
    // asked for. The drawer rather than the quick dialog: the picker asked which artifact to
    // create, not how much of it to fill in, and quick create is the narrower form an organizer
    // opts into from the create menu.
    await expect(page.getByTestId('meeting-composer-header')).toBeVisible({ timeout: 15_000 });
    await expect(page.getByTestId('quick-create-body')).toBeHidden();
    expect(page.url()).toBe(urlBefore);
    // The picker dialog is the thing that closed; the composer is what replaced it on screen.
    await expect(page.getByTestId('create-target-picker')).toBeHidden();
  });

  // S6b — the split: everything that is not a meeting still navigates away rather than overlaying
  test('S6b: Continue for a non-meeting type leaves the page and raises no composer', async ({ page }) => {
    await openDialogForType(page, 'newsletter');
    const urlBefore = page.url();

    const firstNode = pickerResults(page).locator('[data-testid^="create-target-node-"]').first();
    await expect(firstNode).toBeVisible({ timeout: 10_000 });
    await firstNode.click();

    await continueButton(page).click();

    // Only the meeting path is an in-place overlay, so leaving the page is the assertion — not
    // which page it lands on, which is the newsletter route's writerGuard call and past the
    // dialog boundary this suite keeps to.
    await expect.poll(() => page.url(), { timeout: 15_000 }).not.toBe(urlBefore);
    await expect(page.getByTestId('meeting-composer-header')).toBeHidden();
  });

  // S7 — fail-closed empty state: a nonsense search term surfaces "no matches", not an error
  test('S7: an unmatched search term shows the fail-closed empty state', async ({ page }) => {
    await openDialogForType(page, 'meeting');

    await searchInput(page).fill('zzzznonexistentqueryzzzz');
    await expect(page.getByTestId('create-target-empty-state')).toBeVisible({ timeout: 10_000 });
    // No row could have been picked, so Continue never becomes enabled from this state.
    await expect(continueButton(page)).toBeDisabled();
  });

  // S8 — typing ≥2 chars switches the picker from the tree to search results
  test('S8: typing a search term switches the picker from tree to search results', async ({ page }) => {
    await openDialogForType(page, 'meeting');

    const input = searchInput(page);
    await input.fill('a');
    // Single char: still the tree, not search — a tree node row is still identifiable.
    await expect(pickerResults(page).locator('[data-testid^="create-target-node-"]').first()).toBeVisible();
    await input.fill('an');
    // ≥2 chars: search mode. Either a result row or the empty state renders, never both absent.
    await expect(pickerResults(page).locator('[data-testid^="create-target-search-result-"], [data-testid="create-target-empty-state"]').first()).toBeVisible({
      timeout: 10_000,
    });
  });
});

test.describe('Create Quick-Link — search-fallback for an inherited-writer (LFXV2-2838)', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto(APP_HOME, { waitUntil: 'domcontentloaded' });
    skipWhenAuthMissing(page);
  });

  // S9 — the direct-grant tree can legitimately under-show an inherited-writer user by design;
  // search must still surface their target. Deliberately outside the shared beforeEach above (no
  // skipWhenNoCreatePermission gate) since it specifically needs the case that gate excludes: an
  // empty tree.
  test('S9: an inherited-writer with an empty direct-grant tree still finds their target via search', async ({ page }) => {
    await openDialogForType(page, 'meeting');

    const firstNode = pickerResults(page).locator('[data-testid^="create-target-node-"]').first();
    const treeEmptyState = page.getByTestId('create-target-empty-state');
    await expect(firstNode.or(treeEmptyState)).toBeVisible({ timeout: 10_000 });

    const treeIsEmpty = await treeEmptyState.isVisible().catch(() => false);
    if (!treeIsEmpty) {
      test.skip(true, 'Test user has a direct-grant tree row — this test only covers the empty-tree/search-only path.');
    }

    await searchInput(page).fill('on');
    const searchResult = pickerResults(page).locator('[data-testid^="create-target-search-result-"]').first();
    const searchEmptyState = page.getByTestId('create-target-empty-state');
    await expect(searchResult.or(searchEmptyState)).toBeVisible({ timeout: 10_000 });

    if (!(await searchResult.isVisible().catch(() => false))) {
      test.skip(true, 'Test user has no search-reachable target either — cannot exercise the search-fallback path with this account.');
    }

    await searchResult.click();
    await expect(continueButton(page)).toBeEnabled();
  });
});

// The mobile drawer's own Create trigger is a separate element from the desktop rail button
// (data-testid="create-rail-button-mobile") — see LFXV2-3248. The app's responsive split is keyed
// on `lg` (1024px, matching tailwind.config.js): a touch device's viewport below it renders the
// mobile drawer, so the skip boundary matches that rather than `md` (768px).
function skipOnDesktopViewport(page: Page): void {
  const viewport = page.viewportSize();
  if (viewport && viewport.width >= 1024) {
    test.skip(true, 'Mobile-only trigger — desktop uses create-rail-button in the vertical rail');
  }
}

test.describe('Create Quick-Link — mobile trigger (LFXV2-3248)', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto(APP_HOME, { waitUntil: 'domcontentloaded' });
    skipWhenAuthMissing(page);
    skipOnDesktopViewport(page);
  });

  // M1 — the mobile drawer's own Create button opens the Create dialog, with the featured types stacked
  test('M1: the mobile "Create" button opens the Create dialog from the drawer', async ({ page }) => {
    await page.getByTestId('mobile-menu-button').click();

    const trigger = page.getByTestId('create-rail-button-mobile');
    await expect(trigger).toBeVisible({ timeout: RAIL_TIMEOUT });
    await trigger.click();

    await expect(page.getByTestId('create-artifact-dialog')).toBeVisible({ timeout: 5_000 });
    // At a phone's width the featured cards stack in one column: Vote sits under Meeting, not beside it.
    const meeting = await page.getByTestId('create-artifact-type-meeting').boundingBox();
    const vote = await page.getByTestId('create-artifact-type-vote').boundingBox();
    expect(meeting && vote && Math.round(vote.x) === Math.round(meeting.x) && vote.y > meeting.y).toBe(true);
  });
});
