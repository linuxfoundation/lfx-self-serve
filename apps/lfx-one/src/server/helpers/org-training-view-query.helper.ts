// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { ORG_TRAINING_FILTER_KEYS, ORG_TRAINING_VIEW_QUERY_PARAMS } from '@lfx-one/shared/constants';
import type { OrgTrainingViewState } from '@lfx-one/shared/interfaces';
import { parseOrgTrainingViewState } from '@lfx-one/shared/utils';
import type { Request } from 'express';

import { assertWellFormedOrgTrainingFilterValue } from './org-training-filter.helper';
import { getStringQueryParam } from './validation.helper';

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
