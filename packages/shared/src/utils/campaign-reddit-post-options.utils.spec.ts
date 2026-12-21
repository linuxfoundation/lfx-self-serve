// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { describe, expect, it } from 'vitest';

import { DEFAULT_REDDIT_POST_OPTIONS } from '../constants/campaign.constants';
import type {
  RedditPostOptionsCapabilities,
  RedditPostOptionsContext,
  RedditPostOptionsDraft,
  RedditPostOptionsOffered,
} from '../interfaces/campaign.interface';
import {
  redditDisplayUrlOnDestinationDomain,
  redditDisplayUrlShapeRefusal,
  redditPostOptionsDraftRefusal,
  redditPostOptionsField,
  redditPostOptionsFromDraft,
  redditPostOptionsHeld,
  redditPostOptionsOffered,
  redditPostOptionsRefusal,
} from './campaign-reddit-post-options.utils';

const ALL_ON = { allowComments: true, displayUrl: true, attributionWindow: true, trafficGoal: true };
const ALL_OFF = { allowComments: false, displayUrl: false, attributionWindow: false, trafficGoal: false };
const CAN: RedditPostOptionsCapabilities = { allowComments: true, displayUrl: true, attributionWindow: true, trafficGoal: true };
const TRAFFIC: RedditPostOptionsContext = { postUrl: '', objective: 'traffic' };
const AUTHORED: RedditPostOptionsContext = { postUrl: '', objective: 'conversions' };
const draft = (change: Partial<RedditPostOptionsDraft> = {}): RedditPostOptionsDraft => ({ ...DEFAULT_REDDIT_POST_OPTIONS, ...change });

describe('redditPostOptionsRefusal', () => {
  it.each<[string, unknown, typeof ALL_ON, string | null]>([
    ['absent fields, whatever the flags', { objective: 'traffic' }, ALL_OFF, null],
    ['a config that is not an object', 'nope', ALL_OFF, null],
    ['allowComments null, read as absent', { allowComments: null }, ALL_OFF, null],
    ['allowComments true, on', { allowComments: true }, ALL_ON, null],
    ['allowComments false while off', { allowComments: false }, ALL_OFF, 'redditConfig.allowComments'],
    ['allowComments as text', { allowComments: 'yes' }, ALL_ON, 'redditConfig.allowComments'],
    ['allowComments beside a postUrl', { allowComments: true, postUrl: 'https://redd.it/x' }, ALL_ON, 'redditConfig.allowComments'],
    ['allowComments beside a blank postUrl', { allowComments: true, postUrl: '  ' }, ALL_ON, null],
    ['allowComments beside a case-variant postUrl', { allowComments: true, PostUrl: 'https://redd.it/x' }, ALL_ON, 'redditConfig.allowComments'],
    ['a case variant of allowComments', { AllowComments: true }, ALL_ON, 'redditConfig.allowComments'],
    ['a display URL, on', { displayUrl: 'https://events.example.org' }, ALL_ON, null],
    ['a display URL while off', { displayUrl: 'https://events.example.org' }, ALL_OFF, 'redditConfig.displayUrl'],
    ['a null display URL', { displayUrl: null }, ALL_ON, 'redditConfig.displayUrl'],
    ['a blank display URL', { displayUrl: ' ' }, ALL_ON, 'redditConfig.displayUrl'],
    ['a relative display URL', { displayUrl: 'events.example.org' }, ALL_ON, 'redditConfig.displayUrl'],
    ['a display URL with credentials', { displayUrl: 'https://u:p@events.example.org' }, ALL_ON, 'redditConfig.displayUrl'],
    ['an ftp display URL', { displayUrl: 'ftp://events.example.org' }, ALL_ON, 'redditConfig.displayUrl'],
    ['a display URL with no //', { displayUrl: 'http:events.example.org' }, ALL_ON, 'redditConfig.displayUrl'],
    ['a display URL beside a postUrl', { displayUrl: 'https://events.example.org', postUrl: 'https://redd.it/x' }, ALL_ON, 'redditConfig.displayUrl'],
    ['a case variant of displayUrl', { displayURL: 'https://events.example.org' }, ALL_ON, 'redditConfig.displayUrl'],
    ['a window, any case, on conversions', { attributionWindow: ' seven_day_clicks ', objective: 'conversions' }, ALL_ON, null],
    ['a window with no objective (conversions)', { attributionWindow: 'SEVEN_DAY_CLICKS' }, ALL_ON, null],
    ['a window while off', { attributionWindow: 'SEVEN_DAY_CLICKS' }, ALL_OFF, 'redditConfig.attributionWindow'],
    ['an unknown window', { attributionWindow: 'ONE_DAY_CLICKS' }, ALL_ON, 'redditConfig.attributionWindow'],
    ['a null window', { attributionWindow: null }, ALL_ON, 'redditConfig.attributionWindow'],
    ['a window on traffic', { attributionWindow: 'SEVEN_DAY_CLICKS', objective: 'traffic' }, ALL_ON, 'redditConfig.attributionWindow'],
    ['a window with a case variant of objective', { attributionWindow: 'SEVEN_DAY_CLICKS', Objective: 'traffic' }, ALL_ON, 'redditConfig.attributionWindow'],
    ['a traffic goal, any case, on traffic', { trafficGoal: ' landing_page_visit ', objective: 'traffic' }, ALL_ON, null],
    ['CLICKS while off', { trafficGoal: 'CLICKS', objective: 'traffic' }, ALL_OFF, 'redditConfig.trafficGoal'],
    ['a traffic goal with no objective (conversions)', { trafficGoal: 'CLICKS' }, ALL_ON, 'redditConfig.trafficGoal'],
    ['a traffic goal on awareness', { trafficGoal: 'CLICKS', objective: 'awareness' }, ALL_ON, 'redditConfig.trafficGoal'],
    ['an unknown traffic goal', { trafficGoal: 'CONVERSIONS', objective: 'traffic' }, ALL_ON, 'redditConfig.trafficGoal'],
    ['a null traffic goal', { trafficGoal: null, objective: 'traffic' }, ALL_ON, 'redditConfig.trafficGoal'],
    ['a blank traffic goal', { trafficGoal: ' ', objective: 'traffic' }, ALL_ON, 'redditConfig.trafficGoal'],
    ['a case variant of trafficGoal', { TrafficGoal: 'CLICKS', objective: 'traffic' }, ALL_ON, 'redditConfig.trafficGoal'],
    ['a traffic goal with a case variant of objective', { trafficGoal: 'CLICKS', Objective: 'traffic' }, ALL_ON, 'redditConfig.trafficGoal'],
    ['comments refused before the display URL', { allowComments: 'x', displayUrl: '' }, ALL_ON, 'redditConfig.allowComments'],
  ])('%s', (_name, raw, can, field) => {
    expect(redditPostOptionsRefusal(raw, can)?.field ?? null).toBe(field);
  });

  it('never echoes a caller value', () => {
    expect(redditPostOptionsRefusal({ displayUrl: 'https://secret:pw@events.example.org' }, ALL_ON)?.message).not.toContain('secret');
  });
});

