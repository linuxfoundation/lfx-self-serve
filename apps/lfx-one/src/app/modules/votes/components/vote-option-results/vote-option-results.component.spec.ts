// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { ComponentFixture, TestBed } from '@angular/core/testing';
import { VoteResultsOption } from '@lfx-one/shared/interfaces';
import { beforeEach, describe, expect, it } from 'vitest';

import { VoteOptionResultsComponent } from './vote-option-results.component';

function option(overrides: Partial<VoteResultsOption>): VoteResultsOption {
  return { choiceId: 'c1', text: 'Option one', voteCount: 0, percentage: 0, isWinner: false, isTied: false, isLeading: false, ...overrides };
}

describe('VoteOptionResultsComponent', () => {
  let fixture: ComponentFixture<VoteOptionResultsComponent>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({ imports: [VoteOptionResultsComponent] }).compileComponents();
    fixture = TestBed.createComponent(VoteOptionResultsComponent);
  });

  function render(
    options: VoteResultsOption[],
    variant?: 'live' | 'final' | 'voter-final' | 'compact',
    testIdPrefix?: string,
    thresholdPercent?: number | null
  ): void {
    fixture.componentRef.setInput('options', options);
    if (variant) fixture.componentRef.setInput('variant', variant);
    if (testIdPrefix) fixture.componentRef.setInput('testIdPrefix', testIdPrefix);
    if (thresholdPercent !== undefined) fixture.componentRef.setInput('thresholdPercent', thresholdPercent);
    fixture.detectChanges();
  }

  const row = (testId: string): HTMLElement | null => fixture.nativeElement.querySelector(`[data-testid="${testId}"]`);
  const text = (testId: string): string => row(testId)?.textContent?.replace(/\s+/g, ' ').trim() ?? '';

  describe('live', () => {
    it('highlights the leading option and mutes the rest', () => {
      render([option({ choiceId: 'c1', voteCount: 3, percentage: 75, isLeading: true }), option({ choiceId: 'c2', voteCount: 1, percentage: 25 })], 'live');

      expect(row('vote-results-option-c1')?.querySelector('.bg-blue-500')?.getAttribute('style')).toContain('width: 75%');
      expect(row('vote-results-option-c1')?.querySelector('span')?.className).toBe('font-semibold text-slate-900');
      expect(row('vote-results-option-c2')?.querySelector('.bg-slate-300')).toBeTruthy();
      expect(row('vote-results-option-c2')?.querySelector('span')?.className).toBe('font-normal text-slate-600');
    });

    it('pluralizes the vote count and joins the percentage', () => {
      render([option({ choiceId: 'c1', voteCount: 1, percentage: 50 }), option({ choiceId: 'c2', voteCount: 2, percentage: 100 })], 'live');

      expect(text('vote-results-option-c1')).toContain('1 vote · 50%');
      expect(text('vote-results-option-c2')).toContain('2 votes · 100%');
    });

    it('never shows winner or tie badges', () => {
      render([option({ isWinner: true, isTied: true, voteCount: 2 })], 'live');
      expect(text('vote-results-option-c1')).not.toContain('Winner');
      expect(text('vote-results-option-c1')).not.toContain('Tied');
    });
  });

  describe('compact', () => {
    it('highlights the leader in blue and mutes the rest on an open vote', () => {
      render([option({ choiceId: 'c1', voteCount: 3, percentage: 75, isLeading: true }), option({ choiceId: 'c2', voteCount: 1, percentage: 25 })], 'compact');

      expect(row('vote-results-option-c1')?.querySelector('.bg-blue-500')?.getAttribute('style')).toContain('width: 75%');
      expect(row('vote-results-option-c2')?.querySelector('.bg-gray-300')).toBeTruthy();
      expect(text('vote-results-option-c1')).not.toContain('Winner');
      expect(text('vote-results-option-c1')).not.toContain('Tied');
    });

    it('shows the count and percentage with pluralization', () => {
      render([option({ choiceId: 'c1', voteCount: 1, percentage: 50 }), option({ choiceId: 'c2', voteCount: 2, percentage: 100 })], 'compact');

      expect(text('vote-results-option-c1')).toContain('1 vote · 50%');
      expect(text('vote-results-option-c2')).toContain('2 votes · 100%');
    });

    it('marks a closed winner with a green bar and Winner tag', () => {
      render(
        [option({ choiceId: 'c1', voteCount: 3, percentage: 75, isWinner: true, isLeading: true }), option({ choiceId: 'c2', voteCount: 1, percentage: 25 })],
        'compact'
      );

      expect(text('vote-results-option-c1')).toContain('Winner');
      expect(row('vote-results-option-c1')?.querySelector('.bg-emerald-500')).toBeTruthy();
      expect(row('vote-results-option-c1')?.querySelector('.bg-blue-500')).toBeNull();
      expect(text('vote-results-option-c2')).not.toContain('Winner');
    });

    it('marks closed ties with amber bars and Tied tags', () => {
      render(
        [option({ choiceId: 'c1', voteCount: 2, isTied: true, isLeading: true }), option({ choiceId: 'c2', voteCount: 2, isTied: true, isLeading: true })],
        'compact'
      );

      expect(text('vote-results-option-c1')).toContain('Tied');
      expect(text('vote-results-option-c2')).toContain('Tied');
      expect(row('vote-results-option-c1')?.querySelector('.bg-amber-500')).toBeTruthy();
    });

    it('keeps long labels wrappable', () => {
      render([option({ text: 'LongLabel'.repeat(30) })], 'compact');

      expect(row('vote-results-option-c1')?.querySelector('span')?.classList).toContain('break-words');
    });
  });

  describe.each([
    ['final', 'bg-white', 'bg-slate-100'],
    ['voter-final', 'bg-slate-100', 'bg-white'],
  ] as const)('%s', (variant, track, otherTrack) => {
    it('marks the winner', () => {
      render([option({ choiceId: 'c1', voteCount: 3, percentage: 75, isWinner: true }), option({ choiceId: 'c2', voteCount: 1, percentage: 25 })], variant);

      expect(text('vote-results-option-c1')).toContain('Winner');
      expect(row('vote-results-option-c1')?.classList).toContain('border-green-300');
      expect(row('vote-results-option-c1')?.querySelector('.bg-green-500')).toBeTruthy();
      expect(text('vote-results-option-c2')).not.toContain('Winner');
      expect(row('vote-results-option-c2')?.classList).toContain('border-slate-200');
    });

    it('marks ties', () => {
      render([option({ choiceId: 'c1', voteCount: 2, isTied: true }), option({ choiceId: 'c2', voteCount: 2, isTied: true })], variant);

      expect(text('vote-results-option-c1')).toContain('Tied');
      expect(text('vote-results-option-c2')).toContain('Tied');
      expect(row('vote-results-option-c1')?.classList).toContain('border-amber-300');
    });

    it('pluralizes the vote count with the percentage in parentheses', () => {
      render([option({ choiceId: 'c1', voteCount: 1, percentage: 50 }), option({ choiceId: 'c2', voteCount: 0, percentage: 0 })], variant);

      expect(text('vote-results-option-c1')).toContain('1 vote (50%)');
      expect(text('vote-results-option-c2')).toContain('0 votes (0%)');
    });

    it(`uses the ${track} bar track`, () => {
      render([option({ percentage: 40 })], variant);

      const bar = row('vote-results-option-c1')?.querySelector<HTMLElement>('.bg-slate-400');
      expect(bar?.style.width).toBe('40%');
      expect(bar?.parentElement?.classList).toContain(track);
      expect(bar?.parentElement?.classList).not.toContain(otherTrack);
    });
  });

  it('defaults to the final variant', () => {
    render([option({ percentage: 10 })]);
    expect(row('vote-results-option-c1')?.querySelector('.bg-white')).toBeTruthy();
  });

  it('applies the test-id prefix to every row', () => {
    render([option({ choiceId: 'c1' }), option({ choiceId: 'c2' })], 'voter-final', 'vote-results-voter-option-');

    expect(row('vote-results-voter-option-c1')).toBeTruthy();
    expect(row('vote-results-voter-option-c2')).toBeTruthy();
    expect(row('vote-results-option-c1')).toBeNull();
  });

  describe('Majority winning threshold (#6485)', () => {
    const ticks = (): HTMLElement[] => Array.from(fixture.nativeElement.querySelectorAll('[data-testid$="-threshold"]'));

    it.each(['live', 'compact', 'final', 'voter-final'] as const)('draws a decorative tick on every %s bar and one legend', (variant) => {
      render([option({ choiceId: 'c1', voteCount: 2, percentage: 67 }), option({ choiceId: 'c2', voteCount: 1, percentage: 33 })], variant, undefined, 50);

      for (const choiceId of ['c1', 'c2']) {
        const tick = row(`vote-results-option-${choiceId}-threshold`);
        expect(tick?.style.left).toBe('50%');
        expect(tick?.getAttribute('aria-hidden')).toBe('true');
        expect(tick?.classList).not.toContain('h-full');
      }
      expect(fixture.nativeElement.querySelectorAll('[data-testid="vote-results-option-threshold-legend"]').length).toBe(1);
      expect(text('vote-results-option-threshold-legend')).toBe('Winning threshold: 50% or more');
    });

    describe.each(['live', 'compact', 'final', 'voter-final'] as const)('%s precision', (variant) => {
      it.each([
        [2, 1, 67],
        [149, 51, 75],
        [199, 1, 100],
        [3, 3, 50],
        [150, 50, 75],
      ])('uses the unrounded width for %i–%i at %i%%, retaining the rounded label', (a, b, threshold) => {
        const barPercentage = (a / (a + b)) * 100;
        render([option({ voteCount: a, percentage: Math.round(barPercentage), barPercentage })], variant, undefined, threshold);
        const width = parseFloat(row('vote-results-option-c1')?.querySelector<HTMLElement>('.h-full')?.style.width ?? '');
        expect(width).toBeCloseTo(barPercentage, 10);
        expect(width >= threshold).toBe(a * 100 >= threshold * (a + b));
        expect(text('vote-results-option-c1')).toContain(`${Math.round(barPercentage)}%`);
        expect(row('vote-results-option-c1-threshold')?.style.left).toBe(`${threshold}%`);
      });
    });

    it('places a 100% threshold at the end of the bar, outside the clipped track', () => {
      render([option({ choiceId: 'c1', percentage: 40 })], 'final', undefined, 100);

      const tick = row('vote-results-option-c1-threshold');
      expect(tick?.style.left).toBe('100%');
      expect(tick?.parentElement?.classList).toContain('relative');
      expect(tick?.parentElement?.classList).not.toContain('overflow-hidden');
    });

    it.each(['live', 'compact', 'final', 'voter-final'] as const)('draws no tick and no legend on a %s view without a threshold', (variant) => {
      render([option({ choiceId: 'c1', voteCount: 2, percentage: 100 })], variant);

      expect(ticks()).toHaveLength(0);
      expect(row('vote-results-option-threshold-legend')).toBeNull();
    });
  });

  describe('voter links (#3914, #4450)', () => {
    const viewLink = (choiceId: string): HTMLButtonElement | null =>
      fixture.nativeElement.querySelector(`button[data-testid="vote-results-option-${choiceId}-view-voters"]`);

    it('renders no links by default', () => {
      render([option({ choiceId: 'c1', voteCount: 2, percentage: 100 })], 'final');

      expect(viewLink('c1')).toBeNull();
      expect(text('vote-results-option-c1')).toContain('2 votes');
    });

    it.each([
      ['live', 1, '1 vote'],
      ['live', 3, '3 votes'],
      ['final', 1, '1 vote'],
      ['final', 3, '3 votes'],
      ['voter-final', 1, '1 vote'],
      ['voter-final', 3, '3 votes'],
    ] as const)('makes the %s count of %i the link and includes its visible label in the accessible name', (variant, count, label) => {
      fixture.componentRef.setInput('showVoterLinks', true);
      render([option({ choiceId: 'c1', text: 'Yes', voteCount: count, percentage: 100 }), option({ choiceId: 'c2', voteCount: 0 })], variant);
      const emitted: string[] = [];
      fixture.componentInstance.viewVoters.subscribe((choiceId) => emitted.push(choiceId));

      expect(viewLink('c1')?.textContent?.trim()).toBe(label);
      expect(viewLink('c1')?.getAttribute('aria-label')).toBe(`${label} for Yes, view ${count === 1 ? 'voter' : 'voters'}`);
      expect(viewLink('c2')).toBeNull();
      expect(text('vote-results-option-c2')).toContain('0 votes');
      viewLink('c1')!.click();
      expect(emitted).toEqual(['c1']);
    });

    it.each(['live', 'final', 'voter-final'] as const)('keeps the correct option context for every %s count link', (variant) => {
      fixture.componentRef.setInput('showVoterLinks', true);
      render([option({ choiceId: 'c1', text: 'Yes', voteCount: 2 }), option({ choiceId: 'c2', text: 'No', voteCount: 1 })], variant);
      const emitted: string[] = [];
      fixture.componentInstance.viewVoters.subscribe((choiceId) => emitted.push(choiceId));

      expect(viewLink('c1')?.getAttribute('aria-label')).toBe('2 votes for Yes, view voters');
      expect(viewLink('c2')?.getAttribute('aria-label')).toBe('1 vote for No, view voter');
      viewLink('c1')!.click();
      viewLink('c2')!.click();
      expect(emitted).toEqual(['c1', 'c2']);
    });

    it('renders no separate view-voters row under an option', () => {
      fixture.componentRef.setInput('showVoterLinks', true);
      render([option({ choiceId: 'c1', voteCount: 1, percentage: 100 })], 'final');

      expect(fixture.nativeElement.querySelectorAll('[data-testid$="-view-voters"]').length).toBe(1);
      expect(viewLink('c1')?.textContent).not.toContain('View');
    });
  });
});
