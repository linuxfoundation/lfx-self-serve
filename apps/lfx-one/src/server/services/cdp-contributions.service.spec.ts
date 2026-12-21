// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import type { OrgContributionsQuery } from '@lfx-one/shared/interfaces';
import type { Request } from 'express';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const { getCdpProjectSlugs, getCdpContributions, projectViewAccess } = vi.hoisted(() => ({
  getCdpProjectSlugs: vi.fn(),
  getCdpContributions: vi.fn(),
  projectViewAccess: vi.fn(),
}));

vi.mock('./org-contributions.service', () => ({
  OrgContributionsService: class {
    public getCdpProjectSlugs = (...args: unknown[]) => getCdpProjectSlugs(...args);
    public getCdpContributions = (...args: unknown[]) => getCdpContributions(...args);
  },
}));
vi.mock('./cdp-company.service', () => ({
  CdpCompanyService: class {
    public projectViewAccess = (...args: unknown[]) => projectViewAccess(...args);
  },
}));
vi.mock('./logger.service', () => ({
  logger: { startOperation: vi.fn(() => 0), success: vi.fn(), warning: vi.fn(), error: vi.fn(), debug: vi.fn(), info: vi.fn() },
}));

import { CdpContributionsService } from './cdp-contributions.service';

const COMPANY = { cdpId: '3f2504e0-4f89-41d3-9a0c-0305e82c3301', name: 'Acme', creditEligible: true };
const QUERY = { dateRange: '365d' } as OrgContributionsQuery;
const req = {} as Request;

describe('CdpContributionsService project access', () => {
  beforeEach(() => {
    getCdpProjectSlugs.mockReset();
    getCdpContributions.mockReset();
    projectViewAccess.mockReset();
    getCdpContributions.mockResolvedValue({ accountId: COMPANY.cdpId });
  });

  it('allows an LF project the caller can view and an outside-LF project with no LFX project, and no other', async () => {
    getCdpProjectSlugs.mockResolvedValue([
      { PROJECT_SLUG: 'kubernetes', IS_OUTSIDE_LF: false },
      { PROJECT_SLUG: 'envoy', IS_OUTSIDE_LF: false },
      { PROJECT_SLUG: 'posthog', IS_OUTSIDE_LF: true },
    ]);
    projectViewAccess.mockResolvedValue({ viewable: new Set(['kubernetes']), unresolved: new Set(['posthog']) });

    const result = await new CdpContributionsService().getContributions(req, COMPANY, QUERY);

    expect(result).toEqual({ ok: true, outcome: 'ok', value: { accountId: COMPANY.cdpId } });
    expect(projectViewAccess).toHaveBeenCalledWith(req, ['kubernetes', 'envoy', 'posthog']);
    expect(getCdpContributions).toHaveBeenCalledWith(COMPANY.cdpId, QUERY, ['kubernetes', 'posthog']);
  });

  it('needs project#viewer on an outside-LF slug that names an LFX project, and on an unclassified project', async () => {
    getCdpProjectSlugs.mockResolvedValue([
      { PROJECT_SLUG: 'outside-but-known', IS_OUTSIDE_LF: true },
      { PROJECT_SLUG: 'unclassified', IS_OUTSIDE_LF: null },
    ]);
    projectViewAccess.mockResolvedValue({ viewable: new Set(), unresolved: new Set(['unclassified']) });

    await new CdpContributionsService().getContributions(req, COMPANY, QUERY);

    expect(getCdpContributions).toHaveBeenCalledWith(COMPANY.cdpId, QUERY, []);
  });

  it('never checks or allows a blank project slug', async () => {
    getCdpProjectSlugs.mockResolvedValue([
      { PROJECT_SLUG: ' ', IS_OUTSIDE_LF: true },
      { PROJECT_SLUG: 'posthog', IS_OUTSIDE_LF: true },
    ]);
    projectViewAccess.mockResolvedValue({ viewable: new Set(), unresolved: new Set([' ', 'posthog']) });

    await new CdpContributionsService().getContributions(req, COMPANY, QUERY);

    expect(projectViewAccess).toHaveBeenCalledWith(req, ['posthog']);
    expect(getCdpContributions).toHaveBeenCalledWith(COMPANY.cdpId, QUERY, ['posthog']);
  });

  it('answers SECTION_COULD_NOT_VERIFY when the viewer check fails, reading no counts', async () => {
    getCdpProjectSlugs.mockResolvedValue([{ PROJECT_SLUG: 'kubernetes', IS_OUTSIDE_LF: false }]);
    projectViewAccess.mockRejectedValue(new Error('authorizer unavailable'));

    const result = await new CdpContributionsService().getContributions(req, COMPANY, QUERY);

    expect(result).toEqual({ ok: false, status: 503, code: 'SECTION_COULD_NOT_VERIFY', outcome: 'could_not_verify' });
    expect(getCdpContributions).not.toHaveBeenCalled();
  });

  it('answers SECTION_COULD_NOT_LOAD when a table read fails', async () => {
    getCdpProjectSlugs.mockRejectedValue(new Error('object does not exist'));

    const result = await new CdpContributionsService().getContributions(req, COMPANY, QUERY);

    expect(result).toEqual({ ok: false, status: 503, code: 'SECTION_COULD_NOT_LOAD', outcome: 'could_not_load' });
    expect(projectViewAccess).not.toHaveBeenCalled();
  });
});
