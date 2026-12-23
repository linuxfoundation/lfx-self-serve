// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { ORG_CLA_ACTIVITY_LOG_EM_DASH, PROJECT_CCLA_NEXT_KEY_MAX_LENGTH, PROJECT_CCLA_NEXT_KEY_PATTERN } from '../constants/cla.constants';
import type { ProjectClaActivityEntry, ProjectClaActivityRow } from '../interfaces/cla.interface';
import { formatClaSignedOnInstant } from './cla-view.utils';

export function isEasyClaEventsNextKey(raw: unknown): raw is string {
  return typeof raw === 'string' && raw.length <= PROJECT_CCLA_NEXT_KEY_MAX_LENGTH && PROJECT_CCLA_NEXT_KEY_PATTERN.test(raw);
}

/** Same display rules as the Company Lens activity log: the time in the viewer's locale, and an em dash for any empty field. */
export function toProjectClaActivityRow(entry: ProjectClaActivityEntry, timeZone?: string): ProjectClaActivityRow {
  const orDash = (value: string | null): string => value?.trim() || ORG_CLA_ACTIVITY_LOG_EM_DASH;
  return {
    entry,
    whenLabel: entry.when ? formatClaSignedOnInstant(entry.when, timeZone) : ORG_CLA_ACTIVITY_LOG_EM_DASH,
    actor: orDash(entry.actor),
    summary: orDash(entry.summary),
    companyName: orDash(entry.companyName),
    projectName: orDash(entry.projectName),
    claGroupName: orDash(entry.claGroupName),
  };
}
