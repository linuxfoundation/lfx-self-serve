// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { describe, expect, it } from 'vitest';

import { GoogleCopyWarningInput, GoogleDisplayCopyWarningAd } from '../interfaces/campaign.interface';
import { googleCopyWarnings, googleDisplayCopyWarnings } from './campaign-google-copy-warnings.utils';

const SEARCH_WIDTHS = { headline: 30, description: 90, path: 15 };

/** The reviewer's approved Search ad for AGNTCon + MCPCon North America 2027, from "Event Ad Copy Rules for Google Ads". */
const STRONG: GoogleCopyWarningInput = {
  eventName: 'AGNTCon + MCPCon North America 2027',
  headlines: [
    'AGNTCon + MCPCon North America',
    'Register for AGNTCon 2027',
    'April 28–29, 2027',
    'Moscone Center, San Francisco',
    'Keynotes & Deep-Dive Sessions',
    'Hands-On MCP Workshops',
    'Learn From MCP Maintainers',
    'Framework Creators on Stage',
    'Evals, Security, Observability',
    'Agent Interoperability Talks',
    'Vendor-Neutral, Open Source',
    'Where the Agentic Stack Lives',
    'The AI Agents & MCP Conference',
    'Meet the Agent Community',
    'By the Agentic AI Foundation',
  ],
  descriptions: [
    'Built for engineers and teams shipping agentic AI and MCP systems to production.',
    'Learn to build, secure and scale AI agents in production from the teams who ship them.',
    'Join us at Moscone Center in San Francisco on April 28 to 29, 2027. Register today.',
    'Bring your team to compare notes with peers solving the same agent problems you are.',
  ],
  paths: ['AGNTCon', 'Register'],
  widths: SEARCH_WIDTHS,
};

/** The reviewer's strong set with some lines swapped for others; every other line stays as approved. */
function strongWith(changes: Partial<GoogleCopyWarningInput>): GoogleCopyWarningInput {
  return { ...STRONG, ...changes };
}

function rules(input: GoogleCopyWarningInput): string[] {
  return googleCopyWarnings(input).map((warning) => warning.rule);
}

