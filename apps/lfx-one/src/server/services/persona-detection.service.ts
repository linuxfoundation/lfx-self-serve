// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import {
  AFFILIATED_PROJECT_UIDS_CACHE_TTL_MS,
  DETECTION_SOURCE_MAP,
  LF_STAFF_TEAM_ID,
  PERSONA_PRIORITY,
  PERSONAS_CACHE_TTL_MS,
  ROOT_PROJECT_SLUG,
} from '@lfx-one/shared/constants';
import { NatsSubjects } from '@lfx-one/shared/enums';
import {
  Account,
  AffiliatedProjectUidsCacheEntry,
  EnrichedPersonaProject,
  PersonaApiResponse,
  PersonaApiResponseCacheEntry,
  PersonaDetectionResponse,
  PersonaDetections,
  PersonaProject,
  PersonaType,
  RootMarketingOpsGrants,
} from '@lfx-one/shared/interfaces';
import { Request } from 'express';

import { resolveRootProjectUid } from '../helpers/root-project.helper';
import { ServerFeatureFlag, isServerFeatureEnabled } from '../helpers/server-feature-flag.helper';
import { MicroserviceError } from '../errors';
import { getEffectiveEmail, getEffectiveUsername } from '../utils/auth-helper';
import { AccessCheckService } from './access-check.service';
import { logger } from './logger.service';
import { NatsService } from './nats.service';
import { ProjectService } from './project.service';

/**
 * Detects user personas via NATS RPC. Returns raw detection data — consumers needing
 * project metadata (name, logo, foundation flag) must fetch those separately.
 */
export class PersonaDetectionService {
  private readonly natsService: NatsService;
  private readonly accessCheckService: AccessCheckService;
  private readonly projectService: ProjectService;

  // Per-user caches store in-flight Promises so concurrent callers share one NATS round-trip.
  private readonly affiliatedUidsCache = new Map<string, AffiliatedProjectUidsCacheEntry>();
  private readonly personasCache = new Map<string, PersonaApiResponseCacheEntry>();
  private readonly rootWriterRequestCache = new WeakMap<Request, Promise<boolean>>();
  private readonly lfStaffRequestCache = new WeakMap<Request, Promise<boolean>>();
  private readonly rootMarketingAuditorRequestCache = new WeakMap<Request, Promise<boolean>>();
  private readonly rootMarketingOpsRequestCache = new WeakMap<Request, Promise<RootMarketingOpsGrants>>();
  private readonly rootAuditorRequestCache = new WeakMap<Request, Promise<boolean>>();
  // Dedupes the projectSlug -> uid NATS lookup within a single request — checkMarketingAuditorAccess
  // and checkCampaignManagerAccess both resolve the same slug in the same getPersonas Promise.all.
  private readonly projectSlugRequestCache = new WeakMap<Request, Map<string, Promise<{ uid: string; exists: boolean }>>>();
  // Per request, the marketing relations whose grant check (ROOT or project-scoped) could not be
  // verified upstream. Every such check still fails closed to `false`; getPersonas reports
  // `marketingGrantCheckFailed` only for a relation that came back `false` — a `true` from another
  // check of the same relation (ROOT miss, project grant) is verified.
  private readonly failedMarketingGrantChecks = new WeakMap<Request, Set<'marketing_auditor' | 'campaign_manager'>>();

  public constructor() {
    this.natsService = new NatsService();
    this.accessCheckService = new AccessCheckService();
    this.projectService = new ProjectService();

    setInterval(() => {
      const now = Date.now();
      for (const [key, entry] of this.affiliatedUidsCache) {
        if (now >= entry.expiresAt) {
          this.affiliatedUidsCache.delete(key);
        }
      }
      for (const [key, entry] of this.personasCache) {
        if (now >= entry.expiresAt) {
          this.personasCache.delete(key);
        }
      }
    }, 60_000).unref();
  }

