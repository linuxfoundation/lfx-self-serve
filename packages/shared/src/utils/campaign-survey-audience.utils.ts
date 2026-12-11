// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import {
  CAMPAIGN_SURVEY_AUDIENCE_NAME_MAX_LENGTH,
  CAMPAIGN_SURVEY_AUDIENCE_NEWSLETTER_LIST_TERMS,
  CAMPAIGN_SURVEY_AUDIENCE_PARTNERS,
  CAMPAIGN_SURVEY_AUDIENCE_REQUEST_MAX_LENGTH,
  CAMPAIGN_SURVEY_AUDIENCE_RESEARCH_LIST_TERMS,
} from '../constants/campaign-survey-audience.constants';
import { CampaignSurveyAudienceInput, CampaignSurveyAudiencePlan } from '../interfaces/campaign-survey-audience.interface';
import { CampaignSurveyStage } from '../interfaces/campaign.interface';
import { sanitizeDisplayText } from './html-utils';

/**
 * The campaign name the operator wrote, taken from the source text's first non-blank line.
 *
 * The planning field says in so many words that the first line names the campaign, so this reads
 * that line rather than guessing a title out of the body. Cut at a word boundary when it is longer
 * than a title plausibly is, because the operator may have pasted a whole paragraph unbroken.
 */
export function campaignSurveyCampaignName(sourceText: string): string {
  const firstLine = typeof sourceText === 'string' ? (sourceText.split('\n').find((line) => line.trim().length > 0) ?? '') : '';
  const cleaned = sanitizeDisplayText(firstLine.trim());
  if (cleaned.length <= CAMPAIGN_SURVEY_AUDIENCE_NAME_MAX_LENGTH) return cleaned;
  const cut = cleaned.slice(0, CAMPAIGN_SURVEY_AUDIENCE_NAME_MAX_LENGTH);
  const lastSpace = cut.lastIndexOf(' ');
  return (lastSpace > 0 ? cut.slice(0, lastSpace) : cut).trim();
}

/**
 * The partner foundation named in `campaignName`, or `''`.
 *
 * Whole-word and case-insensitive, and deliberately against the NAME alone: a study body that
 * mentions a foundation in passing says nothing about who is sending, while a name that carries
 * one is the operator saying whose study this is.
 */
export function campaignSurveyAudiencePartner(campaignName: string): string {
  const haystack = campaignName.toLowerCase();
  const found = CAMPAIGN_SURVEY_AUDIENCE_PARTNERS.find((partner) =>
    partner.match.some((term) => new RegExp(`(^|[^a-z0-9])${term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}($|[^a-z0-9])`).test(haystack))
  );
  return found?.label ?? '';
}

/**
 * The audience a survey or report send starts from, in the plain words
 * `interpret-custom-audience` takes.
 *
 * Encodes the RULE, not the prose: the pasted text decides the campaign's name and whose study it
 * is, and nothing else from it reaches the request. That is on purpose -- the house rule is that a
 * report promotion goes to the LF Research subscriber list unchanged and a survey promotion adds
 * the newsletter base, so feeding the body in would only invite filters nobody asked for.
 *
 * Creates nothing. The result is put in "Describe the audience", drafted into criteria the
 * operator reads and edits, and previewed before any list exists.
 *
 * Stage-blind beyond survey vs report, deliberately: the audience tab only ever sees the picker's stage (Survey Promo or
 * Report Promo), and the later sends of a series share the FIRST send's audience (`shareAudienceAcrossSequence`), so a
 * follow-up-only suppression written here could never reach a send.
 */
export function buildCampaignSurveyAudiencePlan(input: CampaignSurveyAudienceInput): CampaignSurveyAudiencePlan {
  const campaignName = campaignSurveyCampaignName(input.sourceText);
  const partnerLabel = campaignSurveyAudiencePartner(campaignName);
  const subject = campaignName ? `the "${campaignName}" ${campaignSurveyAssetNoun(input.stage)}` : `this ${campaignSurveyAssetNoun(input.stage)}`;

  const sentences: string[] = [];
  if (input.stage === 'Report Promo') {
    sentences.push(`Contacts opted in to the Linux Foundation Research email subscription, as a single inclusion list for ${subject}.`);
    sentences.push('Do not narrow this by job title, industry, seniority or location: a report promotion goes to the LF Research subscriber list unchanged.');
  } else {
    sentences.push(
      `Contacts opted in to the Linux Foundation newsletter OR to the Linux Foundation Research email subscription, as a single inclusion list for ${subject}.`
    );
    sentences.push('Combine the two with OR so the survey reaches the whole newsletter base, and do not narrow by job title, industry, seniority or location.');
  }
  if (partnerLabel) {
    sentences.push(`${partnerLabel} promotes this study to its own subscribers, so suppress ${partnerLabel} subscribers from this list.`);
  }

  return {
    request: fitRequest(sentences),
    campaignName,
    // The list each send is BUILT on, first: a report goes to the research list alone, while a survey reaches the whole
    // newsletter base, so its search leads with the newsletter list and falls back to the research one. Every term is
    // tried in order by the typeahead until one finds a list (`AudienceBuilderTabComponent.onExistingSearch`).
    listSearchTerms:
      input.stage === 'Report Promo'
        ? CAMPAIGN_SURVEY_AUDIENCE_RESEARCH_LIST_TERMS
        : [...CAMPAIGN_SURVEY_AUDIENCE_NEWSLETTER_LIST_TERMS, ...CAMPAIGN_SURVEY_AUDIENCE_RESEARCH_LIST_TERMS],
    partnerLabel,
  };
}

/** What the stage is promoting, for a sentence that reads as English either way. */
function campaignSurveyAssetNoun(stage: CampaignSurveyStage): string {
  return stage === 'Report Promo' ? 'report promotion' : 'survey';
}

/**
 * The sentences as one request, inside the cap upstream enforces.
 *
 * Drops whole sentences from the end rather than cutting mid-word, because the later sentences are
 * the refinements (the follow-up suppression, the partner carve-out) and the first two carry the
 * audience itself. The hard slice below is a floor that the capped campaign name should keep
 * unreachable, not a path this is expected to take.
 */
function fitRequest(sentences: readonly string[]): string {
  const kept = [...sentences];
  while (kept.length > 1 && kept.join(' ').length > CAMPAIGN_SURVEY_AUDIENCE_REQUEST_MAX_LENGTH) {
    kept.pop();
  }
  return kept.join(' ').slice(0, CAMPAIGN_SURVEY_AUDIENCE_REQUEST_MAX_LENGTH).trim();
}
