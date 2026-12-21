// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import {
  ALLOWED_ORG_LOGO_MIME_TYPES,
  HTTP_HEADERS,
  ORG_ACCOUNT_ID_PATTERN,
  ORG_PROFILE_ACCOUNT_FIELD_STATES_MEASURED,
  ORG_PROFILE_ADDRESS_FIELD_STATES_MEASURED,
  ORG_ROLE_GRANTS_CORRELATION_HEADER,
  ORG_ROLE_GRANTS_REFRESH_PARAM,
  ORG_ROLL_UP_SET_ANCHOR_PARAM,
} from '@lfx-one/shared/constants';
import {
  MemberServiceB2bOrgResponse,
  MemberServiceB2bOrgUpdateBody,
  OrgCanonicalRecord,
  OrgRollUpSetResponse,
  OrgUpdateRequest,
  RoleGrantsResponse,
} from '@lfx-one/shared/interfaces';
import { NextFunction, Request, Response } from 'express';

import { MicroserviceError } from '../errors/microservice.error';
import { ServiceValidationError } from '../errors/service-validation.error';
import { getStringQueryParam } from '../helpers/validation.helper';
import { logger } from '../services/logger.service';
import { MicroserviceProxyService } from '../services/microservice-proxy.service';
import { OrgAffiliationService } from '../services/org-affiliation.service';
import { OrgClaOnlyOrgsService } from '../services/org-cla-only-orgs.service';
import { OrgEmployeeViewService } from '../services/org-employee-view.service';
import { OrgLensAddressesService } from '../services/org-lens-addresses.service';
import { OrgRoleGrantsService } from '../services/org-role-grants.service';
import { OrgSlugResolverService } from '../services/org-slug-resolver.service';
import { getEffectiveUsername } from '../utils/auth-helper';

/** BFF for org-identity routes: `/me/role-grants` + account-id-keyed canonical-record endpoint. See contracts/bff-org-*.md. */
export class OrgIdentityController {
  private readonly orgRoleGrantsService: OrgRoleGrantsService;
  private readonly microserviceProxy: MicroserviceProxyService;
  private readonly orgLensAddressesService: OrgLensAddressesService;
  private readonly orgSlugResolver: OrgSlugResolverService;
  private readonly claOnlyOrgs: OrgClaOnlyOrgsService;
  private readonly affiliation: OrgAffiliationService;
  private readonly employeeView: OrgEmployeeViewService;

  public constructor() {
    this.orgRoleGrantsService = new OrgRoleGrantsService();
    this.microserviceProxy = new MicroserviceProxyService();
    this.orgLensAddressesService = new OrgLensAddressesService();
    this.claOnlyOrgs = new OrgClaOnlyOrgsService();
    this.affiliation = new OrgAffiliationService();
    this.employeeView = new OrgEmployeeViewService();
    this.orgSlugResolver = new OrgSlugResolverService(this.microserviceProxy, this.claOnlyOrgs);
  }