  /**
   * Like getAffiliatedProjectSlugs, but a failed persona lookup throws instead of returning an empty list, for callers that must tell
   * "no affiliations" from "could not look them up" (the Me lens Recommended card, #6536). It reads uncached so a failure cached as `[]` by the lenient
   * variant cannot hide the error.
   */
  public async getAffiliatedProjectSlugsOrThrow(req: Request): Promise<string[]> {
    const response = await this.fetchPersonaDetections(req, getEffectiveUsername(req) || '', getEffectiveEmail(req) || '');
    if (response.error) {
      throw new MicroserviceError('Failed to look up affiliated projects', 502, 'PERSONA_DETECTION_UNAVAILABLE', {
        operation: 'get_affiliated_project_slugs_or_throw',
        service: 'persona-detection',
        errorBody: { code: response.error.code },
      });
    }
    return [...new Set(response.projects.map((p) => p.project_slug?.toLowerCase()).filter(Boolean))];
  }

  /** Returns project slugs the user is affiliated with. Empty on error — callers degrade gracefully. */
  public async getAffiliatedProjectSlugs(req: Request): Promise<string[]> {
    const username = getEffectiveUsername(req) || '';
    const email = getEffectiveEmail(req) || '';
    const cacheKey = username || email;

    // No stable identifier — bypass cache to prevent cross-user data leaks.
    if (!cacheKey) {
      return this.fetchAndResolveAffiliatedSlugs(req, username, email);
    }

    const cached = this.affiliatedUidsCache.get(cacheKey);
    if (cached) {
      if (Date.now() < cached.expiresAt) {
        return cached.promise;
      }
      this.affiliatedUidsCache.delete(cacheKey);
    }

    // Stored before await so concurrent callers share the fetch.
    const promise = this.fetchAndResolveAffiliatedSlugs(req, username, email);
    this.affiliatedUidsCache.set(cacheKey, { promise, expiresAt: Date.now() + AFFILIATED_PROJECT_UIDS_CACHE_TTL_MS });

    promise.catch(() => this.affiliatedUidsCache.delete(cacheKey));

    return promise;
  }

