// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

/**
 * The paid-media reviewer's job lists for Google event ad copy (#7002, review item A6, "Event Ad Copy Rules for Google
 * Ads"). Google can show any two headlines side by side, so each headline does one job and no two do the same one; each
 * description gives a different reason to register. The brief generator's prompt for an event brief carries these
 * lists; a course brief keeps its own prompt.
 */

/** One job a headline can do, and how many of an ad's headlines may do it. */
export interface GoogleHeadlineJob {
  /** What the headline says, as the prompt names it. */
  job: string;
  /** How many headlines do this job: one, or a range such as "1-2". */
  count: string;
}

/**
 * The Search ad's 15 headlines, one per job, in the reviewer's order. The counts add up to 11 at least and 15 at most,
 * so 15 headlines always fit without a second headline for any one-off job.
 */
export const GOOGLE_SEARCH_HEADLINE_JOBS: readonly GoogleHeadlineJob[] = [
  { job: 'event name (the only headline that names the event, besides the register call to action)', count: '1' },
  { job: 'register call to action', count: '1' },
  { job: 'date', count: '1' },
  { job: 'venue or city', count: '1' },
  { job: 'format (keynotes, workshops, hands-on labs)', count: '1-2' },
  { job: 'speaker groups (maintainers, end users, project leads)', count: '1-2' },
  { job: 'topics', count: '1-2' },
  { job: 'positioning (what sets it apart, as a concrete fact)', count: '1-2' },
  { job: 'what it is (a conference, a summit, a hackathon)', count: '1' },
  { job: 'community', count: '1' },
  { job: 'host or organizer', count: '1' },
];

/** The Search ad's four descriptions: four different reasons, in this order. */
export const GOOGLE_SEARCH_DESCRIPTION_REASONS: readonly string[] = [
  'who it is for and the outcome',
  'what you will learn, and from whom',
  'logistics (date and place) and a call to action',
  'team and community value',
];

/**
 * The Demand Gen ad's five headlines take one job each from {@link GOOGLE_SEARCH_HEADLINE_JOBS}'s list. These reach
 * people who are not searching for the event, so the jobs that give a reason to click come first, and only one names
 * the event.
 */
export const GOOGLE_DEMAND_GEN_HEADLINE_JOBS: readonly string[] = [
  'event name, with its date or place',
  'format',
  'speaker groups',
  'topics',
  'community',
  'host or organizer',
];

/** The prompt lines that give each Search headline and description its job, for an event brief. */
export function googleSearchEventCopyJobsPrompt(): string {
  const jobs = GOOGLE_SEARCH_HEADLINE_JOBS.map((entry) => `  - ${entry.count} ${entry.job}`).join('\n');
  const reasons = GOOGLE_SEARCH_DESCRIPTION_REASONS.map((reason, index) => `  ${index + 1}. ${reason}`).join('\n');
  return [
    '- Headlines, one per job. Google shows any two side by side, so no two headlines do the same job:',
    jobs,
    "  Two or three headlines match the ad group's keywords. No two headlines share two or more meaningful words.",
    '- Descriptions, four different reasons in this order, none restating a headline:',
    reasons,
  ].join('\n');
}

/** The prompt lines that give each Demand Gen headline and description its job, for an event brief. */
export function googleDemandGenEventCopyJobsPrompt(): string {
  return [
    `- Headlines, one job each, from: ${GOOGLE_DEMAND_GEN_HEADLINE_JOBS.join('; ')}. Exactly one headline names the event. No two headlines share two or more meaningful words.`,
    '- Descriptions: five different reasons to register, none restating a headline. They can echo the Search reasons (who it is for, what you will learn, logistics, team value).',
  ].join('\n');
}
