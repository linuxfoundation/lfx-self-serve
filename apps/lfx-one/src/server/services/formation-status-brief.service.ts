// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { FORMATION_TEAM_REQUIRED_CODE } from '@lfx-one/shared/constants';
import type { Committee, FormationStatusBriefResponse, FormationStatusCommitteeState, ProjectSettings, WeeklyBrief } from '@lfx-one/shared/interfaces';
import { Request } from 'express';

import { AuthorizationError } from '../errors';
import { assertCommitteeRead } from '../helpers/committee-read-access.helper';
import { checkFormationTeamMembership } from '../helpers/formation-team.helper';
import { AccessCheckService } from './access-check.service';
import { CommitteeService } from './committee.service';
import { logger } from './logger.service';
import { MicroserviceProxyService } from './microservice-proxy.service';
import { NewsletterService } from './newsletter.service';
import { buildWeeklyBriefShareSubject, WeeklyBriefService } from './weekly-brief.service';

/**
 * The Formation status card (#7896): the current weekly brief of the project's formation committee with its action items. Read only; it
 * never generates, saves or shares a brief. Formation team only, checked before any upstream read, and the brief itself stays behind the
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
      return { committee_state: state, committee: null, can_edit_group: false, brief: null, action_items: [] };
    }

    await assertCommitteeRead(req, committee.uid, operation);
    const [brief, actionItems, canEdit] = await Promise.all([
      this.weeklyBriefService.getBriefOnly(req, committee.uid),
      this.weeklyBriefService.getActionItems(req, committee.uid),
      this.accessCheckService.checkSingleAccess(req, { resource: 'committee', id: committee.uid, access: 'writer' }),
    ]);
    const emailedAt = brief?.brief_text ? await this.findEmailedAt(req, committee, brief) : null;

    logger.debug(req, operation, 'Read formation status brief', { committee_id: committee.uid, committee_state: state, state: brief?.state });
    return {
      committee_state: state,
      committee: { uid: committee.uid, name: (committee.display_name || committee.name || committee.uid).trim() },
      can_edit_group: canEdit,
      brief: brief
        ? {
            state: brief.state,
            error_reason: brief.error_reason,
            brief_text: brief.brief_text,
            window_start: brief.window_start,
            window_end: brief.window_end,
            updated_at: brief.updated_at,
            private_source_present: brief.private_source_present,
          }
        : null,
      ...(emailedAt !== undefined && { emailed_at: emailedAt }),
      action_items: actionItems.items,
    };
  }

  /** The marked formation committee, else the only one. A marker that names no committee of this project counts as unmarked. */
  private async pickCommittee(req: Request, projectUid: string): Promise<{ state: FormationStatusCommitteeState; committee: Committee | null }> {
    // The settings read is direct, not the search index, so a committee picked a moment ago is used at once.
    const [settings, committees] = await Promise.all([
      this.microserviceProxy.proxyRequest<Partial<ProjectSettings>>(req, 'LFX_V2_SERVICE', `/projects/${projectUid}/settings`, 'GET'),
      this.committeeService.getCommittees(req, { tags: `project_uid:${projectUid}` }, { skipMailingListEnrichment: true, requireComplete: true }),
    ]);

    const markedUid = settings?.formation_committee_uid?.trim();
    const marked = committees.find((committee) => committee.uid === markedUid);
    if (marked) return { state: 'marked', committee: marked };
    if (committees.length === 1) return { state: 'only', committee: committees[0] };
    return { state: committees.length ? 'choose' : 'none', committee: null };
  }

  /**
   * A brief carries no shared flag, so an email share is found by the newsletter it created: the same subject `shareBrief` sends. A failed
   * lookup returns `undefined` (unknown) rather than claiming the brief was never sent.
   */
  private async findEmailedAt(req: Request, committee: Committee, brief: WeeklyBrief): Promise<string | null | undefined> {
    try {
      const subject = buildWeeklyBriefShareSubject(committee.name, brief);
      const newsletters = await this.newsletterService.listCommitteeNewsletters(req, committee.uid);
      return newsletters.find((newsletter) => newsletter.subject === subject)?.sent_at ?? null;
    } catch (error) {
      logger.warning(req, 'get_formation_status_brief', 'Could not check whether the brief was emailed', { committee_id: committee.uid, err: error });
      return undefined;
    }
  }
}

export const formationStatusBriefService = new FormationStatusBriefService();
