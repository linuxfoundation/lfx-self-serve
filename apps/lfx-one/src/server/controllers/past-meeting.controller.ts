// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import {
  HTTP_HEADERS,
  PAST_MEETING_PARTICIPANTS_PAGE_SIZE_MAX,
  USER_MEETINGS_INCLUDE_ATTENDANCE,
  USER_PAST_MEETINGS_INCLUDE_ARTIFACTS,
} from '@lfx-one/shared/constants';
import {
  AttachmentCategory,
  AttachmentDownloadUrlResponse,
  CreateMeetingAttachmentRequest,
  ITXCreatePastMeetingParticipantRequest,
  ITXUpdatePastMeetingParticipantRequest,
  PastMeeting,
  PastMeetingAttachment,
  PastMeetingParticipant,
  PastMeetingRecording,
  PastMeetingSummary,
  PastMeetingTranscript,
  PastMeetingTranscriptContent,
  PresignAttachmentRequest,
  PresignAttachmentResponse,
  UpdatePastMeetingSummaryRequest,
} from '@lfx-one/shared/interfaces';
import { NextFunction, Request, Response } from 'express';

import { AuthorizationError, ServiceValidationError } from '../errors';
import { attachPastMeetingAttendanceSummaries } from '../helpers/meeting-attendance.helper';
import { enrichMeetingsWithCreatedBy, stripHostKey } from '../helpers/meeting.helper';
import { getStringQueryParam, validateRequiredParameter, validateUidParameter } from '../helpers/validation.helper';
import { AccessCheckService } from '../services/access-check.service';
import { AttendanceReconciliationService } from '../services/attendance-reconciliation.service';
import { logger } from '../services/logger.service';
import { MailingListMaterialsService } from '../services/mailing-list-materials.service';
import { MeetingService } from '../services/meeting.service';
import { UserService } from '../services/user.service';
import { getEffectiveEmail } from '../utils/auth-helper';

/**
 * Controller for handling past meeting HTTP requests
 */
export class PastMeetingController {
  private meetingService: MeetingService = new MeetingService();
  private accessCheckService: AccessCheckService = new AccessCheckService();
  private attendanceReconciliationService: AttendanceReconciliationService = new AttendanceReconciliationService();
  private userService: UserService = new UserService();
  private mailingListMaterialsService: MailingListMaterialsService = new MailingListMaterialsService();

  /**
   * GET /past-meetings
   *
   * Returns project/foundation-scoped past meetings without per-meeting participant
   * enrichment. Participant counts (`participant_count`, `attended_count`,
   * `individual_registrants_count`, `committee_members_count`) are lazy-loaded per card
   * on the client via `meeting-rsvp-details` when the card enters the viewport.
   *
   * When the caller opts in with `include_viewer_attendance=true` and has a signed-in identity (email
   * or username), each row also gets the viewer's `user_attended` from a single scan of that user's
   * participant records. It stays undefined for anonymous callers or when the scan fails, so the list
   * still loads without the "Attended" label. The flag is opt-in because the scan is not scoped to the
   * page, so callers that never show the label (e.g. stats paging) must not pay for it.
   *
   * `include` (comma-separated, opt-in) adds the meetings home fields: `artifacts` sets `has_recording` /
   * `recording_share_url` / `has_ai_summary` / `has_transcript`, `attendance` sets `attendance_summary` on the meetings the viewer organizes.
   */
  public async getPastMeetings(req: Request, res: Response, next: NextFunction): Promise<void> {
    const startTime = logger.startOperation(req, 'get_past_meetings', {
      query_params: logger.sanitize(req.query as Record<string, any>),
    });

    try {
      // Controller-only flag: keep it out of the params forwarded to the query service.
      // eslint-disable-next-line @typescript-eslint/no-unused-vars
      const { include_viewer_attendance: includeViewerAttendance, include: _include, ...upstreamQuery } = req.query as Record<string, any>;
      const include = (getStringQueryParam(req, 'include') ?? '').split(',').map((value) => value.trim());

      const { data: meetings, page_token } = (await this.meetingService.getMeetings(req, upstreamQuery, 'v1_past_meeting')) as {
        data: PastMeeting[];
        page_token?: string;
      };

      // Past meetings are webhook-created (created_by = zoom.webhooks), so join back to the
      // live v1_meeting index by meeting_id to resolve the real organizer name.
      let enriched = await enrichMeetingsWithCreatedBy(req, meetings, (m) => m.meeting_id);

      // Past meetings never surface the host key.
      enriched.forEach((meeting) => stripHostKey(meeting));

      // Let the card show an "Attended" label for the viewer when the caller asked for it. The email can
      // be null for username-only viewers, so pass '' and let the service skip only when both identities
      // are missing.
      if (includeViewerAttendance === 'true') {
        await this.userService.enrichPastMeetingsWithUserAttendance(req, getEffectiveEmail(req) ?? '', enriched);
      }
      // The home fields gate on `organizer`, which access checks grant on the occurrence key, not the row's uid.
      if (include.includes(USER_PAST_MEETINGS_INCLUDE_ARTIFACTS) || include.includes(USER_MEETINGS_INCLUDE_ATTENDANCE)) {
        enriched = await this.withOccurrenceOrganizer(req, enriched);
      } else {
        // Plain lists (project and committee Past tabs) keep each row's own `organizer`, but the card's Review Summary
        // banner needs `can_review_summary` too, so a Meeting Host gets it there as on the other surfaces.
        enriched = await this.withSummaryReviewAccess(req, enriched);
      }
      if (include.includes(USER_PAST_MEETINGS_INCLUDE_ARTIFACTS)) await this.userService.attachPastMeetingArtifacts(req, enriched, 'get_past_meetings');
      if (include.includes(USER_MEETINGS_INCLUDE_ATTENDANCE)) enriched = await attachPastMeetingAttendanceSummaries(req, enriched);

      logger.success(req, 'get_past_meetings', startTime, {
        meeting_count: enriched.length,
        has_more_pages: !!page_token,
      });

      res.json({ data: enriched, page_token });
    } catch (error) {
      next(error);
    }
  }

