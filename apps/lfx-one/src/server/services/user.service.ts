// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import {
  LATEST_PAST_MEETINGS_FETCH_SIZE,
  LATEST_PAST_MEETINGS_RETURN_LIMIT,
  NATS_CONFIG,
  PAST_MEETING_ARTIFACT_LOOKUP_CONCURRENCY,
  PENDING_ACTION_BUTTON_ICON,
  PENDING_ACTION_SEVERITY,
  PERSONAL_INFORMATION_FIELD_LIMITS,
  PERSONAL_INFORMATION_FIELD_PATTERNS,
  PROFILE_BIO_MAX_LENGTH,
  PROFILE_VISIBILITY_DEFAULTS,
  PROFILE_VISIBILITY_KEYS,
  QUERY_SERVICE_FILTERS_OR_BATCH_SIZE,
  SURVEY_LINK_ALLOWLIST,
  TSHIRT_SIZES,
  VISIBILITY_PREFERENCE_APP_NAME,
  VISIBILITY_PREFERENCE_NAME,
} from '@lfx-one/shared/constants';
import { IndexedVoteResponseStatus, NatsSubjects, PollStatus, SurveyStatus } from '@lfx-one/shared/enums';
import {
  ActiveWeeksStreakResponse,
  ActiveWeeksStreakRow,
  ApiGatewayUserProfile,
  IndexedVote,
  ManagedPendingApplication,
  Meeting,
  MeetingRegistrant,
  MeetingRsvp,
  PastMeeting,
  PastMeetingParticipant,
  PastMeetingRecording,
  PastMeetingSummary,
  PastMeetingTranscript,
  PendingActionItem,
  PendingInvitation,
  ProfileVisibility,
  ProfileVisibilitySections,
  ProfileVisibilityUpdateRequest,
  QueryServiceResponse,
  SurveyResponseRecord,
  UserCodeCommitsResponse,
  UserCodeCommitsRow,
  UserMetadata,
  UserMetadataUpdateRequest,
  UserMetadataUpdateResponse,
  UserPullRequestsResponse,
  UserPullRequestsRow,
  UserServiceEmailSyncRequest,
  UserServicePreference,
  UserServicePreferenceList,
  ViewerRsvpLookup,
  Vote,
} from '@lfx-one/shared/interfaces';
import {
  buildInvitationActions,
  codePointLength,
  filterStaleRsvps,
  getCurrentOrNextOccurrence,
  getLargestSessionShareUrl,
  getPastMeetingSummaryContent,
  getPastMeetingTranscriptUrl,
  getSurveyDisplayStatus,
  getUpcomingMeetingStartTime,
  isMeetingInviteResponsesEnabled,
  isMeetingStillUpcoming,
  isPastMeetingArtifactDeleted,
  isPastMeetingSummaryAwaitingApproval,
  normalizeIndexedMeetingAiSummary,
  normalizeIndexedMeetingInviteResponses,
  parseToInt,
  resolveRsvpFreshnessOccurrenceId,
  resolveRsvpOccurrenceId,
  selectApplicableRsvp,
  selectPreviousRsvp,
  selectPrimaryPastMeetingSummary,
  votePermalinkPath,
} from '@lfx-one/shared/utils';
import { Request } from 'express';

import { QUERY_SERVICE_PAGE_SIZE } from '../constants';
import { MicroserviceError, ResourceNotFoundError } from '../errors';
import { getUserServiceBaseUrl } from '../helpers/api-gateway.helper';
import { gatewayFetch } from '../helpers/gateway-fetch.helper';
import { attachMeetingRsvpSummaries, attachPastMeetingAttendanceSummaries } from '../helpers/meeting-attendance.helper';
import { enrichMeetingsWithCreatedBy } from '../helpers/meeting.helper';
import { fetchAllQueryResources } from '../helpers/query-service.helper';
import { fetchCurrentUserSurveyResponses } from '../helpers/survey-response.helper';
import { validateAndSanitizeUrl } from '../helpers/url-validation';
import { fetchCurrentUserVoteResponses, getParentVoteId } from '../helpers/vote-response.helper';
import { getEffectiveEmail, getUsernameFromAuth, isImpersonating, stripAuthPrefix } from '../utils/auth-helper';
import { AccessCheckService } from './access-check.service';
import { CommitteeService } from './committee.service';
import { logger } from './logger.service';
import { MeetingService } from './meeting.service';
import { MicroserviceProxyService } from './microservice-proxy.service';
import { NatsService } from './nats.service';
import { ProjectService } from './project.service';
import { SnowflakeService } from './snowflake.service';

const VALID_TSHIRT_SIZES: ReadonlySet<string> = new Set(TSHIRT_SIZES.map((s) => s.value));
const VALID_TSHIRT_SIZES_LABEL = TSHIRT_SIZES.map((s) => s.value).join(', ');

/**
 * Service for handling user-related operations and user analytics
 */
export class UserService {
  private natsService: NatsService;
  private snowflakeService: SnowflakeService;
  private meetingService: MeetingService;
  private projectService: ProjectService;
  private microserviceProxy: MicroserviceProxyService;
  private accessCheckService: AccessCheckService;
  private committeeService: CommitteeService;

  private readonly twoWeeksMs = 14 * 24 * 60 * 60 * 1000;
  private readonly bufferMinutes = 40;

  public constructor() {
    this.natsService = new NatsService();
    this.snowflakeService = SnowflakeService.getInstance();
    this.meetingService = new MeetingService();
    this.projectService = new ProjectService();
    this.microserviceProxy = new MicroserviceProxyService();
    this.accessCheckService = new AccessCheckService();
    this.committeeService = new CommitteeService();
  }

  /**
   * Fetch user information by username or email using NATS request-reply pattern
   * The userArg is either a username or a sub (subject) or a user's token
   * @param req - Express request object for logging
   * @param userArg - Username, sub, or token
   * @returns UserMetadataUpdateResponse object with success, data, and error
   * @throws ResourceNotFoundError if user not found
   */
  public async getUserInfo(req: Request, userArg: string): Promise<UserMetadataUpdateResponse> {
    const startTime = logger.startOperation(req, 'get_user_info', { user_arg_provided: !!userArg });
    const codec = this.natsService.getCodec();

    try {
      const response = await this.natsService.request(NatsSubjects.USER_METADATA_READ, codec.encode(userArg), { timeout: NATS_CONFIG.REQUEST_TIMEOUT });

      const responseText = codec.decode(response.data);

      const userMetadata: UserMetadataUpdateResponse = JSON.parse(responseText);

      if (!userMetadata || typeof userMetadata !== 'object') {
        throw new ResourceNotFoundError('User', undefined, {
          operation: 'get_user_info',
          service: 'user_service',
          path: '/nats/user-metadata-read',
        });
      }

      logger.success(req, 'get_user_info', startTime, { user_arg_provided: !!userArg });

      return userMetadata;
    } catch (error) {
      if (error instanceof ResourceNotFoundError) {
        throw error;
      }

      if (error instanceof Error && (error.message.includes('timeout') || error.message.includes('503'))) {
        throw new ResourceNotFoundError('User', undefined, {
          operation: 'get_user_info',
          service: 'user_service',
          path: '/nats/user-metadata-read',
        });
      }

      throw error;
    }
  }

  /**
   * Update user metadata through NATS
   * @param req - Express request object
   * @param updates - The user metadata updates
   * @returns Promise with the update response
   */
  public async updateUserMetadata(req: Request, updates: UserMetadataUpdateRequest): Promise<UserMetadataUpdateResponse> {
    const startTime = logger.startOperation(req, 'update_user_metadata', {
      has_username: !!updates.username,
      has_metadata: !!updates.user_metadata,
      metadata_fields: updates.user_metadata ? Object.keys(updates.user_metadata) : [],
    });

    try {
      // Validate required fields
      if (!updates.username) {
        throw new Error('Username is required');
      }

      // Send the request via NATS
      const response = await this.sendUserMetadataUpdate(req, updates);

      // Log the result
      if (response.success) {
        logger.success(req, 'update_user_metadata', startTime, {
          username: updates.username,
          updated_fields: response.updated_fields,
        });
      } else {
        logger.warning(req, 'update_user_metadata', 'Update failed from NATS service', {
          username: updates.username,
          error: response.error,
          message: response.message,
        });
      }

      return response;
    } catch (error) {
      logger.error(req, 'update_user_metadata', startTime, error, {
        username: updates.username,
      });

      // Return error response
      return {
        success: false,
        username: updates.username,
        error: 'Service error',
        message: error instanceof Error ? error.message : 'An unexpected error occurred',
      };
    }
  }

  /**
   * Validate user metadata before update
   * @param metadata - The user metadata to validate
   * @returns true if valid, throws error if invalid
   */
  public validateUserMetadata(metadata: UserMetadata): boolean {
    // Requests arrive from a typed cast, so reject arrays and other non-string values before
    // format coercion or length checks can let them bypass the editors' text-field constraints.
    for (const field of Object.keys(PERSONAL_INFORMATION_FIELD_LIMITS) as (keyof typeof PERSONAL_INFORMATION_FIELD_LIMITS)[]) {
      const value = metadata?.[field];
      if (value !== undefined && value !== null && typeof value !== 'string') {
        throw new Error('Profile text fields must be strings');
      }
    }

    // Validate t-shirt size if provided
    if (metadata?.t_shirt_size && !VALID_TSHIRT_SIZES.has(metadata.t_shirt_size)) {
      throw new Error(`Invalid t-shirt size. Must be one of: ${VALID_TSHIRT_SIZES_LABEL}`);
    }

    // Validate phone number format if provided
    if (metadata?.phone_number) {
      if (!PERSONAL_INFORMATION_FIELD_PATTERNS.phone_number.test(metadata.phone_number)) {
        throw new Error('Invalid phone number format');
      }
    }

    // Validate postal code if provided
    if (metadata?.postal_code) {
      if (!PERSONAL_INFORMATION_FIELD_PATTERNS.postal_code.test(metadata.postal_code)) {
        throw new Error('Invalid postal code format');
      }
    }

    // Validate picture URL if provided
    if (metadata?.picture) {
      try {
        new URL(metadata.picture);
      } catch {
        throw new Error('Invalid picture URL format');
      }
    }

    // Length caps mirror the limits both profile editors enforce (the Edit Profile drawer and Account &
    // Settings › Personal information), so a client that skips those validators can't save more than they allow.
    const limits = PERSONAL_INFORMATION_FIELD_LIMITS;

    if (metadata?.given_name && metadata.given_name.length > limits.given_name) {
      throw new Error('First name is too long');
    }

    if (metadata?.family_name && metadata.family_name.length > limits.family_name) {
      throw new Error('Last name is too long');
    }

    if (metadata?.country && metadata.country.length > limits.country) {
      throw new Error('Country name is too long');
    }

    if (metadata?.state_province && metadata.state_province.length > limits.state_province) {
      throw new Error('State/Province name is too long');
    }

    if (metadata?.city && metadata.city.length > limits.city) {
      throw new Error('City name is too long');
    }

    if (metadata?.address && metadata.address.length > limits.address) {
      throw new Error('Address is too long');
    }

    if (metadata?.postal_code && metadata.postal_code.length > limits.postal_code) {
      throw new Error('Postal code is too long');
    }

    if (metadata?.phone_number && metadata.phone_number.length > limits.phone_number) {
      throw new Error('Phone number is too long');
    }

    if (metadata?.organization && metadata.organization.length > limits.organization) {
      throw new Error('Company name is too long');
    }

    if (metadata?.job_title && metadata.job_title.length > limits.job_title) {
      throw new Error('Job title is too long');
    }

    // Bio arrives from a cast (not runtime-checked) req.body, so guard the type before counting:
    // a non-string would either slip past the length check (arrays) or throw a raw TypeError (numbers).
    if (metadata?.bio !== undefined && metadata?.bio !== null) {
      if (typeof metadata.bio !== 'string') {
        throw new Error('Bio must be a string');
      }
      // Count code points (not UTF-16 units) to match the auth-service PROFILE_BIO_MAX_LENGTH rune
      // cap — otherwise emoji/non-BMP bios would be rejected at roughly half the real allowance.
      if (codePointLength(metadata.bio) > PROFILE_BIO_MAX_LENGTH) {
        throw new Error(`Bio is too long (max ${PROFILE_BIO_MAX_LENGTH} characters)`);
      }
    }

    return true;
  }

  /**
   * Shutdown the service and clean up resources
   */
  public async shutdown(): Promise<void> {
    logger.debug(undefined, 'user_service_shutdown', 'Shutting down user service', {});
    await this.natsService.shutdown();
  }

  /**
   * Get active weeks streak data for a user
   * @param userEmail - User's email address
   * @returns Active weeks streak data with current streak calculation
   */
  public async getActiveWeeksStreak(userEmail: string): Promise<ActiveWeeksStreakResponse> {
    const query = `
      SELECT WEEKS_AGO, IS_ACTIVE
      FROM ANALYTICS.PLATINUM_LFX_ONE.ACTIVE_WEEKS_STREAK
      WHERE EMAIL = ?
      ORDER BY WEEKS_AGO ASC
      LIMIT 52
    `;

    const result = await this.snowflakeService.execute<ActiveWeeksStreakRow>(query, [userEmail]);

    if (result.rows.length === 0) {
      throw new ResourceNotFoundError('Active weeks streak data', userEmail, {
        operation: 'get_active_weeks_streak',
      });
    }

    // Calculate current streak (consecutive weeks of activity from week 0)
    // Data is ordered by WEEKS_AGO ASC, so index 0 is week 0 (current week)
    let currentStreak = 0;

    for (const row of result.rows) {
      if (row.IS_ACTIVE === 1) {
        currentStreak++;
      } else {
        break; // Stop at first inactive week
      }
    }

    return {
      data: result.rows,
      currentStreak,
      totalWeeks: result.rows.length,
    };
  }

