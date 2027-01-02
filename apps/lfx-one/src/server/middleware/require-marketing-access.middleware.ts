// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { LF_FOUNDATION_ROOT_SLUG } from '@lfx-one/shared/constants';
import type { AccessCheckAccessType, PersonaType } from '@lfx-one/shared/interfaces';
import { NextFunction, Request, Response } from 'express';

import { AuthorizationError } from '../errors';
import { ServerFeatureFlag, isServerFeatureEnabled } from '../helpers/server-feature-flag.helper';
import { AccessCheckService } from '../services/access-check.service';
import { logger } from '../services/logger.service';
import { ProjectService } from '../services/project.service';
import { personaDetectionService } from '../utils/persona-helper';
import { requireExecutiveDirector } from './require-executive-director.middleware';

const ED: PersonaType = 'executive-director';

type MarketingAccessType = Extract<AccessCheckAccessType, 'marketing_auditor' | 'campaign_manager'>;

interface MarketingAccessMiddlewareOptions {
  allowLfStaff?: boolean;
  /**
   * For handlers that turn `LF_FOUNDATION_ROOT_SLUG` into a cross-foundation aggregate, a
   * project-scoped grant on that project must not stand in for the ROOT grant that actually
   * cascades to every foundation.
   */
  rootGrantOnlyForUmbrella?: boolean;
}

const accessCheckService = new AccessCheckService();
const projectService = new ProjectService();

/**
 * Marketing-ops FGA authorization for the Campaigns (`campaign_manager`) and marketing analytics
 * (`marketing_auditor`) routes. LFXV2-2235.
 *
 * While `ServerFeatureFlag.MarketingOpsFga` is OFF (the default), this delegates to
 * `requireExecutiveDirector`. Only three `analytics.route.ts` routes (`events-overview-summary`,
 * `event-roster`, `event-detail`) were already gated by `requireExecutiveDirector` before this
 * change, so flag-off preserves their prior behavior exactly. Every other route this middleware
 * now covers — the rest of `analytics.route.ts` (`email-ctr`, `social-reach`,
 * `keyword-performance`, `social-media`, `social-media/monthly`, `event-growth`, `brand-reach`,
 * `brand-health`, `revenue-impact`, `marketing-attribution`, plus the North Star rows
 * `member-retention`, `member-acquisition`, `engaged-community`, `flywheel-conversion` added later
 * under linuxfoundation/lfx-self-serve-ops#43) and all of `campaigns.route.ts` —
 * previously had **no** authorization middleware. For those, flag-off is an intentional
 * tightening: they now 403 any non-ED caller rather than admitting everyone. The kill switch
 * restores the ED-only baseline, not the pre-PR open baseline. This tightening is covered by the
 * flag-off describe block in this middleware's spec, which is route-agnostic and applies
 * identically here and in `campaigns.route.ts`. When
 * the flag is ON: a root writer passes a request that names no project, or one naming a project it
 * also holds `writer_guard` on (`global_writer` is withheld on some projects); otherwise it falls
 * through like any other caller. ED bypasses only for foundations it
 * actually holds the persona for (same scoping `requireExecutiveDirector` applies, checked
 * against `personaProjects`) — an ED out of scope for the requested slug is not hard-denied, it
 * falls through to the FGA checks below. LF Staff bypass the entire check only when `allowLfStaff`
 * is set to true in options; this allows shared endpoints (e.g. marketing analytics used by both
 * ED and LF Staff) to grant LF Staff access while keeping other endpoints ED/FGA-only. A caller
 * without ED/root status is authorized only via an actual FGA relation: either a ROOT grant that
 * cascades to every project (ROOT `marketing_auditor`) or a
 * grant scoped to the specific foundation/project the request names. ROOT `global_marketing_ops`
 * does not cascade, so it answers only a campaign request that names no project.
 *
 * Deliberately never a single all-or-nothing check: a caller can pass via ED persona OR root FGA
 * grant OR per-project FGA grant, and a transient failure on any one path denies only that path,
 * not the whole request. This is a direct response to the #1112 post-mortem, which found that PR
 * shipped a single async guard with no synchronous fast path — see the LFXV2-2231 gap-analysis
 * G2 finding.
 */
