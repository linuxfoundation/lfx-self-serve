// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { describe, expect, it } from 'vitest';

import {
  googleDemandGenChannelsField,
  googleDemandGenChannelsFromDraft,
  googleDemandGenChannelsHeldMessage,
  googleDemandGenChannelsInputError,
  googleDemandGenChannelsRefusal,
} from './campaign-google-demand-gen-channels.utils';

describe('googleDemandGenChannelsRefusal', () => {
  const pick = ['YOUTUBE_SHORTS', 'DISCOVER'];
  it.each([
    ['absent, flag off', undefined, false, 'demand-gen', null],
    ['null, flag off', null, false, 'search', null],
    ['a list on Demand Gen', pick, true, 'demand-gen', null],
    ['in-stream alone (the image-ad check is campaign-service’s)', ['YOUTUBE_IN_STREAM'], true, 'demand-gen', null],
    ['a list while the flag is off', pick, false, 'demand-gen', 'not enabled on this deployment'],
    ['Display', pick, true, 'display', 'only on Demand Gen campaigns'],
    ['a non-list', 'GMAIL', true, 'demand-gen', 'must be a list'],
    ['an empty list', [], true, 'demand-gen', 'at least one'],
    ['an unknown channel', ['MAPS'], true, 'demand-gen', 'unknown channel'],
    ['lower case', ['gmail'], true, 'demand-gen', 'unknown channel'],
    ['a repeat', ['GMAIL', 'GMAIL'], true, 'demand-gen', 'more than once'],
  ])('%s', (_label, value, enabled, channel, expected) => {
    const refusal = googleDemandGenChannelsRefusal(value, enabled, channel);
    if (expected === null) expect(refusal).toBeNull();
    else expect(refusal).toContain(expected);
  });
});

describe('googleDemandGenChannelsField', () => {
  it.each([
    ['demand-gen', ['GMAIL', 'DISPLAY'], { demandGenChannels: ['GMAIL', 'DISPLAY'] }],
    ['demand-gen', undefined, {}],
    ['demand-gen', [], {}],
    ['search', ['GMAIL'], {}],
  ])('on %s sends %o as %o', (channel, value, expected) => {
    expect(googleDemandGenChannelsField(channel, value)).toEqual(expected);
  });
});

describe('googleDemandGenChannelsInputError', () => {
  it('refuses YouTube in-stream alone only beside an image ad', () => {
    expect(googleDemandGenChannelsInputError(['YOUTUBE_IN_STREAM'], true)).toContain('Image ads cannot serve on YouTube in-stream');
    expect(googleDemandGenChannelsInputError(['YOUTUBE_IN_STREAM'], false)).toBeNull();
    expect(googleDemandGenChannelsInputError(['YOUTUBE_IN_STREAM', 'GMAIL'], true)).toBeNull();
  });

  it('says nothing for all channels and refuses none picked', () => {
    expect(googleDemandGenChannelsInputError(null, true)).toBeNull();
    expect(googleDemandGenChannelsInputError([], false)).toContain('at least one');
  });
});

describe('googleDemandGenChannelsHeldMessage', () => {
  it('says nothing for all channels, or when the list can be sent', () => {
    expect(googleDemandGenChannelsHeldMessage(null, false, false)).toBeNull();
    expect(googleDemandGenChannelsHeldMessage(['GMAIL'], true, true)).toBeNull();
  });

  it('names a firm no, and an unanswered capability, differently', () => {
    expect(googleDemandGenChannelsHeldMessage(['GMAIL'], false, false)).toContain('not available on this deployment');
    expect(googleDemandGenChannelsHeldMessage(['GMAIL'], null, false)).toContain('Could not confirm');
  });
});

describe('googleDemandGenChannelsFromDraft', () => {
  it.each([
    [
      ['DISCOVER', 'YOUTUBE_SHORTS'],
      ['YOUTUBE_SHORTS', 'DISCOVER'],
    ],
    [['GMAIL', 'MAPS', 'GMAIL'], ['GMAIL']],
    [[], []],
    [null, null],
    ['GMAIL', null],
  ])('restores %o as %o', (value, expected) => {
    expect(googleDemandGenChannelsFromDraft(value)).toEqual(expected);
  });
});
