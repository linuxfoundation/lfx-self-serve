// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { LEGAL_FORM_SUFFIXES, MAX_CURRENT_EMPLOYERS, ORG_AFFILIATION_LOOKUP_TIMEOUT_MS } from '@lfx-one/shared/constants';
import type {
  OrgLensEmployerAffiliation,
  OrgLensEmployerMembership,
  OrgLensEmployerMembershipWarehouseRow,
  WorkExperienceEntry,
} from '@lfx-one/shared/interfaces';
import { Request } from 'express';

import { resolveLfxOnePlatinumSchema } from '../helpers/snowflake-schema.helper';
import { CdpService } from './cdp.service';
import { MicroserviceError } from '../errors';
import { withLookupDeadline } from '../helpers/lookup-deadline.helper';
import { logger } from './logger.service';
import { SnowflakeService } from './snowflake.service';
import { withEmployerAffiliationCache } from './valkey.service';

/**
 * The shape both sides of the comparison are reduced to: upper-cased, punctuation dropped, one
 * trailing legal form removed, spaces squeezed out. `matchKeyExpression` is the SQL twin of this —
 * the two must stay in step, or a match silently fails and a member company reads as a non-member.
 */
function employerMatchKey(name: string): string {
  // Marks are included so a decomposed accent ("O" + U+0308) is caught like the composed letter.
  // A letter or digit outside ASCII is not transliterated, it is dropped, so what survives is a
  // fragment of the name standing in for the whole of it: a CJK word followed by "Cloud" reduces to
  // CLOUD, and "Ödena" to DENA. Either can land on an unrelated account and answer a confident `non-member` about a
  // company nobody checked. There is no key that honestly represents such a name here, so it gets
  // none: an empty key is never queried and leaves the employer unchecked, which answers
  // `unresolved`. Reduced recall in the one direction that renders no claim.
  if (/(?![A-Za-z0-9])[\p{L}\p{N}\p{M}]/u.test(name)) {
    return '';
  }
  const words = name
    .toUpperCase()
    // Dots, commas, apostrophes and slashes join what they sit between, so "S.A." and the Nordic
    // "A/S" are each one word; every other separator splits it ("Acme-Corp" is two). This only
    // decides whether a trailing legal form is seen as its own word — the final step squeezes spaces
    // out either way — so a joiner is the safe choice: it can find a suffix a splitter would miss.
    .replace(/[.,'/]+/g, '')
    .replace(/[^A-Z0-9 ]+/g, ' ')
    .trim()
    .split(/ +/)
    .filter(Boolean);
  if (words.length > 1 && LEGAL_FORM_SUFFIXES.includes(words[words.length - 1])) {
    words.pop();
  }
  return words.join('');
}

/**
 * The SQL twin of {@link employerMatchKey}, applied to an account-name column.
 *
 * It has no counterpart to that function's non-ASCII guard: each row carries the key this computed,
 * and rows are grouped by it rather than re-reduced in TypeScript. Dropping such accounts
 * from the candidate set would turn a true match on a name like "Acme Inc™" into a `non-member`
 * verdict. The residual — a non-ASCII account name whose fragment collides with an ASCII caller key —
 * is one more case of the conflation #4381 tracks, and the size-1 rule below catches it whenever both
 * accounts are returned.
 */
function matchKeyExpression(column: string): string {
  const words = `REGEXP_REPLACE(REGEXP_REPLACE(UPPER(${column}), '[.,''/]+', ''), '[^A-Z0-9 ]+', ' ')`;
  return `REGEXP_REPLACE(REGEXP_REPLACE(TRIM(${words}), ' +(${LEGAL_FORM_SUFFIXES.join('|')})$', ''), ' +', '')`;
}

/**
 * #4314 — answers "who does this caller work for, and is that company an LF member?" for the Org Lens
 * empty states. Deliberately outside the Org Lens read gate: the whole point is to explain a *missing*
 * grant, so a caller with none must be able to ask.
 *
 * It reveals nothing the caller does not already hold — their own employer's name comes from their own
 * profile, and the answer is one word about that company's membership, which is public information
 * (LF member directories list it). No roster, no people, no membership detail, and no account id: the
 * matched account's identifier never leaves this service, since nothing renders it and self-declared
 * employment is not permission to learn it.
 *
 * A caller may hold several current jobs; every one of them is checked, and the answer is `member` when
 * any is one, so a day job alongside a foundation role never reads as "not a member".
 *
 * Resolution is by account name rather than by the employer id the profile carries.
 *
 * Do not read that as "the id cannot be used": #4225 takes the same `organizationId` off the same CDP
 * work-history entry and queries `ORG_LENS_ACCOUNT_CONTEXT` on `CDEV_ORG_ID` with it, so the shipped
 * system already treats it as resolvable. (An earlier note here claimed a CDP org id and a crowd.dev
 * org id are different identifiers; #4225 contradicts that and it is not repeated.) What the id route
 * does not cover is a company's second mapped org: the view is account-grain, so such an employer is
 * absent from it even when its account is a member, and #4225 answers "unknown" there. The name match
 * reaches part of that population — and that reach, not the availability of ids, is the entire
 * difference between the two routes. See the Open note in
 * `docs/architecture/frontend/lens-system.md`: if the ids are in fact interchangeable, folding this
 * onto #4225's verdict costs only that population. Names are
 * compared on {@link employerMatchKey} rather than literally, so a trailing legal form written on one
 * side and not the other ("Acme" / "Acme LLC") still finds the account. A name that matches no account
 * at all answers `unresolved`, never a negative: "no row came back" says the match did not settle the
 * question, not that the company holds no membership. Note the word: this is an *unknown*, not a
 * `failed` one. The request succeeded, so the client keeps today's `no-organization` copy; `failed` is
 * reserved for a request that did not land, which rule 8 renders as `could-not-load` with a Retry.
 * Where one key matches several accounts, no verdict is read off it in either direction: two different
 * companies can reduce onto one key, so "one of these is a member" is not a statement about the
 * caller's employer any more than "one of these is not" would be. That key answers `unresolved`. A
 * member row still settles the answer across *different* employers — a day job plus a foundation role
 * is one person, not two answers — provided the key that carried it matched exactly one account.
 *
 * The key is built from Latin letters and digits, so a name written entirely in another script reduces
 * to nothing and is never queried. That is `unresolved` too — an unasked question, not a negative.
 *
 * TODO(#4314 follow-up): replace the name match with a domain/identifier resolution once member-service
 * exposes an org lookup the BFF can call for an arbitrary employer. That closes both this and the
 * script limitation above, which is why neither is worth a wider fuzzy match in the meantime.
 */
export class OrgLensEmployerAffiliationService {
  private snowflakeService: SnowflakeService;
  private cdpService: CdpService;

  public constructor() {
    this.snowflakeService = SnowflakeService.getInstance();
    this.cdpService = new CdpService();
  }

  /**
   * Capped at {@link ORG_AFFILIATION_LOOKUP_TIMEOUT_MS}, the same budget #4225's lookup gets. The
   * client has its own cap, so the user-visible hang is already covered; this bounds the server's
   * side of it, so a slow CDP or warehouse does not hold an Express handler and a Snowflake
   * connection open for a caller who stopped waiting. Expiry rejects rather than answering
   * `unresolved`: the route then fails, and a failed lookup is what the empty state renders as
   * `could-not-load` with its Retry — an outage, which this is, must not arrive wearing a
   * successful unknown.
   */
  public async getEmployerAffiliation(req: Request, lfid: string, { membership = true }: { membership?: boolean } = {}): Promise<OrgLensEmployerAffiliation> {
    return withLookupDeadline(this.resolveEmployerAffiliation(req, lfid, membership), ORG_AFFILIATION_LOOKUP_TIMEOUT_MS, {
      subject: 'Employer affiliation lookup',
      operation: 'get_employer_affiliation',
      service: 'org_lens_employer_affiliation_service',
      timeoutCode: 'EMPLOYER_AFFILIATION_LOOKUP_TIMEOUT',
      failureCode: 'EMPLOYER_AFFILIATION_LOOKUP_FAILED',
    });
  }

  private async resolveEmployerAffiliation(req: Request, lfid: string, withMembership: boolean): Promise<OrgLensEmployerAffiliation> {
    // The deadline above only stops *waiting*; it cannot stop work already under way. Carry the
    // budget down so the parts that have not started yet can see it has gone.
    const startedAt = Date.now();
    // The read-only CDP path: a passive probe must not create a member, and must not put the caller's
    // identity in the log sink.
    const workExperiences = await this.cdpService.getWorkExperiencesForKnownUser(req, lfid);
    const employerNames = OrgLensEmployerAffiliationService.currentEmployerNames(workExperiences);

    if (employerNames.length === 0) {
      return { employerName: null, membership: 'unresolved' };
    }
    // A caller that only needs the name is spared the warehouse read, which cannot prune.
    if (!withMembership) {
      return { employerName: employerNames[0], membership: 'unresolved' };
    }

    // A name with no Latin characters reduces to an empty key, which would match any account whose
    // own name is all punctuation. Such a name is kept as an affiliation but never asked about; the
    // caller keeps their employer, and the answer is `unresolved` rather than a negative nobody checked.
    const keys = employerNames.map(employerMatchKey);
    // The cap bounds the `IN` list only. Keys past it are simply never asked about, which leaves them
    // unchecked below — so an eleventh employer cannot be silently dropped out of the answer.
    const matchKeys = [...new Set(keys.filter(Boolean))].slice(0, MAX_CURRENT_EMPLOYERS);
    // CDP has answered; what remains of the budget is what the warehouse may have. A query started
    // after expiry would run, and hold a pooled connection, for a request that has already failed.
    const deadlineAt = startedAt + ORG_AFFILIATION_LOOKUP_TIMEOUT_MS;
    if (deadlineAt - Date.now() <= 0) {
      throw new MicroserviceError(
        `Employer affiliation lookup exceeded ${ORG_AFFILIATION_LOOKUP_TIMEOUT_MS}ms budget before the warehouse read`,
        504,
        'EMPLOYER_AFFILIATION_LOOKUP_TIMEOUT',
        { operation: 'get_employer_affiliation', service: 'org_lens_employer_affiliation_service' }
      );
    }
    const rows = matchKeys.length > 0 ? await this.fetchEmployerMembershipRows(matchKeys, deadlineAt) : [];
    // Accounts per key, not merely "something matched": two different companies can reduce onto one
    // key, and a negative stated over that conflation is a negative about whichever of them the
    // reducer happened to collapse.
    const accountsByKey = new Map<string, Set<string>>();
    // Keys whose matched account carries no modeled verdict. `IS_MEMBER: null` is dbt declining to
    // answer — an unknown wearing a falsy value, not a membership nobody holds.
    const verdictlessKeys = new Set<string>();
    for (const row of rows) {
      // The key SQL selected the row on. Re-reducing the name here would apply the profile-side
      // non-ASCII guard and file a colliding account under '', hiding the ambiguity.
      const key = row.MATCH_KEY;
      const accounts = accountsByKey.get(key) ?? new Set<string>();
      accounts.add(row.ACCOUNT_ID);
      accountsByKey.set(key, accounts);
      if (row.IS_MEMBER === null) {
        verdictlessKeys.add(key);
      }
    }
    // A member anywhere in the set settles it: the state exists for someone with no LF-member
    // employer at all, and a day job plus a foundation role is one person, not two answers. But the
    // member row has to come from a key that matched exactly one account, the same discipline the
    // negative is held to. A conflated key is not evidence in either direction: "Acme" over a member
    // "Acme Ltd" and a non-member "Acme GmbH" says one of two different companies holds a membership,
    // not that the caller's employer does. Reading that as `member` sends them to `affiliated-no-grant`
    // — "ask an admin, likely your OSPO" — about a company that may not be theirs and may have no lens
    // for anyone to administer. #4225's id route answers the same question without name ambiguity and
    // is read first, so withholding here defers to it rather than stranding a real member employee.
    const member = rows.find((row) => row.IS_MEMBER === true && accountsByKey.get(row.MATCH_KEY)?.size === 1) ?? null;
    // "Non-member" may only be stated once every current employer has actually been checked, against
    // exactly one account the model has a verdict for. A name with no queryable key, or one past the
    // `IN` cap, was never asked about; a queried name that matched nothing means the match failed
    // rather than that the company holds no membership — its account exists under a spelling this does
    // not reduce to; a name that matched several accounts was checked against a conflation of
    // companies, not against the caller's employer; and a matched account whose `IS_MEMBER` is `null`
    // is one dbt holds no verdict on. All of them answer `unresolved`, which renders no claim either
    // way. The cost is that a company genuinely split across two Salesforce accounts now falls back
    // to the unchanged `no-organization` copy; that is the cheaper error. Telling an employee of a
    // paying member that their employer is not a member is the one outcome this state must never
    // produce, and it is the error a reader has no way to detect.
    //
    // This narrows the negative; it does not make it sound. A member account whose own name does not
    // reduce to the caller's key is absent from `rows` entirely, so it neither supplies the member
    // verdict nor shows up as ambiguity: profile "Acme" + non-member "Acme Ltd" + member "Acme
    // Corporation International" still answers `non-member`. Name matching cannot close that; only
    // the id route (#4225) or a modeled alias table can. Tracked on #4381.
    const everyEmployerChecked = keys.every((key) => key !== '' && accountsByKey.get(key)?.size === 1 && !verdictlessKeys.has(key));
    const membership: OrgLensEmployerMembership = OrgLensEmployerAffiliationService.classifyMembership(!!member, everyEmployerChecked);
    // Always the caller's own spelling, never the account's: `employerName` is read back to them in
    // their own sentence, and a field that means the profile name on one answer and the Salesforce
    // name on another is a contract the next consumer cannot rely on. The member row is mapped back
    // through the key it was found by.
    const memberKey = member?.MATCH_KEY;
    const employerName = (memberKey && employerNames.find((name) => employerMatchKey(name) === memberKey)) || employerNames[0];

    logger.debug(req, 'get_employer_affiliation', 'Resolved employer membership', {
      current_employer_count: employerNames.length,
      resolved_accounts: rows.length,
      membership,
    });

    return { employerName, membership };
  }

  /**
   * `member` wins over everything else, but only when it came from a key that matched exactly one
   * account — the same rule `non-member` is held to, which additionally needs every current employer
   * checked against an account dbt has a verdict for. A conflated key yields no verdict either way.
   */
  private static classifyMembership(hasMemberEmployer: boolean, everyEmployerChecked: boolean): OrgLensEmployerMembership {
    if (hasMemberEmployer) {
      return 'member';
    }
    return everyEmployerChecked ? 'non-member' : 'unresolved';
  }

  /**
   * Every employer the caller works for *now* — each entry with no end date, in profile order and
   * deduplicated. All of them, not the first: a day job alongside a foundation or board role is two
   * open-ended entries for one person, and checking only the first would tell someone their employer
   * is not a member while another current employer is.
   *
   * Deliberately not `currentEmployerFromWorkExperiences`, which falls back to the most recent ended
   * job: that fallback is right for pre-filling an invite dialog, and wrong here, where naming a
   * company someone has left is exactly the misleading copy this state exists to remove. Someone
   * between jobs has no current employer, so they keep the unchanged `no-organization` state.
   *
   * Every one of them, uncapped: the cap belongs on the `IN` list, not here. Dropping a name before
   * the completeness check would let an unchecked employer — possibly the member one — vanish, and
   * "non-member" would then be stated over a company this never looked at.
   */
  private static currentEmployerNames(experiences: WorkExperienceEntry[]): string[] {
    const names = new Map<string, string>();
    for (const experience of experiences) {
      const name = experience.endDate ? '' : experience.organization?.trim();
      if (!name) {
        continue;
      }
      // Deduplicate on the match key where there is one, and on the name itself where there is not.
      // A name that reduces to an empty key — one written entirely in a non-Latin script — is still
      // an affiliation: dropping it here would answer `employerName: null` and send someone who does
      // have an employer back to the "add an affiliation" copy, the loop this state exists to end.
      const key = employerMatchKey(name) || name.toUpperCase();
      if (!names.has(key)) {
        names.set(key, name);
      }
    }
    return [...names.values()];
  }

  /**
   * The accounts these {@link employerMatchKey} keys resolve to, with dbt's own membership verdict.
   * The account side is reduced to the same key in SQL, so "Acme" finds "Acme LLC". `ORDER BY` puts
   * the member accounts first, so neither a duplicated company name nor a second current employer can
   * leave a member company behind a non-member row.
   *
   * The answer depends only on the keys, so it is cached across callers for
   * `ORG_EMPLOYER_AFFILIATION_TTL_SECONDS`; the predicate wraps the column and so cannot prune.
   *
   * `IS_MEMBER` is selected, never recomputed: what counts as a membership is a modeled definition and
   * belongs in dbt (`docs/reviews/shared-and-sql-checklist.md` §10). This is the same flag #4225 reads
   * through `getOrgLensAccountContextByCdevOrgId`, so the two routes to rule 6/7 cannot disagree about
   * what "member" means. The view is membership-grain, so one account can return several rows.
   */
  private async fetchEmployerMembershipRows(matchKeys: string[], deadlineAt: number): Promise<OrgLensEmployerMembershipWarehouseRow[]> {
    const schema = resolveLfxOnePlatinumSchema();
    const placeholders = matchKeys.map(() => '?').join(', ');
    const query = `
      SELECT DISTINCT
        c.ACCOUNT_ID AS ACCOUNT_ID,
        c.ACCOUNT_NAME AS ACCOUNT_NAME,
        c.IS_MEMBER AS IS_MEMBER,
        ${matchKeyExpression('c.ACCOUNT_NAME')} AS MATCH_KEY
      FROM ${schema}.ORG_LENS_ACCOUNT_CONTEXT c
      WHERE ${matchKeyExpression('c.ACCOUNT_NAME')} IN (${placeholders})
      ORDER BY IS_MEMBER DESC NULLS LAST
    `;

    // Cached across callers (#4314). The match key is computed over `ACCOUNT_NAME`, so the predicate
    // cannot prune and every call scans the view; the honest fix is a modeled match-key column in
    // lf-dbt, and until that exists this keeps one scan from being charged to each of a company's
    // employees. The entry holds no caller identity — see `ORG_EMPLOYER_AFFILIATION_NAMESPACE`.
    return withEmployerAffiliationCache<OrgLensEmployerMembershipWarehouseRow[]>(
      matchKeys,
      async () => {
        // Recomputed here, not before the cache wrapper: `withCache` awaits its Valkey read first, and
        // a budget measured on the other side of that read is already stale by the time this runs. A
        // slow cache read can consume what was left, and a query started on the strength of the old
        // number would run for a request the deadline has already rejected.
        const budgetMs = deadlineAt - Date.now();
        if (budgetMs <= 0) {
          throw new MicroserviceError(
            `Employer affiliation lookup exceeded ${ORG_AFFILIATION_LOOKUP_TIMEOUT_MS}ms budget before the warehouse read`,
            504,
            'EMPLOYER_AFFILIATION_LOOKUP_TIMEOUT',
            { operation: 'get_employer_affiliation', service: 'org_lens_employer_affiliation_service' }
          );
        }
        // `timeout` cancels the statement, so an over-running query stops costing the shared pool
        // rather than running on for a caller who has already been told the lookup failed.
        //
        // `expectTimeout` because this deadline is the caller's, not Snowflake's. `budgetMs` is
        // whatever the CDP read left of the 5s cap, so it can be a few milliseconds against a
        // perfectly healthy warehouse, and the predicate wraps `ACCOUNT_NAME` so the scan cannot
        // prune. A miss here says nothing about Snowflake's health, and the breaker is pod-wide:
        // counting it would let a slow CDP fail unrelated analytics traffic. The exemption is narrow
        // — only this query's own timer, and every other error still counts.
        const result = await this.snowflakeService.execute<OrgLensEmployerMembershipWarehouseRow>(query, matchKeys, {
          timeout: budgetMs,
          expectTimeout: true,
        });
        return result.rows;
      },
      // A cached entry is only usable if it still looks like rows; a failed query throws and stores nothing.
      (value) => Array.isArray(value)
    );
  }
}
