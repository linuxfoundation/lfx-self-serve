// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { CampaignBiddingCapabilityBlock, RedditCreateCapabilityFacts } from '../interfaces/campaign.interface';

/**
 * Why a Reddit create must wait for the create-capability read, or `null` once it has answered (#6877).
 *
 * Until it answers, every Reddit capability is `null`: the ad variants and the subreddit and interest lists fall back to
 * the brief's values, and the request leaves out the controls those capabilities show. A create then still succeeds, but
 * unlike the plan on screen. So it waits, on the terms of `googleCreateCapabilityBlock`: `pending` while a read is out,
 * `unsaved` when there is no saved brief to read against, and `failed` otherwise, which offers a Retry. A `false` answer
 * is an answer, and where briefs are not persisted at all no read can run, so nothing waits.
 */
export function redditCreateCapabilityBlock(facts: RedditCreateCapabilityFacts): CampaignBiddingCapabilityBlock | null {
  if (!facts.redditSelected || facts.redditCreativeEnabled !== null || facts.persistenceOff) {
    return null;
  }
  if (facts.read === 'pending') {
    return { kind: 'pending', message: 'Checking which Reddit settings this deployment can send…' };
  }
  if (!facts.briefSaved) {
    return {
      kind: 'unsaved',
      message:
        "Reddit campaigns can't be created until this brief is saved: the ads, communities and interests it can send are checked against the saved brief.",
    };
  }
  return {
    kind: 'failed',
    message: "Could not check which Reddit settings this deployment can send, so a Reddit campaign can't be created yet. Retry the check.",
  };
}
