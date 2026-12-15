// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { MENTORSHIP_MENTEE_CONTACT_MENTORS_MAX, MENTORSHIP_MENTEE_CONTACT_MESSAGE_MAX } from '@lfx-one/shared/constants';
import {
  MentorshipMenteeContactMessageRequest,
  MentorshipMenteeContacts,
  MentorshipUpstreamApplicationContactMessage,
  MentorshipUpstreamApplicationContacts,
} from '@lfx-one/shared/interfaces';
import { isUuid } from '@lfx-one/shared/utils';

import { ServiceValidationError } from '../errors';
import { parseTrimmedString } from './mentorship-params.helper';

const OPERATION = 'send_mentorship_mentee_contact_message';

/** Maps upstream's contact list to the BFF shape. A null mentor list reads as none. */
export function mapMentorshipMenteeContacts(upstream: MentorshipUpstreamApplicationContacts): MentorshipMenteeContacts {
  return {
    mentors: (upstream.mentors ?? []).map((mentor) => ({ memberId: mentor.member_id, name: mentor.name })),
    hasProgramAdmin: upstream.has_program_admin === true,
  };
}

/**
 * Reads the contact message body: distinct mentor member UUIDs (at most `MENTORSHIP_MENTEE_CONTACT_MENTORS_MAX`), a
 * boolean Program Admin flag, at least one recipient, and a trimmed message of 1 to `MENTORSHIP_MENTEE_CONTACT_MESSAGE_MAX`
 * characters. Anything else is a 400 naming the field. Upstream checks again that every mentor is an approved mentor
 * of the program.
 */
export function parseMentorshipMenteeContactMessage(body: unknown): MentorshipMenteeContactMessageRequest {
  const raw = (body && typeof body === 'object' ? body : {}) as Record<string, unknown>;

  const rawIds = raw['mentorMemberIds'] ?? [];
  if (!Array.isArray(rawIds)) {
    throw ServiceValidationError.forField('mentorMemberIds', 'mentorMemberIds must be an array of mentor member UUIDs', { operation: OPERATION });
  }
  const mentorMemberIds: string[] = [];
  for (const value of rawIds) {
    const id = parseTrimmedString(value);
    if (!id || !isUuid(id)) {
      throw ServiceValidationError.forField('mentorMemberIds', 'mentorMemberIds must be an array of mentor member UUIDs', { operation: OPERATION });
    }
    if (!mentorMemberIds.includes(id)) {
      mentorMemberIds.push(id);
    }
  }
  if (mentorMemberIds.length > MENTORSHIP_MENTEE_CONTACT_MENTORS_MAX) {
    throw ServiceValidationError.forField('mentorMemberIds', `at most ${MENTORSHIP_MENTEE_CONTACT_MENTORS_MAX} mentors may be contacted`, {
      operation: OPERATION,
    });
  }

  const rawProgramAdmin = raw['programAdmin'] ?? false;
  if (typeof rawProgramAdmin !== 'boolean') {
    throw ServiceValidationError.forField('programAdmin', 'programAdmin must be true or false', { operation: OPERATION });
  }
  if (mentorMemberIds.length === 0 && !rawProgramAdmin) {
    throw ServiceValidationError.forField('mentorMemberIds', 'choose at least one mentor or the Program Admin', { operation: OPERATION });
  }

  const message = parseTrimmedString(raw['message']);
  if (!message) {
    throw ServiceValidationError.forField('message', 'message is required', { operation: OPERATION });
  }
  if (message.length > MENTORSHIP_MENTEE_CONTACT_MESSAGE_MAX) {
    throw ServiceValidationError.forField('message', `message must be at most ${MENTORSHIP_MENTEE_CONTACT_MESSAGE_MAX} characters`, { operation: OPERATION });
  }

  return { mentorMemberIds, programAdmin: rawProgramAdmin, message };
}

/** Maps the BFF body to upstream's snake_case body. */
export function toUpstreamMentorshipMenteeContactMessage(request: MentorshipMenteeContactMessageRequest): MentorshipUpstreamApplicationContactMessage {
  return { mentor_member_ids: request.mentorMemberIds, program_admin: request.programAdmin, message: request.message };
}
