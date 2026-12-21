// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

export interface OrgAuditLogPage {
  total: number;
}

export type OrgAuditLogViewState = 'loading' | 'error' | 'empty' | 'ready';
