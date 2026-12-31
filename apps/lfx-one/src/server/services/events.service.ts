// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

// Generated with [Claude Code](https://claude.ai/code)

import {
  COMING_SOON_SENTINEL,
  GATEWAZE_EVENT_ID_LIKE,
  DEFAULT_EVENT_SORT_FIELD,
  RECOMMENDED_EVENTS_LIMIT,
  DEFAULT_VISA_REQUEST_SORT_FIELD,
  EVENT_REQUEST_SOURCE_TABLES,
  EVENT_SOURCE_BACKFILL,
  GITHUB_PRIMARY_SUB_PREFIX,
  FOUNDATION_EVENTS_LISTED_STATUSES,
  MY_EVENT_STATUS,
  ORG_SEARCH_CREATE_ORG_DEFAULTS,
  SALESFORCE_ID_NOT_FOUND_ERROR,
  TRAVEL_FUND_CNCF_PROJECTS_LIST_MAX_LENGTH,
  TRAVEL_FUND_COMMUNITY_USER_SERVICE_EVENT_ID,
  TRAVEL_FUND_DIVERSITY_OTHER_DESCRIPTION_MAX_LENGTH,
  TRAVEL_FUND_GITHUB_ACCOUNT_NOT_LINKED_ERROR,
  TRAVEL_FUND_EVENTS_TABLE,
  TRAVEL_FUND_ORG_FUNDING_OPTIONS,
  TRAVEL_FUND_ORG_FUNDING_OPTIONS_CNCF,
  TRAVEL_FUND_PROJECT_IDS,
  TRAVEL_FUND_SCHOLARSHIP_REASON_MAX_LENGTH,
  VALID_EVENT_SORT_FIELDS,
  VALID_VISA_REQUEST_SORT_FIELDS,
  VIRTUAL_REGISTRATION_COLUMN,
  WHOLE_NUMBER_PATTERN,
  YES_NO_OPTIONS,
  getCountryByCode,
} from '@lfx-one/shared/constants';
import {
  EventRegistrantIdentity,
  EventRequestSourceTable,
  EventRow,
  EventSortOrder,
  EventsResponse,
  FoundationEvent,
  GetEventOrganizationsOptions,
  GetEventRequestsOptions,
  GetEventsOptions,
  GetMyEventsOptions,
  GetTravelFundEventsOptions,
  GetUpcomingCountriesResponse,
  MyEvent,
  MyEventOrganizationsResponse,
  MyEventRow,
  MyEventsResponse,
  MyEventStatus,
  OpenTravelFundEvent,
  TravelFundAboutMe,
  TravelFundApplication,
  TravelFundApplicationResponse,
  TravelFundGithubAccount,
  TravelFundOnlinePresence,
  TravelFundProjectFlags,
  TravelFundRequestsResponse,
  TravelFundUserServiceCommunityEventFields,
  TravelFundUserServiceProjectFields,
  TravelFundUserServiceRequest,
  OrgCreateRequest,
  OrgSearchResponse,
  OrgSearchResult,
  RequestType,
  SnowflakeQueryResult,
  VisaRequest,
  VisaRequestApplication,
  VisaRequestApplicationResponse,
  VisaRequestRow,
  VisaRequestsResponse,
} from '@lfx-one/shared/interfaces';
import {
  buildTravelFundGithubHandle,
  buildTravelFundPublicProfileLink,
  canonicalEventPageIdentity,
  dateOnlyToUtcMidnightIso,
  extractEventSlugFromUrl,
  formatDateToUTC,
  isBackfillEventSource,
  isLocalDateOnlyString,
  isValidGithubHandle,
  isValidLinkedinHandle,
  isValidWebsiteUrl,
  isWebsiteUrlWithinMaxLength,
  normalizeCompanyWebsite,
  normalizeLinkedinHandle,
  normalizeToUrl,
  toSafeHttpsUrl,
} from '@lfx-one/shared/utils';
import { Request } from 'express';

import { MicroserviceError } from '../errors';
import { getApiGatewayBaseUrl } from '../helpers/api-gateway.helper';
import { registrantFilterSql } from '../helpers/event-registrant.helper';
import { gatewayFetch } from '../helpers/gateway-fetch.helper';
import { mapGithubIdentities } from '../helpers/github-identities.helper';
import { isInvalidIdentifierError } from '../helpers/snowflake-error.helper';
import { getEffectiveSub, isImpersonating } from '../utils/auth-helper';
import { Auth0Service } from './auth0.service';
import { logger } from './logger.service';
import { getRegistrationModeResolver } from './registration-mode-resolver.service';
import { WalletPassAvailability } from './wallet-pass-availability.service';
import { SnowflakeService } from './snowflake.service';
import { UserService } from './user.service';

export class EventsService {
  private snowflakeService: SnowflakeService;
  private userService: UserService;
  private readonly auth0Service = new Auth0Service();

  public constructor() {
    this.snowflakeService = SnowflakeService.getInstance();
    this.userService = new UserService();
  }

  /**
   * "Recommended for you" (#6536): at most RECOMMENDED_EVENTS_LIMIT open upcoming Cvent events, not yet registered, that belong to a project the user contributes to.
   * Projects are matched on project id (the slug is resolved to `PROJECT_ID` through `EVENT_REGISTRATIONS`; `SILVER_DIM.EVENTS` carries no slug column), never on the project name.
   * One warehouse query. Each row's action is the #6530 resolver's `registration`; the list never decides it.
   */
  public async getRecommendedEvents(req: Request, registrant: EventRegistrantIdentity, affiliatedProjectSlugs: string[] = []): Promise<MyEventsResponse> {
    const empty: MyEventsResponse = { data: [], total: 0, pageSize: RECOMMENDED_EVENTS_LIMIT, offset: 0 };
    const slugs = affiliatedProjectSlugs.map((slug) => slug.toLowerCase());
    if (slugs.length === 0) return empty;

    const registrantFilter = registrantFilterSql(registrant);
    const sources = [
      ...(slugs.length > 0
        ? [
            `D.PROJECT_ID IN (
              SELECT PROJECT_ID FROM ANALYTICS.PLATINUM_LFX_ONE.EVENT_REGISTRATIONS
              WHERE LOWER(PROJECT_SLUG) IN (${slugs.map(() => '?').join(', ')}) AND PROJECT_ID IS NOT NULL
            )`,
          ]
        : []),
    ];
    // Only open Cvent events are recommended (#7701): a `Pending` Cvent event can repeat a live one with other dates, and no column flags test
    // events, so other sources (Bevy community meetups, where sample rows live) stay out. Neither rule compares names.
    // A registration can still sit on the Gatewaze twin of a Cvent event (same project, dates and city), so it excludes the event too. The keys are
    // nullable, so they are compared with EQUAL_NULL (two NULLs match) rather than `=`, which would never match a NULL city or project.
    const twinMatch = (alias: string): string => `(
      ((${alias}.EVENT_ID LIKE '${GATEWAZE_EVENT_ID_LIKE}' ESCAPE '!') <> (D.EVENT_ID LIKE '${GATEWAZE_EVENT_ID_LIKE}' ESCAPE '!'))
      AND EQUAL_NULL(${alias}.PROJECT_NAME, D.PROJECT_NAME)
      AND EQUAL_NULL(${alias}.EVENT_START_DATE, D.EVENT_START_DATE)
      AND EQUAL_NULL(${alias}.EVENT_END_DATE, D.EVENT_END_DATE)
      AND EQUAL_NULL(LOWER(${alias}.EVENT_CITY), LOWER(D.EVENT_CITY))
    )`;
    const sql = `
      SELECT
        D.EVENT_ID,
        D.EVENT_NAME,
        D.EVENT_START_DATE,
        D.EVENT_END_DATE,
        D.EVENT_LOCATION,
        D.EVENT_CITY,
        D.EVENT_COUNTRY,
        D.PROJECT_ID,
        D.PROJECT_NAME,
        NULL AS PROJECT_SLUG,
        NULL AS ACCOUNT_NAME,
        NULL AS ACCOUNT_LOGO_URL,
        NULL AS EVENT_SOURCE,
        D.EVENT_URL,
        D.EVENT_REGISTRATION_URL,
        NULL AS USER_ROLE,
        NULL AS REGISTRATION_STATUS,
        NULL AS TF_REQUEST_STATUS,
        NULL AS VL_REQUEST_STATUS,
        NULL AS GROSS_REVENUE,
        NULL AS TAX_AMOUNT,
        NULL AS NET_REVENUE,
        NULL AS USER_ATTENDED,
        FALSE AS IS_REGISTERED,
        FALSE AS IS_PAST_EVENT,
        NULL AS TRAVEL_FUND_END_TS,
        1 AS TOTAL_RECORDS
      FROM ANALYTICS.SILVER_DIM.EVENTS D
      WHERE D.EVENT_STATUS = 'Active'
        AND D.SOURCE = 'cvent'
        AND D.EVENT_IS_PAST = FALSE
        AND (${sources.join(' OR ')})
        AND NOT EXISTS (
          SELECT 1 FROM ANALYTICS.PLATINUM_LFX_ONE.EVENT_REGISTRATIONS R
          JOIN ANALYTICS.SILVER_DIM.EVENTS T ON T.EVENT_ID = R.EVENT_ID
          WHERE (T.EVENT_ID = D.EVENT_ID OR ${twinMatch('T')})
            AND (COALESCE(R.IS_COLOCATED_EVENT, FALSE) OR (${registrantFilter.sql} AND R.REGISTRATION_STATUS = 'Accepted'))
        )
      QUALIFY ROW_NUMBER() OVER (PARTITION BY D.EVENT_ID ORDER BY D.EVENT_START_DATE) = 1
      ORDER BY D.EVENT_START_DATE ASC, D.EVENT_ID ASC
      LIMIT ${RECOMMENDED_EVENTS_LIMIT}
    `;
    const binds = [...slugs, ...registrantFilter.binds];

    // A warehouse failure is rethrown, so the card shows "unavailable" rather than asserting there is nothing to recommend.
    const { rows } = await this.snowflakeService.execute<MyEventRow>(sql, binds);

    const fromWarehouse = await this.withRegistration(
      req,
      rows.map((row) => this.mapRowToEvent(row))
    );
    const data = fromWarehouse.slice(0, RECOMMENDED_EVENTS_LIMIT);
    return { data, total: data.length, pageSize: RECOMMENDED_EVENTS_LIMIT, offset: 0 };
  }

