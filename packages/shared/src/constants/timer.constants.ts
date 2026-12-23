// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

/**
 * The largest delay JavaScript timers accept, 2^31-1 ms (about 24.9 days).
 *
 * A delay above this does NOT throw and does NOT saturate — it overflows the 32-bit signed field
 * and fires on the next tick instead. Clamp longer waits to this value and re-arm in steps.
 */
export const NODE_MAX_TIMER_DELAY_MS = 2_147_483_647;
