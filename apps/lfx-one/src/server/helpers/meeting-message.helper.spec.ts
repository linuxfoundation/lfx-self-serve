// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

// The shared utils barrel statically reaches @angular/forms; the JIT compiler shim lets it load in plain Node.
import '@angular/compiler';

import {
  MEETING_MESSAGE_AUDIENCE_MAX_COMMITTEES,
  MEETING_MESSAGE_AUDIENCE_MAX_REGISTRANTS,
  MEETING_MESSAGE_BODY_MAX_LENGTH,
  MEETING_MESSAGE_SUBJECT_MAX_LENGTH,
} from '@lfx-one/shared/constants';
import { describe, expect, it } from 'vitest';

import { parseResendMeetingInvitesRequest, parseSendMeetingMessageRequest } from './meeting-message.helper';

const CONTEXT = { operation: 'send_meeting_message' };
const AUDIENCE = { all: false, responses: ['pending'], committee_uids: [], registrant_uids: [] };

function body(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return { subject: '  Agenda  ', body_html: '<p>Hi</p>', include_meeting_details: true, audience: AUDIENCE, ...overrides };
}

describe('parseSendMeetingMessageRequest', () => {
  it('trims the subject and keeps the parsed fields', () => {
    expect(parseSendMeetingMessageRequest(body({ occurrence_id: '1893456000' }), CONTEXT)).toEqual({
      occurrence_id: '1893456000',
      audience: { all: false, responses: ['pending'], committee_uids: [], registrant_uids: [] },
      subject: 'Agenda',
      body_html: '<p>Hi</p>',
      include_meeting_details: true,
      test: false,
    });
  });

  it.each([
    ['an empty subject', body({ subject: '   ' })],
    ['a long subject', body({ subject: 'x'.repeat(MEETING_MESSAGE_SUBJECT_MAX_LENGTH + 1) })],
    ['an empty body', body({ body_html: '<p> </p>' })],
    ['a body of only disallowed markup', body({ body_html: '<img src="https://example.com/x.png">' })],
    ['a long body', body({ body_html: `<p>${'x'.repeat(MEETING_MESSAGE_BODY_MAX_LENGTH)}</p>` })],
    ['an empty audience', body({ audience: { all: false, responses: [], committee_uids: [], registrant_uids: [] } })],
    ['a missing audience', body({ audience: undefined })],
    ['an unknown response', body({ audience: { ...AUDIENCE, responses: ['yes'] } })],
    ['a non-numeric occurrence', body({ occurrence_id: 'abc' })],
    [
      'too many committees',
      body({ audience: { ...AUDIENCE, committee_uids: Array.from({ length: MEETING_MESSAGE_AUDIENCE_MAX_COMMITTEES + 1 }, (_, i) => `c-${i}`) } }),
    ],
    [
      'too many registrants',
      body({ audience: { ...AUDIENCE, registrant_uids: Array.from({ length: MEETING_MESSAGE_AUDIENCE_MAX_REGISTRANTS + 1 }, (_, i) => `r-${i}`) } }),
    ],
  ])('refuses %s with a 400', (_label, payload) => {
    expect(() => parseSendMeetingMessageRequest(payload, CONTEXT)).toThrow(expect.objectContaining({ statusCode: 400 }));
  });

  it('turns control characters and line separators in the subject into single spaces', () => {
    expect(parseSendMeetingMessageRequest(body({ subject: 'Agenda\r\nBcc: x@example.com\u0000\u2028end' }), CONTEXT).subject).toBe(
      'Agenda Bcc: x@example.com end'
    );
  });

  it('does not need an audience for a test send', () => {
    expect(parseSendMeetingMessageRequest(body({ audience: undefined, test: true }), CONTEXT).test).toBe(true);
  });
});

describe('parseResendMeetingInvitesRequest', () => {
  it('requires a non-empty audience', () => {
    expect(parseResendMeetingInvitesRequest({ audience: { all: true } }, CONTEXT).audience.all).toBe(true);
    expect(() => parseResendMeetingInvitesRequest({}, CONTEXT)).toThrow(expect.objectContaining({ statusCode: 400 }));
  });
});
