// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import {
  MAX_CURRENT_EMPLOYERS,
  ORG_AFFILIATION_EMPLOYER_MEMBERSHIP_UNKNOWN,
  ORG_AFFILIATION_LOOKUP_TIMEOUT_MS,
  ORG_AFFILIATION_NO_EMPLOYER,
  ORG_AFFILIATION_OPERATION,
  ORG_AFFILIATION_UNKNOWN,
} from '@lfx-one/shared/constants';
import type { OrgLensAffiliationVerdict, RoleGrantsResponse } from '@lfx-one/shared/interfaces';
import type { Request } from 'express';

import { withLookupDeadline } from '../helpers/lookup-deadline.helper';
import { getEffectiveUsername } from '../utils/auth-helper';
import { CdpService } from './cdp.service';
import { logger } from './logger.service';
import { claOnlyEntryApplies } from './org-cla-only-orgs.service';
import { OrganizationService } from './organization.service';

/**
 * #4225 — why a caller who holds no Org Lens grant holds none.
 *
 * An employee of a member company who was never granted access lands on the same "No organization
 * linked to your account" state as someone with no employer at all, and is told to add an
 * affiliation they already have — a fix that cannot work, because an affiliation has never produced
 * a grant. Telling the two apart needs one fact the client cannot read: whether the caller's own
 * employer is an LF member.
 *
 * Resolved here rather than inside the cached grant computation, exactly as the CLA-manager lookup
 * is (`OrgClaOnlyOrgsService.getRoleGrantClaManagerOrgs`), so the grant cache never holds an answer
 * from CDP or Snowflake and the grant arrays — the authoritative part — are unaffected by a failure
 * here. Grants nothing: the verdict only chooses wording.
 *
 * It asks upstream only when the caller demonstrably holds nothing and the roster answered cleanly,
 * so a caller with any grant costs neither the CDP call nor the Snowflake read.
 */
export class OrgAffiliationService {
  private readonly cdp: CdpService;
  private readonly organizations: OrganizationService;

  public constructor(cdp?: CdpService, organizations?: OrganizationService) {
    this.cdp = cdp ?? new CdpService();
    this.organizations = organizations ?? new OrganizationService();
  }

  /**
   * The affiliation verdict to merge onto `RoleGrantsResponse`, or nothing when the question does
   * not arise. Never throws: every failure is reported as `lookup: 'failed'`, which the client reads
   * as "unknown" and answers with the copy it shows today.
   *
   * Contractors are excluded because their own state (`contractor-no-grant`) already outranks this
   * one in the classifier, so resolving it for them would be work whose answer is never rendered.
   */
  public async getRoleGrantAffiliation(req: Request, grants: RoleGrantsResponse): Promise<Pick<RoleGrantsResponse, 'affiliation'>> {
    const grantedOrgCount = grants.writers.length + grants.auditors.length + grants.cascadingWriters.length + grants.cascadingAuditors.length;
    // A `partial` roster is a lower bound: zero grants there does not prove the caller holds none.
    const rosterAnswered = (grants.lookupOutcome ?? 'ok') === 'ok' && grants.staffCheck !== 'failed';
    if (!claOnlyEntryApplies(grants.isStaff, grantedOrgCount, rosterAnswered) || grants.isContractor === true) {
      return {};
    }

    const username = getEffectiveUsername(req);
    if (!username) {
      return { affiliation: ORG_AFFILIATION_UNKNOWN };
    }

    try {
      return {
        affiliation: await withLookupDeadline(this.resolve(req, username), ORG_AFFILIATION_LOOKUP_TIMEOUT_MS, {
          subject: 'Affiliation lookup',
          operation: ORG_AFFILIATION_OPERATION,
          service: 'org_affiliation_service',
          timeoutCode: 'AFFILIATION_LOOKUP_TIMEOUT',
          failureCode: 'AFFILIATION_LOOKUP_FAILED',
        }),
      };
    } catch (error) {
      // `err: error`, not `error.message`: the serializer keeps the type, status/code and stack that
      // timeout-vs-CDP-vs-warehouse triage depends on (docs/architecture/backend/logging-monitoring.md).
      logger.warning(req, ORG_AFFILIATION_OPERATION, 'Affiliation lookup failed; reporting the employer verdict as unknown', { err: error });
      return { affiliation: ORG_AFFILIATION_UNKNOWN };
    }
  }

