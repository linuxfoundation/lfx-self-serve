// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { describe, expect, it } from 'vitest';

import { REDDIT_SELECTABLE_OBJECTIVES } from '../constants/campaign.constants';
import type { RedditCreateRefusalInput } from '../interfaces/campaign.interface';
import {
  normaliseRedditGeoCodes,
  redditBriefBudgetSeed,
  redditBudgetPerDayLine,
  redditNextFlightDayChangeMs,
  redditBudgetFloorWarning,
  redditBudgetIsUsable,
  redditCallToActionIsUnavailable,
  redditCreateRefusal,
  redditObjectiveOptions,
  redditEffectiveGeoTargets,
  redditEffectiveKeywords,
  redditEffectiveSubreddits,
  redditEffectiveVideoGoal,
  redditObjectiveIsUnavailable,
  redditVideoGoalError,
  redditVideoPostError,
} from './campaign-reddit-form.utils';

describe('Reddit geo targets', () => {
  it.each([
    [
      [' us ', 'gb'],
      ['US', 'GB'],
    ],
    [['USA', 'U1', ''], []],
  ])('normalises %j to %j', (codes, expected) => {
    expect(normaliseRedditGeoCodes(codes)).toEqual(expected);
  });

  it.each([
    ['a usable recommendation', ['us'], 'GB', ['US']],
    ['an unusable recommendation, falling back to the country', ['USA'], 'gb', ['GB']],
    ['no recommendation', [], 'de', ['DE']],
    ['nothing usable at all', ['USA'], '', []],
  ])('targets %s', (_name, recommended, country, expected) => {
    expect(redditEffectiveGeoTargets(recommended, country)).toEqual(expected);
  });
});

describe('redditEffectiveSubreddits', () => {
  it('strips an optional r/ and drops blanks', () => {
    expect(redditEffectiveSubreddits(['r/k8s', ' /r/devops ', 'golang', 'R/Rust', '  '])).toEqual(['k8s', 'devops', 'golang', 'Rust']);
  });
});

describe('redditEffectiveKeywords', () => {
  it.each([
    [['kubernetes'], ['cloud'], ['kubernetes']],
    [[], ['cloud', 'native'], ['cloud', 'native']],
  ])('uses %j over the brief keywords %j', (own, brief, expected) => {
    expect(redditEffectiveKeywords(own, brief)).toEqual(expected);
  });
});

describe('redditBriefBudgetSeed', () => {
  const now = Date.parse('2027-01-01T08:00:00Z');
  const seed = (share: number | null, endDate = '2027-02-01') => redditBriefBudgetSeed({ share, startDate: '2027-01-01', endDate, nowMs: now });

  it.each<[string, number | null, string, number]>([
    ["Reddit's share of the brief total", 3000, '2027-02-01', 3000],
    ['a share below $5 a day, left for the floor warning to hold (#6993)', 20, '2027-02-01', 20],
    ['the default when the brief names no total', null, '2027-02-01', 500],
    ['$5 a day when the default is below it, on a long flight', null, '2027-06-01', 754],
    ['the default for unusable dates', null, 'not-a-date', 500],
    ['the most Reddit accepts', 5e9, '2027-02-01', 1e9],
  ])('seeds %s', (_label, share, endDate, expected) => {
    expect(seed(share, endDate)).toBe(expected);
  });

  it('never seeds a budget its own floor warning refuses', () => {
    const budget = seed(null, '2027-06-01');
    expect(redditBudgetFloorWarning(budget, 'lifetime', '2027-01-01', '2027-06-01', now)).toBeNull();
  });
});

describe('redditNextFlightDayChangeMs', () => {
  it.each([
    ['mid-day moves to the next midnight', '2026-11-30T23:33:10Z', '2026-12-01T00:00:00Z'],
    ['midnight itself moves a whole day on', '2026-12-01T00:00:00Z', '2026-12-02T00:00:00Z'],
  ])('%s', (_name, now, want) => {
    expect(redditNextFlightDayChangeMs(Date.parse(now))).toBe(Date.parse(want));
  });
});

