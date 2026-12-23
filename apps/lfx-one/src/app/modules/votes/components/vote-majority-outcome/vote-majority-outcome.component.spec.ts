// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { ComponentFixture, TestBed } from '@angular/core/testing';
import { VoteMajorityQuestionOutcome } from '@lfx-one/shared/interfaces';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { VoteMajorityOutcomeComponent } from './vote-majority-outcome.component';

describe('VoteMajorityOutcomeComponent (#6392)', () => {
  let fixture: ComponentFixture<VoteMajorityOutcomeComponent>;

  const banner = (): HTMLElement => fixture.nativeElement.querySelector('[data-testid="vote-majority-outcome-q1"]');
  const outcome = (overrides: Partial<VoteMajorityQuestionOutcome>): VoteMajorityQuestionOutcome => ({
    questionId: 'q1',
    result: 'winner',
    reason: null,
    winnerTexts: ['Approve'],
    leaderTexts: ['Approve'],
    leaderVotes: 4,
    leaderShare: 67,
    threshold: 50,
    ...overrides,
  });

  function render(value: VoteMajorityQuestionOutcome): void {
    fixture = TestBed.createComponent(VoteMajorityOutcomeComponent);
    fixture.componentRef.setInput('outcome', value);
    fixture.detectChanges();
  }

  beforeEach(() => TestBed.configureTestingModule({ imports: [VoteMajorityOutcomeComponent] }));
  afterEach(() => fixture?.destroy());

  it('names the winner, its share of the option votes and the threshold, in emerald', () => {
    render(outcome({}));

    expect(banner().textContent?.trim()).toBe('Approve won with 4 votes · 67% of votes cast for an option (needs 50% or more)');
    expect(banner().classList.contains('bg-emerald-50')).toBe(true);
    expect(banner().querySelector('i')?.classList.contains('fa-trophy')).toBe(true);
  });

  it('names a tie without winner styling', () => {
    render(outcome({ result: 'tie', winnerTexts: ['Approve', 'Reject'], leaderTexts: ['Approve', 'Reject'], leaderVotes: 3, leaderShare: 50 }));

    expect(banner().textContent?.trim()).toBe('Approve and Reject tied with 3 votes each · 50% of votes cast for an option (needs 50% or more)');
    expect(banner().classList.contains('bg-gray-50')).toBe(true);
  });

  it.each([
    ['quorum_not_met', 'No winner — Quorum not met'],
    ['threshold_not_met', 'No winner — Approve led with 48%, below the 50% threshold'],
    ['quorum_and_threshold_not_met', 'No winner — Quorum not met · Approve led with 48%, below the 50% threshold'],
    ['no_votes', 'No winner — No votes were cast for an option'],
  ] as const)('explains no winner for %s', (reason, expected) => {
    render(outcome({ result: 'none', reason, winnerTexts: [], leaderShare: 48 }));

    expect(banner().textContent?.trim()).toBe(expected);
    expect(banner().classList.contains('bg-gray-50')).toBe(true);
  });
});
