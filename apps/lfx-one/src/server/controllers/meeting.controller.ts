// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import {
  HTTP_HEADERS,
  MAX_MEETING_DURATION,
  MEETING_AGENDA_MAX_LENGTH,
  MEETING_AGENDA_PROMPT_MAX_LENGTH,
  MEETING_OCCURRENCE_CANCEL_NOTE_MAX_LENGTH,
  MEETING_REGISTRANT_BATCH_CONCURRENCY,
  MEETING_REGISTRANT_BATCH_MAX,
  MEETING_REMOVAL_SOURCE_HEADER,
  MEETING_REMOVAL_SOURCES,
  MIN_CUSTOM_DURATION,
  MEETING_ROLLUP_PROJECTS_PREFERENCE_APP_NAME,
  MEETING_ROLLUP_PROJECTS_PREFERENCE_NAME,
  MEETING_ID_PATTERN,
  MEETING_RSVP_SUMMARIES_MAX_IDS,
  MEETINGS_INCLUDE_VIEWER_RSVP,
  USER_MEETINGS_INCLUDE_ATTENDANCE,
} from '@lfx-one/shared/constants';
import { MeetingType } from '@lfx-one/shared/enums';
import {
  AttachmentCategory,
  BatchRegistrantOperationResponse,
  CancelMeetingOccurrenceRequest,
  Committee,
  CommitteeMember,
  CreateMeetingAttachmentRequest,
  CreateMeetingRegistrantRequest,
  CreateMeetingRequest,
  CreateMeetingRsvpRequest,
  GenerateAgendaResponse,
  GuestWithoutGroup,
  Meeting,
  MeetingCommittee,
  MeetingRegistrant,
  MeetingRsvpSummariesResponse,
  PresignAttachmentRequest,
  RegistrantWithoutGroup,
  UpdateMeetingAttachmentRequest,
  UpdateMeetingOccurrenceRequest,
  UpdateMeetingRegistrantRequest,
  UpdateMeetingRequest,
  MeetingRollupProjectsPreference,
} from '@lfx-one/shared/interfaces';
import { codePointLength, isMeetingAttendeeListShared, isWithinHostKeyWindow, truncateToUtf16Units } from '@lfx-one/shared/utils';
import { NextFunction, Request, Response } from 'express';

import {
  NULLISH_DROPPED_REGISTRANT_KEYS,
  NULLISH_OMITTED_REGISTRANT_KEYS,
  UNDECLARED_UPSTREAM_REGISTRANT_KEYS,
  UPSTREAM_PASSTHROUGH_REGISTRANT_KEYS,
} from '../constants';
import { resolveCommitteeV2UidMappings, resolveCommitteeV2UidsToV1Ids } from '../helpers/committee-v1-mapping.helper';
import { MicroserviceError, ServiceValidationError } from '../errors';
import { addInvitedStatusToMeeting, applyOrganizerAndHostKeyResult, enrichMeetingsWithCreatedBy, stripHostKey } from '../helpers/meeting.helper';
import { attachMeetingRsvpSummaries, loadMeetingRsvpSummaryPatches } from '../helpers/meeting-attendance.helper';
import { parseResendMeetingInvitesRequest, parseSendMeetingMessageRequest } from '../helpers/meeting-message.helper';
import { parseRollupProjectsPreference, readRollupProjectsPreferenceRequest, setRollupProjectsPreference } from '../helpers/meeting-rollup-preference.helper';
import { readRollupRootUid } from '../helpers/meeting-rollup.helper';
import { settleInBatches } from '../helpers/settle-in-batches.helper';
import { getStringQueryParam, validateUidParameter } from '../helpers/validation.helper';
import { AiService } from '../services/ai.service';
import { CommitteeService } from '../services/committee.service';
import { logger } from '../services/logger.service';
import { MeetingMessageService } from '../services/meeting-message.service';
import { MailingListMaterialsService } from '../services/mailing-list-materials.service';
import { MeetingService } from '../services/meeting.service';
import { NatsService } from '../services/nats.service';
import { UserPreferenceService } from '../services/user-preference.service';
import { UserService } from '../services/user.service';
import { getEffectiveEmail, getUsernameFromAuth, isImpersonating } from '../utils/auth-helper';
import { generateM2MToken } from '../utils/m2m-token.util';

/**
 * Controller for handling meeting HTTP requests
 */
export class MeetingController {
  private meetingService: MeetingService = new MeetingService();
  private aiService: AiService = new AiService();
  private committeeService: CommitteeService = new CommitteeService();
  private natsService: NatsService = new NatsService();
  private meetingMessageService: MeetingMessageService = new MeetingMessageService(this.meetingService, this.natsService);
  private userService: UserService = new UserService();
  private mailingListMaterialsService: MailingListMaterialsService = new MailingListMaterialsService();
  private userPreferenceService: UserPreferenceService = new UserPreferenceService();

  /**
   * GET /meetings
   *
   * Returns project/foundation-scoped meetings without per-meeting registrant enrichment.
   * Registrant counts (`individual_registrants_count`, `committee_members_count`) are lazy-
   * loaded per card on the client via `meeting-rsvp-details` when the card enters the
   * viewport. The `invited` flag is computed from a single batched registrant lookup
   * against the current user's email/username — replaces the previous N-parallel
   * per-meeting invite checks.
   *
   * `include` (comma-separated, opt-in) adds the meetings home fields: `viewer_rsvp` sets the viewer's `my_rsvp` /
   * `my_rsvps` / `my_registrant_ids`, `attendance` sets `rsvp_summary` on the meetings the viewer organizes. The meetings
   * home reads `rsvp_summary` from `/meetings/rsvp-summaries` instead, for the rows on screen.
   */
  public async getMeetings(req: Request, res: Response, next: NextFunction): Promise<void> {
    const startTime = logger.startOperation(req, 'get_meetings', {
      query_params: logger.sanitize(req.query as Record<string, any>),
    });

    try {
      const userEmail = getEffectiveEmail(req) || '';
      const include = (getStringQueryParam(req, 'include') ?? '').split(',').map((value) => value.trim());
      // Strip controller-only params: `skip_registrants` is a legacy client flag and `include` is read here, neither is valid upstream.
      // eslint-disable-next-line @typescript-eslint/no-unused-vars
      const { skip_registrants: _skipRegistrants, include: _include, ...meetingQuery } = req.query as Record<string, any>;
      // The viewer's RSVP walk runs alongside the list; it resolves to null rather than rejecting.
      const viewerRsvps = include.includes(MEETINGS_INCLUDE_VIEWER_RSVP) ? this.userService.loadViewerRsvps(req, 'get_meetings') : undefined;
      const [{ data: meetings, page_token }, registrations] = await Promise.all([
        this.meetingService.getMeetings(req, meetingQuery, 'v1_meeting', true),
        this.userService.getUserMeetingRegistrations(req, userEmail),
      ]);

      // List cards never surface the host key — strip it from every item unconditionally.
      let result: Meeting[] = meetings.map((m) => {
        const meeting = { ...m, invited: registrations.has(m.id), invited_via_committee: registrations.get(m.id) === true };
        stripHostKey(meeting);
        return meeting;
      });
      // shortcut: each page re-walks the viewer's registrations and RSVPs. revisit: when a client pages viewer_rsvp past one page.
      if (viewerRsvps) await this.userService.attachViewerRsvps(req, result, 'get_meetings', viewerRsvps);
      if (include.includes(USER_MEETINGS_INCLUDE_ATTENDANCE)) result = await attachMeetingRsvpSummaries(req, result);

      logger.success(req, 'get_meetings', startTime, {
        meeting_count: result.length,
        invited_count: result.filter((m) => m.invited).length,
        has_more_pages: !!page_token,
      });

      res.json({ data: result, page_token });
    } catch (error) {
      next(error);
    }
  }

  /**
   * GET /meetings/rsvp-summaries?meeting_ids=
   *
   * Guest response counts of the listed upcoming meetings the viewer organizes, keyed by meeting id, for the rows a
   * meetings home shows. The meetings are read again with the viewer's token, so the ids decide nothing on their own.
   */
  public async getMeetingRsvpSummaries(req: Request, res: Response, next: NextFunction): Promise<void> {
    const startTime = logger.startOperation(req, 'get_meeting_rsvp_summaries', {
      query_params: logger.sanitize(req.query as Record<string, any>),
    });

    try {
      const ids = [
        ...new Set(
          (getStringQueryParam(req, 'meeting_ids') ?? '')
            .split(',')
            .map((id) => id.trim())
            .filter(Boolean)
        ),
      ];
      if (ids.length === 0 || ids.length > MEETING_RSVP_SUMMARIES_MAX_IDS || !ids.every((id) => MEETING_ID_PATTERN.test(id))) {
        throw ServiceValidationError.forField('meeting_ids', `meeting_ids must list 1 to ${MEETING_RSVP_SUMMARIES_MAX_IDS} meeting ids`, {
          operation: 'get_meeting_rsvp_summaries',
        });
      }

      const meetings = await this.meetingService.getMeetingsByIds(req, ids);
      const patches = await loadMeetingRsvpSummaryPatches(req, meetings);

      logger.success(req, 'get_meeting_rsvp_summaries', startTime, { requested: ids.length, found: meetings.length, counted: patches.size });

      const response: MeetingRsvpSummariesResponse = { data: Object.fromEntries(patches) };
      res.json(response);
    } catch (error) {
      next(error);
    }
  }

  /**
   * GET /meetings/rollup-filters?root_project_uid=
   *
   * Options for the roll-up filters on a foundation or parent project's meetings list (GH-5566): the
   * projects in the tree and their groups, as the caller can see them.
   */
  public async getRollupFilterOptions(req: Request, res: Response, next: NextFunction): Promise<void> {
    const startTime = logger.startOperation(req, 'get_meeting_rollup_filters', {
      query_params: logger.sanitize(req.query as Record<string, any>),
    });

    try {
      const rootUid = readRollupRootUid({ root_project_uid: req.query['root_project_uid'] }, 'get_meeting_rollup_filters');
      if (!rootUid) {
        throw ServiceValidationError.forField('root_project_uid', 'root_project_uid is required', { operation: 'get_meeting_rollup_filters' });
      }

      const options = await this.meetingService.getRollupFilterOptions(req, rootUid);

      logger.success(req, 'get_meeting_rollup_filters', startTime, {
        project_count: options.projects.length,
        group_count: options.groups.length,
      });

      res.json(options);
    } catch (error) {
      next(error);
    }
  }

  /**
   * GET /meetings/rollup-projects?root_project_uid=
   *
   * The signed-in user's saved project selection for a roll-up root (GH-5566). `project_uids` is `null`
   * when nothing is saved (the page then shows only the root's own meetings). During impersonation the
   * preference would resolve the impersonator's profile, so nothing is reported as saved.
   */
  public async getRollupProjectsPreference(req: Request, res: Response, next: NextFunction): Promise<void> {
    const operation = 'get_meeting_rollup_projects_preference';
    const startTime = logger.startOperation(req, operation);

    try {
      const rootUid = readRollupRootUid({ root_project_uid: req.query['root_project_uid'] }, operation);
      if (!rootUid) {
        throw ServiceValidationError.forField('root_project_uid', 'root_project_uid is required', { operation });
      }

      let projectUids: string[] | null = null;
      if (!isImpersonating(req)) {
        const raw = await this.userPreferenceService.getPreference(req, MEETING_ROLLUP_PROJECTS_PREFERENCE_APP_NAME, MEETING_ROLLUP_PROJECTS_PREFERENCE_NAME);
        projectUids = parseRollupProjectsPreference(raw)[rootUid] ?? null;
      }

      logger.success(req, operation, startTime, { saved: projectUids !== null, project_count: projectUids?.length ?? 0 });

      const response: MeetingRollupProjectsPreference = { project_uids: projectUids };
      res.setHeader('Cache-Control', 'no-store');
      res.json(response);
    } catch (error) {
      next(error);
    }
  }

  /**
   * PUT /meetings/rollup-projects — saves the signed-in user's project selection for one roll-up root.
   * Body: `{ root_project_uid, project_uids }`; an empty list records a choice of all projects.
   */
  public async saveRollupProjectsPreference(req: Request, res: Response, next: NextFunction): Promise<void> {
    const operation = 'save_meeting_rollup_projects_preference';
    const startTime = logger.startOperation(req, operation);

    try {
      const request = readRollupProjectsPreferenceRequest(req.body, operation);
      const raw = await this.userPreferenceService.getPreference(req, MEETING_ROLLUP_PROJECTS_PREFERENCE_APP_NAME, MEETING_ROLLUP_PROJECTS_PREFERENCE_NAME);
      const map = setRollupProjectsPreference(parseRollupProjectsPreference(raw), request.root_project_uid, request.project_uids);
      await this.userPreferenceService.upsertPreference(
        req,
        MEETING_ROLLUP_PROJECTS_PREFERENCE_APP_NAME,
        MEETING_ROLLUP_PROJECTS_PREFERENCE_NAME,
        JSON.stringify(map)
      );

      logger.success(req, operation, startTime, { project_count: request.project_uids.length, root_count: Object.keys(map).length });

      const response: MeetingRollupProjectsPreference = { project_uids: request.project_uids };
      res.json(response);
    } catch (error) {
      next(error);
    }
  }

  /**
   * GET /meetings/count
   */
  public async getMeetingsCount(req: Request, res: Response, next: NextFunction): Promise<void> {
    const startTime = logger.startOperation(req, 'get_meetings_count', {
      query_params: logger.sanitize(req.query as Record<string, any>),
    });

    try {
      const count = await this.meetingService.getMeetingsCount(req, req.query as Record<string, any>, 'v1_meeting');

      // Log the success
      logger.success(req, 'get_meetings_count', startTime, {
        count,
      });

      // Send the count to the client
      res.json({ count });
    } catch (error) {
      next(error);
    }
  }

