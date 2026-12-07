// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

/**
 * Declarations for contain-gw-embed-css.mjs so the server (TypeScript) can import the same
 * transform the build script and its spec use. Kept next to the module rather than converting it:
 * the spec runs it under plain Node without a compile step.
 */
export const SCOPE: string;
export const NAME_PREFIX: string;
export const REM_BASELINE_PX: number;

export interface ContainCssResult {
  css: string;
  stats: { rules: number; keyframes: number; dropped: number; remValues: number };
  /** Spread from the transform's working sets, so arrays, not Sets (contain-gw-embed-css.mjs, the return statement). */
  keyframeNames: string[];
  compoundRootSelectors: string[];
}

export interface ContainCssOptions {
  /** Most selectors the transform scopes before it throws ContainCssLimitError. Unbounded when omitted. */
  maxSelectors?: number;
  /** Most `{`, `;` and `/*` occurrences, counted before parsing, before it throws ContainCssLimitError. Unbounded when omitted. */
  maxStatements?: number;
}

export class ContainCssLimitError extends Error {}

export function containCss(css: string, options?: ContainCssOptions): ContainCssResult;
