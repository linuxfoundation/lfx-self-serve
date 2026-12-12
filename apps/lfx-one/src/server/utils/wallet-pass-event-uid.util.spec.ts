// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { describe, expect, it } from 'vitest';

import { usableEventUid } from './wallet-pass-event-uid.util';

describe('usableEventUid', () => {
  it('accepts a well-formed opaque id', () => {
    expect(usableEventUid('abc123')).toBe('abc123');
    expect(usableEventUid('evt_1-A')).toBe('evt_1-A');
  });

  it('rejects a Gatewaze id, in any case', () => {
    expect(usableEventUid('gatewaze_42')).toBeNull();
    expect(usableEventUid('GATEWAZE_42')).toBeNull();
  });

  it('rejects anything that is not a plain id', () => {
    for (const value of [undefined, null, 42, ['abc'], '', 'a/b', '../x', 'a b', 'x'.repeat(65)]) {
      expect(usableEventUid(value)).toBeNull();
    }
  });
});
