// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

// Unit tests for meeting-message.service.ts (#6840). Synthetic identities only.

// The shared utils barrel statically reaches @angular/forms; the JIT compiler shim lets it load in plain Node.
import '@angular/compiler';

import type { Request } from 'express';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import {
  MEETING_INVITE_RESEND_FAILED,
  MEETING_MESSAGE_OCCURRENCE_CANCELLED,
  MEETING_MESSAGE_PRECHECK_FAILED,
  MEETING_MESSAGE_SEND_FAILED,
} from '@lfx-one/shared/constants';
import type { Meeting, MeetingRegistrant, MeetingRsvp, SendMeetingMessageRequest } from '@lfx-one/shared/interfaces';

import { MicroserviceError } from '../errors';
import { MeetingMessageService } from './meeting-message.service';
import type { MeetingService } from './meeting.service';
import type { NatsService } from './nats.service';

const { checkSingleAccessStrict, sendEmail, resolveCommitteeV2UidMappings, getEffectiveEmail, getEffectiveName } = vi.hoisted(() => ({
  checkSingleAccessStrict: vi.fn(),
  sendEmail: vi.fn(),
  resolveCommitteeV2UidMappings: vi.fn(),
  getEffectiveEmail: vi.fn(),
  getEffectiveName: vi.fn(),
}));

vi.mock('./logger.service', () => ({
  logger: { debug: vi.fn(), info: vi.fn(), warning: vi.fn(), error: vi.fn(), startOperation: vi.fn(), success: vi.fn() },
}));
vi.mock('./access-check.service', () => ({
  AccessCheckService: class {
    public checkSingleAccessStrict = checkSingleAccessStrict;
  },
}));
vi.mock('./email.service', () => ({
  EmailService: class {
    public sendEmail = sendEmail;
  },
}));
vi.mock('./meeting.service', () => ({ MeetingService: class {} }));
vi.mock('./nats.service', () => ({ NatsService: class {} }));
vi.mock('../helpers/committee-v1-mapping.helper', () => ({ resolveCommitteeV2UidMappings }));
vi.mock('../utils/auth-helper', () => ({
  getEffectiveEmail,
  getEffectiveName,
  getEffectiveUsername: vi.fn(() => 'organizer-example'),
}));

const OCCURRENCE = '1893456000';

function registrant(uid: string, overrides: Partial<MeetingRegistrant> = {}): MeetingRegistrant {
  return {
    uid,
    meeting_id: 'meeting-1',
    email: `${uid}@acme-motors.example`,
    first_name: uid.toUpperCase(),
    last_name: 'Example',
    occurrence_id: null,
    committee_uid: null,
    rsvp: null,
    ...overrides,
  } as MeetingRegistrant;
}

function rsvp(response: MeetingRsvp['response_type']): MeetingRsvp {
  return {
    id: `rsvp-${response}`,
    meeting_id: 'meeting-1',
    registrant_id: 'x',
    username: 'x',
    email: 'x',
    response_type: response,
    scope: 'all',
    created_at: '2026-01-01',
  };
}

const MEETING = {
  id: 'meeting-1',
  title: 'Steering <Committee>',
  start_time: '2026-12-15T15:00:00Z',
  duration: 60,
  timezone: 'America/New_York',
  occurrences: [
    { occurrence_id: OCCURRENCE, start_time: '2030-01-01T00:00:00Z', duration: 30 },
    { occurrence_id: '1894060800', start_time: '2030-01-08T00:00:00Z', duration: 30, status: 'cancel' },
  ],
} as unknown as Meeting;

function message(overrides: Partial<SendMeetingMessageRequest> = {}): SendMeetingMessageRequest {
  return {
    occurrence_id: null,
    audience: { all: true, responses: [], committee_uids: [], registrant_uids: [] },
    subject: 'Agenda update',
    body_html: '<p>Hello <strong>all</strong></p>',
    include_meeting_details: true,
    ...overrides,
  };
}

