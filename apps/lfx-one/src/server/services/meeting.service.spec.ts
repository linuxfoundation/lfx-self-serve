// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { QUERY_SERVICE_MAX_PAGES } from '@lfx-one/shared/constants';
import { RecurrenceType } from '@lfx-one/shared/enums';
import type {
  CreateMeetingRegistrantRequest,
  Meeting,
  MeetingAttachment,
  MeetingRegistrant,
  MeetingRsvp,
  MeetingUserInfo,
  PastMeetingParticipant,
  QueryServiceResponse,
  UpdateMeetingRegistrantRequest,
} from '@lfx-one/shared/interfaces';
import type * as RsvpCalculator from '@lfx-one/shared/utils/rsvp-calculator.util';
import { beforeEach, describe, expect, it, vi } from 'vitest';

// This app's vitest config resolves plain Node modules only — the `@lfx-one/shared/*` tsconfig
// path alias isn't wired here, so runtime shared subpaths and the constructed collaborators must be
// mocked (mirrors session-store.service.spec.ts / meeting.helper.spec.ts). Only the
// microservice-proxy call path is exercised; the query-service pagination helper runs for real.
const { proxyRequest, proxyRequestWithResponse, committeeSvc, accessCheckSvc, getUserVerifiedEmails } = vi.hoisted(() => ({
  getUserVerifiedEmails: vi.fn(),
  proxyRequest: vi.fn(),
  proxyRequestWithResponse: vi.fn(),
  committeeSvc: { getCommitteeById: vi.fn() },
  accessCheckSvc: { checkSingleAccess: vi.fn(), checkSingleAccessStrict: vi.fn(), addAccessToResources: vi.fn() },
}));

vi.mock('@lfx-one/shared/enums', async (importOriginal) => importOriginal());
vi.mock('@lfx-one/shared/utils', async () => ({
  // The real predicate, not a double: these tests are the only place the server-side lock is
  // exercised end to end, and a hand-written copy would stop tracking its normalization — the
  // casing, whitespace and string-coercion rules are the whole point of the gate. It is loaded
  // from its own module rather than the mocked barrel because the barrel reaches @angular/forms
  // and @angular/common/http, which this suite mocks the barrel to avoid in the first place.
  ...(await vi.importActual<typeof import('@lfx-one/shared/utils/meeting-attendee-lock.utils')>('@lfx-one/shared/utils/meeting-attendee-lock.utils')),
  buildRecurrenceNeverEndDate: vi.fn(),
  // Light doubles: the payload builder and the first-date check have their own specs in packages/shared, and the real module
  // reaches @angular/common/http through meeting.utils. These keep the call visible: the built body names the date it was built for.
  buildEndSeriesBeforeOccurrenceRequest: vi.fn((_meeting: unknown, occurrenceStartTime: string) => ({ built_for: occurrenceStartTime })),
  isFirstMeetingOccurrence: vi.fn(
    (meeting: { start_time: string }, occurrence: { start_time: string }) => Date.parse(occurrence.start_time) <= Date.parse(meeting.start_time)
  ),
  // Light doubles: the payload builder and the first-date check have their own specs in packages/shared, and the real module
  // reaches @angular/common/http through meeting.utils. These keep the call visible: the built body names the date it was built for.
  buildEndSeriesBeforeOccurrenceRequest: vi.fn((_meeting: unknown, occurrenceStartTime: string) => ({ built_for: occurrenceStartTime })),
  isFirstMeetingOccurrence: vi.fn(
    (meeting: { start_time: string }, occurrence: { start_time: string }) => Date.parse(occurrence.start_time) <= Date.parse(meeting.start_time)
  ),
  getPastMeetingTranscriptUrl: vi.fn(),
  // Intentionally a light behavioral double, not a frozen copy meant to track the real predicate:
  // it only needs to exercise the placeholder-vs-blank branch in this file's dedup tests. The
  // predicate's own placeholder-token coverage lives in meeting.utils.spec.ts — a future token
  // added there won't be reflected here, but that's the authoritative test for this behavior.
  isUnresolvableParticipantName: vi.fn((first?: string | null, last?: string | null) => {
    const tokens = [first, last].map((token) => (token ?? '').trim().toLowerCase());
    const meaningful = tokens.filter((token) => token && token !== 'unknown' && token !== '[unknown]');
    return meaningful.length === 0;
  }),
  mapITXResponseToMeetingRsvp: (await vi.importActual<typeof RsvpCalculator>('@lfx-one/shared/utils/rsvp-calculator.util')).mapITXResponseToMeetingRsvp,
  normalizeIndexedMeetingAiSummary: vi.fn((meeting) => meeting),
  normalizeIndexedMeetingInviteResponses: vi.fn((meeting) => meeting),
  selectPrimaryPastMeetingSummary: vi.fn(),
  // Exercise the actual occurrence resolver with the real roster/page-walk path.
  selectApplicableRsvp: (await vi.importActual<typeof RsvpCalculator>('@lfx-one/shared/utils/rsvp-calculator.util')).selectApplicableRsvp,
  selectPreviousRsvp: (await vi.importActual<typeof RsvpCalculator>('@lfx-one/shared/utils/rsvp-calculator.util')).selectPreviousRsvp,
  filterStaleRsvps: (await vi.importActual<typeof RsvpCalculator>('@lfx-one/shared/utils/rsvp-calculator.util')).filterStaleRsvps,
  // Real freshness id: a one-off meeting is judged against its own start.
  resolveRsvpFreshnessOccurrenceId: (meeting: { start_time?: string }) => String(Date.parse(meeting.start_time ?? '')),
  // The real unit-normalising comparison: a registrant row and the client can hold the same occurrence in seconds vs milliseconds.
  isSameOccurrenceId: (await vi.importActual<typeof RsvpCalculator>('@lfx-one/shared/utils/rsvp-calculator.util')).isSameOccurrenceId,
  occurrenceIdToMs: (await vi.importActual<typeof RsvpCalculator>('@lfx-one/shared/utils/rsvp-calculator.util')).occurrenceIdToMs,
  occurrenceIdToSeconds: (await vi.importActual<typeof RsvpCalculator>('@lfx-one/shared/utils/rsvp-calculator.util')).occurrenceIdToSeconds,
  // The real per-date guest rule, so the date's list and total are checked against what guest messages use (#7449).
  isMeetingMessageGuestOfOccurrence: (
    await vi.importActual<typeof import('@lfx-one/shared/utils/meeting-message.utils')>('@lfx-one/shared/utils/meeting-message.utils')
  ).isMeetingMessageGuestOfOccurrence,
  // The real host projection, so the past host read's output is what the controller sends (#6979).
  toPastMeetingHosts: (await vi.importActual<typeof import('@lfx-one/shared/utils/past-meeting.utils')>('@lfx-one/shared/utils/past-meeting.utils'))
    .toPastMeetingHosts,
}));
vi.mock('../helpers/poll-endpoint.helper', () => ({
  pollEndpoint: vi.fn(async ({ pollFn }: { pollFn: () => Promise<boolean> }) => {
    await pollFn();
    return true;
  }),
}));
vi.mock('./microservice-proxy.service', () => ({
  MicroserviceProxyService: class {
    public proxyRequest = proxyRequest;
    public proxyRequestWithResponse = proxyRequestWithResponse;
  },
}));
vi.mock('./access-check.service', () => ({
  AccessCheckService: vi.fn(function () {
    return accessCheckSvc;
  }),
}));
vi.mock('./committee.service', () => ({
  CommitteeService: vi.fn(function () {
    return committeeSvc;
  }),
}));
vi.mock('./project.service', () => ({ ProjectService: class {} }));
vi.mock('./user-verified-emails.service', () => ({
  UserVerifiedEmailsService: vi.fn(function () {
    return { getUserVerifiedEmails };
  }),
}));
vi.mock('../utils/auth-helper', () => ({
  getEffectiveEmail: vi.fn(),
  getEffectiveUsername: vi.fn(),
  getUsernameFromAuth: vi.fn(),
  stripAuthPrefix: (v: string) => v,
}));
vi.mock('../utils/m2m-token.util', () => ({ generateM2MToken: vi.fn(async () => 'm2m-token') }));
vi.mock('./logger.service', () => ({
  logger: { startOperation: vi.fn(() => 0), success: vi.fn(), error: vi.fn(), warning: vi.fn(), debug: vi.fn(), info: vi.fn(), sanitize: (v: unknown) => v },
}));

import type { Request } from 'express';

import { logger } from './logger.service';
import { MeetingService } from './meeting.service';
import { MicroserviceError, ResourceNotFoundError, ServiceValidationError } from '../errors';
import { getEffectiveEmail, getUsernameFromAuth } from '../utils/auth-helper';
import { getPastMeetingTranscriptUrl } from '@lfx-one/shared/utils';

const req = {} as unknown as Request;
const human = (id: string): MeetingUserInfo => ({ name: `User ${id}`, username: `user${id}`, email: `${id}@example.com` });

// Builds a single-page query-service response for the given meetings.
function pageOf(meetings: Partial<Meeting>[]): QueryServiceResponse<Meeting> {
  return { resources: meetings.map((m) => ({ id: `v1_meeting:${m.id}`, data: m as Meeting })), page_token: undefined } as QueryServiceResponse<Meeting>;
}

describe('MeetingService.getMeetingsByIds', () => {
  beforeEach(() => {
    proxyRequest.mockReset();
    accessCheckSvc.addAccessToResources
      .mockReset()
      .mockImplementation(async (_req: Request, meetings: Meeting[]) => meetings.map((meeting) => ({ ...meeting, organizer: meeting.id === 'a' })));
  });

  it('reads the listed meetings by their meeting_id tags and adds the organizer access field', async () => {
    proxyRequest.mockResolvedValueOnce({
      resources: [
        { id: 'v1_meeting:a', data: { id: 'a' } },
        { id: 'v1_meeting:b', data: {} },
      ],
      page_token: undefined,
    });

    const meetings = await new MeetingService().getMeetingsByIds(req, ['a', 'b']);

    expect(proxyRequest.mock.calls[0][4]).toEqual({ type: 'v1_meeting', tags: ['meeting_id:a', 'meeting_id:b'], page_size: 1000 });
    expect(accessCheckSvc.addAccessToResources).toHaveBeenCalledWith(req, expect.any(Array), 'v1_meeting', 'organizer');
    expect(meetings.map((meeting) => [meeting.id, meeting.organizer])).toEqual([
      ['a', true],
      ['b', false],
    ]);
  });
});

describe('MeetingService.resolveCreatedByForMeetings', () => {
  let service: MeetingService;

  beforeEach(() => {
    proxyRequest.mockReset();
    service = new MeetingService();
  });

  it('returns an empty map for an empty input without querying', async () => {
    const result = await service.resolveCreatedByForMeetings(req, []);

    expect(result.size).toBe(0);
    expect(proxyRequest).not.toHaveBeenCalled();
  });

  it('maps meeting uid → created_by/owner from the v1_meeting index', async () => {
    const ownerA = { name: 'Owner a', username: 'ownera', email: 'owner-a@example.com' };
    proxyRequest.mockResolvedValueOnce(
      pageOf([
        { id: 'a', created_by: human('a'), owner: ownerA },
        { id: 'b', created_by: human('b') },
      ])
    );

    const result = await service.resolveCreatedByForMeetings(req, ['a', 'b']);

    expect(result.get('a')).toEqual({ created_by: human('a'), owner: ownerA });
    expect(result.get('b')).toEqual({ created_by: human('b') });
    // Single chunk → single query; the tags param carries the batched OR list.
    expect(proxyRequest).toHaveBeenCalledTimes(1);
    expect(proxyRequest.mock.calls[0][4]).toMatchObject({ type: 'v1_meeting', tags: ['a', 'b'] });
  });

  it('falls back to the resource wrapper id when data.id is absent', async () => {
    // Mirrors getMeetings normalization: uid = data.id || resource.id.split(":").pop().
    proxyRequest.mockResolvedValueOnce({
      resources: [{ id: 'v1_meeting:xyz', data: { created_by: human('xyz') } }],
      page_token: undefined,
    });

    const result = await service.resolveCreatedByForMeetings(req, ['xyz']);

    expect(result.get('xyz')).toEqual({ created_by: human('xyz') });
  });

  it('dedupes repeated uids before querying', async () => {
    proxyRequest.mockResolvedValueOnce(pageOf([{ id: 'a', created_by: human('a') }]));

    await service.resolveCreatedByForMeetings(req, ['a', 'a', 'a']);

    expect(proxyRequest.mock.calls[0][4]).toMatchObject({ tags: ['a'] });
  });

  it('omits meetings that carry neither created_by nor owner, and keeps owner-only rows', async () => {
    const ownerOnly = { name: 'Owner c', username: 'ownerc', email: 'owner-c@example.com' };
    proxyRequest.mockResolvedValueOnce(pageOf([{ id: 'a', created_by: human('a') }, { id: 'b' }, { id: 'c', owner: ownerOnly }]));

    const result = await service.resolveCreatedByForMeetings(req, ['a', 'b', 'c']);

    expect(result.has('a')).toBe(true);
    expect(result.has('b')).toBe(false);
    expect(result.get('c')).toEqual({ owner: ownerOnly });
  });

  it('passes zero-valued owners through unfiltered — vetting happens in the callers', async () => {
    // Meetings predating the owner field carry an all-empty owner in the index; the map keeps it
    // so enrichMeetingsWithCreatedBy can vet via resolveMeetingOwner (and never write it).
    const zeroValuedOwner = { user_id: '', name: '', username: '', email: '', profile_picture: '' };
    proxyRequest.mockResolvedValueOnce(pageOf([{ id: 'a', owner: zeroValuedOwner }]));

    const result = await service.resolveCreatedByForMeetings(req, ['a']);

    expect(result.get('a')).toEqual({ owner: zeroValuedOwner });
  });

  it('batches at the 50-uid chunk boundary', async () => {
    const first = Array.from({ length: 50 }, (_, i) => ({ id: `m${i}`, created_by: human(`m${i}`) }));
    const second = [{ id: 'm50', created_by: human('m50') }];
    proxyRequest.mockResolvedValueOnce(pageOf(first)).mockResolvedValueOnce(pageOf(second));

    const result = await service.resolveCreatedByForMeetings(
      req,
      [...first, ...second].map((m) => m.id)
    );

    expect(proxyRequest).toHaveBeenCalledTimes(2);
    expect(proxyRequest.mock.calls[0][4].tags).toHaveLength(50);
    expect(proxyRequest.mock.calls[1][4].tags).toEqual(['m50']);
    expect(result.size).toBe(51);
  });

  it('skips a failing chunk and still returns results from the others', async () => {
    const first = Array.from({ length: 50 }, (_, i) => ({ id: `m${i}`, created_by: human(`m${i}`) }));
    proxyRequest.mockResolvedValueOnce(pageOf(first)).mockRejectedValueOnce(new Error('upstream 500'));

    const result = await service.resolveCreatedByForMeetings(req, [...first.map((m) => m.id), 'm50']);

    // First chunk resolved; second chunk failed and was skipped rather than throwing.
    expect(result.size).toBe(50);
    expect(result.has('m50')).toBe(false);
  });

  it('stops a chunk on a repeated page_token and keeps the rows already mapped (#4964)', async () => {
    proxyRequest
      .mockResolvedValueOnce({ ...pageOf([{ id: 'a', created_by: human('a') }]), page_token: 'same' })
      .mockResolvedValue({ ...pageOf([{ id: 'b', created_by: human('b') }]), page_token: 'same' });

    const result = await service.resolveCreatedByForMeetings(req, ['a', 'b']);

    expect(proxyRequest).toHaveBeenCalledTimes(2);
    expect(result.get('a')).toEqual({ created_by: human('a') });
    expect(result.get('b')).toEqual({ created_by: human('b') });
    expect(logger.warning).toHaveBeenCalledWith(
      req,
      'resolve_created_by_for_meetings',
      'Pagination stopped early for a chunk',
      expect.objectContaining({ page: 2, reason: 'repeated_page_token' })
    );
  });

  it('stops a chunk after QUERY_SERVICE_MAX_PAGES proxy calls of always-fresh tokens (#4964)', async () => {
    let calls = 0;
    proxyRequest.mockImplementation(async () => {
      calls++;
      return { ...pageOf([{ id: 'a', created_by: human('a') }]), page_token: `token-${calls}` };
    });

    const result = await service.resolveCreatedByForMeetings(req, ['a']);

    expect(proxyRequest).toHaveBeenCalledTimes(QUERY_SERVICE_MAX_PAGES);
    expect(result.get('a')).toEqual({ created_by: human('a') });
    expect(logger.warning).toHaveBeenCalledWith(
      req,
      'resolve_created_by_for_meetings',
      'Pagination stopped early for a chunk',
      expect.objectContaining({ page: QUERY_SERVICE_MAX_PAGES, reason: 'max_pages' })
    );
  });
});

describe('MeetingService.getMeetingHostKey', () => {
  let service: MeetingService;

  beforeEach(() => {
    proxyRequest.mockReset();
    service = new MeetingService();
  });

  it('queries v1_meeting_host_credentials with the correct type and meeting_id tag', async () => {
    proxyRequest.mockResolvedValueOnce({ resources: [] });

    await service.getMeetingHostKey(req, 'meeting-abc');

    expect(proxyRequest).toHaveBeenCalledTimes(1);
    const params = proxyRequest.mock.calls[0][4];
    expect(params.type).toBe('v1_meeting_host_credentials');
    expect(params.tags).toBe('meeting_id:meeting-abc');
    expect(params).not.toHaveProperty('limit');
  });

  it('returns the host_key from the first resource', async () => {
    proxyRequest.mockResolvedValueOnce({
      resources: [{ id: 'v1_meeting_host_credentials:meeting-abc', data: { host_key: '654321' } }],
    });

    const result = await service.getMeetingHostKey(req, 'meeting-abc');

    expect(result).toBe('654321');
  });

  it('returns null when the resources array is empty (user has no access or doc not yet indexed)', async () => {
    proxyRequest.mockResolvedValueOnce({ resources: [] });

    const result = await service.getMeetingHostKey(req, 'meeting-abc');

    expect(result).toBeNull();
  });

  it('returns null when host_key is absent from the data payload', async () => {
    proxyRequest.mockResolvedValueOnce({
      resources: [{ id: 'v1_meeting_host_credentials:meeting-abc', data: {} }],
    });

    const result = await service.getMeetingHostKey(req, 'meeting-abc');

    expect(result).toBeNull();
  });

  it('threads options.bearerToken into the proxy call, distinct from req.bearerToken', async () => {
    const reqWithToken = { bearerToken: 'req-token' } as unknown as Request;
    proxyRequest.mockResolvedValueOnce({ resources: [] });

    await service.getMeetingHostKey(reqWithToken, 'meeting-abc', { bearerToken: 'override-token' });

    expect(proxyRequest).toHaveBeenCalledTimes(1);
    // proxyRequest signature: (req, service, path, method, query, data, customHeaders, options)
    const options = proxyRequest.mock.calls[0][7];
    expect(options).toEqual({ bearerToken: 'override-token' });
  });
});

describe('MeetingService.getPastOccurrencesForMeeting', () => {
  let service: MeetingService;

  const pastRecord = (ms: number, overrides: Record<string, unknown> = {}) => ({
    id: `v1_past_meeting:series-1-${ms}`,
    data: {
      meeting_id: 'series-1',
      meeting_and_occurrence_id: `series-1-${ms}`,
      scheduled_start_time: new Date(ms).toISOString(),
      scheduled_end_time: new Date(ms + 30 * 60000).toISOString(),
      title: 'should not leak',
      ...overrides,
    },
  });

  beforeEach(() => {
    proxyRequest.mockReset();
    service = new MeetingService();
  });

  it('queries v1_past_meeting filtered by the series meeting_id without filter_grants', async () => {
    proxyRequest.mockResolvedValueOnce({ resources: [] });

    await service.getPastOccurrencesForMeeting(req, 'series-1');

    expect(proxyRequest).toHaveBeenCalledTimes(1);
    const params = proxyRequest.mock.calls[0][4];
    expect(params.type).toBe('v1_past_meeting');
    expect(params.filters).toEqual(['meeting_id:series-1']);
    expect(params).not.toHaveProperty('filter_grants');
  });

  it('maps records to minimal summaries sorted ascending by scheduled start', async () => {
    const t1 = Date.UTC(2026, 6, 16, 9, 30);
    const t2 = Date.UTC(2026, 6, 23, 9, 30);
    proxyRequest.mockResolvedValueOnce({ resources: [pastRecord(t2), pastRecord(t1)] });

    const result = await service.getPastOccurrencesForMeeting(req, 'series-1');

    expect(result.map((r) => r.meeting_and_occurrence_id)).toEqual([`series-1-${t1}`, `series-1-${t2}`]);
    // Minimal projection only — no title or other past-meeting fields
    expect(Object.keys(result[0]).sort()).toEqual(['meeting_and_occurrence_id', 'scheduled_end_time', 'scheduled_start_time']);
  });

  it('drops records missing meeting_and_occurrence_id or any start time', async () => {
    const t1 = Date.UTC(2026, 6, 16, 9, 30);
    proxyRequest.mockResolvedValueOnce({
      resources: [
        pastRecord(t1),
        pastRecord(t1 + 1, { meeting_and_occurrence_id: undefined }),
        pastRecord(t1 + 2, { scheduled_start_time: undefined, start_time: undefined }),
      ],
    });

    const result = await service.getPastOccurrencesForMeeting(req, 'series-1');

    expect(result).toHaveLength(1);
    expect(result[0].meeting_and_occurrence_id).toBe(`series-1-${t1}`);
  });

  it('falls back to start_time when the indexed record omits scheduled_start_time', async () => {
    const t1 = Date.UTC(2026, 6, 16, 9, 30);
    proxyRequest.mockResolvedValueOnce({
      resources: [pastRecord(t1, { scheduled_start_time: undefined, scheduled_end_time: undefined, start_time: new Date(t1).toISOString() })],
    });

    const result = await service.getPastOccurrencesForMeeting(req, 'series-1');

    expect(result).toHaveLength(1);
    expect(result[0].scheduled_start_time).toBe(new Date(t1).toISOString());
    expect(result[0].scheduled_end_time).toBeUndefined();
  });

  it('follows page_token pagination across pages', async () => {
    const t1 = Date.UTC(2026, 6, 16, 9, 30);
    const t2 = Date.UTC(2026, 6, 23, 9, 30);
    proxyRequest.mockResolvedValueOnce({ resources: [pastRecord(t1)], page_token: 'next' }).mockResolvedValueOnce({ resources: [pastRecord(t2)] });

    const result = await service.getPastOccurrencesForMeeting(req, 'series-1');

    expect(proxyRequest).toHaveBeenCalledTimes(2);
    expect(proxyRequest.mock.calls[1][4].page_token).toBe('next');
    expect(result).toHaveLength(2);
  });

  it('returns an empty list when the query service call fails', async () => {
    proxyRequest.mockRejectedValueOnce(new Error('query service down'));

    const result = await service.getPastOccurrencesForMeeting(req, 'series-1');

    expect(result).toEqual([]);
  });
});

