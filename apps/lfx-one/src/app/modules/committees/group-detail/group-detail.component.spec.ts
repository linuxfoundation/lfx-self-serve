// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, convertToParamMap, Router } from '@angular/router';
import { MeetingComposerService } from '@app/modules/meetings/meeting-composer/meeting-composer.service';
import type { Committee, GroupDetailTypeBadge, UiTabItem } from '@lfx-one/shared/interfaces';
import { CommitteeJoinApplicationSessionService } from '@services/committee-join-application-session.service';
import { CommitteeService } from '@services/committee.service';
import { DocumentService } from '@services/document.service';
import { FeatureFlagService } from '@services/feature-flag.service';
import { InvitationAcceptFlowService } from '@services/invitation-accept-flow.service';
import { InvitationService } from '@services/invitation.service';
import { LensService } from '@services/lens.service';
import { MailingListService } from '@services/mailing-list.service';
import { MeetingService } from '@services/meeting.service';
import { ProjectContextService } from '@services/project-context.service';
import { ProjectService } from '@services/project.service';
import { SurveyService } from '@services/survey.service';
import { UserService } from '@services/user.service';
import { VoteService } from '@services/vote.service';
import { MessageService } from 'primeng/api';
import { DialogService } from 'primeng/dynamicdialog';
import { BehaviorSubject, EMPTY, of, Subject } from 'rxjs';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { GroupDetailComponent } from './group-detail.component';

interface GroupDetailState {
  tabItems: () => UiTabItem[];
  typeBadge: () => GroupDetailTypeBadge | null;
  roleTooltipText: () => string;
}

/** State-only: builds the page in an injection context, without rendering the v1 tabs it embeds. */
describe('GroupDetailComponent', () => {
  let current: Committee;

  const base = {
    uid: 'group-1',
    name: 'Technical Steering',
    category: 'Working Group',
    my_role: 'None',
    public: true,
    member_visibility: 'basic_profile',
  } as unknown as Committee;

  /** `toObservable` bridges emit on effect flush. */
  const create = (committee: Partial<Committee> = {}): GroupDetailComponent => {
    current = { ...base, ...committee } as Committee;
    const component = TestBed.runInInjectionContext(() => new GroupDetailComponent());
    TestBed.tick();
    return component;
  };
  const state = (component: GroupDetailComponent): GroupDetailState => component as unknown as GroupDetailState;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        MeetingComposerService,
        {
          provide: ActivatedRoute,
          useValue: { paramMap: new BehaviorSubject(convertToParamMap({ id: 'group-1' })), queryParamMap: of(convertToParamMap({})) },
        },
        {
          provide: Router,
          useValue: {
            url: '/groups/group-1',
            events: EMPTY,
            navigate: vi.fn(),
            getCurrentNavigation: vi.fn(() => null),
            parseUrl: vi.fn(() => ({ queryParams: {} })),
          },
        },
        {
          provide: CommitteeService,
          useValue: {
            getCommittee: vi.fn(() => of(current)),
            fetchCommittee: vi.fn(() => of(current)),
            getCommitteeMembers: vi.fn(() => of([])),
            getCommitteeInvites: vi.fn(() => of([])),
            getCommitteeApplications: vi.fn(() => of([])),
            getMyApplication: vi.fn(() => of(null)),
            getCommitteeEngagement: vi.fn(() => of(null)),
            getChildCommittees: vi.fn(() => of([])),
          },
        },
        { provide: MeetingService, useValue: { getMeetingsByCommittee: vi.fn(() => of([])) } },
        { provide: MailingListService, useValue: { getMailingListsByCommittee: vi.fn(() => of([])) } },
        {
          provide: VoteService,
          useValue: {
            voteCancellationCompleted$: new Subject<void>(),
            getVotesByCommittee: vi.fn(() => of([])),
            mergeRecentlyOpenedVotes: vi.fn((v: unknown[]) => v),
            mergeRecentlyCreatedVotes: vi.fn((v: unknown[]) => v),
            hasVotesAwaitingInvitationCount: vi.fn(() => false),
          },
        },
        { provide: SurveyService, useValue: { getSurveysByCommittee: vi.fn(() => of([])) } },
        { provide: DocumentService, useValue: { getCommitteeDocumentCount: vi.fn(() => of(3)) } },
        { provide: MessageService, useValue: { add: vi.fn(), clear: vi.fn() } },
        { provide: DialogService, useValue: { open: vi.fn() } },
        { provide: UserService, useValue: { user: signal(null), viewerUsername: signal<string | null>('viewer'), impersonating: signal(false) } },
        { provide: LensService, useValue: { activeLens: signal('project'), setLens: vi.fn() } },
        { provide: ProjectContextService, useValue: { setProject: vi.fn(), setFoundation: vi.fn(), activeContext: signal(null) } },
        { provide: ProjectService, useValue: { getProject: vi.fn(() => of(null)) } },
        {
          provide: InvitationService,
          useValue: {
            pendingInvitations: signal([]),
            resolvedInviteUids: signal(new Set<string>()),
            loadPendingInvitations: vi.fn(() => of([])),
            markResolved: vi.fn(),
            unmarkResolved: vi.fn(),
            forgetResolved: vi.fn(),
          },
        },
        {
          provide: CommitteeJoinApplicationSessionService,
          useValue: { pendingCommitteeUids: signal(new Set<string>()), markPending: vi.fn(), clearPending: vi.fn() },
        },
        { provide: InvitationAcceptFlowService, useValue: { resolveCurrentEmployer: vi.fn(() => of(null)) } },
        { provide: FeatureFlagService, useValue: { providerReady: signal(true), getBooleanFlag: () => signal(false) } },
      ],
    });
  });

  it('renames Overview to Activity and orders the tabs like the design, with counts only when above zero', () => {
    const tabs = state(create()).tabItems();

    expect(tabs.map((t) => t.label)).toEqual(['Activity', 'Members', 'Meetings', 'Surveys', 'Documents', 'About']);
    expect(tabs.find((t) => t.value === 'documents')?.count).toBe(3);
    expect(tabs.find((t) => t.value === 'meetings')?.count).toBeUndefined();
  });

  it("shows the group's own type in its class colour", () => {
    expect(state(create()).typeBadge()).toEqual({ label: 'Working Group', icon: 'fa-light fa-users-gear', tone: 'warning' });
    expect(state(create({ category: '' })).typeBadge()).toBeNull();
  });

  it('lists the role tooltip bullets one per line', () => {
    expect(state(create()).roleTooltipText()).toBe('• Attend meetings and view discussions\n• Participate in votes and surveys\n• Access member-only content');
  });
});
