// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { ACCESS_CHECK_BATCH_SIZE } from '@lfx-one/shared/constants';
import {
  AccessCheckAccessType,
  AccessCheckApiRequest,
  AccessCheckApiResponse,
  AccessCheckRequest,
  AccessCheckResourceType,
  ApiRequestOptions,
} from '@lfx-one/shared/interfaces';
import { Request } from 'express';

import { MicroserviceError } from '../errors';
import { logger } from '../services/logger.service';
import { MicroserviceProxyService } from './microservice-proxy.service';

/**
 * Service for checking user access permissions on resources
 */
export class AccessCheckService {
  private microserviceProxy: MicroserviceProxyService;

  public constructor() {
    this.microserviceProxy = new MicroserviceProxyService();
  }

  /**
   * Check access permissions for multiple resources
   * @param req Express request object with auth context
   * @param resources Array of resources to check access for
   * @param options Optional per-call overrides (e.g. explicit bearer token)
   * @returns Map keyed by "id#access" to their access status (e.g. "meeting-1#organizer")
   *
   * Note: for calls with more than ACCESS_CHECK_BATCH_SIZE resources, `performCheck` fans out
   * with Promise.allSettled and absorbs per-chunk failures — failed chunks are absent from the
   * result map (defaulting to false at lookup) rather than propagating. The all-false fallback
   * map here is only returned when a single-batch call (≤ACCESS_CHECK_BATCH_SIZE resources)
   * throws before any settling occurs.
   */
  public async checkAccess(req: Request, resources: AccessCheckRequest[], options?: ApiRequestOptions): Promise<Map<string, boolean>> {
    if (resources.length === 0) {
      return new Map();
    }

    const { operationName, startTime } = this.beginCheckOperation(req, resources);

    try {
      // success/warning logged inside performCheck; only error is logged here on propagation.
      return await this.performCheck(req, resources, operationName, startTime, options);
    } catch (error) {
      logger.error(req, operationName, startTime, error, {
        request_count: resources.length,
        fallback_behavior: 'returning no access',
      });

      // Return map with all false values as fallback
      const fallbackMap = new Map<string, boolean>();
      for (const resource of resources) {
        fallbackMap.set(`${resource.id}#${resource.access}`, false);
      }
      return fallbackMap;
    }
  }

  /**
   * Check access permissions for multiple resources, letting upstream failures propagate instead
   * of degrading to "no access". For callers that must distinguish "resolved: no access" (403)
   * from "couldn't verify" (503) — `checkAccess`'s fallback collapses that distinction.
   *
   * When the resource count exceeds ACCESS_CHECK_BATCH_SIZE, requests are split into chunks and
   * fanned out with Promise.allSettled. Any per-chunk failure (including total batch failure)
   * causes this method to throw after all chunks have settled and per-chunk WARNs have been
   * logged — preserving the strict error-propagation contract across all batch sizes.
   * @param req Express request object with auth context
   * @param resources Array of resources to check access for
   * @param options Optional per-call overrides (e.g. explicit bearer token)
   * @returns Map keyed by "id#access" to their access status
   */
  public async checkAccessStrict(req: Request, resources: AccessCheckRequest[], options?: ApiRequestOptions): Promise<Map<string, boolean>> {
    if (resources.length === 0) {
      return new Map();
    }

    const { operationName, startTime } = this.beginCheckOperation(req, resources);
    try {
      // success/warning logged inside performCheck; only error is logged here on propagation.
      return await this.performCheck(req, resources, operationName, startTime, options, true);
    } catch (error) {
      // Unlike checkAccess, this rethrows rather than degrading — but still logs, so a failed
      // strict check leaves the same terminal error record as any other failed operation instead
      // of a started-but-never-finished one.
      logger.error(req, operationName, startTime, error, { request_count: resources.length });
      throw error;
    }
  }

  /**
   * Check access for a single resource (convenience method)
   * @param req Express request object with auth context
   * @param resource Resource to check access for
   * @param options Optional per-call overrides (e.g. explicit bearer token)
   * @returns Boolean indicating whether user has access
   */
  public async checkSingleAccess(req: Request, resource: AccessCheckRequest, options?: ApiRequestOptions): Promise<boolean> {
    const results = await this.checkAccess(req, [resource], options);
    return results.get(`${resource.id}#${resource.access}`) || false;
  }

  /**
   * Check access for a single resource, propagating upstream failures. See `checkAccessStrict`.
   * @param req Express request object with auth context
   * @param resource Resource to check access for
   * @param options Optional per-call overrides (e.g. explicit bearer token)
   * @returns Boolean indicating whether user has access
   */
  public async checkSingleAccessStrict(req: Request, resource: AccessCheckRequest, options?: ApiRequestOptions): Promise<boolean> {
    const results = await this.checkAccessStrict(req, [resource], options);
    return results.get(`${resource.id}#${resource.access}`) || false;
  }

