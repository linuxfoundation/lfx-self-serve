// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

// The middleware's import graph transitively reaches Angular's partially-compiled @angular/common
// (via the shared logging/service chain). Under vitest that needs the JIT compiler as a fallback,
// so load it before importing the module under test.
import '@angular/compiler';

import type { NextFunction, Request, Response } from 'express';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { ServerFeatureFlag } from '../helpers/server-feature-flag.helper';

const getPersonas = vi.fn();
const checkRootMarketingAuditor = vi.fn();
const checkRootCampaignManager = vi.fn();
const checkProjectWriter = vi.fn();
const checkSingleAccess = vi.fn();
const getProjectIdBySlug = vi.fn();

vi.mock('../utils/persona-helper', () => ({
  personaDetectionService: {
    getPersonas: (...args: unknown[]) => getPersonas(...args),
    checkRootMarketingAuditor: (...args: unknown[]) => checkRootMarketingAuditor(...args),
    checkRootCampaignManager: (...args: unknown[]) => checkRootCampaignManager(...args),
    checkProjectWriter: (...args: unknown[]) => checkProjectWriter(...args),
  },
}));

vi.mock('../services/access-check.service', () => ({
  AccessCheckService: vi.fn().mockImplementation(function () {
    return {
      checkSingleAccess: (...args: unknown[]) => checkSingleAccess(...args),
    };
  }),
}));

vi.mock('../services/project.service', () => ({
  ProjectService: vi.fn().mockImplementation(function () {
    return {
      getProjectIdBySlug: (...args: unknown[]) => getProjectIdBySlug(...args),
    };
  }),
}));

const {
  requireMarketingAuditor,
  requireCampaignManager,
  requireMarketingAuditorOrLfStaff,
  requireNorthStarAccess,
  requireGoogleConversionActionsAccess,
  requireGoogleUserListsAccess,
  requireGoogleSharedNegativeKeywordListsAccess,
  requireGoogleAudiencesAccess,
  requireMetaCustomConversionsAccess,
  requireMetaInstagramAccountsAccess,
} = await import('./require-marketing-access.middleware');

interface PersonaResult {
  personas: string[];
  isRootWriter?: boolean;
  isLFStaff?: boolean;
}

function nonEd(overrides: Partial<PersonaResult> = {}): PersonaResult {
  return { personas: ['contributor'], isRootWriter: false, isLFStaff: false, ...overrides };
}

function buildReq(query: Record<string, string> = {}): Request {
  return { path: '/api/analytics/event-roster', query } as unknown as Request;
}

/** The middleware either calls next() with nothing (allow) or next(error) (deny). */
function verdict(next: ReturnType<typeof vi.fn>): 'allow' | 'deny' {
  expect(next).toHaveBeenCalledTimes(1);
  return next.mock.calls[0][0] === undefined ? 'allow' : 'deny';
}

function setFlag(enabled: boolean): void {
  if (enabled) {
    process.env[ServerFeatureFlag.MarketingOpsFga] = 'true';
  } else {
    delete process.env[ServerFeatureFlag.MarketingOpsFga];
  }
}

