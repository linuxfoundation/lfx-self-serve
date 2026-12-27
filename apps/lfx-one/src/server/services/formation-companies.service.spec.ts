// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import '@angular/compiler';

import {
  CDP_LOOKUP_TIMEOUT_MS,
  FORMATION_COMPANIES_DOMAIN_LOOKUP_BUDGET_MS,
  FORMATION_COMPANIES_PROFILE_LOOKUP_BUDGET_MS,
  FORMATION_COMPANIES_RELAY_EMAIL_DOMAINS,
  FORMATION_TEAM_REQUIRED_CODE,
} from '@lfx-one/shared/constants';
import type { Request } from 'express';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const checkSingleAccess = vi.fn();
const getCommittees = vi.fn();
const getCommitteeMembers = vi.fn();
const fetchAllQueryResources = vi.fn();
const getListMembers = vi.fn();
const getMeetings = vi.fn();
const getPastMeetingParticipants = vi.fn();
const getOrgLensAccountContext = vi.fn();
const getOrgLensAccountContextByCdevOrgId = vi.fn();
const findOrganizationByEmailDomain = vi.fn();
const proxyRequest = vi.fn();
const getWorkExperiencesForKnownUser = vi.fn();
const profileCache = new Map<string, unknown>();
const onProfileCacheRead = vi.fn();

vi.mock('./access-check.service', () => ({
  AccessCheckService: class {
    public checkSingleAccess = (...args: unknown[]) => checkSingleAccess(...args);
  },
}));
vi.mock('./cdp.service', () => ({
  CdpService: class {
    public getWorkExperiencesForKnownUser = (...args: unknown[]) => getWorkExperiencesForKnownUser(...args);
  },
}));
vi.mock('./valkey.service', () => ({
  withCdpProfileEmployerCache: async (username: string, fetcher: () => Promise<unknown>) => {
    onProfileCacheRead();
    if (!profileCache.has(username)) profileCache.set(username, await fetcher());
    return profileCache.get(username);
  },
}));
vi.mock('./committee.service', () => ({
  CommitteeService: class {
    public getCommittees = (...args: unknown[]) => getCommittees(...args);
    public getCommitteeMembers = (...args: unknown[]) => getCommitteeMembers(...args);
  },
}));
vi.mock('./mailing-list.service', () => ({
  MailingListService: class {
    public getMembers = (...args: unknown[]) => getListMembers(...args);
  },
}));
vi.mock('./meeting.service', () => ({
  MeetingService: class {
    public getMeetings = (...args: unknown[]) => getMeetings(...args);
    public getPastMeetingParticipants = (...args: unknown[]) => getPastMeetingParticipants(...args);
  },
}));
vi.mock('./organization.service', () => ({
  OrganizationService: class {
    public getOrgLensAccountContext = (...args: unknown[]) => getOrgLensAccountContext(...args);
    public getOrgLensAccountContextByCdevOrgId = (...args: unknown[]) => getOrgLensAccountContextByCdevOrgId(...args);
    public findOrganizationByEmailDomain = (...args: unknown[]) => findOrganizationByEmailDomain(...args);
  },
}));
vi.mock('./microservice-proxy.service', () => ({
  MicroserviceProxyService: class {
    public proxyRequest = (...args: unknown[]) => proxyRequest(...args);
  },
}));
vi.mock('../helpers/query-service.helper', () => ({ fetchAllQueryResources: (...args: unknown[]) => fetchAllQueryResources(...args) }));
vi.mock('./logger.service', () => ({
  logger: { startOperation: vi.fn(() => 0), success: vi.fn(), error: vi.fn(), warning: vi.fn(), debug: vi.fn(), info: vi.fn() },
}));

const { FormationCompaniesService } = await import('./formation-companies.service');
const { logger } = await import('./logger.service');

const ACCT_1 = '0014100001AAAAAAAA';
const ACCT_2 = '0014100001BBBBBBBB';
const req = { path: '/api/formations/p1/companies' } as Request;

function meeting(id: string, start: string) {
  return { id, meeting_and_occurrence_id: id, scheduled_start_time: start } as {
    id: string;
    meeting_and_occurrence_id: string;
    scheduled_start_time?: string;
    start_time?: string;
  };
}

function setUpstream(opts: {
  committeeMembers?: { organization?: { name: string; id?: string }; email?: string; username?: string }[];
  /** Work history per LFID username; any other username has none. */
  profiles?: Record<string, { organization: string; organizationId?: string; startDate?: string; endDate?: string; needsReview?: boolean }[]>;
  listMembers?: { organization?: string; email?: string; status?: string }[];
  meetings?: ReturnType<typeof meeting>[];
  participants?: Record<string, { org_name?: string; email?: string; is_attended: boolean; org_is_member?: boolean }[]>;
  accounts?: { accountId: string; isMember: boolean; membershipTierDisplayName: string | null }[];
  /** CDP company per email domain; any other domain is a miss. */
  domains?: Record<string, { id: string; name: string }>;
  /** Account id behind a CDP company id; any other id has no account. */
  cdpAccounts?: Record<string, string>;
}): void {
  getCommittees.mockResolvedValue(opts.committeeMembers ? [{ uid: 'c1' }] : []);
  getCommitteeMembers.mockResolvedValue(opts.committeeMembers ?? []);
  fetchAllQueryResources.mockResolvedValue(opts.listMembers ? [{ uid: 'l1' }] : []);
  getListMembers.mockResolvedValue(opts.listMembers ?? []);
  getMeetings.mockResolvedValue({ data: opts.meetings ?? [], page_token: undefined });
  getPastMeetingParticipants.mockImplementation(async (_req: unknown, id: string) => opts.participants?.[id] ?? []);
  getOrgLensAccountContext.mockResolvedValue(opts.accounts ?? []);
  proxyRequest.mockResolvedValue({ resources: [] });
  getWorkExperiencesForKnownUser.mockImplementation(async (_req: unknown, username: string) =>
    (opts.profiles?.[username] ?? []).map((entry) => ({ startDate: 'Jan 2024', ...entry }))
  );
  findOrganizationByEmailDomain.mockImplementation(async (_req: unknown, domain: string) => opts.domains?.[domain] ?? null);
  getOrgLensAccountContextByCdevOrgId.mockImplementation(async (id: string) => (opts.cdpAccounts?.[id] ? { accountId: opts.cdpAccounts[id] } : null));
}