  /** `GET /api/orgs/me/role-grants` — caller's writer/auditor uid sets (contracts/bff-org-role-grants.md). */
  public async getRoleGrants(req: Request, res: Response, next: NextFunction): Promise<void> {
    const startTime = logger.startOperation(req, 'get_org_role_grants');

    try {
      const username = getEffectiveUsername(req);
      if (!username) {
        throw ServiceValidationError.forField('username', 'Authenticated username is required', {
          operation: 'get_org_role_grants',
          service: 'org_identity_controller',
          path: req.path,
        });
      }

      // Spec 053: the viewer's explicit Retry asks for a recompute — skip the cache read, still write.
      const bypassCache = req.query[ORG_ROLE_GRANTS_REFRESH_PARAM] === '1';
      const grants: RoleGrantsResponse = await this.orgRoleGrantsService.getRoleGrants(req, username, bypassCache);
      // Both run only for a caller who holds nothing, and neither can throw — a failed lookup reports
      // itself on the wire so the client can say "unknown" instead of asserting something wrong.
      // Epic #5845 — the all employee view rests on a verified company email and a present employer, so it runs alongside them.
      const [claManagerOrgs, affiliation, employeeView] = await Promise.all([
        this.claOnlyOrgs.getRoleGrantClaManagerOrgs(req, grants),
        this.affiliation.getRoleGrantAffiliation(req, grants),
        this.employeeView.getRoleGrantEmployeeView(req, grants),
      ]);
      const result: RoleGrantsResponse = { ...grants, ...claManagerOrgs, ...affiliation, ...employeeView };

      logger.success(req, 'get_org_role_grants', startTime, {
        writer_count: result.writers.length,
        auditor_count: result.auditors.length,
        cla_manager_org_count: result.claManagerOrgs?.length ?? 0,
        cla_manager_lookup: result.claManagerLookup,
        affiliation_lookup: result.affiliation?.lookup,
        affiliation_has_employer: result.affiliation?.hasEmployer,
        affiliation_employer_is_member: result.affiliation?.employerIsMember,
        employee_view: !!result.employeeView,
        employee_view_lookup: result.employeeViewLookup,
        lookup_outcome: result.lookupOutcome,
        staff_check: result.staffCheck,
      });

      res.setHeader('Cache-Control', 'no-store');
      // Spec 053 FR-011: the reference the page shows must be findable in the logs. It is the id the
      // service logged with the failing computation — which, within the short cache window, may be an
      // earlier request's — so it travels in its own header rather than as this request's `X-Request-Id`.
      if (result.correlationId) {
        res.setHeader(ORG_ROLE_GRANTS_CORRELATION_HEADER, result.correlationId);
      }
      res.json(result);
    } catch (error) {
      next(error);
    }
  }

  public async getRollUpSet(req: Request, res: Response, next: NextFunction): Promise<void> {
    const startTime = logger.startOperation(req, 'get_org_roll_up_set');

    try {
      const username = getEffectiveUsername(req);
      if (!username) {
        throw ServiceValidationError.forField('username', 'Authenticated username is required', {
          operation: 'get_org_roll_up_set',
          service: 'org_identity_controller',
          path: req.path,
        });
      }

      const bypassCache = req.query[ORG_ROLE_GRANTS_REFRESH_PARAM] === '1';
      const anchor = getStringQueryParam(req, ORG_ROLL_UP_SET_ANCHOR_PARAM);
      const anchorUid = anchor !== undefined && ORG_ACCOUNT_ID_PATTERN.test(anchor) ? anchor : null;
      if (req.query[ORG_ROLL_UP_SET_ANCHOR_PARAM] !== undefined && anchorUid === null) {
        throw ServiceValidationError.forField(ORG_ROLL_UP_SET_ANCHOR_PARAM, 'Invalid company id format', {
          operation: 'get_org_roll_up_set',
          service: 'org_identity_controller',
          path: req.path,
        });
      }
      const result: OrgRollUpSetResponse = await this.orgRoleGrantsService.getRollUpSet(req, username, bypassCache, anchorUid);

      logger.success(req, 'get_org_roll_up_set', startTime, {
        family_count: result.families.length,
        org_count: result.families.reduce((total, family) => total + family.orgs.length, 0),
        lookup_outcome: result.lookupOutcome,
        anchored: anchorUid !== null,
      });

      res.setHeader('Cache-Control', 'no-store');
      res.json(result);
    } catch (error) {
      next(error);
    }
  }

