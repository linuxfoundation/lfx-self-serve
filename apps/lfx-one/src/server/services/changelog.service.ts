// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { CHANGELOG_CONFIG } from '@lfx-one/shared/constants';
import {
  ChangelogFeedResponse,
  ChangelogRelease,
  ChangelogReleasesCacheEntry,
  ChangelogReleasesResponse,
  ChangelogViewMarkViewedResponse,
  ChangelogViewUnseenResponse,
} from '@lfx-one/shared/interfaces';
import { toChangelogRelease } from '@lfx-one/shared/utils';
import { Request } from 'express';

import { MicroserviceError } from '../errors';
import { getEffectiveUsername } from '../utils/auth-helper';
import { logger } from './logger.service';

export class ChangelogService {
  // Resolved lazily on first access so process.loadEnvFile has finished loading, then memoized.
  private _apiUrl: string | undefined;
  private _apiKey: string | undefined;
  private _productId: string | undefined;

  private static readonly errorBodyPreviewLimit = 200;
  // The public feed is the same for every viewer, so the parsed releases are shared across requests.
  private static releasesCache: ChangelogReleasesCacheEntry | null = null;
  // One upstream fetch at a time: concurrent cache misses share it.
  private static releasesRefresh: Promise<ChangelogRelease[]> | null = null;
  // Epoch ms before which a failed read is not retried; the last good copy is served until then.
  private static releasesRetryAt = 0;

  private get apiUrl(): string {
    return (this._apiUrl ??= (process.env['CHANGELOG_API_URL'] || CHANGELOG_CONFIG.DEFAULT_API_URL).replace(/\/+$/, ''));
  }

  private get apiKey(): string {
    return (this._apiKey ??= process.env['CHANGELOG_API_KEY'] || '');
  }

  private get productId(): string {
    return (this._productId ??= process.env['CHANGELOG_PRODUCT_ID'] || '');
  }

  public async getUnseenCount(req: Request): Promise<ChangelogViewUnseenResponse> {
    this.assertConfigured('get_changelog_unseen');

    const viewerId = getEffectiveUsername(req);
    if (!viewerId) {
      throw new MicroserviceError('User authentication required', 401, 'CHANGELOG_UNAUTHENTICATED', {
        operation: 'get_changelog_unseen',
        service: 'changelog_service',
      });
    }

    const url = new URL(CHANGELOG_CONFIG.ENDPOINTS.UNSEEN, this.apiUrl);
    url.searchParams.set('viewerId', viewerId);
    url.searchParams.set('productId', this.productId);

    logger.debug(req, 'get_changelog_unseen', 'Fetching unseen changelog count', { product_id: this.productId });

    const response = await fetch(url.toString(), {
      method: 'GET',
      headers: {
        Accept: 'application/json',
        Authorization: `Bearer ${this.apiKey}`,
      },
      signal: AbortSignal.timeout(10000),
    });

    if (!response.ok) {
      throw new MicroserviceError(`Changelog unseen request failed: ${response.statusText}`, response.status, 'CHANGELOG_UNSEEN_ERROR', {
        operation: 'get_changelog_unseen',
        service: 'changelog_service',
        errorBody: await this.previewErrorBody(response),
      });
    }

    return this.parseJson<ChangelogViewUnseenResponse>(response, 'get_changelog_unseen', 'CHANGELOG_UNSEEN_ERROR');
  }