  /**
   * GET /past-meetings/count
   */
  public async getPastMeetingsCount(req: Request, res: Response, next: NextFunction): Promise<void> {
    const startTime = logger.startOperation(req, 'get_past_meetings_count', {
      query_params: logger.sanitize(req.query as Record<string, any>),
    });

    try {
      const count = await this.meetingService.getMeetingsCount(req, req.query as Record<string, any>, 'v1_past_meeting');

      logger.success(req, 'get_past_meetings_count', startTime, { count });
      res.json({ count });
    } catch (error) {
      next(error);
    }
  }

  /**
   * GET /past-meetings/:uid
   */
  public async getPastMeetingById(req: Request, res: Response, next: NextFunction): Promise<void> {
    const { uid } = req.params;

    const startTime = logger.startOperation(req, 'get_past_meeting_by_id', {
      past_meeting_id: uid,
    });

    try {
      if (
        !validateUidParameter(uid, req, next, {
          operation: 'get_past_meeting_by_id',
          service: 'past_meeting_controller',
        })
      ) {
        return;
      }

      // includeProject: enrich with project_slug/project_name/is_foundation so clients (e.g. the
      // past-meeting-details project-context fallback) can reconcile project context from the
      // past meeting itself, mirroring getMeetingById's includeProject option.
      const meeting = await this.meetingService.getPastMeetingById(req, uid, { includeProject: true });
      const access = await this.resolvePastMeetingAccess(req, meeting, uid);
      meeting.organizer = access.organizer;
      meeting.can_review_summary = access.can_review_summary;

      const counts = await this.addParticipantsCount(req, uid);
      meeting.individual_registrants_count = counts.individual_registrants_count;
      meeting.committee_members_count = counts.committee_members_count;
      meeting.participant_count = counts.participant_count;
      meeting.attended_count = counts.attended_count;

      // Webhook-created past meeting lacks a human created_by — join back to the live
      // v1_meeting index by meeting_id to resolve the organizer name.
      const [enrichedMeeting] = await enrichMeetingsWithCreatedBy(req, [meeting], (m) => m.meeting_id);

      // Past meetings never surface the host key.
      stripHostKey(enrichedMeeting);

      logger.success(req, 'get_past_meeting_by_id', startTime, {
        past_meeting_id: uid,
        title: enrichedMeeting.title,
      });

      res.json(enrichedMeeting);
    } catch (error) {
      next(error);
    }
  }

  /**
   * GET /past-meetings/:uid/participants
   */
  public async getPastMeetingParticipants(req: Request, res: Response, next: NextFunction): Promise<void> {
    const { uid } = req.params;
    const startTime = logger.startOperation(req, 'get_past_meeting_participants', {
      past_meeting_id: uid,
    });

    try {
      // Check if the past meeting UID is provided
      if (
        !validateUidParameter(uid, req, next, {
          operation: 'get_past_meeting_participants',
          service: 'past_meeting_controller',
        })
      ) {
        return;
      }

      // An optional page_size reads one page for an avatar row instead of the whole list (#6978).
      const rawPageSize = getStringQueryParam(req, 'page_size');
      const pageSize = rawPageSize === undefined ? undefined : Number(rawPageSize);
      if (pageSize !== undefined && (!Number.isInteger(pageSize) || pageSize < 1 || pageSize > PAST_MEETING_PARTICIPANTS_PAGE_SIZE_MAX)) {
        return next(
          ServiceValidationError.forField('page_size', `page_size must be a whole number from 1 to ${PAST_MEETING_PARTICIPANTS_PAGE_SIZE_MAX}`, {
            operation: 'get_past_meeting_participants',
            service: 'past_meeting_controller',
          })
        );
      }
      const participants =
        pageSize === undefined
          ? await this.meetingService.getPastMeetingParticipants(req, uid)
          : await this.meetingService.getPastMeetingParticipantsPage(req, uid, pageSize);

      // Query-service lets anyone who can view the past meeting list its participants, so the
      // rows go only to organizers and the people on them. Counts stay on GET /past-meetings/:uid.
      // A page may not hold the caller, so the check then looks them up instead of scanning it.
      if (!(await this.canViewParticipantsOrHide(req, uid, pageSize === undefined ? participants : undefined))) {
        logger.success(req, 'get_past_meeting_participants', startTime, {
          past_meeting_id: uid,
          participant_count: 0,
          roster_hidden: true,
        });
        res.json([]);
        return;
      }

      // Log the success
      logger.success(req, 'get_past_meeting_participants', startTime, {
        past_meeting_id: uid,
        participant_count: participants.length,
      });

      // Send the participants data to the client
      res.json(participants);
    } catch (error) {
      next(error);
    }
  }

  /**
   * POST /past-meetings/:uid/participants
   * Organizer-only, enforced both here and by lfx-v2-meeting-service on the ITX endpoint —
   * belt-and-suspenders defense in depth, matching the reconcile endpoint's BFF-level check.
   */
  public async createPastMeetingParticipant(req: Request, res: Response, next: NextFunction): Promise<void> {
    const { uid } = req.params;
    const participantData: ITXCreatePastMeetingParticipantRequest = req.body;
    const startTime = logger.startOperation(req, 'create_past_meeting_participant', {
      past_meeting_id: uid,
    });

    try {
      if (
        !validateUidParameter(uid, req, next, {
          operation: 'create_past_meeting_participant',
          service: 'past_meeting_controller',
        })
      ) {
        return;
      }

      if (!participantData.is_invited && !participantData.is_attended) {
        return next(
          ServiceValidationError.forField('is_invited', 'At least one of is_invited or is_attended must be true', {
            operation: 'create_past_meeting_participant',
            service: 'past_meeting_controller',
          })
        );
      }

      const pastMeeting = await this.meetingService.getPastMeetingById(req, uid);
      const isOrganizer = await this.isPastMeetingOrganizer(req, pastMeeting, uid);

      if (!isOrganizer) {
        return next(
          new AuthorizationError('Only the meeting organizer can manage past meeting participants', {
            operation: 'create_past_meeting_participant',
            service: 'past_meeting_controller',
          })
        );
      }

      const participant = await this.meetingService.createPastMeetingParticipant(req, uid, participantData);

      logger.success(req, 'create_past_meeting_participant', startTime, {
        past_meeting_id: uid,
        participant_id: participant.id,
      });

      res.status(201).json(participant);
    } catch (error) {
      next(error);
    }
  }