  /**
   * Spec 050 — `GET /api/orgs/resolve/:segment[?prefer=<uid>]`. Resolves an Org Lens address
   * segment (lowercase slug or 18-char SFID) to the organization it names, for this caller only:
   * query-service applies per-row `auditor` filtering upstream, so "no such org" and "no access"
   * are the same 404 (DR-002). `prefer` — the caller's current selection — breaks a same-slug tie
   * (DR-007 §4); when it cannot, 409 tells the client to treat the address as not found. See
   * contracts/bff-org-slug-transport.md §3.
   */
  public async resolveSegment(req: Request, res: Response, next: NextFunction): Promise<void> {
    const startTime = logger.startOperation(req, 'resolve_org_segment');
    res.setHeader('Cache-Control', 'private, no-store');

    try {
      const segment = req.params['segment'] ?? '';
      this.assertNonEmpty(segment, 'segment', 'resolve_org_segment', req.path);
      const preferRaw = req.query['prefer'];
      const prefer = typeof preferRaw === 'string' && preferRaw.length > 0 ? preferRaw : undefined;

      const resolution = await this.orgSlugResolver.resolveSegment(req, segment, prefer);
      const segmentKind = ORG_ACCOUNT_ID_PATTERN.test(segment.trim()) ? 'sfid' : 'slug';

      const cache = resolution.cache;
      if (resolution.outcome === 'hit') {
        logger.success(req, 'resolve_org_segment', startTime, {
          segment_kind: segmentKind,
          outcome: 'hit',
          cache,
          uid: resolution.org.uid,
          cla_only: resolution.org.claOnly === true,
        });
        res.json(resolution.org);
        return;
      }
      if (resolution.outcome === 'ambiguous') {
        // Never log the segment's owners here — the caller has not resolved to any of them.
        logger.success(req, 'resolve_org_segment', startTime, {
          segment_kind: segmentKind,
          outcome: 'ambiguous',
          cache,
          has_prefer: !!prefer,
          status_code: 409,
        });
        res.status(409).json({ error: 'Company address is ambiguous' });
        return;
      }
      logger.success(req, 'resolve_org_segment', startTime, { segment_kind: segmentKind, outcome: 'miss', cache, status_code: 404 });
      res.status(404).json({ error: 'Company not found' });
    } catch (error) {
      // Any query-service failure ⇒ 502 (FR-020: the client lets an SFID through and treats a slug
      // as not found). Query-service answers "no rows" with an empty 200, so an upstream 4xx — a
      // routing 404, a 409, a 429 — is a transport failure, never an answer about the address; only
      // the resolver's own outcomes (200/404/409) and local validation (400) may carry those codes.
      // The one exception: the employee-view qualification could not be verified (epic #5845). That is a retriable 503 with
      // its code, not a transport failure of query-service, so the client does not cache it as "not found".
      if (error instanceof MicroserviceError && error.statusCode === 503 && error.code === 'ROLE_GRANTS_UNAVAILABLE') {
        // The central handler answers with the error's own status and `{ error, code }` (plus its path), logging it once.
        next(error);
        return;
      }
      if (error instanceof MicroserviceError) {
        logger.warning(req, 'resolve_org_segment', 'Upstream failure', { err: error, upstream_status: error.statusCode, outcome: 'upstream_error' });
        res.status(502).json({ error: 'Upstream query-service failure' });
        return;
      }
      next(error);
    }
  }

  /** Canonical-record endpoint backing `/uid/:uid` and `/:id` — both keyed by the org account id (18-char SFID, spec 002). See contracts/bff-org-canonical-record.md. */
  public async getCanonicalRecord(req: Request, res: Response, next: NextFunction): Promise<void> {
    const startTime = logger.startOperation(req, 'get_org_canonical_record');

    try {
      const uid = this.extractUid(req);

      const record = await this.fetchCanonicalRecord(req, uid);
      if (!record) {
        res.status(404).json({ error: 'Company not found' });
        logger.success(req, 'get_org_canonical_record', startTime, { uid, status_code: 404 });
        return;
      }

      const response = this.toCanonicalRecord(record);

      logger.success(req, 'get_org_canonical_record', startTime, {
        uid: response.uid,
        has_parent: !!response.parentUid,
      });

      res.setHeader('Cache-Control', 'no-store');
      res.json(response);
    } catch (error) {
      // Map member-service 5xx/408 → 502 Bad Gateway per FR-020. Resolver upstream failures bubble here too.
      if (error instanceof MicroserviceError && (error.statusCode >= 500 || error.statusCode === 408)) {
        logger.warning(req, 'get_org_canonical_record', 'Upstream failure', { err: error, upstream_status: error.statusCode });
        res.status(502).json({ error: 'Upstream member-service failure' });
        return;
      }
      // 404 → 404 with deliberate no-information-leak envelope.
      if (error instanceof MicroserviceError && error.statusCode === 404) {
        res.status(404).json({ error: 'Company not found' });
        return;
      }
      next(error);
    }
  }

