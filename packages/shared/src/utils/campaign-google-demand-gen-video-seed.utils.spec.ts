// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { describe, expect, it } from 'vitest';

import { googleDisplayLongHeadlineFallbacks } from './campaign-google-brief-check.utils';
import { googleDemandGenVideoCallToAction, googleDemandGenVideoSeedSource } from './campaign-google-demand-gen-video-seed.utils';

const EVENT = { name: 'KubeCon EU 2026', city: 'Amsterdam', dates: 'March 23-26' };

describe('googleDemandGenVideoCallToAction (#7092)', () => {
  it.each([
    ['Learn More', 'LEARN_MORE'],
    ['learn-more', 'LEARN_MORE'],
    [' LEARN_MORE ', 'LEARN_MORE'],
    ['Sign up', 'SIGN_UP'],
    ['Book Now', 'BOOK_NOW'],
  ])('maps %j to %s', (value, expected) => {
    expect(googleDemandGenVideoCallToAction(value)).toBe(expected);
  });

  it.each([['Register'], ['Get started'], [''], [null], [42]])('gives nothing for %j, which is off the list', (value) => {
    expect(googleDemandGenVideoCallToAction(value)).toBe('');
  });
});

describe('googleDemandGenVideoSeedSource (#7092)', () => {
  it('takes headlines from Demand Gen then Search, leaving out place-and-date-only lines (B3)', () => {
    const source = googleDemandGenVideoSeedSource({ headlines: ['KubeCon EU 2026', 'Amsterdam, March 23-26'] }, { headlines: ['Join KubeCon EU'] }, EVENT);

    expect(source.headlines).toEqual(['KubeCon EU 2026', 'Join KubeCon EU']);
  });

  it("takes long headlines from the brief's own, then its Demand Gen headlines, then the event's lines", () => {
    const source = googleDemandGenVideoSeedSource(
      { long_headlines: ['Meet the maintainers of the cloud native projects you run'], headlines: ['KubeCon EU 2026', 'Amsterdam, March 23-26'] },
      undefined,
      EVENT
    );

    expect(source.longHeadlines).toEqual([
      'Meet the maintainers of the cloud native projects you run',
      'KubeCon EU 2026',
      ...googleDisplayLongHeadlineFallbacks(EVENT),
    ]);
  });

  it('takes descriptions from Demand Gen then Search, with the business name and a listed call to action', () => {
    const source = googleDemandGenVideoSeedSource(
      { descriptions: ['DG one.'], business_name: 'CNCF', call_to_action: 'Learn More' },
      { descriptions: ['Search one.'] },
      EVENT
    );

    expect(source.descriptions).toEqual(['DG one.', 'Search one.']);
    expect(source.businessNames).toEqual(['CNCF', undefined]);
    expect(source.callToAction).toBe('LEARN_MORE');
  });

  it("takes a Search-only plan's business name from its Search block (#7401)", () => {
    expect(googleDemandGenVideoSeedSource(undefined, { descriptions: ['Search one.'], business_name: 'CNCF' }, EVENT).businessNames).toEqual([
      undefined,
      'CNCF',
    ]);
  });

  it('gives nothing for a brief without headlines or descriptions, not even the event lines, business name or call to action', () => {
    const source = googleDemandGenVideoSeedSource({ business_name: 'CNCF', call_to_action: 'Learn More' }, undefined, EVENT);

    expect(source).toEqual({
      headlines: [],
      longHeadlines: [],
      descriptions: [],
      businessNames: [],
      callToAction: '',
    });
  });
});
