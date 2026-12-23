// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { describe, expect, it } from 'vitest';

import { GOOGLE_EVENT_REGISTRATION_CALLS_TO_ACTION, GOOGLE_SHARED_CALLS_TO_ACTION } from '../constants/campaign.constants';

import {
  googleBriefCallToActionChoices,
  googleCopyEventYears,
  googleCopyRuleBreaks,
  googleEventCallToAction,
  holdGoogleLinesToCopyRules,
  repairGoogleCopyPunctuation,
} from './campaign-google-copy-rules.utils';

const KUBECON_EU = { name: 'KubeCon + CloudNativeCon Europe 2027', dates: 'March 15-18, 2027', city: 'Barcelona', countryCode: 'ES' };
const OSS_JAPAN = { name: 'Open Source Summit Japan', dates: 'December 8-9, 2026', city: 'Tokyo', countryCode: 'JP' };
const OSS_NA = { name: 'Open Source Summit North America 2027', dates: 'June 22-24, 2027', city: 'Denver', countryCode: 'US' };

describe('googleCopyRuleBreaks (#6995)', () => {
  it.each([
    ['Register Early and Save', 'urgency'],
    ['Early Bird Ends July 28', 'urgency'],
    ['Save $200 on Your Pass', 'urgency'],
    ['20% Off All Passes', 'urgency'],
    ['Prices Go Up Soon', 'urgency'],
    ['Last Chance to Register', 'urgency'],
    ['Seats Limited, Register Now', 'urgency'],
    ['Book before it fills up.', 'urgency'],
    ['Diversity scholarships are available.', 'scholarship'],
    ['Apply for financial aid today.', 'scholarship'],
    ['Join Us at Open Source Summit', 'other-event'],
    ['Two Days in Amsterdam', 'other-event'],
    ['Meet the Community in Berlin', 'other-event'],
    ['KubeCon Europe 2026', 'other-year'],
    ['Back Again After 2025', 'other-year'],
    ['March 15–18,2026 in Barcelona', 'other-year'],
    ['2026年のKubeCon', 'other-year'],
    ['Join 2026 Edition', 'other-year'],
    ['Join 2026 KubeCon', 'other-year'],
    ["Join 2026's KubeCon", 'other-year'],
    ['Meet 2026 Speakers', 'other-year'],
    ['With 2026 Keynotes', 'other-year'],
    ['KubeCon 2016 Speakers', 'other-year'],
    ['Join 2015 Attendees Again', 'other-year'],
    ['KubeCon — Register Now', 'punctuation'],
    ['KubeCon | Register Now', 'punctuation'],
    ['Presented by the Linux Foundation', 'parent-org'],
  ])('flags "%s" as %s for KubeCon Europe 2027', (line, rule) => {
    expect(googleCopyRuleBreaks(line, KUBECON_EU).map((found) => found.rule)).toContain(rule);
  });

  it.each([
    'KubeCon + CloudNativeCon Europe',
    'Register for KubeCon 2027',
    'March 15–18, 2027 in Barcelona',
    'Presented by the Cloud Native Computing Foundation.',
    'Keynotes, Labs and Deep Dives',
    'Learn from the maintainers of the projects you run in production every day.',
    'Grants for contributors',
    'Join 2000+ Cloud Native Engineers',
    'Join 2000 engineers.',
    'Join 2000 Cloud Native Engineers',
    'Over 2025 attendees',
    '2000人が参加',
    '2000以上のセッション',
  ])('passes clean KubeCon Europe 2027 copy: "%s"', (line) => {
    expect(googleCopyRuleBreaks(line, KUBECON_EU)).toEqual([]);
  });

  it('passes the event city, and the Linux Foundation where it presents the event', () => {
    expect(googleCopyRuleBreaks('Two Days in Tokyo', OSS_JAPAN)).toEqual([]);
    expect(googleCopyRuleBreaks('Presented by the Linux Foundation', OSS_NA)).toEqual([]);
  });

  it('passes the Linux Foundation for an event it presents that features a project event (#7079)', () => {
    const openNexus = { name: 'Open Nexus India Featuring: AGNTSummit + KubeCon + CloudNativeCon + Open Source Summit', dates: 'September 9-10, 2027' };
    expect(googleCopyRuleBreaks('Linux Foundation', openNexus)).toEqual([]);
    expect(googleCopyRuleBreaks('Linux Foundation', KUBECON_EU)).toEqual([{ rule: 'parent-org', match: 'Linux Foundation' }]);
  });

  it('judges no city when the event city is unknown, and no year when the event has none', () => {
    const noCity = { ...KUBECON_EU, city: '' };
    expect(googleCopyRuleBreaks('Meet Us in Barcelona', noCity)).toEqual([]);
    expect(googleCopyRuleBreaks('Since 2015', { name: 'KubeCon Europe', dates: 'March 15-18' })).toEqual([]);
  });

  it('runs the wording checks without any event facts', () => {
    expect(googleCopyRuleBreaks('Last Chance: Register Now', {})).toEqual([{ rule: 'urgency', match: 'Last Chance' }]);
  });
});

