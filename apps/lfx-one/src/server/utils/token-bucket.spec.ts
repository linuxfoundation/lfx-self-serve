// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { describe, expect, it } from 'vitest';

import { TokenBucket } from './token-bucket';

function makeClock() {
  let time = 0;
  const sleeps: number[] = [];
  return {
    now: () => time,
    sleep: async (ms: number) => {
      sleeps.push(ms);
      time += ms;
    },
    sleeps,
  };
}

describe('TokenBucket', () => {
  it('serves a burst up to the rate without waiting', async () => {
    const clock = makeClock();
    const bucket = new TokenBucket({ ratePerSecond: 8, ...clock });
    for (let i = 0; i < 8; i++) {
      await bucket.take();
    }
    expect(clock.sleeps).toEqual([]);
  });

  it('makes the ninth request in the same second wait for a refill', async () => {
    const clock = makeClock();
    const bucket = new TokenBucket({ ratePerSecond: 8, ...clock });
    for (let i = 0; i < 9; i++) {
      await bucket.take();
    }
    expect(clock.sleeps).toEqual([125]);
  });

  it('never exceeds the rate over a longer run', async () => {
    const clock = makeClock();
    const bucket = new TokenBucket({ ratePerSecond: 8, ...clock });
    for (let i = 0; i < 80; i++) {
      await bucket.take();
    }
    // 8 immediate, then 72 more at 8 per second: at least 9 seconds elapsed.
    expect(clock.now()).toBeGreaterThanOrEqual(9000);
  });

  it('refills after idle time but never beyond the burst size', async () => {
    const clock = makeClock();
    const bucket = new TokenBucket({ ratePerSecond: 8, ...clock });
    for (let i = 0; i < 8; i++) {
      await bucket.take();
    }
    await clock.sleep(10_000);
    clock.sleeps.length = 0;
    for (let i = 0; i < 8; i++) {
      await bucket.take();
    }
    expect(clock.sleeps).toEqual([]);
    await bucket.take();
    expect(clock.sleeps.length).toBe(1);
  });
});
