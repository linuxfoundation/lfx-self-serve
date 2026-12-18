// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import {
  CDP_COMPANY_ERROR_CODES,
  CDP_COMPANY_ID_PATTERN,
  CDP_OVERVIEW_COMPANY_LOCALS_KEY,
  CDP_VIEW_OUTCOME_LOCALS_KEY,
  ORG_TRAINING_PEOPLE_VIEW,
  ORG_TRAINING_PEOPLE_VIEW_QUERY_PARAM,
} from '@lfx-one/shared/constants';
import type { CdpAccountPageKey, CdpCompanyErrorBody, CdpOverviewCompany } from '@lfx-one/shared/interfaces';
import type { NextFunction, Request, RequestHandler, Response } from 'express';

import { resolveCdpAudience } from '../helpers/cdp-audience.helper';
import { logCdpCompanyViewOnFinish } from '../helpers/cdp-company-view-log.helper';
import { getStringQueryParam } from '../helpers/validation.helper';
import { CdpCompanyService } from '../services/cdp-company.service';

const cdpCompanyService = new CdpCompanyService();

/**
 * Key resolver of the Company Lens endpoints a CDP company shares with an account (lfx-self-serve#2092): the Overview,
 * the Projects page, the People page and the Code Contributions page. Each is keyed by a company id the caller supplies, and the id's shape decides which company it
 * names and which check authorizes it:
 *
 * - an account id (or anything that is not a CDP id) is passed on untouched, to the route's own access check and its
 *   account handler, exactly as before;
 * - a CDP id (a lowercase crowd.dev UUID) is answered here: the caller must be in the CDP audience (LF staff, with a
 *   "view as" session outside), and the id a listed CDP company; then `handler` reads the CDP tables.
 *
 * The audience check runs before the id is resolved and before any cache or warehouse read. Outside the audience a CDP
 * id answers exactly what an unknown address answers (404 `NOT_FOUND`); an unverifiable check answers 503
 * `ROLE_GRANTS_UNAVAILABLE`; a CDP id that opens no page with counts answers 404. Every CDP answer is logged once as a
 * `cdp_company_view` of the section.
 */
function cdpKeyGate(
  readKey: (req: Request) => string | undefined,
  section: CdpAccountPageKey | ((req: Request) => CdpAccountPageKey),
  handler: RequestHandler
): RequestHandler {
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

      logCdpCompanyViewOnFinish(req, res, key, typeof section === 'function' ? section(req) : section);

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
  return cdpKeyGate((req) => getStringQueryParam(req, 'accountId'), 'overview', handler);
}

/** The resolver for `/api/orgs/:orgUid/lens/*` Overview rows, keyed by the `:orgUid` path parameter. */
export function cdpOverviewByOrgUidParam(handler: RequestHandler): RequestHandler {
  return cdpKeyGate((req) => req.params['orgUid'], 'overview', handler);
}

/** The resolver for `/api/orgs/:orgUid/lens/projects`, the Projects page, keyed by the `:orgUid` path parameter. */
export function cdpProjectsByOrgUidParam(handler: RequestHandler): RequestHandler {
  return cdpKeyGate((req) => req.params['orgUid'], 'projects', handler);
}

/** The resolver for `/api/orgs/:orgUid/lens/people/*` and the Trainees tab's training reads, the People page, keyed by the `:orgUid` path parameter. */
export function cdpPeopleByOrgUidParam(handler: RequestHandler): RequestHandler {
  return cdpKeyGate((req) => req.params['orgUid'], 'people', handler);
}

/** The resolver for `/api/orgs/:orgUid/lens/contributions`, the Code Contributions page, keyed by the `:orgUid` path parameter. */
export function cdpContributionsByOrgUidParam(handler: RequestHandler): RequestHandler {
  return cdpKeyGate((req) => req.params['orgUid'], 'contributions', handler);
}

/**
 * The resolver for `/api/orgs/:orgUid/lens/training/stats`, read by the Overview tile and by the People → Trainees cards:
 * the Trainees tab asks for its people-list view (`?view=people`), anything else is the Overview's read.
 */
export function cdpTrainingStatsByOrgUidParam(overview: RequestHandler, people: RequestHandler): RequestHandler {
  const isPeopleView = (req: Request): boolean => getStringQueryParam(req, ORG_TRAINING_PEOPLE_VIEW_QUERY_PARAM) === ORG_TRAINING_PEOPLE_VIEW;
  return cdpKeyGate(
    (req) => req.params['orgUid'],
    (req) => (isPeopleView(req) ? 'people' : 'overview'),
    (req, res, next) => (isPeopleView(req) ? people : overview)(req, res, next)
  );
}

/** The CDP company the key resolver admitted for this request (Overview, Projects, People or Code Contributions). Throws when the resolver did not run: a handler is never reached without it. */
export function cdpOverviewCompanyOf(res: Response): CdpOverviewCompany {
  const company = res.locals[CDP_OVERVIEW_COMPANY_LOCALS_KEY] as CdpOverviewCompany | undefined;
  if (!company) {
    throw new Error('CDP handler reached without the CDP key resolver');
  }
  return company;
}
