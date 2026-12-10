// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import {
  FORMATION_COMPANIES_FETCH_CONCURRENCY,
  FORMATION_COMPANIES_MAX_MEETING_PAGES,
  FORMATION_COMPANIES_MEETING_WINDOW,
  FORMATION_COMPANIES_UNCONFIRMED_LIST_STATUSES,
  FORMATION_TEAM_REQUIRED_CODE,
} from '@lfx-one/shared/constants';
import type {
  FormationCompaniesResponse,
  FormationCompanyAccumulator,
  FormationCompanyRow,
  GroupsIOMailingList,
  PastMeeting,
  QueryServiceResponse,
} from '@lfx-one/shared/interfaces';
import { countFormationCompanies, isPlaceholderAccountId, normalizeCompanyName } from '@lfx-one/shared/utils';
import { Request } from 'express';

import { AuthorizationError } from '../errors';
import { checkFormationTeamMembership } from '../helpers/formation-team.helper';
import { fetchAllQueryResources } from '../helpers/query-service.helper';
import { AccessCheckService } from './access-check.service';
import { CommitteeService } from './committee.service';
import { logger } from './logger.service';
import { MailingListService } from './mailing-list.service';
import { MeetingService } from './meeting.service';
import { MicroserviceProxyService } from './microservice-proxy.service';
import { OrganizationService } from './organization.service';

/**
 * Companies on a formation project (#5477), found automatically in the project's committees, its last past meetings
 * and its mailing lists. Names and counts only: no person, email or contact is returned or logged.
 *
 * Joining rule: a company is keyed by its Salesforce account id when a source carries one, otherwise by its name after
 * trim / whitespace-collapse / case-fold. A name-only item joins a row only on that exact normalized name; nothing
 * fuzzier is attempted, so differently spelled names stay separate rows.
 */
export class FormationCompaniesService {
  private readonly accessCheckService = new AccessCheckService();
  private readonly committeeService = new CommitteeService();
  private readonly mailingListService = new MailingListService();
  private readonly meetingService = new MeetingService();
  private readonly microserviceProxy = new MicroserviceProxyService();
  private readonly organizationService = new OrganizationService();

  /** `GET /api/formations/:projectUid/companies`. The formation-team check runs before any upstream read and fails closed. */
  public async getCompanies(req: Request, projectUid: string): Promise<FormationCompaniesResponse> {
    const operation = 'get_formation_companies';

    if (!(await checkFormationTeamMembership(this.accessCheckService, req))) {
      throw new AuthorizationError('Only the formation team can see the companies on a formation project.', {
        operation,
        service: 'formation_companies',
        code: FORMATION_TEAM_REQUIRED_CODE,
      });
    }

    const rows = new Map<string, FormationCompanyAccumulator>();
    const nameIndex = new Map<string, string>();
    const ambiguousNames = new Set<string>();

    const [committeeOrgs, listOrgs, meetingResult] = await Promise.all([
      this.collectCommitteeOrgs(req, projectUid),
      this.collectMailingListOrgs(req, projectUid),
      this.collectMeetingOrgs(req, projectUid),
    ]);

    // Account-backed committee records first, so every account is known before any name-only record is attached by name.
    const committeeInOrder = [...committeeOrgs.filter((org) => org.accountId), ...committeeOrgs.filter((org) => !org.accountId)];
    for (const org of committeeInOrder) {
      this.upsert(rows, nameIndex, ambiguousNames, org.name, org.accountId).sources.add('committee');
    }
    for (const org of listOrgs) {
      const row = this.upsert(rows, nameIndex, ambiguousNames, org.name, null);
      row.sources.add('mailing_list');
      row.subscribers += 1;
    }
    for (const org of meetingResult.attendees) {
      const row = this.upsert(rows, nameIndex, ambiguousNames, org.name, null);
      row.sources.add('meetings');
      row.meetingIds.add(org.meetingId);
      if (org.isMember) {
        row.memberFromSource = true;
      }
    }

    const membership = await this.resolveMembership(
      req,
      Array.from(rows.values())
        .map((row) => row.accountId)
        .filter((id): id is string => !!id)
    );

    const result: FormationCompanyRow[] = Array.from(rows.entries())
      .map(([key, row]) => {
        const account = row.accountId ? membership.get(row.accountId) : undefined;
        const isMember = row.memberFromSource || account?.isMember === true;
        return {
          key,
          name: row.name,
          found_in: (['committee', 'meetings', 'mailing_list'] as const).filter((source) => row.sources.has(source)),
          mailing_list_subscribers: row.subscribers,
          meetings_attended: row.meetingIds.size,
          lf_membership: isMember ? ('member' as const) : ('unknown' as const),
          membership_level: isMember ? (account?.level ?? null) : null,
        };
      })
      .sort((a, b) => a.name.localeCompare(b.name));

    logger.debug(req, operation, 'Built formation companies', { company_count: result.length, meetings_window: meetingResult.windowSize });
    return { rows: result, counts: countFormationCompanies(result), meetings_window: meetingResult.windowSize };
  }

