// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { ORG_PEOPLE_COMPANY_QUERY_PARAM } from '@lfx-one/shared/constants';
import { Observable } from 'rxjs';

import type {
  OrgAllEmployeeDetail,
  OrgAllEmployeesResponse,
  OrgCommitFilters,
  OrgLensTimeRange,
  OrgScopeFilter,
  OrgTeamMembersFilter,
} from '@lfx-one/shared/interfaces';

/** HTTP client for the Org Lens "All Employees" BFF endpoints. Errors propagate to the component, which owns loading/error state and retry — mirrors OrgLensMembershipsService. */
@Injectable({ providedIn: 'root' })
export class AllEmployeesService {
  private readonly http = inject(HttpClient);

  /** `company` narrows a family roll-up's roster to one of its organizations; omitted, every organization served is listed. */
  public getAllEmployees(
    orgUid: string,
    range: OrgLensTimeRange,
    filters: OrgCommitFilters,
    teamMembers: OrgTeamMembersFilter,
    orgScope: OrgScopeFilter,
    company = ''
  ): Observable<OrgAllEmployeesResponse> {
    return this.http.get<OrgAllEmployeesResponse>(`/api/orgs/${encodeURIComponent(orgUid)}/lens/people/all`, {
      params: { range, ...filters, teamMembers, orgScope, ...(company ? { [ORG_PEOPLE_COMPANY_QUERY_PARAM]: company } : {}) },
    });
  }

  public getFormerEmployees(
    orgUid: string,
    range: OrgLensTimeRange,
    filters: OrgCommitFilters,
    teamMembers: OrgTeamMembersFilter,
    orgScope: OrgScopeFilter,
    company = ''
  ): Observable<OrgAllEmployeesResponse> {
    return this.http.get<OrgAllEmployeesResponse>(`/api/orgs/${encodeURIComponent(orgUid)}/lens/people/former`, {
      params: { range, ...filters, teamMembers, orgScope, ...(company ? { [ORG_PEOPLE_COMPANY_QUERY_PARAM]: company } : {}) },
    });
  }

  /**
   * The expanded row's detail in the page's view: the Maintainer pills follow `range`, and the code rows count what the
   * row counts — `range` and the commit filters (lfx-self-serve#4404). `teamMembers` is the page's pick: under exclude a
   * CDP team member's code view is empty (lfx-self-serve#4685). `orgScope` is the page's organization scope
   * (lfx-self-serve-ops#1219): the code rows count the same organizations' code.
   */
  public getEmployeeDetail(
    orgUid: string,
    personKey: string,
    range: OrgLensTimeRange,
    filters: OrgCommitFilters,
    teamMembers: OrgTeamMembersFilter,
    orgScope: OrgScopeFilter
  ): Observable<OrgAllEmployeeDetail> {
    return this.http.get<OrgAllEmployeeDetail>(`/api/orgs/${encodeURIComponent(orgUid)}/lens/people/${encodeURIComponent(personKey)}/detail`, {
      params: { range, ...filters, teamMembers, orgScope },
    });
  }
}
