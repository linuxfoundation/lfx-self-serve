// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import type {
  CommitteeMemberAssignment,
  CommitteeMemberStats,
  CommitteeServiceOrgSeat,
  OrgPeopleCommitteeMembersResponse,
  ReassignCommitteeMemberBody,
  ReassignCommitteeMemberResponse,
} from '@lfx-one/shared/interfaces';
import { isBoardCategory } from '@lfx-one/shared/constants';
import { Request } from 'express';

import { enrichFoundationNames, toAssignment } from './committee-seat-assignment.mapper';
import { logger } from './logger.service';
import { MicroserviceProxyService } from './microservice-proxy.service';
import { OrgLensBoardCommitteeService } from './org-lens-board-committee.service';
import { ProjectService } from './project.service';
import { invalidateOrgGroupsCache } from './valkey.service';

/**
 * Org Lens People → Committee tab (spec 027): serves the org-wide NON-Board roster (Board excluded, FR-003)
 * and proxies single-seat reassigns, reusing the spec-026 drain/reassign with foundation enrichment (D-003).
 */
export class OrgPeopleCommitteeMembersService {
  private readonly boardCommitteeService: OrgLensBoardCommitteeService;
  private readonly projectService: ProjectService;
  private readonly microserviceProxy: MicroserviceProxyService;

  public constructor() {
    this.boardCommitteeService = new OrgLensBoardCommitteeService();
    this.projectService = new ProjectService();
    this.microserviceProxy = new MicroserviceProxyService();
  }

  /** Org-wide non-Board roster (FR-001/003/004): drain → exclude Board → enrich foundation names → map → stats. */
  public async getCommitteeMembers(req: Request, orgUid: string): Promise<OrgPeopleCommitteeMembersResponse> {
    const startedAt = Date.now();
    let seatsDrained = false;
    // Org-wide drain: no project filter → committee-service's organization-only scope (every
    // foundation the org holds seats on); the shared drain enforces the 200-page fail-closed cap.
    const seats = await this.boardCommitteeService.fetchAllOrgSeats(req, orgUid, () => {
      seatsDrained = true;
    });
    const seatsDurationMs = Date.now() - startedAt;
    const nonBoard = seats.filter((s) => !isBoardCategory(s.committee_category));

    const enrichStartedAt = Date.now();
    const { names: foundationNames, cachedHits, requested, resolved } = await enrichFoundationNames(req, nonBoard, this.projectService);
    const enrichDurationMs = Date.now() - enrichStartedAt;
    const assignments = nonBoard.map((s) => toAssignment(s, foundationNames));
    const stats = committeeMemberStats(assignments);

    // Read endpoints log success at DEBUG, so this is the one production-visible line that splits
    // the tab's latency into the seat read and the foundation-name lookup.
    logger.info(req, 'get_org_people_committee_members', 'Committee roster built', {
      org_uid: orgUid,
      seat_count: seats.length,
      assignment_count: assignments.length,
      seats_drained: seatsDrained,
      seats_duration_ms: seatsDurationMs,
      name_enrichment_duration_ms: enrichDurationMs,
      names_cached_hits: cachedHits,
      names_requested: requested,
      names_resolved: resolved,
      total_duration_ms: Date.now() - startedAt,
    });

    return { orgUid, assignments, stats };
  }

  /** Reassign one Membership-Entitlement seat (FR-017): proxies the spec-026 committee-service atomic reassign. */
  public async reassignSeat(req: Request, orgUid: string, seatId: string, body: ReassignCommitteeMemberBody): Promise<ReassignCommitteeMemberResponse> {
    const upstreamPath = `/committees/b2b-org/${orgUid}/seats/${seatId}/reassign`;
    logger.debug(req, 'reassign_committee_member_proxy', 'Proxying reassign to committee-service', {
      org_uid: orgUid,
      seat_id: seatId,
      committee_uid: body.committeeUid,
      upstream_path: upstreamPath,
    });
    // Verb mapping (matches spec 026 `org-lens-board-committee.service.ts`): the BFF surface is PATCH
    // (REST partial-update convention), but committee-service defines reassign as PUT — so we issue PUT
    // here deliberately. NOT a bug: committee-service implements PUT /committees/b2b-org/{uid}/seats/{member_uid}/reassign.
    const upstream = await this.microserviceProxy.proxyRequest<CommitteeServiceOrgSeat>(
      req,
      'LFX_V2_COMMITTEE_SERVICE',
      upstreamPath,
      'PUT',
      { v: '1' },
      {
        committee_uid: body.committeeUid,
        first_name: body.firstName,
        last_name: body.lastName,
        email: body.email,
      }
    );

    // The Groups page shares one aggregate per org for 15 minutes (GH-1809). That window is only
    // defensible for upstream drift — a change the admin just made themselves must not hide behind
    // it. The seat-reassign paths already operate at org grain, so the discard is a single key
    // delete rather than a fan-out. Best-effort and deliberately not awaited-for-success: `del`
    // never throws, and a cache fault just leaves the entry to age out. The Memberships-page
    // reassign carries the same hook, since it reassigns non-board seats too. The caller's own
    // per-user seat roster and directory are dropped too, so the tab's post-reassign re-fetch
    // doesn't serve the old seat from the 30-second per-user entry.
    await Promise.all([invalidateOrgGroupsCache(orgUid), this.boardCommitteeService.invalidateCallerSeatCaches(req, orgUid)]);

    const { names: foundationNames } = await enrichFoundationNames(req, [upstream], this.projectService);
    const seat = toAssignment(upstream, foundationNames);
    logger.debug(req, 'reassign_committee_member_proxy', 'committee-service returned reassigned seat', {
      org_uid: orgUid,
      seat_id: seat.seatId,
      committee_uid: seat.committeeUid,
    });
    return { orgUid, seat };
  }
}

/**
 * Filter-independent stats: distinct people / committees / foundations across the FULL roster. A person is their email,
 * or a CDP seat's person key; a seat with neither is not counted.
 */
export function committeeMemberStats(assignments: CommitteeMemberAssignment[]): CommitteeMemberStats {
  const people = new Set<string>();
  const committees = new Set<string>();
  const foundations = new Set<string>();
  for (const a of assignments) {
    const person = a.person.email || a.person.personKey;
    if (person) people.add(person);
    if (a.committeeUid) committees.add(a.committeeUid);
    // Count by projectUid, but fall back to the foundation slug when the UID is missing so the tile
    // never shows 0 foundations while the table still renders foundation values (un-enriched seats).
    const foundationKey = a.projectUid || a.foundationSlug;
    if (foundationKey) foundations.add(foundationKey);
  }
  return { individualCount: people.size, committeeCount: committees.size, foundationsCovered: foundations.size };
}