describe('MeetingService.addMeetingRegistrantSelf', () => {
  let service: MeetingService;

  beforeEach(() => {
    proxyRequest.mockReset();
    service = new MeetingService();
  });

  it('posts to the self-register endpoint with required fields and returns the new registrant', async () => {
    const registrant = { uid: 'reg-abc', email: 'alice@example.com' };
    proxyRequest.mockResolvedValueOnce(registrant);

    const result = await service.addMeetingRegistrantSelf(req, 'mtg-1', {
      meeting_id: 'mtg-1',
      first_name: 'Alice',
      last_name: 'Liddell',
      email: 'alice@example.com',
    });

    expect(proxyRequest).toHaveBeenCalledTimes(1);
    const [, , path, method, , body, headers] = proxyRequest.mock.calls[0];
    expect(path).toBe('/itx/meetings/mtg-1/registrants/self');
    expect(method).toBe('POST');
    expect(body).toMatchObject({ first_name: 'Alice', last_name: 'Liddell' });
    expect(body).not.toHaveProperty('email');
    expect(body).not.toHaveProperty('username');
    expect(headers).toEqual({ 'X-Sync': 'true' });
    expect(result).toEqual(registrant);
  });

  it('omits optional fields when they are absent from the request', async () => {
    proxyRequest.mockResolvedValueOnce({ uid: 'reg-1' });

    await service.addMeetingRegistrantSelf(req, 'mtg-1', {
      meeting_id: 'mtg-1',
      first_name: 'Alice',
      last_name: 'Liddell',
      email: 'alice@example.com',
    });

    const [, , , , , body] = proxyRequest.mock.calls[0];
    expect(body).not.toHaveProperty('org');
    expect(body).not.toHaveProperty('job_title');
    expect(body).not.toHaveProperty('occurrence');
  });

  it('maps org_name to org and occurrence_id to occurrence when provided', async () => {
    proxyRequest.mockResolvedValueOnce({ uid: 'reg-1' });

    await service.addMeetingRegistrantSelf(req, 'mtg-1', {
      meeting_id: 'mtg-1',
      first_name: 'Alice',
      last_name: 'Liddell',
      email: 'alice@example.com',
      org_name: 'Linux Foundation',
      job_title: 'Engineer',
      occurrence_id: 'occ-42',
    });

    const [, , , , , body] = proxyRequest.mock.calls[0];
    expect(body).toMatchObject({ org: 'Linux Foundation', job_title: 'Engineer', occurrence: 'occ-42' });
    expect(body).not.toHaveProperty('org_name');
    expect(body).not.toHaveProperty('occurrence_id');
  });
});

describe('MeetingService.removeMeetingRegistrantSelf', () => {
  let service: MeetingService;

  const registrantRow = (uid: string, type: 'direct' | 'committee'): MeetingRegistrant => ({ uid, type }) as MeetingRegistrant;

  beforeEach(() => {
    proxyRequest.mockReset();
    service = new MeetingService();
  });

  it('deletes the caller registrant through the self endpoint with the registrant_id query param', async () => {
    vi.spyOn(service, 'getMeetingRegistrantsForUser').mockResolvedValueOnce([registrantRow('reg-1', 'direct')]);
    proxyRequest.mockResolvedValueOnce(undefined);

    const removed = await service.removeMeetingRegistrantSelf(req, 'mtg-1', 'alice@example.com', 'alice', 'm2m-token');

    expect(removed).toEqual({ removed_registrant_ids: ['reg-1'], remaining_registrant_ids: [] });
    expect(proxyRequest).toHaveBeenCalledTimes(1);
    const [, , path, method, query] = proxyRequest.mock.calls[0];
    expect(path).toBe('/itx/meetings/mtg-1/registrants/self');
    expect(method).toBe('DELETE');
    expect(query).toEqual({ registrant_id: 'reg-1' });
  });

  it('removes a saved UID before indexing using only the caller-token self endpoint', async () => {
    const lookup = vi.spyOn(service, 'getMeetingRegistrantsForUser').mockResolvedValueOnce([]);
    proxyRequest.mockResolvedValueOnce(undefined);
    await expect(service.removeMeetingRegistrantSelf(req, 'mtg-1', 'alice@example.com', 'alice', 'm2m-token', 'saved-self')).resolves.toEqual({
      removed_registrant_ids: ['saved-self'],
      remaining_registrant_ids: [],
    });
    expect(lookup).toHaveBeenCalledWith(req, 'mtg-1', 'alice@example.com', 'alice', 'm2m-token', true);
    expect(proxyRequest).toHaveBeenCalledExactlyOnceWith(req, 'LFX_V2_SERVICE', '/itx/meetings/mtg-1/registrants/self', 'DELETE', {
      registrant_id: 'saved-self',
    });
  });

  it('deduplicates indexed and hinted IDs while including every distinct registration', async () => {
    vi.spyOn(service, 'getMeetingRegistrantsForUser').mockResolvedValueOnce([registrantRow('reg-a', 'direct'), registrantRow('reg-a', 'direct')]);
    proxyRequest.mockResolvedValue(undefined);
    const result = await service.removeMeetingRegistrantSelf(req, 'mtg-1', 'alice@example.com', 'alice', 'm2m-token', 'saved-self');
    expect(result.removed_registrant_ids).toEqual(['reg-a', 'saved-self']);
    expect(proxyRequest).toHaveBeenCalledTimes(2);
  });

  it('does not delete an indexed UID twice when it is also supplied as the saved hint', async () => {
    vi.spyOn(service, 'getMeetingRegistrantsForUser').mockResolvedValueOnce([registrantRow('reg-a', 'direct')]);
    proxyRequest.mockResolvedValue(undefined);
    await service.removeMeetingRegistrantSelf(req, 'mtg-1', 'alice@example.com', 'alice', 'm2m-token', 'reg-a');
    expect(proxyRequest).toHaveBeenCalledTimes(1);
  });

  it('requires a complete lookup even with a saved hint', async () => {
    const error = new Error('incomplete lookup');
    vi.spyOn(service, 'getMeetingRegistrantsForUser').mockRejectedValueOnce(error);
    await expect(service.removeMeetingRegistrantSelf(req, 'mtg-1', 'alice@example.com', 'alice', 'm2m-token', 'saved-self')).rejects.toBe(error);
    expect(proxyRequest).not.toHaveBeenCalled();
  });

  it.each([403, 404])('propagates an ownership or meeting-binding rejection (%s) without elevated retries', async (statusCode) => {
    vi.spyOn(service, 'getMeetingRegistrantsForUser').mockResolvedValueOnce([]);
    const error = Object.assign(new Error('not the caller registration for this meeting'), { statusCode });
    proxyRequest.mockRejectedValueOnce(error);
    await expect(service.removeMeetingRegistrantSelf(req, 'mtg-1', 'alice@example.com', 'alice', 'm2m-token', 'foreign-self')).rejects.toBe(error);
    expect(proxyRequest).toHaveBeenCalledExactlyOnceWith(req, 'LFX_V2_SERVICE', '/itx/meetings/mtg-1/registrants/self', 'DELETE', {
      registrant_id: 'foreign-self',
    });
  });

  it('never counts a forbidden hint as removed when an indexed own row succeeds', async () => {
    vi.spyOn(service, 'getMeetingRegistrantsForUser').mockResolvedValueOnce([registrantRow('reg-a', 'direct')]);
    proxyRequest.mockResolvedValueOnce(undefined).mockRejectedValueOnce(Object.assign(new Error('forbidden'), { statusCode: 403 }));
    vi.spyOn(service, 'getRawMeetingRsvps').mockResolvedValueOnce([]);
    await expect(service.removeMeetingRegistrantSelf(req, 'mtg-1', 'alice@example.com', 'alice', 'm2m-token', 'foreign-self')).resolves.toMatchObject({
      removed_registrant_ids: ['reg-a'],
      remaining_registrant_ids: ['foreign-self'],
    });
  });

  it('looks the registrants up under the supplied M2M token and requires a complete result', async () => {
    const lookup = vi.spyOn(service, 'getMeetingRegistrantsForUser').mockResolvedValueOnce([registrantRow('reg-1', 'direct')]);
    proxyRequest.mockResolvedValueOnce(undefined);

    await service.removeMeetingRegistrantSelf(req, 'mtg-1', 'alice@example.com', 'alice', 'm2m-token');

    expect(lookup).toHaveBeenCalledWith(req, 'mtg-1', 'alice@example.com', 'alice', 'm2m-token', true);
  });

  it('removes a committee row together with a direct one', async () => {
    vi.spyOn(service, 'getMeetingRegistrantsForUser').mockResolvedValueOnce([registrantRow('reg-c', 'committee'), registrantRow('reg-d', 'direct')]);
    proxyRequest.mockResolvedValue(undefined);

    const result = await service.removeMeetingRegistrantSelf(req, 'mtg-1', 'alice@example.com', undefined, 'm2m-token');

    expect(result).toEqual({ removed_registrant_ids: ['reg-c', 'reg-d'], remaining_registrant_ids: [] });
    expect(proxyRequest.mock.calls.map((call) => call[4])).toEqual([{ registrant_id: 'reg-c' }, { registrant_id: 'reg-d' }]);
  });

  it.each([true, false])('returns exact removed and remaining IDs when the first delete succeeds: %s', async (firstSucceeds) => {
    vi.spyOn(service, 'getMeetingRegistrantsForUser').mockResolvedValueOnce([registrantRow('reg-1', 'direct'), registrantRow('reg-2', 'direct')]);
    if (firstSucceeds) {
      proxyRequest.mockResolvedValueOnce(undefined).mockRejectedValueOnce(new Error('upstream down'));
    } else {
      proxyRequest.mockRejectedValueOnce(new Error('upstream down')).mockResolvedValueOnce(undefined);
    }
    proxyRequest.mockResolvedValueOnce({ resources: [] });

    const result = await service.removeMeetingRegistrantSelf(req, 'mtg-1', 'alice@example.com', 'alice', 'm2m-token');

    expect(result).toEqual({
      removed_registrant_ids: [firstSucceeds ? 'reg-1' : 'reg-2'],
      remaining_registrant_ids: [firstSucceeds ? 'reg-2' : 'reg-1'],
      remaining_rsvps: [],
    });
    expect(proxyRequest).toHaveBeenCalledTimes(3);
  });

  it('recovers only the surviving registration raw history using the user-token query path', async () => {
    vi.spyOn(service, 'getMeetingRegistrantsForUser').mockResolvedValueOnce([registrantRow('reg-1', 'direct'), registrantRow('reg-2', 'direct')]);
    const survivor = {
      id: 'survivor-all',
      meeting_id: 'mtg-1',
      registrant_id: 'reg-2',
      username: 'alice',
      email: 'alice@example.com',
      response_type: 'accepted',
      scope: 'all',
      created_at: '2026-01-01T00:00:00Z',
      modified_at: '2026-01-02T00:00:00Z',
    } as MeetingRsvp;
    const scoped = {
      ...survivor,
      id: 'survivor-single',
      response_type: 'declined',
      scope: 'single',
      occurrence_id: '1791930600',
      created_at: '2026-02-01T00:00:00Z',
      modified_at: '2026-02-02T00:00:00Z',
    } as MeetingRsvp;
    const staleDeleted = { ...survivor, id: 'deleted-newest', registrant_id: 'reg-1', modified_at: '2026-03-01T00:00:00Z' };
    const otherPerson = { ...survivor, id: 'other-person', registrant_id: 'reg-other', username: 'bob', email: 'bob@example.com' };
    const otherMeeting = { ...survivor, id: 'other-meeting', meeting_id: 'mtg-other' };
    proxyRequest
      .mockResolvedValueOnce(undefined)
      .mockRejectedValueOnce(new Error('delete failed'))
      .mockResolvedValueOnce({ resources: [staleDeleted, survivor, scoped, otherPerson, otherMeeting].map((rsvp) => ({ id: rsvp.id, data: rsvp })) });
    const history = vi.spyOn(service, 'getRawMeetingRsvps');

    const result = await service.removeMeetingRegistrantSelf(req, 'mtg-1', 'alice@example.com', 'alice', 'm2m-token');

    expect(result).toEqual({ removed_registrant_ids: ['reg-1'], remaining_registrant_ids: ['reg-2'], remaining_rsvps: [survivor, scoped] });
    expect(history).toHaveBeenCalledWith(req, 'mtg-1', undefined, true);
    expect(proxyRequest.mock.calls[2]).toEqual([
      req,
      'LFX_V2_SERVICE',
      '/query/resources',
      'GET',
      { tags: 'meeting_id:mtg-1', type: 'v1_meeting_rsvp', page_size: 1000 },
      undefined,
      undefined,
      undefined,
    ]);
  });

  it('preserves partial deletion outcomes and omits history when the history query fails', async () => {
    vi.spyOn(service, 'getMeetingRegistrantsForUser').mockResolvedValueOnce([registrantRow('reg-1', 'direct'), registrantRow('reg-2', 'direct')]);
    const historyError = new Error('history unavailable');
    proxyRequest.mockResolvedValueOnce(undefined).mockRejectedValueOnce(new Error('delete failed')).mockRejectedValueOnce(historyError);

    const result = await service.removeMeetingRegistrantSelf(req, 'mtg-1', 'alice@example.com', 'alice', 'm2m-token');

    expect(result).toEqual({ removed_registrant_ids: ['reg-1'], remaining_registrant_ids: ['reg-2'] });
    expect(result).not.toHaveProperty('remaining_rsvps');
    expect(logger.warning).toHaveBeenCalledWith(
      req,
      'remove_meeting_registrant_self',
      'Failed to fetch remaining registration RSVP history after partial removal',
      { meeting_id: 'mtg-1', err: historyError }
    );
  });

  it('returns all successful registrant IDs when multiple registrations are removed', async () => {
    vi.spyOn(service, 'getMeetingRegistrantsForUser').mockResolvedValueOnce([registrantRow('reg-1', 'direct'), registrantRow('reg-2', 'direct')]);
    proxyRequest.mockResolvedValue(undefined);
    const history = vi.spyOn(service, 'getRawMeetingRsvps');

    const result = await service.removeMeetingRegistrantSelf(req, 'mtg-1', 'alice@example.com', 'alice', 'm2m-token');

    expect(result).toEqual({ removed_registrant_ids: ['reg-1', 'reg-2'], remaining_registrant_ids: [] });
    expect(history).not.toHaveBeenCalled();
  });

  it('fails when none of the rows could be removed', async () => {
    vi.spyOn(service, 'getMeetingRegistrantsForUser').mockResolvedValueOnce([registrantRow('reg-1', 'direct'), registrantRow('reg-2', 'direct')]);
    proxyRequest.mockRejectedValue(new Error('upstream down'));
    const history = vi.spyOn(service, 'getRawMeetingRsvps');

    await expect(service.removeMeetingRegistrantSelf(req, 'mtg-1', 'alice@example.com', 'alice', 'm2m-token')).rejects.toThrow('upstream down');
    expect(proxyRequest).toHaveBeenCalledTimes(2);
    expect(history).not.toHaveBeenCalled();
  });

  it('removes a registration that came only from a committee', async () => {
    vi.spyOn(service, 'getMeetingRegistrantsForUser').mockResolvedValueOnce([registrantRow('reg-c', 'committee')]);
    proxyRequest.mockResolvedValueOnce(undefined);

    const result = await service.removeMeetingRegistrantSelf(req, 'mtg-1', 'alice@example.com', undefined, 'm2m-token');

    expect(result).toEqual({ removed_registrant_ids: ['reg-c'], remaining_registrant_ids: [] });
    expect(proxyRequest.mock.calls[0][4]).toEqual({ registrant_id: 'reg-c' });
  });

  it('throws not found when the caller is not a registrant, without calling upstream', async () => {
    vi.spyOn(service, 'getMeetingRegistrantsForUser').mockResolvedValueOnce([]);

    await expect(service.removeMeetingRegistrantSelf(req, 'mtg-1', 'alice@example.com', undefined, 'm2m-token')).rejects.toMatchObject({ statusCode: 404 });
    expect(proxyRequest).not.toHaveBeenCalled();
  });

  it('propagates an upstream failure', async () => {
    vi.spyOn(service, 'getMeetingRegistrantsForUser').mockResolvedValueOnce([registrantRow('reg-1', 'direct')]);
    proxyRequest.mockRejectedValueOnce(new Error('upstream down'));

    await expect(service.removeMeetingRegistrantSelf(req, 'mtg-1', 'alice@example.com', 'alice', 'm2m-token')).rejects.toThrow('upstream down');
  });
});

describe('MeetingService.resendMeetingInvitationSelf', () => {
  let service: MeetingService;

  // Real occurrence ids are epoch timestamps (Unix seconds from Zoom/ITX), a week apart; the comparison parses them as such.
  const OCC_A = '1893456000';
  const OCC_B = '1894060800';
  const OCC_C = '1894665600';

  const registrantRow = (uid: string, type: 'direct' | 'committee', occurrenceId: string | null = null): MeetingRegistrant =>
    ({ uid, type, occurrence_id: occurrenceId }) as MeetingRegistrant;

  const resendTarget = (rows: MeetingRegistrant[], occurrenceId?: string): Promise<string> => {
    vi.spyOn(service, 'getMeetingRegistrantsForUser').mockResolvedValueOnce(rows);
    proxyRequest.mockResolvedValueOnce(undefined);

    return service.resendMeetingInvitationSelf(req, 'mtg-1', 'alice@example.com', 'alice', 'm2m-token', occurrenceId);
  };

  beforeEach(() => {
    proxyRequest.mockReset();
    service = new MeetingService();
  });

  describe('choosing the registration for the viewed occurrence', () => {
    it('sends a series-wide committee row when the direct row is scoped to a different occurrence', async () => {
      const registrantId = await resendTarget([registrantRow('reg-direct-a', 'direct', OCC_A), registrantRow('reg-committee-series', 'committee')], OCC_B);

      expect(registrantId).toBe('reg-committee-series');
      expect(proxyRequest.mock.calls[0][2]).toBe('/itx/meetings/mtg-1/registrants/reg-committee-series/self_resend');
    });

    it.each([
      ['a registrant row in milliseconds, viewed in seconds', '1893456000000', '1893456000'],
      ['a registrant row in seconds, viewed in milliseconds', '1893456000', '1893456000000'],
      ['the same unit on both sides', '1893456000', '1893456000'],
    ])('matches the scoped row across occurrence id units: %s', async (_label, rowOccurrenceId, viewedOccurrenceId) => {
      const registrantId = await resendTarget(
        [registrantRow('reg-direct-series', 'direct'), registrantRow('reg-committee-scoped', 'committee', rowOccurrenceId)],
        viewedOccurrenceId
      );

      expect(registrantId).toBe('reg-committee-scoped');
    });

    it('does not match a row scoped to a different instant, whatever the units', async () => {
      const registrantId = await resendTarget(
        [registrantRow('reg-direct-series', 'direct'), registrantRow('reg-committee-other', 'committee', '1894060800000')],
        '1893456000'
      );

      expect(registrantId).toBe('reg-direct-series');
    });

    it('prefers the row scoped to the viewed occurrence over a series-wide row', async () => {
      const registrantId = await resendTarget([registrantRow('reg-series', 'direct'), registrantRow('reg-scoped-b', 'committee', OCC_B)], OCC_B);

      expect(registrantId).toBe('reg-scoped-b');
    });

    it('prefers a direct row over a committee row within the rows that fit', async () => {
      const registrantId = await resendTarget(
        [registrantRow('reg-committee-b', 'committee', OCC_B), registrantRow('reg-direct-b', 'direct', OCC_B), registrantRow('reg-direct-series', 'direct')],
        OCC_B
      );

      expect(registrantId).toBe('reg-direct-b');
    });

    it('prefers a series-wide row when no occurrence is given', async () => {
      const registrantId = await resendTarget([registrantRow('reg-direct-a', 'direct', OCC_A), registrantRow('reg-committee-series', 'committee')]);

      expect(registrantId).toBe('reg-committee-series');
    });

    it.each([undefined, ''])('treats an occurrence of %j as none', async (occurrenceId) => {
      const registrantId = await resendTarget([registrantRow('reg-scoped-a', 'direct', OCC_A), registrantRow('reg-series', 'direct')], occurrenceId);

      expect(registrantId).toBe('reg-series');
    });

    it('still resends, to the direct row, when no row fits the viewed occurrence', async () => {
      const registrantId = await resendTarget([registrantRow('reg-committee-a', 'committee', OCC_A), registrantRow('reg-direct-c', 'direct', OCC_C)], OCC_B);

      expect(registrantId).toBe('reg-direct-c');
    });

    it('falls back to the first row when none fits and none is direct', async () => {
      const registrantId = await resendTarget(
        [registrantRow('reg-committee-a', 'committee', OCC_A), registrantRow('reg-committee-c', 'committee', OCC_C)],
        OCC_B
      );

      expect(registrantId).toBe('reg-committee-a');
    });
  });

  it('posts to the self_resend endpoint for the caller registrant and returns its id', async () => {
    vi.spyOn(service, 'getMeetingRegistrantsForUser').mockResolvedValueOnce([registrantRow('reg-1', 'direct')]);
    proxyRequest.mockResolvedValueOnce(undefined);

    const registrantId = await service.resendMeetingInvitationSelf(req, 'mtg-1', 'alice@example.com', 'alice', 'm2m-token');

    expect(registrantId).toBe('reg-1');
    expect(proxyRequest).toHaveBeenCalledTimes(1);
    const [, , path, method] = proxyRequest.mock.calls[0];
    expect(path).toBe('/itx/meetings/mtg-1/registrants/reg-1/self_resend');
    expect(method).toBe('POST');
  });

  it('looks the registrant up under the M2M token but sends the resend without a token override', async () => {
    const lookup = vi.spyOn(service, 'getMeetingRegistrantsForUser').mockResolvedValueOnce([registrantRow('reg-1', 'direct')]);
    proxyRequest.mockResolvedValueOnce(undefined);

    await service.resendMeetingInvitationSelf(req, 'mtg-1', 'alice@example.com', 'alice', 'm2m-token');

    expect(lookup).toHaveBeenCalledWith(req, 'mtg-1', 'alice@example.com', 'alice', 'm2m-token');
    // [req, service, path, method, query, body, headers]: nothing past the method, so upstream sees the user's own token
    expect(proxyRequest.mock.calls[0].slice(4)).toEqual([]);
  });

  it('resends once, to the direct row, when the caller also has a committee row', async () => {
    vi.spyOn(service, 'getMeetingRegistrantsForUser').mockResolvedValueOnce([registrantRow('reg-c', 'committee'), registrantRow('reg-d', 'direct')]);
    proxyRequest.mockResolvedValueOnce(undefined);

    const registrantId = await service.resendMeetingInvitationSelf(req, 'mtg-1', 'alice@example.com', undefined, 'm2m-token');

    expect(registrantId).toBe('reg-d');
    expect(proxyRequest).toHaveBeenCalledTimes(1);
    expect(proxyRequest.mock.calls[0][2]).toBe('/itx/meetings/mtg-1/registrants/reg-d/self_resend');
  });

  it('falls back to the first row when the caller only has a committee row', async () => {
    vi.spyOn(service, 'getMeetingRegistrantsForUser').mockResolvedValueOnce([registrantRow('reg-c', 'committee')]);
    proxyRequest.mockResolvedValueOnce(undefined);

    await expect(service.resendMeetingInvitationSelf(req, 'mtg-1', 'alice@example.com', undefined, 'm2m-token')).resolves.toBe('reg-c');
  });

  it('throws not found without calling upstream when the caller has no registration', async () => {
    vi.spyOn(service, 'getMeetingRegistrantsForUser').mockResolvedValueOnce([]);

    await expect(service.resendMeetingInvitationSelf(req, 'mtg-1', 'alice@example.com', 'alice', 'm2m-token')).rejects.toBeInstanceOf(ResourceNotFoundError);
    expect(proxyRequest).not.toHaveBeenCalled();
  });

  it('propagates an upstream failure', async () => {
    vi.spyOn(service, 'getMeetingRegistrantsForUser').mockResolvedValueOnce([registrantRow('reg-1', 'direct')]);
    proxyRequest.mockRejectedValueOnce(new Error('upstream 403'));

    await expect(service.resendMeetingInvitationSelf(req, 'mtg-1', 'alice@example.com', 'alice', 'm2m-token')).rejects.toThrow('upstream 403');
  });

  it('encodes a hostile registrant id rather than letting it alter the path', async () => {
    vi.spyOn(service, 'getMeetingRegistrantsForUser').mockResolvedValueOnce([registrantRow('../x?y', 'direct')]);
    proxyRequest.mockResolvedValueOnce(undefined);

    await service.resendMeetingInvitationSelf(req, 'mtg-1', 'alice@example.com', undefined, 'm2m-token');

    expect(proxyRequest.mock.calls[0][2]).toBe('/itx/meetings/mtg-1/registrants/..%2Fx%3Fy/self_resend');
  });
});

describe('MeetingService.getMeetingRegistrantsByEmail', () => {
  let service: MeetingService;

  beforeEach(() => {
    proxyRequest.mockReset();
    service = new MeetingService();
  });

  it('sends page_size on the gate-check walk', async () => {
    proxyRequest.mockResolvedValueOnce({ resources: [] });

    await service.getMeetingRegistrantsByEmail(req, 'meeting-1', 'user@example.com');

    const [, , , , query] = proxyRequest.mock.calls[0];
    expect(query.page_size).toBe(1000);
  });

  it('matches the stored casing or the lowercased copy', async () => {
    proxyRequest.mockResolvedValueOnce({ resources: [] });

    await service.getMeetingRegistrantsByEmail(req, 'meeting-1', 'User@Example.com');

    const [, , , , query] = proxyRequest.mock.calls[0];
    expect(query.filters).toEqual(['meeting_id:meeting-1']);
    expect(query.filters_or).toEqual(['email:user@example.com', 'case_insensitive_email:user@example.com']);
  });
});

