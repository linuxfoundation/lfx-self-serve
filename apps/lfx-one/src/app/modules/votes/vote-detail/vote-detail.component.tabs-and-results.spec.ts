// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { HttpErrorResponse } from '@angular/common/http';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { convertToParamMap } from '@angular/router';
import { ExpandableTextComponent } from '@components/expandable-text/expandable-text.component';
import { StatCardGridComponent } from '@components/stat-card-grid/stat-card-grid.component';
import { VOTE_DETAIL_RESULTS_FINALIZATION_MAX_ATTEMPTS, VOTE_DETAIL_RESULTS_POLL_OPTIONS } from '@lfx-one/shared/constants';
import { IndexedVoteResponseStatus, PollStatus, PollType } from '@lfx-one/shared/enums';
import {
  MyVoteResponse,
  PollCommentResult,
  Project,
  StatCardItem,
  Vote,
  VoteDetailTabOption,
  VoteMajorityQuestionOutcome,
  VoteOverviewOutcome,
  VoteResultsResponse,
} from '@lfx-one/shared/interfaces';
import { of, Subject, throwError } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { VoteAbstainResultComponent } from '../components/vote-abstain-result/vote-abstain-result.component';
import { VoteCommentItemComponent } from '../components/vote-comment-item/vote-comment-item.component';
import { VoteDetailFactsComponent } from '../components/vote-detail-facts/vote-detail-facts.component';
import { VoteDetailHeaderComponent } from '../components/vote-detail-header/vote-detail-header.component';
import { VoteMajorityOutcomeComponent } from '../components/vote-majority-outcome/vote-majority-outcome.component';
import { VoteMajorityQuorumComponent } from '../components/vote-majority-quorum/vote-majority-quorum.component';
import { VoteOptionResultsComponent } from '../components/vote-option-results/vote-option-results.component';
import { VoteOverviewOutcomeComponent } from '../components/vote-overview-outcome/vote-overview-outcome.component';
import { VoteReminderDialogComponent } from '../components/vote-reminder-dialog/vote-reminder-dialog.component';
import { VoteDetailComponent } from './vote-detail.component';
import {
  call,
  dialogService,
  httpError,
  makeMethodResults,
  makeResponse,
  makeResults,
  makeVote,
  paramMap,
  previewComments,
  projectService,
  queryParamMap,
  read,
  router,
  setup,
  setUpVoteDetail,
  testId,
  voteService,
} from './vote-detail.spec-helper';

