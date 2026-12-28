// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

// Generated with [Claude Code](https://claude.ai/code)

import {
  CdpCompanySearchResponse,
  CdpOrganization,
  CertifiedEmployeesMonthlyRow,
  CertifiedEmployeesResponse,
  MembershipTierClass,
  OrgLensAccountContextResponse,
  FoundationCompanyBusFactorResponse,
  FoundationCompanyBusFactorRow,
  MembershipTierResponse,
  MembershipTierRow,
  OrgContributorsMonthlyResponse,
  OrgContributorsMonthlyRow,
  OrgContributorsProjectDistributionResponse,
  OrgContributorsProjectDistributionRow,
  OrgEventAttendeesMonthlyResponse,
  OrgEventSpeakersMonthlyResponse,
  OrgCertifiedEmployeesDistributionItem,
  OrgCertifiedEmployeesDistributionResponse,
  OrgCertifiedEmployeesMonthlyResponse,
  OrgTrainingEnrollmentsDistributionItem,
  OrgTrainingEnrollmentsDistributionResponse,
  OrgTrainingEnrollmentsMonthlyResponse,
  OrgMaintainersDistributionResponse,
  OrgMaintainersDistributionRow,
  OrgMaintainersKeyMember,
  OrgMaintainersKeyMemberRow,
  OrgMaintainersKeyMembersResponse,
  OrgMaintainersMonthlyResponse,
  OrgMaintainersMonthlyRow,
  OrganizationContributorsMonthlyRow,
  OrganizationContributorsResponse,
  OrganizationEventAttendanceMonthlyResponse,
  OrganizationEventAttendanceMonthlyRow,
  OrganizationMaintainersMonthlyRow,
  OrganizationMaintainersResponse,
  OrganizationSearchOptions,
  OrganizationSuggestion,
  OrganizationSuggestionsResponse,
  TrainingEnrollmentDailyRow,
  TrainingEnrollmentsResponse,
} from '@lfx-one/shared';
import { CDP_LOOKUP_TIMEOUT_MS, ORG_LENS_ACCOUNT_CONTEXT_FETCH_CONCURRENCY, VALKEY_CACHE } from '@lfx-one/shared/constants';
import { isValidDomain } from '@lfx-one/shared/utils';
import { Request } from 'express';

import { ResourceNotFoundError } from '../errors';
import { CdpCompanySearchService } from './cdp-company-search.service';
import { CdpService } from './cdp.service';
import { logger } from './logger.service';
import { MicroserviceProxyService } from './microservice-proxy.service';
import { SnowflakeService } from './snowflake.service';
import { withCdpOrgDomainCache, withOrgCache } from './valkey.service';

/** Raw row shape for ANALYTICS.PLATINUM_LFX_ONE.ORG_LENS_ACCOUNT_CONTEXT — server-only, mirrors Snowflake column names. */
interface OrgLensAccountContextRow {
  ACCOUNT_ID: string;
  ACCOUNT_NAME: string;
  LOGO_URL: string | null;
  CDEV_ORG_ID: string | null;
  CDEV_ORG_NAME: string | null;
  CDEV_ORG_LOGO: string | null;
  IS_MEMBER: boolean;
  MEMBER_ACCOUNT_TYPE: string | null;
  MEMBERSHIP_ID: string | null;
  MEMBERSHIP_PROJECT_ID: string | null;
  MEMBERSHIP_PROJECT_NAME: string | null;
  MEMBERSHIP_TIER_DISPLAY_NAME: string | null;
  MEMBERSHIP_TIER_CLASS: MembershipTierClass | null;
}

/**
 * Service for handling organization-related operations and analytics
 */
export class OrganizationService {
  private microserviceProxy: MicroserviceProxyService;
  private snowflakeService: SnowflakeService;
  private cdpService: CdpService;
  private cdpCompanySearchService: CdpCompanySearchService;

  public constructor() {
    this.microserviceProxy = new MicroserviceProxyService();
    this.snowflakeService = SnowflakeService.getInstance();
    this.cdpService = new CdpService();
    this.cdpCompanySearchService = new CdpCompanySearchService();
  }

  /**
   * Search for organizations using the microservice proxy
   * @param req - Express request object (needed for authentication)
   * @param query - The search query
   * @returns Promise of organization suggestions
   */
  public async searchOrganizations(req: Request, query: string): Promise<OrganizationSuggestion[]> {
    const params = {
      v: 1,
      query,
    };

    const response = await this.microserviceProxy.proxyRequest<OrganizationSuggestionsResponse>(req, 'LFX_V2_SERVICE', '/query/orgs/suggest', 'GET', params);

    return response.suggestions || [];
  }

  /**
   * Search for organizations combining the Clearbit-backed typeahead with exact-match CDP
   * lookups. CDP holds orgs (e.g. ones already attached to another member's work history) that
   * Clearbit's directory may never carry, so a CDP hit is prepended ahead of Clearbit results.
   *
   * All lookups run concurrently under `Promise.allSettled` so a CDP failure can never
   * affect the Clearbit path: a rejection here only ever means "no CDP hit", never an error
   * surfaced to the client. The name lookup always runs (a CDP org's name can itself look like a
   * domain); the domain lookup only runs when the query is host-shaped, since a query with no dot
   * can never match CDP's exact primary-domain match.
   *
   * With `includeCdpPartial` (`cdp_partial=true`, from forms that store the CDP id) a fourth lookup lists CDP
   * companies whose name contains the query (`CdpCompanySearchService.searchTypeahead`), so a partial
   * or punctuated name still finds the company CDP stores under its legal name. Its rows carry the
   * CDP id and no domain, and come after the exact hits and before Clearbit. A rejected or
   * `unavailable` answer is logged and dropped, leaving today's result unchanged.
   *
   * @param req - Express request object (needed for authentication)
   * @param query - The search query
   * @param options - Opt-ins; every one defaults off
   * @returns Promise of organization suggestions: CDP exact matches, then CDP partial matches, then Clearbit
   */
  public async searchOrganizationsWithCdp(req: Request, query: string, options: OrganizationSearchOptions = {}): Promise<OrganizationSuggestion[]> {
    const domainQuery = isValidDomain(query) ? OrganizationService.toHostname(query) : null;

    const lookups: [
      Promise<OrganizationSuggestion[]>,
      Promise<CdpOrganization | null>,
      Promise<CdpOrganization | null>,
      Promise<CdpCompanySearchResponse | null>,
    ] = [
      this.searchOrganizations(req, query),
      this.withCdpTimeout(this.cdpService.findOrganizationByName(req, query)),
      domainQuery ? this.withCdpTimeout(this.cdpService.findOrganizationByDomain(req, domainQuery)) : Promise.resolve(null),
      options.includeCdpPartial ? this.withCdpTimeout(this.cdpCompanySearchService.searchTypeahead(req, query)) : Promise.resolve(null),
    ];

    const [clearbitResult, nameResult, domainResult, partialResult] = await Promise.allSettled(lookups);

    const cdpHits: OrganizationSuggestion[] = [];
    const seenIds = new Set<string>();
    for (const [result, queriedDomain] of [
      [nameResult, undefined],
      [domainResult, domainQuery],
    ] as const) {
      if (result.status === 'fulfilled' && result.value) {
        const org = result.value;
        if (seenIds.has(org.id)) {
          continue;
        }
        seenIds.add(org.id);
        cdpHits.push({ id: org.id, name: org.name, domain: org.domain || queriedDomain || '', logo: org.logo });
      } else if (result.status === 'rejected') {
        logger.warning(req, 'search_organizations_with_cdp', 'CDP organization lookup failed, continuing without it', {
          query,
          err: result.reason,
        });
      }
    }

    if (partialResult.status === 'fulfilled' && partialResult.value) {
      if (partialResult.value.unavailable) {
        // `searchTypeahead` has already warned with the reason (`search_cdp_companies_typeahead`).
        logger.debug(req, 'search_organizations_with_cdp', 'CDP partial-name lookup unavailable, continuing without it', { query });
      }
      for (const item of partialResult.value.items) {
        if (seenIds.has(item.cdpId)) {
          continue;
        }
        seenIds.add(item.cdpId);
        cdpHits.push({ id: item.cdpId, name: item.name, domain: '', cdpPartial: true, ...(item.logoUrl ? { logo: item.logoUrl } : {}) });
      }
    } else if (partialResult.status === 'rejected') {
      logger.warning(req, 'search_organizations_with_cdp', 'CDP partial-name lookup failed, continuing without it', {
        query,
        err: partialResult.reason,
      });
    }

    if (clearbitResult.status === 'rejected') {
      if (cdpHits.length > 0) {
        logger.warning(req, 'search_organizations_with_cdp', 'Clearbit search failed, returning CDP matches only', {
          query,
          err: clearbitResult.reason,
        });
        return cdpHits;
      }
      throw clearbitResult.reason;
    }

    return [...cdpHits, ...clearbitResult.value];
  }

