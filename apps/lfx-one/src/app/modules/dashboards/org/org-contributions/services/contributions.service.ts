// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { HttpClient, HttpParams } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { ORG_CONTRIBUTIONS_COMPANY_QUERY_PARAM } from '@lfx-one/shared/constants';
import type { OrgContributionsQuery, OrgContributionsResponse } from '@lfx-one/shared/interfaces';
import { Observable } from 'rxjs';

/** HTTP client for the Org Lens → Code Contributions page (LFXV2-1894). Server-paginated; all filters compose server-side. */
@Injectable({ providedIn: 'root' })
export class ContributionsService {
  private readonly http = inject(HttpClient);

  /**
   * KPI strip + repositories table + filter options for the list page. `orgUid` may be a family roll-up key; `company`
   * then narrows every figure, table and option list to that organization of the roll-up.
   */
  public getContributions(orgUid: string, query: OrgContributionsQuery, company = ''): Observable<OrgContributionsResponse> {
    return this.http.get<OrgContributionsResponse>(`/api/orgs/${encodeURIComponent(orgUid)}/lens/contributions`, {
      params: buildQueryParams(query, company),
    });
  }
}

/** Serialize the composed filter/pagination state to URL query params. An empty foundation, company and empty multi-selects are omitted. */
function buildQueryParams(query: OrgContributionsQuery, company: string): HttpParams {
  let params = new HttpParams()
    .set('view', query.view)
    .set('range', query.dateRange)
    .set('projectScope', query.projectScope)
    .set('commitScope', query.commitScope)
    .set('metric', query.metric)
    .set('teamMembers', query.teamMembers)
    .set('orgScope', query.orgScope)
    .set('sort', query.sort)
    .set('dir', query.dir === 1 ? 'asc' : 'desc')
    .set('commitSort', query.commitSort)
    .set('commitDir', query.commitDir === 1 ? 'asc' : 'desc')
    .set('page', String(query.page))
    .set('size', String(query.size));
  if (query.search) {
    params = params.set('q', query.search);
  }
  if (query.foundation) {
    params = params.set('foundation', query.foundation);
  }
  if (query.projects.length) {
    params = params.set('projects', query.projects.join(','));
  }
  if (query.employees.length) {
    params = params.set('employees', query.employees.join(','));
  }
  if (company) {
    params = params.set(ORG_CONTRIBUTIONS_COMPANY_QUERY_PARAM, company);
  }
  return params;
}
