// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { describe, expect, it } from 'vitest';

import { OptimizationWriteStateService } from './optimization-write-state.service';

describe('OptimizationWriteStateService.enterContext (#7533)', () => {
  it('keeps the state for the first context and a tab rebuilt in the same one, and resets only on leaving it', () => {
    const state = new OptimizationWriteStateService();

    expect(state.enterContext('tlf\u0000b-1')).toBe(false);
    expect(state.enterContext('tlf\u0000b-1')).toBe(false);
    expect(state.enterContext('tlf\u0000b-2')).toBe(true);
    expect(state.enterContext('cncf\u0000b-2')).toBe(true);
    expect(state.enterContext('cncf\u0000b-2')).toBe(false);
  });
});
