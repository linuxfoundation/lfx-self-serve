// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { signal, WritableSignal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Account, OrgLensEmptyStateName, OrgLensLookupOutcome, OrgLensStaffCheck } from '@lfx-one/shared/interfaces';
import { isOrgRollUpSegment, orgRollUpSegment } from '@lfx-one/shared/utils';
import { Observable, of, Subject } from 'rxjs';
import { beforeEach, describe, expect, it, Mock, vi } from 'vitest';

import { AccountContextService } from './account-context.service';
import { OrgClaOnlyAccessService } from './org-cla-only-access.service';
import { OrgLensEmptyStateService } from './org-lens-empty-state.service';
import { OrgLensEmployerAffiliationService } from './org-lens-employer-affiliation.service';
import { OrgNavigationService } from './org-navigation.service';
import { OrgRoleGrantsService } from './org-role-grants.service';
import { PersonaService } from './persona.service';

const ROLLUP_ROOT = '0014100000RootAAAA';
const ROLLUP_SEGMENT = orgRollUpSegment(ROLLUP_ROOT);

const HELD = 'held-org';
const OTHER = 'other-org';

interface Harness {
  service: OrgLensEmptyStateService;
  loaded: WritableSignal<boolean>;
  personaLoaded: WritableSignal<boolean>;
  isStaff: WritableSignal<boolean>;
  isContractor: WritableSignal<boolean>;
  /** Answers of the read gate (`OrgRoleGrantsService.readCheck`), one Subject per call. */
  readCheck: Mock<(uid: string) => Observable<boolean>>;
  readAnswers: Subject<boolean>[];
  lookupOutcome: WritableSignal<OrgLensLookupOutcome>;
  staffCheck: WritableSignal<OrgLensStaffCheck>;
  writerSet: WritableSignal<Set<string>>;
  inheritedAuditorSet: WritableSignal<Set<string>>;
  selectedAccount: WritableSignal<Account>;
  hasOrgSelectorAccess: WritableSignal<boolean>;
  canSelectRollUp: WritableSignal<boolean>;
  /** `AccountContextService.rollUpFamiliesUnsettled` — the families answer is pending, partial, failed or stale. */
  rollUpFamiliesUnsettled: WritableSignal<boolean>;
  /** Organizations `OrgClaOnlyAccessService.isClaOnly` answers true for. */
  claOnlyUids: WritableSignal<Set<string>>;
  /** `OrgClaOnlyAccessService.lookupFailed` — the CLA-manager scopes outage. */
  claLookupFailed: WritableSignal<boolean>;
  /** #4225 — the server established the caller works for an LF member org and holds no grant on it. */
  affiliatedToMember: WritableSignal<boolean>;
  /** #4314 — the employer-affiliation probe is owed an answer. */
  affiliationPending: WritableSignal<boolean>;
  /** #4314 — a re-ask is out with a previous answer still rendered. */
  affiliationRefreshing: WritableSignal<boolean>;
  /** #4314 — a resolved "affiliated with a company that holds no active LF membership". */
  affiliatedToNonMember: WritableSignal<boolean>;
  /** #4314 — #4225's verdict is being re-asked after a work-history edit, so the one in hand is stale. */
  memberVerdictRefreshing: WritableSignal<boolean>;
  /** #4314 — the caller's own employer name. */
  affiliationEmployerName: WritableSignal<string | null>;
  /** #4314 — the employer lookup did not land, so "no membership" is unknown. */
  affiliationLookupFailed: WritableSignal<boolean>;
  /** #4314 — `OrgLensEmployerAffiliationService.refresh`, the employer half of the shared Retry. */
  refreshAffiliation: Mock<() => void>;
  /** Epic #5845 — companies the caller reaches through the all employee view / reads in full through the authorizer alone. */
  employeeViewOrgUids: WritableSignal<ReadonlySet<string>>;
  fullAccessOrgUids: WritableSignal<ReadonlySet<string>>;
  refresh: Mock<(bypassCache?: boolean) => Observable<void>>;
  listLoaded: WritableSignal<boolean>;
  listLoading: WritableSignal<boolean>;
  listUpstreamFailed: WritableSignal<boolean>;
  selectionUndecided: WritableSignal<boolean>;
  /** `OrgNavigationService.firstPagePinnedUid` — the cookie's company the first page was fetched with. */
  firstPagePinnedUid: WritableSignal<string | null>;
  grantsLoading: WritableSignal<boolean>;
  refreshList: Mock<(uid?: string | null) => number>;
  /** What the real pipeline does when a first page lands: record its generation and clear `loading`. */
  landFirstPage: () => void;
  /** What the real first-page pipeline does on a fetch: bump the generation and raise `loading`. */
  startListFetch: () => number;
}

function account(uid: string): Account {
  return { accountId: uid, accountName: uid, membershipTier: '', logoUrl: null, uid, slug: null };
}

