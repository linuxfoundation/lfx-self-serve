// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import type {
  ORG_AUDIT_LOG_ACTOR_TYPES,
  ORG_AUDIT_LOG_CHANGE_KINDS,
  ORG_AUDIT_LOG_CHANGED_FIELDS,
  ORG_AUDIT_LOG_GROUP_TYPES,
  ORG_AUDIT_LOG_PAGE_SIZES,
  ORG_AUDIT_LOG_SORT_DIRECTIONS,
  ORG_AUDIT_LOG_SORT_FIELDS,
} from '../constants/org-audit-log.constants';

export type OrgAuditLogSortField = (typeof ORG_AUDIT_LOG_SORT_FIELDS)[number];
export type OrgAuditLogSortDirection = (typeof ORG_AUDIT_LOG_SORT_DIRECTIONS)[number];
export type OrgAuditLogPageSize = (typeof ORG_AUDIT_LOG_PAGE_SIZES)[number];
export type OrgAuditLogActorType = (typeof ORG_AUDIT_LOG_ACTOR_TYPES)[number];
export type OrgAuditLogGroupType = (typeof ORG_AUDIT_LOG_GROUP_TYPES)[number];
export type OrgAuditLogChangeKind = (typeof ORG_AUDIT_LOG_CHANGE_KINDS)[number];
export type OrgAuditLogChangedField = (typeof ORG_AUDIT_LOG_CHANGED_FIELDS)[number];

export interface OrgAuditLogQuery {
  from: string;
  to: string;
  performedBy: OrgAuditLogActorType | null;
  types: OrgAuditLogGroupType[];
  highImpactOnly: boolean;
  search: string;
  sort: OrgAuditLogSortField;
  direction: OrgAuditLogSortDirection;
  page: number;
  pageSize: OrgAuditLogPageSize;
}

export interface OrgAuditLogQueryError {
  field: string;
  message: string;
}

export interface OrgAuditLogQueryParseResult {
  query: OrgAuditLogQuery | null;
  error: OrgAuditLogQueryError | null;
}

export interface OrgAuditLogEntry {
  id: string;
  historyEntryKey: string;
  accountId: string;
  occurredAt: string;
  changeKind: OrgAuditLogChangeKind | null;
  changedFields: OrgAuditLogChangedField[];
  groupType: OrgAuditLogGroupType | null;
  committeeUid: string | null;
  committeeName: string | null;
  projectUid: string | null;
  beforeMemberName: string | null;
  afterMemberName: string | null;
  beforeRoleName: string | null;
  afterRoleName: string | null;
  beforeVotingStatus: string | null;
  afterVotingStatus: string | null;
  beforeOrganizationName: string | null;
  afterOrganizationName: string | null;
  isBeforeCompany: boolean;
  isAfterCompany: boolean;
  actorName: string | null;
  actorType: OrgAuditLogActorType | null;
  isImpersonated: boolean;
  isHighImpact: boolean;
  highImpactReason: string | null;
}

export interface OrgAuditLogScope {
  accountIds: string[];
  familyAccountId: string | null;
  complete: boolean;
  excludedCount: number;
}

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

export interface OrgAuditLogSqlFragment {
  sql: string;
  binds: string[];
}

export interface OrgAuditLogSummaryRow {
  TOTAL: number | null;
  COMPANY_EMPLOYEE: number | null;
  LF_STAFF: number | null;
  AUTOMATED: number | null;
  HIGH_IMPACT: number | null;
}

export interface OrgAuditLogSummary {
  companyEmployee: number;
  lfStaff: number;
  automated: number;
  highImpact: number;
}

export interface OrgAuditLogPage {
  total: number;
}

export interface OrgAuditLogResponse extends OrgAuditLogPage {
  data: OrgAuditLogEntry[];
  page: number;
  pageSize: OrgAuditLogPageSize;
  summary: OrgAuditLogSummary;
  complete: boolean;
  excludedCount: number;
}

export type OrgAuditLogViewState = 'loading' | 'error' | 'empty' | 'ready';
