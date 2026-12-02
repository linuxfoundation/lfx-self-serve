// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

export interface TokenBucketOptions {
  /** Steady-state requests per second; also the burst size. */
  ratePerSecond: number;
  /** Clock in milliseconds (for tests). */
  now?: () => number;
  /** Waits for the given milliseconds (for tests). */
  sleep?: (ms: number) => Promise<void>;
}

/**
 * Client-side throttle for an upstream with a per-second request budget. `take()` resolves once a token
 * is available; waiters are served in arrival order. Process-local: each pod keeps its own bucket.
 */
export class TokenBucket {
  private tokens: number;
  private lastRefill: number;
  private queue: Promise<void> = Promise.resolve();

  private readonly capacity: number;
  private readonly ratePerMs: number;
  private readonly now: () => number;
  private readonly sleep: (ms: number) => Promise<void>;

  public constructor(options: TokenBucketOptions) {
    this.capacity = Math.max(1, options.ratePerSecond);
    this.ratePerMs = this.capacity / 1000;
    this.now = options.now ?? Date.now;
    this.sleep = options.sleep ?? ((ms) => new Promise<void>((resolve) => setTimeout(resolve, ms)));
    this.tokens = this.capacity;
    this.lastRefill = this.now();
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
      this.refill();
      if (this.tokens >= 1) {
        this.tokens -= 1;
        return;
      }
      await this.sleep(Math.ceil((1 - this.tokens) / this.ratePerMs));
    }
  }

  private refill(): void {
    const current = this.now();
    const elapsed = Math.max(0, current - this.lastRefill);
    this.tokens = Math.min(this.capacity, this.tokens + elapsed * this.ratePerMs);
    this.lastRefill = current;
  }
}
