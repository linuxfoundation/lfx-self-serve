// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

// vote.validators.ts now reads Meek STV helpers from vote.utils.ts, which imports @angular/forms at runtime; load the JIT
// compiler first, as vote.utils.spec.ts does (#6630).
import '@angular/compiler';

import type { AbstractControl, ValidationErrors } from '@angular/forms';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { PollType } from '../enums/poll.enum';
import { majorityRulesValidator, meekStvSeatsValidator, voteDeadlineValidator, voteExtendDeadlineValidator } from './vote.validators';

// The validator reads close_date/close_time/timezone off a FormGroup-shaped object via
// `.get(name)?.value` — a minimal stub covers it (same pattern as newsletter.validators.spec.ts).
const group = (value: { close_date?: Date | null; close_time?: string; timezone?: string }): AbstractControl =>
  ({
    get: (name: string) => ({ value: (value as Record<string, unknown>)[name] }),
  }) as AbstractControl;

const validate = (value: { close_date?: Date | null; close_time?: string; timezone?: string }): ValidationErrors | null =>
  voteDeadlineValidator()(group(value));

describe('voteDeadlineValidator', () => {
  // Fixed clock so "now" is deterministic — the validator compares against the current instant.
  const NOW = new Date('2026-08-11T12:00:00.000Z');

  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(NOW);
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  // close_date uses the local constructor: combineDateTime reads local wall-clock fields,
  // so an ISO-string date would shift the result with the test machine's TZ.
  it('rejects a deadline earlier today in the chosen timezone', () => {
    expect(validate({ close_date: new Date(2026, 7, 11), close_time: '12:00 AM', timezone: 'UTC' })).toEqual({ futureDateTime: true });
  });

  it('accepts a later same-day deadline', () => {
    expect(validate({ close_date: new Date(2026, 7, 11), close_time: '11:59 PM', timezone: 'UTC' })).toBeNull();
  });

  it('accepts a future date', () => {
    expect(validate({ close_date: new Date(2026, 7, 20), close_time: '5:00 PM', timezone: 'America/New_York' })).toBeNull();
  });

  it('rejects a spring-forward gap wall time that does not exist in the chosen timezone', () => {
    // Mar 8 2026 2:30 AM never happens in America/New_York — clocks jump 2:00 → 3:00.
    expect(validate({ close_date: new Date(2026, 2, 8), close_time: '2:30 AM', timezone: 'America/New_York' })).toEqual({
      nonexistentWallTime: true,
    });
  });

  it('accepts an ambiguous fall-back wall time (it exists twice)', () => {
    // Nov 1 2026 1:30 AM happens twice in America/New_York — converges to a real instant, and it is after NOW.
    expect(validate({ close_date: new Date(2026, 10, 1), close_time: '1:30 AM', timezone: 'America/New_York' })).toBeNull();
  });

  it('rejects a fall-back wall time whose resolved instant is already past', () => {
    // Nov 1 2026: DST ends in America/New_York — the 1:00-2:00 AM hour happens twice. At 1:10 AM EST
    // (06:10 UTC), entering 1:30 AM resolves to the earlier 1:30 AM EDT occurrence (05:30 UTC), 40
    // minutes in the past; a wall-clock comparison (1:30 > 1:10) would wrongly accept it.
    vi.setSystemTime(new Date('2026-11-01T06:10:00.000Z'));
    expect(validate({ close_date: new Date(2026, 10, 1), close_time: '1:30 AM', timezone: 'America/New_York' })).toEqual({
      futureDateTime: true,
    });
  });

  it('skips validation when any of the three controls is unset', () => {
    expect(validate({ close_date: null, close_time: '11:59 PM', timezone: 'UTC' })).toBeNull();
    expect(validate({ close_date: new Date(2026, 7, 11), close_time: '', timezone: 'UTC' })).toBeNull();
    expect(validate({ close_date: new Date(2026, 7, 11), close_time: '11:59 PM', timezone: '' })).toBeNull();
  });

  it('skips validation for an unparseable time string', () => {
    expect(validate({ close_date: new Date(2026, 7, 11), close_time: '25:99 XM', timezone: 'UTC' })).toBeNull();
  });
});

describe('voteExtendDeadlineValidator', () => {
  const CURRENT_END_TIME = '2026-08-15T23:59:00.000Z';
  const validateExtend = (value: { close_date?: Date | null; close_time?: string; timezone?: string }): ValidationErrors | null =>
    voteExtendDeadlineValidator(CURRENT_END_TIME)(group(value));

  it('rejects a deadline that is not later than the current end_time', () => {
    expect(validateExtend({ close_date: new Date(2026, 7, 15), close_time: '11:59 PM', timezone: 'UTC' })).toEqual({
      notAfterCurrentDeadline: true,
    });
  });

  it('rejects a deadline earlier than the current end_time', () => {
    expect(validateExtend({ close_date: new Date(2026, 7, 10), close_time: '11:59 PM', timezone: 'UTC' })).toEqual({
      notAfterCurrentDeadline: true,
    });
  });

  it('accepts a deadline later than the current end_time', () => {
    expect(validateExtend({ close_date: new Date(2026, 7, 20), close_time: '11:59 PM', timezone: 'UTC' })).toBeNull();
  });

  it('rejects a spring-forward gap wall time that does not exist in the chosen timezone', () => {
    expect(validateExtend({ close_date: new Date(2026, 2, 8), close_time: '2:30 AM', timezone: 'America/New_York' })).toEqual({
      nonexistentWallTime: true,
    });
  });

  it('skips validation when any of the three controls is unset', () => {
    expect(validateExtend({ close_date: null, close_time: '11:59 PM', timezone: 'UTC' })).toBeNull();
    expect(validateExtend({ close_date: new Date(2026, 7, 20), close_time: '', timezone: 'UTC' })).toBeNull();
    expect(validateExtend({ close_date: new Date(2026, 7, 20), close_time: '11:59 PM', timezone: '' })).toBeNull();
  });
});

