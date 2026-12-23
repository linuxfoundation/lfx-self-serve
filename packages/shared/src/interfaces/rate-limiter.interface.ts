// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

/** Anything that can hold a caller back until it may send one request. */
export interface RateLimiter {
  /** Resolves when the caller may send one request. */
  take(): Promise<void>;
}

export interface SlidingWindowRateLimiterOptions {
  /** The most requests allowed in any window. */
  limit: number;
  /** Window length in milliseconds (default 1000). */
  windowMs?: number;
  /** Clock in milliseconds (for tests). */
  now?: () => number;
  /** Waits for the given milliseconds (for tests). */
  sleep?: (ms: number) => Promise<void>;
}
