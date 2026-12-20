// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { describe, expect, it } from 'vitest';

import {
  GOOGLE_KEYWORD_ADD_CONFLICTS,
  GOOGLE_KEYWORD_ADD_ERROR_MESSAGES,
  GOOGLE_KEYWORD_ADD_OUTCOME_UNCONFIRMED,
  GOOGLE_KEYWORD_ADD_PAUSED_DETAIL,
  GOOGLE_KEYWORD_ADD_UNCONFIRMED_CODE,
} from '../constants/campaign-google-keyword-add.constants';
import type { KeywordMetrics } from '../interfaces/campaign.interface';
import type { CampaignServiceKeywordTargetingAdditions, GoogleKeywordAddEntry } from '../interfaces/campaign-optimize.interface';
import {
  classifyGoogleKeywordAddFailure,
  googleKeywordAddAnswerReadable,
  googleKeywordAddBlockedReason,
  googleKeywordAddAdGroups,
  googleKeywordAddConflictFor,
  googleKeywordAddOfferedFor,
  googleKeywordAdditionInput,
  googleKeywordAddOutcomeRows,
  googleKeywordAddRequestEntries,
  googleKeywordAddStagedAfter,
  googleKeywordAddText,
  readGoogleKeywordAddBody,
  summarizeGoogleKeywordAdd,
} from './campaign-google-keyword-add.utils';

const e = (text: string, matchType: GoogleKeywordAddEntry['matchType'] = 'Phrase', cpcBid: number | null = null): GoogleKeywordAddEntry => ({
  text,
  matchType,
  cpcBid,
});

describe('googleKeywordAddText', () => {
  it("splits on Go's whitespace set, as campaign-service's strings.Fields does", () => {
    expect(googleKeywordAddText(' cloud\u0085native\u3000 ebpf ')).toBe('cloud native ebpf');
    expect(googleKeywordAddText('cloud\ufeffnative')).toBe('cloud\ufeffnative');
  });
});

describe('googleKeywordAddRequestEntries', () => {
  it('collapses whitespace, drops refused entries and case-folded repeats per match type, keeping the first', () => {
    expect(googleKeywordAddRequestEntries([e('  Service   Mesh '), e('service mesh'), e('service mesh', 'Exact'), e('c++'), e(''), e('ΟΣ'), e('ος')])).toEqual([
      e('Service Mesh'),
      e('service mesh', 'Exact'),
      e('ΟΣ'),
    ]);
  });
});

describe('googleKeywordAddBlockedReason', () => {
  it('allows a valid batch', () => {
    expect(googleKeywordAddBlockedReason([e('kubecon', 'Exact', 2.5), e('cloud native', 'Broad')])).toBe('');
  });

  it.each([
    ['nothing staged', [], 'Enter at least one'],
    ['a character Google refuses', [e('c#')], 'letters, digits'],
    ['a zero-width no-break space', [e('cloud\ufeffnative')], 'letters, digits'],
    ['text over 80 characters', [e('a'.repeat(81))], 'longer than 80'],
    ['a bid under the minimum', [e('kubecon', 'Exact', 0.001)], 'from 0.01'],
    ['one keyword with two bids', [e('KubeCon', 'Exact', 1), e('kubecon', 'Exact', 2)], 'different bids'],
    ['more than 20 keywords', Array.from({ length: 21 }, (_, i) => e(`kw ${i}`)), 'at most 20'],
  ])('refuses %s', (_name, staged, reason) => {
    expect(googleKeywordAddBlockedReason(staged as GoogleKeywordAddEntry[])).toContain(reason);
  });
});

describe('readGoogleKeywordAddBody', () => {
  it('accepts exactly what the panel sends', () => {
    expect(readGoogleKeywordAddBody({ briefId: ' b1 ', adGroupId: '123', entries: [e('kubecon', 'Exact', 1.5)] })).toEqual({
      briefId: 'b1',
      adGroupId: '123',
      entries: [e('kubecon', 'Exact', 1.5)],
    });
  });

  it.each([
    ['an untrimmed keyword', { briefId: 'b', entries: [e(' kubecon')] }, 'entries'],
    ['a repeat', { briefId: 'b', entries: [e('a'), e('A')] }, 'entries'],
    ['a bad match type', { briefId: 'b', entries: [{ text: 'a', matchType: 'EXACT', cpcBid: null }] }, 'entries'],
    ['a bad ad group id', { briefId: 'b', adGroupId: '0x1', entries: [e('a')] }, 'adGroupId'],
    ['no brief', { entries: [e('a')] }, 'briefId'],
  ])('refuses %s', (_name, body, field) => {
    expect(readGoogleKeywordAddBody(body)).toMatchObject({ field });
  });
});