describe('googleCopyEventYears', () => {
  it('reads every year from the name and the dates, once each', () => {
    expect(googleCopyEventYears(KUBECON_EU)).toEqual(['2027']);
    expect(googleCopyEventYears({ name: 'KubeCon Japan', dates: '2026年8月25日' })).toEqual(['2026']);
    expect(googleCopyEventYears({ name: 'KubeCon Japan', dates: '' })).toEqual([]);
  });

  it('owns both years of an edition that runs over New Year', () => {
    const overNewYear = { name: 'Open Source Summit India', dates: 'December 30, 2026 – January 2, 2027', city: 'Mumbai' };
    expect(googleCopyEventYears(overNewYear)).toEqual(['2026', '2027']);
    expect(googleCopyRuleBreaks('Starts December 30, 2026', overNewYear)).toEqual([]);
  });
});

describe('repairGoogleCopyPunctuation', () => {
  it('turns em dashes, bars and pipes into commas, keeps an en dash and normalizes to NFC', () => {
    expect(repairGoogleCopyPunctuation('KubeCon — Register Now')).toBe('KubeCon, Register Now');
    expect(repairGoogleCopyPunctuation('| KubeCon | Barcelona |')).toBe('KubeCon, Barcelona');
    expect(repairGoogleCopyPunctuation('March 15–18')).toBe('March 15–18');
    expect(repairGoogleCopyPunctuation('München')).toBe('München');
  });
});

describe('holdGoogleLinesToCopyRules', () => {
  it('repairs punctuation, drops lines that break a rule however few remain, and passes non-strings on', () => {
    expect(holdGoogleLinesToCopyRules(['KubeCon — Barcelona', 'Early Bird Ends Soon', 'KubeCon Europe 2026', 7], KUBECON_EU)).toEqual([
      'KubeCon, Barcelona',
      7,
    ]);
  });
});

describe('googleEventCallToAction (#7079)', () => {
  it.each([
    ['Sign Up', 'Sign Up'],
    ['Book Now', 'Book Now'],
    ['Learn More', 'Sign Up'],
    ['Register', 'Sign Up'],
    ['', 'Sign Up'],
    [undefined, 'Sign Up'],
  ])('%s → %s', (value, expected) => {
    expect(googleEventCallToAction(value)).toBe(expected);
  });

  it('offers only buttons both the Display and the Demand Gen image ad accept', () => {
    const shared = GOOGLE_SHARED_CALLS_TO_ACTION.map((option) => option.value);
    expect(GOOGLE_EVENT_REGISTRATION_CALLS_TO_ACTION.every((option) => shared.includes(option))).toBe(true);
  });
});

describe('googleBriefCallToActionChoices (#7378)', () => {
  it.each([
    ['an event brief keeps a listed value', 'Book Now', true, 'Book Now', false, true],
    ['a listed value is matched without regard to case or space', '  sign up ', true, 'Sign Up', false, true],
    ['an empty value selects None', '', true, '', false, true],
    ['a missing value selects None', undefined, false, '', false, true],
    ['a value no ad takes stays selected, flagged as dropped', 'Register Now', true, 'Register Now', true, false],
    ['a shared-list value is off the event list but still used', 'Learn More', true, 'Learn More', true, true],
    ['a shared-list value is on the list for a course', 'learn more', false, 'Learn More', false, true],
    ['a Display-only value is off the shared list but still used', 'Install', false, 'Install', true, true],
    ['a video-only value is still used on the Demand Gen video ad', 'Watch Now', true, 'Watch Now', true, true],
    ['the video spelling of a listed value is still used', 'LEARN_MORE', false, 'LEARN_MORE', true, true],
  ])('%s', (_label, value, eventBrief, selected, unlisted, acceptedByGoogle) => {
    const choices = googleBriefCallToActionChoices(value, eventBrief);
    expect(choices.selected).toBe(selected);
    expect(choices.unlisted).toBe(unlisted);
    expect(choices.acceptedByGoogle).toBe(acceptedByGoogle);
    expect(choices.options.some((option) => option.value === selected)).toBe(true);
  });

  it('offers None, the flagged saved value, then the list', () => {
    expect(googleBriefCallToActionChoices('Register Now', true).options).toEqual([
      { value: '', label: 'None (Google chooses)' },
      { value: 'Register Now', label: 'Register Now (not on the list)' },
      ...GOOGLE_EVENT_REGISTRATION_CALLS_TO_ACTION.map((option) => ({ value: option, label: option })),
    ]);
    expect(
      googleBriefCallToActionChoices('', false)
        .options.slice(1)
        .map((option) => option.value)
    ).toEqual(GOOGLE_SHARED_CALLS_TO_ACTION.map((option) => option.value));
  });
});