function setup(): Harness {
  const loaded = signal(true);
  const personaLoaded = signal(true);
  const isStaff = signal(false);
  const isContractor = signal(false);
  const readAnswers: Subject<boolean>[] = [];
  const readCheck: Mock<(uid: string) => Observable<boolean>> = vi.fn(() => {
    const answer = new Subject<boolean>();
    readAnswers.push(answer);
    return answer.asObservable();
  });
  const lookupOutcome = signal<OrgLensLookupOutcome>('ok');
  const staffCheck = signal<OrgLensStaffCheck>('ok');
  const writerSet = signal(new Set<string>());
  const inheritedAuditorSet = signal(new Set<string>());
  const selectedAccount = signal<Account>(account(''));
  const hasOrgSelectorAccess = signal(false);
  const canSelectRollUp = signal(true);
  const rollUpFamiliesUnsettled = signal(false);
  const claOnlyUids = signal(new Set<string>());
  const claLookupFailed = signal(false);
  const affiliatedToMember = signal(false);
  const affiliationPending = signal(false);
  const affiliationRefreshing = signal(false);
  const affiliatedToNonMember = signal(false);
  const memberVerdictRefreshing = signal(false);
  const affiliationEmployerName = signal<string | null>(null);
  const affiliationLookupFailed = signal(false);
  const refreshAffiliation: Mock<() => void> = vi.fn();
  const employeeViewOrgUids = signal<ReadonlySet<string>>(new Set());
  const fullAccessOrgUids = signal<ReadonlySet<string>>(new Set());
  const refresh: Mock<(bypassCache?: boolean) => Observable<void>> = vi.fn(() => of(undefined));
  const grantsLoading = signal(false);
  const listLoaded = signal(false);
  const listLoading = signal(false);
  const listUpstreamFailed = signal(false);
  const selectionUndecided = signal(false);
  const firstPagePinnedUid = signal<string | null>(null);
  const listGeneration = signal(0);
  const startListFetch = (): number => {
    listGeneration.update((g) => g + 1);
    listLoading.set(true);
    return listGeneration();
  };
  const firstPageLanded = signal(0);
  const landFirstPage = (): void => {
    firstPageLanded.set(listGeneration());
    listLoading.set(false);
  };
  const refreshList: Mock<(uid?: string | null) => number> = vi.fn(() => listGeneration());

  TestBed.configureTestingModule({
    providers: [
      {
        provide: OrgRoleGrantsService,
        useValue: {
          loaded,
          loading: grantsLoading,
          isStaff,
          isContractor,
          readCheck,
          lookupOutcome,
          staffCheck,
          writerSet,
          auditorSet: signal(new Set<string>()),
          inheritedWriterSet: signal(new Set<string>()),
          inheritedAuditorSet,
          affiliatedToMember,
          employeeViewOrgUid: signal<string | null>(null),
          employeeViewOrgUids,
          fullAccessOrgUid: signal<string | null>(null),
          fullAccessOrgUids,
          noteEmployeeViewAddressed: vi.fn(),
          noteFullAccessAddressed: vi.fn(),
          refresh,
        },
      },
      { provide: PersonaService, useValue: { personaLoaded } },
      {
        provide: OrgClaOnlyAccessService,
        useValue: { isClaOnly: (uid: string | null | undefined) => !!uid && claOnlyUids().has(uid), lookupFailed: claLookupFailed },
      },
      {
        provide: AccountContextService,
        useValue: {
          selectedAccount,
          hasOrgSelectorAccess,
          canSelectRollUpFor: (rootUid: string | null) => rootUid === ROLLUP_ROOT && canSelectRollUp(),
          rollUpFamiliesUnsettled,
          getStoredUid: () => 'cookie-uid',
          // Mirrors the real accessor: the selection, else the cookie, and never the roll-up sentinel.
          orgListPinUid: () => {
            const uid = selectedAccount().uid || 'cookie-uid';
            return isOrgRollUpSegment(uid) ? null : uid;
          },
        },
      },
      {
        provide: OrgLensEmployerAffiliationService,
        useValue: {
          pending: affiliationPending,
          refreshing: affiliationRefreshing,
          affiliatedToNonMember,
          memberVerdictRefreshing,
          employerName: affiliationEmployerName,
          lookupFailed: affiliationLookupFailed,
          refresh: refreshAffiliation,
        },
      },
      {
        provide: OrgNavigationService,
        useValue: {
          loaded: listLoaded,
          loading: listLoading,
          upstreamFailed: listUpstreamFailed,
          selectionUndecided,
          firstPagePinnedUid,
          generation: listGeneration,
          firstPageLandedGeneration: firstPageLanded,
          refreshList,
        },
      },
    ],
  });

  return {
    service: TestBed.inject(OrgLensEmptyStateService),
    loaded,
    personaLoaded,
    isStaff,
    isContractor,
    readCheck,
    readAnswers,
    lookupOutcome,
    staffCheck,
    writerSet,
    inheritedAuditorSet,
    selectedAccount,
    hasOrgSelectorAccess,
    canSelectRollUp,
    rollUpFamiliesUnsettled,
    claOnlyUids,
    claLookupFailed,
    affiliatedToMember,
    memberVerdictRefreshing,
    affiliationPending,
    affiliationRefreshing,
    affiliatedToNonMember,
    affiliationEmployerName,
    affiliationLookupFailed,
    refreshAffiliation,
    employeeViewOrgUids,
    fullAccessOrgUids,
    refresh,
    listLoaded,
    listLoading,
    listUpstreamFailed,
    selectionUndecided,
    firstPagePinnedUid,
    grantsLoading,
    refreshList,
    startListFetch,
    landFirstPage,
  };
}

