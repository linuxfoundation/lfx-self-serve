// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import type { ConfirmCompanyDismissal, ConfirmCompanyFormValue } from '../interfaces/confirm-company.interface';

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

/** Whether a month and year ("03", "2024") are later than the current month. */
export function isFutureMonthYear(month: string, year: string, today: Date): boolean {
  if (!month || !year) return false;
  return Number(year) * 12 + Number(month) > today.getFullYear() * 12 + today.getMonth() + 1;
}

/**
 * Whether the card can save: a name always, and for a company also its name, a valid website (`websiteValid`, the domain
 * control's validators), a job title and a start date that is not in the future.
 */
export function canSaveConfirmCompany(value: ConfirmCompanyFormValue, websiteValid: boolean, today: Date): boolean {
  if (!value.firstName.trim() || !value.lastName.trim()) return false;
  if (value.individual) return true;
  if (!value.organization?.trim() || !websiteValid || !value.jobTitle.trim()) return false;
  return !!value.startMonth && !!value.startYear && !isFutureMonthYear(value.startMonth, value.startYear, today);
}
