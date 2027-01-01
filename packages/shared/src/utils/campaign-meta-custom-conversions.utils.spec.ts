// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { describe, expect, it } from 'vitest';

import { metaCustomConversionsFromPayload } from './campaign-meta-custom-conversions.utils';

describe('metaCustomConversionsFromPayload', () => {
  it('keeps the usable custom conversions, camel-cased and in order', () => {
    expect(
      metaCustomConversionsFromPayload({
        account_id: 'act_1',
        custom_conversions: [
          { id: '11', name: 'Event registration', custom_event_type: 'COMPLETE_REGISTRATION', is_archived: false, is_unavailable: false },
          { id: '12', name: 'Archived', is_archived: true },
          { id: '13', name: 'Unavailable', is_unavailable: true },
          { id: '14' },
          { id: '11', name: 'A repeat' },
          { id: 'x1', name: 'Not a Meta id' },
          null,
        ],
      })
    ).toEqual({
      accountId: 'act_1',
      customConversions: [
        { id: '11', name: 'Event registration', eventType: 'COMPLETE_REGISTRATION' },
        { id: '14', name: '' },
      ],
    });
  });

  it.each([[null], ['text'], [{ account_id: 'act_1' }], [{ custom_conversions: {} }]])('cannot read %j', (payload) => {
    expect(metaCustomConversionsFromPayload(payload)).toBeNull();
  });
});