describe('MeetingMessageService', () => {
  const req = {} as Request;
  let meetingService: {
    getMeetingById: ReturnType<typeof vi.fn>;
    getMeetingRegistrants: ReturnType<typeof vi.fn>;
    resendMeetingInvitation: ReturnType<typeof vi.fn>;
  };
  let service: MeetingMessageService;

  beforeEach(() => {
    vi.clearAllMocks();
    process.env['PCC_BASE_URL'] = 'https://app.example';
    checkSingleAccessStrict.mockResolvedValue(true);
    getEffectiveEmail.mockReturnValue('organizer@acme-motors.example');
    getEffectiveName.mockReturnValue('Org Anizer');
    resolveCommitteeV2UidMappings.mockResolvedValue({ resolved: new Map(), confirmedUnresolved: new Set() });
    sendEmail.mockResolvedValue({ email_id: 'email-1' });
    meetingService = {
      getMeetingById: vi.fn().mockResolvedValue(MEETING),
      getMeetingRegistrants: vi.fn().mockResolvedValue([]),
      resendMeetingInvitation: vi.fn().mockResolvedValue(undefined),
    };
    service = new MeetingMessageService(meetingService as unknown as MeetingService, {} as NatsService);
  });

  describe('sendMeetingMessage', () => {
    it('refuses a caller who is not an organizer before reading the roster or sending', async () => {
      checkSingleAccessStrict.mockResolvedValue(false);

      await expect(service.sendMeetingMessage(req, 'meeting-1', message())).rejects.toMatchObject({ statusCode: 403 });
      expect(checkSingleAccessStrict).toHaveBeenCalledWith(req, { resource: 'v1_meeting', id: 'meeting-1', access: 'organizer' });
      expect(meetingService.getMeetingRegistrants).not.toHaveBeenCalled();
      expect(sendEmail).not.toHaveBeenCalled();
    });

    it('sends a test to the organizer only, with a [Test] subject', async () => {
      const result = await service.sendMeetingMessage(req, 'meeting-1', message({ test: true }));

      expect(meetingService.getMeetingRegistrants).not.toHaveBeenCalled();
      expect(sendEmail).toHaveBeenCalledTimes(1);
      expect(sendEmail.mock.calls[0][1]).toMatchObject({
        to: 'organizer@acme-motors.example',
        subject: '[Test] Agenda update',
        from_display_name: 'Org Anizer via LFX',
      });
      expect(result).toEqual({ total: 1, sent: 1, failed: 0, uncertain: 0, skipped: 0, filtered: 0, failed_recipients: [] });
    });

    it('cleans control characters out of the organizer name and caps it before it becomes the From name', async () => {
      getEffectiveName.mockReturnValue(`Org\r\nBcc: x@example.com ${'y'.repeat(100)}`);

      await service.sendMeetingMessage(req, 'meeting-1', message({ test: true }));

      const fromName: string = sendEmail.mock.calls[0][1].from_display_name;
      expect(fromName).not.toMatch(/[\r\n]/);
      expect(fromName.startsWith('Org Bcc: x@example.com y')).toBe(true);
      expect(fromName.length).toBe(64 + ' via LFX'.length);
    });

    it('sends once per distinct address, skips guests without one, and renders the meeting card and reply line', async () => {
      meetingService.getMeetingRegistrants.mockResolvedValue([
        registrant('a', { rsvp: rsvp('accepted') }),
        registrant('dup', { email: 'A@acme-motors.example' }),
        registrant('nomail', { email: '' }),
        registrant('b', { rsvp: rsvp('declined') }),
      ]);

      const result = await service.sendMeetingMessage(req, 'meeting-1', message());

      // Recipient selection acts on the answers, so it needs the complete roster and a readable reset history.
      expect(meetingService.getMeetingRegistrants).toHaveBeenCalledWith(req, 'meeting-1', true, undefined, true, undefined, undefined, false, true);
      expect(sendEmail.mock.calls.map((call) => call[1].to)).toEqual(['a@acme-motors.example', 'b@acme-motors.example']);
      const email = sendEmail.mock.calls[0][1];
      expect(email.html).toContain('<p>Hello <strong>all</strong></p>');
      expect(email.html).toContain('Steering &lt;Committee&gt;');
      expect(email.html).toContain('https://app.example/meetings/meeting-1');
      expect(email.html).toContain('(America/New_York)');
      expect(email.html).toContain('UTC');
      expect(email.html).toContain('mailto:organizer@acme-motors.example');
      expect(email.text).toContain('Sent by LFX on behalf of Org Anizer. Reply to organizer@acme-motors.example.');
      expect(result).toEqual({ total: 3, sent: 2, failed: 0, uncertain: 0, skipped: 1, filtered: 0, failed_recipients: [] });
    });

    it('filters by response for the occurrence and links the join button to that date', async () => {
      meetingService.getMeetingRegistrants.mockResolvedValue([registrant('a', { rsvp: rsvp('accepted') }), registrant('p')]);

      await service.sendMeetingMessage(
        req,
        'meeting-1',
        message({ occurrence_id: OCCURRENCE, audience: { all: false, responses: ['pending'], committee_uids: [], registrant_uids: [] } })
      );

      expect(sendEmail.mock.calls.map((call) => call[1].to)).toEqual(['p@acme-motors.example']);
      expect(sendEmail.mock.calls[0][1].html).toContain(`occurrence=${Date.parse('2030-01-01T00:00:00Z')}`);
    });

    it('matches committee guests whose rows carry the v1 SFID against the v2 UID the audience names', async () => {
      resolveCommitteeV2UidMappings.mockResolvedValue({ resolved: new Map([['committee-v2', 'sfid-1']]), confirmedUnresolved: new Set() });
      meetingService.getMeetingRegistrants.mockResolvedValue([registrant('c', { committee_uid: 'sfid-1' }), registrant('d')]);

      await service.sendMeetingMessage(
        req,
        'meeting-1',
        message({ audience: { all: false, responses: [], committee_uids: ['committee-v2'], registrant_uids: [] } })
      );

      expect(sendEmail.mock.calls.map((call) => call[1].to)).toEqual(['c@acme-motors.example']);
    });

    it('sends nothing when a selected committee lookup did not answer', async () => {
      resolveCommitteeV2UidMappings.mockResolvedValue({ resolved: new Map([['committee-v2', 'sfid-1']]), confirmedUnresolved: new Set() });
      meetingService.getMeetingRegistrants.mockResolvedValue([registrant('c', { committee_uid: 'sfid-1' })]);

      await expect(
        service.sendMeetingMessage(
          req,
          'meeting-1',
          message({ audience: { all: false, responses: [], committee_uids: ['committee-v2', 'committee-slow'], registrant_uids: [] } })
        )
      ).rejects.toMatchObject({ statusCode: 503 });
      expect(sendEmail).not.toHaveBeenCalled();
    });

    it('reads a response like the guest list: accepted calendar invite without an RSVP, and query-index occurrence scope', async () => {
      meetingService.getMeetingById.mockResolvedValue({ ...MEETING, is_invite_responses_enabled: true });
      meetingService.getMeetingRegistrants.mockResolvedValue([
        registrant('a', { rsvp: null, invite_accepted: true }),
        registrant('other-date', { rsvp: null, invite_accepted: true, occurrence: '1894060800' } as Partial<MeetingRegistrant>),
        registrant('p', { rsvp: null, invite_accepted: null }),
      ]);

      await service.sendMeetingMessage(
        req,
        'meeting-1',
        message({ occurrence_id: OCCURRENCE, audience: { all: false, responses: ['accepted'], committee_uids: [], registrant_uids: [] } })
      );

      expect(sendEmail.mock.calls.map((call) => call[1].to)).toEqual(['a@acme-motors.example']);
    });

    it('counts confirmed failures and uncertain outcomes without stopping the rest', async () => {
      meetingService.getMeetingRegistrants.mockResolvedValue([registrant('a'), registrant('b'), registrant('c')]);
      sendEmail
        .mockRejectedValueOnce(new MicroserviceError('rejected', 502, 'EMAIL_SEND_FAILED', {}))
        .mockRejectedValueOnce(new MicroserviceError('lost', 502, 'EMAIL_SEND_FAILED', { transportFailure: true }))
        .mockResolvedValueOnce({ email_id: 'ok' });

      const result = await service.sendMeetingMessage(req, 'meeting-1', message());

      expect(result).toEqual({
        total: 3,
        sent: 1,
        failed: 1,
        uncertain: 1,
        skipped: 0,
        filtered: 0,
        failed_recipients: [{ registrant_uid: 'a', name: 'A Example' }],
      });
    });

    it('names a failed address once, even when the guest is invited directly and through a committee', async () => {
      meetingService.getMeetingRegistrants.mockResolvedValue([
        registrant('c1', { email: 'a@acme-motors.example', type: 'committee', committee_uid: 'tsc', first_name: 'Committee' }),
        registrant('a'),
        registrant('b'),
      ]);
      sendEmail.mockRejectedValueOnce(new MicroserviceError('rejected', 502, 'EMAIL_SEND_FAILED', {})).mockResolvedValue({ email_id: 'ok' });

      const result = await service.sendMeetingMessage(req, 'meeting-1', message());

      expect(result.failed).toBe(1);
      expect(result.failed_recipients).toEqual([{ registrant_uid: 'a', name: 'A Example' }]);
    });

    it('counts an email the service accepted without sending as filtered, not failed', async () => {
      meetingService.getMeetingRegistrants.mockResolvedValue([registrant('a'), registrant('b')]);
      sendEmail.mockResolvedValue({});

      const result = await service.sendMeetingMessage(req, 'meeting-1', message());

      expect(result).toEqual({ total: 2, sent: 0, failed: 0, uncertain: 0, skipped: 0, filtered: 2, failed_recipients: [] });
    });

    it('throws MEETING_MESSAGE_SEND_FAILED with the counts when every attempt was confirmed failed', async () => {
      meetingService.getMeetingRegistrants.mockResolvedValue([registrant('a')]);
      sendEmail.mockRejectedValue(new MicroserviceError('rejected', 502, 'EMAIL_SEND_FAILED', {}));

      await expect(service.sendMeetingMessage(req, 'meeting-1', message())).rejects.toMatchObject({
        statusCode: 502,
        code: MEETING_MESSAGE_SEND_FAILED,
      });
    });

    it('refuses a cancelled occurrence with a 409', async () => {
      await expect(service.sendMeetingMessage(req, 'meeting-1', message({ occurrence_id: '1894060800' }))).rejects.toMatchObject({
        statusCode: 409,
        code: MEETING_MESSAGE_OCCURRENCE_CANCELLED,
      });
      expect(sendEmail).not.toHaveBeenCalled();
    });

    it('refuses an audience that matches nobody with a 400', async () => {
      meetingService.getMeetingRegistrants.mockResolvedValue([registrant('a')]);

      await expect(
        service.sendMeetingMessage(req, 'meeting-1', message({ audience: { all: false, responses: [], committee_uids: [], registrant_uids: ['missing'] } }))
      ).rejects.toMatchObject({ statusCode: 400 });
    });

    it('wraps an unexpected pre-send failure as MEETING_MESSAGE_PRECHECK_FAILED', async () => {
      meetingService.getMeetingById.mockRejectedValue(new Error('boom'));

      await expect(service.sendMeetingMessage(req, 'meeting-1', message())).rejects.toMatchObject({ code: MEETING_MESSAGE_PRECHECK_FAILED });
      expect(sendEmail).not.toHaveBeenCalled();
    });
  });

  describe('resendMeetingInvites', () => {
    const audience = { all: true, responses: [], committee_uids: [], registrant_uids: [] };

    it('refuses a caller who is not an organizer', async () => {
      checkSingleAccessStrict.mockResolvedValue(false);

      await expect(service.resendMeetingInvites(req, 'meeting-1', { audience })).rejects.toMatchObject({ statusCode: 403 });
      expect(meetingService.resendMeetingInvitation).not.toHaveBeenCalled();
    });

    it('resends nothing and reads as safe to retry when a selected committee lookup did not answer', async () => {
      resolveCommitteeV2UidMappings.mockResolvedValue({ resolved: new Map([['committee-v2', 'sfid-1']]), confirmedUnresolved: new Set() });
      meetingService.getMeetingRegistrants.mockResolvedValue([registrant('c', { committee_uid: 'sfid-1' })]);

      await expect(
        service.resendMeetingInvites(req, 'meeting-1', {
          audience: { all: false, responses: [], committee_uids: ['committee-v2', 'committee-slow'], registrant_uids: [] },
        })
      ).rejects.toMatchObject({ statusCode: 503, code: MEETING_MESSAGE_PRECHECK_FAILED });
      expect(meetingService.resendMeetingInvitation).not.toHaveBeenCalled();
    });

    it('resends once per address, prefers the occurrence row, and counts failures', async () => {
      meetingService.getMeetingRegistrants.mockResolvedValue([
        registrant('series', { email: 'same@acme-motors.example' }),
        registrant('scoped', { email: 'same@acme-motors.example', occurrence_id: OCCURRENCE }),
        registrant('b'),
        registrant('nomail', { email: '' }),
      ]);
      meetingService.resendMeetingInvitation.mockImplementation(async (_req: Request, _uid: string, registrantUid: string) => {
        if (registrantUid === 'b') throw new MicroserviceError('Not found', 404, 'NOT_FOUND', { operation: 'resend', service: 'itx' });
      });

      const result = await service.resendMeetingInvites(req, 'meeting-1', { occurrence_id: OCCURRENCE, audience });

      expect(meetingService.resendMeetingInvitation.mock.calls.map((call) => call[2])).toEqual(['scoped', 'b']);
      expect(result).toEqual({ total: 2, sent: 1, failed: 1, uncertain: 0, failed_recipients: [{ registrant_uid: 'b', name: 'B Example' }] });
    });

    it('counts a timeout, lost response or server error as uncertain, never as a confirmed failure', async () => {
      meetingService.getMeetingRegistrants.mockResolvedValue([registrant('a'), registrant('b'), registrant('c')]);
      meetingService.resendMeetingInvitation.mockImplementation(async (_req: Request, _uid: string, registrantUid: string) => {
        if (registrantUid === 'a') throw new MicroserviceError('Timed out', 504, 'TIMEOUT', { operation: 'resend', service: 'itx', transportFailure: true });
        if (registrantUid === 'b') throw new Error('socket hang up');
      });

      const result = await service.resendMeetingInvites(req, 'meeting-1', { audience });

      expect(result).toEqual({ total: 3, sent: 1, failed: 0, uncertain: 2, failed_recipients: [] });
    });

    it('answers with the uncertain counts instead of "try again" when no resend was confirmed', async () => {
      meetingService.getMeetingRegistrants.mockResolvedValue([registrant('a')]);
      meetingService.resendMeetingInvitation.mockRejectedValue(new Error('upstream'));

      await expect(service.resendMeetingInvites(req, 'meeting-1', { audience })).resolves.toMatchObject({ sent: 0, uncertain: 1 });
    });

    it('throws MEETING_INVITE_RESEND_FAILED only when every resend was confirmed refused', async () => {
      meetingService.getMeetingRegistrants.mockResolvedValue([registrant('a')]);
      meetingService.resendMeetingInvitation.mockRejectedValue(
        new MicroserviceError('Bad request', 400, 'BAD_REQUEST', { operation: 'resend', service: 'itx' })
      );

      await expect(service.resendMeetingInvites(req, 'meeting-1', { audience })).rejects.toMatchObject({ statusCode: 502, code: MEETING_INVITE_RESEND_FAILED });
    });

    it('refuses a cancelled occurrence with a 409 before resending', async () => {
      await expect(service.resendMeetingInvites(req, 'meeting-1', { occurrence_id: '1894060800', audience })).rejects.toMatchObject({
        statusCode: 409,
        code: MEETING_MESSAGE_OCCURRENCE_CANCELLED,
      });
      expect(meetingService.resendMeetingInvitation).not.toHaveBeenCalled();
    });
  });
});
