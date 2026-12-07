// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { ComponentFixture, TestBed } from '@angular/core/testing';
import { VoteMajorityQuorumStatus, VoteMajorityRules } from '@lfx-one/shared/interfaces';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { VoteMajorityQuorumComponent } from './vote-majority-quorum.component';

describe('VoteMajorityQuorumComponent (#6392)', () => {
  let fixture: ComponentFixture<VoteMajorityQuorumComponent>;

  const text = (id: string): string | null => fixture.nativeElement.querySelector(`[data-testid="${id}"]`)?.textContent?.replace(/\s+/g, ' ').trim() ?? null;
  const card = (): HTMLElement => fixture.nativeElement.querySelector('[data-testid="vote-majority-quorum"]');

  function render(status: VoteMajorityQuorumStatus, rules: VoteMajorityRules, variant: 'live' | 'final', held = false): void {
    fixture = TestBed.createComponent(VoteMajorityQuorumComponent);
    fixture.componentRef.setInput('status', status);
    fixture.componentRef.setInput('rules', rules);
    fixture.componentRef.setInput('variant', variant);
    fixture.componentRef.setInput('held', held);
    fixture.detectChanges();
  }

  const rules: VoteMajorityRules = { quorumPercentage: 50, winningThresholdPercentage: 50 };
  const met: VoteMajorityQuorumStatus = { required: 50, turnoutPercent: 70, met: true, reached: true };
  const missed: VoteMajorityQuorumStatus = { required: 75, turnoutPercent: 60, met: false, reached: false };

  beforeEach(() => TestBed.configureTestingModule({ imports: [VoteMajorityQuorumComponent] }));
  afterEach(() => fixture?.destroy());

  it('shows a met quorum in emerald with both rules', () => {
    render(met, rules, 'final');

    expect(text('vote-majority-quorum-status')).toBe('Quorum met (70% turnout, 50% required)');
    expect(text('vote-majority-quorum-rules')).toBe('Quorum: 50% · Winning threshold: 50% or more');
    expect(text('vote-majority-quorum-note')).toBeNull();
    expect(card().classList.contains('bg-emerald-50')).toBe(true);
  });

  it('shows a missed quorum in red with the no-winner note', () => {
    render(missed, { quorumPercentage: 75, winningThresholdPercentage: null }, 'final');

    expect(text('vote-majority-quorum-status')).toBe('Quorum not met (60% turnout, 75% required)');
    expect(text('vote-majority-quorum-rules')).toBe('Quorum: 75% · Winning threshold: No threshold (most votes wins)');
    expect(text('vote-majority-quorum-note')).toBe("The vote didn't reach quorum, so no option wins.");
    expect(card().classList.contains('bg-red-50')).toBe(true);
  });

  it.each([
    [met, 'Quorum reached so far (70% turnout, 50% required)'],
    [missed, 'Quorum not reached yet (60% turnout, 75% required)'],
  ])('keeps a live quorum neutral: %j', (status, expected) => {
    render(status, rules, 'live');

    expect(text('vote-majority-quorum-status')).toBe(expected);
    expect(text('vote-majority-quorum-note')).toBeNull();
    expect(card().classList.contains('bg-gray-50')).toBe(true);
  });

  it('describes a vote with no quorum', () => {
    render({ required: null, turnoutPercent: 40, met: true, reached: false }, { quorumPercentage: null, winningThresholdPercentage: 50 }, 'final');

    expect(text('vote-majority-quorum-status')).toBe('No quorum required (40% turnout)');
    expect(text('vote-majority-quorum-rules')).toBe('Quorum: No quorum · Winning threshold: 50% or more');
    expect(card().classList.contains('bg-gray-50')).toBe(true);
  });

  it('shows the rules only while results are held', () => {
    render(missed, rules, 'final', true);

    expect(text('vote-majority-quorum-status')).toBeNull();
    expect(text('vote-majority-quorum-note')).toBeNull();
    expect(text('vote-majority-quorum-rules')).toBe('Quorum: 50% · Winning threshold: 50% or more');
  });
});
