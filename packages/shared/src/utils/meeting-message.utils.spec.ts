// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { describe, expect, it } from 'vitest';

import type { MeetingRegistrant, MeetingRsvp, RsvpResponse, RsvpScope } from '../interfaces/meeting.interface';
import type { MeetingMessageAudience } from '../interfaces/meeting-message.interface';
import {
  cleanMeetingMessageHeaderText,
  countMeetingMessageRecipients,
  getMeetingMessageRecipientName,
  getMeetingMessageResponse,
  groupMeetingMessageRecipientsByEmail,
  isMeetingMessageAudienceEmpty,
  sanitizeMeetingMessageHtml,
  selectMeetingMessageRecipients,
} from './meeting-message.utils';

const OCCURRENCE = '1893456000';
const OTHER_OCCURRENCE = '1894060800';

function rsvp(response: RsvpResponse, scope: RsvpScope = 'all', occurrenceId = ''): MeetingRsvp {
  return {
    id: `rsvp-${response}-${scope}-${occurrenceId}`,
    meeting_id: 'm-1',
    registrant_id: 'r',
    username: 'u',
    email: 'x@example.com',
    response_type: response,
    scope,
    occurrence_id: occurrenceId,
    created_at: '2026-01-01T00:00:00Z',
  };
}

function registrant(uid: string, overrides: Partial<MeetingRegistrant> = {}): MeetingRegistrant {
  return {
    uid,
    meeting_id: 'm-1',
    email: `${uid}@example.com`,
    first_name: `First ${uid}`,
    last_name: 'Last',
    host: false,
    job_title: null,
    org_name: null,
    occurrence_id: null,
    org_is_member: false,
    org_is_project_member: false,
    avatar_url: null,
    username: null,
    linkedin_profile: null,
    created_at: '2026-01-01T00:00:00Z',
    updated_at: '2026-01-01T00:00:00Z',
    type: 'direct',
    invite_accepted: null,
    attended: null,
    rsvp: null,
    ...overrides,
  };
}

function audience(overrides: Partial<MeetingMessageAudience> = {}): MeetingMessageAudience {
  return { all: false, responses: [], committee_uids: [], registrant_uids: [], ...overrides };
}

const ROSTER: MeetingRegistrant[] = [
  registrant('a', { rsvp: rsvp('accepted') }),
  registrant('b', { rsvp: rsvp('declined') }),
  registrant('c', { rsvp: rsvp('maybe'), committee_uid: 'committee-1', type: 'committee' }),
  registrant('d'),
  registrant('e', { committee_uid: 'committee-2', type: 'committee' }),
];

const uids = (rows: MeetingRegistrant[]): string[] => rows.map((row) => row.uid);

describe('isMeetingMessageAudienceEmpty', () => {
  it('is empty with nothing selected or no audience', () => {
    expect(isMeetingMessageAudienceEmpty(audience())).toBe(true);
    expect(isMeetingMessageAudienceEmpty(undefined)).toBe(true);
  });

  it('is not empty with all or any list set', () => {
    expect(isMeetingMessageAudienceEmpty(audience({ all: true }))).toBe(false);
    expect(isMeetingMessageAudienceEmpty(audience({ responses: ['pending'] }))).toBe(false);
    expect(isMeetingMessageAudienceEmpty(audience({ committee_uids: ['c'] }))).toBe(false);
    expect(isMeetingMessageAudienceEmpty(audience({ registrant_uids: ['a'] }))).toBe(false);
  });
});

describe('getMeetingMessageResponse', () => {
  it('reads the attached RSVP and treats no RSVP as pending', () => {
    expect(getMeetingMessageResponse(ROSTER[0])).toBe('accepted');
    expect(getMeetingMessageResponse(ROSTER[3])).toBe('pending');
  });

  it('ignores an RSVP for a different occurrence', () => {
    const row = registrant('x', { rsvp: rsvp('declined', 'single', OTHER_OCCURRENCE) });
    expect(getMeetingMessageResponse(row, OCCURRENCE)).toBe('pending');
    expect(getMeetingMessageResponse(row, OTHER_OCCURRENCE)).toBe('declined');
  });

  it('falls back to the calendar invite state like the guest list, unless the meeting does not collect responses', () => {
    const accepted = registrant('x', { rsvp: null, invite_accepted: true });
    expect(getMeetingMessageResponse(accepted, null, { inviteResponsesEnabled: true })).toBe('accepted');
    expect(getMeetingMessageResponse(registrant('y', { rsvp: null, invite_accepted: false }), null, { inviteResponsesEnabled: true })).toBe('declined');
    expect(getMeetingMessageResponse(accepted, null, { inviteResponsesEnabled: false })).toBe('pending');
  });
});

