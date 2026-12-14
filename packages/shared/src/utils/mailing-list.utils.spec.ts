// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { describe, expect, it } from 'vitest';

import { CommitteeMemberVotingStatus } from '../enums/committee-member.enum';
import { MailingListAudienceAccess, MailingListSyncMode, MailingListType } from '../enums/mailing-list.enum';
import { MAILING_LIST_NAME_PATTERN } from '../constants/mailing-list.constants';
import { GroupsIOMailingList } from '../interfaces/mailing-list.interface';
import {
  buildMailingListUpdatePayload,
  getMailingListCommitteeSync,
  getMailingListDisplayName,
  getMailingListGroupLinks,
  isMailingListId,
  normalizeServicePrefix,
} from './mailing-list.utils';

describe('normalizeServicePrefix', () => {
  it.each([
    ['example-project-', 'example-project'],
    ['example-project--', 'example-project'],
    ['example-project', 'example-project'],
    ['a-b-c-', 'a-b-c'],
  ])('normalizes %j to %j', (input, expected) => {
    expect(normalizeServicePrefix(input)).toBe(expected);
  });

  it.each([[''], [null], [undefined]])('returns an empty string for %j', (input) => {
    expect(normalizeServicePrefix(input)).toBe('');
  });

  it('returns an empty string when the prefix is only hyphens', () => {
    expect(normalizeServicePrefix('---')).toBe('');
  });

  it('only trims the end, leaving hyphens elsewhere untouched', () => {
    expect(normalizeServicePrefix('-a--b-')).toBe('-a--b');
  });

  it('handles a very long run of hyphens quickly', () => {
    const input = `${'-'.repeat(100_000)}x`;
    const start = Date.now();

    expect(normalizeServicePrefix(input)).toBe(input);
    expect(Date.now() - start).toBeLessThan(500);
  });

  it('never produces a double hyphen when joined with a list name', () => {
    expect(`${normalizeServicePrefix('example-project-')}-dev`).toBe('example-project-dev');
    expect(`${normalizeServicePrefix('example-project')}-dev`).toBe('example-project-dev');
  });
});

describe('getMailingListCommitteeSync', () => {
  const committeeUid = 'committee-1';
  const otherCommitteeUid = 'committee-2';

  it('resolves sync_mode and filters from the matching committees[] entry, not top-level fields', () => {
    const list: Pick<GroupsIOMailingList, 'committees'> = {
      committees: [
        {
          uid: committeeUid,
          sync_mode: MailingListSyncMode.AUTO_COMMITTEE_TO_MAILING_LIST,
          allowed_voting_statuses: [CommitteeMemberVotingStatus.VOTING_REP],
          committee_role_filters: ['Chair'],
        },
      ],
    };

    expect(getMailingListCommitteeSync(list, committeeUid)).toEqual({
      syncMode: MailingListSyncMode.AUTO_COMMITTEE_TO_MAILING_LIST,
      committeeFilters: [CommitteeMemberVotingStatus.VOTING_REP],
      committeeRoleFilters: ['Chair'],
    });
  });

  it('returns empty defaults when the list is linked to a different committee', () => {
    const list: Pick<GroupsIOMailingList, 'committees'> = {
      committees: [
        {
          uid: otherCommitteeUid,
          sync_mode: MailingListSyncMode.AUTO_COMMITTEE_TO_MAILING_LIST,
          allowed_voting_statuses: [CommitteeMemberVotingStatus.VOTING_REP],
        },
      ],
    };

    expect(getMailingListCommitteeSync(list, committeeUid)).toEqual({ syncMode: undefined, committeeFilters: [], committeeRoleFilters: [] });
  });

  it.each([[null], [undefined], [{ committees: [] }], [{ committees: undefined }]])('returns empty defaults for %j', (list) => {
    expect(getMailingListCommitteeSync(list, committeeUid)).toEqual({ syncMode: undefined, committeeFilters: [], committeeRoleFilters: [] });
  });

  it.each([[null], [undefined], [''], ['' as const]])('returns empty defaults when committeeUid is %j', (uid) => {
    const list: Pick<GroupsIOMailingList, 'committees'> = {
      committees: [{ uid: committeeUid, sync_mode: MailingListSyncMode.AUTO_COMMITTEE_TO_MAILING_LIST }],
    };
    expect(getMailingListCommitteeSync(list, uid)).toEqual({ syncMode: undefined, committeeFilters: [], committeeRoleFilters: [] });
  });
});

