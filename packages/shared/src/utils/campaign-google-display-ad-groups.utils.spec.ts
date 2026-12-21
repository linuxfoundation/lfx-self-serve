// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { describe, expect, it } from 'vitest';

import {
  googleDisplayAdGroupHasContent,
  googleDisplayAdGroupName,
  googleDisplayAdGroupSlotAfterRemoved,
  googleDisplayAdGroupSlotHead,
  googleDisplayAdGroupSlotIndex,
  googleDisplayAdGroupsRefusal,
  googleHeldImagesAfterDisplayAdGroupRemoved,
  googleHeldImagesCopiedToDisplayAdGroup,
  googleHeldImagesWithinDisplayAdGroups,
  googleSlotCreativeGroupName,
} from './campaign-google-display-ad-groups.utils';

const AD = { headlines: ['Join us'] };

describe('googleDisplayAdGroupName', () => {
  it('composes "<event> - Display Network | <name>", sanitizing both parts as sanitizeNamePart does', () => {
    expect(googleDisplayAdGroupName(' KubeCon|NA\u0000 ', ' Retargeting|EU ')).toBe('KubeCon NA - Display Network | Retargeting EU');
  });
});

describe('googleDisplayAdGroupsRefusal', () => {
  it('accepts two named groups, and five', () => {
    expect(
      googleDisplayAdGroupsRefusal('KubeCon NA', [
        { name: 'Retargeting', creative: AD },
        { name: 'Prospecting', creative: AD },
      ])
    ).toBeNull();
    expect(
      googleDisplayAdGroupsRefusal(
        'KubeCon',
        ['a', 'b', 'c', 'd', 'e'].map((name) => ({ name, creative: AD }))
      )
    ).toBeNull();
  });

  it('accepts a full name of exactly 255 characters and refuses 256', () => {
    const event = 'E'.repeat(255 - ' - Display Network | x'.length);
    expect(googleDisplayAdGroupsRefusal(event, [{ name: 'x', creative: AD }])).toBeNull();
    expect(googleDisplayAdGroupsRefusal(event, [{ name: 'xy', creative: AD }])).toBe(
      'Display ad group 1\'s full name in Google Ads, the event name then " - Display Network | " and its name, is 256 characters, over Google\'s limit of 255. Shorten its name or the event name.'
    );
  });

  it.each([
    ['a non-list', { name: 'a' }, 'must be a list'],
    ['six groups', ['a', 'b', 'c', 'd', 'e', 'f'].map((name) => ({ name, creative: AD })), 'at most 5 ad groups, and 6 are set'],
    ['a blank name', [{ name: ' | ', creative: AD }], 'ad group 1 needs a name'],
    ['a name that is not a string', [{ name: 7, creative: AD }], 'ad group 1 needs a name'],
    ['an entry that is not an object', ['Retargeting'], 'ad group 1 needs a name'],
    [
      'two names equal ignoring case',
      [
        { name: 'Retargeting', creative: AD },
        { name: ' RETARGETING ', creative: AD },
      ],
      'ad group 2 has the same name as ad group 1',
    ],
    ['no ad', [{ name: 'a', creative: {} }], 'ad group 1 has no ad'],
    ['a missing ad', [{ name: 'a' }], 'ad group 1 has no ad'],
  ])('refuses %s', (_label, groups, fragment) => {
    expect(googleDisplayAdGroupsRefusal('KubeCon NA', groups)).toContain(fragment);
  });

  it('judges the ad only through the caller-supplied judge', () => {
    const groups = [{ name: 'a', creative: AD }];
    expect(googleDisplayAdGroupsRefusal('KubeCon', groups, () => 'the ad needs a business name.')).toBe('Display ad group 1: the ad needs a business name.');
  });

  it('never echoes a group name', () => {
    const secret = 'https://u:secret@x.example/v';
    const refusal = googleDisplayAdGroupsRefusal('KubeCon', [
      { name: secret, creative: AD },
      { name: secret.toUpperCase(), creative: AD },
    ]);
    expect(refusal).not.toContain('secret');
    expect(refusal).not.toContain('SECRET');
  });
});