  /**
   * CDP work history names the employer; `ORG_LENS_ACCOUNT_CONTEXT` says whether the LF account
   * behind it is a member. The join is the crowd.dev organization id, which CDP returns as
   * `organizationId` and the warehouse holds as `CDEV_ORG_ID` — CDP is crowd.dev, so they are the
   * same identifier space.
   *
   * An employer with no crowd.dev id is unknowable here, not absent, so it answers `failed`: the
   * caller may well work for a member company this lookup simply cannot reach, and the two must not
   * be conflated. An employer whose id matches no row is unknowable for the same reason — the view
   * is account-grain and holds only each account's representative org — so it answers `failed` too,
   * never "not a member".
   */
  private async resolve(req: Request, username: string): Promise<OrgLensAffiliationVerdict> {
    const experiences = await this.cdp.getWorkExperiencesForKnownUser(req, username);
    // Only ongoing employment counts: this copy tells the reader to ask an administrator at the
    // company, which is no help to someone who left it. A caller with only former employers holds no
    // affiliation for our purposes and keeps the unchanged copy.
    const current = experiences.filter((entry) => !entry.endDate);
    if (current.length === 0) {
      return ORG_AFFILIATION_NO_EMPLOYER;
    }

    // Every current employer, not the first: a board or foundation role listed above a day job at a
    // member company would otherwise hide the membership and send the caller to add an affiliation
    // they already have. An entry with no crowd.dev id cannot be checked, and neither can one past
    // the cap, so both leave the answer short of "not a member".
    const ids = [...new Set(current.map((entry) => entry.organizationId ?? '').filter(Boolean))];
    const checkedIds = ids.slice(0, MAX_CURRENT_EMPLOYERS);
    const everyEmployerHasId = current.every((entry) => !!entry.organizationId) && ids.length === checkedIds.length;
    const lookups = checkedIds.map((id) => this.lookupMembership(req, id));

    // A member employer settles it the moment it is known. Waiting for the rest would let one slow
    // read run out the lookup deadline and take the established membership with it. Only "not a
    // member" and "unknown" need every answer.
    const anyMember = await Promise.any(
      lookups.map(async (lookup) => {
        if ((await lookup) !== true) {
          throw new Error('not a member');
        }
        return true;
      })
    ).catch(() => false);
    if (anyMember) {
      return { hasEmployer: true, employerIsMember: true, lookup: 'ok' };
    }
    const memberships = await Promise.all(lookups);
    if (everyEmployerHasId && memberships.every((isMember) => isMember === false)) {
      return { hasEmployer: true, employerIsMember: false, lookup: 'ok' };
    }
    logger.debug(req, ORG_AFFILIATION_OPERATION, 'No member employer found and not every current employer could be checked; membership is unknown', {
      current_employer_count: current.length,
      checked_count: checkedIds.length,
    });
    return ORG_AFFILIATION_EMPLOYER_MEMBERSHIP_UNKNOWN;
  }

  /** One employer's membership, or `null` when it could not be established. Never throws. */
  private async lookupMembership(req: Request, cdevOrgId: string): Promise<boolean | null> {
    try {
      const account = await this.organizations.getOrgLensAccountContextByCdevOrgId(cdevOrgId);
      // A miss is NOT proof of non-membership (PR #4318 review). `ORG_LENS_ACCOUNT_CONTEXT` is
      // account-grain: its upstream keeps one representative crowd.dev org per Salesforce account
      // (`_silver_dim_cdev_org_to_account_id`, `account_rank = 1`), so an employer that is a
      // company's second mapped org is absent from the view even though its account IS a member.
      // Saying "not a member" there would assert something we cannot know, so this answers unknown
      // and the caller keeps today's copy. Closing the gap needs an org-keyed consumer view over
      // `_silver_dim_cdev_org_to_account_id_all`, which has no platinum consumer view yet.
      return account ? account.isMember === true : null;
    } catch (error) {
      // Caught per employer so one failed read cannot hide a member found by another, and so the
      // employer already in hand is still reported: `ORG_AFFILIATION_UNKNOWN` would log
      // `hasEmployer: false`, which misreads as "no affiliation" during triage.
      logger.warning(req, ORG_AFFILIATION_OPERATION, 'Employer membership lookup failed; reporting membership as unknown', { err: error });
      return null;
    }
  }
}