describe('MeetingService verified-email registrant lookup (PCC-1570)', () => {
  let service: MeetingService;
  const registrantPage = (rows: Partial<MeetingRegistrant>[]) => ({
    resources: rows.map((row) => ({ id: `v1_meeting_registrant:${row.uid}`, data: row })),
  });

  beforeEach(() => {
    proxyRequest.mockReset();
    getUserVerifiedEmails.mockReset();
    getUserVerifiedEmails.mockResolvedValue({ emails: ['user+meetings@example.com'], preferenceEmail: null, incomplete: false });
    service = new MeetingService();
  });

  it('matches the current user case-insensitively without resolving other emails', async () => {
    proxyRequest.mockResolvedValueOnce(registrantPage([]));

    const rows = await service.getMeetingRegistrantsForUser(req, 'm-1', 'User@Example.com', undefined, 'm2m');

    expect(rows).toEqual([]);
    expect(proxyRequest.mock.calls[0][4].filters_or).toEqual(['email:user@example.com', 'case_insensitive_email:user@example.com']);
    expect(getUserVerifiedEmails).not.toHaveBeenCalled();
    expect(proxyRequest).toHaveBeenCalledTimes(1);
  });

  it('returns nothing without querying when there is no email or username', async () => {
    const rows = await service.getMeetingRegistrantsForUser(req, 'm-1', undefined, undefined);

    expect(rows).toEqual([]);
    expect(proxyRequest).not.toHaveBeenCalled();
  });

  it('queries the other verified emails in one call', async () => {
    getUserVerifiedEmails.mockResolvedValue({
      emails: ['user@example.com', 'user+meetings@example.com', 'alt@example.org'],
      preferenceEmail: null,
      incomplete: false,
    });
    proxyRequest.mockResolvedValueOnce(registrantPage([{ uid: 'reg-2', email: 'user+meetings@example.com' }]));

    const result = await service.getMeetingRegistrantsByVerifiedEmails(req, 'm-1', 'User@Example.com');

    expect(result.registrants.map((row) => row.uid)).toEqual(['reg-2']);
    expect(proxyRequest).toHaveBeenCalledTimes(1);
    const [, , , , params] = proxyRequest.mock.calls[0];
    expect(params).toMatchObject({
      filters: ['meeting_id:m-1'],
      filters_or: [
        'email:user+meetings@example.com',
        'case_insensitive_email:user+meetings@example.com',
        'email:alt@example.org',
        'case_insensitive_email:alt@example.org',
      ],
    });
  });

  it('skips the query when there are no other verified emails', async () => {
    getUserVerifiedEmails.mockResolvedValue({ emails: ['user@example.com'], preferenceEmail: null, incomplete: false });

    const result = await service.getMeetingRegistrantsByVerifiedEmails(req, 'm-1', 'user@example.com');

    expect(result).toEqual({ registrants: [], lookupFailed: false });
    expect(proxyRequest).not.toHaveBeenCalled();
  });

  it('orders matches by email priority', async () => {
    getUserVerifiedEmails.mockResolvedValue({
      emails: ['pref@example.com', 'alt@example.org'],
      preferenceEmail: 'pref@example.com',
      incomplete: false,
    });
    proxyRequest.mockResolvedValueOnce(
      registrantPage([
        { uid: 'reg-alt', email: 'alt@example.org' },
        { uid: 'reg-pref', email: 'Pref@Example.com' },
      ])
    );

    const result = await service.getMeetingRegistrantsByVerifiedEmails(req, 'm-1', undefined);

    expect(result.registrants.map((row) => row.uid)).toEqual(['reg-pref', 'reg-alt']);
    expect(logger.info).toHaveBeenCalledWith(
      req,
      'get_meeting_registrants_by_verified_emails',
      expect.any(String),
      expect.objectContaining({ matched_source: 'meeting_invite_preference' })
    );
    expect(result.lookupFailed).toBe(false);
  });

  it('reports a failed lookup only when nothing matched', async () => {
    getUserVerifiedEmails.mockResolvedValue({ emails: [], preferenceEmail: null, incomplete: true });

    const result = await service.getMeetingRegistrantsByVerifiedEmails(req, 'm-1', 'user@example.com');

    expect(result).toEqual({ registrants: [], lookupFailed: true });
    expect(proxyRequest).not.toHaveBeenCalled();
  });

  it('does not report a failed lookup when a partial lookup still matched', async () => {
    getUserVerifiedEmails.mockResolvedValue({ emails: ['user+meetings@example.com'], preferenceEmail: null, incomplete: true });
    proxyRequest.mockResolvedValueOnce(registrantPage([{ uid: 'reg-2', email: 'user+meetings@example.com' }]));

    const result = await service.getMeetingRegistrantsByVerifiedEmails(req, 'm-1', 'user@example.com');

    expect(result.lookupFailed).toBe(false);
    expect(result.registrants).toHaveLength(1);
  });

  it('propagates a query-service failure', async () => {
    proxyRequest.mockRejectedValue(Object.assign(new Error('boom'), { statusCode: 400 }));

    await expect(service.getMeetingRegistrantsByVerifiedEmails(req, 'm-1', undefined)).rejects.toThrow('boom');
  });
});

describe('MeetingService.getMeetingAttachments', () => {
  let service: MeetingService;

  const attachmentRecord = (id: string) => ({ id: `v1_meeting_attachment:${id}`, data: { uid: id, meeting_id: 'meeting-1' } as MeetingAttachment });

  beforeEach(() => {
    proxyRequest.mockReset();
    service = new MeetingService();
  });

  it("follows page_token so an occurrence's attachments on a later page are not lost", async () => {
    proxyRequest
      .mockResolvedValueOnce({ resources: [attachmentRecord('other-date')], page_token: 'next' })
      .mockResolvedValueOnce({ resources: [attachmentRecord('this-date')] });

    const result = await service.getMeetingAttachments(req, 'meeting-1');

    expect(result.map((a) => a.uid)).toEqual(['other-date', 'this-date']);
    expect(proxyRequest.mock.calls[1][4]).toEqual({ type: 'v1_meeting_attachment', parent: 'meeting:meeting-1', page_token: 'next' });
  });

  it('rejects instead of returning a truncated list when a later page fails', async () => {
    proxyRequest.mockResolvedValueOnce({ resources: [attachmentRecord('a')], page_token: 'next' }).mockRejectedValueOnce(new Error('query service down'));

    await expect(service.getMeetingAttachments(req, 'meeting-1')).rejects.toThrow('query service down');
  });
});

describe('MeetingService.getMeetingRegistrants', () => {
  let service: MeetingService;

  const registrantRecord = (id: string) => ({ id: `v1_meeting_registrant:${id}`, data: { uid: id, email: `${id}@example.com` } as MeetingRegistrant });

  beforeEach(() => {
    proxyRequest.mockReset();
    service = new MeetingService();
  });

  it('returns the partial roster by default when a later page fails', async () => {
    proxyRequest.mockResolvedValueOnce({ resources: [registrantRecord('a')], page_token: 'next' }).mockRejectedValueOnce(new Error('query service down'));

    const result = await service.getMeetingRegistrants(req, 'meeting-1');

    expect(result).toHaveLength(1);
    expect(result[0].uid).toBe('a');
  });

  it('rejects instead of returning a truncated roster when failOnPartial is true', async () => {
    proxyRequest.mockResolvedValueOnce({ resources: [registrantRecord('a')], page_token: 'next' }).mockRejectedValueOnce(new Error('query service down'));

    await expect(service.getMeetingRegistrants(req, 'meeting-1', false, undefined, true)).rejects.toThrow('query service down');
  });

  describe('when the meeting read that supplies response resets fails', () => {
    beforeEach(() => {
      const rsvp = { id: 'rsvp-1', registrant_id: 'a', response_type: 'accepted', scope: 'all', created_at: '2026-01-01T00:00:00Z' };
      proxyRequest.mockImplementation((_req: unknown, _svc: string, _path: string, _method: string, params?: { type?: string }) => {
        if (params?.type === 'v1_meeting_registrant') return Promise.resolve({ resources: [registrantRecord('a')] });
        if (params?.type === 'v1_meeting_rsvp') return Promise.resolve({ resources: [{ id: 'v1_meeting_rsvp:rsvp-1', data: rsvp }] });
        return Promise.reject(new Error('meeting read unavailable'));
      });
    });

    it('rejects for a strict caller instead of treating stale answers as current', async () => {
      await expect(service.getMeetingRegistrants(req, 'meeting-1', true, undefined, false, undefined, undefined, false, true)).rejects.toThrow(
        'meeting read unavailable'
      );
    });

    it('keeps the answers visible for a display read, even one that needs the complete roster', async () => {
      const result = await service.getMeetingRegistrants(req, 'meeting-1', true, undefined, true);

      expect(result[0].rsvp?.id).toBe('rsvp-1');
    });
  });

  it('stops paging once the roster exceeds maxResults, without fetching remaining pages', async () => {
    proxyRequest
      .mockResolvedValueOnce({ resources: [registrantRecord('a'), registrantRecord('b')], page_token: 'next' })
      .mockResolvedValueOnce({ resources: [registrantRecord('c')], page_token: 'next-2' });

    const result = await service.getMeetingRegistrants(req, 'meeting-1', false, undefined, true, 2);

    // Exceeded maxResults (2) after page 2 (3 accumulated) — page 3 is never requested even
    // though page_token: 'next-2' would otherwise continue pagination.
    expect(result).toHaveLength(3);
    expect(proxyRequest).toHaveBeenCalledTimes(2);
  });

  it('pages to completion when the roster stays within maxResults', async () => {
    proxyRequest.mockResolvedValueOnce({ resources: [registrantRecord('a')] });

    const result = await service.getMeetingRegistrants(req, 'meeting-1', false, undefined, true, 50);

    expect(result).toHaveLength(1);
    expect(proxyRequest).toHaveBeenCalledTimes(1);
  });

  it('sends page_size on the roster walk', async () => {
    proxyRequest.mockResolvedValueOnce({ resources: [registrantRecord('a')] });

    await service.getMeetingRegistrants(req, 'meeting-1');

    const [, , , , query] = proxyRequest.mock.calls[0];
    expect(query.page_size).toBe(1000);
  });

  it('clamps page_size to maxResults + 1 instead of always requesting the full 1000', async () => {
    proxyRequest.mockResolvedValueOnce({ resources: [registrantRecord('a')] });

    await service.getMeetingRegistrants(req, 'meeting-1', false, undefined, true, 50);

    const [, , , , query] = proxyRequest.mock.calls[0];
    expect(query.page_size).toBe(51);
  });

  it('threads options.bearerToken through to the roster-walk proxyRequest call', async () => {
    proxyRequest.mockResolvedValueOnce({ resources: [registrantRecord('a')] });

    await service.getMeetingRegistrants(req, 'meeting-1', false, undefined, false, undefined, { bearerToken: 'm2m-token' });

    const [, , , , , , , options] = proxyRequest.mock.calls[0];
    expect(options).toEqual({ bearerToken: 'm2m-token' });
  });

  it.each(['single', 'this_and_following'] as const)(
    'retains older all attendance and preview ahead of newer %s responses in an unresolved roster',
    async (scope) => {
      const { countRegistrantAttendance, buildAttendeePreviewFromRegistrants } = await import('@lfx-one/shared/utils/rsvp-calculator.util');
      const all = { id: 'all-a', registrant_id: 'a', response_type: 'accepted', scope: 'all', modified_at: '2026-01-01T00:00:00Z' } as MeetingRsvp;
      const scoped = {
        ...all,
        id: 'scoped-a',
        scope,
        response_type: 'declined',
        occurrence_id: '4071031200000',
        modified_at: '2026-02-01T00:00:00Z',
      } as MeetingRsvp;
      const scopedOnly = { ...scoped, id: 'scoped-b', registrant_id: 'b' };
      proxyRequest.mockImplementation(async (_req, _service, _path, _method, params) => ({
        resources:
          params.type === 'v1_meeting_registrant'
            ? [registrantRecord('b'), registrantRecord('a')]
            : [all, scoped, scopedOnly].map((row) => ({ id: `v1_meeting_rsvp:${row.id}`, data: row })),
      }));

      const roster = await service.getMeetingRegistrants(req, 'meeting-1', true, undefined, false, undefined, { bearerToken: 'm2m-token' }, true);
      expect(roster.map((row) => row.rsvp)).toEqual([null, all]);
      expect(countRegistrantAttendance(roster, { inviteResponsesEnabled: true })).toEqual({ accepted: 1, declined: 0, maybe: 0, total: 2 });
      expect(buildAttendeePreviewFromRegistrants(roster).map((person) => person.key)).toEqual(['a', 'b']);
      expect(proxyRequest).toHaveBeenCalledTimes(2);
      expect(proxyRequest.mock.calls.every((call) => call[7]?.bearerToken === 'm2m-token')).toBe(true);

      const resolved = await service.getMeetingRegistrants(req, 'meeting-1', true, '4071031200');
      expect(resolved.map((row) => row.rsvp)).toEqual([scopedOnly, scoped]);
      const unrelated = await service.getMeetingRegistrants(req, 'meeting-1', true, '4070944800');
      expect(unrelated.map((row) => row.rsvp)).toEqual([null, all]);
      const aggregate = await service.getMeetingRegistrants(req, 'meeting-1', true);
      expect(aggregate.map((row) => row.rsvp)).toEqual([scopedOnly, scoped]);
    }
  );

  it('fetches the registrant roster exactly once when includeRsvp is true, not twice via getMeetingRsvps', async () => {
    const rsvpRecord = (registrantId: string) => ({
      id: `v1_meeting_rsvp:${registrantId}`,
      data: { registrant_id: registrantId, response_type: 'accepted' } as unknown as MeetingRsvp,
    });
    proxyRequest
      .mockResolvedValueOnce({ resources: [registrantRecord('a'), registrantRecord('b')] }) // roster walk
      .mockResolvedValueOnce({ resources: [rsvpRecord('a')] }); // RSVP walk (getRawMeetingRsvps)

    const result = await service.getMeetingRegistrants(req, 'meeting-1', true);

    // 3 proxyRequest calls: one roster page, one RSVP page, and the meeting read that supplies its
    // response resets. Prior to the dedup fix, includeRsvp routed through getMeetingRsvps, which
    // re-walked the roster a second time.
    expect(proxyRequest).toHaveBeenCalledTimes(3);
    expect(result).toHaveLength(2);
    expect((result[0] as any).rsvp).toBeTruthy();
    expect((result[1] as any).rsvp).toBeNull();
  });

  it('returns registrants without rsvp data when the RSVP fetch fails, instead of throwing', async () => {
    proxyRequest.mockResolvedValueOnce({ resources: [registrantRecord('a')] }).mockRejectedValueOnce(new Error('rsvp service down'));

    const result = await service.getMeetingRegistrants(req, 'meeting-1', true);

    expect(result).toHaveLength(1);
    expect((result[0] as any).rsvp).toBeUndefined();
  });

  it('rejects instead of silently returning registrants without RSVP data when failOnPartial is true', async () => {
    proxyRequest.mockImplementation((_req: unknown, _svc: string, _path: string, _method: string, params?: { type?: string }) => {
      if (params?.type === 'v1_meeting_registrant') return Promise.resolve({ resources: [registrantRecord('a')] });
      if (params?.type === 'v1_meeting_rsvp') return Promise.reject(new Error('rsvp fetch down'));
      return Promise.resolve({ resources: [{ data: { id: 'meeting-1', start_time: '2099-01-01T10:00:00Z' } }] });
    });

    await expect(service.getMeetingRegistrants(req, 'meeting-1', true, undefined, true)).rejects.toThrow('rsvp fetch down');
  });

  // A guest invited to one date only belongs to that date's list, not to every date of the series (#7449).
  describe.each([false, true])('scoped to a date, with includeRsvp %s', (includeRsvp) => {
    const FIRST_DATE = '4070944800';
    const SECOND_DATE = '4071031200';

    const uidsFor = async (occurrenceId?: string) =>
      (await service.getMeetingRegistrants(req, 'meeting-1', includeRsvp, occurrenceId)).map((registrant) => registrant.uid);

    beforeEach(() => {
      const scopedRecord = (id: string, scope: Record<string, string>) => {
        const record = registrantRecord(id);
        return { ...record, data: { ...record.data, ...scope } };
      };
      proxyRequest.mockImplementation(async (_req, _service, _path, _method, params) => ({
        resources:
          params?.type === 'v1_meeting_registrant'
            ? [
                registrantRecord('all-dates'),
                scopedRecord('first-only', { occurrence: FIRST_DATE }),
                scopedRecord('second-only', { occurrence_id: `${SECOND_DATE}000` }),
              ]
            : [],
      }));
    });

    it('lists a single-date guest on their date only, and all-dates guests on every date', async () => {
      await expect(uidsFor(FIRST_DATE)).resolves.toEqual(['all-dates', 'first-only']);
      await expect(uidsFor(SECOND_DATE)).resolves.toEqual(['all-dates', 'second-only']);
    });

    it('matches a date in seconds with the same date in milliseconds', async () => {
      await expect(uidsFor(`${FIRST_DATE}000`)).resolves.toEqual(['all-dates', 'first-only']);
    });

    it('lists only all-dates guests for an id that cannot be parsed', async () => {
      await expect(uidsFor('not-a-date')).resolves.toEqual(['all-dates']);
    });

    it('returns every guest when no date is asked for', async () => {
      await expect(uidsFor()).resolves.toEqual(['all-dates', 'first-only', 'second-only']);
    });
  });
});

describe('MeetingService.getRawMeetingRsvps', () => {
  let service: MeetingService;

  beforeEach(() => {
    proxyRequest.mockReset();
    service = new MeetingService();
  });

  it('sends page_size on the RSVP walk and threads options.bearerToken through', async () => {
    proxyRequest.mockResolvedValueOnce({ resources: [] });

    await service.getRawMeetingRsvps(req, 'meeting-1', { bearerToken: 'm2m-token' });

    const [, , , , query, , , options] = proxyRequest.mock.calls[0];
    expect(query.page_size).toBe(1000);
    expect(options).toEqual({ bearerToken: 'm2m-token' });
  });

  it('rethrows on a partial page failure when failOnPartial is true', async () => {
    proxyRequest
      .mockResolvedValueOnce({ resources: [], page_token: 'next' }) // page 1
      .mockRejectedValueOnce(new Error('query service down')); // page 2

    await expect(service.getRawMeetingRsvps(req, 'meeting-1', undefined, true)).rejects.toThrow('query service down');
  });
});

describe('MeetingService.getMeetingRsvps', () => {
  let service: MeetingService;

  const registrantRecord = (id: string) => ({ id: `v1_meeting_registrant:${id}`, data: { uid: id, email: `${id}@example.com` } as MeetingRegistrant });
  const rsvpRecord = (registrantId: string) => ({
    id: `v1_meeting_rsvp:${registrantId}`,
    data: { registrant_id: registrantId, response_type: 'accepted' } as unknown as MeetingRsvp,
  });

  beforeEach(() => {
    proxyRequest.mockReset();
    service = new MeetingService();
  });

  it('filters RSVPs down to currently-active registrants', async () => {
    proxyRequest
      .mockResolvedValueOnce({ resources: [rsvpRecord('a'), rsvpRecord('stale-registrant')] }) // RSVP walk
      .mockResolvedValueOnce({ resources: [registrantRecord('a')] }); // registrant walk (failOnPartial: true)

    const result = await service.getMeetingRsvps(req, 'meeting-1');

    expect(result).toHaveLength(1);
    expect(result[0].registrant_id).toBe('a');
  });

  it('sends page_size on both the RSVP walk and its own registrant walk', async () => {
    proxyRequest.mockResolvedValueOnce({ resources: [rsvpRecord('a')] }).mockResolvedValueOnce({ resources: [registrantRecord('a')] });

    await service.getMeetingRsvps(req, 'meeting-1');

    const rsvpQuery = proxyRequest.mock.calls[0][4];
    const registrantQuery = proxyRequest.mock.calls[1][4];
    expect(rsvpQuery.page_size).toBe(1000);
    expect(registrantQuery.page_size).toBe(1000);
  });

  it('returns RSVPs unfiltered when the registrant fetch fails, rather than hiding data', async () => {
    proxyRequest.mockResolvedValueOnce({ resources: [rsvpRecord('a'), rsvpRecord('b')] }).mockRejectedValueOnce(new Error('query service down'));

    const result = await service.getMeetingRsvps(req, 'meeting-1');

    expect(result).toHaveLength(2);
  });

  it('returns the raw RSVP count unchanged when a later registrant page rejects mid-walk', async () => {
    proxyRequest
      .mockResolvedValueOnce({ resources: [rsvpRecord('a'), rsvpRecord('b')] }) // RSVP walk (single page)
      .mockResolvedValueOnce({ resources: [registrantRecord('a')], page_token: 'next' }) // registrant walk, page 1
      .mockRejectedValueOnce(new Error('query service down')); // registrant walk, page 2 rejects

    const result = await service.getMeetingRsvps(req, 'meeting-1');

    // The registrant walk uses failOnPartial: true, so a page-2 failure throws instead of
    // returning a truncated roster; getMeetingRsvps catches that and falls back to the
    // unfiltered RSVP set rather than filtering against an incomplete registrant list.
    expect(result).toHaveLength(2);
    expect(result.map((r) => r.registrant_id)).toEqual(['a', 'b']);
  });
});

describe('MeetingService.getMeetingRsvpForCurrentUser — unresolved recurring history', () => {
  it.each(['single', 'this_and_following'] as const)("selects only the viewer's all-date answer before a newer %s response", async (scope) => {
    vi.mocked(getEffectiveEmail).mockReturnValue('synthetic@example.com');
    const service = new MeetingService();
    vi.spyOn(service, 'getMeetingRegistrantsForUser').mockResolvedValue([{ uid: 'synthetic-registrant' } as MeetingRegistrant]);
    const all = {
      id: 'synthetic-all',
      meeting_id: 'synthetic-series',
      registrant_id: 'synthetic-registrant',
      response_type: 'accepted',
      scope: 'all',
      created_at: '2026-01-01T00:00:00Z',
    } as MeetingRsvp;
    const scoped = {
      ...all,
      id: 'synthetic-scoped',
      response_type: 'declined',
      scope,
      occurrence_id: '4071031200',
      created_at: '2026-02-01T00:00:00Z',
    } as MeetingRsvp;
    // The narrow query only returns this viewer's registrant rows' answers (#6978).
    const history = vi.spyOn(service, 'getMeetingRsvpsForRegistrants').mockResolvedValue([all, scoped]);

    expect((await service.getMeetingRsvpForCurrentUser(req, 'synthetic-series', undefined, true))?.id).toBe(all.id);
    expect(history).toHaveBeenCalledWith(req, 'synthetic-series', ['synthetic-registrant']);
    expect((await service.getMeetingRsvpForCurrentUser(req, 'synthetic-series', '4071031200', true))?.id).toBe(scoped.id);
    expect((await service.getMeetingRsvpForCurrentUser(req, 'synthetic-series'))?.id).toBe(scoped.id);
    history.mockResolvedValue([scoped]);
    expect(await service.getMeetingRsvpForCurrentUser(req, 'synthetic-series', undefined, true)).toBeNull();
  });
});

