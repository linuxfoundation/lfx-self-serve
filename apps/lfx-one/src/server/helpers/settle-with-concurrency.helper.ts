// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { BatchDeadlineExceededError } from './settle-in-batches.helper';

/**
 * Runs `fn` over `items` as a rolling pool: at most `limit` run at a time and the next item starts as
 * soon as any one finishes, so a slow item never holds up the others (unlike `settleInBatches`, which
 * waits for each batch). Returns one settled result per item in input order and never throws: a rejected
 * `fn` (including one that throws synchronously) is its positional `{ status: 'rejected' }` entry.
 *
 * With `deadlineAt` (epoch ms), nothing starts once the deadline has passed, not even the first item, and
 * every item not started is rejected with a {@link BatchDeadlineExceededError}. Items already running
 * still settle, so `fn` must bound its own work by the same deadline. A `limit` below 1 is treated as 1.
 */
export async function settleWithConcurrency<T, R>(
  items: readonly T[],
  limit: number,
  fn: (item: T) => Promise<R>,
  options: { deadlineAt?: number } = {}
): Promise<PromiseSettledResult<R>[]> {
  const { deadlineAt } = options;
  const results = new Array<PromiseSettledResult<R>>(items.length);
  let next = 0;

  const runWorker = async (): Promise<void> => {
    while (next < items.length) {
      if (deadlineAt !== undefined && Date.now() >= deadlineAt) {
        const reason = new BatchDeadlineExceededError(items.length - next);
        for (; next < items.length; next += 1) {
          results[next] = { status: 'rejected', reason };
        }
        return;
      }

      const index = next;
      next += 1;
      try {
        results[index] = { status: 'fulfilled', value: await fn(items[index]) };
      } catch (reason) {
        results[index] = { status: 'rejected', reason };
      }
    }
  };

  const workerCount = Math.min(items.length, Math.max(1, Math.floor(limit)));
  await Promise.all(Array.from({ length: workerCount }, () => runWorker()));
  return results;
}