// FR-016 precedence. Each row is one cell of `lookupOutcome × staffCheck × selectedHeld × holdsAnything`
// where a neighbouring rule would answer differently — the table drifts silently otherwise.
describe('OrgLensEmptyStateService.pageState', () => {
  let h: Harness;

  beforeEach(() => {
    h = setup();
  });

  it('renders nothing (skeleton) until both bootstrap loads have answered', () => {
    h.loaded.set(false);
    h.lookupOutcome.set('failed');
    expect(h.service.settled()).toBe(false);
    expect(h.service.pageState()).toBeNull();

    h.loaded.set(true);
    h.personaLoaded.set(false);
    expect(h.service.pageState()).toBeNull();
  });

  // Rule 1 — the #2216 blocking fix: a present grant is authoritative whatever else failed.
  it('renders the page for a held selection even when the lookup is partial and the staff check failed', () => {
    h.selectedAccount.set(account(HELD));
    h.writerSet.set(new Set([HELD]));
    h.lookupOutcome.set('partial');
    h.staffCheck.set('failed');

    expect(h.service.selectedHeld()).toBe(true);
    expect(h.service.pageState()).toBeNull();
    // FR-010: the incomplete list is the switcher's notice, not a page state.
    expect(h.service.listIncomplete()).toBe(true);
  });

  it.each([
    ['the CLA-manager scopes read failed', (h: Harness) => h.claLookupFailed.set(true)],
    ['a CLA-only company lookup failed', (h: Harness) => h.listUpstreamFailed.set(true)],
  ])('raises the switcher notice for a held selection when %s', (_label, fail) => {
    h.selectedAccount.set(account(HELD));
    h.writerSet.set(new Set([HELD]));
    h.hasOrgSelectorAccess.set(true);
    expect(h.service.listIncomplete()).toBe(false);

    fail(h);

    expect(h.service.pageState()).toBeNull();
    expect(h.service.listIncomplete()).toBe(true);
  });

  it('leaves a staff search outage to the switcher’s own search copy', () => {
    h.selectedAccount.set(account(HELD));
    h.writerSet.set(new Set([HELD]));
    h.isStaff.set(true);
    h.listUpstreamFailed.set(true);

    expect(h.service.listIncomplete()).toBe(false);
  });

  // A grant holder who switched to a CLA-only company can still be missing another one, so the notice and its Retry stay.
  it.each([
    ['the CLA-manager scopes read failed', (h: Harness) => h.claLookupFailed.set(true)],
    ['a CLA-only company lookup failed', (h: Harness) => h.listUpstreamFailed.set(true)],
  ])('raises the switcher notice on a CLA-only selection when %s', (_label, fail) => {
    h.selectedAccount.set(account(OTHER));
    h.writerSet.set(new Set([HELD]));
    h.hasOrgSelectorAccess.set(true);
    h.claOnlyUids.set(new Set([OTHER]));
    expect(h.service.listIncomplete()).toBe(false);

    fail(h);

    expect(h.service.pageState()).toBeNull();
    expect(h.service.listIncomplete()).toBe(true);
  });

  it('raises no switcher notice on a selection that is neither held nor CLA-only', () => {
    h.selectedAccount.set(account(OTHER));
    h.writerSet.set(new Set([HELD]));
    h.hasOrgSelectorAccess.set(true);
    h.claLookupFailed.set(true);

    expect(h.service.listIncomplete()).toBe(false);
  });

  /**
   * Copilot on PR #4415. The roll-up names no `b2b_org` row, so a uid lookup finds it in no grant
   * set and called it unheld — withdrawing the FR-010 notice and its Retry exactly when the roster
   * was short, and, for a contractor, sending them to the probe instead of their page.
   */
  it('treats the roll-up as held while the caller may select it', () => {
    h.selectedAccount.set(account(ROLLUP_SEGMENT));
    h.hasOrgSelectorAccess.set(true);
    h.canSelectRollUp.set(true);
    h.lookupOutcome.set('partial');

    expect(h.service.selectedHeld()).toBe(true);
    expect(h.service.pageState()).toBeNull();
    expect(h.service.listIncomplete()).toBe(true);
  });

  it('does not treat the roll-up as held once the caller may no longer select it', () => {
    h.selectedAccount.set(account(ROLLUP_SEGMENT));
    h.canSelectRollUp.set(false);

    expect(h.service.selectedHeld()).toBe(false);
  });

  /**
   * Cursor on PR #4415. Keying only on `canSelectRollUp` reopened the hole for the case the
   * admission path exists for: a conglomerate's siblings arrive as *inherited* grants, so the count
   * sits below two for the whole partial window while the selection legitimately stands. The notice
   * and its Retry vanished there, and a contractor was probed with the reserved sentinel.
   */
  it('keeps the roll-up held through the partial window the admission path rides out', () => {
    h.selectedAccount.set(account(ROLLUP_SEGMENT));
    h.hasOrgSelectorAccess.set(true);
    h.canSelectRollUp.set(false);
    h.lookupOutcome.set('partial');

    expect(h.service.selectedHeld()).toBe(true);
    expect(h.service.pageState()).toBeNull();
    expect(h.service.listIncomplete()).toBe(true);
  });

  // The grants answered `ok`, but the families have not settled — always briefly, right after the
  // grants load, and for as long as the families request keeps failing. Admission rides that out, so
  // held-ness must: no not-held page, and no contractor probe on the roll-up key.
  it('keeps the roll-up held while the families are unsettled', () => {
    h.selectedAccount.set(account(ROLLUP_SEGMENT));
    h.hasOrgSelectorAccess.set(true);
    h.canSelectRollUp.set(false);
    h.rollUpFamiliesUnsettled.set(true);
    h.isContractor.set(true);

    expect(h.service.selectedHeld()).toBe(true);
    expect(h.service.pageState()).toBeNull();
    expect(h.readCheck).not.toHaveBeenCalled();

    h.rollUpFamiliesUnsettled.set(false);
    expect(h.service.selectedHeld()).toBe(false);
  });

  /**
   * Copilot on PR #4415. Writing the failure check as one disjunct among others let optimism
   * short-circuit it: two persona seeds keep `canSelectRollUp` true after the roster fails, so the
   * page-level outage and its shared Retry disappeared behind a roll-up that could still be picked.
   */
  it('lets the outage win even when the seeds still make the roll-up selectable', () => {
    h.selectedAccount.set(account(ROLLUP_SEGMENT));
    h.hasOrgSelectorAccess.set(true);
    h.canSelectRollUp.set(true);
    h.lookupOutcome.set('failed');

    expect(h.service.selectedHeld()).toBe(false);
    expect(h.service.pageState()).toBe('could-not-load');
  });

  // Rule 3 — a lower bound with nothing held at all is the same outage, not a window to ride out.
  it('lets the outage win for a partial lookup that leaves the caller holding nothing', () => {
    h.selectedAccount.set(account(ROLLUP_SEGMENT));
    h.hasOrgSelectorAccess.set(false);
    h.canSelectRollUp.set(false);
    h.lookupOutcome.set('partial');

    expect(h.service.selectedHeld()).toBe(false);
    expect(h.service.pageState()).toBe('could-not-load');
  });

  // A failed lookup is not a lower bound: rule 2 owns that render, rather than a page over an outage.
  it('lets the outage win over an admitted roll-up when the lookup failed outright', () => {
    h.selectedAccount.set(account(ROLLUP_SEGMENT));
    h.hasOrgSelectorAccess.set(true);
    h.canSelectRollUp.set(false);
    h.lookupOutcome.set('failed');

    expect(h.service.selectedHeld()).toBe(false);
    expect(h.service.pageState()).toBe('could-not-load');
  });

  /**
   * Cursor on PR #4415. `selectedHeld` returns false for the roll-up in the outage branches by
   * design, and `contractorProbeUid` keyed on exactly that — so a contractor in roll-up mode during
   * an outage probed the reserved sentinel. The server refuses it and `settled` waits on the
   * verdict, parking them on the skeleton until the doomed request finished.
   */
  it('never probes the roll-up sentinel for a contractor, even during an outage', () => {
    h.selectedAccount.set(account(ROLLUP_SEGMENT));
    h.isContractor.set(true);
    h.canSelectRollUp.set(false);
    h.lookupOutcome.set('failed');

    // `settled` is what forces the probe: it waits on the verdict whenever a uid is owed, whatever
    // `pageState` decides first. Reading it is the whole point of the test — the probe signal is
    // lazy, so asserting on `readCheck` without driving `settled` proves nothing.
    expect(h.service.settled()).toBe(true);
    expect(h.readCheck).not.toHaveBeenCalled();
    expect(h.service.selectedHeld()).toBe(false);
  });

  it('counts an inherited grant as holding the selection', () => {
    h.selectedAccount.set(account(HELD));
    h.inheritedAuditorSet.set(new Set([HELD]));

    expect(h.service.pageState()).toBeNull();
  });

  it('treats an LF-team caller as holding every selection', () => {
    h.selectedAccount.set(account(OTHER));
    h.isStaff.set(true);

    expect(h.service.pageState()).toBeNull();
  });

  // Rule 2 — the #2090 class: a roster that never loaded is an outage, never a denial, and it is not
  // guarded by `holdsAnything` (persona-seeded accounts are not evidence of a grant).
  it('renders could-not-load when the lookup failed, whether or not the caller holds anything loaded', () => {
    h.lookupOutcome.set('failed');
    h.staffCheck.set('failed');

    expect(h.service.pageState()).toBe<OrgLensEmptyStateName>('could-not-load');

    h.hasOrgSelectorAccess.set(true);
    expect(h.service.pageState()).toBe<OrgLensEmptyStateName>('could-not-load');
  });

  // Rule 3 — partial is an outage only when the caller holds nothing at all.
  it('renders could-not-load for a partial lookup only when the caller holds nothing loaded', () => {
    h.lookupOutcome.set('partial');
    expect(h.service.pageState()).toBe<OrgLensEmptyStateName>('could-not-load');

    h.hasOrgSelectorAccess.set(true);
    // A partial roster with loaded holdings and an unheld selection: the selection is pending, not an outage.
    expect(h.service.pageState()).toBeNull();
  });

  // M3 — a failed CLA-manager scopes read is not "manages nothing": it reads like a partial roster.
  it('renders could-not-load when the CLA-manager lookup failed and the caller holds nothing loaded', () => {
    h.claLookupFailed.set(true);
    expect(h.service.pageState()).toBe<OrgLensEmptyStateName>('could-not-load');

    h.hasOrgSelectorAccess.set(true);
    expect(h.service.pageState()).toBeNull();
  });

  // Rule 4 before 5 — FR-011: a failed team check never reads as the employee no-access copy.
  it('renders staff-check-failed ahead of no-organization', () => {
    h.staffCheck.set('failed');

    expect(h.service.pageState()).toBe<OrgLensEmptyStateName>('staff-check-failed');
  });

  it('renders no-organization for a clean lookup that holds nothing', () => {
    expect(h.service.pageState()).toBe<OrgLensEmptyStateName>('no-organization');
    expect(h.service.hasPageState()).toBe(true);
  });

  // #4225 — rule 6: an employee of a member org was never granted access, so the affiliation CTA of
  // `no-organization` is the one action that cannot help them.
  it('renders affiliated-no-grant for an employee of a member org who holds nothing', () => {
    h.affiliatedToMember.set(true);

    expect(h.service.pageState()).toBe<OrgLensEmptyStateName>('affiliated-no-grant');
    expect(h.service.hasPageState()).toBe(true);
  });

  // The server reports an unestablished employer as false, so an outage or an older BFF keeps today's copy.
  it('keeps no-organization when the employer verdict was not established', () => {
    h.affiliatedToMember.set(false);

    expect(h.service.pageState()).toBe<OrgLensEmptyStateName>('no-organization');
  });

  // Copilot (PR #4319): the name match can resolve a unique account that is not the caller's company
  // (a profile "Acme" matching member "Acme Ltd" while the id route resolves non-member "Acme
  // International"), so the probe's positive must never stand in for #4225's identity verdict — it
  // would send a non-member's employee to administrators who cannot grant them anything. The post-edit
  // readiness gap is closed by waiting for the identity route instead.
  it('holds the skeleton while the member verdict is being re-asked after an edit', () => {
    h.affiliatedToMember.set(false);
    h.memberVerdictRefreshing.set(true);

    expect(h.service.settled()).toBe(false);
    expect(h.service.pageState()).toBeNull();
  });

  it('renders no-organization once the re-asked member verdict comes back negative', () => {
    h.memberVerdictRefreshing.set(true);
    h.affiliatedToMember.set(false);
    h.memberVerdictRefreshing.set(false);

    expect(h.service.settled()).toBe(true);
    expect(h.service.pageState()).toBe<OrgLensEmptyStateName>('no-organization');
  });

  it('renders affiliated-no-grant once the re-asked member verdict comes back positive', () => {
    h.memberVerdictRefreshing.set(true);
    h.memberVerdictRefreshing.set(false);
    h.affiliatedToMember.set(true);

    expect(h.service.pageState()).toBe<OrgLensEmptyStateName>('affiliated-no-grant');
  });

  // The hold is checked after rules 1-5, so an outage state and its Retry are never hidden behind it.
  it('renders could-not-load ahead of the member-verdict re-ask', () => {
    h.memberVerdictRefreshing.set(true);
    h.lookupOutcome.set('failed');

    expect(h.service.settled()).toBe(true);
    expect(h.service.pageState()).toBe<OrgLensEmptyStateName>('could-not-load');
  });

  it('renders the page for a holder while the member verdict is being re-asked', () => {
    h.memberVerdictRefreshing.set(true);
    h.hasOrgSelectorAccess.set(true);
    h.writerSet.set(new Set([HELD]));
    h.selectedAccount.set(account(HELD));

    expect(h.service.settled()).toBe(true);
    expect(h.service.pageState()).toBeNull();
  });

  // Rule 6 before 7: the member answer rides the role-grants response the page already waits for, and
  // a caller whose employer is a member is by definition not #4314's non-member employee.
  it('renders affiliated-no-grant ahead of affiliated-non-member', () => {
    h.affiliatedToMember.set(true);
    h.affiliatedToNonMember.set(true);

    expect(h.service.pageState()).toBe<OrgLensEmptyStateName>('affiliated-no-grant');
  });

  // The #4314 probe cannot hold the skeleton for a decision rule 6 has already made.
  it('settles without the employer probe once the member verdict has answered', () => {
    h.affiliatedToMember.set(true);
    h.affiliationPending.set(true);

    expect(h.service.settled()).toBe(true);
    expect(h.service.pageState()).toBe<OrgLensEmptyStateName>('affiliated-no-grant');
  });

  // #4314 — the rule-7 split. "Add an affiliation" is only an answer for someone who has none.
  it('renders affiliated-non-member when the caller already has an employer and it holds no LF membership', () => {
    h.affiliatedToNonMember.set(true);
    h.affiliationEmployerName.set('Delta Harbour');

    expect(h.service.pageState()).toBe<OrgLensEmptyStateName>('affiliated-non-member');
    expect(h.service.employerName()).toBe('Delta Harbour');
  });

  it('keeps no-organization when the affiliated employer is an LF member', () => {
    h.affiliatedToNonMember.set(false);
    h.affiliationEmployerName.set('Vendor Corp');

    expect(h.service.pageState()).toBe<OrgLensEmptyStateName>('no-organization');
    // The name belongs to the non-member copy only; no other state may interpolate it.
    expect(h.service.employerName()).toBeNull();
  });

  it('holds the skeleton until the employer-affiliation probe answers, so no-organization cannot flash first', () => {
    h.affiliationPending.set(true);

    expect(h.service.settled()).toBe(false);
    expect(h.service.pageState()).toBeNull();

    h.affiliationPending.set(false);
    h.affiliatedToNonMember.set(true);
    expect(h.service.pageState()).toBe<OrgLensEmptyStateName>('affiliated-non-member');
  });

  // An employer lookup that failed makes "add an affiliation" a guess too — the caller may well have
  // one — so the honest render is the outage state with Retry, not the wrong CTA.
  it('renders could-not-load, not no-organization, when the employer lookup failed', () => {
    h.affiliationLookupFailed.set(true);

    expect(h.service.pageState()).toBe<OrgLensEmptyStateName>('could-not-load');
  });

  // FR-011 again: an outage outranks the employer verdict, which says nothing about the roster.
  it('renders could-not-load ahead of affiliated-no-grant', () => {
    h.affiliatedToMember.set(true);
    h.lookupOutcome.set('failed');

    expect(h.service.pageState()).toBe<OrgLensEmptyStateName>('could-not-load');
  });

  it('prefers a resolved non-member answer over a stale lookup failure', () => {
    h.affiliationLookupFailed.set(true);
    h.affiliatedToNonMember.set(true);

    expect(h.service.pageState()).toBe<OrgLensEmptyStateName>('affiliated-non-member');
  });

  // Retry's employer half outlives the grants refresh, so the control must stay busy until the
  // answer that decides rules 6–8 lands — not drop back to idle the moment the roster returns.
  it('keeps the Retry control busy while the employer re-ask is still out', () => {
    h.affiliationRefreshing.set(true);

    expect(h.service.retrying()).toBe(true);
  });

  it('re-asks the employer affiliation as part of the shared Retry', () => {
    h.service.retry();

    expect(h.refreshAffiliation).toHaveBeenCalled();
    expect(h.refresh).toHaveBeenCalledWith(true);
  });

  // `/org/not-found` picks among the staff, outage, contractor and addressed-but-unheld states and
  // reads no employer answer, so its Retry must not spend a CDP round trip and a Snowflake query on
  // a result it discards.
  it('leaves the employer probe alone on the dead-end Retry', () => {
    h.service.retryDeadEnd();

    expect(h.refreshAffiliation).not.toHaveBeenCalled();
    expect(h.refresh).toHaveBeenCalledWith(true);
  });

  // ...and must not hold its own control busy waiting for one either, for up to the probe's cap
  // after the roster it does read has landed.
  it('releases the dead-end Retry while the employer re-ask is still out', () => {
    h.affiliationRefreshing.set(true);

    expect(h.service.deadEndRetrying()).toBe(false);
    expect(h.service.retrying()).toBe(true);
  });

  // The roster half is shared: the dead end's control is only released early by the employer answer,
  // never by the grants refresh it does read.
  it('keeps the dead-end Retry busy while the grants refresh is out', () => {
    h.grantsLoading.set(true);

    expect(h.service.deadEndRetrying()).toBe(true);
  });

  it('renders staff-check-failed ahead of affiliated-non-member', () => {
    h.affiliatedToNonMember.set(true);
    h.staffCheck.set('failed');

    expect(h.service.pageState()).toBe<OrgLensEmptyStateName>('staff-check-failed');
  });

  it('renders staff-check-failed ahead of affiliated-no-grant', () => {
    h.affiliatedToMember.set(true);
    h.staffCheck.set('failed');

    expect(h.service.pageState()).toBe<OrgLensEmptyStateName>('staff-check-failed');
  });

  // Rule 5 before 6: a contractor gets the reason that applies to them, whatever their work history says.
  it('renders contractor-no-grant ahead of affiliated-no-grant', () => {
    h.affiliatedToMember.set(true);
    h.isContractor.set(true);

    expect(h.service.pageState()).toBe<OrgLensEmptyStateName>('contractor-no-grant');
  });

  it('never shows the non-member copy to a caller who holds an organization', () => {
    h.affiliatedToNonMember.set(true);
    h.selectedAccount.set(account(HELD));
    h.writerSet.set(new Set([HELD]));

    expect(h.service.pageState()).toBeNull();
  });

  // Rule 1 still wins: holding the selected organization renders the page, employer or not.
  it('renders the page for a holder even when the employer verdict is set', () => {
    h.affiliatedToMember.set(true);
    h.hasOrgSelectorAccess.set(true);
    h.writerSet.set(new Set([HELD]));
    h.selectedAccount.set(account(HELD));

    expect(h.service.pageState()).toBeNull();
  });

  it('renders the page while a selection among loaded holdings is pending', () => {
    h.hasOrgSelectorAccess.set(true);
    h.selectedAccount.set(account(OTHER));

    expect(h.service.pageState()).toBeNull();
  });

  it('retry re-runs the role-grants lookup past the BFF cache and leaves a never-requested list to the switcher bootstrap', () => {
    h.service.retry();

    expect(h.refresh).toHaveBeenCalledWith(true);
    expect(h.refreshList).not.toHaveBeenCalled();
  });

  // The list is filtered server-side by the same lookup: refreshing grants alone would leave a list
  // that emptied during the outage stale after the grants recover. The refresh is the non-defaulting
  // one — it must never clear or re-point the selection (see org-navigation.service.spec).
  it('retry re-fetches a previously fetched list once the grants answer, pinning the selection', () => {
    h.listLoaded.set(true);
    h.selectedAccount.set(account(HELD));

    h.service.retry();

    expect(h.refreshList).toHaveBeenCalledWith(HELD);
  });

  it('retry falls back to the cookie uid when nothing is selected', () => {
    h.listLoaded.set(true);

    h.service.retry();

    expect(h.refreshList).toHaveBeenCalledWith('cookie-uid');
  });

  // The most likely moment to press Retry is while the first list fetch is still visibly loading;
  // the decision is made when the grants answer, not snapshotted at the click.
  it('retry refreshes a list that finished loading between the click and the grants answer', () => {
    const grants = new Subject<void>();
    h.refresh.mockReturnValue(grants.asObservable());
    h.listLoading.set(true);

    h.service.retry();
    expect(h.refreshList).not.toHaveBeenCalled();

    h.listLoading.set(false);
    h.listLoaded.set(true);
    grants.next();

    expect(h.refreshList).toHaveBeenCalledTimes(1);
  });

  // The `loading()` clause on its own: the first list fetch is still in flight when the grants answer.
  it('retry refreshes a list that is still in flight when the grants answer', () => {
    const grants = new Subject<void>();
    h.refresh.mockReturnValue(grants.asObservable());
    h.listLoading.set(true);
    h.listLoaded.set(false);

    h.service.retry();
    grants.next();

    expect(h.refreshList).toHaveBeenCalledTimes(1);
  });

  // The Retry control binds to `retrying`; it must stay disabled through BOTH phases with no gap at
  // the handoff, or a second click can fire a concurrent list reload — driven through `retry()`
  // itself, with the mocked list refresh starting a fetch synchronously as the real one does.
  it('retrying stays true across the grants → list handoff of a real retry', () => {
    const grants = new Subject<void>();
    h.refresh.mockImplementation(() => {
      h.grantsLoading.set(true);
      return grants.asObservable();
    });
    h.refreshList.mockImplementation(() => h.startListFetch());
    h.listLoaded.set(true);

    h.service.retry();
    expect(h.service.retrying()).toBe(true);

    h.grantsLoading.set(false);
    grants.next();
    // Handoff: grants settled, list fetch started inside the callback — no dip to false.
    expect(h.service.retrying()).toBe(true);

    h.landFirstPage();
    expect(h.service.retrying()).toBe(false);
  });

  // `orgNavigation.loading` is one flag for every list fetch; a switcher search must not mark Retry busy.
  it('retrying ignores list activity that no retry started', () => {
    h.startListFetch();

    expect(h.service.retrying()).toBe(false);
  });

  // After Retry's own first page lands, a scroll reuses the generation (next pages never bump it) and
  // raises `loading` again — that is the viewer paging, not Retry, so Retry stays idle.
  it('retrying stays false while the viewer pages the list after a completed retry', () => {
    h.refreshList.mockImplementation(() => h.startListFetch());
    h.listLoaded.set(true);

    h.service.retry();
    h.landFirstPage();
    expect(h.service.retrying()).toBe(false);

    h.listLoading.set(true);
    expect(h.service.retrying()).toBe(false);
  });

  it('retrying stays false for a new list fetch after a completed retry', () => {
    h.refreshList.mockImplementation(() => h.startListFetch());
    h.listLoaded.set(true);

    h.service.retry();
    h.landFirstPage();

    h.startListFetch();
    expect(h.service.retrying()).toBe(false);
  });

  // A search that supersedes Retry's own fetch keeps `loading` true for the search; Retry is released
  // at once rather than reading busy until the search settles.
  it('releases Retry as soon as a switcher search supersedes its list fetch', () => {
    h.refreshList.mockImplementation(() => h.startListFetch());
    h.listLoaded.set(true);

    h.service.retry();
    expect(h.service.retrying()).toBe(true);

    h.startListFetch();
    expect(h.service.retrying()).toBe(false);
  });

  // A second Retry before the first page lands starts a newer fetch; only that fetch's first page
  // releases it (the navigation service drops the superseded page before recording a landing).
  it('retrying stays true across back-to-back retries until the newest first page lands', () => {
    h.refreshList.mockImplementation(() => h.startListFetch());
    h.listLoaded.set(true);

    h.service.retry();
    expect(h.service.retrying()).toBe(true);

    h.service.retry();
    expect(h.refreshList).toHaveBeenCalledTimes(2);
    expect(h.service.retrying()).toBe(true);

    h.landFirstPage();
    expect(h.service.retrying()).toBe(false);
  });

  it('retry leaves a list that was never requested alone even after the grants answer', () => {
    const grants = new Subject<void>();
    h.refresh.mockReturnValue(grants.asObservable());

    h.service.retry();
    grants.next();

    expect(h.refreshList).not.toHaveBeenCalled();
  });
});

