// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { describe, expect, it } from 'vitest';

import { campaignBriefCopyText } from './campaign-brief-copy.utils';

describe('campaignBriefCopyText', () => {
  const streamed = '{"google_search":{},"google_display":{}}';

  it.each([
    ['the checked copy when it parsed', { google_search: { headlines: ['A'] } }, JSON.stringify({ google_search: { headlines: ['A'] } }, null, 2)],
    ['the streamed text when the answer did not parse', { raw: 'not json' }, streamed],
    ['the streamed text when there is no copy yet', null, streamed],
    ['an empty object for a brief with no ad copy', {}, '{}'],
    [
      'the edited blocks, without raw, when an unparsed answer was then edited',
      { raw: 'not json', google_search: { headlines: ['Edited'] } },
      JSON.stringify({ google_search: { headlines: ['Edited'] } }, null, 2),
    ],
  ])('copies %s', (_label, copy, expected) => {
    expect(campaignBriefCopyText(copy, streamed)).toBe(expected);
  });
});
