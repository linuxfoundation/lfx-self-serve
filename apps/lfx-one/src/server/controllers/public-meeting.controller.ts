// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { Meeting } from '@lfx-one/shared';
import {
  ERROR_CODES,
  MEETING_PASSWORD_HEADER,
  PUBLIC_ANONYMOUS_LIVE_MEETING_KEYS,
  PUBLIC_ANONYMOUS_PAST_MEETING_KEYS,
  PUBLIC_REGISTRATION_FIELD_LABELS,
  PUBLIC_REGISTRATION_FIELD_MAX_LENGTH,
  PUBLIC_SELF_REGISTRATION_RESPONSE_KEYS,
  ROOT_PROJECT_SLUG,
} from '@lfx-one/shared/constants';
import { MeetingVisibility, ProjectStage, QueryServiceMeetingType } from '@lfx-one/shared/enums';
import {
  CreateMeetingRegistrantRequest,
  MeetingRegistrant,
  PastMeeting,
  Project,
  PublicAnonymousLiveMeeting,
  PublicAnonymousPastMeeting,
  PublicMeetingProject,
  PublicMeetingRegistrationResponse,
} from '@lfx-one/shared/interfaces';
import {
  canJoinMeeting,
  getCurrentOrNextOccurrence,
  getPastMeetingResourceId,
  joinAsSentenceList,
  toPastMeetingHosts,
  truncateToUtf16Units,
} from '@lfx-one/shared/utils';
import { NextFunction, Request, Response } from 'express';

import { MicroserviceError, ResourceNotFoundError, ServiceValidationError } from '../errors';
import { AuthenticationError, AuthorizationError } from '../errors/authentication.error';
import {
  applyOrganizerAndHostKeyResult,
  buildSeriesTimeline,
  checkPastMeetingAccess,
  enrichMeetingsWithCreatedBy,
  getPublicMeetingInclude,
  getPublicPastMeetingInclude,
  resolveInvitedStatusForMeeting,
  resolveFullAccessExtras,
  resolveOrganizerAndHostKey,
  stripHostKey,
} from '../helpers/meeting.helper';
import { getStringQueryParam, validateUidParameter } from '../helpers/validation.helper';
import { AccessCheckService } from '../services/access-check.service';
import { logger } from '../services/logger.service';
import { MeetingService } from '../services/meeting.service';
import { getEffectiveEmail, getEffectiveUsername, getRealEmail, getRealUsername, isImpersonating } from '../utils/auth-helper';
import { ProjectService } from '../services/project.service';
import { generateM2MToken } from '../utils/m2m-token.util';
import { validatePassword } from '../utils/security.util';

/**
 * Controller for handling public meeting HTTP requests (no authentication required)
 */
