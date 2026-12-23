// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import {
  MEETING_INVITE_RESEND_CONCURRENCY,
  MEETING_INVITE_RESEND_FAILED,
  MEETING_MESSAGE_OCCURRENCE_CANCELLED,
  MEETING_MESSAGE_PRECHECK_FAILED,
  MEETING_MESSAGE_PRECHECK_PASSTHROUGH_STATUSES,
  MEETING_MESSAGE_SEND_CONCURRENCY,
  MEETING_MESSAGE_SEND_FAILED,
  MEETING_MESSAGE_SENDER_NAME_MAX_LENGTH,
  MEETING_MESSAGE_TEST_SUBJECT_PREFIX,
} from '@lfx-one/shared/constants';
import {
  Meeting,
  MeetingMessageAudience,
  MeetingMessageEmailMeetingDetails,
  MeetingMessageFailedRecipient,
  MeetingRegistrant,
  RenderedEmail,
  ResendMeetingInvitesRequest,
  ResendMeetingInvitesResponse,
  SendMeetingMessageRequest,
  SendMeetingMessageResponse,
} from '@lfx-one/shared/interfaces';
import {
  cleanMeetingMessageHeaderText,
  getMeetingMessageRecipientName,
  getMeetingShareUrl,
  groupMeetingMessageRecipientsByEmail,
  isMeetingInviteResponsesEnabled,
  isMeetingOccurrenceCancelled,
  isSameOccurrenceId,
  occurrenceIdToMs,
  renderMeetingMessageEmail,
  sanitizeMeetingMessageHtml,
  selectMeetingMessageRecipients,
} from '@lfx-one/shared/utils';
import { Request } from 'express';

import { AuthorizationError, BaseApiError, ConflictError, MicroserviceError, ServiceValidationError } from '../errors';
import { resolveCommitteeV2UidMappings } from '../helpers/committee-v1-mapping.helper';
import { settleInBatches } from '../helpers/settle-in-batches.helper';
import { getEffectiveEmail, getEffectiveName, getEffectiveUsername } from '../utils/auth-helper';
import { AccessCheckService } from './access-check.service';
import { EmailService } from './email.service';
import { logger } from './logger.service';
import { MeetingService } from './meeting.service';
import { NatsService } from './nats.service';

/**
 * Organizer-to-guest messaging and bulk invite resend for a meeting (#6840).
 *
 * Authorization: both actions require the caller to be an organizer of the meeting
 * (`v1_meeting#organizer`, strict probe). The email goes out over NATS and the resend fans out
 * per-registrant ITX calls; neither path runs FGA for the BFF, so this check is the gate
 * (docs/architecture/backend/query-service-authorization.md). Recipients come from the
 * organizer-strict, complete roster and are resolved with the shared
 * `selectMeetingMessageRecipients`, so the client's live count and the send agree.
 */
export class MeetingMessageService {
  private readonly accessCheckService: AccessCheckService;
  private readonly emailService: EmailService;
  private readonly meetingService: MeetingService;
  private readonly natsService: NatsService;

  public constructor(meetingService?: MeetingService, natsService?: NatsService, accessCheckService?: AccessCheckService) {
    this.meetingService = meetingService ?? new MeetingService();
    this.natsService = natsService ?? new NatsService();
    this.emailService = new EmailService(this.natsService);
    this.accessCheckService = accessCheckService ?? new AccessCheckService();
  }

