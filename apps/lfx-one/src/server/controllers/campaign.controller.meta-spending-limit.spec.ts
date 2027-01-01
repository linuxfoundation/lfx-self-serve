// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import type { NextFunction, Request, Response } from 'express';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { META_SPENDING_LIMIT_ACCESS_ERRORS } from '@lfx-one/shared/constants';

import { ServerFeatureFlag } from '../helpers/server-feature-flag.helper';

// Monitor's Meta spending limit read (#7967): `global_marketing_ops` on the project, as campaign-service answers it, and
// 404 while the campaign-service monitor is off. The payload rules are in campaign-meta-spending-limit.utils.spec.ts.
const { svcRead, isServerFeatureEnabled, checkProjectGlobalMarketingOpsStrict } = vi.hoisted(() => ({
  svcRead: vi.fn(),
  isServerFeatureEnabled: vi.fn<(flag: unknown) => boolean>(() => false),
  checkProjectGlobalMarketingOpsStrict: vi.fn(async () => true),
}));

vi.mock('../services/campaign-service.service', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../services/campaign-service.service')>();
  return {
    ...actual,
    CampaignServiceClient: class {
      public getMetaSpendingLimit = svcRead;
    },
  };
});
vi.mock('../helpers/server-feature-flag.helper', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../helpers/server-feature-flag.helper')>();
  return { ...actual, isServerFeatureEnabled };
});
vi.mock('../services/campaign-proxy.service', () => ({ CampaignProxyService: class {} }));
vi.mock('../services/campaign-metrics.service', () => ({
  CampaignMetricsService: class {},
  RedditMetricsService: class {},
  MetaMetricsService: class {},
}));
vi.mock('../services/linkedin-ads.service', () => ({ getLinkedInConfig: () => ({ accounts: [], targetingProfiles: [] }) }));
vi.mock('../services/logger.service', () => ({
  logger: { startOperation: vi.fn(() => 0), success: vi.fn(), error: vi.fn(), warning: vi.fn(), debug: vi.fn(), info: vi.fn() },
}));
vi.mock('../utils/persona-helper', () => ({ personaDetectionService: { checkProjectGlobalMarketingOpsStrict } }));
vi.mock('../utils/shutdown', () => ({ addShutdownHook: vi.fn(), isShuttingDown: () => false }));

import { CampaignController } from './campaign.controller';

async function read(project = 'tlf'): Promise<{ json: ReturnType<typeof vi.fn>; error: unknown }> {
  const json = vi.fn();
  const next = vi.fn();
  await new CampaignController().getMetaSpendingLimit(
    { query: { project }, path: '/meta/spending-limit' } as unknown as Request,
    { json } as unknown as Response,
    next as NextFunction
  );
  return { json, error: next.mock.calls[0]?.[0] };
}

describe('CampaignController.getMetaSpendingLimit', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    isServerFeatureEnabled.mockImplementation((flag) => flag === ServerFeatureFlag.CampaignServiceMonitor);
    checkProjectGlobalMarketingOpsStrict.mockResolvedValue(true);
  });

  it('answers the limit camel-cased, and 502 when it cannot be read', async () => {
    svcRead.mockResolvedValueOnce({ account_id: 'act_1', currency: 'USD', spending_limit: 100, amount_spent: 40, amount_remaining: 60 });
    const { json } = await read(' tlf ');
    expect(svcRead).toHaveBeenCalledWith(expect.anything(), 'tlf');
    expect(json).toHaveBeenCalledWith({ accountId: 'act_1', currency: 'USD', amountSpent: 40, limit: { amount: 100, remaining: 60 } });

    svcRead.mockResolvedValueOnce({ account_id: 'act_1', currency: 'USD', spending_limit: 100, amount_spent: 40 });
    const unreadable = await read();
    expect(unreadable.error).toMatchObject({ statusCode: 502 });
    expect(unreadable.json).not.toHaveBeenCalled();
  });

  it('refuses before any upstream call: no marketing-ops access, an unverifiable check, no project, or the monitor off', async () => {
    checkProjectGlobalMarketingOpsStrict.mockResolvedValueOnce(false);
    expect((await read()).error).toMatchObject({ statusCode: 403, code: META_SPENDING_LIMIT_ACCESS_ERRORS.restricted.code });

    checkProjectGlobalMarketingOpsStrict.mockRejectedValueOnce(new Error('check unavailable'));
    expect((await read()).error).toMatchObject({ statusCode: 503, code: META_SPENDING_LIMIT_ACCESS_ERRORS.unavailable.code });

    expect((await read('')).error).toMatchObject({ statusCode: 400 });

    isServerFeatureEnabled.mockReturnValue(false);
    expect((await read()).error).toMatchObject({ statusCode: 404 });
    expect(svcRead).not.toHaveBeenCalled();
  });
});
