// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import {
  HEALTH_METRICS_ENGAGEMENT_GROUP_PAGE_SIZE,
  HEALTH_METRICS_ENGAGEMENT_GROUP_SORT_COLUMNS,
  HEALTH_METRICS_ENGAGEMENT_GROUP_TYPE_FILTERS,
  HEALTH_METRICS_EVENTS_ORGANIZATIONS_MAX_PAGE_SIZE,
  HEALTH_METRICS_EVENTS_ORGANIZATIONS_MAX_SEARCH_LENGTH,
  HEALTH_METRICS_EVENTS_ORGANIZATIONS_PAGE_SIZE,
  HEALTH_METRICS_EVENTS_ORGANIZATIONS_SEGMENT_OPTIONS,
  HEALTH_METRICS_EVENTS_ORGANIZATIONS_SORT_COLUMNS,
  HEALTH_METRICS_EVENTS_SPEAKERS_STATUS_GROUPS,
  HEALTH_METRICS_EVENTS_SPEAKER_PROPOSALS_MAX_PAGE_SIZE,
  HEALTH_METRICS_EVENTS_SPEAKER_PROPOSALS_PAGE_SIZE,
  HEALTH_METRICS_EVENTS_SPEAKER_PROPOSAL_SORT_COLUMNS,
  HEALTH_METRICS_MEMBERS_AT_RISK_FILTER_OPTIONS,
  HEALTH_METRICS_MEMBERS_AT_RISK_MAX_PAGE_SIZE,
  HEALTH_METRICS_MEMBERS_AT_RISK_PAGE_SIZE,
  HEALTH_METRICS_MEMBERS_AT_RISK_SORT_COLUMNS,
  HEALTH_METRICS_MEMBERS_BOARD_COHORTS,
  HEALTH_METRICS_MEMBERS_BOARD_MAX_PAGE_SIZE,
  HEALTH_METRICS_MEMBERS_BOARD_PAGE_SIZE,
  HEALTH_METRICS_MEMBERS_BOARD_SORT_COLUMNS,
  HEALTH_METRICS_MEMBERS_CHURN_DEPARTURES_MAX_PAGE_SIZE,
  HEALTH_METRICS_MEMBERS_CHURN_DEPARTURES_PAGE_SIZE,
  HEALTH_METRICS_MEMBERS_CHURN_DEPARTURES_SORT_COLUMNS,
  HEALTH_METRICS_MEMBERS_DIRECTORY_MAX_PAGE_SIZE,
  HEALTH_METRICS_MEMBERS_DIRECTORY_MAX_SEARCH_LENGTH,
  HEALTH_METRICS_MEMBERS_DIRECTORY_MAX_TIER_LENGTH,
  HEALTH_METRICS_MEMBERS_DIRECTORY_NPS_CATEGORIES,
  HEALTH_METRICS_MEMBERS_DIRECTORY_PAGE_SIZE,
  HEALTH_METRICS_MEMBERS_DIRECTORY_SORT_COLUMNS,
  HEALTH_METRICS_MEMBERS_NPS_MAX_AUDIENCE_LENGTH,
  HEALTH_METRICS_MEMBERS_RENEWALS_MAX_PAGE_SIZE,
  HEALTH_METRICS_MEMBERS_RENEWALS_PAGE_SIZE,
  HEALTH_METRICS_MEMBERS_RENEWALS_SORT_COLUMNS,
  HEALTH_METRICS_MEMBERS_RENEWALS_WINDOWS,
  HEALTH_METRICS_NON_MEMBERS_ORGS_FILTERS,
  HEALTH_METRICS_NON_MEMBERS_ORGS_MAX_PAGE_SIZE,
  HEALTH_METRICS_NON_MEMBERS_ORGS_MAX_SEARCH_LENGTH,
  HEALTH_METRICS_NON_MEMBERS_ORGS_PAGE_SIZE,
  HEALTH_METRICS_NON_MEMBERS_ORGS_SORT_COLUMNS,
  HEALTH_METRICS_NON_MEMBERS_PEOPLE_MAX_PAGE_SIZE,
  HEALTH_METRICS_NON_MEMBERS_PEOPLE_MAX_SEARCH_LENGTH,
  HEALTH_METRICS_NON_MEMBERS_PEOPLE_PAGE_SIZE,
  HEALTH_METRICS_NON_MEMBERS_PEOPLE_SORT_COLUMNS,
  HEALTH_METRICS_PROJECT_SLUG_PATTERN,
  HEALTH_METRICS_TRAINING_COURSES_LEGACY_TYPES,
  HEALTH_METRICS_TRAINING_COURSES_MAX_PAGE_SIZE,
  HEALTH_METRICS_TRAINING_COURSES_MAX_SEARCH_LENGTH,
  HEALTH_METRICS_TRAINING_COURSES_PAGE_SIZE,
  HEALTH_METRICS_TRAINING_COURSES_SORT_COLUMNS,
  HEALTH_METRICS_TRAINING_COURSES_TYPE_OPTIONS,
  SALESFORCE_ACCOUNT_ID_PATTERN,
} from '@lfx-one/shared/constants';
// Deep import, as across the server: the `utils` barrel loads `@angular/forms`, which throws in the Node spec runtime.
import { parseHealthMetricsTableSort } from '@lfx-one/shared/utils/health-metrics-table.utils';
import type {
  HealthMetricsEngagementGroupTypeFilter,
  HealthMetricsEventsOrganizationsSegment,
  HealthMetricsEventsSpeakersStatusGroup,
  HealthMetricsMembersAtRiskFilter,
  HealthMetricsMembersBoardCohort,
  HealthMetricsMembersNpsCategory,
  HealthMetricsMembersRenewalsWindow,
  HealthMetricsNonMembersOrgsFilter,
  HealthMetricsOverviewQuery,
  HealthMetricsTrainingCoursesType,
} from '@lfx-one/shared/interfaces';
import { NextFunction, Request, Response } from 'express';

import { AuthenticationError, ServiceValidationError } from '../errors';
import { redactForEmployeeView } from '../helpers/org-lens-employee-view.helper';
import { filterReadableAccountIds } from '../helpers/org-analytics-access.helper';
import {
  assertHealthMetricsRange,
  getStringQueryParam,
  getValidatedClassification,
  getValidatedPeriod,
  parseEntityType,
  parseOffsetPagination,
} from '../helpers/validation.helper';
import { overviewFamilyScopeOf } from '../middleware/require-overview-roll-up.middleware';
import { HealthMetricsEngagementService, isSupportedEngagementRange } from '../services/health-metrics-engagement.service';
import { HealthMetricsEventsService, isSupportedEventsRange } from '../services/health-metrics-events.service';
import { HealthMetricsMembersService, isSupportedMembersRange } from '../services/health-metrics-members.service';
import { HealthMetricsNonMembersService, isSupportedNonMembersRange } from '../services/health-metrics-non-members.service';
import { HealthMetricsOverviewService } from '../services/health-metrics-overview.service';
import { HealthMetricsTrainingService, isSupportedTrainingRange } from '../services/health-metrics-training.service';
import { logger } from '../services/logger.service';
import { OrgInvolvementService } from '../services/org-involvement.service';
import { OrganizationService } from '../services/organization.service';
import { ProjectService } from '../services/project.service';
import { UserService } from '../services/user.service';
import { getEffectiveEmail } from '../utils/auth-helper';

/** Allowed pattern for foundationSlug: lowercase alphanumeric and hyphens only */
const SLUG_PATTERN = /^[a-z0-9-]+$/;

/** Allowed pattern for an event id query parameter. */
const EVENT_ID_PATTERN = /^[A-Za-z0-9_-]{1,64}$/;

/** Group-type cuts the Engagement group-attendance filter accepts. */
const ENGAGEMENT_GROUP_TYPES: ReadonlySet<string> = new Set(HEALTH_METRICS_ENGAGEMENT_GROUP_TYPE_FILTERS.map((filter) => filter.key));

/** Membership segments the Events organizations table accepts. */
const EVENTS_ORGANIZATIONS_SEGMENTS: ReadonlySet<string> = new Set(HEALTH_METRICS_EVENTS_ORGANIZATIONS_SEGMENT_OPTIONS.map((option) => option.id));

/** Status groups the All speaker proposals drawer filters by. */
const EVENTS_SPEAKER_PROPOSAL_STATUSES: ReadonlySet<string> = new Set(Object.keys(HEALTH_METRICS_EVENTS_SPEAKERS_STATUS_GROUPS));
const TRAINING_COURSES_TYPES: ReadonlySet<string> = new Set(HEALTH_METRICS_TRAINING_COURSES_TYPE_OPTIONS.map((option) => option.id));

/** NPS categories the Members directory filter accepts. */
const MEMBERS_DIRECTORY_NPS_CATEGORIES: ReadonlySet<string> = new Set(HEALTH_METRICS_MEMBERS_DIRECTORY_NPS_CATEGORIES);

/** Aging buckets the Members at-risk filter accepts, `all` included. */
const MEMBERS_AT_RISK_FILTERS: ReadonlySet<string> = new Set(HEALTH_METRICS_MEMBERS_AT_RISK_FILTER_OPTIONS.map((option) => option.id));

/** Windows the Members renewals read accepts. */
const MEMBERS_RENEWALS_WINDOWS: ReadonlySet<string> = new Set(HEALTH_METRICS_MEMBERS_RENEWALS_WINDOWS);

/** Cohorts the Members board-attendance read accepts. */
const MEMBERS_BOARD_COHORTS: ReadonlySet<string> = new Set(HEALTH_METRICS_MEMBERS_BOARD_COHORTS);

/** Filters the Non-Members company participation table accepts, `all` included. */
const NON_MEMBERS_ORGS_FILTERS: ReadonlySet<string> = new Set(HEALTH_METRICS_NON_MEMBERS_ORGS_FILTERS);

/** A four-digit calendar year, the only shape the movements list's `year` accepts. */
const YEAR_PATTERN = /^\d{4}$/;

/** Maximum allowed length for foundationSlug query parameter */
const NAME_MAX_LENGTH = 200;

/**
 * Controller for handling analytics HTTP requests
 * Routes requests to appropriate domain services
 */
export class AnalyticsController {
  private readonly userService: UserService;
  private readonly organizationService: OrganizationService;
  private readonly orgInvolvementService: OrgInvolvementService;
  private readonly projectService: ProjectService;
  private readonly healthMetricsEngagementService: HealthMetricsEngagementService;
  private readonly healthMetricsEventsService: HealthMetricsEventsService;
  private readonly healthMetricsMembersService: HealthMetricsMembersService;
  private readonly healthMetricsNonMembersService: HealthMetricsNonMembersService;
  private readonly healthMetricsOverviewService: HealthMetricsOverviewService;
  private readonly healthMetricsTrainingService: HealthMetricsTrainingService;

  public constructor() {
    this.userService = new UserService();
    this.organizationService = new OrganizationService();
    this.orgInvolvementService = new OrgInvolvementService();
    this.projectService = new ProjectService();
    this.healthMetricsEngagementService = new HealthMetricsEngagementService();
    this.healthMetricsEventsService = new HealthMetricsEventsService();
    this.healthMetricsMembersService = new HealthMetricsMembersService();
    this.healthMetricsNonMembersService = new HealthMetricsNonMembersService();
    this.healthMetricsOverviewService = new HealthMetricsOverviewService();
    this.healthMetricsTrainingService = new HealthMetricsTrainingService();
  }

  /**
   * GET /api/analytics/active-weeks-streak
   * Get active weeks streak data for the authenticated user
   */
  public async getActiveWeeksStreak(req: Request, res: Response, next: NextFunction): Promise<void> {
    const startTime = logger.startOperation(req, 'get_active_weeks_streak');

    try {
      const userEmail = getEffectiveEmail(req);

      if (!userEmail) {
        throw new AuthenticationError('User email not found in authentication context', {
          operation: 'get_active_weeks_streak',
        });
      }

      const response = await this.userService.getActiveWeeksStreak(userEmail);

      logger.success(req, 'get_active_weeks_streak', startTime, {
        total_weeks: response.totalWeeks,
        current_streak: response.currentStreak,
      });

      res.json(response);
    } catch (error) {
      next(error);
    }
  }

  /**
   * GET /api/analytics/pull-requests-merged
   * Get pull requests merged activity data for the authenticated user
   */
  public async getPullRequestsMerged(req: Request, res: Response, next: NextFunction): Promise<void> {
    const startTime = logger.startOperation(req, 'get_pull_requests_merged');

    try {
      const userEmail = getEffectiveEmail(req);

      if (!userEmail) {
        throw new AuthenticationError('User email not found in authentication context', {
          operation: 'get_pull_requests_merged',
        });
      }

      const response = await this.userService.getPullRequestsMerged(userEmail);

      logger.success(req, 'get_pull_requests_merged', startTime, {
        total_days: response.totalDays,
        total_pull_requests: response.totalPullRequests,
      });

      res.json(response);
    } catch (error) {
      next(error);
    }
  }

  /**
   * GET /api/analytics/code-commits
   * Get code commits activity data for the authenticated user
   */
  public async getCodeCommits(req: Request, res: Response, next: NextFunction): Promise<void> {
    const startTime = logger.startOperation(req, 'get_code_commits');

    try {
      const userEmail = getEffectiveEmail(req);

      if (!userEmail) {
        throw new AuthenticationError('User email not found in authentication context', {
          operation: 'get_code_commits',
        });
      }

      const response = await this.userService.getCodeCommits(userEmail);

      logger.success(req, 'get_code_commits', startTime, {
        total_days: response.totalDays,
        total_commits: response.totalCommits,
      });

      res.json(response);
    } catch (error) {
      next(error);
    }
  }

  /**
   * GET /api/analytics/certified-employees
   * Get certified employees data for an organization with monthly trend data
   * Query params: accountId (required) - Organization account ID, foundationSlug (required) - Foundation slug
   */
  public async getCertifiedEmployees(req: Request, res: Response, next: NextFunction): Promise<void> {
    const startTime = logger.startOperation(req, 'get_certified_employees');

    try {
      const accountId = getStringQueryParam(req, 'accountId');
      const foundationSlug = getStringQueryParam(req, 'foundationSlug');

      if (!accountId) {
        throw ServiceValidationError.forField('accountId', 'accountId query parameter is required', {
          operation: 'get_certified_employees',
        });
      }

      if (!foundationSlug) {
        throw ServiceValidationError.forField('foundationSlug', 'foundationSlug query parameter is required', {
          operation: 'get_certified_employees',
        });
      }

      if (!SLUG_PATTERN.test(foundationSlug)) {
        throw ServiceValidationError.forField('foundationSlug', 'Invalid foundationSlug format', {
          operation: 'get_certified_employees',
        });
      }

      const response = await this.organizationService.getCertifiedEmployees(accountId, foundationSlug);

      logger.success(req, 'get_certified_employees', startTime, {
        account_id: accountId,
        foundation_slug: foundationSlug,
        total_certifications: response.certifications,
        total_certified_employees: response.certifiedEmployees,
        monthly_data_points: response.monthlyData.length,
      });

      res.json(response);
    } catch (error) {
      next(error);
    }
  }

  /**
   * GET /api/analytics/membership-tier
   * Get membership tier data for an organization
   * Query params: accountId (required) - Organization account ID, projectSlug (required) - Foundation project slug
   */
  public async getMembershipTier(req: Request, res: Response, next: NextFunction): Promise<void> {
    const startTime = logger.startOperation(req, 'get_membership_tier');

    try {
      const accountId = getStringQueryParam(req, 'accountId');
      const projectSlug = getStringQueryParam(req, 'projectSlug');

      if (!accountId) {
        throw ServiceValidationError.forField('accountId', 'accountId query parameter is required', {
          operation: 'get_membership_tier',
        });
      }

      if (!projectSlug) {
        throw ServiceValidationError.forField('projectSlug', 'projectSlug query parameter is required', {
          operation: 'get_membership_tier',
        });
      }

      if (!SLUG_PATTERN.test(projectSlug)) {
        throw ServiceValidationError.forField('projectSlug', 'Invalid projectSlug format', {
          operation: 'get_membership_tier',
        });
      }

      const response = await this.organizationService.getMembershipTier(accountId, projectSlug);

      logger.success(req, 'get_membership_tier', startTime, {
        account_id: accountId,
        project_slug: projectSlug,
        membership_tier: response.membershipTier,
        membership_status: response.membershipStatus,
      });

      res.json(response);
    } catch (error) {
      next(error);
    }
  }

  /**
   * GET /api/analytics/organization-maintainers
   * Get maintainers data for an organization with monthly trend data
   * Query params: accountId (required) - Organization account ID, foundationSlug (required) - Foundation slug
   */
  public async getOrganizationMaintainers(req: Request, res: Response, next: NextFunction): Promise<void> {
    const startTime = logger.startOperation(req, 'get_organization_maintainers');

    try {
      const accountId = getStringQueryParam(req, 'accountId');
      const foundationSlug = getStringQueryParam(req, 'foundationSlug');

      if (!accountId) {
        throw ServiceValidationError.forField('accountId', 'accountId query parameter is required', {
          operation: 'get_organization_maintainers',
        });
      }

      if (!foundationSlug) {
        throw ServiceValidationError.forField('foundationSlug', 'foundationSlug query parameter is required', {
          operation: 'get_organization_maintainers',
        });
      }

      if (!SLUG_PATTERN.test(foundationSlug)) {
        throw ServiceValidationError.forField('foundationSlug', 'Invalid foundationSlug format', {
          operation: 'get_organization_maintainers',
        });
      }

      const response = await this.organizationService.getOrganizationMaintainers(accountId, foundationSlug);

      logger.success(req, 'get_organization_maintainers', startTime, {
        account_id: accountId,
        foundation_slug: foundationSlug,
        maintainers: response.maintainers,
        projects: response.projects,
        monthly_data_points: response.monthlyData.length,
      });

      res.json(response);
    } catch (error) {
      next(error);
    }
  }

  /**
   * GET /api/analytics/organization-contributors
   * Get contributors data for an organization with monthly trend data
   * Query params: accountId (required) - Organization account ID, foundationSlug (required) - Foundation slug
   */
  public async getOrganizationContributors(req: Request, res: Response, next: NextFunction): Promise<void> {
    const startTime = logger.startOperation(req, 'get_organization_contributors');

    try {
      const accountId = getStringQueryParam(req, 'accountId');
      const foundationSlug = getStringQueryParam(req, 'foundationSlug');

      if (!accountId) {
        throw ServiceValidationError.forField('accountId', 'accountId query parameter is required', {
          operation: 'get_organization_contributors',
        });
      }

      if (!foundationSlug) {
        throw ServiceValidationError.forField('foundationSlug', 'foundationSlug query parameter is required', {
          operation: 'get_organization_contributors',
        });
      }

      if (!SLUG_PATTERN.test(foundationSlug)) {
        throw ServiceValidationError.forField('foundationSlug', 'Invalid foundationSlug format', {
          operation: 'get_organization_contributors',
        });
      }

      const response = await this.organizationService.getOrganizationContributors(accountId, foundationSlug);

      logger.success(req, 'get_organization_contributors', startTime, {
        account_id: accountId,
        foundation_slug: foundationSlug,
        total_active_contributors: response.contributors,
        monthly_data_points: response.monthlyData.length,
      });

      res.json(response);
    } catch (error) {
      next(error);
    }
  }

  /**
   * GET /api/analytics/training-enrollments
   * Get training enrollments data for an organization
   * Query params: accountId (required) - Organization account ID, projectSlug (required) - Foundation project slug
   */
  public async getTrainingEnrollments(req: Request, res: Response, next: NextFunction): Promise<void> {
    const startTime = logger.startOperation(req, 'get_training_enrollments');

    try {
      const accountId = getStringQueryParam(req, 'accountId');
      const projectSlug = getStringQueryParam(req, 'projectSlug');

      if (!accountId) {
        throw ServiceValidationError.forField('accountId', 'accountId query parameter is required', {
          operation: 'get_training_enrollments',
        });
      }

      if (!projectSlug) {
        throw ServiceValidationError.forField('projectSlug', 'projectSlug query parameter is required', {
          operation: 'get_training_enrollments',
        });
      }

      if (!SLUG_PATTERN.test(projectSlug)) {
        throw ServiceValidationError.forField('projectSlug', 'Invalid projectSlug format', {
          operation: 'get_training_enrollments',
        });
      }

      const response = await this.organizationService.getTrainingEnrollments(accountId, projectSlug);

      logger.success(req, 'get_training_enrollments', startTime, {
        account_id: accountId,
        project_slug: projectSlug,
        total_enrollments: response.totalEnrollments,
        daily_data_points: response.dailyData.length,
      });

      res.json(response);
    } catch (error) {
      next(error);
    }
  }