export class PublicMeetingController {
  private meetingService: MeetingService = new MeetingService();
  private projectService: ProjectService = new ProjectService();
  private accessCheckService: AccessCheckService = new AccessCheckService();
  /**
   * GET /public/api/meetings/:id
   * Retrieves a single meeting by ID without requiring authentication
   */
  public async getMeetingById(req: Request, res: Response, next: NextFunction): Promise<void> {
    const { id } = req.params;

    const startTime = logger.startOperation(req, 'get_public_meeting_by_id', {
      meeting_id: id,
    });

    // The body depends on the passcode header and the session (host_key for organizers), neither of
    // which is part of the URL a cache keys on, so no cache may keep it.
    res.setHeader('Cache-Control', 'private, no-store');

    try {
      // Check if the meeting UID is provided
      if (!this.validateMeetingId(id, 'get_public_meeting_by_id', req, next)) {
        return;
      }

      // Save the user's original token before setting M2M token
      const originalToken = req.bearerToken;

      // Generate M2M token once for all operations
      const m2mToken = await this.setupM2MToken(req);

      // Get the meeting by ID using M2M token (all meetings are now v1_meeting type)
      let meeting = await this.fetchMeetingWithM2M(req, id, 'v1_meeting', m2mToken);
      if (!meeting) {
        // Throw a resource not found error (error handler will log)
        throw new ResourceNotFoundError('Meeting', id, {
          operation: 'get_public_meeting_by_id',
          service: 'public_meeting_controller',
          path: `/itx/meetings/${id}`,
        });
      }

      // ITX sends its own whole-series count, which can differ from the guest list. Only
      // resolveFullAccessExtras sets the total, so a failed count leaves it unset (#7738).
      delete meeting.registrant_count;

      const isAuthenticated = req.oidc?.isAuthenticated();

      // Guard on originalToken, not just isAuthenticated: this is an optional-auth route, so a
      // token-refresh failure can leave isAuthenticated() true with NO user token captured
      // (originalToken === undefined) while req.bearerToken still holds the M2M token. Running the
      // access check in that state would evaluate the application identity — which may hold writer
      // relations — and leak the host key. Fail closed unless we hold the user's own token.
      const canRunUserAccessCheck = isAuthenticated && originalToken !== undefined;

      // Fetch project, invited status, and organizer/host-key resolution in parallel. Each call
      // uses its own identity explicitly (M2M for project/invited-status; the captured user token
      // for organizer FGA + host-key fetch) so they don't race on the shared req.bearerToken
      // field. Folding the access-check into this Promise.all — instead of running it serially
      // after — cuts one round trip off the critical path for every authenticated caller
      // (LFXV2-2885), which materially reduces exposure to access-check NATS blips.
      // The invitation lookup also returns the viewer's own registrant rows, so the viewer's RSVPs
      // below need no second lookup (#6978).
      const [project, invitedResolution, organizerAndHostKey] = await Promise.all([
        this.projectService.getProjectById(req, meeting.project_uid, false),
        isAuthenticated
          ? resolveInvitedStatusForMeeting(req, meeting, getEffectiveEmail(req) || '', m2mToken)
          : Promise.resolve({ meeting: Object.assign(meeting, { invited: false }), registrants: [] as MeetingRegistrant[] }),
        canRunUserAccessCheck
          ? resolveOrganizerAndHostKey(req, this.accessCheckService, this.meetingService, meeting, originalToken)
          : Promise.resolve({ organizer: false, canViewHostKey: false } as const),
      ]);
      meeting = invitedResolution.meeting;

      if (!project) {
        throw new ResourceNotFoundError('Project', meeting.project_uid, {
          operation: 'get_public_meeting_by_id',
          service: 'public_meeting_controller',
          path: `/projects/${meeting.project_uid}`,
        });
      }

      // Apply organizer + host-key resolution. meeting.organizer is used by the private-meeting
      // access gate; meeting.host_key / can_view_host_key are the response-side host-key surface.
      // When we couldn't run the user access check (anonymous or missing user token), fail closed:
      // no organizer, no host key.
      applyOrganizerAndHostKeyResult(meeting, organizerAndHostKey);

      // Only the join page opts into hosts, own RSVPs and timeline, and the meetings-list drawer into the hosts alone.
      // Other callers retain the pre-existing non-organizer invitee count without waiting for opt-in reads.
      const include = getPublicMeetingInclude(getStringQueryParam(req, 'include'));
      // The date the viewer is on, so the invited total counts that date's guests (#7449). Blank reads as absent.
      const occurrenceId = getStringQueryParam(req, 'occurrence_id')?.trim() || undefined;
      const fullAccess = (meeting.visibility === MeetingVisibility.PUBLIC && !meeting.restricted) || meeting.invited || !!meeting.organizer;
      const enrichment = fullAccess
        ? resolveFullAccessExtras(
            req,
            this.meetingService,
            meeting,
            id,
            m2mToken,
            originalToken,
            invitedResolution.registrants,
            include,
            !!meeting.invited,
            occurrenceId
          )
        : Promise.resolve({} as Partial<Meeting>);

      // Resolves the foundation project server-side (LFXV2-3266) so anonymous visitors get
      // breadcrumb/attribution data without an authenticated /api/projects/:uid call from the
      // client. m2mToken is still active on req.bearerToken.
      // Organizer identity is authenticated-visible info (LFXV2-2802). For authenticated callers,
      // enrich created_by/owner from the live v1_meeting index (the ITX detail payload omits created_by);
      // for anonymous callers, skip that query and strip all three identity fields so we neither expose
      // them nor waste a call.
      const [parent, enrichedMeetings, extras] = await Promise.all([
        this.resolveParentProject(req, project),
        canRunUserAccessCheck ? enrichMeetingsWithCreatedBy(req, [meeting], (m) => m.id) : Promise.resolve([meeting]),
        enrichment,
      ]);
      meeting = Object.assign(enrichedMeetings[0], extras);
      const publicProject = await this.discloseMeetingProject(req, meeting, project, parent, originalToken);
      if (!canRunUserAccessCheck) {
        delete (meeting as Partial<Meeting>).organizers;
        delete (meeting as Partial<Meeting>).created_by;
        delete (meeting as Partial<Meeting>).owner;
      }

      // Log the success
      logger.success(req, 'get_public_meeting_by_id', startTime, { meeting_id: id, project_uid: meeting.project_uid, title: meeting.title });

      // Computed once against the full internal meeting (before any field stripping below) so every
      // response branch — including the anonymous/guest one — can tell the client whether the join
      // window is currently open. Mirrors the full-access client's own canJoinMeeting(meeting,
      // currentOccurrence) — bounded by the 40-minute end buffer and occurrence-aware for recurring
      // series — rather than isWithinJoinWindow's open-ended, series-start-only check used to gate
      // postMeetingLink. This is advisory for UI state only, never a bypass of that gate.
      const canJoin = canJoinMeeting(meeting, getCurrentOrNextOccurrence(meeting));

      if (meeting.visibility === MeetingVisibility.PUBLIC && !meeting.restricted) {
        res.json({
          meeting,
          project: publicProject,
          full_access: true,
          can_join: canJoin,
        });
        return;
      }

      // Authenticated registered participants, organizers, and project/committee writers can
      // access private/restricted meeting details without a password in the URL — their
      // registrant record or FGA writer/organizer relation is the gate. meeting.organizer derives
      // from v1_meeting#organizer, which the FGA model derives from project writer, committee
      // writer, and meeting coordinator roles, so all authorized managers have organizer=true.
      // host_key was already stripped above for anyone not authorized to view it.
      if (meeting.invited || meeting.organizer) {
        res.json({
          meeting,
          project: publicProject,
          full_access: true,
          can_join: canJoin,
        });
        return;
      }

      // Fallback for authenticated users: the invited flag can miss someone if the query
      // service OR lookup had a false negative. Re-check directly by email with M2M.
      if (isAuthenticated) {
        const userEmail = getEffectiveEmail(req);
        let fallbackMatch = false;
        // The rows the fallback lookups found, so the viewer's RSVPs need no further lookup (#6978).
        let fallbackRegistrants: MeetingRegistrant[] = [];
        if (userEmail) {
          try {
            fallbackRegistrants = await this.meetingService.getMeetingRegistrantsByEmail(req, id, userEmail, m2mToken);
            fallbackMatch = fallbackRegistrants.length > 0;
            if (fallbackMatch) {
              logger.warning(req, 'get_public_meeting_by_id', 'invited flag was false negative; email fallback succeeded', {
                meeting_id: id,
                email: userEmail,
              });
            }
          } catch (fallbackError) {
            logger.warning(req, 'get_public_meeting_by_id', 'Email registrant fallback check failed, continuing', {
              meeting_id: id,
              err: fallbackError,
            });
          }
        }
        // Alias-only admission must not grant the guest-list access of a primary-email match.
        const rosterInvited = fallbackMatch;
        // An alias row (meeting-invite preference) only matches through the user's other verified emails.
        if (!fallbackMatch && !isImpersonating(req)) {
          try {
            fallbackRegistrants = (await this.meetingService.getMeetingRegistrantsByVerifiedEmails(req, id, userEmail || undefined)).registrants;
            fallbackMatch = fallbackRegistrants.length > 0;
          } catch (fallbackError) {
            logger.warning(req, 'get_public_meeting_by_id', 'Verified-email registrant check failed, continuing to password gate', {
              meeting_id: id,
              err: fallbackError,
            });
          }
        }
        if (fallbackMatch) {
          meeting.invited = true;
          Object.assign(
            meeting,
            await resolveFullAccessExtras(
              req,
              this.meetingService,
              meeting,
              id,
              m2mToken,
              originalToken,
              fallbackRegistrants,
              include,
              rosterInvited,
              occurrenceId
            )
          );
          res.json({
            meeting,
            project: publicProject,
            full_access: true,
            can_join: canJoin,
          });
          return;
        }
      }

      // Check if the user has passed in a password, if so, check if it's correct
      const password = this.getRequestMeetingPassword(req);
      if (!this.validateMeetingPassword(password, meeting.password as string, 'get_public_meeting_by_id', req, next)) {
        return;
      }

      // A correct password only proves the caller has the shared link/passcode — not that they
      // have a real session with access (organizer/invitee/member). Anonymous visitors and
      // password-only guests both land here, so neither gets agenda, materials, or date/time:
      // only the title + enough context to join as a guest (per Nirav/Jordan — a private meeting
      // must show nothing beyond that without login).
      res.json({
        meeting: this.toAnonymousLiveMeetingResponse(meeting),
        project: publicProject,
        full_access: false,
        can_join: canJoin,
      });
    } catch (error) {
      // Error handler will log
      next(error);
    }
  }

