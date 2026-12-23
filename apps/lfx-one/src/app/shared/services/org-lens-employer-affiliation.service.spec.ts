// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { HttpClient } from '@angular/common/http';
import { signal, WritableSignal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { ORG_AFFILIATION_LOOKUP_TIMEOUT_MS } from '@lfx-one/shared/constants';
import { OrgLensEmployerAffiliation, OrgLensLookupOutcome, OrgLensStaffCheck } from '@lfx-one/shared/interfaces';
import { Observable, Subject, throwError } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it, Mock, vi } from 'vitest';

import { AccountContextService } from './account-context.service';
import { OrgClaOnlyAccessService } from './org-cla-only-access.service';
import { OrgLensEmployerAffiliationService } from './org-lens-employer-affiliation.service';
import { OrgRoleGrantsService } from './org-role-grants.service';
import { UserService } from './user.service';

interface Harness {
  service: OrgLensEmployerAffiliationService;
  loaded: WritableSignal<boolean>;
  isStaff: WritableSignal<boolean>;
  isContractor: WritableSignal<boolean>;
  /** Spec 053 — `failed`/`partial` mean the grant sets are not an answer; the probe must stay idle. */
  lookupOutcome: WritableSignal<OrgLensLookupOutcome>;
  /** Spec 053 — `failed` settles the page on `staff-check-failed` before any employer answer is read. */
  staffCheck: WritableSignal<OrgLensStaffCheck>;
  /** M3 / #5845 — a failed CLA-manager or employee-view read leaves a grant-less caller on `could-not-load`. */
  claLookupFailed: WritableSignal<boolean>;
  hasOrgSelectorAccess: WritableSignal<boolean>;
  get: Mock<(url: string) => Observable<OrgLensEmployerAffiliation>>;
  /** The in-flight request's subject, one per call. */
  answers: Subject<OrgLensEmployerAffiliation>[];
  /** `UserService.workExperienceRevision` — bumped by a profile work-experience write. */
  workExperienceRevision: WritableSignal<number>;
  /** #4225's verdict, which rule 6 of the classifier reads before anything this service answers. */
  affiliatedToMember: WritableSignal<boolean>;
  /** `OrgRoleGrantsService.refresh`, which re-asks that verdict. */
  refreshGrants: Mock<(bypassCache?: boolean) => Observable<void>>;
  /** One subject per grants refresh, in call order, so a response can be delayed or left in flight. */
  grantRefreshes: Subject<void>[];
}

interface SetupOptions {
  /** The request fails instead of staying in flight. */
  failing?: boolean;
  staff?: boolean;
  holdsOrg?: boolean;
  /** The server already established the caller works for an LF member org (#4225). */
  memberEmployer?: boolean;
  /** False leaves the grants lookup unanswered. */
  grantsLoaded?: boolean;
  /** An LF contractor, whose page rule 5 settles before any employer answer is read. */
  contractor?: boolean;
  /** Spec 053 — the grants lookup's own outcome; anything but `ok` is an outage for a grant-less caller. */
  grantsOutcome?: OrgLensLookupOutcome;
  /** Spec 053 — the staff check could not answer. */
  staffCheckFailed?: boolean;
  /** M3 / #5845 — the CLA-manager or employee-view read could not answer. */
  claLookupFailed?: boolean;
}