describe('requireMarketingAuditor / requireCampaignManager', () => {
  beforeEach(() => {
    getPersonas.mockReset();
    checkRootMarketingAuditor.mockReset();
    checkRootCampaignManager.mockReset();
    checkProjectWriter.mockReset();
    checkSingleAccess.mockReset();
    getProjectIdBySlug.mockReset();
    setFlag(true);
  });

  afterEach(() => {
    delete process.env[ServerFeatureFlag.MarketingOpsFga];
  });

  describe('flag off', () => {
    it('falls back to ED-only behavior, denying a non-ED caller', async () => {
      setFlag(false);
      getPersonas.mockResolvedValue({ personas: ['contributor'], personaProjects: {} });
      const next = vi.fn();

      await requireMarketingAuditor(buildReq({ foundationSlug: 'tlf' }), {} as Response, next as unknown as NextFunction);

      expect(verdict(next)).toBe('deny');
      expect(checkRootMarketingAuditor).not.toHaveBeenCalled();
    });

    it('falls back to ED-only behavior, allowing a scoped ED', async () => {
      setFlag(false);
      getPersonas.mockResolvedValue({
        personas: ['executive-director'],
        personaProjects: { 'executive-director': [{ projectUid: 'uid-tlf', projectSlug: 'tlf', projectName: 'tlf' }] },
        isRootWriter: false,
        isLFStaff: false,
      });
      const next = vi.fn();

      await requireMarketingAuditor(buildReq({ foundationSlug: 'tlf' }), {} as Response, next as unknown as NextFunction);

      expect(verdict(next)).toBe('allow');
    });
  });

  describe('flag on — persona bypass', () => {
    it('allows an ED scoped to the requested foundation without needing an FGA check', async () => {
      getPersonas.mockResolvedValue({
        personas: ['executive-director'],
        personaProjects: { 'executive-director': [{ projectUid: 'uid-tlf', projectSlug: 'tlf', projectName: 'tlf' }] },
        isRootWriter: false,
        isLFStaff: false,
      });
      const next = vi.fn();

      await requireMarketingAuditor(buildReq({ foundationSlug: 'tlf' }), {} as Response, next as unknown as NextFunction);

      expect(verdict(next)).toBe('allow');
      expect(checkRootMarketingAuditor).not.toHaveBeenCalled();
    });

    it('allows an ED without needing an FGA check when the request names no foundation', async () => {
      getPersonas.mockResolvedValue({ personas: ['executive-director'], personaProjects: {}, isRootWriter: false, isLFStaff: false });
      const next = vi.fn();

      await requireMarketingAuditor(buildReq(), {} as Response, next as unknown as NextFunction);

      expect(verdict(next)).toBe('allow');
      expect(checkRootMarketingAuditor).not.toHaveBeenCalled();
    });

    it('does not hard-deny an ED out of scope for the requested foundation — falls through to a root FGA grant', async () => {
      getPersonas.mockResolvedValue({
        personas: ['executive-director'],
        personaProjects: { 'executive-director': [{ projectUid: 'uid-other', projectSlug: 'other-foundation', projectName: 'other' }] },
        isRootWriter: false,
        isLFStaff: false,
      });
      checkRootMarketingAuditor.mockResolvedValue(true);
      const next = vi.fn();

      await requireMarketingAuditor(buildReq({ foundationSlug: 'tlf' }), {} as Response, next as unknown as NextFunction);

      expect(verdict(next)).toBe('allow');
      expect(checkRootMarketingAuditor).toHaveBeenCalled();
    });

    it('denies an ED out of scope for the requested foundation when no FGA grant exists either', async () => {
      getPersonas.mockResolvedValue({
        personas: ['executive-director'],
        personaProjects: { 'executive-director': [{ projectUid: 'uid-other', projectSlug: 'other-foundation', projectName: 'other' }] },
        isRootWriter: false,
        isLFStaff: false,
      });
      checkRootMarketingAuditor.mockResolvedValue(false);
      getProjectIdBySlug.mockResolvedValue({ uid: 'uid-tlf', slug: 'tlf', exists: true });
      checkSingleAccess.mockResolvedValue(false);
      const next = vi.fn();

      await requireMarketingAuditor(buildReq({ foundationSlug: 'tlf' }), {} as Response, next as unknown as NextFunction);

      expect(verdict(next)).toBe('deny');
    });

    it('allows a root writer that also holds writer_guard on the named project', async () => {
      getPersonas.mockResolvedValue(nonEd({ isRootWriter: true }));
      checkProjectWriter.mockResolvedValue(true);
      const next = vi.fn();

      await requireCampaignManager(buildReq({ project: 'tlf' }), {} as Response, next as unknown as NextFunction);

      expect(verdict(next)).toBe('allow');
      expect(checkProjectWriter).toHaveBeenCalledWith(expect.anything(), 'tlf');
    });

    // The ROOT check admits `global_writer`, which is withheld on Draft/Confidential projects, so
    // the named project decides — through the ordinary FGA path once the root pass does not apply.
    it('falls through to the FGA checks for a root writer without writer_guard on the named project', async () => {
      getPersonas.mockResolvedValue(nonEd({ isRootWriter: true }));
      checkProjectWriter.mockResolvedValue(false);
      getProjectIdBySlug.mockResolvedValue({ uid: 'uid-withheld', slug: 'withheld', exists: true });
      checkSingleAccess.mockResolvedValue(false);
      const next = vi.fn();

      await requireCampaignManager(buildReq({ project: 'withheld' }), {} as Response, next as unknown as NextFunction);

      expect(verdict(next)).toBe('deny');
      expect(checkSingleAccess).toHaveBeenCalledWith(expect.anything(), { resource: 'project', id: 'uid-withheld', access: 'campaign_manager' });
    });

    it('allows a root writer an unscoped request without a per-project check', async () => {
      getPersonas.mockResolvedValue(nonEd({ isRootWriter: true }));
      const next = vi.fn();

      await requireCampaignManager(buildReq(), {} as Response, next as unknown as NextFunction);

      expect(verdict(next)).toBe('allow');
      expect(checkProjectWriter).not.toHaveBeenCalled();
    });

    it('does not bypass for LF staff without a marketing grant', async () => {
      getPersonas.mockResolvedValue(nonEd({ isLFStaff: true }));
      checkRootCampaignManager.mockResolvedValue(false);
      getProjectIdBySlug.mockResolvedValue({ uid: 'uid-tlf', slug: 'tlf', exists: true });
      checkSingleAccess.mockResolvedValue(false);
      const next = vi.fn();

      await requireCampaignManager(buildReq({ project: 'tlf' }), {} as Response, next as unknown as NextFunction);

      expect(verdict(next)).toBe('deny');
    });
  });

  describe('flag on — root FGA cascade', () => {
    it('allows via a root marketing_auditor grant', async () => {
      getPersonas.mockResolvedValue(nonEd());
      checkRootMarketingAuditor.mockResolvedValue(true);
      const next = vi.fn();

      await requireMarketingAuditor(buildReq({ foundationSlug: 'tlf' }), {} as Response, next as unknown as NextFunction);

      expect(verdict(next)).toBe('allow');
      expect(getProjectIdBySlug).not.toHaveBeenCalled();
    });

    it('allows an unscoped campaign request via a root campaign-manager grant', async () => {
      getPersonas.mockResolvedValue(nonEd());
      checkRootCampaignManager.mockResolvedValue(true);
      const next = vi.fn();

      await requireCampaignManager(buildReq(), {} as Response, next as unknown as NextFunction);

      expect(verdict(next)).toBe('allow');
      // The two relations must not be conflated — a root marketing_auditor grant must not also
      // satisfy campaign_manager.
      expect(checkRootMarketingAuditor).not.toHaveBeenCalled();
    });

    // `campaign_manager` has no `from parent`, and ROOT `global_marketing_ops` does not cascade, so a
    // request naming a project is answered by that project's own relation — never the ROOT grant.
    it('answers a campaign request naming a project from that project, not the root grant', async () => {
      getPersonas.mockResolvedValue(nonEd());
      checkRootCampaignManager.mockResolvedValue(true);
      getProjectIdBySlug.mockResolvedValue({ uid: 'uid-child', slug: 'child', exists: true });
      checkSingleAccess.mockResolvedValue(false);
      const next = vi.fn();

      await requireCampaignManager(buildReq({ project: 'child' }), {} as Response, next as unknown as NextFunction);

      expect(verdict(next)).toBe('deny');
      expect(checkRootCampaignManager).not.toHaveBeenCalled();
      expect(checkSingleAccess).toHaveBeenCalledWith(expect.anything(), { resource: 'project', id: 'uid-child', access: 'campaign_manager' });
    });
  });

  describe('flag on — per-project FGA grant', () => {
    it('allows a caller with a project-scoped grant', async () => {
      getPersonas.mockResolvedValue(nonEd());
      checkRootMarketingAuditor.mockResolvedValue(false);
      getProjectIdBySlug.mockResolvedValue({ uid: 'uid-tlf', slug: 'tlf', exists: true });
      checkSingleAccess.mockResolvedValue(true);
      const next = vi.fn();

      await requireMarketingAuditor(buildReq({ foundationSlug: 'tlf' }), {} as Response, next as unknown as NextFunction);

      expect(verdict(next)).toBe('allow');
      expect(checkSingleAccess).toHaveBeenCalledWith(expect.anything(), { resource: 'project', id: 'uid-tlf', access: 'marketing_auditor' });
    });

    it('denies when the project exists but the caller has no grant', async () => {
      getPersonas.mockResolvedValue(nonEd());
      checkRootMarketingAuditor.mockResolvedValue(false);
      getProjectIdBySlug.mockResolvedValue({ uid: 'uid-tlf', slug: 'tlf', exists: true });
      checkSingleAccess.mockResolvedValue(false);
      const next = vi.fn();

      await requireMarketingAuditor(buildReq({ foundationSlug: 'tlf' }), {} as Response, next as unknown as NextFunction);

      expect(verdict(next)).toBe('deny');
    });
  });

  describe('flag on — missing slug / missing project', () => {
    it('denies when the request names no foundation and the caller has no root grant', async () => {
      getPersonas.mockResolvedValue(nonEd());
      checkRootMarketingAuditor.mockResolvedValue(false);
      const next = vi.fn();

      await requireMarketingAuditor(buildReq(), {} as Response, next as unknown as NextFunction);

      expect(verdict(next)).toBe('deny');
      expect(getProjectIdBySlug).not.toHaveBeenCalled();
    });

    it('denies with the same error shape when the slug does not resolve to a project', async () => {
      getPersonas.mockResolvedValue(nonEd());
      checkRootMarketingAuditor.mockResolvedValue(false);
      getProjectIdBySlug.mockResolvedValue({ uid: '', slug: 'ghost', exists: false });
      const notFound = vi.fn();
      await requireMarketingAuditor(buildReq({ foundationSlug: 'ghost' }), {} as Response, notFound as unknown as NextFunction);

      getPersonas.mockResolvedValue(nonEd());
      checkRootMarketingAuditor.mockResolvedValue(false);
      getProjectIdBySlug.mockResolvedValue({ uid: 'uid-tlf', slug: 'tlf', exists: true });
      checkSingleAccess.mockResolvedValue(false);
      const noGrant = vi.fn();
      await requireMarketingAuditor(buildReq({ foundationSlug: 'tlf' }), {} as Response, noGrant as unknown as NextFunction);

      expect(verdict(notFound)).toBe('deny');
      expect(verdict(noGrant)).toBe('deny');
      const a = notFound.mock.calls[0][0];
      const b = noGrant.mock.calls[0][0];
      expect(a.message).toBe(b.message);
      expect(a.context?.code ?? a.code).toBe(b.context?.code ?? b.code);
    });
  });

  describe('flag on — fail closed', () => {
    it('denies (via next(error)) when an upstream call throws', async () => {
      getPersonas.mockResolvedValue(nonEd());
      checkRootMarketingAuditor.mockRejectedValue(new Error('access-check unavailable'));
      const next = vi.fn();

      await requireMarketingAuditor(buildReq({ foundationSlug: 'tlf' }), {} as Response, next as unknown as NextFunction);

      expect(next).toHaveBeenCalledTimes(1);
      expect(next.mock.calls[0][0]).toBeInstanceOf(Error);
    });
  });

  describe('requireMarketingAuditorOrLfStaff', () => {
    describe('LF Staff bypass', () => {
      it('allows LF staff regardless of FGA grant status', async () => {
        getPersonas.mockResolvedValue(nonEd({ isLFStaff: true }));
        const next = vi.fn();

        await requireMarketingAuditorOrLfStaff(buildReq({}), {} as Response, next as unknown as NextFunction);

        expect(verdict(next)).toBe('allow');
        expect(checkRootMarketingAuditor).not.toHaveBeenCalled();
        expect(getProjectIdBySlug).not.toHaveBeenCalled();
      });

      it('allows LF staff even when flag is off', async () => {
        setFlag(false);
        getPersonas.mockResolvedValue(nonEd({ isLFStaff: true }));
        const next = vi.fn();

        await requireMarketingAuditorOrLfStaff(buildReq({}), {} as Response, next as unknown as NextFunction);

        expect(verdict(next)).toBe('allow');
      });

      it('does not bypass LF staff without the isLFStaff flag', async () => {
        getPersonas.mockResolvedValue(nonEd({ isLFStaff: false }));
        checkRootMarketingAuditor.mockResolvedValue(false);
        getProjectIdBySlug.mockResolvedValue({ uid: 'uid-tlf', exists: true });
        checkSingleAccess.mockResolvedValue(false);
        const next = vi.fn();

        await requireMarketingAuditorOrLfStaff(buildReq({ foundationSlug: 'tlf' }), {} as Response, next as unknown as NextFunction);

        expect(verdict(next)).toBe('deny');
      });
    });

    describe('non-LF-Staff behavior (identical to requireMarketingAuditor)', () => {
      it('allows ED for a foundation they hold', async () => {
        getPersonas.mockResolvedValue({
          personas: ['executive-director'],
          personaProjects: { 'executive-director': [{ projectSlug: 'tlf' }] },
        });
        const next = vi.fn();

        await requireMarketingAuditorOrLfStaff(buildReq({ foundationSlug: 'tlf' }), {} as Response, next as unknown as NextFunction);

        expect(verdict(next)).toBe('allow');
      });

      it('allows via root FGA grant', async () => {
        getPersonas.mockResolvedValue(nonEd());
        checkRootMarketingAuditor.mockResolvedValue(true);
        const next = vi.fn();

        await requireMarketingAuditorOrLfStaff(buildReq({ foundationSlug: 'tlf' }), {} as Response, next as unknown as NextFunction);

        expect(verdict(next)).toBe('allow');
        expect(getProjectIdBySlug).not.toHaveBeenCalled();
      });

      it('allows via per-project FGA grant', async () => {
        getPersonas.mockResolvedValue(nonEd());
        checkRootMarketingAuditor.mockResolvedValue(false);
        getProjectIdBySlug.mockResolvedValue({ uid: 'uid-tlf', exists: true });
        checkSingleAccess.mockResolvedValue(true);
        const next = vi.fn();

        await requireMarketingAuditorOrLfStaff(buildReq({ foundationSlug: 'tlf' }), {} as Response, next as unknown as NextFunction);

        expect(verdict(next)).toBe('allow');
      });
    });
  });

  describe('requireNorthStarAccess', () => {
    it('refuses a project-scoped grant on the tlf umbrella without checking it', async () => {
      getPersonas.mockResolvedValue(nonEd());
      checkRootMarketingAuditor.mockResolvedValue(false);
      getProjectIdBySlug.mockResolvedValue({ uid: 'uid-tlf', exists: true });
      checkSingleAccess.mockResolvedValue(true);
      const next = vi.fn();

      await requireNorthStarAccess(buildReq({ foundationSlug: 'tlf' }), {} as Response, next as unknown as NextFunction);

      expect(verdict(next)).toBe('deny');
      expect(getProjectIdBySlug).not.toHaveBeenCalled();
      expect(checkSingleAccess).not.toHaveBeenCalled();
    });

    it('still admits a project-scoped grant on a single foundation', async () => {
      getPersonas.mockResolvedValue(nonEd());
      checkRootMarketingAuditor.mockResolvedValue(false);
      getProjectIdBySlug.mockResolvedValue({ uid: 'uid-cncf', exists: true });
      checkSingleAccess.mockResolvedValue(true);
      const next = vi.fn();

      await requireNorthStarAccess(buildReq({ foundationSlug: 'cncf' }), {} as Response, next as unknown as NextFunction);

      expect(verdict(next)).toBe('allow');
    });

    it('admits a root grant on the tlf umbrella', async () => {
      getPersonas.mockResolvedValue(nonEd());
      checkRootMarketingAuditor.mockResolvedValue(true);
      const next = vi.fn();

      await requireNorthStarAccess(buildReq({ foundationSlug: 'tlf' }), {} as Response, next as unknown as NextFunction);

      expect(verdict(next)).toBe('allow');
    });

    it('admits an ED scoped to tlf and LF Staff on the tlf umbrella', async () => {
      getPersonas.mockResolvedValueOnce({
        personas: ['executive-director'],
        personaProjects: { 'executive-director': [{ projectSlug: 'tlf' }] },
      });
      const edNext = vi.fn();
      await requireNorthStarAccess(buildReq({ foundationSlug: 'tlf' }), {} as Response, edNext as unknown as NextFunction);

      getPersonas.mockResolvedValueOnce(nonEd({ isLFStaff: true }));
      const staffNext = vi.fn();
      await requireNorthStarAccess(buildReq({ foundationSlug: 'tlf' }), {} as Response, staffNext as unknown as NextFunction);

      expect(verdict(edNext)).toBe('allow');
      expect(verdict(staffNext)).toBe('allow');
    });

    it('admits a root writer on the tlf umbrella when it also holds writer_guard on tlf', async () => {
      getPersonas.mockResolvedValue(nonEd({ isRootWriter: true }));
      checkProjectWriter.mockResolvedValue(true);
      const next = vi.fn();

      await requireNorthStarAccess(buildReq({ foundationSlug: 'tlf' }), {} as Response, next as unknown as NextFunction);

      expect(verdict(next)).toBe('allow');
      expect(checkProjectWriter).toHaveBeenCalledWith(expect.anything(), 'tlf');
    });

    it('refuses a root writer on the tlf umbrella without writer_guard on tlf or a root marketing_auditor grant', async () => {
      getPersonas.mockResolvedValue(nonEd({ isRootWriter: true }));
      checkProjectWriter.mockResolvedValue(false);
      checkRootMarketingAuditor.mockResolvedValue(false);
      const next = vi.fn();

      await requireNorthStarAccess(buildReq({ foundationSlug: 'tlf' }), {} as Response, next as unknown as NextFunction);

      expect(verdict(next)).toBe('deny');
      expect(getProjectIdBySlug).not.toHaveBeenCalled();
    });
  });
});

