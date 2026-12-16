// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { describe, expect, it } from 'vitest';

import { SocialAdCopyField } from '../interfaces/campaign.interface';
import {
  checkRedditGeneratedVariants,
  checkSocialAdVariants,
  checkTwitterTweetVariants,
  refineKeywordsRequired,
  twitterBriefTweetSeed,
  twitterTypedTweet,
} from './campaign-social-copy-check.utils';

const META: SocialAdCopyField[] = [
  { key: 'headline', maxWidth: 40, required: true },
  { key: 'primary_text', maxWidth: 125, required: true },
  { key: 'description', maxWidth: 30, required: false },
];
const REDDIT: SocialAdCopyField[] = [
  { key: 'headline', maxWidth: 300, required: true },
  { key: 'body', maxWidth: 500, required: false, namesEvent: false },
];
const JAPAN = { name: 'KubeCon + CloudNativeCon Japan 2026', dates: 'August 25-26, 2026', city: 'Yokohama', countryCode: 'JP' };

describe('checkSocialAdVariants (#6860)', () => {
  it('cuts a field back to its last whole sentence, not to the first word of the next (B2)', () => {
    const [variant] = checkSocialAdVariants(
      [
        {
          headline: 'KubeCon Japan',
          primary_text: 'Learn from the maintainers of every graduated project. Register before the early bird prices go up on the first day of next month',
        },
      ],
      { fields: META, minVariants: 1 }
    );
    expect(variant['primary_text']).toBe('Learn from the maintainers of every graduated project.');
  });

  it('empties an optional field the cut can only end mid-sentence, and keeps one that fits', () => {
    const variants = checkSocialAdVariants(
      [
        { headline: 'KubeCon Japan', primary_text: 'Meet the maintainers.', description: 'Two days of talks labs and hallway tracks' },
        { headline: 'KubeCon Japan', primary_text: 'Meet the maintainers.', description: 'Two days of talks.' },
      ],
      { fields: META, minVariants: 1 }
    );
    expect(variants.map((variant) => variant['description'])).toEqual(['', 'Two days of talks.']);
  });

  it('drops a variant whose required copy is cut mid-sentence while a better one remains, and keeps it when it is the only one', () => {
    const fragment = { headline: 'KubeCon Japan', primary_text: `Two days of ${'cloud native '.repeat(12)}` };
    const whole = { headline: 'KubeCon Japan', primary_text: 'Two days of cloud native talks.' };
    expect(checkSocialAdVariants([fragment, whole], { fields: META, minVariants: 1 })).toEqual([whole]);
    expect(checkSocialAdVariants([fragment], { fields: META, minVariants: 1 })).toHaveLength(1);
  });

  it('takes out a day the event does not run on, and prefers a variant that needed no repair (B10)', () => {
    const offDate = { headline: 'Doors open Aug 27 in Yokohama', body: 'Join us on Aug 27 to meet the maintainers of KubeCon.' };
    const onDate = { headline: 'KubeCon Japan, Aug 25-26 in Yokohama', body: '' };
    expect(checkSocialAdVariants([offDate, onDate], { fields: REDDIT, minVariants: 1, event: JAPAN })).toEqual([onDate]);
    const [repaired] = checkSocialAdVariants([offDate], { fields: REDDIT, minVariants: 1, event: JAPAN });
    expect(repaired['body']).toBe('Join us to meet the maintainers of KubeCon.');
  });

  it('keeps the paragraph breaks of a field whose wrong date is taken out', () => {
    const [variant] = checkSocialAdVariants(
      [{ headline: 'KubeCon Japan', primary_text: 'Two days of talks.\n\nDoors open Aug 27.\n\nMeet the maintainers on Aug 27 in Yokohama.' }],
      { fields: META, minVariants: 1, event: JAPAN }
    );
    expect(variant['primary_text']).toBe('Two days of talks.\n\nMeet the maintainers in Yokohama.');
  });

  it('puts the event name in the headline of a variant that never names it (B3)', () => {
    const variants = checkSocialAdVariants(
      [
        { headline: 'Register Now', primary_text: 'Two days of cloud native talks.' },
        { headline: 'Yokohama, August 25-26', primary_text: 'Two days of cloud native talks.' },
        { headline: 'Register Now', primary_text: 'See you at KubeCon in Yokohama.' },
      ],
      { fields: META, minVariants: 1, event: JAPAN }
    );
    expect(variants.map((variant) => variant['headline'])).toEqual(['KubeCon Japan 2026: Register Now', 'KubeCon + CloudNativeCon Japan 2026', 'Register Now']);
  });

  it('counts only fields the ad shows: a Reddit body naming the event still gets the name in the headline', () => {
    const [variant] = checkSocialAdVariants([{ headline: 'Meet cloud native maintainers', body: 'Join us at KubeCon Japan.' }], {
      fields: REDDIT,
      minVariants: 1,
      event: JAPAN,
    });
    expect(variant['headline']).toBe('KubeCon + CloudNativeCon Japan 2026: Meet cloud native maintainers');
  });

  it('gives a required headline emptied by the date check the event name, even when another field names it', () => {
    const [variant] = checkSocialAdVariants([{ headline: 'Doors open Aug 27.', primary_text: 'Join KubeCon Japan.' }], {
      fields: META,
      minVariants: 1,
      event: JAPAN,
    });
    expect(variant['headline']).toBe('KubeCon + CloudNativeCon Japan 2026');
  });

  it('does not rank a variant below a weaker one because the date check emptied the headline the name fills', () => {
    const emptied = { headline: 'Doors open Aug 27.', primary_text: 'Join KubeCon Japan.' };
    const fragment = { headline: 'KubeCon Japan', primary_text: `Two days of ${'cloud native '.repeat(12)}` };
    const [kept] = checkSocialAdVariants([fragment, emptied], { fields: META, minVariants: 1, event: JAPAN });
    expect(kept).toEqual({ headline: 'KubeCon + CloudNativeCon Japan 2026', primary_text: 'Join KubeCon Japan.' });
  });

  it('prefers a variant that needed only a date repair over one left with no headline of its own', () => {
    const blank = { headline: '', primary_text: 'Two days of cloud native talks.' };
    const repaired = { headline: 'Register Now', primary_text: 'Meet the maintainers on Aug 27.' };
    const kept = checkSocialAdVariants([blank, repaired], { fields: META, minVariants: 1, event: JAPAN });
    expect(kept).toHaveLength(1);
    expect(kept[0]['primary_text']).toBe('Meet the maintainers.');
  });

  it('takes out a wrong date split across a line break', () => {
    const [variant] = checkSocialAdVariants([{ headline: 'KubeCon Japan', primary_text: 'Meet KubeCon on Aug\n27.' }], {
      fields: META,
      minVariants: 1,
      event: JAPAN,
    });
    expect(variant['primary_text']).toBe('Meet KubeCon.');
  });

  it('keeps the name prefix it inserted when the check runs again on refine', () => {
    const event = { name: 'Open Source Summit North America 2026', dates: 'June 23-25, 2026', city: 'Denver', countryCode: 'US' };
    const options = { fields: META, minVariants: 1, event };
    const once = checkSocialAdVariants([{ headline: 'Register Now', primary_text: 'Two days of open source talks.' }], options);
    expect(once[0]['headline']).toBe('Open Source Summit: Register Now');
    expect(checkSocialAdVariants(once, options)).toEqual(once);
  });

  it('keeps an inserted prefix whose capitals changed, or whose event name holds a colon', () => {
    const event = { name: 'Open Source Summit North America 2026', dates: 'June 23-25, 2026', city: 'Denver', countryCode: 'US' };
    const shouted = [{ headline: 'OPEN SOURCE SUMMIT: Register Now', primary_text: 'Two days of open source talks.' }];
    expect(checkSocialAdVariants(shouted, { fields: META, minVariants: 1, event })).toEqual(shouted);
    const colon = { name: 'AI: Dev Summit', dates: '', city: '', countryCode: '' };
    const fields = [{ key: 'headline', maxWidth: 40, required: true }];
    const once = checkSocialAdVariants([{ headline: 'Register Now' }], { fields, minVariants: 1, event: colon });
    expect(once[0]['headline']).toBe('AI: Dev Summit: Register Now');
    expect(checkSocialAdVariants(once, { fields, minVariants: 1, event: colon })).toEqual(once);
  });

  it('does not take a generic prefix made of the name’s words for the event name', () => {
    const event = { name: 'Open Source Summit North America 2026', dates: 'June 23-25, 2026', city: 'Denver', countryCode: 'US' };
    const [variant] = checkSocialAdVariants([{ headline: 'Register Now', primary_text: 'Open source: build with the community.' }], {
      fields: META,
      minVariants: 1,
      event,
    });
    expect(variant['headline']).toBe('Open Source Summit: Register Now');
  });

  it('never returns an empty list for a non-empty one, and drops anything that is not an object', () => {
    expect(checkSocialAdVariants([null, 'text', [], { headline: '' }], { fields: REDDIT, minVariants: 1 })).toEqual([{ headline: '' }]);
    expect(checkSocialAdVariants([], { fields: REDDIT, minVariants: 1, event: JAPAN })).toEqual([]);
  });

  it('copies each variant rather than changing it in place', () => {
    const variant = { headline: 'Register Now', primary_text: 'Two days of cloud native talks.' };
    checkSocialAdVariants([variant], { fields: META, minVariants: 1, event: JAPAN });
    expect(variant.headline).toBe('Register Now');
  });
});