  /**
   * Get pull requests merged activity data for a user
   * @param userEmail - User's email address
   * @returns Pull requests merged data for last 30 days
   */
  public async getPullRequestsMerged(userEmail: string): Promise<UserPullRequestsResponse> {
    // Use window function to calculate total in SQL for accuracy
    // Filter for last 30 days of data
    const query = `
      SELECT
        ACTIVITY_DATE,
        DAILY_COUNT,
        SUM(DAILY_COUNT) OVER () as TOTAL_COUNT
      FROM ANALYTICS.PLATINUM_LFX_ONE.USER_PULL_REQUESTS
      WHERE EMAIL = ?
        AND ACTIVITY_DATE >= DATEADD(DAY, -30, CURRENT_DATE())
      ORDER BY ACTIVITY_DATE ASC
    `;

    const result = await this.snowflakeService.execute<UserPullRequestsRow>(query, [userEmail]);

    if (result.rows.length === 0) {
      throw new ResourceNotFoundError('Pull requests data', userEmail, {
        operation: 'get_pull_requests_merged',
      });
    }

    // Get total from SQL calculation (same value on all rows from window function)
    const totalPullRequests = result.rows[0].TOTAL_COUNT;

    return {
      data: result.rows,
      totalPullRequests,
      totalDays: result.rows.length,
    };
  }

  /**
   * Get code commits activity data for a user
   * @param userEmail - User's email address
   * @returns Code commits data for last 30 days
   */
  public async getCodeCommits(userEmail: string): Promise<UserCodeCommitsResponse> {
    // Use window function to calculate total in SQL for accuracy
    // Filter for last 30 days of data
    const query = `
      SELECT
        ACTIVITY_DATE,
        DAILY_COUNT,
        SUM(DAILY_COUNT) OVER () as TOTAL_COUNT
      FROM ANALYTICS.PLATINUM_LFX_ONE.USER_CODE_COMMITS
      WHERE EMAIL = ?
        AND ACTIVITY_DATE >= DATEADD(DAY, -30, CURRENT_DATE())
      ORDER BY ACTIVITY_DATE ASC
    `;

    const result = await this.snowflakeService.execute<UserCodeCommitsRow>(query, [userEmail]);

    if (result.rows.length === 0) {
      throw new ResourceNotFoundError('Code commits data', userEmail, {
        operation: 'get_code_commits',
      });
    }

    // Get total from SQL calculation (same value on all rows from window function)
    const totalCommits = result.rows[0].TOTAL_COUNT;

    return {
      data: result.rows,
      totalCommits,
      totalDays: result.rows.length,
    };
  }

  /**
   * Get all pending actions for the authenticated user across every persona. A pending action
   * is a pending action regardless of which dashboard the user is viewing — the board-only
   * scoping in the earlier implementation was an MVP artifact, not a principled design choice.
   *
   * When `projectUid` and `projectSlug` are omitted, the aggregator runs unscoped across all of
   * the user's FGA grants (Me-lens). When provided, results are scoped to that project
   * (project-lens / foundation-lens dashboards).
   * @param req - Express request object
   * @param projectUid - Optional project UID; omit for unscoped (all-grants) aggregation
   * @param email - User email, or null when the auth context carries only a username (GH-2987) —
   *   strictly email-keyed sources (pending invitations) are skipped in that case
   * @param projectSlug - Optional project slug; supplied together with projectUid on lens-scoped calls (controller-enforced) — its presence alone gates off the Me-lens-only sources (invitations, formation items, join applications)
   * @param limit - Optional cap on the response size (aggregator still runs in full;
   *   this just shrinks the payload for callers that only need a top-N view)
   * @returns Array of pending action items
   */
  public async getPendingActions(
    req: Request,
    projectUid: string | undefined,
    email: string | null,
    projectSlug: string | undefined,
    limit?: number
  ): Promise<PendingActionItem[]> {
    const actions = await this.getUserPendingActions(req, email, projectSlug, projectUid);
    return limit && limit > 0 && actions.length > limit ? actions.slice(0, limit) : actions;
  }

  /**
   * Returns the current user's pending committee invitations (enriched), for the dashboard
   * and My Groups surfaces. Thin passthrough to the committee service so both surfaces share a
   * single BFF endpoint and the frontend can keep one shared signal in sync.
   * @param req - Express request object
   * @param email - User email (impersonation-aware, resolved by the controller)
   * @returns Array of enriched pending invitations
   */
  public async getMyPendingInvitations(req: Request, email: string): Promise<PendingInvitation[]> {
    return this.committeeService.getMyPendingInvitations(req, email);
  }

  /**
   * Fetches meetings for the current user, optionally filtered by project.
   * Uses the query service's `filter_grants=direct` parameter: the query service performs
   * an FGA `lfx.access_check.read_tuples` lookup server-side using the user's bearer token,
   * extracts the user's direct tuple `object_ref` values, and injects a `terms` filter on
   * `object_ref` into OpenSearch. Past meetings are dropped client-side because
   * `last_end_time` is indexed as an epoch integer, not an ISO date, so the query
   * service's `date_from` range filter compares strings lexically and drops valid rows.
   * @param req - Express request object
   * @param projectUid - Optional project UID to filter meetings by
   * @param foundationUid - Optional foundation UID to filter meetings by (OR across child projects)
   * @param options - When `basic: true`, skips RSVP enrichment, project-name enrichment, and
   *   `addAccessToResources` — intended for internal callers that do not surface those fields
   *   (today: the pending-actions aggregator). Do not use from route handlers that return the
   *   meeting payload to the frontend, since the `invited: true` decoration in this mode is
   *   derived from the FGA tuple's existence (`filter_grants=direct`) and is NOT an
   *   authorization check — it is a data shape marker, not an access decision.
   *   `includeAttendance` adds `rsvp_summary` to each listed date of the meetings the viewer organizes.
   * @returns Array of Meeting objects the user has some direct FGA grant on
   */
  public async getUserMeetings(
    req: Request,
    projectUid?: string,
    foundationUid?: string,
    options?: { basic?: boolean; includeAttendance?: boolean }
  ): Promise<Meeting[]> {
    // .catch — a foundation lookup failure degrades to an empty scope (caught by the empty-set
    // guard below), preventing a NATS/upstream blip from 500'ing the Me lens.
    const foundationProjectUids = foundationUid
      ? await this.projectService
          .getFoundationProjectUids(req, foundationUid)
          .then((uids) => new Set(uids))
          .catch((error) => {
            logger.warning(req, 'get_user_meetings', 'Foundation project lookup failed, treating as empty scope', { err: error });
            return new Set<string>();
          })
      : undefined;

    logger.debug(req, 'get_user_meetings', 'Fetching user meetings via filter_grants=direct', {
      has_project_filter: !!projectUid,
      has_foundation_filter: !!foundationUid,
    });

    // Foundation filter requested but resolved to zero child projects: return empty rather than
    // let buildProjectScopeFilters return `{}` and collapse to unfiltered (global) scope.
    if (foundationUid && foundationProjectUids !== undefined && foundationProjectUids.size === 0) {
      logger.debug(req, 'get_user_meetings', 'Foundation scope resolved to empty set, returning empty meeting list', {
        foundation_uid: foundationUid,
      });
      return [];
    }

    const projectFilterParams = this.buildProjectScopeFilters(projectUid, foundationProjectUids);

    // failOnPartial: true — completeness matters for membership correctness. A failure here (e.g.
    // the `fga-sync` read_tuples RPC backing `filter_grants=direct`, GH-4780) must propagate to the
    // controller rather than degrade to []: an empty result is indistinguishable from "no meetings"
    // and silently hides the user's own meetings. Callers that can tolerate a degraded view (e.g.
    // the pending-actions aggregator) already wrap this call in their own `.catch`.
    const meetings = await fetchAllQueryResources<Meeting>(
      req,
      (pageToken) =>
        this.microserviceProxy.proxyRequest<QueryServiceResponse<Meeting>>(req, 'LFX_V2_SERVICE', '/query/resources', 'GET', {
          type: 'v1_meeting',
          filter_grants: 'direct',
          page_size: 500,
          ...projectFilterParams,
          ...(pageToken && { page_token: pageToken }),
        }),
      { failOnPartial: true }
    );

    logger.debug(req, 'get_user_meetings', 'Fetched meetings from query service', { count: meetings.length });

    const normalizedMeetings = meetings.map((meeting) => normalizeIndexedMeetingInviteResponses(normalizeIndexedMeetingAiSummary(meeting)));

    // Enrich each meeting with the effective user's RSVP and active registration UIDs, reusing
    // the pending-actions prerequisite queries. A successful empty lookup confirms null/[];
    // a failed lookup leaves both fields undefined. Unknown rows stay visible under All meetings
    // but do not enter response-specific filters unless the client retains a valid confirmed write.
    const committeeMeetingIds = options?.basic ? new Set<string>() : await this.attachViewerRsvps(req, normalizedMeetings, 'get_user_meetings');

    // Drop past meetings; recurring meetings survive if any occurrence is still active.
    // Basic mode powers pending-actions aggregation, where a completed meeting can't yield an
    // actionable RSVP — so the 40-minute grace `hasMeetingEnded` allows doesn't apply.
    const upcomingMeetings = options?.basic
      ? normalizedMeetings.filter((meeting) => {
          const now = Date.now();
          if (meeting.occurrences && meeting.occurrences.length > 0) {
            return meeting.occurrences.some((occ) => {
              if (occ.status === 'cancel') return false;
              const startMs = new Date(occ.start_time).getTime();
              const durationMinutes = parseToInt(occ.duration) ?? parseToInt(meeting.duration) ?? 0;
              return now < startMs + durationMinutes * 60 * 1000;
            });
          }
          const startMs = new Date(meeting.start_time).getTime();
          const durationMinutes = parseToInt(meeting.duration) ?? 0;
          return now < startMs + durationMinutes * 60 * 1000;
        })
      : normalizedMeetings.filter((meeting) => isMeetingStillUpcoming(meeting));

    // Sort by the next active occurrence so recurring meetings — whose meeting.start_time is the
    // series start (often in the past) — are ordered by when the user will actually attend next.
    // Query service sort enum doesn't cover occurrence semantics, so sort client-side.
    const sortedMeetings = [...upcomingMeetings].sort((a, b) => {
      const occurrenceA = getCurrentOrNextOccurrence(a);
      const occurrenceB = getCurrentOrNextOccurrence(b);
      // getUpcomingMeetingStartTime falls back through next_occurrence_start_time before the series' own
      // start_time, which can be months in the past for a long-running recurring meeting — sorting on the
      // raw start_time here would sink such a series to the top instead of its true place (#7209 review:
      // cursor/Bugbot, greptile-apps, copilot-pull-request-reviewer).
      const timeA = new Date(getUpcomingMeetingStartTime(a, occurrenceA) ?? a.start_time).getTime();
      const timeB = new Date(getUpcomingMeetingStartTime(b, occurrenceB) ?? b.start_time).getTime();
      return timeA - timeB;
    });

    if (options?.basic) {
      // `invited: true` reflects that every row has a direct host/participant FGA tuple
      // (pre-filtered by `filter_grants=direct`) — it is a data-shape marker, not an access
      // decision. Callers must not treat it as authorization metadata.
      return sortedMeetings.map((m) => ({ ...m, invited: true }));
    }

    const [withProjects, committeeNames] = await Promise.all([
      this.meetingService.getMeetingProjectName(req, sortedMeetings),
      this.meetingService.getCommitteeNameMap(req, sortedMeetings),
    ]);
    const enriched = this.withCommitteeNames(withProjects, committeeNames);

    // `invited: true` — every row has a direct host/participant FGA tuple by virtue of
    // `filter_grants=direct`, so the user is invited by definition. Data-shape marker, not an
    // access decision (the subsequent `addAccessToResources` is the actual access layer).
    // `invited_via_committee` comes from the same registrant lookup as `my_rsvp`; it only selects the wording of the
    // Remove confirmation, so a failed lookup just shows the generic text.
    const invited = enriched.map((m) => ({ ...m, invited: true, invited_via_committee: committeeMeetingIds.has(m.id) }));

    const withAccess = await this.accessCheckService.addAccessToResources(req, invited, 'v1_meeting', 'organizer');
    return options?.includeAttendance ? attachMeetingRsvpSummaries(req, withAccess) : withAccess;
  }