describe('MeetingService.getAuthorizedRegistrantsForImport', () => {
  let service: MeetingService;

  const COMMITTEE_UID = 'committee-1';
  const MEETING_UID = 'meeting-1';

  const registrantRecord = (id: string) => ({ id: `v1_meeting_registrant:${id}`, data: { uid: id, email: `${id}@example.com` } as MeetingRegistrant });
  // getMeetingById issues exactly one proxyRequest call (no committees on the fixture, so the
  // committee-name-map enrichment path is skipped).
  const meetingResponse = (projectUid: string) => ({ id: MEETING_UID, project_uid: projectUid });

  beforeEach(() => {
    proxyRequest.mockReset();
    committeeSvc.getCommitteeById.mockReset();
    accessCheckSvc.checkSingleAccess.mockReset();
    accessCheckSvc.checkSingleAccessStrict.mockReset();
    accessCheckSvc.checkSingleAccessStrict.mockResolvedValue(true);
    service = new MeetingService();
  });

  it('rejects a committee writer who does not organize the meeting, before reading the roster', async () => {
    committeeSvc.getCommitteeById.mockResolvedValue({ uid: COMMITTEE_UID, project_uid: 'project-1' });
    accessCheckSvc.checkSingleAccess.mockResolvedValue(true);
    accessCheckSvc.checkSingleAccessStrict.mockResolvedValue(false);
    proxyRequest.mockResolvedValueOnce(meetingResponse('project-1'));

    await expect(service.getAuthorizedRegistrantsForImport(req, MEETING_UID, COMMITTEE_UID)).rejects.toMatchObject({ statusCode: 403 });
    expect(accessCheckSvc.checkSingleAccessStrict).toHaveBeenCalledWith(req, { resource: 'v1_meeting', id: MEETING_UID, access: 'organizer' });
    expect(proxyRequest).toHaveBeenCalledTimes(1);
  });

  it('propagates an unresolvable organizer check instead of reporting it as a denial', async () => {
    committeeSvc.getCommitteeById.mockResolvedValue({ uid: COMMITTEE_UID, project_uid: 'project-1' });
    accessCheckSvc.checkSingleAccess.mockResolvedValue(true);
    accessCheckSvc.checkSingleAccessStrict.mockRejectedValue(new Error('access-check unreachable'));
    proxyRequest.mockResolvedValueOnce(meetingResponse('project-1'));

    await expect(service.getAuthorizedRegistrantsForImport(req, MEETING_UID, COMMITTEE_UID)).rejects.toThrow('access-check unreachable');
  });

  it('rejects when the caller lacks writer access and the committee is not invite_only', async () => {
    committeeSvc.getCommitteeById.mockResolvedValue({ uid: COMMITTEE_UID, project_uid: 'project-1', join_mode: 'open' });
    accessCheckSvc.checkSingleAccess.mockResolvedValue(false);
    proxyRequest.mockResolvedValueOnce(meetingResponse('project-1'));

    await expect(service.getAuthorizedRegistrantsForImport(req, MEETING_UID, COMMITTEE_UID)).rejects.toMatchObject({ statusCode: 403 });
  });

  it('passes through for a non-writer *member* on an invite_only committee — mirrors canSendMemberInvites()', async () => {
    committeeSvc.getCommitteeById.mockResolvedValue({ uid: COMMITTEE_UID, project_uid: 'project-1', join_mode: 'invite_only', my_role: 'Member' });
    accessCheckSvc.checkSingleAccess.mockResolvedValue(false);
    proxyRequest.mockResolvedValueOnce(meetingResponse('project-1')).mockResolvedValueOnce({ resources: [registrantRecord('a')] });

    const result = await service.getAuthorizedRegistrantsForImport(req, MEETING_UID, COMMITTEE_UID);

    expect(committeeSvc.getCommitteeById).toHaveBeenCalledWith(req, COMMITTEE_UID, { includeMembership: true });
    expect(result).toHaveLength(1);
  });

  it('rejects a non-writer, non-member on an invite_only committee — join_mode alone does not prove membership', async () => {
    committeeSvc.getCommitteeById.mockResolvedValue({ uid: COMMITTEE_UID, project_uid: 'project-1', join_mode: 'invite_only' });
    accessCheckSvc.checkSingleAccess.mockResolvedValue(false);
    proxyRequest.mockResolvedValueOnce(meetingResponse('project-1'));

    await expect(service.getAuthorizedRegistrantsForImport(req, MEETING_UID, COMMITTEE_UID)).rejects.toMatchObject({ statusCode: 403 });
  });

  it('rejects when the committee and meeting belong to different projects', async () => {
    committeeSvc.getCommitteeById.mockResolvedValue({ uid: COMMITTEE_UID, project_uid: 'project-1' });
    accessCheckSvc.checkSingleAccess.mockResolvedValue(true);
    proxyRequest.mockResolvedValueOnce(meetingResponse('project-2'));

    await expect(service.getAuthorizedRegistrantsForImport(req, MEETING_UID, COMMITTEE_UID)).rejects.toMatchObject({ statusCode: 403 });
  });

  it('passes through when the caller is a writer on a same-project committee', async () => {
    committeeSvc.getCommitteeById.mockResolvedValue({ uid: COMMITTEE_UID, project_uid: 'project-1' });
    accessCheckSvc.checkSingleAccess.mockResolvedValue(true);
    proxyRequest.mockResolvedValueOnce(meetingResponse('project-1')).mockResolvedValueOnce({ resources: [registrantRecord('a')] });

    const result = await service.getAuthorizedRegistrantsForImport(req, MEETING_UID, COMMITTEE_UID);

    expect(accessCheckSvc.checkSingleAccess).toHaveBeenCalledWith(req, { resource: 'committee', id: COMMITTEE_UID, access: 'writer' });
    expect(result).toEqual([{ uid: 'a', email: 'a@example.com' }]);
  });

  it('rejects an authorized import once the roster exceeds the size cap, bounding the fetch itself', async () => {
    committeeSvc.getCommitteeById.mockResolvedValue({ uid: COMMITTEE_UID, project_uid: 'project-1' });
    accessCheckSvc.checkSingleAccess.mockResolvedValue(true);
    const bigPage = { resources: Array.from({ length: 51 }, (_, i) => registrantRecord(`r${i}`)) };
    proxyRequest.mockResolvedValueOnce(meetingResponse('project-1')).mockResolvedValueOnce(bigPage);

    await expect(service.getAuthorizedRegistrantsForImport(req, MEETING_UID, COMMITTEE_UID)).rejects.toMatchObject({
      statusCode: 400,
      validationErrors: [expect.objectContaining({ message: 'This meeting has more than 50 registrants — imports are limited to 50 per meeting.' })],
    });
    // maxResults bounds the fetch itself: one page already exceeds the cap, so pagination never
    // continues even though the fixture's single page doesn't set page_token either way.
    expect(proxyRequest).toHaveBeenCalledTimes(2);
  });

  it('requests page_size 51, not 1000, since the import cap only needs 51 rows to reject', async () => {
    committeeSvc.getCommitteeById.mockResolvedValue({ uid: COMMITTEE_UID, project_uid: 'project-1' });
    accessCheckSvc.checkSingleAccess.mockResolvedValue(true);
    proxyRequest.mockResolvedValueOnce(meetingResponse('project-1')).mockResolvedValueOnce({ resources: [registrantRecord('a')] });

    await service.getAuthorizedRegistrantsForImport(req, MEETING_UID, COMMITTEE_UID);

    const [, , , , query] = proxyRequest.mock.calls[1];
    expect(query.page_size).toBe(51);
  });
});

describe('MeetingService.getAuthorizedCompleteRegistrants', () => {
  let service: MeetingService;

  const MEETING_UID = 'meeting-1';
  const registrantRecord = (id: string) => ({ id: `v1_meeting_registrant:${id}`, data: { uid: id, email: `${id}@example.com` } as MeetingRegistrant });

  beforeEach(() => {
    proxyRequest.mockReset();
    accessCheckSvc.checkSingleAccessStrict.mockReset();
    service = new MeetingService();
  });

  // The guard, not the listing, is the security property: upstream applies no per-user filtering
  // to v1_meeting_registrant, so an unauthorized caller reaching the walk at all is the leak.
  it('refuses a non-organizer with a 403 before any registrant is fetched', async () => {
    accessCheckSvc.checkSingleAccessStrict.mockResolvedValue(false);

    await expect(service.getAuthorizedCompleteRegistrants(req, MEETING_UID)).rejects.toMatchObject({ statusCode: 403 });
    expect(proxyRequest).not.toHaveBeenCalled();
  });

  // The resource *type* is load-bearing, not incidental: organizer tuples live on `v1_meeting`, so
  // probing the bare `meeting` type finds nothing and fails closed on the very organizers this path
  // exists to serve. The stub answers `true` either way, so only this assertion catches the drift.
  it('probes organizer access on the v1_meeting type, not writer access on some other resource', async () => {
    accessCheckSvc.checkSingleAccessStrict.mockResolvedValue(true);
    proxyRequest.mockResolvedValueOnce({ resources: [registrantRecord('a')] });

    await service.getAuthorizedCompleteRegistrants(req, MEETING_UID);

    expect(accessCheckSvc.checkSingleAccessStrict).toHaveBeenCalledWith(req, { resource: 'v1_meeting', id: MEETING_UID, access: 'organizer' });
  });

  it('returns the roster for an organizer', async () => {
    accessCheckSvc.checkSingleAccessStrict.mockResolvedValue(true);
    proxyRequest.mockResolvedValueOnce({ resources: [registrantRecord('a')] });

    const result = await service.getAuthorizedCompleteRegistrants(req, MEETING_UID);

    expect(result).toEqual([{ uid: 'a', email: 'a@example.com' }]);
  });

  it('preserves an older all response through the authorized complete-roster path', async () => {
    accessCheckSvc.checkSingleAccessStrict.mockResolvedValue(true);
    const all = { id: 'all-a', registrant_id: 'a', scope: 'all', response_type: 'accepted', modified_at: '2026-01-01T00:00:00Z' } as MeetingRsvp;
    const single = { ...all, id: 'single-a', scope: 'single', response_type: 'declined', modified_at: '2026-02-01T00:00:00Z' } as MeetingRsvp;
    proxyRequest
      .mockResolvedValueOnce({ resources: [registrantRecord('a')] })
      .mockResolvedValueOnce({ resources: [all, single].map((row) => ({ id: row.id, data: row })) });
    const [result] = await service.getAuthorizedCompleteRegistrants(req, MEETING_UID, true, undefined, true);
    expect(result.rsvp).toEqual(all);
    expect(proxyRequest).toHaveBeenCalledTimes(2);
  });

  // The authorizer gets asked strictly for the same reason the roster is fetched strictly: the
  // lenient `checkSingleAccess` turns an unreachable authorizer into a false, which this method
  // would then report as a 403 — a permanent "you are not an organizer" for a transient fault, on
  // the one caller who is. Propagating leaves the upstream status intact, so the Guests section
  // gets a retryable error rather than a verdict.
  it('propagates an unresolvable organizer check instead of reporting it as a denial', async () => {
    accessCheckSvc.checkSingleAccessStrict.mockRejectedValue(new Error('access-check unreachable'));

    await expect(service.getAuthorizedCompleteRegistrants(req, MEETING_UID)).rejects.toThrow('access-check unreachable');
    expect(proxyRequest).not.toHaveBeenCalled();
  });

  // Strictness is the whole reason this path exists — a short list reads to the composer as
  // "these people are not registered yet", and the organizer re-invites guests who already have
  // an invite. It must surface as an error, so failOnPartial cannot be left to the caller.
  it('fetches strictly, so a mid-walk page failure throws instead of returning a short roster', async () => {
    accessCheckSvc.checkSingleAccessStrict.mockResolvedValue(true);
    proxyRequest.mockResolvedValueOnce({ resources: [registrantRecord('a')], page_token: 'next' }).mockRejectedValueOnce(new Error('query service down'));

    await expect(service.getAuthorizedCompleteRegistrants(req, MEETING_UID)).rejects.toThrow();
  });
});

describe('MeetingService.canViewMeetingRoster', () => {
  let service: MeetingService;
  const MEETING_UID = 'meeting-1';

  beforeEach(() => {
    accessCheckSvc.checkSingleAccessStrict.mockReset();
    vi.mocked(getEffectiveEmail).mockReturnValue('ada@example.com');
    vi.mocked(getUsernameFromAuth).mockResolvedValue(null);
    service = new MeetingService();
  });

  const stubInvitee = (showMeetingAttendees: boolean, ownRows: Partial<MeetingRegistrant>[]) => {
    accessCheckSvc.checkSingleAccessStrict.mockResolvedValue(false);
    vi.spyOn(service, 'getMeetingById').mockResolvedValue({ uid: MEETING_UID, show_meeting_attendees: showMeetingAttendees } as unknown as Meeting);
    return vi.spyOn(service, 'getMeetingRegistrantsForUser').mockResolvedValue(ownRows as MeetingRegistrant[]);
  };

  it('lets an organizer see the guests without looking the meeting up', async () => {
    accessCheckSvc.checkSingleAccessStrict.mockResolvedValue(true);
    const getMeetingById = vi.spyOn(service, 'getMeetingById');

    await expect(service.canViewMeetingRoster(req, MEETING_UID)).resolves.toBe(true);
    expect(getMeetingById).not.toHaveBeenCalled();
  });

  it('lets an invitee see the guests when the organizer shares them', async () => {
    const byEmail = stubInvitee(true, [{ uid: 'reg-self' }]);

    await expect(service.canViewMeetingRoster(req, MEETING_UID)).resolves.toBe(true);
    expect(byEmail).toHaveBeenCalledWith(req, MEETING_UID, 'ada@example.com', undefined, 'm2m-token');
  });

  it('hides the guests from an invitee when the organizer does not share them', async () => {
    const byEmail = stubInvitee(false, [{ uid: 'reg-self' }]);

    await expect(service.canViewMeetingRoster(req, MEETING_UID)).resolves.toBe(false);
    expect(byEmail).not.toHaveBeenCalled();
  });

  it('hides the guests of a legacy Board meeting still stored as shared', async () => {
    accessCheckSvc.checkSingleAccessStrict.mockResolvedValue(false);
    vi.spyOn(service, 'getMeetingById').mockResolvedValue({ uid: MEETING_UID, meeting_type: 'Board', show_meeting_attendees: true } as unknown as Meeting);
    const byEmail = vi.spyOn(service, 'getMeetingRegistrantsForUser').mockResolvedValue([{ uid: 'reg-self' } as MeetingRegistrant]);

    await expect(service.canViewMeetingRoster(req, MEETING_UID)).resolves.toBe(false);
    expect(byEmail).not.toHaveBeenCalled();
  });

  // #5438: an invite-only meeting shares its guests once its organizer opts in, and not before.
  it.each([
    [true, true],
    [false, false],
  ])('lets an invitee of a restricted meeting see the guests only when shared (shared: %s)', async (shared, expected) => {
    accessCheckSvc.checkSingleAccessStrict.mockResolvedValue(false);
    vi.spyOn(service, 'getMeetingById').mockResolvedValue({ uid: MEETING_UID, restricted: true, show_meeting_attendees: shared } as unknown as Meeting);
    vi.spyOn(service, 'getMeetingRegistrantsForUser').mockResolvedValue([{ uid: 'reg-self' } as MeetingRegistrant]);

    await expect(service.canViewMeetingRoster(req, MEETING_UID)).resolves.toBe(expected);
  });

  it('matches an invitee by username when they have no email, the rule the invited flag uses', async () => {
    vi.mocked(getEffectiveEmail).mockReturnValue(undefined as unknown as string);
    vi.mocked(getUsernameFromAuth).mockResolvedValue('ada');
    const forUser = stubInvitee(true, [{ uid: 'reg-self' }]);

    await expect(service.canViewMeetingRoster(req, MEETING_UID)).resolves.toBe(true);
    expect(forUser).toHaveBeenCalledWith(req, MEETING_UID, undefined, 'ada', 'm2m-token');
  });

  // Sharing is with the guests, not with everyone who can view the meeting.
  it('hides the guests from a viewer who is not invited, even when they are shared', async () => {
    stubInvitee(true, []);

    await expect(service.canViewMeetingRoster(req, MEETING_UID)).resolves.toBe(false);
  });

  it('propagates an unresolvable organizer check instead of reporting it as a denial', async () => {
    accessCheckSvc.checkSingleAccessStrict.mockRejectedValue(new Error('access-check unreachable'));

    await expect(service.canViewMeetingRoster(req, MEETING_UID)).rejects.toThrow('access-check unreachable');
  });
});

describe('MeetingService.canViewPastMeetingParticipants', () => {
  let service: MeetingService;
  const PAST_UID = 'past-1';
  const rows = [
    { uid: 'p1', email: 'Ada@Example.com', is_invited: true, is_attended: false },
    { uid: 'p2', email: '', username: 'grace', is_invited: false, is_attended: true },
  ] as PastMeetingParticipant[];

  beforeEach(() => {
    accessCheckSvc.checkSingleAccessStrict.mockReset();
    accessCheckSvc.checkSingleAccessStrict.mockResolvedValue(false);
    vi.mocked(getEffectiveEmail).mockReturnValue(undefined as unknown as string);
    vi.mocked(getUsernameFromAuth).mockResolvedValue(null);
    service = new MeetingService();
  });

  it('lets an organizer see the participants', async () => {
    accessCheckSvc.checkSingleAccessStrict.mockResolvedValue(true);

    await expect(service.canViewPastMeetingParticipants(req, PAST_UID, [])).resolves.toBe(true);
    expect(accessCheckSvc.checkSingleAccessStrict).toHaveBeenCalledWith(req, { resource: 'v1_past_meeting', id: PAST_UID, access: 'organizer' });
  });

  it('lets an invitee who did not attend see the participants, matched by email', async () => {
    vi.mocked(getEffectiveEmail).mockReturnValue('ada@example.com');

    await expect(service.canViewPastMeetingParticipants(req, PAST_UID, rows)).resolves.toBe(true);
  });

  it('lets an attendee who was not invited see the participants, matched by username', async () => {
    vi.mocked(getUsernameFromAuth).mockResolvedValue('grace');

    await expect(service.canViewPastMeetingParticipants(req, PAST_UID, rows)).resolves.toBe(true);
  });

  it('hides the participants from a viewer who is not on them', async () => {
    vi.mocked(getEffectiveEmail).mockReturnValue('mallory@example.com');
    vi.mocked(getUsernameFromAuth).mockResolvedValue('mallory');

    await expect(service.canViewPastMeetingParticipants(req, PAST_UID, rows)).resolves.toBe(false);
  });

  // A blank email on a row must not match a caller who also has no email.
  it('hides the participants from a caller with no identity', async () => {
    await expect(service.canViewPastMeetingParticipants(req, PAST_UID, rows)).resolves.toBe(false);
  });

  it('propagates an unresolvable organizer check instead of reporting it as a denial', async () => {
    accessCheckSvc.checkSingleAccessStrict.mockRejectedValue(new Error('access-check unreachable'));

    await expect(service.canViewPastMeetingParticipants(req, PAST_UID, rows)).rejects.toThrow('access-check unreachable');
  });

  // A one-page read may not hold the caller's row, so the gate asks the index for them directly (#6978).
  describe('without the participant list', () => {
    beforeEach(() => {
      proxyRequest.mockReset();
    });

    it('lets a caller the index finds on the meeting see the participants', async () => {
      vi.mocked(getEffectiveEmail).mockReturnValue('Ada@Example.com');
      vi.mocked(getUsernameFromAuth).mockResolvedValue('grace');
      proxyRequest.mockResolvedValueOnce({ resources: [{ data: rows[0] }] });

      await expect(service.canViewPastMeetingParticipants(req, PAST_UID)).resolves.toBe(true);
      // A page read looks the caller up under the request's own token: no options override.
      expect(proxyRequest).toHaveBeenCalledWith(
        req,
        'LFX_V2_SERVICE',
        '/query/resources',
        'GET',
        {
          type: 'v1_past_meeting_participant',
          filters: [`meeting_and_occurrence_id:${PAST_UID}`],
          filters_or: ['email:ada@example.com', 'username:grace'],
        },
        undefined,
        undefined,
        undefined
      );
    });

    it('hides the participants from a caller the index does not find', async () => {
      vi.mocked(getEffectiveEmail).mockReturnValue('mallory@example.com');
      proxyRequest.mockResolvedValueOnce({ resources: [] });

      await expect(service.canViewPastMeetingParticipants(req, PAST_UID)).resolves.toBe(false);
    });

    it('hides the participants from a caller with no identity without querying', async () => {
      await expect(service.canViewPastMeetingParticipants(req, PAST_UID)).resolves.toBe(false);
      expect(proxyRequest).not.toHaveBeenCalled();
    });

    // The include=hosts gate looks the caller up under the M2M token it is given, not whatever req.bearerToken holds (#6979).
    it('looks the caller up under a given M2M token, and under the request token otherwise', async () => {
      vi.mocked(getEffectiveEmail).mockReturnValue('ada@example.com');
      proxyRequest.mockResolvedValue({ resources: [{ data: rows[0] }] });

      await expect(service.isCallerPastMeetingParticipant(req, PAST_UID, 'm2m-token')).resolves.toBe(true);
      await expect(service.isCallerPastMeetingParticipant(req, PAST_UID)).resolves.toBe(true);

      expect(proxyRequest.mock.calls.map((call) => call[7])).toEqual([{ bearerToken: 'm2m-token' }, undefined]);
    });
  });
});

describe('MeetingService.getMeetingRegistrantCount', () => {
  beforeEach(() => {
    proxyRequest.mockReset();
  });

  it('counts the registrants under the given M2M token without reading rows', async () => {
    proxyRequest.mockResolvedValue({ count: 12, has_more: false });

    await expect(new MeetingService().getMeetingRegistrantCount(req, 'meeting-1', 'm2m-token')).resolves.toBe(12);
    expect(proxyRequest).toHaveBeenCalledWith(
      req,
      'LFX_V2_SERVICE',
      '/query/resources/count',
      'GET',
      { type: 'v1_meeting_registrant', parent: 'meeting:meeting-1' },
      undefined,
      undefined,
      { bearerToken: 'm2m-token' }
    );
    expect(proxyRequest).toHaveBeenCalledTimes(1);
  });

  it('rejects an incomplete whole-series count', async () => {
    proxyRequest.mockResolvedValue({ count: 12, has_more: true });

    await expect(new MeetingService().getMeetingRegistrantCount(req, 'meeting-1', 'm2m-token')).rejects.toThrow('has_more');
  });

  describe('for one date (#7449)', () => {
    const DATE = '4070944800';
    const REGISTRANT_QUERY = { type: 'v1_meeting_registrant', parent: 'meeting:meeting-1' };
    const DATE_SCOPED_QUERY = { ...REGISTRANT_QUERY, date_field: 'occurrence', date_from: '1000-01-01' };
    const THIS_DATE_QUERY = { ...REGISTRANT_QUERY, filters_or: [`occurrence:${DATE}`, `occurrence:${DATE}000`] };

    type CountAnswer = number | Error;

    // Answers each of the three counts on its own, so a test can fail one of them.
    const answerCounts = (total: CountAnswer, dateScoped: CountAnswer, thisDate: CountAnswer): void => {
      proxyRequest.mockImplementation(async (_req, _service, _path, _method, params) => {
        let answer = total;
        if (params.date_field) answer = dateScoped;
        if (params.filters_or) answer = thisDate;
        if (answer instanceof Error) throw answer;
        return { count: answer, has_more: false };
      });
    };
    const unsatisfiableFilter = () =>
      Object.assign(new Error('Bad Request'), {
        statusCode: 400,
        errorBody: { message: 'filter field "occurrence" is not carried by any indexed v1_meeting_registrant document' },
      });
    const countFor = (occurrenceId: string) => new MeetingService().getMeetingRegistrantCount(req, 'meeting-1', 'm2m-token', occurrenceId);

    it.each([DATE, `${DATE}000`])('drops other dates from the total with three counts and no row read, for %s', async (occurrenceId) => {
      answerCounts(12, 5, 2);

      await expect(countFor(occurrenceId)).resolves.toBe(9);

      expect(proxyRequest.mock.calls.map((call) => call[2])).toEqual(Array(3).fill('/query/resources/count'));
      expect(proxyRequest.mock.calls.map((call) => call[4])).toEqual([REGISTRANT_QUERY, DATE_SCOPED_QUERY, THIS_DATE_QUERY]);
      expect(proxyRequest.mock.calls.every((call) => call[7]?.bearerToken === 'm2m-token')).toBe(true);
    });

    it('counts only all-dates guests for an id that cannot be parsed, without a query for it', async () => {
      answerCounts(12, 5, 2);

      await expect(countFor('not-a-date')).resolves.toBe(7);
      expect(proxyRequest.mock.calls.map((call) => call[4])).toEqual([REGISTRANT_QUERY, DATE_SCOPED_QUERY]);
    });

    it('counts everyone when no indexed guest has an occurrence', async () => {
      answerCounts(12, unsatisfiableFilter(), unsatisfiableFilter());

      await expect(countFor(DATE)).resolves.toBe(12);
    });

    it.each<[string, [CountAnswer, CountAnswer, CountAnswer]]>([
      ['total', [new Error('query service down'), 5, 2]],
      ['date-scoped', [12, new Error('query service down'), 2]],
      ['this-date', [12, 5, new Error('query service down')]],
    ])('rejects instead of returning a wrong total when the %s count fails', async (_name, answers) => {
      answerCounts(...answers);

      await expect(countFor(DATE)).rejects.toThrow('query service down');
    });

    it.each<[string, (params: Record<string, unknown>) => boolean]>([
      ['total', (params) => !params['date_field'] && !params['filters_or']],
      ['date-scoped', (params) => !!params['date_field']],
      ['this-date', (params) => !!params['filters_or']],
    ])('rejects when the %s count is incomplete', async (_name, isIncomplete) => {
      proxyRequest.mockImplementation(async (_req, _service, _path, _method, params) => ({ count: 5, has_more: isIncomplete(params) }));

      await expect(countFor(DATE)).rejects.toThrow('has_more');
    });

    it('does not hide an unsatisfiable-filter answer to the unfiltered total', async () => {
      answerCounts(unsatisfiableFilter(), 5, 2);

      await expect(countFor(DATE)).rejects.toThrow('Bad Request');
    });

    it.each([DATE, '4071031200', '4071117600', 'not-a-date'])('equals the length of the guest list for %s', async (occurrenceId) => {
      const rows = [
        { uid: 'all-1' },
        { uid: 'all-2' },
        { uid: 'date-seconds', occurrence: DATE },
        { uid: 'date-ms', occurrence: `${DATE}000` },
        { uid: 'next-date', occurrence: '4071031200' },
      ];
      proxyRequest.mockImplementation(async (_req, _service, path, _method, params) => {
        if (path === '/query/resources') return { resources: rows.map((data) => ({ id: `v1_meeting_registrant:${data.uid}`, data })) };
        // How the query service evaluates the two occurrence filters.
        const counted = rows.filter(({ occurrence }) => {
          if (params.date_field) return !!occurrence && occurrence >= `${params.date_from}T00:00:00Z`;
          return !params.filters_or || params.filters_or.includes(`occurrence:${occurrence}`);
        });
        return { count: counted.length, has_more: false };
      });

      const list = await new MeetingService().getMeetingRegistrants(req, 'meeting-1', false, occurrenceId);

      await expect(countFor(occurrenceId)).resolves.toBe(list.length);
    });
  });
});