  /**
   * `projectSlug`, when passed (the route's `?project=`/`?foundationSlug=` context), also folds a
   * project-scoped `marketing_auditor`/`campaign_manager` grant into the two booleans below —
   * without it, only the ROOT-scoped grant is visible, which under-reports access for a caller
   * with a per-project (not ROOT) grant. LFXV2-2236 follow-up on PR #1585 blocking review.
   *
   * `marketingRelations` lets a caller that only needs one relation (or neither) skip computing
   * the other — each relation's ROOT check is an independent FGA/NATS round trip, so a caller that
   * never reads `isCampaignManager` (or `isMarketingAuditor`) shouldn't pay for it. Defaults to
   * `'both'` for callers (e.g. `/api/user/personas`) that return the full response to the frontend.
   */
  public async getPersonas(
    req: Request,
    projectSlug?: string,
    marketingRelations: 'marketing_auditor' | 'campaign_manager' | 'both' | 'none' = 'both'
  ): Promise<PersonaApiResponse> {
    const username = getEffectiveUsername(req) || '';
    const email = getEffectiveEmail(req) || '';
    const cacheKey = username || email;

    // isRootWriter/isLFStaff/isMarketingAuditor/isCampaignManager are request-scoped
    // (bearer-token dependent) — resolve per-request and merge. The marketing-ops checks are
    // skipped entirely while their server flag is off, so this endpoint costs nothing extra
    // for the default (flag-off) case.
    // isAuditor (GH-1958) is deliberately unconditional here too, grouped with isRootWriter/isLFStaff
    // rather than gated behind marketingRelations like the marketing checks — its only consumer today
    // is the dark-launched, auditor-only Formations queue guard, so this is a real (if small) per-request
    // FGA call every caller of getPersonas now pays for, including the 'none'-relations middleware paths
    // that never read it. Left this way rather than overload marketingRelations for an unrelated purpose;
    // revisit if isAuditor gains enough narrow-purpose callers to justify its own opt-out.
    const marketingOpsFgaEnabled = isServerFeatureEnabled(ServerFeatureFlag.MarketingOpsFga);
    const needsMarketingAuditor = marketingOpsFgaEnabled && (marketingRelations === 'both' || marketingRelations === 'marketing_auditor');
    const needsCampaignManager = marketingOpsFgaEnabled && (marketingRelations === 'both' || marketingRelations === 'campaign_manager');
    // isMarketingAuditorRootGrant reuses checkRootMarketingAuditor's per-request WeakMap cache (see
    // below), so it adds no round trip. isCampaignManagerRootGrant is always false: the frontend treats
    // a true value as a grant on every project, and no campaign-manager grant cascades from ROOT once
    // the ROOT `marketing_ops` team tuple is removed, which this change assumes.
    const [detections, isRootWriter, isLFStaff, isAuditor, isMarketingAuditor, isCampaignManager, isMarketingAuditorRootGrant] = await Promise.all([
      this.getPersonaDetections(req, username, email, cacheKey),
      this.checkRootWriter(req),
      this.checkLFStaff(req),
      this.checkRootAuditor(req),
      needsMarketingAuditor ? this.checkMarketingAuditorAccess(req, projectSlug) : Promise.resolve(false),
      needsCampaignManager ? this.checkCampaignManagerAccess(req, projectSlug) : Promise.resolve(false),
      needsMarketingAuditor ? this.checkRootMarketingAuditor(req) : Promise.resolve(false),
    ]);

    // Compute the per-request persona list without mutating the cached detections object.
    let personas = detections.personas;
    if (isRootWriter) {
      personas = this.applyForcedPersona(personas, 'executive-director');
    }

    // A `true` grant is verified by the check that granted it; only a `false` alongside a failed check is unverified.
    const marketingAuditorUnverified = !isMarketingAuditor && this.marketingGrantCheckFailed(req, 'marketing_auditor');
    const campaignManagerUnverified = !isCampaignManager && this.marketingGrantCheckFailed(req, 'campaign_manager');

    return {
      ...detections,
      personas,
      isRootWriter,
      isLFStaff,
      isAuditor,
      isMarketingAuditor,
      isCampaignManager,
      isMarketingAuditorRootGrant,
      isCampaignManagerRootGrant: false,
      marketingGrantCheckFailed: marketingAuditorUnverified || campaignManagerUnverified,
      marketingAuditorUnverified,
      campaignManagerUnverified,
    };
  }

  /**
   * Checks whether the current user holds `writer_guard` on the tenant ROOT project. Surfaced as
   * `isRootWriter`. Request-cached, resolves the ROOT uid via NATS, and fails closed to `false`.
   * The ROOT `global_writer` half does not cascade, so a ROOT grant does not answer for a named
   * project — see {@link checkProjectWriter}.
   */
  public async checkRootWriter(req: Request): Promise<boolean> {
    const cached = this.rootWriterRequestCache.get(req);
    if (cached) return cached;

    // Degrade to false on failure so transient access-check errors don't 500 callers that rely on this as a bypass hint.
    const promise = resolveRootProjectUid(req, this.natsService)
      .then((rootUid) => {
        if (!rootUid) return false;
        return this.accessCheckService.checkSingleAccess(req, { resource: 'project', id: rootUid, access: 'writer_guard' });
      })
      .catch((error) => {
        logger.warning(req, 'check_root_writer', 'Root-writer check failed, assuming no bypass', { err: error });
        return false;
      });
    this.rootWriterRequestCache.set(req, promise);
    return promise;
  }

  /**
   * `writer_guard` on `projectSlug` — the scoped form of {@link checkRootWriter}, for a request that
   * names a project. `global_writer` does not cascade and is withheld per project (Draft,
   * Confidential), so a ROOT grant must not answer for a named project. Fails closed to `false`.
   */
  public async checkProjectWriter(req: Request, projectSlug: string): Promise<boolean> {
    return this.checkProjectAccess(req, projectSlug, 'writer_guard', 'check_project_writer');
  }