  /**
   * PUT /past-meetings/:uid/participants/:participantId
   * Organizer-only, enforced both here and by lfx-v2-meeting-service on the ITX endpoint —
   * belt-and-suspenders defense in depth, matching the reconcile endpoint's BFF-level check.
   */
  public async updatePastMeetingParticipant(req: Request, res: Response, next: NextFunction): Promise<void> {
    const { uid, participantId } = req.params;
    const participantData: ITXUpdatePastMeetingParticipantRequest = req.body;
    const startTime = logger.startOperation(req, 'update_past_meeting_participant', {
      past_meeting_id: uid,
      participant_id: participantId,
    });

    try {
      if (
        !validateUidParameter(uid, req, next, {
          operation: 'update_past_meeting_participant',
          service: 'past_meeting_controller',
        })
      ) {
        return;
      }

      if (
        !validateRequiredParameter(participantId, 'participantId', req, next, {
          operation: 'update_past_meeting_participant',
          service: 'past_meeting_controller',
        })
      ) {
        return;
      }

      if (participantData.is_invited === undefined && participantData.is_attended === undefined) {
        return next(
          ServiceValidationError.forField('is_invited', 'At least one of is_invited or is_attended must be present to update a participant', {
            operation: 'update_past_meeting_participant',
            service: 'past_meeting_controller',
          })
        );
      }

      const pastMeeting = await this.meetingService.getPastMeetingById(req, uid);
      const isOrganizer = await this.isPastMeetingOrganizer(req, pastMeeting, uid);

      if (!isOrganizer) {
        return next(
          new AuthorizationError('Only the meeting organizer can manage past meeting participants', {
            operation: 'update_past_meeting_participant',
            service: 'past_meeting_controller',
          })
        );
      }

      const participant = await this.meetingService.updatePastMeetingParticipant(req, uid, participantId, participantData);

      logger.success(req, 'update_past_meeting_participant', startTime, {
        past_meeting_id: uid,
        participant_id: participantId,
      });

      res.json(participant);
    } catch (error) {
      next(error);
    }
  }

  /**
   * DELETE /past-meetings/:uid/participants/:participantId
   * Organizer-only, enforced both here and by lfx-v2-meeting-service on the ITX endpoint —
   * belt-and-suspenders defense in depth, matching the reconcile endpoint's BFF-level check.
   */
  public async deletePastMeetingParticipant(req: Request, res: Response, next: NextFunction): Promise<void> {
    const { uid, participantId } = req.params;
    const startTime = logger.startOperation(req, 'delete_past_meeting_participant', {
      past_meeting_id: uid,
      participant_id: participantId,
    });

    try {
      if (
        !validateUidParameter(uid, req, next, {
          operation: 'delete_past_meeting_participant',
          service: 'past_meeting_controller',
        })
      ) {
        return;
      }

      if (
        !validateRequiredParameter(participantId, 'participantId', req, next, {
          operation: 'delete_past_meeting_participant',
          service: 'past_meeting_controller',
        })
      ) {
        return;
      }

      const pastMeeting = await this.meetingService.getPastMeetingById(req, uid);
      const isOrganizer = await this.isPastMeetingOrganizer(req, pastMeeting, uid);

      if (!isOrganizer) {
        return next(
          new AuthorizationError('Only the meeting organizer can manage past meeting participants', {
            operation: 'delete_past_meeting_participant',
            service: 'past_meeting_controller',
          })
        );
      }

      await this.meetingService.deletePastMeetingParticipant(req, uid, participantId);

      logger.success(req, 'delete_past_meeting_participant', startTime, {
        past_meeting_id: uid,
        participant_id: participantId,
      });

      res.status(204).send();
    } catch (error) {
      next(error);
    }
  }

  /**
   * POST /past-meetings/:uid/reconcile
   * Manual admin trigger (GH-1672 item 4) — matches unverified attendees against a candidate
   * pool (invitees + committee members + previously-verified attendees of prior occurrences),
   * auto-applying only high-confidence matches. No-match attendees are always returned for
   * admin review, never silently auto-tagged unknown.
   */
  public async reconcilePastMeetingParticipants(req: Request, res: Response, next: NextFunction): Promise<void> {
    const { uid } = req.params;
    const startTime = logger.startOperation(req, 'reconcile_past_meeting_participants', {
      past_meeting_id: uid,
    });

    try {
      if (
        !validateUidParameter(uid, req, next, {
          operation: 'reconcile_past_meeting_participants',
          service: 'past_meeting_controller',
        })
      ) {
        return;
      }

      const pastMeeting = await this.meetingService.getPastMeetingById(req, uid);
      const isOrganizer = await this.isPastMeetingOrganizer(req, pastMeeting, uid);

      if (!isOrganizer) {
        return next(
          new AuthorizationError('Only the meeting organizer can trigger attendance reconciliation', {
            operation: 'reconcile_past_meeting_participants',
            service: 'past_meeting_controller',
          })
        );
      }

      const result = await this.attendanceReconciliationService.reconcilePastMeetingParticipants(req, uid, pastMeeting);

      logger.success(req, 'reconcile_past_meeting_participants', startTime, {
        past_meeting_id: uid,
        candidate_pool_size: result.candidate_pool_size,
        auto_applied_count: result.auto_applied_count,
        needs_review_count: result.needs_review_count,
      });

      res.json(result);
    } catch (error) {
      next(error);
    }
  }

