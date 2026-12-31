// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { NgClass } from '@angular/common';
import { NO_ERRORS_SCHEMA, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Router } from '@angular/router';
import { Committee, PendingActionItem, Vote } from '@lfx-one/shared/interfaces';
import { CommitteeService } from '@services/committee.service';
import { FeatureFlagService } from '@services/feature-flag.service';
import { MeetingService } from '@services/meeting.service';
import { SurveyService } from '@services/survey.service';
import { VoteService } from '@services/vote.service';
import { WeeklyBriefService } from '@services/weekly-brief.service';
import { HiddenActionsService } from '@shared/services/hidden-actions.service';
import { MessageService } from 'primeng/api';
import { of } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { CommitteeOverviewComponent } from './committee-overview.component';

describe('CommitteeOverviewComponent vote navigation', () => {
  let fixture: ComponentFixture<CommitteeOverviewComponent>;
  let navigate: ReturnType<typeof vi.fn>;
  let addMessage: ReturnType<typeof vi.fn>;

  beforeEach(async () => {
    navigate = vi.fn().mockResolvedValue(true);
    addMessage = vi.fn();
    TestBed.configureTestingModule({
      imports: [CommitteeOverviewComponent],
      providers: [
        { provide: Router, useValue: { navigate } },
        { provide: CommitteeService, useValue: {} },
        { provide: MeetingService, useValue: { getMeetingsCountByCommittee: () => of(0), getPastMeetingsByCommittee: () => of([]) } },
        { provide: VoteService, useValue: { getVotesByCommittee: () => of([]), mergeRecentlyOpenedVotes: (votes: Vote[]) => votes } },
        { provide: SurveyService, useValue: { getSurveysByCommittee: () => of([]) } },
        { provide: MessageService, useValue: { add: addMessage } },
        { provide: FeatureFlagService, useValue: { getBooleanFlag: () => signal(false) } },
        { provide: WeeklyBriefService, useValue: {} },
        { provide: HiddenActionsService, useValue: { isActionHidden: () => false } },
      ],
    }).overrideComponent(CommitteeOverviewComponent, { set: { template: '', imports: [] } });

    fixture = TestBed.createComponent(CommitteeOverviewComponent);
    fixture.componentRef.setInput('committee', { uid: 'committee-1', name: 'Synthetic Group' } as Committee);
    fixture.detectChanges();
    await fixture.whenStable();
  });

  afterEach(() => fixture.destroy());

  it('falls back to the Votes tab without navigating or showing a toast when a pending vote has no uid', () => {
    const tabNavigated = vi.fn();
    fixture.componentInstance.tabNavigated.subscribe(tabNavigated);
    const item: PendingActionItem = {
      type: 'Vote',
      badge: 'Synthetic Group',
      text: 'Synthetic vote',
      icon: 'fa-light fa-check-to-slot',
      severity: 'info',
      buttonText: 'Review and Vote',
      buttonLink: undefined,
    };

    fixture.componentInstance.handlePendingActionClick(item);

    expect(tabNavigated).toHaveBeenCalledExactlyOnceWith('votes');
    expect(navigate).not.toHaveBeenCalled();
    expect(addMessage).not.toHaveBeenCalled();
  });

  it.each(['vote-open', 'vote/invalid', 'vote?invalid', 'vote#invalid'])('opens %s as one vote-id segment', (uid) => {
    fixture.componentInstance.openVote(uid);

    expect(navigate).toHaveBeenCalledExactlyOnceWith(['/votes', uid]);
  });
});

describe('CommitteeOverviewComponent redesigned', () => {
  const setup = async (redesigned: boolean) => {
    const requests = {
      activity: vi.fn(() => of([])),
      meetingsCount: vi.fn(() => of(0)),
      pastMeetings: vi.fn(() => of([])),
      votes: vi.fn(() => of([])),
      surveys: vi.fn(() => of([])),
    };
    TestBed.configureTestingModule({
      imports: [CommitteeOverviewComponent],
      providers: [
        { provide: Router, useValue: { navigate: vi.fn() } },
        { provide: CommitteeService, useValue: { getCommitteeActivity: requests.activity } },
        { provide: MeetingService, useValue: { getMeetingsCountByCommittee: requests.meetingsCount, getPastMeetingsByCommittee: requests.pastMeetings } },
        { provide: VoteService, useValue: { getVotesByCommittee: requests.votes, mergeRecentlyOpenedVotes: (votes: Vote[]) => votes } },
        { provide: SurveyService, useValue: { getSurveysByCommittee: requests.surveys } },
        { provide: MessageService, useValue: { add: vi.fn() } },
        { provide: FeatureFlagService, useValue: { getBooleanFlag: () => signal(true) } },
        { provide: WeeklyBriefService, useValue: {} },
        { provide: HiddenActionsService, useValue: { isActionHidden: () => false } },
      ],
    }).overrideComponent(CommitteeOverviewComponent, { set: { imports: [NgClass], schemas: [NO_ERRORS_SCHEMA] } });
    const fixture = TestBed.createComponent(CommitteeOverviewComponent);
    fixture.componentRef.setInput('committee', { uid: 'committee-1', name: 'Synthetic Group' } as Committee);
    fixture.componentRef.setInput('myRole', 'Member');
    fixture.componentRef.setInput('myRoleLoading', false);
    fixture.componentRef.setInput('engagementAccessible', true);
    fixture.componentRef.setInput('redesigned', redesigned);
    await fixture.whenStable();
    fixture.detectChanges();
    const host = fixture.nativeElement as HTMLElement;
    return { requests, text: host.textContent ?? '', has: (selector: string) => !!host.querySelector(selector) };
  };

  it('drops the v1 stats, meeting cards and activity feed, and their requests', async () => {
    const { requests, text, has } = await setup(true);

    expect(text).not.toMatch(/Active Votes|Open Surveys|Next Meeting|Past Meeting|Recent Activity/);
    expect(has('lfx-group-weekly-brief')).toBe(true);
    expect(has('lfx-weekly-brief-card')).toBe(false);
    expect(requests.activity).not.toHaveBeenCalled();
    expect(requests.meetingsCount).not.toHaveBeenCalled();
    expect(requests.pastMeetings).not.toHaveBeenCalled();
    // Pending actions still need these.
    expect(requests.votes).toHaveBeenCalledWith('committee-1');
    expect(requests.surveys).toHaveBeenCalledWith('committee-1');
  });

  it('keeps every v1 block and request by default', async () => {
    const { requests, text, has } = await setup(false);

    for (const label of ['Active Votes', 'Open Surveys', 'Next Meeting', 'Past Meeting', 'Recent Activity']) expect(text).toContain(label);
    expect(has('lfx-weekly-brief-card')).toBe(true);
    expect(requests.activity).toHaveBeenCalledWith('committee-1');
    expect(requests.meetingsCount).toHaveBeenCalledWith('committee-1');
    expect(requests.pastMeetings).toHaveBeenCalled();
  });
});