// The join page and /rsvp/me read narrow slices instead of walking the guest list and RSVP list (#6978).
describe('MeetingService narrow join-page queries (#6978)', () => {
  beforeEach(() => {
    proxyRequest.mockReset();
  });

  it("reads only the given registrants' RSVPs for the meeting", async () => {
    const rsvp = { id: 'rsvp-1', registrant_id: 'reg-1' } as MeetingRsvp;
    proxyRequest.mockResolvedValue({ resources: [{ data: rsvp }] });

    await expect(
      new MeetingService().getMeetingRsvpsForRegistrants(req, 'meeting-1', ['reg-1', 'reg-2', 'reg-1'], { bearerToken: 'user-token' })
    ).resolves.toEqual([rsvp]);
    expect(proxyRequest).toHaveBeenCalledTimes(1);
    expect(proxyRequest).toHaveBeenCalledWith(
      req,
      'LFX_V2_SERVICE',
      '/query/resources',
      'GET',
      { type: 'v1_meeting_rsvp', tags: 'meeting_id:meeting-1', filters_or: ['registrant_id:reg-1', 'registrant_id:reg-2'] },
      undefined,
      undefined,
      { bearerToken: 'user-token' }
    );
  });

  it('makes no query without registrant ids', async () => {
    await expect(new MeetingService().getMeetingRsvpsForRegistrants(req, 'meeting-1', [])).resolves.toEqual([]);
    expect(proxyRequest).not.toHaveBeenCalled();
  });

  it('reads only host-flagged registrants under the M2M token, projected to the chip fields', async () => {
    const host = { uid: 'reg-h', first_name: 'Ada', last_name: 'Host', username: 'ada', email: 'ada@example.com', avatar_url: null, host: true, org_name: 'x' };
    proxyRequest.mockResolvedValue({ resources: [{ data: host }, { data: { ...host, uid: 'reg-g', host: false } }] });

    await expect(new MeetingService().getMeetingHostCandidates(req, 'meeting-1', 'm2m-token')).resolves.toEqual([
      { first_name: 'Ada', last_name: 'Host', username: 'ada', email: 'ada@example.com', avatar_url: null, host: true },
    ]);
    expect(proxyRequest).toHaveBeenCalledWith(
      req,
      'LFX_V2_SERVICE',
      '/query/resources',
      'GET',
      { type: 'v1_meeting_registrant', parent: '', filters: ['meeting_id:meeting-1', 'host:true'] },
      undefined,
      undefined,
      { bearerToken: 'm2m-token' }
    );
  });

  it('answers /rsvp/me without walking the guest list or the whole RSVP list', async () => {
    vi.mocked(getEffectiveEmail).mockReturnValue('synthetic@example.com');
    const service = new MeetingService();
    vi.spyOn(service, 'getMeetingRegistrantsForUser').mockResolvedValue([{ uid: 'reg-1' } as MeetingRegistrant]);
    const rsvp = { id: 'rsvp-1', registrant_id: 'reg-1', response_type: 'accepted', scope: 'all', created_at: '2026-01-01T00:00:00Z' } as MeetingRsvp;
    proxyRequest.mockResolvedValue({ resources: [{ data: rsvp }] });

    expect((await service.getMeetingRsvpForCurrentUser(req, 'meeting-1'))?.id).toBe('rsvp-1');
    // The viewer's own RSVP query, plus the meeting read that supplies its response resets.
    expect(proxyRequest).toHaveBeenCalledTimes(2);
    expect(proxyRequest.mock.calls[0][4]).toEqual({ type: 'v1_meeting_rsvp', tags: 'meeting_id:meeting-1', filters_or: ['registrant_id:reg-1'] });
  });

  it('keeps the answer visible when the meeting read that supplies response resets fails', async () => {
    vi.mocked(getEffectiveEmail).mockReturnValue('synthetic@example.com');
    const service = new MeetingService();
    vi.spyOn(service, 'getMeetingRegistrantsForUser').mockResolvedValue([{ uid: 'reg-1' } as MeetingRegistrant]);
    const rsvp = { id: 'rsvp-1', registrant_id: 'reg-1', response_type: 'accepted', scope: 'all', created_at: '2026-01-01T00:00:00Z' } as MeetingRsvp;
    proxyRequest.mockImplementation((_req: unknown, _svc: string, _path: string, _method: string, params?: { type?: string }) =>
      params?.type === 'v1_meeting_rsvp' ? Promise.resolve({ resources: [{ data: rsvp }] }) : Promise.reject(new Error('meeting read unavailable'))
    );

    expect((await service.getMeetingRsvpForCurrentUser(req, 'meeting-1'))?.id).toBe('rsvp-1');
  });
});

// The roster and the group attribution are two different reads. The tolerant listing hands the
// roster over on the caller's own token and is meant to; what it must not hand over alongside it is
// which committee each person sits on — that is the committee's membership showing through a
// meeting the caller may merely be able to list.
describe('MeetingService.assertCommitteeAttributionAllowed', () => {
  let service: MeetingService;

  const MEETING_UID = 'meeting-1';

  beforeEach(() => {
    accessCheckSvc.checkSingleAccessStrict.mockReset();
    service = new MeetingService();
  });

  it('refuses a caller who is not an organizer of the meeting', async () => {
    accessCheckSvc.checkSingleAccessStrict.mockResolvedValue(false);

    await expect(service.assertCommitteeAttributionAllowed(req, MEETING_UID)).rejects.toMatchObject({ statusCode: 403 });
  });

  // Same reasoning as getAuthorizedCompleteRegistrants: organizer tuples hang off `v1_meeting`, so
  // probing the bare `meeting` type finds nothing and denies the organizers this gate exists to let
  // through. The stub answers `true` either way, so only this assertion catches the drift.
  it('probes organizer access on the v1_meeting type', async () => {
    accessCheckSvc.checkSingleAccessStrict.mockResolvedValue(true);

    await service.assertCommitteeAttributionAllowed(req, MEETING_UID);

    expect(accessCheckSvc.checkSingleAccessStrict).toHaveBeenCalledWith(req, { resource: 'v1_meeting', id: MEETING_UID, access: 'organizer' });
  });

  // Strict, so an unreachable authorizer stays a fault. The lenient variant would turn it into a
  // false, and this method would then report a permanent denial for a transient outage.
  it('propagates an unresolvable organizer check instead of reporting it as a denial', async () => {
    accessCheckSvc.checkSingleAccessStrict.mockRejectedValue(new Error('access-check unreachable'));

    await expect(service.assertCommitteeAttributionAllowed(req, MEETING_UID)).rejects.toThrow('access-check unreachable');
  });
});

describe('MeetingService.getPastMeetingParticipants', () => {
  let service: MeetingService;

  const participantRecord = (id: string, overrides: Record<string, unknown> = {}) => ({
    id: `v1_past_meeting_participant:${id}`,
    data: {
      uid: id,
      meeting_id: 'meeting-1',
      meeting_and_occurrence_id: 'meeting-1-occ-1',
      past_meeting_id: 'past-1',
      first_name: 'Jane',
      last_name: 'Doe',
      host: false,
      is_attended: false,
      is_invited: true,
      org_is_member: false,
      org_is_project_member: false,
      created_at: '2026-01-01T00:00:00.000Z',
      updated_at: '2026-01-01T00:00:00.000Z',
      ...overrides,
    },
  });

  beforeEach(() => {
    proxyRequest.mockReset();
    service = new MeetingService();
  });

  // The default page of 50 made a large roster one request per 50 people (#6979).
  it('sends page_size 1000 on the first and continued pages of the walk', async () => {
    proxyRequest
      .mockResolvedValueOnce({ resources: [participantRecord('a', { username: 'user-a' })], page_token: 'next' })
      .mockResolvedValueOnce({ resources: [participantRecord('b', { username: 'user-b' })] });

    const result = await service.getPastMeetingParticipants(req, 'meeting-1-occ-1', true);

    expect(proxyRequest).toHaveBeenCalledTimes(2);
    const [first, second] = proxyRequest.mock.calls.map((call) => call[4]);
    expect(first).toEqual({ type: 'v1_past_meeting_participant', tags: 'meeting_and_occurrence_id:meeting-1-occ-1', page_size: 1000 });
    expect(second).toEqual({ type: 'v1_past_meeting_participant', tags: 'meeting_and_occurrence_id:meeting-1-occ-1', page_size: 1000, page_token: 'next' });
    expect(result).toHaveLength(2);
  });

  it('merges two records sharing the same LFID username, even with different emails', async () => {
    proxyRequest.mockResolvedValueOnce({
      resources: [
        participantRecord('a', { email: 'jane@example.com', username: 'jdoe', is_invited: true, is_attended: false }),
        participantRecord('b', { email: 'jane.alt@example.com', username: 'jdoe', is_invited: false, is_attended: true }),
      ],
    });

    const result = await service.getPastMeetingParticipants(req, 'meeting-1-occ-1');

    expect(result).toHaveLength(1);
    expect(result[0].is_invited).toBe(true);
    expect(result[0].is_attended).toBe(true);
    expect(result[0].email).toBe('jane@example.com');
  });

  it('does not merge two records with the same email but different usernames', async () => {
    proxyRequest.mockResolvedValueOnce({
      resources: [
        participantRecord('a', { email: 'shared@example.com', username: 'user-a' }),
        participantRecord('b', { email: 'shared@example.com', username: 'user-b' }),
      ],
    });

    const result = await service.getPastMeetingParticipants(req, 'meeting-1-occ-1');

    expect(result).toHaveLength(2);
  });

  it('merges by email when neither record has a username', async () => {
    proxyRequest.mockResolvedValueOnce({
      resources: [participantRecord('a', { email: 'guest@example.com' }), participantRecord('b', { email: 'GUEST@example.com' })],
    });

    const result = await service.getPastMeetingParticipants(req, 'meeting-1-occ-1');

    expect(result).toHaveLength(1);
  });

  it('merges on matching email even when only one side has a username — email is checked before the username-asymmetry fallback', async () => {
    proxyRequest.mockResolvedValueOnce({
      resources: [participantRecord('a', { email: 'guest@example.com', username: 'jdoe' }), participantRecord('b', { email: 'guest@example.com' })],
    });

    const result = await service.getPastMeetingParticipants(req, 'meeting-1-occ-1');

    expect(result).toHaveLength(1);
  });

  it('does not merge asymmetric-username records when neither has an email to fall back on', async () => {
    proxyRequest.mockResolvedValueOnce({
      resources: [
        participantRecord('a', { username: 'jdoe', first_name: 'Jane', last_name: 'Doe' }),
        participantRecord('b', { first_name: 'Jane', last_name: 'Doe' }),
      ],
    });

    const result = await service.getPastMeetingParticipants(req, 'meeting-1-occ-1');

    expect(result).toHaveLength(2);
  });

  it('falls back to normalized display name when neither username nor email is present', async () => {
    proxyRequest.mockResolvedValueOnce({
      resources: [participantRecord('a', { first_name: 'Jane', last_name: 'Doe' }), participantRecord('b', { first_name: 'jane', last_name: 'doe' })],
    });

    const result = await service.getPastMeetingParticipants(req, 'meeting-1-occ-1');

    expect(result).toHaveLength(1);
  });

  it('does not merge different people who share no identity signal at all', async () => {
    proxyRequest.mockResolvedValueOnce({
      resources: [participantRecord('a', { first_name: 'Jane', last_name: 'Doe' }), participantRecord('b', { first_name: 'John', last_name: 'Smith' })],
    });

    const result = await service.getPastMeetingParticipants(req, 'meeting-1-occ-1');

    expect(result).toHaveLength(2);
  });

  it('does not merge two unnamed records with no email or username to fall back on', async () => {
    proxyRequest.mockResolvedValueOnce({
      resources: [
        participantRecord('a', { first_name: undefined, last_name: undefined }),
        participantRecord('b', { first_name: undefined, last_name: undefined }),
      ],
    });

    const result = await service.getPastMeetingParticipants(req, 'meeting-1-occ-1');

    expect(result).toHaveLength(2);
  });

  it('does not merge two records with placeholder "[unknown]" names', async () => {
    proxyRequest.mockResolvedValueOnce({
      resources: [
        participantRecord('a', { first_name: '[unknown]', last_name: '[unknown]' }),
        participantRecord('b', { first_name: '[unknown]', last_name: '[unknown]' }),
      ],
    });

    const result = await service.getPastMeetingParticipants(req, 'meeting-1-occ-1');

    expect(result).toHaveLength(2);
  });

  it('merges on matching name when only one side has an email', async () => {
    proxyRequest.mockResolvedValueOnce({
      resources: [
        participantRecord('a', { email: 'jane@example.com', first_name: 'Jane', last_name: 'Doe' }),
        participantRecord('b', { first_name: 'Jane', last_name: 'Doe' }),
      ],
    });

    const result = await service.getPastMeetingParticipants(req, 'meeting-1-occ-1');

    expect(result).toHaveLength(1);
  });

  it('coalesces three records into one person via a bridging record, regardless of encounter order', async () => {
    proxyRequest.mockResolvedValueOnce({
      resources: [
        participantRecord('a', { email: 'shared@example.com', username: undefined }),
        participantRecord('b', { email: 'other@example.com', username: 'jdoe' }),
        participantRecord('c', { email: 'shared@example.com', username: 'jdoe' }),
      ],
    });

    const result = await service.getPastMeetingParticipants(req, 'meeting-1-occ-1');

    expect(result).toHaveLength(1);
  });

  it('isolates an ambiguous shared-email bridge record rather than guessing which of two conflicting LFID usernames it belongs to', async () => {
    const resources = [
      participantRecord('a', { username: 'user-a', email: 'shared@example.com', is_attended: true }),
      participantRecord('b', { username: undefined, email: 'shared@example.com', is_attended: true, host: true }),
      participantRecord('c', { username: 'user-b', email: 'shared@example.com' }),
    ];

    proxyRequest.mockResolvedValueOnce({ resources });
    const forward = await service.getPastMeetingParticipants(req, 'meeting-1-occ-1');

    proxyRequest.mockResolvedValueOnce({ resources: [...resources].reverse() });
    const reversed = await service.getPastMeetingParticipants(req, 'meeting-1-occ-1');

    for (const result of [forward, reversed]) {
      expect(result).toHaveLength(3);
      expect(result.map((p) => p.username).sort()).toEqual([undefined, 'user-a', 'user-b'].sort());

      // The ambiguous bridge record's own attendance/host flags must not bleed into either
      // conflicting username's group, regardless of encounter order.
      const bridgeRecord = result.find((p) => !p.username);
      const userA = result.find((p) => p.username === 'user-a');
      const userB = result.find((p) => p.username === 'user-b');
      expect(bridgeRecord?.is_attended).toBe(true);
      expect(bridgeRecord?.host).toBe(true);
      expect(userA?.host).toBe(false);
      expect(userB?.is_attended).toBe(false);
    }
  });

  it('refuses to bridge two conflicting guest emails through a shared-name no-email record', async () => {
    proxyRequest.mockResolvedValueOnce({
      resources: [
        participantRecord('a', { email: 'guest-one@example.com', first_name: 'Sam', last_name: 'Guest' }),
        participantRecord('b', { email: undefined, first_name: 'Sam', last_name: 'Guest' }),
        participantRecord('c', { email: 'guest-two@example.com', first_name: 'Sam', last_name: 'Guest' }),
      ],
    });

    const result = await service.getPastMeetingParticipants(req, 'meeting-1-occ-1');

    expect(result).toHaveLength(3);
    expect(result.map((p) => p.email).sort()).toEqual(['guest-one@example.com', 'guest-two@example.com', undefined].sort());
  });

  it('does not let a blank-string email sentinel on the preferred record discard a real email on merge', async () => {
    proxyRequest.mockResolvedValueOnce({
      resources: [
        participantRecord('a', { email: '', first_name: 'Jane', last_name: 'Doe', is_attended: true }),
        participantRecord('b', { email: 'jane@example.com', first_name: 'Jane', last_name: 'Doe', is_attended: false }),
      ],
    });

    const result = await service.getPastMeetingParticipants(req, 'meeting-1-occ-1');

    expect(result).toHaveLength(1);
    expect(result[0].email).toBe('jane@example.com');
  });
});

describe('MeetingService.getPastMeetingParticipantsPage', () => {
  let service: MeetingService;

  beforeEach(() => {
    proxyRequest.mockReset();
    service = new MeetingService();
  });

  it('reads one page of participants and merges duplicate records', async () => {
    proxyRequest.mockResolvedValueOnce({
      resources: [
        { data: { uid: 'a', username: 'jdoe', email: 'jane@example.com', is_invited: true, is_attended: false } },
        { data: { uid: 'b', username: 'jdoe', email: 'jane.alt@example.com', is_invited: false, is_attended: true } },
        { data: { uid: 'c', username: 'grace', email: 'grace@example.com', is_invited: true, is_attended: true } },
      ],
    });

    const result = await service.getPastMeetingParticipantsPage(req, 'meeting-1-occ-1', 16);

    expect(proxyRequest).toHaveBeenCalledTimes(1);
    expect(proxyRequest).toHaveBeenCalledWith(req, 'LFX_V2_SERVICE', '/query/resources', 'GET', {
      type: 'v1_past_meeting_participant',
      tags: 'meeting_and_occurrence_id:meeting-1-occ-1',
      page_size: 16,
    });
    expect(result).toHaveLength(2);
    expect(result.find((participant) => participant.username === 'jdoe')).toMatchObject({ is_invited: true, is_attended: true });
  });
});

describe('MeetingService.getPastMeetingHosts', () => {
  let service: MeetingService;

  beforeEach(() => {
    proxyRequest.mockReset();
    service = new MeetingService();
  });

  it('reads only host records, 1000 per page, and returns one host per person', async () => {
    proxyRequest
      .mockResolvedValueOnce({
        resources: [
          { data: { uid: 'a', host: true, first_name: 'Host', last_name: 'One', username: 'host-one', email: 'host@acme.example', avatar_url: 'a.png' } },
        ],
        page_token: 'next',
      })
      .mockResolvedValueOnce({
        resources: [
          { data: { uid: 'b', host: true, first_name: 'Host', last_name: 'One', username: 'host-one', email: 'host.alt@acme.example' } },
          // Defensive: a record the filter let through without the host flag is not a host.
          { data: { uid: 'c', host: false, username: 'guest', email: 'guest@acme.example' } },
        ],
      });

    const result = await service.getPastMeetingHosts(req, 'meeting-1-occ-1', 'm2m-token');

    expect(proxyRequest).toHaveBeenCalledTimes(2);
    // Every page carries the M2M token itself, whatever req.bearerToken holds.
    expect(proxyRequest.mock.calls.map((call) => call[7])).toEqual([{ bearerToken: 'm2m-token' }, { bearerToken: 'm2m-token' }]);
    expect(proxyRequest.mock.calls[0][4]).toEqual({
      type: 'v1_past_meeting_participant',
      tags: 'meeting_and_occurrence_id:meeting-1-occ-1',
      filters: ['host:true'],
      page_size: 1000,
    });
    expect(proxyRequest.mock.calls[1][4]).toMatchObject({ filters: ['host:true'], page_size: 1000, page_token: 'next' });
    expect(result).toEqual([{ first_name: 'Host', last_name: 'One', username: 'host-one', email: 'host@acme.example', avatar_url: 'a.png', host: true }]);
  });

  it('throws on a partial walk rather than returning some of the hosts', async () => {
    proxyRequest
      .mockResolvedValueOnce({ resources: [{ data: { uid: 'a', host: true, username: 'host-one' } }], page_token: 'same' })
      .mockResolvedValueOnce({ resources: [], page_token: 'same' });

    await expect(service.getPastMeetingHosts(req, 'meeting-1-occ-1', 'm2m-token')).rejects.toThrow('Query service pagination stopped');
  });
});

describe('MeetingService participant write methods', () => {
  let service: MeetingService;

  beforeEach(() => {
    proxyRequest.mockReset();
    proxyRequestWithResponse.mockReset();
    // The ETag read that precedes every ITX-proxied update, answering revision 7.
    proxyRequestWithResponse.mockResolvedValue({ data: {}, headers: { etag: '7' } });
    service = new MeetingService();
  });

  it('createPastMeetingParticipant posts to the participants endpoint with the given body', async () => {
    const created = { id: 'p-1', past_meeting_id: 'pm-1', meeting_id: 'mtg-1', is_attended: true, zoom_user_name: 'Alice Z' };
    proxyRequest.mockResolvedValueOnce(created);

    const result = await service.createPastMeetingParticipant(req, 'pm-1', { is_attended: true, is_unknown: false });

    expect(proxyRequest).toHaveBeenCalledTimes(1);
    const [, , path, method, , body] = proxyRequest.mock.calls[0];
    expect(path).toBe('/itx/past_meetings/pm-1/participants');
    expect(method).toBe('POST');
    expect(body).toEqual({ is_attended: true, is_unknown: false });
    expect(result).toEqual(created);
  });

  it('updatePastMeetingParticipant puts to the participant endpoint with the participant id in the path', async () => {
    const updated = { id: 'p-1', past_meeting_id: 'pm-1', meeting_id: 'mtg-1', is_verified: true };
    proxyRequest.mockResolvedValueOnce(updated);

    const result = await service.updatePastMeetingParticipant(req, 'pm-1', 'p-1', { is_verified: true });

    expect(proxyRequest).toHaveBeenCalledTimes(1);
    const [, , path, method, , body] = proxyRequest.mock.calls[0];
    expect(path).toBe('/itx/past_meetings/pm-1/participants/p-1');
    expect(method).toBe('PUT');
    expect(body).toEqual({ is_verified: true });
    expect(result).toEqual(updated);
  });

  it('deletePastMeetingParticipant deletes the participant endpoint and returns nothing', async () => {
    proxyRequest.mockResolvedValueOnce(undefined);

    const result = await service.deletePastMeetingParticipant(req, 'pm-1', 'p-1');

    expect(proxyRequest).toHaveBeenCalledTimes(1);
    const [, , path, method] = proxyRequest.mock.calls[0];
    expect(path).toBe('/itx/past_meetings/pm-1/participants/p-1');
    expect(method).toBe('DELETE');
    expect(result).toBeUndefined();
  });

  it('encodes past meeting id and participant id in the URL', async () => {
    proxyRequest.mockResolvedValueOnce({ id: 'p/1', past_meeting_id: 'pm 1', meeting_id: 'mtg-1' });

    await service.updatePastMeetingParticipant(req, 'pm 1', 'p/1', {});

    const [, , path] = proxyRequest.mock.calls[0];
    expect(path).toBe('/itx/past_meetings/pm%201/participants/p%2F1');
  });
});

