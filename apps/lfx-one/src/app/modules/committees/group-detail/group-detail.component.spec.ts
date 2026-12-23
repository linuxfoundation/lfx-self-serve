// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, convertToParamMap, NavigationStart, Router } from '@angular/router';
import { MeetingComposerService } from '@app/modules/meetings/meeting-composer/meeting-composer.service';
import { PollType } from '@lfx-one/shared/enums';
import type { Committee, GroupDetailTypeBadge, Meeting, Survey, UiTabItem } from '@lfx-one/shared/interfaces';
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
import { UiModalService } from '@shared/uikit/modal/modal.service';
import { UiToastService } from '@shared/uikit/toast/toast.service';
import { VoteService } from '@services/vote.service';
import { MessageService } from 'primeng/api';
import { DialogService } from 'primeng/dynamicdialog';
import { BehaviorSubject, of, Subject, throwError } from 'rxjs';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { GroupDetailComponent } from './group-detail.component';

interface GroupDetailState {
  tabItems: () => UiTabItem[];
  upcomingMeetingsFiltered: () => Meeting[];
  typeBadge: () => GroupDetailTypeBadge | null;
  roleTooltipText: () => string;
  hasMenu: () => boolean;
  showMeetingSpotlight: () => boolean;
  canLeave: () => boolean;
  deleteName: { set: (value: string) => void };
  delete: () => void;
  createMeeting: () => void;
  createVote: (pollType: PollType) => void;
  createSurvey: () => void;
  addDocument: (mode: 'file' | 'link') => void;
  deleteSurvey: (survey: Survey) => void;
  deletingSurvey: () => boolean;
  shownSurveys: () => Survey[];
  subscribeToCalendar: () => void;
  infoRef: { closed: Subject<void>; close: () => void } | null;
  description: () => { nativeElement: { scrollHeight: number; clientHeight: number } } | undefined;
  descriptionClamped: () => boolean;
  descriptionExpanded: { set: (value: boolean) => void };
  measureDescription: () => void;
}

