// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { describe, expect, it } from 'vitest';

import { VOTE_LIST_OUTCOME_READ_BUDGET_MS, VOTE_LIST_OUTCOMES_BUDGET_MS, VOTE_LIST_OUTCOMES_MAX, VOTE_LIST_ROWS_PER_PAGE_OPTIONS } from './vote.constants';

describe('votes list outcomes limits (#7344)', () => {
  it('accepts exactly the largest page of the votes list in one request', () => {
    expect(VOTE_LIST_ROWS_PER_PAGE_OPTIONS).toContain(VOTE_LIST_OUTCOMES_MAX);
    for (const rows of VOTE_LIST_ROWS_PER_PAGE_OPTIONS) {
      expect(rows).toBeLessThanOrEqual(VOTE_LIST_OUTCOMES_MAX);
    }
  });

  it('gives up on one vote before the whole request runs out of time', () => {
    expect(VOTE_LIST_OUTCOME_READ_BUDGET_MS).toBeGreaterThan(0);
    expect(VOTE_LIST_OUTCOME_READ_BUDGET_MS).toBeLessThan(VOTE_LIST_OUTCOMES_BUDGET_MS);
  });
});
