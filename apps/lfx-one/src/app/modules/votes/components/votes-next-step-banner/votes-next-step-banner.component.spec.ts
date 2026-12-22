// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { ComponentFixture, TestBed } from '@angular/core/testing';
import { VOTE_LIST_OUTCOME_STATE, VOTE_LIST_OUTCOME_TAG, VOTE_NEXT_STEP_KIND } from '@lfx-one/shared/constants';
import { PollStatus } from '@lfx-one/shared/enums';
import type { Vote, VoteAwaitingVotesSummary, VoteListOutcomeEntry, VoteNextStep, VoteNextStepRemindMenuRow } from '@lfx-one/shared/interfaces';
import type { MenuItem } from 'primeng/api';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { VotesNextStepBannerComponent } from './votes-next-step-banner.component';

const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;
const NOW = Date.parse('2026-06-01T12:00:00Z');
const at = (offsetMs: number): string => new Date(NOW + offsetMs).toISOString();

const entry = (uid: string, name: string, offsetMs: number, responses: number, invited: number, quorum: number | null = null): VoteAwaitingVotesSummary => ({
  uid,
  name,
  end_time: at(offsetMs),
  responses,
  invited,
  not_responded: invited - responses,
  votes_needed_for_quorum: quorum,
});

const closingSoon = (votes: VoteAwaitingVotesSummary[]): VoteNextStep => ({
  kind: VOTE_NEXT_STEP_KIND.CLOSING_SOON,
  votes,
  turnout: votes.reduce((sum, vote) => ({ responses: sum.responses + vote.responses, invited: sum.invited + vote.invited }), { responses: 0, invited: 0 }),
  notResponded: votes.reduce((sum, vote) => sum + vote.not_responded, 0),
});

const drafts = (count: number, savedAt: string | null): VoteNextStep => ({
  kind: VOTE_NEXT_STEP_KIND.DRAFTS,
  count,
  oldest: { uid: 'draft', name: 'Q1 roadmap priorities', saved_at: savedAt },
});

/** Votes closed one, two, ... days ago, named A, B, ... */
const resultsReady = (count: number): VoteNextStep => ({
  kind: VOTE_NEXT_STEP_KIND.RESULTS_READY,
  votes: Array.from({ length: count }, (_, index) => ({
    uid: `closed-${index}`,
    name: `Vote ${String.fromCharCode(65 + index)}`,
    closed_at: at(-(index + 1) * DAY),
  })),
});

const nextVote: Vote = {
  uid: 'next',
  name: 'Approve the operating budget',
  project_uid: 'synthetic-project',
  status: PollStatus.ACTIVE,
  end_time: at(7 * HOUR),
};

