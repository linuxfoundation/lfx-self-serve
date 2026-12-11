// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

/** Shared fixtures/mocks for the formation page, My Formations and Formations queue specs (GH-1958, LFXV2-3386, #7028). */

import { FEATURE_FLAG_OVERRIDE_STORAGE_KEY, FORMATION_ENABLED_FLAG, LENS_COOKIE_KEY, PERSONA_COOKIE_KEY } from '@lfx-one/shared/constants';
import type {
  FormationPeopleResponse,
  LensItem,
  MyFormationRow,
  MyFormationsResponse,
  PersistedPersonaState,
  PersonaType,
  Project,
} from '@lfx-one/shared/interfaces';
import { expect, Page, test } from '@playwright/test';

import { MOCK_FORMATION_ANNOUNCEMENT_DATE } from '../fixtures/mock-data';
import { FormationApiMockHelper } from './formation-api-mock.helper';

export const DATA_LOAD_TIMEOUT = 30_000;
export const FORMATION_PROJECT_SLUG = 'cascade-data-alliance';
export const FOUNDATION_SLUG = 'test-foundation';

/**
 * The host a seeded cookie must be scoped to — the same precedence `playwright.config.ts` uses for
 * `baseURL`, so an `E2E_BASE_URL` override moves the cookie host along with the page under test
 * (mirrors `campaign-planning.helper.ts`). A hard-coded `localhost` puts the cookie on a host the
 * browser never visits.
 */
function e2eCookieHost(): string {
  return new URL(process.env['E2E_BASE_URL'] ?? `http://${process.env['E2E_HOST'] ?? 'localhost'}:${process.env['E2E_PORT'] ?? '4200'}`).hostname;
}

const MOCK_FOUNDATION_ITEM: LensItem = {
  uid: 'f0000000-0000-0000-0000-000000000099',
  slug: FOUNDATION_SLUG,
  name: 'Test Foundation',
  logoUrl: null,
  isFoundation: true,
};

/** Mirrors marketing-access.spec.ts's `stubPersona` — `isAuditor` is the field `formationsQueueAuditorGuard` reads. */
export async function stubPersona(page: Page, isAuditor: boolean): Promise<void> {
  await page.route('**/api/user/personas*', (route) =>
    route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        personas: ['contributor'],
        personaProjects: {},
        projects: [],
        organizations: [],
        isRootWriter: false,
        isLFStaff: false,
        isAuditor,
      }),
    })
  );
}

/** See persona-navigation.spec.ts's identically-named helper for the full rationale (SSR guard cookie seeding). */
export async function setPersonaCookie(page: Page): Promise<void> {
  const state: PersistedPersonaState = { primary: 'contributor' as PersonaType, all: ['contributor'] as PersonaType[] };
  await page
    .context()
    .addCookies([{ name: PERSONA_COOKIE_KEY, value: encodeURIComponent(JSON.stringify(state)), domain: e2eCookieHost(), path: '/', sameSite: 'Lax' }]);
}

/** One mocked foundation in the foundation lens — enough for the sidebar to resolve on `/foundation/*` pages. */
export async function stubNavLensItems(page: Page): Promise<void> {
  await page.route('**/api/nav/lens-items*', (route) => {
    const requestedLens = new URL(route.request().url()).searchParams.get('lens') ?? 'foundation';
    const items = requestedLens === 'foundation' ? [MOCK_FOUNDATION_ITEM] : [];
    return route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ items, next_page_token: null, upstream_failed: false, lens: requestedLens }),
    });
  });
}

/**
 * `projectQueryParamGuard` resolves the `?project=<foundation>` slug via `GET /api/projects/:slug`
 * on every hard load of a `foundation/*` route carrying the param — without this stub the fake
 * foundation slug 404s against the real backend and the guard bounces to not-found before the page
 * ever renders (LFXV2-3386).
 */
export async function stubFoundationProject(page: Page): Promise<void> {
  await page.route(`**/api/projects/${FOUNDATION_SLUG}`, (route) => {
    if (route.request().method() !== 'GET') return route.fallback();
    return route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify(buildBaseProject(FOUNDATION_SLUG, { name: 'Test Foundation', stage: 'Active' })),
    });
  });
}

/**
 * The Pipeline is The Linux Foundation's (#7028): any other selected foundation is sent to the overview, so the queue suites seed
 * TLF as the one foundation and its project record. Pair with `gotoFormationsQueue`, which names it in `?project=`.
 */