/**
 * The ITX registrant contract (`CreateItxRegistrantRequestBody`, reused verbatim for the PUT) declares
 * `org`, `profile_picture` and `occurrence`; the app's read model — sourced from the v1 query-service
 * index — spells them `org_name`, `avatar_url` and `occurrence_id`. Goa ignores undeclared body keys,
 * so without the rename these three were dropped upstream behind a 200.
 */
describe('MeetingService registrant write payloads', () => {
  let service: MeetingService;

  beforeEach(() => {
    proxyRequest.mockReset();
    proxyRequestWithResponse.mockReset();
    // The ETag read that precedes every ITX-proxied update, answering revision 7.
    proxyRequestWithResponse.mockResolvedValue({ data: {}, headers: { etag: '7' } });
    // `{}` is a body with no usable fields, which is the fallback branch on every write path here.
    // The outbound-payload tests below don't care — they read `proxyRequest`'s arguments — but the
    // tests that assert on a *returned* registrant have to set their own response, or they'd be
    // checking the fallback while claiming to check the mapping.
    proxyRequest.mockResolvedValue({});
    vi.mocked(logger.success).mockClear();
    service = new MeetingService();
  });

  const bodyOf = (): Record<string, unknown> => proxyRequest.mock.calls[0][5] as Record<string, unknown>;

  it('renames org_name, avatar_url and occurrence_id on create', async () => {
    await service.addMeetingRegistrant(req, {
      meeting_id: 'meeting-1',
      email: 'a@example.com',
      first_name: 'A',
      last_name: 'B',
      org_name: 'Acme',
      avatar_url: 'https://example.com/a.png',
      occurrence_id: '1666848600',
    });

    expect(bodyOf()).toMatchObject({ org: 'Acme', profile_picture: 'https://example.com/a.png', occurrence: '1666848600' });
    expect(bodyOf()).not.toHaveProperty('org_name');
    expect(bodyOf()).not.toHaveProperty('avatar_url');
    expect(bodyOf()).not.toHaveProperty('occurrence_id');
  });

  it('drops meeting_id from the create body, since it is the path parameter', async () => {
    await service.addMeetingRegistrant(req, { meeting_id: 'meeting-1', email: 'a@example.com', first_name: 'A', last_name: 'B' });

    expect(proxyRequest.mock.calls[0][2]).toBe('/itx/meetings/meeting-1/registrants');
    expect(bodyOf()).not.toHaveProperty('meeting_id');
  });

  it('omits the renamed keys entirely when the caller omitted them', async () => {
    await service.addMeetingRegistrant(req, { meeting_id: 'meeting-1', email: 'a@example.com', first_name: 'A', last_name: 'B', host: true });

    expect(bodyOf()).toEqual({ email: 'a@example.com', first_name: 'A', last_name: 'B', host: true });
  });

  it('renames on update too, since the PUT reuses the same body schema', async () => {
    await service.updateMeetingRegistrant(req, 'meeting-1', 'reg-1', {
      meeting_id: 'meeting-1',
      email: 'a@example.com',
      first_name: 'A',
      last_name: 'B',
      org_name: 'Acme',
      avatar_url: 'https://example.com/a.png',
      occurrence_id: '1666848600',
    });

    expect(proxyRequest.mock.calls[0][2]).toBe('/itx/meetings/meeting-1/registrants/reg-1');
    expect(bodyOf()).toMatchObject({ org: 'Acme', profile_picture: 'https://example.com/a.png', occurrence: '1666848600' });
  });

  // Upstream treats `user_id` as immutable: an update that leaves it out reads as a change and fails with
  // "user_id cannot be changed". It has to reach the wire as the caller sent it.
  it('forwards user_id on update so a linked registrant keeps the user it has', async () => {
    await service.updateMeetingRegistrant(req, 'meeting-1', 'reg-1', {
      meeting_id: 'meeting-1',
      email: 'a@example.com',
      first_name: 'A',
      last_name: 'B',
      user_id: 'user-123',
    });

    expect(bodyOf()).toMatchObject({ user_id: 'user-123' });
  });

  // A create has no stored `user_id` for upstream to compare against, so a client-named one would pick
  // the LF account a guest is linked to. Update-only.
  it('does not forward a client-supplied user_id on create', async () => {
    await service.addMeetingRegistrant(req, {
      meeting_id: 'meeting-1',
      email: 'a@example.com',
      first_name: 'A',
      last_name: 'B',
      user_id: 'someone-else',
    } as CreateMeetingRegistrantRequest & { user_id: string });

    expect(bodyOf()).toMatchObject({ email: 'a@example.com' });
    expect(bodyOf()).not.toHaveProperty('user_id');
  });

  // `getChangedFields` nulls all three whenever they're blank — always, for the two with no form
  // control. All three targets are declared non-nullable, and before the rename Goa dropped the
  // undeclared key outright; omitting keeps that outcome instead of planting a null on a declared
  // field on every ordinary registrant edit.
  it('omits an explicit null rather than renaming it onto a non-nullable field', async () => {
    await service.updateMeetingRegistrant(req, 'meeting-1', 'reg-1', {
      meeting_id: 'meeting-1',
      email: 'a@example.com',
      first_name: 'A',
      last_name: 'B',
      org_name: null,
      avatar_url: null,
      occurrence_id: null,
    });

    for (const key of ['org', 'profile_picture', 'occurrence', 'org_name', 'avatar_url', 'occurrence_id']) {
      expect(bodyOf()).not.toHaveProperty(key);
    }
  });

  // `ApiClientService` turns an empty response body into `null`. Mapping that alone would return
  // `{}`, and `processRegistrantOperations` hands the result straight back as the updated row — so a
  // succeeded write would render as a registrant that lost every field.
  it('falls back to the submitted payload when the update answers without a body', async () => {
    proxyRequest.mockResolvedValue(null);

    const result = await service.updateMeetingRegistrant(req, 'meeting-1', 'reg-1', {
      meeting_id: 'meeting-1',
      email: 'a@example.com',
      first_name: 'A',
      last_name: 'B',
    });

    expect(result).toMatchObject({ email: 'a@example.com', first_name: 'A', last_name: 'B' });
    // The identity is the routed one, not the body's. `uid` isn't in the update body at all and
    // `MeetingRegistrant` declares it required, so an unasserted fallback could drop it and still
    // type-check; `meeting_id` is in the body, and the routed meeting is the authoritative one.
    expect(result).toMatchObject({ uid: 'reg-1', meeting_id: 'meeting-1' });
  });

  // The routed identity is written after the spread for the same reason the create fallback's is:
  // the batch endpoint reads `changes` straight off `req.body`, so a client can name a `uid` and a
  // `meeting_id` of its own. Spread last, they would overwrite the ones the request actually routed
  // on and be echoed back as the updated registrant's identity.
  it('does not let a body-supplied identity override the routed one in the update fallback', async () => {
    proxyRequest.mockResolvedValue(null);

    const result = await service.updateMeetingRegistrant(req, 'meeting-1', 'reg-1', {
      meeting_id: 'other-meeting',
      uid: 'other-registrant',
      email: 'a@example.com',
      first_name: 'A',
      last_name: 'B',
    } as UpdateMeetingRegistrantRequest & { uid: string });

    expect(result).toMatchObject({ uid: 'reg-1', meeting_id: 'meeting-1' });
  });

  // Where upstream did answer, its body is the whole answer: merging the request underneath it would
  // report an omitted `org_name: null` as cleared when upstream still holds the old organization.
  it('does not merge the submitted payload under a body upstream did answer with', async () => {
    proxyRequest.mockResolvedValue({ uid: 'reg-1', org: 'Acme' });

    const result = await service.updateMeetingRegistrant(req, 'meeting-1', 'reg-1', {
      meeting_id: 'meeting-1',
      email: 'a@example.com',
      first_name: 'A',
      last_name: 'B',
      org_name: null,
    });

    expect(result).toMatchObject({ uid: 'reg-1', org_name: 'Acme' });
    expect(result).not.toHaveProperty('email');
  });

  // Same reasoning as the update fallback above, on the two create paths: `ApiClientService` maps an
  // empty response body to `null`, and a 201 carrying a literal `{}` is truthy — so both were mapped
  // straight through and reported a created registrant with every field missing. The submitted payload
  // is the closest description of what upstream now holds; `uid` is the one thing it can't supply, so
  // it is stated as `''` — falsy, so a caller's `if (uid)` still routes to a read-back.
  it.each([
    ['null', null],
    ['an empty object', {}],
  ])('falls back to the submitted payload when the create answers with %s', async (_label, body) => {
    proxyRequest.mockResolvedValue(body);

    const result = await service.addMeetingRegistrant(req, {
      meeting_id: 'meeting-1',
      email: 'a@example.com',
      first_name: 'A',
      last_name: 'B',
    });

    expect(result).toMatchObject({ email: 'a@example.com', first_name: 'A', last_name: 'B' });
    expect(result.uid).toBe('');
  });

  // The fallback used to spread the request shape and cast the result, which asserted a dozen required
  // fields the request does not carry — a consumer typing them as present read `undefined`. This pins
  // the whole surface rather than the handful the other tests happen to touch, because the failure it
  // guards against is a field going missing, not one holding the wrong value.
  it('states every field MeetingRegistrant declares, not just the ones the request carries', async () => {
    proxyRequest.mockResolvedValue(null);

    const result = await service.addMeetingRegistrant(req, { meeting_id: 'meeting-1', email: 'a@example.com', first_name: 'A', last_name: 'B' });

    for (const key of ['uid', 'meeting_id', 'email', 'first_name', 'last_name', 'host', 'job_title', 'org_name', 'occurrence_id'] as const) {
      expect(result[key]).toBeDefined();
    }
    for (const key of ['avatar_url', 'username', 'linkedin_profile', 'org_is_member', 'org_is_project_member', 'created_at', 'updated_at', 'type'] as const) {
      expect(result[key]).toBeDefined();
    }
    expect(result.type).toBe('direct');
    expect(result).not.toHaveProperty('committee_uid');
  });

  // Upstream derives `type` from the committee it stores, so a committee-sourced create whose body
  // never came back must not describe itself as a direct guest.
  it('describes a committee-sourced create as a committee registrant', async () => {
    proxyRequest.mockResolvedValue(null);

    const result = await service.addMeetingRegistrant(req, {
      meeting_id: 'meeting-1',
      email: 'a@example.com',
      first_name: 'A',
      last_name: 'B',
      committee_uid: 'cmt-1',
    });

    expect(result.type).toBe('committee');
    expect(result.committee_uid).toBe('cmt-1');
  });

  // `registrantData` comes from `req.body` and the create route carries no express-validator, so a
  // client can name a `uid`. Spread over the placeholder it would be echoed back as the created
  // registrant's identity — a UID upstream never minted, presented as though it had, and falsy
  // checks like `if (registrant.uid)` would route past the read-back that exists to find the real
  // one.
  it('does not let a body-supplied uid stand in for the one upstream never minted', async () => {
    proxyRequest.mockResolvedValue(null);

    const result = await service.addMeetingRegistrant(req, {
      meeting_id: 'meeting-1',
      uid: 'client-chosen',
      email: 'a@example.com',
      first_name: 'A',
      last_name: 'B',
    } as CreateMeetingRegistrantRequest & { uid: string });

    expect(result.uid).toBe('');
  });

  // The outbound mapper is an allowlist, not a copy-with-deletions. `req.body` is untyped JSON and
  // both batch controllers spread it, so a key no request shape declares used to be forwarded
  // unexamined — `uid` being the one that matters, since ITX derives the registrant's identity from
  // the path and an extra body key is exactly the kind of thing a proxy should not be relaying.
  it('forwards no key that neither request shape declares', async () => {
    await service.addMeetingRegistrant(req, {
      meeting_id: 'meeting-1',
      uid: 'client-chosen',
      email: 'a@example.com',
      first_name: 'A',
      last_name: 'B',
      totally_made_up: 'x',
    } as CreateMeetingRegistrantRequest & { uid: string; totally_made_up: string });

    expect(bodyOf()).toMatchObject({ email: 'a@example.com', first_name: 'A', last_name: 'B' });
    for (const key of ['uid', 'totally_made_up', 'meeting_id']) {
      expect(bodyOf()).not.toHaveProperty(key);
    }
  });

  // Same allowlist, other verb. `toUpstreamRegistrantBody` is shared between the two writes, so a
  // regression that scoped the allowlist loop to the create path would keep every test above green
  // while the `PUT` went back to forwarding a client-named `uid` — the one key ITX derives from the
  // path, on the branch whose controller spreads `req.body` wholesale.
  it('forwards no undeclared key on the update path either', async () => {
    await service.updateMeetingRegistrant(req, 'meeting-1', 'reg-1', {
      meeting_id: 'other-meeting',
      uid: 'client-chosen',
      email: 'a@example.com',
      first_name: 'A',
      last_name: 'B',
      totally_made_up: 'x',
    } as UpdateMeetingRegistrantRequest & { uid: string; totally_made_up: string });

    expect(proxyRequest.mock.calls[0][2]).toBe('/itx/meetings/meeting-1/registrants/reg-1');
    expect(bodyOf()).toMatchObject({ email: 'a@example.com', first_name: 'A', last_name: 'B' });
    for (const key of ['uid', 'totally_made_up', 'meeting_id']) {
      expect(bodyOf()).not.toHaveProperty(key);
    }
  });

  it('forwards attendance under its own name on create and update', async () => {
    // No body back, so the returned registrant is the fallback built from the payload.
    proxyRequest.mockResolvedValue(null);
    const created = await service.addMeetingRegistrant(req, {
      meeting_id: 'meeting-1',
      email: 'a@example.com',
      first_name: 'A',
      last_name: 'B',
      attendance: 'optional',
    });
    expect(bodyOf()).toHaveProperty('attendance', 'optional');
    expect(created.attendance).toBe('optional');

    proxyRequest.mockClear();
    await service.updateMeetingRegistrant(req, 'meeting-1', 'reg-1', {
      meeting_id: 'meeting-1',
      email: 'a@example.com',
      first_name: 'A',
      last_name: 'B',
      attendance: 'required',
    });
    expect(bodyOf()).toHaveProperty('attendance', 'required');
  });

  // Self-registration is the path a registrant drives from the public meeting page, so the same
  // unusable body used to surface to them as a `{}` "created" record. Its success line has to say
  // which branch produced the result — without `has_upstream_body` and an explicit `null` uid, the
  // fallback's placeholder would log as an empty UID rather than as one upstream never minted.
  it('logs which branch the self-registration create returned from when upstream sends no body', async () => {
    proxyRequest.mockResolvedValue(null);

    const result = await service.addMeetingRegistrantSelf(req, 'meeting-1', {
      meeting_id: 'meeting-1',
      email: 'a@example.com',
      first_name: 'A',
      last_name: 'B',
    });

    expect(result).toMatchObject({ meeting_id: 'meeting-1', first_name: 'A', last_name: 'B' });
    expect(logger.success).toHaveBeenCalledWith(
      req,
      'add_meeting_registrant_self',
      expect.anything(),
      expect.objectContaining({ registrant_uid: null, has_upstream_body: false })
    );
  });

  // The fallback answers a registrant, not an admin: `PUBLIC_SELF_REGISTRATION_RESPONSE_KEYS` carries
  // `host`, `created_at` and `updated_at` back out, and a write upstream acknowledged with no body
  // says nothing about any of them. Omitting is what keeps "the write response didn't say" distinct
  // from "upstream stored nothing" — a fabricated `host: false` with empty timestamps reads as the row.
  // `email` and `username` are absent for a second reason: this route never sends them, so the body's
  // copy would be a reading of the request rather than of the registrant upstream identified.
  it.each(['uid', 'host', 'created_at', 'updated_at', 'email', 'username', 'org_is_member', 'invite_accepted', 'attended'])(
    'omits %s from the self-registration fallback rather than inventing one',
    async (field) => {
      proxyRequest.mockResolvedValue(null);

      const result = await service.addMeetingRegistrantSelf(req, 'meeting-1', {
        meeting_id: 'meeting-1',
        email: 'a@example.com',
        first_name: 'A',
        last_name: 'B',
      });

      expect(result).not.toHaveProperty(field);
    }
  );

  // The renames are the whole reason this is a separate fallback from the M2M one: what comes back
  // has to be spelled the way the response allowlist reads it, and only the fields the request
  // actually carried may appear.
  it('carries the submitted optional fields through the self-registration fallback under their app spelling', async () => {
    proxyRequest.mockResolvedValue(null);

    const result = await service.addMeetingRegistrantSelf(req, 'meeting-1', {
      meeting_id: 'meeting-1',
      email: 'a@example.com',
      first_name: 'A',
      last_name: 'B',
      org_name: 'Acme',
      job_title: 'Engineer',
      occurrence_id: 'occ-42',
    });

    expect(result).toMatchObject({ org_name: 'Acme', job_title: 'Engineer', occurrence_id: 'occ-42' });
  });

  it('reports the upstream branch on the self-registration create when upstream does answer', async () => {
    proxyRequest.mockResolvedValue({ uid: 'reg-1' });

    await service.addMeetingRegistrantSelf(req, 'meeting-1', { meeting_id: 'meeting-1', email: 'a@example.com', first_name: 'A', last_name: 'B' });

    expect(logger.success).toHaveBeenCalledWith(
      req,
      'add_meeting_registrant_self',
      expect.anything(),
      expect.objectContaining({ registrant_uid: 'reg-1', has_upstream_body: true })
    );
  });

  // Self-registration builds its own payload against a different endpoint, and it's the one path
  // where a registrant types their own organization — so it has to rename too.
  it('renames on the self-registration path', async () => {
    await service.addMeetingRegistrantSelf(req, 'meeting-1', {
      meeting_id: 'meeting-1',
      email: 'a@example.com',
      first_name: 'A',
      last_name: 'B',
      org_name: 'Acme',
    });

    expect(bodyOf()).toMatchObject({ org: 'Acme' });
    expect(bodyOf()).not.toHaveProperty('org_name');
    expect(bodyOf()).not.toHaveProperty('meeting_id');
  });

  // ITX answers a write with `ITXZoomMeetingRegistrant`, which uses the upstream spelling. Without
  // the inverse rename the returned object satisfies `MeetingRegistrant` only nominally, and the
  // modal renders a just-saved registrant with no organization.
  it.each([
    ['create', (s: MeetingService) => s.addMeetingRegistrant(req, { meeting_id: 'm', email: 'a@example.com', first_name: 'A', last_name: 'B' })],
    ['update', (s: MeetingService) => s.updateMeetingRegistrant(req, 'm', 'r', { meeting_id: 'm', email: 'a@example.com', first_name: 'A', last_name: 'B' })],
    [
      'self-registration',
      (s: MeetingService) => s.addMeetingRegistrantSelf(req, 'm', { meeting_id: 'm', email: 'a@example.com', first_name: 'A', last_name: 'B' }),
    ],
  ])('maps the %s response back to the app spelling', async (_label, call) => {
    proxyRequest.mockResolvedValue({
      uid: 'reg-1',
      org: 'Acme',
      profile_picture: 'https://example.com/a.png',
      occurrence: '1666848600',
      modified_at: '2026-08-17T00:00:00Z',
    });

    const result = await call(service);

    expect(result).toMatchObject({
      uid: 'reg-1',
      org_name: 'Acme',
      avatar_url: 'https://example.com/a.png',
      occurrence_id: '1666848600',
      updated_at: '2026-08-17T00:00:00Z',
    });
    for (const upstreamKey of ['org', 'profile_picture', 'occurrence', 'modified_at']) {
      expect(result).not.toHaveProperty(upstreamKey);
    }
  });
});

/**
 * `encodePathSegment` guards every registrant path, but the guard is one call away from being
 * reverted to raw interpolation and nothing here would have gone red. These cases pin the
 * behaviour at the call sites rather than only on the helper: a slash or a space has to arrive
 * upstream percent-encoded, and a dot-only segment has to be refused outright before the request
 * is built, so `..` can never walk the ITX path.
 */
describe('MeetingService registrant paths reject hostile identifiers', () => {
  let service: MeetingService;

  beforeEach(() => {
    proxyRequest.mockReset();
    proxyRequestWithResponse.mockReset();
    // The ETag read that precedes every ITX-proxied update, answering revision 7.
    proxyRequestWithResponse.mockResolvedValue({ data: {}, headers: { etag: '7' } });
    proxyRequest.mockResolvedValue({});
    service = new MeetingService();
  });

  const pathOf = (): string => proxyRequest.mock.calls[0][2] as string;

  it('encodes a slash in the create path', async () => {
    await service.addMeetingRegistrant(req, { meeting_id: 'mtg/1', email: 'a@example.com', first_name: 'A', last_name: 'B' });

    expect(pathOf()).toBe('/itx/meetings/mtg%2F1/registrants');
  });

  it('encodes both identifiers in the update path', async () => {
    await service.updateMeetingRegistrant(req, 'mtg 1', 'reg/1', { meeting_id: 'mtg 1', email: 'a@example.com', first_name: 'A', last_name: 'B' });

    expect(pathOf()).toBe('/itx/meetings/mtg%201/registrants/reg%2F1');
  });

  it('encodes both identifiers in the delete path', async () => {
    await service.deleteMeetingRegistrant(req, 'mtg/1', 'reg 1');

    expect(pathOf()).toBe('/itx/meetings/mtg%2F1/registrants/reg%201');
  });

  it('encodes both identifiers in the resend path', async () => {
    await service.resendMeetingInvitation(req, 'mtg/1', 'reg/1');

    expect(pathOf()).toBe('/itx/meetings/mtg%2F1/registrants/reg%2F1/resend');
  });

  it('encodes the meeting id in the self-registration path', async () => {
    await service.addMeetingRegistrantSelf(req, 'mtg/1', { meeting_id: 'mtg/1', email: 'a@example.com', first_name: 'A', last_name: 'B' });

    expect(pathOf()).toBe('/itx/meetings/mtg%2F1/registrants/self');
  });

  it.each([['..'], ['.']])('refuses a %s meeting id before any request goes out', async (hostile) => {
    await expect(service.addMeetingRegistrant(req, { meeting_id: hostile, email: 'a@example.com', first_name: 'A', last_name: 'B' })).rejects.toThrow();

    expect(proxyRequest).not.toHaveBeenCalled();
  });

  it.each([['..'], ['.']])('refuses a %s registrant id before any request goes out', async (hostile) => {
    await expect(service.deleteMeetingRegistrant(req, 'mtg-1', hostile)).rejects.toThrow();

    expect(proxyRequest).not.toHaveBeenCalled();
  });

  // The past-meeting participant writes interpolate the same way and were the three call sites still
  // reaching for bare `encodeURIComponent`. Encoding is the half those already had; refusing a
  // dot-only segment is the half only `encodePathSegment` adds, and it is the half that matters —
  // `%2E%2E` percent-decodes before the URL is normalized, so an encoded `..` traverses exactly as a
  // raw one does.
  it.each([
    ['create', (s: MeetingService, hostile: string) => s.createPastMeetingParticipant(req, hostile, {} as never)],
    ['update', (s: MeetingService, hostile: string) => s.updatePastMeetingParticipant(req, hostile, 'p-1', {} as never)],
    ['delete', (s: MeetingService, hostile: string) => s.deletePastMeetingParticipant(req, hostile, 'p-1')],
  ])('refuses a dot-only past meeting id on the participant %s path', async (_label, call) => {
    await expect(call(service, '..')).rejects.toThrow();

    expect(proxyRequest).not.toHaveBeenCalled();
  });

  it.each([
    ['update', (s: MeetingService, hostile: string) => s.updatePastMeetingParticipant(req, 'pm-1', hostile, {} as never)],
    ['delete', (s: MeetingService, hostile: string) => s.deletePastMeetingParticipant(req, 'pm-1', hostile)],
  ])('refuses a dot-only participant id on the participant %s path', async (_label, call) => {
    await expect(call(service, '..')).rejects.toThrow();

    expect(proxyRequest).not.toHaveBeenCalled();
  });

  it('still encodes a slash in the participant path', async () => {
    await service.updatePastMeetingParticipant(req, 'pm/1', 'p 1', {} as never);

    expect(pathOf()).toBe('/itx/past_meetings/pm%2F1/participants/p%201');
  });
});

