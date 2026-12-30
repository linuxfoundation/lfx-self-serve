// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { Location } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import { Component, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { ActivatedRoute, convertToParamMap, provideRouter, Router } from '@angular/router';
import {
  MENTORSHIP_IMPERSONATION_READ_ONLY_ERROR_CODE,
  MENTORSHIP_MENTOR_REQUESTS_OFF_MESSAGE,
  MENTORSHIP_MENTOR_REQUESTS_ON_MESSAGE,
  MENTORSHIP_MENTOR_REQUESTS_SAVE_FAILED_MESSAGE,
  MENTORSHIP_PROGRAM_HIDDEN_MESSAGE,
  MENTORSHIP_PROGRAM_HIDE_BLOCKED_MESSAGE,
  MENTORSHIP_PROGRAM_UNHIDE_BLOCKED_MESSAGE,
  MENTORSHIP_PROGRAM_VISIBILITY_FAILED_MESSAGE,
} from '@lfx-one/shared/constants';
import { MentorshipAdminMenteesResponse, MentorshipAdminProgramPage, MentorshipProgramApplicant } from '@lfx-one/shared/interfaces';
import { FeatureFlagService } from '@services/feature-flag.service';
import { MentorshipAdminService } from '@services/mentorship-admin.service';
import { MentorshipService } from '@services/mentorship.service';
import { ProjectContextService } from '@services/project-context.service';
import { MessageService, ToastMessageOptions } from 'primeng/api';
import { DialogService } from 'primeng/dynamicdialog';
import { BehaviorSubject, NEVER, Observable, of, Subject, throwError } from 'rxjs';
import { beforeEach, describe, expect, it, MockInstance, vi } from 'vitest';

import { ProgramDetailComponent } from './program-detail.component';

/**
 * The real page with no DOM, for the tests that assert on state alone (`.claude/rules/unit-test-cost.md`): the same class, so
 * its signals, effects and service calls run as on the full template. Keep every DOM check on `ProgramDetailComponent`.
 */
@Component({ selector: 'lfx-mentorship-program-detail-state-only', template: '' })
class StateOnlyProgramDetailComponent extends ProgramDetailComponent {}