  /**
   * Fetches past meetings for the current user, optionally filtered by project.
   * Uses the query service's `filter_grants=direct` parameter to let the query service perform
   * an FGA `lfx.access_check.read_tuples` lookup server-side using the user's bearer token and
   * inject a `terms` filter on `object_ref` into OpenSearch. Runs the participant scan in
   * parallel with the meeting fetch — participant data is used only for `user_attended`
   * enrichment (FGA tuples don't carry attendance).
   * @param req - Express request object
   * @param email - User's email address for participant lookup (attendance enrichment)
   * @param projectUid - Optional project UID to filter meetings by
   * @param foundationUid - Optional foundation UID to filter meetings by (OR across child projects)
   * @param options - `includeArtifacts` adds `has_recording` / `recording_share_url` / `has_ai_summary` / `has_transcript` (batched
   *   recording and summary index lookups, plus one project-tagged transcript read); `includeAttendance` adds `attendance_summary` to the meetings the viewer organizes
   * @returns Array of PastMeeting objects the user has some direct FGA grant on
   */
  public async getUserPastMeetings(
    req: Request,
    email: string,
    projectUid?: string,
    foundationUid?: string,
    options?: { includeArtifacts?: boolean; includeAttendance?: boolean }
  ): Promise<PastMeeting[]> {
    logger.debug(req, 'get_user_past_meetings', 'Fetching user past meetings via filter_grants=direct', {
      has_project_filter: !!projectUid,
      has_foundation_filter: !!foundationUid,
    });

    // Participant scan sources `is_attended` for `user_attended` enrichment — FGA tuples don't
    // carry attendance, so this lookup is independent of the meeting fetch.
    const participantQuery = this.fetchUserParticipantRecords(req, email, 'get_user_past_meetings');

    // .catch — same degrade-to-empty-scope pattern as getUserMeetings.
    const foundationQuery = foundationUid
      ? this.projectService
          .getFoundationProjectUids(req, foundationUid)
          .then((uids) => new Set(uids))
          .catch((error) => {
            logger.warning(req, 'get_user_past_meetings', 'Foundation project lookup failed, treating as empty scope', { err: error });
            return new Set<string>();
          })
      : Promise.resolve(undefined);

    // Past-meeting query depends on foundation UIDs to build `filters_or`, but it does NOT block
    // the participant scan — the scan runs concurrently with the foundation lookup + meeting fetch.
    const pastMeetingsQuery = foundationQuery.then((resolvedFoundationUids) => {
      // Foundation filter requested but resolved to zero child projects: short-circuit before the
      // helper collapses to unfiltered (global) scope.
      if (foundationUid && resolvedFoundationUids !== undefined && resolvedFoundationUids.size === 0) {
        return [] as PastMeeting[];
      }
      const projectFilterParams = this.buildProjectScopeFilters(projectUid, resolvedFoundationUids);

      // Propagate failures instead of degrading to [] — see getUserMeetings for full rationale
      // (GH-4780): an empty result here is indistinguishable from "no past meetings".
      return fetchAllQueryResources<PastMeeting>(
        req,
        (pageToken) =>
          this.microserviceProxy.proxyRequest<QueryServiceResponse<PastMeeting>>(req, 'LFX_V2_SERVICE', '/query/resources', 'GET', {
            type: 'v1_past_meeting',
            filter_grants: 'direct',
            sort: 'name_desc',
            page_size: 500,
            ...projectFilterParams,
            ...(pageToken && { page_token: pageToken }),
          }),
        { failOnPartial: true }
      );
    });

    const [{ participants, loaded: attendanceLoaded }, pastMeetings] = await Promise.all([participantQuery, pastMeetingsQuery]);

    // Drop any row missing meeting_and_occurrence_id — the meeting-service indexer populates it
    // for every v1_past_meeting, so a missing value signals a data-quality issue. Using the raw
    // `id` (past-meeting UUID) as a fallback would silently misroute downstream lookups that
    // expect the composite occurrence key.
    const indexable = pastMeetings.filter((m): m is PastMeeting & { meeting_and_occurrence_id: string } => !!m.meeting_and_occurrence_id);
    const droppedCount = pastMeetings.length - indexable.length;
    if (droppedCount > 0) {
      logger.warning(req, 'get_user_past_meetings', 'Dropped past meeting rows missing meeting_and_occurrence_id', {
        dropped: droppedCount,
        total: pastMeetings.length,
      });
    }

    // Normalize id to the composite meeting_and_occurrence_id so downstream callers
    // (e.g. getPastMeetingParticipants(req, meeting.id)) receive the expected key.
    const normalizedMeetings = indexable.map((m) => ({
      ...m,
      id: m.meeting_and_occurrence_id,
    }));

    const now = Date.now();
    const pastOnly = normalizedMeetings.filter((meeting) => {
      const effectiveEnd = this.computeEffectivePastMeetingEnd(meeting);
      return effectiveEnd !== null && effectiveEnd < now;
    });

    if (normalizedMeetings.length - pastOnly.length > 0) {
      logger.debug(req, 'get_user_past_meetings', 'Filtered out ongoing meetings', {
        filtered_out: normalizedMeetings.length - pastOnly.length,
        remaining: pastOnly.length,
      });
    }

    logger.debug(req, 'get_user_past_meetings', 'Fetched past meetings from query service', {
      count: pastOnly.length,
      participant_matches: participants.length,
    });

    if (pastOnly.length === 0) {
      return [];
    }

    // Fold attendance from participant records. OR-combine across records — a user with multiple
    // participant rows for the same occurrence (re-joins, duplicate legacy data) is attended if
    // ANY record has is_attended=true. When the participant scan failed (or was skipped because
    // we have no user identity), leave user_attended undefined so the UI can distinguish "didn't
    // attend" from "attendance unknown".
    if (attendanceLoaded) {
      this.applyUserAttendance(pastOnly, participants);
    }

    // No ids means the artifact lookups issue no requests.
    const pastMeetingIds = options?.includeArtifacts ? pastOnly.map((meeting) => meeting.id) : [];
    const [withProjects, committeeNames, [recordingUrls, primarySummaries], transcriptIds] = await Promise.all([
      this.meetingService.getMeetingProjectName(req, pastOnly),
      this.meetingService.getCommitteeNameMap(req, pastOnly),
      this.fetchPastMeetingArtifactMaps(req, 'get_user_past_meetings', pastMeetingIds),
      this.fetchPastMeetingTranscriptIds(req, 'get_user_past_meetings', options?.includeArtifacts ? pastOnly : []),
    ]);
    const enriched = this.withCommitteeNames(withProjects, committeeNames);

    // Webhook-created past meetings carry a service-account created_by — join back to the live
    // v1_meeting index so the organizer chip resolves on Me-lens past cards.
    const withCreatedBy = await enrichMeetingsWithCreatedBy(req, enriched, (m) => m.meeting_id);

    const accessed = await this.accessCheckService.addPastMeetingSummaryAccessToResources(req, withCreatedBy);
    const withAccess = options?.includeAttendance ? await attachPastMeetingAttendanceSummaries(req, accessed) : accessed;
    if (options?.includeArtifacts) this.applyPastMeetingArtifacts(withAccess, recordingUrls, primarySummaries, transcriptIds);
    return withAccess;
  }

  /**
   * The viewer's RSVPs and active registrations for {@link attachViewerRsvps}, which a caller can start before its meetings load.
   * @returns null without a viewer identity or when the lookup fails; never rejects
   */
  public async loadViewerRsvps(req: Request, operation: string): Promise<ViewerRsvpLookup | null> {
    const rawUsername = await getUsernameFromAuth(req);
    const username = rawUsername ? stripAuthPrefix(rawUsername) : null;
    const email = getEffectiveEmail(req) ?? '';
    if (!email && !username) return null;
    try {
      return await this.fetchUserRsvpsAndRegistrants(req, email, username);
    } catch (error) {
      logger.warning(req, operation, 'RSVP enrichment failed, continuing without my_rsvp', { err: error });
      return null;
    }
  }

  /**
   * Sets `my_rsvp`, `my_rsvps` and `my_registrant_ids` on each meeting from the viewer's active registrations.
   * @param lookup - The viewer's RSVPs from {@link loadViewerRsvps}, when the caller started it early; else it loads here
   * @description Each meeting's response is resolved against its current/next occurrence with the meeting page's
   * scope rules, falling back to the newest series response. A successful empty lookup confirms null/[]; a failed
   * lookup, or no viewer identity, leaves the fields undefined so the client treats the response as unknown.
   * @returns The ids of meetings the viewer is registered to through a committee; empty when the lookup fails
   */
  public async attachViewerRsvps(req: Request, meetings: Meeting[], operation: string, lookup?: Promise<ViewerRsvpLookup | null>): Promise<Set<string>> {
    const committeeMeetingIds = new Set<string>();
    if (meetings.length === 0) return committeeMeetingIds;
    const found = await (lookup ?? this.loadViewerRsvps(req, operation));
    if (!found) return committeeMeetingIds;

    try {
      const { userRsvps, activeRegistrants } = found;
      activeRegistrants.committeeMeetingIds.forEach((id) => committeeMeetingIds.add(id));

      // RSVPs of removed registrations would otherwise mark meetings as answered.
      const rsvpsByMeeting = new Map<string, MeetingRsvp[]>();
      for (const rsvp of userRsvps) {
        if (!rsvp.meeting_id || !rsvp.registrant_id || !activeRegistrants.uids.has(rsvp.registrant_id)) continue;
        const list = rsvpsByMeeting.get(rsvp.meeting_id);
        if (list) list.push(rsvp);
        else rsvpsByMeeting.set(rsvp.meeting_id, [rsvp]);
      }

      for (const meeting of meetings) {
        if (!meeting.id) continue;
        meeting.my_registrant_ids = activeRegistrants.uidsByMeeting.get(meeting.id) ?? [];
        const meetingRsvps = rsvpsByMeeting.get(meeting.id);
        meeting.my_rsvps = meetingRsvps ?? [];
        if (!meetingRsvps || meetingRsvps.length === 0) {
          meeting.my_rsvp = null;
          continue;
        }
        const occurrenceId = resolveRsvpOccurrenceId(meeting);
        // Answers a schedule change has since made stale for this date are ignored, including by the series fallback.
        // A one-off meeting has no occurrence id but one date, which is judged too.
        const judgedAt = resolveRsvpFreshnessOccurrenceId(meeting);
        const currentRsvps = filterStaleRsvps(meetingRsvps, judgedAt, meeting.response_resets);
        const candidates = meeting.recurrence && !occurrenceId ? currentRsvps.filter((rsvp) => rsvp.scope === 'all') : currentRsvps;
        const applicable = selectApplicableRsvp(occurrenceId, candidates);
        const previous = applicable ? null : selectPreviousRsvp(judgedAt, meetingRsvps, meeting.response_resets);
        // With a stale answer for this date, an answer for some other date must not stand in for it.
        meeting.my_rsvp = applicable ?? (previous ? null : selectApplicableRsvp(undefined, currentRsvps));
        meeting.my_previous_rsvp = previous;
      }
    } catch (error) {
      logger.warning(req, operation, 'RSVP enrichment failed, continuing without my_rsvp', { err: error });
    }
    return committeeMeetingIds;
  }

  /**
   * Sets `has_recording`, `recording_share_url`, `has_ai_summary`, `has_transcript` and the organizer's summary approval
   * fields on each past meeting, keyed by `meeting_and_occurrence_id`. A failed lookup leaves the fields undefined, except
   * `has_transcript`, which is then false.
   */
  public async attachPastMeetingArtifacts(req: Request, meetings: PastMeeting[], operation: string): Promise<void> {
    const ids = [...new Set(meetings.map((meeting) => meeting.meeting_and_occurrence_id).filter((id): id is string => !!id))];
    if (ids.length === 0) return;
    const [[recordingUrls, primarySummaries], transcriptIds] = await Promise.all([
      this.fetchPastMeetingArtifactMaps(req, operation, ids),
      this.fetchPastMeetingTranscriptIds(req, operation, meetings),
    ]);
    this.applyPastMeetingArtifacts(meetings, recordingUrls, primarySummaries, transcriptIds);
  }

  /**
   * Sets `user_attended` on each past meeting from the current user's participant records.
   * Used by the project-lens past meetings list, which is not scoped to the user's own grants.
   * Degrades gracefully: when the participant scan fails or no identity is available,
   * `user_attended` stays undefined so no "Attended" label is shown.
   * @param req - Express request object
   * @param email - User's email address for participant lookup
   * @param meetings - Past meetings to enrich in place (rows need `meeting_and_occurrence_id` or `id`)
   */
  public async enrichPastMeetingsWithUserAttendance(req: Request, email: string, meetings: PastMeeting[]): Promise<void> {
    if (meetings.length === 0) return;

    const { participants, loaded } = await this.fetchUserParticipantRecords(req, email, 'enrich_past_meetings_attendance');
    if (loaded) {
      this.applyUserAttendance(meetings, participants);
    }

    logger.debug(req, 'enrich_past_meetings_attendance', 'Enriched past meetings with viewer attendance', {
      meeting_count: meetings.length,
      participant_count: participants.length,
      attendance_loaded: loaded,
    });
  }

