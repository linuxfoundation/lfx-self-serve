// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { SHARE_KIT_SLUG_PATTERN, WALLET_PASS_FLAG } from '@lfx-one/shared/constants';
import { RegistrationLookup, WalletPassFlags } from '@lfx-one/shared/interfaces';
import { Request } from 'express';

import { isImpersonating } from '../utils/auth-helper';
import { usableEventUid } from '../utils/wallet-pass-event-uid.util';
import { LaunchDarklyServerService } from './launchdarkly-server.service';
import { getRegistrationLookup } from './registration-lookup.service';

/**
 * The one rollout rule for wallet passes (#6561): `event-wallet-pass` is on for the evaluated user (the only flag, fail closed) AND the registration
 * lookup can serve the event (a Cvent event the source knows how to read). The pass endpoints use it as the real gate; the events list uses it to
 * decide whether to show "Your pass", so no event shows a button that opens to "unavailable". The lookup is resolved on each call, never held.
 */
/** An event to check: its slug and the `EVENT_ID` of the person's registration row, when the caller has it. */
export interface WalletPassEventRef {
  slug: string | null | undefined;
  eventId?: string | null;
}

export class WalletPassAvailability {
  public constructor(
    private readonly flags: WalletPassFlags = LaunchDarklyServerService.getInstance(),
    private readonly resolveLookup: () => RegistrationLookup = () => getRegistrationLookup()
  ) {}

  /**
   * Evaluates the flag once and answers, per event and in order, whether "Your pass" is offered, for lists. A row id the event service does not key
   * on (`gatewaze_`, malformed) is not passed on, so the lookup falls back to the config entry for the slug. Any failure for an event leaves it out.
   * Nothing is available while staff are impersonating: the pass endpoints answer 404 then (a pass is a check-in credential bound to the real
   * session), so a button would be dead.
   */
  public async availableFor(req: Request, events: readonly WalletPassEventRef[]): Promise<boolean[]> {
    if (isImpersonating(req) || !(await this.flags.isFlagEnabled(req, WALLET_PASS_FLAG, false))) {
      return events.map(() => false);
    }
    const lookup = this.resolveLookup();
    const asked = new Map<string, Promise<boolean>>();
    return Promise.all(
      events.map((event) => {
        const slug = event.slug;
        if (typeof slug !== 'string' || !SHARE_KIT_SLUG_PATTERN.test(slug)) {
          return false;
        }
        const eventUid = usableEventUid(event.eventId) ?? undefined;
        const key = `${slug}\u0000${eventUid ?? ''}`;
        let answer = asked.get(key);
        if (!answer) {
          answer = lookup.canServe?.(slug, { req, ...(eventUid ? { eventUid } : {}) }).catch(() => false) ?? Promise.resolve(false);
          asked.set(key, answer);
        }
        return answer;
      })
    );
  }

  public async isAvailable(req: Request, slug: string, eventId?: string | null): Promise<boolean> {
    return (await this.availableFor(req, [{ slug, eventId }]))[0];
  }
}
