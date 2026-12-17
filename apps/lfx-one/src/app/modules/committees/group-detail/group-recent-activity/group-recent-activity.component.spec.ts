// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Router } from '@angular/router';
import { ActivityEvent, ActivityFeedItem, Committee, PaginatedResponse, PastMeeting } from '@lfx-one/shared/interfaces';
import { CommitteeService } from '@services/committee.service';
import { MeetingService } from '@services/meeting.service';
import { ProjectContextService } from '@services/project-context.service';
import { SurveyService } from '@services/survey.service';
import { UiDrawerService } from '@shared/uikit/drawer/drawer.service';
import { DialogService } from 'primeng/dynamicdialog';
import { Observable, of, Subject } from 'rxjs';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { GroupRecentActivityComponent } from './group-recent-activity.component';

const COMMITTEE = { uid: 'c-1', enable_voting: true, calendar: { public: true } } as Committee;

const event = (type: 'meeting_held' | 'survey_published' | 'document_uploaded', id: string): ActivityEvent => {
  const base = { occurred_at: '2026-12-10T10:00:00Z', committee_uid: 'c-1' };
  if (type === 'meeting_held')
    return { ...base, type, payload: { meeting_id: `m-${id}`, meeting_occurrence_id: `o-${id}`, title: `Sync ${id}`, password: null } };
  if (type === 'survey_published') return { ...base, type, payload: { survey_uid: `s-${id}`, title: `Poll ${id}`, status: 'open' } };
  return { ...base, type, payload: { document_uid: `d-${id}`, name: `Doc ${id}`, document_type: 'folder' } };
};