  /**
   * GET /api/analytics/event-attendance-monthly
   * Get event attendance monthly data for an organization with cumulative trends
   * Query params: accountId (required) - Organization account ID, foundationSlug (required) - Foundation slug
   */
  public async getEventAttendanceMonthly(req: Request, res: Response, next: NextFunction): Promise<void> {
    const startTime = logger.startOperation(req, 'get_event_attendance_monthly');

    try {
      const accountId = getStringQueryParam(req, 'accountId');
      const foundationSlug = getStringQueryParam(req, 'foundationSlug');

      if (!accountId) {
        throw ServiceValidationError.forField('accountId', 'accountId query parameter is required', {
          operation: 'get_event_attendance_monthly',
        });
      }

      if (!foundationSlug) {
        throw ServiceValidationError.forField('foundationSlug', 'foundationSlug query parameter is required', {
          operation: 'get_event_attendance_monthly',
        });
      }

      if (!SLUG_PATTERN.test(foundationSlug)) {
        throw ServiceValidationError.forField('foundationSlug', 'Invalid foundationSlug format', {
          operation: 'get_event_attendance_monthly',
        });
      }

      const response = await this.organizationService.getEventAttendanceMonthly(accountId, foundationSlug);

      logger.success(req, 'get_event_attendance_monthly', startTime, {
        account_id: accountId,
        foundation_slug: foundationSlug,
        total_attended: response.totalAttended,
        total_speakers: response.totalSpeakers,
        monthly_data_points: response.monthlyLabels.length,
      });

      res.json(response);
    } catch (error) {
      next(error);
    }
  }

  /**
   * GET /api/analytics/project-issues-resolution
   * Get project issues resolution data (opened vs closed issues) from Snowflake
   * Query params: slug (required), entityType (required)
   *   */
  public async getProjectIssuesResolution(req: Request, res: Response, next: NextFunction): Promise<void> {
    const startTime = logger.startOperation(req, 'get_project_issues_resolution');

    try {
      const slug = getStringQueryParam(req, 'slug');
      const entityType = parseEntityType(req, 'get_project_issues_resolution');

      if (!slug) {
        throw ServiceValidationError.forField('slug', 'slug query parameter is required', {
          operation: 'get_project_issues_resolution',
        });
      }

      if (!SLUG_PATTERN.test(slug)) {
        throw ServiceValidationError.forField('slug', 'Invalid slug format', {
          operation: 'get_project_issues_resolution',
        });
      }

      const response = await this.projectService.getProjectIssuesResolution(slug, entityType);

      logger.success(req, 'get_project_issues_resolution', startTime, {
        slug,
        entity_type: entityType,
        total_days: response.totalDays,
        total_opened: response.totalOpenedIssues,
        total_closed: response.totalClosedIssues,
        resolution_rate: response.resolutionRatePct,
        median_days_to_close: response.medianDaysToClose,
      });

      res.json(response);
    } catch (error) {
      next(error);
    }
  }

  /**
   * GET /api/analytics/project-pull-requests-weekly
   * Get project pull requests weekly data (merge velocity) from Snowflake
   * Query params: slug (required), entityType (required)
   *   */
  public async getProjectPullRequestsWeekly(req: Request, res: Response, next: NextFunction): Promise<void> {
    const startTime = logger.startOperation(req, 'get_project_pull_requests_weekly');

    try {
      const slug = getStringQueryParam(req, 'slug');
      const entityType = parseEntityType(req, 'get_project_pull_requests_weekly');

      if (!slug) {
        throw ServiceValidationError.forField('slug', 'slug query parameter is required', {
          operation: 'get_project_pull_requests_weekly',
        });
      }

      if (!SLUG_PATTERN.test(slug)) {
        throw ServiceValidationError.forField('slug', 'Invalid slug format', {
          operation: 'get_project_pull_requests_weekly',
        });
      }

      const response = await this.projectService.getProjectPullRequestsWeekly(slug, entityType);

      logger.success(req, 'get_project_pull_requests_weekly', startTime, {
        slug,
        entity_type: entityType,
        total_weeks: response.totalWeeks,
        total_merged_prs: response.totalMergedPRs,
        avg_merge_time: response.avgMergeTime,
      });

      res.json(response);
    } catch (error) {
      next(error);
    }
  }

  /**
   * GET /api/analytics/contributors-mentored
   * Get contributors mentored weekly data from Snowflake
   * Query params: slug (required) - Foundation slug for filtering
   */
  public async getContributorsMentored(req: Request, res: Response, next: NextFunction): Promise<void> {
    const startTime = logger.startOperation(req, 'get_contributors_mentored');

    try {
      const slug = getStringQueryParam(req, 'slug');

      if (!slug) {
        throw ServiceValidationError.forField('slug', 'slug query parameter is required', {
          operation: 'get_contributors_mentored',
        });
      }

      if (!SLUG_PATTERN.test(slug)) {
        throw ServiceValidationError.forField('slug', 'Invalid slug format', {
          operation: 'get_contributors_mentored',
        });
      }

      const response = await this.projectService.getContributorsMentored(slug);

      logger.success(req, 'get_contributors_mentored', startTime, {
        slug,
        total_mentored: response.totalMentored,
        avg_weekly_new: response.avgWeeklyNew,
        total_weeks: response.totalWeeks,
      });

      res.json(response);
    } catch (error) {
      next(error);
    }
  }

  /**
   * GET /api/analytics/unique-contributors-weekly
   * Get unique contributors weekly data from Snowflake
   * Query params: slug (required), entityType (required)
   */
  public async getUniqueContributorsWeekly(req: Request, res: Response, next: NextFunction): Promise<void> {
    const startTime = logger.startOperation(req, 'get_unique_contributors_weekly');

    try {
      const slug = getStringQueryParam(req, 'slug');
      const entityType = parseEntityType(req, 'get_unique_contributors_weekly');

      if (!slug) {
        throw ServiceValidationError.forField('slug', 'slug query parameter is required', {
          operation: 'get_unique_contributors_weekly',
        });
      }

      if (!SLUG_PATTERN.test(slug)) {
        throw ServiceValidationError.forField('slug', 'Invalid slug format', {
          operation: 'get_unique_contributors_weekly',
        });
      }

      const response = await this.projectService.getUniqueContributorsWeekly(slug, entityType);

      logger.success(req, 'get_unique_contributors_weekly', startTime, {
        slug,
        entity_type: entityType,
        total_weeks: response.totalWeeks,
        total_unique: response.totalUniqueContributors,
        avg_unique: response.avgUniqueContributors,
      });

      res.json(response);
    } catch (error) {
      next(error);
    }
  }

  /**
   * GET /api/analytics/foundation-total-projects
   * Get total projects count for a foundation from Snowflake
   * Query params: foundationSlug (required)
   */
  public async getFoundationTotalProjects(req: Request, res: Response, next: NextFunction): Promise<void> {
    const startTime = logger.startOperation(req, 'get_foundation_total_projects');

    try {
      const foundationSlug = getStringQueryParam(req, 'foundationSlug');

      if (!foundationSlug) {
        throw ServiceValidationError.forField('foundationSlug', 'foundationSlug query parameter is required', {
          operation: 'get_foundation_total_projects',
        });
      }

      if (!SLUG_PATTERN.test(foundationSlug)) {
        throw ServiceValidationError.forField('foundationSlug', 'Invalid foundationSlug format', {
          operation: 'get_foundation_total_projects',
        });
      }

      const response = await this.projectService.getFoundationTotalProjects(foundationSlug);

      logger.success(req, 'get_foundation_total_projects', startTime, {
        foundation_slug: foundationSlug,
        total_projects: response.totalProjects,
        monthly_data_points: response.monthlyData.length,
      });

      res.json(response);
    } catch (error) {
      next(error);
    }
  }

  /**
   * GET /api/analytics/foundation-projects-detail
   * Get per-project detail rows for the total projects drill-down drawer
   * Query params: foundationSlug (required)
   */
  public async getFoundationProjectsDetail(req: Request, res: Response, next: NextFunction): Promise<void> {
    const startTime = logger.startOperation(req, 'get_foundation_projects_detail');

    try {
      const foundationSlug = getStringQueryParam(req, 'foundationSlug');

      if (!foundationSlug) {
        throw ServiceValidationError.forField('foundationSlug', 'foundationSlug query parameter is required', {
          operation: 'get_foundation_projects_detail',
        });
      }

      if (!SLUG_PATTERN.test(foundationSlug)) {
        throw ServiceValidationError.forField('foundationSlug', 'Invalid foundationSlug format', {
          operation: 'get_foundation_projects_detail',
        });
      }

      const response = await this.projectService.getFoundationProjectsDetail(foundationSlug);

      logger.success(req, 'get_foundation_projects_detail', startTime, {
        foundation_slug: foundationSlug,
        total_count: response.totalCount,
      });

      res.json(response);
    } catch (error) {
      next(error);
    }
  }

  /**
   * GET /api/analytics/foundation-projects-detail-grouped
   * Get per-project detail rows for the Foundation Projects page, grouped by foundation and every
   * nested sub-foundation discovered beneath it (GH-1607).
   * Query params: foundationSlug (required)
   */
  public async getFoundationProjectsDetailGrouped(req: Request, res: Response, next: NextFunction): Promise<void> {
    const startTime = logger.startOperation(req, 'get_foundation_projects_detail_grouped');

    try {
      const foundationSlug = getStringQueryParam(req, 'foundationSlug');

      if (!foundationSlug) {
        throw ServiceValidationError.forField('foundationSlug', 'foundationSlug query parameter is required', {
          operation: 'get_foundation_projects_detail_grouped',
        });
      }

      if (!SLUG_PATTERN.test(foundationSlug)) {
        throw ServiceValidationError.forField('foundationSlug', 'Invalid foundationSlug format', {
          operation: 'get_foundation_projects_detail_grouped',
        });
      }

      const response = await this.projectService.getFoundationProjectsDetailGrouped(req, foundationSlug);

      logger.success(req, 'get_foundation_projects_detail_grouped', startTime, {
        foundation_slug: foundationSlug,
        group_count: response.groups.length,
        total_count: response.totalCount,
      });

      res.json(response);
    } catch (error) {
      next(error);
    }
  }

  /**
   * GET /api/analytics/foundation-projects-lifecycle-distribution
   * Get lifecycle stage distribution for the total projects drill-down drawer
   * Query params: foundationSlug (required)
   */
  public async getFoundationProjectsLifecycleDistribution(req: Request, res: Response, next: NextFunction): Promise<void> {
    const startTime = logger.startOperation(req, 'get_foundation_projects_lifecycle_distribution');

    try {
      const foundationSlug = getStringQueryParam(req, 'foundationSlug');

      if (!foundationSlug) {
        throw ServiceValidationError.forField('foundationSlug', 'foundationSlug query parameter is required', {
          operation: 'get_foundation_projects_lifecycle_distribution',
        });
      }

      if (!SLUG_PATTERN.test(foundationSlug)) {
        throw ServiceValidationError.forField('foundationSlug', 'Invalid foundationSlug format', {
          operation: 'get_foundation_projects_lifecycle_distribution',
        });
      }

      const response = await this.projectService.getFoundationProjectsLifecycleDistribution(foundationSlug);

      logger.success(req, 'get_foundation_projects_lifecycle_distribution', startTime, {
        foundation_slug: foundationSlug,
        stage_count: response.distribution.length,
      });

      res.json(response);
    } catch (error) {
      next(error);
    }
  }

  /**
   * GET /api/analytics/foundation-total-members
   * Get total members count for a foundation from Snowflake
   * Query params: foundationSlug (required)
   */
  public async getFoundationTotalMembers(req: Request, res: Response, next: NextFunction): Promise<void> {
    const startTime = logger.startOperation(req, 'get_foundation_total_members');

    try {
      const foundationSlug = getStringQueryParam(req, 'foundationSlug');

      if (!foundationSlug) {
        throw ServiceValidationError.forField('foundationSlug', 'foundationSlug query parameter is required', {
          operation: 'get_foundation_total_members',
        });
      }

      if (!SLUG_PATTERN.test(foundationSlug)) {
        throw ServiceValidationError.forField('foundationSlug', 'Invalid foundationSlug format', {
          operation: 'get_foundation_total_members',
        });
      }

      const response = await this.projectService.getFoundationTotalMembers(foundationSlug);

      logger.success(req, 'get_foundation_total_members', startTime, {
        foundation_slug: foundationSlug,
        total_members: response.totalMembers,
        monthly_data_points: response.monthlyData.length,
      });

      res.json(response);
    } catch (error) {
      next(error);
    }
  }

  /**
   * GET /api/analytics/foundation-active-contributors-monthly
   * Get monthly average active contributors for a foundation (last 12 months)
   * Query params: foundationSlug (required)
   */
  public async getFoundationActiveContributorsMonthly(req: Request, res: Response, next: NextFunction): Promise<void> {
    const startTime = logger.startOperation(req, 'get_foundation_active_contributors_monthly');

    try {
      const foundationSlug = getStringQueryParam(req, 'foundationSlug');

      if (!foundationSlug) {
        throw ServiceValidationError.forField('foundationSlug', 'foundationSlug query parameter is required', {
          operation: 'get_foundation_active_contributors_monthly',
        });
      }

      if (!SLUG_PATTERN.test(foundationSlug)) {
        throw ServiceValidationError.forField('foundationSlug', 'Invalid foundationSlug format', {
          operation: 'get_foundation_active_contributors_monthly',
        });
      }

      const response = await this.projectService.getFoundationActiveContributorsMonthly(foundationSlug);

      logger.success(req, 'get_foundation_active_contributors_monthly', startTime, {
        foundation_slug: foundationSlug,
        monthly_data_points: response.monthlyData.length,
      });

      res.json(response);
    } catch (error) {
      next(error);
    }
  }

  /**
   * GET /api/analytics/foundation-active-contributors-monthly-distinct
   * Get monthly DISTINCT active contributors for a foundation (last 12 months)
   * Query params: foundationSlug (required)
   */
  public async getFoundationActiveContributorsMonthlyDistinct(req: Request, res: Response, next: NextFunction): Promise<void> {
    const startTime = logger.startOperation(req, 'get_foundation_active_contributors_monthly_distinct');

    try {
      const foundationSlug = getStringQueryParam(req, 'foundationSlug');

      if (!foundationSlug) {
        throw ServiceValidationError.forField('foundationSlug', 'foundationSlug query parameter is required', {
          operation: 'get_foundation_active_contributors_monthly_distinct',
        });
      }

      if (!SLUG_PATTERN.test(foundationSlug)) {
        throw ServiceValidationError.forField('foundationSlug', 'Invalid foundationSlug format', {
          operation: 'get_foundation_active_contributors_monthly_distinct',
        });
      }

      const response = await this.projectService.getFoundationActiveContributorsMonthlyDistinct(foundationSlug);

      logger.success(req, 'get_foundation_active_contributors_monthly_distinct', startTime, {
        foundation_slug: foundationSlug,
        monthly_data_points: response.monthlyData.length,
      });

      res.json(response);
    } catch (error) {
      next(error);
    }
  }

  /**
   * GET /api/analytics/foundation-contributors-distribution
   * Get contributor distribution by percentile band for a foundation
   * Query params: foundationSlug (required)
   */
  public async getFoundationContributorsDistribution(req: Request, res: Response, next: NextFunction): Promise<void> {
    const startTime = logger.startOperation(req, 'get_foundation_contributors_distribution');

    try {
      const foundationSlug = getStringQueryParam(req, 'foundationSlug');

      if (!foundationSlug) {
        throw ServiceValidationError.forField('foundationSlug', 'foundationSlug query parameter is required', {
          operation: 'get_foundation_contributors_distribution',
        });
      }

      if (!SLUG_PATTERN.test(foundationSlug)) {
        throw ServiceValidationError.forField('foundationSlug', 'Invalid foundationSlug format', {
          operation: 'get_foundation_contributors_distribution',
        });
      }

      const response = await this.projectService.getFoundationContributorsDistribution(foundationSlug);

      logger.success(req, 'get_foundation_contributors_distribution', startTime, {
        foundation_slug: foundationSlug,
        band_count: response.distribution.length,
      });

      res.json(response);
    } catch (error) {
      next(error);
    }
  }

  /**
   * GET /api/analytics/foundation-software-value
   * Get foundation software value and top projects from Snowflake
   * Query params: foundationSlug (required)
   */
  public async getFoundationSoftwareValue(req: Request, res: Response, next: NextFunction): Promise<void> {
    const startTime = logger.startOperation(req, 'get_foundation_software_value');

    try {
      const foundationSlug = getStringQueryParam(req, 'foundationSlug');

      if (!foundationSlug) {
        throw ServiceValidationError.forField('foundationSlug', 'foundationSlug query parameter is required', {
          operation: 'get_foundation_software_value',
        });
      }

      if (!SLUG_PATTERN.test(foundationSlug)) {
        throw ServiceValidationError.forField('foundationSlug', 'Invalid foundationSlug format', {
          operation: 'get_foundation_software_value',
        });
      }

      const response = await this.projectService.getFoundationSoftwareValue(foundationSlug);

      logger.success(req, 'get_foundation_software_value', startTime, {
        foundation_slug: foundationSlug,
        total_value_millions: response.totalValue,
        top_projects_count: response.topProjects.length,
      });

      res.json(response);
    } catch (error) {
      next(error);
    }
  }

  /**
   * GET /api/analytics/foundation-value-concentration
   * Get foundation value concentration data from Snowflake
   * Query params: foundationSlug (required)
   */
  public async getFoundationValueConcentration(req: Request, res: Response, next: NextFunction): Promise<void> {
    const startTime = logger.startOperation(req, 'get_foundation_value_concentration');

    try {
      const foundationSlug = getStringQueryParam(req, 'foundationSlug');

      if (!foundationSlug) {
        throw ServiceValidationError.forField('foundationSlug', 'foundationSlug query parameter is required', {
          operation: 'get_foundation_value_concentration',
        });
      }

      if (!SLUG_PATTERN.test(foundationSlug)) {
        throw ServiceValidationError.forField('foundationSlug', 'Invalid foundationSlug format', {
          operation: 'get_foundation_value_concentration',
        });
      }

      const response = await this.projectService.getFoundationValueConcentration(foundationSlug);

      logger.success(req, 'get_foundation_value_concentration', startTime, {
        foundation_slug: foundationSlug,
        total_value_millions: response.totalValue,
        total_projects: response.totalProjectsCount,
      });

      res.json(response);
    } catch (error) {
      next(error);
    }
  }

  /**
   * GET /api/analytics/foundation-maintainers
   * Get foundation maintainers data from Snowflake
   * Query params: foundationSlug (required)
   */
  public async getFoundationMaintainers(req: Request, res: Response, next: NextFunction): Promise<void> {
    const startTime = logger.startOperation(req, 'get_foundation_maintainers');

    try {
      const foundationSlug = getStringQueryParam(req, 'foundationSlug');

      if (!foundationSlug) {
        throw ServiceValidationError.forField('foundationSlug', 'foundationSlug query parameter is required', {
          operation: 'get_foundation_maintainers',
        });
      }

      if (!SLUG_PATTERN.test(foundationSlug)) {
        throw ServiceValidationError.forField('foundationSlug', 'Invalid foundationSlug format', {
          operation: 'get_foundation_maintainers',
        });
      }

      const response = await this.projectService.getFoundationMaintainers(foundationSlug);

      logger.success(req, 'get_foundation_maintainers', startTime, {
        foundation_slug: foundationSlug,
        current_maintainers: response.currentMaintainers,
        as_of_date: response.asOfDate,
        trend_data_points: response.trendData.length,
      });

      res.json(response);
    } catch (error) {
      next(error);
    }
  }

  /**
   * GET /api/analytics/foundation-maintainers-monthly
   * Get monthly maintainer counts for a foundation (last 12 months, all repos)
   * Query params: foundationSlug (required)
   */
  public async getFoundationMaintainersMonthly(req: Request, res: Response, next: NextFunction): Promise<void> {
    const startTime = logger.startOperation(req, 'get_foundation_maintainers_monthly');

    try {
      const foundationSlug = getStringQueryParam(req, 'foundationSlug');

      if (!foundationSlug) {
        throw ServiceValidationError.forField('foundationSlug', 'foundationSlug query parameter is required', {
          operation: 'get_foundation_maintainers_monthly',
        });
      }

      if (!SLUG_PATTERN.test(foundationSlug)) {
        throw ServiceValidationError.forField('foundationSlug', 'Invalid foundationSlug format', {
          operation: 'get_foundation_maintainers_monthly',
        });
      }

      const response = await this.projectService.getFoundationMaintainersMonthly(foundationSlug);

      logger.success(req, 'get_foundation_maintainers_monthly', startTime, {
        foundation_slug: foundationSlug,
        month_count: response.monthlyData.length,
      });

      res.json(response);
    } catch (error) {
      next(error);
    }
  }

  /**
   * GET /api/analytics/foundation-maintainers-distribution
   * Get maintainer contribution distribution by percentile band for a foundation
   * Query params: foundationSlug (required)
   */
  public async getFoundationMaintainersDistribution(req: Request, res: Response, next: NextFunction): Promise<void> {
    const startTime = logger.startOperation(req, 'get_foundation_maintainers_distribution');

    try {
      const foundationSlug = getStringQueryParam(req, 'foundationSlug');

      if (!foundationSlug) {
        throw ServiceValidationError.forField('foundationSlug', 'foundationSlug query parameter is required', {
          operation: 'get_foundation_maintainers_distribution',
        });
      }

      if (!SLUG_PATTERN.test(foundationSlug)) {
        throw ServiceValidationError.forField('foundationSlug', 'Invalid foundationSlug format', {
          operation: 'get_foundation_maintainers_distribution',
        });
      }

      const response = await this.projectService.getFoundationMaintainersDistribution(foundationSlug);

      logger.success(req, 'get_foundation_maintainers_distribution', startTime, {
        foundation_slug: foundationSlug,
        band_count: response.distribution.length,
      });

      res.json(response);
    } catch (error) {
      next(error);
    }
  }

