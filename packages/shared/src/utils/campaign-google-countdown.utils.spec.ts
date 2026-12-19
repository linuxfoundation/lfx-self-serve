// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { describe, expect, it } from 'vitest';

import {
  googleCountdownDisabledRefusal,
  googleCountdownHeadlineWidth,
  googleCountdownPayload,
  googleCountdownRefusal,
  googleCountdownWindowWarning,
  googleCountdownWire,
} from './campaign-google-countdown.utils';

const today = '2026-12-20';
const three = [['A', 'B', 'C']];

describe('googleCountdownHeadlineWidth', () => {
  it.each<[string, number]>([
    // The countdown counts as 8, the tag's own characters never count.
    ['Starts in {COUNTDOWN}', 18],
    ['KubeCon Europe starts {COUNTDOWN}', 30],
    // CJK counts double: 11 ideographs = 22, + 8.
    ['开源峰会开幕倒计时还有{COUNTDOWN}', 30],
    // No marker: plain width, as cs would refuse it for the marker anyway.
    ['Starts soon', 11],
    // Blank counts as the default text campaign-service sends in its place.
    ['  ', 18],
  ])('%s is %i wide', (text, width) => {
    expect(googleCountdownHeadlineWidth(text)).toBe(width);
  });
});

describe('googleCountdownPayload', () => {
  it('is null with the toggle off', () => {
    expect(googleCountdownPayload(false, '2027-03-10', 'Opens in {COUNTDOWN}', 7)).toBeNull();
  });
  it('leaves out the defaults, so campaign-service applies its own', () => {
    expect(googleCountdownPayload(true, ' 2027-03-10 ', 'Starts in {COUNTDOWN}', 5)).toEqual({ eventStartDate: '2027-03-10' });
  });
  it('sends own text and days', () => {
    expect(googleCountdownPayload(true, '2027-03-10', ' Opens in {COUNTDOWN} ', 7)).toEqual({
      eventStartDate: '2027-03-10',
      text: 'Opens in {COUNTDOWN}',
      daysBefore: 7,
    });
  });
});

describe('googleCountdownRefusal', () => {
  it.each<[string, unknown, readonly (readonly unknown[])[], string | null, unknown[]?]>([
    ['none', undefined, three, null],
    ['defaults', { eventStartDate: '2027-03-10' }, three, null],
    ['30 with the countdown', { eventStartDate: '2027-03-10', text: 'KubeCon Europe starts {COUNTDOWN}' }, three, null],
    ['31 with the countdown', { eventStartDate: '2027-03-10', text: 'KubeCon Europe starts! {COUNTDOWN}' }, three, 'is 31 characters'],
    ['not an object', 'yes', three, 'must be an object'],
    ['text not text', { eventStartDate: '2027-03-10', text: 5 }, three, 'must be text'],
    ['fractional days', { eventStartDate: '2027-03-10', daysBefore: 1.5 }, three, 'whole number'],
    ['global not boolean', { eventStartDate: '2027-03-10', global: 'yes' }, three, 'true or false'],
    ['no date', { text: 'Starts in {COUNTDOWN}' }, three, 'needs the event start date'],
    ['slash date', { eventStartDate: '2027/03/10' }, three, 'not a valid YYYY-MM-DD date'],
    ['not a calendar date', { eventStartDate: '2027-02-30' }, three, 'not a valid YYYY-MM-DD date'],
    ['today', { eventStartDate: today }, three, 'is not after today (2026-12-20 UTC)'],
    ['tomorrow', { eventStartDate: '2026-12-21' }, three, null],
    ['negative days', { eventStartDate: '2027-03-10', daysBefore: -1 }, three, 'must be 1 or more'],
    // 0 is campaign-service's spelling of its default 5, never a number the operator chose.
    // Not a safe integer: campaign-service decodes it into a Go int and would fail with a generic decode error.
    ['days too large to send', { eventStartDate: '2027-03-10', daysBefore: 1e21 }, three, 'whole number'],
    ['days not a number', { eventStartDate: '2027-03-10', daysBefore: Number.NaN }, three, 'whole number'],
    ['zero days', { eventStartDate: '2027-03-10', daysBefore: 0 }, three, 'must be 1 or more'],
    ['one day', { eventStartDate: '2027-03-10', daysBefore: 1 }, three, null],
    ['no marker', { eventStartDate: '2027-03-10', text: 'Starts soon' }, three, 'exactly once'],
    ['two markers', { eventStartDate: '2027-03-10', text: '{COUNTDOWN} {COUNTDOWN}' }, three, 'exactly once'],
    ['stray brace', { eventStartDate: '2027-03-10', text: '{KeyWord} {COUNTDOWN}' }, three, 'outside {COUNTDOWN}'],
    // 15 distinct lines fill the ad; a duplicate or blank does not count, as campaign-service drops them.
    ['first ad full', { eventStartDate: '2027-03-10' }, [Array.from({ length: 15 }, (_, i) => `H${i}`)], 'The ad already has 15 headlines'],
    ['duplicates do not fill', { eventStartDate: '2027-03-10' }, [[...Array.from({ length: 14 }, (_, i) => `H${i}`), 'H0', ' ']], null],
    [
      'every position pinned',
      { eventStartDate: '2027-03-10' },
      [['A', 'B', 'C', 'D']],
      'pins a headline to each of positions 1, 2 and 3',
      [['A', 'B', 'C'].map((text, i) => ({ text, pinnedField: `HEADLINE_${i + 1}` }))],
    ],
    [
      'two positions pinned',
      { eventStartDate: '2027-03-10' },
      [['A', 'B', 'C', 'D']],
      null,
      [
        [
          { text: 'A', pinnedField: 'HEADLINE_1' },
          { text: 'B', pinnedField: 'headline_2' },
        ],
      ],
    ],
    ['second ad full', { eventStartDate: '2027-03-10' }, [['A', 'B', 'C'], Array.from({ length: 16 }, (_, i) => `H${i}`)], 'Ad 2 already has 15 headlines'],
    // Ad by ad, as campaign-service judges them: ad 1's count is named before ad 2's pins.
    [
      'first ad full before second ad pinned',
      { eventStartDate: '2027-03-10' },
      [Array.from({ length: 15 }, (_, i) => `H${i}`), ['A', 'B', 'C']],
      'Ad 1 already has 15 headlines',
      [[], ['A', 'B', 'C'].map((text, i) => ({ text, pinnedField: `HEADLINE_${i + 1}` }))],
    ],
  ])('%s', (_, countdown, ads, want, pins) => {
    const got = googleCountdownRefusal(countdown, today, ads, pins);
    if (want === null) expect(got).toBeNull();
    else expect(got).toContain(want);
  });
});

