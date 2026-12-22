// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { describe, expect, it } from 'vitest';

import {
  buildGroupsIoMessageUrl,
  capMailingListMaterials,
  getMailingListMaterialsWindow,
  isInMailingListMaterialsWindow,
  MAILING_LIST_MATERIALS_LOOKBACK_MS,
  matchMailingListArtifact,
  toHttpUrl,
} from './mailing-list-materials.utils';

const at = (iso: string): number => Date.parse(iso);

describe('getMailingListMaterialsWindow', () => {
  it('runs from the previous occurrence up to this one', () => {
    const window = getMailingListMaterialsWindow('2026-12-16T17:00:00Z', [
      '2026-09-16T17:00:00Z',
      '2026-11-18T17:00:00Z',
      '2026-12-16T17:00:00Z',
      '2027-03-17T17:00:00Z',
    ]);
    expect(window).toEqual({ from: at('2026-11-18T17:00:00Z'), to: at('2026-12-16T17:00:00Z') });
  });

  it('does not depend on the order of the starts', () => {
    const window = getMailingListMaterialsWindow('2026-12-16T17:00:00Z', ['2027-03-17T17:00:00Z', '2026-11-18T17:00:00Z', '2026-09-16T17:00:00Z']);
    expect(window?.from).toBe(at('2026-11-18T17:00:00Z'));
  });

  it('reaches back a fixed span when nothing is earlier', () => {
    const window = getMailingListMaterialsWindow('2026-12-16T17:00:00Z', ['2026-12-16T17:00:00Z', '2027-01-20T17:00:00Z']);
    expect(window).toEqual({ from: at('2026-12-16T17:00:00Z') - MAILING_LIST_MATERIALS_LOOKBACK_MS, to: at('2026-12-16T17:00:00Z') });
  });

  it('skips unreadable starts and rejects an unreadable occurrence', () => {
    expect(getMailingListMaterialsWindow('2026-12-16T17:00:00Z', ['not a date', '2026-11-18T17:00:00Z'])?.from).toBe(at('2026-11-18T17:00:00Z'));
    expect(getMailingListMaterialsWindow('not a date', ['2026-11-18T17:00:00Z'])).toBeNull();
  });
});

describe('isInMailingListMaterialsWindow', () => {
  const window = { from: at('2026-11-18T17:00:00Z'), to: at('2026-12-16T17:00:00Z') };

  it('excludes the start and includes the end', () => {
    expect(isInMailingListMaterialsWindow('2026-11-18T17:00:00Z', window)).toBe(false);
    expect(isInMailingListMaterialsWindow('2026-11-18T17:00:01Z', window)).toBe(true);
    expect(isInMailingListMaterialsWindow('2026-12-11T09:00:00Z', window)).toBe(true);
    expect(isInMailingListMaterialsWindow('2026-12-16T17:00:00Z', window)).toBe(true);
    expect(isInMailingListMaterialsWindow('2026-12-16T17:00:01Z', window)).toBe(false);
  });

  it('never matches a missing or unreadable time', () => {
    expect(isInMailingListMaterialsWindow(undefined, window)).toBe(false);
    expect(isInMailingListMaterialsWindow('', window)).toBe(false);
    expect(isInMailingListMaterialsWindow('yesterday', window)).toBe(false);
  });
});

describe('buildGroupsIoMessageUrl', () => {
  it('builds the message URL, keeping the + of a subgroup name', () => {
    expect(buildGroupsIoMessageUrl({ group_domain: 'lists.example.org', group_name: 'acme+governing-board', msg_num: 42 })).toBe(
      'https://lists.example.org/g/acme+governing-board/message/42'
    );
    expect(buildGroupsIoMessageUrl({ group_domain: 'lists.example', group_name: 'main', msg_num: 7 })).toBe('https://lists.example/g/main/message/7');
  });

  it('returns undefined for anything malformed', () => {
    expect(buildGroupsIoMessageUrl({ group_name: 'main', msg_num: 7 })).toBeUndefined();
    expect(buildGroupsIoMessageUrl({ group_domain: 'lists.example', msg_num: 7 })).toBeUndefined();
    expect(buildGroupsIoMessageUrl({ group_domain: 'lists.example', group_name: 'main' })).toBeUndefined();
    expect(buildGroupsIoMessageUrl({ group_domain: 'lists.example', group_name: 'main', msg_num: 0 })).toBeUndefined();
    expect(buildGroupsIoMessageUrl({ group_domain: 'lists.example', group_name: 'main', msg_num: 1.5 })).toBeUndefined();
    expect(buildGroupsIoMessageUrl({ group_domain: 'lists.example/x?', group_name: 'main', msg_num: 7 })).toBeUndefined();
    expect(buildGroupsIoMessageUrl({ group_domain: 'lists.example', group_name: '../x', msg_num: 7 })).toBeUndefined();
  });
});

