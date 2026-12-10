// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { GOOGLE_DEMAND_GEN_HEADLINE_JOBS, GOOGLE_SEARCH_DESCRIPTION_REASONS, GOOGLE_SEARCH_HEADLINE_JOBS } from '../constants/campaign.constants';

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

/** The prompt lines that give each Demand Gen headline and description its job, for an event brief. */
export function googleDemandGenEventCopyJobsPrompt(): string {
  return [
    `- Headlines, one job each, from: ${GOOGLE_DEMAND_GEN_HEADLINE_JOBS.join('; ')}. Exactly one headline names the event. Apart from the event name, no two headlines share two or more meaningful words.`,
    '- Descriptions: five different reasons to register, none restating a headline. They can echo the Search reasons (who it is for, what you will learn, logistics, team value).',
  ].join('\n');
}