  /**
   * GET /meetings/:uid
   *
   * Does not read the registrant roster: individual_registrants_count/committee_members_count
   * are no longer populated on this response (GH-1731) since the join page now derives its own
   * counts from the roster it already fetches via getMyMeetingRegistrants.
   *
   * The response keeps ITX's whole-series registrant_count, which can differ from the guest list.
   * Clients still read it, including the composer's delete dialog and the meeting card after a refresh;
   * the meeting details ignore it (#7451).
   */
  public async getMeetingById(req: Request, res: Response, next: NextFunction): Promise<void> {
    const { uid } = req.params;
    const startTime = logger.startOperation(req, 'get_meeting_by_id', {
      meeting_id: uid,
    });

    try {
      // Check if the meeting UID is provided
      if (
        !validateUidParameter(uid, req, next, {
          operation: 'get_meeting_by_id',
          service: 'meeting_controller',
        })
      ) {
        return;
      }

      // includeProject: enrich with project_slug/project_name/is_foundation so clients can
      // reconcile project context from the meeting payload itself.
      // The ETag is the meeting's revision. The client keeps it with the record it builds an edit
      // form from and sends it back as `If-Match`, so a save is refused if someone else saved first.
      let etag: string | undefined;
      const meeting = await this.meetingService.getMeetingById(req, uid, 'v1_meeting', {
        access: true,
        includeProject: true,
        onEtag: (value) => {
          etag = value;
        },
      });
      if (etag !== undefined) {
        res.set(HTTP_HEADERS.ETAG, etag);
        // The body is enriched with fields that change without a write to the record (for example host-key
        // visibility), so the revision tag must never let a browser revalidate and reuse an old body.
        res.set(HTTP_HEADERS.CACHE_CONTROL, 'no-store');
      }

      // Log the success
      logger.success(req, 'get_meeting_by_id', startTime, {
        meeting_id: uid,
        project_uid: meeting.project_uid,
        title: meeting.title,
      });

      const userEmail = getEffectiveEmail(req) || '';

      // meeting.organizer is already set by getMeetingById(access: true) above, so no separate
      // organizer FGA check is needed here. The query-service enforces the FGA `host` relation
      // on v1_meeting_host_credentials directly, so an optimistic host-key fetch inside the
      // time window is safe: unauthorized callers get an empty resources array (null returned).
      // Skipping the fetch outside the window avoids a wasted round trip for anyone viewing a
      // meeting far in the future or past — the key would be stripped anyway.
      const withinHostKeyWindow = isWithinHostKeyWindow(meeting);

      // Registrant counts are no longer derived here — the full roster read was purely to derive
      // two integers with no consumer once the join page holds its own roster (GH-1731). Run
      // invited status and host-key fetch in parallel.
      const [meetingWithInvitedStatus, hostKey] = await Promise.all([
        addInvitedStatusToMeeting(req, meeting, userEmail),
        withinHostKeyWindow
          ? this.meetingService.getMeetingHostKey(req, uid).catch((error) => {
              logger.warning(req, 'get_meeting_by_id', 'Failed to fetch host key credentials, continuing without host key', {
                meeting_id: uid,
                err: error,
              });
              return null;
            })
          : Promise.resolve(null),
      ]);

      // Gate the Zoom host key: the query-service enforces FGA `host` on v1_meeting_host_credentials
      // (covering direct co-hosts AND organizer-derived writers/coordinators), so a null return
      // means the caller isn't authorized OR no credentials doc is indexed yet — either way, no
      // key is surfaced. can_view_host_key is derived from a truthy fetch result (LFXV2-2885).
      // organizer is already resolved (getMeetingById(access: true) above), so only the
      // host-key half of applyOrganizerAndHostKeyResult's result is meaningful here.
      applyOrganizerAndHostKeyResult(meetingWithInvitedStatus, {
        organizer: meetingWithInvitedStatus.organizer ?? false,
        canViewHostKey: !!hostKey,
        hostKey: hostKey ?? undefined,
      });

      // The ITX detail payload omits created_by — join back to the live v1_meeting index so
      // the organizer name can be shown. Single meeting keyed on its own UID.
      const [enrichedMeeting] = await enrichMeetingsWithCreatedBy(req, [meetingWithInvitedStatus], (m) => m.id);

      // Send the meeting data to the client
      res.json(enrichedMeeting);
    } catch (error) {
      // Send the error to the next middleware
      next(error);
    }
  }

  /**
   * POST /meetings
   */
  public async createMeeting(req: Request, res: Response, next: NextFunction): Promise<void> {
    const meetingData: CreateMeetingRequest = req.body;
    const startTime = logger.startOperation(req, 'create_meeting', {
      project_uid: meetingData?.project_uid,
      title: meetingData?.title,
      start_time: meetingData?.start_time,
      duration: meetingData?.duration,
      timezone: meetingData?.timezone,
      body_size: JSON.stringify(req.body).length,
    });

    try {
      // Create the meeting
      const meeting = await this.meetingService.createMeeting(req, meetingData);

      // Log the success
      logger.success(req, 'create_meeting', startTime, {
        meeting_id: meeting.id,
        project_uid: meeting.project_uid,
        title: meeting.title,
      });

      // The create echo never carries the host key — the creator reads it via the detail endpoint.
      stripHostKey(meeting);

      // Send the new meeting data to the client
      res.status(201).json(meeting);
    } catch (error) {
      // Send the error to the next middleware
      next(error);
    }
  }

  /**
   * PUT /meetings/:uid
   */
  public async updateMeeting(req: Request, res: Response, next: NextFunction): Promise<void> {
    const { uid } = req.params;
    const meetingData: UpdateMeetingRequest = req.body;
    const startTime = logger.startOperation(req, 'update_meeting', {
      meeting_id: uid,
      project_uid: meetingData?.project_uid,
      start_time: meetingData?.start_time,
      timezone: meetingData?.timezone,
      body_size: JSON.stringify(req.body).length,
    });

    try {
      // Check if the meeting UID is provided
      if (
        !validateUidParameter(uid, req, next, {
          operation: 'update_meeting',
          service: 'meeting_controller',
        })
      ) {
        return;
      }

      // Update the meeting
      const response = await this.meetingService.updateMeeting(req, uid, meetingData, req.get(HTTP_HEADERS.IF_MATCH));

      // Log the success
      logger.success(req, 'update_meeting', startTime, {
        meeting_id: uid,
        status_code: response.status,
      });

      // Forward the upstream status code to the client
      res.status(response.status).send();
    } catch (error) {
      // Send the error to the next middleware
      next(error);
    }
  }

  /**
   * DELETE /meetings/:uid
   *
   * Accepts an optional `{ note }` body; upstream forwards the note with the cancellation.
   */
  public async deleteMeeting(req: Request, res: Response, next: NextFunction): Promise<void> {
    const { uid } = req.params;
    const startTime = logger.startOperation(req, 'delete_meeting', {
      meeting_id: uid,
    });

    try {
      // Check if the meeting UID is provided
      if (
        !validateUidParameter(uid, req, next, {
          operation: 'delete_meeting',
          service: 'meeting_controller',
        })
      ) {
        return;
      }

      const note = MeetingController.readCancelNote(req.body, 'delete_meeting');

      // Delete the meeting
      await this.meetingService.deleteMeeting(req, uid, note);

      // Log the success
      logger.success(req, 'delete_meeting', startTime, {
        meeting_id: uid,
        has_note: !!note,
        status_code: 204,
      });

      // Send the response to the client
      res.status(204).send();
    } catch (error) {
      // Send the error to the next middleware
      next(error);
    }
  }

  /**
   * DELETE /meetings/:uid/occurrences/:occurrenceId
   *
   * Accepts an optional `{ note }` body; upstream includes the note in the cancellation emails to guests.
   */
  public async cancelOccurrence(req: Request, res: Response, next: NextFunction): Promise<void> {
    const { uid, occurrenceId } = req.params;
    const startTime = logger.startOperation(req, 'cancel_occurrence', {
      meeting_id: uid,
      occurrence_id: occurrenceId,
    });

    try {
      // Check if the meeting UID is provided
      if (
        !validateUidParameter(uid, req, next, {
          operation: 'cancel_occurrence',
          service: 'meeting_controller',
        })
      ) {
        return;
      }

      // Check if the occurrence ID is provided
      if (!occurrenceId) {
        const validationError = ServiceValidationError.forField('occurrenceId', 'Occurrence ID is required', {
          operation: 'cancel_occurrence',
          service: 'meeting_controller',
        });

        return next(validationError);
      }

      const note = MeetingController.readCancelNote(req.body, 'cancel_occurrence');

      // Cancel the occurrence
      await this.meetingService.cancelOccurrence(req, uid, occurrenceId, note);

      // Log the success
      logger.success(req, 'cancel_occurrence', startTime, {
        meeting_id: uid,
        occurrence_id: occurrenceId,
        has_note: !!note,
        status_code: 204,
      });

      // Send the response to the client
      res.status(204).send();
    } catch (error) {
      // Send the error to the next middleware
      next(error);
    }
  }

  /**
   * DELETE /meetings/:uid/occurrences/:occurrenceId/following
   *
   * Cancels the occurrence and every later one by ending the series before it; earlier dates stay. Takes no
   * body: the write that ends a series has nowhere to carry a reason.
   */
  public async cancelFollowingOccurrences(req: Request, res: Response, next: NextFunction): Promise<void> {
    const { uid, occurrenceId } = req.params;
    const startTime = logger.startOperation(req, 'cancel_following_occurrences', {
      meeting_id: uid,
      occurrence_id: occurrenceId,
    });

    try {
      if (
        !validateUidParameter(uid, req, next, {
          operation: 'cancel_following_occurrences',
          service: 'meeting_controller',
        })
      ) {
        return;
      }

      if (!occurrenceId) {
        return next(
          ServiceValidationError.forField('occurrenceId', 'Occurrence ID is required', {
            operation: 'cancel_following_occurrences',
            service: 'meeting_controller',
          })
        );
      }

      await this.meetingService.cancelFollowingOccurrences(req, uid, occurrenceId);

      logger.success(req, 'cancel_following_occurrences', startTime, {
        meeting_id: uid,
        occurrence_id: occurrenceId,
        status_code: 204,
      });

      res.status(204).send();
    } catch (error) {
      next(error);
    }
  }

  /**
   * PUT /meetings/:uid/occurrences/:occurrenceId
   *
   * Edits one occurrence of a recurring meeting: its start time and duration, and optionally its title
   * and agenda. No recurrence is forwarded: upstream rejects one here unless `all_following_occurrences`
   * is set, which would widen the change from this occurrence to every later one.
   */
  public async updateOccurrence(req: Request, res: Response, next: NextFunction): Promise<void> {
    const { uid, occurrenceId } = req.params;
    const body = (req.body ?? {}) as Partial<UpdateMeetingOccurrenceRequest>;
    const startTime = logger.startOperation(req, 'update_occurrence', {
      meeting_id: uid,
      occurrence_id: occurrenceId,
    });

    try {
      if (
        !validateUidParameter(uid, req, next, {
          operation: 'update_occurrence',
          service: 'meeting_controller',
        })
      ) {
        return;
      }

      const newStartTime = typeof body.start_time === 'string' ? body.start_time.trim() : '';
      const newStartMs = Date.parse(newStartTime);
      const duration = body.duration;
      const fieldErrors: Record<string, string> = {};

      if (!/^\d+$/.test(occurrenceId ?? '')) {
        fieldErrors['occurrenceId'] = 'Occurrence ID must be a Unix timestamp';
      }

      const startTimeError = this.getOccurrenceStartTimeError(newStartTime, newStartMs, occurrenceId);
      if (startTimeError) {
        fieldErrors['start_time'] = startTimeError;
      }

      if (typeof duration !== 'number' || !Number.isInteger(duration) || duration < MIN_CUSTOM_DURATION || duration > MAX_MEETING_DURATION) {
        fieldErrors['duration'] = `Duration must be a whole number of minutes between ${MIN_CUSTOM_DURATION} and ${MAX_MEETING_DURATION}`;
      }

      const title = typeof body.title === 'string' ? body.title.trim() : body.title;
      if (title !== undefined && (typeof title !== 'string' || title.length === 0)) {
        fieldErrors['title'] = 'Title must be a non-empty string';
      }

      // Upstream drops an empty agenda, so an empty value would report success and change nothing.
      const description = typeof body.description === 'string' ? body.description.trim() : body.description;
      if (description !== undefined && (typeof description !== 'string' || description.length === 0 || description.length > MEETING_AGENDA_MAX_LENGTH)) {
        fieldErrors['description'] = `Agenda must be between 1 and ${MEETING_AGENDA_MAX_LENGTH} characters`;
      }

      if (Object.keys(fieldErrors).length > 0) {
        return next(
          ServiceValidationError.fromFieldErrors(fieldErrors, 'Occurrence update validation failed', {
            operation: 'update_occurrence',
            service: 'meeting_controller',
            path: req.path,
          })
        );
      }

      const normalizedStartTime = new Date(newStartMs).toISOString();
      await this.meetingService.updateOccurrence(
        req,
        uid,
        occurrenceId,
        {
          start_time: normalizedStartTime,
          duration: duration as number,
          ...(title !== undefined && { title: title as string }),
          ...(description !== undefined && { description: description as string }),
        },
        req.get(HTTP_HEADERS.IF_MATCH)
      );

      logger.success(req, 'update_occurrence', startTime, {
        meeting_id: uid,
        occurrence_id: occurrenceId,
        start_time: normalizedStartTime,
        duration,
        title_changed: title !== undefined,
        agenda_changed: description !== undefined,
        status_code: 204,
      });

      res.status(204).send();
    } catch (error) {
      next(error);
    }
  }

