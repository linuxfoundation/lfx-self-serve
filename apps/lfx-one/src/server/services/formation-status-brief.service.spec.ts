// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import '@angular/compiler';

import { FORMATION_TEAM_REQUIRED_CODE } from '@lfx-one/shared/constants';
import type { Request } from 'express';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const checkSingleAccess = vi.fn();
const assertCommitteeRead = vi.fn();
const getCommittees = vi.fn();
const proxyRequest = vi.fn();
const getBriefOnly = vi.fn();
const getActionItems = vi.fn();
const generateBrief = vi.fn();
const saveBrief = vi.fn();
const shareBrief = vi.fn();
const shareToSlack = vi.fn();
const listCommitteeNewsletters = vi.fn();

vi.mock('./access-check.service', () => ({
  AccessCheckService: class {
    public checkSingleAccess = (...args: unknown[]) => checkSingleAccess(...args);
  },
}));
vi.mock('../helpers/committee-read-access.helper', () => ({ assertCommitteeRead: (...args: unknown[]) => assertCommitteeRead(...args) }));
vi.mock('./committee.service', () => ({
  CommitteeService: class {
    public getCommittees = (...args: unknown[]) => getCommittees(...args);
  },
}));
vi.mock('./microservice-proxy.service', () => ({
  MicroserviceProxyService: class {
    public proxyRequest = (...args: unknown[]) => proxyRequest(...args);
  },
}));
vi.mock('./weekly-brief.service', () => ({
  buildWeeklyBriefShareSubject: (name: string) => `[Weekly Brief] ${name} — this week`,
  WeeklyBriefService: class {
    public generateBrief = generateBrief;
    public saveBrief = saveBrief;
    public shareBrief = shareBrief;
    public shareToSlack = shareToSlack;
    public getBriefOnly = (...args: unknown[]) => getBriefOnly(...args);
    public getActionItems = (...args: unknown[]) => getActionItems(...args);
  },
}));
vi.mock('./newsletter.service', () => ({
  NewsletterService: class {
    public listCommitteeNewsletters = (...args: unknown[]) => listCommitteeNewsletters(...args);
  },
}));
vi.mock('./logger.service', () => ({
  logger: { startOperation: vi.fn(() => 0), success: vi.fn(), error: vi.fn(), warning: vi.fn(), debug: vi.fn(), info: vi.fn() },
}));

const { FormationStatusBriefService } = await import('./formation-status-brief.service');

const req = {} as Request;
const brief = {
  uid: 'b1',
  committee_uid: 'c1',
  state: 'edited',
  brief_text: 'What happened this week.',
  window_start: '2026-12-20T00:00:00Z',
  window_end: '2026-12-26T23:59:59Z',
  updated_at: '2026-12-27T10:00:00Z',
  private_source_present: true,
  source_refs: [],
  model: 'm',
  revision: 3,
};
const item = { uid: 'i1', text: 'Send the paperwork', suggested_owner_role: 'chair', source_brief_uid: 'b1', committee_uid: 'c1' };

const committee = (uid: string, name = uid) => ({ uid, name, display_name: `${name} display` });

