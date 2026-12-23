// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

// Deliberately no @angular/compiler: these helpers must load in a plain Node test.
import { describe, expect, it } from 'vitest';
import { PollType } from '../enums/poll.enum';
import { eligibleVoterMinimum, meekStvSeatsOptionsMessage, meekStvSeatsOptionsShortfall, parseMeekStvSeats } from './vote-meek-stv.utils';

describe('framework-free Meek STV rules', () => {
  it('parses seats and checks voter and option minimums without Angular runtime setup', () => {
    expect(parseMeekStvSeats('2')).toBe(2);
    expect(eligibleVoterMinimum(PollType.MEEK_STV, 2)).toBe(3);
    expect(meekStvSeatsOptionsShortfall([{ question: 'Choose', response_type: 'single', options: ['A', 'B'] }], 2)).toEqual([1]);
  });

  it.each([
    [2, 'Seats to fill is 2, so every question needs at least 3 options. Add options to question 1.'],
    [3, 'Seats to fill is 3, so every question needs at least 4 options. Add options to question 1 or lower Seats to fill.'],
  ])('offers only possible actions with %s seats', (seats, message) => {
    expect(meekStvSeatsOptionsMessage(seats, [1])).toBe(message);
  });
});
