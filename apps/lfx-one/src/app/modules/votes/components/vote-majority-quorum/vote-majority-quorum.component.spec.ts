// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { LiveAnnouncer } from '@angular/cdk/a11y';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { VoteMajorityQuorumStatus, VoteMajorityRules } from '@lfx-one/shared/interfaces';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { VoteMajorityQuorumComponent } from './vote-majority-quorum.component';

describe('VoteMajorityQuorumComponent (#6392)', () => {
  let fixture: ComponentFixture<VoteMajorityQuorumComponent>;
  let announce: ReturnType<typeof vi.fn>;

  const text = (id: string): string | null => fixture.nativeElement.querySelector(`[data-testid="${id}"]`)?.textContent?.replace(/\s+/g, ' ').trim() ?? null;
  const card = (): HTMLElement => fixture.nativeElement.querySelector('[data-testid="vote-majority-quorum"]');

  /** Live-card inputs added by #6486; each defaults to the component's own default. */
  function render(
    status: VoteMajorityQuorumStatus,
    rules: VoteMajorityRules,
    variant: 'live' | 'final',
    held = false,
    options: { open?: boolean; closingLabel?: string; leaderLines?: string[]; canSendReminder?: boolean } = {}
  ): void {
    fixture = TestBed.createComponent(VoteMajorityQuorumComponent);
    fixture.componentRef.setInput('status', status);
    fixture.componentRef.setInput('rules', rules);
    fixture.componentRef.setInput('variant', variant);
    fixture.componentRef.setInput('held', held);
    for (const [key, value] of Object.entries(options)) fixture.componentRef.setInput(key, value);
    fixture.detectChanges();
  }

  const setStatus = (status: VoteMajorityQuorumStatus): void => {
    fixture.componentRef.setInput('status', status);
    fixture.detectChanges();
  };
  const reminderButton = (): HTMLButtonElement | null => fixture.nativeElement.querySelector('[data-testid="vote-majority-quorum-send-reminder"] button');

  const rules: VoteMajorityRules = { quorumPercentage: 50, winningThresholdPercentage: 50 };
  const met: VoteMajorityQuorumStatus = { required: 50, turnoutPercent: 70, met: true, reached: true, votersNeeded: 0 };
  const missed: VoteMajorityQuorumStatus = { required: 75, turnoutPercent: 60, met: false, reached: false, votersNeeded: 2 };

  beforeEach(() => {
    announce = vi.fn().mockResolvedValue(undefined);
    TestBed.configureTestingModule({ imports: [VoteMajorityQuorumComponent], providers: [{ provide: LiveAnnouncer, useValue: { announce } }] });
  });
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
    render(
      { required: null, turnoutPercent: 40, met: true, reached: false, votersNeeded: 0 },
      { quorumPercentage: null, winningThresholdPercentage: 50 },
      'final'
    );

    expect(text('vote-majority-quorum-status')).toBe('No quorum required (40% turnout)');
    expect(text('vote-majority-quorum-rules')).toBe('Quorum: No quorum · Winning threshold: 50% or more');
    expect(card().classList.contains('bg-gray-50')).toBe(true);
  });

  it('keeps turnout, voters needed, the warning and Send reminder while results are held, but no leader lines (#6486)', () => {
    render(missed, rules, 'live', true, {
      open: true,
      closingLabel: 'Closes today',
      leaderLines: ['Yes leads with 100% of votes cast for an option (needs 50% or more)'],
      canSendReminder: true,
    });

    expect(text('vote-majority-quorum-status')).toBe('Quorum not reached yet (60% turnout, 75% required)');
    expect(text('vote-majority-quorum-voters-needed')).toBe('2 more voters needed to reach quorum · Closes today');
    expect(card().classList.contains('bg-amber-50')).toBe(true);
    expect(text('vote-majority-quorum-rules')).toBe('Quorum: 50% · Winning threshold: 50% or more');
    expect(reminderButton()).not.toBeNull();
    expect(text('vote-majority-quorum-leaders')).toBeNull();
    expect(text('vote-majority-quorum-note')).toBeNull();
  });

  it('announces a quorum change while results are held (#6486)', () => {
    render(missed, rules, 'live', true, { open: true });
    setStatus({ ...missed, turnoutPercent: 80, met: true, reached: true, votersNeeded: 0 });

    expect(announce).toHaveBeenCalledExactlyOnceWith('Quorum reached so far', 'polite');
  });

  describe('live actions (#6486)', () => {
    it('says how many more voters an open vote needs', () => {
      render(missed, rules, 'live', false, { open: true });

      expect(text('vote-majority-quorum-voters-needed')).toBe('2 more voters needed to reach quorum');
      expect(card().classList.contains('bg-gray-50')).toBe(true);
    });

    it('uses the singular for one voter', () => {
      render({ ...missed, votersNeeded: 1 }, rules, 'live', false, { open: true });

      expect(text('vote-majority-quorum-voters-needed')).toBe('1 more voter needed to reach quorum');
    });

    it.each([
      ['reached', met, 'live', true],
      ['final', missed, 'final', true],
      ['not open', missed, 'live', false],
    ] as const)('hides the voters-needed line when %s', (_label, status, variant, open) => {
      render(status, rules, variant, false, { open, closingLabel: 'Closes today', canSendReminder: true });

      expect(text('vote-majority-quorum-voters-needed')).toBeNull();
      expect(reminderButton()).toBeNull();
    });

    it('turns amber with the closing label when quorum is not reached and the deadline is near', () => {
      render(missed, rules, 'live', false, { open: true, closingLabel: 'Closes tomorrow' });

      expect(card().classList.contains('bg-amber-50')).toBe(true);
      expect(fixture.nativeElement.querySelector('i')?.classList.contains('fa-triangle-exclamation')).toBe(true);
      expect(text('vote-majority-quorum-voters-needed')).toBe('2 more voters needed to reach quorum · Closes tomorrow');
    });

    it('stays neutral near the deadline once quorum is reached', () => {
      render(met, rules, 'live', false, { open: true, closingLabel: 'Closes today' });

      expect(card().classList.contains('bg-gray-50')).toBe(true);
      expect(card().classList.contains('bg-amber-50')).toBe(false);
    });

    it('lists leader lines only on a live card with released totals', () => {
      const leaderLines = [
        'Q1: Yes leads with 75% of votes cast for an option (needs 50% or more)',
        'Q2: A and B are tied at 40% of votes cast for an option (needs 50% or more)',
      ];
      render(missed, rules, 'live', false, { open: true, leaderLines });
      const items = [...fixture.nativeElement.querySelectorAll('[data-testid="vote-majority-quorum-leaders"] li')].map((li: Element) => li.textContent?.trim());
      expect(items).toEqual(leaderLines);
      fixture.destroy();

      render(met, rules, 'final', false, { leaderLines });
      expect(text('vote-majority-quorum-leaders')).toBeNull();
    });

    it('shows Send reminder only to managers below quorum and emits on click', () => {
      render(missed, rules, 'live', false, { open: true });
      expect(reminderButton()).toBeNull();
      fixture.destroy();

      render(missed, rules, 'live', false, { open: true, canSendReminder: true });
      const emitted = vi.fn();
      fixture.componentInstance.sendReminder.subscribe(emitted);
      reminderButton()?.click();

      expect(emitted).toHaveBeenCalledOnce();
    });
  });

  describe('announcements (#6486)', () => {
    it('stays silent on first render and on an unchanged status', () => {
      render(missed, rules, 'live', false, { open: true });
      setStatus({ ...missed });

      expect(announce).not.toHaveBeenCalled();
    });

    it('announces quorum being reached once', () => {
      render(missed, rules, 'live', false, { open: true });
      setStatus(met);
      setStatus({ ...met });

      expect(announce).toHaveBeenCalledExactlyOnceWith('Quorum reached so far', 'polite');
    });

    it('announces a change in the voters needed', () => {
      render(missed, rules, 'live', false, { open: true });
      setStatus({ ...missed, turnoutPercent: 70, votersNeeded: 1 });

      expect(announce).toHaveBeenCalledExactlyOnceWith('Quorum not reached yet. 1 more voter needed to reach quorum', 'polite');
    });
  });
});
