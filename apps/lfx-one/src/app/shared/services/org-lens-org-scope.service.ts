// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { HttpClient, HttpParams } from '@angular/common/http';
import { inject, Injectable, Signal, signal } from '@angular/core';
import { toObservable, toSignal } from '@angular/core/rxjs-interop';
import { ORG_CONTRIBUTIONS_COMPANY_QUERY_PARAM } from '@lfx-one/shared/constants';
import type { OrgLensOrgScope } from '@lfx-one/shared/interfaces';
import { isOrgRollUpSegment } from '@lfx-one/shared/utils';
import { catchError, combineLatest, distinctUntilChanged, map, Observable, of, shareReplay, startWith, switchMap } from 'rxjs';

import { OrgOverviewCompanyService } from './org-overview-company.service';

/**
 * The selected account's organization scope (`GET /api/orgs/:orgUid/lens/org-scope`, lfx-self-serve-ops#1219): its LFX
 * Insights organization and related-organization count, read once per account for every Organization scope picker.
 * `null` while loading (including right after an account switch), for no account, or when the read fails — the picker
 * then shows both options, unnamed. A CDP company (lfx-self-serve#2092) is one crowd.dev organization with no Insights
 * organization of an account behind it: it offers All related organizations only, and nothing is read.
 */
@Injectable({
  providedIn: 'root',
})
export class OrgLensOrgScopeService {
  private readonly http = inject(HttpClient);
  private readonly lensCompany = inject(OrgOverviewCompanyService);
  private readonly byOrg = new Map<string, Observable<OrgLensOrgScope | null>>();
  /** Accounts whose last read failed; `retryFailedRead` asks again for the selected one. */
  private readonly failedOrgUids = new Set<string>();
  private readonly retryCount = signal(0);
  private selectedOrgUid = '';

  public readonly current: Signal<OrgLensOrgScope | null> = this.initCurrent();

  public getOrgScope(orgUid: string, company = ''): Observable<OrgLensOrgScope | null> {
    const key = company ? `${orgUid}|${company}` : orgUid;
    const cached = this.byOrg.get(key);
    if (cached) return cached;
    const options = company ? { params: new HttpParams().set(ORG_CONTRIBUTIONS_COMPANY_QUERY_PARAM, company) } : {};
    const read = this.http.get<OrgLensOrgScope>(`/api/orgs/${encodeURIComponent(orgUid)}/lens/org-scope`, options).pipe(
      catchError((error: unknown) => {
        console.error('[OrgLensOrgScopeService] failed to load the organization scope; offering both scopes, unnamed', error);
        // A failed read is not kept, so the next visit asks again.
        this.byOrg.delete(key);
        this.failedOrgUids.add(key);
        return of(null);
      }),
      shareReplay({ bufferSize: 1, refCount: false })
    );
    this.byOrg.set(key, read);
    return read;
  }

  /**
   * Reads the selected account's scope again when its last read failed; a no-op otherwise. Every Organization scope
   * picker calls it when it is created, so a page visit after a failure recovers `current` without an account switch.
   */
  public retryFailedRead(): void {
    const orgUid = this.selectedOrgUid;
    if (!orgUid || !this.failedOrgUids.delete(orgUid)) return;
    this.retryCount.update((count) => count + 1);
  }

  private initCurrent(): Signal<OrgLensOrgScope | null> {
    const company$ = toObservable(this.lensCompany.company).pipe(
      map((company) => ({ orgUid: company.lensKey, cdp: company.kind === 'cdp' })),
      distinctUntilChanged((a, b) => a.orgUid === b.orgUid && a.cdp === b.cdp)
    );
    return toSignal(
      combineLatest([company$, toObservable(this.retryCount)]).pipe(
        switchMap(([{ orgUid, cdp }]) => {
          this.selectedOrgUid = cdp ? '' : orgUid;
          if (cdp) return of(orgUid ? cdpOrgScope(orgUid) : null);
          // `null` first, so the previous account's name, count and availability never show while this one loads.
          // A family roll-up is not one organization and has no organization scope to read.
          return orgUid && !isOrgRollUpSegment(orgUid) ? this.getOrgScope(orgUid).pipe(startWith(null)) : of(null);
        })
      ),
      { initialValue: null }
    );
  }
}

function cdpOrgScope(cdpId: string): OrgLensOrgScope {
  return { accountId: cdpId, hasInsightsOrg: false, insightsOrgId: null, insightsOrgName: null, relatedOrgCount: 1 };
}
