// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { describe, expect, it } from 'vitest';

import { usableEventUid } from './wallet-pass-event-uid.util';

describe('usableEventUid', () => {
  it.each(['lfpl7ZCH2OcerPMbRR', 'evt_9', 'a-b_c'])('accepts the event service key %s unchanged', (id) => {
    expect(usableEventUid(id)).toBe(id);
  });

  it.each(['gatewaze_f5e7a4b6-7bc2-491e-a837-8f1276584c1b', 'GATEWAZE_abc', 'Gatewaze_x'])('never accepts the Gatewaze id %s', (id) => {
    expect(usableEventUid(id)).toBeNull();
  });

  it.each([undefined, null, 42, {}, '', '../etc', 'has space', 'a'.repeat(65)])('rejects %j', (value) => {
    expect(usableEventUid(value)).toBeNull();
  });
});
