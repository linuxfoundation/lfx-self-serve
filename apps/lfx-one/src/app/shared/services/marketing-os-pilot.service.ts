// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import {
  LF_FOUNDATION_ROOT_SLUG,
  MARKETING_OS_PILOT_REQUEST_HEADER,
  MARKETING_OS_PILOT_REQUEST_VALUE,
  MARKETING_OS_PILOT_ROUTE,
} from '@lfx-one/shared/constants';
import { MarketingOsPilotAccess } from '@lfx-one/shared/interfaces';
import { catchError, map, Observable, of } from 'rxjs';

@Injectable({ providedIn: 'root' })
export class MarketingOsPilotService {
  private readonly http = inject(HttpClient);

  /**
   * Asks whether this person may open Site Health now, by reading the list the frame opens on. The answer's contents are
   * dropped: the frame loads its own, and the host page only needs to know whether to show it.
   */
  public checkAccess(): Observable<MarketingOsPilotAccess> {
    return this.http
      .get(`/${MARKETING_OS_PILOT_ROUTE}/api/site-health`, {
        params: { project: LF_FOUNDATION_ROOT_SLUG },
        headers: { [MARKETING_OS_PILOT_REQUEST_HEADER]: MARKETING_OS_PILOT_REQUEST_VALUE },
      })
      .pipe(
        map((): MarketingOsPilotAccess => 'ready'),
        catchError((error: unknown) => of(this.toAccess(error)))
      );
  }

  private toAccess(error: unknown): MarketingOsPilotAccess {
    const status = error instanceof HttpErrorResponse ? error.status : 0;
    switch (status) {
      case 401:
        return 'signed-out';
      case 403:
      case 404:
        return 'denied';
      default:
        // The page ignores this answer on a recheck, so the log is its only trace.
        console.error('Site Health access check failed', status);
        return 'unavailable';
    }
  }
}
