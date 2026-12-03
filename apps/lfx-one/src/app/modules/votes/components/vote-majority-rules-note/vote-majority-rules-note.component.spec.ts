// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { ComponentFixture, TestBed } from '@angular/core/testing';
import { VoteMajorityRules } from '@lfx-one/shared/interfaces';
import { beforeEach, describe, expect, it } from 'vitest';

import { VoteMajorityRulesNoteComponent } from './vote-majority-rules-note.component';

const QUORUM_50 = 'This vote counts only if 50% or more of eligible voters take part.';
const THRESHOLD_60 =
  'The option with more votes than every other option wins if it receives 60% or more of the votes cast for an option. Tied leaders do not produce a winner.';
const ABSTAIN = 'Abstaining counts toward turnout but not toward any option.';

describe('VoteMajorityRulesNoteComponent (#6484)', () => {
  let fixture: ComponentFixture<VoteMajorityRulesNoteComponent>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({ imports: [VoteMajorityRulesNoteComponent] }).compileComponents();
    fixture = TestBed.createComponent(VoteMajorityRulesNoteComponent);
  });

  function render(rules: VoteMajorityRules, options: { allowAbstain?: boolean; variant?: 'default' | 'compact'; testId?: string } = {}): HTMLElement | null {
    fixture.componentRef.setInput('rules', rules);
    if (options.allowAbstain !== undefined) fixture.componentRef.setInput('allowAbstain', options.allowAbstain);
    if (options.variant) fixture.componentRef.setInput('variant', options.variant);
    if (options.testId) fixture.componentRef.setInput('testId', options.testId);
    fixture.detectChanges();
    return (fixture.nativeElement as HTMLElement).querySelector(`[data-testid="${options.testId ?? 'vote-majority-rules-note'}"]`);
  }

  const lines = (note: HTMLElement | null, testId = 'vote-majority-rules-note'): string[] =>
    Array.from(note?.querySelectorAll(`[data-testid="${testId}-line"]`) ?? []).map((line) => line.textContent?.trim() ?? '');

  it('labels a note with the quorum, threshold and abstention lines', () => {
    const note = render({ quorumPercentage: 50, winningThresholdPercentage: 60 }, { allowAbstain: true });

    expect(note?.getAttribute('role')).toBe('note');
    const heading = note?.querySelector('#vote-majority-rules-note-heading');
    expect(heading?.textContent?.trim()).toBe('How this vote is decided');
    expect(note?.getAttribute('aria-labelledby')).toBe('vote-majority-rules-note-heading');
    expect(lines(note)).toEqual([QUORUM_50, THRESHOLD_60, ABSTAIN]);
    expect(note?.classList).toContain('text-sm');
    expect(note?.classList).toContain('bg-blue-50');
  });

  it('describes a vote with no quorum and no threshold, without the abstention line when abstaining is off', () => {
    const note = render({ quorumPercentage: null, winningThresholdPercentage: null });

    expect(lines(note)).toEqual([
      'No minimum turnout: the vote counts however many eligible voters take part.',
      'The option with more votes than every other option wins. Tied leaders do not produce a winner.',
    ]);
  });

  it('uses the compact size and a custom test id', () => {
    const note = render({ quorumPercentage: 50, winningThresholdPercentage: 60 }, { variant: 'compact', testId: 'custom-rules' });

    expect(note?.classList).toContain('text-xs');
    expect(note?.classList).not.toContain('text-sm');
    expect(note?.getAttribute('aria-labelledby')).toBe('custom-rules-heading');
    expect(lines(note, 'custom-rules')).toEqual([QUORUM_50, THRESHOLD_60]);
  });
});
