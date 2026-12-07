// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import '@angular/compiler';

import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { ActivatedRoute, convertToParamMap, Router } from '@angular/router';
import { VOTE_PRESENTER_RESULTS_HOLD_MAX_ATTEMPTS, VOTE_PRESENTER_RESULTS_HOLD_RETRY_MS } from '@lfx-one/shared/constants';
import { PollStatus, PollType } from '@lfx-one/shared/enums';
import { PollQuestionResult, Vote, VoteResultsResponse } from '@lfx-one/shared/interfaces';
import { VoteSendBallotsComponent } from '../components/vote-send-ballots/vote-send-ballots.component';
import { VoteService } from '@services/vote.service';
import { HttpErrorResponse } from '@angular/common/http';
import { ConfirmationService, MessageService } from 'primeng/api';
import { BehaviorSubject, NEVER, of, Subject, throwError } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { VotePresenterComponent } from './vote-presenter.component';

const baseVote = (overrides: Partial<Vote> = {}): Vote =>
  ({
    uid: 'v1',
    name: 'Approve the 2027 budget',
    status: PollStatus.ACTIVE,
    poll_type: PollType.GENERIC,
    committee_name: 'Governing Board',
    end_time: '2026-12-01T17:00:00Z',
    num_response_received: 3,
    total_voting_request_invitations: 10,
    allow_abstain: false,
    ...overrides,
  }) as Vote;

const results = (): VoteResultsResponse =>
  ({
    num_recipients: 10,
    num_votes_cast: 9,
    num_abstained: 1,
    generic_choice_votes: [],
  }) as unknown as VoteResultsResponse;

