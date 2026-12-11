// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { FORMATION_PIPELINE_LIVE_STAGES, QUERY_SERVICE_FILTERS_OR_BATCH_SIZE, QUERY_SERVICE_MAX_PAGE_SIZE } from '@lfx-one/shared/constants';
import { CommitteeMemberStatus } from '@lfx-one/shared/enums';
import type {
  Committee,
  CommitteeMember,
  Meeting,
  MyFormationProjectRef,
  MyFormationRow,
  MyFormationsResponse,
  QueryServiceResponse,
} from '@lfx-one/shared/interfaces';
import { chunkArray, getPipelineStageKey } from '@lfx-one/shared/utils';
import { Request } from 'express';

import { fetchAllQueryResources } from '../helpers/query-service.helper';
import { stripAuthPrefix } from '../utils/auth-helper';
import { formationPipelineService } from './formation-pipeline.service';
import { logger } from './logger.service';
import { MicroserviceProxyService } from './microservice-proxy.service';
import { ProjectService } from './project.service';

/**
 * "My Formations" (#7028): the projects in formation (Draft, Exploratory, Engaged, On hold) the caller belongs to, with expected launch
 * and next meeting. Nothing here reads a formation checklist.
 *
 * Membership is the union of the sources the platform can answer reliably for the caller:
 * - a direct project grant (`filter_grants=direct`) — how an ED/PM or an invited collaborator holds the project; and
 * - an active seat on a group (committee) of the project.
 * A project's Formation Lead is not a source: the lead lives in the project's settings, which the query service only returns to
 * callers who already hold access to the project, and there is no lead-keyed tag to search by — so a lead who holds neither of the
 * above is not listed.
 *
 * Every read is batched (one query per `QUERY_SERVICE_FILTERS_OR_BATCH_SIZE` uids), never one per project. A failed membership source
 * flips `state` to `partial` rather than failing the page; the launch and meeting reads are enrichments and degrade to `null`.
 */
export class MyFormationsService {
  private readonly projectService = new ProjectService();
  private readonly microserviceProxy = new MicroserviceProxyService();

  public async getMyFormations(req: Request, username: string, now: Date = new Date()): Promise<MyFormationsResponse> {
    const operation = 'get_my_formations';
    const normalizedUsername = stripAuthPrefix(username);

    const [granted, committeeProjectUids] = await Promise.all([
      this.readGrantedProjects(req, operation),
      this.readCommitteeProjectUids(req, normalizedUsername, operation),
    ]);

    let degraded = granted.degraded || committeeProjectUids.degraded;
    const known = new Map<string, MyFormationProjectRef>(granted.projects.map((project) => [project.uid, project]));

    // Group-only projects: their records come from one batched read. A grant row already carries its stage.
    const missingUids = [...committeeProjectUids.uids].filter((uid) => !known.has(uid));
    if (missingUids.length > 0) {
      try {
        for (const project of (await formationPipelineService.fetchProjectsByUids(req, missingUids)).values()) {
          const ref = this.toRef(project);
          if (ref) {
            known.set(ref.uid, ref);
          }
        }
      } catch (error) {
        degraded = true;
        logger.warning(req, operation, 'Project read for group memberships failed; group-only formations will be missing', { err: error });
      }
    }

    const projects = [...known.values()];
    if (projects.length === 0) {
      return { formations: [], state: degraded ? 'partial' : 'complete' };
    }

    const uids = projects.map((project) => project.uid);
    const [launchByUid, meetingByUid] = await Promise.all([this.readAnnouncementDates(req, uids, operation), this.readNextMeetings(req, uids, now, operation)]);

    const formations: MyFormationRow[] = projects.map((project) => ({
      uid: project.uid,
      slug: project.slug,
      name: project.name,
      stage: project.stage,
      announcement_date: launchByUid.get(project.uid) ?? null,
      next_meeting_start: meetingByUid.get(project.uid) ?? null,
    }));

    logger.debug(req, operation, 'Built my formations', { count: formations.length, degraded });
    return { formations, state: degraded ? 'partial' : 'complete' };
  }

  /** A project in a live formation stage, or `null` for anything else (Active, Archived, Disengaged, Confidential, unknown). */
  private toRef(project: { uid: string; slug: string; name: string; stage?: string | null }): MyFormationProjectRef | null {
    const stage = getPipelineStageKey(project.stage);
    if (!stage || !FORMATION_PIPELINE_LIVE_STAGES.includes(stage)) {
      return null;
    }
    return { uid: project.uid, slug: project.slug, name: project.name, stage };
  }

  private async readGrantedProjects(req: Request, operation: string): Promise<{ projects: MyFormationProjectRef[]; degraded: boolean }> {
    try {
      const rows = await this.projectService.getDirectGrantProjectRows(req, { failOnPartial: true });
      const projects = rows.map((row) => this.toRef(row)).filter((ref): ref is MyFormationProjectRef => ref !== null);
      return { projects, degraded: false };
    } catch (error) {
      logger.warning(req, operation, 'Direct-grant project read failed; granted formations will be missing', { err: error });
      return { projects: [], degraded: true };
    }
  }