describe('ProgramDetailComponent', () => {
  const application = (overrides: Partial<MentorshipProgramApplicant> = {}): MentorshipProgramApplicant => ({
    id: 'app_1',
    name: 'Ifeoma Adeyemi',
    email: 'ifeoma.adeyemi@example.com',
    status: 'pending',
    termId: 'trm_fall26',
    termName: 'Fall 2026',
    createdOn: '2026-06-28',
    updatedOn: '2026-07-02',
    ...overrides,
  });

  const programPage = (): MentorshipAdminProgramPage => ({
    program: {
      id: 'mp_example_fall26',
      slug: 'example-program',
      name: 'Example Program',
      projectName: 'Example Foundation',
      status: 'accepting',
      stats: { mentors: 2, mentees: 1, graduated: 0 },
      createdOn: '2026-05-01',
      updatedOn: '2026-07-02',
    },
    tabCounts: { currentMentees: 2, pastMentees: null, mentors: 0, terms: 1 },
    terms: [{ id: 'trm_fall26', name: 'Fall 2026', status: 'open' }],
    submitter: { name: 'Jane Doe', email: 'jane.doe@example.org', avatarUrl: null },
  });

  const menteesPage = (): MentorshipAdminMenteesResponse => ({
    data: [application(), application({ id: 'app_2', name: 'Alex Rivera', email: 'alex.rivera@example.com', status: 'accepted' })],
    total: 2,
  });

  let fixture: ComponentFixture<ProgramDetailComponent>;
  let getProgram: ReturnType<typeof vi.fn<(programId: string) => Observable<MentorshipAdminProgramPage>>>;
  let getProgramMentees: ReturnType<typeof vi.fn>;
  let setProgramVisibility: ReturnType<typeof vi.fn>;
  let setMentorRequests: ReturnType<typeof vi.fn>;
  let routeParams: BehaviorSubject<Map<string, string>>;
  let getProgramActivityAccess: ReturnType<typeof vi.fn>;

  const buildWith = (
    options: {
      page?: Observable<MentorshipAdminProgramPage>;
      visibility?: Observable<void>;
      mentorRequests?: Observable<void>;
      lens?: 'me' | 'project';
      activityFlag?: boolean;
      canViewActivity?: boolean;
      /** The URL's `?tab=`. */
      tab?: string;
      /** Mounts the empty-template page, for a test that asserts on state only. */
      stateOnly?: boolean;
    } = {}
  ): void => {
    getProgramActivityAccess = vi.fn().mockReturnValue(of(options.canViewActivity ?? false));
    getProgram = vi.fn().mockReturnValue(options.page ?? of(programPage()));
    setProgramVisibility = vi.fn().mockReturnValue(options.visibility ?? of(undefined));
    setMentorRequests = vi.fn().mockReturnValue(options.mentorRequests ?? of(undefined));
    getProgramMentees = vi.fn().mockReturnValue(of(menteesPage()));
    routeParams = new BehaviorSubject(new Map([['programId', 'mp_example_fall26']]));

    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      imports: [ProgramDetailComponent],
      providers: [
        provideNoopAnimations(),
        provideRouter([]),
        MessageService,
        { provide: DialogService, useValue: { open: vi.fn() } },
        {
          provide: MentorshipAdminService,
          useValue: {
            getProgram,
            getProgramMentees,
            getProgramMentors: vi.fn().mockReturnValue(of({ data: [], total: 0 })),
            getProgramTerms: vi.fn().mockReturnValue(of({ data: [], total: 0 })),
            getApplicationTasks: vi.fn().mockReturnValue(of([])),
            setProgramVisibility,
            setMentorRequests,
            getProgramActivityAccess,
            getProgramActivity: vi.fn().mockReturnValue(of({ data: [] })),
          },
        },
        // The tab's task writes go through the shared mentorship service; no test here sends one.
        { provide: MentorshipService, useValue: { createTasks: vi.fn(), updateTask: vi.fn() } },
        {
          provide: ActivatedRoute,
          useValue: {
            paramMap: routeParams as never,
            snapshot: { data: { lens: options.lens ?? 'me' }, queryParamMap: convertToParamMap(options.tab ? { tab: options.tab } : {}) },
          },
        },
        { provide: ProjectContextService, useValue: { activeContext: () => ({ uid: 'project-uid', slug: 'gridflow' }) } },
        { provide: FeatureFlagService, useValue: { getBooleanFlag: () => signal(options.activityFlag ?? false) } },
      ],
    });

    fixture = TestBed.createComponent(options.stateOnly ? StateOnlyProgramDetailComponent : ProgramDetailComponent);
    settle();
  };

  /** Runs the effects that start the reads, then renders what they wrote. */
  const settle = (): void => {
    fixture.detectChanges();
    fixture.detectChanges();
  };

  const build = (): void => buildWith();

  const element = (): HTMLElement => fixture.nativeElement as HTMLElement;
  const showTab = (tab: string): void => {
    fixture.componentInstance['onTabChange'](tab as never);
    settle();
  };
  const tabText = (value: string): string =>
    (element().querySelector(`[data-testid="mentorship-program-detail-tab-${value}"]`)?.textContent ?? '').replace(/\s+/g, ' ').trim();

  describe('on the Project lens', () => {
    beforeEach(() => buildWith({ lens: 'project' }));

    it('links back to the Project lens’s Mentorship Programs, naming its project', () => {
      expect(element().querySelector('[data-testid="mentorship-program-detail-back"] a')?.getAttribute('href')).toBe('/project/mentorship?project=gridflow');
    });

    it('opens the Project lens’s edit wizard from Edit Program, keeping its project', () => {
      const navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);

      element().querySelector<HTMLButtonElement>('[data-testid="mentorship-program-detail-edit"] button')!.click();

      expect(navigate).toHaveBeenCalledWith(['/project/mentorship', 'enroll'], { queryParams: { project: 'gridflow', programId: 'mp_example_fall26' } });
    });
  });

  describe('the tab in the URL', () => {
    const activeTab = (): string => fixture.componentInstance['activeTab']();

    it('opens on the tab the URL names, so Back from a mentee’s details returns to it', () => {
      buildWith({ tab: 'past-mentees' });
      expect(activeTab()).toBe('past-mentees');
    });

    it('opens on the first tab when the URL names one the program does not show', () => {
      buildWith({ tab: 'activity' });
      expect(activeTab()).toBe('current-mentees');
    });

    it('opens on Activity once its access read answers', () => {
      buildWith({ tab: 'activity', activityFlag: true, canViewActivity: true });
      expect(activeTab()).toBe('activity');
    });

    it('puts a picked tab into the URL', () => {
      buildWith({ lens: 'project', tab: 'past-mentees' });
      const replaceState = vi.spyOn(TestBed.inject(Location), 'replaceState').mockImplementation(() => undefined);

      showTab('terms');

      expect(activeTab()).toBe('terms');
      expect(replaceState.mock.lastCall?.[0]).toContain('tab=terms');
    });

    it('stays on the open tab when a refresh first shows the one the URL named, and still opens that one on a click', () => {
      buildWith({ tab: 'mentors', page: of({ ...programPage(), program: { ...programPage().program, status: 'pending-review' } }) });
      expect(activeTab()).toBe('terms');

      getProgram.mockReturnValue(of(programPage()));
      fixture.componentInstance['refreshCounts']();
      fixture.detectChanges();
      expect(activeTab()).toBe('terms');

      showTab('mentors');
      expect(activeTab()).toBe('mentors');
    });

    it('sends a mentee’s name to their details with the tab and the project to come back to', () => {
      buildWith({ lens: 'project' });
      expect(element().querySelector('[data-testid="mentorship-current-mentee-link-app_2"]')?.getAttribute('href')).toBe(
        '/project/mentorship/mp_example_fall26/applications/app_2?project=gridflow&tab=current-mentees'
      );
    });
  });

  describe('the Activity tab', () => {
    const tabValues = (): (string | null)[] =>
      Array.from(element().querySelectorAll('[data-testid^="mentorship-program-detail-tab-"]'))
        .map((tab) => tab.getAttribute('data-testid'))
        .filter((id) => id !== 'mentorship-program-detail-tab-panel')
        .map((id) => id?.replace('mentorship-program-detail-tab-', '') ?? null);

    it('asks nothing and lists no Activity tab while the flag is off', () => {
      buildWith({ activityFlag: false, canViewActivity: true });
      expect(getProgramActivityAccess).not.toHaveBeenCalled();
      expect(tabValues()).not.toContain('activity');
    });

    it('lists Activity last, with no count, for an auditor while the flag is on', () => {
      buildWith({ activityFlag: true, canViewActivity: true });
      expect(getProgramActivityAccess).toHaveBeenCalledWith('mp_example_fall26');
      expect(tabValues()).toEqual(['current-mentees', 'past-mentees', 'mentors', 'terms', 'activity']);
      expect(tabText('activity')).toBe('Activity');
      showTab('activity');
      expect(element().querySelector('[data-testid="mentorship-activity-tab"]')).not.toBeNull();
    });

    it('lists no Activity tab for a viewer who is not an auditor, such as a mentor', () => {
      buildWith({ activityFlag: true, canViewActivity: false });
      expect(tabValues()).not.toContain('activity');
    });
  });

  describe('with a program page', () => {
    beforeEach(() => build());

    it('reads the page for the program in the route', () => {
      expect(getProgram).toHaveBeenCalledWith('mp_example_fall26');
    });

    it('links back to the Me lens Admin', () => {
      expect(element().querySelector('[data-testid="mentorship-program-detail-back"] a')?.getAttribute('href')).toBe('/mentorship/admin');
    });

    it('opens the enroll wizard in edit mode for this program from Edit Program', () => {
      const navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);

      element().querySelector<HTMLButtonElement>('[data-testid="mentorship-program-detail-edit"] button')!.click();

      expect(navigate).toHaveBeenCalledWith(['/mentorship/admin', 'enroll'], { queryParams: { programId: 'mp_example_fall26' } });
    });

    it('opens on the Current Mentees tab, handing it the program id and the terms', () => {
      expect(element().querySelector('[data-testid="mentorship-current-mentees-tab"]')).not.toBeNull();
      expect(element().querySelector('[data-testid="mentorship-past-mentees-tab"]')).toBeNull();
      expect(element().querySelector('[data-testid="mentorship-current-mentee-row-app_1"]')).not.toBeNull();
      expect(getProgramMentees).toHaveBeenCalledWith('mp_example_fall26', expect.objectContaining({ type: 'current' }));
    });

    it('shows the counts the page carries, and a dash for one that could not be read', () => {
      expect(tabText('current-mentees')).toBe('Current Mentees 2');
      expect(tabText('past-mentees')).toBe('Past Mentees –');
      expect(tabText('mentors')).toBe('Mentors 0');
      expect(tabText('terms')).toBe('Terms 1');
    });

    it('shows the Past Mentees tab without the current tab’s write affordances', () => {
      showTab('past-mentees');

      expect(element().querySelector('[data-testid="mentorship-past-mentees-tab"]')).not.toBeNull();
      expect(element().querySelector('[data-testid="mentorship-current-mentee-note-app_1"]')).toBeNull();
      expect(element().querySelector('[data-testid="mentorship-current-mentee-actions-app_1"]')).toBeNull();
    });

    it('reads the counts again without the loading state when a decision changes them', () => {
      const refreshed = programPage();
      refreshed.tabCounts = { ...refreshed.tabCounts, currentMentees: 1 };
      getProgram.mockReturnValue(of(refreshed));
      const isLoading = vi.spyOn(fixture.componentInstance['isLoading'], 'set');

      fixture.componentInstance['refreshCounts']();
      settle();

      expect(getProgram).toHaveBeenCalledTimes(2);
      expect(isLoading).not.toHaveBeenCalled();
      expect(tabText('current-mentees')).toBe('Current Mentees 1');
      expect(element().querySelector('[data-testid="mentorship-current-mentees-tab"]')).not.toBeNull();
    });

    it('keeps the counts on screen when reading them again fails', () => {
      getProgram.mockReturnValue(throwError(() => new HttpErrorResponse({ status: 500 })));

      fixture.componentInstance['refreshCounts']();
      settle();

      expect(tabText('current-mentees')).toBe('Current Mentees 2');
      expect(fixture.componentInstance['pageError']()).toBeNull();
    });

    it('hands Current Mentees a refresh that still updates the counts after that tab is destroyed', () => {
      const refreshed = programPage();
      refreshed.tabCounts = { ...refreshed.tabCounts, currentMentees: 1 };
      getProgram.mockReturnValue(of(refreshed));
      const countsRefresh: () => void = fixture.componentInstance['countsRefresh'];

      showTab('mentors');
      countsRefresh();
      settle();

      expect(tabText('current-mentees')).toBe('Current Mentees 1');
    });

    it('drops a refresh that answers after a newer one started', () => {
      const older = new Subject<MentorshipAdminProgramPage>();
      const newer = new Subject<MentorshipAdminProgramPage>();
      getProgram.mockReturnValueOnce(older).mockReturnValueOnce(newer);
      const stale = programPage();
      stale.tabCounts = { ...stale.tabCounts, currentMentees: 5 };
      const fresh = programPage();
      fresh.tabCounts = { ...fresh.tabCounts, currentMentees: 1 };

      fixture.componentInstance['refreshCounts']();
      fixture.componentInstance['refreshCounts']();
      newer.next(fresh);
      newer.complete();
      older.next(stale);
      older.complete();
      settle();

      expect(tabText('current-mentees')).toBe('Current Mentees 1');
    });
  });

  describe('with a pending program', () => {
    const pendingPage = (): MentorshipAdminProgramPage => {
      const page = programPage();
      page.program.status = 'pending-review';
      return page;
    };

    beforeEach(() => buildWith({ page: of(pendingPage()) }));

    it('shows the Terms tab only and opens on it, reading no mentees', () => {
      expect(tabText('terms')).toBe('Terms 1');
      expect(element().querySelectorAll('[role="tab"]')).toHaveLength(1);
      expect(element().querySelector('[data-testid="mentorship-current-mentees-tab"]')).toBeNull();
      expect(element().querySelector('[role="tabpanel"]')?.id).toBe('mentorship-program-detail-tab-panel-terms');
      expect(getProgramMentees).not.toHaveBeenCalled();
    });

    it('shows all four tabs once a refresh reads the program as published, staying on Terms', () => {
      getProgram.mockReturnValue(of(programPage()));

      fixture.componentInstance['refreshCounts']();
      settle();

      expect(element().querySelectorAll('[role="tab"]')).toHaveLength(4);
      expect(fixture.componentInstance['activeTab']()).toBe('terms');
    });
  });

  it('opens another program on its own first tab when the route reuses the page', () => {
    buildWith({ page: of({ ...programPage(), program: { ...programPage().program, status: 'pending-review' } }) });
    expect(fixture.componentInstance['activeTab']()).toBe('terms');
    getProgram.mockReturnValue(of({ ...programPage(), program: { ...programPage().program, id: 'mp_other' } }));

    routeParams.next(new Map([['programId', 'mp_other']]));
    settle();

    expect(getProgram).toHaveBeenLastCalledWith('mp_other');
    expect(fixture.componentInstance['activeTab']()).toBe('current-mentees');
    expect(element().querySelector('[data-testid="mentorship-current-mentees-tab"]')).not.toBeNull();
  });

  it('falls back to the first tab when a refresh hides the open one', () => {
    build();
    showTab('mentors');
    const pending = programPage();
    pending.program.status = 'pending-review';
    getProgram.mockReturnValue(of(pending));

    fixture.componentInstance['refreshCounts']();
    settle();

    expect(fixture.componentInstance['activeTab']()).toBe('terms');
    expect(element().querySelector('[data-testid="mentorship-mentors-tab"]')).toBeNull();
  });

  describe('hiding and unhiding the program', () => {
    let addToast: MockInstance<MessageService['add']>;
    const toasts = (): ToastMessageOptions[] => addToast.mock.calls.map(([message]) => message);

    const buildAndSpy = (visibility?: Observable<void>): void => {
      buildWith({ visibility });
      addToast = vi.spyOn(TestBed.inject(MessageService), 'add');
    };

    it('hides the program, shows a toast and reads the header again', () => {
      buildAndSpy();
      fixture.componentInstance['onVisibilityChange']('hide');

      expect(setProgramVisibility).toHaveBeenCalledWith('mp_example_fall26', 'hide');
      expect(toasts()).toEqual([expect.objectContaining({ severity: 'success', detail: MENTORSHIP_PROGRAM_HIDDEN_MESSAGE })]);
      expect(getProgram).toHaveBeenCalledTimes(2);
      expect(fixture.componentInstance['visibilityBusy']()).toBe(false);
    });

    it('lands the change and its toast even when the admin leaves the page first', () => {
      const pending = new Subject<void>();
      buildAndSpy(pending);
      fixture.componentInstance['onVisibilityChange']('hide');
      fixture.destroy();

      expect(pending.observed).toBe(true);
      pending.next();
      pending.complete();

      expect(toasts()).toEqual([expect.objectContaining({ severity: 'success', detail: MENTORSHIP_PROGRAM_HIDDEN_MESSAGE })]);
    });

    it('ignores a second change while one is saving', () => {
      const pending = new Subject<void>();
      buildAndSpy(pending);
      fixture.componentInstance['onVisibilityChange']('hide');
      fixture.componentInstance['onVisibilityChange']('hide');

      expect(setProgramVisibility).toHaveBeenCalledTimes(1);
      expect(fixture.componentInstance['visibilityBusy']()).toBe(true);
    });

    it.each([
      ['hide', MENTORSHIP_PROGRAM_HIDE_BLOCKED_MESSAGE],
      ['unhide', MENTORSHIP_PROGRAM_UNHIDE_BLOCKED_MESSAGE],
    ] as const)('explains a refused %s and reads the header again', (action, message) => {
      buildAndSpy(throwError(() => new HttpErrorResponse({ status: 409 })));
      fixture.componentInstance['onVisibilityChange'](action);

      expect(toasts()).toEqual([expect.objectContaining({ severity: 'error', detail: message })]);
      expect(getProgram).toHaveBeenCalledTimes(2);
    });

    it('shows the server text for the impersonation 403', () => {
      buildAndSpy(
        throwError(
          () => new HttpErrorResponse({ status: 403, error: { code: MENTORSHIP_IMPERSONATION_READ_ONLY_ERROR_CODE, message: 'Read-only while impersonating' } })
        )
      );
      fixture.componentInstance['onVisibilityChange']('hide');

      expect(toasts()).toEqual([expect.objectContaining({ severity: 'error', detail: 'Read-only while impersonating' })]);
    });

    it('shows a generic failure for a 403 that is not the impersonation one', () => {
      buildAndSpy(throwError(() => new HttpErrorResponse({ status: 403, error: { message: 'Forbidden' } })));
      fixture.componentInstance['onVisibilityChange']('hide');

      expect(toasts()).toEqual([expect.objectContaining({ severity: 'error', detail: MENTORSHIP_PROGRAM_VISIBILITY_FAILED_MESSAGE })]);
    });

    it('shows a generic failure for any other error, without reading the header again', () => {
      buildAndSpy(throwError(() => new HttpErrorResponse({ status: 500 })));
      fixture.componentInstance['onVisibilityChange']('unhide');

      expect(toasts()).toEqual([expect.objectContaining({ severity: 'error', detail: MENTORSHIP_PROGRAM_VISIBILITY_FAILED_MESSAGE })]);
      expect(getProgram).toHaveBeenCalledTimes(1);
    });
  });

  describe('the accept mentor requests setting', () => {
    let addToast: MockInstance<MessageService['add']>;
    const toasts = (): ToastMessageOptions[] => addToast.mock.calls.map(([message]) => message);
    const program = () => fixture.componentInstance['page']()?.program;

    const buildAndSpy = (mentorRequests?: Observable<void>): void => {
      buildWith({ mentorRequests, stateOnly: true });
      addToast = vi.spyOn(TestBed.inject(MessageService), 'add');
    };

    it.each([
      [true, MENTORSHIP_MENTOR_REQUESTS_ON_MESSAGE],
      [false, MENTORSHIP_MENTOR_REQUESTS_OFF_MESSAGE],
    ])('saves %s, shows a toast and reads the header again', (accept, message) => {
      buildAndSpy();
      fixture.componentInstance['onMentorRequestsChange'](accept);

      expect(setMentorRequests).toHaveBeenCalledWith('mp_example_fall26', accept);
      expect(toasts()).toEqual([expect.objectContaining({ severity: 'success', detail: message })]);
      expect(getProgram).toHaveBeenCalledTimes(2);
      expect(fixture.componentInstance['mentorRequestsBusy']()).toBe(false);
    });

    it('shows the new value while saving, with whether requests are open unknown, and ignores a second change', () => {
      const pending = new Subject<void>();
      buildAndSpy(pending);
      fixture.componentInstance['onMentorRequestsChange'](true);
      fixture.componentInstance['onMentorRequestsChange'](false);

      expect(program()).toMatchObject({ acceptMentorRequests: true, mentorRequestsOpen: undefined });
      expect(setMentorRequests).toHaveBeenCalledTimes(1);
      expect(fixture.componentInstance['mentorRequestsBusy']()).toBe(true);
    });

    it('puts the old values back, shows a generic failure and reads the header again when the save fails', () => {
      const failing = new Subject<void>();
      buildAndSpy(failing);
      fixture.componentInstance['page'].update(
        (page) => page && { ...page, program: { ...page.program, acceptMentorRequests: false, mentorRequestsOpen: false } }
      );
      fixture.componentInstance['onMentorRequestsChange'](true);
      // The re-read after the failure stays in flight, so the restored values are what the page shows meanwhile.
      getProgram.mockReturnValue(NEVER);
      failing.error(new HttpErrorResponse({ status: 500 }));

      expect(program()).toMatchObject({ acceptMentorRequests: false, mentorRequestsOpen: false });
      expect(toasts()).toEqual([expect.objectContaining({ severity: 'error', detail: MENTORSHIP_MENTOR_REQUESTS_SAVE_FAILED_MESSAGE })]);
      expect(fixture.componentInstance['mentorRequestsBusy']()).toBe(false);
      expect(getProgram).toHaveBeenCalledTimes(2);
    });

    it('shows the server text for the impersonation 403', () => {
      buildAndSpy(
        throwError(
          () => new HttpErrorResponse({ status: 403, error: { code: MENTORSHIP_IMPERSONATION_READ_ONLY_ERROR_CODE, message: 'Read-only while impersonating' } })
        )
      );
      fixture.componentInstance['onMentorRequestsChange'](true);

      expect(program()?.acceptMentorRequests).toBeFalsy();
      expect(toasts()).toEqual([expect.objectContaining({ severity: 'error', detail: 'Read-only while impersonating' })]);
    });
  });

  describe('when the page cannot be shown', () => {
    const failWith = (status: number): void => buildWith({ page: throwError(() => new HttpErrorResponse({ status })) });

    it('shows a no-access state for a 403', () => {
      failWith(403);

      expect(element().querySelector('[data-testid="mentorship-admin-program-no-access"]')).not.toBeNull();
      expect(element().querySelector('[data-testid="mentorship-admin-program-not-found"]')).toBeNull();
      expect(element().querySelector('[data-testid="mentorship-current-mentees-tab"]')).toBeNull();
    });

    it('shows a not-found state for a 404', () => {
      failWith(404);

      expect(element().querySelector('[data-testid="mentorship-admin-program-not-found"]')).not.toBeNull();
      expect(element().querySelector('[data-testid="mentorship-admin-program-no-access"]')).toBeNull();
    });

    it('shows an inline error with Retry for any other failure, and reads the page again on Retry', () => {
      failWith(503);

      expect(element().querySelector('[data-testid="mentorship-admin-program-load-error"]')).not.toBeNull();
      expect(element().querySelector('[data-testid="mentorship-admin-program-not-found"]')).toBeNull();

      getProgram.mockReturnValue(of(programPage()));
      element().querySelector<HTMLElement>('[data-testid="mentorship-admin-program-retry"]')?.querySelector<HTMLButtonElement>('button')?.click();
      settle();

      expect(getProgram).toHaveBeenCalledTimes(2);
      expect(element().querySelector('[data-testid="mentorship-admin-program-load-error"]')).toBeNull();
      expect(element().querySelector('[data-testid="mentorship-current-mentees-tab"]')).not.toBeNull();
    });
  });
});