describe('selectMeetingMessageRecipients', () => {
  it('selects nobody for an empty audience', () => {
    expect(selectMeetingMessageRecipients(ROSTER, audience())).toEqual([]);
  });

  it('selects every guest for all and ignores the other lists', () => {
    expect(uids(selectMeetingMessageRecipients(ROSTER, audience({ all: true, responses: ['accepted'] })))).toEqual(['a', 'b', 'c', 'd', 'e']);
  });

  it('filters by response, with no RSVP as pending', () => {
    expect(uids(selectMeetingMessageRecipients(ROSTER, audience({ responses: ['pending'] })))).toEqual(['d', 'e']);
    expect(uids(selectMeetingMessageRecipients(ROSTER, audience({ responses: ['accepted', 'maybe'] })))).toEqual(['a', 'c']);
  });

  it('takes the union of responses, committees and selected guests without duplicates', () => {
    const selected = selectMeetingMessageRecipients(
      ROSTER,
      audience({ responses: ['declined'], committee_uids: ['committee-1'], registrant_uids: ['b', 'e'] })
    );
    expect(uids(selected)).toEqual(['b', 'c', 'e']);
  });

  it('dedupes repeated registrant rows', () => {
    expect(uids(selectMeetingMessageRecipients([...ROSTER, ROSTER[0]], audience({ all: true })))).toEqual(['a', 'b', 'c', 'd', 'e']);
  });

  it('keeps series-wide guests and guests of the occurrence only', () => {
    const roster = [registrant('series'), registrant('this', { occurrence_id: OCCURRENCE }), registrant('other', { occurrence_id: OTHER_OCCURRENCE })];
    expect(uids(selectMeetingMessageRecipients(roster, audience({ all: true }), OCCURRENCE))).toEqual(['series', 'this']);
    expect(uids(selectMeetingMessageRecipients(roster, audience({ registrant_uids: ['other'] }), OCCURRENCE))).toEqual([]);
    expect(uids(selectMeetingMessageRecipients(roster, audience({ all: true })))).toEqual(['series', 'this', 'other']);
  });

  it("reads the query index's occurrence scope as well as occurrence_id", () => {
    const roster = [registrant('series'), registrant('other', { occurrence: OTHER_OCCURRENCE } as Partial<MeetingRegistrant>)];
    expect(uids(selectMeetingMessageRecipients(roster, audience({ all: true }), OCCURRENCE))).toEqual(['series']);
  });
});

describe('groupMeetingMessageRecipientsByEmail and countMeetingMessageRecipients', () => {
  const roster = [
    registrant('direct', { email: 'Same@Example.com' }),
    registrant('committee', { email: ' same@example.com ', occurrence_id: OCCURRENCE }),
    registrant('nomail', { email: '' }),
    registrant('other'),
  ];

  it('groups by normalized email, prefers the occurrence row and lists guests without email', () => {
    const { byEmail, missingEmail } = groupMeetingMessageRecipientsByEmail(roster, OCCURRENCE);
    expect([...byEmail.keys()]).toEqual(['same@example.com', 'other@example.com']);
    expect(uids(byEmail.get('same@example.com') ?? [])).toEqual(['committee', 'direct']);
    expect(uids(missingEmail)).toEqual(['nomail']);
  });

  it('counts distinct deliverable addresses', () => {
    expect(countMeetingMessageRecipients(roster, audience({ all: true }), OCCURRENCE)).toBe(2);
    expect(countMeetingMessageRecipients(roster, audience({ registrant_uids: ['nomail'] }))).toBe(0);
  });
});

describe('getMeetingMessageRecipientName', () => {
  it('falls back from the name to the email to Guest', () => {
    expect(getMeetingMessageRecipientName({ first_name: 'Ada', last_name: 'Lovelace', email: 'a@example.com' })).toBe('Ada Lovelace');
    expect(getMeetingMessageRecipientName({ first_name: '', last_name: '', email: 'a@example.com' })).toBe('a@example.com');
    expect(getMeetingMessageRecipientName({ first_name: '', last_name: '', email: '' })).toBe('Guest');
  });
});

describe('sanitizeMeetingMessageHtml', () => {
  it('keeps the editor formatting and links', () => {
    expect(sanitizeMeetingMessageHtml('<p><strong>Hi</strong> <em>all</em></p><ul><li>One</li></ul>')).toBe(
      '<p><strong>Hi</strong> <em>all</em></p><ul><li>One</li></ul>'
    );
    expect(sanitizeMeetingMessageHtml('<a href="https://example.com/x" onclick="x()">link</a>')).toBe(
      '<a href="https://example.com/x" target="_blank" rel="noopener noreferrer">link</a>'
    );
  });

  it('drops scripts, styles, images, attributes and unsafe links', () => {
    expect(sanitizeMeetingMessageHtml('<p style="color:red" class="x">Hi<script>alert(1)</script></p>')).toBe('<p>Hi</p>');
    expect(sanitizeMeetingMessageHtml('<img src="https://example.com/t.png"><h1>Title</h1>')).toBe('Title');
    expect(sanitizeMeetingMessageHtml('<a href="javascript:alert(1)">x</a>')).not.toContain('javascript');
    expect(sanitizeMeetingMessageHtml(null)).toBe('');
  });
});

describe('cleanMeetingMessageHeaderText', () => {
  it('replaces control characters and line separators with one space and trims', () => {
    expect(cleanMeetingMessageHeaderText('  Ada\r\n\tLovelace\u0085\u2029 ')).toBe('Ada Lovelace');
  });
});