  /**
   * GET /meetings/:uid/registrants
   *
   * `include_committee=true` opts into the same committee enrichment `getMyMeetingRegistrants`
   * applies, so callers that render group attribution (the meeting composer's Guests list, and the
   * registrants display's group filter) get `committee_name` / `committee_role` /
   * `committee_category` / `committee_voting_status` / `committee_appointed_by` populated, and get
   * `committee_uid` normalized from the upstream v1 SFID to the v2 UID. It stays opt-in because it
   * costs a per-committee details + members fan-out — to the committee service, not upstream — that
   * the plain registrant listing has no use for.
   */
  public async getMeetingRegistrants(req: Request, res: Response, next: NextFunction): Promise<void> {
    const { uid } = req.params;
    const { include_rsvp, fail_on_partial, committee_uid, include_committee, rsvp_scope } = req.query;
    const includeRsvp = include_rsvp === 'true';
    const allDatesOnly = rsvp_scope === 'all';
    const includeCommittee = include_committee === 'true';
    const occurrenceId = getStringQueryParam(req, 'occurrence_id')?.trim() || undefined;
    const failOnPartial = fail_on_partial === 'true';
    const committeeUid = typeof committee_uid === 'string' && committee_uid.length > 0 ? committee_uid : undefined;

    const startTime = logger.startOperation(req, 'get_meeting_registrants', {
      meeting_id: uid,
      include_rsvp: includeRsvp,
      include_committee: includeCommittee,
      occurrence_id: occurrenceId,
      fail_on_partial: failOnPartial,
      committee_id: committeeUid,
    });

    try {
      // Check if the meeting UID is provided
      if (
        !validateUidParameter(uid, req, next, {
          operation: 'get_meeting_registrants',
          service: 'meeting_controller',
        })
      ) {
        return;
      }

      // `fail_on_partial` asks for a *complete* roster, which requires stricter business-logic
      // authorization than the tolerant listing — both strict paths are authorized in MeetingService
      // per the three-file pattern (docs/reviews/backend-checklist.md), never taken on the caller's
      // word. The query-service FGA filtering applies to all paths, but complete-roster workflows
      // enforce additional constraints: scoped to a committee it is the "import registrants" flow
      // with its own rules and size cap; unscoped it is the composer's Guests section, which
      // requires the organizer relation. The tolerant listing — the one that may come back short —
      // reads on the caller's own bearer token, but only after `canViewMeetingRoster`: query-service
      // FGA lets anyone who can view the meeting list its registrants, which is wider than who may
      // see the guests.
      let registrants: MeetingRegistrant[];
      if (failOnPartial && committeeUid) {
        registrants = await this.meetingService.getAuthorizedRegistrantsForImport(req, uid, committeeUid);
      } else if (failOnPartial) {
        registrants = await this.meetingService.getAuthorizedCompleteRegistrants(req, uid, includeRsvp, occurrenceId, allDatesOnly);
      } else if (await this.canViewRosterOrHide(req, uid, 'get_meeting_registrants')) {
        registrants = await this.meetingService.getMeetingRegistrants(req, uid, includeRsvp, occurrenceId, failOnPartial, undefined, undefined, allDatesOnly);
      } else {
        logger.success(req, 'get_meeting_registrants', startTime, { meeting_id: uid, roster_hidden: true, registrant_count: 0 });
        res.json([]);
        return;
      }

      // Enrichment needs the meeting's committees as the source of truth for the v1↔v2 mapping.
      // A failed meeting fetch degrades to unenriched rows rather than failing the whole listing.
      //
      // Authorized first, and only on the tolerant branch: group attribution says which committee a
      // registrant sits on, which the branches above have already established the caller may see
      // — both authorize before they read. The tolerant listing has not: `canViewMeetingRoster` also
      // admits invitees of meetings that share their guests. Group attribution adds
      // committee-membership data that goes beyond the guest list, so without this an invitee replaying
      // this URL with `include_committee=true` would receive committee attribution they aren't
      // entitled to. The
      // check sits inside the try on the same reasoning as the fetch below — this listing's
      // contract is that it may come back short, not that it errors — so a denial, and an
      // organizer check that could not be resolved, both leave the rows unenriched.
      let payload = registrants;
      if (includeCommittee && registrants.length > 0) {
        try {
          if (!failOnPartial) {
            await this.meetingService.assertCommitteeAttributionAllowed(req, uid);
          }

          const meeting = await this.meetingService.getMeetingById(req, uid);
          payload = await this.enrichCommitteeRegistrants(req, meeting, registrants);
        } catch (error) {
          logger.warning(req, 'get_meeting_registrants', 'Committee enrichment unavailable, returning unenriched registrants', {
            meeting_id: uid,
            err: error,
          });
        }
      }

      logger.success(req, 'get_meeting_registrants', startTime, {
        meeting_id: uid,
        registrant_count: payload.length,
        include_rsvp: includeRsvp,
        include_committee: includeCommittee,
      });

      // Send the registrants data to the client
      res.json(payload);
    } catch (error) {
      // Send the error to the next middleware
      next(error);
    }
  }

  /**
   * GET /meetings/:uid/my-meeting-registrants
   * Retrieves registrants for a meeting when the authenticated user is one of its registrants or
   * organizers. A registrant who is not an organizer gets `[]` unless `show_meeting_attendees` is on
   * and the meeting is not Board (`isMeetingAttendeeListShared`; restricted meetings share once opted in).
   * `preview=true` serves avatar previews: it tolerates a partial roster and skips committee enrichment.
   */
  public async getMyMeetingRegistrants(req: Request, res: Response, next: NextFunction): Promise<void> {
    const { uid } = req.params;
    const { include_rsvp, preview, rsvp_scope } = req.query;
    const includeRsvp = include_rsvp === 'true';
    const allDatesOnly = rsvp_scope === 'all';
    const isPreview = preview === 'true';
    const occurrenceId = getStringQueryParam(req, 'occurrence_id')?.trim() || undefined;

    const startTime = logger.startOperation(req, 'get_my_meeting_registrants', {
      meeting_id: uid,
      include_rsvp: includeRsvp,
      occurrence_id: occurrenceId,
      preview: isPreview,
    });

    try {
      // Check if the meeting UID is provided
      if (
        !validateUidParameter(uid, req, next, {
          operation: 'get_my_meeting_registrants',
          service: 'meeting_controller',
        })
      ) {
        return;
      }

      // Step 1: Resolve the caller's identity up front. The registrant gate check below matches by
      // email or username, the rule `isUserInvitedToMeeting` and `canViewMeetingRoster` use, so a
      // caller shown as invited is never refused as a non-registrant here.
      const userEmail = getEffectiveEmail(req) || undefined;
      const username = (await getUsernameFromAuth(req)) ?? undefined;

      logger.debug(req, 'get_my_meeting_registrants', 'Checking user authentication', {
        meeting_id: uid,
        has_email: !!userEmail,
        has_username: !!username,
      });

      if (!userEmail && !username) {
        logger.success(req, 'get_my_meeting_registrants', startTime, {
          meeting_id: uid,
          no_identity: true,
          registrant_count: 0,
        });
        res.json([]);
        return;
      }

      // Step 2: Fetch the meeting and run the registrant gate check in parallel — the gate check
      // depends only on uid + caller identity, not on the meeting payload, so it needn't wait for
      // the meeting fetch. The gate check runs under an M2M token (captured via `m2mToken`, not by
      // mutating req.bearerToken) so it isn't gated by the caller's own FGA relations.
      logger.debug(req, 'get_my_meeting_registrants', 'Fetching meeting and registrant gate check in parallel', { meeting_id: uid });
      let m2mToken = '';
      const [meeting, userRegistrantCheck] = await Promise.all([
        this.meetingService.getMeetingById(req, uid, 'v1_meeting', { access: true }),
        generateM2MToken(req).then((token) => {
          m2mToken = token;
          return this.meetingService.getMeetingRegistrantsForUser(req, uid, userEmail, username, token);
        }),
      ]);

      if (!meeting) {
        logger.success(req, 'get_my_meeting_registrants', startTime, {
          meeting_id: uid,
          meeting_not_found: true,
          registrant_count: 0,
        });
        res.json([]);
        return;
      }

      logger.debug(req, 'get_my_meeting_registrants', 'User registrant check complete', {
        meeting_id: uid,
        user_email: userEmail,
        registrant_count: userRegistrantCheck.length,
      });

      // Step 3: If user is not a registrant, check if they are an organizer
      if (userRegistrantCheck.length === 0 && !meeting.organizer) {
        logger.success(req, 'get_my_meeting_registrants', startTime, {
          meeting_id: uid,
          user_email: userEmail,
          is_registrant: false,
          is_organizer: false,
          registrant_count: 0,
        });
        res.json([]);
        return;
      }

      // The roster below is read with an M2M token, so this is the only place the meeting's
      // attendee-visibility setting can be enforced: a registrant sees the other guests only when
      // the organizer chose to share them.
      if (!meeting.organizer && !isMeetingAttendeeListShared(meeting)) {
        logger.success(req, 'get_my_meeting_registrants', startTime, {
          meeting_id: uid,
          is_registrant: true,
          is_organizer: false,
          attendees_hidden: true,
          registrant_count: 0,
        });
        res.json([]);
        return;
      }

      // Step 4: User is a registrant or organizer, fetch all registrants using the M2M token —
      // passed via ApiRequestOptions.bearerToken (not a req.bearerToken mutation) so it can't race
      // against the caller's own token on a shared req.
      logger.debug(req, 'get_my_meeting_registrants', 'Fetching registrants with M2M token', {
        meeting_id: uid,
        user_email: userEmail,
        include_rsvp: includeRsvp,
        has_m2m_token: !!m2mToken,
      });

      // The join page treats this roster's length as an authoritative denominator (GH-1731) —
      // a partial query-service page failure must surface as an error, not a silently truncated list.
      // A preview only draws a few faces and a "+N", so a short roster beats an empty one there.
      const registrants = await this.meetingService.getMeetingRegistrants(
        req,
        uid,
        includeRsvp,
        occurrenceId,
        !isPreview,
        undefined,
        { bearerToken: m2mToken },
        allDatesOnly
      );

      if (isPreview) {
        logger.success(req, 'get_my_meeting_registrants', startTime, {
          meeting_id: uid,
          preview: true,
          registrant_count: registrants.length,
          include_rsvp: includeRsvp,
        });
        res.json(registrants);
        return;
      }

      logger.debug(req, 'get_my_meeting_registrants', 'Fetched all registrants, enriching committee data', {
        meeting_id: uid,
        registrant_count: registrants.length,
      });

      // Enrich committee registrant data with committee details and member info, under the M2M
      // token — passed via ApiRequestOptions.bearerToken (not a req.bearerToken mutation), same
      // race-free mechanism used for the registrant fan-out above (#1903).
      //
      // Enrichment degrades to unenriched rows rather than failing the listing, matching
      // `getMeetingRegistrants` — group attribution is decoration, and `resolveV2ToV1CommitteeMappings`
      // goes over NATS, so a transient committee-service problem shouldn't cost the caller the guest
      // list. The interface docstring on `MeetingRegistrant.committee_uid` promises this on both paths.
      //
      // Organizers only. Group attribution says which committee each guest sits on, with their role
      // and voting status, which is committee membership rather than the guest list, so a guest of a
      // meeting that shares its list gets the plain roster — the rule `getMeetingRegistrants` applies
      // through `assertCommitteeAttributionAllowed`. `meeting.organizer` is that same organizer check,
      // already resolved server-side by the access-checked meeting fetch above.
      let enrichedRegistrants: MeetingRegistrant[] = registrants;
      if (meeting.organizer) {
        try {
          enrichedRegistrants = await this.enrichCommitteeRegistrants(req, meeting, registrants, m2mToken);
        } catch (error) {
          logger.warning(req, 'get_my_meeting_registrants', 'Committee enrichment failed, returning unenriched registrants', {
            meeting_id: uid,
            err: error,
          });
        }
      }

      logger.success(req, 'get_my_meeting_registrants', startTime, {
        meeting_id: uid,
        user_email: userEmail,
        is_registrant: userRegistrantCheck.length > 0,
        is_organizer: meeting.organizer,
        registrant_count: enrichedRegistrants.length,
        include_rsvp: includeRsvp,
      });

      // Send the registrants data to the client
      res.json(enrichedRegistrants);
    } catch (error) {
      // Send the error to the next middleware
      next(error);
    }
  }

  /**
   * POST /meetings/:uid/registrants
   * @description Adds one or more registrants with partial success support. Partial success covers
   * upstream failures only — a per-item 207 says "this row was attempted and upstream refused it".
   * Client-shape validation is all-or-nothing and answers 400 before anything is attempted: a body
   * with a malformed row is a client bug the client is going to fix and resend, and creating the
   * other rows first would make that resend duplicate every one of them.
   */
  public async addMeetingRegistrants(req: Request, res: Response, next: NextFunction): Promise<void> {
    const { uid } = req.params;
    // Shape-guarded for the same reason as `updateMeetingRegistrants`: this runs outside the `try`,
    // so a non-array body would throw before any log line exists to explain it. The raw entries are
    // kept because the mapping below adds `meeting_id` to every one of them, which is enough to make
    // even `[null]` look like a registrant — the `registrants.email` check inside the `try` judges the
    // raw entry instead. Spreading `null` is legal, so this cannot throw on a null element.
    const rawRegistrants: (CreateMeetingRegistrantRequest | null | undefined)[] = Array.isArray(req.body) ? req.body : [];
    const registrantData: CreateMeetingRegistrantRequest[] = rawRegistrants.map((registrant) => ({
      ...registrant,
      meeting_id: uid,
    })) as CreateMeetingRegistrantRequest[];

    const startTime = logger.startOperation(req, 'add_meeting_registrants', {
      meeting_id: uid,
      registrant_count: registrantData.length,
      // `request_content_length`, not `body_size`: the sibling operations in this file log `body_size`
      // by re-serializing `req.body`, and that is a different measurement — a gzipped or chunked
      // request makes the two disagree. The two batch endpoints are the ones most likely to carry a
      // body near the 15mb JSON limit, so they read the header instead of allocating a second copy of
      // it. The name is qualified because a bare `content_length` is already three other things in
      // this codebase — a raw header string, an upstream *response* Content-Length, and a character
      // count — and none of them can be aggregated with this one.
      request_content_length: MeetingController.readContentLength(req),
    });

    try {
      // Check if the meeting UID is provided
      if (!uid) {
        const validationError = ServiceValidationError.forField('uid', 'Meeting UID is required', {
          operation: 'add_meeting_registrants',
          service: 'meeting_controller',
          path: req.path,
        });

        next(validationError);
        return;
      }

      // Check if the registrants data is provided and is an array
      if (!Array.isArray(registrantData) || !registrantData.length) {
        // Create a validation error
        const validationError = ServiceValidationError.forField('registrants', 'No registrants provided', {
          operation: 'add_meeting_registrants',
          service: 'meeting_controller',
          path: req.path,
        });

        // Send the validation error to the next middleware
        next(validationError);
        return;
      }

      // Each item becomes one upstream write, so the array length is capped before anything is
      // attempted — see MEETING_REGISTRANT_BATCH_MAX.
      if (registrantData.length > MEETING_REGISTRANT_BATCH_MAX) {
        const validationError = ServiceValidationError.forField(
          'registrants',
          `At most ${MEETING_REGISTRANT_BATCH_MAX} registrants can be processed per request`,
          {
            operation: 'add_meeting_registrants',
            service: 'meeting_controller',
            path: req.path,
          }
        );

        next(validationError);
        return;
      }

      // `email` is the only identity a not-yet-created registrant has — it's what
      // `createBatchResponse` passes to `getIdentifier` for the per-failure log line, so without it a
      // failure is logged against `undefined` and can't be traced back to a row. (Three more fields
      // are non-optional on `CreateMeetingRegistrantRequest`, but `meeting_id` is supplied here from
      // the path and upstream requires none of them, so only `email` is checked.) Judged on the raw
      // entries, since the mapping above already gave every one of them a `meeting_id` —
      // `toUpstreamRegistrantBody` deletes that again, so `[null]` and `[{}]` used to clear every
      // check and send upstream a create with a literal `{}` body.
      if (rawRegistrants.some((registrant) => typeof registrant?.email !== 'string' || registrant.email.trim().length === 0)) {
        const validationError = ServiceValidationError.forField('registrants.email', 'One or more registrants are missing an email address', {
          operation: 'add_meeting_registrants',
          service: 'meeting_controller',
          path: req.path,
        });

        next(validationError);
        return;
      }

      // Group-added guests arrive carrying the v2 committee UID the picker works in; upstream
      // owns the v2→v1 translation internally and derives `type: 'committee'` from the field once
      // translated. The meeting is loaded first so a UID that isn't one of this meeting's own
      // committees can be stripped — the client is the only source of that field, and nothing
      // downstream re-checks it.
      const hasCommitteeAttribution = registrantData.some((registrant: CreateMeetingRegistrantRequest) => !!registrant.committee_uid);
      const meetingCommittees = hasCommitteeAttribution ? await this.getMeetingCommittees(req, uid) : { names: new Map<string, string | undefined>() };
      const { registrants: resolvedRegistrants, withoutGroup } = await this.resolveRegistrantCommitteeUids(req, registrantData, meetingCommittees.names);

      // Process registrants with fail-fast for 403 errors
      // This will stop the processing if a 403 error is encountered
      const { results, shouldReturn } = await this.processRegistrantOperations(req, next, 'add_meeting_registrants', uid, resolvedRegistrants, (registrant) =>
        this.meetingService.addMeetingRegistrant(req, registrant)
      );

      // If the processing should return, return
      if (shouldReturn) return;

      // Create batch response
      const batchResponse = this.createBatchResponse(results, registrantData, req, startTime, 'add_meeting_registrants', uid, (registrant) => registrant.email);

      // Tell the organizer which guests landed without their group. Only guests that were actually
      // added count: a failed row is already reported in `failures`. `results` is index-aligned with
      // the registrants that were sent, and `withoutGroup` carries that same index.
      const addedWithoutGroup = withoutGroup.filter((guest) => results[guest.index]?.status === 'fulfilled');
      const guestsWithoutGroup: GuestWithoutGroup[] = addedWithoutGroup.map((guest) => ({
        email: guest.email,
        committee_uid: guest.committee_uid,
        ...(guest.committee_name ? { committee_name: guest.committee_name } : {}),
      }));

      if (addedWithoutGroup.length > 0) {
        batchResponse.without_group = guestsWithoutGroup;

        // One stable message per occurrence so the count of affected meetings can be read straight off
        // the logs. Every field comes from `addedWithoutGroup`, so a guest whose add failed (and the group
        // only they picked) never shows up here. Group UIDs are logged only where the server confirmed them
        // (the lookup answered "no v1 counterpart"); a `not_in_meeting` UID is unvalidated client content,
        // so it is counted.
        const noV1Mapping = addedWithoutGroup.filter((guest) => guest.reason === 'no_v1_mapping');
        logger.warning(req, 'add_meeting_registrants', 'Guests added without their group', {
          meeting_id: uid,
          project_uid: meetingCommittees.projectUid,
          guest_count: addedWithoutGroup.length,
          no_v1_mapping_count: noV1Mapping.length,
          not_in_meeting_count: addedWithoutGroup.length - noV1Mapping.length,
          group_uids: [...new Set(noV1Mapping.map((guest) => guest.committee_uid))],
        });
      }

      // Log the success
      logger.success(req, 'add_meeting_registrants', startTime, {
        meeting_id: uid,
        total_count: registrantData.length,
        successful_count: batchResponse.summary.successful,
        failed_count: batchResponse.summary.failed,
      });

      // Set the status code based on the results
      let statusCode = 201; // Created - all successful
      if (batchResponse.summary.failed > 0) {
        if (batchResponse.summary.successful > 0) {
          statusCode = 207; // Multi-Status - partial success
        } else {
          statusCode = 400; // Bad Request - all failed
        }
      }

      // Send the batch response to the client
      res.status(statusCode).json(batchResponse);
    } catch (error) {
      // Send the error to the next middleware
      next(error);
    }
  }