  /**
   * `global_marketing_ops` on `projectSlug` itself — the relation campaign-service checks
   * (`project:{uid}#global_marketing_ops` on the path project) before it sends account-level Google
   * Ads inputs such as audiences to the shared LF customer. Narrower than `campaign_manager`, which
   * also admits the project's `executive_director`. An unknown slug is `false`.
   *
   * STRICT, unlike the other checks here: a failed slug lookup or access check THROWS rather than
   * answering `false`, so a caller can tell "not granted" (403) from "could not be verified" (503).
   * Not request-cached; each caller asks once per request.
   */
  public async checkProjectGlobalMarketingOpsStrict(req: Request, projectSlug: string): Promise<boolean> {
    if (!projectSlug) return false;
    const { uid, exists } = await this.resolveProjectSlug(req, projectSlug);
    if (!exists) return false;
    return this.accessCheckService.checkSingleAccessStrict(req, { resource: 'project', id: uid, access: 'global_marketing_ops' });
  }

  /**
   * Whether the caller is a member of `team:lf-staff`. Most consumers sit outside Org Lens and gate
   * privileged surfaces: `require-dashboard-access.middleware.ts`,
   * `require-executive-director.middleware.ts`, and the `allowLfStaff` bypass in
   * `require-marketing-access.middleware.ts`. Distinct from the Org Lens affordance in
   * `OrgRoleGrantsService` (`ORG_WIDE_READ_TEAM_IDS`), which is a separate list with separate
   * consumers — widening either does not widen the other. Neither of those is a read gate; that is
   * the authorizer-backed `assertOrgLensRead`.
   *
   * ONE consumer uses this as a FIELD-LEVEL DISCLOSURE gate: `OrgLensEventsService` withholds the
   * event-wide registration goal (#4432) from everyone this returns `false` for, on every org's
   * Events page. It is the only caller where `true` discloses data rather than admitting access, so
   * widening `lf-staff#member` here — re-adding `lf-contractor`, say — widens that disclosure too.
   * Request-cached; fails closed to `false`.
   */
  public async checkLFStaff(req: Request): Promise<boolean> {
    const cached = this.lfStaffRequestCache.get(req);
    if (cached) return cached;

    // Degrade to false on failure so transient access-check errors don't 500 callers that rely on this as a bypass hint.
    const promise = this.accessCheckService.checkSingleAccess(req, { resource: 'team', id: LF_STAFF_TEAM_ID, access: 'member' }).catch((error) => {
      logger.warning(req, 'check_lf_staff', 'LF-staff check failed, assuming no bypass', { err: error });
      return false;
    });
    this.lfStaffRequestCache.set(req, promise);
    return promise;
  }

  /**
   * Checks whether the current user holds `marketing_auditor` on the tenant ROOT project. A ROOT
   * grant cascades to every sub-project, so this signal lets a non-ED marketing user's request
   * pass a foundation-scoped check without a per-project tuple. Mirrors {@link checkRootWriter}:
   * request-cached, resolves the ROOT uid via NATS, and fails closed to `false` so transient
   * errors never widen access.
   */
  public async checkRootMarketingAuditor(req: Request): Promise<boolean> {
    return this.checkRootAccess(req, this.rootMarketingAuditorRequestCache, 'marketing_auditor', 'check_root_marketing_auditor');
  }

  /**
   * Checks whether the current user holds `global_marketing_ops` on the tenant ROOT project — NOT
   * `campaign_manager` itself. `campaign_manager` has no `from parent` disjunct
   * (`campaign_manager: executive_director or global_marketing_ops`), so a ROOT `executive_director`
   * grant must NOT be treated as campaign_manager everywhere. This is the signal for requests that
   * name no project; a request that names one is answered by that project's own `campaign_manager`
   * relation (see {@link checkCampaignManagerAccess}).
   */
  public async checkRootCampaignManager(req: Request): Promise<boolean> {
    return (await this.checkRootMarketingOps(req)).globalMarketingOps;
  }

