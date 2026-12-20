// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { defer, EMPTY, finalize, Observable, switchMap, take, timeout } from 'rxjs';

import type { OrgLensFoundationsAndProjectsResponse, OrgLensGovernanceRoles } from '@lfx-one/shared/interfaces';

/** Independent foundation rows and viewer-specific governance counts for the Overview. */
@Injectable({
  providedIn: 'root',
})
export class OrgLensFoundationsService {
  private readonly http = inject(HttpClient);
  private readonly waiting = new Set<() => void>();
  private active = 0;

  private readonly rollUpSlot$ = new Observable<void>((subscriber) => {
    const admit = () => {
      this.waiting.delete(admit);
      this.active++;
      subscriber.next();
    };
    if (this.active < 3) admit();
    else this.waiting.add(admit);
    return () => this.waiting.delete(admit);
  });

  public getFoundationsAndProjects(orgUid: string): Observable<OrgLensFoundationsAndProjectsResponse> {
    return this.http.get<OrgLensFoundationsAndProjectsResponse>(`/api/orgs/${encodeURIComponent(orgUid)}/lens/foundations-and-projects`);
  }

  public getGovernanceRoles(orgUid: string, isCdp: boolean, visible$?: Observable<boolean>): Observable<OrgLensGovernanceRoles> {
    const counts$ = defer(() =>
      this.http.get<OrgLensGovernanceRoles>(`/api/orgs/${encodeURIComponent(orgUid)}/lens/governance-roles`, { cache: 'no-store', transferCache: false })
    ).pipe(timeout({ first: isCdp ? 20_000 : 10_000 }));
    if (!visible$) return counts$;

    // Leaving the viewport drops a queued section. Once admitted, finish the read and start its deadline only then.
    return visible$.pipe(
      switchMap((visible) => (visible ? this.rollUpSlot$ : EMPTY)),
      take(1),
      switchMap(() =>
        counts$.pipe(
          finalize(() => {
            this.active--;
            this.waiting.values().next().value?.();
          })
        )
      )
    );
  }
}