  /**
   * Add writer access field to multiple resources automatically
   * @param req Express request object with auth context
   * @param resources Array of resource objects with uid or id field
   * @param resourceType Type of resource (project, meeting, committee)
   * @param accessType Type of access to check (default: writer)
   * @param options Optional per-call overrides (e.g. explicit bearer token)
   * @returns Array of resources with writer field added
   */
  public async addAccessToResources<T extends { uid: string } | { id: string }>(
    req: Request,
    resources: T[],
    resourceType: AccessCheckResourceType,
    accessType: AccessCheckAccessType = 'writer',
    options?: ApiRequestOptions
  ): Promise<(T & { writer?: boolean })[]> {
    if (resources.length === 0) {
      return resources;
    }

    // Create access check requests for all resources
    const accessCheckRequests: AccessCheckRequest[] = resources.map((resource) => ({
      resource: resourceType,
      id: this.getResourceId(resource),
      access: accessType,
    }));

    // Perform batch access check
    const accessResults = await this.checkAccess(req, accessCheckRequests, options);

    // Add access field to each resource
    return resources.map((resource) => ({
      ...resource,
      [accessType]: accessResults.get(`${this.getResourceId(resource)}#${accessType}`) || false,
    }));
  }

  /**
   * Add writer access field to a single resource automatically
   * @param req Express request object with auth context
   * @param resource Single resource object with uid or id field
   * @param resourceType Type of resource (project, meeting, committee)
   * @param accessType Type of access to check (default: writer)
   * @param options Optional per-call overrides (e.g. explicit bearer token)
   * @returns Resource with writer field added
   */
  public async addAccessToResource<T extends { uid: string } | { id: string }>(
    req: Request,
    resource: T,
    resourceType: AccessCheckResourceType,
    accessType: AccessCheckAccessType = 'writer',
    options?: ApiRequestOptions
  ): Promise<T & { writer?: boolean }> {
    const resourceId = this.getResourceId(resource);
    logger.debug(req, 'add_access_to_resource', 'Adding access to resource', {
      resource_type: resourceType,
      resource_id: resourceId,
      access_type: accessType,
    });

    const hasAccess = await this.checkSingleAccess(
      req,
      {
        resource: resourceType,
        id: resourceId,
        access: accessType,
      },
      options
    );

    return {
      ...resource,
      [accessType]: hasAccess,
    };
  }

  /**
   * Adds `organizer` and `can_review_summary` to past meetings (`v1_past_meeting`).
   *
   * `can_review_summary` maps to the FGA relation `v1_past_meeting#summary_approver` (`organizer or host`),
   * the relation the meeting service's summary PUT rule checks, so a Meeting Host can review and approve an
   * AI summary without holding `organizer` (which also gates updating and deleting the past meeting).
   *
   * The two relations are checked in separate parallel calls on purpose: `checkAccess` degrades a failed
   * call to all-false, so an environment whose OpenFGA model has no `summary_approver` yet loses only the
   * host grant and never takes `organizer` down with it. The flag is also true for an organizer, because
   * `summary_approver` includes `organizer`, so organizers keep working in that window.
   * @param req Express request object with auth context
   * @param resources Past meetings with a uid or id field (the id the `v1_past_meeting` grants are keyed by)
   * @param options Optional per-call overrides (e.g. explicit bearer token)
   * @returns Past meetings with `organizer` and `can_review_summary` set
   */
  public async addPastMeetingSummaryAccessToResources<T extends { uid: string } | { id: string }>(
    req: Request,
    resources: T[],
    options?: ApiRequestOptions
  ): Promise<(T & { organizer?: boolean; can_review_summary?: boolean })[]> {
    if (resources.length === 0) {
      return resources;
    }

    const [withOrganizer, approverResults] = await Promise.all([
      this.addAccessToResources(req, resources, 'v1_past_meeting', 'organizer', options) as Promise<(T & { organizer?: boolean })[]>,
      this.checkAccess(
        req,
        resources.map((resource) => ({ resource: 'v1_past_meeting' as const, id: this.getResourceId(resource), access: 'summary_approver' as const })),
        options
      ),
    ]);

    return withOrganizer.map((resource) => ({
      ...resource,
      can_review_summary: resource.organizer === true || approverResults.get(`${this.getResourceId(resource)}#summary_approver`) === true,
    }));
  }

