// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { BatchDeadlineExceededError } from './settle-in-batches.helper';
import { settleWithConcurrency } from './settle-with-concurrency.helper';

describe('settleWithConcurrency', () => {
  const wait = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-22T12:00:00Z'));
  });
  afterEach(() => vi.useRealTimers());

  it('returns results in input order, whatever order the items finish in', async () => {
    const pending = settleWithConcurrency([30, 10, 20], 3, async (ms) => {
      await wait(ms);
      return ms;
    });
    await vi.advanceTimersByTimeAsync(30);

    expect(await pending).toEqual([
      { status: 'fulfilled', value: 30 },
      { status: 'fulfilled', value: 10 },
      { status: 'fulfilled', value: 20 },
    ]);
  });

  it('fills the limit and never exceeds it', async () => {
    let active = 0;
    let peak = 0;
    const pending = settleWithConcurrency([5, 15, 10, 5, 20, 5, 10], 3, async (ms) => {
      active += 1;
      peak = Math.max(peak, active);
      await wait(ms);
      active -= 1;
    });
    await vi.advanceTimersByTimeAsync(100);

    expect(await pending).toHaveLength(7);
    expect(peak).toBe(3);
  });

  it('starts later items while a slow one is still running', async () => {
    const started: string[] = [];
    const pending = settleWithConcurrency(['slow', 'b', 'c', 'd'], 2, async (item) => {
      started.push(item);
      await wait(item === 'slow' ? 1000 : 10);
    });

    await vi.advanceTimersByTimeAsync(30);
    expect(started).toEqual(['slow', 'b', 'c', 'd']);

    await vi.advanceTimersByTimeAsync(970);
    expect(await pending).toHaveLength(4);
  });

  it('keeps a rejection and a synchronous throw in place without stopping the rest', async () => {
    const rejected = new Error('rejected');
    const thrown = new Error('thrown');
    const fn = (item: string): Promise<string> => {
      if (item === 'throw') throw thrown;
      return item === 'reject' ? Promise.reject(rejected) : Promise.resolve(item);
    };

    expect(await settleWithConcurrency(['reject', 'a', 'throw', 'b'], 1, fn)).toEqual([
      { status: 'rejected', reason: rejected },
      { status: 'fulfilled', value: 'a' },
      { status: 'rejected', reason: thrown },
      { status: 'fulfilled', value: 'b' },
    ]);
  });

  it('starts nothing once the deadline has passed and marks the rest as not attempted', async () => {
    const fn = vi.fn(async (n: number) => {
      await wait(100);
      return n;
    });
    const pending = settleWithConcurrency([1, 2, 3, 4, 5], 2, fn, { deadlineAt: Date.now() + 100 });
    await vi.advanceTimersByTimeAsync(100);

    const results = await pending;
    expect(fn).toHaveBeenCalledTimes(2);
    expect(results).toEqual([
      { status: 'fulfilled', value: 1 },
      { status: 'fulfilled', value: 2 },
      ...Array.from({ length: 3 }, () => ({ status: 'rejected', reason: expect.any(BatchDeadlineExceededError) })),
    ]);
  });

  it('starts nothing when the deadline has already passed on entry', async () => {
    const fn = vi.fn(async (n: number) => n);

    const results = await settleWithConcurrency([1, 2], 2, fn, { deadlineAt: Date.now() });

    expect(fn).not.toHaveBeenCalled();
    expect(results).toEqual(Array.from({ length: 2 }, () => ({ status: 'rejected', reason: expect.any(BatchDeadlineExceededError) })));
  });

  it('handles an empty list and a limit of 0', async () => {
    expect(await settleWithConcurrency([], 3, async (n: number) => n)).toEqual([]);
    expect(await settleWithConcurrency([7, 8], 0, async (n) => n)).toEqual([
      { status: 'fulfilled', value: 7 },
      { status: 'fulfilled', value: 8 },
    ]);
  });
});
