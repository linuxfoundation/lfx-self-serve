// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import type { ProjectIclaSignature } from '../interfaces/cla.interface';
import {
  PROJECT_ICLA_INVALIDATION_REASON_LABELS,
  PROJECT_ICLA_INVALIDATION_REASON_MAX_LENGTH,
  PROJECT_ICLA_INVALIDATION_REASON_MIN_LENGTH,
} from '../constants/cla.constants';

/** The trimmed reason when it is a string of 5 to 500 characters, counted in code points; otherwise `null`. */
export function iclaInvalidationReasonFrom(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const reason = raw.trim();
  const length = [...reason].length;
  return length >= PROJECT_ICLA_INVALIDATION_REASON_MIN_LENGTH && length <= PROJECT_ICLA_INVALIDATION_REASON_MAX_LENGTH ? reason : null;
}

/** What the lens shows as an invalidated ICLA's reason: the free-text note, else a label for EasyCLA's reason code. */
export function iclaInvalidationReasonText(note: string | null | undefined, reasonCode: string | null | undefined): string | null {
  const text = note?.trim();
  if (text) return text;
  const code = reasonCode?.trim();
  if (!code) return null;
  return PROJECT_ICLA_INVALIDATION_REASON_LABELS[code] ?? code;
}

/** The contributor's code-host username, shown in the ID column. */
export function iclaSignatureHandle(signature: Pick<ProjectIclaSignature, 'githubUsername' | 'gitlabUsername'>): string {
  return signature.githubUsername || signature.gitlabUsername;
}

/**
 * The rows with one ICLA marked invalidated, in place, so pages already loaded stay.
 * Matched by signature, not contributor, so an ICLA the contributor signs afterwards stays active.
 * EasyCLA fills in who invalidated it on the next load.
 */
export function withIclaInvalidated(signatures: readonly ProjectIclaSignature[], signatureId: string, reason: string, at: string): ProjectIclaSignature[] {
  return signatures.map(
    (signature): ProjectIclaSignature =>
      signature.signatureId === signatureId && signature.status === 'active'
        ? { ...signature, status: 'invalidated', invalidatedAt: at, invalidatedBy: null, invalidationReason: reason }
        : signature
  );
}