  /**
   * Adds the `writer` field to projects, resolved from `writer_guard` rather than bare `writer`.
   * Staff whose project access comes from a per-project `global_writer` team grant hold
   * `writer_guard` without holding `writer`. The field keeps the name `writer`
   * because the frontend's edit affordances and `writer.guard.ts` read it by that name —
   * `addAccessToResources` would name it `writer_guard`.
   */
  public async addProjectWriterToResources<T extends { uid: string } | { id: string }>(req: Request, projects: T[]): Promise<(T & { writer: boolean })[]> {
    const results = await this.checkAccess(
      req,
      projects.map((project) => ({ resource: 'project', id: this.getResourceId(project), access: 'writer_guard' }))
    );
    return projects.map((project) => ({ ...project, writer: results.get(`${this.getResourceId(project)}#writer_guard`) || false }));
  }

  /** Single-project form of {@link addProjectWriterToResources}. */
  public async addProjectWriterToResource<T extends { uid: string } | { id: string }>(req: Request, project: T): Promise<T & { writer: boolean }> {
    const writer = await this.checkSingleAccess(req, { resource: 'project', id: this.getResourceId(project), access: 'writer_guard' });
    return { ...project, writer };
  }

  private getResourceId(resource: { uid: string } | { id: string }): string {
    return 'uid' in resource ? resource.uid : resource.id;
  }

  private beginCheckOperation(req: Request, resources: AccessCheckRequest[]): { operationName: string; startTime: number } {
    const resourceTypes = [...new Set(resources.map((r) => r.resource))];
    const operationName = `check_access_permissions_${resourceTypes.join('_')}`;
    const startTime = logger.startOperation(req, operationName, {
      request_count: resources.length,
      resource_types: resourceTypes,
      access_types: [...new Set(resources.map((r) => r.access))],
    });
    return { operationName, startTime };
  }

  /**
   * Performs the access-check request/response round trip and logs its own completion.
   * Callers own error handling: `checkAccess` degrades, `checkAccessStrict` propagates.
   *
   * When the resource count exceeds ACCESS_CHECK_BATCH_SIZE the tuples are split into bounded
   * chunks and fanned out with Promise.allSettled. Fulfilled chunks are merged; rejected chunks
   * are logged at WARN. When `throwOnChunkFailure` is true (strict path), any chunk rejection
   * causes a throw after all chunks settle and per-chunk WARNs are emitted. When false
   * (degraded path), failed chunks fail closed (keys absent, defaulting to false at lookup).
   * On clean completion logger.success is called; on partial failure logger.warning is called
   * instead so monitoring alerts keyed on success do not fire.
   *
   * Concurrency: all chunks are issued in parallel (no pool cap). LFX has ~500 projects
   * (ACCESS_CHECK_BATCH_SIZE = 100), so the maximum concurrent chunk count is ~5 — the same
   * order of magnitude as sequential concurrent requests from different users, so no concurrency
   * limiter is warranted. If a future caller drives chunk counts into the dozens, revisit with
   * a traversal-slot or p-limit guard (see `acquireTraversalSlot` in project.service.ts).
   */
  private async performCheck(
    req: Request,
    resources: AccessCheckRequest[],
    operationName: string,
    startTime: number,
    options?: ApiRequestOptions,
    throwOnChunkFailure: boolean = false
  ): Promise<Map<string, boolean>> {
    if (resources.length <= ACCESS_CHECK_BATCH_SIZE) {
      const resultMap = await this.performSingleCheck(req, resources, options, throwOnChunkFailure);
      logger.success(req, operationName, startTime, {
        request_count: resources.length,
        granted_count: Array.from(resultMap.values()).filter(Boolean).length,
        batch_count: 1,
      });
      return resultMap;
    }

    const chunks: AccessCheckRequest[][] = [];
    for (let i = 0; i < resources.length; i += ACCESS_CHECK_BATCH_SIZE) {
      chunks.push(resources.slice(i, i + ACCESS_CHECK_BATCH_SIZE));
    }

    const settled = await Promise.allSettled(chunks.map((chunk) => this.performSingleCheck(req, chunk, options, throwOnChunkFailure)));

    const resultMap = new Map<string, boolean>();
    let failedChunks = 0;

    for (let i = 0; i < settled.length; i++) {
      const result = settled[i];
      if (result.status === 'fulfilled') {
        for (const [key, value] of result.value) {
          resultMap.set(key, value);
        }
      } else {
        failedChunks++;
        // Fail closed for the resources in this chunk — their keys are not in the result map,
        // so callers' downstream key lookups will return undefined and default to false.
        // chunk_index is 0-based — "chunk 0" is the first batch, "chunk 1" the second, etc.
        logger.warning(req, operationName, `Access-check batch chunk ${i} failed, failing closed for its resources`, {
          chunk_index: i,
          chunk_count: chunks.length,
          chunk_size: chunks[i].length,
          err: result.reason,
        });
      }
    }

    const sharedMetadata = {
      request_count: resources.length,
      granted_count: Array.from(resultMap.values()).filter(Boolean).length,
      batch_count: chunks.length,
      failed_chunks: failedChunks,
    };

    if (failedChunks > 0) {
      // Log at WARN rather than success — partial results are a recoverable degradation, not a
      // clean completion. A monitoring alert keyed on "operation succeeded" should not fire here.
      // logger.warning has no startTime param, so duration_ms is added manually to preserve
      // latency data for incident correlation. logger.success (else branch) computes duration
      // internally from startTime — this mirrors that same arithmetic for the degraded path.
      logger.warning(req, operationName, `${failedChunks} of ${chunks.length} access-check chunks failed; results are partial`, {
        ...sharedMetadata,
        duration_ms: Date.now() - startTime,
      });

      // Strict callers must be able to distinguish "denied" from "couldn't verify" — throw
      // after all chunks have settled and per-chunk WARNs have been emitted so the terminal
      // warning above always appears in logs before the rethrow. The first rejection reason
      // is surfaced; checkAccessStrict's catch block logs it at ERROR before rethrowing.
      if (throwOnChunkFailure) {
        const firstFailure = settled.find((r) => r.status === 'rejected') as PromiseRejectedResult;
        throw firstFailure.reason;
      }
    } else {
      logger.success(req, operationName, startTime, sharedMetadata);
    }

    return resultMap;
  }

