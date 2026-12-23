// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import type { Request } from 'express';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const { execute } = vi.hoisted(() => ({ execute: vi.fn() }));

// The `@lfx-one/shared/*` barrels pull Angular into this node suite, so the few runtime values the service imports are stubbed.
vi.mock('@lfx-one/shared/constants', () => ({
  isBoardCategory: (category: string | null | undefined) => (category ?? '').trim().toLowerCase() === 'board',
  VALKEY_CACHE: { ORG_LENS_GROUPS_TTL_SECONDS: 900 },
}));
vi.mock('@lfx-one/shared/utils/object.utils', () => ({ isObjectRowArray: Array.isArray }));
vi.mock('../helpers/snowflake-schema.helper', () => ({ resolveLfxOnePlatinumSchema: () => 'ANALYTICS.PLATINUM_LFX_ONE' }));
vi.mock('./snowflake.service', () => ({ SnowflakeService: { getInstance: () => ({ execute }) } }));
vi.mock('./valkey.service', () => ({
  buildOrgGroupsCacheKey: vi.fn(),
  withOrgGroupsCache: vi.fn(),
  withOrgCache: async (_cdpId: string, _key: string, _ttl: number, fetcher: () => Promise<unknown>) => fetcher(),
}));
vi.mock('./org-lens-board-committee.service', () => ({ OrgLensBoardCommitteeService: class {} }));
vi.mock('./project.service', () => ({ ProjectService: class {} }));
vi.mock('./committee.service', () => ({ CommitteeService: class {} }));
vi.mock('./committee-seat-assignment.mapper', () => ({ enrichFoundationNames: vi.fn() }));
vi.mock('./logger.service', () => ({ logger: { info: vi.fn(), warning: vi.fn(), error: vi.fn(), debug: vi.fn() } }));

import { OrgLensGroupsService } from './org-lens-groups.service';

const req = {} as Request;
const CDP_ID = '3f2504e0-4f89-41d3-9a0c-0305e82c3301';

function row(over: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    COMMITTEE_SFID: 'a09-tsc',
    COMMITTEE_NAME: 'Technical Steering Committee',
    COMMITTEE_TYPE: 'Technical Steering Committee',
    PROJECT_SLUG: 'kubernetes',
    PROJECT_NAME: 'Kubernetes',
    HOLDERS: 2,
    CREDITED_SEATS: 3,
    ...over,
  };
}

describe('OrgLensGroupsService.getCdpGroups', () => {
  beforeEach(() => {
    execute.mockReset();
  });

  it('answers the account response shape from CDP_GROUPS, keyed by the CDP id, boards left to the warehouse flag', async () => {
    execute.mockResolvedValue({ rows: [row()] });

    const response = await new OrgLensGroupsService().getCdpGroups(req, CDP_ID);

    const [sql, binds, options] = execute.mock.calls[0];
    expect(sql).toContain('ANALYTICS.PLATINUM_LFX_ONE.CDP_GROUPS');
    expect(sql).toContain('CDP_ID = ?');
    expect(sql).toContain('NOT COALESCE(IS_BOARD, FALSE)');
    expect(binds).toEqual([CDP_ID]);
    expect(options).toEqual({ expectMissingObject: 'CDP_GROUPS' });
    expect(response).toEqual({
      groups: [
        {
          uid: 'a09-tsc',
          name: 'Technical Steering Committee',
          category: 'Technical Steering Committee',
          project_slug: 'kubernetes',
          project_name: 'Kubernetes',
          org_seat_count: 2,
        },
      ],
      total_groups: 1,
      total_seats: 3,
    });
  });

  it('counts each row by its distinct holders but totals the credited seat records, never the holders', async () => {
    execute.mockResolvedValue({
      rows: [
        row({ COMMITTEE_SFID: 'a', COMMITTEE_NAME: 'A', HOLDERS: 1, CREDITED_SEATS: 4 }),
        row({ COMMITTEE_SFID: 'b', COMMITTEE_NAME: 'B', HOLDERS: 2, CREDITED_SEATS: 2 }),
      ],
    });

    const response = await new OrgLensGroupsService().getCdpGroups(req, CDP_ID);

    expect(response.groups.map((group) => group.org_seat_count)).toEqual([2, 1]);
    expect(response.total_seats).toBe(6);
  });

  it('drops a board the warehouse flag missed, and does not total its seats', async () => {
    execute.mockResolvedValue({
      rows: [row(), row({ COMMITTEE_SFID: 'board', COMMITTEE_NAME: 'Governing Board', COMMITTEE_TYPE: 'Board', HOLDERS: 9, CREDITED_SEATS: 9 })],
    });

    const response = await new OrgLensGroupsService().getCdpGroups(req, CDP_ID);

    expect(response.groups.map((group) => group.uid)).toEqual(['a09-tsc']);
    expect(response.total_seats).toBe(3);
  });

  it('answers no groups for a company with none: a measured zero the caller has already checked is measured', async () => {
    execute.mockResolvedValue({ rows: [] });

    await expect(new OrgLensGroupsService().getCdpGroups(req, CDP_ID)).resolves.toEqual({ groups: [], total_groups: 0, total_seats: 0 });
  });

  it.each([['HOLDERS'], ['CREDITED_SEATS']])('fails the read on a NULL %s instead of showing a count that was never measured', async (column) => {
    execute.mockResolvedValue({ rows: [row({ [column]: null })] });

    await expect(new OrgLensGroupsService().getCdpGroups(req, CDP_ID)).rejects.toThrow(column);
  });
});