describe('checkTwitterTweetVariants (#7017)', () => {
  const ON_DATES = 'KubeCon Japan runs August 25-26 in Yokohama. Meet the maintainers of every graduated project.';
  // Within the 256 characters asked for, but over X's 280 once weighed and the link appended: CJK counts 2 and any link 23.
  const CJK = `KubeCon Japan ${'日'.repeat(200)}。`;
  const SHORT_LINK = `KubeCon Japan runs August 25-26. ${'Meet the maintainers. '.repeat(9)}Join us: https://lf.io`;

  it.each([
    ['keeps a tweet that names the event on its dates', [{ text: ON_DATES }], [ON_DATES]],
    [
      'puts the event name in a tweet that does not say it (B3)',
      [{ text: 'Two days of cloud native talks in Yokohama.' }],
      ['KubeCon + CloudNativeCon Japan 2026: Two days of cloud native talks in Yokohama.'],
    ],
    [
      'takes out a day the event does not run on (B10)',
      [{ text: 'KubeCon Japan opens on August 27. Meet the maintainers.' }],
      ['KubeCon Japan opens. Meet the maintainers.'],
    ],
    ['drops a tweet X weighs over its limit and keeps the one it takes', [{ text: CJK }, { text: ON_DATES }], [ON_DATES]],
    ['drops a tweet whose short link X counts as 23', [{ text: SHORT_LINK }], []],
    ['drops a variant with no text', [{ text: 42 }, null, { text: ON_DATES }], [ON_DATES]],
    ['drops a long tweet the event name could only replace', [{ text: `${'Two days of cloud native talks. '.repeat(7)}Meet the maintainers there.` }], []],
    [
      'passes over a clean tweet X refuses for one it takes after a date repair',
      [{ text: CJK }, { text: 'KubeCon Japan opens on August 27. Meet the maintainers.' }],
      ['KubeCon Japan opens. Meet the maintainers.'],
    ],
    [
      "keeps a tweet a date repair brings under X's count",
      [{ text: `KubeCon Japan opens on August 27. ${'日'.repeat(115)}。` }],
      [`KubeCon Japan opens. ${'日'.repeat(115)}。`],
    ],
    [
      'keeps a date-repaired tweet when the clean one only reduces to the bare name',
      [
        { text: `${'Two days of cloud native talks. '.repeat(7)}Meet the maintainers there.` },
        { text: 'KubeCon Japan opens on August 27. Meet the maintainers.' },
      ],
      ['KubeCon Japan opens. Meet the maintainers.'],
    ],
  ])('%s', (_case, variants, texts) => {
    expect(checkTwitterTweetVariants(variants, JAPAN).map((variant) => variant['text'])).toEqual(texts);
  });
});

