// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { MEETING_EXPORT_CONTENT_TYPES } from '@lfx-one/shared/constants';
import { MeetingExportDocumentKind } from '@lfx-one/shared/interfaces';
import { isMeetingExportServerFormat, sanitizeMeetingExportMeta } from '@lfx-one/shared/utils';
import { NextFunction, Request, Response } from 'express';

import { ServiceValidationError } from '../errors';
import { contentDispositionAttachment } from '../helpers/content-disposition.helper';
import { getStringQueryParam, validateUidParameter } from '../helpers/validation.helper';
import { logger } from '../services/logger.service';
import { MeetingExportService } from '../services/meeting-export.service';

/** PDF and DOCX downloads of a past meeting's transcript and AI summary. */
export class PastMeetingExportController {
  private meetingExportService: MeetingExportService = new MeetingExportService();

  /** GET /past-meetings/:uid/transcript/export/:format */
  public async exportTranscript(req: Request, res: Response, next: NextFunction): Promise<void> {
    await this.export(req, res, next, 'transcript');
  }

  /** GET /past-meetings/:uid/summary/export/:format */
  public async exportSummary(req: Request, res: Response, next: NextFunction): Promise<void> {
    await this.export(req, res, next, 'summary');
  }

  private async export(req: Request, res: Response, next: NextFunction, kind: MeetingExportDocumentKind): Promise<void> {
    const { uid, format } = req.params;
    const operation = `export_past_meeting_${kind}`;
    const startTime = logger.startOperation(req, operation, { past_meeting_id: uid, format });

    try {
      if (!validateUidParameter(uid, req, next, { operation, service: 'past_meeting_export_controller' })) return;
      if (!isMeetingExportServerFormat(format)) {
        throw ServiceValidationError.forField('format', 'format must be pdf or docx', { operation, service: 'past_meeting_export_controller', path: req.path });
      }

      const meta = sanitizeMeetingExportMeta(getStringQueryParam(req, 'meta'));
      const { file, fileName } = await this.meetingExportService.buildExportFile(req, uid, kind, format, meta);

      logger.success(req, operation, startTime, { past_meeting_id: uid, format, bytes: file.length });

      res.setHeader('Content-Type', MEETING_EXPORT_CONTENT_TYPES[format]);
      res.setHeader('Content-Disposition', contentDispositionAttachment(fileName));
      res.setHeader('Content-Length', file.length);
      res.setHeader('Cache-Control', 'no-store');
      res.send(file);
    } catch (error) {
      next(error);
    }
  }
}