  /** The projects of the groups the caller holds an active seat on: their memberships, then those groups' records, each one batched read. */
  private async readCommitteeProjectUids(req: Request, username: string, operation: string): Promise<{ uids: Set<string>; degraded: boolean }> {
    try {
      const memberships = await fetchAllQueryResources<CommitteeMember>(
        req,
        (pageToken) =>
          this.microserviceProxy.proxyRequest<QueryServiceResponse<CommitteeMember>>(req, 'LFX_V2_SERVICE', '/query/resources', 'GET', {
            type: 'committee_member',
            tags_all: [`username:${username}`],
            ...(pageToken && { page_token: pageToken }),
          }),
        { failOnPartial: true }
      );
      // Upstream defaults a seat's status to Active, so an absent status counts; an explicit non-Active status does not.
      const committeeUids = [
        ...new Set(
          memberships
            .filter((member) => !member.status || member.status === CommitteeMemberStatus.ACTIVE)
            .map((member) => member.committee_uid)
            .filter((uid): uid is string => !!uid)
        ),
      ];
      if (committeeUids.length === 0) {
        return { uids: new Set<string>(), degraded: false };
      }
      const batches = await Promise.all(
        chunkArray(committeeUids, QUERY_SERVICE_FILTERS_OR_BATCH_SIZE).map((batch) =>
          fetchAllQueryResources<Committee>(
            req,
            (pageToken) =>
              this.microserviceProxy.proxyRequest<QueryServiceResponse<Committee>>(req, 'LFX_V2_SERVICE', '/query/resources', 'GET', {
                type: 'committee',
                filters_or: batch.map((uid) => `uid:${uid}`),
                // page_size must exceed the batch: query-service emits a page_token whenever hits == page_size.
                page_size: batch.length + 1,
                ...(pageToken && { page_token: pageToken }),
              }),
            { failOnPartial: true }
          )
        )
      );
      const projectUids = batches
        .flat()
        .map((committee) => committee.project_uid)
        .filter((uid): uid is string => !!uid);
      return { uids: new Set(projectUids), degraded: false };
    } catch (error) {
      logger.warning(req, operation, 'Group membership read failed; group-only formations will be missing', { err: error });
      return { uids: new Set<string>(), degraded: true };
    }
  }

  /** Expected launch per project. Best effort: a failure leaves every launch `null`. */
  private async readAnnouncementDates(req: Request, uids: readonly string[], operation: string): Promise<Map<string, string>> {
    try {
      const settings = await formationPipelineService.fetchSettings(req, uids);
      const launches = new Map<string, string>();
      for (const [uid, value] of settings) {
        // The indexed settings carry a timestamp ("2026-06-01T00:00:00Z"); the page and dashboard label take the calendar date only.
        const calendarDate = value.announcement_date?.slice(0, 10);
        if (calendarDate) {
          launches.set(uid, calendarDate);
        }
      }
      return launches;
    } catch (error) {
      logger.warning(req, operation, 'Settings read failed; expected launch dates will be missing', { err: error });
      return new Map();
    }
  }

  /**
   * The next future start of one meeting. `next_occurrence_start_time` can name an occurrence that is already under way, which would
   * drop the whole series, so the series' own non-cancelled occurrences are searched first. The reported time and a one-off's
   * `start_time` are the fallback only when there is no occurrence list at all: with a list, nothing left in it means nothing is upcoming.
   */
  private nextUpcomingStart(meeting: Meeting, nowMs: number): { ms: number; iso: string } | null {
    const cancelled = new Set(meeting.cancelled_occurrences ?? []);
    const occurrences = meeting.occurrences ?? [];
    let best: { ms: number; iso: string } | null = null;
    for (const occurrence of occurrences) {
      const ms = Date.parse(occurrence.start_time);
      if (Number.isNaN(ms) || ms <= nowMs || occurrence.status === 'cancel' || occurrence.is_cancelled || cancelled.has(occurrence.occurrence_id)) {
        continue;
      }
      if (!best || ms < best.ms) {
        best = { ms, iso: occurrence.start_time };
      }
    }
    if (best || occurrences.length > 0) {
      return best;
    }
    const iso = meeting.next_occurrence_start_time || meeting.start_time;
    const ms = Date.parse(iso);
    return Number.isNaN(ms) || ms <= nowMs ? null : { ms, iso };
  }

  /**
   * The soonest upcoming meeting per project, from one batched `v1_meeting` read per chunk of projects (never one per project). A series
   * reports its own `next_occurrence_start_time`; a one-off meeting is upcoming while its `start_time` is ahead. Best effort: a failure
   * leaves every next meeting `null`.
   */
  private async readNextMeetings(req: Request, uids: readonly string[], now: Date, operation: string): Promise<Map<string, string>> {
    const nowMs = now.getTime();
    const soonest = new Map<string, { ms: number; iso: string }>();
    try {
      await Promise.all(
        chunkArray(uids, QUERY_SERVICE_FILTERS_OR_BATCH_SIZE).map(async (batch) => {
          // A page that fails must not leave a later meeting standing in as the "next" one, so a partial read fails the whole read.
          const meetings = await fetchAllQueryResources<Meeting>(
            req,
            (pageToken) =>
              this.microserviceProxy.proxyRequest<QueryServiceResponse<Meeting>>(req, 'LFX_V2_SERVICE', '/query/resources', 'GET', {
                type: 'v1_meeting',
                tags: batch.map((uid) => `project_uid:${uid}`),
                page_size: QUERY_SERVICE_MAX_PAGE_SIZE,
                ...(pageToken && { page_token: pageToken }),
              }),
            { failOnPartial: true }
          );
          for (const meeting of meetings) {
            const next = this.nextUpcomingStart(meeting, nowMs);
            if (!meeting.project_uid || !next) {
              continue;
            }
            const current = soonest.get(meeting.project_uid);
            if (!current || next.ms < current.ms) {
              soonest.set(meeting.project_uid, next);
            }
          }
        })
      );
    } catch (error) {
      logger.warning(req, operation, 'Meeting read failed; next meetings will be missing', { err: error });
      return new Map();
    }
    return new Map([...soonest].map(([uid, value]) => [uid, value.iso]));
  }
}

export const myFormationsService = new MyFormationsService();