// The conversion-action list's (#5239), the user-list read's and the Audience read's (#5244), the shared negative keyword list read's (#6837), and the Meta custom conversion read's (#7978) route guards: with
// marketing FGA on the controller's strict `global_marketing_ops` check is the whole gate, so none may run the
// campaign_manager middleware, whose non-strict project check would turn an access-check outage into an
// uncoded 403.
describe.each([
  ['requireGoogleConversionActionsAccess', requireGoogleConversionActionsAccess],
  ['requireGoogleUserListsAccess', requireGoogleUserListsAccess],
  ['requireGoogleSharedNegativeKeywordListsAccess', requireGoogleSharedNegativeKeywordListsAccess],
  ['requireGoogleAudiencesAccess', requireGoogleAudiencesAccess],
  ['requireMetaCustomConversionsAccess', requireMetaCustomConversionsAccess],
  ['requireMetaInstagramAccountsAccess', requireMetaInstagramAccountsAccess],
])('%s', (_name, guard) => {
  beforeEach(() => {
    getPersonas.mockReset();
    checkSingleAccess.mockReset();
    getProjectIdBySlug.mockReset();
  });

  afterEach(() => {
    delete process.env[ServerFeatureFlag.MarketingOpsFga];
  });

  it('with the flag on, passes straight to the controller without any campaign_manager check', async () => {
    setFlag(true);
    const next = vi.fn();

    await guard(buildReq({ project: 'tlf' }), {} as Response, next as unknown as NextFunction);

    expect(verdict(next)).toBe('allow');
    expect(getPersonas).not.toHaveBeenCalled();
    expect(checkSingleAccess).not.toHaveBeenCalled();
  });

  it('with the flag off, keeps the ED-only baseline and denies a non-ED caller', async () => {
    setFlag(false);
    getPersonas.mockResolvedValue({ personas: ['contributor'], personaProjects: {} });
    const next = vi.fn();

    await guard(buildReq({ project: 'tlf' }), {} as Response, next as unknown as NextFunction);

    expect(verdict(next)).toBe('deny');
  });

  it('with the flag off, admits a scoped ED to the controller', async () => {
    setFlag(false);
    getPersonas.mockResolvedValue({
      personas: ['executive-director'],
      personaProjects: { 'executive-director': [{ projectUid: 'uid-tlf', projectSlug: 'tlf', projectName: 'tlf' }] },
      isRootWriter: false,
      isLFStaff: false,
    });
    const next = vi.fn();

    await guard(buildReq({ project: 'tlf' }), {} as Response, next as unknown as NextFunction);

    expect(verdict(next)).toBe('allow');
  });
});
