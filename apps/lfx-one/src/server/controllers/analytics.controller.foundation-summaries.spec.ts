// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import type { NextFunction, Request, Response } from 'express';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const projectService = vi.hoisted(() => ({
  getNpsSummary: vi.fn(),
  getParticipatingOrgsSummary: vi.fn(),
  getMembershipChurnPerTierSummary: vi.fn(),
  getEventsSummary: vi.fn(),
  getOutstandingBalanceSummary: vi.fn(),
  getTrainingCertificationSummary: vi.fn(),
  getCodeContributionSummary: vi.fn(),
  getBoardMeetingParticipationSummary: vi.fn(),
}));

vi.mock('../services/project.service', () => ({
  ProjectService: class {
    public getNpsSummary = projectService.getNpsSummary;
    public getParticipatingOrgsSummary = projectService.getParticipatingOrgsSummary;
    public getMembershipChurnPerTierSummary = projectService.getMembershipChurnPerTierSummary;
    public getEventsSummary = projectService.getEventsSummary;
    public getOutstandingBalanceSummary = projectService.getOutstandingBalanceSummary;
    public getTrainingCertificationSummary = projectService.getTrainingCertificationSummary;
    public getCodeContributionSummary = projectService.getCodeContributionSummary;
    public getBoardMeetingParticipationSummary = projectService.getBoardMeetingParticipationSummary;
  },
}));
// The controller constructs other domain services; none of them are exercised here.
vi.mock('../services/health-metrics-events.service', () => ({ HealthMetricsEventsService: class {}, isSupportedEventsRange: () => true }));
vi.mock('../services/health-metrics-engagement.service', () => ({ HealthMetricsEngagementService: class {}, isSupportedEngagementRange: () => true }));
vi.mock('../services/health-metrics-members.service', () => ({ HealthMetricsMembersService: class {} }));
vi.mock('../services/health-metrics-non-members.service', () => ({ HealthMetricsNonMembersService: class {}, isSupportedNonMembersRange: () => true }));
vi.mock('../services/health-metrics-training.service', () => ({ HealthMetricsTrainingService: class {} }));
vi.mock('../services/health-metrics-overview.service', () => ({ HealthMetricsOverviewService: class {} }));
vi.mock('../services/org-involvement.service', () => ({ OrgInvolvementService: class {} }));
vi.mock('../services/organization.service', () => ({ OrganizationService: class {} }));
vi.mock('../services/user.service', () => ({ UserService: class {} }));
vi.mock('../services/logger.service', () => ({
  logger: { startOperation: vi.fn(() => 0), success: vi.fn(), warning: vi.fn(), error: vi.fn(), debug: vi.fn(), info: vi.fn() },
}));
// `validation.helper` reaches the `@lfx-one/shared/utils` barrel, which cannot load in this server-only runtime.
vi.mock('@lfx-one/shared/utils', () => ({}));

import { ServiceValidationError } from '../errors';
import { AnalyticsController } from './analytics.controller';

type Handler = keyof typeof projectService;

const HANDLERS = Object.keys(projectService) as Handler[];

function call(handler: Handler, query: Record<string, unknown>): { next: NextFunction; promise: Promise<void> } {
  const controller = new AnalyticsController();
  const res = { json: vi.fn() } as unknown as Response;
  const next = vi.fn() as unknown as NextFunction;
  const req = { query } as unknown as Request;

  return { next, promise: controller[handler](req, res, next) };
}

describe('AnalyticsController foundation summary handlers', () => {
  beforeEach(() => {
    for (const fn of Object.values(projectService)) {
      fn.mockReset();
      fn.mockResolvedValue({});
    }
  });

  it.each(HANDLERS)('%s passes a string foundationSlug to the service', async (handler) => {
    const { promise } = call(handler, { foundationSlug: 'acme' });
    await promise;

    expect(projectService[handler].mock.calls[0]?.[0]).toBe('acme');
  });

  it.each(HANDLERS)('%s rejects a repeated foundationSlug with a 400 before calling the service', async (handler) => {
    const { next, promise } = call(handler, { foundationSlug: ['acme'] });
    await promise;

    const error = vi.mocked(next).mock.calls[0]?.[0] as unknown;
    expect(error).toBeInstanceOf(ServiceValidationError);
    expect((error as ServiceValidationError).validationErrors[0]?.field).toBe('foundationSlug');
    expect(projectService[handler]).not.toHaveBeenCalled();
  });
});
