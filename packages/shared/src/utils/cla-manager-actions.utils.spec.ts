// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { describe, expect, it } from 'vitest';

import type { MyClaAgreement } from '../interfaces/cla.interface';
import {
  canContactClaManager,
  canManageCclaInCompanyLens,
  canRequestClaApproval,
  canRequestClaRemoval,
  claRowActions,
  companyLensClaLink,
} from './cla-manager-actions.utils';

function agreement(overrides: Partial<MyClaAgreement> = {}): MyClaAgreement {
  return {
    id: 's1',
    kind: 'ECLA',
    claGroupName: 'CNCF',
    signedOn: '2022-01-01T18:40:42Z',
    status: 'valid',
    pdfAvailable: false,
    ...overrides,
  };
}

describe('canRequestClaApproval', () => {
  it('is true only for an ECLA whose reason is not_on_approval_list', () => {
    expect(canRequestClaApproval(agreement({ status: 'needs_attention', statusReason: 'not_on_approval_list' }))).toBe(true);
  });

  it('is false when Needs attention has some other reason', () => {
    expect(canRequestClaApproval(agreement({ status: 'needs_attention', statusReason: 'unknown' }))).toBe(false);
    expect(canRequestClaApproval(agreement({ status: 'needs_attention' }))).toBe(false);
  });

  it('is false for ICLA even when the reason is set', () => {
    expect(canRequestClaApproval(agreement({ kind: 'ICLA', status: 'valid', statusReason: 'not_on_approval_list', pdfAvailable: true }))).toBe(false);
  });
});

describe('canRequestClaRemoval', () => {
  it('is true for non-Revoked ECLA rows', () => {
    expect(canRequestClaRemoval(agreement({ status: 'valid' }))).toBe(true);
    expect(canRequestClaRemoval(agreement({ status: 'needs_attention' }))).toBe(true);
    expect(canRequestClaRemoval(agreement({ status: 'invalidated' }))).toBe(true);
    expect(canRequestClaRemoval(agreement({ status: 'unknown' }))).toBe(true);
  });

  it('is false for Revoked ECLA and for every ICLA', () => {
    expect(canRequestClaRemoval(agreement({ status: 'revoked' }))).toBe(false);
    expect(canRequestClaRemoval(agreement({ kind: 'ICLA', pdfAvailable: true }))).toBe(false);
  });
});

describe('canContactClaManager', () => {
  it('is true for Valid and Needs-attention ECLA', () => {
    expect(canContactClaManager(agreement({ status: 'valid' }))).toBe(true);
    expect(canContactClaManager(agreement({ status: 'needs_attention' }))).toBe(true);
  });

  it('is false for every other ECLA status', () => {
    expect(canContactClaManager(agreement({ status: 'invalidated' }))).toBe(false);
    expect(canContactClaManager(agreement({ status: 'revoked' }))).toBe(false);
    expect(canContactClaManager(agreement({ status: 'unknown' }))).toBe(false);
  });

  it('is false for ICLA, which has no covering CCLA and so no managers', () => {
    expect(canContactClaManager(agreement({ kind: 'ICLA', status: 'valid', pdfAvailable: true }))).toBe(false);
    expect(canContactClaManager(agreement({ kind: 'ICLA', status: 'needs_attention', pdfAvailable: true }))).toBe(false);
  });
});

describe('canManageCclaInCompanyLens', () => {
  const managerEcla = { claGroupId: 'g-anuket-005', claManager: true };

  it('is true for a non-Revoked ECLA when the row is manager-flagged and the CLA group id is present', () => {
    expect(canManageCclaInCompanyLens(agreement({ status: 'valid', ...managerEcla }))).toBe(true);
    expect(canManageCclaInCompanyLens(agreement({ status: 'needs_attention', ...managerEcla }))).toBe(true);
    expect(canManageCclaInCompanyLens(agreement({ status: 'invalidated', ...managerEcla }))).toBe(true);
    expect(canManageCclaInCompanyLens(agreement({ status: 'unknown', ...managerEcla }))).toBe(true);
  });

  it('is false for non-managers, ICLA, Revoked, and a missing CLA group id', () => {
    expect(canManageCclaInCompanyLens(agreement({ status: 'valid', ...managerEcla, claManager: false }))).toBe(false);
    expect(canManageCclaInCompanyLens(agreement({ status: 'valid', claGroupId: 'g-anuket-005' }))).toBe(false);
    expect(canManageCclaInCompanyLens(agreement({ kind: 'ICLA', pdfAvailable: true, ...managerEcla }))).toBe(false);
    expect(canManageCclaInCompanyLens(agreement({ status: 'revoked', ...managerEcla }))).toBe(false);
    expect(canManageCclaInCompanyLens(agreement({ status: 'valid', claManager: true }))).toBe(false);
    expect(canManageCclaInCompanyLens(agreement({ status: 'valid', claManager: true, claGroupId: '   ' }))).toBe(false);
  });
});

