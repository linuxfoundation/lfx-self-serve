// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import {
  MEETING_MESSAGE_AUDIENCE_MAX_COMMITTEES,
  MEETING_MESSAGE_AUDIENCE_MAX_REGISTRANTS,
  MEETING_MESSAGE_BODY_MAX_LENGTH,
  MEETING_MESSAGE_RESPONSE_FILTERS,
  MEETING_MESSAGE_SUBJECT_MAX_LENGTH,
} from '@lfx-one/shared/constants';
import {
  MeetingMessageAudience,
  MeetingMessageResponseFilter,
  MeetingMessageValidationContext,
  ResendMeetingInvitesRequest,
  SendMeetingMessageRequest,
} from '@lfx-one/shared/interfaces';
import { cleanMeetingMessageHeaderText, hasVisibleHtmlText, isMeetingMessageAudienceEmpty, sanitizeMeetingMessageHtml } from '@lfx-one/shared/utils';

import { ServiceValidationError } from '../errors';

function invalid(field: string, message: string, context: MeetingMessageValidationContext): ServiceValidationError {
  return ServiceValidationError.forField(field, message, { operation: context.operation, service: 'meeting_controller', path: context.path });
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === 'object' && !Array.isArray(value);
}

function parseStringList(value: unknown, field: string, context: MeetingMessageValidationContext, maxCount: number): string[] {
  if (value === undefined || value === null) return [];
  if (!Array.isArray(value) || value.some((item) => typeof item !== 'string' || item.trim() === '')) {
    throw invalid(field, `${field} must be a list of IDs`, context);
  }
  const ids = [...new Set(value.map((item: string) => item.trim()))];
  if (ids.length > maxCount) {
    throw invalid(field, `${field} can list at most ${maxCount} IDs`, context);
  }
  return ids;
}

function parseOccurrenceId(value: unknown, context: MeetingMessageValidationContext): string | null {
  if (value === undefined || value === null || value === '') return null;
  if (typeof value !== 'string' || !/^\d+$/.test(value)) {
    throw invalid('occurrence_id', 'occurrence_id must be a numeric occurrence ID', context);
  }
  return value;
}

/**
 * Parses a message or resend audience; refuses an audience that selects nobody, so a client can
 * never send to "everyone" by leaving it out.
 */
export function parseMeetingMessageAudience(value: unknown, context: MeetingMessageValidationContext): MeetingMessageAudience {
  if (!isRecord(value)) {
    throw invalid('audience', 'audience is required', context);
  }
  if (value['all'] !== undefined && typeof value['all'] !== 'boolean') {
    throw invalid('audience.all', 'audience.all must be a boolean', context);
  }

  const responses = parseStringList(value['responses'], 'audience.responses', context, MEETING_MESSAGE_RESPONSE_FILTERS.length);
  if (responses.some((response) => !MEETING_MESSAGE_RESPONSE_FILTERS.includes(response as MeetingMessageResponseFilter))) {
    throw invalid('audience.responses', `audience.responses may only contain ${MEETING_MESSAGE_RESPONSE_FILTERS.join(', ')}`, context);
  }

  const audience: MeetingMessageAudience = {
    all: value['all'] === true,
    responses: responses as MeetingMessageResponseFilter[],
    committee_uids: parseStringList(value['committee_uids'], 'audience.committee_uids', context, MEETING_MESSAGE_AUDIENCE_MAX_COMMITTEES),
    registrant_uids: parseStringList(value['registrant_uids'], 'audience.registrant_uids', context, MEETING_MESSAGE_AUDIENCE_MAX_REGISTRANTS),
  };

  if (isMeetingMessageAudienceEmpty(audience)) {
    throw invalid('audience', 'Select at least one group of guests', context);
  }
  return audience;
}

/**
 * Validates the body of `POST /api/meetings/:uid/messages`: a trimmed, non-empty subject within
 * `MEETING_MESSAGE_SUBJECT_MAX_LENGTH`; a body within `MEETING_MESSAGE_BODY_MAX_LENGTH` that still has
 * visible text after sanitizing; and, unless it is a test send, a non-empty audience.
 */
export function parseSendMeetingMessageRequest(body: unknown, context: MeetingMessageValidationContext): SendMeetingMessageRequest {
  if (!isRecord(body)) {
    throw invalid('body', 'Request body is required', context);
  }

  const subject = typeof body['subject'] === 'string' ? cleanMeetingMessageHeaderText(body['subject']) : '';
  if (!subject) {
    throw invalid('subject', 'Subject is required', context);
  }
  if (subject.length > MEETING_MESSAGE_SUBJECT_MAX_LENGTH) {
    throw invalid('subject', `Subject must be ${MEETING_MESSAGE_SUBJECT_MAX_LENGTH} characters or fewer`, context);
  }

  const bodyHtml = typeof body['body_html'] === 'string' ? body['body_html'] : '';
  if (bodyHtml.length > MEETING_MESSAGE_BODY_MAX_LENGTH) {
    throw invalid('body_html', `Message must be ${MEETING_MESSAGE_BODY_MAX_LENGTH} characters or fewer`, context);
  }
  if (!hasVisibleHtmlText(sanitizeMeetingMessageHtml(bodyHtml))) {
    throw invalid('body_html', 'Message is required', context);
  }

  if (body['test'] !== undefined && typeof body['test'] !== 'boolean') {
    throw invalid('test', 'test must be a boolean', context);
  }
  const test = body['test'] === true;

  return {
    occurrence_id: parseOccurrenceId(body['occurrence_id'], context),
    // A test send goes only to the organizer, so its audience is neither required nor read.
    audience: test ? { all: false, responses: [], committee_uids: [], registrant_uids: [] } : parseMeetingMessageAudience(body['audience'], context),
    subject,
    body_html: bodyHtml,
    include_meeting_details: body['include_meeting_details'] === true,
    test,
  };
}

/** Validates the body of `POST /api/meetings/:uid/registrants/resend`. */
export function parseResendMeetingInvitesRequest(body: unknown, context: MeetingMessageValidationContext): ResendMeetingInvitesRequest {
  if (!isRecord(body)) {
    throw invalid('body', 'Request body is required', context);
  }
  return {
    occurrence_id: parseOccurrenceId(body['occurrence_id'], context),
    audience: parseMeetingMessageAudience(body['audience'], context),
  };
}
