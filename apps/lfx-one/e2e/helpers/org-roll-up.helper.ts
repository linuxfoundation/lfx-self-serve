// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { expect, Page, test } from '@playwright/test';

import {
  ROLL_UP_COMPANIES,
  rollUpContributions,
  rollUpEventFoundations,
  rollUpEvents,
  rollUpEventsSummary,
  rollUpFoundationsAndProjects,
  rollUpMemberships,
  rollUpPeople,
  rollUpProjects,
  rollUpTrainingFilterOptions,
  rollUpTrainingGroups,
  rollUpTrainingStats,
} from '../fixtures/mock-data/org-roll-up.mock';
import {
  SYNTHETIC_ORG_ACCOUNT_ID,
  SYNTHETIC_ORG_DOMAIN,
  SYNTHETIC_ORG_LEGAL_NAME,
  SYNTHETIC_ORG_NAME,
  SYNTHETIC_ORG_SLUG,
  SYNTHETIC_SECOND_ORG_ACCOUNT_ID,
  SYNTHETIC_SECOND_ORG_DOMAIN,
  SYNTHETIC_SECOND_ORG_LEGAL_NAME,
} from '../fixtures/mock-data/synthetic-org.mock';

export const FAMILY_ROOT_UID = SYNTHETIC_ORG_ACCOUNT_ID;
export const FAMILY_SUB_UID = SYNTHETIC_SECOND_ORG_ACCOUNT_ID;
export const SOLO_UID = '0014100000RucCCCCC';
export const FAMILY_NAME = SYNTHETIC_ORG_NAME;
export const FAMILY_ROLL_UP_NAME = `All ${FAMILY_NAME} Companies`;
export const FAMILY_ROOT_NAME = SYNTHETIC_ORG_LEGAL_NAME;
export const FAMILY_SUB_NAME = SYNTHETIC_SECOND_ORG_LEGAL_NAME;
export const SOLO_NAME = 'RollUp Solo Corp';
export const SOLO_SLUG = 'rollup-solo-corp';
export const FAMILY_SEGMENT = `family-${FAMILY_ROOT_UID}`;
export const APP_HOME = '/company';

const ORGS = [
  { uid: FAMILY_ROOT_UID, name: FAMILY_ROOT_NAME, slug: SYNTHETIC_ORG_SLUG, primaryDomain: SYNTHETIC_ORG_DOMAIN },
  { uid: FAMILY_SUB_UID, name: FAMILY_SUB_NAME, slug: 'beta-coastal', primaryDomain: SYNTHETIC_SECOND_ORG_DOMAIN },
  { uid: SOLO_UID, name: SOLO_NAME, slug: SOLO_SLUG, primaryDomain: 'solo.example' },
];

export const ROLL_UP_TABLE_PAGES = [
  { path: 'memberships', companyHeader: 'memberships-active-company-header', errorStates: ['memberships-error-state'] },
  { path: 'projects', companyHeader: 'org-projects-company-header', errorStates: ['org-projects-table-error'] },
  {
    path: 'people',
    companyHeader: 'org-people-all-employees-company-header',
    errorStates: ['org-people-all-employees-error', 'org-people-all-employees-former-error'],
  },
  { path: 'contributions', companyHeader: 'org-contributions-company-header', errorStates: ['org-contributions-error', 'org-contributions-kpis-error'] },
  { path: 'events', companyHeader: 'org-events-company-header', errorStates: ['org-events-load-error', 'org-events-stat-error'] },
  { path: 'training', companyHeader: 'org-training-groups-company-header', errorStates: ['org-training-stats-error', 'org-training-groups-error'] },
] as const;

export const SINGLE_COMPANY_PAGES = [
  { path: 'meetings', label: 'Meetings' },
  { path: 'groups', label: 'Groups' },
  { path: 'roi', label: 'ROI Metrics' },
  { path: 'easycla', label: 'EasyCLA' },
  { path: 'crowdfunding', label: 'Crowdfunding' },
  { path: 'profile', label: 'Company Profile' },
] as const;