describe('redditBudgetPerDayLine', () => {
  const now = Date.parse('2026-11-30T23:33:10Z');
  // Counted as campaign-service sends the flight: the start day through the day before the end date (#6993).
  it.each<[string, number, 'lifetime' | 'daily', string, string, string | null]>([
    ['a lifetime budget spread over the flight', 100, 'lifetime', '2026-12-01', '2026-12-31', 'About $3.33 a day over 30 days.'],
    ['a daily budget and its total', 10, 'daily', '2026-12-01', '2026-12-31', '$10 a day over 30 days, about $300 in total.'],
    ['one day', 20000, 'lifetime', '2026-12-01', '2026-12-02', 'About $20,000 a day over 1 day.'],
    ['under a day, no per-day rate', 100, 'lifetime', '2026-11-30', '2026-12-01', '$100 over 1 hour.'],
    ['no end date yet', 100, 'lifetime', '2026-12-01', '', null],
    ['no usable budget', 0, 'lifetime', '2026-12-01', '2026-12-31', null],
  ])('%s', (_name, budget, type, start, end, want) => {
    expect(redditBudgetPerDayLine(budget, type, start, end, now)).toBe(want);
  });
});

describe('redditBudgetFloorWarning', () => {
  // Prod, 1 Dec 2026 (cs#703): $150 over 30 Nov -> 30 Dec was accepted; $100 over 30 Nov -> 9 Sep (283 days) was refused. Rows below start 1 Dec, so that flight is 282 days.
  const now = Date.parse('2026-11-30T23:33:10Z');
  it.each<[string, number, 'lifetime' | 'daily', string, string, string | null]>([
    ['$5 a day is accepted', 150, 'lifetime', '2026-12-01', '2026-12-31', null],
    ['the refused prod create names the minimum', 100, 'lifetime', '2026-12-01', '2027-09-09', "over this 282-day flight that's $1410.00"],
    ['a start already past counts from now', 150, 'lifetime', '2026-11-30', '2026-12-30', null],
    ['one cent short', 149.99, 'lifetime', '2026-12-01', '2026-12-31', "over this 30-day flight that's $150.00"],
    ['daily at the minimum', 5, 'daily', '2026-12-01', '2027-09-09', null],
    ['daily under the minimum', 4.99, 'daily', '2026-12-01', '2027-09-09', 'Raise the daily budget to $5 or more'],
    ['no end date yet', 10, 'lifetime', '2026-12-01', '', null],
    ['end not after start', 10, 'lifetime', '2026-12-10', '2026-12-10', null],
    ['unusable budget', Number.NaN, 'lifetime', '2026-12-01', '2027-09-09', null],
  ])('%s', (_name, budget, type, start, end, want) => {
    const warning = redditBudgetFloorWarning(budget, type, start, end, now);
    if (want === null) expect(warning).toBeNull();
    else expect(warning).toContain(want);
  });

  // A start already past is nudged to now, so the flight can be fractional: the message names it as measured (#6604 review).
  it.each([
    ['under a day is named in hours', 1, '2026-12-02', "over this 6-hour flight that's $1.25"],
    ['a fractional flight keeps its tenths', 5, '2026-12-03', "over this 1.3-day flight that's $6.25"],
  ])('%s', (_name, budget, end, want) => {
    expect(redditBudgetFloorWarning(budget, 'lifetime', '2026-12-01', end, Date.parse('2026-12-01T18:00:00Z'))).toContain(want);
  });
});

describe('redditBudgetIsUsable', () => {
  it.each([
    [1, true],
    [1_000_000_000, true],
    [0.5, false],
    [0, false],
    [1_000_000_001, false],
    [Number.NaN, false],
    [Number.POSITIVE_INFINITY, false],
  ])('%s → %s', (budget, usable) => {
    expect(redditBudgetIsUsable(budget)).toBe(usable);
  });
});

