// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { CampaignSurveyStage } from './campaign.interface';

/**
 * A partner foundation that promotes a study alongside LF Research.
 *
 * When one of these co-promotes, it runs its OWN send to its own subscribers, so those contacts
 * are carved out of the LF Research send rather than contacted twice.
 */
export interface CampaignSurveyAudiencePartner {
  /** Matched whole-word and case-insensitively against the campaign name. */
  readonly match: readonly string[];
  /** How the partner is named back to the operator and to the interpreter. */
  readonly label: string;
}

/** What a survey or report send's audience description is derived from. */
export interface CampaignSurveyAudienceInput {
  /** The pasted survey or report text. Its first line names the campaign. */
  sourceText: string;
  /** Which asset is being promoted. Decides the house list, the request's wording and the list search (survey vs report). */
  stage: CampaignSurveyStage;
}

/**
 * The audience a survey or report send starts from, derived from the pasted source text alone.
 *
 * A STARTING POINT, not a decision: `request` is put in "Describe the audience" and interpreted
 * into criteria the operator reads, edits and previews before anything is created in HubSpot.
 */
export interface CampaignSurveyAudiencePlan {
  /**
   * The plain-words description to interpret. Never longer than
   * `CAMPAIGN_SURVEY_AUDIENCE_REQUEST_MAX_LENGTH`, because upstream refuses a longer one outright.
   */
  request: string;
  /** The campaign name taken from the source text's first line; `''` when there is none. */
  campaignName: string;
  /** Name fragments to search the portal for, most specific first. */
  listSearchTerms: readonly string[];
  /** The partner foundation found in the campaign name, or `''` when none was. */
  partnerLabel: string;
}