  /**
   * Checks whether the current user holds `auditor_guard` on the tenant ROOT project — the Formations
   * queue's (`foundation/formations`, GH-1958) authorization boundary, enforced by `requireAuditor`.
   * Mirrors {@link checkRootWriter}: request-cached, resolves the ROOT uid via NATS, and fails closed
   * to `false` so transient errors never widen access.
   */
  public async checkRootAuditor(req: Request): Promise<boolean> {
    return this.checkRootAccess(req, this.rootAuditorRequestCache, 'auditor_guard', 'check_root_auditor');
  }

  /** ROOT grant OR a grant scoped to `projectSlug` (when given). Mirrors `requireMarketingAccess`. */
  private async checkMarketingAuditorAccess(req: Request, projectSlug?: string): Promise<boolean> {
    if (await this.checkRootMarketingAuditor(req)) return true;
    return this.checkProjectAccess(req, projectSlug, 'marketing_auditor', 'check_project_marketing_auditor');
  }

  /**
   * `campaign_manager` on `projectSlug` when given — that relation already folds in the per-project
   * `global_marketing_ops` and a project-scoped `executive_director`, so a ROOT-only
   * `global_marketing_ops` grant must not short-circuit it: it does not cascade and would otherwise
   * answer for every project.
   * Without a slug, the ROOT grant from {@link checkRootCampaignManager}. This is a client hint;
   * `requireMarketingAccess` enforces against the named project's own relation.
   */
  private async checkCampaignManagerAccess(req: Request, projectSlug?: string): Promise<boolean> {
    if (!projectSlug) return this.checkRootCampaignManager(req);
    return this.checkProjectAccess(req, projectSlug, 'campaign_manager', 'check_project_campaign_manager');
  }

  /**
   * ROOT `global_marketing_ops` access check, cached per request. Fails closed to no grants.
   */
  private checkRootMarketingOps(req: Request): Promise<RootMarketingOpsGrants> {
    const cached = this.rootMarketingOpsRequestCache.get(req);
    if (cached) return cached;

    const none: RootMarketingOpsGrants = { globalMarketingOps: false };
    const promise = resolveRootProjectUid(req, this.natsService)
      .then(async (rootUid) => {
        // A null ROOT uid means the lookup failed (ROOT always exists), so the grant is unverified, not denied.
        if (!rootUid) {
          this.recordFailedMarketingGrantCheck(req, 'campaign_manager');
          return none;
        }
        const results = await this.accessCheckService.checkAccessStrict(req, [{ resource: 'project', id: rootUid, access: 'global_marketing_ops' }]);
        return { globalMarketingOps: results.get(`${rootUid}#global_marketing_ops`) ?? false };
      })
      .catch((error) => {
        logger.warning(req, 'check_root_campaign_manager', 'Root global_marketing_ops check failed, assuming no access', { err: error });
        this.recordFailedMarketingGrantCheck(req, 'campaign_manager');
        return none;
      });
    this.rootMarketingOpsRequestCache.set(req, promise);
    return promise;
  }

  private async checkProjectAccess(
    req: Request,
    projectSlug: string | undefined,
    access: 'marketing_auditor' | 'campaign_manager' | 'writer_guard',
    operation: string
  ): Promise<boolean> {
    if (!projectSlug) return false;

    try {
      const { uid, exists } = await this.resolveProjectSlug(req, projectSlug);
      if (!exists) return false;
      // Strict: an upstream failure must throw into the catch below, not come back as a denial.
      return await this.accessCheckService.checkSingleAccessStrict(req, { resource: 'project', id: uid, access });
    } catch (error) {
      logger.warning(req, operation, `Project ${access} check failed, assuming no access`, { err: error, projectSlug });
      if (access !== 'writer_guard') this.recordFailedMarketingGrantCheck(req, access);
      return false;
    }
  }

  private recordFailedMarketingGrantCheck(req: Request, relation: 'marketing_auditor' | 'campaign_manager'): void {
    const failed = this.failedMarketingGrantChecks.get(req) ?? new Set();
    failed.add(relation);
    this.failedMarketingGrantChecks.set(req, failed);
  }

