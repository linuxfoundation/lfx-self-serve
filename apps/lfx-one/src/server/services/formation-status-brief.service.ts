// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { FORMATION_TEAM_REQUIRED_CODE } from '@lfx-one/shared/constants';
import type { Committee, FormationStatusBriefResponse, FormationStatusCommitteeState, ProjectSettings, WeeklyBrief } from '@lfx-one/shared/interfaces';
import { Request } from 'express';

import { AuthorizationError } from '../errors';
import { assertCommitteeRead } from '../helpers/committee-read-access.helper';
import { checkFormationTeamMembership } from '../helpers/formation-team.helper';
import { isImpersonating, resolveRealAccessToken } from '../utils/auth-helper';
import { AccessCheckService } from './access-check.service';
import { CommitteeService } from './committee.service';
import { logger } from './logger.service';
import { MicroserviceProxyService } from './microservice-proxy.service';
import { NewsletterService } from './newsletter.service';
import { buildWeeklyBriefShareSubject, WeeklyBriefService } from './weekly-brief.service';

/**
 * The Formation status card (#7896): the current weekly brief of the project's formation committee. This read never generates, saves
 * or shares a brief; the card calls the group's own brief endpoints for that. The status line and action items are likewise left to
 * the card's own calls, so their AI extraction never holds the brief back. Formation team only, checked before any upstream read, and the brief itself stays behind the
 * same committee read gate as the group page's brief endpoints.
 */
export class FormationStatusBriefService {
  private readonly accessCheckService = new AccessCheckService();
  private readonly committeeService = new CommitteeService();
  private readonly microserviceProxy = new MicroserviceProxyService();
  private readonly newsletterService = new NewsletterService();
  private readonly weeklyBriefService = new WeeklyBriefService();

  /** `GET /api/formations/:projectUid/status-brief`. */
  public async getStatusBrief(req: Request, projectUid: string): Promise<FormationStatusBriefResponse> {
    const operation = 'get_formation_status_brief';

    if (!(await checkFormationTeamMembership(this.accessCheckService, req))) {
      throw new AuthorizationError('Only the formation team can see the formation status.', {
        operation,
        service: 'formation_status_brief',
        code: FORMATION_TEAM_REQUIRED_CODE,
      });
    }

    const { state, committee } = await this.pickCommittee(req, projectUid);
    if (!committee) {
      return { committee_state: state, committee: null, can_edit_group: false, can_share: false, has_mailing_list: null, throttle: null, brief: null };
    }

    await assertCommitteeRead(req, committee.uid, operation);
    const [{ brief, throttle }, canEdit] = await Promise.all([
      this.weeklyBriefService.getBriefAndThrottle(req, committee.uid),
      this.accessCheckService.checkSingleAccess(req, { resource: 'committee', id: committee.uid, access: 'writer' }),
    ]);
    const [emailedAt, share] = await Promise.all([
      brief?.brief_text ? this.findEmailedAt(req, committee, brief) : Promise.resolve(null),
      canEdit ? this.readShareAccess(req, committee) : Promise.resolve({ can_share: false, has_mailing_list: null }),
    ]);

    logger.debug(req, operation, 'Read formation status brief', { committee_id: committee.uid, committee_state: state, state: brief?.state });
    return {
      committee_state: state,
      committee: { uid: committee.uid, name: (committee.display_name || committee.name || committee.uid).trim() },
      can_edit_group: canEdit,
      ...share,
      throttle: canEdit ? throttle : null,
      brief: brief
        ? {
            state: brief.state,
            error_reason: brief.error_reason,
            brief_text: brief.brief_text,
            window_start: brief.window_start,
            window_end: brief.window_end,
            updated_at: brief.updated_at,
            private_source_present: brief.private_source_present,
            revision: brief.revision,
            source_kinds: [...new Set((brief.source_refs ?? []).map((ref) => ref.kind))],
          }
        : null,
      ...(emailedAt !== undefined && { emailed_at: emailedAt }),
    };
  }

  /** The marked formation committee, else the only one. A marker that names no committee of this project counts as unmarked. */
  private async pickCommittee(req: Request, projectUid: string): Promise<{ state: FormationStatusCommitteeState; committee: Committee | null }> {
    // The settings read is direct, not the search index, so a committee picked a moment ago is used at once.
    let settingsError: unknown;
    const [settings, committees] = await Promise.all([
      this.microserviceProxy
        .proxyRequest<Partial<ProjectSettings>>(req, 'LFX_V2_SERVICE', `/projects/${projectUid}/settings`, 'GET')
        .catch((error: unknown) => {
          settingsError = error;
          return null;
        }),
      this.committeeService.getCommittees(req, { tags: `project_uid:${projectUid}` }, { skipMailingListEnrichment: true, requireComplete: true }),
    ]);

    // With one committee or none the marker cannot change the answer, so an unreadable settings document only matters with several.
    if (settingsError) {
      if (committees.length > 1) throw settingsError;
      logger.warning(req, 'get_formation_status_brief', 'Could not read the project settings; no committee choice depends on them', {
        project_uid: projectUid,
        err: settingsError,
      });
    }

    const markedUid = settings?.formation_committee_uid?.trim();
    const marked = committees.find((committee) => committee.uid === markedUid);
    if (marked) return { state: 'marked', committee: marked };
    if (committees.length === 1) return { state: 'only', committee: committees[0] };
    return { state: committees.length ? 'choose' : 'none', committee: null };
  }

  /**
   * What the group page checks before offering Email: a writer of the committee's project, and a mailing list. Only a hint for
   * the button; the share endpoint checks both again. While impersonating, the writer check uses the real caller's token, as
   * `shareBrief` does.
   */
  private async readShareAccess(req: Request, committee: Committee): Promise<{ can_share: boolean; has_mailing_list: boolean | null }> {
    const [canShare, hasMailingList] = await Promise.all([
      this.canShareToProject(req, committee.project_uid),
      this.committeeService.hasMailingListStrict(req, committee.uid).catch((error: unknown) => {
        logger.warning(req, 'get_formation_status_brief', 'Could not check for a mailing list', { committee_id: committee.uid, err: error });
        return null;
      }),
    ]);
    return { can_share: canShare, has_mailing_list: hasMailingList };
  }

  private async canShareToProject(req: Request, projectUid: string): Promise<boolean> {
    const access = { resource: 'project', id: projectUid, access: 'writer_guard' } as const;
    if (!isImpersonating(req)) return this.accessCheckService.checkSingleAccess(req, access);

    const realToken = await resolveRealAccessToken(req);
    return realToken ? this.accessCheckService.checkSingleAccess(req, access, { bearerToken: realToken }) : false;
  }

  /**
   * A brief carries no shared flag, so an email share is found by the newsletter it created: the same subject `shareBrief` sends. A failed
   * lookup returns `undefined` (unknown) rather than claiming the brief was never sent.
   */
  private async findEmailedAt(req: Request, committee: Committee, brief: WeeklyBrief): Promise<string | null | undefined> {
    try {
      const subject = buildWeeklyBriefShareSubject(committee.name, brief);
      // A share carries its week in the subject, so none can be older than the week's start.
      const share = await this.newsletterService.findCommitteeNewsletter(req, committee.uid, subject, brief.window_start);
      return share?.sent_at ?? null;
    } catch (error) {
      logger.warning(req, 'get_formation_status_brief', 'Could not check whether the brief was emailed', { committee_id: committee.uid, err: error });
      return undefined;
    }
  }
}

export const formationStatusBriefService = new FormationStatusBriefService();
