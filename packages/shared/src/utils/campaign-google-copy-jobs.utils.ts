// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import {
  GOOGLE_DEMAND_GEN_DIRECT_RESPONSE_PROMPT,
  GOOGLE_DEMAND_GEN_HEADLINE_JOBS,
  GOOGLE_DESCRIPTION_PROMPT_CEILING_MARGIN,
  GOOGLE_DESCRIPTION_PROMPT_CHARS_PER_WORD,
  GOOGLE_DESCRIPTION_PROMPT_FLOOR_MARGIN,
  GOOGLE_SEARCH_DESCRIPTION_REASONS,
  GOOGLE_SEARCH_HEADLINE_JOBS,
} from '../constants/campaign.constants';
import { GoogleBriefCampaignType, GoogleDescriptionSpan } from '../interfaces/campaign.interface';

/**
 * The prompt lines that give each Search headline and description its job, for an event brief: the paid-media
 * reviewer's job lists (#7002, review item A6, "Event Ad Copy Rules for Google Ads"). A course brief keeps its own prompt.
 */
export function googleSearchEventCopyJobsPrompt(): string {
  const jobs = GOOGLE_SEARCH_HEADLINE_JOBS.map((entry) => `  - ${entry.count} ${entry.job}`).join('\n');
  const reasons = GOOGLE_SEARCH_DESCRIPTION_REASONS.map((reason, index) => `  ${index + 1}. ${reason}`).join('\n');
  return [
    '- Headlines, one per job; a job marked 1-2 may take a second headline only when it states a different fact. Google shows any two side by side, so no two headlines say the same thing:',
    jobs,
    '  Two or three headlines use the words people would search for to find this event (its topic or technology).',
    '  Apart from the event name, no two headlines share two or more meaningful words.',
    '- Descriptions, four different reasons in this order, none restating a headline:',
    reasons,
  ].join('\n');
}

/** A character count as the number of words the prompt states it as (#7031). */
function words(width: number): number {
  return Math.floor(width / GOOGLE_DESCRIPTION_PROMPT_CHARS_PER_WORD);
}

/**
 * The span a Google description under `maxWidth` should land in (#7088): the paid-media reviewer's "80 to 88 out of 90",
 * in characters and in words, since a model keeps to a word count far better than to a character count.
 */
export function googleDescriptionSpan(maxWidth: number): GoogleDescriptionSpan {
  const floor = maxWidth - GOOGLE_DESCRIPTION_PROMPT_FLOOR_MARGIN;
  const ceiling = maxWidth - GOOGLE_DESCRIPTION_PROMPT_CEILING_MARGIN;
  return { floor, ceiling, floorWords: words(floor), ceilingWords: words(ceiling) };
}

/**
 * How long a generated Google description should be, for the copy prompt (#7031, #7088).
 *
 * A description over its limit is cut back to its last whole sentence, and one with no whole sentence to fall back to is
 * kept cut mid-sentence while its ad is short of its minimum lines (`fitGoogleDescriptions`, #6794). #7031 asked for
 * ONE sentence of at most 80 of 90 to keep lines clear of the cut, which left them short of the reviewer's 80 to 88.
 * This asks for one sentence inside that span ({@link googleDescriptionSpan}). A line that still runs past the limit is
 * sent back once to be rewritten (`googleDescriptionsToRewrite`) before it is fitted.
 *
 * With `shortWidth` (the ad {@link googleShortDescriptionAd} names), it also asks for one description of `shortWidth` or fewer, with its own word count, for
 * Performance Max's short slot. A one-sentence line has no earlier sentence end for `ensureShortGoogleDescription` to
 * cut back to, so the short line has to be asked for outright rather than left to that net.
 */
export function googleDescriptionLengthPrompt(maxWidth: number, shortWidth?: number): string {
  const span = googleDescriptionSpan(maxWidth);
  const short =
    shortWidth === undefined
      ? ''
      : ` The one exception: at least ONE description must be ≤ ${shortWidth} characters (${words(shortWidth)} words or fewer): Performance Max needs one for its short slot.`;
  return (
    `each ≤ ${maxWidth} characters (STRICT). Write each as ONE complete sentence of ${span.floor} to ${span.ceiling} characters ` +
    `(${span.floorWords} to ${span.ceilingWords} words), ending in a full stop. Count the characters of every description before you answer and ` +
    `rewrite any under ${span.floor} or over ${span.ceiling}: a description that runs past ${maxWidth} is cut or removed.${short}`
  );
}

/**
 * The prompt lines that give each Demand Gen headline and description its job, for an event brief. Demand Gen reaches
 * people who have not heard of the event (prospecting), so its copy is direct response (#7218, LF Ads on KubeCon EU
 * 2027): specific to this event and aimed at registering, never generic positioning. Asked of every event brief, because
 * the Targeting choice is made on the Implement tab, after the copy is written.
 */
export function googleDemandGenEventCopyJobsPrompt(): string {
  return [
    `- Headlines, one job each, from: ${GOOGLE_DEMAND_GEN_HEADLINE_JOBS.join('; ')}. Exactly one headline names the event. Apart from the event name, no two headlines share two or more meaningful words.`,
    `- ${GOOGLE_DEMAND_GEN_DIRECT_RESPONSE_PROMPT}`,
    '- Descriptions: five different reasons to register, none restating a headline. They can echo the Search reasons (who it is for, what you will learn, logistics, team value).',
  ].join('\n');
}

/**
 * Which planned Google ad is asked for Performance Max's short description (#7143): Demand Gen when the brief plans it,
 * since it has five descriptions and the copy rules want all four Search lines at 80 to 88 characters; else Search, the
 * only source left. `null` when neither is planned.
 */
export function googleShortDescriptionAd(googleTypes: readonly GoogleBriefCampaignType[]): GoogleBriefCampaignType | null {
  if (googleTypes.includes('demand-gen')) return 'demand-gen';
  return googleTypes.includes('search') ? 'search' : null;
}