export async function stubTlfLens(page: Page): Promise<void> {
  const tlf: LensItem = { uid: 'f0000000-0000-0000-0000-0000000000aa', slug: 'tlf', name: 'The Linux Foundation', logoUrl: null, isFoundation: true };
  await page.route('**/api/nav/lens-items*', (route) => {
    const requestedLens = new URL(route.request().url()).searchParams.get('lens') ?? 'foundation';
    return route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ items: requestedLens === 'foundation' ? [tlf] : [], next_page_token: null, upstream_failed: false, lens: requestedLens }),
    });
  });
  await page.route('**/api/projects/tlf', (route) => {
    if (route.request().method() !== 'GET') return route.fallback();
    return route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify(buildBaseProject('tlf', { name: tlf.name, stage: 'Active' })),
    });
  });
}

export async function gotoFormationsQueue(page: Page): Promise<void> {
  await page.goto('/', { waitUntil: 'domcontentloaded' });
  skipWhenAuthMissing(page);
  await page.goto('/foundation/formations?project=tlf', { waitUntil: 'domcontentloaded' });
  skipWhenAuthMissing(page);
}

/** Navigates straight to the queue's per-formation drill-down (LFXV2-3386) with `?project=` naming the foundation. */
export async function gotoFormationDetail(page: Page, slug: string): Promise<void> {
  await page.goto('/', { waitUntil: 'domcontentloaded' });
  skipWhenAuthMissing(page);
  await page.goto(`/foundation/formations/${slug}?project=${FOUNDATION_SLUG}`, { waitUntil: 'domcontentloaded' });
  skipWhenAuthMissing(page);
}

export function skipWhenAuthMissing(page: Page): void {
  try {
    const { hostname } = new URL(page.url());
    if (hostname === 'auth0.com' || hostname.endsWith('.auth0.com')) {
      test.skip(true, 'TEST_USERNAME / TEST_PASSWORD not configured — see global-setup.ts');
    }
  } catch {
    // Malformed URL — let the test run and surface a useful failure.
  }
}

/** Pins `formation-enabled` on/off for this page, before the app's own flag-provider bootstrap runs — see `FEATURE_FLAG_OVERRIDE_STORAGE_KEY`. */
export async function stubFormationFlag(page: Page, enabled = true): Promise<void> {
  await page.addInitScript(([key, value]) => window.localStorage.setItem(key as string, value as string), [
    FEATURE_FLAG_OVERRIDE_STORAGE_KEY,
    JSON.stringify({ [FORMATION_ENABLED_FLAG]: enabled }),
  ] as const);
}

export function buildBaseProject(slug: string, overrides: Partial<Project> = {}): Project {
  return {
    uid: `e2e-${slug}-uid`,
    slug,
    name: 'Cascade Data Alliance',
    description: 'A working-group used to exercise the Formation checklist in e2e tests.',
    public: true,
    parent_uid: '',
    stage: 'Formation - Engaged',
    category: 'foundation',
    funding_model: ['member-funded'],
    charter_url: '',
    legal_entity_type: '',
    legal_entity_name: '',
    legal_parent_uid: '',
    autojoin_enabled: false,
    formation_date: '',
    logo_url: '',
    repository_url: '',
    website_url: '',
    created_at: '2026-01-01T00:00:00Z',
    updated_at: '2026-01-01T00:00:00Z',
    mailing_list_count: 0,
    writer: false,
    ...overrides,
  };
}

/** The expected-launch date the mocked formation summary serves. */
export const FORMATION_ANNOUNCEMENT_DATE = MOCK_FORMATION_ANNOUNCEMENT_DATE;
/** `FORMATION_ANNOUNCEMENT_DATE` as `formatAnnouncementDateLabel` renders it on the card. */
export const FORMATION_ANNOUNCEMENT_DATE_LABEL = 'Oct 25, 2026';

/**
 * Mocks everything the formation page (`/foundation/formations/:slug`) reads. The page reads the project record only — there is no
 * checklist read (#7028) — plus the pipeline summary (expected launch, Formation Lead) and the people card.
 */