  /**
   * Returns up to 5 most-recent past meetings the user has an FGA grant on.
   * Filters out meetings whose scheduled end has not yet passed. Issues a single query-service
   * call with `sort=name_desc` + a small over-fetch — the meeting-service indexer populates
   * `sort_name` with the RFC3339 UTC `start_time`, so the top rows are the most recent. We
   * request more than 5 so that when the first rows are ongoing (scheduled end still in the
   * future), we can drop them and still return up to 5 truly-past meetings in one request.
   * Skips the participant/attendance scan unless `includeAttendance` comes with an email.
   *
   * Cross-service dependency: the `sort_name = start_time` contract is owned by the
   * `lfx-v2-meeting-service` indexer. If that field is ever repurposed (e.g. to alphabetical
   * meeting name), this endpoint would silently return lexicographically-ordered results
   * instead of the most-recent-first. Pin the contract via the indexer doc in that repo:
   * https://github.com/linuxfoundation/lfx-v2-meeting-service/blob/main/docs/indexer-contract.md
   * @param options - As on {@link getUserPastMeetings}; `includeAttendance` with an `email` also sets `user_attended`
   */
  public async getUserLatestPastMeetings(
    req: Request,
    projectUid?: string,
    foundationUid?: string,
    options?: { includeArtifacts?: boolean; includeAttendance?: boolean; email?: string }
  ): Promise<PastMeeting[]> {
    logger.debug(req, 'get_user_latest_past_meetings', 'Fetching user latest past meetings via filter_grants=direct + sort=name_desc', {
      has_project_filter: !!projectUid,
      has_foundation_filter: !!foundationUid,
    });

    // .catch — a foundation lookup failure degrades to an empty scope (caught by the empty-set
    // guard below), preventing a NATS/upstream blip from 500'ing the Me lens.
    const foundationProjectUids = foundationUid
      ? await this.projectService
          .getFoundationProjectUids(req, foundationUid)
          .then((uids) => new Set(uids))
          .catch((error) => {
            logger.warning(req, 'get_user_latest_past_meetings', 'Foundation project lookup failed, treating as empty scope', { err: error });
            return new Set<string>();
          })
      : undefined;

    // Foundation filter requested but resolved to zero child projects: short-circuit before the
    // helper collapses to unfiltered (global) scope.
    if (foundationUid && foundationProjectUids !== undefined && foundationProjectUids.size === 0) {
      logger.debug(req, 'get_user_latest_past_meetings', 'Foundation scope resolved to empty set, returning empty list', {
        foundation_uid: foundationUid,
      });
      return [];
    }

    const projectFilterParams = this.buildProjectScopeFilters(projectUid, foundationProjectUids);

    // See module-level LATEST_PAST_MEETINGS_FETCH_SIZE / RETURN_LIMIT JSDoc for why we
    // over-fetch here.
    // Propagate failures instead of degrading to [] — see getUserMeetings for full rationale
    // (GH-4780): an empty result here is indistinguishable from "no past meetings". This is the
    // method the dashboard's Me-lens "last meeting" card actually calls.
    const response = await this.microserviceProxy.proxyRequest<QueryServiceResponse<PastMeeting>>(req, 'LFX_V2_SERVICE', '/query/resources', 'GET', {
      type: 'v1_past_meeting',
      filter_grants: 'direct',
      sort: 'name_desc',
      page_size: LATEST_PAST_MEETINGS_FETCH_SIZE,
      ...projectFilterParams,
    });

    if (!response.resources || response.resources.length === 0) {
      return [];
    }

    const rows = response.resources.map((r) => r.data);

    const indexable = rows.filter((m): m is PastMeeting & { meeting_and_occurrence_id: string } => !!m.meeting_and_occurrence_id);
    const droppedCount = rows.length - indexable.length;
    if (droppedCount > 0) {
      logger.warning(req, 'get_user_latest_past_meetings', 'Dropped past meeting rows missing meeting_and_occurrence_id', {
        dropped: droppedCount,
        total: rows.length,
      });
    }

    const normalized = indexable.map((m) => ({
      ...m,
      id: m.meeting_and_occurrence_id,
    }));

    const now = Date.now();
    const filtered = normalized
      .filter((meeting) => {
        const effectiveEnd = this.computeEffectivePastMeetingEnd(meeting);
        return effectiveEnd !== null && effectiveEnd < now;
      })
      .slice(0, LATEST_PAST_MEETINGS_RETURN_LIMIT);

    if (filtered.length === 0) {
      return [];
    }

    const [withProjects, committeeNames] = await Promise.all([
      this.meetingService.getMeetingProjectName(req, filtered),
      this.meetingService.getCommitteeNameMap(req, filtered),
    ]);
    const enriched = this.withCommitteeNames(withProjects, committeeNames);
    // Webhook-created past meetings carry a service-account created_by — join back to the live
    // v1_meeting index so the organizer chip resolves on Me-lens latest-past cards.
    const withCreatedBy = await enrichMeetingsWithCreatedBy(req, enriched, (m) => m.meeting_id);
    const accessed = await this.accessCheckService.addPastMeetingSummaryAccessToResources(req, withCreatedBy);
    // Both enrichments write onto the rows in place, so they finish before the summaries copy them.
    await Promise.all([
      options?.includeArtifacts ? this.attachPastMeetingArtifacts(req, accessed, 'get_user_latest_past_meetings') : undefined,
      options?.includeAttendance && options.email ? this.applyLatestPastUserAttendance(req, options.email, accessed) : undefined,
    ]);
    return options?.includeAttendance ? attachPastMeetingAttendanceSummaries(req, accessed) : accessed;
  }

  /**
   * Gets all unique past meeting occurrence IDs (meeting_and_occurrence_id) the user participated in.
   * Checks both email and username to find all participation records. Uses the user's bearer token;
   * the query service enforces ACL via the `viewer` relation on `v1_past_meeting`, which
   * `host`/`invitee`/`attendee` relations grant transitively.
   * @param req - Express request object
   * @returns Array of unique meeting_and_occurrence_id strings
   */
  public async getPastMeetingOccurrenceIds(req: Request): Promise<string[]> {
    const email = getEffectiveEmail(req) ?? undefined;
    const username = await getUsernameFromAuth(req);

    if (!email && !username) {
      return [];
    }

    const occurrenceIds = new Set<string>();

    if (email) {
      const emailParticipants = await fetchAllQueryResources<PastMeetingParticipant>(req, (pageToken) =>
        this.microserviceProxy.proxyRequest<QueryServiceResponse<PastMeetingParticipant>>(req, 'LFX_V2_SERVICE', '/query/resources', 'GET', {
          type: 'v1_past_meeting_participant',
          tags: `email:${email}`,
          ...(pageToken && { page_token: pageToken }),
        })
      ).catch(() => []);
      emailParticipants.forEach((p) => p.meeting_and_occurrence_id && occurrenceIds.add(p.meeting_and_occurrence_id));
    }

    if (username) {
      const plainUsername = stripAuthPrefix(username);
      const usernameParticipants = await fetchAllQueryResources<PastMeetingParticipant>(req, (pageToken) =>
        this.microserviceProxy.proxyRequest<QueryServiceResponse<PastMeetingParticipant>>(req, 'LFX_V2_SERVICE', '/query/resources', 'GET', {
          type: 'v1_past_meeting_participant',
          tags: `username:${plainUsername}`,
          ...(pageToken && { page_token: pageToken }),
        })
      ).catch(() => []);
      usernameParticipants.forEach((p) => p.meeting_and_occurrence_id && occurrenceIds.add(p.meeting_and_occurrence_id));
    }

    return [...occurrenceIds];
  }

  /**
   * Gets all unique meeting IDs the user is registered for by querying registrant records.
   * Checks both email and username (fallback) to find all registrations. Uses the user's
   * bearer token — the query service enforces ACL (registrant records require `viewer` on
   * the parent meeting, which `host`/`participant` relations grant transitively).
   * @param req - Express request object
   * @param email - Optional user email address; if omitted, only username lookup is performed
   * @returns Set of meeting IDs the user is registered for
   */
  public async getUserRegisteredMeetingIds(req: Request, email?: string): Promise<Set<string>> {
    return new Set((await this.getUserMeetingRegistrations(req, email)).keys());
  }

  /**
   * Gets the meetings the user is registered for, with whether any of their registrations came from a committee.
   * Same lookup and failure behavior as {@link getUserRegisteredMeetingIds}, which this backs.
   * @param req - Express request object
   * @param email - Optional user email address; if omitted, only username lookup is performed
   * @returns Map of meeting ID to whether the user is registered for it through a committee
   */
  public async getUserMeetingRegistrations(req: Request, email?: string): Promise<Map<string, boolean>> {
    const normalizedEmail = email?.toLowerCase() ?? '';
    const username = await getUsernameFromAuth(req);

    const filtersOr: string[] = [];
    if (normalizedEmail) filtersOr.push(`email:${normalizedEmail}`);
    if (username) filtersOr.push(`username:${stripAuthPrefix(username)}`);

    if (filtersOr.length === 0) {
      return new Map();
    }

    // Match on data.email OR data.username in a single round trip. Using `filters_or` (field-level)
    // rather than `tags` keeps this resilient to indexer tag-synthesis changes.
    // failOnPartial: true surfaces truncated membership sets as errors; the outer .catch is kept
    // as a defensive guard so upstream failures don't 500 the Me lens dashboard, and logs at
    // warning level since returning an empty meeting ID set is graceful degradation.
    const registrants = await fetchAllQueryResources<MeetingRegistrant>(
      req,
      (pageToken) =>
        this.microserviceProxy.proxyRequest<QueryServiceResponse<MeetingRegistrant>>(req, 'LFX_V2_SERVICE', '/query/resources', 'GET', {
          type: 'v1_meeting_registrant',
          parent: '',
          filters_or: filtersOr,
          page_size: 500,
          ...(pageToken && { page_token: pageToken }),
        }),
      { failOnPartial: true }
    ).catch((error) => {
      logger.warning(req, 'get_user_registered_meeting_ids', 'Registrant query failed, returning empty meeting ID set', {
        stage: 'registrant_query',
        err: error,
      });
      return [] as MeetingRegistrant[];
    });

    const registrations = new Map<string, boolean>();
    for (const r of registrants) {
      registrations.set(r.meeting_id, registrations.get(r.meeting_id) === true || r.type === 'committee');
    }

    logger.debug(req, 'get_user_registered_meeting_ids', 'Collected unique meeting IDs', {
      total_unique_meeting_ids: registrations.size,
    });

    return registrations;
  }

  /**
   * Fetches the current user's profile from the API Gateway (/user-service/v1/me).
   * Returns the Salesforce-backed user profile including the Salesforce record ID (ID field).
   * Used by downstream operations that require the user's Salesforce ID (e.g. visa and travel fund submissions).
   *
   * `bearerToken` overrides `req.apiGatewayToken` — pass the target's token while impersonating
   * (`req.apiGatewayToken` stays the impersonator's; see `getProfileVisibility`).
   */
  public async getApiGatewayProfile(req: Request, bearerToken?: string): Promise<ApiGatewayUserProfile> {
    const token = bearerToken ?? req.apiGatewayToken;

    if (!token) {
      throw new MicroserviceError('API Gateway token not available — check API_GW_AUDIENCE env var and auth logs', 503, 'API_GATEWAY_UNAVAILABLE', {
        operation: 'get_api_gateway_profile',
        service: 'user_service',
      });
    }

    const apiGwAudience = process.env['API_GW_AUDIENCE'];

    if (!apiGwAudience) {
      throw new MicroserviceError('API_GW_AUDIENCE environment variable is not configured', 503, 'API_GATEWAY_MISCONFIGURED', {
        operation: 'get_api_gateway_profile',
        service: 'user_service',
      });
    }

    logger.debug(req, 'get_api_gateway_profile', 'Calling API Gateway /user-service/v1/me');

    const apiGwBaseUrl = `${apiGwAudience.replace(/\/+$/, '')}/user-service`;
    const targetUrl = `${apiGwBaseUrl}/v1/me?basic=true`;

    const upstream = await fetch(targetUrl, {
      headers: { Authorization: `Bearer ${token}` },
      signal: AbortSignal.timeout(30000),
    });

    if (!upstream.ok) {
      throw new MicroserviceError(`API Gateway returned ${upstream.status}`, upstream.status, 'API_GATEWAY_ERROR', {
        operation: 'get_api_gateway_profile',
        service: 'user_service',
      });
    }

    const rawBody = await upstream.text().catch(() => '');
    let profile: ApiGatewayUserProfile;

    try {
      profile = JSON.parse(rawBody) as ApiGatewayUserProfile;
    } catch {
      throw new MicroserviceError('API Gateway returned invalid JSON', 502, 'API_GATEWAY_INVALID_RESPONSE', {
        operation: 'get_api_gateway_profile',
        service: 'user_service',
        errorBody: rawBody.slice(0, 500),
      });
    }

    logger.debug(req, 'get_api_gateway_profile', 'API Gateway profile received', { salesforce_id: Boolean(profile.ID) });

    return profile;
  }

  /**
   * Reads the master `IsPublic` flag (from the API Gateway profile) plus the section `visibility`
   * preference. Missing/unknown keys fail closed to defaults; `preferenceId` is null until first save.
   *
   * Not blocked during impersonation (view-only). While impersonating, `req.apiGatewayToken` is the
   * impersonator's — resolve both the profile and the preference as the target by passing the
   * target's bearer token instead (same override `enrollment.service.ts` uses).
   */
  public async getProfileVisibility(req: Request): Promise<ProfileVisibility> {
    const impersonating = isImpersonating(req);
    const targetToken = impersonating ? req.bearerToken : undefined;
    const profile = await this.getApiGatewayProfile(req, targetToken);
    const sfid = profile.ID;

    if (!sfid) {
      throw new MicroserviceError('User Salesforce ID not available', 502, 'API_GATEWAY_INVALID_RESPONSE', {
        operation: 'get_profile_visibility',
        service: 'user_service',
      });
    }

    const pref = await this.fetchVisibilityPreference(req, sfid, 'get_profile_visibility', targetToken);

    return {
      isPublic: Boolean(profile.IsPublic),
      sections: this.parseVisibilitySections(pref?.Value),
      preferenceId: pref?.ID ?? null,
    };
  }

