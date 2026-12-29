// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import {
  CDP_LOOKUP_TIMEOUT_MS,
  FORMATION_COMPANIES_DOMAIN_LOOKUP_BUDGET_MS,
  FORMATION_COMPANIES_DOMAIN_LOOKUP_CONCURRENCY,
  FORMATION_COMPANIES_ENROLLMENT_READ_BUDGET_MS,
  FORMATION_COMPANIES_FETCH_CONCURRENCY,
  FORMATION_COMPANIES_MAX_MEETING_PAGES,
  FORMATION_COMPANIES_MEETING_WINDOW,
  FORMATION_COMPANIES_PROFILE_LOOKUP_BUDGET_MS,
  FORMATION_COMPANIES_RELAY_EMAIL_DOMAINS,
  FORMATION_COMPANIES_SIGNED_STATUSES,
  FORMATION_COMPANIES_UNCONFIRMED_LIST_STATUSES,
  FORMATION_COMPANY_SOURCES,
  FORMATION_LF_ACCOUNT_ID,
  FORMATION_TEAM_REQUIRED_CODE,
  LF_STAFF_EMAIL_DOMAIN,
  QUERY_SERVICE_FILTERS_OR_BATCH_SIZE,
  QUERY_SERVICE_MAX_PAGE_SIZE,
} from '@lfx-one/shared/constants';
import type {
  B2bOrgIndexedDoc,
  CdpOrganization,
  FormationAccountRead,
  FormationCompaniesResponse,
  FormationCompaniesTimings,
  FormationCompanyAccumulator,
  FormationCompanyMembership,
  FormationCompanyPerson,
  FormationCompanyRow,
  FormationDomainCompany,
  FormationDomainLookupResult,
  FormationFundingRead,
  FormationInferredCompany,
  FormationMembershipRead,
  FormationOrgRead,
  FormationProfileEmployerEntry,
  FormationProfileLookupResult,
  GroupsIOMailingList,
  OrgLensAccountContextResponse,
  PastMeeting,
  Project,
  ProjectMembershipDoc,
  ProjectSettings,
  QueryServiceResponse,
} from '@lfx-one/shared/interfaces';
import {
  chunkArray,
  countFormationCompanies,
  currentProfileEmployer,
  emailDomain,
  formationProjectFunding,
  isLfAccountId,
  isPersonalEmailDomain,
  isPlaceholderAccountId,
  isPlaceholderCompany,
  isSfidShaped,
  normalizeAccountSfid,
  normalizeCompanyName,
  normalizeDomain,
  registrableDomain,
} from '@lfx-one/shared/utils';
import { Request } from 'express';

import { AuthorizationError } from '../errors';
import { checkFormationTeamMembership } from '../helpers/formation-team.helper';
import { isForwardingAliasDomain } from '../helpers/forwarding-alias.helper';
import { withLookupDeadline } from '../helpers/lookup-deadline.helper';
import { fetchAllQueryResources } from '../helpers/query-service.helper';
import { AccessCheckService } from './access-check.service';
import { CdpService } from './cdp.service';
import { CommitteeService } from './committee.service';
import { logger } from './logger.service';
import { MailingListService } from './mailing-list.service';
import { MeetingService } from './meeting.service';
import { MicroserviceProxyService } from './microservice-proxy.service';
import { OrganizationService } from './organization.service';
import { PublicProfileService } from './public-profile.service';
import { withCdpProfileEmployerCache } from './valkey.service';

/**
 * Companies on a formation project (#5477), found automatically in the project's committees, its last past meetings
 * and its mailing lists. Names and counts only: no person, email or contact is returned or logged.
 *
 * A person with no company on any record is counted under their LFX profile's current employer (committee members with an
 * account, #7800), else under the company their email domain belongs to (#7794). For display only: nothing is written back. A
 * "no account" placeholder counts as no company (#7810).
 *
 * The Linux Foundation is left off (#7810): its account and its staff's addresses are kept out of the rows and counts. A record
 * that only names it is recognised by the account's own name, so it can still show when that read fails.
 *
 * A lookup skipped or cut by a budget or timeout marks the response partial, with how many people it left unmatched (#7820).
 *
 * Enrollment and LF membership (#7867) are read from query-service with the caller's token: the project's own memberships and
 * funding, and each company's account document. A failed or missing read leaves a value unknown; it never says "Not a member".
 *
 * Joining rule: a company is keyed by its Salesforce account id, taken from a source record or from the account behind an
 * inferred company, otherwise by its name as `normalizeCompanyName` folds it. A name-only item joins a row only on that
 * exact normalized name; nothing fuzzier is attempted, so differently spelled names stay separate rows.
 */
export class FormationCompaniesService {
  private readonly accessCheckService = new AccessCheckService();
  private readonly cdpService = new CdpService();
  private readonly publicProfileService = new PublicProfileService();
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

    const startedAt = Date.now();
    const timings: FormationCompaniesTimings = {
      markers_ms: 0,
      committee_ms: 0,
      mailing_list_ms: 0,
      meetings_ms: 0,
      profile_ms: 0,
      profile_account_ms: 0,
      domain_ms: 0,
      membership_ms: 0,
      enrollment_ms: 0,
    };