  /**
   * GET /public/api/meetings/past/:id
   * Retrieves a past meeting by ID with tiered access based on authentication and membership
   */
  public async getPublicPastMeetingById(req: Request, res: Response, next: NextFunction): Promise<void> {
    const { id } = req.params;

    const startTime = logger.startOperation(req, 'get_public_past_meeting_by_id', {
      past_meeting_id: id,
    });

    // The body depends on the session and the caller's grants, neither of which is part of the URL a cache keys on.
    res.setHeader('Cache-Control', 'private, no-store');

    try {
      if (!this.validateMeetingId(id, 'get_public_past_meeting_by_id', req, next)) {
        return;
      }

      // Save the user's original token before setting M2M token
      const originalToken = req.bearerToken;

      // Generate M2M token once for all operations
      const m2mToken = await this.setupM2MToken(req);

      // Fetch past meeting (throws ResourceNotFoundError if not found)
      const meeting = await this.meetingService.getPastMeetingById(req, id);

      const isAuthenticated = req.oidc?.isAuthenticated();

      // Fetch project
      const project = await this.projectService.getProjectById(req, meeting.project_uid, false);
      if (!project) {
        throw new ResourceNotFoundError('Project', meeting.project_uid, {
          operation: 'get_public_past_meeting_by_id',
          service: 'public_meeting_controller',
          path: `/projects/${meeting.project_uid}`,
        });
      }

      // Resolves the foundation project server-side (LFXV2-3266) — see getMeetingById for why.
      const parent = await this.resolveParentProject(req, project);
      const publicProject = await this.discloseMeetingProject(req, meeting, project, parent, originalToken);

      // Check organizer status for authenticated users using user token
      let isOrganizer = false;
      // FGA `v1_past_meeting#summary_approver` (organizer or host): lets a Meeting Host review the AI summary.
      let canReviewSummary = false;
      if (isAuthenticated && originalToken !== undefined) {
        req.bearerToken = originalToken;
        try {
          const [meetingWithAccess] = await this.accessCheckService.addPastMeetingSummaryAccessToResources(req, [
            { ...meeting, id: meeting.meeting_and_occurrence_id ?? id },
          ]);
          isOrganizer = meetingWithAccess.organizer ?? false;
          canReviewSummary = meetingWithAccess.can_review_summary ?? false;
        } catch {
          isOrganizer = false;
          canReviewSummary = false;
        }
        req.bearerToken = m2mToken;
      }

      logger.debug(req, 'get_public_past_meeting_by_id', 'Organizer check result', {
        past_meeting_id: id,
        is_organizer: isOrganizer,
        is_authenticated: !!isAuthenticated,
        has_original_token: originalToken !== undefined,
      });

      // Determine full access based on visibility and membership
      const fullAccess = await checkPastMeetingAccess(req, meeting, m2mToken, isOrganizer);

      logger.success(req, 'get_public_past_meeting_by_id', startTime, {
        past_meeting_id: id,
        full_access: fullAccess,
      });

      // Include organizer flag for authenticated users with full access
      if (fullAccess) {
        meeting.organizer = isOrganizer;
        meeting.can_review_summary = canReviewSummary;
      }

      // The join page's attendance stats and organizer chip read these instead of loading the participant
      // list in the browser (#6978); /past-meetings/:uid/participants also hides the rows from viewers who
      // are not on them. The read fails on a partial page walk, so a short list leaves the counts out rather
      // than understating them.
      if (fullAccess && isAuthenticated && originalToken !== undefined) {
        if (getPublicPastMeetingInclude(getStringQueryParam(req, 'include'))) {
          // The meetings-list drawer already has the counts from its row, so it asks for the hosts alone (#6979).
          await this.addPastMeetingHosts(req, meeting, id, isOrganizer, m2mToken);
        } else {
          try {
            const participants = await this.meetingService.getPastMeetingParticipants(req, getPastMeetingResourceId(meeting), true);
            meeting.participant_count = participants.length;
            meeting.attended_count = participants.filter((p) => p.is_attended).length;
            meeting.individual_registrants_count = participants.filter((p) => p.is_invited).length;
            // Hosts go only to the viewers the participants endpoint would show the rows to.
            if (isOrganizer || (await this.meetingService.isPastMeetingParticipantViewer(req, participants))) {
              meeting.roster_hosts = toPastMeetingHosts(participants);
            }
          } catch (error) {
            logger.warning(req, 'get_public_past_meeting_by_id', 'Participant counts unavailable', { past_meeting_id: id, err: error });
          }
        }
      }

      // Past meetings never surface the Zoom host key — strip it unconditionally.
      stripHostKey(meeting);

      // Organizer identity is authenticated-visible info (LFXV2-2802). For authenticated callers, enrich
      // created_by/owner from the live v1_meeting index (webhook-created past meetings lack a human
      // created_by, and v1_past_meeting never carries owner); for anonymous callers, skip that query
      // and strip all three identity fields (created_by is present as zoom.webhooks).
      const hasUserSession = isAuthenticated && originalToken !== undefined;
      let enrichedMeeting = meeting;
      if (hasUserSession) {
        [enrichedMeeting] = await enrichMeetingsWithCreatedBy(req, [meeting], (m) => m.meeting_id);
      } else {
        delete (meeting as Partial<Meeting>).organizers;
        delete (meeting as Partial<Meeting>).created_by;
        delete (meeting as Partial<Meeting>).owner;
      }

      // Authenticated full-access callers keep the whole detail; anonymous full-access callers
      // get the allowlist. Non-full-access callers keep the basic UI projection, including
      // created_by/owner only for authenticated callers per the strip above.
      let meetingResponse: Partial<PastMeeting>;
      if (fullAccess && hasUserSession) {
        meetingResponse = enrichedMeeting;
      } else if (fullAccess) {
        meetingResponse = this.toAnonymousPastMeetingResponse(enrichedMeeting);
      } else {
        meetingResponse = {
          id: enrichedMeeting.id,
          title: enrichedMeeting.title,
          visibility: enrichedMeeting.visibility,
          meeting_type: enrichedMeeting.meeting_type,
          restricted: enrichedMeeting.restricted,
          start_time: enrichedMeeting.start_time,
          scheduled_start_time: enrichedMeeting.scheduled_start_time,
          scheduled_end_time: enrichedMeeting.scheduled_end_time,
          duration: enrichedMeeting.duration,
          recurrence: enrichedMeeting.recurrence,
          recording_enabled: enrichedMeeting.recording_enabled,
          transcript_enabled: enrichedMeeting.transcript_enabled,
          youtube_upload_enabled: enrichedMeeting.youtube_upload_enabled,
          show_meeting_attendees: enrichedMeeting.show_meeting_attendees,
          ai_summary_enabled: enrichedMeeting.ai_summary_enabled,
          project_uid: enrichedMeeting.project_uid,
          meeting_id: enrichedMeeting.meeting_id,
          created_by: enrichedMeeting.created_by,
          owner: enrichedMeeting.owner,
        };
      }

      res.json({
        meeting: meetingResponse,
        project: publicProject,
        full_access: fullAccess,
      });
    } catch (error) {
      next(error);
    }
  }