  public async getMyEvents(req: Request, registrant: EventRegistrantIdentity, options: GetMyEventsOptions): Promise<MyEventsResponse> {
    const {
      isPast,
      eventId,
      projectName,
      searchQuery,
      role,
      status,
      sortField: rawSortField,
      pageSize,
      offset,
      sortOrder,
      registeredOnly,
      startDateFrom,
      startDateTo,
      country,
      affiliatedProjectSlugs,
      isVisaRequestAccepted,
    } = options;
    const sortField = rawSortField && VALID_EVENT_SORT_FIELDS.has(rawSortField) ? rawSortField : DEFAULT_EVENT_SORT_FIELD;
    const normalizedSortOrder: EventSortOrder = sortOrder === 'DESC' ? 'DESC' : 'ASC';
    const normalizedPageSize = Number.isInteger(pageSize) && pageSize > 0 ? pageSize : 10;
    const normalizedOffset = Number.isInteger(offset) && offset >= 0 ? offset : 0;
    const registrantFilter = registrantFilterSql(registrant);

    logger.debug(req, 'get_my_events', 'Building events query', {
      is_past: isPast,
      has_user_id: !!registrant.userId,
      has_event_id: !!eventId,
      has_project_name: !!projectName,
      has_search_query: !!searchQuery,
      role,
      affiliated_project_count: affiliatedProjectSlugs?.length ?? 0,
      page_size: normalizedPageSize,
      offset: normalizedOffset,
      sort_order: normalizedSortOrder,
    });

    let sql: string;
    let binds: string[];
    // The visa picker's read without the in-person filter, for while the warehouse doesn't have the column yet (#7318).
    let inPersonFallbackSql: string | null = null;

    if (isPast === false) {
      // Upcoming tab: show events from affiliated projects UNION user's registered events.
      // When affiliatedProjectSlugs is empty, use AND 1=0 so only registered events appear
      // (persona detection returned no affiliations or encountered an error).
      // The visa picker keys events on their Salesforce ID (falling back to EVENT_ID), so a deep link may carry either ID.
      const visaMode = isVisaRequestAccepted === true;
      const eventIdFilter = this.buildUpcomingEventIdFilter(eventId, visaMode);
      // Read only in visa mode, so the other upcoming reads never depend on the new column. Both CTEs add them, keeping the
      // UNION aligned. IS_VISA_REQUEST_ACCEPTED is event-level, so affiliated rows carry it too; the dedupe below ranks on it.
      const visaOnlyColumns = visaMode ? ',\n            SALESFORCE_EVENT_ID,\n            IS_VISA_REQUEST_ACCEPTED' : '';
      // Two platform events can match one Salesforce event, so the visa picker dedupes on its own key. It runs before the
      // eligibility filter, so it prefers the user's registered row, then a visa-eligible row, then a row with a Salesforce
      // ID, keeping the eligible row whenever one shares the key; EVENT_ID breaks ties so the surviving row is stable.
      const combinedDedupe = visaMode
        ? `PARTITION BY ${this.visaEventIdSql()} ORDER BY SOURCE_PRIORITY, IFF(COALESCE(IS_VISA_REQUEST_ACCEPTED, FALSE), 0, 1), IFF(SALESFORCE_EVENT_ID IS NULL, 1, 0), EVENT_ID`
        : 'PARTITION BY EVENT_ID ORDER BY SOURCE_PRIORITY';
      // The user_reg join keeps the platform EVENT_ID (e.EVENT_ID); only the projected ID changes.
      const eventIdSelect = visaMode ? `${this.visaEventIdSql('e')} AS EVENT_ID, e.EVENT_ID AS PLATFORM_EVENT_ID,` : 'e.EVENT_ID,';
      const projectNameFilter = projectName ? 'AND e.PROJECT_NAME = ?' : '';
      const searchQueryFilter = searchQuery ? 'AND e.EVENT_NAME ILIKE ?' : '';
      const roleFilterResult = role ? this.buildUpcomingRoleFilter(role) : { filter: '', binds: [] as string[] };
      const statusFilterResult = status ? this.buildUpcomingStatusFilter(status) : { filter: '', binds: [] as string[] };
      const startDateFromFilter = startDateFrom ? 'AND e.EVENT_START_DATE >= ?' : '';
      const startDateToFilter = startDateTo ? 'AND e.EVENT_START_DATE <= ?' : '';
      const countryFilter = country ? 'AND e.EVENT_COUNTRY = ?' : '';
      const registeredOnlyFilter = registeredOnly ? 'AND r.EVENT_ID IS NOT NULL' : '';
      const visaRequestAcceptedFilter = isVisaRequestAccepted ? 'AND r.IS_VISA_REQUEST_ACCEPTED = TRUE' : '';

      const slugs = affiliatedProjectSlugs ?? [];
      const hasAffiliatedSlugs = slugs.length > 0;
      const affiliatedFilter = hasAffiliatedSlugs ? `AND LOWER(PROJECT_SLUG) IN (${slugs.map(() => '?').join(', ')})` : 'AND 1=0';

      const buildUpcomingSql = (inPersonFilter: string): string => `
        WITH affiliated_upcoming AS (
          SELECT
            EVENT_ID,
            EVENT_NAME,
            EVENT_START_DATE,
            EVENT_END_DATE,
            EVENT_LOCATION,
            EVENT_CITY,
            EVENT_COUNTRY,
            PROJECT_ID,
            PROJECT_NAME,
            PROJECT_SLUG,
            ACCOUNT_NAME,
            ACCOUNT_LOGO_URL,
            EVENT_SOURCE,
            EVENT_URL,
            EVENT_REGISTRATION_URL${visaOnlyColumns}
          FROM ANALYTICS.PLATINUM_LFX_ONE.EVENT_REGISTRATIONS
          WHERE NOT (${this.isPastEventSql()})
            ${eventIdFilter.filter}
            ${affiliatedFilter}
            -- Hide co-located events from discovery rows only; registered_events keeps them.
            AND COALESCE(IS_COLOCATED_EVENT, FALSE) = FALSE
          QUALIFY ROW_NUMBER() OVER (PARTITION BY EVENT_ID ORDER BY EVENT_START_DATE) = 1
        ),
        registered_events AS (
          SELECT
            EVENT_ID,
            EVENT_NAME,
            EVENT_START_DATE,
            EVENT_END_DATE,
            EVENT_LOCATION,
            EVENT_CITY,
            EVENT_COUNTRY,
            PROJECT_ID,
            PROJECT_NAME,
            PROJECT_SLUG,
            ACCOUNT_NAME,
            ACCOUNT_LOGO_URL,
            EVENT_SOURCE,
            EVENT_URL,
            EVENT_REGISTRATION_URL${visaOnlyColumns}
          FROM ANALYTICS.PLATINUM_LFX_ONE.EVENT_REGISTRATIONS
          WHERE ${registrantFilter.sql}
            AND NOT (${this.isPastEventSql()})
            AND REGISTRATION_STATUS = 'Accepted'${inPersonFilter}
            ${eventIdFilter.filter}
          QUALIFY ROW_NUMBER() OVER (PARTITION BY EVENT_ID ORDER BY EVENT_START_DATE) = 1
        ),
        user_reg AS (
          SELECT
            EVENT_ID,
            USER_ROLE,
            REGISTRATION_STATUS,
            TF_REQUEST_STATUS,
            VL_REQUEST_STATUS,
            GROSS_REVENUE,
            TAX_AMOUNT,
            NET_REVENUE,
            USER_ATTENDED,
            IS_VISA_REQUEST_ACCEPTED,
            TRAVEL_FUND_END_TS
          FROM ANALYTICS.PLATINUM_LFX_ONE.EVENT_REGISTRATIONS
          WHERE ${registrantFilter.sql}
            AND NOT (${this.isPastEventSql()})
            AND REGISTRATION_STATUS = 'Accepted'${inPersonFilter}
          -- Matching on ID or case-folded email can return several rows per event; keep one, preferring Accepted then attended.
          QUALIFY ROW_NUMBER() OVER (PARTITION BY EVENT_ID ORDER BY IFF(REGISTRATION_STATUS = 'Accepted', 0, 1), USER_ATTENDED DESC NULLS LAST) = 1
        ),
        combined AS (
          -- The subquery is load-bearing: QUALIFY written directly after UNION ALL binds to
          -- the last SELECT block only, so the cross-branch dedup would never run (#1926).
          SELECT * FROM (
            SELECT *, 1 AS SOURCE_PRIORITY FROM registered_events
            UNION ALL
            SELECT *, 2 AS SOURCE_PRIORITY FROM affiliated_upcoming
          )
          QUALIFY ROW_NUMBER() OVER (${combinedDedupe}) = 1
        )
        SELECT
          ${eventIdSelect}
          e.EVENT_NAME,
          e.EVENT_START_DATE,
          e.EVENT_END_DATE,
          e.EVENT_LOCATION,
          e.EVENT_CITY,
          e.EVENT_COUNTRY,
          e.PROJECT_ID,
          e.PROJECT_NAME,
          e.PROJECT_SLUG,
          e.ACCOUNT_NAME,
          e.ACCOUNT_LOGO_URL,
          e.EVENT_SOURCE,
          e.EVENT_URL,
          e.EVENT_REGISTRATION_URL,
          r.USER_ROLE,
          r.REGISTRATION_STATUS,
          r.TF_REQUEST_STATUS,
          r.VL_REQUEST_STATUS,
          r.GROSS_REVENUE,
          r.TAX_AMOUNT,
          r.NET_REVENUE,
          r.USER_ATTENDED,
          (r.EVENT_ID IS NOT NULL) AS IS_REGISTERED,
          -- Both CTEs feeding "combined" filter on NOT (isPastEventSql()), so every row reaching
          -- here is non-past by construction. EVENT_SOURCE is still selected so mapRowToEvent can
          -- mark an attended-but-not-yet-ended backfill row as Attended.
          FALSE AS IS_PAST_EVENT,
          r.TRAVEL_FUND_END_TS,
          COUNT(*) OVER() AS TOTAL_RECORDS
        FROM combined e
        LEFT JOIN user_reg r ON e.EVENT_ID = r.EVENT_ID
        WHERE 1=1
          ${projectNameFilter}
          ${searchQueryFilter}
          ${roleFilterResult.filter}
          ${statusFilterResult.filter}
          ${startDateFromFilter}
          ${startDateToFilter}
          ${countryFilter}
          ${registeredOnlyFilter}
          ${visaRequestAcceptedFilter}
        ORDER BY ${sortField} ${normalizedSortOrder}
        LIMIT ${normalizedPageSize} OFFSET ${normalizedOffset}
      `;
      // Visa letters are for in-person registrations only (#7318), so virtual rows leave both of the user's CTEs. In
      // registered_events that keeps a virtual registration from winning combined's visa dedupe over an in-person one on a
      // sibling platform event with the same Salesforce ID; in user_reg it runs before the dedupe, so an in-person row still
      // wins for a user registered both ways. A virtual-only user then has no user_reg row, which visaRequestAcceptedFilter
      // drops. affiliated_upcoming is left alone: its rows stand for the event, not the user. Other upcoming reads never
      // touch the column.
      sql = buildUpcomingSql(visaMode ? ` ${this.inPersonRegistrationSql()}` : '');
      inPersonFallbackSql = visaMode ? buildUpcomingSql('') : null;

      const affiliatedUpcomingBinds: string[] = [...eventIdFilter.binds, ...slugs];
      const registeredEventsBinds: string[] = [...registrantFilter.binds, ...eventIdFilter.binds];
      const userRegBinds: string[] = [...registrantFilter.binds];
      const whereBinds: string[] = [
        ...(projectName ? [projectName] : []),
        ...(searchQuery ? [`%${searchQuery}%`] : []),
        ...roleFilterResult.binds,
        ...statusFilterResult.binds,
        ...(startDateFrom ? [startDateFrom] : []),
        ...(startDateTo ? [startDateTo] : []),
        ...(country ? [country] : []),
      ];
      binds = [...affiliatedUpcomingBinds, ...registeredEventsBinds, ...userRegBinds, ...whereBinds];

      logger.debug(req, 'get_my_events', 'Upcoming events query binds', {
        affiliated_project_slugs: slugs,
        affiliated_filter_active: hasAffiliatedSlugs,
        has_user_id: !!registrant.userId,
        bind_count: binds.length,
      });
    } else {
      // Past tab (or no isPast filter): show only the user's own registered events.
      const isPastFilter = isPast !== undefined ? `AND ${isPast ? '' : 'NOT '}(${this.isPastEventSql()})` : '';
      const eventIdFilter = eventId ? 'AND EVENT_ID = ?' : '';
      const projectNameFilter = projectName ? 'AND PROJECT_NAME = ?' : '';
      const searchQueryFilter = searchQuery ? 'AND EVENT_NAME ILIKE ?' : '';
      const roleFilterResult = role ? this.buildRoleFilter(role) : { filter: '', binds: [] as string[] };
      const statusFilterResult = status ? this.buildStatusFilter(status) : { filter: '', binds: [] as string[] };

      sql = `
        SELECT
          EVENT_ID,
          EVENT_NAME,
          EVENT_START_DATE,
          EVENT_END_DATE,
          EVENT_LOCATION,
          EVENT_CITY,
          EVENT_COUNTRY,
          PROJECT_ID,
          PROJECT_NAME,
          PROJECT_SLUG,
          ACCOUNT_NAME,
          ACCOUNT_LOGO_URL,
          USER_ROLE,
          REGISTRATION_STATUS,
          TF_REQUEST_STATUS,
          VL_REQUEST_STATUS,
          GROSS_REVENUE,
          TAX_AMOUNT,
          NET_REVENUE,
          IS_PAST_EVENT,
          EVENT_SOURCE,
          EVENT_URL,
          EVENT_REGISTRATION_URL,
          USER_ATTENDED,
          TRUE AS IS_REGISTERED,
          TRAVEL_FUND_END_TS,
          COUNT(*) OVER() AS TOTAL_RECORDS
        FROM (
          -- Matching on ID or case-folded email can return several rows per event; keep one, preferring Accepted then attended.
          SELECT *
          FROM ANALYTICS.PLATINUM_LFX_ONE.EVENT_REGISTRATIONS
          WHERE ${registrantFilter.sql}
          QUALIFY ROW_NUMBER() OVER (PARTITION BY EVENT_ID ORDER BY IFF(REGISTRATION_STATUS = 'Accepted', 0, 1), USER_ATTENDED DESC NULLS LAST) = 1
        )
        WHERE TRUE
          ${isPastFilter}
          ${eventIdFilter}
          ${projectNameFilter}
          ${searchQueryFilter}
          ${roleFilterResult.filter}
          ${statusFilterResult.filter}
        ORDER BY ${sortField} ${normalizedSortOrder}
        LIMIT ${normalizedPageSize} OFFSET ${normalizedOffset}
      `;

      binds = [...registrantFilter.binds];
      if (eventId) binds.push(eventId);
      if (projectName) binds.push(projectName);
      if (searchQuery) binds.push(`%${searchQuery}%`);
      binds.push(...roleFilterResult.binds);
      binds.push(...statusFilterResult.binds);
    }

    logger.debug(req, 'get_my_events', 'Executing events query', { bind_count: binds.length });

    let result;
    try {
      result = await this.executeWithInPersonFallback<MyEventRow>(req, 'get_my_events', sql, binds, inPersonFallbackSql);
    } catch (error) {
      // Registered-only counts must distinguish an unavailable query from a confirmed zero.
      if (isPast === false && registeredOnly) {
        throw error;
      }
      logger.warning(req, 'get_my_events', 'Snowflake query failed, returning empty events', {
        error: error instanceof Error ? error.message : String(error),
        page_size: normalizedPageSize,
        offset: normalizedOffset,
      });
      return { data: [], total: 0, pageSize: normalizedPageSize, offset: normalizedOffset };
    }

    const total = result.rows.length > 0 ? result.rows[0].TOTAL_RECORDS : 0;
    const mapped = result.rows.map((row) => this.mapRowToEvent(row));
    // Past events never show Register, so they skip the (possibly Cvent-backed) resolution.
    // The pass is only for the registered rows of the plain upcoming list: not past rows, and not the visa picker (isVisaRequestAccepted), whose ids are
    // Salesforce ids. Travel funding has its own endpoint and never reaches this path.
    const data = isPast === true ? mapped : await this.withWalletPass(req, await this.withRegistration(req, mapped), isVisaRequestAccepted === true);

    logger.debug(req, 'get_my_events', 'Fetched events', { count: data.length, total });

    return { data, total, pageSize: normalizedPageSize, offset: normalizedOffset };
  }

