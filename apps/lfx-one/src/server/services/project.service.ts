// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import {
  ACCESS_CHECK_BATCH_SIZE,
  CLASSIFICATION_TO_EMAIL_TYPES,
  DOCUMENT_DELETE_TYPES,
  DOCUMENT_FOLDER_NOT_EMPTY_MESSAGE,
  DOCUMENT_UPDATE_TYPES,
  DOCUMENT_UPSTREAM_PATH_SEGMENTS,
  EMAIL_CAMPAIGN_LIMIT,
  EVENT_GROWTH_TOP_EVENTS_LIMIT,
  FOUNDATION_DESCENDANT_TRAVERSAL_MAX_DEPTH,
  FOUNDATION_DESCENDANT_TRAVERSAL_MAX_NODES,
  FOUNDATION_DESCENDANT_TRAVERSAL_SIBLING_CONCURRENCY,
  FORMATION_RECORD_CONFLICT_CODE,
  FORMATION_RECORD_ERROR_MESSAGES,
  FORMATION_TEAM_REQUIRED_CODE,
  FOUNDATION_PROJECT_DETAIL_FETCH_CONCURRENCY,
  HEALTH_METRICS_RANGES,
  NATS_CONFIG,
  NOT_PROJECT_WRITER_CODE,
  PAID_CAMPAIGN_LIMIT,
  PENDING_ACTION_SEVERITY,
  PENDING_ACTION_SURVEYS_ROW_LIMIT,
  PROJECT_SETTINGS_NOT_FOUND_CODE,
  PROJECT_USER_ALREADY_ON_PROJECT_CODE,
  QUERY_SERVICE_FILTERS_OR_BATCH_SIZE,
  ROOT_PROJECT_SLUG,
  WRITER_SUMMARY_CACHE_SWEEP_MS,
  WRITER_SUMMARY_CACHE_TTL_MS,
  WRITER_SUMMARY_CHILD_PAGE_SIZE,
  WRITER_SUMMARY_MAX_CHILD_CHECKS,
  WRITER_SUMMARY_MAX_EXPANSION_PARENTS,
  getYearForRange,
  isHealthMetricsRange,
  KEYWORD_HISTORY_DEADLINE_MS,
  KEYWORD_HISTORY_EDITION_YEAR_PATTERN,
  KEYWORD_HISTORY_LOW_PERFORMER_MIN_IMPRESSIONS,
  KEYWORD_HISTORY_MAX_ROWS,
  KEYWORD_HISTORY_MIN_CLICKS,
  KEYWORD_HISTORY_MIN_IMPRESSIONS,
  MAILING_LIST_ARTIFACT_UID_PREFIX,
} from '@lfx-one/shared/constants';
import { NatsSubjects, ProjectStage } from '@lfx-one/shared/enums';
import {
  BoardMeetingInviteeRow,
  BoardMeetingParticipationSummaryResponse,
  BrandHealthMention,
  BrandHealthResponse,
  BrandHealthTopProject,
  BrandReachPlatformType,
  BrandReachResponse,
  CodeCommitsDailyResponse,
  CodeContributionRange,
  CodeContributionSummaryResponse,
  CreateProjectDocumentRequest,
  EditableStaffRole,
  EmailCtrResponse,
  EngagedCommunitySizeResponse,
  EventChannelAttribution,
  EventCompScore,
  EventDetailResponse,
  EventEmailCampaign,
  EventGrowthResponse,
  EventGrowthTopEvent,
  EventPacing,
  EventPaidCampaign,
  EventRosterResponse,
  EventRosterRow,
  EventsOverviewMetric,
  EventsOverviewSummaryResponse,
  EventsSummaryResponse,
  FlywheelConversionResponse,
  FoundationActiveContributorsMonthlyDistinctResponse,
  FoundationActiveContributorsMonthlyDistinctRow,
  FoundationActiveContributorsMonthlyResponse,
  FoundationActiveContributorsMonthlyRow,
  FoundationCodeCommitsDailyRow,
  FoundationContributorsDistributionResponse,
  FoundationContributorsDistributionRow,
  FoundationContributorsMentoredResponse,
  FoundationContributorsMentoredRow,
  FoundationEventsAttendanceDistributionResponse,
  FoundationEventsAttendanceDistributionRow,
  FoundationEventsQuarterlyResponse,
  FoundationEventsQuarterlyRow,
  FoundationHealthEventsMonthlyRow,
  FoundationHealthScoreDistributionResponse,
  FoundationHealthScoreDistributionRow,
  FoundationMaintainersDailySnapshotRow,
  FoundationMaintainersDistributionResponse,
  FoundationMaintainersDistributionRow,
  FoundationMaintainersMonthlyResponse,
  FoundationMaintainersMonthlyRow,
  FoundationMaintainersResponse,
  FoundationProjectsDetailGroup,
  FoundationProjectsDetailGroupedResponse,
  FoundationProjectsDetailResponse,
  FoundationProjectsDetailRow,
  FoundationProjectsLifecycleDistributionResponse,
  FoundationProjectsLifecycleDistributionRow,
  FoundationSoftwareValueResponse,
  FoundationTopProjectBySoftwareValueRow,
  FoundationTotalMembersMonthlyRow,
  FoundationTotalMembersResponse,
  FoundationTotalProjectsMonthlyRow,
  FoundationTotalProjectsResponse,
  FoundationUniqueContributorsDailyRow,
  FoundationValueConcentrationResponse,
  FoundationValueConcentrationRow,
  HealthEventsMonthlyResponse,
  HealthMetricsAggregatedRow,
  HealthMetricsDailyResponse,
  HealthMetricsRange,
  KeywordAttributionRow,
  KeywordPerformanceResponse,
  KeywordPerformanceRow,
  KeywordSummary,
  LifecycleStage,
  MarketingAttributionChannel,
  MarketingAttributionProject,
  MarketingAttributionResponse,
  MemberAcquisitionResponse,
  MemberRetentionResponse,
  MembershipChurnPerTierSummaryResponse,
  MembershipChurnTierRow,
  MultiFoundationSummaryResponse,
  NorthStarMonthlyDataPoint,
  NpsSummaryResponse,
  OutstandingBalanceSummaryResponse,
  ParticipatingOrgsSummaryResponse,
  PendingActionItem,
  PendingSurveyRow,
  PerFoundationAnalytics,
  FormationDefinition,
  Project,
  ProjectCodeCommitsDailyRow,
  ProjectDocument,
  ProjectDocumentQueryResult,
  ProjectDocumentType,
  ProjectDocumentUpstreamResponse,
  ProjectHealthEventsMonthlyRow,
  ProjectHealthMetricsDailyRow,
  ProjectIssuesResolutionAggregatedRow,
  ProjectIssuesResolutionResponse,
  ProjectIssuesResolutionRow,
  ProjectPermissionRole,
  ProjectPullRequestsWeeklyResponse,
  ProjectPullRequestsWeeklyRow,
  ProjectRow,
  ProjectSettings,
  ProjectsListResponse,
  ProjectTableRow,
  ProjectSlugToIdResponse,
  ProjectUniqueContributorsDailyRow,
  QueryServiceResponse,
  RevenueImpactResponse,
  SnowflakeQueryResult,
  SocialMediaMonthlyResponse,
  SocialMediaPlatformMonthly,
  SocialMediaPlatformMonthlyRow,
  SocialMediaResponse,
  SocialReachResponse,
  TrainingCertificationSummaryResponse,
  UniqueContributorsDailyResponse,
  UniqueContributorsWeeklyResponse,
  UniqueContributorsWeeklyRow,
  UpdateDocumentRequest,
  UpdateProjectStaffRequest,
  UploadProjectDocumentRequest,
  UpstreamDocumentRecord,
  AuditUserProfile,
  CommitteeDocumentQueryResult,
  CommitteeLinkQueryResult,
  GroupsIOArtifactQueryResult,
  GroupsIOMailingList,
  MeetingAttachment,
  PastMeetingAttachment,
  PastMeetingRecordingQueryResult,
  PastMeetingSummaryQueryResult,
  PastMeetingTranscriptQueryResult,
  OidcNameParts,
  UserInfo,
  WebActivitiesSummaryResponse,
  WebActivityDomainDetail,
  VersionedFormationDefinition,
} from '@lfx-one/shared/interfaces';
import type {
  AccessCheckRequest,
  ApiRequestOptions,
  KeywordHistoryRow,
  MoMDirection,
  PaidProjectPerformance,
  ResolvedPeriodRange,
  WriterSummary,
} from '@lfx-one/shared/interfaces';
import {
  computeIsFoundation,
  getDefaultMarketingImpactMonth,
  getMailingListDisplayName,
  isPastMeetingArtifactDeleted,
  isPubliclyDiscoverableProject,
  keywordHistoryCampaignNamePattern,
  keywordHistoryStartDate,
  maskEmailForLogs,
  maskIdentifierForLogs,
  normalizeHealthScoreCategoryV2,
  normalizeToUrl,
  nullifyEmptyStrings,
  resolvePeriodRange,
} from '@lfx-one/shared/utils';
import { Request } from 'express';
import FormData from 'form-data';

import { QUERY_SERVICE_PAGE_SIZE } from '../constants';
import {
  AuthorizationError,
  ConflictError,
  InvalidRequestError,
  isBaseApiError,
  MicroserviceError,
  ResourceNotFoundError,
  ServiceValidationError,
} from '../errors';
import { buildDocumentUpdateBody } from '../helpers/document-update.helper';
import { validateFormationDefinitionBody } from '../helpers/formation-definition.helper';
import { assertMergedRecordValid, mergeFormationRecord, validateFormationRecordBody } from '../helpers/formation-record.helper';
import { checkFormationTeamMembership } from '../helpers/formation-team.helper';
import { getArtifactDisplayName, getWritableMailingListUids, isArtifactDeleted } from '../helpers/groupsio-artifact.helper';
import { isInvalidIdentifierError } from '../helpers/snowflake-error.helper';
import { pollEndpoint } from '../helpers/poll-endpoint.helper';
import { fetchAllQueryResources } from '../helpers/query-service.helper';
import { resolveRootProjectUid } from '../helpers/root-project.helper';
import { getEffectiveEmail, getEffectiveUsername, resolveAuditUserDisplayName } from '../utils/auth-helper';
import { generateM2MToken } from '../utils/m2m-token.util';
import { AccessCheckService } from './access-check.service';
import { ETagService } from './etag.service';
import { logger } from './logger.service';
import { MicroserviceProxyService } from './microservice-proxy.service';
import { NatsService } from './nats.service';
import { SnowflakeService } from './snowflake.service';

/** Valid LifecycleStage values used to guard the Snowflake LIFECYCLE_STAGE string. Hoisted to module scope so the Set isn't re-created on every row mapping. */
const VALID_LIFECYCLE_STAGES: ReadonlySet<LifecycleStage> = new Set(Object.values(LifecycleStage));

/** Upstream response shape for project folders (POST response) */
interface ProjectFolder {
  uid: string;
  project_uid?: string;
  name: string;
  created_by?: AuditUserProfile;
  /** Legacy flat username field; retained for transitional records. */
  created_by_username?: string;
  created_at?: string;
  updated_at?: string;
}

/** Upstream response shape for project links (POST response) */
interface ProjectLink {
  uid: string;
  project_uid?: string;
  name: string;
  url?: string;
  description?: string;
  folder_uid?: string;
  created_by?: AuditUserProfile;
  /** Legacy flat username field; retained for transitional records. */
  created_by_username?: string;
  created_at?: string;
  updated_at?: string;
}

/**
 * Query-service shape for an indexed `project_folder` resource.
 * Upstream `GET /projects/{uid}/folders` returns 403 in prod (LIST endpoint
 * not yet authorized for callers), so reads happen via the indexer instead.
 */
interface ProjectFolderQueryResult {
  uid: string;
  name: string;
  project_uid?: string;
  created_by?: AuditUserProfile;
  /** Legacy flat username field; retained for transitional indexer records. */
  created_by_username?: string;
  created_at?: string;
  updated_at?: string;
}

/**
 * Query-service shape for an indexed `project_link` resource.
 * Same rationale as ProjectFolderQueryResult — LIST endpoint is 403.
 */
interface ProjectLinkQueryResult {
  uid: string;
  name: string;
  url?: string;
  description?: string;
  folder_uid?: string;
  project_uid?: string;
  created_by?: AuditUserProfile;
  /** Legacy flat username field; retained for transitional indexer records. */
  created_by_username?: string;
  created_at?: string;
  updated_at?: string;
}

function buildFoundationFilter(foundationSlug: string): { filter: string; filterAnd: string; params: string[] } {
  const isUmbrella = foundationSlug === 'tlf';
  return {
    filter: isUmbrella ? '' : 'WHERE FOUNDATION_SLUG = ?',
    filterAnd: isUmbrella ? '' : 'AND FOUNDATION_SLUG = ?',
    params: isUmbrella ? [] : [foundationSlug],
  };
}

/** The `error` code of a slug→uid JSON error reply (`{"error":"not_found",…}`); `unparseable` for any other JSON body. */
function parseSlugLookupError(reply: string): string {
  try {
    const parsed: unknown = JSON.parse(reply);
    if (parsed && typeof parsed === 'object' && 'error' in parsed && typeof parsed.error === 'string') {
      return parsed.error;
    }
  } catch {
    // Not JSON after all; reported as unparseable below.
  }
  return 'unparseable';
}

/**
 * Per-user cache for {@link ProjectService.getCompleteWriterSummary} (#6419), keyed `u:<username>` /
 * `e:<email>` by the effective (impersonated, when impersonating) identity. The promise is stored
 * before it is awaited so concurrent page loads from one user share one lookup, and a failed lookup is evicted only while it
 * is still the stored entry. Per pod, like the persona cache.
 */
const completeWriterSummaryCache = new Map<string, { promise: Promise<WriterSummary>; expiresAt: number; settled: boolean }>();

setInterval(() => {
  const now = Date.now();
  for (const [key, entry] of completeWriterSummaryCache) {
    if (now >= entry.expiresAt) {
      completeWriterSummaryCache.delete(key);
    }
  }
}, WRITER_SUMMARY_CACHE_SWEEP_MS).unref();

/** Drops every cached complete writer summary. Test-only: the cache is module state shared across tests. */
export function resetCompleteWriterSummaryCacheForTests(): void {
  completeWriterSummaryCache.clear();
}

/**
 * Service for handling project business logic
 */
export class ProjectService {
  private readonly accessCheckService: AccessCheckService;
  private readonly microserviceProxy: MicroserviceProxyService;
  private readonly natsService: NatsService;
  private readonly etagService: ETagService;
  private readonly snowflakeService: SnowflakeService;

  private static readonly rangeSuffixMap: Record<string, Record<string, string>> = {
    standard: {
      YTD: '_ytd',
      COMPLETED_YEAR: '_last_completed_year',
      COMPLETED_YEAR_2: '_prev_completed_year',
      COMPLETED_YEAR_3: '_3rd_last_completed_year',
      COMPLETED_YEAR_4: '_4th_last_completed_year',
    },
    engagementScoresGoal: {
      YTD: '_ytd',
      COMPLETED_YEAR: '_last_completed_year',
      COMPLETED_YEAR_2: '_previous_completed_year',
      COMPLETED_YEAR_3: '_third_last_completed_year',
      COMPLETED_YEAR_4: '_fourth_last_completed_year',
    },
    eventComparison: {
      YTD: '_last_completed_year',
      COMPLETED_YEAR: '_prev_completed_year',
      COMPLETED_YEAR_2: '_3rd_last_completed_year',
      COMPLETED_YEAR_3: '_4th_last_completed_year',
    },
    training: {
      YTD: 'YTD',
      COMPLETED_YEAR: 'LAST_COMPLETED_YEAR',
      COMPLETED_YEAR_2: 'PREV_COMPLETED_YEAR',
      COMPLETED_YEAR_3: '3RD_LAST_COMPLETED_YEAR',
      COMPLETED_YEAR_4: '4th_LAST_COMPLETED_YEAR',
    },
    // Prefix convention for ANALYTICS.PLATINUM.MEETING_ATTENDEES columns.
    // Columns are named {prefix}meetings_invited / {prefix}meetings_attended.
    // Note the leading underscore for year 3/4 per dbt platinum_meeting_attendees.sql.
    boardMeetingInvitee: {
      YTD: 'ytd_',
      COMPLETED_YEAR: 'last_completed_year_',
      COMPLETED_YEAR_2: 'prev_completed_year_',
      COMPLETED_YEAR_3: '_3rd_last_completed_year_',
      COMPLETED_YEAR_4: '_4th_last_completed_year_',
    },
  };

  public constructor() {
    this.accessCheckService = new AccessCheckService();
    this.microserviceProxy = new MicroserviceProxyService();
    this.natsService = new NatsService();
    this.etagService = new ETagService();
    this.snowflakeService = SnowflakeService.getInstance();
  }

  /**
   * Fetches all projects based on query parameters
   * @param failOnPartial When true, a pagination failure throws instead of silently returning a
   *   truncated list — see {@link fetchAllProjectsFiltered}. Defaults false, matching every
   *   existing caller's "degrade gracefully" expectation; pass true when a caller would otherwise
   *   build a false-successful response from a prefix of the real project set — no current caller
   *   needs this yet, but the option exists for exactly that failure mode.
   */
  public async getProjects(req: Request, query: Record<string, any> = {}, failOnPartial: boolean = false): Promise<Project[]> {
    const filtered = await this.fetchAllProjectsFiltered(req, query, failOnPartial);

    // Add writer access field to all projects
    return await this.accessCheckService.addProjectWriterToResources(req, filtered);
  }

  /**
   * Fetches slugs for all projects without an access-check round trip.
   * Use this when the caller only needs slugs — it skips addAccessToResources
   * entirely, eliminating the OpenFGA POST that getProjects() incurs.
   *
   * Note: the query-service payload is as wide as getProjects() (full Project
   * objects); only the FGA round trip is eliminated, not the response payload
   * size. If the upstream query service ever supports field projection, pass
   * a 'fields' parameter here to further reduce transfer cost.
   */
  public async getProjectSlugs(req: Request): Promise<string[]> {
    logger.debug(req, 'get_project_slugs', 'Fetching all project slugs', { page_size: QUERY_SERVICE_PAGE_SIZE });
    // failOnPartial: a truncated slug list silently drops affiliations from CDP matching —
    // a user whose project was on a failed page appears as not LFX-affiliated. Throw instead
    // so the caller receives an error and can surface it rather than returning a stale/false view.
    const filtered = await this.fetchAllProjectsFiltered(req, {}, true);
    return filtered.map((p) => p.slug);
  }

  /**
   * Reads a project's own record with an M2M token, for a caller that has authorised the user by other
   * means and needs only the project's identity. Return no more than that identity to the user.
   */
  public async getProjectWithM2M(req: Request, uid: string): Promise<Project> {
    const m2mToken = await generateM2MToken(req);
    return this.microserviceProxy.proxyRequest<Project>(req, 'LFX_V2_SERVICE', `/projects/${uid}`, 'GET', undefined, undefined, undefined, {
      bearerToken: m2mToken,
    });
  }

  /**
   * Fetches a single project by ID
   * @param strictWriter Propagate writer-check failures instead of returning a false denial (opt-in).
   */
  public async getProjectById(
    req: Request,
    uid: string,
    access: boolean = true,
    includeMeetingCoordinator: boolean = false,
    includeAuditor: boolean = false,
    strictWriter: boolean = false
  ): Promise<Project> {
    const project = await this.microserviceProxy.proxyRequest<Project>(req, 'LFX_V2_SERVICE', `/projects/${uid}`, 'GET');

    if (!project) {
      throw new ResourceNotFoundError('Project', uid, {
        operation: 'get_project_by_id',
        service: 'project_service',
        path: `/projects/${uid}`,
      });
    }

    if (access) {
      const writerProject = strictWriter
        ? {
            ...project,
            writer: await this.accessCheckService.checkSingleAccessStrict(req, { resource: 'project', id: project.uid, access: 'writer_guard' }),
          }
        : await this.accessCheckService.addProjectWriterToResource(req, project);
      // Skip the meeting_coordinator/auditor checks when already a writer. The `writer` field is
      // resolved from `writer_guard`, and every `writer_guard` holder also holds `auditor_guard`
      // (bare `writer` composes into `auditor`, `global_writer` into `auditor_guard`). Independently,
      // both consumers of `auditor` (FormationCardComponent and ProjectContextService's settings-access
      // check) read `writer === true || auditor === true`,
      // so the round trip can't change its outcome. `meeting_coordinator: [user]` is a direct-only grant — writer does NOT
      // imply it at the FGA level — but every consumer of this field (e.g. writer.guard.ts) already
      // treats `writer === true` as sufficient on its own before ever reading meetingCoordinator,
      // and upstream `meetings_creator: writer_guard or meeting_coordinator` makes the same true one level
      // up. So the round trip could return a different raw value for a writer, but never a
      // different access outcome — skipping it is safe for that reason alone.
      // Return the field as undefined (omitted) rather than false — false would be a
      // false-negative assertion since the role was never actually checked for writers.
      if (writerProject.writer) {
        return writerProject;
      }
      // Only run the meeting_coordinator / auditor_guard FGA checks the caller explicitly requests —
      // the client's shared page-load lookup (PROJECT_ACCESS_LOOKUP) asks for both, FormationCardComponent's
      // drill-down auditor probe (a uid no shared entry aliases) for auditor only, other lookups for
      // neither. Requested checks go out as ONE batched access-check call (#6980) instead of one
      // sequential round trip each. Uses the Strict variant, which propagates upstream failures
      // instead of degrading to `false` — checkAccess's fallback would otherwise report a transient
      // outage as a definitive "no role", which the fields' documented undefined-on-failure semantics
      // promise not to do. An incomplete multi-role batch falls back to independent strict checks,
      // so one unresolved relation cannot discard the other role's answer. Other batch failures leave
      // every requested field undefined and log each warning; the client evicts that shape and retries.
      const roleChecks: AccessCheckRequest[] = [];
      if (includeMeetingCoordinator) {
        roleChecks.push({ resource: 'project', id: project.uid, access: 'meeting_coordinator' });
      }
      if (includeAuditor) {
        roleChecks.push({ resource: 'project', id: project.uid, access: 'auditor_guard' });
      }
      if (roleChecks.length === 0) {
        return writerProject;
      }
      const roles = await this.accessCheckService.checkAccessStrict(req, roleChecks).catch(async (error) => {
        if (error instanceof MicroserviceError && error.code === 'ACCESS_CHECK_INCOMPLETE' && roleChecks.length > 1) {
          const resolvedRoles = new Map<string, boolean>();
          await Promise.all(
            roleChecks.map(async (check) => {
              const allowed = await this.accessCheckService.checkSingleAccessStrict(req, check).catch((roleError) => {
                const message =
                  check.access === 'meeting_coordinator' ? 'meeting coordinator check failed, skipping field' : 'auditor check failed, skipping field';
                logger.warning(req, 'get_project_by_id', message, { project_uid: project.uid, err: roleError });
                return undefined;
              });
              if (allowed !== undefined) {
                resolvedRoles.set(`${check.id}#${check.access}`, allowed);
              }
            })
          );
          return resolvedRoles;
        }
        if (includeMeetingCoordinator) {
          logger.warning(req, 'get_project_by_id', 'meeting coordinator check failed, skipping field', {
            project_uid: project.uid,
            err: error,
          });
        }
        if (includeAuditor) {
          logger.warning(req, 'get_project_by_id', 'auditor check failed, skipping field', {
            project_uid: project.uid,
            err: error,
          });
        }
        // undefined rather than false — false implies the check ran clean and found no role;
        // undefined preserves the "unknown" semantics documented on Project.meetingCoordinator/auditor.
        return undefined;
      });
      let result = writerProject;
      if (includeMeetingCoordinator) {
        result = { ...result, meetingCoordinator: roles?.get(`${project.uid}#meeting_coordinator`) };
      }
      if (includeAuditor) {
        result = { ...result, auditor: roles?.get(`${project.uid}#auditor_guard`) };
      }
      return result;
    }

    return project;
  }

  /**
   * Fetches a project for an anonymous `/public/api` surface and returns it only when it is publicly
   * discoverable (`isPubliclyDiscoverableProject`), so callers answer a hidden project exactly as they
   * would an unknown one rather than leaking its name or existence (lfx-self-serve-ops#437).
   *
   * Returns `null` only for a definitive answer: the project is hidden, or upstream rejected the
   * identifier (400/403/404 — unknown, malformed, or not visible to the caller). Any other failure
   * (timeout, 5xx, network) is rethrown so each caller applies its safe outage policy: UID feeds return
   * an error instead of a cacheable empty response; slug/group gates mask it as a non-cacheable refusal.
   */
  public async getPubliclyDiscoverableProject(req: Request, uid: string): Promise<Project | null> {
    let project: Project;
    try {
      project = await this.getProjectById(req, uid, false);
    } catch (error) {
      if (isBaseApiError(error) && (error.statusCode === 400 || error.statusCode === 403 || error.statusCode === 404)) {
        // DEBUG, not WARN: the identifier comes straight from an anonymous request, so misses are caller-controlled.
        logger.debug(req, 'get_publicly_discoverable_project', 'Project not found upstream; treating as not discoverable', {
          project_uid: uid,
          status_code: error.statusCode,
        });
        return null;
      }
      throw error;
    }
    return isPubliclyDiscoverableProject(project) ? project : null;
  }

  /**
   * Search projects by name
   *
   * `sort: 'best_match'` is required for relevance ordering. The query service defaults `sort` to
   * `name_asc`, and OpenSearch discards scoring whenever an explicit non-`_score` sort is present —
   * so without this the caller gets the alphabetically-first page of matches, not the closest ones.
   */
  public async searchProjects(req: Request, searchQuery: string): Promise<Project[]> {
    const params = {
      type: 'project',
      name: searchQuery,
      sort: 'best_match',
    };

    const { resources } = await this.microserviceProxy.proxyRequest<QueryServiceResponse<Project>>(req, 'LFX_V2_SERVICE', '/query/resources', 'GET', params);

    // ROOT is an administrative pseudo-project — exclude from search results.
    return resources.map((resource) => resource.data).filter((p) => p.slug !== ROOT_PROJECT_SLUG);
  }

  /**
   * Every project the caller holds a direct OpenFGA tuple on, as the index stores it — NOT a full
   * enumeration, and NOT access-checked here. `filter_grants=direct` has the query service read the
   * caller's own `user:<username>` tuples on `project:*` objects (any relation — `writer`, `auditor`,
   * `meeting_coordinator`, ...; the relation itself is discarded upstream) and narrow the result set
   * to those objects before its normal access filter runs. Direct means direct: a tuple held through
   * a `team:…#member` userset or inherited from a parent project does not match. Small by
   * construction (a user's own direct grants), unlike `getProjects`'s unscoped pull.
   *
   * Callers that need a particular relation must check it themselves — `getDirectGrantProjects`
   * below narrows to writers/coordinators for the create picker; `FormationService.getMyFormationWork`
   * (#2795) deliberately does not, because a view-only formation invite is an `auditor` grant.
   *
   * `failOnPartial` is passed straight through to `fetchAllQueryResources`, which otherwise returns
   * the pages it managed to read when a later one fails. A caller for whom this set IS the answer
   * must pass `true` so the failure reaches its own degrade handling: the formation path, where a
   * missing page silently drops invited formations under a `'complete'` state, and the create
   * picker's tree, where a missing page can empty the tree and read as "no access".
   */
  public async getDirectGrantProjectRows(req: Request, options: { failOnPartial?: boolean } = {}): Promise<Project[]> {
    const resources = await fetchAllQueryResources<Project>(
      req,
      (pageToken) =>
        this.microserviceProxy.proxyRequest<QueryServiceResponse<Project>>(req, 'LFX_V2_SERVICE', '/query/resources', 'GET', {
          type: 'project',
          filter_grants: 'direct',
          // Not the query service's default 50: pagination is sequential, and this read now sits
          // on the My Formations render path, so a heavily-granted caller pays ceil(n/100) round
          // trips rather than ceil(n/50) — the same page size the sibling formation reads use.
          page_size: 100,
          ...(pageToken && { page_token: pageToken }),
        }),
      { failOnPartial: options.failOnPartial ?? false }
    );
    return resources.filter((p) => p.slug !== ROOT_PROJECT_SLUG);
  }

  /**
   * Direct-FGA-grant projects for the create picker's default tree — `getDirectGrantProjectRows`
   * narrowed to the projects the caller can create under (writer, or meeting coordinator when
   * requested), via the same access-check pass the picker's search path uses, run strictly: a
   * listing page or an access check that fails rejects instead of reading as "no access". The picker
   * takes an empty tree to mean the user may have nowhere to create, so an unverified answer must not
   * look like one.
   */
  public async getDirectGrantProjects(req: Request, includeMeetingCoordinator: boolean = false): Promise<Project[]> {
    const rows = await this.getDirectGrantProjectRows(req, { failOnPartial: true });
    return this.filterToCreatableProjects(req, rows, includeMeetingCoordinator, true);
  }

  /**
   * The caller's complete writer summary for `GET /api/projects/writer-summary` (#6419) — direct,
   * inherited (one level below a direct grant) and global-team `writer_guard` grants — resolved by
   * {@link resolveCompleteWriterSummary} in one ROOT check, one check per direct grant (early exit;
   * bounded by the caller's own direct-grant count, not by anything this method enforces) and at most
   * `WRITER_SUMMARY_MAX_CHILD_CHECKS` inherited checks across at most `WRITER_SUMMARY_MAX_EXPANSION_PARENTS`
   * child listings (stopping once the missing grant is found), instead of access-checking every visible
   * project. Inherited grants deeper than one level are not found (see the resolver). Cached per user for `WRITER_SUMMARY_CACHE_TTL_MS`, with
   * concurrent callers sharing one lookup. A failed lookup rejects and is not cached; a lookup whose
   * ROOT probe or inherited-grant step failed returns the available answer without caching it, marked
   * `incomplete` when a boolean it could not confirm is still `false` (so the client offers a retry).
   * With no stable identifier on the request, the lookup runs uncached, with the same marking.
   */
  public async getCompleteWriterSummary(req: Request): Promise<WriterSummary> {
    // Namespaced by identity kind, so one caller's username can never collide with another's email.
    const username = getEffectiveUsername(req);
    const email = getEffectiveEmail(req);
    let cacheKey = '';
    if (username) {
      cacheKey = `u:${username}`;
    } else if (email) {
      cacheKey = `e:${email}`;
    }

    if (!cacheKey) {
      const { summary } = await this.resolveCompleteWriterSummary(req, 'uncached');
      return summary;
    }

    const cached = completeWriterSummaryCache.get(cacheKey);
    if (cached) {
      if (Date.now() < cached.expiresAt) {
        logger.debug(req, 'get_complete_writer_summary', 'Reused cached writer summary', { cache: cached.settled ? 'hit' : 'joined' });
        return cached.promise;
      }
      completeWriterSummaryCache.delete(cacheKey);
    }

    // Stored before the await so concurrent page loads from the same user share the one lookup.
    const resolution = this.resolveCompleteWriterSummary(req, 'miss');
    const promise = resolution.then(({ summary }) => summary);
    const entry = { promise, expiresAt: Date.now() + WRITER_SUMMARY_CACHE_TTL_MS, settled: false };
    completeWriterSummaryCache.set(cacheKey, entry);

    // Evict only while THIS entry is still the stored one, so a slow failure can't evict a fresh entry.
    const evict = (): void => {
      if (completeWriterSummaryCache.get(cacheKey) === entry) {
        completeWriterSummaryCache.delete(cacheKey);
      }
    };
    resolution.then(({ cacheable }) => {
      entry.settled = true;
      // A degraded (direct-only) answer is served to whoever already joined, but not kept.
      if (!cacheable) evict();
    }, evict);

    return promise;
  }

  /**
   * Child projects of a parent (foundation or project), for the create picker's lazy tree
   * fan-out. Reuses the same `parent=project:<uid>` query-service filter as
   * `getFoundationProjectUids`, but returns full access-checked `Project` rows instead of bare UIDs.
   * Strict like `getDirectGrantProjects`: a listing page or an access check that fails rejects, so
   * the picker shows a failed load it can retry rather than a row with no children.
   */
  public async getChildProjects(req: Request, parentUid: string, includeMeetingCoordinator: boolean = false): Promise<Project[]> {
    const resources = await fetchAllQueryResources<Project>(
      req,
      (pageToken) =>
        this.microserviceProxy.proxyRequest<QueryServiceResponse<Project>>(req, 'LFX_V2_SERVICE', '/query/resources', 'GET', {
          type: 'project',
          parent: `project:${parentUid}`,
          ...(pageToken && { page_token: pageToken }),
        }),
      { failOnPartial: true }
    );
    const filtered = resources.filter((p) => p.slug !== ROOT_PROJECT_SLUG);
    return this.filterToCreatableProjects(req, filtered, includeMeetingCoordinator, true);
  }

  /**
   * Type-ahead project search for the create picker. Batch-access-checked to the relevant
   * relation per page — inherited access is evaluated here (unlike `filter_grants=direct`), so a
   * writer via inheritance is found through search even when the direct-grant tree under-shows
   * them. Distinct from `searchProjects` (unpaginated, unchecked, used by the header's public
   * project search) — different consumer, different contract, kept separate rather than
   * overloading that method's semantics.
   *
   * Keeps paging through raw name matches — not just the first page — until either `pageSize`
   * permitted results have been collected or upstream pages run out, bounded by a small page
   * cap. A single unchecked page would silently miss an inherited-writer match that happens to
   * land on page 2+ behind a run of visible-but-non-writable matches on page 1 — exactly the
   * scenario this method exists to reach.
   */
  public async searchCreatableProjects(
    req: Request,
    searchQuery: string,
    includeMeetingCoordinator: boolean = false,
    pageSize: number = 20
  ): Promise<Project[]> {
    // Bounds the raw-match scan (5 pages × page_size) so a generic search term can't turn this
    // into an unbounded crawl — still vastly better than the single-page cutoff this replaces.
    const SEARCH_PAGE_LIMIT = 5;
    const permitted: Project[] = [];
    let pageToken: string | undefined;
    let pagesFetched = 0;

    logger.debug(req, 'search_creatable_projects', 'Scanning name matches for creatable projects', { page_size: pageSize, page_limit: SEARCH_PAGE_LIMIT });

    do {
      const { resources, page_token } = await this.microserviceProxy.proxyRequest<QueryServiceResponse<Project>>(
        req,
        'LFX_V2_SERVICE',
        '/query/resources',
        'GET',
        {
          type: 'project',
          name: searchQuery,
          // Relevance ordering matters more here than anywhere else: this method truncates to
          // `pageSize` and gives up after `SEARCH_PAGE_LIMIT` pages, so whatever upstream puts
          // first is what the user sees. Under the default `name_asc` that is the alphabetically
          // earliest matches, which buries the project the user is actually typing.
          sort: 'best_match',
          page_size: pageSize,
          ...(pageToken && { page_token: pageToken }),
        }
      );
      pagesFetched++;

      const filtered = resources.map((resource) => resource.data).filter((p) => p.slug !== ROOT_PROJECT_SLUG);
      const page = await this.filterToCreatableProjects(req, filtered, includeMeetingCoordinator);
      permitted.push(...page);
      pageToken = page_token;
    } while (pageToken && permitted.length < pageSize && pagesFetched < SEARCH_PAGE_LIMIT);

    if (pageToken && pagesFetched >= SEARCH_PAGE_LIMIT) {
      logger.warning(req, 'search_creatable_projects', 'Hit the search page cap with more pages remaining', {
        pages_fetched: pagesFetched,
        permitted_count: permitted.length,
      });
    }

    return permitted.slice(0, pageSize);
  }

  /**
   * Batch-fetches project metadata by UID via the query service.
   * Chunks UIDs at 100 per request (URL-length guard), uses `filters_or=uid:X`
   * (OR semantics on data.uid), and skips access checks — enrichment callers
   * (e.g., persona enrichment) don't need writer/organizer flags.
   *
   * A batch that fails contributes no projects, so a failure reads as "no such project". With
   * `lookup.strict` it rejects instead, for a caller that drops what it cannot resolve and must not
   * mistake an outage for an answer.
   *
   * Returns a map keyed by `uid` for O(1) lookup by the caller.
   */
  public async getProjectsByIds(
    req: Request,
    uids: string[] | Set<string>,
    options?: ApiRequestOptions,
    lookup: { strict?: boolean; onBatchFailure?: () => void } = {}
  ): Promise<Map<string, Project>> {
    const idArray = Array.from(new Set(uids)).filter(Boolean);
    if (idArray.length === 0) return new Map();

    // URL-length guard: ~36-char UUIDs × 100 keeps query strings under ~5KB.
    const batches: string[][] = [];
    for (let i = 0; i < idArray.length; i += QUERY_SERVICE_FILTERS_OR_BATCH_SIZE) {
      batches.push(idArray.slice(i, i + QUERY_SERVICE_FILTERS_OR_BATCH_SIZE));
    }

    const batchResults = await Promise.all(
      batches.map((batch) => this.fetchProjectBatchByIds(req, batch, options, lookup.strict ?? false, lookup.onBatchFailure))
    );

    // ROOT is an administrative pseudo-project — never surface it even if a caller accidentally passes its UID.
    const byUid = new Map<string, Project>();
    for (const project of batchResults.flat()) {
      if (project?.uid && project.slug !== ROOT_PROJECT_SLUG) {
        byUid.set(project.uid, project);
      }
    }

    return byUid;
  }

  /**
   * Resolves a slug via HTTP, preserving missing/denied versus transient failures,
   * then fetches project data with the existing access and optional role checks.
   * The NATS resolver returns the same empty reply for misses and internal failures.
   */
  public async getProjectBySlug(
    req: Request,
    projectSlug: string,
    includeMeetingCoordinator: boolean = false,
    includeAuditor: boolean = false,
    strictWriter: boolean = false
  ): Promise<Project> {
    const { uid } = await this.microserviceProxy.proxyRequest<{ uid: string }>(
      req,
      'LFX_V2_SERVICE',
      `/projects/slug-to-uid/${encodeURIComponent(projectSlug)}`,
      'GET'
    );

    // Now fetch the project using the resolved ID
    return this.getProjectById(req, uid, true, includeMeetingCoordinator, includeAuditor, strictWriter);
  }

  public async getProjectSettings(req: Request, uid: string): Promise<ProjectSettings> {
    return await this.microserviceProxy.proxyRequest<ProjectSettings>(req, 'LFX_V2_SERVICE', `/projects/${uid}/settings`, 'GET');
  }

  /**
   * Unified method to update project permissions using ETag for safe updates. `add` is an add,
   * not an upsert: a person already on the project is refused with a 409 rather than silently
   * re-filed under the submitted role (which would demote a writer to auditor with a success
   * response); role changes go through `update`.
   */
  public async updateProjectPermissions(
    req: Request,
    uid: string,
    operation: 'add' | 'update' | 'remove',
    usernameOrEmail: string,
    role?: ProjectPermissionRole,
    manualUserInfo?: { name: string; email: string; username?: string; avatar?: string },
    duplicateIdentifiers?: string[]
  ): Promise<ProjectSettings> {
    // Step 0: Authorize before touching anything — the gate `updateProjectStaff` runs, for the same
    // reason. Upstream gates the settings PUT at writer, but the directory lookup below runs first
    // and answers "is this address known?" with a distinguishable 404, so without this gate a
    // read-only caller could probe directory membership through this route off the 404-vs-403
    // split. Strict so an access-service outage fails closed instead of degrading to "not a writer".
    const canWrite = await this.accessCheckService.checkSingleAccessStrict(req, { resource: 'project', id: uid, access: 'writer_guard' });

    if (!canWrite) {
      throw new AuthorizationError('You do not have permission to manage project permissions', {
        operation: `${operation}_user_project_permissions`,
        service: 'project_service',
      });
    }

    // Step 1: Fetch current settings with ETag first.
    // Settings must be fetched before resolveEmailToUsername so that manually-added users
    // (not present in the NATS directory) can be matched by email fallback and skip
    // the NATS call that would otherwise throw NOT_FOUND before we reach array logic.
    const { data: settings, etag } = await this.etagService.fetchWithETag<ProjectSettings>(
      req,
      'LFX_V2_SERVICE',
      `/projects/${uid}/settings`,
      `${operation}_user_project_permissions`
    );

    // Step 2: Update the settings based on operation
    const updatedSettings = { ...settings };

    // Initialize arrays if they don't exist
    if (!updatedSettings.writers) updatedSettings.writers = [];
    if (!updatedSettings.auditors) updatedSettings.auditors = [];
    if (!updatedSettings.meeting_coordinators) updatedSettings.meeting_coordinators = [];

    // Step 3: Determine the backend identifier for array operations.
    // For emails on update/remove: check settings first. If the user is stored without
    // a username (manually added, not in NATS), skip resolveEmailToUsername and use the
    // email directly — calling NATS for such users would fail with NOT_FOUND.
    const originalEmail = usernameOrEmail.includes('@') ? usernameOrEmail.trim().toLowerCase() : '';
    const matchesByEmail = (u: { username?: string; email?: string }): boolean => !u.username && !!originalEmail && u.email?.toLowerCase() === originalEmail;
    const existingByEmail = originalEmail
      ? updatedSettings.writers.find(matchesByEmail) ||
        updatedSettings.auditors.find(matchesByEmail) ||
        updatedSettings.meeting_coordinators.find(matchesByEmail)
      : undefined;

    let backendIdentifier = usernameOrEmail.trim();
    if (originalEmail) {
      if ((existingByEmail && (operation === 'update' || operation === 'remove')) || manualUserInfo) {
        // Skip resolveEmailToUsername in two cases:
        // 1. update/remove on a no-username user found by email in settings (not in NATS)
        // 2. manual-add — the user was not found in the directory; NATS would return NOT_FOUND
        backendIdentifier = originalEmail;
      } else {
        backendIdentifier = await this.resolveEmailToUsername(req, usernameOrEmail);
      }
    }

    // Some users stored in settings pre-date username normalization and have an empty username.
    // Match by email as a fallback so edits/removals work for those users too.
    const matchesUser = (u: { username?: string; email?: string }): boolean => {
      if (u.username && u.username === backendIdentifier) return true;
      if (!u.username && originalEmail && u.email?.toLowerCase() === originalEmail) return true;
      return false;
    };

    // Capture the user's existing UserInfo before removal — used by the 'update' path to
    // avoid a NATS roundtrip when only the role is changing.
    const existingUserInfo =
      updatedSettings.writers.find(matchesUser) || updatedSettings.auditors.find(matchesUser) || updatedSettings.meeting_coordinators.find(matchesUser);

    // See the method doc: an add of someone already listed is a conflict, never a silent re-file.
    if (operation === 'add' && existingUserInfo) {
      throw new ConflictError('This person is already on the project', PROJECT_USER_ALREADY_ON_PROJECT_CODE, {
        operation: 'add_user_project_permissions',
        service: 'project_service',
      });
    }

    // A client-side collapsed dual-role row (#3218) can carry one or more "duplicate"
    // identifiers for the other backend entries representing the same person — a role
    // change or removal on the merged row must clear those too, or they survive and the
    // user reappears with a stale role after a refresh (#3245/#3244). These are matched
    // directly against the settings already fetched above, with NO resolveEmailToUsername
    // call: unlike `backendIdentifier`, a duplicate identifier is never looked up against
    // the NATS directory, which is what let a stale/already-cleared email fallback resolve
    // to and delete an unrelated, just-written real-username entry (Cursor Bugbot #3244
    // review, GH-3276). Matching mirrors `matchesUser`: an identifier containing '@' matches
    // a no-username entry's email case-insensitively (the backend lowercases email too);
    // anything else is treated as a username and matched case-sensitively, since LFID
    // username case-uniqueness isn't guaranteed.
    const duplicateIdentifierList = (duplicateIdentifiers ?? []).map((id) => id.trim()).filter(Boolean);
    const matchesAnyDuplicate = (u: { username?: string; email?: string }): boolean =>
      duplicateIdentifierList.some((id) => (id.includes('@') ? !u.username && u.email?.toLowerCase() === id.toLowerCase() : u.username === id));

    // Remove user from all arrays first (for all operations)
    updatedSettings.writers = updatedSettings.writers.filter((u) => !matchesUser(u) && !matchesAnyDuplicate(u));
    updatedSettings.auditors = updatedSettings.auditors.filter((u) => !matchesUser(u) && !matchesAnyDuplicate(u));
    updatedSettings.meeting_coordinators = updatedSettings.meeting_coordinators.filter((u) => !matchesUser(u) && !matchesAnyDuplicate(u));

    // For 'add' or 'update', we need to add the user back with full UserInfo
    if (operation === 'add' || operation === 'update') {
      if (!role) {
        throw new Error('Role is required for add/update operations');
      }

      // Use manual user info if provided, otherwise fetch from NATS
      let userInfo: { name: string; email: string; username?: string; avatar?: string };
      if (manualUserInfo) {
        logger.debug(req, `${operation}_user_project_permissions`, 'Using manual user info', {
          username: maskIdentifierForLogs(manualUserInfo.username),
          info_source: 'manual',
        });
        userInfo = {
          name: manualUserInfo.name,
          email: manualUserInfo.email,
          // Preserve whatever username the operator supplied — may be empty for users
          // who have no username in any external directory.
          username: manualUserInfo.username || undefined,
        };
        if (manualUserInfo.avatar) {
          userInfo.avatar = manualUserInfo.avatar;
        }
      } else if (operation === 'update' && existingUserInfo) {
        // Role-only update: reuse the UserInfo already stored in settings.
        // Avoids a NATS lookup that can fail when user metadata lacks an email field.
        logger.debug(req, 'update_user_project_permissions', 'Reusing existing user info for role update', {
          username: maskIdentifierForLogs(backendIdentifier),
          existing_username: maskIdentifierForLogs(existingUserInfo.username),
          existing_email: maskEmailForLogs(existingUserInfo.email),
          info_source: 'existing_settings',
        });
        // Preserve existingUserInfo exactly as stored — do NOT overwrite username with
        // backendIdentifier. For users added manually without a username, backendIdentifier
        // is their email (NATS was skipped), and stamping it onto the record would
        // incorrectly turn an intentionally empty username into an email address.
        userInfo = { ...existingUserInfo };
      } else {
        // Fetch user info from user service via NATS using the original input.
        // Use the display username from the profile as-is — overwriting it with the NATS
        // sub caused the username column to show the email when the sub equalled the email.
        const fetchedUserInfo = await this.getUserInfo(req, usernameOrEmail);
        userInfo = { ...fetchedUserInfo };
      }

      // A user holds exactly one role, so they were removed from every list above and re-added to one.
      if (role === 'manage') {
        updatedSettings.writers = [...updatedSettings.writers, userInfo];
      } else if (role === 'meeting_coordinator') {
        updatedSettings.meeting_coordinators = [...updatedSettings.meeting_coordinators, userInfo];
      } else {
        updatedSettings.auditors = [...updatedSettings.auditors, userInfo];
      }
    }
    // For 'remove' operation, user is already removed from all arrays above

    // Upstream rejects empty strings on validated fields; send null instead so the key is preserved.
    const sanitizedSettings = nullifyEmptyStrings(updatedSettings);

    // Step 4: Update settings with ETag
    const startTime = logger.startOperation(req, `${operation}_user_project_permissions`, {
      project_id: uid,
      username: maskIdentifierForLogs(backendIdentifier),
      role: role || 'N/A',
    });

    const result = await this.etagService.updateWithETag<ProjectSettings>(
      req,
      'LFX_V2_SERVICE',
      `/projects/${uid}/settings`,
      etag,
      sanitizedSettings,
      `${operation}_user_project_permissions`
    );

    logger.success(req, `${operation}_user_project_permissions`, startTime, {
      project_id: uid,
      username: maskIdentifierForLogs(backendIdentifier),
      role: role || 'N/A',
    });

    return result;
  }

  /**
   * Sets or clears an editable project staff role (Executive Director / Program Manager)
   * using ETag for safe updates. An `assignee` of null clears the role; an assignee with a
   * `name` is a confirmed manual entry (directory lookup skipped — the person was not found
   * there); otherwise the email is resolved to a full UserInfo via the NATS directory lookup.
   * Upstream enriches username/avatar from the email before persisting.
   */
  public async updateProjectStaff(
    req: Request,
    uid: string,
    role: EditableStaffRole,
    assignee: UpdateProjectStaffRequest['assignee']
  ): Promise<ProjectSettings> {
    // Step 0: Authorize before touching anything. Upstream gates the settings GET at auditor
    // but the PUT at writer, and the directory lookup in step 2 answers "is this email known?"
    // with a distinguishable 404 — so without this gate a read-only viewer could probe arbitrary
    // addresses through this route and read directory membership off the 404-vs-403 split.
    // Strict so an access-service outage fails closed instead of degrading to a definitive
    // "not a writer".
    const canWrite = await this.accessCheckService.checkSingleAccessStrict(req, { resource: 'project', id: uid, access: 'writer_guard' });

    if (!canWrite) {
      throw new AuthorizationError('You do not have permission to update project staff', {
        operation: 'update_project_staff_settings',
        service: 'project_service',
      });
    }

    // Step 1: Fetch current settings with ETag — upstream replaces the full document,
    // so the update spreads the existing settings and changes only the named role.
    //
    // Re-coded on failure: fetchWithETag raises 404/NOT_FOUND for a missing or inaccessible
    // project, the exact shape getUserInfo raises for an email that isn't in the directory.
    // Only the directory miss may offer the manual-entry fallback, so the project failure
    // carries PROJECT_SETTINGS_NOT_FOUND and the client gates that fallback on NOT_FOUND.
    let settings: ProjectSettings;
    let etag: string;

    try {
      ({ data: settings, etag } = await this.etagService.fetchWithETag<ProjectSettings>(
        req,
        'LFX_V2_SERVICE',
        `/projects/${uid}/settings`,
        'update_project_staff_settings'
      ));
    } catch (error) {
      throw this.asProjectSettingsNotFound(error, uid);
    }

    const updatedSettings = { ...settings };

    // Step 2: Resolve the assignee, or clear the role
    if (assignee === null) {
      updatedSettings[role] = null;
    } else if (assignee.name?.trim()) {
      // Manual fallback — the person was not found in the directory and the caller
      // confirmed a manual entry. Skip the NATS lookup (it would 404) and pass through
      // name + email; upstream writes an empty username for unknown emails.
      logger.debug(req, 'update_project_staff_settings', 'Using manual staff entry', {
        role,
        info_source: 'manual',
      });
      updatedSettings[role] = {
        name: assignee.name.trim(),
        email: assignee.email.trim().toLowerCase(),
      };
    } else {
      const userInfo: UserInfo = await this.getUserInfo(req, assignee.email);
      updatedSettings[role] = userInfo;
    }

    // Upstream rejects empty strings on validated fields; send null instead so the key is preserved.
    const sanitizedSettings = nullifyEmptyStrings(updatedSettings);

    // Step 3: Update settings with ETag
    const startTime = logger.startOperation(req, 'update_project_staff_settings', {
      project_id: uid,
      role,
      cleared: assignee === null,
    });

    let result: ProjectSettings;

    try {
      result = await this.etagService.updateWithETag<ProjectSettings>(
        req,
        'LFX_V2_SERVICE',
        `/projects/${uid}/settings`,
        etag,
        sanitizedSettings,
        'update_project_staff_settings'
      );
    } catch (error) {
      // Same re-coding as the read: the project can disappear between the GET and this PUT,
      // and that 404 must not read as "assignee not in the directory" either.
      throw this.asProjectSettingsNotFound(error, uid);
    }

    logger.success(req, 'update_project_staff_settings', startTime, {
      project_id: uid,
      role,
      cleared: assignee === null,
    });

    return result;
  }

  /**
   * Updates a project's stage and legal-entity fields from the formation card (#5134). Upstream's
   * `PUT /projects/{uid}` is a full replace, so the raw stored project is read with its ETag, only the
   * caller's keys are applied, and the whole object is written back under `If-Match`.
   *
   * Guard order: body validation, then `writer_guard` on the project AND `team:formation`
   * membership (both fail-closed), all before any upstream read.
   */
  public async updateFormationRecord(req: Request, uid: string, body: unknown): Promise<Record<string, unknown>> {
    const operation = 'update_formation_record';
    const edits = validateFormationRecordBody(body);

    const [canWrite, isFormationTeamMember] = await Promise.all([
      this.accessCheckService.checkSingleAccessStrict(req, { resource: 'project', id: uid, access: 'writer_guard' }),
      checkFormationTeamMembership(this.accessCheckService, req),
    ]);

    if (!canWrite) {
      throw new AuthorizationError(FORMATION_RECORD_ERROR_MESSAGES.notWriter, { operation, service: 'project_service', code: NOT_PROJECT_WRITER_CODE });
    }
    if (!isFormationTeamMember) {
      throw new AuthorizationError(FORMATION_RECORD_ERROR_MESSAGES.notFormationTeam, {
        operation,
        service: 'project_service',
        code: FORMATION_TEAM_REQUIRED_CODE,
      });
    }

    const startTime = logger.startOperation(req, operation, { project_id: uid, changed_keys: Object.keys(edits) });

    try {
      const { data: stored, etag } = await this.etagService.fetchWithETag<Record<string, unknown>>(req, 'LFX_V2_SERVICE', `/projects/${uid}`, operation);
      const merged = mergeFormationRecord(stored, edits);
      assertMergedRecordValid(merged);
      const result = await this.etagService.updateWithETag<Record<string, unknown>>(req, 'LFX_V2_SERVICE', `/projects/${uid}`, etag, merged, operation);

      logger.success(req, operation, startTime, { project_id: uid, changed_keys: Object.keys(edits) });
      return result;
    } catch (error) {
      throw this.mapFormationRecordError(error, req, uid, operation);
    }
  }

  /**
   * Reads a project's formation definition with the ETag a later write must send back. A project with none stored
   * returns only its `uid`.
   */
  public async getFormationDefinition(req: Request, uid: string): Promise<VersionedFormationDefinition> {
    const { data, etag } = await this.etagService.fetchWithETag<FormationDefinition>(
      req,
      'LFX_V2_SERVICE',
      `/projects/${encodeURIComponent(uid)}/formation`,
      'get_formation_definition'
    );

    return { definition: data, etag };
  }

  /**
   * Replaces a project's formation definition under the ETag the caller read it with, so a write based on a stale copy
   * is refused (412). The upstream service authorizes the write.
   */
  public async updateFormationDefinition(req: Request, uid: string, etag: string, body: unknown): Promise<FormationDefinition> {
    const operation = 'update_formation_definition';
    const fields = validateFormationDefinitionBody(body);
    const startTime = logger.startOperation(req, operation, { project_id: uid, set_keys: Object.keys(fields) });

    const result = await this.etagService.updateWithETag<FormationDefinition>(
      req,
      'LFX_V2_SERVICE',
      `/projects/${encodeURIComponent(uid)}/formation`,
      etag,
      fields,
      operation
    );

    logger.success(req, operation, startTime, { project_id: uid });
    return result;
  }

  /**
   * Resolve email address to sub using NATS request-reply pattern
   * @param req - Express request object for logging
   * @param email - Email address to lookup
   * @returns Sub associated with the email (used for backend auditors/writers)
   * @throws ResourceNotFoundError only for an explicit directory miss (`success: false`)
   * @throws MicroserviceError 503 on a lost answer (timeout/no responder), 502 on an unusable reply
   */
  public async resolveEmailToSub(req: Request, email: string): Promise<string> {
    const codec = this.natsService.getCodec();

    // Normalize email input
    const normalizedEmail = email.trim().toLowerCase();

    const startTime = logger.startOperation(req, 'resolve_email_to_sub', { email: maskEmailForLogs(normalizedEmail) });

    try {
      const response = await this.natsService.request(NatsSubjects.EMAIL_TO_SUB, codec.encode(normalizedEmail), { timeout: NATS_CONFIG.REQUEST_TIMEOUT });

      const responseText = codec.decode(response.data);

      // Parse once and branch on the result shape
      let username: string;
      try {
        const parsed = JSON.parse(responseText);

        // Check if it's an error response
        if (typeof parsed === 'object' && parsed !== null && parsed.success === false) {
          logger.warning(req, 'resolve_email_to_sub', 'User email not found via NATS', {
            email: maskEmailForLogs(normalizedEmail),
            error: parsed.error,
          });

          // Masked in the error too, not only in the log call above: `resourceId` is interpolated into
          // `message` (`User with ID '…' not found`), and error-handler.middleware logs every 4xx
          // `message` at WARN plus a serialized `err` copy — an unmasked address would be retained
          // by the log destination twice per miss. Nothing branches on this text: the client gates
          // its manual-entry fallback on the response `code`.
          // This branch is the ONLY NOT_FOUND these directory lookups raise: the malformed-reply
          // and transport cases below map to 502/503 so the client's gate means "explicit miss".
          throw new ResourceNotFoundError('User', maskEmailForLogs(normalizedEmail), {
            operation: 'resolve_email_to_sub',
            service: 'project_service',
            path: '/nats/email-to-sub',
          });
        }

        // Extract sub from JSON success response or JSON string
        username = typeof parsed === 'string' ? parsed : parsed.sub || parsed.username;
      } catch (parseError) {
        // Re-throw ResourceNotFoundError as-is
        if (parseError instanceof ResourceNotFoundError) {
          throw parseError;
        }

        // JSON parsing failed - use raw text as username
        username = responseText;
      }

      // Trim and validate sub (username)
      username = username.trim();

      if (!username || username === '') {
        logger.warning(req, 'resolve_email_to_sub', 'Empty sub returned from NATS', {
          email: maskEmailForLogs(normalizedEmail),
        });

        // 502, not 404: the directory answered with an unusable body — an explicit miss arrives
        // as `success: false` above; a 404 here would offer manual entry for an upstream malfunction.
        throw new MicroserviceError('The directory returned an invalid response. Please try again.', 502, 'BAD_GATEWAY', {
          operation: 'resolve_email_to_sub',
          service: 'project_service',
          path: '/nats/email-to-sub',
        });
      }

      logger.success(req, 'resolve_email_to_sub', startTime, {
        email: maskEmailForLogs(normalizedEmail),
        sub: maskIdentifierForLogs(username),
      });

      return username;
    } catch (error) {
      // Re-throw ResourceNotFoundError as-is
      if (error instanceof ResourceNotFoundError) {
        throw error;
      }

      // 503 + transport marker, not 404: a lost answer is an outage, not a miss — the client
      // gates manual entry on NOT_FOUND. 503 mirrors api-client: the answer, not the request, is lost.
      if (error instanceof Error && (error.message.includes('timeout') || error.message.includes('503'))) {
        throw new MicroserviceError('The directory lookup could not be completed. Please try again.', 503, 'SERVICE_UNAVAILABLE', {
          operation: 'resolve_email_to_sub',
          service: 'project_service',
          path: '/nats/email-to-sub',
          originalError: error,
          transportFailure: true,
        });
      }

      throw error;
    }
  }

  /**
   * Resolve email address to username using NATS request-reply pattern
   * @param req - Express request object for logging
   * @param email - Email address to lookup
   * @returns Username associated with the email (used for display purposes)
   * @throws ResourceNotFoundError only for an explicit directory miss
   * @throws MicroserviceError 503 on a lost answer (timeout/no responder), 502 on a failed or unusable reply
   */
  public async resolveEmailToUsername(req: Request, email: string): Promise<string> {
    const codec = this.natsService.getCodec();

    // Normalize email input
    const normalizedEmail = email.trim().toLowerCase();

    const startTime = logger.startOperation(req, 'resolve_email_to_username', { email: maskEmailForLogs(normalizedEmail) });

    try {
      const response = await this.natsService.request(NatsSubjects.EMAIL_TO_USERNAME, codec.encode(normalizedEmail), { timeout: NATS_CONFIG.REQUEST_TIMEOUT });

      const responseText = codec.decode(response.data);

      // Parse once and branch on the result shape
      let username: string;
      try {
        const parsed = JSON.parse(responseText);

        // Check if it's an error response
        if (typeof parsed === 'object' && parsed !== null && parsed.success === false) {
          if (!this.isDirectoryUserNotFound(parsed.error)) {
            throw new MicroserviceError('The directory could not complete the lookup. Please try again.', 502, 'BAD_GATEWAY', {
              operation: 'resolve_email_to_username',
              service: 'project_service',
              path: '/nats/email-to-username',
            });
          }
          logger.warning(req, 'resolve_email_to_username', 'User email not found via NATS', {
            email: maskEmailForLogs(normalizedEmail),
          });

          // Masked in the error too, not only in the log call above: `resourceId` is interpolated into
          // `message` (`User with ID '…' not found`), and error-handler.middleware logs every 4xx
          // `message` at WARN plus a serialized `err` copy — an unmasked address would be retained
          // by the log destination twice per miss. Nothing branches on this text: the client gates
          // its manual-entry fallback on the response `code`.
          // This branch is the ONLY NOT_FOUND these directory lookups raise: the malformed-reply
          // and transport cases below map to 502/503 so the client's gate means "explicit miss".
          throw new ResourceNotFoundError('User', maskEmailForLogs(normalizedEmail), {
            operation: 'resolve_email_to_username',
            service: 'project_service',
            path: '/nats/email-to-username',
          });
        }

        // Structured success replies are supported, but a raw LFID can also parse as a JSON primitive.
        if (typeof parsed === 'string') {
          username = parsed;
        } else if (parsed !== null && typeof parsed === 'object') {
          username = typeof parsed.username === 'string' ? parsed.username : '';
        } else {
          username = responseText;
        }
      } catch (parseError) {
        // Preserve classified directory errors; a non-JSON reply is a plain-text username.
        if (!(parseError instanceof SyntaxError)) {
          throw parseError;
        }

        // JSON parsing failed - use raw text as username
        username = responseText;
      }

      // Trim and validate username
      username = username.trim();

      if (!username || username === '') {
        logger.warning(req, 'resolve_email_to_username', 'Empty username returned from NATS', {
          email: maskEmailForLogs(normalizedEmail),
        });

        // 502, not 404: the directory answered with an unusable body — an explicit miss arrives
        // as `success: false` above; a 404 here would offer manual entry for an upstream malfunction.
        throw new MicroserviceError('The directory returned an invalid response. Please try again.', 502, 'BAD_GATEWAY', {
          operation: 'resolve_email_to_username',
          service: 'project_service',
          path: '/nats/email-to-username',
        });
      }

      logger.success(req, 'resolve_email_to_username', startTime, {
        email: maskEmailForLogs(normalizedEmail),
        username: maskIdentifierForLogs(username),
      });

      return username;
    } catch (error) {
      // Re-throw ResourceNotFoundError as-is
      if (error instanceof ResourceNotFoundError) {
        throw error;
      }

      // 503 + transport marker, not 404: a lost answer is an outage, not a miss — the client
      // gates manual entry on NOT_FOUND. 503 mirrors api-client: the answer, not the request, is lost.
      if (error instanceof Error && (error.message.includes('timeout') || error.message.includes('503'))) {
        throw new MicroserviceError('The directory lookup could not be completed. Please try again.', 503, 'SERVICE_UNAVAILABLE', {
          operation: 'resolve_email_to_username',
          service: 'project_service',
          path: '/nats/email-to-username',
          originalError: error,
          transportFailure: true,
        });
      }

      throw error;
    }
  }

  /**
   * Fetch user information by username or email using NATS request-reply pattern
   * For emails, it resolves to username first, then uses the username for user metadata lookup
   * @param req - Express request object for logging
   * @param usernameOrEmail - Username or email to lookup
   * @returns UserInfo object with name, email, username, and optional avatar
   * @throws ResourceNotFoundError only for an explicit directory miss
   * @throws MicroserviceError 503 on a lost answer (timeout/no responder), 502 on a failed or unusable reply
   */
  public async getUserInfo(req: Request, usernameOrEmail: string): Promise<{ name: string; email: string; username: string; avatar?: string }> {
    const { name, email, username, avatar } = await this.getUserInfoWithNameParts(req, usernameOrEmail);
    return avatar === undefined ? { name, email, username } : { name, email, username, avatar };
  }

  /** Directory lookup with structured names for callers that prefill separate name fields. */
  public async getUserInfoWithNameParts(
    req: Request,
    usernameOrEmail: string
  ): Promise<{ name: string; email: string; username: string; avatar?: string } & OidcNameParts> {
    const codec = this.natsService.getCodec();

    // For emails, resolve to username for the NATS lookup
    // For usernames, use them directly
    let usernameForLookup = usernameOrEmail.trim();
    let originalEmail = '';

    if (usernameOrEmail.includes('@')) {
      originalEmail = usernameOrEmail;
      usernameForLookup = await this.resolveEmailToUsername(req, usernameOrEmail);
      logger.debug(req, 'get_user_info', 'Email resolved to username', {
        email: maskEmailForLogs(originalEmail),
        resolved_username: maskIdentifierForLogs(usernameForLookup),
      });
    }

    const startTime = logger.startOperation(req, 'get_user_info', { username: maskIdentifierForLogs(usernameForLookup) });

    try {
      const response = await this.natsService.request(NatsSubjects.USER_METADATA_READ, codec.encode(usernameForLookup), {
        timeout: NATS_CONFIG.REQUEST_TIMEOUT,
      });

      const responseText = codec.decode(response.data);
      const userMetadata = JSON.parse(responseText);

      // Validate response structure
      if (!userMetadata || typeof userMetadata !== 'object') {
        // 502, not 404: the directory answered with an unusable body — an explicit miss arrives
        // as `success: false` below; a 404 here would offer manual entry for an upstream malfunction.
        throw new MicroserviceError('The directory returned an invalid response. Please try again.', 502, 'BAD_GATEWAY', {
          operation: 'get_user_info',
          service: 'project_service',
          path: '/nats/user-metadata-read',
        });
      }

      // Check if it's an error response
      if (userMetadata.success === false) {
        if (!this.isDirectoryUserNotFound(userMetadata.error)) {
          throw new MicroserviceError('The directory could not complete the lookup. Please try again.', 502, 'BAD_GATEWAY', {
            operation: 'get_user_info',
            service: 'project_service',
            path: '/nats/user-metadata-read',
          });
        }
        logger.warning(req, 'get_user_info', 'User metadata not found via NATS', {
          username: maskIdentifierForLogs(usernameForLookup),
        });

        throw new ResourceNotFoundError('User', maskIdentifierForLogs(usernameForLookup), {
          operation: 'get_user_info',
          service: 'project_service',
          path: '/nats/user-metadata-read',
        });
      }

      const userData = userMetadata.data || {};

      const resolvedEmail = (originalEmail || userData.email || '').trim().toLowerCase();
      if (!resolvedEmail) {
        throw ServiceValidationError.forField('email', 'User email could not be resolved from metadata', {
          operation: 'get_user_info',
          service: 'project_service',
        });
      }

      const result: Awaited<ReturnType<ProjectService['getUserInfoWithNameParts']>> = {
        // Use the name from metadata, fallback to constructed name from given_name/family_name
        name: userData.name || `${userData.given_name || ''} ${userData.family_name || ''}`.trim() || usernameForLookup,
        email: resolvedEmail,
        username: usernameForLookup,
        given_name: typeof userData.given_name === 'string' ? userData.given_name.trim() : null,
        family_name: typeof userData.family_name === 'string' ? userData.family_name.trim() : null,
      };

      // Use picture field as avatar if available
      if (userData.picture && userData.picture.trim() !== '') {
        result.avatar = userData.picture;
      }

      logger.success(req, 'get_user_info', startTime, { username: maskIdentifierForLogs(usernameForLookup) });

      return result;
    } catch (error) {
      // Re-throw ResourceNotFoundError as-is
      if (error instanceof ResourceNotFoundError) {
        throw error;
      }

      // 503 + transport marker, not 404: a lost answer is an outage, not a miss — the client
      // gates manual entry on NOT_FOUND. 503 mirrors api-client: the answer, not the request, is lost.
      if (error instanceof Error && (error.message.includes('timeout') || error.message.includes('503'))) {
        throw new MicroserviceError('The directory lookup could not be completed. Please try again.', 503, 'SERVICE_UNAVAILABLE', {
          operation: 'get_user_info',
          service: 'project_service',
          path: '/nats/user-metadata-read',
          originalError: error,
          transportFailure: true,
        });
      }

      throw error;
    }
  }

  /**
   * Get list of projects with maintainers from Snowflake
   * @returns List of projects with ID, name, and slug that have maintainers
   */
  public async getProjectsWithMaintainersList(): Promise<ProjectsListResponse> {
    const query = `
      SELECT PROJECT_ID, NAME, SLUG
      FROM ANALYTICS.SILVER_DIM.PROJECTS P
      WHERE EXISTS (SELECT 1 FROM ANALYTICS.SILVER_DIM.MAINTAINERS M WHERE P.PROJECT_ID = M.PROJECT_ID)
        AND SLUG != ?
      ORDER BY NAME
    `;

    const result = await this.snowflakeService.execute<ProjectRow>(query, [ROOT_PROJECT_SLUG]);

    // Transform Snowflake response to camelCase API response
    const projects = result.rows.map((row) => ({
      uid: row.PROJECT_ID,
      name: row.NAME,
      slug: row.SLUG,
    }));

    return { projects };
  }

  /**
   * Get project issues resolution data (opened vs closed issues) from Snowflake
   * Combines daily trend data with aggregated metrics
   * @param slug - Foundation or project slug
   * @param entityType - Query scope: 'foundation' (foundation-level data) or 'project' (single project data)
   * @returns Daily issue resolution data with aggregated totals and metrics
   */
  public async getProjectIssuesResolution(slug: string, entityType: 'foundation' | 'project'): Promise<ProjectIssuesResolutionResponse> {
    // Query switching based on entity type for daily trend data
    const dailyQuery =
      entityType === 'foundation'
        ? `
      SELECT
        METRIC_DATE,
        OPENED_ISSUES_COUNT,
        CLOSED_ISSUES_COUNT
      FROM ANALYTICS.PLATINUM_LFX_ONE.FOUNDATION_ISSUES_RESOLUTION_DAILY
      WHERE FOUNDATION_SLUG = ?
      ORDER BY METRIC_DATE DESC
    `
        : `
      SELECT
        METRIC_DATE,
        OPENED_ISSUES_COUNT,
        CLOSED_ISSUES_COUNT
      FROM ANALYTICS.PLATINUM_LFX_ONE.PROJECT_ISSUES_RESOLUTION_DAILY
      WHERE PROJECT_SLUG = ?
      ORDER BY METRIC_DATE DESC
    `;

    // Query switching based on entity type for aggregated metrics
    const aggregatedQuery =
      entityType === 'foundation'
        ? `
      SELECT
        OPENED_ISSUES,
        CLOSED_ISSUES,
        TOTAL_ISSUES,
        RESOLUTION_RATE_PCT,
        AVG_DAYS_TO_CLOSE,
        MEDIAN_DAYS_TO_CLOSE
      FROM ANALYTICS.PLATINUM_LFX_ONE.FOUNDATION_ISSUES_RESOLUTION
      WHERE FOUNDATION_SLUG = ?
    `
        : `
      SELECT
        OPENED_ISSUES,
        CLOSED_ISSUES,
        TOTAL_ISSUES,
        RESOLUTION_RATE_PCT,
        AVG_DAYS_TO_CLOSE,
        MEDIAN_DAYS_TO_CLOSE
      FROM ANALYTICS.PLATINUM_LFX_ONE.PROJECT_ISSUES_RESOLUTION
      WHERE PROJECT_SLUG = ?
    `;

    const params = [slug];
    const aggregatedParams = [slug];

    // Execute both queries in parallel
    const [dailyResult, aggregatedResult] = await Promise.all([
      this.snowflakeService.execute<ProjectIssuesResolutionRow>(dailyQuery, params),
      this.snowflakeService.execute<ProjectIssuesResolutionAggregatedRow>(aggregatedQuery, aggregatedParams),
    ]);

    // Get aggregated metrics or use defaults
    const aggregated = aggregatedResult.rows[0] || {
      OPENED_ISSUES: 0,
      CLOSED_ISSUES: 0,
      RESOLUTION_RATE_PCT: 0,
      MEDIAN_DAYS_TO_CLOSE: 0,
    };

    return {
      data: dailyResult.rows,
      totalOpenedIssues: aggregated.OPENED_ISSUES,
      totalClosedIssues: aggregated.CLOSED_ISSUES,
      resolutionRatePct: aggregated.RESOLUTION_RATE_PCT,
      medianDaysToClose: aggregated.MEDIAN_DAYS_TO_CLOSE,
      totalDays: dailyResult.rows.length,
    };
  }

  /**
   * Get project pull requests weekly data from Snowflake
   * @param slug - Foundation or project slug
   * @param entityType - Query scope: 'foundation' (aggregates all projects under foundation) or 'project' (single project)
   * @returns Weekly PR merge velocity data with aggregated metrics
   */
  public async getProjectPullRequestsWeekly(slug: string, entityType: 'foundation' | 'project'): Promise<ProjectPullRequestsWeeklyResponse> {
    // Query switching based on entity type
    const query =
      entityType === 'foundation'
        ? `
      SELECT
        WEEK_START_DATE,
        MERGED_PR_COUNT,
        AVG_MERGED_IN_DAYS,
        AVG_REVIEWERS_PER_PR,
        PENDING_PR_COUNT
      FROM ANALYTICS.PLATINUM_LFX_ONE.FOUNDATION_PULL_REQUESTS_WEEKLY
      WHERE FOUNDATION_SLUG = ?
      ORDER BY WEEK_START_DATE DESC
      LIMIT 26
    `
        : `
      SELECT
        WEEK_START_DATE,
        MERGED_PR_COUNT,
        AVG_MERGED_IN_DAYS,
        AVG_REVIEWERS_PER_PR,
        PENDING_PR_COUNT
      FROM ANALYTICS.PLATINUM_LFX_ONE.PROJECT_PULL_REQUESTS_WEEKLY
      WHERE PROJECT_SLUG = ?
      ORDER BY WEEK_START_DATE DESC
      LIMIT 26
    `;

    const result = await this.snowflakeService.execute<ProjectPullRequestsWeeklyRow>(query, [slug]);

    // Calculate aggregated metrics
    const totalMergedPRs = result.rows.reduce((sum, row) => sum + row.MERGED_PR_COUNT, 0);
    const totalMergeTime = result.rows.reduce((sum, row) => sum + row.AVG_MERGED_IN_DAYS * row.MERGED_PR_COUNT, 0);
    const avgMergeTime = totalMergedPRs > 0 ? totalMergeTime / totalMergedPRs : 0;

    return {
      data: result.rows,
      totalMergedPRs,
      avgMergeTime: Math.round(avgMergeTime * 10) / 10, // Round to 1 decimal place
      totalWeeks: result.rows.length,
    };
  }

  /**
   * Get contributors mentored weekly data from Snowflake
   * Always uses foundation_slug for filtering regardless of entity type
   * @param slug - Foundation slug for filtering
   * @returns Weekly contributors mentored data with aggregated metrics
   */
  public async getContributorsMentored(slug: string): Promise<FoundationContributorsMentoredResponse> {
    const query = `
      SELECT
        WEEK_START_DATE,
        FOUNDATION_ID,
        FOUNDATION_NAME,
        FOUNDATION_SLUG,
        WEEKLY_MENTORED_CONTRIBUTOR_COUNT,
        MENTORED_CONTRIBUTOR_COUNT
      FROM ANALYTICS.PLATINUM_LFX_ONE.FOUNDATION_CONTRIBUTORS_MENTORED_WEEKLY
      WHERE FOUNDATION_SLUG = ?
      ORDER BY WEEK_START_DATE DESC
      LIMIT 52
    `;

    const result = await this.snowflakeService.execute<FoundationContributorsMentoredRow>(query, [slug]);

    // Calculate aggregated metrics
    const latestRow = result.rows[0];
    const totalMentored = latestRow?.MENTORED_CONTRIBUTOR_COUNT || 0;

    // Calculate average weekly new contributors
    const totalWeeklyNew = result.rows.reduce((sum, row) => sum + row.WEEKLY_MENTORED_CONTRIBUTOR_COUNT, 0);
    const avgWeeklyNew = result.rows.length > 0 ? Math.round((totalWeeklyNew / result.rows.length) * 10) / 10 : 0;

    return {
      data: result.rows,
      totalMentored,
      avgWeeklyNew,
      totalWeeks: result.rows.length,
    };
  }

  /**
   * Get unique contributors weekly data from Snowflake
   * @param slug - Foundation or project slug
   * @param entityType - Query scope: 'foundation' (aggregates all projects) or 'project' (single project)
   * @returns Weekly unique contributor data with aggregated metrics
   */
  public async getUniqueContributorsWeekly(slug: string, entityType: 'foundation' | 'project'): Promise<UniqueContributorsWeeklyResponse> {
    // Query switching based on entity type
    const query =
      entityType === 'foundation'
        ? `
      SELECT
        WEEK_START_DATE,
        UNIQUE_CONTRIBUTORS,
        TOTAL_ACTIVE_CONTRIBUTORS,
        NEW_CONTRIBUTORS,
        RETURNING_CONTRIBUTORS
      FROM ANALYTICS.PLATINUM_LFX_ONE.FOUNDATION_UNIQUE_CONTRIBUTORS_WEEKLY
      WHERE FOUNDATION_SLUG = ?
      ORDER BY WEEK_START_DATE DESC
      LIMIT 26
    `
        : `
      SELECT
        WEEK_START_DATE,
        UNIQUE_CONTRIBUTORS,
        TOTAL_ACTIVE_CONTRIBUTORS,
        NEW_CONTRIBUTORS,
        RETURNING_CONTRIBUTORS
      FROM ANALYTICS.PLATINUM_LFX_ONE.PROJECT_UNIQUE_CONTRIBUTORS_WEEKLY
      WHERE PROJECT_SLUG = ?
      ORDER BY WEEK_START_DATE DESC
      LIMIT 26
    `;

    const result = await this.snowflakeService.execute<UniqueContributorsWeeklyRow>(query, [slug]);

    // Calculate aggregated metrics
    const totalUniqueContributors = result.rows.reduce((max, row) => Math.max(max, row.UNIQUE_CONTRIBUTORS), 0);
    const totalUniqueSum = result.rows.reduce((sum, row) => sum + row.UNIQUE_CONTRIBUTORS, 0);
    const avgUniqueContributors = result.rows.length > 0 ? totalUniqueSum / result.rows.length : 0;

    return {
      data: result.rows,
      totalUniqueContributors,
      avgUniqueContributors: Math.round(avgUniqueContributors * 10) / 10,
      totalWeeks: result.rows.length,
    };
  }

  /**
   * Get pending survey actions for a user.
   * Queries for non-responded surveys and transforms them into PendingActionItem format.
   * When `projectSlug` is omitted, returns surveys across all of the user's projects (Me-lens).
   * @deprecated Orphaned: user pending actions read the `survey_response` index since #2987; this
   *   Snowflake path only serves /api/projects/pending-action-surveys — removal tracked in #3057.
   * @param email - User's email from OIDC authentication
   * @param projectSlug - Optional project slug; omit for unscoped (all-projects) results
   * @returns Array of pending action items with survey links
   */
  public async getPendingActionSurveys(email: string, projectSlug?: string): Promise<PendingActionItem[]> {
    // The COMMITTEE_CATEGORY='Board' filter was dropped — a pending survey is a pending
    // action regardless of which committee runs it. If the table grows to include noisy
    // categories in the future, reintroduce a committee-scoped filter here rather than a
    // hardcoded board gate.
    // Normalize email (trim + lowercase) to match the sibling Snowflake methods in this file
    // — the Snowflake column stores emails lowercased and an un-normalized input silently
    // misses rows when the caller passed a mixed-case address.
    const normalizedEmail = email.trim().toLowerCase();

    const conditions = ['EMAIL = ?', 'SURVEY_CUTOFF_DATE > CURRENT_DATE()', "RESPONSE_TYPE = 'non_response'"];
    const binds: string[] = [normalizedEmail];
    if (projectSlug) {
      conditions.push('PROJECT_SLUG = ?');
      binds.push(projectSlug);
    }

    // LIMIT bounds the micro-partition scan on the Me-lens unscoped path (no PROJECT_SLUG
    // predicate), where Snowflake would otherwise filter only by EMAIL. Paired with the
    // ORDER BY, the result set is the N most-urgent pending surveys — the dashboard surfaces
    // far fewer than this cap, and the scoped path is naturally small too.
    const query = `
      SELECT
        SURVEY_TITLE,
        SURVEY_CUTOFF_DATE,
        PROJECT_NAME,
        SURVEY_LINK
      FROM ANALYTICS.PLATINUM_LFX_ONE.MEMBER_DASHBOARD_PENDING_ACTION_SURVEYS
      WHERE ${conditions.join(' AND ')}
      ORDER BY SURVEY_CUTOFF_DATE ASC
      LIMIT ${PENDING_ACTION_SURVEYS_ROW_LIMIT}
    `;

    const result = await this.snowflakeService.execute<PendingSurveyRow>(query, binds);

    // Transform database rows to PendingActionItem format
    return result.rows.map((row) => {
      // Format the cutoff date as a readable string
      const cutoffDate = new Date(row.SURVEY_CUTOFF_DATE);
      const formattedDate = cutoffDate.toLocaleDateString('en-US', {
        month: 'short',
        day: 'numeric',
        year: 'numeric',
      });

      // Format due date for display below title
      const displayDate = cutoffDate.toLocaleDateString('en-US', {
        weekday: 'short',
        month: 'short',
        day: 'numeric',
      });

      return {
        type: 'Survey',
        badge: row.PROJECT_NAME,
        text: `${row.SURVEY_TITLE} is due ${formattedDate}`,
        icon: 'fa-regular fa-clipboard-list',
        severity: PENDING_ACTION_SEVERITY.Survey,
        buttonText: 'Submit Survey',
        buttonLink: row.SURVEY_LINK,
        date: `Due ${displayDate}`,
      };
    });
  }

  /**
   * Get total projects count for a foundation from Snowflake
   * Queries FOUNDATION_TOTAL_PROJECTS_MONTHLY with pre-computed cumulative monthly counts
   * @param foundationSlug - Foundation slug to filter by (e.g., 'tlf', 'cncf')
   * @returns Foundation total projects response with cumulative monthly data and metadata
   */
  public async getFoundationTotalProjects(foundationSlug: string): Promise<FoundationTotalProjectsResponse> {
    const query = `
      SELECT
        MONTH_START,
        PROJECT_COUNT
      FROM ANALYTICS.PLATINUM_LFX_ONE.FOUNDATION_TOTAL_PROJECTS_MONTHLY
      WHERE FOUNDATION_SLUG = ?
      ORDER BY MONTH_START ASC
    `;

    const result = await this.snowflakeService.execute<FoundationTotalProjectsMonthlyRow>(query, [foundationSlug]);

    const monthlyData = result.rows.map((row) => row.PROJECT_COUNT);
    const monthlyLabels = result.rows.map((row) => {
      const date = new Date(row.MONTH_START);
      return date.toLocaleDateString('en-US', { month: 'short', year: 'numeric' });
    });

    const totalProjects = result.rows.length > 0 ? result.rows[result.rows.length - 1].PROJECT_COUNT : 0;

    return { totalProjects, monthlyData, monthlyLabels };
  }

  /**
   * Get total members count for a foundation from Snowflake.
   * Reads the dbt model ANALYTICS.PLATINUM_LFX_ONE.FOUNDATION_TOTAL_MEMBERS_MONTHLY
   * (built under LFXV2-2689), which emits point-in-time active-during-month member
   * counts per foundation; the 'tlf' umbrella row is emitted by the model itself,
   * so per-foundation and umbrella reads share one query path. Returns the trailing
   * 12 months for the chart and the latest month's count as the headline total.
   * @param foundationSlug - Foundation slug to filter by (e.g., 'tlf', 'ccc')
   * @returns Foundation total members response with monthly trend and headline count
   */
  public async getFoundationTotalMembers(foundationSlug: string): Promise<FoundationTotalMembersResponse> {
    // Densify to a 12-month spine so a missing month in the dbt model can't
    // make computePeriodChange compare non-adjacent periods; mirrors the
    // sibling getFoundationMaintainersMonthly read.
    const query = `
      WITH spine AS (
        SELECT DATEADD('month', -(ROW_NUMBER() OVER (ORDER BY SEQ4()) - 1), DATE_TRUNC('MONTH', CURRENT_DATE())) AS MONTH_START_DATE
        FROM TABLE(GENERATOR(ROWCOUNT => 12))
      )
      SELECT
        COALESCE(m.FOUNDATION_SLUG, ?) AS FOUNDATION_SLUG,
        s.MONTH_START_DATE,
        COALESCE(m.MONTHLY_TOTAL_MEMBERS, 0) AS MONTHLY_TOTAL_MEMBERS
      FROM spine s
      LEFT JOIN ANALYTICS.PLATINUM_LFX_ONE.FOUNDATION_TOTAL_MEMBERS_MONTHLY m
        ON m.MONTH_START_DATE = s.MONTH_START_DATE
        AND m.FOUNDATION_SLUG = ?
      ORDER BY s.MONTH_START_DATE ASC
    `;

    let result: SnowflakeQueryResult<FoundationTotalMembersMonthlyRow>;
    try {
      result = await this.snowflakeService.execute<FoundationTotalMembersMonthlyRow>(query, [foundationSlug, foundationSlug], {
        expectMissingObject: true,
      });
    } catch (error) {
      // Pre-dbt-deploy the monthly table is absent; degrade to the empty
      // response the drawer expects instead of 5xx per dashboard load.
      if (!SnowflakeService.isMissingObjectError(error)) throw error;
      logger.warning(undefined, 'get_foundation_total_members', 'Total members monthly table not deployed yet; returning empty response', {
        foundation_slug: foundationSlug,
      });
      return { totalMembers: 0, monthlyData: [], monthlyLabels: [] };
    }

    logger.debug(undefined, 'get_foundation_total_members', 'Fetched total members monthly', {
      foundation_slug: foundationSlug,
      row_count: result.rows.length,
    });

    // Drop future-materialized rows so a row dated past the current month can't
    // become the headline or skew the chart; mirrors the UTC handling in the
    // active-contributors sibling read.
    const now = new Date();
    const currentMonthOrdinal = now.getUTCFullYear() * 12 + now.getUTCMonth();
    const rows = result.rows.filter((row) => {
      const date = new Date(row.MONTH_START_DATE);
      return date.getUTCFullYear() * 12 + date.getUTCMonth() <= currentMonthOrdinal;
    });

    const monthlyData = rows.map((row) => row.MONTHLY_TOTAL_MEMBERS ?? 0);
    const monthlyLabels = rows.map((row) => {
      const date = new Date(row.MONTH_START_DATE);
      return date.toLocaleDateString('en-US', { month: 'short', timeZone: 'UTC' });
    });

    const totalMembers = rows.length > 0 ? (rows[rows.length - 1].MONTHLY_TOTAL_MEMBERS ?? 0) : 0;

    return {
      totalMembers,
      monthlyData,
      monthlyLabels,
    };
  }

  /**
   * Get monthly average active contributors for a foundation (last 12 months)
   * Aggregates FOUNDATION_UNIQUE_CONTRIBUTORS_DAILY by month
   * @param foundationSlug - Foundation slug to filter by
   * @returns Monthly contributor counts with short month labels
   */
  public async getFoundationActiveContributorsMonthly(foundationSlug: string): Promise<FoundationActiveContributorsMonthlyResponse> {
    logger.debug(undefined, 'get_foundation_active_contributors_monthly', 'Fetching monthly active contributors', { foundation_slug: foundationSlug });

    const query = `
      SELECT
        DATE_TRUNC('MONTH', ACTIVITY_DATE) AS MONTH_START,
        ROUND(AVG(DAILY_UNIQUE_CONTRIBUTORS)) AS MONTHLY_AVG_CONTRIBUTORS
      FROM ANALYTICS.PLATINUM_LFX_ONE.FOUNDATION_UNIQUE_CONTRIBUTORS_DAILY
      WHERE FOUNDATION_SLUG = ?
        AND ACTIVITY_DATE >= DATE_TRUNC('MONTH', DATEADD('month', -11, CURRENT_DATE()))
      GROUP BY DATE_TRUNC('MONTH', ACTIVITY_DATE)
      ORDER BY MONTH_START ASC
    `;

    const result = await this.snowflakeService.execute<FoundationActiveContributorsMonthlyRow>(query, [foundationSlug]);

    logger.debug(undefined, 'get_foundation_active_contributors_monthly', 'Fetched monthly active contributors', { row_count: result.rows.length });

    const monthlyData = result.rows.map((row) => row.MONTHLY_AVG_CONTRIBUTORS);
    const monthlyLabels = result.rows.map((row) => {
      const date = new Date(row.MONTH_START);
      return date.toLocaleDateString('en-US', { month: 'short' });
    });

    return { monthlyData, monthlyLabels };
  }

  /**
   * Get monthly DISTINCT active contributors for a foundation (last 12 months)
   * Queries FOUNDATION_ACTIVE_CONTRIBUTORS_MONTHLY (COUNT DISTINCT member_id per month)
   * @param foundationSlug - Foundation slug to filter by
   * @returns Monthly distinct contributor counts with short month labels
   */
  public async getFoundationActiveContributorsMonthlyDistinct(foundationSlug: string): Promise<FoundationActiveContributorsMonthlyDistinctResponse> {
    logger.debug(undefined, 'get_foundation_active_contributors_monthly_distinct', 'Fetching monthly distinct active contributors', {
      foundation_slug: foundationSlug,
    });

    const query = `
      SELECT
        MONTH_START_DATE,
        MONTHLY_ACTIVE_CONTRIBUTORS
      FROM ANALYTICS.PLATINUM_LFX_ONE.FOUNDATION_ACTIVE_CONTRIBUTORS_MONTHLY
      WHERE FOUNDATION_SLUG = ?
        AND MONTH_START_DATE >= DATE_TRUNC('MONTH', DATEADD('month', -11, CURRENT_DATE()))
      ORDER BY MONTH_START_DATE ASC
    `;

    let result: SnowflakeQueryResult<FoundationActiveContributorsMonthlyDistinctRow>;
    try {
      result = await this.snowflakeService.execute<FoundationActiveContributorsMonthlyDistinctRow>(query, [foundationSlug], {
        expectMissingObject: true,
      });
    } catch (error) {
      // Pre-dbt deploy the monthly table is absent; degrade to the empty
      // response the PR description promises instead of 5xx per dashboard load.
      if (!SnowflakeService.isMissingObjectError(error)) throw error;
      logger.warning(undefined, 'get_foundation_active_contributors_monthly_distinct', 'Monthly distinct table not deployed yet; returning empty response', {
        foundation_slug: foundationSlug,
      });
      return { monthlyData: [], monthlyLabels: [], latest: 0, momDeltaPercent: null, momDirection: 'flat' };
    }

    logger.debug(undefined, 'get_foundation_active_contributors_monthly_distinct', 'Fetched monthly distinct active contributors', {
      row_count: result.rows.length,
    });

    // Drop future-materialized rows so a row dated past the current month can't
    // become the displayed headline or skew the MoM pair; mirrors the date-only
    // UTC handling used elsewhere in this service.
    const now = new Date();
    const currentMonthOrdinal = now.getUTCFullYear() * 12 + now.getUTCMonth();
    const rows = result.rows.filter((row) => {
      const date = new Date(row.MONTH_START_DATE);
      return date.getUTCFullYear() * 12 + date.getUTCMonth() <= currentMonthOrdinal;
    });

    const monthlyData = rows.map((row) => row.MONTHLY_ACTIVE_CONTRIBUTORS);
    const monthlyLabels = rows.map((row) => {
      const date = new Date(row.MONTH_START_DATE);
      return date.toLocaleDateString('en-US', { month: 'short', timeZone: 'UTC' });
    });

    // MoM requires the two newest rows to be adjacent calendar months and the newest
    // to be current (or one stale); otherwise a missing month would mislabel the delta.
    let latest = 0;
    let momDeltaPercent: number | null = null;
    let momDirection: MoMDirection = 'flat';
    if (rows.length > 0) {
      const newest = rows[rows.length - 1];
      latest = newest.MONTHLY_ACTIVE_CONTRIBUTORS ?? 0;
      if (rows.length >= 2) {
        const prior = rows[rows.length - 2];
        const rowOrdinal = (value: string | Date): number => {
          const date = new Date(value);
          return date.getUTCFullYear() * 12 + date.getUTCMonth();
        };
        const newestOrdinal = rowOrdinal(newest.MONTH_START_DATE);
        const priorOrdinal = rowOrdinal(prior.MONTH_START_DATE);
        const validPair = newestOrdinal - priorOrdinal === 1 && newestOrdinal >= currentMonthOrdinal - 1 && newestOrdinal <= currentMonthOrdinal;
        const previous = prior.MONTHLY_ACTIVE_CONTRIBUTORS ?? 0;
        if (validPair && previous > 0) {
          momDeltaPercent = Number((((latest - previous) / previous) * 100).toFixed(1));
          if (momDeltaPercent > 0) {
            momDirection = 'up';
          } else if (momDeltaPercent < 0) {
            momDirection = 'down';
          }
        }
      }
    }

    return { monthlyData, monthlyLabels, latest, momDeltaPercent, momDirection };
  }

  /**
   * Get contributor distribution by percentile band for a foundation
   * Queries FOUNDATION_CONTRIBUTORS_DISTRIBUTION for last_12_months time range
   * @param foundationSlug - Foundation slug to filter by
   * @returns Distribution of contribution share across Top 10%, Next 40%, Bottom 50%
   */
  public async getFoundationContributorsDistribution(foundationSlug: string): Promise<FoundationContributorsDistributionResponse> {
    logger.debug(undefined, 'get_foundation_contributors_distribution', 'Fetching contributors distribution', { foundation_slug: foundationSlug });

    const query = `
      SELECT
        PERCENTILE_BAND,
        CONTRIBUTOR_COUNT,
        CONTRIBUTION_SHARE_PERCENTAGE
      FROM ANALYTICS.PLATINUM_LFX_ONE.FOUNDATION_CONTRIBUTORS_DISTRIBUTION
      WHERE FOUNDATION_SLUG = ?
        AND TIME_RANGE = 'last_12_months'
      ORDER BY
        CASE PERCENTILE_BAND
          WHEN 'Top 10%' THEN 1
          WHEN 'Next 40%' THEN 2
          WHEN 'Bottom 50%' THEN 3
          ELSE 4
        END
    `;

    const result = await this.snowflakeService.execute<FoundationContributorsDistributionRow>(query, [foundationSlug]);

    logger.debug(undefined, 'get_foundation_contributors_distribution', 'Fetched contributors distribution', { row_count: result.rows.length });

    const distribution = result.rows.map((row) => ({
      band: row.PERCENTILE_BAND,
      contributionSharePercentage: row.CONTRIBUTION_SHARE_PERCENTAGE,
      contributorCount: row.CONTRIBUTOR_COUNT,
    }));

    return { distribution };
  }

  /**
   * Get foundation software value and top projects from Snowflake
   * Queries FOUNDATION_TOP_PROJECTS_BY_SOFTWARE_VALUE table
   * @param foundationSlug - Foundation slug to filter by (e.g., 'tlf', 'cncf')
   * @returns Foundation software value response with total value and top projects
   */
  public async getFoundationSoftwareValue(foundationSlug: string): Promise<FoundationSoftwareValueResponse> {
    const query = `
      SELECT
        PROJECT_ID,
        PROJECT_NAME,
        PROJECT_SLUG,
        SOFTWARE_VALUE,
        VALUE_RANK
      FROM ANALYTICS.PLATINUM_LFX_ONE.FOUNDATION_SOFTWARE_VALUE_TOP_PROJECTS
      WHERE FOUNDATION_SLUG = ?
      ORDER BY VALUE_RANK ASC
    `;

    const result = await this.snowflakeService.execute<FoundationTopProjectBySoftwareValueRow>(query, [foundationSlug]);

    // Calculate total value (sum of all projects) and convert to millions
    const totalValue = result.rows.reduce((sum, row) => sum + row.SOFTWARE_VALUE, 0) / 1000000;

    // Get top 3 projects and convert values to millions
    const topProjects = result.rows.slice(0, 3).map((row) => ({
      name: row.PROJECT_NAME,
      value: row.SOFTWARE_VALUE / 1000000,
    }));

    return {
      totalValue,
      topProjects,
    };
  }

  /**
   * Get foundation value concentration data from Snowflake
   * Queries FOUNDATION_VALUE_CONCENTRATION table
   * @param foundationSlug - Foundation slug to filter by
   * @returns Value concentration response with total value and per-bucket breakdowns in millions
   */
  public async getFoundationValueConcentration(foundationSlug: string): Promise<FoundationValueConcentrationResponse> {
    logger.debug(undefined, 'get_foundation_value_concentration', 'Fetching foundation value concentration', { foundationSlug });

    const query = `
      SELECT
        FOUNDATION_ID,
        FOUNDATION_SLUG,
        TOTAL_VALUE,
        TOTAL_PROJECTS_COUNT,
        LAST_METRIC_DATE,
        TOP_1_VALUE,
        TOP_3_VALUE,
        TOP_5_VALUE,
        ALL_OTHER_VALUE,
        TOP_1_PROJECTS_COUNT,
        TOP_3_PROJECTS_COUNT,
        TOP_5_PROJECTS_COUNT,
        ALL_OTHER_PROJECTS_COUNT,
        TOP_1_PERCENTAGE,
        TOP_3_PERCENTAGE,
        TOP_5_PERCENTAGE,
        ALL_OTHER_PERCENTAGE
      FROM ANALYTICS.PLATINUM_LFX_ONE.FOUNDATION_VALUE_CONCENTRATION
      WHERE FOUNDATION_SLUG = ?
      ORDER BY LAST_METRIC_DATE DESC
      LIMIT 1
    `;

    const result = await this.snowflakeService.execute<FoundationValueConcentrationRow>(query, [foundationSlug]);

    if (result.rows.length === 0) {
      throw new ResourceNotFoundError('Foundation value concentration data', foundationSlug, {
        operation: 'get_foundation_value_concentration',
      });
    }

    const row = result.rows[0];
    const toMillions = (v: number): number => v / 1_000_000;

    return {
      totalValue: toMillions(row.TOTAL_VALUE),
      top1Value: toMillions(row.TOP_1_VALUE),
      top3Value: toMillions(row.TOP_3_VALUE),
      top5Value: toMillions(row.TOP_5_VALUE),
      allOtherValue: toMillions(row.ALL_OTHER_VALUE),
      totalProjectsCount: row.TOTAL_PROJECTS_COUNT,
      top1Percentage: row.TOP_1_PERCENTAGE,
      top3Percentage: row.TOP_3_PERCENTAGE,
      top5Percentage: row.TOP_5_PERCENTAGE,
      allOtherPercentage: row.ALL_OTHER_PERCENTAGE,
    };
  }

  /** Latest-day distinct-maintainer snapshot + full daily trend for a foundation (LFXV2-1625). */
  public async getFoundationMaintainers(foundationSlug: string): Promise<FoundationMaintainersResponse> {
    const query = `
      SELECT
        METRIC_DATE,
        ACTIVE_MAINTAINERS
      FROM ANALYTICS.PLATINUM_LFX_ONE.FOUNDATION_MAINTAINERS_DAILY
      WHERE FOUNDATION_SLUG = ?
      ORDER BY METRIC_DATE ASC
    `;

    const result = await this.snowflakeService.execute<FoundationMaintainersDailySnapshotRow>(query, [foundationSlug]);

    // Filter null-METRIC_DATE rows up-front so trendData/trendLabels stay index-aligned and the snapshot picks the latest *labeled* day.
    const trendRows = result.rows.filter((row) => row.METRIC_DATE);

    const latest = trendRows.length > 0 ? trendRows[trendRows.length - 1] : null;
    const currentMaintainers = latest?.ACTIVE_MAINTAINERS ?? 0;
    // Snowflake SDK returns DATE columns as a JS Date at UTC midnight; toISOString().split('T')[0] gives the calendar key (String().slice gave "Tue May 19" in PT).
    const asOfDate = latest ? new Date(latest.METRIC_DATE).toISOString().split('T')[0] : null;

    // Anchor trend labels to UTC so the chart's rightmost tick matches the asOfDate the card subtitle renders.
    const trendData = trendRows.map((row) => row.ACTIVE_MAINTAINERS ?? 0);
    const trendLabels = trendRows.map((row) => {
      const date = new Date(row.METRIC_DATE);
      return date.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' });
    });

    return {
      currentMaintainers,
      asOfDate,
      trendData,
      trendLabels,
    };
  }

  /**
   * Get monthly maintainer counts for a foundation (last 12 months, all repos aggregated)
   * Queries FOUNDATION_MAINTAINERS_REPOSITORY_MONTHLY table
   * @param foundationSlug - Foundation slug to filter by
   * @returns Monthly maintainer counts with short month labels
   */
  public async getFoundationMaintainersMonthly(foundationSlug: string): Promise<FoundationMaintainersMonthlyResponse> {
    logger.debug(undefined, 'get_foundation_maintainers_monthly', 'Fetching monthly maintainers', { foundation_slug: foundationSlug });

    const query = `
      WITH spine AS (
        SELECT DATEADD('month', -(ROW_NUMBER() OVER (ORDER BY SEQ4()) - 1), DATEADD('month', -1, DATE_TRUNC('MONTH', CURRENT_DATE()))) AS METRIC_MONTH
        FROM TABLE(GENERATOR(ROWCOUNT => 12))
      )
      SELECT
        s.METRIC_MONTH,
        COALESCE(m.ACTIVE_MAINTAINERS, 0) AS ACTIVE_MAINTAINERS
      FROM spine s
      LEFT JOIN ANALYTICS.PLATINUM_LFX_ONE.FOUNDATION_MAINTAINERS_REPOSITORY_MONTHLY m
        ON m.METRIC_MONTH = s.METRIC_MONTH
        AND m.FOUNDATION_SLUG = ?
        AND m.REPOSITORY_SCOPE = 'all_repos'
      ORDER BY s.METRIC_MONTH ASC
    `;

    const result = await this.snowflakeService.execute<FoundationMaintainersMonthlyRow>(query, [foundationSlug]);

    logger.debug(undefined, 'get_foundation_maintainers_monthly', 'Fetched monthly maintainers', { row_count: result.rows.length });

    const monthlyData = result.rows.map((row) => row.ACTIVE_MAINTAINERS);
    const monthlyLabels = result.rows.map((row) => {
      const date = new Date(row.METRIC_MONTH);
      return date.toLocaleDateString('en-US', { month: 'short' });
    });

    return { monthlyData, monthlyLabels };
  }

  /**
   * Get maintainer contribution distribution by percentile band for a foundation
   * Queries FOUNDATION_MAINTAINERS_DISTRIBUTION table (all_repos, last_12_months)
   * @param foundationSlug - Foundation slug to filter by
   * @returns Distribution of contribution share across Top 10%, Next 40%, Bottom 50%
   */
  public async getFoundationMaintainersDistribution(foundationSlug: string): Promise<FoundationMaintainersDistributionResponse> {
    logger.debug(undefined, 'get_foundation_maintainers_distribution', 'Fetching maintainers distribution', { foundation_slug: foundationSlug });

    const query = `
      SELECT
        PERCENTILE_BAND,
        MAINTAINER_COUNT,
        CONTRIBUTION_SHARE_PCT
      FROM ANALYTICS.PLATINUM_LFX_ONE.FOUNDATION_MAINTAINERS_DISTRIBUTION
      WHERE FOUNDATION_SLUG = ?
        AND REPOSITORY_SCOPE = 'all_repos'
        AND TIME_RANGE_NAME = 'last_12_months'
      ORDER BY CASE PERCENTILE_BAND WHEN 'Top 10%' THEN 1 WHEN 'Next 40%' THEN 2 WHEN 'Bottom 50%' THEN 3 ELSE 4 END
    `;

    const result = await this.snowflakeService.execute<FoundationMaintainersDistributionRow>(query, [foundationSlug]);

    logger.debug(undefined, 'get_foundation_maintainers_distribution', 'Fetched maintainers distribution', { row_count: result.rows.length });

    const distribution = result.rows.map((row) => ({
      band: row.PERCENTILE_BAND,
      contributionSharePct: row.CONTRIBUTION_SHARE_PCT,
      maintainerCount: row.MAINTAINER_COUNT,
    }));

    return { distribution };
  }

  /**
   * Get quarterly event counts for a foundation (last 8 quarters)
   * Queries FOUNDATION_HEALTH_EVENTS_QUARTERLY table
   * @param foundationSlug - Foundation slug to filter by
   * @returns Quarterly event counts with quarter labels
   */
  public async getFoundationEventsQuarterly(foundationSlug: string): Promise<FoundationEventsQuarterlyResponse> {
    logger.debug(undefined, 'get_foundation_events_quarterly', 'Fetching quarterly events', { foundation_slug: foundationSlug });

    const query = `
      WITH spine AS (
        SELECT DATEADD('quarter', -(ROW_NUMBER() OVER (ORDER BY SEQ4()) - 1), DATEADD('quarter', -1, DATE_TRUNC('QUARTER', CURRENT_DATE()))) AS QUARTER_START_DATE
        FROM TABLE(GENERATOR(ROWCOUNT => 8))
      )
      SELECT
        s.QUARTER_START_DATE,
        COALESCE(e.EVENT_COUNT, 0) AS EVENT_COUNT
      FROM spine s
      LEFT JOIN ANALYTICS.PLATINUM_LFX_ONE.FOUNDATION_HEALTH_EVENTS_QUARTERLY e
        ON e.QUARTER_START_DATE = s.QUARTER_START_DATE
        AND e.FOUNDATION_SLUG = ?
      ORDER BY s.QUARTER_START_DATE ASC
    `;

    const result = await this.snowflakeService.execute<FoundationEventsQuarterlyRow>(query, [foundationSlug]);

    logger.debug(undefined, 'get_foundation_events_quarterly', 'Fetched quarterly events', { row_count: result.rows.length });

    const quarterlyData = result.rows.map((row) => row.EVENT_COUNT);
    const quarterlyLabels = result.rows.map((row) => {
      const date = new Date(row.QUARTER_START_DATE);
      const quarter = Math.floor(date.getUTCMonth() / 3) + 1;
      const year = date.getUTCFullYear().toString().slice(-2);
      return `Q${quarter} '${year}`;
    });

    return { quarterlyData, quarterlyLabels };
  }

  /**
   * Get event distribution by attendance size bucket for a foundation (last 12 months)
   * Queries FOUNDATION_HEALTH_EVENTS_ATTENDANCE_DISTRIBUTION table
   * @param foundationSlug - Foundation slug to filter by
   * @returns Distribution of events across Large, Medium, Small attendance buckets
   */
  public async getFoundationEventsAttendanceDistribution(foundationSlug: string): Promise<FoundationEventsAttendanceDistributionResponse> {
    logger.debug(undefined, 'get_foundation_events_attendance_distribution', 'Fetching events attendance distribution', { foundation_slug: foundationSlug });

    const query = `
      SELECT
        ATTENDANCE_SIZE_BUCKET,
        EVENT_COUNT_LAST_12_MONTHS
      FROM ANALYTICS.PLATINUM_LFX_ONE.FOUNDATION_HEALTH_EVENTS_ATTENDANCE_DISTRIBUTION
      WHERE FOUNDATION_SLUG = ?
      ORDER BY CASE ATTENDANCE_SIZE_BUCKET
        WHEN 'Large'  THEN 1
        WHEN 'Medium' THEN 2
        WHEN 'Small'  THEN 3
        ELSE 4
      END
    `;

    const result = await this.snowflakeService.execute<FoundationEventsAttendanceDistributionRow>(query, [foundationSlug]);

    logger.debug(undefined, 'get_foundation_events_attendance_distribution', 'Fetched events attendance distribution', { row_count: result.rows.length });

    const distribution = result.rows.map((row) => ({
      bucket: row.ATTENDANCE_SIZE_BUCKET,
      eventCount: row.EVENT_COUNT_LAST_12_MONTHS,
    }));

    return { distribution };
  }

  /**
   * Get foundation health score distribution from Snowflake
   * Counts FOUNDATION_TOTAL_PROJECTS_DETAIL rows per v2 health category
   * Returns project count breakdown by health category
   * @param foundationSlug - Foundation slug to filter by (e.g., 'tlf', 'cncf')
   * @returns Foundation health score distribution with counts by category
   */
  public async getFoundationHealthScoreDistribution(foundationSlug: string): Promise<FoundationHealthScoreDistributionResponse> {
    // Counted from FOUNDATION_TOTAL_PROJECTS_DETAIL rather than FOUNDATION_HEALTH_SCORE_DISTRIBUTION:
    // that model LEFT JOINs its v2 buckets onto the v1 buckets by band rank, so its v2 category is
    // null wherever a v1 band has no v2 counterpart, its PROJECT_COUNT is the v1 count, and v2 bands
    // with no v1 counterpart are dropped entirely (GH-2771). Grouping the drawer's own rows keeps
    // this chart and the Project Health Scores table in agreement.
    const query = `
      SELECT
        FOUNDATION_SLUG,
        HEALTH_SCORE_CATEGORY_V2,
        COUNT(*) AS PROJECT_COUNT
      FROM ANALYTICS.PLATINUM_LFX_ONE.FOUNDATION_TOTAL_PROJECTS_DETAIL
      WHERE FOUNDATION_SLUG = ?
      GROUP BY FOUNDATION_SLUG, HEALTH_SCORE_CATEGORY_V2
    `;

    const result = await this.snowflakeService.execute<FoundationHealthScoreDistributionRow>(query, [foundationSlug]);

    const distribution: FoundationHealthScoreDistributionResponse = {
      excellent: 0,
      healthy: 0,
      fair: 0,
      concerning: 0,
      critical: 0,
      unscored: 0,
    };

    result.rows.forEach((row) => ProjectService.addToHealthScoreBand(distribution, row));

    return distribution;
  }

  /**
   * Get per-project detail rows for a foundation from Snowflake
   * Queries ANALYTICS.PLATINUM_LFX_ONE.FOUNDATION_TOTAL_PROJECTS_DETAIL for the drill-down table
   * @param foundationSlug - Foundation slug to filter by (e.g., 'cncf', 'tlf')
   */
  public async getFoundationProjectsDetail(foundationSlug: string): Promise<FoundationProjectsDetailResponse> {
    logger.debug(undefined, 'get_foundation_projects_detail', 'Fetching project detail rows', { foundationSlug });

    // HEALTH_SCORE_CATEGORY_V2 is folded directly into FOUNDATION_TOTAL_PROJECTS_DETAIL by dbt (a
    // slug-only LEFT JOIN to PROJECT_HEALTH_METRICS_LATEST, the shared per-project latest-score
    // selection). getFoundationHealthScoreDistribution groups these same rows, so the chart and
    // this table can never disagree. Absent categories are null; the drawer renders "Unscored".
    const query = `
      SELECT
        d.PROJECT_ID,
        d.PROJECT_NAME,
        d.PROJECT_SLUG,
        d.LIFECYCLE_STAGE,
        d.CONTRIBUTORS_90D_COUNT,
        d.COMMITS_90D_COUNT,
        d.MAINTAINERS_CURRENT_COUNT,
        d.STARS_YTD_COUNT,
        d.LAST_UPDATED_TS,
        d.HEALTH_SCORE_CATEGORY_V2,
        d.COVERED_CATEGORY_COUNT_V2
      FROM ANALYTICS.PLATINUM_LFX_ONE.FOUNDATION_TOTAL_PROJECTS_DETAIL d
      WHERE d.FOUNDATION_SLUG = ?
      ORDER BY d.PROJECT_NAME ASC
    `;

    try {
      const result = await this.snowflakeService.execute<FoundationProjectsDetailRow>(query, [foundationSlug]);

      const projects = result.rows.map((row) => ({
        id: row.PROJECT_SLUG,
        // Snowflake's raw PROJECT_ID column — exact upstream semantics vary by
        // foundation (may be Salesforce ID or project-service UID depending on
        // the ingest source). Consumers should resolve to a canonical
        // project-service UID via slug→uid lookup rather than assume this is
        // that UID. See ProjectTableRow.projectId JSDoc.
        projectId: row.PROJECT_ID,
        projectName: row.PROJECT_NAME,
        projectSlug: row.PROJECT_SLUG,
        // Guard against unknown stage strings slipping through the Snowflake
        // response; the interface promises LifecycleStage | null, not arbitrary strings.
        lifecycleStage:
          row.LIFECYCLE_STAGE && VALID_LIFECYCLE_STAGES.has(row.LIFECYCLE_STAGE as LifecycleStage) ? (row.LIFECYCLE_STAGE as LifecycleStage) : null,
        activeContributors: row.CONTRIBUTORS_90D_COUNT ?? 0,
        commitsLast90Days: row.COMMITS_90D_COUNT ?? 0,
        maintainers: row.MAINTAINERS_CURRENT_COUNT ?? 0,
        stars: row.STARS_YTD_COUNT ?? 0,
        lastUpdated: row.LAST_UPDATED_TS ? new Date(row.LAST_UPDATED_TS).toISOString().split('T')[0] : null,
        // Normalize the upstream capitalized category to our lowercase union; guard
        // against unexpected strings so the interface's promise (FoundationHealthScore | null) holds.
        healthScoreCategory: normalizeHealthScoreCategoryV2(row.HEALTH_SCORE_CATEGORY_V2),
        healthCoveredCategoryCount: row.COVERED_CATEGORY_COUNT_V2 ?? null,
      }));

      logger.debug(undefined, 'get_foundation_projects_detail', 'Fetched project detail rows', { count: projects.length });

      return { projects, totalCount: projects.length };
    } catch (error) {
      logger.warning(undefined, 'get_foundation_projects_detail', 'Failed to fetch project detail rows', {
        foundationSlug,
        err: error,
      });
      throw error;
    }
  }

  /**
   * Get per-project detail rows for a foundation AND every nested sub-foundation, grouped by
   * which foundation slug they were fetched under (GH-1607). FOUNDATION_TOTAL_PROJECTS_DETAIL's
   * `FOUNDATION_SLUG` column only rolls up direct-parent projects, not multi-level descendants
   * (e.g. NeoNephos's projects aren't attributed to Linux Foundation Europe), so this walks the
   * project-service hierarchy to discover nested sub-foundations and fans out the existing
   * per-slug Snowflake query across all of them.
   * @param req - Express request object, needed to walk the project-service descendant tree
   * @param foundationSlug - Top-level foundation slug to filter by (e.g., 'lfeurope')
   */
  public async getFoundationProjectsDetailGrouped(req: Request, foundationSlug: string): Promise<FoundationProjectsDetailGroupedResponse> {
    logger.debug(req, 'get_foundation_projects_detail_grouped', 'Fetching grouped project detail', { foundation_slug: foundationSlug });

    const rootProject = await this.getProjectBySlug(req, foundationSlug, false);

    // Start the recursive traversal and the root Snowflake query together — neither depends on
    // the other's result, so running them concurrently saves one Snowflake round trip.
    // The root query is not allowed to degrade gracefully like a sub-foundation branch can: a
    // failed root means no reliable root group to anchor the frontend's grouping fallback, so
    // Promise.all propagates a root-query rejection instead of returning an incomplete 200
    // (GH-1607 review).
    // Marked incomplete by any branch the traversal or detail fan-out drops, so callers can tell a partial list.
    const budget = { remaining: FOUNDATION_DESCENDANT_TRAVERSAL_MAX_NODES, incomplete: false };
    const [subFoundations, rootDetail] = await Promise.all([
      this.discoverSubFoundations(req, rootProject.uid, rootProject.slug, rootProject.name, 0, budget),
      this.getFoundationProjectsDetail(rootProject.slug),
    ]);

    // Bucket every discovered node's own Snowflake detail fetch by its `groupSlug` — a visible
    // node's own slug (it gets a rendered section) or its nearest visible ancestor's slug (a
    // hidden/pre-launch intermediary's projects fold into that ancestor's section instead of
    // vanishing or getting a section of their own). Every discovered node is fetched here, not
    // just visible ones, since a hidden intermediary can have public + Active leaf projects
    // directly beneath it that only its own slug's Snowflake query would surface (GH-1676 review,
    // second pass).
    //
    // Fan out through a bounded worker pool rather than firing all N queries at once: a wide
    // foundation can have up to FOUNDATION_DESCENDANT_TRAVERSAL_MAX_NODES of them, which can
    // overflow the shared Snowflake pool's waiting-client queue and cause otherwise healthy
    // queries to be rejected (GH-1607 review, same pattern as organization.service.ts's
    // getOrgLensAccountContext).
    const bucket = new Map<string, ProjectTableRow[]>();
    bucket.set(
      rootProject.slug,
      rootDetail.projects.map((project) => ({ ...project, groupFoundationSlug: rootProject.slug, groupFoundationName: rootProject.name }))
    );
    let cursor = 0;
    const worker = async (): Promise<void> => {
      while (cursor < subFoundations.length) {
        const index = cursor++;
        const { slug, groupSlug, groupName } = subFoundations[index];
        try {
          const detail = await this.getFoundationProjectsDetail(slug);
          const tagged = detail.projects.map((project) => ({ ...project, groupFoundationSlug: groupSlug, groupFoundationName: groupName }));
          bucket.set(groupSlug, [...(bucket.get(groupSlug) ?? []), ...tagged]);
        } catch (error) {
          budget.incomplete = true;
          logger.warning(req, 'get_foundation_projects_detail_grouped', 'Failed to fetch detail for a discovered foundation, omitting its own rows', {
            foundation_slug: slug,
            err: error,
          });
        }
      }
    };
    const poolSize = Math.min(FOUNDATION_PROJECT_DETAIL_FETCH_CONCURRENCY, subFoundations.length);
    await Promise.all(Array.from({ length: poolSize }, () => worker()));

    // A visible node is rendered as its own section only when it ends up with at least one
    // project to show — either from its own successful fetch, or merged in from a hidden
    // descendant. A visible node whose own fetch failed but has merged descendant projects must
    // still render (dropping it would silently lose those descendant projects entirely); a visible
    // node with neither falls back to being represented only as a leaf row in its ancestor's list,
    // same as before (GH-1676 review, second pass).
    const renderedChildSlugs = new Set<string>();
    for (const node of subFoundations) {
      if (node.visible && (bucket.get(node.slug)?.length ?? 0) > 0) {
        renderedChildSlugs.add(node.slug);
      }
    }

    // A slug that got its own rendered section must have its leaf-row representation stripped out
    // of whichever bucket's raw detail list also included it (the cube rolls up direct children) —
    // otherwise that sub-foundation shows up twice (GH-1607 review).
    const buildGroup = (slug: string, name: string, uid: string): FoundationProjectsDetailGroup => ({
      foundationSlug: slug,
      foundationName: name,
      foundationUid: uid,
      projects: (bucket.get(slug) ?? []).filter((project) => !renderedChildSlugs.has(project.projectSlug)),
    });

    const groups: FoundationProjectsDetailGroup[] = [buildGroup(rootProject.slug, rootProject.name, rootProject.uid)];
    for (const node of subFoundations) {
      if (node.visible && renderedChildSlugs.has(node.slug)) {
        groups.push(buildGroup(node.slug, node.name, node.uid));
      }
    }

    const totalCount = groups.reduce((sum, group) => sum + group.projects.length, 0);

    logger.debug(req, 'get_foundation_projects_detail_grouped', 'Fetched grouped project detail', {
      foundation_slug: foundationSlug,
      group_count: groups.length,
      total_count: totalCount,
      complete: !budget.incomplete,
    });

    return { groups, totalCount, complete: !budget.incomplete };
  }

  /**
   * Get lifecycle stage distribution for a foundation from Snowflake
   * Queries ANALYTICS.PLATINUM_LFX_ONE.FOUNDATION_TOTAL_PROJECTS_LIFECYCLE_DISTRIBUTION
   * @param foundationSlug - Foundation slug to filter by (e.g., 'cncf', 'tlf')
   */
  public async getFoundationProjectsLifecycleDistribution(foundationSlug: string): Promise<FoundationProjectsLifecycleDistributionResponse> {
    logger.debug(undefined, 'get_foundation_projects_lifecycle_distribution', 'Fetching lifecycle distribution', { foundationSlug });

    const query = `
      SELECT
        LIFECYCLE_STAGE,
        PROJECT_COUNT
      FROM ANALYTICS.PLATINUM_LFX_ONE.FOUNDATION_TOTAL_PROJECTS_LIFECYCLE_DISTRIBUTION
      WHERE FOUNDATION_SLUG = ?
      ORDER BY
        CASE LIFECYCLE_STAGE
          WHEN 'Sandbox' THEN 1
          WHEN 'Incubating' THEN 2
          WHEN 'Graduated' THEN 3
          ELSE 4
        END ASC
    `;

    try {
      const result = await this.snowflakeService.execute<FoundationProjectsLifecycleDistributionRow>(query, [foundationSlug]);

      logger.debug(undefined, 'get_foundation_projects_lifecycle_distribution', 'Fetched lifecycle distribution', { stage_count: result.rows.length });

      return {
        distribution: result.rows
          .filter((row): row is typeof row & { LIFECYCLE_STAGE: string } => row.LIFECYCLE_STAGE != null)
          .map((row) => ({ stage: row.LIFECYCLE_STAGE, count: row.PROJECT_COUNT })),
      };
    } catch (error) {
      logger.warning(undefined, 'get_foundation_projects_lifecycle_distribution', 'Failed to fetch lifecycle distribution', {
        foundationSlug,
        err: error,
      });
      throw error;
    }
  }

  /**
   * Get health metrics daily data from Snowflake
   * Queries PROJECT_HEALTH_METRICS_DAILY table with different aggregation based on entity type
   * @param slug - Foundation or project slug
   * @param entityType - Query scope: 'foundation' (aggregated by foundation) or 'project' (single project data)
   * @returns Daily health metrics data with current average health score
   */
  public async getHealthMetricsDaily(slug: string, entityType: 'foundation' | 'project'): Promise<HealthMetricsDailyResponse> {
    if (entityType === 'foundation') {
      // Foundation level: Aggregate health scores by date across all projects in the foundation
      const query = `
        SELECT
          FOUNDATION_SLUG,
          METRIC_DATE,
          AVG(HEALTH_SCORE_V2) AS AVG_HEALTH_SCORE
        FROM ANALYTICS.PLATINUM_LFX_ONE.PROJECT_HEALTH_METRICS_DAILY
        WHERE FOUNDATION_SLUG = ?
        GROUP BY FOUNDATION_SLUG, METRIC_DATE
        ORDER BY METRIC_DATE DESC
      `;

      const result = await this.snowflakeService.execute<HealthMetricsAggregatedRow>(query, [slug]);

      // Get current average health score from most recent date
      const currentAvgHealthScore = result.rows.length > 0 ? Math.round(result.rows[0].AVG_HEALTH_SCORE) : 0;

      return {
        data: result.rows,
        currentAvgHealthScore,
        totalDays: result.rows.length,
      };
    }

    // Project level: Return direct health score for the specific project
    const query = `
        SELECT
          PROJECT_ID,
          PROJECT_NAME,
          PROJECT_SLUG,
          FOUNDATION_ID,
          FOUNDATION_SLUG,
          METRIC_DATE,
          HEALTH_SCORE_V2,
          HEALTH_SCORE_CATEGORY_V2,
          SOFTWARE_VALUE,
          CM_STATUS,
          PARENT_ID,
          PARENT_SLUG,
          GRANDPARENT_ID,
          GRANDPARENTS_SLUG
        FROM ANALYTICS.PLATINUM_LFX_ONE.PROJECT_HEALTH_METRICS_DAILY
        WHERE PROJECT_SLUG = ?
        ORDER BY METRIC_DATE DESC
      `;

    const result = await this.snowflakeService.execute<ProjectHealthMetricsDailyRow>(query, [slug]);

    // Get current health score from most recent date
    const currentAvgHealthScore = result.rows.length > 0 ? Math.round(result.rows[0].HEALTH_SCORE_V2) : 0;

    return {
      data: result.rows,
      currentAvgHealthScore,
      totalDays: result.rows.length,
    };
  }

  /**
   * Get unique contributors daily data from Snowflake
   * Queries FOUNDATION_UNIQUE_CONTRIBUTORS_DAILY or PROJECT_UNIQUE_CONTRIBUTORS_DAILY table
   * @param slug - Foundation or project slug
   * @param entityType - Query scope: 'foundation' (foundation-level data) or 'project' (single project data)
   * @returns Daily unique contributors data with average contributors
   */
  public async getUniqueContributorsDaily(slug: string, entityType: 'foundation' | 'project'): Promise<UniqueContributorsDailyResponse> {
    // Query switching based on entity type
    const query =
      entityType === 'foundation'
        ? `
      SELECT
        FOUNDATION_ID,
        FOUNDATION_NAME,
        FOUNDATION_SLUG,
        ACTIVITY_DATE,
        DAILY_UNIQUE_CONTRIBUTORS,
        AVG_CONTRIBUTORS_LAST_12_MONTHS,
        TOTAL_DAYS_LAST_12_MONTHS
      FROM ANALYTICS.PLATINUM_LFX_ONE.FOUNDATION_UNIQUE_CONTRIBUTORS_DAILY
      WHERE FOUNDATION_SLUG = ?
      ORDER BY ACTIVITY_DATE DESC
    `
        : `
      SELECT
        PROJECT_ID,
        PROJECT_NAME,
        PROJECT_SLUG,
        ACTIVITY_DATE,
        DAILY_UNIQUE_CONTRIBUTORS,
        AVG_CONTRIBUTORS_LAST_12_MONTHS,
        TOTAL_DAYS_LAST_12_MONTHS
      FROM ANALYTICS.PLATINUM_LFX_ONE.PROJECT_UNIQUE_CONTRIBUTORS_DAILY
      WHERE PROJECT_SLUG = ?
      ORDER BY ACTIVITY_DATE DESC
    `;

    const result =
      entityType === 'foundation'
        ? await this.snowflakeService.execute<FoundationUniqueContributorsDailyRow>(query, [slug])
        : await this.snowflakeService.execute<ProjectUniqueContributorsDailyRow>(query, [slug]);

    // Get average contributors from first row (same across all rows from SQL calculation)
    const avgContributors = result.rows.length > 0 ? Math.round(result.rows[0].AVG_CONTRIBUTORS_LAST_12_MONTHS) : 0;

    return {
      data: result.rows,
      avgContributors,
      totalDays: result.rows.length,
    };
  }

  /**
   * Get health events monthly data from Snowflake
   * Queries FOUNDATION_HEALTH_EVENTS_MONTHLY or PROJECT_HEALTH_EVENTS_MONTHLY table
   * @param slug - Foundation or project slug
   * @param entityType - Query scope: 'foundation' (foundation-level data) or 'project' (single project data)
   * @returns Monthly events data with total events count
   */
  public async getHealthEventsMonthly(slug: string, entityType: 'foundation' | 'project'): Promise<HealthEventsMonthlyResponse> {
    // Query switching based on entity type
    const query =
      entityType === 'foundation'
        ? `
      SELECT
        FOUNDATION_ID,
        FOUNDATION_NAME,
        FOUNDATION_SLUG,
        MONTH_START_DATE,
        EVENT_COUNT,
        TOTAL_EVENTS
      FROM ANALYTICS.PLATINUM_LFX_ONE.FOUNDATION_HEALTH_EVENTS_MONTHLY
      WHERE FOUNDATION_SLUG = ?
      ORDER BY MONTH_START_DATE DESC
    `
        : `
      SELECT
        PROJECT_ID,
        PROJECT_NAME,
        PROJECT_SLUG,
        MONTH_START_DATE,
        EVENT_COUNT,
        TOTAL_EVENTS
      FROM ANALYTICS.PLATINUM_LFX_ONE.PROJECT_HEALTH_EVENTS_MONTHLY
      WHERE PROJECT_SLUG = ?
      ORDER BY MONTH_START_DATE DESC
    `;

    const result =
      entityType === 'foundation'
        ? await this.snowflakeService.execute<FoundationHealthEventsMonthlyRow>(query, [slug])
        : await this.snowflakeService.execute<ProjectHealthEventsMonthlyRow>(query, [slug]);

    // Get total events from first row (same across all rows from SQL calculation)
    const totalEvents = result.rows.length > 0 ? result.rows[0].TOTAL_EVENTS : 0;

    return {
      data: result.rows,
      totalEvents,
      totalMonths: result.rows.length,
    };
  }

  /**
   * Get code commits daily data from Snowflake
   * Queries FOUNDATION_CODE_COMMITS or PROJECT_CODE_COMMITS table
   * @param slug - Foundation or project slug
   * @param entityType - Query scope: 'foundation' (foundation-level data) or 'project' (single project data)
   * @returns Daily code commit data for trend visualization
   */
  public async getCodeCommitsDaily(slug: string, entityType: 'foundation' | 'project'): Promise<CodeCommitsDailyResponse> {
    // Query switching based on entity type
    const query =
      entityType === 'foundation'
        ? `
      SELECT
        ACTIVITY_DATE,
        DAILY_COMMIT_COUNT,
        TOTAL_COMMITS
      FROM ANALYTICS.PLATINUM_LFX_ONE.FOUNDATION_CODE_COMMITS
      WHERE FOUNDATION_SLUG = ?
      ORDER BY ACTIVITY_DATE ASC
    `
        : `
      SELECT
        ACTIVITY_DATE,
        DAILY_COMMIT_COUNT,
        TOTAL_COMMITS
      FROM ANALYTICS.PLATINUM_LFX_ONE.PROJECT_CODE_COMMITS
      WHERE PROJECT_SLUG = ?
      ORDER BY ACTIVITY_DATE ASC
    `;

    const result =
      entityType === 'foundation'
        ? await this.snowflakeService.execute<FoundationCodeCommitsDailyRow>(query, [slug])
        : await this.snowflakeService.execute<ProjectCodeCommitsDailyRow>(query, [slug]);

    // Get total commits from first row (same across all rows from SQL window function)
    const totalCommits = result.rows.length > 0 ? result.rows[0].TOTAL_COMMITS : 0;

    return {
      data: result.rows.map((row) => ({
        ACTIVITY_DATE: row.ACTIVITY_DATE,
        DAILY_COMMIT_COUNT: row.DAILY_COMMIT_COUNT,
      })),
      totalCommits,
      totalDays: result.rows.length,
    };
  }

  // Marketing Analytics Queries (ANALYTICS.PLATINUM_LFX_ONE.* schema)
  // All marketing and dashboard views now use the unified ANALYTICS.PLATINUM_LFX_ONE.* schema.

  /**
   * Get web activities summary grouped by domain category
   * Queries ANALYTICS.PLATINUM_LFX_ONE.WEB_ACTIVITIES_SUMMARY and ANALYTICS.PLATINUM_LFX_ONE.WEB_ACTIVITIES_BY_PROJECT
   * @param foundationSlug - Foundation slug used to filter by FOUNDATION_SLUG (aggregates all projects under the foundation)
   * @param classification - Optional LF_SUB_DOMAIN_CLASSIFICATION filter (e.g. 'Events', 'Corporate')
   */
  public async getWebActivitiesSummary(foundationSlug: string, classification?: string, period?: ResolvedPeriodRange): Promise<WebActivitiesSummaryResponse> {
    logger.debug(undefined, 'get_web_activities_summary', 'Fetching web activities summary from Snowflake', {
      foundation_slug: foundationSlug,
      classification,
      period: period?.label,
    });

    try {
      const isUmbrella = foundationSlug === 'tlf';
      const foundationFilter = isUmbrella ? '' : 'AND FOUNDATION_SLUG = ?';
      const foundationParams = isUmbrella ? [] : [foundationSlug];
      const classificationFilter = classification ? 'AND LF_SUB_DOMAIN_CLASSIFICATION = ?' : '';
      const classificationParams = classification ? [classification] : [];
      const resolved = period ?? this.defaultPeriodRange();

      // Query 1: Total sessions & page views per domain classification
      // Uses pre-computed _LAST_30_DAYS columns — cannot be month-filtered
      const summaryQuery = `
        SELECT
          LF_SUB_DOMAIN_CLASSIFICATION,
          SUM(TOTAL_SESSIONS_LAST_30_DAYS) AS TOTAL_SESSIONS,
          SUM(TOTAL_PAGE_VIEWS_LAST_30_DAYS) AS TOTAL_PAGE_VIEWS
        FROM ANALYTICS.PLATINUM_LFX_ONE.WEB_ACTIVITIES_SUMMARY
        WHERE 1=1
          ${foundationFilter}
          ${classificationFilter}
        GROUP BY LF_SUB_DOMAIN_CLASSIFICATION
        ORDER BY TOTAL_SESSIONS DESC
      `;

      // Query 2: Weekly sessions for trend chart (period range)
      // WEB_ACTIVITIES_BY_PROJECT does not have LF_SUB_DOMAIN_CLASSIFICATION,
      // so the trend chart always shows all-program totals.
      const dailyQuery = `
        SELECT
          DATE_TRUNC('WEEK', ACTIVITY_DATE) AS ACTIVITY_DATE,
          SUM(DAILY_SESSIONS) AS DAILY_SESSIONS
        FROM ANALYTICS.PLATINUM_LFX_ONE.WEB_ACTIVITIES_BY_PROJECT
        WHERE ACTIVITY_DATE >= TO_DATE(?)
          AND ACTIVITY_DATE < TO_DATE(?)
          ${foundationFilter}
        GROUP BY DATE_TRUNC('WEEK', ACTIVITY_DATE)
        ORDER BY ACTIVITY_DATE ASC
      `;

      // Query 3: Per-domain detail within each classification group
      const domainDetailQuery = `
        SELECT
          LF_SUB_DOMAIN_CLASSIFICATION,
          FIRST_PAGE_URL_HOST,
          TOTAL_SESSIONS_LAST_30_DAYS AS SESSIONS,
          TOTAL_PAGE_VIEWS_LAST_30_DAYS AS PAGE_VIEWS,
          TOTAL_NEW_USERS_LAST_30_DAYS AS NEW_USERS,
          TOTAL_RETURNING_USERS_LAST_30_DAYS AS RETURNING_USERS
        FROM ANALYTICS.PLATINUM_LFX_ONE.WEB_ACTIVITIES_BY_DOMAIN
        WHERE 1=1
          ${foundationFilter}
          ${classificationFilter}
        ORDER BY LF_SUB_DOMAIN_CLASSIFICATION, SESSIONS DESC
      `;

      const [summaryResult, dailyResult, domainDetailResult] = await Promise.all([
        this.snowflakeService.execute<{ LF_SUB_DOMAIN_CLASSIFICATION: string; TOTAL_SESSIONS: number; TOTAL_PAGE_VIEWS: number }>(summaryQuery, [
          ...foundationParams,
          ...classificationParams,
        ]),
        this.snowflakeService.execute<{ ACTIVITY_DATE: string; DAILY_SESSIONS: number }>(dailyQuery, [
          resolved.startDate,
          resolved.endDate,
          ...foundationParams,
        ]),
        this.snowflakeService.execute<{
          LF_SUB_DOMAIN_CLASSIFICATION: string;
          FIRST_PAGE_URL_HOST: string;
          SESSIONS: number;
          PAGE_VIEWS: number;
          NEW_USERS: number;
          RETURNING_USERS: number;
        }>(domainDetailQuery, [...foundationParams, ...classificationParams]),
      ]);

      const domainsByGroup = new Map<string, WebActivityDomainDetail[]>();
      for (const row of domainDetailResult.rows) {
        const group = row.LF_SUB_DOMAIN_CLASSIFICATION || 'Other';
        const details = domainsByGroup.get(group) ?? [];
        details.push({
          host: row.FIRST_PAGE_URL_HOST,
          sessions: row.SESSIONS ?? 0,
          pageViews: row.PAGE_VIEWS ?? 0,
          newUsers: row.NEW_USERS ?? 0,
          returningUsers: row.RETURNING_USERS ?? 0,
        });
        domainsByGroup.set(group, details);
      }

      const domainGroups = summaryResult.rows.map((row) => ({
        domainGroup: row.LF_SUB_DOMAIN_CLASSIFICATION || 'Other',
        totalSessions: row.TOTAL_SESSIONS ?? 0,
        totalPageViews: row.TOTAL_PAGE_VIEWS ?? 0,
        domains: domainsByGroup.get(row.LF_SUB_DOMAIN_CLASSIFICATION || 'Other') ?? [],
      }));

      const totalSessions = domainGroups.reduce((sum, g) => sum + g.totalSessions, 0);
      const totalPageViews = domainGroups.reduce((sum, g) => sum + g.totalPageViews, 0);

      // Zero-fill weekly buckets across the requested range: the query only
      // groups weeks that HAVE rows, so a silent week would otherwise vanish
      // and downstream trend math (e.g. the drawer's midpoint split) would
      // compare observed weeks instead of the window's calendar halves. The
      // walk is anchored to the first returned bucket's weekday so keys match
      // Snowflake's DATE_TRUNC('WEEK') alignment; an empty result stays empty
      // to preserve the no-data signal.
      const dailyData: number[] = [];
      const dailyLabels: string[] = [];
      const firstBucketIso = dailyResult.rows.length > 0 ? ProjectService.toIsoDate(dailyResult.rows[0].ACTIVITY_DATE) : null;
      if (firstBucketIso) {
        const weekRowsByStart = new Map(
          dailyResult.rows.map((row) => [(ProjectService.toIsoDate(row.ACTIVITY_DATE) ?? '').slice(0, 10), row.DAILY_SESSIONS ?? 0])
        );
        const firstBucket = new Date(`${firstBucketIso.slice(0, 10)}T00:00:00Z`);
        const weekCursor = new Date(`${resolved.startDate}T00:00:00Z`);
        weekCursor.setUTCDate(weekCursor.getUTCDate() - ((weekCursor.getUTCDay() - firstBucket.getUTCDay() + 7) % 7));
        const weekFillEnd = new Date(`${resolved.endDate}T00:00:00Z`);
        while (weekCursor < weekFillEnd) {
          const key = weekCursor.toISOString().slice(0, 10);
          dailyData.push(weekRowsByStart.get(key) ?? 0);
          dailyLabels.push(weekCursor.toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' }));
          weekCursor.setUTCDate(weekCursor.getUTCDate() + 7);
        }
      } else if (dailyResult.rows.length > 0) {
        // Unparseable bucket dates — fall back to direct row mapping rather
        // than walking NaN-anchored week cursors and breaking the response.
        for (const row of dailyResult.rows) {
          dailyData.push(row.DAILY_SESSIONS ?? 0);
          dailyLabels.push(new Date(row.ACTIVITY_DATE).toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' }));
        }
      }

      return { totalSessions, totalPageViews, domainGroups, dailyData, dailyLabels };
    } catch (error) {
      logger.warning(undefined, 'get_web_activities_summary', 'Failed to fetch web activities summary from Snowflake', {
        foundation_slug: foundationSlug,
        error: error instanceof Error ? error.message : 'Unknown error',
      });
      // Rethrow rather than returning a zero-filled body: a 200 carrying zeros is
      // indistinguishable from a genuine measurement, and the ED card's undefined guard
      // only fires on an HTTP error. Matches getEventGrowth/getBrandReach/getBrandHealth.
      // A genuine no-data result (rows.length === 0) still returns its zero shape above.
      throw error;
    }
  }

  /**
   * Get email click-through rate data from Snowflake
   * Queries ANALYTICS.PLATINUM_LFX_ONE.EMAIL_CTR_SUMMARY and ANALYTICS.PLATINUM_LFX_ONE.EMAIL_CTR_BY_MONTH
   * @param foundationSlug - Foundation slug used to filter by FOUNDATION_SLUG
   * @param classification - Optional LF_SUB_DOMAIN_CLASSIFICATION filter (e.g. 'Events', 'Corporate')
   * @returns Email CTR response with monthly trend and change percentage
   */
  public async getEmailCtr(foundationSlug: string, classification?: string, period?: ResolvedPeriodRange): Promise<EmailCtrResponse> {
    logger.debug(undefined, 'get_email_ctr', 'Fetching email CTR from Snowflake Platinum tables', {
      foundation_slug: foundationSlug,
      classification,
      period: period?.label,
    });

    try {
      const isUmbrella = foundationSlug === 'tlf';
      const foundationFilter = isUmbrella ? '' : 'AND FOUNDATION_SLUG = ?';
      const foundationParams = isUmbrella ? [] : [foundationSlug];
      const classificationFilter = classification ? 'AND LF_SUB_DOMAIN_CLASSIFICATION = ?' : '';
      const classificationParams = classification ? [classification] : [];
      const resolved = period ?? this.defaultPeriodRange();

      // Query 1: KPI card — current CTR fallback from email_ctr_summary
      // Uses pre-computed CTR_LAST_COMPLETED_MONTH — cannot be month-filtered
      const summaryQuery = `
        SELECT
          PROJECT_NAME,
          CTR_LAST_COMPLETED_MONTH
        FROM ANALYTICS.PLATINUM_LFX_ONE.EMAIL_CTR_SUMMARY
        WHERE 1=1
          ${foundationFilter}
          ${classificationFilter}
      `;

      // Query 2: Monthly CTR trend (bar chart, period range) from email_ctr_by_month
      // Aggregate across LF_SUB_DOMAIN_CLASSIFICATION rows (Corporate, Projects, Training, Events)
      // so we get one row per month with totals, not 4 rows per month.
      const monthlyQuery = `
        SELECT
          PUBLISHED_MONTH,
          PUBLISHED_MONTH_DATE,
          SUM(TOTAL_SENDS) AS TOTAL_SENDS,
          SUM(TOTAL_OPENS) AS TOTAL_OPENS
        FROM ANALYTICS.PLATINUM_LFX_ONE.EMAIL_CTR_BY_MONTH
        WHERE PUBLISHED_MONTH_DATE >= TO_DATE(?)
          AND PUBLISHED_MONTH_DATE < TO_DATE(?)
          ${foundationFilter}
          ${classificationFilter}
        GROUP BY PUBLISHED_MONTH, PUBLISHED_MONTH_DATE
        ORDER BY PUBLISHED_MONTH_DATE ASC
      `;

      // Query 3: CTR by campaign/project (horizontal bar) from email_ctr_summary — all projects
      // Uses pre-computed CTR_LAST_6_MONTHS — cannot be month-filtered
      const campaignQuery = `
        SELECT
          PROJECT_NAME,
          LF_SUB_DOMAIN_CLASSIFICATION,
          CTR_LAST_6_MONTHS AS AVG_CTR
        FROM ANALYTICS.PLATINUM_LFX_ONE.EMAIL_CTR_SUMMARY
        WHERE 1=1
          ${foundationFilter}
          ${classificationFilter}
        ORDER BY CTR_LAST_6_MONTHS DESC
      `;

      // Query 4: Per-send performance from email_campaign_performance (period range)
      // Note: EMAIL_CAMPAIGN_PERFORMANCE does not have LF_SUB_DOMAIN_CLASSIFICATION — no classification filter here.
      // Grouped by PUBLISHED_DATE (the day-level send date) so the table lists each send separately
      // rather than collapsing a campaign name across months into a single undated row. The source
      // model's grain is one row per email per month, so this is a send-level view only insofar as an
      // email is published once per month — it is not one row per recipient delivery.
      // Filtered on PUBLISHED_DATE rather than PUBLISHED_MONTH_DATE so a mid-month range boundary
      // includes only the sends that actually fall inside it, instead of every send in that month.
      // See EmailCtrResponse.breakdownUnavailable — set when the optional query below fails.
      let breakdownUnavailable = false;
      const campaignPerfQuery = `
        SELECT
          MARKETING_EMAIL_NAME,
          EMAIL_TYPE,
          PUBLISHED_DATE,
          SUM(SENDS) AS TOTAL_SENDS,
          SUM(OPENS) AS TOTAL_OPENS,
          SUM(CLICKS) AS TOTAL_CLICKS,
          ROUND(SUM(OPENS) * 100.0 / NULLIF(SUM(SENDS), 0), 1) AS OPEN_RATE,
          ROUND(SUM(CLICKS) * 100.0 / NULLIF(SUM(SENDS), 0), 1) AS CTR
        FROM ANALYTICS.PLATINUM_LFX_ONE.EMAIL_CAMPAIGN_PERFORMANCE
        WHERE PUBLISHED_DATE >= TO_DATE(?)
          AND PUBLISHED_DATE < TO_DATE(?)
          ${foundationFilter}
        GROUP BY MARKETING_EMAIL_NAME, EMAIL_TYPE, PUBLISHED_DATE
        ORDER BY PUBLISHED_DATE DESC, TOTAL_SENDS DESC
      `;

      const [summaryResult, monthlyResult, campaignResult, campaignPerfResult] = await Promise.all([
        this.snowflakeService.execute<{ PROJECT_NAME: string; CTR_LAST_COMPLETED_MONTH: number }>(summaryQuery, [...foundationParams, ...classificationParams]),
        this.snowflakeService.execute<{ PUBLISHED_MONTH: string; PUBLISHED_MONTH_DATE: string; TOTAL_SENDS: number; TOTAL_OPENS: number }>(monthlyQuery, [
          this.trendStartDate(resolved),
          resolved.endDate,
          ...foundationParams,
          ...classificationParams,
        ]),
        this.snowflakeService.execute<{ PROJECT_NAME: string; LF_SUB_DOMAIN_CLASSIFICATION: string; AVG_CTR: number }>(campaignQuery, [
          ...foundationParams,
          ...classificationParams,
        ]),
        this.snowflakeService
          .execute<{
            MARKETING_EMAIL_NAME: string;
            EMAIL_TYPE: string;
            PUBLISHED_DATE: string;
            TOTAL_SENDS: number;
            TOTAL_OPENS: number;
            TOTAL_CLICKS: number;
            OPEN_RATE: number;
            CTR: number;
          }>(campaignPerfQuery, [resolved.startDate, resolved.endDate, ...foundationParams])
          .catch((error) => {
            // Non-fatal by design — the primary CTR read is independent, so rethrowing here would
            // trade a partial outage for a total one and blank a measurement that did succeed.
            // But the empty array below is NOT a measurement: the drawer's Sends/Opens/Open Rate/
            // CTR tiles reduce() over it, so an unflagged failure renders as a confident 0. The
            // flag is what keeps a failed read distinguishable from a genuinely campaign-less
            // period — the same contract the rethrowing methods above enforce with an HTTP error.
            breakdownUnavailable = true;
            logger.warning(undefined, 'get_email_ctr', 'Optional campaign breakdown query failed, degrading gracefully', {
              foundation_slug: foundationSlug,
              err: error,
            });
            return {
              rows: [] as {
                MARKETING_EMAIL_NAME: string;
                EMAIL_TYPE: string;
                PUBLISHED_DATE: string;
                TOTAL_SENDS: number;
                TOTAL_OPENS: number;
                TOTAL_CLICKS: number;
                OPEN_RATE: number;
                CTR: number;
              }[],
            };
          }),
      ]);

      if (summaryResult.rows.length === 0 && monthlyResult.rows.length === 0) {
        return {
          currentCtr: 0,
          changePercentage: 0,
          momChangePercentage: null,
          trend: 'up',
          monthlyData: [],
          monthlyLabels: [],
          campaignGroups: [],
          monthlySends: [],
          monthlyOpens: [],
          // Carried on this path too: the breakdown query runs before this branch, so it can
          // have failed even when the primary reads came back genuinely empty. Omitting it here
          // would report "no campaigns" for a period whose breakdown was never actually read.
          breakdownUnavailable,
        };
      }

      // Note: Snowflake values are already percentages (e.g., 2.32 = 2.32%), no conversion needed
      const summaryRow = summaryResult.rows[0];

      // Zero-fill the monthly rows across the query window (trendStartDate →
      // endDate): EMAIL_CTR_BY_MONTH emits only months that had sends, so gaps
      // would let every downstream series (CTR, sends, opens) and any MoM
      // comparison span non-consecutive months. A month with no sends genuinely
      // had 0 sends and 0 opens.
      const emailMonthKey = (d: Date): string => `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
      const emailRowsByMonth = new Map(monthlyResult.rows.map((row) => [(ProjectService.toIsoDate(row.PUBLISHED_MONTH_DATE) ?? '').slice(0, 7), row]));
      const monthlyRows: typeof monthlyResult.rows = [];
      const emailCursor = new Date(`${this.trendStartDate(resolved)}T00:00:00Z`);
      const emailFillEnd = new Date(`${resolved.endDate}T00:00:00Z`);
      while (emailCursor < emailFillEnd) {
        const key = emailMonthKey(emailCursor);
        monthlyRows.push(emailRowsByMonth.get(key) ?? { PUBLISHED_MONTH: key, PUBLISHED_MONTH_DATE: `${key}-01`, TOTAL_SENDS: 0, TOTAL_OPENS: 0 });
        emailCursor.setUTCMonth(emailCursor.getUTCMonth() + 1);
      }

      // Compute unrounded CTR from raw sends/opens for MoM precision
      const rawMonthlyCtrs = monthlyRows.map((row) => {
        const sends = row.TOTAL_SENDS ?? 0;
        const opens = row.TOTAL_OPENS ?? 0;
        return sends > 0 ? (opens * 100) / sends : 0;
      });
      const monthlyData = rawMonthlyCtrs.map((v) => Math.round(v * 10) / 10);

      const summaryCtr = summaryRow ? Math.round((summaryRow.CTR_LAST_COMPLETED_MONTH ?? 0) * 10) / 10 : 0;
      const periodRows = monthlyRows.filter((row) => (ProjectService.toIsoDate(row.PUBLISHED_MONTH_DATE) ?? '') >= resolved.startDate);
      const periodSends = periodRows.reduce((sum, row) => sum + (row.TOTAL_SENDS ?? 0), 0);
      const periodOpens = periodRows.reduce((sum, row) => sum + (row.TOTAL_OPENS ?? 0), 0);
      const periodCtr = periodSends > 0 ? Math.round(((periodOpens * 100) / periodSends) * 10) / 10 : 0;
      // Fall back to summaryCtr when the period had no sends — zero-filling
      // makes periodRows always non-empty, so row count no longer signals
      // whether the monthly view actually had data.
      const currentCtr = periodSends > 0 ? periodCtr : summaryCtr;

      let changePercentage = 0;
      if (monthlyData.length >= 2 && currentCtr > 0) {
        const avg = monthlyData.reduce((sum, v) => sum + v, 0) / monthlyData.length;
        if (avg > 0) {
          changePercentage = Math.round(((currentCtr - avg) / avg) * 1000) / 10;
        }
      }

      let momChangePercentage: number | null = null;
      if (rawMonthlyCtrs.length >= 2) {
        // Only claim MoM when the last two rows are ADJACENT calendar months —
        // the series has no rows for months without sends, so the tail can
        // otherwise span a gap and compare non-consecutive months.
        const monthOrdinal = (iso: string | null): number | null => {
          if (!iso) return null;
          const [year, month] = iso.split('-').map(Number);
          return year * 12 + month;
        };
        const lastOrd = monthOrdinal(ProjectService.toIsoDate(monthlyRows[monthlyRows.length - 1].PUBLISHED_MONTH_DATE));
        const priorOrd = monthOrdinal(ProjectService.toIsoDate(monthlyRows[monthlyRows.length - 2].PUBLISHED_MONTH_DATE));
        const adjacent = lastOrd !== null && priorOrd !== null && lastOrd - priorOrd === 1;
        // Both months must have SENDS: with zero-filled rows, a trailing
        // no-send month has CTR 0 by construction — CTR is undefined without
        // sends, and reporting it as a "-100% MoM" drop would be noise.
        const lastHasSends = (monthlyRows[monthlyRows.length - 1].TOTAL_SENDS ?? 0) > 0;
        const current = rawMonthlyCtrs[rawMonthlyCtrs.length - 1];
        const prior = rawMonthlyCtrs[rawMonthlyCtrs.length - 2];
        if (adjacent && lastHasSends && prior > 0) {
          momChangePercentage = ((current - prior) / prior) * 100;
        }
      }

      const monthlySends = monthlyRows.map((row) => row.TOTAL_SENDS ?? 0);
      const monthlyOpens = monthlyRows.map((row) => row.TOTAL_OPENS ?? 0);
      const monthlyLabels = monthlyRows.map((row) => {
        const date = new Date(row.PUBLISHED_MONTH_DATE);
        return date.toLocaleDateString('en-US', { month: 'short', year: 'numeric', timeZone: 'UTC' });
      });

      const campaignGroups = campaignResult.rows.map((row) => ({
        campaignName: row.LF_SUB_DOMAIN_CLASSIFICATION || row.PROJECT_NAME,
        classification: row.LF_SUB_DOMAIN_CLASSIFICATION,
        avgCtr: Math.round((row.AVG_CTR ?? 0) * 10) / 10,
      }));

      // EMAIL_CAMPAIGN_PERFORMANCE has no LF_SUB_DOMAIN_CLASSIFICATION column, so the query above
      // could only be foundation-scoped. Narrow the rows here by their EMAIL_TYPE instead, so a
      // focused view (e.g. Events) doesn't show newsletter/survey/conversion emails alongside it.
      //
      // No fallback to the unfiltered rows when the mapping matches nothing: under an Events focus
      // that renders newsletters and surveys as event analytics, which is a wrong answer rather
      // than a partial one. An empty table is honest, and the warning below still names the
      // EMAIL_TYPE vocabulary that failed to match so the mapping can be corrected.
      const focusEmailTypes = classification ? CLASSIFICATION_TO_EMAIL_TYPES[classification] : undefined;
      const allowedEmailTypes = focusEmailTypes ? new Set(focusEmailTypes.map((type) => type.toUpperCase())) : undefined;
      const scopedPerfRows = allowedEmailTypes
        ? campaignPerfResult.rows.filter((row) => allowedEmailTypes.has((row.EMAIL_TYPE ?? '').trim().toUpperCase()))
        : campaignPerfResult.rows;
      const effectivePerfRows = scopedPerfRows;

      if (allowedEmailTypes && scopedPerfRows.length === 0 && campaignPerfResult.rows.length > 0) {
        logger.warning(undefined, 'get_email_ctr', 'No rows matched the focus EMAIL_TYPE mapping, returning an empty breakdown', {
          foundation_slug: foundationSlug,
          classification,
          expected_email_types: [...allowedEmailTypes],
          actual_email_types: [...new Set(campaignPerfResult.rows.map((row) => row.EMAIL_TYPE))],
        });
      }

      // Group campaigns by email type and compute per-type aggregates
      const typeMap = new Map<
        string,
        {
          sends: number;
          opens: number;
          clicks: number;
          campaigns: { name: string; sendDate: string | null; sends: number; opens: number; clicks: number; openRate: number; ctr: number }[];
        }
      >();
      for (const row of effectivePerfRows) {
        const existing = typeMap.get(row.EMAIL_TYPE) ?? { sends: 0, opens: 0, clicks: 0, campaigns: [] };
        const sends = row.TOTAL_SENDS ?? 0;
        const opens = row.TOTAL_OPENS ?? 0;
        const clicks = row.TOTAL_CLICKS ?? 0;
        existing.sends += sends;
        existing.opens += opens;
        existing.clicks += clicks;
        existing.campaigns.push({
          name: row.MARKETING_EMAIL_NAME,
          sendDate: ProjectService.toIsoDate(row.PUBLISHED_DATE),
          sends,
          opens,
          clicks,
          openRate: row.OPEN_RATE ?? 0,
          ctr: row.CTR ?? 0,
        });
        typeMap.set(row.EMAIL_TYPE, existing);
      }

      const getPerformanceLabel = (openRate: number, ctr: number): string => {
        if (ctr >= 3) return 'EXCELLENT';
        if (ctr >= 1.5 && openRate >= 15) return 'STRONG';
        if (openRate < 10) return 'LOW OPENS';
        if (ctr < 0.5) return 'LOW CLICKS';
        return 'GOOD';
      };

      const getCtrStatus = (ctr: number): string => {
        if (ctr >= 3) return 'EXCELLENT';
        if (ctr >= 1.5) return 'GOOD';
        return 'BELOW BENCHMARK';
      };

      const emailTypeBreakdown = Array.from(typeMap.entries())
        .filter(([, data]) => data.sends > 0)
        .map(([emailType, data]) => {
          const openRate = Math.round(((data.opens * 100.0) / data.sends) * 10) / 10;
          const ctr = Math.round(((data.clicks * 100.0) / data.sends) * 10) / 10;
          return {
            emailType,
            // Distinct campaign names, not row count: rows are now one-per-send, so a campaign sent
            // in three months contributes three rows. Counting rows would relabel this column as
            // "sends" without renaming it.
            campaignCount: new Set(data.campaigns.map((c) => c.name)).size,
            totalSends: data.sends,
            totalOpens: data.opens,
            totalClicks: data.clicks,
            openRate,
            ctr,
            performance: getPerformanceLabel(openRate, ctr),
            // Uncapped deliberately. Two reasons, and the aggregate totals are not one of them —
            // totalSends/totalOpens/totalClicks accumulate above this list, so a cap could not
            // understate them:
            //   1. campaignCount counts distinct names over exactly this array, so truncating it
            //      would undercount the campaigns behind the totals shown beside it.
            //   2. The email tab consumes the full list (it renders every send in the period with
            //      its date). The five-row slice in the current client is the pre-split view; a
            //      server-side cap would then be a second, invisible truncation on top of it.
            campaigns: data.campaigns
              .sort((a, b) => b.sends - a.sends)
              .map((c) => ({
                campaignName: c.name,
                emailType,
                sendDate: c.sendDate,
                sends: c.sends,
                opens: c.opens,
                clicks: c.clicks,
                openRate: c.openRate,
                ctr: c.ctr,
                ctrStatus: getCtrStatus(c.ctr),
              })),
          };
        })
        .sort((a, b) => b.totalSends - a.totalSends);

      // Build campaign insight text
      let campaignInsightText: string | undefined;
      if (emailTypeBreakdown.length >= 2) {
        const bestCtr = [...emailTypeBreakdown].sort((a, b) => b.ctr - a.ctr)[0];
        const worstCtr = [...emailTypeBreakdown].sort((a, b) => a.ctr - b.ctr)[0];
        const diff = Math.round((bestCtr.ctr - worstCtr.ctr) * 10) / 10;
        if (diff > 0) {
          campaignInsightText = `${bestCtr.emailType} emails drive ${bestCtr.ctr.toFixed(1)}% CTR, outperforming ${worstCtr.emailType} by ${diff} pp`;
        }
      }

      return {
        currentCtr,
        changePercentage,
        momChangePercentage,
        trend: changePercentage >= 0 ? 'up' : 'down',
        monthlyData,
        monthlyLabels,
        campaignGroups,
        monthlySends,
        monthlyOpens,
        breakdownUnavailable,
        emailTypeBreakdown,
        campaignInsightText,
      };
    } catch (error) {
      // Propagates rather than resolving zero-filled defaults, the same contract
      // project.service.spec.ts pins for getSocialReach. Returning zeros here reached the client
      // as a successful 200, so a Snowflake outage rendered "Total Sends 0 · CTR 0.00%" as
      // measurements — and no client-side guard could tell the difference, because the failure had
      // already been converted into data. The optional per-type breakdown keeps its own fallback
      // above; only the primary read is fatal.
      logger.warning(undefined, 'get_email_ctr', 'Failed to fetch email CTR from Snowflake, propagating', {
        foundation_slug: foundationSlug,
        err: error,
      });
      throw error;
    }
  }

  /**
   * Get paid social reach metrics from Snowflake Platinum tables
   * Queries ANALYTICS.PLATINUM_LFX_ONE.PAID_SOCIAL_REACH_BY_PROJECT_CHANNEL_MONTH
   * @param foundationSlug - Foundation slug used to filter by FOUNDATION_SLUG
   * @returns Social reach response with ROAS, impressions, spend, revenue, and monthly trends
   */
  public async getSocialReach(foundationSlug: string, classification?: string, period?: ResolvedPeriodRange): Promise<SocialReachResponse> {
    logger.debug(undefined, 'get_social_reach', 'Fetching paid social reach from Snowflake', {
      foundation_slug: foundationSlug,
      classification,
      period: period?.label,
    });

    try {
      const isUmbrella = foundationSlug === 'tlf';
      const foundationFilter = isUmbrella ? '' : 'AND FOUNDATION_SLUG = ?';
      const foundationParams = isUmbrella ? [] : [foundationSlug];
      const classificationFilter = classification ? 'AND LF_SUB_DOMAIN_CLASSIFICATION = ?' : '';
      const classificationParams = classification ? [classification] : [];
      const resolved = period ?? this.defaultPeriodRange();

      // Block 1: Total impressions, spend, revenue (period range)
      // Uses LAST_TOUCH_REVENUE as the default attribution model across all blocks
      const impressionsQuery = `
      SELECT SUM(IMPRESSIONS) AS TOTAL_IMPRESSIONS, SUM(SPEND) AS TOTAL_SPEND, SUM(LAST_TOUCH_REVENUE) AS TOTAL_REVENUE
      FROM ANALYTICS.PLATINUM_LFX_ONE.PAID_SOCIAL_REACH_BY_PROJECT_CHANNEL_MONTH
      WHERE CAMPAIGN_MONTH >= TO_DATE(?)
        AND CAMPAIGN_MONTH < TO_DATE(?)
        ${foundationFilter}
        ${classificationFilter}
    `;

      // Block 2: ROAS KPI — last two completed months before period end for MoM (last-touch attribution)
      const roasKpiQuery = `
      SELECT
        CAMPAIGN_MONTH,
        ROUND(DIV0(SUM(LAST_TOUCH_REVENUE), NULLIF(SUM(SPEND), 0)), 2) AS ROAS
      FROM ANALYTICS.PLATINUM_LFX_ONE.PAID_SOCIAL_REACH_BY_PROJECT_CHANNEL_MONTH
      WHERE CAMPAIGN_MONTH < TO_DATE(?)
        AND CAMPAIGN_MONTH >= DATEADD('MONTH', -2, TO_DATE(?))
        ${foundationFilter}
        ${classificationFilter}
      GROUP BY CAMPAIGN_MONTH
      ORDER BY CAMPAIGN_MONTH DESC
    `;

      // Block 3: Monthly ROAS trend (bar chart, period range, last-touch attribution)
      const monthlyRoasQuery = `
      SELECT CAMPAIGN_MONTH, ROUND(DIV0(SUM(LAST_TOUCH_REVENUE), NULLIF(SUM(SPEND), 0)), 2) AS ROAS
      FROM ANALYTICS.PLATINUM_LFX_ONE.PAID_SOCIAL_REACH_BY_PROJECT_CHANNEL_MONTH
      WHERE CAMPAIGN_MONTH >= TO_DATE(?)
        AND CAMPAIGN_MONTH < TO_DATE(?)
        ${foundationFilter}
        ${classificationFilter}
      GROUP BY CAMPAIGN_MONTH
      ORDER BY CAMPAIGN_MONTH
    `;

      // Block 4: Monthly impressions (bar chart, period range)
      const monthlyImpressionsQuery = `
      SELECT CAMPAIGN_MONTH, SUM(IMPRESSIONS) AS IMPRESSIONS, SUM(SPEND) AS SPEND
      FROM ANALYTICS.PLATINUM_LFX_ONE.PAID_SOCIAL_REACH_BY_PROJECT_CHANNEL_MONTH
      WHERE CAMPAIGN_MONTH >= TO_DATE(?)
        AND CAMPAIGN_MONTH < TO_DATE(?)
        ${foundationFilter}
        ${classificationFilter}
      GROUP BY CAMPAIGN_MONTH
      ORDER BY CAMPAIGN_MONTH
    `;

      // Block 5: Project + campaign level performance breakdown (period range)
      // All blocks use LAST_TOUCH_REVENUE as the default attribution model
      const projectPerfQuery = (conversionColumn: 'LAST_TOUCH_CONVERSIONS' | 'CONV') => `
      SELECT
        PROJECT_NAME, CAMPAIGN_NAME, FUNNEL_STAGE,
        SUM(SPEND) AS SPEND, SUM(LAST_TOUCH_REVENUE) AS REVENUE,
        ROUND(DIV0(SUM(LAST_TOUCH_REVENUE), SUM(SPEND)), 2) AS ROAS,
        SUM(${conversionColumn}) AS CONVERSIONS,
        ROUND(DIV0(SUM(${conversionColumn}), NULLIF(SUM(CLICKS), 0)) * 100, 2) AS CONV_RATE,
        ROUND(DIV0(SUM(SPEND), NULLIF(SUM(CLICKS), 0)), 2) AS CPC,
        SUM(SESSIONS) AS SESSIONS,
        SUM(IMPRESSIONS) AS IMPRESSIONS,
        SUM(CLICKS) AS CLICKS
      FROM ANALYTICS.PLATINUM_LFX_ONE.PAID_SOCIAL_REACH_BY_PROJECT_CHANNEL_MONTH
      WHERE CAMPAIGN_MONTH >= TO_DATE(?)
        AND CAMPAIGN_MONTH < TO_DATE(?)
        ${foundationFilter}
        ${classificationFilter}
      GROUP BY PROJECT_NAME, CAMPAIGN_NAME, FUNNEL_STAGE
      ORDER BY SPEND DESC
    `;

      // Block 6: Platform-level performance breakdown (by CHANNEL + CAMPAIGN_NAME)
      // All blocks use LAST_TOUCH_REVENUE as the default attribution model
      // Also used to derive channelGroups (impressions by channel) — eliminates a separate query
      const platformPerfQuery = (conversionColumn: 'LAST_TOUCH_CONVERSIONS' | 'CONV') => `
      SELECT
        CHANNEL, CAMPAIGN_NAME,
        SUM(SPEND) AS SPEND, SUM(LAST_TOUCH_REVENUE) AS REVENUE,
        ROUND(DIV0(SUM(LAST_TOUCH_REVENUE), SUM(SPEND)), 2) AS ROAS,
        SUM(CLICKS) AS CLICKS,
        SUM(IMPRESSIONS) AS IMPRESSIONS,
        ROUND(DIV0(SUM(CLICKS), NULLIF(SUM(IMPRESSIONS), 0)) * 100, 2) AS CTR,
        ROUND(DIV0(SUM(SPEND), NULLIF(SUM(CLICKS), 0)), 2) AS CPC,
        ROUND(DIV0(SUM(${conversionColumn}), NULLIF(SUM(CLICKS), 0)) * 100, 2) AS CONV_RATE,
        SUM(${conversionColumn}) AS CONVERSIONS
      FROM ANALYTICS.PLATINUM_LFX_ONE.PAID_SOCIAL_REACH_BY_PROJECT_CHANNEL_MONTH
      WHERE CAMPAIGN_MONTH >= TO_DATE(?)
        AND CAMPAIGN_MONTH < TO_DATE(?)
        ${foundationFilter}
        ${classificationFilter}
      GROUP BY CHANNEL, CAMPAIGN_NAME
      ORDER BY CHANNEL, SPEND DESC
    `;

      const breakdownParams = [resolved.startDate, resolved.endDate, ...foundationParams, ...classificationParams];

      const [impressionsResult, roasKpiResult, monthlyRoasResult, monthlyImpressionsResult, projectPerfResult, platformPerfResult] = await Promise.all([
        this.snowflakeService.execute<{ TOTAL_IMPRESSIONS: number; TOTAL_SPEND: number; TOTAL_REVENUE: number }>(impressionsQuery, [
          resolved.startDate,
          resolved.endDate,
          ...foundationParams,
          ...classificationParams,
        ]),
        this.snowflakeService.execute<{ CAMPAIGN_MONTH: string; ROAS: number }>(roasKpiQuery, [
          resolved.endDate,
          resolved.endDate,
          ...foundationParams,
          ...classificationParams,
        ]),
        this.snowflakeService.execute<{ CAMPAIGN_MONTH: string; ROAS: number }>(monthlyRoasQuery, [
          this.trendStartDate(resolved),
          resolved.endDate,
          ...foundationParams,
          ...classificationParams,
        ]),
        this.snowflakeService.execute<{ CAMPAIGN_MONTH: string; IMPRESSIONS: number; SPEND: number }>(monthlyImpressionsQuery, [
          this.trendStartDate(resolved),
          resolved.endDate,
          ...foundationParams,
          ...classificationParams,
        ]),
        this.executeWithLegacyConversionFallback<{
          PROJECT_NAME: string;
          CAMPAIGN_NAME: string;
          FUNNEL_STAGE: string;
          SPEND: number;
          REVENUE: number;
          ROAS: number;
          CONVERSIONS: number;
          CONV_RATE: number;
          CPC: number;
          SESSIONS: number;
          IMPRESSIONS: number;
          CLICKS: number;
        }>({
          primaryQuery: projectPerfQuery('LAST_TOUCH_CONVERSIONS'),
          legacyQuery: projectPerfQuery('CONV'),
          params: breakdownParams,
          operation: 'get_social_reach',
          foundationSlug,
          retryMessage: 'Retrying project breakdown with legacy conversion column',
          degradeMessage: 'Optional project breakdown query failed, degrading gracefully',
        }),
        this.executeWithLegacyConversionFallback<{
          CHANNEL: string;
          CAMPAIGN_NAME: string;
          SPEND: number;
          REVENUE: number;
          ROAS: number;
          CLICKS: number;
          IMPRESSIONS: number;
          CTR: number;
          CPC: number;
          CONV_RATE: number;
          CONVERSIONS: number;
        }>({
          primaryQuery: platformPerfQuery('LAST_TOUCH_CONVERSIONS'),
          legacyQuery: platformPerfQuery('CONV'),
          params: breakdownParams,
          operation: 'get_social_reach',
          foundationSlug,
          retryMessage: 'Retrying platform breakdown with legacy conversion column',
          degradeMessage: 'Optional platform breakdown query failed, degrading gracefully',
        }),
      ]);

      const totalReach = impressionsResult.rows[0]?.TOTAL_IMPRESSIONS ?? 0;
      const totalSpend = impressionsResult.rows[0]?.TOTAL_SPEND ?? 0;
      const totalRevenue = impressionsResult.rows[0]?.TOTAL_REVENUE ?? 0;
      const periodRoas = totalSpend > 0 ? totalRevenue / totalSpend : 0;
      const currentRoas = roasKpiResult.rows[0]?.ROAS ?? periodRoas;
      const previousRoas = roasKpiResult.rows[1]?.ROAS ?? 0;
      const roas = periodRoas;
      const roasMomPct = previousRoas > 0 ? ((currentRoas - previousRoas) / previousRoas) * 100 : 0;

      // NOTE: no early return on an empty month set — a valid period with zero
      // paid rows still gets a zero-filled series below, so consumers always
      // receive calendar-complete arrays for the requested window.

      // Zero-fill the monthly series across the whole requested period: the
      // queries emit only months that have campaign rows, so gaps would leave
      // the series with non-consecutive months — chart bars would sit side by
      // side across a hole, and client-side MoM (computeMomPct on monthlyData)
      // would compare two non-adjacent months as if consecutive. A month with
      // no campaigns genuinely had 0 impressions; ROAS fills as 0 for series
      // alignment (labels are shared across both series).
      const monthKey = (d: Date): string => `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
      // Row keys come from the CAMPAIGN_MONTH string prefix, not a Date
      // round-trip — new Date() on a driver-provided value could carry a
      // timezone shift and land the row one month off the fill loop's
      // explicit-UTC keys.
      const rowMonthKey = (value: string): string => {
        const match = /^(\d{4}-\d{2})/.exec(String(value));
        return match ? match[1] : monthKey(new Date(value));
      };
      const impressionsByMonth = new Map(monthlyImpressionsResult.rows.map((row) => [rowMonthKey(row.CAMPAIGN_MONTH), row.IMPRESSIONS ?? 0]));
      const spendByMonth = new Map(monthlyImpressionsResult.rows.map((row) => [rowMonthKey(row.CAMPAIGN_MONTH), row.SPEND ?? 0]));
      const roasByMonth = new Map(monthlyRoasResult.rows.map((row) => [rowMonthKey(row.CAMPAIGN_MONTH), Math.round((row.ROAS ?? 0) * 100) / 100]));
      const monthlyData: number[] = [];
      const monthlyRoas: number[] = [];
      const monthlySpend: number[] = [];
      const monthlyLabels: string[] = [];
      // Walk from trendStartDate, not resolved.startDate — the monthly queries
      // bind trendStartDate (one month earlier for single-month periods, to give
      // the trend charts an MoM reference point), so the fill window must match
      // the query window or that extra month's data would be silently dropped.
      const monthCursor = new Date(`${this.trendStartDate(resolved)}T00:00:00Z`);
      const periodEnd = new Date(`${resolved.endDate}T00:00:00Z`);
      while (monthCursor < periodEnd) {
        const key = monthKey(monthCursor);
        monthlyData.push(impressionsByMonth.get(key) ?? 0);
        monthlyRoas.push(roasByMonth.get(key) ?? 0);
        monthlySpend.push(spendByMonth.get(key) ?? 0);
        monthlyLabels.push(monthCursor.toLocaleDateString('en-US', { month: 'short', year: 'numeric', timeZone: 'UTC' }));
        monthCursor.setUTCMonth(monthCursor.getUTCMonth() + 1);
      }

      // Aggregate platform rows by CHANNEL for channelGroups and platformBreakdown
      const platformMap = new Map<
        string,
        {
          spend: number;
          revenue: number;
          clicks: number;
          impressions: number;
          conversions: number;
          campaigns: typeof platformPerfResult.rows;
        }
      >();
      for (const row of platformPerfResult.rows) {
        const existing = platformMap.get(row.CHANNEL) ?? {
          spend: 0,
          revenue: 0,
          clicks: 0,
          impressions: 0,
          conversions: 0,
          campaigns: [] as typeof platformPerfResult.rows,
        };
        existing.spend += row.SPEND ?? 0;
        existing.revenue += row.REVENUE ?? 0;
        existing.clicks += row.CLICKS ?? 0;
        existing.impressions += row.IMPRESSIONS ?? 0;
        existing.conversions += row.CONVERSIONS ?? 0;
        existing.campaigns.push(row);
        platformMap.set(row.CHANNEL, existing);
      }

      const channelGroups = Array.from(platformMap.entries())
        .map(([channel, data]) => ({
          channel,
          totalImpressions: data.impressions,
        }))
        .sort((a, b) => b.totalImpressions - a.totalImpressions);

      // Shape project breakdown with nested campaigns
      const projectMap = new Map<
        string,
        {
          spend: number;
          revenue: number;
          conversions: number;
          impressions: number;
          clicks: number;
          sessions: number;
          funnelStages: Map<string, number>;
          campaigns: typeof projectPerfResult.rows;
        }
      >();
      for (const row of projectPerfResult.rows) {
        const existing = projectMap.get(row.PROJECT_NAME) ?? {
          spend: 0,
          revenue: 0,
          conversions: 0,
          impressions: 0,
          clicks: 0,
          sessions: 0,
          funnelStages: new Map<string, number>(),
          campaigns: [] as typeof projectPerfResult.rows,
        };
        existing.spend += row.SPEND ?? 0;
        existing.revenue += row.REVENUE ?? 0;
        existing.conversions += row.CONVERSIONS ?? 0;
        existing.impressions += row.IMPRESSIONS ?? 0;
        existing.clicks += row.CLICKS ?? 0;
        existing.sessions += row.SESSIONS ?? 0;
        if (row.FUNNEL_STAGE) {
          existing.funnelStages.set(row.FUNNEL_STAGE, (existing.funnelStages.get(row.FUNNEL_STAGE) ?? 0) + (row.SPEND ?? 0));
        }
        existing.campaigns.push(row);
        projectMap.set(row.PROJECT_NAME, existing);
      }

      const getPaidPerformance = (projectRoas: number): PaidProjectPerformance => {
        if (projectRoas >= 2) return 'EXCELLENT';
        if (projectRoas >= 1) return 'GOOD';
        if (projectRoas > 0) return 'AVERAGE';
        return 'EMERGING';
      };

      const CAMPAIGN_TOP_N = 10;

      // Picks the funnel stage that received the most spend. Presence alone is
      // misleading: a campaign with 95% ToFU spend and a trace of BoFU should
      // read ToFU, not BoFU. Ties fall back to a fixed priority for determinism.
      const formatFunnel = (stageSpend: Map<string, number>): string => {
        const priority = ['BoFU', 'MoFU', 'ToFU', 'ToFU2', 'Unknown'];
        // Unrecognized stages rank last so they lose spend ties to known stages,
        // rather than winning them (indexOf would return -1, the lowest index).
        const rank = (stage: string): number => {
          const i = priority.indexOf(stage);
          return i === -1 ? Number.MAX_SAFE_INTEGER : i;
        };
        let dominant = '';
        let maxSpend = -Infinity;
        for (const [stage, spend] of stageSpend) {
          if (spend > maxSpend || (spend === maxSpend && rank(stage) < rank(dominant))) {
            dominant = stage;
            maxSpend = spend;
          }
        }
        return dominant || 'Unknown';
      };

      const projectBreakdown = Array.from(projectMap.entries())
        .filter(([, data]) => data.spend > 0)
        .map(([projectName, data]) => {
          const projectRoas = data.spend > 0 ? Math.round((data.revenue / data.spend) * 100) / 100 : 0;
          const convRate = data.clicks > 0 ? Math.round((data.conversions / data.clicks) * 10000) / 100 : 0;
          const cpc = data.clicks > 0 ? Math.round((data.spend / data.clicks) * 100) / 100 : 0;
          return {
            projectName,
            funnelStage: formatFunnel(data.funnelStages),
            spend: Math.round(data.spend * 100) / 100,
            revenue: Math.round(data.revenue * 100) / 100,
            roas: projectRoas,
            conversions: data.conversions,
            convRate,
            cpc,
            sessions: data.sessions,
            impressions: data.impressions,
            clicks: data.clicks,
            performance: getPaidPerformance(projectRoas),
            // The query's grain is campaign × funnel stage; the UI shows one
            // row per campaign, so stages are dissolved here — sums first,
            // then ratios recomputed from the sums (averaging per-stage
            // ratios would be statistically incorrect), then the top-N cap
            // so a multi-stage campaign consumes one slot, not three.
            campaigns: (() => {
              const byCampaign = new Map<
                string,
                { spend: number; revenue: number; conversions: number; sessions: number; impressions: number; clicks: number; stages: Map<string, number> }
              >();
              for (const c of data.campaigns) {
                const agg = byCampaign.get(c.CAMPAIGN_NAME) ?? {
                  spend: 0,
                  revenue: 0,
                  conversions: 0,
                  sessions: 0,
                  impressions: 0,
                  clicks: 0,
                  stages: new Map<string, number>(),
                };
                agg.spend += c.SPEND ?? 0;
                agg.revenue += c.REVENUE ?? 0;
                agg.conversions += c.CONVERSIONS ?? 0;
                agg.sessions += c.SESSIONS ?? 0;
                agg.impressions += c.IMPRESSIONS ?? 0;
                agg.clicks += c.CLICKS ?? 0;
                if (c.FUNNEL_STAGE) {
                  agg.stages.set(c.FUNNEL_STAGE, (agg.stages.get(c.FUNNEL_STAGE) ?? 0) + (c.SPEND ?? 0));
                }
                byCampaign.set(c.CAMPAIGN_NAME, agg);
              }
              return [...byCampaign.entries()]
                .sort((a, b) => b[1].spend - a[1].spend)
                .slice(0, CAMPAIGN_TOP_N)
                .map(([campaignName, c]) => ({
                  campaignName,
                  funnelStage: formatFunnel(c.stages),
                  spend: Math.round(c.spend * 100) / 100,
                  revenue: Math.round(c.revenue * 100) / 100,
                  roas: c.spend > 0 ? Math.round((c.revenue / c.spend) * 100) / 100 : 0,
                  conversions: c.conversions,
                  convRate: c.clicks > 0 ? Math.round((c.conversions / c.clicks) * 10000) / 100 : 0,
                  cpc: c.clicks > 0 ? Math.round((c.spend / c.clicks) * 100) / 100 : 0,
                  sessions: c.sessions,
                  impressions: c.impressions,
                  clicks: c.clicks,
                }));
            })(),
          };
        })
        .sort((a, b) => b.spend - a.spend);

      const platformBreakdown = Array.from(platformMap.entries())
        .map(([channel, data]) => {
          // Ratios recomputed from aggregated totals; averaging per-campaign values would be statistically incorrect.
          const platRoas = data.spend > 0 ? Math.round((data.revenue / data.spend) * 100) / 100 : 0;
          const platCtr = data.impressions > 0 ? Math.round((data.clicks / data.impressions) * 10000) / 100 : 0;
          const platCpc = data.clicks > 0 ? Math.round((data.spend / data.clicks) * 100) / 100 : 0;
          const platConvRate = data.clicks > 0 ? Math.round((data.conversions / data.clicks) * 10000) / 100 : 0;
          return {
            platform: channel,
            spend: Math.round(data.spend * 100) / 100,
            revenue: Math.round(data.revenue * 100) / 100,
            roas: platRoas,
            clicks: data.clicks,
            impressions: data.impressions,
            ctr: platCtr,
            cpc: platCpc,
            convRate: platConvRate,
            conversions: data.conversions,
            performance: getPaidPerformance(platRoas),
            campaigns: [...data.campaigns]
              .sort((a, b) => (b.SPEND ?? 0) - (a.SPEND ?? 0))
              .slice(0, CAMPAIGN_TOP_N)
              .map((c) => ({
                campaignName: c.CAMPAIGN_NAME,
                funnelStage: 'Unknown',
                spend: Math.round((c.SPEND ?? 0) * 100) / 100,
                revenue: Math.round((c.REVENUE ?? 0) * 100) / 100,
                roas: c.ROAS ?? 0,
                conversions: c.CONVERSIONS ?? 0,
                convRate: c.CONV_RATE ?? 0,
                cpc: c.CPC ?? 0,
                sessions: 0,
                impressions: c.IMPRESSIONS ?? 0,
                clicks: c.CLICKS ?? 0,
              })),
          };
        })
        .sort((a, b) => b.spend - a.spend);

      return {
        totalReach,
        roas: Math.round(roas * 100) / 100,
        totalSpend,
        totalRevenue,
        changePercentage: Math.round(roasMomPct * 10) / 10,
        trend: roasMomPct >= 0 ? 'up' : 'down',
        monthlyData,
        monthlyLabels,
        monthlyRoas,
        monthlySpend,
        channelGroups,
        projectBreakdown,
        platformBreakdown,
      };
    } catch (error) {
      // Rethrow rather than returning zero-filled defaults. Zero spend, zero impressions
      // and 0.0x ROAS are legitimate measurements, so a defaults response would reach the
      // dashboard as a 200 and render "this foundation spent nothing" — a fabricated
      // figure the caller has no way to distinguish from real data. Surfacing the failure
      // lets each caller render an explicit unavailable state instead.
      logger.warning(undefined, 'get_social_reach', 'Failed to fetch social reach data', {
        foundation_slug: foundationSlug,
        err: error,
      });
      throw error;
    }
  }

  /**
   * Get marketing attribution data from ANALYTICS.PLATINUM_LFX_ONE.MARKETING_ATTRIBUTION.
   * Returns channel-level summary and project × channel drill-down for the last 6 months.
   * @param foundationSlug - Foundation slug or 'tlf' for umbrella aggregation
   * @returns Channel summary + project drill-down
   */
  public async getMarketingAttribution(foundationSlug: string, classification?: string, period?: ResolvedPeriodRange): Promise<MarketingAttributionResponse> {
    const startTime = Date.now();
    logger.debug(undefined, 'get_marketing_attribution', 'Fetching marketing attribution from Snowflake', {
      foundation_slug: foundationSlug,
      classification,
      period: period?.label,
    });

    try {
      const isUmbrella = foundationSlug === 'tlf';
      const classificationFilter = classification ? 'AND LF_SUB_DOMAIN_CLASSIFICATION = ?' : '';
      const classificationParams = classification ? [classification] : [];
      const resolved = period ?? this.defaultPeriodRange();

      const channelQuery = isUmbrella
        ? `
        SELECT CHANNEL,
               SUM(SESSIONS) AS SESSIONS, SUM(PAGE_VIEWS) AS PAGE_VIEWS,
               SUM(UNIQUE_VISITORS) AS UNIQUE_VISITORS, SUM(NEW_VISITORS) AS NEW_VISITORS,
               SUM(RETURNING_VISITORS) AS RETURNING_VISITORS,
               SUM(FIRST_TOUCH_REVENUE) AS FIRST_TOUCH_REVENUE,
               SUM(LAST_TOUCH_REVENUE) AS LAST_TOUCH_REVENUE,
               SUM(LINEAR_REVENUE) AS LINEAR_REVENUE,
               SUM(TIME_DECAY_REVENUE) AS TIME_DECAY_REVENUE
        FROM ANALYTICS.PLATINUM_LFX_ONE.MARKETING_ATTRIBUTION
        WHERE SESSION_MONTH >= TO_DATE(?)
          AND SESSION_MONTH < TO_DATE(?)
          ${classificationFilter}
        GROUP BY CHANNEL
      `
        : `
        SELECT CHANNEL,
               SUM(SESSIONS) AS SESSIONS, SUM(PAGE_VIEWS) AS PAGE_VIEWS,
               SUM(UNIQUE_VISITORS) AS UNIQUE_VISITORS, SUM(NEW_VISITORS) AS NEW_VISITORS,
               SUM(RETURNING_VISITORS) AS RETURNING_VISITORS,
               SUM(FIRST_TOUCH_REVENUE) AS FIRST_TOUCH_REVENUE,
               SUM(LAST_TOUCH_REVENUE) AS LAST_TOUCH_REVENUE,
               SUM(LINEAR_REVENUE) AS LINEAR_REVENUE,
               SUM(TIME_DECAY_REVENUE) AS TIME_DECAY_REVENUE
        FROM ANALYTICS.PLATINUM_LFX_ONE.MARKETING_ATTRIBUTION
        WHERE FOUNDATION_SLUG = ?
          AND SESSION_MONTH >= TO_DATE(?)
          AND SESSION_MONTH < TO_DATE(?)
          ${classificationFilter}
        GROUP BY CHANNEL
      `;

      const projectQuery = isUmbrella
        ? `
        SELECT PROJECT_NAME, CHANNEL,
               SUM(SESSIONS) AS SESSIONS, SUM(PAGE_VIEWS) AS PAGE_VIEWS,
               SUM(UNIQUE_VISITORS) AS UNIQUE_VISITORS, SUM(NEW_VISITORS) AS NEW_VISITORS,
               SUM(RETURNING_VISITORS) AS RETURNING_VISITORS,
               SUM(FIRST_TOUCH_REVENUE) AS FIRST_TOUCH_REVENUE,
               SUM(LAST_TOUCH_REVENUE) AS LAST_TOUCH_REVENUE,
               SUM(LINEAR_REVENUE) AS LINEAR_REVENUE,
               SUM(TIME_DECAY_REVENUE) AS TIME_DECAY_REVENUE
        FROM ANALYTICS.PLATINUM_LFX_ONE.MARKETING_ATTRIBUTION
        WHERE SESSION_MONTH >= TO_DATE(?)
          AND SESSION_MONTH < TO_DATE(?)
          ${classificationFilter}
        GROUP BY PROJECT_NAME, CHANNEL
      `
        : `
        SELECT PROJECT_NAME, CHANNEL,
               SUM(SESSIONS) AS SESSIONS, SUM(PAGE_VIEWS) AS PAGE_VIEWS,
               SUM(UNIQUE_VISITORS) AS UNIQUE_VISITORS, SUM(NEW_VISITORS) AS NEW_VISITORS,
               SUM(RETURNING_VISITORS) AS RETURNING_VISITORS,
               SUM(FIRST_TOUCH_REVENUE) AS FIRST_TOUCH_REVENUE,
               SUM(LAST_TOUCH_REVENUE) AS LAST_TOUCH_REVENUE,
               SUM(LINEAR_REVENUE) AS LINEAR_REVENUE,
               SUM(TIME_DECAY_REVENUE) AS TIME_DECAY_REVENUE
        FROM ANALYTICS.PLATINUM_LFX_ONE.MARKETING_ATTRIBUTION
        WHERE FOUNDATION_SLUG = ?
          AND SESSION_MONTH >= TO_DATE(?)
          AND SESSION_MONTH < TO_DATE(?)
          ${classificationFilter}
        GROUP BY PROJECT_NAME, CHANNEL
      `;

      const params = isUmbrella
        ? [resolved.startDate, resolved.endDate, ...classificationParams]
        : [foundationSlug, resolved.startDate, resolved.endDate, ...classificationParams];

      interface ChannelRow {
        CHANNEL: string;
        SESSIONS: number;
        PAGE_VIEWS: number;
        UNIQUE_VISITORS: number;
        NEW_VISITORS: number;
        RETURNING_VISITORS: number;
        FIRST_TOUCH_REVENUE: number;
        LAST_TOUCH_REVENUE: number;
        LINEAR_REVENUE: number;
        TIME_DECAY_REVENUE: number;
      }

      interface ProjectRow {
        PROJECT_NAME: string;
        CHANNEL: string;
        SESSIONS: number;
        PAGE_VIEWS: number;
        UNIQUE_VISITORS: number;
        NEW_VISITORS: number;
        RETURNING_VISITORS: number;
        FIRST_TOUCH_REVENUE: number;
        LAST_TOUCH_REVENUE: number;
        LINEAR_REVENUE: number;
        TIME_DECAY_REVENUE: number;
      }

      const [channelResult, projectResult] = await Promise.all([
        this.snowflakeService.execute<ChannelRow>(channelQuery, params),
        this.snowflakeService.execute<ProjectRow>(projectQuery, params),
      ]);

      // Map Snowflake channels to consolidated UI labels:
      //   Paid Search + Social → "Paid Performance"
      //   Email / HubSpot → "Email"
      //   Internal / Banner → "Internal & Banner"
      //   Organic Search → "Organic"
      //   Other Tracked → "Other"
      //   Direct / Unknown → "Direct & Unknown"
      const mapChannel = (raw: string): string => {
        switch (raw) {
          case 'Paid Search':
          case 'Social':
            return 'Paid Performance';
          case 'Email / HubSpot':
            return 'Email';
          case 'Internal / Banner':
            return 'Internal & Banner';
          case 'Organic Search':
            return 'Organic';
          case 'Other Tracked':
            return 'Other';
          case 'Direct / Unknown':
            return 'Direct & Unknown';
          default:
            return raw;
        }
      };

      // Aggregate channel rows that map to the same UI label.
      // Guard with ?? 0 — SUM() returns NULL when all values in the group are NULL.
      const channelMap = new Map<string, MarketingAttributionChannel>();
      for (const row of channelResult.rows) {
        const label = mapChannel(row.CHANNEL ?? 'Direct / Unknown');
        const existing = channelMap.get(label);
        if (existing) {
          existing.sessions += row.SESSIONS ?? 0;
          existing.pageViews += row.PAGE_VIEWS ?? 0;
          existing.uniqueVisitors += row.UNIQUE_VISITORS ?? 0;
          existing.newVisitors += row.NEW_VISITORS ?? 0;
          existing.returningVisitors += row.RETURNING_VISITORS ?? 0;
          existing.firstTouchRevenue += row.FIRST_TOUCH_REVENUE ?? 0;
          existing.lastTouchRevenue += row.LAST_TOUCH_REVENUE ?? 0;
          existing.linearRevenue += row.LINEAR_REVENUE ?? 0;
          existing.timeDecayRevenue += row.TIME_DECAY_REVENUE ?? 0;
        } else {
          channelMap.set(label, {
            channel: label,
            sessions: row.SESSIONS ?? 0,
            pageViews: row.PAGE_VIEWS ?? 0,
            uniqueVisitors: row.UNIQUE_VISITORS ?? 0,
            newVisitors: row.NEW_VISITORS ?? 0,
            returningVisitors: row.RETURNING_VISITORS ?? 0,
            firstTouchRevenue: row.FIRST_TOUCH_REVENUE ?? 0,
            lastTouchRevenue: row.LAST_TOUCH_REVENUE ?? 0,
            linearRevenue: row.LINEAR_REVENUE ?? 0,
            timeDecayRevenue: row.TIME_DECAY_REVENUE ?? 0,
          });
        }
      }
      // Round revenue after consolidation to avoid penny-level drift from summing pre-rounded subtotals
      const channels = [...channelMap.values()]
        .map((ch) => ({
          ...ch,
          firstTouchRevenue: Math.round(ch.firstTouchRevenue * 100) / 100,
          lastTouchRevenue: Math.round(ch.lastTouchRevenue * 100) / 100,
          linearRevenue: Math.round(ch.linearRevenue * 100) / 100,
          timeDecayRevenue: Math.round(ch.timeDecayRevenue * 100) / 100,
        }))
        .sort((a, b) => b.sessions - a.sessions);

      // Map project rows with the same channel consolidation
      const attrProjectMap = new Map<string, MarketingAttributionProject>();
      for (const row of projectResult.rows) {
        const label = mapChannel(row.CHANNEL ?? 'Direct / Unknown');
        const projectName = row.PROJECT_NAME ?? 'Unknown Project';
        const key = `${projectName}::${label}`;
        const existing = attrProjectMap.get(key);
        if (existing) {
          existing.sessions += row.SESSIONS ?? 0;
          existing.pageViews += row.PAGE_VIEWS ?? 0;
          existing.uniqueVisitors += row.UNIQUE_VISITORS ?? 0;
          existing.newVisitors += row.NEW_VISITORS ?? 0;
          existing.returningVisitors += row.RETURNING_VISITORS ?? 0;
          existing.firstTouchRevenue += row.FIRST_TOUCH_REVENUE ?? 0;
          existing.lastTouchRevenue += row.LAST_TOUCH_REVENUE ?? 0;
          existing.linearRevenue += row.LINEAR_REVENUE ?? 0;
          existing.timeDecayRevenue += row.TIME_DECAY_REVENUE ?? 0;
        } else {
          attrProjectMap.set(key, {
            projectName,
            channel: label,
            sessions: row.SESSIONS ?? 0,
            pageViews: row.PAGE_VIEWS ?? 0,
            uniqueVisitors: row.UNIQUE_VISITORS ?? 0,
            newVisitors: row.NEW_VISITORS ?? 0,
            returningVisitors: row.RETURNING_VISITORS ?? 0,
            firstTouchRevenue: row.FIRST_TOUCH_REVENUE ?? 0,
            lastTouchRevenue: row.LAST_TOUCH_REVENUE ?? 0,
            linearRevenue: row.LINEAR_REVENUE ?? 0,
            timeDecayRevenue: row.TIME_DECAY_REVENUE ?? 0,
          });
        }
      }
      // Round revenue after consolidation (same rationale as channels above)
      const projects = [...attrProjectMap.values()]
        .map((p) => ({
          ...p,
          firstTouchRevenue: Math.round(p.firstTouchRevenue * 100) / 100,
          lastTouchRevenue: Math.round(p.lastTouchRevenue * 100) / 100,
          linearRevenue: Math.round(p.linearRevenue * 100) / 100,
          timeDecayRevenue: Math.round(p.timeDecayRevenue * 100) / 100,
        }))
        .sort((a, b) => b.sessions - a.sessions);

      logger.debug(undefined, 'get_marketing_attribution', 'Marketing attribution data fetched', {
        foundation_slug: foundationSlug,
        channel_count: channels.length,
        project_count: projects.length,
        duration_ms: Date.now() - startTime,
      });

      return { channels, projects };
    } catch (error) {
      logger.error(undefined, 'get_marketing_attribution', startTime, error instanceof Error ? error : new Error(String(error)), {
        foundation_slug: foundationSlug,
      });
      throw error;
    }
  }

  /**
   * Get project UID by slug using NATS request-reply pattern
   * @private
   */
  public async getProjectSfidByUid(req: Request, projectUid: string): Promise<string | null> {
    const codec = this.natsService.getCodec();

    try {
      const lookupKey = `project.uid.${projectUid}`;
      const response = await this.natsService.request(NatsSubjects.LOOKUP_V1_MAPPING, codec.encode(lookupKey), {
        timeout: NATS_CONFIG.REQUEST_TIMEOUT,
      });

      const sfid = codec.decode(response.data);

      if (!sfid || sfid.startsWith('error:')) {
        logger.warning(req, 'get_project_sfid_by_uid', 'Could not resolve project UUID to SFID', {
          project_uid: projectUid,
          response: sfid || '(empty)',
        });
        return null;
      }

      logger.debug(req, 'get_project_sfid_by_uid', 'Resolved project UUID to SFID', {
        project_uid: projectUid,
        sfid,
      });

      return sfid;
    } catch (error) {
      logger.warning(req, 'get_project_sfid_by_uid', 'NATS lookup failed for project SFID', {
        project_uid: projectUid,
        error: error instanceof Error ? error.message : 'Unknown error',
      });
      return null;
    }
  }

  /**
   * Resolves a project uid to its slug over NATS (`lfx.projects-api.get_slug`), or `null` when no project
   * has that uid. The lookup is project metadata the service answers without a user permission check, so
   * a caller authorized on a project by a marketing grant can name it by uid without also holding
   * `viewer` on it (#4507). Unlike {@link getProjectIdBySlug}, a failure never reads as a miss: the
   * caller is about to authorize on the answer, so a lost answer is a 503 and an unusable one a 502.
   */
  public async getProjectSlugByUid(req: Request, uid: string): Promise<string | null> {
    const errorOptions = { operation: 'get_project_slug_by_uid', service: 'project_service', path: '/nats/project-get-slug' };
    const codec = this.natsService.getCodec();

    let reply: string;
    try {
      const response = await this.natsService.request(NatsSubjects.PROJECT_GET_SLUG, codec.encode(uid), { timeout: NATS_CONFIG.REQUEST_TIMEOUT });
      reply = codec.decode(response.data).trim();
    } catch (error) {
      // 503 + transport marker, not a miss: a lost answer (timeout, no responder, closed connection)
      // says nothing about whether the project exists.
      throw new MicroserviceError('The project lookup could not be completed. Please try again.', 503, 'SERVICE_UNAVAILABLE', {
        ...errorOptions,
        originalError: error instanceof Error ? error : undefined,
        transportFailure: true,
      });
    }

    // A miss is answered with the service's JSON error envelope, {"error":"not_found",...}.
    const replyError = reply.startsWith('{') ? parseSlugLookupError(reply) : null;
    if (replyError === 'not_found') {
      logger.debug(req, 'get_project_slug_by_uid', 'Project uid not found via NATS', { uid });
      return null;
    }
    if (replyError !== null || !reply) {
      // 502, not a miss: the service answered, but with nothing usable as a slug.
      throw new MicroserviceError('The project service returned an invalid response. Please try again.', 502, 'BAD_GATEWAY', {
        ...errorOptions,
        originalError: new Error(`Project uid lookup failed: ${replyError ?? 'empty reply'}`),
      });
    }
    return reply;
  }

  /**
   * Resolves a project slug to its uid over NATS. By default a timeout or 503 is reported as a missing
   * project (`exists: false`); pass `unavailableAsMissing: false` to have it throw instead, for a
   * caller that must tell "couldn't check" apart from "no such project".
   */
  public async getProjectIdBySlug(
    req: Request,
    slug: string,
    { unavailableAsMissing = true }: { unavailableAsMissing?: boolean } = {}
  ): Promise<ProjectSlugToIdResponse> {
    const codec = this.natsService.getCodec();

    try {
      const response = await this.natsService.request(NatsSubjects.PROJECT_SLUG_TO_UID, codec.encode(slug), { timeout: NATS_CONFIG.REQUEST_TIMEOUT });

      const reply = codec.decode(response.data).trim();

      // The responder answers a miss (unknown slug, or a project hidden from it) with a JSON error body
      // such as {"error":"not_found","message":"project not found"} rather than an empty reply.
      // Anything else in that shape is a real failure, never a uid.
      const replyError = reply.startsWith('{') ? parseSlugLookupError(reply) : null;
      if (!reply || replyError === 'not_found') {
        logger.debug(req, 'get_project_id_by_slug', 'Project slug not found via NATS', { slug });
        return {
          uid: '',
          slug,
          exists: false,
        };
      }
      if (replyError !== null) {
        throw new Error(`Project slug lookup failed: ${replyError}`);
      }

      return {
        uid: reply,
        slug,
        exists: true,
      };
    } catch (error) {
      logger.warning(req, 'get_project_id_by_slug', 'Failed to resolve project slug via NATS', {
        err: error,
        slug,
      });

      // If it's a timeout or no responder error, treat as not found (unless the caller opted out)
      if (unavailableAsMissing && error instanceof Error && (error.message.includes('timeout') || error.message.includes('503'))) {
        return {
          uid: '',
          slug,
          exists: false,
        };
      }

      throw error;
    }
  }

  /**
   * Get social media metrics from Snowflake Platinum tables
   * Queries ANALYTICS.PLATINUM_LFX_ONE.SOCIAL_MEDIA_OVERVIEW, ANALYTICS.PLATINUM_LFX_ONE.SOCIAL_MEDIA_PLATFORM_BREAKDOWN, and ANALYTICS.PLATINUM_LFX_ONE.SOCIAL_MEDIA_FOLLOWER_TREND
   * @param foundationSlug - Foundation slug used to filter by FOUNDATION_SLUG
   * @returns Social media response with followers, platform breakdown, and trend data
   */
  public async getSocialMedia(foundationSlug: string, period?: ResolvedPeriodRange): Promise<SocialMediaResponse> {
    logger.debug(undefined, 'get_social_media', 'Fetching social media data from Snowflake Platinum tables', {
      foundation_slug: foundationSlug,
      period: period?.label,
    });

    try {
      const isUmbrella = foundationSlug === 'tlf';
      const foundationFilter = isUmbrella ? '' : 'AND FOUNDATION_SLUG = ?';
      const foundationParams = isUmbrella ? [] : [foundationSlug];
      const resolved = period ?? this.defaultPeriodRange();

      // Query 1: KPI cards — total followers, platforms, growth (aggregated)
      // Uses pre-computed columns — cannot be month-filtered
      // Use MAX for PLATFORMS_ACTIVE to avoid double-counting across sub-project rows
      const overviewQuery = `
      SELECT
        SUM(TOTAL_FOLLOWERS) AS TOTAL_FOLLOWERS,
        MAX(PLATFORMS_ACTIVE) AS PLATFORMS_ACTIVE,
        CASE
          WHEN SUM(PRIOR_TOTAL_FOLLOWERS) > 0
            THEN ROUND(
              (SUM(TOTAL_FOLLOWERS) - SUM(PRIOR_TOTAL_FOLLOWERS))
              / SUM(PRIOR_TOTAL_FOLLOWERS) * 100, 1
            )
        END AS FOLLOWER_GROWTH_PCT
      FROM ANALYTICS.PLATINUM_LFX_ONE.SOCIAL_MEDIA_OVERVIEW
      WHERE 1=1
        ${foundationFilter}
    `;

      // Query 2: Platform breakdown table (aggregated per platform)
      // Uses pre-computed POSTS_30D — cannot be month-filtered
      const platformQuery = `
      SELECT
        PLATFORM_NAME,
        SUM(FOLLOWERS) AS FOLLOWERS,
        CASE
          WHEN SUM(IMPRESSIONS) > 0
            THEN ROUND(SUM(ENGAGEMENTS) / SUM(IMPRESSIONS) * 100, 1)
        END AS ENGAGEMENT_RATE_PCT,
        SUM(POSTS_30D) AS POSTS_30D,
        SUM(IMPRESSIONS) AS IMPRESSIONS
      FROM ANALYTICS.PLATINUM_LFX_ONE.SOCIAL_MEDIA_PLATFORM_BREAKDOWN
      WHERE 1=1
        ${foundationFilter}
      GROUP BY PLATFORM_NAME
      ORDER BY FOLLOWERS DESC
    `;

      // Query 3: Follower growth trend (period range, aggregated per month)
      const trendQuery = `
      SELECT
        SNAPSHOT_MONTH,
        SUM(TOTAL_FOLLOWERS) AS TOTAL_FOLLOWERS
      FROM ANALYTICS.PLATINUM_LFX_ONE.SOCIAL_MEDIA_FOLLOWER_TREND
      WHERE SNAPSHOT_MONTH >= TO_DATE(?)
        AND SNAPSHOT_MONTH < TO_DATE(?)
        ${foundationFilter}
      GROUP BY SNAPSHOT_MONTH
      ORDER BY SNAPSHOT_MONTH ASC
    `;

      const [overviewResult, platformResult, trendResult] = await Promise.all([
        this.snowflakeService.execute<{ TOTAL_FOLLOWERS: number; PLATFORMS_ACTIVE: number; FOLLOWER_GROWTH_PCT: number | null }>(overviewQuery, [
          ...foundationParams,
        ]),
        this.snowflakeService.execute<{
          PLATFORM_NAME: string;
          FOLLOWERS: number;
          ENGAGEMENT_RATE_PCT: number | null;
          POSTS_30D: number;
          IMPRESSIONS: number;
        }>(platformQuery, [...foundationParams]),
        this.snowflakeService.execute<{ SNAPSHOT_MONTH: string; TOTAL_FOLLOWERS: number }>(trendQuery, [
          resolved.startDate,
          resolved.endDate,
          ...foundationParams,
        ]),
      ]);

      if (overviewResult.rows.length === 0) {
        return { totalFollowers: 0, totalPlatforms: 0, changePercentage: 0, trend: 'up', platforms: [], monthlyData: [] };
      }

      const overview = overviewResult.rows[0];
      const totalFollowers = overview.TOTAL_FOLLOWERS ?? 0;
      const totalPlatforms = overview.PLATFORMS_ACTIVE ?? 0;
      const changePercentage = Math.round((overview.FOLLOWER_GROWTH_PCT ?? 0) * 10) / 10;

      const platforms = platformResult.rows.map((row) => ({
        platform: row.PLATFORM_NAME,
        followers: row.FOLLOWERS ?? 0,
        engagementRate: row.ENGAGEMENT_RATE_PCT ?? 0,
        postsLast30Days: row.POSTS_30D ?? 0,
        impressions: row.IMPRESSIONS ?? 0,
      }));

      const monthlyData = trendResult.rows.map((row) => {
        const date = new Date(row.SNAPSHOT_MONTH);
        return {
          // timeZone: 'UTC' is load-bearing: the drawer parses this label back
          // into a calendar ordinal for its streak-freshness check, and a
          // non-UTC server would shift UTC-midnight month starts into the
          // prior month's label.
          month: date.toLocaleDateString('en-US', { month: 'short', year: 'numeric', timeZone: 'UTC' }),
          totalFollowers: row.TOTAL_FOLLOWERS ?? 0,
        };
      });

      return {
        totalFollowers,
        totalPlatforms,
        changePercentage,
        trend: changePercentage >= 0 ? 'up' : 'down',
        platforms,
        monthlyData,
      };
    } catch (error) {
      logger.warning(undefined, 'get_social_media', 'Failed to fetch social media data, returning defaults', {
        foundation_slug: foundationSlug,
        err: error,
      });
      return {
        totalFollowers: 0,
        totalPlatforms: 0,
        changePercentage: 0,
        trend: 'up',
        platforms: [],
        monthlyData: [],
      };
    }
  }

  /** Fetches monthly social media metrics grouped by platform for the given year. Aggregates across all foundations when slug is `tlf`. */
  public async getSocialMediaMonthly(foundationSlug: string, year: number): Promise<SocialMediaMonthlyResponse> {
    logger.debug(undefined, 'get_social_media_monthly', 'Fetching social media monthly data from Snowflake', {
      foundation_slug: foundationSlug,
      year,
    });

    try {
      const isUmbrella = foundationSlug === 'tlf';
      const foundationFilter = isUmbrella ? '' : 'AND FOUNDATION_SLUG = ?';
      const foundationParams = isUmbrella ? [] : [foundationSlug];

      const query = `
        SELECT
          PLATFORM_NAME,
          SNAPSHOT_MONTH,
          SUM(FOLLOWERS) AS FOLLOWERS,
          SUM(NEW_FOLLOWERS) AS NEW_FOLLOWERS,
          SUM(IMPRESSIONS) AS IMPRESSIONS,
          SUM(ENGAGEMENTS) AS ENGAGEMENTS,
          SUM(POSTS) AS POSTS
        FROM ANALYTICS.PLATINUM_LFX_ONE.SOCIAL_MEDIA_PLATFORM_MONTHLY
        WHERE SNAPSHOT_MONTH >= TO_DATE(?) AND SNAPSHOT_MONTH < TO_DATE(?)
          ${foundationFilter}
        GROUP BY PLATFORM_NAME, SNAPSHOT_MONTH
        ORDER BY PLATFORM_NAME, SNAPSHOT_MONTH ASC
      `;

      const result = await this.snowflakeService.execute<{
        PLATFORM_NAME: string;
        SNAPSHOT_MONTH: string | Date;
        FOLLOWERS: number;
        NEW_FOLLOWERS: number;
        IMPRESSIONS: number;
        ENGAGEMENTS: number;
        POSTS: number;
      }>(query, [`${year}-01-01`, `${year + 1}-01-01`, ...foundationParams]);

      const grouped = new Map<string, SocialMediaPlatformMonthlyRow[]>();

      for (const row of result.rows) {
        const isoDate = ProjectService.toIsoDate(row.SNAPSHOT_MONTH);
        if (!isoDate) continue;
        const month = isoDate.slice(0, 7);
        const impressions = Number(row.IMPRESSIONS) || 0;
        const engagements = Number(row.ENGAGEMENTS) || 0;

        const entry: SocialMediaPlatformMonthlyRow = {
          month,
          followers: Number(row.FOLLOWERS) || 0,
          newFollowers: Number(row.NEW_FOLLOWERS) || 0,
          impressions,
          engagementRate: impressions > 0 ? Math.round((engagements / impressions) * 1000) / 10 : 0,
          posts: Number(row.POSTS) || 0,
          momChangeFollowers: null,
        };

        if (!grouped.has(row.PLATFORM_NAME)) grouped.set(row.PLATFORM_NAME, []);
        grouped.get(row.PLATFORM_NAME)!.push(entry);
      }

      const platforms: SocialMediaPlatformMonthly[] = [];
      for (const [platform, months] of grouped) {
        for (const month of months) {
          month.momChangeFollowers = this.computeMomChangeByMonth(month, months);
        }
        platforms.push({ platform, months });
      }

      return { year, platforms };
    } catch (error) {
      logger.warning(undefined, 'get_social_media_monthly', 'Failed to fetch social media monthly data, returning empty', {
        foundation_slug: foundationSlug,
        year,
        err: error,
      });
      return { year, platforms: [] };
    }
  }

  // North Star Metrics Queries (ANALYTICS.PLATINUM_LFX_ONE.NORTH_STAR_* views)

  /**
   * Get member retention metrics from Snowflake
   * Queries ANALYTICS.PLATINUM_LFX_ONE.NORTH_STAR_MEMBER_RETENTION
   */
  public async getMemberRetention(foundationSlug: string): Promise<MemberRetentionResponse> {
    logger.debug(undefined, 'get_member_retention', 'Fetching member retention from Snowflake', { foundation_slug: foundationSlug });

    try {
      const isUmbrella = foundationSlug === 'tlf';
      const foundationParams = isUmbrella ? [] : [foundationSlug];

      const query = isUmbrella
        ? `
        SELECT
          MONTH_START_DATE,
          AVG(RENEWAL_RATE) AS RENEWAL_RATE,
          AVG(NET_REVENUE_RETENTION) AS NET_REVENUE_RETENTION,
          AVG(MOM_CHANGE_PERCENTAGE) AS MOM_CHANGE_PERCENTAGE
        FROM ANALYTICS.PLATINUM_LFX_ONE.NORTH_STAR_MEMBER_RETENTION
        GROUP BY MONTH_START_DATE
        ORDER BY MONTH_START_DATE DESC
        LIMIT 6
      `
        : `
        SELECT
          MONTH_START_DATE,
          RENEWAL_RATE,
          NET_REVENUE_RETENTION,
          MOM_CHANGE_PERCENTAGE
        FROM ANALYTICS.PLATINUM_LFX_ONE.NORTH_STAR_MEMBER_RETENTION
        WHERE FOUNDATION_SLUG = ?
        ORDER BY MONTH_START_DATE DESC
        LIMIT 6
      `;

      const result = await this.snowflakeService.execute<{
        MONTH_START_DATE: string;
        RENEWAL_RATE: number;
        NET_REVENUE_RETENTION: number;
        MOM_CHANGE_PERCENTAGE: number;
      }>(query, [...foundationParams]);

      if (result.rows.length === 0) {
        return {
          renewalRate: 0,
          netRevenueRetention: 0,
          changePercentage: 0,
          trend: 'up',
          target: 85,
          monthlyData: [],
        };
      }

      const latest = result.rows[0];
      const changePercentage = latest.MOM_CHANGE_PERCENTAGE ?? 0;

      const monthlyData: NorthStarMonthlyDataPoint[] = [...result.rows].reverse().map((row) => {
        const date = new Date(row.MONTH_START_DATE);
        return {
          month: date.toLocaleDateString('en-US', { month: 'short', year: 'numeric' }),
          value: row.RENEWAL_RATE ?? 0,
        };
      });

      return {
        renewalRate: latest.RENEWAL_RATE ?? 0,
        netRevenueRetention: latest.NET_REVENUE_RETENTION ?? 0,
        changePercentage,
        trend: changePercentage >= 0 ? 'up' : 'down',
        target: 85,
        monthlyData,
      };
    } catch (error) {
      logger.warning(undefined, 'get_member_retention', 'Failed to fetch member retention from Snowflake', {
        foundation_slug: foundationSlug,
        error: error instanceof Error ? error.message : 'Unknown error',
      });
      // Rethrow rather than returning a zero-filled body: a 200 carrying zeros is
      // indistinguishable from a genuine measurement, and the ED card's undefined guard
      // only fires on an HTTP error. Matches getEventGrowth/getBrandReach/getBrandHealth.
      // A genuine no-data result (rows.length === 0) still returns its zero shape above.
      throw error;
    }
  }

  /**
   * Get member acquisition metrics from Snowflake
   * Queries ANALYTICS.PLATINUM_LFX_ONE.NORTH_STAR_MEMBER_ACQUISITION
   */
  public async getMemberAcquisition(foundationSlug: string): Promise<MemberAcquisitionResponse> {
    logger.debug(undefined, 'get_member_acquisition', 'Fetching member acquisition from Snowflake', { foundation_slug: foundationSlug });

    const defaultResponse: MemberAcquisitionResponse = {
      totalMembers: 0,
      totalMembersMonthlyData: [],
      totalMembersMonthlyLabels: [],
      newMembersThisQuarter: 0,
      newMemberRevenue: 0,
      changePercentage: 0,
      trend: 'up',
      quarterlyData: [],
    };

    try {
      const isUmbrella = foundationSlug === 'tlf';
      const foundationParams = isUmbrella ? [] : [foundationSlug];

      const acquisitionQuery = isUmbrella
        ? `
        SELECT
          QUARTER_START_DATE,
          QUARTER_LABEL,
          SUM(NEW_MEMBERS) AS NEW_MEMBERS,
          SUM(NEW_MEMBER_REVENUE) AS NEW_MEMBER_REVENUE,
          AVG(QOQ_CHANGE_PERCENTAGE) AS QOQ_CHANGE_PERCENTAGE
        FROM ANALYTICS.PLATINUM_LFX_ONE.NORTH_STAR_MEMBER_ACQUISITION
        GROUP BY QUARTER_START_DATE, QUARTER_LABEL
        ORDER BY QUARTER_START_DATE DESC
        LIMIT 8
      `
        : `
        SELECT
          QUARTER_START_DATE,
          QUARTER_LABEL,
          NEW_MEMBERS,
          NEW_MEMBER_REVENUE,
          QOQ_CHANGE_PERCENTAGE
        FROM ANALYTICS.PLATINUM_LFX_ONE.NORTH_STAR_MEMBER_ACQUISITION
        WHERE FOUNDATION_SLUG = ?
        ORDER BY QUARTER_START_DATE DESC
        LIMIT 8
      `;

      // Run both queries in parallel since they're independent
      const [totalMembersData, result] = await Promise.all([
        this.getFoundationTotalMembers(foundationSlug),
        this.snowflakeService.execute<{
          QUARTER_START_DATE: string;
          QUARTER_LABEL: string;
          NEW_MEMBERS: number;
          NEW_MEMBER_REVENUE: number;
          QOQ_CHANGE_PERCENTAGE: number;
        }>(acquisitionQuery, [...foundationParams]),
      ]);

      if (result.rows.length === 0) {
        return {
          ...defaultResponse,
          totalMembers: totalMembersData.totalMembers,
          totalMembersMonthlyData: totalMembersData.monthlyData,
          totalMembersMonthlyLabels: totalMembersData.monthlyLabels,
        };
      }

      const latest = result.rows[0];
      const changePercentage = latest.QOQ_CHANGE_PERCENTAGE ?? 0;

      const quarterlyData = [...result.rows].reverse().map((row) => ({
        quarter: row.QUARTER_LABEL ?? '',
        newMembers: row.NEW_MEMBERS ?? 0,
        revenue: row.NEW_MEMBER_REVENUE ?? 0,
      }));

      return {
        totalMembers: totalMembersData.totalMembers,
        totalMembersMonthlyData: totalMembersData.monthlyData,
        totalMembersMonthlyLabels: totalMembersData.monthlyLabels,
        newMembersThisQuarter: latest.NEW_MEMBERS ?? 0,
        newMemberRevenue: latest.NEW_MEMBER_REVENUE ?? 0,
        changePercentage,
        trend: changePercentage >= 0 ? 'up' : 'down',
        quarterlyData,
      };
    } catch (error) {
      logger.warning(undefined, 'get_member_acquisition', 'Failed to fetch member acquisition from Snowflake', {
        foundation_slug: foundationSlug,
        error: error instanceof Error ? error.message : 'Unknown error',
      });
      // Rethrow rather than returning a zero-filled body: a 200 carrying zeros is
      // indistinguishable from a genuine measurement, and the ED card's undefined guard
      // only fires on an HTTP error. Matches getEventGrowth/getBrandReach/getBrandHealth.
      // A genuine no-data result (rows.length === 0) still returns its zero shape above.
      throw error;
    }
  }

  /**
   * Get engaged community size metrics from Snowflake
   * Queries ANALYTICS.PLATINUM_LFX_ONE.NORTH_STAR_ENGAGED_COMMUNITY
   */
  public async getEngagedCommunity(foundationSlug: string): Promise<EngagedCommunitySizeResponse> {
    logger.debug(undefined, 'get_engaged_community', 'Fetching engaged community from Snowflake', { foundation_slug: foundationSlug });

    try {
      const isUmbrella = foundationSlug === 'tlf';
      const foundationParams = isUmbrella ? [] : [foundationSlug];

      const query = isUmbrella
        ? `
        SELECT
          MONTH_START_DATE,
          SUM(NEWSLETTER_SUBSCRIBERS) AS NEWSLETTER_SUBSCRIBERS,
          SUM(COMMUNITY_MEMBERS) AS COMMUNITY_MEMBERS,
          SUM(WORKING_GROUP_MEMBERS) AS WORKING_GROUP_MEMBERS,
          SUM(CERTIFIED_INDIVIDUALS) AS CERTIFIED_INDIVIDUALS,
          SUM(WEB_VISITORS) AS WEB_VISITORS,
          SUM(CODE_CONTRIBUTORS) AS CODE_CONTRIBUTORS,
          SUM(TRAINING_ENROLLEES) AS TRAINING_ENROLLEES,
          SUM(TOTAL_ENGAGED_MEMBERS) AS TOTAL_ENGAGED_MEMBERS,
          AVG(MOM_CHANGE_PERCENTAGE) AS MOM_CHANGE_PERCENTAGE
        FROM ANALYTICS.PLATINUM_LFX_ONE.NORTH_STAR_ENGAGED_COMMUNITY
        GROUP BY MONTH_START_DATE
        ORDER BY MONTH_START_DATE DESC
        LIMIT 6
      `
        : `
        SELECT
          MONTH_START_DATE,
          NEWSLETTER_SUBSCRIBERS,
          COMMUNITY_MEMBERS,
          WORKING_GROUP_MEMBERS,
          CERTIFIED_INDIVIDUALS,
          WEB_VISITORS,
          CODE_CONTRIBUTORS,
          TRAINING_ENROLLEES,
          TOTAL_ENGAGED_MEMBERS,
          MOM_CHANGE_PERCENTAGE
        FROM ANALYTICS.PLATINUM_LFX_ONE.NORTH_STAR_ENGAGED_COMMUNITY
        WHERE FOUNDATION_SLUG = ?
        ORDER BY MONTH_START_DATE DESC
        LIMIT 6
      `;

      const result = await this.snowflakeService.execute<{
        MONTH_START_DATE: string;
        NEWSLETTER_SUBSCRIBERS: number;
        COMMUNITY_MEMBERS: number;
        WORKING_GROUP_MEMBERS: number;
        CERTIFIED_INDIVIDUALS: number;
        WEB_VISITORS: number;
        CODE_CONTRIBUTORS: number;
        TRAINING_ENROLLEES: number;
        TOTAL_ENGAGED_MEMBERS: number;
        MOM_CHANGE_PERCENTAGE: number;
      }>(query, [...foundationParams]);

      if (result.rows.length === 0) {
        return {
          totalMembers: 0,
          changePercentage: 0,
          trend: 'up',
          breakdown: {
            newsletterSubscribers: 0,
            communityMembers: 0,
            workingGroupMembers: 0,
            certifiedIndividuals: 0,
            webVisitors: 0,
            codeContributors: 0,
            trainingEnrollees: 0,
          },
          monthlyData: [],
        };
      }

      const latest = result.rows[0];

      // Server-side recompute: newsletter subscribers are excluded from totals and MoM
      // because the data is unreliable, but we still return the raw value in the breakdown
      // for optional display. Sum the 6 reliable channels for totals and MoM change.
      const sumSegments = (row: (typeof result.rows)[0]) =>
        (row.COMMUNITY_MEMBERS ?? 0) +
        (row.WORKING_GROUP_MEMBERS ?? 0) +
        (row.CERTIFIED_INDIVIDUALS ?? 0) +
        (row.WEB_VISITORS ?? 0) +
        (row.CODE_CONTRIBUTORS ?? 0) +
        (row.TRAINING_ENROLLEES ?? 0);

      const currentTotal = sumSegments(latest);
      let changePercentage = 0;
      if (result.rows.length >= 2) {
        const previousTotal = sumSegments(result.rows[1]);
        if (previousTotal > 0) {
          changePercentage = Number((((currentTotal - previousTotal) / previousTotal) * 100).toFixed(2));
        }
      }

      const monthlyData: NorthStarMonthlyDataPoint[] = [...result.rows].reverse().map((row) => {
        const date = new Date(row.MONTH_START_DATE);
        return {
          month: date.toLocaleDateString('en-US', { month: 'short', year: 'numeric' }),
          value: sumSegments(row),
        };
      });

      return {
        totalMembers: currentTotal,
        changePercentage,
        trend: changePercentage >= 0 ? 'up' : 'down',
        breakdown: {
          newsletterSubscribers: latest.NEWSLETTER_SUBSCRIBERS ?? 0,
          communityMembers: latest.COMMUNITY_MEMBERS ?? 0,
          workingGroupMembers: latest.WORKING_GROUP_MEMBERS ?? 0,
          certifiedIndividuals: latest.CERTIFIED_INDIVIDUALS ?? 0,
          webVisitors: latest.WEB_VISITORS ?? 0,
          codeContributors: latest.CODE_CONTRIBUTORS ?? 0,
          trainingEnrollees: latest.TRAINING_ENROLLEES ?? 0,
        },
        monthlyData,
      };
    } catch (error) {
      logger.warning(undefined, 'get_engaged_community', 'Failed to fetch engaged community from Snowflake', {
        foundation_slug: foundationSlug,
        error: error instanceof Error ? error.message : 'Unknown error',
      });
      // Rethrow rather than returning a zero-filled body: a 200 carrying zeros is
      // indistinguishable from a genuine measurement, and the ED card's undefined guard
      // only fires on an HTTP error. Matches getEventGrowth/getBrandReach/getBrandHealth.
      // A genuine no-data result (rows.length === 0) still returns its zero shape above.
      throw error;
    }
  }

  /**
   * Get flywheel conversion rate metrics from Snowflake
   * Queries ANALYTICS.PLATINUM_LFX_ONE.NORTH_STAR_FLYWHEEL_CONVERSION
   */
  public async getFlywheelConversion(foundationSlug: string): Promise<FlywheelConversionResponse> {
    logger.debug(undefined, 'get_flywheel_conversion', 'Fetching flywheel conversion from Snowflake', { foundation_slug: foundationSlug });

    const emptyReengagement = {
      totalReengaged: 0,
      reengagementRate: 0,
      reengagementMomChange: 0,
      reengagedToNewsletter: 0,
      reengagedToCommunity: 0,
      reengagedToWorkingGroup: 0,
      reengagedToTraining: 0,
      reengagedToCode: 0,
      reengagedToWeb: 0,
    };

    try {
      // TLF is the umbrella — aggregate raw counts across all foundations, then recompute rates.
      // Otherwise scope to the single foundation and use precomputed rates.
      const isUmbrella = foundationSlug === 'tlf';
      const query = isUmbrella
        ? `
        SELECT
          MONTH_START_DATE,
          SUM(EVENT_ATTENDEES) AS EVENT_ATTENDEES,
          SUM(TOTAL_CONVERTED) AS TOTAL_CONVERTED,
          SUM(TOTAL_REENGAGED) AS TOTAL_REENGAGED,
          SUM(CONVERTED_TO_NEWSLETTER) AS CONVERTED_TO_NEWSLETTER,
          SUM(CONVERTED_TO_COMMUNITY) AS CONVERTED_TO_COMMUNITY,
          SUM(CONVERTED_TO_WORKING_GROUP) AS CONVERTED_TO_WORKING_GROUP,
          SUM(CONVERTED_TO_TRAINING) AS CONVERTED_TO_TRAINING,
          SUM(CONVERTED_TO_CODE) AS CONVERTED_TO_CODE,
          SUM(CONVERTED_TO_WEB) AS CONVERTED_TO_WEB,
          SUM(REENGAGED_TO_NEWSLETTER) AS REENGAGED_TO_NEWSLETTER,
          SUM(REENGAGED_TO_COMMUNITY) AS REENGAGED_TO_COMMUNITY,
          SUM(REENGAGED_TO_WORKING_GROUP) AS REENGAGED_TO_WORKING_GROUP,
          SUM(REENGAGED_TO_TRAINING) AS REENGAGED_TO_TRAINING,
          SUM(REENGAGED_TO_CODE) AS REENGAGED_TO_CODE,
          SUM(REENGAGED_TO_WEB) AS REENGAGED_TO_WEB
        FROM ANALYTICS.PLATINUM_LFX_ONE.NORTH_STAR_FLYWHEEL_CONVERSION
        GROUP BY MONTH_START_DATE
        ORDER BY MONTH_START_DATE DESC
        LIMIT 6
      `
        : `
        SELECT
          MONTH_START_DATE,
          EVENT_ATTENDEES,
          TOTAL_CONVERTED,
          TOTAL_REENGAGED,
          CONVERTED_TO_NEWSLETTER,
          CONVERTED_TO_COMMUNITY,
          CONVERTED_TO_WORKING_GROUP,
          CONVERTED_TO_TRAINING,
          CONVERTED_TO_CODE,
          CONVERTED_TO_WEB,
          REENGAGED_TO_NEWSLETTER,
          REENGAGED_TO_COMMUNITY,
          REENGAGED_TO_WORKING_GROUP,
          REENGAGED_TO_TRAINING,
          REENGAGED_TO_CODE,
          REENGAGED_TO_WEB
        FROM ANALYTICS.PLATINUM_LFX_ONE.NORTH_STAR_FLYWHEEL_CONVERSION
        WHERE FOUNDATION_SLUG = ?
        ORDER BY MONTH_START_DATE DESC
        LIMIT 6
      `;

      const result = await this.snowflakeService.execute<{
        MONTH_START_DATE: string;
        EVENT_ATTENDEES: number;
        TOTAL_CONVERTED: number;
        TOTAL_REENGAGED: number;
        CONVERTED_TO_NEWSLETTER: number;
        CONVERTED_TO_COMMUNITY: number;
        CONVERTED_TO_WORKING_GROUP: number;
        CONVERTED_TO_TRAINING: number;
        CONVERTED_TO_CODE: number;
        CONVERTED_TO_WEB: number;
        REENGAGED_TO_NEWSLETTER: number;
        REENGAGED_TO_COMMUNITY: number;
        REENGAGED_TO_WORKING_GROUP: number;
        REENGAGED_TO_TRAINING: number;
        REENGAGED_TO_CODE: number;
        REENGAGED_TO_WEB: number;
      }>(query, isUmbrella ? [] : [foundationSlug]);

      if (result.rows.length === 0) {
        return {
          conversionRate: 0,
          changePercentage: 0,
          trend: 'up',
          funnel: {
            eventAttendees: 0,
            convertedToNewsletter: 0,
            convertedToCommunity: 0,
            convertedToWorkingGroup: 0,
            convertedToTraining: 0,
            convertedToCode: 0,
            convertedToWeb: 0,
          },
          reengagement: emptyReengagement,
          monthlyData: [],
        };
      }

      const rate = (num: number, denom: number): number => (denom > 0 ? Number(((num / denom) * 100).toFixed(2)) : 0);

      // Compute rates per row (supports both umbrella SUMs and single-foundation counts)
      const rows = result.rows.map((row) => {
        const attendees = row.EVENT_ATTENDEES ?? 0;
        return {
          ...row,
          CONVERSION_RATE: rate(row.TOTAL_CONVERTED ?? 0, attendees),
          REENGAGEMENT_RATE: rate(row.TOTAL_REENGAGED ?? 0, attendees),
        };
      });

      const latest = rows[0];
      const prior = rows[1];
      const changePercentage = prior ? Number((latest.CONVERSION_RATE - prior.CONVERSION_RATE).toFixed(2)) : 0;
      const reengagementMomChange = prior ? Number((latest.REENGAGEMENT_RATE - prior.REENGAGEMENT_RATE).toFixed(2)) : 0;

      // monthlyData.value = absolute re-engaged count.
      // Rate was misleading — denominator (event attendees) spikes during big events,
      // making re-engagement look like it collapses when we're actually acquiring new audiences.
      const monthlyData: NorthStarMonthlyDataPoint[] = [...rows].reverse().map((row) => {
        const date = new Date(row.MONTH_START_DATE);
        return {
          month: date.toLocaleDateString('en-US', { month: 'short', year: 'numeric' }),
          value: row.TOTAL_REENGAGED ?? 0,
        };
      });

      return {
        conversionRate: latest.CONVERSION_RATE,
        changePercentage,
        trend: changePercentage >= 0 ? 'up' : 'down',
        funnel: {
          eventAttendees: latest.EVENT_ATTENDEES ?? 0,
          convertedToNewsletter: latest.CONVERTED_TO_NEWSLETTER ?? 0,
          convertedToCommunity: latest.CONVERTED_TO_COMMUNITY ?? 0,
          convertedToWorkingGroup: latest.CONVERTED_TO_WORKING_GROUP ?? 0,
          convertedToTraining: latest.CONVERTED_TO_TRAINING ?? 0,
          convertedToCode: latest.CONVERTED_TO_CODE ?? 0,
          convertedToWeb: latest.CONVERTED_TO_WEB ?? 0,
        },
        reengagement: {
          totalReengaged: latest.TOTAL_REENGAGED ?? 0,
          reengagementRate: latest.REENGAGEMENT_RATE,
          reengagementMomChange,
          reengagedToNewsletter: latest.REENGAGED_TO_NEWSLETTER ?? 0,
          reengagedToCommunity: latest.REENGAGED_TO_COMMUNITY ?? 0,
          reengagedToWorkingGroup: latest.REENGAGED_TO_WORKING_GROUP ?? 0,
          reengagedToTraining: latest.REENGAGED_TO_TRAINING ?? 0,
          reengagedToCode: latest.REENGAGED_TO_CODE ?? 0,
          reengagedToWeb: latest.REENGAGED_TO_WEB ?? 0,
        },
        monthlyData,
      };
    } catch (error) {
      logger.warning(undefined, 'get_flywheel_conversion', 'Failed to fetch flywheel conversion from Snowflake', {
        foundation_slug: foundationSlug,
        error: error instanceof Error ? error.message : 'Unknown error',
      });
      // Rethrow rather than returning a zero-filled body: a 200 carrying zeros is
      // indistinguishable from a genuine measurement, and the ED card's undefined guard
      // only fires on an HTTP error. Matches getEventGrowth/getBrandReach/getBrandHealth.
      // A genuine no-data result (rows.length === 0) still returns its zero shape above.
      throw error;
    }
  }

  /**
   * Get participating organizations summary for a foundation from Snowflake
   * Queries ANALYTICS.PLATINUM tables for membership counts and engagement classification.
   * Note: ENGAGEMENT_SCORES_BY_CLASSIFICATION only provides last-12-month engagement
   * classification, so engagement breakdown is only included for YTD. Non-YTD ranges
   * return zeroed engagement to avoid mismatching period-scoped counts with stale breakdown.
   * @param foundationSlug - Foundation slug used to resolve Snowflake PROJECT_ID via project_slug
   * @param range - Reporting range (default 'YTD')
   * @returns Participating orgs summary with member counts and engagement breakdown
   */
  public async getParticipatingOrgsSummary(foundationSlug: string, range: string = 'YTD'): Promise<ParticipatingOrgsSummaryResponse> {
    interface ParticipatingOrgsRow {
      PROJECT_ID: string;
      TOTAL_ACTIVE_ACCOUNTS: number;
      TOTAL_NEW_ACCOUNTS: number;
      HIGH_ENGAGEMENT: number;
      MED_ENGAGEMENT: number;
      LOW_ENGAGEMENT: number;
    }

    const VALID_RANGES = ['YTD', 'COMPLETED_YEAR', 'COMPLETED_YEAR_2', 'COMPLETED_YEAR_3', 'COMPLETED_YEAR_4'];
    const effectiveRange = VALID_RANGES.includes(range) ? range : 'YTD';
    const suffix = this.getRangeSuffix(effectiveRange);
    const includeEngagement = effectiveRange === 'YTD';

    const engagementJoin = includeEngagement
      ? `LEFT JOIN (
          SELECT
            esc.project_id,
            SUM(CASE WHEN esc.engagement_score_classification = 'Low' THEN esc.total_accounts ELSE 0 END) as LOW_ENGAGEMENT,
            SUM(CASE WHEN esc.engagement_score_classification = 'Medium' THEN esc.total_accounts ELSE 0 END) as MED_ENGAGEMENT,
            SUM(CASE WHEN esc.engagement_score_classification = 'High' THEN esc.total_accounts ELSE 0 END) as HIGH_ENGAGEMENT
          FROM ANALYTICS.PLATINUM.ENGAGEMENT_SCORES_BY_CLASSIFICATION esc
          INNER JOIN slug_resolve sr2 ON esc.project_id = sr2.project_id
          WHERE esc.is_member
          GROUP BY esc.project_id
        ) as e
        ON a.PROJECT_ID = e.PROJECT_ID`
      : '';

    const engagementSelect = includeEngagement
      ? `IFNULL(e.LOW_ENGAGEMENT, 0) as LOW_ENGAGEMENT,
        IFNULL(e.MED_ENGAGEMENT, 0) as MED_ENGAGEMENT,
        IFNULL(e.HIGH_ENGAGEMENT, 0) as HIGH_ENGAGEMENT`
      : `0 as LOW_ENGAGEMENT,
        0 as MED_ENGAGEMENT,
        0 as HIGH_ENGAGEMENT`;

    const query = `
      WITH slug_resolve AS (
        SELECT DISTINCT project_id
        FROM ANALYTICS.PLATINUM.ENGAGEMENT_SCORES_BY_CLASSIFICATION
        WHERE project_slug = ?
      )
      SELECT
        a.PROJECT_ID,
        IFNULL(a.total_active_accounts${suffix}, 0) as TOTAL_ACTIVE_ACCOUNTS,
        IFNULL(a.total_new_accounts${suffix}, 0) as TOTAL_NEW_ACCOUNTS,
        ${engagementSelect}
      FROM ANALYTICS.PLATINUM.MEMBERSHIP_OVERALL_ACCOUNTS as a
      INNER JOIN slug_resolve sr ON a.PROJECT_ID = sr.project_id
      ${engagementJoin}
      LIMIT 1
    `;

    const result = await this.snowflakeService.execute<ParticipatingOrgsRow>(query, [foundationSlug]);

    if (!result.rows || result.rows.length === 0) {
      return {
        projectId: '',
        totalActiveMembers: 0,
        totalNewMembers: 0,
        highEngagement: 0,
        medEngagement: 0,
        lowEngagement: 0,
      };
    }

    const row = result.rows[0];
    return {
      projectId: row.PROJECT_ID ?? '',
      totalActiveMembers: row.TOTAL_ACTIVE_ACCOUNTS ?? 0,
      totalNewMembers: row.TOTAL_NEW_ACCOUNTS ?? 0,
      highEngagement: row.HIGH_ENGAGEMENT ?? 0,
      medEngagement: row.MED_ENGAGEMENT ?? 0,
      lowEngagement: row.LOW_ENGAGEMENT ?? 0,
    };
  }

  /**
   * Get NPS summary for a foundation from Snowflake
   * SQL aligned with lfx-pcc SurveyQueriesService.surveyResponseMetrics.
   * Resolves project_id from foundation slug via ENGAGEMENT_SCORES_BY_CLASSIFICATION CTE.
   * @param foundationSlug - Foundation slug used to resolve project_id
   * @param range - Reporting range (default 'YTD')
   * @returns NPS summary response with score, counts, and period label
   */
  public async getNpsSummary(foundationSlug: string, range: string = 'YTD'): Promise<NpsSummaryResponse> {
    interface NpsSummaryRow {
      PROJECT_ID: string;
      NPS_SCORE: number | null;
      PROMOTERS: number | null;
      PASSIVES: number | null;
      DETRACTORS: number | null;
      NON_RESPONSES: number | null;
      LAST_UPDATED: string | null;
      CHANGE_NPS_SCORE: number | null;
      EFFECTIVE_RANGE: string | null;
    }

    const requestedRange: HealthMetricsRange = isHealthMetricsRange(range) ? range : 'YTD';
    const startIdx = HEALTH_METRICS_RANGES.indexOf(requestedRange);
    const fallbackRanges = HEALTH_METRICS_RANGES.slice(startIdx);
    const fallbackSuffixes = fallbackRanges.map((r) => this.getRangeSuffix(r));

    // Build CASE WHEN blocks so every column reads from the same period.
    // The first suffix whose NPS score is non-null defines the effective range;
    // all other columns use the identical WHEN ordering so no period mixing occurs.
    const buildCaseWhen = (colPrefix: string): string =>
      fallbackRanges
        .map((_, i) => `WHEN sr.most_recent_nps_score${fallbackSuffixes[i]} IS NOT NULL THEN sr.${colPrefix}${fallbackSuffixes[i]}`)
        .join('\n        ');

    const rangeCases = fallbackRanges.map((r, i) => `WHEN sr.most_recent_nps_score${fallbackSuffixes[i]} IS NOT NULL THEN '${r}'`).join('\n        ');

    const query = `
      WITH slug_resolve AS (
        SELECT DISTINCT project_id
        FROM ANALYTICS.PLATINUM.ENGAGEMENT_SCORES_BY_CLASSIFICATION
        WHERE project_slug = ?
      )
      SELECT
        sr.project_id AS PROJECT_ID,
        CASE ${buildCaseWhen('most_recent_nps_score')} ELSE NULL END AS NPS_SCORE,
        CASE ${buildCaseWhen('most_recent_count_promoters')} ELSE NULL END AS PROMOTERS,
        CASE ${buildCaseWhen('most_recent_count_passives')} ELSE NULL END AS PASSIVES,
        CASE ${buildCaseWhen('most_recent_count_detractors')} ELSE NULL END AS DETRACTORS,
        CASE ${buildCaseWhen('most_recent_count_non_responses')} ELSE NULL END AS NON_RESPONSES,
        sr.last_updated AS LAST_UPDATED,
        CASE ${buildCaseWhen('nps_score_most_recent_to_previous_change')} ELSE NULL END AS CHANGE_NPS_SCORE,
        CASE
        ${rangeCases}
        ELSE NULL
        END AS EFFECTIVE_RANGE
      FROM ANALYTICS.PLATINUM.SURVEY_RESPONSES sr
      INNER JOIN slug_resolve s ON sr.project_id = s.project_id
      LIMIT 1
    `;

    const result = await this.snowflakeService.execute<NpsSummaryRow>(query, [foundationSlug]);

    if (!result.rows || result.rows.length === 0) {
      return {
        projectId: '',
        npsScore: 0,
        promoters: 0,
        passives: 0,
        detractors: 0,
        nonResponses: 0,
        responses: 0,
        lastUpdatedLabel: 'N/A',
        range: requestedRange,
        periodLabel: '',
      };
    }

    const row = result.rows[0];

    let lastUpdatedLabel = 'N/A';
    if (row.LAST_UPDATED) {
      const date = new Date(row.LAST_UPDATED);
      if (!isNaN(date.getTime())) {
        const quarter = Math.floor(date.getUTCMonth() / 3) + 1;
        lastUpdatedLabel = `Q${quarter} ${date.getUTCFullYear()}`;
      } else {
        lastUpdatedLabel = row.LAST_UPDATED;
      }
    }

    const resolvedRange = isHealthMetricsRange(row.EFFECTIVE_RANGE) ? row.EFFECTIVE_RANGE : null;

    let periodLabel = '';
    if (resolvedRange) {
      const year = getYearForRange(resolvedRange);
      periodLabel = resolvedRange === 'YTD' ? `YTD ${year}` : `FY ${year}`;
    }

    const promoters = row.PROMOTERS ?? 0;
    const passives = row.PASSIVES ?? 0;
    const detractors = row.DETRACTORS ?? 0;
    const nonResponses = row.NON_RESPONSES ?? 0;

    return {
      projectId: row.PROJECT_ID ?? '',
      npsScore: row.NPS_SCORE ?? 0,
      promoters,
      passives,
      detractors,
      nonResponses,
      responses: promoters + passives + detractors + nonResponses,
      lastUpdatedLabel,
      range: resolvedRange ?? requestedRange,
      periodLabel,
      changeNpsScore: row.CHANGE_NPS_SCORE ?? 0,
    };
  }

  /**
   * Get consolidated membership churn per tier summary for a foundation from Snowflake.
   * SQL semantics aligned with lfx-pcc MembershipQueriesService:
   *  - Headline churn rate: project-level DIV0NULL(SUM(total_churned_accounts), SUM(membership_count))
   *  - Value lost / members lost: SUM across per-tier rows
   * Resolves project_id from foundation slug via ENGAGEMENT_SCORES_BY_CLASSIFICATION CTE.
   * @param foundationSlug - Foundation slug used to resolve project_id
   * @param range - Reporting range (default 'YTD')
   * @returns Consolidated churn summary with current period, optional previous year, and trend
   */
  public async getMembershipChurnPerTierSummary(foundationSlug: string, range: string = 'YTD'): Promise<MembershipChurnPerTierSummaryResponse> {
    interface ChurnSummaryRow {
      PROJECT_ID: string;
      CURRENT_CHURN_RATE_PCT: number | null;
      CURRENT_VALUE_LOST: number | null;
      CURRENT_MEMBERS_LOST: number | null;
      PREVIOUS_CHURN_RATE_PCT: number | null;
      PREVIOUS_VALUE_LOST: number | null;
      PREVIOUS_MEMBERS_LOST: number | null;
    }

    const VALID_RANGES = ['YTD', 'COMPLETED_YEAR', 'COMPLETED_YEAR_2', 'COMPLETED_YEAR_3', 'COMPLETED_YEAR_4'];
    const effectiveRange = VALID_RANGES.includes(range) ? range : 'YTD';

    const currentYearOffsetMap: Record<string, number> = {
      COMPLETED_YEAR: 2,
      COMPLETED_YEAR_2: 3,
      COMPLETED_YEAR_3: 4,
      COMPLETED_YEAR_4: 5,
    };
    const currentOffset = currentYearOffsetMap[effectiveRange] ?? 1;
    const currentYearPredicate = `EXTRACT(YEAR FROM year_start) = EXTRACT(YEAR FROM CURRENT_DATE()) - ${currentOffset}`;

    const previousYearOffsetMap: Record<string, number | null> = {
      COMPLETED_YEAR: 3,
      COMPLETED_YEAR_2: 4,
      COMPLETED_YEAR_3: 5,
      COMPLETED_YEAR_4: null,
    };
    const previousOffset = effectiveRange in previousYearOffsetMap ? previousYearOffsetMap[effectiveRange] : 2;
    const previousYearPredicate = previousOffset !== null ? `EXTRACT(YEAR FROM year_start) = EXTRACT(YEAR FROM CURRENT_DATE()) - ${previousOffset}` : null;

    const comparisonAvailable = previousYearPredicate !== null;

    const previousTotalCte = comparisonAvailable
      ? `previous_total AS (
          SELECT
            DIV0NULL(SUM(total_churned_accounts), SUM(membership_count)) AS TOTAL_CHURN_RATE
          FROM ANALYTICS.PLATINUM.MEMBERSHIP_CHURN
          WHERE project_id = (SELECT project_id FROM slug_resolve LIMIT 1)
            AND year_start IS NOT NULL
            AND ${previousYearPredicate}
            AND membership_tier IS NOT NULL
        ),
        previous_per_tier AS (
          SELECT
            IFNULL(SUM(membership_value_lost), 0) AS VALUE_LOST,
            IFNULL(SUM(total_churned_accounts), 0) AS MEMBERS_LOST
          FROM ANALYTICS.PLATINUM.MEMBERSHIP_CHURN
          WHERE project_id = (SELECT project_id FROM slug_resolve LIMIT 1)
            AND year_start IS NOT NULL
            AND ${previousYearPredicate}
            AND membership_tier IS NOT NULL
            AND membership_value_lost IS NOT NULL
        ),`
      : '';

    const previousSelectFields = comparisonAvailable
      ? `(SELECT ROUND(IFNULL(TOTAL_CHURN_RATE, 0) * 100, 1) FROM previous_total) AS PREVIOUS_CHURN_RATE_PCT,
         (SELECT VALUE_LOST FROM previous_per_tier) AS PREVIOUS_VALUE_LOST,
         (SELECT MEMBERS_LOST FROM previous_per_tier) AS PREVIOUS_MEMBERS_LOST`
      : `NULL AS PREVIOUS_CHURN_RATE_PCT,
         NULL AS PREVIOUS_VALUE_LOST,
         NULL AS PREVIOUS_MEMBERS_LOST`;

    const query = `
      WITH slug_resolve AS (
        SELECT DISTINCT project_id
        FROM ANALYTICS.PLATINUM.ENGAGEMENT_SCORES_BY_CLASSIFICATION
        WHERE project_slug = ?
      ),
      -- Associate Membership is included in churn-rate denominator to match the per-tier breakdown.
      -- Both headline and tier-level numbers now reconcile: SUM(tiers.valueLost) === headline.valueLost.
      current_total AS (
        SELECT
          DIV0NULL(SUM(total_churned_accounts), SUM(membership_count)) AS TOTAL_CHURN_RATE
        FROM ANALYTICS.PLATINUM.MEMBERSHIP_CHURN
        WHERE project_id = (SELECT project_id FROM slug_resolve LIMIT 1)
          AND year_start IS NOT NULL
          AND ${currentYearPredicate}
          AND membership_tier IS NOT NULL
      ),
      current_per_tier AS (
        SELECT
          IFNULL(SUM(membership_value_lost), 0) AS VALUE_LOST,
          IFNULL(SUM(total_churned_accounts), 0) AS MEMBERS_LOST
        FROM ANALYTICS.PLATINUM.MEMBERSHIP_CHURN
        WHERE project_id = (SELECT project_id FROM slug_resolve LIMIT 1)
          AND year_start IS NOT NULL
          AND ${currentYearPredicate}
          AND membership_tier IS NOT NULL
          AND membership_value_lost IS NOT NULL
      ),
      ${previousTotalCte}
      final AS (
        SELECT
          (SELECT project_id FROM slug_resolve LIMIT 1) AS PROJECT_ID,
          ROUND(IFNULL((SELECT TOTAL_CHURN_RATE FROM current_total), 0) * 100, 1) AS CURRENT_CHURN_RATE_PCT,
          (SELECT VALUE_LOST FROM current_per_tier) AS CURRENT_VALUE_LOST,
          (SELECT MEMBERS_LOST FROM current_per_tier) AS CURRENT_MEMBERS_LOST,
          ${previousSelectFields}
      )
      SELECT * FROM final
    `;

    interface TierRow {
      TIER: string;
      CHURN_RATE_PCT: number;
      VALUE_LOST: number;
      MEMBERS_LOST: number;
    }

    const tierQuery = `
      WITH slug_resolve AS (
        SELECT DISTINCT project_id
        FROM ANALYTICS.PLATINUM.ENGAGEMENT_SCORES_BY_CLASSIFICATION
        WHERE project_slug = ?
      )
      SELECT
        REPLACE(membership_tier, ' Membership', '') AS TIER,
        ROUND(DIV0NULL(SUM(total_churned_accounts), SUM(membership_count)) * 100, 1) AS CHURN_RATE_PCT,
        IFNULL(SUM(membership_value_lost), 0) AS VALUE_LOST,
        IFNULL(SUM(total_churned_accounts), 0) AS MEMBERS_LOST
      FROM ANALYTICS.PLATINUM.MEMBERSHIP_CHURN
      WHERE project_id = (SELECT project_id FROM slug_resolve LIMIT 1)
        AND year_start IS NOT NULL
        AND ${currentYearPredicate}
        AND membership_tier IS NOT NULL
      GROUP BY membership_tier
      ORDER BY
        CASE REPLACE(membership_tier, ' Membership', '')
          WHEN 'Platinum' THEN 1
          WHEN 'Gold'     THEN 2
          WHEN 'Silver'   THEN 3
          WHEN 'Associate' THEN 4
          ELSE 5
        END,
        TIER
    `;

    const [result, tierResult] = await Promise.all([
      this.snowflakeService.execute<ChurnSummaryRow>(query, [foundationSlug]),
      this.snowflakeService.execute<TierRow>(tierQuery, [foundationSlug]),
    ]);

    const tiers: MembershipChurnTierRow[] = (tierResult.rows ?? []).map((r) => ({
      tier: r.TIER,
      churnRatePct: r.CHURN_RATE_PCT ?? 0,
      valueLost: r.VALUE_LOST ?? 0,
      membersLost: r.MEMBERS_LOST ?? 0,
    }));

    const zeroDefault: MembershipChurnPerTierSummaryResponse = {
      projectId: '',
      range: effectiveRange,
      comparisonAvailable,
      currentPeriod: { churnRatePct: 0, valueLost: 0, membersLost: 0 },
      previousYear: comparisonAvailable ? { churnRatePct: 0, valueLost: 0, membersLost: 0 } : null,
      trend: null,
      tiers,
    };

    if (!result.rows || result.rows.length === 0) {
      return zeroDefault;
    }

    const row = result.rows[0];
    if (!row.PROJECT_ID) {
      return zeroDefault;
    }

    const currentPeriod = {
      churnRatePct: row.CURRENT_CHURN_RATE_PCT ?? 0,
      valueLost: row.CURRENT_VALUE_LOST ?? 0,
      membersLost: row.CURRENT_MEMBERS_LOST ?? 0,
    };

    let previousYear = null;
    let trend = null;

    if (comparisonAvailable) {
      previousYear = {
        churnRatePct: row.PREVIOUS_CHURN_RATE_PCT ?? 0,
        valueLost: row.PREVIOUS_VALUE_LOST ?? 0,
        membersLost: row.PREVIOUS_MEMBERS_LOST ?? 0,
      };

      if (previousYear.membersLost > 0 && currentPeriod.membersLost > 0) {
        const multiplier = Math.round((currentPeriod.membersLost / previousYear.membersLost) * 10) / 10;
        if (isFinite(multiplier) && multiplier !== 1) {
          trend = {
            direction: (currentPeriod.membersLost > previousYear.membersLost ? 'up' : 'down') as 'up' | 'down',
            multiplier,
            basis: 'membersLost' as const,
          };
        }
      }
    }

    return {
      projectId: row.PROJECT_ID,
      range: effectiveRange,
      comparisonAvailable,
      currentPeriod,
      previousYear,
      trend,
      tiers,
    };
  }

  /**
   * Get outstanding balance summary for a foundation from Snowflake.
   * Two logical reads from ANALYTICS.PLATINUM.CHURN_RISK:
   *  1. Overview row (churn_risk IS NULL) → headline balance and total members at risk
   *  2. Breakdown rows (churn_risk IS NOT NULL) → per-risk-bucket overdue amounts
   * Resolves project_id from foundation slug via ENGAGEMENT_SCORES_BY_CLASSIFICATION CTE.
   * @param foundationSlug - Foundation slug used to resolve project_id
   * @returns Outstanding balance summary with risk breakdown
   */
  public async getOutstandingBalanceSummary(foundationSlug: string): Promise<OutstandingBalanceSummaryResponse> {
    interface OverviewRow {
      PROJECT_ID: string;
      OUTSTANDING_BALANCE: number | null;
      MEMBERS_AT_RISK_OF_CHURN: number | null;
    }

    interface BreakdownRow {
      CHURN_RISK: string;
      OUTSTANDING_BALANCE: number | null;
      MEMBERS_AT_RISK_OF_CHURN: number | null;
    }

    const overviewQuery = `
      WITH slug_resolve AS (
        SELECT DISTINCT project_id
        FROM ANALYTICS.PLATINUM.ENGAGEMENT_SCORES_BY_CLASSIFICATION
        WHERE project_slug = ?
      )
      SELECT
        cr.project_id AS PROJECT_ID,
        IFNULL(cr.outstanding_balance, 0) AS OUTSTANDING_BALANCE,
        IFNULL(cr.members_at_risk_of_churn, 0) AS MEMBERS_AT_RISK_OF_CHURN
      FROM ANALYTICS.PLATINUM.CHURN_RISK cr
      INNER JOIN slug_resolve sr ON cr.project_id = sr.project_id
      WHERE cr.churn_risk IS NULL
      LIMIT 1
    `;

    const breakdownQuery = `
      WITH slug_resolve AS (
        SELECT DISTINCT project_id
        FROM ANALYTICS.PLATINUM.ENGAGEMENT_SCORES_BY_CLASSIFICATION
        WHERE project_slug = ?
      )
      SELECT
        cr.churn_risk AS CHURN_RISK,
        IFNULL(cr.outstanding_balance, 0) AS OUTSTANDING_BALANCE,
        IFNULL(cr.members_at_risk_of_churn, 0) AS MEMBERS_AT_RISK_OF_CHURN
      FROM ANALYTICS.PLATINUM.CHURN_RISK cr
      INNER JOIN slug_resolve sr ON cr.project_id = sr.project_id
      WHERE cr.churn_risk IS NOT NULL
    `;

    const [overviewResult, breakdownResult] = await Promise.all([
      this.snowflakeService.execute<OverviewRow>(overviewQuery, [foundationSlug]),
      this.snowflakeService.execute<BreakdownRow>(breakdownQuery, [foundationSlug]),
    ]);

    const overviewRow = overviewResult.rows?.[0];
    const resolvedProjectId = overviewRow?.PROJECT_ID ?? '';

    const defaultResponse: OutstandingBalanceSummaryResponse = {
      projectId: resolvedProjectId,
      totalOutstandingBalance: 0,
      totalMembersAtRisk: 0,
      primaryRiskLevel: null,
      primaryRiskAmount: 0,
      overdueBreakdown: {
        medium: { riskLevel: 'Medium', overdueRangeLabel: '60-89', outstandingBalance: 0, membersAtRisk: 0 },
        high: { riskLevel: 'High', overdueRangeLabel: '90+', outstandingBalance: 0, membersAtRisk: 0 },
      },
    };

    if (!overviewRow) {
      return defaultResponse;
    }

    const totalOutstandingBalance = overviewRow.OUTSTANDING_BALANCE ?? 0;
    const totalMembersAtRisk = overviewRow.MEMBERS_AT_RISK_OF_CHURN ?? 0;

    const mediumBucket = { ...defaultResponse.overdueBreakdown.medium };
    const highBucket = { ...defaultResponse.overdueBreakdown.high };

    if (breakdownResult.rows) {
      for (const row of breakdownResult.rows) {
        if (row.CHURN_RISK === 'Medium') {
          mediumBucket.outstandingBalance = row.OUTSTANDING_BALANCE ?? 0;
          mediumBucket.membersAtRisk = row.MEMBERS_AT_RISK_OF_CHURN ?? 0;
        } else if (row.CHURN_RISK === 'High') {
          highBucket.outstandingBalance = row.OUTSTANDING_BALANCE ?? 0;
          highBucket.membersAtRisk = row.MEMBERS_AT_RISK_OF_CHURN ?? 0;
        }
      }
    }

    let primaryRiskLevel: 'High' | 'Medium' | null = null;
    let primaryRiskAmount = 0;
    if (highBucket.outstandingBalance > 0) {
      primaryRiskLevel = 'High';
      primaryRiskAmount = highBucket.outstandingBalance;
    } else if (mediumBucket.outstandingBalance > 0) {
      primaryRiskLevel = 'Medium';
      primaryRiskAmount = mediumBucket.outstandingBalance;
    }

    return {
      projectId: resolvedProjectId,
      totalOutstandingBalance,
      totalMembersAtRisk,
      primaryRiskLevel,
      primaryRiskAmount,
      overdueBreakdown: {
        medium: mediumBucket,
        high: highBucket,
      },
    };
  }

  /**
   * Get events summary for a foundation from Snowflake
   * Three reads: overview (total events + change), sponsorship SUM, goal MAX.
   * Resolves project_id from foundation slug via ENGAGEMENT_SCORES_BY_CLASSIFICATION CTE.
   * @param foundationSlug - Foundation slug used to resolve project_id
   * @returns Events summary response with total events, change, sponsorship, and goal
   */
  public async getEventsSummary(foundationSlug: string, range: string = 'YTD'): Promise<EventsSummaryResponse> {
    interface OverviewRow {
      PROJECT_ID: string;
      ALL_EVENTS: number;
      UPCOMING_EVENTS: number;
      PAST_EVENTS: number;
      EVENT_CHANGE: number;
      EVENT_COUNT_DIFF: number;
    }

    interface SponsorshipRow {
      SPONSORSHIP_REVENUE: number;
    }

    interface GoalRow {
      SPONSORSHIP_GOAL: number;
    }

    const VALID_RANGES = ['YTD', 'COMPLETED_YEAR', 'COMPLETED_YEAR_2', 'COMPLETED_YEAR_3', 'COMPLETED_YEAR_4'];
    const effectiveRange = VALID_RANGES.includes(range) ? range : 'YTD';
    const suffix = this.getRangeSuffix(effectiveRange);
    const goalSuffix = this.getRangeSuffix(effectiveRange, 'engagementScoresGoal');

    const comparisonMap = ProjectService.rangeSuffixMap['eventComparison'];
    const hasComparison = effectiveRange in comparisonMap;
    const comparisonSuffix = hasComparison ? comparisonMap[effectiveRange] : null;

    const upcomingCol = effectiveRange === 'YTD' ? `IFNULL(eo.UPCOMING_EVENTS${suffix}, 0)` : '0';

    const changeExpr = comparisonSuffix
      ? `CASE
          WHEN IFNULL(eo.EVENT_COUNT${comparisonSuffix}, 0) = 0 THEN 0
          ELSE (IFNULL(eo.EVENT_COUNT${suffix}, 0) - eo.EVENT_COUNT${comparisonSuffix})
               / NULLIF(eo.EVENT_COUNT${comparisonSuffix}, 0)
        END`
      : '0';

    const diffExpr = comparisonSuffix ? `IFNULL(eo.EVENT_COUNT${suffix}, 0) - IFNULL(eo.EVENT_COUNT${comparisonSuffix}, 0)` : '0';

    const overviewQuery = `
      WITH slug_resolve AS (
        SELECT DISTINCT project_id
        FROM ANALYTICS.PLATINUM.ENGAGEMENT_SCORES_BY_CLASSIFICATION
        WHERE project_slug = ?
      )
      SELECT
        eo.PROJECT_ID,
        IFNULL(eo.EVENT_COUNT${suffix}, 0) AS ALL_EVENTS,
        ${upcomingCol} AS UPCOMING_EVENTS,
        IFNULL(eo.PAST_EVENTS${suffix}, 0) AS PAST_EVENTS,
        ${changeExpr} AS EVENT_CHANGE,
        ${diffExpr} AS EVENT_COUNT_DIFF
      FROM ANALYTICS.PLATINUM.EVENT_OVERVIEW eo
      INNER JOIN slug_resolve sr ON eo.PROJECT_ID = sr.project_id
      LIMIT 1
    `;

    const sponsorshipQuery = `
      WITH slug_resolve AS (
        SELECT DISTINCT project_id
        FROM ANALYTICS.PLATINUM.ENGAGEMENT_SCORES_BY_CLASSIFICATION
        WHERE project_slug = ?
      )
      SELECT
        IFNULL(SUM(es.SPONSORSHIP_REVENUE${suffix}), 0) AS SPONSORSHIP_REVENUE
      FROM ANALYTICS.PLATINUM.EVENT_SPONSORSHIPS es
      INNER JOIN slug_resolve sr ON es.PROJECT_ID = sr.project_id
    `;

    const goalQuery = `
      WITH slug_resolve AS (
        SELECT DISTINCT project_id
        FROM ANALYTICS.PLATINUM.ENGAGEMENT_SCORES_BY_CLASSIFICATION
        WHERE project_slug = ?
      )
      SELECT
        IFNULL(MAX(eng.EVENT_SPONSORSHIPS${goalSuffix}_GOAL), 0) AS SPONSORSHIP_GOAL
      FROM ANALYTICS.PLATINUM.ENGAGEMENT_SCORES eng
      INNER JOIN slug_resolve sr ON eng.PROJECT_ID = sr.project_id
      WHERE eng.IS_MEMBER = TRUE
    `;

    const [overviewResult, sponsorshipResult, goalResult] = await Promise.all([
      this.snowflakeService.execute<OverviewRow>(overviewQuery, [foundationSlug]),
      this.snowflakeService.execute<SponsorshipRow>(sponsorshipQuery, [foundationSlug]),
      this.snowflakeService.execute<GoalRow>(goalQuery, [foundationSlug]),
    ]);

    const overviewRow = overviewResult.rows?.[0];
    const sponsorshipRow = sponsorshipResult.rows?.[0];
    const goalRow = goalResult.rows?.[0];

    const resolvedProjectId = overviewRow?.PROJECT_ID ?? '';
    const totalEvents = overviewRow?.ALL_EVENTS ?? 0;
    const upcomingEvents = overviewRow?.UPCOMING_EVENTS ?? 0;
    const pastEvents = overviewRow?.PAST_EVENTS ?? 0;
    const eventChange = overviewRow?.EVENT_CHANGE ?? 0;
    const eventCountDiff = overviewRow?.EVENT_COUNT_DIFF ?? 0;
    const sponsorshipRevenue = sponsorshipRow?.SPONSORSHIP_REVENUE ?? 0;
    const sponsorshipGoal = goalRow?.SPONSORSHIP_GOAL ?? 0;
    const sponsorshipProgressPct = sponsorshipGoal > 0 ? (sponsorshipRevenue / sponsorshipGoal) * 100 : 0;

    return {
      projectId: resolvedProjectId,
      totalEvents,
      upcomingEvents,
      pastEvents,
      eventChange,
      eventCountDiff,
      sponsorshipRevenue,
      sponsorshipGoal,
      sponsorshipProgressPct,
    };
  }

  /**
   * Get the foundation-wide Events Summary for the Marketing Impact Overview tab.
   *
   * Sourced from ANALYTICS.PLATINUM_LFX_ONE.MARKETING_EVENT_OVERVIEW (one row per project,
   * pre-computed period columns — no date-range filtering) plus MARKETING_EVENT_SPONSORSHIPS
   * for the sponsorship dollar total. The foundation rollup (children included) is baked into
   * the project spine, so a single row keyed on the resolved PROJECT_ID covers the foundation.
   *
   * The *_PERCENT_CHANGE_YTD columns carry the YoY deltas as fractions (0.52 = +52%), surfaced
   * unchanged as changeFraction.
   *
   * MARKETING_EVENT_OVERVIEW has no monthly grain, so a month-scoped period takes a different
   * path: events, registrations, and speakers are re-aggregated per event from
   * MARKETING_EVENT_REGISTRATIONS (which carries EVENT_START_DATE), and the metrics with no
   * per-event column — attendees, countries, organizations, sponsorship — come back null so the
   * UI dashes them instead of labelling a YTD rollup as a single month.
   */
  public async getEventsOverviewSummary(foundationSlug: string, period?: ResolvedPeriodRange): Promise<EventsOverviewSummaryResponse> {
    logger.debug(undefined, 'get_events_overview_summary', 'Fetching events overview summary from Snowflake', {
      foundation_slug: foundationSlug,
      period: period?.label,
    });

    // Only a month re-aggregates. YTD and trailing ranges fall through to MARKETING_EVENT_OVERVIEW,
    // whose columns are pre-aggregated year-to-date rollups with no date grain to filter on — a
    // trailing range cannot narrow them, so last-3/last-6 are served the YTD figures.
    //
    // That substitution is only honest because the caller labels it: `scope` below reports what was
    // actually served, and the section heading reads it rather than the picker, so a trailing
    // selection never renders under a "Last 3 months" title over year-to-date numbers.
    if (period && period.type === 'month') {
      return this.getEventsOverviewSummaryForMonth(foundationSlug, period);
    }

    interface OverviewRow {
      PROJECT_ID: string;
      REGISTRATIONS_COUNT: number;
      REGISTRATIONS_CHANGE: number | null;
      ATTENDEES_COUNT: number;
      ATTENDEES_CHANGE: number | null;
      SPEAKERS_COUNT: number;
      SPEAKERS_CHANGE: number | null;
      COUNTRIES_COUNT: number;
      COUNTRIES_CHANGE: number | null;
      COMPANIES_COUNT: number;
      COMPANIES_CHANGE: number | null;
      EVENT_COUNT: number;
    }

    interface SponsorshipRow {
      SPONSORSHIP_REVENUE: number;
    }

    // MARKETING_EVENT_OVERVIEW is one row per project; the *_PERCENT_CHANGE_YTD columns are
    // passed through as-is (fractions). COMPANIES maps to the "Organizations" tile.
    const overviewQuery = `
      WITH slug_resolve AS (
        SELECT DISTINCT project_id
        FROM ANALYTICS.PLATINUM.ENGAGEMENT_SCORES_BY_CLASSIFICATION
        WHERE project_slug = ?
      )
      SELECT
        eo.PROJECT_ID,
        IFNULL(eo.REGISTRATIONS_COUNT_YTD, 0) AS REGISTRATIONS_COUNT,
        eo.REGISTRATIONS_PERCENT_CHANGE_YTD AS REGISTRATIONS_CHANGE,
        IFNULL(eo.ATTENDEES_COUNT_YTD, 0) AS ATTENDEES_COUNT,
        eo.ATTENDEES_PERCENT_CHANGE_YTD AS ATTENDEES_CHANGE,
        IFNULL(eo.SPEAKERS_COUNT_YTD, 0) AS SPEAKERS_COUNT,
        eo.SPEAKERS_PERCENT_CHANGE_YTD AS SPEAKERS_CHANGE,
        IFNULL(eo.COUNTRIES_COUNT_YTD, 0) AS COUNTRIES_COUNT,
        eo.COUNTRIES_PERCENT_CHANGE_YTD AS COUNTRIES_CHANGE,
        IFNULL(eo.COMPANIES_COUNT_YTD, 0) AS COMPANIES_COUNT,
        eo.COMPANIES_PERCENT_CHANGE_YTD AS COMPANIES_CHANGE,
        IFNULL(eo.EVENT_COUNT_YTD, 0) AS EVENT_COUNT
      FROM ANALYTICS.PLATINUM_LFX_ONE.MARKETING_EVENT_OVERVIEW eo
      INNER JOIN slug_resolve sr ON eo.PROJECT_ID = sr.project_id
      LIMIT 1
    `;

    const sponsorshipQuery = `
      WITH slug_resolve AS (
        SELECT DISTINCT project_id
        FROM ANALYTICS.PLATINUM.ENGAGEMENT_SCORES_BY_CLASSIFICATION
        WHERE project_slug = ?
      )
      SELECT
        IFNULL(SUM(es.SPONSORSHIP_REVENUE_YTD), 0) AS SPONSORSHIP_REVENUE
      FROM ANALYTICS.PLATINUM_LFX_ONE.MARKETING_EVENT_SPONSORSHIPS es
      INNER JOIN slug_resolve sr ON es.PROJECT_ID = sr.project_id
    `;

    const [overviewResult, sponsorshipResult] = await Promise.all([
      this.snowflakeService.execute<OverviewRow>(overviewQuery, [foundationSlug]),
      this.snowflakeService.execute<SponsorshipRow>(sponsorshipQuery, [foundationSlug]),
    ]);

    const row = overviewResult.rows?.[0];
    const sponsorshipRow = sponsorshipResult.rows?.[0];

    if (!row) {
      logger.warning(undefined, 'get_events_overview_summary', 'No events overview row for foundation', { foundation_slug: foundationSlug });
    }

    const metric = (value: number | undefined, change: number | null | undefined): EventsOverviewMetric => ({
      value: value ?? 0,
      changeFraction: change ?? null,
    });

    return {
      projectId: row?.PROJECT_ID ?? '',
      // Trailing presets are served the YTD rollup, so this always reports 'ytd' here.
      scope: 'ytd' as const,
      registrations: metric(row?.REGISTRATIONS_COUNT, row?.REGISTRATIONS_CHANGE),
      attendees: metric(row?.ATTENDEES_COUNT, row?.ATTENDEES_CHANGE),
      speakers: metric(row?.SPEAKERS_COUNT, row?.SPEAKERS_CHANGE),
      countries: metric(row?.COUNTRIES_COUNT, row?.COUNTRIES_CHANGE),
      organizations: metric(row?.COMPANIES_COUNT, row?.COMPANIES_CHANGE),
      // MARKETING_EVENT_OVERVIEW has no EVENT_COUNT_PERCENT_CHANGE_YTD, so the
      // events tile shows a value with no YoY delta.
      events: metric(row?.EVENT_COUNT, null),
      // No YoY change is modeled for sponsorship revenue.
      sponsorship: metric(sponsorshipRow?.SPONSORSHIP_REVENUE, null),
    };
  }

  /**
   * Get the Event Roster for a foundation — one row per event with registration and
   * sponsorship actual-vs-goal, comparison rating, and CFP status.
   *
   * Sourced from ANALYTICS.PLATINUM_LFX_ONE.MARKETING_EVENT_REGISTRATIONS (per event) left
   * joined to sponsorship actuals aggregated from MARKETING_EVENT_SPONSORSHIPS_BY_TIER. A goal
   * of 0 means "no goal required" for that event (the UI renders no progress bar). Defaults to
   * upcoming events only; pass includePast to include past events too — bounded by the period
   * when one is supplied, so this is not necessarily the full history.
   *
   * A period narrows the roster to events *starting* inside it, but only together with
   * includePast — see `applyPeriod` below. The upcoming view is deliberately unbounded: an
   * upcoming event outside the selected month is still upcoming, and hiding it would make the
   * roster disagree with the attention strip beside it. With no period the query is unbounded
   * as well; there is no implicit default range.
   */
  public async getEventRoster(foundationSlug: string, includePast = false, period?: ResolvedPeriodRange): Promise<EventRosterResponse> {
    logger.debug(undefined, 'get_event_roster', 'Fetching event roster from Snowflake', {
      foundation_slug: foundationSlug,
      include_past: includePast,
      period: period?.label,
    });

    interface RosterRow {
      EVENT_ID: string;
      EVENT_NAME: string;
      START_DATE: string;
      EVENT_IS_PAST: boolean;
      EVENT_COUNTRY: string | null;
      EVENT_URL: string | null;
      REG_ACTUAL: number | null;
      REG_GOAL: number | null;
      SPON_ACTUAL: number;
      SPON_GOAL: number | null;
      VS_LY: number | null;
      COMP_SCORE: string | null;
      CFP_STATUS: string | null;
    }

    const pastFilter = includePast ? '' : 'AND r.EVENT_IS_PAST = FALSE';

    // The period scopes history only, and it must ADD past events rather than replace the roster.
    // Every month the picker offers has already ended, so a bare range predicate would also drop
    // every upcoming row — turning "Including past" into "past only", which is the opposite of
    // what the toggle says. Keeping the upcoming rows via an OR makes it additive.
    // Half-open range so an event starting on the first of the next month belongs to that month.
    // Binds come after the slug because slug_resolve holds the first placeholder.
    const applyPeriod = Boolean(period) && includePast;
    const periodFilter = applyPeriod ? 'AND (r.EVENT_IS_PAST = FALSE OR (r.EVENT_START_DATE >= TO_DATE(?) AND r.EVENT_START_DATE < TO_DATE(?)))' : '';
    const periodParams = applyPeriod && period ? [period.startDate, period.endDate] : [];

    const query = `
      WITH slug_resolve AS (
        SELECT DISTINCT project_id
        FROM ANALYTICS.PLATINUM.ENGAGEMENT_SCORES_BY_CLASSIFICATION
        WHERE project_slug = ?
      ),
      sponsorship AS (
        -- Scoped before the aggregate, not after: grouping every foundation's tier rows by
        -- EVENT_ID and joining the total onto an authorized roster would let an event id reused
        -- across projects fold another foundation's revenue into this one's figure. No id spans
        -- projects in the warehouse today, so this is correctness insurance rather than a live
        -- leak — but the query should not depend on that staying true.
        SELECT t.EVENT_ID, SUM(IFNULL(t.SPONSORSHIP_REV_ALL_TIME, 0)) AS SPON_ACTUAL
        FROM ANALYTICS.PLATINUM_LFX_ONE.MARKETING_EVENT_SPONSORSHIPS_BY_TIER t
        INNER JOIN slug_resolve sr ON t.PROJECT_ID = sr.project_id
        GROUP BY t.EVENT_ID
      )
      SELECT
        r.EVENT_ID,
        r.EVENT_NAME,
        TO_CHAR(r.EVENT_START_DATE, 'YYYY-MM-DD') AS START_DATE,
        r.EVENT_IS_PAST,
        r.EVENT_COUNTRY,
        r.EVENT_URL,
        r.COUNT_REGISTRATIONS_ALL_TIME AS REG_ACTUAL,
        r.EVENT_REGISTRATIONS_GOAL AS REG_GOAL,
        IFNULL(sp.SPON_ACTUAL, 0) AS SPON_ACTUAL,
        r.EVENT_SPONSORSHIP_REVENUE_GOAL AS SPON_GOAL,
        r.PERCENT_COMPARISON_TO_PREV_YEAR AS VS_LY,
        r.COMP_SCORE,
        r.CFP_STATUS
      FROM ANALYTICS.PLATINUM_LFX_ONE.MARKETING_EVENT_REGISTRATIONS r
      INNER JOIN slug_resolve sr ON r.PROJECT_ID = sr.project_id
      LEFT JOIN sponsorship sp ON r.EVENT_ID = sp.EVENT_ID
      WHERE 1 = 1 ${pastFilter} ${periodFilter}
      ORDER BY r.EVENT_START_DATE
    `;

    const result = await this.snowflakeService.execute<RosterRow>(query, [foundationSlug, ...periodParams]);

    const normalizeScore = (score: string | null): EventCompScore => {
      const s = (score ?? '').toLowerCase();
      return s === 'high' || s === 'medium' || s === 'low' ? s : 'unknown';
    };

    const events: EventRosterRow[] = result.rows.map((row) => ({
      eventId: row.EVENT_ID,
      eventName: row.EVENT_NAME,
      startDate: row.START_DATE,
      isPast: row.EVENT_IS_PAST,
      country: row.EVENT_COUNTRY ?? '',
      // normalizeToUrl prepends https:// to scheme-less DB URLs and drops unsafe/invalid ones,
      // matching how events.service.ts binds the same Snowflake column; '' keeps the non-null
      // contract. Without it a scheme-less value binds as a relative LFX One path.
      eventUrl: normalizeToUrl(row.EVENT_URL ?? '') ?? '',
      registrations: { actual: row.REG_ACTUAL ?? 0, goal: row.REG_GOAL ?? 0 },
      sponsorshipRevenue: { actual: row.SPON_ACTUAL ?? 0, goal: row.SPON_GOAL ?? 0 },
      vsLastYear: row.VS_LY,
      compScore: normalizeScore(row.COMP_SCORE),
      cfpStatus: row.CFP_STATUS ?? '',
    }));

    return { projectId: '', events };
  }

  /**
   * Get per-event detail for the roster drawer — event meta, registration/sponsorship
   * actual-vs-goal, comparison rating, and a sponsorship-by-tier breakdown.
   *
   * Meta comes from MARKETING_EVENT_REGISTRATIONS (one row per event) and the tier breakdown
   * from MARKETING_EVENT_SPONSORSHIPS_BY_TIER. No daily-pacing time-series exists in these
   * tables (that is PCC's prediction service); the drawer deep-links to eventUrl for pacing.
   */
  public async getEventDetail(eventId: string, foundationSlug: string): Promise<EventDetailResponse | null> {
    logger.debug(undefined, 'get_event_detail', 'Fetching event detail from Snowflake', {
      event_id: eventId,
      foundation_slug: foundationSlug,
    });

    interface EventRow {
      EVENT_ID: string;
      EVENT_NAME: string;
      START_DATE: string;
      EVENT_IS_PAST: boolean;
      EVENT_LOCATION: string | null;
      EVENT_CITY: string | null;
      EVENT_COUNTRY: string | null;
      EVENT_STATUS: string | null;
      EVENT_URL: string | null;
      REG_ACTUAL: number | null;
      REG_GOAL: number | null;
      REGREV_GOAL: number | null;
      SPON_GOAL: number | null;
      VS_LY: number | null;
      CREATED_LAST_YEAR: boolean | null;
      COMP_SCORE: string | null;
      CFP_STATUS: string | null;
    }

    interface TierRow {
      SPONSORSHIP_TIER: string | null;
      REVENUE: number;
      SPONSOR_COUNT: number;
    }

    interface ChannelRow {
      CHANNEL: string | null;
      SESSIONS: number;
      UNIQUE_VISITORS: number;
      REVENUE: number;
    }

    // Scoped by foundation as well as event id: the id alone carries no ownership, so without the
    // slug_resolve join any ED could read another foundation's event by guessing its id. A caller
    // asking for an event outside their foundation gets the same null as a nonexistent one.
    const eventQuery = `
      WITH slug_resolve AS (
        SELECT DISTINCT project_id
        FROM ANALYTICS.PLATINUM.ENGAGEMENT_SCORES_BY_CLASSIFICATION
        WHERE project_slug = ?
      )
      SELECT
        r.EVENT_ID,
        r.EVENT_NAME,
        TO_CHAR(r.EVENT_START_DATE, 'YYYY-MM-DD') AS START_DATE,
        r.EVENT_IS_PAST,
        r.EVENT_LOCATION,
        r.EVENT_CITY,
        r.EVENT_COUNTRY,
        r.EVENT_STATUS,
        r.EVENT_URL,
        r.COUNT_REGISTRATIONS_ALL_TIME AS REG_ACTUAL,
        r.EVENT_REGISTRATIONS_GOAL AS REG_GOAL,
        r.EVENT_REGISTRATION_REVENUE_GOAL AS REGREV_GOAL,
        r.EVENT_SPONSORSHIP_REVENUE_GOAL AS SPON_GOAL,
        r.PERCENT_COMPARISON_TO_PREV_YEAR AS VS_LY,
        r.EVENT_CREATED_LAST_YEAR AS CREATED_LAST_YEAR,
        r.COMP_SCORE,
        r.CFP_STATUS
      FROM ANALYTICS.PLATINUM_LFX_ONE.MARKETING_EVENT_REGISTRATIONS r
      INNER JOIN slug_resolve sr ON r.PROJECT_ID = sr.project_id
      WHERE r.EVENT_ID = ?
      LIMIT 1
    `;

    // SPONSORSHIP_TIER is free text, so NULL and '' both occur and would group separately while
    // mapping to the same client-side tier name — two rows with an identical track key, one of
    // which Angular drops. Collapse both to 'Other' before the GROUP BY so they sum into one row.
    // Scoped by foundation for the same reason as the event query — the tier breakdown is the
    // sponsorship revenue detail, so leaving it unscoped would leak the numbers the join above
    // protects.
    const tierQuery = `
      WITH slug_resolve AS (
        SELECT DISTINCT project_id
        FROM ANALYTICS.PLATINUM.ENGAGEMENT_SCORES_BY_CLASSIFICATION
        WHERE project_slug = ?
      )
      SELECT
        COALESCE(NULLIF(TRIM(t.SPONSORSHIP_TIER), ''), 'Other') AS SPONSORSHIP_TIER,
        SUM(IFNULL(t.SPONSORSHIP_REV_ALL_TIME, 0)) AS REVENUE,
        SUM(IFNULL(t.SPONSORSHIP_COUNT_ALL_TIME, 0)) AS SPONSOR_COUNT
      FROM ANALYTICS.PLATINUM_LFX_ONE.MARKETING_EVENT_SPONSORSHIPS_BY_TIER t
      INNER JOIN slug_resolve sr ON t.PROJECT_ID = sr.project_id
      WHERE t.EVENT_ID = ?
      GROUP BY COALESCE(NULLIF(TRIM(t.SPONSORSHIP_TIER), ''), 'Other')
      ORDER BY REVENUE DESC
    `;

    // Marketing-channel attribution for this event (rolled up across the monthly rows).
    //
    // Scoped by FOUNDATION_SLUG as well as the event id, matching every other read of this table.
    // The id check above proves the event belongs to this foundation, but it does not constrain
    // what this aggregate sweeps up: RESOLVED_EVENT_ID alone would fold in any same-id rows filed
    // under another foundation. Umbrella (tlf) intentionally stays unfiltered — see
    // buildFoundationFilter.
    const attributionScope = buildFoundationFilter(foundationSlug);
    const channelQuery = `
      SELECT
        CHANNEL,
        SUM(IFNULL(SESSIONS, 0)) AS SESSIONS,
        SUM(IFNULL(UNIQUE_VISITORS, 0)) AS UNIQUE_VISITORS,
        SUM(IFNULL(LINEAR_REVENUE, 0)) AS REVENUE
      FROM ANALYTICS.PLATINUM_LFX_ONE.EVENT_REGISTRATION_ATTRIBUTION
      WHERE RESOLVED_EVENT_ID = ?
        ${attributionScope.filterAnd}
      GROUP BY CHANNEL
      ORDER BY SESSIONS DESC
    `;

    const [eventResult, tierResult, channelResult] = await Promise.all([
      this.snowflakeService.execute<EventRow>(eventQuery, [foundationSlug, eventId]),
      this.snowflakeService.execute<TierRow>(tierQuery, [foundationSlug, eventId]),
      this.snowflakeService.execute<ChannelRow>(channelQuery, [eventId, ...attributionScope.params]),
    ]);

    const row = eventResult.rows?.[0];
    if (!row) {
      logger.warning(undefined, 'get_event_detail', 'No event row for id', { event_id: eventId });
      return null;
    }

    const normalizeScore = (score: string | null): EventCompScore => {
      const s = (score ?? '').toLowerCase();
      return s === 'high' || s === 'medium' || s === 'low' ? s : 'unknown';
    };

    const sponsorshipActual = tierResult.rows.reduce((sum, t) => sum + (t.REVENUE ?? 0), 0);
    const totalSessions = channelResult.rows.reduce((sum, ch) => sum + (ch.SESSIONS ?? 0), 0);

    const channels: EventChannelAttribution[] = channelResult.rows.map((ch) => ({
      channel: ch.CHANNEL ?? 'Unknown',
      sessions: ch.SESSIONS ?? 0,
      uniqueVisitors: ch.UNIQUE_VISITORS ?? 0,
      revenue: ch.REVENUE ?? 0,
      sharePercent: totalSessions > 0 ? Math.round(((ch.SESSIONS ?? 0) / totalSessions) * 1000) / 10 : 0,
    }));

    // Enrich with paid + email campaign detail. Neither source table has an EVENT_ID, so both
    // match on the event name (fuzzy substring). Failures degrade to empty arrays — the drawer
    // still renders the attribution tree without the drill-down.
    // Started together: campaign enrichment and pacing are independent reads, and awaiting the
    // first before the second even begins added a full Snowflake round-trip to drawer latency.
    // getEventCampaignDetail catches per-side, and getEventPacing returns an unavailable block for
    // an unmaterialized table. A pacing error of any other kind still fails the whole call, which
    // is the pre-existing contract — it was awaited in the return object before — not something
    // Promise.all introduces here.
    const [{ paidCampaigns, emailCampaigns }, pacing] = await Promise.all([
      this.getEventCampaignDetail(row.EVENT_NAME, foundationSlug, row.START_DATE),
      this.getEventPacing(eventId),
    ]);

    return {
      eventId: row.EVENT_ID,
      eventName: row.EVENT_NAME,
      startDate: row.START_DATE,
      isPast: row.EVENT_IS_PAST,
      location: row.EVENT_LOCATION ?? '',
      city: row.EVENT_CITY ?? '',
      country: row.EVENT_COUNTRY ?? '',
      status: row.EVENT_STATUS ?? '',
      // Same normalization as the roster read above: a scheme-less warehouse URL bound to [href]
      // would resolve as a relative LFX One path rather than failing safely.
      eventUrl: normalizeToUrl(row.EVENT_URL ?? '') ?? '',
      registrations: { actual: row.REG_ACTUAL ?? 0, goal: row.REG_GOAL ?? 0 },
      // No per-event registration-revenue actual is modeled yet (only the goal).
      registrationRevenue: { actual: null, goal: row.REGREV_GOAL ?? 0 },
      sponsorshipRevenue: { actual: sponsorshipActual, goal: row.SPON_GOAL ?? 0 },
      vsLastYear: row.VS_LY,
      // Derived from the measured prior-year total rather than EVENT_CREATED_LAST_YEAR, which
      // contradicts the rest of its own row: Linux Security Summit Europe 2026 carries
      // CREATED_LAST_YEAR = false beside PERCENT_COMPARISON_TO_PREV_YEAR = 1.09 and COMP_SCORE
      // 'high', with five prior editions in the predictions table and a prior-year total of 46.
      // Trusting the flag rendered "no prior year" next to an "Ahead of last year" badge reading
      // COMP_SCORE — two cards contradicting each other from one row. The pacing read already
      // computes this total, so the whole drawer now answers the question from one measured fact.
      //
      // Either source proving a prior edition is enough, because each is blind in a different way.
      //
      // The measured total is absent both for an event with no prior edition AND for one whose
      // pacing read degraded, so trusting it alone let an unmaterialized table make every event
      // look like a first-timer — a claim about an event's history sourced from a pipeline outage.
      // It is also 0, never NULL, for a prior-year total (40,514 zero rows against 0 nulls when
      // checked), so a prior edition still at zero this far into its curve cannot be told from no
      // prior edition by this column at all.
      //
      // The row flag is wrong in the other direction, claiming false where editions demonstrably
      // exist. Neither is reliable alone; requiring only one to be positive means a first-timer
      // needs both to agree, and five consumers stop asserting a history the data does not deny:
      // the card, the badge label, the badge colour, the Last year series and the chart caption.
      hasPriorYear: (pacing.priorYear ?? 0) > 0 || row.CREATED_LAST_YEAR === true,
      compScore: normalizeScore(row.COMP_SCORE),
      cfpStatus: row.CFP_STATUS ?? '',
      sponsorshipTiers: tierResult.rows.map((t) => ({
        tier: t.SPONSORSHIP_TIER ?? '',
        revenue: t.REVENUE ?? 0,
        sponsorCount: t.SPONSOR_COUNT ?? 0,
      })),
      channels,
      paidCampaigns,
      emailCampaigns,
      pacing,
    };
  }

  /**
   * Get Training & Certification summary for a foundation from Snowflake.
   * Two logical reads: ENROLLMENTS for enrollment values and COURSE_PURCHASES for revenue values.
   * Column selection is range-specific, reusing PCC TrainingQueriesService.trainingEnrollment semantics.
   * @param foundationSlug - Foundation slug used to resolve project_id via slug-resolve CTE
   * @param range - Reporting window (default 'YTD')
   * @returns Normalized response with both enrollment and revenue values
   */
  public async getTrainingCertificationSummary(foundationSlug: string, range: string = 'YTD'): Promise<TrainingCertificationSummaryResponse> {
    interface EnrollmentRow {
      PROJECT_ID: string;
      INSTRUCTOR_LED: number;
      E_LEARNINGS: number;
      CERTIFICATION_EXAMS: number;
      EDX: number;
    }

    interface RevenueRow {
      PROJECT_ID: string;
      INSTRUCTOR_LED_REVENUE: number;
      E_LEARNINGS_NET_REVENUE: number;
      CERTIFICATION_EXAMS_NET_REVENUE: number;
    }

    const VALID_RANGES = ['YTD', 'COMPLETED_YEAR', 'COMPLETED_YEAR_2', 'COMPLETED_YEAR_3', 'COMPLETED_YEAR_4'];
    const effectiveRange = VALID_RANGES.includes(range) ? range : 'YTD';

    const { prefix, suffix } = this.getTrainingRangeColumns(effectiveRange);

    const enrollmentQuery = `
      WITH slug_resolve AS (
        SELECT DISTINCT project_id
        FROM ANALYTICS.PLATINUM.ENGAGEMENT_SCORES_BY_CLASSIFICATION
        WHERE project_slug = ?
      )
      SELECT
        e.project_id AS PROJECT_ID,
        IFNULL(e.instructor_led_${prefix}${suffix}, 0) AS INSTRUCTOR_LED,
        IFNULL(e.e_learnings_${prefix}${suffix}, 0) AS E_LEARNINGS,
        IFNULL(e.certification_exams_${prefix}${suffix}, 0) AS CERTIFICATION_EXAMS,
        IFNULL(e.edx_${prefix}${suffix}, 0) AS EDX
      FROM ANALYTICS.PLATINUM.ENROLLMENTS AS e
      INNER JOIN slug_resolve sr ON e.project_id = sr.project_id
      LIMIT 1
    `;

    const revenueQuery = `
      WITH slug_resolve AS (
        SELECT DISTINCT project_id
        FROM ANALYTICS.PLATINUM.ENGAGEMENT_SCORES_BY_CLASSIFICATION
        WHERE project_slug = ?
      )
      SELECT
        c.project_id AS PROJECT_ID,
        IFNULL(c.INSTRUCTOR_LED_NET_REVENUE_${prefix}${suffix}, 0) AS INSTRUCTOR_LED_REVENUE,
        IFNULL(c.e_learning_net_revenue_${prefix}${suffix}, 0) AS E_LEARNINGS_NET_REVENUE,
        IFNULL(c.certification_exam_net_revenue_${prefix}${suffix}, 0) AS CERTIFICATION_EXAMS_NET_REVENUE
      FROM ANALYTICS.PLATINUM.COURSE_PURCHASES AS c
      INNER JOIN slug_resolve sr ON c.project_id = sr.project_id
      LIMIT 1
    `;

    const [enrollmentResult, revenueResult] = await Promise.all([
      this.snowflakeService.execute<EnrollmentRow>(enrollmentQuery, [foundationSlug]),
      this.snowflakeService.execute<RevenueRow>(revenueQuery, [foundationSlug]),
    ]);

    const enrollmentRow = enrollmentResult.rows?.[0];
    const revenueRow = revenueResult.rows?.[0];
    const resolvedProjectId = enrollmentRow?.PROJECT_ID ?? revenueRow?.PROJECT_ID ?? '';

    return {
      projectId: resolvedProjectId,
      range: effectiveRange as TrainingCertificationSummaryResponse['range'],
      enrollment: {
        instructorLed: enrollmentRow?.INSTRUCTOR_LED ?? 0,
        eLearning: enrollmentRow?.E_LEARNINGS ?? 0,
        certExams: enrollmentRow?.CERTIFICATION_EXAMS ?? 0,
        edx: enrollmentRow?.EDX ?? 0,
      },
      revenue: {
        instructorLed: revenueRow?.INSTRUCTOR_LED_REVENUE ?? 0,
        eLearning: revenueRow?.E_LEARNINGS_NET_REVENUE ?? 0,
        certExams: revenueRow?.CERTIFICATION_EXAMS_NET_REVENUE ?? 0,
      },
    };
  }

  /**
   * Get Code Contribution summary for a foundation from Snowflake.
   * One logical read from CODE_CONTRIBUTIONS with dynamic column interpolation.
   * Column selection is range-specific; all-time role counts are always included.
   * @param foundationSlug - Foundation slug used to resolve project_id via slug-resolve CTE
   * @param range - Reporting window (default 'YTD')
   * @returns Normalized response with contributor counts and role distribution
   */
  public async getCodeContributionSummary(foundationSlug: string, range: string = 'YTD'): Promise<CodeContributionSummaryResponse> {
    interface CodeContributionRow {
      PROJECT_ID: string;
      TOTAL_CONTRIBUTORS: number;
      NEW_CONTRIBUTORS: number;
      TOTAL_CONTRIBUTORS_CHANGE: number;
      NEW_CONTRIBUTORS_CHANGE: number;
      COMMITTERS_ALL_TIME: number;
      MAINTAINERS_ALL_TIME: number;
      REVIEWERS_ALL_TIME: number;
    }

    const validRanges: CodeContributionRange[] = ['YTD', 'COMPLETED_YEAR', 'COMPLETED_YEAR_2', 'COMPLETED_YEAR_3', 'COMPLETED_YEAR_4'];
    const effectiveRange: CodeContributionRange = validRanges.includes(range as CodeContributionRange) ? (range as CodeContributionRange) : 'YTD';
    const rangeSuffix = this.getRangeSuffix(effectiveRange);

    const query = `
      WITH slug_resolve AS (
        SELECT DISTINCT project_id
        FROM ANALYTICS.PLATINUM.ENGAGEMENT_SCORES_BY_CLASSIFICATION
        WHERE project_slug = ?
      )
      SELECT
        cc.project_id AS PROJECT_ID,
        IFNULL(cc.total_contributors${rangeSuffix}, 0) AS TOTAL_CONTRIBUTORS,
        IFNULL(cc.new_contributors${rangeSuffix}, 0) AS NEW_CONTRIBUTORS,
        IFNULL(cc.total_contributors${rangeSuffix}_change, 0) AS TOTAL_CONTRIBUTORS_CHANGE,
        IFNULL(cc.new_contributors${rangeSuffix}_change, 0) AS NEW_CONTRIBUTORS_CHANGE,
        IFNULL(cc.committers_all_time, 0) AS COMMITTERS_ALL_TIME,
        IFNULL(cc.maintainers_all_time, 0) AS MAINTAINERS_ALL_TIME,
        IFNULL(cc.reviewers_all_time, 0) AS REVIEWERS_ALL_TIME
      FROM ANALYTICS.PLATINUM.CODE_CONTRIBUTIONS cc
      INNER JOIN slug_resolve sr ON cc.project_id = sr.project_id
      LIMIT 1
    `;

    const result = await this.snowflakeService.execute<CodeContributionRow>(query, [foundationSlug]);
    const row = result.rows?.[0];

    return {
      dataAvailable: !!row,
      projectId: row?.PROJECT_ID ?? '',
      projectSlug: foundationSlug,
      range: effectiveRange,
      totalContributors: row?.TOTAL_CONTRIBUTORS ?? 0,
      totalContributorsChange: row?.TOTAL_CONTRIBUTORS_CHANGE ?? 0,
      newContributors: row?.NEW_CONTRIBUTORS ?? 0,
      newContributorsChange: row?.NEW_CONTRIBUTORS_CHANGE ?? 0,
      committers: row?.COMMITTERS_ALL_TIME ?? 0,
      maintainers: row?.MAINTAINERS_ALL_TIME ?? 0,
      reviewers: row?.REVIEWERS_ALL_TIME ?? 0,
    };
  }

  /**
   * Get Board Meeting Participation summary for a foundation from Snowflake.
   * Two parallel reads:
   *   - Summary: ANALYTICS.PLATINUM.MEETING_ATTENDANCE (project-level counters + dbt change ratios)
   *   - Invitees: ANALYTICS.PLATINUM.MEETING_ATTENDEES (per-invitee rows filtered to invited > 0)
   * Both scoped by project_id resolved from foundationSlug via the slug-resolve CTE.
   * voting_status defaults to 'Voting Rep' and is applied as a bound parameter.
   * @param foundationSlug - Foundation slug used to resolve project_id via slug-resolve CTE
   * @param range - Reporting window (default 'YTD')
   * Voting status is hard-coded to 'Voting Rep' per product requirement.
   * @returns Normalized response with summary counters and invitee rows
   */
  public async getBoardMeetingParticipationSummary(
    foundationSlug: string,
    range: HealthMetricsRange = 'YTD'
  ): Promise<BoardMeetingParticipationSummaryResponse> {
    logger.debug(undefined, 'get_board_meeting_participation_summary', 'Fetching board meeting participation', {
      foundation_slug: foundationSlug,
      range,
    });

    const VOTING_STATUS = 'Voting Rep';
    interface SummaryRow {
      PROJECT_ID: string;
      TOTAL_MEETINGS: number;
      AVG_MEETING_ATTENDANCE: number;
      TOTAL_MEETINGS_CHANGE: number | null;
      AVG_MEETING_ATTENDANCE_CHANGE: number | null;
    }

    interface InviteeRow {
      INVITEE_FULL_NAME: string | null;
      INVITEE_JOB_TITLE: string | null;
      ACCOUNT_NAME: string | null;
      ACCOUNT_ID: string | null;
      INVITEE_LAST_MEETING_ATTENDED: string | Date | null;
      MEETINGS_ATTENDED: number | null;
      MEETINGS_INVITED: number | null;
    }

    // Suffix for MEETING_ATTENDANCE columns (e.g., "_ytd", "_last_completed_year")
    const summarySuffix = this.getRangeSuffix(range);
    // Prefix for MEETING_ATTENDEES columns (e.g., "ytd_", "_3rd_last_completed_year_")
    const inviteePrefix = this.getRangeSuffix(range, 'boardMeetingInvitee');

    // Summary query: MIN() aggregation over per-org rows since project_meetings_* and
    // avg_org_attendance_* values repeat across all org rows for the same project.
    // Pin to one resolved project_id via LIMIT 1 to avoid cross-project merges.
    const summaryQuery = `
      WITH slug_resolve AS (
        SELECT DISTINCT project_id
        FROM ANALYTICS.PLATINUM.ENGAGEMENT_SCORES_BY_CLASSIFICATION
        WHERE project_slug = ?
      )
      SELECT
        (SELECT project_id FROM slug_resolve LIMIT 1) AS PROJECT_ID,
        IFNULL(MIN(ma.project_meetings${summarySuffix}), 0) AS TOTAL_MEETINGS,
        IFNULL(MIN(ma.avg_org_attendance${summarySuffix}), 0) AS AVG_MEETING_ATTENDANCE,
        MIN(ma.project_meetings${summarySuffix}_change) AS TOTAL_MEETINGS_CHANGE,
        MIN(ma.avg_org_attendance${summarySuffix}_change) AS AVG_MEETING_ATTENDANCE_CHANGE
      FROM ANALYTICS.PLATINUM.MEETING_ATTENDANCE ma
      WHERE ma.project_id = (SELECT project_id FROM slug_resolve LIMIT 1)
        AND ma.voting_status = ?
    `;

    // Invitees query: filters rows with zero invited meetings (matches lfx-pcc behavior).
    // attendance_percent is not on MEETING_ATTENDEES, so we compute from attended/invited.
    // Pin to one resolved project_id via LIMIT 1 to match the summary query.
    const inviteesQuery = `
      WITH slug_resolve AS (
        SELECT DISTINCT project_id
        FROM ANALYTICS.PLATINUM.ENGAGEMENT_SCORES_BY_CLASSIFICATION
        WHERE project_slug = ?
      )
      SELECT
        mat.invitee_full_name AS INVITEE_FULL_NAME,
        mat.invitee_job_title AS INVITEE_JOB_TITLE,
        mat.account_name AS ACCOUNT_NAME,
        mat.account_id AS ACCOUNT_ID,
        mat.invitee_last_meeting_attended AS INVITEE_LAST_MEETING_ATTENDED,
        IFNULL(mat.${inviteePrefix}meetings_attended, 0) AS MEETINGS_ATTENDED,
        IFNULL(mat.${inviteePrefix}meetings_invited, 0) AS MEETINGS_INVITED
      FROM ANALYTICS.PLATINUM.MEETING_ATTENDEES mat
      WHERE mat.project_id = (SELECT project_id FROM slug_resolve LIMIT 1)
        AND mat.voting_status = ?
        AND mat.${inviteePrefix}meetings_invited > 0
    `;

    const [summaryResult, inviteesResult] = await Promise.all([
      this.snowflakeService.execute<SummaryRow>(summaryQuery, [foundationSlug, VOTING_STATUS]),
      this.snowflakeService.execute<InviteeRow>(inviteesQuery, [foundationSlug, VOTING_STATUS]),
    ]);

    const summaryRow = summaryResult.rows?.[0];
    const inviteeRows = inviteesResult.rows ?? [];
    const resolvedProjectId = summaryRow?.PROJECT_ID ?? '';
    const dataAvailable = !!resolvedProjectId;

    if (!dataAvailable) {
      logger.warning(undefined, 'get_board_meeting_participation_summary', 'No usable board meeting data for foundation', {
        foundation_slug: foundationSlug,
        range,
        resolved_project_id: resolvedProjectId || null,
        total_meetings: summaryRow?.TOTAL_MEETINGS ?? 0,
      });
    } else {
      logger.debug(undefined, 'get_board_meeting_participation_summary', 'Snowflake results received', {
        foundation_slug: foundationSlug,
        range,
        resolved_project_id: resolvedProjectId,
        total_meetings: summaryRow?.TOTAL_MEETINGS ?? 0,
        invitee_count: inviteeRows.length,
      });
    }

    const invitees: BoardMeetingInviteeRow[] = dataAvailable
      ? inviteeRows.map((row) => {
          const attended = row.MEETINGS_ATTENDED ?? 0;
          const invited = row.MEETINGS_INVITED ?? 0;
          const attendancePercent = invited > 0 ? Math.round((attended / invited) * 100) / 100 : 0;
          const lastAttended = ProjectService.toIsoDate(row.INVITEE_LAST_MEETING_ATTENDED);

          return {
            inviteeFullName: row.INVITEE_FULL_NAME ?? '',
            inviteeJobTitle: row.INVITEE_JOB_TITLE ?? null,
            organizationName: row.ACCOUNT_NAME ?? '',
            organizationId: row.ACCOUNT_ID ?? null,
            meetingsAttended: attended,
            meetingsInvited: invited,
            attendancePercent,
            lastAttended,
          };
        })
      : [];

    return {
      dataAvailable,
      projectId: resolvedProjectId,
      projectSlug: dataAvailable ? foundationSlug : '',
      range,
      totalMeetings: summaryRow?.TOTAL_MEETINGS ?? 0,
      totalMeetingsChange: summaryRow?.TOTAL_MEETINGS_CHANGE ?? null,
      avgMeetingAttendance: summaryRow?.AVG_MEETING_ATTENDANCE ?? 0,
      avgMeetingAttendanceChange: summaryRow?.AVG_MEETING_ATTENDANCE_CHANGE ?? null,
      invitees,
    };
  }

  /**
   * Get event growth metrics from Snowflake
   * Queries ANALYTICS.PLATINUM_LFX_ONE.EVENT_REGISTRATIONS (row-level, authoritative source)
   * instead of the pre-aggregated NORTH_STAR_EVENT_GROWTH / EVENT_GROWTH_TOP_EVENTS views.
   */
  public async getEventGrowth(foundationSlug: string): Promise<EventGrowthResponse> {
    const startTime = Date.now();
    logger.debug(undefined, 'get_event_growth', 'Fetching event growth from Snowflake (event_registrations)', { foundation_slug: foundationSlug });

    const defaultResponse: EventGrowthResponse = {
      totalAttendees: 0,
      totalRegistrants: 0,
      totalEvents: 0,
      totalRevenue: 0,
      revenuePerAttendee: 0,
      attendeeYoyChange: 0,
      registrantYoyChange: 0,
      revenueYoyChange: 0,
      trend: 'up',
      monthlyData: [],
      topEvents: [],
    };

    try {
      const isUmbrella = foundationSlug === 'tlf';
      const slugFilter = isUmbrella ? '' : 'AND PROJECT_SLUG = ?';
      const binds = isUmbrella ? [] : [foundationSlug];

      // Query 1: YTD summary — apples-to-apples comparison.
      // Current year: Jan 1 → today.  Last year: Jan 1 → approximately the same
      // period last year (DATEADD year -1; the cutoff can differ by a day across
      // a Feb 29 boundary). This prevents mid-year YoY from comparing partial
      // 2026 against full 2025.
      // Totals use NET_REVENUE_USD (not NET_REVENUE, which is in each event's
      // LOCAL currency) — summing local amounts across events mixes currencies
      // (INR + KRW + USD) into a meaningless number. NOTE: the FX basis of
      // NET_REVENUE_USD (transaction-date vs snapshot rate) is owned by lf-dbt;
      // if it is a snapshot rate, part of the YoY movement is currency drift.
      const summaryQuery = `
        SELECT
          YEAR(EVENT_START_DATE) AS EVENT_YEAR,
          COUNT(DISTINCT EVENT_ID) AS EVENT_COUNT,
          COUNT(CASE WHEN REGISTRATION_STATUS = 'Accepted' THEN 1 END) AS REGISTRANT_COUNT,
          SUM(CASE WHEN USER_ATTENDED = 1 THEN 1 ELSE 0 END) AS ATTENDEE_COUNT,
          SUM(COALESCE(NET_REVENUE_USD, 0)) AS TOTAL_NET_REVENUE
        FROM ANALYTICS.PLATINUM_LFX_ONE.EVENT_REGISTRATIONS
        WHERE (
          (YEAR(EVENT_START_DATE) = YEAR(CURRENT_DATE) AND EVENT_START_DATE <= CURRENT_DATE)
          OR
          (YEAR(EVENT_START_DATE) = YEAR(CURRENT_DATE) - 1 AND EVENT_START_DATE <= DATEADD(year, -1, CURRENT_DATE))
        )
          ${slugFilter}
        GROUP BY YEAR(EVENT_START_DATE)
      `;

      // Query 2: Current-year events (past + upcoming), sorted by date, CAPPED at
      // EVENT_GROWTH_TOP_EVENTS_LIMIT rows — the TLF umbrella (no slug filter)
      // returns every foundation's events and the drawer renders the list
      // unvirtualized. The drawer discloses the cap when the list hits it; the
      // YTD summary metrics above are computed independently and remain
      // uncapped.
      // Per-event revenue is shown in the event's LOCAL currency (NET_REVENUE),
      // labeled via CURRENCY_CODE — but ONLY when the event's registrations carry
      // exactly one distinct currency. Events are ASSUMED single-currency, not
      // guaranteed: if rows mix currencies (regional pricing, USD sponsorships
      // alongside local tickets) the local SUM would silently add mixed
      // currencies, so the mapping below falls back to the USD-normalized figure
      // for that event. The same fallback covers revenue with a NULL currency
      // code, which cannot be labeled honestly with any local code.
      const topEventsQuery = `
        SELECT
          EVENT_ID,
          EVENT_NAME,
          EVENT_START_DATE,
          COUNT(CASE WHEN REGISTRATION_STATUS = 'Accepted' THEN 1 END) AS REGISTRANT_COUNT,
          SUM(CASE WHEN USER_ATTENDED = 1 THEN 1 ELSE 0 END) AS ATTENDEE_COUNT,
          SUM(COALESCE(NET_REVENUE, 0)) AS EVENT_REVENUE,
          SUM(COALESCE(NET_REVENUE_USD, 0)) AS EVENT_REVENUE_USD,
          MAX(CASE WHEN COALESCE(NET_REVENUE, 0) <> 0 THEN CURRENCY_CODE END) AS CURRENCY_CODE,
          COUNT(DISTINCT CASE WHEN COALESCE(NET_REVENUE, 0) <> 0 THEN CURRENCY_CODE END) AS KNOWN_CODE_COUNT,
          MAX(CASE WHEN COALESCE(NET_REVENUE, 0) <> 0 AND CURRENCY_CODE IS NULL THEN 1 ELSE 0 END) AS HAS_NULL_CODE
        FROM ANALYTICS.PLATINUM_LFX_ONE.EVENT_REGISTRATIONS
        WHERE YEAR(EVENT_START_DATE) = YEAR(CURRENT_DATE)
          ${slugFilter}
        GROUP BY EVENT_ID, EVENT_NAME, EVENT_START_DATE
        ORDER BY EVENT_START_DATE
        LIMIT ${EVENT_GROWTH_TOP_EVENTS_LIMIT}
      `;

      // Query 3: Quarterly registration trend — bounded to the last 12 quarters (3 years)
      const quarterlyTrendQuery = `
        SELECT
          DATE_TRUNC('quarter', EVENT_START_DATE) AS QUARTER_START_DATE,
          COUNT(CASE WHEN REGISTRATION_STATUS = 'Accepted' THEN 1 END) AS REGISTRANT_COUNT
        FROM ANALYTICS.PLATINUM_LFX_ONE.EVENT_REGISTRATIONS
        WHERE EVENT_START_DATE >= DATEADD(quarter, -12, DATE_TRUNC('quarter', CURRENT_DATE))
          ${slugFilter}
        GROUP BY QUARTER_START_DATE
        ORDER BY QUARTER_START_DATE
      `;

      const [summaryResult, topEventsResult, quarterlyResult] = await Promise.all([
        this.snowflakeService.execute<{
          EVENT_YEAR: number;
          EVENT_COUNT: number;
          REGISTRANT_COUNT: number;
          ATTENDEE_COUNT: number;
          TOTAL_NET_REVENUE: number;
        }>(summaryQuery, binds),
        this.snowflakeService.execute<{
          EVENT_ID: string;
          EVENT_NAME: string;
          EVENT_START_DATE: string | Date;
          REGISTRANT_COUNT: number;
          ATTENDEE_COUNT: number;
          EVENT_REVENUE: number;
          EVENT_REVENUE_USD: number;
          CURRENCY_CODE: string | null;
          KNOWN_CODE_COUNT: number;
          HAS_NULL_CODE: number;
        }>(topEventsQuery, binds),
        this.snowflakeService.execute<{
          QUARTER_START_DATE: string | Date;
          REGISTRANT_COUNT: number;
        }>(quarterlyTrendQuery, binds),
      ]);

      // Derive year from Snowflake results to stay consistent with CURRENT_DATE in the query
      const currentYear = summaryResult.rows.length > 0 ? Math.max(...summaryResult.rows.map((r) => r.EVENT_YEAR)) : new Date().getUTCFullYear();
      const thisYearRow = summaryResult.rows.find((r) => r.EVENT_YEAR === currentYear);
      const lastYearRow = summaryResult.rows.find((r) => r.EVENT_YEAR === currentYear - 1);

      // thisYearRow may be absent if no past events exist yet (all events are future).
      // Still return the topEvents list so the drawer can show upcoming events with registrations.
      const totalAttendees = thisYearRow?.ATTENDEE_COUNT ?? 0;
      const totalRegistrants = thisYearRow?.REGISTRANT_COUNT ?? 0;
      const totalEvents = thisYearRow?.EVENT_COUNT ?? 0;
      const totalRevenue = thisYearRow?.TOTAL_NET_REVENUE ?? 0;

      if (!thisYearRow && topEventsResult.rows.length === 0) {
        return defaultResponse;
      }

      const attendeesLastYtd = lastYearRow?.ATTENDEE_COUNT ?? 0;
      const registrantsLastYtd = lastYearRow?.REGISTRANT_COUNT ?? 0;
      const revenueLastYtd = lastYearRow?.TOTAL_NET_REVENUE ?? 0;

      const pctChange = (curr: number, prev: number): number => (prev > 0 ? Number((((curr - prev) / prev) * 100).toFixed(2)) : 0);

      const yoyAttendeeChange = pctChange(totalAttendees, attendeesLastYtd);
      const yoyRegistrantChange = pctChange(totalRegistrants, registrantsLastYtd);
      const yoyRevenueChange = pctChange(totalRevenue, revenueLastYtd);

      const topEvents: EventGrowthTopEvent[] = topEventsResult.rows.map((row) => {
        // Local currency is only honest when the event's REVENUE-BEARING rows
        // carry exactly one known code. Both aggregates are scoped to rows with
        // nonzero NET_REVENUE; NULL-code presence is tracked as a separate flag
        // rather than a string sentinel (a literal placeholder like '__NULL__'
        // in upstream data could otherwise collide and under-count). So:
        // no revenue rows at all = free event (local sum is 0, keep local);
        // exactly one known code and no NULL-code revenue = single currency
        // (keep local); anything else falls back to the USD-normalized amount
        // rather than mislabeling the sum. Row-scoped counting (not the net
        // sum) also catches charges and refunds that cancel to zero.
        const knownCodeCount = row.KNOWN_CODE_COUNT ?? 0;
        const hasNullCodeRevenue = (row.HAS_NULL_CODE ?? 0) === 1;
        const hasRevenueRows = knownCodeCount > 0 || hasNullCodeRevenue;
        const singleKnownCurrency = knownCodeCount === 1 && !hasNullCodeRevenue;
        if (hasRevenueRows && !singleKnownCurrency) {
          logger.warning(undefined, 'get_event_growth', 'Event revenue is multi-currency or missing a currency code; falling back to USD', {
            event_id: String(row.EVENT_ID ?? ''),
            known_code_count: knownCodeCount,
            has_null_code_revenue: hasNullCodeRevenue,
          });
        }
        const useLocal = singleKnownCurrency || !hasRevenueRows;
        return {
          id: String(row.EVENT_ID ?? ''),
          name: row.EVENT_NAME ?? '',
          date: ProjectService.toIsoDate(row.EVENT_START_DATE) ?? '',
          registrants: row.REGISTRANT_COUNT ?? 0,
          attendees: row.ATTENDEE_COUNT ?? 0,
          revenue: useLocal ? (row.EVENT_REVENUE ?? 0) : (row.EVENT_REVENUE_USD ?? 0),
          currencyCode: useLocal ? (row.CURRENCY_CODE ?? 'USD') : 'USD',
        };
      });

      // Quarterly registration trend — stored as monthlyData for API compatibility
      const quarterlyData = quarterlyResult.rows.map((row) => {
        const raw = row.QUARTER_START_DATE;
        const q = raw instanceof Date ? raw.toISOString().substring(0, 7) : String(raw ?? '').substring(0, 7);
        return { month: q, value: row.REGISTRANT_COUNT ?? 0 };
      });

      return {
        totalAttendees,
        totalRegistrants,
        totalEvents,
        totalRevenue,
        revenuePerAttendee: totalAttendees > 0 ? Number((totalRevenue / totalAttendees).toFixed(2)) : 0,
        attendeeYoyChange: yoyAttendeeChange,
        registrantYoyChange: yoyRegistrantChange,
        revenueYoyChange: yoyRevenueChange,
        trend: yoyAttendeeChange >= 0 ? 'up' : 'down',
        monthlyData: quarterlyData,
        topEvents,
      };
    } catch (error) {
      logger.error(undefined, 'get_event_growth', startTime, error instanceof Error ? error : new Error(String(error)), {
        foundation_slug: foundationSlug,
      });
      throw error;
    }
  }

  /**
   * Get brand reach metrics from Snowflake
   * Combines SOCIAL_MEDIA_OVERVIEW (followers) and WEB_ACTIVITIES_SUMMARY (sessions)
   */
  public async getBrandReach(foundationSlug: string, classification?: string): Promise<BrandReachResponse> {
    const startTime = Date.now();
    logger.debug(undefined, 'get_brand_reach', 'Fetching brand reach from Snowflake', { foundation_slug: foundationSlug, classification });

    try {
      // TLF is the umbrella — aggregate across all foundations. Otherwise scope to a single foundation.
      const isUmbrella = foundationSlug === 'tlf';
      const foundationFilter = isUmbrella ? '' : 'WHERE FOUNDATION_SLUG = ?';
      const foundationFilterAnd = isUmbrella ? '' : 'AND FOUNDATION_SLUG = ?';
      const foundationParams = isUmbrella ? [] : [foundationSlug];
      const classificationParams = classification ? [classification] : [];

      const webConditions: string[] = [];
      if (!isUmbrella) webConditions.push('FOUNDATION_SLUG = ?');
      if (classification) webConditions.push('LF_SUB_DOMAIN_CLASSIFICATION = ?');
      const webWhereClause = webConditions.length > 0 ? `WHERE ${webConditions.join(' AND ')}` : '';

      const webQuery = `
        SELECT LF_SUB_DOMAIN_CLASSIFICATION,
               SUM(TOTAL_SESSIONS_LAST_30_DAYS) AS TOTAL_SESSIONS
        FROM ANALYTICS.PLATINUM_LFX_ONE.WEB_ACTIVITIES_SUMMARY
        ${webWhereClause}
        GROUP BY LF_SUB_DOMAIN_CLASSIFICATION
        ORDER BY TOTAL_SESSIONS DESC
      `;

      const webParams = isUmbrella ? [...classificationParams] : [foundationSlug, ...classificationParams];

      // WEB_ACTIVITIES_BY_PROJECT does not have LF_SUB_DOMAIN_CLASSIFICATION,
      // so the weekly trend always shows all-program totals.
      const dailyQuery = `
        SELECT DATE_TRUNC('WEEK', ACTIVITY_DATE) AS ACTIVITY_DATE, SUM(DAILY_SESSIONS) AS DAILY_SESSIONS
        FROM ANALYTICS.PLATINUM_LFX_ONE.WEB_ACTIVITIES_BY_PROJECT
        WHERE ACTIVITY_DATE >= DATEADD('MONTH', -6, CURRENT_DATE())
          ${foundationFilterAnd}
        GROUP BY DATE_TRUNC('WEEK', ACTIVITY_DATE)
        ORDER BY ACTIVITY_DATE ASC
      `;

      const [webResult, dailyResult] = await Promise.all([
        this.snowflakeService.execute<{ LF_SUB_DOMAIN_CLASSIFICATION: string; TOTAL_SESSIONS: number }>(webQuery, webParams),
        this.snowflakeService.execute<{ ACTIVITY_DATE: string; DAILY_SESSIONS: number }>(dailyQuery, foundationParams),
      ]);

      // Tracks whether the social half failed, so a partial success cannot be mistaken for a
      // measured zero. See BrandReachResponse.socialUnavailable.
      let socialUnavailable = false;
      let totalSocialFollowers = 0;
      let followerGrowthPct = 0;
      let socialPlatforms: BrandReachResponse['socialPlatforms'] = [];
      try {
        const [socialResult, socialPlatformResult] = await Promise.all([
          this.snowflakeService.execute<{ TOTAL_FOLLOWERS: number; FOLLOWER_GROWTH_PCT: number }>(
            `SELECT SUM(TOTAL_FOLLOWERS) AS TOTAL_FOLLOWERS,
                    CASE WHEN SUM(PRIOR_TOTAL_FOLLOWERS) > 0
                         THEN ((SUM(TOTAL_FOLLOWERS) - SUM(PRIOR_TOTAL_FOLLOWERS)) / SUM(PRIOR_TOTAL_FOLLOWERS)) * 100
                         ELSE 0 END AS FOLLOWER_GROWTH_PCT
             FROM ANALYTICS.PLATINUM_LFX_ONE.SOCIAL_MEDIA_OVERVIEW ${foundationFilter}`,
            foundationParams
          ),
          this.snowflakeService.execute<{ PLATFORM_NAME: string; FOLLOWERS: number }>(
            `SELECT PLATFORM_NAME, SUM(FOLLOWERS) AS FOLLOWERS
             FROM ANALYTICS.PLATINUM_LFX_ONE.SOCIAL_MEDIA_PLATFORM_BREAKDOWN ${foundationFilter}
             GROUP BY PLATFORM_NAME
             ORDER BY FOLLOWERS DESC`,
            foundationParams
          ),
        ]);

        totalSocialFollowers = socialResult.rows.length > 0 ? (socialResult.rows[0].TOTAL_FOLLOWERS ?? 0) : 0;
        followerGrowthPct = socialResult.rows.length > 0 ? Number((socialResult.rows[0].FOLLOWER_GROWTH_PCT ?? 0).toFixed(2)) : 0;

        const platformMap: Record<string, BrandReachPlatformType> = {
          LinkedIn: 'linkedin',
          Twitter: 'twitter',
          'Twitter/X': 'twitter',
          X: 'twitter',
          YouTube: 'youtube',
          Facebook: 'facebook',
          Mastodon: 'mastodon',
          Bluesky: 'bluesky',
          'Bluesky Social': 'bluesky',
        };
        socialPlatforms = socialPlatformResult.rows.map((row) => ({
          name: row.PLATFORM_NAME ?? 'Other',
          platformType: platformMap[row.PLATFORM_NAME] || ('other' as BrandReachPlatformType),
          followers: row.FOLLOWERS ?? 0,
        }));
      } catch (socialError) {
        // Deliberately non-fatal: the web half is independent and was measured fine, so
        // blanking it would trade a false zero for a false outage. Flag it instead, so the
        // Social card can say "unavailable" while the Web card keeps its real figure.
        socialUnavailable = true;
        logger.debug(undefined, 'get_brand_reach', 'Social media query failed, returning web-only data', {
          err: socialError instanceof Error ? socialError : new Error(String(socialError)),
        });
      }

      const websiteDomains = webResult.rows.map((row) => ({
        domain: row.LF_SUB_DOMAIN_CLASSIFICATION || 'Other',
        sessions: row.TOTAL_SESSIONS ?? 0,
      }));

      const totalMonthlySessions = websiteDomains.reduce((sum, d) => sum + d.sessions, 0);

      const weeklyTrend = dailyResult.rows.map((row) => {
        const date = new Date(row.ACTIVITY_DATE);
        return {
          week: date.toLocaleDateString('en-US', { month: 'short', day: 'numeric' }),
          sessions: row.DAILY_SESSIONS ?? 0,
        };
      });

      // Session MoM: compare recent 4 weeks vs prior 4 weeks from weekly trend data.
      let sessionMomChangePct = 0;
      if (weeklyTrend.length >= 8) {
        const recent4 = weeklyTrend.slice(-4).reduce((s, d) => s + d.sessions, 0);
        const prior4 = weeklyTrend.slice(-8, -4).reduce((s, d) => s + d.sessions, 0);
        if (prior4 > 0) {
          sessionMomChangePct = Number((((recent4 - prior4) / prior4) * 100).toFixed(2));
        }
      }

      return {
        socialUnavailable,
        totalSocialFollowers,
        totalMonthlySessions,
        activePlatforms: socialPlatforms.length,
        changePercentage: followerGrowthPct,
        sessionMomChangePct,
        trend: followerGrowthPct >= 0 ? 'up' : 'down',
        socialPlatforms,
        websiteDomains,
        weeklyTrend,
      };
    } catch (error) {
      logger.error(undefined, 'get_brand_reach', startTime, error instanceof Error ? error : new Error(String(error)), {
        foundation_slug: foundationSlug,
      });
      throw error;
    }
  }

  /**
   * Get brand health metrics from Snowflake (Share of Voice)
   * Queries ANALYTICS.PLATINUM_LFX_ONE.SHARE_OF_VOICE, SHARE_OF_VOICE_MONTHLY_TREND, SHARE_OF_VOICE_TOP_PROJECTS
   */
  public async getBrandHealth(foundationSlug: string, includeMentions = false, period?: ResolvedPeriodRange): Promise<BrandHealthResponse> {
    const startTime = Date.now();
    logger.debug(undefined, 'get_brand_health', 'Fetching brand health (Share of Voice) from Snowflake', {
      foundation_slug: foundationSlug,
      period: period?.label,
    });

    const defaultResponse: BrandHealthResponse = {
      totalMentions: 0,
      sentiment: { positive: 0, neutral: 0, negative: 0 },
      sentimentMomChangePp: 0,
      mentionMomChangePct: null,
      trend: 'up',
      monthlyMentions: [],
      topProjects: [],
      topPositiveMentions: [],
      topNegativeMentions: [],
    };

    try {
      // TLF is the umbrella — aggregate across all foundations. Otherwise scope to a single foundation.
      const isUmbrella = foundationSlug === 'tlf';
      const sovFilter = isUmbrella ? '' : 'WHERE FOUNDATION_SLUG = ?';
      const sovParams = isUmbrella ? [] : [foundationSlug];
      const resolved = period ?? this.defaultPeriodRange();

      // SHARE_OF_VOICE has per-platform rows with raw mention counts and sentiment percentages
      // Uses pre-computed _30D columns — cannot be month-filtered
      const sovSummaryQuery = `
        SELECT SUM(TOTAL_MENTIONS_30D) AS TOTAL_MENTIONS,
               SUM(POSITIVE_MENTIONS_30D) AS POSITIVE,
               SUM(NEGATIVE_MENTIONS_30D) AS NEGATIVE,
               SUM(NEUTRAL_MENTIONS_30D) AS NEUTRAL,
               CASE WHEN SUM(TOTAL_MENTIONS_30D) > 0
                   THEN ROUND(SUM(POSITIVE_MENTIONS_30D)::FLOAT / SUM(TOTAL_MENTIONS_30D)::FLOAT * 100, 2)
                   ELSE 0
               END AS POSITIVE_PCT,
               CASE WHEN SUM(TOTAL_MENTIONS_30D) > 0
                   THEN ROUND(SUM(NEGATIVE_MENTIONS_30D)::FLOAT / SUM(TOTAL_MENTIONS_30D)::FLOAT * 100, 2)
                   ELSE 0
               END AS NEGATIVE_PCT
        FROM ANALYTICS.PLATINUM_LFX_ONE.SHARE_OF_VOICE
        ${sovFilter}
      `;

      // MOM_CHANGE_PCT in SHARE_OF_VOICE_MONTHLY_TREND is a mention-volume delta, not a sentiment delta.
      // Re-aggregate per-month mention counts (when umbrella) so monthlyMentions is correct across foundations.
      const monthlyTrendQuery = isUmbrella
        ? `
        SELECT MONTH_START_DATE, SUM(MENTION_COUNT) AS MENTION_COUNT
        FROM ANALYTICS.PLATINUM_LFX_ONE.SHARE_OF_VOICE_MONTHLY_TREND
        WHERE MONTH_START_DATE >= TO_DATE(?)
          AND MONTH_START_DATE < TO_DATE(?)
        GROUP BY MONTH_START_DATE
        ORDER BY MONTH_START_DATE DESC
      `
        : `
        SELECT MONTH_START_DATE, MENTION_COUNT
        FROM ANALYTICS.PLATINUM_LFX_ONE.SHARE_OF_VOICE_MONTHLY_TREND
        WHERE FOUNDATION_SLUG = ?
          AND MONTH_START_DATE >= TO_DATE(?)
          AND MONTH_START_DATE < TO_DATE(?)
        ORDER BY MONTH_START_DATE DESC
      `;

      // Uses pre-computed _30D columns — cannot be month-filtered
      const topProjectsQuery = isUmbrella
        ? `
        SELECT PROJECT_NAME, SUM(MENTION_COUNT_30D) AS MENTION_COUNT_30D
        FROM ANALYTICS.PLATINUM_LFX_ONE.SHARE_OF_VOICE_TOP_PROJECTS
        GROUP BY PROJECT_NAME
        ORDER BY MENTION_COUNT_30D DESC
        LIMIT 5
      `
        : `
        SELECT PROJECT_NAME, MENTION_COUNT_30D, PROJECT_RANK
        FROM ANALYTICS.PLATINUM_LFX_ONE.SHARE_OF_VOICE_TOP_PROJECTS
        WHERE FOUNDATION_SLUG = ?
        ORDER BY PROJECT_RANK
        LIMIT 5
      `;

      const mentionsFilter = isUmbrella ? '' : 'AND FOUNDATION_SLUG = ?';
      const mentionsParams = isUmbrella ? [] : [foundationSlug];

      const positiveMentionsQuery = `
        SELECT TITLE, BODY, AUTHOR, AUTHOR_PROFILE_LINK, SOURCE_PLATFORM, SOCIAL_NETWORK, SENTIMENT, URL, MENTION_TS
        FROM ANALYTICS.PLATINUM_LFX_ONE.BRAND_HEALTH_MENTIONS
        WHERE SENTIMENT = 'positive'
          AND MENTION_TS >= TO_DATE(?)
          AND MENTION_TS < TO_DATE(?)
          ${mentionsFilter}
        ORDER BY RELEVANCE_SCORE DESC, MENTION_TS DESC
        LIMIT 10
      `;

      const negativeMentionsQuery = `
        SELECT TITLE, BODY, AUTHOR, AUTHOR_PROFILE_LINK, SOURCE_PLATFORM, SOCIAL_NETWORK, SENTIMENT, URL, MENTION_TS
        FROM ANALYTICS.PLATINUM_LFX_ONE.BRAND_HEALTH_MENTIONS
        WHERE SENTIMENT = 'negative'
          AND MENTION_TS >= TO_DATE(?)
          AND MENTION_TS < TO_DATE(?)
          ${mentionsFilter}
        ORDER BY RELEVANCE_SCORE DESC, MENTION_TS DESC
        LIMIT 10
      `;

      interface MentionRow {
        TITLE: string;
        BODY: string;
        AUTHOR: string;
        AUTHOR_PROFILE_LINK: string;
        SOURCE_PLATFORM: string;
        SOCIAL_NETWORK: string;
        SENTIMENT: string;
        URL: string;
        MENTION_TS: string;
      }

      const emptyMentionRows = { rows: [] as MentionRow[] };
      const [summaryResult, trendResult, projectsResult, positiveMentionsResult, negativeMentionsResult] = await Promise.all([
        this.snowflakeService.execute<{
          TOTAL_MENTIONS: number;
          POSITIVE: number;
          NEGATIVE: number;
          NEUTRAL: number;
          POSITIVE_PCT: number;
          NEGATIVE_PCT: number;
        }>(sovSummaryQuery, sovParams),
        this.snowflakeService.execute<{
          MONTH_START_DATE: string;
          MENTION_COUNT: number;
        }>(
          monthlyTrendQuery,
          isUmbrella ? [this.trendStartDate(resolved), resolved.endDate] : [foundationSlug, this.trendStartDate(resolved), resolved.endDate]
        ),
        this.snowflakeService.execute<{
          PROJECT_NAME: string;
          MENTION_COUNT_30D: number;
          PROJECT_RANK?: number;
        }>(topProjectsQuery, sovParams),
        includeMentions
          ? this.snowflakeService.execute<MentionRow>(positiveMentionsQuery, [resolved.startDate, resolved.endDate, ...mentionsParams])
          : Promise.resolve(emptyMentionRows),
        includeMentions
          ? this.snowflakeService.execute<MentionRow>(negativeMentionsQuery, [resolved.startDate, resolved.endDate, ...mentionsParams])
          : Promise.resolve(emptyMentionRows),
      ]);

      if (summaryResult.rows.length === 0) {
        return defaultResponse;
      }

      const summary = summaryResult.rows[0];
      const totalMentions = summary.TOTAL_MENTIONS ?? 0;
      const positivePct = summary.POSITIVE_PCT ?? 0;
      const negativePct = summary.NEGATIVE_PCT ?? 0;
      const neutralPct = Number(Math.max(0, 100 - positivePct - negativePct).toFixed(1));

      // No sentiment time-series available yet — surface 0 until a dedicated
      // sentiment time-series (e.g., SENTIMENT_MOM_CHANGE_PCT) ships.
      const sentimentMomChangePp = 0;

      // Mention volume MoM: compute from the two most recent months in trendResult.
      // trendResult is ordered DESC, so [0] = latest, [1] = previous. The series
      // only contains months with mention rows, so a genuine MoM additionally
      // requires: (a) the two rows are ADJACENT calendar months, and (b) the
      // newest row is the final month of the REQUESTED period (not a stale
      // older pair). resolved.endDate is the exclusive first-of-next-month
      // boundary, so the expected newest month is one ordinal below it —
      // wall-clock "now" would permanently zero MoM for historical periods.
      let mentionMomChangePct: number | null = null;
      if (trendResult.rows.length >= 2) {
        const rowOrdinal = (value: string | Date): number => {
          const date = new Date(value);
          return date.getUTCFullYear() * 12 + date.getUTCMonth();
        };
        const periodEnd = new Date(resolved.endDate);
        const expectedNewestOrdinal = periodEnd.getUTCFullYear() * 12 + periodEnd.getUTCMonth() - 1;
        const newestOrdinal = rowOrdinal(trendResult.rows[0].MONTH_START_DATE);
        const priorOrdinal = rowOrdinal(trendResult.rows[1].MONTH_START_DATE);
        const validPair = newestOrdinal - priorOrdinal === 1 && newestOrdinal >= expectedNewestOrdinal;
        const current = trendResult.rows[0].MENTION_COUNT ?? 0;
        const previous = trendResult.rows[1].MENTION_COUNT ?? 0;
        if (validPair && previous > 0) {
          mentionMomChangePct = Number((((current - previous) / previous) * 100).toFixed(2));
        }
      }

      const monthlyMentions: NorthStarMonthlyDataPoint[] = [...trendResult.rows].reverse().map((row) => {
        const date = new Date(row.MONTH_START_DATE);
        return {
          // Display-only today, but pinned to UTC to match the convention for
          // month labels elsewhere (a non-UTC server would shift the label).
          month: date.toLocaleDateString('en-US', { month: 'short', year: 'numeric', timeZone: 'UTC' }),
          value: row.MENTION_COUNT ?? 0,
        };
      });

      const topProjects: BrandHealthTopProject[] = projectsResult.rows.map((row) => ({
        name: row.PROJECT_NAME ?? '',
        mentions: row.MENTION_COUNT_30D ?? 0,
      }));

      const mapMention = (row: MentionRow): BrandHealthMention => ({
        title: row.TITLE ?? '',
        body: row.BODY ?? '',
        author: row.AUTHOR ?? '',
        authorProfileLink: row.AUTHOR_PROFILE_LINK ?? '',
        sourcePlatform: row.SOURCE_PLATFORM ?? '',
        socialNetwork: row.SOCIAL_NETWORK ?? '',
        sentiment: (row.SENTIMENT as BrandHealthMention['sentiment']) ?? 'neutral',
        url: row.URL ?? '',
        mentionDate: row.MENTION_TS ? new Date(row.MENTION_TS).toISOString() : '',
      });

      return {
        totalMentions,
        sentiment: { positive: positivePct, neutral: neutralPct, negative: negativePct },
        sentimentMomChangePp,
        mentionMomChangePct,
        trend: (mentionMomChangePct ?? 0) >= 0 ? 'up' : 'down',
        monthlyMentions,
        topProjects,
        topPositiveMentions: positiveMentionsResult.rows.map(mapMention),
        topNegativeMentions: negativeMentionsResult.rows.map(mapMention),
      };
    } catch (error) {
      logger.error(undefined, 'get_brand_health', startTime, error instanceof Error ? error : new Error(String(error)), {
        foundation_slug: foundationSlug,
      });
      throw error;
    }
  }

  /**
   * Get marketing-attributed revenue metrics from Snowflake
   * Queries ANALYTICS.PLATINUM_LFX_ONE.PIPELINE_SUMMARY and PAID_ADS_ATTRIBUTION
   */
  public async getRevenueImpact(foundationSlug: string, classification?: string, period?: ResolvedPeriodRange): Promise<RevenueImpactResponse> {
    const startTime = Date.now();
    logger.debug(undefined, 'get_revenue_impact', 'Fetching revenue impact from Snowflake', {
      foundation_slug: foundationSlug,
      classification,
      period: period?.label,
    });

    try {
      const isUmbrella = foundationSlug === 'tlf';
      const classificationFilter = classification ? 'AND LF_SUB_DOMAIN_CLASSIFICATION = ?' : '';
      const classificationParams = classification ? [classification] : [];
      const resolved = period ?? this.defaultPeriodRange();

      // PIPELINE_SUMMARY uses pre-computed _YTD columns — cannot be month-filtered
      const pipelineQuery = isUmbrella
        ? `
        SELECT SUM(TOTAL_PIPELINE_YTD) AS TOTAL_PIPELINE_YTD, SUM(WON_REVENUE_YTD) AS WON_REVENUE_YTD,
               SUM(LOST_REVENUE_YTD) AS LOST_REVENUE_YTD, SUM(OPEN_PIPELINE_YTD) AS OPEN_PIPELINE_YTD,
               SUM(TOTAL_DEALS_YTD) AS TOTAL_DEALS_YTD, SUM(WON_DEALS_YTD) AS WON_DEALS_YTD,
               SUM(LOST_DEALS_YTD) AS LOST_DEALS_YTD, SUM(OPEN_DEALS_YTD) AS OPEN_DEALS_YTD,
               AVG(AVG_WON_DEAL_SIZE_YTD) AS AVG_WON_DEAL_SIZE_YTD, AVG(CONVERSION_RATE_YTD) AS CONVERSION_RATE_YTD,
               SUM(WON_REVENUE_PRIOR_YEAR) AS WON_REVENUE_PRIOR_YEAR, AVG(WON_REVENUE_YOY_CHANGE_PCT) AS WON_REVENUE_YOY_CHANGE_PCT
        FROM ANALYTICS.PLATINUM_LFX_ONE.PIPELINE_SUMMARY
        ${classification ? 'WHERE LF_SUB_DOMAIN_CLASSIFICATION = ?' : ''}
      `
        : `
        SELECT SUM(TOTAL_PIPELINE_YTD) AS TOTAL_PIPELINE_YTD, SUM(WON_REVENUE_YTD) AS WON_REVENUE_YTD,
               SUM(LOST_REVENUE_YTD) AS LOST_REVENUE_YTD, SUM(OPEN_PIPELINE_YTD) AS OPEN_PIPELINE_YTD,
               SUM(TOTAL_DEALS_YTD) AS TOTAL_DEALS_YTD, SUM(WON_DEALS_YTD) AS WON_DEALS_YTD,
               SUM(LOST_DEALS_YTD) AS LOST_DEALS_YTD, SUM(OPEN_DEALS_YTD) AS OPEN_DEALS_YTD,
               AVG(AVG_WON_DEAL_SIZE_YTD) AS AVG_WON_DEAL_SIZE_YTD, AVG(CONVERSION_RATE_YTD) AS CONVERSION_RATE_YTD,
               SUM(WON_REVENUE_PRIOR_YEAR) AS WON_REVENUE_PRIOR_YEAR, AVG(WON_REVENUE_YOY_CHANGE_PCT) AS WON_REVENUE_YOY_CHANGE_PCT
        FROM ANALYTICS.PLATINUM_LFX_ONE.PIPELINE_SUMMARY
        WHERE FOUNDATION_SLUG = ?
          ${classificationFilter}
      `;

      // PAID_ADS_ATTRIBUTION uses pre-computed _YTD columns — cannot be month-filtered
      const paidAdsQuery = isUmbrella
        ? `
        SELECT SUM(TOTAL_SPEND_YTD) AS TOTAL_SPEND_YTD, SUM(TOTAL_IMPRESSIONS_YTD) AS TOTAL_IMPRESSIONS_YTD,
               SUM(TOTAL_CLICKS_YTD) AS TOTAL_CLICKS_YTD,
               CASE WHEN SUM(TOTAL_SPEND_YTD) > 0 THEN SUM(LINEAR_REVENUE_YTD) / SUM(TOTAL_SPEND_YTD) ELSE 0 END AS LINEAR_ROAS_YTD,
               CASE WHEN SUM(TOTAL_CLICKS_YTD) > 0 THEN SUM(TOTAL_SPEND_YTD) / SUM(TOTAL_CLICKS_YTD) ELSE 0 END AS AVG_CPC_YTD,
               CASE WHEN SUM(TOTAL_IMPRESSIONS_YTD) > 0 THEN SUM(TOTAL_CLICKS_YTD) / SUM(TOTAL_IMPRESSIONS_YTD) * 100 ELSE 0 END AS CTR_YTD,
               SUM(FIRST_TOUCH_REVENUE_YTD) AS FIRST_TOUCH_REVENUE_YTD, SUM(LAST_TOUCH_REVENUE_YTD) AS LAST_TOUCH_REVENUE_YTD,
               SUM(LINEAR_REVENUE_YTD) AS LINEAR_REVENUE_YTD, SUM(TIME_DECAY_REVENUE_YTD) AS TIME_DECAY_REVENUE_YTD,
               AVG(SPEND_YOY_CHANGE_PCT) AS SPEND_YOY_CHANGE_PCT, AVG(IMPRESSIONS_YOY_CHANGE_PCT) AS IMPRESSIONS_YOY_CHANGE_PCT
        FROM ANALYTICS.PLATINUM_LFX_ONE.PAID_ADS_ATTRIBUTION
        ${classification ? 'WHERE LF_SUB_DOMAIN_CLASSIFICATION = ?' : ''}
      `
        : `
        SELECT SUM(TOTAL_SPEND_YTD) AS TOTAL_SPEND_YTD, SUM(TOTAL_IMPRESSIONS_YTD) AS TOTAL_IMPRESSIONS_YTD,
               SUM(TOTAL_CLICKS_YTD) AS TOTAL_CLICKS_YTD,
               CASE WHEN SUM(TOTAL_SPEND_YTD) > 0 THEN SUM(LINEAR_REVENUE_YTD) / SUM(TOTAL_SPEND_YTD) ELSE 0 END AS LINEAR_ROAS_YTD,
               CASE WHEN SUM(TOTAL_CLICKS_YTD) > 0 THEN SUM(TOTAL_SPEND_YTD) / SUM(TOTAL_CLICKS_YTD) ELSE 0 END AS AVG_CPC_YTD,
               CASE WHEN SUM(TOTAL_IMPRESSIONS_YTD) > 0 THEN SUM(TOTAL_CLICKS_YTD) / SUM(TOTAL_IMPRESSIONS_YTD) * 100 ELSE 0 END AS CTR_YTD,
               SUM(FIRST_TOUCH_REVENUE_YTD) AS FIRST_TOUCH_REVENUE_YTD, SUM(LAST_TOUCH_REVENUE_YTD) AS LAST_TOUCH_REVENUE_YTD,
               SUM(LINEAR_REVENUE_YTD) AS LINEAR_REVENUE_YTD, SUM(TIME_DECAY_REVENUE_YTD) AS TIME_DECAY_REVENUE_YTD,
               AVG(SPEND_YOY_CHANGE_PCT) AS SPEND_YOY_CHANGE_PCT, AVG(IMPRESSIONS_YOY_CHANGE_PCT) AS IMPRESSIONS_YOY_CHANGE_PCT
        FROM ANALYTICS.PLATINUM_LFX_ONE.PAID_ADS_ATTRIBUTION
        WHERE FOUNDATION_SLUG = ?
          ${classificationFilter}
      `;

      // Attribution channels — period range, aggregated by paid-social channel
      const channelsQuery = isUmbrella
        ? `
        SELECT CHANNEL, SUM(IMPRESSIONS) AS IMPRESSIONS
        FROM ANALYTICS.PLATINUM_LFX_ONE.PAID_SOCIAL_REACH_BY_PROJECT_CHANNEL_MONTH
        WHERE CAMPAIGN_MONTH >= TO_DATE(?)
          AND CAMPAIGN_MONTH < TO_DATE(?)
          ${classificationFilter}
        GROUP BY CHANNEL
        ORDER BY IMPRESSIONS DESC
      `
        : `
        SELECT CHANNEL, SUM(IMPRESSIONS) AS IMPRESSIONS
        FROM ANALYTICS.PLATINUM_LFX_ONE.PAID_SOCIAL_REACH_BY_PROJECT_CHANNEL_MONTH
        WHERE FOUNDATION_SLUG = ?
          AND CAMPAIGN_MONTH >= TO_DATE(?)
          AND CAMPAIGN_MONTH < TO_DATE(?)
          ${classificationFilter}
        GROUP BY CHANNEL
        ORDER BY IMPRESSIONS DESC
      `;

      // Paid media monthly trend — period range
      const monthlyTrendQuery = isUmbrella
        ? `
        SELECT CAMPAIGN_MONTH,
               SUM(SPEND) AS SPEND,
               SUM(FIRST_TOUCH_REVENUE) AS FIRST_TOUCH_REVENUE,
               SUM(IMPRESSIONS) AS IMPRESSIONS,
               CASE WHEN SUM(SPEND) > 0 THEN SUM(FIRST_TOUCH_REVENUE) / SUM(SPEND) ELSE 0 END AS FIRST_TOUCH_ROAS
        FROM ANALYTICS.PLATINUM_LFX_ONE.PAID_SOCIAL_REACH_BY_PROJECT_MONTH
        WHERE CAMPAIGN_MONTH >= TO_DATE(?)
          AND CAMPAIGN_MONTH < TO_DATE(?)
          ${classificationFilter}
        GROUP BY CAMPAIGN_MONTH
        ORDER BY CAMPAIGN_MONTH DESC
      `
        : `
        SELECT CAMPAIGN_MONTH,
               SUM(SPEND) AS SPEND,
               SUM(FIRST_TOUCH_REVENUE) AS FIRST_TOUCH_REVENUE,
               SUM(IMPRESSIONS) AS IMPRESSIONS,
               CASE WHEN SUM(SPEND) > 0 THEN SUM(FIRST_TOUCH_REVENUE) / SUM(SPEND) ELSE 0 END AS FIRST_TOUCH_ROAS
        FROM ANALYTICS.PLATINUM_LFX_ONE.PAID_SOCIAL_REACH_BY_PROJECT_MONTH
        WHERE FOUNDATION_SLUG = ?
          AND CAMPAIGN_MONTH >= TO_DATE(?)
          AND CAMPAIGN_MONTH < TO_DATE(?)
          ${classificationFilter}
        GROUP BY CAMPAIGN_MONTH
        ORDER BY CAMPAIGN_MONTH DESC
      `;

      // Per-project per-channel impressions — period range
      const projectBreakdownQuery = isUmbrella
        ? `
        SELECT PROJECT_NAME, CHANNEL, SUM(IMPRESSIONS) AS IMPRESSIONS
        FROM ANALYTICS.PLATINUM_LFX_ONE.PAID_SOCIAL_REACH_BY_PROJECT_CHANNEL_MONTH
        WHERE CAMPAIGN_MONTH >= TO_DATE(?)
          AND CAMPAIGN_MONTH < TO_DATE(?)
          ${classificationFilter}
        GROUP BY PROJECT_NAME, CHANNEL
        ORDER BY PROJECT_NAME, IMPRESSIONS DESC
      `
        : `
        SELECT PROJECT_NAME, CHANNEL, SUM(IMPRESSIONS) AS IMPRESSIONS
        FROM ANALYTICS.PLATINUM_LFX_ONE.PAID_SOCIAL_REACH_BY_PROJECT_CHANNEL_MONTH
        WHERE FOUNDATION_SLUG = ?
          AND CAMPAIGN_MONTH >= TO_DATE(?)
          AND CAMPAIGN_MONTH < TO_DATE(?)
          ${classificationFilter}
        GROUP BY PROJECT_NAME, CHANNEL
        ORDER BY PROJECT_NAME, IMPRESSIONS DESC
      `;

      // Event-registration attribution — per-channel totals, period range
      const eventAttrChannelQuery = isUmbrella
        ? `
        SELECT CHANNEL,
               SUM(SESSIONS) AS SESSIONS,
               SUM(UNIQUE_VISITORS) AS UNIQUE_VISITORS,
               SUM(LAST_TOUCH_REVENUE) AS LAST_TOUCH_REVENUE
        FROM ANALYTICS.PLATINUM_LFX_ONE.EVENT_REGISTRATION_ATTRIBUTION
        WHERE SESSION_MONTH >= TO_DATE(?)
          AND SESSION_MONTH < TO_DATE(?)
          ${classificationFilter}
        GROUP BY CHANNEL
        ORDER BY SESSIONS DESC
      `
        : `
        SELECT CHANNEL,
               SUM(SESSIONS) AS SESSIONS,
               SUM(UNIQUE_VISITORS) AS UNIQUE_VISITORS,
               SUM(LAST_TOUCH_REVENUE) AS LAST_TOUCH_REVENUE
        FROM ANALYTICS.PLATINUM_LFX_ONE.EVENT_REGISTRATION_ATTRIBUTION
        WHERE FOUNDATION_SLUG = ?
          AND SESSION_MONTH >= TO_DATE(?)
          AND SESSION_MONTH < TO_DATE(?)
          ${classificationFilter}
        GROUP BY CHANNEL
        ORDER BY SESSIONS DESC
      `;

      // Event-registration attribution — monthly sessions by channel (stacked bar)
      const eventAttrMonthlyQuery = isUmbrella
        ? `
        SELECT TO_CHAR(SESSION_MONTH, 'YYYY-MM') AS MONTH, CHANNEL, SUM(SESSIONS) AS SESSIONS, SUM(LAST_TOUCH_REVENUE) AS LAST_TOUCH_REVENUE
        FROM ANALYTICS.PLATINUM_LFX_ONE.EVENT_REGISTRATION_ATTRIBUTION
        WHERE SESSION_MONTH >= TO_DATE(?)
          AND SESSION_MONTH < TO_DATE(?)
          ${classificationFilter}
        GROUP BY SESSION_MONTH, CHANNEL
        ORDER BY SESSION_MONTH ASC
      `
        : `
        SELECT TO_CHAR(SESSION_MONTH, 'YYYY-MM') AS MONTH, CHANNEL, SUM(SESSIONS) AS SESSIONS, SUM(LAST_TOUCH_REVENUE) AS LAST_TOUCH_REVENUE
        FROM ANALYTICS.PLATINUM_LFX_ONE.EVENT_REGISTRATION_ATTRIBUTION
        WHERE FOUNDATION_SLUG = ?
          AND SESSION_MONTH >= TO_DATE(?)
          AND SESSION_MONTH < TO_DATE(?)
          ${classificationFilter}
        GROUP BY SESSION_MONTH, CHANNEL
        ORDER BY SESSION_MONTH ASC
      `;

      const [pipelineResult, adsResult, channelsResult, monthlyTrendResult, projectBreakdownResult, eventAttrChannelResult, eventAttrMonthlyResult] =
        await Promise.all([
          this.snowflakeService.execute<{
            TOTAL_PIPELINE_YTD: number;
            WON_REVENUE_YTD: number;
            LOST_REVENUE_YTD: number;
            OPEN_PIPELINE_YTD: number;
            TOTAL_DEALS_YTD: number;
            WON_DEALS_YTD: number;
            LOST_DEALS_YTD: number;
            OPEN_DEALS_YTD: number;
            AVG_WON_DEAL_SIZE_YTD: number;
            CONVERSION_RATE_YTD: number;
            WON_REVENUE_PRIOR_YEAR: number;
            WON_REVENUE_YOY_CHANGE_PCT: number;
          }>(pipelineQuery, isUmbrella ? [...classificationParams] : [foundationSlug, ...classificationParams]),
          this.snowflakeService.execute<{
            TOTAL_SPEND_YTD: number;
            TOTAL_IMPRESSIONS_YTD: number;
            TOTAL_CLICKS_YTD: number;
            LINEAR_ROAS_YTD: number;
            AVG_CPC_YTD: number;
            CTR_YTD: number;
            FIRST_TOUCH_REVENUE_YTD: number;
            LAST_TOUCH_REVENUE_YTD: number;
            LINEAR_REVENUE_YTD: number;
            TIME_DECAY_REVENUE_YTD: number;
            SPEND_YOY_CHANGE_PCT: number;
            IMPRESSIONS_YOY_CHANGE_PCT: number;
          }>(paidAdsQuery, isUmbrella ? [...classificationParams] : [foundationSlug, ...classificationParams]),
          this.snowflakeService.execute<{
            CHANNEL: string;
            IMPRESSIONS: number;
          }>(
            channelsQuery,
            isUmbrella
              ? [resolved.startDate, resolved.endDate, ...classificationParams]
              : [foundationSlug, resolved.startDate, resolved.endDate, ...classificationParams]
          ),
          this.snowflakeService.execute<{
            CAMPAIGN_MONTH: string;
            SPEND: number;
            FIRST_TOUCH_REVENUE: number;
            IMPRESSIONS: number;
            FIRST_TOUCH_ROAS: number;
          }>(
            monthlyTrendQuery,
            isUmbrella
              ? [this.trendStartDate(resolved), resolved.endDate, ...classificationParams]
              : [foundationSlug, this.trendStartDate(resolved), resolved.endDate, ...classificationParams]
          ),
          this.snowflakeService.execute<{
            PROJECT_NAME: string;
            CHANNEL: string;
            IMPRESSIONS: number;
          }>(
            projectBreakdownQuery,
            isUmbrella
              ? [resolved.startDate, resolved.endDate, ...classificationParams]
              : [foundationSlug, resolved.startDate, resolved.endDate, ...classificationParams]
          ),
          this.snowflakeService.execute<{
            CHANNEL: string;
            SESSIONS: number;
            UNIQUE_VISITORS: number;
            LAST_TOUCH_REVENUE: number;
          }>(
            eventAttrChannelQuery,
            isUmbrella
              ? [resolved.startDate, resolved.endDate, ...classificationParams]
              : [foundationSlug, resolved.startDate, resolved.endDate, ...classificationParams]
          ),
          this.snowflakeService.execute<{
            MONTH: string;
            CHANNEL: string;
            SESSIONS: number;
            LAST_TOUCH_REVENUE: number;
          }>(
            eventAttrMonthlyQuery,
            isUmbrella
              ? [resolved.startDate, resolved.endDate, ...classificationParams]
              : [foundationSlug, resolved.startDate, resolved.endDate, ...classificationParams]
          ),
        ]);

      const pipeline = pipelineResult.rows.length > 0 ? pipelineResult.rows[0] : null;
      const ads = adsResult.rows.length > 0 ? adsResult.rows[0] : null;
      const channelRows = channelsResult.rows;
      const totalChannelImpressions = channelRows.reduce((sum, r) => sum + (r.IMPRESSIONS ?? 0), 0);
      const attributionChannels =
        totalChannelImpressions > 0
          ? channelRows.map((r) => ({
              channel: r.CHANNEL,
              impressions: r.IMPRESSIONS ?? 0,
              percentage: Number((((r.IMPRESSIONS ?? 0) / totalChannelImpressions) * 100).toFixed(1)),
            }))
          : [];

      const monthlyTrend = [...monthlyTrendResult.rows].reverse().map((r) => ({
        month: r.CAMPAIGN_MONTH,
        spend: r.SPEND ?? 0,
        revenue: r.FIRST_TOUCH_REVENUE ?? 0,
        impressions: r.IMPRESSIONS ?? 0,
        roas: r.FIRST_TOUCH_ROAS ?? 0,
      }));

      const projectMap = new Map<string, { total: number; channels: Record<string, number> }>();
      for (const r of projectBreakdownResult.rows) {
        const impressions = r.IMPRESSIONS ?? 0;
        const entry = projectMap.get(r.PROJECT_NAME) ?? { total: 0, channels: {} };
        entry.total += impressions;
        entry.channels[r.CHANNEL] = (entry.channels[r.CHANNEL] ?? 0) + impressions;
        projectMap.set(r.PROJECT_NAME, entry);
      }
      const projectBreakdown = Array.from(projectMap.entries())
        .map(([project, { total, channels }]) => ({
          project,
          totalImpressions: total,
          channelImpressions: channels,
        }))
        .sort((a, b) => b.totalImpressions - a.totalImpressions);

      const eventAttrChannelBreakdown = eventAttrChannelResult.rows.map((r) => ({
        channel: r.CHANNEL,
        sessions: r.SESSIONS ?? 0,
        uniqueVisitors: r.UNIQUE_VISITORS ?? 0,
        lastTouchRevenue: r.LAST_TOUCH_REVENUE ?? 0,
      }));
      const eventAttrMonthlyTrend = eventAttrMonthlyResult.rows.map((r) => ({
        month: r.MONTH,
        channel: r.CHANNEL,
        sessions: r.SESSIONS ?? 0,
        lastTouchRevenue: r.LAST_TOUCH_REVENUE ?? 0,
      }));

      const pipelineInfluenced = pipeline?.TOTAL_PIPELINE_YTD ?? 0;
      const wonRevenue = pipeline?.WON_REVENUE_YTD ?? 0;
      const wonDeals = pipeline?.WON_DEALS_YTD ?? 0;
      const totalDeals = pipeline?.TOTAL_DEALS_YTD ?? 0;
      // In umbrella mode, recompute KPIs from the summed totals so the TLF headline stays consistent
      // with the aggregated revenue/deal numbers (AVG across foundations weights small and large equally).
      const priorYearRevenue = pipeline?.WON_REVENUE_PRIOR_YEAR ?? 0;
      const umbrellaChangePct = priorYearRevenue > 0 ? ((wonRevenue - priorYearRevenue) / priorYearRevenue) * 100 : 0;
      const changePercentage = isUmbrella ? umbrellaChangePct : (pipeline?.WON_REVENUE_YOY_CHANGE_PCT ?? 0);
      const umbrellaMatchRate = totalDeals > 0 ? (wonDeals / totalDeals) * 100 : 0;
      const matchRate = isUmbrella ? umbrellaMatchRate : (pipeline?.CONVERSION_RATE_YTD ?? 0);

      return {
        pipelineInfluenced,
        revenueAttributed: wonRevenue,
        matchRate,
        changePercentage,
        trend: changePercentage >= 0 ? 'up' : 'down',
        attributionModels: {
          linear: ads?.LINEAR_REVENUE_YTD ?? 0,
          firstTouch: ads?.FIRST_TOUCH_REVENUE_YTD ?? 0,
          lastTouch: ads?.LAST_TOUCH_REVENUE_YTD ?? 0,
        },
        engagementTypes: pipeline
          ? [
              { type: 'Won', percentage: totalDeals > 0 ? Number(((pipeline.WON_DEALS_YTD / totalDeals) * 100).toFixed(1)) : 0 },
              { type: 'Lost', percentage: totalDeals > 0 ? Number(((pipeline.LOST_DEALS_YTD / totalDeals) * 100).toFixed(1)) : 0 },
              { type: 'Open', percentage: totalDeals > 0 ? Number(((pipeline.OPEN_DEALS_YTD / totalDeals) * 100).toFixed(1)) : 0 },
            ]
          : [],
        paidMedia: {
          // Prefer the summed LINEAR_REVENUE_YTD over reconstructing from avg(roas) * sum(spend),
          // which misstates revenue in umbrella mode and drifts from rounding in single-foundation mode.
          roas: (() => {
            const spend = ads?.TOTAL_SPEND_YTD ?? 0;
            const revenue = ads?.LINEAR_REVENUE_YTD ?? 0;
            if (isUmbrella) return spend > 0 ? revenue / spend : 0;
            return ads?.LINEAR_ROAS_YTD ?? 0;
          })(),
          impressions: ads?.TOTAL_IMPRESSIONS_YTD ?? 0,
          adSpend: ads?.TOTAL_SPEND_YTD ?? 0,
          adRevenue: ads?.LINEAR_REVENUE_YTD ?? 0,
          monthlyTrend,
        },
        attributionChannels,
        projectBreakdown,
        eventRegistrationAttribution: {
          channelBreakdown: eventAttrChannelBreakdown,
          monthlyTrend: eventAttrMonthlyTrend,
        },
      };
    } catch (error) {
      logger.error(undefined, 'get_revenue_impact', startTime, error instanceof Error ? error : new Error(String(error)), {
        foundation_slug: foundationSlug,
      });
      throw error;
    }
  }

  /**
   * Resolves every project UID under a foundation that a caller should scope by — the foundation
   * itself and every project nested beneath it at any depth, regardless of whether an intermediate
   * parent is itself a sub-foundation or an ordinary project (e.g. NeoNephos under Linux Foundation
   * Europe, or a plain project's own child project). Historically this only walked direct children,
   * so a foundation's own sub-foundations' committees/meetings were silently invisible to every
   * caller (my-committees, the 3 user-meetings endpoints, the public foundation directory, and
   * `org-lens-board-committee.service.ts`'s `resolveFamilyProjectUids`) — GH-2382. A later revision
   * only recursed into children flagged as sub-foundations (via {@link discoverSubFoundations}),
   * which still dropped descendants nested under an ordinary (non-foundation) project — the
   * repository explicitly supports child projects of "a foundation or project"
   * (see {@link getChildProjects}) — so every discovered project UID is now queued for its own
   * child lookup, not just the foundation-flagged ones (PR #2436 review, Copilot).
   *
   * Traversal is a breadth-first queue bounded by {@link FOUNDATION_DESCENDANT_TRAVERSAL_MAX_DEPTH}
   * levels and {@link FOUNDATION_DESCENDANT_TRAVERSAL_MAX_NODES} total containers fetched — the same
   * caps `discoverSubFoundations` uses for its own tree walk, reused here since this traverses the
   * same project hierarchy. A foundation whose descendant-container count exceeds the node budget
   * still has every UID discovered up to that point included, but containers past the budget are
   * never themselves queried, so their own children are silently omitted from this result — the
   * same intentional depth/node-capped tradeoff `discoverSubFoundations` documents.
   * @param req - Express request object
   * @param foundationUid - The foundation UID to resolve descendant project UIDs for
   * @returns Array of UIDs including the foundation itself and every project discovered while
   *   walking its full descendant tree, up to the depth/node caps above
   * @param options.onIncomplete - Called when a container's child lookup fails and its children are
   *   left out. The cap-bounded result above is stable, but this one is transient, so a caller that
   *   caches the UIDs uses it to avoid storing a scope that a retry would complete.
   */
  public async getFoundationProjectUids(req: Request, foundationUid: string, options: { onIncomplete?: () => void } = {}): Promise<string[]> {
    logger.debug(req, 'get_foundation_project_uids', 'Resolving descendant projects for foundation', { foundation_uid: foundationUid });

    const uids = new Set<string>([foundationUid]);
    const containers: { uid: string; depth: number }[] = [{ uid: foundationUid, depth: 0 }];
    let cursor = 0;
    let nodesTraversed = 0;
    const fetchChildrenWorker = async (): Promise<void> => {
      while (cursor < containers.length) {
        if (nodesTraversed >= FOUNDATION_DESCENDANT_TRAVERSAL_MAX_NODES) {
          logger.warning(req, 'get_foundation_project_uids', 'Hit max traversal node count, stopping traversal', {
            foundation_uid: foundationUid,
            max_nodes: FOUNDATION_DESCENDANT_TRAVERSAL_MAX_NODES,
          });
          return;
        }
        // Both increments happen synchronously (no `await` between them and the queue read above),
        // so concurrent workers can't double-consume the same slot or overrun the node budget.
        const { uid: containerUid, depth } = containers[cursor++];
        nodesTraversed += 1;
        try {
          // failOnPartial: true — this UID set drives scope filtering (set membership), so a
          // later-page failure must throw rather than silently keep only the earlier pages. The
          // surrounding try/catch already degrades gracefully per-container on a thrown error.
          const resources = await fetchAllQueryResources<{ uid: string; slug?: string }>(
            req,
            (pageToken) =>
              this.microserviceProxy.proxyRequest<QueryServiceResponse<{ uid: string; slug?: string }>>(req, 'LFX_V2_SERVICE', '/query/resources', 'GET', {
                type: 'project',
                parent: `project:${containerUid}`,
                page_size: QUERY_SERVICE_PAGE_SIZE,
                ...(pageToken && { page_token: pageToken }),
              }),
            { failOnPartial: true }
          );
          for (const r of resources) {
            // Skip ROOT — administrative pseudo-project, never a real foundation child.
            if (r.uid && r.slug !== ROOT_PROJECT_SLUG) {
              uids.add(r.uid);
              // Queue every discovered project — not just sub-foundations — for its own child
              // lookup, so a plain project's own children are found too (see doc comment above).
              if (depth + 1 < FOUNDATION_DESCENDANT_TRAVERSAL_MAX_DEPTH) {
                containers.push({ uid: r.uid, depth: depth + 1 });
              }
            }
          }
        } catch (error) {
          // If one container's child lookup fails, keep the rest — a partial result across
          // a wide descendant tree is better than dropping all of them.
          options.onIncomplete?.();
          logger.warning(req, 'get_foundation_project_uids', 'Failed to resolve children for a container, omitting its direct children', {
            foundation_uid: foundationUid,
            container_uid: containerUid,
            error: error instanceof Error ? error.message : String(error),
          });
        }
      }
    };
    const poolSize = Math.min(FOUNDATION_DESCENDANT_TRAVERSAL_SIBLING_CONCURRENCY, FOUNDATION_DESCENDANT_TRAVERSAL_MAX_NODES);
    await Promise.all(Array.from({ length: poolSize }, () => fetchChildrenWorker()));

    if (uids.size > QUERY_SERVICE_FILTERS_OR_BATCH_SIZE) {
      // Callers (e.g. buildProjectScopeFilters in user.service.ts, and public-groups.controller.ts's
      // fetchPublicCommitteesForProjects) put this whole set into a single unbatched `filters_or`
      // filter or a per-UID fan-out — flag when a foundation's descendant count crosses the batch
      // size the repo already treats as query-service's practical `filters_or` ceiling elsewhere
      // (see QUERY_SERVICE_FILTERS_OR_BATCH_SIZE usage in user.service.ts), so an under-return or
      // fan-out spike here is visible in logs rather than silently truncated by query-service.
      // KNOWN LIMITATION (not fixed by this change): this resolves the sub-foundation tree correctly,
      // which means the descendant set can now legitimately exceed this threshold for large umbrella
      // foundations, where before it never could. Actually chunking buildProjectScopeFilters (across
      // its 3 call sites) and fetchPublicCommitteesForProjects's per-UID fan-out is deferred as a
      // follow-up — out of scope for this fix per repo PR-size discipline.
      logger.warning(
        req,
        'get_foundation_project_uids',
        'Foundation descendant UID count exceeds the filters_or batch size; scoped queries using this set are unbatched and may be truncated by query-service',
        {
          foundation_uid: foundationUid,
          count: uids.size,
          batch_size: QUERY_SERVICE_FILTERS_OR_BATCH_SIZE,
        }
      );
    }

    logger.debug(req, 'get_foundation_project_uids', 'Resolved foundation project UIDs', { foundation_uid: foundationUid, count: uids.size });
    return Array.from(uids);
  }

  /**
   * Enrich items that have a project_uid with project metadata (name, slug, is_foundation, parent_uid, logo_url).
   * Resolves every referenced project in one batched query-service lookup (`getProjectsByIds`,
   * 100 uids per `filters_or` query, fail-soft per batch) instead of fanning out to per-project
   * `getProjectById` calls — and ungated, so callers without a direct project viewer relation
   * still resolve name/slug/tier/parent (near-live from the index rather than the live record).
   * `onBatchFailure` reports a degraded response without changing the fail-soft result.
   */
  public async enrichWithProjectData<T extends { project_uid: string }>(
    req: Request,
    items: T[],
    options?: ApiRequestOptions,
    onBatchFailure?: () => void
  ): Promise<(T & { project_name: string; project_slug: string; is_foundation?: boolean; parent_project_uid: string; project_logo_url: string })[]> {
    const projectUids = [...new Set(items.map((item) => item.project_uid).filter(Boolean))];

    logger.debug(req, 'enrich_with_project_data', 'Enriching items with project metadata', {
      item_count: items.length,
      unique_projects: projectUids.length,
    });

    const lookup = onBatchFailure ? { onBatchFailure } : undefined;
    const projectMap = await this.getProjectsByIds(req, projectUids, options, lookup);

    logger.debug(req, 'enrich_with_project_data', 'Project enrichment complete', {
      resolved: projectMap.size,
      unresolved: projectUids.length - projectMap.size,
    });

    return items.map((item) => {
      const project = projectMap.get(item.project_uid);
      return {
        ...item,
        project_name: project?.name || (item as any).project_name || '',
        project_slug: project?.slug || (item as any).project_slug || '',
        // Leave is_foundation absent (not false) when the lookup fails — consumers like
        // getEntityCommands treat undefined as "tier unknown" and fall back safely,
        // whereas a coerced false would mislabel a foundation-owned entity as project-owned.
        // Mirrors the meeting-detail enrichment's fail-soft contract.
        is_foundation: project ? computeIsFoundation(project) : ((item as any).is_foundation ?? undefined),
        parent_project_uid: project?.parent_uid || (item as any).parent_project_uid || '',
        project_logo_url: project?.logo_url || (item as any).project_logo_url || '',
      };
    });
  }

  /**
   * Get aggregated analytics across multiple foundations in a single request
   * Fetches total projects, total members, value concentration, and health score
   * distribution for each slug in parallel, then aggregates.
   * Individual foundation failures are handled gracefully — they are logged and skipped.
   * @param req - Express request for logger correlation
   * @param slugs - Array of foundation slugs (e.g., ['cncf', 'tlf', 'lf-energy'])
   * @returns Aggregated totals and per-foundation breakdown
   */
  public async getMultiFoundationSummary(req: Request, slugs: string[]): Promise<MultiFoundationSummaryResponse> {
    logger.debug(req, 'get_multi_foundation_summary', 'Fetching analytics for multiple foundations', {
      slug_count: slugs.length,
      slugs,
    });

    const perFoundation: Record<string, PerFoundationAnalytics> = {};
    const aggregated = { totalValue: 0, totalProjects: 0, totalMembers: 0 };

    const emptyHealthScores = (): FoundationHealthScoreDistributionResponse => ({
      excellent: 0,
      healthy: 0,
      fair: 0,
      concerning: 0,
      critical: 0,
      unscored: 0,
    });

    const batch = await this.getMultiFoundationSummaryBatch(req, slugs).catch((error) => {
      logger.warning(req, 'get_multi_foundation_summary', 'Batched Snowflake query failed, returning zeroed defaults', {
        stage: 'batch_query',
        err: error,
      });
      return {
        totalProjectsBySlug: new Map<string, number>(),
        totalMembersBySlug: new Map<string, number>(),
        totalValueBySlug: new Map<string, number>(),
        healthScoresBySlug: new Map<string, FoundationHealthScoreDistributionResponse>(),
      };
    });

    slugs.forEach((slug) => {
      const totalProjects = batch.totalProjectsBySlug.get(slug) ?? 0;
      const totalMembers = batch.totalMembersBySlug.get(slug) ?? 0;
      const totalValue = batch.totalValueBySlug.get(slug) ?? 0;
      const healthScores = batch.healthScoresBySlug.get(slug) ?? emptyHealthScores();

      perFoundation[slug] = { totalProjects, totalMembers, totalValue, healthScores };
      aggregated.totalProjects += totalProjects;
      aggregated.totalMembers += totalMembers;
      aggregated.totalValue += totalValue;
    });

    logger.debug(req, 'get_multi_foundation_summary', 'Completed multi-foundation summary', {
      total_slugs: slugs.length,
      successful: Object.keys(perFoundation).length,
      aggregated_projects: aggregated.totalProjects,
      aggregated_members: aggregated.totalMembers,
    });

    return { aggregated, perFoundation };
  }

  // ── Project Documents ──────────────────────────────────────────────────────

  public async getProjectDocuments(req: Request, projectId: string): Promise<ProjectDocument[]> {
    logger.debug(req, 'get_project_documents', 'Fetching project documents via indexer', {
      project_uid: projectId,
    });

    // Stage 1: Resolve committee UIDs and names for this project.
    // committee_link and committee_document are indexed by committee_uid only — no project_uid tag —
    // so we must fetch committee UIDs first, then query those types via filters_or.
    const committees = await fetchAllQueryResources<{ uid: string; name?: string }>(
      req,
      (pageToken) =>
        this.microserviceProxy.proxyRequest<QueryServiceResponse<{ uid: string; name?: string }>>(req, 'LFX_V2_SERVICE', '/query/resources', 'GET', {
          type: 'committee',
          tags: `project_uid:${projectId}`,
          ...(pageToken && { page_token: pageToken }),
        }),
      { failOnPartial: true }
    ).catch((err) => {
      logger.warning(req, 'get_project_documents', 'Failed to fetch committee UIDs, committee docs will be skipped', {
        project_uid: projectId,
        err,
      });
      return [] as { uid: string; name?: string }[];
    });

    const committeeUids = committees.map((c) => c.uid);
    const committeeNameByUid = new Map(committees.map((c) => [c.uid, c.name ?? '']));
    // Chunk into batches of QUERY_SERVICE_FILTERS_OR_BATCH_SIZE to stay within query-service URL limits.
    const committeeFiltersBatched: string[][] = [];
    for (let i = 0; i < committeeUids.length; i += QUERY_SERVICE_FILTERS_OR_BATCH_SIZE) {
      committeeFiltersBatched.push(committeeUids.slice(i, i + QUERY_SERVICE_FILTERS_OR_BATCH_SIZE).map((uid) => `committee_uid:${uid}`));
    }

    // Fetches a committee-indexed resource type across all filter batches and merges the results.
    const fetchCommitteeBatched = async <T>(type: string, label: string): Promise<T[]> => {
      if (committeeFiltersBatched.length === 0) return [];
      const batchResults = await Promise.all(
        committeeFiltersBatched.map((batch) =>
          fetchAllQueryResources<T>(req, (pageToken) =>
            this.microserviceProxy.proxyRequest<QueryServiceResponse<T>>(req, 'LFX_V2_SERVICE', '/query/resources', 'GET', {
              type,
              filters_or: batch,
              ...(pageToken && { page_token: pageToken }),
            })
          ).catch((err) => {
            logger.warning(req, 'get_project_documents', `Failed to fetch ${label} via query service, returning empty list for batch`, {
              project_uid: projectId,
              err,
            });
            return [] as T[];
          })
        )
      );
      return batchResults.flat();
    };

    // Stage 2: Fetch all resource types in parallel.
    const [
      folders,
      links,
      files,
      groupsioArtifacts,
      committeeLinks,
      committeeDocs,
      meetingAttachments,
      pastAttachments,
      pastRecordings,
      pastTranscripts,
      pastSummaries,
    ] = await Promise.all([
      fetchAllQueryResources<ProjectFolderQueryResult>(
        req,
        (pageToken) =>
          this.microserviceProxy.proxyRequest<QueryServiceResponse<ProjectFolderQueryResult>>(req, 'LFX_V2_SERVICE', '/query/resources', 'GET', {
            type: 'project_folder',
            tags: `project_uid:${projectId}`,
            ...(pageToken && { page_token: pageToken }),
          }),
        { failOnPartial: true }
      ).catch((err) => {
        logger.warning(req, 'get_project_documents', 'Failed to fetch project folders via query service, returning empty list', {
          project_uid: projectId,
          err,
        });
        return [] as ProjectFolderQueryResult[];
      }),
      fetchAllQueryResources<ProjectLinkQueryResult>(
        req,
        (pageToken) =>
          this.microserviceProxy.proxyRequest<QueryServiceResponse<ProjectLinkQueryResult>>(req, 'LFX_V2_SERVICE', '/query/resources', 'GET', {
            type: 'project_link',
            tags: `project_uid:${projectId}`,
            ...(pageToken && { page_token: pageToken }),
          }),
        { failOnPartial: true }
      ).catch((err) => {
        logger.warning(req, 'get_project_documents', 'Failed to fetch project links via query service, returning empty list', {
          project_uid: projectId,
          err,
        });
        return [] as ProjectLinkQueryResult[];
      }),
      fetchAllQueryResources<ProjectDocumentQueryResult>(
        req,
        (pageToken) =>
          this.microserviceProxy.proxyRequest<QueryServiceResponse<ProjectDocumentQueryResult>>(req, 'LFX_V2_SERVICE', '/query/resources', 'GET', {
            type: 'project_document',
            tags: `project_uid:${projectId}`,
            ...(pageToken && { page_token: pageToken }),
          }),
        { failOnPartial: true }
      ).catch((err) => {
        logger.warning(req, 'get_project_documents', 'Failed to fetch project files via query service, returning empty list', {
          project_uid: projectId,
          err,
        });
        return [] as ProjectDocumentQueryResult[];
      }),
      fetchAllQueryResources<GroupsIOArtifactQueryResult>(
        req,
        (pageToken) =>
          this.microserviceProxy.proxyRequest<QueryServiceResponse<GroupsIOArtifactQueryResult>>(req, 'LFX_V2_SERVICE', '/query/resources', 'GET', {
            type: 'groupsio_artifact',
            tags: `project_uid:${projectId}`,
            ...(pageToken && { page_token: pageToken }),
          }),
        { failOnPartial: true }
      ).catch((err) => {
        logger.warning(req, 'get_project_documents', 'Failed to fetch mailing list artifacts via query service, returning empty list', {
          project_uid: projectId,
          err,
        });
        return [] as GroupsIOArtifactQueryResult[];
      }),
      fetchCommitteeBatched<CommitteeLinkQueryResult>('committee_link', 'committee links'),
      fetchCommitteeBatched<CommitteeDocumentQueryResult>('committee_document', 'committee documents'),
      fetchAllQueryResources<MeetingAttachment>(
        req,
        (pageToken) =>
          this.microserviceProxy.proxyRequest<QueryServiceResponse<MeetingAttachment>>(req, 'LFX_V2_SERVICE', '/query/resources', 'GET', {
            type: 'v1_meeting_attachment',
            tags: `project_uid:${projectId}`,
            ...(pageToken && { page_token: pageToken }),
          }),
        { failOnPartial: true }
      ).catch((err) => {
        logger.warning(req, 'get_project_documents', 'Failed to fetch meeting attachments via query service, returning empty list', {
          project_uid: projectId,
          err,
        });
        return [] as MeetingAttachment[];
      }),
      fetchAllQueryResources<PastMeetingAttachment>(
        req,
        (pageToken) =>
          this.microserviceProxy.proxyRequest<QueryServiceResponse<PastMeetingAttachment>>(req, 'LFX_V2_SERVICE', '/query/resources', 'GET', {
            type: 'v1_past_meeting_attachment',
            tags: `project_uid:${projectId}`,
            ...(pageToken && { page_token: pageToken }),
          }),
        { failOnPartial: true }
      ).catch((err) => {
        logger.warning(req, 'get_project_documents', 'Failed to fetch past meeting attachments via query service, returning empty list', {
          project_uid: projectId,
          err,
        });
        return [] as PastMeetingAttachment[];
      }),
      fetchAllQueryResources<PastMeetingRecordingQueryResult>(
        req,
        (pageToken) =>
          this.microserviceProxy.proxyRequest<QueryServiceResponse<PastMeetingRecordingQueryResult>>(req, 'LFX_V2_SERVICE', '/query/resources', 'GET', {
            type: 'v1_past_meeting_recording',
            tags: `project_uid:${projectId}`,
            ...(pageToken && { page_token: pageToken }),
          }),
        { failOnPartial: true }
      ).catch((err) => {
        logger.warning(req, 'get_project_documents', 'Failed to fetch past meeting recordings via query service, returning empty list', {
          project_uid: projectId,
          err,
        });
        return [] as PastMeetingRecordingQueryResult[];
      }),
      fetchAllQueryResources<PastMeetingTranscriptQueryResult>(
        req,
        (pageToken) =>
          this.microserviceProxy.proxyRequest<QueryServiceResponse<PastMeetingTranscriptQueryResult>>(req, 'LFX_V2_SERVICE', '/query/resources', 'GET', {
            type: 'v1_past_meeting_transcript',
            tags: `project_uid:${projectId}`,
            ...(pageToken && { page_token: pageToken }),
          }),
        { failOnPartial: true }
      ).catch((err) => {
        logger.warning(req, 'get_project_documents', 'Failed to fetch past meeting transcripts via query service, returning empty list', {
          project_uid: projectId,
          err,
        });
        return [] as PastMeetingTranscriptQueryResult[];
      }),
      fetchAllQueryResources<PastMeetingSummaryQueryResult>(
        req,
        (pageToken) =>
          this.microserviceProxy.proxyRequest<QueryServiceResponse<PastMeetingSummaryQueryResult>>(req, 'LFX_V2_SERVICE', '/query/resources', 'GET', {
            type: 'v1_past_meeting_summary',
            tags: `project_uid:${projectId}`,
            ...(pageToken && { page_token: pageToken }),
          }),
        { failOnPartial: true }
      ).catch((err) => {
        logger.warning(req, 'get_project_documents', 'Failed to fetch past meeting summaries via query service, returning empty list', {
          project_uid: projectId,
          err,
        });
        return [] as PastMeetingSummaryQueryResult[];
      }),
    ]);

    const folderDocs: ProjectDocument[] = (folders || []).map((f) => ({ ...this.toFolderDocument(f), document_source: 'project' as const }));

    const linkDocs: ProjectDocument[] = (links || []).map((l) => ({ ...this.toLinkDocument(l), document_source: 'project' as const }));

    const fileDocs: ProjectDocument[] = (files || []).map((f) => ({ ...this.toFileDocument(f), document_source: 'project' as const }));

    // Resolve mailing list titles for groupsio artifacts. Query by project_uid, then
    // match on the numeric group_id field (groupsio_mailing_list_uid tags hold the
    // mailing list's uid, which is a UUID or, for lists synced from v1, the numeric group_id).
    const mailingListByGroupId = new Map<number, { title: string; uid: string }>();
    if (groupsioArtifacts && groupsioArtifacts.length > 0) {
      const mlResults = await fetchAllQueryResources<GroupsIOMailingList>(
        req,
        (pageToken) =>
          this.microserviceProxy.proxyRequest<QueryServiceResponse<GroupsIOMailingList>>(req, 'LFX_V2_SERVICE', '/query/resources', 'GET', {
            type: 'groupsio_mailing_list',
            tags: [`project_uid:${projectId}`],
            ...(pageToken && { page_token: pageToken }),
          }),
        { failOnPartial: true }
      ).catch((err) => {
        logger.warning(req, 'get_project_documents', 'Failed to resolve mailing list names, names will be omitted', {
          project_uid: projectId,
          error: err instanceof Error ? err.message : 'Unknown error',
        });
        return [] as GroupsIOMailingList[];
      });
      for (const ml of mlResults) {
        const mailingListName = getMailingListDisplayName(ml);
        if (ml.group_id != null && mailingListName) {
          mailingListByGroupId.set(ml.group_id, { title: mailingListName, uid: ml.uid });
        }
      }
    }

    // Soft-deleted artifacts stay indexed (so history is kept); the list just doesn't show them.
    const liveGroupsioArtifacts = (groupsioArtifacts || []).filter((a) => !isArtifactDeleted(a));
    const writableMailingListUids =
      liveGroupsioArtifacts.length > 0
        ? await getWritableMailingListUids(
            req,
            this.accessCheckService,
            [...mailingListByGroupId.values()].map((ml) => ml.uid)
          )
        : new Set<string>();

    const groupsioDocs: ProjectDocument[] = liveGroupsioArtifacts.map((a) => {
      const mailingList = a.group_id ? mailingListByGroupId.get(a.group_id) : undefined;
      const mailingListTitle = mailingList?.title;
      return {
        uid: `${MAILING_LIST_ARTIFACT_UID_PREFIX}${a.artifact_id}`,
        type: 'link' as const,
        name: getArtifactDisplayName(a, mailingListTitle || a.artifact_id),
        url: a.type === 'link' ? a.link_url : (a.download_url ?? a.link_url),
        mime_type: a.media_type,
        created_at: a.last_posted_at || a.created_at,
        updated_at: a.updated_at,
        project_uid: a.project_uid,
        document_source: 'mailing_list' as const,
        document_source_name: mailingListTitle ?? '',
        mailing_list_uid: mailingList?.uid,
        mailing_list_writable: mailingList ? writableMailingListUids.has(mailingList.uid) : false,
        document_kind: a.type === 'link' ? ('link' as const) : ('file' as const),
      };
    });

    const committeeLinkDocs: ProjectDocument[] = (committeeLinks || [])
      .filter((l) => !!l.url)
      .map((l) => ({
        uid: `committee_link:${l.uid}`,
        type: 'link' as const,
        name: l.name,
        url: l.url,
        created_at: l.created_at,
        document_source: 'committee' as const,
        document_source_name: l.committee_uid ? (committeeNameByUid.get(l.committee_uid) ?? '') : '',
        committee_uid: l.committee_uid,
      }));

    const committeeFileDocs: ProjectDocument[] = (committeeDocs || []).map((f) => ({
      uid: `committee_document:${f.uid}`,
      type: 'file' as const,
      name: f.name,
      description: f.description,
      file_size: f.file_size,
      mime_type: f.content_type,
      created_at: f.created_at,
      updated_at: f.updated_at,
      uploaded_by: resolveAuditUserDisplayName(f.created_by, f.uploaded_by_username),
      document_source: 'committee' as const,
      document_source_name: f.committee_uid ? (committeeNameByUid.get(f.committee_uid) ?? '') : '',
      committee_uid: f.committee_uid,
    }));

    const meetingAttachmentDocs: ProjectDocument[] = (meetingAttachments || []).map((a) => ({
      uid: `meeting_attachment:${a.uid}`,
      type: 'link' as const,
      name: a.name,
      url: a.link ?? a.file_url,
      mime_type: a.file_content_type,
      created_at: a.created_at,
      updated_at: a.updated_at,
      document_source: 'meeting' as const,
      document_kind: a.type === 'link' ? ('link' as const) : ('file' as const),
    }));

    const pastAttachmentDocs: ProjectDocument[] = (pastAttachments || []).map((a) => ({
      uid: `past_meeting_attachment:${a.uid}`,
      type: 'link' as const,
      name: a.name,
      url: a.link ?? a.file_url,
      mime_type: a.file_content_type,
      created_at: a.created_at,
      updated_at: a.updated_at,
      document_source: 'meeting' as const,
      document_kind: a.type === 'link' ? ('link' as const) : ('file' as const),
    }));

    const pastRecordingDocs: ProjectDocument[] = (pastRecordings || [])
      // An organizer's delete leaves a tombstone in the index; it is gone from Documents too.
      .filter((r) => !isPastMeetingArtifactDeleted(r))
      .map((r) => ({
        uid: `past_meeting_recording:${r.id}`,
        type: 'link' as const,
        name: r.title || 'Recording',
        url: r.sessions?.[0]?.share_url ?? r.recording_files?.[0]?.play_url,
        created_at: r.start_time || r.created_at,
        document_source: 'recording' as const,
        document_source_name: r.title || '',
        past_meeting_id: r.meeting_and_occurrence_id,
      }));

    const pastTranscriptDocs: ProjectDocument[] = (pastTranscripts || [])
      // An organizer's delete leaves a tombstone in the index; it is gone from Documents too.
      .filter((t) => !isPastMeetingArtifactDeleted(t))
      .map((t) => ({
        uid: `past_meeting_transcript:${t.id}`,
        type: 'link' as const,
        name: t.title || 'Transcript',
        url: t.sessions?.[0]?.share_url ?? t.recording_files?.[0]?.download_url,
        created_at: t.start_time || t.created_at,
        document_source: 'transcript' as const,
        document_source_name: t.title || '',
        past_meeting_id: t.meeting_and_occurrence_id,
      }));

    const pastSummaryDocs: ProjectDocument[] = (pastSummaries || [])
      // An organizer's delete leaves a tombstone in the index; it is gone from Documents too.
      .filter((s) => !isPastMeetingArtifactDeleted(s))
      .map((s) => ({
        uid: `past_meeting_summary:${s.id}`,
        type: 'link' as const,
        name: s.summary_title || s.zoom_meeting_topic || 'Meeting Summary',
        created_at: s.summary_start_time || s.created_at,
        document_source: 'summary' as const,
        document_source_name: s.zoom_meeting_topic || '',
        past_meeting_id: s.meeting_and_occurrence_id,
        summary_uid: s.id,
        // edited_content is an empty string (not absent) for a summary nobody edited, so `??` would never fall back to content.
        summary_content: s.edited_content || s.content,
      }));

    logger.debug(req, 'get_project_documents', 'Fetched all project document types', {
      project_uid: projectId,
      folders: folderDocs.length,
      links: linkDocs.length,
      files: fileDocs.length,
      groupsio_artifacts: groupsioDocs.length,
      committee_links: committeeLinkDocs.length,
      committee_files: committeeFileDocs.length,
      meeting_attachments: meetingAttachmentDocs.length,
      past_attachments: pastAttachmentDocs.length,
      past_recordings: pastRecordingDocs.length,
      past_transcripts: pastTranscriptDocs.length,
      past_summaries: pastSummaryDocs.length,
    });

    return [
      ...folderDocs,
      ...linkDocs,
      ...fileDocs,
      ...groupsioDocs,
      ...committeeLinkDocs,
      ...committeeFileDocs,
      ...meetingAttachmentDocs,
      ...pastAttachmentDocs,
      ...pastRecordingDocs,
      ...pastTranscriptDocs,
      ...pastSummaryDocs,
    ];
  }

  /**
   * Creates a new folder or link for a project.
   * Routes to the correct upstream endpoint based on type.
   */
  public async createProjectDocument(req: Request, projectId: string, data: CreateProjectDocumentRequest): Promise<ProjectDocument> {
    if (data.type !== 'folder' && data.type !== 'link') {
      throw ServiceValidationError.forField('type', `Unsupported document type: ${data.type}. Only 'link' and 'folder' are supported.`, {
        operation: 'create_project_document',
        service: 'project_service',
      });
    }

    if (data.type === 'folder') {
      // X-Sync=true blocks until the upstream indexer ACKs the publish, preventing stale list reads.
      const folder = await this.microserviceProxy.proxyRequest<ProjectFolder>(
        req,
        'LFX_V2_SERVICE',
        `/projects/${projectId}/folders`,
        'POST',
        undefined,
        {
          name: data.name,
        },
        { 'X-Sync': 'true' }
      );

      logger.debug(req, 'create_project_folder', 'Project folder created successfully', {
        project_uid: projectId,
        folder_uid: folder.uid,
      });

      // Poll the indexer until the new folder is visible — list reads use the indexer
      // because the upstream LIST endpoint is 403'd in prod.
      await pollEndpoint({
        req,
        operation: 'create_project_folder_index_poll',
        pollFn: async () => {
          const { resources } = await this.microserviceProxy.proxyRequest<QueryServiceResponse<{ uid: string }>>(
            req,
            'LFX_V2_SERVICE',
            '/query/resources',
            'GET',
            {
              type: 'project_folder',
              tags: `project_folder_uid:${folder.uid}`,
            }
          );
          return (resources?.length ?? 0) > 0;
        },
        maxRetries: 5,
        retryDelayMs: 400,
        metadata: { project_uid: projectId, folder_uid: folder.uid },
      });

      return this.toFolderDocument(folder);
    }

    // Link
    const link = await this.microserviceProxy.proxyRequest<ProjectLink>(
      req,
      'LFX_V2_SERVICE',
      `/projects/${projectId}/links`,
      'POST',
      undefined,
      {
        name: data.name,
        url: data.url,
        description: data.description,
        folder_uid: data.parent_uid,
      },
      { 'X-Sync': 'true' }
    );

    logger.debug(req, 'create_project_link', 'Project link created successfully', {
      project_uid: projectId,
      link_uid: link.uid,
    });

    await pollEndpoint({
      req,
      operation: 'create_project_link_index_poll',
      pollFn: async () => {
        const { resources } = await this.microserviceProxy.proxyRequest<QueryServiceResponse<{ uid: string }>>(
          req,
          'LFX_V2_SERVICE',
          '/query/resources',
          'GET',
          {
            type: 'project_link',
            tags: `project_link_uid:${link.uid}`,
          }
        );
        return (resources?.length ?? 0) > 0;
      },
      maxRetries: 5,
      retryDelayMs: 400,
      metadata: { project_uid: projectId, link_uid: link.uid },
    });

    return this.toLinkDocument(link);
  }

  /**
   * Uploads a file document to a project via multipart/form-data.
   */
  public async uploadProjectDocument(req: Request, projectId: string, fileBuffer: Buffer, uploadData: UploadProjectDocumentRequest): Promise<ProjectDocument> {
    logger.debug(req, 'upload_project_document', 'Uploading file to project service', {
      project_uid: projectId,
      file_name: uploadData.file_name,
      file_size: uploadData.file_size,
    });

    // file_size is intentionally omitted — upstream UploadProjectDocumentRequestBody declares
    // name, file_name, content_type, file, description, folder_uid. Goa drops unknown fields.
    const formData = new FormData();
    formData.append('file', fileBuffer, {
      filename: uploadData.file_name,
      contentType: uploadData.content_type,
    });
    formData.append('name', uploadData.name);
    formData.append('file_name', uploadData.file_name);
    formData.append('content_type', uploadData.content_type);
    if (uploadData.description) {
      formData.append('description', uploadData.description);
    }
    if (uploadData.folder_uid) {
      formData.append('folder_uid', uploadData.folder_uid);
    }

    // X-Sync=true blocks until the upstream indexer ACKs the publish, preventing stale list reads.
    const result = await this.microserviceProxy.proxyRequest<ProjectDocumentUpstreamResponse>(
      req,
      'LFX_V2_SERVICE',
      `/projects/${projectId}/documents`,
      'POST',
      undefined,
      formData,
      { 'X-Sync': 'true' }
    );

    logger.info(req, 'upload_project_document', 'Project document uploaded successfully', {
      project_uid: projectId,
      document_uid: result.uid,
      file_name: result.file_name,
      file_size: result.file_size,
    });

    // Poll until the query service sees the new doc — indexer is async to the upstream write.
    await pollEndpoint({
      req,
      operation: 'upload_project_document_index_poll',
      pollFn: async () => {
        const { resources } = await this.microserviceProxy.proxyRequest<QueryServiceResponse<{ uid: string }>>(
          req,
          'LFX_V2_SERVICE',
          '/query/resources',
          'GET',
          {
            type: 'project_document',
            tags: `project_document_uid:${result.uid}`,
          }
        );
        return (resources?.length ?? 0) > 0;
      },
      maxRetries: 5,
      retryDelayMs: 400,
      metadata: { project_uid: projectId, document_uid: result.uid },
    });

    return {
      uid: result.uid,
      type: 'file',
      name: result.name,
      description: result.description,
      file_size: result.file_size,
      mime_type: result.content_type,
      created_at: result.created_at,
      updated_at: result.updated_at,
      uploaded_by: resolveAuditUserDisplayName(result.created_by, result.uploaded_by_username),
      project_uid: result.project_uid,
    };
  }

  /**
   * Fetches indexed metadata for a single project document file. Used by the controller
   * to set Content-Type / Content-Disposition headers before streaming the binary back.
   * Scoped by both `project_document_uid` AND `project_uid` so a leaked or guessed
   * documentId can't surface metadata for a doc owned by another project.
   */
  public async getProjectDocumentMetadata(req: Request, projectId: string, documentId: string): Promise<{ contentType: string; fileName: string }> {
    logger.debug(req, 'get_project_document_metadata', 'Fetching document metadata from indexer', {
      project_uid: projectId,
      document_uid: documentId,
    });

    const metadata = await this.microserviceProxy
      .proxyRequest<QueryServiceResponse<ProjectDocumentQueryResult>>(req, 'LFX_V2_SERVICE', '/query/resources', 'GET', {
        type: 'project_document',
        tags_all: [`project_document_uid:${documentId}`, `project_uid:${projectId}`],
      })
      .then((resp) => resp.resources?.[0]?.data ?? null)
      .catch((err) => {
        logger.warning(req, 'get_project_document_metadata', 'Failed to fetch document metadata, using fallback values', {
          document_uid: documentId,
          err,
        });
        return null;
      });

    return {
      contentType: metadata?.content_type || 'application/octet-stream',
      fileName: metadata?.file_name || `${documentId}.bin`,
    };
  }

  /**
   * Opens a streaming HTTP request against the upstream document download endpoint
   * and returns the raw fetch Response. Caller pipes `response.body` directly to its
   * Express response — buffering would cause memory pressure under concurrent
   * downloads given the 100MB upload limit.
   */
  public async getProjectDocumentStream(req: Request, projectId: string, documentId: string): Promise<Response> {
    logger.debug(req, 'get_project_document_stream', 'Opening upstream stream for project document', {
      project_uid: projectId,
      document_uid: documentId,
    });

    return this.microserviceProxy.proxyStreamRequest(req, 'LFX_V2_SERVICE', `/projects/${projectId}/documents/${documentId}/download`, 'GET');
  }

  /**
   * Deletes a project folder, link or uploaded file using ETag for concurrency control.
   * A folder is only deleted when it is empty.
   * @param documentType 'folder', 'link' or 'file' — determines which upstream endpoint to call
   */
  public async deleteProjectDocument(req: Request, projectId: string, documentId: string, documentType: ProjectDocumentType): Promise<void> {
    // Defense-in-depth: controller validates this too, but an unknown type must never
    // silently fall through to another resource's path on a destructive route.
    if (!DOCUMENT_DELETE_TYPES.includes(documentType)) {
      throw ServiceValidationError.forField('type', `Unsupported document type: ${documentType}. Must be one of: ${DOCUMENT_DELETE_TYPES.join(', ')}.`, {
        operation: 'delete_project_document',
        service: 'project_service',
      });
    }

    if (documentType === 'folder') {
      await this.assertProjectFolderEmpty(req, projectId, documentId);
    }

    const resourcePath = `/projects/${projectId}/${DOCUMENT_UPSTREAM_PATH_SEGMENTS[documentType]}/${documentId}`;

    // Step 1: Fetch resource with ETag
    const { etag } = await this.etagService.fetchWithETag<ProjectDocument>(req, 'LFX_V2_SERVICE', resourcePath, 'delete_project_document');

    // Step 2: Delete resource with ETag
    await this.etagService.deleteWithETag(req, 'LFX_V2_SERVICE', resourcePath, etag, 'delete_project_document');

    logger.debug(req, 'delete_project_document', `Project ${documentType} deleted successfully`, {
      project_uid: projectId,
      document_uid: documentId,
      document_type: documentType,
    });
  }

  /**
   * Renames and/or moves a project folder, link or uploaded file. The upstream update replaces every editable field, so the
   * record is read first, with its ETag, and what is not changing is carried over; the ETag makes the write fail with a
   * conflict if the record changed in between. The project service ignores `X-Sync` (it is deprecated there), so the write
   * does not wait for the indexer that the Documents tab lists from: a list read straight after can still show the old name
   * or folder, and the caller should apply the returned document instead of refetching the list. A name another record
   * holds, or a folder that is not the project's, is refused upstream and passed on as it is.
   * @param documentType 'folder', 'link' or 'file' — determines which upstream endpoint to call
   */
  public async updateProjectDocument(
    req: Request,
    projectId: string,
    documentId: string,
    documentType: ProjectDocumentType,
    changes: UpdateDocumentRequest
  ): Promise<ProjectDocument> {
    // Defense-in-depth: the controller validates this too, but an unknown type must never fall through to another resource's path.
    if (!DOCUMENT_UPDATE_TYPES.includes(documentType)) {
      throw ServiceValidationError.forField('type', `Unsupported document type: ${documentType}. Must be one of: ${DOCUMENT_UPDATE_TYPES.join(', ')}.`, {
        operation: 'update_project_document',
        service: 'project_service',
      });
    }

    const resourcePath = `/projects/${projectId}/${DOCUMENT_UPSTREAM_PATH_SEGMENTS[documentType]}/${documentId}`;

    // Step 1: Fetch the record with its ETag
    const { data: current, etag } = await this.etagService.fetchWithETag<UpstreamDocumentRecord>(
      req,
      'LFX_V2_SERVICE',
      resourcePath,
      'update_project_document'
    );

    // Step 2: Replace it with the change applied, guarded by the ETag
    const updated = await this.etagService.updateWithETag<ProjectFolder | ProjectLink | ProjectDocumentUpstreamResponse>(
      req,
      'LFX_V2_SERVICE',
      resourcePath,
      etag,
      buildDocumentUpdateBody(documentType, current, changes),
      'update_project_document'
    );

    logger.debug(req, 'update_project_document', `Project ${documentType} updated successfully`, {
      project_uid: projectId,
      document_uid: documentId,
      document_type: documentType,
    });

    if (documentType === 'folder') {
      return this.toFolderDocument(updated as ProjectFolder);
    }
    if (documentType === 'link') {
      return this.toLinkDocument(updated as ProjectLink);
    }
    return this.toFileDocument(updated as ProjectDocumentUpstreamResponse);
  }

  /**
   * Get keyword performance data from Snowflake Platinum tables.
   * Queries PAID_ADS_KEYWORD_PERFORMANCE (daily grain, aggregated) and
   * PAID_ADS_KEYWORD_ATTRIBUTION (monthly grain, aggregated) for attributed revenue.
   */
  public async getKeywordPerformance(foundationSlug: string, period?: ResolvedPeriodRange): Promise<KeywordPerformanceResponse> {
    logger.debug(undefined, 'get_keyword_performance', 'Fetching keyword performance from Snowflake', {
      foundation_slug: foundationSlug,
      period: period?.label,
    });

    try {
      const { filterAnd: foundationFilter, params: foundationParams } = buildFoundationFilter(foundationSlug);
      const resolved = period ?? this.defaultPeriodRange();

      const perfQuery = `
      WITH top_keywords AS (
        SELECT KEYWORD_TEXT, KEYWORD_MATCH_TYPE, SUM(SPEND) AS KEYWORD_SPEND
        FROM ANALYTICS.PLATINUM_LFX_ONE.PAID_ADS_KEYWORD_PERFORMANCE
        WHERE RECORD_TYPE = 'keyword'
          AND DATE_DAY >= TO_DATE(?)
          AND DATE_DAY < TO_DATE(?)
          ${foundationFilter}
        GROUP BY KEYWORD_TEXT, KEYWORD_MATCH_TYPE
        ORDER BY KEYWORD_SPEND DESC
        LIMIT 500
      )
      SELECT
        p.KEYWORD_TEXT,
        p.KEYWORD_MATCH_TYPE,
        p.RECORD_TYPE,
        p.SEARCH_TERM,
        p.SEARCH_TERM_MATCH_TYPE,
        SUM(p.CLICKS) AS CLICKS,
        SUM(p.SPEND) AS SPEND,
        SUM(p.IMPRESSIONS) AS IMPRESSIONS,
        -- Traffic only. Conversions are NOT read from this table: KeywordPerformanceRow models it
        -- as traffic-only and the mapper derives authoritative conversions from
        -- PAID_ADS_KEYWORD_ATTRIBUTION. Selecting VIEW_THROUGH_CONVERSIONS here added a warehouse
        -- column dependency for a value nothing consumed.
        CASE WHEN SUM(p.IMPRESSIONS) > 0 THEN SUM(p.CLICKS) / SUM(p.IMPRESSIONS) * 100 ELSE 0 END AS CTR,
        CASE WHEN SUM(p.CLICKS) > 0 THEN SUM(p.SPEND) / SUM(p.CLICKS) ELSE 0 END AS CPC
      FROM ANALYTICS.PLATINUM_LFX_ONE.PAID_ADS_KEYWORD_PERFORMANCE p
      INNER JOIN top_keywords k
        ON p.KEYWORD_TEXT = k.KEYWORD_TEXT AND p.KEYWORD_MATCH_TYPE = k.KEYWORD_MATCH_TYPE
      WHERE p.DATE_DAY >= TO_DATE(?)
        AND p.DATE_DAY < TO_DATE(?)
        ${foundationFilter}
      GROUP BY p.KEYWORD_TEXT, p.KEYWORD_MATCH_TYPE, p.RECORD_TYPE, p.SEARCH_TERM, p.SEARCH_TERM_MATCH_TYPE
      -- k.KEYWORD_SPEND is not in the GROUP BY, so it must be aggregated to be a valid ORDER BY
      -- expression. It is constant within each keyword group (one CTE row per keyword), so MAX()
      -- preserves the intended "rank keywords by total spend" ordering.
      ORDER BY MAX(k.KEYWORD_SPEND) DESC, p.RECORD_TYPE
      `;

      const attrQuery = `
      SELECT
        KEYWORD_TEXT,
        KEYWORD_MATCH_TYPE,
        SUM(KEYWORD_CLICKS) AS KEYWORD_CLICKS,
        SUM(KEYWORD_SPEND) AS KEYWORD_SPEND,
        SUM(KEYWORD_IMPRESSIONS) AS KEYWORD_IMPRESSIONS,
        SUM(ATTRIBUTED_LT_REVENUE) AS ATTRIBUTED_LT_REVENUE,
        SUM(ATTRIBUTED_LT_CONVERSIONS) AS ATTRIBUTED_LT_CONVERSIONS,
        CASE WHEN SUM(KEYWORD_SPEND) > 0 THEN SUM(ATTRIBUTED_LT_REVENUE) / SUM(KEYWORD_SPEND) ELSE 0 END AS ATTRIBUTED_LT_ROAS
      FROM ANALYTICS.PLATINUM_LFX_ONE.PAID_ADS_KEYWORD_ATTRIBUTION
      WHERE STAT_MONTH >= TO_DATE(?)
        AND STAT_MONTH < TO_DATE(?)
        ${foundationFilter}
      GROUP BY KEYWORD_TEXT, KEYWORD_MATCH_TYPE
      ORDER BY KEYWORD_SPEND DESC
      LIMIT 500
      `;

      const [perfResult, attrResult] = await Promise.all([
        this.snowflakeService.execute<KeywordPerformanceRow>(perfQuery, [
          resolved.startDate,
          resolved.endDate,
          ...foundationParams,
          resolved.startDate,
          resolved.endDate,
          ...foundationParams,
        ]),
        this.snowflakeService.execute<KeywordAttributionRow>(attrQuery, [resolved.startDate, resolved.endDate, ...foundationParams]),
      ]);

      const attrMap = new Map<string, KeywordAttributionRow>();
      for (const row of attrResult.rows) {
        attrMap.set(`${row.KEYWORD_TEXT}|${row.KEYWORD_MATCH_TYPE}`, row);
      }

      const keywordMap = new Map<string, KeywordSummary>();
      const searchTermRows: KeywordPerformanceRow[] = [];
      let totalClicks = 0;
      let totalSpend = 0;
      let totalImpressions = 0;
      let totalConversions = 0;
      let totalAttributedRevenue = 0;

      for (const row of perfResult.rows) {
        if (row.RECORD_TYPE === 'search_term') {
          searchTermRows.push(row);
          continue;
        }

        const key = `${row.KEYWORD_TEXT}|${row.KEYWORD_MATCH_TYPE}`;
        const attr = attrMap.get(key);
        const attributedRevenue = attr?.ATTRIBUTED_LT_REVENUE ?? 0;
        const attributedConversions = attr?.ATTRIBUTED_LT_CONVERSIONS ?? 0;
        const roas = attr?.ATTRIBUTED_LT_ROAS ?? 0;
        const clicks = row.CLICKS ?? 0;

        const summary: KeywordSummary = {
          keyword: row.KEYWORD_TEXT,
          matchType: row.KEYWORD_MATCH_TYPE,
          clicks,
          spend: Math.round((row.SPEND ?? 0) * 100) / 100,
          impressions: row.IMPRESSIONS ?? 0,
          ctr: Math.round((row.CTR ?? 0) * 100) / 100,
          cpc: Math.round((row.CPC ?? 0) * 100) / 100,
          conversions: attributedConversions,
          conversionRate: clicks > 0 ? Math.round((attributedConversions / clicks) * 10000) / 100 : 0,
          attributedRevenue: Math.round(attributedRevenue * 100) / 100,
          roas: Math.round(roas * 100) / 100,
          searchTerms: [],
        };

        keywordMap.set(key, summary);
        totalClicks += summary.clicks;
        totalSpend += summary.spend;
        totalImpressions += summary.impressions;
        totalConversions += summary.conversions;
        totalAttributedRevenue += summary.attributedRevenue;
      }

      for (const row of searchTermRows) {
        const parentKey = `${row.KEYWORD_TEXT}|${row.KEYWORD_MATCH_TYPE}`;
        const parent = keywordMap.get(parentKey);
        if (parent && row.SEARCH_TERM) {
          parent.searchTerms.push({
            searchTerm: row.SEARCH_TERM,
            matchType: row.SEARCH_TERM_MATCH_TYPE ?? '',
            clicks: row.CLICKS ?? 0,
            spend: Math.round((row.SPEND ?? 0) * 100) / 100,
            impressions: row.IMPRESSIONS ?? 0,
            ctr: Math.round((row.CTR ?? 0) * 100) / 100,
            cpc: Math.round((row.CPC ?? 0) * 100) / 100,
            conversions: null,
          });
        }
      }

      const keywords = [...keywordMap.values()].sort((a, b) => b.spend - a.spend);

      logger.debug(undefined, 'get_keyword_performance', 'Keyword performance fetched', {
        foundation_slug: foundationSlug,
        keyword_count: keywords.length,
      });

      return {
        keywords,
        totals: {
          clicks: totalClicks,
          spend: Math.round(totalSpend * 100) / 100,
          impressions: totalImpressions,
          conversions: totalConversions,
          attributedRevenue: Math.round(totalAttributedRevenue * 100) / 100,
        },
      };
    } catch (error) {
      throw new MicroserviceError('Keyword attribution data is temporarily unavailable', 503, 'KEYWORD_ATTRIBUTION_UNAVAILABLE', {
        operation: 'get_keyword_performance',
        service: 'snowflake',
        originalError: error instanceof Error ? error : new Error(String(error)),
      });
    }
  }

  /**
   * Google Ads keyword traffic from earlier campaigns of one event series (#6559), for the brief's keyword prompt.
   * A campaign belongs to the series when its name contains the series ("KubeCon" matches "Events | KubeCon +
   * CloudNativeCon Europe 2027 | …" and the older "KubeCon NA 2024"), over the last
   * KEYWORD_HISTORY_LOOKBACK_YEARS years, within the brief's foundation.
   *
   * Always scoped to the literal `FOUNDATION_SLUG`, never through `buildFoundationFilter`: its umbrella case drops the
   * filter for `tlf`, which would let a campaign manager on `tlf` read every foundation's keyword history. A `tlf`
   * brief therefore sees only campaigns attributed to `tlf` itself.
   *
   * The narrow SUM combines the table's daily rows into one row per keyword text for a scope dbt does not model
   * (an event series across campaigns); no rate is derived here, and `rankKeywordHistory` merges case variants
   * and computes click-through rate. Rows are grouped on the helpers' own keyword key (case, spacing and edition
   * year ignored, {@link KEYWORD_HISTORY_EDITION_YEAR_PATTERN}) BEFORE the floors and caps, so "kubecon 2024" and
   * "kubecon 2025" count toward one keyword rather than each falling under a floor alone; each key is returned as
   * its most-shown daily variant. Only keys that can qualify for either list are kept (the helpers' own floors). Two bounded pools survive the row cap: the most-clicked keywords, which the
   * proven ranking orders by clicks, and the most-shown ones, which the low-performer ranking needs. One cap by
   * impressions alone could drop a keyword with many clicks on fewer impressions.
   *
   * Best effort: a missed deadline or any other error is logged and answers `[]`, so the brief generates its
   * keywords without history rather than failing. The deadline is `expectTimeout`, so a slow statement does not
   * count toward the shared circuit breaker.
   */
  public async getKeywordHistoryForSeries(req: Request, foundationSlug: string, series: string): Promise<KeywordHistoryRow[]> {
    try {
      const query = `
      WITH VARIANTS AS (
        SELECT
          LOWER(REGEXP_REPLACE(TRIM(KEYWORD_TEXT), '[[:space:]]+', ' ')) AS VARIANT,
          CLICKS,
          IMPRESSIONS,
          SPEND
        FROM ANALYTICS.PLATINUM_LFX_ONE.PAID_ADS_KEYWORD_PERFORMANCE
        WHERE RECORD_TYPE = 'keyword'
          AND CHANNEL = 'google_ads'
          AND DATE_DAY >= TO_DATE(?)
          AND CAMPAIGN_NAME ILIKE ? ESCAPE '!'
          AND FOUNDATION_SLUG = ?
      )
      SELECT
        MAX_BY(VARIANT, IMPRESSIONS) AS KEYWORD_TEXT,
        SUM(CLICKS) AS CLICKS,
        SUM(IMPRESSIONS) AS IMPRESSIONS,
        SUM(SPEND) AS SPEND
      FROM VARIANTS
      GROUP BY REGEXP_REPLACE(VARIANT, '${KEYWORD_HISTORY_EDITION_YEAR_PATTERN}', '{year}')
      HAVING SUM(IMPRESSIONS) >= ${KEYWORD_HISTORY_MIN_IMPRESSIONS}
        AND (SUM(CLICKS) >= ${KEYWORD_HISTORY_MIN_CLICKS} OR SUM(IMPRESSIONS) >= ${KEYWORD_HISTORY_LOW_PERFORMER_MIN_IMPRESSIONS})
      QUALIFY ROW_NUMBER() OVER (ORDER BY SUM(CLICKS) DESC, MAX_BY(VARIANT, IMPRESSIONS)) <= ${KEYWORD_HISTORY_MAX_ROWS}
        OR ROW_NUMBER() OVER (ORDER BY SUM(IMPRESSIONS) DESC, MAX_BY(VARIANT, IMPRESSIONS)) <= ${KEYWORD_HISTORY_MAX_ROWS}
      `;
      const result = await this.snowflakeService.execute<KeywordHistoryRow>(
        query,
        [keywordHistoryStartDate(new Date()), keywordHistoryCampaignNamePattern(series), foundationSlug],
        // Never run against live Snowflake before merge (see the PR): a wrong table or column name is answered as
        // "no history" without booking a failure on the pod-wide circuit breaker other features share.
        {
          timeout: KEYWORD_HISTORY_DEADLINE_MS,
          expectTimeout: true,
          expectMissingObject: 'PAID_ADS_KEYWORD_PERFORMANCE',
          expectInvalidIdentifier: ['KEYWORD_TEXT', 'CLICKS', 'IMPRESSIONS', 'SPEND', 'RECORD_TYPE', 'CHANNEL', 'DATE_DAY', 'CAMPAIGN_NAME', 'FOUNDATION_SLUG'],
        }
      );
      logger.debug(req, 'get_keyword_history_for_series', 'Keyword history fetched', {
        foundation_slug: foundationSlug,
        series,
        row_count: result.rows.length,
      });
      return result.rows;
    } catch (error) {
      logger.warning(req, 'get_keyword_history_for_series', 'Keyword history unavailable, generating keywords without it', {
        foundation_slug: foundationSlug,
        series,
        err: error,
      });
      return [];
    }
  }

  private isDirectoryUserNotFound(error: unknown): boolean {
    // Auth-service uses the same failure envelope for misses and provider errors, with no error code.
    // Match exact miss messages; other text may contain private provider details and must not be logged.
    return error === 'user not found' || error === 'not found' || error === 'user not found by criteria';
  }

  /**
   * Resolves the complete writer summary in a fixed order, stopping once both booleans are `true`:
   *
   * 1. **ROOT probe** — one strict `writer_guard` check on the tenant ROOT project. Global-team
   *    writers and ROOT-cascading writers hold `writer_guard` on every eligible foundation and
   *    project, so `true` answers both booleans. A failure, or an unresolvable ROOT uid, skips it,
   *    prevents caching the resulting answer and marks it `incomplete` unless both booleans end up `true`.
   * 2. **Direct grants** — the caller's direct-tuple rows, checked for `writer_guard` in sequential
   *    chunks of `ACCESS_CHECK_BATCH_SIZE` with early exit. Not capped: one check per direct row until
   *    both booleans are known, so this step is bounded only by the caller's own direct-grant count.
   *    `writer_guard` itself includes inheritance, so each check is complete for that project. A
   *    failure here rejects the lookup.
   * 3. **One-level expansion** — for the still-missing boolean only: up to
   *    `WRITER_SUMMARY_MAX_EXPANSION_PARENTS` writer-held direct rows, in order, one at a time. Each
   *    parent costs one page of children (permission-filtered by the query service, counted as
   *    `child_listings`) and one strict batch checking its children of the missing kind, drawn from a
   *    budget of `WRITER_SUMMARY_MAX_CHILD_CHECKS` shared across parents. The walk stops once the missing
   *    grant is found or the budget is spent. The check, not the parent grant, decides (`global_writer`
   *    does not cascade). A failed listing or check for one parent moves on to the next, but the answer
   *    is not cached and, if the boolean is still `false`, is marked `incomplete`.
   *
   * Accepted limit (#6419): inherited access is found only one level below a writer-held direct grant,
   * among the first `WRITER_SUMMARY_CHILD_PAGE_SIZE` children of the first
   * `WRITER_SUMMARY_MAX_EXPANSION_PARENTS` such grants. A grant reachable only deeper (for example
   * foundation → sub-foundation → project with no direct project child) or past those caps is not
   * found, and that answer is cached like any other.
   */
  private async resolveCompleteWriterSummary(req: Request, cache: 'miss' | 'uncached'): Promise<{ summary: WriterSummary; cacheable: boolean }> {
    const stats = { root_writer: false, direct_grant_count: 0, checks_issued: 0, child_listings: 0 };
    const summary: WriterSummary = { hasWriterFoundation: false, hasWriterProject: false };
    const isComplete = (): boolean => summary.hasWriterFoundation && summary.hasWriterProject;
    const record = (project: Project): void => {
      if (computeIsFoundation(project)) {
        summary.hasWriterFoundation = true;
      } else {
        summary.hasWriterProject = true;
      }
    };
    // A degraded step leaves any boolean that is still `false` unconfirmed: that answer is marked
    // `incomplete` so the client keeps its confirmed grants and still offers a retry, and is not cached.
    const finish = (degraded: boolean): { summary: WriterSummary; cacheable: boolean } => {
      const incomplete = degraded && !isComplete();
      logger.debug(req, 'get_complete_writer_summary', 'Resolved complete writer summary', {
        ...stats,
        cache,
        cacheable: !degraded,
        incomplete,
        has_writer_foundation: summary.hasWriterFoundation,
        has_writer_project: summary.hasWriterProject,
      });
      return { summary: incomplete ? { ...summary, incomplete: true } : summary, cacheable: !degraded };
    };

    // 1. ROOT probe.
    const rootUid = await resolveRootProjectUid(req, this.natsService);
    let rootProbeDegraded = !rootUid;
    if (rootUid) {
      stats.checks_issued += 1;
      try {
        stats.root_writer = await this.accessCheckService.checkSingleAccessStrict(req, { resource: 'project', id: rootUid, access: 'writer_guard' });
      } catch (error) {
        rootProbeDegraded = true;
        logger.warning(req, 'get_complete_writer_summary', 'Root-writer probe failed, continuing with direct grants', { err: error });
      }
      if (stats.root_writer) {
        summary.hasWriterFoundation = true;
        summary.hasWriterProject = true;
        return finish(false);
      }
    }

    // 2. Direct grants, checked chunk by chunk until both booleans are known.
    const rows = await this.getDirectGrantProjectRows(req, { failOnPartial: true });
    stats.direct_grant_count = rows.length;
    const writerRows: Project[] = [];
    for (let start = 0; start < rows.length && !isComplete(); start += ACCESS_CHECK_BATCH_SIZE) {
      const chunk = rows.slice(start, start + ACCESS_CHECK_BATCH_SIZE);
      stats.checks_issued += chunk.length;
      const access = await this.accessCheckService.checkAccessStrict(
        req,
        chunk.map((project) => ({ resource: 'project' as const, id: project.uid, access: 'writer_guard' as const }))
      );
      for (const project of chunk) {
        if (access.get(`${project.uid}#writer_guard`)) {
          writerRows.push(project);
          record(project);
        }
      }
    }

    if (isComplete() || writerRows.length === 0) {
      return finish(rootProbeDegraded);
    }

    // 3. One level of inherited grants, for the missing boolean only. Parents are read one at a time
    //    (each listing is itself permission-filtered by the query service), and the walk stops once
    //    the missing grant is found or the shared child-check budget is spent.
    const wantFoundation = !summary.hasWriterFoundation;
    const found = (): boolean => (wantFoundation ? summary.hasWriterFoundation : summary.hasWriterProject);
    // Direct rows were already checked, and `writer_guard` includes inheritance, so skip them.
    const seen = new Set(rows.map((row) => row.uid));
    let checkBudget = WRITER_SUMMARY_MAX_CHILD_CHECKS;
    let expansionDegraded = false;
    for (const parent of writerRows.slice(0, WRITER_SUMMARY_MAX_EXPANSION_PARENTS)) {
      if (found() || checkBudget === 0) break;
      stats.child_listings += 1;
      try {
        const page = await this.microserviceProxy.proxyRequest<QueryServiceResponse<Project>>(req, 'LFX_V2_SERVICE', '/query/resources', 'GET', {
          type: 'project',
          parent: `project:${parent.uid}`,
          page_size: WRITER_SUMMARY_CHILD_PAGE_SIZE,
        });

        const candidates: Project[] = [];
        for (const child of (page.resources ?? []).map((resource) => resource.data)) {
          if (candidates.length >= checkBudget) break;
          if (!child?.uid || child.slug === ROOT_PROJECT_SLUG || seen.has(child.uid)) continue;
          seen.add(child.uid);
          if (computeIsFoundation(child) === wantFoundation) {
            candidates.push(child);
          }
        }
        if (candidates.length === 0) continue;

        checkBudget -= candidates.length;
        stats.checks_issued += candidates.length;
        const access = await this.accessCheckService.checkAccessStrict(
          req,
          candidates.map((project) => ({ resource: 'project' as const, id: project.uid, access: 'writer_guard' as const }))
        );
        for (const project of candidates) {
          if (access.get(`${project.uid}#writer_guard`)) {
            record(project);
          }
        }
      } catch (error) {
        // One parent's failure doesn't stop the walk, but leaves the answer unconfirmed.
        expansionDegraded = true;
        logger.warning(req, 'get_complete_writer_summary', 'Inherited-writer expansion failed for one parent, continuing with the next', {
          err: error,
          parent_uid: parent.uid,
        });
      }
    }

    return finish(rootProbeDegraded || expansionDegraded);
  }

  /** Maps upstream failures on the formation-record read/write to the #5134 error table. */
  private mapFormationRecordError(error: unknown, req: Request, uid: string, operation: string): unknown {
    const statusCode = (error as { statusCode?: number } | null)?.statusCode;
    const options = { operation, service: 'project_service', path: req.path };

    if (statusCode === 404) {
      return new ResourceNotFoundError('Project', uid, options);
    }
    if (statusCode === 409 || statusCode === 412) {
      return new ConflictError('Project changed since it was read', FORMATION_RECORD_CONFLICT_CODE, {
        ...options,
        clientMessage: FORMATION_RECORD_ERROR_MESSAGES.conflict,
      });
    }
    if (statusCode === 400 && !(error instanceof ServiceValidationError)) {
      return new InvalidRequestError(FORMATION_RECORD_ERROR_MESSAGES.invalidValue, 'INVALID_FORMATION_RECORD', options);
    }
    return error;
  }

  /**
   * Re-codes a 404 raised by the staff update's own project-settings read/write as
   * PROJECT_SETTINGS_NOT_FOUND, leaving every other failure untouched. This is what lets the
   * client tell "the project is gone" from the directory lookup's generic NOT_FOUND — the two
   * are otherwise identical over the wire, and only the latter may offer manual entry.
   */
  private asProjectSettingsNotFound(error: unknown, uid: string): unknown {
    const statusCode = (error as { statusCode?: number } | null)?.statusCode;

    if (statusCode !== 404) {
      return error;
    }

    return new ResourceNotFoundError('Project settings', uid, {
      operation: 'update_project_staff_settings',
      service: 'project_service',
      code: PROJECT_SETTINGS_NOT_FOUND_CODE,
    });
  }

  /**
   * Acquires one of FOUNDATION_DESCENDANT_TRAVERSAL_SIBLING_CONCURRENCY traversal slots from a
   * `gate` shared across an entire `discoverSubFoundations` tree (not just one level), queueing
   * the caller if none are free. Bounding this at the gate level — rather than a fresh pool sized
   * per recursion level — keeps the *total* concurrent `/query/resources` calls in flight across
   * every depth capped at the intended value; a fresh per-level pool would let each recursive call
   * spin up its own concurrency budget, multiplying real fan-out past the cap under a wide+deep
   * tree (GH-1676 review).
   */
  private async acquireTraversalSlot(gate: { active: number; queue: (() => void)[] }): Promise<void> {
    if (gate.active < FOUNDATION_DESCENDANT_TRAVERSAL_SIBLING_CONCURRENCY) {
      gate.active += 1;
      return;
    }
    return new Promise((resolve) => gate.queue.push(resolve));
  }

  /**
   * Shared paginated fetch for all public projects, with ROOT filtered out.
   * Both `getProjects` (access-checked) and `getProjectSlugs` (slug-only) delegate here
   * so the query params, pagination loop, and ROOT filter stay in one place.
   * @param extraQuery Optional caller-supplied query overrides merged into params (e.g. from getProjects).
   * @param failOnPartial When true, a pagination failure throws instead of returning a truncated
   *   list. Pass true for slug-only callers where a partial slug set silently drops affiliations;
   *   leave false (default) for access-checked callers where a partial list degrades gracefully.
   */
  private async fetchAllProjectsFiltered(req: Request, extraQuery: Record<string, any> = {}, failOnPartial: boolean = false): Promise<Project[]> {
    const params = {
      ...extraQuery,
      type: 'project',
      // Overrides any caller-supplied page_size — the query service's 50-result default turns
      // a large org's project list into a long sequential page scan (GH-1735).
      page_size: QUERY_SERVICE_PAGE_SIZE,
    };

    const resources = await fetchAllQueryResources<Project>(
      req,
      (pageToken) =>
        this.microserviceProxy.proxyRequest<QueryServiceResponse<Project>>(req, 'LFX_V2_SERVICE', '/query/resources', 'GET', {
          ...params,
          ...(pageToken && { page_token: pageToken }),
        }),
      { failOnPartial }
    );

    // ROOT is an administrative pseudo-project used only for persona detection — never surface it in user lists.
    return resources.filter((p) => p.slug !== ROOT_PROJECT_SLUG);
  }

  /** Releases a traversal slot acquired via {@link acquireTraversalSlot}, waking the next queued caller if any. */
  private releaseTraversalSlot(gate: { active: number; queue: (() => void)[] }): void {
    const next = gate.queue.shift();
    if (next) {
      next();
      return;
    }
    gate.active = Math.max(0, gate.active - 1);
  }

  /**
   * Recursively discovers every foundation-type descendant beneath a foundation (or sub-foundation)
   * UID — both visible (public + Active) and hidden/pre-launch — depth-capped by
   * FOUNDATION_DESCENDANT_TRAVERSAL_MAX_DEPTH and, since the depth cap alone doesn't bound
   * worst-case fan-out under a true umbrella foundation (e.g. selecting The Linux Foundation
   * itself, whose direct children are dozens of foundations), also capped in total by
   * FOUNDATION_DESCENDANT_TRAVERSAL_MAX_NODES via the shared `budget` counter — decremented for
   * every traversed node regardless of visibility, since an unbounded hidden layer would otherwise
   * still enqueue a full paginated query per node (GH-1676 review, second pass).
   *
   * Every discovered node is returned, not just visible ones: a hidden/pre-launch intermediary can
   * still have public + Active leaf projects directly beneath it, and those would be lost entirely
   * if the caller only fetched Snowflake detail for visible slugs. `groupSlug`/`groupName` tell the
   * caller which rendered section a node's own detail fetch should be merged into — a node's own
   * slug/name when it's visible (it gets its own section), or its nearest visible ancestor's
   * slug/name when it's hidden (its projects fold into that ancestor's section instead of getting
   * a section of their own) (GH-1676 review, second pass).
   */
  private async discoverSubFoundations(
    req: Request,
    parentUid: string,
    nearestVisibleSlug: string,
    nearestVisibleName: string,
    depth: number = 0,
    budget: { remaining: number; incomplete: boolean } = { remaining: FOUNDATION_DESCENDANT_TRAVERSAL_MAX_NODES, incomplete: false },
    gate: { active: number; queue: (() => void)[] } = { active: 0, queue: [] }
  ): Promise<{ uid: string; slug: string; name: string; visible: boolean; groupSlug: string; groupName: string }[]> {
    if (depth >= FOUNDATION_DESCENDANT_TRAVERSAL_MAX_DEPTH) {
      budget.incomplete = true;
      logger.warning(req, 'discover_sub_foundations', 'Hit max traversal depth, stopping this branch', {
        parent_uid: parentUid,
        depth,
      });
      return [];
    }

    await this.acquireTraversalSlot(gate);
    let children: Project[];
    try {
      children = await fetchAllQueryResources<Project>(
        req,
        (pageToken) =>
          this.microserviceProxy.proxyRequest<QueryServiceResponse<Project>>(req, 'LFX_V2_SERVICE', '/query/resources', 'GET', {
            type: 'project',
            parent: `project:${parentUid}`,
            ...(pageToken && { page_token: pageToken }),
          }),
        // A later-page failure must not silently keep only the earlier pages: that can drop a
        // nested sub-foundation that happened to land on a later page with no signal beyond a
        // warning (Cursor). failOnPartial makes a partial fetch throw instead, which the outer
        // .catch() below turns into a clean "stop this branch" rather than a silent undercount.
        { failOnPartial: true }
      ).catch((error) => {
        budget.incomplete = true;
        logger.warning(req, 'discover_sub_foundations', 'Failed to resolve children, stopping traversal at this branch', {
          parent_uid: parentUid,
          depth,
          err: error,
        });
        return [] as Project[];
      });
    } finally {
      this.releaseTraversalSlot(gate);
    }

    const traversalCandidates = children.filter((child) => child.slug !== ROOT_PROJECT_SLUG && computeIsFoundation(child));

    // Promise.all over a per-child map (rather than a shared-cursor worker pool) both fans siblings
    // out concurrently — real concurrency is bounded tree-wide by `gate`, not by how many siblings
    // exist at this level — and preserves discovery order in the returned array regardless of which
    // child's branch resolves first (Cursor Bugbot review: worker-pool completion order was
    // previously non-deterministic).
    const results = await Promise.all(
      traversalCandidates.map(async (child) => {
        if (budget.remaining <= 0) {
          budget.incomplete = true;
          logger.warning(req, 'discover_sub_foundations', 'Hit max discovered sub-foundation count, stopping traversal', {
            parent_uid: parentUid,
            depth,
            max_nodes: FOUNDATION_DESCENDANT_TRAVERSAL_MAX_NODES,
          });
          return [];
        }
        // Every traversed node counts against the budget, visible or not — an unbounded hidden
        // layer would otherwise keep recursing (and issuing paginated /query/resources calls) well
        // past the documented node cap (GH-1676 review, second pass).
        budget.remaining -= 1;
        const isVisible = child.public && child.stage === ProjectStage.Active;
        const groupSlug = isVisible ? child.slug : nearestVisibleSlug;
        const groupName = isVisible ? child.name : nearestVisibleName;
        const nested = await this.discoverSubFoundations(req, child.uid, groupSlug, groupName, depth + 1, budget, gate);
        return [{ uid: child.uid, slug: child.slug, name: child.name, visible: isVisible, groupSlug, groupName }, ...nested];
      })
    );
    return results.flat();
  }

  /**
   * Fetches one bounded UID batch and preserves the existing fail-soft behavior, unless `strict`.
   * Only fully successful paginated responses are checked for omitted UIDs.
   */
  private async fetchProjectBatchByIds(
    req: Request,
    batch: string[],
    options?: ApiRequestOptions,
    strict: boolean = false,
    onBatchFailure?: () => void
  ): Promise<Project[]> {
    try {
      const projects = await fetchAllQueryResources<Project>(
        req,
        (pageToken) =>
          this.microserviceProxy.proxyRequest<QueryServiceResponse<Project>>(
            req,
            'LFX_V2_SERVICE',
            '/query/resources',
            'GET',
            {
              type: 'project',
              filters_or: batch.map((uid) => `uid:${uid}`),
              // One call per batch. Without a page_size, the query service's default of 50
              // (docs/architecture/backend/pagination.md) splits a 100-uid batch into two sequential
              // calls; and page_size must exceed the batch, because query-service emits a page_token
              // whenever hits == page_size, which would cost a second, empty call on a full batch.
              page_size: String(batch.length + 1),
              ...(pageToken && { page_token: pageToken }),
            },
            undefined,
            undefined,
            options
          ),
        { failOnPartial: true }
      );
      this.warnOnMissingProjectUids(req, batch, projects);
      return projects;
    } catch (error) {
      logger.warning(
        req,
        'get_projects_by_ids',
        strict ? 'Batched project fetch failed for batch, rethrowing' : 'Batched project fetch failed for batch, skipping',
        {
          batch_size: batch.length,
          error: error instanceof Error ? error.message : String(error),
        }
      );
      if (strict) throw error;
      onBatchFailure?.();
      return [];
    }
  }

  /**
   * Emits one bounded warning containing only requested UIDs absent from a successful batch response.
   */
  private warnOnMissingProjectUids(req: Request, requestedUids: string[], projects: Project[]): void {
    const returnedUids = new Set(projects.map((project) => project?.uid).filter((uid): uid is string => !!uid));
    const missingUids = requestedUids.filter((uid) => !returnedUids.has(uid));
    if (missingUids.length === 0) return;

    logger.warning(req, 'get_projects_by_ids', 'Project batch response omitted requested UIDs', {
      missing_uids: missingUids,
    });
  }

  /**
   * Enrich an event with paid-ad + email campaign detail. Neither PAID_SOCIAL_REACH_BY_PROJECT_CHANNEL_MONTH
   * nor EMAIL_CAMPAIGN_PERFORMANCE carries an EVENT_ID, so both are matched to the event by name
   * (fuzzy substring on CAMPAIGN_NAME / MARKETING_EMAIL_NAME). Each side degrades to an empty array on
   * failure or no match, so the drawer's attribution tree still renders without the drill-down.
   */
  private async getEventCampaignDetail(
    eventName: string,
    foundationSlug: string,
    eventStartDate: string | null
  ): Promise<{ paidCampaigns: EventPaidCampaign[]; emailCampaigns: EventEmailCampaign[] }> {
    interface PaidRow {
      CAMPAIGN_NAME: string | null;
      CHANNEL: string | null;
      SPEND: number | null;
      CONV: number | null;
      CLICKS: number | null;
      IMPR: number | null;
    }
    interface EmailRow {
      NAME: string | null;
      SENDS: number | null;
      OPENS: number | null;
      CLICKS: number | null;
      OPEN_RATE: number | null;
      CTR: number | null;
    }

    // Match on the event name, but also on a year-stripped variant: email subject lines often omit the
    // trailing year (e.g. "MCP Dev Summit Seoul") while the event name carries it ("… Seoul 2026").
    // Escape LIKE wildcards first — an unescaped '%' or '_' in an event name would silently widen the
    // match and pull in unrelated campaigns.
    const escapeLike = (value: string): string => value.replace(/([\\%_])/g, '\\$1');
    const raw = eventName.toLowerCase().trim();
    const rawNoYear = raw.replace(/\b20\d{2}\b/g, '').trim();
    const lower = escapeLike(raw);
    const lowerNoYear = escapeLike(rawNoYear);

    // A blank, year-only, or very short event name would match far too broadly ('%%' matches EVERY
    // campaign in the table), attributing unrelated paid spend and email sends to this one event.
    // Require a few characters of real signal beyond the year before matching at all.
    const MIN_MATCH_LENGTH = 4;
    if (rawNoYear.length < MIN_MATCH_LENGTH) {
      logger.warning(undefined, 'get_event_campaign_detail', 'Event name too short to match campaigns, skipping enrichment', {
        event_name: eventName,
      });
      return { paidCampaigns: [], emailCampaigns: [] };
    }

    // Name matching alone is not a scope: an event name substring can appear in another
    // foundation's campaigns, and this feeds an ED-only response. Both tables carry
    // FOUNDATION_SLUG and are filtered on it everywhere else, so do the same here.
    const campaignScope = buildFoundationFilter(foundationSlug);

    // Name matching alone cannot separate editions: the year-stripped pattern exists to catch
    // campaigns that omit the year, but it equally matches the 2025 edition of a 2026 event, so
    // last year's spend would be attributed to this year's event.
    //
    // The window is nine months back, not twelve: most of these events run annually, and a full
    // twelve-month lookback reaches the previous edition's own campaign month — the exact overlap
    // this filter exists to prevent. Nine months still covers a normal run-up.
    //
    // Bounds are truncated to month starts because CAMPAIGN_MONTH is month-grained (the other
    // reads of this table bound it with month-aligned period ranges). Day-level arithmetic off a
    // mid-month event date would clip the first lookback month and include the trailing month only
    // when the day-of-month happened to line up.
    //
    // Omitted (unbounded) when the event carries no start date, which is rare and where a wide
    // match is still better than an empty breakdown.
    const editionFilter = eventStartDate
      ? "AND {col} >= DATE_TRUNC('MONTH', DATEADD('MONTH', -9, TO_DATE(?))) AND {col} < DATE_TRUNC('MONTH', DATEADD('MONTH', 2, TO_DATE(?)))"
      : '';
    const paidEdition = editionFilter.replaceAll('{col}', 'CAMPAIGN_MONTH');
    const emailEdition = editionFilter.replaceAll('{col}', 'PUBLISHED_DATE');
    const editionParams = eventStartDate ? [eventStartDate, eventStartDate] : [];

    const match = `%${lower}%`;
    const matchNoYear = `%${lowerNoYear}%`;

    // Paid: one row per campaign for this event. Grouped by campaign AND channel so a campaign
    // running on two platforms reads as two rows rather than one blended row with an arbitrary
    // platform label — the platform is what determines the icon and the efficiency comparison.
    // Same conversion-column rollout as the social-reach breakdowns on this table: try
    // LAST_TOUCH_CONVERSIONS, fall back to legacy CONV. Without the fallback this query dies
    // outright on any warehouse still on the old schema.
    const paidQuery = (conversionColumn: 'LAST_TOUCH_CONVERSIONS' | 'CONV') => `
      SELECT
        CAMPAIGN_NAME,
        CHANNEL,
        SUM(IFNULL(SPEND, 0)) AS SPEND,
        SUM(IFNULL(${conversionColumn}, 0)) AS CONV,
        SUM(IFNULL(CLICKS, 0)) AS CLICKS,
        SUM(IFNULL(IMPRESSIONS, 0)) AS IMPR
      FROM ANALYTICS.PLATINUM_LFX_ONE.PAID_SOCIAL_REACH_BY_PROJECT_CHANNEL_MONTH
      WHERE (LOWER(CAMPAIGN_NAME) LIKE ? ESCAPE '\\\\' OR LOWER(CAMPAIGN_NAME) LIKE ? ESCAPE '\\\\')
        ${campaignScope.filterAnd}
        ${paidEdition}
      GROUP BY CAMPAIGN_NAME, CHANNEL
      ORDER BY SPEND DESC
      -- Capped: the drawer is a top-spenders view, not a ledger. The client labels its summary
      -- "top N by spend" rather than "every campaign" so the pill never claims a total it does
      -- not cover. Raising this cap widens the summary with it.
      LIMIT ${PAID_CAMPAIGN_LIMIT}
    `;

    // Email: one row per email campaign matched to the event by name.
    const emailQuery = `
      SELECT
        MARKETING_EMAIL_NAME AS NAME,
        SUM(IFNULL(SENDS, 0)) AS SENDS,
        SUM(IFNULL(OPENS, 0)) AS OPENS,
        SUM(IFNULL(CLICKS, 0)) AS CLICKS,
        -- Recomputed from the summed totals, not AVG of the per-row rates. This table is
        -- month-grained, so a campaign spanning months collapses several rows here and an
        -- AVG would weight a 100-send month the same as a 100k-send one.
        ROUND(SUM(IFNULL(OPENS, 0)) * 100.0 / NULLIF(SUM(IFNULL(SENDS, 0)), 0), 1) AS OPEN_RATE,
        ROUND(SUM(IFNULL(CLICKS, 0)) * 100.0 / NULLIF(SUM(IFNULL(SENDS, 0)), 0), 1) AS CTR
      FROM ANALYTICS.PLATINUM_LFX_ONE.EMAIL_CAMPAIGN_PERFORMANCE
      WHERE LOWER(MARKETING_EMAIL_NAME) LIKE ? ESCAPE '\\\\'
        ${campaignScope.filterAnd}
        ${emailEdition}
      GROUP BY MARKETING_EMAIL_NAME
      ORDER BY SENDS DESC
      -- Same contract as the paid cap above: a top-sends view, labelled as such client-side.
      LIMIT ${EMAIL_CAMPAIGN_LIMIT}
    `;

    // Map raw channel keys (google_ads, linkedin_ads, …) to display labels.
    const platformLabel = (channel: string | null): string => {
      const c = (channel ?? '').toLowerCase();
      if (c.includes('google')) return 'Google Ads';
      if (c.includes('linkedin')) return 'LinkedIn';
      if (c.includes('reddit')) return 'Reddit';
      if (c.includes('meta') || c.includes('facebook')) return 'Meta';
      if (c.includes('twitter') || c === 'x_ads') return 'X / Twitter';
      return channel ?? 'Unknown';
    };

    // Each side degrades to empty on its own before this point — paid via
    // executeWithLegacyConversionFallback, email via the .catch below — so neither can reject and
    // take the other's successful rows down with it. Promise.all is safe here only because of
    // that; adding a third source without its own degrade path would reintroduce all-or-nothing.
    const [paidResult, emailResult] = await Promise.all([
      this.executeWithLegacyConversionFallback<PaidRow>({
        primaryQuery: paidQuery('LAST_TOUCH_CONVERSIONS'),
        legacyQuery: paidQuery('CONV'),
        params: [match, matchNoYear, ...campaignScope.params, ...editionParams],
        operation: 'get_event_campaign_detail',
        foundationSlug,
        retryMessage: 'Paid campaign enrichment retrying with legacy CONV column',
        degradeMessage: 'Paid campaign enrichment failed, degrading to empty',
      }),
      this.snowflakeService.execute<EmailRow>(emailQuery, [matchNoYear, ...campaignScope.params, ...editionParams]).catch((error) => {
        logger.warning(undefined, 'get_event_campaign_detail', 'Email campaign enrichment failed, degrading to empty', {
          event_name: eventName,
          err: error,
        });
        return { rows: [] as EmailRow[] };
      }),
    ]);

    const paidCampaigns: EventPaidCampaign[] = paidResult.rows
      .filter((p) => (p.SPEND ?? 0) > 0)
      .map((p) => ({
        name: p.CAMPAIGN_NAME ?? 'Untitled campaign',
        platform: platformLabel(p.CHANNEL),
        // Cents preserved, matching the paid-social mappings above. Rounding to whole dollars here
        // lost real precision before the client derived totals, shares and blended CPA from these
        // rows — and a $0.40 campaign passed the positive-spend filter only to render as $0. The
        // metric pipes handle presentation rounding, so the wire values stay as measured.
        spend: Math.round((p.SPEND ?? 0) * 100) / 100,
        conversions: p.CONV ?? 0,
        clicks: p.CLICKS ?? 0,
        impressions: p.IMPR ?? 0,
        cpa: (p.CONV ?? 0) > 0 ? Math.round(((p.SPEND ?? 0) / (p.CONV ?? 1)) * 100) / 100 : null,
      }));

    const emailCampaigns: EventEmailCampaign[] = emailResult.rows.map((e) => ({
      name: e.NAME ?? 'Untitled email',
      sends: e.SENDS ?? 0,
      opens: e.OPENS ?? 0,
      clicks: e.CLICKS ?? 0,
      openRate: Math.round((e.OPEN_RATE ?? 0) * 10) / 10,
      ctr: Math.round((e.CTR ?? 0) * 100) / 100,
    }));

    return { paidCampaigns, emailCampaigns };
  }

  // Runs one IN-clause Snowflake query per source table instead of 4 queries per slug, so a 25-foundation summary fires 4 queries rather than 100.
  private async getMultiFoundationSummaryBatch(
    req: Request,
    slugs: string[]
  ): Promise<{
    totalProjectsBySlug: Map<string, number>;
    totalMembersBySlug: Map<string, number>;
    totalValueBySlug: Map<string, number>;
    healthScoresBySlug: Map<string, FoundationHealthScoreDistributionResponse>;
  }> {
    // Filter ROOT defensively — it's an administrative pseudo-project and should never surface
    // in a multi-foundation analytics view even if a caller passes it through.
    const filteredSlugs = slugs.filter((s) => s !== ROOT_PROJECT_SLUG);
    if (filteredSlugs.length === 0) {
      return {
        totalProjectsBySlug: new Map(),
        totalMembersBySlug: new Map(),
        totalValueBySlug: new Map(),
        healthScoresBySlug: new Map(),
      };
    }
    const placeholders = filteredSlugs.map(() => '?').join(', ');

    const totalProjectsQuery = `
      SELECT FOUNDATION_SLUG, PROJECT_COUNT
      FROM ANALYTICS.PLATINUM_LFX_ONE.FOUNDATION_TOTAL_PROJECTS_MONTHLY
      WHERE FOUNDATION_SLUG IN (${placeholders})
      QUALIFY ROW_NUMBER() OVER (PARTITION BY FOUNDATION_SLUG ORDER BY MONTH_START DESC) = 1
    `;

    const totalMembersQuery = `
      SELECT
        FOUNDATION_SLUG,
        MONTHLY_TOTAL_MEMBERS AS TOTAL_MEMBERS
      FROM ANALYTICS.PLATINUM_LFX_ONE.FOUNDATION_TOTAL_MEMBERS_MONTHLY
      WHERE FOUNDATION_SLUG IN (${placeholders})
        AND MONTH_START_DATE >= DATEADD('month', -11, DATE_TRUNC('month', CURRENT_DATE()))
        AND MONTH_START_DATE <= DATE_TRUNC('month', CURRENT_DATE())
      QUALIFY ROW_NUMBER() OVER (PARTITION BY FOUNDATION_SLUG ORDER BY MONTH_START_DATE DESC) = 1
    `;

    const valueConcentrationQuery = `
      SELECT FOUNDATION_SLUG, TOTAL_VALUE
      FROM ANALYTICS.PLATINUM_LFX_ONE.FOUNDATION_VALUE_CONCENTRATION
      WHERE FOUNDATION_SLUG IN (${placeholders})
      QUALIFY ROW_NUMBER() OVER (PARTITION BY FOUNDATION_SLUG ORDER BY LAST_METRIC_DATE DESC) = 1
    `;

    // Same source as getFoundationHealthScoreDistribution — see the note there on why this does not
    // read FOUNDATION_HEALTH_SCORE_DISTRIBUTION.
    const healthScoreQuery = `
      SELECT FOUNDATION_SLUG, HEALTH_SCORE_CATEGORY_V2, COUNT(*) AS PROJECT_COUNT
      FROM ANALYTICS.PLATINUM_LFX_ONE.FOUNDATION_TOTAL_PROJECTS_DETAIL
      WHERE FOUNDATION_SLUG IN (${placeholders})
      GROUP BY FOUNDATION_SLUG, HEALTH_SCORE_CATEGORY_V2
    `;

    interface TotalProjectsRow {
      FOUNDATION_SLUG: string;
      PROJECT_COUNT: number;
    }
    interface TotalMembersRow {
      FOUNDATION_SLUG: string;
      TOTAL_MEMBERS: number;
    }
    interface ValueConcentrationRow {
      FOUNDATION_SLUG: string;
      TOTAL_VALUE: number;
    }
    const [totalProjectsResult, totalMembersResult, valueConcentrationResult, healthScoreResult] = await Promise.all([
      this.snowflakeService.execute<TotalProjectsRow>(totalProjectsQuery, filteredSlugs),
      this.snowflakeService.execute<TotalMembersRow>(totalMembersQuery, filteredSlugs).catch((error) => {
        // Pre-dbt-deploy the monthly table is absent; degrade this one query to
        // empty rows so projects, value, and health scores still resolve.
        if (!SnowflakeService.isMissingObjectError(error)) throw error;
        logger.warning(req, 'get_multi_foundation_summary_batch', 'Total members monthly table not deployed yet; returning empty', {
          slug_count: filteredSlugs.length,
        });
        return { rows: [], metadata: [] } as SnowflakeQueryResult<TotalMembersRow>;
      }),
      this.snowflakeService.execute<ValueConcentrationRow>(valueConcentrationQuery, filteredSlugs),
      this.snowflakeService.execute<FoundationHealthScoreDistributionRow>(healthScoreQuery, filteredSlugs),
    ]);

    logger.debug(req, 'get_multi_foundation_summary_batch', 'Batched Snowflake queries resolved', {
      total_projects_rows: totalProjectsResult.rows.length,
      total_members_rows: totalMembersResult.rows.length,
      value_concentration_rows: valueConcentrationResult.rows.length,
      health_score_rows: healthScoreResult.rows.length,
    });

    const totalProjectsBySlug = new Map<string, number>();
    totalProjectsResult.rows.forEach((row) => totalProjectsBySlug.set(row.FOUNDATION_SLUG, row.PROJECT_COUNT));

    const totalMembersBySlug = new Map<string, number>();
    totalMembersResult.rows.forEach((row) => totalMembersBySlug.set(row.FOUNDATION_SLUG, row.TOTAL_MEMBERS));

    const totalValueBySlug = new Map<string, number>();
    valueConcentrationResult.rows.forEach((row) => totalValueBySlug.set(row.FOUNDATION_SLUG, row.TOTAL_VALUE / 1_000_000));

    const healthScoresBySlug = new Map<string, FoundationHealthScoreDistributionResponse>();
    healthScoreResult.rows.forEach((row) => {
      const existing = healthScoresBySlug.get(row.FOUNDATION_SLUG) ?? {
        excellent: 0,
        healthy: 0,
        fair: 0,
        concerning: 0,
        critical: 0,
        unscored: 0,
      };
      ProjectService.addToHealthScoreBand(existing, row);
      healthScoresBySlug.set(row.FOUNDATION_SLUG, existing);
    });

    return { totalProjectsBySlug, totalMembersBySlug, totalValueBySlug, healthScoresBySlug };
  }

  /**
   * Optional social-reach breakdowns try LAST_TOUCH_CONVERSIONS first, then retry with legacy
   * CONV during schema rollout. Both attempts degrade to empty rows so headline KPIs that already
   * succeeded are preserved when either query fails.
   */
  private async executeWithLegacyConversionFallback<T>(args: {
    primaryQuery: string;
    legacyQuery: string;
    params: (string | number)[];
    operation: string;
    foundationSlug: string;
    retryMessage: string;
    degradeMessage: string;
  }): Promise<{ rows: T[] }> {
    try {
      const result = await this.snowflakeService.execute<T>(args.primaryQuery, args.params, {
        expectInvalidIdentifier: 'LAST_TOUCH_CONVERSIONS',
      });
      return { rows: result.rows };
    } catch (error) {
      if (isInvalidIdentifierError(error, 'LAST_TOUCH_CONVERSIONS')) {
        logger.warning(undefined, args.operation, args.retryMessage, {
          foundation_slug: args.foundationSlug,
          err: error,
        });
        try {
          const legacyResult = await this.snowflakeService.execute<T>(args.legacyQuery, args.params);
          return { rows: legacyResult.rows };
        } catch (legacyError) {
          logger.warning(undefined, args.operation, args.degradeMessage, {
            foundation_slug: args.foundationSlug,
            err: legacyError,
          });
          return { rows: [] };
        }
      }

      logger.warning(undefined, args.operation, args.degradeMessage, {
        foundation_slug: args.foundationSlug,
        err: error,
      });
      return { rows: [] };
    }
  }

  private trendStartDate(resolved: ResolvedPeriodRange): string {
    if (resolved.type !== 'month') return resolved.startDate;
    const [year, month] = resolved.startDate.split('-').map(Number);
    const d = new Date(year, month - 1 - 1, 1);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-01`;
  }

  private defaultPeriodRange(): ResolvedPeriodRange {
    const resolved = resolvePeriodRange(getDefaultMarketingImpactMonth());
    if (!resolved) {
      throw ServiceValidationError.forField('period', 'Unable to resolve default period range');
    }
    return resolved;
  }

  /**
   * Adds one distribution row's project count to its v2 band. A null or unrecognized category
   * counts as unscored, matching how getFoundationProjectsDetail renders the same row.
   */
  private static addToHealthScoreBand(distribution: FoundationHealthScoreDistributionResponse, row: FoundationHealthScoreDistributionRow): void {
    distribution[normalizeHealthScoreCategoryV2(row.HEALTH_SCORE_CATEGORY_V2) ?? 'unscored'] += row.PROJECT_COUNT;
  }

  /** Exact, grouped count ("1,234"); the compact form would turn a member count into "1.2K". */
  private static formatExactCount(count: number): string {
    return count.toLocaleString('en-US');
  }

  private getRangeSuffix(range: string, convention: string = 'standard'): string {
    const map = ProjectService.rangeSuffixMap[convention];
    return map?.[range] ?? map?.['YTD'] ?? '_ytd';
  }

  // The all-periods row is index-signature typed (its keys are computed per range), so each projected
  // field is narrowed here rather than asserted — a missing key reads as null, same as a NULL column.
  private static toNullableNumber(value: number | string | null | undefined): number | null {
    // Coerce rather than reject: Snowflake can hand back a high-precision NUMBER as a string, and
    // dropping it to null would report a populated period as "no data" instead of its amount.
    if (value === null || value === undefined || value === '') return null;
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : null;
  }

  private static toNullableString(value: number | string | null | undefined): string | null {
    return typeof value === 'string' ? value : null;
  }

  private getTrainingRangeColumns(range: string): { prefix: string; suffix: string } {
    const full = this.getRangeSuffix(range, 'training');
    if (full === 'YTD') return { prefix: '', suffix: 'YTD' };
    const lastUnderscore = full.lastIndexOf('_');
    return { prefix: full.substring(0, lastUnderscore + 1), suffix: full.substring(lastUnderscore + 1) };
  }

  /**
   * Normalize a Snowflake date/timestamp value into an ISO date string (YYYY-MM-DD),
   * or null when the source value is missing or unparseable.
   * Snowflake drivers may return Date objects or ISO-shaped strings depending on
   * column type; non-date values silently return null rather than garbage.
   */
  private static toIsoDate(value: string | Date | null | undefined): string | null {
    if (!value) return null;
    if (typeof value === 'string') {
      const match = value.match(/^\d{4}-\d{2}-\d{2}/);
      if (match) return match[0];
    }
    const date = value instanceof Date ? value : new Date(String(value));
    return Number.isNaN(date.getTime()) ? null : date.toISOString().slice(0, 10);
  }

  private computeMomChange(index: number, data: { followers: number }[]): number | null {
    if (index === 0) return null;
    const prev = data[index - 1].followers;
    if (prev === 0) return null;
    return Math.round(((data[index].followers - prev) / prev) * 1000) / 10;
  }

  private computeMomChangeByMonth(current: SocialMediaPlatformMonthlyRow, all: SocialMediaPlatformMonthlyRow[]): number | null {
    const [year, month] = current.month.split('-').map(Number);
    const prevStr = month === 1 ? `${year - 1}-12` : `${year}-${String(month - 1).padStart(2, '0')}`;
    const prev = all.find((m) => m.month === prevStr);
    if (!prev || prev.followers === 0) return null;
    return Math.round(((current.followers - prev.followers) / prev.followers) * 1000) / 10;
  }

  /**
   * Shared writer/`meeting_coordinator` filtering for `getDirectGrantProjects`,
   * `getChildProjects`, and `searchCreatableProjects`. Mirrors `getProjectById`'s "skip
   * meeting_coordinator check for writers" shortcut, batched: only non-writers get the extra
   * `meeting_coordinator` check when it's requested at all. `strict` lets a failed access check
   * reject (`checkAccessStrict`) instead of degrading to "no access".
   */
  private async filterToCreatableProjects(req: Request, projects: Project[], includeMeetingCoordinator: boolean, strict: boolean = false): Promise<Project[]> {
    if (projects.length === 0) {
      return projects;
    }

    const writerChecked = strict ? await this.addProjectWriterStrict(req, projects) : await this.accessCheckService.addProjectWriterToResources(req, projects);
    if (!includeMeetingCoordinator) {
      return writerChecked.filter((p) => p.writer === true);
    }

    const nonWriters = writerChecked.filter((p) => p.writer !== true);
    if (nonWriters.length === 0) {
      return writerChecked.filter((p) => p.writer === true);
    }

    const coordinatorChecks: AccessCheckRequest[] = nonWriters.map((p) => ({ resource: 'project', id: p.uid, access: 'meeting_coordinator' }));
    const coordinatorResults = strict
      ? await this.accessCheckService.checkAccessStrict(req, coordinatorChecks)
      : await this.accessCheckService.checkAccess(req, coordinatorChecks);
    return writerChecked.filter((p) => p.writer === true || coordinatorResults.get(`${p.uid}#meeting_coordinator`) === true);
  }

  /** `AccessCheckService.addProjectWriterToResources`, with a failed check rejecting rather than reading as "not a writer". */
  private async addProjectWriterStrict(req: Request, projects: Project[]): Promise<(Project & { writer: boolean })[]> {
    const results = await this.accessCheckService.checkAccessStrict(
      req,
      projects.map((project) => ({ resource: 'project', id: project.uid, access: 'writer_guard' }))
    );
    return projects.map((project) => ({ ...project, writer: results.get(`${project.uid}#writer_guard`) === true }));
  }

  /**
   * Month-scoped Events Summary, re-aggregated from MARKETING_EVENT_REGISTRATIONS (one row per
   * event, carrying EVENT_START_DATE) for events starting inside the month.
   *
   * Only the three metrics with a per-event column are derivable this way. Attendees, countries,
   * organizations, and sponsorship revenue exist solely as pre-aggregated YTD rollups on
   * MARKETING_EVENT_OVERVIEW / MARKETING_EVENT_SPONSORSHIPS and have no monthly grain anywhere
   * in the Platinum layer, so they return null. There is likewise no monthly YoY baseline
   * modeled, so every changeFraction is null.
   */
  private async getEventsOverviewSummaryForMonth(foundationSlug: string, period: ResolvedPeriodRange): Promise<EventsOverviewSummaryResponse> {
    interface MonthRow {
      PROJECT_ID: string;
      EVENT_COUNT: number;
      REGISTRATIONS_COUNT: number;
      SPEAKERS_COUNT: number;
    }

    // Speakers uses accepted proposals — a nominated-but-unaccepted proposal is not a speaker.
    const query = `
      WITH slug_resolve AS (
        SELECT DISTINCT project_id
        FROM ANALYTICS.PLATINUM.ENGAGEMENT_SCORES_BY_CLASSIFICATION
        WHERE project_slug = ?
      )
      SELECT
        -- PROJECT_ID comes from slug_resolve, not from the joined rows: a month with no events
        -- yields zero rows on the right side, and MAX() over an empty set is NULL. That would
        -- emit projectId: '' — the same sentinel the client reads as "the request failed" — so a
        -- genuinely quiet month would render as an outage. LEFT JOIN keeps the resolved id.
        MAX(sr.project_id) AS PROJECT_ID,
        COUNT(DISTINCT r.EVENT_ID) AS EVENT_COUNT,
        IFNULL(SUM(r.COUNT_REGISTRATIONS_ALL_TIME), 0) AS REGISTRATIONS_COUNT,
        IFNULL(SUM(r.ACCEPTED_SPEAKER_PROPOSALS_ALL_TIME), 0) AS SPEAKERS_COUNT
      FROM slug_resolve sr
      LEFT JOIN ANALYTICS.PLATINUM_LFX_ONE.MARKETING_EVENT_REGISTRATIONS r
        ON r.PROJECT_ID = sr.project_id
        AND r.EVENT_START_DATE >= TO_DATE(?)
        AND r.EVENT_START_DATE < TO_DATE(?)
    `;

    const result = await this.snowflakeService.execute<MonthRow>(query, [foundationSlug, period.startDate, period.endDate]);
    const row = result.rows?.[0];

    const unavailable: EventsOverviewMetric = { value: null, changeFraction: null };

    return {
      projectId: row?.PROJECT_ID ?? '',
      scope: 'month' as const,
      events: { value: row?.EVENT_COUNT ?? 0, changeFraction: null },
      registrations: { value: row?.REGISTRATIONS_COUNT ?? 0, changeFraction: null },
      speakers: { value: row?.SPEAKERS_COUNT ?? 0, changeFraction: null },
      attendees: unavailable,
      countries: unavailable,
      organizations: unavailable,
      sponsorship: unavailable,
    };
  }

  /**
   * Get the per-event registration-pacing summary + daily curve from
   * MARKETING_EVENT_REGISTRATION_PREDICTIONS, which is day-grained and carries both. It is
   * mirrored from PCC and may not exist yet, so an absent table or an empty result resolves to an
   * unavailable pacing block and the drawer degrades to its placeholder. Timeouts and invalid
   * columns propagate instead — those are outages, and swallowing them is what let a query against
   * a non-existent table look like an event with no pacing data.
   *
   * A missing GRANT degrades rather than propagating, because Snowflake reports both cases with
   * one message ("does not exist or not authorized") and the predicate cannot separate them. That
   * is a real gap: an unauthorized role renders as an event without pacing data rather than as the
   * configuration error it is. Distinguishing them needs a signal Snowflake does not give us here.
   */
  private async getEventPacing(eventId: string): Promise<EventPacing> {
    const unavailable: EventPacing = {
      available: false,
      daysLeft: null,
      current: null,
      priorYear: null,
      predictedAvg: null,
      predictedLow: null,
      predictedHigh: null,
      points: [],
    };

    interface HeadRow {
      DAYS_LEFT: number | null;
      CUR_REGS: number | null;
      PRIOR: number | null;
      PRED_AVG: number | null;
      PRED_LOW: number | null;
      PRED_HIGH: number | null;
    }
    interface PointRow {
      DAYS_TO_EVENT: number;
      CUR_REGS: number | null;
      PRIOR: number | null;
      PRED_AVG: number | null;
      PRED_LOW: number | null;
      PRED_HIGH: number | null;
    }

    // One table, two queries. Both read MARKETING_EVENT_REGISTRATION_PREDICTIONS, which is
    // day-grained (EVENT_ID x EVENT_REGISTRATION_TYPE x DAYS_TO_EVENT): the headline takes its
    // event-level FINAL_* constants, the curve takes the per-day CUMULATIVE_* columns.
    //
    // This previously pointed the curve at a MARKETING_EVENT_REGISTRATION_PREDICTIONS_DRILLDOWN
    // table that does not exist in this schema — the name was inferred from PCC's
    // `eventRegistrationPredictionDrilldown` component, which is a UI concept, not a second table.
    // PCC reads the same single predictions table this does. Every curve request therefore failed
    // with a compile error, was swallowed by the degrade path below, and the chart silently never
    // rendered.
    // EVENT_REGISTRATION_TYPE (In Person / Virtual) means an event/day can have multiple rows, so we
    // SUM across types per DAYS_TO_EVENT to get one point on the curve (never sum types blindly elsewhere).
    // Headline. FINAL_* columns are event-level constants (identical on every DAYS_TO_EVENT row),
    // so per registration type we take ANY_VALUE (not SUM across days), then SUM those per-type
    // finals into one headline. The inner query collapses each type to a single row first.
    const headQuery = `
      SELECT
        MAX(DAYS_LEFT) AS DAYS_LEFT,
        SUM(CUR_REGS) AS CUR_REGS,
        SUM(PRIOR) AS PRIOR,
        SUM(PRED_AVG) AS PRED_AVG,
        SUM(PRED_LOW) AS PRED_LOW,
        SUM(PRED_HIGH) AS PRED_HIGH
      FROM (
        SELECT
          EVENT_REGISTRATION_TYPE,
          ANY_VALUE(DAYS_LEFT_FROM_YESTERDAY) AS DAYS_LEFT,
          ANY_VALUE(FINAL_CURRENT_CUMULATIVE_REGISTRATIONS) AS CUR_REGS,
          ANY_VALUE(FINAL_PRIOR_CUMULATIVE_REGISTRATIONS) AS PRIOR,
          ANY_VALUE(FINAL_CUMULATIVE_AVG_PREDICTED_REGISTRATIONS) AS PRED_AVG,
          ANY_VALUE(FINAL_CUMULATIVE_LOW_PREDICTED_REGISTRATIONS) AS PRED_LOW,
          ANY_VALUE(FINAL_CUMULATIVE_HIGH_PREDICTED_REGISTRATIONS) AS PRED_HIGH
        FROM ANALYTICS.PLATINUM_LFX_ONE.MARKETING_EVENT_REGISTRATION_PREDICTIONS
        WHERE EVENT_ID = ?
        GROUP BY EVENT_REGISTRATION_TYPE
      )
    `;

    const pointsQuery = `
      SELECT
        DAYS_TO_EVENT,
        -- The "current year" series reads CUMULATIVE_AVG_PREDICTED_REGISTRATIONS, which holds the
        -- measured count on days at or before today rather than a forecast: the upstream model
        -- writes the actual cumulative registrations into all three CUMULATIVE_*_PREDICTED columns
        -- for known days, and only forecasts future ones. Verified in the warehouse — all 72,622
        -- known rows have LOW = AVG = HIGH, while 2,925 of 3,031 future rows have LOW <> HIGH, so
        -- the band opens only where the prediction begins. The label is accurate, not a rename of
        -- predicted data.
        --
        -- Nulled past today so the solid actuals line stops where the dashed prediction takes over.
        -- FINAL_CURRENT_* is deliberately not used: it is an event-level constant repeated on
        -- every row, so plotting it per day would draw a flat line at the final total.
        --
        -- The cutoff is DAYS_LEFT_FROM_YESTERDAY, not 0. DAYS_TO_EVENT counts up to 0 on the event
        -- day, so "today" is DAYS_LEFT_FROM_YESTERDAY (negative while the event is upcoming, e.g.
        -- -54 with the curve spanning -86..0) — not the end of the series. Splitting at 0 would
        -- mark the entire curve, future days included, as current-year.
        SUM(CUR_REGS) AS CUR_REGS,
        SUM(PRIOR) AS PRIOR,
        SUM(PRED_AVG) AS PRED_AVG,
        SUM(PRED_LOW) AS PRED_LOW,
        SUM(PRED_HIGH) AS PRED_HIGH
      FROM (
        -- Collapsed per registration type before summing across them. The table carries duplicate
        -- (event, type, day) rows — 1,669 such groups, two rows with the same values and different
        -- _KEYs — and summing them doubled that day's point: Open Source Summit EU 2026 spiked from
        -- 1,244 to 2,488 on a single day, drawing a vertical needle through the curve.
        --
        -- ANY_VALUE, not MAX: the duplicates hold identical values, so this deduplicates rather
        -- than picking a winner. Summing across EVENT_REGISTRATION_TYPE (In Person / Virtual) is
        -- still correct and still happens — in the outer query, where each type contributes once.
        SELECT
          DAYS_TO_EVENT,
          EVENT_REGISTRATION_TYPE,
          ANY_VALUE(CASE WHEN DAYS_TO_EVENT <= DAYS_LEFT_FROM_YESTERDAY THEN CUMULATIVE_AVG_PREDICTED_REGISTRATIONS END) AS CUR_REGS,
          ANY_VALUE(PRIOR_EVENT_CUMULATIVE_REGISTRATIONS) AS PRIOR,
          ANY_VALUE(CUMULATIVE_AVG_PREDICTED_REGISTRATIONS) AS PRED_AVG,
          ANY_VALUE(CUMULATIVE_LOW_PREDICTED_REGISTRATIONS) AS PRED_LOW,
          ANY_VALUE(CUMULATIVE_HIGH_PREDICTED_REGISTRATIONS) AS PRED_HIGH
        FROM ANALYTICS.PLATINUM_LFX_ONE.MARKETING_EVENT_REGISTRATION_PREDICTIONS
        WHERE EVENT_ID = ?
        GROUP BY DAYS_TO_EVENT, EVENT_REGISTRATION_TYPE
      )
      GROUP BY DAYS_TO_EVENT
      -- Ascending, matching PCC: DAYS_TO_EVENT runs from the earliest day (most negative) up to 0
      -- on the event day, and the chart maps this array straight onto the x-axis. DESC would plot
      -- the event day leftmost and draw every series in reverse.
      ORDER BY DAYS_TO_EVENT
    `;

    try {
      // Decoupled deliberately: EventPacing permits an empty `points` array, so a headline is
      // still useful when the curve read alone fails. Both now hit the same table, so they can no
      // longer diverge on the table existing — but they remain two statements that can fail
      // independently, and one failing should not discard the other's result.
      //
      // expectMissingObject marks the rollout miss as expected so SnowflakeService does not count
      // it toward the global circuit breaker — an anticipated absent table is not an outage.
      const [headResult, pointsSettled] = await Promise.all([
        this.snowflakeService.execute<HeadRow>(headQuery, [eventId], { expectMissingObject: true }),
        this.snowflakeService
          .execute<PointRow>(pointsQuery, [eventId], { expectMissingObject: true })
          .then((result) => result.rows)
          .catch((error: unknown) => {
            // Only an unmaterialized table degrades to an empty curve. A timeout, a permission
            // error or a bad column is an outage, and returning [] for those would render as a
            // measured "no pacing data" — the outer catch's contract is to propagate them.
            if (!SnowflakeService.isMissingObjectError(error)) {
              throw error;
            }
            logger.warning(undefined, 'get_event_pacing', 'Daily pacing curve unavailable, serving headline only', {
              event_id: eventId,
              error: error instanceof Error ? error.message : String(error),
            });
            return [] as PointRow[];
          }),
      ]);
      const pointsResult = { rows: pointsSettled };

      // An aggregate with no outer GROUP BY always returns exactly one row, so a row object alone
      // does not mean the event has prediction data — with no matching EVENT_ID every column comes
      // back NULL. Truthiness would then report available: true and render a fabricated
      // "Current 0 / Predicted 0" headline instead of the unavailable placeholder, which reads as
      // a measured zero rather than an absent model. Require at least one real value.
      const head = headResult.rows?.[0];
      const hasPrediction =
        head !== undefined &&
        [head.DAYS_LEFT, head.CUR_REGS, head.PRIOR, head.PRED_AVG, head.PRED_LOW, head.PRED_HIGH].some((value) => value !== null && value !== undefined);
      if (!hasPrediction) return unavailable;

      return {
        available: true,
        daysLeft: head.DAYS_LEFT,
        current: head.CUR_REGS,
        priorYear: head.PRIOR,
        predictedAvg: head.PRED_AVG,
        predictedLow: head.PRED_LOW,
        predictedHigh: head.PRED_HIGH,
        points: pointsResult.rows.map((p) => ({
          daysToEvent: p.DAYS_TO_EVENT,
          current: p.CUR_REGS,
          priorYear: p.PRIOR,
          predictedAvg: p.PRED_AVG,
          predictedLow: p.PRED_LOW,
          predictedHigh: p.PRED_HIGH,
        })),
      };
    } catch (error) {
      // Narrowed to the missing-table case only. project.service.spec.ts regression-tests the
      // opposite contract for getSocialReach: swallowing a Snowflake failure and resolving a
      // defaults object reached the dashboard as a 200 and rendered as a genuine measurement.
      // A timeout, a permission error or a renamed column must surface rather than read as
      // "no pacing data yet"; only an unmaterialized table is a legitimate unavailable state.
      const message = error instanceof Error ? error.message : String(error);
      const isMissingTable = /does not exist or not authorized|Object .* does not exist/i.test(message);
      if (!isMissingTable) {
        logger.warning(undefined, 'get_event_pacing', 'Pacing query failed, propagating', {
          event_id: eventId,
          error: message,
        });
        throw error;
      }
      logger.warning(undefined, 'get_event_pacing', 'Pacing prediction tables not materialized yet', {
        event_id: eventId,
        error: message,
      });
      return unavailable;
    }
  }

  /**
   * Rejects (409) when a project folder still holds a link or an uploaded file. The upstream folder delete
   * enforces this too, but its 409 is shared with revision mismatches, so the BFF checks first to give a clear
   * message. Unlike the list view, a lookup failure is not swallowed into "empty": a destructive call must fail closed.
   *
   * Links and files are looked up by the folder's own `folder_uid` tag (with the project's, so another project can never
   * match), not by listing every link and file of the project, so a large unrelated collection cannot hit the pagination
   * cap and make an empty folder undeletable. The query service checks access after it paginates, so a page can come back
   * with no visible rows while more remain: the pages are followed, stopping at the first match, rather than trusting one.
   */
  private async assertProjectFolderEmpty(req: Request, projectId: string, folderId: string): Promise<void> {
    const [links, files] = await Promise.all([
      fetchAllQueryResources<ProjectLinkQueryResult>(
        req,
        (pageToken) =>
          this.microserviceProxy.proxyRequest<QueryServiceResponse<ProjectLinkQueryResult>>(req, 'LFX_V2_SERVICE', '/query/resources', 'GET', {
            type: 'project_link',
            tags_all: [`project_uid:${projectId}`, `folder_uid:${folderId}`],
            ...(pageToken && { page_token: pageToken }),
          }),
        { failOnPartial: true, maxResults: 0 }
      ),
      fetchAllQueryResources<ProjectDocumentQueryResult>(
        req,
        (pageToken) =>
          this.microserviceProxy.proxyRequest<QueryServiceResponse<ProjectDocumentQueryResult>>(req, 'LFX_V2_SERVICE', '/query/resources', 'GET', {
            type: 'project_document',
            tags_all: [`project_uid:${projectId}`, `folder_uid:${folderId}`],
            ...(pageToken && { page_token: pageToken }),
          }),
        { failOnPartial: true, maxResults: 0 }
      ),
    ]);

    if (links.some((link) => link.folder_uid === folderId) || files.some((file) => file.folder_uid === folderId)) {
      throw new ConflictError(DOCUMENT_FOLDER_NOT_EMPTY_MESSAGE, 'FOLDER_NOT_EMPTY', {
        operation: 'delete_project_document',
        service: 'project_service',
        details: { project_uid: projectId, folder_uid: folderId },
        clientMessage: DOCUMENT_FOLDER_NOT_EMPTY_MESSAGE,
      });
    }
  }

  /** Maps an upstream folder to the shape the Documents tab lists. */
  private toFolderDocument(folder: ProjectFolder): ProjectDocument {
    return {
      uid: folder.uid,
      type: 'folder',
      name: folder.name,
      created_at: folder.created_at,
      updated_at: folder.updated_at,
      uploaded_by: resolveAuditUserDisplayName(folder.created_by, folder.created_by_username),
      project_uid: folder.project_uid,
    };
  }

  /** Maps an upstream link to the shape the Documents tab lists. */
  private toLinkDocument(link: ProjectLink): ProjectDocument {
    return {
      uid: link.uid,
      type: 'link',
      name: link.name,
      url: link.url,
      description: link.description,
      created_at: link.created_at,
      updated_at: link.updated_at,
      uploaded_by: resolveAuditUserDisplayName(link.created_by, link.created_by_username),
      parent_uid: link.folder_uid,
      project_uid: link.project_uid,
    };
  }

  /** Maps an upstream uploaded file, from the upstream or the indexer, to the shape the Documents tab lists. */
  private toFileDocument(file: ProjectDocumentQueryResult): ProjectDocument {
    return {
      uid: file.uid,
      type: 'file',
      name: file.name,
      description: file.description,
      file_size: file.file_size,
      mime_type: file.content_type,
      created_at: file.created_at,
      updated_at: file.updated_at,
      uploaded_by: resolveAuditUserDisplayName(file.created_by, file.uploaded_by_username),
      parent_uid: file.folder_uid,
      project_uid: file.project_uid,
    };
  }
}