// The head the dead end shares with the page — `holdsAnything` is the only input the callers differ on.
describe('OrgLensEmptyStateService.classifyLookup', () => {
  let h: Harness;

  beforeEach(() => {
    h = setup();
  });

  it('answers null for a clean lookup', () => {
    expect(h.service.classifyLookup(false)).toBeNull();
    expect(h.service.classifyLookup(true)).toBeNull();
  });

  it('answers could-not-load for a failed lookup whatever the caller holds', () => {
    h.lookupOutcome.set('failed');
    h.staffCheck.set('failed');

    expect(h.service.classifyLookup(false)).toBe('could-not-load');
    expect(h.service.classifyLookup(true)).toBe('could-not-load');
  });

  it('answers could-not-load for a partial lookup only when the caller holds nothing', () => {
    h.lookupOutcome.set('partial');

    expect(h.service.classifyLookup(false)).toBe('could-not-load');
    expect(h.service.classifyLookup(true)).toBeNull();
  });

  it('answers staff-check-failed for a failed team check on a loaded roster', () => {
    h.staffCheck.set('failed');

    expect(h.service.classifyLookup(false)).toBe('staff-check-failed');
    expect(h.service.classifyLookup(true)).toBe('staff-check-failed');
  });
});

// #2961 — an LF contractor the server refuses. The rule keys on the read gate's answer for the selected
// organization, never on the roster, so FGA-only readers (key-contact auditors) keep their page.
describe('OrgLensEmptyStateService.pageState — contractor-no-grant (#2961)', () => {
  let h: Harness;

  beforeEach(() => {
    h = setup();
    h.isContractor.set(true);
  });

  it('tells a contractor with nothing selected and nothing held why, instead of the employee no-organization copy', () => {
    expect(h.service.pageState()).toBe('contractor-no-grant');

    h.isContractor.set(false);
    expect(h.service.pageState()).toBe('no-organization');
  });

  it('asks the read gate about a persona-seeded organization and shows the state only once it refuses', () => {
    h.hasOrgSelectorAccess.set(true);
    h.selectedAccount.set(account(OTHER));
    TestBed.tick();

    expect(h.readCheck).toHaveBeenCalledWith(OTHER);
    // Unanswered: a skeleton, never the zero-metric overview.
    expect(h.service.settled()).toBe(false);

    h.readAnswers[0].next(false);
    expect(h.service.settled()).toBe(true);
    expect(h.service.pageState()).toBe('contractor-no-grant');
  });

  // M3 — the read gate refuses a CLA-only organization by design; the CLA routes admit it.
  it('renders the page for an organization the contractor reaches as its CLA Manager, without asking the read gate', () => {
    h.hasOrgSelectorAccess.set(true);
    h.claOnlyUids.set(new Set([OTHER]));
    h.selectedAccount.set(account(OTHER));
    TestBed.tick();

    expect(h.readCheck).not.toHaveBeenCalled();
    expect(h.service.settled()).toBe(true);
    expect(h.service.pageState()).toBeNull();
  });

  it('renders the page when the read gate admits the organization (for example a key-contact auditor)', () => {
    h.hasOrgSelectorAccess.set(true);
    h.selectedAccount.set(account(OTHER));
    TestBed.tick();

    h.readAnswers[0].next(true);
    expect(h.service.settled()).toBe(true);
    expect(h.service.pageState()).toBeNull();
  });

  // The probe answer counts only for the organization it was asked about: switching A → B before A
  // answers must wait for B, and a late answer for A must decide nothing.
  it('never lets an answer for one organization decide another', () => {
    h.hasOrgSelectorAccess.set(true);
    h.selectedAccount.set(account(OTHER));
    TestBed.tick();
    h.selectedAccount.set(account(HELD + '-b'));
    TestBed.tick();

    expect(h.readCheck).toHaveBeenLastCalledWith(HELD + '-b');
    expect(h.service.settled()).toBe(false);

    h.readAnswers[0].next(false);
    expect(h.service.settled()).toBe(false);
    expect(h.service.pageState()).toBeNull();

    h.readAnswers[1].next(true);
    expect(h.service.settled()).toBe(true);
    expect(h.service.pageState()).toBeNull();
  });

  // Between a selection change and the probe restarting, the probe still holds the previous answer.
  it('does not apply the previous organization\u2019s refusal to a newly selected one', () => {
    h.hasOrgSelectorAccess.set(true);
    h.selectedAccount.set(account(OTHER));
    TestBed.tick();
    h.readAnswers[0].next(false);
    expect(h.service.pageState()).toBe('contractor-no-grant');

    // No tick: the new organization is selected but its read check has not started yet.
    h.selectedAccount.set(account(HELD + '-b'));
    expect(h.service.settled()).toBe(false);
    expect(h.service.pageState()).toBeNull();
  });

  // An FGA-only reader (key-contact auditor) can reach an organization through a deep link with no roster
  // row and no persona seed; the gate's admission must not fall through to the employee no-organization copy.
  it('keeps the page for an admitted contractor who holds nothing in the roster', () => {
    h.hasOrgSelectorAccess.set(false);
    h.selectedAccount.set(account(OTHER));
    TestBed.tick();

    h.readAnswers[0].next(true);
    expect(h.service.pageState()).toBeNull();
  });

  // #4314 — the probe fires for anyone with no switcher access, an admitted contractor included, but
  // their page is settled at rule 5. Waiting would hold them on a skeleton for an answer rule 6 never
  // reads, while CDP and Snowflake run.
  it('does not hold an admitted contractor on the skeleton for the employer probe', () => {
    h.hasOrgSelectorAccess.set(false);
    h.selectedAccount.set(account(OTHER));
    h.affiliationPending.set(true);
    TestBed.tick();

    h.readAnswers[0].next(true);

    expect(h.service.settled()).toBe(true);
    expect(h.service.pageState()).toBeNull();
  });

  it('does not hold a refused contractor on the skeleton for the employer probe', () => {
    h.affiliationPending.set(true);

    // Nothing selected and nothing held: rule 5 refuses without asking the gate.
    expect(h.service.settled()).toBe(true);
    expect(h.service.pageState()).toBe<OrgLensEmptyStateName>('contractor-no-grant');
  });

  // An outage state carries the Retry that gets the caller out of it; holding it behind an unrelated
  // lookup hides the control, and the employer answer cannot change which state they see.
  it('does not hold a lookup outage behind the employer probe', () => {
    h.isContractor.set(false);
    h.affiliationPending.set(true);
    h.lookupOutcome.set('failed');

    expect(h.service.settled()).toBe(true);
    expect(h.service.pageState()).toBe<OrgLensEmptyStateName>('could-not-load');
  });

  it('does not hold a failed staff check behind the employer probe', () => {
    h.isContractor.set(false);
    h.affiliationPending.set(true);
    h.staffCheck.set('failed');

    expect(h.service.settled()).toBe(true);
    expect(h.service.pageState()).toBe<OrgLensEmptyStateName>('staff-check-failed');
  });

  // The dead end picks among staff/outage/contractor/unheld states; none reads the employer answer,
  // and waiting would hide an already-decided `no-access` and its support action behind a CDP call.
  it('is ready for the dead end while the employer probe is still pending', () => {
    h.isContractor.set(false);
    h.affiliationPending.set(true);

    expect(h.service.deadEndReady()).toBe(true);
    // The Org pages that gate on `settled` do read it, so they stay on the skeleton.
    expect(h.service.settled()).toBe(false);
  });

  it('still waits for the caller org list on the dead end when they have switcher access', () => {
    h.hasOrgSelectorAccess.set(true);
    h.isContractor.set(false);

    expect(h.service.deadEndReady()).toBe(false);

    h.listLoaded.set(true);
    expect(h.service.deadEndReady()).toBe(true);
  });

  it('still holds the dead end for the shared bootstrap', () => {
    h.isContractor.set(false);
    h.personaLoaded.set(false);

    expect(h.service.deadEndReady()).toBe(false);
  });

  it('still holds the skeleton for a caller whose page decision reads the employer answer', () => {
    h.isContractor.set(false);
    h.affiliationPending.set(true);

    expect(h.service.settled()).toBe(false);
    expect(h.service.pageState()).toBeNull();
  });

  it('does not hold a caller who holds the selection for the employer probe', () => {
    h.selectedAccount.set(account(HELD));
    h.writerSet.set(new Set([HELD]));
    h.isContractor.set(false);
    h.affiliationPending.set(true);

    expect(h.service.settled()).toBe(true);
  });

  // A contractor who holds organizations but has no selection yet is waiting for the default selection,
  // not refused: no state, and nothing to ask the gate about.
  it('shows nothing for a contractor who holds organizations while the default selection is pending', () => {
    h.hasOrgSelectorAccess.set(true);
    TestBed.tick();

    expect(h.service.pageState()).toBeNull();
    expect(h.readCheck).not.toHaveBeenCalled();
  });

  // An admitted contractor with no switcher access never starts the org list; the page must not wait for it.
  it('is page-ready for an admitted contractor with no switcher access, without the org list', () => {
    h.hasOrgSelectorAccess.set(false);
    h.selectedAccount.set(account(OTHER));
    TestBed.tick();
    expect(h.service.pageReady()).toBe(false);

    h.readAnswers[0].next(true);
    expect(h.listLoaded()).toBe(false);
    expect(h.service.pageReady()).toBe(true);
  });

  it('still waits for the org list when the caller has switcher access', () => {
    h.hasOrgSelectorAccess.set(true);
    h.writerSet.set(new Set([HELD]));
    h.selectedAccount.set(account(HELD));

    expect(h.service.pageReady()).toBe(false);
    h.listLoaded.set(true);
    expect(h.service.pageReady()).toBe(true);
  });

  it('never probes an organization the contractor holds through an explicit grant', () => {
    h.hasOrgSelectorAccess.set(true);
    h.writerSet.set(new Set([HELD]));
    h.selectedAccount.set(account(HELD));
    TestBed.tick();

    expect(h.readCheck).not.toHaveBeenCalled();
    expect(h.service.pageState()).toBeNull();
  });

  it('keeps the outage states ahead of it', () => {
    h.lookupOutcome.set('failed');
    expect(h.service.pageState()).toBe('could-not-load');

    h.lookupOutcome.set('ok');
    h.staffCheck.set('failed');
    expect(h.service.pageState()).toBe('staff-check-failed');
  });
});