  /**
   * PUT /meetings/:uid/registrants
   * @description Updates one or more registrants with partial success support. As on the create path,
   * partial success covers upstream failures only; a body with a malformed row answers 400 before
   * anything is attempted, so the client's fix-and-resend re-applies the whole batch rather than
   * re-applying the rows that already landed.
   */
  public async updateMeetingRegistrants(req: Request, res: Response, next: NextFunction): Promise<void> {
    const { uid } = req.params;
    // `Array.isArray` rather than `req.body?.map`, and `update?.changes` rather than `update.changes`:
    // this runs before `startOperation` and outside the `try`, so a throw here escapes the handler as
    // an unhandled rejection with no log line at all. The declared types are a compile-time guarantee
    // only — a client can PUT `{}` or `[{ "uid": "x" }]` past them. `{}` yields an empty list, which
    // the "No registrants provided" check below answers with a 400; entries that carry a UID but no
    // usable `changes` are caught by the third check, since by then every mapped `changes` looks
    // non-empty because of the `meeting_id` added here.
    const rawUpdates: ({ uid: string; changes?: UpdateMeetingRegistrantRequest } | null | undefined)[] = Array.isArray(req.body) ? req.body : [];
    // `uid` is read off the entry rather than spread, and defaulted to `''` rather than left
    // `undefined`: a `null` entry has no `uid` at all, and the "missing UID" check below is what
    // rejects it. Defaulting keeps that the single place the requirement is enforced, instead of
    // splitting it between a type assertion here and a runtime check there.
    const updateData: { uid: string; changes: UpdateMeetingRegistrantRequest }[] = rawUpdates.map((update) => ({
      uid: update?.uid ?? '',
      changes: {
        ...MeetingController.stripCommitteeUid(update?.changes),
        meeting_id: uid,
      },
    }));

    const startTime = logger.startOperation(req, 'update_meeting_registrants', {
      meeting_id: uid,
      registrant_count: updateData.length,
      // `request_content_length`, not `body_size`: the sibling operations in this file log `body_size`
      // by re-serializing `req.body`, and that is a different measurement — a gzipped or chunked
      // request makes the two disagree. The two batch endpoints are the ones most likely to carry a
      // body near the 15mb JSON limit, so they read the header instead of allocating a second copy of
      // it. The name is qualified because a bare `content_length` is already three other things in
      // this codebase — a raw header string, an upstream *response* Content-Length, and a character
      // count — and none of them can be aggregated with this one.
      request_content_length: MeetingController.readContentLength(req),
    });

    try {
      // Check if the meeting UID is provided
      if (!uid) {
        const validationError = ServiceValidationError.forField('uid', 'Meeting UID is required', {
          operation: 'update_meeting_registrants',
          service: 'meeting_controller',
          path: req.path,
        });

        next(validationError);
        return;
      }

      // Check if the update data is provided and is an array
      if (!Array.isArray(updateData) || !updateData.length) {
        const validationError = ServiceValidationError.forField('registrants', 'No registrants provided', {
          operation: 'update_meeting_registrants',
          service: 'meeting_controller',
          path: req.path,
        });

        next(validationError);
        return;
      }

      // Each item becomes one upstream write, so the array length is capped before anything is
      // attempted — see MEETING_REGISTRANT_BATCH_MAX.
      if (updateData.length > MEETING_REGISTRANT_BATCH_MAX) {
        const validationError = ServiceValidationError.forField(
          'registrants',
          `At most ${MEETING_REGISTRANT_BATCH_MAX} registrants can be processed per request`,
          {
            operation: 'update_meeting_registrants',
            service: 'meeting_controller',
            path: req.path,
          }
        );

        next(validationError);
        return;
      }

      // Check if the registrant UIDs are provided
      if (updateData.some((update) => !update.uid)) {
        const validationError = ServiceValidationError.forField('registrants.uid', 'One or more registrants are missing UID', {
          operation: 'update_meeting_registrants',
          service: 'meeting_controller',
          path: req.path,
        });

        next(validationError);
        return;
      }

      // Check that every entry actually asks for a change — measured against what survives the
      // outbound mapper, not against the raw key count. Judged on `rawUpdates`, not `updateData`:
      // the mapping above adds `meeting_id` to every `changes`, so by then even `[{ "uid": "x" }]`
      // looks like a change. Left unguarded it cleared all three checks and sent upstream a
      // `PUT .../registrants/x` with a literal `{}` body — an empty write whose field semantics are
      // ITX's to define, and the client got `{ meeting_id }` echoed back as the "updated" registrant.
      if (rawUpdates.some((update) => !MeetingController.hasRegistrantChanges(update?.changes))) {
        const validationError = ServiceValidationError.forField('registrants.changes', 'One or more registrants have no changes to apply', {
          operation: 'update_meeting_registrants',
          service: 'meeting_controller',
          path: req.path,
        });

        next(validationError);
        return;
      }

      // Process updates with fail-fast for 403 errors
      const { results, shouldReturn } = await this.processRegistrantOperations(req, next, 'update_meeting_registrants', uid, updateData, (update) =>
        this.meetingService.updateMeetingRegistrant(req, uid, update.uid, update.changes)
      );

      // If the processing should return, return
      if (shouldReturn) return;

      // Create the batch response
      const batchResponse = this.createBatchResponse(results, updateData, req, startTime, 'update_meeting_registrants', uid, (update) => update.uid);

      // Log the success
      logger.success(req, 'update_meeting_registrants', startTime, {
        meeting_id: uid,
        total_count: updateData.length,
        successful_count: batchResponse.summary.successful,
        failed_count: batchResponse.summary.failed,
      });

      // Set the status code based on the results
      let statusCode = 200; // OK - all successful
      if (batchResponse.summary.failed > 0) {
        if (batchResponse.summary.successful > 0) {
          statusCode = 207; // Multi-Status - partial success
        } else {
          statusCode = 400; // Bad Request - all failed
        }
      }

      // Send the batch response to the client
      res.status(statusCode).json(batchResponse);
    } catch (error) {
      // Send the error to the next middleware
      next(error);
    }
  }

  /**
   * DELETE /meetings/:uid/registrants/self
   * @description Removes the authenticated user as a registrant of the meeting. The caller's registrant
   * records are resolved server-side and the delete runs under the user's own token; the M2M token is
   * used only for the registrant lookup, after the caller's identity has been resolved from their session.
   * An optional registrant_id query includes a saved UID before indexing; upstream still verifies its ownership and meeting.
   * The optional removal-source header only labels the log entries; an unrecognised value is logged as `unknown`.
   */
  public async removeMyMeetingRegistration(req: Request, res: Response, next: NextFunction): Promise<void> {
    const { uid } = req.params;
    const source = MEETING_REMOVAL_SOURCES.find((known) => known === req.get(MEETING_REMOVAL_SOURCE_HEADER)) ?? 'unknown';

    const startTime = logger.startOperation(req, 'remove_my_meeting_registration', { meeting_id: uid, source });

    try {
      if (
        !validateUidParameter(uid, req, next, {
          operation: 'remove_my_meeting_registration',
          service: 'meeting_controller',
        })
      ) {
        return;
      }

      const rawRegistrantUid = req.query['registrant_id'];
      if (rawRegistrantUid !== undefined && (typeof rawRegistrantUid !== 'string' || !rawRegistrantUid.trim())) {
        next(
          ServiceValidationError.forField('registrant_id', 'Registrant ID must be a non-empty string', {
            operation: 'remove_my_meeting_registration',
            service: 'meeting_controller',
            path: req.path,
          })
        );
        return;
      }
      const registrantUid = typeof rawRegistrantUid === 'string' ? rawRegistrantUid.trim() : undefined;

      const userEmail = getEffectiveEmail(req) || undefined;
      const username = (await getUsernameFromAuth(req)) ?? undefined;

      if (!userEmail && !username) {
        next(
          ServiceValidationError.forField('user', 'Unable to determine your identity', {
            operation: 'remove_my_meeting_registration',
            service: 'meeting_controller',
            path: req.path,
          })
        );
        return;
      }

      const m2mToken = await generateM2MToken(req);
      const result = await this.meetingService.removeMeetingRegistrantSelf(req, uid, userEmail, username, m2mToken, registrantUid);

      logger.success(req, 'remove_my_meeting_registration', startTime, {
        meeting_id: uid,
        source,
        removed_registrant_ids: result.removed_registrant_ids,
        removed_count: result.removed_registrant_ids.length,
        remaining_count: result.remaining_registrant_ids.length,
      });

      res.status(200).json(result);
    } catch (error) {
      next(error);
    }
  }

  /**
   * POST /meetings/:uid/registrants/self/resend
   * @description Resends the meeting invitation to the authenticated user's own registrant record. The registrant
   * is resolved server-side and the resend runs under the user's own token; the M2M token is used only for the
   * registrant lookup, after the caller's identity has been resolved from their session. Upstream verifies the
   * registrant belongs to the caller. The optional body `occurrence_id` names the occurrence the caller is viewing,
   * so the registrant row that fits it is chosen; it only ever picks among the caller's own rows, so anything but a
   * non-empty string is treated as absent rather than refused.
   */
  public async resendMyMeetingInvitation(req: Request, res: Response, next: NextFunction): Promise<void> {
    const { uid } = req.params;

    const startTime = logger.startOperation(req, 'resend_my_meeting_invitation', { meeting_id: uid });

    try {
      if (
        !validateUidParameter(uid, req, next, {
          operation: 'resend_my_meeting_invitation',
          service: 'meeting_controller',
        })
      ) {
        return;
      }

      const userEmail = getEffectiveEmail(req) || undefined;
      const username = (await getUsernameFromAuth(req)) ?? undefined;

      if (!userEmail && !username) {
        next(
          ServiceValidationError.forField('user', 'Unable to determine your identity', {
            operation: 'resend_my_meeting_invitation',
            service: 'meeting_controller',
            path: req.path,
          })
        );
        return;
      }

      const bodyOccurrenceId: unknown = req.body?.occurrence_id;
      const occurrenceId = typeof bodyOccurrenceId === 'string' && bodyOccurrenceId.trim() ? bodyOccurrenceId.trim() : undefined;

      const m2mToken = await generateM2MToken(req);
      const registrantId = await this.meetingService.resendMeetingInvitationSelf(req, uid, userEmail, username, m2mToken, occurrenceId);

      logger.success(req, 'resend_my_meeting_invitation', startTime, {
        meeting_id: uid,
        registrant_id: registrantId,
        occurrence_id: occurrenceId,
      });

      res.status(200).json({ message: 'Invitation resent successfully' });
    } catch (error) {
      next(error);
    }
  }

