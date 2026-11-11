// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { ORG_EVENTS_NEUTRAL_REGISTRANT_LABEL, ORG_EVENTS_NEUTRAL_SPEAKER_LABEL, VALKEY_CACHE } from '@lfx-one/shared/constants';
import type {
  EventAttendeeFoundationOptionRow,
  GetOrgEventsOptions,
  OrgEvent,
  OrgEventAttendee,
  OrgEventAttendeesDrawerResponse,
  OrgEventAttendeesDrawerRow,
  OrgEventDrawerHeaderRow,
  OrgEventFoundationsResponse,
  OrgEventRow,
  OrgEventSpeaker,
  OrgEventSpeakersDrawerRow,
  OrgEventSpeakersResponse,
  OrgEventsFamilyScope,
  OrgEventsFilters,
  OrgEventsParticipation,
  OrgEventsResponse,
  OrgEventsSummary,
  OrgEventsSummaryRow,
  OrgFamilyEventRow,
  OrgLensRollUpScope,
  OrgLensRowOrganization,
  OrgPeopleRelation,
  OrgPeopleSource,
  OrgRollUpSetOrg,
  SnowflakeQueryOptions,
} from '@lfx-one/shared/interfaces';
import {
  cleanEventLocation,
  effectiveOrgEventsParticipation,
  extractEventSlugFromUrl,
  formatDateToUTC,
  isObjectRow,
  isObjectRowArray,
  normalizeToUrl,
} from '@lfx-one/shared/utils';
import type { Request } from 'express';

import {
  distinctFoundationOptions,
  orgEventsAttendeePredicate,
  orgEventsCountColumn,
  orgEventsFootprintColumn,
  orgEventsRangeWindow,
  orgEventsSpeakerCountColumns,
  orgEventsSpeakerPredicate,
  orgEventsSubmittedSpeakerPredicate,
} from '../helpers/org-events-filters.helper';
import { displayText } from '../helpers/display-text.helper';
import { orgPeopleContactColumn, orgPeopleKeyColumn, orgPeopleQueryOptions, orgPeopleTable } from '../helpers/org-people-source.helper';
import { isImpersonating } from '../utils/auth-helper';

import { logger } from './logger.service';
import { PersonaDetectionService } from './persona-detection.service';
import { getRegistrationModeResolver } from './registration-mode-resolver.service';
import { SnowflakeService } from './snowflake.service';
import { withOrgCache } from './valkey.service';

/** Allowlist of columns that may appear in ORDER BY to prevent SQL injection. */
const VALID_SORT_COLUMNS: ReadonlySet<string> = new Set(['EVENT_NAME', 'EVENT_START_DATE', 'EVENT_CITY']);

/**
 * Service for the Org Lens Events page. dbt computes every count (per-event distinct people in ORG_EVENTS, person × event
 * participation in ORG_EVENT_PARTICIPATION); this service selects the company-email (`_COMPANY_EMAIL`) columns of the picked participation and applies
 * parameterized WHERE / ORDER BY / LIMIT. Attendees and speakers count only when the email on their own registration or speaker
 * record is one of the company's addresses (lfx-self-serve#5582); speakers are never read from EVENT_SPEAKERS.
 *
 * With the `cdp` source the single-company reads serve a CDP company (lfx-self-serve#6613) from the twin tables
 * CDP_EVENTS and CDP_EVENT_PARTICIPATION, keyed by `CDP_ID`, whose counted columns are named `_VERIFIED`. Its speakers are the
 * accepted speakers credited to it; its submitted talks and sponsorships are not measured, so they are `null`, never 0 or "No".
 * The roll-up reads stay account-only.
 */
export class OrgLensEventsService {
  private readonly snowflakeService: SnowflakeService;
  private readonly personaDetection: PersonaDetectionService;

  public constructor(private readonly source: OrgPeopleSource = 'account') {
    this.snowflakeService = SnowflakeService.getInstance();
    this.personaDetection = new PersonaDetectionService();
  }