  /**
   * GET /public/api/meetings/:id/occurrences
   * Returns the series timeline for a meeting: past occurrences (from v1_past_meeting
   * records) plus a minimal projection of the live series' current/future occurrences.
   * Timestamps only — no titles, passwords, or join info. Private/restricted series are
   * gated by the same access chain as getMeetingById (password, registrant, organizer).
   */
  public async getMeetingOccurrences(req: Request, res: Response, next: NextFunction): Promise<void> {
    const { id } = req.params;

    const startTime = logger.startOperation(req, 'get_public_meeting_occurrences', {
      meeting_id: id,
    });

    // Gated by the passcode header and the session, not the URL — see getMeetingById.
    res.setHeader('Cache-Control', 'private, no-store');

    try {
      if (!this.validateMeetingId(id, 'get_public_meeting_occurrences', req, next)) {
        return;
      }

      // Save the user's original token before setting M2M token (needed for the organizer check)
      const originalToken = req.bearerToken;
      const m2mToken = await this.setupM2MToken(req);

      const liveMeeting = await this.meetingService.getMeetingById(req, id, 'v1_meeting', { access: false }).catch(() => null);

      // Fail closed: when the live series can't be loaded, its visibility can't be
      // verified, so the timeline is not exposed.
      const allowed = liveMeeting ? await this.canViewSeriesTimeline(req, liveMeeting, m2mToken, originalToken) : false;
      if (!allowed || !liveMeeting) {
        next(
          new AuthorizationError('Not authorized to view this meeting series', {
            operation: 'get_public_meeting_occurrences',
            service: 'public_meeting_controller',
            path: req.path,
          })
        );
        return;
      }

      const response = await buildSeriesTimeline(req, this.meetingService, liveMeeting, id);

      logger.success(req, 'get_public_meeting_occurrences', startTime, {
        meeting_id: id,
        past_count: response.past.length,
        future_count: response.future.length,
      });

      res.json(response);
    } catch (error) {
      // Error handler will log
      next(error);
    }
  }

  public async postMeetingJoinUrl(req: Request, res: Response, next: NextFunction): Promise<void> {
    const { id } = req.params;
    const password = this.getRequestMeetingPassword(req);
    // While impersonating, the viewer joins as themselves, never as the impersonation target. The
    // client-supplied email is the target's (the SSR user is overridden), so it is ignored in favor
    // of the real session's identity.
    const impersonating = isImpersonating(req);
    const bodyEmail = !impersonating && typeof req.body.email === 'string' ? req.body.email.trim() : '';
    const email: string = bodyEmail || (impersonating ? getRealEmail(req) : getEffectiveEmail(req)) || '';
    const username = impersonating ? getRealUsername(req) : getEffectiveUsername(req);
    const startTime = logger.startOperation(req, 'post_meeting_link', {
      meeting_id: id,
    });

    try {
      // Check if the meeting UID is provided
      if (!this.validateMeetingId(id, 'post_meeting_link', req, next)) {
        return;
      }

      const meeting = await this.fetchMeetingWithM2M(req, id, 'v1_meeting');

      if (!meeting) {
        throw new ResourceNotFoundError('Meeting', id, {
          operation: 'post_meeting_link',
          service: 'public_meeting_controller',
          path: `/itx/meetings/${id}`,
        });
      }

      // Check if the user has passed in a password, if so, check if it's correct
      if (!this.validateMeetingPassword(password, meeting.password as string, 'post_meeting_link', req, next)) {
        return;
      }

      // Check if the meeting is within the allowed join time window
      if (!this.isWithinJoinWindow(meeting)) {
        const earlyJoinMinutes = meeting?.early_join_time_minutes ?? 10;

        const validationError = ServiceValidationError.forField('timing', `You can join the meeting up to ${earlyJoinMinutes} minutes before the start time`, {
          operation: 'post_meeting_link',
          service: 'public_meeting_controller',
          path: req.path,
        });

        next(validationError);
        return;
      }

      // For restricted meetings, validate the user is registered. Match by email OR username
      // so accounts whose auth email differs from their invited registrant email still resolve.
      // The matched registrant's stored email is then used for the upstream join_link call.
      let joinEmail = email;
      if (meeting.restricted) {
        const matchedRegistrant = await this.restrictedMeetingCheck(req, email, username, id);
        if (matchedRegistrant.email) {
          joinEmail = matchedRegistrant.email;
        }
      }

      const joinUrlData = await this.meetingService.getMeetingJoinUrl(req, id, joinEmail);

      // Log the success
      logger.success(req, 'post_meeting_link', startTime, {
        meeting_id: id,
        project_uid: meeting.project_uid,
        title: meeting.title,
      });

      res.json(joinUrlData);
    } catch (error) {
      // Error handler will log
      next(error);
    }
  }