  /**
   * Events that currently accept travel fund applications. Event-level and user-independent: read from the
   * Salesforce-anchored travel fund table, so an event qualifies before it has a registration or a platform event.
   */
  public async getTravelFundEvents(req: Request, options: GetTravelFundEventsOptions): Promise<MyEventsResponse> {
    const { eventId, searchQuery, startDateFrom, startDateTo, country, pageSize, offset } = options;
    const normalizedPageSize = Number.isInteger(pageSize) && pageSize > 0 ? pageSize : 10;
    const normalizedOffset = Number.isInteger(offset) && offset >= 0 ? offset : 0;

    logger.debug(req, 'get_travel_fund_events', 'Building travel fund events query', {
      has_event_id: !!eventId,
      has_search_query: !!searchQuery,
      page_size: normalizedPageSize,
      offset: normalizedOffset,
    });

    const eventIdFilter = eventId ? `AND ${this.travelFundEventIdMatchSql()}` : '';
    const searchQueryFilter = searchQuery ? 'AND EVENT_NAME ILIKE ?' : '';
    // The undated community event stays under every time filter.
    const startDateFromFilter = startDateFrom ? 'AND (IS_COMMUNITY_EVENT OR EVENT_START_DATE >= ?)' : '';
    const startDateToFilter = startDateTo ? 'AND (IS_COMMUNITY_EVENT OR EVENT_START_DATE <= ?)' : '';
    const countryFilter = country ? 'AND EVENT_COUNTRY = ?' : '';

    // One row per event already; columns the table lacks are NULL to keep the MyEventRow shape.
    const sql = `
      SELECT
        SALESFORCE_EVENT_ID AS EVENT_ID,
        PLATFORM_EVENT_ID,
        IS_COMMUNITY_EVENT,
        EVENT_NAME,
        EVENT_START_DATE,
        EVENT_END_DATE,
        EVENT_LOCATION,
        EVENT_CITY,
        EVENT_COUNTRY,
        PROJECT_ID,
        PROJECT_NAME,
        NULL AS PROJECT_SLUG,
        NULL AS ACCOUNT_NAME,
        NULL AS ACCOUNT_LOGO_URL,
        NULL AS EVENT_SOURCE,
        EVENT_URL,
        EVENT_REGISTRATION_URL,
        NULL AS USER_ROLE,
        NULL AS REGISTRATION_STATUS,
        NULL AS TF_REQUEST_STATUS,
        NULL AS VL_REQUEST_STATUS,
        NULL AS GROSS_REVENUE,
        NULL AS TAX_AMOUNT,
        NULL AS NET_REVENUE,
        NULL AS USER_ATTENDED,
        FALSE AS IS_REGISTERED,
        FALSE AS IS_PAST_EVENT,
        TRAVEL_FUND_END_TS,
        COUNT(*) OVER() AS TOTAL_RECORDS
      FROM ${TRAVEL_FUND_EVENTS_TABLE}
      WHERE ${this.travelFundOpenEventSql()}
        ${eventIdFilter}
        ${searchQueryFilter}
        ${startDateFromFilter}
        ${startDateToFilter}
        ${countryFilter}
      ORDER BY IS_COMMUNITY_EVENT ASC, EVENT_START_DATE ASC, EVENT_ID ASC
      LIMIT ${normalizedPageSize} OFFSET ${normalizedOffset}
    `;

    const binds: string[] = [
      ...(eventId ? [eventId, eventId] : []),
      ...(searchQuery ? [`%${searchQuery}%`] : []),
      ...(startDateFrom ? [startDateFrom] : []),
      ...(startDateTo ? [startDateTo] : []),
      ...(country ? [country] : []),
    ];

    let result;
    try {
      result = await this.snowflakeService.execute<MyEventRow>(sql, binds);
    } catch (error) {
      // Propagate so the picker shows its load-error state instead of "no events accepting applications".
      logger.warning(req, 'get_travel_fund_events', 'Snowflake query failed', {
        error: error instanceof Error ? error.message : String(error),
        page_size: normalizedPageSize,
        offset: normalizedOffset,
      });
      throw error;
    }

    const total = result.rows.length > 0 ? result.rows[0].TOTAL_RECORDS : 0;
    // projectId decides the project-specific questions (CNCF, PyTorch); only the travel fund picker carries it.
    const data = result.rows.map((row) => ({ ...this.mapRowToEvent(row), ...(row.PROJECT_ID ? { projectId: row.PROJECT_ID } : {}) }));

    logger.debug(req, 'get_travel_fund_events', 'Fetched travel fund events', { count: data.length, total });

    return { data, total, pageSize: normalizedPageSize, offset: normalizedOffset };
  }

  public async getEvents(req: Request, options: GetEventsOptions): Promise<EventsResponse> {
    const { isPast, eventId, projectNames, searchQuery, status, category, sortField: rawSortField, pageSize, offset, sortOrder } = options;
    const sortField = rawSortField && VALID_EVENT_SORT_FIELDS.has(rawSortField) ? rawSortField : DEFAULT_EVENT_SORT_FIELD;
    const normalizedSortOrder: EventSortOrder = sortOrder === 'DESC' ? 'DESC' : 'ASC';
    const normalizedPageSize = Number.isInteger(pageSize) && pageSize > 0 ? pageSize : 10;
    const normalizedOffset = Number.isInteger(offset) && offset >= 0 ? offset : 0;

    logger.debug(req, 'get_events', 'Building events query', {
      is_past: isPast,
      has_event_id: !!eventId,
      project_names_count: projectNames?.length ?? 0,
      has_search_query: !!searchQuery,
      status,
      page_size: normalizedPageSize,
      offset: normalizedOffset,
      sort_order: normalizedSortOrder,
    });

    const isPastFilter = isPast !== undefined ? `AND EVENT_IS_PAST = ${isPast ? 'TRUE' : 'FALSE'}` : '';
    const eventIdFilter = eventId ? 'AND EVENT_ID = ?' : '';
    const projectNamesFilter = projectNames && projectNames.length > 0 ? `AND PROJECT_NAME IN (${projectNames.map(() => '?').join(', ')})` : '';
    const searchQueryFilter = searchQuery ? 'AND EVENT_NAME ILIKE ?' : '';
    const categoryFilter = category ? 'AND EVENT_CATEGORY = ?' : '';
    // One row per event: a Gatewaze row that repeats a warehouse row (same project, dates and city) is dropped here, in the
    // query, so page size and total stay right. The warehouse row is the one that can have Health Metrics data, so the Gatewaze row
    // is dropped only when its twin passes the same list filters (search, status, type, past/upcoming); otherwise the
    // twin would not be shown and the event would vanish. Names are not compared, since the two sources title the same
    // event differently. A Gatewaze row with no twin stays.
    let twinStatusFilter = '';
    if (status === COMING_SOON_SENTINEL) {
      twinStatusFilter = "AND D.EVENT_STATUS IN ('Pending', 'Planned')";
    } else if (status) {
      twinStatusFilter = 'AND D.EVENT_STATUS = ?';
    }
    const duplicateFilter = eventId
      ? ''
      : `AND NOT (
          E.EVENT_ID LIKE '${GATEWAZE_EVENT_ID_LIKE}' ESCAPE '!'
          AND EXISTS (
            SELECT 1 FROM ANALYTICS.SILVER_DIM.EVENTS D
            WHERE D.EVENT_ID NOT LIKE '${GATEWAZE_EVENT_ID_LIKE}' ESCAPE '!'
              AND D.PROJECT_NAME = E.PROJECT_NAME
              AND D.EVENT_START_DATE = E.EVENT_START_DATE
              AND D.EVENT_END_DATE = E.EVENT_END_DATE
              AND LOWER(D.EVENT_CITY) = LOWER(E.EVENT_CITY)
              AND D.EVENT_STATUS IN ('Planned', 'Pending', 'Completed', 'Active')
              ${isPast !== undefined ? `AND D.EVENT_IS_PAST = ${isPast ? 'TRUE' : 'FALSE'}` : ''}
              ${searchQuery ? 'AND D.EVENT_NAME ILIKE ?' : ''}
              ${twinStatusFilter}
              ${category ? 'AND D.EVENT_CATEGORY = ?' : ''}
          )
        )`;
    let statusFilter = '';
    if (status === COMING_SOON_SENTINEL) {
      statusFilter = "AND EVENT_STATUS IN ('Pending', 'Planned')";
    } else if (status) {
      statusFilter = 'AND EVENT_STATUS = ?';
    }

    const sql = `
      SELECT
        E.EVENT_ID,
        EVENT_NAME,
        EVENT_CATEGORY,
        EVENT_START_DATE,
        EVENT_END_DATE,
        EVENT_LOCATION,
        EVENT_CITY,
        EVENT_COUNTRY,
        EVENT_STATUS,
        EVENT_IS_PAST AS IS_PAST_EVENT,
        ANY_VALUE(EVENT_URL) AS EVENT_URL,
        ANY_VALUE(EVENT_REGISTRATION_URL) AS EVENT_REGISTRATION_URL,
        ANY_VALUE(ATTENDEES) AS ATTENDEES,
        COUNT(*) OVER() AS TOTAL_RECORDS
      FROM ANALYTICS.SILVER_DIM.EVENTS E
      LEFT JOIN (SELECT EVENT_ID, COUNT(REGISTRATION_ID) AS ATTENDEES
      FROM ANALYTICS.PLATINUM_LFX_ONE.EVENT_REGISTRATIONS WHERE IS_PAST_EVENT = TRUE AND USER_ATTENDED = TRUE GROUP BY EVENT_ID) EA
        ON E.EVENT_ID = EA.EVENT_ID
      WHERE EVENT_STATUS IN (${FOUNDATION_EVENTS_LISTED_STATUSES.map((value) => `'${value}'`).join(', ')})
        ${isPastFilter}
        ${eventIdFilter}
        ${projectNamesFilter}
        ${searchQueryFilter}
        ${statusFilter}
        ${categoryFilter}
        ${duplicateFilter}
      GROUP BY
        E.EVENT_ID,
        EVENT_NAME,
        EVENT_CATEGORY,
        EVENT_START_DATE,
        EVENT_END_DATE,
        EVENT_LOCATION,
        EVENT_CITY,
        EVENT_COUNTRY,
        EVENT_STATUS,
        EVENT_IS_PAST
      ORDER BY ${sortField} ${normalizedSortOrder}
      LIMIT ${normalizedPageSize} OFFSET ${normalizedOffset}
    `;

    const binds: string[] = [];
    if (eventId) binds.push(eventId);
    if (projectNames && projectNames.length > 0) binds.push(...projectNames);
    if (searchQuery) binds.push(`%${searchQuery}%`);
    if (status && status !== COMING_SOON_SENTINEL) binds.push(status);
    if (category) binds.push(category);
    if (!eventId) {
      // The twin check repeats the list filters, in the order the duplicate predicate lists them.
      if (searchQuery) binds.push(`%${searchQuery}%`);
      if (status && status !== COMING_SOON_SENTINEL) binds.push(status);
      if (category) binds.push(category);
    }

    logger.debug(req, 'get_events', 'Executing events query', { bind_count: binds.length });

    let result;
    try {
      result = await this.snowflakeService.execute<EventRow>(sql, binds);
    } catch (error) {
      logger.warning(req, 'get_events', 'Snowflake query failed, returning empty events', {
        error: error instanceof Error ? error.message : String(error),
        page_size: normalizedPageSize,
        offset: normalizedOffset,
      });
      return { data: [], total: 0, pageSize: normalizedPageSize, offset: normalizedOffset };
    }

    const total = result.rows.length > 0 ? result.rows[0].TOTAL_RECORDS : 0;
    const data = result.rows.map((row) => this.mapRowToFoundationEvent(row));

    logger.debug(req, 'get_events', 'Fetched events', { count: data.length, total });

    return { data, total, pageSize: normalizedPageSize, offset: normalizedOffset };
  }

