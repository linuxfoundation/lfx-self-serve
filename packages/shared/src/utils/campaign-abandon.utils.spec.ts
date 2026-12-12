// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { describe, expect, it } from 'vitest';

import { CAMPAIGN_ABANDON_CONFLICT_FALLBACK, CAMPAIGN_ABANDON_ERRORS, CAMPAIGN_ABANDON_FALLBACK } from '../constants/campaign-optimize.constants';
import { campaignAbandonErrorMessage, campaignAbandonEtag, campaignAbandonSaved } from './campaign-abandon.utils';

describe('campaignAbandonEtag (#7148)', () => {
  it.each([
    ['pending', 'b-1', '"3"', '"3"'],
    ['group_created', 'b-1', '"3"', '"3"'],
    ['unconfirmed', 'b-1', '"3"', '"3"'],
    ['created', 'b-1', '"3"', undefined],
    ['paused', 'b-1', '"3"', undefined],
    ['created_degraded', 'b-1', '"3"', undefined],
    ['deleted', 'b-1', '"3"', undefined],
    ['pending', '', '"3"', undefined],
    ['pending', null, '"3"', undefined],
    ['pending', 'b-1', '', undefined],
    ['pending', 'b-1', undefined, undefined],
  ])('status %s, brief %s, etag %s → %s', (status, briefId, etag, expected) => {
    expect(campaignAbandonEtag({ status, brief_id: briefId, etag })).toBe(expected);
  });
});

describe('campaignAbandonErrorMessage (#7148)', () => {
  it.each([
    [409, 'its create is still running', 'its create is still running'],
    [409, undefined, CAMPAIGN_ABANDON_CONFLICT_FALLBACK],
    [404, 'campaign not found', 'campaign not found'],
    [404, undefined, CAMPAIGN_ABANDON_ERRORS[404]],
    [403, 'relayed text is not shown', CAMPAIGN_ABANDON_ERRORS[403]],
    [412, undefined, CAMPAIGN_ABANDON_ERRORS[412]],
    [428, undefined, CAMPAIGN_ABANDON_ERRORS[428]],
    [503, undefined, CAMPAIGN_ABANDON_ERRORS[503]],
    [500, undefined, CAMPAIGN_ABANDON_FALLBACK],
    [0, undefined, CAMPAIGN_ABANDON_FALLBACK],
  ])('%s (relayed %s) → %s', (status, relayed, expected) => {
    expect(campaignAbandonErrorMessage(status, relayed)).toBe(expected);
  });
});

describe('campaignAbandonSaved (#7148)', () => {
  it.each([
    [502, true],
    [504, true],
    [409, false],
    [503, false],
    [500, false],
    [0, false],
  ])('%s → %s', (status, expected) => {
    expect(campaignAbandonSaved(status)).toBe(expected);
  });
});
