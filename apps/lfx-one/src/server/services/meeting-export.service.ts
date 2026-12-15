// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { MeetingExportBlock, MeetingExportKind, MeetingExportServerFormat, PastMeeting } from '@lfx-one/shared/interfaces';
import {
  formatTranscriptCueLine,
  getMeetingExportFilename,
  getMeetingExportTitle,
  firstValidTimestamp,
  getPastMeetingSummaryContent,
  isPastMeetingSummaryAwaitingApproval,
  parseTranscriptVtt,
  summaryMarkdownToBlocks,
} from '@lfx-one/shared/utils';
import { Request } from 'express';

import { ResourceNotFoundError } from '../errors';
import { renderMeetingExportDocx, renderMeetingExportPdf } from '../helpers/meeting-export.helper';
import { AccessCheckService } from './access-check.service';
import { logger } from './logger.service';
import { MeetingService } from './meeting.service';

/**
 * Builds PDF and DOCX files of a past meeting's transcript and AI summary.
 * @description Content is read with the viewer's own token, so the query service applies the meeting's artifact
 * visibility; an unapproved summary is additionally limited to its reviewers (organizers and hosts) here.
 */
export class MeetingExportService {
  private meetingService: MeetingService = new MeetingService();
  private accessCheckService: AccessCheckService = new AccessCheckService();

  public async buildExportFile(
    req: Request,
    uid: string,
    kind: MeetingExportKind,
    format: MeetingExportServerFormat,
    meta: string
  ): Promise<{ file: Buffer; fileName: string }> {
    const pastMeeting = await this.meetingService.getPastMeetingById(req, uid);
    const blocks = kind === 'transcript' ? await this.getTranscriptBlocks(req, uid) : await this.getSummaryBlocks(req, uid, pastMeeting);
    // Missing, hidden and not-yet-approved content all answer 404, so the response does not reveal which.
    if (blocks.length === 0) {
      throw new ResourceNotFoundError(`Past meeting ${kind}`, uid, { operation: `export_past_meeting_${kind}`, service: 'meeting_export_service' });
    }

    logger.debug(req, `export_past_meeting_${kind}`, 'Rendering export file', { past_meeting_id: uid, format, block_count: blocks.length });
    const content = { title: getMeetingExportTitle(pastMeeting.title, kind), meta, blocks };
    const file = format === 'pdf' ? await renderMeetingExportPdf(content) : await renderMeetingExportDocx(content);
    // Dated in the meeting's own time zone; UTC when the zone is unknown.
    const fileName = getMeetingExportFilename(
      firstValidTimestamp(pastMeeting.scheduled_start_time, pastMeeting.start_time),
      pastMeeting.title,
      kind,
      format,
      pastMeeting.timezone || 'UTC'
    );
    return { file, fileName };
  }

  private async getTranscriptBlocks(req: Request, uid: string): Promise<MeetingExportBlock[]> {
    const content = await this.meetingService.getPastMeetingTranscriptContent(req, uid);
    return parseTranscriptVtt(content?.content).map((cue) => ({ type: 'paragraph', text: formatTranscriptCueLine(cue) }));
  }

  private async getSummaryBlocks(req: Request, uid: string, pastMeeting: PastMeeting): Promise<MeetingExportBlock[]> {
    const summary = await this.meetingService.getPastMeetingSummary(req, uid);
    const access = isPastMeetingSummaryAwaitingApproval(summary) ? await this.resolveSummaryAccess(req, pastMeeting, uid) : null;
    const markdown = getPastMeetingSummaryContent(access, summary);
    return markdown ? summaryMarkdownToBlocks(markdown) : [];
  }

  /** Organizer and summary reviewer (organizer or host) on the occurrence key; null when unauthenticated or the check fails. */
  private async resolveSummaryAccess(
    req: Request,
    pastMeeting: PastMeeting,
    uid: string
  ): Promise<Pick<PastMeeting, 'organizer' | 'can_review_summary'> | null> {
    if (!req.oidc?.isAuthenticated()) return null;
    try {
      const [checked] = await this.accessCheckService.addPastMeetingSummaryAccessToResources(req, [
        { ...pastMeeting, id: pastMeeting.meeting_and_occurrence_id ?? uid },
      ]);
      return { organizer: checked.organizer ?? false, can_review_summary: checked.can_review_summary ?? false };
    } catch (error) {
      logger.warning(req, 'export_past_meeting_summary', 'Summary access check failed, treating the viewer as a non-reviewer', {
        past_meeting_id: uid,
        error: error instanceof Error ? error.message : 'Unknown error',
      });
      return null;
    }
  }
}
