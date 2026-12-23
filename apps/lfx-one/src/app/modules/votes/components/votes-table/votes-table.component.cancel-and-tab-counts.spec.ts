// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { Component, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { provideRouter } from '@angular/router';
import { PollStatus, VoteStatusCounts } from '@lfx-one/shared';
import { VOTE_DELETE_ENDED, VOTE_DELETE_ENDED_MESSAGE } from '@lfx-one/shared/constants';
import { MailingListService } from '@services/mailing-list.service';
import { UserService } from '@services/user.service';
import { VoteService } from '@services/vote.service';
import { Confirmation, ConfirmationService, MessageService } from 'primeng/api';
import { DialogService } from 'primeng/dynamicdialog';
import { of, Subject, throwError } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { VotesTableComponent } from './votes-table.component';
import { vote, VOTES } from './votes-table.spec-helper';

@Component({
  selector: 'lfx-status-counts-test-host',
  template: '',
})
class StatusCountsHostComponent {
  public readonly votes = VOTES;
  public readonly showCounts = signal(true);
  public readonly counts = signal<VoteStatusCounts | null>({ all: 5, active: 3, disabled: 0, ended: 2 });
  public readonly showDraft = signal(true);
  public readonly showResponse = signal(false);
  public readonly status = signal<string>('all');
  public readonly selected: string[] = [];
}

@Component({
  selector: 'lfx-status-counts-loading-host',
  imports: [VotesTableComponent],
  template: `<lfx-votes-table [votes]="[]" [showStatusCounts]="true" [statusCounts]="counts()" />`,
})
class LoadingCountsHostComponent {
  public readonly counts = signal<VoteStatusCounts | null>(null);
}