  /**
   * Sends an organizer's message to the selected guests, or with `test` one copy to the organizer.
   *
   * Rendered once and sent unchanged per distinct email address, in batches of
   * `MEETING_MESSAGE_SEND_CONCURRENCY`, with the outcome rules of `VoteService.sendVoteSummary`:
   * sent (the service returned an `email_id`), failed (confirmed not sent), uncertain (transport
   * failure, ambiguous SMTP outcome, or unexpected error), and skipped (guest without an address).
   * One failure never stops the rest. Only when every attempt was confirmed failed does it throw
   * (`MEETING_MESSAGE_SEND_FAILED`, counts in `details`). Validation, permission, not-found, conflict
   * and rate-limit errors keep their status; any other failure before the first email becomes
   * `MEETING_MESSAGE_PRECHECK_FAILED`, so a retry cannot duplicate a send.
   */
  public async sendMeetingMessage(req: Request, meetingUid: string, request: SendMeetingMessageRequest): Promise<SendMeetingMessageResponse> {
    const operation = 'send_meeting_message';
    let rendered: RenderedEmail;
    let recipientGroups: Map<string, MeetingRegistrant[]>;
    let missingEmail: MeetingRegistrant[];
    const occurrenceId = request.occurrence_id || undefined;
    // The name lands in the From display name, so it is header-cleaned and capped like the subject.
    const organizerName =
      cleanMeetingMessageHeaderText(getEffectiveName(req) || getEffectiveUsername(req) || '')
        .slice(0, MEETING_MESSAGE_SENDER_NAME_MAX_LENGTH)
        .trim() || 'A meeting organizer';
    const organizerEmail = getEffectiveEmail(req);

    try {
      await this.assertOrganizer(req, meetingUid, operation);

      if (request.test && !organizerEmail) {
        throw ServiceValidationError.forField('test', 'Your account has no verified email address to send a test to.', {
          operation,
          service: 'meeting_message_service',
        });
      }

      const meeting = await this.meetingService.getMeetingById(req, meetingUid, 'v1_meeting', { access: false });
      this.assertOccurrenceNotCancelled(meeting, occurrenceId, operation);

      if (request.test) {
        recipientGroups = new Map([[organizerEmail as string, []]]);
        missingEmail = [];
      } else {
        const selected = await this.resolveRecipients(req, meeting, meetingUid, request.audience, occurrenceId);
        if (selected.length === 0) {
          throw ServiceValidationError.forField('audience', 'No guests match the selected audience.', { operation, service: 'meeting_message_service' });
        }
        ({ byEmail: recipientGroups, missingEmail } = groupMeetingMessageRecipientsByEmail(selected, occurrenceId));
      }

      rendered = renderMeetingMessageEmail({
        subject: request.test ? `${MEETING_MESSAGE_TEST_SUBJECT_PREFIX}${request.subject}` : request.subject,
        body_html: sanitizeMeetingMessageHtml(request.body_html),
        organizer_name: organizerName,
        organizer_email: organizerEmail,
        meeting: request.include_meeting_details ? this.buildMeetingDetails(meeting, occurrenceId) : null,
      });
    } catch (error) {
      throw this.wrapPrecheckError(error, operation);
    }

    const emails = [...recipientGroups.keys()];
    let sent = 0;
    let failed = 0;
    let uncertain = 0;
    let filtered = 0;
    const failedRecipients: MeetingMessageFailedRecipient[] = [];

    const outcomes = await settleInBatches(emails, MEETING_MESSAGE_SEND_CONCURRENCY, (to) =>
      this.emailService.sendEmail(req, { to, ...rendered, from_display_name: `${organizerName} via LFX` })
    );

    outcomes.forEach((outcome, index) => {
      if (outcome.status === 'fulfilled' && outcome.value.email_id) {
        sent += 1;
        return;
      }
      // An `email_id`-less reply means accepted without sending (disabled, or recipient filtered): neither a send nor a failure.
      if (outcome.status === 'fulfilled') {
        filtered += 1;
        return;
      }

      // Only an explicit pre-send rejection proves failure; transport, ambiguous SMTP and unexpected errors stay uncertain.
      const isUncertain =
        outcome.status === 'rejected' &&
        !(outcome.reason instanceof MicroserviceError && outcome.reason.code === 'EMAIL_SEND_FAILED' && outcome.reason.transportFailure !== true);
      const group = recipientGroups.get(emails[index]) ?? [];

      if (isUncertain) {
        uncertain += 1;
      } else {
        failed += 1;
        if (request.test) {
          failedRecipients.push({ registrant_uid: '', name: organizerName });
        } else {
          // One name per failed address, so the names agree with `failed`: a guest invited directly and through a committee has
          // a row for each. The direct row is named first.
          const shown = group.find((registrant) => registrant.type !== 'committee') ?? group[0];
          if (shown) failedRecipients.push({ registrant_uid: shown.uid, name: getMeetingMessageRecipientName(shown) });
        }
      }

      // No names or addresses in logs.
      logger.warning(req, operation, 'Meeting message email was not confirmed sent to one recipient', {
        meeting_id: meetingUid,
        registrant_uid: group[0]?.uid,
        outcome: isUncertain ? 'uncertain' : 'failed',
        code: outcome.status === 'rejected' && outcome.reason instanceof MicroserviceError ? outcome.reason.code : undefined,
        err: outcome.reason,
      });
    });

    const result: SendMeetingMessageResponse = {
      total: emails.length + missingEmail.length,
      sent,
      failed,
      uncertain,
      skipped: missingEmail.length,
      filtered,
      failed_recipients: failedRecipients,
    };

    if (sent === 0 && uncertain === 0 && failed > 0) {
      throw new MicroserviceError('No messages were sent. Please try again.', 502, MEETING_MESSAGE_SEND_FAILED, {
        operation,
        service: 'meeting_message_service',
        details: { details: result },
      });
    }

    logger.info(req, operation, 'Sent meeting message', {
      meeting_id: meetingUid,
      occurrence_id: occurrenceId,
      test: !!request.test,
      total: result.total,
      sent: result.sent,
      failed: result.failed,
      uncertain: result.uncertain,
      skipped: result.skipped,
      filtered: result.filtered,
    });

    return result;
  }