  /**
   * GET /past-meetings/:uid/recording
   */
  public async getPastMeetingRecording(req: Request, res: Response, next: NextFunction): Promise<void> {
    const { uid } = req.params;
    const startTime = logger.startOperation(req, 'get_past_meeting_recording', {
      past_meeting_id: uid,
    });

    try {
      // Check if the past meeting UID is provided
      if (
        !validateUidParameter(uid, req, next, {
          operation: 'get_past_meeting_recording',
          service: 'past_meeting_controller',
        })
      ) {
        return;
      }

      // Get the past meeting recording
      const recording: PastMeetingRecording | null = await this.meetingService.getPastMeetingRecording(req, uid);

      // If no recording found, return 404
      if (!recording) {
        res.status(404).json({
          error: 'Not Found',
          message: `No recording found for past meeting ${uid}`,
        });
        return;
      }

      // Log the success
      logger.success(req, 'get_past_meeting_recording', startTime, {
        past_meeting_id: uid,
        recording_uid: recording.uid,
        recording_count: recording.recording_count,
        session_count: recording.sessions?.length || 0,
      });

      // Send the recording data to the client
      res.json(recording);
    } catch (error) {
      next(error);
    }
  }

  /**
   * GET /past-meetings/:uid/transcript
   */
  public async getPastMeetingTranscript(req: Request, res: Response, next: NextFunction): Promise<void> {
    const { uid } = req.params;
    const startTime = logger.startOperation(req, 'get_past_meeting_transcript', {
      past_meeting_id: uid,
    });

    try {
      // Check if the past meeting UID is provided
      if (
        !validateUidParameter(uid, req, next, {
          operation: 'get_past_meeting_transcript',
          service: 'past_meeting_controller',
        })
      ) {
        return;
      }

      // Get the past meeting transcript
      const transcript: PastMeetingTranscript | null = await this.meetingService.getPastMeetingTranscript(req, uid);

      // If no transcript found, return 404
      if (!transcript) {
        res.status(404).json({
          error: 'Not Found',
          message: `No transcript found for past meeting ${uid}`,
        });
        return;
      }

      // Log the success
      logger.success(req, 'get_past_meeting_transcript', startTime, {
        past_meeting_id: uid,
        session_count: transcript.sessions?.length || 0,
      });

      // Send the transcript data to the client
      res.json(transcript);
    } catch (error) {
      next(error);
    }
  }

  /**
   * GET /past-meetings/:uid/transcript/content
   */
  public async getPastMeetingTranscriptContent(req: Request, res: Response, next: NextFunction): Promise<void> {
    const { uid } = req.params;
    const startTime = logger.startOperation(req, 'get_past_meeting_transcript_content', {
      past_meeting_id: uid,
    });

    try {
      // Check if the past meeting UID is provided
      if (
        !validateUidParameter(uid, req, next, {
          operation: 'get_past_meeting_transcript_content',
          service: 'past_meeting_controller',
        })
      ) {
        return;
      }

      // Get the past meeting transcript content
      const transcript: PastMeetingTranscriptContent | null = await this.meetingService.getPastMeetingTranscriptContent(req, uid);

      // If no transcript content found, return 404
      if (!transcript) {
        res.status(404).json({
          error: 'Not Found',
          message: `No transcript content found for past meeting ${uid}`,
        });
        return;
      }

      // Log the success
      logger.success(req, 'get_past_meeting_transcript_content', startTime, {
        past_meeting_id: uid,
        content_length: transcript.content?.length || 0,
      });

      // Send the transcript content to the client
      res.json(transcript);
    } catch (error) {
      next(error);
    }
  }

  /**
   * GET /past-meetings/:uid/summary
   */
  public async getPastMeetingSummary(req: Request, res: Response, next: NextFunction): Promise<void> {
    const { uid } = req.params;
    const startTime = logger.startOperation(req, 'get_past_meeting_summary', {
      past_meeting_id: uid,
    });

    try {
      // Check if the past meeting UID is provided
      if (
        !validateUidParameter(uid, req, next, {
          operation: 'get_past_meeting_summary',
          service: 'past_meeting_controller',
        })
      ) {
        return;
      }

      // Get the past meeting summary
      const summary: PastMeetingSummary | null = await this.meetingService.getPastMeetingSummary(req, uid);

      // If no summary found, return 404
      if (!summary) {
        res.status(404).json({
          error: 'Not Found',
          message: `No summary found for past meeting ${uid}`,
        });
        return;
      }

      // Log the success
      logger.success(req, 'get_past_meeting_summary', startTime, {
        past_meeting_id: uid,
        summary_uid: summary.uid,
        approved: summary.approved,
        requires_approval: summary.requires_approval,
      });

      // Send the summary data to the client
      res.json(summary);
    } catch (error) {
      next(error);
    }
  }

  /**
   * GET /past-meetings/:uid/attachments
   */
  public async getPastMeetingAttachments(req: Request, res: Response, next: NextFunction): Promise<void> {
    const { uid } = req.params;
    const startTime = logger.startOperation(req, 'get_past_meeting_attachments', {
      past_meeting_id: uid,
    });

    try {
      // Check if the past meeting UID is provided
      if (
        !validateUidParameter(uid, req, next, {
          operation: 'get_past_meeting_attachments',
          service: 'past_meeting_controller',
        })
      ) {
        return;
      }

      // Get the past meeting attachments
      const attachments = await this.meetingService.getPastMeetingAttachments(req, uid);

      // Log the success
      logger.success(req, 'get_past_meeting_attachments', startTime, {
        past_meeting_id: uid,
        attachment_count: attachments.length,
      });

      // Send the attachments data to the client
      res.json(attachments);
    } catch (error) {
      next(error);
    }
  }