export async function mockFormationPageApis(
  page: Page,
  opts: {
    project: Project;
    /** The sidebar people card's read (#2724); defaults to the three-person fixture. */
    people?: FormationPeopleResponse;
    /** The pipeline summary read; a non-200 status models the caller outside the formation team (refused) or an unreadable project. */
    summaryStatus?: number;
    /** What `GET /api/project-applications/access` answers; the stage/legal-entity edit needs `is_formation_team` and a writer project. Defaults to the formation team. */
    access?: { is_formation_team: boolean; is_lf_staff: boolean };
  }
): Promise<void> {
  await page.route(`**/api/projects/${opts.project.slug}`, (route) => {
    if (route.request().method() !== 'GET') return route.fallback();
    return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(opts.project) });
  });

  // The per-project formation page's header read (expected launch + Formation Lead), by project uid.
  await page.route('**/api/formations/pipeline/*/summary', (route) => {
    const status = opts.summaryStatus ?? 200;
    if (status !== 200) return route.fulfill({ status, contentType: 'application/json', body: '{}' });
    return route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        uid: opts.project.uid,
        slug: opts.project.slug,
        stage: 'engaged',
        announcement_date: FORMATION_ANNOUNCEMENT_DATE,
        formation_lead_name: 'Pat Lead',
      }),
    });
  });

  const access = opts.access ?? { is_formation_team: true, is_lf_staff: false };
  await page.route('**/api/project-applications/access*', (route) =>
    route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(access) })
  );

  // A writer project also reads its settings (the people card's Invite flow); unmocked, the fake uid would 404.
  await page.route('**/api/projects/*/permissions', (route) => {
    if (route.request().method() !== 'GET') return route.fallback();
    return route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        uid: opts.project.uid,
        announcement_date: FORMATION_ANNOUNCEMENT_DATE,
        writers: [],
        auditors: [],
        executive_director: null,
        program_manager: null,
        opportunity_owner: null,
        created_at: '2026-01-01T00:00:00Z',
        updated_at: '2026-01-01T00:00:00Z',
      }),
    });
  });

  // Other project-page widgets this page also renders — stub to empty so they don't block load.
  await page.route('**/api/user/pending-actions*', (route) => route.fulfill({ status: 200, contentType: 'application/json', body: '[]' }));

  // The sidebar people card's own read (#2724).
  await FormationApiMockHelper.setupFormationPeopleMock(page, opts.people);
}

/**
 * Opens the formation page (`/foundation/formations/:slug`) as an auditor of the foundation: the flag, persona, lens items and the
 * foundation project are stubbed first so the route's auditor guard and `?project=` seeding pass.
 */
export async function gotoFormationPageAsAuditor(page: Page, slug: string): Promise<void> {
  await stubFormationFlag(page, true);
  await stubPersona(page, true);
  await setPersonaCookie(page);
  await stubNavLensItems(page);
  await stubFoundationProject(page);
  await gotoFormationDetail(page, slug);
}

export async function gotoProjectOverview(page: Page, slug: string): Promise<void> {
  await page.goto('/', { waitUntil: 'domcontentloaded' });
  skipWhenAuthMissing(page);
  await page.goto(`/project/overview?project=${slug}`, { waitUntil: 'domcontentloaded' });
  skipWhenAuthMissing(page);
}

/** One My Formations row as `GET /api/user/formations` serves it — synthetic, keyed off the formation fixture project. */
export function buildMyFormationRow(overrides: Partial<MyFormationRow> = {}): MyFormationRow {
  return {
    uid: `e2e-${FORMATION_PROJECT_SLUG}-uid`,
    slug: FORMATION_PROJECT_SLUG,
    name: 'Cascade Data Alliance',
    stage: 'engaged',
    announcement_date: MOCK_FORMATION_ANNOUNCEMENT_DATE,
    next_meeting_start: '2026-10-01T15:00:00Z',
    ...overrides,
  };
}

/**
 * Four rows served in deliberately wrong order for the page's soonest-launch-first sort: the fixture project (soonest launch, next
 * meeting set), a Draft one with a later launch and no meeting, and two with no launch date (ordered by name), one of them On hold.
 */
export const MY_FORMATIONS_ROWS: MyFormationRow[] = [
  buildMyFormationRow({
    uid: 'e2e-orbit-ledger-uid',
    slug: 'orbit-ledger',
    name: 'Orbit Ledger',
    stage: 'on_hold',
    announcement_date: null,
    next_meeting_start: null,
  }),
  buildMyFormationRow({
    uid: 'e2e-tidewater-registry-uid',
    slug: 'tidewater-registry',
    name: 'Tidewater Registry',
    stage: 'prospect',
    announcement_date: '2027-01-15',
    next_meeting_start: null,
  }),
  buildMyFormationRow({
    uid: 'e2e-harbor-mesh-uid',
    slug: 'harbor-mesh',
    name: 'Harbor Mesh',
    stage: 'exploratory',
    announcement_date: null,
    next_meeting_start: '2026-11-12T10:00:00Z',
  }),
  buildMyFormationRow(),
];