  private upsert(
    rows: Map<string, FormationCompanyAccumulator>,
    nameIndex: Map<string, string>,
    ambiguousNames: Set<string>,
    rawName: string,
    accountId: string | null
  ): FormationCompanyAccumulator {
    const name = rawName.trim();
    const normalized = normalizeCompanyName(name);
    const accountKey = accountId ? `account:${accountId}` : null;

    // The same account id always lands on the same row, whatever order the sources arrive in.
    if (accountKey && rows.has(accountKey)) {
      this.indexName(nameIndex, normalized, accountKey);
      return rows.get(accountKey) as FormationCompanyAccumulator;
    }

    // A name shared by two different accounts cannot say which company a name-only record means: it gets its own row.
    const nameKey = ambiguousNames.has(normalized) ? undefined : nameIndex.get(normalized);
    const named = nameKey ? rows.get(nameKey) : undefined;

    if (named && (!accountId || !named.accountId)) {
      // An account-keyed item meeting a name-only row of the same normalized name adopts that row and re-keys it to the account,
      // so a company never splits in two because its name-only record was read first.
      if (accountKey && nameKey && !named.accountId) {
        named.accountId = accountId;
        rows.delete(nameKey);
        rows.set(accountKey, named);
        for (const [indexedName, indexedKey] of nameIndex) {
          if (indexedKey === nameKey) nameIndex.set(indexedName, accountKey);
        }
      }
      return named;
    }

    if (named && accountId && named.accountId && named.accountId !== accountId) {
      ambiguousNames.add(normalized);
    }

    const key = accountKey ?? `name:${normalized}`;
    const existing = rows.get(key);
    if (existing) {
      return existing;
    }
    const row: FormationCompanyAccumulator = { name, accountId, sources: new Set(), subscribers: 0, meetingIds: new Set(), memberFromSource: false };
    rows.set(key, row);
    this.indexName(nameIndex, normalized, key);
    return row;
  }

  private indexName(nameIndex: Map<string, string>, normalized: string, key: string): void {
    if (!nameIndex.has(normalized)) nameIndex.set(normalized, key);
  }

  /** Organizations of every committee member on the project, one entry per member with an organization. */
  private async collectCommitteeOrgs(req: Request, projectUid: string): Promise<{ name: string; accountId: string | null }[]> {
    const committees = await this.committeeService.getCommittees(
      req,
      { tags: `project_uid:${projectUid}` },
      { skipMailingListEnrichment: true, requireComplete: true }
    );
    const perCommittee = await this.mapWithConcurrency(committees, async (committee) =>
      this.committeeService.getCommitteeMembers(req, committee.uid, { require_complete: 'true' })
    );
    return perCommittee
      .flat()
      .filter((member) => !!member.organization?.name?.trim())
      .map((member) => ({
        name: member.organization!.name,
        accountId: member.organization!.id && !isPlaceholderAccountId(member.organization!.id) ? member.organization!.id : null,
      }));
  }

  /** Organization names of every subscriber on the project's mailing lists, one entry per subscriber with an organization. */
  private async collectMailingListOrgs(req: Request, projectUid: string): Promise<{ name: string }[]> {
    const lists = await fetchAllQueryResources<GroupsIOMailingList>(
      req,
      (pageToken) =>
        this.microserviceProxy.proxyRequest<QueryServiceResponse<GroupsIOMailingList>>(req, 'LFX_V2_SERVICE', '/query/resources', 'GET', {
          type: 'groupsio_mailing_list',
          tags: `project_uid:${projectUid}`,
          ...(pageToken && { page_token: pageToken }),
        }),
      { failOnPartial: true }
    );
    const perList = await this.mapWithConcurrency(lists, async (list) => this.mailingListService.getMembers(req, list.uid));
    // One entry per person per company: someone on several of the project's lists counts once. The email is used to tell people apart
    // here and goes no further; a subscriber with no email cannot be told apart, so each counts.
    const seen = new Set<string>();
    const subscribers: { name: string }[] = [];
    for (const member of perList.flat()) {
      const orgName = member.organization?.trim();
      if (!orgName || FORMATION_COMPANIES_UNCONFIRMED_LIST_STATUSES.includes((member.status ?? '').trim().toLowerCase())) continue;
      const email = member.email?.trim().toLowerCase();
      const personKey = email ? `${normalizeCompanyName(orgName)}|${email}` : null;
      if (personKey) {
        if (seen.has(personKey)) continue;
        seen.add(personKey);
      }
      subscribers.push({ name: orgName });
    }
    return subscribers;
  }