describe('redditDisplayUrlShapeRefusal and redditDisplayUrlOnDestinationDomain', () => {
  it.each<[string, string, boolean]>([
    ['https', 'https://events.example.org/kubecon', true],
    ['http, trimmed', '  http://events.example.org ', true],
    ['no scheme', 'events.example.org', false],
    ['scheme without //', 'http:events.example.org', false],
    ['backslashes after the scheme', 'https:\\\\events.example.org', false],
    ['empty authority', 'https:///events.example.org', false],
    ['empty user info', 'https://@events.example.org', false],
    ['bad escape in the path', 'https://events.example.org/%ZZ', false],
    ['bad escape in the fragment', 'https://events.example.org/#%G1', false],
    ['a percent sign in the query', 'https://events.example.org/?q=100%', true],
    ['a good escape in the path', 'https://events.example.org/a%20b', true],
    ['a port', 'https://events.example.org:8443/x', true],
    ['over 2048 characters', `https://events.example.org/${'a'.repeat(2048)}`, false],
  ])('shape: %s', (_name, value, ok) => {
    expect(redditDisplayUrlShapeRefusal(value) === null).toBe(ok);
  });

  it('names the user name or password when the display URL carries them', () => {
    expect(redditDisplayUrlShapeRefusal('https://user:secret@events.example.org')).toBe('The display URL must not contain a user name or password.');
  });

  it.each<[string, string, string, boolean]>([
    ['same host', 'https://events.example.org', 'https://events.example.org/register', true],
    ['www. and case aside', 'https://WWW.Events.example.org', 'https://events.example.org', true],
    ['another host', 'https://example.org', 'https://events.example.org', false],
    ['no readable destination', 'https://example.org', '', true],
    ['unicode against punycode', 'https://bücher.example', 'https://xn--bcher-kva.example/register', false],
    ['unicode against the same unicode', 'https://www.bücher.example', 'https://bücher.example/register', true],
    ['a port and user info aside', 'https://events.example.org:8443', 'https://u@events.example.org/register', true],
  ])('domain: %s', (_name, display, destination, ok) => {
    expect(redditDisplayUrlOnDestinationDomain(display, destination)).toBe(ok);
  });
});