  /**
   * GET /past-meetings/:uid/summary/:summaryUid
   * @description Returns one summary with its `ETag` header. The summary list comes from the query
   * service and carries no ETag, so this is read when someone starts editing a summary and the ETag
   * is sent back as `If-Match` on the save.
   */
  public async getPastMeetingSummaryRecord(req: Request, res: Response, next: NextFunction): Promise<void> {
    const { uid, summaryUid } = req.params;
    const startTime = logger.startOperation(req, 'get_past_meeting_summary_record', {
      past_meeting_id: uid,
      summary_uid: summaryUid,
    });

    try {
      if (
        !validateUidParameter(uid, req, next, {
          operation: 'get_past_meeting_summary_record',
          service: 'past_meeting_controller',
        }) ||
        !validateUidParameter(summaryUid, req, next, {
          operation: 'get_past_meeting_summary_record',
          service: 'past_meeting_controller',
        })
      ) {
        return;
      }

      const { summary, etag } = await this.meetingService.getPastMeetingSummaryWithEtag(req, uid, summaryUid);
      if (etag !== undefined) {
        res.set(HTTP_HEADERS.ETAG, etag);
        // The ETag is a revision to send back as If-Match, not a cache validator: never let a browser reuse an old body.
        res.set(HTTP_HEADERS.CACHE_CONTROL, 'no-store');
      }

      logger.success(req, 'get_past_meeting_summary_record', startTime, {
        past_meeting_id: uid,
        summary_uid: summaryUid,
        has_etag: etag !== undefined,
      });

      res.json(summary);
    } catch (error) {
      next(error);
    }
  }

  /**
   * PUT /past-meetings/:uid/summary/:summaryUid
   */
  public async updatePastMeetingSummary(req: Request, res: Response, next: NextFunction): Promise<void> {
    const { uid, summaryUid } = req.params;
    const startTime = logger.startOperation(req, 'update_past_meeting_summary', {
      past_meeting_id: uid,
      summary_uid: summaryUid,
    });

    try {
      // Check if the past meeting UID and summary UID are provided
      if (
        !validateUidParameter(uid, req, next, {
          operation: 'update_past_meeting_summary',
          service: 'past_meeting_controller',
        }) ||
        !validateUidParameter(summaryUid, req, next, {
          operation: 'update_past_meeting_summary',
          service: 'past_meeting_controller',
        })
      ) {
        return;
      }

      const body = req.body as UpdatePastMeetingSummaryRequest;

      // Validate request body - at least one field must be provided
      if (!body.edited_content && body.approved === undefined) {
        res.status(400).json({
          error: 'Bad Request',
          message: 'Either edited_content or approved must be provided',
        });
        return;
      }

      // Update the summary
      const updatedSummary = await this.meetingService.updatePastMeetingSummary(req, uid, summaryUid, body, req.get(HTTP_HEADERS.IF_MATCH));

      // Log the success
      logger.success(req, 'update_past_meeting_summary', startTime, {
        past_meeting_id: uid,
        summary_uid: summaryUid,
      });

      // Send the updated summary data to the client
      res.json(updatedSummary);
    } catch (error) {
      next(error);
    }
  }

  /**
   * GET /past-meetings/:uid/attachments/:attachmentId
   */
  public async getPastMeetingAttachment(req: Request, res: Response, next: NextFunction): Promise<void> {
    const { uid, attachmentId } = req.params;
    const startTime = logger.startOperation(req, 'get_past_meeting_attachment', {
      past_meeting_id: uid,
      attachment_id: attachmentId,
    });

    try {
      if (
        !validateUidParameter(uid, req, next, {
          operation: 'get_past_meeting_attachment',
          service: 'past_meeting_controller',
        }) ||
        !validateUidParameter(attachmentId, req, next, {
          operation: 'get_past_meeting_attachment',
          service: 'past_meeting_controller',
        })
      ) {
        return;
      }

      const attachment: PastMeetingAttachment = await this.meetingService.getPastMeetingAttachmentInfo(req, uid, attachmentId);

      logger.success(req, 'get_past_meeting_attachment', startTime, {
        past_meeting_id: uid,
        attachment_id: attachmentId,
      });

      res.json(attachment);
    } catch (error) {
      next(error);
    }
  }

  /**
   * GET /past-meetings/:uid/attachments/:attachmentId/download
   */
  public async getPastMeetingAttachmentDownloadUrl(req: Request, res: Response, next: NextFunction): Promise<void> {
    const { uid, attachmentId } = req.params;
    const startTime = logger.startOperation(req, 'get_past_meeting_attachment_download_url', {
      past_meeting_id: uid,
      attachment_id: attachmentId,
    });

    try {
      if (
        !validateUidParameter(uid, req, next, {
          operation: 'get_past_meeting_attachment_download_url',
          service: 'past_meeting_controller',
        }) ||
        !validateUidParameter(attachmentId, req, next, {
          operation: 'get_past_meeting_attachment_download_url',
          service: 'past_meeting_controller',
        })
      ) {
        return;
      }

      const result: AttachmentDownloadUrlResponse = await this.meetingService.getPastMeetingAttachmentDownloadUrl(req, uid, attachmentId);

      logger.success(req, 'get_past_meeting_attachment_download_url', startTime, {
        past_meeting_id: uid,
        attachment_id: attachmentId,
      });

      res.json(result);
    } catch (error) {
      next(error);
    }
  }