  private marketingGrantCheckFailed(req: Request, relation: 'marketing_auditor' | 'campaign_manager'): boolean {
    return this.failedMarketingGrantChecks.get(req)?.has(relation) ?? false;
  }

  private resolveProjectSlug(req: Request, projectSlug: string): Promise<{ uid: string; exists: boolean }> {
    let cache = this.projectSlugRequestCache.get(req);
    if (!cache) {
      cache = new Map();
      this.projectSlugRequestCache.set(req, cache);
    }

    const cached = cache.get(projectSlug);
    if (cached) return cached;

    // A slug lookup that times out is a failure here, not an unknown project, so callers can report it.
    const promise = this.projectService.getProjectIdBySlug(req, projectSlug, { unavailableAsMissing: false });
    cache.set(projectSlug, promise);
    return promise;
  }

  private async checkRootAccess(
    req: Request,
    cache: WeakMap<Request, Promise<boolean>>,
    access: 'marketing_auditor' | 'auditor_guard',
    operation: string
  ): Promise<boolean> {
    const cached = cache.get(req);
    if (cached) return cached;

    const promise = resolveRootProjectUid(req, this.natsService)
      .then((rootUid) => {
        // A null ROOT uid means the lookup failed (ROOT always exists): unverified, not denied.
        if (!rootUid) {
          if (access === 'marketing_auditor') this.recordFailedMarketingGrantCheck(req, access);
          return false;
        }
        return this.accessCheckService.checkSingleAccessStrict(req, { resource: 'project', id: rootUid, access });
      })
      .catch((error) => {
        logger.warning(req, operation, `Root ${access} check failed, assuming no access`, { err: error });
        if (access === 'marketing_auditor') this.recordFailedMarketingGrantCheck(req, access);
        return false;
      });
    cache.set(req, promise);
    return promise;
  }

  private async getPersonaDetections(req: Request, username: string, email: string, cacheKey: string): Promise<PersonaDetections> {
    // No stable identifier — bypass cache to prevent cross-user data leaks.
    if (!cacheKey) {
      return this.computePersonaDetections(req, username, email);
    }

    const cached = this.personasCache.get(cacheKey);
    if (cached) {
      if (Date.now() < cached.expiresAt) {
        return cached.promise;
      }
      this.personasCache.delete(cacheKey);
    }

    // Stored before await so concurrent callers share the fetch.
    const promise = this.computePersonaDetections(req, username, email);
    this.personasCache.set(cacheKey, { promise, expiresAt: Date.now() + PERSONAS_CACHE_TTL_MS });

    // Evict failed lookups so the next caller retries instead of being pinned for the TTL.
    promise.then(
      (result) => {
        if (result.error) {
          this.personasCache.delete(cacheKey);
        }
      },
      () => this.personasCache.delete(cacheKey)
    );

    return promise;
  }

  private async computePersonaDetections(req: Request, username: string, email: string): Promise<PersonaDetections> {
    logger.debug(req, 'get_personas', 'Fetching personas from detection service', {
      username,
      email: email ? '***' : 'empty',
    });

    const detectionResponse = await this.fetchPersonaDetections(req, username, email);

    if (detectionResponse.error) {
      logger.warning(req, 'get_personas', 'Persona detection returned error', {
        error_code: detectionResponse.error.code,
        error_message: detectionResponse.error.message,
      });

      return {
        personaProjects: {},
        personas: ['contributor'],
        projects: [],
        organizations: [],
        error: detectionResponse.error.message,
      };
    }

    if (detectionResponse.projects.length === 0) {
      logger.debug(req, 'get_personas', 'No persona detections found for user');

      return {
        personaProjects: {},
        personas: ['contributor'],
        projects: [],
        organizations: [],
        error: null,
      };
    }

    const projects = this.toEnrichedPersonaProjects(detectionResponse);

    const personaProjects = this.buildPersonaProjectsMap(projects);
    const personas = this.collectUniquePersonas(projects);

    logger.debug(req, 'get_personas', 'Persona detection complete', {
      project_count: projects.length,
      persona_count: personas.length,
      personas,
    });

    return {
      personaProjects,
      personas,
      projects,
      organizations: this.extractOrganizations(req, projects),
      error: null,
    };
  }

