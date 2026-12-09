// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { firstValueFrom } from 'rxjs';
import { ORG_ROLE_GRANTS_LOOKUP_TIMEOUT_MS } from '@lfx-one/shared/constants';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { OrgRoleGrantsService } from './org-role-grants.service';

const UID = '0014100000TdzA7AAJ';
const URL = `/api/orgs/${UID}/lens/read-check`;

// #2961 — only the read gate's own refusal may render contractor-no-grant. Anything else (the gate
// could not verify, a network failure) is an outage, and must never tell a contractor they lack a grant.
describe('OrgRoleGrantsService.readCheck', () => {
  let service: OrgRoleGrantsService;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    service = TestBed.inject(OrgRoleGrantsService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it('answers admitted when the gate lets the request through', async () => {
    const answer = firstValueFrom(service.readCheck(UID));
    http.expectOne(URL).flush(null, { status: 204, statusText: 'No Content' });

    expect(await answer).toBe(true);
  });

  it('answers refused only for the gate\u2019s 403 FORBIDDEN', async () => {
    const answer = firstValueFrom(service.readCheck(UID));
    http.expectOne(URL).flush({ code: 'FORBIDDEN', message: 'no access' }, { status: 403, statusText: 'Forbidden' });

    expect(await answer).toBe(false);
  });

  it('does not treat an unverifiable check or a bare 403 as a refusal', async () => {
    const unverifiable = firstValueFrom(service.readCheck(UID));
    http.expectOne(URL).flush({ code: 'ROLE_GRANTS_UNAVAILABLE' }, { status: 503, statusText: 'Service Unavailable' });
    expect(await unverifiable).toBe(true);

    const bare = firstValueFrom(service.readCheck(UID));
    http.expectOne(URL).flush('Forbidden', { status: 403, statusText: 'Forbidden' });
    expect(await bare).toBe(true);
  });
});

// #3136 — the inverse posture of readCheck: the edit answer only shows or hides controls, so anything but
// an explicit `canEdit: true` (including an unverifiable check) must hide them.
describe('OrgRoleGrantsService.editCheck', () => {
  const EDIT_URL = `/api/orgs/${UID}/lens/edit-check`;
  let service: OrgRoleGrantsService;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    service = TestBed.inject(OrgRoleGrantsService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it('answers the server decision', async () => {
    const yes = firstValueFrom(service.editCheck(UID));
    http.expectOne(EDIT_URL).flush({ canEdit: true });
    expect(await yes).toBe(true);

    const no = firstValueFrom(service.editCheck(UID));
    http.expectOne(EDIT_URL).flush({ canEdit: false });
    expect(await no).toBe(false);
  });

  it('fails closed on any error, unlike the read check', async () => {
    const refused = firstValueFrom(service.editCheck(UID));
    http.expectOne(EDIT_URL).flush({ code: 'FORBIDDEN' }, { status: 403, statusText: 'Forbidden' });
    expect(await refused).toBe(false);

    const unavailable = firstValueFrom(service.editCheck(UID));
    http.expectOne(EDIT_URL).flush({ code: 'ROLE_GRANTS_UNAVAILABLE' }, { status: 503, statusText: 'Service Unavailable' });
    expect(await unavailable).toBe(false);
  });
});

// M3 — the CLA-only org set is carried as the server sent it; absent (an older server) and a transport failure both mean none.
describe('OrgRoleGrantsService.claManagerOrgSet', () => {
  let service: OrgRoleGrantsService;
  let http: HttpTestingController;
  const grants = { writers: [], auditors: [], isStaff: false };

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    service = TestBed.inject(OrgRoleGrantsService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it('carries the claManagerOrgs the server returned', async () => {
    const done = firstValueFrom(service.refresh());
    http.expectOne('/api/orgs/me/role-grants').flush({ ...grants, claManagerOrgs: [UID] });
    await done;

    expect([...service.claManagerOrgSet()]).toEqual([UID]);
  });

  it('is empty when the server omits the field', async () => {
    const done = firstValueFrom(service.refresh());
    http.expectOne('/api/orgs/me/role-grants').flush(grants);
    await done;

    expect(service.claManagerOrgSet().size).toBe(0);
  });

  it('carries a failed CLA-manager lookup, and clears it on the next answer', async () => {
    const failed = firstValueFrom(service.refresh());
    http.expectOne('/api/orgs/me/role-grants').flush({ ...grants, claManagerOrgs: [], claManagerLookup: 'failed' });
    await failed;
    expect(service.claManagerLookupFailed()).toBe(true);

    const ok = firstValueFrom(service.refresh());
    http.expectOne('/api/orgs/me/role-grants').flush({ ...grants, claManagerOrgs: [UID], claManagerLookup: 'ok' });
    await ok;
    expect(service.claManagerLookupFailed()).toBe(false);
  });

  it('is cleared on a transport failure', async () => {
    const first = firstValueFrom(service.refresh());
    http.expectOne('/api/orgs/me/role-grants').flush({ ...grants, claManagerOrgs: [UID] });
    await first;

    const second = firstValueFrom(service.refresh());
    http.expectOne('/api/orgs/me/role-grants').error(new ProgressEvent('error'));
    await second;

    expect(service.claManagerOrgSet().size).toBe(0);
  });
});

// #4225 — `affiliatedToMember` only goes true on a completed verdict naming a member employer. Every
// other answer, and a transport failure, must clear a previously true value, or a caller would keep
// the `affiliated-no-grant` copy after the server stopped asserting it.
describe('OrgRoleGrantsService.affiliatedToMember', () => {
  let service: OrgRoleGrantsService;
  let http: HttpTestingController;
  const grants = { writers: [], auditors: [], isStaff: false };
  const member = { hasEmployer: true, employerIsMember: true, lookup: 'ok' };

  /** Answers one `refresh()` with `body` and waits for the signals to settle. */
  async function answer(body: Record<string, unknown>): Promise<void> {
    const done = firstValueFrom(service.refresh());
    http.expectOne('/api/orgs/me/role-grants').flush(body);
    await done;
  }

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    service = TestBed.inject(OrgRoleGrantsService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it('is true for a completed verdict naming a member employer', async () => {
    await answer({ ...grants, affiliation: member });

    expect(service.affiliatedToMember()).toBe(true);
  });

  // Two callers refresh independently — the shared Retry and #4314's work-history invalidation — so
  // an older response can land last. It must not reinstate the verdict the newer one just replaced.
  it('ignores a superseded response that lands after a newer one', async () => {
    const stale = firstValueFrom(service.refresh(true));
    const fresh = firstValueFrom(service.refresh(true));
    const [staleRequest, freshRequest] = http.match((request) => request.url === '/api/orgs/me/role-grants');

    // The newer request answers first with the post-edit verdict...
    freshRequest.flush({ ...grants, affiliation: { hasEmployer: true, employerIsMember: false, lookup: 'ok' } });
    await fresh;
    expect(service.affiliatedToMember()).toBe(false);

    // ...then the older one lands carrying the member verdict it was started before the edit.
    staleRequest.flush({ ...grants, affiliation: member });
    await stale;

    expect(service.affiliatedToMember()).toBe(false);
  });

  // A superseded failure must not report an outage over a newer good answer either.
  it('ignores a superseded failure that lands after a newer success', async () => {
    const stale = firstValueFrom(service.refresh(true));
    const fresh = firstValueFrom(service.refresh(true));
    const [staleRequest, freshRequest] = http.match((request) => request.url === '/api/orgs/me/role-grants');

    freshRequest.flush({ ...grants, affiliation: member });
    await fresh;

    staleRequest.error(new ProgressEvent('error'));
    await stale;

    expect(service.affiliatedToMember()).toBe(true);
    expect(service.lookupOutcome()).not.toBe('failed');
  });

  it('is false when the server omits the field, as an older BFF does', async () => {
    await answer(grants);

    expect(service.affiliatedToMember()).toBe(false);
  });

  it.each([
    ['a failed lookup', { hasEmployer: true, employerIsMember: true, lookup: 'failed' }],
    ['a non-member employer', { hasEmployer: true, employerIsMember: false, lookup: 'ok' }],
    ['no employer at all', { hasEmployer: false, employerIsMember: false, lookup: 'ok' }],
  ])('clears a previously true value on %s', async (_label, affiliation) => {
    await answer({ ...grants, affiliation: member });
    expect(service.affiliatedToMember()).toBe(true);

    await answer({ ...grants, affiliation });

    expect(service.affiliatedToMember()).toBe(false);
  });

  it('clears a previously true value when a later answer omits the field', async () => {
    await answer({ ...grants, affiliation: member });
    expect(service.affiliatedToMember()).toBe(true);

    await answer(grants);

    expect(service.affiliatedToMember()).toBe(false);
  });

  it('is cleared on a transport failure', async () => {
    await answer({ ...grants, affiliation: member });
    expect(service.affiliatedToMember()).toBe(true);

    const second = firstValueFrom(service.refresh());
    http.expectOne('/api/orgs/me/role-grants').error(new ProgressEvent('error'));
    await second;

    expect(service.affiliatedToMember()).toBe(false);
  });
});

describe('OrgRoleGrantsService addressed full access', () => {
  let service: OrgRoleGrantsService;
  let http: HttpTestingController;
  const grants = { writers: [], auditors: [], isStaff: false };

  async function answer(body: Record<string, unknown>): Promise<void> {
    const done = firstValueFrom(service.refresh());
    http.expectOne('/api/orgs/me/role-grants').flush(body);
    await done;
  }

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    service = TestBed.inject(OrgRoleGrantsService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it('clears an addressed full-access note when role-grants names that company employee-only (#5845)', async () => {
    service.noteFullAccessAddressed(UID, true);
    expect(service.fullAccessOrgUids().has(UID)).toBe(true);

    await answer({ ...grants, employeeView: { orgUid: UID } });

    expect(service.fullAccessOrgUids().has(UID)).toBe(false);
  });

  it('reports a failed employee-view lookup, and clears it on the next answer', async () => {
    await answer({ ...grants, employeeViewLookup: 'failed' });
    expect(service.employeeViewLookupFailed()).toBe(true);

    await answer({ ...grants });
    expect(service.employeeViewLookupFailed()).toBe(false);
  });

  it('keeps the note when the optional employee-view field is simply absent', async () => {
    service.noteFullAccessAddressed(UID, true);

    await answer(grants);

    expect(service.fullAccessOrgUids().has(UID)).toBe(true);
  });

  it('clears both full-access sources when a selector or resolver answer later marks the company employee-only (#5845)', async () => {
    await answer({ ...grants, fullAccessOrgUid: UID });
    service.noteFullAccessAddressed(UID, true);
    expect(service.fullAccessOrgUids().has(UID)).toBe(true);

    service.noteEmployeeViewAddressed(UID, true);

    expect(service.fullAccessOrgUids().has(UID)).toBe(false);
    expect(service.employeeViewOrgUids().has(UID)).toBe(true);
  });

  it('keeps one current employee company: a positive answer for B replaces an addressed A, and the role-grants answer drops other notes', async () => {
    const OTHER = '0014100000OtherAAAA';
    service.noteEmployeeViewAddressed(UID, true);
    service.noteEmployeeViewAddressed(OTHER, true);
    expect(service.employeeViewOrgUids().has(UID)).toBe(false);
    expect(service.employeeViewOrgUids().has(OTHER)).toBe(true);

    await answer({ ...grants, employeeView: { orgUid: UID } });
    expect(service.employeeViewOrgUids().has(OTHER)).toBe(false);
    expect(service.employeeViewOrgUids().has(UID)).toBe(true);
  });

  it('drops the role-grants employee company when a fresh answer names another one (role-grants A, then addressed B)', async () => {
    const OTHER = '0014100000OtherAAAA';
    await answer({ ...grants, employeeView: { orgUid: UID } });
    expect(service.employeeViewOrgUids().has(UID)).toBe(true);

    service.noteEmployeeViewAddressed(OTHER, true);

    expect(service.employeeViewOrgUids().has(UID)).toBe(false);
    expect(service.employeeViewOrgUids().has(OTHER)).toBe(true);
  });

  it('clears every reduced-mode source for a company a later answer says is CLA-only, and leaves other companies alone', async () => {
    const OTHER = '0014100000OtherAAAA';
    await answer({ ...grants, employeeView: { orgUid: UID }, fullAccessOrgUid: OTHER });
    service.noteEmployeeViewAddressed(UID, true);
    service.noteFullAccessAddressed(UID, true);
    expect(service.employeeViewOrgUids().has(UID)).toBe(true);
    expect(service.fullAccessOrgUids().has(UID)).toBe(true);

    service.clearReducedModes(UID);

    expect(service.employeeViewOrgUid()).toBeNull();
    expect(service.employeeViewOrgUids().has(UID)).toBe(false);
    expect(service.fullAccessOrgUids().has(UID)).toBe(false);
    expect(service.fullAccessOrgUids().has(OTHER)).toBe(true);
  });
});

// Copilot (PR #4319): this response gates the Org Lens bootstrap, and the cache-bypassed re-ask after
// a work-history edit also holds the page through `memberVerdictRefreshing`. A request that stalls
// rather than fails would leave the caller on a skeleton with no Retry in reach, since every control
// that could recover it sits inside a state the skeleton is covering.
describe('OrgRoleGrantsService.refresh deadline', () => {
  let service: OrgRoleGrantsService;
  let http: HttpTestingController;

  beforeEach(() => {
    vi.useFakeTimers();
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    service = TestBed.inject(OrgRoleGrantsService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    // The expired request is unsubscribed, so Angular cancels it rather than leaving it outstanding.
    http.verify({ ignoreCancelled: true });
    vi.useRealTimers();
  });

  it('reports a stalled request as a failed lookup rather than hanging', async () => {
    const done = firstValueFrom(service.refresh(true));
    // `refresh(true)` carries `?refresh=1`, so match on the path rather than the full URL.
    http.expectOne((request) => request.url === '/api/orgs/me/role-grants');

    await vi.advanceTimersByTimeAsync(ORG_ROLE_GRANTS_LOOKUP_TIMEOUT_MS + 1);
    await done;

    expect(service.lookupOutcome()).toBe('failed');
    // `loaded` with a failed outcome is what rule 2 renders as `could-not-load` and its Retry; the
    // page must leave its skeleton, and must not read the empty sets as "holds nothing".
    expect(service.loaded()).toBe(true);
    expect(service.loading()).toBe(false);
    expect(service.affiliatedToMember()).toBe(false);
  });

  it('does not expire a response that lands inside the budget', async () => {
    const done = firstValueFrom(service.refresh(true));
    await vi.advanceTimersByTimeAsync(ORG_ROLE_GRANTS_LOOKUP_TIMEOUT_MS - 1);

    // Advancing the clock also lets the service's own hydration load fire, so answer every open
    // request rather than assuming this test's is the only one.
    for (const request of http.match((candidate) => candidate.url === '/api/orgs/me/role-grants')) {
      request.flush({ writers: [], auditors: [], isStaff: false });
    }
    await done;

    expect(service.lookupOutcome()).toBe('ok');
  });
});
