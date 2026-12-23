// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { provideRouter } from '@angular/router';
import { CommitteeMembersService } from '@modules/dashboards/org/org-people/services/committee-members.service';
import { AccountContextService } from '@services/account-context.service';
import { CdpCompanyContextService } from '@services/cdp-company-context.service';
import { PersonDetailDrawerService } from '@services/person-detail-drawer.service';
import type { CommitteeMemberAssignment, CommitteeMemberPerson, OrgPeopleCommitteeMembersResponse } from '@lfx-one/shared/interfaces';
import { signal } from '@angular/core';
import { NEVER, of, Subject, throwError } from 'rxjs';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { GroupSeatHoldersDrawerComponent } from './group-seat-holders-drawer.component';

function person(overrides: Partial<CommitteeMemberPerson> = {}): CommitteeMemberPerson {
  return { email: 'jane@example.org', firstName: 'Jane', lastName: 'Doe', fullName: 'Jane Doe', jobTitle: null, initials: 'JD', ...overrides };
}

function assignment(overrides: Partial<CommitteeMemberAssignment> = {}): CommitteeMemberAssignment {
  return {
    seatId: 'seat-1',
    memberUid: 'seat-1',
    committeeUid: 'c-1',
    committeeName: 'Steering Committee',
    committeeCategory: 'Committee',
    projectUid: 'p-1',
    foundationSlug: 'cncf',
    foundationName: 'CNCF',
    role: 'Chair',
    votingStatus: 'Voting Rep',
    appointedBy: 'Membership Entitlement',
    isOrgEditable: true,
    reason: null,
    person: person(),
    ...overrides,
  };
}

function response(assignments: CommitteeMemberAssignment[]): OrgPeopleCommitteeMembersResponse {
  return { orgUid: 'org-1', assignments, stats: { individualCount: assignments.length, committeeCount: 1, foundationsCovered: 1 } };
}

