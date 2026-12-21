// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { CDP_COMPANY_ERROR_CODES, CDP_VIEW_OUTCOME_LOCALS_KEY } from '@lfx-one/shared/constants';
import type { CdpCompanyErrorBody, CdpCompanyServiceResult, CdpOverviewCompany } from '@lfx-one/shared/interfaces';
import type { Request, Response } from 'express';

import { ServiceValidationError } from '../errors';
import { logger } from '../services/logger.service';
import { isMissingObjectError } from './snowflake-error.helper';

/**
 * Runs one read of a Company Lens page served for a CDP company; any failure, a CDP table not built yet included, is 503
 * `SECTION_COULD_NOT_LOAD`, never an empty answer. A request the read refuses (a 400) is rethrown as it is.
 */
export async function loadedCdpRead<T>(req: Request, operation: string, read: () => Promise<T>): Promise<CdpCompanyServiceResult<T>> {
  try {
    return { ok: true, outcome: 'ok', value: await read() };
  } catch (error) {
    if (error instanceof ServiceValidationError) throw error;
    logger.warning(req, operation, 'CDP read failed', { err: error, missing_table: isMissingObjectError(error) });
    return { ok: false, status: 503, code: CDP_COMPANY_ERROR_CODES.SECTION_COULD_NOT_LOAD, outcome: 'could_not_load' };
  }
}

/** Answers a CDP read: its value, or its refusal code, with the outcome the `cdp_company_view` log records. */
export function sendCdpRead<T>(
  req: Request,
  res: Response,
  operation: string,
  startTime: number,
  result: CdpCompanyServiceResult<T>,
  metadata: (value: T) => Record<string, unknown>
): void {
  logger.success(req, operation, startTime, { outcome: result.outcome, ...(result.ok ? metadata(result.value) : {}) });
  res.locals[CDP_VIEW_OUTCOME_LOCALS_KEY] = result.outcome;
  if (result.ok) {
    res.json(result.value);
    return;
  }
  res.status(result.status).json({ code: result.code } satisfies CdpCompanyErrorBody);
}

/**
 * Runs one read of the Meetings or Groups page of a CDP company, but only when the company is one the credit layer can
 * credit records to. For any other company the warehouse holds no figure, not even a zero, so the read never reaches it:
 * the answer is the refusal `SECTION_NOT_MEASURED` (409), which the pages render as "Not available" rather than as an empty page.
 */
export async function loadedEngagementRead<T>(
  req: Request,
  operation: string,
  company: CdpOverviewCompany,
  read: () => Promise<T>
): Promise<CdpCompanyServiceResult<T>> {
  if (!company.creditEligible) {
    return { ok: false, status: 409, code: CDP_COMPANY_ERROR_CODES.SECTION_NOT_MEASURED, outcome: 'not_measured' };
  }
  return loadedCdpRead(req, operation, read);
}