describe('toHttpUrl', () => {
  it('keeps http and https URLs as they are', () => {
    expect(toHttpUrl('https://example.org/pre-read?x=1')).toBe('https://example.org/pre-read?x=1');
    expect(toHttpUrl('http://example.org/a')).toBe('http://example.org/a');
  });

  it('drops anything that is not plain web navigation', () => {
    expect(toHttpUrl('javascript:alert(1)')).toBeUndefined();
    expect(toHttpUrl('data:text/html,<script>alert(1)</script>')).toBeUndefined();
    expect(toHttpUrl('ftp://example.org/file')).toBeUndefined();
    expect(toHttpUrl('not a url')).toBeUndefined();
    expect(toHttpUrl('')).toBeUndefined();
    expect(toHttpUrl(undefined)).toBeUndefined();
    expect(toHttpUrl(null)).toBeUndefined();
  });
});

describe('matchMailingListArtifact', () => {
  const window = { from: at('2026-11-18T17:00:00Z'), to: at('2026-12-16T17:00:00Z') };
  const before = '2026-10-01T09:00:00Z';
  const inside = '2026-12-01T09:00:00Z';
  const after = '2027-01-05T09:00:00Z';

  it('matches the first send, also when it was sent again later', () => {
    expect(matchMailingListArtifact({ created_at: inside, last_posted_at: after }, window)).toEqual({ received_at: inside, latest_send: false });
  });

  it('matches the latest send of something first sent earlier', () => {
    expect(matchMailingListArtifact({ created_at: before, last_posted_at: inside }, window)).toEqual({ received_at: inside, latest_send: true });
  });

  it('reports the latest send when the window holds both', () => {
    const resent = '2026-12-10T09:00:00Z';
    expect(matchMailingListArtifact({ created_at: inside, last_posted_at: resent }, window)).toEqual({ received_at: resent, latest_send: true });
  });

  it('ignores a created time later than the latest send, which is when the artifact was imported', () => {
    expect(matchMailingListArtifact({ created_at: inside, last_posted_at: before }, window)).toBeNull();
  });

  it('matches neither when both sends are outside', () => {
    expect(matchMailingListArtifact({ created_at: before, last_posted_at: after }, window)).toBeNull();
  });

  it('ignores the created time of an imported artifact', () => {
    const april = { from: at('2026-04-01T00:00:00Z'), to: at('2026-04-30T00:00:00Z') };
    const imported = '2026-04-20T12:00:00Z';

    expect(matchMailingListArtifact({ created_at: imported, last_posted_at: '2019-03-01T00:00:00Z' }, april)).toBeNull();
    expect(matchMailingListArtifact({ created_at: imported }, april)).toBeNull();
    expect(matchMailingListArtifact({ created_at: imported, last_posted_at: '2026-04-02T00:00:00Z' }, april)).toEqual({
      received_at: '2026-04-02T00:00:00Z',
      latest_send: true,
    });
  });
});

describe('capMailingListMaterials', () => {
  const entry = (type: string, day: number) => ({ type, received_at: `2026-12-${String(day).padStart(2, '0')}T00:00:00Z` });

  it('keeps files ahead of newer links, the most recent first, and returns them in the order received', () => {
    const entries = [entry('link', 20), entry('file', 1), entry('file', 3), entry('file', 2), entry('link', 4)];

    expect(capMailingListMaterials(entries, 3)).toEqual([entry('file', 1), entry('file', 2), entry('file', 3)]);
    expect(capMailingListMaterials(entries, 4)).toEqual([entry('file', 1), entry('file', 2), entry('file', 3), entry('link', 20)]);
    expect(capMailingListMaterials(entries, 2)).toEqual([entry('file', 2), entry('file', 3)]);
  });
});