function setup({
  failing = false,
  staff = false,
  holdsOrg = false,
  grantsLoaded = true,
  memberEmployer = false,
  contractor = false,
  grantsOutcome = 'ok',
  staffCheckFailed = false,
  claLookupFailed = false,
}: SetupOptions = {}): Harness {
  const loaded = signal(grantsLoaded);
  const isStaff = signal(staff);
  const isContractor = signal(contractor);
  const lookupOutcome = signal<OrgLensLookupOutcome>(grantsOutcome);
  const staffCheck = signal<OrgLensStaffCheck>(staffCheckFailed ? 'failed' : 'ok');
  const claLookupFailedSignal = signal(claLookupFailed);
  const affiliatedToMember = signal(memberEmployer);
  const grantRefreshes: Subject<void>[] = [];
  const refreshGrants: Mock<(bypassCache?: boolean) => Observable<void>> = vi.fn(() => {
    const refreshed = new Subject<void>();
    grantRefreshes.push(refreshed);
    return refreshed.asObservable();
  });
  const hasOrgSelectorAccess = signal(holdsOrg);
  const answers: Subject<OrgLensEmployerAffiliation>[] = [];
  const workExperienceRevision = signal(0);
  const get: Mock<(url: string) => Observable<OrgLensEmployerAffiliation>> = vi.fn(() => {
    if (failing) {
      return throwError(() => new Error('upstream down'));
    }
    const answer = new Subject<OrgLensEmployerAffiliation>();
    answers.push(answer);
    return answer.asObservable();
  });

  TestBed.configureTestingModule({
    providers: [
      { provide: HttpClient, useValue: { get } },
      {
        provide: OrgRoleGrantsService,
        useValue: { loaded, isStaff, isContractor, lookupOutcome, staffCheck, affiliatedToMember, refresh: refreshGrants },
      },
      { provide: OrgClaOnlyAccessService, useValue: { lookupFailed: claLookupFailedSignal } },
      { provide: AccountContextService, useValue: { hasOrgSelectorAccess } },
      { provide: UserService, useValue: { workExperienceRevision } },
    ],
  });

  const harness = {
    service: TestBed.inject(OrgLensEmployerAffiliationService),
    loaded,
    isStaff,
    isContractor,
    lookupOutcome,
    staffCheck,
    claLookupFailed: claLookupFailedSignal,
    hasOrgSelectorAccess,
    get,
    answers,
    workExperienceRevision,
    affiliatedToMember,
    refreshGrants,
    grantRefreshes,
  };
  flush();
  return harness;
}

/** `toObservable` drives the probe from an effect, so nothing is asked until effects run. */
function flush(): void {
  TestBed.tick();
}

function affiliation(partial: Partial<OrgLensEmployerAffiliation> = {}): OrgLensEmployerAffiliation {
  return { employerName: 'Delta Harbour', membership: 'non-member', ...partial };
}

