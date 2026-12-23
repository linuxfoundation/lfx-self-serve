// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { ORG_OVERVIEW_COMPANY_QUERY_PARAM, ORG_OVERVIEW_ROLL_UP_SCOPE_LOCALS_KEY } from '@lfx-one/shared/constants';
import type { OrgLensRollUpScope, OrgOverviewFamilyScope } from '@lfx-one/shared/interfaces';
import { isOrgRollUpSegment } from '@lfx-one/shared/utils/org-lens-url.utils';
import type { NextFunction, Request, RequestHandler, Response } from 'express';

import { ServiceValidationError } from '../errors';
import { resolveOrgLensRollUp } from '../helpers/org-lens-roll-up.helper';
import { getStrictStringQueryParam } from '../helpers/strict-query-param.helper';
import { getStringQueryParam } from '../helpers/validation.helper';

const OPERATION = 'require_overview_roll_up';

export function overviewRollUpByAccountIdParam(handler?: RequestHandler): RequestHandler {
  return async function overviewRollUpKeyResolver(req: Request, res: Response, next: NextFunction): Promise<void> {
    const key = getStringQueryParam(req, 'accountId');
    if (!key || !isOrgRollUpSegment(key)) {
      next();
      return;
    }

    try {
      const rollUp = await resolveOrgLensRollUp(req, key, OPERATION);
      const company = getStrictStringQueryParam(req, ORG_OVERVIEW_COMPANY_QUERY_PARAM, OPERATION);
      if (company !== undefined && !rollUp.members.some((member) => member.accountId === company)) {
        throw ServiceValidationError.forField(ORG_OVERVIEW_COMPANY_QUERY_PARAM, 'company must be an organization in this roll-up', { operation: OPERATION });
      }
      if (!handler) {
        throw ServiceValidationError.forField('accountId', 'This figure is not available for a family roll-up', { operation: OPERATION });
      }

      res.locals[ORG_OVERVIEW_ROLL_UP_SCOPE_LOCALS_KEY] = overviewFamilyScope(rollUp, company);
      res.setHeader('Cache-Control', 'no-store');
      await handler(req, res, next);
    } catch (error) {
      next(error);
    }
  };
}

export function overviewFamilyScopeOf(res: Response): OrgOverviewFamilyScope {
  const scope = res.locals[ORG_OVERVIEW_ROLL_UP_SCOPE_LOCALS_KEY] as OrgOverviewFamilyScope | undefined;
  if (!scope) {
    throw new Error('Overview family handler reached without the roll-up resolver');
  }
  return scope;
}

function overviewFamilyScope(rollUp: OrgLensRollUpScope, company: string | undefined): OrgOverviewFamilyScope {
  const organizations = [...rollUp.members].sort((a, b) => a.name.localeCompare(b.name) || a.accountId.localeCompare(b.accountId));
  return {
    rollUpKey: rollUp.rollUpKey,
    members: company === undefined ? organizations : organizations.filter((member) => member.accountId === company),
    organizations,
    coverage: { complete: rollUp.complete, excludedCount: rollUp.excludedCount },
  };
}