describe('GroupSeatHoldersDrawerComponent', () => {
  let fixture: ComponentFixture<GroupSeatHoldersDrawerComponent>;
  let getCommitteeMembers: ReturnType<typeof vi.fn>;
  let drawerOpen: ReturnType<typeof vi.fn>;

  // p-drawer renders into document.body, not the fixture host, and a previous test's overlay
  // otherwise survives into the next one — mirrors event-detail-drawer.component.spec.ts.
  // restoreAllMocks undoes the console.error spies a couple of tests below install — without it
  // those spies leak into every later test in the file and silently swallow real console errors.
  afterEach(() => {
    fixture?.destroy();
    document.body.innerHTML = '';
    vi.restoreAllMocks();
  });

  const CDP_ID = '3f2504e0-4f89-41d3-9a0c-0305e82c3301';

  async function setup(impl: ReturnType<typeof vi.fn>, options: { cdp?: boolean } = {}): Promise<void> {
    getCommitteeMembers = impl;
    drawerOpen = vi.fn();

    TestBed.resetTestingModule();
    await TestBed.configureTestingModule({
      imports: [GroupSeatHoldersDrawerComponent],
      providers: [
        { provide: CommitteeMembersService, useValue: { getCommitteeMembers } },
        { provide: PersonDetailDrawerService, useValue: { open: drawerOpen } },
        {
          provide: AccountContextService,
          useValue: { selectedAccount: signal({ accountId: 'acc-1', accountName: 'Acme', membershipTier: '', uid: 'org-1' }) },
        },
        provideNoopAnimations(),
        provideRouter([]),
      ],
    }).compileComponents();

    if (options.cdp) {
      const context = TestBed.inject(CdpCompanyContextService);
      context.enter(CDP_ID);
      context.settle(CDP_ID, {
        state: 'ok',
        company: { cdpId: CDP_ID, name: 'Solo Co', lastActiveMonth: '2026-11', creditEligible: true },
        sections: [],
      });
    }

    fixture = TestBed.createComponent(GroupSeatHoldersDrawerComponent);
  }

  async function open(orgUid: string, committeeUid: string, groupName = 'Storage Working Group'): Promise<void> {
    fixture.componentRef.setInput('orgUid', orgUid);
    fixture.componentRef.setInput('committeeUid', committeeUid);
    fixture.componentRef.setInput('groupName', groupName);
    fixture.componentRef.setInput('visible', true);
    await fixture.whenStable();
    fixture.detectChanges();
  }

  function text(): string {
    return document.body.textContent ?? '';
  }

  // Normalized + exact, not a substring `.toContain` — the wording is singular/plural sensitive
  // ("1 seat holder" vs "1 seat holders"), and a substring check on the singular form stays green
  // even if the code always renders the plural.
  function subtitleText(): string {
    return (document.querySelector('[data-testid="group-seat-holders-drawer-subtitle"]')?.textContent ?? '').replace(/\s+/g, ' ').trim();
  }

  function rowNames(): string[] {
    return Array.from(document.querySelectorAll('[data-testid^="group-seat-holder-"]')).map((li) => li.textContent?.trim() ?? '');
  }

  function statusMessage(): string | null {
    return document.querySelector('[data-testid="group-seat-holders-drawer-status"]')?.textContent?.trim() ?? null;
  }

  it('does not fetch until the drawer is opened', async () => {
    await setup(vi.fn().mockReturnValue(of(response([]))));

    fixture.componentRef.setInput('orgUid', 'org-1');
    fixture.componentRef.setInput('committeeUid', 'c-1');
    await fixture.whenStable();

    expect(getCommitteeMembers).not.toHaveBeenCalled();
  });

  it('filters the roster to the requested committee', async () => {
    await setup(
      vi
        .fn()
        .mockReturnValue(
          of(
            response([
              assignment({ seatId: 's-1', committeeUid: 'c-1', person: person({ fullName: 'Jane Doe' }) }),
              assignment({ seatId: 's-2', committeeUid: 'c-2', person: person({ email: 'john@example.org', fullName: 'John Smith' }) }),
            ])
          )
        )
    );

    await open('org-1', 'c-1');

    expect(text()).toContain('Jane Doe');
    expect(text()).not.toContain('John Smith');
  });

  it('fetches once per org and reuses the cached roster for a different committee', async () => {
    await setup(
      vi
        .fn()
        .mockReturnValue(
          of(
            response([
              assignment({ committeeUid: 'c-1', person: person({ fullName: 'Jane Doe' }) }),
              assignment({ seatId: 's-2', committeeUid: 'c-2', person: person({ email: 'john@example.org', fullName: 'John Smith' }) }),
            ])
          )
        )
    );

    await open('org-1', 'c-1');
    expect(getCommitteeMembers).toHaveBeenCalledTimes(1);
    expect(text()).toContain('Jane Doe');
    expect(text()).not.toContain('John Smith');

    fixture.componentRef.setInput('committeeUid', 'c-2');
    await fixture.whenStable();
    fixture.detectChanges();

    // No second fetch, but the cached roster still gets re-filtered to the new committee — proves
    // the cache-reuse path actually serves the right rows, not just that it skips the HTTP call.
    expect(getCommitteeMembers).toHaveBeenCalledTimes(1);
    expect(text()).toContain('John Smith');
    expect(text()).not.toContain('Jane Doe');
  });

  it('refetches when the org changes, so a switched-to org never renders the previous org roster', async () => {
    await setup(
      vi
        .fn()
        .mockReturnValueOnce(of(response([assignment({ committeeUid: 'c-1', person: person({ fullName: 'Org One Person' }) })])))
        .mockReturnValueOnce(of(response([assignment({ committeeUid: 'c-1', person: person({ fullName: 'Org Two Person' }) })])))
    );

    await open('org-1', 'c-1');
    expect(text()).toContain('Org One Person');

    fixture.componentRef.setInput('orgUid', 'org-2');
    await fixture.whenStable();
    fixture.detectChanges();

    expect(getCommitteeMembers).toHaveBeenCalledTimes(2);
    expect(text()).toContain('Org Two Person');
    expect(text()).not.toContain('Org One Person');
  });

  // shareReplay(1)'s default refCount:false keeps org-1's underlying fetch subscribed even after
  // switchMap moves on to org-2 — so a slow org-1 failure can still land after the switch. Its
  // catchError guard (`if (this.cache?.orgUid === orgUid)`) must recognize it's stale and leave
  // org-2's cache entry alone; without the guard this would null out the org-2 entry currently in
  // `this.cache`, forcing an unnecessary refetch on the next open.
  it("does not let a stale, since-superseded org's fetch failure clobber the current org's cache", async () => {
    const orgOneSubject = new Subject<OrgPeopleCommitteeMembersResponse>();
    const orgTwoSubject = new Subject<OrgPeopleCommitteeMembersResponse>();
    const impl = vi.fn((orgUid: string) => (orgUid === 'org-1' ? orgOneSubject.asObservable() : orgTwoSubject.asObservable()));
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    await setup(impl as unknown as ReturnType<typeof vi.fn>);

    await open('org-1', 'c-1');
    expect(impl).toHaveBeenCalledTimes(1);

    fixture.componentRef.setInput('orgUid', 'org-2');
    await fixture.whenStable();
    expect(impl).toHaveBeenCalledTimes(2);

    // Org-1's now-orphaned fetch fails after the switch away from it.
    orgOneSubject.error(new Error('stale org-1 failure'));
    await fixture.whenStable();

    orgTwoSubject.next(response([assignment({ committeeUid: 'c-1', person: person({ fullName: 'Org Two Person' }) })]));
    orgTwoSubject.complete();
    await fixture.whenStable();
    fixture.detectChanges();

    expect(text()).toContain('Org Two Person');
    expect(document.querySelector('[data-testid="group-seat-holders-drawer-error"]')).toBeNull();

    // Close and reopen for the same (org-2) committee — a third call would mean the stale org-1
    // failure wrongly nulled org-2's cache entry.
    fixture.componentRef.setInput('visible', false);
    await fixture.whenStable();
    fixture.componentRef.setInput('visible', true);
    await fixture.whenStable();
    fixture.detectChanges();

    expect(impl).toHaveBeenCalledTimes(2);
  });

  // The success-path counterpart to the failure-guard test above — same race (a superseded org's
  // shareReplay(1) source, still subscribed under refCount:false, resolves after the switch), but
  // landing as a SUCCESS instead of an error. Without a cache-entry-identity guard on the success tap
  // (mirroring the one the catchError branch already had), org-1's late roster would silently
  // overwrite fullOrgAssignments, corrupting onPersonClick()'s governanceSeats for org-2's person even
  // though the visible list (a separately-scoped fetch) still correctly shows org-2's roster.
  it("does not let a stale, since-superseded org's late SUCCESS overwrite the current org's fullOrgAssignments", async () => {
    const orgOneSubject = new Subject<OrgPeopleCommitteeMembersResponse>();
    const orgTwoSubject = new Subject<OrgPeopleCommitteeMembersResponse>();
    const impl = vi.fn((orgUid: string) => (orgUid === 'org-1' ? orgOneSubject.asObservable() : orgTwoSubject.asObservable()));
    await setup(impl as unknown as ReturnType<typeof vi.fn>);

    await open('org-1', 'c-1');
    expect(impl).toHaveBeenCalledTimes(1);

    fixture.componentRef.setInput('orgUid', 'org-2');
    await fixture.whenStable();
    expect(impl).toHaveBeenCalledTimes(2);

    // Org-2 (the current org) resolves first.
    orgTwoSubject.next(
      response([assignment({ seatId: 's-2', committeeUid: 'c-1', person: person({ fullName: 'Org Two Person', email: 'two@example.org' }) })])
    );
    orgTwoSubject.complete();
    await fixture.whenStable();
    fixture.detectChanges();

    // Org-1's now-orphaned fetch resolves late, after the switch away from it.
    orgOneSubject.next(
      response([assignment({ seatId: 's-1', committeeUid: 'c-1', person: person({ fullName: 'Org One Person', email: 'one@example.org' }) })])
    );
    orgOneSubject.complete();
    await fixture.whenStable();

    document.querySelector<HTMLElement>('[data-testid^="seat-holder-person-"]')!.click();

    expect(drawerOpen).toHaveBeenCalledTimes(1);
    const call = drawerOpen.mock.calls[0][0];
    expect(call.name).toBe('Org Two Person');
    expect(call.governanceSeats).toHaveLength(1);
  });

  it('renders the empty state when no assignment matches the committee', async () => {
    await setup(vi.fn().mockReturnValue(of(response([assignment({ committeeUid: 'other-committee' })]))));

    await open('org-1', 'c-1');

    expect(document.querySelector('[data-testid="group-seat-holders-drawer-empty"]')).toBeTruthy();
    expect(document.querySelector('[data-testid="group-seat-holders-drawer-error"]')).toBeNull();
  });

  it('shows a distinct error state on fetch failure and logs it', async () => {
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    await setup(vi.fn().mockReturnValue(throwError(() => new Error('boom'))));

    await open('org-1', 'c-1');

    expect(document.querySelector('[data-testid="group-seat-holders-drawer-error"]')).toBeTruthy();
    expect(document.querySelector('[data-testid="group-seat-holders-drawer-empty"]')).toBeNull();
    expect(errorSpy).toHaveBeenCalled();
  });

  it('retries the fetch on the next open after a failure', async () => {
    const impl = vi
      .fn()
      .mockReturnValueOnce(throwError(() => new Error('boom')))
      .mockReturnValueOnce(of(response([assignment({ committeeUid: 'c-1' })])));
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    await setup(impl);

    await open('org-1', 'c-1');
    expect(document.querySelector('[data-testid="group-seat-holders-drawer-error"]')).toBeTruthy();

    fixture.componentRef.setInput('visible', false);
    await fixture.whenStable();
    fixture.detectChanges();
    fixture.componentRef.setInput('visible', true);
    await fixture.whenStable();
    fixture.detectChanges();

    expect(impl).toHaveBeenCalledTimes(2);
    expect(document.querySelector('[data-testid="group-seat-holders-drawer-error"]')).toBeNull();
  });

  it('the "Try again" button in the error state retries the fetch without closing the drawer', async () => {
    const impl = vi
      .fn()
      .mockReturnValueOnce(throwError(() => new Error('boom')))
      .mockReturnValueOnce(of(response([assignment({ committeeUid: 'c-1' })])));
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    await setup(impl);

    await open('org-1', 'c-1');
    const retryButton = document.querySelector('[data-testid="group-seat-holders-drawer-retry"]') as HTMLButtonElement | null;
    expect(retryButton).toBeTruthy();

    retryButton!.click();
    await fixture.whenStable();
    fixture.detectChanges();

    expect(impl).toHaveBeenCalledTimes(2);
    expect(document.querySelector('[data-testid="group-seat-holders-drawer-error"]')).toBeNull();
    expect(subtitleText()).toBe('1 seat holder');
  });

  it('stays in the error state across a retry that also fails, and a later retry can still recover', async () => {
    const impl = vi
      .fn()
      .mockReturnValueOnce(throwError(() => new Error('first failure')))
      .mockReturnValueOnce(throwError(() => new Error('second failure')))
      .mockReturnValueOnce(of(response([assignment({ committeeUid: 'c-1' })])));
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    await setup(impl);

    await open('org-1', 'c-1');
    expect(document.querySelector('[data-testid="group-seat-holders-drawer-error"]')).toBeTruthy();
    expect(statusMessage()).toBe('Unable to load seat holders.');

    let retryButton = document.querySelector('[data-testid="group-seat-holders-drawer-retry"]') as HTMLButtonElement | null;
    retryButton!.click();
    await fixture.whenStable();
    fixture.detectChanges();

    expect(impl).toHaveBeenCalledTimes(2);
    expect(document.querySelector('[data-testid="group-seat-holders-drawer-error"]')).toBeTruthy();
    expect(statusMessage()).toBe('Unable to load seat holders.');

    // A third retry succeeds — the error -> error transition didn't leave the pipeline stuck.
    retryButton = document.querySelector('[data-testid="group-seat-holders-drawer-retry"]') as HTMLButtonElement | null;
    retryButton!.click();
    await fixture.whenStable();
    fixture.detectChanges();

    expect(impl).toHaveBeenCalledTimes(3);
    expect(document.querySelector('[data-testid="group-seat-holders-drawer-error"]')).toBeNull();
  });

  // The single persistent role="status" region is the only signal a screen-reader user gets that
  // a retry changed anything — the button they activated is removed from the DOM either way, and
  // a repeat error looks identical to the first one without reading it.
  it('announces the loaded count through the persistent status region after a successful retry', async () => {
    const impl = vi
      .fn()
      .mockReturnValueOnce(throwError(() => new Error('boom')))
      .mockReturnValueOnce(of(response([assignment({ committeeUid: 'c-1' })])));
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    await setup(impl);

    await open('org-1', 'c-1');
    expect(statusMessage()).toBe('Unable to load seat holders.');

    (document.querySelector('[data-testid="group-seat-holders-drawer-retry"]') as HTMLButtonElement).click();
    await fixture.whenStable();
    fixture.detectChanges();

    expect(statusMessage()).toBe('1 seat holder loaded.');
  });

  it('announces the loading state through the persistent status region', async () => {
    await setup(vi.fn().mockReturnValue(NEVER));

    await open('org-1', 'c-1');

    expect(statusMessage()).toBe('Loading seat holders…');
  });

  it('shows a blank "Seat holders" placeholder while the fetch is pending', async () => {
    await setup(vi.fn().mockReturnValue(NEVER));

    await open('org-1', 'c-1');

    expect(subtitleText()).toBe('Seat holders');
  });

  it('shows a blank "Seat holders" placeholder on error too, not a stale count', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    await setup(vi.fn().mockReturnValue(throwError(() => new Error('boom'))));

    await open('org-1', 'c-1');

    expect(document.querySelector('[data-testid="group-seat-holders-drawer-error"]')).toBeTruthy();
    expect(subtitleText()).toBe('Seat holders');
  });

  it('shows the loaded row count once settled', async () => {
    await setup(
      vi
        .fn()
        .mockReturnValue(
          of(
            response([
              assignment({ seatId: 's-1', committeeUid: 'c-1', person: person({ fullName: 'Jane Doe' }) }),
              assignment({ seatId: 's-2', committeeUid: 'c-1', person: person({ email: 'john@example.org', fullName: 'John Smith' }) }),
            ])
          )
        )
    );

    await open('org-1', 'c-1');

    expect(subtitleText()).toBe('2 seat holders');
  });

  // org_seat_count (the row's badge) dedupes by email server-side, so a person holding two seats
  // on the same committee counts once there — the drawer's list must match, both in the header
  // count and in the rendered rows, or the row's "1 seat" and the drawer's "2 seat holders" (plus
  // two identical-looking rows) would read as a bug rather than the same fact stated twice.
  it('groups multiple assignments for the same person into one row with both roles joined', async () => {
    await setup(
      vi
        .fn()
        .mockReturnValue(
          of(
            response([
              assignment({ seatId: 's-1', committeeUid: 'c-1', role: 'Chair' }),
              assignment({ seatId: 's-2', committeeUid: 'c-1', role: 'Member', memberUid: 'seat-2' }),
            ])
          )
        )
    );

    await open('org-1', 'c-1');

    expect(subtitleText()).toBe('1 seat holder');
    const names = rowNames();
    expect(names).toHaveLength(1);
    expect(names[0]).toContain('Jane Doe');
    expect(names[0]).toContain('Chair, Member');
  });

  it('sorts the joined role label alphabetically, independent of upstream seat order', async () => {
    await setup(
      vi.fn().mockReturnValue(
        of(
          response([
            // Deliberately reversed alphabetical order — the merged label must not just mirror it.
            assignment({ seatId: 's-1', committeeUid: 'c-1', role: 'Vice Chair' }),
            assignment({ seatId: 's-2', committeeUid: 'c-1', role: 'Alternate', memberUid: 'seat-2' }),
          ])
        )
      )
    );

    await open('org-1', 'c-1');

    expect(rowNames()[0]).toContain('Alternate, Vice Chair');
  });

  // Which of a merged person's two seats "wins" for the voting-status pill must not depend on
  // upstream array order — pin it explicitly by putting the non-voting seat first.
  it("prefers a voting seat over a non-voting one when merging a person's voting-status pill", async () => {
    await setup(
      vi
        .fn()
        .mockReturnValue(
          of(
            response([
              assignment({ seatId: 's-1', committeeUid: 'c-1', role: 'Member', votingStatus: 'Non-voting' }),
              assignment({ seatId: 's-2', committeeUid: 'c-1', role: 'Chair', votingStatus: 'Voting Rep', memberUid: 'seat-2' }),
            ])
          )
        )
    );

    await open('org-1', 'c-1');

    expect(text()).toContain('Voting Rep');
    expect(text()).not.toContain('Non-voting');
  });

  // isVotingStatus() alone treats "Observer" as voting (same as "Voting Rep"), so a plain
  // voting/non-voting boolean tie-break would still depend on array order between two seats that
  // are both "voting" by that measure but read differently to a user. Put Observer first so this
  // only passes if the merge ranks by status, not by array order.
  it('prefers a true voting seat over an Observer seat, not just any isVotingStatus() match', async () => {
    await setup(
      vi
        .fn()
        .mockReturnValue(
          of(
            response([
              assignment({ seatId: 's-1', committeeUid: 'c-1', role: 'Alternate', votingStatus: 'Observer' }),
              assignment({ seatId: 's-2', committeeUid: 'c-1', role: 'Chair', votingStatus: 'Voting Rep', memberUid: 'seat-2' }),
            ])
          )
        )
    );

    await open('org-1', 'c-1');

    // Roles always join regardless of merge winner ("Alternate, Chair" is expected here); it's
    // the voting-status pill specifically that must not be "Observer".
    expect(text()).toContain('Voting Rep');
    expect(text()).not.toContain('Observer');
  });

  // These two pin the exact pairs the old bespoke 3-tier rank got wrong: it tied Emeritus with
  // Voting Rep (both mapped to isVotingStatus()=true), and ranked Emeritus ahead of Observer —
  // the reverse of VOTING_STATUS_PRIORITY. Both tests fail under that old rank and pass only
  // under the shared VOTING_STATUS_PRIORITY-driven one.
  it('prefers Voting Rep over Emeritus when merging (not tied, per VOTING_STATUS_PRIORITY)', async () => {
    await setup(
      vi
        .fn()
        .mockReturnValue(
          of(
            response([
              assignment({ seatId: 's-1', committeeUid: 'c-1', role: 'Past Chair', votingStatus: 'Emeritus' }),
              assignment({ seatId: 's-2', committeeUid: 'c-1', role: 'Chair', votingStatus: 'Voting Rep', memberUid: 'seat-2' }),
            ])
          )
        )
    );

    await open('org-1', 'c-1');

    expect(text()).toContain('Voting Rep');
    expect(text()).not.toContain('Emeritus');
  });

  it('prefers Observer over Emeritus when merging (Emeritus ranks below Observer, not above)', async () => {
    await setup(
      vi
        .fn()
        .mockReturnValue(
          of(
            response([
              assignment({ seatId: 's-1', committeeUid: 'c-1', role: 'Past Chair', votingStatus: 'Emeritus' }),
              assignment({ seatId: 's-2', committeeUid: 'c-1', role: 'Alternate', votingStatus: 'Observer', memberUid: 'seat-2' }),
            ])
          )
        )
    );

    await open('org-1', 'c-1');

    expect(text()).toContain('Observer');
    expect(text()).not.toContain('Emeritus');
  });

  it('prefers an unrecognized-but-voting status over an explicit "None" seat when merging', async () => {
    await setup(
      vi
        .fn()
        .mockReturnValue(
          of(
            response([
              assignment({ seatId: 's-1', committeeUid: 'c-1', role: 'Member', votingStatus: 'None' }),
              assignment({ seatId: 's-2', committeeUid: 'c-1', role: 'Delegate', votingStatus: 'Proxy Rep', memberUid: 'seat-2' }),
            ])
          )
        )
    );

    await open('org-1', 'c-1');

    expect(text()).toContain('Proxy Rep');
    expect(text()).not.toContain('None');
  });

  // The server dedupes org_seat_count on a trimmed, lowercased email — two seats for the same
  // person differing only in casing/whitespace must merge here too, or the header count would
  // overcount relative to the row's own badge for this case.
  it('merges two seats for the same person whose emails differ only in case or whitespace', async () => {
    await setup(
      vi
        .fn()
        .mockReturnValue(
          of(
            response([
              assignment({ seatId: 's-1', committeeUid: 'c-1', role: 'Chair', person: person({ email: 'Jane@Example.org  ' }) }),
              assignment({ seatId: 's-2', committeeUid: 'c-1', role: 'Member', memberUid: 'seat-2', person: person({ email: '  jane@example.org' }) }),
            ])
          )
        )
    );

    await open('org-1', 'c-1');

    expect(subtitleText()).toBe('1 seat holder');
    expect(rowNames()).toHaveLength(1);
  });

  // org_seat_count collapses every blank-email seat into one bucket server-side; this drawer
  // deliberately does not mirror that (see the seatHolderVms comment) because merging two
  // unrelated people under one "Unknown member" row would be a worse bug than the resulting
  // header/badge mismatch for this rare case.
  it('does not merge two different blank-email seats into one row', async () => {
    await setup(
      vi.fn().mockReturnValue(
        of(
          response([
            assignment({ seatId: 's-1', committeeUid: 'c-1', person: { email: '', firstName: '', lastName: '', fullName: '', jobTitle: null, initials: '' } }),
            assignment({
              seatId: 's-2',
              committeeUid: 'c-1',
              memberUid: 'seat-2',
              person: { email: '', firstName: '', lastName: '', fullName: '', jobTitle: null, initials: '' },
            }),
          ])
        )
      )
    );

    await open('org-1', 'c-1');

    expect(subtitleText()).toBe('2 seat holders');
    expect(rowNames()).toHaveLength(2);
  });

  it('sorts seat holders by display name', async () => {
    await setup(
      vi
        .fn()
        .mockReturnValue(
          of(
            response([
              assignment({ seatId: 's-1', committeeUid: 'c-1', person: person({ email: 'zeb@example.org', fullName: 'Zeb Ashe' }) }),
              assignment({ seatId: 's-2', committeeUid: 'c-1', person: person({ email: 'amy@example.org', fullName: 'Amy Zorn' }) }),
            ])
          )
        )
    );

    await open('org-1', 'c-1');

    const names = rowNames();
    expect(names[0]).toContain('Amy Zorn');
    expect(names[1]).toContain('Zeb Ashe');
  });

  // Defensive coverage, not a currently-reachable path: org-groups.component.ts closes this
  // drawer on every org switch (its orgUid$ subscription), so today a trigger change shouldn't
  // arrive with the drawer still open. IF one ever did, the cache would rebuild for the new orgUid
  // and start a real refetch — this proves the header falls back to the blank placeholder rather
  // than leaking the previous org's stale row count while that refetch is in flight. Awaits
  // stability twice: the orgUid write has to propagate through toObservable's effect before the
  // switchMap/loading() write lands, and asserting after only one flush was observed to
  // occasionally race ahead of it.
  it('shows the blank placeholder, not the previous org roster length, while an org-switch refetch is in flight', async () => {
    const impl = vi
      .fn()
      .mockReturnValueOnce(
        of(
          response([
            assignment({ seatId: 's-1', committeeUid: 'c-1', person: person({ fullName: 'Person One' }) }),
            assignment({ seatId: 's-2', committeeUid: 'c-1', person: person({ email: 'two@example.org', fullName: 'Person Two' }) }),
            assignment({ seatId: 's-3', committeeUid: 'c-1', person: person({ email: 'three@example.org', fullName: 'Person Three' }) }),
          ])
        )
      )
      .mockReturnValueOnce(NEVER);
    await setup(impl);

    await open('org-1', 'c-1');
    expect(subtitleText()).toBe('3 seat holders');

    fixture.componentRef.setInput('orgUid', 'org-2');
    await fixture.whenStable();
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();

    // The loading testid is the deterministic signal that the refetch actually started
    // (loading() true) before checking the header text it gates — the header assertion alone
    // previously proved vulnerable to running ahead of that write.
    expect(document.querySelector('[data-testid="group-seat-holders-drawer-loading"]')).toBeTruthy();
    expect(subtitleText()).toBe('Seat holders');
  });

  // p-drawer keeps the panel mounted through its leave animation — real-world, the roster and
  // header must survive that window rather than flash to "0 seat holders" (and announce it as
  // such) while the panel is still sliding out. This test's harness runs noop animations, under
  // which *ngIf unmounts the panel content synchronously — so the DOM itself can't be used to
  // observe the race here; it asserts on the underlying signal state that feeds that content
  // instead (protected fields read directly, the way the DOM would see them if still mounted).
  it('keeps the loaded roster and count signals intact when the drawer closes, instead of clearing to zero', async () => {
    await setup(
      vi
        .fn()
        .mockReturnValue(
          of(
            response([
              assignment({ seatId: 's-1', committeeUid: 'c-1', person: person({ fullName: 'Person One' }) }),
              assignment({ seatId: 's-2', committeeUid: 'c-1', person: person({ email: 'two@example.org', fullName: 'Person Two' }) }),
            ])
          )
        )
    );

    await open('org-1', 'c-1');
    const instance = fixture.componentInstance as unknown as {
      displayedCount: () => number | null;
      seatHolderVms: () => unknown[];
      statusMessage: () => string;
    };
    expect(instance.displayedCount()).toBe(2);

    fixture.componentRef.setInput('visible', false);
    await fixture.whenStable();

    expect(instance.displayedCount()).toBe(2);
    expect(instance.seatHolderVms()).toHaveLength(2);
    expect(instance.statusMessage()).toBe('2 seat holders loaded.');
  });

  // The close-preserves-state fix above (EMPTY, not null, while `visible` is false) must not leak
  // the closed drawer's roster into a *different* group opened next — closing only defers the
  // clear, it doesn't skip it forever.
  it("does not carry a closed committee's roster into a reopen for a different committee", async () => {
    await setup(
      vi
        .fn()
        .mockReturnValue(
          of(
            response([
              assignment({ seatId: 's-1', committeeUid: 'c-1', person: person({ fullName: 'Committee One Person' }) }),
              assignment({ seatId: 's-2', committeeUid: 'c-2', person: person({ email: 'two@example.org', fullName: 'Committee Two Person' }) }),
            ])
          )
        )
    );

    await open('org-1', 'c-1');
    expect(text()).toContain('Committee One Person');

    fixture.componentRef.setInput('visible', false);
    await fixture.whenStable();

    fixture.componentRef.setInput('committeeUid', 'c-2');
    fixture.componentRef.setInput('visible', true);
    await fixture.whenStable();
    fixture.detectChanges();

    expect(text()).toContain('Committee Two Person');
    expect(text()).not.toContain('Committee One Person');
  });

  // The first-ever open for an org is always mid-fetch when the leave animation could start (the
  // cache doesn't exist yet). `finalize` fires on unsubscribe as well as completion, so it would
  // clear `loading` when switchMap tears the pipeline down on close — with `seatHolders` still
  // null, that renders the empty state and a false "0 seat holders" announcement during the same
  // close animation the EMPTY guard exists to protect. `tap` (used instead) only runs on a real
  // emission, so closing mid-fetch must leave `loading` — and therefore the blank placeholder
  // state, not a false empty result — exactly as it was.
  it('does not clear the loading state to a false empty result when the drawer closes mid-fetch', async () => {
    await setup(vi.fn().mockReturnValue(NEVER));

    fixture.componentRef.setInput('orgUid', 'org-1');
    fixture.componentRef.setInput('committeeUid', 'c-1');
    fixture.componentRef.setInput('groupName', 'Storage Working Group');
    fixture.componentRef.setInput('visible', true);
    await fixture.whenStable();

    const instance = fixture.componentInstance as unknown as { loading: () => boolean; displayedCount: () => number | null };
    expect(instance.loading()).toBe(true);
    expect(instance.displayedCount()).toBeNull();

    fixture.componentRef.setInput('visible', false);
    await fixture.whenStable();

    expect(instance.loading()).toBe(true);
    expect(instance.displayedCount()).toBeNull();
  });

  // tap only clears `loading` on a real fetch emission — the missing-identifier branch emits
  // `of(null)` without going through that fetch pipeline at all, so it has to clear the flag
  // itself. Otherwise a drawer left `loading` by a mid-fetch close (previous test) that reopens
  // with a since-cleared identifier would render a permanent spinner instead of falling through
  // to the empty state (what a null `seatHolders` actually renders here).
  it('clears a loading flag left by a mid-fetch close if the drawer reopens with a missing identifier', async () => {
    await setup(vi.fn().mockReturnValue(NEVER));

    fixture.componentRef.setInput('orgUid', 'org-1');
    fixture.componentRef.setInput('committeeUid', 'c-1');
    fixture.componentRef.setInput('groupName', 'Storage Working Group');
    fixture.componentRef.setInput('visible', true);
    await fixture.whenStable();

    const instance = fixture.componentInstance as unknown as { loading: () => boolean };
    expect(instance.loading()).toBe(true);

    fixture.componentRef.setInput('visible', false);
    await fixture.whenStable();
    expect(instance.loading()).toBe(true);

    fixture.componentRef.setInput('committeeUid', '');
    fixture.componentRef.setInput('visible', true);
    await fixture.whenStable();
    fixture.detectChanges();

    expect(instance.loading()).toBe(false);
    // The DOM-visible half of the same claim: no permanent spinner, not the internal flag alone —
    // and the positive control (the empty state that should replace it) so this can't pass on a
    // template regression that drops the whole @if chain rather than actually clearing loading.
    expect(document.querySelector('[data-testid="group-seat-holders-drawer-loading"]')).toBeNull();
    expect(document.querySelector('[data-testid="group-seat-holders-drawer-empty"]')).toBeTruthy();
  });

  it('renders a member with no name and no email as "Unknown member", not a blank row', async () => {
    await setup(
      vi.fn().mockReturnValue(
        of(
          response([
            assignment({
              role: '',
              person: { email: '', firstName: '', lastName: '', fullName: '', jobTitle: null, initials: '' },
            }),
          ])
        )
      )
    );

    await open('org-1', 'c-1');

    expect(text()).toContain('Unknown member');
    expect(text()).toContain('—');
  });

  // PrimeNG's p-drawer sets role="complementary" on its panel and doesn't manage focus at all —
  // no autofocus on open, no restore on close. These pin the fix layered on top: dialog semantics
  // via [pt], and focus movement via (onShow)/(onHide). document.activeElement, not a class token
  // or a testid's mere presence, is the only thing that actually proves focus moved.
  describe('focus management', () => {
    function dialogPanel(): Element | null {
      return document.querySelector('[role="dialog"]');
    }

    function closeButton(): HTMLElement | null {
      return document.querySelector('[data-testid="group-seat-holders-drawer-close"]');
    }

    it('marks the panel as a labelled modal dialog', async () => {
      await setup(vi.fn().mockReturnValue(of(response([]))));

      await open('org-1', 'c-1');

      const panel = dialogPanel();
      expect(panel).toBeTruthy();
      expect(panel?.getAttribute('aria-modal')).toBe('true');

      // Resolves the id, not just matches the attribute string — a dangling aria-labelledby (no
      // element with that id) leaves the dialog with no accessible name and would pass a check
      // that only compares the attribute's text.
      const labelledById = panel?.getAttribute('aria-labelledby') ?? '';
      const labelElement = document.getElementById(labelledById);
      expect(labelElement).toBeTruthy();
      expect(labelElement?.textContent?.trim()).toBe('Storage Working Group');
    });

    // AT is specified to treat content outside an open aria-modal dialog's subtree as
    // unreachable — a live region placed as a *sibling* of the dialog (however well-intentioned,
    // e.g. to survive being torn down on close) would be unreliable for exactly the announcements
    // it exists to make. Pins that the region stays inside, structurally, not just that its text
    // is eventually correct.
    it('keeps the live status region inside the dialog panel, not as a sibling of it', async () => {
      await setup(vi.fn().mockReturnValue(of(response([]))));

      await open('org-1', 'c-1');

      const panel = dialogPanel();
      const status = document.querySelector('[data-testid="group-seat-holders-drawer-status"]');
      expect(status).toBeTruthy();
      expect(panel?.contains(status)).toBe(true);
    });

    // contentRevealed must reset on every close, not just get set-then-immediately-reflipped by
    // onDrawerShow() on the *next* open — otherwise a reopen's freshly-created status node would
    // carry the stale "revealed" state from the previous open on its very first paint, exactly the
    // freshly-inserted-content problem this whole mechanism exists to avoid. Checked synchronously
    // right after the reopen's own render, before awaiting whenStable() again (which would let the
    // afterNextRender hook fire and mask a broken reset).
    //
    // Also closes the loop past that empty first paint: asserting only the empty half would stay
    // green even if a regression stopped contentRevealed from re-flipping to true on later opens
    // (e.g. a revealRef that isn't re-registered), silently leaving the live region permanently
    // unannounced from the second open onward — worse than the bug this reset exists to fix.
    it("re-mounts the status region empty on a reopen, not carrying over the previous open's revealed state, then reveals it again", async () => {
      await setup(vi.fn().mockReturnValue(of(response([]))));

      await open('org-1', 'c-1');
      expect(statusMessage()).toBe('0 seat holders loaded.');

      fixture.componentRef.setInput('visible', false);
      await fixture.whenStable();

      fixture.componentRef.setInput('visible', true);
      fixture.detectChanges();
      expect(statusMessage()).toBe('');

      await fixture.whenStable();
      fixture.detectChanges();
      expect(statusMessage()).toBe('0 seat holders loaded.');
    });

    it('moves focus into the panel on open, away from the element that triggered it', async () => {
      await setup(vi.fn().mockReturnValue(of(response([]))));
      const trigger = document.createElement('button');
      document.body.appendChild(trigger);
      trigger.focus();
      expect(document.activeElement).toBe(trigger);

      await open('org-1', 'c-1');

      const title = document.querySelector('[data-testid="group-seat-holders-drawer-title"]');
      expect(document.activeElement).toBe(title);
      expect(document.activeElement).not.toBe(trigger);

      document.body.removeChild(trigger);
    });

    it('restores focus to the triggering element when the close button is activated', async () => {
      await setup(vi.fn().mockReturnValue(of(response([]))));
      const trigger = document.createElement('button');
      document.body.appendChild(trigger);
      trigger.focus();

      await open('org-1', 'c-1');
      expect(document.activeElement).not.toBe(trigger);

      closeButton()!.click();
      await fixture.whenStable();

      expect(document.activeElement).toBe(trigger);

      document.body.removeChild(trigger);
    });
  });

  // Stacked person-detail drawer (GH-1780 follow-up) — training-employees-drawer's proven
  // drawer-over-drawer precedent, adapted for the committee-members opener shape (pre-supplied
  // governanceSeats, no personKey — these rows carry no warehouse personKey).
  describe('person-detail drawer stacking', () => {
    function personButton(seatId: string): HTMLElement | null {
      return document.querySelector(`[data-testid="seat-holder-person-${seatId}"]`);
    }

    it("calls PersonDetailDrawerService.open once, with defaultTab 'governance' and the agreed username", async () => {
      await setup(
        vi
          .fn()
          .mockReturnValue(
            of(response([assignment({ seatId: 's-1', person: person({ fullName: 'Jane Doe', email: 'jane@example.org', username: 'jane-doe' }) })]))
          )
      );

      await open('org-1', 'c-1');
      personButton('s-1')!.click();

      expect(drawerOpen).toHaveBeenCalledTimes(1);
      expect(drawerOpen).toHaveBeenCalledWith(expect.objectContaining({ name: 'Jane Doe', defaultTab: 'governance', username: 'jane-doe' }));
    });

    // The obvious implementation passes only the assignments for the open committee, so the
    // Governance tab would show a single seat next to the same person showing every seat on the
    // People page. this.cache.assignments$ (mirrored into fullOrgAssignments) already holds the
    // org's full, unfiltered roster — the committee filter is applied downstream of it, not to it.
    it("includes the person's seats from other committees, not just the one whose drawer is open", async () => {
      await setup(
        vi.fn().mockReturnValue(
          of(
            response([
              assignment({
                seatId: 's-1',
                committeeUid: 'c-1',
                committeeName: 'Steering Committee',
                person: person({ fullName: 'Jane Doe', email: 'jane@example.org' }),
              }),
              assignment({
                seatId: 's-2',
                committeeUid: 'c-2',
                committeeName: 'Storage Working Group',
                person: person({ fullName: 'Jane Doe', email: 'jane@example.org' }),
              }),
            ])
          )
        )
      );

      await open('org-1', 'c-1');
      personButton('s-1')!.click();

      const call = drawerOpen.mock.calls[0][0];
      expect(call.governanceSeats).toHaveLength(2);
      expect(call.governanceSeats.map((s: { committeeName: string }) => s.committeeName).sort()).toEqual(
        ['Steering Committee', 'Storage Working Group'].sort()
      );
    });

    // Mirrors initSeatHolderVms()'s own grouping key: match by email when there is one, otherwise
    // fall back to the clicked seat's own memberUid — two different blank-email people must never
    // be bucketed together just because neither has an email.
    it('matches a blank-email seat by memberUid, not merging it with a different blank-email person', async () => {
      await setup(
        vi
          .fn()
          .mockReturnValue(
            of(
              response([
                assignment({ seatId: 's-1', memberUid: 'm-1', person: person({ fullName: 'Alex Kim', email: '' }) }),
                assignment({ seatId: 's-2', memberUid: 'm-2', person: person({ fullName: 'Sam Lee', email: '' }) }),
              ])
            )
          )
      );

      await open('org-1', 'c-1');
      personButton('s-1')!.click();

      const call = drawerOpen.mock.calls[0][0];
      expect(call.name).toBe('Alex Kim');
      expect(call.governanceSeats).toHaveLength(1);
    });

    it("renders no button for an 'Unknown member' row (no name and no email)", async () => {
      await setup(
        vi.fn().mockReturnValue(of(response([assignment({ seatId: 's-1', person: person({ fullName: '', email: '', firstName: '', lastName: '' }) })])))
      );

      await open('org-1', 'c-1');

      expect(personButton('s-1')).toBeNull();
      expect(document.querySelector('[data-testid="group-seat-holder-s-1"]')?.textContent).toContain('Unknown member');
    });

    it("exposes a 'View details for {name}' accessible name on the button", async () => {
      await setup(vi.fn().mockReturnValue(of(response([assignment({ seatId: 's-1', person: person({ fullName: 'Jane Doe' }) })]))));

      await open('org-1', 'c-1');

      expect(personButton('s-1')?.getAttribute('aria-label')).toBe('View details for Jane Doe');
    });
  });
  describe('for a CDP company', () => {
    const SFID = 'a09000000000001';
    // A CDP seat carries no email, the warehouse person key, and the committee's v2 uid beside its Salesforce id.
    const cdpSeat = (seatId: string, personKey: string, fullName: string, role: string): CommitteeMemberAssignment =>
      assignment({
        seatId,
        memberUid: seatId,
        committeeUid: 'v2-uid-1',
        committeeSfid: SFID,
        role,
        person: person({ email: '', firstName: '', lastName: '', fullName, personKey }),
      });
    const personButton = (seatId: string): HTMLButtonElement | null =>
      document.querySelector(`[data-testid="seat-holder-person-${seatId}"]`) as HTMLButtonElement | null;

    it("lists the group's holders by the committee's Salesforce id, whatever uid the seats carry", async () => {
      await setup(
        vi
          .fn()
          .mockReturnValue(
            of(response([cdpSeat('s-1', 'p-a', 'Ada Lovelace', 'Member'), assignment({ seatId: 's-9', committeeUid: 'other', person: person() })]))
          ),
        { cdp: true }
      );

      await open('org-1', SFID);

      expect(rowNames()).toHaveLength(1);
      expect(text()).toContain('Ada Lovelace');
    });

    it("groups holders by person, merging one person's roles and never merging two blank-email people", async () => {
      await setup(
        vi
          .fn()
          .mockReturnValue(
            of(
              response([
                cdpSeat('s-1', 'p-a', 'Ada Lovelace', 'Chair'),
                cdpSeat('s-2', 'p-a', 'Ada Lovelace', 'Member'),
                cdpSeat('s-3', 'p-b', 'Grace Hopper', 'Member'),
                cdpSeat('s-4', 'p-c', 'Mary Somerville', 'Member'),
              ])
            )
          ),
        { cdp: true }
      );

      await open('org-1', SFID);

      expect(rowNames()).toHaveLength(3);
      expect(subtitleText()).toBe('3 seat holders');
      expect(text()).toContain('Chair, Member');
    });

    it('opens a holder by their person key, with every seat that person holds', async () => {
      await setup(
        vi
          .fn()
          .mockReturnValue(
            of(
              response([
                cdpSeat('s-1', 'p-a', 'Ada Lovelace', 'Chair'),
                cdpSeat('s-2', 'p-a', 'Ada Lovelace', 'Member'),
                cdpSeat('s-3', 'p-b', 'Grace Hopper', 'Member'),
              ])
            )
          ),
        { cdp: true }
      );

      await open('org-1', SFID);
      personButton('s-1')!.click();

      const call = drawerOpen.mock.calls[0][0];
      expect(call.personKey).toBe('p-a');
      expect(call.governanceSeats).toHaveLength(2);
    });

    it('offers no group page link, says the list can be shorter than the seat count, and does not throw when nobody is listed', async () => {
      await setup(vi.fn().mockReturnValue(of(response([]))), { cdp: true });

      await open('org-1', SFID);

      expect(document.querySelector('[data-testid="group-seat-holders-drawer-view-group-link"]')).toBeNull();
      expect(document.querySelector('[data-testid="group-seat-holders-drawer-empty"]')?.textContent).toContain('No seat holders can be listed');
    });

    it('notes the shorter list when holders are listed', async () => {
      await setup(vi.fn().mockReturnValue(of(response([cdpSeat('s-1', 'p-a', 'Ada Lovelace', 'Chair')]))), { cdp: true });

      await open('org-1', SFID);

      expect(document.querySelector('[data-testid="group-seat-holders-drawer-cdp-note"]')).not.toBeNull();
    });

    it('keeps the group page link for an account company', async () => {
      await setup(vi.fn().mockReturnValue(of(response([assignment()]))));

      await open('org-1', 'c-1');

      expect(document.querySelector('[data-testid="group-seat-holders-drawer-view-group-link"]')).not.toBeNull();
    });
  });
});