  /**
   * GET /past-meetings/:uid/mailing-list-materials
   * Files emailed to a governing board's mailing lists that belong to this past meeting. Read-only; an empty list when
   * the meeting has no governing board, nothing arrived for it, or the feature is off.
   */
  public async getPastMeetingMailingListMaterials(req: Request, res: Response, next: NextFunction): Promise<void> {
    const { uid } = req.params;
    const startTime = logger.startOperation(req, 'get_past_meeting_mailing_list_materials', {
      past_meeting_id: uid,
    });

    try {
      if (
        !validateUidParameter(uid, req, next, {
          operation: 'get_past_meeting_mailing_list_materials',
          service: 'past_meeting_controller',
        })
      ) {
        return;
      }

      const materials = await this.mailingListMaterialsService.getForPastMeeting(req, uid);

      logger.success(req, 'get_past_meeting_mailing_list_materials', startTime, {
        past_meeting_id: uid,
        material_count: materials.materials.length,
        omitted_count: materials.omitted_count,
      });

      res.json(materials);
    } catch (error) {
      next(error);
    }
  }

  /**
   * POST /past-meetings/:uid/attachments
   * Authorization (organizer-only) is enforced by lfx-v2-meeting-service on the ITX endpoint.
   */
  public async createPastMeetingAttachment(req: Request, res: Response, next: NextFunction): Promise<void> {
    const { uid } = req.params;
    const attachmentData: CreateMeetingAttachmentRequest = req.body;
    const startTime = logger.startOperation(req, 'create_past_meeting_attachment', {
      past_meeting_id: uid,
      type: attachmentData.type,
      name: attachmentData.name,
    });

    try {
      if (
        !validateUidParameter(uid, req, next, {
          operation: 'create_past_meeting_attachment',
          service: 'past_meeting_controller',
        })
      ) {
        return;
      }

      if (!attachmentData.type || !attachmentData.name) {
        const errors: Record<string, string> = {};
        if (!attachmentData.type) errors['type'] = 'type is required';
        if (!attachmentData.name) errors['name'] = 'name is required';
        return next(ServiceValidationError.fromFieldErrors(errors));
      }

      const attachment = await this.meetingService.createPastMeetingAttachment(req, uid, attachmentData);

      logger.success(req, 'create_past_meeting_attachment', startTime, {
        attachment_uid: attachment.uid,
        past_meeting_id: uid,
        type: attachment.type,
      });

      res.status(201).json(attachment);
    } catch (error) {
      next(error);
    }
  }

  /**
   * POST /past-meetings/:uid/attachments/presign
   * Authorization (organizer-only) is enforced by lfx-v2-meeting-service on the ITX endpoint.
   */
  public async presignPastMeetingAttachment(req: Request, res: Response, next: NextFunction): Promise<void> {
    const { uid } = req.params;
    const presignData: PresignAttachmentRequest = req.body;
    const startTime = logger.startOperation(req, 'presign_past_meeting_attachment', {
      past_meeting_id: uid,
      file_name: presignData.name,
      file_size: presignData.file_size,
    });

    try {
      if (
        !validateUidParameter(uid, req, next, {
          operation: 'presign_past_meeting_attachment',
          service: 'past_meeting_controller',
        })
      ) {
        return;
      }

      if (!presignData.name || !presignData.file_size || !presignData.file_type) {
        const errors: Record<string, string> = {};
        if (!presignData.name) errors['name'] = 'name is required';
        if (!presignData.file_size) errors['file_size'] = 'file_size is required';
        if (!presignData.file_type) errors['file_type'] = 'file_type is required';
        return next(ServiceValidationError.fromFieldErrors(errors));
      }

      if (typeof presignData.file_size !== 'number' || isNaN(presignData.file_size) || presignData.file_size <= 0) {
        return next(
          ServiceValidationError.forField('file_size', 'File size must be a positive number', {
            operation: 'presign_past_meeting_attachment',
            service: 'past_meeting_controller',
          })
        );
      }

      const result: PresignAttachmentResponse = await this.meetingService.presignPastMeetingAttachment(req, uid, presignData);

      logger.success(req, 'presign_past_meeting_attachment', startTime, {
        past_meeting_id: uid,
        attachment_uid: result.uid,
        file_name: presignData.name,
      });

      res.status(201).json(result);
    } catch (error) {
      next(error);
    }
  }

  /**
   * POST /past-meetings/:uid/attachments/upload
   * Authorization (organizer-only) is enforced by lfx-v2-meeting-service on the ITX endpoint.
   */
  public async uploadPastMeetingAttachment(req: Request, res: Response, next: NextFunction): Promise<void> {
    const { uid } = req.params;
    const { name, file_size, file_type, category, description } = req.query as Record<string, string>;
    const startTime = logger.startOperation(req, 'upload_past_meeting_attachment', {
      past_meeting_id: uid,
      file_name: name,
      file_size,
      file_type,
    });

    try {
      if (
        !validateUidParameter(uid, req, next, {
          operation: 'upload_past_meeting_attachment',
          service: 'past_meeting_controller',
        })
      ) {
        return;
      }

      if (!name || !file_size || !file_type) {
        const errors: Record<string, string> = {};
        if (!name) errors['name'] = 'name is required';
        if (!file_size) errors['file_size'] = 'file_size is required';
        if (!file_type) errors['file_type'] = 'file_type is required';
        return next(ServiceValidationError.fromFieldErrors(errors));
      }

      const fileBuffer = req.body as Buffer;
      const fileSizeNum = parseInt(file_size, 10);

      if (isNaN(fileSizeNum) || fileSizeNum <= 0) {
        return next(
          ServiceValidationError.forField('file_size', 'File size must be a positive number', {
            operation: 'upload_past_meeting_attachment',
            service: 'past_meeting_controller',
          })
        );
      }

      if (!Buffer.isBuffer(fileBuffer) || fileBuffer.length === 0) {
        return next(
          ServiceValidationError.forField('body', 'Request body must contain file data', {
            operation: 'upload_past_meeting_attachment',
            service: 'past_meeting_controller',
          })
        );
      }

      const presignData: PresignAttachmentRequest = {
        name,
        file_size: fileSizeNum,
        file_type,
        ...(category && { category: category as AttachmentCategory }),
        ...(description && { description }),
      };

      const result = await this.meetingService.uploadPastMeetingAttachment(req, uid, fileBuffer, presignData);

      logger.success(req, 'upload_past_meeting_attachment', startTime, {
        past_meeting_id: uid,
        attachment_uid: result.uid,
        file_name: name,
        file_size: fileSizeNum,
      });

      res.status(201).json(result);
    } catch (error) {
      next(error);
    }
  }

