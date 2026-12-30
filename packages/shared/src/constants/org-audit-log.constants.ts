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

export const ORG_AUDIT_LOG_VALUE_CHANGE_KINDS = ['replace', 'add', 'remove'] as const;

export const ORG_AUDIT_LOG_ACTOR_LABELS = {
  company_employee: 'Company employee',
  lf_staff: 'LF staff',
  automated: 'Automated',
} as const;

export const ORG_AUDIT_LOG_ACTOR_TONES = {
  company_employee: 'accent',
  lf_staff: 'warning',
  automated: 'neutral',
} as const;

export const ORG_AUDIT_LOG_GROUP_TYPE_DISPLAY = {
  board: { label: 'Boards', icon: 'fa-light fa-landmark' },
  committee: { label: 'Committees', icon: 'fa-light fa-users' },
} as const;

export const ORG_AUDIT_LOG_CHANGED_FIELD_LABELS = {
  member_name: 'member',
  role: 'role',
  voting_status: 'voting status',
  company: 'company',
} as const;

export const ORG_AUDIT_LOG_FALLBACK_SUBJECT = 'a member';

export const ORG_AUDIT_LOG_GROUP_ROUTE = '/groups';

export const ORG_AUDIT_LOG_LOAD_STATUSES = ['loading', 'error', 'ready'] as const;

export const ORG_AUDIT_LOG_FILTER_PARAMS = [
  ORG_AUDIT_LOG_QUERY_PARAMS.from,
  ORG_AUDIT_LOG_QUERY_PARAMS.to,
  ORG_AUDIT_LOG_QUERY_PARAMS.performedBy,
  ORG_AUDIT_LOG_QUERY_PARAMS.types,
  ORG_AUDIT_LOG_QUERY_PARAMS.highImpact,
  ORG_AUDIT_LOG_QUERY_PARAMS.search,
] as const;