  /**
   * GET /api/analytics/foundation-events-quarterly
   * Get quarterly event counts for a foundation (last 8 quarters)
   * Query params: foundationSlug (required)
   */
  public async getFoundationEventsQuarterly(req: Request, res: Response, next: NextFunction): Promise<void> {
    const startTime = logger.startOperation(req, 'get_foundation_events_quarterly');

    try {
      const foundationSlug = getStringQueryParam(req, 'foundationSlug');

      if (!foundationSlug) {
        throw ServiceValidationError.forField('foundationSlug', 'foundationSlug query parameter is required', {
          operation: 'get_foundation_events_quarterly',
        });
      }

      if (!SLUG_PATTERN.test(foundationSlug)) {
        throw ServiceValidationError.forField('foundationSlug', 'Invalid foundationSlug format', {
          operation: 'get_foundation_events_quarterly',
        });
      }

      const response = await this.projectService.getFoundationEventsQuarterly(foundationSlug);

      logger.success(req, 'get_foundation_events_quarterly', startTime, {
        foundation_slug: foundationSlug,
        quarter_count: response.quarterlyData.length,
      });

      res.json(response);
    } catch (error) {
      next(error);
    }
  }

  /**
   * GET /api/analytics/foundation-events-attendance-distribution
   * Get event distribution by attendance size bucket for a foundation
   * Query params: foundationSlug (required)
   */
  public async getFoundationEventsAttendanceDistribution(req: Request, res: Response, next: NextFunction): Promise<void> {
    const startTime = logger.startOperation(req, 'get_foundation_events_attendance_distribution');

    try {
      const foundationSlug = getStringQueryParam(req, 'foundationSlug');

      if (!foundationSlug) {
        throw ServiceValidationError.forField('foundationSlug', 'foundationSlug query parameter is required', {
          operation: 'get_foundation_events_attendance_distribution',
        });
      }

      if (!SLUG_PATTERN.test(foundationSlug)) {
        throw ServiceValidationError.forField('foundationSlug', 'Invalid foundationSlug format', {
          operation: 'get_foundation_events_attendance_distribution',
        });
      }

      const response = await this.projectService.getFoundationEventsAttendanceDistribution(foundationSlug);

      logger.success(req, 'get_foundation_events_attendance_distribution', startTime, {
        foundation_slug: foundationSlug,
        bucket_count: response.distribution.length,
      });

      res.json(response);
    } catch (error) {
      next(error);
    }
  }

  /**
   * GET /api/analytics/foundation-health-score-distribution
   * Get foundation health score distribution from Snowflake
   * Query params: foundationSlug (required)
   */
  public async getFoundationHealthScoreDistribution(req: Request, res: Response, next: NextFunction): Promise<void> {
    const startTime = logger.startOperation(req, 'get_foundation_health_score_distribution');

    try {
      const foundationSlug = getStringQueryParam(req, 'foundationSlug');

      if (!foundationSlug) {
        throw ServiceValidationError.forField('foundationSlug', 'foundationSlug query parameter is required', {
          operation: 'get_foundation_health_score_distribution',
        });
      }

      if (!SLUG_PATTERN.test(foundationSlug)) {
        throw ServiceValidationError.forField('foundationSlug', 'Invalid foundationSlug format', {
          operation: 'get_foundation_health_score_distribution',
        });
      }

      const response = await this.projectService.getFoundationHealthScoreDistribution(foundationSlug);

      const totalProjects = Object.values(response).reduce((sum, count) => sum + count, 0);

      logger.success(req, 'get_foundation_health_score_distribution', startTime, {
        foundation_slug: foundationSlug,
        total_projects: totalProjects,
        excellent: response.excellent,
        healthy: response.healthy,
        fair: response.fair,
        concerning: response.concerning,
        critical: response.critical,
      });

      res.json(response);
    } catch (error) {
      next(error);
    }
  }

  /**
   * GET /api/analytics/company-bus-factor
   * Get company bus factor data for a foundation
   * Query params: foundationSlug (required)
   */
  public async getCompanyBusFactor(req: Request, res: Response, next: NextFunction): Promise<void> {
    const startTime = logger.startOperation(req, 'get_company_bus_factor');

    try {
      const foundationSlug = getStringQueryParam(req, 'foundationSlug');

      if (!foundationSlug) {
        throw ServiceValidationError.forField('foundationSlug', 'foundationSlug query parameter is required', {
          operation: 'get_company_bus_factor',
        });
      }

      if (!SLUG_PATTERN.test(foundationSlug)) {
        throw ServiceValidationError.forField('foundationSlug', 'Invalid foundationSlug format', {
          operation: 'get_company_bus_factor',
        });
      }

      const response = await this.organizationService.getCompanyBusFactor(foundationSlug);

      logger.success(req, 'get_company_bus_factor', startTime, {
        foundation_slug: foundationSlug,
        top_companies_count: response.topCompaniesCount,
        top_companies_percentage: response.topCompaniesPercentage,
      });

      res.json(response);
    } catch (error) {
      next(error);
    }
  }

  /**
   * GET /api/analytics/health-metrics-daily
   * Get health metrics daily data from Snowflake
   * Query params: slug (required), entityType (required)
   */
  public async getHealthMetricsDaily(req: Request, res: Response, next: NextFunction): Promise<void> {
    const startTime = logger.startOperation(req, 'get_health_metrics_daily');

    try {
      const slug = getStringQueryParam(req, 'slug');
      const entityType = parseEntityType(req, 'get_health_metrics_daily');

      if (!slug) {
        throw ServiceValidationError.forField('slug', 'slug query parameter is required', {
          operation: 'get_health_metrics_daily',
        });
      }

      if (!SLUG_PATTERN.test(slug)) {
        throw ServiceValidationError.forField('slug', 'Invalid slug format', {
          operation: 'get_health_metrics_daily',
        });
      }

      const response = await this.projectService.getHealthMetricsDaily(slug, entityType);

      logger.success(req, 'get_health_metrics_daily', startTime, {
        slug,
        entity_type: entityType,
        total_days: response.totalDays,
        current_avg_health_score: response.currentAvgHealthScore,
      });

      res.json(response);
    } catch (error) {
      next(error);
    }
  }

  /**
   * GET /api/analytics/unique-contributors-daily
   * Get unique contributors daily data from Snowflake
   * Query params: slug (required), entityType (required)
   */
  public async getUniqueContributorsDaily(req: Request, res: Response, next: NextFunction): Promise<void> {
    const startTime = logger.startOperation(req, 'get_unique_contributors_daily');

    try {
      const slug = getStringQueryParam(req, 'slug');
      const entityType = parseEntityType(req, 'get_unique_contributors_daily');

      if (!slug) {
        throw ServiceValidationError.forField('slug', 'slug query parameter is required', {
          operation: 'get_unique_contributors_daily',
        });
      }

      if (!SLUG_PATTERN.test(slug)) {
        throw ServiceValidationError.forField('slug', 'Invalid slug format', {
          operation: 'get_unique_contributors_daily',
        });
      }

      const response = await this.projectService.getUniqueContributorsDaily(slug, entityType);

      logger.success(req, 'get_unique_contributors_daily', startTime, {
        slug,
        entity_type: entityType,
        total_days: response.totalDays,
        avg_contributors: response.avgContributors,
      });

      res.json(response);
    } catch (error) {
      next(error);
    }
  }

  /**
   * GET /api/analytics/health-events-monthly
   * Get health events monthly data from Snowflake
   * Query params: slug (required), entityType (required)
   */
  public async getHealthEventsMonthly(req: Request, res: Response, next: NextFunction): Promise<void> {
    const startTime = logger.startOperation(req, 'get_health_events_monthly');

    try {
      const slug = getStringQueryParam(req, 'slug');
      const entityType = parseEntityType(req, 'get_health_events_monthly');

      if (!slug) {
        throw ServiceValidationError.forField('slug', 'slug query parameter is required', {
          operation: 'get_health_events_monthly',
        });
      }

      if (!SLUG_PATTERN.test(slug)) {
        throw ServiceValidationError.forField('slug', 'Invalid slug format', {
          operation: 'get_health_events_monthly',
        });
      }

      const response = await this.projectService.getHealthEventsMonthly(slug, entityType);

      logger.success(req, 'get_health_events_monthly', startTime, {
        slug,
        entity_type: entityType,
        total_months: response.totalMonths,
        total_events: response.totalEvents,
      });

      res.json(response);
    } catch (error) {
      next(error);
    }
  }

  /**
   * GET /api/analytics/code-commits-daily
   * Get code commits daily data from Snowflake
   * Query params: slug (required), entityType (required)
   */
  public async getCodeCommitsDaily(req: Request, res: Response, next: NextFunction): Promise<void> {
    const startTime = logger.startOperation(req, 'get_code_commits_daily');

    try {
      const slug = getStringQueryParam(req, 'slug');
      const entityType = parseEntityType(req, 'get_code_commits_daily');

      if (!slug) {
        throw ServiceValidationError.forField('slug', 'slug query parameter is required', {
          operation: 'get_code_commits_daily',
        });
      }

      if (!SLUG_PATTERN.test(slug)) {
        throw ServiceValidationError.forField('slug', 'Invalid slug format', {
          operation: 'get_code_commits_daily',
        });
      }

      const response = await this.projectService.getCodeCommitsDaily(slug, entityType);

      logger.success(req, 'get_code_commits_daily', startTime, {
        slug,
        entity_type: entityType,
        total_days: response.totalDays,
        total_commits: response.totalCommits,
      });

      res.json(response);
    } catch (error) {
      next(error);
    }
  }

  /**
   * GET /api/analytics/org-contributors-monthly
   * Get monthly unique contributor trend for an organization within a foundation
   * Query params: accountId (required), foundationSlug (required)
   */
  public async getOrgContributorsMonthly(req: Request, res: Response, next: NextFunction): Promise<void> {
    const startTime = logger.startOperation(req, 'get_org_contributors_monthly');

    try {
      const accountId = getStringQueryParam(req, 'accountId');
      const foundationSlug = getStringQueryParam(req, 'foundationSlug');

      if (!accountId) {
        throw ServiceValidationError.forField('accountId', 'accountId query parameter is required', {
          operation: 'get_org_contributors_monthly',
        });
      }

      if (!foundationSlug) {
        throw ServiceValidationError.forField('foundationSlug', 'foundationSlug query parameter is required', {
          operation: 'get_org_contributors_monthly',
        });
      }

      if (!SLUG_PATTERN.test(foundationSlug)) {
        throw ServiceValidationError.forField('foundationSlug', 'Invalid foundationSlug format', {
          operation: 'get_org_contributors_monthly',
        });
      }

      const response = await this.organizationService.getOrgContributorsMonthly(accountId, foundationSlug);

      logger.success(req, 'get_org_contributors_monthly', startTime, {
        account_id: accountId,
        foundation_slug: foundationSlug,
        monthly_data_points: response.monthlyData.length,
        total_contributors: response.totalContributors,
      });

      res.json(response);
    } catch (error) {
      next(error);
    }
  }

  /**
   * GET /api/analytics/org-contributors-project-distribution
   * Get top 5 project contributor distribution for an organization within a foundation
   * Query params: accountId (required), foundationSlug (required)
   */
  public async getOrgContributorsProjectDistribution(req: Request, res: Response, next: NextFunction): Promise<void> {
    const startTime = logger.startOperation(req, 'get_org_contributors_project_distribution');

    try {
      const accountId = getStringQueryParam(req, 'accountId');
      const foundationSlug = getStringQueryParam(req, 'foundationSlug');

      if (!accountId) {
        throw ServiceValidationError.forField('accountId', 'accountId query parameter is required', {
          operation: 'get_org_contributors_project_distribution',
        });
      }

      if (!foundationSlug) {
        throw ServiceValidationError.forField('foundationSlug', 'foundationSlug query parameter is required', {
          operation: 'get_org_contributors_project_distribution',
        });
      }

      if (!SLUG_PATTERN.test(foundationSlug)) {
        throw ServiceValidationError.forField('foundationSlug', 'Invalid foundationSlug format', {
          operation: 'get_org_contributors_project_distribution',
        });
      }

      const response = await this.organizationService.getOrgContributorsProjectDistribution(accountId, foundationSlug);

      logger.success(req, 'get_org_contributors_project_distribution', startTime, {
        account_id: accountId,
        foundation_slug: foundationSlug,
        project_count: response.projects.length,
      });

      res.json(response);
    } catch (error) {
      next(error);
    }
  }

  /**
   * GET /api/analytics/org-maintainers-monthly
   * Get monthly active maintainer trend for an organization within a foundation
   * Query params: accountId (required), foundationSlug (required)
   */
  public async getOrgMaintainersMonthly(req: Request, res: Response, next: NextFunction): Promise<void> {
    const startTime = logger.startOperation(req, 'get_org_maintainers_monthly');

    try {
      const accountId = getStringQueryParam(req, 'accountId');
      const foundationSlug = getStringQueryParam(req, 'foundationSlug');

      if (!accountId) {
        throw ServiceValidationError.forField('accountId', 'accountId query parameter is required', {
          operation: 'get_org_maintainers_monthly',
        });
      }

      if (!foundationSlug) {
        throw ServiceValidationError.forField('foundationSlug', 'foundationSlug query parameter is required', {
          operation: 'get_org_maintainers_monthly',
        });
      }

      if (!SLUG_PATTERN.test(foundationSlug)) {
        throw ServiceValidationError.forField('foundationSlug', 'Invalid foundationSlug format', {
          operation: 'get_org_maintainers_monthly',
        });
      }

      const response = await this.organizationService.getOrgMaintainersMonthly(accountId, foundationSlug);

      logger.success(req, 'get_org_maintainers_monthly', startTime, {
        account_id: accountId,
        foundation_slug: foundationSlug,
        monthly_data_points: response.monthlyData.length,
        total_maintainers: response.totalMaintainers,
      });

      res.json(response);
    } catch (error) {
      next(error);
    }
  }

  /**
   * GET /api/analytics/org-maintainers-distribution
   * Get top 5 project maintainer distribution for an organization within a foundation
   * Query params: accountId (required), foundationSlug (required)
   */
  public async getOrgMaintainersDistribution(req: Request, res: Response, next: NextFunction): Promise<void> {
    const startTime = logger.startOperation(req, 'get_org_maintainers_distribution');

    try {
      const accountId = getStringQueryParam(req, 'accountId');
      const foundationSlug = getStringQueryParam(req, 'foundationSlug');

      if (!accountId) {
        throw ServiceValidationError.forField('accountId', 'accountId query parameter is required', {
          operation: 'get_org_maintainers_distribution',
        });
      }

      if (!foundationSlug) {
        throw ServiceValidationError.forField('foundationSlug', 'foundationSlug query parameter is required', {
          operation: 'get_org_maintainers_distribution',
        });
      }

      if (!SLUG_PATTERN.test(foundationSlug)) {
        throw ServiceValidationError.forField('foundationSlug', 'Invalid foundationSlug format', {
          operation: 'get_org_maintainers_distribution',
        });
      }

      const response = await this.organizationService.getOrgMaintainersDistribution(accountId, foundationSlug);

      logger.success(req, 'get_org_maintainers_distribution', startTime, {
        account_id: accountId,
        foundation_slug: foundationSlug,
        project_count: response.projects.length,
      });

      res.json(response);
    } catch (error) {
      next(error);
    }
  }

  /**
   * GET /api/analytics/org-maintainers-key-members
   * Get key maintainer members for an organization within a foundation
   * Query params: accountId (required), foundationSlug (required)
   */
  public async getOrgMaintainersKeyMembers(req: Request, res: Response, next: NextFunction): Promise<void> {
    const startTime = logger.startOperation(req, 'get_org_maintainers_key_members');

    try {
      const accountId = getStringQueryParam(req, 'accountId');
      const foundationSlug = getStringQueryParam(req, 'foundationSlug');

      if (!accountId) {
        throw ServiceValidationError.forField('accountId', 'accountId query parameter is required', {
          operation: 'get_org_maintainers_key_members',
        });
      }

      if (!foundationSlug) {
        throw ServiceValidationError.forField('foundationSlug', 'foundationSlug query parameter is required', {
          operation: 'get_org_maintainers_key_members',
        });
      }

      if (!SLUG_PATTERN.test(foundationSlug)) {
        throw ServiceValidationError.forField('foundationSlug', 'Invalid foundationSlug format', {
          operation: 'get_org_maintainers_key_members',
        });
      }

      const response = await this.organizationService.getOrgMaintainersKeyMembers(accountId, foundationSlug);

      logger.success(req, 'get_org_maintainers_key_members', startTime, {
        account_id: accountId,
        foundation_slug: foundationSlug,
        member_count: response.members.length,
      });

      res.json(response);
    } catch (error) {
      next(error);
    }
  }

  /**
   * GET /api/analytics/org-event-attendees-monthly
   * Get monthly per-event-attendee counts for an organization within a foundation
   * Query params: accountId (required), foundationSlug (required)
   */
  public async getOrgEventAttendeesMonthly(req: Request, res: Response, next: NextFunction): Promise<void> {
    const startTime = logger.startOperation(req, 'get_org_event_attendees_monthly');

    try {
      const accountId = getStringQueryParam(req, 'accountId');
      const foundationSlug = getStringQueryParam(req, 'foundationSlug');

      if (!accountId) {
        throw ServiceValidationError.forField('accountId', 'accountId query parameter is required', {
          operation: 'get_org_event_attendees_monthly',
        });
      }

      if (!foundationSlug) {
        throw ServiceValidationError.forField('foundationSlug', 'foundationSlug query parameter is required', {
          operation: 'get_org_event_attendees_monthly',
        });
      }

      if (!SLUG_PATTERN.test(foundationSlug)) {
        throw ServiceValidationError.forField('foundationSlug', 'Invalid foundationSlug format', {
          operation: 'get_org_event_attendees_monthly',
        });
      }

      const response = await this.organizationService.getOrgEventAttendeesMonthly(accountId, foundationSlug);

      logger.success(req, 'get_org_event_attendees_monthly', startTime, {
        account_id: accountId,
        foundation_slug: foundationSlug,
        monthly_data_points: response.monthlyData.length,
        total_attendees: response.totalAttendees,
      });

      res.json(response);
    } catch (error) {
      next(error);
    }
  }

  /**
   * GET /api/analytics/org-event-speakers-monthly
   * Get monthly per-event-speaker counts for an organization within a foundation
   * Query params: accountId (required), foundationSlug (required)
   */
  public async getOrgEventSpeakersMonthly(req: Request, res: Response, next: NextFunction): Promise<void> {
    const startTime = logger.startOperation(req, 'get_org_event_speakers_monthly');

    try {
      const accountId = getStringQueryParam(req, 'accountId');
      const foundationSlug = getStringQueryParam(req, 'foundationSlug');

      if (!accountId) {
        throw ServiceValidationError.forField('accountId', 'accountId query parameter is required', {
          operation: 'get_org_event_speakers_monthly',
        });
      }

      if (!foundationSlug) {
        throw ServiceValidationError.forField('foundationSlug', 'foundationSlug query parameter is required', {
          operation: 'get_org_event_speakers_monthly',
        });
      }

      if (!SLUG_PATTERN.test(foundationSlug)) {
        throw ServiceValidationError.forField('foundationSlug', 'Invalid foundationSlug format', {
          operation: 'get_org_event_speakers_monthly',
        });
      }

      const response = await this.organizationService.getOrgEventSpeakersMonthly(accountId, foundationSlug);

      logger.success(req, 'get_org_event_speakers_monthly', startTime, {
        account_id: accountId,
        foundation_slug: foundationSlug,
        monthly_data_points: response.monthlyData.length,
        total_speakers: response.totalSpeakers,
      });

      res.json(response);
    } catch (error) {
      next(error);
    }
  }

  /**
   * GET /api/analytics/org-training-enrollments-monthly
   * Get monthly training enrollment counts for an organization within a foundation
   * Query params: accountId (required), foundationSlug (required)
   */
  public async getOrgTrainingEnrollmentsMonthly(req: Request, res: Response, next: NextFunction): Promise<void> {
    const startTime = logger.startOperation(req, 'get_org_training_enrollments_monthly');

    try {
      const accountId = getStringQueryParam(req, 'accountId');
      const foundationSlug = getStringQueryParam(req, 'foundationSlug');

      if (!accountId) {
        throw ServiceValidationError.forField('accountId', 'accountId query parameter is required', {
          operation: 'get_org_training_enrollments_monthly',
        });
      }

      if (!foundationSlug) {
        throw ServiceValidationError.forField('foundationSlug', 'foundationSlug query parameter is required', {
          operation: 'get_org_training_enrollments_monthly',
        });
      }

      if (!SLUG_PATTERN.test(foundationSlug)) {
        throw ServiceValidationError.forField('foundationSlug', 'Invalid foundationSlug format', {
          operation: 'get_org_training_enrollments_monthly',
        });
      }

      const response = await this.organizationService.getOrgTrainingEnrollmentsMonthly(accountId, foundationSlug);

      logger.success(req, 'get_org_training_enrollments_monthly', startTime, {
        account_id: accountId,
        foundation_slug: foundationSlug,
        monthly_data_points: response.monthlyData.length,
        total_enrollments: response.totalEnrollments,
      });

      res.json(response);
    } catch (error) {
      next(error);
    }
  }