describe('FormationStatusBriefService (#7896)', () => {
  let service: InstanceType<typeof FormationStatusBriefService>;
  let markedUid: string | undefined;

  beforeEach(() => {
    vi.clearAllMocks();
    markedUid = undefined;
    // First call is the team check, the second the committee writer check.
    checkSingleAccess.mockImplementation((_req: unknown, resource: { resource: string }) => Promise.resolve(resource.resource === 'team'));
    assertCommitteeRead.mockResolvedValue(undefined);
    getCommittees.mockResolvedValue([committee('c1', 'Formation')]);
    proxyRequest.mockImplementation(() => Promise.resolve({ formation_committee_uid: markedUid }));
    getBriefOnly.mockResolvedValue(brief);
    getActionItems.mockResolvedValue({ items: [item] });
    listCommitteeNewsletters.mockResolvedValue([]);
    service = new FormationStatusBriefService();
  });

  it('refuses a caller outside the formation team before any other read', async () => {
    checkSingleAccess.mockResolvedValue(false);

    await expect(service.getStatusBrief(req, 'p1')).rejects.toMatchObject({ statusCode: 403, code: FORMATION_TEAM_REQUIRED_CODE });
    expect(proxyRequest).not.toHaveBeenCalled();
    expect(getCommittees).not.toHaveBeenCalled();
    expect(getBriefOnly).not.toHaveBeenCalled();
  });

  it('uses the marked formation committee over the others', async () => {
    markedUid = 'c2';
    getCommittees.mockResolvedValue([committee('c1'), committee('c2', 'Marked')]);

    const result = await service.getStatusBrief(req, 'p1');

    expect(result.committee_state).toBe('marked');
    expect(result.committee).toEqual({ uid: 'c2', name: 'Marked display' });
    expect(getBriefOnly).toHaveBeenCalledWith(req, 'c2');
    expect(proxyRequest).toHaveBeenCalledWith(req, 'LFX_V2_SERVICE', '/projects/p1/settings', 'GET');
  });

  it('uses the only committee when none is marked, and when the marker points outside the project', async () => {
    for (const marker of [undefined, 'gone']) {
      markedUid = marker;
      const result = await service.getStatusBrief(req, 'p1');
      expect(result.committee_state).toBe('only');
      expect(result.committee?.uid).toBe('c1');
    }
  });

  it('asks the team to choose between several unmarked committees, and reads no brief', async () => {
    getCommittees.mockResolvedValue([committee('c1'), committee('c2')]);

    const result = await service.getStatusBrief(req, 'p1');

    expect(result).toMatchObject({ committee_state: 'choose', committee: null, brief: null, action_items: [] });
    expect(getBriefOnly).not.toHaveBeenCalled();
    expect(assertCommitteeRead).not.toHaveBeenCalled();
  });

  it('says there is no group when the project has no committees', async () => {
    getCommittees.mockResolvedValue([]);

    const result = await service.getStatusBrief(req, 'p1');

    expect(result).toMatchObject({ committee_state: 'none', committee: null, brief: null, action_items: [] });
    expect(getBriefOnly).not.toHaveBeenCalled();
  });

  it('gates the brief on the existing committee read check before reading it', async () => {
    assertCommitteeRead.mockRejectedValue(Object.assign(new Error('denied'), { statusCode: 403 }));

    await expect(service.getStatusBrief(req, 'p1')).rejects.toMatchObject({ statusCode: 403 });
    expect(getBriefOnly).not.toHaveBeenCalled();
    expect(getActionItems).not.toHaveBeenCalled();
  });

  it('returns the current brief with its action items and no email on record', async () => {
    const result = await service.getStatusBrief(req, 'p1');

    expect(result.brief).toEqual({
      state: 'edited',
      error_reason: undefined,
      brief_text: brief.brief_text,
      window_start: brief.window_start,
      window_end: brief.window_end,
      updated_at: brief.updated_at,
      private_source_present: true,
    });
    expect(result.action_items).toEqual([item]);
    expect(result.emailed_at).toBeNull();
    expect(result.can_edit_group).toBe(false);
  });

  it('reports a committee writer as able to edit on the group page', async () => {
    checkSingleAccess.mockResolvedValue(true);

    const result = await service.getStatusBrief(req, 'p1');

    expect(result.can_edit_group).toBe(true);
    expect(checkSingleAccess).toHaveBeenCalledWith(req, { resource: 'committee', id: 'c1', access: 'writer' });
  });

  it('returns no brief and no email lookup when nothing was generated', async () => {
    getBriefOnly.mockResolvedValue(null);
    getActionItems.mockResolvedValue({ items: [] });

    const result = await service.getStatusBrief(req, 'p1');

    expect(result.brief).toBeNull();
    expect(result.action_items).toEqual([]);
    expect(listCommitteeNewsletters).not.toHaveBeenCalled();
  });

  it("dates the email from the newsletter carrying this week's share subject", async () => {
    listCommitteeNewsletters.mockResolvedValue([
      { id: 'n2', subject: 'Something else', sent_at: '2026-12-28T00:00:00Z' },
      { id: 'n1', subject: '[Weekly Brief] Formation — this week', sent_at: '2026-12-27T12:00:00Z' },
    ]);

    const result = await service.getStatusBrief(req, 'p1');

    expect(result.emailed_at).toBe('2026-12-27T12:00:00Z');
  });

  it('leaves the email state out when the newsletter lookup fails', async () => {
    listCommitteeNewsletters.mockRejectedValue(new Error('down'));

    const result = await service.getStatusBrief(req, 'p1');

    expect(result.brief).not.toBeNull();
    expect('emailed_at' in result).toBe(false);
  });

  it('fails the read, so the card can say so, when the brief cannot be read', async () => {
    getBriefOnly.mockRejectedValue(new Error('down'));

    await expect(service.getStatusBrief(req, 'p1')).rejects.toThrow('down');
  });

  it('never generates, saves or shares', async () => {
    await service.getStatusBrief(req, 'p1');

    for (const write of [generateBrief, saveBrief, shareBrief, shareToSlack]) expect(write).not.toHaveBeenCalled();
  });
});
