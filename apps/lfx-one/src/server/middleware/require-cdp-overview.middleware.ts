// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import {
  CDP_COMPANY_ERROR_CODES,
  CDP_COMPANY_ID_PATTERN,
  CDP_OVERVIEW_COMPANY_LOCALS_KEY,
  CDP_VIEW_OUTCOME_LOCALS_KEY,
  ORG_TRAINING_PAGE_VIEW,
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
 * the Projects, People, Code Contributions, Company Profile, Events, Training & Certification, Meetings and Groups
 * pages. Each is keyed by a company id the caller supplies, and the id's shape decides which company it names and which
 * check authorizes it:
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

/** The resolver for `/api/orgs/uid/:uid` and `/api/orgs/uid/:uid/addresses`, the Company Profile reads, keyed by the `:uid` path parameter. */
export function cdpProfileByUidParam(handler: RequestHandler): RequestHandler {
  return cdpKeyGate((req) => req.params['uid'], 'profile', handler);
}

/** The resolver for the Events page reads, keyed by the `:accountId` or `:orgUid` path parameter its route names. */
export function cdpEventsByParam(param: 'accountId' | 'orgUid', handler: RequestHandler): RequestHandler {
  return cdpKeyGate((req) => req.params[param], 'events', handler);
}

/** The resolver for `/api/orgs/:orgUid/lens/meetings/kpi`, the Meetings page's headline counts, keyed by the `:orgUid` path parameter. */
export function cdpMeetingsKpiByOrgUidParam(handler: RequestHandler): RequestHandler {
  return cdpKeyGate((req) => req.params['orgUid'], 'meetings', handler);
}

/** The resolver for `/api/orgs/:orgUid/lens/meetings/spend`, the Meetings page's breakdowns, keyed by the `:orgUid` path parameter. */
export function cdpMeetingsSpendByOrgUidParam(handler: RequestHandler): RequestHandler {
  return cdpKeyGate((req) => req.params['orgUid'], 'meetings', handler);
}

/** The resolver for `/api/orgs/:orgUid/lens/meetings/influence`, the Meetings page's influence rows, keyed by the `:orgUid` path parameter. */
export function cdpMeetingsInfluenceByOrgUidParam(handler: RequestHandler): RequestHandler {
  return cdpKeyGate((req) => req.params['orgUid'], 'meetings', handler);
}

/** The resolver for `/api/orgs/:orgUid/lens/groups`, the Groups page, keyed by the `:orgUid` path parameter. */
export function cdpGroupsByOrgUidParam(handler: RequestHandler): RequestHandler {
  return cdpKeyGate((req) => req.params['orgUid'], 'groups', handler);
}

/** The page a CDP training read comes from: People → Trainees (`?view=people`), Training & Certification (`?view=training`), else the Overview. */
function cdpTrainingView(req: Request): Extract<CdpAccountPageKey, 'people' | 'training' | 'overview'> {
  const view = getStringQueryParam(req, ORG_TRAINING_PEOPLE_VIEW_QUERY_PARAM);
  if (view === ORG_TRAINING_PEOPLE_VIEW) return 'people';
  return view === ORG_TRAINING_PAGE_VIEW ? 'training' : 'overview';
}

/**
 * The resolver for `/api/orgs/:orgUid/lens/training/stats`, read by the Overview tile, the People → Trainees cards and the
 * Training & Certification page: the two pages ask for the people-list view (`?view=people`, `?view=training`), anything
 * else is the Overview's read.
 */
export function cdpTrainingStatsByOrgUidParam(overview: RequestHandler, page: RequestHandler): RequestHandler {
  return cdpKeyGate(
    (req) => req.params['orgUid'],
    cdpTrainingView,
    (req, res, next) => (cdpTrainingView(req) === 'overview' ? overview : page)(req, res, next)
  );
}

/** The resolver for the other `/api/orgs/:orgUid/lens/training/*` reads: People → Trainees asks with `?view=people`, the Training & Certification page without. */
export function cdpTrainingByOrgUidParam(handler: RequestHandler): RequestHandler {
  return cdpKeyGate(
    (req) => req.params['orgUid'],
    (req) => (cdpTrainingView(req) === 'people' ? 'people' : 'training'),
    handler
  );
}

/** The CDP company the key resolver admitted for this request (any of the pages above). Throws when the resolver did not run: a handler is never reached without it. */
export function cdpOverviewCompanyOf(res: Response): CdpOverviewCompany {
  const company = res.locals[CDP_OVERVIEW_COMPANY_LOCALS_KEY] as CdpOverviewCompany | undefined;
  if (!company) {
    throw new Error('CDP handler reached without the CDP key resolver');
  }
  return company;
}
