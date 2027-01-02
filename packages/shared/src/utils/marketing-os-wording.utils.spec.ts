// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { describe, expect, it } from 'vitest';

import { marketingOsWording } from './marketing-os-wording.utils';

const without = (before: string, after: string, kind: 'added' | 'removed') =>
  marketingOsWording(before, after)
    .filter((part) => part.kind !== kind)
    .map((part) => part.text)
    .join('');

describe('marketingOsWording', () => {
  it('marks the words that changed', () => {
    expect(marketingOsWording('We build it.', 'We make it.')).toEqual([
      { kind: 'same', text: 'We ' },
      { kind: 'removed', text: 'build' },
      { kind: 'added', text: 'make' },
      { kind: 'same', text: ' it.' },
    ]);
    expect(marketingOsWording('Same', 'Same')).toEqual([{ kind: 'same', text: 'Same' }]);
    expect(marketingOsWording('', '')).toEqual([]);
  });

  it.each([
    ['', 'New text'],
    ['Old text', ''],
    ['One, two\n three', 'Two and  one\nthree!'],
    [`${'word '.repeat(1500)}end`, `${'word '.repeat(1400)}stop ${'more '.repeat(90)}end`],
  ])('gives both texts back unchanged', (before, after) => {
    expect(without(before, after, 'added')).toBe(before);
    expect(without(before, after, 'removed')).toBe(after);
  });
});
