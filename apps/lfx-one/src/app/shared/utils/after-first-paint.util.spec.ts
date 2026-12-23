// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { afterFirstPaint } from './after-first-paint.util';

describe('afterFirstPaint', () => {
  let frames: FrameRequestCallback[];

  beforeEach(() => {
    frames = [];
    vi.spyOn(window, 'requestAnimationFrame').mockImplementation((callback) => frames.push(callback));
    vi.spyOn(window, 'cancelAnimationFrame').mockImplementation((id) => (frames[id - 1] = () => undefined));
  });

  afterEach(() => vi.restoreAllMocks());

  const nextFrame = (): void => frames.shift()?.(0);

  it('runs on the second frame, after the first one is painted', () => {
    const callback = vi.fn();
    afterFirstPaint(callback);

    nextFrame();
    expect(callback).not.toHaveBeenCalled();
    nextFrame();
    expect(callback).toHaveBeenCalledTimes(1);
  });

  it('does not run once cancelled', () => {
    const callback = vi.fn();
    const cancel = afterFirstPaint(callback);

    cancel();
    nextFrame();
    nextFrame();
    expect(callback).not.toHaveBeenCalled();
  });
});
