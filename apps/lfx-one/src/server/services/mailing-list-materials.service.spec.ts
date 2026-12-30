// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

// The recurrence helpers reach an Angular package, which needs the compiler outside an Angular build.
import '@angular/compiler';
import type { Request } from 'express';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const {
  getCommitteeBaseMock,
  fetchArtifactsMock,
  fetchListsMock,
  getMeetingByIdMock,
  getPastMeetingByIdMock,
  getPastOccurrencesMock,
  proxyRequestMock,
  fetchAllMock,
  messagesMock,
  boardMeetingsMock,
  isFlagEnabledMock,
} = vi.hoisted(() => ({
  boardMeetingsMock: vi.fn(),
  getCommitteeBaseMock: vi.fn(),
  fetchArtifactsMock: vi.fn(),
  fetchListsMock: vi.fn(),
  getMeetingByIdMock: vi.fn(),
  getPastMeetingByIdMock: vi.fn(),
  getPastOccurrencesMock: vi.fn(),
  proxyRequestMock: vi.fn(),
  fetchAllMock: vi.fn(),
  messagesMock: vi.fn(),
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
const NONE = { materials: [], omitted_count: 0 };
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
    fetchListsMock.mockResolvedValue([{ uid: 'ml-1', group_id: 42, title: 'Acme Governing Board' }]);
    proxyRequestMock.mockImplementation(async (_req: Request, _service: string, _path: string, _method: string, query: { type: string }) => query.type);
    fetchAllMock.mockImplementation(async (_req: Request, fetchPage: () => Promise<string>) => {
      const type = await fetchPage();
      if (type === 'groupsio_mailing_list') return fetchListsMock();
      return type === 'groupsio_mailing_list_message' ? messagesMock() : boardMeetingsMock(type);
    });
    boardMeetingsMock.mockResolvedValue([]);
    messagesMock.mockResolvedValue([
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

      expect(result.materials).toEqual([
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
      expect(fetchArtifactsMock).toHaveBeenCalledWith(req, ['group_id:42'], { strict: true, pageSize: 1000 });
    });

    it('uses the next upcoming held occurrence when none is given, and a cancelled date does not end the window before it', async () => {
      fetchArtifactsMock.mockResolvedValue([artifact('for-jan', '2099-01-05T09:00:00Z'), artifact('for-feb', '2099-01-20T09:00:00Z')]);
      getMeetingByIdMock.mockResolvedValue({
        committees: [{ uid: BOARD }],
        occurrences: OCCURRENCES.map((o) => (o.occurrence_id === OCC.jan ? { ...o, status: 'cancel' } : o)),
      });

      const result = await service.getForMeeting(req, 'meeting-1');

      // Jan is cancelled, so Feb is the next held date and nothing earlier ends its window: both belong to it.
      expect(result.materials.map((m) => m.artifact_id)).toEqual(['for-jan', 'for-feb']);
    });

    it('counts past occurrences when placing the previous one', async () => {
      getPastOccurrencesMock.mockResolvedValue([{ meeting_and_occurrence_id: 'm-1', scheduled_start_time: '2099-01-25T17:00:00Z' }]);
      fetchArtifactsMock.mockResolvedValue([artifact('early', '2099-01-20T09:00:00Z'), artifact('late', '2099-02-01T09:00:00Z')]);

      const result = await service.getForMeeting(req, 'meeting-1', OCC.feb);

      expect(result.materials.map((m) => m.artifact_id)).toEqual(['late']);
    });

    it('answers an empty list, reading nothing, when the flag is off', async () => {
      isFlagEnabledMock.mockResolvedValue(false);

      expect(await service.getForMeeting(req, 'meeting-1', OCC.feb)).toEqual(NONE);
      expect(getMeetingByIdMock).not.toHaveBeenCalled();
      expect(fetchArtifactsMock).not.toHaveBeenCalled();
    });

    it('answers an empty list without querying artifacts when no committee is a governing board', async () => {
      getMeetingByIdMock.mockResolvedValue({ committees: [{ uid: WORKING_GROUP }], occurrences: OCCURRENCES });

      expect(await service.getForMeeting(req, 'meeting-1', OCC.feb)).toEqual(NONE);
      expect(fetchArtifactsMock).not.toHaveBeenCalled();
    });

    it('leaves out a committee it cannot read, and keeps the boards it can', async () => {
      getMeetingByIdMock.mockResolvedValue({ committees: [{ uid: 'committee-broken' }, { uid: BOARD }], occurrences: OCCURRENCES });
      getCommitteeBaseMock.mockImplementation(async (_req: Request, uid: string) => {
        if (uid === 'committee-broken') throw new Error('upstream down');
        return { uid, category: 'Board' };
      });

      const result = await service.getForMeeting(req, 'meeting-1', OCC.feb);

      expect(result.materials).toHaveLength(1);
      expect(fetchArtifactsMock).toHaveBeenCalledTimes(1);
    });

    it('finds the occurrence whether its id is in seconds or milliseconds', async () => {
      fetchArtifactsMock.mockResolvedValue([artifact('deck', '2099-01-20T09:00:00Z')]);

      const result = await service.getForMeeting(req, 'meeting-1', String(Date.parse('2099-02-14T17:00:00Z') / 1000));

      expect(result.materials.map((m) => m.artifact_id)).toEqual(['deck']);
    });

    it('answers an empty list for a cancelled occurrence, whose files belong to the next held date', async () => {
      getMeetingByIdMock.mockResolvedValue({
        committees: [{ uid: BOARD }],
        occurrences: OCCURRENCES.map((o) => (o.occurrence_id === OCC.feb ? { ...o, status: 'cancel' } : o)),
      });

      expect(await service.getForMeeting(req, 'meeting-1', OCC.feb)).toEqual(NONE);
      expect(fetchArtifactsMock).not.toHaveBeenCalled();
    });

    it('uses the meeting start for a one-time meeting, which has no occurrences', async () => {
      getMeetingByIdMock.mockResolvedValue({ committees: [{ uid: BOARD }], start_time: '2099-02-14T17:00:00Z', occurrences: [] });
      fetchArtifactsMock.mockResolvedValue([artifact('deck', '2099-01-20T09:00:00Z'), artifact('too-old', '2098-10-01T09:00:00Z')]);

      const result = await service.getForMeeting(req, 'meeting-1');

      expect(result.materials.map((m) => m.artifact_id)).toEqual(['deck']);
    });

    it('answers an empty list when the series history cannot be read, instead of widening the window', async () => {
      getPastOccurrencesMock.mockRejectedValue(new Error('query service down'));
      fetchArtifactsMock.mockResolvedValue([artifact('earlier-meeting', '2099-01-05T09:00:00Z')]);

      expect(await service.getForMeeting(req, 'meeting-1', OCC.feb)).toEqual(NONE);
      expect(getPastOccurrencesMock).toHaveBeenCalledWith(req, 'meeting-1', { throwOnFailure: true });
      expect(fetchArtifactsMock).not.toHaveBeenCalled();
    });

    it('answers an empty list when a past occurrence has a zero-date start, instead of reaching back to year 1', async () => {
      getPastOccurrencesMock.mockResolvedValue([{ meeting_and_occurrence_id: 'm-old', scheduled_start_time: '0001-01-01T00:00:00Z' }]);
      fetchArtifactsMock.mockResolvedValue([artifact('ancient', '2090-01-01T09:00:00Z')]);

      expect(await service.getForMeeting(req, 'meeting-1', OCC.feb)).toEqual(NONE);
      expect(fetchArtifactsMock).not.toHaveBeenCalled();
    });

    it('drops the address of a link that is not http(s), so it cannot reach a click handler', async () => {
      fetchArtifactsMock.mockResolvedValue([
        artifact('bad', '2099-01-20T09:00:00Z', { type: 'link', link_url: 'javascript:alert(1)', download_url: undefined, name: 'Pre-read' }),
      ]);

      const {
        materials: [material],
      } = await service.getForMeeting(req, 'meeting-1', OCC.feb);

      expect(material).toMatchObject({ type: 'link', name: 'Pre-read', url: undefined });
    });

    it('answers an empty list for an occurrence the meeting does not have', async () => {
      expect(await service.getForMeeting(req, 'meeting-1', '1234567890123')).toEqual(NONE);
    });

    it('still lists the files when the source messages cannot be read', async () => {
      messagesMock.mockRejectedValue(new Error('query service down'));

      const result = await service.getForMeeting(req, 'meeting-1', OCC.feb);

      expect(result.materials).toHaveLength(1);
      expect(result.materials[0].email).toBeUndefined();
    });

    it('links an artifact to its first message and never builds a URL from a malformed record', async () => {
      fetchArtifactsMock.mockResolvedValue([artifact('deck', '2099-01-20T09:00:00Z', { message_ids: [1001, 1002] })]);
      messagesMock.mockResolvedValue([{ message_id: '1001', subject: 'Agenda', msg_num: 77, group_domain: 'evil.example/x?', group_name: 'acme+board' }]);

      const result = await service.getForMeeting(req, 'meeting-1', OCC.feb);

      expect(result.materials[0].email).toMatchObject({ subject: 'Agenda', url: undefined });
    });

    it('asks for the board lists, so an artifact with no committee of its own is still found', async () => {
      fetchArtifactsMock.mockResolvedValue([artifact('untagged', '2099-01-20T09:00:00Z', { committee_uid: undefined })]);

      const result = await service.getForMeeting(req, 'meeting-1', OCC.feb);

      expect(result.materials.map((m) => m.artifact_id)).toEqual(['untagged']);
      expect(proxyRequestMock).toHaveBeenCalledWith(req, 'LFX_V2_SERVICE', '/query/resources', 'GET', {
        type: 'groupsio_mailing_list',
        tags: [`committee_uid:${BOARD}`],
      });
    });

    it('answers an empty list when the board has no mailing list, or its lists cannot be read', async () => {
      fetchListsMock.mockResolvedValueOnce([]);
      expect(await service.getForMeeting(req, 'meeting-1', OCC.feb)).toEqual(NONE);

      fetchListsMock.mockRejectedValueOnce(new Error('query service down'));
      expect(await service.getForMeeting(req, 'meeting-1', OCC.feb)).toEqual(NONE);
      expect(fetchArtifactsMock).not.toHaveBeenCalled();
    });

    it('answers an empty list when the artifacts cannot all be read, rather than count a partial set', async () => {
      fetchArtifactsMock.mockRejectedValue(new Error('page 2 failed'));

      expect(await service.getForMeeting(req, 'meeting-1', OCC.feb)).toEqual(NONE);
    });

    it('dates something sent again by the send that matched, and links that email', async () => {
      fetchArtifactsMock.mockResolvedValue([
        artifact('resent', '2099-01-02T09:00:00Z', { last_posted_at: '2099-01-22T09:00:00Z', message_ids: [900, 1001], last_posted_message_id: 1001 }),
      ]);

      const {
        materials: [material],
      } = await service.getForMeeting(req, 'meeting-1', OCC.feb);

      expect(material).toMatchObject({ received_at: '2099-01-22T09:00:00Z', email: { subject: 'Agenda' } });
    });

    it('links a resend to the last message recorded when the latest one is not named', async () => {
      fetchArtifactsMock.mockResolvedValue([
        artifact('resent', '2099-01-02T09:00:00Z', { last_posted_at: '2099-01-22T09:00:00Z', message_ids: [900, 1001], last_posted_message_id: undefined }),
      ]);

      messagesMock.mockResolvedValue([
        { message_id: '900', subject: 'First send' },
        { message_id: '1001', subject: 'Latest send' },
      ]);

      const {
        materials: [material],
      } = await service.getForMeeting(req, 'meeting-1', OCC.feb);

      expect(material.email).toMatchObject({ subject: 'Latest send' });
    });

    it('shows at most 25 and says how many it left out', async () => {
      fetchArtifactsMock.mockResolvedValue(Array.from({ length: 30 }, (_, i) => artifact(`f${i}`, '2099-01-20T09:00:00Z')));

      const result = await service.getForMeeting(req, 'meeting-1', OCC.feb);

      expect(result.materials).toHaveLength(25);
      expect(result.omitted_count).toBe(5);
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

      const {
        materials: [material],
      } = await service.getForMeeting(req, 'meeting-1', OCC.feb);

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

      expect(result.materials.map((m) => m.artifact_id)).toEqual(['deck']);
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

      expect(result.materials.map((m) => m.artifact_id)).toEqual(['deck']);
    });

    it('answers an empty list when the series history cannot be read', async () => {
      getPastOccurrencesMock.mockRejectedValue(new Error('query service down'));

      expect(await service.getForPastMeeting(req, 'past-1')).toEqual(NONE);
      expect(getPastOccurrencesMock).toHaveBeenCalledWith(req, 'meeting-1', { throwOnFailure: true });
      expect(fetchArtifactsMock).not.toHaveBeenCalled();
    });

    it('answers an empty list when the flag is off', async () => {
      isFlagEnabledMock.mockResolvedValue(false);

      expect(await service.getForPastMeeting(req, 'past-1')).toEqual(NONE);
      expect(getPastMeetingByIdMock).not.toHaveBeenCalled();
    });
  });

  describe('minutes and meetings scheduled on their own', () => {
    const october = { meeting_id: 'meeting-oct', title: 'Acme Governing Board Meeting - October', start_time: '2098-12-20T17:00:00Z' };
    const minutes = (date: string, sent: string) => artifact('minutes', sent, { filename: `Board Minutes ${date}.pdf` });
    const ids = async (): Promise<string[]> => (await service.getForMeeting(req, 'meeting-1')).materials.map((m) => m.artifact_id);

    beforeEach(() => {
      getMeetingByIdMock.mockResolvedValue({ committees: [{ uid: BOARD }], start_time: '2099-01-30T17:00:00Z', occurrences: [] });
      fetchArtifactsMock.mockResolvedValue([artifact('before', '2098-12-10T09:00:00Z'), artifact('deck', '2099-01-20T09:00:00Z')]);
      boardMeetingsMock.mockImplementation(async (type: string) => (type === 'v1_past_meeting' ? [october] : []));
    });

    it('starts after the board previous meeting when the series has nothing earlier', async () => {
      expect(await ids()).toEqual(['deck']);
    });

    it('does not let a planning call or another session of the same day end the window', async () => {
      boardMeetingsMock.mockResolvedValue([
        { ...october, title: 'Acme Board Planning Call', start_time: '2099-01-25T17:00:00Z' },
        { ...october, title: 'Acme Board Private Session', start_time: '2099-01-30T16:00:00Z' },
      ]);

      expect(await ids()).toEqual(['before', 'deck']);
    });

    it('does not read the board meetings for a later meeting of a series with no minutes', async () => {
      getPastOccurrencesMock.mockResolvedValue([{ meeting_and_occurrence_id: 'm-1', scheduled_start_time: '2099-01-10T17:00:00Z' }]);

      await ids();

      expect(boardMeetingsMock).not.toHaveBeenCalled();
    });

    it('does not read the board meetings for old minutes the series dates already leave out', async () => {
      getPastOccurrencesMock.mockResolvedValue([{ meeting_and_occurrence_id: 'm-1', scheduled_start_time: '2099-01-10T17:00:00Z' }]);
      fetchArtifactsMock.mockResolvedValue([minutes('2098-12-20', '2098-12-28T09:00:00Z')]);

      await ids();

      expect(boardMeetingsMock).not.toHaveBeenCalled();
    });

    it('reads the upcoming dates of a recurring board meeting returned without occurrences', async () => {
      const series = {
        meeting_id: 'meeting-series',
        title: 'Acme Governing Board Sync',
        start_time: '2099-01-25T17:00:00Z',
        duration: 60,
        timezone: 'UTC',
        recurrence: { type: 2, repeat_interval: 1, weekly_days: '1' },
      };
      boardMeetingsMock.mockImplementation(async (type: string) => (type === 'v1_meeting' ? [series] : [october]));
      // Named for the second date of the series, which only the recurrence rule knows.
      fetchArtifactsMock.mockResolvedValue([minutes('2099-02-01', '2099-01-28T09:00:00Z')]);
      // The rule is only expanded a limited way past the current date, so the clock sits next to the fixtures.
      vi.useFakeTimers({ toFake: ['Date'] });
      vi.setSystemTime(new Date('2099-01-15T00:00:00Z'));

      try {
        expect(await ids()).toEqual([]);
      } finally {
        vi.useRealTimers();
      }
    });

    it('answers an empty list when another board meeting has no readable date', async () => {
      boardMeetingsMock.mockImplementation(async (type: string) => (type === 'v1_past_meeting' ? [{ ...october, start_time: '' }] : []));

      expect(await service.getForMeeting(req, 'meeting-1')).toEqual(NONE);
    });

    it('gives each board list the window of its own board on a joint meeting', async () => {
      const second = 'committee-board-2';
      getMeetingByIdMock.mockResolvedValue({ committees: [{ uid: BOARD }, { uid: second }], start_time: '2099-01-30T17:00:00Z', occurrences: [] });
      getCommitteeBaseMock.mockImplementation(async (_req: Request, uid: string) => ({ uid, category: 'Board' }));
      fetchListsMock.mockResolvedValue([
        { uid: 'ml-1', group_id: 42, title: 'Acme Board', committees: [{ uid: BOARD }] },
        { uid: 'ml-2', group_id: 43, title: 'Acme Fund Board', committees: [{ uid: second }] },
      ]);
      fetchArtifactsMock.mockResolvedValue([
        artifact('first-board', '2099-01-20T09:00:00Z'),
        artifact('second-board', '2099-01-20T09:00:00Z', { group_id: 43 }),
      ]);
      boardMeetingsMock.mockImplementation(async (type: string) =>
        type === 'v1_past_meeting'
          ? [
              { ...october, start_time: '2099-01-10T17:00:00Z', committees: [{ uid: BOARD }] },
              { ...october, meeting_id: 'meeting-fund', start_time: '2099-01-25T17:00:00Z', committees: [{ uid: second }] },
            ]
          : []
      );

      expect(await ids()).toEqual(['first-board']);
    });

    it('does not count a board date the series lists as cancelled', async () => {
      const id = String(Date.parse('2099-01-25T17:00:00Z') / 1000);
      boardMeetingsMock.mockImplementation(async (type: string) =>
        type === 'v1_meeting'
          ? [{ ...october, occurrences: [{ occurrence_id: id, start_time: '2099-01-25T17:00:00Z' }], cancelled_occurrences: [id] }]
          : [october]
      );

      expect(await ids()).toEqual(['deck']);
    });

    it.each([
      ['has no occurrences listed', [], '2099-01-30T17:00:00Z'],
      ['lists only its earlier occurrences', [{ occurrence_id: '1', start_time: '2099-01-04T17:00:00Z' }], '2099-01-30T17:00:00Z'],
      ['has to be expanded far past today', [], '2099-09-30T17:00:00Z'],
    ])('works out the later dates of a board series that %s', async (_case, occurrences, viewed) => {
      const series = {
        meeting_id: 'meeting-series',
        title: 'Acme Governing Board Sync',
        start_time: '2099-01-04T17:00:00Z',
        duration: 60,
        timezone: 'UTC',
        recurrence: { type: 2, repeat_interval: 1, weekly_days: '1' },
        occurrences,
      };
      getMeetingByIdMock.mockResolvedValue({ committees: [{ uid: BOARD }], start_time: viewed, occurrences: [] });
      boardMeetingsMock.mockImplementation(async (type: string) => (type === 'v1_meeting' ? [series] : []));
      // Sent before the last Sunday ahead of the meeting, so only that date leaves it out.
      const lastSunday = new Date(Date.parse(viewed) - 7 * 24 * 60 * 60 * 1000).toISOString();
      fetchArtifactsMock.mockResolvedValue([artifact('old', lastSunday)]);
      vi.useFakeTimers({ toFake: ['Date'] });
      vi.setSystemTime(new Date('2099-01-02T00:00:00Z'));

      try {
        expect(await ids()).toEqual([]);
      } finally {
        vi.useRealTimers();
      }
    });

    describe('dates of a board series read from its rule', () => {
      const weekly = { type: 2, repeat_interval: 1, weekly_days: '1' };
      const seconds = (iso: string): string => String(Date.parse(iso) / 1000);
      const series = (extra: Record<string, unknown>) => ({
        meeting_id: 'meeting-series',
        title: 'Acme Governing Board Sync',
        start_time: '2099-01-04T17:00:00Z',
        duration: 60,
        timezone: 'UTC',
        recurrence: weekly,
        ...extra,
      });
      const shownFor = async (extra: Record<string, unknown>, sent: string, viewed = '2099-01-30T17:00:00Z'): Promise<string[]> => {
        getMeetingByIdMock.mockResolvedValue({ committees: [{ uid: BOARD }], start_time: viewed, occurrences: [] });
        boardMeetingsMock.mockImplementation(async (type: string) => (type === 'v1_meeting' ? [series(extra)] : []));
        fetchArtifactsMock.mockResolvedValue([artifact('file', sent)]);
        return ids();
      };

      beforeEach(() => {
        vi.useFakeTimers({ toFake: ['Date'] });
        vi.setSystemTime(new Date('2099-01-02T00:00:00Z'));
      });

      afterEach(() => {
        vi.useRealTimers();
      });

      it('does not bring back the rule time of a last occurrence moved earlier', async () => {
        const moved = { occurrence_id: seconds('2099-01-25T17:00:00Z'), start_time: '2099-01-24T17:00:00Z' };

        expect(await shownFor({ occurrences: [moved] }, '2099-01-24T20:00:00Z', '2099-01-27T17:00:00Z')).toEqual(['file']);
      });

      it('follows a cadence changed on a listed occurrence', async () => {
        const anchor = {
          occurrence_id: seconds('2099-01-04T17:00:00Z'),
          start_time: '2099-01-04T17:00:00Z',
          recurrence: { ...weekly, repeat_interval: 4 },
        };

        expect(await shownFor({ occurrences: [anchor] }, '2099-01-23T17:00:00Z')).toEqual(['file']);
      });

      it('does not count a cancelled day whose time differs from the rule time', async () => {
        const cancelled = [seconds('2099-01-25T15:00:00Z')];

        expect(await shownFor({ cancelled_occurrences: cancelled }, '2099-01-23T17:00:00Z')).toEqual(['file']);
      });

      it('counts the next occurrence when it is off the rule', async () => {
        expect(await shownFor({ next_occurrence_start_time: '2099-01-28T17:00:00Z' }, '2099-01-23T17:00:00Z')).toEqual([]);
      });
    });

    it('places minutes naming a past date by email time when a past meeting series cannot be read', async () => {
      getPastMeetingByIdMock.mockResolvedValue({ meeting_id: 'meeting-1', committees: [{ uid: BOARD }], scheduled_start_time: '2099-01-30T17:00:00Z' });
      getMeetingByIdMock.mockRejectedValue(new Error('not readable'));
      fetchArtifactsMock.mockResolvedValue([minutes('2099-01-02', '2099-01-20T09:00:00Z')]);
      vi.useFakeTimers({ toFake: ['Date'] });
      vi.setSystemTime(new Date('2099-02-15T00:00:00Z'));

      try {
        const { materials } = await service.getForPastMeeting(req, 'meeting-1-occurrence');
        expect(materials.map((m) => m.artifact_id)).toEqual(['minutes']);
      } finally {
        vi.useRealTimers();
      }
    });

    it('leaves out minutes naming a date still to come when a past meeting series cannot be read', async () => {
      getPastMeetingByIdMock.mockResolvedValue({ meeting_id: 'meeting-1', committees: [{ uid: BOARD }], scheduled_start_time: '2099-01-30T17:00:00Z' });
      getMeetingByIdMock.mockRejectedValue(new Error('not readable'));
      fetchArtifactsMock.mockResolvedValue([minutes('2099-03-14', '2099-01-20T09:00:00Z')]);

      expect((await service.getForPastMeeting(req, 'meeting-1-occurrence')).materials).toEqual([]);
    });

    it('shows minutes with the meeting they name, however late they were emailed', async () => {
      fetchArtifactsMock.mockResolvedValue([minutes('2099-01-30', '2099-03-01T09:00:00Z')]);

      expect(await ids()).toEqual(['minutes']);
    });

    it('leaves out minutes that name another board meeting', async () => {
      fetchArtifactsMock.mockResolvedValue([minutes('2098-12-20', '2099-01-20T09:00:00Z')]);

      expect(await ids()).toEqual([]);
    });

    it('places minutes by when they were emailed if no meeting was held on the date they name', async () => {
      fetchArtifactsMock.mockResolvedValue([minutes('2099-01-02', '2099-01-20T09:00:00Z')]);

      expect(await ids()).toEqual(['minutes']);
    });

    it('answers an empty list when the board meetings cannot be read', async () => {
      boardMeetingsMock.mockRejectedValue(new Error('query service down'));

      expect(await service.getForMeeting(req, 'meeting-1')).toEqual(NONE);
    });
  });
});