describe('the answer', () => {
  const sent = [e('kubecon', 'Exact', 2), e('cloud native'), e('ebpf', 'Broad')];
  const answer: CampaignServiceKeywordTargetingAdditions = {
    campaign_id: 'c1',
    ad_group_id: '9',
    applied_count: 1,
    results: [
      { keyword: 'kubecon', match_type: 'Exact', outcome: 'ALREADY_PRESENT', criterion_id: '5' },
      { keyword: 'cloud native', match_type: 'Phrase', outcome: 'APPLIED', criterion_id: '6' },
      { keyword: 'ebpf', match_type: 'Broad', outcome: 'FAILED', error_code: 'PAUSED' },
    ],
  };

  it('is readable only when every result names its keyword and match type', () => {
    expect(googleKeywordAddAnswerReadable('c1', sent, answer)).toBe(true);
    expect(googleKeywordAddAnswerReadable('c2', sent, answer)).toBe(false);
    const swapped = { ...answer, results: [answer.results[0], { ...answer.results[1], match_type: 'Exact' }, answer.results[2]] };
    expect(googleKeywordAddAnswerReadable('c1', sent, swapped)).toBe(false);
  });

  it('words each outcome, a paused match and an ignored bid', () => {
    const rows = googleKeywordAddOutcomeRows(sent, answer);
    expect(rows.map((row) => row.label)).toEqual(['Already in the ad group', 'Added', 'Not added']);
    expect(rows[0].detail).toContain('bid');
    expect(rows[2].detail).toBe(GOOGLE_KEYWORD_ADD_PAUSED_DETAIL);
    expect(summarizeGoogleKeywordAdd(rows)).toBe('1 added, 1 already in the ad group, 1 not added.');
  });

  it('keeps staged only what the answer did not confirm', () => {
    const rows = googleKeywordAddOutcomeRows(sent, answer);
    const after = googleKeywordAddStagedAfter([...sent, e('new one')], { pending: false, outcomeRows: rows, batchOutcome: null, sent });
    expect(after).toEqual([e('ebpf', 'Broad'), e('new one')]);
  });

  it('keeps a confirmed keyword whose bid was changed while the add ran', () => {
    const sentWithBid = [e('kubecon', 'Exact', 1)];
    const rows = googleKeywordAddOutcomeRows(sentWithBid, { ...answer, results: [{ keyword: 'kubecon', match_type: 'Exact', outcome: 'APPLIED' }] });
    const settled = { pending: false, outcomeRows: rows, batchOutcome: null, sent: sentWithBid };
    expect(googleKeywordAddStagedAfter([e('kubecon', 'Exact', 2)], settled)).toEqual([e('kubecon', 'Exact', 2)]);
    expect(googleKeywordAddStagedAfter([e('kubecon', 'Exact', 1.0)], settled)).toEqual([]);
  });
});

describe('googleKeywordAdditionInput', () => {
  it('sends a bid only when set', () => {
    expect(googleKeywordAdditionInput(e('a', 'Exact', 1))).toEqual({ text: 'a', match_type: 'Exact', cpc_bid: 1 });
    expect(googleKeywordAdditionInput(e('a'))).toEqual({ text: 'a', match_type: 'Phrase' });
  });
});

describe('failures', () => {
  it('maps campaign-service sentences to codes', () => {
    expect(googleKeywordAddConflictFor('this campaign does not bid Manual CPC, so a keyword CPC bid would never be used')?.code).toBe(
      GOOGLE_KEYWORD_ADD_CONFLICTS[1].code
    );
    expect(googleKeywordAddConflictFor('this campaign has several ad groups — name one with ad_group_id; nothing was added')?.code).toBe(
      GOOGLE_KEYWORD_ADD_CONFLICTS[2].code
    );
    expect(googleKeywordAddConflictFor('something else')).toBeNull();
  });

  it('is unconfirmed unless the BFF answered a definite refusal', () => {
    expect(classifyGoogleKeywordAddFailure(503, GOOGLE_KEYWORD_ADD_UNCONFIRMED_CODE, true).message).toBe(GOOGLE_KEYWORD_ADD_OUTCOME_UNCONFIRMED);
    expect(classifyGoogleKeywordAddFailure(400, null, false).state).toBe('unconfirmed');
    expect(classifyGoogleKeywordAddFailure(400, null, true)).toEqual({ state: 'failed', message: GOOGLE_KEYWORD_ADD_ERROR_MESSAGES.refused });
    expect(classifyGoogleKeywordAddFailure(409, GOOGLE_KEYWORD_ADD_CONFLICTS[0].code, true).message).toBe(GOOGLE_KEYWORD_ADD_CONFLICTS[0].message);
  });
});

describe('the row', () => {
  it('offers the add on a Google Search or unrecorded-variant row with the flag on', () => {
    expect(googleKeywordAddOfferedFor(true, 'google-ads', 'default')).toBe(true);
    expect(googleKeywordAddOfferedFor(true, 'google-ads', undefined)).toBe(true);
    expect(googleKeywordAddOfferedFor(true, 'google-ads', 'display')).toBe(false);
    expect(googleKeywordAddOfferedFor(true, 'reddit-ads', 'default')).toBe(false);
    expect(googleKeywordAddOfferedFor(false, 'google-ads', 'search')).toBe(false);
  });

  it("lists one campaign's ad groups once each", () => {
    const k = (campaignId: string, adGroupId: string, adGroup: string): KeywordMetrics => ({
      keyword: 'kubecon',
      matchType: 'PHRASE',
      qualityScore: null,
      status: 'ENABLED',
      adGroup,
      adGroupId,
      criterionId: '1',
      campaign: 'KubeCon Search',
      campaignId,
      googleAdsUrl: '',
      impressions: 0,
      clicks: 0,
      ctr: 0,
      avgCpc: 0,
      spend: 0,
      conversions: 0,
    });
    expect(googleKeywordAddAdGroups([k('1', '10', 'Event'), k('2', '20', 'Other'), k('1', '11', 'Topics'), k('1', '10', 'Event')], '1')).toEqual([
      { id: '10', name: 'Event' },
      { id: '11', name: 'Topics' },
    ]);
    expect(googleKeywordAddAdGroups([k('1', '10', 'Event')], undefined)).toEqual([]);
  });
});
