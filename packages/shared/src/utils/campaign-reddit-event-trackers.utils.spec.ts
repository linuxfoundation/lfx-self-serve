// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { describe, expect, it } from 'vitest';

import type { RedditEventTracker } from '../interfaces/campaign.interface';
import {
  redditEventTrackersDraftRefusal,
  redditEventTrackersField,
  redditEventTrackersFromDraft,
  redditEventTrackersRefusal,
  redditEventTrackerUrlRefusal,
} from './campaign-reddit-event-trackers.utils';

const FIELD = 'redditConfig.eventTrackers';
const click = (url: string): { type: string; url: string } => ({ type: 'CLICK', url });

describe('redditEventTrackersRefusal', () => {
  it.each<[string, unknown, boolean]>([
    ['not an object', null, true],
    ['nothing set, without the flag', { budgetUsd: 50 }, false],
    ['a click and a view tracker', { eventTrackers: [click('https://track.example.org/c?id=1'), { type: 'VIEW', url: 'https://px.example.org/v' }] }, true],
    [
      'a lower-case, padded type and a padded URL, as campaign-service trims them',
      { eventTrackers: [{ type: ' click ', url: '  https://t.example.org ' }] },
      true,
    ],
    ['ı, which Go upper-cases to I', { eventTrackers: [{ type: 'clıck', url: 'https://t.example.org' }] }, true],
    // campaign-service does not refuse a repeat (D14).
    // campaign-service sorts the keys before Go decodes them ignoring case, so the last spelling in sorted order wins.
    ['a lower-case url sorting after an invalid URL', { eventTrackers: [{ type: 'CLICK', url: 'https://t.example.org', URL: 'http://t.example.org' }] }, true],
    ['a null spelling, which leaves the field as it was', { eventTrackers: [{ type: 'CLICK', Url: 'https://t.example.org', url: null }] }, true],
    ['entry keys in another case', { eventTrackers: [{ TYPE: 'CLICK', Url: 'https://t.example.org' }] }, true],
    ['a repeated tracker', { eventTrackers: [click('https://t.example.org'), click('https://t.example.org')] }, true],
    ['a port and an IPv6 host', { eventTrackers: [click('https://t.example.org:8443/x'), click('https://[2001:db8::1]/x')] }, true],
    ['an HTTPS scheme in upper case', { eventTrackers: [click('HTTPS://t.example.org')] }, true],
    ['a % escape in the query, which Go leaves alone', { eventTrackers: [click('https://t.example.org/?q=%zz')] }, true],
    ['10 trackers', { eventTrackers: Array.from({ length: 10 }, () => click('https://t.example.org')) }, true],
    ['a URL of 2048 characters', { eventTrackers: [click(`https://t.example.org/${'a'.repeat(2048 - 22)}`)] }, true],
  ])('accepts %s', (_name, raw, enabled) => {
    expect(redditEventTrackersRefusal(raw, enabled)).toBeNull();
  });

  it.each<[string, unknown, boolean, string]>([
    ['a case variant of the key, whatever the flag', { EventTrackers: [click('https://t.example.org')] }, false, 'spelled exactly'],
    ['null', { eventTrackers: null }, true, 'list of {"type"'],
    ['a value that is not a list', { eventTrackers: click('https://t.example.org') }, true, 'list of {"type"'],
    ['an entry that is not an object', { eventTrackers: ['https://t.example.org'] }, true, 'list of {"type"'],
    ['a type that is not text', { eventTrackers: [{ type: 1, url: 'https://t.example.org' }] }, true, 'list of {"type"'],
    ['an empty list', { eventTrackers: [] }, true, 'empty tracker list'],
    ['a list without the flag', { eventTrackers: [click('https://t.example.org')] }, false, 'not enabled'],
    ['11 trackers', { eventTrackers: Array.from({ length: 11 }, () => click('https://t.example.org')) }, true, 'at most 10'],
    // Go decodes a null entry as a blank tracker.
    ['a null entry', { eventTrackers: [null] }, true, "Tracker 1's type"],
    ['an unknown type', { eventTrackers: [click('https://t.example.org'), { type: 'HOVER', url: 'https://t.example.org' }] }, true, "Tracker 2's type"],
    ['a blank URL', { eventTrackers: [click('   ')] }, true, "Enter the tracker's URL"],
    ['a URL of 2049 characters', { eventTrackers: [click(`https://t.example.org/${'a'.repeat(2049 - 22)}`)] }, true, 'longer than 2048'],
    [
      'an invalid url sorting after a valid URL',
      { eventTrackers: [{ type: 'CLICK', url: 'http://t.example.org', URL: 'https://t.example.org' }] },
      true,
      'full https://',
    ],
    ['a spelling that is not text', { eventTrackers: [{ type: 'CLICK', url: 'https://t.example.org', URL: 1 }] }, true, 'list of {"type"'],
    ['an http URL', { eventTrackers: [click('http://t.example.org')] }, true, 'full https://'],
    ['a relative URL', { eventTrackers: [click('/pixel')] }, true, 'full https://'],
    ['no host', { eventTrackers: [click('https:///t.example.org')] }, true, 'full https://'],
    ['an opaque https URL', { eventTrackers: [click('https:t.example.org')] }, true, 'full https://'],
    ['a bad % escape in the path', { eventTrackers: [click('https://t.example.org/%zz')] }, true, 'full https://'],
    ['a control character', { eventTrackers: [click('https://t.example.org/\u0001')] }, true, 'full https://'],
    ['credentials', { eventTrackers: [click('https://user:pw@t.example.org')] }, true, 'user name or password'],
    ['an empty user info', { eventTrackers: [click('https://@t.example.org')] }, true, 'user name or password'],
  ])('refuses %s', (_name, raw, enabled, message) => {
    const refusal = redditEventTrackersRefusal(raw, enabled);
    expect(refusal?.field).toBe(FIELD);
    expect(refusal?.message).toContain(message);
  });

  it('never echoes the URL', () => {
    expect(redditEventTrackerUrlRefusal('http://secret-account.example.org/?key=abc')).not.toContain('secret');
  });
});