describe('googleCopyWarnings', () => {
  it("warns on the reviewer's approved ad only that a few lines are short (two headlines and both paths), as they accept", () => {
    const warnings = googleCopyWarnings(STRONG);
    expect(warnings.map((warning) => warning.rule)).toEqual(['under-cap']);
    // "April 28–29, 2027" (17) and "Hands-On MCP Workshops" (22), and the paths "AGNTCon" (7) and "Register" (8).
    expect(warnings[0].message).toContain('4 lines are well under the limit');
    expect(warnings[0].message).toContain('headlines under 24 of 30, descriptions under 80 of 90, paths under 12 of 15');
  });

  it.each([
    ['the same template with one word swapped', 'Register for AGNTCon 2027', 'Register for MCPCon 2027'],
    ['two shared words besides the event name', 'AGNTCon 2027 in San Francisco', 'MCPCon 2027 in San Francisco'],
    ['two short headlines with one word swapped', 'Hands-On Workshops', 'Hands-On Labs'],
    ['the same headline twice, in any case', 'Register for KubeCon 2026', 'register for kubecon 2026'],
  ])('flags a near-duplicate headline pair: %s', (_case, first, second) => {
    const warnings = googleCopyWarnings(strongWith({ headlines: [first, second] }));
    expect(warnings[0]).toEqual({
      rule: 'near-duplicate',
      message: `Headlines "${first}" and "${second}" say nearly the same thing. Google can show them side by side, so give one a different job.`,
    });
  });

  it.each([
    ['KubeCon Europe 2027', 'KubeCon Europe 2027', 'Register for KubeCon 2027'],
    ['Open Source Summit India 2027', 'Open Source Summit India 2027', 'Register for Open Source Summit'],
  ])('does not read the event-name headline beside the register headline as a swap (%s)', (eventName, name, register) => {
    expect(rules(strongWith({ eventName, headlines: [name, register], descriptions: [] }))).not.toContain('near-duplicate');
  });

  it('does not count stopwords or years as shared words', () => {
    expect(rules(strongWith({ headlines: ['The Keynotes of 2027 Are Here', 'The Workshops of 2027 Are Open'] }))).not.toContain('near-duplicate');
  });

  it('flags the event name in more than one headline, besides the register one', () => {
    const warnings = googleCopyWarnings(
      strongWith({ headlines: ['AGNTCon + MCPCon North America', 'Register for AGNTCon 2027', 'AGNTCon Keynotes on Agents'] })
    );
    expect(warnings.find((warning) => warning.rule === 'event-name-repeated')?.message).toBe(
      '2 headlines name the event besides the register one: "AGNTCon + MCPCon North America", "AGNTCon Keynotes on Agents". Keep the name to one headline.'
    );
  });

  it.each([
    ['a shortened name', 'KubeCon Europe 2027', ['KubeCon Keynotes', 'KubeCon Workshops']],
    ['the second brand of a paired name', 'AGNTCon + MCPCon North America 2027', ['MCPCon Keynotes', 'Hands-On MCPCon Labs']],
  ])('counts %s as the event name', (_case, eventName, headlines) => {
    expect(rules(strongWith({ eventName, headlines, descriptions: [] }))).toContain('event-name-repeated');
  });

  it('matches the event name by whole words, so a short name is not found inside another word', () => {
    expect(
      rules(strongWith({ eventName: 'ONS 2027', headlines: ['Breakout Sessions Daily', 'Deployment Options Explained'], descriptions: [] }))
    ).not.toContain('event-name-repeated');
  });

  it('flags a description that repeats a headline in ordinary words, but not one that gives its venue or date', () => {
    const warnings = googleCopyWarnings(
      strongWith({ descriptions: ['Join keynotes and deep-dive sessions on agent security, evals and production practice.'] })
    );
    expect(warnings.find((warning) => warning.rule === 'restates-headline')?.message).toBe(
      'Description "Join keynotes and deep-dive sessions on agent security, evals and production practice." repeats headline "Keynotes & Deep-Dive Sessions". Give it a different reason to register.'
    );
    // The approved logistics line names the venue headline's place and the date headline's days: names and numbers, not a repeat.
    expect(rules(STRONG)).not.toContain('restates-headline');
  });

  it.each([
    ['NA', 'AGNTCon NA, October 22 to 23'],
    ['Oct', 'AGNTCon, Oct 22 to 23'],
    ['Cert', 'Earn Your Cert On Site'],
    ['Conf', 'The Agents Conf for Builders'],
    ['2 days', 'Join peers in San Francisco for 2 days of AI talks.'],
  ])('flags the clipped form %s', (clipped, line) => {
    const warning = googleCopyWarnings(strongWith({ headlines: [line], descriptions: [] })).find((found) => found.rule === 'clipped');
    expect(warning?.message).toBe(`"${line}" uses a short form ("${clipped}"). Spell it out.`);
  });

  it('reads a word capitalized only because a sentence starts there as an ordinary word', () => {
    const warnings = googleCopyWarnings({
      eventName: 'KubeCon',
      headlines: ['Hands-On Workshops Daily'],
      descriptions: ['Join us in Paris.  Workshops daily with the maintainers.'],
      widths: SEARCH_WIDTHS,
    });
    expect(warnings.map((warning) => warning.rule)).toContain('restates-headline');
  });

  it('leaves audience-standard short forms and a spelled-out month alone', () => {
    expect(rules(strongWith({ headlines: ['AI, MCP and API Sessions', 'North America, October 22'], descriptions: [] }))).not.toContain('clipped');
  });

  it.each([['Get hired'], ['salary'], ['resume'], ['employers'], ['hiring managers'], ['higher-paying']])('flags the job promise "%s"', (phrase) => {
    const line = `Talks that ${phrase} notice.`;
    expect(googleCopyWarnings(strongWith({ headlines: [], descriptions: [line] })).find((found) => found.rule === 'job-promise')?.message).toMatch(
      /promises a job or pay/u
    );
  });

  it('counts width as Google does and leaves paths out when the ad has none', () => {
    // Twelve CJK characters weigh 24, so the headline is not short; the description is.
    const warnings = googleCopyWarnings({
      eventName: 'オープンソースサミット',
      headlines: ['オープンソースサミット日本開催'],
      descriptions: ['Short line.'],
      widths: { headline: 30, description: 90 },
    });
    expect(warnings).toEqual([
      {
        rule: 'under-cap',
        message:
          '1 line is well under the limit (headlines under 24 of 30, descriptions under 80 of 90). Write closer to it where the line allows; a date can stay short.',
      },
    ]);
  });

  it("leaves a course's copy alone", () => {
    expect(
      googleCopyWarnings(strongWith({ programType: 'education', sitelinkCount: 0, headlines: ['Register for AGNTCon 2027', 'Register for MCPCon 2027'] }))
    ).toEqual([]);
  });

  it.each<[number | undefined, string | undefined]>([
    [undefined, undefined],
    [0, 'No sitelinks are set. Add at least 4, such as the schedule, venue, travel or FAQ page.'],
    [1, 'Only 1 sitelink is set. Add at least 4, such as the schedule, venue, travel or FAQ page.'],
    [3, 'Only 3 sitelinks are set. Add at least 4, such as the schedule, venue, travel or FAQ page.'],
    [4, undefined],
  ])('warns under 4 sitelinks, and only when the count is given (%s, #7084)', (sitelinkCount, expected) => {
    const found = googleCopyWarnings({ ...STRONG, sitelinkCount }).find((warning) => warning.rule === 'few-sitelinks');
    expect(found?.message).toBe(expected);
  });

  it('judges path 2 only beside a path 1, as Google shows it', () => {
    const shortPaths = (paths: string[]): string | undefined =>
      googleCopyWarnings({ eventName: '', headlines: [], descriptions: [], paths, widths: SEARCH_WIDTHS }).find((found) => found.rule === 'under-cap')?.message;
    expect(shortPaths(['', 'Register'])).toBeUndefined();
    expect(shortPaths(['AGNTCon2027Reg', 'Register'])).toMatch(/^1 line is well under/u);
  });

  it('reads nothing from empty or non-text lines', () => {
    expect(googleCopyWarnings({ eventName: '', headlines: ['', '  ', 3], descriptions: [null], widths: SEARCH_WIDTHS })).toEqual([]);
  });
});

