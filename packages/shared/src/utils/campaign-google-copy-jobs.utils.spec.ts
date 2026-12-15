// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { describe, expect, it } from 'vitest';

import {
  GOOGLE_DEMAND_GEN_DIRECT_RESPONSE_PROMPT,
  GOOGLE_DEMAND_GEN_HEADLINE_JOBS,
  GOOGLE_SEARCH_DESCRIPTION_REASONS,
  GOOGLE_SEARCH_HEADLINE_JOBS,
} from '../constants/campaign.constants';
import {
  googleDemandGenEventCopyJobsPrompt,
  googleDescriptionLengthPrompt,
  googleSearchEventCopyJobsPrompt,
  googleShortDescriptionAd,
} from './campaign-google-copy-jobs.utils';

/** The fewest and most headlines a job list asks for, from counts such as "1" and "1-2". */
function headlineRange(): [number, number] {
  return GOOGLE_SEARCH_HEADLINE_JOBS.reduce<[number, number]>(
    ([min, max], { count }) => {
      const [low, high = low] = count.split('-').map(Number);
      return [min + low, max + high];
    },
    [0, 0]
  );
}

describe('google event copy jobs (#7002)', () => {
  it("fits the Search ad's 15 headlines without doubling a one-off job", () => {
    const [min, max] = headlineRange();
    expect(min).toBeLessThanOrEqual(15);
    expect(max).toBeGreaterThanOrEqual(15);
  });

  it('asks for four different description reasons in order', () => {
    expect(GOOGLE_SEARCH_DESCRIPTION_REASONS).toHaveLength(4);
    const prompt = googleSearchEventCopyJobsPrompt();
    GOOGLE_SEARCH_DESCRIPTION_REASONS.forEach((reason, index) => expect(prompt).toContain(`${index + 1}. ${reason}`));
  });

  it('names every Search headline job with its count, and the event in one headline only', () => {
    const prompt = googleSearchEventCopyJobsPrompt();
    GOOGLE_SEARCH_HEADLINE_JOBS.forEach(({ job, count }) => expect(prompt).toContain(`${count} ${job}`));
    expect(prompt).toContain('it and the register headline are the only two that name the event');
    expect(prompt).toContain('Apart from the event name, no two headlines share');
    expect(prompt).toContain('a job marked 1-2 may take a second headline only when it states a different fact');
  });

  it('gives Demand Gen one job per headline from the shared list, with the event named once', () => {
    const prompt = googleDemandGenEventCopyJobsPrompt();
    GOOGLE_DEMAND_GEN_HEADLINE_JOBS.forEach((job) => expect(prompt).toContain(job));
    expect(prompt).toContain('Exactly one headline names the event');
    expect(prompt).toContain('five different reasons');
    // #7218: direct response for the prospecting audience Demand Gen reaches.
    expect(prompt).toContain(GOOGLE_DEMAND_GEN_DIRECT_RESPONSE_PROMPT);
  });
});

describe('googleDescriptionLengthPrompt (#7031, #7088)', () => {
  it.each([
    [90, 80, 88, 12, 13],
    [60, 50, 58, 7, 8],
  ])('asks for one sentence under a %i limit: %i to %i characters, %i to %i words', (limit, floor, ceiling, floorWords, ceilingWords) => {
    const prompt = googleDescriptionLengthPrompt(limit);
    expect(prompt).toContain(`each ≤ ${limit} characters (STRICT)`);
    expect(prompt).toContain(`ONE complete sentence of ${floor} to ${ceiling} characters (${floorWords} to ${ceilingWords} words)`);
    expect(prompt).toContain(`rewrite any under ${floor} or over ${ceiling}`);
    expect(prompt).not.toContain('one or two');
    expect(prompt).not.toContain('Performance Max');
  });

  it('asks outright for one short line for Performance Max when given its width', () => {
    expect(googleDescriptionLengthPrompt(90, 60)).toContain(
      'The one exception: at least ONE description must be ≤ 60 characters (9 words or fewer): Performance Max needs one for its short slot.'
    );
  });
});

describe('googleShortDescriptionAd (#7143)', () => {
  it.each([
    [['search', 'demand-gen'], 'demand-gen'],
    [['demand-gen'], 'demand-gen'],
    [['search'], 'search'],
    [[], null],
  ] as const)('%j → %s', (types, expected) => {
    expect(googleShortDescriptionAd(types)).toBe(expected);
  });
});
