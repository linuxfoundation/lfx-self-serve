// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { CampaignSurveyAudiencePartner } from '../interfaces/campaign-survey-audience.interface';

/**
 * The cap campaign-service puts on `interpret-custom-audience`'s `request`
 * (`design/audience_builder.go`, `MaxLength(2000)`).
 *
 * Upstream REFUSES a longer request rather than cutting it, so a generated description that
 * ignores this cap fails the whole auto-fill with a 400 instead of arriving shortened.
 */
export const CAMPAIGN_SURVEY_AUDIENCE_REQUEST_MAX_LENGTH = 2000;

/**
 * How much of the source text's first line can become the campaign name.
 *
 * The line is pasted prose, not a field, so it can be a whole paragraph when the operator pasted
 * without line breaks. Long enough for a real study title, short enough that the rest of the
 * request is never crowded out of the cap above.
 */
export const CAMPAIGN_SURVEY_AUDIENCE_NAME_MAX_LENGTH = 160;

/**
 * Name fragments that find the LF Research subscriber list in the portal.
 *
 * Two spellings because the same audience is carried by more than one list object, and which one
 * a portal has is not knowable from here -- the search is a typeahead over list names, so an
 * extra term costs a miss, never a wrong match.
 */
export const CAMPAIGN_SURVEY_AUDIENCE_RESEARCH_LIST_TERMS: readonly string[] = ['LF Research - Subscribers', 'Linux Foundation Research'];

/** Name fragments that find the Linux Foundation newsletter list; two spellings, as above. */
export const CAMPAIGN_SURVEY_AUDIENCE_NEWSLETTER_LIST_TERMS: readonly string[] = ['LF - Newsletter', 'Linux Foundation Newsletter'];

/**
 * The partner foundations that co-promote LF Research studies.
 *
 * Matched against the CAMPAIGN NAME only -- the first line the operator wrote to name the send --
 * never against the body prose, where a passing mention of a foundation says nothing about who is
 * sending. A match is a suggestion the operator reads in the drafted criteria and can strike
 * before previewing; it creates nothing on its own.
 */
export const CAMPAIGN_SURVEY_AUDIENCE_PARTNERS: readonly CampaignSurveyAudiencePartner[] = [
  { match: ['cncf', 'cloud native computing foundation'], label: 'CNCF' },
  { match: ['openssf', 'open source security foundation'], label: 'OpenSSF' },
  { match: ['opensearch'], label: 'OpenSearch' },
  { match: ['finos'], label: 'FINOS' },
  { match: ['lf europe', 'linux foundation europe'], label: 'LF Europe' },
];
