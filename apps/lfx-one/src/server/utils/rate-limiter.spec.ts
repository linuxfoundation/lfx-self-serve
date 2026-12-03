// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { describe, expect, it } from 'vitest';

import { SlidingWindowRateLimiter } from './rate-limiter';

function makeClock() {
  let time = 0;
  const sleeps: number[] = [];
  return {
    now: () => time,
    sleep: async (ms: number) => {
      sleeps.push(ms);
      time += ms;
    },
    advance: (ms: number) => {
      time += ms;
    },
    sleeps,
  };
}

/** The most requests that fall in any half-open window [t, t + windowMs) starting at a send time. */
const maxInAnyWindow = (times: number[], windowMs: number) => Math.max(...times.map((start) => times.filter((t) => t >= start && t < start + windowMs).length));

describe('SlidingWindowRateLimiter', () => {
  it('serves the full limit at once without waiting', async () => {
    const clock = makeClock();
    const limiter = new SlidingWindowRateLimiter({ limit: 8, ...clock });
    for (let i = 0; i < 8; i++) {
      await limiter.take();
    }
    expect(clock.sleeps).toEqual([]);
  });

  it('makes the ninth request wait until the first has left the one-second window', async () => {
    const clock = makeClock();
    const limiter = new SlidingWindowRateLimiter({ limit: 8, ...clock });
    for (let i = 0; i < 9; i++) {
      await limiter.take();
    }
    expect(clock.sleeps).toEqual([1000]);
  });

  it('never lets any one-second window hold more than the limit, even right after the burst', async () => {
    const clock = makeClock();
    const limiter = new SlidingWindowRateLimiter({ limit: 8, ...clock });
    const sent: number[] = [];
    for (let i = 0; i < 100; i++) {
      await limiter.take();
      sent.push(clock.now());
    }
    expect(maxInAnyWindow(sent, 1000)).toBeLessThanOrEqual(8);
  });

  it('holds that bound for requests that arrive spread out and in bursts', async () => {
    const clock = makeClock();
    const limiter = new SlidingWindowRateLimiter({ limit: 8, ...clock });
    const sent: number[] = [];
    for (let i = 0; i < 120; i++) {
      if (i % 7 === 0) clock.advance(180);
      await limiter.take();
      sent.push(clock.now());
    }
    expect(maxInAnyWindow(sent, 1000)).toBeLessThanOrEqual(8);
  });

  it('sustains the full limit per window over a long run', async () => {
    const clock = makeClock();
    const limiter = new SlidingWindowRateLimiter({ limit: 8, ...clock });
    for (let i = 0; i < 80; i++) {
      await limiter.take();
    }
    // Ten batches of eight, one batch per second: the last batch starts at 9000 ms.
    expect(clock.now()).toBe(9000);
  });

  it('forgets requests once they are older than the window', async () => {
    const clock = makeClock();
    const limiter = new SlidingWindowRateLimiter({ limit: 8, ...clock });
    for (let i = 0; i < 8; i++) {
      await limiter.take();
    }
    clock.advance(10_000);
    for (let i = 0; i < 8; i++) {
      await limiter.take();
    }
    expect(clock.sleeps).toEqual([]);
    await limiter.take();
    expect(clock.sleeps).toEqual([1000]);
  });
});
