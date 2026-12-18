// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import {
  DEFAULT_ORG_TRAINING_GROUPS_PAGE_SIZE,
  DEFAULT_ORG_TRAINING_GROUPS_SORT_FIELD,
  DEFAULT_ORG_TRAINING_GROUPS_SORT_ORDER,
  DEFAULT_ORG_TRAINING_TAB_ID,
  MAX_ORG_TRAINING_GROUPS_PAGE_SIZE,
  ORG_TRAINING_FILTER_KEYS,
  ORG_TRAINING_VIEW_QUERY_PARAMS,
  VALID_ORG_TRAINING_GROUPS_SORT_FIELDS,
  VALID_ORG_TRAINING_TAB_IDS,
} from '@lfx-one/shared/constants';
import type {
  OrgTrainingGroupEmployeesParams,
  OrgTrainingGroupSortField,
  OrgTrainingGroupsParams,
  OrgTrainingStatsQuery,
  OrgTrainingTabId,
  OrgTrainingViewState,
} from '@lfx-one/shared/interfaces';
import { orgTrainingStatsQuery, parseOrgTrainingViewState } from '@lfx-one/shared/utils';
import type { Request } from 'express';

import { ServiceValidationError } from '../errors';
import { assertWellFormedOrgTrainingFilterValue } from './org-training-filter.helper';
import { getStringQueryParam, parseOffsetPagination } from './validation.helper';

/**
 * Range, filters and groupBy of the shared Training / Trainees view; the same allow-list rules as the URL. A filter value that
 * can only be malformed (not one string, over the length cap, or holding a control character other than a tab) is a 400 here, before the URL
 * rules would silently cut it; any other value is the service's to compare with the organization's own values.
 */
export function parseOrgTrainingViewStateQuery(req: Request, operation: string): OrgTrainingViewState {
  for (const filter of ORG_TRAINING_FILTER_KEYS) {
    const param = ORG_TRAINING_VIEW_QUERY_PARAMS[filter];
    const raw = req.query[param];
    if (raw !== undefined) assertWellFormedOrgTrainingFilterValue(raw, param, operation, 'filter');
  }
  return parseOrgTrainingViewState((param) => getStringQueryParam(req, param));
}

function parseTab(req: Request, operation: string): OrgTrainingTabId {
  const raw = getStringQueryParam(req, 'tab');
  if (raw === undefined) return DEFAULT_ORG_TRAINING_TAB_ID;
  if (!VALID_ORG_TRAINING_TAB_IDS.has(raw as OrgTrainingTabId)) {
    throw ServiceValidationError.forField('tab', 'tab query parameter must be "certifications" or "trainings"', { operation });
  }
  return raw as OrgTrainingTabId;
}

/** `GET …/lens/training/groups`: the stats query and the table's group-by, tab, search, sort and page. */
export function parseOrgTrainingGroupsRequest(req: Request, operation: string): { query: OrgTrainingStatsQuery; params: OrgTrainingGroupsParams } {
  const state = parseOrgTrainingViewStateQuery(req, operation);
  const tab = parseTab(req, operation);
  const { pageSize, offset } = parseOffsetPagination(req, {
    defaultPageSize: DEFAULT_ORG_TRAINING_GROUPS_PAGE_SIZE,
    maxPageSize: MAX_ORG_TRAINING_GROUPS_PAGE_SIZE,
  });
  const rawSortField = getStringQueryParam(req, 'sortField');
  const sortField = (
    rawSortField && VALID_ORG_TRAINING_GROUPS_SORT_FIELDS.has(rawSortField) ? rawSortField : DEFAULT_ORG_TRAINING_GROUPS_SORT_FIELD
  ) as OrgTrainingGroupSortField;
  const rawSortOrder = String(req.query['sortOrder'] ?? DEFAULT_ORG_TRAINING_GROUPS_SORT_ORDER).toUpperCase();
  return {
    query: orgTrainingStatsQuery(state),
    params: {
      groupBy: state.groupBy,
      tab,
      searchQuery: getStringQueryParam(req, 'search'),
      sortField,
      sortOrder: rawSortOrder === 'ASC' ? 'ASC' : 'DESC',
      pageSize,
      offset,
    },
  };
}

/** `GET …/lens/training/groups/employees`: the stats query and the drilled cell (group value, tab, status). */
export function parseOrgTrainingGroupEmployeesRequest(
  req: Request,
  operation: string
): { query: OrgTrainingStatsQuery; params: OrgTrainingGroupEmployeesParams } {
  const state = parseOrgTrainingViewStateQuery(req, operation);
  const tab = parseTab(req, operation);

  // '' is a real value (the group of pairs without the attribute), so only an absent param is rejected.
  const groupValue = getStringQueryParam(req, 'groupValue');
  if (groupValue === undefined) {
    throw ServiceValidationError.forField('groupValue', 'groupValue query parameter is required', { operation });
  }

  const status = getStringQueryParam(req, 'status');
  if (status !== 'completed' && status !== 'in-progress') {
    throw ServiceValidationError.forField('status', 'status query parameter must be "completed" or "in-progress"', { operation });
  }

  // Malformed is a 400; the service then accepts only a group of the table, so no other string reaches a cache key or SQL.
  assertWellFormedOrgTrainingFilterValue(groupValue, 'groupValue', operation, 'groupKey');
  return { query: orgTrainingStatsQuery(state), params: { groupBy: state.groupBy, groupValue, tab, status } };
}