  /**
   * GET /api/analytics/org-training-enrollments-distribution
   * Get training enrollment distribution by project bucket for an organization within a foundation
   * Query params: accountId (required), foundationSlug (required)
   */
  public async getOrgTrainingEnrollmentsDistribution(req: Request, res: Response, next: NextFunction): Promise<void> {
    const startTime = logger.startOperation(req, 'get_org_training_enrollments_distribution');

    try {
      const accountId = getStringQueryParam(req, 'accountId');
      const foundationSlug = getStringQueryParam(req, 'foundationSlug');

      if (!accountId) {
        throw ServiceValidationError.forField('accountId', 'accountId query parameter is required', {
          operation: 'get_org_training_enrollments_distribution',
        });
      }

      if (!foundationSlug) {
        throw ServiceValidationError.forField('foundationSlug', 'foundationSlug query parameter is required', {
          operation: 'get_org_training_enrollments_distribution',
        });
      }

      if (!SLUG_PATTERN.test(foundationSlug)) {
        throw ServiceValidationError.forField('foundationSlug', 'Invalid foundationSlug format', {
          operation: 'get_org_training_enrollments_distribution',
        });
      }

      const response = await this.organizationService.getOrgTrainingEnrollmentsDistribution(accountId, foundationSlug);

      logger.success(req, 'get_org_training_enrollments_distribution', startTime, {
        account_id: accountId,
        foundation_slug: foundationSlug,
        project_count: response.projects.length,
      });

      res.json(response);
    } catch (error) {
      next(error);
    }
  }

  /**
   * GET /api/analytics/org-certified-employees-monthly
   * Get monthly cumulative certified employee counts for an organization within a foundation
   * Query params: accountId (required), foundationSlug (required)
   */
  public async getOrgCertifiedEmployeesMonthly(req: Request, res: Response, next: NextFunction): Promise<void> {
    const startTime = logger.startOperation(req, 'get_org_certified_employees_monthly');

    try {
      const accountId = getStringQueryParam(req, 'accountId');
      const foundationSlug = getStringQueryParam(req, 'foundationSlug');

      if (!accountId) {
        throw ServiceValidationError.forField('accountId', 'accountId query parameter is required', {
          operation: 'get_org_certified_employees_monthly',
        });
      }

      if (!foundationSlug) {
        throw ServiceValidationError.forField('foundationSlug', 'foundationSlug query parameter is required', {
          operation: 'get_org_certified_employees_monthly',
        });
      }

      if (!SLUG_PATTERN.test(foundationSlug)) {
        throw ServiceValidationError.forField('foundationSlug', 'Invalid foundationSlug format', {
          operation: 'get_org_certified_employees_monthly',
        });
      }

      const response = await this.organizationService.getOrgCertifiedEmployeesMonthly(accountId, foundationSlug);

      logger.success(req, 'get_org_certified_employees_monthly', startTime, {
        account_id: accountId,
        foundation_slug: foundationSlug,
        monthly_data_points: response.monthlyData.length,
        total_certified_employees: response.totalCertifiedEmployees,
      });

      res.json(response);
    } catch (error) {
      next(error);
    }
  }

  /**
   * GET /api/analytics/org-certified-employees-distribution
   * Get certified employees distribution by certification program for an organization
   * Query params: accountId (required), foundationSlug (required)
   */
  public async getOrgCertifiedEmployeesDistribution(req: Request, res: Response, next: NextFunction): Promise<void> {
    const startTime = logger.startOperation(req, 'get_org_certified_employees_distribution');

    try {
      const accountId = getStringQueryParam(req, 'accountId');
      const foundationSlug = getStringQueryParam(req, 'foundationSlug');

      if (!accountId) {
        throw ServiceValidationError.forField('accountId', 'accountId query parameter is required', {
          operation: 'get_org_certified_employees_distribution',
        });
      }

      if (!foundationSlug) {
        throw ServiceValidationError.forField('foundationSlug', 'foundationSlug query parameter is required', {
          operation: 'get_org_certified_employees_distribution',
        });
      }

      if (!SLUG_PATTERN.test(foundationSlug)) {
        throw ServiceValidationError.forField('foundationSlug', 'Invalid foundationSlug format', {
          operation: 'get_org_certified_employees_distribution',
        });
      }

      const response = await this.organizationService.getOrgCertifiedEmployeesDistribution(accountId, foundationSlug);

      logger.success(req, 'get_org_certified_employees_distribution', startTime, {
        account_id: accountId,
        foundation_slug: foundationSlug,
        program_count: response.programs.length,
      });

      res.json(response);
    } catch (error) {
      next(error);
    }
  }

  // Organization Involvement Endpoints (cross-foundation, accountId only)

  /**
   * GET /api/analytics/org-foundation-coverage
   * Get foundation coverage for an organization across all LF foundations
   * Query params: accountId (required)
   */
  public async orgFoundationCoverage(req: Request, res: Response, next: NextFunction): Promise<void> {
    const startTime = logger.startOperation(req, 'get_org_foundation_coverage');

    try {
      const accountId = this.parseAccountIdParam(req, 'get_org_foundation_coverage');

      const response = await this.orgInvolvementService.getFoundationCoverage(accountId);

      logger.success(req, 'get_org_foundation_coverage', startTime, {
        account_id: accountId,
        foundation_count: response.foundationCount,
      });

      res.json(redactForEmployeeView(req, accountId, response, { page: 'overview' }));
    } catch (error) {
      next(error);
    }
  }

  /**
   * GET /api/analytics/org-involvement-contributors-monthly
   * Get cross-foundation active contributors monthly for an organization
   * Query params: accountId (required). Always the default organization scope, the Overview having no scope picker
   * (lfx-self-serve-ops#1219).
   */
  public async orgContributorsMonthly(req: Request, res: Response, next: NextFunction): Promise<void> {
    const startTime = logger.startOperation(req, 'get_org_involvement_contributors_monthly');

    try {
      const accountId = this.parseAccountIdParam(req, 'get_org_involvement_contributors_monthly');

      const response = await this.orgInvolvementService.getContributorsMonthly(accountId);

      logger.success(req, 'get_org_involvement_contributors_monthly', startTime, {
        account_id: accountId,
        total_active_contributors: response.totalActiveContributors,
        monthly_data_points: response.monthlyData.length,
      });

      res.json(redactForEmployeeView(req, accountId, response, { page: 'overview' }));
    } catch (error) {
      next(error);
    }
  }

  public async orgFamilyFoundationCoverage(req: Request, res: Response, next: NextFunction): Promise<void> {
    const scope = overviewFamilyScopeOf(res);
    const startTime = logger.startOperation(req, 'get_org_family_foundation_coverage', {
      roll_up_key: scope.rollUpKey,
      members: scope.members.length,
    });

    try {
      const response = await this.orgInvolvementService.getFamilyFoundationCoverage(scope);

      logger.success(req, 'get_org_family_foundation_coverage', startTime, {
        roll_up_key: scope.rollUpKey,
        members: scope.members.length,
        foundation_count: response.foundationCount,
        roll_up_complete: scope.coverage.complete,
      });

      res.json(response);
    } catch (error) {
      next(error);
    }
  }

  public async orgFamilyContributorsMonthly(req: Request, res: Response, next: NextFunction): Promise<void> {
    const scope = overviewFamilyScopeOf(res);
    const startTime = logger.startOperation(req, 'get_org_involvement_family_contributors_monthly', {
      roll_up_key: scope.rollUpKey,
      members: scope.members.length,
    });

    try {
      const response = await this.orgInvolvementService.getFamilyContributorsMonthly(scope);

      logger.success(req, 'get_org_involvement_family_contributors_monthly', startTime, {
        roll_up_key: scope.rollUpKey,
        members: scope.members.length,
        total_active_contributors: response.totalActiveContributors,
        monthly_data_points: response.monthlyData.length,
        roll_up_complete: scope.coverage.complete,
      });

      res.json(response);
    } catch (error) {
      next(error);
    }
  }

  /**
   * GET /api/analytics/org-involvement-maintainers-monthly
   * The organization's maintainer roles in all projects: headline over the Org Lens default range and monthly trend
   * Query params: accountId (required)
   */
  public async orgMaintainersMonthly(req: Request, res: Response, next: NextFunction): Promise<void> {
    const startTime = logger.startOperation(req, 'get_org_involvement_maintainers_monthly');

    try {
      const accountId = this.parseAccountIdParam(req, 'get_org_involvement_maintainers_monthly');

      const response = await this.orgInvolvementService.getMaintainersMonthly(accountId);

      logger.success(req, 'get_org_involvement_maintainers_monthly', startTime, {
        account_id: accountId,
        maintainer_roles: response.maintainerRoles,
        monthly_data_points: response.monthlyData.length,
      });

      res.json(redactForEmployeeView(req, accountId, response, { page: 'overview' }));
    } catch (error) {
      next(error);
    }
  }

  public async orgFamilyMaintainersMonthly(req: Request, res: Response, next: NextFunction): Promise<void> {
    const scope = overviewFamilyScopeOf(res);
    const startTime = logger.startOperation(req, 'get_org_involvement_family_maintainers_monthly', {
      roll_up_key: scope.rollUpKey,
      members: scope.members.length,
    });

    try {
      const response = await this.orgInvolvementService.getFamilyMaintainersMonthly(scope);

      logger.success(req, 'get_org_involvement_family_maintainers_monthly', startTime, {
        roll_up_key: scope.rollUpKey,
        members: scope.members.length,
        maintainer_roles: response.maintainerRoles,
        monthly_data_points: response.monthlyData.length,
        roll_up_complete: scope.coverage.complete,
      });

      res.json(response);
    } catch (error) {
      next(error);
    }
  }

  /**
   * GET /api/analytics/org-involvement-event-attendance-monthly
   * Get cross-foundation event attendance monthly for an organization
   * Query params: accountId (required)
   */
  public async orgEventAttendanceMonthly(req: Request, res: Response, next: NextFunction): Promise<void> {
    const startTime = logger.startOperation(req, 'get_org_involvement_event_attendance_monthly');

    try {
      const accountId = this.parseAccountIdParam(req, 'get_org_involvement_event_attendance_monthly');

      const response = await this.orgInvolvementService.getEventAttendanceMonthly(accountId);

      logger.success(req, 'get_org_involvement_event_attendance_monthly', startTime, {
        account_id: accountId,
        total_attended: response.totalAttended,
        total_speakers: response.totalSpeakers,
        monthly_data_points: response.monthlyLabels.length,
      });

      res.json(redactForEmployeeView(req, accountId, response, { page: 'overview' }));
    } catch (error) {
      next(error);
    }
  }

  public async orgFamilyEventAttendanceMonthly(req: Request, res: Response, next: NextFunction): Promise<void> {
    const scope = overviewFamilyScopeOf(res);
    const startTime = logger.startOperation(req, 'get_org_involvement_family_event_attendance_monthly', {
      roll_up_key: scope.rollUpKey,
      members: scope.members.length,
    });

    try {
      const response = await this.orgInvolvementService.getFamilyEventAttendanceMonthly(scope);

      logger.success(req, 'get_org_involvement_family_event_attendance_monthly', startTime, {
        roll_up_key: scope.rollUpKey,
        members: scope.members.length,
        total_attended: response.totalAttended,
        total_speakers: response.totalSpeakers,
        monthly_data_points: response.monthlyLabels.length,
        roll_up_complete: scope.coverage.complete,
      });

      res.json(response);
    } catch (error) {
      next(error);
    }
  }

  // Marketing Analytics Endpoints
  // All marketing endpoints (Web Activities, Email CTR, Social Reach, Social Media, and the
  // ED dashboard KPIs) use `foundationSlug` — underlying Snowflake Platinum views key on a
  // consistent FOUNDATION_SLUG / PROJECT_SLUG column.

  /**
   * GET /api/analytics/web-activities-summary
   * Get web activities summary grouped by domain category
   */
  public async getWebActivitiesSummary(req: Request, res: Response, next: NextFunction): Promise<void> {
    const startTime = logger.startOperation(req, 'get_web_activities_summary');

    try {
      const foundationSlug = getStringQueryParam(req, 'foundationSlug');

      if (!foundationSlug) {
        throw ServiceValidationError.forField('foundationSlug', 'foundationSlug query parameter is required', {
          operation: 'get_web_activities_summary',
        });
      }

      if (foundationSlug.length > NAME_MAX_LENGTH) {
        throw ServiceValidationError.forField('foundationSlug', 'foundationSlug exceeds maximum length', {
          operation: 'get_web_activities_summary',
        });
      }

      if (!SLUG_PATTERN.test(foundationSlug)) {
        throw ServiceValidationError.forField('foundationSlug', 'Invalid foundationSlug format', {
          operation: 'get_web_activities_summary',
        });
      }

      const classification = getValidatedClassification(req, 'get_web_activities_summary');
      const period = getValidatedPeriod(req, 'get_web_activities_summary');

      const response = await this.projectService.getWebActivitiesSummary(foundationSlug, classification, period);

      logger.success(req, 'get_web_activities_summary', startTime, {
        foundation_slug: foundationSlug,
        total_sessions: response.totalSessions,
        domain_groups_count: response.domainGroups.length,
        daily_data_points: response.dailyData.length,
      });

      res.json(response);
    } catch (error) {
      next(error);
    }
  }

  /**
   * GET /api/analytics/email-ctr
   * Get email click-through rate data
   */
  public async getEmailCtr(req: Request, res: Response, next: NextFunction): Promise<void> {
    const startTime = logger.startOperation(req, 'get_email_ctr');

    try {
      const foundationSlug = getStringQueryParam(req, 'foundationSlug');

      if (!foundationSlug) {
        throw ServiceValidationError.forField('foundationSlug', 'foundationSlug query parameter is required', {
          operation: 'get_email_ctr',
        });
      }

      if (foundationSlug.length > NAME_MAX_LENGTH) {
        throw ServiceValidationError.forField('foundationSlug', 'foundationSlug exceeds maximum length', {
          operation: 'get_email_ctr',
        });
      }

      if (!SLUG_PATTERN.test(foundationSlug)) {
        throw ServiceValidationError.forField('foundationSlug', 'Invalid foundationSlug format', {
          operation: 'get_email_ctr',
        });
      }

      const classification = getValidatedClassification(req, 'get_email_ctr');
      const period = getValidatedPeriod(req, 'get_email_ctr');

      const response = await this.projectService.getEmailCtr(foundationSlug, classification, period);

      logger.success(req, 'get_email_ctr', startTime, {
        foundation_slug: foundationSlug,
        ...(classification && { classification }),
        current_ctr: response.currentCtr,
        monthly_data_points: response.monthlyData.length,
      });

      res.json(response);
    } catch (error) {
      next(error);
    }
  }

  /**
   * GET /api/analytics/social-reach
   * Get paid social reach and ROAS data
   */
  public async getSocialReach(req: Request, res: Response, next: NextFunction): Promise<void> {
    const startTime = logger.startOperation(req, 'get_social_reach');

    try {
      const foundationSlug = getStringQueryParam(req, 'foundationSlug');

      if (!foundationSlug) {
        throw ServiceValidationError.forField('foundationSlug', 'foundationSlug query parameter is required', {
          operation: 'get_social_reach',
        });
      }

      if (foundationSlug.length > NAME_MAX_LENGTH) {
        throw ServiceValidationError.forField('foundationSlug', 'foundationSlug exceeds maximum length', {
          operation: 'get_social_reach',
        });
      }

      if (!SLUG_PATTERN.test(foundationSlug)) {
        throw ServiceValidationError.forField('foundationSlug', 'Invalid foundationSlug format', {
          operation: 'get_social_reach',
        });
      }

      const classification = getValidatedClassification(req, 'get_social_reach');
      const period = getValidatedPeriod(req, 'get_social_reach');

      const response = await this.projectService.getSocialReach(foundationSlug, classification, period);

      logger.success(req, 'get_social_reach', startTime, {
        foundation_slug: foundationSlug,
        total_reach: response.totalReach,
        monthly_data_points: response.monthlyData.length,
        ...(classification && { classification }),
      });

      res.json(response);
    } catch (error) {
      next(error);
    }
  }

  /**
   * GET /api/analytics/keyword-performance
   * Get keyword and search term performance data from Snowflake Platinum tables
   */
  public async getKeywordPerformance(req: Request, res: Response, next: NextFunction): Promise<void> {
    const startTime = logger.startOperation(req, 'get_keyword_performance');

    try {
      const foundationSlug = getStringQueryParam(req, 'foundationSlug');

      if (!foundationSlug) {
        throw ServiceValidationError.forField('foundationSlug', 'foundationSlug query parameter is required', {
          operation: 'get_keyword_performance',
        });
      }

      if (foundationSlug.length > NAME_MAX_LENGTH) {
        throw ServiceValidationError.forField('foundationSlug', 'foundationSlug exceeds maximum length', {
          operation: 'get_keyword_performance',
        });
      }

      if (!SLUG_PATTERN.test(foundationSlug)) {
        throw ServiceValidationError.forField('foundationSlug', 'Invalid foundationSlug format', {
          operation: 'get_keyword_performance',
        });
      }

      const period = getValidatedPeriod(req, 'get_keyword_performance');

      const response = await this.projectService.getKeywordPerformance(foundationSlug, period);

      logger.success(req, 'get_keyword_performance', startTime, {
        foundation_slug: foundationSlug,
        keyword_count: response.keywords.length,
      });

      res.json(response);
    } catch (error) {
      next(error);
    }
  }

  /**
   * GET /api/analytics/social-media
   * Get social media metrics from Snowflake Platinum tables
   */
  public async getSocialMedia(req: Request, res: Response, next: NextFunction): Promise<void> {
    const startTime = logger.startOperation(req, 'get_social_media');

    try {
      const foundationSlug = getStringQueryParam(req, 'foundationSlug');

      if (!foundationSlug) {
        throw ServiceValidationError.forField('foundationSlug', 'foundationSlug query parameter is required', {
          operation: 'get_social_media',
        });
      }

      if (foundationSlug.length > NAME_MAX_LENGTH) {
        throw ServiceValidationError.forField('foundationSlug', 'foundationSlug exceeds maximum length', {
          operation: 'get_social_media',
        });
      }

      if (!SLUG_PATTERN.test(foundationSlug)) {
        throw ServiceValidationError.forField('foundationSlug', 'Invalid foundationSlug format', {
          operation: 'get_social_media',
        });
      }

      const period = getValidatedPeriod(req, 'get_social_media');

      const response = await this.projectService.getSocialMedia(foundationSlug, period);

      logger.success(req, 'get_social_media', startTime, {
        foundation_slug: foundationSlug,
        total_followers: response.totalFollowers,
        platforms_count: response.platforms.length,
      });

      res.json(response);
    } catch (error) {
      next(error);
    }
  }

  /**
   * GET /api/analytics/social-media/monthly
   * Get per-platform monthly social media growth data
   */
  public async getSocialMediaMonthly(req: Request, res: Response, next: NextFunction): Promise<void> {
    const startTime = logger.startOperation(req, 'get_social_media_monthly');

    try {
      const foundationSlug = getStringQueryParam(req, 'foundationSlug');

      if (!foundationSlug) {
        throw ServiceValidationError.forField('foundationSlug', 'foundationSlug query parameter is required', {
          operation: 'get_social_media_monthly',
        });
      }

      if (foundationSlug.length > NAME_MAX_LENGTH) {
        throw ServiceValidationError.forField('foundationSlug', 'foundationSlug exceeds maximum length', {
          operation: 'get_social_media_monthly',
        });
      }

      if (!SLUG_PATTERN.test(foundationSlug)) {
        throw ServiceValidationError.forField('foundationSlug', 'Invalid foundationSlug format', {
          operation: 'get_social_media_monthly',
        });
      }

      const yearParam = getStringQueryParam(req, 'year');
      if (yearParam && !/^\d{4}$/.test(yearParam)) {
        throw ServiceValidationError.forField('year', 'year must be a 4-digit number', {
          operation: 'get_social_media_monthly',
        });
      }
      const year = yearParam ? Number(yearParam) : new Date().getUTCFullYear();

      if (!Number.isInteger(year) || year < 2020 || year > 2100) {
        throw ServiceValidationError.forField('year', 'year must be between 2020 and 2100', {
          operation: 'get_social_media_monthly',
        });
      }

      const response = await this.projectService.getSocialMediaMonthly(foundationSlug, year);

      logger.success(req, 'get_social_media_monthly', startTime, {
        foundation_slug: foundationSlug,
        year,
        platforms_count: response.platforms.length,
      });

      res.json(response);
    } catch (error) {
      next(error);
    }
  }

  // North Star Metrics Endpoints
  // All North Star views use `foundationSlug` (FOUNDATION_SLUG column in NORTH_STAR_* tables)

  /**
   * GET /api/analytics/member-retention
   * Get member retention and NRR metrics
   */
  public async getMemberRetention(req: Request, res: Response, next: NextFunction): Promise<void> {
    const startTime = logger.startOperation(req, 'get_member_retention');

    try {
      const foundationSlug = getStringQueryParam(req, 'foundationSlug');

      if (!foundationSlug) {
        throw ServiceValidationError.forField('foundationSlug', 'foundationSlug query parameter is required', {
          operation: 'get_member_retention',
        });
      }

      if (!SLUG_PATTERN.test(foundationSlug)) {
        throw ServiceValidationError.forField('foundationSlug', 'Invalid foundationSlug format', {
          operation: 'get_member_retention',
        });
      }

      const response = await this.projectService.getMemberRetention(foundationSlug);

      logger.success(req, 'get_member_retention', startTime, {
        foundation_slug: foundationSlug,
        renewal_rate: response.renewalRate,
        monthly_data_points: response.monthlyData.length,
      });

      res.json(response);
    } catch (error) {
      next(error);
    }
  }

