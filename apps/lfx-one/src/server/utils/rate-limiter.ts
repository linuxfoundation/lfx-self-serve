// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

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

/**
 * Client-side throttle for an upstream with a per-second request budget. No window of `windowMs` ever holds more than
 * `limit` requests, and the full `limit` per window is available (a token bucket cannot offer both: its burst plus the
 * refill inside the same second exceeds the budget). `take()` resolves once the caller may send one request; waiters are
 * served in arrival order. Process-local: each pod keeps its own window.
 */
export class SlidingWindowRateLimiter {
  /** Send times of the most recent requests, oldest first; never longer than `limit`. */
  private readonly sent: number[] = [];
  private queue: Promise<void> = Promise.resolve();

  private readonly limit: number;
  private readonly windowMs: number;
  private readonly now: () => number;
  private readonly sleep: (ms: number) => Promise<void>;

  public constructor(options: SlidingWindowRateLimiterOptions) {
    this.limit = Math.max(1, Math.floor(options.limit));
    this.windowMs = options.windowMs ?? 1000;
    this.now = options.now ?? Date.now;
    this.sleep = options.sleep ?? ((ms) => new Promise<void>((resolve) => setTimeout(resolve, ms)));
  }

  /** Resolves when the caller may send one request. */
  public take(): Promise<void> {
    const turn = this.queue.then(() => this.acquire());
    // A failed wait must not wedge every later caller behind it.
    this.queue = turn.catch(() => undefined);
    return turn;
  }

  private async acquire(): Promise<void> {
    for (;;) {
      const current = this.now();
      // A request sent exactly one window ago has left the window.
      while (this.sent.length > 0 && this.sent[0] <= current - this.windowMs) {
        this.sent.shift();
      }
      if (this.sent.length < this.limit) {
        this.sent.push(current);
        return;
      }
      await this.sleep(Math.max(1, this.sent[0] + this.windowMs - current));
    }
  }
}
