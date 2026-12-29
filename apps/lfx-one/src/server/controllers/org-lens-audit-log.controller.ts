// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import type { OrgAuditLogQuery, OrgAuditLogScope } from '@lfx-one/shared/interfaces';
import { parseOrgAuditLogQuery } from '@lfx-one/shared/utils/org-audit-log-query.utils';
import { isOrgRollUpSegment } from '@lfx-one/shared/utils/org-lens-url.utils';
import { NextFunction, Request, Response } from 'express';

import { ServiceValidationError } from '../errors';
import { assertOrgLensRead } from '../helpers/org-lens-read-access.helper';
import { resolveOrgLensRollUp } from '../helpers/org-lens-roll-up.helper';
import { assertOrgUid } from '../helpers/org-uid.helper';
import { logger } from '../services/logger.service';
import { OrgLensAuditLogService } from '../services/org-lens-audit-log.service';

export class OrgLensAuditLogController {
  private readonly service: OrgLensAuditLogService;

  public constructor() {
    this.service = new OrgLensAuditLogService();
  }

  public async getAuditLog(req: Request, res: Response, next: NextFunction): Promise<void> {
    const orgUid = req.params['orgUid'];
    const operation = 'get_org_lens_audit_log';

    try {
      const scope = await this.resolveScope(req, orgUid, operation);
      const query = this.parseQuery(req, operation);
      const startTime = logger.startOperation(req, operation, {
        org_uid: orgUid,
        account_count: scope.accountIds.length,
        from: query.from,
        to: query.to,
        performed_by: query.performedBy,
        type_count: query.types.length,
        high_impact_only: query.highImpactOnly,
        has_search: query.search.length > 0,
        sort: query.sort,
        direction: query.direction,
        page: query.page,
        page_size: query.pageSize,
      });

      const response = await this.service.getAuditLog(req, scope, query, operation);

      logger.success(req, operation, startTime, {
        org_uid: orgUid,
        row_count: response.data.length,
        total: response.total,
      });

      res.setHeader('Cache-Control', 'no-store');
      res.json(response);
    } catch (error) {
      next(error);
    }
  }

  private async resolveScope(req: Request, orgUid: string | undefined, operation: string): Promise<OrgAuditLogScope> {
    if (typeof orgUid === 'string' && isOrgRollUpSegment(orgUid)) {
      const rollUp = await resolveOrgLensRollUp(req, orgUid, operation);
      return {
        accountIds: rollUp.members.map((member) => member.accountId),
        familyAccountId: rollUp.rootUid,
        complete: rollUp.complete,
        excludedCount: rollUp.excludedCount,
      };
    }
    assertOrgUid(orgUid, operation);
    await assertOrgLensRead(req, orgUid, operation, undefined, undefined, { employeeView: false });
    return { accountIds: [orgUid], familyAccountId: null, complete: true, excludedCount: 0 };
  }

  private parseQuery(req: Request, operation: string): OrgAuditLogQuery {
    const { query, error } = parseOrgAuditLogQuery(req.query, new Date());
    if (error || !query) {
      throw ServiceValidationError.forField(error?.field ?? 'query', error?.message ?? 'Invalid audit log query', { operation });
    }
    return query;
  }
}
