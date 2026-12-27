// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import type { ConfirmCompanyDismissal } from '../interfaces/confirm-company.interface';

/** Whether a stored dismissal still hides the card. Anything unreadable hides nothing. */
export function isConfirmCompanyDismissed(raw: string | null, now: number): boolean {
  if (!raw) return false;
  try {
    const dismissal = JSON.parse(raw) as ConfirmCompanyDismissal | null;
    return dismissal?.never === true || (typeof dismissal?.until === 'number' && dismissal.until > now);
  } catch {
    return false;
  }
}