  /**
   * POST /public/api/meetings/register
   * Registers an authenticated user to a public, non-restricted meeting.
   *
   * Meeting validation (public + non-restricted check) uses M2M so the GET endpoint's viewer
   * FGA check doesn't block users who aren't yet registered. The user's bearer token is then
   * restored before calling POST /itx/meetings/{id}/registrants/self so the meeting service
   * sources identity from the caller's JWT. Authentication is required; unauthenticated
   * requests receive 401.
   */
  public async registerForPublicMeeting(req: Request, res: Response, next: NextFunction): Promise<void> {
    // Ahead of every shape check below, so an anonymous caller is answered with "sign in" rather than
    // walked through the field rules of a route it cannot reach. The length and required-field
    // rejections name the exact fields, labels and cap, which is what the registration modal needs
    // and precisely what an unauthenticated prober should not be handed.
    //
    // The token is checked alongside the session for the same reason it is elsewhere on this
    // optional-auth surface: a refresh failure can leave `isAuthenticated()` true with no user token
    // captured, and this route has to post as the caller.
    if (!req.oidc?.isAuthenticated() || !req.bearerToken) {
      return next(
        new AuthenticationError('Authentication required to register for a meeting', {
          operation: 'register_for_public_meeting',
          service: 'public_meeting_controller',
          path: req.path,
        })
      );
    }

    const userToken = req.bearerToken;
    const registrantData = this.toSelfRegistration(req.body);
    const meetingId = registrantData.meeting_id;

    // Reject an over-length identifier rather than truncating it. `toSelfRegistration` caps the
    // free-text fields, but truncating one of these three would turn an unusable value into a
    // different, valid-looking one: a lookup against the wrong meeting, an invite sent to an address
    // nobody asked for, or a registration scoped to the wrong occurrence. Rejected by name so the
    // caller isn't told a field it did send was missing.
    //
    // Ahead of `startOperation`, because these are the only fields that reach it untruncated and it
    // logs `meeting_id` verbatim — checking after would put an unbounded value in the logs, which is
    // exactly what the cap exists to prevent. `apiErrorHandler` logs the rejection centrally.
    //
    // Length is measured on the stored form rather than the submitted one — `email` is already
    // lowercased here, and lowercasing can lengthen a value for a handful of Unicode code points. The
    // stored form is what has to fit, so that's what's checked.
    const identifiers = {
      meeting_id: meetingId,
      email: registrantData.email,
      occurrence_id: registrantData.occurrence_id ?? '',
    };
    const overLength = (Object.keys(identifiers) as (keyof typeof identifiers)[]).filter(
      (field) => identifiers[field].length > PUBLIC_REGISTRATION_FIELD_MAX_LENGTH
    );

    if (overLength.length > 0) {
      return next(
        ServiceValidationError.fromFieldErrors(
          Object.fromEntries(overLength.map((field) => [field, `Must be ${PUBLIC_REGISTRATION_FIELD_MAX_LENGTH} characters or fewer`])),
          // The cause goes in the top-level message, not only in `errors[]`: the one consumer of this
          // endpoint shows the top-level message — serialized as the body's `error` key, since
          // `BaseApiError.toResponse` emits no `message`. It prefers the field array only when that
          // message is one `ServiceValidationError` built itself around a wire key, which this one is
          // not. A generic "validation failed" here would leave the registrant with no idea which
          // field to shorten.
          //
          // Labels rather than wire keys, because this string is read by someone looking at a form.
          `${joinAsSentenceList(overLength.map((field) => PUBLIC_REGISTRATION_FIELD_LABELS[field]))} must be ${PUBLIC_REGISTRATION_FIELD_MAX_LENGTH} characters or fewer.`,
          {
            operation: 'register_for_public_meeting',
            service: 'public_meeting_controller',
            path: req.path,
          }
        )
      );
    }

    const startTime = logger.startOperation(req, 'register_for_public_meeting', {
      meeting_id: meetingId,
    });

    try {
      if (!this.validateMeetingId(meetingId, 'register_for_public_meeting', req, next)) {
        return;
      }

      // The missing fields are named individually in the top-level message for the same reason as the
      // length rejection above: that message is the only part of this error the registration modal
      // shows, so a generic "validation failed" here is what turns a fixable empty field into an
      // unexplained failure.
      //
      // Only the two name fields are required. `meeting_id` is already covered by
      // `validateMeetingId` above, and `email` never reaches upstream on this route —
      // `addMeetingRegistrantSelf` posts to `/registrants/self`, where the meeting service takes
      // identity off the caller's JWT — so requiring it would reject correct requests.
      const missing = (['first_name', 'last_name'] as const).filter((field) => !registrantData[field]);

      if (missing.length > 0) {
        const labels = missing.map((field) => PUBLIC_REGISTRATION_FIELD_LABELS[field]);

        return next(
          ServiceValidationError.fromFieldErrors(
            Object.fromEntries(missing.map((field, index) => [field, `${labels[index]} is required`])),
            `${joinAsSentenceList(labels)} ${missing.length > 1 ? 'are' : 'is'} required.`,
            {
              operation: 'register_for_public_meeting',
              service: 'public_meeting_controller',
              path: req.path,
            }
          )
        );
      }

      let meeting: Awaited<ReturnType<typeof this.meetingService.getMeetingById>>;
      try {
        await this.setupM2MToken(req);
        meeting = await this.meetingService.getMeetingById(req, meetingId, 'v1_meeting', { access: false });
      } finally {
        req.bearerToken = userToken;
      }

      if (!meeting) {
        throw new ResourceNotFoundError('Meeting', meetingId, {
          operation: 'register_for_public_meeting',
          service: 'public_meeting_controller',
          path: `/itx/meetings/${meetingId}`,
        });
      }

      const authError = this.checkMeetingIsPublicAndNotRestricted(req, meeting);
      if (authError) return next(authError);

      const newRegistrant = await this.meetingService.addMeetingRegistrantSelf(req, meetingId, registrantData);

      logger.success(req, 'register_for_public_meeting', startTime, {
        meeting_id: meetingId,
        // `?? null` because the no-body branch omits `uid` rather than inventing one, and Pino drops
        // undefined — which would log as a success line with no `registrant_uid` field at all.
        registrant_uid: newRegistrant.uid ?? null,
      });

      res.status(201).json(this.toSelfRegistrationResponse(newRegistrant));
    } catch (error) {
      // Error handler will log
      next(error);
    }
  }

  /**
   * Resolves a project's foundation (parent) for public meeting responses (LFXV2-3266), so the
   * client never needs its own authenticated `/api/projects/:uid` call to show it. Root-level
   * projects have no meaningful parent — `ROOT_PROJECT_SLUG` maps to `null`, mirroring the
   * client-side rule this replaces. Never throws: a missing/unresolvable parent degrades to
   * `null` rather than failing the whole meeting response.
   */
  private async resolveParentProject(req: Request, project: Pick<Project, 'parent_uid'>): Promise<Project | null> {
    if (!project.parent_uid) {
      return null;
    }

    try {
      const parent = await this.projectService.getProjectById(req, project.parent_uid, false);
      return parent?.slug === ROOT_PROJECT_SLUG ? null : parent;
    } catch (error) {
      logger.warning(req, 'resolve_parent_project', 'Failed to resolve parent project, continuing without it', {
        parent_uid: project.parent_uid,
        err: error,
      });
      return null;
    }
  }