describe('VotePresenterComponent', () => {
  let fetchVote: ReturnType<typeof vi.fn>;
  let getVoteResults: ReturnType<typeof vi.fn>;
  let navigateByUrl: ReturnType<typeof vi.fn>;
  let endVote: ReturnType<typeof vi.fn>;
  let messageAdd: ReturnType<typeof vi.fn>;
  let getReminderRecipients: ReturnType<typeof vi.fn>;
  let fixture: ComponentFixture<VotePresenterComponent>;

  const text = (testId: string): string => (fixture.nativeElement.querySelector(`[data-testid="${testId}"]`)?.textContent ?? '').replace(/\s+/g, ' ').trim();
  const has = (testId: string): boolean => !!fixture.nativeElement.querySelector(`[data-testid="${testId}"]`);
  const tick = async (ms: number): Promise<void> => {
    await vi.advanceTimersByTimeAsync(ms);
    fixture.detectChanges();
  };

  const closeButton = (): HTMLButtonElement | null => fixture.nativeElement.querySelector('[data-testid="vote-presenter-close"] button');
  /** Replaces the dialog with a spy so a test can read its copy and accept or reject it; nothing is sent until accept runs. */
  const captureConfirm = () => {
    const captured: {
      options?: { message?: string; header?: string; acceptLabel?: string; rejectLabel?: string; defaultFocus?: string; accept?: () => void };
    } = {};
    vi.spyOn(fixture.debugElement.injector.get(ConfirmationService), 'confirm').mockImplementation((options) => {
      captured.options = options as typeof captured.options;
      return fixture.debugElement.injector.get(ConfirmationService);
    });
    return captured;
  };
  const mount = async (): Promise<void> => {
    fixture = TestBed.createComponent(VotePresenterComponent);
    fixture.detectChanges();
    await tick(0);
  };

  beforeEach(() => {
    vi.useFakeTimers();
    fetchVote = vi.fn(() => of(baseVote()));
    getVoteResults = vi.fn(() => of(results()));
    navigateByUrl = vi.fn();
    endVote = vi.fn(() => of(baseVote({ status: PollStatus.ENDED })));
    messageAdd = vi.fn();
    getReminderRecipients = vi.fn(() => of([]));
    TestBed.configureTestingModule({
      providers: [
        { provide: VoteService, useValue: { fetchVote, getVoteResults, endVote, getReminderRecipients } },
        { provide: ActivatedRoute, useValue: { paramMap: of(convertToParamMap({ id: 'v1' })) } },
        { provide: Router, useValue: { navigateByUrl } },
        { provide: MessageService, useValue: { add: messageAdd } },
      ],
    });
  });

  afterEach(() => vi.useRealTimers());

  it('renders the count, link-first share panel and an enabled Close while open', async () => {
    await mount();
    expect(text('vote-presenter-count')).toBe('3 of 10 voters have cast');
    expect(text('vote-presenter-link')).toContain('/votes/v1');
    expect(has('vote-presenter-copy-link')).toBe(true);
    expect(has('vote-qr')).toBe(true);
    expect(closeButton()?.disabled).toBe(false);
    expect(getVoteResults).not.toHaveBeenCalled();
  });

  it('offers Send ballots now and the updated QR copy while the vote is active (#4363)', async () => {
    await mount();
    expect(has('vote-presenter-send-ballots')).toBe(true);
    expect(text('vote-presenter-share')).toContain("Didn't get the email? Scan to open your ballot");
    expect(text('vote-presenter-share')).not.toContain('In the room? Scan instead');
  });

  it('does not offer Send ballots now once the vote has ended (#4363)', async () => {
    fetchVote.mockReturnValue(of(baseVote({ status: PollStatus.ENDED })));
    await mount();
    expect(has('vote-presenter-send-ballots')).toBe(false);
  });

  it('never requests results, and shows no tallies, while the vote is active across many polls', async () => {
    await mount();
    await tick(30_000);
    expect(fetchVote.mock.calls.length).toBeGreaterThan(3);
    expect(getVoteResults).not.toHaveBeenCalled();
    expect(has('vote-presenter-results')).toBe(false);
  });

  it('updates the count from the next poll without a reload', async () => {
    fetchVote.mockReturnValueOnce(of(baseVote())).mockReturnValue(of(baseVote({ num_response_received: 7 })));
    await mount();
    await tick(5000);
    expect(text('vote-presenter-count')).toBe('7 of 10 voters have cast');
  });

  it('requests results exactly once while the vote stays ended, though polling continues', async () => {
    fetchVote.mockReturnValueOnce(of(baseVote())).mockReturnValue(of(baseVote({ status: PollStatus.ENDED, early_end_time: '2026-11-01T10:00:00Z' })));
    await mount();
    await tick(5000);
    await tick(30_000);
    expect(getVoteResults).toHaveBeenCalledTimes(1);
    expect(getVoteResults).toHaveBeenCalledWith('v1');
    expect(has('vote-presenter-result')).toBe(true);
    expect(text('vote-presenter-closed-at')).toContain('Closed at');
    expect(fetchVote.mock.calls.length).toBeGreaterThan(2);
  });

  it.each([PollType.GENERIC, PollType.MAJORITY, PollType.MEEK_STV, PollType.INSTANT_RUNOFF_VOTE, PollType.CONDORCET_IRV])(
    'renders the ended state for %s with the right banner',
    async (pollType) => {
      fetchVote.mockReturnValue(of(baseVote({ status: PollStatus.ENDED, poll_type: pollType })));
      await mount();
      const ranked = [PollType.MEEK_STV, PollType.INSTANT_RUNOFF_VOTE, PollType.CONDORCET_IRV].includes(pollType);
      expect(text('vote-presenter-banner')).toContain(ranked ? 'Ranked result' : 'Vote ended');
      expect(text('vote-presenter-banner')).not.toMatch(/approved/i);
    }
  );

  describe('Majority (#6392)', () => {
    /** 10 invited, 7 cast (1 abstained): Approve=4, Reject=2 → Approve holds 67% of the votes cast for an option. */
    const majorityResults = (approve = 4, reject = 2, cast = 7, questionIds = ['q1']): VoteResultsResponse => ({
      num_recipients: 10,
      num_votes_cast: cast,
      num_abstained: 1,
      poll_end_time: '2026-11-01T00:00:00Z',
      comment_results: [],
      poll_results: questionIds.map(
        (questionId): PollQuestionResult => ({
          question: {
            question_id: questionId,
            prompt: `Question ${questionId}`,
            type: 'single_choice',
            choices: [
              { choice_id: 'c-approve', choice_text: 'Approve' },
              { choice_id: 'c-reject', choice_text: 'Reject' },
            ],
          },
          generic_choice_votes: [
            { choice_id: 'c-approve', vote_count: approve, percentage: 0 },
            { choice_id: 'c-reject', vote_count: reject, percentage: 0 },
          ],
        })
      ),
    });
    const endedMajority = (overrides: Partial<Vote> = {}) =>
      baseVote({ status: PollStatus.ENDED, poll_type: PollType.MAJORITY, quorum_percentage: 50, winning_threshold_percentage: 50, ...overrides });
    const bar = (choiceId: string): Element | null => fixture.nativeElement.querySelector(`[data-testid="vote-presenter-option-${choiceId}"] .h-full`);
    /** The label and figures of a tally or Abstain row, whose spans sit side by side with no text between them. */
    const spans = (testId: string): string[] =>
      Array.from(fixture.nativeElement.querySelectorAll(`[data-testid="${testId}"] > div:first-child > span`) as NodeListOf<HTMLElement>).map((span) =>
        (span.textContent ?? '').replace(/\s+/g, ' ').trim()
      );

    it('shows the winner in the ended banner with its share and the threshold', async () => {
      fetchVote.mockReturnValue(of(endedMajority()));
      getVoteResults.mockReturnValue(of(majorityResults()));
      await mount();

      expect(text('vote-presenter-banner-title')).toBe('Winner: Approve');
      expect(text('vote-presenter-verdict')).toBe('4 votes · 67% of votes cast for an option (needs 50% or more)');
      expect(bar('c-approve')?.classList.contains('bg-emerald-500')).toBe(true);
    });

    it('names a winning rejection option without implying the proposal passed', async () => {
      fetchVote.mockReturnValue(of(endedMajority()));
      getVoteResults.mockReturnValue(of(majorityResults(2, 4)));
      await mount();

      expect(text('vote-presenter-banner-title')).toBe('Winner: Reject');
      expect(text('vote-presenter-verdict')).toBe('4 votes · 67% of votes cast for an option (needs 50% or more)');
      expect(bar('c-reject')?.classList.contains('bg-emerald-500')).toBe(true);
    });

    it('shows no winner when quorum is missed, without a winner bar', async () => {
      fetchVote.mockReturnValue(of(endedMajority({ quorum_percentage: 75 })));
      getVoteResults.mockReturnValue(of(majorityResults()));
      await mount();

      expect(text('vote-presenter-banner-title')).toBe('No winner');
      expect(text('vote-presenter-verdict')).toBe('Quorum not met');
      expect(bar('c-approve')?.classList.contains('bg-emerald-500')).toBe(false);
    });

    it('shows no winner when the threshold is missed', async () => {
      fetchVote.mockReturnValue(of(endedMajority({ winning_threshold_percentage: 75 })));
      getVoteResults.mockReturnValue(of(majorityResults()));
      await mount();

      expect(text('vote-presenter-banner-title')).toBe('No winner');
      expect(text('vote-presenter-verdict')).toBe('Approve led with 67%, below the 75% threshold');
    });

    it('names the tied options in the ended banner of a tie (#6487)', async () => {
      fetchVote.mockReturnValue(of(endedMajority()));
      getVoteResults.mockReturnValue(of(majorityResults(3, 3)));
      await mount();

      expect(text('vote-presenter-banner-title')).toBe('Tied');
      expect(text('vote-presenter-verdict')).toBe('Approve and Reject tied with 3 votes each · 50% of votes cast for an option (needs 50% or more)');
    });

    it('keeps the banner neutral and judges each question of a multi-question vote', async () => {
      fetchVote.mockReturnValue(of(endedMajority()));
      getVoteResults.mockReturnValue(of(majorityResults(4, 2, 7, ['q1', 'q2'])));
      await mount();

      expect(text('vote-presenter-banner-title')).toBe('Vote ended');
      expect(has('vote-presenter-verdict')).toBe(false);
      expect(text('vote-presenter-verdict-q2')).toBe('Approve won with 4 votes · 67% of votes cast for an option (needs 50% or more)');
    });

    it('keeps the plurality banner neutral with the same tallies', async () => {
      fetchVote.mockReturnValue(of(baseVote({ status: PollStatus.ENDED, poll_type: PollType.GENERIC })));
      getVoteResults.mockReturnValue(of(majorityResults()));
      await mount();

      expect(text('vote-presenter-banner-title')).toBe('Vote ended');
      expect(has('vote-presenter-verdict')).toBe(false);
      expect(bar('c-approve')?.classList.contains('bg-emerald-500')).toBe(true);
      // #6485: plurality keeps the all-responses base (4 of 7) and draws no threshold tick.
      expect(spans('vote-presenter-option-c-approve')).toEqual(['Approve', '4 · 57%']);
      expect(has('vote-presenter-option-c-approve-threshold')).toBe(false);
    });

    it('keeps the bar below the threshold when its label rounds up', async () => {
      fetchVote.mockReturnValue(of(endedMajority({ quorum_percentage: undefined, winning_threshold_percentage: 75 })));
      getVoteResults.mockReturnValue(of(majorityResults(149, 51, 201)));
      await mount();
      const width = parseFloat((bar('c-approve') as HTMLElement).style.width);
      expect(width).toBe(74.5);
      expect(width).toBeLessThan(75);
      expect(spans('vote-presenter-option-c-approve')).toEqual(['Approve', '149 · 75%']);
      expect(text('vote-presenter-banner-title')).toContain('No winner');
    });

    it('rebases the bars onto the votes cast for an option, marks the threshold and shows Abstain as a count (#6485)', async () => {
      fetchVote.mockReturnValue(of(endedMajority({ allow_abstain: true })));
      getVoteResults.mockReturnValue(of(majorityResults()));
      await mount();
      const threshold = fixture.nativeElement.querySelector('[data-testid="vote-presenter-option-c-approve-threshold"]') as HTMLElement | null;
      const abstain = fixture.nativeElement.querySelector('[data-testid="vote-presenter-abstain"]') as HTMLElement | null;

      expect(spans('vote-presenter-option-c-approve')).toEqual(['Approve', '4 · 67%']);
      expect(parseFloat((bar('c-approve') as HTMLElement).style.width)).toBeCloseTo((4 / 6) * 100, 10);
      expect(threshold?.style.left).toBe('50%');
      expect(threshold?.getAttribute('aria-hidden')).toBe('true');
      expect(text('vote-presenter-threshold-q1')).toBe('Winning threshold: 50% or more');
      expect(spans('vote-presenter-abstain')).toEqual(['Abstain', '1']);
      expect(abstain?.querySelector('.h-full')).toBeNull();
    });

    it('draws no threshold tick or legend when the vote has no winning threshold (#6485)', async () => {
      fetchVote.mockReturnValue(of(endedMajority({ winning_threshold_percentage: undefined })));
      getVoteResults.mockReturnValue(of(majorityResults()));
      await mount();

      expect(has('vote-presenter-option-c-approve-threshold')).toBe(false);
      expect(has('vote-presenter-threshold-q1')).toBe(false);
    });

    it.each([
      [3, 'Quorum 50% · 30% so far · Not reached yet · 2 more voters needed to reach quorum'],
      [4, 'Quorum 50% · 40% so far · Not reached yet · 1 more voter needed to reach quorum'],
      [5, 'Quorum 50% · 50% so far · Reached'],
    ])('shows live turnout against the quorum with %s of 10 cast', async (responded, expected) => {
      fetchVote.mockReturnValue(of(baseVote({ poll_type: PollType.MAJORITY, quorum_percentage: 50, num_response_received: responded })));
      await mount();

      expect(text('vote-presenter-quorum')).toBe(expected);
      expect(getVoteResults).not.toHaveBeenCalled();
    });

    it.each([
      ['a Majority vote without a quorum', { poll_type: PollType.MAJORITY }],
      ['a plurality vote', { poll_type: PollType.GENERIC, quorum_percentage: 50 }],
      ['a Majority vote with no response count', { poll_type: PollType.MAJORITY, quorum_percentage: 50, num_response_received: undefined }],
    ])('shows no quorum line for %s', async (_label, overrides) => {
      fetchVote.mockReturnValue(of(baseVote(overrides as Partial<Vote>)));
      await mount();

      expect(has('vote-presenter-quorum')).toBe(false);
    });
  });

  it('shows Abstain only when the vote allows it', async () => {
    fetchVote.mockReturnValue(of(baseVote({ status: PollStatus.ENDED, allow_abstain: true })));
    await mount();
    expect(has('vote-presenter-abstain')).toBe(true);

    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      providers: [
        { provide: VoteService, useValue: { fetchVote: vi.fn(() => of(baseVote({ status: PollStatus.ENDED, allow_abstain: false }))), getVoteResults } },
        { provide: ActivatedRoute, useValue: { paramMap: of(convertToParamMap({ id: 'v1' })) } },
        { provide: Router, useValue: { navigateByUrl } },
        { provide: MessageService, useValue: { add: messageAdd } },
      ],
    });
    await mount();
    expect(has('vote-presenter-abstain')).toBe(false);
  });

  it('returns to the open state when a reopen is seen on the next visible event, and re-requests results only if it ends again', async () => {
    fetchVote
      .mockReturnValueOnce(of(baseVote({ status: PollStatus.ENDED })))
      .mockReturnValueOnce(of(baseVote({ status: PollStatus.ACTIVE })))
      .mockReturnValue(of(baseVote({ status: PollStatus.ENDED })));
    await mount();
    expect(getVoteResults).toHaveBeenCalledTimes(1);

    document.dispatchEvent(new Event('visibilitychange'));
    await tick(0);
    expect(has('vote-presenter-open')).toBe(true);
    expect(getVoteResults).toHaveBeenCalledTimes(1);

    await tick(5000);
    expect(has('vote-presenter-result')).toBe(true);
    expect(getVoteResults).toHaveBeenCalledTimes(2);
  });

  it('shows the empty state for a zero electorate and only offers Exit', async () => {
    fetchVote.mockReturnValue(of(baseVote({ total_voting_request_invitations: 0, num_response_received: 0 })));
    await mount();
    expect(text('vote-presenter-empty')).toContain('No eligible voters are assigned to this vote');
    expect(has('vote-presenter-close')).toBe(false);
  });

  it('degrades missing counts to "Count unavailable"', async () => {
    fetchVote.mockReturnValue(of(baseVote({ num_response_received: undefined, total_voting_request_invitations: undefined })));
    await mount();
    expect(text('vote-presenter-count')).toBe('Count unavailable');
  });

  it('keeps the last count on a failed poll, shows Reconnecting, and recovers', async () => {
    fetchVote
      .mockReturnValueOnce(of(baseVote()))
      .mockReturnValueOnce(throwError(() => new Error('down')))
      .mockReturnValue(of(baseVote({ num_response_received: 5 })));
    await mount();
    await tick(5000);
    expect(has('vote-presenter-reconnecting')).toBe(true);
    expect(text('vote-presenter-count')).toBe('3 of 10 voters have cast');
    await tick(5000);
    expect(has('vote-presenter-reconnecting')).toBe(false);
    expect(text('vote-presenter-count')).toBe('5 of 10 voters have cast');
  });

  it('shows the error state with Exit when the first load fails', async () => {
    fetchVote.mockReturnValue(throwError(() => new Error('down')));
    await mount();
    expect(has('vote-presenter-error')).toBe(true);
  });

  it('uses the handoff copy and a one-row footer: Updated on the left, Exit and the disabled Close on the right', async () => {
    fetchVote.mockReturnValue(of(baseVote({ pseudo_anonymity: true, description: '<p>Resolved: approve it.</p>' })));
    await mount();
    expect(text('vote-presenter-secrecy')).toBe('Ballots are secret. Results show after the vote closes.');
    expect(text('vote-presenter-share')).toContain('Sign in with your LF account. Only eligible voters can cast.');
    expect(text('vote-presenter-question')).toBe('Resolved: approve it.');
    const footer = fixture.nativeElement.querySelector('[data-testid="vote-presenter-footer"]');
    expect(footer.querySelector('[data-testid="vote-presenter-updated"]')).toBeTruthy();
    expect(footer.querySelector('[data-testid="vote-presenter-exit"]')).toBeTruthy();
    expect(footer.querySelector('[data-testid="vote-presenter-close"]')).toBeTruthy();
    expect(footer.querySelector('[data-testid="vote-presenter-copy-slide"]')).toBeNull();
    expect(text('vote-presenter-context')).toBe('LFX');
    expect(text('vote-presenter-status')).toContain('Vote open · closes');
  });

  describe('description formatting (#4727)', () => {
    const question = (): HTMLElement => fixture.nativeElement.querySelector('[data-testid="vote-presenter-question"]');

    it('preserves plain-text whitespace and keeps the presenter sizing and scroll limits', async () => {
      const raw = '  First\n\n\n    - indented  bullet';
      fetchVote.mockReturnValue(of(baseVote({ description: raw })));
      await mount();

      expect(question().textContent).toBe(raw);
      expect(question().querySelector('span.whitespace-pre-wrap')).toBeTruthy();
      for (const cls of ['whitespace-normal', 'prose', 'prose-invert', 'text-[28px]', 'max-h-[calc(3*1.4*28px)]', 'overflow-y-auto', 'max-w-[900px]']) {
        expect(question().classList.contains(cls)).toBe(true);
      }
      expect(question().classList.contains('[&_p]:m-0')).toBe(false);
      expect(question().classList.contains('max-w-none')).toBe(false);
    });

    it('renders supported HTML structure and strips unsafe content', async () => {
      fetchVote.mockReturnValue(
        of(baseVote({ description: '<p>One</p><p>Two <strong>b</strong></p><ul><li>A</li></ul><script>alert(1)</script><a href="javascript:alert(2)">x</a>' }))
      );
      await mount();

      expect(question().querySelectorAll('p')).toHaveLength(2);
      expect(question().querySelector('ul > li')?.textContent).toBe('A');
      expect(question().querySelector('script')).toBeNull();
      expect(question().querySelector('a')?.getAttribute('href')).toMatch(/^unsafe:/);
    });

    it('renders no description block for an empty description', async () => {
      fetchVote.mockReturnValue(of(baseVote({ description: '' })));
      await mount();

      expect(has('vote-presenter-question')).toBe(false);
    });
  });

  it('Retry from the error state restarts polling', async () => {
    fetchVote.mockReturnValueOnce(throwError(() => new Error('down'))).mockReturnValue(of(baseVote()));
    await mount();
    expect(has('vote-presenter-error')).toBe(true);
    (fixture.componentInstance as unknown as { retry(): void }).retry();
    fixture.detectChanges();
    await tick(0);
    expect(has('vote-presenter-open')).toBe(true);
  });

  it('polls without the cache so a hidden tab cancels its request', async () => {
    await mount();
    expect(fetchVote).toHaveBeenCalledWith('v1', { uncached: true });
  });

  it('keeps polling after the vote ends and flips back to open on a reopen, with no visibility event', async () => {
    fetchVote.mockReturnValueOnce(of(baseVote({ status: PollStatus.ENDED }))).mockReturnValue(of(baseVote({ status: PollStatus.ACTIVE })));
    await mount();
    expect(has('vote-presenter-result')).toBe(true);

    await tick(5000);
    expect(has('vote-presenter-open')).toBe(true);
    expect(has('vote-presenter-result')).toBe(false);
  });

  it('shows no result-derived numbers while /results is pending, then the turnout once it arrives', async () => {
    const pending = new Subject<VoteResultsResponse>();
    getVoteResults.mockReturnValue(pending);
    fetchVote.mockReturnValue(of(baseVote({ status: PollStatus.ENDED })));
    await mount();
    expect(has('vote-presenter-results-loading')).toBe(true);
    expect(has('vote-presenter-turnout')).toBe(false);
    expect(has('vote-presenter-turnout-loading')).toBe(true);

    pending.next(results());
    await tick(0);
    expect(has('vote-presenter-results-loading')).toBe(false);
    expect(text('vote-presenter-turnout')).toContain('9');
    expect(text('vote-presenter-turnout')).toContain('of 10 cast');
  });

  it('hides the turnout numbers, rather than showing zeros, when /results fails', async () => {
    getVoteResults.mockReturnValue(throwError(() => new Error('boom')));
    fetchVote.mockReturnValue(of(baseVote({ status: PollStatus.ENDED })));
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    await mount();
    expect(has('vote-presenter-results-error')).toBe(true);
    expect(has('vote-presenter-turnout')).toBe(false);
    expect(has('vote-presenter-turnout-loading')).toBe(false);
    expect(has('vote-presenter-results-link')).toBe(true);
  });

  describe('held results on an ended pseudo-anonymous vote', () => {
    const held = (): VoteResultsResponse =>
      ({ num_recipients: 10, num_votes_cast: 0, poll_results: [], comment_results: [], results_held: true }) as unknown as VoteResultsResponse;

    it.each([
      ['multiple seats', PollType.MEEK_STV, 3, 'Filling 3 seats'],
      ['one seat', PollType.MEEK_STV, 1, 'Filling 1 seat'],
      ['no stored count', PollType.MEEK_STV, undefined, null],
      ['zero seats', PollType.MEEK_STV, 0, null],
      ['another ranked method', PollType.INSTANT_RUNOFF_VOTE, 3, null],
    ])('keeps only safe seat metadata for %s while results are held (#6669)', async (_label, pollType, numWinners, expected) => {
      fetchVote.mockReturnValue(
        of(baseVote({ status: PollStatus.ENDED, pseudo_anonymity: true, poll_type: pollType, num_winners: numWinners, allow_abstain: true }))
      );
      getVoteResults.mockReturnValue(of(held()));
      await mount();

      expect(has('vote-presenter-results-held')).toBe(true);
      expect(has('vote-presenter-seats') ? text('vote-presenter-seats') : null).toBe(expected);
      expect(has('vote-presenter-results')).toBe(false);
      expect(has('vote-presenter-abstain')).toBe(false);
      expect(has('vote-presenter-turnout')).toBe(false);
      expect(has('vote-presenter-count')).toBe(false);
      expect(fixture.nativeElement.querySelector('lfx-vote-ranked-question-results')).toBeNull();
    });

    it('shows the finalizing state, not blank tallies or a zero abstain row, then the released results', async () => {
      getVoteResults.mockReturnValueOnce(of(held())).mockReturnValue(of(results()));
      fetchVote.mockReturnValue(of(baseVote({ status: PollStatus.ENDED, allow_abstain: true })));
      await mount();
      expect(has('vote-presenter-results-held')).toBe(true);
      expect(has('vote-presenter-results')).toBe(false);
      expect(has('vote-presenter-abstain')).toBe(false);
      expect(has('vote-presenter-turnout')).toBe(false);

      await tick(VOTE_PRESENTER_RESULTS_HOLD_RETRY_MS);
      expect(getVoteResults).toHaveBeenCalledTimes(2);
      expect(has('vote-presenter-results-held')).toBe(false);
      expect(has('vote-presenter-results')).toBe(true);
      expect(text('vote-presenter-turnout')).toContain('of 10 cast');
    });

    it('stops re-requesting after the bounded number of attempts and keeps the finalizing state', async () => {
      getVoteResults.mockReturnValue(of(held()));
      fetchVote.mockReturnValue(of(baseVote({ status: PollStatus.ENDED })));
      await mount();
      await tick(VOTE_PRESENTER_RESULTS_HOLD_RETRY_MS * (VOTE_PRESENTER_RESULTS_HOLD_MAX_ATTEMPTS + 3));
      expect(getVoteResults).toHaveBeenCalledTimes(VOTE_PRESENTER_RESULTS_HOLD_MAX_ATTEMPTS);
      expect(has('vote-presenter-results-held')).toBe(true);
      expect(has('vote-presenter-results')).toBe(false);
    });

    it('keeps finalizing through a failed held-result retry and displays the later release', async () => {
      getVoteResults
        .mockReturnValueOnce(of(held()))
        .mockReturnValueOnce(throwError(() => new Error('temporarily unavailable')))
        .mockReturnValue(of(results()));
      fetchVote.mockReturnValue(of(baseVote({ status: PollStatus.ENDED, allow_abstain: true })));
      vi.spyOn(console, 'error').mockImplementation(() => undefined);
      await mount();

      await tick(VOTE_PRESENTER_RESULTS_HOLD_RETRY_MS);
      expect(getVoteResults).toHaveBeenCalledTimes(2);
      expect(has('vote-presenter-results-held')).toBe(true);
      expect(has('vote-presenter-results-error')).toBe(false);
      expect(has('vote-presenter-results')).toBe(false);
      expect(has('vote-presenter-turnout')).toBe(false);
      expect(has('vote-presenter-abstain')).toBe(false);

      await tick(VOTE_PRESENTER_RESULTS_HOLD_RETRY_MS);
      expect(getVoteResults).toHaveBeenCalledTimes(3);
      expect(has('vote-presenter-results-held')).toBe(false);
      expect(has('vote-presenter-results-error')).toBe(false);
      expect(has('vote-presenter-results')).toBe(true);
      expect(has('vote-presenter-abstain')).toBe(true);
      expect(text('vote-presenter-turnout')).toContain('of 10 cast');
    });

    it('counts failed retries toward the attempt limit without dropping the held state', async () => {
      getVoteResults.mockReturnValueOnce(of(held())).mockReturnValue(throwError(() => new Error('temporarily unavailable')));
      fetchVote.mockReturnValue(of(baseVote({ status: PollStatus.ENDED, allow_abstain: true })));
      vi.spyOn(console, 'error').mockImplementation(() => undefined);
      await mount();

      await tick(VOTE_PRESENTER_RESULTS_HOLD_RETRY_MS * (VOTE_PRESENTER_RESULTS_HOLD_MAX_ATTEMPTS + 3));
      expect(getVoteResults).toHaveBeenCalledTimes(VOTE_PRESENTER_RESULTS_HOLD_MAX_ATTEMPTS);
      expect(has('vote-presenter-results-held')).toBe(true);
      expect(has('vote-presenter-results-error')).toBe(false);
      expect(has('vote-presenter-results')).toBe(false);
      expect(has('vote-presenter-turnout')).toBe(false);
      expect(has('vote-presenter-abstain')).toBe(false);
    });
  });

  it('formats the closed time as a clock time, never the raw timestamp', async () => {
    fetchVote.mockReturnValue(of(baseVote({ status: PollStatus.ENDED, early_end_time: '2026-12-01T10:42:00Z' })));
    await mount();
    expect(text('vote-presenter-turnout')).toMatch(/Closed\s*\d{1,2}:\d{2}\s?[AP]M/);
    expect(text('vote-presenter-turnout')).not.toContain('2026-12-01T');
  });

  it('labels each question when a vote has more than one', async () => {
    getVoteResults.mockReturnValue(
      of({
        num_recipients: 10,
        num_votes_cast: 8,
        num_abstained: 0,
        poll_results: [
          {
            question: { question_id: 'q1', prompt: 'Approve the budget?', choices: [{ choice_id: 'a', choice_text: 'Yes' }] },
            generic_choice_votes: [{ choice_id: 'a', vote_count: 8, percentage: 100 }],
          },
          {
            question: { question_id: 'q2', prompt: 'Approve the bylaws?', choices: [{ choice_id: 'b', choice_text: 'Yes' }] },
            generic_choice_votes: [{ choice_id: 'b', vote_count: 8, percentage: 100 }],
          },
        ],
      } as unknown as VoteResultsResponse)
    );
    fetchVote.mockReturnValue(of(baseVote({ status: PollStatus.ENDED })));
    await mount();
    expect(text('vote-presenter-results')).toContain('Approve the budget?');
    expect(text('vote-presenter-results')).toContain('Approve the bylaws?');
  });

  it('shows the ranked outcome banner and standings on an ended Condorcet-IRV vote (lfx-self-serve-ops#2005)', async () => {
    // B beats A head-to-head; winner info lists only the winner, as upstream sends it.
    getVoteResults.mockReturnValue(
      of({
        num_recipients: 10,
        num_votes_cast: 3,
        num_abstained: 0,
        comment_results: [],
        poll_end_time: '2026-12-01T17:00:00Z',
        poll_results: [
          {
            question: {
              question_id: 'q1',
              prompt: 'Elect the synthetic chair',
              type: 'single_choice',
              choices: [
                { choice_id: 'a', choice_text: 'Candidate A' },
                { choice_id: 'b', choice_text: 'Candidate B' },
              ],
            },
            ranked_choice_votes: [
              {
                choice_id: 'a',
                rank_counts: [{ rank: 1, count: 2 }],
                condorcet_matrix: [{ choice_id: 'a', other_choice_id: 'b', choice_id_wins: 1, other_choice_id_wins: 2, result: '1(2)' }],
              },
              {
                choice_id: 'b',
                rank_counts: [{ rank: 1, count: 1 }],
                condorcet_matrix: [{ choice_id: 'b', other_choice_id: 'a', choice_id_wins: 2, other_choice_id_wins: 1, result: '2(1)' }],
              },
            ],
            ranked_choice_winner_info: { poll_choices: [{ choice_id: 'b', choice_text: 'Candidate B' }], condorcet_irv_used_for_eliminations: false },
          },
        ],
      } satisfies VoteResultsResponse)
    );
    fetchVote.mockReturnValue(of(baseVote({ status: PollStatus.ENDED, poll_type: PollType.CONDORCET_IRV })));
    await mount();
    const compact = (value: string): string => value.replace(/\s+/g, '');
    expect(text('vote-results-ranked-outcome-q1')).toBe('Candidate B is the winner. Preferred over every other option in head-to-head comparisons.');
    expect(compact(text('vote-results-ranked-standing-b'))).toBe(compact('1st Candidate B Won 1 out of 1 possible head-to-head matchup Winner'));
    expect(compact(text('vote-results-ranked-standing-a'))).toBe(compact('2nd Candidate A Won 0 out of 1 possible head-to-head matchup'));
    expect(has('vote-irv-rounds')).toBe(false);
  });

  it('shows the round-by-round count on an ended Instant Runoff vote (#6152)', async () => {
    getVoteResults.mockReturnValue(
      of({
        num_recipients: 10,
        num_votes_cast: 5,
        num_abstained: 0,
        comment_results: [],
        poll_end_time: '2026-12-01T17:00:00Z',
        poll_results: [
          {
            question: {
              question_id: 'q1',
              prompt: 'Elect the synthetic chair',
              type: 'single_choice',
              choices: [
                { choice_id: 'a', choice_text: 'Candidate A' },
                { choice_id: 'b', choice_text: 'Candidate B' },
                { choice_id: 'c', choice_text: 'Candidate C' },
              ],
            },
            ranked_choice_votes: [
              { choice_id: 'a', rank_counts: [{ rank: 1, count: 2 }] },
              { choice_id: 'b', rank_counts: [{ rank: 1, count: 2 }] },
              { choice_id: 'c', rank_counts: [{ rank: 1, count: 1 }] },
            ],
            ranked_choice_winner_info: { poll_choices: [{ choice_id: 'a', choice_text: 'Candidate A' }] },
            irv_round_summary: [
              {
                round_number: 1,
                votes: [
                  { choice_id: 'a', vote_count: 2 },
                  { choice_id: 'b', vote_count: 2 },
                  { choice_id: 'c', vote_count: 1 },
                ],
                total_votes: 5,
                exhausted_votes: 0,
                threshold: 3,
                eliminated_choice_id: 'c',
                transferred_votes: [{ choice_id: 'a', vote_count: 1 }],
                message: 'c eliminated with 1 votes.',
              },
              {
                round_number: 2,
                votes: [
                  { choice_id: 'a', vote_count: 3 },
                  { choice_id: 'b', vote_count: 2 },
                ],
                total_votes: 5,
                exhausted_votes: 0,
                threshold: 3,
                eliminated_choice_id: '',
                message: 'a wins by majority.',
              },
            ],
          },
        ],
      } satisfies VoteResultsResponse)
    );
    fetchVote.mockReturnValue(of(baseVote({ status: PollStatus.ENDED, poll_type: PollType.INSTANT_RUNOFF_VOTE })));
    await mount();
    expect(has('vote-irv-rounds')).toBe(true);
    expect(text('vote-irv-rounds-step-1')).toBe('Round 1: Candidate C was eliminated with 1 vote. Their ballot moved: 1 to Candidate A.');
    expect(text('vote-irv-rounds-step-2')).toBe('Round 2: Candidate A won with 3 of 5 continuing ballots (majority needed: 3).');
  });

  it.each([false, true])('shows no winner or Tied labels when Condorcet returns every candidate (IRV: %s)', async (usedIrv) => {
    const choices = [
      { choice_id: 'a', choice_text: 'Candidate A' },
      { choice_id: 'b', choice_text: 'Candidate B' },
    ];
    getVoteResults.mockReturnValue(
      of({
        num_recipients: 2,
        num_votes_cast: 2,
        num_abstained: 0,
        comment_results: [],
        poll_end_time: '2026-12-01T17:00:00Z',
        poll_results: [
          {
            question: { question_id: 'q1', prompt: 'Elect the synthetic chair', type: 'single_choice', choices },
            ranked_choice_votes: choices.map(({ choice_id: choiceId }) => ({ choice_id: choiceId, rank_counts: [{ rank: 1, count: 1 }] })),
            ranked_choice_winner_info: { poll_choices: choices, condorcet_irv_used_for_eliminations: usedIrv },
          },
        ],
      } satisfies VoteResultsResponse)
    );
    fetchVote.mockReturnValue(of(baseVote({ status: PollStatus.ENDED, poll_type: PollType.CONDORCET_IRV })));
    await mount();
    expect(text('vote-results-ranked-outcome-q1')).toContain('No winner could be determined');
    expect(text('vote-results-ranked-standing-a')).not.toContain('Tied');
    expect(text('vote-results-ranked-standing-b')).not.toContain('Tied');
  });

  it('shows abstentions on an ended ranked vote that allows them', async () => {
    fetchVote.mockReturnValue(of(baseVote({ status: PollStatus.ENDED, poll_type: PollType.MEEK_STV, allow_abstain: true })));
    await mount();
    expect(has('vote-presenter-abstain')).toBe(true);
  });

  it.each([
    [3, 'Filling 3 seats'],
    [undefined, null],
  ])('passes the Meek STV seat count %j to the ranked results (#6669)', async (numWinners, expected) => {
    const choices = [
      { choice_id: 'a', choice_text: 'Candidate A' },
      { choice_id: 'b', choice_text: 'Candidate B' },
      { choice_id: 'c', choice_text: 'Candidate C' },
    ];
    getVoteResults.mockReturnValue(
      of({
        num_recipients: 4,
        num_votes_cast: 4,
        num_abstained: 0,
        comment_results: [],
        poll_end_time: '2026-12-01T17:00:00Z',
        poll_results: [
          {
            question: { question_id: 'q1', prompt: 'Elect the synthetic board', type: 'single_choice', choices },
            ranked_choice_votes: choices.map(({ choice_id: choiceId }) => ({ choice_id: choiceId, rank_counts: [{ rank: 1, count: 1 }] })),
            ranked_choice_winner_info: { poll_choices: choices.slice(0, 2) },
          },
        ],
      } satisfies VoteResultsResponse)
    );
    fetchVote.mockReturnValue(of(baseVote({ status: PollStatus.ENDED, poll_type: PollType.MEEK_STV, num_winners: numWinners })));
    await mount();
    const seats: HTMLElement | null = fixture.nativeElement.querySelector('[data-testid="vote-results-ranked-seats-q1"]');
    expect(has('vote-results-ranked-outcome-q1')).toBe(true);
    expect(seats?.textContent?.trim() ?? null).toBe(expected);
  });

  it.each([
    ['a Meek STV vote with 3 seats', { poll_type: PollType.MEEK_STV, num_winners: 3 }, 'Filling 3 seats'],
    ['a Meek STV vote with 1 seat', { poll_type: PollType.MEEK_STV, num_winners: 1 }, 'Filling 1 seat'],
    ['a Meek STV vote with no stored count', { poll_type: PollType.MEEK_STV }, null],
    ['a Meek STV vote with a zero count', { poll_type: PollType.MEEK_STV, num_winners: 0 }, null],
    ['an Instant Runoff vote', { poll_type: PollType.INSTANT_RUNOFF_VOTE, num_winners: 3 }, null],
  ])('shows the open seat line for %s while voting is open (#6669)', async (_label, overrides, expected) => {
    fetchVote.mockReturnValue(of(baseVote(overrides as Partial<Vote>)));
    await mount();

    expect(has('vote-presenter-count')).toBe(true);
    expect(has('vote-presenter-seats') ? text('vote-presenter-seats') : null).toBe(expected);
    expect(getVoteResults).not.toHaveBeenCalled();
  });

  it('drops the previous vote when :id changes instead of showing it under the new link', async () => {
    const paramMap = new BehaviorSubject(convertToParamMap({ id: 'v1' }));
    TestBed.resetTestingModule();
    fetchVote = vi.fn((id: string) => (id === 'v1' ? of(baseVote()) : NEVER));
    TestBed.configureTestingModule({
      providers: [
        { provide: VoteService, useValue: { fetchVote, getVoteResults, endVote, getReminderRecipients } },
        { provide: ActivatedRoute, useValue: { paramMap } },
        { provide: Router, useValue: { navigateByUrl } },
        { provide: MessageService, useValue: { add: messageAdd } },
      ],
    });
    await mount();
    expect(has('vote-presenter-open')).toBe(true);

    paramMap.next(convertToParamMap({ id: 'v2' }));
    await tick(0);
    expect(has('vote-presenter-open')).toBe(false);
    expect(has('vote-presenter-loading')).toBe(true);
  });

  describe('Exit (#4691)', () => {
    const exitButton = (): HTMLButtonElement | null => fixture.nativeElement.querySelector('[data-testid="vote-presenter-exit"] button');
    const escape = (): void => {
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    };
    const hide = async (): Promise<void> => {
      (fixture.componentInstance as unknown as { onConfirmHidden: () => void }).onConfirmHidden();
      await tick(1);
    };

    it('asks first while the vote is active, with Leave / Stay and Stay focused, and leaves nothing behind until Leave', async () => {
      await mount();
      const confirm = captureConfirm();

      exitButton()!.click();
      await tick(0);

      expect(confirm.options?.message).toBe('Leave the presenter? The vote stays open.');
      expect(confirm.options?.acceptLabel).toBe('Leave');
      expect(confirm.options?.rejectLabel).toBe('Stay');
      expect(confirm.options?.defaultFocus).toBe('reject');
      expect(navigateByUrl).not.toHaveBeenCalled();
    });

    it('navigates to the vote permalink on Leave', async () => {
      await mount();
      const confirm = captureConfirm();
      exitButton()!.click();
      await tick(0);

      confirm.options?.accept?.();

      expect(navigateByUrl).toHaveBeenCalledOnce();
      expect(navigateByUrl).toHaveBeenCalledWith('/votes/v1');
    });

    it('keeps the presenter mounted on Stay', async () => {
      await mount();
      captureConfirm();
      exitButton()!.click();
      await tick(0);

      await hide();

      expect(navigateByUrl).not.toHaveBeenCalled();
      expect(has('vote-presenter-open')).toBe(true);
    });

    it('treats Esc on the active presenter as Exit, which asks first', async () => {
      await mount();
      const confirm = captureConfirm();

      escape();
      await tick(0);

      expect(confirm.options?.header).toBe('Leave presenter');
      expect(navigateByUrl).not.toHaveBeenCalled();
    });

    it('treats Esc inside the dialog as Stay: no second dialog, no navigation', async () => {
      await mount();
      const confirmSpy = vi.spyOn(fixture.debugElement.injector.get(ConfirmationService), 'confirm');
      captureConfirm();
      exitButton()!.click();
      await tick(0);

      escape();
      await hide();

      expect(navigateByUrl).not.toHaveBeenCalled();
      expect(has('vote-presenter-open')).toBe(true);
      expect(confirmSpy).toHaveBeenCalledTimes(1);
    });

    it('leaves Esc to the Send ballots dialog while it is open, and restores Exit afterwards', async () => {
      await mount();
      const confirm = captureConfirm();
      const send = fixture.debugElement.query(By.directive(VoteSendBallotsComponent)).componentInstance as VoteSendBallotsComponent;

      send.confirming.set(true);
      escape();
      expect(confirm.options).toBeUndefined();
      expect(navigateByUrl).not.toHaveBeenCalled();

      send.confirming.set(false);
      escape();
      expect(confirm.options?.header).toBe('Leave presenter');
    });

    it('does not stay stuck on Esc if the Send ballots dialog goes away with the vote ending', async () => {
      fetchVote.mockReturnValueOnce(of(baseVote())).mockReturnValue(of(baseVote({ status: PollStatus.ENDED })));
      await mount();
      const send = fixture.debugElement.query(By.directive(VoteSendBallotsComponent)).componentInstance as VoteSendBallotsComponent;
      send.confirming.set(true);

      await tick(10_000);
      escape();

      expect(has('vote-presenter-result')).toBe(true);
      expect(navigateByUrl).toHaveBeenCalledWith('/votes/v1');
    });

    it('opens one dialog only when Exit is pressed while the Send ballots voter list is still loading', async () => {
      const voters = new Subject<{ uid: string }[]>();
      getReminderRecipients.mockReturnValue(voters);
      await mount();
      const exitConfirm = captureConfirm();
      const sendButton = fixture.nativeElement.querySelector('[data-testid="vote-send-ballots-button"] button') as HTMLButtonElement;
      const send = fixture.debugElement.query(By.directive(VoteSendBallotsComponent));
      const sendConfirmSpy = vi.spyOn(send.injector.get(ConfirmationService), 'confirm');

      sendButton.click();
      fixture.detectChanges();
      expect(sendButton.disabled).toBe(true);

      exitButton()!.click();
      fixture.detectChanges();
      voters.next([{ uid: 'r-1' }, { uid: 'r-2' }]);
      await tick(0);

      expect(exitConfirm.options?.header).toBe('Leave presenter');
      expect(sendConfirmSpy).not.toHaveBeenCalled();
      expect(sendButton.disabled).toBe(false);
    });

    it('leaves immediately, with no dialog, once the vote has ended', async () => {
      fetchVote.mockReturnValue(of(baseVote({ status: PollStatus.ENDED })));
      await mount();
      const confirm = captureConfirm();

      exitButton()!.click();
      await tick(0);

      expect(confirm.options).toBeUndefined();
      expect(navigateByUrl).toHaveBeenCalledWith('/votes/v1');
    });

    it('leaves immediately on Esc once the vote has ended', async () => {
      fetchVote.mockReturnValue(of(baseVote({ status: PollStatus.ENDED })));
      await mount();
      const confirm = captureConfirm();

      escape();

      expect(confirm.options).toBeUndefined();
      expect(navigateByUrl).toHaveBeenCalledWith('/votes/v1');
    });

    it('ignores Leave if the route moved to another vote while the dialog was open', async () => {
      const paramMap = new BehaviorSubject(convertToParamMap({ id: 'v1' }));
      TestBed.resetTestingModule();
      fetchVote = vi.fn((id: string) => (id === 'v1' ? of(baseVote()) : NEVER));
      TestBed.configureTestingModule({
        providers: [
          { provide: VoteService, useValue: { fetchVote, getVoteResults, endVote, getReminderRecipients } },
          { provide: ActivatedRoute, useValue: { paramMap } },
          { provide: Router, useValue: { navigateByUrl } },
          { provide: MessageService, useValue: { add: messageAdd } },
        ],
      });
      await mount();
      const confirm = captureConfirm();
      exitButton()!.click();
      await tick(0);

      paramMap.next(convertToParamMap({ id: 'v2' }));
      await tick(0);
      confirm.options?.accept?.();

      expect(navigateByUrl).not.toHaveBeenCalled();
    });

    it('returns focus to the Exit button once the dialog closes', async () => {
      await mount();
      captureConfirm();
      const button = exitButton()!;
      button.focus();
      button.click();
      await tick(0);
      button.blur();

      await hide();

      expect(document.activeElement).toBe(button);
    });
  });

  describe('Close vote (#4143)', () => {
    it('does not render Close when the vote is not active', async () => {
      fetchVote.mockReturnValue(of(baseVote({ status: PollStatus.DISABLED })));
      await mount();

      expect(closeButton()).toBeNull();
    });

    it('asks first, with the closing copy, and ends nothing until the dialog is accepted', async () => {
      await mount();
      const confirm = captureConfirm();

      closeButton()!.click();
      await tick(0);

      expect(confirm.options?.message).toBe('Close the vote now? Members can no longer cast or change ballots.');
      expect(confirm.options?.acceptLabel).toBe('Close vote');
      expect(confirm.options?.rejectLabel).toBe('Cancel');
      expect(endVote).not.toHaveBeenCalled();
    });

    it('does not end the vote when the dialog is dismissed without accepting', async () => {
      await mount();
      captureConfirm();
      closeButton()!.click();
      await tick(0);

      // Cancel and Esc both hide the dialog without running `accept`.
      (fixture.componentInstance as unknown as { onConfirmHidden: () => void }).onConfirmHidden();
      await tick(1);

      expect(endVote).not.toHaveBeenCalled();
      expect(closeButton()?.disabled).toBe(false);
    });

    it('ignores an accept for a vote the presenter has since navigated away from', async () => {
      const paramMap = new BehaviorSubject(convertToParamMap({ id: 'v1' }));
      TestBed.resetTestingModule();
      fetchVote = vi.fn((id: string) => (id === 'v1' ? of(baseVote()) : NEVER));
      TestBed.configureTestingModule({
        providers: [
          { provide: VoteService, useValue: { fetchVote, getVoteResults, endVote, getReminderRecipients } },
          { provide: ActivatedRoute, useValue: { paramMap } },
          { provide: Router, useValue: { navigateByUrl } },
          { provide: MessageService, useValue: { add: messageAdd } },
        ],
      });
      await mount();
      const confirm = captureConfirm();
      closeButton()!.click();
      await tick(0);

      paramMap.next(convertToParamMap({ id: 'v2' }));
      await tick(0);
      confirm.options?.accept?.();
      await tick(0);

      expect(endVote).not.toHaveBeenCalled();
      expect(messageAdd).not.toHaveBeenCalled();
    });

    it('returns focus to the Close button once the dialog is dismissed', async () => {
      await mount();
      captureConfirm();
      const button = closeButton()!;
      button.focus();
      button.click();
      await tick(0);
      button.blur();

      (fixture.componentInstance as unknown as { onConfirmHidden: () => void }).onConfirmHidden();
      await tick(1);

      expect(document.activeElement).toBe(button);
    });

    it('puts focus on Exit after an accept leaves the Close button disabled (#4691)', async () => {
      endVote.mockReturnValue(new Subject<Vote>());
      await mount();
      const confirm = captureConfirm();
      const button = closeButton()!;
      button.focus();
      button.click();
      await tick(0);

      confirm.options?.accept?.();
      fixture.detectChanges();
      (fixture.componentInstance as unknown as { onConfirmHidden: () => void }).onConfirmHidden();
      await tick(1);

      expect(button.disabled).toBe(true);
      expect(document.activeElement).toBe(fixture.nativeElement.querySelector('[data-testid="vote-presenter-exit"] button'));
    });

    it('ends the vote once on accept and keeps Close disabled while the request is in flight', async () => {
      const pending = new Subject<Vote>();
      endVote.mockReturnValue(pending);
      await mount();
      const confirm = captureConfirm();
      closeButton()!.click();
      await tick(0);

      confirm.options?.accept?.();
      await tick(0);

      expect(endVote).toHaveBeenCalledExactlyOnceWith('v1');
      expect(closeButton()?.disabled).toBe(true);
      closeButton()!.click();
      await tick(0);
      expect(endVote).toHaveBeenCalledTimes(1);
    });

    it('forces one immediate poll on success and moves to the result state only when that GET says ended, then reads results once', async () => {
      let ended = false;
      fetchVote.mockImplementation(() => of(baseVote(ended ? { status: PollStatus.ENDED, early_end_time: '2026-11-01T10:00:00Z' } : {})));
      endVote.mockImplementation(() => {
        ended = true;
        return of(baseVote({ status: PollStatus.ENDED }));
      });
      await mount();
      const confirm = captureConfirm();
      closeButton()!.click();
      await tick(0);
      const pollsBefore = fetchVote.mock.calls.length;
      expect(getVoteResults).not.toHaveBeenCalled();

      confirm.options?.accept?.();
      await tick(0);

      // No waiting out the 5s interval: the poll was restarted by the end action itself.
      expect(fetchVote.mock.calls.length).toBeGreaterThan(pollsBefore);
      expect(has('vote-presenter-result')).toBe(true);
      expect(getVoteResults).toHaveBeenCalledExactlyOnceWith('v1');
      await tick(30_000);
      expect(getVoteResults).toHaveBeenCalledTimes(1);
    });

    it('stays on the open state, and never reads results, until a poll returns ended', async () => {
      await mount();
      const confirm = captureConfirm();
      closeButton()!.click();
      await tick(0);

      confirm.options?.accept?.();
      await tick(0);

      // The end request succeeded, but the forced poll still reports an active vote.
      expect(has('vote-presenter-result')).toBe(false);
      expect(getVoteResults).not.toHaveBeenCalled();
    });

    it('shows the upstream message in a toast on failure and re-enables Close', async () => {
      endVote.mockReturnValue(throwError(() => new HttpErrorResponse({ status: 409, error: { error: 'poll has not started', code: 'CONFLICT' } })));
      await mount();
      const confirm = captureConfirm();
      closeButton()!.click();
      await tick(0);

      confirm.options?.accept?.();
      await tick(0);

      expect(messageAdd).toHaveBeenCalledWith(expect.objectContaining({ severity: 'error', detail: 'poll has not started' }));
      expect(closeButton()?.disabled).toBe(false);
      expect(getVoteResults).not.toHaveBeenCalled();
    });

    it('falls back to a plain message when the failure carries no upstream text', async () => {
      endVote.mockReturnValue(throwError(() => new HttpErrorResponse({ status: 0 })));
      await mount();
      const confirm = captureConfirm();
      closeButton()!.click();
      await tick(0);

      confirm.options?.accept?.();
      await tick(0);

      expect(messageAdd).toHaveBeenCalledWith(expect.objectContaining({ severity: 'error', detail: expect.stringContaining("couldn't confirm") }));
    });

    it('keeps Esc from opening Exit while the Close dialog is open', async () => {
      await mount();
      const confirm = captureConfirm();
      closeButton()!.click();
      await tick(0);

      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));

      expect(confirm.options?.header).toBe('Close vote');
      expect(navigateByUrl).not.toHaveBeenCalled();
    });
  });
});