  /**
   * DELETE /past-meetings/:uid/recording
   * Authorization (organizer-only) is enforced by lfx-v2-meeting-service on the ITX endpoint.
   */
  public async deletePastMeetingRecording(req: Request, res: Response, next: NextFunction): Promise<void> {
    const { uid } = req.params;
    const startTime = logger.startOperation(req, 'delete_past_meeting_recording', { past_meeting_id: uid });

    try {
      if (!validateUidParameter(uid, req, next, { operation: 'delete_past_meeting_recording', service: 'past_meeting_controller' })) {
        return;
      }

      await this.meetingService.deletePastMeetingRecording(req, uid);

      logger.success(req, 'delete_past_meeting_recording', startTime, { past_meeting_id: uid });

      res.status(204).send();
    } catch (error) {
      next(error);
    }
  }

  /**
   * DELETE /past-meetings/:uid/transcript
   * Authorization (organizer-only) is enforced by lfx-v2-meeting-service on the ITX endpoint.
   */
  public async deletePastMeetingTranscript(req: Request, res: Response, next: NextFunction): Promise<void> {
    const { uid } = req.params;
    const startTime = logger.startOperation(req, 'delete_past_meeting_transcript', { past_meeting_id: uid });

    try {
      if (!validateUidParameter(uid, req, next, { operation: 'delete_past_meeting_transcript', service: 'past_meeting_controller' })) {
        return;
      }

      await this.meetingService.deletePastMeetingTranscript(req, uid);

      logger.success(req, 'delete_past_meeting_transcript', startTime, { past_meeting_id: uid });

      res.status(204).send();
    } catch (error) {
      next(error);
    }
  }

  /**
   * POST /past-meetings/:uid/recording/restore
   * Authorization (organizer-only) is enforced by lfx-v2-meeting-service on the ITX endpoint.
   */
  public async restorePastMeetingRecording(req: Request, res: Response, next: NextFunction): Promise<void> {
    const { uid } = req.params;
    const startTime = logger.startOperation(req, 'restore_past_meeting_recording', { past_meeting_id: uid });

    try {
      if (!validateUidParameter(uid, req, next, { operation: 'restore_past_meeting_recording', service: 'past_meeting_controller' })) {
        return;
      }

      await this.meetingService.restorePastMeetingRecording(req, uid);

      logger.success(req, 'restore_past_meeting_recording', startTime, { past_meeting_id: uid });

      res.status(204).send();
    } catch (error) {
      next(error);
    }
  }

  /**
   * POST /past-meetings/:uid/transcript/restore
   * Authorization (organizer-only) is enforced by lfx-v2-meeting-service on the ITX endpoint.
   */
  public async restorePastMeetingTranscript(req: Request, res: Response, next: NextFunction): Promise<void> {
    const { uid } = req.params;
    const startTime = logger.startOperation(req, 'restore_past_meeting_transcript', { past_meeting_id: uid });

    try {
      if (!validateUidParameter(uid, req, next, { operation: 'restore_past_meeting_transcript', service: 'past_meeting_controller' })) {
        return;
      }

      await this.meetingService.restorePastMeetingTranscript(req, uid);

      logger.success(req, 'restore_past_meeting_transcript', startTime, { past_meeting_id: uid });

      res.status(204).send();
    } catch (error) {
      next(error);
    }
  }

  /**
   * DELETE /past-meetings/:uid/summary/:summaryUid
   * Authorization (organizer-only) is enforced by lfx-v2-meeting-service on the ITX endpoint.
   */
  public async deletePastMeetingSummary(req: Request, res: Response, next: NextFunction): Promise<void> {
    const { uid, summaryUid } = req.params;
    const startTime = logger.startOperation(req, 'delete_past_meeting_summary', { past_meeting_id: uid, summary_uid: summaryUid });

    try {
      const validation = { operation: 'delete_past_meeting_summary', service: 'past_meeting_controller' };
      if (!validateUidParameter(uid, req, next, validation) || !validateUidParameter(summaryUid, req, next, validation)) {
        return;
      }

      await this.meetingService.deletePastMeetingSummary(req, uid, summaryUid);

      logger.success(req, 'delete_past_meeting_summary', startTime, { past_meeting_id: uid, summary_uid: summaryUid });

      res.status(204).send();
    } catch (error) {
      next(error);
    }
  }

  /**
   * DELETE /past-meetings/:uid/attachments/:attachmentId
   * Authorization (organizer-only) is enforced by lfx-v2-meeting-service on the ITX endpoint.
   */
  public async deletePastMeetingAttachment(req: Request, res: Response, next: NextFunction): Promise<void> {
    const { uid, attachmentId } = req.params;
    const startTime = logger.startOperation(req, 'delete_past_meeting_attachment', {
      past_meeting_id: uid,
      attachment_id: attachmentId,
    });

    try {
      if (
        !validateUidParameter(uid, req, next, {
          operation: 'delete_past_meeting_attachment',
          service: 'past_meeting_controller',
        })
      ) {
        return;
      }

      if (!attachmentId) {
        return next(
          ServiceValidationError.forField('attachmentId', 'Attachment ID is required', {
            operation: 'delete_past_meeting_attachment',
            service: 'past_meeting_controller',
          })
        );
      }

      await this.meetingService.deletePastMeetingAttachment(req, uid, attachmentId);

      logger.success(req, 'delete_past_meeting_attachment', startTime, {
        past_meeting_id: uid,
        attachment_id: attachmentId,
      });

      res.status(204).send();
    } catch (error) {
      next(error);
    }
  }