describe('VotesTableComponent — status tab counts', () => {
  let fixture: ComponentFixture<StatusCountsHostComponent>;
  let host: StatusCountsHostComponent;

  beforeEach(async () => {
    TestBed.overrideComponent(StatusCountsHostComponent, {
      set: {
        imports: [VotesTableComponent],
        template: `<lfx-votes-table [votes]="votes" [showStatusCounts]="showCounts()" [statusCounts]="counts()"
          [showDraftTab]="showDraft()" [showResponseTabs]="showResponse()" [(statusTab)]="status" (statusTabSelected)="selected.push($event)" />`,
      },
    });
    await TestBed.configureTestingModule({
      imports: [VotesTableComponent, StatusCountsHostComponent],
      providers: [
        provideRouter([]),
        provideNoopAnimations(),
        { provide: VoteService, useValue: { isAwaitingInvitationCount: () => false } },
        { provide: MessageService, useValue: {} },
        { provide: DialogService, useValue: { open: vi.fn() } },
        { provide: UserService, useValue: { user: signal({ sub: 'synthetic-manager' }) } },
        { provide: MailingListService, useValue: {} },
      ],
    }).compileComponents();
    fixture = TestBed.createComponent(StatusCountsHostComponent);
    host = fixture.componentInstance;
    await settle();
  });
  afterEach(() => fixture?.destroy());

  async function settle(): Promise<void> {
    fixture.detectChanges();
    await fixture.whenStable();
  }
  function pills(): HTMLButtonElement[] {
    return Array.from(fixture.nativeElement.querySelectorAll('[data-testid="votes-status-tabs"] [data-testid^="filter-pill-"]'));
  }
  // Visible text with whitespace collapsed, so a pill with a count badge reads e.g. "Active 3".
  const labels = (): string[] => pills().map((pill) => pill.textContent!.replace(/\s+/g, ' ').trim());
  const badges = (): (string | null)[] => pills().map((pill) => pill.querySelector('[data-testid^="filter-pills-count-"]')?.textContent?.trim() ?? null);
  const accessibleNames = (): (string | null)[] => pills().map((pill) => pill.getAttribute('aria-label'));

  it('shows positive counts as badges and leaves a confirmed zero as the plain label', () => {
    expect(labels()).toEqual(['All 5', 'Active 3', 'Draft', 'Ended 2']);
    expect(badges()).toEqual(['5', '3', null, '2']);
    expect(accessibleNames()).toEqual(['All, 5 votes', 'Active, 3 votes', 'Draft', 'Ended, 2 votes']);
  });

  it('keeps a count of exactly 1 visible beside zero totals', async () => {
    host.counts.set({ all: 1, active: 0, disabled: 1, ended: 0 });
    await settle();
    expect(labels()).toEqual(['All 1', 'Active', 'Draft 1', 'Ended']);
    expect(accessibleNames()).toEqual(['All, 1 vote', 'Active', 'Draft, 1 vote', 'Ended']);
  });

  it('omits the Draft tab when the view does not expose drafts', async () => {
    host.showDraft.set(false);
    await settle();
    expect(labels()).toEqual(['All 5', 'Active 3', 'Ended 2']);
  });

  it('renders unavailable counts as plain labels without a placeholder', async () => {
    host.counts.set(null);
    await settle();
    expect(labels()).toEqual(['All', 'Active', 'Draft', 'Ended']);
    expect(accessibleNames()).toEqual(labels());
    expect(badges()).toEqual([null, null, null, null]);
    expect(fixture.nativeElement.querySelector('[data-testid="votes-status-tabs"]').textContent).not.toMatch(/[–(\d]/);
  });

  it('follows count updates from loading to positive to zero and back to loading', async () => {
    host.counts.set(null);
    await settle();
    expect(labels()).toEqual(['All', 'Active', 'Draft', 'Ended']);

    host.counts.set({ all: 4, active: 1, disabled: 2, ended: 1 });
    await settle();
    expect(labels()).toEqual(['All 4', 'Active 1', 'Draft 2', 'Ended 1']);
    expect(accessibleNames()).toEqual(['All, 4 votes', 'Active, 1 vote', 'Draft, 2 votes', 'Ended, 1 vote']);

    host.counts.set({ all: 0, active: 0, disabled: 0, ended: 0 });
    await settle();
    expect(labels()).toEqual(['All', 'Active', 'Draft', 'Ended']);
    expect(accessibleNames()).toEqual(labels());

    host.counts.set(null);
    await settle();
    expect(labels()).toEqual(['All', 'Active', 'Draft', 'Ended']);
    expect(accessibleNames()).toEqual(labels());
  });

  it('renders plain labels for consumers that do not opt in', async () => {
    host.showCounts.set(false);
    await settle();
    expect(labels()).toEqual(['All', 'Active', 'Draft', 'Ended']);
  });

  it('keeps zero-count tabs selectable by their bare status id', async () => {
    expect(labels()[2]).toBe('Draft');
    (fixture.nativeElement.querySelector('[data-testid="filter-pill-disabled"]') as HTMLButtonElement).click();
    await settle();
    expect(host.selected).toEqual([PollStatus.DISABLED]);
    expect(host.status()).toBe(PollStatus.DISABLED);
  });

  describe('Voted / Not Voted response tabs (#6940)', () => {
    beforeEach(async () => {
      host.showDraft.set(false);
      host.showResponse.set(true);
      host.counts.set({ all: 5, active: 3, disabled: 0, ended: 2, voted: 2, not_voted: 1 });
      await settle();
    });

    it('adds Voted then Not Voted right after Ended, with count badges and accessible names', () => {
      expect(labels()).toEqual(['All 5', 'Active 3', 'Ended 2', 'Voted 2', 'Not Voted 1']);
      expect(badges()).toEqual(['5', '3', '2', '2', '1']);
      expect(accessibleNames()).toEqual(['All, 5 votes', 'Active, 3 votes', 'Ended, 2 votes', 'Voted, 2 votes', 'Not Voted, 1 vote']);
      expect(pills().every((pill) => pill.tagName === 'BUTTON')).toBe(true);
    });

    it('renders plain response labels for zero, absent and unavailable counts', async () => {
      host.counts.set({ all: 5, active: 3, disabled: 0, ended: 2, voted: 0 });
      await settle();
      expect(labels()).toEqual(['All 5', 'Active 3', 'Ended 2', 'Voted', 'Not Voted']);
      expect(accessibleNames().slice(3)).toEqual(['Voted', 'Not Voted']);
      host.counts.set(null);
      await settle();
      expect(labels()).toEqual(['All', 'Active', 'Ended', 'Voted', 'Not Voted']);
    });

    it('selects a response tab by its bare id and marks it pressed', async () => {
      (fixture.nativeElement.querySelector('[data-testid="filter-pill-not_voted"]') as HTMLButtonElement).click();
      await settle();
      expect(host.selected).toEqual(['not_voted']);
      expect(host.status()).toBe('not_voted');
      expect(fixture.nativeElement.querySelector('[data-testid="filter-pill-not_voted"]').getAttribute('aria-pressed')).toBe('true');
    });

    it('drops the response tabs and falls back to All when the host turns them off', async () => {
      host.status.set('voted');
      await settle();
      host.showResponse.set(false);
      await settle();
      expect(labels()).toEqual(['All 5', 'Active 3', 'Ended 2']);
      expect(host.status()).toBe('all');
    });
  });

  it('still selects counted tabs by their bare status id', async () => {
    (fixture.nativeElement.querySelector(`[data-testid="filter-pill-${PollStatus.ENDED}"]`) as HTMLButtonElement).click();
    await settle();
    expect(host.selected).toEqual([PollStatus.ENDED]);
    expect(host.status()).toBe(PollStatus.ENDED);
    expect(fixture.nativeElement.querySelector(`[data-testid="filter-pill-${PollStatus.ENDED}"]`).getAttribute('aria-pressed')).toBe('true');
  });
});

describe('VotesTableComponent — status tab counts on initial load', () => {
  let fixture: ComponentFixture<LoadingCountsHostComponent>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [LoadingCountsHostComponent],
      providers: [
        provideRouter([]),
        provideNoopAnimations(),
        { provide: VoteService, useValue: { isAwaitingInvitationCount: () => false } },
        { provide: MessageService, useValue: {} },
        { provide: DialogService, useValue: { open: vi.fn() } },
        { provide: UserService, useValue: { user: signal({ sub: 'synthetic-manager' }) } },
        { provide: MailingListService, useValue: {} },
      ],
    }).compileComponents();
    fixture = TestBed.createComponent(LoadingCountsHostComponent);
  });
  afterEach(() => fixture?.destroy());

  it('renders plain labels on the first render while counts are still pending, then shows positive counts', async () => {
    fixture.detectChanges();
    await fixture.whenStable();
    const pills = (): HTMLButtonElement[] =>
      Array.from(fixture.nativeElement.querySelectorAll('[data-testid="votes-status-tabs"] [data-testid^="filter-pill-"]'));
    expect(pills().map((pill) => pill.textContent!.replace(/\s+/g, ' ').trim())).toEqual(['All', 'Active', 'Draft', 'Ended']);
    expect(pills().map((pill) => pill.getAttribute('aria-label'))).toEqual(['All', 'Active', 'Draft', 'Ended']);

    fixture.componentInstance.counts.set({ all: 2, active: 2, disabled: 0, ended: 0 });
    fixture.detectChanges();
    await fixture.whenStable();
    expect(pills().map((pill) => pill.textContent!.replace(/\s+/g, ' ').trim())).toEqual(['All 2', 'Active 2', 'Draft', 'Ended']);
  });
});