  /**
   * GET /api/analytics/member-acquisition
   * Get member acquisition rate metrics
   */
  public async getMemberAcquisition(req: Request, res: Response, next: NextFunction): Promise<void> {
    const startTime = logger.startOperation(req, 'get_member_acquisition');

    try {
      const foundationSlug = getStringQueryParam(req, 'foundationSlug');

      if (!foundationSlug) {
        throw ServiceValidationError.forField('foundationSlug', 'foundationSlug query parameter is required', {
          operation: 'get_member_acquisition',
        });
      }

      if (!SLUG_PATTERN.test(foundationSlug)) {
        throw ServiceValidationError.forField('foundationSlug', 'Invalid foundationSlug format', {
          operation: 'get_member_acquisition',
        });
      }

      const response = await this.projectService.getMemberAcquisition(foundationSlug);

      logger.success(req, 'get_member_acquisition', startTime, {
        foundation_slug: foundationSlug,
        new_members: response.newMembersThisQuarter,
        quarterly_data_points: response.quarterlyData.length,
      });

      res.json(response);
    } catch (error) {
      next(error);
    }
  }

  /**
   * GET /api/analytics/engaged-community
   * Get engaged community size metrics
   */
  public async getEngagedCommunity(req: Request, res: Response, next: NextFunction): Promise<void> {
    const startTime = logger.startOperation(req, 'get_engaged_community');

    try {
      const foundationSlug = getStringQueryParam(req, 'foundationSlug');

      if (!foundationSlug) {
        throw ServiceValidationError.forField('foundationSlug', 'foundationSlug query parameter is required', {
          operation: 'get_engaged_community',
        });
      }

      if (!SLUG_PATTERN.test(foundationSlug)) {
        throw ServiceValidationError.forField('foundationSlug', 'Invalid foundationSlug format', {
          operation: 'get_engaged_community',
        });
      }

      const response = await this.projectService.getEngagedCommunity(foundationSlug);

      logger.success(req, 'get_engaged_community', startTime, {
        foundation_slug: foundationSlug,
        total_members: response.totalMembers,
        monthly_data_points: response.monthlyData.length,
      });

      res.json(response);
    } catch (error) {
      next(error);
    }
  }

  /**
   * GET /api/analytics/flywheel-conversion
   * Get flywheel conversion rate metrics
   */
  public async getFlywheelConversion(req: Request, res: Response, next: NextFunction): Promise<void> {
    const startTime = logger.startOperation(req, 'get_flywheel_conversion');

    try {
      const foundationSlug = getStringQueryParam(req, 'foundationSlug');

      if (!foundationSlug) {
        throw ServiceValidationError.forField('foundationSlug', 'foundationSlug query parameter is required', {
          operation: 'get_flywheel_conversion',
        });
      }

      if (!SLUG_PATTERN.test(foundationSlug)) {
        throw ServiceValidationError.forField('foundationSlug', 'Invalid foundationSlug format', {
          operation: 'get_flywheel_conversion',
        });
      }

      const response = await this.projectService.getFlywheelConversion(foundationSlug);

      logger.success(req, 'get_flywheel_conversion', startTime, {
        foundation_slug: foundationSlug,
        conversion_rate: response.conversionRate,
        monthly_data_points: response.monthlyData.length,
      });

      res.json(response);
    } catch (error) {
      next(error);
    }
  }

  /**
   * GET /api/analytics/nps-summary
   * Get Net Promoter Score summary for a foundation
   * Query params: foundationSlug (required), range (optional, default 'YTD')
   */
  public async getNpsSummary(req: Request, res: Response, next: NextFunction): Promise<void> {
    const startTime = logger.startOperation(req, 'get_nps_summary');

    try {
      const foundationSlug = getStringQueryParam(req, 'foundationSlug');
      const range = (req.query['range'] as string | undefined) || 'YTD';

      if (!foundationSlug) {
        throw ServiceValidationError.forField('foundationSlug', 'foundationSlug query parameter is required', {
          operation: 'get_nps_summary',
        });
      }

      if (!SLUG_PATTERN.test(foundationSlug)) {
        throw ServiceValidationError.forField('foundationSlug', 'Invalid foundationSlug format', {
          operation: 'get_nps_summary',
        });
      }

      const response = await this.projectService.getNpsSummary(foundationSlug, range);

      logger.success(req, 'get_nps_summary', startTime, {
        foundation_slug: foundationSlug,
        range,
        nps_score: response.npsScore,
        responses: response.responses,
      });

      res.json(response);
    } catch (error) {
      next(error);
    }
  }

  /**
   * GET /api/analytics/participating-orgs-summary
   * Get participating organizations summary (membership counts + engagement breakdown)
   * Query params: foundationSlug (required), range (optional, default 'YTD')
   */
  public async getParticipatingOrgsSummary(req: Request, res: Response, next: NextFunction): Promise<void> {
    const startTime = logger.startOperation(req, 'get_participating_orgs_summary');

    try {
      const foundationSlug = getStringQueryParam(req, 'foundationSlug');
      const range = (req.query['range'] as string | undefined) || 'YTD';

      if (!foundationSlug) {
        throw ServiceValidationError.forField('foundationSlug', 'foundationSlug query parameter is required', {
          operation: 'get_participating_orgs_summary',
        });
      }

      if (!SLUG_PATTERN.test(foundationSlug)) {
        throw ServiceValidationError.forField('foundationSlug', 'Invalid foundationSlug format', {
          operation: 'get_participating_orgs_summary',
        });
      }

      const response = await this.projectService.getParticipatingOrgsSummary(foundationSlug, range);

      logger.success(req, 'get_participating_orgs_summary', startTime, {
        foundation_slug: foundationSlug,
        range,
        total_active_members: response.totalActiveMembers,
        total_new_members: response.totalNewMembers,
      });

      res.json(response);
    } catch (error) {
      next(error);
    }
  }

  /**
   * GET /api/analytics/membership-churn-per-tier-summary
   * Get consolidated membership churn per tier summary for a foundation
   * Query params: foundationSlug (required), range (optional, default 'YTD')
   */
  public async getMembershipChurnPerTierSummary(req: Request, res: Response, next: NextFunction): Promise<void> {
    const startTime = logger.startOperation(req, 'get_membership_churn_per_tier_summary');

    try {
      const foundationSlug = getStringQueryParam(req, 'foundationSlug');
      const range = (req.query['range'] as string | undefined) || 'YTD';

      if (!foundationSlug) {
        throw ServiceValidationError.forField('foundationSlug', 'foundationSlug query parameter is required', {
          operation: 'get_membership_churn_per_tier_summary',
        });
      }

      if (!SLUG_PATTERN.test(foundationSlug)) {
        throw ServiceValidationError.forField('foundationSlug', 'Invalid foundationSlug format', {
          operation: 'get_membership_churn_per_tier_summary',
        });
      }

      const validatedRange = assertHealthMetricsRange(range, 'get_membership_churn_per_tier_summary');

      const response = await this.projectService.getMembershipChurnPerTierSummary(foundationSlug, validatedRange);

      logger.success(req, 'get_membership_churn_per_tier_summary', startTime, {
        foundation_slug: foundationSlug,
        range,
        comparison_available: response.comparisonAvailable,
        current_churn_rate_pct: response.currentPeriod.churnRatePct,
      });

      res.json(response);
    } catch (error) {
      next(error);
    }
  }

  /**
   * GET /api/analytics/events-summary
   * Get events summary for a foundation (total events, change, sponsorship vs goal)
   * Query params: foundationSlug (required), range (optional, default 'YTD')
   */
  public async getEventsSummary(req: Request, res: Response, next: NextFunction): Promise<void> {
    const startTime = logger.startOperation(req, 'get_events_summary');

    try {
      const foundationSlug = getStringQueryParam(req, 'foundationSlug');
      const range = (req.query['range'] as string | undefined) || 'YTD';

      if (!foundationSlug) {
        throw ServiceValidationError.forField('foundationSlug', 'foundationSlug query parameter is required', {
          operation: 'get_events_summary',
        });
      }

      if (!SLUG_PATTERN.test(foundationSlug)) {
        throw ServiceValidationError.forField('foundationSlug', 'Invalid foundationSlug format', {
          operation: 'get_events_summary',
        });
      }

      const response = await this.projectService.getEventsSummary(foundationSlug, range);

      logger.success(req, 'get_events_summary', startTime, {
        foundation_slug: foundationSlug,
        range,
        project_id: response.projectId,
        total_events: response.totalEvents,
        event_change: response.eventChange,
        sponsorship_revenue: response.sponsorshipRevenue,
        sponsorship_goal: response.sponsorshipGoal,
      });

      res.json(response);
    } catch (error) {
      next(error);
    }
  }

  /**
   * GET /api/analytics/outstanding-balance-summary
   * Get outstanding balance summary for a foundation
   * Query params: foundationSlug (required)
   */
  public async getOutstandingBalanceSummary(req: Request, res: Response, next: NextFunction): Promise<void> {
    const startTime = logger.startOperation(req, 'get_outstanding_balance_summary');

    try {
      const foundationSlug = getStringQueryParam(req, 'foundationSlug');

      if (!foundationSlug) {
        throw ServiceValidationError.forField('foundationSlug', 'foundationSlug query parameter is required', {
          operation: 'get_outstanding_balance_summary',
        });
      }

      if (!SLUG_PATTERN.test(foundationSlug)) {
        throw ServiceValidationError.forField('foundationSlug', 'Invalid foundationSlug format', {
          operation: 'get_outstanding_balance_summary',
        });
      }

      const response = await this.projectService.getOutstandingBalanceSummary(foundationSlug);

      logger.success(req, 'get_outstanding_balance_summary', startTime, {
        foundation_slug: foundationSlug,
        project_id: response.projectId,
        total_outstanding_balance: response.totalOutstandingBalance,
        total_members_at_risk: response.totalMembersAtRisk,
        primary_risk_level: response.primaryRiskLevel,
      });

      res.json(response);
    } catch (error) {
      next(error);
    }
  }

  /**
   * GET /api/analytics/training-certification-summary
   * Get Training & Certification summary for a foundation
   * Query params: foundationSlug (required), range (optional, default 'YTD')
   */
  public async getTrainingCertificationSummary(req: Request, res: Response, next: NextFunction): Promise<void> {
    const startTime = logger.startOperation(req, 'get_training_certification_summary');

    try {
      const foundationSlug = getStringQueryParam(req, 'foundationSlug');
      const range = (req.query['range'] as string | undefined) || 'YTD';

      if (!foundationSlug) {
        throw ServiceValidationError.forField('foundationSlug', 'foundationSlug query parameter is required', {
          operation: 'get_training_certification_summary',
        });
      }

      if (!SLUG_PATTERN.test(foundationSlug)) {
        throw ServiceValidationError.forField('foundationSlug', 'Invalid foundationSlug format', {
          operation: 'get_training_certification_summary',
        });
      }

      const validatedRange = assertHealthMetricsRange(range, 'get_training_certification_summary');

      const response = await this.projectService.getTrainingCertificationSummary(foundationSlug, validatedRange);

      logger.success(req, 'get_training_certification_summary', startTime, {
        foundation_slug: foundationSlug,
        project_id: response.projectId,
        range: response.range,
      });

      res.json(response);
    } catch (error) {
      next(error);
    }
  }

  /**
   * GET /api/analytics/code-contribution-summary
   * Get Code Contribution summary for a foundation
   * Query params: foundationSlug (required), range (optional, default 'YTD')
   */
  public async getCodeContributionSummary(req: Request, res: Response, next: NextFunction): Promise<void> {
    const startTime = logger.startOperation(req, 'get_code_contribution_summary');

    try {
      const foundationSlug = getStringQueryParam(req, 'foundationSlug');
      const range = (req.query['range'] as string | undefined) || 'YTD';

      if (!foundationSlug) {
        throw ServiceValidationError.forField('foundationSlug', 'foundationSlug query parameter is required', {
          operation: 'get_code_contribution_summary',
        });
      }

      if (!SLUG_PATTERN.test(foundationSlug)) {
        throw ServiceValidationError.forField('foundationSlug', 'Invalid foundationSlug format', {
          operation: 'get_code_contribution_summary',
        });
      }

      const validatedRange = assertHealthMetricsRange(range, 'get_code_contribution_summary');

      const response = await this.projectService.getCodeContributionSummary(foundationSlug, validatedRange);

      logger.success(req, 'get_code_contribution_summary', startTime, {
        foundation_slug: foundationSlug,
        project_id: response.projectId,
        range: response.range,
        data_available: response.dataAvailable,
      });

      res.json(response);
    } catch (error) {
      next(error);
    }
  }

  /**
   * GET /api/analytics/board-meeting-participation-summary
   * Get Board Meeting Participation summary for a foundation
   * Query params: foundationSlug (required), range (optional, default 'YTD')
   */
  public async getBoardMeetingParticipationSummary(req: Request, res: Response, next: NextFunction): Promise<void> {
    const startTime = logger.startOperation(req, 'get_board_meeting_participation_summary');

    try {
      const foundationSlug = getStringQueryParam(req, 'foundationSlug');
      const range = (req.query['range'] as string | undefined) || 'YTD';

      if (!foundationSlug) {
        throw ServiceValidationError.forField('foundationSlug', 'foundationSlug query parameter is required', {
          operation: 'get_board_meeting_participation_summary',
        });
      }

      if (!SLUG_PATTERN.test(foundationSlug)) {
        throw ServiceValidationError.forField('foundationSlug', 'Invalid foundationSlug format', {
          operation: 'get_board_meeting_participation_summary',
        });
      }

      const validatedRange = assertHealthMetricsRange(range, 'get_board_meeting_participation_summary');

      const response = await this.projectService.getBoardMeetingParticipationSummary(foundationSlug, validatedRange);

      logger.success(req, 'get_board_meeting_participation_summary', startTime, {
        foundation_slug: foundationSlug,
        project_id: response.projectId,
        range: response.range,
        data_available: response.dataAvailable,
        total_meetings: response.totalMeetings,
        invitees_count: response.invitees.length,
      });

      res.json(response);
    } catch (error) {
      next(error);
    }
  }

  /**
   * GET /api/analytics/event-growth
   * Get event growth metrics (total attendees, top events by attendance/revenue)
   */
  public async getEventGrowth(req: Request, res: Response, next: NextFunction): Promise<void> {
    const startTime = logger.startOperation(req, 'get_event_growth');

    try {
      const foundationSlug = getStringQueryParam(req, 'foundationSlug');

      if (!foundationSlug) {
        throw ServiceValidationError.forField('foundationSlug', 'foundationSlug query parameter is required', {
          operation: 'get_event_growth',
        });
      }

      if (!SLUG_PATTERN.test(foundationSlug)) {
        throw ServiceValidationError.forField('foundationSlug', 'Invalid foundationSlug format', {
          operation: 'get_event_growth',
        });
      }

      const response = await this.projectService.getEventGrowth(foundationSlug);

      logger.success(req, 'get_event_growth', startTime, {
        foundation_slug: foundationSlug,
        total_attendees: response.totalAttendees,
        total_events: response.totalEvents,
        top_events: response.topEvents.length,
      });

      res.json(response);
    } catch (error) {
      return next(error);
    }
  }

  /**
   * GET /api/analytics/events-overview-summary
   * Foundation-wide Events Summary tiles for the Marketing Impact Overview tab
   * (registrations, attendees, speakers, countries, organizations, events, sponsorship $).
   */
  public async getEventsOverviewSummary(req: Request, res: Response, next: NextFunction): Promise<void> {
    const startTime = logger.startOperation(req, 'get_events_overview_summary');

    try {
      const foundationSlug = getStringQueryParam(req, 'foundationSlug');

      if (!foundationSlug) {
        throw ServiceValidationError.forField('foundationSlug', 'foundationSlug query parameter is required', {
          operation: 'get_events_overview_summary',
        });
      }

      if (!SLUG_PATTERN.test(foundationSlug)) {
        throw ServiceValidationError.forField('foundationSlug', 'Invalid foundationSlug format', {
          operation: 'get_events_overview_summary',
        });
      }

      const period = getValidatedPeriod(req, 'get_events_overview_summary');
      const response = await this.projectService.getEventsOverviewSummary(foundationSlug, period);

      logger.success(req, 'get_events_overview_summary', startTime, {
        foundation_slug: foundationSlug,
        project_id: response.projectId,
        period: period?.label,
      });

      res.json(response);
    } catch (error) {
      return next(error);
    }
  }

  /**
   * GET /api/analytics/event-roster
   * Foundation event roster — one row per event with registration/sponsorship
   * actual-vs-goal, comparison rating, and CFP status. Defaults to upcoming events;
   * pass includePast=true to include past events as well. With a period supplied that means
   * past + upcoming within the period, not the full history.
   */
  public async getEventRoster(req: Request, res: Response, next: NextFunction): Promise<void> {
    const startTime = logger.startOperation(req, 'get_event_roster');

    try {
      const foundationSlug = getStringQueryParam(req, 'foundationSlug');

      if (!foundationSlug) {
        throw ServiceValidationError.forField('foundationSlug', 'foundationSlug query parameter is required', {
          operation: 'get_event_roster',
        });
      }

      if (!SLUG_PATTERN.test(foundationSlug)) {
        throw ServiceValidationError.forField('foundationSlug', 'Invalid foundationSlug format', {
          operation: 'get_event_roster',
        });
      }

      const includePast = getStringQueryParam(req, 'includePast') === 'true';

      const period = getValidatedPeriod(req, 'get_event_roster');
      const response = await this.projectService.getEventRoster(foundationSlug, includePast, period);

      logger.success(req, 'get_event_roster', startTime, {
        foundation_slug: foundationSlug,
        include_past: includePast,
        period: period?.label,
        event_count: response.events.length,
      });

      res.json(response);
    } catch (error) {
      return next(error);
    }
  }

  /**
   * GET /api/analytics/event-detail
   * Per-event detail for the roster drawer (meta, actual-vs-goal, sponsorship-by-tier).
   */
  public async getEventDetail(req: Request, res: Response, next: NextFunction): Promise<void> {
    const startTime = logger.startOperation(req, 'get_event_detail');

    try {
      const foundationSlug = getStringQueryParam(req, 'foundationSlug');

      // Required alongside eventId: a bare event id would let any ED read another foundation's
      // sponsorship revenue and goals, since the id alone carries no ownership information.
      if (!foundationSlug) {
        throw ServiceValidationError.forField('foundationSlug', 'foundationSlug query parameter is required', {
          operation: 'get_event_detail',
        });
      }

      if (!SLUG_PATTERN.test(foundationSlug)) {
        throw ServiceValidationError.forField('foundationSlug', 'Invalid foundationSlug format', {
          operation: 'get_event_detail',
        });
      }

      const eventId = getStringQueryParam(req, 'eventId');

      if (!eventId) {
        throw ServiceValidationError.forField('eventId', 'eventId query parameter is required', {
          operation: 'get_event_detail',
        });
      }

      if (!/^[A-Za-z0-9_-]{1,64}$/.test(eventId)) {
        throw ServiceValidationError.forField('eventId', 'Invalid eventId format', {
          operation: 'get_event_detail',
        });
      }

      const response = await this.projectService.getEventDetail(eventId, foundationSlug);

      logger.success(req, 'get_event_detail', startTime, {
        event_id: eventId,
        foundation_slug: foundationSlug,
        found: response !== null,
      });

      res.json(response);
    } catch (error) {
      return next(error);
    }
  }

  /**
   * GET /api/analytics/brand-reach
   * Get brand reach metrics (total digital reach across social + owned sites)
   */
  public async getBrandReach(req: Request, res: Response, next: NextFunction): Promise<void> {
    const startTime = logger.startOperation(req, 'get_brand_reach');

    try {
      const foundationSlug = getStringQueryParam(req, 'foundationSlug');

      if (!foundationSlug) {
        throw ServiceValidationError.forField('foundationSlug', 'foundationSlug query parameter is required', {
          operation: 'get_brand_reach',
        });
      }

      if (!SLUG_PATTERN.test(foundationSlug)) {
        throw ServiceValidationError.forField('foundationSlug', 'Invalid foundationSlug format', {
          operation: 'get_brand_reach',
        });
      }

      const classification = getValidatedClassification(req, 'get_brand_reach');

      const response = await this.projectService.getBrandReach(foundationSlug, classification);

      logger.success(req, 'get_brand_reach', startTime, {
        foundation_slug: foundationSlug,
        total_social_followers: response.totalSocialFollowers,
        total_monthly_sessions: response.totalMonthlySessions,
        social_platforms: response.socialPlatforms.length,
        ...(classification && { classification }),
      });

      res.json(response);
    } catch (error) {
      return next(error);
    }
  }