function createMarketingAccessMiddleware(
  access: MarketingAccessType,
  slugQueryParams: string[],
  operation: string,
  options: MarketingAccessMiddlewareOptions = {}
) {
  return async function requireMarketingAccess(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      // No marketing relation needed here — this call only wants isLFStaff/isRootWriter/personas
      // for the fast paths below. Requesting `access` would run the ROOT FGA probe unconditionally,
      // ahead of and independent of those fast paths, coupling their latency to FGA even for
      // callers a bypass would otherwise satisfy immediately. The actual relation check happens
      // later via checkRootMarketingAuditor/checkRootCampaignManager, once no bypass has applied.
      const result = await personaDetectionService.getPersonas(req, undefined, 'none');

      // LF Staff bypass (if enabled) works regardless of flag state — no need to evaluate ED/FGA paths
      if (options.allowLfStaff && result.isLFStaff) {
        next();
        return;
      }

      if (!isServerFeatureEnabled(ServerFeatureFlag.MarketingOpsFga)) {
        await requireExecutiveDirector(req, res, next);
        return;
      }
      // The two route files this middleware gates name the foundation/project differently
      // (`analytics.route.ts` reads `foundationSlug`, `campaign.controller.ts` reads `project`);
      // each caller lists its own primary param first purely for logging clarity — in practice a
      // request only ever sets one of the two, so the fallback order never has to arbitrate.
      const requestedSlug = slugQueryParams.map((param) => req.query[param]).find((value): value is string => typeof value === 'string' && value.length > 0);

      // The ROOT writer check admits `global_writer`, which is withheld on some projects, so a
      // request naming a project needs that project's `writer_guard` too. A root writer who fails
      // it is not denied here — it falls through to the ED/FGA paths like any other caller.
      if (result.isRootWriter && (!requestedSlug || (await personaDetectionService.checkProjectWriter(req, requestedSlug)))) {
        next();
        return;
      }

      // ED is scoped to the foundations it's actually held for (mirrors `requireExecutiveDirector`)
      // — an ED for foundation A must not read foundation B just by passing B's slug. A request
      // with no slug has nothing to scope against, so an ED passes unconditionally, matching the
      // unscoped-endpoint behavior in `requireExecutiveDirector`. An ED who IS out of scope for the
      // requested slug does not get hard-denied here: they fall through to the root/project FGA
      // checks below, preserving the "never a single all-or-nothing check" design (see file doc
      // comment) — a scoped-out ED can still pass via an actual FGA grant on that project.
      if (result.personas.includes(ED)) {
        const edSlugs = (result.personaProjects?.[ED] ?? []).map((project) => project.projectSlug);
        if (!requestedSlug || edSlugs.includes(requestedSlug)) {
          next();
          return;
        }
      }

      // `marketing_auditor` cascades (`from parent`), so a ROOT grant answers for every project.
      // `campaign_manager` does not: ROOT `global_marketing_ops` answers only an unscoped request,
      // and a request naming a project is answered by that project's own relation below.
      if (access === 'marketing_auditor' || !requestedSlug) {
        const hasRootAccess =
          access === 'marketing_auditor'
            ? await personaDetectionService.checkRootMarketingAuditor(req)
            : await personaDetectionService.checkRootCampaignManager(req);
        if (hasRootAccess) {
          next();
          return;
        }
      }

      // No slug to scope against — the route handler is responsible for rejecting a missing
      // required parameter. Without ED/root access there is nothing left to authorize on.
      if (!requestedSlug) {
        denyMarketingAccess(req, next, operation, access, 'no_slug');
        return;
      }

      if (options.rootGrantOnlyForUmbrella && requestedSlug.toLowerCase() === LF_FOUNDATION_ROOT_SLUG) {
        denyMarketingAccess(req, next, operation, access, 'umbrella_requires_root', requestedSlug);
        return;
      }

      const { uid, exists } = await projectService.getProjectIdBySlug(req, requestedSlug);
      if (!exists) {
        denyMarketingAccess(req, next, operation, access, 'project_not_found', requestedSlug);
        return;
      }

      const hasProjectAccess = await accessCheckService.checkSingleAccess(req, { resource: 'project', id: uid, access });
      if (hasProjectAccess) {
        next();
        return;
      }

      denyMarketingAccess(req, next, operation, access, 'no_grant', requestedSlug);
    } catch (error) {
      next(error);
    }
  };
}

type DenyReason = 'no_slug' | 'umbrella_requires_root' | 'project_not_found' | 'no_grant';

// `apiErrorHandler` logs every rejected request centrally (ADR 0002); this only adds the
// triage detail — which of the deny paths fired — that the generic error log can't carry.
function denyMarketingAccess(
  req: Request,
  next: NextFunction,
  operation: string,
  access: MarketingAccessType,
  reason: DenyReason,
  requestedSlug?: string
): void {
  logger.debug(req, operation, `Denying marketing-ops access (${access})`, {
    path: req.path,
    reason,
    requestedSlug,
  });

  next(
    new AuthorizationError(`${access} access required for this resource`, {
      operation,
      service: 'authorization',
      path: req.path,
      code: 'MARKETING_ACCESS_REQUIRED',
    })
  );
}