  /** Spec 021 — `PUT /api/orgs/uid/:uid`. Partial-update proxy to member-service `PUT /b2b_orgs/{uid}`. Returns the full updated canonical record so the client can refresh the read-only view without an extra GET (FR-016). */
  public async updateOrg(req: Request, res: Response, next: NextFunction): Promise<void> {
    const startTime = logger.startOperation(req, 'update_org_canonical_record');

    try {
      const uid = req.params['uid'];
      this.assertNonEmpty(uid, 'uid', 'update_org_canonical_record', req.path);
      if (!ORG_ACCOUNT_ID_PATTERN.test(uid)) {
        throw ServiceValidationError.forField('uid', 'Invalid company identifier', {
          operation: 'update_org_canonical_record',
          service: 'org_identity_controller',
          path: req.path,
        });
      }

      const update = this.toMemberServiceUpdate(req.body as OrgUpdateRequest | undefined);

      const raw = await this.microserviceProxy.proxyRequest<MemberServiceB2bOrgResponse>(
        req,
        'LFX_V2_SERVICE',
        `/b2b_orgs/${encodeURIComponent(uid)}`,
        'PUT',
        undefined,
        update
      );

      const response = this.toCanonicalRecord(raw);

      logger.success(req, 'update_org_canonical_record', startTime, { uid, field_count: Object.keys(update).length });
      res.setHeader('Cache-Control', 'no-store');
      res.json(response);
    } catch (error) {
      if (error instanceof MicroserviceError && error.statusCode === 403) {
        logger.warning(req, 'update_org_canonical_record', 'Upstream rejected with 403', { err: error });
        res.status(403).json({ error: 'You no longer have permission to edit this company.' });
        return;
      }
      if (error instanceof MicroserviceError && error.statusCode === 404) {
        res.status(404).json({ error: 'Company not found' });
        return;
      }
      if (error instanceof MicroserviceError && (error.statusCode >= 500 || error.statusCode === 408)) {
        logger.warning(req, 'update_org_canonical_record', 'Upstream failure', { err: error, upstream_status: error.statusCode });
        res.status(502).json({ error: 'Unable to save changes. Please try again.' });
        return;
      }
      next(error);
    }
  }