  /**
   * GET /api/analytics/brand-health
   * Get brand health metrics (share of voice, sentiment, press mentions)
   */
  public async getBrandHealth(req: Request, res: Response, next: NextFunction): Promise<void> {
    const startTime = logger.startOperation(req, 'get_brand_health');

    try {
      const foundationSlug = getStringQueryParam(req, 'foundationSlug');

      if (!foundationSlug) {
        throw ServiceValidationError.forField('foundationSlug', 'foundationSlug query parameter is required', {
          operation: 'get_brand_health',
        });
      }

      if (!SLUG_PATTERN.test(foundationSlug)) {
        throw ServiceValidationError.forField('foundationSlug', 'Invalid foundationSlug format', {
          operation: 'get_brand_health',
        });
      }

      const includeMentions = getStringQueryParam(req, 'includeMentions') === 'true';
      const period = getValidatedPeriod(req, 'get_brand_health');
      const response = await this.projectService.getBrandHealth(foundationSlug, includeMentions, period);

      logger.success(req, 'get_brand_health', startTime, {
        foundation_slug: foundationSlug,
        total_mentions: response.totalMentions,
        positive_sentiment: response.sentiment.positive,
        top_projects: response.topProjects.length,
      });

      res.json(response);
    } catch (error) {
      return next(error);
    }
  }

  /**
   * GET /api/analytics/revenue-impact
   * Get marketing-attributed revenue metrics by engagement type
   */
  public async getRevenueImpact(req: Request, res: Response, next: NextFunction): Promise<void> {
    const startTime = logger.startOperation(req, 'get_revenue_impact');

    try {
      const foundationSlug = getStringQueryParam(req, 'foundationSlug');

      if (!foundationSlug) {
        throw ServiceValidationError.forField('foundationSlug', 'foundationSlug query parameter is required', {
          operation: 'get_revenue_impact',
        });
      }

      if (!SLUG_PATTERN.test(foundationSlug)) {
        throw ServiceValidationError.forField('foundationSlug', 'Invalid foundationSlug format', {
          operation: 'get_revenue_impact',
        });
      }

      const classification = getValidatedClassification(req, 'get_revenue_impact');
      const period = getValidatedPeriod(req, 'get_revenue_impact');

      const response = await this.projectService.getRevenueImpact(foundationSlug, classification, period);

      logger.success(req, 'get_revenue_impact', startTime, {
        foundation_slug: foundationSlug,
        pipeline_influenced: response.pipelineInfluenced,
        revenue_attributed: response.revenueAttributed,
        engagement_types: response.engagementTypes.length,
        ...(classification && { classification }),
      });

      res.json(response);
    } catch (error) {
      return next(error);
    }
  }

  /**
   * GET /api/analytics/marketing-attribution
   * Get channel-level marketing attribution with multi-touch revenue models
   * Query params: foundationSlug (required)
   */
  public async getMarketingAttribution(req: Request, res: Response, next: NextFunction): Promise<void> {
    const startTime = logger.startOperation(req, 'get_marketing_attribution');

    try {
      const foundationSlug = getStringQueryParam(req, 'foundationSlug');

      if (!foundationSlug) {
        throw ServiceValidationError.forField('foundationSlug', 'foundationSlug query parameter is required', {
          operation: 'get_marketing_attribution',
        });
      }

      if (!SLUG_PATTERN.test(foundationSlug)) {
        throw ServiceValidationError.forField('foundationSlug', 'Invalid foundationSlug format', {
          operation: 'get_marketing_attribution',
        });
      }

      const classification = getValidatedClassification(req, 'get_marketing_attribution');
      const period = getValidatedPeriod(req, 'get_marketing_attribution');

      const response = await this.projectService.getMarketingAttribution(foundationSlug, classification, period);

      logger.success(req, 'get_marketing_attribution', startTime, {
        foundation_slug: foundationSlug,
        channel_count: response.channels.length,
        project_count: response.projects.length,
        ...(classification && { classification }),
      });

      res.json(response);
    } catch (error) {
      return next(error);
    }
  }

  /**
   * GET /api/analytics/multi-foundation-summary
   * Aggregate analytics across multiple foundations in a single request
   * Query params: slugs (required, comma-separated foundation slugs, max 25)
   */
  public async getMultiFoundationSummary(req: Request, res: Response, next: NextFunction): Promise<void> {
    const startTime = logger.startOperation(req, 'get_multi_foundation_summary');

    try {
      const slugs = this.parseAndValidateSlugs(req);

      const response = await this.projectService.getMultiFoundationSummary(req, slugs);

      logger.success(req, 'get_multi_foundation_summary', startTime, {
        slug_count: slugs.length,
        foundations_returned: Object.keys(response.perFoundation).length,
        aggregated_projects: response.aggregated.totalProjects,
        aggregated_members: response.aggregated.totalMembers,
      });

      res.json(response);
    } catch (error) {
      return next(error);
    }
  }

  /**
   * GET /api/analytics/org-lens-account-context
   * Resolve LFX One Org Lens display context for a set of Salesforce
   * accounts — one denormalised row per account_id with cdev mapping
   * and highest active corporate membership tier.
   * Query params: accountIds (required) - Comma-separated Salesforce account IDs (max 50)
   *
   * Only accounts the caller holds read permission on are resolved (`filterReadableAccountIds`, one
   * batched `b2b_org#auditor` check); the rest are dropped rather than failing the whole org-selector enrichment.
   */
  public async getOrgLensAccountContext(req: Request, res: Response, next: NextFunction): Promise<void> {
    const startTime = logger.startOperation(req, 'get_org_lens_account_context');

    try {
      const accountIds = this.parseAccountIdsParam(req, 'get_org_lens_account_context');
      const readableIds = await filterReadableAccountIds(req, accountIds, 'get_org_lens_account_context');
      const response = readableIds.length > 0 ? await this.organizationService.getOrgLensAccountContext(readableIds) : [];

      logger.success(req, 'get_org_lens_account_context', startTime, {
        requested_count: accountIds.length,
        readable_count: readableIds.length,
        resolved_count: response.length,
      });

      res.json(response);
    } catch (error) {
      next(error);
    }
  }

  /**
   * GET /api/analytics/engagement-group-attendance
   * One page of the Health Metrics Engagement "Group attendance" table, ranked dormant-first.
   */
  public async getEngagementGroupAttendance(req: Request, res: Response, next: NextFunction): Promise<void> {
    const startTime = logger.startOperation(req, 'get_engagement_group_attendance');

    try {
      const foundationSlug = getStringQueryParam(req, 'foundationSlug');
      if (!foundationSlug) {
        throw ServiceValidationError.forField('foundationSlug', 'foundationSlug query parameter is required', {
          operation: 'get_engagement_group_attendance',
        });
      }
      if (!SLUG_PATTERN.test(foundationSlug)) {
        throw ServiceValidationError.forField('foundationSlug', 'Invalid foundationSlug format', { operation: 'get_engagement_group_attendance' });
      }

      const projectSlug = this.getOptionalProjectSlug(req, 'get_engagement_group_attendance');

      const groupType = getStringQueryParam(req, 'groupType') || 'all';
      if (!ENGAGEMENT_GROUP_TYPES.has(groupType)) {
        throw ServiceValidationError.forField('groupType', `Invalid groupType value. Allowed: ${[...ENGAGEMENT_GROUP_TYPES].join(', ')}`, {
          operation: 'get_engagement_group_attendance',
        });
      }

      const range = assertHealthMetricsRange(getStringQueryParam(req, 'range') || 'YTD', 'get_engagement_group_attendance');
      // The view carries no columns for the oldest range, so it is rejected rather than quietly
      // resolving to a different year.
      if (!isSupportedEngagementRange(range)) {
        throw ServiceValidationError.forField('range', 'Group attendance has no data for this range', { operation: 'get_engagement_group_attendance' });
      }

      const response = await this.healthMetricsEngagementService.getGroupAttendance(req, {
        foundationSlug,
        projectSlug,
        groupType: groupType as HealthMetricsEngagementGroupTypeFilter,
        range,
        page: Number(getStringQueryParam(req, 'page')) || 1,
        size: Number(getStringQueryParam(req, 'size')) || HEALTH_METRICS_ENGAGEMENT_GROUP_PAGE_SIZE,
        // Only an allowed column and a known direction pass; anything else is the view's own rank.
        sort: parseHealthMetricsTableSort(
          getStringQueryParam(req, 'sortKey'),
          getStringQueryParam(req, 'sortDir'),
          HEALTH_METRICS_ENGAGEMENT_GROUP_SORT_COLUMNS.map((column) => column.key)
        ),
      });

      logger.success(req, 'get_engagement_group_attendance', startTime, {
        foundation_slug: foundationSlug,
        project_slug: projectSlug,
        group_type: groupType,
        range,
        total_records: response.totalRecords,
      });

      res.json(response);
    } catch (error) {
      next(error);
    }
  }

  /**
   * GET /api/analytics/engagement-meeting-participation
   * The Health Metrics Engagement "Meeting participation" roll-up and its meeting-type table.
   */
  public async getEngagementMeetingParticipation(req: Request, res: Response, next: NextFunction): Promise<void> {
    const startTime = logger.startOperation(req, 'get_engagement_meeting_participation');

    try {
      const foundationSlug = getStringQueryParam(req, 'foundationSlug');
      if (!foundationSlug) {
        throw ServiceValidationError.forField('foundationSlug', 'foundationSlug query parameter is required', {
          operation: 'get_engagement_meeting_participation',
        });
      }
      if (!SLUG_PATTERN.test(foundationSlug)) {
        throw ServiceValidationError.forField('foundationSlug', 'Invalid foundationSlug format', {
          operation: 'get_engagement_meeting_participation',
        });
      }

      const range = assertHealthMetricsRange(getStringQueryParam(req, 'range') || 'YTD', 'get_engagement_meeting_participation');
      // The view carries no columns for the oldest range, so it is rejected rather than quietly
      // resolving to a different year.
      if (!isSupportedEngagementRange(range)) {
        throw ServiceValidationError.forField('range', 'Meeting participation has no data for this range', {
          operation: 'get_engagement_meeting_participation',
        });
      }

      const projectSlug = this.getOptionalProjectSlug(req, 'get_engagement_meeting_participation');
      const response = await this.healthMetricsEngagementService.getMeetingParticipation(req, { foundationSlug, projectSlug, range });

      logger.success(req, 'get_engagement_meeting_participation', startTime, {
        foundation_slug: foundationSlug,
        project_slug: projectSlug,
        range,
        row_count: response.rows.length,
      });

      res.json(response);
    } catch (error) {
      next(error);
    }
  }

  /**
   * `GET /api/analytics/engagement-attendance-trend` — the trailing twelve months of attendance.
   * No `range` param: the trend always covers the last twelve months.
   */
  public async getEngagementAttendanceTrend(req: Request, res: Response, next: NextFunction): Promise<void> {
    const startTime = logger.startOperation(req, 'get_engagement_attendance_trend');

    try {
      const foundationSlug = getStringQueryParam(req, 'foundationSlug');
      if (!foundationSlug) {
        throw ServiceValidationError.forField('foundationSlug', 'foundationSlug query parameter is required', {
          operation: 'get_engagement_attendance_trend',
        });
      }
      if (!SLUG_PATTERN.test(foundationSlug)) {
        throw ServiceValidationError.forField('foundationSlug', 'Invalid foundationSlug format', {
          operation: 'get_engagement_attendance_trend',
        });
      }

      const projectSlug = this.getOptionalProjectSlug(req, 'get_engagement_attendance_trend');
      const response = await this.healthMetricsEngagementService.getAttendanceTrend(req, { foundationSlug, projectSlug });

      logger.success(req, 'get_engagement_attendance_trend', startTime, {
        foundation_slug: foundationSlug,
        project_slug: projectSlug,
        month_count: response.months.length,
      });

      res.json(response);
    } catch (error) {
      next(error);
    }
  }

  /**
   * `GET /api/analytics/engagement-org-participation` — every organization, every period, one read.
   * No `range` param: the period pill projects the loaded rows client-side.
   */
  public async getEngagementOrgParticipation(req: Request, res: Response, next: NextFunction): Promise<void> {
    const startTime = logger.startOperation(req, 'get_engagement_org_participation');

    try {
      const foundationSlug = getStringQueryParam(req, 'foundationSlug');
      if (!foundationSlug) {
        throw ServiceValidationError.forField('foundationSlug', 'foundationSlug query parameter is required', {
          operation: 'get_engagement_org_participation',
        });
      }
      if (!SLUG_PATTERN.test(foundationSlug)) {
        throw ServiceValidationError.forField('foundationSlug', 'Invalid foundationSlug format', {
          operation: 'get_engagement_org_participation',
        });
      }

      const projectSlug = this.getOptionalProjectSlug(req, 'get_engagement_org_participation');
      const response = await this.healthMetricsEngagementService.getOrgParticipation(req, { foundationSlug, projectSlug });

      logger.success(req, 'get_engagement_org_participation', startTime, {
        foundation_slug: foundationSlug,
        project_slug: projectSlug,
        row_count: response.rows.length,
      });

      res.json(response);
    } catch (error) {
      next(error);
    }
  }

  /**
   * `GET /api/analytics/engagement-non-member-participation` — every non-member org, every period.
   * The view carries no project key, so the section is foundation-scoped.
   */
  public async getEngagementNonMemberParticipation(req: Request, res: Response, next: NextFunction): Promise<void> {
    const startTime = logger.startOperation(req, 'get_engagement_non_member_participation');

    try {
      const foundationSlug = getStringQueryParam(req, 'foundationSlug');
      if (!foundationSlug) {
        throw ServiceValidationError.forField('foundationSlug', 'foundationSlug query parameter is required', {
          operation: 'get_engagement_non_member_participation',
        });
      }
      if (!SLUG_PATTERN.test(foundationSlug)) {
        throw ServiceValidationError.forField('foundationSlug', 'Invalid foundationSlug format', {
          operation: 'get_engagement_non_member_participation',
        });
      }

      const response = await this.healthMetricsEngagementService.getNonMemberParticipation(req, { foundationSlug });

      logger.success(req, 'get_engagement_non_member_participation', startTime, {
        foundation_slug: foundationSlug,
        row_count: response.rows.length,
      });

      res.json(response);
    } catch (error) {
      next(error);
    }
  }

  /**
   * `GET /api/analytics/engagement-newsletter-performance` — every period's newsletter summary and every newsletter
   * sent, one read. The period pill resolves client-side.
   */
  public async getEngagementNewsletterPerformance(req: Request, res: Response, next: NextFunction): Promise<void> {
    const startTime = logger.startOperation(req, 'get_engagement_newsletter_performance');

    try {
      const foundationSlug = getStringQueryParam(req, 'foundationSlug');
      if (!foundationSlug) {
        throw ServiceValidationError.forField('foundationSlug', 'foundationSlug query parameter is required', {
          operation: 'get_engagement_newsletter_performance',
        });
      }
      if (!SLUG_PATTERN.test(foundationSlug)) {
        throw ServiceValidationError.forField('foundationSlug', 'Invalid foundationSlug format', {
          operation: 'get_engagement_newsletter_performance',
        });
      }

      const response = await this.healthMetricsEngagementService.getNewsletterPerformance(req, { foundationSlug });

      logger.success(req, 'get_engagement_newsletter_performance', startTime, {
        foundation_slug: foundationSlug,
        measured: response.measured,
        newsletter_count: response.newsletters.length,
      });

      res.json(response);
    } catch (error) {
      next(error);
    }
  }

  /**
   * `GET /api/analytics/engagement-newsletter-recipients` — every recipient of the foundation's latest newsletter.
   * Search and the segment cut resolve client-side.
   */
  public async getEngagementNewsletterRecipients(req: Request, res: Response, next: NextFunction): Promise<void> {
    const startTime = logger.startOperation(req, 'get_engagement_newsletter_recipients');

    try {
      const foundationSlug = getStringQueryParam(req, 'foundationSlug');
      if (!foundationSlug) {
        throw ServiceValidationError.forField('foundationSlug', 'foundationSlug query parameter is required', {
          operation: 'get_engagement_newsletter_recipients',
        });
      }
      if (!SLUG_PATTERN.test(foundationSlug)) {
        throw ServiceValidationError.forField('foundationSlug', 'Invalid foundationSlug format', {
          operation: 'get_engagement_newsletter_recipients',
        });
      }

      const response = await this.healthMetricsEngagementService.getNewsletterRecipients(req, { foundationSlug });

      // Counts only: recipient names never reach the logs.
      logger.success(req, 'get_engagement_newsletter_recipients', startTime, {
        foundation_slug: foundationSlug,
        has_newsletter: response.newsletter !== null,
        recipient_count: response.recipients.length,
      });

      res.json(response);
    } catch (error) {
      next(error);
    }
  }

  /**
   * `GET /api/analytics/engagement-representatives` — every representative, every period. Search,
   * the filter cut and the period all resolve client-side, so none of them reaches the wire.
   */
  public async getEngagementRepresentatives(req: Request, res: Response, next: NextFunction): Promise<void> {
    const startTime = logger.startOperation(req, 'get_engagement_representatives');

    try {
      const foundationSlug = getStringQueryParam(req, 'foundationSlug');
      if (!foundationSlug) {
        throw ServiceValidationError.forField('foundationSlug', 'foundationSlug query parameter is required', {
          operation: 'get_engagement_representatives',
        });
      }
      if (!SLUG_PATTERN.test(foundationSlug)) {
        throw ServiceValidationError.forField('foundationSlug', 'Invalid foundationSlug format', {
          operation: 'get_engagement_representatives',
        });
      }

      const projectSlug = this.getOptionalProjectSlug(req, 'get_engagement_representatives');
      const response = await this.healthMetricsEngagementService.getRepresentatives(req, { foundationSlug, projectSlug });

      logger.success(req, 'get_engagement_representatives', startTime, {
        foundation_slug: foundationSlug,
        project_slug: projectSlug,
        row_count: response.rows.length,
      });

      res.json(response);
    } catch (error) {
      next(error);
    }
  }

  /**
   * `GET /api/analytics/events-registration-forecast` — every upcoming event's forecast headline.
   * The model is a snapshot of now, so no `range` param reaches the wire.
   */
  public async getEventsRegistrationForecast(req: Request, res: Response, next: NextFunction): Promise<void> {
    const startTime = logger.startOperation(req, 'get_events_registration_forecast');

    try {
      const foundationSlug = this.getValidatedFoundationSlug(req, 'get_events_registration_forecast');

      const response = await this.healthMetricsEventsService.getRegistrationForecast(req, { foundationSlug });

      logger.success(req, 'get_events_registration_forecast', startTime, {
        foundation_slug: foundationSlug,
        event_count: response.events.length,
      });

      res.json(response);
    } catch (error) {
      next(error);
    }
  }

  /**
   * `GET /api/analytics/events-registration-forecast-curve` — one event's pacing curve per format.
   * The foundation is required alongside the event so an id alone cannot read another foundation's.
   */
  public async getEventsRegistrationForecastCurve(req: Request, res: Response, next: NextFunction): Promise<void> {
    const startTime = logger.startOperation(req, 'get_events_registration_forecast_curve');

    try {
      const foundationSlug = this.getValidatedFoundationSlug(req, 'get_events_registration_forecast_curve');

      const eventId = getStringQueryParam(req, 'eventId');
      if (!eventId) {
        throw ServiceValidationError.forField('eventId', 'eventId query parameter is required', {
          operation: 'get_events_registration_forecast_curve',
        });
      }
      if (!EVENT_ID_PATTERN.test(eventId)) {
        throw ServiceValidationError.forField('eventId', 'Invalid eventId format', {
          operation: 'get_events_registration_forecast_curve',
        });
      }

      const response = await this.healthMetricsEventsService.getRegistrationForecastCurve(req, { foundationSlug, eventId });

      logger.success(req, 'get_events_registration_forecast_curve', startTime, {
        foundation_slug: foundationSlug,
        event_id: eventId,
        format_count: response.formats.length,
      });

      res.json(response);
    } catch (error) {
      next(error);
    }
  }

  /**
   * `GET /api/analytics/events-registration-history` — one past event's registrations per format, with no forecast.
   * The foundation is required alongside the event so an id alone cannot read another foundation's.
   */
  public async getEventsRegistrationHistory(req: Request, res: Response, next: NextFunction): Promise<void> {
    const startTime = logger.startOperation(req, 'get_events_registration_history');

    try {
      const foundationSlug = this.getValidatedFoundationSlug(req, 'get_events_registration_history');

      const eventId = getStringQueryParam(req, 'eventId');
      if (!eventId) {
        throw ServiceValidationError.forField('eventId', 'eventId query parameter is required', {
          operation: 'get_events_registration_history',
        });
      }
      if (!EVENT_ID_PATTERN.test(eventId)) {
        throw ServiceValidationError.forField('eventId', 'Invalid eventId format', {
          operation: 'get_events_registration_history',
        });
      }

      const response = await this.healthMetricsEventsService.getRegistrationHistory(req, { foundationSlug, eventId });

      logger.success(req, 'get_events_registration_history', startTime, {
        foundation_slug: foundationSlug,
        event_id: eventId,
        format_count: response.formats.length,
      });

      res.json(response);
    } catch (error) {
      next(error);
    }
  }

  /**
   * `GET /api/analytics/events-snapshot` — one event's registration weeks and sponsorship packages for the event dialog.
   * The foundation is required alongside the event so an id alone cannot read another foundation's.
   */
  public async getEventsSnapshot(req: Request, res: Response, next: NextFunction): Promise<void> {
    const startTime = logger.startOperation(req, 'get_events_snapshot');

    try {
      const foundationSlug = this.getValidatedFoundationSlug(req, 'get_events_snapshot');

      const eventId = getStringQueryParam(req, 'eventId');
      if (!eventId) {
        throw ServiceValidationError.forField('eventId', 'eventId query parameter is required', {
          operation: 'get_events_snapshot',
        });
      }
      if (!EVENT_ID_PATTERN.test(eventId)) {
        throw ServiceValidationError.forField('eventId', 'Invalid eventId format', {
          operation: 'get_events_snapshot',
        });
      }

      const response = await this.healthMetricsEventsService.getSnapshot(req, { foundationSlug, eventId });

      logger.success(req, 'get_events_snapshot', startTime, {
        foundation_slug: foundationSlug,
        event_id: eventId,
        week_count: response.weeks.length,
        package_count: response.packages.length,
      });

      res.json(response);
    } catch (error) {
      next(error);
    }
  }

