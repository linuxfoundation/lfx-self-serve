// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import type { OrgAuditLogQuery, OrgAuditLogResponse } from '@lfx-one/shared/interfaces';
import { orgAuditLogQueryParams } from '@lfx-one/shared/utils';
import { Observable } from 'rxjs';

@Injectable({
  providedIn: 'root',
})
export class OrgAuditLogService {
  private readonly http = inject(HttpClient);

  public getAuditLog(orgUid: string, query: OrgAuditLogQuery): Observable<OrgAuditLogResponse> {
    return this.http.get<OrgAuditLogResponse>(`/api/orgs/${encodeURIComponent(orgUid)}/lens/audit-log`, { params: orgAuditLogQueryParams(query) });
  }
}
