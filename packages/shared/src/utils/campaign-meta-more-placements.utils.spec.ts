// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { describe, expect, it } from 'vitest';

import { META_MORE_PLACEMENTS } from '../constants/campaign.constants';
import { metaConfigKeyVariant } from './campaign-meta-ad-options.utils';
import {
  metaMorePlacementsRefusal,
  metaMorePlacementsToSend,
  metaMorePlacementsUseInstagram,
  metaPlacementsKeyRefusal,
  metaPlacementsWithMore,
} from './campaign-meta-more-placements.utils';

const ALL = META_MORE_PLACEMENTS.map(({ value }) => value);

describe('sending more placements (#7990)', () => {
  it('sends each known one once, turned on beside the main ones', () => {
    expect(metaMorePlacementsToSend(['threadsFeed', 'facebookSearch', 'threadsFeed', 'instagramExplore', 7])).toEqual(['facebookSearch', 'threadsFeed']);
    expect(metaMorePlacementsToSend(undefined)).toEqual([]);
    expect(metaPlacementsWithMore({ stories: true }, ['facebookSearch'])).toEqual({ placements: { stories: true, facebookSearch: true } });
    expect(metaPlacementsWithMore(undefined, ['facebookSearch'])).toEqual({ placements: { facebookSearch: true } });
    expect(metaPlacementsWithMore({ stories: true }, undefined)).toEqual({});
  });

  it.each([
    [['instagramSearch'], true],
    [['threadsFeed', 'facebookSearch'], false],
    [undefined, false],
  ])('%j on Instagram: %j', (raw, expected) => {
    expect(metaMorePlacementsUseInstagram(raw)).toBe(expected);
  });

  it('refuses one sent inside placements, on or off', () => {
    expect(metaPlacementsKeyRefusal({ facebookFeed: true, threadsFeed: false })?.field).toBe('metaConfig.placements.threadsFeed');
    expect(metaPlacementsKeyRefusal({ facebookFeed: true, threadsFeed: null })).toBeNull();
    expect(metaPlacementsKeyRefusal({ instagramExplore: true })?.message).toContain('Meta removed');
    expect(metaConfigKeyVariant({ placements: { InstagramExplore: true } })).toBe('metaConfig.placements.instagramExplore');
    expect(metaPlacementsKeyRefusal(['stories'])?.field).toBe('metaConfig.placements');
    expect(metaPlacementsKeyRefusal('stories')?.field).toBe('metaConfig.placements');
    expect(metaPlacementsKeyRefusal(undefined)).toBeNull();
    expect(metaPlacementsKeyRefusal(null)).toBeNull();
  });
});

describe('metaMorePlacementsRefusal (#7990)', () => {
  const NO_FACEBOOK_FEED = { placements: { facebookFeed: false } };

  it.each<[string, unknown, Record<string, unknown>]>([
    ['every one on traffic, with the default feeds', ALL, { objective: 'traffic' }],
    ['an empty list beside Advantage+ placements', [], { advantagePlacements: true }],
    ['one that needs no feed without Facebook Feed', ['facebookVideoFeeds', 'instagramSearch', 'threadsFeed'], NO_FACEBOOK_FEED],
    ['the right column on leads without a lead form', ['facebookRightColumn'], { objective: 'leads', leadFormId: ' ' }],
    ['Marketplace with Facebook Feed not set', ['facebookMarketplace'], { placements: { facebookFeed: null } }],
    ['the right column on conversions', ['facebookRightColumn'], { objective: 'conversions' }],
    ['in-stream videos on awareness', ['facebookInstreamVideo'], { objective: 'awareness' }],
  ])('takes %s', (_name, value, meta) => {
    expect(metaMorePlacementsRefusal(value, meta)).toBeNull();
  });

  it.each<[string, unknown, Record<string, unknown>, string]>([
    ['text', 'threadsFeed', {}, 'must be a list'],
    ['an unknown one', ['threadsFeed', 'messenger'], {}, 'must be from this list'],
    ['the one Meta removed', ['instagramExplore'], {}, 'must be from this list'],
    ['Advantage+ placements', ['threadsFeed'], { advantagePlacements: true }, 'Meta chooses the placements'],
    ['no main placement', ['facebookVideoFeeds'], { placements: { facebookFeed: false, instagramFeed: false } }, 'at least one of the main placements'],
    ['Marketplace without Facebook Feed', ['facebookMarketplace'], NO_FACEBOOK_FEED, 'Facebook Marketplace only together with Facebook Feed'],
    ['Threads without Instagram Feed', ['threadsFeed'], { placements: { instagramFeed: false } }, 'Threads feed only together with Instagram Feed'],
    ['the right column on awareness', ['facebookRightColumn'], { objective: ' Awareness ' }, 'for awareness or engagement'],
    ['the right column on engagement', ['facebookRightColumn'], { objective: 'engagement' }, 'for awareness or engagement'],
    ['the right column with a lead form', ['facebookRightColumn'], { objective: 'leads', leadFormId: '222' }, 'Remove the lead form'],
    ['in-stream videos on conversions', ['facebookInstreamVideo'], { objective: 'conversions' }, "doesn't offer Facebook in-stream videos for conversions"],
  ])('refuses %s', (_name, value, meta, message) => {
    const refusal = metaMorePlacementsRefusal(value, meta);
    expect(refusal?.field).toBe('metaConfig.morePlacements');
    expect(refusal?.message).toContain(message);
  });
});