describe('googleCountdownDisabledRefusal', () => {
  it('refuses a countdown the deployment cannot send, and nothing else', () => {
    expect(googleCountdownDisabledRefusal({ eventStartDate: '2027-03-10' }, false)).toContain('cannot add a Google Ads countdown headline');
    expect(googleCountdownDisabledRefusal({ eventStartDate: '2027-03-10' }, true)).toBeNull();
    expect(googleCountdownDisabledRefusal(undefined, false)).toBeNull();
    // An empty value asks for nothing, as for every cutover-only create field.
    for (const empty of [null, '', false, []]) expect(googleCountdownDisabledRefusal(empty, false)).toBeNull();
    expect(googleCountdownDisabledRefusal({}, false)).not.toBeNull();
  });
});

describe('googleCountdownWire', () => {
  it('trims and keeps only what differs from the defaults', () => {
    expect(googleCountdownWire({ eventStartDate: ' 2027-03-10 ', text: ' ', daysBefore: 0, global: false })).toEqual({ eventStartDate: '2027-03-10' });
    expect(googleCountdownWire({ eventStartDate: '2027-03-10', text: 'Opens in {COUNTDOWN}', daysBefore: 7, global: true })).toEqual({
      eventStartDate: '2027-03-10',
      text: 'Opens in {COUNTDOWN}',
      daysBefore: 7,
      global: true,
    });
    expect(googleCountdownWire(null)).toBeNull();
    // Explicit defaults are left out, as the tab's payload leaves them out: the same request either way.
    expect(googleCountdownWire({ eventStartDate: '2027-03-10', text: 'Starts in {COUNTDOWN}', daysBefore: 5 })).toEqual({ eventStartDate: '2027-03-10' });
  });
});

describe('googleCountdownWindowWarning', () => {
  it.each<[string, string, number | null, string, string, string | null]>([
    ['ends before the default window', '2027-03-23', null, '2027-03-01', '2027-03-10', 'first shows on 2027-03-18'],
    ['ends the day the window opens', '2027-03-23', null, '2027-03-01', '2027-03-18', null],
    ['ends the day before it opens', '2027-03-23', 5, '2027-03-01', '2027-03-17', 'first shows on 2027-03-18'],
    ['a longer lead reaches it', '2027-03-23', 14, '2027-03-01', '2027-03-10', null],
    ['window across a month', '2027-03-02', 5, '2027-02-01', '2027-02-20', 'first shows on 2027-02-25'],
    ['starts on the event day', '2027-03-23', null, '2027-03-23', '2027-03-30', 'on or after the event starts'],
    ['starts after the event', '2027-03-23', null, '2027-04-01', '2027-04-07', 'on or after the event starts'],
    ['no end date yet', '2027-03-23', null, '', '', null],
    ['bad lead left to the refusal', '2027-03-23', Number.NaN, '2027-03-01', '2027-03-10', null],
    // A lead past JavaScript's date range must not throw while rendering.
    ['lead out of date range', '2027-03-23', 1_000_000_000, '2027-03-01', '2027-03-10', null],
    ['lead before year 1000', '2027-03-23', 101_000_000, '2027-03-01', '2027-03-10', null],
    // Google's docs disagree on the countdown's time zone, so both notes hedge rather than promise it never shows.
    ['early end hedges', '2027-03-23', null, '2027-03-01', '2027-03-10', 'may not show the countdown headline'],
    ['late start hedges', '2027-03-23', null, '2027-03-23', '2027-03-30', 'may not show the countdown headline'],
  ])('%s', (_, event, days, start, end, want) => {
    const got = googleCountdownWindowWarning(event, days, start, end);
    if (want === null) expect(got).toBeNull();
    else expect(got).toContain(want);
  });
});