  /**
   * Resends the meeting invitation to the selected guests through the existing per-registrant ITX
   * resend (`POST /itx/meetings/:id/registrants/:rid/resend`, the caller's own token), once per
   * distinct email address and in batches of `MEETING_INVITE_RESEND_CONCURRENCY`. Guests without an
   * address are left out. A cancelled occurrence is refused with a 409, as for messages. One failure
   * never stops the rest. A refusal the meeting service answered (a 4xx) is a confirmed failure; a
   * timeout, lost response or server error is uncertain, since the invitation may have gone out. Only
   * when every resend was confirmed failed does it throw `MEETING_INVITE_RESEND_FAILED` with the counts
   * in `details`, so a retry never repeats an invitation that may have been sent. A failure before the
   * first resend becomes `MEETING_MESSAGE_PRECHECK_FAILED`, as for messages, so it reads as safe to retry.
   */
  public async resendMeetingInvites(req: Request, meetingUid: string, request: ResendMeetingInvitesRequest): Promise<ResendMeetingInvitesResponse> {
    const operation = 'resend_meeting_invites';
    const occurrenceId = request.occurrence_id || undefined;
    let targets: MeetingRegistrant[];

    try {
      await this.assertOrganizer(req, meetingUid, operation);

      const meeting = await this.meetingService.getMeetingById(req, meetingUid, 'v1_meeting', { access: false });
      this.assertOccurrenceNotCancelled(meeting, occurrenceId, operation);

      const selected = await this.resolveRecipients(req, meeting, meetingUid, request.audience, occurrenceId);
      const { byEmail } = groupMeetingMessageRecipientsByEmail(selected, occurrenceId);
      targets = [...byEmail.values()].map((group) => group[0]);

      if (targets.length === 0) {
        throw ServiceValidationError.forField('audience', 'No guests with an email address match the selected audience.', {
          operation,
          service: 'meeting_message_service',
        });
      }
    } catch (error) {
      throw this.wrapPrecheckError(error, operation);
    }

    const outcomes = await settleInBatches(targets, MEETING_INVITE_RESEND_CONCURRENCY, (registrant) =>
      this.meetingService.resendMeetingInvitation(req, meetingUid, registrant.uid)
    );

    let sent = 0;
    let uncertain = 0;
    const failedRecipients: MeetingMessageFailedRecipient[] = [];
    outcomes.forEach((outcome, index) => {
      if (outcome.status === 'fulfilled') {
        sent += 1;
        return;
      }
      const registrant = targets[index];
      // Only a refusal the meeting service answered proves the invitation did not go out.
      const reason: unknown = outcome.reason;
      const confirmed = reason instanceof MicroserviceError && reason.transportFailure !== true && reason.statusCode >= 400 && reason.statusCode < 500;
      if (confirmed) {
        failedRecipients.push({ registrant_uid: registrant.uid, name: getMeetingMessageRecipientName(registrant) });
      } else {
        uncertain += 1;
      }
      logger.warning(req, operation, 'Meeting invitation resend was not confirmed for one registrant', {
        meeting_id: meetingUid,
        registrant_uid: registrant.uid,
        outcome: confirmed ? 'failed' : 'uncertain',
        err: reason,
      });
    });

    const result: ResendMeetingInvitesResponse = {
      total: targets.length,
      sent,
      failed: failedRecipients.length,
      uncertain,
      failed_recipients: failedRecipients,
    };

    if (sent === 0 && uncertain === 0) {
      throw new MicroserviceError('No invitations were resent. Please try again.', 502, MEETING_INVITE_RESEND_FAILED, {
        operation,
        service: 'meeting_message_service',
        details: { details: result },
      });
    }

    logger.info(req, operation, 'Resent meeting invitations', {
      meeting_id: meetingUid,
      occurrence_id: occurrenceId,
      total: result.total,
      sent: result.sent,
      failed: result.failed,
      uncertain: result.uncertain,
    });

    return result;
  }