describe('VoteDetailComponent', () => {
  setUpVoteDetail();

  describe('overview comment preview (#4448)', () => {
    const prompts = [
      { prompt_id: 'prompt-1', prompt: 'Any concerns?' },
      { prompt_id: 'prompt-2', prompt: 'Anything else?' },
    ];
    const named = (voteId: string, day: number) => ({
      vote_id: voteId,
      comment_text: `Synthetic comment ${voteId}`,
      user_name: `Synthetic Voter ${voteId}`,
      vote_creation_time: `2026-10-${day}T12:00:00Z`,
      abstained: false,
    });
    const namedResults = (): VoteResultsResponse => ({
      ...makeResults(),
      comment_results: [
        { prompt: prompts[0], responses: [named('r-1', 20), named('r-3', 22)] },
        { prompt: prompts[1], responses: [named('r-2', 21), named('r-4', 23)] },
      ],
    });
    const items = (fixture: ComponentFixture<VoteDetailComponent>): HTMLElement[] =>
      [...fixture.nativeElement.querySelectorAll('[data-testid="vote-detail-overview-comment"] [data-testid="vote-results-comment"]')] as HTMLElement[];
    const meta = (fixture: ComponentFixture<VoteDetailComponent>): Element | null =>
      testId(fixture, 'vote-detail-overview-comment')?.querySelector('[data-testid="vote-results-comment-meta"]') ?? null;
    const questionLabels = (fixture: ComponentFixture<VoteDetailComponent>): string[] =>
      [...fixture.nativeElement.querySelectorAll('[data-testid="vote-detail-overview-comment-question"]')].map((label) => label.textContent.trim());

    it('shows a manager the three newest comments across prompts, with names and ballot links', async () => {
      projectService.getProjectStrict.mockReturnValue(of({ writer: true } as Project));
      voteService.fetchVote.mockReturnValue(of(makeVote({ status: PollStatus.ENDED, pseudo_anonymity: false, poll_comment_prompts: prompts })));
      voteService.getVoteResults.mockReturnValue(of(namedResults()));
      const fixture = await setup('browser', [VoteCommentItemComponent]);

      const rendered = items(fixture);
      expect(rendered.map((item) => item.querySelector('lfx-expandable-text')?.textContent?.trim())).toEqual([
        'Synthetic comment r-4',
        'Synthetic comment r-3',
        'Synthetic comment r-2',
      ]);
      expect(questionLabels(fixture)).toEqual(['Anything else?', 'Any concerns?', 'Anything else?']);
      expect(testId(fixture, 'vote-detail-overview-comment-prompt')).toBeNull();
      expect(rendered[0].querySelector('[data-testid="vote-results-comment-meta"]')?.textContent).toContain('Synthetic Voter r-4');
      expect(testId(fixture, 'vote-detail-overview-all-comments')).not.toBeNull();

      testId(fixture, 'vote-results-comment-view-ballot-r-4')!.querySelector('button')!.click();
      expect(router.navigate).toHaveBeenLastCalledWith(
        [],
        expect.objectContaining({ queryParams: { tab: 'voters', voters_choice: null, voters_ballot: 'r-4' } })
      );
    });

    it.each([
      { viewer: 'manager', anonymous: false },
      { viewer: 'manager', anonymous: true },
      { viewer: 'voter', anonymous: false },
    ])('shows the single comment question once below the heading for a $viewer (anonymous: $anonymous)', async ({ viewer, anonymous }) => {
      projectService.getProjectStrict.mockReturnValue(of({ writer: viewer === 'manager' } as Project));
      voteService.fetchVote.mockReturnValue(of(makeVote({ status: PollStatus.ENDED, pseudo_anonymity: anonymous, poll_comment_prompts: [prompts[0]] })));
      voteService.getMyVoteResponse.mockReturnValue(of(makeResponse(IndexedVoteResponseStatus.RESPONDED)));
      voteService.getVoteResults.mockReturnValue(
        of({ ...makeResults(), comment_results: [{ prompt: prompts[0], responses: [named('r-1', 22), named('r-2', 21)] }] })
      );
      const fixture = await setup('browser', [VoteCommentItemComponent]);

      const prompt = testId(fixture, 'vote-detail-overview-comment-prompt');
      expect(prompt?.textContent?.trim()).toBe('Any concerns?');
      expect(prompt?.previousElementSibling?.querySelector('h2')?.textContent).toBe('What voters are saying');
      expect(prompt?.nextElementSibling?.querySelectorAll('lfx-vote-comment-item')).toHaveLength(2);
      expect(items(fixture)).toHaveLength(2);
      expect(questionLabels(fixture)).toEqual([]);
    });

    it('renders answers from the same ballot across prompts without duplicate tracking keys', async () => {
      const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
      projectService.getProjectStrict.mockReturnValue(of({ writer: true } as Project));
      voteService.fetchVote.mockReturnValue(of(makeVote({ status: PollStatus.ENDED, pseudo_anonymity: false, poll_comment_prompts: prompts })));
      voteService.getVoteResults.mockReturnValue(
        of({
          ...makeResults(),
          comment_results: [
            { prompt: prompts[0], responses: [{ ...named('r-1', 22), comment_text: 'First answer' }, named('r-2', 21)] },
            { prompt: prompts[1], responses: [{ ...named('r-1', 22), comment_text: 'Second answer' }] },
          ],
        })
      );

      try {
        const fixture = await setup('browser', [VoteCommentItemComponent]);

        expect(items(fixture).map((item) => item.querySelector('lfx-expandable-text')?.textContent?.trim())).toEqual([
          'First answer',
          'Second answer',
          'Synthetic comment r-2',
        ]);
        // Ballot-scoped IDs intentionally repeat; each row still owns a separate link to the same ballot.
        vi.mocked(router.navigate).mockClear();
        items(fixture)
          .slice(0, 2)
          .forEach((item, index) => {
            const link = item.querySelector('[data-testid="vote-results-comment-view-ballot-r-1"]');
            expect(link).not.toBeNull();
            link!.querySelector('button')!.click();
            expect(router.navigate).toHaveBeenCalledTimes(index + 1);
            expect(router.navigate).toHaveBeenLastCalledWith(
              [],
              expect.objectContaining({ queryParams: { tab: 'voters', voters_choice: null, voters_ballot: 'r-1' } })
            );
          });
        expect(warn.mock.calls.flat().join('\n')).not.toContain('NG0955');
      } finally {
        warn.mockRestore();
      }
    });

    it('retains preview rows and expansion across a same-vote results refresh', async () => {
      const refreshed = new Subject<VoteResultsResponse>();
      const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
      projectService.getProjectStrict.mockReturnValue(of({ writer: true } as Project));
      voteService.fetchVote.mockReturnValue(of(makeVote({ pseudo_anonymity: false, poll_comment_prompts: prompts })));
      voteService.getVoteResults.mockReturnValueOnce(of(namedResults())).mockReturnValueOnce(refreshed);

      try {
        const fixture = await setup('browser', [VoteCommentItemComponent]);
        const before = items(fixture);
        const expanded = fixture.debugElement.query(By.directive(ExpandableTextComponent)).componentInstance as ExpandableTextComponent;
        expanded.isExpanded.set(true);
        TestBed.tick();

        call(fixture, 'onVoteSubmitted', 'vote-1');
        TestBed.tick();
        refreshed.next(namedResults());
        refreshed.complete();
        TestBed.tick();

        const after = items(fixture);
        expect(after).toHaveLength(before.length);
        after.forEach((item, index) => expect(item).toBe(before[index]));
        const retained = fixture.debugElement.query(By.directive(ExpandableTextComponent)).componentInstance as ExpandableTextComponent;
        expect(retained).toBe(expanded);
        expect(retained.isExpanded()).toBe(true);
        expect(warn.mock.calls.flat().join('\n')).not.toContain('NG0956');
      } finally {
        warn.mockRestore();
      }
    });

    it('shows text only on a pseudo-anonymous vote, in the server order', async () => {
      projectService.getProjectStrict.mockReturnValue(of({ writer: true } as Project));
      voteService.fetchVote.mockReturnValue(of(makeVote({ status: PollStatus.ENDED, pseudo_anonymity: true, poll_comment_prompts: prompts })));
      voteService.getVoteResults.mockReturnValue(
        of({
          ...makeResults(),
          comment_results: [
            { prompt: prompts[0], responses: [{ comment_text: 'Alpha' }, { comment_text: 'Charlie' }] },
            { prompt: prompts[1], responses: [{ comment_text: 'Bravo' }] },
          ],
        })
      );
      const fixture = await setup('browser', [VoteCommentItemComponent]);

      expect(items(fixture).map((item) => item.textContent?.trim())).toEqual(['Alpha', 'Charlie', 'Bravo']);
      expect(questionLabels(fixture)).toEqual(['Any concerns?', 'Any concerns?', 'Anything else?']);
      expect(meta(fixture)).toBeNull();
      expect(fixture.nativeElement.querySelector('[data-testid^="vote-results-comment-view-ballot-"]')).toBeNull();
    });

    it('shows a voter on a closed named vote text only', async () => {
      voteService.fetchVote.mockReturnValue(of(makeVote({ status: PollStatus.ENDED, pseudo_anonymity: false, poll_comment_prompts: prompts })));
      voteService.getMyVoteResponse.mockReturnValue(of(makeResponse(IndexedVoteResponseStatus.RESPONDED)));
      voteService.getVoteResults.mockReturnValue(
        of({ ...makeResults(), comment_results: [{ prompt: prompts[0], responses: [{ comment_text: 'Synthetic voter-view comment' }] }] })
      );
      const fixture = await setup('browser', [VoteCommentItemComponent]);

      expect(read(fixture, 'audience')).toBe('voter');
      expect(items(fixture).map((item) => item.textContent?.trim())).toEqual(['Synthetic voter-view comment']);
      expect(questionLabels(fixture)).toEqual(['Any concerns?']);
      expect(meta(fixture)).toBeNull();
    });

    it('hides the card when there are no comments', async () => {
      projectService.getProjectStrict.mockReturnValue(of({ writer: true } as Project));
      voteService.fetchVote.mockReturnValue(of(makeVote({ status: PollStatus.ENDED, pseudo_anonymity: false })));
      const fixture = await setup('browser', [VoteCommentItemComponent]);

      expect(testId(fixture, 'vote-detail-overview-comment')).toBeNull();
    });
  });

  describe('tabs', () => {
    // An invited viewer: someone never invited gets Overview alone (#4330), covered under "voter comments and outsiders".
    beforeEach(() => {
      voteService.getMyVoteResponse.mockReturnValue(of(makeResponse(IndexedVoteResponseStatus.RESPONDED)));
    });

    it('reads the tab from ?tab=', async () => {
      queryParamMap.next(convertToParamMap({ tab: 'results' }));
      const fixture = await setup();

      expect(read(fixture, 'activeTab')).toBe('results');
    });

    it('falls back to Overview for an unknown tab and for Comments on a vote without prompts', async () => {
      queryParamMap.next(convertToParamMap({ tab: 'activity' }));
      voteService.fetchVote.mockReturnValue(of(makeVote({ poll_comment_prompts: [] })));
      const fixture = await setup();
      expect(read(fixture, 'activeTab')).toBe('overview');

      queryParamMap.next(convertToParamMap({ tab: 'comments' }));
      TestBed.tick();
      expect(read(fixture, 'activeTab')).toBe('overview');
      expect(read<{ key: string }[]>(fixture, 'tabs').map((tab) => tab.key)).toEqual(['overview', 'results']);
    });

    describe('count badges (#4768)', () => {
      const tabFor = (fixture: ComponentFixture<VoteDetailComponent>, key: VoteDetailTabOption['key']): VoteDetailTabOption | undefined =>
        read<readonly VoteDetailTabOption[]>(fixture, 'tabs').find((tab) => tab.key === key);
      const twoComments = (): PollCommentResult[] => [
        {
          prompt: { prompt_id: 'prompt-1', prompt: 'Any concerns?' },
          responses: [
            { vote_id: 'response-1', comment_text: 'First synthetic comment', vote_creation_time: '2026-10-20T12:00:00Z', abstained: false },
            { vote_id: 'response-2', comment_text: 'Second synthetic comment', vote_creation_time: '2026-10-21T12:00:00Z', abstained: false },
          ],
        },
      ];

      beforeEach(() => {
        projectService.getProjectStrict.mockReturnValue(of({ writer: true } as Project));
      });

      it('counts the comments once results load and the invited voters', async () => {
        voteService.fetchVote.mockReturnValue(of(makeVote({ total_voting_request_invitations: 12 })));
        voteService.getVoteResults.mockReturnValue(of({ ...makeResults(), comment_results: twoComments() }));
        const fixture = await setup();

        expect(tabFor(fixture, 'comments')).toEqual(expect.objectContaining({ count: 2, countLabel: '2 comments' }));
        expect(tabFor(fixture, 'voters')).toEqual(expect.objectContaining({ count: 12, countLabel: '12 invited voters' }));
        expect(tabFor(fixture, 'overview')?.count).toBeUndefined();
        expect(tabFor(fixture, 'results')?.count).toBeUndefined();
      });

      it('uses singular screen-reader text for one comment and one invited voter', async () => {
        voteService.fetchVote.mockReturnValue(of(makeVote({ total_voting_request_invitations: 1 })));
        voteService.getVoteResults.mockReturnValue(
          of({ ...makeResults(), comment_results: [{ ...twoComments()[0], responses: twoComments()[0].responses.slice(0, 1) }] })
        );
        const fixture = await setup();

        expect(tabFor(fixture, 'comments')?.countLabel).toBe('1 comment');
        expect(tabFor(fixture, 'voters')?.countLabel).toBe('1 invited voter');
      });

      it('shows no badge for zero comments or a zero invited count', async () => {
        voteService.fetchVote.mockReturnValue(of(makeVote({ total_voting_request_invitations: 0 })));
        voteService.getVoteResults.mockReturnValue(of(makeResults()));
        const fixture = await setup();

        expect(tabFor(fixture, 'comments')?.count).toBeUndefined();
        expect(tabFor(fixture, 'voters')?.count).toBeUndefined();
      });

      it('shows no Voters badge when the invited count is missing', async () => {
        voteService.fetchVote.mockReturnValue(of(makeVote()));
        const fixture = await setup();

        expect(tabFor(fixture, 'voters')).toBeDefined();
        expect(tabFor(fixture, 'voters')?.count).toBeUndefined();
        expect(tabFor(fixture, 'voters')?.countLabel).toBeUndefined();
      });

      it('shows no Comments badge while results are loading', async () => {
        voteService.fetchVote.mockReturnValue(of(makeVote({ total_voting_request_invitations: 12 })));
        voteService.getVoteResults.mockReturnValue(new Subject<VoteResultsResponse>());
        const fixture = await setup();

        expect(tabFor(fixture, 'comments')?.count).toBeUndefined();
        expect(tabFor(fixture, 'voters')?.count).toBe(12);
      });

      it('shows no Comments badge when the results request fails', async () => {
        voteService.fetchVote.mockReturnValue(of(makeVote({ total_voting_request_invitations: 12 })));
        voteService.getVoteResults.mockReturnValue(throwError(() => new HttpErrorResponse({ status: 500 })));
        const fixture = await setup();

        expect(tabFor(fixture, 'comments')?.count).toBeUndefined();
      });

      it('hides the Comments badge while pseudo-anonymous comments are held', async () => {
        voteService.fetchVote.mockReturnValue(of(makeVote({ pseudo_anonymity: true, total_voting_request_invitations: 12 })));
        voteService.getVoteResults.mockReturnValue(of({ ...makeResults(), comment_results: twoComments(), results_held: true }));
        const fixture = await setup();

        expect(read(fixture, 'resultsHeld')).toBe(true);
        expect(tabFor(fixture, 'comments')?.count).toBeUndefined();
        expect(tabFor(fixture, 'voters')?.count).toBe(12);
      });
    });

    it.each([
      { label: 'omitted', prompts: undefined },
      { label: 'empty', prompts: [] },
    ])('keeps result-only comments reachable when detail prompts are $label', async ({ prompts }) => {
      projectService.getProjectStrict.mockReturnValue(of({ writer: true } as Project));
      voteService.fetchVote.mockReturnValue(of(makeVote({ poll_comment_prompts: prompts })));
      const comments: PollCommentResult[] = [
        {
          prompt: { prompt_id: 'result-prompt', prompt: 'Any concerns?' },
          responses: [
            { vote_id: 'response-1', comment_text: 'First synthetic comment', vote_creation_time: '2026-10-20T12:00:00Z', abstained: false },
            { vote_id: 'response-2', comment_text: 'Second synthetic comment', vote_creation_time: '2026-10-21T12:00:00Z', abstained: false },
          ],
        },
      ];
      voteService.getVoteResults.mockReturnValue(of({ ...makeResults(), comment_results: comments }));
      const fixture = await setup();

      expect(read<{ key: string }[]>(fixture, 'tabs').map((tab) => tab.key)).toContain('comments');
      expect(previewComments(fixture).map((response) => response.comment_text)).toEqual(['Second synthetic comment', 'First synthetic comment']);
      expect(read<StatCardItem[]>(fixture, 'summaryCards').find((card) => card.label === 'Comments')?.subLine).toBe('Written comments left by voters');
      expect(fixture.debugElement.query(By.css('lfx-vote-detail-facts')).properties['commentPromptCount']).toBe(1);
      const viewAll = fixture.debugElement.query(By.css('[data-testid="vote-detail-overview-all-comments"]'));
      expect(viewAll.properties['label']).toBe('View all 2 comments');
      viewAll.triggerEventHandler('onClick', undefined);
      expect(router.navigate).toHaveBeenLastCalledWith([], expect.objectContaining({ queryParams: expect.objectContaining({ tab: 'comments' }) }));

      queryParamMap.next(convertToParamMap({ tab: 'comments' }));
      TestBed.tick();
      expect(read(fixture, 'activeTab')).toBe('comments');
      expect(testId(fixture, 'vote-detail-comments')).not.toBeNull();
      const list = fixture.debugElement.query(By.css('lfx-vote-comment-results'));
      expect((list.properties['commentResults'] as PollCommentResult[])[0].responses.map((response) => response.comment_text)).toEqual([
        'Second synthetic comment',
        'First synthetic comment',
      ]);
    });

    describe('Overview comment rows (#4771)', () => {
      const overviewComments: PollCommentResult[] = [
        {
          prompt: { prompt_id: 'result-prompt', prompt: 'Any concerns?' },
          responses: [{ vote_id: 'response-1', comment_text: 'Synthetic row comment', vote_creation_time: '2026-10-20T12:00:00Z', abstained: false }],
        },
      ];
      const rowItems = (fixture: ComponentFixture<VoteDetailComponent>) =>
        fixture.debugElement.queryAll(By.css('[data-testid="vote-detail-overview-comment"] lfx-vote-comment-item'));

      it('makes rows open the ballot for a manager on a named vote', async () => {
        projectService.getProjectStrict.mockReturnValue(of({ writer: true } as Project));
        voteService.fetchVote.mockReturnValue(of(makeVote({ pseudo_anonymity: false, poll_comment_prompts: [] })));
        voteService.getVoteResults.mockReturnValue(of({ ...makeResults(), comment_results: overviewComments }));
        const fixture = await setup();

        const items = rowItems(fixture);
        expect(items).toHaveLength(1);
        expect(items[0].attributes['linkStyle']).toBe('row');
        expect(items[0].properties['showBallotLink']).toBe(true);
        expect(items[0].properties['anonymous']).toBe(false);
        items[0].triggerEventHandler('viewBallot', 'response-1');
        expect(router.navigate).toHaveBeenLastCalledWith(
          [],
          expect.objectContaining({ queryParams: expect.objectContaining({ tab: 'voters', voters_ballot: 'response-1' }) })
        );
      });

      it('keeps rows inert and anonymous on a pseudo-anonymous vote', async () => {
        projectService.getProjectStrict.mockReturnValue(of({ writer: true } as Project));
        voteService.fetchVote.mockReturnValue(of(makeVote({ pseudo_anonymity: true, poll_comment_prompts: [] })));
        voteService.getVoteResults.mockReturnValue(of({ ...makeResults(), comment_results: overviewComments }));
        const fixture = await setup();

        const items = rowItems(fixture);
        expect(items).toHaveLength(1);
        expect(items[0].properties['showBallotLink']).toBe(false);
        expect(items[0].properties['anonymous']).toBe(true);
        items[0].triggerEventHandler('viewBallot', 'response-1');
        expect(router.navigate).not.toHaveBeenCalled();
      });
    });

    it.each([
      { label: 'omitted', prompts: undefined },
      { label: 'empty', prompts: [] },
    ])('passes result-only prompts to the Voters tab when detail prompts are $label', async ({ prompts }) => {
      const vote = makeVote({ pseudo_anonymity: false, poll_comment_prompts: prompts });
      const prompt = { prompt_id: 'result-prompt', prompt: 'Any concerns?' };
      const results = new Subject<VoteResultsResponse>();
      projectService.getProjectStrict.mockReturnValue(of({ writer: true } as Project));
      voteService.fetchVote.mockReturnValue(of(vote));
      voteService.getVoteResults.mockReturnValue(results);
      queryParamMap.next(convertToParamMap({ tab: 'voters', voters_ballot: 'response-1' }));
      const fixture = await setup();

      results.next({
        ...makeResults(),
        comment_results: [{ prompt, responses: [{ vote_id: 'response-1', comment_text: 'Synthetic ballot comment', abstained: false }] }],
      });
      TestBed.tick();

      const voters = fixture.debugElement.query(By.css('lfx-vote-voters'));
      expect(voters.properties['commentPrompts']).toEqual([prompt]);
      expect(voters.properties['vote']).toBe(vote);
      expect(vote.poll_comment_prompts).toBe(prompts);
    });

    it.each([
      { label: 'omitted', prompts: undefined },
      { label: 'empty', prompts: [] },
    ])('resolves a direct Comments link when result-only prompts load ($label)', async ({ prompts }) => {
      voteService.fetchVote.mockReturnValue(of(makeVote({ status: PollStatus.ENDED, poll_comment_prompts: prompts })));
      voteService.getMyVoteResponse.mockReturnValue(of(makeResponse(IndexedVoteResponseStatus.RESPONDED)));
      const results = new Subject<VoteResultsResponse>();
      voteService.getVoteResults.mockReturnValue(results);
      queryParamMap.next(convertToParamMap({ tab: 'comments' }));
      const fixture = await setup();
      expect(read(fixture, 'activeTab')).toBe('overview');

      results.next({
        ...makeResults(),
        comment_results: [
          {
            prompt: { prompt_id: 'result-prompt', prompt: 'Any concerns?' },
            responses: [{ vote_id: 'response-1', comment_text: 'Synthetic linked comment', vote_creation_time: '2026-10-20T12:00:00Z', abstained: false }],
          },
        ],
      });
      results.complete();
      TestBed.tick();

      expect(read(fixture, 'audience')).toBe('voter');
      expect(read(fixture, 'activeTab')).toBe('comments');
      expect(testId(fixture, 'vote-detail-comments')).not.toBeNull();
      expect(fixture.debugElement.query(By.css('lfx-vote-detail-facts')).properties['commentPromptCount']).toBe(1);
      const list = fixture.debugElement.query(By.css('lfx-vote-comment-results'));
      expect((list.properties['commentResults'] as PollCommentResult[])[0].responses[0].comment_text).toBe('Synthetic linked comment');
    });

    it('writes the tab to the URL, omitting Overview', async () => {
      const fixture = await setup();

      call(fixture, 'switchTab', 'comments');
      expect(router.navigate).toHaveBeenLastCalledWith(
        [],
        expect.objectContaining({ queryParams: { tab: 'comments', voters_choice: null, voters_ballot: null }, queryParamsHandling: 'merge', replaceUrl: true })
      );

      queryParamMap.next(convertToParamMap({ tab: 'comments' }));
      TestBed.tick();
      call(fixture, 'switchTab', 'overview');
      expect(router.navigate).toHaveBeenLastCalledWith([], expect.objectContaining({ queryParams: { tab: null, voters_choice: null, voters_ballot: null } }));
    });

    it('sends View results to the Results tab', async () => {
      const fixture = await setup();

      call(fixture, 'onViewResults');

      expect(router.navigate).toHaveBeenLastCalledWith(
        [],
        expect.objectContaining({ queryParams: { tab: 'results', voters_choice: null, voters_ballot: null } })
      );
    });
  });

  describe('voters tab (#3914)', () => {
    const tabKeys = (fixture: ComponentFixture<VoteDetailComponent>): string[] => read<{ key: string }[]>(fixture, 'tabs').map((tab) => tab.key);

    beforeEach(() => {
      projectService.getProjectStrict.mockReturnValue(of({ writer: true } as Project));
      voteService.fetchVote.mockReturnValue(of(makeVote({ pseudo_anonymity: false })));
    });

    it.each([PollStatus.ACTIVE, PollStatus.ENDED])('shows the tab to a manager on a named %s vote', async (status) => {
      voteService.fetchVote.mockReturnValue(of(makeVote({ pseudo_anonymity: false, status })));
      queryParamMap.next(convertToParamMap({ tab: 'voters' }));
      const fixture = await setup();

      expect(tabKeys(fixture)).toEqual(['overview', 'results', 'comments', 'voters']);
      expect(read(fixture, 'activeTab')).toBe('voters');
      expect(testId(fixture, 'vote-detail-voters')?.querySelector('lfx-vote-voters')).not.toBeNull();
    });

    it.each([
      ['a named draft', { pseudo_anonymity: false, status: PollStatus.DISABLED }],
      ['a pseudo-anonymous draft', { pseudo_anonymity: true, status: PollStatus.DISABLED }],
    ])('hides the tab on %s and falls back to Overview', async (_label, overrides) => {
      voteService.fetchVote.mockReturnValue(of(makeVote(overrides as Partial<Vote>)));
      queryParamMap.next(convertToParamMap({ tab: 'voters', voters_choice: 'question-1:choice-yes', voters_ballot: 'b-1' }));
      const fixture = await setup();

      expect(tabKeys(fixture)).not.toContain('voters');
      expect(read(fixture, 'activeTab')).toBe('overview');
      expect(read(fixture, 'votersChoice')).toBeNull();
      expect(read(fixture, 'votersBallot')).toBeNull();
      expect(testId(fixture, 'vote-detail-voters')).toBeNull();
    });

    it('hides the tab from a viewer without write access', async () => {
      projectService.getProjectStrict.mockReturnValue(of({ writer: false } as Project));
      queryParamMap.next(convertToParamMap({ tab: 'voters' }));
      const fixture = await setup();

      expect(read(fixture, 'showVotersTab')).toBe(false);
      expect(read(fixture, 'activeTab')).toBe('overview');
    });

    it('never shows the tab while the access check is running', async () => {
      projectService.getProjectStrict.mockReturnValue(new Subject<Project>());
      const fixture = await setup();

      expect(read(fixture, 'canManage')).toBeNull();
      expect(read(fixture, 'showVotersTab')).toBe(false);
      expect(tabKeys(fixture)).not.toContain('voters');
    });

    it('passes the deep-link params to the tab when it is shown', async () => {
      queryParamMap.next(convertToParamMap({ tab: 'voters', voters_choice: 'question-1:choice-yes', voters_ballot: 'b-1' }));
      const fixture = await setup();

      expect(read(fixture, 'votersChoice')).toBe('question-1:choice-yes');
      expect(read(fixture, 'votersBallot')).toBe('b-1');
    });

    it('opens the tab from the results and comment links', async () => {
      const fixture = await setup();

      call(fixture, 'onViewOptionVoters', 'question-1', 'choice-yes');
      expect(router.navigate).toHaveBeenLastCalledWith(
        [],
        expect.objectContaining({ queryParams: { tab: 'voters', voters_choice: 'question-1:choice-yes', voters_ballot: null } })
      );

      call(fixture, 'onViewAbstainedVoters');
      expect(router.navigate).toHaveBeenLastCalledWith(
        [],
        expect.objectContaining({ queryParams: { tab: 'voters', voters_choice: 'status:abstained', voters_ballot: null } })
      );

      call(fixture, 'onViewBallot', 'b-1');
      expect(router.navigate).toHaveBeenLastCalledWith(
        [],
        expect.objectContaining({ queryParams: { tab: 'voters', voters_choice: null, voters_ballot: 'b-1' } })
      );
    });

    it.each([
      ['a pseudo-anonymous vote', { pseudo_anonymity: true }],
      ['a vote without the anonymity flag', { pseudo_anonymity: undefined }],
    ])('shows the participation-only tab on %s but ignores its deep-link params (#3916)', async (_label, overrides) => {
      voteService.fetchVote.mockReturnValue(of(makeVote(overrides as Partial<Vote>)));
      queryParamMap.next(convertToParamMap({ tab: 'voters', voters_choice: 'question-1:choice-yes', voters_ballot: 'b-1' }));
      const fixture = await setup();

      expect(tabKeys(fixture)).toContain('voters');
      expect(read(fixture, 'activeTab')).toBe('voters');
      expect(read(fixture, 'showNamedBallotLinks')).toBe(false);
      const voters = fixture.debugElement.query(By.css('lfx-vote-voters'));
      expect(voters.properties['initialChoice']).toBeNull();
      expect(voters.properties['initialBallotUid']).toBeNull();
    });

    it('ignores the links on a pseudo-anonymous vote (#3916)', async () => {
      voteService.fetchVote.mockReturnValue(of(makeVote({ pseudo_anonymity: true })));
      const fixture = await setup();

      call(fixture, 'onViewVoters', 'question-1:choice-yes');
      call(fixture, 'onViewBallot', 'b-1');
      expect(router.navigate).not.toHaveBeenCalled();
    });

    it('binds no ballot or voter links on a closed pseudo-anonymous vote (#3916)', async () => {
      voteService.fetchVote.mockReturnValue(of(makeVote({ pseudo_anonymity: true, status: PollStatus.ENDED, allow_abstain: true })));
      voteService.getVoteResults.mockReturnValue(of({ ...makeMethodResults(), num_abstained: 1 }));
      queryParamMap.next(convertToParamMap({ tab: 'results' }));
      const fixture = await setup();

      expect(fixture.debugElement.query(By.css('lfx-vote-option-results')).properties['showVoterLinks']).toBe(false);
      expect(fixture.debugElement.query(By.css('lfx-vote-abstain-result')).properties['showVoterLinks']).toBe(false);

      queryParamMap.next(convertToParamMap({ tab: 'comments' }));
      TestBed.tick();
      fixture.detectChanges();
      const comments = fixture.debugElement.query(By.css('lfx-vote-comment-results'));
      expect(comments.properties['showBallotLinks']).toBe(false);
      expect(comments.properties['anonymous']).toBe(true);
    });

    it('binds the link inputs to the tab visibility', async () => {
      queryParamMap.next(convertToParamMap({ tab: 'results' }));
      voteService.getVoteResults.mockReturnValue(of(makeMethodResults()));
      const fixture = await setup();

      const options = fixture.debugElement.query(By.css('lfx-vote-option-results'));
      expect(options.properties['showVoterLinks']).toBe(true);
      expect(read(fixture, 'showNamedBallotLinks')).toBe(true);

      options.triggerEventHandler('viewVoters', 'choice-yes');
      expect(router.navigate).toHaveBeenLastCalledWith(
        [],
        expect.objectContaining({ queryParams: { tab: 'voters', voters_choice: 'question-1:choice-yes', voters_ballot: null } })
      );
    });
  });

  describe('voter comments and outsiders (#4330)', () => {
    const header = (fixture: ComponentFixture<VoteDetailComponent>) => fixture.debugElement.query(By.css('lfx-vote-detail-header'));
    const comments = (fixture: ComponentFixture<VoteDetailComponent>) => fixture.debugElement.query(By.css('lfx-vote-comment-results'));
    const namedClosedVote = () => makeVote({ status: PollStatus.ENDED, pseudo_anonymity: false, description: 'Synthetic description' });

    it('shows a voter the comments of a closed named vote as text only, with the voter-view notice', async () => {
      voteService.fetchVote.mockReturnValue(of(namedClosedVote()));
      voteService.getMyVoteResponse.mockReturnValue(of(makeResponse(IndexedVoteResponseStatus.RESPONDED)));
      queryParamMap.next(convertToParamMap({ tab: 'comments' }));
      const fixture = await setup();

      expect(read(fixture, 'audience')).toBe('voter');
      expect(comments(fixture).properties['anonymous']).toBe(true);
      expect(comments(fixture).properties['anonymousReason']).toBe('voter_view');
      expect(comments(fixture).properties['showBallotLinks']).toBe(false);
      expect(header(fixture).properties['limited']).toBe(false);
      const content = testId(fixture, 'vote-detail-panel-comments');
      expect(content?.getAttribute('role')).toBe('tabpanel');
      expect(content?.getAttribute('aria-labelledby')).toBe('vote-detail-tab-comments');
    });

    it('keeps names and ballot links for a manager on the same vote, even in the Me lens', async () => {
      projectService.getProjectStrict.mockReturnValue(of({ writer: true } as Project));
      voteService.fetchVote.mockReturnValue(of(namedClosedVote()));
      queryParamMap.next(convertToParamMap({ tab: 'comments' }));
      const fixture = await setup();

      expect(read(fixture, 'audience')).toBe('creator');
      expect(comments(fixture).properties['anonymous']).toBe(false);
      expect(comments(fixture).properties['showBallotLinks']).toBe(true);
      expect(header(fixture).properties['limited']).toBe(false);
      expect(read(fixture, 'isOutsider')).toBe(false);
    });

    it.each([
      { label: 'a viewer who was never invited', response: null, panel: 'vote-detail-voter-not-participant' },
      {
        label: 'a removed voter',
        response: makeResponse(IndexedVoteResponseStatus.RESPONDED, { voter_removed: true }),
        panel: 'vote-detail-voter-access-denied',
      },
    ])('trims the page to the header basics and the voter-state panel for $label', async ({ response, panel }) => {
      voteService.fetchVote.mockReturnValue(of(namedClosedVote()));
      voteService.getMyVoteResponse.mockReturnValue(of(response));
      queryParamMap.next(convertToParamMap({ tab: 'comments' }));
      const fixture = await setup();

      expect(read(fixture, 'isOutsider')).toBe(true);
      expect(header(fixture).properties['limited']).toBe(true);
      expect(read<{ key: string }[]>(fixture, 'tabs').map((tab) => tab.key)).toEqual(['overview']);
      expect(read(fixture, 'activeTab')).toBe('overview');
      expect(testId(fixture, panel)).not.toBeNull();
      const content = testId(fixture, 'vote-detail-panel-overview');
      expect(content?.hasAttribute('role')).toBe(false);
      expect(content?.hasAttribute('aria-labelledby')).toBe(false);
      expect(content?.classList.contains('lg:col-span-2')).toBe(false);
      expect(content?.parentElement?.classList.contains('lg:grid-cols-3')).toBe(false);
      expect(testId(fixture, 'vote-detail-description')).toBeNull();
      expect(testId(fixture, 'vote-detail-summary')).toBeNull();
      expect(fixture.nativeElement.querySelector('lfx-vote-comment-results')).toBeNull();
      expect(voteService.getVoteResults).not.toHaveBeenCalled();
    });

    it.each([null, makeResponse(IndexedVoteResponseStatus.RESPONDED, { voter_removed: true })])(
      'hides all non-basic metadata in the real header and Vote details for outsider response %j',
      async (response) => {
        voteService.fetchVote.mockReturnValue(of(namedClosedVote()));
        voteService.getMyVoteResponse.mockReturnValue(of(response));
        queryParamMap.next(convertToParamMap({ tab: 'comments' }));
        const fixture = await setup('browser', [VoteDetailHeaderComponent, VoteDetailFactsComponent]);

        expect(testId(fixture, 'vote-detail-header-title')?.textContent).toContain('Synthetic board election');
        expect(testId(fixture, 'vote-detail-header-status')?.textContent).toContain('Ended');
        for (const suffix of ['privacy', 'group', 'method', 'close-date', 'ended-early', 'invited', 'created', 'comments', 'view-results', 'tabs']) {
          expect(testId(fixture, `vote-detail-header-${suffix}`)).toBeNull();
        }
        expect(fixture.nativeElement.querySelector('[data-testid^="vote-detail-facts"]')).toBeNull();
        expect(testId(fixture, response ? 'vote-detail-voter-access-denied' : 'vote-detail-voter-not-participant')).not.toBeNull();
        expect(voteService.getVoteResults).not.toHaveBeenCalled();
      }
    );

    describe.each([PollStatus.ACTIVE, PollStatus.ENDED])('participation lookup failure on a %s vote', (status) => {
      it.each([0, 503])('keeps non-basic details hidden after a %i failure', async (failureStatus) => {
        voteService.fetchVote.mockReturnValue(of(makeVote({ ...namedClosedVote(), status, total_voting_request_invitations: 12 })));
        voteService.getMyVoteResponse.mockReturnValue(httpError(failureStatus));
        queryParamMap.next(convertToParamMap({ tab: 'comments' }));
        const fixture = await setup('browser', [VoteDetailHeaderComponent, VoteDetailFactsComponent]);

        expect(read(fixture, 'accessLoading')).toBe(false);
        expect(read(fixture, 'myResponseError')).toBe(true);
        expect(read(fixture, 'isOutsider')).toBe(false);
        expect(read(fixture, 'showVoteDetails')).toBe(false);
        expect(testId(fixture, 'vote-detail-voter-my-response-error')).not.toBeNull();
        expect(testId(fixture, 'vote-detail-header-title')?.textContent).toContain('Synthetic board election');
        expect(testId(fixture, 'vote-detail-header-status')).not.toBeNull();
        for (const suffix of ['privacy', 'group', 'method', 'close-date', 'ended-early', 'invited', 'created', 'comments', 'view-results', 'tabs']) {
          expect(testId(fixture, `vote-detail-header-${suffix}`)).toBeNull();
        }
        expect(read<{ key: string }[]>(fixture, 'tabs').map((tab) => tab.key)).toEqual(['overview']);
        expect(read(fixture, 'activeTab')).toBe('overview');
        const content = testId(fixture, 'vote-detail-panel-overview');
        expect(content?.hasAttribute('role')).toBe(false);
        expect(content?.hasAttribute('aria-labelledby')).toBe(false);
        expect(content?.classList.contains('lg:col-span-2')).toBe(false);
        expect(content?.parentElement?.classList.contains('lg:grid-cols-3')).toBe(false);
        expect(testId(fixture, 'vote-detail-description')).toBeNull();
        expect(fixture.nativeElement.querySelector('lfx-vote-detail-facts')).toBeNull();
        expect(fixture.nativeElement.textContent).not.toContain('12 invited voters');
        expect(fixture.nativeElement.querySelector('lfx-vote-comment-results')).toBeNull();
        expect(voteService.getVoteResults).not.toHaveBeenCalled();
      });

      it('keeps a verified manager view when the personal response lookup fails', async () => {
        projectService.getProjectStrict.mockReturnValue(of({ writer: true } as Project));
        voteService.fetchVote.mockReturnValue(of(makeVote({ ...namedClosedVote(), status })));
        voteService.getMyVoteResponse.mockReturnValue(httpError(503));
        const fixture = await setup('browser', [VoteDetailHeaderComponent, VoteDetailFactsComponent]);

        expect(read(fixture, 'showVoteDetails')).toBe(true);
        expect(testId(fixture, 'vote-detail-header-tabs')).not.toBeNull();
        expect(testId(fixture, 'vote-detail-description')).not.toBeNull();
        expect(fixture.nativeElement.querySelector('lfx-vote-detail-facts')).not.toBeNull();
        expect(testId(fixture, 'vote-detail-facts-close-date')).not.toBeNull();
        expect(testId(fixture, 'vote-detail-header-meta')).toBeNull();
        expect(voteService.getVoteResults).toHaveBeenCalledWith('vote-1');
      });
    });

    it('keeps the limited header pieces hidden while access is still loading', async () => {
      const myResponse = new Subject<MyVoteResponse | null>();
      voteService.getMyVoteResponse.mockReturnValue(myResponse);
      const fixture = await setup();

      expect(read(fixture, 'accessLoading')).toBe(true);
      expect(header(fixture).properties['limited']).toBe(true);

      myResponse.next(makeResponse(IndexedVoteResponseStatus.RESPONDED));
      myResponse.complete();
      TestBed.tick();
      fixture.detectChanges();

      expect(header(fixture).properties['limited']).toBe(false);
    });

    it('renders no vote metadata in the real header or Vote details while access is still loading', async () => {
      const myResponse = new Subject<MyVoteResponse | null>();
      voteService.fetchVote.mockReturnValue(of(makeVote({ committee_name: 'Synthetic Steering Committee', total_voting_request_invitations: 12 })));
      voteService.getMyVoteResponse.mockReturnValue(myResponse);
      const fixture = await setup('browser', [VoteDetailHeaderComponent, VoteDetailFactsComponent]);

      expect(read(fixture, 'accessLoading')).toBe(true);
      expect(fixture.nativeElement.querySelector('[data-testid^="vote-detail-facts"]')).toBeNull();
      expect(testId(fixture, 'vote-detail-header-meta')).toBeNull();
      expect(fixture.nativeElement.textContent).not.toContain('Synthetic Steering Committee');
      expect(fixture.nativeElement.textContent).not.toContain('12 invited voters');
    });

    // Group, method, close date, countdown, invited voters and the counts appear only in Vote details (#5022).
    it.each([
      { label: 'a manager', writer: true, response: null },
      { label: 'an invited voter', writer: false, response: makeResponse(IndexedVoteResponseStatus.RESPONDED) },
    ])('shows the vote metadata once, in Vote details, for $label', async ({ writer, response }) => {
      projectService.getProjectStrict.mockReturnValue(of({ writer } as Project));
      voteService.fetchVote.mockReturnValue(
        of(
          makeVote({
            committee_name: 'Synthetic Steering Committee',
            poll_type: PollType.GENERIC,
            total_voting_request_invitations: 12,
            poll_questions: [{ question_id: 'question-1', prompt: 'Approve the roadmap?', type: 'single_choice', choices: [] }],
          })
        )
      );
      voteService.getMyVoteResponse.mockReturnValue(of(response));
      const fixture = await setup('browser', [VoteDetailHeaderComponent, VoteDetailFactsComponent]);
      const row = (id: string): string => testId(fixture, `vote-detail-facts-${id}`)?.querySelector('dd')?.textContent?.trim() ?? '';

      expect(read(fixture, 'showVoteDetails')).toBe(true);
      const content = testId(fixture, 'vote-detail-panel-overview');
      expect(content?.classList.contains('lg:col-span-2')).toBe(true);
      expect(content?.parentElement?.classList.contains('lg:grid-cols-3')).toBe(true);
      expect(testId(fixture, 'vote-detail-header-meta')).toBeNull();
      expect(testId(fixture, 'vote-detail-facts-visibility')).toBeNull();
      expect(row('group')).toBe('Synthetic Steering Committee');
      expect(row('method')).toBe('Plurality vote');
      expect(row('close-date')).toMatch(/^Closes /);
      expect(row('invited')).toBe('12 invited voters');
      expect(row('vote-questions')).toBe('1');
      expect(row('comments')).toBe('Active');
      expect(row('comment-prompts')).toBe('1');
      expect(testId(fixture, 'vote-detail-header-privacy')).not.toBeNull();
      const text = fixture.nativeElement.textContent as string;
      expect(text.split('Synthetic Steering Committee')).toHaveLength(2);
    });
  });

  describe('held pseudo-anonymous results (#3916)', () => {
    const heldResults = (): VoteResultsResponse => ({
      poll_results: [],
      comment_results: [],
      num_recipients: 4,
      num_votes_cast: 3,
      poll_end_time: '2026-10-30T16:00:00Z',
      results_held: true,
    });

    beforeEach(() => {
      projectService.getProjectStrict.mockReturnValue(of({ writer: true } as Project));
      voteService.fetchVote.mockReturnValue(of(makeVote({ pseudo_anonymity: true, allow_abstain: true })));
      voteService.getVoteResults.mockReturnValue(of(heldResults()));
    });

    it('shows the held panel on Overview while the vote is open', async () => {
      const fixture = await setup();

      expect(read(fixture, 'resultsHeld')).toBe(true);
      expect(testId(fixture, 'vote-detail-results-held')?.textContent).toContain('Totals appear when voting closes');
      expect(testId(fixture, 'vote-detail-results-held')?.textContent).toContain('Totals, abstentions and comments stay hidden until voting closes.');
      expect(fixture.nativeElement.querySelector('lfx-vote-abstain-result')).toBeNull();
      expect(testId(fixture, 'vote-detail-results-empty')).toBeNull();
    });

    it.each(['2026-10-30T16:00:00Z', ''])('shows each vote fact once on held-results Overview (deadline: %s)', async (endTime) => {
      voteService.fetchVote.mockReturnValue(
        of(
          makeVote({
            pseudo_anonymity: true,
            end_time: endTime,
            committee_name: 'Synthetic Steering Committee',
            poll_type: PollType.GENERIC,
            total_voting_request_invitations: 12,
          })
        )
      );
      const fixture = await setup('browser', [VoteDetailHeaderComponent, VoteDetailFactsComponent]);
      const page = testId(fixture, 'vote-detail-page')!.cloneNode(true) as HTMLElement;
      page.querySelector('[data-testid="vote-detail-summary"]')?.remove();
      // The Voters tab badge carries its own screen-reader text (#4768); the tab strip is not a vote fact.
      page.querySelectorAll('[role="tab"] .sr-only').forEach((el) => el.remove());
      const text = page.textContent?.toLowerCase() ?? '';
      const facts = ['Synthetic Steering Committee', 'Plurality vote', '12 invited voters', 'pseudo-anonymous'];
      const deadline = testId(fixture, 'vote-detail-facts-close-date')
        ?.querySelector('dd')
        ?.textContent?.trim()
        .replace(/^Closes\s+/, '');
      if (endTime) {
        expect(deadline).toBeTruthy();
        facts.push(deadline!);
      } else {
        expect(deadline).toBeUndefined();
      }
      for (const fact of facts) {
        expect.soft(text.split(fact.toLowerCase()), `${fact} appears once outside the summary cards`).toHaveLength(2);
      }
      expect(testId(fixture, 'vote-detail-results-held')).not.toBeNull();
      expect(fixture.nativeElement.querySelector('lfx-vote-abstain-result')).toBeNull();
    });

    it('keeps participation numbers but shows "—" for comments and drops the abstention count from the summary', async () => {
      const fixture = await setup();

      const cards = read<StatCardItem[]>(fixture, 'summaryCards');
      expect(cards).toHaveLength(3);
      expect(cards[0]).toMatchObject({ value: '3 / 4', label: 'Responded', subLine: '75% participation', action: 'responses' });
      expect(cards[1]).toMatchObject({ value: '—', label: 'Comments' });
      // Held comments have nowhere to go, but the participation-only Voters tab stays reachable.
      expect(cards[1].action).toBeUndefined();
      expect(cards[2]).toMatchObject({ value: 1 });
    });

    it.each([PollStatus.ACTIVE, PollStatus.ENDED])('keeps held participation unsplit for %s votes', async (status) => {
      voteService.fetchVote.mockReturnValue(of(makeVote({ pseudo_anonymity: true, allow_abstain: true, status })));
      const fixture = await setup('browser', [StatCardGridComponent]);
      const progress = read<StatCardItem[]>(fixture, 'summaryCards')[0].progress;

      expect(progress).toEqual({
        segments: [{ percentage: 75, className: 'bg-blue-600' }],
        ariaLabel: '3 of 4 eligible voters responded; abstention totals are withheld',
      });
      const bar = fixture.nativeElement.querySelector('[data-testid="vote-detail-summary"] [role="img"]') as HTMLElement;
      expect(bar.getAttribute('aria-label')).toBe(progress?.ariaLabel);
      expect(bar.children).toHaveLength(1);
      expect((bar.firstElementChild as HTMLElement).style.width).toBe('75%');
    });

    it('shows the held panel on Results, with the abstention stat held', async () => {
      queryParamMap.next(convertToParamMap({ tab: 'results' }));
      const fixture = await setup();

      expect(testId(fixture, 'vote-detail-results-held')).not.toBeNull();
      expect(fixture.nativeElement.querySelector('lfx-vote-option-results')).toBeNull();
      const card = fixture.debugElement.query(By.css('lfx-vote-participation-card'));
      expect(card.properties['abstainedHeld']).toBe(true);
      expect(card.properties['showAbstained']).toBe(true);
    });

    it.each([
      { pollType: PollType.MEEK_STV, numWinners: 3, status: PollStatus.ACTIVE, expected: 'Filling 3 seats' },
      { pollType: PollType.MEEK_STV, numWinners: 1, status: PollStatus.ENDED, expected: 'Filling 1 seat' },
      { pollType: PollType.MEEK_STV, numWinners: undefined, status: PollStatus.ACTIVE, expected: null },
      { pollType: PollType.MEEK_STV, numWinners: 0, status: PollStatus.ACTIVE, expected: null },
      { pollType: PollType.INSTANT_RUNOFF_VOTE, numWinners: 3, status: PollStatus.ACTIVE, expected: null },
      { pollType: PollType.CONDORCET_IRV, numWinners: 3, status: PollStatus.ACTIVE, expected: null },
    ])('shows only configured Meek seats beside held Results ($pollType, $numWinners, $status)', async ({ pollType, numWinners, status, expected }) => {
      queryParamMap.next(convertToParamMap({ tab: 'results' }));
      voteService.fetchVote.mockReturnValue(of(makeVote({ poll_type: pollType, num_winners: numWinners, status, pseudo_anonymity: true })));
      const fixture = await setup();
      const seatLine = testId(fixture, 'vote-detail-held-seats');

      if (expected) {
        expect(seatLine?.textContent?.trim()).toBe(expected);
        expect(testId(fixture, 'vote-detail-results-held')?.contains(seatLine)).toBe(true);
      } else {
        expect(seatLine).toBeNull();
      }
      expect(testId(fixture, 'vote-detail-results-held')).not.toBeNull();
      expect(fixture.nativeElement.querySelector('lfx-vote-ranked-question-results')).toBeNull();
      expect(fixture.nativeElement.querySelector('lfx-vote-condorcet-question-results')).toBeNull();
      expect(fixture.nativeElement.querySelector('lfx-vote-abstain-result')).toBeNull();
      expect(read(fixture, 'rankedQuestions')).toEqual([]);
    });

    it('shows the held panel on Comments in place of the comment list', async () => {
      queryParamMap.next(convertToParamMap({ tab: 'comments' }));
      const fixture = await setup();

      expect(testId(fixture, 'vote-detail-comments-held')).not.toBeNull();
      expect(fixture.nativeElement.querySelector('lfx-vote-comment-results')).toBeNull();
    });

    it('shows the held panel, not "No votes", on an ended vote whose totals are still held', async () => {
      voteService.fetchVote.mockReturnValue(of(makeVote({ pseudo_anonymity: true, status: PollStatus.ENDED })));
      const fixture = await setup();

      expect(testId(fixture, 'vote-detail-results-held')?.textContent).toContain('Voting has closed');
      expect(testId(fixture, 'vote-detail-results-held')?.textContent).toContain('Totals are being finalized');
      expect(testId(fixture, 'vote-detail-results-held')?.textContent).not.toContain('Totals appear when voting closes');
      expect(testId(fixture, 'vote-detail-results-empty')).toBeNull();
      expect(read<{ value: string }>(fixture, 'resultsStatusTag').value).toBe('Totals pending');
      expect(testId(fixture, 'vote-detail-overview-callout')).toBeNull();
    });

    it.each(['creator', 'voter'] as const)('keeps held results gated and updates the header tooltip for %s', async (audience) => {
      projectService.getProjectStrict.mockReturnValue(of({ writer: audience === 'creator' } as Project));
      voteService.fetchVote.mockReturnValue(of(makeVote({ pseudo_anonymity: true, status: PollStatus.ENDED })));
      voteService.getMyVoteResponse.mockReturnValue(of(makeResponse(IndexedVoteResponseStatus.RESPONDED)));
      const results = new Subject<VoteResultsResponse>();
      voteService.getVoteResults.mockReturnValue(results);
      const fixture = await setup('browser', [VoteDetailFactsComponent]);

      results.next(heldResults());
      TestBed.tick();
      fixture.detectChanges();
      expect(fixture.debugElement.query(By.css('lfx-vote-detail-header')).properties['resultsHeld']).toBe(true);
      expect(read(fixture, 'resultsHeld')).toBe(true);
      expect(testId(fixture, 'vote-detail-results-held')).not.toBeNull();
      expect(testId(fixture, 'vote-detail-facts-details')).not.toBeNull();
      expect(fixture.nativeElement.querySelector('[data-testid^="vote-detail-facts-visibility"]')).toBeNull();
      expect(testId(fixture, 'vote-detail-facts-comments')?.textContent).toContain('Active');

      results.next(makeMethodResults());
      TestBed.tick();
      fixture.detectChanges();
      expect(fixture.debugElement.query(By.css('lfx-vote-detail-header')).properties['resultsHeld']).toBe(false);
      expect(read(fixture, 'resultsHeld')).toBe(false);
      expect(testId(fixture, 'vote-detail-results-held')).toBeNull();
    });

    it('never reads 100% participation on an open held vote as final', async () => {
      voteService.getVoteResults.mockReturnValue(of({ ...heldResults(), num_votes_cast: 4 }));
      const fixture = await setup();

      expect(read<{ value: string }>(fixture, 'resultsStatusTag').value).toBe('Voting in progress');
    });
  });

  describe('visible active results refresh (#4769)', () => {
    beforeEach(() => {
      vi.useFakeTimers({ toFake: ['Date', 'setInterval', 'clearInterval'] });
      vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('visible');
      projectService.getProjectStrict.mockReturnValue(of({ writer: true } as Project));
      voteService.getVoteResults.mockReturnValue(of(makeMethodResults()));
    });

    afterEach(() => {
      TestBed.resetTestingModule();
      vi.useRealTimers();
      vi.restoreAllMocks();
    });

    it('updates real Overview bars from another response without a local ballot submission', async () => {
      const pending = new Subject<VoteResultsResponse>();
      voteService.getVoteResults.mockReturnValueOnce(of(makeMethodResults())).mockReturnValueOnce(pending);
      const fixture = await setup('browser', [VoteOptionResultsComponent, VoteAbstainResultComponent]);
      expect(testId(fixture, 'vote-detail-overview-option-choice-yes')?.textContent).toContain('2 votes');

      await vi.advanceTimersByTimeAsync(VOTE_DETAIL_RESULTS_POLL_OPTIONS.intervalMs);
      TestBed.tick();
      fixture.detectChanges();
      expect(voteService.getVoteResults).toHaveBeenCalledTimes(2);
      expect(testId(fixture, 'vote-detail-results-loading')).toBeNull();
      expect(testId(fixture, 'vote-detail-overview-option-choice-yes')?.textContent).toContain('2 votes');

      const updated = makeMethodResults();
      updated.num_votes_cast = 4;
      updated.poll_results[0].generic_choice_votes = [
        { choice_id: 'choice-yes', vote_count: 3, percentage: 75 },
        { choice_id: 'choice-no', vote_count: 1, percentage: 25 },
      ];
      pending.next(updated);
      pending.complete();
      TestBed.tick();
      fixture.detectChanges();
      expect(testId(fixture, 'vote-detail-overview-option-choice-yes')?.textContent).toContain('3 votes');
      expect(testId(fixture, 'vote-detail-overview-option-choice-yes')?.querySelector<HTMLElement>('.bg-emerald-500')?.style.width).toBe('75%');
      expect(read<StatCardItem[]>(fixture, 'summaryCards')[0].value).toBe('4 / 4');
    });

    it('does not overlap requests and cancels in-flight reads while hidden or destroyed', async () => {
      const visibility = vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('visible');
      const pending = new Subject<VoteResultsResponse>();
      voteService.getVoteResults.mockReturnValueOnce(of(makeMethodResults())).mockReturnValueOnce(pending);
      const fixture = await setup();
      await vi.advanceTimersByTimeAsync(VOTE_DETAIL_RESULTS_POLL_OPTIONS.intervalMs * 3);
      expect(voteService.getVoteResults).toHaveBeenCalledTimes(2);
      expect(pending.observers).toHaveLength(1);

      visibility.mockReturnValue('hidden');
      document.dispatchEvent(new Event('visibilitychange'));
      expect(pending.observers).toHaveLength(0);
      await vi.advanceTimersByTimeAsync(VOTE_DETAIL_RESULTS_POLL_OPTIONS.intervalMs * 3);
      expect(voteService.getVoteResults).toHaveBeenCalledTimes(2);

      visibility.mockReturnValue('visible');
      document.dispatchEvent(new Event('visibilitychange'));
      TestBed.tick();
      expect(voteService.getVoteResults).toHaveBeenCalledTimes(3);
      fixture.destroy();
      await vi.advanceTimersByTimeAsync(VOTE_DETAIL_RESULTS_POLL_OPTIONS.intervalMs * 3);
      expect(voteService.getVoteResults).toHaveBeenCalledTimes(3);
    });

    it('backs off after errors and recovers without a route reload', async () => {
      vi.spyOn(console, 'error').mockImplementation(() => undefined);
      voteService.getVoteResults.mockReturnValueOnce(httpError(503)).mockReturnValueOnce(httpError(503)).mockReturnValue(of(makeMethodResults()));
      const fixture = await setup('browser', [VoteOptionResultsComponent]);
      expect(testId(fixture, 'vote-detail-results-error')).not.toBeNull();

      await vi.advanceTimersByTimeAsync(VOTE_DETAIL_RESULTS_POLL_OPTIONS.backoffBaseMs);
      expect(voteService.getVoteResults).toHaveBeenCalledTimes(2);
      await vi.advanceTimersByTimeAsync(VOTE_DETAIL_RESULTS_POLL_OPTIONS.backoffBaseMs * 2 - 1);
      expect(voteService.getVoteResults).toHaveBeenCalledTimes(2);
      await vi.advanceTimersByTimeAsync(1);
      TestBed.tick();
      fixture.detectChanges();
      expect(voteService.getVoteResults).toHaveBeenCalledTimes(3);
      expect(testId(fixture, 'vote-detail-results-error')).toBeNull();
      expect(testId(fixture, 'vote-detail-overview-option-choice-yes')?.textContent).toContain('2 votes');
    });

    it.each([503, 401, 403, 404])('keeps an HTTP %s error visible throughout an in-flight background retry', async (status) => {
      vi.spyOn(console, 'error').mockImplementation(() => undefined);
      const metadata = new Subject<Vote>();
      const results = new Subject<VoteResultsResponse>();
      voteService.fetchVote.mockReturnValueOnce(of(makeVote())).mockReturnValueOnce(metadata);
      voteService.getVoteResults.mockReturnValueOnce(httpError(status)).mockReturnValueOnce(results);
      const fixture = await setup('browser', [VoteOptionResultsComponent]);
      expect(testId(fixture, 'vote-detail-results-error')).not.toBeNull();

      await vi.advanceTimersByTimeAsync(VOTE_DETAIL_RESULTS_POLL_OPTIONS.backoffBaseMs);
      TestBed.tick();
      fixture.detectChanges();
      expect(metadata.observers).toHaveLength(1);
      expect(testId(fixture, 'vote-detail-results-error')).not.toBeNull();
      expect(testId(fixture, 'vote-detail-results-loading')).toBeNull();

      metadata.next(makeVote());
      metadata.complete();
      TestBed.tick();
      fixture.detectChanges();
      expect(results.observers).toHaveLength(1);
      expect(testId(fixture, 'vote-detail-results-error')).not.toBeNull();
      expect(testId(fixture, 'vote-detail-results-loading')).toBeNull();

      results.next(makeMethodResults());
      results.complete();
      TestBed.tick();
      fixture.detectChanges();
      expect(testId(fixture, 'vote-detail-results-error')).toBeNull();
      expect(testId(fixture, 'vote-detail-overview-bars')).not.toBeNull();
    });

    it.each([0, 503])('retains the last good results with a stale notice after transient HTTP %s, then recovers', async (status) => {
      vi.spyOn(console, 'error').mockImplementation(() => undefined);
      const pending = new Subject<VoteResultsResponse>();
      voteService.getVoteResults.mockReturnValueOnce(of(makeMethodResults())).mockReturnValueOnce(httpError(status)).mockReturnValueOnce(pending);
      const fixture = await setup('browser', [VoteOptionResultsComponent]);

      await vi.advanceTimersByTimeAsync(VOTE_DETAIL_RESULTS_POLL_OPTIONS.intervalMs);
      TestBed.tick();
      fixture.detectChanges();
      expect(testId(fixture, 'vote-detail-overview-option-choice-yes')?.textContent).toContain('2 votes');
      expect(testId(fixture, 'vote-detail-results-error')).toBeNull();
      expect(testId(fixture, 'vote-detail-results-stale')?.textContent).toContain('Reconnecting automatically');
      expect(read<StatCardItem[]>(fixture, 'summaryCards')[0].value).toBe('3 / 4');

      await vi.advanceTimersByTimeAsync(VOTE_DETAIL_RESULTS_POLL_OPTIONS.backoffBaseMs);
      TestBed.tick();
      fixture.detectChanges();
      expect(testId(fixture, 'vote-detail-results-stale')).not.toBeNull();
      expect(testId(fixture, 'vote-detail-results-loading')).toBeNull();
      pending.next(makeMethodResults());
      pending.complete();
      TestBed.tick();
      fixture.detectChanges();
      expect(testId(fixture, 'vote-detail-results-stale')).toBeNull();
      expect(testId(fixture, 'vote-detail-overview-option-choice-yes')?.textContent).toContain('2 votes');
    });

    it.each([401, 403, 404])('clears previously loaded results after HTTP %s instead of retaining unauthorized data', async (status) => {
      vi.spyOn(console, 'error').mockImplementation(() => undefined);
      voteService.getVoteResults.mockReturnValueOnce(of(makeMethodResults())).mockReturnValueOnce(httpError(status)).mockReturnValue(httpError(503));
      const fixture = await setup('browser', [VoteOptionResultsComponent]);

      await vi.advanceTimersByTimeAsync(VOTE_DETAIL_RESULTS_POLL_OPTIONS.intervalMs);
      TestBed.tick();
      fixture.detectChanges();
      expect(testId(fixture, 'vote-detail-results-error')).not.toBeNull();
      expect(testId(fixture, 'vote-detail-results-stale')).toBeNull();
      expect(testId(fixture, 'vote-detail-overview-bars')).toBeNull();
      await vi.advanceTimersByTimeAsync(VOTE_DETAIL_RESULTS_POLL_OPTIONS.backoffBaseMs);
      TestBed.tick();
      fixture.detectChanges();
      expect(testId(fixture, 'vote-detail-overview-bars')).toBeNull();
    });

    it('retries transient metadata failures without discarding the last good results', async () => {
      vi.spyOn(console, 'error').mockImplementation(() => undefined);
      voteService.fetchVote.mockReturnValueOnce(of(makeVote())).mockReturnValueOnce(httpError(503)).mockReturnValue(of(makeVote()));
      const fixture = await setup('browser', [VoteOptionResultsComponent]);

      await vi.advanceTimersByTimeAsync(VOTE_DETAIL_RESULTS_POLL_OPTIONS.intervalMs);
      TestBed.tick();
      fixture.detectChanges();
      expect(testId(fixture, 'vote-detail-results-stale')).not.toBeNull();
      expect(testId(fixture, 'vote-detail-overview-option-choice-yes')?.textContent).toContain('2 votes');
      expect(voteService.getVoteResults).toHaveBeenCalledTimes(1);
      await vi.advanceTimersByTimeAsync(VOTE_DETAIL_RESULTS_POLL_OPTIONS.backoffBaseMs);
      TestBed.tick();
      fixture.detectChanges();
      expect(testId(fixture, 'vote-detail-results-stale')).toBeNull();
      expect(voteService.getVoteResults).toHaveBeenCalledTimes(2);
    });

    it('cancels a delayed post-ballot metadata reload once the poll accepts newer ended metadata', async () => {
      const pendingMetadata = new Subject<Vote>();
      voteService.fetchVote
        .mockReturnValueOnce(of(makeVote()))
        .mockReturnValueOnce(pendingMetadata)
        .mockReturnValue(of(makeVote({ status: PollStatus.ENDED })));
      const fixture = await setup('browser', [VoteOptionResultsComponent]);

      call(fixture, 'onVoteSubmitted', 'vote-1');
      TestBed.tick();
      expect(pendingMetadata.observers).toHaveLength(1);

      await vi.advanceTimersByTimeAsync(VOTE_DETAIL_RESULTS_POLL_OPTIONS.intervalMs);
      TestBed.tick();
      fixture.detectChanges();
      expect(read<Vote>(fixture, 'vote').status).toBe(PollStatus.ENDED);
      expect(testId(fixture, 'vote-detail-overview-option-choice-yes')?.textContent).toContain('Winner');
      expect(pendingMetadata.observers).toHaveLength(0);

      pendingMetadata.next(makeVote());
      pendingMetadata.complete();
      TestBed.tick();
      fixture.detectChanges();
      expect(read<Vote>(fixture, 'vote').status).toBe(PollStatus.ENDED);
      expect(read(fixture, 'canSendBallots')).toBe(false);
      expect(read<{ value: string }>(fixture, 'resultsStatusTag').value).toBe('Final results');
      const calls = voteService.getVoteResults.mock.calls.length;
      await vi.advanceTimersByTimeAsync(VOTE_DETAIL_RESULTS_POLL_OPTIONS.intervalMs * 3);
      expect(voteService.getVoteResults).toHaveBeenCalledTimes(calls);
    });

    it('detects a remotely ended vote, shows final results, and stops both polling reads', async () => {
      voteService.fetchVote.mockReturnValueOnce(of(makeVote())).mockReturnValue(of(makeVote({ status: PollStatus.ENDED })));
      const fixture = await setup('browser', [VoteOptionResultsComponent]);
      expect(testId(fixture, 'vote-detail-overview-option-choice-yes')?.textContent).not.toContain('Winner');

      await vi.advanceTimersByTimeAsync(VOTE_DETAIL_RESULTS_POLL_OPTIONS.intervalMs);
      TestBed.tick();
      fixture.detectChanges();
      expect(voteService.fetchVote).toHaveBeenLastCalledWith('vote-1', { uncached: true });
      expect(read<Vote>(fixture, 'vote').status).toBe(PollStatus.ENDED);
      expect(read<{ value: string }>(fixture, 'resultsStatusTag').value).toBe('Final results');
      expect(testId(fixture, 'vote-detail-overview-option-choice-yes')?.textContent).toContain('Winner');
      const resultCalls = voteService.getVoteResults.mock.calls.length;
      const metadataCalls = voteService.fetchVote.mock.calls.length;
      await vi.advanceTimersByTimeAsync(VOTE_DETAIL_RESULTS_POLL_OPTIONS.intervalMs * 3);
      expect(voteService.getVoteResults).toHaveBeenCalledTimes(resultCalls);
      expect(voteService.fetchVote).toHaveBeenCalledTimes(metadataCalls);
    });

    it('retries held results after remote closure and stops after final results are released', async () => {
      const held = { ...makeResults(), results_held: true };
      voteService.fetchVote.mockReturnValueOnce(of(makeVote())).mockReturnValue(of(makeVote({ status: PollStatus.ENDED })));
      voteService.getVoteResults.mockReturnValueOnce(of(held)).mockReturnValueOnce(of(held)).mockReturnValue(of(makeMethodResults()));
      const fixture = await setup('browser', [VoteOptionResultsComponent]);

      await vi.advanceTimersByTimeAsync(VOTE_DETAIL_RESULTS_POLL_OPTIONS.intervalMs);
      TestBed.tick();
      fixture.detectChanges();
      expect(testId(fixture, 'vote-detail-results-held')?.textContent).toContain('Totals are being finalized');
      expect(testId(fixture, 'vote-detail-overview-bars')).toBeNull();

      await vi.advanceTimersByTimeAsync(VOTE_DETAIL_RESULTS_POLL_OPTIONS.intervalMs);
      TestBed.tick();
      fixture.detectChanges();
      expect(testId(fixture, 'vote-detail-results-held')).toBeNull();
      expect(testId(fixture, 'vote-detail-overview-option-choice-yes')?.textContent).toContain('Winner');
      const calls = voteService.getVoteResults.mock.calls.length;
      await vi.advanceTimersByTimeAsync(VOTE_DETAIL_RESULTS_POLL_OPTIONS.intervalMs * 3);
      document.dispatchEvent(new Event('visibilitychange'));
      window.dispatchEvent(new Event('focus'));
      expect(voteService.getVoteResults).toHaveBeenCalledTimes(calls);
      expect(voteService.fetchVote).toHaveBeenCalledTimes(2);
    });

    it.each(['overview', 'results'].flatMap((tab) => ['leader', 'tie', 'complete'].map((kind) => ({ tab, kind }))))(
      'keeps retained $kind counts provisional on $tab while a post-closure read is pending',
      async ({ tab, kind }) => {
        const initial = makeMethodResults();
        if (kind === 'tie') {
          initial.num_votes_cast = 2;
          initial.poll_results[0].generic_choice_votes = [
            { choice_id: 'choice-yes', vote_count: 1, percentage: 50 },
            { choice_id: 'choice-no', vote_count: 1, percentage: 50 },
          ];
        } else if (kind === 'complete') {
          initial.num_recipients = 3;
        }
        const pending = new Subject<VoteResultsResponse>();
        voteService.fetchVote.mockReturnValueOnce(of(makeVote())).mockReturnValue(of(makeVote({ status: PollStatus.ENDED })));
        voteService.getVoteResults.mockReturnValueOnce(of(initial)).mockReturnValueOnce(pending);
        queryParamMap.next(convertToParamMap({ tab }));
        const fixture = await setup('browser', [VoteOptionResultsComponent]);

        await vi.advanceTimersByTimeAsync(VOTE_DETAIL_RESULTS_POLL_OPTIONS.intervalMs);
        TestBed.tick();
        fixture.detectChanges();
        const prefix = tab === 'overview' ? 'vote-detail-overview-option-' : 'vote-detail-option-';
        expect(read<Vote>(fixture, 'vote').status).toBe(PollStatus.ENDED);
        expect(read(fixture, 'canSendBallots')).toBe(false);
        expect(read(fixture, 'isVoteClosed')).toBe(false);
        expect(read(fixture, 'optionVariant')).toBe('live');
        expect(read<{ value: string }>(fixture, 'resultsStatusTag').value).toBe('Totals pending');
        expect(testId(fixture, prefix + 'choice-yes')?.textContent).toContain(kind === 'tie' ? '1 vote' : '2 votes');
        expect(fixture.nativeElement.textContent).not.toMatch(/Winner|Tied/);

        pending.next(makeMethodResults());
        pending.complete();
        TestBed.tick();
        fixture.detectChanges();
        expect(read(fixture, 'isVoteClosed')).toBe(true);
        expect(read<{ value: string }>(fixture, 'resultsStatusTag').value).toBe('Final results');
        expect(testId(fixture, prefix + 'choice-yes')?.textContent).toContain('Winner');
      }
    );

    it.each([0, 503])('retains provisional figures and retries HTTP %s during remote closure', async (status) => {
      vi.spyOn(console, 'error').mockImplementation(() => undefined);
      const final = makeMethodResults();
      final.num_votes_cast = 4;
      final.poll_results[0].generic_choice_votes = [
        { choice_id: 'choice-yes', vote_count: 1, percentage: 25 },
        { choice_id: 'choice-no', vote_count: 3, percentage: 75 },
      ];
      voteService.fetchVote.mockReturnValueOnce(of(makeVote())).mockReturnValue(of(makeVote({ status: PollStatus.ENDED })));
      voteService.getVoteResults.mockReturnValueOnce(of(makeMethodResults())).mockReturnValueOnce(httpError(status)).mockReturnValue(of(final));
      const fixture = await setup('browser', [VoteOptionResultsComponent]);

      await vi.advanceTimersByTimeAsync(VOTE_DETAIL_RESULTS_POLL_OPTIONS.intervalMs);
      TestBed.tick();
      fixture.detectChanges();
      expect(testId(fixture, 'vote-detail-overview-option-choice-yes')?.textContent).toContain('2 votes');
      expect(testId(fixture, 'vote-detail-results-stale')).not.toBeNull();
      expect(testId(fixture, 'vote-detail-results-error')).toBeNull();
      expect(fixture.nativeElement.textContent).not.toMatch(/Winner|Tied/);
      expect(read<{ value: string }>(fixture, 'resultsStatusTag').value).toBe('Totals pending');

      await vi.advanceTimersByTimeAsync(VOTE_DETAIL_RESULTS_POLL_OPTIONS.backoffBaseMs);
      TestBed.tick();
      fixture.detectChanges();
      expect(testId(fixture, 'vote-detail-results-stale')).toBeNull();
      expect(testId(fixture, 'vote-detail-overview-option-choice-yes')?.textContent).not.toContain('Winner');
      expect(testId(fixture, 'vote-detail-overview-option-choice-no')?.textContent).toContain('Winner');
      expect(testId(fixture, 'vote-detail-overview-option-choice-no')?.textContent).toContain('3 votes');
      expect(read<{ value: string }>(fixture, 'resultsStatusTag').value).toBe('Final results');
      expect(voteService.getVoteResults).toHaveBeenCalledTimes(3);
      expect(voteService.fetchVote).toHaveBeenCalledTimes(2);
    });

    it('replaces retained figures with a held payload while finalization retries continue', async () => {
      vi.spyOn(console, 'error').mockImplementation(() => undefined);
      const held = { ...makeResults(), results_held: true };
      voteService.fetchVote.mockReturnValueOnce(of(makeVote())).mockReturnValue(of(makeVote({ status: PollStatus.ENDED })));
      voteService.getVoteResults.mockReturnValueOnce(of(makeMethodResults())).mockReturnValueOnce(httpError(503)).mockReturnValue(of(held));
      const fixture = await setup('browser', [VoteOptionResultsComponent, VoteAbstainResultComponent]);

      await vi.advanceTimersByTimeAsync(VOTE_DETAIL_RESULTS_POLL_OPTIONS.intervalMs);
      await vi.advanceTimersByTimeAsync(VOTE_DETAIL_RESULTS_POLL_OPTIONS.backoffBaseMs);
      TestBed.tick();
      fixture.detectChanges();
      expect(testId(fixture, 'vote-detail-results-held')).not.toBeNull();
      expect(testId(fixture, 'vote-detail-overview-bars')).toBeNull();
      expect(testId(fixture, 'vote-detail-overview-abstain')).toBeNull();
      expect(testId(fixture, 'vote-detail-results-stale')).toBeNull();
    });

    it('bounds held finalization reads across focus and visibility events', async () => {
      voteService.fetchVote.mockReturnValueOnce(of(makeVote())).mockReturnValue(of(makeVote({ status: PollStatus.ENDED })));
      voteService.getVoteResults.mockReturnValue(of({ ...makeResults(), results_held: true }));
      const fixture = await setup();

      await vi.advanceTimersByTimeAsync(VOTE_DETAIL_RESULTS_POLL_OPTIONS.intervalMs);
      TestBed.tick();
      for (let attempt = 1; attempt < VOTE_DETAIL_RESULTS_FINALIZATION_MAX_ATTEMPTS; attempt++) {
        document.dispatchEvent(new Event('visibilitychange'));
      }
      expect(voteService.getVoteResults).toHaveBeenCalledTimes(1 + VOTE_DETAIL_RESULTS_FINALIZATION_MAX_ATTEMPTS);
      await vi.advanceTimersByTimeAsync(VOTE_DETAIL_RESULTS_POLL_OPTIONS.intervalMs * 20);
      window.dispatchEvent(new Event('focus'));
      document.dispatchEvent(new Event('visibilitychange'));
      fixture.detectChanges();
      expect(voteService.getVoteResults).toHaveBeenCalledTimes(1 + VOTE_DETAIL_RESULTS_FINALIZATION_MAX_ATTEMPTS);
      expect(testId(fixture, 'vote-detail-results-held')?.textContent).toContain('reload this page');
      expect(testId(fixture, 'vote-detail-overview-bars')).toBeNull();
    });

    it('ends a failed finalization window with a reload error, not a reconnecting notice', async () => {
      vi.spyOn(console, 'error').mockImplementation(() => undefined);
      voteService.fetchVote.mockReturnValueOnce(of(makeVote())).mockReturnValue(of(makeVote({ status: PollStatus.ENDED })));
      voteService.getVoteResults.mockReturnValueOnce(of(makeMethodResults())).mockReturnValue(httpError(503));
      const fixture = await setup('browser', [VoteOptionResultsComponent]);

      await vi.advanceTimersByTimeAsync(VOTE_DETAIL_RESULTS_POLL_OPTIONS.intervalMs);
      TestBed.tick();
      await vi.advanceTimersByTimeAsync(VOTE_DETAIL_RESULTS_POLL_OPTIONS.backoffMaxMs * VOTE_DETAIL_RESULTS_FINALIZATION_MAX_ATTEMPTS);
      TestBed.tick();
      fixture.detectChanges();
      expect(voteService.getVoteResults).toHaveBeenCalledTimes(1 + VOTE_DETAIL_RESULTS_FINALIZATION_MAX_ATTEMPTS);
      expect(testId(fixture, 'vote-detail-results-error')?.textContent).toContain('Try reloading this page');
      expect(testId(fixture, 'vote-detail-results-stale')).toBeNull();
      expect(testId(fixture, 'vote-detail-overview-bars')).toBeNull();
    });

    it.each([401, 403, 404])('clears retained figures and stops finalization recovery on HTTP %s', async (status) => {
      vi.spyOn(console, 'error').mockImplementation(() => undefined);
      voteService.fetchVote.mockReturnValueOnce(of(makeVote())).mockReturnValue(of(makeVote({ status: PollStatus.ENDED })));
      voteService.getVoteResults.mockReturnValueOnce(of(makeMethodResults())).mockReturnValue(httpError(status));
      const fixture = await setup('browser', [VoteOptionResultsComponent]);

      await vi.advanceTimersByTimeAsync(VOTE_DETAIL_RESULTS_POLL_OPTIONS.intervalMs);
      TestBed.tick();
      fixture.detectChanges();
      expect(testId(fixture, 'vote-detail-results-error')).not.toBeNull();
      expect(testId(fixture, 'vote-detail-results-stale')).toBeNull();
      expect(testId(fixture, 'vote-detail-overview-bars')).toBeNull();
      await vi.advanceTimersByTimeAsync(VOTE_DETAIL_RESULTS_POLL_OPTIONS.backoffMaxMs * 2);
      document.dispatchEvent(new Event('visibilitychange'));
      expect(voteService.getVoteResults).toHaveBeenCalledTimes(2);
    });

    it.each(['hidden', 'destroyed', 'route changed'] as const)('cancels a pending finalization read when %s', async (reason) => {
      const visibility = vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('visible');
      const pending = new Subject<VoteResultsResponse>();
      voteService.fetchVote.mockReturnValueOnce(of(makeVote())).mockReturnValue(of(makeVote({ status: PollStatus.ENDED })));
      voteService.getVoteResults
        .mockReturnValueOnce(of(makeMethodResults()))
        .mockReturnValueOnce(of({ ...makeResults(), results_held: true }))
        .mockReturnValue(pending);
      const fixture = await setup();
      await vi.advanceTimersByTimeAsync(VOTE_DETAIL_RESULTS_POLL_OPTIONS.intervalMs);
      TestBed.tick();
      await vi.advanceTimersByTimeAsync(VOTE_DETAIL_RESULTS_POLL_OPTIONS.intervalMs);
      expect(pending.observers).toHaveLength(1);

      if (reason === 'hidden') {
        visibility.mockReturnValue('hidden');
        document.dispatchEvent(new Event('visibilitychange'));
        expect(pending.observers).toHaveLength(0);
        const calls = voteService.getVoteResults.mock.calls.length;
        await vi.advanceTimersByTimeAsync(VOTE_DETAIL_RESULTS_POLL_OPTIONS.intervalMs * 3);
        expect(voteService.getVoteResults).toHaveBeenCalledTimes(calls);
        visibility.mockReturnValue('visible');
        document.dispatchEvent(new Event('visibilitychange'));
        expect(pending.observers).toHaveLength(1);
      } else if (reason === 'destroyed') {
        fixture.destroy();
        expect(pending.observers).toHaveLength(0);
      } else {
        voteService.fetchVote.mockReturnValue(of(makeVote({ uid: 'vote-2' })));
        voteService.getVoteResults.mockReturnValue(of(makeMethodResults()));
        paramMap.next(convertToParamMap({ id: 'vote-2' }));
        TestBed.tick();
        fixture.detectChanges();
        expect(pending.observers).toHaveLength(0);
        expect(read<Vote>(fixture, 'vote').uid).toBe('vote-2');
      }
    });

    it('retries held results when a manager opens an already ended vote', async () => {
      voteService.fetchVote.mockReturnValue(of(makeVote({ status: PollStatus.ENDED })));
      voteService.getVoteResults.mockReturnValueOnce(of({ ...makeResults(), results_held: true })).mockReturnValue(of(makeMethodResults()));
      const fixture = await setup('browser', [VoteOptionResultsComponent]);
      await vi.advanceTimersByTimeAsync(VOTE_DETAIL_RESULTS_POLL_OPTIONS.intervalMs);
      TestBed.tick();
      fixture.detectChanges();
      expect(testId(fixture, 'vote-detail-results-held')).toBeNull();
      expect(testId(fixture, 'vote-detail-overview-option-choice-yes')?.textContent).toContain('Winner');
    });

    it.each([
      { error: new HttpErrorResponse({ status: 503, error: 'private payload' }), status: 503 },
      { error: new Error('private payload'), status: undefined },
    ])('logs only safe HTTP status metadata ($status)', async ({ error, status }) => {
      const log = vi.spyOn(console, 'error').mockImplementation(() => undefined);
      voteService.getVoteResults.mockReturnValue(throwError(() => error));
      await setup();
      expect(log).toHaveBeenCalledWith('Failed to load vote results for detail page', { status });
    });

    it('does not infer an ended vote from an expired results deadline while server status is active', async () => {
      vi.setSystemTime(new Date('2026-10-31T00:00:00Z'));
      const fixture = await setup();
      await vi.advanceTimersByTimeAsync(VOTE_DETAIL_RESULTS_POLL_OPTIONS.intervalMs * 2);
      TestBed.tick();
      expect(read<{ value: string }>(fixture, 'resultsStatusTag').value).toBe('Voting in progress');
      expect(voteService.fetchVote).toHaveBeenCalledTimes(3);
      expect(voteService.getVoteResults).toHaveBeenCalledTimes(3);
    });

    it.each(['hidden', 'destroyed', 'route changed'] as const)('cancels a pending metadata refresh when %s', async (reason) => {
      const visibility = vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('visible');
      const pending = new Subject<Vote>();
      voteService.fetchVote
        .mockReturnValueOnce(of(makeVote()))
        .mockReturnValueOnce(pending)
        .mockReturnValue(of(makeVote({ uid: 'vote-2' })));
      const fixture = await setup();
      await vi.advanceTimersByTimeAsync(VOTE_DETAIL_RESULTS_POLL_OPTIONS.intervalMs * 2);
      expect(pending.observers).toHaveLength(1);
      expect(voteService.fetchVote).toHaveBeenCalledTimes(2);
      expect(voteService.getVoteResults).toHaveBeenCalledTimes(1);

      if (reason === 'hidden') {
        visibility.mockReturnValue('hidden');
        document.dispatchEvent(new Event('visibilitychange'));
      } else if (reason === 'destroyed') {
        fixture.destroy();
      } else {
        paramMap.next(convertToParamMap({ id: 'vote-2' }));
        TestBed.tick();
        fixture.detectChanges();
        expect(read<Vote>(fixture, 'vote').uid).toBe('vote-2');
      }
      expect(pending.observers).toHaveLength(0);
    });

    it('disposes the previous vote loop on route changes', async () => {
      voteService.fetchVote.mockImplementation((uid: string) => of(makeVote({ uid })));
      const fixture = await setup();
      paramMap.next(convertToParamMap({ id: 'vote-2' }));
      TestBed.tick();
      fixture.detectChanges();
      const callsBeforePoll = voteService.getVoteResults.mock.calls.length;
      await vi.advanceTimersByTimeAsync(VOTE_DETAIL_RESULTS_POLL_OPTIONS.intervalMs);
      expect(voteService.getVoteResults.mock.calls.slice(callsBeforePoll)).toEqual([['vote-2']]);
    });

    it('switches to a one-shot result when refreshed metadata marks the vote ended', async () => {
      voteService.fetchVote.mockReturnValueOnce(of(makeVote())).mockReturnValue(of(makeVote({ status: PollStatus.ENDED })));
      const fixture = await setup();
      call(fixture, 'onVoteSubmitted', 'vote-1');
      TestBed.tick();
      fixture.detectChanges();
      const callsAfterClose = voteService.getVoteResults.mock.calls.length;
      await vi.advanceTimersByTimeAsync(VOTE_DETAIL_RESULTS_POLL_OPTIONS.intervalMs * 3);
      expect(voteService.getVoteResults).toHaveBeenCalledTimes(callsAfterClose);
    });

    it.each(['server', 'ended manager', 'closed voter'] as const)('does not poll for %s', async (reader) => {
      if (reader !== 'server') voteService.fetchVote.mockReturnValue(of(makeVote({ status: PollStatus.ENDED })));
      if (reader === 'closed voter') {
        projectService.getProjectStrict.mockReturnValue(of({ writer: false } as Project));
        voteService.getMyVoteResponse.mockReturnValue(of(makeResponse(IndexedVoteResponseStatus.RESPONDED)));
      }
      await setup(reader === 'server' ? 'server' : 'browser');
      const calls = voteService.getVoteResults.mock.calls.length;
      expect(calls).toBe(reader === 'server' ? 0 : 1);
      await vi.advanceTimersByTimeAsync(VOTE_DETAIL_RESULTS_POLL_OPTIONS.intervalMs * 3);
      expect(voteService.getVoteResults).toHaveBeenCalledTimes(calls);
    });
  });

  describe('stable result choice order (#5021)', () => {
    const ballotOrder: [string, number, number][] = [
      ['choice-yes', 88, 87],
      ['choice-no', 7, 7],
    ];
    const reversed = [...ballotOrder].reverse();

    /** The reported card — 101 responses of 120 invited with 6 abstentions — with tally rows in the given order. */
    function reportedResults(tallies: [string, number, number][]): VoteResultsResponse {
      const results = { ...makeMethodResults(), num_recipients: 120, num_votes_cast: 101, num_abstained: 6 };
      results.poll_results[0].generic_choice_votes = tallies.map(([choiceId, voteCount, percentage]) => ({
        choice_id: choiceId,
        vote_count: voteCount,
        percentage,
      }));
      return results;
    }

    /** Option and abstain rows inside a results region, in DOM order: [test id, text, leader-highlighted]. */
    const renderedRows = (fixture: ComponentFixture<VoteDetailComponent>, region: string, prefix: string, abstainId: string): [string, string, boolean][] =>
      Array.from(testId(fixture, region)?.querySelectorAll<HTMLElement>(`[data-testid^="${prefix}"], [data-testid="${abstainId}"]`) ?? [])
        .filter((row) => !row.dataset['testid']?.endsWith('-view-voters'))
        .map((row) => [row.dataset['testid'] ?? '', row.textContent?.replace(/\s+/g, ' ').trim() ?? '', row.querySelector('.bg-blue-500') !== null]);
    const overviewRows = (fixture: ComponentFixture<VoteDetailComponent>) =>
      renderedRows(fixture, 'vote-detail-overview-results', 'vote-detail-overview-option-', 'vote-detail-overview-abstain');

    const refresh = async (fixture: ComponentFixture<VoteDetailComponent>, pending: Subject<VoteResultsResponse>, next: VoteResultsResponse): Promise<void> => {
      await vi.advanceTimersByTimeAsync(VOTE_DETAIL_RESULTS_POLL_OPTIONS.intervalMs);
      pending.next(next);
      pending.complete();
      TestBed.tick();
      fixture.detectChanges();
    };

    beforeEach(() => {
      vi.useFakeTimers({ toFake: ['Date', 'setInterval', 'clearInterval'] });
      vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('visible');
      projectService.getProjectStrict.mockReturnValue(of({ writer: true } as Project));
      voteService.fetchVote.mockReturnValue(of(makeVote({ allow_abstain: true })));
    });

    afterEach(() => {
      TestBed.resetTestingModule();
      vi.useRealTimers();
      vi.restoreAllMocks();
    });

    it('keeps Overview options in ballot order with Abstain last when a refresh reorders the tallies', async () => {
      const reorderedRefresh = new Subject<VoteResultsResponse>();
      const countRefresh = new Subject<VoteResultsResponse>();
      voteService.getVoteResults
        .mockReturnValueOnce(of(reportedResults(ballotOrder)))
        .mockReturnValueOnce(reorderedRefresh)
        .mockReturnValueOnce(countRefresh);
      const fixture = await setup('browser', [VoteOptionResultsComponent, VoteAbstainResultComponent]);
      const reported: [string, string, boolean][] = [
        ['vote-detail-overview-option-choice-yes', 'Yes 88 votes · 87%', true],
        ['vote-detail-overview-option-choice-no', 'No 7 votes · 7%', false],
        ['vote-detail-overview-abstain', 'Abstain 6 abstentions · 6%', false],
      ];
      expect(overviewRows(fixture)).toEqual(reported);

      // Same figures, only the tally rows reversed — the card must not swap Yes and No.
      await refresh(fixture, reorderedRefresh, reportedResults(reversed));
      expect(voteService.getVoteResults).toHaveBeenCalledTimes(2);
      expect(overviewRows(fixture)).toEqual(reported);

      // New counts in reversed tally order: rows stay put while the figures and highlight follow their choices.
      await refresh(
        fixture,
        countRefresh,
        reportedResults([
          ['choice-no', 54, 53],
          ['choice-yes', 41, 41],
        ])
      );
      expect(voteService.getVoteResults).toHaveBeenCalledTimes(3);
      expect(overviewRows(fixture)).toEqual([
        ['vote-detail-overview-option-choice-yes', 'Yes 41 votes · 41%', false],
        ['vote-detail-overview-option-choice-no', 'No 54 votes · 53%', true],
        ['vote-detail-overview-abstain', 'Abstain 6 abstentions · 6%', false],
      ]);
    });

    it('lists the full Results options in ballot order with Abstain last', async () => {
      voteService.getVoteResults.mockReturnValue(of(reportedResults(reversed)));
      queryParamMap.next(convertToParamMap({ tab: 'results' }));
      const fixture = await setup('browser', [VoteOptionResultsComponent, VoteAbstainResultComponent]);

      expect(read(fixture, 'activeTab')).toBe('results');
      expect(renderedRows(fixture, 'vote-detail-results', 'vote-detail-option-', 'vote-detail-option-abstain')).toEqual([
        ['vote-detail-option-choice-yes', 'Yes 88 votes · 87%', true],
        ['vote-detail-option-choice-no', 'No 7 votes · 7%', false],
        ['vote-detail-option-abstain', 'Abstain 6 abstentions · 6%', false],
      ]);
    });
  });

  describe('overview outcome (#6124)', () => {
    const squashed = (el: Element | null | undefined): string => el?.textContent?.replace(/\s+/g, ' ').trim() ?? '';
    const setupOutcome = (): Promise<ComponentFixture<VoteDetailComponent>> =>
      setup('browser', [VoteOverviewOutcomeComponent, VoteOptionResultsComponent, VoteAbstainResultComponent]);
    const outcomes = (fixture: ComponentFixture<VoteDetailComponent>): Map<string, VoteOverviewOutcome> =>
      read<Map<string, VoteOverviewOutcome>>(fixture, 'overviewOutcomes');
    const inner = (fixture: ComponentFixture<VoteDetailComponent>, questionId: string, id: string): string =>
      squashed(testId(fixture, `vote-detail-overview-outcome-${questionId}`)?.querySelector(`[data-testid="vote-overview-outcome-${id}"]`));

    /** A final ranked tally: Yes beats No in round 1, with one abstention. */
    function rankedFinalResults(questionIds: string[] = ['question-1']): VoteResultsResponse {
      const base = makeMethodResults();
      return {
        ...base,
        num_abstained: 1,
        poll_results: questionIds.map((questionId) => ({
          question: { ...base.poll_results[0].question, question_id: questionId, prompt: `Rank ${questionId}` },
          ranked_choice_votes: [
            { choice_id: 'choice-yes', rank_counts: [{ rank: 1, count: 2 }] },
            { choice_id: 'choice-no', rank_counts: [{ rank: 1, count: 1 }] },
          ],
          ranked_choice_winner_info: { poll_choices: [{ choice_id: 'choice-yes', choice_text: 'Yes' }] },
          irv_round_summary: [
            {
              round_number: 1,
              votes: [
                { choice_id: 'choice-yes', vote_count: 2 },
                { choice_id: 'choice-no', vote_count: 1 },
              ],
              total_votes: 3,
              exhausted_votes: 0,
              threshold: 2,
              message: '',
            },
          ],
        })),
      };
    }

    beforeEach(() => {
      projectService.getProjectStrict.mockReturnValue(of({ writer: true } as Project));
    });

    it('shows the winner banner, explanation and standings for an ended Instant Runoff vote', async () => {
      voteService.fetchVote.mockReturnValue(of(makeVote({ poll_type: PollType.INSTANT_RUNOFF_VOTE, status: PollStatus.ENDED, allow_abstain: true })));
      voteService.getVoteResults.mockReturnValue(of(rankedFinalResults()));
      const fixture = await setupOutcome();

      expect(testId(fixture, 'vote-detail-overview-summary-question-1')).toBeNull();
      expect(inner(fixture, 'question-1', 'label')).toBe('Winner');
      expect(inner(fixture, 'question-1', 'names')).toBe('Yes');
      expect(inner(fixture, 'question-1', 'explanation')).toBe('Won a majority of continuing ballots in round 1.');
      expect(testId(fixture, 'vote-overview-outcome-standing-choice-no')).not.toBeNull();
      expect(testId(fixture, 'vote-overview-outcome')?.getAttribute('aria-label')).toBe('Outcome');
      expect(read(fixture, 'resultsStatusTag')).toEqual({ value: 'Final results', severity: 'success', icon: 'fa-light fa-circle-check' });
    });

    it('shows the elected options for an ended Meek STV vote', async () => {
      voteService.fetchVote.mockReturnValue(of(makeVote({ poll_type: PollType.MEEK_STV, status: PollStatus.ENDED })));
      voteService.getVoteResults.mockReturnValue(of(rankedFinalResults()));
      const fixture = await setupOutcome();

      expect(inner(fixture, 'question-1', 'label')).toBe('Elected');
      expect(inner(fixture, 'question-1', 'explanation')).toBe('Elected using Meek STV proportional counting.');
      expect(squashed(testId(fixture, 'vote-overview-outcome-standing-choice-no'))).toContain('Not elected');
    });

    it('names the stored seat count in the Meek STV Overview explanation (#6669)', async () => {
      voteService.fetchVote.mockReturnValue(of(makeVote({ poll_type: PollType.MEEK_STV, status: PollStatus.ENDED, num_winners: 2 })));
      voteService.getVoteResults.mockReturnValue(of(rankedFinalResults()));
      const fixture = await setupOutcome();

      expect(inner(fixture, 'question-1', 'explanation')).toBe('Elected to fill 2 seats using Meek STV proportional counting.');
      expect(testId(fixture, 'vote-detail-overview-seats-question-1')).toBeNull();
    });

    it.each([
      { pollType: PollType.MEEK_STV, numWinners: 3, expected: 'Filling 3 seats' },
      { pollType: PollType.MEEK_STV, numWinners: 1, expected: 'Filling 1 seat' },
      { pollType: PollType.MEEK_STV, numWinners: undefined, expected: null },
      { pollType: PollType.MEEK_STV, numWinners: 0, expected: null },
      { pollType: PollType.INSTANT_RUNOFF_VOTE, numWinners: 3, expected: null },
    ])('keeps seat context on a single-question no-winner Overview ($pollType, $numWinners)', async ({ pollType, numWinners, expected }) => {
      voteService.fetchVote.mockReturnValue(of(makeVote({ poll_type: pollType, num_winners: numWinners, status: PollStatus.ENDED })));
      const results = rankedFinalResults();
      results.poll_results[0].ranked_choice_winner_info = { poll_choices: [] };
      voteService.getVoteResults.mockReturnValue(of(results));
      const fixture = await setupOutcome();

      expect(outcomes(fixture).get('question-1')?.result).toBe('none');
      expect(inner(fixture, 'question-1', 'label')).toBe('No winner');
      expect(inner(fixture, 'question-1', 'explanation')).toBe('');
      const seatLine = testId(fixture, 'vote-detail-overview-seats-question-1');
      if (expected) {
        expect(seatLine?.textContent?.trim()).toBe(expected);
      } else {
        expect(seatLine).toBeNull();
      }
    });

    it.each([
      { pollType: PollType.MEEK_STV, numWinners: 2, expected: 'Filling 2 seats' },
      { pollType: PollType.MEEK_STV, numWinners: 1, expected: 'Filling 1 seat' },
      { pollType: PollType.MEEK_STV, numWinners: undefined, expected: null },
      { pollType: PollType.MEEK_STV, numWinners: 0, expected: null },
      { pollType: PollType.INSTANT_RUNOFF_VOTE, numWinners: 2, expected: null },
    ])('keeps seat context on compact Overview outcomes Meek-only ($pollType, $numWinners)', async ({ pollType, numWinners, expected }) => {
      voteService.fetchVote.mockReturnValue(of(makeVote({ poll_type: pollType, num_winners: numWinners, status: PollStatus.ENDED })));
      voteService.getVoteResults.mockReturnValue(of(rankedFinalResults(['question-1', 'question-2'])));
      const fixture = await setupOutcome();

      for (const questionId of ['question-1', 'question-2']) {
        const outcome = testId(fixture, `vote-detail-overview-outcome-${questionId}`);
        const seatLine = testId(fixture, `vote-detail-overview-seats-${questionId}`);
        expect(outcome).not.toBeNull();
        expect(outcome?.querySelector('[data-testid="vote-overview-outcome-explanation"]')).toBeNull();
        expect(outcome?.querySelector('ol')).toBeNull();
        if (expected) {
          expect(seatLine?.textContent?.trim()).toBe(expected);
          expect(outcome?.parentElement?.contains(seatLine)).toBe(true);
        } else {
          expect(seatLine).toBeNull();
        }
      }
    });

    it('lists one compact line per question and keeps the text line for a question without an outcome', async () => {
      voteService.fetchVote.mockReturnValue(of(makeVote({ poll_type: PollType.INSTANT_RUNOFF_VOTE, status: PollStatus.ENDED })));
      const results = rankedFinalResults(['question-1', 'question-2']);
      results.poll_results[1] = { ...results.poll_results[1], ranked_choice_votes: [], ranked_choice_winner_info: undefined };
      voteService.getVoteResults.mockReturnValue(of(results));
      const fixture = await setupOutcome();

      const compact = testId(fixture, 'vote-detail-overview-outcome-question-1');
      expect(compact?.querySelector('[data-testid="vote-overview-outcome"]')?.getAttribute('aria-label')).toBe('Q1 outcome');
      expect(squashed(compact?.querySelector('lfx-tag'))).toBe('Winner');
      expect(compact?.querySelector('[data-testid="vote-overview-outcome-explanation"]')).toBeNull();
      expect(compact?.querySelector('ol')).toBeNull();
      expect(testId(fixture, 'vote-detail-overview-outcome-question-2')).toBeNull();
      expect(testId(fixture, 'vote-detail-overview-summary-question-2')).not.toBeNull();
      expect([...outcomes(fixture).keys()]).toEqual(['question-1']);
    });

    it('shows abstentions as a text line whose count opens the abstainers on a named vote', async () => {
      voteService.fetchVote.mockReturnValue(
        of(makeVote({ poll_type: PollType.INSTANT_RUNOFF_VOTE, status: PollStatus.ENDED, allow_abstain: true, pseudo_anonymity: false }))
      );
      voteService.getVoteResults.mockReturnValue(of(rankedFinalResults()));
      const fixture = await setupOutcome();
      const abstain = testId(fixture, 'vote-detail-overview-abstain');

      expect(abstain?.tagName).toBe('P');
      expect(squashed(abstain)).toBe('1 abstention · 33%');
      expect(abstain?.querySelector('.bg-slate-300')).toBeNull();
      (testId(fixture, 'vote-detail-overview-abstain-view-voters') as HTMLButtonElement).click();
      expect(router.navigate).toHaveBeenLastCalledWith(
        [],
        expect.objectContaining({ queryParams: { tab: 'voters', voters_choice: 'status:abstained', voters_ballot: null } })
      );
    });

    it.each([
      { name: 'a manager on a pseudo-anonymous vote', writer: true, pseudoAnonymity: true },
      { name: 'an invited voter on a named vote', writer: false, pseudoAnonymity: false },
    ])('shows abstentions as plain text without a voters link for $name', async ({ writer, pseudoAnonymity }) => {
      projectService.getProjectStrict.mockReturnValue(of({ writer } as Project));
      voteService.getMyVoteResponse.mockReturnValue(of(makeResponse(IndexedVoteResponseStatus.RESPONDED)));
      voteService.fetchVote.mockReturnValue(
        of(makeVote({ poll_type: PollType.INSTANT_RUNOFF_VOTE, status: PollStatus.ENDED, allow_abstain: true, pseudo_anonymity: pseudoAnonymity }))
      );
      voteService.getVoteResults.mockReturnValue(of(rankedFinalResults()));
      const fixture = await setupOutcome();
      const abstain = testId(fixture, 'vote-detail-overview-abstain');

      expect(outcomes(fixture).size).toBe(1);
      expect(abstain?.tagName).toBe('P');
      expect(squashed(abstain)).toBe('1 abstention · 33%');
      expect(testId(fixture, 'vote-detail-overview-abstain-view-voters')).toBeNull();
    });

    it('keeps the first-choice line and the live abstain bar on an active ranked vote', async () => {
      voteService.fetchVote.mockReturnValue(of(makeVote({ poll_type: PollType.INSTANT_RUNOFF_VOTE, allow_abstain: true })));
      voteService.getVoteResults.mockReturnValue(of(rankedFinalResults()));
      const fixture = await setupOutcome();

      expect(outcomes(fixture).size).toBe(0);
      expect(squashed(testId(fixture, 'vote-detail-overview-summary-question-1'))).toBe('Most first choices: Yes (2 voters)');
      expect(testId(fixture, 'vote-detail-overview-abstain')?.querySelector('.bg-slate-300')).not.toBeNull();
      expect(read<{ value: string }>(fixture, 'resultsStatusTag').value).toBe('Voting in progress');
    });

    it('keeps the bars and live abstain bar for an ended generic vote, with the final tag', async () => {
      voteService.fetchVote.mockReturnValue(of(makeVote({ status: PollStatus.ENDED, allow_abstain: true })));
      voteService.getVoteResults.mockReturnValue(of({ ...makeMethodResults(), num_abstained: 1 }));
      const fixture = await setupOutcome();

      expect(outcomes(fixture).size).toBe(0);
      expect(testId(fixture, 'vote-detail-overview-bars')).not.toBeNull();
      expect(testId(fixture, 'vote-detail-overview-abstain')?.querySelector('.bg-slate-300')).not.toBeNull();
      expect(read(fixture, 'resultsStatusTag')).toEqual({ value: 'Final results', severity: 'success', icon: 'fa-light fa-circle-check' });
    });

    it('keeps the neutral final tag on an active vote at full participation', async () => {
      voteService.fetchVote.mockReturnValue(of(makeVote()));
      voteService.getVoteResults.mockReturnValue(of({ ...makeMethodResults(), num_votes_cast: 4 }));
      const fixture = await setup();

      expect(read(fixture, 'isVoteClosed')).toBe(true);
      expect(read(fixture, 'resultsStatusTag')).toEqual({ value: 'Final results', severity: 'secondary' });
      const tag = fixture.debugElement.query(By.css('[data-testid="vote-detail-overview-results-status"]'));
      expect(tag.properties['value']).toBe('Final results');
      expect(tag.properties['severity']).toBe('secondary');
      expect(tag.properties['icon']).toBeUndefined();
    });
  });

  describe('overview results summary (#4450)', () => {
    // Render the real option and abstain rows so the bars are asserted, not stubbed.
    const setupOverview = (): Promise<ComponentFixture<VoteDetailComponent>> => setup('browser', [VoteOptionResultsComponent, VoteAbstainResultComponent]);
    const summary = (fixture: ComponentFixture<VoteDetailComponent>): string =>
      testId(fixture, 'vote-detail-overview-summary-question-1')?.textContent?.replace(/\s+/g, ' ').trim() ?? '';
    const optionRow = (fixture: ComponentFixture<VoteDetailComponent>, choiceId: string): string =>
      testId(fixture, `vote-detail-overview-option-${choiceId}`)?.textContent?.replace(/\s+/g, ' ').trim() ?? '';

    beforeEach(() => {
      projectService.getProjectStrict.mockReturnValue(of({ writer: true } as Project));
      voteService.getVoteResults.mockReturnValue(of(makeMethodResults()));
    });

    it('shows a bar per option with count and percentage for a single generic question', async () => {
      const fixture = await setupOverview();
      const overview = testId(fixture, 'vote-detail-overview-bars') as HTMLElement;

      expect(testId(fixture, 'vote-detail-overview-results')?.textContent).toContain('Approve the roadmap?');
      expect(overview.querySelector('lfx-vote-option-results')).not.toBeNull();
      expect(optionRow(fixture, 'choice-yes')).toMatch(/Yes \d+ votes? · \d+%/);
      expect(optionRow(fixture, 'choice-no')).toMatch(/No \d+ votes? · \d+%/);
      expect(summary(fixture)).toBe('');
      expect(fixture.nativeElement.querySelector('lfx-vote-ranked-question-results')).toBeNull();
    });

    it('shows the abstain row alongside the options when abstentions are allowed', async () => {
      voteService.fetchVote.mockReturnValue(of(makeVote({ allow_abstain: true })));
      voteService.getVoteResults.mockReturnValue(of({ ...makeMethodResults(), num_abstained: 1 }));
      const fixture = await setupOverview();

      expect(testId(fixture, 'vote-detail-overview-abstain')).not.toBeNull();
    });

    it('omits the abstain row when abstentions are not allowed and none were cast', async () => {
      voteService.fetchVote.mockReturnValue(of(makeVote({ allow_abstain: false })));
      const fixture = await setupOverview();

      expect(testId(fixture, 'vote-detail-overview-abstain')).toBeNull();
    });

    it('highlights the leader without Winner or Tied tags on an active vote', async () => {
      const fixture = await setupOverview();

      expect(optionRow(fixture, 'choice-yes')).not.toMatch(/Winner|Tied/);
      expect(testId(fixture, 'vote-detail-overview-option-choice-yes')?.querySelector('.bg-blue-500')).toBeTruthy();
    });

    it('preserves long leading-choice text with word-breaking protection', async () => {
      const results = makeMethodResults();
      const label = 'SyntheticPackageIdentifier'.repeat(20);
      results.poll_results[0].question.choices[0].choice_text = label;
      voteService.getVoteResults.mockReturnValue(of(results));
      const fixture = await setupOverview();

      expect(optionRow(fixture, 'choice-yes')).toContain(label);
      expect(testId(fixture, 'vote-detail-overview-option-choice-yes')?.querySelector('span')?.classList).toContain('break-words');
    });

    /** Method results with every option at zero votes and no abstentions. */
    const zeroCountResults = (): VoteResultsResponse => {
      const results = makeMethodResults();
      return {
        ...results,
        num_votes_cast: 0,
        num_abstained: 0,
        poll_results: results.poll_results.map((result) => ({
          ...result,
          generic_choice_votes: result.generic_choice_votes?.map((choice) => ({ ...choice, vote_count: 0, percentage: 0 })),
        })),
      };
    };

    it.each([
      { status: PollStatus.ACTIVE, message: 'No votes recorded yet.' },
      { status: PollStatus.ENDED, message: 'No votes were submitted.' },
    ])('shows the empty state for $status votes without per-question results', async ({ status, message }) => {
      voteService.fetchVote.mockReturnValue(of(makeVote({ status })));
      voteService.getVoteResults.mockReturnValue(of({ ...makeResults(), num_votes_cast: 0 }));
      const fixture = await setupOverview();

      expect(testId(fixture, 'vote-detail-results-empty')?.textContent?.trim()).toBe(message);
    });

    it.each([
      { status: PollStatus.ACTIVE, pollType: PollType.GENERIC, message: 'No votes recorded yet.' },
      { status: PollStatus.ENDED, pollType: PollType.GENERIC, message: 'No votes were submitted.' },
      { status: PollStatus.ACTIVE, pollType: PollType.MAJORITY, message: 'No votes recorded yet.' },
    ])('shows the empty state for $status $pollType votes with zero-count question results', async ({ status, pollType, message }) => {
      voteService.fetchVote.mockReturnValue(of(makeVote({ status, poll_type: pollType })));
      voteService.getVoteResults.mockReturnValue(of(zeroCountResults()));
      const fixture = await setupOverview();

      expect(testId(fixture, 'vote-detail-results-empty')?.textContent?.trim()).toBe(message);
      expect(summary(fixture)).toBe('');
      expect(testId(fixture, 'vote-detail-overview-bars')).toBeNull();
    });

    // A final Majority vote explains its "No winner" on the Overview instead of the bare empty state (#6392).
    it('shows the Majority verdict instead of the empty state for an ended Majority vote with zero-count question results', async () => {
      voteService.fetchVote.mockReturnValue(of(makeVote({ status: PollStatus.ENDED, poll_type: PollType.MAJORITY })));
      voteService.getVoteResults.mockReturnValue(of(zeroCountResults()));
      const fixture = await setupOverview();

      expect(testId(fixture, 'vote-detail-results-empty')).toBeNull();
      expect(testId(fixture, 'vote-detail-overview-bars')).not.toBeNull();
      expect(read<Map<string, VoteMajorityQuestionOutcome>>(fixture, 'majorityOutcomes').get('question-1')).toMatchObject({
        result: 'none',
        reason: 'no_votes',
      });
    });

    it.each([
      { status: PollStatus.ACTIVE, pollType: PollType.GENERIC },
      { status: PollStatus.ENDED, pollType: PollType.GENERIC },
      { status: PollStatus.ACTIVE, pollType: PollType.MAJORITY },
      { status: PollStatus.ENDED, pollType: PollType.MAJORITY },
    ])('describes abstention-only $pollType results without denying recorded responses on an $status vote', async ({ status, pollType }) => {
      voteService.fetchVote.mockReturnValue(of(makeVote({ status, poll_type: pollType, pseudo_anonymity: false, allow_abstain: true })));
      const results = makeMethodResults();
      voteService.getVoteResults.mockReturnValue(
        of({
          ...results,
          num_votes_cast: 2,
          num_abstained: 2,
          poll_results: results.poll_results.map((result) => ({
            ...result,
            generic_choice_votes: result.generic_choice_votes?.map((choice) => ({ ...choice, vote_count: 0, percentage: 0 })),
          })),
        })
      );
      const fixture = await setupOverview();

      expect(optionRow(fixture, 'choice-yes')).toMatch(/Yes 0 votes · 0%/);
      expect(testId(fixture, 'vote-detail-overview-abstain')?.textContent).toContain('2');
      expect(testId(fixture, 'vote-detail-results-empty')).toBeNull();
      expect(read<StatCardItem[]>(fixture, 'summaryCards')[0]).toMatchObject({ value: '2 / 4', subLine: '50% participation · 2 abstentions' });
    });

    // A Majority vote with no quorum or threshold is judged like PCC: the leader wins (#6392).
    it.each([PollType.GENERIC, PollType.MAJORITY])('shows the closed %s winner with a green bar and Winner tag', async (pollType) => {
      voteService.fetchVote.mockReturnValue(of(makeVote({ status: PollStatus.ENDED, poll_type: pollType })));
      const fixture = await setupOverview();

      expect(optionRow(fixture, 'choice-yes')).toContain('Winner');
      expect(testId(fixture, 'vote-detail-overview-option-choice-yes')?.querySelector('.bg-emerald-500')).toBeTruthy();
      expect(optionRow(fixture, 'choice-no')).not.toContain('Winner');
    });

    it('shows tied options with amber bars and Tied tags on a closed vote', async () => {
      voteService.fetchVote.mockReturnValue(of(makeVote({ status: PollStatus.ENDED })));
      const results = makeMethodResults();
      results.poll_results[0].generic_choice_votes = [
        { choice_id: 'choice-yes', vote_count: 2, percentage: 50 },
        { choice_id: 'choice-no', vote_count: 2, percentage: 50 },
      ];
      voteService.getVoteResults.mockReturnValue(of(results));
      const fixture = await setupOverview();

      expect(optionRow(fixture, 'choice-yes')).toContain('Tied');
      expect(optionRow(fixture, 'choice-no')).toContain('Tied');
      expect(testId(fixture, 'vote-detail-overview-option-choice-no')?.querySelector('.bg-amber-500')).toBeTruthy();
    });

    it.each([PollType.GENERIC, PollType.MAJORITY])('shows the 40-percent %s leader with its share and the other options', async (pollType) => {
      voteService.fetchVote.mockReturnValue(of(makeVote({ status: PollStatus.ENDED, poll_type: pollType })));
      const results = makeMethodResults();
      results.num_recipients = 10;
      results.num_votes_cast = 10;
      results.poll_results[0].question.choices.push({ choice_id: 'choice-later', choice_text: 'Later' });
      results.poll_results[0].generic_choice_votes = [
        { choice_id: 'choice-yes', vote_count: 4, percentage: 40 },
        { choice_id: 'choice-no', vote_count: 3, percentage: 30 },
        { choice_id: 'choice-later', vote_count: 3, percentage: 30 },
      ];
      voteService.getVoteResults.mockReturnValue(of(results));
      const fixture = await setupOverview();

      expect(optionRow(fixture, 'choice-yes')).toContain('4 votes · 40%');
      expect(optionRow(fixture, 'choice-no')).toContain('3 votes · 30%');
      expect(optionRow(fixture, 'choice-later')).toContain('3 votes · 30%');
    });

    it('keeps the text summary and no bars for a multi-question vote', async () => {
      const results = makeMethodResults();
      results.poll_results = [
        results.poll_results[0],
        { ...results.poll_results[0], question: { ...results.poll_results[0].question, question_id: 'question-2', prompt: 'Second?' } },
      ];
      voteService.getVoteResults.mockReturnValue(of(results));
      const fixture = await setupOverview();

      expect(testId(fixture, 'vote-detail-overview-bars')).toBeNull();
      expect(testId(fixture, 'vote-detail-overview-summary-question-2')).not.toBeNull();
      expect(testId(fixture, 'vote-detail-overview-full-results')).not.toBeNull();
    });

    it.each([
      { ranked: false, abstentionOnly: false },
      { ranked: false, abstentionOnly: true },
      { ranked: true, abstentionOnly: false },
      { ranked: true, abstentionOnly: true },
    ])('includes one abstain row in a fallback summary (ranked: $ranked, abstention-only: $abstentionOnly)', async ({ ranked, abstentionOnly }) => {
      voteService.fetchVote.mockReturnValue(of(makeVote({ poll_type: ranked ? PollType.CONDORCET_IRV : PollType.GENERIC, allow_abstain: false })));
      const results = makeMethodResults();
      results.num_abstained = 2;
      if (abstentionOnly) {
        results.num_votes_cast = 2;
        results.poll_results[0].generic_choice_votes = results.poll_results[0].generic_choice_votes?.map((row) => ({ ...row, vote_count: 0, percentage: 0 }));
        results.poll_results[0].ranked_choice_votes = [];
      }
      if (!ranked) {
        results.poll_results.push({ ...results.poll_results[0], question: { ...results.poll_results[0].question, question_id: 'question-2' } });
      }
      voteService.getVoteResults.mockReturnValue(of(results));
      const fixture = await setupOverview();

      expect(testId(fixture, 'vote-detail-overview-bars')).toBeNull();
      expect(fixture.nativeElement.querySelectorAll('[data-testid="vote-detail-overview-abstain"]')).toHaveLength(1);
      expect(testId(fixture, 'vote-detail-overview-abstain')?.textContent).toContain('2 abstentions');
      expect(testId(fixture, 'vote-detail-overview-full-results')).not.toBeNull();
      expect(testId(fixture, 'vote-detail-results-empty')).toBeNull();
    });
    it('summarizes a ranked vote by first choices', async () => {
      voteService.fetchVote.mockReturnValue(of(makeVote({ poll_type: PollType.CONDORCET_IRV })));
      const fixture = await setupOverview();

      expect(summary(fixture)).toBe('Most first choices: Yes (2 voters)');
      expect(testId(fixture, 'vote-detail-overview-bars')).toBeNull();
      expect(fixture.nativeElement.querySelector('lfx-vote-ranked-question-results')).toBeNull();
    });

    it('shows only the held panel on a held pseudo-anonymous vote', async () => {
      voteService.fetchVote.mockReturnValue(of(makeVote({ pseudo_anonymity: true })));
      voteService.getVoteResults.mockReturnValue(of({ ...makeMethodResults(), results_held: true }));
      const fixture = await setupOverview();

      expect(testId(fixture, 'vote-detail-results-held')).not.toBeNull();
      expect(summary(fixture)).toBe('');
      expect(testId(fixture, 'vote-detail-overview-bars')).toBeNull();
      expect(testId(fixture, 'vote-detail-overview-abstain')).toBeNull();
      expect(testId(fixture, 'vote-detail-overview-results')?.textContent).not.toContain('Approve the roadmap?');
    });

    it('still tells a participant their vote is included', async () => {
      projectService.getProjectStrict.mockReturnValue(of({ writer: false } as Project));
      voteService.fetchVote.mockReturnValue(of(makeVote({ status: PollStatus.ENDED })));
      voteService.getMyVoteResponse.mockReturnValue(of(makeResponse(IndexedVoteResponseStatus.RESPONDED)));
      const fixture = await setupOverview();

      expect(testId(fixture, 'vote-detail-you-voted')?.textContent?.trim()).toBe('Your vote is included in these results.');
      expect(optionRow(fixture, 'choice-yes')).toContain('Winner');
    });

    it('opens the Results tab from "View full results"', async () => {
      const fixture = await setupOverview();
      const button = fixture.debugElement.query(By.css('[data-testid="vote-detail-overview-full-results"]'));

      expect(button.nativeElement.getAttribute('label')).toBe('View full results');
      button.triggerEventHandler('onClick', undefined);
      expect(router.navigate).toHaveBeenLastCalledWith([], expect.objectContaining({ queryParams: expect.objectContaining({ tab: 'results' }) }));
    });
  });

  describe('Majority results (#6392)', () => {
    const squash = (el: Element | null | undefined): string => el?.textContent?.replace(/\s+/g, ' ').trim() ?? '';
    const setupMajority = (): Promise<ComponentFixture<VoteDetailComponent>> =>
      setup('browser', [
        VoteOptionResultsComponent,
        VoteAbstainResultComponent,
        VoteMajorityQuorumComponent,
        VoteMajorityOutcomeComponent,
        VoteOverviewOutcomeComponent,
      ]);
    const majorityVote = (overrides: Partial<Vote> = {}): Vote =>
      makeVote({ poll_type: PollType.MAJORITY, status: PollStatus.ENDED, quorum_percentage: 50, winning_threshold_percentage: 50, ...overrides });
    /** 4 invited, 3 voted by default: Yes=2, No=1 → Yes holds 67% of the votes cast for an option. */
    const majorityResults = (yes = 2, no = 1, cast = 3, recipients = 4): VoteResultsResponse => {
      const results = makeMethodResults();
      results.num_votes_cast = cast;
      results.num_recipients = recipients;
      results.poll_results[0].generic_choice_votes = [
        { choice_id: 'choice-yes', vote_count: yes, percentage: 0 },
        { choice_id: 'choice-no', vote_count: no, percentage: 0 },
      ];
      return results;
    };
    const resultsRow = (fixture: ComponentFixture<VoteDetailComponent>, choiceId: string): string => squash(testId(fixture, `vote-detail-option-${choiceId}`));
    const overviewRow = (fixture: ComponentFixture<VoteDetailComponent>, choiceId: string): string =>
      squash(testId(fixture, `vote-detail-overview-option-${choiceId}`));
    const verdict = (fixture: ComponentFixture<VoteDetailComponent>): string => squash(testId(fixture, 'vote-majority-outcome-question-1'));
    const methodNote = (fixture: ComponentFixture<VoteDetailComponent>): string => squash(testId(fixture, 'vote-detail-results-majority-method'));
    /** The one-question Overview verdict banner (#6487). */
    const overviewBanner = (fixture: ComponentFixture<VoteDetailComponent>): HTMLElement | null => testId(fixture, 'vote-detail-overview-outcome-question-1');
    const bannerPart = (fixture: ComponentFixture<VoteDetailComponent>, part: 'label' | 'names' | 'explanation'): string =>
      squash(overviewBanner(fixture)?.querySelector(`[data-testid="vote-overview-outcome-${part}"]`));

    beforeEach(() => {
      projectService.getProjectStrict.mockReturnValue(of({ writer: true } as Project));
      voteService.getVoteResults.mockReturnValue(of(majorityResults()));
    });

    describe('Results tab', () => {
      beforeEach(() => queryParamMap.next(convertToParamMap({ tab: 'results' })));

      it('shows quorum met, the Winner tag and the verdict when quorum and threshold are met', async () => {
        voteService.fetchVote.mockReturnValue(of(majorityVote()));
        const fixture = await setupMajority();

        expect(squash(testId(fixture, 'vote-majority-quorum-status'))).toBe('Quorum met (75% turnout, 50% required)');
        expect(squash(testId(fixture, 'vote-majority-quorum-rules'))).toBe('Quorum: 50% · Winning threshold: 50% or more');
        expect(resultsRow(fixture, 'choice-yes')).toContain('Winner');
        expect(verdict(fixture)).toBe('Yes won with 2 votes · 67% of votes cast for an option (needs 50% or more)');
        expect(methodNote(fixture)).toBe(
          'A Majority vote counts if at least 50% of eligible voters take part, and the leading option wins if it has 50% or more of the votes cast for an option; equal leaders meeting the threshold tie.'
        );
      });

      it('shows no Winner tag and the reason when quorum is missed', async () => {
        voteService.fetchVote.mockReturnValue(of(majorityVote({ quorum_percentage: 100 })));
        const fixture = await setupMajority();

        expect(squash(testId(fixture, 'vote-majority-quorum-status'))).toBe('Quorum not met (75% turnout, 100% required)');
        expect(squash(testId(fixture, 'vote-majority-quorum-note'))).toBe("The vote didn't reach quorum, so no option wins.");
        expect(resultsRow(fixture, 'choice-yes')).not.toContain('Winner');
        expect(verdict(fixture)).toBe('No winner — Quorum not met');
      });

      it('shows no Winner tag when the leader misses the threshold', async () => {
        voteService.fetchVote.mockReturnValue(of(majorityVote({ winning_threshold_percentage: 75 })));
        const fixture = await setupMajority();

        expect(resultsRow(fixture, 'choice-yes')).not.toContain('Winner');
        expect(verdict(fixture)).toBe('No winner — Yes led with 67%, below the 75% threshold');
      });

      it('tags a tie that meets the threshold', async () => {
        voteService.fetchVote.mockReturnValue(of(majorityVote()));
        voteService.getVoteResults.mockReturnValue(of(majorityResults(2, 2, 4, 4)));
        const fixture = await setupMajority();

        expect(resultsRow(fixture, 'choice-yes')).toContain('Tied');
        expect(resultsRow(fixture, 'choice-no')).toContain('Tied');
        expect(verdict(fixture)).toBe('Yes and No tied with 2 votes each · 50% of votes cast for an option (needs 50% or more)');
      });

      it('shows live turnout against the quorum and no verdict while the vote is open, even at full turnout', async () => {
        voteService.fetchVote.mockReturnValue(of(majorityVote({ status: PollStatus.ACTIVE })));
        voteService.getVoteResults.mockReturnValue(of(majorityResults(3, 1, 4, 4)));
        const fixture = await setupMajority();

        expect(squash(testId(fixture, 'vote-majority-quorum-status'))).toBe('Quorum reached so far (100% turnout, 50% required)');
        expect(resultsRow(fixture, 'choice-yes')).not.toContain('Winner');
        expect(testId(fixture, 'vote-majority-outcome-question-1')).toBeNull();
        expect(read(fixture, 'overviewSummary')).toEqual([expect.objectContaining({ text: 'Yes leads with 75%' })]);
      });

      it('says quorum is not reached yet on an open vote below it', async () => {
        voteService.fetchVote.mockReturnValue(of(majorityVote({ status: PollStatus.ACTIVE, quorum_percentage: 75 })));
        voteService.getVoteResults.mockReturnValue(of(majorityResults(1, 0, 1, 4)));
        const fixture = await setupMajority();

        expect(squash(testId(fixture, 'vote-majority-quorum-status'))).toBe('Quorum not reached yet (25% turnout, 75% required)');
      });

      it('keeps turnout but no leader lines or verdict while secret-ballot results are held (#6486)', async () => {
        voteService.fetchVote.mockReturnValue(of(majorityVote({ pseudo_anonymity: true })));
        voteService.getVoteResults.mockReturnValue(of({ ...makeResults(), results_held: true }));
        const fixture = await setupMajority();

        expect(squash(testId(fixture, 'vote-majority-quorum-rules'))).toBe('Quorum: 50% · Winning threshold: 50% or more');
        expect(squash(testId(fixture, 'vote-majority-quorum-status'))).toBe('Quorum reached so far (75% turnout, 50% required)');
        expect(testId(fixture, 'vote-majority-quorum-voters-needed')).toBeNull();
        expect(testId(fixture, 'vote-majority-quorum-leaders')).toBeNull();
        expect(testId(fixture, 'vote-majority-quorum-send-reminder')).toBeNull();
        expect(testId(fixture, 'vote-majority-outcome-question-1')).toBeNull();
      });

      it('reads a Majority vote with no stored rules as no quorum and plurality', async () => {
        voteService.fetchVote.mockReturnValue(of(majorityVote({ quorum_percentage: undefined, winning_threshold_percentage: undefined })));
        const fixture = await setupMajority();

        expect(squash(testId(fixture, 'vote-majority-quorum-rules'))).toBe('Quorum: No quorum · Winning threshold: No threshold (most votes wins)');
        expect(verdict(fixture)).toBe('Yes won with 2 votes · 67% of votes cast for an option (most votes wins)');
        expect(methodNote(fixture)).toBe('There is no minimum turnout, and the option with the most votes wins.');
      });

      // #6485: Majority bars use the threshold's base (votes cast for an option), carry a threshold tick, and Abstain is a count.
      it('rebases the bars onto the votes cast for an option, marks the threshold and shows Abstain as a count (#6485)', async () => {
        voteService.fetchVote.mockReturnValue(of(majorityVote({ allow_abstain: true })));
        voteService.getVoteResults.mockReturnValue(of({ ...majorityResults(2, 1, 4, 4), num_abstained: 1 }));
        const fixture = await setupMajority();

        expect(resultsRow(fixture, 'choice-yes')).toContain('2 votes (67%)');
        expect(resultsRow(fixture, 'choice-no')).toContain('1 vote (33%)');
        expect(testId(fixture, 'vote-detail-option-choice-yes-threshold')?.style.left).toBe('50%');
        expect(testId(fixture, 'vote-detail-option-choice-no-threshold')?.style.left).toBe('50%');
        expect(squash(testId(fixture, 'vote-detail-option-threshold-legend'))).toBe('Winning threshold: 50% or more');
        expect(squash(testId(fixture, 'vote-detail-option-abstain'))).toBe('Abstain 1 abstention');
        expect(read<Map<string, VoteMajorityQuestionOutcome>>(fixture, 'majorityOutcomes').get('question-1')?.leaderShare).toBe(67);
      });

      it('uses the same base and tick on the live bars of an open vote (#6485)', async () => {
        voteService.fetchVote.mockReturnValue(of(majorityVote({ status: PollStatus.ACTIVE, allow_abstain: true })));
        voteService.getVoteResults.mockReturnValue(of({ ...majorityResults(2, 1, 4, 5), num_abstained: 1 }));
        const fixture = await setupMajority();

        expect(resultsRow(fixture, 'choice-yes')).toContain('2 votes · 67%');
        expect(testId(fixture, 'vote-detail-option-choice-yes-threshold')?.style.left).toBe('50%');
        expect(squash(testId(fixture, 'vote-detail-option-abstain'))).toBe('Abstain 1 abstention');
      });

      it('draws no tick or legend when the vote has no winning threshold (#6485)', async () => {
        voteService.fetchVote.mockReturnValue(of(majorityVote({ winning_threshold_percentage: undefined })));
        const fixture = await setupMajority();

        expect(testId(fixture, 'vote-detail-option-choice-yes-threshold')).toBeNull();
        expect(testId(fixture, 'vote-detail-option-threshold-legend')).toBeNull();
      });

      it('renders no Majority card for a plurality vote', async () => {
        voteService.fetchVote.mockReturnValue(of(makeVote({ status: PollStatus.ENDED, poll_type: PollType.GENERIC })));
        const fixture = await setupMajority();

        expect(testId(fixture, 'vote-majority-quorum')).toBeNull();
        expect(testId(fixture, 'vote-majority-outcome-question-1')).toBeNull();
        expect(testId(fixture, 'vote-detail-results-majority-method')).toBeNull();
        expect(resultsRow(fixture, 'choice-yes')).toContain('Winner');
      });
    });

    describe('Overview', () => {
      it('shows quorum met with the turnout and the verdict banner above the bars (#6487)', async () => {
        voteService.fetchVote.mockReturnValue(of(majorityVote()));
        const fixture = await setupMajority();
        const card = testId(fixture, 'vote-detail-overview-results');
        const banner = overviewBanner(fixture);
        const firstBar = testId(fixture, 'vote-detail-overview-option-choice-yes');

        expect(squash(card?.querySelector('[data-testid="vote-majority-quorum-status"]'))).toBe('Quorum met (75% turnout, 50% required)');
        expect(squash(card?.querySelector('[data-testid="vote-majority-quorum-rules"]'))).toBe('Quorum: 50% · Winning threshold: 50% or more');
        expect(bannerPart(fixture, 'label')).toBe('Winner');
        expect(bannerPart(fixture, 'names')).toBe('Yes');
        expect(bannerPart(fixture, 'explanation')).toBe('2 votes · 67% of votes cast for an option (needs 50% or more)');
        expect(banner && firstBar && banner.compareDocumentPosition(firstBar) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
        expect(testId(fixture, 'vote-majority-outcome-question-1')).toBeNull();
      });

      it('says no quorum is required when none is set', async () => {
        voteService.fetchVote.mockReturnValue(of(majorityVote({ quorum_percentage: undefined })));
        const fixture = await setupMajority();

        expect(squash(testId(fixture, 'vote-majority-quorum-status'))).toBe('No quorum required (75% turnout)');
      });

      it('shows live turnout against the quorum while the vote is open', async () => {
        voteService.fetchVote.mockReturnValue(of(majorityVote({ status: PollStatus.ACTIVE, quorum_percentage: 75 })));
        voteService.getVoteResults.mockReturnValue(of(majorityResults(1, 0, 1, 4)));
        const fixture = await setupMajority();

        expect(squash(testId(fixture, 'vote-majority-quorum-status'))).toBe('Quorum not reached yet (25% turnout, 75% required)');
        expect(testId(fixture, 'vote-majority-outcome-question-1')).toBeNull();
        expect(overviewBanner(fixture)).toBeNull();
      });

      it('keeps turnout but no leader lines while secret-ballot results are held (#6486)', async () => {
        voteService.fetchVote.mockReturnValue(of(majorityVote({ pseudo_anonymity: true })));
        voteService.getVoteResults.mockReturnValue(of({ ...makeResults(), results_held: true }));
        const fixture = await setupMajority();
        const card = testId(fixture, 'vote-detail-overview-results');

        expect(squash(card?.querySelector('[data-testid="vote-majority-quorum-rules"]'))).toBe('Quorum: 50% · Winning threshold: 50% or more');
        expect(squash(card?.querySelector('[data-testid="vote-majority-quorum-status"]'))).toBe('Quorum reached so far (75% turnout, 50% required)');
        expect(testId(fixture, 'vote-majority-quorum-leaders')).toBeNull();
      });

      it('keeps a count-only Abstain row under the rebased bars of a closed one-question vote (#6485)', async () => {
        voteService.fetchVote.mockReturnValue(of(majorityVote({ allow_abstain: true })));
        voteService.getVoteResults.mockReturnValue(of({ ...majorityResults(2, 1, 4, 4), num_abstained: 1 }));
        const fixture = await setupMajority();
        const abstain = testId(fixture, 'vote-detail-overview-abstain');

        expect(read<Map<string, VoteOverviewOutcome>>(fixture, 'overviewOutcomes').size).toBe(1);
        expect(overviewBanner(fixture)).not.toBeNull();
        expect(bannerPart(fixture, 'explanation')).toBe('2 votes · 67% of votes cast for an option (needs 50% or more)');
        expect(testId(fixture, 'vote-majority-outcome-question-1')).toBeNull();
        expect(overviewRow(fixture, 'choice-yes')).toContain('2 votes · 67%');
        expect(testId(fixture, 'vote-detail-overview-option-choice-yes-threshold')?.style.left).toBe('50%');
        expect(squash(testId(fixture, 'vote-detail-overview-option-threshold-legend'))).toBe('Winning threshold: 50% or more');
        expect(abstain?.querySelector('.bg-slate-300')).toBeNull();
        expect(squash(abstain)).toBe('Abstain 1 abstention');
      });

      it('keeps all-responses percentages and the Abstain bar on a plurality vote with the same tallies (#6485)', async () => {
        voteService.fetchVote.mockReturnValue(of(makeVote({ status: PollStatus.ENDED, poll_type: PollType.GENERIC, allow_abstain: true })));
        voteService.getVoteResults.mockReturnValue(of({ ...majorityResults(2, 1, 4, 4), num_abstained: 1 }));
        const fixture = await setupMajority();
        const abstain = testId(fixture, 'vote-detail-overview-abstain');

        expect(overviewRow(fixture, 'choice-yes')).toContain('2 votes · 50%');
        expect(testId(fixture, 'vote-detail-overview-option-choice-yes-threshold')).toBeNull();
        expect(testId(fixture, 'vote-detail-overview-option-threshold-legend')).toBeNull();
        expect(abstain?.querySelector('.bg-slate-300')).not.toBeNull();
        expect(squash(abstain)).toContain('25%');
      });

      it('reads the rebased share in the summary line of a multi-question open vote (#6485)', async () => {
        voteService.fetchVote.mockReturnValue(of(majorityVote({ status: PollStatus.ACTIVE, allow_abstain: true })));
        const results = { ...majorityResults(2, 1, 4, 5), num_abstained: 1 };
        results.poll_results.push({
          ...results.poll_results[0],
          question: { ...results.poll_results[0].question, question_id: 'question-2', prompt: 'Second?' },
        });
        voteService.getVoteResults.mockReturnValue(of(results));
        const fixture = await setupMajority();

        expect(squash(testId(fixture, 'vote-detail-overview-summary-question-1'))).toBe('Yes leads with 67%');
      });

      it('shows a No winner banner with the short reason and drops the Winner tag when quorum is missed', async () => {
        voteService.fetchVote.mockReturnValue(of(majorityVote({ quorum_percentage: 100 })));
        const fixture = await setupMajority();

        expect(testId(fixture, 'vote-detail-overview-bars')).not.toBeNull();
        expect(overviewRow(fixture, 'choice-yes')).not.toContain('Winner');
        expect(bannerPart(fixture, 'label')).toBe('No winner');
        expect(bannerPart(fixture, 'names')).toBe('Quorum not met');
        expect(overviewBanner(fixture)?.querySelector('[data-testid="vote-overview-outcome-explanation"]')).toBeNull();
      });

      it('lists a Majority outcome per question on a multi-question vote', async () => {
        voteService.fetchVote.mockReturnValue(of(majorityVote({ winning_threshold_percentage: 75 })));
        const results = majorityResults();
        results.poll_results.push({
          ...results.poll_results[0],
          question: { ...results.poll_results[0].question, question_id: 'question-2', prompt: 'Second?' },
        });
        voteService.getVoteResults.mockReturnValue(of(results));
        const fixture = await setupMajority();
        const outcomes = read<Map<string, VoteOverviewOutcome>>(fixture, 'overviewOutcomes');

        expect(outcomes.get('question-1')).toMatchObject({
          result: 'none',
          label: 'No winner',
          explanation: null,
          noWinnerText: 'Yes led with 67%, below the 75% threshold',
          standings: [],
          hiddenCount: 0,
        });
        expect(testId(fixture, 'vote-detail-overview-outcome-question-2')).not.toBeNull();
        expect(testId(fixture, 'vote-detail-overview-summary-question-1')).toBeNull();
      });

      it('shows the No winner verdict instead of the empty state when no ballots were cast', async () => {
        voteService.fetchVote.mockReturnValue(of(majorityVote()));
        voteService.getVoteResults.mockReturnValue(of(majorityResults(0, 0, 0, 4)));
        const fixture = await setupMajority();

        expect(testId(fixture, 'vote-detail-results-empty')).toBeNull();
        expect(testId(fixture, 'vote-detail-overview-bars')).not.toBeNull();
        expect(bannerPart(fixture, 'label')).toBe('No winner');
        expect(bannerPart(fixture, 'names')).toBe('Quorum not met');
      });

      it('lists a No winner outcome per question when no ballots were cast on a multi-question vote', async () => {
        voteService.fetchVote.mockReturnValue(of(majorityVote()));
        const results = majorityResults(0, 0, 0, 4);
        results.poll_results.push({
          ...results.poll_results[0],
          question: { ...results.poll_results[0].question, question_id: 'question-2', prompt: 'Second?' },
        });
        voteService.getVoteResults.mockReturnValue(of(results));
        const fixture = await setupMajority();

        expect(testId(fixture, 'vote-detail-results-empty')).toBeNull();
        expect(read<Map<string, VoteOverviewOutcome>>(fixture, 'overviewOutcomes').get('question-2')).toMatchObject({ result: 'none', label: 'No winner' });
        expect(testId(fixture, 'vote-detail-overview-outcome-question-1')).not.toBeNull();
        expect(testId(fixture, 'vote-detail-overview-outcome-question-2')).not.toBeNull();
      });

      it('keeps the empty state while an open Majority vote has no ballots', async () => {
        voteService.fetchVote.mockReturnValue(of(majorityVote({ status: PollStatus.ACTIVE })));
        voteService.getVoteResults.mockReturnValue(of(majorityResults(0, 0, 0, 4)));
        const fixture = await setupMajority();

        expect(squash(testId(fixture, 'vote-detail-results-empty'))).toBe('No votes recorded yet.');
      });
    });

    describe('live quorum card (#6486)', () => {
      const hoursAhead = (hours: number): string => new Date(Date.now() + hours * 3600 * 1000).toISOString();
      const openVote = (overrides: Partial<Vote> = {}): Vote =>
        majorityVote({ status: PollStatus.ACTIVE, quorum_percentage: 75, end_time: hoursAhead(240), ...overrides });
      const quorumCard = (fixture: ComponentFixture<VoteDetailComponent>): HTMLElement | null => testId(fixture, 'vote-majority-quorum');
      const clickCardReminder = (fixture: ComponentFixture<VoteDetailComponent>): void =>
        (fixture.nativeElement.querySelector('[data-testid="vote-majority-quorum-send-reminder"] button') as HTMLButtonElement).click();

      it.each(['overview', 'results'])('shows voters needed and the leader line on the %s tab', async (tab) => {
        queryParamMap.next(convertToParamMap({ tab }));
        voteService.fetchVote.mockReturnValue(of(openVote()));
        voteService.getVoteResults.mockReturnValue(of(majorityResults(1, 0, 1, 4)));
        const fixture = await setupMajority();

        expect(squash(testId(fixture, 'vote-majority-quorum-voters-needed'))).toBe('2 more voters needed to reach quorum');
        expect(squash(testId(fixture, 'vote-majority-quorum-leaders'))).toBe('Yes leads with 100% of votes cast for an option (needs 50% or more)');
        expect(quorumCard(fixture)?.classList.contains('bg-gray-50')).toBe(true);
      });

      it('keeps the Overview summary and card line on the same option-only base with abstentions (#6485, #6486)', async () => {
        // Yes 3, No 1 and one abstention: both lines use 3 of 4 votes cast for an option (75%), not 3 of 5 responses (60%).
        voteService.fetchVote.mockReturnValue(of(openVote({ quorum_percentage: 50 })));
        voteService.getVoteResults.mockReturnValue(of(majorityResults(3, 1, 5, 6)));
        const fixture = await setupMajority();

        expect(read(fixture, 'overviewSummary')).toEqual([expect.objectContaining({ text: 'Yes leads with 75%' })]);
        expect(squash(testId(fixture, 'vote-majority-quorum-leaders'))).toBe('Yes leads with 75% of votes cast for an option (needs 50% or more)');
      });

      it('opens the reminder dialog from the card', async () => {
        const vote = openVote();
        voteService.fetchVote.mockReturnValue(of(vote));
        voteService.getVoteResults.mockReturnValue(of(majorityResults(1, 0, 1, 4)));
        const fixture = await setupMajority();

        clickCardReminder(fixture);

        expect(dialogService.open).toHaveBeenCalledWith(VoteReminderDialogComponent, expect.objectContaining({ data: { vote } }));
      });

      it('turns amber with the closing label when the deadline is near', async () => {
        voteService.fetchVote.mockReturnValue(of(openVote({ end_time: hoursAhead(2) })));
        voteService.getVoteResults.mockReturnValue(of(majorityResults(1, 0, 1, 4)));
        const fixture = await setupMajority();

        expect(quorumCard(fixture)?.classList.contains('bg-amber-50')).toBe(true);
        expect(squash(testId(fixture, 'vote-majority-quorum-voters-needed'))).toMatch(/^2 more voters needed to reach quorum · Closes (today|tomorrow)$/);
      });

      it('stays neutral with a far deadline', async () => {
        voteService.fetchVote.mockReturnValue(of(openVote()));
        voteService.getVoteResults.mockReturnValue(of(majorityResults(1, 0, 1, 4)));
        const fixture = await setupMajority();

        expect(quorumCard(fixture)?.classList.contains('bg-gray-50')).toBe(true);
        expect(quorumCard(fixture)?.classList.contains('bg-amber-50')).toBe(false);
      });

      it('drops voters needed and the card reminder once quorum is reached', async () => {
        voteService.fetchVote.mockReturnValue(of(openVote({ end_time: hoursAhead(2) })));
        voteService.getVoteResults.mockReturnValue(of(majorityResults(3, 0, 3, 4)));
        const fixture = await setupMajority();

        expect(squash(testId(fixture, 'vote-majority-quorum-status'))).toBe('Quorum reached so far (75% turnout, 75% required)');
        expect(testId(fixture, 'vote-majority-quorum-voters-needed')).toBeNull();
        expect(testId(fixture, 'vote-majority-quorum-send-reminder')).toBeNull();
        expect(quorumCard(fixture)?.classList.contains('bg-amber-50')).toBe(false);
      });

      it('offers no card reminder to a non-manager', async () => {
        projectService.getProjectStrict.mockReturnValue(of({ writer: false } as Project));
        voteService.fetchVote.mockReturnValue(of(openVote()));
        voteService.getVoteResults.mockReturnValue(of(majorityResults(1, 0, 1, 4)));
        const fixture = await setupMajority();

        expect(testId(fixture, 'vote-majority-quorum-send-reminder')).toBeNull();
      });

      it('keeps turnout, voters needed and the card reminder on an open vote with held results', async () => {
        const vote = openVote({ pseudo_anonymity: true, quorum_percentage: 100 });
        voteService.fetchVote.mockReturnValue(of(vote));
        voteService.getVoteResults.mockReturnValue(of({ ...makeResults(), results_held: true }));
        const fixture = await setupMajority();

        expect(squash(testId(fixture, 'vote-majority-quorum-status'))).toBe('Quorum not reached yet (75% turnout, 100% required)');
        expect(squash(testId(fixture, 'vote-majority-quorum-voters-needed'))).toBe('1 more voter needed to reach quorum');
        expect(testId(fixture, 'vote-majority-quorum-leaders')).toBeNull();

        clickCardReminder(fixture);

        expect(dialogService.open).toHaveBeenCalledWith(VoteReminderDialogComponent, expect.objectContaining({ data: { vote } }));
      });
    });
  });
});