  public async markViewed(req: Request): Promise<ChangelogViewMarkViewedResponse> {
    this.assertConfigured('mark_changelog_viewed');

    const viewerId = getEffectiveUsername(req);
    if (!viewerId) {
      throw new MicroserviceError('User authentication required', 401, 'CHANGELOG_UNAUTHENTICATED', {
        operation: 'mark_changelog_viewed',
        service: 'changelog_service',
      });
    }

    const url = new URL(CHANGELOG_CONFIG.ENDPOINTS.MARK_VIEWED, this.apiUrl).toString();

    logger.debug(req, 'mark_changelog_viewed', 'Marking changelog as viewed', { product_id: this.productId });

    const response = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
        Authorization: `Bearer ${this.apiKey}`,
      },
      body: JSON.stringify({ viewerId, productId: this.productId }),
      signal: AbortSignal.timeout(10000),
    });

    if (!response.ok) {
      throw new MicroserviceError(`Changelog mark-viewed request failed: ${response.statusText}`, response.status, 'CHANGELOG_MARK_VIEWED_ERROR', {
        operation: 'mark_changelog_viewed',
        service: 'changelog_service',
        errorBody: await this.previewErrorBody(response),
      });
    }

    return this.parseJson<ChangelogViewMarkViewedResponse>(response, 'mark_changelog_viewed', 'CHANGELOG_MARK_VIEWED_ERROR');
  }

  /**
   * The latest self-serve releases for the What's New drawer, from the changelog's public feed (no key needed), parsed into sections.
   * The parsed feed is reused for `RELEASES_CACHE_MS`, unless `fresh` asks for a new read: the drawer asks for one when there are unseen
   * updates, because opening it marks everything published so far as seen. When a read fails, the last good copy is served instead of
   * the error, and the feed is not asked again for `RELEASES_RETRY_MS`. `fresh` in the reply says whether the feed was read just now.
   */
  public async getReleases(req: Request, options: { fresh?: boolean } = {}): Promise<ChangelogReleasesResponse> {
    const cached = ChangelogService.releasesCache;
    const now = Date.now();
    if (cached && !options.fresh && now - cached.fetchedAt < CHANGELOG_CONFIG.RELEASES_CACHE_MS) {
      return { data: cached.releases, fresh: false };
    }
    // Within the back-off after a failed read, so an outage costs one timeout, not one per request.
    if (cached && now < ChangelogService.releasesRetryAt) {
      return { data: cached.releases, fresh: false };
    }

    try {
      return { data: await this.refreshReleases(req), fresh: true };
    } catch (error) {
      if (!cached) throw error;
      ChangelogService.releasesRetryAt = Date.now() + CHANGELOG_CONFIG.RELEASES_RETRY_MS;
      logger.warning(req, 'get_changelog_releases', 'Changelog refresh failed; serving the last good releases', {
        err: error,
        cached_age_ms: Date.now() - cached.fetchedAt,
      });
      return { data: cached.releases, fresh: false };
    }
  }

  private refreshReleases(req: Request): Promise<ChangelogRelease[]> {
    ChangelogService.releasesRefresh ??= this.fetchReleases(req)
      .then((releases) => {
        ChangelogService.releasesCache = { fetchedAt: Date.now(), releases };
        ChangelogService.releasesRetryAt = 0;
        return releases;
      })
      .finally(() => {
        ChangelogService.releasesRefresh = null;
      });
    return ChangelogService.releasesRefresh;
  }

  private async fetchReleases(req: Request): Promise<ChangelogRelease[]> {
    const url = new URL(CHANGELOG_CONFIG.ENDPOINTS.PUBLIC_ENTRIES, this.apiUrl);
    url.searchParams.set('productSlug', CHANGELOG_CONFIG.PRODUCT_SLUG);
    url.searchParams.set('limit', String(CHANGELOG_CONFIG.RELEASE_LIMIT));
    url.searchParams.set('page', '1');

    logger.debug(req, 'get_changelog_releases', 'Fetching changelog releases', { product_slug: CHANGELOG_CONFIG.PRODUCT_SLUG });

    let response: Response;
    try {
      response = await fetch(url.toString(), {
        method: 'GET',
        headers: { Accept: 'application/json' },
        signal: AbortSignal.timeout(10000),
      });
    } catch (error) {
      // A timeout or network failure, reported as a gateway error rather than an unhandled DOMException.
      throw new MicroserviceError('Changelog releases request failed to complete', 504, 'CHANGELOG_RELEASES_UNAVAILABLE', {
        operation: 'get_changelog_releases',
        service: 'changelog_service',
        originalError: error instanceof Error ? error : undefined,
      });
    }

    if (!response.ok) {
      throw new MicroserviceError(`Changelog releases request failed: ${response.statusText}`, response.status, 'CHANGELOG_RELEASES_ERROR', {
        operation: 'get_changelog_releases',
        service: 'changelog_service',
        errorBody: await this.previewErrorBody(response),
      });
    }

    const feed = await this.parseJson<ChangelogFeedResponse>(response, 'get_changelog_releases', 'CHANGELOG_RELEASES_ERROR');
    if (feed.success === false || !Array.isArray(feed.data)) {
      throw new MicroserviceError('Changelog releases response was not successful', 502, 'CHANGELOG_RELEASES_ERROR', {
        operation: 'get_changelog_releases',
        service: 'changelog_service',
      });
    }

    return feed.data.map(toChangelogRelease);
  }

  // Short-circuit when env vars are missing so misconfigured deployments fail fast with a clear error
  // instead of generating noisy 401/400 logs from upstream calls with empty bearer tokens.
  private assertConfigured(operation: string): void {
    const missing: string[] = [];
    if (!this.apiKey) missing.push('CHANGELOG_API_KEY');
    if (!this.productId) missing.push('CHANGELOG_PRODUCT_ID');
    if (missing.length === 0) return;

    throw new MicroserviceError(`Changelog API not configured (missing: ${missing.join(', ')})`, 503, 'CHANGELOG_NOT_CONFIGURED', {
      operation,
      service: 'changelog_service',
    });
  }

  // Guard against HTML responses (SPA fallback, auth challenge) so callers see a clear error instead of a JSON.parse failure.
  private async parseJson<T>(response: Response, operation: string, code: string): Promise<T> {
    const contentType = response.headers.get('content-type') ?? '';
    if (!contentType.includes('application/json')) {
      throw new MicroserviceError(`Changelog API returned non-JSON response (content-type: ${contentType || 'unknown'})`, 502, code, {
        operation,
        service: 'changelog_service',
        errorBody: await this.previewErrorBody(response),
      });
    }
    return (await response.json()) as T;
  }

  private async previewErrorBody(response: Response): Promise<string> {
    return (await response.text()).slice(0, ChangelogService.errorBodyPreviewLimit);
  }
}