describe('the Video Views goal and post', () => {
  it.each([
    ['VIDEO_VIEW_6S', 'VIDEO_VIEW_6S'],
    ['VIDEO_VIEW_99S', null],
    ['', null],
  ])('goal %j → %j', (goal, expected) => {
    expect(redditEffectiveVideoGoal(goal)).toBe(expected);
  });

  it.each([
    ['video_views', '', true],
    ['video_views', 'VIDEO_VIEW_15S', false],
    ['traffic', '', false],
  ] as const)('%s with goal %j errs: %s', (objective, goal, errs) => {
    expect(redditVideoGoalError(objective, goal) !== null).toBe(errs);
  });

  it.each([
    ['video_views', '', true],
    ['video_views', 'https://www.reddit.com/r/x/comments/1', false],
    ['awareness', '', false],
  ] as const)('%s with post %j errs: %s', (objective, postUrl, errs) => {
    expect(redditVideoPostError(objective, postUrl) !== null).toBe(errs);
  });

  it('takes a stored video post in place of the Post URL (#6108 row 8)', () => {
    expect(redditVideoPostError('video_views', '', true)).toBeNull();
  });
});

describe('stale objective and call to action', () => {
  it.each(REDDIT_SELECTABLE_OBJECTIVES)('offers %s', (objective) => {
    expect(redditObjectiveIsUnavailable(objective)).toBe(false);
  });

  it('flags an objective the picker no longer offers', () => {
    expect(redditObjectiveIsUnavailable('legacy' as never)).toBe(true);
  });

  // #7563: Lead Generation only on an explicit yes; otherwise today's four, unchanged.
  it.each([
    [true, [...REDDIT_SELECTABLE_OBJECTIVES, 'lead_generation']],
    [false, [...REDDIT_SELECTABLE_OBJECTIVES]],
    [null, [...REDDIT_SELECTABLE_OBJECTIVES]],
  ] as const)('offers lead generation only on a yes (%s)', (enabled, expected) => {
    expect(redditObjectiveOptions(enabled)).toEqual(expected);
  });

  it.each([
    [true, false],
    [false, true],
    [null, true],
  ] as const)('a restored lead generation with the flag %s is unavailable: %s', (enabled, unavailable) => {
    expect(redditObjectiveIsUnavailable('lead_generation', enabled)).toBe(unavailable);
  });

  it.each([
    ['', false],
    ['Learn More', false],
    ['RETIRED_LABEL', true],
  ])('call to action %j is unavailable: %s', (cta, unavailable) => {
    expect(redditCallToActionIsUnavailable(cta)).toBe(unavailable);
  });
});

