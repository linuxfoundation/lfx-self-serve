// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import '@angular/compiler';

import { expect, it, vi } from 'vitest';

import { OrgPeopleCdpSeatsService } from './org-people-cdp-seats.service';

const execute = vi.hoisted(() => vi.fn());
vi.mock('./snowflake.service', () => ({ SnowflakeService: { getInstance: () => ({ execute }) } }));
vi.mock('./valkey.service', () => ({
  withOrgCache: (_id: string, _key: string, _ttl: number, read: () => Promise<unknown>) => read(),
}));

it('matches both People tabs from one CDP seat read without foundation rows', async () => {
  const service = new OrgPeopleCdpSeatsService();
  const seat = (key: string, board: boolean) => ({
    SEAT_KEY: key,
    COMMITTEE_ID: key,
    IS_BOARD: board,
    PERSON_KEY: 'person',
    MEMBER_NAME: 'Example Person',
    FOUNDATION_ID: null,
  });
  execute.mockResolvedValue({ rows: [seat('a', true), seat('b', false), seat('c', false)] });
  const counts = await service.getGovernanceRoles('company');
  expect(execute).toHaveBeenCalledTimes(1);
  expect(counts).toEqual({ boardMembers: 1, committeeMembers: 1, total: 2 });
  expect(counts.boardMembers).toBe((await service.getBoardMembers('company')).stats.totalBoardMembers);
  expect(counts.committeeMembers).toBe((await service.getCommitteeMembers('company')).stats.individualCount);
  execute.mockRejectedValueOnce(new Error('unavailable'));
  await expect(service.getGovernanceRoles('company')).rejects.toThrow('unavailable');
});
