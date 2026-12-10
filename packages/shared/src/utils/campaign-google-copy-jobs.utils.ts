// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import {
  GOOGLE_DEMAND_GEN_HEADLINE_JOBS,
  GOOGLE_DESCRIPTION_PROMPT_CHARS_PER_WORD,
  GOOGLE_DESCRIPTION_PROMPT_MARGIN,
  GOOGLE_SEARCH_DESCRIPTION_REASONS,
  GOOGLE_SEARCH_HEADLINE_JOBS,
} from '../constants/campaign.constants';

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

/**
 * How long a generated Google description should be, for the copy prompt (#7031).
 *
 * A description over its limit is cut back to its last whole sentence, and one with no whole sentence to fall back to is
 * kept cut mid-sentence while its ad is short of its minimum lines (`fitGoogleDescriptions`, #6794). Asking for "one or
 * two sentences of about 80 characters" left the model writing past the limit, so the cut lines reached the ads. This
 * asks for ONE sentence with a ceiling `GOOGLE_DESCRIPTION_PROMPT_MARGIN` under the limit, and states it in words as
 * well, since a model keeps to a word count far better than to a character count. Both are ceilings, not targets.
 *
 * With `shortWidth` (Search), it also asks for one description of `shortWidth` or fewer, with its own word count, for
 * Performance Max's short slot. A one-sentence line has no earlier sentence end for `ensureShortGoogleDescription` to
 * cut back to, so the short line has to be asked for outright rather than left to that net.
 */
export function googleDescriptionLengthPrompt(maxWidth: number, shortWidth?: number): string {
  const target = maxWidth - GOOGLE_DESCRIPTION_PROMPT_MARGIN;
  const words = (width: number): number => Math.floor(width / GOOGLE_DESCRIPTION_PROMPT_CHARS_PER_WORD);
  const short =
    shortWidth === undefined
      ? ''
      : ` At least ONE description must be ≤ ${shortWidth} characters (${words(shortWidth)} words or fewer): Performance Max needs one for its short slot.`;
  return (
    `each ≤ ${maxWidth} characters (STRICT). Write each as ONE complete sentence of at most ${target} characters ` +
    `(${words(target)} words or fewer), ending in a full stop. Count the characters of every description before you answer and ` +
    `rewrite any over ${target}: a description that runs past ${maxWidth} is cut mid-sentence or removed.${short}`
  );
}

/** The prompt lines that give each Demand Gen headline and description its job, for an event brief. */
export function googleDemandGenEventCopyJobsPrompt(): string {
  return [
    `- Headlines, one job each, from: ${GOOGLE_DEMAND_GEN_HEADLINE_JOBS.join('; ')}. Exactly one headline names the event. Apart from the event name, no two headlines share two or more meaningful words.`,
    '- Descriptions: five different reasons to register, none restating a headline. They can echo the Search reasons (who it is for, what you will learn, logistics, team value).',
  ].join('\n');
}