    // The meeting read does not use the markers, so it starts now rather than after the settings read. The no-op catch only marks an early
    // rejection as handled while the settings read is pending; the Promise.all below still receives and throws it.
    const meetingPromise = this.timed(timings, 'meetings_ms', this.collectMeetingPeople(req, projectUid));
    meetingPromise.catch(() => undefined);
    // Neither read depends on the sources, and neither ever rejects.
    const membershipsPromise = this.readSignedMemberships(req, projectUid);
    const fundingPromise = this.readProjectFunding(req, projectUid);
    const markers = await this.timed(timings, 'markers_ms', this.fetchFormationMarkers(req, projectUid));
    const [committeePeople, listPeople, meetingResult] = await Promise.all([
      this.timed(timings, 'committee_ms', this.collectCommitteePeople(req, projectUid, markers.committeeUid)),
      this.timed(timings, 'mailing_list_ms', this.collectMailingListPeople(req, projectUid, markers.mailingListUid)),
      meetingPromise,
    ]);
    const found = [...committeePeople, ...listPeople, ...meetingResult.attendees];
    // Before assignment, so LF people are never looked up: LF staff addresses, and anyone on an LF record that names no company.
    const lfEmails = new Set(found.filter((person) => person.accountId === FORMATION_LF_ACCOUNT_ID && person.email).map((person) => person.email));
    const { people, unmatched } = await this.assignCompanies(
      req,
      found.filter(
        (person) => !this.isLfStaffAddress(person.email) && (!!person.name || (person.accountId !== FORMATION_LF_ACCOUNT_ID && !lfEmails.has(person.email)))
      ),
      timings
    );

    const keyOf = this.buildKeyResolver(people);
    const rows = new Map<string, FormationCompanyAccumulator>();
    const rowFor = (person: FormationCompanyPerson, accountId: string | null): FormationCompanyAccumulator => {
      const { name } = person;
      const key = keyOf.keyFor(name, accountId);
      let row = rows.get(key);
      if (!row) {
        row = {
          name: name.trim(),
          accountId: key.startsWith('account:') ? key.slice('account:'.length) : null,
          // People are read recorded first and domain-only last, so the one that creates the row also names it.
          domainOnly: !!person.domainOnly,
          sources: new Set(),
          subscribers: 0,
          meetingIds: new Set(),
          recorded: false,
          inferredFrom: new Set(),
        };
        rows.set(key, row);
      }
      return row;
    };

    // One entry per person per company on the mailing lists: someone on several of the project's lists counts once. The email is used
    // to tell people apart here and goes no further; a subscriber with no email cannot be told apart, so each counts.
    const subscribers = new Map<FormationCompanyAccumulator, Set<string>>();
    // Recorded before inferred, and account-backed records first, so a row is named by its own record rather than by a mention.
    const rank = (person: FormationCompanyPerson): number => {
      if (person.inferred === 'email_domain') return person.domainOnly ? 4 : 3;
      if (person.inferred === 'profile') return 2;
      return person.accountId ? 0 : 1;
    };
    for (const person of [...people].sort((a, b) => rank(a) - rank(b))) {
      // When records already key this name to other accounts, an inferred company joins them by name rather than adding its own.
      const recordedAccounts = person.inferred ? keyOf.recordedAccounts(person.name) : undefined;
      const row = rowFor(person, recordedAccounts && !recordedAccounts.has(person.accountId ?? '') ? null : person.accountId);
      row.sources.add(person.source);
      if (person.inferred) {
        row.inferredFrom.add(person.inferred);
      } else {
        row.recorded = true;
      }
      if (person.source === 'mailing_list') {
        // Per row, not per spelled name: one company recorded under two names is still one company.
        const seen = subscribers.get(row) ?? new Set<string>();
        if (!person.email || !seen.has(person.email)) {
          row.subscribers += 1;
        }
        subscribers.set(row, seen.add(person.email));
      }
      if (person.meetingId) {
        row.meetingIds.add(person.meetingId);
      }
    }
    for (const row of rows.values()) {
      if (!row.recorded) row.inferredFrom.forEach((inference) => row.sources.add(inference));
    }

    rows.delete(`account:${FORMATION_LF_ACCOUNT_ID}`);
    const accountIds = Array.from(rows.values())
      .map((row) => row.accountId)
      .filter((id): id is string => !!id);
    // A name-only mention of LF has no account id, so the LF account's own name is read to recognise it: its own read, so a
    // failure there cannot blank the other companies' membership.
    const hasNameOnlyRow = Array.from(rows.values()).some((row) => !row.accountId);
    // Started here rather than after the warehouse read below, which they do not need. None of the three ever rejects.
    const enrollmentPromise = this.timed(timings, 'enrollment_ms', Promise.all([membershipsPromise, this.readOrgMembers(req, accountIds), fundingPromise]));
    const [membership, lfAccount] = await this.timed(
      timings,
      'membership_ms',
      Promise.all([this.resolveMembership(req, accountIds), this.resolveMembership(req, hasNameOnlyRow ? [FORMATION_LF_ACCOUNT_ID] : [])])
    );
    const lfName = lfAccount.get(FORMATION_LF_ACCOUNT_ID)?.name;
    if (lfName) {
      rows.delete(`name:${normalizeCompanyName(lfName)}`);
    }

    const [memberships, orgs, funding] = await enrollmentPromise;

    const result: FormationCompanyRow[] = Array.from(rows.entries())
      .map(([key, row]) => {
        // Only the account's own document says member or not (#7867 D1).
        const isMember = row.accountId ? orgs.isMember.get(row.accountId) : undefined;
        return {
          key,
          name: row.name,
          domain_only: row.domainOnly,
          found_in: FORMATION_COMPANY_SOURCES.filter((source) => row.sources.has(source)),
          mailing_list_subscribers: row.subscribers,
          meetings_attended: row.meetingIds.size,
          lf_membership: {
            status: this.toMembershipStatus(isMember),
            level: isMember && row.accountId ? (membership.get(row.accountId)?.level ?? null) : null,
          },
          enrollment: this.toEnrollment(row.accountId, memberships, funding),
        };
      })
      .sort((a, b) => a.name.localeCompare(b.name));

