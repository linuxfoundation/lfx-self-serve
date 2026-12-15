// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

// The shared utils barrel reaches Angular's partially-compiled packages, which need the JIT compiler under vitest.
import '@angular/compiler';

import { MENTORSHIP_MENTEE_CONTACT_MENTORS_MAX, MENTORSHIP_MENTEE_CONTACT_MESSAGE_MAX } from '@lfx-one/shared/constants';
import { describe, expect, it } from 'vitest';

import { ServiceValidationError } from '../errors';
import { mapMentorshipMenteeContacts, parseMentorshipMenteeContactMessage, toUpstreamMentorshipMenteeContactMessage } from './mentorship-mentee-contact.helper';

const OPERATION = 'send_mentorship_mentee_contact_message';
const MENTOR_1 = '11111111-1111-4111-8111-111111111111';
const MENTOR_2 = '22222222-2222-4222-8222-222222222222';

const uuid = (n: number): string => `${n.toString(16).padStart(8, '0')}-1111-4111-8111-111111111111`;

describe('mapMentorshipMenteeContacts', () => {
  it('maps mentors and the Program Admin flag', () => {
    expect(mapMentorshipMenteeContacts({ mentors: [{ member_id: MENTOR_1, name: 'Ada Lovelace' }], has_program_admin: true })).toEqual({
      mentors: [{ memberId: MENTOR_1, name: 'Ada Lovelace' }],
      hasProgramAdmin: true,
    });
  });

  it('reads a null mentor list as none', () => {
    expect(mapMentorshipMenteeContacts({ mentors: null, has_program_admin: false })).toEqual({ mentors: [], hasProgramAdmin: false });
  });
});

describe('parseMentorshipMenteeContactMessage', () => {
  it('trims the message and the mentor IDs and drops repeats', () => {
    expect(
      parseMentorshipMenteeContactMessage({ mentorMemberIds: [` ${MENTOR_1} `, MENTOR_2, MENTOR_1], programAdmin: true, message: '  Hello\n' }, OPERATION)
    ).toEqual({
      mentorMemberIds: [MENTOR_1, MENTOR_2],
      programAdmin: true,
      message: 'Hello',
    });
  });

  it('accepts the Program Admin alone, with no mentor list', () => {
    expect(parseMentorshipMenteeContactMessage({ programAdmin: true, message: 'Hello' }, OPERATION)).toEqual({
      mentorMemberIds: [],
      programAdmin: true,
      message: 'Hello',
    });
  });

  it('accepts mentors alone, with no Program Admin flag', () => {
    expect(parseMentorshipMenteeContactMessage({ mentorMemberIds: [MENTOR_1], message: 'Hello' }, OPERATION)).toEqual({
      mentorMemberIds: [MENTOR_1],
      programAdmin: false,
      message: 'Hello',
    });
  });

  it('counts an emoji as one character, as upstream counts runes', () => {
    const message = '😀'.repeat(MENTORSHIP_MENTEE_CONTACT_MESSAGE_MAX);
    expect(parseMentorshipMenteeContactMessage({ programAdmin: true, message }, OPERATION).message).toBe(message);
  });

  it('accepts a message of exactly the maximum length', () => {
    const message = 'x'.repeat(MENTORSHIP_MENTEE_CONTACT_MESSAGE_MAX);
    expect(parseMentorshipMenteeContactMessage({ programAdmin: true, message }, OPERATION).message).toBe(message);
  });

  it.each([
    ['no body', undefined, 'mentorMemberIds'],
    ['mentor IDs not an array', { mentorMemberIds: MENTOR_1, message: 'Hi' }, 'mentorMemberIds'],
    ['a mentor ID that is not a UUID', { mentorMemberIds: ['member-1'], message: 'Hi' }, 'mentorMemberIds'],
    [
      'too many mentors',
      { mentorMemberIds: Array.from({ length: MENTORSHIP_MENTEE_CONTACT_MENTORS_MAX + 1 }, (_, i) => uuid(i)), message: 'Hi' },
      'mentorMemberIds',
    ],
    ['a non-boolean Program Admin flag', { programAdmin: 'yes', message: 'Hi' }, 'programAdmin'],
    ['no recipient', { mentorMemberIds: [], programAdmin: false, message: 'Hi' }, 'mentorMemberIds'],
    ['no message', { programAdmin: true }, 'message'],
    ['a blank message', { programAdmin: true, message: ' \n ' }, 'message'],
    ['a message past the limit', { programAdmin: true, message: 'x'.repeat(MENTORSHIP_MENTEE_CONTACT_MESSAGE_MAX + 1) }, 'message'],
  ])('refuses %s', (_label, body, field) => {
    let error: unknown;
    try {
      parseMentorshipMenteeContactMessage(body, OPERATION);
    } catch (err) {
      error = err;
    }
    expect(error).toBeInstanceOf(ServiceValidationError);
    expect(JSON.stringify(error)).toContain(field);
  });
});

describe('toUpstreamMentorshipMenteeContactMessage', () => {
  it('maps the body to snake_case', () => {
    expect(toUpstreamMentorshipMenteeContactMessage({ mentorMemberIds: [MENTOR_1], programAdmin: false, message: 'Hi' })).toEqual({
      mentor_member_ids: [MENTOR_1],
      program_admin: false,
      message: 'Hi',
    });
  });
});