describe('MAILING_LIST_NAME_PATTERN', () => {
  it.each(['dev', 'a1', 'Ab-c1', 'my-list', 'x1-TSC-private'])('accepts %j', (name) => {
    expect(MAILING_LIST_NAME_PATTERN.test(name)).toBe(true);
  });

  it.each(['a--b', '-a', 'a-', 'a_b', 'a.b', 'a b', ''])('rejects %j', (name) => {
    expect(MAILING_LIST_NAME_PATTERN.test(name)).toBe(false);
  });
});

describe('getMailingListGroupLinks', () => {
  const committees = [{ uid: 'group-1', name: ' Technical Steering Committee ' }, { uid: 'group-2', name: 'Security Working Group' }, { uid: 'group-3' }];

  it('builds a trimmed name and a group-details link for each linked group', () => {
    const links = getMailingListGroupLinks({ committees, is_foundation: false });

    expect(links.map((link) => link.name)).toEqual(['Technical Steering Committee', 'Security Working Group', null]);
    expect(links.map((link) => link.commands?.at(-1))).toEqual(['group-1', 'group-2', 'group-3']);
  });

  it('keeps only the first few groups when a limit is given', () => {
    expect(getMailingListGroupLinks({ committees, is_foundation: false }, 2).map((link) => link.uid)).toEqual(['group-1', 'group-2']);
  });

  it('keeps a group with no uid as plain text instead of dropping it', () => {
    expect(getMailingListGroupLinks({ committees: [{ uid: '  ', name: 'Orphan Group' }] })).toEqual([{ uid: '  ', name: 'Orphan Group', commands: null }]);
  });

  it('returns nothing for a list with no linked groups', () => {
    expect(getMailingListGroupLinks({})).toEqual([]);
  });
});

describe('buildMailingListUpdatePayload', () => {
  const mailingList = (overrides: Partial<GroupsIOMailingList> = {}): GroupsIOMailingList => ({
    uid: '',
    group_name: '',
    public: false,
    source: '',
    type: MailingListType.DISCUSSION_OPEN,
    audience_access: MailingListAudienceAccess.PUBLIC,
    description: '',
    title: '',
    service_uid: '',
    project_uid: '',
    project_name: '',
    project_slug: '',
    created_at: '',
    updated_at: '',
    subscriber_count: 0,
    ...overrides,
  });

  it('keeps the list as it is and sets the given committee link', () => {
    const ml = mailingList({ uid: 'ml-1', group_name: 'dev', public: true, service_uid: 'svc-1', title: 'Dev' });

    expect(
      buildMailingListUpdatePayload(ml, { committee_uid: 'c-1', sync_mode: MailingListSyncMode.MANUAL, committee_filters: [], committee_role_filters: [] })
    ).toMatchObject({ name: 'dev', public: true, service_id: 'svc-1', title: 'Dev', committee_uid: 'c-1', sync_mode: 'manual', committee_filters: [] });
  });
});

describe('isMailingListId', () => {
  it.each([
    ['a UUID', '9a8b7c6d-5e4f-4a3b-8c2d-1e0f9a8b7c6d', true],
    ['a numeric group id', '145863', true],
    ['an empty string', '', false],
    ['a path traversal', '../145863', false],
    ['a signed number', '-145863', false],
    ['a decimal', '145.863', false],
    ['a number with a suffix', '145863abc', false],
    ['a number too long to be an id', '1'.repeat(25), false],
  ])('treats %s as valid: %s', (_label, value, expected) => {
    expect(isMailingListId(value)).toBe(expected);
  });
});

describe('getMailingListDisplayName', () => {
  it.each([
    [{ title: 'Maintainers', group_name: 'maintainers' }, 'Maintainers'],
    [{ title: '', group_name: 'technical-committee' }, 'technical-committee'],
    [{ title: '', group_name: '' }, ''],
  ])('names %j as %j', (list, expected) => {
    expect(getMailingListDisplayName(list)).toBe(expected);
  });
});
