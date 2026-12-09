// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { UPLOAD_CALLER_MAX_BYTES } from '@lfx-one/shared/constants';
import { of, Subject, throwError } from 'rxjs';
import { describe, expect, it, vi } from 'vitest';

import { UploadQueueService } from './upload-queue.service';

const HALF = UPLOAD_CALLER_MAX_BYTES / 2;

describe('UploadQueueService', () => {
  /** Schedules an upload that settles only when its subject does, and reports whether it has started. */
  function pending(queue: UploadQueueService, bytes: number) {
    const response = new Subject<string>();
    const start = vi.fn(() => response.asObservable());
    const next = vi.fn();
    const error = vi.fn();
    const subscription = queue.schedule(bytes, start).subscribe({ next, error });
    return { response, start, next, error, subscription };
  }

  it('starts uploads while they fit in the share and holds the next until one finishes', () => {
    const queue = new UploadQueueService();
    const first = pending(queue, HALF);
    const second = pending(queue, HALF);
    const third = pending(queue, HALF);

    expect(first.start).toHaveBeenCalledTimes(1);
    expect(second.start).toHaveBeenCalledTimes(1);
    expect(third.start).not.toHaveBeenCalled();

    first.response.next('done');
    first.response.complete();

    expect(first.next).toHaveBeenCalledWith('done');
    expect(third.start).toHaveBeenCalledTimes(1);
  });

  it('runs a file the size of the whole share on its own, then the files behind it in order', () => {
    const queue = new UploadQueueService();
    const full = pending(queue, UPLOAD_CALLER_MAX_BYTES);
    const small = pending(queue, 1);
    const later = pending(queue, 1);

    expect(full.start).toHaveBeenCalledTimes(1);
    expect(small.start).not.toHaveBeenCalled();

    full.response.complete();

    expect(small.start).toHaveBeenCalledTimes(1);
    expect(later.start).toHaveBeenCalledTimes(1);
  });

  it('frees the bytes of an upload that fails', () => {
    const queue = new UploadQueueService();
    const failing = pending(queue, UPLOAD_CALLER_MAX_BYTES);
    const waiting = pending(queue, HALF);

    failing.response.error(new Error('refused'));

    expect(failing.error).toHaveBeenCalledTimes(1);
    expect(waiting.start).toHaveBeenCalledTimes(1);
  });

  it('frees the bytes of a cancelled upload, and drops a cancelled upload that never started', () => {
    const queue = new UploadQueueService();
    const running = pending(queue, UPLOAD_CALLER_MAX_BYTES);
    const dropped = pending(queue, HALF);
    const kept = pending(queue, HALF);

    dropped.subscription.unsubscribe();
    expect(dropped.start).not.toHaveBeenCalled();

    running.subscription.unsubscribe();
    expect(running.response.observed).toBe(false);
    expect(dropped.start).not.toHaveBeenCalled();
    expect(kept.start).toHaveBeenCalledTimes(1);
  });

  it('starts the files behind a cancelled waiting upload that now fit', () => {
    const queue = new UploadQueueService();
    const running = pending(queue, UPLOAD_CALLER_MAX_BYTES * 0.6);
    const blocked = pending(queue, UPLOAD_CALLER_MAX_BYTES * 0.5);
    const behind = pending(queue, UPLOAD_CALLER_MAX_BYTES * 0.4);

    expect(running.start).toHaveBeenCalledTimes(1);
    expect(behind.start).not.toHaveBeenCalled();

    blocked.subscription.unsubscribe();

    expect(blocked.start).not.toHaveBeenCalled();
    expect(behind.start).toHaveBeenCalledTimes(1);
  });

  it('frees an upload that settles as soon as it starts exactly once', () => {
    const queue = new UploadQueueService();
    const blocker = pending(queue, UPLOAD_CALLER_MAX_BYTES);
    const instant = vi.fn(() => of('instant'));
    const failingInstant = vi.fn(() => throwError(() => new Error('refused')));
    const values: string[] = [];
    queue.schedule(UPLOAD_CALLER_MAX_BYTES, instant).subscribe((value) => values.push(value));
    queue.schedule(UPLOAD_CALLER_MAX_BYTES, failingInstant).subscribe({ error: () => values.push('failed') });

    blocker.response.complete();

    expect(values).toEqual(['instant', 'failed']);
    const afterwards = [pending(queue, HALF), pending(queue, HALF), pending(queue, HALF)];
    expect(afterwards.map(({ start }) => start.mock.calls.length)).toEqual([1, 1, 0]);
  });
});
