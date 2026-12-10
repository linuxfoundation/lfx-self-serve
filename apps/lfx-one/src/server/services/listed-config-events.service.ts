// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { EVENT_REGISTRATION_CONFIG_FLAG } from '@lfx-one/shared/constants';
import { EventRegistrationConfigEntry, EventRegistrationConfigFlag, EventRegistrationListing } from '@lfx-one/shared/interfaces';
import { parseEventRegistrationConfigEntry } from '@lfx-one/shared/server';
import { Request } from 'express';

import { LaunchDarklyServerService } from './launchdarkly-server.service';

export interface ListedConfigEvent {
  slug: string;
  listing: EventRegistrationListing;
  testersOnly: boolean;
}

/**
 * Events configured in `event-registration-config` that carry a `listing` (the warehouse does not know them, for example the test event).
 * The flag is evaluated for the requesting user: LaunchDarkly serves tester entries only to the tester segment (D14) and everyone else the
 * default `{}`, so no entry means no row. Fails closed: no username, no SDK key, an unreachable LaunchDarkly or a malformed entry yields none.
 */
export class ListedConfigEventsService {
  public constructor(private readonly flags: Pick<LaunchDarklyServerService, 'getJsonFlag'> = LaunchDarklyServerService.getInstance()) {}

  public async getListedEvents(req: Request, now: Date = new Date()): Promise<ListedConfigEvent[]> {
    const config = await this.flags.getJsonFlag<EventRegistrationConfigFlag>(req, EVENT_REGISTRATION_CONFIG_FLAG, {});
    if (!config || typeof config !== 'object' || Array.isArray(config)) return [];

    const events: ListedConfigEvent[] = [];
    for (const [key, raw] of Object.entries(config)) {
      const entry: EventRegistrationConfigEntry | null = parseEventRegistrationConfigEntry(raw);
      if (!entry?.enabled || !entry.listing) continue;
      // A past event is not an upcoming row; the list is the upcoming tab.
      if (new Date(entry.listing.endDate ?? entry.listing.startDate).getTime() < now.getTime()) continue;
      events.push({ slug: entry.slug ?? key, listing: entry.listing, testersOnly: entry.testersOnly === true });
    }
    return events;
  }
}
