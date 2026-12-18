// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { HttpErrorResponse } from '@angular/common/http';
import { CDP_COMPANY_DEFAULT_SECTION, CDP_COMPANY_ERROR_CODES, CDP_COMPANY_NO_ACCOUNT_PAGES, CDP_COMPANY_SECTION_KEYS } from '@lfx-one/shared/constants';
import type {
  CdpCompanyNoAccountPageKey,
  CdpCompanySectionPayloads,
  CdpCompanySectionViewState,
  CdpCompanyShellState,
  CdpDataSectionKey,
  CdpSectionKey,
  OrgLensEmptyStateName,
} from '@lfx-one/shared/interfaces';

const MONTH_PATTERN = /^(\d{4})-(\d{2})$/;
const MONTH_FORMAT = new Intl.DateTimeFormat('en-US', { month: 'long', year: 'numeric', timeZone: 'UTC' });

/** `YYYY-MM` → "March 2026" (for "last active `<month year>`"); null when absent or not a month. */
export function formatCdpCompanyMonth(month: string | null | undefined): string | null {
  const match = month ? MONTH_PATTERN.exec(month) : null;
  if (!match) return null;
  const monthIndex = Number(match[2]) - 1;
  if (monthIndex < 0 || monthIndex > 11) return null;
  return MONTH_FORMAT.format(new Date(Date.UTC(Number(match[1]), monthIndex, 1)));
}

const DATE_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/;
const DATE_FORMAT = new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' });

/**
 * `YYYY-MM-DD` → "Mar 5, 2026". A date-only value is a calendar date, not an instant: it is built as that day at UTC
 * midnight and formatted in UTC, so no timezone shifts the day and the server and browser renders agree.
 * Null when absent or not a real date.
 */
export function formatCdpCompanyDate(date: string | null | undefined): string | null {
  const match = date ? DATE_PATTERN.exec(date) : null;
  if (!match) return null;
  const [year, month, day] = [Number(match[1]), Number(match[2]) - 1, Number(match[3])];
  const value = new Date(Date.UTC(year, month, day));
  if (value.getUTCFullYear() !== year || value.getUTCMonth() !== month || value.getUTCDate() !== day) return null;
  return DATE_FORMAT.format(value);
}

/** True for a CDP section key — guards a URL segment before it is reused in a redirect. */
export function isCdpSectionKey(value: string | null | undefined): value is CdpSectionKey {
  return !!value && (CDP_COMPANY_SECTION_KEYS as readonly string[]).includes(value);
}

function isCdpCompanyNoAccountPageKey(value: string | null | undefined): value is CdpCompanyNoAccountPageKey {
  return !!value && Object.hasOwn(CDP_COMPANY_NO_ACCOUNT_PAGES, value);
}

/** The page a merge redirect keeps: the CDP section or "no linked company account" page on screen, else the default section. */
export function cdpCompanyRedirectPage(path: string | null | undefined): CdpSectionKey | CdpCompanyNoAccountPageKey {
  return isCdpSectionKey(path) || isCdpCompanyNoAccountPageKey(path) ? path : CDP_COMPANY_DEFAULT_SECTION;
}

/** The refusal `code` of a CDP BFF error, when the body carries one. */
function errorCode(error: unknown): string | undefined {
  if (!(error instanceof HttpErrorResponse)) return undefined;
  const body: unknown = error.error;
  return body && typeof body === 'object' && 'code' in body && typeof body.code === 'string' ? body.code : undefined;
}

/**
 * A failed `GET /api/companies/:cdpId`: 404 is "no company at this address", whatever the reason (outsider, unknown,
 * malformed); a failed audience check is "could not verify"; anything else could not be loaded.
 */
export function classifyCdpPageError(error: unknown): CdpCompanyShellState {
  if (errorCode(error) === CDP_COMPANY_ERROR_CODES.ROLE_GRANTS_UNAVAILABLE) return 'could-not-verify';
  if (error instanceof HttpErrorResponse && error.status === 404) return 'no-company';
  return 'could-not-load';
}

/** A failed section read, by the refusal's stated `code`, never by status alone. */
export function classifyCdpSectionError(error: unknown): CdpCompanySectionViewState {
  switch (errorCode(error)) {
    case CDP_COMPANY_ERROR_CODES.SECTION_COULD_NOT_VERIFY:
    case CDP_COMPANY_ERROR_CODES.ROLE_GRANTS_UNAVAILABLE:
      return 'could-not-verify';
    default:
      return 'could-not-load';
  }
}

/** True when a table section answered no rows. Profile and Training always have something to show. */
export function isCdpSectionEmpty(data: CdpCompanySectionPayloads[CdpDataSectionKey]): boolean {
  return 'rows' in data && data.rows.length === 0;
}

/** The shared Company Lens empty state a shell state renders; null for `loading` and `ok`. */
export function cdpCompanyShellEmptyState(state: CdpCompanyShellState, routedSectionOff = false): OrgLensEmptyStateName | null {
  // A routed page (the Overview or Projects) the page does not mark on renders "off by design" in its place.
  if (state === 'ok' && routedSectionOff) return 'off-by-design';
  switch (state) {
    case 'no-company':
      return 'no-company';
    case 'could-not-verify':
      return 'section-could-not-verify';
    case 'could-not-load':
      return 'section-could-not-load';
    case 'low-activity-none':
      return 'low-activity-none';
    case 'low-activity-not-enough':
      return 'low-activity-not-enough';
    default:
      return null;
  }
}

/** The shared Company Lens empty state a section state renders; null for `loading` and `ready`. */
export function cdpCompanySectionEmptyState(state: CdpCompanySectionViewState): OrgLensEmptyStateName | null {
  switch (state) {
    case 'empty':
      return 'section-empty';
    case 'off-by-design':
      return 'off-by-design';
    case 'could-not-verify':
      return 'section-could-not-verify';
    case 'could-not-load':
      return 'section-could-not-load';
    default:
      return null;
  }
}
