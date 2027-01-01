// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { describe, expect, it } from 'vitest';

import {
  buildGroupsIoMessageUrl,
  capMailingListMaterials,
  getMailingListMaterialsWindow,
  getNamedMeetingDate,
  isInMailingListMaterialsWindow,
  MAILING_LIST_MATERIALS_LOOKBACK_MS,
  matchMailingListArtifact,
  toHttpUrl,
  latestMailingListSend,
  parseMinutesDate,
  toMeetingDate,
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

describe('parseMinutesDate', () => {
  it.each([
    ['Acme Board Minutes 2026-11-18.pdf', '2026-11-18'],
    ['Governing Board Meeting Minutes_20250318.pdf', '2025-03-18'],
    ['Acme_ Governing Board Meeting Minutes - November 18, 2026.pdf', '2026-11-18'],
    ['Exhibit A - 18 Oct. 2023 - Fund Board Minutes.pdf', '2023-10-18'],
    ['Vendor & Co Board Minutes 11-05-2026.pdf', '2026-11-05'],
    ['Board minutes 25.03.2026.docx', '2026-03-25'],
    ['Exhibit A - 2026 September 16  - Acme Governing Board Meeting Minutes.pdf', '2026-09-16'],
    ['Exhibit A - 2026 May 1st - [Amended] Acme Board Minutes.pdf', '2026-05-01'],
    ['https://lists.acme.example/g/board/files/Acme%20Board%20Minutes%2008.24.2026.pdf', '2026-08-24'],
    ['https://lists.acme.example/g/board/files/Acme%20Board%20Minutes%20-%2020260316.pdf', '2026-03-16'],
    ['https://lists.acme.example/g/board/files/100%-Acme%20Board%20Minutes%202026%20September%2016.pdf', '2026-09-16'],
    ['https://lists.acme.example/g/board/files/Board%20Minutes%202026%C2%A0September%C2%A016.pdf', '2026-09-16'],
    ['https://lists.acme.example/g/board/files/Board%E0Minutes%202026%20September%2016.pdf', '2026-09-16'],
  ])('reads the meeting date from %s', (name, date) => {
    expect(parseMinutesDate(name)).toBe(date);
  });

  it("goes by a link's file name before the folder it is in", () => {
    const folder = 'https://lists.acme.example/g/board/files/2025-03-05';
    expect(parseMinutesDate(`${folder}/Board%20Minutes%20-%208%20January%202025.pdf`)).toBe('2025-01-08');
    expect(parseMinutesDate(`${folder}/Board%20Minutes.pdf`)).toBe('2025-03-05');
    expect(parseMinutesDate(`${folder}/Board%20Minutes%2015-16%20January%202025.pdf`)).toBeNull();
  });

  it('reads a date the name gives twice', () => {
    expect(parseMinutesDate('Board Minutes 2026-11-18 (18 November 2026).pdf')).toBe('2026-11-18');
  });

  it.each([
    'Board Minutes November 18, 2026 revised 2026-12-16.pdf',
    'Board Minutes 2026-11-18 and 2026-12-16.pdf',
    'Board Minutes 2026 September 16 2025.pdf',
    'https://lists.acme.example/board-minutes/2026-09-16/Board-Deck-2026-10-01.pdf',
  ])('does not choose between the dates in %s', (name) => {
    expect(parseMinutesDate(name)).toBeNull();
  });

  it.each([
    'Board Deck 2026-11-18.pdf',
    'Board Minutes.pdf',
    'Board Minutes February 2026.pdf',
    'Board Minutes 2026-02-30.pdf',
    'Board Minutes 2026 October 1-2.pdf',
    'Board Minutes 1-2 October 2026.pdf',
    'Board Minutes 2026 October 1st-2nd.pdf',
    'Board Minutes 2026 October 1—2.pdf',
    'https://lists.acme.example/g/board/files/Board%20Minutes%202026%20October%201%E2%80%932.pdf',
    'https://lists.acme.example/g/board/files/Board%20Minutes%202026%20October%201%E2%80%942.pdf',
    'https://lists.acme.example/g/board/files/100%-Board%20Minutes%202026%20October%201%E2%80%932.pdf',
    'https://lists.acme.example/g/board/files/Board%20Minutes%202026%20October%201%E2%80%932.pdf?ref=%E0',
    'https://lists.acme.example/g/board/files/Board%20Minutes%202026%20October%201%2D2.pdf',
    'https://lists.acme.example/g/board/files/Board%20Minutes%2010.01-02.2026.pdf',
    'https://lists.acme.example/g/board/files/Board%20Deck%2008.24.2026.pdf',
  ])('finds no date in %s', (name) => {
    expect(parseMinutesDate(name)).toBeNull();
  });
});

describe('getNamedMeetingDate', () => {
  const sent = (createdAt: string, extra: { type?: string; last_posted_at?: string } = {}) => ({ type: 'file', created_at: createdAt, ...extra });

  it.each([
    ['Board Deck 20260915.pptx.pdf', '2026-09-15'],
    ['Exhibit B - 2026 September 15 - Acme Board Deck.pdf', '2026-09-15'],
    ['Acme Board Agenda - 2026-09-15.pdf', '2026-09-15'],
    ['GB Meeting 2026_09_15 [FINAL].pdf', '2026-09-15'],
  ])('reads the meeting date from %s', (name, date) => {
    expect(getNamedMeetingDate(name, sent('2026-09-16T09:00:00Z'))).toBe(date);
  });

  it.each(['[Draft] Funding Charter 09-15-2026.docx', 'Board_Deck_DRAFT_2026-09-15.pdf', 'Charter Redline 9-15-2026.docx', 'Budget 2026-09-15 redlined.xlsx'])(
    'takes the date in %s for that of a version',
    (name) => {
      expect(getNamedMeetingDate(name, sent('2026-09-16T09:00:00Z'))).toBeNull();
    }
  );

  it.each(['Board Deck September 2026.pdf', 'Board Deck 2026-09-15 and 2026-10-20.pdf'])('finds no single date in %s', (name) => {
    expect(getNamedMeetingDate(name, sent('2026-09-16T09:00:00Z'))).toBeNull();
  });

  it.each([
    'Board Deck 15-16 September 2026.pdf',
    'Board Deck 15th – 16th Sept. 2026.pdf',
    'Board_Deck_15-16_September_2026.pdf',
    'Board Deck September 15-16, 2026.pdf',
    'Board Deck 30 September - 1 October 2026.pdf',
    'Board Deck September 30 - October 1, 2026.pdf',
    'Board Deck 15 and 16 September 2026.pdf',
    'Board Deck 15 & 16 September 2026.pdf',
    'Board Deck 2026 September 15 to 16.pdf',
    'Board Deck 2026-09-15–16.pdf',
    'Board Deck 2026-09-15-16.pdf',
    'Board Deck 15-16 September 2026 revised 2026-10-20.pdf',
  ])('takes no meeting date from the range of days in %s', (name) => {
    expect(getNamedMeetingDate(name, sent('2026-09-16T09:00:00Z'))).toBeNull();
  });

  it.each([
    'Board Deck 2026-09-16-2.pdf',
    'Exhibit B - 16 September 2026 - Board Deck.pdf',
    'FY2026 - 16 September 2026.pdf',
    'Board Deck v2 - 16 September 2026.pdf',
  ])('does not take the dash in %s for a range', (name) => {
    expect(getNamedMeetingDate(name, sent('2026-09-16T09:00:00Z'))).toBe('2026-09-16');
  });

  it('goes by the first known send, so an old file shared again keeps to its emails and one sent in time does not', () => {
    const name = 'Board Deck 2025-09-15.pdf';
    expect(getNamedMeetingDate(name, sent('2026-03-14T00:00:00Z'))).toBe('2025-09-15');
    expect(getNamedMeetingDate(name, sent('2026-03-15T00:00:00Z'))).toBeNull();
    expect(getNamedMeetingDate(name, sent('2025-09-16T09:00:00Z', { last_posted_at: '2026-06-01T09:00:00Z' }))).toBe('2025-09-15');
  });

  it('goes by the latest send of an imported file, and by none when it has no recorded send', () => {
    const name = 'Board Deck 2025-09-15.pdf';
    expect(getNamedMeetingDate(name, sent('2026-04-10T00:00:00Z', { last_posted_at: '2025-09-16T09:00:00Z' }))).toBe('2025-09-15');
    expect(getNamedMeetingDate(name, sent('2026-04-10T00:00:00Z'))).toBeNull();
  });

  it('reads a link only when it is of minutes', () => {
    const folder = 'https://lists.acme.example/g/board/files';
    expect(getNamedMeetingDate(`${folder}/Board%20Deck%202026-09-15.pdf`, sent('2026-09-16T09:00:00Z', { type: 'link' }))).toBeNull();
    expect(getNamedMeetingDate(`${folder}/Board%20Minutes%202026-09-15.pdf`, sent('2026-09-16T09:00:00Z', { type: 'link' }))).toBe('2026-09-15');
  });

  it('reads minutes however late they were emailed, and even as a draft', () => {
    expect(getNamedMeetingDate('Draft Board Minutes 2025-09-15.pdf', sent('2026-09-16T09:00:00Z'))).toBe('2025-09-15');
  });
});

describe('toMeetingDate', () => {
  it('uses the date where the meeting is held, or UTC when its zone is unknown', () => {
    expect(toMeetingDate('2026-11-19T02:00:00Z', 'America/Los_Angeles')).toBe('2026-11-18');
    expect(toMeetingDate('2026-11-19T02:00:00Z', 'Not/AZone')).toBe('2026-11-19');
    expect(toMeetingDate('nonsense')).toBeNull();
  });
});

describe('latestMailingListSend', () => {
  it('gives no date for an imported artifact with no recorded send', () => {
    expect(latestMailingListSend({ created_at: '2026-04-10T00:00:00Z' })).toBeNull();
    expect(latestMailingListSend({ created_at: '2026-05-01T00:00:00Z' })).toEqual({ received_at: '2026-05-01T00:00:00Z', latest_send: false });
  });
});