  private async fetchAndResolveAffiliatedSlugs(req: Request, username: string, email: string): Promise<string[]> {
    const detectionResponse = await this.fetchPersonaDetections(req, username, email);

    if (detectionResponse.error) {
      logger.warning(req, 'get_affiliated_project_slugs', 'Persona detection returned an error, returning empty affiliation list', {
        error_code: detectionResponse.error.code,
        error_message: detectionResponse.error.message,
      });
      return [];
    }

    const slugs = [...new Set(detectionResponse.projects.map((p) => p.project_slug?.toLowerCase()).filter(Boolean))];

    logger.debug(req, 'get_affiliated_project_slugs', 'Resolved affiliated project slugs', {
      slug_count: slugs.length,
      project_slugs: slugs,
    });

    return slugs;
  }

  private async fetchPersonaDetections(req: Request, username: string, email: string): Promise<PersonaDetectionResponse> {
    logger.debug(req, 'fetch_persona_detections', 'Sending NATS persona request', {
      subject: NatsSubjects.PERSONAS_GET,
      has_username: !!username,
      has_email: !!email,
      email: email ? '***' : 'empty',
    });

    try {
      const codec = this.natsService.getCodec();
      const payload = JSON.stringify({ username, email });
      const response = await this.natsService.request(NatsSubjects.PERSONAS_GET, codec.encode(payload), { timeout: 5000 });
      const decoded = codec.decode(response.data);

      logger.debug(req, 'fetch_persona_detections', 'Raw NATS persona response received', {
        response_length: decoded.length,
        raw_response: decoded.length <= 2000 ? decoded : decoded.slice(0, 2000) + '...[truncated]',
      });

      const parsed = JSON.parse(decoded);

      const projectCount = Array.isArray(parsed?.projects) ? parsed.projects.length : 0;
      const boardDetections = Array.isArray(parsed?.projects)
        ? parsed.projects.flatMap((p: Record<string, unknown>) =>
            Array.isArray(p['detections'])
              ? (p['detections'] as Record<string, unknown>[]).filter((d: Record<string, unknown>) => d['source'] === 'board_member')
              : []
          )
        : [];
      logger.debug(req, 'fetch_persona_detections', 'Raw NATS persona response', {
        project_count: projectCount,
        board_member_detections: boardDetections.length,
        board_member_has_org: boardDetections.map((d: Record<string, unknown>) => {
          const extra = d['extra'] as Record<string, unknown> | undefined;
          const org = extra?.['organization'] as Record<string, unknown> | undefined;
          return { has_org: !!org, org_id: org?.['id'], org_name: org?.['name'] };
        }),
      });

      // Normalize malformed fields to prevent downstream crashes.
      // ROOT is stripped here so every consumer (personaProjects map, personas, affiliated slugs,
      // organizations) sees a ROOT-free view. checkRootWriter uses an independent NATS lookup and
      // is unaffected.
      const normalized = {
        projects: Array.isArray(parsed?.projects)
          ? parsed.projects
              .map((p: Record<string, unknown>) => ({
                project_uid: p['project_uid'] || '',
                project_slug: p['project_slug'] || '',
                detections: Array.isArray(p['detections']) ? p['detections'] : [],
              }))
              .filter((p: { project_slug: string }) => p.project_slug !== ROOT_PROJECT_SLUG)
          : [],
        error: parsed?.error ?? null,
      } as PersonaDetectionResponse;

      logger.debug(req, 'fetch_persona_detections', 'Persona detection normalized', {
        project_count: normalized.projects.length,
        project_uids: normalized.projects.map((p) => p.project_uid),
        has_error: !!normalized.error,
        error_code: normalized.error?.code ?? null,
      });

      return normalized;
    } catch (error) {
      logger.warning(req, 'fetch_persona_detections', 'NATS persona detection failed', { err: error });

      return { projects: [], error: { code: 'nats_error', message: 'Failed to fetch persona detections' } };
    }
  }