  /**
   * LFXV2-3288 — `POST /api/orgs/uid/:uid/logo`. BFF proxy leg to member-service's
   * `POST /b2b_orgs/{uid}/logo` (LFXV2-2016): forwards the browser's raw upload using the caller's
   * own access token (never M2M) and reuses the already-buffered request body (no streaming) — the
   * settled transport contract from the object-storage skill (PR #67). Member-service owns the S3
   * write + Salesforce `Logo_URL__c` patch; this BFF does not touch object storage directly.
   *
   * The *request* body is a pass-through; the **response is not**. member-service's
   * `MemberServiceB2bOrgResponse` is remapped through `toCanonicalRecord` into the BFF's
   * `OrgCanonicalRecord` contract (`logo_url` → `logoUrl`, `primary_domain` → `primaryDomain`,
   * `number_of_employees` → `numberOfEmployees`, …, with `uid`/`accountId` both anchored to
   * `sfid ?? uid`). Upstream response headers are deliberately dropped rather than forwarded:
   * the ETag fetched below is an *internal* concurrency token for the If-Match precondition, not a
   * cache validator for the browser, so re-emitting it would invite a client to send an
   * `If-None-Match` this endpoint does not honour. The response is sent `Cache-Control: no-store`.
   */
  public async uploadLogo(req: Request, res: Response, next: NextFunction): Promise<void> {
    const startTime = logger.startOperation(req, 'upload_org_logo', {
      // Client-controlled and unbounded until the checks below run — cap them so a crafted header can't bloat the log line.
      content_type: this.truncateForLog(req.headers['content-type']),
      content_length: this.truncateForLog(req.headers['content-length']),
    });

    try {
      const uid = req.params['uid'];
      this.assertNonEmpty(uid, 'uid', 'upload_org_logo', req.path);
      if (!ORG_ACCOUNT_ID_PATTERN.test(uid)) {
        throw ServiceValidationError.forField('uid', 'Invalid company identifier', {
          operation: 'upload_org_logo',
          service: 'org_identity_controller',
          path: req.path,
        });
      }

      const rawContentType = req.headers['content-type'];
      const contentType = (Array.isArray(rawContentType) ? rawContentType[0] : rawContentType || '').split(';')[0].trim();
      if (!(ALLOWED_ORG_LOGO_MIME_TYPES as readonly string[]).includes(contentType)) {
        throw ServiceValidationError.forField('content-type', `Unsupported logo content type: ${contentType || 'unknown'}`, {
          operation: 'upload_org_logo',
          service: 'org_identity_controller',
          path: req.path,
        });
      }

      const buffer: unknown = req.body;
      // `Array.isArray` is redundant against `Buffer.isBuffer` at runtime; it is kept because CodeQL's
      // js/type-confusion only clears the express body once the array shape is excluded explicitly.
      if (Array.isArray(buffer) || !Buffer.isBuffer(buffer) || buffer.length === 0) {
        throw ServiceValidationError.forField('body', 'Request body must contain logo image data', {
          operation: 'upload_org_logo',
          service: 'org_identity_controller',
          path: req.path,
        });
      }

      // member-service's upload-b2b-org-logo requires If-Match (unlike the sibling org-update
      // endpoint) so it can detect a concurrent write before it repoints Logo_URL__c — fetch a
      // fresh ETag immediately beforehand so this request always carries a current one.
      const { headers: orgHeaders } = await this.microserviceProxy.proxyRequestWithResponse<MemberServiceB2bOrgResponse>(
        req,
        'LFX_V2_SERVICE',
        `/b2b_orgs/${encodeURIComponent(uid)}`,
        'GET'
      );
      const ifMatch = orgHeaders[HTTP_HEADERS.ETAG.toLowerCase()] || orgHeaders[HTTP_HEADERS.ETAG];
      if (!ifMatch) {
        // Forwarding an absent ETag would stringify to the literal "undefined", which satisfies
        // member-service's Required("if_match") and then fails the Salesforce compare — surfacing
        // as a 409 "updated elsewhere" the user can never clear by refreshing. Fail closed instead,
        // matching ETagService.fetchWithETag's ETAG_MISSING handling.
        logger.warning(req, 'upload_org_logo', 'ETag header absent from the pre-upload fetch', { uid, available_headers: Object.keys(orgHeaders) });
        res.status(502).json({ error: 'Unable to upload logo. Please try again.' });
        return;
      }

      const raw = await this.microserviceProxy.proxyRequest<MemberServiceB2bOrgResponse>(
        req,
        'LFX_V2_SERVICE',
        `/b2b_orgs/${encodeURIComponent(uid)}/logo`,
        'POST',
        undefined,
        buffer,
        { [HTTP_HEADERS.CONTENT_TYPE]: contentType, [HTTP_HEADERS.IF_MATCH]: ifMatch }
      );

      const response = this.toCanonicalRecord(raw);

      logger.success(req, 'upload_org_logo', startTime, { uid, logo_url: response.logoUrl });
      res.setHeader('Cache-Control', 'no-store');
      res.json(response);
    } catch (error) {
      if (error instanceof ServiceValidationError) {
        next(error);
        return;
      }
      if (error instanceof MicroserviceError && error.statusCode === 403) {
        logger.warning(req, 'upload_org_logo', 'Upstream rejected with 403', { err: error });
        res.status(403).json({ error: 'You no longer have permission to edit this company.' });
        return;
      }
      if (error instanceof MicroserviceError && error.statusCode === 404) {
        res.status(404).json({ error: 'Company not found' });
        return;
      }
      if (error instanceof MicroserviceError && error.statusCode === 412) {
        logger.warning(req, 'upload_org_logo', 'Upstream rejected with 412 (org changed since the pre-upload fetch)', { err: error });
        res.status(409).json({ error: 'This company was updated elsewhere. Refresh the page and try again.' });
        return;
      }
      if (error instanceof MicroserviceError && (error.statusCode >= 500 || error.statusCode === 408)) {
        logger.warning(req, 'upload_org_logo', 'Upstream failure', { err: error, upstream_status: error.statusCode });
        res.status(502).json({ error: 'Unable to upload logo. Please try again.' });
        return;
      }
      next(error);
    }
  }

