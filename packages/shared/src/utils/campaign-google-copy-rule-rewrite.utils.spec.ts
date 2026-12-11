// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { describe, expect, it } from 'vitest';

import { GENERATED_GOOGLE_COPY_WIDTHS } from '../constants/campaign.constants';
import { GoogleCopyRuleRewriteBlocks } from '../interfaces/campaign.interface';
import { acceptedGoogleCopyRuleRewrites, googleCopyRuleRewritePrompt, googleCopyRuleRewriteTargets } from './campaign-google-copy-rule-rewrite.utils';

const EVENT = { name: 'KubeCon EU 2026', city: 'Amsterdam', dates: 'March 23-26, 2026' };

function blocks(): GoogleCopyRuleRewriteBlocks {
  return {
    search: {
      headlines: ['Join KubeCon EU 2026', 'Early Bird Pricing Ends Soon', 'Meet the Maintainers'],
      descriptions: ['Hear from maintainers in Amsterdam — then meet them in the hallway.', 'Apply for a scholarship to attend KubeCon EU 2026.'],
    },
    demandGen: { long_headlines: ['Relive KubeCon EU 2025 with the cloud native community'] },
  };
}

describe('googleCopyRuleRewriteTargets (#7096)', () => {
  it('finds each line that breaks a rule after the punctuation repair, with its place, width and breaks', () => {
    const targets = googleCopyRuleRewriteTargets(blocks(), EVENT);

    // The em dash alone is fixed by the repair, so that description is not a target.
    expect(targets.map((t) => [t.list, t.field, t.index, t.maxWidth, t.breaks.map((b) => b.rule)])).toEqual([
      ['search', 'headlines', 1, GENERATED_GOOGLE_COPY_WIDTHS.searchHeadline, ['urgency']],
      ['search', 'descriptions', 1, GENERATED_GOOGLE_COPY_WIDTHS.searchDescription, ['scholarship']],
      ['demandGen', 'long_headlines', 0, GENERATED_GOOGLE_COPY_WIDTHS.displayLongHeadline, ['other-year']],
    ]);
  });

  it('finds nothing in clean copy or in blocks without line arrays', () => {
    expect(googleCopyRuleRewriteTargets({ search: { headlines: ['Join KubeCon EU 2026'] }, demandGen: { headlines: 'not a list' } }, EVENT)).toEqual([]);
    expect(googleCopyRuleRewriteTargets({}, EVENT)).toEqual([]);
  });
});

describe('googleCopyRuleRewritePrompt (#7096)', () => {
  it('numbers each line with its field, width, what its rules ask and the words that broke them', () => {
    const { system, user } = googleCopyRuleRewritePrompt(googleCopyRuleRewriteTargets(blocks(), EVENT), EVENT);

    expect(system).toContain('JSON array of the rewritten lines');
    expect(user).toContain('Event: "KubeCon EU 2026"');
    expect(user).toContain('1. (headline, at most 30 characters; no early bird, discount, price, urgency or scarcity wording');
    expect(user).toContain('"Early Bird Pricing Ends Soon"');
    expect(user).toContain('3. (long headline, at most 90 characters; no year other than the event\'s own; breaks on "2025")');
  });
});

describe('acceptedGoogleCopyRuleRewrites (#7096)', () => {
  const targets = googleCopyRuleRewriteTargets(blocks(), EVENT);

  it('keeps each rewrite that fits, breaks no rule and repeats nothing, trimmed and repaired', () => {
    const accepted = acceptedGoogleCopyRuleRewrites(
      targets,
      [' Learn From the Maintainers ', 'Meet the people who build cloud native — in Amsterdam.', 'Relive KubeCon EU 2026 with the cloud native community'],
      blocks(),
      EVENT
    );

    expect(accepted).toEqual([
      { list: 'search', field: 'headlines', index: 1, text: 'Learn From the Maintainers' },
      { list: 'search', field: 'descriptions', index: 1, text: 'Meet the people who build cloud native, in Amsterdam.' },
      { list: 'demandGen', field: 'long_headlines', index: 0, text: 'Relive KubeCon EU 2026 with the cloud native community' },
    ]);
  });

  it.each([
    ['too wide', 'A Headline That Runs Far Past Thirty Characters'],
    ['still breaking a rule', 'Early Bird Seats Available'],
    ['repeating another headline in another case', 'meet the maintainers'],
    ['not a string', 42],
    ['empty', '   '],
  ])('refuses a rewrite %s', (_case, rewrite) => {
    const accepted = acceptedGoogleCopyRuleRewrites(targets, [rewrite, null, null], blocks(), EVENT);

    expect(accepted).toEqual([]);
  });

  it('refuses a rewrite that repeats another line once that line is repaired too', () => {
    const rewrite = 'Hear from maintainers in Amsterdam, then meet them in the hallway.';

    expect(acceptedGoogleCopyRuleRewrites(targets, [null, rewrite, null], blocks(), EVENT)).toEqual([]);
  });

  it('refuses a rewrite that repeats the line another headline will be fitted to', () => {
    const copy = blocks();
    copy.search = { ...copy.search, headlines: ['Join KubeCon EU 2026', 'Early Bird Pricing Ends Soon', 'Learn From the Maintainers Today and Tomorrow'] };

    expect(acceptedGoogleCopyRuleRewrites(targets, ['Learn From the Maintainers', null, null], copy, EVENT)).toEqual([]);
  });

  it('refuses a rewrite that repeats the sentence another description will be fitted to', () => {
    const copy = blocks();
    copy.search = {
      ...copy.search,
      descriptions: [
        'Meet the maintainers of Kubernetes in Amsterdam. Then stay for three days of hands-on workshops and talks.',
        'Apply for a scholarship to attend KubeCon EU 2026.',
      ],
    };

    expect(acceptedGoogleCopyRuleRewrites(targets, [null, 'Meet the maintainers of Kubernetes in Amsterdam.', null], copy, EVENT)).toEqual([]);
  });

  it('keeps a rewrite that only repeats a line breaking a rule, which never ships', () => {
    const copy: GoogleCopyRuleRewriteBlocks = { search: { headlines: ['Learn From the Maintainers Early Bird'] } };
    const own = googleCopyRuleRewriteTargets(copy, EVENT);

    expect(acceptedGoogleCopyRuleRewrites(own, ['Learn From the Maintainers'], copy, EVENT)).toEqual([
      { list: 'search', field: 'headlines', index: 0, text: 'Learn From the Maintainers' },
    ]);
  });

  it('refuses a description that does not end as a full sentence', () => {
    expect(acceptedGoogleCopyRuleRewrites(targets, [null, 'Meet the people who build cloud native', null], blocks(), EVENT)).toEqual([]);
  });

  it('keeps nothing when the answer is not one entry per target', () => {
    expect(acceptedGoogleCopyRuleRewrites(targets, ['Learn From the Maintainers'], blocks(), EVENT)).toEqual([]);
    expect(acceptedGoogleCopyRuleRewrites(targets, { lines: [] }, blocks(), EVENT)).toEqual([]);
  });
});
