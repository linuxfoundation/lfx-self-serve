// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

export const ORG_AUDIT_LOG_SORT_FIELDS = ['date', 'change', 'type', 'performedBy'] as const;
export const ORG_AUDIT_LOG_DEFAULT_SORT = 'date';

export const ORG_AUDIT_LOG_SORT_DIRECTIONS = ['asc', 'desc'] as const;
export const ORG_AUDIT_LOG_DEFAULT_SORT_DIRECTION = 'desc';

export const ORG_AUDIT_LOG_PAGE_SIZES = [25, 50, 100] as const;
export const ORG_AUDIT_LOG_DEFAULT_PAGE_SIZE = 50;
export const ORG_AUDIT_LOG_MAX_PAGE = 100_000;

export const ORG_AUDIT_LOG_ACTOR_TYPES = ['company_employee', 'lf_staff', 'automated'] as const;
export const ORG_AUDIT_LOG_GROUP_TYPES = ['board', 'committee'] as const;
export const ORG_AUDIT_LOG_CHANGE_KINDS = ['member_added', 'member_removed', 'member_updated'] as const;
export const ORG_AUDIT_LOG_CHANGED_FIELDS = ['role', 'voting_status', 'company', 'member_name'] as const;

export const ORG_AUDIT_LOG_DEFAULT_RANGE_DAYS = 30;
export const ORG_AUDIT_LOG_SEARCH_MAX_LENGTH = 200;

export const ORG_AUDIT_LOG_QUERY_PARAMS = {
  from: 'from',
  to: 'to',
  performedBy: 'performedBy',
  types: 'types',
  highImpact: 'highImpact',
  search: 'search',
  sort: 'sort',
  direction: 'direction',
  page: 'page',
  pageSize: 'pageSize',
} as const;

export const ORG_AUDIT_LOG_TABLE = 'ORG_LENS_AUDIT_LOG';
export const ORG_AUDIT_LOG_UNAVAILABLE_CODE = 'AUDIT_LOG_UNAVAILABLE';
export const ORG_AUDIT_LOG_UNAVAILABLE_MESSAGE = 'The audit log is not available right now. Please try again later.';
