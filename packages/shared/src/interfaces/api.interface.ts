// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

/**
 * Configuration options for API client initialization
 * @description Settings for HTTP client behavior and retry logic
 */
export interface ApiClientConfig {
  /** Request timeout in milliseconds */
  timeout?: number;
  /** Number of retry attempts for failed requests */
  retryAttempts?: number;
  /** Delay between retry attempts in milliseconds */
  retryDelay?: number;
}

/**
 * Per-request options for the server-side API client
 * @description Overrides applied to a single upstream request
 */
export interface ApiRequestOptions {
  /** Per-request timeout in milliseconds; falls back to the client's configured default (`ApiClientConfig.timeout`, default 30s) */
  timeoutMs?: number;
  /** Absolute epoch-ms deadline shared by a multi-request operation; each request uses only the remaining budget. */
  deadlineAt?: number;
  /**
   * Per-request bearer token override. When set, this token is used for the Authorization header
   * instead of `req.bearerToken`. Lets callers fan out parallel requests that need different
   * identities (e.g. user token for FGA checks alongside M2M token for public data fetches)
   * without mutating the shared `req.bearerToken` field — which would race across the parallel
   * calls and silently attribute one call's identity to another.
   */
  bearerToken?: string;
  /**
   * Aborts the upstream call early, e.g. when the browser that asked for it disconnects, so a live
   * platform read is not left running for nobody. The timeout still applies alongside it.
   */
  signal?: AbortSignal;
}

/**
 * Standardized API response wrapper
 * @description Generic response structure for all API endpoints
 */
export interface ApiResponse<T = unknown> {
  /** Response payload data */
  data: T;
  /** HTTP status code */
  status: number;
  /** HTTP status text */
  statusText: string;
  /** Response headers as key-value pairs */
  headers: Record<string, string>;
}

/**
 * Microservice URL configuration
 * @description Service endpoint URLs for different environments
 */
export interface MicroserviceUrls {
  /** LFX V2 service base URL (API gateway fronting query-service, member-service, etc.) */
  LFX_V2_SERVICE: string;
  /** Member-service base URL; defaults to LFX_V2_SERVICE. Override to route only `/b2b_orgs/*` calls elsewhere (e.g. a locally-run member-service). */
  LFX_V2_MEMBER_SERVICE: string;
  /** Committee-service base URL; defaults to LFX_V2_SERVICE. Override to route only `/committees/*` calls elsewhere (e.g. a locally-run committee-service). */
  LFX_V2_COMMITTEE_SERVICE: string;
  /** Campaign-service base URL; defaults to LFX_V2_SERVICE. Override to route only the project-scoped briefs, campaigns and jobs calls elsewhere (e.g. a locally-run campaign-service). */
  LFX_V2_CAMPAIGN_SERVICE: string;
  /** Formation-service base URL; defaults to LFX_V2_SERVICE. Override to route only `/formations/*` calls elsewhere (e.g. a locally-run formation-service, or dev while the BFF otherwise talks to prod). */
  LFX_V2_FORMATION_SERVICE: string;
  /** Marketing OS base URL; defaults to LFX_V2_SERVICE. Override to route only `/projects/{uid}/marketing-os/*` calls elsewhere (e.g. a locally-run Marketing OS). */
  LFX_V2_MARKETING_OS_SERVICE: string;
  /** Event-service base URL. No fallback: empty when `LFX_V2_EVENT_SERVICE` is unset, and the proxy refuses the call (the wallet pass then stays off). */
  LFX_V2_EVENT_SERVICE: string;
}

/**
 * Individual item in query service responses
 * @description Standardized structure for resource items
 */
export interface QueryServiceItem<T = unknown> {
  /** Resource type identifier */
  type: string;
  /** Unique resource identifier */
  id: string;
  /** Resource data payload */
  data: T;
}

/**
 * Query service response wrapper
 * @description Container for multiple resource items
 */
export interface QueryServiceResponse<T = unknown> {
  /** Array of resource items */
  resources: QueryServiceItem<T>[];
  /** Page token for pagination (optional - not present on first/last page) */
  page_token?: string;
}

/**
 * Query service count endpoint response wrapper
 * @description Container for query service count endpoint response
 */
export interface QueryServiceCountResponse {
  /** The count of resources */
  count: number;
  /** Whether there are more resources to fetch - if set to true, the
   * query scope needs to be narrowed down */
  has_more: boolean;
}

/**
 * ETag-enabled API response
 * @description Response with cache control information
 */
export interface ETagResult<T> {
  /** Response data */
  data: T;
  /** ETag header value for caching */
  etag: string;
  /** All response headers */
  headers: Record<string, string>;
}

/**
 * ETag-specific error information
 * @description Errors related to cache control and optimistic concurrency
 */
export interface ETagError {
  /** Specific error code for ETag operations */
  code: 'NOT_FOUND' | 'ETAG_MISSING' | 'NETWORK_ERROR' | 'PRECONDITION_FAILED';
  /** Human-readable error message */
  message: string;
  /** HTTP status code */
  statusCode: number;
  /** Optional response headers */
  headers?: Record<string, string>;
}

export interface ValidationError {
  field: string;
  message: string;
  code: string;
}

export interface PaginationInfo {
  page: number;
  limit: number;
  total: number;
  pages: number;
  hasNext: boolean;
  hasPrev: boolean;
}

/**
 * Paginated response wrapper for offset-based pagination
 * @description Generic response structure for API endpoints that use total/pageSize/offset pagination
 */
export interface OffsetPaginatedResponse<T> {
  /** Array of response items */
  data: T[];
  /** Total number of records matching the query */
  total: number;
  /** Number of records per page */
  pageSize: number;
  /** Number of records skipped */
  offset: number;
}

/**
 * Paginated response wrapper for cursor-based pagination
 * @description Generic response structure for API endpoints that support page_token pagination
 */
export interface PaginatedResponse<T> {
  /** Array of response items */
  data: T[];
  /** Cursor token for fetching the next page (undefined when no more pages) */
  page_token?: string;
}

/**
 * Internal page result used for accumulating paginated data in reactive streams
 * @description Extends PaginatedResponse with a reset flag for scan-based accumulation
 */
export interface PageResult<T> extends PaginatedResponse<T> {
  /** When true, replaces accumulated data; when false, appends to it */
  reset: boolean;
}