  /**
   * Adds only the host participants to a past meeting, for `include=hosts` (#6979), without the full participant walk or the counts.
   * @description The same viewers get them as from the full read: organizers, and people on the participant rows, found by one
   * lookup instead of by scanning the list. Both reads take the M2M token explicitly, like the count walk; a failed read leaves `roster_hosts` out.
   */
  private async addPastMeetingHosts(req: Request, meeting: PastMeeting, id: string, isOrganizer: boolean, m2mToken: string): Promise<void> {
    const pastMeetingUid = getPastMeetingResourceId(meeting);
    try {
      if (!isOrganizer && !(await this.meetingService.isCallerPastMeetingParticipant(req, pastMeetingUid, m2mToken))) return;
      meeting.roster_hosts = await this.meetingService.getPastMeetingHosts(req, pastMeetingUid, m2mToken);
    } catch (error) {
      logger.warning(req, 'get_public_past_meeting_by_id', 'Past meeting hosts unavailable', { past_meeting_id: id, err: error });
    }
  }

  /**
   * The project block a public meeting response may carry (#7834). These routes read projects with the
   * application token, so a `Formation - Confidential` project or parent is named only to a caller whose own
   * grants allow it. A hidden project also loses the meeting's copy of its name, slug and logo, and its group
   * names, which often carry the project's name; the meeting itself still loads and can be joined.
   */
  private async discloseMeetingProject(
    req: Request,
    meeting: Meeting | PastMeeting,
    project: Project,
    parent: Project | null,
    originalToken: string | undefined
  ): Promise<PublicMeetingProject | null> {
    if (!(await this.canDiscloseProject(req, project, originalToken))) {
      delete meeting.project_name;
      delete meeting.project_slug;
      delete meeting.project_logo_url;
      // The uids stay, because the access checks match on them.
      meeting.committees?.forEach((committee) => delete committee.name);
      return null;
    }

    const visibleParent = parent && (await this.canDiscloseProject(req, parent, originalToken)) ? parent : null;
    return this.toPublicMeetingProject(project, visibleParent);
  }

  /**
   * `auditor_guard` is the platform's own answer to "may this person see the project": it holds for the
   * formation team and for direct or inherited grants, and ignores the `public` flag. Fails closed without
   * the caller's own token, so the application identity is never the one checked.
   */
  private async canDiscloseProject(req: Request, project: Project, originalToken: string | undefined): Promise<boolean> {
    if (project.stage !== ProjectStage.FormationConfidential) {
      return true;
    }
    if (!req.oidc?.isAuthenticated() || originalToken === undefined) {
      return false;
    }

    return this.accessCheckService.checkSingleAccess(req, { resource: 'project', id: project.uid, access: 'auditor_guard' }, { bearerToken: originalToken });
  }

  /**
   * Builds the slim `PublicMeetingProject` payload shared by every public meeting response
   * branch — kept as one helper so `parent` (LFXV2-3266) can't be added to some call sites and
   * missed on others.
   */
  private toPublicMeetingProject(project: Project, parent: Project | null): PublicMeetingProject {
    return {
      name: project.name,
      slug: project.slug,
      logo_url: project.logo_url,
      uid: project.uid,
      parent_uid: project.parent_uid,
      parent: parent ? { uid: parent.uid, name: parent.name, slug: parent.slug } : null,
    };
  }

  /**
   * Narrows a self-registration request body to the fields a person may state about themselves.
   *
   * `/public/api` is `auth: 'optional'`, but `registerForPublicMeeting` requires a session of its own
   * and sends the write under the registrant's *own* bearer token — the M2M token it mints covers the
   * meeting lookup and is swapped back before the write. So what survives this function is written as
   * the caller, not as the application. The body used to be assigned wholesale, which let a caller set
   * `host: true` — upstream documents that as "access to host key for the meeting" — or claim
   * membership of a committee by passing `committee_uid`. Neither is the caller's to decide, so both
   * are dropped here rather than left to upstream's discretion.
   *
   * An allowlist rather than a denylist: a field added to `CreateMeetingRegistrantRequest` later
   * should have to be opted in to the public path deliberately, not inherit it.
   *
   * Values are narrowed, not just keys. The route mounts the handler bare — no express-validator — so
   * the parameter is `unknown` rather than the request interface, which would be an assertion about a
   * shape nothing produced. Anything that isn't a string is dropped, which is what stops an object or
   * array from clearing the caller's `if (!registrantData.email …)` gate and reaching upstream.
   *
   * Identity is not this function's to set. The write lands on `/itx/meetings/:id/registrants/self`,
   * and `addMeetingRegistrantSelf` sends neither `email` nor `username` — the meeting service reads
   * both off the caller's JWT, which is the only reason a route reachable this way can attribute a
   * row at all. This helper used to derive a prefix-stripped LFID from the session and hand it over;
   * the service dropped it on the way out, so attribution was decided twice and applied once. Deriving
   * it here is gone rather than plumbed through: a payload field would be the caller asserting an
   * identity, which is exactly what the `self` endpoint exists to stop. `email` is still narrowed and
   * lowercased because the caller's length guard measures it and the shared request type requires it.
   *
   * The three identifiers — `meeting_id`, `email` and `occurrence_id` — are trimmed but not truncated,
   * unlike the free-text fields, because truncating one would turn an unusable value into a different,
   * valid-looking one. The caller rejects an over-length one by name instead, so the response says
   * what was actually wrong.
   *
   * Registering someone else's address is not reachable through this route: the handler rejects an
   * anonymous caller, and the row upstream stores carries the session's address whatever the body
   * said. A paragraph describing that abuse used to sit here, from when the endpoint accepted the
   * submitted address as the registrant's.
   *
   * The form no longer offers the choice either: `PublicRegistrationModalComponent` renders the
   * prefilled address read-only whenever the session carries one, so nobody can type a second address
   * of theirs and be registered under their primary one without being told. Rejecting a differing
   * address here instead would be answering a request the UI can no longer make, and would fail the
   * caller over a field upstream discards.
   */
  private toSelfRegistration(body: unknown): CreateMeetingRegistrantRequest {
    const raw = (body ?? {}) as Record<string, unknown>;
    const text = (key: string): string =>
      typeof raw[key] === 'string' ? truncateToUtf16Units((raw[key] as string).trim(), PUBLIC_REGISTRATION_FIELD_MAX_LENGTH) : '';
    // Identifiers are narrowed and trimmed but never truncated — see the length branch in
    // `registerForPublicMeeting`, which rejects them by name instead.
    const identity = (key: string): string => (typeof raw[key] === 'string' ? (raw[key] as string).trim() : '');
    // Normalised for the caller's over-length guard and because the shared request type requires the
    // field, not because upstream reads it — `/registrants/self` takes the address off the JWT.
    const submittedEmail = identity('email').toLowerCase();
    const jobTitle = text('job_title');
    const orgName = text('org_name');
    const occurrenceId = identity('occurrence_id');

    return {
      meeting_id: identity('meeting_id'),
      email: submittedEmail,
      first_name: text('first_name'),
      last_name: text('last_name'),
      host: false,
      ...(jobTitle ? { job_title: jobTitle } : {}),
      ...(orgName ? { org_name: orgName } : {}),
      // Which occurrences the registration covers is part of what a registrant states about their own
      // attendance, so it stays allowlisted even though no in-app caller sends it yet.
      ...(occurrenceId ? { occurrence_id: occurrenceId } : {}),
    };
  }