  /**
   * The CDP company whose verified primary domain is `domain`, or null when CDP knows none (#7794). Cached per domain,
   * misses included. A failed or timed-out lookup rejects and is not cached; the caller decides what that means.
   */
  public async findOrganizationByEmailDomain(req: Request, domain: string): Promise<CdpOrganization | null> {
    const cached = await withCdpOrgDomainCache(
      domain,
      // The signal cancels the request at the budget, so a slow one does not run on after its slot is reused; the wrapper still
      // bounds a stalled token request.
      async () => ({
        organization: await this.withCdpTimeout(this.cdpService.findOrganizationByDomain(req, domain, AbortSignal.timeout(CDP_LOOKUP_TIMEOUT_MS))),
      }),
      OrganizationService.isDomainLookupEntry
    );
    return cached.organization;
  }

  /**
   * Get certified employees data for an organization with monthly trend data
   * Queries the monthly certified employees table for board member dashboard charts
   * @param accountId - Organization account ID
   * @param foundationSlug - Foundation slug to filter by
   * @returns Certified employees data with monthly trend for chart visualization (12 months)
   */
  public async getCertifiedEmployees(accountId: string, foundationSlug: string): Promise<CertifiedEmployeesResponse> {
    const query = `
      SELECT
        ACCOUNT_ID,
        FOUNDATION_ID,
        FOUNDATION_NAME,
        FOUNDATION_SLUG,
        MONTH_START_DATE,
        MONTHLY_CERTIFICATIONS,
        MONTHLY_CERTIFIED_EMPLOYEES,
        TOTAL_CERTIFICATIONS,
        TOTAL_CERTIFIED_EMPLOYEES,
        SUM(MONTHLY_CERTIFICATIONS) OVER (
          ORDER BY MONTH_START_DATE ASC
          ROWS BETWEEN UNBOUNDED PRECEDING AND CURRENT ROW
        ) AS CUMULATIVE_CERTIFICATIONS
      FROM ANALYTICS.PLATINUM_LFX_ONE.FOUNDATION_CERTIFIED_EMPLOYEES_ORG_MONTHLY
      WHERE ACCOUNT_ID = ? AND FOUNDATION_SLUG = ?
      ORDER BY MONTH_START_DATE ASC
    `;

    const result = await this.snowflakeService.execute<CertifiedEmployeesMonthlyRow>(query, [accountId, foundationSlug]);

    if (result.rows.length === 0) {
      throw new ResourceNotFoundError('Certified employees data', accountId, {
        operation: 'get_certified_employees',
      });
    }

    // Get yearly totals from the first row (same across all rows)
    const firstRow = result.rows[0];

    // Build cumulative monthly trend data and labels from SQL window function
    const monthlyData = result.rows.map((row) => row.CUMULATIVE_CERTIFICATIONS || 0);
    const monthlyLabels = result.rows.map((row) => row.MONTH_START_DATE.toLocaleDateString('en-US', { month: 'short', year: 'numeric' }));

    return {
      certifications: firstRow.TOTAL_CERTIFICATIONS || 0,
      certifiedEmployees: firstRow.TOTAL_CERTIFIED_EMPLOYEES || 0,
      accountId: firstRow.ACCOUNT_ID,
      monthlyData,
      monthlyLabels,
    };
  }

  /**
   * Get membership tier data for an organization
   * @param accountId - Organization account ID
   * @param projectSlug - Project slug
   * @returns Membership tier data
   */
  public async getMembershipTier(accountId: string, projectSlug: string): Promise<MembershipTierResponse> {
    const query = `
      SELECT PROJECT_ID, PROJECT_NAME, PROJECT_SLUG, IS_PROJECT_ACTIVE, ACCOUNT_ID,
             ACCOUNT_NAME, MEMBERSHIP_TIER, MEMBERSHIP_PRICE, START_DATE, LAST_END_DATE,
             RENEWAL_PRICE, MEMBERSHIP_STATUS
      FROM ANALYTICS.PLATINUM_LFX_ONE.MEMBER_DASHBOARD_MEMBERSHIP_TIER
      WHERE PROJECT_SLUG = ? AND ACCOUNT_ID = ?
    `;

    const result = await this.snowflakeService.execute<MembershipTierRow>(query, [projectSlug, accountId]);

    if (result.rows.length === 0) {
      throw new ResourceNotFoundError('Membership tier data', accountId, {
        operation: 'get_membership_tier',
      });
    }

    const row = result.rows[0];

    // Extract tier name (remove " Membership" suffix if present)
    const tier = row.MEMBERSHIP_TIER ? row.MEMBERSHIP_TIER.replace(' Membership', '') : '';

    return {
      projectId: row.PROJECT_ID,
      projectName: row.PROJECT_NAME,
      projectSlug: row.PROJECT_SLUG,
      isProjectActive: row.IS_PROJECT_ACTIVE,
      accountId: row.ACCOUNT_ID,
      accountName: row.ACCOUNT_NAME,
      membershipTier: tier,
      membershipPrice: row.MEMBERSHIP_PRICE || 0,
      startDate: row.START_DATE || '',
      endDate: row.LAST_END_DATE || '',
      renewalPrice: row.RENEWAL_PRICE || 0,
      membershipStatus: row.MEMBERSHIP_STATUS || '',
    };
  }