/** Marketing Impact and other read-only marketing analytics endpoints. */
export const requireMarketingAuditor = createMarketingAccessMiddleware('marketing_auditor', ['foundationSlug', 'project'], 'require_marketing_auditor');

/** Marketing analytics endpoints shared with LF Staff (Marketing Overview widget). */
export const requireMarketingAuditorOrLfStaff = createMarketingAccessMiddleware(
  'marketing_auditor',
  ['foundationSlug', 'project'],
  'require_marketing_auditor_or_lf_staff',
  { allowLfStaff: true }
);

/**
 * North Star foundation KPI endpoints: same audience as {@link requireMarketingAuditorOrLfStaff},
 * except the `tlf` umbrella (a cross-foundation aggregate) needs a ROOT `marketing_auditor` grant —
 * a project-scoped grant on `tlf` is refused. EDs scoped to `tlf`, LF Staff and root writers that
 * hold `writer_guard` on `tlf` are unaffected.
 */
export const requireNorthStarAccess = createMarketingAccessMiddleware('marketing_auditor', ['foundationSlug', 'project'], 'require_north_star_access', {
  allowLfStaff: true,
  rootGrantOnlyForUmbrella: true,
});

/** Campaigns endpoints — read and write. */
export const requireCampaignManager = createMarketingAccessMiddleware('campaign_manager', ['project', 'foundationSlug'], 'require_campaign_manager');

/**
 * Google account monitor only. With marketing FGA enabled, ROOT writers and ROOT `global_marketing_ops`
 * may reach the controller without an additional project grant, for the legacy (monitor cutover off)
 * arm, which reads the shared account across foundations and which the controller keeps root-only.
 * Other callers get the ordinary `requireCampaignManager` project check. On the campaign-service arm
 * the controller adds no root gate: campaign-service answers only the project's `campaign_manager`
 * holders, and a ROOT caller admitted here without that role gets its refusal as a 403 naming the role
 * (#4837). Flag-off keeps the existing ED-only baseline. Never use for project writes.
 */
export async function requireGoogleMonitorAccess(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    if (
      isServerFeatureEnabled(ServerFeatureFlag.MarketingOpsFga) &&
      ((await personaDetectionService.checkRootWriter(req)) || (await personaDetectionService.checkRootCampaignManager(req)))
    ) {
      next();
      return;
    }
    await requireCampaignManager(req, res, next);
  } catch (error) {
    next(error);
  }
}

/**
 * The guard of a Google Ads account read whose controller makes a strict check of `global_marketing_ops`
 * on the project, the one relation campaign-service answers the read on. With marketing FGA on, that check
 * is the whole gate: it is narrower than `campaign_manager` (`executive_director` or `global_marketing_ops`),
 * which also admits ROOT writers the controller refuses anyway. Running `requireCampaignManager` first would
 * answer an access-check outage with its uncoded `MARKETING_ACCESS_REQUIRED` 403, because its project check
 * is not strict, so the picker could never tell an outage (the controller's coded 503) from a refusal.
 * Flag-off keeps the ED-only baseline, then the controller's own check.
 */
async function deferToControllerMarketingOpsCheck(req: Request, res: Response, next: NextFunction): Promise<void> {
  if (isServerFeatureEnabled(ServerFeatureFlag.MarketingOpsFga)) {
    next();
    return;
  }
  await requireCampaignManager(req, res, next);
}

/**
 * Google conversion-action list only (#5239; lfx-v2-campaign-service#486): `deferToControllerMarketingOpsCheck`.
 * Never use for any other route.
 */
export async function requireGoogleConversionActionsAccess(req: Request, res: Response, next: NextFunction): Promise<void> {
  await deferToControllerMarketingOpsCheck(req, res, next);
}

/**
 * Google user-list read only (#5244; lfx-v2-campaign-service#508): `deferToControllerMarketingOpsCheck`.
 * Never use for any other route.
 */
export async function requireGoogleUserListsAccess(req: Request, res: Response, next: NextFunction): Promise<void> {
  await deferToControllerMarketingOpsCheck(req, res, next);
}

/**
 * Google shared negative keyword list read only (#6837; lfx-v2-campaign-service#715): `deferToControllerMarketingOpsCheck`.
 * Never use for any other route.
 */
export async function requireGoogleSharedNegativeKeywordListsAccess(req: Request, res: Response, next: NextFunction): Promise<void> {
  await deferToControllerMarketingOpsCheck(req, res, next);
}

/**
 * Google Ads Audience read only (#5244; lfx-v2-campaign-service#504): `deferToControllerMarketingOpsCheck`.
 * Never use for any other route.
 */
