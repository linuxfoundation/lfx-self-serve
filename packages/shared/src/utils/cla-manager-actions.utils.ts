// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

// Visibility gates for the My CLAs manager kebab items.
// Framework-free so the branching is unit-testable without an Angular harness. The menu
// factories map these to PrimeNG MenuItems; they do not re-derive the rules.

import { ORG_EASYCLA_PAGE_SEGMENT, ORG_EASYCLA_PATH, ORG_EASYCLA_SIGNATURE_PARAM, ORG_LENS_URL_ROOT } from '../constants';
import type { AccountClaRowActions, CompanyLensClaLink, MyClaAgreement } from '../interfaces/cla.interface';
import { isOrgAccountIdSegment } from './org-lens-url.utils';

/** Request approval — ECLA that is off the current Approved List (#1372). */
export function canRequestClaApproval(agreement: MyClaAgreement): boolean {
  return agreement.kind === 'ECLA' && agreement.statusReason === 'not_on_approval_list';
}

/** Request Removal — any ECLA that is not Revoked (#1574). Never ICLA. */
export function canRequestClaRemoval(agreement: MyClaAgreement): boolean {
  return agreement.kind === 'ECLA' && agreement.status !== 'revoked';
}

/**
 * Contact CLA Manager — Valid or Needs-attention ECLA. Never ICLA: both endpoints the modal
 * needs (`GET`/`POST /my-clas/{id}/cla-manager[-request]s`) 404 on an ICLA signature id,
 * because an ICLA has no covering CCLA and so no managers to resolve.
 */
export function canContactClaManager(agreement: MyClaAgreement): boolean {
  return agreement.kind === 'ECLA' && (agreement.status === 'valid' || agreement.status === 'needs_attention');
}

/**
 * Manage in Company Lens — non-Revoked ECLA the producer marked the caller a CLA manager
 * of, whose CLA group id is present (#1575). `claManager` is the producer's own manager
 * resolution, carried on the row; #1575 requires reusing it rather than re-deriving it.
 */
export function canManageCclaInCompanyLens(agreement: MyClaAgreement): boolean {
  return agreement.kind === 'ECLA' && agreement.status !== 'revoked' && agreement.claManager === true && Boolean(agreement.claGroupId?.trim());
}

export function companyLensClaLink(agreement: Pick<MyClaAgreement, 'companySfid' | 'claGroupId' | 'cclaSignatureId'>): CompanyLensClaLink {
  const company = agreement.companySfid?.trim();
  const claGroupId = agreement.claGroupId?.trim();
  if (!company || !isOrgAccountIdSegment(company) || !claGroupId) {
    return { commands: [ORG_EASYCLA_PATH] };
  }
  const commands = [`/${ORG_LENS_URL_ROOT}`, company, ORG_EASYCLA_PAGE_SEGMENT, claGroupId];
  const signatureId = agreement.cclaSignatureId?.trim();
  return signatureId ? { commands, queryParams: { [ORG_EASYCLA_SIGNATURE_PARAM]: signatureId } } : { commands };
}

/**
 * What a CLA row's ⋯ menu offers on Account & Settings › CLAs (#6077), by the hub's rules: nothing on a revoked row or an
 * invalidated ICLA, the PDF when there is one, and for a CCLA without one the manager requests its state allows. Managing a
 * CCLA in the Company Lens is reached from the request dialog, since every row that allows it also allows a removal request.
 */
export function claRowActions(agreement: MyClaAgreement): AccountClaRowActions {
  const none: AccountClaRowActions = { download: false, requestApproval: false, requestRemoval: false, contact: false };
  if (agreement.status === 'revoked' || (agreement.kind === 'ICLA' && agreement.status === 'invalidated')) return none;
  if (agreement.pdfAvailable) return { ...none, download: true };
  if (agreement.kind !== 'ECLA') return none;
  return {
    download: false,
    requestApproval: canRequestClaApproval(agreement),
    requestRemoval: canRequestClaRemoval(agreement),
    contact: canContactClaManager(agreement),
  };
}