    // Info, so the phase durations are in production logs. Durations and counts only.
    logger.info(req, operation, 'Built formation companies', {
      ...timings,
      total_ms: Date.now() - startedAt,
      company_count: result.length,
      unmatched_members: unmatched,
    });
    return {
      rows: result,
      counts: countFormationCompanies(result, { membershipsComplete: memberships.complete, orgsComplete: orgs.complete }),
      meetings_window: meetingResult.windowSize,
      partial: unmatched > 0 || memberships.cut || orgs.cut || funding.cut,
      unmatched_members: unmatched,
    };
  }

  private timed<T>(timings: FormationCompaniesTimings, phase: keyof FormationCompaniesTimings, work: Promise<T>): Promise<T> {
    const startedAt = Date.now();
    return work.finally(() => {
      timings[phase] = Date.now() - startedAt;
    });
  }

  /** Whether a failed lookup ran out of time rather than being refused: an aborted or expired request, or a timeout's code or message. */
  private isLookupTimeout(error: unknown): boolean {
    const { name, code, message } = (error ?? {}) as { name?: unknown; code?: unknown; message?: unknown };
    // The warehouse service wraps its timeout under its general query code. Identical queries share one execution, so an account
    // read can receive another read's timeout before its own deadline.
    if (code === 'SNOWFLAKE_QUERY_ERROR') return typeof message === 'string' && message.includes('Snowflake query timed out');
    // A warehouse or DOM error can carry a numeric code, and this runs inside a catch.
    return name === 'TimeoutError' || name === 'AbortError' || (typeof code === 'string' && code.endsWith('_TIMEOUT'));
  }

  /**
   * Maps a record to its row key, independent of the order the sources were read in. An account id keys its own row. A name-only
   * record joins the account row whose records use the same normalized name, but only when exactly one account does: a name used by
   * two different accounts cannot say which company a name-only mention means, so it keeps its own row. Every name an account's
   * records use counts as that account's name, so a shared alias is seen as ambiguous too. An account found for an inferred company
   * claims a name only when no record's account already does. It never moves a record that has its own account, but a name-only
   * record joins it on the same name.
   */
  private buildKeyResolver(people: FormationCompanyPerson[]): {
    keyFor: (name: string, accountId: string | null) => string;
    recordedAccounts: (name: string) => ReadonlySet<string> | undefined;
  } {
    const collect = (inferred: boolean): Map<string, Set<string>> => {
      const accountsByName = new Map<string, Set<string>>();
      for (const person of people) {
        if (!person.accountId || !!person.inferred !== inferred) continue;
        const normalized = normalizeCompanyName(person.name);
        const accounts = accountsByName.get(normalized) ?? new Set<string>();
        accounts.add(person.accountId);
        accountsByName.set(normalized, accounts);
      }
      return accountsByName;
    };
    const recorded = collect(false);
    const accountsByName = new Map([...collect(true), ...recorded]);
    return {
      keyFor: (name, accountId) => {
        if (accountId) return `account:${accountId}`;
        const normalized = normalizeCompanyName(name);
        const accounts = accountsByName.get(normalized);
        return accounts?.size === 1 ? `account:${Array.from(accounts)[0]}` : `name:${normalized}`;
      },
      recordedAccounts: (name) => recorded.get(normalizeCompanyName(name)),
    };
  }

  /**
   * Gives every person a company, or drops them. A record's own company always wins. A person with none on one record but one on
   * another (same email) counts under that one, or not at all when their records disagree. Everyone else counts under their
   * profile's current employer, then under their email domain; free-mail, relay and unusable addresses stay uncounted.
   * `unmatched` counts the people a skipped or timed-out lookup left without their final company.
   */
  private async assignCompanies(
    req: Request,
    people: FormationCompanyPerson[],
    timings: FormationCompaniesTimings
  ): Promise<{ people: FormationCompanyPerson[]; unmatched: number }> {
    const recordedByEmail = new Map<string, FormationCompanyPerson[]>();
    for (const person of people) {
      if (!person.name || !person.email) continue;
      const records = recordedByEmail.get(person.email);
      if (records) {
        records.push(person);
      } else {
        recordedByEmail.set(person.email, [person]);
      }
    }

    const assigned: FormationCompanyPerson[] = [];
    const unnamed: FormationCompanyPerson[] = [];
    for (const person of people) {
      if (person.name) {
        assigned.push(person);
        continue;
      }
      const records = recordedByEmail.get(person.email);
      if (records) {
        const company = this.toOneCompany(records);
        if (company) assigned.push({ ...person, name: company.name, accountId: company.accountId });
        continue;
      }
      unnamed.push(person);
    }

    // Only committee records name the account to read; the same email on a list or a meeting is the same person.
    const usernameByEmail = new Map<string, string>();
    for (const person of unnamed) {
      if (person.email && person.username && !usernameByEmail.has(person.email)) usernameByEmail.set(person.email, person.username);
    }
    const usernameOf = (person: FormationCompanyPerson): string | undefined => usernameByEmail.get(person.email) ?? person.username;
    const usernames = Array.from(new Set(unnamed.map(usernameOf).filter((username): username is string => !!username)));

    // Both phases run at once (#7820), so domains are looked up before it is known whose profile will name an employer. The
    // domains of people with no account go first, so the others cannot spend the budget they depend on.
    const domainsOf = (group: FormationCompanyPerson[]): string[] =>
      group.map((person) => this.toCompanyDomain(person.email)).filter((domain): domain is string => !!domain);
    const domains = Array.from(
      new Set([...domainsOf(unnamed.filter((person) => !usernameOf(person))), ...domainsOf(unnamed.filter((person) => !!usernameOf(person)))])
    );
    const profileLookup = this.timed(timings, 'profile_ms', this.lookupProfileEmployers(req, usernames, timings));
    // The domains of the people no profile names an employer for, known once the profiles are read.
    const needed = profileLookup.then(
      ({ employers }) =>
        new Set(
          domainsOf(
            unnamed.filter((person) => {
              const username = usernameOf(person);
              return !username || !employers.has(username);
            })
          )
        )
    );
    const [profiles, lookups] = await Promise.all([profileLookup, this.timed(timings, 'domain_ms', this.lookupDomains(req, domains, needed))]);

    const unmatched = new Set<string>();
    const byDomain = new Map<string, FormationCompanyPerson[]>();
    for (const person of unnamed) {
      const username = usernameOf(person);
      const employer = username ? profiles.employers.get(username) : undefined;
      const domain = employer ? null : this.toCompanyDomain(person.email);
      // Told apart by email or username, so one person on several sources counts once. Neither leaves this method.
      if ((username && profiles.cut.has(username)) || (domain && lookups.cut.has(domain))) {
        unmatched.add(username ? `username:${username}` : person.email);
      }
      if (employer) {
        // Dropped before the row keys, as a domain match to LF is: LF people are not counted (#7810).
        if (employer.accountId !== FORMATION_LF_ACCOUNT_ID) assigned.push({ ...person, ...employer, inferred: 'profile' });
        continue;
      }
      if (!domain) continue;
      const waiting = byDomain.get(domain);
      if (waiting) {
        waiting.push(person);
      } else {
        byDomain.set(domain, [person]);
      }
    }

    // In the order the people were read, not the order the lookups finished, so a row is always named the same way.
    for (const [domain, waiting] of byDomain) {
      const company = lookups.companies.get(domain);
      if (company) assigned.push(...waiting.map((person) => ({ ...person, ...company, inferred: 'email_domain' as const })));
    }
    return { people: assigned, unmatched: unmatched.size };
  }

  /**
   * The current employer on each person's LFX profile (#7800). Reads never create a CDP member, stop starting once the request's
   * budget is spent, and a failed one leaves that person to the email domain. Answers are cached, so a reload gets further.
   * No username or email address is logged.
   */
  private async lookupProfileEmployers(req: Request, usernames: string[], timings: FormationCompaniesTimings): Promise<FormationProfileLookupResult> {
    const cut = new Set<string>();
    const employers = new Map<string, NonNullable<FormationProfileEmployerEntry['employer']>>();
    const deadline = Date.now() + FORMATION_COMPANIES_PROFILE_LOOKUP_BUDGET_MS;
    let failed = 0;
    let skipped = 0;
    await this.mapWithConcurrency(usernames, async (username) => {
      if (Date.now() >= deadline) {
        skipped += 1;
        cut.add(username);
        return;
      }
      let expired = false;
      try {
        const { employer } = await withCdpProfileEmployerCache(
          username,
          () => {
            // The cache read takes time too, so the budget is checked again before CDP is called.
            expired = Date.now() >= deadline;
            if (expired) throw new Error('Profile lookup budget spent');
            return this.readProfileEmployer(req, username);
          },
          FormationCompaniesService.isProfileEmployerEntry
        );
        if (employer) employers.set(username, employer);
      } catch (error) {
        // The error can quote the upstream response, so only the count is logged.
        if (expired) {
          skipped += 1;
        } else {
          failed += 1;
        }
        if (expired || this.isLookupTimeout(error)) cut.add(username);
      }
    });
    if (failed > 0 || skipped > 0) {
      logger.warning(req, 'get_formation_companies', 'Some profile reads did not run; those people fall back to their email domain', {
        profile_count: usernames.length,
        failed_count: failed,
        skipped_count: skipped,
      });
    }

    // Accounts come after every profile is read, once per company, so a slow warehouse cannot spend the profile budget. This
    // phase has a budget of its own; a company not reached is keyed by name.
    const accounts = new Map<string, OrgLensAccountContextResponse | null>();
    const cutOrgIds = new Set<string>();
    const accountsStartedAt = Date.now();
    const accountDeadline = Date.now() + FORMATION_COMPANIES_PROFILE_LOOKUP_BUDGET_MS;
    const orgIds = new Set(Array.from(employers.values(), (employer) => employer.organizationId).filter((id): id is string => !!id));
    let unread = 0;
    await this.mapWithConcurrency(Array.from(orgIds), async (orgId) => {
      if (Date.now() >= accountDeadline) {
        unread += 1;
        cutOrgIds.add(orgId);
        return;
      }
      const read = await this.findAccount(req, orgId);
      accounts.set(orgId, read.account);
      if (read.cut) cutOrgIds.add(orgId);
    });
    timings.profile_account_ms = Date.now() - accountsStartedAt;
    if (unread > 0) {
      logger.warning(req, 'get_formation_companies', 'Some account lookups for profile employers did not run; keyed by name', {
        company_count: orgIds.size,
        skipped_count: unread,
      });
    }

    const result = new Map<string, FormationInferredCompany>();
    for (const [username, employer] of employers) {
      if (cutOrgIds.has(employer.organizationId ?? '')) cut.add(username);
      const accountId = accounts.get(employer.organizationId ?? '')?.accountId;
      // A "no account" record is not a company, so that person is left to their email domain (#7810).
      if (isPlaceholderCompany(employer.name, accountId)) continue;
      result.set(username, { name: employer.name, accountId: this.toAccountId(accountId), domainOnly: false });
    }
    return { employers: result, cut };
  }

  private static isProfileEmployerEntry(value: unknown): boolean {
    const employer = (value as FormationProfileEmployerEntry | null)?.employer;
    return employer === null || typeof employer?.name === 'string';
  }

  /**
   * One person's profile employer from CDP, only when their published profile shows a company (#7800): a private profile, or
   * one with Personal information off, answers none and no work history is read. A failed or timed-out read rejects, so it is
   * never cached as "none".
   */
  private async readProfileEmployer(req: Request, username: string): Promise<FormationProfileEmployerEntry> {
    // One signal for both reads cancels them at the budget, so a slow one does not run on after its slot is reused; the wrapper
    // still bounds a stalled token request.
    const signal = AbortSignal.timeout(CDP_LOOKUP_TIMEOUT_MS);
    const read = async (): Promise<FormationProfileEmployerEntry> => {
      if (!(await this.publicProfileService.showsCompanyPublicly(username, signal))) return { employer: null };
      const employer = currentProfileEmployer(await this.cdpService.getWorkExperiencesForKnownUser(req, username, { quiet: true, signal }));
      return { employer: employer ? { name: employer.organization.trim(), organizationId: employer.organizationId } : null };
    };
    // However a client wraps the abort, a read the signal cancelled is a timeout.
    const bounded = read().catch((error: unknown) => {
      throw signal.aborted ? signal.reason : error;
    });
    return withLookupDeadline(bounded, CDP_LOOKUP_TIMEOUT_MS, {
      subject: 'Profile employer lookup',
      timeoutCode: 'FORMATION_PROFILE_LOOKUP_TIMEOUT',
      failureCode: 'FORMATION_PROFILE_LOOKUP_FAILED',
      operation: 'get_formation_companies',
      service: 'formation_companies',
    });
  }

  /**
   * The one company a person's records name, or null when they disagree: two different accounts, or a name-only record that no
   * account record of theirs uses. One account spelled two ways is still one company.
   */
  private toOneCompany(records: FormationCompanyPerson[]): FormationCompanyPerson | null {
    const withAccount = records.filter((record) => record.accountId);
    const accountNames = new Set(withAccount.map((record) => normalizeCompanyName(record.name)));
    const names = new Set(records.map((record) => normalizeCompanyName(record.name)));
    if (withAccount.length === 0) {
      return names.size === 1 ? records[0] : null;
    }
    const oneAccount = new Set(withAccount.map((record) => record.accountId)).size === 1;
    return oneAccount && Array.from(names).every((name) => accountNames.has(name)) ? withAccount[0] : null;
  }

  /** The registrable domain to look up for an address, or null when the address cannot say who the person works for. */
  private toCompanyDomain(email: string): string | null {
    const domain = emailDomain(email);
    if (!domain || FORMATION_COMPANIES_RELAY_EMAIL_DOMAINS.has(domain) || isPersonalEmailDomain(domain) || isForwardingAliasDomain(domain)) {
      return null;
    }
    return registrableDomain(domain);
  }

  /**
   * The company behind each domain, one lookup per distinct domain. Lookups start before `needed` is known; once it is, no
   * unneeded one is started or waited for (one already running finishes on its own and is cached). Lookups also stop starting once
   * the request's budget is spent, and a failed one leaves its domain out: neither ever fails the list. Only counts are logged.
   */
  private async lookupDomains(req: Request, domains: string[], needed: Promise<ReadonlySet<string>>): Promise<FormationDomainLookupResult> {
    const companies = new Map<string, FormationInferredCompany>();
    const cut = new Set<string>();
    const deadline = Date.now() + FORMATION_COMPANIES_DOMAIN_LOOKUP_BUDGET_MS;
    let wanted: ReadonlySet<string> | null = null;
    let failed = 0;
    let skipped = 0;

    const settle = new Map<string, () => void>();
    const settled = new Map(domains.map((domain) => [domain, new Promise<void>((resolve) => settle.set(domain, resolve))]));
    const lookUp = async (domain: string): Promise<void> => {
      if (wanted && !wanted.has(domain)) return;
      if (Date.now() >= deadline) {
        skipped += 1;
        cut.add(domain);
        return;
      }
      try {
        const organization = await this.organizationService.findOrganizationByEmailDomain(req, domain);
        if (!organization) return;
        const { company, accountCut } = await this.toInferredCompany(req, domain, organization);
        if (company) companies.set(domain, company);
        if (accountCut) cut.add(domain);
      } catch (error) {
        // The error can quote the upstream response, so only the count is logged.
        failed += 1;
        if (this.isLookupTimeout(error)) cut.add(domain);
      }
    };
    void this.mapWithConcurrency(domains, (domain) => lookUp(domain).finally(() => settle.get(domain)?.()), FORMATION_COMPANIES_DOMAIN_LOOKUP_CONCURRENCY).then(
      () => {
        if (failed > 0 || skipped > 0) {
          logger.warning(req, 'get_formation_companies', 'Some email domain lookups did not finish; people with no profile employer may not be counted', {
            domain_count: domains.length,
            failed_count: failed,
            skipped_count: skipped,
          });
        }
      }
    );

    wanted = await needed;
    await Promise.all(Array.from(wanted, (domain) => settled.get(domain)));
    return { companies, cut };
  }

  /**
   * Names the company behind a domain (#7810): CDP's name, else the account's, else the domain itself, marked domain-only.
   * Null for a "no account" placeholder, which is not a company, and for LF's account: dropped here, before the row keys
   * could move its people onto a same-named record of another account.
   */
  private async toInferredCompany(req: Request, domain: string, organization: CdpOrganization): Promise<FormationDomainCompany> {
    const { account, cut: accountCut } = await this.findAccount(req, organization.id);
    const cdpName = organization.name?.trim() ?? '';
    if (isPlaceholderCompany(cdpName, account?.accountId) || isLfAccountId(account?.accountId)) {
      return { company: null, accountCut };
    }
    const domains = [domain, normalizeDomain(organization.domain)];
    const readable = [cdpName, account?.accountName?.trim() ?? ''].find(
      (name) => !!name && !isPlaceholderCompany(name, null) && !domains.includes(normalizeDomain(name) ?? name)
    );
    return { company: { name: readable ?? domain, accountId: this.toAccountId(account?.accountId), domainOnly: !readable }, accountCut };
  }

  /** The account behind a CDP company, when the warehouse lists one; a miss or a failed read leaves the company name-only. */
  private async findAccount(req: Request, cdpOrgId: string): Promise<FormationAccountRead> {
    try {
      // Optional enrichment inside the lookup loop, so a slow warehouse cannot hold the list past the lookup budget by its own timeout.
      const account = await withLookupDeadline(
        this.organizationService.getOrgLensAccountContextByCdevOrgId(cdpOrgId, CDP_LOOKUP_TIMEOUT_MS),
        CDP_LOOKUP_TIMEOUT_MS,
        {
          subject: 'Account lookup',
          timeoutCode: 'FORMATION_ACCOUNT_LOOKUP_TIMEOUT',
          failureCode: 'FORMATION_ACCOUNT_LOOKUP_FAILED',
          operation: 'get_formation_companies',
          service: 'formation_companies',
        }
      );
      return { account, cut: false };
    } catch (error) {
      logger.warning(req, 'get_formation_companies', 'Account lookup for an inferred company failed; keyed by name', { err: error });
      return { account: null, cut: this.isLookupTimeout(error) };
    }
  }

  /**
   * The committee and mailing list the formation team marked in the project's settings (`type=project_settings`), or null for
   * each one that is not marked. An unreadable settings document leaves both unmarked and the sources use everything, so a failed
   * read never blocks the list; it can only show more companies, never fewer.
   */
  private async fetchFormationMarkers(req: Request, projectUid: string): Promise<{ committeeUid: string | null; mailingListUid: string | null }> {
    try {
      const response = await this.microserviceProxy.proxyRequest<
        QueryServiceResponse<Pick<ProjectSettings, 'formation_committee_uid' | 'formation_mailing_list_uid'>>
      >(req, 'LFX_V2_SERVICE', '/query/resources', 'GET', { type: 'project_settings', filters_or: [`uid:${projectUid}`], page_size: 2 });
      const settings = response.resources?.[0]?.data;
      return {
        committeeUid: settings?.formation_committee_uid?.trim() || null,
        mailingListUid: settings?.formation_mailing_list_uid?.trim() || null,
      };
    } catch (error) {
      logger.warning(req, 'get_formation_companies', 'Formation markers lookup failed; using all committees and mailing lists', { err: error });
      return { committeeUid: null, mailingListUid: null };
    }
  }

  /**
   * Narrows the project's own records to the one the formation team marked. The marker is matched against what the project
   * already returned, so a marker for another project's record or a stale one matches nothing; that falls back to every record.
   */
  private narrowToMarked<T extends { uid: string }>(req: Request, items: T[], markedUid: string | null, kind: 'committee' | 'mailing_list'): T[] {
    if (!markedUid) {
      return items;
    }
    const marked = items.filter((item) => item.uid === markedUid);
    if (marked.length === 0) {
      logger.warning(req, 'get_formation_companies', 'Marked formation record not found on the project; using all', { kind });
      return items;
    }
    return marked;
  }

  /** Every committee member on the project (or only its marked formation committee). */
  private async collectCommitteePeople(req: Request, projectUid: string, markedUid: string | null): Promise<FormationCompanyPerson[]> {
    const allCommittees = await this.committeeService.getCommittees(
      req,
      { tags: `project_uid:${projectUid}` },
      { skipMailingListEnrichment: true, requireComplete: true }
    );
    const committees = this.narrowToMarked(req, allCommittees, markedUid, 'committee');
    const perCommittee = await this.mapWithConcurrency(committees, async (committee) =>
      this.committeeService.getCommitteeMembers(req, committee.uid, { require_complete: 'true' })
    );
    return perCommittee.flat().map((member) => {
      const name = member.organization?.name?.trim() ?? '';
      const person = this.toPerson('committee', name, member.email, member.organization?.id);
      return { ...person, username: member.username?.trim() || undefined };
    });
  }

  private toPerson(
    source: FormationCompanyPerson['source'],
    name: string | null | undefined,
    email: string | null | undefined,
    organizationId?: string | null
  ): FormationCompanyPerson {
    const trimmed = name?.trim() ?? '';
    const company = isPlaceholderCompany(trimmed, organizationId) ? '' : trimmed;
    return {
      source,
      name: company,
      // Kept for an unnamed LF record, so its person is still known to be LF's.
      accountId: company || isLfAccountId(organizationId) ? this.toAccountId(organizationId) : null,
      email: email?.trim().toLowerCase() ?? '',
      inferred: false,
    };
  }

  /** Whether the address is on LF's own domain or a subdomain of it. */
  private isLfStaffAddress(email: string): boolean {
    const domain = emailDomain(email);
    return !!domain && registrableDomain(domain) === LF_STAFF_EMAIL_DOMAIN;
  }

  /** An account id usable as a company key: SFID-shaped, not a "no account" placeholder, in its 18-character form. Anything else is name-only. */
  private toAccountId(id: string | null | undefined): string | null {
    if (!id || !isSfidShaped(id) || isPlaceholderAccountId(id)) {
      return null;
    }
    // One spelling for LF's account, so it is recognised wherever rows are keyed by it.
    return isLfAccountId(id) ? FORMATION_LF_ACCOUNT_ID : normalizeAccountSfid(id);
  }

  /** Every confirmed subscriber on the project's mailing lists (or only its marked formation list). */
  private async collectMailingListPeople(req: Request, projectUid: string, markedUid: string | null): Promise<FormationCompanyPerson[]> {
    const allLists = await fetchAllQueryResources<GroupsIOMailingList>(
      req,
      (pageToken) =>
        this.microserviceProxy.proxyRequest<QueryServiceResponse<GroupsIOMailingList>>(req, 'LFX_V2_SERVICE', '/query/resources', 'GET', {
          type: 'groupsio_mailing_list',
          tags: `project_uid:${projectUid}`,
          ...(pageToken && { page_token: pageToken }),
        }),
      { failOnPartial: true }
    );
    const lists = this.narrowToMarked(req, allLists, markedUid, 'mailing_list');
    const perList = await this.mapWithConcurrency(lists, async (list) => this.mailingListService.getMembers(req, list.uid));
    return perList
      .flat()
      .filter((member) => !FORMATION_COMPANIES_UNCONFIRMED_LIST_STATUSES.includes((member.status ?? '').trim().toLowerCase()))
      .map((member) => this.toPerson('mailing_list', member.organization, member.email));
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

  /** Attendees at the project's most recent past meetings; each entry carries the meeting it came from. */
  private async collectMeetingPeople(req: Request, projectUid: string): Promise<{ windowSize: number; attendees: FormationCompanyPerson[] }> {
    const query = { tags: `project_uid:${projectUid}` };
    const meetings = await this.fetchAllPastMeetings(req, query);

    const recent = [...meetings].sort((a, b) => this.startMillis(b) - this.startMillis(a)).slice(0, FORMATION_COMPANIES_MEETING_WINDOW);

    const perMeeting = await this.mapWithConcurrency(recent, async (meeting) => {
      const meetingId = meeting.meeting_and_occurrence_id ?? meeting.id;
      const participants = await this.meetingService.getPastMeetingParticipants(req, meetingId, true);
      return participants
        .filter((participant) => participant.is_attended)
        .map((participant) => {
          const person = this.toPerson('meetings', participant.org_name, participant.email);
          return { ...person, meetingId };
        });
    });

    return { windowSize: recent.length, attendees: perMeeting.flat() };
  }

  /**
   * Account name and membership tier per account id, through the account-keyed Org Lens read. Used only for the tier label and
   * to recognise LF by name; a failed read leaves both empty rather than failing the list.
   */
  private async resolveMembership(req: Request, accountIds: string[]): Promise<Map<string, { name: string; level: string | null }>> {
    const result = new Map<string, { name: string; level: string | null }>();
    if (accountIds.length === 0) {
      return result;
    }
    try {
      const contexts = await this.organizationService.getOrgLensAccountContext(Array.from(new Set(accountIds)));
      for (const context of contexts) {
        result.set(context.accountId, { name: context.accountName ?? '', level: context.membershipTierDisplayName ?? null });
      }
    } catch (error) {
      logger.warning(req, 'get_formation_companies', 'Membership tier lookup failed; tier left empty', {
        err: error,
        account_count: accountIds.length,
      });
    }
    return result;
  }

  /** Undefined means no account document answered. */
  private toMembershipStatus(isMember: boolean | undefined): FormationCompanyMembership {
    if (isMember === undefined) return 'unknown';
    return isMember ? 'member' : 'not_member';
  }

  private toEnrollment(accountId: string | null, memberships: FormationMembershipRead, funding: FormationFundingRead): FormationCompanyRow['enrollment'] {
    // Without the memberships a company may have signed, so not even the funding rule applies.
    if (!accountId || !memberships.complete) return { status: 'unknown', date: null };
    if (memberships.signed.has(accountId)) return { status: 'signed', date: memberships.signed.get(accountId) ?? null };
    return { status: funding.funding === 'not_applicable' ? 'not_applicable' : 'unknown', date: null };
  }

  /** The accounts with a signed membership of the project, with the latest purchase date. All pages or nothing. */
  private async readSignedMemberships(req: Request, projectUid: string): Promise<FormationMembershipRead> {
    const signed = new Map<string, string | null>();
    const deadlineAt = Date.now() + FORMATION_COMPANIES_ENROLLMENT_READ_BUDGET_MS;
    try {
      const memberships = await fetchAllQueryResources<ProjectMembershipDoc>(
        req,
        (pageToken) =>
          this.microserviceProxy.proxyRequest<QueryServiceResponse<ProjectMembershipDoc>>(
            req,
            'LFX_V2_SERVICE',
            '/query/resources',
            'GET',
            {
              type: 'project_membership',
              tags: `project_uid:${projectUid}`,
              page_size: QUERY_SERVICE_MAX_PAGE_SIZE,
              ...(pageToken && { page_token: pageToken }),
            },
            undefined,
            undefined,
            { deadlineAt }
          ),
        { failOnPartial: true }
      );
      for (const membership of memberships) {
        const accountId = this.toAccountId(membership.b2b_org_uid);
        if (!accountId || membership.project_uid !== projectUid) continue;
        if (!FORMATION_COMPANIES_SIGNED_STATUSES.has((membership.status ?? '').trim().toLowerCase())) continue;
        const date = /^\d{4}-\d{2}-\d{2}/.exec(membership.purchase_date ?? '')?.[0] ?? null;
        const known = signed.get(accountId) ?? null;
        signed.set(accountId, date && (!known || date > known) ? date : known);
      }
      return { signed, complete: true, cut: false };
    } catch (error) {
      logger.warning(req, 'get_formation_companies', 'Project membership read failed; enrollment left unknown', { err: error });
      return { signed, complete: false, cut: this.isReadCut(error, deadlineAt) };
    }
  }

  /**
   * The LF member flag of each account, from its own document, in batches. An account with no document, including one the caller
   * may not read, stays out of the map. When no account at all answers, the read is not complete, so no count is shown over it.
   */
  private async readOrgMembers(req: Request, accountIds: string[]): Promise<FormationOrgRead> {
    const isMember = new Map<string, boolean>();
    const deadlineAt = Date.now() + FORMATION_COMPANIES_ENROLLMENT_READ_BUDGET_MS;
    let failed = 0;
    let skipped = 0;
    let cut = false;
    const batches = chunkArray(accountIds, QUERY_SERVICE_FILTERS_OR_BATCH_SIZE);
    await this.mapWithConcurrency(batches, async (batch) => {
      if (Date.now() >= deadlineAt) {
        skipped += 1;
        cut = true;
        return;
      }
      try {
        const orgs = await fetchAllQueryResources<B2bOrgIndexedDoc>(
          req,
          async (pageToken) => {
            const page = await this.microserviceProxy.proxyRequest<QueryServiceResponse<B2bOrgIndexedDoc>>(
              req,
              'LFX_V2_SERVICE',
              '/query/resources',
              'GET',
              {
                type: 'b2b_org',
                tags: batch.map((id) => `b2b_org_uid:${id}`),
                // page_size must exceed the batch: query-service emits a page_token whenever hits == page_size.
                page_size: batch.length + 1,
                ...(pageToken && { page_token: pageToken }),
              },
              undefined,
              undefined,
              { deadlineAt }
            );
            // The account id is on the resource wrapper (`b2b_org:<sfid>`), which flattening drops.
            return {
              ...page,
              resources: page.resources.map((resource) => ({ ...resource, data: { ...resource.data, uid: resource.id?.split(':')[1] ?? resource.data.uid } })),
            };
          },
          { failOnPartial: true }
        );
        for (const org of orgs) {
          const accountId = this.toAccountId(org.uid);
          if (accountId && typeof org.is_member === 'boolean') isMember.set(accountId, org.is_member);
        }
      } catch (error) {
        // The error can quote the query, so only the count is logged.
        failed += 1;
        cut ||= this.isReadCut(error, deadlineAt);
      }
    });
    if (failed > 0 || skipped > 0) {
      logger.warning(req, 'get_formation_companies', 'Some account reads did not finish; LF membership left unknown', {
        batch_count: batches.length,
        failed_batch_count: failed,
        skipped_batch_count: skipped,
      });
    }
    return { isMember, complete: failed === 0 && skipped === 0 && (accountIds.length === 0 || isMember.size > 0), cut };
  }

  /** Whether companies enroll in this project. A project that cannot be read is unknown, never unfunded. */
  private async readProjectFunding(req: Request, projectUid: string): Promise<FormationFundingRead> {
    const deadlineAt = Date.now() + FORMATION_COMPANIES_ENROLLMENT_READ_BUDGET_MS;
    try {
      const response = await this.microserviceProxy.proxyRequest<QueryServiceResponse<Pick<Project, 'funding' | 'funding_model'>>>(
        req,
        'LFX_V2_SERVICE',
        '/query/resources',
        'GET',
        { type: 'project', filters_or: [`uid:${projectUid}`], page_size: 2 },
        undefined,
        undefined,
        { deadlineAt }
      );
      const project = response.resources?.[0]?.data;
      return { funding: formationProjectFunding(project?.funding, project?.funding_model), cut: false };
    } catch (error) {
      logger.warning(req, 'get_formation_companies', 'Project funding read failed; funding left unknown', { err: error });
      return { funding: 'unknown', cut: this.isReadCut(error, deadlineAt) };
    }
  }

  /** A read stopped by its budget or a timeout; the API client reports its own as `TIMEOUT`. */
  private isReadCut(error: unknown, deadlineAt: number): boolean {
    return Date.now() >= deadlineAt || (error as { code?: unknown } | null)?.code === 'TIMEOUT' || this.isLookupTimeout(error);
  }

  /** Cursor-driven worker pool, so a project with many committees, lists or meetings cannot fan out unbounded upstream reads. */
  private async mapWithConcurrency<T, R>(
    items: readonly T[],
    fn: (item: T) => Promise<R>,
    concurrency: number = FORMATION_COMPANIES_FETCH_CONCURRENCY
  ): Promise<R[]> {
    const results: R[] = new Array(items.length);
    let cursor = 0;
    const worker = async (): Promise<void> => {
      while (cursor < items.length) {
        const index = cursor++;
        results[index] = await fn(items[index]);
      }
    };
    await Promise.all(Array.from({ length: Math.min(concurrency, items.length) }, () => worker()));
    return results;
  }
}

export const formationCompaniesService = new FormationCompaniesService();
