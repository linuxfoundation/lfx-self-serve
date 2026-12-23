// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { ORG_CLA_APPROVAL_CRITERIA, PROJECT_CCLA_NEXT_KEY_MAX_LENGTH, PROJECT_CCLA_NEXT_KEY_PATTERN } from '../constants/cla.constants';
import type { OrgClaApprovalCriteriaKind, ProjectCclaApprovalCriterion } from '../interfaces/cla.interface';
import { isMailtoSafeEmail } from './email.utils';

export function isCclaNextKey(raw: unknown): raw is string {
  return typeof raw === 'string' && raw.length <= PROJECT_CCLA_NEXT_KEY_MAX_LENGTH && PROJECT_CCLA_NEXT_KEY_PATTERN.test(raw);
}

export function cclaApprovalCriteriaFrom(lists: Readonly<Partial<Record<OrgClaApprovalCriteriaKind, unknown>>>): ProjectCclaApprovalCriterion[] {
  return ORG_CLA_APPROVAL_CRITERIA.flatMap(({ kind }): ProjectCclaApprovalCriterion[] => {
    const raw = lists[kind];
    if (!Array.isArray(raw)) return [];
    const values = raw.filter((value): value is string => typeof value === 'string').map((value) => value.trim());
    return [...new Set(values.filter((value) => value !== ''))].map((value) => ({ kind, value }));
  });
}

export function cclaManagerMailto(email: string | null | undefined): string | null {
  return isMailtoSafeEmail(email) ? `mailto:${email}` : null;
}