  /** GET /api/orgs/:accountId/lens/events — paginated list of events for the org. */
  public async getOrgEvents(req: Request, accountId: string, options: GetOrgEventsOptions): Promise<OrgEventsResponse> {
    const { isPast, searchQuery, status, pageSize, offset, sortField, sortOrder, participation, eventScope, foundation, range } = options;
    const { codeEventIds = [], onlyCodeEvents = false } = options;
    const sortColumn = VALID_SORT_COLUMNS.has(sortField) ? sortField : 'EVENT_START_DATE';

    logger.debug(req, 'get_org_lens_events', 'Building org events query', {
      account_id: accountId,
      is_past: isPast,
      has_search: !!searchQuery,
      status,
      page_size: pageSize,
      offset,
    });

    // Started before the read, not after it: the staff check is an upstream round trip that depends
    // on nothing in the rows, and its per-request memo lives on this service's own private
    // `PersonaDetectionService`. Awaiting it after the rows put that trip in series with Valkey or
    // Snowflake on every list response, cache hits included. `checkLFStaff` catches and resolves
    // `false`, so an early return that never awaits this promise cannot reject unhandled.
    const includeGoal = this.callerIsLFStaff(req);

    let rows: OrgEventRow[];
    try {
      // The Upcoming tab always counts registrations: nobody has attended an event that has not started.
      const servedParticipation = effectiveOrgEventsParticipation(participation, isPast);
      const countColumn = orgEventsCountColumn(servedParticipation, this.source);
      const footprintColumn = orgEventsFootprintColumn(this.source);
      // The "Registered" status means the organization registered someone, whatever Count is showing.
      const registeredColumn = orgEventsCountColumn('registered', this.source);

      const { sql, binds } = this.buildListQuery({
        accountId,
        isPast,
        searchQuery,
        status,
        pageSize,
        offset,
        sortColumn,
        sortOrder,
        eventScope,
        foundation,
        range,
        countColumn,
        footprintColumn,
        registeredColumn,
        codeEventIds,
        onlyCodeEvents,
      });

      rows = await withOrgCache(
        accountId,
        this.cacheKey(
          `events:v8:${paramSignature([isPast, status ?? null, searchQuery ?? null, pageSize, offset, sortColumn, sortOrder, servedParticipation, eventScope, foundation, isPast ? range : null, codeEventIds.join(','), onlyCodeEvents])}`
        ),
        VALKEY_CACHE.ORG_LENS_SNOWFLAKE_TTL_SECONDS,
        async () => (await this.snowflakeService.execute<OrgEventRow>(sql, binds, this.queryOptions(['ORG_EVENTS']))).rows,
        isEventRowArray
      );
    } catch (error) {
      logger.warning(req, 'get_org_lens_events', 'Snowflake query failed', { err: error, account_id: accountId });
      throw error;
    }

    const total = rows.length > 0 ? rows[0].TOTAL_RECORDS : 0;
    const canSeeGoal = await includeGoal;
    // Past events never show Register, so they skip the (possibly Cvent-backed) resolution.
    const mapped = rows.map((row) => this.mapRowToOrgEvent(row, canSeeGoal));
    const data = isPast ? mapped : await this.withRegistration(req, mapped);

    logger.debug(req, 'get_org_lens_events', 'Fetched org events', { count: data.length, total });

    return { data, total, pageSize, offset };
  }

  /**
   * GET /api/orgs/:accountId/lens/events/summary — Upcoming / Past / Total tiles. They follow range (Past only),
   * foundation, and scope; never search, status or tab.
   */
  public async getOrgEventsSummary(req: Request, accountId: string, filters: OrgEventsFilters): Promise<OrgEventsSummary> {
    logger.debug(req, 'get_org_lens_events_summary', 'Building org events summary query', { account_id: accountId });

    let row: OrgEventsSummaryRow | undefined;
    try {
      const codeEventIds = filters.codeEventIds ?? [];
      const scopeFilter = activityFilter(filters.scope, orgEventsFootprintColumn(this.source), codeEventIds);
      const foundationFilter = filters.foundation ? 'AND oe.FOUNDATION_ID = ?' : '';
      const sql = `
        SELECT
          COUNT(CASE WHEN oe.IS_PAST_EVENT = TRUE ${orgEventsRangeWindow('oe.EVENT_DATE', filters.range)} THEN 1 END) AS PAST_EVENTS,
          COUNT(CASE WHEN oe.IS_PAST_EVENT = FALSE THEN 1 END) AS UPCOMING_EVENTS
        FROM ${this.table('ORG_EVENTS')} oe
        WHERE oe.${this.keyColumn()} = ?
          ${scopeFilter.sql}
          ${foundationFilter}
      `;
      const binds = [accountId, ...scopeFilter.binds, ...(filters.foundation ? [filters.foundation] : [])];

      const rows = await withOrgCache(
        accountId,
        this.cacheKey(`events-summary:v5:${paramSignature([filters.scope, filters.foundation, filters.range, codeEventIds.join(',')])}`),
        VALKEY_CACHE.ORG_LENS_SNOWFLAKE_TTL_SECONDS,
        async () => (await this.snowflakeService.execute<OrgEventsSummaryRow>(sql, binds, this.queryOptions(['ORG_EVENTS']))).rows,
        isObjectRowArray
      );
      row = rows[0];
    } catch (error) {
      logger.warning(req, 'get_org_lens_events_summary', 'Snowflake query failed', {
        err: error,
        account_id: accountId,
      });
      throw error;
    }

    const pastEvents = row?.PAST_EVENTS ?? 0;
    const upcomingEvents = row?.UPCOMING_EVENTS ?? 0;
    const summary: OrgEventsSummary = { totalEvents: pastEvents + upcomingEvents, pastEvents, upcomingEvents };

    logger.debug(req, 'get_org_lens_events_summary', 'Fetched org events summary', { ...summary });

    return summary;
  }

  /** GET /api/orgs/:accountId/lens/events/foundations — foundations that have events under the picked scope. */
  public async getOrgEventFoundations(
    req: Request,
    accountId: string,
    filters: Pick<OrgEventsFilters, 'scope' | 'codeEventIds'>
  ): Promise<OrgEventFoundationsResponse> {
    try {
      const scopeFilter = activityFilter(filters.scope, orgEventsFootprintColumn(this.source), filters.codeEventIds ?? []);
      const sql = `
        SELECT DISTINCT oe.FOUNDATION_ID, oe.FOUNDATION_NAME
        FROM ${this.table('ORG_EVENTS')} oe
        WHERE oe.${this.keyColumn()} = ?
          AND oe.FOUNDATION_ID IS NOT NULL
          AND oe.FOUNDATION_NAME IS NOT NULL
          ${scopeFilter.sql}
        ORDER BY oe.FOUNDATION_NAME ASC
      `;
      const rows = await withOrgCache(
        accountId,
        this.cacheKey(`events-foundations:v5:${paramSignature([filters.scope, (filters.codeEventIds ?? []).join(',')])}`),
        VALKEY_CACHE.ORG_LENS_SNOWFLAKE_TTL_SECONDS,
        async () =>
          (await this.snowflakeService.execute<EventAttendeeFoundationOptionRow>(sql, [accountId, ...scopeFilter.binds], this.queryOptions(['ORG_EVENTS'])))
            .rows,
        isObjectRowArray
      );
      return { data: distinctFoundationOptions(rows).map((row) => ({ id: row.FOUNDATION_ID, name: row.FOUNDATION_NAME })) };
    } catch (error) {
      logger.warning(req, 'get_org_lens_event_foundations', 'Snowflake query failed', { err: error, account_id: accountId });
      throw error;
    }
  }

