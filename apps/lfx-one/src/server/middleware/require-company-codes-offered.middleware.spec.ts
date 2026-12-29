// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { EVENT_COMPANY_CODES_FLAG } from '@lfx-one/shared/constants';
import type { Request, Response } from 'express';
import { describe, expect, it, vi } from 'vitest';

const info = vi.hoisted(() => vi.fn());

vi.mock('../services/logger.service', () => ({ logger: { info } }));

import { requireCompanyCodesOffered } from './require-company-codes-offered.middleware';

describe('requireCompanyCodesOffered', () => {
  it('logs that the flag, evaluated during impersonation, is why it answered 404 (#7893)', async () => {
    const req = { impersonationActive: true } as Request;
    const res = { setHeader: vi.fn() } as unknown as Response;
    const next = vi.fn();

    await requireCompanyCodesOffered({ isFlagEnabled: vi.fn().mockResolvedValue(false), isReady: () => true }, req, res, next);

    expect(next).toHaveBeenCalledWith(expect.objectContaining({ statusCode: 404 }));
    expect(info).toHaveBeenCalledWith(req, expect.any(String), expect.any(String), {
      flag: EVENT_COMPANY_CODES_FLAG,
      impersonating: true,
      flags_ready: true,
    });
  });
});
