// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import type {
  ORG_AUDIT_LOG_ACTOR_TYPES,
  ORG_AUDIT_LOG_CHANGE_KINDS,
  ORG_AUDIT_LOG_CHANGED_FIELDS,
  ORG_AUDIT_LOG_DATE_RANGES,
  ORG_AUDIT_LOG_FILTER_PARAMS,
  ORG_AUDIT_LOG_GROUP_TYPES,
  ORG_AUDIT_LOG_LOAD_STATUSES,
  ORG_AUDIT_LOG_PAGE_SIZES,
  ORG_AUDIT_LOG_PRESET_DATE_RANGES,
  ORG_AUDIT_LOG_SORT_DIRECTIONS,
  ORG_AUDIT_LOG_SORT_FIELDS,
  ORG_AUDIT_LOG_VALUE_CHANGE_KINDS,
} from '../constants/org-audit-log.constants';
import type { UiTone } from './uikit.interface';

export type OrgAuditLogSortField = (typeof ORG_AUDIT_LOG_SORT_FIELDS)[number];
export type OrgAuditLogSortDirection = (typeof ORG_AUDIT_LOG_SORT_DIRECTIONS)[number];
export type OrgAuditLogPageSize = (typeof ORG_AUDIT_LOG_PAGE_SIZES)[number];
export type OrgAuditLogActorType = (typeof ORG_AUDIT_LOG_ACTOR_TYPES)[number];
export type OrgAuditLogGroupType = (typeof ORG_AUDIT_LOG_GROUP_TYPES)[number];
export type OrgAuditLogChangeKind = (typeof ORG_AUDIT_LOG_CHANGE_KINDS)[number];
export type OrgAuditLogChangedField = (typeof ORG_AUDIT_LOG_CHANGED_FIELDS)[number];
export type OrgAuditLogLoadStatus = (typeof ORG_AUDIT_LOG_LOAD_STATUSES)[number];
export type OrgAuditLogDateRange = (typeof ORG_AUDIT_LOG_DATE_RANGES)[number];
export type OrgAuditLogPresetDateRange = (typeof ORG_AUDIT_LOG_PRESET_DATE_RANGES)[number];
export type OrgAuditLogFilterParam = (typeof ORG_AUDIT_LOG_FILTER_PARAMS)[number];
export type OrgAuditLogFilterPatch = Partial<Record<OrgAuditLogFilterParam, string | null>>;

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

export type OrgAuditLogValueChangeKind = (typeof ORG_AUDIT_LOG_VALUE_CHANGE_KINDS)[number];

export interface OrgAuditLogValueChange {
  kind: OrgAuditLogValueChangeKind;
  before: string | null;
  after: string | null;
}

export interface OrgAuditLogRowTarget {
  label: string;
  committeeUid: string | null;
}

export interface OrgAuditLogRowType {
  groupType: OrgAuditLogGroupType;
  label: string;
  icon: string;
}

export interface OrgAuditLogRowActor {
  name: string | null;
  label: string | null;
  tone: UiTone;
}

export interface OrgAuditLogDisplayRow {
  id: string;
  occurredAt: string;
  change: string;
  target: OrgAuditLogRowTarget | null;
  type: OrgAuditLogRowType | null;
  valueChanges: OrgAuditLogValueChange[];
  actor: OrgAuditLogRowActor | null;
}

export interface OrgAuditLogDisplayTime {
  date: string;
  time: string;
}

export interface OrgAuditLogTimeFormatters {
  date: Intl.DateTimeFormat;
  time: Intl.DateTimeFormat;
}

export interface OrgAuditLogTableRow extends Record<string, unknown>, OrgAuditLogDisplayRow, OrgAuditLogDisplayTime {}

export interface OrgAuditLogRequest {
  orgUid: string;
  query: OrgAuditLogQuery;
  key: string;
}

export interface OrgAuditLogLoad {
  orgUid: string;
  status: OrgAuditLogLoadStatus;
  response: OrgAuditLogResponse | null;
}

export interface OrgAuditLogSortChange {
  sort: OrgAuditLogSortField;
  direction: OrgAuditLogSortDirection;
}

export interface OrgAuditLogPageRange {
  first: number;
  last: number;
  total: number;
  hasPrevious: boolean;
  hasNext: boolean;
}

export interface OrgAuditLogDateWindow {
  from: string;
  to: string;
}

export interface OrgAuditLogFilterOption {
  value: string;
  label: string;
  icon?: string;
}
