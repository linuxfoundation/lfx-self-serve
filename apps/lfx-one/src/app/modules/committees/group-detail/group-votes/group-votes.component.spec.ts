// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { Component, input, NO_ERRORS_SCHEMA, output, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { Router } from '@angular/router';
import { PollStatus, PollType, VoteSort } from '@lfx-one/shared/enums';
import { Committee, Vote, VoteFilterState } from '@lfx-one/shared/interfaces';
import { CommitteeService } from '@services/committee.service';
import { LensService } from '@services/lens.service';
import { UiButtonComponent } from '@shared/uikit/button/button.component';
import { UiEmptyStateComponent } from '@shared/uikit/empty-state/empty-state.component';
import { MessageService } from 'primeng/api';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { GroupListToolbarComponent } from '../group-list-toolbar/group-list-toolbar.component';
import { GroupVotesComponent } from './group-votes.component';

@Component({ selector: 'lfx-votes-table', template: '' })
class VotesTableStubComponent {
  public readonly externalFilters = input<VoteFilterState | null>(null);
  public readonly statusTab = input<string>('all');
  public readonly listTab = input<string | null>(null);
  public readonly loading = input<boolean>(false);
  public readonly showDraftTab = input<boolean>(true);
  public readonly viewVote = output<string>();
}

@Component({ selector: 'lfx-vote-create-menu', template: '' })
class VoteCreateMenuStubComponent {
  public readonly methodSelected = output<PollType>();
  public readonly isOpen = signal(false);
  public toggle = vi.fn();
}

const vote = (uid: string, status: PollStatus, overrides: Partial<Vote> = {}): Vote => ({ uid, name: `Vote ${uid}`, status, ...overrides }) as Vote;
const VOTES = [
  vote('a', PollStatus.ACTIVE, { poll_type: PollType.MAJORITY }),
  vote('b', PollStatus.ACTIVE),
  vote('d', PollStatus.DISABLED),
  vote('e', PollStatus.ENDED),
];

describe('GroupVotesComponent', () => {
  let fixture: ComponentFixture<GroupVotesComponent>;

  const toolbar = () => fixture.debugElement.query(By.directive(GroupListToolbarComponent)).componentInstance as GroupListToolbarComponent;
  const table = () => fixture.debugElement.query(By.directive(VotesTableStubComponent)).componentInstance as VotesTableStubComponent;
  const has = (testId: string): boolean => !!fixture.nativeElement.querySelector(`[data-testid="${testId}"]`);
  const render = (inputs: Record<string, unknown>): void => {
    for (const [name, value] of Object.entries(inputs)) fixture.componentRef.setInput(name, value);
    fixture.detectChanges();
  };

  beforeEach(() => {
    TestBed.configureTestingModule({
      imports: [GroupVotesComponent],
      providers: [
        { provide: Router, useValue: { navigate: vi.fn().mockResolvedValue(true) } },
        { provide: CommitteeService, useValue: { fetchCommittee: vi.fn() } },
        { provide: LensService, useValue: { activeLens: signal('project') } },
        { provide: MessageService, useValue: { add: vi.fn() } },
      ],
    }).overrideComponent(GroupVotesComponent, {
      set: {
        imports: [GroupListToolbarComponent, UiButtonComponent, UiEmptyStateComponent, VotesTableStubComponent, VoteCreateMenuStubComponent],
        schemas: [NO_ERRORS_SCHEMA],
      },
    });
    fixture = TestBed.createComponent(GroupVotesComponent);
    fixture.componentRef.setInput('committee', { uid: 'group-1', project_slug: 'synthetic-project' } as Committee);
  });

  it('counts each view and offers Draft and Create Vote to managers only', () => {
    render({ votes: VOTES, votesLoading: false, canEdit: true });
    expect(
      toolbar()
        .views()
        .map((view) => `${view.label} ${view.count}`)
    ).toEqual(['All 4', 'Active 2', 'Draft 1', 'Ended 1']);
    expect(table().showDraftTab()).toBe(true);
    expect(has('group-votes-create')).toBe(true);

    toolbar().view.set(PollStatus.DISABLED);
    render({ canEdit: false });
    expect(table().statusTab()).toBe('all');
    expect(
      toolbar()
        .views()
        .map((view) => view.label)
    ).toEqual(['All', 'Active', 'Ended']);
    expect(has('group-votes-create')).toBe(false);
  });

  it('hands the view, trimmed search, type and the view default sort to the table, and a view change resets a picked sort', () => {
    render({ votes: VOTES, votesLoading: false, canEdit: true });
    toolbar().view.set(PollStatus.ENDED);
    toolbar().search.set('  vote ');
    fixture.detectChanges();
    expect(table().statusTab()).toBe(PollStatus.ENDED);
    expect(table().listTab()).toBe(PollStatus.ENDED);
    expect(table().externalFilters()).toMatchObject({ search: 'vote', pollType: null, sort: VoteSort.RECENTLY_CLOSED });

    const component = fixture.componentInstance as unknown as { onSort(value: string): void; onPollType(value: string): void };
    component.onSort(VoteSort.CREATED_OLDEST);
    component.onPollType(PollType.MAJORITY);
    fixture.detectChanges();
    expect(
      toolbar()
        .chips()
        .map((chip) => chip.key)
    ).toEqual(['type', 'sort']);

    toolbar().view.set('all');
    fixture.detectChanges();
    expect(table().externalFilters()).toMatchObject({ pollType: PollType.MAJORITY, sort: VoteSort.CLOSING_SOONEST });
    toolbar().chipRemoved.emit('type');
    fixture.detectChanges();
    expect(toolbar().chips()).toEqual([]);
  });

  it('shows the table loader over the previous group rows while votes reload', () => {
    render({ votes: VOTES, votesLoading: true });
    expect(table().loading()).toBe(true);
  });

  it('shows the empty state for a group with no votes', () => {
    render({ votes: [], votesLoading: false });
    expect(has('group-votes-empty')).toBe(true);
  });

  it('offers Clear filters when the search matches nothing, and names the view when it is empty', () => {
    render({ votes: [vote('a', PollStatus.ACTIVE)], votesLoading: false });
    toolbar().search.set('missing');
    fixture.detectChanges();
    expect(has('group-votes-no-matches')).toBe(true);

    (fixture.nativeElement.querySelector('[data-testid="group-votes-clear-filters"] button') as HTMLButtonElement).click();
    toolbar().view.set(PollStatus.ENDED);
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('[data-testid="group-votes-empty-view"]')?.textContent).toContain('No ended votes');
  });
});