export async function requireGoogleAudiencesAccess(req: Request, res: Response, next: NextFunction): Promise<void> {
  await deferToControllerMarketingOpsCheck(req, res, next);
}

/**
 * Meta custom-audience read only (#5905; lfx-v2-campaign-service#550): `deferToControllerMarketingOpsCheck`.
 * Never use for any other route.
 */
export async function requireMetaCustomAudiencesAccess(req: Request, res: Response, next: NextFunction): Promise<void> {
  await deferToControllerMarketingOpsCheck(req, res, next);
}

/**
 * Reddit custom-audience read (#6108 row 1; lfx-v2-campaign-service#549) and the retargeting audience create beside it
 * (#7567; lfx-v2-campaign-service#951) only: `deferToControllerMarketingOpsCheck`. Never use for any other route.
 */
export async function requireRedditCustomAudiencesAccess(req: Request, res: Response, next: NextFunction): Promise<void> {
  await deferToControllerMarketingOpsCheck(req, res, next);
}

/**
 * Reddit pixel read only (#6108 row 5; lfx-v2-campaign-service#549): `deferToControllerMarketingOpsCheck`.
 * Never use for any other route.
 */
export async function requireRedditPixelsAccess(req: Request, res: Response, next: NextFunction): Promise<void> {
  await deferToControllerMarketingOpsCheck(req, res, next);
}

/**
 * Meta lead form read only (#5940; lfx-v2-campaign-service#550): `deferToControllerMarketingOpsCheck`.
 * Never use for any other route.
 */
export async function requireMetaLeadFormsAccess(req: Request, res: Response, next: NextFunction): Promise<void> {
  await deferToControllerMarketingOpsCheck(req, res, next);
}

/**
 * Meta pixel read only (#7418; lfx-v2-campaign-service#846): `deferToControllerMarketingOpsCheck`.
 * Never use for any other route.
 */
export async function requireMetaPixelsAccess(req: Request, res: Response, next: NextFunction): Promise<void> {
  await deferToControllerMarketingOpsCheck(req, res, next);
}

/**
 * Meta Instagram account read only (#8104; lfx-v2-campaign-service#1130): `deferToControllerMarketingOpsCheck`.
 * Never use for any other route.
 */
export async function requireMetaInstagramAccountsAccess(req: Request, res: Response, next: NextFunction): Promise<void> {
  await deferToControllerMarketingOpsCheck(req, res, next);
}

/**
 * Meta Publisher Block List read only (#7418; lfx-v2-campaign-service#848): `deferToControllerMarketingOpsCheck`.
 * Never use for any other route.
 */
export async function requireMetaPublisherBlockListsAccess(req: Request, res: Response, next: NextFunction): Promise<void> {
  await deferToControllerMarketingOpsCheck(req, res, next);
}

/**
 * Meta ad account spending limit read only (#7967; lfx-v2-campaign-service#1036): `deferToControllerMarketingOpsCheck`.
 * Never use for any other route.
 */
export async function requireMetaSpendingLimitAccess(req: Request, res: Response, next: NextFunction): Promise<void> {
  await deferToControllerMarketingOpsCheck(req, res, next);
}

/**
 * Meta custom conversion read only (#7978; lfx-v2-campaign-service#1138): `deferToControllerMarketingOpsCheck`.
 * Never use for any other route.
 */
export async function requireMetaCustomConversionsAccess(req: Request, res: Response, next: NextFunction): Promise<void> {
  await deferToControllerMarketingOpsCheck(req, res, next);
}

/**
 * LinkedIn audience segment read only (#5764 rows 8–11; lfx-v2-campaign-service#585): `deferToControllerMarketingOpsCheck`.
 * Never use for any other route.
 */
export async function requireLinkedInAudiencesAccess(req: Request, res: Response, next: NextFunction): Promise<void> {
  await deferToControllerMarketingOpsCheck(req, res, next);
}

/**
 * LinkedIn conversion rule read only (#5764 row 4; lfx-v2-campaign-service#552): `deferToControllerMarketingOpsCheck`.
 * Never use for any other route.
 */
export async function requireLinkedInConversionsAccess(req: Request, res: Response, next: NextFunction): Promise<void> {
  await deferToControllerMarketingOpsCheck(req, res, next);
}

/**
 * LinkedIn lead form read only (lfx-v2-campaign-service#664): `deferToControllerMarketingOpsCheck`. Never use for any
 * other route.
 */
export async function requireLinkedInLeadFormsAccess(req: Request, res: Response, next: NextFunction): Promise<void> {
  await deferToControllerMarketingOpsCheck(req, res, next);
}
