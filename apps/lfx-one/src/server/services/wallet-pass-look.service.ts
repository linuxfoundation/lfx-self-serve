// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { WALLET_PASS_EVENT_LOOK_TIMEOUT_MS } from '@lfx-one/shared/constants';
import { WalletPassRegistration } from '@lfx-one/shared/interfaces';
import { Request } from 'express';

import { logger } from './logger.service';
import { PublicEventService } from './public-event.service';

/**
 * Gives a registration its event's banner and colour, from the event's public page (#8049). Only that read is used, so it alone chooses
 * where images come from.
 */
export class WalletPassLookService {
  public constructor(private readonly events: Pick<PublicEventService, 'getPublicEvent'> = new PublicEventService()) {}

  /** The registration with `look` set when the page was read, empty when it shows neither; unchanged when the page cannot be read. */
  public async withEventLook(req: Request, registration: WalletPassRegistration, slug: string): Promise<WalletPassRegistration> {
    try {
      const event = await this.events.getPublicEvent(req, registration.eventUid ?? slug, WALLET_PASS_EVENT_LOOK_TIMEOUT_MS);
      if (!event) {
        return registration;
      }
      return {
        ...registration,
        look: { ...(event.cover_url ? { coverUrl: event.cover_url } : {}), ...(event.menu_color ? { color: event.menu_color } : {}) },
      };
    } catch (error) {
      const status = (error as { statusCode?: unknown } | null)?.statusCode;
      logger.warning(req, 'wallet_pass_event_look', "The event's look could not be read", { status: typeof status === 'number' ? status : null });
      return registration;
    }
  }
}
