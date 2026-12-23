// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { describe, expect, it } from 'vitest';

import type { TwitterWebsiteConversionsDeployment, TwitterWebsiteConversionsState } from '../interfaces/campaign.interface';
import {
  normalizeTwitterWebEventTag,
  twitterConfigGoal,
  twitterEventClicksNote,
  twitterEventGoalSeed,
  twitterEventGoalSeedPendingFromDraft,
  twitterGoalRefusal,
  twitterWebsiteConversionsDeployment,
  twitterWebsiteConversionsForCaller,
} from './campaign-twitter-event-goal.utils';

describe('normalizeTwitterWebEventTag', () => {
  it.each([
    [' O3BK1 ', 'o3bk1'],
    ['a'.repeat(32), 'a'.repeat(32)],
    ['a'.repeat(33), null],
    ['tw-o3bk1-o3bk2', null],
    ['', null],
    [undefined, null],
    [42, null],
  ])('%j -> %j', (raw, expected) => {
    expect(normalizeTwitterWebEventTag(raw)).toBe(expected);
  });
});

describe('twitterWebsiteConversionsDeployment and ForCaller', () => {
  it.each<[boolean, string | null, 'granted' | 'denied' | 'unverified', TwitterWebsiteConversionsState]>([
    [false, 'o3bk1', 'granted', 'off'],
    [true, null, 'granted', 'no-tag'],
    [true, 'o3bk1', 'granted', 'on'],
    [true, 'o3bk1', 'denied', 'restricted'],
    [true, 'o3bk1', 'unverified', 'unverified'],
    [false, null, 'denied', 'off'],
  ])('flag %s, tag %j, access %s -> %s', (flagOn, tag, access, expected) => {
    expect(twitterWebsiteConversionsForCaller(twitterWebsiteConversionsDeployment(flagOn, tag), access)).toBe(expected);
  });
});

describe('twitterEventGoalSeed and twitterEventClicksNote', () => {
  it.each<[unknown, TwitterWebsiteConversionsState | null, boolean, 'clicks' | 'conversions' | null, string | null]>([
    ['events', 'on', true, 'conversions', null],
    ['events', 'off', true, 'clicks', 'not turned on here yet'],
    ['events', 'no-tag', true, 'clicks', 'no X web event tag is configured'],
    ['events', 'restricted', true, 'clicks', 'set by the LF marketing team'],
    ['events', 'unverified', true, 'clicks', 'could not be checked'],
    // Unanswered: nothing decided, nothing said.
    ['events', null, true, null, null],
    // The operator chose: the seed and the note stand down.
    ['events', 'off', false, null, null],
    // Courses keep clicks, with no note.
    ['courses', 'on', true, null, null],
    ['courses', 'off', true, null, null],
  ])('%s with %s, pending %s -> %s', (programType, conversions, seedPending, goal, note) => {
    const input = { programType, conversions, seedPending };
    expect(twitterEventGoalSeed(input)).toBe(goal);
    const said = twitterEventClicksNote({ ...input, goal: goal ?? 'clicks' });
    if (note === null) expect(said).toBeNull();
    else expect(said).toContain(note);
  });
});

describe('twitterEventClicksNote for a chosen goal', () => {
  // A conversions choice the capability can no longer send is named, never dropped silently, on any brief.
  it.each<[unknown, TwitterWebsiteConversionsState | null, 'clicks' | 'conversions', string | null]>([
    ['courses', 'restricted', 'conversions', 'set by the LF marketing team'],
    ['events', 'off', 'conversions', 'not turned on here yet'],
    ['events', 'off', 'clicks', null],
    ['courses', 'on', 'conversions', null],
    ['courses', null, 'conversions', null],
  ])('%s with %s, goal %s -> %j', (programType, conversions, goal, note) => {
    const said = twitterEventClicksNote({ programType, conversions, seedPending: false, goal });
    if (note === null) expect(said).toBeNull();
    else expect(said).toContain(note);
  });
});

describe('twitterConfigGoal', () => {
  it.each<['clicks' | 'conversions', TwitterWebsiteConversionsState | null, string | null]>([
    ['conversions', 'on', 'WEBSITE_CONVERSIONS'],
    ['conversions', 'restricted', null],
    ['conversions', null, null],
    ['clicks', 'on', null],
  ])('%s with %s -> %j', (goal, conversions, expected) => {
    expect(twitterConfigGoal(goal, conversions)).toBe(expected);
  });
});

describe('twitterGoalRefusal', () => {
  it.each<[Record<string, unknown>, TwitterWebsiteConversionsDeployment, string | null, string | null]>([
    [{}, 'off', null, null],
    [{ goal: '  ' }, 'off', null, null],
    [{ goal: 'website_conversions' }, 'on', null, null],
    [{ goal: 'WEBSITE_CONVERSIONS' }, 'off', 'twitterConfig.goal', 'not enabled on this deployment'],
    [{ goal: 'WEBSITE_CONVERSIONS' }, 'no-tag', 'twitterConfig.goal', 'no X web event tag is configured'],
    [{ goal: 'APP_INSTALLS' }, 'on', 'twitterConfig.goal', 'must be WEBSITE_CONVERSIONS'],
    [{ goal: 1 }, 'on', 'twitterConfig.goal', 'must be WEBSITE_CONVERSIONS'],
    // The browser never names the tag, even alongside a valid goal on a deployment that can send it.
    [{ goal: 'WEBSITE_CONVERSIONS', primaryWebEventTag: 'o3bk1' }, 'on', 'twitterConfig.primaryWebEventTag', 'set by this deployment'],
    [{ primaryWebEventTag: '' }, 'on', 'twitterConfig.primaryWebEventTag', 'set by this deployment'],
  ])('%j on %s -> %s', (config, deployment, field, message) => {
    const refused = twitterGoalRefusal(config, deployment);
    if (field === null) expect(refused).toBeNull();
    else expect(refused).toMatchObject({ field, message: expect.stringContaining(message as string) });
  });
});

describe('twitterEventGoalSeedPendingFromDraft', () => {
  it.each([
    [{ twitterEventGoalSeedPending: true, twitterGoal: 'clicks' as const }, true],
    [{ twitterEventGoalSeedPending: false }, false],
    [{ twitterGoal: 'conversions' as const }, false],
    [{}, null],
  ])('%j -> %s', (draft, expected) => {
    expect(twitterEventGoalSeedPendingFromDraft(draft)).toBe(expected);
  });
});