describe('FormationCompaniesService', () => {
  const service = new FormationCompaniesService();

  beforeEach(() => {
    vi.clearAllMocks();
    profileCache.clear();
    checkSingleAccess.mockResolvedValue(true);
    setUpstream({});
  });

  it('rejects a caller outside the formation team with 403 and makes no upstream read', async () => {
    checkSingleAccess.mockResolvedValue(false);

    await expect(service.getCompanies(req, 'p1')).rejects.toMatchObject({ code: FORMATION_TEAM_REQUIRED_CODE });

    expect(getCommittees).not.toHaveBeenCalled();
    expect(fetchAllQueryResources).not.toHaveBeenCalled();
    expect(getMeetings).not.toHaveBeenCalled();
    expect(getOrgLensAccountContext).not.toHaveBeenCalled();
    expect(getWorkExperiencesForKnownUser).not.toHaveBeenCalled();
  });

  it('fails closed when the access check itself reports no membership', async () => {
    checkSingleAccess.mockResolvedValue(false);
    await expect(service.getCompanies(req, 'p1')).rejects.toBeDefined();
  });

  it('returns one row per company across the three sources with every source listed', async () => {
    setUpstream({
      committeeMembers: [{ organization: { name: 'Acme Corp', id: ACCT_1 } }],
      listMembers: [{ organization: 'acme corp ' }, { organization: 'ACME, Inc.' }],
      meetings: [meeting('m1', '2026-11-01T00:00:00Z')],
      participants: { m1: [{ org_name: 'Acme Corp', is_attended: true }] },
    });

    const result = await service.getCompanies(req, 'p1');

    expect(result.rows).toHaveLength(1);
    expect(result.rows[0]).toMatchObject({
      name: 'Acme Corp',
      found_in: ['committee', 'meetings', 'mailing_list'],
      mailing_list_subscribers: 2,
      meetings_attended: 1,
    });
  });

  it('keeps a name that differs beyond punctuation and legal suffixes as its own row', async () => {
    setUpstream({
      committeeMembers: [{ organization: { name: 'Acme Corp', id: ACCT_1 } }],
      listMembers: [{ organization: 'Acme Technologies' }],
    });

    const result = await service.getCompanies(req, 'p1');

    expect(result.rows.map((row) => row.name).sort()).toEqual(['Acme Corp', 'Acme Technologies']);
  });

  it('merges a name-only record and an account-id record of the same company, whichever is read first', async () => {
    setUpstream({
      committeeMembers: [{ organization: { name: 'Acme' } }, { organization: { name: 'Acme', id: ACCT_1 } }],
      listMembers: [{ organization: 'Acme' }],
      meetings: [meeting('m1', '2026-11-01T00:00:00Z')],
      participants: { m1: [{ org_name: 'Acme', is_attended: true }] },
      accounts: [{ accountId: ACCT_1, isMember: true, membershipTierDisplayName: 'Premier' }],
    });

    const { rows } = await service.getCompanies(req, 'p1');

    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      found_in: ['committee', 'meetings', 'mailing_list'],
      mailing_list_subscribers: 1,
      meetings_attended: 1,
      lf_membership: 'member',
    });
  });

  it('never merges two different account ids that share a name', async () => {
    setUpstream({ committeeMembers: [{ organization: { name: 'Acme', id: ACCT_1 } }, { organization: { name: 'Acme', id: ACCT_2 } }] });

    const { rows } = await service.getCompanies(req, 'p1');

    expect(rows).toHaveLength(2);
  });

  it('treats the v1 placeholder account id as name-only, so it never collapses differently named companies', async () => {
    setUpstream({
      committeeMembers: [{ organization: { name: 'Acme', id: '0014100001NrJWnAAN' } }, { organization: { name: 'Globex', id: '0014100001NrJWn' } }],
    });

    const { rows } = await service.getCompanies(req, 'p1');

    expect(rows.map((row) => row.name).sort()).toEqual(['Acme', 'Globex']);
    expect(getOrgLensAccountContext).not.toHaveBeenCalled();
  });

  it('keeps name-only evidence apart when two accounts share a name, in either order', async () => {
    setUpstream({
      committeeMembers: [{ organization: { name: 'Acme' } }, { organization: { name: 'Acme', id: ACCT_1 } }, { organization: { name: 'Acme', id: ACCT_2 } }],
      meetings: [meeting('m1', '2026-11-01T00:00:00Z')],
      participants: { m1: [{ org_name: 'Acme', is_attended: true }] },
    });

    const { rows } = await service.getCompanies(req, 'p1');

    expect(rows).toHaveLength(3);
    expect(rows.filter((row) => row.meetings_attended > 0)).toHaveLength(1);
    expect(rows.filter((row) => row.meetings_attended > 0)[0].key).toBe('name:acme');
  });

  it('counts a person once when subscribed to several project lists', async () => {
    setUpstream({
      listMembers: [
        { organization: 'Acme', email: 'one@example.test' },
        { organization: 'Acme', email: 'ONE@example.test' },
        { organization: 'Acme', email: 'two@example.test' },
      ],
    });

    const { rows } = await service.getCompanies(req, 'p1');

    expect(rows[0].mailing_list_subscribers).toBe(2);
    expect(JSON.stringify(rows)).not.toContain('@');
  });

  it('does not count a pending subscription as a subscriber', async () => {
    setUpstream({
      listMembers: [
        { organization: 'Acme', email: 'one@example.test', status: 'normal' },
        { organization: 'Globex', email: 'two@example.test', status: 'pending' },
        { organization: 'Initech', email: 'three@example.test', status: '' },
      ],
    });

    const { rows } = await service.getCompanies(req, 'p1');

    expect(rows.map((row) => row.name).sort()).toEqual(['Acme', 'Initech']);
  });

  it('reads every page of past meetings before choosing the latest six', async () => {
    getMeetings
      .mockResolvedValueOnce({ data: [meeting('old', '2026-01-01T00:00:00Z')], page_token: 'next' })
      .mockResolvedValueOnce({ data: [meeting('new', '2026-12-01T00:00:00Z')], page_token: undefined });
    getPastMeetingParticipants.mockImplementation(async (_req: unknown, id: string) => (id === 'new' ? [{ org_name: 'Acme', is_attended: true }] : []));

    const { rows, meetings_window } = await service.getCompanies(req, 'p1');

    expect(getMeetings).toHaveBeenCalledTimes(2);
    expect(meetings_window).toBe(2);
    expect(rows[0].meetings_attended).toBe(1);
  });

  it('fails instead of ranking a partial list when pagination repeats a token', async () => {
    getMeetings.mockResolvedValue({ data: [meeting('m1', '2026-11-01T00:00:00Z')], page_token: 'same' });

    await expect(service.getCompanies(req, 'p1')).rejects.toThrow(/repeated/);
  });

  it('picks the latest six meetings from start_time when scheduled_start_time is absent', async () => {
    const meetings = Array.from({ length: 8 }, (_, index) => ({
      id: `m${index}`,
      meeting_and_occurrence_id: `m${index}`,
      start_time: `2026-0${index + 1}-01T00:00:00Z`,
    }));
    setUpstream({
      meetings: meetings as never,
      participants: { m7: [{ org_name: 'Acme', is_attended: true }], m0: [{ org_name: 'Old Co', is_attended: true }] },
    });

    const { rows } = await service.getCompanies(req, 'p1');

    expect(rows.map((row) => row.name)).toEqual(['Acme']);
  });

  it('folds name variants of one company into its account row, whatever the source', async () => {
    setUpstream({
      committeeMembers: [{ organization: { name: 'Umbrella', id: ACCT_1 } }, { organization: { name: 'Umbrella Corporation' } }],
      listMembers: [
        { organization: 'The Umbrella Corp.', email: 'a@example.test' },
        { organization: 'UMBRELLA, Inc.', email: 'b@example.test' },
      ],
      meetings: [meeting('m1', '2026-11-01T00:00:00Z')],
      participants: { m1: [{ org_name: 'Umbrella Corporation', is_attended: true }] },
      accounts: [{ accountId: ACCT_1, isMember: true, membershipTierDisplayName: 'Premier' }],
    });

    const { rows } = await service.getCompanies(req, 'p1');

    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      name: 'Umbrella',
      mailing_list_subscribers: 2,
      meetings_attended: 1,
      lf_membership: 'member',
      membership_level: 'Premier',
    });
  });

  it('treats an id that is not SFID-shaped as name-only and never looks it up', async () => {
    setUpstream({ committeeMembers: [{ organization: { name: 'Acme', id: '123e4567-e89b-12d3-a456-426614174000' } }] });

    const { rows } = await service.getCompanies(req, 'p1');

    expect(rows[0].key).toBe('name:acme');
    expect(getOrgLensAccountContext).not.toHaveBeenCalled();
  });

  it('looks accounts up by their 18-character form and matches the result back to a 15-character id', async () => {
    setUpstream({
      committeeMembers: [{ organization: { name: 'Acme', id: '001000000000000' } }],
      accounts: [{ accountId: '001000000000000AAA', isMember: true, membershipTierDisplayName: 'General' }],
    });

    const { rows } = await service.getCompanies(req, 'p1');

    expect(getOrgLensAccountContext).toHaveBeenCalledWith(['001000000000000AAA']);
    expect(rows[0]).toMatchObject({ lf_membership: 'member', membership_level: 'General' });
  });

  it('keeps Member when a participant flag is false or absent, and when only the flag says Member', async () => {
    setUpstream({
      committeeMembers: [{ organization: { name: 'Acme', id: ACCT_1 } }],
      meetings: [meeting('m1', '2026-11-01T00:00:00Z'), meeting('m2', '2026-11-02T00:00:00Z')],
      participants: {
        m1: [
          { org_name: 'Acme', is_attended: true, org_is_member: false },
          { org_name: 'Globex', is_attended: true, org_is_member: true },
        ],
        m2: [
          { org_name: 'Acme', is_attended: true },
          { org_name: 'Globex', is_attended: true, org_is_member: false },
        ],
      },
      accounts: [{ accountId: ACCT_1, isMember: true, membershipTierDisplayName: 'Premier' }],
    });

    const { rows } = await service.getCompanies(req, 'p1');

    expect(rows.find((row) => row.name === 'Acme')).toMatchObject({ lf_membership: 'member', membership_level: 'Premier' });
    expect(rows.find((row) => row.name === 'Globex')).toMatchObject({ lf_membership: 'member' });
  });

  it('treats a name used by two accounts as ambiguous even when one account uses it as an alias', async () => {
    setUpstream({
      committeeMembers: [
        { organization: { name: 'Acme Holdings', id: ACCT_1 } },
        { organization: { name: 'Acme', id: ACCT_1 } },
        { organization: { name: 'Acme', id: ACCT_2 } },
      ],
      listMembers: [{ organization: 'Acme', email: 'a@example.test' }],
    });

    const { rows } = await service.getCompanies(req, 'p1');

    expect(rows.filter((row) => row.mailing_list_subscribers > 0).map((row) => row.key)).toEqual(['name:acme']);
  });

  it('keeps counts consistent with the rows', async () => {
    setUpstream({
      committeeMembers: [{ organization: { name: 'Acme', id: ACCT_1 } }, { organization: { name: 'Globex' } }],
      listMembers: [{ organization: 'Initech' }],
      meetings: [meeting('m1', '2026-11-01T00:00:00Z')],
      participants: {
        m1: [
          { org_name: 'Globex', is_attended: true },
          { org_name: 'Hooli', is_attended: false },
        ],
      },
      accounts: [{ accountId: ACCT_1, isMember: true, membershipTierDisplayName: 'Premier' }],
    });

    const { rows, counts } = await service.getCompanies(req, 'p1');

    expect(counts).toEqual({
      companies: rows.length,
      on_mailing_list: rows.filter((row) => row.mailing_list_subscribers > 0).length,
      attending_meetings: rows.filter((row) => row.meetings_attended > 0).length,
      lf_members: rows.filter((row) => row.lf_membership === 'member').length,
    });
    expect(counts).toEqual({ companies: 3, on_mailing_list: 1, attending_meetings: 1, lf_members: 1 });
    expect(rows.find((row) => row.name === 'Hooli')).toBeUndefined();
  });

  it('maps membership to member with a level, and everything else to unknown', async () => {
    setUpstream({
      committeeMembers: [{ organization: { name: 'Acme', id: ACCT_1 } }, { organization: { name: 'Globex', id: ACCT_2 } }],
      accounts: [
        { accountId: ACCT_1, isMember: true, membershipTierDisplayName: 'Premier' },
        { accountId: ACCT_2, isMember: false, membershipTierDisplayName: null },
      ],
    });

    const { rows } = await service.getCompanies(req, 'p1');

    expect(rows.find((row) => row.name === 'Acme')).toMatchObject({ lf_membership: 'member', membership_level: 'Premier' });
    expect(rows.find((row) => row.name === 'Globex')).toMatchObject({ lf_membership: 'unknown', membership_level: null });
  });

  it('leaves membership unknown when the warehouse read fails, without failing the list', async () => {
    setUpstream({ committeeMembers: [{ organization: { name: 'Acme', id: ACCT_1 } }] });
    getOrgLensAccountContext.mockRejectedValue(new Error('warehouse down'));

    const { rows } = await service.getCompanies(req, 'p1');

    expect(rows).toHaveLength(1);
    expect(rows[0].lf_membership).toBe('unknown');
    expect(logger.warning).toHaveBeenCalled();
  });

  it('counts a company once per meeting it attended, over only the last six meetings', async () => {
    const meetings = Array.from({ length: 8 }, (_, index) => meeting(`m${index}`, `2026-0${index + 1}-01T00:00:00Z`));
    const participants = Object.fromEntries(
      meetings.map((m) => [
        m.id,
        [
          { org_name: 'Acme', is_attended: true },
          { org_name: 'Acme', is_attended: true },
        ],
      ])
    );
    setUpstream({ meetings, participants });

    const { rows, meetings_window } = await service.getCompanies(req, 'p1');

    expect(meetings_window).toBe(6);
    expect(rows[0].meetings_attended).toBe(6);
    expect(getPastMeetingParticipants).toHaveBeenCalledTimes(6);
    expect(getPastMeetingParticipants).not.toHaveBeenCalledWith(req, 'm0', true);
  });

  it('reads participants once per meeting, never per company', async () => {
    setUpstream({
      meetings: [meeting('m1', '2026-11-01T00:00:00Z')],
      participants: { m1: ['A', 'B', 'C', 'D'].map((orgName) => ({ org_name: orgName, is_attended: true })) },
    });

    await service.getCompanies(req, 'p1');

    expect(getPastMeetingParticipants).toHaveBeenCalledTimes(1);
  });

  it('returns names and counts only', async () => {
    setUpstream({ committeeMembers: [{ organization: { name: 'Acme' } }] });
    const { rows } = await service.getCompanies(req, 'p1');
    expect(Object.keys(rows[0]).sort()).toEqual([
      'found_in',
      'key',
      'lf_membership',
      'mailing_list_subscribers',
      'meetings_attended',
      'membership_level',
      'name',
    ]);
  });

  describe('formation markers in project settings', () => {
    const setMarkers = (data: Record<string, unknown> | null): void => {
      proxyRequest.mockResolvedValue({ resources: data ? [{ type: 'project_settings', id: 'p1', data }] : [] });
    };

    it('reads only the marked committee and mailing list when the settings name them', async () => {
      getCommittees.mockResolvedValue([{ uid: 'c1' }, { uid: 'c2' }]);
      getCommitteeMembers.mockImplementation(async (_req: unknown, uid: string) => [{ organization: { name: uid === 'c2' ? 'Formation Co' : 'Other Co' } }]);
      fetchAllQueryResources.mockResolvedValue([{ uid: 'l1' }, { uid: 'l2' }]);
      getListMembers.mockImplementation(async (_req: unknown, uid: string) => [{ organization: uid === 'l2' ? 'Formation Co' : 'Other Co' }]);
      setMarkers({ formation_committee_uid: 'c2', formation_mailing_list_uid: 'l2' });

      const result = await service.getCompanies(req, 'p1');

      expect(getCommitteeMembers).toHaveBeenCalledTimes(1);
      expect(getCommitteeMembers.mock.calls[0][1]).toBe('c2');
      expect(getListMembers).toHaveBeenCalledTimes(1);
      expect(getListMembers.mock.calls[0][1]).toBe('l2');
      expect(result.rows.map((row) => row.name)).toEqual(['Formation Co']);
      expect(proxyRequest).toHaveBeenCalledWith(
        req,
        'LFX_V2_SERVICE',
        '/query/resources',
        'GET',
        expect.objectContaining({ type: 'project_settings', filters_or: ['uid:p1'] })
      );
    });

    it('uses every committee and list when the settings carry no markers', async () => {
      getCommittees.mockResolvedValue([{ uid: 'c1' }, { uid: 'c2' }]);
      getCommitteeMembers.mockResolvedValue([]);
      fetchAllQueryResources.mockResolvedValue([{ uid: 'l1' }, { uid: 'l2' }]);
      getListMembers.mockResolvedValue([]);
      setMarkers({ formation_committee_uid: '', formation_mailing_list_uid: null });

      await service.getCompanies(req, 'p1');

      expect(getCommitteeMembers).toHaveBeenCalledTimes(2);
      expect(getListMembers).toHaveBeenCalledTimes(2);
    });

    it('narrows each source independently', async () => {
      getCommittees.mockResolvedValue([{ uid: 'c1' }, { uid: 'c2' }]);
      getCommitteeMembers.mockResolvedValue([]);
      fetchAllQueryResources.mockResolvedValue([{ uid: 'l1' }, { uid: 'l2' }]);
      getListMembers.mockResolvedValue([]);
      setMarkers({ formation_committee_uid: 'c1' });

      await service.getCompanies(req, 'p1');

      expect(getCommitteeMembers).toHaveBeenCalledTimes(1);
      expect(getListMembers).toHaveBeenCalledTimes(2);
    });

    it('falls back to everything, with a warning, when a marker matches no record on the project', async () => {
      getCommittees.mockResolvedValue([{ uid: 'c1' }, { uid: 'c2' }]);
      getCommitteeMembers.mockResolvedValue([]);
      setMarkers({ formation_committee_uid: 'not-on-this-project' });

      await service.getCompanies(req, 'p1');

      expect(getCommitteeMembers).toHaveBeenCalledTimes(2);
      expect(logger.warning).toHaveBeenCalledWith(req, 'get_formation_companies', expect.stringContaining('Marked formation record not found'), {
        kind: 'committee',
      });
    });

    it('falls back to everything and still returns the list when the settings read fails', async () => {
      getCommittees.mockResolvedValue([{ uid: 'c1' }, { uid: 'c2' }]);
      getCommitteeMembers.mockResolvedValue([{ organization: { name: 'Acme Corp' } }]);
      proxyRequest.mockRejectedValue(new Error('query-service down'));

      const result = await service.getCompanies(req, 'p1');

      expect(getCommitteeMembers).toHaveBeenCalledTimes(2);
      expect(result.rows.map((row) => row.name)).toEqual(['Acme Corp']);
      expect(logger.warning).toHaveBeenCalledWith(
        req,
        'get_formation_companies',
        expect.stringContaining('Formation markers lookup failed'),
        expect.anything()
      );
    });
  });

  describe('company inferred from the email domain (#7794)', () => {
    const DOMAINS = { 'acme-motors.example': { id: 'cdp-acme', name: 'Acme Motors' }, 'globex.example': { id: 'cdp-globex', name: 'Globex' } };

    it('counts people with no company under their domain, across all three sources, marked From email domain', async () => {
      setUpstream({
        committeeMembers: [{ email: 'a@acme-motors.example' }],
        listMembers: [{ email: 'b@acme-motors.example' }, { email: 'B@acme-motors.example' }],
        meetings: [meeting('m1', '2026-11-01T00:00:00Z')],
        participants: { m1: [{ email: 'c@acme-motors.example', is_attended: true }] },
        domains: DOMAINS,
      });

      const { rows, counts } = await service.getCompanies(req, 'p1');

      expect(rows).toEqual([
        expect.objectContaining({
          key: 'name:acme motors',
          name: 'Acme Motors',
          found_in: ['committee', 'meetings', 'mailing_list', 'email_domain'],
          mailing_list_subscribers: 1,
          meetings_attended: 1,
        }),
      ]);
      expect(counts).toMatchObject({ companies: 1, on_mailing_list: 1, attending_meetings: 1 });
      expect(findOrganizationByEmailDomain).toHaveBeenCalledTimes(1);
    });

    it('looks up the registrable domain once, whatever the subdomain', async () => {
      setUpstream({ committeeMembers: [{ email: 'a@acme-motors.example' }, { email: 'b@eng.acme-motors.example' }], domains: DOMAINS });

      await service.getCompanies(req, 'p1');

      expect(findOrganizationByEmailDomain).toHaveBeenCalledTimes(1);
      expect(findOrganizationByEmailDomain).toHaveBeenCalledWith(req, 'acme-motors.example');
    });

    it('adds nothing for a domain CDP does not know', async () => {
      setUpstream({ committeeMembers: [{ email: 'a@unknown.example' }], domains: DOMAINS });

      await expect(service.getCompanies(req, 'p1')).resolves.toMatchObject({ rows: [] });
      expect(findOrganizationByEmailDomain).toHaveBeenCalledWith(req, 'unknown.example');
    });

    it('never looks up a free-mail or relay domain, or a missing or malformed address', async () => {
      setUpstream({
        committeeMembers: [
          { email: 'a@gmail.example' },
          { email: 'b@outlook.example' },
          // Built from parts: these are public consumer and alias domains, which fixtures otherwise may not spell as addresses.
          ...['comcast.net', 'linux.com'].map((domain) => ({ email: ['d', domain].join('@') })),
          ...Array.from(FORMATION_COMPANIES_RELAY_EMAIL_DOMAINS, (domain) => ({ email: `c@${domain}` })),
          { email: '' },
          { email: 'no-domain' },
          {},
        ],
      });

      await expect(service.getCompanies(req, 'p1')).resolves.toMatchObject({ rows: [] });
      expect(findOrganizationByEmailDomain).not.toHaveBeenCalled();
    });

    it('keeps the list when a lookup fails, and logs counts only', async () => {
      setUpstream({
        committeeMembers: [{ email: 'a@acme-motors.example' }, { email: 'b@globex.example' }, { organization: { name: 'Initech' } }],
        domains: DOMAINS,
      });
      findOrganizationByEmailDomain.mockImplementation(async (_req: unknown, domain: string) => {
        if (domain === 'acme-motors.example') throw new Error('cdp down');
        return DOMAINS['globex.example'];
      });

      const { rows } = await service.getCompanies(req, 'p1');

      expect(rows.map((row) => row.name)).toEqual(['Globex', 'Initech']);
      expect(logger.warning).toHaveBeenCalledWith(req, 'get_formation_companies', expect.any(String), {
        domain_count: 2,
        failed_count: 1,
        skipped_count: 0,
      });
    });

    it('stops starting lookups once the time budget is spent', async () => {
      const now = vi.spyOn(Date, 'now').mockReturnValue(0);
      setUpstream({ committeeMembers: Array.from({ length: 10 }, (_, index) => ({ email: `a@company-${index}.example` })) });
      findOrganizationByEmailDomain.mockImplementation(async () => {
        now.mockReturnValue(FORMATION_COMPANIES_DOMAIN_LOOKUP_BUDGET_MS);
        return null;
      });

      await service.getCompanies(req, 'p1');
      now.mockRestore();

      expect(findOrganizationByEmailDomain.mock.calls.length).toBeLessThan(10);
      expect(logger.warning).toHaveBeenCalledWith(req, 'get_formation_companies', expect.any(String), expect.objectContaining({ domain_count: 10 }));
    });

    it('counts a person with a company under it, never under their domain', async () => {
      setUpstream({
        committeeMembers: [{ organization: { name: 'Initech' }, email: 'a@acme-motors.example' }],
        listMembers: [{ email: 'A@acme-motors.example' }],
        meetings: [meeting('m1', '2026-11-01T00:00:00Z')],
        participants: { m1: [{ email: 'a@acme-motors.example', is_attended: true }] },
        domains: DOMAINS,
      });

      const { rows } = await service.getCompanies(req, 'p1');

      expect(rows).toEqual([expect.objectContaining({ name: 'Initech', found_in: ['committee', 'meetings', 'mailing_list'], mailing_list_subscribers: 1 })]);
      expect(findOrganizationByEmailDomain).not.toHaveBeenCalled();
    });

    it('infers nothing for a person recorded under two different companies', async () => {
      setUpstream({
        committeeMembers: [
          { organization: { name: 'Initech' }, email: 'a@acme-motors.example' },
          { organization: { name: 'Hooli' }, email: 'a@acme-motors.example' },
        ],
        listMembers: [{ email: 'a@acme-motors.example' }],
        domains: DOMAINS,
      });

      const { rows } = await service.getCompanies(req, 'p1');

      expect(rows.map((row) => [row.name, row.mailing_list_subscribers])).toEqual([
        ['Hooli', 0],
        ['Initech', 0],
      ]);
    });

    it('infers nothing for a person recorded under two accounts that share a name', async () => {
      setUpstream({
        committeeMembers: [
          { organization: { name: 'Initech', id: ACCT_1 }, email: 'a@acme-motors.example' },
          { organization: { name: 'Initech', id: ACCT_2 }, email: 'a@acme-motors.example' },
        ],
        listMembers: [{ email: 'a@acme-motors.example' }],
        domains: DOMAINS,
      });

      const { rows } = await service.getCompanies(req, 'p1');

      expect(rows.map((row) => row.mailing_list_subscribers)).toEqual([0, 0]);
      expect(findOrganizationByEmailDomain).not.toHaveBeenCalled();
    });

    it('counts a person under their account when its records spell the name differently', async () => {
      setUpstream({
        committeeMembers: [
          { organization: { name: 'Initech', id: ACCT_1 }, email: 'a@acme-motors.example' },
          { organization: { name: 'Initech Holdings', id: ACCT_1 }, email: 'a@acme-motors.example' },
        ],
        listMembers: [{ email: 'a@acme-motors.example' }],
        domains: DOMAINS,
      });

      const { rows } = await service.getCompanies(req, 'p1');

      expect(rows).toEqual([expect.objectContaining({ key: `account:${ACCT_1}`, mailing_list_subscribers: 1 })]);
    });

    it('counts a subscriber once when one account spells the company two ways', async () => {
      setUpstream({
        committeeMembers: [
          { organization: { name: 'Initech', id: ACCT_1 }, email: 'a@acme-motors.example' },
          { organization: { name: 'Initech Holdings', id: ACCT_1 }, email: 'a@acme-motors.example' },
        ],
        listMembers: [{ email: 'a@acme-motors.example' }, { organization: 'Initech Holdings', email: 'a@acme-motors.example' }],
        domains: DOMAINS,
      });

      const { rows } = await service.getCompanies(req, 'p1');

      expect(rows).toEqual([expect.objectContaining({ key: `account:${ACCT_1}`, mailing_list_subscribers: 1 })]);
    });

    it('infers nothing when a name-only record disagrees with the account record', async () => {
      setUpstream({
        committeeMembers: [{ organization: { name: 'Initech', id: ACCT_1 }, email: 'a@acme-motors.example' }],
        listMembers: [{ organization: 'Hooli', email: 'a@acme-motors.example' }, { email: 'a@acme-motors.example' }],
        domains: DOMAINS,
      });

      const { rows } = await service.getCompanies(req, 'p1');

      expect(rows.map((row) => [row.name, row.mailing_list_subscribers])).toEqual([
        ['Hooli', 1],
        ['Initech', 0],
      ]);
      expect(findOrganizationByEmailDomain).not.toHaveBeenCalled();
    });

    it('names an inferred row the same way whichever lookup finishes first', async () => {
      setUpstream({ committeeMembers: [{ email: 'a@acme-motors.example' }, { email: 'b@acme-labs.example' }] });
      findOrganizationByEmailDomain.mockImplementation(async (_req: unknown, domain: string) => {
        if (domain === 'acme-motors.example') await new Promise((resolve) => setTimeout(resolve, 5));
        return domain === 'acme-motors.example' ? { id: 'cdp-1', name: 'Acme' } : { id: 'cdp-2', name: 'Acme Inc.' };
      });

      const { rows } = await service.getCompanies(req, 'p1');

      expect(rows.map((row) => row.name)).toEqual(['Acme']);
    });

    it('does not mark a company that any record names, and counts the inferred people in its row', async () => {
      setUpstream({
        committeeMembers: [{ organization: { name: 'Acme Motors Inc.' }, email: 'a@initech.example' }],
        listMembers: [{ email: 'b@acme-motors.example' }, { email: 'c@globex.example' }],
        domains: DOMAINS,
      });

      const { rows } = await service.getCompanies(req, 'p1');

      expect(rows.map((row) => [row.name, row.found_in])).toEqual([
        ['Acme Motors Inc.', ['committee', 'mailing_list']],
        ['Globex', ['mailing_list', 'email_domain']],
      ]);
    });

    it('keys the row on the account behind the domain match, so membership resolves and same-name records join', async () => {
      setUpstream({
        committeeMembers: [{ email: 'a@acme-motors.example' }],
        listMembers: [{ organization: 'Acme Motors', email: 'b@initech.example' }],
        domains: DOMAINS,
        cdpAccounts: { 'cdp-acme': ACCT_1 },
        accounts: [{ accountId: ACCT_1, isMember: true, membershipTierDisplayName: 'Premier' }],
      });

      const { rows } = await service.getCompanies(req, 'p1');

      expect(rows).toEqual([
        expect.objectContaining({ key: `account:${ACCT_1}`, found_in: ['committee', 'mailing_list'], lf_membership: 'member', membership_level: 'Premier' }),
      ]);
    });

    it('joins the account row a record already uses for that name instead of opening a second one', async () => {
      setUpstream({
        committeeMembers: [{ organization: { name: 'Acme Motors', id: ACCT_1 } }, { email: 'a@acme-motors.example' }],
        domains: DOMAINS,
        cdpAccounts: { 'cdp-acme': ACCT_2 },
      });

      const { rows } = await service.getCompanies(req, 'p1');

      expect(rows.map((row) => row.key)).toEqual([`account:${ACCT_1}`]);
    });

    it('keeps the matched account when it is one of two that records use for the name', async () => {
      setUpstream({
        committeeMembers: [
          { organization: { name: 'Acme Motors', id: ACCT_1 } },
          { organization: { name: 'Acme Motors', id: ACCT_2 } },
          { email: 'a@acme-motors.example' },
        ],
        domains: DOMAINS,
        cdpAccounts: { 'cdp-acme': ACCT_1 },
      });

      const { rows } = await service.getCompanies(req, 'p1');

      expect(rows.map((row) => row.key).sort()).toEqual([`account:${ACCT_1}`, `account:${ACCT_2}`]);
    });

    it('gives the account read a warehouse timeout, so a stalled statement is cancelled', async () => {
      setUpstream({ committeeMembers: [{ email: 'a@acme-motors.example' }], domains: DOMAINS });

      await service.getCompanies(req, 'p1');

      expect(getOrgLensAccountContextByCdevOrgId).toHaveBeenCalledWith('cdp-acme', CDP_LOOKUP_TIMEOUT_MS);
    });

    it('stops waiting for a stalled account read and keys the row by name', async () => {
      vi.useFakeTimers();
      setUpstream({ committeeMembers: [{ email: 'a@acme-motors.example' }], domains: DOMAINS });
      getOrgLensAccountContextByCdevOrgId.mockReturnValue(new Promise(() => undefined));

      const pending = service.getCompanies(req, 'p1');
      await vi.advanceTimersByTimeAsync(CDP_LOOKUP_TIMEOUT_MS);
      const { rows } = await pending;
      vi.useRealTimers();

      expect(rows.map((row) => row.key)).toEqual(['name:acme motors']);
    });

    it('falls back to the name when the account read fails', async () => {
      setUpstream({ committeeMembers: [{ email: 'a@acme-motors.example' }], domains: DOMAINS });
      getOrgLensAccountContextByCdevOrgId.mockRejectedValue(new Error('warehouse down'));

      const { rows } = await service.getCompanies(req, 'p1');

      expect(rows.map((row) => row.key)).toEqual(['name:acme motors']);
    });

    it('puts no email address in the response or the logs', async () => {
      setUpstream({
        committeeMembers: [{ email: 'a@acme-motors.example' }, { email: 'b@globex.example' }],
        listMembers: [{ email: 'c@acme-motors.example' }],
        domains: DOMAINS,
      });
      getOrgLensAccountContextByCdevOrgId.mockRejectedValue(new Error('warehouse down'));

      const result = await service.getCompanies(req, 'p1');

      expect(JSON.stringify(result)).not.toContain('@');
      const logged = Object.values(logger).flatMap((fn) => vi.mocked(fn).mock.calls.map((call: unknown[]) => JSON.stringify(call.slice(1))));
      expect(logged.join()).not.toContain('@');
    });
  });

  describe('company from the LFX profile (#7800)', () => {
    const DOMAINS = { 'acme-motors.example': { id: 'cdp-acme', name: 'Acme Motors' } };
    const PROFILES = { 'user-one': [{ organization: 'Vendor Corp', organizationId: 'cdp-vendor' }] };

    it('counts a member with no company on the record under their profile employer, marked From profile', async () => {
      setUpstream({
        committeeMembers: [{ email: 'a@acme-motors.example', username: 'user-one' }],
        profiles: PROFILES,
        domains: DOMAINS,
        cdpAccounts: { 'cdp-vendor': ACCT_1 },
      });

      const { rows, counts } = await service.getCompanies(req, 'p1');

      expect(rows).toEqual([expect.objectContaining({ key: `account:${ACCT_1}`, name: 'Vendor Corp', found_in: ['committee', 'profile'] })]);
      expect(counts.companies).toBe(1);
      expect(findOrganizationByEmailDomain).not.toHaveBeenCalled();
      expect(getWorkExperiencesForKnownUser).toHaveBeenCalledWith(req, 'user-one', { quiet: true, signal: expect.any(AbortSignal) });
    });

    it('lets the record organization win, without reading the profile', async () => {
      setUpstream({ committeeMembers: [{ organization: { name: 'Initech' }, email: 'a@acme-motors.example', username: 'user-one' }], profiles: PROFILES });

      const { rows } = await service.getCompanies(req, 'p1');

      expect(rows).toEqual([expect.objectContaining({ name: 'Initech', found_in: ['committee'] })]);
      expect(getWorkExperiencesForKnownUser).not.toHaveBeenCalled();
    });

    it('counts the same person once across sources, under the profile employer', async () => {
      setUpstream({
        committeeMembers: [{ email: 'a@acme-motors.example', username: 'user-one' }],
        listMembers: [{ email: 'A@acme-motors.example' }],
        meetings: [meeting('m1', '2026-11-01T00:00:00Z')],
        participants: { m1: [{ email: 'a@acme-motors.example', is_attended: true }] },
        profiles: PROFILES,
        domains: DOMAINS,
      });

      const { rows } = await service.getCompanies(req, 'p1');

      expect(rows).toEqual([
        expect.objectContaining({
          name: 'Vendor Corp',
          found_in: ['committee', 'meetings', 'mailing_list', 'profile'],
          mailing_list_subscribers: 1,
          meetings_attended: 1,
        }),
      ]);
    });

    it('falls back to the email domain when the profile names no current employer', async () => {
      setUpstream({
        committeeMembers: [{ email: 'a@acme-motors.example', username: 'user-one' }],
        profiles: { 'user-one': [{ organization: 'Old Co', endDate: 'Mar 2025' }] },
        domains: DOMAINS,
      });

      const { rows } = await service.getCompanies(req, 'p1');

      expect(rows).toEqual([expect.objectContaining({ name: 'Acme Motors', found_in: ['committee', 'email_domain'] })]);
    });

    it('does not read a cached profile again, but retries a failed read', async () => {
      setUpstream({ committeeMembers: [{ username: 'user-one' }, { username: 'user-two' }], profiles: PROFILES });
      getWorkExperiencesForKnownUser.mockRejectedValueOnce(new Error('cdp down'));

      await service.getCompanies(req, 'p1');
      await service.getCompanies(req, 'p1');

      expect(getWorkExperiencesForKnownUser.mock.calls.map((call) => call[1])).toEqual(['user-one', 'user-two', 'user-one']);
    });

    it('reads no profile for a member without a username', async () => {
      setUpstream({ committeeMembers: [{ email: 'a@acme-motors.example' }], domains: DOMAINS });

      await service.getCompanies(req, 'p1');

      expect(getWorkExperiencesForKnownUser).not.toHaveBeenCalled();
    });

    it('keeps the list when a profile read fails, and logs counts only', async () => {
      setUpstream({ committeeMembers: [{ email: 'a@acme-motors.example', username: 'user-one' }], domains: DOMAINS });
      getWorkExperiencesForKnownUser.mockRejectedValue(new Error('cdp down for user-one'));

      const { rows } = await service.getCompanies(req, 'p1');

      expect(rows).toEqual([expect.objectContaining({ name: 'Acme Motors', found_in: ['committee', 'email_domain'] })]);
      expect(logger.warning).toHaveBeenCalledWith(req, 'get_formation_companies', expect.any(String), {
        profile_count: 1,
        failed_count: 1,
        skipped_count: 0,
      });
    });

    it('stops waiting for a stalled profile read', async () => {
      vi.useFakeTimers();
      setUpstream({ committeeMembers: [{ email: 'a@acme-motors.example', username: 'user-one' }], domains: DOMAINS });
      getWorkExperiencesForKnownUser.mockReturnValue(new Promise(() => undefined));

      const pending = service.getCompanies(req, 'p1');
      await vi.advanceTimersByTimeAsync(CDP_LOOKUP_TIMEOUT_MS);
      const { rows } = await pending;
      vi.useRealTimers();

      expect(rows.map((row) => row.name)).toEqual(['Acme Motors']);
    });

    it('stops starting profile reads once the time budget is spent', async () => {
      const now = vi.spyOn(Date, 'now').mockReturnValue(0);
      setUpstream({ committeeMembers: Array.from({ length: 10 }, (_, index) => ({ username: `user-${index}` })) });
      getWorkExperiencesForKnownUser.mockImplementation(async () => {
        now.mockReturnValue(FORMATION_COMPANIES_PROFILE_LOOKUP_BUDGET_MS);
        return [];
      });

      await service.getCompanies(req, 'p1');
      now.mockRestore();

      expect(getWorkExperiencesForKnownUser.mock.calls.length).toBeLessThan(10);
    });

    it('reads every profile before any account lookup, and looks each company up once', async () => {
      const usernames = Array.from({ length: 5 }, (_, index) => `user-${index}`);
      setUpstream({
        committeeMembers: usernames.map((username) => ({ username })),
        profiles: Object.fromEntries(usernames.map((username) => [username, [{ organization: 'Vendor Corp', organizationId: 'cdp-9' }]])),
      });

      await service.getCompanies(req, 'p1');

      expect(getOrgLensAccountContextByCdevOrgId).toHaveBeenCalledTimes(1);
      expect(getOrgLensAccountContextByCdevOrgId.mock.invocationCallOrder[0]).toBeGreaterThan(
        Math.max(...getWorkExperiencesForKnownUser.mock.invocationCallOrder)
      );
    });

    it('starts no CDP read when the cache read outlasts the budget, and caches nothing', async () => {
      const now = vi.spyOn(Date, 'now').mockReturnValue(0);
      onProfileCacheRead.mockImplementationOnce(() => now.mockReturnValue(FORMATION_COMPANIES_PROFILE_LOOKUP_BUDGET_MS));
      setUpstream({ committeeMembers: [{ username: 'user-one' }], profiles: PROFILES });

      await service.getCompanies(req, 'p1');
      now.mockRestore();

      expect(getWorkExperiencesForKnownUser).not.toHaveBeenCalled();
      expect(profileCache.size).toBe(0);
      expect(logger.warning).toHaveBeenCalledWith(req, 'get_formation_companies', expect.any(String), {
        profile_count: 1,
        failed_count: 0,
        skipped_count: 1,
      });
    });

    it('puts no username or email address in the response or the logs', async () => {
      setUpstream({
        committeeMembers: [{ email: 'a@acme-motors.example', username: 'user-one' }, { username: 'user-two' }],
        profiles: PROFILES,
      });
      getOrgLensAccountContextByCdevOrgId.mockRejectedValue(new Error('warehouse down'));

      const result = await service.getCompanies(req, 'p1');

      const logged = Object.values(logger).flatMap((fn) => vi.mocked(fn).mock.calls.map((call: unknown[]) => JSON.stringify(call.slice(1))));
      expect(JSON.stringify(result) + logged.join()).not.toMatch(/@|user-(one|two)/);
    });
  });
});