describe('GroupRecentActivityComponent', () => {
  let page$: Subject<PaginatedResponse<ActivityEvent>>;
  let getPage: ReturnType<typeof vi.fn>;
  let navigate: ReturnType<typeof vi.fn>;
  let openDrawer: ReturnType<typeof vi.fn>;

  const render = async (inputs: Record<string, unknown> = {}): Promise<ComponentFixture<GroupRecentActivityComponent>> => {
    const fixture = TestBed.createComponent(GroupRecentActivityComponent);
    fixture.componentRef.setInput('committee', COMMITTEE);
    fixture.componentRef.setInput('roleLoading', false);
    for (const [name, value] of Object.entries(inputs)) fixture.componentRef.setInput(name, value);
    await fixture.whenStable();
    return fixture;
  };
  const load = async (fixture: ComponentFixture<GroupRecentActivityComponent>, response: PaginatedResponse<ActivityEvent>): Promise<void> => {
    page$.next(response);
    await fixture.whenStable();
  };
  const query = (fixture: ComponentFixture<GroupRecentActivityComponent>, testId: string): HTMLElement | null =>
    fixture.nativeElement.querySelector(`[data-testid="${testId}"]`);

  beforeEach(() => {
    page$ = new Subject();
    getPage = vi.fn((): Observable<PaginatedResponse<ActivityEvent>> => page$);
    navigate = vi.fn(() => Promise.resolve(true));
    openDrawer = vi.fn(() => ({ closed: new Subject(), close: vi.fn() }));
    const pastMeeting = { id: 'm-1', meeting_type: 'Technical', duration: 45 } as PastMeeting;
    TestBed.configureTestingModule({
      imports: [GroupRecentActivityComponent],
      providers: [
        { provide: CommitteeService, useValue: { getCommitteeActivityPage: getPage } },
        { provide: MeetingService, useValue: { getPastMeetingsByCommittee: vi.fn(() => of([pastMeeting])) } },
        { provide: UiDrawerService, useValue: { open: openDrawer } },
        { provide: Router, useValue: { navigate } },
        { provide: SurveyService, useValue: { getSurvey: vi.fn(() => of(null)) } },
        { provide: DialogService, useValue: {} },
        { provide: ProjectContextService, useValue: { activeContext: signal(null), canWrite: signal(false) } },
      ],
    });
  });

  it('waits for the role, then shows up to 10 rows with meeting meta and an All activity button', async () => {
    const fixture = await render({ roleLoading: true });
    expect(getPage).not.toHaveBeenCalled();
    expect(query(fixture, 'group-recent-activity-loading')).not.toBeNull();

    fixture.componentRef.setInput('roleLoading', false);
    await fixture.whenStable();
    expect(getPage).toHaveBeenCalledWith('c-1', 10);
    await load(fixture, { data: [event('meeting_held', '1'), event('document_uploaded', '2')], page_token: 'next' });

    expect(query(fixture, 'group-activity-item-past_meeting-o-1')?.textContent).toContain('Technical · 45m');
    query(fixture, 'group-recent-activity-all')?.querySelector('button')?.click();
    expect(openDrawer).toHaveBeenCalledTimes(1);
  });

  it('hides All activity when the first page is the whole feed', async () => {
    const fixture = await render();
    await load(fixture, { data: [event('document_uploaded', '1')] });
    expect(query(fixture, 'group-recent-activity-all')).toBeNull();
  });

  it('filters to what a visitor may see and words the empty state for them', async () => {
    const fixture = await render({ visitor: true, committee: { ...COMMITTEE, calendar: { public: false } } });
    await load(fixture, { data: [event('meeting_held', '1'), event('survey_published', '2')] });
    expect(query(fixture, 'group-recent-activity-empty')?.textContent).toContain('Recent documents will appear here.');
  });

  it('says the feed failed instead of showing an empty feed', async () => {
    const fixture = await render();
    page$.error(new Error('boom'));
    await fixture.whenStable();
    expect(query(fixture, 'group-recent-activity-error')).not.toBeNull();
    expect(query(fixture, 'group-recent-activity-empty')).toBeNull();
  });

  it('keeps All activity for a visitor whose first page filters to nothing', async () => {
    const fixture = await render({ visitor: true, committee: { ...COMMITTEE, calendar: { public: false } } });
    await load(fixture, { data: [event('survey_published', '1')], page_token: 'next' });
    expect(query(fixture, 'group-recent-activity-empty')).not.toBeNull();
    expect(query(fixture, 'group-recent-activity-all')).not.toBeNull();
  });

  it('opens a survey from the drawer only once the drawer has closed', async () => {
    const closed = new Subject<void>();
    openDrawer.mockReturnValue({ closed, close: vi.fn() });
    const fixture = await render();
    await load(fixture, { data: [event('survey_published', '1')], page_token: 'next' });
    query(fixture, 'group-recent-activity-all')?.querySelector('button')?.click();
    const component = fixture.componentInstance as unknown as {
      selectFromDrawer: (item: ActivityFeedItem) => void;
      surveyDrawerVisible: () => boolean;
    };

    component.selectFromDrawer({ type: 'survey', key: 'survey-s-1', label: '', timestamp: '', icon: '', action: { kind: 'survey-drawer', surveyUid: 's-1' } });
    expect(component.surveyDrawerVisible()).toBe(false);

    closed.next();
    expect(component.surveyDrawerVisible()).toBe(true);
  });

  it('keeps the drawer filtered for a visitor who opens it during a role refresh', async () => {
    const fixture = await render({ visitor: true });
    await load(fixture, { data: [event('document_uploaded', '1')], page_token: 'next' });
    // A silent refresh reads as a member until the role loads again.
    fixture.componentRef.setInput('roleLoading', true);
    fixture.componentRef.setInput('visitor', false);
    await fixture.whenStable();

    query(fixture, 'group-recent-activity-all')?.querySelector('button')?.click();
    expect(openDrawer).toHaveBeenCalledTimes(1);
    expect((fixture.componentInstance as unknown as { drawerVisitor: () => boolean }).drawerVisitor()).toBe(true);
  });

  it('gives a member an unfiltered drawer', async () => {
    const fixture = await render();
    await load(fixture, { data: [event('document_uploaded', '1')], page_token: 'next' });
    query(fixture, 'group-recent-activity-all')?.querySelector('button')?.click();
    expect((fixture.componentInstance as unknown as { drawerVisitor: () => boolean }).drawerVisitor()).toBe(false);
  });

  it('opens a past meeting, and sends a folder to the Documents tab', async () => {
    const fixture = await render();
    const tabs: string[] = [];
    fixture.componentInstance.tabNavigated.subscribe((tab) => tabs.push(tab));
    await load(fixture, { data: [event('meeting_held', '1'), event('document_uploaded', '2')] });

    query(fixture, 'group-activity-item-past_meeting-o-1')?.click();
    query(fixture, 'group-activity-item-document-folder-d-2')?.click();

    expect(navigate).toHaveBeenCalledWith(['/meetings', 'm-1'], {});
    expect(tabs).toEqual(['documents']);
  });
});