  // Metadata fields (name, logo, parent, description) are left null — consumers fetch separately.
  private toEnrichedPersonaProjects(response: PersonaDetectionResponse): EnrichedPersonaProject[] {
    return response.projects.map((project) => ({
      projectUid: project.project_uid,
      projectSlug: project.project_slug,
      projectName: null,
      parentProjectUid: null,
      isFoundation: false,
      logoUrl: null,
      description: null,
      detections: project.detections,
      personas: this.mapDetectionsToPersonas(project.detections),
    }));
  }

  private mapDetectionsToPersonas(detections: { source: string; extra?: Record<string, unknown> }[]): PersonaType[] {
    const personas = new Set<PersonaType>();

    for (const detection of detections) {
      const mapped = DETECTION_SOURCE_MAP[detection.source];
      if (mapped) {
        personas.add(mapped);
        continue;
      }

      if (detection.source === 'cdp_roles' && detection.extra) {
        const roles = detection.extra['roles'] as { role: string }[] | undefined;
        if (roles?.some((r) => typeof r.role === 'string' && r.role.toLowerCase() === 'maintainer')) {
          personas.add('maintainer');
          continue;
        }
      }

      personas.add('contributor');
    }

    if (personas.size === 0) {
      personas.add('contributor');
    }

    // Drop contributor only when maintainer is present — the true upgrade
    // of the same domain. Board-member / executive-director are orthogonal
    // foundation roles and must not cause contributor to be dropped.
    if (personas.has('contributor') && personas.has('maintainer')) {
      personas.delete('contributor');
    }

    return Array.from(personas);
  }

  private buildPersonaProjectsMap(projects: EnrichedPersonaProject[]): Partial<Record<PersonaType, PersonaProject[]>> {
    const map: Partial<Record<PersonaType, PersonaProject[]>> = {};

    for (const project of projects) {
      const personaProject: PersonaProject = {
        projectUid: project.projectUid,
        projectSlug: project.projectSlug,
        projectName: project.projectName,
      };

      for (const persona of project.personas) {
        if (!map[persona]) {
          map[persona] = [];
        }
        map[persona]!.push(personaProject);
      }
    }

    return map;
  }

  private collectUniquePersonas(projects: EnrichedPersonaProject[]): PersonaType[] {
    const allPersonas = new Set<PersonaType>();

    for (const project of projects) {
      for (const persona of project.personas) {
        allPersonas.add(persona);
      }
    }

    return PERSONA_PRIORITY.filter((p) => allPersonas.has(p));
  }

  private extractOrganizations(req: Request, projects: EnrichedPersonaProject[]): Account[] {
    const seen = new Set<string>();
    const accounts: Account[] = [];

    for (const project of projects) {
      for (const detection of project.detections) {
        if (detection.source === 'board_member' && detection.extra) {
          const org = detection.extra['organization'] as { id?: unknown; name?: unknown } | undefined;
          const orgId = typeof org?.id === 'string' ? org.id : '';
          const orgName = typeof org?.name === 'string' ? org.name : '';

          logger.debug(req, 'extract_organizations', 'Processing board_member detection', {
            project_slug: project.projectSlug,
            has_org: !!org,
            org_id: orgId || null,
            org_name: orgName || null,
          });

          if (orgId && orgName && !seen.has(orgId)) {
            seen.add(orgId);
            accounts.push({ accountId: orgId, accountName: orgName, uid: orgId });
          }
        }
      }
    }

    logger.debug(req, 'extract_organizations', 'Organization extraction complete', {
      total_accounts: accounts.length,
      accounts: accounts.map((a) => ({ id: a.accountId, name: a.accountName })),
    });

    return accounts;
  }

  private applyForcedPersona(personas: PersonaType[], forced: PersonaType): PersonaType[] {
    const filtered = personas.filter((p) => p !== forced);
    return [forced, ...filtered];
  }
}