  /**
   * Helper method to add participant and registrant counts to a past meeting
   * @param req - Express request object
   * @param pastMeetingUid - UID of the past meeting
   * @returns Counts from a complete participant read, or no count fields when the read fails.
   */
  private async addParticipantsCount(
    req: Request,
    pastMeetingUid: string
  ): Promise<Partial<Pick<PastMeeting, 'individual_registrants_count' | 'committee_members_count' | 'participant_count' | 'attended_count'>>> {
    const startTime = logger.startOperation(req, 'add_participant_counts', {
      past_meeting_id: pastMeetingUid,
    });

    try {
      // Get all participants (contains both invited and attended information)
      const participants = await this.meetingService.getPastMeetingParticipants(req, pastMeetingUid, true);

      // Calculate counts based on participant data
      const invitedCount = participants.filter((p) => p.is_invited).length;
      const attendedCount = participants.filter((p) => p.is_attended).length;
      const totalParticipantCount = participants.length;

      const result = {
        individual_registrants_count: invitedCount, // Count of people who were formally invited
        committee_members_count: 0, // Not available in participant data, set to 0
        participant_count: totalParticipantCount, // Total count of all participants
        attended_count: attendedCount, // Count of people who actually attended
      };

      logger.success(req, 'add_participant_counts', startTime, {
        past_meeting_id: pastMeetingUid,
        invited_count: invitedCount,
        attended_count: attendedCount,
        total_count: totalParticipantCount,
      });

      return result;
    } catch (error) {
      // Unavailable or partial attendance is unknown, not a successful empty participant list.
      logger.warning(req, 'add_participant_counts', 'Participant counts unavailable', { past_meeting_id: pastMeetingUid, err: error });
      return {};
    }
  }

  /**
   * Whether the caller may see the past meeting's participant rows. An unresolvable check hides
   * them (fail closed) instead of failing the request.
   */
  private async canViewParticipantsOrHide(req: Request, uid: string, participants: PastMeetingParticipant[] | undefined): Promise<boolean> {
    try {
      return await this.meetingService.canViewPastMeetingParticipants(req, uid, participants);
    } catch (error) {
      logger.warning(req, 'get_past_meeting_participants', 'Participant visibility check failed, hiding the participants', {
        past_meeting_id: uid,
        err: error,
      });
      return false;
    }
  }

  /**
   * Sets `organizer` and `can_review_summary` (FGA `v1_past_meeting#summary_approver`, organizer or host)
   * from the occurrence key each row's access grants use, keeping the row's own `id`.
   */
  private async withOccurrenceOrganizer(req: Request, meetings: PastMeeting[]): Promise<PastMeeting[]> {
    const checked = await this.accessCheckService.addPastMeetingSummaryAccessToResources(
      req,
      meetings.map((meeting) => ({ ...meeting, id: meeting.meeting_and_occurrence_id ?? meeting.id }))
    );
    return meetings.map((meeting, index) => ({
      ...meeting,
      organizer: checked[index].organizer ?? false,
      can_review_summary: checked[index].can_review_summary ?? false,
    }));
  }

  /**
   * Sets only `can_review_summary` (FGA `v1_past_meeting#summary_approver`, organizer or host) from the occurrence
   * key the grants use, leaving each row's own `organizer` as the list query returned it.
   */
  private async withSummaryReviewAccess(req: Request, meetings: PastMeeting[]): Promise<PastMeeting[]> {
    const checked = await this.accessCheckService.addPastMeetingSummaryAccessToResources(
      req,
      meetings.map((meeting) => ({ ...meeting, id: meeting.meeting_and_occurrence_id ?? meeting.id }))
    );
    return meetings.map((meeting, index) => ({ ...meeting, can_review_summary: checked[index].can_review_summary ?? false }));
  }

  /**
   * Resolves whether the requesting user is the organizer of a past meeting. Unauthenticated
   * requests and access-check failures both default to false (fail closed).
   */
  private async isPastMeetingOrganizer(req: Request, pastMeeting: PastMeeting, uid: string): Promise<boolean> {
    if (!req.oidc?.isAuthenticated()) {
      return false;
    }

    try {
      const meetingWithAccess = await this.accessCheckService.addAccessToResource(
        req,
        { ...pastMeeting, id: pastMeeting.meeting_and_occurrence_id ?? uid },
        'v1_past_meeting',
        'organizer'
      );
      return meetingWithAccess.organizer ?? false;
    } catch {
      return false;
    }
  }

  /**
   * Resolves whether the requesting user is the organizer of a past meeting, and whether they may review
   * its AI summary (`can_review_summary`, FGA `v1_past_meeting#summary_approver`: organizer or host).
   * Unauthenticated requests and access-check failures both default to false (fail closed).
   */
  private async resolvePastMeetingAccess(req: Request, pastMeeting: PastMeeting, uid: string): Promise<{ organizer: boolean; can_review_summary: boolean }> {
    if (!req.oidc?.isAuthenticated()) {
      return { organizer: false, can_review_summary: false };
    }

    try {
      const [withAccess] = await this.accessCheckService.addPastMeetingSummaryAccessToResources(req, [
        { ...pastMeeting, id: pastMeeting.meeting_and_occurrence_id ?? uid },
      ]);
      return { organizer: withAccess.organizer ?? false, can_review_summary: withAccess.can_review_summary ?? false };
    } catch {
      return { organizer: false, can_review_summary: false };
    }
  }
}