export interface SegmentCall {
  kind: 'track' | 'page';
  name: string;
  properties?: Record<string, unknown>;
}

const json = (body: unknown) => ({ status: 200, contentType: 'application/json', body: JSON.stringify(body) });
const notFound = { status: 404, contentType: 'application/json', body: JSON.stringify({ error: 'Company not found' }) };
const unavailable = { status: 503, contentType: 'application/json', body: JSON.stringify({ error: 'Service unavailable', code: 'SERVICE_UNAVAILABLE' }) };

export async function stubRollUpBff(page: Page, options: { familySize: 1 | 2 }): Promise<void> {
  const fixtureKeys = [FAMILY_SEGMENT, ...ORGS.map((org) => org.uid)];
  await page.route(
    (url) => url.pathname.startsWith('/api/') && fixtureKeys.some((key) => url.href.includes(key)),
    (route) => route.fulfill(unavailable)
  );

  const lensReads = new Map<string, () => unknown>([
    [`/api/orgs/${FAMILY_SEGMENT}/lens/memberships/active`, () => rollUpMemberships(FAMILY_SEGMENT)],
    [`/api/orgs/${FAMILY_SEGMENT}/lens/projects`, rollUpProjects],
    [`/api/orgs/${FAMILY_SEGMENT}/lens/people/all`, () => rollUpPeople(FAMILY_SEGMENT, true)],
    [`/api/orgs/${FAMILY_SEGMENT}/lens/people/former`, () => rollUpPeople(FAMILY_SEGMENT, false)],
    [`/api/orgs/${FAMILY_SEGMENT}/lens/contributions`, () => rollUpContributions(FAMILY_SEGMENT)],
    [`/api/orgs/${FAMILY_SEGMENT}/lens/events`, rollUpEvents],
    [`/api/orgs/${FAMILY_SEGMENT}/lens/events/summary`, rollUpEventsSummary],
    [`/api/orgs/${FAMILY_SEGMENT}/lens/events/foundations`, rollUpEventFoundations],
    [`/api/orgs/${FAMILY_SEGMENT}/lens/training/stats`, rollUpTrainingStats],
    [`/api/orgs/${FAMILY_SEGMENT}/lens/training/filter-options`, rollUpTrainingFilterOptions],
    [`/api/orgs/${FAMILY_SEGMENT}/lens/training/groups`, rollUpTrainingGroups],
    ...ROLL_UP_COMPANIES.map((company): [string, () => unknown] => [
      `/api/orgs/${company.accountId}/lens/foundations-and-projects`,
      () => rollUpFoundationsAndProjects(company),
    ]),
    ...ROLL_UP_COMPANIES.map((company): [string, () => unknown] => [
      `/api/orgs/${company.accountId}/lens/governance-roles`,
      () => ({ total: 0, boardMembers: 0, committeeMembers: 0 }),
    ]),
  ]);
  await page.route(
    (url) => lensReads.has(url.pathname),
    (route) => {
      const read = lensReads.get(new URL(route.request().url()).pathname);
      return read && route.request().method() === 'GET' ? route.fulfill(json(read())) : route.fallback();
    }
  );

  await page.route('**/api/orgs/me/role-grants', (route) =>
    route.fulfill(
      json({
        writers: ORGS.map((org) => org.uid),
        auditors: [],
        cascadingWriters: [],
        cascadingAuditors: [],
        isStaff: false,
        degraded: false,
        lookupOutcome: 'ok',
        staffCheck: 'ok',
        username: 'e2e-roll-up',
        loaded_at: new Date().toISOString(),
      })
    )
  );

  await page.route('**/api/nav/org-items*', (route) =>
    route.fulfill(
      json({
        items: ORGS.map((org) => ({
          uid: org.uid,
          accountId: org.uid,
          name: org.name,
          slug: org.slug,
          logoUrl: null,
          primaryDomain: org.primaryDomain,
          isMember: true,
          parentName: null,
        })),
        next_page_token: null,
        upstream_failed: false,
        total: ORGS.length,
      })
    )
  );

  const setOrg = (org: (typeof ORGS)[number]) => ({ uid: org.uid, accountId: org.uid, name: org.name, logoUrl: null });
  const [root, sub, solo] = ORGS;
  const families =
    options.familySize === 2
      ? [
          { rootUid: root.uid, rootName: FAMILY_NAME, rootLogoUrl: null, orgs: [setOrg(root), setOrg(sub)] },
          { rootUid: solo.uid, rootName: solo.name, rootLogoUrl: null, orgs: [setOrg(solo)] },
        ]
      : ORGS.map((org) => ({ rootUid: org.uid, rootName: org.name, rootLogoUrl: null, orgs: [setOrg(org)] }));
  await page.route('**/api/orgs/me/roll-up-set*', (route) => route.fulfill(json({ families, degraded: false, lookupOutcome: 'ok' })));

  await page.route('**/api/orgs/resolve/*', (route) => {
    const segment = decodeURIComponent(new URL(route.request().url()).pathname.split('/').pop() ?? '');
    const hit = ORGS.find((org) => org.slug === segment || org.uid === segment);
    return route.fulfill(hit ? json({ uid: hit.uid, slug: hit.slug, name: hit.name }) : notFound);
  });
  await page.route('**/api/orgs/uid/*', (route) => {
    if (route.request().method() !== 'GET') return route.fallback();
    const uid = decodeURIComponent(new URL(route.request().url()).pathname.split('/').pop() ?? '');
    const hit = ORGS.find((org) => org.uid === uid);
    return route.fulfill(
      hit ? json({ uid: hit.uid, accountId: hit.uid, name: hit.name, slug: hit.slug, parentUid: null, isMember: true, logoUrl: null }) : notFound
    );
  });
}