describe('the Implement tab rules', () => {
  it.each<[string, RedditPostOptionsCapabilities, RedditPostOptionsContext, RedditPostOptionsOffered]>([
    ['all on, an authored conversions post', CAN, AUTHORED, { ...ALL_ON, trafficGoal: false }],
    ['unanswered', { allowComments: null, displayUrl: null, attributionWindow: null, trafficGoal: null }, TRAFFIC, ALL_OFF],
    [
      'an existing post',
      CAN,
      { ...AUTHORED, postUrl: 'https://redd.it/x' },
      { allowComments: false, displayUrl: false, attributionWindow: true, trafficGoal: false },
    ],
    ['traffic', CAN, TRAFFIC, { allowComments: true, displayUrl: true, attributionWindow: false, trafficGoal: true }],
    ['traffic, the goal off', { ...CAN, trafficGoal: false }, TRAFFIC, { allowComments: true, displayUrl: true, attributionWindow: false, trafficGoal: false }],
  ])('offers: %s', (_name, can, context, offered) => {
    expect(redditPostOptionsOffered(can, context)).toEqual(offered);
  });

  it.each<[string, RedditPostOptionsDraft, RedditPostOptionsCapabilities, RedditPostOptionsContext, object]>([
    ['the defaults send nothing', draft(), CAN, AUTHORED, {}],
    [
      'every change, trimmed',
      draft({ allowComments: true, displayUrl: ' https://events.example.org ', attributionWindow: 'SEVEN_DAY_CLICKS' }),
      CAN,
      AUTHORED,
      { allowComments: true, displayUrl: 'https://events.example.org', attributionWindow: 'SEVEN_DAY_CLICKS' },
    ],
    [
      'nothing unconfirmed',
      draft({ allowComments: true, displayUrl: 'https://events.example.org' }),
      { ...CAN, allowComments: null, displayUrl: false },
      AUTHORED,
      {},
    ],
    ['nothing for the post beside a postUrl', draft({ allowComments: true }), CAN, { ...AUTHORED, postUrl: 'https://redd.it/x' }, {}],
    // #7560: only a picked goal other than CLICKS, only with the flag on, only on traffic.
    ['landing-page visits on traffic', draft({ trafficGoal: 'LANDING_PAGE_VISIT' }), CAN, TRAFFIC, { trafficGoal: 'LANDING_PAGE_VISIT' }],
    ['CLICKS, the default, on traffic', draft({ trafficGoal: 'CLICKS' }), CAN, TRAFFIC, {}],
    ['landing-page visits with the flag off', draft({ trafficGoal: 'LANDING_PAGE_VISIT' }), { ...CAN, trafficGoal: false }, TRAFFIC, {}],
    ['landing-page visits on conversions', draft({ trafficGoal: 'LANDING_PAGE_VISIT' }), CAN, AUTHORED, {}],
  ])('sends: %s', (_name, value, can, context, field) => {
    expect(redditPostOptionsField(value, can, context)).toEqual(field);
  });

  it.each<[string, string, boolean, boolean]>([
    ['on the registration domain', 'https://events.example.org', true, false],
    ['off it', 'https://other.example.org', true, true],
    ['a bad shape', 'events.example.org', true, true],
    ['not sent, so not checked', 'https://other.example.org', false, false],
  ])('holds Create: %s', (_name, displayUrl, enabled, held) => {
    const refusal = redditPostOptionsDraftRefusal(
      draft({ displayUrl }),
      { ...CAN, displayUrl: enabled },
      { ...AUTHORED, registrationUrl: 'https://events.example.org/kubecon' }
    );
    expect(refusal !== null).toBe(held);
  });

  it('round-trips the draft, carried only once changed', () => {
    expect(redditPostOptionsHeld(draft())).toBe(false);
    expect(redditPostOptionsHeld(draft({ allowComments: true }))).toBe(true);
    expect(redditPostOptionsHeld(draft({ trafficGoal: 'LANDING_PAGE_VISIT' }))).toBe(true);
    expect(redditPostOptionsFromDraft({ allowComments: true, displayUrl: 7, attributionWindow: 'NOPE', trafficGoal: 'NOPE' })).toEqual(
      draft({ allowComments: true })
    );
    // A draft saved before the traffic goal existed restores it at its default; a saved goal restores as saved.
    expect(redditPostOptionsFromDraft({ allowComments: true })).toEqual(draft({ allowComments: true }));
    expect(redditPostOptionsFromDraft({ trafficGoal: 'LANDING_PAGE_VISIT' })).toEqual(draft({ trafficGoal: 'LANDING_PAGE_VISIT' }));
    expect(redditPostOptionsFromDraft(undefined)).toBeUndefined();
  });
});