  /**
   * Sends a single POST to the access-check service and parses the response into a map.
   * No transport error handling — `performCheck` owns that boundary. In strict mode a tuple the
   * upstream did not answer is itself an error: the caller needs a verified yes/no, and a missing
   * line is neither.
   */
  private async performSingleCheck(
    req: Request,
    resources: AccessCheckRequest[],
    options?: ApiRequestOptions,
    strict: boolean = false
  ): Promise<Map<string, boolean>> {
    // Transform requests to the expected API format
    const apiRequests = resources.map((resource) => `${resource.resource}:${resource.id}#${resource.access}`);

    const requestPayload: AccessCheckApiRequest = {
      requests: apiRequests,
    };

    // Make the API request. options?.bearerToken (when set) opts the call out of req.bearerToken
    // for parallel-safe fan-out — see ApiRequestOptions.
    const response = await this.microserviceProxy.proxyRequest<AccessCheckApiResponse>(
      req,
      'LFX_V2_SERVICE',
      '/access-check',
      'POST',
      undefined,
      requestPayload,
      undefined,
      options
    );

    // Parse each result string into a lookup keyed by the "resource:id#access" tuple it
    // reports on, rather than trusting positional (array-index) alignment with `resources`.
    // The upstream response can reorder or dedupe entries, so index-based pairing can silently
    // attribute one resource's answer to a different resource.
    const resultByTuple = new Map<string, { hasAccess: boolean }>();
    for (const resultString of response.results) {
      if (!resultString || typeof resultString !== 'string') {
        continue;
      }

      // Format: "resource:id#access@user:username\ttrue/false"
      const parts = resultString.split('\t');
      if (parts.length < 2) {
        continue;
      }

      const accessPart = parts[0];
      const status = parts[1]?.trim().toLowerCase();
      // Strict callers need a verified yes/no; any other status leaves the tuple unresolved so the
      // omission check below reports it instead of reading it as a denial.
      if (strict && status !== 'true' && status !== 'false') {
        continue;
      }
      const hasAccess = status === 'true';
      // The tuple this line reports on excludes the "@user:username" suffix; only its position
      // (via userMatch.index) is needed to strip it — the username itself has no reader.
      const userMatch = accessPart?.match(/@user:(.+)$/);
      const tuple = userMatch ? accessPart.slice(0, userMatch.index) : accessPart;

      resultByTuple.set(tuple, { hasAccess });
    }

    // Map results back to resource IDs by re-deriving the same tuple each request sent
    const resultMap = new Map<string, boolean>();

    for (const resource of resources) {
      const tuple = `${resource.resource}:${resource.id}#${resource.access}`;
      const result = resultByTuple.get(tuple);

      if (result === undefined && strict) {
        throw new MicroserviceError(`Access-check response did not resolve ${tuple}`, 502, 'ACCESS_CHECK_INCOMPLETE', {
          service: 'LFX_V2_SERVICE',
          path: '/access-check',
        });
      }
      // Fail closed when the upstream response omits this tuple
      resultMap.set(`${resource.id}#${resource.access}`, result?.hasAccess ?? false);
    }

    return resultMap;
  }
}
