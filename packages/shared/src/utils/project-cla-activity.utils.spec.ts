// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { describe, expect, it } from 'vitest';

import { isEasyClaEventsNextKey } from './project-cla-activity.utils';

describe('isEasyClaEventsNextKey', () => {
  it.each([
    ['base64 with padding', 'eyJldmVudF9pZCI6eyJTIjoiYWJjIn19'],
    ['base64 with + and /', 'ab+cd/ef=='],
    ['the longest accepted key', 'a'.repeat(2048)],
  ])('accepts %s', (_label, raw) => {
    expect(isEasyClaEventsNextKey(raw)).toBe(true);
  });

  it.each([
    ['an empty string', ''],
    ['a key over 2048 characters', 'a'.repeat(2049)],
    ['a space, as a + decoded from a query string becomes', 'ab cd'],
    ['a URL-safe base64 character', 'ab-cd_ef'],
    ['a non-string', 42],
  ])('rejects %s', (_label, raw) => {
    expect(isEasyClaEventsNextKey(raw)).toBe(false);
  });
});