describe('googleDisplayCopyWarnings (#7399)', () => {
  const WIDTHS = { headline: 30, longHeadline: 90, description: 90 };
  const FULL_LONG = 'Join the engineers building agentic AI and MCP systems at AGNTCon in San Francisco';
  const AD = {
    headlines: ['Register for AGNTCon 2027', 'Hands-On MCP Workshops Await'],
    longHeadline: FULL_LONG,
    descriptions: ['Learn to build, secure and scale AI agents in production from the teams who ship them.'],
  };
  const MAX_COUNTS = { headline: 5, description: 5 };
  const judge = (ads: GoogleDisplayCopyWarningAd[]) =>
    googleDisplayCopyWarnings({ eventName: 'AGNTCon + MCPCon North America 2027', ads, widths: WIDTHS, maxCounts: MAX_COUNTS });

  it('leaves a well-written ad alone', () => {
    expect(judge([{ creative: AD }])).toEqual([]);
  });

  it.each([
    ['a clipped long headline', { longHeadline: 'Join the engineers building agentic AI and MCP systems at AGNTCon NA in San Francisco' }, 'clipped'],
    [
      'a job promise in the long headline',
      { longHeadline: 'Get hired by the teams building agentic AI and MCP systems at AGNTCon San Francisco' },
      'job-promise',
    ],
    ['a short long headline', { longHeadline: 'Join us at AGNTCon' }, 'under-cap'],
    ['near-duplicate headlines', { headlines: ['Register for AGNTCon 2027', 'Register for MCPCon 2027'] }, 'near-duplicate'],
    [
      'a description that repeats a headline',
      { descriptions: ['Hands-on workshops await you, with maintainers on hand to answer questions all day long.'] },
      'restates-headline',
    ],
  ])('flags %s', (_label, change, rule) => {
    expect(judge([{ creative: { ...AD, ...change } }]).map((warning) => warning.rule)).toContain(rule);
  });

  it('judges a long headline for length only when its width is given', () => {
    const rules = (widths: GoogleCopyWarningInput['widths']): string[] =>
      googleCopyWarnings({ eventName: '', headlines: [], descriptions: [], longHeadlines: ['Join us'], widths }).map((warning) => warning.rule);
    expect(rules({ headline: 30, description: 90 })).toEqual([]);
    expect(rules({ headline: 30, description: 90, longHeadline: 90 })).toEqual(['under-cap']);
  });

  it('names the long headline limit only when the ad has one', () => {
    const message = (longHeadline: unknown): string | undefined =>
      judge([{ creative: { ...AD, longHeadline, descriptions: ['Short line.'] } }]).find((warning) => warning.rule === 'under-cap')?.message;
    expect(message('Join us')).toContain('long headlines under 80 of 90');
    expect(message(undefined)).not.toContain('long headlines');
  });

  it('asks for distinct alternatives, since a display ad tries its headlines in one slot', () => {
    const message = judge([{ creative: { ...AD, headlines: ['Register for AGNTCon 2027', 'Register for MCPCon 2027'] } }]).find(
      (warning) => warning.rule === 'near-duplicate'
    )?.message;
    expect(message).toContain('tries them as alternatives');
    expect(message).not.toContain('side by side');
  });

  it('flags a description that repeats only the long headline', () => {
    const description = 'Meet the engineers building agentic systems, then stay for the evening reception.';
    expect(judge([{ creative: { ...AD, descriptions: [description] } }]).map((warning) => warning.message)).toContain(
      `Description "${description}" repeats the long headline "${FULL_LONG}". Give it a different reason to register.`
    );
  });

  it('skips a list over its count but still judges the rest of the ad', () => {
    const headlines = Array.from({ length: 6 }, (_, i) => `Register for AGNTCon 2027 day ${i}`);
    const rules = judge([{ creative: { ...AD, headlines, longHeadline: 'Get hired' } }]).map((warning) => warning.rule);
    expect(rules).not.toContain('near-duplicate');
    expect(rules).toContain('job-promise');
    const descriptions = Array.from({ length: 6 }, () => 'Hands-on workshops await you, with maintainers on hand to answer questions.');
    expect(judge([{ creative: { ...AD, descriptions } }]).map((warning) => warning.rule)).not.toContain('restates-headline');
  });

  it('skips a line over its width, leaving it to the field validation', () => {
    const tooWide = `Get hired ${'and grow '.repeat(20)}`;
    const rules = (change: Record<string, unknown>): string[] => judge([{ creative: { ...AD, ...change } }]).map((warning) => warning.rule);
    expect(rules({ longHeadline: tooWide })).not.toContain('job-promise');
    expect(rules({ descriptions: [tooWide] })).not.toContain('job-promise');
    expect(rules({ headlines: ['Register for AGNTCon 2027', tooWide] })).not.toContain('job-promise');
    expect(rules({ longHeadline: 'Get hired by the teams building agentic AI and MCP systems at AGNTCon San Francisco' })).toContain('job-promise');
  });

  it("judges each named ad group's ad, its warnings led by its position and name", () => {
    const warnings = judge([
      { groupName: 'Prospecting', creative: AD },
      { groupName: ' ', creative: { ...AD, longHeadline: 'Join us at AGNTCon' } },
      { groupName: 'EU', creative: { ...AD, headlines: ['Get hired'] } },
    ]);
    expect(warnings.map((warning) => warning.message.split(': ')[0])).toEqual(['Ad group 2', 'Ad group 3 (EU)', 'Ad group 3 (EU)']);
  });

  it("reads an ad that is not an object as no copy, and leaves a course's ads alone", () => {
    expect(judge([{ creative: null }, { creative: ['x'] }, { groupName: 'A', creative: 'x' }])).toEqual([]);
    expect(
      googleDisplayCopyWarnings({
        programType: 'education',
        eventName: '',
        ads: [{ creative: { ...AD, longHeadline: 'Short' } }],
        widths: WIDTHS,
        maxCounts: MAX_COUNTS,
      })
    ).toEqual([]);
  });
});
