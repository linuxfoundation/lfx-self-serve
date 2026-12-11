// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { provideRouter } from '@angular/router';
import { PollStatus } from '@lfx-one/shared';
import { VoteSort } from '@lfx-one/shared/enums';
import { VoteFilterState } from '@lfx-one/shared/interfaces';
import { MailingListService } from '@services/mailing-list.service';
import { UserService } from '@services/user.service';
import { VoteService } from '@services/vote.service';
import { MessageService } from 'primeng/api';
import { DialogService } from 'primeng/dynamicdialog';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { VotesTableComponent } from './votes-table.component';
import { ACTIVE_VOTES_CLOSING_SOONEST, GROUPS, NOW, vote, VOTES } from './votes-table.spec-helper';

/** The redesign's `rows` chrome (#6219): the host owns tabs, toolbar, loading and empty states; the table renders rows only. */
describe('VotesTableComponent — rows chrome', () => {
  let fixture: ComponentFixture<VotesTableComponent>;

  const filters = (overrides: Partial<VoteFilterState> = {}): VoteFilterState => ({
    search: '',
    status: PollStatus.ACTIVE,
    group: null,
    pollType: null,
    ...overrides,
  });

  beforeEach(async () => {
    // RxJS debounceTime uses intervals; leave Angular's timeout/rAF scheduler real.
    vi.useFakeTimers({ toFake: ['Date', 'setInterval', 'clearInterval'] });
    await TestBed.configureTestingModule({
      imports: [VotesTableComponent],
      providers: [
        provideRouter([]),
        provideNoopAnimations(),
        { provide: VoteService, useValue: { isAwaitingInvitationCount: () => false, cancellingVoteUids: signal(new Set<string>()) } },
        { provide: MessageService, useValue: {} },
        { provide: DialogService, useValue: { open: vi.fn() } },
        { provide: UserService, useValue: { user: signal({ sub: 'synthetic-manager' }) } },
        { provide: MailingListService, useValue: {} },
      ],
    }).compileComponents();
  });

  afterEach(() => {
    fixture?.destroy();
    TestBed.resetTestingModule();
    vi.useRealTimers();
  });

  async function render(inputs: Record<string, unknown>): Promise<void> {
    fixture = TestBed.createComponent(VotesTableComponent);
    fixture.componentRef.setInput('votes', VOTES);
    fixture.componentRef.setInput('groupOptions', GROUPS);
    fixture.componentRef.setInput('quickFilterNowMs', NOW);
    fixture.componentRef.setInput('statusTab', PollStatus.ACTIVE);
    for (const [name, value] of Object.entries(inputs)) fixture.componentRef.setInput(name, value);
    await vi.advanceTimersByTimeAsync(300);
    fixture.detectChanges();
    await fixture.whenStable();
  }

  function rows(): string[] {
    return Array.from(fixture.nativeElement.querySelectorAll('tr[data-testid^="votes-row-"]') as NodeListOf<HTMLElement>).map((row) =>
      row.getAttribute('data-testid')!.replace('votes-row-', '')
    );
  }

  const has = (testId: string): boolean => !!fixture.nativeElement.querySelector(`[data-testid="${testId}"]`);

  it('hides its own tabs and toolbar and follows the host filters', async () => {
    await render({ chrome: 'rows', externalFilters: filters({ groups: ['Other Group'] }) });

    expect(has('votes-status-tabs')).toBe(false);
    expect(has('votes-search-input')).toBe(false);
    expect(rows()).toEqual(['other']);
  });

  it('matches any of several groups', async () => {
    const votes = [...VOTES, vote('third', { committee_name: 'Third Group' })];
    await render({ chrome: 'rows', votes, externalFilters: filters({ groups: ['Other Group', 'Third Group'] }) });

    expect(rows().sort()).toEqual(['other', 'third']);
  });

  it('orders the rows by the host sort', async () => {
    await render({ chrome: 'rows', externalFilters: filters({ sort: VoteSort.CLOSING_SOONEST }) });
    expect(rows()).toEqual(ACTIVE_VOTES_CLOSING_SOONEST);

    fixture.componentRef.setInput('externalFilters', filters({ sort: VoteSort.CLOSING_LATEST }));
    fixture.detectChanges();
    await fixture.whenStable();

    expect(rows()[0]).toBe('distant');
  });

  it('renders no empty state of its own when nothing matches', async () => {
    await render({ chrome: 'rows', externalFilters: filters({ search: 'no such vote' }) });

    expect(rows()).toEqual([]);
    expect(has('votes-table-empty-state')).toBe(false);
  });

  it('keeps its tabs, toolbar and form-driven filters in the default full chrome, ignoring external filters', async () => {
    await render({ externalFilters: filters({ groups: ['Other Group'] }) });

    expect(has('votes-status-tabs')).toBe(true);
    expect(has('votes-search-input')).toBe(true);
    expect(rows()).toEqual(ACTIVE_VOTES_CLOSING_SOONEST);
  });
});