/** State-only: builds the page in an injection context, without rendering the v1 tabs it embeds. */
describe('GroupDetailComponent', () => {
  let current: Committee;
  let deleteCommittee: ReturnType<typeof vi.fn>;
  let navigate: ReturnType<typeof vi.fn>;
  let showToast: ReturnType<typeof vi.fn>;
  let routerEvents: Subject<unknown>;
  let probeCommittee: ReturnType<typeof vi.fn>;
  let openDialog: ReturnType<typeof vi.fn>;
  let paramMap: BehaviorSubject<ReturnType<typeof convertToParamMap>>;
  let getSurveys: ReturnType<typeof vi.fn>;
  let deleteSurvey: ReturnType<typeof vi.fn>;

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
    deleteCommittee = vi.fn(() => of(undefined));
    navigate = vi.fn(() => Promise.resolve(true));
    showToast = vi.fn();
    routerEvents = new Subject<unknown>();
    probeCommittee = vi.fn(() => of({ ...current, writer: true, project_uid: 'project-1' }));
    openDialog = vi.fn(() => null);
    paramMap = new BehaviorSubject(convertToParamMap({ id: 'group-1' }));
    getSurveys = vi.fn(() => of([]));
    deleteSurvey = vi.fn(() => of(undefined));

    TestBed.configureTestingModule({
      providers: [
        MeetingComposerService,
        {
          provide: ActivatedRoute,
          useValue: { paramMap, queryParamMap: of(convertToParamMap({})) },
        },
        {
          provide: Router,
          useValue: {
            url: '/groups/group-1',
            events: routerEvents,
            navigate,
            getCurrentNavigation: vi.fn(() => null),
            parseUrl: vi.fn(() => ({ queryParams: {} })),
          },
        },
        {
          provide: CommitteeService,
          useValue: {
            getCommittee: vi.fn(() => of(current)),
            fetchCommittee: vi.fn(() => of(current)),
            getCommitteeDetail: probeCommittee,
            getCommitteeDocuments: vi.fn(() =>
              of([
                { uid: 'folder-1', name: 'Minutes', type: 'folder' },
                { uid: 'link-1', name: 'Site', type: 'link' },
              ])
            ),
            getCommitteeMembers: vi.fn(() => of([])),
            getCommitteeInvites: vi.fn(() => of([])),
            getCommitteeApplications: vi.fn(() => of([])),
            getMyApplication: vi.fn(() => of(null)),
            getCommitteeEngagement: vi.fn(() => of(null)),
            getChildCommittees: vi.fn(() => of([])),
            deleteCommittee,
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
        { provide: SurveyService, useValue: { getSurveysByCommittee: getSurveys, getSurveysByCommitteeForMember: getSurveys, deleteSurvey } },
        { provide: DocumentService, useValue: { getCommitteeDocumentCount: vi.fn(() => of(3)) } },
        { provide: MessageService, useValue: { add: vi.fn(), clear: vi.fn() } },
        { provide: DialogService, useValue: { open: openDialog } },
        {
          provide: UserService,
          useValue: {
            user: signal(null),
            viewerUsername: signal<string | null>('viewer'),
            meetingsRefresh$: new Subject<void>(),
            impersonating: signal(false),
          },
        },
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
        { provide: UiModalService, useValue: { open: vi.fn() } },
        { provide: UiToastService, useValue: { show: showToast } },
      ],
    });
  });

  it('renames Overview to Activity, drops About and orders the tabs like the design, with counts only when above zero', () => {
    const tabs = state(create()).tabItems();

    expect(tabs.map((t) => t.label)).toEqual(['Activity', 'Members', 'Meetings', 'Surveys', 'Documents']);
    expect(tabs.find((t) => t.value === 'documents')?.count).toBe(3);
    expect(tabs.find((t) => t.value === 'meetings')?.count).toBeUndefined();
  });

  it('shows no Meetings count even with upcoming meetings, as the tab lists dates from another feed', () => {
    const start = new Date(Date.now() + 86_400_000).toISOString();
    vi.mocked(TestBed.inject(MeetingService).getMeetingsByCommittee).mockReturnValue(
      of([{ id: 'm-1', title: 'Sync', start_time: start, duration: 60 } as Meeting])
    );
    const page = state(create());

    expect(page.upcomingMeetingsFiltered().length).toBe(1);
    expect(page.tabItems().find((t) => t.value === 'meetings')?.count).toBeUndefined();
  });

  it('opens a dialog from the info drawer only once it has closed, and drops it when the group changes', () => {
    const page = state(create());
    page.subscribeToCalendar();
    expect(openDialog).toHaveBeenCalledTimes(1);

    const closed = new Subject<void>();
    page.infoRef = { closed, close: vi.fn() };
    page.subscribeToCalendar();
    expect(openDialog).toHaveBeenCalledTimes(1);
    closed.next();
    expect(openDialog).toHaveBeenCalledTimes(2);

    page.infoRef = { closed, close: vi.fn() };
    page.subscribeToCalendar();
    paramMap.next(convertToParamMap({ id: 'group-2' }));
    closed.next();
    expect(openDialog).toHaveBeenCalledTimes(2);
  });

  it('marks the description clamped only when it overflows two lines', () => {
    const page = state(create({ description: 'A long description' }));
    page.description = () => ({ nativeElement: { scrollHeight: 40, clientHeight: 40 } });
    page.measureDescription();
    expect(page.descriptionClamped()).toBe(false);

    page.description = () => ({ nativeElement: { scrollHeight: 60, clientHeight: 40 } });
    page.measureDescription();
    expect(page.descriptionClamped()).toBe(true);

    // Expanded text no longer overflows, but the toggle stays to collapse it again.
    page.descriptionExpanded.set(true);
    page.description = () => ({ nativeElement: { scrollHeight: 60, clientHeight: 60 } });
    page.measureDescription();
    expect(page.descriptionClamped()).toBe(true);
  });

  it('closes the subscribe dialog when the route moves to another group', () => {
    const page = state(create());
    const ref = { onClose: new Subject<void>(), onDestroy: new Subject<void>(), close: vi.fn() };
    openDialog.mockReturnValueOnce(ref);
    page.subscribeToCalendar();
    paramMap.next(convertToParamMap({ id: 'group-2' }));
    expect(ref.close).toHaveBeenCalled();
  });

  it('forgets a subscribe dialog dismissed with X or Escape, which only destroys it', () => {
    const page = state(create());
    const ref = { onClose: new Subject<void>(), onDestroy: new Subject<void>(), close: vi.fn() };
    openDialog.mockReturnValueOnce(ref);
    page.subscribeToCalendar();
    ref.onDestroy.next();
    paramMap.next(convertToParamMap({ id: 'group-2' }));
    expect(ref.close).not.toHaveBeenCalled();
  });

  it("shows the group's own type in its class colour", () => {
    expect(state(create()).typeBadge()).toEqual({ label: 'Working Group', icon: 'fa-light fa-users-gear', tone: 'warning' });
    expect(state(create({ category: '' })).typeBadge()).toBeNull();
  });

  it('lists the role tooltip bullets one per line', () => {
    expect(state(create()).roleTooltipText()).toBe('• Attend meetings and view discussions\n• Participate in votes and surveys\n• Access member-only content');
  });

  it('offers the menu to members and managers only', () => {
    expect(state(create()).canLeave()).toBe(true);
    expect(state(create()).hasMenu()).toBe(true);
    expect(state(create({ my_role: undefined })).hasMenu()).toBe(false);
    expect(state(create({ my_role: undefined, writer: true })).hasMenu()).toBe(true);
  });

  it('shows the meeting cards to members, and to visitors only on a public calendar', () => {
    expect(state(create()).showMeetingSpotlight()).toBe(true);
    expect(state(create({ my_role: undefined })).showMeetingSpotlight()).toBe(false);
    expect(state(create({ my_role: undefined, calendar: { public: true } })).showMeetingSpotlight()).toBe(true);
  });

  it('deletes only once the typed name matches, then goes back to the list', () => {
    const page = state(create({ writer: true }));

    page.deleteName.set('Technical');
    page.delete();
    expect(deleteCommittee).not.toHaveBeenCalled();

    page.deleteName.set('Technical Steering ');
    page.delete();
    expect(deleteCommittee).toHaveBeenCalledWith('group-1');
    expect(showToast).toHaveBeenCalledWith(expect.objectContaining({ message: 'Group deleted' }));
    expect(navigate).toHaveBeenCalled();
  });

  it('keeps the page and reports a failed delete', () => {
    deleteCommittee.mockReturnValue(throwError(() => new Error('nope')));
    const page = state(create({ writer: true }));

    page.deleteName.set('Technical Steering');
    page.delete();

    expect(showToast).toHaveBeenCalledWith(expect.objectContaining({ variant: 'error', message: 'Unable to Delete' }));
    expect(navigate).not.toHaveBeenCalled();
  });

  it('lets a delete finish without navigating once the viewer has moved on', () => {
    const result = new Subject<void>();
    deleteCommittee.mockReturnValue(result);
    const page = state(create({ writer: true }));

    page.deleteName.set('Technical Steering');
    page.delete();
    routerEvents.next(new NavigationStart(1, '/groups/group-2'));
    result.next();

    expect(showToast).toHaveBeenCalledWith(expect.objectContaining({ message: 'Group deleted' }));
    expect(navigate).not.toHaveBeenCalled();
  });

  it('still returns to the list after a query-only navigation during the delete', () => {
    const result = new Subject<void>();
    deleteCommittee.mockReturnValue(result);
    const page = state(create({ writer: true }));

    page.deleteName.set('Technical Steering');
    page.delete();
    routerEvents.next(new NavigationStart(1, '/groups/group-1?tab=members'));
    result.next();

    expect(navigate).toHaveBeenCalled();
  });

  it('deletes a draft survey at page level, reloads the list once and hides the draft while the index catches up', () => {
    const page = state(create({ writer: true }));
    const loads = getSurveys.mock.calls.length;

    // The index can still return the deleted draft on the reload.
    getSurveys.mockReturnValue(of([{ uid: 'survey-1' }, { uid: 'survey-2' }]));
    page.deleteSurvey({ uid: 'survey-1' } as Survey);
    TestBed.tick();

    expect(deleteSurvey).toHaveBeenCalledWith('survey-1');
    expect(page.shownSurveys().map((survey) => survey.uid)).toEqual(['survey-2']);
    expect(showToast).toHaveBeenCalledWith(expect.objectContaining({ message: 'Survey deleted' }));
    expect(getSurveys.mock.calls.length).toBe(loads + 1);
    expect(page.deletingSurvey()).toBe(false);
  });

  it('keeps the surveys list and reports a failed survey delete', () => {
    deleteSurvey.mockReturnValue(throwError(() => new Error('failed')));
    const page = state(create({ writer: true }));
    const loads = getSurveys.mock.calls.length;

    page.deleteSurvey({ uid: 'survey-1' } as Survey);
    TestBed.tick();

    expect(showToast).toHaveBeenCalledWith(expect.objectContaining({ variant: 'error', message: 'Unable to Delete' }));
    expect(getSurveys.mock.calls.length).toBe(loads);
    expect(page.deletingSurvey()).toBe(false);
  });

  it('re-checks write access before opening a create flow for the group', () => {
    const page = state(create({ writer: true, project_slug: 'proj' }));
    const composerOpen = vi.spyOn(TestBed.inject(MeetingComposerService), 'open').mockImplementation(() => undefined);

    page.createMeeting();
    expect(composerOpen).toHaveBeenCalledWith({ mode: 'create', committeeUid: 'group-1', projectUid: 'project-1' });

    page.createVote(PollType.MAJORITY);
    expect(navigate).toHaveBeenLastCalledWith(['/votes', 'create'], {
      queryParams: expect.objectContaining({ committee_uid: 'group-1', poll_type: PollType.MAJORITY }),
    });

    page.createSurvey();
    expect(navigate).toHaveBeenLastCalledWith(['/surveys', 'create'], { queryParams: expect.objectContaining({ committee_uid: 'group-1' }) });
    expect(probeCommittee).toHaveBeenCalledTimes(3);
    expect(probeCommittee).toHaveBeenCalledWith('group-1', { strictWriter: true });
  });

  it('sends a demoted manager to the overview notice instead of the create form', () => {
    probeCommittee.mockReturnValue(of({ ...base, writer: false }));
    state(create({ writer: true, project_slug: 'proj' })).createSurvey();

    expect(navigate).toHaveBeenCalledWith(['/project/overview'], { queryParams: { _notice: 'surveys', project: 'proj' } });
  });

  it('drops a create flow whose access check returns after the page moved to another group', () => {
    const fresh = new Subject<Committee>();
    probeCommittee.mockReturnValue(fresh);
    const page = create({ writer: true });

    state(page).createVote(PollType.GENERIC);
    current = { ...base, uid: 'group-2', writer: true } as Committee;
    paramMap.next(convertToParamMap({ id: 'group-2' }));
    TestBed.tick();
    expect(page.committee()?.uid).toBe('group-2');
    fresh.next({ ...base, writer: true });

    expect(navigate).not.toHaveBeenCalled();
  });

  it('drops a failed access check that returns after the page moved to another group', () => {
    const fresh = new Subject<Committee>();
    probeCommittee.mockReturnValue(fresh);
    const page = create({ writer: true });

    state(page).createSurvey();
    current = { ...base, uid: 'group-2', writer: true } as Committee;
    paramMap.next(convertToParamMap({ id: 'group-2' }));
    TestBed.tick();
    fresh.error(new Error('nope'));

    expect(navigate).not.toHaveBeenCalled();
  });

  it('keeps a create flow when the route swaps the group slug for its uid', () => {
    const fresh = new Subject<Committee>();
    probeCommittee.mockReturnValue(fresh);
    paramMap.next(convertToParamMap({ id: 'tsc' }));
    const page = create({ writer: true, sso_group_name: 'tsc' });

    state(page).createVote(PollType.GENERIC);
    paramMap.next(convertToParamMap({ id: 'group-1' }));
    TestBed.tick();
    fresh.next({ ...base, writer: true });

    expect(navigate).toHaveBeenCalledWith(['/votes', 'create'], expect.anything());
  });

  it('adds members from the header when the Members tab is closed, then refreshes once the index catches up', () => {
    const closed = new Subject<number | undefined>();
    openDialog.mockReturnValue({ onClose: closed, close: vi.fn() });
    const page = create({ writer: true });
    const getMembers = TestBed.inject(CommitteeService).getCommitteeMembers as ReturnType<typeof vi.fn>;
    vi.useFakeTimers();
    try {
      (page as unknown as { addMember: () => void }).addMember();
      expect(openDialog).toHaveBeenCalledWith(
        expect.anything(),
        expect.objectContaining({ header: 'Add Member', data: expect.objectContaining({ mode: 'direct-add' }) })
      );

      closed.next(1);
      TestBed.tick();
      const before = getMembers.mock.calls.length;
      vi.advanceTimersByTime(400);
      expect(getMembers.mock.calls.length).toBe(before + 1);

      // The stubbed roster never grows, so the poll gives up after 6 tries and refreshes anyway.
      vi.advanceTimersByTime(2000);
      TestBed.tick();
      expect(getMembers.mock.calls.length).toBeGreaterThan(before + 5);
    } finally {
      vi.useRealTimers();
    }
  });

  it('drops a folder load that returns after the route moved to another group', () => {
    const documents = new Subject<unknown[]>();
    (TestBed.inject(CommitteeService) as unknown as { getCommitteeDocuments: ReturnType<typeof vi.fn> }).getCommitteeDocuments.mockReturnValue(documents);
    const page = state(create({ writer: true }));

    page.addDocument('file');
    paramMap.next(convertToParamMap({ id: 'group-2' }));
    documents.next([]);

    expect(openDialog).not.toHaveBeenCalled();
  });

  it("opens the document dialogs with the group's folders", () => {
    const page = state(create({ writer: true }));

    page.addDocument('link');
    expect(openDialog).toHaveBeenLastCalledWith(
      expect.anything(),
      expect.objectContaining({
        header: 'Add Link',
        closable: true,
        data: expect.objectContaining({ mode: 'link', entityId: 'group-1', folders: [{ label: 'Minutes', value: 'folder-1' }] }),
      })
    );

    page.addDocument('file');
    expect(openDialog).toHaveBeenLastCalledWith(expect.anything(), expect.objectContaining({ header: 'Upload Files', closable: false, closeOnEscape: false }));
  });
});
