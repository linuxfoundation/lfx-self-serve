// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { CampaignBiddingCapabilityBlock, CampaignCapabilityReadState } from '../interfaces/campaign.interface';

/** The Google channels a brief's copy plans, as the Implement tab's channel boxes take them. */
export interface GoogleBriefChannelSeed {
  includeSearch: boolean;
  includeDemandGen: boolean;
}

/** What {@link googleCreateCapabilityBlock} reads. */
export interface GoogleCreateCapabilityFacts {
  /** Google Ads is among the selected platforms. */
  googleSelected: boolean;
  /** The Google create capability (`googleCreativeEnabled`): `null` until a read has answered. */
  googleCreativeEnabled: boolean | null;
  /** Where the create-capability read stands. */
  read: CampaignCapabilityReadState;
  /** The brief has been saved, so a read has a brief id to run against. */
  briefSaved: boolean;
  /**
   * Briefs are not persisted on this deployment (`off` with no brief id: the campaign-service cutover
   * is dark). No read can run, and the legacy creator reads none of the settings the read unlocks.
   */
  persistenceOff: boolean;
}

function hasBlock(copy: Record<string, unknown> | null | undefined, keys: readonly string[]): boolean {
  if (!copy) return false;
  const nested = copy['platforms'] as Record<string, unknown> | undefined;
  return [copy, nested].some((source) => keys.some((key) => source?.[key] !== null && typeof source?.[key] === 'object'));
}

/**
 * The Google channels the Implement tab opens with for a brief (#6655): the channels whose copy the
 * Plan tab showed. Search for a Search block, Demand Gen for a Demand Gen block (`google_display` or
 * `demand_gen`, flat or under `platforms`). The tab used to open on Search alone whatever the brief
 * planned, so a Search + Demand Gen plan was created as Search only, with the whole budget on it.
 * A brief with neither block opens on Search, as before.
 */
export function googleBriefChannelSeed(structuredCopy: Record<string, unknown> | null | undefined): GoogleBriefChannelSeed {
  const search = hasBlock(structuredCopy, ['google_search']);
  const demandGen = hasBlock(structuredCopy, ['google_display', 'demand_gen']);
  return { includeSearch: search || !demandGen, includeDemandGen: demandGen };
}

/**
 * Why a Google create must wait for the create-capability read, or `null` once it has answered (#6655).
 *
 * Until it answers, the tab cannot offer Demand Gen or Performance Max, and the bidding strategy,
 * languages, suggested negatives and schedule are left out of the request. A create then still
 * succeeds, but as a Search-only campaign that spends differently from the plan on screen. So it
 * waits, except where briefs are not persisted at all: `pending` while a read is out, `unsaved` when there is no saved brief to read against (saving
 * starts the read), and `failed` otherwise, which offers a Retry. A `false` answer is an answer, and
 * the controls it hides say so themselves.
 */
export function googleCreateCapabilityBlock(facts: GoogleCreateCapabilityFacts): CampaignBiddingCapabilityBlock | null {
  if (!facts.googleSelected || facts.googleCreativeEnabled !== null || facts.persistenceOff) {
    return null;
  }
  if (facts.read === 'pending') {
    return { kind: 'pending', message: 'Checking which Google campaign types this deployment can create…' };
  }
  if (!facts.briefSaved) {
    return {
      kind: 'unsaved',
      message:
        "Google campaigns can't be created until this brief is saved: the campaign types, bidding, languages and negatives it can send are checked against the saved brief.",
    };
  }
  return {
    kind: 'failed',
    message: "Could not check which Google campaign types this deployment can create, so a Google campaign can't be created yet. Retry the check.",
  };
}