  /**
   * Get maintainers data for an organization with monthly trend data
   * Queries the monthly maintainers table for board member dashboard charts
   * @param accountId - Organization account ID
   * @param foundationSlug - Foundation slug to filter by
   * @returns Maintainers data with monthly trend for chart visualization (12 months)
   */
  public async getOrganizationMaintainers(accountId: string, foundationSlug: string): Promise<OrganizationMaintainersResponse> {
    const query = `
      SELECT
        FOUNDATION_ID,
        FOUNDATION_NAME,
        FOUNDATION_SLUG,
        ACCOUNT_ID,
        ACCOUNT_NAME,
        METRIC_MONTH,
        ACTIVE_MAINTAINERS,
        ACTIVE_PROJECTS,
        TOTAL_MAINTAINERS_YEARLY,
        TOTAL_PROJECTS_YEARLY,
        AVG_MAINTAINERS_YEARLY
      FROM ANALYTICS.PLATINUM_LFX_ONE.FOUNDATION_MAINTAINERS_ORG_MONTHLY
      WHERE ACCOUNT_ID = ? AND FOUNDATION_SLUG = ?
      ORDER BY METRIC_MONTH ASC
    `;

    const result = await this.snowflakeService.execute<OrganizationMaintainersMonthlyRow>(query, [accountId, foundationSlug]);

    if (result.rows.length === 0) {
      throw new ResourceNotFoundError('Company maintainers data', accountId, {
        operation: 'get_organization_maintainers',
      });
    }

    // Get yearly totals from the first row (same across all rows)
    const firstRow = result.rows[0];

    // Build monthly trend data and labels
    const monthlyData = result.rows.map((row) => row.ACTIVE_MAINTAINERS || 0);
    const monthlyLabels = result.rows.map((row) => row.METRIC_MONTH.toLocaleDateString('en-US', { month: 'short', year: 'numeric' }));

    return {
      maintainers: firstRow.TOTAL_MAINTAINERS_YEARLY || 0,
      projects: firstRow.TOTAL_PROJECTS_YEARLY || 0,
      accountId: firstRow.ACCOUNT_ID,
      accountName: firstRow.ACCOUNT_NAME,
      monthlyData,
      monthlyLabels,
    };
  }

  /**
   * Get contributors data for an organization with monthly trend data
   * Queries the monthly contributors table for board member dashboard charts
   * @param accountId - Organization account ID
   * @param foundationSlug - Foundation slug to filter by
   * @returns Contributors data with monthly trend for chart visualization (12 months)
   */
  public async getOrganizationContributors(accountId: string, foundationSlug: string): Promise<OrganizationContributorsResponse> {
    const query = `
      SELECT
        FOUNDATION_ID,
        FOUNDATION_NAME,
        FOUNDATION_SLUG,
        ORGANIZATION_ID,
        ACCOUNT_ID,
        ACCOUNT_NAME,
        MONTH_START_DATE,
        UNIQUE_CONTRIBUTORS,
        TOTAL_ACTIVE_CONTRIBUTORS
      FROM ANALYTICS.PLATINUM_LFX_ONE.FOUNDATION_UNIQUE_CONTRIBUTORS_ORG_MONTHLY
      WHERE ACCOUNT_ID = ? AND FOUNDATION_SLUG = ?
      ORDER BY MONTH_START_DATE ASC
    `;

    const result = await this.snowflakeService.execute<OrganizationContributorsMonthlyRow>(query, [accountId, foundationSlug]);

    if (result.rows.length === 0) {
      throw new ResourceNotFoundError('Company contributors data', accountId, {
        operation: 'get_organization_contributors',
      });
    }

    // Get yearly totals from the first row (same across all rows)
    const firstRow = result.rows[0];

    // Build monthly trend data and labels
    const monthlyData = result.rows.map((row) => row.UNIQUE_CONTRIBUTORS || 0);
    const monthlyLabels = result.rows.map((row) => row.MONTH_START_DATE.toLocaleDateString('en-US', { month: 'short', year: 'numeric' }));

    return {
      contributors: firstRow.TOTAL_ACTIVE_CONTRIBUTORS || 0,
      accountId: firstRow.ACCOUNT_ID,
      accountName: firstRow.ACCOUNT_NAME,
      monthlyData,
      monthlyLabels,
    };
  }

  /**
   * Get training enrollments data for an organization
   * Returns count of enrollments this year with cumulative daily data for chart visualization
   * @param accountId - Organization account ID
   * @param projectSlug - Project slug
   * @returns Training enrollments data with daily cumulative counts
   */
  public async getTrainingEnrollments(accountId: string, projectSlug: string): Promise<TrainingEnrollmentsResponse> {
    const query = `
      WITH daily_enrollments AS (
        SELECT
          DATE(ENROLLMENT_TS) AS ENROLLMENT_DATE,
          COUNT(*) AS DAILY_COUNT
        FROM ANALYTICS.PLATINUM_LFX_ONE.MEMBER_DASHBOARD_TRAINING_ENROLLMENTS
        WHERE PROJECT_SLUG = ? AND ACCOUNT_ID = ?
          AND YEAR(ENROLLMENT_TS) = YEAR(CURRENT_DATE())
        GROUP BY DATE(ENROLLMENT_TS)
      )
      SELECT
        ENROLLMENT_DATE,
        DAILY_COUNT,
        SUM(DAILY_COUNT) OVER (ORDER BY ENROLLMENT_DATE ASC ROWS BETWEEN UNBOUNDED PRECEDING AND CURRENT ROW) AS CUMULATIVE_COUNT
      FROM daily_enrollments
      ORDER BY ENROLLMENT_DATE ASC
    `;

    const result = await this.snowflakeService.execute<TrainingEnrollmentDailyRow>(query, [projectSlug, accountId]);

    // Calculate total from the last cumulative count or sum of daily counts
    const totalEnrollments = result.rows.length > 0 ? result.rows[result.rows.length - 1].CUMULATIVE_COUNT : 0;

    return {
      totalEnrollments,
      dailyData: result.rows.map((row) => ({
        date: row.ENROLLMENT_DATE,
        count: row.DAILY_COUNT,
        cumulativeCount: row.CUMULATIVE_COUNT,
      })),
      accountId,
      projectSlug,
    };
  }

