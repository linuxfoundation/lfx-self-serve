// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

/** What browser storage holds after the confirm-company card is dismissed (#7801). */
export interface ConfirmCompanyDismissal {
  /** "Don't ask again". */
  never?: boolean;
  /** "Not now": hidden until this epoch time in milliseconds. */
  until?: number;
}

/** The fields that decide whether the confirm-company card can save. */
export interface ConfirmCompanyFormValue {
  firstName: string;
  lastName: string;
  individual: boolean;
  organization: string;
  jobTitle: string;
  startMonth: string;
  startYear: string;
}
