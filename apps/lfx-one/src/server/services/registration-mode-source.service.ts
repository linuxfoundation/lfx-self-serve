// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import {
  EVENT_REGISTRATION_FLAG,
  EVENT_SERVICE_REGISTRATION_SERVICE,
  EVENT_REGISTRATION_MODE_OPERATION,
  EVENT_REGISTRATION_SETTINGS_CACHE_MAX_ENTRIES,
  EVENT_REGISTRATION_SETTINGS_CACHE_TTL_MS,
} from '@lfx-one/shared/constants';
import {
  EventServiceSettingsResponse,
  NativeRegistrationStatus,
  RegistrationAnswer,
  RegistrationModeSource,
  RegistrationResolverInput,
} from '@lfx-one/shared/interfaces';
import { extractLinkCodeFromUrl } from '@lfx-one/shared/utils';
import { Request } from 'express';

import { EventUidResolver } from './event-uid-resolver.service';
import { LaunchDarklyServerService } from './launchdarkly-server.service';
import { logger } from './logger.service';
import { MicroserviceProxyService } from './microservice-proxy.service';

/**
 * `RegistrationModeSource`: LaunchDarkly's `event-registration` user flag decides WHO is offered Register in LFX (#7136), the event service decides
 * WHICH events (#7288).
 *
 * - `getNativeStatus` is the flag alone (the register page's backstop uses it; that page asks the event service itself).
 * - `getRegistrationAnswer` is for lists. An unflagged person, or no `LFX_V2_EVENT_SERVICE`, is `off` with zero event-service calls. Otherwise the
 *   service is asked (`EventUidResolver.resolveFromService`, no warehouse): `native` only for a resolve 200 whose `GET /events/{uid}/settings` says
 *   `native_registration: true`; `not_served` is `off` carrying its Cvent registration page; everything else, including 404, 503, a timeout or any
 *   throw, is `off` (fail closed). Neither call reaches Cvent per request. Settings are kept per event_uid for the resolver's 5 minutes; an
 *   error or a 404 is never kept.
 */
export class FlagBackedRegistrationModeSource implements RegistrationModeSource {
  /** Shared across callers on purpose: assumes `/events/{uid}/settings` answers identically for every authenticated caller (event-level config, no caller data). */
  private readonly settingsCache = new Map<string, { expires: number; native: boolean }>();

  public constructor(
    private readonly flags: Pick<LaunchDarklyServerService, 'isFlagEnabled'> = LaunchDarklyServerService.getInstance(),
    private readonly env: NodeJS.ProcessEnv = process.env,
    private readonly proxy: Pick<MicroserviceProxyService, 'proxyRequest'> = new MicroserviceProxyService(),
    private readonly resolver: Pick<EventUidResolver, 'resolveFromService'> = new EventUidResolver(),
    private readonly now: () => number = Date.now
  ) {}

  public async getNativeStatus(req: unknown): Promise<NativeRegistrationStatus> {
    return (await this.isOffered(req)) ? 'native' : 'off';
  }

  public async getRegistrationAnswer(req: unknown, input: RegistrationResolverInput): Promise<RegistrationAnswer> {
    if (!input.slug || !(await this.isOffered(req))) {
      return { status: 'off' };
    }
    const request = req as Request;
    try {
      const linkCode = extractLinkCodeFromUrl(input.registrationUrl) ?? extractLinkCodeFromUrl(input.eventUrl);
      const answer = await this.resolver.resolveFromService(request, input.slug, linkCode);
      if (answer?.kind === 'not_served') {
        return { status: 'off', ...(answer.registrationUrl ? { cventRegistrationUrl: answer.registrationUrl } : {}) };
      }
      if (answer?.kind !== 'found') {
        return { status: 'off' };
      }
      return { status: (await this.isNativeEvent(request, answer.eventUid)) ? 'native' : 'off' };
    } catch (error) {
      logger.warning(request, EVENT_REGISTRATION_MODE_OPERATION, 'Register in LFX check failed; not offering it', { status: statusOf(error) });
      return { status: 'off' };
    }
  }

  /** The flag, and an event service to ask: without it the register page could only fail, so nobody is offered it. */
  private async isOffered(req: unknown): Promise<boolean> {
    if ((this.env['LFX_V2_EVENT_SERVICE'] ?? '').trim() === '') {
      return false;
    }
    return this.flags.isFlagEnabled(req as Request, EVENT_REGISTRATION_FLAG, false);
  }

  private async isNativeEvent(req: Request, eventUid: string): Promise<boolean> {
    const cached = this.settingsCache.get(eventUid);
    if (cached && cached.expires > this.now()) {
      return cached.native;
    }
    // A 404 (not configured) or any error throws out of here: asked again next time, never remembered.
    const settings = await this.proxy.proxyRequest<EventServiceSettingsResponse>(
      req,
      EVENT_SERVICE_REGISTRATION_SERVICE,
      `/events/${encodeURIComponent(eventUid)}/settings`,
      'GET'
    );
    const native = settings?.native_registration === true;
    this.remember(eventUid, native);
    return native;
  }

  private remember(eventUid: string, native: boolean): void {
    const now = this.now();
    for (const [key, entry] of this.settingsCache) {
      if (entry.expires <= now) {
        this.settingsCache.delete(key);
      }
    }
    this.settingsCache.delete(eventUid);
    while (this.settingsCache.size >= EVENT_REGISTRATION_SETTINGS_CACHE_MAX_ENTRIES) {
      const oldest = this.settingsCache.keys().next().value;
      if (oldest === undefined) {
        break;
      }
      this.settingsCache.delete(oldest);
    }
    this.settingsCache.set(eventUid, { expires: now + EVENT_REGISTRATION_SETTINGS_CACHE_TTL_MS, native });
  }
}

function statusOf(error: unknown): number | null {
  const status = (error as { statusCode?: unknown } | null)?.statusCode;
  return typeof status === 'number' ? status : null;
}