  /**
   * DELETE /meetings/:uid/registrants
   * @description Deletes one or more registrants with partial success support
   */
  public async deleteMeetingRegistrants(req: Request, res: Response, next: NextFunction): Promise<void> {
    const { uid } = req.params;
    const registrantsUid: string[] = req.body || [];

    const startTime = logger.startOperation(req, 'delete_meeting_registrants', {
      meeting_id: uid,
      // The body isn't validated yet, so a string or object must not be counted by its .length.
      registrant_count: Array.isArray(registrantsUid) ? registrantsUid.length : 0,
      // Read from the header rather than re-serializing a body that hasn't been validated yet — same
      // field as the add and update batch endpoints.
      request_content_length: MeetingController.readContentLength(req),
    });

    try {
      // Check if the meeting UID is provided
      if (!uid) {
        const validationError = ServiceValidationError.forField('uid', 'Meeting UID is required', {
          operation: 'delete_meeting_registrants',
          service: 'meeting_controller',
          path: req.path,
        });

        next(validationError);
        return;
      }

      // Check if the registrant UIDs are provided (non-array bodies are rejected by the next check)
      if (Array.isArray(registrantsUid) && !registrantsUid.length) {
        const validationError = ServiceValidationError.forField('registrantUids', 'Empty registrant UIDs array', {
          operation: 'delete_meeting_registrants',
          service: 'meeting_controller',
          path: req.path,
        });

        next(validationError);
        return;
      }

      // Check if the registrant UIDs are provided and is an array
      if (!Array.isArray(registrantsUid) || !registrantsUid.length || !req.body.every((item: string) => typeof item === 'string')) {
        const validationError = ServiceValidationError.forField('registrantUids', 'Array of registrant UIDs is required', {
          operation: 'delete_meeting_registrants',
          service: 'meeting_controller',
          path: req.path,
        });

        next(validationError);
        return;
      }

      // Each item becomes one upstream write, so the array length is capped before anything is
      // attempted — see MEETING_REGISTRANT_BATCH_MAX.
      if (registrantsUid.length > MEETING_REGISTRANT_BATCH_MAX) {
        const validationError = ServiceValidationError.forField(
          'registrantUids',
          `At most ${MEETING_REGISTRANT_BATCH_MAX} registrants can be processed per request`,
          {
            operation: 'delete_meeting_registrants',
            service: 'meeting_controller',
            path: req.path,
          }
        );

        next(validationError);
        return;
      }

      // Process deletions with fail-fast for 403 errors
      // This will stop the processing if a 403 error is encountered
      const { results, shouldReturn } = await this.processRegistrantOperations(req, next, 'delete_meeting_registrants', uid, registrantsUid, (registrantUid) =>
        this.meetingService.deleteMeetingRegistrant(req, uid, registrantUid).then(() => registrantUid)
      );

      // If the processing should return, return
      if (shouldReturn) return;

      // Create the batch response
      const batchResponse = this.createBatchResponse(
        results,
        registrantsUid,
        req,
        startTime,
        'delete_meeting_registrants',
        uid,
        (registrantUid) => registrantUid
      );

      // Log the success
      logger.success(req, 'delete_meeting_registrants', startTime, {
        meeting_id: uid,
        total_count: registrantsUid.length,
        successful_count: batchResponse.summary.successful,
        failed_count: batchResponse.summary.failed,
      });

      // Set the status code based on the results
      let statusCode = 200; // OK - all successful
      if (batchResponse.summary.failed > 0) {
        if (batchResponse.summary.successful > 0) {
          statusCode = 207; // Multi-Status - partial success
        } else {
          statusCode = 400; // Bad Request - all failed
        }
      }

      // Send the batch response to the client
      res.status(statusCode).json(batchResponse);
    } catch (error) {
      // Send the error to the next middleware
      next(error);
    }
  }

  /**
   * POST /meetings/:uid/registrants/:registrantId/resend
   */
  public async resendMeetingInvitation(req: Request, res: Response, next: NextFunction): Promise<void> {
    const { uid, registrantId } = req.params;
    const startTime = logger.startOperation(req, 'resend_meeting_invitation', {
      meeting_id: uid,
      registrant_id: registrantId,
    });

    try {
      // Validate meeting ID parameter
      if (!uid) {
        const validationError = ServiceValidationError.forField('uid', 'Meeting ID is required', {
          operation: 'resend_meeting_invitation',
          service: 'meeting_controller',
          path: req.path,
        });

        next(validationError);
        return;
      }

      // Validate registrant ID parameter
      if (!registrantId) {
        const validationError = ServiceValidationError.forField('registrantId', 'Registrant ID is required', {
          operation: 'resend_meeting_invitation',
          service: 'meeting_controller',
          path: req.path,
        });

        next(validationError);
        return;
      }

      // Call the meeting service to resend the invitation
      await this.meetingService.resendMeetingInvitation(req, uid, registrantId);

      // Log the success
      logger.success(req, 'resend_meeting_invitation', startTime, {
        meeting_id: uid,
        registrant_id: registrantId,
      });

      // Send success response
      res.status(200).json({
        message: 'Invitation resent successfully',
      });
    } catch (error) {
      // Send the error to the next middleware
      next(error);
    }
  }

  /**
   * POST /meetings/:uid/messages
   *
   * An organizer emails the meeting's guests (#6840): the audience the body selects, or with
   * `test` one copy to the organizer. Organizer-only; see `MeetingMessageService.sendMeetingMessage`.
   */
  public async sendMeetingMessage(req: Request, res: Response, next: NextFunction): Promise<void> {
    const { uid } = req.params;
    const startTime = logger.startOperation(req, 'send_meeting_message', { meeting_id: uid });

    if (!validateUidParameter(uid, req, next, { operation: 'send_meeting_message', service: 'meeting_controller' })) {
      return;
    }

    try {
      const request = parseSendMeetingMessageRequest(req.body, { operation: 'send_meeting_message', path: req.path });
      const result = await this.meetingMessageService.sendMeetingMessage(req, uid, request);

      logger.success(req, 'send_meeting_message', startTime, {
        meeting_id: uid,
        test: !!request.test,
        total: result.total,
        sent: result.sent,
        failed: result.failed,
        uncertain: result.uncertain,
        skipped: result.skipped,
      });

      res.json(result);
    } catch (error) {
      next(error);
    }
  }

  /**
   * POST /meetings/:uid/registrants/resend
   *
   * An organizer resends the meeting invitation to the guests the body's audience selects (#6840).
   * Organizer-only; see `MeetingMessageService.resendMeetingInvites`. The single-registrant
   * `/:uid/registrants/:registrantId/resend` route is unchanged.
   */
  public async resendMeetingInvites(req: Request, res: Response, next: NextFunction): Promise<void> {
    const { uid } = req.params;
    const startTime = logger.startOperation(req, 'resend_meeting_invites', { meeting_id: uid });

    if (!validateUidParameter(uid, req, next, { operation: 'resend_meeting_invites', service: 'meeting_controller' })) {
      return;
    }

    try {
      const request = parseResendMeetingInvitesRequest(req.body, { operation: 'resend_meeting_invites', path: req.path });
      const result = await this.meetingMessageService.resendMeetingInvites(req, uid, request);

      logger.success(req, 'resend_meeting_invites', startTime, {
        meeting_id: uid,
        total: result.total,
        sent: result.sent,
        failed: result.failed,
      });

      res.json(result);
    } catch (error) {
      next(error);
    }
  }

  /**
   * POST /meetings/:uid/rsvp
   */
  public async createMeetingRsvp(req: Request, res: Response, next: NextFunction): Promise<void> {
    const { uid } = req.params;
    const rsvpData: CreateMeetingRsvpRequest = req.body;

    const startTime = logger.startOperation(req, 'create_meeting_rsvp', {
      meeting_id: uid,
      response: rsvpData.response,
      scope: rsvpData.scope,
    });

    try {
      // Validate meeting UID
      if (
        !validateUidParameter(uid, req, next, {
          operation: 'create_meeting_rsvp',
        })
      ) {
        return;
      }

      // Validate RSVP data
      if (!rsvpData.response || !rsvpData.scope) {
        throw ServiceValidationError.fromFieldErrors(
          {
            response: !rsvpData.response ? 'Response is required' : [],
            scope: !rsvpData.scope ? 'Scope is required' : [],
          },
          'RSVP data validation failed',
          {
            operation: 'create_meeting_rsvp',
            service: 'meeting_controller',
          }
        );
      }

      // Create the RSVP
      const rsvp = await this.meetingService.createMeetingRsvp(req, uid, rsvpData);

      // Log success
      logger.success(req, 'create_meeting_rsvp', startTime, {
        rsvp_id: rsvp.id,
      });

      // Send response
      res.json(rsvp);
    } catch (error) {
      next(error);
    }
  }

  /**
   * GET /meetings/:uid/rsvp/me
   * Gets current user's RSVP via the query service
   */
  public async getMeetingRsvpForCurrentUser(req: Request, res: Response, next: NextFunction): Promise<void> {
    const { uid } = req.params;
    const { occurrenceId, rsvp_scope } = req.query;

    const startTime = logger.startOperation(req, 'get_meeting_rsvp_for_current_user', {
      meeting_id: uid,
      occurrence_id: occurrenceId,
    });

    try {
      // Validate meeting UID
      if (
        !validateUidParameter(uid, req, next, {
          operation: 'get_meeting_rsvp_for_current_user',
        })
      ) {
        return;
      }

      // Get the user's RSVP using direct meeting service call
      const rsvp = await this.meetingService.getMeetingRsvpForCurrentUser(req, uid, occurrenceId as string | undefined, rsvp_scope === 'all');

      // Log success
      logger.success(req, 'get_meeting_rsvp_for_current_user', startTime, {
        found: !!rsvp,
        rsvp_id: rsvp?.id,
        occurrence_id: occurrenceId,
      });

      // Send response
      res.json(rsvp);
    } catch (error) {
      next(error);
    }
  }

  /**
   * GET /meetings/:uid/rsvp
   */
  public async getMeetingRsvps(req: Request, res: Response, next: NextFunction): Promise<void> {
    const { uid } = req.params;

    const startTime = logger.startOperation(req, 'get_meeting_rsvps', {
      meeting_id: uid,
    });

    try {
      // Validate meeting UID
      if (
        !validateUidParameter(uid, req, next, {
          operation: 'get_meeting_rsvps',
        })
      ) {
        return;
      }

      if (!(await this.canViewRosterOrHide(req, uid, 'get_meeting_rsvps'))) {
        logger.success(req, 'get_meeting_rsvps', startTime, { meeting_id: uid, roster_hidden: true, count: 0 });
        res.json([]);
        return;
      }

      // Get all RSVPs for the meeting
      const rsvps = await this.meetingService.getMeetingRsvps(req, uid);

      // Log success
      logger.success(req, 'get_meeting_rsvps', startTime, {
        count: rsvps.length,
      });

      // Send response
      res.json(rsvps);
    } catch (error) {
      next(error);
    }
  }

  /**
   * GET /meetings/:uid/attachments
   */
  public async getMeetingAttachments(req: Request, res: Response, next: NextFunction): Promise<void> {
    const { uid } = req.params;

    const startTime = logger.startOperation(req, 'get_meeting_attachments', {
      meeting_id: uid,
    });

    try {
      if (
        !validateUidParameter(uid, req, next, {
          operation: 'get_meeting_attachments',
          service: 'meeting_controller',
        })
      ) {
        return;
      }

      const attachments = await this.meetingService.getMeetingAttachments(req, uid);

      logger.success(req, 'get_meeting_attachments', startTime, {
        meeting_id: uid,
        attachment_count: attachments.length,
      });

      res.status(200).json(attachments);
    } catch (error) {
      next(error);
    }
  }

  /**
   * GET /meetings/:uid/mailing-list-materials?occurrence_id=
   * Files emailed to a governing board's mailing lists that belong to one occurrence. Read-only; an empty list when
   * the meeting has no governing board, nothing arrived for it, or the feature is off.
   */
  public async getMeetingMailingListMaterials(req: Request, res: Response, next: NextFunction): Promise<void> {
    const { uid } = req.params;
    const occurrenceId = getStringQueryParam(req, 'occurrence_id')?.trim() || undefined;

    const startTime = logger.startOperation(req, 'get_meeting_mailing_list_materials', {
      meeting_id: uid,
      occurrence_id: occurrenceId,
    });

    try {
      if (
        !validateUidParameter(uid, req, next, {
          operation: 'get_meeting_mailing_list_materials',
          service: 'meeting_controller',
        })
      ) {
        return;
      }

      const materials = await this.mailingListMaterialsService.getForMeeting(req, uid, occurrenceId);

      logger.success(req, 'get_meeting_mailing_list_materials', startTime, {
        meeting_id: uid,
        material_count: materials.materials.length,
        omitted_count: materials.omitted_count,
      });

      res.status(200).json(materials);
    } catch (error) {
      next(error);
    }
  }

  /**
   * POST /meetings/:uid/attachments
   */
  public async createMeetingAttachment(req: Request, res: Response, next: NextFunction): Promise<void> {
    const { uid } = req.params;
    const attachmentData: CreateMeetingAttachmentRequest = req.body;

    const startTime = logger.startOperation(req, 'create_meeting_attachment', {
      meeting_id: uid,
      type: attachmentData.type,
      name: attachmentData.name,
    });

    try {
      if (
        !validateUidParameter(uid, req, next, {
          operation: 'create_meeting_attachment',
          service: 'meeting_controller',
        })
      ) {
        return;
      }

      if (!attachmentData.type || !attachmentData.name) {
        return next(
          ServiceValidationError.fromFieldErrors(
            {
              type: !attachmentData.type ? 'Type is required' : [],
              name: !attachmentData.name ? 'Name is required' : [],
            },
            'Attachment data validation failed',
            { operation: 'create_meeting_attachment', service: 'meeting_controller', path: req.path }
          )
        );
      }

      const attachment = await this.meetingService.createMeetingAttachment(req, uid, attachmentData);

      logger.success(req, 'create_meeting_attachment', startTime, {
        attachment_uid: attachment.uid,
        meeting_id: uid,
        type: attachment.type,
      });

      res.status(201).json(attachment);
    } catch (error) {
      next(error);
    }
  }

  /**
   * PUT /meetings/:uid/attachments/:attachmentId
   */
  public async updateMeetingAttachment(req: Request, res: Response, next: NextFunction): Promise<void> {
    const { uid, attachmentId } = req.params;
    const updateData: UpdateMeetingAttachmentRequest = req.body;

    const startTime = logger.startOperation(req, 'update_meeting_attachment', {
      meeting_id: uid,
      attachment_id: attachmentId,
    });

    try {
      if (
        !validateUidParameter(uid, req, next, {
          operation: 'update_meeting_attachment',
          service: 'meeting_controller',
        })
      ) {
        return;
      }

      if (!attachmentId) {
        return next(
          ServiceValidationError.forField('attachmentId', 'Attachment ID is required', {
            operation: 'update_meeting_attachment',
            service: 'meeting_controller',
            path: req.path,
          })
        );
      }

      if (!updateData.type || !updateData.category || !updateData.name) {
        return next(
          ServiceValidationError.fromFieldErrors(
            {
              type: !updateData.type ? 'Type is required' : [],
              category: !updateData.category ? 'Category is required' : [],
              name: !updateData.name ? 'Name is required' : [],
            },
            'Attachment update validation failed',
            { operation: 'update_meeting_attachment', service: 'meeting_controller', path: req.path }
          )
        );
      }

      await this.meetingService.updateMeetingAttachment(req, uid, attachmentId, updateData, req.get(HTTP_HEADERS.IF_MATCH));

      logger.success(req, 'update_meeting_attachment', startTime, {
        meeting_id: uid,
        attachment_id: attachmentId,
      });

      res.status(204).send();
    } catch (error) {
      next(error);
    }
  }