describe('VotesNextStepBannerComponent (#6223)', () => {
  let fixture: ComponentFixture<VotesNextStepBannerComponent>;
  let emitted: {
    startVoting: string[];
    remind: string[];
    extend: VoteAwaitingVotesSummary[];
    retry: number;
    reviewDrafts: number;
    seeResults: (string | null)[];
  };

  const el = (testId: string): HTMLElement | null => fixture.nativeElement.querySelector(`[data-testid="${testId}"]`);
  const text = (testId: string): string => (el(testId)?.textContent ?? '').replace(/\s+/g, ' ').trim();

  const render = async (step: VoteNextStep): Promise<void> => {
    fixture.componentRef.setInput('step', step);
    await fixture.whenStable();
  };

  beforeEach(async () => {
    await TestBed.configureTestingModule({ imports: [VotesNextStepBannerComponent] }).compileComponents();
    fixture = TestBed.createComponent(VotesNextStepBannerComponent);
    fixture.componentRef.setInput('nowMs', NOW);
    fixture.componentRef.setInput('timeZone', 'UTC');
    emitted = { startVoting: [], remind: [], extend: [], retry: 0, reviewDrafts: 0, seeResults: [] };
    fixture.componentInstance.startVoting.subscribe((uid) => emitted.startVoting.push(uid));
    fixture.componentInstance.remind.subscribe((uid) => emitted.remind.push(uid));
    fixture.componentInstance.extend.subscribe((vote) => emitted.extend.push(vote));
    fixture.componentInstance.retry.subscribe(() => emitted.retry++);
    fixture.componentInstance.reviewDrafts.subscribe(() => emitted.reviewDrafts++);
    fixture.componentInstance.seeResults.subscribe((uid) => emitted.seeResults.push(uid));
  });

  afterEach(() => vi.restoreAllMocks());

  it('is a polite live region', async () => {
    await render({ kind: VOTE_NEXT_STEP_KIND.ME_CAUGHT_UP, openCount: 2 });
    expect(el('votes-next-step')?.getAttribute('role')).toBe('status');
    expect(el('votes-next-step')?.getAttribute('aria-live')).toBe('polite');
  });

  describe('Me lens', () => {
    it('says how many open votes need a ballot, names the next one, and starts voting on it', async () => {
      await render({ kind: VOTE_NEXT_STEP_KIND.ME_PENDING, needsVote: 3, openCount: 5, nextVote });

      expect(text('votes-next-step-heading')).toBe('3 of 5 open votes need your vote');
      expect(text('votes-next-step-detail')).toBe('Next up: Approve the operating budget, closes in 7h');
      expect(el('votes-next-step-detail')?.querySelector('.font-medium')?.textContent).toBe('Approve the operating budget');
      expect(el('votes-next-step-ring')?.getAttribute('aria-label')).toBe('Voted on 2 of 5 open votes');

      el('votes-next-step-start-voting')?.click();
      expect(emitted.startVoting).toEqual(['next']);
    });

    it('uses the singular for one vote, and offers no Start voting without a vote to name', async () => {
      await render({ kind: VOTE_NEXT_STEP_KIND.ME_PENDING, needsVote: 1, openCount: 1, nextVote: null });

      expect(text('votes-next-step-heading')).toBe('1 of 1 open vote needs your vote');
      expect(el('votes-next-step-detail')).toBeNull();
      expect(el('votes-next-step-start-voting')).toBeNull();
    });

    it('says the viewer is caught up', async () => {
      await render({ kind: VOTE_NEXT_STEP_KIND.ME_CAUGHT_UP, openCount: 2 });

      expect(text('votes-next-step-heading')).toBe("You're all caught up");
      expect(text('votes-next-step-detail')).toBe('Nothing open is waiting for your ballot.');
      expect(el('votes-next-step')?.getAttribute('data-kind')).toBe(VOTE_NEXT_STEP_KIND.ME_CAUGHT_UP);
    });
  });

  describe('closing soon', () => {
    it.each([
      [3, ' · 3 more needed for quorum'],
      [null, ''],
    ])('names one vote with its missing voters, turnout and quorum need (%s), with Extend and Remind', async (quorum, quorumText) => {
      const only = entry('budget', 'Approve the 2027 budget', 7 * HOUR, 9, 14, quorum);
      await render(closingSoon([only]));

      expect(text('votes-next-step-heading')).toBe('Approve the 2027 budget closes in 7h');
      expect(text('votes-next-step-detail')).toBe(`5 of 14 invited voters haven't voted · 64% turnout${quorumText}`);
      expect(el('votes-next-step-ring')?.getAttribute('aria-label')).toBe('64% turnout');
      expect(text('votes-next-step-remind')).toBe('Remind 5 voters');

      el('votes-next-step-remind')?.click();
      el('votes-next-step-extend')?.click();
      expect(emitted.remind).toEqual(['budget']);
      expect(emitted.extend).toEqual([only]);
    });

    it('names the first two of several votes and asks which one to remind, with no Extend', async () => {
      const votes = [
        entry('a', 'Approve the 2027 budget', 7 * HOUR, 9, 14),
        entry('b', 'Elect the TSC chair', 2 * DAY, 6, 19),
        entry('c', 'Adopt the code of conduct', 3 * DAY, 2, 8),
      ];
      await render(closingSoon(votes));

      expect(text('votes-next-step-heading')).toBe('3 votes close within 3 days and are still missing voters');
      expect(text('votes-next-step-detail')).toBe("Approve the 2027 budget, Elect the TSC chair and 1 more · 24 voters haven't voted");
      // Long names may truncate the line above 641px, so its full text is the title.
      expect(el('votes-next-step-detail')?.getAttribute('title')).toBe("Approve the 2027 budget, Elect the TSC chair and 1 more · 24 voters haven't voted");
      expect([...(el('votes-next-step-detail')?.querySelectorAll('.font-medium') ?? [])].map((node) => node.textContent)).toEqual([
        'Approve the 2027 budget',
        'Elect the TSC chair',
      ]);
      expect(el('votes-next-step-extend')).toBeNull();

      const rows = fixture.componentInstance['remindMenuItems']() as (MenuItem & VoteNextStepRemindMenuRow)[];
      expect(rows.map((row) => [row.label, row.detail, row.testId])).toEqual([
        ['Approve the 2027 budget', "5 haven't voted · closes in 7h", 'votes-next-step-remind-a'],
        ['Elect the TSC chair', "13 haven't voted · closes in 2 days", 'votes-next-step-remind-b'],
        ['Adopt the code of conduct', "6 haven't voted · closes in 3 days", 'votes-next-step-remind-c'],
      ]);
      rows[1].command?.({});
      expect(emitted.remind).toEqual(['b']);
    });

    it('opens the Remind menu from its trigger and tracks aria-expanded', async () => {
      await render(closingSoon([entry('a', 'Vote A', HOUR, 1, 4), entry('b', 'Vote B', 2 * HOUR, 1, 4)]));
      const menu = fixture.componentInstance['remindMenu']()!;
      const toggle = vi.spyOn(menu, 'toggle').mockImplementation(() => undefined);
      const trigger = el('votes-next-step-remind')!;

      trigger.click();
      expect(toggle).toHaveBeenCalledTimes(1);
      expect(emitted.remind).toEqual([]);

      fixture.componentInstance['onRemindMenuShow']();
      await fixture.whenStable();
      expect(trigger.querySelector('button')?.getAttribute('aria-expanded')).toBe('true');
      fixture.componentInstance['onRemindMenuHide']();
      await fixture.whenStable();
      expect(trigger.querySelector('button')?.getAttribute('aria-expanded')).toBe('false');
    });

    it('returns focus to the Remind button when the menu closes with focus on the page, and leaves focus that moved elsewhere', async () => {
      await render(closingSoon([entry('a', 'Vote A', HOUR, 1, 4), entry('b', 'Vote B', 2 * HOUR, 1, 4)]));
      vi.spyOn(fixture.componentInstance['remindMenu']()!, 'toggle').mockImplementation(() => undefined);
      const button = el('votes-next-step-remind')!.querySelector('button')!;
      el('votes-next-step-remind')!.click();

      (document.activeElement as HTMLElement | null)?.blur();
      fixture.componentInstance['onRemindMenuHide']();
      expect(document.activeElement).toBe(button);

      const elsewhere = document.createElement('input');
      document.body.appendChild(elsewhere);
      try {
        elsewhere.focus();
        fixture.componentInstance['onRemindMenuHide']();
        expect(document.activeElement).toBe(elsewhere);
      } finally {
        elsewhere.remove();
      }
    });

    it('joins exactly two names with "and"', async () => {
      await render(closingSoon([entry('a', 'Vote A', HOUR, 1, 4), entry('b', 'Vote B', 2 * HOUR, 1, 4)]));
      expect(text('votes-next-step-detail')).toBe("Vote A and Vote B · 6 voters haven't voted");
    });
  });

  describe('drafts (#7445)', () => {
    it.each([
      [1, at(-6 * DAY), "1 draft hasn't been sent to voters", 'Oldest: Q1 roadmap priorities · saved 6 days ago'],
      [3, at(-HOUR), "3 drafts haven't been sent to voters", 'Oldest: Q1 roadmap priorities · saved today'],
      [2, null, "2 drafts haven't been sent to voters", 'Oldest: Q1 roadmap priorities'],
    ])('counts %i with the oldest saved at %s, and offers Review drafts', async (count, savedAt, heading, detail) => {
      await render(drafts(count, savedAt));

      expect(text('votes-next-step-heading')).toBe(heading);
      expect(text('votes-next-step-detail')).toBe(detail);
      expect(el('votes-next-step-detail')?.querySelector('.font-medium')?.textContent).toBe('Q1 roadmap priorities');
      expect(el('votes-next-step-ring')).toBeNull();
      expect(el('votes-next-step-icon')?.getAttribute('aria-hidden')).toBe('true');

      expect(text('votes-next-step-review-drafts')).toBe('Review drafts');
      el('votes-next-step-review-drafts')?.click();
      expect(emitted.reviewDrafts).toBe(1);
    });
  });

  describe('results ready (#7445)', () => {
    const { FINAL, HELD, UNAVAILABLE } = VOTE_LIST_OUTCOME_STATE;
    const { PASSED, DID_NOT_PASS, DECIDED } = VOTE_LIST_OUTCOME_TAG;
    const setOutcomes = (...entries: [VoteListOutcomeEntry['state'], VoteListOutcomeEntry['tag']][]): void =>
      fixture.componentRef.setInput(
        'outcomes',
        new Map(entries.map(([state, tag], index) => [`closed-${index}`, { uid: `closed-${index}`, state, tag, tally: null }]))
      );

    it.each([
      [FINAL, PASSED, 'Results are ready for 1 vote', 'Vote A passed · closed 1 day ago'],
      [FINAL, DID_NOT_PASS, 'Results are ready for 1 vote', 'Vote A did not pass · closed 1 day ago'],
      [FINAL, DECIDED, 'Results are ready for 1 vote', 'Vote A decided · closed 1 day ago'],
      [FINAL, null, 'Results are ready for 1 vote', 'Vote A · closed 1 day ago'],
      [UNAVAILABLE, null, '1 vote closed recently', 'Vote A · closed 1 day ago'],
    ])('names one vote with a %s outcome tagged %s, and See results opens it', async (state, tag, heading, detail) => {
      setOutcomes([state, tag]);
      await render(resultsReady(1));

      expect(text('votes-next-step-heading')).toBe(heading);
      expect(text('votes-next-step-detail')).toBe(detail);
      expect(el('votes-next-step-icon')).not.toBeNull();
      expect(text('votes-next-step-see-results')).toBe('See results');
      el('votes-next-step-see-results')?.click();
      expect(emitted.seeResults).toEqual(['closed-0']);
    });

    it.each([
      [2, 'Results are ready for 2 votes', 'Vote A passed and Vote B did not pass'],
      [4, '4 votes closed recently', 'Vote A passed, Vote B did not pass and 2 more'],
    ])('names the first two of %i votes, claims results only when all are named, and See results opens the Closed tab', async (count, heading, detail) => {
      setOutcomes([FINAL, PASSED], [FINAL, DID_NOT_PASS]);
      await render(resultsReady(count));

      expect(text('votes-next-step-heading')).toBe(heading);
      expect(text('votes-next-step-detail')).toBe(detail);
      el('votes-next-step-see-results')?.click();
      expect(emitted.seeResults).toEqual([null]);
    });

    it.each([
      [1, [HELD], '1 vote closed recently', 'Vote A (results pending) · closed 1 day ago'],
      [2, [FINAL, HELD], '2 votes closed recently', 'Vote A passed and Vote B (results pending)'],
      [3, [HELD, FINAL], '3 votes closed recently', 'Vote A (results pending), Vote B passed and 1 more'],
    ])('does not call the results of %i votes ready while a named one is held (%s)', async (count, states, heading, detail) => {
      setOutcomes(...states.map((state): [VoteListOutcomeEntry['state'], VoteListOutcomeEntry['tag']] => [state, state === FINAL ? PASSED : null]));
      await render(resultsReady(count));

      expect(text('votes-next-step-heading')).toBe(heading);
      expect(text('votes-next-step-detail')).toBe(detail);
      expect(text('votes-next-step-see-results')).toBe('See results');
    });

    it('names votes alone and does not call results ready until every outcome is final', async () => {
      await render(resultsReady(2));
      expect(text('votes-next-step-heading')).toBe('2 votes closed recently');
      expect(text('votes-next-step-detail')).toBe('Vote A and Vote B');

      setOutcomes([FINAL, PASSED]);
      await fixture.whenStable();
      expect(text('votes-next-step-heading')).toBe('2 votes closed recently');
      expect(text('votes-next-step-detail')).toBe('Vote A passed and Vote B');

      setOutcomes([FINAL, PASSED], [FINAL, DID_NOT_PASS]);
      await fixture.whenStable();
      expect(text('votes-next-step-heading')).toBe('Results are ready for 2 votes');
      expect(text('votes-next-step-detail')).toBe('Vote A passed and Vote B did not pass');
    });
  });

  describe('all quiet', () => {
    it('shows the open count, average turnout and next close, with no buttons', async () => {
      await render({ kind: VOTE_NEXT_STEP_KIND.ALL_QUIET, openCount: 5, turnout: { responses: 29, invited: 50 }, nextCloseTime: at(5 * DAY) });

      expect(text('votes-next-step-heading')).toBe('No open vote needs attention');
      expect(text('votes-next-step-detail')).toBe('5 open votes · 58% average turnout · next closes in 5 days');
      expect(el('votes-next-step-ring')?.getAttribute('aria-label')).toBe('58% average turnout');
      expect(fixture.nativeElement.querySelector('lfx-ui-button')).toBeNull();
    });

    it('leaves out turnout and the next close when unknown', async () => {
      await render({ kind: VOTE_NEXT_STEP_KIND.ALL_QUIET, openCount: 1, turnout: { responses: 0, invited: 0 }, nextCloseTime: null });

      expect(text('votes-next-step-detail')).toBe('1 open vote');
      expect(el('votes-next-step-ring')).toBeNull();
    });
  });

  it('offers a retry when the summary failed', async () => {
    await render({ kind: VOTE_NEXT_STEP_KIND.SUMMARY_ERROR });

    expect(text('votes-next-step-heading')).toBe("We couldn't load what needs your attention");
    el('votes-next-step-retry')?.click();
    expect(emitted.retry).toBe(1);
  });
});
