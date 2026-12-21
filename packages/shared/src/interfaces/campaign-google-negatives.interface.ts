// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

// Removing negative keywords and attaching or detaching shared negative keyword lists on a live Google Ads campaign
// (G29, #7573), through campaign-service's `get-google-campaign-negatives`, `remove-google-negative-keywords` and
// `change-google-shared-negative-lists` (linuxfoundation/lfx-v2-campaign-service#961). Deep-imported like the G28
// keyword-add files, not re-exported from the interfaces barrel.

/** One campaign-level negative keyword criterion, as campaign-service reads it. */
export interface CampaignServiceGoogleNegativeKeyword {
  criterion_id: string;
  text: string;
  match_type: 'Exact' | 'Phrase' | 'Broad';
}

/** One shared negative keyword list attached to the campaign. */
export interface CampaignServiceGoogleSharedNegativeList {
  resource_name: string;
  id: string;
  name: string;
}

/** campaign-service's read of a Google campaign's negatives. */
export interface CampaignServiceGoogleCampaignNegatives {
  campaign_id: string;
  platform_campaign_id: string;
  negative_keywords: CampaignServiceGoogleNegativeKeyword[];
  shared_negative_lists: CampaignServiceGoogleSharedNegativeList[];
}

/** The outcome campaign-service gives each item of a negatives write. */
export type GoogleNegativeEditOutcome = 'APPLIED' | 'ALREADY_PRESENT' | 'FAILED' | 'UNCONFIRMED';

/** campaign-service's answer to a removal: one result per requested criterion, in request order. */
export interface CampaignServiceGoogleNegativeKeywordRemovals {
  campaign_id: string;
  results: { criterion_id: string; outcome: GoogleNegativeEditOutcome; error_code?: 'NOT_SENT' | 'REJECTED' }[];
  removed_count: number;
}

/** campaign-service's answer to an attach / detach: the attaches in request order, then the detaches. */
export interface CampaignServiceGoogleSharedNegativeListChanges {
  campaign_id: string;
  results: { resource_name: string; action: 'attach' | 'detach'; outcome: GoogleNegativeEditOutcome; error_code?: 'NOT_SENT' | 'REJECTED' }[];
  applied_count: number;
}

/** The BFF's reading of a removal body. */
export interface GoogleNegativeKeywordRemovalRequest {
  briefId: string;
  criterionIds: string[];
}

/** The BFF's reading of an attach / detach body. */
export interface GoogleSharedNegativeListChangeRequest {
  briefId: string;
  attach: string[];
  detach: string[];
}