  /**
   * GET /api/orgs/:accountId/lens/events/:eventId/attendees — everyone who registered with a company email under the picked option for one event,
   * by name and title (lfx-self-serve#5158). No email is ever returned.
   */
  public async getEventAttendees(
    req: Request,
    accountId: string,
    eventId: string,
    options: { participation: OrgEventsParticipation; searchQuery?: string }
  ): Promise<OrgEventAttendeesDrawerResponse> {
    const { searchQuery } = options;
    logger.debug(req, 'get_event_attendees', 'Fetching event attendees', { account_id: accountId, event_id: eventId });

    try {
      const header = await this.readDrawerHeader(accountId, eventId);
      const servedParticipation = effectiveOrgEventsParticipation(options.participation, header?.IS_PAST_EVENT === true);

      // Everyone the option counts, searched or not: one cache entry per event and option, and the search below narrows only what is shown.
      const sql = `
        SELECT PARTICIPANT_REF, DISPLAY_NAME, ${orgPeopleContactColumn(this.source, 'JOB_TITLE')}
        FROM ${this.table('ORG_EVENT_PARTICIPATION')}
        WHERE ${this.keyColumn()} = ?
          AND EVENT_ID = ?
          AND ${orgEventsAttendeePredicate(servedParticipation, this.source)}
        ORDER BY DISPLAY_NAME ASC NULLS LAST, PARTICIPANT_REF ASC
      `;

      // `v8` (lfx-self-serve#5582): only registrations made with a company email; a `v7` entry holds the Employee match rows.
      const attendeeRows = await withOrgCache(
        accountId,
        this.cacheKey(`event-attendees:v8:${paramSignature([eventId, servedParticipation])}`),
        VALKEY_CACHE.ORG_LENS_NAMED_TTL_SECONDS,
        async () =>
          (await this.snowflakeService.execute<OrgEventAttendeesDrawerRow>(sql, [accountId, eventId], this.queryOptions(['ORG_EVENT_PARTICIPATION']))).rows,
        isObjectRowArray
      );

      // Names only. Matching an address would make this an existence oracle, and the warehouse carries none.
      const needle = searchQuery?.toUpperCase();
      const rows = needle ? attendeeRows.filter((row) => displayText(row.DISPLAY_NAME)?.toUpperCase().includes(needle)) : attendeeRows;

      // Positional ids: stable within one response, which is all the list `track` and the avatar colour seed need.
      const data: OrgEventAttendee[] = rows.map((row, index) => ({
        contactId: String(index),
        name: displayText(row.DISPLAY_NAME) ?? ORG_EVENTS_NEUTRAL_REGISTRANT_LABEL,
        jobTitle: displayText(row.JOB_TITLE),
      }));

      logger.debug(req, 'get_event_attendees', 'Fetched event attendees', { count: data.length, event_id: eventId });

      return {
        eventId,
        eventName: header?.EVENT_NAME ?? '',
        total: data.length,
        data,
      };
    } catch (error) {
      // A failed read is not a count of zero: propagate so the drawer shows its load-error state.
      logger.warning(req, 'get_event_attendees', 'Snowflake query failed', {
        err: error,
        account_id: accountId,
        event_id: eventId,
      });
      throw error;
    }
  }

  /**
   * GET /api/orgs/:accountId/lens/events/:eventId/speakers — the company's speakers (accepted + submitted) for a specific event.
   * A speaker is listed only when the email on their own speaker record is a company address (lfx-self-serve#5582), so the rows
   * come from ORG_EVENT_PARTICIPATION, the same rows the Speakers column and filter count.
   */
  public async getEventSpeakers(req: Request, accountId: string, eventId: string, searchQuery?: string): Promise<OrgEventSpeakersResponse> {
    logger.debug(req, 'get_event_speakers', 'Fetching event speakers', { account_id: accountId, event_id: eventId });

    if (this.source === 'cdp') {
      return this.getCdpEventSpeakers(req, accountId, eventId, searchQuery);
    }

    const sql = `
      SELECT
        TO_VARCHAR(PARTICIPANT_REF)                                    AS SPEAKER_ID,
        DISPLAY_NAME                                                   AS NAME,
        JOB_TITLE,
        CASE WHEN ${orgEventsSpeakerPredicate()} THEN 1 ELSE 0 END     AS IS_ACCEPTED,
        EVENT_NAME
      FROM ANALYTICS.PLATINUM_LFX_ONE.ORG_EVENT_PARTICIPATION
      WHERE ACCOUNT_ID = ?
        AND EVENT_ID = ?
        AND ${orgEventsSubmittedSpeakerPredicate()}
      ORDER BY NAME ASC NULLS LAST, PARTICIPANT_REF ASC
    `;

    let rows: OrgEventSpeakersDrawerRow[];
    try {
      const speakerRows = await withOrgCache(
        accountId,
        `event-speakers:v4:${paramSignature([eventId])}`,
        VALKEY_CACHE.ORG_LENS_NAMED_TTL_SECONDS,
        async () => (await this.snowflakeService.execute<OrgEventSpeakersDrawerRow>(sql, [accountId, eventId])).rows,
        isSpeakerRowArray
      );
      // Names only, searched after the address guard: a search that reached a stored address would be an existence oracle.
      const needle = searchQuery?.toUpperCase();
      rows = needle ? speakerRows.filter((row) => displayText(row.NAME)?.toUpperCase().includes(needle)) : speakerRows;
    } catch (error) {
      logger.warning(req, 'get_event_speakers', 'Snowflake query failed', {
        err: error,
        account_id: accountId,
        event_id: eventId,
      });
      throw error;
    }

    const eventName = rows[0]?.EVENT_NAME ?? '';
    // Positional ids, like the attendees drawer: the warehouse key stays server-side.
    const data: OrgEventSpeaker[] = rows.map((row, index) => ({
      contactId: String(index),
      name: displayText(row.NAME) ?? ORG_EVENTS_NEUTRAL_SPEAKER_LABEL,
      jobTitle: displayText(row.JOB_TITLE),
      status: row.IS_ACCEPTED ? 'ACCEPTED' : 'SUBMITTED',
    }));

    const acceptedCount = data.filter((s) => s.status === 'ACCEPTED').length;
    const submittedCount = data.length;

    logger.debug(req, 'get_event_speakers', 'Fetched event speakers', { accepted: acceptedCount, submitted: submittedCount, event_id: eventId });

    return { eventId, eventName, acceptedCount, submittedCount, data };
  }

