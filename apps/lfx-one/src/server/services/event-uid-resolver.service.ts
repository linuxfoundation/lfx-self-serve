// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { EVENT_REGISTRATION_CONFIG_FLAG, SHARE_KIT_SLUG_PATTERN } from '@lfx-one/shared/constants';
import { ResolvedEventUid } from '@lfx-one/shared/interfaces';
import { Request } from 'express';

import { usableEventUid } from '../utils/wallet-pass-event-uid.util';
import { LaunchDarklyServerService } from './launchdarkly-server.service';

/**
 * Turns an event slug into the event service's `event_uid` for callers that hold only a slug. The only source is `lfxEventId` on the slug's
 * `event-registration-config` entry. The warehouse is not consulted: Cvent rows in `ANALYTICS.SILVER_DIM.EVENTS` carry a `register.linuxfoundation.org/d/<code>`
 * link instead of the LFX slug, Gatewaze rows carry `gatewaze_` ids, and some upcoming events are missing, so a slug match there cannot work. The pass takes
 * its event_uid from the `EVENT_ID` on the person's registration row instead (see `usableEventUid`).
 *
 * No entry, no `lfxEventId`, or an id the event service does not key on (malformed, `gatewaze_`) is null: no event_uid, fail closed. The flag is targeted
 * per user, so it is read on every call and nothing is cached.
 */
export class EventUidResolver {
  public constructor(private readonly flags: Pick<LaunchDarklyServerService, 'getJsonFlag'> = LaunchDarklyServerService.getInstance()) {}

  /** The flag key is the slug, or the entry names its `slug`: the same entry lookup registration setup uses. */
  public async resolve(req: Request | undefined, slug: string): Promise<ResolvedEventUid | null> {
    if (!SHARE_KIT_SLUG_PATTERN.test(slug)) {
      return null;
    }
    const config = await this.flags.getJsonFlag<unknown>(req as Request, EVENT_REGISTRATION_CONFIG_FLAG, {});
    if (typeof config !== 'object' || config === null || Array.isArray(config)) {
      return null;
    }
    const entries = config as Record<string, unknown>;
    const raw = Object.hasOwn(entries, slug) ? entries[slug] : Object.values(entries).find((entry) => (entry as { slug?: unknown } | null)?.slug === slug);
    const eventUid = usableEventUid((raw as { lfxEventId?: unknown } | null | undefined)?.lfxEventId);
    return eventUid ? { eventUid } : null;
  }
}
