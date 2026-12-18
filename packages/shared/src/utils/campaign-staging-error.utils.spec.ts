// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { describe, expect, it } from 'vitest';

import { CAMPAIGN_RECONCILIATION_GUIDANCE } from '../constants/campaign.constants';

import { campaignStagingErrorMessage, isCampaignReconciliationError } from './campaign-staging-error.utils';

const FALLBACK = 'The draft could not be created in HubSpot.';

/** campaign-service's own text, verbatim from `orchestrator.go`'s `unfinishedResult`. */
const RECONCILE = 'a prior dispatch left an incomplete campaign upstream; reconciliation required';

describe('campaignStagingErrorMessage', () => {
  it('answers empty for a job that did not fail', () => {
    expect(campaignStagingErrorMessage({ errors: [], platformResults: [{ platform: 'hubspot', ok: true }] }, FALLBACK)).toBe('');
  });

  it('answers empty when the contract omits platformResults entirely', () => {
    // An older service sends no rows; that is not a failure, and reading it as one reported every
    // successful staging as an error.
    expect(campaignStagingErrorMessage({ errors: [] }, FALLBACK)).toBe('');
  });

  /**
   * The bug this function exists for: campaign-service puts the REASON on the platform row and
   * leaves `errors[0]` holding generic text, so reading `errors` first stranded the operator with
   * "campaign creation failed" and nothing to act on.
   */
  it("prefers the platform row's reason over the job's generic text", () => {
    expect(
      campaignStagingErrorMessage(
        { errors: ['campaign creation failed'], platformResults: [{ platform: 'hubspot', ok: false, error: 'no audience found for this brief' }] },
        FALLBACK
      )
    ).toBe('no audience found for this brief');
  });

  it("falls back to the job's text when the failed row carries no reason", () => {
    expect(campaignStagingErrorMessage({ errors: ['campaign creation failed'], platformResults: [{ platform: 'hubspot', ok: false }] }, FALLBACK)).toBe(
      'campaign creation failed'
    );
  });

  it('treats a blank row error as no reason rather than blanking the message', () => {
    expect(
      campaignStagingErrorMessage({ errors: ['campaign creation failed'], platformResults: [{ platform: 'hubspot', ok: false, error: '   ' }] }, FALLBACK)
    ).toBe('campaign creation failed');
  });

  it('uses the fallback when a row fails with neither its own reason nor a job error', () => {
    expect(campaignStagingErrorMessage({ errors: [], platformResults: [{ platform: 'hubspot', ok: false }] }, FALLBACK)).toBe(FALLBACK);
  });

  it('reports a job-level failure even when no hubspot row is present', () => {
    expect(campaignStagingErrorMessage({ errors: ['campaign creation failed'] }, FALLBACK)).toBe('campaign creation failed');
  });

  it('ignores rows for other platforms', () => {
    expect(campaignStagingErrorMessage({ errors: [], platformResults: [{ platform: 'google-ads', ok: false, error: 'google refused' }] }, FALLBACK)).toBe('');
  });

  describe('the reconciliation refusal', () => {
    it('appends what to do about it, because the remedy is on another tab', () => {
      expect(
        campaignStagingErrorMessage({ errors: ['campaign creation failed'], platformResults: [{ platform: 'hubspot', ok: false, error: RECONCILE }] }, FALLBACK)
      ).toBe(`${RECONCILE}. ${CAMPAIGN_RECONCILIATION_GUIDANCE}`);
    });

    it('does not double the full stop when upstream ends the sentence itself', () => {
      expect(campaignStagingErrorMessage({ errors: [], platformResults: [{ platform: 'hubspot', ok: false, error: `${RECONCILE}.` }] }, FALLBACK)).toBe(
        `${RECONCILE}. ${CAMPAIGN_RECONCILIATION_GUIDANCE}`
      );
    });

    // Upstream sends the refusal as a bare literal today (the row it means travels in separate
    // fields). This guards the loose match itself: wrapping or re-wording must not silence the
    // guidance, because losing it fails silently.
    it('still matches when the refusal is wrapped in other text', () => {
      const named = `campaign "x402 — 060881fd": ${RECONCILE}`;
      expect(campaignStagingErrorMessage({ errors: [], platformResults: [{ platform: 'hubspot', ok: false, error: named }] }, FALLBACK)).toBe(
        `${named}. ${CAMPAIGN_RECONCILIATION_GUIDANCE}`
      );
    });

    it('adds no guidance to an ordinary failure', () => {
      expect(campaignStagingErrorMessage({ errors: [], platformResults: [{ platform: 'hubspot', ok: false, error: 'no audience' }] }, FALLBACK)).toBe(
        'no audience'
      );
    });
  });
});

describe('isCampaignReconciliationError', () => {
  it('matches the service text', () => {
    expect(isCampaignReconciliationError(RECONCILE)).toBe(true);
  });

  it('matches regardless of case, so an upstream capitalisation change does not silence it', () => {
    expect(isCampaignReconciliationError('Reconciliation Required')).toBe(true);
  });

  it('does not match an unrelated message', () => {
    expect(isCampaignReconciliationError('campaign creation failed')).toBe(false);
  });
});
