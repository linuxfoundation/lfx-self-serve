// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { describe, expect, it } from 'vitest';

import {
  buildGroupsIoMessageUrl,
  getMailingListMaterialsWindow,
  isInMailingListMaterialsWindow,
  MAILING_LIST_MATERIALS_LOOKBACK_MS,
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
