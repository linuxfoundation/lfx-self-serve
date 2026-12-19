// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { describe, expect, it } from 'vitest';

import {
  googleAdditionalSearchAdRequest,
  googleAdditionalSearchAdsPinsRefusal,
  googleRsaPinsPayload,
  googleRsaPinsRefusal,
} from './campaign-google-rsa-pins.utils';

const pin = (text: string, pinnedField: string) => ({ text, pinnedField });

describe('googleRsaPinsPayload', () => {
  it('pairs each non-blank pinned line with its pin, trimmed', () => {
    expect(googleRsaPinsPayload([' A ', 'B', '', 'C'], ['HEADLINE_1', '', 'HEADLINE_2', 'HEADLINE_3'])).toEqual([
      pin('A', 'HEADLINE_1'),
      pin('C', 'HEADLINE_3'),
    ]);
  });
  it('is empty with no pin chosen', () => {
    expect(googleRsaPinsPayload(['A', 'B'], [])).toEqual([]);
  });
});

describe('googleRsaPinsRefusal', () => {
  const h = ['A', 'B', 'C', 'D'];
  it.each<[string, 'headline' | 'description', unknown, unknown, string | null]>([
    ['no pins', 'headline', h, [], null],
    ['absent or null pins', 'headline', h, null, null],
    [
      'two lines Go decodes to one, pinned apart',
      'headline',
      ['A\ud800', 'A\ud801', 'B', 'C'],
      [pin('A\ud800', 'HEADLINE_1'), pin('A\ud801', 'HEADLINE_2')],
      'The headline "A\ufffd" is pinned to two positions; keep one pin.',
    ],
    ['pins that are not a list', 'headline', h, pin('A', 'HEADLINE_1'), 'The headline pins must be a list of {text, pinnedField}.'],
    ['one pin', 'headline', h, [pin('A', 'HEADLINE_1')], null],
    ['field case-insensitive', 'headline', h, [pin('A', 'headline_2')], null],
    ['blank text', 'headline', h, [pin(' ', 'HEADLINE_1')], 'A headline pin names no headline; pin a line that has text.'],
    [
      'wrong kind',
      'headline',
      h,
      [pin('A', 'DESCRIPTION_1')],
      'The headline "A" cannot be pinned to DESCRIPTION_1; a headline takes HEADLINE_1, HEADLINE_2, HEADLINE_3.',
    ],
    [
      'output-only field',
      'headline',
      h,
      [pin('A', 'HEADLINE_LONG')],
      'The headline "A" cannot be pinned to HEADLINE_LONG; a headline takes HEADLINE_1, HEADLINE_2, HEADLINE_3.',
    ],
    ['names no line', 'headline', h, [pin('Z', 'HEADLINE_1')], 'The headline pin "Z" names no headline of this ad.'],
    [
      'one line two positions',
      'headline',
      ['A', 'A', 'B', 'C'],
      [pin('A', 'HEADLINE_1'), pin('A', 'HEADLINE_2')],
      'The headline "A" is pinned to two positions; keep one pin.',
    ],
    [
      'all three to position 1',
      'headline',
      ['A', 'B', 'C'],
      [pin('A', 'HEADLINE_1'), pin('B', 'HEADLINE_1'), pin('C', 'HEADLINE_1')],
      'The headline pins leave 2 position(s) for unpinned headlines but only 0 headline(s) are unpinned. Google fills every position, so unpin a headline or add another.',
    ],
    ['two to position 1 with two unpinned (boundary)', 'headline', h, [pin('A', 'HEADLINE_1'), pin('B', 'HEADLINE_1')], null],
    ['exactly 3 pinned to 3 positions', 'headline', ['A', 'B', 'C'], [pin('A', 'HEADLINE_1'), pin('B', 'HEADLINE_2'), pin('C', 'HEADLINE_3')], null],
    ['padding counts as unpinned', 'headline', ['A'], [pin('A', 'HEADLINE_1')], null],
    [
      'line past the 15 cap names nothing',
      'headline',
      [...Array.from({ length: 15 }, (_, i) => `L${i}`), 'X'],
      [pin('X', 'HEADLINE_1')],
      'The headline pin "X" names no headline of this ad.',
    ],
    [
      'description fill rule',
      'description',
      ['A', 'B'],
      [pin('A', 'DESCRIPTION_1'), pin('B', 'DESCRIPTION_1')],
      'The description pins leave 1 position(s) for unpinned descriptions but only 0 description(s) are unpinned. Google fills every position, so unpin a description or add another.',
    ],
    ['descriptions both positions', 'description', ['A', 'B'], [pin('A', 'DESCRIPTION_1'), pin('B', 'DESCRIPTION_2')], null],
  ])('%s', (_name, kind, lines, pins, expected) => {
    expect(googleRsaPinsRefusal(kind, lines, pins)).toBe(expected);
  });
});