describe('checkRedditGeneratedVariants (#7302)', () => {
  it('drops the body and keeps a headline that fits in 100 characters', () => {
    expect(checkRedditGeneratedVariants([{ headline: 'KubeCon Japan runs August 25-26 in Yokohama. Register now.', body: 'unsent' }], JAPAN)).toEqual([
      { headline: 'KubeCon Japan runs August 25-26 in Yokohama. Register now.' },
    ]);
  });

  it('cuts a longer headline back to its last whole sentence within 100 characters', () => {
    const [variant] = checkRedditGeneratedVariants(
      [{ headline: `KubeCon Japan is in Yokohama. ${'Meet the maintainers of every project. '.repeat(3)}` }],
      JAPAN
    );
    expect(variant['headline']).toBe('KubeCon Japan is in Yokohama. Meet the maintainers of every project.');
  });

  it('leaves out a headline with no whole sentence inside 100 characters, even as the only variant', () => {
    const fragment = { headline: `KubeCon Japan ${'brings the maintainers of every graduated project '.repeat(3)}together` };
    expect(checkRedditGeneratedVariants([fragment], JAPAN)).toEqual([]);
    expect(checkRedditGeneratedVariants([fragment, { headline: 'KubeCon Japan runs August 25-26. Register now.' }], JAPAN)).toEqual([
      { headline: 'KubeCon Japan runs August 25-26. Register now.' },
    ]);
  });
});

