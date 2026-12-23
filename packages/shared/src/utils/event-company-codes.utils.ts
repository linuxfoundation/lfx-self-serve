// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { EVENT_COMPANY_CODE_MAX_AMOUNT, EVENT_COMPANY_CODE_MAX_CAPACITY } from '../constants/event-company-codes.constants';
import type { EventCompanyCodeMethod } from '../interfaces/event-company-codes.interface';

/** The event service's value rule: a percentage in (0, 100], or an amount in (0, max] with at most two decimals. */
export function isCompanyCodeValue(method: EventCompanyCodeMethod, value: unknown): value is number {
  if (typeof value !== 'number' || !Number.isFinite(value) || value <= 0) {
    return false;
  }
  if (method === 'percent') {
    return value <= 100;
  }
  return value <= EVENT_COMPANY_CODE_MAX_AMOUNT && Math.abs(value * 100 - Math.round(value * 100)) < 1e-6;
}

export function isCompanyCodeCapacity(capacity: unknown): capacity is number {
  return typeof capacity === 'number' && Number.isInteger(capacity) && capacity >= 1 && capacity <= EVENT_COMPANY_CODE_MAX_CAPACITY;
}