describe('VotesTableComponent — Cancel vote (#5968)', () => {
  let fixture: ComponentFixture<VotesTableComponent>;
  let table: VotesTableComponent;
  let deleteVote: ReturnType<typeof vi.fn<VoteService['deleteVote']>>;
  let voteService: VoteService;
  let add: ReturnType<typeof vi.fn>;
  let confirm: ReturnType<typeof vi.fn>;
  let refreshed: ReturnType<typeof vi.fn<() => void>>;
  const ROWS = [
    vote('active', { writer: true }),
    vote('other', { writer: false }),
    vote('unknown'),
    vote('ended', { status: PollStatus.ENDED, writer: true }),
    vote('draft', { status: PollStatus.DISABLED, writer: true }),
  ];

  const menuLabels = async (uid: string): Promise<string[]> => {
    const more = fixture.nativeElement.querySelector(`[data-testid="votes-more-${uid}"] button`) as HTMLButtonElement | null;
    if (!more) return []; // drafts have no row menu at all
    more.click();
    await settle();
    return table['rowActionMenuItems']().map((item) => item.label as string);
  };
  const cancelItem = async (uid: string) => {
    await menuLabels(uid);
    return table['rowActionMenuItems']().find((item) => item.label === 'Cancel vote');
  };
  const acceptCancel = async (): Promise<() => void> => {
    (await cancelItem('active'))!.command!({});
    const confirmation = confirm.mock.calls[0][0] as Confirmation;
    return () => confirmation.accept!();
  };
  async function settle(): Promise<void> {
    await new Promise((resolve) => setTimeout(resolve, 350));
    fixture.detectChanges();
    await fixture.whenStable();
  }

  beforeEach(async () => {
    deleteVote = vi.fn<VoteService['deleteVote']>().mockReturnValue(of(undefined));
    add = vi.fn();
    refreshed = vi.fn<() => void>();
    await TestBed.configureTestingModule({
      imports: [VotesTableComponent],
      providers: [
        provideRouter([]),
        provideNoopAnimations(),
        VoteService,
        { provide: HttpClient, useValue: {} },
        { provide: MessageService, useValue: { add } },
        { provide: UserService, useValue: { user: signal({ sub: 'synthetic-manager' }) } },
        { provide: MailingListService, useValue: {} },
      ],
    }).compileComponents();
    voteService = TestBed.inject(VoteService);
    vi.spyOn(voteService, 'deleteVote').mockImplementation(deleteVote);
    voteService.voteCancellationCompleted$.subscribe(() => refreshed());
    fixture = TestBed.createComponent(VotesTableComponent);
    table = fixture.componentInstance;
    table.refresh.subscribe(() => refreshed());
    fixture.componentRef.setInput('votes', ROWS);
    fixture.componentRef.setInput('hasPMOAccess', true);
    fixture.componentRef.setInput('canCancelVotes', true);
    fixture.detectChanges();
    confirm = vi.spyOn(fixture.debugElement.injector.get(ConfirmationService), 'confirm') as unknown as ReturnType<typeof vi.fn>;
    await settle();
  });
  afterEach(() => fixture?.destroy());

  it('offers Cancel vote beside Close vote on an active row the viewer can manage, even without project write access', async () => {
    expect(await menuLabels('active')).toEqual(expect.arrayContaining(['Close vote', 'Cancel vote']));

    fixture.componentRef.setInput('hasPMOAccess', false);
    await settle();
    expect(await menuLabels('active')).toContain('Cancel vote');
  });

  it('hides Cancel vote from non-managers, ended and draft votes, and hosts that do not opt in', async () => {
    expect(await menuLabels('other')).not.toContain('Cancel vote');
    expect(await menuLabels('unknown')).not.toContain('Cancel vote');
    expect(await menuLabels('ended')).not.toContain('Cancel vote');
    expect(await menuLabels('draft')).toEqual([]);
    expect(fixture.nativeElement.querySelector('[data-testid="votes-delete-draft"]')).not.toBeNull();

    fixture.componentRef.setInput('canCancelVotes', false);
    await settle();
    expect(await menuLabels('active')).not.toContain('Cancel vote');
    expect(await menuLabels('active')).toContain('Close vote');
  });

  it('asks first, naming the vote and the permanent deletion, and sends nothing when the manager keeps the vote', async () => {
    (await cancelItem('active'))!.command!({});

    expect(confirm).toHaveBeenCalledWith(expect.objectContaining({ header: 'Cancel vote', acceptLabel: 'Cancel vote', rejectLabel: 'Keep vote' }));
    const message = (confirm.mock.calls[0][0] as Confirmation).message!;
    expect(message).toContain('"Board active"');
    expect(message).toContain('permanently deleted');
    expect(message).toContain("can't be undone");
    (confirm.mock.calls[0][0] as Confirmation).reject?.();
    expect(deleteVote).not.toHaveBeenCalled();
  });

  it('escapes the vote name, since the dialog renders its message as HTML', async () => {
    fixture.componentRef.setInput('votes', [vote('active', { writer: true, name: 'Approve <Q3> & "draft"' })]);
    await settle();
    (await cancelItem('active'))!.command!({});

    const message = (confirm.mock.calls[0][0] as Confirmation).message!;
    expect(message).toContain('"Approve &lt;Q3&gt; &amp; &quot;draft&quot;"');
    expect(message).not.toContain('<Q3>');
  });

  it('deletes once on accept, toasts and refreshes the list', async () => {
    (await acceptCancel())();
    await settle();

    expect(deleteVote).toHaveBeenCalledTimes(1);
    expect(deleteVote).toHaveBeenCalledWith('active');
    expect(add).toHaveBeenCalledWith(expect.objectContaining({ severity: 'success', detail: 'Vote cancelled' }));
    expect(refreshed).toHaveBeenCalledTimes(1);
  });

  it('cancels a mixed-case Active vote, as the redesigned rows offer it (#7201)', async () => {
    const shouty = vote('shouty', { writer: true, status: 'Active' as PollStatus });
    fixture.componentRef.setInput('votes', [...ROWS, shouty]);
    await settle();
    table['onCancelVote'](shouty);
    (confirm.mock.calls[0][0] as Confirmation).accept!();
    await settle();

    expect(deleteVote).toHaveBeenCalledWith('shouty');
  });

  it('ignores a second accept while the first cancel is in flight', async () => {
    const pending = new Subject<void>();
    deleteVote.mockReturnValue(pending);
    const accept = await acceptCancel();
    accept();
    accept();
    expect(deleteVote).toHaveBeenCalledTimes(1);
    expect((await cancelItem('active'))!.disabled).toBe(true);
    fixture.componentRef.setInput(
      'votes',
      ROWS.map((row) => (row.uid === 'active' ? { ...row, status: PollStatus.ENDED } : row))
    );
    fixture.detectChanges();
    accept();
    expect(deleteVote).toHaveBeenCalledTimes(1);
    expect(add).not.toHaveBeenCalled();
    expect(refreshed).not.toHaveBeenCalled();

    pending.next();
    pending.complete();
    await settle();
    expect(refreshed).toHaveBeenCalledTimes(1);
  });

  it('explains a vote that ended first and refreshes the list without reporting success', async () => {
    const evict = vi.spyOn(voteService, 'evictRecentlyCreatedVote');
    deleteVote.mockReturnValue(throwError(() => new HttpErrorResponse({ status: 409, error: { error: VOTE_DELETE_ENDED_MESSAGE, code: VOTE_DELETE_ENDED } })));
    (await acceptCancel())();
    await settle();

    expect(add).toHaveBeenCalledWith(expect.objectContaining({ severity: 'warn', summary: 'Vote already ended', detail: VOTE_DELETE_ENDED_MESSAGE }));
    expect(add).not.toHaveBeenCalledWith(expect.objectContaining({ severity: 'success' }));
    expect(refreshed).toHaveBeenCalledTimes(1);
    expect(evict).not.toHaveBeenCalled();
  });
});
