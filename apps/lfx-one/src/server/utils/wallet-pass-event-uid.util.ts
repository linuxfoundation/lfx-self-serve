// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { WALLET_PASS_EVENT_UID_PATTERN, WALLET_PASS_UNSUPPORTED_EVENT_UID_PREFIX } from '@lfx-one/shared/constants';

/**
 * The one check on an id before it may be sent to the event service as an `event_uid`: a well-formed opaque key that is not a Gatewaze id. Anything
 * else (not a string, malformed, `gatewaze_...`) is null, so the caller fails closed instead of sending it.
 */
export function usableEventUid(value: unknown): string | null {
  if (typeof value !== 'string' || !WALLET_PASS_EVENT_UID_PATTERN.test(value)) {
    return null;
  }
  return value.toLowerCase().startsWith(WALLET_PASS_UNSUPPORTED_EVENT_UID_PREFIX) ? null : value;
}
