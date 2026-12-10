// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { expect, Page, test } from '@playwright/test';

export const FAMILY_ROOT_UID = '0014100000RuaAAAAA';
export const FAMILY_SUB_UID = '0014100000RubBBBBB';
export const SOLO_UID = '0014100000RucCCCCC';
export const FAMILY_NAME = 'RollUp Alpha';
export const FAMILY_ROLL_UP_NAME = `All ${FAMILY_NAME} Companies`;
export const FAMILY_ROOT_NAME = 'RollUp Alpha, Inc.';
export const FAMILY_SUB_NAME = 'RollUp Alpha Labs, LLC';
export const SOLO_NAME = 'RollUp Solo Corp';
export const SOLO_SLUG = 'rollup-solo-corp';
export const FAMILY_SEGMENT = `family-${FAMILY_ROOT_UID}`;

const ORGS = [
  { uid: FAMILY_ROOT_UID, name: FAMILY_ROOT_NAME, slug: 'rollup-alpha-inc', primaryDomain: 'alpha.example' },
  { uid: FAMILY_SUB_UID, name: FAMILY_SUB_NAME, slug: 'rollup-alpha-labs', primaryDomain: 'alpha-labs.example' },
  { uid: SOLO_UID, name: SOLO_NAME, slug: SOLO_SLUG, primaryDomain: 'solo.example' },
];

export const ROLL_UP_PAGES = ['overview', 'memberships', 'projects', 'people', 'contributions', 'events', 'training'] as const;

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
const notFound = { status: 404, contentType: 'application/json', body: JSON.stringify({ error: 'Organization not found', code: 'NOT_FOUND' }) };
const unavailable = { status: 503, contentType: 'application/json', body: JSON.stringify({ error: 'Service unavailable', code: 'SERVICE_UNAVAILABLE' }) };

export async function stubRollUpBff(page: Page, options: { familySize: 1 | 2 }): Promise<void> {
  const fixtureKeys = [FAMILY_SEGMENT, ...ORGS.map((org) => org.uid)];
  await page.route(
    (url) => url.pathname.startsWith('/api/') && fixtureKeys.some((key) => url.href.includes(key)),
    (route) => route.fulfill(unavailable)
  );

  await page.route('**/api/orgs/me/role-grants', (route) =>
    route.fulfill(
      json({
        writers: ORGS.map((org) => org.uid),
        auditors: [],
        cascadingWriters: [],
        cascadingAuditors: [],
        isStaff: false,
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
    if (route.request().method() !== 'GET') return route.continue();
    const uid = decodeURIComponent(new URL(route.request().url()).pathname.split('/').pop() ?? '');
    const hit = ORGS.find((org) => org.uid === uid);
    return route.fulfill(
      hit ? json({ uid: hit.uid, accountId: hit.uid, name: hit.name, slug: hit.slug, parentUid: null, isMember: true, logoUrl: null }) : notFound
    );
  });
}

export async function recordSegment(page: Page): Promise<void> {
  await page.route('**/lfx-segment-analytics.min.js', (route) =>
    route.fulfill({
      status: 200,
      contentType: 'application/javascript',
      body: `(() => {
        const calls = (window.__e2eSegmentCalls = window.__e2eSegmentCalls || []);
        const instance = {
          initWithEventSanitizer: async () => {},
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
  return page.evaluate(() => (window as unknown as { __e2eSegmentCalls?: SegmentCall[] }).__e2eSegmentCalls ?? []);
}

export async function expectSegmentReady(page: Page): Promise<void> {
  await expect.poll(async () => (await segmentCalls(page)).some((call) => call.kind === 'page'), { timeout: 30_000 }).toBe(true);
}

export function skipWhenAuthMissing(page: Page): void {
  try {
    const { hostname } = new URL(page.url());
    if (hostname === 'auth0.com' || hostname.endsWith('.auth0.com')) {
      test.skip(true, 'TEST_USERNAME / TEST_PASSWORD not configured — see global-setup.ts');
    }
  } catch {
    return;
  }
}

export async function openSelector(page: Page): Promise<void> {
  const trigger = page.getByTestId('org-selector');
  await expect(trigger).toBeVisible({ timeout: 30_000 });
  await trigger.click();
  await expect(page.getByTestId('org-selector-list')).toBeVisible({ timeout: 10_000 });
}
