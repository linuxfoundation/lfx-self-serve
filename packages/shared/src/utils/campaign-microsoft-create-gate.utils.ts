// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { CampaignBiddingCapabilityBlock, MicrosoftCreateCapabilityFacts } from '../interfaces/campaign.interface';

/**
 * Why a Microsoft create must wait for the create-capability read, or `null` once it has answered (#7003).
 *
 * Until it answers, `microsoftScheduleEnabled` is `null` and the request leaves out the flight dates, so a quick
 * Create made a Microsoft campaign with no start or end date even where the deployment applies them. So it waits, on
 * the terms of `redditCreateCapabilityBlock`: `pending` while a read is out, `unsaved` when there is no saved brief to
 * read against, and `failed` otherwise, which offers a Retry. A `false` answer is an answer (the section says the dates
 * are ignored), and where briefs are not persisted at all no read can run, so nothing waits.
 */
export function microsoftCreateCapabilityBlock(facts: MicrosoftCreateCapabilityFacts): CampaignBiddingCapabilityBlock | null {
  if (!facts.microsoftSelected || facts.microsoftScheduleEnabled !== null || facts.persistenceOff) {
    return null;
  }
  if (facts.read === 'pending') {
    return { kind: 'pending', message: 'Checking whether this deployment applies the flight dates to Microsoft Ads…' };
  }
  if (!facts.briefSaved) {
    return {
      kind: 'unsaved',
      message: "Microsoft campaigns can't be created until this brief is saved: whether the flight dates can be sent is checked against the saved brief.",
    };
  }
  return {
    kind: 'failed',
    message:
      "Could not check whether this deployment applies the flight dates to Microsoft Ads, so a Microsoft campaign can't be created yet. Retry the check.",
  };
}