describe('googleAdditionalSearchAdRequest', () => {
  const ad = { headlines: ['A', ' ', 'B'], descriptions: ['D1', 'D2'], path1: 'x' };
  it.each<[string, Record<string, unknown>, Record<string, unknown>]>([
    ['no pins: the entry as before', {}, { headlines: ['A', ' ', 'B'], descriptions: ['D1', 'D2'], path1: 'x', path2: '' }],
    [
      'pins by line, a blank line dropped',
      { headlinePinFields: ['HEADLINE_1', 'HEADLINE_2', 'HEADLINE_3'], descriptionPinFields: ['', 'DESCRIPTION_2'] },
      {
        headlines: ['A', ' ', 'B'],
        descriptions: ['D1', 'D2'],
        path1: 'x',
        path2: '',
        headlinePins: [pin('A', 'HEADLINE_1'), pin('B', 'HEADLINE_3')],
        descriptionPins: [pin('D2', 'DESCRIPTION_2')],
      },
    ],
    [
      'all unpinned',
      { headlinePinFields: ['', ''], descriptionPinFields: [] },
      { headlines: ['A', ' ', 'B'], descriptions: ['D1', 'D2'], path1: 'x', path2: '' },
    ],
  ])('%s', (_name, pins, expected) => {
    expect(googleAdditionalSearchAdRequest({ ...ad, ...pins })).toEqual(expected);
  });
});

describe('googleAdditionalSearchAdsPinsRefusal', () => {
  const ad = (headlinePins?: unknown, descriptionPins?: unknown) => ({
    headlines: ['A', 'B', 'C', 'D'],
    descriptions: ['D1', 'D2', 'D3'],
    headlinePins,
    descriptionPins,
  });
  it.each<[string, unknown, string | null]>([
    ['no ads', undefined, null],
    ['not a list (left to the ads refusal)', 'x', null],
    ['ads without pins', [ad(), ad()], null],
    ['a servable pin on ad 3', [ad(), ad([pin('A', 'HEADLINE_1')], [pin('D1', 'DESCRIPTION_1')])], null],
    ["a pin naming another ad's line, on ad 2", [ad([pin('Z', 'HEADLINE_1')])], 'Ad 2: The headline pin "Z" names no headline of this ad.'],
    [
      'an unfillable description set on ad 3',
      [ad(), ad(undefined, [pin('D1', 'DESCRIPTION_1'), pin('D2', 'DESCRIPTION_1'), pin('D3', 'DESCRIPTION_1')])],
      'Ad 3: The description pins leave 1 position(s) for unpinned descriptions but only 0 description(s) are unpinned. Google fills every position, so unpin a description or add another.',
    ],
    [
      'headlines judged before descriptions',
      [ad([pin('A', 'DESCRIPTION_1')], [pin('Z', 'DESCRIPTION_1')])],
      expect.stringContaining('Ad 2: The headline "A" cannot be pinned'),
    ],
  ])('%s', (_name, ads, expected) => {
    expect(googleAdditionalSearchAdsPinsRefusal(ads)).toEqual(expected);
  });
});
