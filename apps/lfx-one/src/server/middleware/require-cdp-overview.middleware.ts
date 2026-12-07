// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { CDP_COMPANY_ERROR_CODES, CDP_COMPANY_ID_PATTERN, CDP_OVERVIEW_COMPANY_LOCALS_KEY, CDP_VIEW_OUTCOME_LOCALS_KEY } from '@lfx-one/shared/constants';
import type { CdpCompanyErrorBody, CdpOverviewCompany } from '@lfx-one/shared/interfaces';
import type { NextFunction, Request, RequestHandler, Response } from 'express';

import { resolveCdpAudience } from '../helpers/cdp-audience.helper';
import { logCdpCompanyViewOnFinish } from '../helpers/cdp-company-view-log.helper';
import { isServerFeatureEnabled, ServerFeatureFlag } from '../helpers/server-feature-flag.helper';
import { getStringQueryParam } from '../helpers/validation.helper';
import { CdpCompanyService } from '../services/cdp-company.service';

const cdpCompanyService = new CdpCompanyService();

/**
 * Key resolver of the Company Lens Overview endpoints (lfx-self-serve#2092). The Overview is keyed by a company id
 * the caller supplies, and the id's shape decides which company it names and which check authorizes it:
 *
 * - an account id (or anything that is not a CDP id) is passed on untouched, to the route's own access check and its
 *   account handler, exactly as before;
 * - a CDP id (a lowercase crowd.dev UUID) is answered here: the caller must be in the CDP audience (LF staff, with a
 *   "view as" session outside), and the id a listed CDP company; then `handler` reads the CDP tables.
 *
 * The audience check runs before the id is resolved and before any cache or warehouse read. While the CDP Overview
 * flag (`LFX_ORG_LENS_CDP_OVERVIEW`) is off, a CDP id in the audience gets 403 `SECTION_OFF_BY_DESIGN`. Outside the audience a
 * CDP id answers exactly what an unknown address answers (404 `NOT_FOUND`); an unverifiable check answers 503
 * `ROLE_GRANTS_UNAVAILABLE`; a CDP id that opens no page with counts answers 404. Every CDP answer is logged once as a
 * `cdp_company_view` of the `overview`.
 */
function cdpOverviewGate(readKey: (req: Request) => string | undefined, handler: RequestHandler): RequestHandler {
  // Named so the router specs can prove every Overview route runs this resolver first.
  return async function cdpOverviewKeyResolver(req: Request, res: Response, next: NextFunction): Promise<void> {
    const key = readKey(req);
    if (typeof key !== 'string' || !CDP_COMPANY_ID_PATTERN.test(key)) {
      next();
      return;
    }

    try {
      res.setHeader('Cache-Control', 'private, no-store');
      const audience = await resolveCdpAudience(req);
      if (audience.status === 'unverifiable') {
        res.status(503).json({ code: CDP_COMPANY_ERROR_CODES.ROLE_GRANTS_UNAVAILABLE } satisfies CdpCompanyErrorBody);
        return;
      }
      if (audience.status !== 'in') {
        res.status(404).json({ code: CDP_COMPANY_ERROR_CODES.NOT_FOUND } satisfies CdpCompanyErrorBody);
        return;
      }

      logCdpCompanyViewOnFinish(req, res, key, 'overview');
      if (!isServerFeatureEnabled(ServerFeatureFlag.OrgLensCdpOverview)) {
        res.locals[CDP_VIEW_OUTCOME_LOCALS_KEY] = 'off_by_design';
        res.status(403).json({ code: CDP_COMPANY_ERROR_CODES.SECTION_OFF_BY_DESIGN } satisfies CdpCompanyErrorBody);
        return;
      }

      const company = await cdpCompanyService.getOverviewCompany(req, key);
      if (!company.ok) {
        // The handler records its own outcome when it answers, so a handler that throws is logged as `error`.
        res.locals[CDP_VIEW_OUTCOME_LOCALS_KEY] = company.outcome;
        res.status(company.status).json({ code: company.code } satisfies CdpCompanyErrorBody);
        return;
      }

      res.locals[CDP_OVERVIEW_COMPANY_LOCALS_KEY] = company.value;
      await handler(req, res, next);
    } catch (error) {
      next(error);
    }
  };
}

/** The resolver for `/api/analytics/org-*` Overview rows, keyed by the `accountId` query parameter. */
export function cdpOverviewByAccountIdParam(handler: RequestHandler): RequestHandler {
  return cdpOverviewGate((req) => getStringQueryParam(req, 'accountId'), handler);
}

/** The resolver for `/api/orgs/:orgUid/lens/*` Overview rows, keyed by the `:orgUid` path parameter. */
export function cdpOverviewByOrgUidParam(handler: RequestHandler): RequestHandler {
  return cdpOverviewGate((req) => req.params['orgUid'], handler);
}

/** The CDP company the resolver admitted for this request. Throws when the resolver did not run: a handler is never reached without it. */
export function cdpOverviewCompanyOf(res: Response): CdpOverviewCompany {
  const company = res.locals[CDP_OVERVIEW_COMPANY_LOCALS_KEY] as CdpOverviewCompany | undefined;
  if (!company) {
    throw new Error('CDP Overview handler reached without the Overview key resolver');
  }
  return company;
}