  public async getEventOrganizations(
    req: Request,
    registrant: EventRegistrantIdentity,
    options: GetEventOrganizationsOptions
  ): Promise<MyEventOrganizationsResponse> {
    const { projectName, isPast, affiliatedProjectSlugs, registeredOnly } = options;

    logger.debug(req, 'get_event_organizations', 'Building organizations query', {
      has_project_name: !!projectName,
      is_past: isPast,
      affiliated_project_count: affiliatedProjectSlugs?.length ?? 0,
    });

    let sql: string;
    const binds: string[] = [];
    const registrantFilter = registrantFilterSql(registrant);

    if (isPast === true) {
      // Past tab: return only foundations from the authenticated user's registered past events.
      const projectNameFilter = projectName ? 'AND PROJECT_NAME = ?' : '';
      sql = `
        SELECT DISTINCT PROJECT_NAME
        FROM ANALYTICS.PLATINUM_LFX_ONE.EVENT_REGISTRATIONS
        WHERE ${registrantFilter.sql}
          AND (${this.isPastEventSql()})
          ${projectNameFilter}
        ORDER BY PROJECT_NAME
      `;
      binds.push(...registrantFilter.binds);
      if (projectName) binds.push(projectName);
    } else {
      // Registered co-located events remain eligible; only affiliated discovery excludes them.
      const projectNameFilter = projectName ? 'AND PROJECT_NAME = ?' : '';
      const slugs = registeredOnly ? [] : (affiliatedProjectSlugs ?? []);
      const hasAffiliatedSlugs = slugs.length > 0;
      const affiliatedFilter = hasAffiliatedSlugs
        ? `OR (LOWER(PROJECT_SLUG) IN (${slugs.map(() => '?').join(', ')}) AND COALESCE(IS_COLOCATED_EVENT, FALSE) = FALSE)`
        : '';

      sql = `
        SELECT DISTINCT PROJECT_NAME
        FROM ANALYTICS.PLATINUM_LFX_ONE.EVENT_REGISTRATIONS
        WHERE NOT (${this.isPastEventSql()})
          AND ((${registrantFilter.sql} AND REGISTRATION_STATUS = 'Accepted') ${affiliatedFilter})
          ${projectNameFilter}
        ORDER BY PROJECT_NAME
      `;
      binds.push(...registrantFilter.binds);
      if (hasAffiliatedSlugs) binds.push(...slugs);
      if (projectName) binds.push(projectName);
    }

    logger.debug(req, 'get_event_organizations', 'Executing organizations query', { bind_count: binds.length });

    let result;
    try {
      result = await this.snowflakeService.execute<{ PROJECT_NAME: string }>(sql, binds);
    } catch (error) {
      logger.warning(req, 'get_event_organizations', 'Snowflake query failed, returning empty organizations', {
        error: error instanceof Error ? error.message : String(error),
      });
      return { data: [] };
    }

    const data = result.rows.map((row) => row.PROJECT_NAME);

    logger.debug(req, 'get_event_organizations', 'Fetched organizations', { count: data.length });

    return { data };
  }

  /** Countries for the location filter. For travel funding they come from the same events and rule as the picker list. */
  public async getUpcomingCountries(req: Request, requestType?: RequestType): Promise<GetUpcomingCountriesResponse> {
    logger.debug(req, 'get_upcoming_countries', 'Fetching distinct countries for upcoming events', { request_type: requestType });

    const source =
      requestType === 'travel-fund'
        ? `${TRAVEL_FUND_EVENTS_TABLE}
      WHERE ${this.travelFundOpenEventSql()}`
        : `ANALYTICS.PLATINUM_LFX_ONE.EVENT_REGISTRATIONS
      WHERE NOT (${this.isPastEventSql()})`;

    const sql = `
      SELECT DISTINCT EVENT_COUNTRY
      FROM ${source}
        AND NULLIF(TRIM(EVENT_COUNTRY), '') IS NOT NULL
      ORDER BY EVENT_COUNTRY
    `;

    let result;
    try {
      result = await this.snowflakeService.execute<{ EVENT_COUNTRY: string }>(sql, []);
    } catch (error) {
      logger.warning(req, 'get_upcoming_countries', 'Snowflake query failed, returning empty countries', {
        error: error instanceof Error ? error.message : String(error),
      });
      return { data: [] };
    }

    const data = result.rows.map((row) => row.EVENT_COUNTRY);

    logger.debug(req, 'get_upcoming_countries', 'Fetched countries', { count: data.length });

    return { data };
  }

  public async getVisaRequests(req: Request, registrant: EventRegistrantIdentity, options: GetEventRequestsOptions): Promise<VisaRequestsResponse> {
    return this.executeEventRequestsQuery(
      req,
      registrant,
      options,
      EVENT_REQUEST_SOURCE_TABLES.VISA_LETTERS,
      'VL_REQUEST_STATUS',
      'VL_APPLICATION_DATE',
      'get_visa_requests'
    );
  }

  public async getTravelFundRequests(req: Request, registrant: EventRegistrantIdentity, options: GetEventRequestsOptions): Promise<TravelFundRequestsResponse> {
    // Travel funding does not require a registration, so requests are read from their own table rather than EVENT_REGISTRATIONS.
    return this.executeEventRequestsQuery(
      req,
      registrant,
      options,
      EVENT_REQUEST_SOURCE_TABLES.TRAVEL_FUNDING,
      'TF_REQUEST_STATUS',
      'TF_APPLICATION_DATE',
      'get_travel_fund_requests'
    );
  }

  /**
   * The event ID to send user-service for a visa letter the user may apply for, using the same rules as the step 1 event picker
   * (the user's accepted registration for an upcoming visa-eligible event), or null when they may not apply.
   * The picker keys events on the Salesforce event ID, but user-service looks events up by `platform.event_view.sfid`,
   * which is the platform EVENT_ID for a platform event; sending the Salesforce ID returns a 404. So this returns EVENT_ID.
   * Unlike the list queries, a Snowflake failure throws so a submit is never accepted or rejected on missing data. A
   * virtual-only registration is refused, the same as in the picker (#7318).
   */
  public async getVisaRequestEventId(req: Request, registrant: EventRegistrantIdentity, eventId: string): Promise<string | null> {
    const registrantFilter = registrantFilterSql(registrant);

    // Two platform events can share a Salesforce event ID; order by EVENT_ID so the pick is stable.
    const buildSql = (inPersonFilter: string): string => `
      SELECT EVENT_ID
      FROM ANALYTICS.PLATINUM_LFX_ONE.EVENT_REGISTRATIONS
      WHERE ${registrantFilter.sql}
        AND ${this.visaEventIdSql()} = ?
        AND NOT (${this.isPastEventSql()})
        AND REGISTRATION_STATUS = 'Accepted' AND IS_VISA_REQUEST_ACCEPTED = TRUE${inPersonFilter}
      ORDER BY EVENT_ID
      LIMIT 1
    `;

    const result = await this.executeWithInPersonFallback<{ EVENT_ID: string }>(
      req,
      'check_event_request_eligibility',
      buildSql(` ${this.inPersonRegistrationSql()}`),
      [...registrantFilter.binds, eventId],
      buildSql('')
    );
    const userServiceEventId = result.rows[0]?.EVENT_ID ?? null;

    logger.debug(req, 'check_event_request_eligibility', 'Checked visa letter eligibility', {
      event_id: eventId,
      user_service_event_id: userServiceEventId,
      eligible: userServiceEventId !== null,
    });

    return userServiceEventId;
  }

  /**
   * The open travel fund event a platform or Salesforce event ID points to, or null. Its `userServiceEventId` is the ID
   * user-service looks the event up by (`platform.event_view.sfid`): the platform event ID when there is one, else the
   * Salesforce event ID. Throws on a Snowflake failure, so a submit is never accepted or rejected on missing data.
   */
  public async getOpenTravelFundEvent(req: Request, eventId: string): Promise<OpenTravelFundEvent | null> {
    const sql = `
      SELECT COALESCE(PLATFORM_EVENT_ID, SALESFORCE_EVENT_ID) AS USER_SERVICE_EVENT_ID, IS_COMMUNITY_EVENT, PROJECT_ID
      FROM ${TRAVEL_FUND_EVENTS_TABLE}
      WHERE ${this.travelFundEventIdMatchSql()}
        AND ${this.travelFundOpenEventSql()}
      ORDER BY USER_SERVICE_EVENT_ID
      LIMIT 1
    `;

    const result = await this.snowflakeService.execute<{ USER_SERVICE_EVENT_ID: string; IS_COMMUNITY_EVENT: boolean; PROJECT_ID: string | null }>(sql, [
      eventId,
      eventId,
    ]);
    const row = result.rows[0];

    logger.debug(req, 'get_open_travel_fund_event', 'Resolved travel fund event', {
      event_id: eventId,
      user_service_event_id: row?.USER_SERVICE_EVENT_ID,
      found: !!row,
    });

    return row ? { userServiceEventId: row.USER_SERVICE_EVENT_ID, isCommunityEvent: !!row.IS_COMMUNITY_EVENT, projectId: row.PROJECT_ID ?? null } : null;
  }