  /**
   * The selected guests, from the complete roster with RSVPs for the occurrence. Roster rows carry the
   * v1 committee SFID while the audience names v2 committee UIDs (as the client's enriched rows do),
   * so when committees are selected the rows' SFIDs are mapped back to v2 first. A committee confirmed
   * to have no v1 counterpart leaves the raw value, which still matches an audience that sent one; a
   * lookup that did not answer fails the request (503) before anything is sent, so a selected
   * committee's guests are never silently left out. Responses are read as the guest lists read them.
   */
  private async resolveRecipients(
    req: Request,
    meeting: Meeting,
    meetingUid: string,
    audience: MeetingMessageAudience,
    occurrenceId: string | undefined
  ): Promise<MeetingRegistrant[]> {
    let registrants = await this.meetingService.getMeetingRegistrants(req, meetingUid, true, occurrenceId, true, undefined, undefined, false, true);

    if (!audience.all && audience.committee_uids.length > 0) {
      const { resolved: v2ToV1, confirmedUnresolved } = await resolveCommitteeV2UidMappings(req, this.natsService, audience.committee_uids);
      const indeterminate = audience.committee_uids.filter((uid) => !v2ToV1.has(uid) && !confirmedUnresolved.has(uid));
      if (indeterminate.length > 0) {
        logger.warning(req, 'resolve_meeting_message_recipients', 'Committee UID lookup did not answer; nothing sent', {
          meeting_id: meetingUid,
          requested: audience.committee_uids.length,
          indeterminate_count: indeterminate.length,
        });
        throw new MicroserviceError('Could not confirm the selected groups. Nothing was sent. Please try again.', 503, 'SERVICE_UNAVAILABLE', {
          operation: 'resolve_meeting_message_recipients',
          service: 'meeting_message_service',
        });
      }
      const v1ToV2 = new Map([...v2ToV1].map(([v2, v1]) => [v1, v2]));
      registrants = registrants.map((registrant) => {
        const v2Uid = registrant.committee_uid ? v1ToV2.get(registrant.committee_uid) : undefined;
        return v2Uid ? { ...registrant, committee_uid: v2Uid } : registrant;
      });
    }

    return selectMeetingMessageRecipients(registrants, audience, occurrenceId, { inviteResponsesEnabled: isMeetingInviteResponsesEnabled(meeting) });
  }

