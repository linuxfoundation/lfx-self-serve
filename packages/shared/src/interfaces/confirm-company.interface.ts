// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

/** What browser storage holds after the confirm-company card is dismissed (#7801). */
export interface ConfirmCompanyDismissal {
  /** "Don't ask again". */
  never?: boolean;
  /** "Not now": hidden until this epoch time in milliseconds. */
  until?: number;
}
