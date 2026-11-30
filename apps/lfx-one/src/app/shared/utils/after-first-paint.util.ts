// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

/**
 * Runs `callback` once the browser has painted the next frame; returns a function that cancels it. Browser only.
 * @description A CSS animation's clock starts when its style is first computed, so the work that mounts heavy content in the
 * same frame eats into it. Hold the animation paused until this fires and it plays in full.
 */
export function afterFirstPaint(callback: () => void): () => void {
  let second = 0;
  const first = requestAnimationFrame(() => (second = requestAnimationFrame(callback)));
  return () => {
    cancelAnimationFrame(first);
    cancelAnimationFrame(second);
  };
}