  /**
   * Get event attendance monthly data for an organization
   * Queries the monthly event attendance table for board member dashboard charts
   * Returns cumulative attendees and speakers data for chart visualization
   * @param accountId - Organization account ID
   * @param foundationSlug - Foundation slug to filter by
   * @returns Event attendance data with monthly cumulative counts for attendees and speakers
   */
  public async getEventAttendanceMonthly(accountId: string, foundationSlug: string): Promise<OrganizationEventAttendanceMonthlyResponse> {
    const query = `
      SELECT
        FOUNDATION_ID,
        FOUNDATION_NAME,
        FOUNDATION_SLUG,
        ACCOUNT_ID,
        ACCOUNT_NAME,
        MONTH_START_DATE,
        REGISTRATION_COUNT,
        ATTENDED_COUNT,
        SPEAKER_COUNT,
        TOTAL_REGISTRATIONS,
        TOTAL_ATTENDED,
        TOTAL_SPEAKERS,
        SUM(ATTENDED_COUNT) OVER (
          ORDER BY MONTH_START_DATE ASC
          ROWS BETWEEN UNBOUNDED PRECEDING AND CURRENT ROW
        ) AS CUMULATIVE_ATTENDED,
        SUM(SPEAKER_COUNT) OVER (
          ORDER BY MONTH_START_DATE ASC
          ROWS BETWEEN UNBOUNDED PRECEDING AND CURRENT ROW
        ) AS CUMULATIVE_SPEAKERS
      FROM ANALYTICS.PLATINUM_LFX_ONE.FOUNDATION_EVENT_ATTENDANCE_ORG_MONTHLY
      WHERE ACCOUNT_ID = ? AND FOUNDATION_SLUG = ?
      ORDER BY MONTH_START_DATE ASC
    `;

    const result = await this.snowflakeService.execute<OrganizationEventAttendanceMonthlyRow>(query, [accountId, foundationSlug]);

    if (result.rows.length === 0) {
      throw new ResourceNotFoundError('Company event attendance data', accountId, {
        operation: 'get_event_attendance_monthly',
      });
    }

    // Get yearly totals from the first row (same across all rows)
    const firstRow = result.rows[0];

    // Build cumulative monthly trend data and labels from SQL window function
    const attendeesMonthlyData = result.rows.map((row) => row.CUMULATIVE_ATTENDED || 0);
    const speakersMonthlyData = result.rows.map((row) => row.CUMULATIVE_SPEAKERS || 0);
    const monthlyLabels = result.rows.map((row) => row.MONTH_START_DATE.toLocaleDateString('en-US', { month: 'short', year: 'numeric' }));

    return {
      totalAttended: firstRow.TOTAL_ATTENDED || 0,
      totalSpeakers: firstRow.TOTAL_SPEAKERS || 0,
      accountId: firstRow.ACCOUNT_ID,
      accountName: firstRow.ACCOUNT_NAME,
      attendeesMonthlyData,
      speakersMonthlyData,
      monthlyLabels,
    };
  }

  /**
   * Get company bus factor data for a foundation
   * Shows concentration risk from top contributing companies
   * @param foundationSlug - Foundation slug to filter by
   * @returns Company bus factor data with top companies percentage breakdown
   */
  public async getCompanyBusFactor(foundationSlug: string): Promise<FoundationCompanyBusFactorResponse> {
    const query = `
      SELECT
        FOUNDATION_ID,
        FOUNDATION_NAME,
        FOUNDATION_SLUG,
        BUS_FACTOR_COMPANY_COUNT,
        ROUND(BUS_FACTOR_CONTRIBUTION_PCT, 2) AS BUS_FACTOR_CONTRIBUTION_PCT,
        TOTAL_COMPANIES,
        TOTAL_CONTRIBUTIONS,
        BUS_FACTOR_CONTRIBUTIONS,
        (TOTAL_COMPANIES - BUS_FACTOR_COMPANY_COUNT) AS OTHER_COMPANIES_COUNT,
        ROUND(100 - BUS_FACTOR_CONTRIBUTION_PCT, 2) AS OTHER_COMPANIES_PCT
      FROM ANALYTICS.PLATINUM_LFX_ONE.FOUNDATION_COMPANY_BUS_FACTOR
      WHERE FOUNDATION_SLUG = ?
    `;

    const result = await this.snowflakeService.execute<FoundationCompanyBusFactorRow>(query, [foundationSlug]);

    if (result.rows.length === 0) {
      throw new ResourceNotFoundError('Company bus factor data', foundationSlug, {
        operation: 'get_company_bus_factor',
      });
    }

    const row = result.rows[0];

    return {
      topCompaniesCount: row.BUS_FACTOR_COMPANY_COUNT,
      topCompaniesPercentage: row.BUS_FACTOR_CONTRIBUTION_PCT,
      otherCompaniesCount: row.OTHER_COMPANIES_COUNT,
      otherCompaniesPercentage: row.OTHER_COMPANIES_PCT,
    };
  }

  /**
   * Get monthly unique contributor trend for an organization within a foundation
   * Queries FOUNDATION_UNIQUE_CONTRIBUTORS_ORG_REPO_MONTHLY for the last 12 months
   * @param accountId - Organization account ID
   * @param foundationSlug - Foundation slug to filter by
   * @returns Monthly contributor counts with labels for the trend line chart
   */
  public async getOrgContributorsMonthly(accountId: string, foundationSlug: string): Promise<OrgContributorsMonthlyResponse> {
    logger.debug(undefined, 'get_org_contributors_monthly', 'Fetching org contributors monthly', { accountId, foundationSlug });

    const query = `
      SELECT
        ACCOUNT_ID,
        FOUNDATION_ID,
        FOUNDATION_NAME,
        FOUNDATION_SLUG,
        TIME_RANGE,
        REPOSITORY_SCOPE,
        MONTH_START_DATE,
        UNIQUE_CONTRIBUTORS
      FROM ANALYTICS.PLATINUM_LFX_ONE.FOUNDATION_UNIQUE_CONTRIBUTORS_ORG_REPO_MONTHLY
      WHERE ACCOUNT_ID = ? AND FOUNDATION_SLUG = ?
        AND TIME_RANGE = 'last_12_months'
        AND REPOSITORY_SCOPE = 'all_repos'
      ORDER BY MONTH_START_DATE ASC
    `;

    const result = await this.snowflakeService.execute<OrgContributorsMonthlyRow>(query, [accountId, foundationSlug]);

    if (result.rows.length === 0) {
      throw new ResourceNotFoundError('Org contributors monthly data', accountId, {
        operation: 'get_org_contributors_monthly',
      });
    }

    const monthlyData = result.rows.map((row) => row.UNIQUE_CONTRIBUTORS || 0);
    const monthlyLabels = result.rows.map((row) => {
      const date = new Date(row.MONTH_START_DATE);
      return date.toLocaleDateString('en-US', { month: 'short', year: 'numeric' });
    });
    const totalContributors = monthlyData[monthlyData.length - 1] ?? 0;

    return { monthlyData, monthlyLabels, totalContributors };
  }

  /**
   * Get top 5 project contributor distribution for an organization within a foundation
   * Queries FOUNDATION_CONTRIBUTORS_ORG_PROJECT_DISTRIBUTION
   * @param accountId - Organization account ID
   * @param foundationSlug - Foundation slug to filter by
   * @returns Top 5 projects with contributor counts for the bar chart
   */
  public async getOrgContributorsProjectDistribution(accountId: string, foundationSlug: string): Promise<OrgContributorsProjectDistributionResponse> {
    logger.debug(undefined, 'get_org_contributors_project_distribution', 'Fetching org contributors project distribution', { accountId, foundationSlug });

    const query = `
      SELECT
        ACCOUNT_ID,
        FOUNDATION_SLUG,
        PROJECT_ID,
        PROJECT_NAME,
        PROJECT_RANK,
        UNIQUE_CONTRIBUTORS,
        TOTAL_ORG_CONTRIBUTORS,
        CONTRIBUTOR_SHARE_PERCENTAGE
      FROM ANALYTICS.PLATINUM_LFX_ONE.FOUNDATION_CONTRIBUTORS_ORG_PROJECT_DISTRIBUTION
      WHERE ACCOUNT_ID = ? AND FOUNDATION_SLUG = ?
        AND REPOSITORY_SCOPE = 'all_repos'
        AND TIME_RANGE = 'last_12_months'
      ORDER BY PROJECT_RANK ASC
      LIMIT 5
    `;

    const result = await this.snowflakeService.execute<OrgContributorsProjectDistributionRow>(query, [accountId, foundationSlug]);

    if (result.rows.length === 0) {
      throw new ResourceNotFoundError('Org contributors project distribution', accountId, {
        operation: 'get_org_contributors_project_distribution',
      });
    }

    return {
      projects: result.rows.map((row) => ({
        projectId: row.PROJECT_ID,
        projectName: row.PROJECT_NAME,
        contributorCount: row.UNIQUE_CONTRIBUTORS || 0,
        contributorPercentage: row.CONTRIBUTOR_SHARE_PERCENTAGE || 0,
      })),
    };
  }

