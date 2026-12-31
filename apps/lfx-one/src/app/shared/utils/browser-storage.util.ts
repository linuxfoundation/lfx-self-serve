// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

/**
 * The browser's sessionStorage, or null when the browser refuses it: reading `window.sessionStorage` itself
 * throws when site storage is blocked, so a caller can't reach the helpers' own guards without this. Browser only.
 */
export function browserSessionStorage(): Storage | null {
  try {
    return window.sessionStorage;
  } catch {
    return null;
  }
}
