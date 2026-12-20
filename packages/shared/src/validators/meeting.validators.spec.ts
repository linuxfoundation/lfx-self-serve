// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import type { AbstractControl } from '@angular/forms';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { ZOOM_EXPIRY_HORIZON_DAYS } from '../constants/meeting.constants';
import { zoomExpiryHorizonValidator } from './meeting.validators';

// The validator reads startDate/startTime/timezone off a FormGroup-shaped object via `.get(name)?.value`.
const group = (value: { startDate?: Date | null; startTime?: string; timezone?: string }): AbstractControl =>
  ({ get: (name: string) => ({ value: (value as Record<string, unknown>)[name] }) }) as AbstractControl;

describe('zoomExpiryHorizonValidator', () => {
  const NOW = new Date('2026-01-10T12:00:00.000Z');
  // startDate uses the local constructor: combineDateTime reads local wall-clock fields.
  const daysAhead = (days: number): Date => new Date(2026, 0, 10 + days);

  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(NOW);
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('accepts a meeting next week', () => {
    expect(zoomExpiryHorizonValidator()(group({ startDate: daysAhead(7), startTime: '9:00 AM', timezone: 'UTC' }))).toBeNull();
  });

  it('accepts a start inside the limit', () => {
    expect(zoomExpiryHorizonValidator()(group({ startDate: daysAhead(ZOOM_EXPIRY_HORIZON_DAYS - 1), startTime: '9:00 AM', timezone: 'UTC' }))).toBeNull();
  });

  it('refuses a start beyond the limit', () => {
    expect(zoomExpiryHorizonValidator()(group({ startDate: daysAhead(ZOOM_EXPIRY_HORIZON_DAYS + 1), startTime: '9:00 AM', timezone: 'UTC' }))).toEqual({
      zoomExpiryHorizon: true,
    });
  });

  it('refuses a meeting booked 414 days ahead, as NeoNephos TAC was', () => {
    expect(zoomExpiryHorizonValidator()(group({ startDate: daysAhead(414), startTime: '9:00 AM', timezone: 'UTC' }))).toEqual({ zoomExpiryHorizon: true });
  });

  it('has nothing to check until date, time and timezone are all set', () => {
    expect(zoomExpiryHorizonValidator()(group({ startDate: daysAhead(900), startTime: '', timezone: 'UTC' }))).toBeNull();
    expect(zoomExpiryHorizonValidator()(group({ startDate: null, startTime: '9:00 AM', timezone: 'UTC' }))).toBeNull();
    expect(zoomExpiryHorizonValidator()(group({ startDate: daysAhead(900), startTime: '9:00 AM', timezone: '' }))).toBeNull();
  });
});