describe('companyLensClaLink', () => {
  const company = '0014100000Te1EXAAA';
  const ccla = '3f2b8c1e-7d4a-4b9e-9a61-0c5d2e8f1a7b';
  const home = { commands: ['/company/easycla'] };

  it('addresses the CLA group under the employer in the Company Lens', () => {
    expect(companyLensClaLink({ companySfid: company, claGroupId: 'g-anuket-005' })).toEqual({ commands: ['/company', company, 'easycla', 'g-anuket-005'] });
    expect(companyLensClaLink({ companySfid: ` ${company} `, claGroupId: ' g-anuket-005 ' })).toEqual({
      commands: ['/company', company, 'easycla', 'g-anuket-005'],
    });
  });

  it('names the covering CCLA so a company with several signing entities opens the right one', () => {
    expect(companyLensClaLink({ companySfid: company, claGroupId: 'g-anuket-005', cclaSignatureId: ` ${ccla} ` })).toEqual({
      commands: ['/company', company, 'easycla', 'g-anuket-005'],
      queryParams: { sig: ccla },
    });
    expect(companyLensClaLink({ companySfid: company, claGroupId: 'g-anuket-005', cclaSignatureId: '  ' })).toEqual({
      commands: ['/company', company, 'easycla', 'g-anuket-005'],
    });
  });

  it('keeps the CLA group id one command, so the Router encodes it as one segment', () => {
    expect(companyLensClaLink({ companySfid: company, claGroupId: '../x?y#z' }).commands).toEqual(['/company', company, 'easycla', '../x?y#z']);
  });

  it('falls back to the lens EasyCLA home without an account-shaped company id, dropping the signature', () => {
    expect(companyLensClaLink({ claGroupId: 'g-anuket-005', cclaSignatureId: ccla })).toEqual(home);
    expect(companyLensClaLink({ companySfid: '  ', claGroupId: 'g-anuket-005' })).toEqual(home);
    expect(companyLensClaLink({ companySfid: 'a09P000000DsCE5IAN', claGroupId: 'g-anuket-005' })).toEqual(home);
    expect(companyLensClaLink({ companySfid: `${company}/../x`, claGroupId: 'g-anuket-005' })).toEqual(home);
  });

  it('falls back to the lens EasyCLA home without a CLA group id', () => {
    expect(companyLensClaLink({ companySfid: company, cclaSignatureId: ccla })).toEqual(home);
    expect(companyLensClaLink({ companySfid: company, claGroupId: '   ' })).toEqual(home);
  });
});

describe('claRowActions', () => {
  const none = { download: false, requestApproval: false, requestRemoval: false, contact: false };

  it.each([
    ['an ICLA with its PDF', agreement({ kind: 'ICLA', pdfAvailable: true }), { ...none, download: true }],
    ['a CCLA with its PDF', agreement({ pdfAvailable: true }), { ...none, download: true }],
    ['an ICLA without a PDF', agreement({ kind: 'ICLA' }), none],
    ['an invalidated ICLA', agreement({ kind: 'ICLA', status: 'invalidated', pdfAvailable: true }), none],
    ['a revoked CCLA', agreement({ status: 'revoked', pdfAvailable: true }), none],
    ['a valid CCLA', agreement(), { ...none, requestRemoval: true, contact: true }],
    [
      'a CCLA off the approval list',
      agreement({ status: 'needs_attention', statusReason: 'not_on_approval_list' }),
      { ...none, requestApproval: true, requestRemoval: true, contact: true },
    ],
    ['an invalidated CCLA', agreement({ status: 'invalidated' }), { ...none, requestRemoval: true }],
  ])('offers the right items for %s', (_case, row, expected) => {
    expect(claRowActions(row)).toEqual(expected);
  });
});