export async function recordSegment(page: Page): Promise<void> {
  await page.route('**/lfx-segment-analytics.min.js*', (route) =>
    route.fulfill({
      status: 200,
      contentType: 'application/javascript',
      body: `(() => {
        const calls = (window.__e2eSegmentCalls = window.__e2eSegmentCalls || []);
        const instance = {
          initWithEventSanitizer: async () => {
            calls.push({ kind: 'page', name: 'initial' });
          },
          track: (name, properties) => calls.push({ kind: 'track', name, properties }),
          page: (name, properties) => calls.push({ kind: 'page', name, properties }),
          identifyAuth0User: () => {},
        };
        window.LfxAnalytics = { LfxSegmentsAnalytics: { getInstance: () => instance } };
      })();`,
    })
  );
}

export async function segmentCalls(page: Page): Promise<SegmentCall[]> {
  return page.evaluate(() => (window as Window & { __e2eSegmentCalls?: SegmentCall[] }).__e2eSegmentCalls ?? []);
}

export async function expectSegmentReady(page: Page): Promise<void> {
  await expect.poll(async () => (await segmentCalls(page)).some((call) => call.kind === 'page'), { timeout: 30_000 }).toBe(true);
}

export function skipWhenAuthMissing(page: Page): void {
  let hostname: string;
  try {
    hostname = new URL(page.url()).hostname;
  } catch {
    return;
  }
  if (hostname === 'auth0.com' || hostname.endsWith('.auth0.com')) {
    test.skip(true, 'TEST_USERNAME / TEST_PASSWORD not configured — see global-setup.ts');
  }
}

export async function openSelector(page: Page): Promise<void> {
  const trigger = page.getByTestId('org-selector');
  await expect(trigger).toBeVisible({ timeout: 30_000 });
  await trigger.click();
  await expect(page.getByTestId('org-selector-list')).toBeVisible({ timeout: 10_000 });
}

export async function openSelectorFromHome(page: Page): Promise<void> {
  await page.goto(APP_HOME, { waitUntil: 'domcontentloaded' });
  skipWhenAuthMissing(page);
  await expectSegmentReady(page);
  await openSelector(page);
}
