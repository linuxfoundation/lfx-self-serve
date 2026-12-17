// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { formatUtcDateRangeLabel } from '@lfx-one/shared/utils';
import { describe, expect, it } from 'vitest';

import { UtcDateRangePipe } from './utc-date-range.pipe';

describe('UtcDateRangePipe', () => {
  it('formats a UTC window like the shared label helper', () => {
    const start = '2026-09-20T00:00:00Z';
    const end = '2026-09-26T23:59:59Z';
    expect(new UtcDateRangePipe().transform(start, end)).toBe(formatUtcDateRangeLabel(start, end));
  });
});
