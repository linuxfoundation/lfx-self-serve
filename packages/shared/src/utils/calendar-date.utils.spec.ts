// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { describe, expect, it } from 'vitest';

import { formatCalendarDateRange } from './calendar-date.utils';

describe('formatCalendarDateRange', () => {
  it('writes a range inside one month like the events list', () => {
    expect(formatCalendarDateRange('2027-04-28', '2027-04-29')).toBe('Apr 28 – 29, 2027');
    expect(formatCalendarDateRange('2027-03-15', '2027-03-18')).toBe('Mar 15 – 18, 2027');
  });

  it('writes a range across months and years', () => {
    expect(formatCalendarDateRange('2027-04-29', '2027-05-01')).toBe('Apr 29 – May 1, 2027');
    expect(formatCalendarDateRange('2026-12-30', '2027-01-02')).toBe('Dec 30, 2026 – Jan 2, 2027');
  });

  it('writes one day when there is no end, the end is the same day, or the end is before the start', () => {
    expect(formatCalendarDateRange('2027-04-28')).toBe('Apr 28, 2027');
    expect(formatCalendarDateRange('2027-04-28', null)).toBe('Apr 28, 2027');
    expect(formatCalendarDateRange('2027-04-28', '2027-04-28')).toBe('Apr 28, 2027');
    expect(formatCalendarDateRange('2027-04-28', '2027-04-20')).toBe('Apr 28, 2027');
  });

  it('is empty without a usable start', () => {
    expect(formatCalendarDateRange(null)).toBe('');
    expect(formatCalendarDateRange('')).toBe('');
    expect(formatCalendarDateRange('soon')).toBe('');
  });

  it.each(['Asia/Kolkata', 'Pacific/Auckland', 'America/Los_Angeles'])('keeps the calendar day in %s', (timeZone) => {
    const previous = process.env['TZ'];
    process.env['TZ'] = timeZone;
    try {
      expect(formatCalendarDateRange('2027-04-28', '2027-04-29')).toBe('Apr 28 – 29, 2027');
    } finally {
      if (previous === undefined) delete process.env['TZ'];
      else process.env['TZ'] = previous;
    }
  });
});
