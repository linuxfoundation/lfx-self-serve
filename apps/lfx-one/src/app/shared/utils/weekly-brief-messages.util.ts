// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { HttpErrorResponse } from '@angular/common/http';
import type { ValidationError } from '@lfx-one/shared/interfaces';

/*
 * Copy shared by the group page's weekly brief and the Dashboard's Formation status card, so both confirm a send and
 * explain a failure in the same words.
 */

/** Who an emailed brief reaches: recipients resolve from committee membership, not the mailing list's subscribers. */
export function weeklyBriefAudienceLabel(committeeName: string | null | undefined): string {
  return `all members of ${committeeName ?? 'this committee'}`;
}

export function weeklyBriefEmailConfirmMessage(audience: string): string {
  return `Send the current brief by email to ${audience}? This goes to the group's members, not the mailing list's subscribers, and won't appear in the mailing list's history.`;
}

export function weeklyBriefGenerateErrorDetail(status: number | undefined, regenerating: boolean): string {
  switch (status) {
    case 403:
      return 'You do not have permission to generate this brief. Ask a group manager or a project administrator.';
    case 429:
      return regenerating ? 'Weekly regeneration limit reached. Try again next week.' : 'Weekly generation limit reached. Try again next week.';
    case 409:
      return 'Someone else edited this brief. Reload to see the latest version before regenerating.';
    default:
      return 'Failed to generate brief. Please try again.';
  }
}

/** `reload` is true when the brief on screen is out of date and should be read again. */
export function weeklyBriefShareError(err: HttpErrorResponse): { detail: string; reload: boolean } {
  const code = (err?.error as { code?: string } | undefined)?.code;
  const status = err?.status;
  let detail = 'Failed to share brief. Please try again.';
  let reload = false;
  if (status === 404) {
    detail = 'No brief available to share.';
  } else if (status === 403) {
    detail = 'Only project writers can email the brief to group members. Contact a project administrator.';
  } else if (status === 409) {
    if (code === 'NO_MAILING_LIST') {
      detail = 'No mailing list configured for this committee.';
    } else if (code === 'BACKEND_NOT_LIVE') {
      detail = 'Sharing is not available in this environment yet.';
    } else if (code === 'REVISION_MISMATCH') {
      detail = 'This brief was updated since you last viewed it. Reload to review the latest version before sharing.';
      reload = true;
    } else {
      detail = 'This brief is already being sent, or was already sent.';
    }
  } else if (status === 400) {
    // ServiceValidationError's top-level `error` field is a generic "Validation failed for X": the actionable text
    // lives in the per-field `errors[]` array.
    const fieldErrors = (err?.error as { errors?: ValidationError[] } | undefined)?.errors;
    detail = fieldErrors?.[0]?.message ?? detail;
  } else if (status === 0 || status === 408 || status >= 500) {
    // The send is async: a dropped connection, timeout or 5xx may follow a newsletter already accepted upstream, so a
    // retry is not invited.
    detail = 'The send may not have completed — check the project’s Newsletters list before trying again.';
  }
  return { detail, reload };
}
