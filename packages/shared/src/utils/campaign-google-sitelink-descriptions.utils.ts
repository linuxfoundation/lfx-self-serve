// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { GOOGLE_ADS_MAX_SITELINK_DESCRIPTION_RUNES, googleAdsToLower, googleAdsTrimSpace } from '../constants/campaign.constants';
import { CampaignProgramType, CampaignSitelink, GoogleBriefEventFacts } from '../interfaces/campaign.interface';
import { googleCopyRuleBreaks, repairGoogleCopyPunctuation } from './campaign-google-copy-rules.utils';
import { googleAdsTextWeight } from './campaign-google-search-ads.utils';

/**
 * The drafted sitelinks' description lines (#7093): The paid-media reviewer's Google ad copy rules (#6995, A6) give every sitelink two lines of up
 * to 35 characters, and the page links the brief drafts sitelinks from carry no text for them. One model call writes
 * them; these helpers build its prompt and decide which answers are kept. Pure, so the proxy uses them and they are
 * tested without it.
 */

/** A sitelink's page path, for the prompt: the URL's path, or '' when it does not parse. */
function pagePath(finalUrl: string): string {
  try {
    return new URL(finalUrl).pathname;
  } catch {
    return '';
  }
}

/**
 * The prompt for the one call that writes two description lines for each sitelink. The model gets only the
 * sitelink's label and page path and the event's name, city and dates, and is told to add no other facts, because it has
 * not read the pages behind the links. An education brief's sitelinks are for a course, so its prompt says course, not
 * event.
 */
export function googleSitelinkDescriptionPrompt(
  sitelinks: readonly CampaignSitelink[],
  event: Partial<GoogleBriefEventFacts>,
  programType?: CampaignProgramType
): { system: string; user: string } {
  const max = GOOGLE_ADS_MAX_SITELINK_DESCRIPTION_RUNES;
  const subject = programType === 'education' ? 'course' : 'event';
  const label = programType === 'education' ? 'Course' : 'Event';
  const system = [
    `You write the two description lines of Google Ads sitelinks for ${programType === 'education' ? 'a course' : 'an event'}.`,
    `For each numbered sitelink, write two lines of at most ${max} characters each. A full-width character, such as Chinese, Japanese or Korean, counts as two.`,
    `Each line says, in plain words, what a visitor finds on that page of the ${subject}'s site. The two lines say different things, and neither repeats the sitelink's label.`,
    `Use only the facts given: the ${subject}'s name, city and dates, and the sitelink's label and page path. You have not read the pages, so never add numbers, prices, discounts, speaker or company names, other events, other years, or urgency such as "last chance" or "hurry".`,
    'No em dashes, pipes or exclamation marks.',
    'Answer with only a JSON array holding one ["line 1", "line 2"] pair per sitelink, in the order given.',
  ].join('\n');
  const facts = [
    `${label}: ${JSON.stringify(event.name ?? '')}`,
    event.city ? `City: ${JSON.stringify(event.city)}` : '',
    event.dates ? `Dates: ${JSON.stringify(event.dates)}` : '',
  ].filter((line) => line !== '');
  const links = sitelinks.map((link, i) => `${i + 1}. ${JSON.stringify(link.text)} (page ${JSON.stringify(pagePath(link.finalUrl))})`);
  return { system, user: [...facts, '', 'Sitelinks:', ...links].join('\n') };
}

/**
 * `sitelinks` with the description lines from the model's `answer` (#7093). The answer must be an array with one entry
 * per sitelink; anything else adds nothing. A sitelink gets its pair only when both lines are strings that, once trimmed
 * and repaired ({@link repairGoogleCopyPunctuation}), are non-empty, fit 35 (full-width characters counting two, which
 * keeps them within upstream's 35 runes too), break none of the copy rules ({@link googleCopyRuleBreaks}), and differ
 * from each other and from the sitelink's text, ignoring case. Otherwise, or when it already has descriptions, it is
 * returned as it was: upstream refuses a sitelink with only one line.
 */
export function describedGoogleSitelinks(sitelinks: readonly CampaignSitelink[], answer: unknown, event: Partial<GoogleBriefEventFacts>): CampaignSitelink[] {
  if (!Array.isArray(answer) || answer.length !== sitelinks.length) return sitelinks.map((link) => ({ ...link }));
  const fit = (value: unknown): string => {
    if (typeof value !== 'string') return '';
    const line = repairGoogleCopyPunctuation(googleAdsTrimSpace(value));
    if (line === '' || googleAdsTextWeight(line) > GOOGLE_ADS_MAX_SITELINK_DESCRIPTION_RUNES) return '';
    return googleCopyRuleBreaks(line, event).length === 0 ? line : '';
  };
  return sitelinks.map((link, i) => {
    const pair: unknown = answer[i];
    if (link.description1 || link.description2 || !Array.isArray(pair) || pair.length !== 2) return { ...link };
    const [description1, description2] = pair.map(fit);
    const keys = new Set([googleAdsToLower(link.text), googleAdsToLower(description1)]);
    if (description1 === '' || description2 === '' || keys.size < 2 || keys.has(googleAdsToLower(description2))) return { ...link };
    return { ...link, description1, description2 };
  });
}
