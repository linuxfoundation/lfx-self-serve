// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { HttpErrorResponse } from '@angular/common/http';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { convertToParamMap } from '@angular/router';
import { StatCardGridComponent } from '@components/stat-card-grid/stat-card-grid.component';
import { VOTE_DETAIL_RESULTS_FINALIZATION_MAX_ATTEMPTS, VOTE_DETAIL_RESULTS_POLL_OPTIONS } from '@lfx-one/shared/constants';
import { CondorcetOutcome, IndexedVoteResponseStatus, PollStatus, PollType, VoteVoterStatus } from '@lfx-one/shared/enums';
import {
  MyVoteBallot,
  MyVoteResponse,
  Project,
  StatCardItem,
  Vote,
  VoteDetailState,
  VoteOverviewOutcome,
  VoteResultsResponse,
  VoteVoter,
} from '@lfx-one/shared/interfaces';
import { ExternalLinksDirective } from '@shared/directives/external-links.directive';
import { voteSlideToast } from '@shared/utils/slide-export.util';
import { finalize, Observable, of, Subject } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { VoteAbstainResultComponent } from '../components/vote-abstain-result/vote-abstain-result.component';
import { VoteCondorcetResultsComponent } from '../components/vote-condorcet-results/vote-condorcet-results.component';
import { VoteDetailHeaderComponent } from '../components/vote-detail-header/vote-detail-header.component';
import { VoteOptionResultsComponent } from '../components/vote-option-results/vote-option-results.component';
import { VoteOverviewOutcomeComponent } from '../components/vote-overview-outcome/vote-overview-outcome.component';
import { VoteParticipationCardComponent } from '../components/vote-participation-card/vote-participation-card.component';
import { VoteRankedQuestionResultsComponent } from '../components/vote-ranked-question-results/vote-ranked-question-results.component';
import { VoteReminderDialogComponent } from '../components/vote-reminder-dialog/vote-reminder-dialog.component';
import { VoteVotersComponent } from '../components/vote-voters/vote-voters.component';
import { VoteDetailComponent } from './vote-detail.component';
import {
  call,
  committeeService,
  dialogService,
  httpError,
  impersonating,
  makeMethodResults,
  makeResponse,
  makeResults,
  makeVote,
  messageService,
  paramMap,
  previewComments,
  projectService,
  queryParamMap,
  read,
  reqContext,
  router,
  setup,
  setUpVoteDetail,
  testId,
  voteService,
} from './vote-detail.spec-helper';