  /** The page slug of one of the company's own events, for its register link; null when the event is not the company's (#7832). */
  public async getRegisterSlug(req: Request, accountId: string, eventId: string): Promise<{ slug?: string } | null> {
    const sql = `
      SELECT oe.EVENT_URL
      FROM ${this.table('ORG_EVENTS')} oe
      WHERE oe.${this.keyColumn()} = ?
        AND oe.EVENT_ID = ?
      LIMIT 1
    `;
    logger.debug(req, 'get_register_slug', 'Reading the event page', { account_id: accountId, event_id: eventId });
    const { rows } = await this.snowflakeService.execute<{ EVENT_URL: string | null }>(sql, [accountId, eventId], this.queryOptions(['ORG_EVENTS']));
    if (rows.length === 0) return null;
    const slug = extractEventSlugFromUrl(rows[0].EVENT_URL);
    return slug ? { slug } : {};
  }

  public familyScope(rollUp: OrgLensRollUpScope, company?: string): OrgEventsFamilyScope {
    const organizations = [...rollUp.members].sort((a, b) => a.name.localeCompare(b.name) || a.accountId.localeCompare(b.accountId));
    return {
      rollUpKey: rollUp.rollUpKey,
      members: company ? organizations.filter((member) => member.accountId === company) : organizations,
      organizations,
      coverage: { complete: rollUp.complete, excludedCount: rollUp.excludedCount },
    };
  }

  public async getFamilyOrgEventsSummary(req: Request, scope: OrgEventsFamilyScope, filters: OrgEventsFilters): Promise<OrgEventsSummary> {
    logger.debug(req, 'get_org_lens_events_summary', 'Building family events summary query', { roll_up_key: scope.rollUpKey, members: scope.members.length });

    const accounts = accountIds(scope.members);
    const footprintFilter = filters.scope === 'activity' ? `AND oe.${orgEventsFootprintColumn()} = TRUE` : '';
    const foundationFilter = filters.foundation ? 'AND oe.FOUNDATION_ID = ?' : '';
    const sql = `
      SELECT
        COUNT(CASE WHEN oe.IS_PAST_EVENT = TRUE ${orgEventsRangeWindow('oe.EVENT_DATE', filters.range)} THEN 1 END) AS PAST_EVENTS,
        COUNT(CASE WHEN oe.IS_PAST_EVENT = FALSE THEN 1 END) AS UPCOMING_EVENTS
      FROM ANALYTICS.PLATINUM_LFX_ONE.ORG_EVENTS oe
      WHERE oe.ACCOUNT_ID IN (${placeholders(accounts)})
        ${footprintFilter}
        ${foundationFilter}
    `;
    const binds = [...accounts, ...(filters.foundation ? [filters.foundation] : [])];

    let row: OrgEventsSummaryRow | undefined;
    try {
      const rows = await withOrgCache(
        scope.rollUpKey,
        `events-summary-family:v5:${paramSignature([...accounts, filters.scope, filters.foundation, filters.range])}`,
        VALKEY_CACHE.ORG_LENS_SNOWFLAKE_TTL_SECONDS,
        async () => (await this.snowflakeService.execute<OrgEventsSummaryRow>(sql, binds)).rows,
        isObjectRowArray
      );
      row = rows[0];
    } catch (error) {
      logger.warning(req, 'get_org_lens_events_summary', 'Snowflake query failed', { err: error, roll_up_key: scope.rollUpKey });
      throw error;
    }

    const pastEvents = row?.PAST_EVENTS ?? 0;
    const upcomingEvents = row?.UPCOMING_EVENTS ?? 0;
    return {
      totalEvents: pastEvents + upcomingEvents,
      pastEvents,
      upcomingEvents,
      organizations: scope.organizations.map(rowOrganization),
      rollUp: scope.coverage,
    };
  }