describe('majorityRulesValidator (#6303)', () => {
  type RulesValue = {
    poll_type?: PollType;
    quorum_percentage?: number | 'custom' | null;
    quorum_percentage_custom?: unknown;
    winning_threshold_percentage?: number | 'custom' | null;
    winning_threshold_percentage_custom?: unknown;
  };
  const rulesGroup = (value: RulesValue): AbstractControl =>
    ({ get: (name: string) => ({ value: (value as Record<string, unknown>)[name] }) }) as AbstractControl;
  const validateRules = (value: RulesValue): ValidationErrors | null => majorityRulesValidator()(rulesGroup(value));
  const majority = (overrides: RulesValue = {}): RulesValue => ({
    poll_type: PollType.MAJORITY,
    quorum_percentage: null,
    quorum_percentage_custom: null,
    winning_threshold_percentage: 50,
    winning_threshold_percentage_custom: null,
    ...overrides,
  });

  it('ignores a non-Majority vote even with an invalid custom value', () => {
    expect(validateRules(majority({ poll_type: PollType.GENERIC, quorum_percentage: 'custom', quorum_percentage_custom: 0 }))).toBeNull();
  });

  it.each([
    [null, null],
    [25, 50],
    [75, 75],
    [50, null],
  ])('accepts presets (quorum %s, threshold %s)', (quorum, threshold) => {
    expect(validateRules(majority({ quorum_percentage: quorum, winning_threshold_percentage: threshold }))).toBeNull();
  });

  it.each([0, 101, 50.5, null, '', 'abc'])('flags a custom quorum of %j', (custom) => {
    expect(validateRules(majority({ quorum_percentage: 'custom', quorum_percentage_custom: custom }))).toEqual({ majorityRules: { quorum: true } });
  });

  it.each([0, 101, 50.5, null])('flags a custom threshold of %j', (custom) => {
    expect(validateRules(majority({ winning_threshold_percentage: 'custom', winning_threshold_percentage_custom: custom }))).toEqual({
      majorityRules: { threshold: true },
    });
  });

  it('flags both rules together', () => {
    expect(
      validateRules(
        majority({ quorum_percentage: 'custom', quorum_percentage_custom: 0, winning_threshold_percentage: 'custom', winning_threshold_percentage_custom: 101 })
      )
    ).toEqual({ majorityRules: { quorum: true, threshold: true } });
  });

  it.each([1, 100, '60'])('accepts a custom value of %j', (custom) => {
    expect(
      validateRules(
        majority({
          quorum_percentage: 'custom',
          quorum_percentage_custom: custom,
          winning_threshold_percentage: 'custom',
          winning_threshold_percentage_custom: custom,
        })
      )
    ).toBeNull();
  });
});

describe('meekStvSeatsValidator (#6630)', () => {
  type SeatsValue = { poll_type?: PollType; num_winners?: unknown; questions?: { question: string; response_type: 'single'; options: string[] }[] };
  const seatsGroup = (value: SeatsValue): AbstractControl =>
    ({ get: (name: string) => ({ value: (value as Record<string, unknown>)[name] }) }) as AbstractControl;
  const q = (...options: string[]) => ({ question: 'Q', response_type: 'single' as const, options });
  const validateSeats = (value: SeatsValue): ValidationErrors | null => meekStvSeatsValidator()(seatsGroup(value));
  const meek = (overrides: SeatsValue = {}): SeatsValue => ({ poll_type: PollType.MEEK_STV, num_winners: 2, questions: [q('A', 'B', 'C')], ...overrides });

  it.each([PollType.GENERIC, PollType.MAJORITY, PollType.INSTANT_RUNOFF_VOTE, PollType.CONDORCET_IRV])('ignores %s even with a bad seat value', (pollType) => {
    expect(validateSeats(meek({ poll_type: pollType, num_winners: 50, questions: [q('A')] }))).toBeNull();
  });

  it.each([1, 11, 2.5, null, ''])('flags a seat count of %j as out of range', (numWinners) => {
    expect(validateSeats(meek({ num_winners: numWinners }))).toEqual({ meekStvSeats: { range: true } });
  });

  it('lists every question without more options than seats', () => {
    expect(validateSeats(meek({ num_winners: 3, questions: [q('A', 'B', 'C', 'D'), q('A', 'B', 'C'), q('A', 'B')] }))).toEqual({
      meekStvSeats: { options: [2, 3] },
    });
  });

  it.each([2, 10, '3'])('accepts a valid seat count of %j when every question has more options', (numWinners) => {
    const options = Array.from({ length: 11 }, (_, index) => `Option ${index}`);
    expect(validateSeats(meek({ num_winners: numWinners, questions: [q(...options)] }))).toBeNull();
  });
});