describe('VoteDetailComponent', () => {
  setUpVoteDetail();

  describe('Admin Mode ballot policy (#4331)', () => {
    it.each([true, undefined, null])('does not request private recorded ballots for privacy %s', async (privacy) => {
      impersonating.set(true);
      const vote = makeVote();
      Reflect.set(vote, 'pseudo_anonymity', privacy); // Includes malformed runtime null metadata.
      voteService.fetchVote.mockReturnValue(of(vote));
      voteService.getMyVoteResponse.mockReturnValue(of(makeResponse(IndexedVoteResponseStatus.RESPONDED)));
      const fixture = await setup();
      expect(voteService.getMyVoteBallot).not.toHaveBeenCalled();
      expect(testId(fixture, 'vote-detail-impersonation-notice')?.textContent).toContain('This ballot is private');
      expect(testId(fixture, 'vote-detail-my-ballot-error')).toBeNull();
      expect(testId(fixture, 'vote-detail-my-ballot')).toBeNull();
    });

    it.each([false, true, undefined, null])('explains why an awaiting ballot cannot be cast during impersonation (privacy %s)', async (privacy) => {
      impersonating.set(true);
      const vote = makeVote();
      Reflect.set(vote, 'pseudo_anonymity', privacy);
      voteService.fetchVote.mockReturnValue(of(vote));
      voteService.getMyVoteResponse.mockReturnValue(of(makeResponse(IndexedVoteResponseStatus.AWAITING_RESPONSE)));
      const fixture = await setup();
      expect(read(fixture, 'canCastVote')).toBe(false);
      expect(read(fixture, 'castDrawerVisible')).toBe(false);
      call(fixture, 'onCastVote');
      expect(read(fixture, 'castDrawerVisible')).toBe(false);
      expect(testId(fixture, 'vote-detail-impersonation-notice')?.textContent).toContain('You cannot cast or change their vote.');
      expect(testId(fixture, 'vote-detail-impersonation-notice')?.textContent).not.toContain('This ballot is private');
    });

    it('still loads named recorded ballots during impersonation', async () => {
      impersonating.set(true);
      voteService.fetchVote.mockReturnValue(of(makeVote({ pseudo_anonymity: false })));
      voteService.getMyVoteResponse.mockReturnValue(of(makeResponse(IndexedVoteResponseStatus.RESPONDED)));
      await setup();
      expect(voteService.getMyVoteBallot).toHaveBeenCalledWith('vote-1');
    });

    it('does not demote a manager or change their normal results permissions', async () => {
      impersonating.set(true);
      projectService.getProjectStrict.mockReturnValue(of({ writer: true } as Project));
      const fixture = await setup();
      expect(read(fixture, 'audience')).toBe('creator');
      expect(voteService.getVoteResults).toHaveBeenCalledWith('vote-1');
    });
  });

  describe('load state', () => {
    it.each([400, 403, 404])('renders the in-place not-found page for a %i', async (status) => {
      voteService.fetchVote.mockReturnValue(httpError(status));
      const fixture = await setup();

      expect(read<VoteDetailState>(fixture, 'state')).toEqual({ loading: false, notFound: true, error: false, vote: null });
      expect(fixture.nativeElement.querySelector('lfx-not-found')).not.toBeNull();
      expect(voteService.getMyVoteResponse).not.toHaveBeenCalled();
    });

    it.each([403, 404])('flags an SSR 404 for a %i', async (status) => {
      voteService.fetchVote.mockReturnValue(httpError(status));
      await setup('server');

      expect(reqContext.notFound).toBe(true);
    });

    it('shows the retry card on a transient failure with no SSR 404, and Retry reloads', async () => {
      const logError = vi.spyOn(console, 'error').mockImplementation(() => undefined);
      voteService.fetchVote.mockReturnValueOnce(httpError(503));
      try {
        const fixture = await setup('server');
        expect(read<VoteDetailState>(fixture, 'state').error).toBe(true);
        expect(reqContext.notFound).toBeUndefined();
        expect(testId(fixture, 'vote-detail-error')).not.toBeNull();

        call(fixture, 'retry');
        TestBed.tick();
        expect(voteService.fetchVote).toHaveBeenCalledTimes(2);
        expect(read<VoteDetailState>(fixture, 'state')).toEqual({ loading: true, notFound: false, error: false, vote: null });
      } finally {
        logError.mockRestore();
      }
    });

    it('stops after the vote fetch on the server and paints the shared skeleton', async () => {
      const fixture = await setup('server');

      expect(read<VoteDetailState>(fixture, 'state')).toEqual({ loading: true, notFound: false, error: false, vote: null });
      expect(testId(fixture, 'vote-detail-loading')).not.toBeNull();
      expect(voteService.getMyVoteResponse).not.toHaveBeenCalled();
      expect(projectService.getProjectStrict).not.toHaveBeenCalled();
      expect(voteService.getVoteResults).not.toHaveBeenCalled();
    });
  });

  describe('access', () => {
    it('gives a project writer the manager view even in the Me lens, with live results and summary cards', async () => {
      projectService.getProjectStrict.mockReturnValue(of({ writer: true } as Project));
      const fixture = await setup();

      expect(read(fixture, 'audience')).toBe('creator');
      expect(voteService.getVoteResults).toHaveBeenCalledWith('vote-1');
      expect(testId(fixture, 'vote-detail-summary')).not.toBeNull();
      expect(committeeService.fetchCommittee).not.toHaveBeenCalled();
    });

    it('gives a committee writer the manager view', async () => {
      committeeService.fetchCommittee.mockReturnValue(of({ writer: true }));
      const fixture = await setup();

      expect(read(fixture, 'audience')).toBe('creator');
    });

    it('keeps everyone else in the voter view with no summary cards', async () => {
      voteService.getMyVoteResponse.mockReturnValue(of(makeResponse(IndexedVoteResponseStatus.RESPONDED)));
      const fixture = await setup();

      expect(read(fixture, 'audience')).toBe('voter');
      expect(testId(fixture, 'vote-detail-summary')).toBeNull();
    });

    it.each([
      ['voter, active', PollStatus.ACTIVE, false],
      ['voter, ended', PollStatus.ENDED, false],
      ['writer, active', PollStatus.ACTIVE, true],
      ['writer, ended', PollStatus.ENDED, true],
    ] as const)('preserves description whitespace and typography for the %s view (#4727)', async (_label, status, writer) => {
      const raw = '  First\n\n\n    - indented  bullet';
      voteService.fetchVote.mockReturnValue(of(makeVote({ status, description: raw })));
      projectService.getProjectStrict.mockReturnValue(of({ writer } as Project));
      voteService.getMyVoteResponse.mockReturnValue(of(makeResponse(IndexedVoteResponseStatus.RESPONDED)));
      const fixture = await setup();

      const description = testId(fixture, 'vote-detail-description')?.querySelector('div.prose');
      expect(description?.textContent).toBe(raw);
      expect(description?.classList.contains('prose')).toBe(true);
      expect(description?.querySelector('span.whitespace-pre-wrap')).toBeTruthy();
    });

    it('renders supported description HTML and strips unsafe content (#4727)', async () => {
      voteService.fetchVote.mockReturnValue(
        of(makeVote({ description: '<p>One</p><ul><li>A</li></ul><script>alert(1)</script><img src="x" onerror="alert(2)">' }))
      );
      voteService.getMyVoteResponse.mockReturnValue(of(makeResponse(IndexedVoteResponseStatus.RESPONDED)));
      const fixture = await setup();

      const description = testId(fixture, 'vote-detail-description')?.querySelector('div.prose');
      expect(description?.querySelector('p')?.textContent).toBe('One');
      expect(description?.querySelector('ul > li')?.textContent).toBe('A');
      expect(description?.querySelector('script')).toBeNull();
      expect(description?.innerHTML).not.toContain('onerror');
    });

    it('adds no description section for an empty description (#4727)', async () => {
      voteService.fetchVote.mockReturnValue(of(makeVote({ description: '' })));
      voteService.getMyVoteResponse.mockReturnValue(of(makeResponse(IndexedVoteResponseStatus.RESPONDED)));
      const fixture = await setup();

      expect(testId(fixture, 'vote-detail-description')).toBeNull();
    });

    it.each([
      { audience: 'manager', writer: true, response: null, html: '<p>Read the <a href="https://example.com/charter"><strong>charter</strong></a>.</p>' },
      {
        audience: 'voter',
        writer: false,
        response: makeResponse(IndexedVoteResponseStatus.RESPONDED),
        html: '<p>Read the <a href="https://example.com/charter"><strong>charter</strong></a>.</p>',
      },
      { audience: 'manager (plain URL)', writer: true, response: null, html: 'Read https://example.com/charter.' },
      { audience: 'voter (plain URL)', writer: false, response: makeResponse(IndexedVoteResponseStatus.RESPONDED), html: 'Read https://example.com/charter.' },
    ])('styles description links and opens them without leaving the $audience view (#4655)', async ({ writer, response, html }) => {
      voteService.fetchVote.mockReturnValue(of(makeVote({ description: html })));
      projectService.getProjectStrict.mockReturnValue(of({ writer } as Project));
      voteService.getMyVoteResponse.mockReturnValue(of(response));
      const fixture = await setup('browser', [ExternalLinksDirective]);
      const description = testId(fixture, 'vote-detail-description')!;
      const content = description.querySelector('[lfxExternalLinks]')!;
      const link = content.querySelector('a')!;
      const opened = vi.spyOn(window, 'open').mockReturnValue(null);

      try {
        expect(content.classList.contains('[&_a]:text-blue-600')).toBe(true);
        expect(content.classList.contains('[&_a]:underline')).toBe(true);

        const event = new MouseEvent('click', { bubbles: true, cancelable: true, button: 0 });
        (link.querySelector('strong') ?? link).dispatchEvent(event);

        expect(opened).toHaveBeenCalledExactlyOnceWith('https://example.com/charter', '_blank', 'noopener,noreferrer');
        expect(event.defaultPrevented).toBe(true);
        expect(read(fixture, 'activeTab')).toBe('overview');
        expect(testId(fixture, 'vote-detail-description')).toBe(description);
        expect(router.navigate).not.toHaveBeenCalled();
      } finally {
        opened.mockRestore();
      }
    });
  });

  describe('voting method', () => {
    const element = (fixture: ComponentFixture<VoteDetailComponent>, selector: string): Element | null => fixture.nativeElement.querySelector(selector);

    beforeEach(() => {
      queryParamMap.next(convertToParamMap({ tab: 'results' }));
      projectService.getProjectStrict.mockReturnValue(of({ writer: true } as Project));
      voteService.getVoteResults.mockReturnValue(of(makeMethodResults()));
    });

    it('renders a majority vote with the plurality option results, never the ranked layout', async () => {
      voteService.fetchVote.mockReturnValue(of(makeVote({ poll_type: PollType.MAJORITY })));
      const fixture = await setup();

      expect(element(fixture, 'lfx-vote-option-results')).not.toBeNull();
      expect(element(fixture, 'lfx-vote-ranked-question-results')).toBeNull();
      expect(testId(fixture, 'vote-detail-results-ranked-method')).toBeNull();
      expect(testId(fixture, 'vote-detail-results-empty')).toBeNull();
    });

    it.each([PollType.INSTANT_RUNOFF_VOTE, PollType.MEEK_STV])('renders a %s vote with the ranked note and distributions', async (pollType) => {
      voteService.fetchVote.mockReturnValue(of(makeVote({ poll_type: pollType })));
      const fixture = await setup();

      expect(testId(fixture, 'vote-detail-results-ranked-method')).not.toBeNull();
      expect(element(fixture, 'lfx-vote-ranked-question-results')).not.toBeNull();
      expect(element(fixture, 'lfx-vote-condorcet-results')).toBeNull();
      expect(element(fixture, 'lfx-vote-option-results')).toBeNull();
    });

    it('renders every option and zero exact counts for a named vote without rankings (#6305)', async () => {
      voteService.fetchVote.mockReturnValue(of(makeVote({ poll_type: PollType.INSTANT_RUNOFF_VOTE, pseudo_anonymity: false })));
      const results = makeMethodResults();
      results.poll_results[0].ranked_choice_votes = [];
      voteService.getVoteResults.mockReturnValue(of(results));
      const fixture = await setup('browser', [VoteRankedQuestionResultsComponent]);

      const ranked = fixture.debugElement.query(By.directive(VoteRankedQuestionResultsComponent)).componentInstance as VoteRankedQuestionResultsComponent;
      expect(ranked.question().outcome).toBeNull();
      expect(ranked.question().standings).toEqual([]);
      expect(ranked.question().irvRounds).toBeNull();
      for (const choiceId of ['choice-yes', 'choice-no']) {
        const row = testId(fixture, `vote-results-ranked-choice-${choiceId}`)!;
        expect(row.textContent).toContain('0 voters');
        expect(row.textContent).toContain('No rankings recorded yet.');
      }
      const details = testId(fixture, 'vote-results-ranked-rank-counts-question-1') as HTMLDetailsElement;
      expect(details).not.toBeNull();
      expect(details.open).toBe(false);
      expect(details.querySelector('summary')?.textContent).toContain('View exact rank counts');
      expect(Array.from(details.querySelectorAll('thead th'), (cell) => cell.textContent?.trim())).toEqual(['Options', '1st', '2nd']);
      expect(Array.from(details.querySelectorAll('tbody tr'), (row) => Array.from(row.querySelectorAll('th, td'), (cell) => cell.textContent?.trim()))).toEqual(
        [
          ['Yes', '0', '0'],
          ['No', '0', '0'],
        ]
      );
      expect(element(fixture, 'lfx-vote-ranked-question-results [role="status"]')?.textContent).toContain('Voting in progress');
      expect(element(fixture, 'lfx-vote-ranked-question-results button')).toBeNull();
    });

    it('does not render zero-count rows or the exact table when results are held (#6305)', async () => {
      voteService.fetchVote.mockReturnValue(of(makeVote({ poll_type: PollType.INSTANT_RUNOFF_VOTE, pseudo_anonymity: true })));
      const results = makeMethodResults();
      results.poll_results[0].ranked_choice_votes = [];
      results.results_held = true;
      voteService.getVoteResults.mockReturnValue(of(results));
      const fixture = await setup('browser', [VoteRankedQuestionResultsComponent]);

      expect(testId(fixture, 'vote-detail-results-held')).not.toBeNull();
      expect(element(fixture, 'lfx-vote-ranked-question-results')).toBeNull();
      expect(testId(fixture, 'vote-results-ranked-rank-counts-question-1')).toBeNull();
    });

    it('passes the active vote status to the ranked results so they read as in progress (#6305)', async () => {
      voteService.fetchVote.mockReturnValue(of(makeVote({ poll_type: PollType.INSTANT_RUNOFF_VOTE })));
      const fixture = await setup('browser', [VoteRankedQuestionResultsComponent]);
      const ranked = fixture.debugElement.query(By.directive(VoteRankedQuestionResultsComponent)).componentInstance as VoteRankedQuestionResultsComponent;

      expect(ranked.showOutcome()).toBe(false);
      expect(ranked.isEnded()).toBe(false);
      expect(ranked.isDraft()).toBe(false);
      expect(element(fixture, 'lfx-vote-ranked-question-results [role="status"]')?.textContent).toContain('Voting in progress');
    });

    it('marks an ended ranked vote as ended, and shows the outcome instead of a status once final results load (#6305)', async () => {
      voteService.fetchVote.mockReturnValue(of(makeVote({ poll_type: PollType.INSTANT_RUNOFF_VOTE, status: PollStatus.ENDED })));
      const fixture = await setup('browser', [VoteRankedQuestionResultsComponent]);
      const ranked = fixture.debugElement.query(By.directive(VoteRankedQuestionResultsComponent)).componentInstance as VoteRankedQuestionResultsComponent;

      expect(ranked.isEnded()).toBe(true);
      expect(ranked.isDraft()).toBe(false);
      expect(ranked.showOutcome()).toBe(true);
      expect(element(fixture, 'lfx-vote-ranked-question-results')?.textContent).not.toContain('Finalizing results');
      expect(element(fixture, 'lfx-vote-ranked-question-results')?.textContent).not.toContain('Voting in progress');
    });

    it('marks a draft ranked vote as a draft so it reads as not open, never in progress (#6305)', async () => {
      voteService.fetchVote.mockReturnValue(of(makeVote({ poll_type: PollType.INSTANT_RUNOFF_VOTE, status: PollStatus.DISABLED })));
      const fixture = await setup('browser', [VoteRankedQuestionResultsComponent]);
      const ranked = fixture.debugElement.query(By.directive(VoteRankedQuestionResultsComponent)).componentInstance as VoteRankedQuestionResultsComponent;

      expect(ranked.isDraft()).toBe(true);
      expect(ranked.isEnded()).toBe(false);
      const status = element(fixture, 'lfx-vote-ranked-question-results [role="status"]')?.textContent ?? '';
      expect(status).toContain('Not open yet');
      expect(status).not.toContain('Voting in progress');
    });

    it('renders a Condorcet IRV vote with the Condorcet results, never the ranked distributions (#5969)', async () => {
      voteService.fetchVote.mockReturnValue(of(makeVote({ poll_type: PollType.CONDORCET_IRV })));
      const fixture = await setup();

      expect(testId(fixture, 'vote-detail-results-ranked-method')).not.toBeNull();
      expect(element(fixture, 'lfx-vote-condorcet-results')).not.toBeNull();
      expect(element(fixture, 'lfx-vote-ranked-question-results')).toBeNull();
      expect(element(fixture, 'lfx-vote-option-results')).toBeNull();
    });
  });

  describe('Condorcet IRV results (#5969)', () => {
    /** "No" wins per the voting service although "Yes" holds the most first choices. */
    function condorcetResults(): VoteResultsResponse {
      const results = makeMethodResults();
      results.poll_results[0] = {
        ...results.poll_results[0],
        ranked_choice_votes: [
          {
            choice_id: 'choice-yes',
            rank_counts: [
              { rank: 1, count: 2 },
              { rank: 2, count: 1 },
            ],
            condorcet_matrix: [{ choice_id: 'choice-yes', other_choice_id: 'choice-no', choice_id_wins: 1, other_choice_id_wins: 2, result: '' }],
          },
          {
            choice_id: 'choice-no',
            rank_counts: [
              { rank: 1, count: 1 },
              { rank: 2, count: 2 },
            ],
            condorcet_matrix: [{ choice_id: 'choice-no', other_choice_id: 'choice-yes', choice_id_wins: 2, other_choice_id_wins: 1, result: '' }],
          },
        ],
        ranked_choice_winner_info: { poll_choices: [{ choice_id: 'choice-no', choice_text: 'No' }], condorcet_irv_used_for_eliminations: false },
      };
      return results;
    }
    const namedBallot = (uid: string, ranking: string[]): VoteVoter => ({
      uid,
      status: VoteVoterStatus.VOTED,
      poll_answers: [
        {
          prompt: 'Approve the roadmap?',
          question_id: 'question-1',
          type: 'single_choice',
          user_choice: [],
          ranked_user_choice: ranking.map((choiceId, index) => ({ choice_id: choiceId, choice_text: choiceId, choice_rank: index + 1 })),
        },
      ],
    });
    const condorcetQuestion = (fixture: ComponentFixture<VoteDetailComponent>): VoteCondorcetResultsComponent =>
      fixture.debugElement.query(By.directive(VoteCondorcetResultsComponent))?.componentInstance as VoteCondorcetResultsComponent;
    const summary = (fixture: ComponentFixture<VoteDetailComponent>): string =>
      testId(fixture, 'vote-detail-overview-summary-question-1')?.textContent?.replace(/\s+/g, ' ').trim() ?? '';

    beforeEach(() => {
      projectService.getProjectStrict.mockReturnValue(of({ writer: true } as Project));
      voteService.fetchVote.mockReturnValue(of(makeVote({ poll_type: PollType.CONDORCET_IRV, status: PollStatus.ENDED, pseudo_anonymity: false })));
      voteService.getVoteResults.mockReturnValue(of(condorcetResults()));
      voteService.getVoteVoters.mockReturnValue(
        of([namedBallot('ballot-1', ['choice-no', 'choice-yes']), namedBallot('ballot-2', ['choice-no', 'choice-yes'])])
      );
    });

    it('renders the service winner and the named ballot patterns on the Results tab', async () => {
      queryParamMap.next(convertToParamMap({ tab: 'results' }));
      const fixture = await setup('browser', [VoteCondorcetResultsComponent]);
      await fixture.whenStable();

      const question = condorcetQuestion(fixture).question();
      expect(question.outcome).toBe(CondorcetOutcome.CONDORCET_WINNER);
      expect(question.winnerNames).toEqual(['No']);
      expect(question.ballotPatterns).toEqual([{ key: 'choice-no\u0000choice-yes', count: 2, ranking: ['No', 'Yes'] }]);
      expect(condorcetQuestion(fixture).isClosed()).toBe(true);
      expect(testId(fixture, 'vote-condorcet-outcome-heading')?.textContent).toContain('No won');
      expect(testId(fixture, 'vote-condorcet-outcome-message')?.textContent).toContain('Preferred over every other option');
      expect(voteService.getVoteVoters).toHaveBeenCalledWith('vote-1');
    });

    it('names the service winner on the Overview of a closed vote, not the first-choice leader', async () => {
      const fixture = await setup('browser', [VoteOptionResultsComponent, VoteAbstainResultComponent]);
      await fixture.whenStable();

      expect(summary(fixture)).toBe('');
      expect(testId(fixture, 'vote-detail-overview-outcome-question-1')).not.toBeNull();
      expect(read<Map<string, VoteOverviewOutcome>>(fixture, 'overviewOutcomes').get('question-1')).toMatchObject({ label: 'Winner', winnerTexts: ['No'] });
      expect(voteService.getVoteVoters).not.toHaveBeenCalled();
    });

    it('keeps the first-choice summary while the vote is open', async () => {
      voteService.fetchVote.mockReturnValue(of(makeVote({ poll_type: PollType.CONDORCET_IRV, pseudo_anonymity: false })));
      const fixture = await setup('browser', [VoteOptionResultsComponent, VoteAbstainResultComponent]);
      await fixture.whenStable();

      expect(summary(fixture)).toBe('Most first choices: Yes (2 voters)');
    });

    it('reads ballots only after opening Results, and re-reads when returning from Overview', async () => {
      const fixture = await setup('browser', [VoteCondorcetResultsComponent]);
      await fixture.whenStable();
      expect(voteService.getVoteVoters).not.toHaveBeenCalled();

      queryParamMap.next(convertToParamMap({ tab: 'results' }));
      await fixture.whenStable();
      expect(voteService.getVoteVoters).toHaveBeenCalledTimes(1);

      queryParamMap.next(convertToParamMap({ tab: 'overview' }));
      await fixture.whenStable();
      expect(voteService.getVoteVoters).toHaveBeenCalledTimes(1);

      queryParamMap.next(convertToParamMap({ tab: 'results' }));
      await fixture.whenStable();
      expect(voteService.getVoteVoters).toHaveBeenCalledTimes(2);
      expect(condorcetQuestion(fixture).question().ballotPatterns).toHaveLength(1);
    });

    it('keeps the ballots read before leaving Results when the read on returning fails', async () => {
      const log = vi.spyOn(console, 'error').mockImplementation(() => undefined);
      queryParamMap.next(convertToParamMap({ tab: 'results' }));
      const fixture = await setup('browser', [VoteCondorcetResultsComponent]);
      await fixture.whenStable();
      expect(condorcetQuestion(fixture).question().ballotPatterns).toHaveLength(1);

      queryParamMap.next(convertToParamMap({ tab: 'overview' }));
      await fixture.whenStable();
      voteService.getVoteVoters.mockReturnValue(httpError(503));
      queryParamMap.next(convertToParamMap({ tab: 'results' }));
      await fixture.whenStable();

      expect(voteService.getVoteVoters).toHaveBeenCalledTimes(2);
      expect(condorcetQuestion(fixture).question().ballotPatterns).toEqual([{ key: 'choice-no\u0000choice-yes', count: 2, ranking: ['No', 'Yes'] }]);
      expect(testId(fixture, 'vote-condorcet-ballots-unavailable')).toBeNull();
      expect(log).toHaveBeenCalledWith('Failed to load Condorcet ballots', { status: 503 });
    });

    it.each([
      { name: 'a pseudo-anonymous vote', manager: true, vote: { pseudo_anonymity: true } },
      { name: 'a vote with no privacy flag', manager: true, vote: { pseudo_anonymity: undefined } },
      { name: 'a voter', manager: false, vote: {} },
      { name: 'an Instant Runoff vote', manager: true, vote: { poll_type: PollType.INSTANT_RUNOFF_VOTE } },
    ])('never reads ballots for $name', async ({ manager, vote }) => {
      projectService.getProjectStrict.mockReturnValue(of({ writer: manager } as Project));
      voteService.fetchVote.mockReturnValue(of(makeVote({ poll_type: PollType.CONDORCET_IRV, status: PollStatus.ENDED, pseudo_anonymity: false, ...vote })));
      voteService.getMyVoteResponse.mockReturnValue(of(makeResponse(IndexedVoteResponseStatus.RESPONDED)));
      queryParamMap.next(convertToParamMap({ tab: 'results' }));
      const fixture = await setup('browser', [VoteCondorcetResultsComponent]);
      await fixture.whenStable();

      expect(voteService.getVoteVoters).not.toHaveBeenCalled();
      expect(condorcetQuestion(fixture)?.question().ballotPatterns ?? null).toBeNull();
    });

    it('falls back to the unavailable note when the ballots read fails', async () => {
      const log = vi.spyOn(console, 'error').mockImplementation(() => undefined);
      voteService.getVoteVoters.mockReturnValue(httpError(500));
      queryParamMap.next(convertToParamMap({ tab: 'results' }));
      const fixture = await setup('browser', [VoteCondorcetResultsComponent]);
      await fixture.whenStable();

      expect(condorcetQuestion(fixture).question().ballotPatterns).toBeNull();
      expect(condorcetQuestion(fixture).ballotsLoading()).toBe(false);
      expect(testId(fixture, 'vote-condorcet-ballots-unavailable')).not.toBeNull();
      expect(log).toHaveBeenCalledWith('Failed to load Condorcet ballots', { status: 500 });
    });

    it('shows the ballots as loading, not unavailable, while the read is in flight', async () => {
      const voters = new Subject<VoteVoter[]>();
      voteService.getVoteVoters.mockReturnValue(voters);
      queryParamMap.next(convertToParamMap({ tab: 'results' }));
      const fixture = await setup('browser', [VoteCondorcetResultsComponent]);
      await fixture.whenStable();

      expect(condorcetQuestion(fixture).ballotsLoading()).toBe(true);
      expect(testId(fixture, 'vote-condorcet-ballots-loading')).not.toBeNull();
      expect(testId(fixture, 'vote-condorcet-ballots-unavailable')).toBeNull();

      voters.next([namedBallot('ballot-1', ['choice-no', 'choice-yes'])]);
      fixture.detectChanges();
      expect(condorcetQuestion(fixture).ballotsLoading()).toBe(false);
      expect(condorcetQuestion(fixture).question().ballotPatterns).toEqual([{ key: 'choice-no\u0000choice-yes', count: 1, ranking: ['No', 'Yes'] }]);
    });

    it('never reads ballots for a draft, which has none yet', async () => {
      voteService.fetchVote.mockReturnValue(of(makeVote({ poll_type: PollType.CONDORCET_IRV, status: PollStatus.DISABLED, pseudo_anonymity: false })));
      queryParamMap.next(convertToParamMap({ tab: 'results' }));
      const fixture = await setup('browser', [VoteCondorcetResultsComponent]);
      await fixture.whenStable();

      expect(voteService.getVoteVoters).not.toHaveBeenCalled();
      expect(condorcetQuestion(fixture).question().ballotPatterns).toEqual([]);
      expect(testId(fixture, 'vote-condorcet-ballots-empty')).not.toBeNull();
      expect(testId(fixture, 'vote-condorcet-ballots-unavailable')).toBeNull();
      expect(testId(fixture, 'vote-condorcet-not-open')).not.toBeNull();
      expect(testId(fixture, 'vote-condorcet-in-progress')).toBeNull();
    });

    it('never restores another vote’s cached rankings after a failed ballot read', async () => {
      queryParamMap.next(convertToParamMap({ tab: 'results' }));
      const fixture = await setup('browser', [VoteCondorcetResultsComponent]);
      await fixture.whenStable();
      expect(condorcetQuestion(fixture).question().ballotPatterns).toHaveLength(1);

      voteService.fetchVote.mockReturnValue(
        of(makeVote({ uid: 'vote-2', poll_type: PollType.CONDORCET_IRV, status: PollStatus.ENDED, pseudo_anonymity: false }))
      );
      voteService.getVoteVoters.mockReturnValue(httpError(503));
      paramMap.next(convertToParamMap({ id: 'vote-2' }));
      await fixture.whenStable();

      expect(voteService.getVoteVoters).toHaveBeenLastCalledWith('vote-2');
      expect(condorcetQuestion(fixture).question().ballotPatterns).toBeNull();
      expect(testId(fixture, 'vote-condorcet-ballots-unavailable')).not.toBeNull();
    });

    describe('live refresh', () => {
      /** Ten recipients, so a few more ballots never reach the 100% participation that reads as closed. */
      const liveResults = (votesCast: number): VoteResultsResponse => ({ ...condorcetResults(), num_recipients: 10, num_votes_cast: votesCast });
      const activeVote = makeVote({ poll_type: PollType.CONDORCET_IRV, pseudo_anonymity: false });
      const firstBallot = namedBallot('ballot-1', ['choice-no', 'choice-yes']);
      const laterBallot = (uid: string): VoteVoter => namedBallot(uid, ['choice-yes', 'choice-no']);

      beforeEach(() => {
        vi.useFakeTimers({ toFake: ['Date', 'setInterval', 'clearInterval'] });
        vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('visible');
        voteService.fetchVote.mockReturnValue(of(activeVote));
        voteService.getVoteResults.mockReturnValue(of(liveResults(1)));
        voteService.getVoteVoters.mockReturnValue(of([firstBallot]));
        queryParamMap.next(convertToParamMap({ tab: 'results' }));
      });

      afterEach(() => {
        TestBed.resetTestingModule();
        vi.useRealTimers();
        vi.restoreAllMocks();
      });

      async function nextPoll(fixture: ComponentFixture<VoteDetailComponent>): Promise<void> {
        await vi.advanceTimersByTimeAsync(VOTE_DETAIL_RESULTS_POLL_OPTIONS.intervalMs);
        TestBed.tick();
        fixture.detectChanges();
      }

      it('re-reads the ballots when the results poll reports more ballots, and again when the vote finalizes', async () => {
        const fixture = await setup('browser', [VoteCondorcetResultsComponent]);
        expect(voteService.getVoteVoters).toHaveBeenCalledTimes(1);
        expect(condorcetQuestion(fixture).question().ballotPatterns).toEqual([{ key: 'choice-no\u0000choice-yes', count: 1, ranking: ['No', 'Yes'] }]);

        // Ballots refresh independently even when the results tally is unchanged.
        await nextPoll(fixture);
        expect(voteService.getVoteResults).toHaveBeenCalledTimes(2);
        expect(voteService.getVoteVoters).toHaveBeenCalledTimes(2);

        voteService.getVoteResults.mockReturnValue(of(liveResults(2)));
        voteService.getVoteVoters.mockReturnValue(of([firstBallot, laterBallot('ballot-2')]));
        await nextPoll(fixture);
        expect(voteService.getVoteVoters).toHaveBeenCalledTimes(3);
        expect(condorcetQuestion(fixture).question().ballotPatterns).toEqual([
          { key: 'choice-no\u0000choice-yes', count: 1, ranking: ['No', 'Yes'] },
          { key: 'choice-yes\u0000choice-no', count: 1, ranking: ['Yes', 'No'] },
        ]);
        expect(condorcetQuestion(fixture).isClosed()).toBe(false);

        // The vote ends elsewhere with the same tally; the final read still refreshes the ballots.
        voteService.fetchVote.mockReturnValue(of({ ...activeVote, status: PollStatus.ENDED }));
        voteService.getVoteVoters.mockReturnValue(of([firstBallot, laterBallot('ballot-2'), laterBallot('ballot-3')]));
        await nextPoll(fixture);
        expect(condorcetQuestion(fixture).isClosed()).toBe(true);
        // The final live read and the closed-window restart may settle in either order.
        const readsAtClosure = voteService.getVoteVoters.mock.calls.length;
        expect(readsAtClosure).toBeGreaterThan(3);
        expect(readsAtClosure).toBeLessThanOrEqual(5);
        expect(condorcetQuestion(fixture).question().ballotPatterns).toEqual([
          { key: 'choice-yes\u0000choice-no', count: 2, ranking: ['Yes', 'No'] },
          { key: 'choice-no\u0000choice-yes', count: 1, ranking: ['No', 'Yes'] },
        ]);
        await nextPoll(fixture);
        expect(voteService.getVoteVoters).toHaveBeenCalledTimes(readsAtClosure + 1);
      });

      it('re-reads the ballots when a revised ranking changes the rank counts but not the ballot count', async () => {
        const fixture = await setup('browser', [VoteCondorcetResultsComponent]);
        expect(voteService.getVoteVoters).toHaveBeenCalledTimes(1);

        // The only voter moves Yes to first: num_votes_cast stays 1 while both choices' rank counts change.
        const revised = liveResults(1);
        revised.poll_results[0] = {
          ...revised.poll_results[0],
          ranked_choice_votes: revised.poll_results[0].ranked_choice_votes?.map((rcv) => ({
            ...rcv,
            rank_counts: rcv.rank_counts.map((rc) => ({ ...rc, count: rc.count + (rcv.choice_id === 'choice-yes' ? 1 : -1) })),
          })),
        };
        voteService.getVoteResults.mockReturnValue(of(revised));
        voteService.getVoteVoters.mockReturnValue(of([laterBallot('ballot-1')]));
        await nextPoll(fixture);

        expect(voteService.getVoteVoters).toHaveBeenCalledTimes(2);
        expect(condorcetQuestion(fixture).question().ballotPatterns).toEqual([{ key: 'choice-yes\u0000choice-no', count: 1, ranking: ['Yes', 'No'] }]);
      });

      it('does not fetch ballots on Overview and clears cached data when privacy eligibility changes', async () => {
        const fixture = await setup('browser', [VoteCondorcetResultsComponent]);
        queryParamMap.next(convertToParamMap({ tab: 'overview' }));
        await fixture.whenStable();
        await nextPoll(fixture);
        expect(voteService.getVoteVoters).toHaveBeenCalledTimes(1);

        voteService.fetchVote.mockReturnValue(of({ ...activeVote, pseudo_anonymity: true }));
        await nextPoll(fixture);
        expect(read(fixture, 'condorcetBallots')).toBeNull();
        voteService.fetchVote.mockReturnValue(of(activeVote));
        voteService.getVoteVoters.mockReturnValue(httpError(503));
        await nextPoll(fixture);
        queryParamMap.next(convertToParamMap({ tab: 'results' }));
        await fixture.whenStable();

        expect(voteService.getVoteVoters).toHaveBeenCalledTimes(2);
        expect(condorcetQuestion(fixture).question().ballotPatterns).toBeNull();
        expect(testId(fixture, 'vote-condorcet-ballots-unavailable')).not.toBeNull();
      });

      it('retains stale ballots after a failed refresh and recovers with the same tally', async () => {
        const fixture = await setup('browser', [VoteCondorcetResultsComponent]);
        voteService.getVoteResults.mockReturnValue(of(liveResults(2)));
        voteService.getVoteVoters.mockReturnValue(httpError(503));
        await nextPoll(fixture);

        expect(voteService.getVoteVoters).toHaveBeenCalledTimes(2);
        expect(condorcetQuestion(fixture).question().ballotPatterns).toEqual([{ key: 'choice-no\u0000choice-yes', count: 1, ranking: ['No', 'Yes'] }]);
        expect(testId(fixture, 'vote-condorcet-ballots-unavailable')).toBeNull();
        expect(testId(fixture, 'vote-condorcet-ballots-stale')?.textContent).toContain('Ballot rankings may be out of date');
        expect(testId(fixture, 'vote-condorcet-ballots-stale')?.getAttribute('role')).toBe('status');

        voteService.getVoteVoters.mockReturnValue(of([firstBallot, laterBallot('ballot-2')]));
        await nextPoll(fixture);
        expect(voteService.getVoteVoters).toHaveBeenCalledTimes(3);
        expect(condorcetQuestion(fixture).question().ballotPatterns).toHaveLength(2);
        expect(testId(fixture, 'vote-condorcet-ballots-stale')).toBeNull();
      });

      it('refreshes cancelling ballot revisions that preserve every aggregate rank count', async () => {
        const results = liveResults(3);
        const ids = ['a', 'b', 'c'];
        results.poll_results[0] = {
          ...results.poll_results[0],
          question: { ...results.poll_results[0].question, choices: ids.map((id) => ({ choice_id: id, choice_text: id.toUpperCase() })) },
          ranked_choice_votes: ids.map((id, index) => ({
            choice_id: id,
            rank_counts: [1, 2, 3].map((rank) => ({ rank, count: 1 })),
            condorcet_matrix: [{ choice_id: id, other_choice_id: ids[(index + 1) % 3], choice_id_wins: 2, other_choice_id_wins: 1, result: '' }],
          })),
        };
        voteService.getVoteResults.mockReturnValue(of(results));
        voteService.getVoteVoters.mockReturnValue(
          of([namedBallot('1', ['a', 'b', 'c']), namedBallot('2', ['b', 'c', 'a']), namedBallot('3', ['c', 'a', 'b'])])
        );
        const fixture = await setup('browser', [VoteCondorcetResultsComponent]);
        expect(
          condorcetQuestion(fixture)
            .question()
            .ballotPatterns?.map((pattern) => pattern.ranking.join(''))
        ).toEqual(['ABC', 'BCA', 'CAB']);

        // All rank counts and num_votes_cast are identical, but every ballot pattern and pairwise majority reverses.
        const revised = {
          ...results,
          poll_results: results.poll_results.map((pr) => ({
            ...pr,
            ranked_choice_votes: pr.ranked_choice_votes?.map((rcv) => ({
              ...rcv,
              condorcet_matrix: rcv.condorcet_matrix?.map((cell) => ({ ...cell, choice_id_wins: 1, other_choice_id_wins: 2 })),
            })),
          })),
        };
        voteService.getVoteResults.mockReturnValue(of(revised));
        voteService.getVoteVoters.mockReturnValue(
          of([namedBallot('1', ['a', 'c', 'b']), namedBallot('2', ['b', 'a', 'c']), namedBallot('3', ['c', 'b', 'a'])])
        );
        await nextPoll(fixture);
        expect(voteService.getVoteVoters).toHaveBeenCalledTimes(2);
        expect(
          condorcetQuestion(fixture)
            .question()
            .ballotPatterns?.map((pattern) => pattern.ranking.join(''))
        ).toEqual(['ACB', 'BAC', 'CBA']);
        expect(condorcetQuestion(fixture).question().pairwise[0].cells[1].value).toBe('1–2');
      });

      it('cancels ballot reads while hidden or away from Results and on destruction', async () => {
        const fixture = await setup('browser', [VoteCondorcetResultsComponent]);
        vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden');
        document.dispatchEvent(new Event('visibilitychange'));
        await nextPoll(fixture);
        expect(voteService.getVoteVoters).toHaveBeenCalledTimes(1);
        vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('visible');
        document.dispatchEvent(new Event('visibilitychange'));
        TestBed.tick();
        expect(voteService.getVoteVoters).toHaveBeenCalledTimes(2);

        queryParamMap.next(convertToParamMap({ tab: 'overview' }));
        TestBed.tick();
        await nextPoll(fixture);
        expect(voteService.getVoteVoters).toHaveBeenCalledTimes(2);
        queryParamMap.next(convertToParamMap({ tab: 'results' }));
        TestBed.tick();
        expect(voteService.getVoteVoters).toHaveBeenCalledTimes(3);
        fixture.destroy();
        await vi.advanceTimersByTimeAsync(VOTE_DETAIL_RESULTS_POLL_OPTIONS.intervalMs);
        expect(voteService.getVoteVoters).toHaveBeenCalledTimes(3);
      });

      it('does not overlap slow ballot reads and cancels an in-flight read on tab exit', async () => {
        const pending = new Subject<VoteVoter[]>();
        const cancelled = vi.fn();
        voteService.getVoteVoters.mockReturnValue(pending.pipe(finalize(cancelled)));
        const fixture = await setup('browser', [VoteCondorcetResultsComponent]);
        await nextPoll(fixture);
        await nextPoll(fixture);
        expect(voteService.getVoteVoters).toHaveBeenCalledTimes(1);
        queryParamMap.next(convertToParamMap({ tab: 'overview' }));
        TestBed.tick();
        expect(cancelled).toHaveBeenCalledTimes(1);
      });

      it('backs off transient failures and continues successful reads through the finalization window', async () => {
        voteService.fetchVote.mockReturnValue(of({ ...activeVote, status: PollStatus.ENDED }));
        voteService.getVoteVoters.mockReturnValue(httpError(503));
        const fixture = await setup('browser', [VoteCondorcetResultsComponent]);
        expect(voteService.getVoteVoters).toHaveBeenCalledTimes(1);
        await nextPoll(fixture);
        expect(voteService.getVoteVoters).toHaveBeenCalledTimes(2);
        await nextPoll(fixture);
        expect(voteService.getVoteVoters).toHaveBeenCalledTimes(2);
        voteService.getVoteVoters.mockReturnValue(of([firstBallot]));
        await nextPoll(fixture);
        expect(voteService.getVoteVoters).toHaveBeenCalledTimes(3);
        expect(condorcetQuestion(fixture).question().ballotPatterns).toHaveLength(1);
        await nextPoll(fixture);
        expect(voteService.getVoteVoters).toHaveBeenCalledTimes(4);
        expect(condorcetQuestion(fixture).ballotsConfirming()).toBe(true);
      });

      it.each([true, false])('uses the full final window for lagging indexed ballots (catches up: %s)', async (catchesUp) => {
        voteService.fetchVote.mockReturnValue(of({ ...activeVote, status: PollStatus.ENDED }));
        voteService.getVoteResults.mockReturnValue(of(liveResults(3)));
        const fixture = await setup('browser', [VoteCondorcetResultsComponent]);
        expect(testId(fixture, 'vote-condorcet-ballots-confirming')).not.toBeNull();
        if (catchesUp) voteService.getVoteVoters.mockReturnValue(of([firstBallot, laterBallot('ballot-2'), laterBallot('ballot-3')]));
        for (let attempt = 1; attempt < VOTE_DETAIL_RESULTS_FINALIZATION_MAX_ATTEMPTS; attempt++) await nextPoll(fixture);
        expect(voteService.getVoteVoters).toHaveBeenCalledTimes(VOTE_DETAIL_RESULTS_FINALIZATION_MAX_ATTEMPTS);
        expect(testId(fixture, 'vote-condorcet-ballots-confirming')).toBeNull();
        expect(condorcetQuestion(fixture).ballotsMismatch()).toBe(!catchesUp);
        expect(!!testId(fixture, 'vote-condorcet-ballots-mismatch')).toBe(!catchesUp);
        await nextPoll(fixture);
        expect(voteService.getVoteVoters).toHaveBeenCalledTimes(VOTE_DETAIL_RESULTS_FINALIZATION_MAX_ATTEMPTS);
      });

      it('keeps reading revised ballots at 100% participation while the vote is active', async () => {
        voteService.getVoteResults.mockReturnValue(of({ ...liveResults(1), num_recipients: 1 }));
        const fixture = await setup('browser', [VoteCondorcetResultsComponent]);
        expect(read(fixture, 'isVoteClosed')).toBe(true);
        expect(condorcetQuestion(fixture).ballotsConfirming()).toBe(false);
        voteService.getVoteVoters.mockReturnValue(of([laterBallot('ballot-1')]));
        await nextPoll(fixture);
        expect(voteService.getVoteVoters).toHaveBeenCalledTimes(2);
        expect(condorcetQuestion(fixture).question().ballotPatterns).toEqual([{ key: 'choice-yes\u0000choice-no', count: 1, ranking: ['Yes', 'No'] }]);
        await nextPoll(fixture);
        expect(voteService.getVoteVoters).toHaveBeenCalledTimes(3);
      });

      it('bounds finalized ballot retries across visibility wakes', async () => {
        voteService.fetchVote.mockReturnValue(of({ ...activeVote, status: PollStatus.ENDED }));
        voteService.getVoteVoters.mockReturnValue(httpError(503));
        const fixture = await setup('browser', [VoteCondorcetResultsComponent]);
        for (let attempt = 1; attempt < VOTE_DETAIL_RESULTS_FINALIZATION_MAX_ATTEMPTS; attempt++) {
          vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden');
          document.dispatchEvent(new Event('visibilitychange'));
          vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('visible');
          document.dispatchEvent(new Event('visibilitychange'));
          TestBed.tick();
        }
        expect(voteService.getVoteVoters).toHaveBeenCalledTimes(VOTE_DETAIL_RESULTS_FINALIZATION_MAX_ATTEMPTS);
        document.dispatchEvent(new Event('visibilitychange'));
        await vi.advanceTimersByTimeAsync(VOTE_DETAIL_RESULTS_POLL_OPTIONS.backoffMaxMs);
        expect(voteService.getVoteVoters).toHaveBeenCalledTimes(VOTE_DETAIL_RESULTS_FINALIZATION_MAX_ATTEMPTS);
        fixture.detectChanges();
        expect(testId(fixture, 'vote-condorcet-ballots-unavailable')).not.toBeNull();
      });

      it('stops retries on a permanent ballot-read access error', async () => {
        voteService.getVoteVoters.mockReturnValue(httpError(403));
        const fixture = await setup('browser', [VoteCondorcetResultsComponent]);
        await nextPoll(fixture);
        document.dispatchEvent(new Event('visibilitychange'));
        expect(voteService.getVoteVoters).toHaveBeenCalledTimes(1);
      });

      it('says the result is being finalized while an ended vote waits for its final read', async () => {
        const fixture = await setup('browser', [VoteCondorcetResultsComponent]);
        const finalRead = new Subject<VoteResultsResponse>();
        voteService.fetchVote.mockReturnValue(of({ ...activeVote, status: PollStatus.ENDED }));
        voteService.getVoteResults.mockReturnValue(finalRead);
        await nextPoll(fixture);

        expect(condorcetQuestion(fixture).isClosed()).toBe(false);
        expect(testId(fixture, 'vote-condorcet-finalizing')).not.toBeNull();
        expect(testId(fixture, 'vote-condorcet-in-progress')).toBeNull();
      });
    });
  });

  describe.each([true, false])('ranked Results question positions (manager: %s)', (manager) => {
    it.each([1, 2])('renders %i full question headings and keeps vote-level totals separate', async (questionCount) => {
      queryParamMap.next(convertToParamMap({ tab: 'results' }));
      projectService.getProjectStrict.mockReturnValue(of({ writer: manager } as Project));
      voteService.fetchVote.mockReturnValue(
        of(makeVote({ poll_type: PollType.INSTANT_RUNOFF_VOTE, status: PollStatus.ENDED, allow_abstain: true, pseudo_anonymity: false }))
      );
      voteService.getMyVoteResponse.mockReturnValue(of(makeResponse(IndexedVoteResponseStatus.RESPONDED)));
      const results = makeMethodResults();
      results.num_abstained = 1;
      results.poll_results = Array.from({ length: questionCount }, (_, index) => ({
        ...results.poll_results[0],
        question: { ...results.poll_results[0].question, question_id: `question-${index + 1}`, prompt: `Rank the synthetic proposals for group ${index + 1}` },
      }));
      voteService.getVoteResults.mockReturnValue(of(results));
      const fixture = await setup('browser', [VoteRankedQuestionResultsComponent, VoteParticipationCardComponent, VoteAbstainResultComponent]);
      await fixture.whenStable();

      const questions = fixture.debugElement.queryAll(By.directive(VoteRankedQuestionResultsComponent));
      expect(questions).toHaveLength(questionCount);
      questions.forEach((question, index) => {
        const prompt = results.poll_results[index].question.prompt;
        const heading = question.nativeElement.querySelector('h4') as HTMLElement;
        expect(heading.textContent?.replace(/\s+/g, ' ').trim()).toBe(`${questionCount > 1 ? `Q${index + 1}. ` : ''}${prompt}`);
        expect((question.componentInstance as VoteRankedQuestionResultsComponent).question().prompt).toBe(prompt);
        expect(question.nativeElement.querySelector('lfx-vote-abstain-result')).toBeNull();
        expect(question.nativeElement.querySelector('lfx-vote-participation-card')).toBeNull();
      });
      const abstain = testId(fixture, 'vote-detail-option-abstain')!;
      expect(fixture.debugElement.queryAll(By.directive(VoteAbstainResultComponent))).toHaveLength(1);
      expect(abstain.textContent).toContain('1');
      expect(questions.at(-1)!.nativeElement.compareDocumentPosition(abstain) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
      const participation = fixture.debugElement.queryAll(By.directive(VoteParticipationCardComponent));
      expect(participation).toHaveLength(manager ? 1 : 0);
      if (manager) {
        expect(participation[0].nativeElement.compareDocumentPosition(questions[0].nativeElement) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
      }
      expect(read(fixture, 'participationStats')).toMatchObject({ totalResponses: 3, abstainedVoters: 1 });
    });
  });

  describe('ranked outcome (lfx-self-serve-ops#2005)', () => {
    const squashed = (el: Element | null | undefined): string => el?.textContent?.replace(/\s+/g, ' ').trim() ?? '';

    /** A Condorcet result whose winner info lists only the winner, as upstream sends it; C beats A beats B, while A has the most first choices. */
    function condorcetResults(overrides: Partial<VoteResultsResponse> = {}): VoteResultsResponse {
      const ids = ['choice-a', 'choice-b', 'choice-c'];
      const strength = ['choice-c', 'choice-a', 'choice-b'];
      const firstChoices: Record<string, number> = { 'choice-a': 3, 'choice-b': 0, 'choice-c': 1 };
      return {
        ...makeResults(),
        poll_results: [
          {
            question: {
              question_id: 'question-1',
              prompt: 'Elect the synthetic chair',
              type: 'single_choice',
              choices: ids.map((id) => ({ choice_id: id, choice_text: `Candidate ${id.slice(-1).toUpperCase()}` })),
            },
            ranked_choice_votes: ids.map((id) => ({
              choice_id: id,
              rank_counts: [{ rank: 1, count: firstChoices[id] }],
              condorcet_matrix: ids
                .filter((other) => other !== id)
                .map((other) => {
                  const wins = strength.indexOf(id) < strength.indexOf(other) ? 3 : 1;
                  return { choice_id: id, other_choice_id: other, choice_id_wins: wins, other_choice_id_wins: 4 - wins, result: `${wins}(${4 - wins})` };
                }),
            })),
            ranked_choice_winner_info: { poll_choices: [{ choice_id: 'choice-c', choice_text: 'Candidate C' }], condorcet_irv_used_for_eliminations: false },
          },
        ],
        ...overrides,
      };
    }

    beforeEach(() => {
      projectService.getProjectStrict.mockReturnValue(of({ writer: true } as Project));
    });

    it('names every candidate and shows the winner banner and standings once the vote has ended', async () => {
      queryParamMap.next(convertToParamMap({ tab: 'results' }));
      voteService.fetchVote.mockReturnValue(of(makeVote({ poll_type: PollType.CONDORCET_IRV, status: PollStatus.ENDED })));
      voteService.getVoteResults.mockReturnValue(of(condorcetResults()));
      const fixture = await setup('browser', [VoteCondorcetResultsComponent]);
      await fixture.whenStable();

      expect(squashed(testId(fixture, 'vote-condorcet-outcome-heading'))).toBe('Candidate C won');
      expect(squashed(testId(fixture, 'vote-condorcet-outcome-message'))).toBe('Preferred over every other option in head-to-head comparisons.');
      // Angular drops inter-element whitespace, so standings rows compare with all whitespace removed.
      const compact = (value: string): string => value.replace(/\s+/g, '');
      expect(['choice-c', 'choice-a', 'choice-b'].map((id) => compact(squashed(testId(fixture, `vote-condorcet-standing-${id}`))))).toEqual(
        [
          '1st Candidate C Winner Won 2 out of 2 possible head-to-head matchups',
          '2nd Candidate A Won 1 out of 2 possible head-to-head matchups',
          '3rd Candidate B Won 0 out of 2 possible head-to-head matchups',
        ].map(compact)
      );
      expect(squashed(testId(fixture, 'vote-condorcet-rank-summary'))).toContain('Candidate A');
      expect(fixture.nativeElement.querySelector('lfx-vote-condorcet-results')?.textContent).not.toMatch(/choice-[abc]/);
    });

    it('names the winner on the Overview once the vote has ended (#6124)', async () => {
      voteService.fetchVote.mockReturnValue(of(makeVote({ poll_type: PollType.CONDORCET_IRV, status: PollStatus.ENDED })));
      voteService.getVoteResults.mockReturnValue(of(condorcetResults()));
      const fixture = await setup('browser', [VoteOverviewOutcomeComponent]);
      const outcome = testId(fixture, 'vote-detail-overview-outcome-question-1');

      expect(testId(fixture, 'vote-detail-overview-summary-question-1')).toBeNull();
      expect(squashed(outcome?.querySelector('[data-testid="vote-overview-outcome-label"]'))).toBe('Winner');
      expect(squashed(outcome?.querySelector('[data-testid="vote-overview-outcome-names"]'))).toBe('Candidate C');
      expect(squashed(outcome?.querySelector('[data-testid="vote-overview-outcome-explanation"]'))).toBe(
        'Preferred over every other option in head-to-head comparisons.'
      );
      expect(outcome?.querySelectorAll('li')).toHaveLength(2);
      expect(read<{ value: string; severity: string }>(fixture, 'resultsStatusTag')).toMatchObject({ value: 'Final results', severity: 'success' });
    });

    it('keeps the outcome hidden on an active vote, even at full participation', async () => {
      queryParamMap.next(convertToParamMap({ tab: 'results' }));
      voteService.fetchVote.mockReturnValue(of(makeVote({ poll_type: PollType.CONDORCET_IRV })));
      voteService.getVoteResults.mockReturnValue(of(condorcetResults({ num_recipients: 4, num_votes_cast: 4 })));
      const fixture = await setup('browser', [VoteCondorcetResultsComponent]);
      await fixture.whenStable();

      expect(read(fixture, 'isVoteClosed')).toBe(true);
      expect(testId(fixture, 'vote-condorcet-rank-summary')).not.toBeNull();
      expect(testId(fixture, 'vote-condorcet-outcome-message')).toBeNull();
      expect(testId(fixture, 'vote-condorcet-standings')).toBeNull();
      expect(read<{ text: string }[]>(fixture, 'overviewSummary')[0].text).toBe('Most first choices: Candidate A (3 voters)');
      expect(read<Map<string, VoteOverviewOutcome>>(fixture, 'overviewOutcomes').size).toBe(0);
    });

    describe('remote closure', () => {
      beforeEach(() => {
        vi.useFakeTimers({ toFake: ['Date', 'setInterval', 'clearInterval'] });
        vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('visible');
      });

      afterEach(() => {
        TestBed.resetTestingModule();
        vi.useRealTimers();
        vi.restoreAllMocks();
      });

      it('keeps the outcome hidden after the vote ends until its final results load', async () => {
        const pending = new Subject<VoteResultsResponse>();
        queryParamMap.next(convertToParamMap({ tab: 'results' }));
        voteService.fetchVote
          .mockReturnValueOnce(of(makeVote({ poll_type: PollType.CONDORCET_IRV })))
          .mockReturnValue(of(makeVote({ poll_type: PollType.CONDORCET_IRV, status: PollStatus.ENDED })));
        voteService.getVoteResults.mockReturnValueOnce(of(condorcetResults())).mockReturnValueOnce(pending);
        const fixture = await setup('browser', [VoteCondorcetResultsComponent]);

        await vi.advanceTimersByTimeAsync(VOTE_DETAIL_RESULTS_POLL_OPTIONS.intervalMs);
        TestBed.tick();
        fixture.detectChanges();
        expect(read(fixture, 'isEnded')).toBe(true);
        expect(read(fixture, 'isVoteClosed')).toBe(false);
        expect(read<{ value: string }>(fixture, 'resultsStatusTag').value).toBe('Totals pending');
        expect(testId(fixture, 'vote-condorcet-rank-summary')).not.toBeNull();
        expect(testId(fixture, 'vote-condorcet-outcome-message')).toBeNull();
        expect(testId(fixture, 'vote-condorcet-standings')).toBeNull();
        expect(read<{ text: string }[]>(fixture, 'overviewSummary')[0].text).toBe('Most first choices: Candidate A (3 voters)');
        expect(read<Map<string, VoteOverviewOutcome>>(fixture, 'overviewOutcomes').size).toBe(0);

        pending.next(condorcetResults());
        pending.complete();
        TestBed.tick();
        fixture.detectChanges();
        expect(read(fixture, 'isVoteClosed')).toBe(true);
        expect(squashed(testId(fixture, 'vote-condorcet-outcome-heading'))).toBe('Candidate C won');
        expect(squashed(testId(fixture, 'vote-condorcet-outcome-message'))).toBe('Preferred over every other option in head-to-head comparisons.');
        expect(read<Map<string, VoteOverviewOutcome>>(fixture, 'overviewOutcomes').get('question-1')).toMatchObject({ result: 'winner' });
      });
    });
  });

  describe('voter results', () => {
    it('never fetches results while the vote is open', async () => {
      voteService.getMyVoteResponse.mockReturnValue(of(makeResponse(IndexedVoteResponseStatus.RESPONDED)));
      const fixture = await setup();

      expect(voteService.getVoteResults).not.toHaveBeenCalled();
      expect(read(fixture, 'voterState')).toBe('submitted');
      expect(testId(fixture, 'vote-detail-voter-confirmation')).not.toBeNull();
    });

    it('fetches final results for a participant after close and says they voted', async () => {
      voteService.fetchVote.mockReturnValue(of(makeVote({ status: PollStatus.ENDED })));
      voteService.getMyVoteResponse.mockReturnValue(of(makeResponse(IndexedVoteResponseStatus.RESPONDED)));
      const fixture = await setup();

      expect(voteService.getVoteResults).toHaveBeenCalledWith('vote-1');
      expect(testId(fixture, 'vote-detail-overview-results')).not.toBeNull();
      expect(testId(fixture, 'vote-detail-you-voted')?.textContent?.trim()).toBe('Your vote is included in these results.');
    });

    it('fetches final results for a participant when the ended status arrives in another case', async () => {
      voteService.fetchVote.mockReturnValue(of(makeVote({ status: 'ENDED' as PollStatus })));
      voteService.getMyVoteResponse.mockReturnValue(of(makeResponse(IndexedVoteResponseStatus.RESPONDED)));
      const fixture = await setup();

      expect(read(fixture, 'voterState')).toBe('closed');
      expect(voteService.getVoteResults).toHaveBeenCalledWith('vote-1');
      expect(testId(fixture, 'vote-detail-overview-results')).not.toBeNull();
    });

    it('hides the "You voted" line on a pseudo-anonymous vote but still shows the totals', async () => {
      voteService.fetchVote.mockReturnValue(of(makeVote({ status: PollStatus.ENDED, pseudo_anonymity: true })));
      voteService.getMyVoteResponse.mockReturnValue(of(makeResponse(IndexedVoteResponseStatus.RESPONDED)));
      const fixture = await setup();

      expect(testId(fixture, 'vote-detail-overview-results')).not.toBeNull();
      expect(testId(fixture, 'vote-detail-you-voted')).toBeNull();
    });

    it('never fetches results for a viewer who was not invited', async () => {
      voteService.fetchVote.mockReturnValue(of(makeVote({ status: PollStatus.ENDED })));
      const fixture = await setup();

      expect(voteService.getVoteResults).not.toHaveBeenCalled();
      expect(testId(fixture, 'vote-detail-voter-not-participant')).not.toBeNull();
    });

    it('shows the participation error, not results, when my-response fails on a closed vote', async () => {
      voteService.fetchVote.mockReturnValue(of(makeVote({ status: PollStatus.ENDED })));
      voteService.getMyVoteResponse.mockReturnValue(httpError(500));
      const fixture = await setup();

      expect(voteService.getVoteResults).not.toHaveBeenCalled();
      expect(read(fixture, 'showsResults')).toBe(false);
      expect(testId(fixture, 'vote-detail-voter-my-response-error')).not.toBeNull();
      expect(testId(fixture, 'vote-detail-overview-results')).toBeNull();
    });

    it('shows the access-denied panel to a removed voter and never fetches results', async () => {
      voteService.fetchVote.mockReturnValue(of(makeVote({ status: PollStatus.ENDED })));
      voteService.getMyVoteResponse.mockReturnValue(of(makeResponse(IndexedVoteResponseStatus.RESPONDED, { voter_removed: true })));
      const fixture = await setup();

      expect(voteService.getVoteResults).not.toHaveBeenCalled();
      expect(read(fixture, 'voterState')).toBe('access_denied');
      expect(testId(fixture, 'vote-detail-voter-access-denied')).not.toBeNull();
    });

    it('shows the results error to a manager when the results fetch fails, never the empty state', async () => {
      projectService.getProjectStrict.mockReturnValue(of({ writer: true } as Project));
      voteService.getVoteResults.mockReturnValue(httpError(500));
      const fixture = await setup();

      expect(testId(fixture, 'vote-detail-results-error')?.textContent?.trim()).toBe("Couldn't load results. Try reloading this page.");
      expect(testId(fixture, 'vote-detail-results-empty')).toBeNull();
      // No results means no count — the Not voted card reads as a dash, never 0.
      expect(read<StatCardItem[]>(fixture, 'summaryCards')[2].value).toBe('—');
    });

    it('shows no not-responded callout on an open vote, before or after the results load (#4447)', async () => {
      projectService.getProjectStrict.mockReturnValue(of({ writer: true } as Project));
      const results = new Subject<VoteResultsResponse>();
      voteService.getVoteResults.mockReturnValue(results);
      const fixture = await setup();

      expect(read<StatCardItem[]>(fixture, 'summaryCards')[2].value).toBe('—');

      results.next(makeResults());
      TestBed.tick();
      expect(read<StatCardItem[]>(fixture, 'summaryCards')[2]).toMatchObject({ value: 1, label: 'Not voted yet' });
    });
  });

  describe('your ballot (#4331)', () => {
    const ballot: MyVoteBallot = { vote_response_uid: 'resp-1', vote_uid: 'vote-1', abstained: false, poll_answers: [], comment_responses: [] };

    it.each([
      ['a named', false],
      ['a pseudo-anonymous', true],
    ])('shows a submitted voter their own ballot on %s vote', async (_label, pseudoAnonymity) => {
      voteService.fetchVote.mockReturnValue(of(makeVote({ pseudo_anonymity: pseudoAnonymity })));
      voteService.getMyVoteResponse.mockReturnValue(of(makeResponse(IndexedVoteResponseStatus.RESPONDED)));
      voteService.getMyVoteBallot.mockReturnValue(of(ballot));
      const fixture = await setup();

      expect(voteService.getMyVoteBallot).toHaveBeenCalledWith('vote-1');
      expect(read(fixture, 'myBallot')).toEqual(ballot);
      expect(testId(fixture, 'vote-detail-my-ballot')).not.toBeNull();
      expect(testId(fixture, 'vote-detail-voter-confirmation')).not.toBeNull();
    });

    it.each(['success', 'error', 'missing'])('shows a loading placeholder until the ballot read settles with %s', async (outcome) => {
      const pending = new Subject<MyVoteBallot | null>();
      voteService.getMyVoteResponse.mockReturnValue(of(makeResponse(IndexedVoteResponseStatus.RESPONDED)));
      voteService.getMyVoteBallot.mockReturnValue(pending);
      const fixture = await setup();

      expect(testId(fixture, 'vote-detail-my-ballot-loading')).not.toBeNull();
      expect(testId(fixture, 'vote-detail-my-ballot')).toBeNull();
      expect(testId(fixture, 'vote-detail-my-ballot-error')).toBeNull();

      if (outcome === 'success') {
        pending.next(ballot);
        pending.complete();
      } else if (outcome === 'missing') {
        pending.next(null);
        pending.complete();
      } else {
        pending.error(new HttpErrorResponse({ status: 500 }));
      }
      TestBed.tick();
      fixture.detectChanges();

      expect(testId(fixture, 'vote-detail-my-ballot-loading')).toBeNull();
      expect(testId(fixture, outcome === 'success' ? 'vote-detail-my-ballot' : 'vote-detail-my-ballot-error')).not.toBeNull();
    });

    it('shows a ballot error without losing submission confirmation when the recorded ballot is missing', async () => {
      voteService.getMyVoteResponse.mockReturnValue(of(makeResponse(IndexedVoteResponseStatus.RESPONDED)));
      voteService.getMyVoteBallot.mockReturnValue(of(null));
      const fixture = await setup();

      expect(voteService.getMyVoteBallot).toHaveBeenCalledWith('vote-1');
      expect(testId(fixture, 'vote-detail-my-ballot-loading')).toBeNull();
      expect(testId(fixture, 'vote-detail-my-ballot')).toBeNull();
      expect(testId(fixture, 'vote-detail-my-ballot-error')?.textContent).toContain("Couldn't load your ballot.");
      expect(testId(fixture, 'vote-detail-voter-confirmation')).not.toBeNull();
    });

    it('clears ballot loading when navigation cancels a pending read', async () => {
      const pending = new Subject<MyVoteBallot | null>();
      voteService.getMyVoteResponse.mockReturnValue(of(makeResponse(IndexedVoteResponseStatus.RESPONDED)));
      voteService.getMyVoteBallot.mockReturnValue(pending);
      const fixture = await setup();

      expect(testId(fixture, 'vote-detail-my-ballot-loading')).not.toBeNull();
      voteService.fetchVote.mockReturnValue(of(makeVote({ uid: 'vote-2' })));
      voteService.getMyVoteResponse.mockReturnValue(of(makeResponse(IndexedVoteResponseStatus.AWAITING_RESPONSE, { vote_uid: 'vote-2' })));
      paramMap.next(convertToParamMap({ id: 'vote-2' }));
      TestBed.tick();
      fixture.detectChanges();

      expect(pending.observed).toBe(false);
      expect(testId(fixture, 'vote-detail-my-ballot-loading')).toBeNull();
      expect(testId(fixture, 'vote-detail-my-ballot')).toBeNull();
    });

    it('does not read a ballot for a voter who has not voted', async () => {
      voteService.getMyVoteResponse.mockReturnValue(of(makeResponse(IndexedVoteResponseStatus.AWAITING_RESPONSE)));
      const fixture = await setup();

      expect(voteService.getMyVoteBallot).not.toHaveBeenCalled();
      expect(testId(fixture, 'vote-detail-my-ballot')).toBeNull();
    });

    it('keeps the manager page focused on results without loading a personal ballot', async () => {
      projectService.getProjectStrict.mockReturnValue(of({ writer: true } as Project));
      voteService.getMyVoteResponse.mockReturnValue(of(makeResponse(IndexedVoteResponseStatus.RESPONDED)));
      const fixture = await setup();

      expect(read(fixture, 'audience')).toBe('creator');
      expect(voteService.getMyVoteBallot).not.toHaveBeenCalled();
      expect(testId(fixture, 'vote-detail-overview-results')).not.toBeNull();
      expect(testId(fixture, 'vote-detail-my-ballot')).toBeNull();
    });

    it('says the ballot could not load when the read fails', async () => {
      voteService.getMyVoteResponse.mockReturnValue(of(makeResponse(IndexedVoteResponseStatus.RESPONDED)));
      voteService.getMyVoteBallot.mockReturnValue(httpError(500));
      const fixture = await setup();

      expect(testId(fixture, 'vote-detail-my-ballot')).toBeNull();
      expect(testId(fixture, 'vote-detail-my-ballot-error')?.textContent).toContain("Couldn't load your ballot.");
    });
  });

  it.each([false, true])('never offers ballot-changing controls on the vote page (manager %s)', async (manager) => {
    projectService.getProjectStrict.mockReturnValue(of({ writer: manager } as Project));
    voteService.fetchVote.mockReturnValue(of(makeVote({ allow_vote_change: true })));
    voteService.getMyVoteResponse.mockReturnValue(of(makeResponse(IndexedVoteResponseStatus.RESPONDED)));
    const ballot: MyVoteBallot = {
      vote_response_uid: 'resp-1',
      vote_uid: 'vote-1',
      abstained: false,
      poll_answers: [],
      comment_responses: [],
      can_change_vote: true,
    };
    voteService.getMyVoteBallot.mockReturnValue(of(ballot));
    const fixture = await setup('browser', [VoteDetailHeaderComponent]);

    expect(fixture.debugElement.query(By.directive(VoteDetailHeaderComponent))).not.toBeNull();
    if (manager) {
      expect(testId(fixture, 'vote-detail-my-ballot')).toBeNull();
    } else {
      expect(testId(fixture, 'vote-detail-my-ballot')).not.toBeNull();
      expect(testId(fixture, 'vote-detail-my-ballot-error')).toBeNull();
    }
    // The drawer stays schema-stripped, so any [changeMode] binding lands in its properties and fails this test.
    const drawer = fixture.debugElement.query(By.css('lfx-vote-cast-drawer'));
    expect(drawer).not.toBeNull();
    expect(drawer.properties['changeMode']).toBeUndefined();
    expect(voteService.updateMyResponse).not.toHaveBeenCalled();
    // Static `label="…"` lands in attributes and bound `[label]` in properties; check both.
    const buttonLabels = [
      ...fixture.debugElement.queryAll(By.css('lfx-button')).map((button) => String(button.properties['label'] ?? button.attributes['label'] ?? '')),
      ...fixture.debugElement.queryAll(By.css('button')).map((button) => (button.nativeElement as HTMLElement).textContent ?? ''),
    ];
    expect(buttonLabels.filter((label) => /update/i.test(label))).toEqual([]);
    expect(read(fixture, 'castDrawerVisible')).toBe(false);
  });

  describe('participation card', () => {
    const participationCard = (fixture: ComponentFixture<VoteDetailComponent>): Element | null =>
      fixture.nativeElement.querySelector('lfx-vote-participation-card');

    beforeEach(() => {
      projectService.getProjectStrict.mockReturnValue(of({ writer: true } as Project));
      queryParamMap.next(convertToParamMap({ tab: 'results' }));
    });

    it('waits for the results before showing a manager the participation totals', async () => {
      const results = new Subject<VoteResultsResponse>();
      voteService.getVoteResults.mockReturnValue(results);
      const fixture = await setup();
      TestBed.tick();

      expect(testId(fixture, 'vote-detail-results-loading')).not.toBeNull();
      expect(participationCard(fixture)).toBeNull();

      results.next(makeResults());
      results.complete();
      TestBed.tick();
      expect(participationCard(fixture)).not.toBeNull();
    });

    it('never shows zero participation beside a results error', async () => {
      voteService.getVoteResults.mockReturnValue(httpError(500));
      const fixture = await setup();

      expect(testId(fixture, 'vote-detail-results-error')).not.toBeNull();
      expect(participationCard(fixture)).toBeNull();
    });
  });

  describe('draft vote', () => {
    it('never tells a manager a draft is closed', async () => {
      projectService.getProjectStrict.mockReturnValue(of({ writer: true } as Project));
      voteService.fetchVote.mockReturnValue(of(makeVote({ status: PollStatus.DISABLED })));
      const fixture = await setup();

      const notVotedCard = read<StatCardItem[]>(fixture, 'summaryCards')[2];
      expect(notVotedCard).toMatchObject({ label: 'Not voted yet', subLine: 'Voting not open yet' });
      expect(testId(fixture, 'vote-detail-overview-callout')).toBeNull();
      expect(read(fixture, 'resultsStatusTag')).toEqual({ value: 'Not open yet', severity: 'secondary' });
    });

    it('tags an open vote as in progress', async () => {
      projectService.getProjectStrict.mockReturnValue(of({ writer: true } as Project));
      voteService.fetchVote.mockReturnValue(of(makeVote({ status: PollStatus.ACTIVE })));
      const fixture = await setup();

      expect(read(fixture, 'resultsStatusTag')).toEqual({ value: 'Voting in progress', severity: 'success' });
    });

    it('keeps the closed copy for an ended vote', async () => {
      projectService.getProjectStrict.mockReturnValue(of({ writer: true } as Project));
      voteService.fetchVote.mockReturnValue(of(makeVote({ status: PollStatus.ENDED })));
      const fixture = await setup();

      expect(read<StatCardItem[]>(fixture, 'summaryCards')[2]).toMatchObject({ label: 'Did not vote', subLine: 'Voting is closed' });
      expect(testId(fixture, 'vote-detail-overview-callout')).toBeNull();
      expect(read(fixture, 'resultsStatusTag')).toEqual({ value: 'Final results', severity: 'success', icon: 'fa-light fa-circle-check' });
    });
  });

  describe('actions', () => {
    it('opens the cast drawer once on load for a voter awaiting a ballot', async () => {
      voteService.getMyVoteResponse.mockReturnValue(of(makeResponse(IndexedVoteResponseStatus.AWAITING_RESPONSE)));
      const fixture = await setup();

      expect(read(fixture, 'castDrawerVisible')).toBe(true);
      expect(read(fixture, 'canCastVote')).toBe(true);

      (fixture.componentInstance as unknown as { castDrawerVisible: { set(v: boolean): void } }).castDrawerVisible.set(false);
      TestBed.tick();
      expect(read(fixture, 'castDrawerVisible')).toBe(false);
      expect(testId(fixture, 'vote-detail-voter-locked')).not.toBeNull();
    });

    it('opens the cast drawer for a manager who is also awaiting a ballot, keeping the manager view', async () => {
      projectService.getProjectStrict.mockReturnValue(of({ writer: true } as Project));
      voteService.getMyVoteResponse.mockReturnValue(of(makeResponse(IndexedVoteResponseStatus.AWAITING_RESPONSE)));
      const fixture = await setup();

      expect(read(fixture, 'audience')).toBe('creator');
      expect(read(fixture, 'castDrawerVisible')).toBe(true);
    });

    it('does not open the cast drawer for a voter who already voted', async () => {
      voteService.getMyVoteResponse.mockReturnValue(of(makeResponse(IndexedVoteResponseStatus.RESPONDED)));
      const fixture = await setup();

      expect(read(fixture, 'castDrawerVisible')).toBe(false);
    });

    it('opens the reminder dialog with the vote', async () => {
      projectService.getProjectStrict.mockReturnValue(of({ writer: true } as Project));
      const fixture = await setup();

      fixture.debugElement.query(By.css('lfx-vote-detail-header')).triggerEventHandler('sendReminder');

      expect(dialogService.open).toHaveBeenCalledWith(VoteReminderDialogComponent, expect.objectContaining({ data: { vote: makeVote() } }));
    });

    it.each([false, true])('refreshes the voter list after a successful header reminder (pseudo-anonymous: %s)', async (pseudoAnonymity) => {
      projectService.getProjectStrict.mockReturnValue(of({ writer: true } as Project));
      voteService.fetchVote.mockReturnValue(of(makeVote({ pseudo_anonymity: pseudoAnonymity })));
      queryParamMap.next(convertToParamMap({ tab: 'voters' }));
      const closed = new Subject<unknown>();
      dialogService.open.mockReturnValue({ onClose: closed });
      const fixture = await setup('browser', [VoteVotersComponent]);
      expect(voteService.getVoteVoters).toHaveBeenCalledTimes(1);

      fixture.debugElement.query(By.css('lfx-vote-detail-header')).triggerEventHandler('sendReminder');
      closed.next(true);
      TestBed.tick();

      expect(voteService.getVoteVoters).toHaveBeenCalledTimes(2);
      expect(voteService.getVoteVoters).toHaveBeenLastCalledWith('vote-1');
      closed.next(true);
      TestBed.tick();
      expect(voteService.getVoteVoters).toHaveBeenCalledTimes(2);
    });

    it.each([false, undefined, 'true'])('does not refresh the voter list when the reminder closes with %s', async (result) => {
      projectService.getProjectStrict.mockReturnValue(of({ writer: true } as Project));
      queryParamMap.next(convertToParamMap({ tab: 'voters' }));
      const closed = new Subject<unknown>();
      dialogService.open.mockReturnValue({ onClose: closed });
      const fixture = await setup('browser', [VoteVotersComponent]);

      call(fixture, 'onSendReminder');
      closed.next(result);
      TestBed.tick();

      expect(voteService.getVoteVoters).toHaveBeenCalledTimes(1);
      closed.next(true);
      TestBed.tick();
      expect(voteService.getVoteVoters).toHaveBeenCalledTimes(1);
    });

    it('ignores a reminder completion after navigating to a different vote', async () => {
      projectService.getProjectStrict.mockReturnValue(of({ writer: true } as Project));
      voteService.fetchVote.mockImplementation((uid: string) => of(makeVote({ uid })));
      queryParamMap.next(convertToParamMap({ tab: 'voters' }));
      const closed = new Subject<unknown>();
      dialogService.open.mockReturnValue({ onClose: closed });
      const fixture = await setup('browser', [VoteVotersComponent]);

      call(fixture, 'onSendReminder');
      paramMap.next(convertToParamMap({ id: 'vote-2' }));
      TestBed.tick();
      expect(voteService.getVoteVoters).toHaveBeenLastCalledWith('vote-2');
      const requestCount = voteService.getVoteVoters.mock.calls.length;
      closed.next(true);
      TestBed.tick();

      expect(voteService.getVoteVoters).toHaveBeenCalledTimes(requestCount);
    });

    it('unsubscribes from reminder completion when the page is destroyed', async () => {
      projectService.getProjectStrict.mockReturnValue(of({ writer: true } as Project));
      const closed = new Subject<unknown>();
      dialogService.open.mockReturnValue({ onClose: closed });
      const fixture = await setup();

      call(fixture, 'onSendReminder');
      expect(closed.observed).toBe(true);
      fixture.destroy();

      expect(closed.observed).toBe(false);
    });

    it('reloads my response and results after a ballot is submitted', async () => {
      projectService.getProjectStrict.mockReturnValue(of({ writer: true } as Project));
      const fixture = await setup();

      call(fixture, 'onVoteSubmitted', 'vote-1');
      TestBed.tick();

      expect(voteService.getMyVoteResponse).toHaveBeenCalledTimes(2);
      expect(voteService.getVoteResults).toHaveBeenCalledTimes(2);
      expect(voteService.fetchVote).toHaveBeenLastCalledWith('vote-1', { skipCache: true });
      expect(read<VoteDetailState>(fixture, 'state').vote).not.toBeNull();
    });
  });

  describe('manager actions: Present, Copy slide and Send ballots (#4441, #4363)', () => {
    it.each([
      [PollStatus.ACTIVE, true, true, true],
      [PollStatus.ENDED, true, true, false],
      [PollStatus.DISABLED, true, false, false],
      [PollStatus.ACTIVE, false, false, false],
    ])('for a %s vote, manager=%s: canPresent=%s, canSendBallots=%s', async (status, manager, canPresent, canSendBallots) => {
      projectService.getProjectStrict.mockReturnValue(of({ writer: manager } as Project));
      voteService.fetchVote.mockReturnValue(of(makeVote({ status })));
      const fixture = await setup();

      expect(read(fixture, 'canPresent')).toBe(canPresent);
      expect(read(fixture, 'canSendBallots')).toBe(canSendBallots);
      const header = fixture.debugElement.query(By.css('lfx-vote-detail-header'));
      expect(header.properties['canPresent']).toBe(canPresent);
      expect(header.properties['canSendBallots']).toBe(canSendBallots);
    });

    it('renders the off-screen slide artboard only for a manager who can present', async () => {
      projectService.getProjectStrict.mockReturnValue(of({ writer: true } as Project));
      const manager = await setup();
      expect(manager.nativeElement.querySelector('lfx-share-slide')).not.toBeNull();
      TestBed.resetTestingModule();

      projectService.getProjectStrict.mockReturnValue(of({ writer: false } as Project));
      const voter = await setup();
      expect(voter.nativeElement.querySelector('lfx-share-slide')).toBeNull();
    });

    it('opens the presenter for this vote in a new tab, without an opener', async () => {
      projectService.getProjectStrict.mockReturnValue(of({ writer: true } as Project));
      const open = vi.spyOn(window, 'open').mockReturnValue(null);
      try {
        const fixture = await setup();
        call(fixture, 'onPresent');

        expect(open).toHaveBeenCalledWith('/votes/vote-1/present', '_blank', 'noopener,noreferrer');
      } finally {
        open.mockRestore();
      }
    });

    it('reports a failed slide export as a toast and frees the button', async () => {
      projectService.getProjectStrict.mockReturnValue(of({ writer: true } as Project));
      const fixture = await setup();

      // The off-screen artboard is stubbed here (no real lfx-share-slide), so the QR never reports ready.
      await (fixture.componentInstance as unknown as { onCopySlide: () => Promise<void> }).onCopySlide();

      expect(messageService.add).toHaveBeenCalledWith(voteSlideToast('failed'));
      expect(read(fixture, 'slideBusy')).toBe(false);
    });
  });

  describe('summary card actions (#4447)', () => {
    const clickCard = (fixture: ComponentFixture<VoteDetailComponent>, action: string): void =>
      fixture.debugElement.query(By.css('[data-testid="vote-detail-summary"]')).triggerEventHandler('actionClick', action);
    const cardActions = (fixture: ComponentFixture<VoteDetailComponent>): (string | undefined)[] =>
      read<StatCardItem[]>(fixture, 'summaryCards').map((card) => card.action);

    beforeEach(() => {
      projectService.getProjectStrict.mockReturnValue(of({ writer: true } as Project));
    });

    it('merges responses and participation into one Responded card, noting abstentions', async () => {
      voteService.getVoteResults.mockReturnValue(of({ ...makeResults(), num_abstained: 1 }));
      const fixture = await setup();

      expect(read<StatCardItem[]>(fixture, 'summaryCards').map((card) => card.label)).toEqual(['Responded', 'Comments', 'Not voted yet']);
      expect(read<StatCardItem[]>(fixture, 'summaryCards')[0]).toMatchObject({ value: '3 / 4', subLine: '75% participation · 1 abstention' });
      expect(testId(fixture, 'vote-detail-summary')).toHaveProperty('columns', 3);
    });

    const notVotedCard = (fixture: ComponentFixture<VoteDetailComponent>): StatCardItem => read<StatCardItem[]>(fixture, 'summaryCards')[2];

    it('keeps Responded and Comments clickable and offers only View voters on the Not voted card', async () => {
      const fixture = await setup();

      expect(cardActions(fixture)).toEqual(['responses', 'comments', undefined]);
      expect(notVotedCard(fixture).ctas).toEqual([{ label: 'View voters', action: 'responses', text: true }]);
    });

    it('uses the darker caption class on every tile', async () => {
      const fixture = await setup();

      expect(read<StatCardItem[]>(fixture, 'summaryCards').map((card) => card.subLineClass)).toEqual(['text-gray-600', 'text-gray-600', 'text-gray-600']);
    });

    it('states what the Comments figure counts', async () => {
      const fixture = await setup();

      expect(read<StatCardItem[]>(fixture, 'summaryCards')[1].subLine).toBe('Written comments left by voters');
    });

    it('shows a participation bar that separates abstentions', async () => {
      voteService.getVoteResults.mockReturnValue(of({ ...makeResults(), num_abstained: 1 }));
      const fixture = await setup();

      expect(read<StatCardItem[]>(fixture, 'summaryCards')[0].progress).toEqual({
        segments: [
          { percentage: 50, className: 'bg-blue-600' },
          { percentage: 25, className: 'bg-gray-800' },
        ],
        ariaLabel: '2 voted, 1 abstained, 1 not voted yet of 4 eligible voters',
      });
    });

    it.each([
      { recipients: 5, responses: 2, abstained: 7, widths: ['0%', '40%'], label: '0 voted, 2 abstained, 3 not voted yet of 5 eligible voters' },
      { recipients: 5, responses: 8, abstained: 2, widths: ['60%', '40%'], label: '3 voted, 2 abstained, 0 not voted yet of 5 eligible voters' },
      { recipients: 0, responses: 3, abstained: 7, widths: ['0%', '0%'], label: '0 voted, 0 abstained, 0 not voted yet of 0 eligible voters' },
      { recipients: 5, responses: -2, abstained: 1, widths: ['0%', '0%'], label: '0 voted, 0 abstained, 5 not voted yet of 5 eligible voters' },
      { recipients: 5, responses: 2, abstained: -1, widths: ['40%', '0%'], label: '2 voted, 0 abstained, 3 not voted yet of 5 eligible voters' },
    ])(
      'keeps the progress label consistent with bounded counts ($recipients eligible, $responses responses, $abstained abstained)',
      async ({ recipients, responses, abstained, widths, label }) => {
        voteService.getVoteResults.mockReturnValue(of({ ...makeResults(), num_recipients: recipients, num_votes_cast: responses, num_abstained: abstained }));
        const fixture = await setup('browser', [StatCardGridComponent]);
        const bar = fixture.nativeElement.querySelector('[data-testid="vote-detail-summary"] [role="img"]') as HTMLElement;

        expect(bar.getAttribute('aria-label')).toBe(label);
        expect(Array.from(bar.children, (segment) => (segment as HTMLElement).style.width)).toEqual(widths);
      }
    );

    it.each([
      { recipients: 5, responses: 8, percentage: '100%', label: '5 of 5 eligible voters responded; abstention totals are withheld' },
      { recipients: 0, responses: 3, percentage: '0%', label: '0 of 0 eligible voters responded; abstention totals are withheld' },
    ])(
      'bounds held-results labels without revealing abstentions ($recipients eligible, $responses responses)',
      async ({ recipients, responses, percentage, label }) => {
        voteService.fetchVote.mockReturnValue(of(makeVote({ pseudo_anonymity: true })));
        voteService.getVoteResults.mockReturnValue(
          of({ ...makeResults(), num_recipients: recipients, num_votes_cast: responses, num_abstained: 7, results_held: true })
        );
        const fixture = await setup('browser', [StatCardGridComponent]);
        const bar = fixture.nativeElement.querySelector('[data-testid="vote-detail-summary"] [role="img"]') as HTMLElement;

        expect(bar.getAttribute('aria-label')).toBe(label);
        expect(bar.children).toHaveLength(1);
        expect((bar.firstElementChild as HTMLElement).style.width).toBe(percentage);
      }
    );

    it('keeps View voters but offers no reminder once everyone has voted', async () => {
      voteService.getVoteResults.mockReturnValue(of({ ...makeResults(), num_votes_cast: 4 }));
      const fixture = await setup('browser', [StatCardGridComponent]);

      expect(notVotedCard(fixture)).toMatchObject({ value: 0, subLine: 'Everyone has voted' });
      expect(notVotedCard(fixture).ctas).toEqual([{ label: 'View voters', action: 'responses', text: true }]);
      expect(fixture.nativeElement.querySelector('[data-testid="stat-card-cta-not-voted"]')).toBeNull();

      fixture.nativeElement.querySelector('[data-testid="stat-card-cta-responses"] button').click();

      expect(router.navigate).toHaveBeenLastCalledWith(
        [],
        expect.objectContaining({ queryParams: { tab: 'voters', voters_choice: null, voters_ballot: null } })
      );
      expect(dialogService.open).not.toHaveBeenCalled();
    });

    it('distinguishes no eligible voters from everyone having voted', async () => {
      voteService.fetchVote.mockReturnValue(of(makeVote({ total_voting_request_invitations: 0 })));
      voteService.getVoteResults.mockReturnValue(of({ ...makeResults(), num_recipients: 0, num_votes_cast: 0 }));
      const fixture = await setup('browser', [StatCardGridComponent]);

      expect(notVotedCard(fixture)).toMatchObject({ value: 0, subLine: 'No eligible voters' });
      expect(notVotedCard(fixture).ctas).toEqual([{ label: 'View voters', action: 'responses', text: true }]);
      expect(fixture.nativeElement.querySelector('[data-testid="vote-detail-summary"]').textContent).toContain('No eligible voters');
      expect(fixture.nativeElement.querySelector('[data-testid="stat-card-cta-not-voted"]')).toBeNull();

      fixture.nativeElement.querySelector('[data-testid="stat-card-cta-responses"] button').click();

      expect(router.navigate).toHaveBeenLastCalledWith(
        [],
        expect.objectContaining({ queryParams: { tab: 'voters', voters_choice: null, voters_ballot: null } })
      );
      expect(dialogService.open).not.toHaveBeenCalled();
    });

    it('shows no Not voted buttons on a draft vote', async () => {
      voteService.fetchVote.mockReturnValue(of(makeVote({ status: PollStatus.DISABLED })));
      const fixture = await setup();

      expect(notVotedCard(fixture).ctas).toBeUndefined();
    });

    it('keeps the Not voted card non-clickable without a reminder shortcut', async () => {
      const fixture = await setup('browser', [StatCardGridComponent]);
      const card = testId(fixture, 'stat-card-Not voted yet')!;

      expect(card.tagName).toBe('DIV');
      expect(card.textContent).toContain('1');
      expect(card.textContent).toContain('Eligible for a reminder');
      expect(card.textContent).not.toContain('Send reminder');
      expect(testId(fixture, 'stat-card-cta-not-voted')).toBeNull();

      card.click();
      clickCard(fixture, 'not-voted');

      expect(dialogService.open).not.toHaveBeenCalled();
    });

    it.each([
      ['comments', 'comments'],
      ['responses', 'voters'],
    ])('opens the matching tab from the %s card', async (action, tab) => {
      const fixture = await setup();

      clickCard(fixture, action);

      expect(router.navigate).toHaveBeenLastCalledWith([], expect.objectContaining({ queryParams: { tab, voters_choice: null, voters_ballot: null } }));
      expect(dialogService.open).not.toHaveBeenCalled();
    });

    it('opens the Voters tab from the View voters button', async () => {
      const fixture = await setup('browser', [StatCardGridComponent]);

      fixture.nativeElement.querySelector('[data-testid="stat-card-cta-responses"] button').click();

      expect(router.navigate).toHaveBeenLastCalledWith(
        [],
        expect.objectContaining({ queryParams: { tab: 'voters', voters_choice: null, voters_ballot: null } })
      );
      expect(dialogService.open).not.toHaveBeenCalled();
    });

    it('offers only View voters on the Not voted card once the vote has ended', async () => {
      voteService.fetchVote.mockReturnValue(of(makeVote({ status: PollStatus.ENDED })));
      const fixture = await setup();

      expect(cardActions(fixture)).toEqual(['responses', 'comments', undefined]);
      expect(notVotedCard(fixture).ctas).toEqual([{ label: 'View voters', action: 'responses', text: true }]);
    });

    it('keeps Comments display-only while totals are held or when the vote has no prompts', async () => {
      voteService.getVoteResults.mockReturnValue(of({ ...makeResults(), results_held: true }));
      voteService.fetchVote.mockReturnValue(of(makeVote({ pseudo_anonymity: true })));
      const held = await setup();
      expect(cardActions(held)[1]).toBeUndefined();

      TestBed.resetTestingModule();
      voteService.getVoteResults.mockReturnValue(of(makeResults()));
      voteService.fetchVote.mockReturnValue(of(makeVote({ poll_comment_prompts: [] })));
      const noPrompts = await setup();
      expect(cardActions(noPrompts)[1]).toBeUndefined();
    });

    it.each(['initial load', 'ballot refresh'] as const)('disables the real summary buttons after a results error on %s', async (phase) => {
      const failedResults = new Subject<VoteResultsResponse>();
      if (phase === 'initial load') {
        voteService.getVoteResults.mockReturnValue(failedResults);
      } else {
        voteService.getVoteResults.mockReturnValueOnce(of(makeResults())).mockReturnValueOnce(failedResults);
      }
      const fixture = await setup('browser', [StatCardGridComponent]);
      const buttons = (): HTMLButtonElement[] =>
        Array.from<HTMLButtonElement>(fixture.nativeElement.querySelectorAll('[data-testid="vote-detail-summary"] button'));

      expect(buttons()).toHaveLength(3);
      expect(buttons().every((button) => button.disabled)).toBe(phase === 'initial load');
      if (phase === 'ballot refresh') {
        call(fixture, 'onVoteSubmitted', 'vote-1');
        TestBed.tick();
      }

      failedResults.error(new HttpErrorResponse({ status: 503 }));
      TestBed.tick();
      fixture.detectChanges();

      expect(read(fixture, 'voteResultsError')).toBe(true);
      expect(read(fixture, 'loadingVoteResults')).toBe(false);
      expect(buttons()).toHaveLength(3);
      expect(buttons().every((button) => button.disabled)).toBe(true);
      router.navigate.mockClear();
      dialogService.open.mockClear();
      for (const button of buttons()) button.click();
      expect(router.navigate).not.toHaveBeenCalled();
      expect(dialogService.open).not.toHaveBeenCalled();
    });

    it('ignores card clicks while the results load, and unknown actions', async () => {
      const results = new Subject<VoteResultsResponse>();
      voteService.getVoteResults.mockReturnValue(results);
      const fixture = await setup();
      router.navigate.mockClear();

      clickCard(fixture, 'not-voted');
      clickCard(fixture, 'responses');
      expect(dialogService.open).not.toHaveBeenCalled();
      expect(router.navigate).not.toHaveBeenCalled();

      results.next(makeResults());
      TestBed.tick();
      clickCard(fixture, 'closing-soon');
      expect(dialogService.open).not.toHaveBeenCalled();
      expect(router.navigate).not.toHaveBeenCalled();
    });
  });

  describe('ballot refresh', () => {
    it.each([
      { tab: 'overview', region: 'vote-detail-overview-comment' },
      { tab: 'results', region: 'vote-detail-results' },
      { tab: 'comments', region: 'vote-detail-comments' },
    ])('keeps same-vote results visible on $tab during a ballot refresh', async ({ tab, region }) => {
      const refreshed = new Subject<VoteResultsResponse>();
      const previousResults: VoteResultsResponse = {
        ...makeMethodResults(),
        comment_results: [
          {
            prompt: { prompt_id: 'prompt-1', prompt: 'Any concerns?' },
            responses: [{ vote_id: 'response-1', comment_text: 'Synthetic ballot comment', vote_creation_time: '2026-10-20T12:00:00Z', abstained: false }],
          },
        ],
      };
      projectService.getProjectStrict.mockReturnValue(of({ writer: true } as Project));
      voteService.getMyVoteResponse.mockReturnValue(of(makeResponse(IndexedVoteResponseStatus.AWAITING_RESPONSE)));
      voteService.getVoteResults.mockReturnValueOnce(of(previousResults)).mockReturnValueOnce(refreshed);
      queryParamMap.next(convertToParamMap({ tab }));
      const fixture = await setup();
      expect(testId(fixture, region)).not.toBeNull();

      call(fixture, 'onVoteSubmitted', 'vote-1');
      TestBed.tick();

      expect(voteService.getVoteResults).toHaveBeenCalledTimes(2);
      expect(read(fixture, 'voteResults')).toEqual(previousResults);
      expect(read(fixture, 'loadingVoteResults')).toBe(false);
      expect(read(fixture, 'hasLoadedResults')).toBe(true);
      expect(read<StatCardItem[]>(fixture, 'summaryCards').map((card) => card.value)).toEqual(['3 / 4', 1, 1]);
      expect(testId(fixture, 'vote-detail-summary')).toHaveProperty('loading', false);
      expect(testId(fixture, 'vote-detail-results-loading')).toBeNull();
      expect(testId(fixture, 'vote-detail-comments-loading')).toBeNull();
      expect(testId(fixture, region)).not.toBeNull();

      const updatedResults = { ...previousResults, num_votes_cast: 4 };
      refreshed.next(updatedResults);
      refreshed.complete();
      TestBed.tick();

      expect(read(fixture, 'voteResults')).toEqual(updatedResults);
      expect(read<StatCardItem[]>(fixture, 'summaryCards').map((card) => card.value)).toEqual(['4 / 4', 1, 0]);
      expect(testId(fixture, region)).not.toBeNull();
    });

    it('clears retained same-vote results and shows the error when a ballot refresh fails', async () => {
      const refreshed = new Subject<VoteResultsResponse>();
      projectService.getProjectStrict.mockReturnValue(of({ writer: true } as Project));
      voteService.getVoteResults.mockReturnValueOnce(of(makeResults())).mockReturnValueOnce(refreshed);
      const fixture = await setup();

      call(fixture, 'onVoteSubmitted', 'vote-1');
      TestBed.tick();
      expect(read(fixture, 'voteResults')).toEqual(makeResults());

      refreshed.error(new HttpErrorResponse({ status: 503 }));
      TestBed.tick();

      expect(read(fixture, 'voteResults')).toBeNull();
      expect(read(fixture, 'loadingVoteResults')).toBe(false);
      expect(testId(fixture, 'vote-detail-results-error')).not.toBeNull();
      expect(read<StatCardItem[]>(fixture, 'summaryCards').every((card) => card.value === '—')).toBe(true);
    });

    it('keeps the body in place while my response reloads after a ballot, then shows the confirmation', async () => {
      const refreshed = new Subject<MyVoteResponse>();
      voteService.getMyVoteResponse.mockReturnValueOnce(of(makeResponse(IndexedVoteResponseStatus.AWAITING_RESPONSE))).mockReturnValueOnce(refreshed);
      const fixture = await setup();
      expect(testId(fixture, 'vote-detail-voter-not-voted')).not.toBeNull();

      call(fixture, 'onVoteSubmitted', 'vote-1');
      TestBed.tick();
      expect(read(fixture, 'myResponseLoading')).toBe(true);
      expect(testId(fixture, 'vote-detail-access-loading')).toBeNull();
      expect(testId(fixture, 'vote-detail-voter-locked')).not.toBeNull();
      // The old row still says awaiting, but the ballot went in: no "haven't responded" and no second Cast vote.
      expect(testId(fixture, 'vote-detail-voter-confirmation')).not.toBeNull();
      expect(testId(fixture, 'vote-detail-voter-not-voted')).toBeNull();
      expect(read(fixture, 'canCastVote')).toBe(false);

      refreshed.next(makeResponse(IndexedVoteResponseStatus.RESPONDED));
      refreshed.complete();
      TestBed.tick();
      expect(testId(fixture, 'vote-detail-voter-confirmation')).not.toBeNull();
    });

    it('keeps the ballot submitted when the refreshed response still lags behind', async () => {
      voteService.getMyVoteResponse.mockReturnValue(of(makeResponse(IndexedVoteResponseStatus.AWAITING_RESPONSE)));
      const fixture = await setup();
      expect(read(fixture, 'canCastVote')).toBe(true);

      call(fixture, 'onVoteSubmitted', 'vote-1');
      TestBed.tick();

      expect(read(fixture, 'myResponseLoading')).toBe(false);
      expect(testId(fixture, 'vote-detail-voter-confirmation')).not.toBeNull();
      expect(read(fixture, 'canCastVote')).toBe(false);
    });

    it('keeps the page when the post-ballot refresh fails, instead of the retry card', async () => {
      const logError = vi.spyOn(console, 'error').mockImplementation(() => undefined);
      voteService.fetchVote.mockReturnValueOnce(of(makeVote())).mockReturnValueOnce(httpError(503));
      try {
        const fixture = await setup();

        call(fixture, 'onVoteSubmitted', 'vote-1');
        TestBed.tick();

        expect(voteService.fetchVote).toHaveBeenCalledTimes(2);
        expect(logError).toHaveBeenCalled();
        expect(read<VoteDetailState>(fixture, 'state')).toEqual({ loading: false, notFound: false, error: false, vote: makeVote() });
        expect(testId(fixture, 'vote-detail-error')).toBeNull();
        expect(testId(fixture, 'vote-detail-page')).not.toBeNull();
      } finally {
        logError.mockRestore();
      }
    });

    it("never shows the previous vote's response while a cached next vote's response is loading", async () => {
      const nextResponse = new Subject<MyVoteResponse>();
      // A cached vote replays synchronously, so the page never passes through an empty vote between the two.
      voteService.fetchVote.mockImplementation((id: string) => of(makeVote({ uid: id })));
      voteService.getMyVoteResponse.mockReturnValueOnce(of(makeResponse(IndexedVoteResponseStatus.RESPONDED))).mockReturnValueOnce(nextResponse);
      const fixture = await setup();
      expect(testId(fixture, 'vote-detail-voter-confirmation')).not.toBeNull();

      paramMap.next(convertToParamMap({ id: 'vote-2' }));
      TestBed.tick();
      expect(read(fixture, 'myResponseLoading')).toBe(true);
      expect(testId(fixture, 'vote-detail-access-loading')).not.toBeNull();
      expect(testId(fixture, 'vote-detail-voter-confirmation')).toBeNull();

      nextResponse.next(makeResponse(IndexedVoteResponseStatus.AWAITING_RESPONSE, { vote_uid: 'vote-2' }));
      nextResponse.complete();
      TestBed.tick();
      expect(testId(fixture, 'vote-detail-access-loading')).toBeNull();
      expect(testId(fixture, 'vote-detail-voter-not-voted')).not.toBeNull();
    });
  });

  describe('cached vote transitions', () => {
    it('waits for a fresh response when returning to a vote through a not-found route', async () => {
      const returningResponse = new Subject<MyVoteResponse>();
      voteService.fetchVote.mockImplementation((id: string) => (id === 'vote-1' ? of(makeVote({ status: PollStatus.ENDED })) : httpError(404)));
      voteService.getMyVoteResponse.mockReturnValueOnce(of(makeResponse(IndexedVoteResponseStatus.RESPONDED))).mockReturnValueOnce(returningResponse);
      const fixture = await setup();
      expect(read(fixture, 'accessLoading')).toBe(false);
      expect(voteService.getVoteResults).toHaveBeenCalledTimes(1);

      paramMap.next(convertToParamMap({ id: 'vote-missing' }));
      TestBed.tick();
      expect(fixture.nativeElement.querySelector('lfx-not-found')).not.toBeNull();
      expect(read(fixture, 'myResponse')).toBeNull();

      paramMap.next(convertToParamMap({ id: 'vote-1' }));
      TestBed.tick();
      expect(read(fixture, 'myResponseLoading')).toBe(true);
      expect(read(fixture, 'accessLoading')).toBe(true);
      expect(testId(fixture, 'vote-detail-access-loading')).not.toBeNull();
      expect(testId(fixture, 'vote-detail-results-empty')).toBeNull();
      expect(testId(fixture, 'vote-detail-voter-not-participant')).toBeNull();
      expect(voteService.getVoteResults).toHaveBeenCalledTimes(1);

      returningResponse.next(makeResponse(IndexedVoteResponseStatus.RESPONDED));
      returningResponse.complete();
      TestBed.tick();
      expect(read(fixture, 'accessLoading')).toBe(false);
      expect(testId(fixture, 'vote-detail-access-loading')).toBeNull();
      expect(voteService.getVoteResults).toHaveBeenCalledTimes(2);
    });

    it.each([
      { previous: 'success', tab: 'results' },
      { previous: 'error', tab: 'results' },
      { previous: 'success', tab: 'comments' },
      { previous: 'error', tab: 'comments' },
    ])('shows loading, not the previous $previous state, before the next $tab request starts', async ({ previous, tab }) => {
      let inspectAccess = (): void => undefined;
      projectService.getProjectStrict.mockImplementation(
        () =>
          new Observable<Project>((subscriber) => {
            subscriber.next({ writer: true } as Project);
            inspectAccess();
            subscriber.complete();
          })
      );
      voteService.fetchVote.mockImplementation((id: string) => of(makeVote({ uid: id })));
      const nextResults = new Subject<VoteResultsResponse>();
      voteService.getVoteResults.mockImplementation((id: string) => {
        if (id === 'vote-2') return nextResults;
        return previous === 'error' ? httpError(503) : of(makeResults());
      });
      queryParamMap.next(convertToParamMap({ tab }));
      const fixture = await setup();
      expect(read(fixture, 'voteResultsError')).toBe(previous === 'error');

      const snapshots: { accessLoading: boolean; loading: boolean; error: boolean; results: VoteResultsResponse | null }[] = [];
      inspectAccess = () => {
        snapshots.push({
          accessLoading: read(fixture, 'accessLoading'),
          loading: read(fixture, 'loadingVoteResults'),
          error: read(fixture, 'voteResultsError'),
          results: read(fixture, 'voteResults'),
        });
      };
      paramMap.next(convertToParamMap({ id: 'vote-2' }));
      TestBed.tick();

      // The new access result has landed, but the dependent results effect has not run yet.
      expect(snapshots).toEqual([{ accessLoading: false, loading: true, error: false, results: null }]);
      expect(testId(fixture, `vote-detail-${tab}-loading`)).not.toBeNull();
      expect(testId(fixture, `vote-detail-${tab}-error`)).toBeNull();
      expect(testId(fixture, 'vote-detail-results-empty')).toBeNull();

      nextResults.next(makeResults());
      nextResults.complete();
      TestBed.tick();
      expect(read(fixture, 'loadingVoteResults')).toBe(false);
      expect(read(fixture, 'voteResultsError')).toBe(false);
      expect(read(fixture, 'voteResults')).toEqual(makeResults());
    });

    it.each([
      { label: 'manager with a response', writer: true, response: makeResponse(IndexedVoteResponseStatus.RESPONDED) },
      { label: 'manager without a response', writer: true, response: null },
      { label: 'voter with a response', writer: false, response: makeResponse(IndexedVoteResponseStatus.RESPONDED) },
    ])('hides retained state before dependent effects settle for a $label', async ({ writer, response }) => {
      let inspectNextVote = (): void => undefined;
      voteService.fetchVote.mockImplementation(
        (id: string) =>
          new Observable<Vote>((subscriber) => {
            subscriber.next(makeVote({ uid: id, status: PollStatus.ENDED }));
            if (id === 'vote-2') inspectNextVote();
            subscriber.complete();
          })
      );
      projectService.getProjectStrict.mockReturnValue(of({ writer } as Project));
      voteService.getMyVoteResponse.mockReturnValueOnce(of(response)).mockReturnValueOnce(of(null));
      const fixture = await setup();
      expect(read(fixture, 'accessLoading')).toBe(false);
      expect(read(fixture, 'voteResults')).not.toBeNull();

      const snapshots: {
        vote: Vote | null;
        loading: boolean;
        manager: boolean | null;
        response: MyVoteResponse | null;
        results: VoteResultsResponse | null;
      }[] = [];
      inspectNextVote = () => {
        snapshots.push({
          vote: read(fixture, 'vote'),
          loading: read(fixture, 'accessLoading'),
          manager: read(fixture, 'canManage'),
          response: read(fixture, 'myResponse'),
          results: read(fixture, 'voteResults'),
        });
      };
      paramMap.next(convertToParamMap({ id: 'vote-2' }));

      // The route signal changes before any toObservable effect gets a chance to run.
      expect(read(fixture, 'accessLoading')).toBe(true);
      expect(read(fixture, 'vote')).toBeNull();
      expect(read(fixture, 'voteResults')).toBeNull();
      TestBed.tick();

      // A cached vote can then emit inside the load effect, before access/response/results effects.
      expect(snapshots).toEqual([{ vote: makeVote({ uid: 'vote-2', status: PollStatus.ENDED }), loading: true, manager: null, response: null, results: null }]);
      expect(read(fixture, 'accessLoading')).toBe(false);
      expect(read(fixture, 'myResponse')).toBeNull();
    });

    it('resets comment expansion for a new vote even when its prompt ID matches', async () => {
      projectService.getProjectStrict.mockReturnValue(of({ writer: true } as Project));
      voteService.fetchVote.mockImplementation((id: string) => of(makeVote({ uid: id })));
      queryParamMap.next(convertToParamMap({ tab: 'comments' }));
      const fixture = await setup();
      const commentList = fixture.debugElement.query(By.css('lfx-vote-comment-results'));
      commentList.triggerEventHandler('expansionStateChange', new Map([['prompt-1', false]]));
      TestBed.tick();
      expect(read<Map<string, boolean>>(fixture, 'commentExpansionState').size).toBe(1);

      paramMap.next(convertToParamMap({ id: 'vote-2' }));
      TestBed.tick();

      expect(read<Map<string, boolean>>(fixture, 'commentExpansionState').size).toBe(0);
      expect(fixture.debugElement.query(By.css('lfx-vote-comment-results')).properties['expansionState']).toEqual(new Map());
    });

    it('preserves comment expansion across tab switches and a same-vote refresh', async () => {
      projectService.getProjectStrict.mockReturnValue(of({ writer: true } as Project));
      queryParamMap.next(convertToParamMap({ tab: 'comments' }));
      const fixture = await setup();
      const expansion = new Map([['prompt-1', false]]);
      fixture.debugElement.query(By.css('lfx-vote-comment-results')).triggerEventHandler('expansionStateChange', expansion);
      TestBed.tick();

      queryParamMap.next(convertToParamMap({ tab: 'results' }));
      TestBed.tick();
      queryParamMap.next(convertToParamMap({ tab: 'comments' }));
      TestBed.tick();
      expect(read(fixture, 'commentExpansionState')).toEqual(expansion);
      expect(fixture.debugElement.query(By.css('lfx-vote-comment-results')).properties['expansionState']).toEqual(expansion);

      call(fixture, 'onVoteSubmitted', 'vote-1');
      TestBed.tick();
      expect(read(fixture, 'commentExpansionState')).toEqual(expansion);
    });

    it('discards retained results after visiting a vote without results access', async () => {
      const returningResults = new Subject<VoteResultsResponse>();
      voteService.fetchVote.mockImplementation((id: string) => of(makeVote({ uid: id, project_slug: id, status: PollStatus.ENDED })));
      projectService.getProjectStrict.mockImplementation((slug: string) => of({ writer: slug === 'vote-1' } as Project));
      voteService.getMyVoteResponse.mockImplementation((id: string) =>
        of(makeResponse(IndexedVoteResponseStatus.RESPONDED, { vote_uid: id, voter_removed: id === 'vote-2' }))
      );
      voteService.getVoteResults.mockReturnValueOnce(of(makeResults())).mockReturnValueOnce(returningResults);
      const fixture = await setup();
      expect(read(fixture, 'voteResults')).toEqual(makeResults());

      paramMap.next(convertToParamMap({ id: 'vote-2' }));
      TestBed.tick();

      expect(read(fixture, 'voteResults')).toBeNull();
      expect(testId(fixture, 'vote-detail-voter-access-denied')).not.toBeNull();
      expect(voteService.getVoteResults).toHaveBeenCalledTimes(1);

      paramMap.next(convertToParamMap({ id: 'vote-1' }));
      TestBed.tick();

      expect(voteService.getVoteResults).toHaveBeenCalledTimes(2);
      expect(read(fixture, 'voteResults')).toBeNull();
      expect(read(fixture, 'loadingVoteResults')).toBe(true);

      returningResults.next(makeResults());
      returningResults.complete();
      TestBed.tick();
      expect(read(fixture, 'voteResults')).toEqual(makeResults());
    });

    it('uses the emitted ballot ID and ignores a late submission from the previous vote', async () => {
      voteService.fetchVote.mockImplementation((id: string) => of(makeVote({ uid: id })));
      voteService.getMyVoteResponse.mockImplementation((id: string) => of(makeResponse(IndexedVoteResponseStatus.AWAITING_RESPONSE, { vote_uid: id })));
      const fixture = await setup();

      paramMap.next(convertToParamMap({ id: 'vote-2' }));
      TestBed.tick();
      const drawer = fixture.debugElement.query(By.css('lfx-vote-cast-drawer'));
      voteService.fetchVote.mockClear();
      voteService.getMyVoteResponse.mockClear();

      drawer.triggerEventHandler('voteSubmitted', 'vote-1');
      TestBed.tick();

      expect(testId(fixture, 'vote-detail-voter-confirmation')).toBeNull();
      expect(testId(fixture, 'vote-detail-voter-not-voted')).not.toBeNull();
      expect(read(fixture, 'canCastVote')).toBe(true);
      expect(voteService.fetchVote).not.toHaveBeenCalled();
      expect(voteService.getMyVoteResponse).not.toHaveBeenCalled();

      drawer.triggerEventHandler('voteSubmitted', 'vote-2');
      TestBed.tick();

      expect(testId(fixture, 'vote-detail-voter-confirmation')).not.toBeNull();
      expect(read(fixture, 'canCastVote')).toBe(false);
      expect(voteService.fetchVote).toHaveBeenLastCalledWith('vote-2', { skipCache: true });
    });

    it.each([
      {
        label: 'closed',
        vote: makeVote({ uid: 'vote-2', status: PollStatus.ENDED }),
        response: makeResponse(IndexedVoteResponseStatus.AWAITING_RESPONSE, { vote_uid: 'vote-2' }),
      },
      {
        label: 'already answered',
        vote: makeVote({ uid: 'vote-2' }),
        response: makeResponse(IndexedVoteResponseStatus.RESPONDED, { vote_uid: 'vote-2' }),
      },
      { label: 'uninvited', vote: makeVote({ uid: 'vote-2' }), response: null },
      {
        label: 'removed',
        vote: makeVote({ uid: 'vote-2' }),
        response: makeResponse(IndexedVoteResponseStatus.AWAITING_RESPONSE, { vote_uid: 'vote-2', voter_removed: true }),
      },
    ])('closes the previous ballot drawer when the cached next vote is $label', async ({ vote, response }) => {
      voteService.fetchVote.mockReturnValueOnce(of(makeVote())).mockReturnValueOnce(of(vote));
      voteService.getMyVoteResponse.mockReturnValueOnce(of(makeResponse(IndexedVoteResponseStatus.AWAITING_RESPONSE))).mockReturnValueOnce(of(response));
      const fixture = await setup();
      expect(read(fixture, 'castDrawerVisible')).toBe(true);

      paramMap.next(convertToParamMap({ id: 'vote-2' }));
      TestBed.tick();

      expect(read(fixture, 'castDrawerVisible')).toBe(false);
      expect(read(fixture, 'canCastVote')).toBe(false);
    });

    it('reopens the drawer for the next vote only after its eligibility check settles', async () => {
      const nextResponse = new Subject<MyVoteResponse>();
      voteService.fetchVote.mockImplementation((id: string) => of(makeVote({ uid: id })));
      voteService.getMyVoteResponse.mockReturnValueOnce(of(makeResponse(IndexedVoteResponseStatus.AWAITING_RESPONSE))).mockReturnValueOnce(nextResponse);
      const fixture = await setup();
      expect(read(fixture, 'castDrawerVisible')).toBe(true);

      paramMap.next(convertToParamMap({ id: 'vote-2' }));
      TestBed.tick();
      expect(read(fixture, 'castDrawerVisible')).toBe(false);

      nextResponse.next(makeResponse(IndexedVoteResponseStatus.AWAITING_RESPONSE, { vote_uid: 'vote-2' }));
      nextResponse.complete();
      TestBed.tick();
      expect(read(fixture, 'castDrawerVisible')).toBe(true);
    });

    it('re-arms the drawer auto-open when the route returns to an awaiting vote', async () => {
      voteService.fetchVote.mockImplementation((id: string) => of(makeVote({ uid: id })));
      voteService.getMyVoteResponse
        .mockReturnValueOnce(of(makeResponse(IndexedVoteResponseStatus.AWAITING_RESPONSE)))
        .mockReturnValueOnce(of(null))
        .mockReturnValueOnce(of(makeResponse(IndexedVoteResponseStatus.AWAITING_RESPONSE)));
      const fixture = await setup();
      expect(read(fixture, 'castDrawerVisible')).toBe(true);

      paramMap.next(convertToParamMap({ id: 'vote-2' }));
      TestBed.tick();
      expect(read(fixture, 'castDrawerVisible')).toBe(false);

      paramMap.next(convertToParamMap({ id: 'vote-1' }));
      TestBed.tick();
      expect(read(fixture, 'castDrawerVisible')).toBe(true);
    });

    it('clears another vote’s totals and comments while cached next-vote results are loading', async () => {
      const nextResults = new Subject<VoteResultsResponse>();
      const previousResults: VoteResultsResponse = {
        ...makeResults(),
        comment_results: [
          {
            prompt: { prompt_id: 'prompt-1', prompt: 'Any concerns?' },
            responses: [
              { vote_id: 'response-1', comment_text: 'Synthetic comment for the previous vote', vote_creation_time: '2026-10-20T12:00:00Z', abstained: false },
            ],
          },
        ],
      };
      projectService.getProjectStrict.mockReturnValue(of({ writer: true } as Project));
      voteService.fetchVote.mockImplementation((id: string) =>
        of(makeVote({ uid: id, poll_comment_prompts: id === 'vote-1' ? makeVote().poll_comment_prompts : [] }))
      );
      voteService.getVoteResults.mockImplementation((id: string) => (id === 'vote-1' ? of(previousResults) : nextResults));
      const fixture = await setup();
      expect(previewComments(fixture).map((response) => response.comment_text)).toEqual(['Synthetic comment for the previous vote']);
      expect(read<StatCardItem[]>(fixture, 'summaryCards')[2].value).toBe(1);

      paramMap.next(convertToParamMap({ id: 'vote-2' }));
      TestBed.tick();

      expect(voteService.getVoteResults).toHaveBeenCalledWith('vote-2');
      expect(read(fixture, 'loadingVoteResults')).toBe(true);
      expect(read(fixture, 'voteResults')).toBeNull();
      expect(testId(fixture, 'vote-detail-overview-comment')).toBeNull();
      expect(read<StatCardItem[]>(fixture, 'summaryCards').every((card) => card.value === '—')).toBe(true);

      nextResults.next({ ...makeResults(), num_recipients: 8, num_votes_cast: 2 });
      nextResults.complete();
      TestBed.tick();

      expect(read<StatCardItem[]>(fixture, 'summaryCards')[2].value).toBe(6);
      expect(testId(fixture, 'vote-detail-overview-comment')).toBeNull();
    });
  });
});
