// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

export interface OrgAuditLogRow {
  ID: string;
  HISTORY_ENTRY_KEY: string;
  ACCOUNT_ID: string;
  OCCURRED_AT: string | null;
  CHANGE_KIND: string | null;
  CHANGED_FIELDS: string | null;
  GROUP_TYPE: string | null;
  COMMITTEE_UID: string | null;
  COMMITTEE_NAME: string | null;
  PROJECT_UID: string | null;
  BEFORE_MEMBER_NAME: string | null;
  AFTER_MEMBER_NAME: string | null;
  BEFORE_ROLE_NAME: string | null;
  AFTER_ROLE_NAME: string | null;
  BEFORE_VOTING_STATUS: string | null;
  AFTER_VOTING_STATUS: string | null;
  BEFORE_ORGANIZATION_NAME: string | null;
  AFTER_ORGANIZATION_NAME: string | null;
  IS_BEFORE_COMPANY: boolean | null;
  IS_AFTER_COMPANY: boolean | null;
  ACTOR_NAME: string | null;
  ACTOR_TYPE: string | null;
  IS_IMPERSONATED: boolean | null;
  IS_HIGH_IMPACT: boolean | null;
  HIGH_IMPACT_REASON: string | null;
}

export interface OrgAuditLogSummaryRow {
  TOTAL: number | null;
  COMPANY_EMPLOYEE: number | null;
  LF_STAFF: number | null;
  AUTOMATED: number | null;
  HIGH_IMPACT: number | null;
}

export interface OrgAuditLogSqlFragment {
  sql: string;
  binds: string[];
}