  /**
   * Get monthly active maintainer trend for an organization within a foundation
   * Queries FOUNDATION_MAINTAINERS_ORG_REPOSITORY_MONTHLY
   * @param accountId - Organization account ID
   * @param foundationSlug - Foundation slug to filter by
   * @returns Monthly maintainer counts with labels for the trend line chart
   */
  public async getOrgMaintainersMonthly(accountId: string, foundationSlug: string): Promise<OrgMaintainersMonthlyResponse> {
    logger.debug(undefined, 'get_org_maintainers_monthly', 'Fetching org maintainers monthly', { accountId, foundationSlug });

    const query = `
      SELECT
        FOUNDATION_SLUG,
        ACCOUNT_ID,
        REPOSITORY_SCOPE,
        METRIC_MONTH,
        ACTIVE_MAINTAINERS,
        ACTIVE_PROJECTS
      FROM ANALYTICS.PLATINUM_LFX_ONE.FOUNDATION_MAINTAINERS_ORG_REPOSITORY_MONTHLY
      WHERE ACCOUNT_ID = ? AND FOUNDATION_SLUG = ?
        AND REPOSITORY_SCOPE = 'all_repos'
      ORDER BY METRIC_MONTH ASC
    `;

    const result = await this.snowflakeService.execute<OrgMaintainersMonthlyRow>(query, [accountId, foundationSlug]);

    if (result.rows.length === 0) {
      throw new ResourceNotFoundError('Org maintainers monthly data', accountId, {
        operation: 'get_org_maintainers_monthly',
      });
    }

    const monthlyData = result.rows.map((row) => row.ACTIVE_MAINTAINERS || 0);
    const monthlyLabels = result.rows.map((row) => {
      const date = new Date(row.METRIC_MONTH);
      return date.toLocaleDateString('en-US', { month: 'short', year: 'numeric' });
    });
    const totalMaintainers = monthlyData[monthlyData.length - 1] ?? 0;

    return { monthlyData, monthlyLabels, totalMaintainers };
  }

  /**
   * Get top 5 project maintainer distribution for an organization within a foundation
   * Queries FOUNDATION_MAINTAINERS_ORG_DISTRIBUTION
   * @param accountId - Organization account ID
   * @param foundationSlug - Foundation slug to filter by
   * @returns Top 5 projects with maintainer counts for the bar chart
   */
  public async getOrgMaintainersDistribution(accountId: string, foundationSlug: string): Promise<OrgMaintainersDistributionResponse> {
    logger.debug(undefined, 'get_org_maintainers_distribution', 'Fetching org maintainers distribution', { accountId, foundationSlug });

    const query = `
      SELECT
        FOUNDATION_SLUG,
        ACCOUNT_ID,
        REPOSITORY_SCOPE,
        TIME_RANGE,
        PROJECT_ID,
        PROJECT_NAME,
        PROJECT_RANK,
        MAINTAINER_COUNT
      FROM ANALYTICS.PLATINUM_LFX_ONE.FOUNDATION_MAINTAINERS_ORG_DISTRIBUTION
      WHERE ACCOUNT_ID = ? AND FOUNDATION_SLUG = ?
        AND REPOSITORY_SCOPE = 'all_repos'
        AND TIME_RANGE = 'last_12_months'
      ORDER BY PROJECT_RANK ASC
      LIMIT 5
    `;

    const result = await this.snowflakeService.execute<OrgMaintainersDistributionRow>(query, [accountId, foundationSlug]);

    if (result.rows.length === 0) {
      throw new ResourceNotFoundError('Org maintainers distribution', accountId, {
        operation: 'get_org_maintainers_distribution',
      });
    }

    return {
      projects: result.rows.map((row) => ({
        projectId: row.PROJECT_ID,
        projectName: row.PROJECT_NAME,
        maintainerCount: row.MAINTAINER_COUNT || 0,
      })),
    };
  }

  /**
   * Get key maintainer members for an organization within a foundation
   * Queries FOUNDATION_MAINTAINERS_ORG_KEY_MEMBERS
   * @param accountId - Organization account ID
   * @param foundationSlug - Foundation slug to filter by
   * @returns Key maintainer members with project details
   */
  public async getOrgMaintainersKeyMembers(accountId: string, foundationSlug: string): Promise<OrgMaintainersKeyMembersResponse> {
    logger.debug(undefined, 'get_org_maintainers_key_members', 'Fetching org maintainers key members', { accountId, foundationSlug });

    const query = `
      SELECT
        FOUNDATION_SLUG,
        ACCOUNT_ID,
        REPOSITORY_SCOPE,
        TIME_RANGE,
        MEMBER_ID,
        USER_ID,
        USER_FULL_NAME,
        USER_TITLE,
        USER_PHOTO_URL,
        PROJECT_LIST,
        PROJECT_COUNT
      FROM ANALYTICS.PLATINUM_LFX_ONE.FOUNDATION_MAINTAINERS_ORG_KEY_MEMBERS
      WHERE ACCOUNT_ID = ? AND FOUNDATION_SLUG = ?
        AND REPOSITORY_SCOPE = 'all_repos'
        AND TIME_RANGE = 'last_12_months'
      ORDER BY PROJECT_COUNT DESC, USER_FULL_NAME ASC
    `;

    const result = await this.snowflakeService.execute<OrgMaintainersKeyMemberRow>(query, [accountId, foundationSlug]);

    if (result.rows.length === 0) {
      throw new ResourceNotFoundError('Org maintainers key members', accountId, {
        operation: 'get_org_maintainers_key_members',
      });
    }

    const members: OrgMaintainersKeyMember[] = result.rows.map((row) => ({
      userId: row.USER_ID,
      fullName: row.USER_FULL_NAME,
      title: row.USER_TITLE ?? null,
      photoUrl: row.USER_PHOTO_URL,
      projectList: row.PROJECT_LIST,
      projectCount: row.PROJECT_COUNT || 0,
    }));

    return { members };
  }