  /**
   * Updates visibility: patches `IsPublic` only when changed, then upserts the section `visibility`
   * preference. The client sends the resolved map (cascade is client-side); the server sanitizes it.
   */
  public async updateProfileVisibility(req: Request, body: ProfileVisibilityUpdateRequest): Promise<ProfileVisibility> {
    const profile = await this.getApiGatewayProfile(req);
    const sfid = profile.ID;

    if (!sfid) {
      throw new MicroserviceError('User Salesforce ID not available', 502, 'API_GATEWAY_INVALID_RESPONSE', {
        operation: 'update_profile_visibility',
        service: 'user_service',
      });
    }

    const baseUrl = getUserServiceBaseUrl('update_profile_visibility', 'user_service');
    const currentIsPublic = Boolean(profile.IsPublic);
    const nextIsPublic = Boolean(body?.isPublic);
    const isPublicChanged = nextIsPublic !== currentIsPublic;
    const becomingPublic = nextIsPublic && !currentIsPublic;
    // Trust the client's resolved section map (sanitized to known keys) — the basic-group cascade is
    // client-side (myprofile-style), so the server persists exactly what it is sent.
    const sections = this.sanitizeVisibilitySections(body?.sections);
    const value = JSON.stringify(sections);

    const applyIsPublic = async (): Promise<void> => {
      logger.debug(req, 'update_profile_visibility', 'Updating IsPublic flag', { is_public: nextIsPublic });
      await gatewayFetch<unknown>(req, `${baseUrl}/me`, {
        operation: 'update_profile_visibility',
        service: 'user_service',
        errorMessage: 'Profile public flag update failed',
        errorCode: 'PROFILE_ISPUBLIC_UPDATE_FAILED',
        method: 'PATCH',
        body: { IsPublic: nextIsPublic, AccountID: profile.Account?.ID },
      });
    };

    // Read-first upsert: only the preference's Value changes; AppName/Name/Type/System are preserved.
    // The dedup lives here (not in fetchVisibilityPreference) so it only runs on the write path —
    // the read-only GET stays safe during impersonation (lfx-self-serve-ops#2459 review feedback).
    const applySections = async (): Promise<string | null> => {
      const matches = await this.fetchVisibilityPreferences(req, sfid, 'update_profile_visibility');

      if (matches.length > 1) {
        // Sort by ID for a deterministic survivor across concurrent requests.
        matches.sort((a, b) => a.ID.localeCompare(b.ID));

        logger.warning(req, 'update_profile_visibility', 'Duplicate visibility preferences detected; removing extras', {
          sfid,
          kept_id: matches[0].ID,
          duplicate_ids: matches.slice(1).map((p) => p.ID),
        });

        const deleteBaseUrl = getUserServiceBaseUrl('delete_duplicate_visibility_preference', 'user_service');
        const results = await Promise.allSettled(
          matches.slice(1).map((dup) =>
            gatewayFetch<unknown>(req, `${deleteBaseUrl}/users/${encodeURIComponent(sfid)}/preferences/${encodeURIComponent(dup.ID)}`, {
              operation: 'delete_duplicate_visibility_preference',
              service: 'user_service',
              errorMessage: 'Duplicate visibility preference deletion failed',
              errorCode: 'VISIBILITY_PREFERENCE_DELETE_FAILED',
              method: 'DELETE',
            })
          )
        );
        results.forEach((r, i) => {
          if (r.status === 'rejected') {
            logger.warning(req, 'delete_duplicate_visibility_preference', 'Failed to delete duplicate visibility preference', {
              sfid,
              duplicate_id: matches[i + 1].ID,
            });
          }
        });
      }

      const existing = matches[0] ?? null;
      return this.upsertVisibilityPreference(req, sfid, existing, value);
    };

    // Order the two upstream writes so a partial failure never leaves sections exposed:
    // - becoming public: persist the section map BEFORE opening the gate, so a failed section write
    //   leaves the profile private (no unintended sections in a regenerated artifact).
    // - becoming private (or unchanged): flip/keep the gate first (hide-first), then persist sections,
    //   so a failed section write leaves the profile already hidden.
    let preferenceId: string | null;
    if (becomingPublic) {
      preferenceId = await applySections();
      await applyIsPublic();
    } else {
      if (isPublicChanged) {
        await applyIsPublic();
      }
      preferenceId = await applySections();
    }

    return { isPublic: nextIsPublic, sections, preferenceId };
  }

  /**
   * Upserts a v2-OTP-verified email into v1 as Active+IsVerified so meeting-invite resolution finds it (lfx-self-serve-ops#183).
   * Never throws — a failed v1 write must not fail verification; failures WARN and return false (409 = merge flow owns it).
   */
  public async syncVerifiedEmailToUserService(req: Request, email: string): Promise<boolean> {
    if (!req.apiGatewayToken) {
      // No email in log metadata — the address is PII (same reason the PATCH below redacts its response body).
      logger.warning(req, 'sync_verified_email', 'Skipping v1 verified-email sync: no API Gateway token on the request');
      return false;
    }

    const body: UserServiceEmailSyncRequest = { Emails: [{ EmailAddress: email, IsVerified: true, Active: true }] };

    try {
      const baseUrl = getUserServiceBaseUrl('sync_verified_email', 'user_service');
      // The PATCH echoes the user's email rows — redact the response body from logs (email PII).
      await gatewayFetch<unknown>(req, `${baseUrl}/me/emails`, {
        operation: 'sync_verified_email',
        service: 'user_service',
        errorMessage: 'Verified email sync failed',
        errorCode: 'EMAIL_SYNC_UPSERT_FAILED',
        method: 'PATCH',
        body,
        redactResponseBody: true,
      });
    } catch (error) {
      logger.warning(req, 'sync_verified_email', 'v1 verified-email sync failed; verification result unaffected', { err: error });
      return false;
    }

    logger.debug(req, 'sync_verified_email', 'v1 verified-email sync succeeded');
    return true;
  }

  /**
   * Scans the current user's past meeting participant records (by email and username).
   * `loaded` distinguishes "scan succeeded, user wasn't a participant" (loaded:true → attended:false is correct)
   * from "couldn't determine attendance" (loaded:false → attended stays undefined). failOnPartial: true
   * surfaces truncated sets; the .catch degrades so a failure drops attendance data without 500'ing the caller.
   */
  private async fetchUserParticipantRecords(
    req: Request,
    email: string,
    operation: string,
    occurrenceIds?: string[]
  ): Promise<{ participants: PastMeetingParticipant[]; loaded: boolean }> {
    const normalizedEmail = email.toLowerCase();
    const username = await getUsernameFromAuth(req);

    const filtersOr: string[] = [];
    if (normalizedEmail) filtersOr.push(`email:${normalizedEmail}`);
    if (username) filtersOr.push(`username:${stripAuthPrefix(username)}`);

    if (filtersOr.length === 0) {
      return { participants: [], loaded: false };
    }

    return fetchAllQueryResources<PastMeetingParticipant>(
      req,
      (pageToken) =>
        this.microserviceProxy.proxyRequest<QueryServiceResponse<PastMeetingParticipant>>(req, 'LFX_V2_SERVICE', '/query/resources', 'GET', {
          type: 'v1_past_meeting_participant',
          filters_or: filtersOr,
          ...(occurrenceIds && { tags: occurrenceIds.map((id) => `meeting_and_occurrence_id:${id}`) }),
          page_size: 500,
          ...(pageToken && { page_token: pageToken }),
        }),
      { failOnPartial: true }
    )
      .then((participants) => ({ participants, loaded: true }))
      .catch((error) => {
        logger.warning(req, operation, 'Participant query failed, continuing without attendance enrichment', {
          stage: 'participant_query',
          err: error,
        });
        return { participants: [] as PastMeetingParticipant[], loaded: false };
      });
  }

  /** Looks up the recording and primary AI summary of each past meeting occurrence; no ids issues no requests. */
  private fetchPastMeetingArtifactMaps(
    req: Request,
    operation: string,
    pastMeetingIds: string[]
  ): Promise<[Map<string, PastMeetingRecording | null>, Map<string, PastMeetingSummary | null>]> {
    return Promise.all([
      this.fetchPastMeetingArtifacts<PastMeetingRecording, PastMeetingRecording | null>(
        req,
        operation,
        'v1_past_meeting_recording',
        pastMeetingIds,
        ([recording]) => recording ?? null
      ),
      // selectPrimaryPastMeetingSummary reads only `data` from each item.
      this.fetchPastMeetingArtifacts<PastMeetingSummary, PastMeetingSummary | null>(req, operation, 'v1_past_meeting_summary', pastMeetingIds, (summaries) =>
        selectPrimaryPastMeetingSummary(summaries.map((data) => ({ type: 'v1_past_meeting_summary', id: '', data })))
      ),
    ]);
  }

  /**
   * The occurrence ids among these meetings' projects whose transcript can be viewed, from one project-tagged read on
   * the caller's token, so it lists only transcripts the caller may read. A failed read returns none.
   */
  private async fetchPastMeetingTranscriptIds(req: Request, operation: string, meetings: PastMeeting[]): Promise<Set<string>> {
    const projectUids = [...new Set(meetings.map((meeting) => meeting.project_uid).filter(Boolean))];
    const ids = new Set<string>();
    try {
      // One read covers every project; only more than the OR-tag limit splits it.
      for (let i = 0; i < projectUids.length; i += QUERY_SERVICE_FILTERS_OR_BATCH_SIZE) {
        const tags = projectUids.slice(i, i + QUERY_SERVICE_FILTERS_OR_BATCH_SIZE).map((uid) => `project_uid:${uid}`);
        const rows = await fetchAllQueryResources<PastMeetingTranscript>(
          req,
          (pageToken) =>
            this.microserviceProxy.proxyRequest<QueryServiceResponse<PastMeetingTranscript>>(req, 'LFX_V2_SERVICE', '/query/resources', 'GET', {
              type: 'v1_past_meeting_transcript',
              tags,
              page_size: QUERY_SERVICE_PAGE_SIZE,
              ...(pageToken && { page_token: pageToken }),
            }),
          { failOnPartial: true }
        );
        for (const row of rows) {
          if (row.meeting_and_occurrence_id && !isPastMeetingArtifactDeleted(row) && getPastMeetingTranscriptUrl(row)) {
            ids.add(row.meeting_and_occurrence_id);
          }
        }
      }
    } catch (error) {
      logger.warning(req, operation, 'Past meeting transcript lookup failed, reporting no transcripts', {
        project_count: projectUids.length,
        err: error,
      });
      return new Set();
    }
    return ids;
  }

  /** Writes looked-up artifacts onto past meetings by `meeting_and_occurrence_id`; ids missing from a map stay undefined. */
  private applyPastMeetingArtifacts(
    meetings: PastMeeting[],
    recordings: Map<string, PastMeetingRecording | null>,
    primarySummaries: Map<string, PastMeetingSummary | null>,
    transcriptIds: Set<string>
  ): void {
    for (const meeting of meetings) {
      const key = meeting.meeting_and_occurrence_id ?? meeting.id;
      meeting.has_transcript = transcriptIds.has(key);
      const recording = recordings.get(key);
      // An organizer's deletion leaves a tombstone record, so the home list can say so instead of dropping the button.
      const recordingDeleted = isPastMeetingArtifactDeleted(recording);
      if (recordingDeleted) meeting.recording_deleted = true;
      const recordingUrl = recording === undefined || recordingDeleted ? undefined : getLargestSessionShareUrl(recording);
      meeting.has_recording = recording === undefined ? undefined : !!recordingUrl;
      // Sent with the feed so the home page copies it within the click (Safari drops clipboard access after an await).
      if (recordingUrl) meeting.recording_share_url = recordingUrl;
      const summaryDeleted = isPastMeetingArtifactDeleted(primarySummaries.get(key));
      if (summaryDeleted) meeting.ai_summary_deleted = true;
      meeting.has_ai_summary = primarySummaries.has(key)
        ? !summaryDeleted && getPastMeetingSummaryContent(meeting, primarySummaries.get(key)) !== null
        : undefined;
      // Only an organizer gets a summary that awaits approval, so the flag never reaches an invitee.
      const summary = meeting.has_ai_summary ? primarySummaries.get(key) : null;
      if (summary) {
        meeting.ai_summary_awaiting_approval = isPastMeetingSummaryAwaitingApproval(summary);
        meeting.ai_summary_uid = summary.uid;
      }
    }
  }

  /** Maps past meeting ids to a value derived from their artifact rows via OR-tag batches; a failed batch's ids are omitted. */
  private async fetchPastMeetingArtifacts<T, R>(
    req: Request,
    operation: string,
    type: string,
    pastMeetingIds: string[],
    derive: (rows: T[]) => R
  ): Promise<Map<string, R>> {
    const values = new Map<string, R>();
    const batches: string[][] = [];
    for (let i = 0; i < pastMeetingIds.length; i += QUERY_SERVICE_FILTERS_OR_BATCH_SIZE) {
      batches.push(pastMeetingIds.slice(i, i + QUERY_SERVICE_FILTERS_OR_BATCH_SIZE));
    }

    const fetchBatch = async (batch: string[]): Promise<void> => {
      try {
        const rows = await fetchAllQueryResources<T & { meeting_and_occurrence_id?: string }>(
          req,
          (pageToken) =>
            this.microserviceProxy.proxyRequest<QueryServiceResponse<T & { meeting_and_occurrence_id?: string }>>(
              req,
              'LFX_V2_SERVICE',
              '/query/resources',
              'GET',
              {
                type,
                tags: batch.map((id) => `meeting_and_occurrence_id:${id}`),
                page_size: QUERY_SERVICE_PAGE_SIZE,
                ...(pageToken && { page_token: pageToken }),
              }
            ),
          { failOnPartial: true }
        );
        const rowsById = new Map<string, T[]>();
        for (const row of rows) {
          if (!row.meeting_and_occurrence_id) continue;
          const list = rowsById.get(row.meeting_and_occurrence_id);
          if (list) list.push(row);
          else rowsById.set(row.meeting_and_occurrence_id, [row]);
        }
        for (const id of batch) {
          values.set(id, derive(rowsById.get(id) ?? []));
        }
      } catch (error) {
        logger.warning(req, operation, 'Past meeting artifact lookup failed, leaving its fields unset', {
          type,
          batch_size: batch.length,
          err: error,
        });
      }
    };

    for (let i = 0; i < batches.length; i += PAST_MEETING_ARTIFACT_LOOKUP_CONCURRENCY) {
      await Promise.all(batches.slice(i, i + PAST_MEETING_ARTIFACT_LOOKUP_CONCURRENCY).map(fetchBatch));
    }
    return values;
  }

  /** Fills committee names, which the indexed feed lacks; a missed committee keeps its uid. */
  private withCommitteeNames<T extends Meeting>(meetings: T[], names: Map<string, string>): T[] {
    if (names.size === 0) return meetings;
    return meetings.map((meeting) =>
      meeting.committees?.length
        ? { ...meeting, committees: meeting.committees.map((committee) => ({ ...committee, name: names.get(committee.uid) || committee.name })) }
        : meeting
    );
  }

