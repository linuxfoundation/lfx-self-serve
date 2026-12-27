// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { describe, expect, it } from 'vitest';

import { CONFIRM_COMPANY_SNOOZE_MS } from '../constants/confirm-company.constants';
import { isConfirmCompanyDismissed } from './confirm-company.utils';

const NOW = 1_800_000_000_000;

describe('isConfirmCompanyDismissed', () => {
  it.each([
    ['nothing stored', null, false],
    ['"Don\'t ask again"', JSON.stringify({ never: true }), true],
    ['"Not now" still inside 30 days', JSON.stringify({ until: NOW + 1 }), true],
    ['"Not now" after 30 days', JSON.stringify({ until: NOW }), false],
    ['unreadable text', '{oops', false],
    ['an unrelated value', '42', false],
    ['a null document', 'null', false],
  ])('%s', (_label, raw, expected) => {
    expect(isConfirmCompanyDismissed(raw, NOW)).toBe(expected);
  });

  it('snoozes for 30 days', () => {
    expect(CONFIRM_COMPANY_SNOOZE_MS).toBe(30 * 24 * 60 * 60 * 1000);
  });
});
