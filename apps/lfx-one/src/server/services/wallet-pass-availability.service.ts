// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { SHARE_KIT_SLUG_PATTERN, WALLET_PASS_FLAG } from '@lfx-one/shared/constants';
import { RegistrationLookup, WalletPassEventRef, WalletPassFlags } from '@lfx-one/shared/interfaces';
import { Request } from 'express';

import { usableEventUid } from '../utils/wallet-pass-event-uid.util';
import { isImpersonating } from '../utils/auth-helper';
import { LaunchDarklyServerService } from './launchdarkly-server.service';
import { getRegistrationLookup } from './registration-lookup.service';

/**
 * The one rollout rule for wallet passes (#6561): `event-wallet-pass` is on for the evaluated user (the only flag, fail closed) AND the registration
 * lookup can serve the event (a Cvent event the source knows how to read). The pass endpoints use it as the real gate; the events list uses it to
 * decide whether to show "Your pass", so no event shows a button that opens to "unavailable". The lookup is resolved on each call, never held.
 */
export class WalletPassAvailability {
  public constructor(
    private readonly flags: WalletPassFlags = LaunchDarklyServerService.getInstance(),
    private readonly resolveLookup: () => RegistrationLookup = () => getRegistrationLookup()
  ) {}

  /**
   * Evaluates the flag once and returns the slugs the lookup can serve, for lists. Any failure for a slug leaves it out. Nothing is available while
   * staff are impersonating: the pass endpoints answer 404 then (a pass is a check-in credential bound to the real session), so a button would be dead.
   */
  public async availableSlugs(req: Request, slugs: readonly (string | null | undefined)[]): Promise<Set<string>> {
    if (isImpersonating(req)) {
      return new Set();
    }
    if (!(await this.flags.isFlagEnabled(req, WALLET_PASS_FLAG, false))) {
      return new Set();
    }
    const lookup = this.resolveLookup();
    const unique = [...new Set(slugs.filter((slug): slug is string => typeof slug === 'string' && SHARE_KIT_SLUG_PATTERN.test(slug)))];
    const served = await Promise.all(unique.map((slug) => lookup.canServe?.(slug, { req }).catch(() => false) ?? false));
    return new Set(unique.filter((_, index) => served[index]));
  }

  /**
   * Evaluates the flag once and answers, per event and in order, whether "Your pass" is offered, for lists. A row id the event service does not key
   * on (`gatewaze_`, malformed) is not passed on, so the lookup falls back to the slug. Any failure for an event leaves it out. Nothing is available
   * while staff are impersonating (the pass endpoints answer 404 then), so a button would be dead.
   */
  public async availableFor(req: Request, events: readonly WalletPassEventRef[]): Promise<boolean[]> {
    if (isImpersonating(req) || !(await this.flags.isFlagEnabled(req, WALLET_PASS_FLAG, false))) {
      return events.map(() => false);
    }
    const lookup = this.resolveLookup();
    const asked = new Map<string, Promise<boolean>>();
    return Promise.all(
      events.map((event) => {
        const slug = typeof event.slug === 'string' && SHARE_KIT_SLUG_PATTERN.test(event.slug) ? event.slug : '';
        const eventUid = usableEventUid(event.eventId) ?? undefined;
        // A row needs a usable slug or a usable event id; with neither there is nothing to key the pass on.
        if (!slug && !eventUid) {
          return false;
        }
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

  /** One event. `eventId` is the `EVENT_ID` of the person's registration row when the caller has it; an id the event service does not key on is dropped. */
  public async isAvailable(req: Request, slug: string | null | undefined, eventId?: string | null): Promise<boolean> {
    return (await this.availableFor(req, [{ slug, eventId }]))[0];
  }
}
