// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { Component, input, NO_ERRORS_SCHEMA, output, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { Router } from '@angular/router';
import { ButtonComponent } from '@components/button/button.component';
import { PollStatus, PollType } from '@lfx-one/shared/enums';
import { Committee, Vote } from '@lfx-one/shared/interfaces';
import { VotesTableComponent } from '@app/modules/votes/components/votes-table/votes-table.component';
import { CommitteeService } from '@services/committee.service';
import { LensService } from '@services/lens.service';
import { MailingListService } from '@services/mailing-list.service';
import { UserService } from '@services/user.service';
import { VoteService } from '@services/vote.service';
import { MessageService } from 'primeng/api';
import { DialogService } from 'primeng/dynamicdialog';
import { Paginator } from 'primeng/paginator';
import { of } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { CommitteeVotesComponent } from './committee-votes.component';

/** Stands in for lfx-votes-table so the spec drives the real template bindings through its outputs. */
@Component({ selector: 'lfx-votes-table', template: '' })
class VotesTableStubComponent {
  public readonly canCancelVotes = input<boolean>(false);
  public readonly viewVote = output<string>();
  public readonly viewResults = output<string>();
  public readonly voteClosed = output<Vote>();
}

/** Stands in for lfx-vote-create-menu: the spec plays the user's row pick through its output. */
@Component({ selector: 'lfx-vote-create-menu', template: '' })
class VoteCreateMenuStubComponent {
  public readonly methodSelected = output<PollType>();
  public readonly isOpen = signal(false);
  public toggle = vi.fn();
}

describe('CommitteeVotesComponent', () => {
  let fixture: ComponentFixture<CommitteeVotesComponent>;
  let navigate: ReturnType<typeof vi.fn>;
  let fetchCommittee: ReturnType<typeof vi.fn>;

  const table = () => fixture.debugElement.query(By.directive(VotesTableStubComponent)).componentInstance as VotesTableStubComponent;
  const createMenu = () => fixture.debugElement.query(By.directive(VoteCreateMenuStubComponent)).componentInstance as VoteCreateMenuStubComponent;

  beforeEach(() => {
    navigate = vi.fn().mockResolvedValue(true);
    fetchCommittee = vi.fn();

    TestBed.configureTestingModule({
      imports: [CommitteeVotesComponent],
      providers: [
        { provide: Router, useValue: { navigate } },
        { provide: CommitteeService, useValue: { fetchCommittee } },
        { provide: LensService, useValue: { activeLens: signal('project') } },
        { provide: MessageService, useValue: { add: vi.fn() } },
      ],
    }).overrideComponent(CommitteeVotesComponent, {
      set: { imports: [ButtonComponent, VotesTableStubComponent, VoteCreateMenuStubComponent], schemas: [NO_ERRORS_SCHEMA] },
    });

    fixture = TestBed.createComponent(CommitteeVotesComponent);
    fixture.componentRef.setInput('committee', { uid: 'committee-1', project_slug: 'synthetic-project' } as Committee);
    fixture.detectChanges();
  });

  it.each(['vote-open', 'vote/invalid', 'vote?invalid', 'vote#invalid'])('opens a row with %s as one vote-id segment', (uid) => {
    table().viewVote.emit(uid);

    expect(navigate).toHaveBeenLastCalledWith(['/votes', uid]);
  });

  it('opts the group Votes tab into row-menu Cancel vote (#5968)', () => {
    expect(table().canCancelVotes()).toBe(true);
  });

  it('relays a row-menu close to the parent so it can hold the ended status (#4744)', () => {
    const closed = vi.fn();
    fixture.componentInstance.voteClosed.subscribe(closed);
    const vote = { uid: 'vote-1', status: 'ended' } as Vote;

    table().voteClosed.emit(vote);

    expect(closed).toHaveBeenCalledWith(vote);
  });

  it.each(['vote-ended', 'vote/invalid', 'vote?invalid', 'vote#invalid'])('opens Results with %s as one vote-id segment', (uid) => {
    table().viewResults.emit(uid);

    expect(navigate).toHaveBeenLastCalledWith(['/votes', uid], { queryParams: { tab: 'results' } });
  });

  describe('Create Vote dropdown (#2921)', () => {
    beforeEach(() => {
      fixture.componentRef.setInput('canEdit', true);
      fixture.componentRef.setInput('votesLoading', false);
      fixture.detectChanges();
    });

    it('turns the Create Vote button into a menu button that toggles the dropdown', () => {
      const trigger = fixture.nativeElement.querySelector('[data-testid="committee-votes-empty-create-btn"] button') as HTMLButtonElement;

      expect(trigger.getAttribute('aria-haspopup')).toBe('menu');
      trigger.click();
      expect(createMenu().toggle).toHaveBeenCalledTimes(1);
    });

    it.each([PollType.CONDORCET_IRV, PollType.INSTANT_RUNOFF_VOTE, PollType.MAJORITY])(
      're-checks write access, then opens the form for this group with the chosen method (%s)',
      (pollType) => {
        fetchCommittee.mockReturnValue(of({ uid: 'committee-1', writer: true }));

        createMenu().methodSelected.emit(pollType);

        expect(fetchCommittee).toHaveBeenCalledWith('committee-1');
        expect(navigate).toHaveBeenLastCalledWith(['/votes', 'create'], {
          queryParams: { committee_uid: 'committee-1', project: 'synthetic-project', poll_type: pollType },
        });
      }
    );

    it('still sends a user without write access back to the overview', () => {
      fetchCommittee.mockReturnValue(of({ uid: 'committee-1', writer: false }));

      createMenu().methodSelected.emit(PollType.GENERIC);

      expect(navigate).toHaveBeenLastCalledWith(['/project/overview'], { queryParams: { _notice: 'votes', project: 'synthetic-project' } });
    });
  });
});