describe('MeetingService.cancelOccurrence', () => {
  let service: MeetingService;

  beforeEach(() => {
    proxyRequest.mockReset();
    proxyRequest.mockResolvedValue(undefined);
    service = new MeetingService();
  });

  it('sends the note as the DELETE body', async () => {
    await service.cancelOccurrence(req, 'mtg 1', '1893456000', 'Holiday week');

    expect(proxyRequest).toHaveBeenCalledWith(req, 'LFX_V2_SERVICE', '/itx/meetings/mtg%201/occurrences/1893456000', 'DELETE', undefined, {
      note: 'Holiday week',
    });
  });

  it('sends no body without a note', async () => {
    await service.cancelOccurrence(req, 'mtg-1', '1893456000');

    expect(proxyRequest).toHaveBeenCalledWith(req, 'LFX_V2_SERVICE', '/itx/meetings/mtg-1/occurrences/1893456000', 'DELETE', undefined, undefined);
  });
});

describe('MeetingService.deleteMeeting', () => {
  let service: MeetingService;

  beforeEach(() => {
    proxyRequest.mockReset();
    proxyRequest.mockResolvedValue({ resources: [] });
    service = new MeetingService();
  });

  it('sends the note as the DELETE body', async () => {
    await service.deleteMeeting(req, 'mtg 1', 'Series ended');

    expect(proxyRequest).toHaveBeenCalledWith(req, 'LFX_V2_SERVICE', '/itx/meetings/mtg%201', 'DELETE', undefined, { note: 'Series ended' });
  });

  it('sends no body without a note', async () => {
    await service.deleteMeeting(req, 'mtg-1');

    expect(proxyRequest).toHaveBeenCalledWith(req, 'LFX_V2_SERVICE', '/itx/meetings/mtg-1', 'DELETE', undefined, undefined);
  });
});

describe('MeetingService.updateOccurrence', () => {
  let service: MeetingService;

  beforeEach(() => {
    proxyRequest.mockReset();
    proxyRequestWithResponse.mockReset();
    // The ETag read that precedes every ITX-proxied update, answering revision 7.
    proxyRequestWithResponse.mockResolvedValue({ data: {}, headers: { etag: '7' } });
    proxyRequest.mockResolvedValue(undefined);
    service = new MeetingService();
  });

  it('PUTs start_time and duration but never a recurrence to the occurrence endpoint', async () => {
    const payload = { start_time: '2030-01-08T15:00:00.000Z', duration: 45, recurrence: { type: 2 } } as never;

    await service.updateOccurrence(req, 'mtg 1', '1893456000', payload);

    expect(proxyRequest).toHaveBeenCalledWith(
      req,
      'LFX_V2_SERVICE',
      '/itx/meetings/mtg%201/occurrences/1893456000',
      'PUT',
      undefined,
      {
        start_time: '2030-01-08T15:00:00.000Z',
        duration: 45,
      },
      { 'If-Match': '7' }
    );
  });

  it('sends a title and agenda as upstream topic and agenda', async () => {
    await service.updateOccurrence(req, 'mtg-1', '1893456000', {
      start_time: '2030-01-08T15:00:00.000Z',
      duration: 45,
      title: 'Special session',
      description: 'Demo day',
    });

    expect(proxyRequest).toHaveBeenCalledWith(
      req,
      'LFX_V2_SERVICE',
      '/itx/meetings/mtg-1/occurrences/1893456000',
      'PUT',
      undefined,
      {
        start_time: '2030-01-08T15:00:00.000Z',
        duration: 45,
        topic: 'Special session',
        agenda: 'Demo day',
      },
      { 'If-Match': '7' }
    );
  });

  it('refuses a dot-only occurrence id before any request goes out', async () => {
    await expect(service.updateOccurrence(req, 'mtg-1', '..', { start_time: '2030-01-08T15:00:00.000Z', duration: 45 })).rejects.toThrow();

    expect(proxyRequest).not.toHaveBeenCalled();
  });
});

// updateMeeting reads the stored meeting with its response headers (its ETag guards the write),
// so that read is the proxy's first response-aware call and the PUT is the second.
const mockExistingMeeting = (existing: unknown, headers: Record<string, string> = {}) =>
  proxyRequestWithResponse.mockResolvedValueOnce({ data: existing, headers });

describe('MeetingService.updateMeeting attendee visibility lock', () => {
  let service: MeetingService;

  beforeEach(() => {
    proxyRequest.mockReset();
    proxyRequestWithResponse.mockReset();
    vi.mocked(getUsernameFromAuth).mockResolvedValue('alice');
    service = new MeetingService();
  });

  const baseUpdate = {
    project_uid: 'project-1',
    start_time: '2026-01-01T00:00:00Z',
    duration: 30,
    timezone: 'UTC',
    title: 'Test',
    description: '',
    show_meeting_attendees: true,
  };

  // An update body that makes no choice at all, which is the case upstream merges rather than replaces.
  const { show_meeting_attendees: baseChoice, ...baseUpdateWithoutChoice } = baseUpdate;

  it('forces show_meeting_attendees off for board meetings', async () => {
    mockExistingMeeting({ meeting_type: 'Board', restricted: false, organizers: [] });
    proxyRequestWithResponse.mockResolvedValueOnce({});

    await service.updateMeeting(req, 'meeting-1', { ...baseUpdate, meeting_type: 'Board' });

    const payload = proxyRequestWithResponse.mock.calls[1][5];
    expect(payload.show_meeting_attendees).toBe(false);
  });

  it('keeps an explicit opt-in on a restricted meeting (only the meeting v2 composer sends one)', async () => {
    mockExistingMeeting({ meeting_type: 'Technical', restricted: true, organizers: [] });
    proxyRequestWithResponse.mockResolvedValueOnce({});

    await service.updateMeeting(req, 'meeting-1', { ...baseUpdate });

    const payload = proxyRequestWithResponse.mock.calls[1][5];
    expect(payload.show_meeting_attendees).toBe(true);
  });

  // #5438: the stored value is the organizer's choice on an invite-only meeting, so a partial update
  // must not silently clear it.
  it("keeps a restricted meeting's stored choice when the update makes none", async () => {
    mockExistingMeeting({ meeting_type: 'Technical', restricted: true, show_meeting_attendees: true, organizers: [] });
    proxyRequestWithResponse.mockResolvedValueOnce({});

    await service.updateMeeting(req, 'meeting-1', { ...baseUpdateWithoutChoice });

    const payload = proxyRequestWithResponse.mock.calls[1][5];
    expect(payload.show_meeting_attendees).toBeUndefined();
  });

  it('forwards an explicit false on a restricted meeting', async () => {
    mockExistingMeeting({ meeting_type: 'Technical', restricted: true, show_meeting_attendees: true, organizers: [] });
    proxyRequestWithResponse.mockResolvedValueOnce({});

    await service.updateMeeting(req, 'meeting-1', { ...baseUpdate, restricted: true, show_meeting_attendees: false });

    const payload = proxyRequestWithResponse.mock.calls[1][5];
    expect(payload.show_meeting_attendees).toBe(false);
  });

  it('locks on the stored values as they actually arrive, untrimmed and stringified', async () => {
    // Neither field is validated between v1 and here, so the gate has to hold on the shapes the
    // proxy really returns rather than on canonical ones.
    mockExistingMeeting({ meeting_type: 'Board ', restricted: 'true', organizers: [] });
    proxyRequestWithResponse.mockResolvedValueOnce({});

    await service.updateMeeting(req, 'meeting-1', { ...baseUpdate });

    const payload = proxyRequestWithResponse.mock.calls[1][5];
    expect(payload.show_meeting_attendees).toBe(false);
  });

  it('does not let a blank meeting_type lift the lock off a board meeting', async () => {
    // `""` is not nullish, so a nullish-only fallback would compare against the empty string and
    // read a board meeting as unlocked — an unvalidated body must not be able to do that.
    mockExistingMeeting({ meeting_type: 'Board', restricted: false, organizers: [] });
    proxyRequestWithResponse.mockResolvedValueOnce({});

    await service.updateMeeting(req, 'meeting-1', { ...baseUpdate, meeting_type: '' });

    const payload = proxyRequestWithResponse.mock.calls[1][5];
    expect(payload.show_meeting_attendees).toBe(false);
  });

  it('still locks a board meeting when the update explicitly clears restricted', async () => {
    // `restricted: false` is meaningful, not absent, so the resolution has to be nullish —
    // a truthiness fallback would read the stored `true` here and pass for the wrong reason.
    mockExistingMeeting({ meeting_type: 'Board', restricted: true, organizers: [] });
    proxyRequestWithResponse.mockResolvedValueOnce({});

    await service.updateMeeting(req, 'meeting-1', { ...baseUpdate, restricted: false });

    const payload = proxyRequestWithResponse.mock.calls[1][5];
    expect(payload.show_meeting_attendees).toBe(false);
  });

  it("does not inherit a locked meeting's stale visibility when the update unlocks it", async () => {
    // Upstream preserves fields the body omits, so a legacy board row holding `true` would keep it
    // through an unlock that makes no choice, and the next invites would expose the guest list.
    expect(baseChoice).toBe(true);
    mockExistingMeeting({ meeting_type: 'Board', restricted: false, show_meeting_attendees: true, organizers: [] });
    proxyRequestWithResponse.mockResolvedValueOnce({});

    await service.updateMeeting(req, 'meeting-1', { ...baseUpdateWithoutChoice, meeting_type: 'Technical' });

    const payload = proxyRequestWithResponse.mock.calls[1][5];
    expect(payload.show_meeting_attendees).toBe(false);
  });

  it('honors an explicit choice made on the update that unlocks the meeting', async () => {
    // The organizer may legitimately turn sharing on as part of the same edit that lifts the lock.
    mockExistingMeeting({ meeting_type: 'Board', restricted: false, show_meeting_attendees: false, organizers: [] });
    proxyRequestWithResponse.mockResolvedValueOnce({});

    await service.updateMeeting(req, 'meeting-1', { ...baseUpdate, meeting_type: 'Technical' });

    const payload = proxyRequestWithResponse.mock.calls[1][5];
    expect(payload.show_meeting_attendees).toBe(true);
  });

  it('leaves an unlocked meeting alone when the update makes no choice', async () => {
    // Only the unlock transition drops the stored value; an ordinary partial update must not.
    mockExistingMeeting({ meeting_type: 'Technical', restricted: false, show_meeting_attendees: true, organizers: [] });
    proxyRequestWithResponse.mockResolvedValueOnce({});

    await service.updateMeeting(req, 'meeting-1', { ...baseUpdateWithoutChoice });

    const payload = proxyRequestWithResponse.mock.calls[1][5];
    expect(payload.show_meeting_attendees).toBeUndefined();
  });

  it('forwards true when the meeting is unlocked', async () => {
    mockExistingMeeting({ meeting_type: 'Technical', restricted: false, organizers: [] });
    proxyRequestWithResponse.mockResolvedValueOnce({});

    await service.updateMeeting(req, 'meeting-1', { ...baseUpdate, meeting_type: 'Technical', restricted: false });

    const payload = proxyRequestWithResponse.mock.calls[1][5];
    expect(payload.show_meeting_attendees).toBe(true);
  });
});

describe('MeetingService.createMeeting attendee visibility lock', () => {
  let service: MeetingService;

  beforeEach(() => {
    proxyRequest.mockReset();
    vi.mocked(getUsernameFromAuth).mockResolvedValue('alice');
    service = new MeetingService();
  });

  const baseCreate = {
    project_uid: 'project-1',
    start_time: '2026-01-01T00:00:00Z',
    duration: 30,
    timezone: 'UTC',
    title: 'Test',
    description: '',
    show_meeting_attendees: true,
  };

  it('forces show_meeting_attendees off for board meetings', async () => {
    proxyRequest.mockResolvedValueOnce({ id: 'meeting-1' }).mockResolvedValueOnce({ id: 'meeting-1', meeting_type: 'Board' });

    await service.createMeeting(req, { ...baseCreate, meeting_type: 'Board' });

    expect(proxyRequest.mock.calls[0][5].show_meeting_attendees).toBe(false);
  });

  it('keeps an explicit opt-in on a restricted meeting (only the meeting v2 composer sends one)', async () => {
    proxyRequest.mockResolvedValueOnce({ id: 'meeting-1' }).mockResolvedValueOnce({ id: 'meeting-1', restricted: true });

    await service.createMeeting(req, { ...baseCreate, meeting_type: 'Technical', restricted: true });

    expect(proxyRequest.mock.calls[0][5].show_meeting_attendees).toBe(true);
  });

  it('forces show_meeting_attendees off on a restricted meeting created without an explicit opt-in', async () => {
    proxyRequest.mockResolvedValueOnce({ id: 'meeting-1' }).mockResolvedValueOnce({ id: 'meeting-1', restricted: true });

    await service.createMeeting(req, { ...baseCreate, meeting_type: 'Technical', restricted: true, show_meeting_attendees: false });

    expect(proxyRequest.mock.calls[0][5].show_meeting_attendees).toBe(false);
  });
});

describe('MeetingService recurrence/start_time consistency (linuxfoundation/lfx-self-serve-ops#2143)', () => {
  let service: MeetingService;

  const baseFields = {
    project_uid: 'project-1',
    duration: 30,
    title: 'Test',
    description: '',
  };

  // The 2nd Monday of December 2026, in America/New_York — matches the pattern below.
  const consistentStartTime = '2026-12-14T17:00:00Z';
  // The 1st Monday of December 2026 — same weekday, wrong ordinal, the incident's exact shape.
  const inconsistentStartTime = '2026-12-07T17:00:00Z';
  const monthlySecondMonday = { type: RecurrenceType.MONTHLY, repeat_interval: 3, monthly_week: 2, monthly_week_day: 2 };

  beforeEach(() => {
    proxyRequest.mockReset();
    proxyRequestWithResponse.mockReset();
    vi.mocked(getUsernameFromAuth).mockResolvedValue('alice');
    service = new MeetingService();
  });

  it('rejects createMeeting when start_time does not match the recurrence pattern', async () => {
    await expect(
      service.createMeeting(req, { ...baseFields, start_time: inconsistentStartTime, timezone: 'America/New_York', recurrence: monthlySecondMonday })
    ).rejects.toThrow(ServiceValidationError);

    expect(proxyRequest).not.toHaveBeenCalled();
  });

  it('allows createMeeting when start_time matches the recurrence pattern', async () => {
    proxyRequest.mockResolvedValueOnce({ id: 'meeting-1' }).mockResolvedValueOnce({ id: 'meeting-1' });

    await expect(
      service.createMeeting(req, { ...baseFields, start_time: consistentStartTime, timezone: 'America/New_York', recurrence: monthlySecondMonday })
    ).resolves.toBeDefined();
  });

  it('allows createMeeting with no recurrence at all (nothing to check)', async () => {
    proxyRequest.mockResolvedValueOnce({ id: 'meeting-1' }).mockResolvedValueOnce({ id: 'meeting-1' });

    await expect(service.createMeeting(req, { ...baseFields, start_time: inconsistentStartTime, timezone: 'America/New_York' })).resolves.toBeDefined();
  });

  it('rejects updateMeeting when start_time does not match the recurrence pattern', async () => {
    mockExistingMeeting({ meeting_type: 'Technical', restricted: false, organizers: [] });

    await expect(
      service.updateMeeting(req, 'meeting-1', {
        ...baseFields,
        start_time: inconsistentStartTime,
        timezone: 'America/New_York',
        recurrence: monthlySecondMonday,
      })
    ).rejects.toThrow(ServiceValidationError);

    // The read happened; the write never did.
    expect(proxyRequestWithResponse).toHaveBeenCalledTimes(1);
  });

  it('allows updateMeeting when start_time matches the recurrence pattern', async () => {
    mockExistingMeeting({ meeting_type: 'Technical', restricted: false, organizers: [] });
    proxyRequestWithResponse.mockResolvedValueOnce({});

    await expect(
      service.updateMeeting(req, 'meeting-1', { ...baseFields, start_time: consistentStartTime, timezone: 'America/New_York', recurrence: monthlySecondMonday })
    ).resolves.toBeDefined();
  });

  it('falls back to the stored recurrence when the update body omits it, and still rejects an inconsistent start_time change against it', async () => {
    // A caller changing only start_time, leaving recurrence out of the body entirely (not nulled) —
    // upstream keeps the stored recurrence, so the check must too, not skip just because this one
    // request didn't resend it.
    mockExistingMeeting({
      start_time: consistentStartTime,
      timezone: 'America/New_York',
      recurrence: monthlySecondMonday,
      meeting_type: 'Technical',
      restricted: false,
      organizers: [],
    });

    // baseFields carries no `recurrence` key at all — this body omits it entirely, as opposed to
    // nulling it, which is the "leave the stored recurrence alone" case this test targets.
    const bodyWithoutRecurrence = { ...baseFields, start_time: inconsistentStartTime, timezone: 'America/New_York' };

    await expect(service.updateMeeting(req, 'meeting-1', bodyWithoutRecurrence)).rejects.toThrow(ServiceValidationError);

    // The read happened; the write never did.
    expect(proxyRequestWithResponse).toHaveBeenCalledTimes(1);
  });

  it('skips the check when the update merely resends the start_time/recurrence already stored, even if already inconsistent (a title-only edit on a pre-existing legacy meeting)', async () => {
    // The composer resends the series' own stored start_time when the organizer hasn't touched the
    // date — a meeting that was already inconsistent before this check existed must stay editable.
    mockExistingMeeting({
      start_time: inconsistentStartTime,
      timezone: 'America/New_York',
      recurrence: monthlySecondMonday,
      meeting_type: 'Technical',
      restricted: false,
      organizers: [],
    });
    proxyRequestWithResponse.mockResolvedValueOnce({});

    await expect(
      service.updateMeeting(req, 'meeting-1', {
        ...baseFields,
        title: 'Renamed, nothing else changed',
        start_time: inconsistentStartTime,
        timezone: 'America/New_York',
        recurrence: monthlySecondMonday,
      })
    ).resolves.toBeDefined();
  });

  it('runs the check when a save changes the pattern away from what was already stored, even if the result is still inconsistent', async () => {
    mockExistingMeeting({
      start_time: inconsistentStartTime,
      timezone: 'America/New_York',
      recurrence: monthlySecondMonday,
      meeting_type: 'Technical',
      restricted: false,
      organizers: [],
    });

    await expect(
      service.updateMeeting(req, 'meeting-1', {
        ...baseFields,
        start_time: inconsistentStartTime,
        timezone: 'America/New_York',
        recurrence: { ...monthlySecondMonday, monthly_week: 3 },
      })
    ).rejects.toThrow(ServiceValidationError);

    // The read happened; the write never did.
    expect(proxyRequestWithResponse).toHaveBeenCalledTimes(1);
  });

  it('runs the check when only the timezone changes, even with an unchanged start_time and pattern', async () => {
    // 2026-12-07T02:00:00Z is Monday Dec 7 in UTC, but still Sunday Dec 6 in America/Los_Angeles
    // (UTC-8 in December) -- a weekly-Monday pattern is consistent under the stored timezone and
    // inconsistent under the new one, with start_time and the pattern fields both unchanged.
    const sameInstant = '2026-12-07T02:00:00Z';
    const weeklyMonday = { type: RecurrenceType.WEEKLY, repeat_interval: 1, weekly_days: '2' };
    mockExistingMeeting({
      start_time: sameInstant,
      timezone: 'UTC',
      recurrence: weeklyMonday,
      meeting_type: 'Technical',
      restricted: false,
      organizers: [],
    });

    await expect(
      service.updateMeeting(req, 'meeting-1', { ...baseFields, start_time: sameInstant, timezone: 'America/Los_Angeles', recurrence: weeklyMonday })
    ).rejects.toThrow(ServiceValidationError);

    // The read happened; the write never did.
    expect(proxyRequestWithResponse).toHaveBeenCalledTimes(1);
  });
});

describe('MeetingService.createMeetingRsvp — acknowledged response', () => {
  it.each(['accepted', 'declined', 'maybe'] as const)('returns the successful %s answer when ITX omits its response value', async (answer) => {
    vi.clearAllMocks();
    const service = new MeetingService();
    vi.spyOn(service, 'getMeetingRegistrantsForUser').mockResolvedValue([{ uid: 'synthetic-registrant' } as MeetingRegistrant]);
    const ownRsvps = vi.spyOn(service, 'getMeetingRsvpsForRegistrants').mockResolvedValue([]);
    const fullWalk = vi.spyOn(service, 'getMeetingRsvps');
    proxyRequest.mockResolvedValueOnce({
      id: 'synthetic-rsvp',
      meeting_id: 'synthetic-meeting',
      registrant_id: 'synthetic-registrant',
      response: '',
      scope: 'single',
      occurrence_id: '1791930600',
    });
    const saved = await service.createMeetingRsvp(req, 'synthetic-meeting', { response: answer, scope: 'single', occurrence_id: '1791930600' });
    expect(saved.response_type).toBe(answer);
    expect(saved.scope).toBe('single');
    expect(saved.occurrence_id).toBe('1791930600');
    // The propagation poll reads only the saving registrant's answers, not the RSVP list and guest list (#6978).
    expect(ownRsvps).toHaveBeenCalledWith(req, 'synthetic-meeting', ['synthetic-registrant']);
    expect(fullWalk).not.toHaveBeenCalled();
  });

  it('warns on a narrow poll read failure without failing an acknowledged RSVP', async () => {
    vi.clearAllMocks();
    const service = new MeetingService();
    const error = new Error('query unavailable');
    vi.spyOn(service, 'getMeetingRegistrantsForUser').mockResolvedValue([{ uid: 'synthetic-registrant' } as MeetingRegistrant]);
    vi.spyOn(service, 'getMeetingRsvpsForRegistrants').mockRejectedValue(error);
    proxyRequest.mockResolvedValueOnce({ id: 'synthetic-rsvp', meeting_id: 'synthetic-meeting', response: 'accepted', scope: 'all' });
    await expect(service.createMeetingRsvp(req, 'synthetic-meeting', { response: 'accepted', scope: 'all' })).resolves.toMatchObject({
      response_type: 'accepted',
    });
    expect(logger.warning).toHaveBeenCalledWith(req, 'create_meeting_rsvp_poll', 'Failed to read viewer RSVPs, continuing polling', {
      meeting_id: 'synthetic-meeting',
      err: error,
    });
  });

  it('keeps a nonempty response supplied by ITX authoritative', async () => {
    vi.clearAllMocks();
    const service = new MeetingService();
    vi.spyOn(service, 'getMeetingRegistrantsForUser').mockResolvedValue([{ uid: 'synthetic-registrant' } as MeetingRegistrant]);
    vi.spyOn(service, 'getMeetingRsvpsForRegistrants').mockResolvedValue([]);
    proxyRequest.mockResolvedValueOnce({ id: 'synthetic-rsvp', meeting_id: 'synthetic-meeting', response: 'declined', scope: 'all' });
    const saved = await service.createMeetingRsvp(req, 'synthetic-meeting', { response: 'accepted', scope: 'all' });
    expect(saved.response_type).toBe('declined');
  });
});