describe('Display ad group image slots (#7402)', () => {
  const IMG = (id: string) => ({ id, name: '', briefId: 'b' });

  it.each([
    ['displayAdGroups[0]', 0],
    ['displayAdGroups[12]', 12],
    ['displayCreative', null],
    ['displayAdGroups', null],
    ['displayAdGroups[01]', null],
    ['displayAdGroups[-1]', null],
    ['demandGenCreative', null],
  ])('reads the group index of head %s as %s', (head, index) => {
    expect(googleDisplayAdGroupSlotIndex(head)).toBe(index);
  });

  it.each([
    ['displayAdGroups[3]', 'displayCreative'],
    ['displayCreative', 'displayCreative'],
    ['performanceMaxCreative', 'performanceMaxCreative'],
  ])('maps head %s to catalogue group %s', (head, group) => {
    expect(googleSlotCreativeGroupName(head)).toBe(group);
  });

  it('round-trips a head through its index', () => {
    expect(googleDisplayAdGroupSlotIndex(googleDisplayAdGroupSlotHead(4))).toBe(4);
  });

  it.each([
    ['displayAdGroups[0].logoImages', 1, 'displayAdGroups[0].logoImages'],
    ['displayAdGroups[1].logoImages', 1, null],
    ['displayAdGroups[2].marketingImages', 1, 'displayAdGroups[1].marketingImages'],
    ['displayAdGroups[2]', 1, 'displayAdGroups[1]'],
    ['displayCreative.logoImages', 0, 'displayCreative.logoImages'],
  ])('moves slot %s after group %s is removed to %s', (slotKey, removed, expected) => {
    expect(googleDisplayAdGroupSlotAfterRemoved(slotKey, removed)).toBe(expected);
  });

  it('drops the removed group’s held images and moves later groups down', () => {
    const held = {
      'displayCreative.logoImages': [IMG('s')],
      'displayAdGroups[0].logoImages': [IMG('a')],
      'displayAdGroups[1].logoImages': [IMG('b')],
      'displayAdGroups[2].marketingImages': [IMG('c')],
    };
    expect(googleHeldImagesAfterDisplayAdGroupRemoved(held, 1)).toEqual({
      'displayCreative.logoImages': [IMG('s')],
      'displayAdGroups[0].logoImages': [IMG('a')],
      'displayAdGroups[1].marketingImages': [IMG('c')],
    });
  });

  it('copies the single ad’s held images into one group, replacing that group’s and leaving the others', () => {
    const single = [IMG('s1'), IMG('s2')];
    const held = {
      'displayCreative.logoImages': single,
      'displayCreative.marketingImages': [],
      'displayAdGroups[0].marketingImages': [IMG('old')],
      'displayAdGroups[1].logoImages': [IMG('other')],
    };
    const out = googleHeldImagesCopiedToDisplayAdGroup(held, 0);
    expect(out).toEqual({
      'displayCreative.logoImages': single,
      'displayCreative.marketingImages': [],
      'displayAdGroups[0].logoImages': single,
      'displayAdGroups[1].logoImages': [IMG('other')],
    });
    // Copies, so removing one from the group leaves the single ad's alone.
    expect(out['displayAdGroups[0].logoImages'][0]).not.toBe(single[0]);
  });

  it('keeps the single ad, other channels and groups below the count, and drops every group slot at or past it', () => {
    const held = {
      'displayCreative.logoImages': [IMG('s')],
      'performanceMaxCreative.logoImages': [IMG('p')],
      'displayAdGroups[0].logoImages': [IMG('a')],
      'displayAdGroups[3].marketingImages': [IMG('b')],
    };
    expect(googleHeldImagesWithinDisplayAdGroups(held, 0)).toEqual({
      'displayCreative.logoImages': [IMG('s')],
      'performanceMaxCreative.logoImages': [IMG('p')],
    });
    expect(googleHeldImagesWithinDisplayAdGroups(held, 3)).toEqual({
      'displayCreative.logoImages': [IMG('s')],
      'performanceMaxCreative.logoImages': [IMG('p')],
      'displayAdGroups[0].logoImages': [IMG('a')],
    });
  });
});

describe('googleDisplayAdGroupHasContent (#7402)', () => {
  const IMG = { id: 'a', name: '', briefId: 'b' };
  it.each([
    ['an empty ad and no images', {}, {}, false],
    ['blank and whitespace-only text', { headlines: '', businessName: '   ' }, {}, false],
    ['typed text in any field', { headlines: '', businessName: 'LF' }, {}, true],
    ['an image held in one of its slots', {}, { 'displayAdGroups[1].logoImages': [IMG] }, true],
    ['an empty slot of its own', {}, { 'displayAdGroups[1].logoImages': [] }, false],
    ["another group's or the single ad's images only", {}, { 'displayAdGroups[0].logoImages': [IMG], 'displayCreative.logoImages': [IMG] }, false],
    ['a group 10 slot, which does not share the group 1 prefix', {}, { 'displayAdGroups[10].logoImages': [IMG] }, false],
  ])('group 1 with %s holds content: %s', (_label, creative, held, expected) => {
    expect(googleDisplayAdGroupHasContent(creative, held, 1)).toBe(expected);
  });
});
