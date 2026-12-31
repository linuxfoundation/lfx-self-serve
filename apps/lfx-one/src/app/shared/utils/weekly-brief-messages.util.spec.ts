// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { describe, expect, it } from 'vitest';

import { weeklyBriefGenerateErrorDetail } from './weekly-brief-messages.util';

describe('weeklyBriefGenerateErrorDetail', () => {
  it('says a refused generate is a permission problem, not something to retry', () => {
    expect(weeklyBriefGenerateErrorDetail(403, false)).toBe(
      'You do not have permission to generate this brief. Ask a group manager or a project administrator.'
    );
  });

  it('keeps the retry message for an unexpected failure', () => {
    expect(weeklyBriefGenerateErrorDetail(500, false)).toBe('Failed to generate brief. Please try again.');
  });
});