describe('MeetingService.dedupePastMeetingParticipants', () => {
  const service = new MeetingService();
  const record = (extra: Partial<PastMeetingParticipant>): PastMeetingParticipant =>
    ({ is_invited: false, is_attended: false, ...extra }) as PastMeetingParticipant;

  it('merges an invitee and an attendee record of the same person into one invited, attended row', () => {
    const result = service.dedupePastMeetingParticipants([
      record({ email: 'ada@acme-motors.example', is_invited: true }),
      record({ email: 'ADA@acme-motors.example', is_attended: true }),
      record({ email: 'grace@acme-motors.example', is_invited: true }),
    ]);

    expect(result).toHaveLength(2);
    expect(result.filter((person) => person.is_attended)).toHaveLength(1);
    expect(result.every((person) => person.is_invited)).toBe(true);
  });

  it('keeps people with different usernames apart even when they share an email', () => {
    const result = service.dedupePastMeetingParticipants([
      record({ username: 'ada', email: 'team@acme-motors.example' }),
      record({ username: 'grace', email: 'team@acme-motors.example' }),
    ]);

    expect(result).toHaveLength(2);
  });
});

describe('MeetingService.getCommitteeNameMap', () => {
  const service = new MeetingService();
  const committeePage = (committees: { uid: string; name: string }[]) => ({
    resources: committees.map((c) => ({ id: `committee:${c.uid}`, data: c })),
    page_token: undefined,
  });

  beforeEach(() => {
    proxyRequest.mockReset();
  });

  it('looks up each committee uid once, however many meetings share it', async () => {
    proxyRequest.mockResolvedValueOnce(
      committeePage([
        { uid: 'c1', name: 'Board' },
        { uid: 'c2', name: 'TSC' },
      ])
    );

    const names = await service.getCommitteeNameMap(req, [
      { id: 'm1', committees: [{ uid: 'c1' }] },
      { id: 'm2', committees: [{ uid: 'c1' }, { uid: 'c2' }] },
    ] as Meeting[]);

    expect(proxyRequest).toHaveBeenCalledTimes(1);
    expect(proxyRequest.mock.calls[0][4]).toMatchObject({ type: 'committee', filters_or: ['uid:c1', 'uid:c2'] });
    expect([...names]).toEqual([
      ['c1', 'Board'],
      ['c2', 'TSC'],
    ]);
  });

  it('returns an empty map without querying when no meeting has committees', async () => {
    const names = await service.getCommitteeNameMap(req, [{ id: 'm1', committees: [] }] as unknown as Meeting[]);

    expect(names.size).toBe(0);
    expect(proxyRequest).not.toHaveBeenCalled();
  });

  it('returns an empty map instead of throwing when the lookup fails', async () => {
    proxyRequest.mockRejectedValueOnce(new Error('query service down'));

    const names = await service.getCommitteeNameMap(req, [{ id: 'm1', committees: [{ uid: 'c1' }] }] as Meeting[]);

    expect(names.size).toBe(0);
  });
});

describe('MeetingService.getPastMeetingTranscriptContent', () => {
  let service: MeetingService;

  beforeEach(() => {
    proxyRequest.mockReset().mockResolvedValue({ resources: [{ data: { recording_files: [] } }] });
    vi.mocked(getPastMeetingTranscriptUrl).mockReturnValue('https://files.example.com/transcript');
    service = new MeetingService();
  });

  const respond = (body: string, contentType = 'text/vtt'): void => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(new Response(body, { headers: { 'content-type': contentType } }));
  };

  it('returns WebVTT content, including one with a leading byte order mark', async () => {
    respond('WEBVTT\n\n1\n00:00:00.000 --> 00:00:01.000\nAda: Hi');
    await expect(service.getPastMeetingTranscriptContent(req, 'past-1')).resolves.toEqual({ content: expect.stringContaining('Ada: Hi') });

    respond('\uFEFFWEBVTT\n');
    await expect(service.getPastMeetingTranscriptContent(req, 'past-1')).resolves.toEqual({ content: '\uFEFFWEBVTT\n' });
  });

  it('returns null for an HTML page served in place of the file', async () => {
    respond('<!doctype html><html><body>Sign in</body></html>', 'text/html');
    await expect(service.getPastMeetingTranscriptContent(req, 'past-1')).resolves.toBeNull();
  });
});

describe('MeetingService past meeting artifact deletes', () => {
  let service: MeetingService;

  beforeEach(() => {
    proxyRequest.mockReset();
    proxyRequest.mockResolvedValue(undefined);
    service = new MeetingService();
  });

  it("sends each delete to its ITX path with the caller's own token, never an M2M override", async () => {
    await service.deletePastMeetingRecording(req, 'pm-1');
    await service.deletePastMeetingTranscript(req, 'pm-1');
    await service.deletePastMeetingSummary(req, 'pm-1', 'sum-1');

    expect(proxyRequest.mock.calls.map((call) => call.slice(1, 4))).toEqual([
      ['LFX_V2_SERVICE', '/itx/past_meetings/pm-1/recording', 'DELETE'],
      ['LFX_V2_SERVICE', '/itx/past_meetings/pm-1/transcript', 'DELETE'],
      ['LFX_V2_SERVICE', '/itx/past_meetings/pm-1/summaries/sum-1', 'DELETE'],
    ]);
    for (const call of proxyRequest.mock.calls) {
      expect(call[0]).toBe(req);
      expect(call.length).toBe(4);
    }
  });

  it("sends each restore to its ITX path as a POST with the caller's own token", async () => {
    await service.restorePastMeetingRecording(req, 'pm-1');
    await service.restorePastMeetingTranscript(req, 'pm-1');

    expect(proxyRequest.mock.calls.map((call) => call.slice(1, 4))).toEqual([
      ['LFX_V2_SERVICE', '/itx/past_meetings/pm-1/recording/restore', 'POST'],
      ['LFX_V2_SERVICE', '/itx/past_meetings/pm-1/transcript/restore', 'POST'],
    ]);
    for (const call of proxyRequest.mock.calls) {
      expect(call[0]).toBe(req);
      expect(call.length).toBe(4);
    }
  });

  it('rejects a path-climbing id on a restore before calling upstream', async () => {
    await expect(service.restorePastMeetingRecording(req, '..')).rejects.toBeInstanceOf(ServiceValidationError);
    await expect(service.restorePastMeetingTranscript(req, '.')).rejects.toBeInstanceOf(ServiceValidationError);
    expect(proxyRequest).not.toHaveBeenCalled();
  });

  it("passes upstream's 409 for files gone from Zoom's trash through unchanged", async () => {
    const gone = new MicroserviceError('Conflict', 409, 'CONFLICT');
    proxyRequest.mockRejectedValueOnce(gone);

    await expect(service.restorePastMeetingRecording(req, 'pm-1')).rejects.toBe(gone);
  });

  it('rejects a path-climbing id with a validation error before calling upstream', async () => {
    await expect(service.deletePastMeetingSummary(req, 'pm-1', '..')).rejects.toBeInstanceOf(ServiceValidationError);
    await expect(service.deletePastMeetingRecording(req, '.')).rejects.toBeInstanceOf(ServiceValidationError);
    expect(proxyRequest).not.toHaveBeenCalled();
  });

  it("passes upstream's 403 for a non-organizer through unchanged", async () => {
    const forbidden = new MicroserviceError('Forbidden', 403, 'FORBIDDEN');
    proxyRequest.mockRejectedValueOnce(forbidden);

    await expect(service.deletePastMeetingTranscript(req, 'pm-1')).rejects.toBe(forbidden);
  });
});

/**
 * Every ITX-proxied update guards its write with the record's revision (its ETag). The caller's own
 * ETag, from the read its form was built from, wins; otherwise the record is read just before the
 * write. When upstream sends no ETag (its revision change is not deployed yet) the write goes out
 * unconditional, exactly as it did before.
 */
describe('MeetingService ITX-proxied updates send If-Match', () => {
  let service: MeetingService;

  const readReturning = (headers: Record<string, string>) => proxyRequestWithResponse.mockResolvedValueOnce({ data: {}, headers });
  const putHeaders = (): Record<string, string> | undefined => proxyRequest.mock.calls[0][6];

  beforeEach(() => {
    proxyRequest.mockReset();
    proxyRequest.mockResolvedValue({});
    proxyRequestWithResponse.mockReset();
    vi.mocked(getUsernameFromAuth).mockResolvedValue('alice');
    service = new MeetingService();
  });

  it('ignores a weak caller If-Match (Express body hash) and reads the record instead', async () => {
    readReturning({ etag: '7' });

    await service.updatePastMeetingSummary(req, 'pm-1', 'sum-1', {} as never, 'W/"12-abc"');

    expect(putHeaders()).toEqual({ 'If-Match': '7' });
  });

  const records = [
    {
      name: 'a registrant',
      path: '/itx/meetings/mtg-1/registrants/reg-1',
      update: () => service.updateMeetingRegistrant(req, 'mtg-1', 'reg-1', { meeting_id: 'mtg-1', email: 'a@example.com', first_name: 'A', last_name: 'B' }),
    },
    {
      name: 'a past meeting participant',
      path: '/itx/past_meetings/pm-1/participants/p-1',
      update: () => service.updatePastMeetingParticipant(req, 'pm-1', 'p-1', {}),
    },
    {
      name: 'a meeting attachment',
      path: '/itx/meetings/mtg-1/attachments/att-1',
      update: () => service.updateMeetingAttachment(req, 'mtg-1', 'att-1', {} as never),
    },
    {
      name: 'a past meeting summary',
      path: '/itx/past_meetings/pm-1/summaries/sum-1',
      update: () => service.updatePastMeetingSummary(req, 'pm-1', 'sum-1', {} as never),
    },
    {
      name: "an occurrence, guarded by its meeting's revision",
      path: '/itx/meetings/mtg-1',
      update: () => service.updateOccurrence(req, 'mtg-1', '1893456000', { start_time: '2030-01-08T15:00:00.000Z', duration: 45 }),
    },
  ];

  it.each(records)('reads $name just before the write and sends that ETag', async ({ path, update }) => {
    readReturning({ etag: '5' });

    await update();

    expect(proxyRequestWithResponse).toHaveBeenCalledWith(req, 'LFX_V2_SERVICE', path, 'GET');
    expect(putHeaders()).toEqual({ 'If-Match': '5' });
  });

  it.each(records)('sends an ETag of 0 for $name, because 0 is a real revision', async ({ update }) => {
    readReturning({ etag: '0' });

    await update();

    expect(putHeaders()).toEqual({ 'If-Match': '0' });
  });

  it.each(records)('leaves the write for $name unconditional when upstream sends no ETag', async ({ update }) => {
    readReturning({});

    await update();

    expect(putHeaders()).toBeUndefined();
  });

  it('passes a participant ETag through unchanged, even though it is not a number', async () => {
    readReturning({ etag: 'i7.a3' });

    await service.updatePastMeetingParticipant(req, 'pm-1', 'p-1', {});

    expect(putHeaders()).toEqual({ 'If-Match': 'i7.a3' });
  });

  it('does not retry a write that upstream refused as stale', async () => {
    readReturning({ etag: '5' });
    const stale = new MicroserviceError('Precondition Failed', 412, 'PRECONDITION_FAILED');
    proxyRequest.mockRejectedValueOnce(stale);

    await expect(service.updatePastMeetingParticipant(req, 'pm-1', 'p-1', {})).rejects.toBe(stale);

    expect(proxyRequest).toHaveBeenCalledTimes(1);
  });

  it('forwards the ETag the caller holds without reading the record again', async () => {
    await service.updatePastMeetingSummary(req, 'pm-1', 'sum-1', {} as never, ' 9 ');
    await service.updateOccurrence(req, 'mtg-1', '1893456000', { start_time: '2030-01-08T15:00:00.000Z', duration: 45 }, '4');

    expect(proxyRequestWithResponse).not.toHaveBeenCalled();
    expect(proxyRequest.mock.calls[0][6]).toEqual({ 'If-Match': '9' });
    expect(proxyRequest.mock.calls[1][6]).toEqual({ 'If-Match': '4' });
  });

  describe('updateMeeting', () => {
    const baseUpdate = { project_uid: 'project-1', start_time: '2026-01-01T00:00:00Z', duration: 30, timezone: 'UTC', title: 'Test', description: '' };

    it("sends the stored meeting's ETag from the read it already makes for the merge", async () => {
      mockExistingMeeting({ organizers: [] }, { etag: '12' });
      proxyRequestWithResponse.mockResolvedValueOnce({});

      await service.updateMeeting(req, 'meeting-1', baseUpdate);

      expect(proxyRequestWithResponse).toHaveBeenCalledTimes(2);
      expect(proxyRequestWithResponse.mock.calls[1][6]).toEqual({ 'If-Match': '12' });
    });

    it('prefers the ETag the caller holds over the one it just read', async () => {
      mockExistingMeeting({ organizers: [] }, { etag: '12' });
      proxyRequestWithResponse.mockResolvedValueOnce({});

      await service.updateMeeting(req, 'meeting-1', baseUpdate, '10');

      expect(proxyRequestWithResponse.mock.calls[1][6]).toEqual({ 'If-Match': '10' });
    });

    it('leaves the write unconditional when upstream sends no ETag', async () => {
      mockExistingMeeting({ organizers: [] });
      proxyRequestWithResponse.mockResolvedValueOnce({});

      await service.updateMeeting(req, 'meeting-1', baseUpdate);

      expect(proxyRequestWithResponse.mock.calls[1][6]).toBeUndefined();
    });
  });

  describe('getMeetingAttachmentInfo', () => {
    it('hands the attachment ETag to the caller that asked for it, from the single-record path', async () => {
      proxyRequestWithResponse.mockResolvedValueOnce({ data: { uid: 'att-1' }, headers: { etag: '0' } });
      const onEtag = vi.fn();

      const result = await service.getMeetingAttachmentInfo(req, 'mtg 1', 'att-1', { onEtag });

      expect(proxyRequestWithResponse).toHaveBeenCalledWith(req, 'LFX_V2_SERVICE', '/itx/meetings/mtg%201/attachments/att-1', 'GET');
      expect(onEtag).toHaveBeenCalledExactlyOnceWith('0');
      expect(result).toEqual({ uid: 'att-1' });
    });

    it('does not call back when upstream sends no ETag', async () => {
      proxyRequestWithResponse.mockResolvedValueOnce({ data: { uid: 'att-1' }, headers: {} });
      const onEtag = vi.fn();

      await service.getMeetingAttachmentInfo(req, 'mtg-1', 'att-1', { onEtag });

      expect(onEtag).not.toHaveBeenCalled();
    });

    it('keeps the data-only read for a caller that does not ask for the ETag', async () => {
      proxyRequest.mockResolvedValueOnce({ uid: 'att-1' });

      await service.getMeetingAttachmentInfo(req, 'mtg-1', 'att-1');

      expect(proxyRequestWithResponse).not.toHaveBeenCalled();
    });
  });

  describe('updateMeetingAttachment', () => {
    it('forwards the ETag the caller holds without reading the attachment again', async () => {
      await service.updateMeetingAttachment(req, 'mtg-1', 'att-1', {} as never, ' 3 ');

      expect(proxyRequestWithResponse).not.toHaveBeenCalled();
      expect(proxyRequest.mock.calls[0][6]).toEqual({ 'If-Match': '3' });
    });
  });

  describe('getPastMeetingSummaryWithEtag', () => {
    it('returns the summary with the ETag upstream sent, read from the single-record path', async () => {
      proxyRequestWithResponse.mockResolvedValueOnce({ data: { uid: 'sum-1' }, headers: { etag: '6' } });

      const result = await service.getPastMeetingSummaryWithEtag(req, 'pm 1', 'sum-1');

      expect(proxyRequestWithResponse).toHaveBeenCalledWith(req, 'LFX_V2_SERVICE', '/itx/past_meetings/pm%201/summaries/sum-1', 'GET');
      expect(result).toEqual({ summary: { uid: 'sum-1' }, etag: '6' });
    });

    it('returns no ETag when upstream sent none', async () => {
      proxyRequestWithResponse.mockResolvedValueOnce({ data: { uid: 'sum-1' }, headers: {} });

      expect((await service.getPastMeetingSummaryWithEtag(req, 'pm-1', 'sum-1')).etag).toBeUndefined();
    });
  });

  describe('getMeetingById', () => {
    it('hands the ETag to the caller that asked for it', async () => {
      proxyRequestWithResponse.mockResolvedValueOnce({ data: { id: 'meeting-1' }, headers: { etag: '0' } });
      const onEtag = vi.fn();

      await service.getMeetingById(req, 'meeting-1', 'v1_meeting', { access: false, onEtag });

      expect(onEtag).toHaveBeenCalledExactlyOnceWith('0');
      expect(proxyRequest).not.toHaveBeenCalled();
    });

    it('does not call back when upstream sends no ETag', async () => {
      proxyRequestWithResponse.mockResolvedValueOnce({ data: { id: 'meeting-1' }, headers: {} });
      const onEtag = vi.fn();

      await service.getMeetingById(req, 'meeting-1', 'v1_meeting', { access: false, onEtag });

      expect(onEtag).not.toHaveBeenCalled();
    });

    it('keeps the data-only read for every caller that does not ask for the ETag', async () => {
      proxyRequest.mockResolvedValueOnce({ id: 'meeting-1' });

      await service.getMeetingById(req, 'meeting-1', 'v1_meeting', { access: false });

      expect(proxyRequestWithResponse).not.toHaveBeenCalled();
    });
  });
});

describe('MeetingService.cancelFollowingOccurrences', () => {
  const DAY_ONE = { occurrence_id: '1767225600', start_time: '2026-01-01T00:00:00.000Z', duration: 30 };
  const DAY_TWO = { occurrence_id: '1767312000', start_time: '2026-01-02T00:00:00.000Z', duration: 30 };
  const SERIES = {
    id: 'meeting-1',
    start_time: DAY_ONE.start_time,
    recurrence: { type: RecurrenceType.DAILY, repeat_interval: 1 },
    occurrences: [DAY_ONE, DAY_TWO],
  } as unknown as Meeting;
  let service: MeetingService;
  let updateMeeting: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    proxyRequestWithResponse.mockReset();
    service = new MeetingService();
    updateMeeting = vi.spyOn(service, 'updateMeeting').mockResolvedValue({ status: 204 } as never);
  });

  it('ends the series before the date with the stored meeting, guarded by the ETag it was read with', async () => {
    proxyRequestWithResponse.mockResolvedValueOnce({ data: SERIES, headers: { etag: '7' } });

    await service.cancelFollowingOccurrences(req, 'meeting-1', DAY_TWO.occurrence_id);

    expect(proxyRequestWithResponse).toHaveBeenCalledWith(req, 'LFX_V2_SERVICE', '/itx/meetings/meeting-1', 'GET');
    expect(updateMeeting).toHaveBeenCalledWith(req, 'meeting-1', { built_for: DAY_TWO.start_time }, '7');
  });

  it('finds the date whether the client sent its id in seconds or milliseconds', async () => {
    proxyRequestWithResponse.mockResolvedValueOnce({ data: SERIES, headers: {} });

    await service.cancelFollowingOccurrences(req, 'meeting-1', `${DAY_TWO.occurrence_id}000`);

    expect(updateMeeting).toHaveBeenCalledWith(req, 'meeting-1', { built_for: DAY_TWO.start_time }, undefined);
  });

  it('refuses a meeting that does not recur, writing nothing', async () => {
    proxyRequestWithResponse.mockResolvedValueOnce({ data: { ...SERIES, recurrence: null }, headers: {} });

    await expect(service.cancelFollowingOccurrences(req, 'meeting-1', DAY_TWO.occurrence_id)).rejects.toBeInstanceOf(ServiceValidationError);
    expect(updateMeeting).not.toHaveBeenCalled();
  });

  it('answers not found for a date the meeting does not have, writing nothing', async () => {
    proxyRequestWithResponse.mockResolvedValueOnce({ data: SERIES, headers: {} });

    await expect(service.cancelFollowingOccurrences(req, 'meeting-1', '1999999999')).rejects.toBeInstanceOf(ResourceNotFoundError);
    expect(updateMeeting).not.toHaveBeenCalled();
  });

  it('refuses the first date of the series, since that is a whole-series cancel, writing nothing', async () => {
    proxyRequestWithResponse.mockResolvedValueOnce({ data: SERIES, headers: {} });

    await expect(service.cancelFollowingOccurrences(req, 'meeting-1', DAY_ONE.occurrence_id)).rejects.toBeInstanceOf(ServiceValidationError);
    expect(updateMeeting).not.toHaveBeenCalled();
  });

  it('lets a failed write reach the caller', async () => {
    proxyRequestWithResponse.mockResolvedValueOnce({ data: SERIES, headers: { etag: '7' } });
    updateMeeting.mockRejectedValueOnce(new MicroserviceError('Precondition Failed', 412, 'PRECONDITION_FAILED'));

    await expect(service.cancelFollowingOccurrences(req, 'meeting-1', DAY_TWO.occurrence_id)).rejects.toBeInstanceOf(MicroserviceError);
  });
});

describe('MeetingService.cancelFollowingOccurrences', () => {
  const DAY_ONE = { occurrence_id: '1767225600', start_time: '2026-01-01T00:00:00.000Z', duration: 30 };
  const DAY_TWO = { occurrence_id: '1767312000', start_time: '2026-01-02T00:00:00.000Z', duration: 30 };
  const SERIES = {
    id: 'meeting-1',
    start_time: DAY_ONE.start_time,
    recurrence: { type: RecurrenceType.DAILY, repeat_interval: 1 },
    occurrences: [DAY_ONE, DAY_TWO],
  } as unknown as Meeting;
  let service: MeetingService;
  let updateMeeting: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    proxyRequestWithResponse.mockReset();
    service = new MeetingService();
    updateMeeting = vi.spyOn(service, 'updateMeeting').mockResolvedValue({ status: 204 } as never);
  });

  it('ends the series before the date with the stored meeting, guarded by the ETag it was read with', async () => {
    proxyRequestWithResponse.mockResolvedValueOnce({ data: SERIES, headers: { etag: '7' } });

    await service.cancelFollowingOccurrences(req, 'meeting-1', DAY_TWO.occurrence_id);

    expect(proxyRequestWithResponse).toHaveBeenCalledWith(req, 'LFX_V2_SERVICE', '/itx/meetings/meeting-1', 'GET');
    expect(updateMeeting).toHaveBeenCalledWith(req, 'meeting-1', { built_for: DAY_TWO.start_time }, '7');
  });

  it('finds the date whether the client sent its id in seconds or milliseconds', async () => {
    proxyRequestWithResponse.mockResolvedValueOnce({ data: SERIES, headers: {} });

    await service.cancelFollowingOccurrences(req, 'meeting-1', `${DAY_TWO.occurrence_id}000`);

    expect(updateMeeting).toHaveBeenCalledWith(req, 'meeting-1', { built_for: DAY_TWO.start_time }, undefined);
  });

  it('refuses a meeting that does not recur, writing nothing', async () => {
    proxyRequestWithResponse.mockResolvedValueOnce({ data: { ...SERIES, recurrence: null }, headers: {} });

    await expect(service.cancelFollowingOccurrences(req, 'meeting-1', DAY_TWO.occurrence_id)).rejects.toBeInstanceOf(ServiceValidationError);
    expect(updateMeeting).not.toHaveBeenCalled();
  });

  it('answers not found for a date the meeting does not have, writing nothing', async () => {
    proxyRequestWithResponse.mockResolvedValueOnce({ data: SERIES, headers: {} });

    await expect(service.cancelFollowingOccurrences(req, 'meeting-1', '1999999999')).rejects.toBeInstanceOf(ResourceNotFoundError);
    expect(updateMeeting).not.toHaveBeenCalled();
  });

  it('refuses the first date of the series, since that is a whole-series cancel, writing nothing', async () => {
    proxyRequestWithResponse.mockResolvedValueOnce({ data: SERIES, headers: {} });

    await expect(service.cancelFollowingOccurrences(req, 'meeting-1', DAY_ONE.occurrence_id)).rejects.toBeInstanceOf(ServiceValidationError);
    expect(updateMeeting).not.toHaveBeenCalled();
  });

  it('lets a failed write reach the caller', async () => {
    proxyRequestWithResponse.mockResolvedValueOnce({ data: SERIES, headers: { etag: '7' } });
    updateMeeting.mockRejectedValueOnce(new MicroserviceError('Precondition Failed', 412, 'PRECONDITION_FAILED'));

    await expect(service.cancelFollowingOccurrences(req, 'meeting-1', DAY_TWO.occurrence_id)).rejects.toBeInstanceOf(MicroserviceError);
  });
});