  /** Sets `user_attended` on a few past meetings, reading only the viewer's participant records for those occurrences. */
  private async applyLatestPastUserAttendance(req: Request, email: string, meetings: PastMeeting[]): Promise<void> {
    const ids = meetings.map((meeting) => meeting.meeting_and_occurrence_id ?? meeting.id);
    const { participants, loaded } = await this.fetchUserParticipantRecords(req, email, 'get_user_latest_past_meetings', ids);
    if (loaded) this.applyUserAttendance(meetings, participants);
  }

  /**
   * Folds attendance from participant records onto meetings. OR-combines across records — a user with
   * multiple participant rows for the same occurrence (re-joins, duplicate legacy data) is attended if
   * ANY record has is_attended=true.
   */
  private applyUserAttendance(meetings: PastMeeting[], participants: PastMeetingParticipant[]): void {
    const userAttendedByOccurrenceId = new Map<string, boolean>();
    for (const p of participants) {
      if (!p.meeting_and_occurrence_id) continue;
      const prior = userAttendedByOccurrenceId.get(p.meeting_and_occurrence_id) ?? false;
      userAttendedByOccurrenceId.set(p.meeting_and_occurrence_id, prior || !!p.is_attended);
    }
    for (const meeting of meetings) {
      meeting.user_attended = userAttendedByOccurrenceId.get(meeting.meeting_and_occurrence_id ?? meeting.id) ?? false;
    }
  }

  /**
   * Writes the section `visibility` preference: PATCH when it exists, else POST; a POST that races into
   * a 409 falls back to fetch + PATCH so the auto-saving client stays idempotent.
   */
  private async upsertVisibilityPreference(req: Request, sfid: string, existing: UserServicePreference | null, value: string): Promise<string | null> {
    if (existing) {
      return this.patchVisibilityPreference(req, sfid, existing, value);
    }

    const baseUrl = getUserServiceBaseUrl('update_profile_visibility', 'user_service');
    try {
      const created = await gatewayFetch<UserServicePreference>(req, `${baseUrl}/users/${encodeURIComponent(sfid)}/preferences`, {
        operation: 'update_profile_visibility',
        service: 'user_service',
        errorMessage: 'Visibility preference creation failed',
        errorCode: 'VISIBILITY_PREFERENCE_CREATE_FAILED',
        method: 'POST',
        body: { AppName: VISIBILITY_PREFERENCE_APP_NAME, Name: VISIBILITY_PREFERENCE_NAME, Type: 'json', System: false, Value: value },
      });
      return created?.ID ?? null;
    } catch (error) {
      if (error instanceof MicroserviceError && error.statusCode === 409) {
        logger.warning(req, 'update_profile_visibility', 'Visibility preference already exists; falling back to update', {});
        const current = await this.fetchVisibilityPreference(req, sfid, 'update_profile_visibility');
        if (current) {
          return this.patchVisibilityPreference(req, sfid, current, value);
        }
      }
      throw error;
    }
  }

  /** PATCH an existing `visibility` preference's `Value`. Only mutable fields are sent — omitting
   *  `Name`/`AppName` avoids the upstream duplicate-name validation that 409s when stale duplicate
   *  preference rows exist for the same user (lfx-self-serve-ops#2459). */
  private async patchVisibilityPreference(req: Request, sfid: string, existing: UserServicePreference, value: string): Promise<string> {
    const baseUrl = getUserServiceBaseUrl('update_profile_visibility', 'user_service');
    await gatewayFetch<unknown>(req, `${baseUrl}/users/${encodeURIComponent(sfid)}/preferences/${encodeURIComponent(existing.ID)}`, {
      operation: 'update_profile_visibility',
      service: 'user_service',
      errorMessage: 'Visibility preference update failed',
      errorCode: 'VISIBILITY_PREFERENCE_UPDATE_FAILED',
      method: 'PATCH',
      body: { Type: existing.Type, System: existing.System, Value: value },
    });
    return existing.ID;
  }

  /**
   * Fetches the user's `visibility` preference record, or null when none exists. Filters by name
   * upstream and defensively re-checks the name on the returned rows.
   *
   * `bearerToken` overrides the default `req.apiGatewayToken` — `getProfileVisibility` passes the
   * target's token while impersonating.
   */
  private async fetchVisibilityPreference(req: Request, sfid: string, operation: string, bearerToken?: string): Promise<UserServicePreference | null> {
    const matches = await this.fetchVisibilityPreferences(req, sfid, operation, bearerToken);
    return matches[0] ?? null;
  }

  /** Returns all matching `visibility`/`myprofile` preference rows (usually 0 or 1; >1 means duplicates). */
  private async fetchVisibilityPreferences(req: Request, sfid: string, operation: string, bearerToken?: string): Promise<UserServicePreference[]> {
    const baseUrl = getUserServiceBaseUrl(operation, 'user_service');
    // Upstream $filter values are unquoted (`Name eq visibility`) — quoting matches nothing. A failed
    // filter returns everything, so the filter below (by AppName+Name, the uniqueness key) is the real guard.
    const filter = encodeURIComponent(`Name eq ${VISIBILITY_PREFERENCE_NAME}`);
    const url = `${baseUrl}/users/${encodeURIComponent(sfid)}/preferences?$filter=${filter}`;

    logger.debug(req, operation, 'Fetching visibility preference');

    const list = await gatewayFetch<UserServicePreferenceList>(req, url, {
      operation,
      service: 'user_service',
      errorMessage: 'Visibility preference fetch failed',
      errorCode: 'VISIBILITY_PREFERENCE_FETCH_FAILED',
      bearerToken,
    });

    return list?.Data?.filter((p) => p.Name === VISIBILITY_PREFERENCE_NAME && p.AppName === VISIBILITY_PREFERENCE_APP_NAME) ?? [];
  }

  /**
   * Parses the stored preference `Value` (stringified JSON boolean map) into a full section map,
   * merged over the all-false defaults. A missing or malformed value fails closed to defaults.
   */
  private parseVisibilitySections(rawValue: string | undefined): ProfileVisibilitySections {
    const sections: ProfileVisibilitySections = { ...PROFILE_VISIBILITY_DEFAULTS };

    if (!rawValue) {
      return sections;
    }

    let parsed: unknown;
    try {
      parsed = JSON.parse(rawValue);
    } catch {
      return sections;
    }

    if (parsed && typeof parsed === 'object') {
      const map = parsed as Record<string, unknown>;
      for (const key of PROFILE_VISIBILITY_KEYS) {
        if (typeof map[key] === 'boolean') {
          sections[key] = map[key] as boolean;
        }
      }
    }

    return sections;
  }

  /**
   * Coerces a client-supplied section map to the known keys as strict booleans, filling any missing
   * key from the all-false defaults. Unknown keys are dropped.
   */
  private sanitizeVisibilitySections(raw: Partial<ProfileVisibilitySections> | undefined): ProfileVisibilitySections {
    const sections: ProfileVisibilitySections = { ...PROFILE_VISIBILITY_DEFAULTS };

    if (raw && typeof raw === 'object') {
      for (const key of PROFILE_VISIBILITY_KEYS) {
        // Accept only strict booleans; any other value (a stringified "false", {}, …) falls back to
        // the all-false default so a malformed payload fails closed rather than flipping a section on.
        sections[key] = typeof raw[key] === 'boolean' ? (raw[key] as boolean) : sections[key];
      }
    }

    return sections;
  }

  /**
   * Builds query-service scoping params for a project or foundation. Exact `project_uid` match
   * when a single project is targeted, OR'd list across child project UIDs for a foundation.
   * Returns an empty object when neither is provided (global scope).
   */
  private buildProjectScopeFilters(projectUid?: string, foundationProjectUids?: Set<string>): Record<string, unknown> {
    if (projectUid) {
      return { filters: [`project_uid:${projectUid}`] };
    }
    if (foundationProjectUids && foundationProjectUids.size > 0) {
      return { filters_or: [...foundationProjectUids].map((uid) => `project_uid:${uid}`) };
    }
    return {};
  }

  /**
   * Aggregate pending actions for the current user. Sources run in parallel
   * with per-source `.catch(() => [])` so one flaky source can't wipe the list:
   *   - Non-responded surveys (query-service `survey_response` index — the same source My Surveys reads)
   *   - Active votes the user hasn't cast (Cast Vote action)
   *   - Missing RSVPs for meetings in the 2-week window (Set RSVP action)
   *
   * When `projectSlug` / `projectUid` are omitted, every source runs user-scoped across all of
   * the user's FGA grants (Me-lens single unscoped request). When provided, every source is
   * filtered to that project (project/foundation-lens). No meeting-type filter — a working-group
   * meeting next week is as much a pending action as a board meeting.
   */
  private async getUserPendingActions(
    req: Request,
    email: string | null,
    projectSlug: string | undefined,
    projectUid: string | undefined
  ): Promise<PendingActionItem[]> {
    // INFO-level breadcrumb for the unscoped Me-lens path — reads log at DEBUG by default, so
    // without this the unscoped aggregation path has no prod footprint for capacity planning.
    if (!projectUid && !projectSlug) {
      logger.info(req, 'get_user_pending_actions', 'Running unscoped (Me-lens) aggregation', { me_lens: true });
    }

    const rawUsername = await getUsernameFromAuth(req);
    const username = rawUsername ? stripAuthPrefix(rawUsername) : null;

    // Pending committee invitations only belong on the unscoped Me-lens path — they're personal
    // to the user (by email) and not tied to a project lens. On a project/foundation lens, skip
    // the lookup entirely. They're also the one strictly email-keyed source — skip when the auth
    // context carries no email (username-only identity, GH-2987).
    const isMeLens = !projectUid && !projectSlug;

    // Phase 1: surveys, meetings, pending votes, and Me-only review/assigned sources are independent —
    // issue them in parallel. Each source has its own `.catch` returning [] so one flaky source
    // can't wipe the whole list.
    const [surveyRows, meetings, pendingVotes, pendingInvitations, pendingApplications] = await Promise.all([
      this.fetchPendingSurveyResponses(req, projectUid).catch((error) => {
        logger.warning(req, 'get_user_pending_actions', 'Failed to fetch surveys for pending actions', { err: error });
        return [] as SurveyResponseRecord[];
      }),

      this.getUserMeetings(req, projectUid, undefined, { basic: true }).catch((error) => {
        logger.warning(req, 'get_user_pending_actions', 'Failed to fetch user meetings for pending actions', { err: error });
        return [] as Meeting[];
      }),

      this.fetchPendingVotes(req, projectUid).catch((error) => {
        logger.warning(req, 'get_user_pending_actions', 'Failed to fetch pending votes', { err: error });
        return [] as Vote[];
      }),

      isMeLens && email
        ? this.committeeService.getMyPendingInvitations(req, email).catch((error) => {
            logger.warning(req, 'get_user_pending_actions', 'Failed to fetch pending invitations', { err: error });
            return [] as PendingInvitation[];
          })
        : Promise.resolve([] as PendingInvitation[]),

      // Review authority comes from being on the group's own writer roster (not inherited writer access), not the caller's email identity.
      isMeLens
        ? this.committeeService.getManagedPendingApplications(req).catch((error) => {
            logger.warning(req, 'get_user_pending_actions', 'Failed to fetch pending join applications', { err: error });
            return [] as ManagedPendingApplication[];
          })
        : Promise.resolve([] as ManagedPendingApplication[]),
    ]);

    const inWindowMeetings = this.filterMeetingsInWindow(meetings);
    const voteActions = this.transformVotesToActions(pendingVotes);
    const surveyActions = this.transformSurveysToActions(req, surveyRows);
    const invitationActions = this.transformInvitationsToActions(pendingInvitations);
    const applicationActions = this.transformApplicationsToActions(pendingApplications);

    // Phase 2: RSVP + registrant lookups only pay off when at least one in-window meeting
    // collects LFX RSVPs. Pre-feature series cannot emit Set RSVP — skip the two paginated scans in that case (GH-1951).
    //
    // Fail closed on the RSVP prerequisites: if either lookup errors, we can't distinguish
    // "user hasn't RSVPed" from "we don't know", and a transient failure must not turn every
    // in-window meeting into a bogus Set RSVP nag. Suppress the whole source on error.
    let rsvpActions: PendingActionItem[] = [];
    const rsvpEligibleMeetings = inWindowMeetings.filter((meeting) => isMeetingInviteResponsesEnabled(meeting));
    if (rsvpEligibleMeetings.length > 0) {
      try {
        const { userRsvps, activeRegistrants } = await this.fetchUserRsvpsAndRegistrants(req, email, username);
        rsvpActions = this.transformMissingRsvpsToActions(rsvpEligibleMeetings, userRsvps, activeRegistrants);
      } catch (error) {
        logger.warning(req, 'get_user_pending_actions', 'RSVP prerequisite lookup failed, suppressing Set RSVP actions', { err: error });
      }
    }

    // Order by actionability: pending invitations are the most actionable (someone is waiting on
    // the user to join) and only ever appear on the Me lens, so they lead. Formation checklist items are no longer a source (#7028).
    // Join applications follow. RSVPs and votes have closing windows next. Surveys are time-bounded by their cutoff.
    return [...invitationActions, ...applicationActions, ...rsvpActions, ...voteActions, ...surveyActions];
  }