describe('redditCreateRefusal', () => {
  const ok: RedditCreateRefusalInput = {
    budgetUsd: 50,
    geoTargetCount: 1,
    videoGoalError: null,
    videoPostError: null,
    videoAssetRefusal: null,
    conversionEventBlock: null,
    customAudiencesBlock: null,
    customAudiencesRefusal: null,
    targetingExclusionsBlock: null,
    targetingExclusionsRefusal: null,
    subCountryGeoRefusal: null,
    excludedSubCountryGeoRefusal: null,
    bidStrategyRefusal: null,
    deliveryRefusal: null,
    demographicsBlock: null,
    demographicsRefusal: null,
    postOptionsRefusal: null,
    eventTrackersRefusal: null,
    negativeKeywordsRefusal: null,
    adGroupBudgetsRefusal: null,
    spendCapRefusal: null,
    variantsRefusal: null,
    budgetFloorWarning: null,
    noAdWarning: null,
    creativeAvailable: true,
    imageSizeRefusal: null,
  };

  it.each([
    ['nothing wrong', {}, null],
    ['an unusable budget', { budgetUsd: 0 }, 'Reddit Ads: set a budget Reddit accepts.'],
    ['no geo', { geoTargetCount: 0 }, 'Reddit Ads: add a location, or a country code.'],
    ['an unavailable objective (#7563)', { objectiveUnavailable: true }, 'Reddit Ads: this objective is not available now. Choose another objective.'],
    ['an unavailable objective, after the geo', { geoTargetCount: 0, objectiveUnavailable: true }, 'Reddit Ads: add a location, or a country code.'],
    ['a goal error', { videoGoalError: 'x' }, 'Reddit Ads: fix the Video Views goal.'],
    [
      'a kept carousel, before the Video Views goal and post errors (#7481)',
      { videoGoalError: 'x', videoPostError: 'y', carouselRefusal: 'Carousel.' },
      'Reddit Ads: Carousel.',
    ],
    ['a post error', { videoPostError: 'x' }, 'Reddit Ads: Video Views needs a video post.'],
    ['a refused stored video post', { videoAssetRefusal: 'Add the thumbnail.' }, 'Reddit Ads: Add the thumbnail.'],
    ['a refused stored video post, after the post error', { videoPostError: 'x', videoAssetRefusal: 'Video.' }, 'Reddit Ads: Video Views needs a video post.'],
    ['a held conversion event', { conversionEventBlock: 'Use Purchase.' }, 'Reddit Ads: Use Purchase.'],
    ['held custom audiences', { customAudiencesBlock: 'Remove them.' }, 'Reddit Ads: Remove them.'],
    ['refused custom audiences', { customAudiencesRefusal: 'Entry 2 repeats.' }, 'Reddit Ads: Entry 2 repeats.'],
    ['held and refused custom audiences, the hold first', { customAudiencesBlock: 'Held.', customAudiencesRefusal: 'Refused.' }, 'Reddit Ads: Held.'],
    ['held exclusions', { targetingExclusionsBlock: 'Remove them.' }, 'Reddit Ads: Remove them.'],
    ['no placement left', { deliveryRefusal: 'Choose at least one placement.' }, 'Reddit Ads: Choose at least one placement.'],
    ['a refused variant, after delivery', { deliveryRefusal: 'Placement.', variantsRefusal: 'Variant 2 has no headline.' }, 'Reddit Ads: Placement.'],
    ['a refused variant', { variantsRefusal: 'Variant 2 has no headline.' }, 'Reddit Ads: Variant 2 has no headline.'],
    ['refused exclusions, after a held one', { targetingExclusionsBlock: 'Held.', targetingExclusionsRefusal: 'Refused.' }, 'Reddit Ads: Held.'],
    ['a budget and a geo error, budget first', { budgetUsd: 0, geoTargetCount: 0 }, 'Reddit Ads: set a budget Reddit accepts.'],
    ['refused locations', { subCountryGeoRefusal: 'Location 1 is blank.' }, 'Reddit Ads: Location 1 is blank.'],
    ['refused locations, after refused exclusions', { targetingExclusionsRefusal: 'Excluded.', subCountryGeoRefusal: 'Location.' }, 'Reddit Ads: Excluded.'],
    [
      'refused exclusions inside a country, after locations',
      { subCountryGeoRefusal: 'Location.', excludedSubCountryGeoRefusal: 'Excluded.' },
      'Reddit Ads: Location.',
    ],
    ['refused locations, before delivery', { subCountryGeoRefusal: 'Location.', deliveryRefusal: 'Placement.' }, 'Reddit Ads: Location.'],
    ['a held bid strategy, after locations and before delivery', { bidStrategyRefusal: 'Target.', deliveryRefusal: 'Placement.' }, 'Reddit Ads: Target.'],
    ['a refused schedule', { demographicsRefusal: 'Window 1 repeats an earlier window.' }, 'Reddit Ads: Window 1 repeats an earlier window.'],
    ['a refused schedule, after delivery', { deliveryRefusal: 'Placement.', demographicsRefusal: 'Window.' }, 'Reddit Ads: Placement.'],
    ['held demographics', { demographicsBlock: 'Remove the choices.' }, 'Reddit Ads: Remove the choices.'],
    ['held demographics, after delivery', { deliveryRefusal: 'Placement.', demographicsBlock: 'Held.' }, 'Reddit Ads: Placement.'],
    ['held and refused demographics, the hold first', { demographicsBlock: 'Held.', demographicsRefusal: 'Refused.' }, 'Reddit Ads: Held.'],
    ['a refused display URL, after the schedule', { demographicsRefusal: 'Window.', postOptionsRefusal: 'Display URL.' }, 'Reddit Ads: Window.'],
    [
      'a refused tracker, after the display URL and before variants',
      { postOptionsRefusal: 'Display URL.', eventTrackersRefusal: 'Tracker.' },
      'Reddit Ads: Display URL.',
    ],
    ['a refused tracker', { eventTrackersRefusal: 'Tracker 1.', variantsRefusal: 'Variant.' }, 'Reddit Ads: Tracker 1.'],
    ['refused negatives, after trackers', { eventTrackersRefusal: 'Tracker.', negativeKeywordsRefusal: 'Negative.' }, 'Reddit Ads: Tracker.'],
    ['refused negatives, before ad-group budgets', { negativeKeywordsRefusal: 'Negative.', adGroupBudgetsRefusal: 'Split.' }, 'Reddit Ads: Negative.'],
    ['refused ad-group budgets, before the spend cap', { adGroupBudgetsRefusal: 'Split.', spendCapRefusal: 'Cap.' }, 'Reddit Ads: Split.'],
    ['a refused spend cap, before variants', { spendCapRefusal: 'Cap.', variantsRefusal: 'Variant.' }, 'Reddit Ads: Cap.'],
    ['a refused display URL, before variants', { postOptionsRefusal: 'Display URL.', variantsRefusal: 'Variant.' }, 'Reddit Ads: Display URL.'],
    ['a refused schedule, before variants', { demographicsRefusal: 'Window.', variantsRefusal: 'Variant.' }, 'Reddit Ads: Window.'],
    ['a budget under $5 a day', { budgetFloorWarning: 'Floor.' }, 'Reddit Ads: Floor.'],
    ['a budget under $5 a day, before the geo', { budgetFloorWarning: 'Floor.', geoTargetCount: 0 }, 'Reddit Ads: Floor.'],
    ['no ad', { noAdWarning: 'No post.' }, 'Reddit Ads: add a post or an image, or the campaign has no ad.'],
    ['no ad, with no image control offered', { noAdWarning: 'No post.', creativeAvailable: false }, 'Reddit Ads: add a post, or the campaign has no ad.'],
    ['no ad, after the Video Views post error', { videoPostError: 'x', noAdWarning: 'No post.' }, 'Reddit Ads: Video Views needs a video post.'],
    ['an image Reddit ads do not work in', { imageSizeRefusal: 'Vertical.' }, 'Reddit Ads: Vertical.'],
    [
      'an image size, after no ad',
      { noAdWarning: 'No post.', imageSizeRefusal: 'Vertical.' },
      'Reddit Ads: add a post or an image, or the campaign has no ad.',
    ],
  ])('%s', (_name, over, expected) => {
    expect(redditCreateRefusal({ ...ok, ...over })).toBe(expected);
  });

  // X1 (#6993): the create's reason names the amount, as the warning does.
  it('holds Create on $100 over 30 days with the $150 named', () => {
    const budgetFloorWarning = redditBudgetFloorWarning(100, 'lifetime', '2026-12-01', '2026-12-31', Date.parse('2026-11-30T23:33:10Z'));
    expect(redditCreateRefusal({ ...ok, budgetFloorWarning })).toContain("over this 30-day flight that's $150.00");
  });
});