  public async getFamilyOrgEventFoundations(
    req: Request,
    scope: OrgEventsFamilyScope,
    filters: Pick<OrgEventsFilters, 'scope'>
  ): Promise<OrgEventFoundationsResponse> {
    const accounts = accountIds(scope.organizations);
    const footprintFilter = filters.scope === 'activity' ? `AND oe.${orgEventsFootprintColumn()} = TRUE` : '';
    const sql = `
      SELECT DISTINCT oe.FOUNDATION_ID, oe.FOUNDATION_NAME
      FROM ANALYTICS.PLATINUM_LFX_ONE.ORG_EVENTS oe
      WHERE oe.ACCOUNT_ID IN (${placeholders(accounts)})
        AND oe.FOUNDATION_ID IS NOT NULL
        AND oe.FOUNDATION_NAME IS NOT NULL
        ${footprintFilter}
      ORDER BY oe.FOUNDATION_NAME ASC
    `;
    try {
      const rows = await withOrgCache(
        scope.rollUpKey,
        `events-foundations-family:v4:${paramSignature([...accounts, filters.scope])}`,
        VALKEY_CACHE.ORG_LENS_SNOWFLAKE_TTL_SECONDS,
        async () => (await this.snowflakeService.execute<EventAttendeeFoundationOptionRow>(sql, accounts)).rows,
        isObjectRowArray
      );
      return { data: distinctFoundationOptions(rows).map((row) => ({ id: row.FOUNDATION_ID, name: row.FOUNDATION_NAME })) };
    } catch (error) {
      logger.warning(req, 'get_org_lens_event_foundations', 'Snowflake query failed', { err: error, roll_up_key: scope.rollUpKey });
      throw error;
    }
  }

  public async getFamilyOrgEvents(req: Request, scope: OrgEventsFamilyScope, options: GetOrgEventsOptions): Promise<OrgEventsResponse> {
    const { isPast, searchQuery, status, pageSize, offset, sortField, sortOrder, participation, eventScope, foundation, range } = options;
    const sortColumn = VALID_SORT_COLUMNS.has(sortField) ? sortField : 'EVENT_START_DATE';
    logger.debug(req, 'get_org_lens_events', 'Building family events query', { roll_up_key: scope.rollUpKey, members: scope.members.length, is_past: isPast });

    const includeGoal = this.callerIsLFStaff(req);
    const servedParticipation = effectiveOrgEventsParticipation(participation, isPast);
    const accounts = accountIds(scope.members);
    const { sql, binds } = this.buildFamilyListQuery({
      accounts,
      isPast,
      searchQuery,
      status,
      pageSize,
      offset,
      sortColumn,
      sortOrder,
      eventScope,
      foundation,
      range,
      participation: servedParticipation,
    });

    let rows: OrgFamilyEventRow[];
    try {
      rows = await withOrgCache(
        scope.rollUpKey,
        `events-family:v5:${paramSignature([
          ...accounts,
          isPast,
          status ?? null,
          searchQuery ?? null,
          pageSize,
          offset,
          sortColumn,
          sortOrder,
          servedParticipation,
          eventScope,
          foundation,
          isPast ? range : null,
        ])}`,
        VALKEY_CACHE.ORG_LENS_SNOWFLAKE_TTL_SECONDS,
        async () => (await this.snowflakeService.execute<OrgFamilyEventRow>(sql, binds)).rows,
        isFamilyEventRowArray
      );
    } catch (error) {
      logger.warning(req, 'get_org_lens_events', 'Snowflake query failed', { err: error, roll_up_key: scope.rollUpKey });
      throw error;
    }

    const total = rows.length > 0 ? rows[0].TOTAL_RECORDS : 0;
    const canSeeGoal = await includeGoal;
    const nameOf = new Map(scope.members.map((member) => [member.accountId, rowOrganization(member)]));
    const mapped = rows.flatMap((row) => {
      const organization = nameOf.get(row.ACCOUNT_ID);
      return organization ? [{ ...this.mapRowToOrgEvent(row, canSeeGoal), organization }] : [];
    });
    const data = isPast ? mapped : await this.withRegistration(req, mapped);

    logger.debug(req, 'get_org_lens_events', 'Fetched family events', { count: data.length, total });
    return { data, total, pageSize, offset };
  }

  /** A CDP company's accepted speakers on one event, by name; its submitted talks are not measured (`submittedCount: null`). */
  private async getCdpEventSpeakers(req: Request, cdpId: string, eventId: string, searchQuery?: string): Promise<OrgEventSpeakersResponse> {
    const sql = `
      SELECT
        TO_VARCHAR(PARTICIPANT_REF) AS SPEAKER_ID,
        DISPLAY_NAME                AS NAME,
        NULL                        AS JOB_TITLE,
        1                           AS IS_ACCEPTED,
        EVENT_NAME                  AS EVENT_NAME
      FROM ${this.table('ORG_EVENT_PARTICIPATION')}
      WHERE CDP_ID = ?
        AND EVENT_ID = ?
        AND ${orgEventsSpeakerPredicate('cdp')}
      ORDER BY NAME ASC NULLS LAST, PARTICIPANT_REF ASC
    `;

    let rows: OrgEventSpeakersDrawerRow[];
    try {
      rows = await withOrgCache(
        cdpId,
        this.cacheKey(`event-speakers:v3:${paramSignature([eventId])}`),
        VALKEY_CACHE.ORG_LENS_NAMED_TTL_SECONDS,
        async () =>
          (await this.snowflakeService.execute<OrgEventSpeakersDrawerRow>(sql, [cdpId, eventId], this.queryOptions(['ORG_EVENT_PARTICIPATION']))).rows,
        isSpeakerRowArray
      );
    } catch (error) {
      logger.warning(req, 'get_event_speakers', 'Snowflake query failed', { err: error, event_id: eventId });
      throw error;
    }

    // Names only, as the attendees drawer searches; every speaker counts, searched or not.
    const needle = searchQuery?.toUpperCase();
    const shown = needle ? rows.filter((row) => displayText(row.NAME)?.toUpperCase().includes(needle)) : rows;
    const data: OrgEventSpeaker[] = shown.map((row, index) => ({
      contactId: String(index),
      name: displayText(row.NAME) ?? ORG_EVENTS_NEUTRAL_SPEAKER_LABEL,
      jobTitle: null,
      status: 'ACCEPTED',
    }));

    logger.debug(req, 'get_event_speakers', 'Fetched CDP event speakers', { accepted: rows.length, event_id: eventId });

    return { eventId, eventName: rows[0]?.EVENT_NAME ?? '', acceptedCount: shown.length, submittedCount: null, data };
  }

