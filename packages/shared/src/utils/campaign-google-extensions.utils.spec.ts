// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { describe, expect, it } from 'vitest';

import { GOOGLE_BRIEF_CALLOUT_COUNT } from '../constants/campaign.constants';
import { isOffGoalSitelinkUrl, shapeGoogleCallouts } from './campaign-google-extensions.utils';

describe('isOffGoalSitelinkUrl (B7)', () => {
  it.each([
    ['https://events.example/kubecon/sponsor/', true],
    ['https://events.example/kubecon/sponsors', true],
    ['https://events.example/kubecon/sponsorship-opportunities/', true],
    ['https://events.example/kubecon/sponsorships/', true],
    ['https://events.example/kubecon/call_for_papers/', true],
    ['https://events.example/kubecon/program/cfp/', true],
    ['https://events.example/kubecon/call-for-proposals/', true],
    ['https://events.example/kubecon/submit-a-talk', true],
    ['https://events.example/kubecon/volunteer/', true],
    ['https://events.example/kubecon/program/schedule/', false],
    ['https://events.example/kubecon/attend/venue-travel/', false],
    ['https://events.example/kubecon/program/keynote-speakers/', false],
    ['https://events.example/kubecon/?ref=sponsor', false],
    ['https://events.example/kubecon/sponsor%ZZ', true],
    ['https://events.example/kubecon/sponsoring/', true],
    ['https://events.example/kubecon/program/talk-submission/', true],
    ['https://events.example/kubecon/program/talk_submissions/', true],
    ['https://events.example/kubecon/#sponsor', true],
    ['https://events.example/kubecon/#cfp', true],
    ['https://events.example/kubecon/#schedule', false],
    ['https://events.example/kubecon/attend/sponsor-hosted-co-located-events/', false],
    ['not a url', false],
  ])('%s → %s', (url, expected) => {
    expect(isOffGoalSitelinkUrl(url)).toBe(expected);
  });
});

describe('shapeGoogleCallouts (C3)', () => {
  const candidates = [
    'Free Workshops',
    'Hands-On Labs',
    'Expert-Led Talks',
    'Network With Peers',
    'Keynotes Daily',
    'Meet Maintainers',
    'Career Fair',
    'Recorded Sessions',
  ];

  it(`keeps up to ${GOOGLE_BRIEF_CALLOUT_COUNT} of the candidates`, () => {
    expect(shapeGoogleCallouts(candidates)).toEqual(candidates.slice(0, GOOGLE_BRIEF_CALLOUT_COUNT));
  });

  it('fills the list past over-long, blank and repeated candidates', () => {
    const raw = ['Free Workshops', 'A callout far longer than twenty-five runes', '  ', 'free workshops', 42, ...candidates.slice(1)];
    expect(shapeGoogleCallouts({ callouts: raw })).toEqual(candidates.slice(0, GOOGLE_BRIEF_CALLOUT_COUNT));
  });

  it('honours a larger cap and returns nothing for a non-list', () => {
    expect(shapeGoogleCallouts(candidates, 20)).toHaveLength(candidates.length);
    expect(shapeGoogleCallouts('Free Workshops')).toEqual([]);
  });
});