  /**
   * Spec 023/002 — `GET /api/orgs/uid/:uid/addresses`. The route uid is the org account id (18-char SFID); queries the Snowflake platinum table directly, maps SHIPPING→primaryAddress and BILLING→billingAddress. Returns 200 with nulls for lookup/data failures; validation errors still propagate.
   *
   * Access model: auth-gated, NOT org-membership-gated. Any authenticated LFX user can fetch any org's addresses by uid — deliberately matching the canonical-record route (`GET /api/orgs/uid/:uid`), since org profile/address data is treated as non-secret among authenticated LFX users. Do not add an FGA grant check here without a product decision.
   */
  public async getOrgAddresses(req: Request, res: Response, next: NextFunction): Promise<void> {
    const startTime = logger.startOperation(req, 'get_org_addresses');
    const emptyResponse = { primaryAddress: null, billingAddress: null, fieldStates: ORG_PROFILE_ADDRESS_FIELD_STATES_MEASURED };

    try {
      const uid = req.params['uid'];
      this.assertNonEmpty(uid, 'uid', 'get_org_addresses', req.path);
      if (!ORG_ACCOUNT_ID_PATTERN.test(uid)) {
        throw ServiceValidationError.forField('uid', 'Invalid company identifier', {
          operation: 'get_org_addresses',
          service: 'org_identity_controller',
          path: req.path,
        });
      }
    } catch (error) {
      next(error);
      return;
    }

    // Spec 002: the route uid IS the org account id (SFID); query Snowflake directly (no resolver).
    const uid = req.params['uid']!;
    const sfid: string = uid;

    try {
      const result = await this.orgLensAddressesService.getAddresses(sfid);

      logger.success(req, 'get_org_addresses', startTime, {
        uid,
        sfid,
        has_primary: !!result.primaryAddress,
        has_billing: !!result.billingAddress,
      });

      res.setHeader('Cache-Control', 'no-store');
      res.json(result);
    } catch (error) {
      if (error instanceof ServiceValidationError) {
        next(error);
        return;
      }
      logger.warning(req, 'get_org_addresses', 'Address warehouse lookup failed; returning empty', { err: error, uid, sfid });
      res.setHeader('Cache-Control', 'no-store');
      res.json(emptyResponse);
    }
  }