  /**
   * Get monthly per-event-attendee counts for an organization within a foundation
   * Queries FOUNDATION_EVENT_ATTENDANCE_ORG_MONTHLY using ATTENDED_COUNT (not cumulative)
   * @param accountId - Organization account ID
   * @param foundationSlug - Foundation slug to filter by
   * @returns Per-month attendee counts with labels for the bar chart
   */
  public async getOrgEventAttendeesMonthly(accountId: string, foundationSlug: string): Promise<OrgEventAttendeesMonthlyResponse> {
    logger.debug(undefined, 'get_org_event_attendees_monthly', 'Fetching org event attendees monthly', { accountId, foundationSlug });

    const query = `
      SELECT
        TO_CHAR(MONTH_START_DATE, 'Mon YYYY') AS MONTH_LABEL,
        ATTENDED_COUNT,
        TOTAL_ATTENDED
      FROM ANALYTICS.PLATINUM_LFX_ONE.FOUNDATION_EVENT_ATTENDANCE_ORG_MONTHLY
      WHERE ACCOUNT_ID = ? AND FOUNDATION_SLUG = ?
      ORDER BY MONTH_START_DATE ASC
    `;

    const result = await this.snowflakeService.execute<{ MONTH_LABEL: string; ATTENDED_COUNT: number; TOTAL_ATTENDED: number }>(query, [
      accountId,
      foundationSlug,
    ]);

    if (result.rows.length === 0) {
      throw new ResourceNotFoundError('Org event attendees monthly data', accountId, {
        operation: 'get_org_event_attendees_monthly',
      });
    }

    return {
      monthlyData: result.rows.map((row) => row.ATTENDED_COUNT || 0),
      monthlyLabels: result.rows.map((row) => row.MONTH_LABEL),
      totalAttendees: result.rows[0].TOTAL_ATTENDED || 0,
    };
  }

  /**
   * Get monthly per-event-speaker counts for an organization within a foundation
   * Queries FOUNDATION_EVENT_ATTENDANCE_ORG_MONTHLY using SPEAKER_COUNT (not cumulative)
   * @param accountId - Organization account ID
   * @param foundationSlug - Foundation slug to filter by
   * @returns Per-month speaker counts with labels for the bar chart
   */
  public async getOrgEventSpeakersMonthly(accountId: string, foundationSlug: string): Promise<OrgEventSpeakersMonthlyResponse> {
    logger.debug(undefined, 'get_org_event_speakers_monthly', 'Fetching org event speakers monthly', { accountId, foundationSlug });

    const query = `
      SELECT
        TO_CHAR(MONTH_START_DATE, 'Mon YYYY') AS MONTH_LABEL,
        SPEAKER_COUNT,
        TOTAL_SPEAKERS
      FROM ANALYTICS.PLATINUM_LFX_ONE.FOUNDATION_EVENT_ATTENDANCE_ORG_MONTHLY
      WHERE ACCOUNT_ID = ? AND FOUNDATION_SLUG = ?
      ORDER BY MONTH_START_DATE ASC
    `;

    const result = await this.snowflakeService.execute<{ MONTH_LABEL: string; SPEAKER_COUNT: number; TOTAL_SPEAKERS: number }>(query, [
      accountId,
      foundationSlug,
    ]);

    if (result.rows.length === 0) {
      throw new ResourceNotFoundError('Org event speakers monthly data', accountId, {
        operation: 'get_org_event_speakers_monthly',
      });
    }

    return {
      monthlyData: result.rows.map((row) => row.SPEAKER_COUNT || 0),
      monthlyLabels: result.rows.map((row) => row.MONTH_LABEL),
      totalSpeakers: result.rows[0].TOTAL_SPEAKERS || 0,
    };
  }

  /**
   * Get monthly training enrollment counts for an organization within a foundation
   * Queries FOUNDATION_TRAINING_ENROLLMENTS_ORG_MONTHLY
   * @param accountId - Organization account ID
   * @param foundationSlug - Foundation slug to filter by
   * @returns Per-month enrollment counts with labels for the trend line chart
   */
  public async getOrgTrainingEnrollmentsMonthly(accountId: string, foundationSlug: string): Promise<OrgTrainingEnrollmentsMonthlyResponse> {
    logger.debug(undefined, 'get_org_training_enrollments_monthly', 'Fetching org training enrollments monthly', { accountId, foundationSlug });

    const query = `
      SELECT
        TO_CHAR(MONTH_START_DATE, 'Mon YYYY') AS MONTH_LABEL,
        MONTHLY_ENROLLMENT_COUNT
      FROM ANALYTICS.PLATINUM_LFX_ONE.FOUNDATION_TRAINING_ENROLLMENTS_ORG_MONTHLY
      WHERE ACCOUNT_ID = ? AND FOUNDATION_SLUG = ?
      ORDER BY MONTH_START_DATE ASC
    `;

    const result = await this.snowflakeService.execute<{ MONTH_LABEL: string; MONTHLY_ENROLLMENT_COUNT: number }>(query, [accountId, foundationSlug]);

    if (result.rows.length === 0) {
      throw new ResourceNotFoundError('Org training enrollments monthly data', accountId, {
        operation: 'get_org_training_enrollments_monthly',
      });
    }

    return {
      monthlyData: result.rows.map((row) => row.MONTHLY_ENROLLMENT_COUNT || 0),
      monthlyLabels: result.rows.map((row) => row.MONTH_LABEL),
      totalEnrollments: result.rows.reduce((sum, row) => sum + (row.MONTHLY_ENROLLMENT_COUNT || 0), 0),
    };
  }

  /**
   * Get training enrollment distribution by project bucket for an organization within a foundation
   * Queries FOUNDATION_TRAINING_ENROLLMENTS_ORG_DISTRIBUTION (last_12_months)
   * @param accountId - Organization account ID
   * @param foundationSlug - Foundation slug to filter by
   * @returns Project buckets with enrollment counts ordered by project rank
   */
  public async getOrgTrainingEnrollmentsDistribution(accountId: string, foundationSlug: string): Promise<OrgTrainingEnrollmentsDistributionResponse> {
    logger.debug(undefined, 'get_org_training_enrollments_distribution', 'Fetching org training enrollments distribution', { accountId, foundationSlug });

    const query = `
      SELECT
        PROJECT_BUCKET,
        ENROLLMENT_COUNT
      FROM ANALYTICS.PLATINUM_LFX_ONE.FOUNDATION_TRAINING_ENROLLMENTS_ORG_DISTRIBUTION
      WHERE ACCOUNT_ID = ? AND FOUNDATION_SLUG = ? AND TIME_RANGE = 'last_12_months'
      ORDER BY PROJECT_RANK ASC
    `;

    const result = await this.snowflakeService.execute<{ PROJECT_BUCKET: string; ENROLLMENT_COUNT: number }>(query, [accountId, foundationSlug]);

    if (result.rows.length === 0) {
      throw new ResourceNotFoundError('Org training enrollments distribution data', accountId, {
        operation: 'get_org_training_enrollments_distribution',
      });
    }

    const projects: OrgTrainingEnrollmentsDistributionItem[] = result.rows.map((row) => ({
      projectBucket: row.PROJECT_BUCKET,
      enrollmentCount: row.ENROLLMENT_COUNT || 0,
    }));

    return { projects };
  }