  /** Throws 403 unless the caller organizes the meeting; an unresolvable check propagates as a 5xx (strict probe). */
  private async assertOrganizer(req: Request, meetingUid: string, operation: string): Promise<void> {
    const isOrganizer = await this.accessCheckService.checkSingleAccessStrict(req, { resource: 'v1_meeting', id: meetingUid, access: 'organizer' });
    if (!isOrganizer) {
      throw new AuthorizationError('Only organizers of this meeting can message its guests', { operation, service: 'meeting_message_service' });
    }
  }

  /** Refuses a message or resend about a cancelled occurrence with a 409. */
  private assertOccurrenceNotCancelled(meeting: Meeting, occurrenceId: string | undefined, operation: string): void {
    if (!occurrenceId) return;
    const occurrence = (meeting.occurrences ?? []).find((item) => isSameOccurrenceId(item.occurrence_id, occurrenceId));
    const cancelled = occurrence
      ? isMeetingOccurrenceCancelled(occurrence, meeting.cancelled_occurrences)
      : (meeting.cancelled_occurrences ?? []).some((id) => isSameOccurrenceId(id, occurrenceId));
    if (cancelled) {
      throw new ConflictError('This meeting date was cancelled.', MEETING_MESSAGE_OCCURRENCE_CANCELLED, { operation, service: 'meeting_message_service' });
    }
  }

  /**
   * The meeting card: the occurrence's own title, start and duration when it is listed, else the
   * occurrence id's start with the series' title and duration; the series start without an
   * occurrence. The join button links to the LFX meeting page (no passcode), at `?occurrence=` for
   * an occurrence.
   */
  private buildMeetingDetails(meeting: Meeting, occurrenceId: string | undefined): MeetingMessageEmailMeetingDetails {
    const occurrence = occurrenceId ? (meeting.occurrences ?? []).find((item) => isSameOccurrenceId(item.occurrence_id, occurrenceId)) : undefined;
    const occurrenceMs = occurrenceIdToMs(occurrenceId);
    let startTime = meeting.start_time;
    if (occurrence?.start_time) {
      startTime = occurrence.start_time;
    } else if (occurrenceMs !== null) {
      startTime = new Date(occurrenceMs).toISOString();
    }

    let joinUrl = getMeetingShareUrl(process.env['PCC_BASE_URL'] || '', meeting.id);
    if (joinUrl && occurrenceId) {
      const startMs = new Date(startTime).getTime();
      if (!Number.isNaN(startMs)) {
        const url = new URL(joinUrl);
        url.searchParams.set('occurrence', String(startMs));
        joinUrl = url.toString();
      }
    }

    return {
      title: occurrence?.title || meeting.title,
      start_time: startTime,
      duration: occurrence?.duration ?? meeting.duration,
      timezone: meeting.timezone,
      join_url: joinUrl,
    };
  }

  /** Keeps actionable statuses; anything else before the first email or resend becomes `MEETING_MESSAGE_PRECHECK_FAILED`. */
  private wrapPrecheckError(error: unknown, operation: string): Error {
    if (error instanceof BaseApiError && MEETING_MESSAGE_PRECHECK_PASSTHROUGH_STATUSES.includes(error.statusCode)) {
      return error;
    }
    return new MicroserviceError(
      'Nothing was sent because the pre-send checks failed. Please try again.',
      error instanceof BaseApiError ? error.statusCode : 500,
      MEETING_MESSAGE_PRECHECK_FAILED,
      { operation, service: 'meeting_message_service', originalError: error instanceof Error ? error : undefined }
    );
  }
}