  /**
   * Narrows a self-registration write response to the registrant's own row.
   *
   * The upstream write response is passed through `fromUpstreamRegistrant`, which renames four keys
   * and spreads the rest — so whatever `/registrants/self` chose to return travels out of this route
   * unread. That is fine on the authenticated registrant routes, whose callers already hold committee
   * read access; it is not fine here. `/public/api/meetings/register` is the one registrant write an
   * anonymous-by-default route serves, and upstream's row carries audit fields (`created_by`,
   * `updated_by`) that are nested user objects, not identifier strings — a full name, an address and
   * a username belonging to whoever last edited the meeting's roster.
   *
   * An allowlist rather than a denylist, on the same reasoning as `toSelfRegistration`: a field added
   * to the upstream row later has to be named here before a public caller can see it, instead of
   * leaking until someone notices. What survives is the registrant's own record — the identifiers
   * they submitted, the timestamps of their own row, and the avatar the page shows them.
   *
   * A key upstream did not return is dropped rather than stated as `undefined`, so the response still
   * reads as "the write response didn't say" rather than "upstream stored nothing" — the distinction
   * `fromUpstreamRegistrant` is careful to preserve. The in-app caller
   * (`PublicRegistrationModalComponent`) reads none of these fields; it forwards a `registered: true`
   * flag and discards the row, so narrowing costs the UI nothing.
   *
   * The allowlist and the return type both come from `PUBLIC_SELF_REGISTRATION_RESPONSE_KEYS`, so the
   * client cannot go on typing this as a full `MeetingRegistrant` while the wire carries twelve keys.
   *
   * The parameter is a `Partial` because the service's no-body fallback is one: a write upstream
   * acknowledged without a body knows only what was submitted, and `host`, `created_at` and
   * `updated_at` are three of the twelve keys here that it cannot honestly answer. The `!== undefined`
   * filter is what turns that into omission rather than a fabricated value.
   */
  private toSelfRegistrationResponse(registrant: Partial<MeetingRegistrant>): PublicMeetingRegistrationResponse {
    return Object.fromEntries(
      PUBLIC_SELF_REGISTRATION_RESPONSE_KEYS.filter((field) => registrant[field] !== undefined).map((field) => [field, registrant[field]])
    );
  }

  /**
   * Project anonymous full-access past-meeting detail through an allowlist rather than
   * a denylist, so new upstream identity or credential fields cannot pass through by default.
   */
  private toAnonymousPastMeetingResponse(meeting: PastMeeting): PublicAnonymousPastMeeting {
    return Object.fromEntries(PUBLIC_ANONYMOUS_PAST_MEETING_KEYS.filter((field) => meeting[field] !== undefined).map((field) => [field, meeting[field]]));
  }

  /**
   * Projects a live/upcoming meeting down to the anonymous/guest-access allowlist through an
   * allowlist rather than a denylist, so new upstream fields (agenda, materials, date/time,
   * password) cannot pass through by default to a caller who only has the shared password.
   */
  private toAnonymousLiveMeetingResponse(meeting: Meeting): PublicAnonymousLiveMeeting {
    return Object.fromEntries(PUBLIC_ANONYMOUS_LIVE_MEETING_KEYS.filter((field) => meeting[field] !== undefined).map((field) => [field, meeting[field]]));
  }

  /**
   * Sets up M2M token for API calls
   */
  private async setupM2MToken(req: Request): Promise<string> {
    const startTime = logger.startOperation(req, 'setup_m2m_token');

    const m2mToken = await generateM2MToken(req);
    req.bearerToken = m2mToken;

    logger.success(req, 'setup_m2m_token', startTime, {
      has_token: !!m2mToken,
    });

    return m2mToken;
  }

  /**
   * Validates meeting ID parameter
   */
  private validateMeetingId(id: string, operation: string, req: Request, next: NextFunction): boolean {
    return validateUidParameter(id, req, next, {
      operation,
      service: 'public_meeting_controller',
    });
  }

  /**
   * Returns an AuthorizationError if the meeting is non-public or restricted, or null if valid.
   */
  private checkMeetingIsPublicAndNotRestricted(req: Request, meeting: Pick<Meeting, 'visibility' | 'restricted'>): AuthorizationError | null {
    if (meeting.visibility !== MeetingVisibility.PUBLIC) {
      return new AuthorizationError('Registration is not allowed for non-public meetings', {
        operation: 'register_for_public_meeting',
        service: 'public_meeting_controller',
        path: req.path,
      });
    }
    if (meeting.restricted) {
      return new AuthorizationError('Registration is not allowed for restricted meetings', {
        operation: 'register_for_public_meeting',
        service: 'public_meeting_controller',
        path: req.path,
      });
    }
    return null;
  }