  /**
   * Get monthly cumulative certified employee counts for an organization within a foundation
   * Queries FOUNDATION_CERTIFIED_EMPLOYEES_ORG_MONTHLY using cumulative window function
   * @param accountId - Organization account ID
   * @param foundationSlug - Foundation slug to filter by
   * @returns Cumulative per-month certified employee counts with labels for the trend line chart
   */
  public async getOrgCertifiedEmployeesMonthly(accountId: string, foundationSlug: string): Promise<OrgCertifiedEmployeesMonthlyResponse> {
    logger.debug(undefined, 'get_org_certified_employees_monthly', 'Fetching org certified employees monthly', { accountId, foundationSlug });

    const query = `
      SELECT
        TO_CHAR(MONTH_START_DATE, 'Mon YYYY') AS MONTH_LABEL,
        MONTHLY_CERTIFIED_EMPLOYEES,
        SUM(MONTHLY_CERTIFIED_EMPLOYEES) OVER (
          ORDER BY MONTH_START_DATE ASC
          ROWS BETWEEN UNBOUNDED PRECEDING AND CURRENT ROW
        ) AS CUMULATIVE_CERTIFIED_EMPLOYEES,
        TOTAL_CERTIFIED_EMPLOYEES
      FROM ANALYTICS.PLATINUM_LFX_ONE.FOUNDATION_CERTIFIED_EMPLOYEES_ORG_MONTHLY
      WHERE ACCOUNT_ID = ? AND FOUNDATION_SLUG = ?
      ORDER BY MONTH_START_DATE ASC
    `;

    const result = await this.snowflakeService.execute<{
      MONTH_LABEL: string;
      CUMULATIVE_CERTIFIED_EMPLOYEES: number;
      TOTAL_CERTIFIED_EMPLOYEES: number;
    }>(query, [accountId, foundationSlug]);

    if (result.rows.length === 0) {
      throw new ResourceNotFoundError('Org certified employees monthly data', accountId, {
        operation: 'get_org_certified_employees_monthly',
      });
    }

    const lastRow = result.rows[result.rows.length - 1];

    return {
      monthlyData: result.rows.map((row) => row.CUMULATIVE_CERTIFIED_EMPLOYEES || 0),
      monthlyLabels: result.rows.map((row) => row.MONTH_LABEL),
      totalCertifiedEmployees: lastRow.TOTAL_CERTIFIED_EMPLOYEES || 0,
    };
  }

  /**
   * Get certified employees distribution by certification program for an organization
   * Queries FOUNDATION_CERTIFIED_EMPLOYEES_ORG_DISTRIBUTION (last_12_months)
   * @param accountId - Organization account ID
   * @param foundationSlug - Foundation slug to filter by
   * @returns Certification programs with employee counts ordered by rank
   */
  public async getOrgCertifiedEmployeesDistribution(accountId: string, foundationSlug: string): Promise<OrgCertifiedEmployeesDistributionResponse> {
    logger.debug(undefined, 'get_org_certified_employees_distribution', 'Fetching org certified employees distribution', { accountId, foundationSlug });

    const query = `
      SELECT
        CERTIFICATION_BUCKET,
        CERTIFIED_EMPLOYEE_COUNT
      FROM ANALYTICS.PLATINUM_LFX_ONE.FOUNDATION_CERTIFIED_EMPLOYEES_ORG_DISTRIBUTION
      WHERE ACCOUNT_ID = ? AND FOUNDATION_SLUG = ? AND TIME_RANGE = 'last_12_months'
      ORDER BY CERTIFICATION_RANK ASC
    `;

    const result = await this.snowflakeService.execute<{ CERTIFICATION_BUCKET: string; CERTIFIED_EMPLOYEE_COUNT: number }>(query, [accountId, foundationSlug]);

    if (result.rows.length === 0) {
      throw new ResourceNotFoundError('Org certified employees distribution data', accountId, {
        operation: 'get_org_certified_employees_distribution',
      });
    }

    const programs: OrgCertifiedEmployeesDistributionItem[] = result.rows.map((row) => ({
      certificationBucket: row.CERTIFICATION_BUCKET,
      certifiedEmployeeCount: row.CERTIFIED_EMPLOYEE_COUNT || 0,
    }));

    return { programs };
  }

  /** Resolve Org Lens display context per accountId — one denormalised row per account_id (pre-joined in dbt), each cached per org (identical bytes for every caller, refreshed on the daily batch) and assembled sorted by account name. */
  public async getOrgLensAccountContext(accountIds: string[]): Promise<OrgLensAccountContextResponse[]> {
    // Dedupe upfront so duplicate ids don't fan out to duplicate rows (the prior `IN (...)` query collapsed them).
    const uniqueAccountIds = Array.from(new Set(accountIds));
    if (uniqueAccountIds.length === 0) {
      return [];
    }

    // Each account is an independently-cached Snowflake read; a cursor-driven pool caps cold-cache
    // concurrency so a many-account bootstrap can't exhaust the shared Snowflake connection pool.
    const perAccount: OrgLensAccountContextResponse[][] = new Array(uniqueAccountIds.length);
    let cursor = 0;
    const worker = async (): Promise<void> => {
      while (cursor < uniqueAccountIds.length) {
        const index = cursor++;
        const accountId = uniqueAccountIds[index];
        perAccount[index] = await withOrgCache(
          accountId,
          'account-context',
          VALKEY_CACHE.ORG_LENS_SNOWFLAKE_TTL_SECONDS,
          () => this.fetchOrgLensAccountContext(accountId),
          OrganizationService.isAccountContextArray
        );
      }
    };

    const poolSize = Math.min(ORG_LENS_ACCOUNT_CONTEXT_FETCH_CONCURRENCY, uniqueAccountIds.length);
    await Promise.all(Array.from({ length: poolSize }, () => worker()));

    return perAccount.flat().sort((a, b) => (a.accountName ?? '').localeCompare(b.accountName ?? ''));
  }

  /**
   * #4225 — the LF account behind a crowd.dev (CDP) organization id, or `null` when this view does not
   * list that organization.
   *
   * KNOWN GAP: `null` is not proof that the organization has no LF account. This view is
   * account-grain — its upstream `_silver_dim_cdev_org_to_account_id` keeps one representative
   * crowd.dev org per Salesforce account (`account_rank = 1`) — so a company's other mapped orgs are
   * absent even when the account IS a member. Callers must treat a miss as unknown, never as
   * "not a member". `_silver_dim_cdev_org_to_account_id_all` holds every mapping and is the basis for
   * the org-keyed consumer view that would close this; none exists yet.
   *
   * The reverse of {@link getOrgLensAccountContext}: the caller here holds
   * no Org Lens grant, so the only identifier they can be described by is the CDP organization on
   * their own work history, and the one fact wanted is `isMember`.
   *
   * `ORG_LENS_ACCOUNT_CONTEXT` is a denormalised one-row-per-account view that already carries both
   * `ACCOUNT_ID` and `CDEV_ORG_ID`, so this is the same read with the other column in the predicate.
   * Cached per CDP organization under its own sub-resource, so it never collides with the
   * account-keyed entry for the same row.
   *
   * A row that cannot be found is not an error — never treat it as an outage — but it is not an
   * answer either: per the KNOWN GAP above, the caller must read it as unknown, never as
   * "not a member".
   */
  public async getOrgLensAccountContextByCdevOrgId(cdevOrgId: string, timeoutMs?: number): Promise<OrgLensAccountContextResponse | null> {
    if (!cdevOrgId) {
      return null;
    }

    const rows = await withOrgCache(
      cdevOrgId,
      'account-context-by-cdev-org',
      VALKEY_CACHE.ORG_LENS_SNOWFLAKE_TTL_SECONDS,
      () => this.fetchOrgLensAccountContextByCdevOrgId(cdevOrgId, timeoutMs),
      OrganizationService.isAccountContextArray
    );

    return rows[0] ?? null;
  }