/** One stubbed `GET /api/user/formations` response; a non-200 `status` needs no `body`. */
export interface MyFormationsStubResponse {
  status: number;
  body?: MyFormationsResponse;
}

export interface MyFormationsGotoOptions {
  flagEnabled?: boolean;
  /**
   * Responses for successive `GET /api/user/formations` calls; the last one repeats, so the list must hold at least one. A non-200
   * status exercises the page's error state (the service maps it to `state: 'unavailable'`).
   */
  responses?: [MyFormationsStubResponse, ...MyFormationsStubResponse[]];
  /** The caller's formation-team / LF-staff answer (`GET /api/project-applications/access`); defaults to neither. */
  access?: { is_formation_team: boolean; is_lf_staff: boolean };
}

/**
 * Lands on the Me-lens My Formations page with `GET /api/user/formations` stubbed and the other Me-lens reads the layout makes
 * stubbed empty. Shared by the content spec and its structural `-robust` twin.
 */
export async function gotoMyFormations(page: Page, options: MyFormationsGotoOptions = {}): Promise<void> {
  const flagEnabled = options.flagEnabled ?? true;
  const responses = options.responses ?? [{ status: 200, body: { formations: MY_FORMATIONS_ROWS, state: 'complete' } }];
  const access = options.access ?? { is_formation_team: false, is_lf_staff: false };
  let call = 0;

  await page.context().addCookies([{ name: LENS_COOKIE_KEY, value: 'me', domain: e2eCookieHost(), path: '/' }]);
  await stubFormationFlag(page, flagEnabled);
  await page.route('**/api/user/personas*', (route) =>
    route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ personas: ['contributor'], personaProjects: {}, projects: [], organizations: [], isRootWriter: false }),
    })
  );
  await page.route('**/api/user/meetings*', (route) => route.fulfill({ status: 200, contentType: 'application/json', body: '[]' }));
  await page.route('**/api/user/past-meetings*', (route) => route.fulfill({ status: 200, contentType: 'application/json', body: '[]' }));
  await page.route('**/api/project-applications/access*', (route) =>
    route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(access) })
  );
  await page.route('**/api/user/formations*', (route) => {
    const response = responses[Math.min(call, responses.length - 1)];
    call += 1;
    return route.fulfill({ status: response.status, contentType: 'application/json', body: JSON.stringify(response.body ?? { error: 'unavailable' }) });
  });

  await page.goto('/formations', { waitUntil: 'domcontentloaded' });
  skipWhenAuthMissing(page);
}

/** Navigates to the retired formation checklist path, which now redirects to the project overview (#7028). */
export async function gotoRetiredProjectFormation(page: Page, slug: string): Promise<void> {
  await page.goto('/', { waitUntil: 'domcontentloaded' });
  skipWhenAuthMissing(page);
  await page.goto(`/project/formation?project=${slug}`, { waitUntil: 'domcontentloaded' });
  skipWhenAuthMissing(page);
}

/**
 * The given projects in the **Project** lens so the selector resolves on `/project/*` pages (and can
 * switch between them) — the project-lens counterpart of `stubNavLensItems`. Also stubs the sfid
 * lookup `ProjectContextService` fires for the selected context. Shared by the formation-sidebar
 * spec pair (#2754).
 */
export async function stubProjectLensItems(page: Page, ...projects: Pick<Project, 'uid' | 'slug' | 'name'>[]): Promise<void> {
  const lensItems: LensItem[] = projects.map((project) => ({
    uid: project.uid,
    slug: project.slug,
    name: project.name,
    logoUrl: null,
    isFoundation: false,
    formationSubStage: null,
  }));
  await page.route('**/api/nav/lens-items*', (route) => {
    const requestedLens = new URL(route.request().url()).searchParams.get('lens') ?? 'project';
    const items = requestedLens === 'project' ? lensItems : [];
    return route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ items, next_page_token: null, upstream_failed: false, lens: requestedLens }),
    });
  });
  await page.route('**/api/projects/*/sfid*', (route) => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ sfid: null }) }));
}

/** The sidebar renders its items only once the lens has loaded (loading skeleton gone). */
export async function waitForSidebar(page: Page, timeout = 20_000): Promise<void> {
  await expect(page.getByTestId('sidebar')).toBeVisible({ timeout });
  await expect(page.getByTestId('sidebar-menu-loading')).toHaveCount(0, { timeout });
}