  /**
   * `GET /api/analytics/events-past` — every closed event in the four periods, with each period's
   * header totals. The client picks the period, so no `range` param reaches the wire.
   */
  public async getEventsPast(req: Request, res: Response, next: NextFunction): Promise<void> {
    const startTime = logger.startOperation(req, 'get_events_past');

    try {
      const foundationSlug = this.getValidatedFoundationSlug(req, 'get_events_past');

      const response = await this.healthMetricsEventsService.getPastEvents(req, { foundationSlug });

      logger.success(req, 'get_events_past', startTime, {
        foundation_slug: foundationSlug,
        event_count: response.events.length,
      });

      res.json(response);
    } catch (error) {
      next(error);
    }
  }

  /**
   * `GET /api/analytics/events-at-a-glance` — the foundation's reach in each of the four periods.
   * The client picks the period, so no `range` param reaches the wire.
   */
  public async getEventsAtAGlance(req: Request, res: Response, next: NextFunction): Promise<void> {
    const startTime = logger.startOperation(req, 'get_events_at_a_glance');

    try {
      const foundationSlug = this.getValidatedFoundationSlug(req, 'get_events_at_a_glance');

      const response = await this.healthMetricsEventsService.getAtAGlance(req, { foundationSlug });

      logger.success(req, 'get_events_at_a_glance', startTime, {
        foundation_slug: foundationSlug,
        has_events: response.hasEvents,
      });

      res.json(response);
    } catch (error) {
      next(error);
    }
  }

  /** `GET /api/analytics/events-registrations-growth` — every year the foundation held events; the section is not period-scoped. */
  public async getEventsRegistrationsGrowth(req: Request, res: Response, next: NextFunction): Promise<void> {
    const startTime = logger.startOperation(req, 'get_events_registrations_growth');

    try {
      const foundationSlug = this.getValidatedFoundationSlug(req, 'get_events_registrations_growth');

      const response = await this.healthMetricsEventsService.getRegistrationsGrowth(req, { foundationSlug });

      logger.success(req, 'get_events_registrations_growth', startTime, {
        foundation_slug: foundationSlug,
        year_count: response.years.length,
      });

      res.json(response);
    } catch (error) {
      next(error);
    }
  }

  /** `GET /api/analytics/events-revenue` — each period's revenue headline, past events in the four periods and upcoming events. */
  public async getEventsRevenue(req: Request, res: Response, next: NextFunction): Promise<void> {
    const startTime = logger.startOperation(req, 'get_events_revenue');

    try {
      const foundationSlug = this.getValidatedFoundationSlug(req, 'get_events_revenue');

      const response = await this.healthMetricsEventsService.getRevenue(req, { foundationSlug });

      logger.success(req, 'get_events_revenue', startTime, {
        foundation_slug: foundationSlug,
        event_count: response.events.length,
      });

      res.json(response);
    } catch (error) {
      next(error);
    }
  }

  /** `GET /api/analytics/events-speakers` — each period's proposal pipeline, the top organizations and the latest proposals. */
  public async getEventsSpeakers(req: Request, res: Response, next: NextFunction): Promise<void> {
    const startTime = logger.startOperation(req, 'get_events_speakers');

    try {
      const foundationSlug = this.getValidatedFoundationSlug(req, 'get_events_speakers');

      const response = await this.healthMetricsEventsService.getSpeakers(req, { foundationSlug });

      logger.success(req, 'get_events_speakers', startTime, {
        foundation_slug: foundationSlug,
        organization_count: response.organizations.length,
        proposal_count: response.proposals.length,
      });

      res.json(response);
    } catch (error) {
      next(error);
    }
  }

  /** `GET /api/analytics/events-sponsorship` — each period's sponsorship revenue, goal, package counts and tiers. */
  public async getEventsSponsorship(req: Request, res: Response, next: NextFunction): Promise<void> {
    const startTime = logger.startOperation(req, 'get_events_sponsorship');

    try {
      const foundationSlug = this.getValidatedFoundationSlug(req, 'get_events_sponsorship');

      const response = await this.healthMetricsEventsService.getSponsorship(req, { foundationSlug });

      logger.success(req, 'get_events_sponsorship', startTime, { foundation_slug: foundationSlug, period_count: response.periods.length });

      res.json(response);
    } catch (error) {
      next(error);
    }
  }

  /** `GET /api/analytics/events-geography` — each period's countries represented and top countries by registrations. */
  public async getEventsGeography(req: Request, res: Response, next: NextFunction): Promise<void> {
    const startTime = logger.startOperation(req, 'get_events_geography');

    try {
      const foundationSlug = this.getValidatedFoundationSlug(req, 'get_events_geography');

      const response = await this.healthMetricsEventsService.getGeography(req, { foundationSlug });

      logger.success(req, 'get_events_geography', startTime, { foundation_slug: foundationSlug, period_count: response.periods.length });

      res.json(response);
    } catch (error) {
      next(error);
    }
  }

  /** `GET /api/analytics/members-growth` — every month's running total of new members. */
  public async getMembersGrowth(req: Request, res: Response, next: NextFunction): Promise<void> {
    const startTime = logger.startOperation(req, 'get_members_growth');

    try {
      const foundationSlug = this.getValidatedFoundationSlug(req, 'get_members_growth');

      const response = await this.healthMetricsMembersService.getGrowth(req, { foundationSlug });

      logger.success(req, 'get_members_growth', startTime, { foundation_slug: foundationSlug, month_count: response.months.length });

      res.json(response);
    } catch (error) {
      next(error);
    }
  }

  /** `GET /api/analytics/members-tiers` — every year's members and revenue per tier. */
  public async getMembersTiers(req: Request, res: Response, next: NextFunction): Promise<void> {
    const startTime = logger.startOperation(req, 'get_members_tiers');

    try {
      const foundationSlug = this.getValidatedFoundationSlug(req, 'get_members_tiers');

      const response = await this.healthMetricsMembersService.getTiers(req, { foundationSlug });

      logger.success(req, 'get_members_tiers', startTime, { foundation_slug: foundationSlug, row_count: response.rows.length });

      res.json(response);
    } catch (error) {
      next(error);
    }
  }

  /** `GET /api/analytics/members-directory` — one page of the foundation's members, with the period's activity. */
  public async getMembersDirectory(req: Request, res: Response, next: NextFunction): Promise<void> {
    const startTime = logger.startOperation(req, 'get_members_directory');

    try {
      const foundationSlug = this.getValidatedFoundationSlug(req, 'get_members_directory');

      const range = assertHealthMetricsRange(getStringQueryParam(req, 'range') || 'YTD', 'get_members_directory');
      if (!isSupportedMembersRange(range)) {
        throw ServiceValidationError.forField('range', 'The members directory has no data for this range', { operation: 'get_members_directory' });
      }

      const nps = getStringQueryParam(req, 'nps') ?? '';
      if (nps && !MEMBERS_DIRECTORY_NPS_CATEGORIES.has(nps)) {
        throw ServiceValidationError.forField('nps', `Invalid nps value. Allowed: ${[...MEMBERS_DIRECTORY_NPS_CATEGORIES].join(', ')}`, {
          operation: 'get_members_directory',
        });
      }

      // Tiers are free text in the view, so the value is only bound, never matched against a list.
      const tier = (getStringQueryParam(req, 'tier') ?? '').trim();
      if (tier.length > HEALTH_METRICS_MEMBERS_DIRECTORY_MAX_TIER_LENGTH) {
        throw ServiceValidationError.forField('tier', 'tier is too long', { operation: 'get_members_directory' });
      }

      const search = (getStringQueryParam(req, 'search') ?? '').trim().slice(0, HEALTH_METRICS_MEMBERS_DIRECTORY_MAX_SEARCH_LENGTH);
      const { pageSize, offset } = parseOffsetPagination(req, {
        defaultPageSize: HEALTH_METRICS_MEMBERS_DIRECTORY_PAGE_SIZE,
        maxPageSize: HEALTH_METRICS_MEMBERS_DIRECTORY_MAX_PAGE_SIZE,
      });

      const response = await this.healthMetricsMembersService.getDirectory(req, {
        foundationSlug,
        range,
        tier,
        nps: nps as HealthMetricsMembersNpsCategory | '',
        search,
        offset,
        pageSize,
        // Only an allowed column and a known direction pass; anything else is the view's own rank.
        sort: parseHealthMetricsTableSort(
          getStringQueryParam(req, 'sortKey'),
          getStringQueryParam(req, 'sortDir'),
          HEALTH_METRICS_MEMBERS_DIRECTORY_SORT_COLUMNS.map((column) => column.key)
        ),
      });

      // The search text stays out of this metadata; it can only match member names, which the request URL also logs.
      logger.success(req, 'get_members_directory', startTime, {
        foundation_slug: foundationSlug,
        range,
        has_tier: tier.length > 0,
        nps: nps || null,
        has_search: search.length > 0,
        total_records: response.totalRecords,
        scope_total: response.scopeTotal,
      });

      res.json(response);
    } catch (error) {
      next(error);
    }
  }

  /** `GET /api/analytics/members-directory-tiers` — the foundation's tiers for the directory's tier filter. */
  public async getMembersDirectoryTiers(req: Request, res: Response, next: NextFunction): Promise<void> {
    const startTime = logger.startOperation(req, 'get_members_directory_tiers');

    try {
      const foundationSlug = this.getValidatedFoundationSlug(req, 'get_members_directory_tiers');
      const response = await this.healthMetricsMembersService.getDirectoryTiers(req, { foundationSlug });

      logger.success(req, 'get_members_directory_tiers', startTime, { foundation_slug: foundationSlug, tier_count: response.tiers.length });

      res.json(response);
    } catch (error) {
      next(error);
    }
  }

  /** `GET /api/analytics/members-at-risk` — the foundation's members 60+ days overdue, one page at a time, with the balance totals. */
  public async getMembersAtRisk(req: Request, res: Response, next: NextFunction): Promise<void> {
    const startTime = logger.startOperation(req, 'get_members_at_risk');

    try {
      const foundationSlug = this.getValidatedFoundationSlug(req, 'get_members_at_risk');

      const bucket = getStringQueryParam(req, 'bucket') || 'all';
      if (!MEMBERS_AT_RISK_FILTERS.has(bucket)) {
        throw ServiceValidationError.forField('bucket', `Invalid bucket value. Allowed: ${[...MEMBERS_AT_RISK_FILTERS].join(', ')}`, {
          operation: 'get_members_at_risk',
        });
      }

      const { pageSize, offset } = parseOffsetPagination(req, {
        defaultPageSize: HEALTH_METRICS_MEMBERS_AT_RISK_PAGE_SIZE,
        maxPageSize: HEALTH_METRICS_MEMBERS_AT_RISK_MAX_PAGE_SIZE,
      });

      const response = await this.healthMetricsMembersService.getAtRisk(req, {
        foundationSlug,
        bucket: bucket as HealthMetricsMembersAtRiskFilter,
        offset,
        pageSize,
        // Only an allowed column and a known direction pass; anything else is the view's own rank.
        sort: parseHealthMetricsTableSort(
          getStringQueryParam(req, 'sortKey'),
          getStringQueryParam(req, 'sortDir'),
          HEALTH_METRICS_MEMBERS_AT_RISK_SORT_COLUMNS.map((column) => column.key)
        ),
      });

      logger.success(req, 'get_members_at_risk', startTime, {
        foundation_slug: foundationSlug,
        bucket,
        total_records: response.totalRecords,
        member_count: response.summary.memberCount,
      });

      res.json(response);
    } catch (error) {
      next(error);
    }
  }

  /** `GET /api/analytics/members-renewals` — the foundation's renewals in a window, one page at a time, with the window's totals. */
  public async getMembersRenewals(req: Request, res: Response, next: NextFunction): Promise<void> {
    const startTime = logger.startOperation(req, 'get_members_renewals');

    try {
      const foundationSlug = this.getValidatedFoundationSlug(req, 'get_members_renewals');

      const window = getStringQueryParam(req, 'window') || HEALTH_METRICS_MEMBERS_RENEWALS_WINDOWS[0];
      if (!MEMBERS_RENEWALS_WINDOWS.has(window)) {
        throw ServiceValidationError.forField('window', `Invalid window value. Allowed: ${[...MEMBERS_RENEWALS_WINDOWS].join(', ')}`, {
          operation: 'get_members_renewals',
        });
      }

      const { pageSize, offset } = parseOffsetPagination(req, {
        defaultPageSize: HEALTH_METRICS_MEMBERS_RENEWALS_PAGE_SIZE,
        maxPageSize: HEALTH_METRICS_MEMBERS_RENEWALS_MAX_PAGE_SIZE,
      });

      const response = await this.healthMetricsMembersService.getRenewals(req, {
        foundationSlug,
        window: window as HealthMetricsMembersRenewalsWindow,
        offset,
        pageSize,
        // Only an allowed column and a known direction pass; anything else is the highest dues first.
        sort: parseHealthMetricsTableSort(
          getStringQueryParam(req, 'sortKey'),
          getStringQueryParam(req, 'sortDir'),
          HEALTH_METRICS_MEMBERS_RENEWALS_SORT_COLUMNS.map((column) => column.key)
        ),
      });

      logger.success(req, 'get_members_renewals', startTime, {
        foundation_slug: foundationSlug,
        window,
        total_records: response.totalRecords,
      });

      res.json(response);
    } catch (error) {
      next(error);
    }
  }

  /** `GET /api/analytics/members-board-attendance` — both cohorts' figures for a period, and one page of a cohort's meetings. */
  public async getMembersBoardAttendance(req: Request, res: Response, next: NextFunction): Promise<void> {
    const startTime = logger.startOperation(req, 'get_members_board_attendance');

    try {
      const foundationSlug = this.getValidatedFoundationSlug(req, 'get_members_board_attendance');

      const range = assertHealthMetricsRange(getStringQueryParam(req, 'range') || 'YTD', 'get_members_board_attendance');
      if (!isSupportedMembersRange(range)) {
        throw ServiceValidationError.forField('range', 'Board attendance has no data for this range', { operation: 'get_members_board_attendance' });
      }

      const cohort = getStringQueryParam(req, 'cohort') || HEALTH_METRICS_MEMBERS_BOARD_COHORTS[0];
      if (!MEMBERS_BOARD_COHORTS.has(cohort)) {
        throw ServiceValidationError.forField('cohort', `Invalid cohort value. Allowed: ${[...MEMBERS_BOARD_COHORTS].join(', ')}`, {
          operation: 'get_members_board_attendance',
        });
      }

      const { pageSize, offset } = parseOffsetPagination(req, {
        defaultPageSize: HEALTH_METRICS_MEMBERS_BOARD_PAGE_SIZE,
        maxPageSize: HEALTH_METRICS_MEMBERS_BOARD_MAX_PAGE_SIZE,
      });

      const response = await this.healthMetricsMembersService.getBoardAttendance(req, {
        foundationSlug,
        range,
        cohort: cohort as HealthMetricsMembersBoardCohort,
        offset,
        pageSize,
        // Only an allowed column and a known direction pass; anything else is the newest meeting first.
        sort: parseHealthMetricsTableSort(
          getStringQueryParam(req, 'sortKey'),
          getStringQueryParam(req, 'sortDir'),
          HEALTH_METRICS_MEMBERS_BOARD_SORT_COLUMNS.map((column) => column.key)
        ),
      });

      logger.success(req, 'get_members_board_attendance', startTime, {
        foundation_slug: foundationSlug,
        range,
        cohort,
        total_records: response.totalRecords,
      });

      res.json(response);
    } catch (error) {
      next(error);
    }
  }

  /** `GET /api/analytics/members-nps` — member satisfaction per audience surveyed in a period, and one audience's waves. */
  public async getMembersNps(req: Request, res: Response, next: NextFunction): Promise<void> {
    const startTime = logger.startOperation(req, 'get_members_nps');

    try {
      const foundationSlug = this.getValidatedFoundationSlug(req, 'get_members_nps');

      const range = assertHealthMetricsRange(getStringQueryParam(req, 'range') || 'YTD', 'get_members_nps');
      if (!isSupportedMembersRange(range)) {
        throw ServiceValidationError.forField('range', 'Member satisfaction has no data for this range', { operation: 'get_members_nps' });
      }

      // Audiences are the view's own values, so the read matches against them rather than an allowlist.
      const audience = (getStringQueryParam(req, 'audience') ?? '').trim().slice(0, HEALTH_METRICS_MEMBERS_NPS_MAX_AUDIENCE_LENGTH) || null;

      const response = await this.healthMetricsMembersService.getNps(req, { foundationSlug, range, audience });

      logger.success(req, 'get_members_nps', startTime, {
        foundation_slug: foundationSlug,
        range,
        audience_count: response.audiences.length,
        trend_count: response.trend.length,
      });

      res.json(response);
    } catch (error) {
      next(error);
    }
  }

  /** `GET /api/analytics/members-churn` — every year's revenue and logo churn, overall and per tier. */
  public async getMembersChurn(req: Request, res: Response, next: NextFunction): Promise<void> {
    const startTime = logger.startOperation(req, 'get_members_churn');

    try {
      const foundationSlug = this.getValidatedFoundationSlug(req, 'get_members_churn');

      const response = await this.healthMetricsMembersService.getChurn(req, { foundationSlug });

      logger.success(req, 'get_members_churn', startTime, {
        foundation_slug: foundationSlug,
        year_count: response.years.length,
        tier_count: response.tiers.length,
      });

      res.json(response);
    } catch (error) {
      next(error);
    }
  }

  /** `GET /api/analytics/members-churn-departures` — one page of the memberships lost in a year (non-renewals and downgrades). */
  public async getMembersChurnDepartures(req: Request, res: Response, next: NextFunction): Promise<void> {
    const startTime = logger.startOperation(req, 'get_members_churn_departures');

    try {
      const foundationSlug = this.getValidatedFoundationSlug(req, 'get_members_churn_departures');

      const rawYear = getStringQueryParam(req, 'year') ?? '';
      if (!YEAR_PATTERN.test(rawYear)) {
        throw ServiceValidationError.forField('year', 'year must be a four-digit year', { operation: 'get_members_churn_departures' });
      }

      const { pageSize, offset } = parseOffsetPagination(req, {
        defaultPageSize: HEALTH_METRICS_MEMBERS_CHURN_DEPARTURES_PAGE_SIZE,
        maxPageSize: HEALTH_METRICS_MEMBERS_CHURN_DEPARTURES_MAX_PAGE_SIZE,
      });

      const year = Number(rawYear);
      const response = await this.healthMetricsMembersService.getChurnDepartures(req, {
        foundationSlug,
        year,
        offset,
        pageSize,
        // Only an allowed column and a known direction pass; anything else is the view's own rank.
        sort: parseHealthMetricsTableSort(
          getStringQueryParam(req, 'sortKey'),
          getStringQueryParam(req, 'sortDir'),
          HEALTH_METRICS_MEMBERS_CHURN_DEPARTURES_SORT_COLUMNS.map((column) => column.key)
        ),
      });

      logger.success(req, 'get_members_churn_departures', startTime, {
        foundation_slug: foundationSlug,
        year,
        row_count: response.rows.length,
        total_records: response.totalRecords,
      });

      res.json(response);
    } catch (error) {
      next(error);
    }
  }

  /** `GET /api/analytics/events-organizations` — one page of the organizations active at the foundation's events in a period. */
  public async getEventsOrganizations(req: Request, res: Response, next: NextFunction): Promise<void> {
    const startTime = logger.startOperation(req, 'get_events_organizations');

    try {
      const foundationSlug = this.getValidatedFoundationSlug(req, 'get_events_organizations');

      const range = assertHealthMetricsRange(getStringQueryParam(req, 'range') || 'YTD', 'get_events_organizations');
      if (!isSupportedEventsRange(range)) {
        throw ServiceValidationError.forField('range', 'Companies at events have no data for this range', { operation: 'get_events_organizations' });
      }

      const segment = getStringQueryParam(req, 'segment') || 'all';
      if (!EVENTS_ORGANIZATIONS_SEGMENTS.has(segment)) {
        throw ServiceValidationError.forField('segment', `Invalid segment value. Allowed: ${[...EVENTS_ORGANIZATIONS_SEGMENTS].join(', ')}`, {
          operation: 'get_events_organizations',
        });
      }

      const search = (getStringQueryParam(req, 'search') ?? '').trim().slice(0, HEALTH_METRICS_EVENTS_ORGANIZATIONS_MAX_SEARCH_LENGTH);
      const { pageSize, offset } = parseOffsetPagination(req, {
        defaultPageSize: HEALTH_METRICS_EVENTS_ORGANIZATIONS_PAGE_SIZE,
        maxPageSize: HEALTH_METRICS_EVENTS_ORGANIZATIONS_MAX_PAGE_SIZE,
      });

      const response = await this.healthMetricsEventsService.getOrganizations(req, {
        foundationSlug,
        range,
        segment: segment as HealthMetricsEventsOrganizationsSegment,
        search,
        offset,
        pageSize,
        // Only an allowed column and a known direction pass; anything else is the view's own rank.
        sort: parseHealthMetricsTableSort(
          getStringQueryParam(req, 'sortKey'),
          getStringQueryParam(req, 'sortDir'),
          HEALTH_METRICS_EVENTS_ORGANIZATIONS_SORT_COLUMNS.map((column) => column.key)
        ),
      });

      // The search text stays out of this metadata; it can only match organization names, which the request URL also logs.
      logger.success(req, 'get_events_organizations', startTime, {
        foundation_slug: foundationSlug,
        range,
        segment,
        has_search: search.length > 0,
        total_records: response.totalRecords,
        scope_total: response.scopeTotal,
      });

      res.json(response);
    } catch (error) {
      next(error);
    }
  }