describe('twitterBriefTweetSeed (#7017)', () => {
  it.each([
    ['no copy', undefined, ''],
    ['no variants', { variants: 'none' }, ''],
    ['the first variant, trimmed', { variants: [{ text: '  KubeCon Japan, August 25-26.  ' }, { text: 'Second.' }] }, 'KubeCon Japan, August 25-26.'],
    ['the first variant X would take', { variants: [{ text: '日'.repeat(200) }, { text: 4 }, { text: 'KubeCon Japan.' }] }, 'KubeCon Japan.'],
    ['none X would take', { variants: [{ text: ' ' }, '日'] }, ''],
  ])('%s', (_case, copy, seed) => {
    expect(twitterBriefTweetSeed(copy as Record<string, unknown> | undefined)).toBe(seed);
  });
});

describe('twitterTypedTweet (#7017)', () => {
  const copy = { x_promoted: { variants: [{ text: 'KubeCon Japan, August 25-26.' }] } };
  it.each([
    ['a typed tweet', 'Typed tweet', copy, 'Typed tweet'],
    ["the replaced brief's seed", ' KubeCon Japan, August 25-26. ', copy, undefined],
    ['the seed nested under platforms', 'KubeCon Japan, August 25-26.', { platforms: copy }, undefined],
    ['a blank tweet', '  ', copy, undefined],
    ['no tweet', undefined, copy, undefined],
    ['a tweet when the replaced brief had no X copy', 'Typed tweet', null, 'Typed tweet'],
  ])('%s', (_case, tweet, structuredCopy, carried) => {
    expect(twitterTypedTweet(tweet, structuredCopy as Record<string, unknown> | null)).toBe(carried);
  });
});

describe('refineKeywordsRequired (#7017)', () => {
  it.each<[string, unknown, boolean]>([
    ['an X-only selection refines without keywords', ['twitter-ads'], false],
    ['Google needs its keywords', ['google-ads', 'twitter-ads'], true],
    ['Microsoft needs its keywords', ['microsoft-ads'], true],
    ['a social-only selection refines without keywords', ['linkedin-ads', 'meta-ads'], false],
    ['no platforms named keeps the old rule', undefined, true],
    ['an empty list is read as Google and keeps the old rule', [], true],
  ])('%s', (_label, platforms, expected) => {
    expect(refineKeywordsRequired(platforms)).toBe(expected);
  });
});