  /**
   * Queries the `vote_response` index for this user's participation rows and returns the polls
   * they've been invited to but haven't submitted yet. `vote_response` is the real upstream
   * indexed type (`lfx.index.vote_response` from `lfx-v2-voting-service`) — the earlier
   * `individual_vote` type was fabricated in the shared interface and the query returned zero
   * rows in practice.
   *
   * Source rows come from `fetchCurrentUserVoteResponses` (GH #2985) — the same identity-resolved
   * `filters_or` query (`user_email` / `username`) My Votes reads, so the two surfaces can never
   * diverge. This replaced `filter_grants=direct`, which silently dropped email-only invitees:
   * the voting service only emits the invitee FGA tuple when the invitee has a non-empty
   * `Username` (upstream contract linked in `fetchCurrentUserVoteResponses`). The trade-off: the
   * index no longer pre-filters to granted rows, so we paginate all of the user's vote_response
   * rows (responded included) — per-user cardinality is assumed small (dozens; validate against
   * the helper's `row_count` log), the same trade-off `fetchAllUserRsvps` already makes in this
   * aggregation. When `projectUid` is provided it is pushed server-side (`filters`) to drop
   * out-of-scope rows before pagination. The remaining client-side checks are
   * `vote_status === IndexedVoteResponseStatus.AWAITING_RESPONSE` and `!voter_removed`.
   *
   * Parent `vote` rows are fetched in a single batched query-service call (`type=vote` + `filters_or`
   * on each pending `vote_uid`) instead of per-vote REST. The indexed `vote` doc carries `name`,
   * `end_time`, and `status` — everything the `transformVotesToActions` consumer needs.
   */
  private async fetchPendingVotes(req: Request, projectUid?: string): Promise<Vote[]> {
    // failOnPartial: completeness matters — a truncated response can silently miss a pending
    // invitation. The caller already catches and degrades, so fail closed here.
    const responses = await fetchCurrentUserVoteResponses(req, this.microserviceProxy, {
      ...(projectUid && { filters: [`project_uid:${projectUid}`] }),
      failOnPartial: true,
    });

    // Parent-vote keying per the upstream indexer contract (lfx-v2-voting-service
    // docs/indexer-contract.md): `vote_uid` is the parent's v2 UID (what `/votes/{uid}` expects)
    // and `poll_id` its v1 alias. `vote_id` is NOT a parent key — it is the response row's own
    // v1 id (same value as the row's `uid`), so it can never substitute here. The rule itself is
    // `getParentVoteId` from vote-response.helper — the single definition shared with VoteService.
    // "Any responded row wins" — the same rule getMyVotes applies (GH #2985): the widened
    // identity query can return both an awaiting and a responded row for the same vote (e.g. an
    // email-only invite row plus a username-keyed re-invite row), and such a vote is cast,
    // never pending.
    const respondedVoteIds = new Set(
      responses
        .filter((r) => r.vote_status === IndexedVoteResponseStatus.RESPONDED)
        .map(getParentVoteId)
        .filter((uid): uid is string => !!uid)
    );

    const pendingVoteUids = Array.from(
      new Set(
        responses
          .filter((r) => r.vote_status === IndexedVoteResponseStatus.AWAITING_RESPONSE && !r.voter_removed)
          .map(getParentVoteId)
          .filter((uid): uid is string => !!uid)
          .filter((uid) => !respondedVoteIds.has(uid))
      )
    );
    if (pendingVoteUids.length === 0) return [];

    // No `filter_grants` on the `vote` query — users have no direct FGA grant on the parent vote
    // doc; access is implied by their `vote_response` rows fetched above.
    //
    // Chunk `filters_or` at QUERY_SERVICE_FILTERS_OR_BATCH_SIZE to stay under query-service /
    // OpenSearch URL-length limits when the user has a large number of pending invitations.
    // Matches the repo pattern in `committee.service.ts getCommitteesByIds`.
    const voteBatches: string[][] = [];
    for (let i = 0; i < pendingVoteUids.length; i += QUERY_SERVICE_FILTERS_OR_BATCH_SIZE) {
      voteBatches.push(pendingVoteUids.slice(i, i + QUERY_SERVICE_FILTERS_OR_BATCH_SIZE));
    }

    // Batches are non-overlapping slices of `pendingVoteUids`, so any given vote row can match
    // at most one batch — no dedupe step needed after the flatten.
    const votes = await Promise.all(
      voteBatches.map((batch) =>
        fetchAllQueryResources<Vote>(
          req,
          (pageToken) =>
            this.microserviceProxy.proxyRequest<QueryServiceResponse<Vote>>(req, 'LFX_V2_SERVICE', '/query/resources', 'GET', {
              type: 'vote',
              filters_or: batch.map((uid) => `vote_uid:${uid}`),
              ...(pageToken && { page_token: pageToken }),
            }),
          { failOnPartial: true }
        )
      )
    )
      .then((batchResults) => batchResults.flat())
      .catch((error) => {
        logger.warning(req, 'fetch_pending_votes', 'Failed to fetch vote details, returning empty list', {
          vote_uid_count: pendingVoteUids.length,
          batch_count: voteBatches.length,
          err: error,
        });
        return [] as Vote[];
      });

    const now = Date.now();
    return votes.filter((v) => v.status === PollStatus.ACTIVE && !!v.end_time && new Date(v.end_time).getTime() > now);
  }

  /**
   * Fetch the user's RSVPs together with their active registrant identities.
   * @description RSVP rows are matched by the auth email/username, but those fields are unreliable on
   * RSVP records: the email can differ from the auth email (accounts with several addresses) and the
   * username is often null. `registrant_id` is the field RSVPs reliably carry — it is what
   * `MeetingService.getMeetingRsvpForCurrentUser` matches on — so any of the user's active
   * registrants that the identity query did not already cover get a second query by `registrant_id`.
   * Without it a meeting whose RSVP is only reachable that way comes back with `my_rsvp: null`,
   * showing as "pending" in the list while its card (which resolves via the registrant) shows the
   * response. The identity and registrant lookups still run in parallel; the extra query only
   * covers registrants with no RSVP found yet.
   */
  private async fetchUserRsvpsAndRegistrants(req: Request, email: string | null, username: string | null): Promise<ViewerRsvpLookup> {
    const [identityRsvps, activeRegistrants] = await Promise.all([
      this.fetchAllUserRsvps(req, email, username),
      this.fetchUserActiveRegistrantIdentities(req, email, username),
    ]);

    const covered = new Set(identityRsvps.map((rsvp) => rsvp.registrant_id));
    const uncovered = [...activeRegistrants.uids].filter((uid) => !covered.has(uid));
    if (uncovered.length === 0) {
      return { userRsvps: identityRsvps, activeRegistrants };
    }

    const byRegistrant = await this.fetchRsvpsByRegistrantIds(req, uncovered);
    const seen = new Set(identityRsvps.map((rsvp) => rsvp.id));
    const userRsvps = [...identityRsvps, ...byRegistrant.filter((rsvp) => !seen.has(rsvp.id))];

    logger.debug(req, 'fetch_user_rsvps', 'Found RSVPs missed by the email/username lookup', {
      uncovered_registrants: uncovered.length,
      recovered_rsvps: userRsvps.length - identityRsvps.length,
    });

    return { userRsvps, activeRegistrants };
  }

  /**
   * Fetch `v1_meeting_rsvp` rows for the given registrant UIDs, in OR-filter batches so a user with
   * many registrations stays within the query string limit. Same `failOnPartial` stance as
   * {@link fetchAllUserRsvps}: a truncated set must fail the caller closed, not under-report.
   */
  private async fetchRsvpsByRegistrantIds(req: Request, registrantUids: string[]): Promise<MeetingRsvp[]> {
    const batches: string[][] = [];
    for (let i = 0; i < registrantUids.length; i += QUERY_SERVICE_FILTERS_OR_BATCH_SIZE) {
      batches.push(registrantUids.slice(i, i + QUERY_SERVICE_FILTERS_OR_BATCH_SIZE));
    }

    const results = await Promise.all(
      batches.map((batch) =>
        fetchAllQueryResources<MeetingRsvp>(
          req,
          (pageToken) =>
            this.microserviceProxy.proxyRequest<QueryServiceResponse<MeetingRsvp>>(req, 'LFX_V2_SERVICE', '/query/resources', 'GET', {
              type: 'v1_meeting_rsvp',
              filters_or: batch.map((uid) => `registrant_id:${uid}`),
              ...(pageToken && { page_token: pageToken }),
            }),
          { failOnPartial: true }
        )
      )
    );
    return results.flat();
  }

  /**
   * Fetch every `v1_meeting_rsvp` row for the current user. We don't try to narrow by
   * meeting_id on the server because `tags_or` isn't used elsewhere in this repo and the
   * query service may silently ignore it — filtering meeting-side in code is both reliable
   * and cheap at the typical per-user RSVP cardinality (dozens to low hundreds, paginated).
   */
  private async fetchAllUserRsvps(req: Request, email: string | null, username: string | null): Promise<MeetingRsvp[]> {
    const orClauses: string[] = [];
    if (email) orClauses.push(`email:${email.toLowerCase()}`);
    if (username) orClauses.push(`username:${username}`);
    if (orClauses.length === 0) return [];

    // failOnPartial: a truncated page set could silently miss an accepted RSVP and cause a
    // bogus Set RSVP action. Caller fails closed on any throw and suppresses the whole source.
    return fetchAllQueryResources<MeetingRsvp>(
      req,
      (pageToken) =>
        this.microserviceProxy.proxyRequest<QueryServiceResponse<MeetingRsvp>>(req, 'LFX_V2_SERVICE', '/query/resources', 'GET', {
          type: 'v1_meeting_rsvp',
          filters_or: orClauses,
          ...(pageToken && { page_token: pageToken }),
        }),
      { failOnPartial: true }
    );
  }

  /**
   * Fetch the active registrant identities for the current user:
   *  - `uids`: registrant UIDs (used to invalidate RSVP rows that point at a removed registration —
   *    same guard as `MeetingService.getMeetingRsvps`, prevents an old declined RSVP from
   *    suppressing a Set RSVP action for a still-active re-registration).
   *  - `meetingIds`: every `meeting_id` the user is currently a registrant for. Used to gate
   *    Set RSVP action emission to meetings the RSVP API will actually accept — a v1_meeting can
   *    show up via direct FGA grants (host, organizer, committee inheritance) without the user
   *    having a v1_meeting_registrant row, in which case `createMeetingRsvp` returns 404
   *    ("Only invited users are allowed to RSVP"). Filtering here keeps the dashboard from
   *    surfacing rows the user can't action.
   *  - `committeeMeetingIds`: the subset of `meetingIds` where any of the user's registrations came from a
   *    committee. It only words the Remove confirmation, which tells the user the committee will not invite them again.
   *  - `uidsByMeeting`: the same registration UIDs grouped by meeting for personal-feed enrichment.
   */
  private async fetchUserActiveRegistrantIdentities(
    req: Request,
    email: string | null,
    username: string | null
  ): Promise<{ uids: Set<string>; meetingIds: Set<string>; committeeMeetingIds: Set<string>; uidsByMeeting: Map<string, string[]> }> {
    const orClauses: string[] = [];
    if (email) orClauses.push(`email:${email.toLowerCase()}`);
    if (username) orClauses.push(`username:${username}`);
    if (orClauses.length === 0) return { uids: new Set(), meetingIds: new Set(), committeeMeetingIds: new Set(), uidsByMeeting: new Map() };

    // failOnPartial: a missing registrant UID here means an RSVP-guard lookup would wrongly
    // reject a still-active registrant's RSVP, which then fires a duplicate Set RSVP nag.
    const registrants = await fetchAllQueryResources<MeetingRegistrant>(
      req,
      (pageToken) =>
        this.microserviceProxy.proxyRequest<QueryServiceResponse<MeetingRegistrant>>(req, 'LFX_V2_SERVICE', '/query/resources', 'GET', {
          type: 'v1_meeting_registrant',
          filters_or: orClauses,
          ...(pageToken && { page_token: pageToken }),
        }),
      { failOnPartial: true }
    );

    const uids = new Set<string>();
    const meetingIds = new Set<string>();
    const committeeMeetingIds = new Set<string>();
    const uidsByMeeting = new Map<string, string[]>();
    for (const r of registrants) {
      if (r.uid) uids.add(r.uid);
      if (r.meeting_id) meetingIds.add(r.meeting_id);
      if (r.uid && r.meeting_id) {
        const meetingUids = uidsByMeeting.get(r.meeting_id);
        if (meetingUids) meetingUids.push(r.uid);
        else uidsByMeeting.set(r.meeting_id, [r.uid]);
      }
      if (r.meeting_id && r.type === 'committee') committeeMeetingIds.add(r.meeting_id);
    }
    return { uids, meetingIds, committeeMeetingIds, uidsByMeeting };
  }

  /**
   * Narrow the meeting list to those with at least one active occurrence (or a single-occurrence
   * meeting) whose start falls inside the 2-week window and hasn't ended yet (with buffer).
   * Feeds the Set RSVP source.
   */
  private filterMeetingsInWindow(meetings: Meeting[]): Meeting[] {
    const now = new Date();
    const twoWeeksFromNow = new Date(now.getTime() + this.twoWeeksMs);
    return meetings.filter((meeting) => {
      if (meeting.occurrences && meeting.occurrences.length > 0) {
        return meeting.occurrences.some((occ) => {
          if (occ.status === 'cancel') return false;
          const startTime = new Date(occ.start_time);
          const durationMinutes = parseToInt(occ.duration) ?? parseToInt(meeting.duration) ?? 0;
          const endWithBuffer = new Date(startTime.getTime() + (durationMinutes + this.bufferMinutes) * 60 * 1000);
          return now < endWithBuffer && startTime <= twoWeeksFromNow;
        });
      }
      const startTime = new Date(meeting.start_time);
      const durationMinutes = parseToInt(meeting.duration) ?? 0;
      const endWithBuffer = new Date(startTime.getTime() + (durationMinutes + this.bufferMinutes) * 60 * 1000);
      return now < endWithBuffer && startTime <= twoWeeksFromNow;
    });
  }