  /** The source's twin of an account table: the account relation itself, or its CDP table. */
  private table(relation: Extract<OrgPeopleRelation, 'ORG_EVENTS' | 'ORG_EVENT_PARTICIPATION'>): string {
    return orgPeopleTable(this.source, relation);
  }

  private keyColumn(): 'ACCOUNT_ID' | 'CDP_ID' {
    return orgPeopleKeyColumn(this.source);
  }

  private queryOptions(relations: readonly OrgPeopleRelation[]): SnowflakeQueryOptions | undefined {
    return orgPeopleQueryOptions(this.source, relations);
  }

  /** A CDP company's entries are kept apart from an account's, as the other CDP reads keep theirs. */
  private cacheKey(subResource: string): string {
    return this.source === 'cdp' ? `cdp-${subResource}` : subResource;
  }

  /**
   * Is the caller LF staff? #4432 removes the event-wide registration goal from EXTERNAL admins'
   * view and payload; LF staff keep it, except while impersonating (see below).
   *
   * Deliberately NOT `RoleGrantsResponse.isStaff`, which an earlier revision of this used.
   * `OrgRoleGrantsService` sets that for membership of any team in `ORG_WIDE_READ_TEAM_IDS` —
   * `lf-staff`, `global-org-auditors` AND `global_org_admin` — and its own comment says it "is never
   * a read gate", only an Org Lens search affordance. Using it here would have handed the internal
   * goal to a global auditor or org admin who is not LF staff: a disclosure bug on the one rule that
   * is entirely about disclosure.
   *
   * `checkLFStaff` asks for `lf-staff#member` alone, caches per request, and already degrades to
   * `false` on a failed access check — fail-closed, which is the right direction here. An external
   * admin seeing a figure Angela Brown ruled out is the failure that matters; a staff member briefly
   * missing a number they can get elsewhere is not.
   */
  private async callerIsLFStaff(req: Request): Promise<boolean> {
    // While impersonating, the answer must be about the TARGET, not the staff member driving the
    // session. `checkLFStaff` alone does not settle that: `authMiddleware` swaps in the target's
    // bearer, but whether the exchanged token still satisfies `lf-staff#member` is the auth service's
    // business, not something this disclosure gate should depend on. The whole point of "view as" is
    // to see the member company's view, and that view has no goal in it — so an impersonated session
    // is never staff here, whoever the target is.
    if (isImpersonating(req)) {
      return false;
    }

    return this.personaDetection.checkLFStaff(req);
  }

  private buildListQuery(params: {
    accountId: string;
    isPast: boolean;
    searchQuery?: string;
    status?: string | null;
    pageSize: number;
    offset: number;
    sortColumn: string;
    sortOrder: 'ASC' | 'DESC';
    eventScope: OrgEventsFilters['scope'];
    foundation: string;
    range: OrgEventsFilters['range'];
    countColumn: string;
    footprintColumn: string;
    registeredColumn: string;
    codeEventIds: string[];
    onlyCodeEvents: boolean;
  }): { sql: string; binds: string[] } {
    const {
      accountId,
      isPast,
      searchQuery,
      status,
      pageSize,
      offset,
      sortColumn,
      sortOrder,
      eventScope,
      foundation,
      range,
      countColumn,
      footprintColumn,
      registeredColumn,
      codeEventIds,
      onlyCodeEvents,
    } = params;

    const speakerColumns = orgEventsSpeakerCountColumns(this.source);
    let statusFilter = '';
    if (status === 'registered') {
      statusFilter = `AND oe.${registeredColumn} > 0`;
    } else if (status === 'speaker-submitted') {
      statusFilter = `AND oe.${speakerColumns.submitted} > 0`;
    } else if (status === 'speaker-accepted') {
      statusFilter = `AND oe.${speakerColumns.accepted} > 0`;
    } else if (status === 'event-sponsor') {
      statusFilter = 'AND oe.IS_ORG_SPONSOR = TRUE';
    }

    // Range applies to the Past tab only; Upcoming events are never windowed.
    const tenseFilter = isPast ? `AND oe.IS_PAST_EVENT = TRUE ${orgEventsRangeWindow('oe.EVENT_DATE', range)}` : 'AND oe.IS_PAST_EVENT = FALSE';
    const scopeFilter = activityFilter(eventScope, footprintColumn, codeEventIds);
    let codeFilter = '';
    if (onlyCodeEvents) {
      codeFilter = codeEventIds.length > 0 ? `AND oe.EVENT_ID IN (${placeholders(codeEventIds)})` : 'AND FALSE';
    }
    const foundationFilter = foundation ? 'AND oe.FOUNDATION_ID = ?' : '';
    const searchFilter = searchQuery ? 'AND oe.EVENT_NAME ILIKE ?' : '';

    // dbt counts the speaker columns over the rows the speakers drawer lists, so a filtered row never shows 0 and the column equals the drawer.
    const sql = `
      SELECT
        oe.EVENT_ID,
        oe.EVENT_NAME,
        oe.FOUNDATION_NAME,
        oe.EVENT_START_DATE,
        oe.EVENT_END_DATE,
        oe.EVENT_LOCATION,
        oe.EVENT_CITY,
        oe.EVENT_COUNTRY,
        oe.EVENT_URL,
        oe.EVENT_REGISTRATION_URL,
        oe.${countColumn} AS ORG_ATTENDEE_COUNT,
        NULLIF(oe.EVENT_REGISTRATIONS_GOAL, 0) AS EVENT_REGISTRATIONS_GOAL,
        oe.${speakerColumns.accepted} AS ORG_SPEAKER_ACCEPTED_COUNT,
        oe.${speakerColumns.submitted} AS ORG_SPEAKER_SUBMITTED_COUNT,
        oe.IS_ORG_SPONSOR,
        COUNT(*) OVER() AS TOTAL_RECORDS
      FROM ${this.table('ORG_EVENTS')} oe
      WHERE oe.${this.keyColumn()} = ?
        ${tenseFilter}
        ${scopeFilter.sql}
        ${foundationFilter}
        ${searchFilter}
        ${statusFilter}
        ${codeFilter}
      ORDER BY oe.${sortColumn} ${sortOrder}, oe.EVENT_ID ASC
      LIMIT ${pageSize} OFFSET ${offset}
    `;

    // Positional binds, in statement order.
    const binds: string[] = [accountId, ...scopeFilter.binds];
    if (foundation) binds.push(foundation);
    if (searchQuery) binds.push(`%${searchQuery}%`);
    if (onlyCodeEvents) binds.push(...codeEventIds);
    return { sql, binds };
  }

