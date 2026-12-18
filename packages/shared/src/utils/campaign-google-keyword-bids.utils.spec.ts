// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { describe, expect, it } from 'vitest';

import type { CampaignKeyword } from '../interfaces/campaign.interface';
import {
  googleKeywordBidKey,
  googleKeywordBidRows,
  googleKeywordBidsInputError,
  googleKeywordBidsRefusal,
  googleKeywordsWithBids,
} from './campaign-google-keyword-bids.utils';

const kw = (term: string, matchType: CampaignKeyword['matchType'] = 'Exact'): CampaignKeyword => ({ term, matchType, intentLevel: 'High', notes: '' });

describe('googleKeywordBidRows', () => {
  it('folds rows campaign-service dedupes into one, keeping order', () => {
    const rows = googleKeywordBidRows([kw('KubeCon'), kw(' kubecon '), kw('kubecon', 'Phrase'), kw('cloud')]);
    expect(rows.map((r) => `${r.term}/${r.matchType}`)).toEqual(['KubeCon/Exact', 'kubecon/Phrase', 'cloud/Exact']);
  });
});

describe('googleKeywordBidKey', () => {
  // campaign-service keys a duplicate on Go's TrimSpace and textfold.Key, not JS trim and toLowerCase.
  it.each<[string, string, string, boolean]>([
    ['final and medial sigma fold together', 'οσ', 'ος', true],
    ['U+0085 is trimmed as Go trims it', '\u0085kubecon', 'kubecon', true],
    ['U+FEFF is kept as Go keeps it', '\ufeffkubecon', 'kubecon', false],
    ['dotted capital I stays apart from i', '\u0130', 'i', false],
  ])('%s', (_name, a, b, same) => {
    expect(googleKeywordBidKey(a, 'Exact') === googleKeywordBidKey(b, 'EXACT')).toBe(same);
  });
});

describe('googleKeywordBidsInputError', () => {
  const key = googleKeywordBidKey('kubecon', 'Exact');
  it.each([
    ['', null],
    ['  ', null],
    ['0', null],
    ['0.01', null],
    ['100000', null],
    ['abc', 'The bid for "kubecon" must be a number.'],
    ['0x10', 'The bid for "kubecon" must be a number.'],
    ['1e2', 'The bid for "kubecon" must be a number.'],
    ['0b11', 'The bid for "kubecon" must be a number.'],
    ['0.001', 'The bid for "kubecon" must be between 0.01 and 100000.'],
    ['100000.01', 'The bid for "kubecon" must be between 0.01 and 100000.'],
    ['-1', 'The bid for "kubecon" must be between 0.01 and 100000.'],
  ])('%j -> %j', (raw, expected) => {
    expect(googleKeywordBidsInputError([kw('kubecon')], { [key]: raw })).toBe(expected);
  });
});

describe('googleKeywordsWithBids', () => {
  it('adds cpcBid only where a bid is typed, and returns untouched keywords as they came', () => {
    const a = kw('kubecon');
    const b = kw('cloud native');
    const out = googleKeywordsWithBids([a, b], { [googleKeywordBidKey('KUBECON', 'exact')]: ' 1.5 ', [googleKeywordBidKey('cloud native', 'Exact')]: '' });
    expect(out[0]).toEqual({ ...a, cpcBid: 1.5 });
    expect(out[1]).toBe(b);
    expect(JSON.stringify(googleKeywordsWithBids([a, b], {}))).toBe(JSON.stringify([a, b]));
    expect(googleKeywordsWithBids([a], { [googleKeywordBidKey('kubecon', 'Exact')]: '1e2' })[0]).toBe(a);
  });
});

describe('googleKeywordBidsRefusal', () => {
  const wire = (text: string, cpcBid?: number, matchType = 'EXACT') => ({ text, matchType, ...(cpcBid === undefined ? {} : { cpcBid }) });
  it.each<[string, unknown, unknown, string | null]>([
    ['no bids, any strategy', [wire('a')], 'maximize-conversions', null],
    ['bid under manual-cpc', [wire('a', 2)], 'manual-cpc', null],
    ['bid under the blank (manual-cpc) default', [wire('a', 2)], undefined, null],
    ['bid under a padded, upper-cased manual-cpc', [wire('a', 2)], ' MANUAL-CPC ', null],
    [
      'duplicates folding to one key with different bids',
      [wire('οσ', 2), wire('ος')],
      'manual-cpc',
      'Keyword "ος" (EXACT) is listed twice with different bids; keep one.',
    ],
    [
      'bid under an automated strategy',
      [wire('a', 2)],
      'maximize-clicks',
      'Keyword bids apply only under Manual CPC; Google ignores them under maximize-clicks. Clear the keyword bids or choose Manual CPC.',
    ],
    ['bid below range', [wire('a', 0.001)], 'manual-cpc', 'The bid for keyword "a" must be between 0.01 and 100000.'],
    ['bid above range', [wire('a', 100001)], 'manual-cpc', 'The bid for keyword "a" must be between 0.01 and 100000.'],
    ['non-number bid', [{ text: 'a', matchType: 'EXACT', cpcBid: '2' }], 'manual-cpc', 'The bid for keyword "a" must be a number.'],
    ['duplicates with one bid', [wire('A', 2), wire('a', 2)], 'manual-cpc', null],
    ['duplicates with different bids', [wire('A', 2), wire('a')], 'manual-cpc', 'Keyword "a" (EXACT) is listed twice with different bids; keep one.'],
    ['same text, other match type', [wire('a', 2), wire('a', 3, 'PHRASE')], 'manual-cpc', null],
    ['not a list', 'x', 'manual-cpc', null],
  ])('%s', (_name, keywords, strategy, expected) => {
    expect(googleKeywordBidsRefusal(keywords, strategy)).toBe(expected);
  });
});
