// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { describe, expect, it } from 'vitest';

import { CampaignSitelink } from '../interfaces/campaign.interface';
import { describedGoogleSitelinks, googleSitelinkDescriptionPrompt } from './campaign-google-sitelink-descriptions.utils';

const EVENT = { name: 'KubeCon EU 2026', city: 'Amsterdam', dates: 'March 23-26, 2026' };
const LINKS: CampaignSitelink[] = [
  { text: 'Schedule', finalUrl: 'https://events.example.com/kubecon-eu/program/schedule/' },
  { text: 'Visa Letters', finalUrl: 'https://events.example.com/kubecon-eu/attend/visa-request/' },
];

describe('googleSitelinkDescriptionPrompt (#7093)', () => {
  it('numbers each sitelink with its label and page path, after the event facts', () => {
    const { system, user } = googleSitelinkDescriptionPrompt(LINKS, EVENT);

    expect(system).toContain('sitelinks for an event.');
    expect(system).toContain('at most 35 characters');
    expect(system).toContain('You have not read the pages');
    expect(user).toContain('Event: "KubeCon EU 2026"');
    expect(user).toContain('City: "Amsterdam"');
    expect(user).toContain('1. "Schedule" (page "/kubecon-eu/program/schedule/")');
    expect(user).toContain('2. "Visa Letters" (page "/kubecon-eu/attend/visa-request/")');
  });

  it('says course, not event, for an education brief', () => {
    const { system, user } = googleSitelinkDescriptionPrompt(
      [{ text: 'Course Outline', finalUrl: 'https://training.example.com/course/outline' }],
      { name: 'Kubernetes Fundamentals' },
      'education'
    );

    expect(system).toContain('sitelinks for a course');
    expect(system).not.toContain('for an event');
    expect(user).toContain('Course: "Kubernetes Fundamentals"');
  });

  it('leaves out a fact the event does not have, and a path that does not parse', () => {
    const { user } = googleSitelinkDescriptionPrompt([{ text: 'Schedule', finalUrl: 'not a url' }], { name: 'KubeCon EU 2026' });

    expect(user).not.toContain('City:');
    expect(user).toContain('1. "Schedule" (page "")');
  });
});

describe('describedGoogleSitelinks (#7093)', () => {
  it('adds each accepted pair, trimmed and with its punctuation repaired', () => {
    const described = describedGoogleSitelinks(
      LINKS,
      [
        ['  Every talk and workshop by day ', 'Plan your days in Amsterdam'],
        ['Request an invitation letter', 'Help with your travel — plan early'],
      ],
      EVENT
    );

    expect(described).toEqual([
      { ...LINKS[0], description1: 'Every talk and workshop by day', description2: 'Plan your days in Amsterdam' },
      { ...LINKS[1], description1: 'Request an invitation letter', description2: 'Help with your travel, plan early' },
    ]);
  });

  it.each([
    ['a line over 35', ['Every single talk, workshop and keynote session', 'Plan your days']],
    ['one line only', ['Every talk and workshop by day']],
    ['a line that is not a string', ['Every talk and workshop by day', 42]],
    ['an empty line', ['Every talk and workshop by day', '  ']],
    ['two lines alike in another case', ['Every talk by day', 'every talk by day']],
    ['a line repeating the label', ['Schedule', 'Every talk and workshop by day']],
    ['a line naming another year', ['See the 2025 program', 'Every talk and workshop by day']],
  ])('keeps a sitelink without descriptions for %s', (_case, pair) => {
    const described = describedGoogleSitelinks([LINKS[0]], [pair], EVENT);

    expect(described).toEqual([LINKS[0]]);
  });

  it('counts a full-width character as two toward 35', () => {
    const wide = '日'.repeat(18);
    const described = describedGoogleSitelinks([LINKS[0]], [[wide, '日程を確認']], EVENT);

    expect(described[0].description1).toBeUndefined();
  });

  it('adds nothing when the answer is not one entry per sitelink', () => {
    expect(describedGoogleSitelinks(LINKS, [['Every talk and workshop by day', 'Plan your days']], EVENT)).toEqual(LINKS);
    expect(describedGoogleSitelinks(LINKS, { pairs: [] }, EVENT)).toEqual(LINKS);
  });

  it('keeps descriptions a sitelink already has, and returns copies', () => {
    const own: CampaignSitelink = { ...LINKS[0], description1: 'Own line one', description2: 'Own line two' };
    const described = describedGoogleSitelinks([own], [['Every talk by day', 'Plan your days']], EVENT);

    expect(described).toEqual([own]);
    expect(described[0]).not.toBe(own);
  });
});