describe('the tracker editor', () => {
  const trackers: RedditEventTracker[] = [{ type: 'VIEW', url: ' https://px.example.org/v ' }];

  it('sends the trimmed trackers only on an explicit yes and with a tracker', () => {
    expect(redditEventTrackersField(trackers, true)).toEqual({ eventTrackers: [{ type: 'VIEW', url: 'https://px.example.org/v' }] });
    expect(redditEventTrackersField(trackers, null)).toEqual({});
    expect(redditEventTrackersField(trackers, false)).toEqual({});
    expect(redditEventTrackersField([], true)).toEqual({});
  });

  it('holds Create for a tracker campaign-service would refuse, only when the list is sent', () => {
    expect(redditEventTrackersDraftRefusal(trackers, true)).toBeNull();
    expect(redditEventTrackersDraftRefusal([{ type: 'CLICK', url: '' }], true)).toContain('Tracker 1');
    expect(redditEventTrackersDraftRefusal([{ type: 'CLICK', url: '' }], null)).toBeNull();
  });

  it.each<[string, unknown, RedditEventTracker[] | undefined]>([
    ['not a list', 'x', undefined],
    [
      'valid entries, dropping unreadable ones',
      [{ type: 'CLICK', url: 'https://t.example.org' }, { type: 'HOVER', url: 'x' }, null, { type: 'VIEW' }],
      [{ type: 'CLICK', url: 'https://t.example.org' }],
    ],
    ['more than 10, cut to 10', Array.from({ length: 12 }, () => ({ type: 'VIEW', url: 'u' })), Array.from({ length: 10 }, () => ({ type: 'VIEW', url: 'u' }))],
  ])('restores %s from a draft', (_name, stored, expected) => {
    expect(redditEventTrackersFromDraft(stored)).toEqual(expected);
  });
});