  /** `GET /api/analytics/events-speaker-proposals` — one page of a period's proposals, cut by event and status. */
  public async getEventsSpeakerProposals(req: Request, res: Response, next: NextFunction): Promise<void> {
    const startTime = logger.startOperation(req, 'get_events_speaker_proposals');

    try {
      const foundationSlug = this.getValidatedFoundationSlug(req, 'get_events_speaker_proposals');

      const range = assertHealthMetricsRange(getStringQueryParam(req, 'range') || 'YTD', 'get_events_speaker_proposals');
      if (!isSupportedEventsRange(range)) {
        throw ServiceValidationError.forField('range', 'Speaker proposals have no data for this range', { operation: 'get_events_speaker_proposals' });
      }

      const eventId = getStringQueryParam(req, 'eventId') ?? '';
      if (eventId && !EVENT_ID_PATTERN.test(eventId)) {
        throw ServiceValidationError.forField('eventId', 'Invalid eventId format', { operation: 'get_events_speaker_proposals' });
      }

      const status = getStringQueryParam(req, 'status') ?? '';
      if (status && !EVENTS_SPEAKER_PROPOSAL_STATUSES.has(status)) {
        throw ServiceValidationError.forField('status', `Invalid status value. Allowed: ${[...EVENTS_SPEAKER_PROPOSAL_STATUSES].join(', ')}`, {
          operation: 'get_events_speaker_proposals',
        });
      }

      const { pageSize, offset } = parseOffsetPagination(req, {
        defaultPageSize: HEALTH_METRICS_EVENTS_SPEAKER_PROPOSALS_PAGE_SIZE,
        maxPageSize: HEALTH_METRICS_EVENTS_SPEAKER_PROPOSALS_MAX_PAGE_SIZE,
      });

      const response = await this.healthMetricsEventsService.getSpeakerProposalsPage(req, {
        foundationSlug,
        range,
        eventId,
        status: status ? (status as HealthMetricsEventsSpeakersStatusGroup) : null,
        offset,
        pageSize,
        includeEvents: getStringQueryParam(req, 'includeEvents') === 'true',
        // Only an allowed column and a known direction pass; anything else is the most recent first.
        sort: parseHealthMetricsTableSort(
          getStringQueryParam(req, 'sortKey'),
          getStringQueryParam(req, 'sortDir'),
          HEALTH_METRICS_EVENTS_SPEAKER_PROPOSAL_SORT_COLUMNS.map((column) => column.key)
        ),
      });

      logger.success(req, 'get_events_speaker_proposals', startTime, {
        foundation_slug: foundationSlug,
        range,
        event_id: eventId || undefined,
        status: status || undefined,
        offset,
        total_records: response.totalRecords,
      });

      res.json(response);
    } catch (error) {
      next(error);
    }
  }

  /** `GET /api/analytics/non-members-orgs` — one page of the non-member organizations active in a period. */
  public async getNonMembersOrgs(req: Request, res: Response, next: NextFunction): Promise<void> {
    const startTime = logger.startOperation(req, 'get_non_members_orgs');

    try {
      const foundationSlug = this.getValidatedFoundationSlug(req, 'get_non_members_orgs');

      const range = assertHealthMetricsRange(getStringQueryParam(req, 'range') || 'YTD', 'get_non_members_orgs');
      if (!isSupportedNonMembersRange(range)) {
        throw ServiceValidationError.forField('range', 'Company participation has no data for this range', { operation: 'get_non_members_orgs' });
      }

      const filter = getStringQueryParam(req, 'filter') || 'all';
      if (!NON_MEMBERS_ORGS_FILTERS.has(filter)) {
        throw ServiceValidationError.forField('filter', `Invalid filter value. Allowed: ${[...NON_MEMBERS_ORGS_FILTERS].join(', ')}`, {
          operation: 'get_non_members_orgs',
        });
      }

      const search = (getStringQueryParam(req, 'search') ?? '').trim().slice(0, HEALTH_METRICS_NON_MEMBERS_ORGS_MAX_SEARCH_LENGTH);
      const { pageSize, offset } = parseOffsetPagination(req, {
        defaultPageSize: HEALTH_METRICS_NON_MEMBERS_ORGS_PAGE_SIZE,
        maxPageSize: HEALTH_METRICS_NON_MEMBERS_ORGS_MAX_PAGE_SIZE,
      });

      const response = await this.healthMetricsNonMembersService.getOrgs(req, {
        foundationSlug,
        range,
        filter: filter as HealthMetricsNonMembersOrgsFilter,
        search,
        offset,
        pageSize,
        sort: parseHealthMetricsTableSort(
          getStringQueryParam(req, 'sortKey'),
          getStringQueryParam(req, 'sortDir'),
          HEALTH_METRICS_NON_MEMBERS_ORGS_SORT_COLUMNS.map((column) => column.key)
        ),
      });

      // The search text stays out of this metadata; it can only match organization names, which the request URL also logs.
      logger.success(req, 'get_non_members_orgs', startTime, {
        foundation_slug: foundationSlug,
        range,
        filter,
        has_search: search.length > 0,
        total_records: response.totalRecords,
        scope_total: response.scopeTotal,
      });

      res.json(response);
    } catch (error) {
      next(error);
    }
  }

  /** `GET /api/analytics/non-members-people` — one page of the non-member individuals who attended meetings in a period. */
  public async getNonMembersPeople(req: Request, res: Response, next: NextFunction): Promise<void> {
    const startTime = logger.startOperation(req, 'get_non_members_people');

    try {
      const foundationSlug = this.getValidatedFoundationSlug(req, 'get_non_members_people');

      const range = assertHealthMetricsRange(getStringQueryParam(req, 'range') || 'YTD', 'get_non_members_people');
      if (!isSupportedNonMembersRange(range)) {
        throw ServiceValidationError.forField('range', 'People has no data for this range', { operation: 'get_non_members_people' });
      }

      const search = (getStringQueryParam(req, 'search') ?? '').trim().slice(0, HEALTH_METRICS_NON_MEMBERS_PEOPLE_MAX_SEARCH_LENGTH);
      const { pageSize, offset } = parseOffsetPagination(req, {
        defaultPageSize: HEALTH_METRICS_NON_MEMBERS_PEOPLE_PAGE_SIZE,
        maxPageSize: HEALTH_METRICS_NON_MEMBERS_PEOPLE_MAX_PAGE_SIZE,
      });

      const response = await this.healthMetricsNonMembersService.getPeople(req, {
        foundationSlug,
        range,
        search,
        offset,
        pageSize,
        sort: parseHealthMetricsTableSort(
          getStringQueryParam(req, 'sortKey'),
          getStringQueryParam(req, 'sortDir'),
          HEALTH_METRICS_NON_MEMBERS_PEOPLE_SORT_COLUMNS.map((column) => column.key)
        ),
      });

      // Counts only: the search text can name a person, so it stays out of this metadata.
      logger.success(req, 'get_non_members_people', startTime, {
        foundation_slug: foundationSlug,
        range,
        has_search: search.length > 0,
        total_records: response.totalRecords,
        scope_total: response.scopeTotal,
      });

      res.json(response);
    } catch (error) {
      next(error);
    }
  }

  /** `GET /api/analytics/non-members-conversion` — the period's pipeline estimate, high-fit and new counts, and its warmest companies (any fit band). */
  public async getNonMembersConversion(req: Request, res: Response, next: NextFunction): Promise<void> {
    const startTime = logger.startOperation(req, 'get_non_members_conversion');

    try {
      const foundationSlug = this.getValidatedFoundationSlug(req, 'get_non_members_conversion');

      const range = assertHealthMetricsRange(getStringQueryParam(req, 'range') || 'YTD', 'get_non_members_conversion');
      if (!isSupportedNonMembersRange(range)) {
        throw ServiceValidationError.forField('range', 'Conversion opportunity has no data for this range', { operation: 'get_non_members_conversion' });
      }

      const response = await this.healthMetricsNonMembersService.getConversion(req, { foundationSlug, range });

      // Counts only: the warmest list names organizations, so it stays out of this metadata.
      logger.success(req, 'get_non_members_conversion', startTime, {
        foundation_slug: foundationSlug,
        range,
        measured: response.measured,
        high_fit_count: response.highFitCount,
        warmest_count: response.warmest.length,
      });

      res.json(response);
    } catch (error) {
      next(error);
    }
  }

  /** `GET /api/analytics/training-enrollment` — every period's enrollment, certification and revenue KPIs, by-type split and yearly trend. */
  public async getTrainingEnrollment(req: Request, res: Response, next: NextFunction): Promise<void> {
    const startTime = logger.startOperation(req, 'get_training_enrollment');

    try {
      const foundationSlug = this.getValidatedFoundationSlug(req, 'get_training_enrollment');

      const response = await this.healthMetricsTrainingService.getEnrollment(req, { foundationSlug });

      logger.success(req, 'get_training_enrollment', startTime, {
        foundation_slug: foundationSlug,
        measured: response.measured,
        delivery_type_count: response.periods.YTD.byType.length,
        trend_year_count: response.trend.length,
      });

      res.json(response);
    } catch (error) {
      next(error);
    }
  }

  /** `GET /api/analytics/training-courses` — one page of every course the foundation has ever had an enrollment in. */
  public async getTrainingCourses(req: Request, res: Response, next: NextFunction): Promise<void> {
    const startTime = logger.startOperation(req, 'get_training_courses');

    try {
      const foundationSlug = this.getValidatedFoundationSlug(req, 'get_training_courses');
      const range = assertHealthMetricsRange(getStringQueryParam(req, 'range') || 'YTD', 'get_training_courses');
      if (!isSupportedTrainingRange(range)) {
        throw ServiceValidationError.forField('range', 'Training courses have no data for this range', { operation: 'get_training_courses' });
      }

      // An older client's value still means its cut, so a tab open across a deploy keeps working.
      const requestedType = getStringQueryParam(req, 'type') || 'all';
      const type = Object.hasOwn(HEALTH_METRICS_TRAINING_COURSES_LEGACY_TYPES, requestedType)
        ? HEALTH_METRICS_TRAINING_COURSES_LEGACY_TYPES[requestedType]
        : requestedType;
      if (!TRAINING_COURSES_TYPES.has(type)) {
        throw ServiceValidationError.forField('type', `Invalid type value. Allowed: ${[...TRAINING_COURSES_TYPES].join(', ')}`, {
          operation: 'get_training_courses',
        });
      }

      const search = (getStringQueryParam(req, 'search') ?? '').trim().slice(0, HEALTH_METRICS_TRAINING_COURSES_MAX_SEARCH_LENGTH);
      const { pageSize, offset } = parseOffsetPagination(req, {
        defaultPageSize: HEALTH_METRICS_TRAINING_COURSES_PAGE_SIZE,
        maxPageSize: HEALTH_METRICS_TRAINING_COURSES_MAX_PAGE_SIZE,
      });

      const response = await this.healthMetricsTrainingService.getCourses(req, {
        foundationSlug,
        range,
        type: type as HealthMetricsTrainingCoursesType,
        search,
        offset,
        pageSize,
        sort: parseHealthMetricsTableSort(
          getStringQueryParam(req, 'sortKey'),
          getStringQueryParam(req, 'sortDir'),
          HEALTH_METRICS_TRAINING_COURSES_SORT_COLUMNS.map((column) => column.key)
        ),
      });

      // The search text stays out of this metadata; it can only match course names, which the request URL also logs.
      logger.success(req, 'get_training_courses', startTime, {
        foundation_slug: foundationSlug,
        range,
        type,
        has_search: search.length > 0,
        total_records: response.totalRecords,
        scope_total: response.scopeTotal,
        active_total: response.activeTotal,
      });

      res.json(response);
    } catch (error) {
      next(error);
    }
  }

  /** `GET /api/analytics/overview-participating-orgs` — members and non-members in every period, for the Overview card. */
  public async getOverviewParticipatingOrgs(req: Request, res: Response, next: NextFunction): Promise<void> {
    await this.readOverviewCard(
      req,
      res,
      next,
      'get_overview_participating_orgs',
      (query) => this.healthMetricsOverviewService.getParticipatingOrgs(req, query),
      (response) => ({
        measured: response.measured,
      })
    );
  }

  /** `GET /api/analytics/overview-nps` — the Board audience's survey in every period. */
  public async getOverviewNps(req: Request, res: Response, next: NextFunction): Promise<void> {
    await this.readOverviewCard(
      req,
      res,
      next,
      'get_overview_nps',
      (query) => this.healthMetricsOverviewService.getNps(req, query),
      (response) => ({
        surveyed_period_count: Object.values(response.periods).filter(Boolean).length,
      })
    );
  }

  /** `GET /api/analytics/overview-churn` — the foundation's churn and each tier's in every period. */
  public async getOverviewChurn(req: Request, res: Response, next: NextFunction): Promise<void> {
    await this.readOverviewCard(
      req,
      res,
      next,
      'get_overview_churn',
      (query) => this.healthMetricsOverviewService.getChurn(req, query),
      (response) => ({
        measured: response.periods.YTD.totals !== null,
        tier_count: response.periods.YTD.tiers.length,
      })
    );
  }

  /** `GET /api/analytics/overview-outstanding-balance` — every period's overdue membership invoices, split by risk. */
  public async getOverviewOutstandingBalance(req: Request, res: Response, next: NextFunction): Promise<void> {
    await this.readOverviewCard(
      req,
      res,
      next,
      'get_overview_outstanding_balance',
      (query) => this.healthMetricsOverviewService.getOutstandingBalance(req, query),
      (response) => ({
        measured: response.measured,
      })
    );
  }

  /** `GET /api/analytics/overview-events` — upcoming events and every period's past events. */
  public async getOverviewEvents(req: Request, res: Response, next: NextFunction): Promise<void> {
    await this.readOverviewCard(
      req,
      res,
      next,
      'get_overview_events',
      (query) => this.healthMetricsOverviewService.getEvents(req, query),
      (response) => ({
        upcoming_count: response.upcoming.length,
        past_count: response.past.length,
        truncated: response.truncated,
      })
    );
  }

  /** `GET /api/analytics/overview-board` — board meetings, average attendance and members in every period. */
  public async getOverviewBoard(req: Request, res: Response, next: NextFunction): Promise<void> {
    await this.readOverviewCard(
      req,
      res,
      next,
      'get_overview_board',
      (query) => this.healthMetricsOverviewService.getBoard(req, query),
      (response) => ({
        member_count: response.members.length,
      })
    );
  }

  /** `GET /api/analytics/overview-code` — contributors in every period and the all-time roles. */
  public async getOverviewCode(req: Request, res: Response, next: NextFunction): Promise<void> {
    await this.readOverviewCard(
      req,
      res,
      next,
      'get_overview_code',
      (query) => this.healthMetricsOverviewService.getCode(req, query),
      (response) => ({
        measured: response.measured,
      })
    );
  }

  /** `GET /api/analytics/overview-newsletters` — the newsletter summary in every period and each newsletter sent. */
  public async getOverviewNewsletters(req: Request, res: Response, next: NextFunction): Promise<void> {
    await this.readOverviewCard(
      req,
      res,
      next,
      'get_overview_newsletters',
      (query) => this.healthMetricsOverviewService.getNewsletters(req, query),
      (response) => ({
        measured: response.measured,
        newsletter_count: response.newsletters.length,
      })
    );
  }

  /** One Overview card read: validate the foundation, read every period, log counts only. */
  private async readOverviewCard<T>(
    req: Request,
    res: Response,
    next: NextFunction,
    operation: string,
    read: (query: HealthMetricsOverviewQuery) => Promise<T>,
    summarize: (response: T) => Record<string, unknown>
  ): Promise<void> {
    const startTime = logger.startOperation(req, operation);

    try {
      const foundationSlug = this.getValidatedFoundationSlug(req, operation);

      const response = await read({ foundationSlug });

      logger.success(req, operation, startTime, { foundation_slug: foundationSlug, ...summarize(response) });

      res.json(response);
    } catch (error) {
      next(error);
    }
  }

  /** A required, well-formed `foundationSlug` query param for the Events handlers. */
  private getValidatedFoundationSlug(req: Request, operation: string): string {
    const foundationSlug = getStringQueryParam(req, 'foundationSlug');
    if (!foundationSlug) {
      throw ServiceValidationError.forField('foundationSlug', 'foundationSlug query parameter is required', { operation });
    }
    if (!SLUG_PATTERN.test(foundationSlug)) {
      throw ServiceValidationError.forField('foundationSlug', 'Invalid foundationSlug format', { operation });
    }

    return foundationSlug;
  }

  /** An optional, well-formed `projectSlug` query param; `null` is the all-projects scope. */
  private getOptionalProjectSlug(req: Request, operation: string): string | null {
    const projectSlug = getStringQueryParam(req, 'projectSlug');
    // The page no longer sends one; the filter stays until Engagement moves to its new models.
    if (projectSlug && !HEALTH_METRICS_PROJECT_SLUG_PATTERN.test(projectSlug)) {
      throw ServiceValidationError.forField('projectSlug', 'Invalid projectSlug format', { operation });
    }

    return projectSlug || null;
  }

  /**
   * Parse and validate a comma-separated slugs query parameter.
   * @throws ServiceValidationError if the parameter is missing, empty, exceeds max count, or has invalid format
   */
  private parseAndValidateSlugs(req: Request, maxCount: number = 25): string[] {
    const slugsParam = getStringQueryParam(req, 'slugs');

    if (!slugsParam) {
      throw ServiceValidationError.forField('slugs', 'slugs query parameter is required', {
        operation: 'get_multi_foundation_summary',
      });
    }

    const slugs = [
      ...new Set(
        slugsParam
          .split(',')
          .map((s) => s.trim())
          .filter((s) => s.length > 0)
      ),
    ];

    if (slugs.length === 0) {
      throw ServiceValidationError.forField('slugs', 'At least one foundation slug is required', {
        operation: 'get_multi_foundation_summary',
      });
    }

    if (slugs.length > maxCount) {
      throw ServiceValidationError.forField('slugs', `Maximum of ${maxCount} foundation slugs allowed per request`, {
        operation: 'get_multi_foundation_summary',
      });
    }

    for (const slug of slugs) {
      if (!SLUG_PATTERN.test(slug) || slug.length > NAME_MAX_LENGTH) {
        throw ServiceValidationError.forField('slugs', `Invalid foundation slug format: ${slug}`, {
          operation: 'get_multi_foundation_summary',
        });
      }
    }

    return slugs;
  }

  /**
   * Parse and validate the `accountId` query parameter (single Salesforce account ID); enforces presence and 15/18-char alphanumeric format.
   * Every route that uses it sits behind `requireOrgAnalyticsAccess`, which already admits only the canonical 18-char id.
   */
  private parseAccountIdParam(req: Request, operation: string): string {
    const accountId = getStringQueryParam(req, 'accountId');
    if (!accountId) {
      throw ServiceValidationError.forField('accountId', 'accountId query parameter is required', { operation });
    }
    if (!SALESFORCE_ACCOUNT_ID_PATTERN.test(accountId)) {
      throw ServiceValidationError.forField('accountId', 'Invalid Salesforce accountId format', { operation });
    }
    return accountId;
  }

  /**
   * Parse and validate the `accountIds` query parameter (comma-separated
   * Salesforce account IDs). De-duplicates, enforces a 50-id ceiling, and
   * checks each id matches the Salesforce 15/18-char alphanumeric format.
   * `filterReadableAccountIds` then keeps only canonical 18-char ids the caller holds `b2b_org#auditor` on.
   */
  private parseAccountIdsParam(req: Request, operation: string): string[] {
    const raw = getStringQueryParam(req, 'accountIds');
    if (!raw) {
      throw ServiceValidationError.forField('accountIds', 'accountIds query parameter is required', { operation });
    }

    const ids = [
      ...new Set(
        raw
          .split(',')
          .map((s) => s.trim())
          .filter((s) => s.length > 0)
      ),
    ];

    if (ids.length === 0) {
      throw ServiceValidationError.forField('accountIds', 'At least one accountId is required', { operation });
    }

    const MAX_ACCOUNT_IDS = 50;
    if (ids.length > MAX_ACCOUNT_IDS) {
      throw ServiceValidationError.forField('accountIds', `Maximum of ${MAX_ACCOUNT_IDS} accountIds allowed per request`, { operation });
    }

    for (const id of ids) {
      if (!SALESFORCE_ACCOUNT_ID_PATTERN.test(id)) {
        throw ServiceValidationError.forField('accountIds', 'Invalid Salesforce accountId format', { operation });
      }
    }

    return ids;
  }
}
