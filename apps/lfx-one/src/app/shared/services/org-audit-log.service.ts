// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { Injectable } from '@angular/core';
import type { OrgAuditLogPage } from '@lfx-one/shared/interfaces';
import { Observable, of } from 'rxjs';

@Injectable({
  providedIn: 'root',
})
export class OrgAuditLogService {
  public getAuditLog(): Observable<OrgAuditLogPage> {
    return of({ total: 0 });
  }
}