describe('OrgLensEmptyStateService — a selection the CLA-only rows have not classified yet', () => {
  let h: Harness;

  beforeEach(() => {
    h = setup();
    h.hasOrgSelectorAccess.set(true);
    h.writerSet.set(new Set([HELD]));
    h.listLoaded.set(true);
    h.selectionUndecided.set(true);
    h.selectedAccount.set(account(OTHER));
  });

  it('holds the page until the rows mark the selection CLA-only, then renders it', () => {
    expect(h.service.settled()).toBe(false);
    expect(h.service.pageReady()).toBe(false);
    expect(h.service.pageState()).toBeNull();

    h.claOnlyUids.set(new Set([OTHER]));
    h.selectionUndecided.set(false);

    expect(h.service.pageReady()).toBe(true);
    expect(h.service.pageState()).toBeNull();
  });

  it('holds the page until the rows answer when the selection turns out not to be CLA-only', () => {
    expect(h.service.pageReady()).toBe(false);

    h.selectionUndecided.set(false);

    expect(h.service.pageReady()).toBe(true);
  });

  it('never holds a selection the caller already holds', () => {
    h.selectedAccount.set(account(HELD));

    expect(h.service.pageReady()).toBe(true);
  });

  it('holds the page on a cookie-only pin until the rows answer, with no account selected yet (#5804)', () => {
    h.selectedAccount.set(account(''));
    h.firstPagePinnedUid.set(OTHER);

    expect(h.service.settled()).toBe(false);
    expect(h.service.pageReady()).toBe(false);

    h.claOnlyUids.set(new Set([OTHER]));
    h.selectedAccount.set(account(OTHER));
    h.selectionUndecided.set(false);

    expect(h.service.pageReady()).toBe(true);
    expect(h.service.pageState()).toBeNull();
  });

  it('does not hold the page with no account selected and no pin', () => {
    h.selectedAccount.set(account(''));

    expect(h.service.pageReady()).toBe(true);
  });

  it('shows a contractor no refusal, and asks the read gate nothing, for a company the rows then mark CLA-only', () => {
    h.isContractor.set(true);
    TestBed.tick();

    expect(h.readCheck).not.toHaveBeenCalled();
    expect(h.service.pageState()).toBeNull();

    h.claOnlyUids.set(new Set([OTHER]));
    h.selectionUndecided.set(false);
    TestBed.tick();

    expect(h.readCheck).not.toHaveBeenCalled();
    expect(h.service.settled()).toBe(true);
    expect(h.service.pageState()).toBeNull();
  });

  it('asks the read gate only once the rows have answered without the selection', () => {
    h.isContractor.set(true);
    TestBed.tick();
    expect(h.readCheck).not.toHaveBeenCalled();

    h.selectionUndecided.set(false);
    TestBed.tick();

    expect(h.readCheck).toHaveBeenCalledWith(OTHER);
    h.readAnswers[0].next(false);
    expect(h.service.pageState()).toBe('contractor-no-grant');
  });

  it('holds a contractor on the skeleton before the first list page lands, and asks the read gate nothing', () => {
    h.listLoaded.set(false);
    h.isContractor.set(true);
    TestBed.tick();

    expect(h.service.settled()).toBe(false);
    expect(h.readCheck).not.toHaveBeenCalled();
    expect(h.service.pageState()).toBeNull();
  });
});

