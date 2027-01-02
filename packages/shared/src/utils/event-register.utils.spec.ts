// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { describe, expect, it } from 'vitest';

import { maskConfirmationNumber, readableEventColor, withEventYear } from './event-register.utils';

describe('event register utils', () => {
  it('hides all but the last three characters of a confirmation number, and a short one whole', () => {
    expect(maskConfirmationNumber('ABCDEF123')).toBe('••••••123');
    expect(maskConfirmationNumber('AB1')).toBe('•••');
    expect(maskConfirmationNumber('')).toBe('');
  });

  it('keeps an event colour only when white reads on it', () => {
    expect(readableEventColor('#003764')).toBe('#003764');
    expect(readableEventColor('#ffee88')).toBeNull();
    expect(readableEventColor(undefined)).toBeNull();
  });

  it('adds the year to a name without one', () => {
    expect(withEventYear('Test Summit', '2027-03-16T09:00:00Z')).toBe('Test Summit 2027');
    expect(withEventYear('Test Summit 2027', '2027-03-16T09:00:00Z')).toBe('Test Summit 2027');
    expect(withEventYear('Test Summit', undefined)).toBe('Test Summit');
    expect(withEventYear('Test Summit', '2026-12-31T23:30:00Z', 'Asia/Tokyo')).toBe('Test Summit 2027');
    expect(withEventYear('Test Summit', '2027-03-16T09:00:00Z', 'Not/AZone')).toBe('Test Summit 2027');
  });
});