describe('OrgLensEmployerAffiliationService', () => {
  let h: Harness;

  beforeEach(() => {
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  // `settled` holds the page on its skeleton until this answers, so a lookup that never returns would
  // strand every grant-less caller there with no Retry in reach.
  it('gives up on a lookup that never answers, so the page reaches could-not-load', () => {
    vi.useFakeTimers();
    h = setup();
    expect(h.service.pending()).toBe(true);

    vi.advanceTimersByTime(ORG_AFFILIATION_LOOKUP_TIMEOUT_MS + 1);
    flush();

    expect(h.service.pending()).toBe(false);
    expect(h.service.lookupFailed()).toBe(true);
    expect(h.service.affiliatedToNonMember()).toBe(false);
  });

  // Copilot (PR #4319): a member answer from this probe is a name match, not an identity, so it may
  // not stand in for #4225's verdict. All it must do is not read as a non-member.
  it('does not report a member employer as a non-member', () => {
    h = setup();

    h.answers[0].next(affiliation({ employerName: 'Beta Coastal', membership: 'member' }));

    expect(h.service.affiliatedToNonMember()).toBe(false);
    expect(h.service.lookupFailed()).toBe(false);
  });

  it('asks only once the grants lookup has answered and the caller holds nothing', () => {
    h = setup();
    expect(h.service.pending()).toBe(true);
    expect(h.get).toHaveBeenCalledWith('/api/profile/employer-affiliation');
  });

  // #4225 answers rule 6 before this probe is read, so asking would buy nothing and cost a CDP round
  // trip plus a Snowflake query for the population least likely to have a CDP profile at all.
  it('never asks when the member-employer verdict is already established', () => {
    h = setup({ memberEmployer: true });

    expect(h.get).not.toHaveBeenCalled();
    expect(h.service.pending()).toBe(false);
    expect(h.service.affiliatedToNonMember()).toBe(false);
  });

  // The verdict is cached server-side and derived from the same work history, so an edit must
  // invalidate it too — otherwise rule 6 keeps answering from the old employer and this probe's
  // answer is never reached.
  it('re-asks the member-employer verdict, cache bypassed, after a work-history edit', () => {
    h = setup({ memberEmployer: true });
    expect(h.refreshGrants).not.toHaveBeenCalled();

    h.workExperienceRevision.set(1);
    flush();

    expect(h.refreshGrants).toHaveBeenCalledWith(true);
  });

  // The verdict in hand answers for the employer the caller has just replaced, so the page holds its
  // skeleton rather than render from it — the readiness gap the probe's positive used to paper over.
  it('reports the member verdict as refreshing until the re-ask lands', () => {
    h = setup({ memberEmployer: true });
    expect(h.service.memberVerdictRefreshing()).toBe(false);

    h.workExperienceRevision.set(1);
    flush();
    expect(h.service.memberVerdictRefreshing()).toBe(true);

    h.grantRefreshes[0].next();
    h.grantRefreshes[0].complete();
    flush();

    expect(h.service.memberVerdictRefreshing()).toBe(false);
  });

  // The flag can never latch the page on its skeleton: a failed re-ask clears it too, and the outage
  // it reports through `lookupOutcome` is what rule 2 renders.
  it('clears the refreshing flag when the re-ask fails', () => {
    h = setup({ memberEmployer: true });

    h.workExperienceRevision.set(1);
    flush();
    expect(h.service.memberVerdictRefreshing()).toBe(true);

    h.grantRefreshes[0].error(new Error('grants down'));
    flush();

    expect(h.service.memberVerdictRefreshing()).toBe(false);
  });

  // The whole transition the finding describes: member employer replaced by a non-member one.
  it('starts asking once a refreshed verdict clears the member employer', () => {
    h = setup({ memberEmployer: true });

    h.workExperienceRevision.set(1);
    h.affiliatedToMember.set(false);
    flush();

    expect(h.get).toHaveBeenCalledWith('/api/profile/employer-affiliation');
    h.answers[0].next(affiliation());
    expect(h.service.affiliatedToNonMember()).toBe(true);
  });

  // An edit can land before the grants lookup answers — the profile page does not wait for it. The
  // refresh must wait for the population rather than be dropped, or the server's cached verdict
  // freezes the old employer and the probe never runs.
  it('holds an edit made before the grants lookup answers, then re-asks once it lands', () => {
    h = setup({ grantsLoaded: false, memberEmployer: true });

    h.workExperienceRevision.set(1);
    flush();
    expect(h.refreshGrants).not.toHaveBeenCalled();

    h.loaded.set(true);
    flush();

    expect(h.refreshGrants).toHaveBeenCalledWith(true);
  });

  // Two edits in quick succession must not leave an older grants response free to land last and
  // restore the member verdict the newer edit cleared.
  it('cancels a superseded grants refresh, so an out-of-order response cannot restore the old verdict', () => {
    h = setup({ memberEmployer: true });

    h.workExperienceRevision.set(1);
    flush();
    h.workExperienceRevision.set(2);
    flush();

    expect(h.grantRefreshes).toHaveLength(2);
    // Unsubscribed, so its `tap` never applies and Angular cancels the request in the real service.
    expect(h.grantRefreshes[0].observed).toBe(false);
    expect(h.grantRefreshes[1].observed).toBe(true);
  });

  // Nobody outside the population has a verdict worth re-asking, so an edit must not spend a
  // cache-bypassing round trip on them.
  it('leaves the member-employer verdict alone for a caller who holds an organization', () => {
    h = setup({ holdsOrg: true });

    h.workExperienceRevision.set(1);
    flush();

    expect(h.refreshGrants).not.toHaveBeenCalled();
  });

  it('never asks for a caller who holds an organization', () => {
    h = setup({ holdsOrg: true });

    expect(h.get).not.toHaveBeenCalled();
    expect(h.service.pending()).toBe(false);
    expect(h.service.affiliatedToNonMember()).toBe(false);
  });

  it('never asks for staff', () => {
    h = setup({ staff: true });

    expect(h.get).not.toHaveBeenCalled();
  });

  it('never asks before the grants lookup has answered', () => {
    h = setup({ grantsLoaded: false });

    expect(h.get).not.toHaveBeenCalled();
    expect(h.service.pending()).toBe(false);
  });

  it('reports a non-member employer once the answer lands', () => {
    h = setup();
    h.answers[0].next(affiliation({ employerName: 'Delta Harbour', membership: 'non-member' }));

    expect(h.service.pending()).toBe(false);
    expect(h.service.employerName()).toBe('Delta Harbour');
    expect(h.service.affiliatedToNonMember()).toBe(true);
    expect(h.service.lookupFailed()).toBe(false);
  });

  it('does not report a member employer as a non-member', () => {
    h = setup();
    h.answers[0].next(affiliation({ employerName: 'Vendor Corp', membership: 'member' }));

    expect(h.service.employerName()).toBe('Vendor Corp');
    expect(h.service.affiliatedToNonMember()).toBe(false);
  });

  it('does not report a caller with no employer as affiliated to a non-member', () => {
    h = setup();
    h.answers[0].next(affiliation({ employerName: null, membership: 'non-member' }));

    expect(h.service.employerName()).toBeNull();
    expect(h.service.affiliatedToNonMember()).toBe(false);
  });

  // The probe is driven from an effect, so there is a tick where `needed` is true and the probe has
  // not started. Reading that as settled would flash the "add an affiliation" copy.
  it('counts an unstarted probe as pending, not as settled', () => {
    h = setup({ grantsLoaded: false });
    h.loaded.set(true);

    // No flush: this is exactly the gap between `needed` turning true and the effect running.
    expect(h.service.pending()).toBe(true);
    expect(h.service.affiliatedToNonMember()).toBe(false);
  });

  // The state's own CTA sends the caller to the profile to change this answer; a root-provided service
  // outlives that round trip, so the old answer must not survive it.
  it('re-asks after a profile work-experience write', () => {
    h = setup();
    h.answers[0].next(affiliation({ employerName: 'Delta Harbour', membership: 'non-member' }));
    expect(h.service.affiliatedToNonMember()).toBe(true);

    h.workExperienceRevision.update((revision) => revision + 1);
    flush();

    expect(h.get).toHaveBeenCalledTimes(2);
    // Cursor (PR #4319): an edit changes the question, so the previous answer is dropped rather than
    // carried. Carrying it would render rule 7 against the employer the caller has just replaced —
    // its name and its verdict — the moment the separate grants refresh landed and released the page.
    // `pending`, not `refreshing`: the page holds its skeleton until this probe has re-answered.
    expect(h.service.pending()).toBe(true);
    expect(h.service.refreshing()).toBe(false);
    expect(h.service.affiliatedToNonMember()).toBe(false);
    expect(h.service.employerName()).toBeNull();

    h.answers[1].next(affiliation({ employerName: 'Vendor Corp', membership: 'member' }));
    expect(h.service.pending()).toBe(false);
    expect(h.service.refreshing()).toBe(false);
    expect(h.service.affiliatedToNonMember()).toBe(false);
    expect(h.service.employerName()).toBe('Vendor Corp');
  });

  // Copilot (PR #4319): `toObservable` drives the probe from an effect, so a work-history edit moves
  // the revision a tick before the pipeline that re-asks on it has run at all. The `scan` guards the
  // pipeline; this guards the window before it. Note there is deliberately no `flush()` here.
  it('treats an answer from a superseded revision as pending, before the re-ask pipeline runs', () => {
    h = setup();
    h.answers[0].next(affiliation({ employerName: 'Delta Harbour', membership: 'non-member' }));
    expect(h.service.affiliatedToNonMember()).toBe(true);
    expect(h.service.employerName()).toBe('Delta Harbour');

    h.workExperienceRevision.set(1);

    expect(h.service.pending()).toBe(true);
    expect(h.service.refreshing()).toBe(false);
    expect(h.service.affiliatedToNonMember()).toBe(false);
    expect(h.service.employerName()).toBeNull();
  });

  // The carry is what keeps Retry's state and its control on screen, so it must survive a Retry even
  // though an edit drops it — same question, re-asked, versus a new question about a new employer.
  it('keeps the previous answer across a Retry of the same question', () => {
    h = setup();
    h.answers[0].next(affiliation({ employerName: 'Delta Harbour', membership: 'non-member' }));

    h.service.refresh();
    flush();

    expect(h.service.refreshing()).toBe(true);
    expect(h.service.pending()).toBe(false);
    expect(h.service.affiliatedToNonMember()).toBe(true);
    expect(h.service.employerName()).toBe('Delta Harbour');
  });

  // Retry on the employer outage must not take the outage state — and the Retry control inside it —
  // off the page, nor let `could-not-load` read as `no-organization` while the re-ask is out.
  it('holds the failed answer across a Retry instead of blanking the page', () => {
    h = setup({ failing: true });
    expect(h.service.lookupFailed()).toBe(true);
    expect(h.service.pending()).toBe(false);

    h.service.refresh();
    flush();

    expect(h.service.lookupFailed()).toBe(true);
    expect(h.service.pending()).toBe(false);
  });

  it('re-asks on refresh, so the shared Retry covers the employer half', () => {
    h = setup();
    h.answers[0].next(affiliation());

    h.service.refresh();
    flush();

    expect(h.get).toHaveBeenCalledTimes(2);
  });

  // `unresolved` is the server saying it could not match the employer to an account. It is an unknown
  // like a failed request, not a negative, so it must not render the non-member copy either.
  it('does not treat an unresolved employer as a non-member', () => {
    h = setup();
    h.answers[0].next(affiliation({ employerName: 'Delta Harbour', membership: 'unresolved' }));

    expect(h.service.employerName()).toBe('Delta Harbour');
    expect(h.service.affiliatedToNonMember()).toBe(false);
  });

  // A failed lookup is "unknown", never "not a member" — the copy would otherwise assert something
  // about a company nobody checked.
  it('treats a failed lookup as unknown rather than non-member', () => {
    h = setup({ failing: true });

    expect(h.service.lookupFailed()).toBe(true);
    expect(h.service.pending()).toBe(false);
    expect(h.service.affiliatedToNonMember()).toBe(false);
  });

  // Copilot (PR #4319): rule 5 settles a contractor's page on `contractorVerdict` before any employer
  // answer is read, so asking would spend a CDP round trip and a warehouse scan on nothing — and
  // Retry would spend them again. #4225's route excludes them for the same reason.
  it('never asks for a contractor, whose page is settled before the answer would be read', () => {
    const h = setup({ contractor: true });

    expect(h.get).not.toHaveBeenCalled();
    expect(h.service.pending()).toBe(false);
  });

  it('asks once a caller stops being reported as a contractor', () => {
    const h = setup({ contractor: true });
    expect(h.get).not.toHaveBeenCalled();

    h.isContractor.set(false);
    TestBed.tick();

    expect(h.get).toHaveBeenCalledTimes(1);
  });

  // Copilot (PR #4319): `loaded()` is set on a transport failure too, so it is not on its own evidence
  // that the caller holds nothing — rules 2-4 settle those pages on `could-not-load` or
  // `staff-check-failed` whatever the employer answer is. Asking anyway spends a CDP round trip and a
  // warehouse scan on wording nothing renders, and leaves the shared Retry busy on the probe.
  it.each([
    ['the grants lookup failed outright', { grantsOutcome: 'failed' as OrgLensLookupOutcome }],
    ['the grant sets are only a lower bound', { grantsOutcome: 'partial' as OrgLensLookupOutcome }],
    ['the staff check could not answer', { staffCheckFailed: true }],
    ['the CLA-manager / employee-view read could not answer', { claLookupFailed: true }],
  ])('never asks when %s', (_name, options) => {
    const h = setup(options);

    expect(h.get).not.toHaveBeenCalled();
    expect(h.service.pending()).toBe(false);
  });

  it('asks once a failed grants lookup is retried and answers', () => {
    const h = setup({ grantsOutcome: 'failed' });
    expect(h.get).not.toHaveBeenCalled();

    h.lookupOutcome.set('ok');
    TestBed.tick();

    expect(h.get).toHaveBeenCalledTimes(1);
  });
});
