// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { describe, expect, it } from 'vitest';

import { SocialAdCopyField } from '../interfaces/campaign.interface';
import { checkSocialAdVariants } from './campaign-social-copy-check.utils';

const META: SocialAdCopyField[] = [
  { key: 'headline', maxWidth: 40, required: true },
  { key: 'primary_text', maxWidth: 125, required: true },
  { key: 'description', maxWidth: 30, required: false },
];
const REDDIT: SocialAdCopyField[] = [
  { key: 'headline', maxWidth: 300, required: true },
  { key: 'body', maxWidth: 500, required: false },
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
