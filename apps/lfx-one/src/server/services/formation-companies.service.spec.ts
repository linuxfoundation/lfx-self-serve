// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import '@angular/compiler';

import {
  CDP_LOOKUP_TIMEOUT_MS,
  FORMATION_COMPANIES_DOMAIN_LOOKUP_BUDGET_MS,
  FORMATION_COMPANIES_DOMAIN_LOOKUP_CONCURRENCY,
  FORMATION_COMPANIES_ENROLLMENT_READ_BUDGET_MS,
  FORMATION_COMPANIES_PROFILE_LOOKUP_BUDGET_MS,
  FORMATION_COMPANIES_RELAY_EMAIL_DOMAINS,
  FORMATION_LF_ACCOUNT_ID,
  FORMATION_TEAM_REQUIRED_CODE,
  VALKEY_CACHE,
} from '@lfx-one/shared/constants';
import type { Request } from 'express';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const checkSingleAccess = vi.fn();
const getCommittees = vi.fn();
const getCommitteeMembers = vi.fn();
const getListMembers = vi.fn();
const getMeetings = vi.fn();
const getPastMeetingParticipants = vi.fn();
const getOrgLensAccountContext = vi.fn();
const getOrgLensAccountContextByCdevOrgId = vi.fn();
const findOrganizationByEmailDomain = vi.fn();
const proxyRequest = vi.fn();
const getWorkExperiencesForKnownUser = vi.fn();
const showsCompanyPublicly = vi.fn();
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
vi.mock('./public-profile.service', () => ({
  PublicProfileService: class {
    public showsCompanyPublicly = (...args: unknown[]) => showsCompanyPublicly(...args);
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

/** The query-service index by resource type; a type with no entry returns nothing. */
const index = new Map<string, (query: Record<string, unknown>) => Promise<{ resources: { id?: string; data: unknown }[]; page_token?: string }>>();

function setIndex(type: string, data: unknown[]): void {
  index.set(type, async () => ({ resources: data.map((entry) => ({ data: entry })) }));
}

function failIndex(type: string, error: unknown = new Error('query-service down')): void {
  index.set(type, async () => {
    throw error;
  });
}

/** Account documents as query-service returns them: the account id is on the wrapper id. Only ids asked for come back. */
function setOrgs(orgs: Record<string, boolean>): void {
  index.set('b2b_org', async (query) => ({
    resources: (query['tags'] as string[])
      .map((tag) => tag.replace('b2b_org_uid:', ''))
      .filter((id) => id in orgs)
      .map((id) => ({ id: `b2b_org:${id}`, data: { is_member: orgs[id] } })),
  }));
}

const queriesFor = (type: string): Record<string, unknown>[] =>
  proxyRequest.mock.calls.map((call) => call[4] as Record<string, unknown>).filter((query) => query['type'] === type);

function setUpstream(opts: {
  committeeMembers?: { organization?: { name: string; id?: string }; email?: string; username?: string }[];
  /** Work history per LFID username; any other username has none. */
  profiles?: Record<string, { organization: string; organizationId?: string; startDate?: string; endDate?: string; needsReview?: boolean }[]>;
  listMembers?: { organization?: string; email?: string; status?: string }[];
  meetings?: ReturnType<typeof meeting>[];
  participants?: Record<string, { org_name?: string; email?: string; is_attended: boolean; org_is_member?: boolean }[]>;
  accounts?: { accountId: string; accountName?: string; isMember: boolean; membershipTierDisplayName: string | null }[];
  /** CDP company per email domain; any other domain is a miss. */
  domains?: Record<string, { id: string; name: string; domain?: string }>;
  /** Account id (and name) behind a CDP company id; any other id has no account. */
  cdpAccounts?: Record<string, string | { accountId: string; accountName: string }>;
  /** `is_member` per account document; defaults to the flags on `accounts`. */
  orgs?: Record<string, boolean>;
  memberships?: { b2b_org_uid?: string; project_uid?: string; status?: string; purchase_date?: string }[];
  project?: { funding?: string; funding_model?: string[] };
}): void {
  index.clear();
  setIndex('groupsio_mailing_list', opts.listMembers ? [{ uid: 'l1' }] : []);
  setOrgs(opts.orgs ?? Object.fromEntries((opts.accounts ?? []).map((account) => [account.accountId, account.isMember])));
  setIndex('project_membership', opts.memberships ?? []);
  setIndex('project', [{ uid: 'p1', funding: 'Funded', funding_model: ['Membership'], ...opts.project }]);
  getCommittees.mockResolvedValue(opts.committeeMembers ? [{ uid: 'c1' }] : []);
  getCommitteeMembers.mockResolvedValue(opts.committeeMembers ?? []);
  getListMembers.mockResolvedValue(opts.listMembers ?? []);
  getMeetings.mockResolvedValue({ data: opts.meetings ?? [], page_token: undefined });
  getPastMeetingParticipants.mockImplementation(async (_req: unknown, id: string) => opts.participants?.[id] ?? []);
  getOrgLensAccountContext.mockResolvedValue(opts.accounts ?? []);
  proxyRequest.mockImplementation(async (_req: unknown, _service: unknown, _path: unknown, _method: unknown, query: Record<string, unknown>) => {
    const read = index.get(query['type'] as string);
    return read ? read(query) : { resources: [] };
  });
  getWorkExperiencesForKnownUser.mockImplementation(async (_req: unknown, username: string) =>
    (opts.profiles?.[username] ?? []).map((entry) => ({ startDate: 'Jan 2024', ...entry }))
  );
  findOrganizationByEmailDomain.mockImplementation(async (_req: unknown, domain: string) => opts.domains?.[domain] ?? null);
  getOrgLensAccountContextByCdevOrgId.mockImplementation(async (id: string) => {
    const account = opts.cdpAccounts?.[id];
    if (!account) return null;
    return typeof account === 'string' ? { accountId: account } : account;
  });
}

describe('FormationCompaniesService', () => {
  const service = new FormationCompaniesService();

  beforeEach(() => {
    vi.clearAllMocks();
    profileCache.clear();
    showsCompanyPublicly.mockResolvedValue(true);
    checkSingleAccess.mockResolvedValue(true);
    setUpstream({});
  });

  it('rejects a caller outside the formation team with 403 and makes no upstream read', async () => {
    checkSingleAccess.mockResolvedValue(false);

    await expect(service.getCompanies(req, 'p1')).rejects.toMatchObject({ code: FORMATION_TEAM_REQUIRED_CODE });

    expect(getCommittees).not.toHaveBeenCalled();
    expect(proxyRequest).not.toHaveBeenCalled();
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
      lf_membership: expect.objectContaining({ status: 'member' }),
    });
  });

  it('never merges two different account ids that share a name', async () => {
    setUpstream({ committeeMembers: [{ organization: { name: 'Acme', id: ACCT_1 } }, { organization: { name: 'Acme', id: ACCT_2 } }] });

    const { rows } = await service.getCompanies(req, 'p1');

    expect(rows).toHaveLength(2);
  });

  it('treats a record on the v1 placeholder account as having no company, so it shows no row', async () => {
    setUpstream({
      committeeMembers: [{ organization: { name: 'Acme', id: '0014100001NrJWnAAN' } }, { organization: { name: 'Globex', id: '0014100001NrJWn' } }],
    });

    const { rows, counts } = await service.getCompanies(req, 'p1');

    expect(rows).toEqual([]);
    expect(counts.companies).toBe(0);
    expect(getOrgLensAccountContext).not.toHaveBeenCalled();
  });

  it('does not list committee members recorded as having no company (#7730)', async () => {
    setUpstream({ committeeMembers: [{ organization: { name: 'Acme', id: ACCT_1 } }, { organization: { name: 'Individual - No Account' } }] });

    const { rows } = await service.getCompanies(req, 'p1');

    expect(rows.map((row) => row.name)).toEqual(['Acme']);
  });

  it('does not list meeting attendees or mailing list subscribers recorded as having no company (#7730)', async () => {
    setUpstream({
      listMembers: [{ organization: 'Individual - No Account' }, { organization: 'Acme' }],
      meetings: [meeting('m1', '2026-11-01T00:00:00Z')],
      participants: {
        m1: [
          { org_name: 'Individual - No Account', is_attended: true },
          { org_name: 'Acme', is_attended: true },
        ],
      },
    });

    const { rows } = await service.getCompanies(req, 'p1');

    expect(rows.map((row) => row.name)).toEqual(['Acme']);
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
      lf_membership: { status: 'member', level: 'Premier' },
    });
  });

  it('treats an id that is not SFID-shaped as name-only and never looks it up', async () => {
    setUpstream({ committeeMembers: [{ organization: { name: 'Acme', id: '123e4567-e89b-12d3-a456-426614174000' } }] });

    const { rows } = await service.getCompanies(req, 'p1');

    expect(rows[0].key).toBe('name:acme');
    // Only LF's own account is read, to recognise a name-only mention of it.
    expect(getOrgLensAccountContext.mock.calls).toEqual([[[FORMATION_LF_ACCOUNT_ID]]]);
  });

  it('looks accounts up by their 18-character form and matches the result back to a 15-character id', async () => {
    setUpstream({
      committeeMembers: [{ organization: { name: 'Acme', id: '001000000000000' } }],
      accounts: [{ accountId: '001000000000000AAA', isMember: true, membershipTierDisplayName: 'General' }],
    });

    const { rows } = await service.getCompanies(req, 'p1');

    expect(getOrgLensAccountContext).toHaveBeenCalledWith(['001000000000000AAA']);
    expect(rows[0]).toMatchObject({ lf_membership: { status: 'member', level: 'General' } });
  });

  it('takes membership from the account document alone, never from a participant flag or the warehouse (D1)', async () => {
    setUpstream({
      committeeMembers: [{ organization: { name: 'Acme', id: ACCT_1 } }],
      meetings: [meeting('m1', '2026-11-01T00:00:00Z')],
      participants: {
        m1: [
          { org_name: 'Acme', is_attended: true, org_is_member: true },
          { org_name: 'Globex', is_attended: true, org_is_member: true },
        ],
      },
      accounts: [{ accountId: ACCT_1, isMember: true, membershipTierDisplayName: 'Premier' }],
      orgs: { [ACCT_1]: false },
    });

    const { rows } = await service.getCompanies(req, 'p1');

    expect(rows.find((row) => row.name === 'Acme')?.lf_membership).toEqual({ status: 'not_member', level: null });
    expect(rows.find((row) => row.name === 'Globex')?.lf_membership).toEqual({ status: 'unknown', level: null });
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
      lf_members: rows.filter((row) => row.lf_membership.status === 'member').length,
      fully_signed: 0,
      not_member: 0,
    });
    expect(counts).toEqual({ companies: 3, on_mailing_list: 1, attending_meetings: 1, lf_members: 1, fully_signed: 0, not_member: 0 });
    expect(rows.find((row) => row.name === 'Hooli')).toBeUndefined();
  });

  it('maps the account flag to member or not a member, with the level for members only', async () => {
    setUpstream({
      committeeMembers: [{ organization: { name: 'Acme', id: ACCT_1 } }, { organization: { name: 'Globex', id: ACCT_2 } }],
      accounts: [
        { accountId: ACCT_1, isMember: true, membershipTierDisplayName: 'Premier' },
        { accountId: ACCT_2, isMember: false, membershipTierDisplayName: null },
      ],
    });

    const { rows } = await service.getCompanies(req, 'p1');

    expect(rows.find((row) => row.name === 'Acme')).toMatchObject({ lf_membership: { status: 'member', level: 'Premier' } });
    expect(rows.find((row) => row.name === 'Globex')).toMatchObject({ lf_membership: { status: 'not_member', level: null } });
  });

  it('keeps Member and drops only the tier when the warehouse read fails', async () => {
    setUpstream({ committeeMembers: [{ organization: { name: 'Acme', id: ACCT_1 } }], orgs: { [ACCT_1]: true } });
    getOrgLensAccountContext.mockRejectedValue(new Error('warehouse down'));

    const { rows } = await service.getCompanies(req, 'p1');

    expect(rows).toHaveLength(1);
    expect(rows[0].lf_membership).toEqual({ status: 'member', level: null });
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
      'domain_only',
      'enrollment',
      'found_in',
      'key',
      'lf_membership',
      'mailing_list_subscribers',
      'meetings_attended',
      'name',
    ]);
  });

  describe('readable names, LF staff and placeholders (#7810)', () => {
    const inferred = (name: string, account?: { accountId: string; accountName: string }) =>
      setUpstream({
        committeeMembers: [{ email: 'a@acme-motors.example' }],
        domains: { 'acme-motors.example': { id: 'cdp-acme', name, domain: 'acme-motors.example' } },
        cdpAccounts: account ? { 'cdp-acme': account } : {},
      });
    const ACCOUNT = { accountId: ACCT_1, accountName: 'Acme Motors Holdings' };

    it('prefers the CDP display name over the account name', async () => {
      inferred('Acme Motors', ACCOUNT);

      const { rows } = await service.getCompanies(req, 'p1');

      expect(rows).toEqual([expect.objectContaining({ name: 'Acme Motors', domain_only: false })]);
    });

    it.each(['acme-motors.example', 'ACME-Motors.example', 'www.acme-motors.example', '', '  '])(
      'falls back to the account name when the CDP name is %j',
      async (cdpName) => {
        inferred(cdpName, ACCOUNT);

        const { rows } = await service.getCompanies(req, 'p1');

        expect(rows).toEqual([expect.objectContaining({ key: `account:${ACCT_1}`, name: 'Acme Motors Holdings', domain_only: false })]);
      }
    );

    it.each([
      ['there is no account', 'acme-motors.example', undefined],
      ['the CDP name is empty and there is no account', '', undefined],
      ['the account name is the domain too', '', { accountId: ACCT_1, accountName: 'acme-motors.example' }],
    ])('keeps the domain, marked domain-only, when %s', async (_case, cdpName, account) => {
      inferred(cdpName, account);

      const { rows, counts } = await service.getCompanies(req, 'p1');

      expect(rows).toEqual([expect.objectContaining({ name: 'acme-motors.example', domain_only: true, found_in: ['committee', 'email_domain'] })]);
      expect(counts.companies).toBe(1);
    });

    it('never marks a company recorded on a source record as domain-only', async () => {
      setUpstream({ committeeMembers: [{ organization: { name: 'Initech' } }] });

      const { rows } = await service.getCompanies(req, 'p1');

      expect(rows[0].domain_only).toBe(false);
    });

    it('leaves the Linux Foundation account off the rows and counts, with every record that names it', async () => {
      setUpstream({
        committeeMembers: [{ organization: { name: 'The Linux Foundation', id: FORMATION_LF_ACCOUNT_ID } }, { organization: { name: 'Initech' } }],
        listMembers: [{ organization: 'Linux Foundation' }],
        meetings: [meeting('m1', '2026-11-01T00:00:00Z')],
        participants: { m1: [{ org_name: 'The Linux Foundation', is_attended: true, org_is_member: true }] },
      });

      const { rows, counts } = await service.getCompanies(req, 'p1');

      expect(rows.map((row) => row.name)).toEqual(['Initech']);
      expect(counts).toMatchObject({ companies: 1, on_mailing_list: 0, attending_meetings: 0, lf_members: 0 });
    });

    it('leaves off a name-only record that uses the Linux Foundation account name', async () => {
      setUpstream({
        listMembers: [{ organization: 'Linux Foundation' }, { organization: 'Initech' }],
        accounts: [{ accountId: FORMATION_LF_ACCOUNT_ID, accountName: 'The Linux Foundation', isMember: false, membershipTierDisplayName: null }],
      });

      const { rows, counts } = await service.getCompanies(req, 'p1');

      expect(rows.map((row) => row.name)).toEqual(['Initech']);
      expect(counts.companies).toBe(1);
      expect(getOrgLensAccountContext).toHaveBeenCalledWith([FORMATION_LF_ACCOUNT_ID]);
    });

    it('keeps the other memberships when the LF account read fails', async () => {
      setUpstream({ committeeMembers: [{ organization: { name: 'Acme', id: ACCT_1 } }, { organization: { name: 'Initech' } }] });
      getOrgLensAccountContext.mockImplementation(async (ids: string[]) => {
        if (ids.includes(FORMATION_LF_ACCOUNT_ID)) throw new Error('warehouse down');
        return [{ accountId: ACCT_1, accountName: 'Acme', isMember: true, membershipTierDisplayName: 'Premier' }];
      });

      setOrgs({ [ACCT_1]: true });

      const { rows } = await service.getCompanies(req, 'p1');

      expect(rows.find((row) => row.name === 'Acme')).toMatchObject({ lf_membership: { status: 'member', level: 'Premier' } });
      expect(rows).toHaveLength(2);
    });

    it('does not count people with an LF staff address, or look their domain up', async () => {
      // Built from parts: the LF domain is real, and fixtures otherwise spell only reserved addresses.
      const staff = (user: string, host = 'linuxfoundation.org') => [user, host].join('@');
      setUpstream({
        committeeMembers: [{ email: staff('a') }, { organization: { name: 'Initech' }, email: staff('b') }],
        listMembers: [{ email: staff('c', 'eng.linuxfoundation.org') }],
        meetings: [meeting('m1', '2026-11-01T00:00:00Z')],
        participants: { m1: [{ org_name: 'Linux Foundation', email: staff('d'), is_attended: true }] },
      });

      const { rows, counts } = await service.getCompanies(req, 'p1');

      expect(rows).toEqual([]);
      expect(counts.companies).toBe(0);
      expect(findOrganizationByEmailDomain).not.toHaveBeenCalled();
    });

    it('leaves off a domain that resolves to the Linux Foundation account', async () => {
      setUpstream({
        committeeMembers: [{ email: 'a@lf-alias.example' }],
        domains: { 'lf-alias.example': { id: 'cdp-lf', name: 'LF Alias' } },
        cdpAccounts: { 'cdp-lf': FORMATION_LF_ACCOUNT_ID },
      });

      const { rows, counts } = await service.getCompanies(req, 'p1');

      expect(rows).toEqual([]);
      expect(counts.companies).toBe(0);
    });

    it('counts nobody from a Linux Foundation domain, even when another account is recorded under the same name', async () => {
      setUpstream({
        committeeMembers: [{ organization: { name: 'LF Alias', id: ACCT_1 } }],
        listMembers: [{ email: 'a@lf-alias.example' }],
        meetings: [meeting('m1', '2026-11-01T00:00:00Z')],
        participants: { m1: [{ email: 'b@lf-alias.example', is_attended: true }] },
        domains: { 'lf-alias.example': { id: 'cdp-lf', name: 'LF Alias' } },
        cdpAccounts: { 'cdp-lf': FORMATION_LF_ACCOUNT_ID },
      });

      const { rows } = await service.getCompanies(req, 'p1');

      expect(rows).toEqual([expect.objectContaining({ key: `account:${ACCT_1}`, mailing_list_subscribers: 0, meetings_attended: 0 })]);
    });

    it('recognises the Linux Foundation account whatever the casing of an 18-character id', async () => {
      setUpstream({ committeeMembers: [{ organization: { name: 'LF Alias', id: FORMATION_LF_ACCOUNT_ID.toLowerCase() } }] });

      await expect(service.getCompanies(req, 'p1')).resolves.toMatchObject({ rows: [] });
    });

    it('does not infer a company for a person on a Linux Foundation record that has no name', async () => {
      setUpstream({
        committeeMembers: [{ organization: { name: '', id: FORMATION_LF_ACCOUNT_ID }, email: 'a@acme-motors.example' }],
        listMembers: [{ email: 'a@acme-motors.example' }],
        domains: { 'acme-motors.example': { id: 'cdp-acme', name: 'Acme Motors' } },
      });

      await expect(service.getCompanies(req, 'p1')).resolves.toMatchObject({ rows: [] });
      expect(findOrganizationByEmailDomain).not.toHaveBeenCalled();
    });

    it.each([
      ['the v1 placeholder account', { name: 'Individual - No Account', id: '0014100001NrJWnAAN' }],
      ['another no-account record', { name: 'Individual', id: '001Kc000002THcsIAG' }],
      ['the no-account name alone', { name: 'Individual - No Account' }],
      ['the no-account name with a long dash', { name: 'Individual \u2013 No Account' }],
    ])('infers the company by email domain for a person on %s', async (_case, organization) => {
      setUpstream({
        committeeMembers: [{ organization, email: 'a@acme-motors.example' }],
        listMembers: [{ organization: 'Individual - No Account', email: 'b@acme-motors.example' }],
        meetings: [meeting('m1', '2026-11-01T00:00:00Z')],
        participants: { m1: [{ org_name: 'Individual - No Account', email: 'c@acme-motors.example', is_attended: true, org_is_member: true }] },
        domains: { 'acme-motors.example': { id: 'cdp-acme', name: 'Acme Motors' } },
      });

      const { rows } = await service.getCompanies(req, 'p1');

      expect(rows).toEqual([
        expect.objectContaining({
          name: 'Acme Motors',
          found_in: expect.arrayContaining(['committee', 'meetings', 'email_domain']),
          lf_membership: { status: 'unknown', level: null },
        }),
      ]);
    });

    it('adds nothing for a domain that resolves to a placeholder company', async () => {
      inferred('Individual - No Account');

      await expect(service.getCompanies(req, 'p1')).resolves.toMatchObject({ rows: [] });
    });
  });

  describe('formation markers in project settings', () => {
    const setMarkers = (data: Record<string, unknown> | null): void => {
      setIndex('project_settings', data ? [data] : []);
    };

    it('reads only the marked committee and mailing list when the settings name them', async () => {
      getCommittees.mockResolvedValue([{ uid: 'c1' }, { uid: 'c2' }]);
      getCommitteeMembers.mockImplementation(async (_req: unknown, uid: string) => [{ organization: { name: uid === 'c2' ? 'Formation Co' : 'Other Co' } }]);
      setIndex('groupsio_mailing_list', [{ uid: 'l1' }, { uid: 'l2' }]);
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
      setIndex('groupsio_mailing_list', [{ uid: 'l1' }, { uid: 'l2' }]);
      getListMembers.mockResolvedValue([]);
      setMarkers({ formation_committee_uid: '', formation_mailing_list_uid: null });

      await service.getCompanies(req, 'p1');

      expect(getCommitteeMembers).toHaveBeenCalledTimes(2);
      expect(getListMembers).toHaveBeenCalledTimes(2);
    });

    it('narrows each source independently', async () => {
      getCommittees.mockResolvedValue([{ uid: 'c1' }, { uid: 'c2' }]);
      getCommitteeMembers.mockResolvedValue([]);
      setIndex('groupsio_mailing_list', [{ uid: 'l1' }, { uid: 'l2' }]);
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
      failIndex('project_settings');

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
        expect.objectContaining({ key: `account:${ACCT_1}`, found_in: ['committee', 'mailing_list'], lf_membership: { status: 'member', level: 'Premier' } }),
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

    it.each([
      ['is hidden', () => showsCompanyPublicly.mockResolvedValue(false)],
      ['cannot be read', () => showsCompanyPublicly.mockRejectedValue(new Error('bucket down'))],
    ])('uses the email domain, and reads no work history, when profile visibility %s', async (_label, arrange) => {
      setUpstream({ committeeMembers: [{ email: 'a@acme-motors.example', username: 'user-one' }], profiles: PROFILES, domains: DOMAINS });
      arrange();

      const { rows } = await service.getCompanies(req, 'p1');

      expect(rows).toEqual([expect.objectContaining({ name: 'Acme Motors', found_in: ['committee', 'email_domain'] })]);
      expect(getWorkExperiencesForKnownUser).not.toHaveBeenCalled();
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

    it('leaves off a person whose profile employer is LF, without falling back to their domain', async () => {
      setUpstream({
        committeeMembers: [{ email: 'a@acme-motors.example', username: 'user-one' }],
        profiles: { 'user-one': [{ organization: 'Vendor Corp', organizationId: 'cdp-lf' }] },
        cdpAccounts: { 'cdp-lf': FORMATION_LF_ACCOUNT_ID },
        domains: DOMAINS,
      });

      const { rows } = await service.getCompanies(req, 'p1');

      expect(rows).toEqual([]);
    });

    it('leaves off an LF profile employer by its name when the account lookup fails', async () => {
      setUpstream({
        committeeMembers: [{ username: 'user-one' }],
        profiles: { 'user-one': [{ organization: 'Linux Foundation', organizationId: 'cdp-lf' }] },
        accounts: [{ accountId: FORMATION_LF_ACCOUNT_ID, accountName: 'The Linux Foundation', isMember: false, membershipTierDisplayName: null }],
      });
      getOrgLensAccountContextByCdevOrgId.mockRejectedValue(new Error('warehouse down'));

      const { rows } = await service.getCompanies(req, 'p1');

      expect(rows).toEqual([]);
    });

    it('stops starting account lookups once their own budget is spent, and keys the rest by name', async () => {
      const usernames = Array.from({ length: 10 }, (_, index) => `user-${index}`);
      setUpstream({
        committeeMembers: usernames.map((username) => ({ username })),
        profiles: Object.fromEntries(usernames.map((username) => [username, [{ organization: `Company ${username}`, organizationId: `cdp-${username}` }]])),
      });
      const now = vi.spyOn(Date, 'now').mockReturnValue(0);
      getOrgLensAccountContextByCdevOrgId.mockImplementation(async () => {
        now.mockReturnValue(FORMATION_COMPANIES_PROFILE_LOOKUP_BUDGET_MS);
        return null;
      });

      const { rows } = await service.getCompanies(req, 'p1');
      now.mockRestore();

      expect(getOrgLensAccountContextByCdevOrgId.mock.calls.length).toBeLessThan(10);
      expect(rows).toHaveLength(10);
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

  describe('partial results (#7820)', () => {
    const emails = (count: number) => Array.from({ length: count }, (_, index) => ({ email: `a@company-${index}.example` }));
    const timeoutError = () => new DOMException('The operation timed out', 'TimeoutError');

    it('is not partial when every lookup finishes, including a miss', async () => {
      setUpstream({
        committeeMembers: [{ email: 'a@acme-motors.example' }, { email: 'a@unknown.example' }, { username: 'user-one' }],
        domains: { 'acme-motors.example': { id: 'cdp-1', name: 'Acme Motors' } },
      });

      const result = await service.getCompanies(req, 'p1');

      expect(result.partial).toBe(false);
      expect(result.unmatched_members).toBe(0);
    });

    it('counts each person whose domain lookup the budget skipped, once across sources', async () => {
      const now = vi.spyOn(Date, 'now').mockReturnValue(0);
      const members = emails(10);
      setUpstream({ committeeMembers: members, listMembers: members });
      findOrganizationByEmailDomain.mockImplementation(async () => {
        now.mockReturnValue(FORMATION_COMPANIES_DOMAIN_LOOKUP_BUDGET_MS);
        return null;
      });

      const result = await service.getCompanies(req, 'p1');
      now.mockRestore();

      expect(result.partial).toBe(true);
      expect(result.unmatched_members).toBe(10 - findOrganizationByEmailDomain.mock.calls.length);
    });

    it('is partial when a domain lookup times out, but not when it fails for another reason', async () => {
      setUpstream({ committeeMembers: emails(2) });
      findOrganizationByEmailDomain.mockRejectedValueOnce(timeoutError()).mockRejectedValueOnce(new Error('CDP rejected the request'));

      const result = await service.getCompanies(req, 'p1');

      expect(result).toMatchObject({ partial: true, unmatched_members: 1 });
    });

    it('is partial when a profile read times out, even though the email domain found a company', async () => {
      setUpstream({
        committeeMembers: [{ email: 'a@acme-motors.example', username: 'user-one' }],
        domains: { 'acme-motors.example': { id: 'cdp-1', name: 'Acme Motors' } },
      });
      getWorkExperiencesForKnownUser.mockRejectedValue(timeoutError());

      const result = await service.getCompanies(req, 'p1');

      expect(result).toMatchObject({ partial: true, unmatched_members: 1 });
      expect(result.rows.map((row) => row.name)).toEqual(['Acme Motors']);
    });

    it('is partial for the people whose profile reads the budget skipped', async () => {
      const now = vi.spyOn(Date, 'now').mockReturnValue(0);
      setUpstream({ committeeMembers: Array.from({ length: 10 }, (_, index) => ({ username: `user-${index}` })) });
      getWorkExperiencesForKnownUser.mockImplementation(async () => {
        now.mockReturnValue(FORMATION_COMPANIES_PROFILE_LOOKUP_BUDGET_MS);
        return [];
      });

      const result = await service.getCompanies(req, 'p1');
      now.mockRestore();

      expect(result.unmatched_members).toBe(10 - getWorkExperiencesForKnownUser.mock.calls.length);
      expect(result.partial).toBe(true);
    });

    it('is partial when an account lookup times out, for a domain company and a profile employer', async () => {
      setUpstream({
        committeeMembers: [{ email: 'a@acme-motors.example' }, { username: 'user-one' }],
        domains: { 'acme-motors.example': { id: 'cdp-1', name: 'Acme Motors' } },
        profiles: { 'user-one': [{ organization: 'Vendor Corp', organizationId: 'cdp-9' }] },
      });
      getOrgLensAccountContextByCdevOrgId.mockRejectedValue(timeoutError());

      const result = await service.getCompanies(req, 'p1');

      expect(result).toMatchObject({ partial: true, unmatched_members: 2 });
      expect(result.rows).toHaveLength(2);
    });

    it('is partial when an account read joins a warehouse query that then times out', async () => {
      setUpstream({
        committeeMembers: [{ username: 'user-one' }],
        profiles: { 'user-one': [{ organization: 'Vendor Corp', organizationId: 'cdp-9' }] },
      });
      // The shape the warehouse service gives its own timeout; a joined query can deliver it before this read's deadline.
      getOrgLensAccountContextByCdevOrgId.mockRejectedValue(
        Object.assign(new Error('Snowflake query execution failed: Snowflake query timed out after 3000ms'), { code: 'SNOWFLAKE_QUERY_ERROR' })
      );

      await expect(service.getCompanies(req, 'p1')).resolves.toMatchObject({ partial: true, unmatched_members: 1 });
    });

    it('is not partial when only a domain nobody needs was cut', async () => {
      setUpstream({
        committeeMembers: [{ email: 'a@acme-motors.example', username: 'user-one' }],
        profiles: { 'user-one': [{ organization: 'Vendor Corp' }] },
      });
      findOrganizationByEmailDomain.mockRejectedValue(timeoutError());

      const result = await service.getCompanies(req, 'p1');

      expect(result).toMatchObject({ partial: false, unmatched_members: 0 });
      expect(result.rows.map((row) => row.name)).toEqual(['Vendor Corp']);
    });

    it('starts domain lookups without waiting for profile reads, and keeps profile ahead of email domain', async () => {
      let release: () => void = () => undefined;
      const held = new Promise<void>((resolve) => (release = resolve));
      setUpstream({
        committeeMembers: [{ email: 'a@acme-motors.example', username: 'user-one' }],
        domains: { 'acme-motors.example': { id: 'cdp-1', name: 'Acme Motors' } },
      });
      getWorkExperiencesForKnownUser.mockImplementation(async () => {
        await held;
        return [{ organization: 'Vendor Corp', startDate: 'Jan 2024' }];
      });

      const pending = service.getCompanies(req, 'p1');
      await vi.waitFor(() => expect(findOrganizationByEmailDomain).toHaveBeenCalled());
      release();
      const { rows } = await pending;

      expect(rows.map((row) => row.name)).toEqual(['Vendor Corp']);
    });

    it('looks up the domains only email can resolve before the speculative ones', async () => {
      setUpstream({
        committeeMembers: [{ email: 'a@with-account.example', username: 'user-one' }, { email: 'a@email-only.example' }],
      });

      await service.getCompanies(req, 'p1');

      expect(findOrganizationByEmailDomain.mock.calls.map((call) => call[1])).toEqual(['email-only.example', 'with-account.example']);
    });

    it('does not wait for a domain nobody needs once the profiles name the employers, and starts no more of them', async () => {
      const usernames = Array.from({ length: 10 }, (_, index) => `user-${index}`);
      setUpstream({
        committeeMembers: usernames.map((username, index) => ({ username, email: `a@company-${index}.example` })),
        profiles: Object.fromEntries(usernames.map((username) => [username, [{ organization: 'Vendor Corp' }]])),
      });
      findOrganizationByEmailDomain.mockImplementation(() => new Promise(() => undefined));

      const result = await service.getCompanies(req, 'p1');

      expect(result).toMatchObject({ partial: false, unmatched_members: 0 });
      expect(findOrganizationByEmailDomain).toHaveBeenCalledTimes(FORMATION_COMPANIES_DOMAIN_LOOKUP_CONCURRENCY);
    });

    it('counts one account once, however many addresses its records carry', async () => {
      setUpstream({
        committeeMembers: [
          { username: 'user-one', email: 'a@acme-motors.example' },
          { username: 'user-one', email: 'b@vendor-corp.example' },
          { username: 'user-one' },
        ],
      });
      getWorkExperiencesForKnownUser.mockRejectedValue(timeoutError());

      const result = await service.getCompanies(req, 'p1');

      expect(result.unmatched_members).toBe(1);
    });

    it('never fails the list on an error with a numeric code', async () => {
      const failure = Object.assign(new Error('warehouse fault'), { code: 390100 });
      setUpstream({
        committeeMembers: [{ email: 'a@acme-motors.example' }, { username: 'user-one' }],
        profiles: { 'user-one': [{ organization: 'Vendor Corp', organizationId: 'cdp-9' }] },
      });
      findOrganizationByEmailDomain.mockRejectedValue(failure);
      getOrgLensAccountContextByCdevOrgId.mockRejectedValue(failure);

      await expect(service.getCompanies(req, 'p1')).resolves.toMatchObject({ partial: false });
    });

    it('runs at most the domain concurrency at once', async () => {
      let running = 0;
      let peak = 0;
      setUpstream({ committeeMembers: emails(20) });
      findOrganizationByEmailDomain.mockImplementation(async () => {
        peak = Math.max(peak, ++running);
        await new Promise((resolve) => setTimeout(resolve, 1));
        running -= 1;
        return null;
      });

      await service.getCompanies(req, 'p1');

      expect(peak).toBe(FORMATION_COMPANIES_DOMAIN_LOOKUP_CONCURRENCY);
    });

    it('logs phase durations and counts, and no identifier', async () => {
      setUpstream({ committeeMembers: [{ email: 'a@acme-motors.example', username: 'user-one' }] });

      await service.getCompanies(req, 'p1');

      expect(logger.info).toHaveBeenCalledWith(req, 'get_formation_companies', expect.any(String), {
        markers_ms: expect.any(Number),
        committee_ms: expect.any(Number),
        mailing_list_ms: expect.any(Number),
        meetings_ms: expect.any(Number),
        profile_ms: expect.any(Number),
        profile_account_ms: expect.any(Number),
        domain_ms: expect.any(Number),
        membership_ms: expect.any(Number),
        enrollment_ms: expect.any(Number),
        total_ms: expect.any(Number),
        company_count: 0,
        unmatched_members: 0,
      });
    });

    it('keeps a domain answer longer than a person answer', () => {
      expect(VALKEY_CACHE.CDP_ORG_DOMAIN_TTL_SECONDS).toBeGreaterThan(VALKEY_CACHE.CDP_PROFILE_EMPLOYER_TTL_SECONDS);
    });
  });

  describe('enrollment and LF membership (#7867)', () => {
    const acme = { organization: { name: 'Acme', id: ACCT_1 } };
    const signedMembership = { b2b_org_uid: ACCT_1, project_uid: 'p1', status: 'Active', purchase_date: '2026-03-04' };
    const acmeRow = async () => {
      const result = await service.getCompanies(req, 'p1');
      return { result, row: result.rows.find((entry) => entry.name === 'Acme') };
    };

    it.each(['Active', 'Purchased', 'At Risk', 'active'])('shows Fully signed with its date for a %s membership of the project', async (status) => {
      setUpstream({ committeeMembers: [acme], memberships: [{ ...signedMembership, status }] });

      const { row, result } = await acmeRow();

      expect(row?.enrollment).toEqual({ status: 'signed', date: '2026-03-04' });
      expect(result.counts.fully_signed).toBe(1);
    });

    it.each(['Expired', 'Cancelled', ''])('does not count a %j membership as signed', async (status) => {
      setUpstream({ committeeMembers: [acme], memberships: [{ ...signedMembership, status }] });

      expect((await acmeRow()).row?.enrollment).toEqual({ status: 'unknown', date: null });
    });

    it("ignores another project's or another account's membership, and keeps the latest purchase date", async () => {
      setUpstream({
        committeeMembers: [acme, { organization: { name: 'Globex', id: ACCT_2 } }],
        memberships: [
          { ...signedMembership, purchase_date: '2025-01-01T00:00:00Z' },
          signedMembership,
          { ...signedMembership, b2b_org_uid: ACCT_2, project_uid: 'p2' },
        ],
      });

      const { result, row } = await acmeRow();

      expect(row?.enrollment).toEqual({ status: 'signed', date: '2026-03-04' });
      expect(result.rows.find((entry) => entry.name === 'Globex')?.enrollment.status).toBe('unknown');
    });

    it('signs without a date when the record has none', async () => {
      setUpstream({ committeeMembers: [acme], memberships: [{ ...signedMembership, purchase_date: undefined }] });

      expect((await acmeRow()).row?.enrollment).toEqual({ status: 'signed', date: null });
    });

    it('reads every page of memberships by project tag, with the caller token and a deadline', async () => {
      setUpstream({ committeeMembers: [acme] });
      index.set('project_membership', async (query) =>
        query['page_token'] ? { resources: [{ data: signedMembership }] } : { resources: [], page_token: 'next' }
      );

      expect((await acmeRow()).row?.enrollment.status).toBe('signed');
      expect(queriesFor('project_membership')).toEqual([
        { type: 'project_membership', tags: 'project_uid:p1', page_size: 1000 },
        { type: 'project_membership', tags: 'project_uid:p1', page_size: 1000, page_token: 'next' },
      ]);
      for (const call of proxyRequest.mock.calls) {
        expect((call[7] as { bearerToken?: string } | undefined)?.bearerToken).toBeUndefined();
      }
    });

    it('reads the account documents in batches', async () => {
      const members = Array.from({ length: 150 }, (_, index) => ({
        organization: { name: `Company ${index}`, id: `0014100001${String(index).padStart(8, '0')}` },
      }));
      setUpstream({ committeeMembers: members });

      await service.getCompanies(req, 'p1');

      expect(queriesFor('b2b_org').map((query) => (query['tags'] as string[]).length)).toEqual([100, 50]);
      expect(queriesFor('b2b_org')[0]).toMatchObject({ page_size: 101 });
    });

    it('leaves enrollment unknown and hides Fully signed when the membership read fails, even for an unfunded project', async () => {
      setUpstream({ committeeMembers: [acme], orgs: { [ACCT_1]: false }, project: { funding: 'Unfunded' } });
      failIndex('project_membership');

      const { result, row } = await acmeRow();

      expect(row?.enrollment).toEqual({ status: 'unknown', date: null });
      expect(row?.lf_membership.status).toBe('not_member');
      expect(result.counts).toMatchObject({ fully_signed: null, not_member: 1 });
      expect(result.partial).toBe(false);
    });

    it('treats a membership read that fails on a later page as partial', async () => {
      setUpstream({ committeeMembers: [acme] });
      index.set('project_membership', async (query) => {
        if (query['page_token']) throw new Error('page two failed');
        return { resources: [{ data: signedMembership }], page_token: 'next' };
      });

      const { result, row } = await acmeRow();

      expect(row?.enrollment.status).toBe('unknown');
      expect(result.counts.fully_signed).toBeNull();
    });

    it('never says Not a member when the account read fails', async () => {
      setUpstream({ committeeMembers: [acme], memberships: [signedMembership] });
      failIndex('b2b_org');

      const { result, row } = await acmeRow();

      expect(row?.lf_membership).toEqual({ status: 'unknown', level: null });
      expect(row?.enrollment.status).toBe('signed');
      expect(result.counts).toMatchObject({ fully_signed: 1, not_member: null, lf_members: null });
    });

    it('never says Not a member for an account with no document, and keeps the count when others answered', async () => {
      setUpstream({ committeeMembers: [acme, { organization: { name: 'Globex', id: ACCT_2 } }], orgs: { [ACCT_2]: false } });

      const { result, row } = await acmeRow();

      expect(row?.lf_membership.status).toBe('unknown');
      expect(result.counts.not_member).toBe(1);
    });

    it('hides Not a member when no account document comes back at all', async () => {
      setUpstream({ committeeMembers: [acme], orgs: {} });

      expect((await acmeRow()).result.counts).toMatchObject({ not_member: null, lf_members: null });
    });

    it('leaves both values unknown for a row with no account id', async () => {
      setUpstream({ committeeMembers: [{ organization: { name: 'Acme' } }], project: { funding: 'Unfunded' } });

      const { result, row } = await acmeRow();

      expect(row?.lf_membership.status).toBe('unknown');
      expect(row?.enrollment.status).toBe('unknown');
      expect(queriesFor('b2b_org')).toHaveLength(0);
      expect(result.counts).toMatchObject({ fully_signed: 0, not_member: 0 });
    });

    it.each([
      [{ funding: 'Unfunded' }, 'not_applicable'],
      [{ funding: 'Supported by Parent Project' }, 'not_applicable'],
      [{ funding: 'Funded', funding_model: ['Crowdfunding'] }, 'not_applicable'],
      [{ funding: 'Funded', funding_model: ['Membership'] }, 'unknown'],
      [{ funding: 'Funded', funding_model: [] }, 'unknown'],
      [{ funding: undefined, funding_model: ['Crowdfunding'] }, 'unknown'],
    ])('applies the funding rule to %j', async (project, expected) => {
      setUpstream({ committeeMembers: [acme], project });

      expect((await acmeRow()).row?.enrollment.status).toBe(expected);
    });

    it('lets a recorded membership win over the funding rule', async () => {
      setUpstream({ committeeMembers: [acme], memberships: [signedMembership], project: { funding: 'Unfunded' } });

      expect((await acmeRow()).row?.enrollment.status).toBe('signed');
    });

    it('leaves enrollment unknown when the project read fails', async () => {
      setUpstream({ committeeMembers: [acme] });
      failIndex('project');

      expect((await acmeRow()).row?.enrollment.status).toBe('unknown');
    });

    it.each(['project_membership', 'b2b_org', 'project'])('marks the response partial when the %s read times out', async (type) => {
      setUpstream({ committeeMembers: [acme] });
      failIndex(type, Object.assign(new Error('Request timeout'), { code: 'TIMEOUT', statusCode: 408 }));

      const { result } = await acmeRow();

      expect(result.partial).toBe(true);
      expect(result.unmatched_members).toBe(0);
    });

    it('starts no further account batch once the budget is spent', async () => {
      const members = Array.from({ length: 500 }, (_, index) => ({
        organization: { name: `Company ${index}`, id: `0014100001${String(index).padStart(8, '0')}` },
      }));
      setUpstream({ committeeMembers: members });
      const now = vi.spyOn(Date, 'now').mockReturnValue(0);
      index.set('b2b_org', async () => {
        now.mockReturnValue(FORMATION_COMPANIES_ENROLLMENT_READ_BUDGET_MS);
        return { resources: [] };
      });

      const result = await service.getCompanies(req, 'p1');
      now.mockRestore();

      expect(queriesFor('b2b_org').length).toBeLessThan(5);
      expect(result.partial).toBe(true);
      expect(result.counts.not_member).toBeNull();
    });
  });
});
