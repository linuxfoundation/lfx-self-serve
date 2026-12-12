// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { SHARE_KIT_SLUG_PATTERN, WALLET_PASS_FLAG } from '@lfx-one/shared/constants';
import { RegistrationLookup, WalletPassFlags } from '@lfx-one/shared/interfaces';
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

  /** One event. `eventId` is the `EVENT_ID` of the person's registration row when the caller has it; an id the event service does not key on is dropped. */
  public async isAvailable(req: Request, slug: string, eventId?: string | null): Promise<boolean> {
    const eventUid = usableEventUid(eventId) ?? undefined;
    if (!eventUid) {
      return (await this.availableSlugs(req, [slug])).has(slug);
    }
    if (isImpersonating(req) || !(await this.flags.isFlagEnabled(req, WALLET_PASS_FLAG, false))) {
      return false;
    }
    return (
      (await this.resolveLookup()
        .canServe?.(slug, { req, eventUid })
        .catch(() => false)) ?? false
    );
  }
}
