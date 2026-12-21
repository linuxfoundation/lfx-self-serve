// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { Injectable } from '@angular/core';
import type { OrgAuditLogPage } from '@lfx-one/shared/interfaces';
import { Observable, of } from 'rxjs';

/**
 * Reads the selected company's Audit Log (epic #6960). Placeholder data until the read API and its server-side access
 * check land (#7608), which add the company to the request: every company has no changes yet, so the page shows its
 * empty state. The page is dark-launched behind `ORG_LENS_AUDIT_LOG_FLAG` until then.
 */
@Injectable({
  providedIn: 'root',
})
export class OrgAuditLogService {
  public getAuditLog(): Observable<OrgAuditLogPage> {
    return of({ total: 0 });
  }
}