  /**
   * Every past meeting of the project. The window is "the latest six", chosen by sorting what was read, so a partial read could pick
   * the wrong six: a page-cap stop or a repeated token fails the request instead of returning a prefix.
   */
  private async fetchAllPastMeetings(req: Request, query: Record<string, string>): Promise<PastMeeting[]> {
    const meetings: PastMeeting[] = [];
    const seenTokens = new Set<string>();
    let pageToken: string | undefined;
    for (let page = 0; page < FORMATION_COMPANIES_MAX_MEETING_PAGES; page++) {
      const result = await this.meetingService.getMeetings(req, pageToken ? { ...query, page_token: pageToken } : query, 'v1_past_meeting', false);
      meetings.push(...(result.data as unknown as PastMeeting[]));
      pageToken = result.page_token;
      if (!pageToken) {
        return meetings;
      }
      if (seenTokens.has(pageToken)) {
        throw new Error('Past meetings pagination repeated a page token');
      }
      seenTokens.add(pageToken);
    }
    throw new Error('Past meetings exceeded the page limit');
  }

  /** Indexed past meetings carry `start_time`, not `scheduled_start_time`; a record with neither sorts last. */
  private startMillis(meeting: PastMeeting): number {
    const parsed = Date.parse(meeting.scheduled_start_time || meeting.start_time || '');
    return Number.isNaN(parsed) ? 0 : parsed;
  }

  /** Organizations of attendees at the project's most recent past meetings; each entry carries the meeting it came from. */
  private async collectMeetingOrgs(
    req: Request,
    projectUid: string
  ): Promise<{ windowSize: number; attendees: { name: string; meetingId: string; isMember: boolean }[] }> {
    const query = { tags: `project_uid:${projectUid}` };
    const meetings = await this.fetchAllPastMeetings(req, query);

    const recent = [...meetings].sort((a, b) => this.startMillis(b) - this.startMillis(a)).slice(0, FORMATION_COMPANIES_MEETING_WINDOW);

    const perMeeting = await this.mapWithConcurrency(recent, async (meeting) => {
      const meetingId = meeting.meeting_and_occurrence_id ?? meeting.id;
      const participants = await this.meetingService.getPastMeetingParticipants(req, meetingId, true);
      return participants
        .filter((participant) => participant.is_attended && !!participant.org_name?.trim())
        .map((participant) => ({ name: participant.org_name as string, meetingId, isMember: participant.org_is_member === true }));
    });

    return { windowSize: recent.length, attendees: perMeeting.flat() };
  }

  /**
   * LF membership per account id, through the account-keyed Org Lens read. A failed read leaves every account unknown
   * rather than failing the list; a missing account is never read as "not a member".
   */
  private async resolveMembership(req: Request, accountIds: string[]): Promise<Map<string, { isMember: boolean; level: string | null }>> {
    const result = new Map<string, { isMember: boolean; level: string | null }>();
    if (accountIds.length === 0) {
      return result;
    }
    try {
      const contexts = await this.organizationService.getOrgLensAccountContext(Array.from(new Set(accountIds)));
      for (const context of contexts) {
        result.set(context.accountId, { isMember: context.isMember === true, level: context.membershipTierDisplayName ?? null });
      }
    } catch (error) {
      logger.warning(req, 'get_formation_companies', 'Membership lookup failed; membership left unknown', {
        err: error,
        account_count: accountIds.length,
      });
    }
    return result;
  }

  /** Cursor-driven worker pool, so a project with many committees, lists or meetings cannot fan out unbounded upstream reads. */
  private async mapWithConcurrency<T, R>(items: readonly T[], fn: (item: T) => Promise<R>): Promise<R[]> {
    const results: R[] = new Array(items.length);
    let cursor = 0;
    const worker = async (): Promise<void> => {
      while (cursor < items.length) {
        const index = cursor++;
        results[index] = await fn(items[index]);
      }
    };
    await Promise.all(Array.from({ length: Math.min(FORMATION_COMPANIES_FETCH_CONCURRENCY, items.length) }, () => worker()));
    return results;
  }
}

export const formationCompaniesService = new FormationCompaniesService();
