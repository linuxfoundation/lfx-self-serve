// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { describe, expect, it } from 'vitest';

import { GOOGLE_OPTION_GROUPS } from '../constants/campaign-option-group.constants';
import type { CampaignOptionSetting, GoogleOptionGroupId } from '../interfaces/campaign-option-group.interface';
import { campaignOptionGroupStatus, campaignOptionGroupView, campaignOptionListIsDefault, googleOptionGroupViews } from './campaign-option-group.utils';

const setting = (over: Partial<CampaignOptionSetting<GoogleOptionGroupId>>): CampaignOptionSetting<GoogleOptionGroupId> => ({
  group: 'audience',
  label: 'Languages',
  shown: true,
  changed: false,
  problem: false,
  ...over,
});

describe('campaignOptionGroupView', () => {
  it('counts only the settings of its group that the campaign offers', () => {
    const settings = [
      setting({ changed: true }),
      setting({ label: 'Devices', shown: false, changed: true, problem: true }),
      setting({ group: 'bidding', label: 'Bidding strategy', changed: true, problem: true }),
    ];
    expect(campaignOptionGroupView('audience', settings)).toEqual({ shown: true, changed: ['Languages'], problem: false });
    expect(campaignOptionGroupView('tracking', settings)).toEqual({ shown: false, changed: [], problem: false });
  });

  it('names a setting once, and reports a problem in one that is unchanged', () => {
    const settings = [setting({ changed: true }), setting({ changed: true }), setting({ label: 'Devices', problem: true })];
    expect(campaignOptionGroupView('audience', settings)).toEqual({ shown: true, changed: ['Languages'], problem: true });
  });
});

describe('campaignOptionGroupStatus', () => {
  it.each([
    [{ shown: true, changed: [], problem: false }, 'Using defaults'],
    [{ shown: true, changed: ['Languages', 'Devices'], problem: false }, 'Changed: Languages, Devices'],
    [{ shown: true, changed: [], problem: true }, 'Needs a fix'],
    [{ shown: true, changed: ['Languages'], problem: true }, 'Needs a fix. Changed: Languages'],
  ])('%o reads "%s"', (view, text) => {
    expect(campaignOptionGroupStatus(view)).toBe(text);
  });
});

describe('campaignOptionListIsDefault', () => {
  it.each([
    [['en'], ['en'], true],
    [['fr', 'en'], ['en', 'fr'], true],
    [[], ['en'], false],
    [['en', 'fr'], ['en'], false],
  ])('%o against %o is %s', (value, defaults, same) => {
    expect(campaignOptionListIsDefault(value, defaults)).toBe(same);
  });
});

it('gives every Google group its own title', () => {
  const views = googleOptionGroupViews([setting({ changed: true })]);
  expect(views.audience).toMatchObject({ title: 'Who sees the ads', changed: ['Languages'] });
  expect(Object.values(views).filter((view) => view.shown)).toHaveLength(1);
  expect(new Set(GOOGLE_OPTION_GROUPS.map((group) => group.title)).size).toBe(GOOGLE_OPTION_GROUPS.length);
});