  /**
   * DELETE /meetings/:uid/attachments/:attachmentId
   */
  public async deleteMeetingAttachment(req: Request, res: Response, next: NextFunction): Promise<void> {
    const { uid, attachmentId } = req.params;

    const startTime = logger.startOperation(req, 'delete_meeting_attachment', {
      meeting_id: uid,
      attachment_id: attachmentId,
    });

    try {
      if (
        !validateUidParameter(uid, req, next, {
          operation: 'delete_meeting_attachment',
          service: 'meeting_controller',
        })
      ) {
        return;
      }

      if (!attachmentId) {
        return next(
          ServiceValidationError.forField('attachmentId', 'Attachment ID is required', {
            operation: 'delete_meeting_attachment',
            service: 'meeting_controller',
            path: req.path,
          })
        );
      }

      await this.meetingService.deleteMeetingAttachment(req, uid, attachmentId);

      logger.success(req, 'delete_meeting_attachment', startTime, {
        meeting_id: uid,
        attachment_id: attachmentId,
      });

      res.status(204).send();
    } catch (error) {
      next(error);
    }
  }

  /**
   * GET /meetings/:uid/attachments/:attachmentId
   * Returns attachment metadata
   */
  public async getMeetingAttachment(req: Request, res: Response, next: NextFunction): Promise<void> {
    const { uid, attachmentId } = req.params;

    const startTime = logger.startOperation(req, 'get_meeting_attachment', {
      meeting_id: uid,
      attachment_id: attachmentId,
    });

    try {
      if (
        !validateUidParameter(uid, req, next, {
          operation: 'get_meeting_attachment',
          service: 'meeting_controller',
        })
      ) {
        return;
      }

      if (!attachmentId) {
        return next(
          ServiceValidationError.forField('attachmentId', 'Attachment ID is required', {
            operation: 'get_meeting_attachment',
            service: 'meeting_controller',
            path: req.path,
          })
        );
      }

      // The ETag is the attachment's revision. An edit reads the attachment fresh, keeps it with that read and sends it back
      // as `If-Match`, so the save is refused if someone else saved first.
      let etag: string | undefined;
      const attachment = await this.meetingService.getMeetingAttachmentInfo(req, uid, attachmentId, {
        onEtag: (value) => {
          etag = value;
        },
      });
      if (etag !== undefined) {
        res.set(HTTP_HEADERS.ETAG, etag);
        // A revision tag must never let a browser revalidate and reuse an old body.
        res.set(HTTP_HEADERS.CACHE_CONTROL, 'no-store');
      }

      logger.success(req, 'get_meeting_attachment', startTime, {
        meeting_id: uid,
        attachment_id: attachmentId,
      });

      res.status(200).json(attachment);
    } catch (error) {
      next(error);
    }
  }

  /**
   * GET /meetings/:uid/attachments/:attachmentId/download
   * Returns a presigned download URL for the attachment
   */
  public async getMeetingAttachmentDownloadUrl(req: Request, res: Response, next: NextFunction): Promise<void> {
    const { uid, attachmentId } = req.params;

    const startTime = logger.startOperation(req, 'get_meeting_attachment_download_url', {
      meeting_id: uid,
      attachment_id: attachmentId,
    });

    try {
      if (
        !validateUidParameter(uid, req, next, {
          operation: 'get_meeting_attachment_download_url',
          service: 'meeting_controller',
        })
      ) {
        return;
      }

      if (!attachmentId) {
        return next(
          ServiceValidationError.forField('attachmentId', 'Attachment ID is required', {
            operation: 'get_meeting_attachment_download_url',
            service: 'meeting_controller',
            path: req.path,
          })
        );
      }

      const result = await this.meetingService.getMeetingAttachmentDownloadUrl(req, uid, attachmentId);

      logger.success(req, 'get_meeting_attachment_download_url', startTime, {
        meeting_id: uid,
        attachment_id: attachmentId,
      });

      res.status(200).json(result);
    } catch (error) {
      next(error);
    }
  }

  /**
   * POST /meetings/:uid/attachments/presign
   * Generates a presigned S3 URL for file upload
   */
  public async presignMeetingAttachment(req: Request, res: Response, next: NextFunction): Promise<void> {
    const { uid } = req.params;
    const presignData: PresignAttachmentRequest = req.body;

    const startTime = logger.startOperation(req, 'presign_meeting_attachment', {
      meeting_id: uid,
      file_name: presignData.name,
      file_size: presignData.file_size,
    });

    try {
      if (
        !validateUidParameter(uid, req, next, {
          operation: 'presign_meeting_attachment',
          service: 'meeting_controller',
        })
      ) {
        return;
      }

      if (!presignData.name || !presignData.file_size || !presignData.file_type) {
        return next(
          ServiceValidationError.fromFieldErrors(
            {
              name: !presignData.name ? 'File name is required' : [],
              file_size: !presignData.file_size ? 'File size is required' : [],
              file_type: !presignData.file_type ? 'File type is required' : [],
            },
            'Presign request validation failed',
            { operation: 'presign_meeting_attachment', service: 'meeting_controller', path: req.path }
          )
        );
      }

      if (typeof presignData.file_size !== 'number' || isNaN(presignData.file_size) || presignData.file_size <= 0) {
        return next(
          ServiceValidationError.forField('file_size', 'File size must be a positive number', {
            operation: 'presign_meeting_attachment',
            service: 'meeting_controller',
            path: req.path,
          })
        );
      }

      const result = await this.meetingService.presignMeetingAttachment(req, uid, presignData);

      logger.success(req, 'presign_meeting_attachment', startTime, {
        meeting_id: uid,
        attachment_uid: result.uid,
        file_name: presignData.name,
      });

      res.status(201).json(result);
    } catch (error) {
      next(error);
    }
  }