describe('OrgLensEmptyStateService — all employee view and full-access readers (#5845)', () => {
  let h: Harness;

  beforeEach(() => {
    h = setup();
    h.selectedAccount.set(account(OTHER));
  });

  it('renders the page, not an empty state, for a company the caller reaches only as an employee', () => {
    expect(h.service.pageState()).toBe('no-organization');

    h.employeeViewOrgUids.set(new Set([OTHER]));

    expect(h.service.pageState()).toBeNull();
  });

  it('renders the page for a company read at full width through the authorizer alone', () => {
    expect(h.service.pageState()).toBe('no-organization');

    h.fullAccessOrgUids.set(new Set([OTHER]));

    expect(h.service.pageState()).toBeNull();
  });

  it.each([
    ['an employee-view company', 'employee'],
    ['a full-access company', 'full'],
  ])('keeps the Retry notice for %s when the lookup of what the caller holds failed', (_label, kind) => {
    if (kind === 'employee') h.employeeViewOrgUids.set(new Set([OTHER]));
    else h.fullAccessOrgUids.set(new Set([OTHER]));
    h.claLookupFailed.set(true);

    expect(h.service.pageState()).toBeNull();
    expect(h.service.listIncomplete()).toBe(true);
  });

  it('does not show the Retry notice for an employee-view company when nothing failed', () => {
    h.employeeViewOrgUids.set(new Set([OTHER]));

    expect(h.service.listIncomplete()).toBe(false);
  });

  // Cursor (PR #4319): rule 1 renders the page for these readers whatever the employer answer is, so
  // neither the probe nor the post-edit member-verdict re-ask may hold them on the skeleton. The
  // four-way rule-1 test is shared (`pageRendersForCaller`) precisely so the two cannot drift.
  it.each([
    ['an employee-view company', 'employee'],
    ['a full-access company', 'full'],
  ])('settles for %s without waiting on the employer probe', (_label, kind) => {
    if (kind === 'employee') h.employeeViewOrgUids.set(new Set([OTHER]));
    else h.fullAccessOrgUids.set(new Set([OTHER]));
    h.affiliationPending.set(true);

    expect(h.service.settled()).toBe(true);
    expect(h.service.pageState()).toBeNull();
  });

  it.each([
    ['an employee-view company', 'employee'],
    ['a full-access company', 'full'],
  ])('settles for %s while the member verdict is being re-asked', (_label, kind) => {
    if (kind === 'employee') h.employeeViewOrgUids.set(new Set([OTHER]));
    else h.fullAccessOrgUids.set(new Set([OTHER]));
    h.memberVerdictRefreshing.set(true);

    expect(h.service.settled()).toBe(true);
    expect(h.service.pageState()).toBeNull();
  });

  it('does not let the signals for another company open this one', () => {
    h.fullAccessOrgUids.set(new Set([HELD]));
    h.employeeViewOrgUids.set(new Set([HELD]));

    expect(h.service.pageState()).toBe('no-organization');
  });

  describe('for an LF contractor', () => {
    beforeEach(() => {
      h.isContractor.set(true);
      h.hasOrgSelectorAccess.set(true);
    });

    it('asks the read gate for an unheld company', () => {
      TestBed.tick();

      expect(h.readCheck).toHaveBeenCalledWith(OTHER);
    });

    it.each([
      ['an employee-view company', 'employee'],
      ['a full-access company', 'full'],
    ])('does not probe the read gate for %s, and renders the page', (_label, kind) => {
      if (kind === 'employee') h.employeeViewOrgUids.set(new Set([OTHER]));
      else h.fullAccessOrgUids.set(new Set([OTHER]));
      TestBed.tick();

      expect(h.readCheck).not.toHaveBeenCalled();
      expect(h.service.settled()).toBe(true);
      expect(h.service.pageState()).toBeNull();
    });
  });
});