  /**
   * Access gate for the public series-timeline endpoint, mirroring getMeetingById's chain:
   * public non-restricted series are open; private/restricted series require a valid
   * password, a registrant record (checked via M2M, matching the invited fallback), or an
   * organizer relation (checked with the user's own token — never the M2M identity).
   * Restores the M2M token on req before returning.
   */
  private async canViewSeriesTimeline(req: Request, meeting: Meeting, m2mToken: string, originalToken: string | undefined): Promise<boolean> {
    if (meeting.visibility === MeetingVisibility.PUBLIC && !meeting.restricted) {
      return true;
    }

    // The passcode arrives in a request header (never the GET query string, which lands
    // in access logs and caches — CodeQL js/sensitive-get-query).
    const password = req.headers[MEETING_PASSWORD_HEADER];
    if (typeof password === 'string' && password && validatePassword(password, meeting.password as string)) {
      return true;
    }

    if (!req.oidc?.isAuthenticated()) {
      return false;
    }

    const email = getEffectiveEmail(req);
    if (email) {
      try {
        const registrants = await this.meetingService.getMeetingRegistrantsByEmail(req, meeting.id, email, m2mToken);
        if (registrants.length > 0) {
          return true;
        }
      } catch (error) {
        logger.warning(req, 'get_public_meeting_occurrences', 'Registrant check failed, continuing to organizer check', {
          meeting_id: meeting.id,
          err: error,
        });
      }
    }

    if (!isImpersonating(req)) {
      try {
        const { registrants } = await this.meetingService.getMeetingRegistrantsByVerifiedEmails(req, meeting.id, email || undefined);
        if (registrants.length > 0) {
          return true;
        }
      } catch (error) {
        logger.warning(req, 'get_public_meeting_occurrences', 'Verified-email registrant check failed, continuing to organizer check', {
          meeting_id: meeting.id,
          err: error,
        });
      }
    }

    // Guard on originalToken, not just isAuthenticated: running the access check while the
    // M2M token is active would evaluate the application identity and could leak access.
    if (originalToken !== undefined) {
      req.bearerToken = originalToken;
      try {
        const meetingWithAccess = await this.accessCheckService.addAccessToResource(req, { ...meeting }, 'v1_meeting', 'organizer');
        if (meetingWithAccess.organizer) {
          return true;
        }
      } catch (error) {
        logger.warning(req, 'get_public_meeting_occurrences', 'Organizer check failed, denying series timeline access', {
          meeting_id: meeting.id,
          err: error,
        });
      } finally {
        req.bearerToken = m2mToken;
      }
    }

    return false;
  }

  /**
   * Reads the meeting passcode from the request header the client sends it in, keeping it out of
   * request URLs. A `?password=` query param is ignored.
   */
  private getRequestMeetingPassword(req: Request): string {
    const fromHeader = req.headers[MEETING_PASSWORD_HEADER];
    return typeof fromHeader === 'string' ? fromHeader : '';
  }

  /**
   * Validates meeting password
   */
  private validateMeetingPassword(password: string, meetingPassword: string, operation: string, req: Request, next: NextFunction): boolean {
    if (!password || !validatePassword(password, meetingPassword)) {
      const validationError = ServiceValidationError.forField('password', 'Invalid password', {
        operation,
        service: 'public_meeting_controller',
        path: req.path,
      });

      next(validationError);
      return false;
    }
    return true;
  }

  /**
   * Fetches meeting with M2M token setup
   * @param req - Express request object
   * @param id - Meeting ID
   * @param meetingType - Type of meeting query
   * @param m2mToken - Optional pre-generated M2M token (will be generated if not provided)
   */
  private async fetchMeetingWithM2M(req: Request, id: string, meetingType: QueryServiceMeetingType = 'v1_meeting', m2mToken?: string) {
    const startTime = logger.startOperation(req, 'fetch_meeting_with_m2m', {
      meeting_id: id,
    });

    // Use provided token or generate a new one
    if (m2mToken) {
      req.bearerToken = m2mToken;
    } else {
      await this.setupM2MToken(req);
    }
    const meeting = await this.meetingService.getMeetingById(req, id, meetingType, { access: false });

    logger.success(req, 'fetch_meeting_with_m2m', startTime, {
      meeting_id: meeting.id,
    });

    return meeting;
  }

  /**
   * Checks if the current time is within the allowed join window for a meeting
   */
  private isWithinJoinWindow(meeting: Meeting): boolean {
    if (!meeting?.start_time) {
      return false;
    }

    const now = new Date();
    const startTime = new Date(meeting.start_time);
    const earlyJoinMinutes = meeting?.early_join_time_minutes ?? 10;
    const earliestJoinTime = new Date(startTime.getTime() - earlyJoinMinutes * 60000);

    return now >= earliestJoinTime;
  }

  private async restrictedMeetingCheck(req: Request, email: string, username: string | null, id: string): Promise<MeetingRegistrant> {
    const helperStartTime = logger.startOperation(req, 'restricted_meeting_check', {
      meeting_id: id,
      has_email: !!email,
      has_username: !!username,
    });

    if (!email && !username) {
      throw ServiceValidationError.forField('email', 'Email or authenticated user identity is required', {
        operation: 'post_meeting_link',
        service: 'public_meeting_controller',
        path: req.path,
      });
    }

    // Username is the primary check — it's the auth-provider-verified identity and survives
    // accounts with multiple emails. Email is the fallback for unauthenticated flows or when
    // no username is available.
    let registrants: MeetingRegistrant[] = [];
    let matchedBy: 'username' | 'email' | 'verified_email' | null = null;
    if (username) {
      registrants = await this.meetingService.getMeetingRegistrantsByUsername(req, id, username);
      if (registrants.length > 0) {
        matchedBy = 'username';
      }
    }
    if (registrants.length === 0 && email) {
      registrants = await this.meetingService.getMeetingRegistrantsByEmail(req, id, email);
      if (registrants.length > 0) {
        matchedBy = 'email';
      }
    }
    // The verified-email lookup resolves the target's emails; an impersonator joins as themselves.
    if (registrants.length === 0 && !isImpersonating(req)) {
      const byVerifiedEmail = await this.meetingService.getMeetingRegistrantsByVerifiedEmails(req, id, email);
      registrants = byVerifiedEmail.registrants;
      if (registrants.length > 0) {
        matchedBy = 'verified_email';
      } else if (byVerifiedEmail.lookupFailed) {
        // Don't tell a registered user they aren't registered because an email source is down.
        throw new MicroserviceError(
          'Unable to verify your meeting registration right now, please reload the page in a moment',
          503,
          ERROR_CODES.SERVICE_ADVISORY,
          {
            operation: 'post_meeting_link',
            service: 'public_meeting_controller',
          }
        );
      }
    }

    if (registrants.length === 0) {
      // Specific code so the frontend can show the "join with a different email" affordance
      // without coupling to the human-readable message text.
      throw new AuthorizationError('You are not registered for this restricted meeting', {
        operation: 'post_meeting_link',
        service: 'public_meeting_controller',
        path: `/itx/meetings/${id}`,
        code: 'NOT_REGISTERED_FOR_MEETING',
      });
    }

    logger.success(req, 'restricted_meeting_check', helperStartTime, {
      meeting_id: id,
      registrant_count: registrants.length,
      matched_by: matchedBy,
    });

    return registrants[0];
  }
}
