// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { describe, expect, it } from 'vitest';

import { CampaignUpcomingEvent } from '../interfaces/campaign.interface';
import {
  campaignEventPageKey,
  campaignUpcomingEventDates,
  campaignUpcomingEventLabel,
  campaignUpcomingEventPlace,
  findCampaignUpcomingEvent,
} from './campaign-upcoming-events.utils';

const summit: CampaignUpcomingEvent = {
  id: '31',
  name: 'Synthetic Summit Japan',
  url: 'https://events.example.org/synthetic-summit-japan/',
  startDate: '2026-12-07',
  endDate: '2026-12-09',
  city: 'Tokyo',
  country: 'Japan',
  virtual: false,
};

describe('campaignUpcomingEventDates', () => {
  it.each([
    ['2026-12-07', '2026-12-09', 'Dec 7–9, 2026'],
    ['2026-12-10', '2026-12-10', 'Dec 10, 2026'],
    ['2026-12-10', undefined, 'Dec 10, 2026'],
    ['2026-11-30', '2026-12-02', 'Nov 30 – Dec 2, 2026'],
    ['2026-12-30', '2027-01-02', 'Dec 30, 2026 – Jan 2, 2027'],
  ])('renders %s to %s as %s', (startDate, endDate, expected) => {
    expect(campaignUpcomingEventDates({ startDate, endDate })).toBe(expected);
  });

  it('is empty without a usable start date', () => {
    expect(campaignUpcomingEventDates({})).toBe('');
    expect(campaignUpcomingEventDates({ startDate: '2026/12/07' })).toBe('');
    expect(campaignUpcomingEventDates({ startDate: '2026-13-07' })).toBe('');
  });

  it('falls back to the start day when the end date is malformed', () => {
    expect(campaignUpcomingEventDates({ startDate: '2026-12-07', endDate: 'soon' })).toBe('Dec 7, 2026');
  });
});

describe('campaignUpcomingEventPlace', () => {
  it('joins the city and country, and uses either alone', () => {
    expect(campaignUpcomingEventPlace(summit)).toBe('Tokyo, Japan');
    expect(campaignUpcomingEventPlace({ country: 'Japan', virtual: false })).toBe('Japan');
    expect(campaignUpcomingEventPlace({ city: 'Tokyo', virtual: false })).toBe('Tokyo');
  });

  it('says Virtual only when there is no place', () => {
    expect(campaignUpcomingEventPlace({ virtual: true })).toBe('Virtual');
    expect(campaignUpcomingEventPlace({ city: 'Tokyo', virtual: true })).toBe('Tokyo');
    expect(campaignUpcomingEventPlace({ virtual: false })).toBe('');
  });
});

describe('campaignUpcomingEventLabel', () => {
  it('reads name, dates and place', () => {
    expect(campaignUpcomingEventLabel(summit)).toBe('Synthetic Summit Japan · Dec 7–9, 2026 · Tokyo, Japan');
  });

  it('leaves out what the listing does not give', () => {
    expect(campaignUpcomingEventLabel({ id: '1', name: 'Undated Forum', url: 'https://events.example.org/forum/', virtual: false })).toBe('Undated Forum');
    expect(campaignUpcomingEventLabel({ id: '2', name: 'Build Day', url: 'https://events.example.org/build/', startDate: '2027-01-20', virtual: true })).toBe(
      'Build Day · Jan 20, 2027 · Virtual'
    );
  });
});

describe('campaignEventPageKey', () => {
  it('ignores scheme, www, case, query, fragment and a trailing slash', () => {
    const key = 'events.example.org/synthetic-summit-japan';
    expect(campaignEventPageKey('https://events.example.org/synthetic-summit-japan/')).toBe(key);
    expect(campaignEventPageKey(' http://WWW.Events.example.org/Synthetic-Summit-Japan?utm_source=x#top ')).toBe(key);
  });

  it('is empty for anything that is not an http(s) address', () => {
    expect(campaignEventPageKey('')).toBe('');
    expect(campaignEventPageKey(null)).toBe('');
    expect(campaignEventPageKey('synthetic-summit-japan')).toBe('');
    expect(campaignEventPageKey('ftp://events.example.org/synthetic-summit-japan/')).toBe('');
  });
});

describe('findCampaignUpcomingEvent', () => {
  const events = [summit, { ...summit, id: '32', name: 'Synthetic Summit Korea', url: 'https://events.example.org/synthetic-summit-korea/' }];

  it('finds the event whose page it is', () => {
    expect(findCampaignUpcomingEvent(events, 'http://events.example.org/synthetic-summit-korea')?.id).toBe('32');
  });

  it('does not match a sub-page, another host or nothing at all', () => {
    expect(findCampaignUpcomingEvent(events, 'https://events.example.org/synthetic-summit-japan/program/')).toBeNull();
    expect(findCampaignUpcomingEvent(events, 'https://other.example.org/synthetic-summit-japan/')).toBeNull();
    expect(findCampaignUpcomingEvent(events, '')).toBeNull();
    expect(findCampaignUpcomingEvent([], summit.url)).toBeNull();
  });
});