  /** Extracts and validates the org account id (SFID) from `/uid/:uid` or the catch-all `/:id` route (spec 002). */
  private extractUid(req: Request): string {
    const uid = req.params['uid'] ?? req.params['id'];
    this.assertNonEmpty(uid, 'uid', 'get_org_canonical_record', req.path);
    if (!ORG_ACCOUNT_ID_PATTERN.test(uid)) {
      throw ServiceValidationError.forField('uid', 'Invalid company identifier', {
        operation: 'get_org_canonical_record',
        service: 'org_identity_controller',
        path: req.path,
      });
    }
    return uid;
  }

  private truncateForLog(value: string | string[] | undefined, max = 128): string | undefined {
    const raw = Array.isArray(value) ? value[0] : value;
    if (raw === undefined) return undefined;
    return raw.length > max ? `${raw.slice(0, max)}…` : raw;
  }

  private assertNonEmpty(value: string | undefined, field: string, operation: string, path: string): asserts value is string {
    if (typeof value !== 'string' || value.trim() === '') {
      throw ServiceValidationError.forField(field, `${field} is required`, { operation, service: 'org_identity_controller', path });
    }
  }

  private async fetchCanonicalRecord(req: Request, uid: string): Promise<MemberServiceB2bOrgResponse | null> {
    try {
      return await this.microserviceProxy.proxyRequest<MemberServiceB2bOrgResponse>(req, 'LFX_V2_SERVICE', `/b2b_orgs/${encodeURIComponent(uid)}`, 'GET');
    } catch (error) {
      // 404 collapses to null so the caller emits a consistent envelope; re-throw 5xx so the catch above maps to 502.
      if (error instanceof MicroserviceError && error.statusCode === 404) return null;
      throw error;
    }
  }

  /** Spec 021 — Whitelist + camelCase → snake_case transform for the PUT body; `name`/`logoUrl` stripped (FR-011/012); `undefined` omitted to preserve upstream "no change" semantics. */
  private toMemberServiceUpdate(body: OrgUpdateRequest | undefined): MemberServiceB2bOrgUpdateBody {
    const payload: MemberServiceB2bOrgUpdateBody = {};
    if (!body || typeof body !== 'object') return payload;

    if (body.description !== undefined) payload.description = body.description;
    if (body.website !== undefined) payload.website = body.website;
    if (body.industry !== undefined) payload.industry = body.industry;
    if (body.sector !== undefined) payload.sector = body.sector;
    if (body.crunchBaseUrl !== undefined) payload.crunch_base_url = body.crunchBaseUrl;
    if (body.numberOfEmployees !== undefined) payload.number_of_employees = body.numberOfEmployees;

    return payload;
  }

  /** Transforms member-service snake_case response to the BFF camelCase contract. */
  private toCanonicalRecord(raw: MemberServiceB2bOrgResponse): OrgCanonicalRecord {
    // Spec 002: member-service v0.7.0 makes the canonical b2b_org uid the 18-char SFID, so the
    // account id IS the uid (no resolver). Prefer an explicit sfid if upstream ever serializes one.
    const accountId = raw.sfid ?? raw.uid;
    return {
      // Spec 002: uid and accountId are the same canonical 18-char SFID. Anchor both to `accountId`
      // so they can never diverge if member-service later serializes `sfid` separately.
      uid: accountId,
      accountId,
      name: raw.name,
      description: raw.description ?? null,
      website: raw.website ?? null,
      primaryDomain: raw.primary_domain ?? null,
      logoUrl: raw.logo_url ?? null,
      industry: raw.industry ?? null,
      sector: raw.sector ?? null,
      numberOfEmployees: raw.number_of_employees ?? null,
      crunchBaseUrl: raw.crunch_base_url ?? null,
      updatedAt: raw.updated_at ?? null,
      parentUid: raw.parent_uid ?? null,
      isMember: raw.is_member ?? false,
      // Spec 050: URL-identity slug derived by member-service from the org name; the uid→slug
      // fallback for a selection that is not in the current org-items list.
      slug: raw.slug ?? null,
      companyKind: 'account',
      fieldStates: ORG_PROFILE_ACCOUNT_FIELD_STATES_MEASURED,
    };
  }
}
