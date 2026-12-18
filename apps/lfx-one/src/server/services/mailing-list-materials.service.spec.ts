// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import type { Request } from 'express';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const {
  getCommitteeBaseMock,
  fetchArtifactsMock,
  fetchMailingListsMock,
  getMeetingByIdMock,
  getPastMeetingByIdMock,
  getPastOccurrencesMock,
  proxyRequestMock,
  fetchAllMock,
  isFlagEnabledMock,
} = vi.hoisted(() => ({
  getCommitteeBaseMock: vi.fn(),
  fetchArtifactsMock: vi.fn(),
  fetchMailingListsMock: vi.fn(),
  getMeetingByIdMock: vi.fn(),
  getPastMeetingByIdMock: vi.fn(),
  getPastOccurrencesMock: vi.fn(),
  proxyRequestMock: vi.fn(),
  fetchAllMock: vi.fn(),
  isFlagEnabledMock: vi.fn(),
}));

vi.mock('./committee.service', () => ({
  CommitteeService: class {
    public getCommitteeBase = getCommitteeBaseMock;
  },
}));
vi.mock('./document.service', () => ({
  DocumentService: class {
    public fetchLiveGroupsIOArtifacts = fetchArtifactsMock;
    public fetchMailingLists = fetchMailingListsMock;
  },
}));
vi.mock('./meeting.service', () => ({
  MeetingService: class {
    public getMeetingById = getMeetingByIdMock;
    public getPastMeetingById = getPastMeetingByIdMock;
    public getPastOccurrencesForMeeting = getPastOccurrencesMock;
  },
}));
vi.mock('./microservice-proxy.service', () => ({
  MicroserviceProxyService: class {
    public proxyRequest = proxyRequestMock;
  },
}));
vi.mock('./launchdarkly-server.service', () => ({ LaunchDarklyServerService: { getInstance: () => ({ isFlagEnabled: isFlagEnabledMock }) } }));
vi.mock('../helpers/query-service.helper', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../helpers/query-service.helper')>()),
  fetchAllQueryResources: fetchAllMock,
}));
vi.mock('./logger.service', () => ({ logger: { debug: vi.fn(), info: vi.fn(), warning: vi.fn(), error: vi.fn() } }));

import { MailingListMaterialsService } from './mailing-list-materials.service';

const req = { bearerToken: 'user-token' } as unknown as Request;
const BOARD = 'committee-board';
const WORKING_GROUP = 'committee-wg';

// Far-future dates keep the "next upcoming occurrence" default stable. Ids are Unix milliseconds, as ITX serves them.
const ms = (iso: string): string => String(Date.parse(iso));
const OCC = { jan: ms('2099-01-10T17:00:00Z'), feb: ms('2099-02-14T17:00:00Z'), mar: ms('2099-03-14T17:00:00Z') };
const OCCURRENCES = [
  { occurrence_id: OCC.jan, start_time: '2099-01-10T17:00:00Z' },
  { occurrence_id: OCC.feb, start_time: '2099-02-14T17:00:00Z' },
  { occurrence_id: OCC.mar, start_time: '2099-03-14T17:00:00Z' },
];

const artifact = (id: string, createdAt: string, extra: Record<string, unknown> = {}) => ({
  artifact_id: id,
  group_id: 42,
  committee_uid: BOARD,
  type: 'file',
  filename: `${id}.pdf`,
  download_url: `https://lists.example/dl/${id}`,
  media_type: 'application/pdf',
  created_at: createdAt,
  message_ids: [1001],
  ...extra,
});

