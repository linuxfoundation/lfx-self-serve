// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { PLATFORM_ID, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import type { OrgPeopleBoardMembersResponse } from '@lfx-one/shared/interfaces';
import { AccountContextService } from '@services/account-context.service';
import { OrgPeopleDirectoryStateService } from '@services/org-people-directory-state.service';
import { OrgEditAccessService } from '@services/org-edit-access.service';
import { OrgOverviewCompanyService } from '@services/org-overview-company.service';
import { PersonDetailDrawerService } from '@services/person-detail-drawer.service';
import { Subject } from 'rxjs';
import { describe, expect, it, type Mock, vi } from 'vitest';

import { SYNTHETIC_ORG_ACCOUNT_ID, SYNTHETIC_ORG_NAME } from '../../../../../../../../e2e/fixtures/mock-data/synthetic-org.mock';
import { BoardMembersService } from '../../services/board-members.service';
import { BoardMembersComponent } from './board-members.component';

describe('BoardMembersComponent — render platform', () => {
  let getBoardMembers: Mock<(orgUid: string) => Subject<OrgPeopleBoardMembersResponse>>;
  let fixture: ComponentFixture<BoardMembersComponent>;

  async function mount(platformId: 'browser' | 'server'): Promise<void> {
    getBoardMembers = vi.fn(() => new Subject<OrgPeopleBoardMembersResponse>());
    await TestBed.configureTestingModule({
      imports: [BoardMembersComponent],
      providers: [
        { provide: PLATFORM_ID, useValue: platformId },
        { provide: AccountContextService, useValue: { selectedAccount: signal({ uid: SYNTHETIC_ORG_ACCOUNT_ID, accountName: SYNTHETIC_ORG_NAME }) } },
        { provide: BoardMembersService, useValue: { getBoardMembers, reassignSeat: vi.fn() } },
        { provide: OrgEditAccessService, useValue: { canEditSelected: signal(false) } },
        { provide: OrgPeopleDirectoryStateService, useValue: { invalidate: vi.fn() } },
        { provide: PersonDetailDrawerService, useValue: { open: vi.fn() } },
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(BoardMembersComponent);
    fixture.detectChanges();
    await fixture.whenStable();
  }

  // The org-wide seat drain has not been observed holding SSR in prod, but the cause is not
  // established, so the server render requests nothing (guarded like org-groups, #2063).
  it('on the server, requests no roster and keeps the skeleton', async () => {
    await mount('server');

    expect(getBoardMembers).not.toHaveBeenCalled();
    expect(fixture.nativeElement.querySelector('[data-testid="org-people-board-table-skeleton"]')).not.toBeNull();
  });

  it('in the browser, requests the roster for the selected org', async () => {
    await mount('browser');

    expect(getBoardMembers).toHaveBeenCalledWith(SYNTHETIC_ORG_ACCOUNT_ID);
  });
});

// lfx-self-serve#6611: a CDP company's seats come from the warehouse and are never edited here.
describe('BoardMembersComponent — CDP company', () => {
  const CDP_ID = '3f2504e0-4f89-41d3-9a0c-0305e82c3301';
  const PERSON_KEY = 'person-one';

  it('shows no edit, reassign or "why can\'t I edit" control, even to an editor', async () => {
    const roster$ = new Subject<OrgPeopleBoardMembersResponse>();
    await TestBed.configureTestingModule({
      imports: [BoardMembersComponent],
      providers: [
        { provide: PLATFORM_ID, useValue: 'browser' },
        { provide: AccountContextService, useValue: { selectedAccount: signal({ uid: SYNTHETIC_ORG_ACCOUNT_ID, accountName: SYNTHETIC_ORG_NAME }) } },
        {
          provide: OrgOverviewCompanyService,
          useValue: {
            company: signal({ kind: 'cdp', key: CDP_ID, lensKey: CDP_ID, name: SYNTHETIC_ORG_NAME, membershipTier: null }),
            isCdp: signal(true),
          },
        },
        { provide: BoardMembersService, useValue: { getBoardMembers: vi.fn(() => roster$), reassignSeat: vi.fn() } },
        { provide: OrgEditAccessService, useValue: { canEditSelected: signal(true) } },
        { provide: OrgPeopleDirectoryStateService, useValue: { invalidate: vi.fn() } },
        { provide: PersonDetailDrawerService, useValue: { open: vi.fn() } },
      ],
    }).compileComponents();

    const fixture = TestBed.createComponent(BoardMembersComponent);
    fixture.detectChanges();
    await fixture.whenStable();
    roster$.next({
      orgUid: CDP_ID,
      assignments: [
        {
          seatId: 'seat-1',
          memberUid: 'seat-1',
          committeeUid: 'committee-1',
          committeeName: 'Board',
          committeeCategory: 'Board',
          projectUid: 'project-1',
          foundationSlug: 'example-foundation',
          foundationName: 'Example Foundation',
          role: 'Member',
          votingStatus: 'Voting Rep',
          appointedBy: 'Membership Entitlement',
          isOrgEditable: true,
          reason: null,
          person: { email: '', firstName: 'Ada', lastName: 'Example', fullName: 'Ada Example', jobTitle: null, initials: 'AE', personKey: PERSON_KEY },
        },
      ],
      stats: { totalBoardMembers: 1, votingCount: 1, nonVotingCount: 0, foundationsCovered: 1 },
    });
    fixture.detectChanges();
    await fixture.whenStable();

    const el: HTMLElement = fixture.nativeElement;
    el.querySelector<HTMLElement>(`[data-testid="org-people-board-row-${PERSON_KEY}"]`)?.click();
    fixture.detectChanges();
    await fixture.whenStable();

    expect(el.querySelector(`[data-testid="org-people-board-subrow-seat-1"]`)).not.toBeNull();
    expect(
      el.querySelectorAll('[data-testid^="org-people-board-reassign-"], [data-testid^="org-people-board-why-"], [data-testid^="org-people-board-edit-"]')
    ).toHaveLength(0);
  });
});