  /**
   * Bounds a single CDP lookup to {@link CDP_LOOKUP_TIMEOUT_MS} so a stalled CDP token/lookup
   * request (each independently timing out only after 10s inside `CdpService`) can't make
   * `Promise.allSettled` in `searchOrganizationsWithCdp` wait up to ~20s for it. On timeout the
   * lookup promise still runs to completion in the background, but the caller treats it exactly
   * like a rejected lookup (logged and dropped) rather than waiting for it.
   */
  private withCdpTimeout<T>(lookup: Promise<T>): Promise<T> {
    return new Promise<T>((resolve, reject) => {
      const timer = setTimeout(
        // Named, so a caller can tell a lookup that ran out of time from one that was refused.
        () => reject(Object.assign(new Error(`CDP lookup exceeded ${CDP_LOOKUP_TIMEOUT_MS}ms budget`), { name: 'TimeoutError' })),
        CDP_LOOKUP_TIMEOUT_MS
      );
      lookup.then(
        (value) => {
          clearTimeout(timer);
          resolve(value);
        },
        (err) => {
          clearTimeout(timer);
          reject(err);
        }
      );
    });
  }

  // Normalizes a full or scheme-less URL (e.g. "https://acme.example/careers" or
  // "acme.example/careers", both accepted by isValidDomain) down to its bare hostname so CDP's
  // domain lookup gets consistent identity values (same normalization as CdpService.resolveOrganization()).
  private static toHostname(domain: string): string {
    // Match isValidDomain's scheme check exactly (leading http(s):// only) — a bare `.includes('://')`
    // check misfires on a schemeless string that merely contains "://" later on (e.g. a redirect-style
    // query param), leaving the raw value unprefixed and throwing in `new URL()` below.
    const withScheme = /^https?:\/\//i.test(domain) ? domain : `https://${domain}`;
    return new URL(withScheme).hostname;
  }

  // Rejects a corrupt/legacy entry (degrade to a miss). An empty array is a legitimate cacheable result.
  private static isAccountContextArray(value: unknown): value is OrgLensAccountContextResponse[] {
    return (
      Array.isArray(value) &&
      value.every(
        (el) =>
          el !== null &&
          typeof el === 'object' &&
          !Array.isArray(el) &&
          typeof (el as OrgLensAccountContextResponse).accountId === 'string' &&
          typeof (el as OrgLensAccountContextResponse).accountName === 'string'
      )
    );
  }

  // Rejects a corrupt/legacy entry (degrade to a miss). `{ organization: null }` is a cached "CDP knows no company".
  private static isDomainLookupEntry(value: unknown): value is { organization: CdpOrganization | null } {
    if (value === null || typeof value !== 'object' || !('organization' in value)) return false;
    const organization = (value as { organization: unknown }).organization;
    if (organization === null) return true;
    const candidate = organization as Partial<CdpOrganization> | undefined;
    return typeof candidate?.id === 'string' && typeof candidate.name === 'string';
  }

  // Per-account Snowflake read (0 or 1 rows) — the cache fetcher behind getOrgLensAccountContext.
  private async fetchOrgLensAccountContext(accountId: string): Promise<OrgLensAccountContextResponse[]> {
    const query = `
      SELECT
        ACCOUNT_ID,
        ACCOUNT_NAME,
        LOGO_URL,
        CDEV_ORG_ID,
        CDEV_ORG_NAME,
        CDEV_ORG_LOGO,
        IS_MEMBER,
        MEMBER_ACCOUNT_TYPE,
        MEMBERSHIP_ID,
        MEMBERSHIP_PROJECT_ID,
        MEMBERSHIP_PROJECT_NAME,
        MEMBERSHIP_TIER_DISPLAY_NAME,
        MEMBERSHIP_TIER_CLASS
      FROM ANALYTICS.PLATINUM_LFX_ONE.ORG_LENS_ACCOUNT_CONTEXT
      WHERE ACCOUNT_ID = ?
    `;

    const result = await this.snowflakeService.execute<OrgLensAccountContextRow>(query, [accountId]);

    return OrganizationService.toAccountContexts(result.rows);
  }

  /**
   * #4225 — the same row keyed by the crowd.dev organization id instead of the LF account id.
   *
   * `ACCOUNT_ID` is the view's grain, `CDEV_ORG_ID` is not: several LF accounts can point at one
   * crowd.dev organization, so this predicate can match more than one row and the caller takes the
   * first. `ORDER BY ... LIMIT 1` makes that choice deterministic rather than leaving it to
   * Snowflake's unspecified row order, and ordering members first answers the only question asked of
   * it — whether the employer is a member of anything — instead of whichever sibling account sorted
   * first. `NULLS LAST` keeps an unset flag from outranking a real `TRUE`.
   */
  private async fetchOrgLensAccountContextByCdevOrgId(cdevOrgId: string, timeoutMs?: number): Promise<OrgLensAccountContextResponse[]> {
    const query = `
      SELECT
        ACCOUNT_ID,
        ACCOUNT_NAME,
        LOGO_URL,
        CDEV_ORG_ID,
        CDEV_ORG_NAME,
        CDEV_ORG_LOGO,
        IS_MEMBER,
        MEMBER_ACCOUNT_TYPE,
        MEMBERSHIP_ID,
        MEMBERSHIP_PROJECT_ID,
        MEMBERSHIP_PROJECT_NAME,
        MEMBERSHIP_TIER_DISPLAY_NAME,
        MEMBERSHIP_TIER_CLASS
      FROM ANALYTICS.PLATINUM_LFX_ONE.ORG_LENS_ACCOUNT_CONTEXT
      WHERE CDEV_ORG_ID = ?
      ORDER BY IS_MEMBER DESC NULLS LAST, ACCOUNT_ID ASC
      LIMIT 1
    `;

    // A caller's `timeoutMs` cancels the statement. It is the caller's deadline, so a miss is kept out of the circuit breaker.
    const result = await this.snowflakeService.execute<OrgLensAccountContextRow>(
      query,
      [cdevOrgId],
      timeoutMs ? { timeout: timeoutMs, expectTimeout: true } : undefined
    );

    return OrganizationService.toAccountContexts(result.rows);
  }

  private static toAccountContexts(rows: OrgLensAccountContextRow[]): OrgLensAccountContextResponse[] {
    return rows.map((row) => ({
      accountId: row.ACCOUNT_ID,
      accountName: row.ACCOUNT_NAME,
      logoUrl: row.LOGO_URL,
      cdevOrgId: row.CDEV_ORG_ID,
      cdevOrgName: row.CDEV_ORG_NAME,
      cdevOrgLogo: row.CDEV_ORG_LOGO,
      isMember: row.IS_MEMBER,
      memberAccountType: row.MEMBER_ACCOUNT_TYPE,
      membershipId: row.MEMBERSHIP_ID,
      membershipProjectId: row.MEMBERSHIP_PROJECT_ID,
      membershipProjectName: row.MEMBERSHIP_PROJECT_NAME,
      membershipTierDisplayName: row.MEMBERSHIP_TIER_DISPLAY_NAME,
      membershipTierClass: row.MEMBERSHIP_TIER_CLASS,
    }));
  }
}