  private buildFamilyListQuery(params: {
    accounts: readonly string[];
    isPast: boolean;
    searchQuery?: string;
    status?: string | null;
    pageSize: number;
    offset: number;
    sortColumn: string;
    sortOrder: 'ASC' | 'DESC';
    eventScope: OrgEventsFilters['scope'];
    foundation: string;
    range: OrgEventsFilters['range'];
    participation: OrgEventsParticipation;
  }): { sql: string; binds: string[] } {
    const { accounts, isPast, searchQuery, status, pageSize, offset, sortColumn, sortOrder, eventScope, foundation, range, participation } = params;

    const speakerColumns = orgEventsSpeakerCountColumns();
    let statusFilter = '';
    if (status === 'registered') {
      statusFilter = `AND oe.${orgEventsCountColumn('registered')} > 0`;
    } else if (status === 'speaker-submitted') {
      statusFilter = `AND oe.${speakerColumns.submitted} > 0`;
    } else if (status === 'speaker-accepted') {
      statusFilter = `AND oe.${speakerColumns.accepted} > 0`;
    } else if (status === 'event-sponsor') {
      statusFilter = 'AND oe.IS_ORG_SPONSOR = TRUE';
    }

    const tenseFilter = isPast ? `AND oe.IS_PAST_EVENT = TRUE ${orgEventsRangeWindow('oe.EVENT_DATE', range)}` : 'AND oe.IS_PAST_EVENT = FALSE';
    const scopeFilter = eventScope === 'activity' ? `AND oe.${orgEventsFootprintColumn()} = TRUE` : '';
    const foundationFilter = foundation ? 'AND oe.FOUNDATION_ID = ?' : '';
    const searchFilter = searchQuery ? 'AND oe.EVENT_NAME ILIKE ?' : '';
    const companyOrder = `CASE oe.ACCOUNT_ID ${accounts.map((_, index) => `WHEN ? THEN ${index}`).join(' ')} END`;

    const sql = `
      SELECT
        oe.EVENT_ID,
        oe.ACCOUNT_ID,
        oe.EVENT_NAME,
        oe.FOUNDATION_NAME,
        oe.EVENT_START_DATE,
        oe.EVENT_END_DATE,
        oe.EVENT_LOCATION,
        oe.EVENT_CITY,
        oe.EVENT_COUNTRY,
        oe.EVENT_URL,
        oe.EVENT_REGISTRATION_URL,
        oe.${orgEventsCountColumn(participation)} AS ORG_ATTENDEE_COUNT,
        NULLIF(oe.EVENT_REGISTRATIONS_GOAL, 0) AS EVENT_REGISTRATIONS_GOAL,
        oe.${speakerColumns.accepted} AS ORG_SPEAKER_ACCEPTED_COUNT,
        oe.${speakerColumns.submitted} AS ORG_SPEAKER_SUBMITTED_COUNT,
        oe.IS_ORG_SPONSOR,
        COUNT(*) OVER() AS TOTAL_RECORDS
      FROM ANALYTICS.PLATINUM_LFX_ONE.ORG_EVENTS oe
      WHERE oe.ACCOUNT_ID IN (${placeholders(accounts)})
        ${tenseFilter}
        ${scopeFilter}
        ${foundationFilter}
        ${searchFilter}
        ${statusFilter}
      ORDER BY oe.${sortColumn} ${sortOrder}, oe.EVENT_ID ASC, ${companyOrder} ASC
      LIMIT ${pageSize} OFFSET ${offset}
    `;

    const binds = [...accounts];
    if (foundation) binds.push(foundation);
    if (searchQuery) binds.push(`%${searchQuery}%`);
    binds.push(...accounts);
    return { sql, binds };
  }

