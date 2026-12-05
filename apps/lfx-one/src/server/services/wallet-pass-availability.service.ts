// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { SHARE_KIT_SLUG_PATTERN, WALLET_PASS_EVENTS_FLAG, WALLET_PASS_FLAG } from '@lfx-one/shared/constants';
import { Request } from 'express';

import { LaunchDarklyServerService } from './launchdarkly-server.service';

export interface WalletPassFlags {
  isFlagEnabled(req: Request, flagKey: string, defaultValue?: boolean): Promise<boolean>;
  getJsonFlag<T>(req: Request, flagKey: string, defaultValue: T): Promise<T>;
}

/**
 * The one rollout rule for wallet passes (#6561): `event-wallet-pass` is on for the evaluated user AND the event slug is in the
 * `event-wallet-pass-events` list. Both flags fail closed. The pass endpoints use it as the real gate; the events list uses it to decide
 * whether to show "Your pass", so the client never needs the list.
 */
export class WalletPassAvailability {
  public constructor(private readonly flags: WalletPassFlags = LaunchDarklyServerService.getInstance()) {}

  /** Evaluates both flags once and returns a per-slug check, for lists. */
  public async forSlugs(req: Request): Promise<(slug: string | null | undefined) => boolean> {
    if (!(await this.flags.isFlagEnabled(req, WALLET_PASS_FLAG, false))) {
      return () => false;
    }
    const list = await this.flags.getJsonFlag<unknown>(req, WALLET_PASS_EVENTS_FLAG, []);
    const slugs = new Set(Array.isArray(list) ? list.filter((entry): entry is string => typeof entry === 'string') : []);
    return (slug) => typeof slug === 'string' && SHARE_KIT_SLUG_PATTERN.test(slug) && slugs.has(slug);
  }

  public async isAvailable(req: Request, slug: string): Promise<boolean> {
    return (await this.forSlugs(req))(slug);
  }
}