  /**
   * For each in-window meeting, emit a "Set RSVP" action when the user has no RSVP recorded.
   * `accepted`, `declined`, and `maybe` are all valid responses — only missing RSVPs are pending.
   * Per-occurrence RSVPs count as a response for the series — a user who has RSVPed any
   * occurrence won't be nagged for a fresh top-level response.
   *
   * Before trusting an RSVP, require its `registrant_id` to be in the user's active registrant
   * set so historical RSVPs from removed registrations can't suppress a needed Set RSVP action
   * for the user's current registration.
   */
  private transformMissingRsvpsToActions(
    meetings: Meeting[],
    rsvps: MeetingRsvp[],
    activeRegistrants: { uids: Set<string>; meetingIds: Set<string> }
  ): PendingActionItem[] {
    if (meetings.length === 0) return [];

    const inWindowMeetingIds = new Set(meetings.map((m) => m.id).filter((id): id is string => !!id));

    const respondedMeetingIds = new Set<string>();
    for (const rsvp of rsvps) {
      if (!rsvp.meeting_id || !inWindowMeetingIds.has(rsvp.meeting_id)) continue;
      if (!rsvp.registrant_id || !activeRegistrants.uids.has(rsvp.registrant_id)) continue;
      respondedMeetingIds.add(rsvp.meeting_id);
    }

    const actions: PendingActionItem[] = [];
    for (const meeting of meetings) {
      if (!meeting.id) continue;
      if (respondedMeetingIds.has(meeting.id)) continue;
      // Meetings that predate LFX RSVP tracking have no collectable response (GH-1951).
      if (!isMeetingInviteResponsesEnabled(meeting)) continue;
      // Suppress the action when the user is not a registrant for this specific meeting.
      // The pending-actions list comes from `filter_grants: 'direct'` on `v1_meeting`, which
      // includes hosts/organizers and committee-inherited grants — none of which carry a
      // `v1_meeting_registrant` row. The RSVP API requires that row, so showing a "Set RSVP"
      // CTA we know will 404 is a UX dead end.
      if (!activeRegistrants.meetingIds.has(meeting.id)) continue;
      actions.push(this.createRsvpAction(meeting));
    }
    return actions;
  }

  /**
   * Transform pending committee invitations into pending action rows. Invitations carry no
   * closing window in the current committee-service contract, so the `date` field is only set
   * when `expires_at` is (reserved for a future upstream that emits it). The badge prefers the
   * project name and falls back to the committee name. `inviteUid` / `committeeUid` are carried
   * through so the dashboard can call accept/decline inline.
   */
  private transformInvitationsToActions(invitations: PendingInvitation[]): PendingActionItem[] {
    return buildInvitationActions(invitations);
  }

  /** Emit the applicant, the group and its project, and the applicant's own message — what a group writer needs to decide. */
  private transformApplicationsToActions(applications: ManagedPendingApplication[]): PendingActionItem[] {
    return applications.map((application) => ({
      type: 'JoinApplication',
      badge: application.committee_name,
      text: application.applicant_name ? `${application.applicant_name} (${application.applicant_email})` : application.applicant_email,
      icon: PENDING_ACTION_BUTTON_ICON.JoinApplication,
      severity: PENDING_ACTION_SEVERITY.JoinApplication,
      buttonText: '',
      committeeUid: application.committee_uid,
      applicationUid: application.uid,
      applicationApplicantEmail: application.applicant_email,
      applicationApplicantName: application.applicant_name,
      applicationProjectName: application.project_name,
      applicationGroupCategory: application.committee_category,
      applicationProjectSlug: application.project_slug,
      applicationIsFoundation: application.is_foundation,
      applicationMessage: application.message,
      applicationSubmittedAt: application.created_at,
    }));
  }

  /**
   * Build a "Cast Vote" pending action per active vote. The secondary link opens that vote's
   * permalink page (/votes/:id), falling back to the My Votes list only when no uid is available.
   */
  private transformVotesToActions(votes: Vote[]): PendingActionItem[] {
    return votes.map((vote) => {
      const endDate = new Date(vote.end_time);
      const badge = endDate.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
      const formattedEnd = endDate.toLocaleDateString('en-US', {
        weekday: 'short',
        month: 'short',
        day: 'numeric',
      });
      // fetchPendingVotes returns raw indexer-shaped docs typed as Vote — at runtime they carry vote_uid, not uid. Fall back so voteUid is always populated.
      const voteUid = vote.uid ?? (vote as unknown as IndexedVote).vote_uid;
      return {
        type: 'Vote',
        badge,
        text: `Cast your vote on ${vote.name}`,
        icon: 'fa-regular fa-check-to-slot',
        severity: PENDING_ACTION_SEVERITY.Vote,
        buttonText: 'Cast Vote',
        // Inline launch is the active path (template branches on isVoteInline when voteUid is set); buttonLink kept for the older Survey code path and any future caller that hasn't migrated.
        buttonLink: voteUid ? votePermalinkPath(voteUid) : '/votes',
        voteUid,
        date: `Closes ${formattedEnd}`,
      };
    });
  }

  /**
   * Pending surveys from the `survey_response` index — the same identity read My Surveys uses.
   * Unanswered comes from the helper; "still actionable" (OPEN status) is decided here.
   */
  private async fetchPendingSurveyResponses(req: Request, projectUid?: string): Promise<SurveyResponseRecord[]> {
    // failOnPartial: a truncated page set can silently miss a pending survey. The caller catches
    // and degrades the whole source, so fail closed here.
    const rows = await fetchCurrentUserSurveyResponses(req, this.microserviceProxy, {
      // Project scoping rides the indexer-emitted `project_uid` tag (survey-service indexer
      // contract: "Find responses for a project") — a flat keyword term query, the same
      // tags=project_uid: pattern committee.service and create-picker.service already use.
      ...(projectUid && { tags: [`project_uid:${projectUid}`] }),
      failOnPartial: true,
    });

    const openRows = rows.filter((row) => {
      // Legacy rows can lack the denormalized title/cutoff (getMySurveys guards the same fields) —
      // they can't be proven open or rendered meaningfully, so they're excluded ("no noise" bar, #2987).
      if (!row.survey_title) return false;
      // A literal 'open' status classifies OPEN without consulting the cutoff — require a parseable
      // cutoff explicitly; transformSurveysToActions renders it as the due date.
      if (!row.survey_cutoff_date || Number.isNaN(new Date(row.survey_cutoff_date).getTime())) return false;
      return getSurveyDisplayStatus({ survey_status: row.survey_status, survey_cutoff_date: row.survey_cutoff_date }) === SurveyStatus.OPEN;
    });

    // One action per survey: the index holds a row per survey × committee invitation; identical
    // rows would crowd the capped card (#2987). Links are per-invitation, so prefer a row with a
    // usable (allowlisted) link; among equally usable rows, keep the earliest cutoff (parseable
    // per the filter). Without the link preference, an earliest/kept row missing its link would
    // discard a survey another invitation row could still action (index order is not stable).
    const preferredBySurvey = new Map<string, SurveyResponseRecord>();
    for (const row of openRows) {
      const kept = preferredBySurvey.get(row.survey_uid);
      if (!kept) {
        preferredBySurvey.set(row.survey_uid, row);
        continue;
      }
      const rowHasLink = this.surveyActionLink(row) !== null;
      const keptHasLink = this.surveyActionLink(kept) !== null;
      const rowCutoff = new Date(row.survey_cutoff_date as string).getTime();
      const keptCutoff = new Date(kept.survey_cutoff_date as string).getTime();
      if ((rowHasLink && !keptHasLink) || (rowHasLink === keptHasLink && rowCutoff < keptCutoff)) {
        preferredBySurvey.set(row.survey_uid, row);
      }
    }
    return [...preferredBySurvey.values()];
  }

  /**
   * Validates a survey row's link against the allowlist — the single check shared by dedup
   * (prefer rows with a usable link) and transform (skip rows without one), so the two can't drift.
   */
  private surveyActionLink(row: SurveyResponseRecord): string | null {
    return row.survey_link ? validateAndSanitizeUrl(row.survey_link.trim(), SURVEY_LINK_ALLOWLIST) : null;
  }

  /**
   * Maps pending survey rows to Survey pending-action items — the same shape the Snowflake source
   * produced: "Submit Survey" opens the allowlist-validated link in a new tab.
   */
  private transformSurveysToActions(req: Request, rows: SurveyResponseRecord[]): PendingActionItem[] {
    const items: PendingActionItem[] = [];
    // Soonest cutoff first — the old Snowflake source ordered SURVEY_CUTOFF_DATE ASC and the
    // frontend renders server order sliced to the display limit; cutoffs are parseable per the fetch filter.
    const sorted = [...rows].sort((a, b) => new Date(a.survey_cutoff_date as string).getTime() - new Date(b.survey_cutoff_date as string).getTime());
    for (const row of sorted) {
      const buttonLink = this.surveyActionLink(row);
      // A pending action without a valid link can't be acted on — skip rather than render a dead
      // button. The row still shows in My Surveys, so the survey is not hidden altogether.
      if (!buttonLink) {
        logger.debug(req, 'transform_surveys_to_actions', 'Skipping survey row with missing or disallowed link', { survey_uid: row.survey_uid });
        continue;
      }

      // The fetch filter already excluded rows without a parseable cutoff.
      const cutoffDate = new Date(row.survey_cutoff_date as string);
      const formattedDate = cutoffDate.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
      const displayDate = cutoffDate.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' });

      items.push({
        type: 'Survey',
        badge: row.project?.name ?? '',
        text: `${row.survey_title} is due ${formattedDate}`,
        icon: 'fa-regular fa-clipboard-list',
        severity: PENDING_ACTION_SEVERITY.Survey,
        buttonText: 'Submit Survey',
        buttonLink,
        date: `Due ${displayDate}`,
      });
    }
    return items;
  }

  /**
   * Build a "Set RSVP" pending action for a single meeting. Links to the meeting detail page
   * where the RSVP UI lives; carries the meeting password query param when set.
   *
   * For recurring series, `meeting.start_time` is the series start (often long past), so use
   * the current-or-next occurrence's start time for the badge and formatted date. Falls back
   * to `meeting.start_time` for single-occurrence meetings.
   */
  private createRsvpAction(meeting: Meeting): PendingActionItem {
    const nextOccurrence = getCurrentOrNextOccurrence(meeting);
    const startTime = new Date(nextOccurrence?.start_time ?? meeting.start_time);
    const badge = startTime.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
    const formattedDate = startTime.toLocaleDateString('en-US', {
      weekday: 'short',
      month: 'short',
      day: 'numeric',
      hour: 'numeric',
      minute: '2-digit',
    });

    const params = new URLSearchParams();
    if (meeting.password) params.set('password', meeting.password);
    const queryString = params.toString();
    const buttonLink = queryString ? `/meetings/${meeting.id}?${queryString}` : `/meetings/${meeting.id}`;

    return {
      type: 'RSVP',
      badge,
      text: meeting.title,
      icon: 'fa-regular fa-calendar-check',
      severity: PENDING_ACTION_SEVERITY.RSVP,
      buttonText: 'Set RSVP',
      buttonLink,
      date: formattedDate,
      ...(Number.isNaN(startTime.getTime()) ? {} : { startTime: startTime.toISOString() }),
      meetingUid: meeting.id,
      ...(nextOccurrence?.occurrence_id ? { occurrenceId: nextOccurrence.occurrence_id } : {}),
    };
  }

  private computeEffectivePastMeetingEnd(meeting: PastMeeting): number | null {
    if (meeting.scheduled_end_time) {
      const scheduledEnd = new Date(meeting.scheduled_end_time).getTime();
      if (!Number.isNaN(scheduledEnd)) return scheduledEnd;
    }
    const start = meeting.scheduled_start_time || meeting.start_time;
    const duration = parseToInt(meeting.duration);
    // Explicit nullish / NaN check so a parsed duration of 0 is not treated as "unknown end"
    // (a zero-minute meeting has effectiveEnd === start, which is still a usable cutoff).
    if (start && duration !== undefined && duration !== null && !Number.isNaN(duration)) {
      const startMs = new Date(start).getTime();
      if (!Number.isNaN(startMs)) return startMs + duration * 60 * 1000;
    }
    return null;
  }

  /**
   * Send user metadata update request via NATS
   * @private
   */
  private async sendUserMetadataUpdate(req: Request, request: UserMetadataUpdateRequest): Promise<UserMetadataUpdateResponse> {
    const codec = this.natsService.getCodec();
    const startTime = logger.startOperation(req, 'send_user_metadata_update', { username: request.username });

    try {
      logger.debug(req, 'send_user_metadata_update', 'Sending user metadata update request via NATS', {
        username: request.username,
      });

      const requestPayload = JSON.stringify(request);
      const response = await this.natsService.request(NatsSubjects.USER_METADATA_UPDATE, codec.encode(requestPayload), {
        timeout: NATS_CONFIG.REQUEST_TIMEOUT,
      });

      const responseData = codec.decode(response.data);
      const parsedResponse: UserMetadataUpdateResponse = JSON.parse(responseData);

      // Check if the response indicates success
      if (!parsedResponse.success) {
        logger.warning(req, 'send_user_metadata_update', 'User metadata update failed via NATS', {
          username: request.username,
          error: parsedResponse.error,
          message: parsedResponse.message,
        });
        return parsedResponse;
      }

      logger.success(req, 'send_user_metadata_update', startTime, {
        username: request.username,
        updated_fields: parsedResponse.updated_fields,
      });

      return parsedResponse;
    } catch (error) {
      logger.error(req, 'send_user_metadata_update', startTime, error, {
        username: request.username,
      });

      // If it's a timeout or no responder error, return appropriate response
      if (error instanceof Error && (error.message.includes('timeout') || error.message.includes('503'))) {
        return {
          success: false,
          username: request.username,
          error: 'Service temporarily unavailable',
          message: 'Unable to reach the authentication service. Please try again later.',
        };
      }

      // For other errors, return a generic error response
      return {
        success: false,
        username: request.username,
        error: 'Internal server error',
        message: 'An unexpected error occurred while updating user metadata.',
      };
    }
  }
}