  /** The event's name and whether it has ended — one row, cached per event. */
  private async readDrawerHeader(accountId: string, eventId: string): Promise<OrgEventDrawerHeaderRow | undefined> {
    const sql = `
      SELECT oe.EVENT_NAME, oe.IS_PAST_EVENT
      FROM ${this.table('ORG_EVENTS')} oe
      WHERE oe.${this.keyColumn()} = ?
        AND oe.EVENT_ID = ?
      LIMIT 1
    `;
    // `v3` (lfx-self-serve#5158): name and ended flag only, so one entry per event whatever the attribution; `v2` also held counts.
    const rows = await withOrgCache(
      accountId,
      this.cacheKey(`event-header:v3:${paramSignature([eventId])}`),
      VALKEY_CACHE.ORG_LENS_SNOWFLAKE_TTL_SECONDS,
      async () => (await this.snowflakeService.execute<OrgEventDrawerHeaderRow>(sql, [accountId, eventId], this.queryOptions(['ORG_EVENTS']))).rows,
      isObjectRowArray
    );
    return rows[0];
  }

  /** Adds the resolved `registration` to each event; a resolver failure leaves the legacy URL fields as the only signal rather than failing the list. */
  private async withRegistration<T extends OrgEvent>(req: Request, events: T[]): Promise<T[]> {
    try {
      const resolved = await getRegistrationModeResolver().resolveMany(
        req,
        events.map((event) => ({ slug: extractEventSlugFromUrl(event.eventUrl), eventUrl: event.eventUrl, registrationUrl: event.eventRegistrationUrl }))
      );
      return events.map((event, index) => ({ ...event, registration: resolved[index] }));
    } catch (error) {
      logger.warning(req, 'get_org_lens_events', 'Registration mode resolution failed, returning events without it', {
        error: error instanceof Error ? error.message : String(error),
      });
      return events;
    }
  }

  private mapRowToOrgEvent(row: OrgEventRow, includeGoal: boolean): OrgEvent {
    return {
      eventId: row.EVENT_ID,
      eventName: row.EVENT_NAME,
      foundation: row.FOUNDATION_NAME ?? null,
      eventStartDate: formatDateToUTC(row.EVENT_START_DATE),
      eventEndDate: row.EVENT_END_DATE ? formatDateToUTC(row.EVENT_END_DATE) : null,
      eventLocation: cleanEventLocation(row.EVENT_LOCATION),
      eventCity: row.EVENT_CITY ?? null,
      eventCountry: row.EVENT_COUNTRY ?? null,
      // normalizeToUrl prepends https:// to scheme-less DB URLs and drops unsafe ones so the template href stays absolute.
      eventUrl: normalizeToUrl(row.EVENT_URL ?? ''),
      eventRegistrationUrl: normalizeToUrl(row.EVENT_REGISTRATION_URL ?? ''),
      orgAttendeeCount: row.ORG_ATTENDEE_COUNT || 0,
      // Spread, not a null: the key must be ABSENT for an external admin, not present-and-empty.
      ...(includeGoal ? { eventRegistrationsGoal: row.EVENT_REGISTRATIONS_GOAL ?? null } : {}),
      orgSpeakerAcceptedCount: row.ORG_SPEAKER_ACCEPTED_COUNT || 0,
      // Not measured for a CDP company: null, never a 0 or a "No" it did not earn.
      orgSpeakerSubmittedCount: this.source === 'cdp' ? null : row.ORG_SPEAKER_SUBMITTED_COUNT || 0,
      isOrgSponsor: this.source === 'cdp' ? null : !!row.IS_ORG_SPONSOR,
    };
  }
}

/** The "Show" filter: the company's own activity, which an event it holds a code for counts as (#7832). */
function activityFilter(scope: OrgEventsFilters['scope'], footprintColumn: string, codeEventIds: string[]): { sql: string; binds: string[] } {
  if (scope !== 'activity') return { sql: '', binds: [] };
  if (codeEventIds.length === 0) return { sql: `AND oe.${footprintColumn} = TRUE`, binds: [] };
  return { sql: `AND (oe.${footprintColumn} = TRUE OR oe.EVENT_ID IN (${placeholders(codeEventIds)}))`, binds: codeEventIds };
}

/** Deterministic, key-safe sub-resource suffix for the result-changing query params (base64url → only `[A-Za-z0-9_-]`). */
function paramSignature(parts: readonly (string | number | boolean | null)[]): string {
  return Buffer.from(JSON.stringify(parts), 'utf8').toString('base64url');
}

/** Event-list rows reach the client through `mapRowToOrgEvent`, which reads `EVENT_ID` with no fallback — validate the contract key so a poisoned `[{}]` entry degrades to a miss. */
function isEventRowArray(value: unknown): boolean {
  return Array.isArray(value) && value.every((el) => isObjectRow(el) && typeof el['EVENT_ID'] === 'string');
}

/** Speaker rows are read by `SPEAKER_ID` order and `NAME` with no fallback — validate the contract key to the same depth as the people/access guards. */
function isSpeakerRowArray(value: unknown): boolean {
  return Array.isArray(value) && value.every((el) => isObjectRow(el) && typeof el['SPEAKER_ID'] === 'string');
}

function isFamilyEventRowArray(value: unknown): boolean {
  return Array.isArray(value) && value.every((el) => isObjectRow(el) && typeof el['EVENT_ID'] === 'string' && typeof el['ACCOUNT_ID'] === 'string');
}

function accountIds(organizations: readonly OrgRollUpSetOrg[]): string[] {
  return organizations.map((organization) => organization.accountId);
}

function placeholders(binds: readonly string[]): string {
  return binds.map(() => '?').join(', ');
}

function rowOrganization(organization: OrgRollUpSetOrg): OrgLensRowOrganization {
  return { accountId: organization.accountId, name: organization.name };
}
