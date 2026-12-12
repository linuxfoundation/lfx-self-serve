// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { describe, expect, it } from 'vitest';

import { googleSearchEventNamePhrases, googleSearchKeywordGroups } from './campaign-google-keyword-groups.utils';

const text = (keyword: string): string => keyword;

describe('googleSearchEventNamePhrases', () => {
  it.each([
    ['KubeCon + CloudNativeCon Japan 2026', [['kubecon'], ['cloudnativecon']]],
    ['KubeCon + CloudNativeCon Europe 2027', [['kubecon'], ['cloudnativecon']]],
    ['Open Source Summit North America 2027', [['open', 'source', 'summit']]],
    ['Open Nexus India', [['open', 'nexus']]],
    [
      'AI_dev: Open Source GenAI & ML Summit Europe',
      [
        ['ai', 'dev'],
        ['open', 'source', 'genai'],
        ['ml', 'summit'],
      ],
    ],
    ['Open Source Summit - Japan 2027', [['open', 'source', 'summit']]],
    ['OSS NA 2027', []],
  ])('names %s by its parts, without year or place', (name, phrases) => {
    expect(googleSearchEventNamePhrases(name)).toEqual(phrases);
  });

  it('gives nothing for a missing, non-string, place-only or oversized name', () => {
    expect(googleSearchEventNamePhrases(undefined)).toEqual([]);
    expect(googleSearchEventNamePhrases(42)).toEqual([]);
    expect(googleSearchEventNamePhrases('Europe 2027')).toEqual([]);
    expect(googleSearchEventNamePhrases('KubeCon '.repeat(40))).toEqual([]);
  });
});

describe('googleSearchKeywordGroups', () => {
  it('puts keywords that name the event in one group and topic keywords in the other, in order', () => {
    const groups = googleSearchKeywordGroups(
      ['kubecon japan', 'kubernetes ai conference japan', 'KubeCon 2026 tickets', 'cloud native conference', 'cloudnativecon', 'platform engineering event'],
      text,
      'KubeCon + CloudNativeCon Japan 2026'
    );
    expect(groups).toEqual({
      event: ['kubecon japan', 'KubeCon 2026 tickets', 'cloudnativecon'],
      topics: ['kubernetes ai conference japan', 'cloud native conference', 'platform engineering event'],
    });
  });

  it('matches a multi-word name in a row, or spelt as one word', () => {
    const groups = googleSearchKeywordGroups(
      ['open source summit 2027', 'opensourcesummit', 'open source conference', 'summit open source'],
      text,
      'Open Source Summit North America 2027'
    );
    expect(groups).toEqual({ event: ['open source summit 2027', 'opensourcesummit'], topics: ['open source conference', 'summit open source'] });
  });

  /** #7125: the reviewer found these variations of KubeCon Europe's name filed as topics. */
  it('matches a name written with spaces, but not a longer word that starts like it', () => {
    const groups = googleSearchKeywordGroups(
      ['kube con europe', 'cloud native con 2027', 'cloud native conference', 'kubernetes conference europe', 'kube native'],
      text,
      'KubeCon + CloudNativeCon Europe 2027'
    );
    expect(groups).toEqual({
      event: ['kube con europe', 'cloud native con 2027'],
      topics: ['cloud native conference', 'kubernetes conference europe', 'kube native'],
    });
  });

  it('reads each keyword through the accessor', () => {
    const groups = googleSearchKeywordGroups(
      [
        { term: 'Open Nexus India', matchType: 'Exact' },
        { term: 'ai conference bengaluru', matchType: 'Phrase' },
      ],
      (keyword) => keyword.term,
      'Open Nexus India'
    );
    expect(groups?.event.map((keyword) => keyword.matchType)).toEqual(['Exact']);
    expect(groups?.topics.map((keyword) => keyword.matchType)).toEqual(['Phrase']);
  });

  it('keeps one group when either side would be empty, the name gives no phrase, or there are too many keywords', () => {
    expect(googleSearchKeywordGroups(['kubecon japan', 'kubecon tickets'], text, 'KubeCon Japan')).toBeNull();
    expect(googleSearchKeywordGroups(['kubernetes conference'], text, 'KubeCon Japan')).toBeNull();
    expect(googleSearchKeywordGroups([], text, 'KubeCon Japan')).toBeNull();
    expect(googleSearchKeywordGroups(['kubecon japan', 'kubernetes'], text, '')).toBeNull();
    expect(googleSearchKeywordGroups(['kubecon', ...Array.from({ length: 1000 }, () => 'kubernetes')], text, 'KubeCon Japan')).toBeNull();
  });
});