describe('MailingListMaterialsService', () => {
  let service: MailingListMaterialsService;

  beforeEach(() => {
    vi.clearAllMocks();
    service = new MailingListMaterialsService();

    isFlagEnabledMock.mockResolvedValue(true);
    getMeetingByIdMock.mockResolvedValue({ committees: [{ uid: BOARD }], occurrences: OCCURRENCES });
    getPastOccurrencesMock.mockResolvedValue([]);
    getCommitteeBaseMock.mockImplementation(async (_req: Request, uid: string) => ({ uid, category: uid === BOARD ? 'Board' : 'Working Group' }));
    fetchArtifactsMock.mockResolvedValue([artifact('deck', '2099-01-20T09:00:00Z')]);
    fetchMailingListsMock.mockResolvedValue(new Map([[42, { title: 'Acme Governing Board', uid: 'ml-1' }]]));
    fetchAllMock.mockResolvedValue([
      {
        message_id: '1001',
        subject: 'Agenda',
        sender_name: 'The ED',
        msg_num: 77,
        group_domain: 'lists.example',
        group_name: 'acme+board',
        created_at: '2099-01-20T08:59:00Z',
      },
    ]);
  });

  describe('getForMeeting', () => {
    it('shows what arrived after the previous occurrence and up to this one, with its email', async () => {
      fetchArtifactsMock.mockResolvedValue([
        artifact('before-window', '2099-01-05T09:00:00Z'),
        artifact('deck', '2099-01-20T09:00:00Z'),
        artifact('after-window', '2099-02-20T09:00:00Z'),
      ]);

      const result = await service.getForMeeting(req, 'meeting-1', OCC.feb);

      expect(result).toEqual([
        {
          artifact_id: 'deck',
          name: 'deck.pdf',
          type: 'file',
          url: 'https://lists.example/dl/deck',
          media_type: 'application/pdf',
          mailing_list_name: 'Acme Governing Board',
          received_at: '2099-01-20T09:00:00Z',
          email: { subject: 'Agenda', sender_name: 'The ED', sent_at: '2099-01-20T08:59:00Z', url: 'https://lists.example/g/acme+board/message/77' },
        },
      ]);
      expect(fetchArtifactsMock).toHaveBeenCalledWith(req, `committee_uid:${BOARD}`);
    });

    it('uses the next upcoming held occurrence when none is given, and a cancelled date does not end the window before it', async () => {
      fetchArtifactsMock.mockResolvedValue([artifact('for-jan', '2099-01-05T09:00:00Z'), artifact('for-feb', '2099-01-20T09:00:00Z')]);
      getMeetingByIdMock.mockResolvedValue({
        committees: [{ uid: BOARD }],
        occurrences: OCCURRENCES.map((o) => (o.occurrence_id === OCC.jan ? { ...o, status: 'cancel' } : o)),
      });

      const result = await service.getForMeeting(req, 'meeting-1');

      // Jan is cancelled, so Feb is the next held date and nothing earlier ends its window: both belong to it.
      expect(result.map((m) => m.artifact_id)).toEqual(['for-jan', 'for-feb']);
    });

    it('counts past occurrences when placing the previous one', async () => {
      getPastOccurrencesMock.mockResolvedValue([{ meeting_and_occurrence_id: 'm-1', scheduled_start_time: '2099-01-25T17:00:00Z' }]);
      fetchArtifactsMock.mockResolvedValue([artifact('early', '2099-01-20T09:00:00Z'), artifact('late', '2099-02-01T09:00:00Z')]);

      const result = await service.getForMeeting(req, 'meeting-1', OCC.feb);

      expect(result.map((m) => m.artifact_id)).toEqual(['late']);
    });

    it('answers an empty list, reading nothing, when the flag is off', async () => {
      isFlagEnabledMock.mockResolvedValue(false);

      expect(await service.getForMeeting(req, 'meeting-1', OCC.feb)).toEqual([]);
      expect(getMeetingByIdMock).not.toHaveBeenCalled();
      expect(fetchArtifactsMock).not.toHaveBeenCalled();
    });

    it('answers an empty list without querying artifacts when no committee is a governing board', async () => {
      getMeetingByIdMock.mockResolvedValue({ committees: [{ uid: WORKING_GROUP }], occurrences: OCCURRENCES });

      expect(await service.getForMeeting(req, 'meeting-1', OCC.feb)).toEqual([]);
      expect(fetchArtifactsMock).not.toHaveBeenCalled();
    });

    it('leaves out a committee it cannot read, and keeps the boards it can', async () => {
      getMeetingByIdMock.mockResolvedValue({ committees: [{ uid: 'committee-broken' }, { uid: BOARD }], occurrences: OCCURRENCES });
      getCommitteeBaseMock.mockImplementation(async (_req: Request, uid: string) => {
        if (uid === 'committee-broken') throw new Error('upstream down');
        return { uid, category: 'Board' };
      });

      const result = await service.getForMeeting(req, 'meeting-1', OCC.feb);

      expect(result).toHaveLength(1);
      expect(fetchArtifactsMock).toHaveBeenCalledTimes(1);
    });

    it('finds the occurrence whether its id is in seconds or milliseconds', async () => {
      fetchArtifactsMock.mockResolvedValue([artifact('deck', '2099-01-20T09:00:00Z')]);

      const result = await service.getForMeeting(req, 'meeting-1', String(Date.parse('2099-02-14T17:00:00Z') / 1000));

      expect(result.map((m) => m.artifact_id)).toEqual(['deck']);
    });

    it('answers an empty list for a cancelled occurrence, whose files belong to the next held date', async () => {
      getMeetingByIdMock.mockResolvedValue({
        committees: [{ uid: BOARD }],
        occurrences: OCCURRENCES.map((o) => (o.occurrence_id === OCC.feb ? { ...o, status: 'cancel' } : o)),
      });

      expect(await service.getForMeeting(req, 'meeting-1', OCC.feb)).toEqual([]);
      expect(fetchArtifactsMock).not.toHaveBeenCalled();
    });

    it('uses the meeting start for a one-time meeting, which has no occurrences', async () => {
      getMeetingByIdMock.mockResolvedValue({ committees: [{ uid: BOARD }], start_time: '2099-02-14T17:00:00Z', occurrences: [] });
      fetchArtifactsMock.mockResolvedValue([artifact('deck', '2099-01-20T09:00:00Z'), artifact('too-old', '2098-10-01T09:00:00Z')]);

      const result = await service.getForMeeting(req, 'meeting-1');

      expect(result.map((m) => m.artifact_id)).toEqual(['deck']);
    });

    it('answers an empty list when the series history cannot be read, instead of widening the window', async () => {
      getPastOccurrencesMock.mockRejectedValue(new Error('query service down'));
      fetchArtifactsMock.mockResolvedValue([artifact('earlier-meeting', '2099-01-05T09:00:00Z')]);

      expect(await service.getForMeeting(req, 'meeting-1', OCC.feb)).toEqual([]);
      expect(getPastOccurrencesMock).toHaveBeenCalledWith(req, 'meeting-1', { throwOnFailure: true });
      expect(fetchArtifactsMock).not.toHaveBeenCalled();
    });

    it('answers an empty list when a past occurrence has a zero-date start, instead of reaching back to year 1', async () => {
      getPastOccurrencesMock.mockResolvedValue([{ meeting_and_occurrence_id: 'm-old', scheduled_start_time: '0001-01-01T00:00:00Z' }]);
      fetchArtifactsMock.mockResolvedValue([artifact('ancient', '2090-01-01T09:00:00Z')]);

      expect(await service.getForMeeting(req, 'meeting-1', OCC.feb)).toEqual([]);
      expect(fetchArtifactsMock).not.toHaveBeenCalled();
    });

    it('drops the address of a link that is not http(s), so it cannot reach a click handler', async () => {
      fetchArtifactsMock.mockResolvedValue([
        artifact('bad', '2099-01-20T09:00:00Z', { type: 'link', link_url: 'javascript:alert(1)', download_url: undefined, name: 'Pre-read' }),
      ]);

      const [material] = await service.getForMeeting(req, 'meeting-1', OCC.feb);

      expect(material).toMatchObject({ type: 'link', name: 'Pre-read', url: undefined });
    });

    it('answers an empty list for an occurrence the meeting does not have', async () => {
      expect(await service.getForMeeting(req, 'meeting-1', '1234567890123')).toEqual([]);
    });

    it('still lists the files when the source messages cannot be read', async () => {
      fetchAllMock.mockRejectedValue(new Error('query service down'));

      const result = await service.getForMeeting(req, 'meeting-1', OCC.feb);

      expect(result).toHaveLength(1);
      expect(result[0].email).toBeUndefined();
    });

    it('links an artifact to its first message and never builds a URL from a malformed record', async () => {
      fetchArtifactsMock.mockResolvedValue([artifact('deck', '2099-01-20T09:00:00Z', { message_ids: [1001, 1002] })]);
      fetchAllMock.mockResolvedValue([{ message_id: '1001', subject: 'Agenda', msg_num: 77, group_domain: 'evil.example/x?', group_name: 'acme+board' }]);

      const result = await service.getForMeeting(req, 'meeting-1', OCC.feb);

      expect(result[0].email).toMatchObject({ subject: 'Agenda', url: undefined });
    });

    it('presents a link artifact as a link', async () => {
      fetchArtifactsMock.mockResolvedValue([
        artifact('doc', '2099-01-20T09:00:00Z', {
          type: 'link',
          link_url: 'https://example.org/pre-read',
          download_url: undefined,
          filename: undefined,
          name: 'Pre-read',
        }),
      ]);

      const [material] = await service.getForMeeting(req, 'meeting-1', OCC.feb);

      expect(material).toMatchObject({ type: 'link', name: 'Pre-read', url: 'https://example.org/pre-read' });
    });
  });

  describe('getForPastMeeting', () => {
    beforeEach(() => {
      getPastMeetingByIdMock.mockResolvedValue({ meeting_id: 'meeting-1', scheduled_start_time: '2099-02-14T17:00:00Z', committees: [{ uid: BOARD }] });
      getPastOccurrencesMock.mockResolvedValue([
        { meeting_and_occurrence_id: 'm-jan', scheduled_start_time: '2099-01-10T17:00:00Z' },
        { meeting_and_occurrence_id: 'm-feb', scheduled_start_time: '2099-02-14T17:00:00Z' },
      ]);
      getMeetingByIdMock.mockRejectedValue(new Error('series deleted'));
    });

    it('places the meeting among the series past occurrences, even when the series is gone', async () => {
      fetchArtifactsMock.mockResolvedValue([artifact('before', '2099-01-05T09:00:00Z'), artifact('deck', '2099-01-20T09:00:00Z')]);

      const result = await service.getForPastMeeting(req, 'past-1');

      expect(result.map((m) => m.artifact_id)).toEqual(['deck']);
    });

    it('uses start_time when scheduled_start_time is a zero date', async () => {
      getPastMeetingByIdMock.mockResolvedValue({
        meeting_id: 'meeting-1',
        scheduled_start_time: '0001-01-01T00:00:00Z',
        start_time: '2099-02-14T17:00:00Z',
        committees: [{ uid: BOARD }],
      });
      fetchArtifactsMock.mockResolvedValue([artifact('before', '2099-01-05T09:00:00Z'), artifact('deck', '2099-01-20T09:00:00Z')]);

      const result = await service.getForPastMeeting(req, 'past-1');

      expect(result.map((m) => m.artifact_id)).toEqual(['deck']);
    });

    it('answers an empty list when the series history cannot be read', async () => {
      getPastOccurrencesMock.mockRejectedValue(new Error('query service down'));

      expect(await service.getForPastMeeting(req, 'past-1')).toEqual([]);
      expect(getPastOccurrencesMock).toHaveBeenCalledWith(req, 'meeting-1', { throwOnFailure: true });
      expect(fetchArtifactsMock).not.toHaveBeenCalled();
    });

    it('answers an empty list when the flag is off', async () => {
      isFlagEnabledMock.mockResolvedValue(false);

      expect(await service.getForPastMeeting(req, 'past-1')).toEqual([]);
      expect(getPastMeetingByIdMock).not.toHaveBeenCalled();
    });
  });
});
