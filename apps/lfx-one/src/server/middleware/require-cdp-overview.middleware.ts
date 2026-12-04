// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { CDP_COMPANY_ERROR_CODES, CDP_COMPANY_ID_PATTERN, CDP_OVERVIEW_COMPANY_LOCALS_KEY, CDP_VIEW_OUTCOME_LOCALS_KEY } from '@lfx-one/shared/constants';
import type { CdpCompanyErrorBody, CdpOverviewCompany, CdpSectionKey } from '@lfx-one/shared/interfaces';
import type { NextFunction, Request, RequestHandler, Response } from 'express';

import { resolveCdpAudience } from '../helpers/cdp-audience.helper';
import { logCdpCompanyViewOnFinish } from '../helpers/cdp-company-view-log.helper';
import { isServerFeatureEnabled, ServerFeatureFlag } from '../helpers/server-feature-flag.helper';
import { getStringQueryParam } from '../helpers/validation.helper';
import { CdpCompanyService } from '../services/cdp-company.service';

const cdpCompanyService = new CdpCompanyService();

/** What a key resolver serves a CDP id: the section its view is logged as, and the server flag that switches it on. */
interface CdpKeyResolverSection {
  section: Extract<CdpSectionKey, 'overview' | 'projects'>;
  flag: ServerFeatureFlag;
}

const CDP_OVERVIEW: CdpKeyResolverSection = { section: 'overview', flag: ServerFeatureFlag.OrgLensCdpOverview };
const CDP_PROJECTS: CdpKeyResolverSection = { section: 'projects', flag: ServerFeatureFlag.OrgLensCdpProjects };

/**
 * Key resolver of the Company Lens endpoints a CDP company shares with an account (lfx-self-serve#2092): the Overview
 * and the Projects page. Each is keyed by a company id the caller supplies, and the id's shape decides which company it
 * names and which check authorizes it:
 *
 * - an account id (or anything that is not a CDP id) is passed on untouched, to the route's own access check and its
 *   account handler, exactly as before;
 * - a CDP id (a lowercase crowd.dev UUID) is answered here: the caller must be in the CDP audience (LF staff, with a
 *   "view as" session outside), and the id a listed CDP company; then `handler` reads the CDP tables.
 *
 * The audience check runs before the id is resolved and before any cache or warehouse read. While the section's flag
 * (`LFX_ORG_LENS_CDP_OVERVIEW`, `LFX_ORG_LENS_CDP_PROJECTS`) is off, a CDP id in the audience gets 403
 * `SECTION_OFF_BY_DESIGN`. Outside the audience a CDP id answers exactly what an unknown address answers (404
 * `NOT_FOUND`); an unverifiable check answers 503 `ROLE_GRANTS_UNAVAILABLE`; a CDP id that opens no page with counts
 * answers 404. Every CDP answer is logged once as a `cdp_company_view` of the section.
 */
function cdpKeyGate(readKey: (req: Request) => string | undefined, { section, flag }: CdpKeyResolverSection, handler: RequestHandler): RequestHandler {
  // Named so the router specs can prove every shared route runs this resolver first.
  return async function cdpCompanyKeyResolver(req: Request, res: Response, next: NextFunction): Promise<void> {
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

      logCdpCompanyViewOnFinish(req, res, key, section);
      if (!isServerFeatureEnabled(flag)) {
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
  return cdpKeyGate((req) => getStringQueryParam(req, 'accountId'), CDP_OVERVIEW, handler);
}

/** The resolver for `/api/orgs/:orgUid/lens/*` Overview rows, keyed by the `:orgUid` path parameter. */
export function cdpOverviewByOrgUidParam(handler: RequestHandler): RequestHandler {
  return cdpKeyGate((req) => req.params['orgUid'], CDP_OVERVIEW, handler);
}

/** The resolver for `/api/orgs/:orgUid/lens/projects`, the Projects page, keyed by the `:orgUid` path parameter. */
export function cdpProjectsByOrgUidParam(handler: RequestHandler): RequestHandler {
  return cdpKeyGate((req) => req.params['orgUid'], CDP_PROJECTS, handler);
}

/** The CDP company the key resolver admitted for this request (Overview or Projects). Throws when the resolver did not run: a handler is never reached without it. */
export function cdpOverviewCompanyOf(res: Response): CdpOverviewCompany {
  const company = res.locals[CDP_OVERVIEW_COMPANY_LOCALS_KEY] as CdpOverviewCompany | undefined;
  if (!company) {
    throw new Error('CDP handler reached without the CDP key resolver');
  }
  return company;
}