  /**
   * Submit a visa letter application to the API Gateway user-service.
   * `userServiceEventId` is the server-resolved event ID from `getVisaRequestEventId`, never the client's.
   */
  public async submitVisaRequestApplication(
    req: Request,
    payload: VisaRequestApplication,
    userServiceEventId: string
  ): Promise<VisaRequestApplicationResponse> {
    logger.debug(req, 'submit_visa_request_application', 'Submitting visa letter application', {
      event_id: payload.eventId,
      user_service_event_id: userServiceEventId,
      event_name: payload.eventName,
    });

    const apiGwAudience = process.env['API_GW_AUDIENCE'];

    if (!apiGwAudience) {
      throw new MicroserviceError('API_GW_AUDIENCE environment variable is not configured', 503, 'API_GATEWAY_MISCONFIGURED', {
        operation: 'submit_visa_request_application',
      });
    }

    if (!req.apiGatewayToken) {
      throw new MicroserviceError('API Gateway token not available', 503, 'API_GATEWAY_UNAVAILABLE', {
        operation: 'submit_visa_request_application',
      });
    }

    const { applicantInfo } = payload;
    // Derive the user's Salesforce ID from the authenticated session — never trust client-provided userId
    const profile = await this.userService.getApiGatewayProfile(req);
    const serverUserId = profile.ID;

    if (!serverUserId) {
      throw new MicroserviceError('Salesforce ID not found in API Gateway profile — cannot submit visa request', 422, SALESFORCE_ID_NOT_FOUND_ERROR, {
        operation: 'submit_visa_request_application',
      });
    }

    const targetUrl = `${apiGwAudience.replace(/\/+$/, '')}/user-service/v1/users/${serverUserId}/visaletterrequests`;

    // The body is client JSON, so a non-string or blank value counts as missing.
    const text = (value: unknown): string => (typeof value === 'string' ? value.trim() : '');
    // user-service requires few of these; the rest are required here, as in myprofile, so the letter is complete.
    const letterFields = {
      firstName: text(applicantInfo.firstName),
      lastName: text(applicantInfo.lastName),
      nameAsPerPassport: text(applicantInfo.nameAsPerPassport),
      passportNumber: text(applicantInfo.passportNumber),
      birthCountry: text(applicantInfo.birthCountry),
      phone: text(applicantInfo.phone),
      jobTitle: text(applicantInfo.jobTitle),
      addressLine1: text(applicantInfo.addressLine1),
      city: text(applicantInfo.city),
      state: text(applicantInfo.state),
      zip: text(applicantInfo.zip),
      addressCountry: text(applicantInfo.addressCountry),
    };
    const addressLine2 = text(applicantInfo.addressLine2);

    // Converted up front so an impossible date (e.g. 1990-02-31) fails here instead of reaching user-service as null.
    const birthDate = this.toUpstreamCalendarDate(req, 'birthDate', applicantInfo.birthDate);

    const missingFields: string[] = Object.entries(letterFields)
      .filter(([, value]) => !value)
      .map(([field]) => field);
    if (!applicantInfo.attendeeType) missingFields.push('attendeeType');
    if (!applicantInfo.attendeeAccommodationPaidBy) missingFields.push('attendeeAccommodationPaidBy');
    if (!birthDate) missingFields.push('birthDate');
    if (!applicantInfo.organizationID) missingFields.push('organizationID');
    if (missingFields.length > 0) {
      throw new MicroserviceError(`Missing or invalid visa request fields: ${missingFields.join(', ')}`, 422, 'INVALID_REQUEST_FIELDS', {
        operation: 'submit_visa_request_application',
        errorBody: { missingFields },
      });
    }

    // The server-resolved platform EVENT_ID user-service looks the event up by, not the picker's Salesforce event ID.
    let eventID = userServiceEventId;
    if (process.env['NODE_ENV'] !== 'production' && process.env['API_GW_DEV_EVENT_ID_OVERRIDE']) {
      logger.warning(req, 'submit_visa_request_application', 'Using API_GW_DEV_EVENT_ID_OVERRIDE (dev-only)', {
        override_event_id: process.env['API_GW_DEV_EVENT_ID_OVERRIDE'],
        original_event_id: userServiceEventId,
      });
      eventID = process.env['API_GW_DEV_EVENT_ID_OVERRIDE'];
    }

    const body = {
      onBehalfRequest: false, // We're not including this in the form so we just default it
      attendeeAccommodationPaidBy: applicantInfo.attendeeAccommodationPaidBy,
      attendeeType: applicantInfo.attendeeType,
      // user-service stores countries as submitted, so a code is sent as its full name.
      birthCountry: getCountryByCode(letterFields.birthCountry),
      birthDate,
      email: applicantInfo.email,
      eventID: eventID,
      firstName: letterFields.firstName,
      lastName: letterFields.lastName,
      nameAsPerPassport: letterFields.nameAsPerPassport,
      contactNumber: letterFields.phone,
      jobTitle: letterFields.jobTitle,
      organizationID: applicantInfo.organizationID,
      passportNumber: letterFields.passportNumber,
      requestingUserID: serverUserId,
      userID: serverUserId,
      username: applicantInfo.email,
      addressLine01: letterFields.addressLine1,
      ...(addressLine2 && { addressLine02: addressLine2 }),
      City: letterFields.city,
      State: letterFields.state,
      PostalCode: letterFields.zip,
      Country: getCountryByCode(letterFields.addressCountry),
    };

    logger.info(req, 'submit_visa_request_application', 'Calling API Gateway visa endpoint', {
      target_url: targetUrl,
      server_user_id: serverUserId,
      event_id: eventID,
    });

    const upstream = await fetch(targetUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${req.apiGatewayToken}`,
      },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(30000),
    });

    if (!upstream.ok) {
      const errorText = await upstream.text().catch(() => '');
      throw new MicroserviceError(`Visa letter API returned ${upstream.status}`, upstream.status, 'API_GATEWAY_ERROR', {
        operation: 'submit_visa_request_application',
        errorBody: errorText,
      });
    }

    logger.debug(req, 'submit_visa_request_application', 'Visa letter application submitted successfully', {
      event_id: eventID,
    });

    return { success: true, message: 'Your visa letter application has been submitted successfully.' };
  }

  /**
   * What the travel fund About Me step's Online presence cards start from: the GitHub account an
   * application is made with, and a LinkedIn slug to pre-fill.
   *
   * The GitHub account comes from the identities linked to the account right now, never from a
   * GitHub value stored on the profile, which can outlive an unlinked identity. A failed identity
   * lookup throws: an empty answer would send an applicant who has an account into linking another.
   *
   * LinkedIn comes from the profile's `LinkedInID`: the identity list carries no LinkedIn vanity name.
   */
  public async getTravelFundOnlinePresence(req: Request): Promise<TravelFundOnlinePresence> {
    const auth0Sub = this.requireAuth0Sub(req, 'get_travel_fund_online_presence');

    const [identities, linkedinHandle] = await Promise.all([this.auth0Service.getUserIdentities(req, auth0Sub), this.getProfileLinkedinHandle(req)]);

    const githubAccount = this.firstTravelFundGithubAccount(this.withPrimaryGithubUsername(req, mapGithubIdentities(identities)));
    logger.debug(req, 'get_travel_fund_online_presence', 'Resolved online presence', {
      has_github_account: !!githubAccount,
      has_linkedin_handle: !!linkedinHandle,
    });

    return { githubAccount, linkedinHandle };
  }

  /**
   * Submit a travel fund application.
   * `travelFundEvent` is the server-resolved event; its `userServiceEventId` is the ID user-service looks the event up by.
   */
  public async submitTravelFundApplication(
    req: Request,
    payload: TravelFundApplication,
    travelFundEvent: OpenTravelFundEvent
  ): Promise<TravelFundApplicationResponse> {
    logger.debug(req, 'submit_travel_fund_application', 'Submitting travel fund application', {
      event_id: payload.eventId,
      event_name: payload.eventName,
      estimated_total: payload.expenses.estimatedTotal,
    });

    const apiGwAudience = process.env['API_GW_AUDIENCE'];

    if (!apiGwAudience) {
      throw new MicroserviceError('API_GW_AUDIENCE environment variable is not configured', 503, 'API_GATEWAY_MISCONFIGURED', {
        operation: 'submit_travel_fund_application',
      });
    }

    if (!req.apiGatewayToken) {
      throw new MicroserviceError('API Gateway token not available', 503, 'API_GATEWAY_UNAVAILABLE', {
        operation: 'submit_travel_fund_application',
      });
    }

    // Derive the user's Salesforce ID from the authenticated session — never trust client-provided userId
    const profile = await this.userService.getApiGatewayProfile(req);
    const serverUserId = profile.ID;

    if (!serverUserId) {
      throw new MicroserviceError(
        'Salesforce ID not found in API Gateway profile — cannot submit travel fund application',
        422,
        SALESFORCE_ID_NOT_FOUND_ERROR,
        {
          operation: 'submit_travel_fund_application',
        }
      );
    }

    const targetUrl = `${apiGwAudience.replace(/\/+$/, '')}/user-service/v1/users/${serverUserId}/travelfundrequests`;

    const { aboutMe, expenses } = payload;

    // Parse numeric fields up-front so validation and body construction share the same values
    const rawNights = String(aboutMe.accommodationNumberOfNights).trim();
    const accommodationNumberOfNights = WHOLE_NUMBER_PATTERN.test(rawNights) ? Number(rawNights) : Number.NaN;
    const estimatedTotal = Number(expenses.estimatedTotal);
    // Derived from the server-resolved event, never from the client
    const projectFlags = this.getTravelFundProjectFlags(travelFundEvent);

    const validationErrors: string[] = [];
    if (!aboutMe.citizenshipCountry) validationErrors.push('citizenshipCountry');
    if (!aboutMe.organizationID) validationErrors.push('organizationID');
    if (!aboutMe.travelFromCountry) validationErrors.push('travelFromCountry');
    if (!Number.isInteger(accommodationNumberOfNights) || accommodationNumberOfNights < 0 || accommodationNumberOfNights > 4) {
      validationErrors.push('accommodationNumberOfNights');
    }
    if (!Number.isFinite(estimatedTotal) || estimatedTotal <= 0) validationErrors.push('estimatedTotal');
    validationErrors.push(...this.validateTravelFundProjectQuestions(aboutMe, projectFlags));
    const diversityOther = this.readTravelFundDiversityOther(aboutMe);
    if (diversityOther === null) validationErrors.push('diversityGroupOtherDescription');
    const onlinePresence = this.readTravelFundOnlinePresence(aboutMe);
    validationErrors.push(...onlinePresence.errors);
    if (validationErrors.length > 0) {
      throw new MicroserviceError(`Invalid travel fund request fields: ${validationErrors.join(', ')}`, 422, 'INVALID_REQUEST_FIELDS', {
        operation: 'submit_travel_fund_application',
        errorBody: { validationErrors },
      });
    }

    // The client names the account; the handle sent upstream is re-read from the identity provider, never taken from the request.
    const githubAccount = await this.getLinkedTravelFundGithubAccount(req);
    if (!githubAccount || githubAccount.githubId !== onlinePresence.githubId || !isValidGithubHandle(githubAccount.githubUsername)) {
      throw new MicroserviceError('The GitHub account is not linked to this account', 422, TRAVEL_FUND_GITHUB_ACCOUNT_NOT_LINKED_ERROR, {
        operation: 'submit_travel_fund_application',
      });
    }

    // myprofile sent 'community' for the community event, not the record's ID; the dev override is for real events only.
    let eventID = travelFundEvent.isCommunityEvent ? TRAVEL_FUND_COMMUNITY_USER_SERVICE_EVENT_ID : travelFundEvent.userServiceEventId;
    if (!travelFundEvent.isCommunityEvent && process.env['NODE_ENV'] !== 'production' && process.env['API_GW_DEV_EVENT_ID_OVERRIDE']) {
      logger.warning(req, 'submit_travel_fund_application', 'Using API_GW_DEV_EVENT_ID_OVERRIDE (dev-only)', {
        override_event_id: process.env['API_GW_DEV_EVENT_ID_OVERRIDE'],
        original_event_id: travelFundEvent.userServiceEventId,
      });
      eventID = process.env['API_GW_DEV_EVENT_ID_OVERRIDE'];
    }

    const body: TravelFundUserServiceRequest = {
      ...this.buildCommunityEventFields(travelFundEvent, payload, projectFlags),
      accommodationNumberOfNights,
      citizenshipCountry: aboutMe.citizenshipCountry,
      email: aboutMe.email,
      eventID: eventID,
      firstName: aboutMe.firstName,
      lastName: aboutMe.lastName,
      onBehalfRequest: false,
      organizationID: aboutMe.organizationID,
      requestingUserID: serverUserId,
      travelCostEstimationUSD: estimatedTotal,
      travelingFromCountry: aboutMe.travelFromCountry,
      userID: serverUserId,
      username: aboutMe.email,
      isDiversityLGBTQIAPlus: aboutMe.isLgbtqia,
      isDiversityOther: aboutMe.isDiversityOther,
      diversityGroupOtherDescription: diversityOther ?? '',
      isDiversityPersonWithDisability: aboutMe.isPersonWithDisability,
      isDiversityPreferNotToAnswer: aboutMe.preferNotToAnswer,
      isDiversityWoman: aboutMe.isWoman,
      githubHandle: buildTravelFundGithubHandle(githubAccount.githubUsername),
      publicProfileLink: buildTravelFundPublicProfileLink(onlinePresence.websiteUrl, onlinePresence.linkedinHandle, githubAccount.githubUsername),
      willingToWriteBlogOnEvent: aboutMe.willingToBlog === 'yes',
      ...this.buildTravelFundProjectFields(aboutMe, projectFlags),
    };

    logger.info(req, 'submit_travel_fund_application', 'Calling API Gateway travel fund endpoint', {
      target_url: targetUrl,
      server_user_id: serverUserId,
      event_id: eventID,
      is_community_event: travelFundEvent.isCommunityEvent,
      is_cncf_event: projectFlags.isCNCFEvent,
      is_pytorch_event: projectFlags.isPyTorchEvent,
    });

    let upstream: Response;
    try {
      upstream = await fetch(targetUrl, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${req.apiGatewayToken}`,
        },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(30000),
      });
    } catch (err) {
      logger.debug(req, 'submit_travel_fund_application', 'Upstream fetch failed', { err });
      throw new MicroserviceError('Travel fund API request failed', 503, 'API_GATEWAY_UNAVAILABLE', {
        operation: 'submit_travel_fund_application',
        errorBody: err instanceof Error ? err.message : String(err),
      });
    }

    if (!upstream.ok) {
      const errorText = await upstream.text().catch(() => '');
      throw new MicroserviceError(`Travel fund API returned ${upstream.status}`, upstream.status, 'API_GATEWAY_ERROR', {
        operation: 'submit_travel_fund_application',
        errorBody: errorText,
      });
    }

    logger.debug(req, 'submit_travel_fund_application', 'Travel fund application submitted successfully', {
      event_id: payload.eventId,
    });

    return { success: true, message: 'Your travel fund application has been submitted successfully.' };
  }

  /**
   * Search organizations by name via the API Gateway organization-service.
   * Returns only ID and Name from the upstream response.
   */
  public async searchOrganizations(req: Request, name: string): Promise<OrgSearchResponse> {
    logger.debug(req, 'search_organizations', 'Searching organizations by name', { name });

    const apiGwAudience = process.env['API_GW_AUDIENCE'];

    if (!apiGwAudience) {
      throw new MicroserviceError('API_GW_AUDIENCE environment variable is not configured', 503, 'API_GATEWAY_MISCONFIGURED', {
        operation: 'search_organizations',
      });
    }

    if (!req.apiGatewayToken) {
      throw new MicroserviceError('API Gateway token not available', 503, 'API_GATEWAY_UNAVAILABLE', {
        operation: 'search_organizations',
      });
    }

    const targetUrl = `${apiGwAudience.replace(/\/+$/, '')}/organization-service/v1/orgs/search?name=${encodeURIComponent(name)}`;

    let upstream: Response;
    try {
      upstream = await fetch(targetUrl, {
        method: 'GET',
        headers: {
          Authorization: `Bearer ${req.apiGatewayToken}`,
        },
        signal: AbortSignal.timeout(10000),
      });
    } catch (err) {
      logger.warning(req, 'search_organizations', 'Upstream fetch failed, returning empty', {
        name_length: name.length,
        err,
      });
      return { data: [] };
    }

    if (!upstream.ok) {
      const errorText = await upstream.text().catch(() => '');
      logger.warning(req, 'search_organizations', 'Upstream returned non-OK status, returning empty', {
        status: upstream.status,
        name_length: name.length,
        errorBody: errorText.slice(0, 500),
      });
      return { data: [] };
    }

    let json: { Data?: { ID?: string; Name?: string }[] } = {};
    try {
      const rawBody = await upstream.text();
      json = rawBody ? JSON.parse(rawBody) : {};
    } catch (err) {
      logger.warning(req, 'search_organizations', 'Upstream returned invalid JSON, returning empty', {
        name_length: name.length,
        err,
      });
      return { data: [] };
    }

    const data = this.toOrgSearchResults(json.Data);

    logger.debug(req, 'search_organizations', 'Organization search complete', { result_count: data.length });

    return { data };
  }

  /**
   * Companies in organization-service whose website matches `website`, reduced to its bare domain first.
   * The Add Company dialog checks this before creating a company, so a domain already in use is not added twice.
   */
  public async findOrganizationsByDomain(req: Request, website: string): Promise<OrgSearchResponse> {
    const domain = normalizeCompanyWebsite(website);
    logger.debug(req, 'find_organizations_by_domain', 'Looking up companies by domain', { domain });

    const baseUrl = getApiGatewayBaseUrl('find_organizations_by_domain', 'events_service');
    const params = new URLSearchParams({ domain, pageSize: '10' });
    const json = await gatewayFetch<{ Data?: { ID?: string; Name?: string }[] }>(req, `${baseUrl}/organization-service/v1/orgs?${params.toString()}`, {
      operation: 'find_organizations_by_domain',
      service: 'events_service',
      errorMessage: 'Failed to look up companies by domain',
      errorCode: 'ORGANIZATION_DOMAIN_LOOKUP_FAILED',
    });

    const data = this.toOrgSearchResults(json?.Data);
    logger.debug(req, 'find_organizations_by_domain', 'Domain lookup complete', { result_count: data.length });

    return { data };
  }

  /**
   * Creates a company in organization-service for the visa letter and travel fund Company field, and returns it in
   * the search result's shape so the field can select it. A 409 (the company already exists) reaches the client as is.
   */
  public async createOrganization(req: Request, payload: OrgCreateRequest): Promise<OrgSearchResult> {
    const website = normalizeCompanyWebsite(payload.website);
    logger.debug(req, 'create_organization', 'Creating company in organization-service', { website });

    const baseUrl = getApiGatewayBaseUrl('create_organization', 'events_service');
    const org = await gatewayFetch<{ ID?: string; Name?: string }>(req, `${baseUrl}/organization-service/v1/orgs`, {
      operation: 'create_organization',
      service: 'events_service',
      method: 'POST',
      body: {
        Name: payload.name,
        Website: website,
        ...ORG_SEARCH_CREATE_ORG_DEFAULTS,
        Description: payload.name,
      },
      errorMessage: 'Failed to create company',
      errorCode: 'ORGANIZATION_CREATE_FAILED',
    });

    const [created] = this.toOrgSearchResults(org ? [org] : []);
    if (!created) {
      throw new MicroserviceError('organization-service returned no company ID', 502, 'UPSTREAM_INVALID_RESPONSE', {
        operation: 'create_organization',
        service: 'events_service',
      });
    }

    logger.info(req, 'create_organization', 'Company created in organization-service', { organization_id: created.id });

    return created;
  }

  /**
   * Looks up an event's page and registration URLs by slug (the last segment of EVENT_URL) for the Register deep link.
   * Returns null when nothing matches or the query fails; the caller then treats the event as unknown.
   */
  public async getEventLinksBySlug(req: Request, slug: string): Promise<{ eventUrl: string | null; registrationUrl: string | null } | null> {
    // The slug is validated against SHARE_KIT_SLUG_PATTERN by the caller, so it holds only [a-z0-9-]; LIKE wildcards cannot occur in it.
    // The URL is cut at the first `?` or `#` and its trailing slash dropped before the suffix match, so the lookup sees the same path
    // `extractEventSlugFromUrl` reads from `URL.pathname` (a stored `.../my-event/?utm_source=email` still finds `my-event`).
    const sql = `
      SELECT EVENT_URL, EVENT_REGISTRATION_URL
      FROM ANALYTICS.SILVER_DIM.EVENTS
      WHERE EVENT_STATUS IN ('Planned', 'Pending', 'Completed', 'Active')
        AND RTRIM(REGEXP_REPLACE(LOWER(EVENT_URL), '[?#].*$', ''), '/') LIKE ?
      ORDER BY EVENT_START_DATE DESC
    `;
    // No LIMIT: uniqueness is judged across every row sharing the slug, so repeated rows for one page cannot hide another page.
    try {
      const result = await this.snowflakeService.execute<{ EVENT_URL: string | null; EVENT_REGISTRATION_URL: string | null }>(sql, [`%/${slug}`]);
      const matches = result.rows.filter((candidate) => extractEventSlugFromUrl(candidate.EVENT_URL) === slug);
      // Two different event pages sharing a slug is ambiguous; send nobody to a guessed link. "Different" means a different host or path:
      // the same page with another scheme, case, query, fragment or trailing slash is one page.
      const distinctPages = new Set(matches.map((candidate) => canonicalEventPageIdentity(candidate.EVENT_URL)));
      if (distinctPages.size !== 1) return null;
      // Rows are newest first; among rows for the one page, prefer the first whose registration URL the resolver can use (https, D6).
      const row = matches.find((candidate) => toSafeHttpsUrl(candidate.EVENT_REGISTRATION_URL)) ?? matches[0];
      return { eventUrl: normalizeToUrl(row.EVENT_URL ?? ''), registrationUrl: normalizeToUrl(row.EVENT_REGISTRATION_URL ?? '') };
    } catch (error) {
      logger.warning(req, 'get_event_links_by_slug', 'Snowflake query failed', { error: error instanceof Error ? error.message : String(error) });
      return null;
    }
  }

  private async executeEventRequestsQuery(
    req: Request,
    registrant: EventRegistrantIdentity,
    options: GetEventRequestsOptions,
    sourceTable: EventRequestSourceTable,
    statusColumn: string,
    applicationDateColumn: string,
    operationName: string
  ): Promise<VisaRequestsResponse> {
    const { eventId, projectName, searchQuery, status, sortField: rawSortField, pageSize, offset, sortOrder } = options;
    const sortField = rawSortField && VALID_VISA_REQUEST_SORT_FIELDS.has(rawSortField) ? rawSortField : DEFAULT_VISA_REQUEST_SORT_FIELD;
    const normalizedSortOrder: EventSortOrder = sortOrder === 'DESC' ? 'DESC' : 'ASC';
    const normalizedPageSize = Number.isInteger(pageSize) && pageSize > 0 ? pageSize : 10;
    const normalizedOffset = Number.isInteger(offset) && offset >= 0 ? offset : 0;

    logger.debug(req, operationName, 'Building event requests query', {
      has_event_id: !!eventId,
      has_project_name: !!projectName,
      has_search_query: !!searchQuery,
      status,
      page_size: normalizedPageSize,
      offset: normalizedOffset,
      sort_order: normalizedSortOrder,
    });

    const eventIdFilter = eventId ? 'AND EVENT_ID = ?' : '';
    const projectNameFilter = projectName ? 'AND PROJECT_NAME = ?' : '';
    const searchQueryFilter = searchQuery ? 'AND EVENT_NAME ILIKE ?' : '';
    const statusFilter = status ? `AND ${statusColumn} = ?` : '';
    const registrantFilter = registrantFilterSql(registrant);

    const sql = `
      SELECT
        EVENT_ID,
        EVENT_NAME,
        EVENT_URL,
        EVENT_LOCATION,
        EVENT_CITY,
        EVENT_COUNTRY,
        ${applicationDateColumn} AS APPLICATION_DATE,
        ${statusColumn} AS REQUEST_STATUS,
        TRAVEL_FUND_END_TS,
        COALESCE(EVENT_END_DATE, EVENT_START_DATE) < CURRENT_DATE() AS EVENT_ENDED,
        COUNT(*) OVER() AS TOTAL_RECORDS
      FROM (
        -- Matching on ID or case-folded email can return several rows per event; keep the latest request.
        SELECT *
        FROM ${sourceTable}
        WHERE ${statusColumn} IS NOT NULL
          AND ${registrantFilter.sql}
        QUALIFY ROW_NUMBER() OVER (PARTITION BY EVENT_ID ORDER BY ${applicationDateColumn} DESC NULLS LAST) = 1
      )
      WHERE TRUE
        ${eventIdFilter}
        ${projectNameFilter}
        ${searchQueryFilter}
        ${statusFilter}
      -- sortField is validated against VALID_VISA_REQUEST_SORT_FIELDS allowlist above; safe to interpolate
      ORDER BY ${sortField} ${normalizedSortOrder}
      LIMIT ${normalizedPageSize} OFFSET ${normalizedOffset}
    `;

    const binds: string[] = [...registrantFilter.binds];
    if (eventId) binds.push(eventId);
    if (projectName) binds.push(projectName);
    if (searchQuery) binds.push(`%${searchQuery}%`);
    if (status) binds.push(status);

    logger.debug(req, operationName, 'Executing event requests query', { bind_count: binds.length });

    let result;
    try {
      result = await this.snowflakeService.execute<VisaRequestRow>(sql, binds);
    } catch (error) {
      logger.warning(req, operationName, 'Snowflake query failed, returning empty results', {
        error: error instanceof Error ? error.message : String(error),
        page_size: normalizedPageSize,
        offset: normalizedOffset,
      });
      return { data: [], total: 0, pageSize: normalizedPageSize, offset: normalizedOffset };
    }

    const total = result.rows.length > 0 ? result.rows[0].TOTAL_RECORDS : 0;
    const data = result.rows.map((row) => this.mapRowToVisaRequest(row));

    logger.debug(req, operationName, 'Fetched event requests', { count: data.length, total });

    return { data, total, pageSize: normalizedPageSize, offset: normalizedOffset };
  }

  /**
   * SQL expression yielding whether an event is past, correcting the stale flag for backfill rows.
   *
   * IS_PAST_EVENT is a build-time snapshot of `event_start_date < CURRENT_DATE()` frozen into a
   * materialized dbt table, so it only refreshes when the model rebuilds. That is only load-bearing
   * for CSV-backfilled rows, whose synthetic dates can leave the flag wrong indefinitely and strand
   * an attended event in the Upcoming tab. For those rows recompute from the dates at query time;
   * every other source keeps the stored column verbatim, so their behaviour is unchanged.
   *
   * An event counts as past once it has *ended*, so a multi-day conference stays in Upcoming while
   * it is running. Rows with both dates null yield NULL, which — like the previous
   * `IS_PAST_EVENT = FALSE` comparison — excludes them from both tabs.
   *
   * TRIM is given an explicit character set because Snowflake's one-argument TRIM strips only
   * spaces. Left unqualified it would disagree with isBackfillEventSource() on a value like
   * '\tbackfill\n', taking the ELSE branch here while the mapper reported Attended — stranding the
   * row in Upcoming with a Past status. The set must stay byte-identical to the one that helper
   * strips; it deliberately does not use JS trim(), whose whitespace class Snowflake cannot express.
   *
   * Uses unqualified column names, so it is only valid directly against
   * ANALYTICS.PLATINUM_LFX_ONE.EVENT_REGISTRATIONS, not against a projected CTE.
   */
  private isPastEventSql(): string {
    return `CASE WHEN LOWER(TRIM(EVENT_SOURCE, ' \\t\\n\\r')) = '${EVENT_SOURCE_BACKFILL}'
                 THEN COALESCE(EVENT_END_DATE, EVENT_START_DATE) < CURRENT_DATE()
                 ELSE IS_PAST_EVENT END`;
  }

  /**
   * Open-event guard shared by the picker, its country filter and the submit check; valid only against TRAVEL_FUND_EVENTS_TABLE.
   * The table refreshes hourly, so a deadline passed since then is rechecked here. TRAVEL_FUND_END_TS is NTZ in UTC, as in the dbt rule.
   */
  private travelFundOpenEventSql(): string {
    return "(IS_COMMUNITY_EVENT OR TRAVEL_FUND_END_TS > CONVERT_TIMEZONE('UTC', CURRENT_TIMESTAMP())::TIMESTAMP_NTZ)";
  }

  /** Matches a travel fund event by platform or Salesforce event ID, so deep links work with either. Bind the ID twice. */
  private travelFundEventIdMatchSql(): string {
    return '(PLATFORM_EVENT_ID = ? OR SALESFORCE_EVENT_ID = ?)';
  }

  /**
   * The ID the visa letter flow keys an event on: its Salesforce event ID, or EVENT_ID when the event has none
   * (Bevy, Gatewaze and unmatched events). The picker returns it and eligibility matches on it. Submits instead send the
   * platform EVENT_ID that `getVisaRequestEventId` resolves, because user-service looks events up by `platform.event_view.sfid`.
   */
  private visaEventIdSql(alias?: string): string {
    const prefix = alias ? `${alias}.` : '';
    return `COALESCE(${prefix}SALESFORCE_EVENT_ID, ${prefix}EVENT_ID)`;
  }

  /**
   * Keeps only in-person registrations for visa letters (#7318): NULL and FALSE pass, TRUE is dropped. Valid only directly
   * against ANALYTICS.PLATINUM_LFX_ONE.EVENT_REGISTRATIONS.
   */
  private inPersonRegistrationSql(): string {
    return `AND COALESCE(${VIRTUAL_REGISTRATION_COLUMN}, FALSE) = FALSE`;
  }

  /**
   * Runs a visa read with the in-person filter (#7318). Until the warehouse build adds the column, Snowflake rejects the
   * read as an invalid identifier. That is expected during the rollout, so it is kept out of error telemetry and the
   * circuit breaker, logged, and `fallbackSql` (the read without the filter, as before) runs instead. The filter then
   * applies from the first read after the column ships. Any other error rejects. With no `fallbackSql`, `sql` runs as is.
   */
  private async executeWithInPersonFallback<T>(
    req: Request,
    operation: string,
    sql: string,
    binds: string[],
    fallbackSql: string | null
  ): Promise<SnowflakeQueryResult<T>> {
    if (fallbackSql === null) {
      return this.snowflakeService.execute<T>(sql, binds);
    }

    try {
      return await this.snowflakeService.execute<T>(sql, binds, { expectInvalidIdentifier: VIRTUAL_REGISTRATION_COLUMN });
    } catch (error) {
      if (!isInvalidIdentifierError(error, VIRTUAL_REGISTRATION_COLUMN)) {
        throw error;
      }
      logger.warning(req, operation, `${VIRTUAL_REGISTRATION_COLUMN} is not in the warehouse yet; reading visa eligibility without the in-person filter`, {
        err: error,
      });
      return this.snowflakeService.execute<T>(fallbackSql, binds);
    }
  }

  /**
   * The upcoming-events `eventId` filter for the EVENT_REGISTRATIONS CTEs. In visa mode a deep link may carry the
   * Salesforce event ID or the platform EVENT_ID, so either matches; the client prefers a Salesforce ID match.
   */
  private buildUpcomingEventIdFilter(eventId: string | undefined, visaMode: boolean): { filter: string; binds: string[] } {
    if (!eventId) return { filter: '', binds: [] };
    if (visaMode) return { filter: 'AND (SALESFORCE_EVENT_ID = ? OR EVENT_ID = ?)', binds: [eventId, eventId] };
    return { filter: 'AND EVENT_ID = ?', binds: [eventId] };
  }

  /** Status filter for the past events query (unqualified column names, no IS NULL support). */
  private buildStatusFilter(status: string): { filter: string; binds: string[] } {
    switch (status) {
      case 'registered':
        return { filter: 'AND REGISTRATION_STATUS = ?', binds: ['Accepted'] };
      case 'attended':
        return { filter: 'AND USER_ATTENDED = 1', binds: [] };
      default:
        return { filter: '', binds: [] };
    }
  }

  /** Role filter for the past events query (unqualified column names). */
  private buildRoleFilter(role: string): { filter: string; binds: string[] } {
    switch (role) {
      case 'attendee':
        return { filter: 'AND USER_ROLE = ?', binds: ['Attendee'] };
      case 'registered':
        return { filter: 'AND USER_ROLE = ?', binds: ['Registered'] };
      case 'speaker':
        return { filter: 'AND USER_ROLE = ?', binds: ['Speaker'] };
      case 'sponsor':
        return { filter: 'AND USER_ROLE = ?', binds: ['Sponsor'] };
      default:
        return { filter: '', binds: [] };
    }
  }

  /**
   * Status filter for the upcoming events query (LEFT JOIN — uses `r.` alias).
   * 'not-registered' matches rows where the user has no registration (r.EVENT_ID IS NULL).
   */
  private buildUpcomingStatusFilter(status: string): { filter: string; binds: string[] } {
    switch (status) {
      case 'registered':
        return { filter: 'AND r.EVENT_ID IS NOT NULL AND r.REGISTRATION_STATUS = ?', binds: ['Accepted'] };
      case 'attended':
        return { filter: 'AND r.USER_ATTENDED = 1', binds: [] };
      case 'not-registered':
        return { filter: 'AND r.EVENT_ID IS NULL', binds: [] };
      default:
        return { filter: '', binds: [] };
    }
  }

  /**
   * Role filter for the upcoming events query (LEFT JOIN — uses `r.` alias).
   * Applying a role filter naturally excludes unregistered events since r.USER_ROLE is NULL for them.
   */
  private buildUpcomingRoleFilter(role: string): { filter: string; binds: string[] } {
    switch (role) {
      case 'attendee':
        return { filter: 'AND r.USER_ROLE = ?', binds: ['Attendee'] };
      case 'registered':
        return { filter: 'AND r.USER_ROLE = ?', binds: ['Registered'] };
      case 'speaker':
        return { filter: 'AND r.USER_ROLE = ?', binds: ['Speaker'] };
      case 'sponsor':
        return { filter: 'AND r.USER_ROLE = ?', binds: ['Sponsor'] };
      default:
        return { filter: '', binds: [] };
    }
  }

  // User-service keeps only the UTC day, so send the calendar day as UTC midnight. Tabs still running
  // the old client send a local-midnight instant; keep accepting it so the submission isn't blocked.
  private toUpstreamCalendarDate(req: Request, field: string, value: string | null): string | null {
    // A date-only value is never sent through `new Date`, which rolls Feb 31 over to March 3.
    if (!value || isLocalDateOnlyString(value)) return dateOnlyToUtcMidnightIso(value);

    logger.warning(req, 'submit_visa_request_application', 'Visa date is not a YYYY-MM-DD calendar date; falling back to instant conversion', { field });
    return formatDateToUTC(value);
  }

  private mapRowToVisaRequest(row: VisaRequestRow): VisaRequest {
    return {
      id: row.EVENT_ID,
      name: row.EVENT_NAME,
      // normalizeToUrl prepends https:// to scheme-less DB URLs and drops unsafe/invalid ones; '' keeps the non-null contract.
      url: normalizeToUrl(row.EVENT_URL ?? '') ?? '',
      location: this.formatLocation(row.EVENT_LOCATION, row.EVENT_CITY, row.EVENT_COUNTRY),
      applicationDate: row.APPLICATION_DATE
        ? new Date(row.APPLICATION_DATE).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })
        : '—',
      status: row.REQUEST_STATUS,
      travelFundEnd: row.TRAVEL_FUND_END_TS ? new Date(row.TRAVEL_FUND_END_TS).toISOString() : null,
      eventEnded: !!row.EVENT_ENDED,
    };
  }

  private mapRowToFoundationEvent(row: EventRow): FoundationEvent {
    return {
      id: row.EVENT_ID,
      name: row.EVENT_NAME,
      category: row.EVENT_CATEGORY,
      url: normalizeToUrl(row.EVENT_URL ?? '') ?? '',
      registrationUrl: normalizeToUrl(row.EVENT_REGISTRATION_URL ?? ''),
      date: this.formatDateRange(row.EVENT_START_DATE, row.EVENT_END_DATE),
      location: this.formatLocation(row.EVENT_LOCATION, row.EVENT_CITY, row.EVENT_COUNTRY),
      status: row.EVENT_STATUS ?? null,
      isPast: row.IS_PAST_EVENT,
      attendees: row.ATTENDEES ?? null,
      // Marked later by the controller, which alone knows the caller and the foundation.
      hasWorkspace: false,
    };
  }

  /**
   * Marks the registered events that offer a wallet pass: the one flag is on and the registration lookup can serve the event. Evaluated on the server; any
   * failure hides the action. Only registration rows qualify: never in visa mode, never a row keyed by a Salesforce id (`platformEventId` is set when the
   * row's id was swapped for one), and never a discovery row.
   */
  private async withWalletPass(req: Request, events: MyEvent[], visaMode: boolean): Promise<MyEvent[]> {
    const registered = visaMode ? [] : events.filter((event) => event.isRegistered && !event.platformEventId);
    if (registered.length === 0) {
      return events;
    }
    try {
      // The event_uid is the EVENT_ID of the person's own registration row; the slug is only the route key and the config fallback.
      const available = await new WalletPassAvailability().availableFor(
        req,
        registered.map((event) => ({ slug: extractEventSlugFromUrl(event.url), eventId: event.id }))
      );
      const availableById = new Map(registered.map((event, index) => [event.id, available[index]]));
      return events.map((event) => ({ ...event, walletPassAvailable: event.isRegistered && availableById.get(event.id) === true }));
    } catch (error) {
      // Hiding the action is the safe fallback, but a systematic failure must be visible. The error carries no identity or pass data.
      logger.warning(req, 'get_my_events', 'Wallet pass availability failed; hiding the action', { err: error });
      return events;
    }
  }

  /** Adds the resolved `registration` to each event; a resolver failure leaves the legacy `registrationUrl` as the only signal rather than failing the list. */
  private async withRegistration(req: Request, events: MyEvent[]): Promise<MyEvent[]> {
    try {
      const resolved = await getRegistrationModeResolver().resolveMany(
        req,
        events.map((event) => ({ slug: extractEventSlugFromUrl(event.url), eventUrl: event.url || null, registrationUrl: event.registrationUrl }))
      );
      return events.map((event, index) => ({ ...event, registration: resolved[index] }));
    } catch (error) {
      logger.warning(req, 'get_my_events', 'Registration mode resolution failed, returning events without it', {
        error: error instanceof Error ? error.message : String(error),
      });
      return events;
    }
  }

  private mapRowToEvent(row: MyEventRow): MyEvent {
    // Status simplification: The query filters (buildStatusFilter / buildUpcomingStatusFilter) ensure
    // only rows with REGISTRATION_STATUS = 'Accepted' (or LEFT JOINed nulls for upcoming discovery)
    // reach this mapper. If new REGISTRATION_STATUS values are added to Snowflake, this mapping
    // should be updated to derive status from row.REGISTRATION_STATUS directly.
    let status: MyEventStatus;
    if (!row.IS_REGISTERED) {
      status = MY_EVENT_STATUS.NOT_REGISTERED;
    } else if (row.USER_ATTENDED && (row.IS_PAST_EVENT || isBackfillEventSource(row.EVENT_SOURCE))) {
      // Backfill rows are attendance records by construction, so USER_ATTENDED is authoritative for
      // them even when the event's synthetic dates have not passed yet. See EVENT_SOURCE_BACKFILL.
      status = MY_EVENT_STATUS.ATTENDED;
    } else {
      status = MY_EVENT_STATUS.REGISTERED;
    }

    return {
      id: row.EVENT_ID,
      name: row.EVENT_NAME,
      url: normalizeToUrl(row.EVENT_URL ?? '') ?? '',
      registrationUrl: normalizeToUrl(row.EVENT_REGISTRATION_URL ?? ''),
      foundation: row.PROJECT_NAME,
      startDate: row.EVENT_START_DATE ? new Date(row.EVENT_START_DATE).toISOString() : null,
      date: row.EVENT_START_DATE ? this.formatDateRange(row.EVENT_START_DATE, row.EVENT_END_DATE) : '',
      location: this.formatLocation(row.EVENT_LOCATION, row.EVENT_CITY, row.EVENT_COUNTRY),
      role: row.USER_ROLE ?? '',
      status,
      isRegistered: row.IS_REGISTERED,
      travelFundEnd: row.TRAVEL_FUND_END_TS ? new Date(row.TRAVEL_FUND_END_TS).toISOString() : null,
      ...(row.PLATFORM_EVENT_ID ? { platformEventId: row.PLATFORM_EVENT_ID } : {}),
      ...(row.IS_COMMUNITY_EVENT ? { isCommunityEvent: true } : {}),
    };
  }

  private formatDateRange(start: Date | string, end: Date | string | null): string {
    const startDate = new Date(start);
    const singleDateFormat = startDate.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });

    if (!end) {
      return singleDateFormat;
    }

    const endDate = new Date(end);
    const sameDay = startDate.toDateString() === endDate.toDateString();

    if (sameDay) {
      return singleDateFormat;
    }

    const sameMonthYear = startDate.getMonth() === endDate.getMonth() && startDate.getFullYear() === endDate.getFullYear();

    if (sameMonthYear) {
      const month = startDate.toLocaleDateString('en-US', { month: 'short' });
      return `${month} ${startDate.getDate()} – ${endDate.getDate()}, ${startDate.getFullYear()}`;
    }

    const startStr = startDate.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
    const endStr = endDate.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
    return `${startStr} – ${endStr}`;
  }

  /** The session's identity subject; reading or checking linked accounts needs one. */
  private requireAuth0Sub(req: Request, operation: string): string {
    const auth0Sub = getEffectiveSub(req);
    if (!auth0Sub) {
      throw new MicroserviceError('No identity subject on the session', 401, 'IDENTITY_UNAVAILABLE', { operation });
    }
    return auth0Sub;
  }

  /** The first linked GitHub account with a username (myprofile uses the first and offers no picker), or null. */
  private firstTravelFundGithubAccount(accounts: TravelFundGithubAccount[]): TravelFundGithubAccount | null {
    return accounts.find((account) => !!account.githubUsername) ?? null;
  }

  private async getLinkedTravelFundGithubAccount(req: Request): Promise<TravelFundGithubAccount | null> {
    const auth0Sub = this.requireAuth0Sub(req, 'submit_travel_fund_application');
    const identities = await this.auth0Service.getUserIdentities(req, auth0Sub);
    return this.firstTravelFundGithubAccount(this.withPrimaryGithubUsername(req, mapGithubIdentities(identities)));
  }

  /**
   * Fills in the username of an applicant whose primary login is GitHub. The identity list carries no
   * profile data for the primary identity, so that account comes back without a username, and connecting it
   * again can't change that. The session's own `nickname` claim is that GitHub login, so it's used for the
   * account whose subject (`github|<id>`, built from the identity) equals the session's. The `sub` itself is
   * only compared, never parsed (docs/architecture/backend/authentication.md). Never while impersonating: the
   * session's claims are then the operator's, not the applicant's.
   */
  private withPrimaryGithubUsername(req: Request, accounts: TravelFundGithubAccount[]): TravelFundGithubAccount[] {
    if (isImpersonating(req)) return accounts;

    const sessionSub = req.oidc?.user?.['sub'];
    const nickname = req.oidc?.user?.['nickname'];
    if (typeof sessionSub !== 'string' || typeof nickname !== 'string' || !nickname.trim()) return accounts;

    return accounts.map((account) =>
      !account.githubUsername && `${GITHUB_PRIMARY_SUB_PREFIX}${account.githubId}` === sessionSub ? { ...account, githubUsername: nickname.trim() } : account
    );
  }

  /**
   * The profile's LinkedIn as a bare slug, or '' — only a pre-fill, so a failed profile read degrades to none.
   * While impersonating, `req.apiGatewayToken` is the operator's, so the target's own token reads the profile
   * (as `UserService.getProfileVisibility` does), matching the target's GitHub account beside it.
   */
  private async getProfileLinkedinHandle(req: Request): Promise<string> {
    try {
      const profile = await this.userService.getApiGatewayProfile(req, isImpersonating(req) ? req.bearerToken : undefined);
      const linkedinId = profile.LinkedInID;
      return typeof linkedinId === 'string' ? normalizeLinkedinHandle(linkedinId) : '';
    } catch (error) {
      logger.warning(req, 'get_travel_fund_online_presence', 'Profile read failed; no LinkedIn pre-fill', {
        err: error instanceof Error ? error.message : String(error),
      });
      return '';
    }
  }

  /**
   * The Online presence answers from an untrusted request body, normalized, with the fields that
   * fail the rules the About Me step applies. Values the client sends for the user-service fields
   * themselves (`githubHandle`, `publicProfileLink`) are never read.
   */
  private readTravelFundOnlinePresence(aboutMe: TravelFundAboutMe): { githubId: string; linkedinHandle: string; websiteUrl: string; errors: string[] } {
    const errors: string[] = [];
    const isOptionalString = (value: unknown): value is string | null | undefined => value === undefined || value === null || typeof value === 'string';

    const githubId = typeof aboutMe.githubId === 'string' ? aboutMe.githubId.trim() : '';
    if (!githubId) errors.push('githubAccount');

    const rawLinkedin: unknown = aboutMe.linkedinHandle;
    const linkedinHandle = isOptionalString(rawLinkedin) ? normalizeLinkedinHandle(rawLinkedin) : '';
    if (!isOptionalString(rawLinkedin) || !isValidLinkedinHandle(linkedinHandle)) errors.push('linkedinHandle');

    const rawWebsite: unknown = aboutMe.websiteUrl;
    const websiteUrl = isOptionalString(rawWebsite) ? (rawWebsite ?? '').trim() : '';
    if (!isOptionalString(rawWebsite) || !isValidWebsiteUrl(websiteUrl) || !isWebsiteUrlWithinMaxLength(rawWebsite)) errors.push('websiteUrl');

    return { githubId, linkedinHandle, websiteUrl, errors };
  }

  /**
   * The "Other" group description to send: trimmed when Other is checked, '' when it isn't (an answer to a
   * hidden question is dropped, not checked). Null when Other is checked and the description is missing,
   * blank, not a string or longer than the limit.
   */
  private readTravelFundDiversityOther(aboutMe: TravelFundAboutMe): string | null {
    if (aboutMe.isDiversityOther !== true) return '';
    const raw: unknown = aboutMe.diversityOtherDescription;
    const description = typeof raw === 'string' ? raw.trim() : '';
    return description && description.length <= TRAVEL_FUND_DIVERSITY_OTHER_DESCRIPTION_MAX_LENGTH ? description : null;
  }

  /**
   * User-service community event fields. myprofile sends every one of them for every event: the applicant's own
   * event for the community event, otherwise '' for the text fields and tomorrow (UTC) for both dates. The
   * justification is the open source involvement answer, which CNCF events don't ask.
   */
  private buildCommunityEventFields(
    travelFundEvent: OpenTravelFundEvent,
    payload: TravelFundApplication,
    projectFlags: TravelFundProjectFlags
  ): TravelFundUserServiceCommunityEventFields {
    const justification = projectFlags.isCNCFEvent ? '' : payload.aboutMe.openSourceInvolvement;
    const community = payload.communityEvent;

    if (travelFundEvent.isCommunityEvent) {
      // The controller rejects a community application without its event; this keeps the body from going out without it.
      if (!community) {
        throw new MicroserviceError('The community event details are missing', 422, 'INVALID_REQUEST_FIELDS', {
          operation: 'submit_travel_fund_application',
          errorBody: { validationErrors: ['communityEvent'] },
        });
      }

      return {
        isCommunityEvent: true,
        communityEventName: community.name,
        communityEventLocationName: '',
        communityEventLocationAddress: community.address,
        communityEventLocationCity: community.city,
        communityEventLocationState: community.state,
        communityEventLocationZip: community.zip,
        communityEventLocationCountry: community.country,
        communityEventStartDate: `${community.startDate}T00:00:00Z`,
        communityEventEndDate: `${community.endDate}T00:00:00Z`,
        communityEventJustificationForFunding: justification,
      };
    }

    const tomorrow = `${new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString().slice(0, 10)}T00:00:00Z`;
    return {
      isCommunityEvent: false,
      communityEventName: '',
      communityEventLocationName: '',
      communityEventLocationAddress: '',
      communityEventLocationCity: '',
      communityEventLocationState: '',
      communityEventLocationZip: '',
      communityEventLocationCountry: '',
      communityEventStartDate: tomorrow,
      communityEventEndDate: tomorrow,
      communityEventJustificationForFunding: justification,
    };
  }

  /** CNCF and PyTorch events ask their own questions; the community event has no project and matches neither. */
  private getTravelFundProjectFlags(travelFundEvent: OpenTravelFundEvent): TravelFundProjectFlags {
    return {
      isCNCFEvent: travelFundEvent.projectId === TRAVEL_FUND_PROJECT_IDS.CNCF,
      isPyTorchEvent: travelFundEvent.projectId === TRAVEL_FUND_PROJECT_IDS.PYTORCH,
    };
  }

  /** Fields that fail the event's funding, CNCF, PyTorch or generic question rules. Answers to questions the event didn't ask are not checked. */
  private validateTravelFundProjectQuestions(aboutMe: TravelFundAboutMe, { isCNCFEvent, isPyTorchEvent }: TravelFundProjectFlags): string[] {
    const errors: string[] = [];
    const isYesNo = (value: string | undefined): boolean => YES_NO_OPTIONS.some((option) => option.value === value);
    // The request body is untrusted JSON: a non-string would throw on trim() or slip past a length check as an array.
    const isOptionalString = (value: unknown): boolean => value === undefined || typeof value === 'string';
    const isFilledString = (value: unknown): value is string => typeof value === 'string' && value.trim().length > 0;
    const fundingOptions = isCNCFEvent ? TRAVEL_FUND_ORG_FUNDING_OPTIONS_CNCF : TRAVEL_FUND_ORG_FUNDING_OPTIONS;

    if (!fundingOptions.some((option) => option.value === aboutMe.canReceiveFunds)) errors.push('fundingTypeFromOrganization');

    // Asked only for Partial Assistance; otherwise it is replaced with '' rather than checked.
    if (aboutMe.canReceiveFunds === 'partial_assistance' && !isOptionalString(aboutMe.companyPayDescription)) {
      errors.push('fundingFromOrgPartialDescription');
    }

    if (isCNCFEvent) {
      const { scholarshipReason, contributedCncfProjectsList } = aboutMe;
      if (!isFilledString(scholarshipReason) || scholarshipReason.length > TRAVEL_FUND_SCHOLARSHIP_REASON_MAX_LENGTH) errors.push('scholarshipReason');
      if (!isYesNo(aboutMe.receivedTravelFundingLast12Months)) errors.push('receivedTravelFundingLast12Months');
      if (!isYesNo(aboutMe.isActiveKubernetesMaintainer)) errors.push('isActiveKubernetesMaintainer');
      if (!isYesNo(aboutMe.isCncfAmbassador)) errors.push('isCNCFAmbassador');
      if (!isYesNo(aboutMe.isActiveCncfProjectMaintainer)) errors.push('isActiveCNCFProjectMaintainer');
      if (!isOptionalString(contributedCncfProjectsList) || (contributedCncfProjectsList ?? '').length > TRAVEL_FUND_CNCF_PROJECTS_LIST_MAX_LENGTH) {
        errors.push('contributedCNCFProjectsList');
      }
    } else {
      if (!isFilledString(aboutMe.openSourceInvolvement)) errors.push('projectInvolvementDescription');
      if (!isYesNo(aboutMe.attendingForCompany)) errors.push('attendingOnBehalfOfOrg');
    }

    if (isPyTorchEvent && !isYesNo(aboutMe.isActivePytorchContributorOrMaintainer)) errors.push('isActivePytorchProjectContributorOrMaintainer');

    return errors;
  }

  /**
   * User-service funding and project-specific fields. Every field is always sent; an answer to a question the
   * event didn't ask is replaced with its default, so a crafted request can't set a CNCF flag on another event.
   */
  private buildTravelFundProjectFields(aboutMe: TravelFundAboutMe, projectFlags: TravelFundProjectFlags): TravelFundUserServiceProjectFields {
    const { isCNCFEvent, isPyTorchEvent } = projectFlags;
    const isPartialFunding = aboutMe.canReceiveFunds === 'partial_assistance';

    return {
      fundingRequestOption: 'travel_funding_plus_complimentary_registration',
      fundingTypeFromOrganization: aboutMe.canReceiveFunds,
      fundedFromOrganization: isPartialFunding,
      fundingFromOrgPartialDescription: isPartialFunding ? (aboutMe.companyPayDescription ?? '') : '',
      scholarshipReason: isCNCFEvent ? (aboutMe.scholarshipReason ?? '') : '',
      projectInvolvementDescription: isCNCFEvent ? '' : aboutMe.openSourceInvolvement,
      receivedTravelFundingLast12Months: isCNCFEvent && aboutMe.receivedTravelFundingLast12Months === 'yes',
      isActiveKubernetesMaintainer: isCNCFEvent && aboutMe.isActiveKubernetesMaintainer === 'yes',
      isCNCFAmbassador: isCNCFEvent && aboutMe.isCncfAmbassador === 'yes',
      isActiveCNCFProjectMaintainer: isCNCFEvent && aboutMe.isActiveCncfProjectMaintainer === 'yes',
      isActivePytorchProjectContributorOrMaintainer: isPyTorchEvent && aboutMe.isActivePytorchContributorOrMaintainer === 'yes',
      contributedCNCFProjectsList: isCNCFEvent ? (aboutMe.contributedCncfProjectsList ?? '') : '',
      attendingOnBehalfOfOrg: !isCNCFEvent && aboutMe.attendingForCompany === 'yes',
      isCNCFEvent,
      isPyTorchEvent,
    };
  }

  private formatLocation(location: string | null, city: string | null, country: string | null): string {
    if (city && country) return `${city}, ${country}`;
    if (location) return location;
    return city ?? country ?? 'Virtual';
  }

  /** organization-service items as `{ id, name }`, dropping any without a string ID and Name. */
  private toOrgSearchResults(items: { ID?: string; Name?: string }[] | undefined): OrgSearchResult[] {
    return (items ?? [])
      .filter((item): item is { ID: string; Name: string } => typeof item.ID === 'string' && typeof item.Name === 'string')
      .map((item) => ({ id: item.ID, name: item.Name }));
  }
}