  /**
   * POST /meetings/:uid/attachments/upload
   * Receives a raw binary file body, presigns via meeting service, then uploads
   * directly from the server to S3. Avoids browser-side CORS requirements.
   * Metadata passed as query params: name, file_size, file_type, category?, description?
   */
  public async uploadMeetingAttachment(req: Request, res: Response, next: NextFunction): Promise<void> {
    const { uid } = req.params;
    const { name, file_size, file_type, category, description } = req.query as Record<string, string>;
    // Read through the helper rather than the cast above: a repeated key would otherwise reach the service as an array.
    const occurrenceId = getStringQueryParam(req, 'occurrence_id')?.trim();

    const startTime = logger.startOperation(req, 'upload_meeting_attachment', {
      meeting_id: uid,
      file_name: name,
      file_size,
      file_type,
    });

    try {
      if (
        !validateUidParameter(uid, req, next, {
          operation: 'upload_meeting_attachment',
          service: 'meeting_controller',
        })
      ) {
        return;
      }

      if (!name || !file_size || !file_type) {
        return next(
          ServiceValidationError.fromFieldErrors(
            {
              name: !name ? 'File name is required' : [],
              file_size: !file_size ? 'File size is required' : [],
              file_type: !file_type ? 'File type is required' : [],
            },
            'Upload request validation failed',
            { operation: 'upload_meeting_attachment', service: 'meeting_controller', path: req.path }
          )
        );
      }

      const fileBuffer = req.body as Buffer;
      const fileSizeNum = parseInt(file_size, 10);

      if (isNaN(fileSizeNum) || fileSizeNum <= 0) {
        return next(
          ServiceValidationError.forField('file_size', 'File size must be a positive number', {
            operation: 'upload_meeting_attachment',
            service: 'meeting_controller',
            path: req.path,
          })
        );
      }

      if (!Buffer.isBuffer(fileBuffer) || fileBuffer.length === 0) {
        return next(
          ServiceValidationError.forField('body', 'Request body must contain file data', {
            operation: 'upload_meeting_attachment',
            service: 'meeting_controller',
            path: req.path,
          })
        );
      }

      const presignData: PresignAttachmentRequest = {
        name,
        file_size: fileSizeNum,
        file_type,
        ...(category && { category: category as AttachmentCategory }),
        ...(description && { description }),
        ...(occurrenceId && { occurrence_id: occurrenceId }),
      };

      const result = await this.meetingService.uploadMeetingAttachment(req, uid, fileBuffer, presignData);

      logger.success(req, 'upload_meeting_attachment', startTime, {
        meeting_id: uid,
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
   * POST /meetings/generate-agenda
   * Generate meeting agenda using AI
   */
  public async generateAgenda(req: Request, res: Response, next: NextFunction): Promise<void> {
    // Narrowed to the enum once, up front, and reused for every downstream consumer — the log lines
    // here and in `AiService`, and the value forwarded into the prompt. `meetingType` has a closed value
    // set, so unlike the free-text descriptors it needs no length budget: anything outside the set is
    // not a meeting type and is dropped rather than truncated. Doing this once is the point — bounding
    // only the start line left the INFO success line and `AiService`'s own log carrying the raw value,
    // which is the higher-retention pair of the three.
    const meetingType = MeetingController.readMeetingType(req.body?.['meetingType']);

    const startTime = logger.startOperation(req, 'generate_agenda', {
      meeting_type: meetingType ?? null,
      has_context: !!req.body?.['context'],
    });

    try {
      // Defaulted rather than destructured bare, matching the optional chaining two lines up.
      // body-parser 1.x assigns `req.body = {}` before it decides whether to parse, so a request
      // with no JSON body still reaches here with an object today — but that assignment is gone in
      // body-parser 2.x (Express 5), where a bare destructure would throw and turn the
      // "title or context required" 400 below into a 500.
      const { projectName: rawProjectName, maxCharacters, title: rawTitle, context: rawContext } = req.body ?? {};
      // A title / type / project are not guaranteed to exist: edit mode drops the rail's section
      // locking, so the organizer can request an agenda having just cleared the title, and the
      // client's project context resolves asynchronously. Only require enough signal to write a
      // useful agenda — a title or a free-text goal — and let the prompt builder omit the rest.
      // Both are trimmed first: whitespace is not signal, and both land verbatim in the model
      // prompt, which is also why both are capped at the prompt budget.
      const title = MeetingController.readPromptField(rawTitle);
      const context = MeetingController.readPromptField(rawContext);
      // Normalized on the same footing as the other two: it is interpolated into the prompt by
      // `AiService.buildAgendaPrompt` and recorded in the operation log, and the route accepts direct
      // clients under a 15mb body limit, so an unbounded value reaches both.
      const projectName = MeetingController.readPromptField(rawProjectName);

      // Truncation is invisible to the organizer — the request still succeeds and returns an agenda
      // written against a shortened descriptor — so log it. Derived by comparing what arrived against
      // what `readPromptField` kept rather than re-testing the budget here, so the threshold lives in
      // exactly one place. Lengths only: the values themselves are user content.
      // One flatMap rather than filter-then-map so the narrowing survives into the payload — the
      // separated form needs a cast and an optional chain for facts the filter already established.
      const truncated = [
        { field: 'title', raw: rawTitle, kept: title },
        { field: 'context', raw: rawContext, kept: context },
        { field: 'projectName', raw: rawProjectName, kept: projectName },
      ].flatMap(({ field, raw, kept }) => {
        if (typeof raw !== 'string' || kept === undefined) {
          return [];
        }
        const from = raw.trim().length;
        return from > kept.length ? [{ field, from, to: kept.length }] : [];
      });

      if (truncated.length > 0) {
        logger.warning(req, 'generate_agenda', 'Truncated an over-budget prompt descriptor', {
          truncated,
          limit: MEETING_AGENDA_PROMPT_MAX_LENGTH,
        });
      }

      if (!title && !context) {
        const validationError = ServiceValidationError.fromFieldErrors(
          {
            title: 'Provide a meeting title or describe what the meeting is for',
            context: 'Describe what the meeting is for or provide a meeting title',
          },
          'Agenda generation validation failed',
          {
            operation: 'generate_agenda',
            service: 'meeting_controller',
            path: req.path,
          }
        );

        return next(validationError);
      }

      const response: GenerateAgendaResponse = await this.aiService.generateMeetingAgenda(req, {
        meetingType,
        title,
        projectName,
        context,
        maxCharacters: MeetingController.resolveAgendaMaxCharacters(maxCharacters),
      });

      // Usage telemetry: the helper is far more discoverable in the composer than it was in the
      // wizard, so track how it's actually being invoked (and how much it costs) per request.
      logger.success(req, 'generate_agenda', startTime, {
        estimated_duration: response.estimatedDuration,
        meeting_type: meetingType ?? null,
        has_title: !!title,
        has_project_name: !!projectName,
        has_context: !!context,
        agenda_length: response.agenda.length,
      });

      res.json(response);
    } catch (error) {
      next(error);
    }
  }

  /**
   * Private helper to process registrant operations with fail-fast for 403 errors
   */
  private async processRegistrantOperations<T, R>(
    req: Request,
    next: NextFunction,
    operationName: string,
    meetingUid: string,
    inputData: T[],
    operation: (input: T) => Promise<R>
  ): Promise<{ results: PromiseSettledResult<R>[]; shouldReturn: boolean }> {
    const helperStartTime = logger.startOperation(req, `${operationName}_batch_processing`, {
      meeting_id: meetingUid,
      batch_size: inputData.length,
    });

    try {
      // Process the first registrant
      const firstResult = await operation(inputData[0]);

      // If the first registrant succeeds, process the remaining with bounded concurrency
      let results: PromiseSettledResult<R>[];
      if (inputData.length > 1) {
        const remainingResults = await settleInBatches(inputData.slice(1), MEETING_REGISTRANT_BATCH_CONCURRENCY, operation);
        results = [{ status: 'fulfilled', value: firstResult }, ...remainingResults];
      } else {
        results = [{ status: 'fulfilled', value: firstResult }];
      }

      logger.success(req, `${operationName}_batch_processing`, helperStartTime, {
        meeting_id: meetingUid,
        batch_size: inputData.length,
        successful: results.filter((r) => r.status === 'fulfilled').length,
      });

      // Return the results and shouldReturn flag
      return { results, shouldReturn: false };
    } catch (error: any) {
      // Check if it's a 403 error - if so, fail fast
      // This will stop the processing if a 403 error is encountered
      if (error?.status === 403 || error?.statusCode === 403) {
        logger.error(req, `${operationName}_batch_processing`, helperStartTime, error, {
          meeting_id: meetingUid,
          batch_size: inputData.length,
          error_type: '403_forbidden',
        });
        // Send the error to the next middleware
        next(error);
        return { results: [], shouldReturn: true };
      }

      // For other errors, log and continue processing the remaining items
      logger.error(req, `${operationName}_batch_processing`, helperStartTime, error, {
        meeting_id: meetingUid,
        batch_size: inputData.length,
        error_type: 'partial_failure',
        continuing: true,
      });

      let results: PromiseSettledResult<R>[] = [{ status: 'rejected', reason: error }];

      if (inputData.length > 1) {
        const remainingResults = await settleInBatches(inputData.slice(1), MEETING_REGISTRANT_BATCH_CONCURRENCY, operation);
        results = [...results, ...remainingResults];
      }

      // Return the results and shouldReturn flag
      return { results, shouldReturn: false };
    }
  }

  private createBatchResponse<T, I>(
    results: PromiseSettledResult<T>[],
    inputData: I[],
    req: Request,
    startTime: number,
    operationName: string,
    meetingUid: string,
    getIdentifier: (input: I, index?: number) => string
  ): BatchRegistrantOperationResponse<T> {
    const helperStartTime = logger.startOperation(req, `${operationName}_batch_response`, {
      meeting_id: meetingUid,
      total_results: results.length,
    });

    // Initialize the successes and failures arrays
    const successes: T[] = [];
    const failures: {
      input: I;
      error: { message: string; code?: string; details?: unknown };
    }[] = [];

    // Process the results
    results.forEach((result, index) => {
      if (result.status === 'fulfilled') {
        successes.push(result.value);
      } else {
        const error = result.reason;
        failures.push({
          input: inputData[index],
          error: {
            message: error?.message || 'Unknown error occurred',
            code: error?.code,
            details: error,
          },
        });

        // Log individual failure
        logger.error(req, operationName, startTime, error, {
          meeting_id: meetingUid,
          identifier: getIdentifier(inputData[index], index),
        });
      }
    });

    logger.success(req, `${operationName}_batch_response`, helperStartTime, {
      meeting_id: meetingUid,
      total: inputData.length,
      successful: successes.length,
      failed: failures.length,
    });

    // Return the batch response
    return {
      successes,
      failures,
      summary: {
        total: inputData.length,
        successful: successes.length,
        failed: failures.length,
      },
    };
  }

  /**
   * Roster listings may come back short but must not error, so a gate check that cannot be resolved
   * hides the rows rather than failing the request.
   */
  private async canViewRosterOrHide(req: Request, uid: string, operation: string): Promise<boolean> {
    try {
      return await this.meetingService.canViewMeetingRoster(req, uid);
    } catch (error) {
      logger.warning(req, operation, 'Roster visibility check failed, hiding the roster', { meeting_id: uid, err: error });
      return false;
    }
  }

  /**
   * Enriches committee registrants with committee details and member information.
   * Uses the meeting's committees array as the source of truth for which committees
   * are involved, then fetches committee details and members to populate registrant fields.
   *
   * `m2mToken` is passed via `ApiRequestOptions.bearerToken` to `CommitteeService.getCommitteeBase`
   * / `getCommitteeMembers` (not by mutating `req.bearerToken`) — see #1903. Uses `getCommitteeBase`
   * rather than `getCommitteeById` because only `committee.name` / `committee.category` are read
   * below; `getCommitteeById`'s default settings-fetch and access-check would be wasted work.
   *
   * It is optional because the tolerant `get_meeting_registrants` listing enriches under the
   * CALLER's own identity, not an application one — that path has already authorized the caller
   * and has no reason to widen to M2M. `proxyRequest` falls back to `req.bearerToken` when the
   * override is absent, so omitting it is the explicit "use the caller's token" case.
   */
  private async enrichCommitteeRegistrants(req: Request, meeting: Meeting, registrants: MeetingRegistrant[], m2mToken?: string): Promise<MeetingRegistrant[]> {
    // Use the meeting's committees as the source of truth
    const meetingCommittees = meeting.committees || [];

    if (meetingCommittees.length === 0) {
      return registrants;
    }

    const v2CommitteeUids = meetingCommittees.map((c) => c.uid);

    logger.debug(req, 'enrich_committee_registrants', 'Enriching committee data from meeting committees', {
      total_registrants: registrants.length,
      meeting_committee_count: v2CommitteeUids.length,
      v2_committee_uids: v2CommitteeUids,
    });

    // Resolve v2 committee UIDs to v1 SFIDs via NATS lookup
    // Registrant committee_uid is a v1 ID; meeting committees use v2 IDs
    const v1ToV2Map = await this.resolveV2ToV1CommitteeMappings(req, v2CommitteeUids);

    logger.debug(req, 'enrich_committee_registrants', 'Resolved v2→v1 committee mappings', {
      mappings_resolved: v1ToV2Map.size,
    });

    if (v1ToV2Map.size === 0) {
      return registrants;
    }

    // Fetch committee details and members in parallel for all meeting committees
    const [committees, membersByCommittee] = await Promise.all([
      Promise.all(
        v2CommitteeUids.map(async (uid) => {
          try {
            const committee = await this.committeeService.getCommitteeBase(req, uid, { bearerToken: m2mToken });
            return { uid, committee: committee ?? null };
          } catch (error) {
            logger.warning(req, 'enrich_committee_registrants', 'Failed to fetch committee', {
              committee_uid: uid,
              err: error,
            });
            return { uid, committee: null };
          }
        })
      ),
      Promise.all(
        v2CommitteeUids.map(async (uid) => {
          try {
            const members = await this.committeeService.getCommitteeMembers(req, uid, {}, {}, { bearerToken: m2mToken });
            return { uid, members };
          } catch (error) {
            logger.warning(req, 'enrich_committee_registrants', 'Failed to fetch committee members', {
              committee_uid: uid,
              err: error,
            });
            return { uid, members: [] };
          }
        })
      ),
    ]);

    // Build lookup maps keyed by v2 committee UID
    const committeeMap = new Map<string, Committee | null>();
    committees.forEach(({ uid, committee }) => committeeMap.set(uid, committee));
    // The meeting's own committee entries, which already carry a resolved `name`: `getMeetingById`
    // fills them from `getCommitteeNameMap`, a query-service read, while `getCommitteeById` above is
    // a committee-service read gated on the caller being a committee reader. An organizer who is not
    // one gets `null` from that fetch, and without this fallback the "via [Group]" chip silently
    // stops rendering for them. Swapping in an M2M token here instead would also hand them the
    // member-level role, voting status and appointment below, which their own token says they may
    // not read — the name is the only part of this that is already theirs.
    const meetingCommitteeMap = new Map<string, MeetingCommittee>();
    meetingCommittees.forEach((committee) => meetingCommitteeMap.set(committee.uid, committee));
    const memberMap = new Map<string, CommitteeMember[]>();
    membersByCommittee.forEach(({ uid, members }) => memberMap.set(uid, members));

    // Enrich registrants that have a committee_uid (v1 ID) set
    return registrants.map((registrant) => {
      if (!registrant.committee_uid) {
        return registrant;
      }

      // Map registrant's v1 committee_uid to the corresponding v2 UID
      const v2Uid = v1ToV2Map.get(registrant.committee_uid);
      if (!v2Uid) {
        return registrant;
      }

      const committee = committeeMap.get(v2Uid);
      const members = memberMap.get(v2Uid) || [];

      // Find the member by email
      const member = members.find((m) => m.email.toLowerCase() === registrant.email.toLowerCase());

      return {
        ...registrant,
        // Hand the client back the v2 UID it works in. Upstream stores the v1 SFID, but the composer
        // compares this field against `meeting.committees[].uid` (v2) and sends it back on create,
        // where `resolveRegistrantCommitteeUids` expects v2 — leaving the SFID here would mean the
        // same field carries two identifier spaces depending on which direction it was travelling.
        committee_uid: v2Uid,
        // Committee details
        committee_name: committee?.name || meetingCommitteeMap.get(v2Uid)?.name || null,
        committee_category: committee?.category || null,
        // Member details
        committee_role: member?.role?.name || null,
        committee_voting_status: member?.voting?.status || null,
        committee_appointed_by: member?.appointed_by || null,
      };
    });
  }

  /**
   * Resolves v2 committee UIDs to v1 committee SFIDs via NATS lookup.
   * Returns a map of v1_sfid → v2_uid for matching registrants to committees.
   *
   * Thin wrapper over the shared `resolveCommitteeV2UidsToV1Ids` helper (also used by
   * `committee-engagement.service.ts` / `groups-engagement-stats.service.ts` for the identical
   * v1/v2 split, LFXV2-2968) — that helper returns the natural `v2Uid -> v1Sfid` direction; this
   * method inverts it, since registrant matching here needs to go from a v1 `committee_uid` back
   * to the v2 identity.
   *
   * Pre-existing assumption, unchanged by the extraction: this inversion assumes the mapping is
   * 1:1. If two of this meeting's v2 committees ever resolved to the same v1 SFID, the second
   * overwrites the first here and that committee's registrants would be attributed to the wrong
   * one — `groups-engagement-stats.service.ts`'s coverage check hit exactly this case and switched
   * to a duplicate-safe forward lookup instead of inverting; this call site hasn't been changed to
   * match, since a meeting's committees list is expected to be small and this path has no test
   * coverage today to safely restructure the registrant-matching fan-out alongside it.
   */
  private async resolveV2ToV1CommitteeMappings(req: Request, v2CommitteeUids: string[]): Promise<Map<string, string>> {
    const v2ToV1Map = await resolveCommitteeV2UidsToV1Ids(req, this.natsService, v2CommitteeUids);
    return new Map([...v2ToV1Map].map(([v2Uid, v1Sfid]) => [v1Sfid, v2Uid]));
  }

  /**
   * Drops a runtime `committee_uid` from a registrant update body.
   *
   * `UpdateMeetingRegistrantRequest` declares no such field, but that is a compile-time guarantee
   * only: `req.body` is untyped JSON. `committee_uid` *is* on `toUpstreamRegistrantBody`'s allowlist
   * — `CreateMeetingRegistrantRequest` declares it, and the allowlist is keyed on the union of the
   * two request shapes — so an extra one here would be forwarded verbatim to upstream, which
   * derives `type: 'committee'` from whatever SFID it receives. That would route around the
   * meeting-scoped allowlist the create path enforces, using the edit endpoint instead. Attribution
   * is set when a guest is added and never edited, so stripping costs nothing.
   *
   * Generic over the body shape so both callers get their own type back: the update path keeps
   * `UpdateMeetingRegistrantRequest` for the spread, and `hasRegistrantChanges` — which reads straight
   * off `req.body` and so starts from `unknown` — gets an indexable record it can enumerate. A fixed
   * return type forced that second caller through `as unknown as`, which erases whatever the first one
   * declared and would have hidden a later signature change from the compiler.
   */
  private static stripCommitteeUid<T extends object>(changes: T | undefined): Omit<T, 'committee_uid'> {
    if (!changes) {
      return {} as Omit<T, 'committee_uid'>;
    }

    // eslint-disable-next-line @typescript-eslint/no-unused-vars -- destructure-to-strip: the key is deleted, not read
    const { committee_uid: _dropped, ...rest } = changes as T & { committee_uid?: unknown };

    return rest;
  }

  /**
   * Whether a client-supplied `changes` object asks for anything this endpoint can actually apply.
   *
   * Deliberately typed `unknown`: the declared `UpdateMeetingRegistrantRequest` is a compile-time
   * guarantee only, and this reads straight off `req.body`. Arrays and primitives are rejected
   * rather than counted — `Object.keys('ab')` is `['0', '1']`, which would otherwise pass as two
   * changes.
   *
   * The count is taken over the keys that reach upstream, not over the raw ones, because a key the
   * mapper never forwards cannot make the `PUT` do anything:
   * - `committee_uid` — `stripCommitteeUid` removes it here, before the body is forwarded.
   * - Anything absent from both {@link UPSTREAM_PASSTHROUGH_REGISTRANT_KEYS} and
   *   {@link NULLISH_DROPPED_REGISTRANT_KEYS} — `toUpstreamRegistrantBody` builds the outbound body
   *   out of those two lists alone, so `meeting_id`, and any key a client invents, is simply absent.
   * - {@link NULLISH_OMITTED_REGISTRANT_KEYS} on a nullish value — the mapper skips the rename for
   *   the renamed three and skips the copy for the two ITX declares non-nullable under their own
   *   name, so the outbound body is no larger for having received them.
   * - {@link UNDECLARED_UPSTREAM_REGISTRANT_KEYS} on any value — `linkedin_profile` is forwarded
   *   under its own name deliberately, but ITX declares no such field, so Goa discards the key and
   *   the `PUT` applies nothing. Unconditional rather than nullish-gated: no value makes an
   *   undeclared field land. Without it `{ "linkedin_profile": "…" }` cleared this guard on the
   *   strength of being on the passthrough allowlist and became exactly the empty write below.
   *
   * Counting the raw keys instead let `{ "meeting_id": "M1" }` and `{ "org_name": null }` through
   * the guard and straight into the empty `PUT` it exists to prevent. The two membership lists are
   * exactly the two the mapper's own loops iterate, so a key added to either reaches the mapper and
   * this guard in one edit and neither can be updated without the other — and because the mapper
   * is an allowlist, a key nobody has declared fails this test by default rather than by someone
   * remembering to deny it.
   */
  private static hasRegistrantChanges(changes: unknown): boolean {
    if (typeof changes !== 'object' || changes === null || Array.isArray(changes)) {
      return false;
    }

    const stripped = MeetingController.stripCommitteeUid(changes as Record<string, unknown>);

    return Object.entries(stripped).some(([key, value]) => {
      // Widened for the lookups only: every one of these arrays is typed by its registrant key
      // union, so `includes` won't accept an arbitrary string, and the keys here come off untyped
      // JSON. The two membership tests mirror the mapper's two loops, in the same order.
      const reachesUpstream =
        (UPSTREAM_PASSTHROUGH_REGISTRANT_KEYS as readonly string[]).includes(key) || (NULLISH_DROPPED_REGISTRANT_KEYS as readonly string[]).includes(key);

      // Reaching upstream and landing on a field are different questions, and only the second one
      // makes the `PUT` worth sending.
      if (!reachesUpstream || (UNDECLARED_UPSTREAM_REGISTRANT_KEYS as readonly string[]).includes(key)) {
        return false;
      }

      return (NULLISH_OMITTED_REGISTRANT_KEYS as readonly string[]).includes(key) ? value != null : true;
    });
  }

  /**
   * The committees actually attached to a meeting (v2 UID → name) — the allowlist that
   * `resolveRegistrantCommitteeUids` checks a client-supplied `committee_uid` against.
   *
   * A read failure propagates rather than resolving to an empty set. Swallowing it would answer 201
   * "all registrants added" while every group guest silently landed as `direct`, and there is no way
   * back: `UpdateMeetingRegistrantRequest` declares no `committee_uid`, and `updateMeetingRegistrants`
   * resolves none — so a re-save cannot restore what a downgrade dropped. Nothing has been written at
   * the point this runs, so letting the error out fails the whole batch cleanly and the organizer can
   * retry. An empty set is reserved for the case it actually describes: a meeting with no committees.
   *
   * `access: false` because only `committees[].uid` is read here, and the default would additionally
   * pay an FGA access check that is discarded. It does *not* skip `getCommitteeNameMap` — that runs
   * unconditionally inside `getMeetingById` — so this saves the access check, not the name query.
   */
  private async getMeetingCommittees(req: Request, meetingUid: string): Promise<{ names: Map<string, string | undefined>; projectUid?: string }> {
    const meeting = await this.meetingService.getMeetingById(req, meetingUid, 'v1_meeting', { access: false });

    return {
      names: new Map((meeting.committees || []).map((committee) => [committee.uid, committee.name])),
      projectUid: meeting.project_uid,
    };
  }

  /**
   * Validates each registrant's `committee_uid` against the meeting's own committees, confirms
   * upstream can actually attribute a guest to it, and forwards the v2 UID the client (and the rest
   * of this BFF) works in — unchanged.
   *
   * This used to *also* resolve the v2 UID to upstream's v1 SFID and substitute it before
   * forwarding, on the theory that upstream only understands v1. It doesn't need the substitution:
   * `lfx-v2-meeting-service` (`internal/service/itx/registrant_service.go::CreateRegistrant`/
   * `UpdateRegistrant`) already calls `mapCommitteeFieldV2ToV1` on whatever `committee_uid` it
   * receives, and translates the response's `committee_uid` back to v2 before returning it.
   * Substituting the v1 SFID here too was a double translation: this function would resolve a v2
   * UID to the correct v1 SFID, and upstream's own resolver would then try to resolve that SFID
   * *again*, treating it as if it were still v2 — a lookup that can never succeed, since the
   * `committee.uid.<v2>` mapping namespace has no entry keyed by a v1 value. That surfaced in
   * production as `invalid ID: mapping not found for committee.uid.<v1_sfid>`
   * (lfx-self-serve-ops#1514).
   *
   * The resolution step itself still runs and is still load-bearing: it is what tells apart a
   * committee upstream can actually attribute this guest to from one it cannot, which checking
   * `allowedV2Uids` alone cannot, now that the map's resolved values are no longer the thing
   * forwarded. An unresolvable UID is stripped rather than forwarded — upstream would derive
   * `type: 'committee'` from a v2 UID its own translation can never resolve either, which is worse
   * than the guest landing as `direct`. Stripped means the key is deleted, not nulled: upstream's
   * `CreateItxRegistrantRequestBody` declares `committee_uid` as a non-nullable optional `string`,
   * so an explicit `null` is off-contract even though omission is fine. A `null` arriving from the
   * client is dropped for the same reason.
   *
   * "Unresolvable" means *confirmed* unresolvable — the lookup answered, and this committee has no v1
   * counterpart. An allowlisted UID the lookup could not answer for (a NATS timeout, an `error:`
   * reply, the batch budget cutting the loop short) fails the whole request instead, for the same
   * reason `getMeetingCommittees` lets its own read error out: nothing has been written yet, so
   * failing here is recoverable by a retry, whereas downgrading writes a `direct` row and answers
   * 201, and `UpdateMeetingRegistrantRequest` declares no `committee_uid` to repair it with. Two
   * outcomes that read identically as "absent from the map" are opposite decisions once a write
   * depends on them, which is why this path reads the batch's `confirmedUnresolved` set rather than
   * the map-only wrapper the read paths use.
   *
   * `allowedV2Uids` is the meeting's own `committees[]` (uid → name), and a UID outside it is stripped
   * before any lookup. Without that gate the resolver would happily resolve any committee UID the
   * caller cared to send — `resolveCommitteeV2UidMappings` goes over NATS with the BFF's own
   * credentials and applies no authorization of its own — and upstream derives `type: 'committee'`
   * from whatever UID it receives once translated. That would let a meeting editor attribute a guest
   * to a committee the meeting has nothing to do with, inflating `committee_members_count` against it.
   */
  private async resolveRegistrantCommitteeUids(
    req: Request,
    registrants: CreateMeetingRegistrantRequest[],
    allowedV2Uids: Map<string, string | undefined>
  ): Promise<{ registrants: CreateMeetingRegistrantRequest[]; withoutGroup: RegistrantWithoutGroup[] }> {
    const requestedUids = [...new Set(registrants.map((registrant) => registrant.committee_uid).filter((value): value is string => !!value))];
    const v2Uids = requestedUids.filter((uid) => allowedV2Uids.has(uid));

    if (v2Uids.length < requestedUids.length) {
      logger.warning(req, 'resolve_registrant_committee_uids', 'Dropped committee UIDs not associated with this meeting', {
        requested: requestedUids.length,
        associated: v2Uids.length,
        // Counts only. `committee_uid` is unvalidated client content on an unbounded batch behind a
        // 15mb body limit, and `logger.warning` passes metadata through untruncated — logging the
        // values would let one request push megabytes of attacker-chosen strings into CloudWatch.
        unassociated_count: requestedUids.length - v2Uids.length,
      });
    }

    // Still fall through to the map when there's nothing to resolve — a client that sent an explicit
    // `committee_uid: null` needs the key dropped, and only the map below does that.
    const { resolved: v2ToV1Map, confirmedUnresolved } =
      v2Uids.length > 0
        ? await resolveCommitteeV2UidMappings(req, this.natsService, v2Uids)
        : { resolved: new Map<string, string>(), confirmedUnresolved: new Set<string>() };

    const indeterminate = v2Uids.filter((uid) => !v2ToV1Map.has(uid) && !confirmedUnresolved.has(uid));

    if (indeterminate.length > 0) {
      logger.warning(req, 'resolve_registrant_committee_uids', 'Committee UID lookup did not answer; failing before any registrant write', {
        requested: v2Uids.length,
        resolved: v2ToV1Map.size,
        // Counts only, for the same reason as the allowlist warning above.
        indeterminate_count: indeterminate.length,
      });

      throw new MicroserviceError('Could not confirm group attribution for these guests. Please try again.', 503, 'SERVICE_UNAVAILABLE', {
        operation: 'resolve_registrant_committee_uids',
        service: 'committee-service',
      });
    }

    if (confirmedUnresolved.size > 0) {
      logger.warning(req, 'resolve_registrant_committee_uids', 'Some committee UIDs have no v1 SFID; adding those guests without attribution', {
        requested: v2Uids.length,
        resolved: v2ToV1Map.size,
      });
    }

    // Every guest that asked for a group and did not get one, with the reason. A bare `null` or empty
    // `committee_uid` asked for nothing, so it is dropped without being reported.
    const withoutGroup: RegistrantWithoutGroup[] = [];

    const resolved = registrants.map((registrant, index) => {
      const isResolvable = !!registrant.committee_uid && allowedV2Uids.has(registrant.committee_uid) && v2ToV1Map.has(registrant.committee_uid);

      if (isResolvable) {
        // Forward the v2 UID unchanged — upstream owns the v2→v1 translation itself.
        return registrant;
      }

      if (registrant.committee_uid) {
        withoutGroup.push({
          index,
          email: registrant.email,
          committee_uid: registrant.committee_uid,
          committee_name: allowedV2Uids.get(registrant.committee_uid),
          reason: allowedV2Uids.has(registrant.committee_uid) ? 'no_v1_mapping' : 'not_in_meeting',
        });
      }

      // eslint-disable-next-line @typescript-eslint/no-unused-vars -- destructure-to-strip: the key is deleted, not read
      const { committee_uid: _dropped, ...withoutCommittee } = registrant;
      return withoutCommittee;
    });

    return { registrants: resolved, withoutGroup };
  }

  /**
   * Normalizes a free-text field that will be interpolated into an AI prompt: anything that isn't a
   * non-empty string once trimmed is dropped, and anything over the prompt budget is truncated to it.
   *
   * Truncated, not dropped. Dropping was the earlier behaviour on the theory that half a sentence is
   * a worse prompt than none, but it made the endpoint's contract impossible for a caller to satisfy
   * honestly: the client's own guard tests for the *presence* of a title or goal, so an over-budget
   * title with no goal passed the client and then failed `!title && !context` here, surfacing as a
   * generic "could not generate an agenda" that no amount of retrying could fix. Truncating keeps the
   * leading budget's worth of signal, so a descriptor the organizer typed is never silently discarded
   * in full and the client guard mirrors this one exactly.
   */
  private static readPromptField(value: unknown): string | undefined {
    if (typeof value !== 'string') {
      return undefined;
    }

    const trimmed = value.trim();

    if (trimmed.length === 0) {
      return undefined;
    }

    return truncateToUtf16Units(trimmed, MEETING_AGENDA_PROMPT_MAX_LENGTH);
  }

  /**
   * Reads the optional cancellation `{ note }` off a DELETE body: trimmed, blank as none; throws on a bad body or note.
   * @description Upstream rejects a non-object body; reading `note` off an array would cancel with the reason silently lost.
   */
  private static readCancelNote(rawBody: unknown, operation: string): string | undefined {
    if (rawBody != null && (typeof rawBody !== 'object' || Array.isArray(rawBody))) {
      throw ServiceValidationError.forField('body', 'Request body must be a JSON object', { operation, service: 'meeting_controller' });
    }

    const { note: rawNote } = (rawBody ?? {}) as Partial<CancelMeetingOccurrenceRequest>;
    const note = typeof rawNote === 'string' ? rawNote.trim() : rawNote;
    if (note != null && (typeof note !== 'string' || codePointLength(note) > MEETING_OCCURRENCE_CANCEL_NOTE_MAX_LENGTH)) {
      throw ServiceValidationError.forField('note', `Note must be text of at most ${MEETING_OCCURRENCE_CANCEL_NOTE_MAX_LENGTH} characters`, {
        operation,
        service: 'meeting_controller',
      });
    }

    return note || undefined;
  }

  /**
   * Narrows a client-supplied meeting type to the enum, or drops it.
   * @description `meetingType` is the one prompt input with a closed value set, and
   * `AiService.getMeetingTypeDescription` already falls back to a generic descriptor for anything it
   * doesn't recognise — so a value outside the set carries no signal and only exists to be logged and
   * interpolated. Dropping it is strictly better than truncating it, which is what the free-text
   * descriptors above get.
   */
  private static readMeetingType(value: unknown): MeetingType | undefined {
    return typeof value === 'string' && (Object.values(MeetingType) as string[]).includes(value) ? (value as MeetingType) : undefined;
  }

  /**
   * Resolves the caller-supplied agenda cap to a value the agenda field can actually hold.
   * The value reaches the model twice — as `maxLength` in the response schema and interpolated into
   * the prompt — so an unvalidated `-1` / `"abc"` / `{}` off the request body would either produce an
   * opaque upstream 500 or let a caller ask for an agenda the `description` control can't hold.
   * Out-of-range values fall back to the default rather than being pinned to the nearest bound: a cap
   * of 1 is honoured nonsense that guarantees a useless completion, and the caller still pays for it.
   * A caller that asked for an out-of-range cap gets no signal that it was substituted — acceptable
   * because the only caller in the app sends `MEETING_AGENDA_MAX_LENGTH` itself.
   */
  private static resolveAgendaMaxCharacters(value: unknown): number {
    const parsed = typeof value === 'number' ? value : Number.NaN;

    const floored = Math.floor(parsed);

    if (!Number.isFinite(parsed) || floored < 1 || floored > MEETING_AGENDA_MAX_LENGTH) {
      return MEETING_AGENDA_MAX_LENGTH;
    }

    return floored;
  }

  /**
   * The request's declared `Content-Length`, or `null` when it declares none this can trust.
   * @description A chunked request omits the header entirely, so `null` is a real outcome and not an
   * error — logging it as `0` would make it indistinguishable from a declared empty body. The raw
   * header is truthiness-checked before conversion for that reason: `Number('')` is `0`, so an absent
   * or whitespace-only header would otherwise land as the very value the `null` exists to stay
   * distinct from.
   *
   * Anything that isn't a non-negative integer is `null` too. `Content-Length` is defined as a count
   * of octets, so `-1` and `12.5` are as malformed as `abc`; logging them verbatim would put values
   * into the field that no real request can produce, and a reader aggregating it can't tell those
   * apart from a genuine measurement.
   */
  private static readContentLength(req: Request): number | null {
    const raw = req.get('content-length')?.trim();

    // Matched as digits before converting rather than range-checked after. `Content-Length` is
    // defined as `1*DIGIT`, but `Number` also accepts forms no HTTP client sends and this field can't
    // represent honestly, and a range check runs too late to catch them: `'0x10'` becomes 16 and
    // `'1e3'` becomes 1000, both of which are non-negative integers and would have been logged.
    if (!raw || !/^\d+$/.test(raw)) {
      return null;
    }

    const parsed = Number(raw);

    // Digits alone are not enough to land on a number worth logging: a long enough run of them
    // overflows to `Infinity`, which `JSON.stringify` writes as `null` — indistinguishable in the log
    // from the absent header — and anything past `2^53 - 1` has already lost precision, so the value
    // recorded is not the one the header carried.
    return Number.isSafeInteger(parsed) ? parsed : null;
  }

  /** Returns the validation message for a rescheduled occurrence start, or `null` when it is usable. */
  /**
   * A past start is accepted only when it is the occurrence's own start (its id is that instant in Unix
   * seconds): upstream needs a start on every occurrence write, so a title or agenda edit during a live
   * occurrence resends it unchanged. Upstream still rejects one for an occurrence that has ended.
   */
  private getOccurrenceStartTimeError(value: string, parsedMs: number, occurrenceId: string): string | null {
    if (!value) {
      return 'Start time is required';
    }

    if (Number.isNaN(parsedMs) || !this.isRfc3339CalendarDateTime(value)) {
      return 'Start time must be an RFC3339 date-time';
    }

    if (parsedMs <= Date.now() && parsedMs !== Number(occurrenceId) * 1000) {
      return 'Start time must be in the future';
    }

    return null;
  }

  /**
   * `Date.parse` rolls impossible components forward (`2030-02-30` becomes March 2, `T24:00` the next
   * day), so the occurrence would silently move to a day the caller never asked for. Each component is
   * checked against the real calendar instead.
   */
  private isRfc3339CalendarDateTime(value: string): boolean {
    const match = /^(\d{4})-(\d{2})-(\d{2})[Tt](\d{2}):(\d{2}):(\d{2})(?:\.\d+)?(?:[Zz]|[+-](\d{2}):(\d{2}))$/.exec(value);
    if (!match) {
      return false;
    }

    const [year, month, day, hour, minute, second] = match.slice(1, 7).map(Number);
    const offsetHour = match[7] === undefined ? 0 : Number(match[7]);
    const offsetMinute = match[8] === undefined ? 0 : Number(match[8]);
    const calendarDay = new Date(Date.UTC(year, month - 1, day));

    return (
      calendarDay.getUTCFullYear() === year &&
      calendarDay.getUTCMonth() === month - 1 &&
      calendarDay.getUTCDate() === day &&
      hour <= 23 &&
      minute <= 59 &&
      second <= 59 &&
      offsetHour <= 23 &&
      offsetMinute <= 59
    );
  }
}