describe('CommitteeVotesComponent — real table pagination (#6361)', () => {
  let fixture: ComponentFixture<CommitteeVotesComponent>;
  const votes: Vote[] = Array.from({ length: 40 }, (_, index) => ({
    uid: `vote-${index.toString().padStart(2, '0')}`,
    name: `Vote ${index.toString().padStart(2, '0')}`,
    project_uid: 'synthetic-project',
    committee_name: 'Synthetic Group',
    status: PollStatus.ACTIVE,
    end_time: '2026-12-31T12:00:00Z',
    poll_type: index % 2 === 0 ? PollType.INSTANT_RUNOFF_VOTE : PollType.GENERIC,
  }));
  const table = () => fixture.debugElement.query(By.directive(VotesTableComponent)).componentInstance as VotesTableComponent;
  const paginator = () => fixture.debugElement.query(By.directive(Paginator)).componentInstance as Paginator;
  const visibleRows = (): string[] =>
    Array.from(fixture.nativeElement.querySelectorAll('tr[data-testid^="votes-row-"]') as NodeListOf<HTMLElement>).map((row) =>
      row.getAttribute('data-testid')!.replace('votes-row-', '')
    );

  beforeEach(async () => {
    vi.useFakeTimers({ toFake: ['Date', 'setInterval', 'clearInterval'] });
    await TestBed.configureTestingModule({
      imports: [CommitteeVotesComponent],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideNoopAnimations(),
        { provide: Router, useValue: { navigate: vi.fn() } },
        { provide: CommitteeService, useValue: {} },
        { provide: LensService, useValue: { activeLens: signal('project') } },
        { provide: VoteService, useValue: { isAwaitingInvitationCount: () => false } },
        { provide: UserService, useValue: { user: signal({ sub: 'synthetic-viewer' }) } },
        { provide: MailingListService, useValue: {} },
        { provide: MessageService, useValue: { add: vi.fn() } },
        { provide: DialogService, useValue: { open: vi.fn() } },
      ],
    }).compileComponents();
    fixture = TestBed.createComponent(CommitteeVotesComponent);
    fixture.componentRef.setInput('committee', { uid: 'committee-1', project_slug: 'synthetic-project' } as Committee);
    fixture.componentRef.setInput('votesLoading', false);
    fixture.componentRef.setInput('votes', votes);
    await fixture.whenStable();
    await vi.advanceTimersByTimeAsync(300);
    await fixture.whenStable();
  });

  afterEach(() => {
    fixture?.destroy();
    vi.clearAllTimers();
    vi.useRealTimers();
  });

  async function selectType(pollType: PollType | null): Promise<void> {
    table().searchForm.controls.pollType.setValue(pollType);
    await vi.advanceTimersByTimeAsync(300);
    await fixture.whenStable();
  }

  it('returns to the first matching page on type changes and All, retaining page size', async () => {
    paginator().changePage(1);
    await fixture.whenStable();
    expect(paginator().getPage()).toBe(1);
    expect(visibleRows()).toEqual(votes.slice(10, 20).map((vote) => vote.uid));

    await selectType(PollType.INSTANT_RUNOFF_VOTE);
    const matching = votes.filter((vote) => vote.poll_type === PollType.INSTANT_RUNOFF_VOTE);
    expect(paginator().getPage()).toBe(0);
    expect(visibleRows()).toEqual(matching.slice(0, 10).map((vote) => vote.uid));

    paginator().changePage(1);
    await fixture.whenStable();
    expect(visibleRows()).toEqual(matching.slice(10).map((vote) => vote.uid));
    await selectType(null);
    expect(paginator().getPage()).toBe(0);
    expect(visibleRows()).toEqual(votes.slice(0, 10).map((vote) => vote.uid));

    paginator().rows = 5;
    paginator().onRppChange(new Event('change'));
    await fixture.whenStable();
    paginator().changePage(1);
    await fixture.whenStable();
    expect(visibleRows()).toEqual(votes.slice(5, 10).map((vote) => vote.uid));
    await selectType(PollType.INSTANT_RUNOFF_VOTE);
    expect(paginator().getPage()).toBe(0);
    expect(paginator().rows).toBe(5);
    expect(visibleRows()).toEqual(matching.slice(0, 5).map((vote) => vote.uid));
  });
});
